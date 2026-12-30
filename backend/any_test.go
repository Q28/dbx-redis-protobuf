package main

import (
	"encoding/base64"
	"testing"

	"google.golang.org/protobuf/encoding/protowire"
)

func TestAnyValidation(t *testing.T) {
	config := Config{Version: 1, Wrapper: "auto", MessageType: "Event", Files: map[string]string{
		"event.proto": `syntax="proto3"; import "google/protobuf/any.proto";
			message Event {
				oneof item { google.protobuf.Any body=1; }
				repeated google.protobuf.Any list=2;
				map<string, google.protobuf.Any> labels=3;
				Event next=4;
			}`,
		"order.proto": `syntax="proto2"; message Order { required int64 id=1; }`,
	}}
	field := func(n protowire.Number, b []byte) []byte {
		return protowire.AppendBytes(protowire.AppendTag(nil, n, protowire.BytesType), b)
	}
	wrap := func(name string, b []byte) []byte {
		return append(field(1, []byte("type.googleapis.com/"+name)), field(2, b)...)
	}
	nest := func(depth int, b []byte) []byte {
		for i := 0; i < depth; i++ {
			b = field(4, b)
		}
		return b
	}
	valid, missing := wrap("Order", []byte{8, 42}), wrap("Order", nil)
	// Event → Any → Event 共占三层，外部和内部的 next 共用余下的 61 层。
	event := func(inner int) []byte {
		return nest(10, field(1, wrap("Event", nest(inner, nil))))
	}
	p := newPlugin(t.TempDir())
	profileRPC(t, p, "protobuf/config/save", config, "")
	t.Run("unknown field inside Any", func(t *testing.T) {
		raw := field(1, wrap(anyTypeName, wrap("Order", []byte{8, 42, 16, 7})))
		result := profileRPC(t, p, "protobuf/decode", map[string]any{
			"config": config, "rawBase64": base64.StdEncoding.EncodeToString(raw),
		}, "")
		if result["hasNestedUnknownFields"] != true || result["hasUnknownFields"] != true {
			t.Fatalf("missing nested warning: %v", result)
		}
	})
	for _, tc := range []struct {
		name string
		data []byte
		code string
	}{
		{"empty", field(1, nil), ""},
		{"valid", field(1, valid), ""},
		{"missing required", field(1, missing), "PROTOBUF_DECODE"},
		{"repeated", append(field(2, valid), field(2, missing)...), "PROTOBUF_DECODE"},
		{"map", field(3, append(field(1, []byte("k")), field(2, missing)...)), "PROTOBUF_DECODE"},
		{"unknown", field(1, wrap("Missing", nil)), "PROTOBUF_JSON"},
		{"nested valid", field(1, wrap(anyTypeName, valid)), ""},
		{"nested invalid", field(1, wrap(anyTypeName, missing)), "PROTOBUF_DECODE"},
		{"64 levels", event(51), ""},
		{"65 levels", event(52), "PROTOBUF_DECODE"},
		{"no remaining depth", nest(62, field(1, valid)), "PROTOBUF_DECODE"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			for _, raw := range [][]byte{tc.data, wrappedBytes(tc.data)} {
				input := base64.StdEncoding.EncodeToString(raw)
				profileRPC(t, p, "protobuf/decode", map[string]any{"config": config, "rawBase64": input}, tc.code)
				profileRPC(t, p, redisDecodeMethod, map[string]string{"codecId": "protobuf", "rawBase64": input}, tc.code)
			}
		})
	}
}
