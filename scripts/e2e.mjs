// 郑飞通 · 个人飞手精简版 全链路 E2E（Edge + Playwright Core）
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require('D:/dsh/airgrid/node_modules/playwright-core');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.join(root, 'shots');
fs.mkdirSync(shots, { recursive: true });
const url = pathToFileURL(path.join(root, 'dist/index.html')).href;
const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: edge, headless: true, args: ['--no-sandbox', '--disable-gpu', '--font-render-hinting=medium'] });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => { errors.push('PAGEERROR: ' + e.message); });
page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });
const sleep = (ms) => page.waitForTimeout(ms);
async function shot(name, fullPage = false) { await page.screenshot({ path: path.join(shots, name), fullPage }); console.log('shot', name); }
async function click(action, extra = '') { const sel = `[data-action="${action}"]${extra}`; await page.locator(sel).first().click(); }
async function text(sel) { return (await page.locator(sel).first().innerText()).trim(); }

try {
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('.personal-view');
  assert.ok((await page.title()).includes('郑飞通'));
  // 精简为个人版：不应再有企业端切换入口/企业模块文案
  assert.equal(await page.locator('[data-action="switch-mode"]').count(), 0, 'enterprise switch should be removed');
  assert.ok((await page.locator('.topbar').innerText()).includes('个人飞手版'));
  assert.ok((await text('.hero-stats')).includes('10h → 1h'));
  // 让首屏截图不等旧通知
  await sleep(300);
  await shot('01-personal-initial.png');

  // 1. 默认全天计划 → 预检
  await click('run-precheck');
  await sleep(850);
  await page.waitForSelector('.gauge-score');
  assert.equal(parseInt(await text('.gauge-score'), 10), 29);
  assert.equal(await page.locator('.issue-card').count(), 7);
  const bodyText = await page.locator('body').innerText();
  assert.ok(!bodyText.includes('企业指挥端') && !bodyText.includes('一键智能排期'), 'enterprise UI copy should not appear');
  assert.ok(!bodyText.includes('同步到企业'), 'enterprise ledger copy should not appear');
  await shot('02-personal-diagnosis.png');
  // 滚动右侧面板查看优化建议
  await page.locator('#personal-tab-body').evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await sleep(200);
  await shot('03-personal-suggestions.png');
  console.log('个人预检：', 29, '分 / 7 项问题（4 阻断 + 3 预警）');

  // 2. 采纳 AI 优化
  await click('adopt-personal');
  await sleep(600);
  await page.waitForSelector('.success-banner');
  assert.equal(parseInt(await text('.gauge-score'), 10), 98);
  const plan = await page.evaluate(() => ({ start: window.__ZFT__.state.personal.plan.startMin, end: window.__ZFT__.state.personal.plan.endMin, alt: window.__ZFT__.state.personal.plan.altMaxM, rid: window.__ZFT__.state.personal.plan.ridEnabled }));
  assert.deepEqual(plan, { start: 675, end: 735, alt: 100, rid: true });
  await sleep(5300); // 等 toast 消失再截图（仅影响截图整洁）
  await shot('04-personal-adopted.png');
  console.log('采纳 AI 后：', 98, '分', plan);

  // 3. 材料预审 + 生成弹窗 + 下载
  await click('personal-tab', '[data-tab="material"]');
  await sleep(280);
  assert.ok((await page.locator('#personal-tab-body').innerText()).includes('10/10 项通过'));
  await shot('05-personal-material.png');
  await click('generate-material');
  await sleep(400);
  await page.waitForSelector('.modal');
  const mat = await text('.material-pre');
  assert.ok(mat.includes('辅助报备单') && mat.includes('RID') && mat.includes('11:15–12:15'));
  await shot('06-personal-material-modal.png');
  await page.locator('.modal [data-action="close-modal"]').last().click();
  await sleep(250);

  // 4. 个人版只保留 3 个页签：诊断 / 材料预审 / 进度 · 记录；RID 独立界面已删除
  assert.equal(await page.locator('.tabs .tab').count(), 3, 'should have exactly 3 personal tabs');
  assert.equal(await page.locator('[data-tab="rid"]').count(), 0, 'RID tab should be removed');
  assert.ok(!(await page.locator('.tabs').innerText()).includes('RID'), 'RID tab label should not appear');

  // 5. 演示提交 → 模拟审核通过 → 确认起飞 → 进度页实时遥测 → 自动归档
  await click('personal-tab', '[data-tab="progress"]');
  await sleep(250);
  await click('submission-next'); await sleep(230);
  await click('submission-next'); await sleep(230);
  await click('submission-next'); await sleep(280);
  assert.ok((await page.locator('#personal-tab-body').innerText()).includes('演示结果：审核通过'));
  await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, 0); const b = document.getElementById('personal-tab-body'); if (b) b.scrollTop = 0; });
  await sleep(200);
  await shot('08-personal-progress.png');
  await click('start-flight');
  await sleep(750);
  assert.ok((await page.locator('.flight-live').count()) > 0, 'flight live panel missing');
  assert.ok((await page.locator('#personal-tab-body').innerText()).includes('实时遥测'));
  assert.equal(await page.locator('[data-tab="rid"]').count(), 0, 'RID tab should stay removed during flight');
  await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, 0); const b = document.getElementById('personal-tab-body'); if (b) b.scrollTop = 0; });
  await sleep(250);
  await shot('09-personal-flight.png');
  await sleep(4700);
  await page.waitForSelector('.record-item');
  const recs = await page.evaluate(() => window.__ZFT__.state.records);
  assert.ok(recs.length >= 1 && recs[0].ridStatus.includes('全程在线'), 'record not saved');
  assert.ok(!(await page.locator('#personal-tab-body').innerText()).includes('企业'), 'personal records should not mention enterprise');
  await sleep(5300);
  await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, 0); const b = document.getElementById('personal-tab-body'); if (b) b.scrollTop = 0; });
  await sleep(200);
  await shot('10-personal-record.png');
  console.log('个人闭环记录：', recs[0].id, recs[0].ridStatus);

  // 6. 一句话 NLU：下午 1 小时（14:00–15:00，仍会命中 14:00 起的临时管制/人群 → AI 改成合规窗口）
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('.personal-view');
  await page.locator('#pf-nlu').fill('周六下午想在如意湖航拍1小时，用Mini 4 Pro，开启RID');
  await click('nlu-send');
  await sleep(400);
  const nlu = await page.evaluate(() => ({ name: window.__ZFT__.state.personal.plan.locationName, s: window.__ZFT__.state.personal.plan.startMin, e: window.__ZFT__.state.personal.plan.endMin, rid: window.__ZFT__.state.personal.plan.ridEnabled }));
  assert.equal(nlu.name, '郑东新区·如意湖文化广场');
  assert.equal(nlu.s, 840); assert.equal(nlu.e, 900); assert.equal(nlu.rid, true);
  await click('run-precheck'); await sleep(850);
  assert.ok((await page.locator('#personal-tab-body').innerText()).includes('与临时管制'));
  await shot('11-personal-nlu-diagnosis.png');
  await click('adopt-personal'); await sleep(600);
  assert.equal(parseInt(await text('.gauge-score'), 10), 98);
  assert.equal(await page.locator('.issue-card').count(), 0);

  // 7. 旧款机型反例：不支持 RID + 未实名 + 保险过期
  await page.locator('[data-action="fill-quick"]').first().click();
  await sleep(350);
  await page.locator('#pf-nlu').fill('周六上午在龙子湖拍校园，用旧款飞机，高度100米');
  await click('nlu-send'); await sleep(350);
  await click('run-precheck'); await sleep(850);
  const legacyText = await page.locator('#personal-tab-body').innerText();
  assert.ok(legacyText.includes('不支持 RID'), 'legacy RID unsupported issue missing');
  await sleep(5300);
  await shot('12-personal-legacy-warning.png');
  console.log('NLU / 旧机型反例通过');

  // 8. 地图缩放 / 拖拽 / 光标精确坐标 / 放大后精确选点
  await page.locator('[data-action="fill-quick"]').first().click(); await sleep(400);
  let svgBox = await page.locator('#personal-map-svg').boundingBox();
  // 8.1 悬停显示经纬度十字准星
  await page.mouse.move(svgBox.x + svgBox.width * 0.56, svgBox.y + svgBox.height * 0.46);
  await sleep(220);
  const cursorText = await page.locator('#map-cursor-coords').innerText();
  assert.ok(/113\.\d{5},\s*34\.\d{5}/.test(cursorText), 'cursor coordinates not shown: ' + cursorText);
  assert.equal(await page.locator('#personal-map-crosshair').evaluate((el) => getComputedStyle(el).display !== 'none'), true);
  // 8.2 按钮放大两次 → 169%
  await click('map-zoom-in'); await sleep(200); await click('map-zoom-in'); await sleep(220);
  assert.equal(await text('#map-zoom-level'), '169%');
  // 8.3 滚轮放大（锚定光标位置）
  await page.mouse.move(svgBox.x + svgBox.width * 0.5, svgBox.y + svgBox.height * 0.5);
  await page.mouse.wheel(0, -120); await sleep(300);
  const zoomAfterWheel = await page.evaluate(() => window.__ZFT__.state.personal.mapView.k);
  assert.ok(zoomAfterWheel > 1.69, 'wheel zoom did not increase: ' + zoomAfterWheel);
  // 8.4 拖拽平移（不应该误选点）
  const viewBeforeDrag = await page.evaluate(() => ({ ...window.__ZFT__.state.personal.mapView }));
  await page.mouse.move(svgBox.x + svgBox.width * 0.55, svgBox.y + svgBox.height * 0.5);
  await page.mouse.down(); await page.mouse.move(svgBox.x + svgBox.width * 0.45, svgBox.y + svgBox.height * 0.55, { steps: 8 }); await page.mouse.up();
  await sleep(280);
  const viewAfterDrag = await page.evaluate(() => ({ ...window.__ZFT__.state.personal.mapView }));
  assert.ok(Math.abs(viewAfterDrag.tx - viewBeforeDrag.tx) > 5 || Math.abs(viewAfterDrag.ty - viewBeforeDrag.ty) > 5, 'drag pan did not move view');
  assert.equal(await page.evaluate(() => window.__ZFT__.state.personal.plan.presetId), 'ruyi', 'drag should not select a point');
  // 8.5 重置全图 → 100%，定位当前计划点 → 260%
  await click('map-zoom-reset'); await sleep(200);
  assert.equal(await text('#map-zoom-level'), '100%');
  await click('map-zoom-locate'); await sleep(250);
  assert.equal(await text('#map-zoom-level'), '260%');
  const centered = await page.evaluate(() => { const s = window.__ZFT__.state.personal; const v = s.mapView; const b = window.ZFT.DATA.map.bbox; const x = 20 + ((s.plan.center[0] - b.minLon) / (b.maxLon - b.minLon)) * 860; const y = 20 + ((b.maxLat - s.plan.center[1]) / (b.maxLat - b.minLat)) * 680; return { sx: v.tx + x * v.k, sy: v.ty + y * v.k }; });
  assert.ok(Math.abs(centered.sx - 450) < 2 && Math.abs(centered.sy - 360) < 2, 'plan point not centered after locate: ' + JSON.stringify(centered));
  await sleep(300); await shot('13-personal-map-zoom-260.png');
  // 8.6 放大后精确选点：中心偏右下的位置 → 新经纬度与原点位不同，且保留 6 位小数
  svgBox = await page.locator('#personal-map-svg').boundingBox();
  const oldCenter = await page.evaluate(() => [...window.__ZFT__.state.personal.plan.center]);
  await page.mouse.click(svgBox.x + svgBox.width * 0.565, svgBox.y + svgBox.height * 0.54);
  await sleep(450);
  const custom = await page.evaluate(() => ({ preset: window.__ZFT__.state.personal.plan.presetId, name: window.__ZFT__.state.personal.plan.locationName, center: [...window.__ZFT__.state.personal.plan.center], k: window.__ZFT__.state.personal.mapView.k }));
  assert.equal(custom.preset, 'custom');
  assert.ok(custom.name.includes('自定义点位'));
  assert.notDeepEqual(custom.center, oldCenter, 'precise click should move the point');
  assert.ok(custom.center[0] > oldCenter[0] && custom.center[1] < oldCenter[1], 'precise click should be south-east of plan');
  assert.equal(custom.k, 2.6, 'zoom should be preserved after selecting point');
  const coordText = await page.locator('.map-coords').innerText();
  assert.ok(coordText.includes(custom.center[0].toFixed(5)) && coordText.includes(custom.center[1].toFixed(5)));
  await sleep(300); await shot('14-personal-map-precise.png');
  console.log('地图交互：光标坐标', cursorText, '；按钮 169% → 滚轮', Math.round(zoomAfterWheel * 100) + '%', '；拖拽平移 OK；定位 260%；精确选点', custom.center);

  // 8.7 作业点位搜索：搜索“郑州东站”并选择结果
  await page.locator('[data-action="fill-quick"]').first().click(); await sleep(350);
  await page.locator('#pf-loc-search').fill('郑州东站');
  await click('loc-search'); await sleep(350);
  assert.ok((await page.locator('.loc-result').count()) >= 1, 'location search returned no results');
  await page.locator('.loc-result').first().click(); await sleep(450);
  const searched = await page.evaluate(() => ({ name: window.__ZFT__.state.personal.plan.locationName, center: [...window.__ZFT__.state.personal.plan.center], preset: window.__ZFT__.state.personal.plan.presetId }));
  assert.ok(searched.name.includes('郑州东站'), 'search result name missing: ' + searched.name);
  assert.ok(Math.abs(searched.center[0] - 113.773) < 0.02 && Math.abs(searched.center[1] - 34.758) < 0.02, 'search result coords wrong');
  assert.equal(searched.preset, 'custom');
  // 8.8 自定义坐标输入
  await click('loc-toggle-custom'); await sleep(250);
  await page.locator('#pf-custom-lon').fill('113.740000'); await page.locator('#pf-custom-lat').fill('34.786000');
  await click('loc-apply-custom'); await sleep(450);
  const coordApplied = await page.evaluate(() => ({ name: window.__ZFT__.state.personal.plan.locationName, center: [...window.__ZFT__.state.personal.plan.center] }));
  assert.deepEqual(coordApplied.center, [113.74, 34.786], 'custom coordinate not applied');
  assert.ok(coordApplied.name.includes('精确坐标'), 'custom point name missing');
  // 8.9 搜索框直接输入坐标、越界提示
  await page.locator('#pf-loc-search').fill('113.735500, 34.789200'); await click('loc-search'); await sleep(350);
  assert.deepEqual(await page.evaluate(() => [...window.__ZFT__.state.personal.plan.center]), [113.7355, 34.7892]);
  await page.locator('#pf-loc-search').fill('200, 99'); await click('loc-search'); await sleep(300);
  assert.ok((await page.locator('.loc-msg').innerText()).includes('超出'));
  await page.locator('[data-action="fill-quick"]').first().click(); await sleep(300);
  console.log('作业点位：搜索“郑州东站” OK；自定义坐标 OK；直接输入坐标 & 越界提示 OK');

  // 9. AI 设置弹窗（不配置，保持离线兜底）
  await page.locator('.topbar [data-action="open-settings"]').first().click();
  await sleep(300);
  await page.waitForSelector('.modal');
  assert.ok((await page.locator('.modal').innerText()).includes('混合 AI 设置'));
  await shot('15-ai-settings.png');
  await page.locator('.modal [data-action="close-modal"]').first().click();
  await sleep(220);

  assert.deepEqual(errors, [], 'console/page errors: ' + errors.join(' | '));
  console.log('\nE2E (personal-only) OK — 0 console/page errors.');
} catch (err) {
  console.error('E2E FAILED:', err.message);
  try { await page.screenshot({ path: path.join(shots, 'e2e-failure.png'), fullPage: true }); } catch (e) {}
  console.error('errors:', errors);
  process.exitCode = 1;
} finally {
  await browser.close();
}
