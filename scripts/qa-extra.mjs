// 额外质量检查：多分辨率/横向溢出、XSS 转义、断网 file:// 可运行、在线 AI 失败自动回退
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const { chromium } = require('D:/dsh/airgrid/node_modules/playwright-core');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.join(root, 'shots');
const url = pathToFileURL(path.join(root, 'dist/index.html')).href;
const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: edge, headless: true, args: ['--no-sandbox', '--disable-gpu'] });
const results = [];
async function overflowInfo(page) {
  return page.evaluate(() => ({ innerWidth: window.innerWidth, docScroll: document.documentElement.scrollWidth, bodyScroll: document.body.scrollWidth }));
}

// 1) 多分辨率截图与横向溢出检查
for (const [w, h, name] of [[1920, 1080, '1920'], [1366, 768, '1366'], [390, 844, 'mobile']]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  await p.goto(url); await p.waitForSelector('.personal-view'); await p.waitForTimeout(300);
  let info = await overflowInfo(p);
  await p.screenshot({ path: path.join(shots, `resp-${name}-personal.png`) });
  console.log(`[${name}] personal overflow:`, info);
  assert.ok(info.docScroll <= info.innerWidth + 2, `${name} personal horizontal overflow: ${JSON.stringify(info)}`);
  results.push(`responsive-${name}: OK`);
  await ctx.close();
}

// 2) XSS 转义 + 断网离线运行 + 0 外部请求
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  const external = [];
  p.on('request', (r) => { if (/^https?:/i.test(r.url())) external.push(r.url()); });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(url); await p.waitForSelector('.personal-view');
  await ctx.setOffline(true);
  await p.reload({ waitUntil: 'load' }); await p.waitForSelector('.personal-view');
  // 重载后 localStorage 清空不影响 file://；开始断网下的完整核心动线
  const payload = `<img src=x onerror="window.__xss=1"> 测试标题`;
  await p.locator('#pf-purpose').fill(payload);
  await p.locator('[data-action="run-precheck"]').first().click();
  await p.waitForTimeout(800);
  assert.equal(await p.evaluate(() => window.__xss), undefined, 'XSS executed!');
  assert.equal(await p.locator('.plan-panel img').count(), 0, 'unescaped img injected');
  assert.equal(await p.locator('.gauge-score').innerText(), '29');
  await p.locator('[data-action="adopt-personal"]').click(); await p.waitForTimeout(500);
  assert.equal(await p.locator('.gauge-score').innerText(), '98');
  assert.ok((await p.locator('.ai-summary-text').first().innerText()).includes('已采纳 AI 优化'));
  // 打开材料弹窗，确认用户输入作为文本被转义
  await p.locator('.tabs [data-action="personal-tab"][data-tab="material"]').click(); await p.waitForTimeout(250);
  await p.locator('[data-action="generate-material"]').first().click(); await p.waitForTimeout(300);
  const mt = await p.locator('.material-pre').innerText();
  assert.ok(mt.includes('<img src=x onerror="window.__xss=1">'), 'payload should be shown as literal text');
  assert.equal(await p.locator('.modal img').count(), 0, 'modal injected img');
  await p.locator('.modal [data-action="close-modal"]').last().click();
  // 仅允许可选外部数据：高德底图瓦片 + Open-Meteo 实时天气；其它外链必须为 0；离线时两者自动回退到内置演示数据
  const nonTileExternal = external.filter((u) => !/^https:\/\/webrd0[1-4]\.is\.autonavi\.com\/appmaptile\?/.test(u) && !/^https:\/\/api\.open-meteo\.com\/v1\/forecast\?/.test(u));
  assert.deepEqual(nonTileExternal, [], 'unexpected non-tile external requests: ' + nonTileExternal.join(','));
  assert.deepEqual(errors, [], 'page errors: ' + errors.join(' | '));
  await p.screenshot({ path: path.join(shots, 'qa-offline-xss.png') });
  console.log('offline + XSS escaping + non-data external requests 0: OK (allowed tile/weather requests:', external.length + ')');
  results.push('offline/xss/fallback: OK');
  await ctx.close();
}

// 3) 在线 AI 配置校验 + 请求失败自动回退本地
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  let calls = 0;
  await p.route('**/chat/completions', (route) => { calls++; return route.abort('failed'); });
  await p.goto(url); await p.waitForSelector('.personal-view');
  // 打开设置，启用但不填 Key → 应阻止保存并提示
  await p.locator('.topbar [data-action="open-settings"]').first().click(); await p.waitForSelector('.modal');
  await p.locator('.modal .switch').click();
  await p.locator('.modal [data-action="save-ai"]').click(); await p.waitForTimeout(250);
  assert.equal(await p.locator('.modal').count(), 1, 'modal should stay open on validation failure');
  assert.ok((await p.locator('#ai-test-result').innerText()).includes('需要同时填写'));
  assert.ok((await p.locator('.engine-pill').first().innerText()).includes('本地离线引擎'));
  // 填假 Key/端点和模型，保存后配置为在线优先
  await p.locator('#ai-base').fill('https://ai.invalid/v1');
  await p.locator('#ai-model').fill('demo-model');
  await p.locator('#ai-key').fill('sk-test-session-only');
  await p.locator('.modal [data-action="save-ai"]').click(); await p.waitForTimeout(350);
  assert.equal(await p.locator('.modal').count(), 0, 'settings modal should close after save');
  assert.ok((await p.locator('.engine-pill').first().innerText()).includes('在线大模型'));
  // 触发预检：在线请求会被 abort，本地结果必须仍然正常出现且摘要保持本地兜底
  await p.locator('[data-action="run-precheck"]').first().click(); await p.waitForTimeout(1100);
  assert.equal(await p.locator('.gauge-score').innerText(), '29');
  assert.equal(await p.locator('.issue-card').count(), 7);
  assert.ok(calls >= 1, 'online enhance should have been attempted');
  const summaryText = await p.locator('.ai-summary-text').first().innerText();
  assert.ok(summaryText.includes('共识别 7 项问题'), 'fallback summary missing: ' + summaryText);
  // 等待可能的重试回执（无），确认无页面错误且仍可采纳
  await p.locator('[data-action="adopt-personal"]').click(); await p.waitForTimeout(450);
  assert.equal(await p.locator('.gauge-score').innerText(), '98');
  console.log('AI settings validation + online failure fallback: OK (online calls attempted:', calls + ')');
  results.push('ai-fallback: OK');
  await ctx.close();
}

await browser.close();
console.log('\nEXTRA QA PASSED:\n' + results.map((x) => ' - ' + x).join('\n'));
