import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

let html = read('web/index.html');
let css = read('web/css/style.css') + '\n\n' + read('web/css/premium.css');
css = css.replace(/url\(["']?\.\.\/assets\/fonts\/([^"')]+)["']?\)/g, (match, file) => {
  const fontPath = path.join(root, 'web/assets/fonts', file);
  if (!fs.existsSync(fontPath)) throw new Error(`Font file missing: ${file}`);
  return `url("data:font/woff2;base64,${fs.readFileSync(fontPath).toString('base64')}")`;
});
const styleLinks = '  <link rel="stylesheet" href="css/style.css" />\n  <link rel="stylesheet" href="css/premium.css" />';
if (!html.includes(styleLinks)) throw new Error('Stylesheet link block not found');
html = html.replace(styleLinks, `<style>\n${css}\n</style>`);
for (const file of ['web/js/data.js', 'web/js/engine.js', 'web/js/ai.js', 'web/js/app.js']) {
  const name = path.basename(file);
  const code = read(file).replace(/<\/script/gi, '<\\/script');
  const re = new RegExp(`<script src="js/${name.replace('.', '\\.')}"></script>`);
  if (!re.test(html)) throw new Error(`未找到脚本占位：${name}`);
  html = html.replace(re, () => `<script>\n/* ===== ${name} ===== */\n${code}\n</script>`);
}
const banner = `<!-- 郑飞通 · 单文件离线构建 ${new Date().toISOString()} · 纯静态无外部依赖，可直接双击打开或部署到 GitHub Pages -->\n`;
html = html.replace('<!doctype html>', '<!doctype html>\n' + banner);
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/index.html'), html, 'utf8');
fs.writeFileSync(path.join(root, 'index.html'), html, 'utf8');
const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
console.log(`built dist/index.html + index.html (${kb} KB single-file, zero external assets)`);
