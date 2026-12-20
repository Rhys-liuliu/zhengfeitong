/*
 * 郑飞通 · 混合 AI 层
 * 在线大模型（OpenAI 兼容接口）优先；未配置、超时或异常时无缝降级到本地
 * 「语义解析 + 规则推理 + 模板生成」离线引擎，保证黑客松现场断网也能演示。
 * 说明：所有输出均为辅助建议，不代表官方审批结论。
 */
(function (global) {
  'use strict';
  const ZFT = global.ZFT || (global.ZFT = {});
  const DATA = ZFT.DATA;
  const E = ZFT.engine;
  const STORAGE_KEY = 'zft_ai_config_v1';

  function defaultConfig() {
    return { enabled: false, baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', apiKey: '', timeoutMs: 6500 };
  }
  function getConfig() {
    if (ZFT._aiConfig) return Object.assign({}, ZFT._aiConfig);
    let cfg = defaultConfig();
    try {
      const raw = global.sessionStorage && global.sessionStorage.getItem(STORAGE_KEY);
      if (raw) cfg = Object.assign(cfg, JSON.parse(raw));
    } catch (e) { /* 离线或隐私模式下忽略 */ }
    ZFT._aiConfig = cfg;
    return Object.assign({}, cfg);
  }
  function saveConfig(cfg) {
    ZFT._aiConfig = Object.assign(defaultConfig(), cfg);
    try {
      if (global.sessionStorage) global.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(ZFT._aiConfig));
    } catch (e) { /* ignore */ }
    return getConfig();
  }
  function isOnlineReady(cfg) {
    const c = cfg || getConfig();
    return !!(c.enabled && c.apiKey && c.baseUrl && c.model);
  }
  function endpointOf(baseUrl) {
    const u = String(baseUrl || '').trim().replace(/\/+$/, '');
    if (/\/chat\/completions$/i.test(u)) return u;
    return u + '/chat/completions';
  }

  async function callLLM(cfg, system, user, options) {
    const c = cfg || getConfig();
    if (!isOnlineReady(c)) throw new Error('在线大模型未配置');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), c.timeoutMs || 6500);
    try {
      const resp = await fetch(endpointOf(c.baseUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${c.apiKey}` },
        body: JSON.stringify({
          model: c.model,
          temperature: (options && options.temperature) || 0.25,
          max_tokens: (options && options.maxTokens) || 420,
          messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        }),
        signal: controller.signal,
      });
      if (!resp.ok) throw new Error(`大模型接口返回 ${resp.status}`);
      const data = await resp.json();
      const text = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      if (!text) throw new Error('大模型返回为空');
      return String(text).trim();
    } finally {
      clearTimeout(timeout);
    }
  }

  /* 在线增强：失败自动回退到本地文本；绝不因网络/Key 问题中断演示 */
  async function enhance(kind, fallbackText, payload, opts) {
    const cfg = getConfig();
    if (!isOnlineReady(cfg)) return { text: fallbackText, engine: 'local', reason: '未配置在线模型' };
    const sys = [
      '你是“郑飞通”低空报备辅助系统的 AI 调度参谋，服务对象是无人机飞手与企业运行人员。',
      '请基于给定的演示数据做简洁、专业、可执行的中文分析，不超过 190 个汉字。',
      '必须明确这是“演示/模拟”口径：不得声称已获官方批准、不得编造 UOM 官方接口或法规条款编号、不得保证一定通过审批。',
      '输出纯文本，不用 Markdown 标题，不分点超过 3 条。',
    ].join('');
    const user = `任务类型：${kind}\n结构化数据：${JSON.stringify(payload)}\n本地引擎结论（可优化表达但不得改变事实）：${fallbackText}`;
    try {
      const text = await callLLM(cfg, sys, user, { maxTokens: 360, temperature: 0.2 });
      return { text, engine: 'online', model: cfg.model };
    } catch (err) {
      return { text: fallbackText, engine: 'local', fallback: true, error: String(err.message || err) };
    }
  }

  /* ---------- 本地语义解析：自然语言 → 结构化飞行计划 ---------- */
  const LOCATION_ALIASES = [
    { keys: ['如意湖', '文化广场', '大玉米'], presetId: 'ruyi', name: '郑东新区·如意湖文化广场', center: [113.736, 34.790] },
    { keys: ['龙子湖', '高校园区', '郑航', '航院'], presetId: 'longzi', name: '龙子湖高校园区', center: [113.776, 34.802] },
    { keys: ['东站', '高铁站', '郑州东'], presetId: 'east', name: '郑州东站周边', center: [113.785, 34.757] },
    { keys: ['黄河', '风景区', '南岸'], presetId: 'yellow', name: '黄河风景名胜区南岸', center: [113.670, 34.870] },
  ];
  const AIRCRAFT_ALIASES = [
    { keys: ['旧款', '老款', '不支持rid'], id: 'legacy' },
    { keys: ['avata', '阿凡达'], id: 'avata2' },
    { keys: ['neo'], id: 'neo2' },
    { keys: ['flip'], id: 'flip' },
    { keys: ['fpv'], id: 'fpv' },
    { keys: ['phantom', '精灵'], id: 'phantom4prov2' },
    { keys: ['spark', '晓'], id: 'spark' },
    { keys: ['mini', '迷你', '249'], id: 'mini4pro' },
    { keys: ['mavic', '御3', '御 3', 'pro'], id: 'mavic3pro' },
    { keys: ['air', 'air3s', 'air 3'], id: 'air3s' },
  ];
  function parseHHMMFromText(text, fallback) {
    const m = String(text).match(/(\d{1,2})\s*(?:[:：]|点)\s*(\d{1,2})?/);
    if (!m) return fallback;
    let h = parseInt(m[1], 10);
    const mm = m[2] ? parseInt(m[2], 10) : 0;
    if (h >= 0 && h <= 23 && mm >= 0 && mm < 60) return h * 60 + mm;
    return fallback;
  }

  function localParseIntent(input, basePlan) {
    const text = String(input || '').trim();
    const plan = Object.assign({}, basePlan, { center: (basePlan.center || DATA.defaultPersonalPlan.center).slice() });
    const understood = [];
    const unknown = [];
    if (!text) return { plan, understood: ['未输入新描述，保留当前计划'], unknown: [], summary: '保留当前计划，可直接点击「开始冲突预检」。' };

    let locHit = null;
    for (const loc of LOCATION_ALIASES) {
      if (loc.keys.some((k) => text.toLowerCase().includes(k.toLowerCase()))) { locHit = loc; break; }
    }
    if (locHit) {
      plan.presetId = locHit.presetId;
      plan.locationName = locHit.name;
      plan.center = locHit.center.slice();
      understood.push(`地点：${locHit.name}`);
    }

    // 先按机型全名精确匹配（长名优先，覆盖大疆全系消费机型）；未命中再走泛化关键词
    const lowerText = text.toLowerCase();
    const directAc = DATA.personalAircraft.slice()
      .sort((a, b) => String(b.shortName || '').length - String(a.shortName || '').length)
      .find((ac) => ac.shortName && lowerText.includes(String(ac.shortName).toLowerCase()));
    const acHit = directAc ? { id: directAc.id } : AIRCRAFT_ALIASES.find((a) => a.keys.some((k) => lowerText.includes(k.toLowerCase())));
    if (acHit) {
      plan.aircraftId = acHit.id;
      understood.push(`机型：${(DATA.personalAircraft.find((x) => x.id === acHit.id) || {}).shortName || acHit.id}`);
    }

    // 明确时段（如 13:00–14:00 / 13点到14点）
    const rangeMatch = text.match(/(\d{1,2})(?:\s*[:：]\s*(\d{1,2})?|点(?:\s*(\d{1,2})分)?)\s*(?:到|至|-|—|~|～)\s*(\d{1,2})(?:\s*[:：]\s*(\d{1,2})?|点(?:\s*(\d{1,2})分)?)/);
    const durMatch = text.match(/(\d+(?:\.\d+)?)\s*(个)?\s*(小时|h|H)/) || text.match(/(\d+)\s*(分钟|min)/);
    const halfHour = /半小时|半个小时/.test(text);
    if (rangeMatch) {
      const h1 = parseInt(rangeMatch[1], 10), m1 = parseInt(rangeMatch[2] || rangeMatch[3] || '0', 10);
      const h2 = parseInt(rangeMatch[4], 10), m2 = parseInt(rangeMatch[5] || rangeMatch[6] || '0', 10);
      if (h2 >= h1) { plan.startMin = h1 * 60 + m1; plan.endMin = h2 * 60 + m2; understood.push(`时段：${E.fmtRange(plan.startMin, plan.endMin)}`); }
    } else {
      let start = null, end = null;
      if (/全天|整天|一整天/.test(text)) { start = 540; end = 1140; }
      else if (/清晨|早上|早晨/.test(text)) { start = 450; end = 540; }
      else if (/上午/.test(text)) { start = 540; end = 660; }
      else if (/中午/.test(text)) { start = 690; end = 810; }
      else if (/下午|午后/.test(text)) { start = 840; end = 960; }
      else if (/傍晚|落日|黄昏/.test(text)) { start = 990; end = 1080; }
      if (start !== null) {
        if (durMatch) {
          const unit = durMatch[3] || durMatch[2];
          let mins = 0;
          if (/分钟|min/.test(unit || '')) mins = parseInt(durMatch[1], 10);
          else mins = Math.round(parseFloat(durMatch[1]) * 60);
          if (mins >= 15) end = start + mins;
        } else if (halfHour) end = start + 30;
        plan.startMin = start; plan.endMin = end; understood.push(`时段：${E.fmtRange(start, end)}`);
      } else if (durMatch) {
        const unit = durMatch[3] || durMatch[2];
        let mins = /分钟|min/.test(unit || '') ? parseInt(durMatch[1], 10) : Math.round(parseFloat(durMatch[1]) * 60);
        if (mins >= 15) { plan.endMin = Math.min(plan.startMin + mins, 23 * 60 + 59); understood.push(`时长：${E.fmtDuration(mins)}`); }
      }
    }
    const altM = text.match(/(?:最高|限高|高度|飞)\s*(\d{2,3})\s*(?:米|m|M)/);
    if (altM) { plan.altMaxM = Math.max(30, Math.min(300, parseInt(altM[1], 10))); understood.push(`最大高度：${plan.altMaxM} m`); }

    if (/关闭\s*rid|关掉\s*rid|不开\s*rid/i.test(text)) { plan.ridEnabled = false; plan.ridOnline = false; understood.push('RID：关闭（将触发预检阻断，适合演示反例）'); }
    else if (/rid|远程识别|电子车牌/i.test(text)) { plan.ridEnabled = true; plan.ridOnline = /已开|在线|正常|检测通过/.test(text); understood.push(`RID：${plan.ridEnabled ? (plan.ridOnline ? '已开启并在线' : '已开启，需完成检测') : '未开启'}`); }
    if (/个人娱乐|航拍|拍景|周末|周六|周日/.test(text)) { plan.taskKind = '个人娱乐'; }
    if (/检测|预检|能不能飞|帮我/.test(text) === false && !understood.length) unknown.push('未识别到地点/时段/机型/高度等具体要素');
    if (!understood.length) understood.push('未识别到结构化要素，保留当前计划');
    plan.note = text;
    return {
      plan, understood, unknown,
      summary: understood.length ? `已理解：${understood.join('；')}` : '未识别到明确要素，保留当前计划',
      understoodMap: { location: !!locHit, aircraft: !!acHit, time: rangeMatch || plan.startMin !== basePlan.startMin || plan.endMin !== basePlan.endMin, altitude: !!altM, rid: /rid|远程识别/i.test(text) },
    };
  }

  /* ---------- 本地 AI 总结（规则推理 + 模板生成） ---------- */
  function shortIssueName(i) {
    const map = {
      time_window: '时段跨度过长', temporary_control: '与临时管制重叠', task_conflict: '与既有任务时空冲突',
      resource_conflict: '资源占用冲突', dense_zone: '靠近人群密集区', prohibited_zone: '进入重点管控区',
      airport_core: '进入机场净空核心区', airport_outer: '位于机场净空过渡区', weather: '气象条件超限',
      altitude_exceeded: '最大高度超限', rid_unsupported: '机型不支持 RID', rid_unregistered: '未实名绑定',
      rid_disabled: 'RID 广播未开启', rid_offline: 'RID 广播离线', pilot_insurance_expiring: '飞手保险临期',
      pilot_insurance_expired: '飞手保险过期', pilot_license_expired: '飞手执照过期', pilot_license_expiring: '飞手执照临期',
      pilot_qual_mismatch: '飞手资质不匹配', pilot_unverified: '飞手未实名', aircraft_insurance_expired: '无人机保险过期',
      radius_exceeded: '作业半径超限',
    };
    return map[i.code] || i.title;
  }

  function localPersonalSummary(pOpt, originalPlan) {
    if (!pOpt) return '';
    const before = pOpt.before;
    if (!before.issues.length) {
      return `离线引擎未发现阻断项与预警：${E.fmtRange(before.task.startMin, before.task.endMin)} 在 ${before.task.locationName} 的计划满足当前演示规则。建议直接进入材料预审，并仍以 UOM 官方审核为准。`;
    }
    const blockers = before.issues.filter((i) => i.severity === 'blocker');
    const warnings = before.issues.filter((i) => i.severity === 'warning');
    const shortTitles = before.issues.map(shortIssueName);
    const shownTitles = shortTitles.slice(0, 4).join('、') + (shortTitles.length > 4 ? ' 等' : '');
    let head = `共识别 ${before.issues.length} 项问题（${blockers.length} 项阻断、${warnings.length} 项预警）：${shownTitles}。`;
    if (pOpt.after) {
      const p = pOpt.after.plan;
      const what = [];
      if (p.startMin !== originalPlan.startMin || p.endMin !== originalPlan.endMin) what.push(`改为 ${E.fmtRange(p.startMin, p.endMin)}（${E.fmtDuration(p.endMin - p.startMin)}）`);
      if (p.altMaxM !== originalPlan.altMaxM) what.push(`限高降到 ${p.altMaxM} m`);
      if (p.ridEnabled && !originalPlan.ridEnabled) what.push('开启 RID 并重新检测');
      return `${head}建议：${what.join('、')}。采纳后评分 ${pOpt.before.score} → ${pOpt.after.score}，冲突与预警清零，可生成辅助报备材料。`;
    }
    return `${head}当前点位在演示日内难以完全消解，请更换点位或日期后重新预检。`;
  }

  function localEnterpriseSummary(result) {
    if (!result) return '';
    if (!result.beforeIssues.length) return '当前企业计划未发现时空冲突、RID 离线或资质预警，可直接进入批量报备预审。';
    const titles = result.beforeIssues.map((i) => shortIssueName(i)).join('、');
    const actions = result.changes.map((c) => c.title.replace(/^E-\d+\s*/, '')).join('、');
    if (!result.changes.length) return `AI 调度参谋识别 ${result.beforeIssues.length} 项风险：${titles}。建议执行「AI 一键智能排期」，按时段让行、换机与换人自动消解。`;
    const tail = result.afterIssues.length === 0
      ? `自动调整后 0 项残留，预审评分 ${result.beforeScore} → ${result.afterScore}，可进入批量报备。`
      : `仍有 ${result.afterIssues.length} 项需人工确认：${result.afterIssues.map((i) => i.title).join('；')}。`;
    return `识别到 ${titles}，已自动完成 ${result.changes.length} 项调整：${actions}。${tail}`;
  }

  function localEmergencySummary(em) {
    if (!em || !em.found) return '当前资源条件下未找到满足全部演示约束的应急时段，建议人工协调备用机组或申请临时空域。';
    const p = em.task;
    return `应急快排完成：优先匹配「${em.aircraft.name}」（RID 在线 ${em.aircraft.ridSignal}%、电量 ${em.aircraft.batteryPct}%）与「${em.pilot.name}」（${em.pilot.licenseType}，保险有效），锁定 ${E.fmtRange(p.startMin, p.endMin)} 窗口；已避开临时管制、午后大风与资源占用冲突。`;
  }

  /* 离线 Copilot 问答：从演示状态里给出可解释回答 */
  function localCopilotAnswer(question, ctx) {
    const q = String(question || '').toLowerCase();
    if (!q.trim()) return '可以问我：为什么被退回、为什么建议这个时段、RID 哪里不合格，或者怎么把长时段改成短窗口。';
    if (/rid|电子车牌|远程识别/.test(q)) {
      return 'RID 相当于无人机的“电子车牌”。郑飞通会在起飞前做四步自检：机型支持、实名登记并绑定、广播开关开启、实时检测在线；任何一项不通过都会阻断预检。企业端还会持续监测在线率、信号丢失和位置偏离（原型为模拟遥测）。';
    }
    if (/为什么|退回|拒|冲突/.test(q)) {
      return '从你提供的真实记录看，两条个人娱乐申请被退回：一条审批意见是“空域冲突”，另一条提示“个人飞行请在适飞空域…”。常见叠加原因是申请时段过长（10–13.5 小时）、与临时管制/他人任务重叠、高度或 RID 不合规。先在郑飞通做冲突预检，再按建议缩短时段、降低高度并开启 RID。';
    }
    if (/时段|建议|改|什么时候|几点/.test(q)) {
      if (ctx && ctx.personalOpt && ctx.personalOpt.after) {
        const p = ctx.personalOpt.after.plan;
        return `AI 建议选择 ${E.fmtRange(p.startMin, p.endMin)}：它避开了如意湖 14:00–16:00 临时管制、14:00 后人群密集与 17:00 后 6 级阵风，同时和既有企业测绘任务留出至少 15 分钟缓冲，最大高度降到 ${p.altMaxM} m 后也符合机型限高。`;
      }
      return '当前还没有生成个人优化方案，请先点击「开始冲突预检」让引擎计算。';
    }
    if (/企业|调度|排期|多任务/.test(q)) {
      return '当前是个人飞手精简版，聚焦个人娱乐飞行的冲突预检、材料预审、RID 自检和飞后记录；企业多任务调度不在本版本范围内。';
    }
    if (/应急|水灾|救援|广西/.test(q)) {
      return '当前个人精简版聚焦个人娱乐飞行报备，不包含企业应急演练模块；真实应急飞行请服从主管部门统一指挥与现行规定。';
    }
    if (/审批|多久|通过|能不能保证|官方/.test(q)) {
      return '郑飞通不替代官方审批，也不声称接入 UOM。它做的是提交前的冲突预检、材料预审和辅助材料生成，帮助减少因材料/时段/空域冲突造成的退回；最终是否批准、需要多久，由 UOM 等官方渠道决定。';
    }
    if (/数据|真实|模拟|接.*uom|接口/.test(q)) {
      return '当前是黑客松可运行原型：空域、临时管制、气象、机队、任务与 RID 遥测均为自制模拟数据，界面全程标注“演示/模拟”。产品架构预留了官方数据与在线大模型接口，但正式接入需要主管部门授权与数据协议。';
    }
    return '我是郑飞通 AI 报备参谋（本地离线引擎 + 可选在线大模型）。你可以问我：为什么会被退回、为什么建议这个时段、RID 怎么检测，或者怎么把长时段改成更容易通过的短窗口。';
  }

  function generateMaterialText(plan, task, review, optChanges) {
    const ac = task.aircraft || {};
    const lines = [];
    lines.push('郑飞通 · 个人娱乐飞行活动辅助报备单（演示生成）');
    lines.push('────────────────────────────────────────');
    lines.push(`生成时间：${DATA.meta.demoDate} ${DATA.meta.demoClock}（演示时钟）`);
    lines.push('重要说明：本材料由郑飞通辅助整理，仅供提交 UOM 等官方渠道时参考；不代表官方受理或批准。');
    lines.push('');
    lines.push('一、飞行活动基本信息');
    lines.push(`任务性质：${plan.taskKind || '个人娱乐'}`);
    lines.push(`飞行目的：${plan.purpose || '个人娱乐航拍'}`);
    lines.push(`飞行日期：${plan.date || DATA.meta.demoDate}`);
    lines.push(`计划时段：${E.fmtRange(plan.startMin, plan.endMin)}（${E.fmtDuration(plan.endMin - plan.startMin)}）`);
    lines.push(`起降/作业点：${plan.locationName || '自定义点位'}（示意坐标 ${plan.center[0].toFixed(5)}, ${plan.center[1].toFixed(5)}）`);
    lines.push(`作业半径：${plan.radiusKm} km；计划最大真高：${plan.altMaxM} m`);
    lines.push('');
    lines.push('二、航空器与远程识别（RID）信息');
    lines.push(`机型：${ac.name || '—'}；SN：${ac.sn || '—'}`);
    lines.push(`RID 支持：${ac.ridSupported ? '是' : '否'}；实名登记/绑定：${ac.ridRegistered ? '已完成' : '未完成'}；广播状态：${plan.ridEnabled ? '已开启' : '未开启'}；预检结果：${plan.ridEnabled && plan.ridOnline ? '在线通过' : '未通过'}`);
    lines.push(`飞手：${task.pilot ? task.pilot.name : '—'}；实名登记：${task.pilot && task.pilot.registered !== false ? '已完成' : '未完成'}`);
    lines.push('');
    lines.push('三、冲突预检与优化说明（演示口径）');
    if (optChanges && optChanges.length) optChanges.forEach((c, i) => lines.push(`${i + 1}. ${c}`));
    lines.push(`冲突预检评分：${review ? review.score : '—'} / 100（预审清单 ${review ? review.passCount + '/' + review.total : '—'} 项通过）`);
    lines.push('四、起飞前检查清单');
    if (review) review.items.forEach((it) => lines.push(`[${it.pass ? '✓' : '×'}] ${it.label}${it.pass ? '' : '：' + it.detail}`));
    lines.push('');
    lines.push('五、安全与合规提示');
    lines.push('1. 本原型使用模拟空域/气象/管制数据，正式申报前请以 UOM 及主管部门最新要求为准；');
    lines.push('2. 保持 RID 广播全程开启、视距内飞行，远离人群与重点管控区域；');
    lines.push('3. 起飞前确认电量、返航点、风速与应急迫降方案；');
    lines.push('4. 如官方要求补充材料，应按官方审批意见及时补正。');
    lines.push('────────────────────────────────────────');
    lines.push('郑飞通 · 让每一次起飞，有备而来');
    return lines.join('\n');
  }

  ZFT.ai = {
    defaultConfig, getConfig, saveConfig, isOnlineReady, callLLM, enhance,
    localParseIntent, localPersonalSummary, localEnterpriseSummary, localEmergencySummary, localCopilotAnswer, generateMaterialText,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = ZFT.ai;
})(typeof window !== 'undefined' ? window : globalThis);
