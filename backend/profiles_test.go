package main

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
)

func profileRPC(t *testing.T, p *plugin, method string, request any, wantError string) map[string]any {
	t.Helper()
	params, err := json.Marshal(request)
	if err != nil {
		t.Fatal(err)
	}
	value, err := p.handle(method, params)
	if wantError != "" {
		if err == nil || !strings.Contains(err.Error(), wantError) {
			t.Fatalf("%s: expected %s, got %v", method, wantError, err)
		}
		return nil
	}
	if err != nil {
		t.Fatalf("%s: %v", method, err)
	}
	return value.(map[string]any)
}

func TestProfileLifecycle(t *testing.T) {
	directory := t.TempDir()
	p := newPlugin(directory)
	original := exampleConfig()
	other := Config{Version: 1, Files: map[string]string{"next.proto": `syntax="proto3";message Next { int32 count=1; }`}, MessageType: "Next", Wrapper: "protobuf"}
	save := func(name, old string, config Config, activate bool, wantError string) {
		t.Helper()
		profileRPC(t, p, "protobuf/profile/save", profileRequest{Name: name, OriginalName: old, Config: config, Activate: activate}, wantError)
	}
	redis := func() map[string]any {
		return profileRPC(t, p, "redis/codec/decode", map[string]string{"codecId": "protobuf", "rawBase64": "CAE="}, "")["value"].(map[string]any)
	}
	save("设备", "", original, true, "")
	save("用户", "", other, false, "")
	save("用户", "", original, true, "PROFILE_EXISTS")
	save("用户", "设备", original, true, "PROFILE_EXISTS")
	save("新名称", "不存在", original, true, "PROFILE_MISSING")
	save(" ", "", original, true, "PROFILE_NAME")
	save("设备", "设备", other, false, "PROFILE_ACTIVE")
	bad := other
	bad.MessageType = "Missing"
	save("设备", "设备", bad, true, "MESSAGE_TYPE")
	profileRPC(t, p, "protobuf/profile/delete", profileRequest{Name: "设备"}, "PROFILE_ACTIVE")
	view := profileRPC(t, p, "protobuf/config/get", profileRequest{Name: "用户"}, "")
	if view["activeName"] != "设备" || view["config"].(*Config).MessageType != "Next" || redis()["id"] != "1" {
		t.Fatal("selecting another profile changed the active decoder")
	}
	save("订单", "用户", other, false, "")
	profileRPC(t, p, "protobuf/profile/activate", profileRequest{Name: "用户"}, "PROFILE_MISSING")
	profileRPC(t, p, "protobuf/profile/activate", profileRequest{Name: "订单"}, "")
	p = newPlugin(directory)
	if redis()["count"] != json.Number("1") {
		t.Fatal("active profile did not survive restart")
	}
	profileRPC(t, p, "protobuf/profile/delete", profileRequest{Name: "设备"}, "")
	save("重命名", "订单", other, true, "")
	p = newPlugin(directory)
	if p.store.Active != "重命名" || len(p.store.Profiles) != 1 || redis()["count"] != json.Number("1") {
		t.Fatal("delete or rename was not persisted")
	}
}

func TestLegacyProfileMigration(t *testing.T) {
	dir := t.TempDir()
	old := filepath.Join(dir, "active-profile.json")
	data, err := json.Marshal(exampleConfig())
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(old, data, 0600); err != nil {
		t.Fatal(err)
	}
	p := newPlugin(dir)
	if p.store.Active != defaultProfile || p.compiled == nil {
		t.Fatal("legacy profile unavailable")
	}
	if _, err = os.Stat(p.file); !os.IsNotExist(err) {
		t.Fatal("startup changed files")
	}
	profileRPC(t, p, "protobuf/profile/save", profileRequest{Name: "second", Config: exampleConfig()}, "")
	next := exampleConfig()
	next.EmitDefaults = false
	profileRPC(t, p, "protobuf/config/save", next, "")
	p = newPlugin(dir)
	if len(p.store.Profiles) != 2 || p.store.Profiles[defaultProfile].EmitDefaults || !p.store.Profiles["second"].EmitDefaults {
		t.Fatal("migration or legacy save lost a profile")
	}
	if kept, err := os.ReadFile(old); err != nil || !bytes.Equal(kept, data) {
		t.Fatal("legacy file was changed")
	}
}

func TestProfileWriteFailureKeepsSnapshot(t *testing.T) {
	dir := t.TempDir()
	p := newPlugin(dir)
	profileRPC(t, p, "protobuf/config/save", exampleConfig(), "")
	profileRPC(t, p, "protobuf/profile/save", profileRequest{Name: "other", Config: exampleConfig()}, "")
	p.file = dir
	profileRPC(t, p, "protobuf/profile/activate", profileRequest{Name: "other"}, "CONFIG_WRITE")
	if p.store.Active != defaultProfile || newPlugin(dir).store.Active != defaultProfile {
		t.Fatal("failed activation changed the snapshot")
	}
	file := filepath.Join(dir, "profiles.json")
	if err := os.WriteFile(file, []byte("invalid"), 0600); err != nil {
		t.Fatal(err)
	}
	p = newPlugin(dir)
	profileRPC(t, p, "protobuf/config/save", exampleConfig(), "CONFIG_READ")
	if data, err := os.ReadFile(file); err != nil || string(data) != "invalid" {
		t.Fatal("corrupt file overwritten")
	}
}

func TestConcurrentProfileAdditions(t *testing.T) {
	p := newPlugin(t.TempDir())
	profileRPC(t, p, "protobuf/config/save", exampleConfig(), "")
	var wg sync.WaitGroup
	for _, name := range []string{"one", "two", "three", "four"} {
		wg.Add(1)
		go func() {
			defer wg.Done()
			data, err := json.Marshal(profileRequest{Name: name, Config: exampleConfig()})
			if err != nil {
				t.Error(err)
				return
			}
			if _, err = p.handle("protobuf/profile/save", data); err != nil {
				t.Error(err)
			}
		}()
	}
	wg.Wait()
	if len(p.store.Profiles) != 5 || p.store.Active != defaultProfile {
		t.Fatal("concurrent additions lost updates")
	}
}
