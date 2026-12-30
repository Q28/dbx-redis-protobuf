const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../ui/input.js');
const { parse, toBase64, convert, MAX_BYTES } = globalThis.ProtoInput;
test('conversions preserve bytes between all text formats', () => {
  const formats = { hex: '00 FF 80', base64: 'AP+A', json: '[0,255,128]', decimal: '0, 255, 128' };
  for (const [source, text] of Object.entries(formats)) {
    for (const [target, expected] of Object.entries(formats))
      assert.equal(convert(text, source, target), expected);
  }
  assert.equal(
    convert('{"$class":"[B","$values":[0,-1,-128]}', 'json', 'decimal'),
    formats.decimal,
  );
  assert.equal(convert('', 'hex', 'json'), '[]');
  assert.equal(convert('[]', 'json', 'hex'), '');
  assert.throws(() => convert('0x1', 'hex', 'decimal'), /HEX:/);
  assert.throws(() => convert('FF'.repeat(MAX_BYTES + 1), 'hex', 'base64'), /PAYLOAD_LIMIT:/);
  const hex = 'FF '.repeat(8192) + '01';
  assert.equal(convert(convert(hex, 'hex', 'base64'), 'base64', 'hex'), hex);
});
test('hex accepts complete groups and rejects missing digits or separators', () => {
  for (const text of ['0801', '08-01', '0x0801', '0x08, 0X01', '08 : 01', '08\n01'])
    assert.deepEqual([...parse(text, 'hex')], [8, 1]);
  for (const text of [
    '0x',
    '-1 -2',
    '-0 -8 -0 -1',
    '0 8 0 1',
    '080x01',
    '08 0x 01',
    '08,',
    '08,,01',
    '08--01',
    ':08',
    '0x1',
  ])
    assert.throws(() => parse(text, 'hex'), /HEX:/);
});
test('decimal byte lists allow whitespace but never skip empty comma-separated items', () => {
  for (const text of ['8 1', ' 8, 1 ', '8 ，1', '8\n\t1', '8\r\n,\n 1'])
    assert.deepEqual([...parse(text, 'decimal')], [8, 1]);
  assert.deepEqual([...parse('-128，-1 0, 255', 'decimal')], [128, 255, 0, 255]);
  for (const text of [',8', '8，', '8,,1', '8， ，1', ',,,', '8,\n，1', ',8,1,']) {
    assert.throws(() => parse(text, 'decimal'), /DECIMAL:/);
    assert.throws(() => convert(text, 'decimal', 'hex'), /DECIMAL:/);
  }
});
test('all input encodings preserve original bytes', () => {
  for (const [text, mode] of [
    ['00 ff 80', 'hex'],
    ['AP+A', 'base64'],
    ['[0,-1,-128]', 'json'],
    ['{"$class":"[B","$values":[0,-1,-128]}', 'json'],
    ['0, -1, -128', 'decimal'],
  ])
    assert.equal(toBase64(parse(text, mode)), 'AP+A');
});
test('ambiguous numeric input has explicit semantics', () => {
  assert.equal(toBase64(parse('10', 'hex')), 'EA==');
  assert.equal(toBase64(parse('10', 'decimal')), 'Cg==');
  assert.throws(() => parse('10', 'base64'));
});
test('invalid input is rejected instead of silently coerced', () => {
  for (const [text, mode] of [
    ['[256]', 'json'],
    ['[1.5]', 'json'],
    ['{"$values":[1]}', 'json'],
    ['xyz', 'hex'],
    ['0z12', 'hex'],
    ['AB==', 'base64'],
    ['1e2', 'decimal'],
  ])
    assert.throws(() => parse(text, mode));
});
test('empty input is an empty protobuf message', () => {
  for (const mode of ['base64', 'hex', 'decimal', 'json']) {
    assert.equal(parse('', mode).length, 0);
    assert.equal(parse('  \n ', mode).length, 0);
    assert.equal(convert('', mode, 'json'), '[]');
  }
  assert.throws(() => parse('{', 'json'), SyntaxError);
  assert.equal(parse('[]', 'json').length, 0);
});
test('payload bounds apply to every encoding', () =>
  assert.throws(() => parse('AA'.repeat(2 * 1024 * 1024 + 1), 'hex')));
