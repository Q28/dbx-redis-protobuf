// 只向工程 .tools 写入固定工具链，不修改系统 PATH。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
const root = path.resolve(import.meta.dirname, '..');
const tools = path.join(root, '.tools');
if (process.platform !== 'win32' || process.arch !== 'x64')
  throw new Error('此辅助脚本用于 Windows x64；其他平台请安装 Go 1.24+ 后直接 npm run build。');
if (fs.existsSync(path.join(tools, 'go/bin/go.exe'))) {
  console.log('Local Go already exists.');
  process.exit(0);
}
fs.mkdirSync(tools, { recursive: true });
const zip = path.join(tools, 'go1.27.4.windows-amd64.zip');
const expected = '178ab98950ac69ab25069307dc6ade79f3816e414cce95b4da166a115cde1e7e';
if (!fs.existsSync(zip)) {
  const response = await fetch('https://go.dev/dl/go1.27.4.windows-amd64.zip');
  if (!response.ok) throw new Error('Go download: ' + response.status);
  const output = fs.createWriteStream(zip);
  for await (const chunk of response.body) {
    if (!output.write(chunk)) await new Promise((resolve) => output.once('drain', resolve));
  }
  await new Promise((resolve) => output.end(resolve));
}
const hash = crypto.createHash('sha256');
for await (const chunk of fs.createReadStream(zip)) hash.update(chunk);
if (hash.digest('hex') !== expected)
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
