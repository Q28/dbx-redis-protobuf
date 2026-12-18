import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { basename, dirname, join, resolve, delimiter } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const local = resolve(root, '.tools/go/bin');
function goTool(name) {
  const binary = resolve(local, process.platform === 'win32' ? name + '.exe' : name);
  return existsSync(binary) ? binary : name;
}
const go = goTool('go');
const env = {
  ...process.env,
  PATH: local + delimiter + process.env.PATH,
  GOPATH: resolve(root, '.tools/gopath'),
  GOCACHE: resolve(root, '.tools/gocache'),
  GOMODCACHE: resolve(root, '.tools/gomodcache'),
};
function run(command, args, cwd = root, stdio = 'inherit') {
  const result = spawnSync(command, args, { cwd, env, stdio, encoding: 'utf8' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
  return result.stdout;
}

function format(check) {
  // 1. 只处理项目后端，跳过依赖本机数据的私有测试。
  const files = readdirSync(resolve(root, 'backend'), { recursive: true })
    .filter((file) => file.endsWith('.go') && !/^local_.*_test\.go$/.test(basename(file)))
    .map((file) => join('backend', file));
  // 2. gofmt -l 发现格式差异时仍返回 0，需根据文件列表判断检查结果。
  const changed = run(goTool('gofmt'), ['-l', ...(check ? [] : ['-w']), ...files], root, [
    'ignore',
    'pipe',
    'inherit',
  ]);
  if (changed) {
    console.log(changed.trimEnd());
    if (check) {
      console.error('Go 文件格式不一致，请运行 npm run format。');
      process.exitCode = 1;
    }
  }
  run(process.execPath, [
    resolve(root, 'node_modules/prettier/bin/prettier.cjs'),
    check ? '--check' : '--write',
    'ui/**/*.{js,html,css}',
    'tests/**/*.cjs',
    'scripts/**/*.mjs',
  ]);
}

const task = process.argv[2];
if (task === 'dev') env.DBX_PLUGIN_DATA_DIR ??= resolve(root, '.tools/dev-data');
if (task === 'format' || task === 'format:check') format(task === 'format:check');
else if (task === 'test') {
  run(go, ['test', './...'], resolve(root, 'backend'));
  run(go, ['vet', './...'], resolve(root, 'backend'));
  run(process.execPath, ['--test', 'tests/input.test.cjs']);
} else if (task === 'build') {
  mkdirSync(resolve(root, 'bin'), { recursive: true });
  run(
    go,
    [
      'build',
      '-trimpath',
      '-o',
      resolve(root, 'bin', process.platform === 'win32' ? 'backend.exe' : 'backend'),
      '.',
    ],
    resolve(root, 'backend'),
  );
} else if (task === 'dev' || task === 'package') {
  const cli = resolve(root, 'node_modules/@dbx-app/plugin-cli/bin/dbx-plugin.js');
  if (!existsSync(cli)) throw new Error('Run npm ci first');
  run(process.execPath, [
    cli,
    ...(task === 'dev' ? ['dev', '--path', '.', '--port', '5190'] : ['package', '.']),
  ]);
} else throw new Error('Use format, format:check, test, build, dev or package');
