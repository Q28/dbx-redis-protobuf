package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"os"
	"path/filepath"
	"sync"

	sdk "github.com/t8y2/dbx/plugins/sdk/go/dbx-plugin-sdk"
)

const pluginID = "io.github.q28.redis-protobuf"
const pluginVersion = "0.1.0"

type plugin struct {
	mu        sync.RWMutex
	file      string
	config    *Config
	compiled  *compiledSchema
	loadError error
	slots     chan struct{}
}

func newPlugin(directory string) *plugin {
	p := &plugin{file: filepath.Join(directory, "active-profile.json"), slots: make(chan struct{}, 2)}
	file, err := os.Open(p.file)
	if errors.Is(err, os.ErrNotExist) {
		return p
	}
	if err != nil {
		p.loadError = errors.New("CONFIG_READ: cannot read saved schema profile")
		return p
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, 4*1024*1024+1))
	if err != nil {
		p.loadError = errors.New("CONFIG_READ: cannot read saved schema profile")
		return p
	}
	var config Config
	if len(data) > 4*1024*1024 || json.Unmarshal(data, &config) != nil {
		p.loadError = errors.New("CONFIG_READ: saved profile is invalid; import and save it again")
		return p
	}
	compiled, err := prepare(config)
	if err != nil {
		p.loadError = fmt.Errorf("CONFIG_READ: %w", err)
		return p
	}
	p.config, p.compiled = &config, compiled
	return p
}

func (p *plugin) save(config Config, compiled *compiledSchema) error {
	data, err := json.MarshalIndent(config, "", "  ")
	if err != nil {
		return err
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	if err := os.MkdirAll(filepath.Dir(p.file), 0700); err != nil {
		return errors.New("CONFIG_WRITE: cannot create plugin data directory")
	}
	temp, err := os.CreateTemp(filepath.Dir(p.file), "profile-*.tmp")
	if err != nil {
		return errors.New("CONFIG_WRITE: cannot create profile file")
	}
	defer os.Remove(temp.Name())
	if err := temp.Chmod(0600); err != nil {
		temp.Close()
		return err
	}
	if _, err := temp.Write(data); err != nil {
		temp.Close()
		return err
	}
	if err := temp.Close(); err != nil {
		return err
	}
	if err := os.Rename(temp.Name(), p.file); err != nil {
		return errors.New("CONFIG_WRITE: cannot replace saved profile")
	}
	p.config, p.compiled, p.loadError = &config, compiled, nil
	return nil
}

func (p *plugin) Handle(_ sdk.RequestContext, method string, params json.RawMessage, _ *sdk.Emitter) (any, *sdk.PluginError) {
	switch method {
	case "protobuf/config/get", "protobuf/schema/inspect", "protobuf/config/save", "protobuf/decode", "redis/codec/decode":
	default:
		return nil, sdk.MethodNotFound(method)
	}
	// 2. 限制同一进程同时执行的编译或解码数量，避免多视图放大内存开销。
	select {
	case p.slots <- struct{}{}:
		defer func() { <-p.slots }()
	default:
		return nil, sdk.NewError(-32000, "BUSY: decoder is processing other requests; retry when ready")
	}
	result, err := p.handle(method, params)
	if err != nil {
		return nil, sdk.NewError(-32000, err.Error())
	}
	return result, nil
}

func (p *plugin) handle(method string, params json.RawMessage) (any, error) {
	// 1. 仅显式保存替换生效配置；工作台试解码不会改变 Redis 详情使用的配置。
	switch method {
	case "protobuf/config/get":
		p.mu.RLock()
		defer p.mu.RUnlock()
		warning := ""
		if p.loadError != nil {
			warning = p.loadError.Error()
		}
		return map[string]any{"configured": p.config != nil, "config": p.config, "warning": warning}, nil
	case "protobuf/schema/inspect":
		var request struct {
			Files map[string]string `json:"files"`
		}
		if json.Unmarshal(params, &request) != nil {
			return nil, errors.New("PARAMS: invalid schema request")
		}
		compiled, err := compileSchema(request.Files)
		if err != nil {
			return nil, err
		}
		return map[string]any{"messageTypes": compiled.names}, nil
	case "protobuf/config/save":
		var config Config
		if json.Unmarshal(params, &config) != nil {
			return nil, errors.New("PARAMS: invalid profile")
		}
		compiled, err := prepare(config)
		if err != nil {
			return nil, err
		}
		if err := p.save(config, compiled); err != nil {
			return nil, err
		}
		return map[string]any{"saved": true, "messageType": config.MessageType}, nil
	case "protobuf/decode":
		var request struct {
			Config    Config  `json:"config"`
			RawBase64 *string `json:"rawBase64"`
		}
		if json.Unmarshal(params, &request) != nil || request.RawBase64 == nil {
			return nil, errors.New("PARAMS: rawBase64 and config are required")
		}
		compiled, err := prepare(request.Config)
		if err != nil {
			return nil, err
		}
		raw, err := decodeBase64(*request.RawBase64)
		if err != nil {
			return nil, err
		}
		value, wrapped, err := decodeValue(raw, request.Config, compiled)
		if err != nil {
			return nil, err
		}
		return map[string]any{"format": "json", "value": value, "wrapped": wrapped, "inputBytes": len(raw)}, nil
	case "redis/codec/decode":
		var request struct {
			CodecID   string  `json:"codecId"`
			RawBase64 *string `json:"rawBase64"`
		}
		if json.Unmarshal(params, &request) != nil || request.CodecID != "protobuf" || request.RawBase64 == nil {
			return nil, errors.New("PARAMS: expected codecId protobuf and rawBase64")
		}
		raw, err := decodeBase64(*request.RawBase64)
		if err != nil {
			return nil, err
		}
		p.mu.RLock()
		config, compiled, loadError := p.config, p.compiled, p.loadError
		p.mu.RUnlock()
		if loadError != nil {
			return nil, loadError
		}
		if config == nil {
			return nil, errors.New("NOT_CONFIGURED: open Protobuf workbench, import .proto files and save the active message type")
		}
		value, _, err := decodeValue(raw, *config, compiled)
		if err != nil {
			return nil, err
		}
		return map[string]any{"format": "json", "value": value}, nil
	default:
		return nil, errors.New("METHOD_NOT_FOUND")
	}
}

func main() {
	directory := os.Getenv("DBX_PLUGIN_DATA_DIR")
	if directory == "" {
		userDirectory, err := os.UserConfigDir()
		if err != nil {
			log.Fatal("Plugin data directory unavailable")
		}
		directory = filepath.Join(userDirectory, "dbx-redis-protobuf")
	}
	server := sdk.NewServer(sdk.Metadata{ID: pluginID, Version: pluginVersion, Capabilities: []string{"redis-value-codec-v1"}}, newPlugin(directory))
	if err := server.Serve(); err != nil {
		log.Print("Sidecar protocol stopped")
		os.Exit(1)
	}
}
