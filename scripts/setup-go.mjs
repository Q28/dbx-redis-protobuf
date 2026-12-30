// 只向工程 .tools 写入固定工具链，不修改系统 PATH。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
const root = path.resolve(import.meta.dirname, '..');
const tools = path.join(root, '.tools');
// 与 CI 固定同一 Go 版本，按 Node.js 的原生架构选择官方压缩包和校验值。
const checksums = {
  amd64: '178ab98950ac69ab25069307dc6ade79f3816e414cce95b4da166a115cde1e7e',
  arm64: '9e7a72565792b8ab370b37ac9ac109799237abacb39ff2f541c438b963c0cc64',
};
const arch = process.arch === 'x64' ? 'amd64' : process.arch;
if (process.platform !== 'win32' || !Object.hasOwn(checksums, arch))
  throw new Error(
    '此辅助脚本用于 Windows x64 和 ARM64。其他平台请安装 Go 1.24+ 后直接 npm run build。',
  );
if (fs.existsSync(path.join(tools, 'go/bin/go.exe'))) {
  console.log('Local Go already exists.');
  process.exit(0);
}
fs.mkdirSync(tools, { recursive: true });
const filename = `go1.27.4.windows-${arch}.zip`;
const zip = path.join(tools, filename);
if (!fs.existsSync(zip)) {
  const response = await fetch('https://go.dev/dl/' + filename);
  if (!response.ok) throw new Error('Go download: ' + response.status);
  const output = fs.createWriteStream(zip);
  for await (const chunk of response.body) {
    if (!output.write(chunk)) await new Promise((resolve) => output.once('drain', resolve));
  }
  await new Promise((resolve) => output.end(resolve));
}
const hash = crypto.createHash('sha256');
for await (const chunk of fs.createReadStream(zip)) hash.update(chunk);
if (hash.digest('hex') !== checksums[arch])
  throw new Error('Go SHA-256 verification failed. Remove the invalid archive and run again.');
const result = spawnSync(
  'powershell.exe',
  [
    '-NoProfile',
    '-NonInteractive',
    '-File',
    path.join(root, 'scripts/expand-go.ps1'),
    '-Archive',
    zip,
    '-Destination',
    tools,
  ],
  { stdio: 'inherit' },
);
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
console.log('Go 1.27.4 ready in .tools/go');
