package main

import (
	"encoding/json"
	"errors"
	"log"
	"os"
	"path/filepath"
	"strings"
	"sync"

	sdk "github.com/t8y2/dbx/plugins/sdk/go/dbx-plugin-sdk"
)

const pluginID = "io.github.q28.redis-protobuf"
const pluginVersion = "0.3.0"
const redisDecodeMethod = "redis/codec/decode"

// 与随插件分发的 DBX Go SDK 中 maxJSONBytes 一致，限制整条 JSON-RPC 消息。
const maxResponseBytes = 8 * 1024 * 1024

// Redis 详情直接展示 RPC 错误且不传界面语言。保留错误码，工作台继续自行本地化。
var redisErrorMessages = map[string]string{
	"BUSY":                  "解码器正忙，请稍后重试。",
	"PARAMS":                "解码参数无效，请重新选择 Protobuf 解码器。",
	"BASE64":                "输入的 Base64 格式无效，请检查原始字节。",
	"PAYLOAD_LIMIT":         "输入数据超过 2 MiB。",
	"NOT_CONFIGURED":        "请在 Protobuf 解码配置中导入 Schema，选择消息类型并保存启用。",
	"CONFIG_READ":           "无法载入生效配置，请检查本地配置文件和 Schema。",
	"MESSAGE_TYPE":          "生效配置中的消息类型不可用，请重新选择并保存。",
	"JDK_HEADER":            "未检测到 JDK byte[] 包装，请检查载荷包装设置。",
	"JDK_FORMAT":            "仅支持独立序列化的 JDK byte[]，请检查载荷格式。",
	"JDK_LENGTH":            "JDK byte[] 长度不匹配，请检查数据是否完整。",
	"PROTOBUF_DECODE":       "解码失败，请核对消息类型、载荷包装和原始字节。",
	"PROTOBUF_UNKNOWN_ONLY": "所有顶层字段均未识别，请核对生效配置的 Schema 和消息类型。",
	"PROTOBUF_JSON":         "无法生成 JSON，请检查消息类型和嵌套消息。",
	"OUTPUT_LIMIT":          "解码结果超过 2 MiB。",
	"RESPONSE_LIMIT":        "转义后的解码响应超过 8 MiB，请缩小输入或关闭默认值输出。",
}

func rpcError(method, message string) *sdk.PluginError {
	if method == redisDecodeMethod {
		code, _, _ := strings.Cut(message, ":")
		if hint, ok := redisErrorMessages[code]; ok {
			message = code + ": " + hint
		}
	}
	return sdk.NewError(-32000, message)
}

type plugin struct {
	mu        sync.RWMutex
	file      string
	writeMu   sync.Mutex
	store     profileStore
	compiled  *compiledSchema
	loadError error
	slots     chan struct{}
	uploads   decodeUploads
}

func (p *plugin) Handle(ctx sdk.RequestContext, method string, params json.RawMessage, _ *sdk.Emitter) (any, *sdk.PluginError) {
	switch method {
	case "protobuf/profile/save", "protobuf/profile/activate", "protobuf/profile/delete", "protobuf/config/get", "protobuf/schema/inspect", "protobuf/config/save",
		"protobuf/decode/chunk", "protobuf/decode/cancel", "protobuf/decode", redisDecodeMethod:
	default:
		return nil, sdk.MethodNotFound(method)
	}
	// 2. 限制同一进程同时执行的编译或解码数量，避免多视图放大内存开销。
	select {
	case p.slots <- struct{}{}:
		defer func() { <-p.slots }()
	default:
		return nil, rpcError(method, "BUSY: decoder is processing other requests; retry when ready")
	}
	result, err := p.handle(method, params)
	if err != nil {
		return nil, rpcError(method, err.Error())
	}
	// 3. SDK 的 json.Marshal 会转义 &、<、>。必须在交给 SDK 前将超限响应换成可发送的错误。
	if method == "protobuf/decode" || method == redisDecodeMethod {
		response, err := json.Marshal(map[string]any{"jsonrpc": "2.0", "id": ctx.RequestID, "result": result})
		if err != nil {
			return nil, rpcError(method, "PROTOBUF_JSON: cannot encode the RPC response")
		}
		if len(response) > maxResponseBytes {
			return nil, rpcError(method, "RESPONSE_LIMIT: escaped response exceeds 8 MiB; reduce input or disable default values")
		}
	}
	return result, nil
}

func (p *plugin) handle(method string, params json.RawMessage) (any, error) {
	// 1. 仅显式保存替换生效配置；工作台试解码不会改变 Redis 详情使用的配置。
	switch method {
	case "protobuf/config/get", "protobuf/profile/save", "protobuf/profile/activate", "protobuf/profile/delete":
		var request profileRequest
		if json.Unmarshal(params, &request) != nil {
			return nil, errors.New("PARAMS: invalid profile request")
		}
		if method == "protobuf/config/get" {
			return p.getProfile(request.Name, request.StateOnly)
		}
		var compiled *compiledSchema
		if method == "protobuf/profile/save" {
			var err error
			compiled, err = prepare(request.Config)
			if err != nil {
				return nil, err
			}
		}
		return p.changeProfile(method, request, compiled)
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
		return map[string]any{"messageTypes": compiled.names, "builtinTypes": compiled.builtins}, nil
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
	case "protobuf/decode/chunk":
		var request decodeChunk
		if json.Unmarshal(params, &request) != nil {
			return nil, errors.New("PARAMS: invalid decode chunk")
		}
		id, err := p.uploads.add(request)
		if err != nil {
			return nil, err
		}
		return map[string]any{"uploadId": id}, nil
	case "protobuf/decode/cancel":
		var request struct {
			UploadID string `json:"uploadId"`
		}
		if json.Unmarshal(params, &request) != nil || request.UploadID == "" {
			return nil, errors.New("PARAMS: uploadId is required")
		}
		p.uploads.remove(request.UploadID)
		return map[string]any{"cancelled": true}, nil
	case "protobuf/decode":
		var request struct {
			Config    Config  `json:"config"`
			RawBase64 *string `json:"rawBase64"`
			UploadID  string  `json:"uploadId"`
		}
		parseErr := json.Unmarshal(params, &request)
		// 空字符串代表零字节载荷，仍视为显式提供的输入。
		hasInlineInput := request.RawBase64 != nil
		hasUpload := request.UploadID != ""
		if parseErr != nil || hasInlineInput == hasUpload {
			return nil, errors.New("PARAMS: provide either rawBase64 or uploadId")
		}
		var raw []byte
		if hasUpload {
			upload := p.uploads.remove(request.UploadID)
			if upload == nil || len(upload.data) != upload.total {
				return nil, errors.New("UPLOAD: incomplete or expired input, retry decoding")
			}
			raw = upload.data
		} else {
			var err error
			raw, err = decodeBase64(*request.RawBase64)
			if err != nil {
				return nil, err
			}
		}
		compiled, err := prepare(request.Config)
		if err != nil {
			return nil, err
		}
		value, info, err := decodeValue(raw, request.Config, compiled)
		if err != nil {
			return nil, err
		}
		return map[string]any{
			"format": "json", "value": value, "wrapped": info.wrapped, "inputBytes": len(raw),
			"hasUnknownFields":         info.hasTopLevelUnknown || info.hasNestedUnknown,
			"hasTopLevelUnknownFields": info.hasTopLevelUnknown, "hasNestedUnknownFields": info.hasNestedUnknown,
		}, nil
	case redisDecodeMethod:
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
		p.refreshDecoder()
		p.mu.RLock()
		config, compiled, loadError := p.store.Profiles[p.store.Active], p.compiled, p.loadError
		p.mu.RUnlock()
		if loadError != nil {
			return nil, loadError
		}
		if config == nil {
			return nil, errors.New("NOT_CONFIGURED: open Protobuf workbench, import .proto files and save the active message type")
		}
		value, info, err := decodeValue(raw, *config, compiled)
		if err != nil {
			return nil, err
		}
		if info.onlyUnknown {
			return nil, errors.New("PROTOBUF_UNKNOWN_ONLY: no recognized top-level fields")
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
