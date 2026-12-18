import fs from 'node:fs';
const manifest = JSON.parse(fs.readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
if (manifest.id.startsWith('dev.local.') || manifest.publisher === 'local-development')
  throw new Error('正式发布前填写实际拥有的稳定插件 ID 和 publisher，并同步 backend/main.go。');
if (!manifest.source?.startsWith('https://') || !manifest.homepage?.startsWith('https://'))
  throw new Error('正式发布需要填写 source 和 homepage。');
if (!fs.existsSync(new URL('../LICENSE', import.meta.url)))
  throw new Error('正式发布前由作者确定开源许可证并添加 LICENSE。');
const backend = fs.readFileSync(new URL('../backend/main.go', import.meta.url), 'utf8');
if (!backend.includes('"' + manifest.id + '"') || !backend.includes('"' + manifest.version + '"'))
  throw new Error('Manifest 与后端身份或版本不一致。');
console.log('Release identity checks passed.');
