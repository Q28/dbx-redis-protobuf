import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const manifest = JSON.parse(read('manifest.json'));
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const { id, version, publisher, source, homepage } = manifest;
const tag = 'v' + version;
const releasing = process.env.GITHUB_EVENT_NAME === 'release';
const verifyPackage = process.argv.includes('--artifact');
const smoke = process.argv.includes('--smoke');

// DBX CLI 按当前宿主构建。日常检查和正式发布共用同一组原生 runner。
const targets = {
  'windows-x64': { runner: 'windows-2022', goos: 'windows', goarch: 'amd64' },
  'windows-arm64': { runner: 'windows-11-arm', goos: 'windows', goarch: 'arm64' },
  'darwin-arm64': { runner: 'macos-26', goos: 'darwin', goarch: 'arm64' },
  'darwin-x64': { runner: 'macos-26-intel', goos: 'darwin', goarch: 'amd64' },
  'linux-x64': { runner: 'ubuntu-24.04', goos: 'linux', goarch: 'amd64' },
  'linux-arm64': { runner: 'ubuntu-24.04-arm', goos: 'linux', goarch: 'arm64' },
};

function check(condition, message) {
  if (!condition) throw new Error(message);
}

// 1. 普通 CI 和本地开发也检查版本、正式身份和源码地址，不要求预先创建标签。
check(id === 'io.github.q28.redis-protobuf' && publisher === 'q28', '插件 ID 或发布者不匹配');
check(
  version && [pkg.version, lock.version, lock.packages?.['']?.version].every((v) => v === version),
  'manifest.json、package.json 和 package-lock.json 版本不一致',
);
check(
  homepage === 'https://github.com/Q28/dbx-redis-protobuf' && source === homepage + '/tree/' + tag,
  '源码地址必须指向当前版本标签 ' + tag,
);
check(fs.existsSync(path.join(root, 'LICENSE')), '缺少 LICENSE');
const binaryName = 'dbx-plugin-redis-protobuf';
check(manifest.entrypoints.backend.executable === 'bin/' + binaryName, '源码后端入口不匹配');
check(!smoke || verifyPackage, '--smoke 需要与 --artifact 一起使用');
const backend = read('backend/main.go');
check(
  backend.match(/^const pluginID = "([^"]+)"\r?$/m)?.[1] === id &&
    backend.match(/^const pluginVersion = "([^"]+)"\r?$/m)?.[1] === version,
  'Manifest 与后端身份或版本不一致',
);

// 2. 发布时必须从对应标签的干净提交构建。本地候选包允许在打标签前验收。
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
if (releasing || verifyPackage) {
  const head = git('rev-parse', 'HEAD');
  if (releasing) {
    check(process.env.GITHUB_REF === 'refs/tags/' + tag, 'Release 标签与版本不一致');
    check(
      process.env.GITHUB_SHA === head &&
        git('rev-parse', 'refs/tags/' + tag + '^{commit}') === head,
      'Release 标签、触发提交和检出提交不一致',
    );
  }
  check(!git('status', '--porcelain', '--untracked-files=normal'), '构建工作区存在未提交改动');
  if (verifyPackage) await verifyArtifact(head);
}
if (process.argv.includes('--matrix')) {
  const include = Object.entries(targets).map(([target, { runner }]) => ({ runner, target }));
  const matrix = JSON.stringify({ include });
  if (process.env.GITHUB_OUTPUT)
    fs.appendFileSync(process.env.GITHUB_OUTPUT, 'matrix=' + matrix + '\n');
  console.log(matrix);
}
console.log('Release checks passed:', id, tag);

async function verifyArtifact(head) {
  // 3. 核对实际包内的可执行文件，避免上传旧包或未提交版本的构建结果。
  const osName = process.platform === 'win32' ? 'windows' : process.platform;
  const host = osName + '-' + process.arch;
  const target = process.env.DBX_PLUGIN_TARGET ?? host;
  check(Object.hasOwn(targets, target), '不支持的发布目标 ' + target);
  check(target === host, '发布目标 ' + target + ' 与当前宿主 ' + host + ' 不一致');
  const { goos, goarch } = targets[target];
  const base = [id, version, target].join('-');
  const archive = path.join(root, 'dist', base + '.dbxp');
  const metadata = JSON.parse(read('dist/' + base + '.artifact.json'));
  const bytes = fs.readFileSync(archive);
  check(
    metadata.target === target &&
      metadata.url === path.basename(archive) &&
      metadata.size === bytes.length &&
      metadata.sha256 === createHash('sha256').update(bytes).digest('hex'),
    '候选包与 artifact 元数据不一致',
  );
  // .dbxp 是 ZIP。Linux 的 GNU tar 不支持 ZIP，Windows 需避开 Git Bash 的同名命令。
  const [reader, flag] = {
    windows: [path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), '-xOf'],
    darwin: ['/usr/bin/tar', '-xOf'],
    linux: ['unzip', '-p'],
  }[goos];
  const extract = (file) =>
    execFileSync(reader, [flag, path.basename(archive), file], {
      cwd: path.dirname(archive),
      maxBuffer: 32 * 1024 * 1024,
    });
  const packed = JSON.parse(extract('manifest.json').toString('utf8'));
  // DBX CLI 将源码入口改写为 bin/<平台>/<文件名>，只有 Windows 带 .exe。
  const executable = 'bin/' + target + '/' + binaryName + (goos === 'windows' ? '.exe' : '');
  check(
    packed.id === id &&
      packed.version === version &&
      packed.publisher === publisher &&
      packed.source === source &&
      packed.entrypoints.backend.executable === executable,
    '包内清单不匹配',
  );
  for (const file of fs.readdirSync(path.join(root, 'ui'))) {
    const entry = 'ui/' + file;
    check(
      extract(entry).equals(fs.readFileSync(path.join(root, entry))),
      '包内界面与当前源码不一致 ' + entry,
    );
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dbx-release-check-'));
  const binary = path.join(dir, path.basename(executable));
  try {
    fs.writeFileSync(binary, extract(executable), { mode: 0o700 });
    const localGo = path.join(
      root,
      '.tools/go/bin',
      process.platform === 'win32' ? 'go.exe' : 'go',
    );
    const go = !releasing && fs.existsSync(localGo) ? localGo : 'go';
    const info = JSON.parse(
      execFileSync(go, ['version', '-m', '-json', binary], { encoding: 'utf8' }),
    );
    const settings = Object.fromEntries(info.Settings.map(({ Key, Value }) => [Key, Value]));
    check(
      settings['vcs.revision'] === head &&
        settings['vcs.modified'] === 'false' &&
        settings.GOOS === goos &&
        settings.GOARCH === goarch,
      '包内后端的构建提交、工作区状态或平台不匹配',
    );
    if (smoke) smokeTest(binary, dir);
  } finally {
    // Windows 进程退出后文件句柄可能延迟释放，异步清理允许事件循环回收句柄。
    await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
  }
  console.log('Verified:', target, executable);
}

// 4. 仅对刚构建的本机包执行。使用隔离配置，验证包内后端能启动并解码 Redis 值。
function smokeTest(binary, dir) {
  const sample = {
    version: 1,
    files: { 'sample.proto': 'syntax = "proto3"; message Sample { int64 id = 1; }' },
    messageType: 'Sample',
    wrapper: 'auto',
    emitDefaults: true,
  };
  fs.writeFileSync(
    path.join(dir, 'profiles.json'),
    JSON.stringify({ version: 2, active: 'Test', profiles: { Test: sample } }),
  );
  const request = (id, method, params) =>
    JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n';
  const input =
    request(1, 'plugin/initialize', { host: { protocolVersions: [1] }, plugin: { id, version } }) +
    request(2, 'redis/codec/decode', { codecId: 'protobuf', rawBase64: 'CCo=' });
  const output = execFileSync(binary, [], {
    cwd: dir,
    env: { ...process.env, DBX_PLUGIN_DATA_DIR: dir },
    input,
    encoding: 'utf8',
    timeout: 15000,
  });
  const [init, decoded] = output
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  check(
    init.result?.plugin.id === id && init.result.plugin.version === version,
    '包内后端初始化失败',
  );
  check(decoded?.result?.value?.id === '42', '包内后端 Redis 解码失败');
}
