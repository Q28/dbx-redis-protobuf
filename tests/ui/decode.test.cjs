const assert = require('node:assert/strict');
const { workbenchTest, examples } = require('../helpers/workbench.cjs');
workbenchTest(
  '大载荷分块、响应限制、传输中断清理和重试',
  { seed: true },
  async ({ page, rpc, readBinary, placeholder, decodeMethods, faults, idle }) => {
    // 原始输入恰好 2 MiB，末尾 id 跨请求传输后仍能读取，超出一字节则在本地拒绝。
    const exact = Buffer.alloc(2 * 1024 * 1024);
    exact.set([0x7a, 0xfa, 0xff, 0x7f]);
    exact.set([8, 42], exact.length - 2);
    // name 字段长 1,450,000 字节。相同大小的普通文本可返回，转义后超限必须收到 RPC 错误。
    const largeName = Buffer.alloc(1450004, '&');
    largeName.set([0x12, 0x90, 0xc0, 0x58]);
    await readBinary(largeName);
    await page.locator('#decodeStatus').filter({ hasText: '二进制' }).waitFor();
    assert.equal(await placeholder(), examples.base64);
    await page.locator('#decode').click();
    await page
      .locator('#decodeStatus[data-kind="error"]')
      .filter({ hasText: 'RESPONSE_LIMIT' })
      .waitFor();
    const redisName = () =>
      rpc('redis/codec/decode', { codecId: 'protobuf', rawBase64: largeName.toString('base64') });
    await assert.rejects(redisName(), /RESPONSE_LIMIT: .*8 MiB/);
    largeName.fill('A', 4);
    assert.equal((await redisName()).value.name.length, largeName.length - 4);
    decodeMethods.length = 0;
    await readBinary(exact);
    await page.locator('#decodeStatus').filter({ hasText: '二进制' }).waitFor();
    // 中途失败须取消暂存，保留原始输入以便直接重试。
    faults.interruptChunk = true;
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
    faults.interruptChunk = false;
    decodeMethods.length = 0;
    await page.locator('#decode').click();
    await page.locator('#decodeStatus[data-kind="warning"]').waitFor();
    assert.match(await page.locator('#decodeStatus').textContent(), /顶层未知字段/);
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
    await idle();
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
  },
);
