const assert = require('node:assert/strict');
const { workbenchTest, profile } = require('../helpers/workbench.cjs');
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
