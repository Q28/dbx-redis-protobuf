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
  if (verifyPackage) verifyArtifact(head);
}
console.log('Release checks passed:', id, tag);

function verifyArtifact(head) {
  // 3. 核对实际包内的可执行文件，避免上传旧包或未提交版本的构建结果。
  const target = 'windows-x64';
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
  // Windows 发布任务在 Git Bash 下执行，PATH 中的 GNU tar 无法读取 ZIP 格式的 .dbxp。
  const tar =
    process.platform === 'win32'
      ? path.join(process.env.SystemRoot, 'System32', 'tar.exe')
      : 'bsdtar';
  const extract = (file) =>
    execFileSync(tar, ['-xOf', path.basename(archive), file], {
      cwd: path.dirname(archive),
      maxBuffer: 32 * 1024 * 1024,
    });
  const packed = JSON.parse(extract('manifest.json').toString('utf8'));
  const executable = manifest.entrypoints.backend.executable;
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
  const binary = path.join(dir, 'backend.exe');
  try {
    fs.writeFileSync(binary, extract(executable));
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
        settings.GOOS === 'windows' &&
        settings.GOARCH === 'amd64',
      '包内后端的构建提交、工作区状态或平台不匹配',
    );
  } finally {
    fs.rmSync(binary, { force: true });
    fs.rmdirSync(dir);
  }
}
