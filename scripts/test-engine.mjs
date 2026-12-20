import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const DATA = require('../web/js/data.js');
require('../web/js/engine.js');
const E = globalThis.ZFT.engine;

const results = [];
function test(name, fn) {
  try { fn(); results.push({ name, ok: true }); console.log('PASS', name); }
  catch (err) { results.push({ name, ok: false, error: err.message }); console.error('FAIL', name, '\n ', err.message); }
}

console.log('数据规模：', {
  zones: DATA.zones.length, tfrs: DATA.tfrs.length, fleet: DATA.enterpriseFleet.length,
  pilots: DATA.pilots.length, tasks: DATA.enterpriseTasks.length,
});

test('基础时间与距离工具', () => {
  assert.equal(E.timeToMin('09:30'), 570);
  assert.equal(E.minToTime(1140), '19:00');
  assert.equal(E.fmtDuration(600), '10 小时');
  assert.equal(E.daysBetween('2026-12-20', '2026-12-22'), 2);
  const d = E.distanceKm([113.736, 34.790], [113.745, 34.803]);
  assert.ok(d > 1.5 && d < 1.8, 'distance ' + d);
});

const baseline = E.cloneTasks(DATA.enterpriseTasks);
const opt = E.optimizeEnterpriseSchedule(baseline);
console.log('企业优化前：', opt.beforeIssues.map(i => `${i.taskId}:${i.code}`));
console.log('企业优化后：', opt.afterIssues.map(i => `${i.taskId}:${i.code}`));
console.log('企业优化动作：\n' + opt.changes.map(c => ` - ${c.title} | ${c.detail}`).join('\n'));

test('企业基线发现 4 类问题', () => {
  const codes = opt.beforeIssues.map(i => i.code);
  assert.ok(codes.includes('task_conflict'), 'missing task conflict');
  assert.ok(codes.includes('rid_offline'), 'missing rid offline');
  assert.ok(codes.includes('pilot_insurance_expiring'), 'missing pilot insurance warning');
  assert.ok(codes.includes('prohibited_zone'), 'missing prohibited zone');
  assert.equal(opt.beforeIssues.filter(i => i.severity === 'blocker').length, 2);
  assert.equal(opt.beforeIssues.filter(i => i.severity === 'warning').length, 2);
  assert.equal(opt.beforeIssues.length, 4);
});

test('企业一键智能排期后冲突清零', () => {
  assert.equal(opt.afterIssues.length, 0, 'remaining: ' + JSON.stringify(opt.afterIssues.map(i => [i.taskId, i.code, i.title])));
  assert.ok(opt.changes.length >= 4, 'changes: ' + opt.changes.length);
  assert.ok(opt.afterScore >= 90, 'score ' + opt.afterScore);
  // E-02 不再使用 RID 离线的 U04
  const e02 = opt.tasks.find(t => t.id === 'E-02');
  assert.notEqual(e02.aircraftId, 'U04');
  // E-05 不再由保险临期的 P04 执行
  const e05 = opt.tasks.find(t => t.id === 'E-05');
  assert.notEqual(e05.pilotId, 'P04');
  // E-06 已移出东站重点管控区
  const e06 = opt.tasks.find(t => t.id === 'E-06');
  const geo = E.detectSingleIssues(e06, { mode: 'enterprise' }).filter(i => i.category === 'geographic');
  assert.equal(geo.length, 0);
  // 所有任务 RID 与人员检查通过
  for (const t of opt.tasks) {
    const pIss = E.detectSingleIssues(t, { mode: 'enterprise' }).filter(i => ['rid', 'pilot', 'aircraft'].includes(i.category));
    assert.equal(pIss.length, 0, t.id + ' ' + JSON.stringify(pIss.map(i => i.title)));
  }
});

test('企业排期可重复执行且不会自冲突', () => {
  const again = E.optimizeEnterpriseSchedule(opt.tasks);
  assert.equal(again.changes.length, 0, 'expected no further changes: ' + JSON.stringify(again.changes));
  assert.equal(again.afterIssues.length, 0);
});

const personalBase = Object.assign({}, DATA.defaultPersonalPlan, { center: DATA.defaultPersonalPlan.center.slice() });
const pOpt = E.optimizePersonalPlan(personalBase, { tasks: opt.tasks });
console.log('个人优化前：', pOpt.before.score, pOpt.before.verdict.label, pOpt.before.issues.map(i => `${i.severity}:${i.code}`));
console.log('个人优化后：', pOpt.after && pOpt.after.score, pOpt.after && pOpt.after.verdict.label, pOpt.after && E.fmtRange(pOpt.after.plan.startMin, pOpt.after.plan.endMin), pOpt.after && pOpt.after.issues.map(i => i.code));
console.log('个人优化动作：', pOpt.changes);
console.log('个人备选：', pOpt.alternatives.map(a => `${a.range}(${a.score})`));

test('个人默认计划（09:00–19:00 / 150m / RID 关）命中预期阻断项', () => {
  const codes = pOpt.before.issues.map(i => i.code);
  for (const need of ['time_window', 'temporary_control', 'task_conflict', 'dense_zone', 'weather', 'altitude_exceeded', 'rid_disabled']) {
    assert.ok(codes.includes(need), `missing ${need}; got ${codes.join(',')}`);
  }
  assert.ok(pOpt.before.score < 45, `score too high: ${pOpt.before.score}`);
  assert.equal(pOpt.before.verdict.tone, 'red');
});

test('个人 AI 优化后无阻断且分数大幅提升', () => {
  assert.ok(pOpt.after, 'no optimized plan');
  assert.equal(pOpt.after.issues.filter(i => i.severity === 'blocker').length, 0, 'blockers remain: ' + JSON.stringify(pOpt.after.issues.map(i => i.title)));
  assert.equal(pOpt.after.issues.length, 0, 'issues remain: ' + JSON.stringify(pOpt.after.issues.map(i => i.title)));
  assert.ok(pOpt.after.score >= 90, 'score ' + pOpt.after.score);
  assert.ok(pOpt.after.plan.altMaxM <= 120);
  assert.equal(pOpt.after.plan.ridEnabled, true);
  assert.equal(pOpt.after.plan.ridOnline, true);
  assert.ok(pOpt.after.plan.startMin >= 9 * 60 && pOpt.after.plan.endMin <= 18 * 60);
  assert.ok(pOpt.changes.length >= 3, 'changes ' + pOpt.changes.length);
});

test('个人材料预审：优化前 4/10，优化后 10/10', () => {
  const revBefore = E.materialReview(pOpt.before.task, pOpt.before.issues);
  const revAfter = E.materialReview(pOpt.after.task, pOpt.after.issues);
  console.log('预审前通过：', revBefore.passCount + '/' + revBefore.total, '失败项：', revBefore.items.filter(i => !i.pass).map(i => i.label));
  assert.equal(revBefore.passCount, 4);
  assert.equal(revAfter.passCount, 10);
  assert.equal(revAfter.score, 100);
});

test('个人采纳后再检保持稳定', () => {
  const againTask = E.buildPersonalTask(pOpt.after.plan);
  const issues = E.detectConflicts(againTask, { tasks: opt.tasks });
  assert.equal(issues.length, 0);
});

test('RID 自检：默认未通过，优化后通过', () => {
  const beforeChecks = E.personalRidChecks(pOpt.before.task);
  assert.equal(beforeChecks.find(c => c.key === 'enabled').pass, false);
  assert.equal(beforeChecks.find(c => c.key === 'online').pass, false);
  const afterChecks = E.personalRidChecks(pOpt.after.task);
  assert.equal(afterChecks.every(c => c.pass), true);
  const frame = E.simulateRidFrame(pOpt.after.task.aircraft, pOpt.after.task, 3);
  assert.equal(frame.online, true);
  assert.ok(frame.sn.includes('DEMO-RID'));
  assert.ok(frame.altM > 40 && frame.signalPct >= 76);
  const offline = E.simulateRidFrame(DATA.enterpriseFleet.find(a => a.id === 'U04'), null, 0);
  assert.equal(offline.online, false);
});

test('机型能力匹配：旧款无 RID 机型被拦截', () => {
  const plan = Object.assign({}, personalBase, { aircraftId: 'legacy', center: personalBase.center.slice() });
  const task = E.buildPersonalTask(plan);
  const issues = E.detectConflicts(task, { tasks: opt.tasks });
  const codes = issues.map(i => i.code);
  assert.ok(codes.includes('rid_unsupported'));
  assert.ok(codes.includes('aircraft_insurance_expired'));
});

test('个人选择郑州东站点位时命中重点管控区', () => {
  const plan = Object.assign({}, personalBase, { center: [113.785, 34.757], locationName: '郑州东站周边', startMin: 600, endMin: 660, altMaxM: 80, ridEnabled: true, ridOnline: true });
  const task = E.buildPersonalTask(plan);
  const issues = E.detectConflicts(task, { tasks: opt.tasks });
  assert.ok(issues.some(i => i.code === 'prohibited_zone'), issues.map(i => i.code).join(','));
  assert.ok(issues.some(i => i.code === 'airport_outer' || i.code === 'rid') === false);
});

test('应急演练一键快排：找到合规时段与机组', () => {
  const em = E.planEmergencyDrill(opt.tasks);
  console.log('应急排期：', em.found ? `${E.fmtRange(em.task.startMin, em.task.endMin)} / ${em.pilot.name} / ${em.aircraft.name}` : '未找到', em.rationale || '');
  assert.equal(em.found, true, 'tried: ' + JSON.stringify(em.tried));
  assert.ok(em.pilot && em.pilot.quals.includes('应急测绘'));
  assert.ok(em.aircraft && em.aircraft.ridOnline && em.aircraft.ridEnabled);
  assert.equal(em.issues.length, 0);
  // 将应急任务加入后整体仍无冲突
  const all = [...opt.tasks, em.task];
  const remain = E.detectAllConflicts(all, { mode: 'enterprise' });
  assert.equal(remain.length, 0, JSON.stringify(remain.map(i => [i.taskId, i.code])));
  // 应急任务优先占用了可用应急机组
  assert.ok(em.task.priority === 'emergency');
});

test('RID 检查：U04 离线、其余在线', () => {
  const u04 = E.ridChecksForAircraft(DATA.enterpriseFleet.find(a => a.id === 'U04'));
  assert.equal(u04.find(c => c.key === 'online').pass, false);
  const u01 = E.ridChecksForAircraft(DATA.enterpriseFleet.find(a => a.id === 'U01'));
  assert.equal(u01.every(c => c.pass), true);
});

const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} tests passed.`);
if (failed.length) process.exit(1);
