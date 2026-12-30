package main

import (
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	sdk "github.com/t8y2/dbx/plugins/sdk/go/dbx-plugin-sdk"
	"google.golang.org/protobuf/encoding/protowire"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
)

func exampleConfig() Config {
	return Config{Version: 1, Files: map[string]string{"example.proto": `syntax="proto3"; package example; message Record { int64 id=1; sint64 delta=2; string label=3; bool enabled=4; }`}, MessageType: "example.Record", Wrapper: "auto", EmitDefaults: true}
}
func wrappedBytes(raw []byte) []byte {
	header := []byte{0xac, 0xed, 0, 5, 0x75, 0x72, 0, 2, 0x5b, 0x42, 0xac, 0xf3, 0x17, 0xf8, 6, 8, 0x54, 0xe0, 2, 0, 0, 0x78, 0x70}
	header = binary.BigEndian.AppendUint32(header, uint32(len(raw)))
	return append(header, raw...)
}
func decodeTest(t *testing.T, c Config, raw []byte) any {
	t.Helper()
	compiled, err := prepare(c)
	if err != nil {
		t.Fatal(err)
	}
	value, _, err := decodeValue(raw, c, compiled)
	if err != nil {
		t.Fatal(err)
	}
	return value
}

func TestPrecisionSignedDefaultsAndWrapper(t *testing.T) {
	raw := protowire.AppendTag(nil, 1, protowire.VarintType)
	raw = protowire.AppendVarint(raw, 9223372036854775807)
	raw = protowire.AppendTag(raw, 2, protowire.VarintType)
	raw = protowire.AppendVarint(raw, protowire.EncodeZigZag(-17))
	raw = protowire.AppendTag(raw, 3, protowire.BytesType)
	raw = protowire.AppendString(raw, "中文")
	for _, payload := range [][]byte{raw, wrappedBytes(raw)} {
		value := decodeTest(t, exampleConfig(), payload).(map[string]any)
		if value["id"] != "9223372036854775807" || value["delta"] != "-17" || value["label"] != "中文" || value["enabled"] != false {
			t.Fatalf("unexpected JSON: %v", value)
		}
	}
}

func TestImportsCollectionsAndAny(t *testing.T) {
	c := Config{Version: 1, Wrapper: "protobuf", MessageType: "example.Record", Files: map[string]string{
		"common/types.proto": `syntax="proto3"; package common; message Child { string name=1; }`,
		"record.proto":       `syntax="proto3";package example;import "common/types.proto";import "google/protobuf/any.proto";message Record { map<string,int64> counters=1; repeated common.Child children=2; enum State { ZERO=0; READY=1; } State state=3; oneof choice { string text=4; int32 number=5; } google.protobuf.Any detail=6; bytes raw=7; }`}}
	mapEntry := protowire.AppendString(protowire.AppendTag(nil, 1, protowire.BytesType), "x")
	mapEntry = protowire.AppendVarint(protowire.AppendTag(mapEntry, 2, protowire.VarintType), 9007199254740993)
	child := protowire.AppendString(protowire.AppendTag(nil, 1, protowire.BytesType), "Ada")
	anyMessage := protowire.AppendString(protowire.AppendTag(nil, 1, protowire.BytesType), "type.googleapis.com/common.Child")
	anyMessage = protowire.AppendBytes(protowire.AppendTag(anyMessage, 2, protowire.BytesType), child)
	raw := protowire.AppendBytes(protowire.AppendTag(nil, 1, protowire.BytesType), mapEntry)
	raw = protowire.AppendBytes(protowire.AppendTag(raw, 2, protowire.BytesType), child)
	raw = protowire.AppendVarint(protowire.AppendTag(raw, 3, protowire.VarintType), 1)
	raw = protowire.AppendString(protowire.AppendTag(raw, 4, protowire.BytesType), "yes")
	raw = protowire.AppendBytes(protowire.AppendTag(raw, 6, protowire.BytesType), anyMessage)
	raw = protowire.AppendBytes(protowire.AppendTag(raw, 7, protowire.BytesType), []byte{0, 255})
	value := decodeTest(t, c, raw).(map[string]any)
	if value["counters"].(map[string]any)["x"] != "9007199254740993" || value["state"] != "READY" || value["text"] != "yes" || value["raw"] != "AP8=" || value["detail"].(map[string]any)["name"] != "Ada" {
		t.Fatalf("unexpected JSON: %v", value)
	}
	if _, ok := value["number"]; ok {
		t.Fatal("inactive oneof emitted")
	}
}

func TestProto2RequiredAndDefaults(t *testing.T) {
	c := Config{Version: 1, Wrapper: "protobuf", MessageType: "Record", Files: map[string]string{"a.proto": `syntax="proto2";message Record { required int32 id=1; optional string label=2 [default="fallback"]; }`}}
	compiled, err := prepare(c)
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err := decodeValue(nil, c, compiled); err == nil {
		t.Fatal("missing required field accepted")
	}
	if value := decodeTest(t, c, []byte{8, 1}).(map[string]any); value["id"] != json.Number("1") {
		t.Fatal(value)
	}
}

func TestStandardUnknownDuplicateAndEmpty(t *testing.T) {
	c := exampleConfig()
	value := decodeTest(t, c, []byte{8, 1, 8, 2, 0x98, 6, 1}).(map[string]any)
	if value["id"] != "2" {
		t.Fatal("singular duplicate should use last value")
	}
	if decodeTest(t, c, nil).(map[string]any)["id"] != "0" {
		t.Fatal("empty message should retain defaults")
	}
	c.EmitDefaults = false
	if len(decodeTest(t, c, nil).(map[string]any)) != 0 {
		t.Fatal("defaults should be omitted")
	}
}

func TestRedisUnknownFieldBoundary(t *testing.T) {
	p := newPlugin(t.TempDir())
	c := exampleConfig()
	for _, defaults := range []bool{true, false} {
		c.EmitDefaults = defaults
		profileRPC(t, p, "protobuf/config/save", c, "")
		for _, tc := range []struct {
			name        string
			raw         []byte
			onlyUnknown bool
		}{
			{"empty", nil, false},
			{"unknown", []byte{0x78, 1}, true},
			{"multiple unknown", []byte{0x78, 0, 0x82, 1, 0}, true},
			{"wrong wire type", []byte{0x0a, 1, 1}, true},
			{"explicit zero", []byte{8, 0}, false},
			{"known and unknown", []byte{8, 1, 0x78, 1}, false},
			{"unknown and explicit false", []byte{0x78, 1, 0x20, 0}, false},
			{"overwritten by zero", []byte{8, 1, 8, 0, 0x78, 1}, false},
		} {
			for _, raw := range [][]byte{tc.raw, wrappedBytes(tc.raw)} {
				params, err := json.Marshal(map[string]string{"codecId": "protobuf", "rawBase64": base64.StdEncoding.EncodeToString(raw)})
				if err != nil {
					t.Fatal(err)
				}
				result, failure := p.Handle(sdk.RequestContext{}, "redis/codec/decode", params, nil)
				if tc.onlyUnknown {
					if result != nil || failure == nil || failure.Code != -32000 || !strings.HasPrefix(failure.Message, "PROTOBUF_UNKNOWN_ONLY: ") || !strings.Contains(failure.Message, "Schema 和消息类型") {
						t.Fatalf("%s: expected schema hint, got %v, %v", tc.name, result, failure)
					}
				} else if failure != nil || result == nil {
					t.Fatalf("%s: unexpected rejection: %v", tc.name, failure)
				}
			}
		}
	}
}

func TestNestedUnknownFields(t *testing.T) {
	config := Config{Version: 1, Wrapper: "auto", MessageType: "Parent", Files: map[string]string{
		"parent.proto": `syntax="proto3";
			message Parent {
				Child child=1;
				repeated Child children=2;
				map<string, Child> labels=3;
				oneof choice { Child chosen=4; }
			}
			message Child { int32 id=1; Child next=2; }`,
	}}
	p := newPlugin(t.TempDir())
	profileRPC(t, p, "protobuf/config/save", config, "")
	for _, tc := range []struct {
		name        string
		raw         []byte
		nested, top bool
	}{
		{"empty child", []byte{10, 0}, false, false},
		{"known zero", []byte{10, 2, 8, 0}, false, false},
		{"child", []byte{10, 2, 24, 7}, true, false},
		{"grandchild", []byte{10, 4, 18, 2, 24, 7}, true, false},
		{"list", []byte{18, 2, 8, 1, 18, 2, 24, 7}, true, false},
		{"map value", []byte{26, 7, 10, 1, 'k', 18, 2, 24, 7}, true, false},
		{"oneof", []byte{34, 2, 24, 7}, true, false},
		{"top and known child", []byte{40, 1, 10, 0}, false, true},
		{"top and child", []byte{40, 1, 10, 2, 24, 7}, true, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			input := base64.StdEncoding.EncodeToString(tc.raw)
			trial := profileRPC(t, p, "protobuf/decode", map[string]any{"config": config, "rawBase64": input}, "")
			if trial["hasNestedUnknownFields"] != tc.nested || trial["hasTopLevelUnknownFields"] != tc.top || trial["hasUnknownFields"] != (tc.top || tc.nested) {
				t.Fatalf("unexpected flags: %v", trial)
			}
			// 顶层已识别的父消息仍能在 Redis 详情展示，工作台提示不进入 Redis 返回值。
			redis := profileRPC(t, p, redisDecodeMethod, map[string]string{"codecId": "protobuf", "rawBase64": input}, "")
			if len(redis) != 2 || redis["format"] != "json" || redis["value"] == nil {
				t.Fatalf("unexpected Redis result: %v", redis)
			}
		})
	}
}

func TestRedisErrorLocalization(t *testing.T) {
	p := newPlugin(t.TempDir())
	check := func(data, prefix string) {
		t.Helper()
		params := json.RawMessage(`{"codecId":"protobuf","rawBase64":"` + data + `"}`)
		result, failure := p.Handle(sdk.RequestContext{}, "redis/codec/decode", params, nil)
		if result != nil || failure == nil || failure.Code != -32000 || !strings.HasPrefix(failure.Message, prefix) {
			t.Fatalf("expected %q, got %v, %v", prefix, result, failure)
		}
	}
	check("CAE=", "NOT_CONFIGURED: 请")
	check("!", "BASE64: 输入")
	c := exampleConfig()
	profileRPC(t, p, "protobuf/config/save", c, "")
	check("CIA=", "PROTOBUF_DECODE: 解码失败")
	check(base64.StdEncoding.EncodeToString(wrappedBytes([]byte{8, 1})[:28]), "JDK_LENGTH: JDK byte[] 长度")
	c.Wrapper = "jdk-byte-array"
	profileRPC(t, p, "protobuf/config/save", c, "")
	check("CAE=", "JDK_HEADER: 未检测到")
	for range cap(p.slots) {
		p.slots <- struct{}{}
	}
	check("CAE=", "BUSY: 解码器正忙")
	_, failure := p.Handle(sdk.RequestContext{}, "protobuf/decode", nil, nil)
	if failure == nil || !strings.HasPrefix(failure.Message, "BUSY: decoder") {
		t.Fatal("workbench message changed", failure)
	}
}

func TestInvalidSchemasAndLimits(t *testing.T) {
	cases := []map[string]string{nil, {"../a.proto": "message A {}"}, {"/a.proto": "message A {}"}, {"a.proto": "syntax=oops"}, {"a.proto": `syntax="proto3";import "absent.proto";message A{}`}, {"a.proto": strings.Repeat(" ", maxSchemas+1)}}
	for i, files := range cases {
		if _, err := compileSchema(files); err == nil {
			t.Fatalf("invalid schema %d accepted", i)
		}
	}
	c := exampleConfig()
	c.MessageType = "missing"
	if _, err := prepare(c); err == nil {
		t.Fatal("unknown message accepted")
	}
}

func TestInvalidPayloadsAndWrappers(t *testing.T) {
	c := exampleConfig()
	compiled, err := prepare(c)
	if err != nil {
		t.Fatal(err)
	}
	for _, raw := range [][]byte{{8, 128}, {0}, {0x1a, 2, 0xff, 0xff}, make([]byte, maxPayload+1), {0xac, 0xed, 0, 5}, append(wrappedBytes([]byte{8, 1}), 0)} {
		if _, _, err := decodeValue(raw, c, compiled); err == nil {
			t.Fatalf("invalid payload accepted: %d bytes", len(raw))
		}
	}
	c.Wrapper = "jdk-byte-array"
	if _, _, err := decodeValue([]byte{8, 1}, c, compiled); err == nil {
		t.Fatal("raw accepted in required wrapper mode")
	}
	for _, s := range []string{"AB==", "AA", "AA==\n", "??=="} {
		if _, err := decodeBase64(s); err == nil {
			t.Fatalf("noncanonical base64 accepted %q", s)
		}
	}
}

func TestProfilePersistenceFailureAndRPC(t *testing.T) {
	dir := t.TempDir()
	p := newPlugin(dir)
	raw := base64.StdEncoding.EncodeToString([]byte{8, 1})
	request, _ := json.Marshal(map[string]any{"codecId": "protobuf", "rawBase64": raw})
	if _, err := p.handle("redis/codec/decode", request); err == nil {
		t.Fatal("unconfigured codec accepted")
	}
	c := exampleConfig()
	params, _ := json.Marshal(c)
	if _, err := p.handle("protobuf/config/save", params); err != nil {
		t.Fatal(err)
	}
	loaded := newPlugin(dir)
	result, err := loaded.handle("redis/codec/decode", request)
	if err != nil {
		t.Fatal(err)
	}
	if result.(map[string]any)["value"].(map[string]any)["id"] != "1" {
		t.Fatal(result)
	}
	c.MessageType = "wrong"
	params, _ = json.Marshal(c)
	if _, err := loaded.handle("protobuf/config/save", params); err == nil {
		t.Fatal("invalid save accepted")
	}
	if _, err := loaded.handle("redis/codec/decode", request); err != nil {
		t.Fatal("failed save replaced active config", err)
	}
	c = exampleConfig()
	c.EmitDefaults = false
	params, _ = json.Marshal(c)
	if _, err := loaded.handle("protobuf/config/save", params); err != nil {
		t.Fatal("replacing profile failed", err)
	}
	data, err := os.ReadFile(filepath.Join(dir, "profiles.json"))
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(data), "rawBase64") {
		t.Fatal("profile includes payload")
	}
}

func TestConcurrentSaveAndDecode(t *testing.T) {
	p := newPlugin(t.TempDir())
	c := exampleConfig()
	compiled, _ := prepare(c)
	if err := p.save(c, compiled); err != nil {
		t.Fatal(err)
	}
	request := json.RawMessage(`{"codecId":"protobuf","rawBase64":"CAE="}`)
	var group sync.WaitGroup
	for i := 0; i < 12; i++ {
		group.Add(1)
		go func(i int) {
			defer group.Done()
			if i%3 == 0 {
				if err := p.save(c, compiled); err != nil {
					t.Error(err)
				}
			} else if _, err := p.handle("redis/codec/decode", request); err != nil {
				t.Error(err)
			}
		}(i)
	}
	group.Wait()
}

func TestCompactJSONOutputLimit(t *testing.T) {
	config := Config{Version: 1, Files: map[string]string{"list.proto": `syntax="proto3";message List {repeated string data=1;}`}, MessageType: "List", Wrapper: "auto"}
	compiled, err := prepare(config)
	if err != nil {
		t.Fatal(err)
	}
	// 大量短元素产生可选的分隔空格。字符串内部的空白必须完整保留。
	const count = 20000
	values := make([]string, count)
	for i := range values {
		values[i] = "a b"
	}
	data, err := json.Marshal(map[string][]string{"data": values})
	if err != nil {
		t.Fatal(err)
	}
	for _, extra := range []int{0, 1} {
		values[0] = "a b" + strings.Repeat(" ", maxPayload-len(data)+extra)
		var raw []byte
		for _, value := range values {
			raw = protowire.AppendString(protowire.AppendTag(raw, 1, protowire.BytesType), value)
		}
		result, _, err := decodeValue(raw, config, compiled)
		if extra == 1 {
			if err == nil || !strings.Contains(err.Error(), "OUTPUT_LIMIT") {
				t.Fatalf("oversized output: %v", err)
			}
		} else if err != nil || result.(map[string]any)["data"].([]any)[0] != values[0] {
			t.Fatalf("valid output at 2 MiB: %v", err)
		}
	}
}
