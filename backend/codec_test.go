package main

import (
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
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
	data, err := os.ReadFile(filepath.Join(dir, "active-profile.json"))
	if err != nil || strings.Contains(string(data), "rawBase64") {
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
