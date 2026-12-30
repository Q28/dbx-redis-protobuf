const assert = require('node:assert/strict');
const { workbenchTest, profile, teamSchema } = require('../helpers/workbench.cjs');
workbenchTest(
  '配置导入导出、版本和字段校验、名称冲突',
  { language: 'en', seed: { name: 'Person', config: profile('sample.Person', teamSchema) } },
  async ({ page, click }) => {
    // JSON 只交换当前配置，不含试解码数据，冲突时创建新草稿。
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
    for (const [input, hint] of [
      ['{', 'Invalid JSON'],
      ['{}', 'version, files'],
      ['[]', 'JSON object'],
      [JSON.stringify({ ...JSON.parse(exported), version: 2 }), 'version 1'],
      [JSON.stringify({ ...JSON.parse(exported), emitDefaults: 1 }), 'emitDefaults'],
      [JSON.stringify({ ...JSON.parse(exported), wrapper: 'invalid' }), 'wrapper'],
      [
        JSON.stringify({ ...JSON.parse(exported), messageType: 'Missing' }),
        'Message type not found',
      ],
    ]) {
      await page.locator('#profileJSON').fill(input);
      await page.locator('#transferAction').click();
      await page.locator('#transferError').filter({ hasText: hint }).waitFor();
      assert.equal(await page.locator('#profileJSON').inputValue(), input);
    }
    await page.locator('#profileFile').setInputFiles({
      name: 'large.json',
      mimeType: 'application/json',
      buffer: Buffer.alloc(4 * 1024 * 1024 + 1),
    });
    await page.locator('#transferError').filter({ hasText: '4 MiB' }).waitFor();
    assert.match(await page.locator('#profileJSON').inputValue(), /Missing/);
    for (const name of ['Test\nName', '\tTest', '   ', 'Test ', 'x'.repeat(81), null]) {
      await page.locator('#profileJSON').fill(JSON.stringify({ ...JSON.parse(exported), name }));
      await page.locator('#transferAction').click();
      await page.locator('#transferError').filter({ hasText: 'profile name' }).waitFor();
      assert.equal(await page.locator('#profileSelect').inputValue(), 'Person');
    }
    await page.locator('#profileFile').setInputFiles({
      name: 'profile.json',
      mimeType: 'application/json',
      buffer: Buffer.from(exported),
    });
    await page.locator('#transferAction').click();
    await page.locator('#profilePreview').waitFor();
    assert.equal(await page.locator('#previewOriginal').textContent(), 'Person');
    assert.equal(await page.locator('#previewName').textContent(), 'Person 2');
    assert.equal(await page.locator('#previewActive').textContent(), 'Person');
    assert.equal(await page.locator('#previewType').textContent(), 'sample.Person');
    assert.equal(await page.locator('#previewFiles').textContent(), '1');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#profileJSON').inputValue(), exported);
    assert.equal(await page.locator('#profileSelect').inputValue(), 'Person');
    await page.locator('#profileJSON').fill(
      JSON.stringify({
        ...JSON.parse(exported),
        wrapper: 'jdk-byte-array',
        emitDefaults: false,
      }),
    );
    await page.locator('#transferAction').click();
    await page.locator('#profilePreview').waitFor();
    assert.equal(await page.locator('#previewTarget').textContent(), 'New draft');
    assert.equal(await page.locator('#activeDefaults').textContent(), 'On');
    assert.equal(await page.locator('#previewDefaults.changed').textContent(), 'Off');
    assert.equal(await page.locator('#previewWrapper.changed').textContent(), 'Require JDK byte[]');
    assert.equal(await page.locator('#previewType.changed').count(), 0);
    await page.locator('#confirm').click();
    await page.locator('#transfer').waitFor({ state: 'hidden' });
    assert.equal(await page.locator('#profileName').inputValue(), 'Person 2');
    assert.equal(await page.locator('#messageType').inputValue(), 'sample.Person');
    await click('saveOnly');
  },
);
workbenchTest(
  '直接导入与配置 JSON 导入在调用宿主前检查文件数量和 UTF-8 大小',
  { seed: true },
  async ({ page, click, methods }) => {
    const oversized = '中'.repeat(175000);
    await click('importProfile');
    for (const files of [
      { 'a.proto': oversized },
      { 'b.proto': 'a'.repeat(2200000) },
      Object.fromEntries(Array.from({ length: 33 }, (_, n) => [n + '.proto', 'message A{}'])),
    ]) {
      const data = JSON.stringify({ ...profile(), files });
      await page.locator('#profileFile').setInputFiles({
        name: 'limit.json',
        mimeType: 'application/json',
        buffer: Buffer.from(data),
      });
      await page.waitForFunction(
        (n) => document.querySelector('#profileJSON').value.length === n,
        data.length,
      );
      await click('transferAction');
      assert.match(await page.locator('#transferError').textContent(), /512 KiB/);
      assert.equal(await page.locator('#profileJSON').inputValue(), data);
    }
    await page.keyboard.press('Escape');
    await page
      .locator('#protoFiles')
      .setInputFiles({ name: 'x.proto', mimeType: 'text/plain', buffer: Buffer.from(oversized) });
    await page.locator('#alternative').click();
    await page.locator('#fileStatus').filter({ hasText: '512 KiB' }).waitFor();
    assert.equal(await page.locator('#messageType').inputValue(), 'demo.Sample');
    assert.equal(methods.includes('protobuf/schema/inspect'), false);
  },
);
