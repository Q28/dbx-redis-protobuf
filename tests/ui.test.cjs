const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createServer } = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const readline = require('node:readline');
const root = path.resolve(__dirname, '..');
process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(root, '.tools/browsers');
const { chromium } = require('@playwright/test');

test(
  'workbench imports schemas, decodes through real sidecar, persists and reports errors',
  { timeout: 60000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'dbx-protobuf-ui-'));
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
        message.error
          ? task.reject(new Error(message.error.message))
          : task.resolve(message.result);
      }
    });
    function rpc(method, params) {
      return new Promise((resolve, reject) => {
        const request = ++id;
        pending.set(request, { resolve, reject });
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: request, method, params }) + '\n');
      });
    }
    let browser;
    let server;
    const decodeMethods = [];
    let interruptChunk = false;
    try {
      const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
      const init = await rpc('plugin/initialize', {
        host: { protocolVersions: [1] },
        plugin: { id: manifest.id, version: manifest.version },
      });
      assert.equal(init.plugin.id, manifest.id);
      assert.equal(init.plugin.version, manifest.version);
      server = createServer(async (req, res) => {
        try {
          if (req.url === '/rpc') {
            let data = '';
            req.setEncoding('utf8');
            for await (const chunk of req) data += chunk;
            const request = JSON.parse(data);
            if (request.method.startsWith('protobuf/decode')) decodeMethods.push(request.method);
            res.setHeader('Content-Type', 'application/json');
            try {
              if (Buffer.byteLength(data) > 2 * 1024 * 1024)
                throw new Error('Bridge request exceeds 2 MiB');
              if (
                interruptChunk &&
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
          const files = {
            '/': 'index.html',
            '/style.css': 'style.css',
            '/app.js': 'app.js',
            '/input.js': 'input.js',
            '/viewer.js': 'viewer.js',
          };
          if (!files[req.url]) {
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
          res.end(fs.readFileSync(path.join(root, 'ui', files[req.url])));
        } catch (error) {
          res.writeHead(500);
          res.end(error.message);
        }
      });
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
      browser = await chromium.launch({
        headless: true,
        ...(process.platform === 'win32' && fs.existsSync(edge) ? { executablePath: edge } : {}),
      });
      const page = await browser.newPage({ viewport: { width: 1170, height: 684 } });
      page.setDefaultTimeout(6500);
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.addInitScript(() => {
        window.dbxPlugin = {
          locale: location.search.includes('lang=en') ? 'en' : 'zh-CN',
          ready: Promise.resolve(),
          copy: async (text) => {
            if (
              !text ||
              new TextEncoder().encode(JSON.stringify({ text })).length > 2 * 1024 * 1024
            )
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
      await page.goto('http://127.0.0.1:' + server.address().port);
      await page.locator('#status').filter({ hasText: '已就绪' }).waitFor();
      await page.locator('#protoFiles').setInputFiles({
        name: 'sample.proto',
        mimeType: 'text/plain',
        buffer: Buffer.from(
          'syntax="proto3"; package demo; message Sample { int64 id=1; string name=2; }',
        ),
      });
      await page.locator('#status').filter({ hasText: '文件已导入' }).waitFor();
      await page
        .locator('#messageType option')
        .filter({ hasText: 'demo.Sample' })
        .waitFor({ state: 'attached' });
      await page.locator('#save').click();
      await page.locator('#status').filter({ hasText: '配置已保存' }).waitFor();
      await page.locator('#payload').fill('08 01 12 03 41 64 61');
      await page.locator('#decode').click();
      await page.locator('#output').filter({ hasText: 'Ada' }).waitFor();
      assert.equal(JSON.parse(await page.locator('#output').textContent()).id, '1');
      assert.deepEqual(decodeMethods, ['protobuf/decode']);
      const redis = await rpc('redis/codec/decode', {
        codecId: 'protobuf',
        rawBase64: 'CAESA0FkYQ==',
        context: { db: 0, redisType: 'string' },
      });
      assert.equal(redis.value.name, 'Ada');
      // 在开发宿主实际可用的窗口尺寸下，试解码和结果区域都应在首屏内。
      for (const [width, height] of [
        [1244, 816],
        [828, 684],
        [1170, 684],
      ]) {
        await page.setViewportSize({ width, height });
        assert.equal(
          await page.evaluate(() => {
            const root = document.documentElement;
            const button = document.querySelector('#decode').getBoundingClientRect();
            const result = document.querySelector('#output').getBoundingClientRect();
            return (
              root.scrollWidth <= innerWidth &&
              root.scrollHeight <= innerHeight &&
              button.top >= 0 &&
              button.bottom <= innerHeight &&
              result.height > 100 &&
              result.bottom <= innerHeight
            );
          }),
          true,
        );
      }
      fs.mkdirSync(path.join(root, 'test-results'), { recursive: true });
      await page.screenshot({
        path: path.join(root, 'test-results/workbench-light.png'),
        fullPage: true,
      });
      await page.emulateMedia({ colorScheme: 'dark' });
      await page.screenshot({
        path: path.join(root, 'test-results/workbench-dark.png'),
        fullPage: true,
      });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({
        path: path.join(root, 'test-results/workbench-mobile.png'),
        fullPage: true,
      });
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
      for (const [mode, expected] of [
        ['base64', 'CAESA0FkYQ=='],
        ['json', '[8,1,18,3,65,100,97]'],
        ['decimal', '8, 1, 18, 3, 65, 100, 97'],
        ['hex', '08 01 12 03 41 64 61'],
      ]) {
        await page.locator('#convert').selectOption(mode);
        assert.equal(await page.locator('#encoding').inputValue(), mode);
        assert.equal(await page.locator('#payload').inputValue(), expected);
        assert.match(await page.locator('#output').textContent(), /Ada/);
      }
      await page.locator('#maximize').click();
      assert.equal(await page.locator('#payload').isHidden(), true);
      assert.equal(await page.locator('#maximize').getAttribute('aria-label'), '还原布局 (Esc)');
      await page.locator('#maximize').click();
      await page.locator('#payload').fill('08 0');
      await page.locator('#convert').selectOption('json');
      assert.equal(await page.locator('#encoding').inputValue(), 'hex');
      assert.equal(await page.locator('#payload').inputValue(), '08 0');
      assert.match(await page.locator('#decodeStatus').textContent(), /Hex/);
      await page.locator('#payload').fill('08 80');
      await page.locator('#decode').click();
      await page.locator('#decodeStatus[data-kind="error"]').waitFor();
      assert.equal(await page.locator('#copy').isDisabled(), true);
      assert.doesNotMatch(await page.locator('#output').textContent(), /Ada/);
      await page.locator('#payload').fill('08 01');
      assert.equal(await page.locator('#decodeStatus').textContent(), '');
      await page.locator('#payload').press('Control+Enter');
      await page.locator('#output .key').first().waitFor();
      await page.locator('#togglePanel').click();
      await page.locator('#panel').waitFor();
      await page.locator('#toDecode').click();
      await page.setViewportSize({ width: 1170, height: 684 });
      // 原始输入恰好 2 MiB，末尾 id 跨请求传输后仍能读取，超出一字节则在本地拒绝。
      const exact = Buffer.alloc(2 * 1024 * 1024);
      exact.set([0x7a, 0xfa, 0xff, 0x7f]);
      exact.set([8, 42], exact.length - 2);
      const readBinary = (buffer) =>
        page
          .locator('#binary')
          .setInputFiles({ name: 'limit.bin', mimeType: 'application/octet-stream', buffer });
      decodeMethods.length = 0;
      await readBinary(exact);
      await page.locator('#decodeStatus').filter({ hasText: '二进制' }).waitFor();
      // 中途失败须取消暂存，保留原始输入以便直接重试。
      interruptChunk = true;
      await page.locator('#decode').click();
      await page
        .locator('#decodeStatus[data-kind="error"]')
        .filter({ hasText: 'Simulated interruption' })
        .waitFor();
      assert.deepEqual(decodeMethods, [
        'protobuf/decode/chunk',
        'protobuf/decode/chunk',
        'protobuf/decode/cancel',
      ]);
      interruptChunk = false;
      decodeMethods.length = 0;
      await page.locator('#decode').click();
      await page.locator('#decodeStatus[data-kind="warning"]').waitFor();
      assert.equal(JSON.parse(await page.locator('#output').textContent()).id, '42');
      assert.deepEqual(decodeMethods, [
        'protobuf/decode/chunk',
        'protobuf/decode/chunk',
        'protobuf/decode',
      ]);
      await readBinary(Buffer.alloc(exact.length + 1));
      await page.locator('#decodeStatus[data-kind="error"]').filter({ hasText: '2 MiB' }).waitFor();
      assert.match(await page.locator('#decodeStatus').innerText(), /保留原输入/);
      await page.locator('#decode').click();
      await page.locator('#question button[value=cancel]').click();
      await page.locator('#payload').press('Control+Enter');
      await page.locator('#question').waitFor();
      assert.equal(decodeMethods.length, 3);
      await page.locator('#confirm').click();
      await page.locator('#decodeStatus[data-kind="warning"]').waitFor();
      assert.equal(decodeMethods.length, 6);
      await page.locator('#binary').evaluate((input) => {
        const data = new DataTransfer();
        const file = new File(['bad'], 'unreadable.bin');
        file.arrayBuffer = async () => {
          throw new Error('read failed');
        };
        data.items.add(file);
        input.files = data.files;
        input.dispatchEvent(new Event('change'));
      });
      await page.locator('#decodeStatus').filter({ hasText: '无法读取文件' }).waitFor();
      await page.locator('#payload').fill('CAc=');
      await page.locator('#decode').click();
      await page.locator('#decodeStatus[data-kind="success"]').waitFor();
      assert.equal(JSON.parse(await page.locator('#output').textContent()).id, '7');
      await page.reload();
      await page.locator('#status').filter({ hasText: '已载入生效配置' }).waitFor();
      assert.equal(await page.locator('#messageType').inputValue(), 'demo.Sample');
      assert.equal(await page.locator('#payload').inputValue(), '');
      await page.goto('http://127.0.0.1:' + server.address().port + '/?lang=en');
      await page.locator('#status').filter({ hasText: 'Active profile loaded' }).waitFor();
      assert.equal(await page.locator('#save').isHidden(), true);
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
      // 重选当前类型不应丢失结果，恢复到保存值后也不应再提示未保存。
      await page.locator('#payload').fill('08 01 12 03 41 64 61');
      await click('decode');
      await page.locator('#find').fill('Ada');
      await page.locator('#typeSearch').fill('sample');
      await page.locator('#typeSearch').press('Enter');
      assert.equal(await page.locator('#output mark').textContent(), 'Ada');
      assert.equal(await page.locator('#draftState').textContent(), '');
      await click('rename');
      await page.locator('#profileName').fill('Other');
      assert.equal(await page.locator('#save').isVisible(), true);
      await page.locator('#profileName').fill('Default');
      await click('defaults');
      await click('defaults');
      await page.locator('#wrapper').selectOption('protobuf');
      await page.locator('#wrapper').selectOption('auto');
      assert.equal(await page.locator('#save').isHidden(), true);
      const original = await page.locator('#schema').inputValue();
      await edit('syntax="proto3";message Battery { int32 soc=1; }');
      await page.locator('#messageType option[value=Battery]').waitFor({ state: 'attached' });
      await click('inspect');
      await page.waitForFunction(() => !document.querySelector('#inspect').disabled);
      assert.equal(await page.locator('#messageType').inputValue(), '');
      assert.equal(await page.locator('#save').isDisabled(), true);
      await click('decode');
      assert.match(await page.locator('#decodeStatus').textContent(), /select a message type/);
      await edit(original);
      await page.waitForFunction(
        () => document.querySelector('#messageType').value === 'demo.Sample',
      );
      assert.equal(await page.locator('#draftState').textContent(), '');
      const draft =
        'syntax="proto3";package sample;import "google/protobuf/timestamp.proto";message Person { int32 id=1; google.protobuf.Timestamp modified=2; } message Team { string title=1; }';
      await edit(draft);
      assert.equal(await page.locator('#messageType').inputValue(), '');
      await page.locator('#discard').click();
      await page.locator('#question button[value=cancel]').click();
      assert.equal(await page.locator('#schema').inputValue(), draft);
      await page
        .locator('#messageType option')
        .filter({ hasText: 'sample.Team' })
        .waitFor({ state: 'attached' });
      assert.equal(await page.locator('#messageType').inputValue(), '');
      assert.deepEqual(await page.locator('#messageType optgroup option').allTextContents(), [
        'sample.Person',
        'sample.Team',
        'google.protobuf.Timestamp',
      ]);
      await page.locator('#typeSearch').fill('teAm');
      assert.equal(await page.locator('#messageType option').count(), 1);
      await page.locator('#typeSearch').press('Enter');
      assert.equal(await page.locator('#messageType').inputValue(), 'sample.Team');
      await page.locator('#payload').fill('08 01');
      await click('decode');
      assert.equal(await page.locator('#decodeStatus').getAttribute('data-kind'), 'warning');
      await edit(draft + '\n// updated');
      await page.waitForFunction(
        () => document.querySelector('#messageType').value === 'sample.Team',
      );
      assert.equal(await page.locator('#messageType').inputValue(), 'sample.Team');
      await click('save');
      await page.reload();
      await page.locator('#status').filter({ hasText: 'Active profile loaded' }).waitFor();
      assert.equal(await page.locator('#messageType optgroup option').count(), 3);
      assert.equal(await page.locator('#messageType').inputValue(), 'sample.Team');
      // 1. 复制后仅保存一套新配置，Redis 仍使用原来的消息类型。
      const redisValue = async () =>
        (await rpc('redis/codec/decode', { codecId: 'protobuf', rawBase64: 'CAE=' })).value;
      assert.equal(await page.locator('#deleteProfile').isDisabled(), true);
      await click('duplicateProfile');
      await page.locator('#profileName').fill('Person');
      await page.locator('#messageType').selectOption('sample.Person');
      await click('decode');
      assert.match(await page.locator('#context').textContent(), /sample.Person/);
      await click('saveOnly');
      assert.match(await page.locator('#output').textContent(), /"id"/);
      await assert.rejects(redisValue(), /PROTOBUF_UNKNOWN_ONLY: .*Schema.*消息类型/);
      assert.deepEqual(
        (await rpc('redis/codec/decode', { codecId: 'protobuf', rawBase64: 'CgFB' })).value,
        { title: 'A' },
      );
      await click('activate');
      assert.match(await page.locator('#output').textContent(), /"id"/);
      assert.deepEqual(await redisValue(), { id: 1 });
      assert.equal(await page.locator('#deleteProfile').isDisabled(), true);
      await page.reload();
      await page.locator('#status').filter({ hasText: 'Active profile loaded' }).waitFor();
      assert.equal(await page.locator('#profileName').inputValue(), 'Person');
      await page.locator('#profileSelect').selectOption('Default');
      await page.locator('#status').filter({ hasText: 'Editing a saved profile' }).waitFor();
      assert.deepEqual(await redisValue(), { id: 1 });
      await click('rename');
      await page.locator('#profileName').fill('Team');
      await click('saveOnly');
      await click('deleteProfile');
      await page.locator('#confirm').click();
      await page.locator('#status').filter({ hasText: 'Profile deleted' }).waitFor();
      assert.equal(await page.locator('#profileSelect option').count(), 1);
      // 2. JSON 只交换当前配置，不含试解码数据，冲突时创建新草稿。
      await page.locator('#payload').fill('08 01');
      await click('exportProfile');
      const exported = await page.locator('#profileJSON').inputValue();
      assert.deepEqual(Object.keys(JSON.parse(exported)).sort(), [
        'emitDefaults',
        'files',
        'messageType',
        'name',
        'version',
        'wrapper',
      ]);
      assert.equal(JSON.parse(exported).name, 'Person');
      await page.locator('#transferAction').click();
      await click('importProfile');
      await page.locator('#profileJSON').fill('{}');
      await page.locator('#transferAction').click();
      await page.locator('#transferError').filter({ hasText: 'Invalid profile' }).waitFor();
      await page.locator('#profileFile').setInputFiles({
        name: 'profile.json',
        mimeType: 'application/json',
        buffer: Buffer.from(exported),
      });
      await page.locator('#transferAction').click();
      await page.locator('#transfer').waitFor({ state: 'hidden' });
      assert.equal(await page.locator('#profileName').inputValue(), 'Person 2');
      assert.equal(await page.locator('#messageType').inputValue(), 'sample.Person');
      await click('saveOnly');
      await click('newProfile');
      assert.equal(await page.locator('#fileSelect option').count(), 0);
      await click('add');
      assert.equal(await page.locator('#schema').isEnabled(), true);
      await page.locator('#editor button[value=close]').click();
      await page.locator('#profileSelect').selectOption('Person');
      await page.locator('#question button[value=cancel]').click();
      assert.match(await page.locator('#schema').inputValue(), /message Example/);
      await click('add');
      assert.match(await page.locator('#schema').inputValue(), /message Example2 /);
      await page.locator('#editor button[value=close]').click();
      await page.locator('#messageType option[value=Example2]').waitFor({ state: 'attached' });
      assert.deepEqual(await page.locator('#messageType option').allTextContents(), [
        'Example',
        'Example2',
      ]);
      await click('reload');
      await page.locator('#confirm').click();
      await page.locator('#status').filter({ hasText: 'Active profile loaded' }).waitFor();
      const extra = {
        name: 'extra.proto',
        mimeType: 'text/plain',
        buffer: Buffer.from('syntax="proto3";message Extra {}'),
      };
      await page.locator('#protoFiles').setInputFiles(extra);
      await page.locator('#confirm').click();
      await page.locator('#status').filter({ hasText: 'Files imported' }).waitFor();
      assert.equal(await page.locator('#fileSelect option').count(), 2);
      await page.locator('#protoFiles').setInputFiles(extra);
      await page.locator('#alternative').click();
      await idle();
      assert.equal(await page.locator('#fileSelect option').count(), 1);
      await page.locator('#messageType option[value=Extra]').waitFor({ state: 'attached' });
      assert.equal(await page.locator('#messageType').inputValue(), '');
      // 3. 验证自动解析失败后的恢复、嵌套折叠、跨折叠搜索及完整复制。
      await edit('syntax=oops');
      await page.locator('#schemaHint[data-kind=error]').waitFor();
      await edit('syntax="proto3";message Row {repeated int32 samples=1;string label=2;}');
      await page.locator('#messageType option[value=Row]').waitFor({ state: 'attached' });
      assert.equal(await page.locator('#messageType').inputValue(), '');
      await page.locator('#messageType').selectOption('Row');
      await page.locator('#payload').fill('08 01 08 02 12 03 41 64 61');
      await page.locator('#payload').press('Control+Enter');
      await page.locator('#output .string').filter({ hasText: 'Ada' }).waitFor();
      assert.equal(await page.locator('#output .numeric').count(), 2);
      const lineWith = (text) => page.locator('#output .line').filter({ hasText: text });
      const copyField = async (line, action, keyboard = false) => {
        if (keyboard) await line.locator('.fieldActions').press('Enter');
        else await line.click({ button: 'right' });
        const row = await line.boundingBox(),
          menu = await page.locator('#fieldMenu').boundingBox();
        assert.ok(menu.y >= row.y + row.height || menu.y + menu.height <= row.y);
        await page.locator('#fieldMenu [data-t=' + action + ']').click();
        await idle();
        return page.evaluate(() => window.copied);
      };
      assert.equal(await copyField(lineWith('Ada'), 'copyValue', true), 'Ada');
      assert.equal(await copyField(lineWith('Ada'), 'copyName'), 'label');
      assert.equal(await copyField(lineWith('Ada'), 'copyNode'), '"Ada"');
      assert.equal(await copyField(lineWith('2'), 'copyPath'), 'samples[1]');
      await page.locator('#output button.gutter').last().click();
      assert.equal(await page.locator('#output .numeric').count(), 0);
      assert.deepEqual(JSON.parse(await copyField(lineWith('samples'), 'copyNode')), [1, 2]);
      await click('copy');
      assert.deepEqual(JSON.parse(await page.evaluate(() => window.copied)), {
        label: 'Ada',
        samples: [1, 2],
      });
      await page.keyboard.press('Control+f');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'find');
      await page.locator('#find').fill('2');
      assert.equal(await page.locator('#output mark').textContent(), '2');
      await page.locator('#find').fill('a');
      await page.locator('#find').press('Enter');
      assert.equal(await page.locator('#hits').textContent(), '2/2');
      await click('maximize');
      assert.equal(await page.locator('#panel').isHidden(), true);
      assert.equal(
        await page.locator('#output').evaluate((el) => el.clientHeight > innerHeight * 0.8),
        true,
      );
      await lineWith('Ada').locator('.fieldActions').click();
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#fieldMenu').isHidden(), true);
      assert.equal(await page.locator('#maximize').getAttribute('aria-pressed'), 'true');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#panel').isVisible(), true);
      assert.equal(await page.locator('#hits').textContent(), '2/2');
      await click('fold');
      assert.equal(await page.locator('#output .line').count(), 1);
      await click('fold');
      assert.equal(await page.locator('#output .numeric').count(), 2);
      await click('togglePanel');
      assert.equal(await page.locator('#panel').isHidden(), true);
      await click('togglePanel');
      await page.locator('#payload').fill('08 01 '.repeat(10000) + '08 7f');
      await click('decode');
      assert.ok((await page.locator('#output .line').count()) < 100);
      await page.locator('#find').fill('127');
      await page.locator('#output mark').filter({ hasText: '127' }).waitFor();
      assert.equal(await copyField(lineWith('127'), 'copyPath'), 'samples[10000]');
      await click('copy');
      assert.equal(JSON.parse(await page.evaluate(() => window.copied)).samples.length, 10001);
      await edit(
        'syntax="proto3";message Row {message Battery {int32 soc=1;} repeated Battery batteries=1; map<string,string> labels=2;}',
      );
      await page.waitForFunction(() => document.querySelector('#messageType').value === 'Row');
      await page
        .locator('#payload')
        .fill('0A 02 08 60 0A 02 08 57 12 09 0A 04 61 2E 22 62 12 01 78');
      await click('decode');
      assert.equal(await copyField(lineWith('87'), 'copyPath'), 'batteries[1].soc');
      assert.equal(await copyField(lineWith('87'), 'copyValue'), '87');
      assert.equal(await copyField(lineWith('"x"'), 'copyName'), 'a."b');
      assert.equal(await copyField(lineWith('"x"'), 'copyPath'), 'labels["a.\\"b"]');
      await lineWith('batteries').locator('.gutter').click();
      await click('maximize');
      assert.equal(
        await copyField(lineWith('batteries'), 'copyNode'),
        JSON.stringify([{ soc: 96 }, { soc: 87 }], null, 2),
      );
      await page.keyboard.press('Escape');
      assert.equal(
        await lineWith('batteries').locator('.gutter').getAttribute('aria-expanded'),
        'false',
      );
      // 4. 不向宿主发送空字符串、超限文本或被截断的 JSON。
      await edit('syntax="proto3";message Row { string name=1; repeated string lines=2; }');
      await page.waitForFunction(() => document.querySelector('#messageType').value === 'Row');
      if (!(await page.locator('#defaults').isChecked())) await click('defaults');
      await click('clear');
      await click('decode');
      await copyField(lineWith('"name"'), 'copyValue');
      assert.match(await page.locator('#copyStatus').textContent(), /string is empty/);
      assert.equal(await copyField(lineWith('"name"'), 'copyNode'), '""');
      const largeRows = async (count) => {
        const entry = Buffer.concat([Buffer.from([18, 64]), Buffer.alloc(64, 65)]);
        await readBinary(Buffer.concat(Array(count).fill(entry)));
        await page.locator('#decodeStatus').filter({ hasText: 'Binary' }).waitFor();
        await click('decode');
        await page.locator('#decodeStatus[data-kind=success]').waitFor();
      };
      await largeRows(29300);
      await click('copy');
      assert.match(await page.locator('#copyStatus').textContent(), /without indentation/);
      assert.equal(await page.evaluate(() => JSON.parse(window.copied).lines.length), 29300);
      const node = await copyField(lineWith('"lines"'), 'copyNode');
      assert.equal(JSON.parse(node).length, 29300);
      assert.ok(!node.includes('\n'));
      await largeRows(30500);
      await click('copy');
      assert.match(await page.locator('#copyStatus').textContent(), /exceeds 2 MiB/);
      assert.equal(await page.evaluate(() => JSON.parse(window.copied).length), 29300);
      // 5. 模拟慢响应，等待旧结果返回时仍能编辑，旧结果不能覆盖新一轮解析。
      await page.evaluate(() => {
        const invoke = window.dbxPlugin.invoke;
        window.dbxPlugin.invoke = async (method, params) => {
          const result = await invoke(method, params);
          if (method === 'protobuf/schema/inspect' && result.messageTypes.includes('Older')) {
            await new Promise((resolve) => {
              window.releaseOlder = resolve;
            });
          }
          return result;
        };
      });
      await edit('syntax="proto3";message Older {}');
      await page.waitForFunction(() => typeof window.releaseOlder === 'function');
      await edit('syntax="proto3";message Latest {}');
      await page.evaluate(() => window.releaseOlder());
      await page.locator('#messageType option[value=Latest]').waitFor({ state: 'attached' });
      assert.equal(await page.locator('#messageType').inputValue(), '');
      assert.deepEqual(await page.locator('#messageType option').allTextContents(), ['Latest']);
      assert.deepEqual(errors, []);
    } finally {
      await browser?.close();
      if (server) await new Promise((resolve) => server.close(resolve));
      lines.close();
      child.stdin.end();
      await new Promise((resolve) => {
        if (child.exitCode !== null) return resolve();
        child.once('exit', resolve);
        setTimeout(() => {
          child.kill();
          resolve();
        }, 3000).unref();
      });
      fs.rmSync(directory, { recursive: true, force: true });
    }
  },
);
