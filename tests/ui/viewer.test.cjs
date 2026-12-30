const assert = require('node:assert/strict');
const { workbenchTest } = require('../helpers/workbench.cjs');
workbenchTest(
  '大结果合并连续搜索、跨块跳转，清空结果后取消待执行搜索',
  { seed: true },
  async ({ page, readBinary, click }) => {
    // name 字段长度为 2^19，十六进制变长长度前缀 80 80 20。
    await readBinary(Buffer.concat([Buffer.from([18, 128, 128, 32]), Buffer.alloc(524288, 88)]));
    await page.locator('#decodeStatus').filter({ hasText: '二进制' }).waitFor();
    await click('decode');
    const find = page.locator('#find');
    const hits = page.locator('#hits');
    await find.fill('x');
    await find.fill('xx');
    await hits.filter({ hasText: '1/262144 处 · 1 行' }).waitFor();
    await find.press('Shift+Enter');
    assert.equal(await hits.textContent(), '262144/262144 处 · 1 行');
    await find.press('Enter');
    assert.equal(await hits.textContent(), '1/262144 处 · 1 行');
    await find.fill('X');
    await find.press('Enter');
    assert.equal(await hits.textContent(), '1/524288 处 · 1 行');
    await find.fill('XXX');
    await click('clear');
    await page.waitForTimeout(200);
    assert.equal(await hits.textContent(), '');
    assert.equal(await page.locator('#output mark').count(), 0);
    assert.equal(await page.locator('#next').isDisabled(), true);
  },
);
function fieldTools(page, idle) {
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

  return { lineWith, copyField };
}
workbenchTest(
  '同一行多次匹配逐处跳转，支持反向循环和清空',
  { seed: true },
  async ({ page, click }) => {
    await page.locator('#payload').fill('12 07 58 59 5A 20 58 59 5A');
    await click('decode');
    await click('fold');
    const find = page.locator('#find');
    const hits = page.locator('#hits');
    const mark = page.locator('#output mark');
    await find.fill('xyz');
    assert.equal(await hits.textContent(), '1/2 处 · 1 行');
    const first = (await mark.boundingBox()).x;
    await find.press('Enter');
    assert.equal(await hits.textContent(), '2/2 处 · 1 行');
    assert.ok((await mark.boundingBox()).x > first);
    await click('next');
    assert.equal((await mark.boundingBox()).x, first);
    await find.press('Shift+Enter');
    assert.equal(await hits.textContent(), '2/2 处 · 1 行');
    await find.fill('.*');
    assert.equal(await hits.textContent(), '0/0 处 · 0 行');
    assert.equal(await page.locator('#prev').isDisabled(), true);
    await find.clear();
    assert.equal(await hits.textContent(), '');
    assert.equal(await mark.count(), 0);
  },
);
workbenchTest('macOS 显示 Command 快捷键并支持试解码和搜索', { seed: true }, async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'platform', { value: 'MacIntel' }),
  );
  await page.reload();
  await page.locator('#workspace:not([inert])').waitFor();
  assert.equal(await page.locator('#decode kbd').textContent(), '⌘ ↵');
  assert.deepEqual(await page.locator('#guidance kbd').allTextContents(), ['⌘ + Enter', '⌘ + F']);
  await page.locator('#payload').fill('08 2A');
  await page.locator('#payload').press('Meta+Enter');
  await page.locator('#output').filter({ hasText: '42' }).waitFor();
  await page.keyboard.press('Meta+f');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'find');
});

workbenchTest(
  'JSON 搜索、虚拟列表、折叠和字段级复制',
  { language: 'en', seed: true },
  async ({ page, click, edit, idle }) => {
    // 验证自动解析失败后的恢复、嵌套折叠、跨折叠搜索及完整复制。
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
    const { lineWith, copyField } = fieldTools(page, idle);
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
    assert.equal(await page.locator('#hits').textContent(), '2/4 matches · 2 lines');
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
    assert.equal(await page.locator('#hits').textContent(), '2/4 matches · 2 lines');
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
    await page.locator('#payload').fill('0A 02 08 60 0A 02 08 57 12 09 0A 04 61 2E 22 62 12 01 78');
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
  },
);
workbenchTest(
  '剪贴板超限时使用紧凑格式并保留完整内容',
  { language: 'en', seed: true },
  async ({ page, click, edit, idle, readBinary }) => {
    const { lineWith, copyField } = fieldTools(page, idle);
    // 不向宿主发送空字符串、超限文本或被截断的 JSON。
    await edit('syntax="proto3";message Row { string name=1; repeated string lines=2; }');
    await page.locator('#messageType').selectOption('Row');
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
  },
);
