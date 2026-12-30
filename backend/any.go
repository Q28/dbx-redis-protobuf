package main

import (
	"errors"

	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protoreflect"
)

const anyTypeName = "google.protobuf.Any"

var errMessageDepth = errors.New("PROTOBUF_DECODE: message nesting exceeds 64 levels")

// remaining 包含当前层。兄弟节点分别继承相同的剩余深度。
func (c *compiledSchema) validateEmbedded(m protoreflect.Message, remaining int, info *decodeInfo) error {
	if remaining <= 0 {
		return errMessageDepth
	}
	if remaining < maxMessageDepth && len(m.GetUnknown()) > 0 {
		info.hasNestedUnknown = true
	}
	if m.Descriptor().FullName() == anyTypeName {
		return c.validateAny(m, remaining-1, info)
	}

	// 1. 只遍历实际出现的消息字段，包括 oneof、列表和 map 的消息值。
	var err error
	m.Range(func(fd protoreflect.FieldDescriptor, v protoreflect.Value) bool {
		switch {
		case fd.Message() == nil:
			return true
		case fd.IsMap():
			if fd.MapValue().Message() != nil {
				v.Map().Range(func(_ protoreflect.MapKey, value protoreflect.Value) bool {
					err = c.validateEmbedded(value.Message(), remaining-1, info)
					return err == nil
				})
			}
		case fd.IsList():
			list := v.List()
			for i := 0; i < list.Len() && err == nil; i++ {
				err = c.validateEmbedded(list.Get(i).Message(), remaining-1, info)
			}
		default:
			err = c.validateEmbedded(v.Message(), remaining-1, info)
		}
		return err == nil
	})
	return err
}

func (c *compiledSchema) validateAny(m protoreflect.Message, remaining int, info *decodeInfo) error {
	fields := m.Descriptor().Fields()
	url, data := fields.ByNumber(1), fields.ByNumber(2)
	if url == nil || data == nil || url.Kind() != protoreflect.StringKind || data.Kind() != protoreflect.BytesKind || url.IsList() || data.IsList() {
		return errors.New("PROTOBUF_JSON: invalid Any descriptor")
	}
	// 2. 空 Any 可表示为 {}。未知类型仍使用原有的 JSON 错误码。
	if !m.Has(url) && !m.Has(data) {
		return nil
	}
	mt, err := c.types.FindMessageByURL(m.Get(url).String())
	if err != nil {
		return errors.New("PROTOBUF_JSON: cannot resolve Any type")
	}
	// 3. RecursionLimit 为 0 会启用库默认值，必须在解包前拒绝。默认严格校验 proto2 必填字段。
	if remaining <= 0 {
		return errMessageDepth
	}
	inner := mt.New()
	opts := proto.UnmarshalOptions{RecursionLimit: remaining, Resolver: c.types}
	if err := opts.Unmarshal(m.Get(data).Bytes(), inner.Interface()); err != nil {
		return errors.New("PROTOBUF_DECODE: invalid or incomplete Any message")
	}
	return c.validateEmbedded(inner, remaining, info)
}
