const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createServer } = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const readline = require('node:readline');
const root = path.resolve(__dirname, '../..');
const assets = new Set(fs.readdirSync(path.join(root, 'ui')));
process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(root, '.tools/browsers');
const { chromium } = require('@playwright/test');

const sample = 'syntax="proto3"; package demo; message Sample { int64 id=1; string name=2; }';
const teamSchema =
  'syntax="proto3";package sample;import "google/protobuf/timestamp.proto";message Person { int32 id=1; google.protobuf.Timestamp modified=2; } message Team { string title=1; }';
const examples = {
  hex: '0A 02 48 69',
  base64: 'CgJIaQ==',
  json: '[10, 2, 72, 105]',
  decimal: '10, 2, 72, 105',
};

function profile(messageType = 'demo.Sample', source = sample) {
  return {
    version: 1,
    files: { 'sample.proto': source },
    messageType,
    wrapper: 'auto',
    emitDefaults: true,
  };
}

// 每个用例独享临时配置和插件进程。只有同一用例的多个页面共享配置。
function startBackend(directory) {
  const child = spawn(
    path.join(root, 'bin', process.platform === 'win32' ? 'backend.exe' : 'backend'),
    [],
    { env: { ...process.env, DBX_PLUGIN_DATA_DIR: directory }, stdio: ['pipe', 'pipe', 'pipe'] },
  );
  let id = 0;
  const pending = new Map();
  const lines = readline.createInterface({ input: child.stdout });
  lines.on('line', (line) => {
    const message = JSON.parse(line);
    const task = pending.get(message.id);
    if (task) {
      pending.delete(message.id);
      message.error ? task.reject(new Error(message.error.message)) : task.resolve(message.result);
    }
  });
  function rpc(method, params) {
    return new Promise((resolve, reject) => {
      const request = ++id;
      pending.set(request, { resolve, reject });
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: request, method, params }) + '\n');
    });
  }

  function rejectPending(error) {
    for (const task of pending.values()) task.reject(error);
    pending.clear();
  }
  child.once('error', rejectPending);
  child.once('exit', () => rejectPending(new Error('Plugin exited before responding')));
  async function close() {
    lines.close();
    child.stdin.end();
    await new Promise((resolve) => {
      if (!child.pid || child.exitCode !== null || child.signalCode !== null) return resolve();
      child.once('exit', resolve);
      setTimeout(() => {
        child.kill();
        resolve();
      }, 3000).unref();
    });
  }
  return { rpc, close };
}

// 宿主只模拟请求上限和指定的故障，其余调用交给真实 Go 后端。
function createHost(rpc, methods, decodeMethods, faults) {
  return createServer(async (req, res) => {
    try {
      if (req.url === '/rpc') {
        let data = '';
        req.setEncoding('utf8');
        for await (const chunk of req) data += chunk;
        const request = JSON.parse(data);
        methods.push(request.method);
        if (request.method.startsWith('protobuf/decode')) decodeMethods.push(request.method);
        res.setHeader('Content-Type', 'application/json');
        try {
          if (request.method === 'protobuf/config/get' && faults.failLoads > 0) {
            faults.failLoads--;
            throw new Error('BUSY: decoder is processing other requests; retry when ready');
          }
          if (Buffer.byteLength(data) > 2 * 1024 * 1024)
            throw new Error('Bridge request exceeds 2 MiB');
          if (
            faults.interruptChunk &&
            request.method === 'protobuf/decode/chunk' &&
            request.params.offset > 0
          )
            throw new Error('Simulated interruption');
          res.end(JSON.stringify({ result: await rpc(request.method, request.params) }));
        } catch (error) {
          res.end(JSON.stringify({ error: error.message }));
        }
        return;
      }
      req.url = req.url.split('?')[0];

      const asset = req.url === '/' ? 'index.html' : req.url.slice(1);
      if (!assets.has(asset)) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.setHeader(
        'Content-Type',
        req.url.endsWith('.js')
          ? 'text/javascript'
          : req.url.endsWith('.css')
            ? 'text/css'
            : 'text/html',
      );
      res.end(fs.readFileSync(path.join(root, 'ui', asset)));
    } catch (error) {
      res.writeHead(500);
      res.end(error.message);
    }
  });
}

async function installBridge(context) {
  await context.addInitScript(() => {
    window.dbxPlugin = {
      locale: location.search.includes('lang=en') ? 'en' : 'zh-CN',
      ready: Promise.resolve(),
      copy: async (text) => {
        if (!text || new TextEncoder().encode(JSON.stringify({ text })).length > 2 * 1024 * 1024)
          throw new Error('Invalid DBX clipboard request');
        window.copied = text;
      },
      invoke: async (method, params) => {
        const response = await fetch('/rpc', {
          method: 'POST',
          body: JSON.stringify({ method, params }),
        });
        const value = await response.json();
        if (value.error) throw new Error(value.error);
        return value.result;
      },
    };
  });
}

function pageActions(page) {
  // 通过可见按钮和焦点操作工作台，确认弹窗由用例单独处理。
  const idle = () => page.waitForFunction(() => !document.querySelector('#workspace').inert);
  const click = async (id) => {
    if (
      [
        'rename',
        'duplicateProfile',
        'deleteProfile',
        'exportProfile',
        'importProfile',
        'reload',
      ].includes(id)
    )
      await page.locator('#more').click();
    await page.locator('#' + id).click();
    if (!(await page.locator('#question').isVisible())) await idle();
  };
  const edit = async (content) => {
    await click('edit');
    await page.locator('#schema').fill(content);
    await page.locator('#editor button[value=close]').click();
  };

  const help = page.locator('header #help');
  const guidance = page.locator('#guidance');
  const placeholder = () => page.locator('#payload').getAttribute('placeholder');
  const readBinary = (buffer) =>
    page
      .locator('#binary')
      .setInputFiles({ name: 'limit.bin', mimeType: 'application/octet-stream', buffer });

  return { click, idle, edit, help, guidance, placeholder, readBinary };
}

function workbenchTest(title, { language = 'zh', seed, failLoads = 0 }, scenario) {
  test(title, { timeout: 60000 }, async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'dbx-protobuf-ui-'));

    const { rpc, close } = startBackend(directory);
    let browser;
    let server;
    const decodeMethods = [];
    const faults = { interruptChunk: false, failLoads };

    const methods = [];

    try {
      const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
      const init = await rpc('plugin/initialize', {
        host: { protocolVersions: [1] },
        plugin: { id: manifest.id, version: manifest.version },
      });
      assert.equal(init.plugin.id, manifest.id);
      assert.equal(init.plugin.version, manifest.version);

      server = createHost(rpc, methods, decodeMethods, faults);
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
      browser = await chromium.launch({
        headless: true,
        ...(process.platform === 'win32' && fs.existsSync(edge) ? { executablePath: edge } : {}),
      });
      const context = await browser.newContext({ viewport: { width: 1170, height: 684 } });
      const page = await context.newPage();
      page.setDefaultTimeout(6500);
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));

      await installBridge(context);
      if (seed)
        await rpc('protobuf/profile/save', {
          name: seed.name || 'Default',
          config: seed.config || profile(),
          activate: true,
        });

      await page.goto('http://127.0.0.1:' + server.address().port + '/?lang=' + language);
      assert.deepEqual(errors, []);
      await page.waitForFunction(
        () =>
          !document.querySelector('#workspace').inert ||
          document.querySelector('#status[data-kind=error]'),
      );
      assert.equal(
        await page.locator('#status[data-kind=error]').count(),
        failLoads ? 1 : 0,
        await page.locator('#status').textContent(),
      );
      if (failLoads) await page.locator('#loadError').waitFor();
      else if (seed)
        assert.equal(
          await page.locator('#messageType').inputValue(),
          (seed.config || profile()).messageType,
        );
      else assert.match(await page.locator('#status').textContent(), /^已就绪/);
      await scenario({
        directory,
        page,
        context,
        rpc,
        methods,
        decodeMethods,
        faults,

        errors,
        ...pageActions(page),
      });
      assert.deepEqual(errors, []);
    } finally {
      await browser?.close();
      if (server) await new Promise((resolve) => server.close(resolve));

      await close();
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });
}
module.exports = { workbenchTest, profile, examples, teamSchema, root, startBackend };
