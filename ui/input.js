(function () {
  'use strict';
  const MAX_BYTES = 2 * 1024 * 1024;
  function fromArray(values) {
    if (!Array.isArray(values) || values.length > MAX_BYTES)
      throw new Error('BYTE_ARRAY: expected at most 2 MiB of bytes');
    if (!values.every((value) => Number.isInteger(value) && value >= -128 && value <= 255))
      throw new Error('BYTE_ARRAY: each value must be an integer in -128…255');
    return Uint8Array.from(values, (value) => value & 255);
  }
  function toBase64(bytes) {
    let text = '';
    for (let i = 0; i < bytes.length; i += 8192)
      text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(text);
  }
  function parse(text, encoding) {
    const source = text.trim();
    if (!source && encoding === 'json') return new Uint8Array();
    if (source.length > MAX_BYTES * 6 + 1024)
      throw new Error('INPUT_LIMIT: input text is too large');
    let bytes;
    if (encoding === 'json') {
      const value = JSON.parse(source);
      if (Array.isArray(value)) bytes = fromArray(value);
      else if (value && value.$class === '[B') bytes = fromArray(value.$values);
      else throw new Error('BYTE_ARRAY: expected an array or {"$class":"[B","$values":[…]}');
    } else if (encoding === 'decimal') {
      // 一个逗号可带两侧空白。保留首尾和连续逗号产生的空项，交给整数校验拒绝。
      const parts = source ? source.split(/\s*[,，]\s*|\s+/) : [];
      if (!parts.every((value) => /^-?\d+$/.test(value)))
        throw new Error(
          'DECIMAL: enter integers separated by spaces or commas without empty items',
        );
      bytes = fromArray(parts.map(Number));
    } else if (encoding === 'hex') {
      // 只在完整的字节组之间接受分隔符，不能跨组拼接半个字节。
      const group = /(?:0x)?([0-9a-f]+)/iy;
      const separator = /\s*[:,\-]\s*|\s+/y;
      const invalid = () => new Error('HEX: use two hexadecimal digits per byte');
      const buffer = new Uint8Array(Math.min(MAX_BYTES, Math.floor(source.length / 2)));
      let count = 0;
      while (group.lastIndex < source.length) {
        const token = group.exec(source);
        if (!token || token[1].length % 2) throw invalid();
        const digits = token[1];
        if (count + digits.length / 2 > MAX_BYTES)
          throw new Error('PAYLOAD_LIMIT: input exceeds 2 MiB');
        for (let i = 0; i < digits.length; i += 2)
          buffer[count++] = parseInt(digits.slice(i, i + 2), 16);
        if (group.lastIndex === source.length) break;
        separator.lastIndex = group.lastIndex;
        if (!separator.test(source) || separator.lastIndex === source.length) throw invalid();
        group.lastIndex = separator.lastIndex;
      }
      bytes = buffer.subarray(0, count);
    } else if (encoding === 'base64') {
      const normalized = source.replace(/\s/g, '');
      if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(normalized))
        throw new Error('BASE64: invalid standard Base64');
      bytes = Uint8Array.from(atob(normalized), (c) => c.charCodeAt(0));
      if (toBase64(bytes) !== normalized) throw new Error('BASE64: non-canonical padding bits');
    } else throw new Error('ENCODING: unsupported input encoding');
    if (bytes.length > MAX_BYTES) throw new Error('PAYLOAD_LIMIT: input exceeds 2 MiB');
    return bytes;
  }
  const hex = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0').toUpperCase());
  function convert(text, source, target) {
    const bytes = parse(text, source);
    if (target === 'base64') return toBase64(bytes);
    if (target === 'json') return '[' + bytes.join(',') + ']';
    if (target === 'decimal') return bytes.join(', ');
    if (target === 'hex') {
      const chunks = [];
      for (let i = 0; i < bytes.length; i += 8192) {
        chunks.push(Array.from(bytes.subarray(i, i + 8192), (byte) => hex[byte]).join(' '));
      }
      return chunks.join(' ');
    }
    throw new Error('ENCODING: unsupported output encoding');
  }
  globalThis.ProtoInput = { parse, toBase64, convert, MAX_BYTES };
})();
