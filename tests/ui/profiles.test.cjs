const assert = require('node:assert/strict');
const { workbenchTest, profile, teamSchema } = require('../helpers/workbench.cjs');
workbenchTest(
  '普通保存、显式启用、重命名、删除与 Redis 生效配置',
  { language: 'en', seed: { config: profile('sample.Team', teamSchema) } },
  async ({ page, rpc, click, help }) => {
    // 复制后仅保存一套新配置，Redis 仍使用原来的消息类型。
    const redisValue = async () =>
      (await rpc('redis/codec/decode', { codecId: 'protobuf', rawBase64: 'CAE=' })).value;
    assert.equal(await page.locator('#deleteProfile').isDisabled(), true);
    await click('duplicateProfile');
    const originalSize = page.viewportSize();
    await page.setViewportSize({ width: 360, height: 520 });
    const nameBox = await page.locator('#profileName').boundingBox();
    const helpBox = await help.boundingBox();
    assert.ok(helpBox.x >= nameBox.x + nameBox.width && helpBox.y === nameBox.y);
    await page.setViewportSize(originalSize);
    await page.locator('#profileName').fill('Person');
    await page.locator('#messageType').selectOption('sample.Person');
    await page.locator('#payload').fill('08 01 12 02 18 07');
    await click('decode');
    assert.match(await page.locator('#decodeStatus').textContent(), /nested messages/);
    await page.locator('#payload').fill('08 01 18 07 12 02 18 07');
    await click('decode');
    assert.match(await page.locator('#decodeStatus').textContent(), /Top-level and nested/);
    assert.equal(await page.locator('#copy').isEnabled(), true);
    await page.locator('#payload').fill('08 01');
    await click('decode');
    assert.equal(await page.locator('#decodeStatus').getAttribute('data-kind'), 'success');
    assert.match(await page.locator('#context').textContent(), /sample.Person/);
    await click('saveOnly');
    assert.match(await page.locator('#output').textContent(), /"id"/);
    await assert.rejects(redisValue(), /PROTOBUF_UNKNOWN_ONLY: .*Schema.*消息类型/);
    assert.deepEqual(
      (await rpc('redis/codec/decode', { codecId: 'protobuf', rawBase64: 'CgFB' })).value,
      { title: 'A' },
    );
    await click('activate');
    assert.equal(await page.locator('#previewActive').textContent(), 'Default');
    assert.equal(await page.locator('#previewName').textContent(), 'Person');
    assert.equal(await page.locator('#previewType').textContent(), 'sample.Person');
    assert.equal(await page.locator('#activeType').textContent(), 'sample.Team');
    assert.equal(await page.locator('#previewType.changed').count(), 1);
    assert.equal(await page.locator('#previewWrapper.changed').count(), 0);
    assert.equal(await page.locator('#previewDefaults.changed').count(), 0);
    assert.equal(await page.locator('#previewTarget').textContent(), 'To activate');
    await page.locator('#question button[value=cancel]').click();
    assert.equal((await rpc('protobuf/config/get', {})).activeName, 'Default');
    await click('activate');
    await click('confirm');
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
    const longName = '😀'.repeat(80);
    await page.locator('#profileName').fill(longName);
    await click('save');
    assert.equal(await page.locator('#previewName').textContent(), longName);
    await page.locator('#question button[value=cancel]').click();
    await click('saveOnly');
    assert.equal(await page.locator('#profileSelect').inputValue(), longName);
    await click('rename');
    await page.locator('#profileName').fill('Team');
    await click('saveOnly');
    await click('deleteProfile');
    await page.locator('#confirm').click();
    await page.locator('#status').filter({ hasText: 'Profile deleted' }).waitFor();
    assert.equal(await page.locator('#profileSelect option').count(), 1);
  },
);
