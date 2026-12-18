package main

import (
	"encoding/base64"
	"testing"
)

func TestDecodeUploads(t *testing.T) {
	p := newPlugin(t.TempDir())
	chunk := func(c decodeChunk, wantError string) string {
		t.Helper()
		result := profileRPC(t, p, "protobuf/decode/chunk", c, wantError)
		id, _ := result["uploadId"].(string)
		if wantError == "" && (id == "" || c.UploadID != "" && c.UploadID != id) {
			t.Fatal("missing or changed upload id")
		}
		return id
	}
	decode := func(id, wantError string) map[string]any {
		t.Helper()
		return profileRPC(t, p, "protobuf/decode", map[string]any{"config": exampleConfig(), "uploadId": id}, wantError)
	}
	// 1. 未知字段占满前一块并跨块，末尾的已知字段必须成功解码。
	raw := make([]byte, maxPayload)
	copy(raw, []byte{0x7a, 0xfa, 0xff, 0x7f})
	copy(raw[maxPayload-2:], []byte{8, 42})
	first := decodeChunk{Total: len(raw), RawBase64: base64.StdEncoding.EncodeToString(raw[:chunkBytes])}
	a := chunk(first, "")
	small := decodeChunk{Total: 2, RawBase64: "CAc="}
	b := chunk(small, "")
	chunk(small, "BUSY")
	last := decodeChunk{UploadID: a, Total: len(raw), Offset: chunkBytes, RawBase64: base64.StdEncoding.EncodeToString(raw[chunkBytes:])}
	chunk(last, "")
	chunk(last, "UPLOAD")
	if got := decode(b, "")["value"].(map[string]any)["id"]; got != "7" {
		t.Fatalf("mixed uploads: %v", got)
	}
	result := decode(a, "")
	if result["value"].(map[string]any)["id"] != "42" || result["inputBytes"] != maxPayload || result["hasUnknownFields"] != true {
		t.Fatalf("incorrect reassembly: %v", result)
	}
	decode(a, "UPLOAD")

	// 2. 不完整、无效、超限和已取消的输入均不能解码。
	chunk(decodeChunk{Total: maxPayload + 1}, "PAYLOAD_LIMIT")
	chunk(decodeChunk{Total: 2, RawBase64: "!!!!"}, "BASE64")
	chunk(decodeChunk{Total: 3, RawBase64: "CAc="}, "UPLOAD")
	chunk(decodeChunk{UploadID: "expired", Offset: 1, Total: 3, RawBase64: "CAc="}, "UPLOAD")
	decode(chunk(first, ""), "UPLOAD")
	id := chunk(small, "")
	profileRPC(t, p, "protobuf/decode", map[string]any{"uploadId": id, "rawBase64": ""}, "PARAMS")
	profileRPC(t, p, "protobuf/decode/cancel", map[string]string{"uploadId": id}, "")
	decode(id, "UPLOAD")
}
