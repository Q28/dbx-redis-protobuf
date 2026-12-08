const {test}=require('node:test');const assert=require('node:assert/strict');require('../ui/input.js');
const {parse,toBase64}=globalThis.ProtoInput;
test('all input encodings preserve original bytes',()=>{for(const [text,mode]of [['00 ff 80','hex'],['AP+A','base64'],['[0,-1,-128]','json'],['{"$class":"[B","$values":[0,-1,-128]}','json'],['0, -1, -128','decimal']])assert.equal(toBase64(parse(text,mode)),'AP+A');});
test('ambiguous numeric input has explicit semantics',()=>{assert.equal(toBase64(parse('10','hex')),'EA==');assert.equal(toBase64(parse('10','decimal')),'Cg==');assert.throws(()=>parse('10','base64'));});
test('invalid input is rejected instead of silently coerced',()=>{for(const [text,mode]of [['[256]','json'],['[1.5]','json'],['{"$values":[1]}','json'],['xyz','hex'],['0z12','hex'],['AB==','base64'],['1e2','decimal']])assert.throws(()=>parse(text,mode));});
test('empty input is an empty protobuf message',()=>{for(const mode of ['base64','hex','decimal'])assert.equal(parse('',mode).length,0);assert.equal(parse('[]','json').length,0);});
test('payload bounds apply to every encoding',()=>assert.throws(()=>parse('AA'.repeat(2*1024*1024+1),'hex')));
