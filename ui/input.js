(function () {
  'use strict';
  const MAX_BYTES = 2 * 1024 * 1024;
  function fromArray(values) {
    if (!Array.isArray(values) || values.length > MAX_BYTES) throw new Error('BYTE_ARRAY: expected at most 2 MiB of bytes');
    if (!values.every(value => Number.isInteger(value) && value >= -128 && value <= 255)) throw new Error('BYTE_ARRAY: each value must be an integer in -128…255');
    return Uint8Array.from(values, value => value & 255);
  }
  function toBase64(bytes) {
    let text = '';
    for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(text);
  }
  function parse(text, encoding) {
    const source = text.trim();
    if (source.length > MAX_BYTES * 6 + 1024) throw new Error('INPUT_LIMIT: input text is too large');
    let bytes;
    if (encoding === 'json') {
      const value = JSON.parse(source);
      if (Array.isArray(value)) bytes = fromArray(value);
      else if (value && value.$class === '[B') bytes = fromArray(value.$values);
      else throw new Error('BYTE_ARRAY: expected an array or {"$class":"[B","$values":[…]}');
    } else if (encoding === 'decimal') {
      const parts = source ? source.split(/[\s,，]+/).filter(Boolean) : [];
      if (!parts.every(value => /^-?\d+$/.test(value))) throw new Error('DECIMAL: invalid signed byte list');
      bytes = fromArray(parts.map(Number));
    } else if (encoding === 'hex') {
      const hex = source.replace(/0x/gi, '').replace(/[\s:,\-]/g, '');
      if (!/^(?:[0-9a-f]{2})*$/i.test(hex)) throw new Error('HEX: use two hexadecimal digits per byte');
      bytes = Uint8Array.from(hex.match(/../g) || [], value => parseInt(value, 16));
    } else if (encoding === 'base64') {
      const normalized = source.replace(/\s/g, '');
      if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(normalized)) throw new Error('BASE64: invalid standard Base64');
      bytes = Uint8Array.from(atob(normalized), c => c.charCodeAt(0));
      if (toBase64(bytes) !== normalized) throw new Error('BASE64: non-canonical padding bits');
    } else throw new Error('ENCODING: unsupported input encoding');
    if (bytes.length > MAX_BYTES) throw new Error('PAYLOAD_LIMIT: input exceeds 2 MiB');
    return bytes;
  }
  globalThis.ProtoInput = { parse, toBase64, MAX_BYTES };
})();
