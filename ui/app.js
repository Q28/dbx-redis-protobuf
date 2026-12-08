(async function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const en = {
    title:'Redis Protobuf Decoder', subtitle:'Import schemas. Turn binary values into readable JSON.',
    scope:'Saving activates one shared profile for all Redis Protobuf views. Test decoding does not save payloads. A successful parse does not prove that the schema matches the data.',
    schemaTitle:'Schema profile',schemaHint:'Multi-file imports and built-in google/protobuf definitions.',
    import:'Import .proto',folder:'Import folder',add:'New file',remove:'Remove',file:'Current file',path:'Relative path, matching import statements',source:'Protobuf source',inspect:'Inspect message types',message:'Message type',wrapper:'Payload wrapper',auto:'Detect JDK byte[] automatically',raw:'Raw Protobuf',jdk:'Require JDK byte[]',defaults:'Emit default values for ordinary fields',save:'Save and activate',reload:'Load active profile',persist:'Only schemas, message type and display options are saved. One profile is shared by all Redis values; keys do not select message types automatically.',decodeTitle:'Test decoding',decodeHint:'Choose an encoding explicitly to avoid ambiguous numeric input.',encoding:'Input encoding',array:'JSON byte array',decimal:'Decimal byte list',binary:'Read binary file',payload:'Payload bytes',decode:'Decode',clear:'Clear payload',copy:'Copy JSON',limit:'Payload limit: 2 MiB. Empty input represents an empty Protobuf message.',empty:'Decoded JSON appears here.',integer:'64-bit integers are strings; bytes are Base64; enums use names. Unknown fields follow standard Protobuf semantics and are not included in JSON.',footer:'Save a profile, then select Protobuf under Decode → Plugin in Redis value details. After a profile change, reselect the decoder to refresh existing views.',
    ready:'Ready. Import your .proto files to begin.',busy:'Working…',saved:'Profile saved and active.',dirty:'Unsaved changes',none:'No active profile',loaded:'Active profile loaded.',noFiles:'Import or create a .proto file first.',select:'Inspect schemas and select a message type first.',imported:'Files imported. Inspect message types next.',copied:'JSON copied.',cleared:'Payload cleared.',noHost:'Open this workbench in DBX or dbx-plugin dev.',duplicate:'A file with that path already exists.',fileLimit:'Schema bundle: at most 32 files and 512 KiB.',binaryLimit:'Binary payload exceeds 2 MiB.',stale:'The active profile changed. Reselect the decoder in existing Redis views.',types:'message types',files:'files',bytes:'input bytes',wrapped:'JDK byte[] removed',plain:'raw Protobuf',newFile:'new-message.proto'
  };
  const zh = {
    ready:'已就绪，请导入自己的 .proto 文件。',busy:'处理中…',saved:'配置已保存并启用。',dirty:'有未保存的修改',none:'尚未配置',loaded:'已载入生效配置。',noFiles:'请先导入或新增 .proto 文件。',select:'请先解析 Schema 并选择消息类型。',imported:'文件已导入，请解析消息类型。',copied:'JSON 已复制。',cleared:'载荷已清空。',noHost:'请在 DBX 或 dbx-plugin dev 中打开工作台。',duplicate:'同名路径已存在。',fileLimit:'最多 32 个文件，总计 512 KiB。',binaryLimit:'二进制载荷超过 2 MiB。',stale:'请在已有 Redis 详情中重新选择解码器，使用新配置。',types:'个消息类型',files:'个文件',bytes:'字节输入',wrapped:'已剥离 JDK byte[]',plain:'原始 Protobuf',newFile:'new-message.proto'
  };
  let t = zh, files = Object.create(null), current = '', active = null, output = '', bridge;
  function status(message,kind='ok') { $('status').textContent=message; $('status').dataset.kind=kind; }
  function clearResult() { output='';$('output').textContent=t.empty || '解码结果将显示在这里。';$('copy').disabled=true;$('meta').textContent=t.limit || '载荷最多 2 MiB。空载荷按 Protobuf 空消息处理。'; }
  function dirty() { clearResult();$('active').textContent=t.dirty; }
  function renderFiles(selected=current) {
    $('fileSelect').replaceChildren(...Object.keys(files).sort().map(name=>new Option(name,name)));
    current=Object.hasOwn(files,selected)?selected:Object.keys(files).sort()[0] || '';
    $('fileSelect').value=current;$('filePath').value=current;$('schema').value=current?files[current]:'';
    $('count').textContent=Object.keys(files).length+' '+t.files;
  }
  function config() {
    if (!Object.keys(files).length) throw new Error(t.noFiles);
    if (!$('messageType').value) throw new Error(t.select);
    return {version:1,files:{...files},messageType:$('messageType').value,wrapper:$('wrapper').value,emitDefaults:$('defaults').checked};
  }
  async function busy(action) {
    document.querySelectorAll('button,input,select,textarea').forEach(e=>{e.disabled=true;});
    status(t.busy);
    try { await action(); } catch(error) {status(error.message || String(error),'error');}
    finally {document.querySelectorAll('button,input,select,textarea').forEach(e=>{e.disabled=false;});$('copy').disabled=!output;}
  }
  function typeOptions(names,selected) {$('messageType').replaceChildren(...names.map(name=>new Option(name,name)));if(names.includes(selected))$('messageType').value=selected;}
  async function inspect() {if(!Object.keys(files).length)throw new Error(t.noFiles);const result=await bridge.invoke('protobuf/schema/inspect',{files});typeOptions(result.messageTypes,$('messageType').value);status(result.messageTypes.length+' '+t.types);}
  async function load() {
    const result=await bridge.invoke('protobuf/config/get',{});active=result.config;
    files=Object.assign(Object.create(null),active?.files || {});renderFiles();
    typeOptions(active?[active.messageType]:[],active?.messageType);
    $('wrapper').value=active?.wrapper || 'auto';$('defaults').checked=active?.emitDefaults ?? true;
    $('active').textContent=active?.messageType || t.none;clearResult();status(result.warning || (active?t.loaded:t.ready),result.warning?'error':'ok');
  }
  $('fileSelect').addEventListener('change',()=>renderFiles($('fileSelect').value));
  $('schema').addEventListener('input',()=>{if(!current)return;files[current]=$('schema').value;dirty();});
  $('filePath').addEventListener('change',()=>{
    const next=$('filePath').value.trim();
    if(!current || !next){$('filePath').value=current;return;}
    if(next!==current && Object.hasOwn(files,next)) {status(t.duplicate,'error');$('filePath').value=current;return;}
    const content=files[current];delete files[current];files[next]=content;renderFiles(next);dirty();
  });
  $('add').addEventListener('click',()=>{let name=t.newFile;let n=1;while(Object.hasOwn(files,name))name='message-'+(n++)+'.proto';files[name]='syntax = "proto3";\n\nmessage Example {\n  string value = 1;\n}\n';renderFiles(name);dirty();});
  $('remove').addEventListener('click',()=>{delete files[current];renderFiles();typeOptions([],null);dirty();});
  for(const id of ['messageType','wrapper','defaults'])$(id).addEventListener('change',dirty);
  for(const id of ['payload','encoding'])$(id).addEventListener('input',clearResult);
  async function importFiles(list,directory) {
    const selected=Array.from(list).filter(file=>file.name.endsWith('.proto'));
    if(!selected.length)throw new Error(t.noFiles);
    const bundle=Object.create(null);let size=0;
    for(const file of selected){size+=file.size;if(size>512*1024 || selected.length>32)throw new Error(t.fileLimit);const name=directory?file.webkitRelativePath.split('/').slice(1).join('/'):file.name;if(Object.hasOwn(bundle,name))throw new Error(t.duplicate);bundle[name]=await file.text();}
    // 导入替换整个待编辑文件集；生效配置只有点击保存才更改。
    files=bundle;renderFiles();typeOptions([],null);dirty();status(t.imported);
  }
  for(const [id,directory] of [['protoFiles',false],['protoFolder',true]])$(id).addEventListener('change',()=>busy(async()=>{await importFiles($(id).files,directory);$(id).value='';}));
  $('inspect').addEventListener('click',()=>busy(inspect));
  $('save').addEventListener('click',()=>busy(async()=>{const next=config();await bridge.invoke('protobuf/config/save',next);active=next;$('active').textContent=next.messageType;status(t.saved+' '+t.stale);}));
  $('reload').addEventListener('click',()=>busy(load));
  $('decode').addEventListener('click',()=>busy(async()=>{
    clearResult();const next=config();const bytes=ProtoInput.parse($('payload').value,$('encoding').value);
    const result=await bridge.invoke('protobuf/decode',{config:next,rawBase64:ProtoInput.toBase64(bytes)});
    output=JSON.stringify(result.value,null,2);$('output').textContent=output;$('meta').textContent=result.inputBytes+' '+t.bytes+' · '+(result.wrapped?t.wrapped:t.plain);status(t.saved===zh.saved?'解析完成，未修改生效配置。':'Decoded without changing the active profile.');
  }));
  $('binary').addEventListener('change',()=>busy(async()=>{const file=$('binary').files[0];if(!file)return;if(file.size>ProtoInput.MAX_BYTES)throw new Error(t.binaryLimit);const bytes=new Uint8Array(await file.arrayBuffer());$('encoding').value='base64';$('payload').value=ProtoInput.toBase64(bytes);clearResult();$('binary').value='';status(t.imported);}));
  $('clear').addEventListener('click',()=>{$('payload').value='';$('binary').value='';clearResult();status(t.cleared);});
  $('copy').addEventListener('click',()=>busy(async()=>{if(output){await bridge.copy(output);status(t.copied);}}));
  document.querySelectorAll('button,input,select,textarea').forEach(e=>{e.disabled=true;});
  try {
    bridge=window.dbxPlugin;if(!bridge)throw new Error(zh.noHost);await bridge.ready;
    const chinese=(bridge.locale || 'en').toLowerCase().startsWith('zh');t=chinese?zh:en;
    document.documentElement.lang=chinese?'zh-CN':'en';
    if(!chinese)document.querySelectorAll('[data-t]').forEach(e=>{if(en[e.dataset.t])e.textContent=en[e.dataset.t];});
    await busy(load);
  } catch(error) {status(error.message || String(error),'error');}
})();
