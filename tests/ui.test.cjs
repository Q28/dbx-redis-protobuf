const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {createServer}=require('node:http');
const fs=require('node:fs');const path=require('node:path');const os=require('node:os');const readline=require('node:readline');
const root=path.resolve(__dirname,'..');
process.env.PLAYWRIGHT_BROWSERS_PATH=path.join(root,'.tools/browsers');
const {chromium}=require('@playwright/test');

test('workbench imports schemas, decodes through real sidecar, persists and reports errors',{timeout:60000},async()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'dbx-protobuf-ui-'));
 const child=spawn(path.join(root,'bin',process.platform==='win32'?'backend.exe':'backend'),[],{env:{...process.env,DBX_PLUGIN_DATA_DIR:directory},stdio:['pipe','pipe','pipe']});
 let id=0;const pending=new Map();
 const lines=readline.createInterface({input:child.stdout});lines.on('line',line=>{const message=JSON.parse(line);const task=pending.get(message.id);if(task){pending.delete(message.id);message.error?task.reject(new Error(message.error.message)):task.resolve(message.result);}});
 function rpc(method,params){return new Promise((resolve,reject)=>{const request=++id;pending.set(request,{resolve,reject});child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:request,method,params})+'\n');});}
 let browser;let server;
 try{
  const manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.json'),'utf8'));
  const init=await rpc('plugin/initialize',{host:{protocolVersions:[1]},plugin:{id:manifest.id,version:manifest.version}});assert.equal(init.plugin.id,manifest.id);
  server=createServer(async(req,res)=>{
   try{if(req.url==='/rpc'){let data='';for await(const chunk of req)data+=chunk;const request=JSON.parse(data);try{res.setHeader('Content-Type','application/json');res.end(JSON.stringify({result:await rpc(request.method,request.params)}));}catch(error){res.end(JSON.stringify({error:error.message}));}return;}
   req.url=req.url.split('?')[0];const files={'/':'index.html','/style.css':'style.css','/app.js':'app.js','/input.js':'input.js'};if(!files[req.url]){res.writeHead(404);res.end();return;}
   res.setHeader('Content-Type',req.url.endsWith('.js')?'text/javascript':req.url.endsWith('.css')?'text/css':'text/html');res.end(fs.readFileSync(path.join(root,'ui',files[req.url])));
   }catch(error){res.writeHead(500);res.end(error.message);}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const edge='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
  browser=await chromium.launch({headless:true,...(process.platform==='win32'&&fs.existsSync(edge)?{executablePath:edge}:{})});const page=await browser.newPage({viewport:{width:1440,height:1100}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{window.dbxPlugin={locale:location.search.includes('lang=en')?'en':'zh-CN',ready:Promise.resolve(),copy:async()=>{},invoke:async(method,params)=>{const response=await fetch('/rpc',{method:'POST',body:JSON.stringify({method,params})});const value=await response.json();if(value.error)throw new Error(value.error);return value.result;}};});
  await page.goto('http://127.0.0.1:'+server.address().port);await page.locator('#status').filter({hasText:'已就绪'}).waitFor();
  await page.locator('#protoFiles').setInputFiles({name:'sample.proto',mimeType:'text/plain',buffer:Buffer.from('syntax="proto3"; package demo; message Sample { int64 id=1; string name=2; }')});
  await page.locator('#status').filter({hasText:'文件已导入'}).waitFor();await page.locator('#inspect').click();await page.locator('#messageType option').filter({hasText:'demo.Sample'}).waitFor({state:'attached'});
  await page.locator('#save').click();await page.locator('#status').filter({hasText:'配置已保存'}).waitFor();
  await page.locator('#payload').fill('08 01 12 03 41 64 61');await page.locator('#decode').click();await page.locator('#output').filter({hasText:'Ada'}).waitFor();assert.equal(JSON.parse(await page.locator('#output').textContent()).id,'1');
  const redis=await rpc('redis/codec/decode',{codecId:'protobuf',rawBase64:'CAESA0FkYQ==',context:{db:0,redisType:'string'}});assert.equal(redis.value.name,'Ada');
  fs.mkdirSync(path.join(root,'test-results'),{recursive:true});await page.screenshot({path:path.join(root,'test-results/workbench-light.png'),fullPage:true});
  await page.emulateMedia({colorScheme:'dark'});await page.screenshot({path:path.join(root,'test-results/workbench-dark.png'),fullPage:true});
  await page.setViewportSize({width:390,height:844});await page.screenshot({path:path.join(root,'test-results/workbench-mobile.png'),fullPage:true});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.locator('#payload').fill('08 80');await page.locator('#decode').click();await page.locator('#status[data-kind="error"]').waitFor();assert.equal(await page.locator('#copy').isDisabled(),true);assert.doesNotMatch(await page.locator('#output').textContent(),/Ada/);
  await page.reload();await page.locator('#status').filter({hasText:'已载入生效配置'}).waitFor();assert.equal(await page.locator('#messageType').inputValue(),'demo.Sample');assert.equal(await page.locator('#payload').inputValue(),'');
  await page.goto('http://127.0.0.1:'+server.address().port+'/?lang=en');await page.locator('#status').filter({hasText:'Active profile loaded'}).waitFor();assert.equal(await page.locator('#save').textContent(),'Save and activate');
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();if(server)await new Promise(resolve=>server.close(resolve));lines.close();child.stdin.end();await new Promise(resolve=>{if(child.exitCode!==null)return resolve();child.once('exit',resolve);setTimeout(()=>{child.kill();resolve();},3000).unref();});}
});
