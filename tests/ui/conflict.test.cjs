const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { workbenchTest, profile, startBackend } = require('../helpers/workbench.cjs');

workbenchTest(
  '独立进程合并新增配置，拒绝过期写入并同步 Redis 生效项',
  { seed: true },
  async ({ rpc, directory }) => {
    const peer = startBackend(directory);
    try {
      const { id, version } = require('../../manifest.json');
      await peer.rpc('plugin/initialize', {
        host: { protocolVersions: [1] },
        plugin: { id, version },
      });
      const read = 'protobuf/config/get';
      const save = 'protobuf/profile/save';
      const { base } = await rpc(read, {});
      const draft = { config: profile(), base: { active: base.active, edited: '' } };
      await Promise.all([
        rpc(save, { ...draft, name: 'TeamA' }),
        peer.rpc(save, { ...draft, name: 'TeamB' }),
      ]);
      assert.deepEqual((await rpc(read, {})).names, ['Default', 'TeamA', 'TeamB']);
      const update = { name: 'Default', originalName: 'Default', base };
      const changed = profile(
        'demo.Other',
        'syntax="proto3";package demo;message Other {int32 count=1;}',
      );
      await rpc(save, { ...update, config: changed });
      const decoded = await peer.rpc('redis/codec/decode', {
        codecId: 'protobuf',
        rawBase64: 'CCo=',
      });
      assert.deepEqual(decoded.value, { count: 42 });
      await assert.rejects(peer.rpc(save, { ...update, config: profile() }), /PROFILE_CONFLICT/);
      const disk = JSON.parse(fs.readFileSync(path.join(directory, 'profiles.json'), 'utf8'));
      assert.deepEqual(Object.keys(disk.profiles).sort(), ['Default', 'TeamA', 'TeamB']);
      assert.equal(disk.profiles.Default.messageType, 'demo.Other');
    } finally {
      await peer.close();
    }
  },
);

workbenchTest(
  '配置损坏时保留草稿并禁止保存，原地恢复后可重试',
  { seed: true },
  async ({ page, click, directory, methods }) => {
    const file = path.join(directory, 'profiles.json');
    const saved = fs.readFileSync(file);
    fs.writeFileSync(file, '{invalid');
    await page.reload();
    await page.locator('#loadError').filter({ hasText: 'profiles.json' }).waitFor();
    await click('add');
    await page.locator('#editor button[value=close]').click();
    await page.locator('#messageType option[value=Example]').waitFor({ state: 'attached' });
    await page.locator('#payload').fill('0A 02 48 69');
    await click('decode');
    assert.match(await page.locator('#output').textContent(), /Hi/);
    await click('retryLoad');
    assert.equal(await page.locator('#loadError').isVisible(), true);
    assert.equal(await page.locator('#save').isDisabled(), true);
    assert.equal(await page.locator('#exportProfile').isEnabled(), true);
    assert.equal(methods.includes('protobuf/profile/save'), false);
    assert.equal(fs.readFileSync(file, 'utf8'), '{invalid');
    fs.writeFileSync(file, saved);
    await click('retryLoad');
    assert.equal(await page.locator('#loadError').isHidden(), true);
    assert.equal(await page.locator('#profileName').inputValue(), 'Default 2');
    assert.equal(await page.locator('#messageType').inputValue(), 'Example');
    await click('saveOnly');
    const restored = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(restored.active, 'Default');
    assert.equal(restored.profiles['Default 2'].messageType, 'Example');
  },
);
workbenchTest(
  '旧版单配置损坏时恢复焦点仍可另存，保留原文件',
  {},
  async ({ page, click, directory }) => {
    const legacy = path.join(directory, 'active-profile.json');
    fs.writeFileSync(legacy, '{invalid');
    await page.reload();
    const warning = page.locator('#status').filter({ hasText: '无法读取配置' });
    await warning.waitFor();
    await click('add');
    await page.locator('#editor button[value=close]').click();
    await page.locator('#messageType option[value=Example]').waitFor({ state: 'attached' });
    await page.evaluate(() => {
      document.querySelector('#status').textContent = '';
      window.dispatchEvent(new Event('focus'));
    });
    await warning.waitFor();
    assert.equal(await page.locator('#loadError').isHidden(), true);
    await click('save');
    const saved = JSON.parse(fs.readFileSync(path.join(directory, 'profiles.json'), 'utf8'));
    assert.equal(saved.profiles.Default.messageType, 'Example');
    assert.equal(fs.readFileSync(legacy, 'utf8'), '{invalid');
  },
);
workbenchTest(
  '双窗口拒绝过期保存与生效项回退，保留草稿',
  { seed: true },
  async ({ page, click, idle, context, errors, rpc }) => {
    await click('newProfile');
    await click('add');
    await page.locator('#editor button[value=close]').click();
    await page.locator('#messageType option[value=Example]').waitFor({ state: 'attached' });
    // 两页同时编辑。旧页未收到焦点通知时，后端也必须拒绝覆盖。
    await page.locator('#profileName').fill('Concurrent');
    await click('save');
    await click('confirm');
    const peer = await context.newPage();
    peer.setDefaultTimeout(6500);
    peer.on('pageerror', (e) => errors.push(e.message));
    await peer.goto(page.url());
    await peer.locator('#status').filter({ hasText: '已载入生效配置' }).waitFor();
    await peer.locator('#defaults').uncheck();
    await page.locator('#wrapper').selectOption('protobuf');
    await click('save');
    await peer.locator('#save').click();
    await peer.locator('#conflict').waitFor();
    assert.equal(await peer.locator('#defaults').isChecked(), false);
    assert.equal((await rpc('protobuf/config/get', {})).config.wrapper, 'protobuf');
    await peer.locator('#copyDraft').click();
    await peer.locator('#saveOnly').click();
    await peer.locator('#status').filter({ hasText: 'Redis 生效项不变' }).waitFor();
    assert.equal((await rpc('protobuf/config/get', {})).activeName, 'Concurrent');
    // 另一页显式启用后，恢复焦点只能刷新生效项提示，不能静默覆盖草稿。
    await click('defaults');
    await peer.locator('#activate').click();
    await peer.locator('#confirm').click();
    await peer.locator('#status').filter({ hasText: '重新选择解码器' }).waitFor();
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.locator('#conflict').waitFor();
    assert.equal(await page.locator('#save').isDisabled(), true);
    assert.equal(await page.locator('#defaults').isChecked(), false);
    assert.match(await page.locator('#active').textContent(), /Concurrent 副本/);
    await click('reloadLatest');
    await page.locator('#confirm').click();
    await idle();
    assert.equal(await page.locator('#conflict').isHidden(), true);
    assert.equal(await page.locator('#defaults').isChecked(), true);
    assert.equal((await rpc('protobuf/config/get', {})).activeName, 'Concurrent 副本');
    await peer.close();
  },
);
workbenchTest(
  '配置读取连续失败时阻止保存，重试保留同名草稿并校验版本',
  { seed: true, failLoads: 2 },
  async ({ page, click, methods, rpc }) => {
    await click('add');
    await page.locator('#editor button[value=close]').click();
    await page.locator('#messageType option[value=Example]').waitFor({ state: 'attached' });
    await page.locator('#defaults').uncheck();
    await page.locator('#payload').fill('0A 02 48 69');
    assert.equal(await page.locator('#save').isDisabled(), true);
    await click('retryLoad');
    assert.equal(await page.locator('#loadError').isVisible(), true);
    assert.equal(await page.locator('#save').isDisabled(), true);
    assert.equal(methods.includes('protobuf/profile/save'), false);
    await click('retryLoad');
    assert.equal(await page.locator('#loadError').isHidden(), true);
    assert.equal(await page.locator('#profileName').inputValue(), 'Default 2');
    assert.equal(await page.locator('#messageType').inputValue(), 'Example');
    assert.equal(await page.locator('#defaults').isChecked(), false);
    assert.equal(await page.locator('#payload').inputValue(), '0A 02 48 69');
    assert.equal(await page.locator('#saveOnly').isEnabled(), true);
    const config = { ...profile(), wrapper: 'protobuf' };
    await rpc('protobuf/config/save', config);
    await click('saveOnly');
    await page.locator('#conflict').waitFor();
    assert.equal(await page.locator('#save').isDisabled(), true);
    await click('copyDraft');
    await click('saveOnly');
    const saved = await rpc('protobuf/config/get', {});
    assert.equal(saved.config.wrapper, 'protobuf');
    assert.equal(saved.names.length, 2);
    assert.equal(saved.activeName, 'Default');
  },
);
workbenchTest(
  '首次读取失败后，无草稿时可正常载入原配置',
  { seed: true, failLoads: 1 },
  async ({ page, click }) => {
    await click('retryLoad');
    assert.equal(await page.locator('#messageType').inputValue(), 'demo.Sample');
    assert.equal(await page.locator('#draftState').textContent(), '');
    assert.equal(await page.locator('#loadError').isHidden(), true);
  },
);
