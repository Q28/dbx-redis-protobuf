package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/bufbuild/protocompile"
	"google.golang.org/protobuf/encoding/protojson"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/reflect/protoregistry"
	"google.golang.org/protobuf/types/dynamicpb"
	"path"
	"sort"
	"strings"
	"time"
)

const maxPayload = 2 * 1024 * 1024
const maxSchemas = 512 * 1024
const maxMessageDepth = 64

// Config 只持久化 Schema 和显示选项，不保存待解码载荷。
type Config struct {
	Version      int               `json:"version"`
	Files        map[string]string `json:"files"`
	MessageType  string            `json:"messageType"`
	Wrapper      string            `json:"wrapper"`
	EmitDefaults bool              `json:"emitDefaults"`
}
type compiledSchema struct {
	messages map[string]protoreflect.MessageDescriptor
	names    []string
	builtins []string
	types    *protoregistry.Types
}

func compileSchema(files map[string]string) (*compiledSchema, error) {
	if len(files) == 0 || len(files) > 32 {
		return nil, errors.New("SCHEMA_FILES: provide 1–32 .proto files")
	}
	names := make([]string, 0, len(files))
	size := 0
	for name, content := range files {
		if name == "" || path.IsAbs(name) || strings.ContainsAny(name, "\\:\x00") || path.Clean(name) != name || strings.HasPrefix(name, "../") || !strings.HasSuffix(name, ".proto") {
			return nil, errors.New("SCHEMA_PATH: use relative .proto import paths without parent traversal")
		}
		size += len(name) + len(content)
		if size > maxSchemas {
			return nil, errors.New("SCHEMA_LIMIT: schema bundle exceeds 512 KiB")
		}
		names = append(names, name)
	}
	sort.Strings(names)
	// 1. import 只从上传的虚拟文件集和内置标准定义解析，不读取任意本机路径或网络。
	resolver := protocompile.WithStandardImports(&protocompile.SourceResolver{Accessor: protocompile.SourceAccessorFromMap(files)})
	compiler := protocompile.Compiler{Resolver: resolver, MaxParallelism: 2}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	descriptors, err := compiler.Compile(ctx, names...)
	if err != nil {
		return nil, fmt.Errorf("SCHEMA_COMPILE: %w", err)
	}
	result := &compiledSchema{messages: map[string]protoreflect.MessageDescriptor{}, types: new(protoregistry.Types)}
	var visit func(protoreflect.MessageDescriptors)
	visit = func(messages protoreflect.MessageDescriptors) {
		for i := 0; i < messages.Len(); i++ {
			m := messages.Get(i)
			_ = result.types.RegisterMessage(dynamicpb.NewMessageType(m))
			if !m.IsMapEntry() {
				result.messages[string(m.FullName())] = m
			}
			visit(m.Messages())
		}
	}
	visited := map[string]bool{}
	var visitFile func(protoreflect.FileDescriptor)
	visitFile = func(file protoreflect.FileDescriptor) {
		if visited[file.Path()] {
			return
		}
		visited[file.Path()] = true
		visit(file.Messages())
		for i := 0; i < file.Imports().Len(); i++ {
			visitFile(file.Imports().Get(i).FileDescriptor)
		}
	}
	for _, file := range descriptors {
		visitFile(file)
	}
	// 2. 区分用户导入的消息和由标准库补齐的依赖，保留后者供显式选择。
	for name, descriptor := range result.messages {
		if _, imported := files[descriptor.ParentFile().Path()]; imported {
			result.names = append(result.names, name)
		} else {
			result.builtins = append(result.builtins, name)
		}
	}
	sort.Strings(result.names)
	sort.Strings(result.builtins)
	result.names = append(result.names, result.builtins...)
	if len(result.names) == 0 {
		return nil, errors.New("SCHEMA_EMPTY: no message definitions found")
	}
	return result, nil
}

func prepare(config Config) (*compiledSchema, error) {
	if config.Version != 1 {
		return nil, errors.New("CONFIG_VERSION: unsupported profile version")
	}
	switch config.Wrapper {
	case "auto", "protobuf", "jdk-byte-array":
	default:
		return nil, errors.New("WRAPPER: choose auto, protobuf or jdk-byte-array")
	}
	compiled, err := compileSchema(config.Files)
	if err != nil {
		return nil, err
	}
	if _, ok := compiled.messages[config.MessageType]; !ok {
		return nil, errors.New("MESSAGE_TYPE: choose a message from the imported schemas")
	}
	return compiled, nil
}

// unwrapJDK 只读取独立序列化的 byte[]，不加载或实例化 Java 对象。
func unwrapJDK(raw []byte, mode string) ([]byte, bool, error) {
	wrapped := bytes.HasPrefix(raw, []byte{0xac, 0xed, 0, 5})
	if mode == "protobuf" {
		return raw, false, nil
	}
	if !wrapped {
		if mode == "jdk-byte-array" {
			return nil, false, errors.New("JDK_HEADER: expected a serialized Java byte[]")
		}
		return raw, false, nil
	}
	// 2. 校验固定类描述符、长度和尾随内容，拒绝对象、引用流或截断的 byte[]。
	header := []byte{0xac, 0xed, 0, 5, 0x75, 0x72, 0, 2, 0x5b, 0x42, 0xac, 0xf3, 0x17, 0xf8, 6, 8, 0x54, 0xe0, 2, 0, 0, 0x78, 0x70}
	if len(raw) < len(header)+4 || !bytes.Equal(raw[:len(header)], header) {
		return nil, false, errors.New("JDK_FORMAT: only a standalone serialized byte[] is supported")
	}
	length := binary.BigEndian.Uint32(raw[len(header) : len(header)+4])
	if length > maxPayload || int(length) != len(raw)-len(header)-4 {
		return nil, false, errors.New("JDK_LENGTH: invalid or truncated byte[] length")
	}
	return raw[len(header)+4:], true, nil
}

func decodeBase64(value string) ([]byte, error) {
	if len(value) > base64.StdEncoding.EncodedLen(maxPayload) {
		return nil, errors.New("PAYLOAD_LIMIT: input exceeds 2 MiB")
	}
	data, err := base64.StdEncoding.Strict().DecodeString(value)
	if err != nil || base64.StdEncoding.EncodeToString(data) != value {
		return nil, errors.New("BASE64: expected canonical standard Base64")
	}
	if len(data) > maxPayload {
		return nil, errors.New("PAYLOAD_LIMIT: input exceeds 2 MiB")
	}
	return data, nil
}

type decodeInfo struct {
	wrapped            bool
	hasTopLevelUnknown bool
	hasNestedUnknown   bool
	onlyUnknown        bool
}

func decodeValue(raw []byte, config Config, compiled *compiledSchema) (any, decodeInfo, error) {
	if len(raw) > maxPayload {
		return nil, decodeInfo{}, errors.New("PAYLOAD_LIMIT: input exceeds 2 MiB")
	}
	payload, wrapped, err := unwrapJDK(raw, config.Wrapper)
	if err != nil {
		return nil, decodeInfo{}, err
	}
	descriptor, ok := compiled.messages[config.MessageType]
	if !ok {
		return nil, decodeInfo{}, errors.New("MESSAGE_TYPE: configured message is unavailable")
	}
	message := dynamicpb.NewMessage(descriptor)
	if err := (proto.UnmarshalOptions{RecursionLimit: maxMessageDepth, Resolver: compiled.types}).Unmarshal(payload, message); err != nil {
		return nil, decodeInfo{}, errors.New("PROTOBUF_DECODE: bytes do not match a valid message for the selected schema")
	}
	// 2. 仅用顶层未知字段的原始字节数判断是否完全不匹配，保留显式零值和已知的父消息。
	unknownBytes := len(message.GetUnknown())
	info := decodeInfo{
		wrapped:            wrapped,
		hasTopLevelUnknown: unknownBytes > 0,
		onlyUnknown:        unknownBytes > 0 && unknownBytes == len(payload),
	}
	if err := compiled.validateEmbedded(message, maxMessageDepth, &info); err != nil {
		return nil, decodeInfo{}, err
	}
	// 3. 标准 ProtoJSON 保留 enum、bytes 和 oneof 语义，64 位整数输出为字符串。
	encoded, err := (protojson.MarshalOptions{UseProtoNames: true, EmitDefaultValues: config.EmitDefaults, Resolver: compiled.types}).Marshal(message)
	if err != nil {
		return nil, decodeInfo{}, errors.New("PROTOBUF_JSON: cannot render the decoded message")
	}
	// 4. ProtoJSON 在不同构建中可能插入不同数量的空格。仅在可能超限时去除结构空白。
	if len(encoded) > maxPayload {
		var compact bytes.Buffer
		if err := json.Compact(&compact, encoded); err != nil {
			return nil, decodeInfo{}, err
		}
		if compact.Len() > maxPayload {
			return nil, decodeInfo{}, errors.New("OUTPUT_LIMIT: decoded JSON exceeds 2 MiB")
		}
		encoded = compact.Bytes()
	}
	var value any
	decoder := json.NewDecoder(bytes.NewReader(encoded))
	decoder.UseNumber()
	if err := decoder.Decode(&value); err != nil {
		return nil, decodeInfo{}, err
	}
	return value, info, nil
}
