const assert = require('node:assert/strict');
const { workbenchTest, profile, teamSchema } = require('../helpers/workbench.cjs');
workbenchTest(
  '缺失 import 时定位引用文件，保留其他文件的未保存修改',
  {},
  async ({ page, click }) => {
    const order =
      'syntax="proto3"; package p; import "common/part.proto"; message Order { Part item=1; }';
    const part = 'syntax="proto3"; package p; message Part {}';
    await page.locator('#protoFiles').setInputFiles(
      [
        ['order.proto', order],
        ['part.proto', part],
      ].map(([name, source]) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(source) })),
    );
    await page.locator('#schemaHint').filter({ hasText: 'order.proto:1:36' }).waitFor();
    assert.match(await page.locator('#schemaHint').textContent(), /common\/part\.proto/);
    // 矮窗和窄窗中实际点击，确认按钮没有被下方的载荷包装控件覆盖。
    const viewport = page.viewportSize();
    for (const [width, height] of [
      [1120, 600],
      [1024, 540],
      [900, 510],
      [800, 480],
      [700, 520],
      [360, 520],
    ]) {
      await page.setViewportSize({ width, height });
      await click('locateSchema');
      assert.equal(await page.locator('#schema').evaluate((el) => el.selectionStart), 35);
      await page.locator('#editor button[value=close]').click();
    }
    await page.setViewportSize(viewport);
    await page.locator('#fileSelect').selectOption('part.proto');
    await click('edit');
    await page.locator('#filePath').fill('common/new.proto');
    await page.locator('#filePath').press('Tab');
    const source = page.locator('#schema');
    const draft = part + '\n// 仍未保存';
    await source.fill(draft);
    await click('locateEditor');
    assert.equal(await page.locator('#filePath').inputValue(), 'order.proto');
    assert.equal(await source.evaluate((el) => el.selectionStart), 35);
    assert.equal(await source.inputValue(), order);
    const prefix = 'syntax="proto3"; package p;\n\t/*中文😀*/ import ';
    await source.fill(prefix + order.slice(35));
    await page.locator('#editor button[value=close]').click();
    await page.locator('#fileSelect').selectOption('common/new.proto');
    assert.equal(await source.inputValue(), draft);
    await click('locateSchema');
    assert.equal(await source.evaluate((el) => el.selectionStart), prefix.length);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'schema');
    await source.fill(order.replace('common/part.proto', 'common/new.proto'));
    await page.locator('#editor button[value=close]').click();
    await page.locator('#messageType option[value="p.Order"]').waitFor({ state: 'attached' });
    assert.equal(await page.locator('#locateSchema').isHidden(), true);
    assert.equal(await page.locator('#locateEditor').isHidden(), true);
  },
);
workbenchTest(
  '重选类型、英文帮助与编辑后的类型保留',
  { language: 'en', seed: true },
  async ({ page, click, edit, help, guidance }) => {
    await page.locator('#status').filter({ hasText: 'Active profile loaded' }).waitFor();
    await help.click();
    assert.equal(await guidance.locator('h2').textContent(), 'Help');
    assert.doesNotMatch(await guidance.textContent(), /[\u4e00-\u9fff]/u);
    await guidance.locator('.primary').click();
    assert.equal(await page.locator('#save').isHidden(), true);
    // 重选当前类型不应丢失结果，恢复到保存值后也不应再提示未保存。
    await page.locator('#payload').fill('08 01 12 03 41 64 61');
    await click('decode');
    await page.locator('#find').fill('Ada');
    await page.locator('#typeSearch').fill('sample');
    await page.locator('#typeSearch').press('Enter');
    assert.equal(await page.locator('#output mark').textContent(), 'Ada');
    assert.equal(await page.locator('#draftState').textContent(), '');
    await click('rename');
    await page.locator('#profileName').fill('😀'.repeat(81));
    await click('save');
    assert.match(await page.locator('#status').textContent(), /profile name/);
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
    const draft = teamSchema;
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
    await page.locator('#typeSearch').fill('person');
    assert.match(
      await page.locator('#schemaHint').textContent(),
      /Still using sample.Team.*Enter.*sample.Person/,
    );
    assert.match(await page.locator('#context').textContent(), /sample.Team/);
    await page.locator('#typeSearch').fill('none-found');
    assert.match(await page.locator('#schemaHint').textContent(), /Still using sample.Team/);
    await page.locator('#typeSearch').fill('');
    assert.equal(await page.locator('#schemaHint').textContent(), '');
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
  },
);
workbenchTest(
  '新文件命名、导入追加和替换',
  { language: 'en', seed: { name: 'Person', config: profile('sample.Person', teamSchema) } },
  async ({ page, click, idle }) => {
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
  },
);
workbenchTest('慢响应不覆盖新一轮解析', { language: 'en', seed: true }, async ({ page, edit }) => {
  // 模拟慢响应，等待旧结果返回时仍能编辑，旧结果不能覆盖新一轮解析。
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
});
