const assert = require('node:assert/strict');
const { workbenchTest, examples, root } = require('../helpers/workbench.cjs');
const fs = require('node:fs');
const path = require('node:path');
workbenchTest(
  '导入样例、Redis 解码、帮助弹窗与窄屏输入转换',
  {},
  async ({ page, rpc, decodeMethods, placeholder, help, guidance }) => {
    assert.equal(await placeholder(), examples.hex);
    for (const mode of ['base64', 'decimal', 'json', 'hex']) {
      await page.locator('#encoding').selectOption(mode);
      assert.equal(await placeholder(), examples[mode]);
      assert.equal(await page.locator('#payload').inputValue(), '');
    }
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
    // 帮助入口独立于配置菜单，关闭后保留当前解码结果和键盘焦点。
    assert.equal(await help.isVisible(), true);
    await help.click();
    assert.equal(await guidance.locator('li').count(), 3);
    assert.match(await guidance.innerText(), /Redis Protobuf Decoder/);
    await guidance.locator('.bar button').click();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'help');
    assert.match(await page.locator('#output').textContent(), /Ada/);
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
    await page.setViewportSize({ width: 360, height: 520 });
    await help.click();
    await guidance.locator('summary').last().click();
    await page.waitForFunction(() => {
      const body = document.querySelector('#helpBody');
      const item = body.querySelector('details[open]');
      return item && item.getBoundingClientRect().bottom <= body.getBoundingClientRect().bottom + 1;
    });
    assert.equal(
      await guidance.evaluate((el) => {
        const body = el.querySelector('#helpBody');
        const close = el.querySelector('.primary').getBoundingClientRect();
        return (
          body.scrollWidth <= body.clientWidth &&
          close.bottom <= innerHeight &&
          close.top >= body.getBoundingClientRect().bottom &&
          close.left > innerWidth / 2
        );
      }),
      true,
    );
    await page.keyboard.press('Escape');
    await guidance.waitFor({ state: 'hidden' });
    await help.click();
    assert.equal(await guidance.locator('details[open]').count(), 0);
    assert.equal(await guidance.locator('#helpBody').evaluate((el) => el.scrollTop), 0);
    await guidance.locator('.primary').click();
    await page.setViewportSize({ width: 390, height: 844 });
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
      assert.equal(await placeholder(), examples[mode]);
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
  },
);
workbenchTest(
  '新建模板的四种输入示例、窄屏定位与 Base64 报错',
  { seed: true },
  async ({ page, click }) => {
    await click('newProfile');
    await click('add');
    await page.locator('#editor button[value=close]').click();
    await page.locator('#messageType option[value=Example]').waitFor({ state: 'attached' });
    await page.setViewportSize({ width: 360, height: 520 });
    assert.equal(
      (await page.locator('#more').boundingBox()).y,
      (await page.locator('#newProfile').boundingBox()).y,
    );
    for (const [mode, input] of Object.entries(examples)) {
      await page.locator('#encoding').selectOption(mode);
      await page.locator('#payload').fill(input);
      await click('decode');
      await page.locator('#decodeStatus[data-kind=success]').waitFor();
      assert.equal(JSON.parse(await page.locator('#output').textContent()).value, 'Hi');
      assert.ok(
        await page
          .locator('#output')
          .evaluate(
            (el) =>
              el.getBoundingClientRect().top + 44 <=
              document.querySelector('#work').getBoundingClientRect().bottom,
          ),
      );
    }
    await page.locator('#encoding').selectOption('base64');
    await page.locator('#payload').fill('CAF=');
    await page.locator('#convert').selectOption('hex');
    assert.match(await page.locator('#decodeStatus').textContent(), /Base64 格式错误/);
    await page.locator('#payload').fill('@@@');
    await click('decode');
    assert.match(await page.locator('#decodeStatus').textContent(), /Base64 格式错误/);
    await page.setViewportSize({ width: 1170, height: 684 });

    await page.locator('#encoding').selectOption('json');
    await page.locator('#payload').fill('');
    await click('decode');
    assert.equal(await page.locator('#decodeStatus').getAttribute('data-kind'), 'success');
    assert.deepEqual(JSON.parse(await page.locator('#output').textContent()), { value: '' });
  },
);
