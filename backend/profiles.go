package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"
)

const (
	defaultProfile = "Default"
	maxStoreBytes  = 32 * 1024 * 1024
)

// 配置名仅作为索引，不参与文件路径拼接。发布到内存后不再修改原集合。
type profileStore struct {
	Version  int                `json:"version"`
	Active   string             `json:"active"`
	Profiles map[string]*Config `json:"profiles"`
}

type profileRequest struct {
	Name         string `json:"name"`
	OriginalName string `json:"originalName"`
	Config       Config `json:"config"`
	Activate     bool   `json:"activate"`
}

func validName(name string) bool {
	return name != "" && strings.TrimSpace(name) == name && utf8.RuneCountInString(name) <= 80 && strings.IndexFunc(name, unicode.IsControl) < 0
}

func readProfiles(directory string) (profileStore, error) {
	store := profileStore{Profiles: make(map[string]*Config)}
	file, err := os.Open(filepath.Join(directory, "profiles.json"))
	legacy := errors.Is(err, os.ErrNotExist)
	limit := int64(maxStoreBytes)
	if legacy {
		store.Version = 2
		// 1. 升级时只读旧文件，首次成功写入新集合后不再回退。
		limit = 4 * 1024 * 1024
		file, err = os.Open(filepath.Join(directory, "active-profile.json"))
		if errors.Is(err, os.ErrNotExist) {
			return store, nil
		}
	}
	if err != nil {
		return store, errors.New("CONFIG_READ: cannot open saved profiles")
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, limit+1))
	if err != nil || int64(len(data)) > limit {
		return store, errors.New("CONFIG_READ: cannot read saved profiles")
	}
	invalid := errors.New("CONFIG_READ: invalid saved profiles")
	if legacy {
		var config Config
		if json.Unmarshal(data, &config) != nil {
			return store, invalid
		}
		store.Active = defaultProfile
		store.Profiles[defaultProfile] = &config
	} else if json.Unmarshal(data, &store) != nil || store.Version != 2 || store.Profiles[store.Active] == nil {
		return store, invalid
	}
	for name, config := range store.Profiles {
		if !validName(name) || config == nil || config.Version != 1 {
			return store, invalid
		}
	}
	return store, nil
}

func newPlugin(directory string) *plugin {
	p := &plugin{file: filepath.Join(directory, "profiles.json"), slots: make(chan struct{}, 2)}
	store, err := readProfiles(directory)
	if err == nil && store.Active != "" {
		p.compiled, err = prepare(*store.Profiles[store.Active])
		if err != nil {
			err = fmt.Errorf("CONFIG_READ: %w", err)
		}
	}
	if err != nil {
		p.loadError = err
		return p
	}
	p.store = store
	return p
}

func (p *plugin) persist(store profileStore, compiled *compiledSchema) error {
	data, err := json.Marshal(store)
	if err != nil {
		return err
	}
	if len(data) > maxStoreBytes {
		return errors.New("PROFILE_LIMIT: saved profiles exceed 32 MiB")
	}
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
	p.mu.Lock()
	p.store, p.compiled = store, compiled
	p.loadError = nil
	p.mu.Unlock()
	return nil
}

func profileView(store profileStore, name string, compiled *compiledSchema) map[string]any {
	config := store.Profiles[name]
	view := map[string]any{
		"configured": store.Active != "", "activeName": store.Active,
		"names": slices.Sorted(maps.Keys(store.Profiles)), "name": name, "config": config, "warning": "",
	}
	if compiled != nil {
		view["messageTypes"] = compiled.names
		view["builtinTypes"] = compiled.builtins
	}
	if active := store.Profiles[store.Active]; active != nil {
		view["activeMessageType"] = active.MessageType
	}
	return view
}

func (p *plugin) getProfile(name string) (any, error) {
	p.mu.RLock()
	store, compiled, loadError := p.store, p.compiled, p.loadError
	p.mu.RUnlock()
	if loadError != nil {
		view := profileView(store, "", nil)
		view["warning"] = loadError.Error()
		return view, nil
	}
	if name == "" {
		name = store.Active
	}
	if name != store.Active {
		c := store.Profiles[name]
		if c == nil {
			return nil, errors.New("PROFILE_MISSING: profile no longer exists")
		}
		var err error
		compiled, err = prepare(*c)
		if err != nil {
			return nil, err
		}
	}
	return profileView(store, name, compiled), nil
}

// 旧版保存接口继续更新当前生效项，首次保存使用默认名称。
func (p *plugin) save(config Config, compiled *compiledSchema) error {
	_, err := p.changeProfile("protobuf/config/save", profileRequest{Config: config, Activate: true}, compiled)
	return err
}

func (p *plugin) changeProfile(method string, request profileRequest, compiled *compiledSchema) (any, error) {
	// 1. 串行处理写操作，编译及落盘期间 Redis 仍可读取上一次完整快照。
	p.writeMu.Lock()
	defer p.writeMu.Unlock()
	next, activeCompiled := p.store, p.compiled
	if p.loadError != nil {
		// 旧文件损坏仍可另存到新文件，禁止用空集合覆盖读取失败的多配置文件。
		if _, err := os.Stat(p.file); !errors.Is(err, os.ErrNotExist) {
			return nil, p.loadError
		}
		next = profileStore{Version: 2, Profiles: make(map[string]*Config)}
	}
	next.Profiles = maps.Clone(next.Profiles)
	name := request.Name
	if method == "protobuf/config/save" {
		name = next.Active
		request.OriginalName = name
		if name == "" {
			name = defaultProfile
		}
	}
	if !validName(name) {
		return nil, errors.New("PROFILE_NAME: enter a name of 1–80 characters")
	}
	existing := next.Profiles[name]
	missing := errors.New("PROFILE_MISSING: profile no longer exists")
	switch method {
	case "protobuf/profile/save", "protobuf/config/save":
		old := request.OriginalName
		if old != "" && next.Profiles[old] == nil {
			return nil, missing
		}
		if existing != nil && name != old {
			return nil, errors.New("PROFILE_EXISTS: name already in use")
		}
		if !request.Activate && (next.Active == "" || old == next.Active) {
			return nil, errors.New("PROFILE_ACTIVE: use save and activate for this profile")
		}
		if old != "" {
			delete(next.Profiles, old)
		}
		next.Profiles[name] = &request.Config
		if request.Activate {
			next.Active, activeCompiled = name, compiled
		}
	case "protobuf/profile/activate":
		if existing == nil {
			return nil, missing
		}
		var err error
		compiled, err = prepare(*existing)
		if err != nil {
			return nil, err
		}
		next.Active, activeCompiled = name, compiled
	case "protobuf/profile/delete":
		if existing == nil {
			return nil, missing
		}
		if name == next.Active {
			return nil, errors.New("PROFILE_ACTIVE: activate another profile before deleting this one")
		}
		delete(next.Profiles, name)
		name, compiled = next.Active, activeCompiled
	default:
		return nil, errors.New("METHOD_NOT_FOUND")
	}
	// 2. 生效指针和所有配置一次性替换，失败时不改变内存或原文件。
	if err := p.persist(next, activeCompiled); err != nil {
		return nil, err
	}
	return profileView(next, name, compiled), nil
}
