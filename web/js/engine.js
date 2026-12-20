/*
 * 郑飞通 · 本地规则与调度引擎（纯函数，可在浏览器与 Node 中运行）
 * 包含：空域/临时管制/地理/气象/高度/RID/资质/任务间冲突检测、材料预审、
 *       个人方案智能优化、企业多任务排期消解、应急任务快排、RID 模拟遥测。
 * 说明：全部判定阈值为黑客松演示口径，不是法规原文，也不构成官方审批结论。
 */
(function (global) {
  'use strict';
  const ZFT = global.ZFT || (global.ZFT = {});
  const DATA = ZFT.DATA;
  const T = DATA.thresholds;

  const pad = (n) => String(n).padStart(2, '0');
  function timeToMin(str) {
    if (typeof str === 'number') return str;
    const [h, m] = String(str).split(':').map(Number);
    return h * 60 + (m || 0);
  }
  function minToTime(min) {
    const m = ((Math.round(min) % 1440) + 1440) % 1440;
    return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  }
  function fmtRange(s, e) { return `${minToTime(s)}–${minToTime(e)}`; }
  function fmtDuration(min) {
    const m = Math.round(min);
    if (m < 60) return `${m} 分钟`;
    const h = Math.floor(m / 60), r = m % 60;
    return r === 0 ? `${h} 小时` : `${h} 小时 ${r} 分钟`;
  }
  function parseDateUTC(dateStr) {
    const [y, m, d] = String(dateStr).split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  }
  function daysBetween(fromDate, toDate) {
    return Math.round((parseDateUTC(toDate) - parseDateUTC(fromDate)) / 86400000);
  }
  function distanceKm(a, b) {
    if (!a || !b) return Infinity;
    const R = 6371.0088;
    const toRad = (x) => (x * Math.PI) / 180;
    const dLat = toRad(b[1] - a[1]);
    const dLon = toRad(b[0] - a[0]);
    const s1 = Math.sin(dLat / 2), s2 = Math.sin(dLon / 2);
    const h = s1 * s1 + Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * s2 * s2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function timeOverlap(a, b) { return a.startMin < b.endMin && b.startMin < a.endMin; }
  function timeTooClose(a, b, buffer = T.taskBufferMin) {
    if (timeOverlap(a, b)) return true;
    const gap = Math.max(a.startMin - b.endMin, b.startMin - a.endMin, 0);
    return gap < buffer;
  }
  function activeOverlap(active, startMin, endMin) {
    if (!active) return true;
    return startMin < active[1] && endMin > active[0];
  }
  function slotsInRange(startMin, endMin) {
    return DATA.weather.slots.filter((s) => {
      const t = s.hour * 60;
      return t >= startMin && t < endMin;
    });
  }

  function getAircraft(task, opts = {}) {
    if (task && task.aircraft) return task.aircraft;
    const fleet = opts.fleet || DATA.enterpriseFleet;
    return fleet.find((a) => a.id === (task && task.aircraftId)) || null;
  }
  function getPilot(task, opts = {}) {
    if (task && task.pilot) return task.pilot;
    const pilots = opts.pilots || DATA.pilots;
    return pilots.find((p) => p.id === (task && task.pilotId)) || null;
  }

  function buildPersonalTask(plan) {
    const base = DATA.personalAircraft.find((a) => a.id === plan.aircraftId) || DATA.personalAircraft[0];
    const aircraft = Object.assign({}, base, {
      ridEnabled: !!plan.ridEnabled,
      ridOnline: !!(plan.ridEnabled && plan.ridOnline),
    });
    return Object.assign({}, plan, {
      id: 'PERSONAL-PLAN',
      title: `${plan.taskKind || '个人娱乐'}｜${plan.purpose || '个人飞行'}`,
      type: 'personal', typeLabel: plan.taskKind || '个人娱乐', planKind: 'personal',
      priority: 'normal', isPersonal: true, emergency: false,
      center: plan.center.slice(), radiusKm: plan.radiusKm || 0.45,
      altMinM: 0, altMaxM: plan.altMaxM,
      aircraft, pilot: DATA.personalPilot,
      date: plan.date || DATA.meta.demoDate,
    });
  }

  function ridState(task) {
    const ac = task.aircraft || getAircraft(task);
    if (!ac) return { enabled: false, online: false };
    if (task.isPersonal) {
      return {
        enabled: task.ridEnabled !== undefined ? !!task.ridEnabled : !!ac.ridEnabled,
        online: task.ridEnabled !== undefined ? !!(task.ridEnabled && task.ridOnline) : !!ac.ridOnline,
      };
    }
    return { enabled: !!ac.ridEnabled, online: !!(ac.ridEnabled && ac.ridOnline) };
  }

  /* ---------- 单任务静态/能力/气象/RID 检查 ---------- */
  function detectSingleIssues(task, opts = {}) {
    const mode = opts.mode || (task.isPersonal ? 'personal' : 'enterprise');
    const ac = getAircraft(task, opts) || {};
    const pilot = getPilot(task, opts);
    const date = task.date || DATA.meta.demoDate;
    const dur = task.endMin - task.startMin;
    const issues = [];

    if (mode === 'personal' && dur > T.personalWindowWarnMin) {
      issues.push({
        code: 'time_window', category: 'window', severity: 'warning',
        title: '飞行时段跨度过长',
        detail: `计划 ${fmtRange(task.startMin, task.endMin)}，共 ${fmtDuration(dur)}，远长于单次娱乐飞行需要；长时间窗会把更多临时管制、人群活动和午后大风叠加进来，是报备被退回的重要诱因（演示规则：建议不超过 4 小时）。`,
        advice: '把大时段拆成 1 小时左右的短窗口，优先选择冲突最少、气象最稳的时段。',
        meta: { durationMin: dur },
      });
    }

    /* 静态基础图层 */
    for (const z of DATA.zones) {
      const d = distanceKm(task.center, z.center);
      if (z.type === 'airport') {
        if (d < z.innerRadiusKm + task.radiusKm) {
          issues.push({
            code: 'airport_core', category: 'geographic', severity: 'blocker',
            title: `进入${z.name}核心范围`,
            detail: `计划作业圈距机场净空中心约 ${d.toFixed(1)} km，已进入演示净空核心保护范围（${z.innerRadiusKm} km + 作业半径 ${task.radiusKm} km）。`,
            advice: '立即调整作业点至净空保护范围以外，并核实机场净空及管制要求。',
            meta: { zoneId: z.id, distanceKm: +d.toFixed(2) },
          });
        } else if (d < z.outerRadiusKm + task.radiusKm) {
          issues.push({
            code: 'airport_outer', category: 'geographic', severity: 'warning',
            title: `位于${z.name}过渡范围`,
            detail: `计划作业圈距机场净空中心约 ${d.toFixed(1)} km，位于演示净空保护过渡范围，需进一步核实机场净空限制。`,
            advice: '优先避开机场净空过渡带，或选择净空范围以外的替代点位。',
            meta: { zoneId: z.id, distanceKm: +d.toFixed(2) },
          });
        }
        continue;
      }
      if (!activeOverlap(z.active, task.startMin, task.endMin)) continue;
      if (d < z.radiusKm + task.radiusKm) {
        const sev = z.type === 'prohibited' ? 'blocker' : (z.severity || 'warning');
        const activeTxt = z.active ? `（活动时段 ${fmtRange(z.active[0], z.active[1])}）` : '';
        if (z.type === 'prohibited') {
          issues.push({
            code: 'prohibited_zone', category: 'geographic', severity: sev,
            title: `进入${z.name}`,
            detail: `计划作业圈距管控中心约 ${d.toFixed(2)} km，小于管控半径 ${z.radiusKm} km + 作业半径 ${task.radiusKm} km；该区域为重点管控范围，不可直接申报。`,
            advice: '把起飞点与作业圈整体移出管控边界并留出安全缓冲。',
            meta: { zoneId: z.id, distanceKm: +d.toFixed(2) },
          });
        } else {
          issues.push({
            code: 'dense_zone', category: 'geographic', severity: sev,
            title: `靠近${z.name}`,
            detail: `计划作业圈距区域中心约 ${d.toFixed(2)} km，处于人群/高校密集影响范围${activeTxt}；低空飞行可能对地面人员造成风险。`,
            advice: '避开活动高峰时段，或把作业点外移、缩小作业半径并降低高度。',
            meta: { zoneId: z.id, distanceKm: +d.toFixed(2) },
          });
        }
      }
    }

    /* 动态临时管制 */
    for (const tfr of DATA.tfrs) {
      if (!activeOverlap(tfr.active, task.startMin, task.endMin)) continue;
      const d = distanceKm(task.center, tfr.center);
      if (d < tfr.radiusKm + task.radiusKm && task.altMinM < tfr.altMaxM) {
        issues.push({
          code: 'temporary_control', category: 'dynamic', severity: tfr.severity || 'blocker',
          title: `与临时管制「${tfr.name}」重叠`,
          detail: `临时管制时段 ${fmtRange(tfr.active[0], tfr.active[1])}、半径 ${tfr.radiusKm} km、高度 ${tfr.altMaxM} m 以下；计划区域距管制中心约 ${d.toFixed(2)} km（作业半径 ${task.radiusKm} km），时段与空间均重叠。这正是报备被判定“空域冲突”的典型原因（演示通告）。`,
          advice: `将飞行时段调整到 ${minToTime(tfr.active[1])} 之后并预留 ${T.taskBufferMin} 分钟缓冲，或把作业点平移到管制圈以外。`,
          meta: { tfrId: tfr.id, distanceKm: +d.toFixed(2), active: tfr.active.slice() },
        });
      }
    }

    /* 气象与时段（演示逐小时切片） */
    const slots = slotsInRange(task.startMin, task.endMin);
    if (slots.length) {
      const maxWind = Math.max(...slots.map((s) => Math.max(Number(s.windLevel) || 0, Number(s.gustLevel) || 0)));
      const minVis = Math.min(...slots.map((s) => s.visibilityKm));
      const windHours = slots.filter((s) => Math.max(Number(s.windLevel) || 0, Number(s.gustLevel) || 0) === maxWind).map((s) => `${pad(s.hour)}:00`);
      const visHours = slots.filter((s) => s.visibilityKm === minVis).map((s) => `${pad(s.hour)}:00`);
      const maxWindLimit = ac.maxWindLevel || 5;
      const minVisLimit = ac.minVisibilityKm || 5;
      let sev = null;
      const bits = [];
      if (maxWind > maxWindLimit) {
        sev = 'blocker';
        bits.push(`最大风力 ${maxWind} 级（${windHours[0]} 前后），超过机型抗风上限 ${maxWindLimit} 级`);
      } else if (maxWind === maxWindLimit) {
        sev = 'warning';
        bits.push(`最大风力 ${maxWind} 级（${windHours[0]} 前后），已达到机型抗风上限 ${maxWindLimit} 级`);
      }
      if (minVis < minVisLimit) {
        sev = 'blocker';
        bits.push(`最低能见度 ${minVis} km（${visHours[0]} 前后），低于演示运行要求 ${minVisLimit} km`);
      } else if (minVis === minVisLimit) {
        if (!sev) sev = 'warning';
        bits.push(`最低能见度 ${minVis} km，已达到演示运行边界 ${minVisLimit} km`);
      }
      if (sev) {
        const weatherSourceNote = DATA.weather.live ? `当前小时实况来自 ${DATA.weather.live.source}，其余时段为演示预报` : '演示气象，非真实预报';
        issues.push({
          code: 'weather', category: 'weather', severity: sev,
          title: sev === 'blocker' ? '气象条件不满足演示运行标准' : '气象条件接近运行边界',
          detail: `${fmtRange(task.startMin, task.endMin)} 气象切片：${bits.join('；')}（${weatherSourceNote}）。`,
          advice: '选择风力更小、能见度更好的上午或中午窗口；低温环境请预热电池并预留 20% 电量余量。',
          meta: { maxWindLevel: maxWind, minVisibilityKm: minVis },
        });
      }
    }

    /* 高度/机型/实名/RID/人员资质 */
    const hardAlt = mode === 'personal' ? T.personalHardAltM : T.enterpriseHardAltM;
    const allowedAlt = Math.min(ac.maxAltM || hardAlt, hardAlt);
    if (task.altMaxM > allowedAlt) {
      issues.push({
        code: 'altitude_exceeded', category: 'altitude', severity: 'blocker',
        title: '最大飞行高度超过演示限高',
        detail: `计划最大高度 ${task.altMaxM} m，超过所选机型/适飞空域演示规则上限 ${allowedAlt} m（超出 ${task.altMaxM - allowedAlt} m）。`,
        advice: `把最大高度降到 ${Math.min(allowedAlt, 100)} m 以内，并同步调整航线高度层。`,
        meta: { plannedAltM: task.altMaxM, allowedAltM: allowedAlt },
      });
    }

    const rid = ridState(task);
    if (!ac.ridSupported) {
      issues.push({
        code: 'rid_unsupported', category: 'rid', severity: 'blocker',
        title: '无人机不支持 RID 远程识别',
        detail: '所选机型未配备 RID 广播能力，无法通过官方飞行器 RID 检测，相当于没有“电子车牌”。',
        advice: '更换支持 RID 的机型，并在实名登记中完成设备绑定。',
        meta: {},
      });
    } else if (!ac.ridRegistered) {
      issues.push({
        code: 'rid_unregistered', category: 'rid', severity: 'blocker',
        title: '无人机未完成实名登记 / 未绑定',
        detail: '当前机型未完成实名登记或未与飞手账号绑定，RID 广播身份不完整，无法通过检测。',
        advice: '先在官方渠道完成实名登记并绑定设备，再重新进行 RID 检测。',
        meta: {},
      });
    } else if (!rid.enabled) {
      issues.push({
        code: 'rid_disabled', category: 'rid', severity: 'blocker',
        title: 'RID 广播未开启',
        detail: '虽然机型支持 RID，但当前广播开关处于关闭状态，官方检测无法读取到飞机身份与位置信息。',
        advice: '在飞控设置中开启 RID 广播，完成起飞前检测并确认“在线”后再提交报备。',
        meta: {},
      });
    } else if (!rid.online) {
      issues.push({
        code: 'rid_offline', category: 'rid', severity: 'blocker',
        title: 'RID 检测离线：未收到广播信号',
        detail: '起飞前 RID 预检未检测到有效广播信号（模拟），可能是模块故障、信号遮挡或账号未绑定；该状态属于阻断项。',
        advice: '重新上电并检测 RID 广播；仍离线时更换在线航空器。',
        meta: { sn: ac.sn || '' },
      });
    }

    if (mode === 'personal') {
      if (pilot && pilot.registered === false) {
        issues.push({
          code: 'pilot_unverified', category: 'pilot', severity: 'blocker',
          title: '飞手实名登记未完成', detail: '飞手账号尚未完成实名登记。',
          advice: '在官方平台完成飞手实名登记后再提交报备。', meta: {},
        });
      }
      if (pilot && pilot.insuranceValidUntil && daysBetween(date, pilot.insuranceValidUntil) < 0) {
        issues.push({
          code: 'pilot_insurance_expired', category: 'pilot', severity: 'blocker',
          title: '飞手保险已过期', detail: `飞手保险有效期至 ${pilot.insuranceValidUntil}，不覆盖任务日 ${date}。`,
          advice: '续保或更换保险有效的飞手。', meta: {},
        });
      }
      if (ac.insuranceValidUntil && daysBetween(date, ac.insuranceValidUntil) < 0) {
        issues.push({
          code: 'aircraft_insurance_expired', category: 'aircraft', severity: 'blocker',
          title: '无人机保险已过期', detail: `航空器保险有效期至 ${ac.insuranceValidUntil}，不覆盖任务日 ${date}。`,
          advice: '续保或更换保险有效的航空器。', meta: {},
        });
      }
    } else {
      if (!pilot) {
        issues.push({ code: 'pilot_missing', category: 'pilot', severity: 'blocker', title: '未指派飞手', detail: '任务尚未匹配飞手。', advice: '由系统按资质与可用性匹配飞手。', meta: {} });
      } else {
        const licDays = daysBetween(date, pilot.licenseValidUntil);
        if (licDays < 0) {
          issues.push({ code: 'pilot_license_expired', category: 'pilot', severity: 'blocker', title: `飞手执照已过期：${pilot.name}`, detail: `${pilot.name} 的执照有效期至 ${pilot.licenseValidUntil}，已过期 ${Math.abs(licDays)} 天。`, advice: '更换执照有效的飞手。', meta: { pilotId: pilot.id, daysLeft: licDays } });
        } else if (licDays <= T.licenseWarnDays) {
          issues.push({ code: 'pilot_license_expiring', category: 'pilot', severity: 'warning', title: `飞手执照临期：${pilot.name}`, detail: `${pilot.name} 的执照将于 ${pilot.licenseValidUntil} 到期，距任务日还剩 ${licDays} 天（演示规则：${T.licenseWarnDays} 天内预警）。`, advice: '优先换用执照有效期更充足的飞手。', meta: { pilotId: pilot.id, daysLeft: licDays } });
        }
        const insDays = daysBetween(date, pilot.insuranceValidUntil);
        if (insDays < 0) {
          issues.push({ code: 'pilot_insurance_expired', category: 'pilot', severity: 'blocker', title: `飞手保险已过期：${pilot.name}`, detail: `${pilot.name} 的保险有效期至 ${pilot.insuranceValidUntil}，不覆盖任务日。`, advice: '更换保险有效的飞手。', meta: { pilotId: pilot.id, daysLeft: insDays } });
        } else if (insDays <= T.insuranceWarnDays) {
          issues.push({ code: 'pilot_insurance_expiring', category: 'pilot', severity: 'warning', title: `飞手保险临期：${pilot.name}`, detail: `${pilot.name} 的保险将于 ${pilot.insuranceValidUntil} 到期，距任务日仅剩 ${insDays} 天（演示规则：${T.insuranceWarnDays} 天内预警），可能影响任务合规。`, advice: `换用保险充足的飞手；当前任务（${task.typeLabel}）可优先匹配资质匹配且保险有效的机组。`, meta: { pilotId: pilot.id, daysLeft: insDays } });
        }
        if (task.requiredQual && Array.isArray(pilot.quals) && !pilot.quals.includes(task.requiredQual)) {
          issues.push({ code: 'pilot_qual_mismatch', category: 'pilot', severity: 'blocker', title: `飞手资质不匹配：${pilot.name}`, detail: `任务需要「${task.requiredQual}」资质，${pilot.name} 当前资质为：${pilot.quals.join('、')}。`, advice: '匹配具备对应资质的飞手。', meta: { pilotId: pilot.id } });
        }
      }
      if (!ac.id) {
        issues.push({ code: 'aircraft_missing', category: 'aircraft', severity: 'blocker', title: '未指派航空器', detail: '任务尚未匹配无人机。', advice: '由系统按 RID 状态与可用性匹配航空器。', meta: {} });
      } else {
        if (ac.insuranceValidUntil && daysBetween(date, ac.insuranceValidUntil) < 0) {
          issues.push({ code: 'aircraft_insurance_expired', category: 'aircraft', severity: 'blocker', title: `无人机保险已过期：${ac.name}`, detail: `${ac.name} 保险有效期至 ${ac.insuranceValidUntil}，不覆盖任务日。`, advice: '更换保险有效的航空器。', meta: { aircraftId: ac.id } });
        }
        if (task.radiusKm > (ac.maxRadiusKm || 0)) {
          issues.push({ code: 'radius_exceeded', category: 'aircraft', severity: 'blocker', title: `作业半径超过机型能力：${ac.name}`, detail: `作业半径 ${task.radiusKm} km，超过 ${ac.name} 的演示作业半径 ${ac.maxRadiusKm} km。`, advice: '缩小作业半径或更换续航/图传能力更强的机型。', meta: { aircraftId: ac.id } });
        }
      }
    }
    return issues;
  }

  /* ---------- 任务间时空/资源冲突 ---------- */
  function detectPairIssues(a, b, opts = {}) {
    if (!a || !b || a.id === b.id) return [];
    const buffer = opts.bufferMin || T.taskBufferMin;
    if (!timeTooClose(a, b, buffer)) return [];
    const issues = [];
    const acA = getAircraft(a, opts) || {}, acB = getAircraft(b, opts) || {};
    const pA = getPilot(a, opts) || {}, pB = getPilot(b, opts) || {};
    const overlap = timeOverlap(a, b);
    const gap = Math.max(a.startMin - b.endMin, b.startMin - a.endMin, 0);

    if (!a.isPersonal && !b.isPersonal) {
      const sameAc = (a.aircraftId && a.aircraftId === b.aircraftId) || (acA.id && acA.id === acB.id);
      const samePilot = (a.pilotId && a.pilotId === b.pilotId) || (pA.id && pA.id === pB.id);
      if (sameAc || samePilot) {
        const who = [];
        if (sameAc) who.push(`航空器 ${acA.name || a.aircraftId}`);
        if (samePilot) who.push(`飞手 ${pA.name || a.pilotId}`);
        issues.push({
          code: 'resource_conflict', category: 'resource', severity: 'blocker',
          title: `资源占用冲突：${who.join(' + ')}`,
          detail: `与 ${b.id}「${b.title}」时间${overlap ? '重叠' : `仅间隔 ${gap} 分钟（要求 ≥ ${buffer} 分钟）`}，同一${samePilot ? '飞手' : '航空器'}无法同时执行两项任务。`,
          advice: '为任务换用可用机组，或顺延至资源释放并留足缓冲。',
          meta: { relatedId: b.id, gapMin: gap },
        });
      }
    }

    const d = distanceKm(a.center, b.center);
    const needKm = a.radiusKm + b.radiusKm + T.horizontalBufferKm;
    const altClose = a.altMinM < b.altMaxM + T.verticalBufferM && b.altMinM < a.altMaxM + T.verticalBufferM;
    if (d < needKm && altClose) {
      issues.push({
        code: 'task_conflict', category: 'task', severity: 'warning',
        title: `与 ${b.id}「${b.title}」存在时空冲突`,
        detail: `与 ${b.id} 的时间${overlap ? '重叠' : `仅间隔 ${gap} 分钟（安全缓冲 ${buffer} 分钟）`}；两个作业圈中心相距约 ${d.toFixed(2)} km，小于作业半径之和加水平缓冲 ${needKm.toFixed(2)} km；高度层 ${a.altMinM}–${a.altMaxM} m 与 ${b.altMinM}–${b.altMaxM} m 间隔不足 ${T.verticalBufferM} m。`,
        advice: `由优先级较低或可调整的任务让行：顺延时段、平移作业点或调整高度层，并保持至少 ${buffer} 分钟间隔。`,
        meta: { relatedId: b.id, distanceKm: +d.toFixed(2), needKm: +needKm.toFixed(2), gapMin: gap, overlap },
      });
    }
    return issues;
  }

  function detectConflicts(singleTask, opts = {}) {
    const others = (opts.tasks || DATA.enterpriseTasks).filter((t) => t && t.id !== singleTask.id);
    const issues = detectSingleIssues(singleTask, opts).map((i) => Object.assign({ taskId: singleTask.id }, i));
    for (const other of others) {
      for (const i of detectPairIssues(singleTask, other, opts)) {
        issues.push(Object.assign({ taskId: singleTask.id, relatedTaskId: other.id }, i));
      }
    }
    return issues;
  }

  function detectAllConflicts(tasks, opts = {}) {
    const out = [];
    tasks.forEach((t) => {
      detectSingleIssues(t, opts).forEach((i) => out.push(Object.assign({ taskId: t.id }, i)));
    });
    for (let i = 0; i < tasks.length; i++) {
      for (let j = i + 1; j < tasks.length; j++) {
        detectPairIssues(tasks[i], tasks[j], opts).forEach((x) => {
          out.push(Object.assign({ taskId: tasks[i].id, relatedTaskId: tasks[j].id }, x));
        });
      }
    }
    return out;
  }

  function scoreIssues(issues) {
    let score = 100;
    for (const i of issues) {
      if (i.severity === 'blocker') score -= 14;
      else if (i.severity === 'warning') score -= 5;
      else if (i.severity === 'advisory') score -= 1;
    }
    return Math.max(T.scoreMin, Math.min(T.scoreMax, score));
  }

  function verdict(score, issues) {
    const blockers = issues.filter((i) => i.severity === 'blocker').length;
    const warnings = issues.filter((i) => i.severity === 'warning').length;
    if (blockers > 0) {
      return {
        level: 'high', tone: 'red', label: '高风险 · 不建议直接提交', score,
        sub: `存在 ${blockers} 项阻断冲突${warnings ? `、${warnings} 项预警` : ''}，请先按 AI 建议消解。`,
        blockers, warnings,
      };
    }
    if (warnings > 0) {
      return {
        level: 'medium', tone: 'amber', label: '有条件可飞 · 建议优化', score,
        sub: `无阻断项，但仍有 ${warnings} 项预警需要处理。`, blockers, warnings,
      };
    }
    return {
      level: 'low', tone: 'green', label: '低风险 · 可提交预审', score,
      sub: '冲突与预警已清零，可生成辅助报备材料并到 UOM 官方渠道提交。', blockers: 0, warnings: 0,
    };
  }

  /* ---------- 报备材料预审清单 ---------- */
  function materialReview(task, issues, opts = {}) {
    const ac = getAircraft(task, opts) || {};
    const dur = task.endMin - task.startMin;
    const has = (fn) => issues.some(fn);
    const anyBlock = (cat) => issues.some((i) => i.category === cat && i.severity === 'blocker');
    const items = [];
    const add = (key, label, pass, detail) => items.push({ key, label, pass: !!pass, detail });

    add('purpose', '任务性质与飞行目的明确', !!(task.typeLabel && (task.title || task.purpose)),
      `${task.typeLabel || '一般飞行活动'} · ${task.purpose || task.title}`);
    add('airspace', '空域属性与临时管制校验', !anyBlock('dynamic') && !anyBlock('geographic'),
      issues.some((i) => ["dynamic", "geographic"].includes(i.category))
        ? issues.filter((i) => ["dynamic", "geographic"].includes(i.category)).map((i) => i.title).join('；')
        : '未与静态重点区域、临时管制发生阻断性重叠');
    add('window', '飞行时段具体且跨度合理', !has((i) => i.code === 'time_window') && dur > 0 && dur <= T.personalWindowWarnMin,
      `${fmtRange(task.startMin, task.endMin)}（${fmtDuration(dur)}）${dur > T.personalWindowWarnMin ? '，时段跨度过长，建议拆分' : '，跨度合理'}`);
    add('coords', '起降点与作业区域坐标明确', !!(task.center && task.center.length === 2 && task.radiusKm > 0),
      `${task.locationName || '自定义点位'} · 作业半径 ${task.radiusKm} km`);
    add('altitude', '最大飞行高度符合演示限高', !has((i) => i.category === 'altitude'),
      `计划最大高度 ${task.altMaxM} m / 演示限高 ${Math.min(ac.maxAltM || 120, task.isPersonal ? T.personalHardAltM : T.enterpriseHardAltM)} m`);
    add('registration', '机型与实名登记信息匹配', !!(ac.id && ac.registered !== false && ac.ridRegistered !== false),
      ac.id ? `${ac.name || ac.shortName} · 实名绑定${ac.ridRegistered === false ? '未完成' : '已完成'}` : '未选择机型');
    add('rid', 'RID 远程识别预检通过', !has((i) => i.category === 'rid') && !!ac.ridSupported,
      ac.ridSupported ? `${ac.sn || ac.shortName || 'RID'} · 登记/绑定、广播开启、在线检测均通过` : '机型不支持 RID');
    add('pilot', '飞手资质 / 实名与保险有效', !has((i) => i.category === 'pilot' || i.code === 'aircraft_insurance_expired'),
      issues.some((i) => i.category === 'pilot' || i.code === 'aircraft_insurance_expired')
        ? issues.filter((i) => i.category === 'pilot' || i.code === 'aircraft_insurance_expired').map((i) => i.title).join('；')
        : '飞手资格/实名、保险、机型保险均在有效期内');
    add('tasks', '与其他飞行任务无时空冲突', !has((i) => i.category === 'task' || i.category === 'resource'),
      issues.some((i) => i.category === 'task' || i.category === 'resource')
        ? issues.filter((i) => i.category === 'task' || i.category === 'resource').map((i) => i.title).join('；')
        : `与已排期任务保持 ≥ ${T.taskBufferMin} 分钟间隔、水平 ${T.horizontalBufferKm} km / 垂直 ${T.verticalBufferM} m 缓冲`);
    add('weather', '气象条件满足演示运行要求', !has((i) => i.category === 'weather'),
      issues.some((i) => i.category === 'weather') ? issues.find((i) => i.category === 'weather').title : '风力、能见度满足所选机型演示运行标准');

    const passCount = items.filter((i) => i.pass).length;
    return { items, passCount, total: items.length, score: Math.round((passCount / items.length) * 100) };
  }

  /* ---------- 个人方案优化 ---------- */
  function optimizePersonalPlan(plan, opts = {}) {
    const others = opts.tasks || DATA.enterpriseTasks;
    const beforeTask = buildPersonalTask(plan);
    const beforeIssues = detectConflicts(beforeTask, Object.assign({}, opts, { tasks: others }));
    const beforeScore = scoreIssues(beforeIssues);
    const beforeVerdict = verdict(beforeScore, beforeIssues);
    const baseAc = DATA.personalAircraft.find((a) => a.id === plan.aircraftId) || DATA.personalAircraft[0];
    const origDur = plan.endMin - plan.startMin;
    let dur = origDur > T.maxSuggestDurationMin ? T.suggestedDurationMin : Math.max(30, Math.ceil(origDur / 15) * 15);
    dur = Math.min(dur, T.maxSuggestDurationMin);
    const allowedAlt = Math.min(baseAc.maxAltM || 120, T.personalHardAltM, baseAc.maxAltM || 120);
    const altRec = Math.min(plan.altMaxM, allowedAlt, 100);
    const offsets = [
      { lon: 0, lat: 0, label: null },
      { lon: 0.004, lat: 0, label: '东移约 370m · 湖东缓冲点位' },
      { lon: -0.003, lat: 0, label: '西移约 280m · 湖西缓冲点位' },
      { lon: 0, lat: 0.003, label: '北移约 330m · 北岸缓冲点位' },
      { lon: 0, lat: -0.003, label: '南移约 330m · 南岸缓冲点位' },
    ];
    const candidates = [];
    for (let oi = 0; oi < offsets.length; oi++) {
      const off = offsets[oi];
      const center = [+(plan.center[0] + off.lon).toFixed(6), +(plan.center[1] + off.lat).toFixed(6)];
      for (let s = 9 * 60; s + dur <= 18 * 60; s += 15) {
        const cand = Object.assign({}, plan, {
          center, locationName: off.label || plan.locationName,
          startMin: s, endMin: s + dur, altMaxM: altRec,
          ridEnabled: true, ridOnline: true,
        });
        const task = buildPersonalTask(cand);
        const issues = detectConflicts(task, Object.assign({}, opts, { tasks: others }));
        const score = scoreIssues(issues);
        const blockers = issues.filter((i) => i.severity === 'blocker').length;
        if (blockers === 0) {
          candidates.push({ plan: cand, task, issues, score, shiftIndex: oi, startMin: s });
        }
      }
    }
    if (!candidates.length) {
      return { before: { score: beforeScore, issues: beforeIssues, verdict: beforeVerdict, task: beforeTask }, after: null, changes: [], alternatives: [] };
    }
    candidates.sort((a, b) => (b.score - a.score) || (a.shiftIndex - b.shiftIndex) || (a.startMin - b.startMin));
    const best = candidates[0];
    const bestVerdict = verdict(best.score, best.issues);
    const originalCenterCands = candidates.filter((c) => c.shiftIndex === 0).sort((a, b) => a.startMin - b.startMin);
    const alts = [];
    const seen = new Set();
    for (const c of originalCenterCands) {
      if (c.startMin === best.startMin && c.shiftIndex === best.shiftIndex) continue;
      if (c.startMin < best.startMin + 60) continue;
      if (seen.has(c.startMin)) continue;
      seen.add(c.startMin);
      alts.push({ startMin: c.startMin, endMin: c.endMin === undefined ? c.startMin + dur : c.endMin, score: c.score, range: fmtRange(c.startMin, c.startMin + dur), plan: c.plan });
      if (alts.length >= 2) break;
    }
    const changes = [];
    if (best.plan.startMin !== plan.startMin || best.plan.endMin !== plan.endMin) {
      changes.push(`将 ${fmtRange(plan.startMin, plan.endMin)}（${fmtDuration(origDur)}）优化为 ${fmtRange(best.plan.startMin, best.plan.endMin)}（${fmtDuration(dur)}）`);
    }
    if (best.plan.altMaxM !== plan.altMaxM) changes.push(`最大飞行高度 ${plan.altMaxM} m → ${best.plan.altMaxM} m`);
    if (best.plan.center[0] !== plan.center[0] || best.plan.center[1] !== plan.center[1]) {
      changes.push(`作业点平移约 ${Math.round(distanceKm(plan.center, best.plan.center) * 1000)} m 至「${best.plan.locationName}」`);
    }
    if (!plan.ridEnabled) changes.push('开启 RID 广播并重新完成检测');
    else if (!plan.ridOnline) changes.push('重新检测 RID 广播并恢复在线');
    if (!changes.length) changes.push('当前方案已处于较优状态');
    return {
      before: { score: beforeScore, issues: beforeIssues, verdict: beforeVerdict, task: beforeTask },
      after: { score: best.score, issues: best.issues, verdict: bestVerdict, plan: best.plan, task: best.task },
      changes, alternatives: alts, durationMin: dur,
    };
  }

  /* ---------- 企业多任务智能排期 ---------- */
  function cloneTasks(tasks) {
    return tasks.map((t) => Object.assign({}, t, { center: t.center.slice() }));
  }
  function findReplacementAircraft(task, tasks, opts = {}) {
    const fleet = opts.fleet || DATA.enterpriseFleet;
    const pilots = opts.pilots || DATA.pilots;
    const date = task.date || DATA.meta.demoDate;
    const prefer = ['U06', 'U05', 'U03', 'U02', 'U01', 'U04'];
    const ordered = prefer.map((id) => fleet.find((a) => a.id === id)).filter(Boolean);
    for (const ac of ordered) {
      if (ac.id === task.aircraftId) continue;
      if (!ac.ridSupported || !ac.ridRegistered || !ac.ridEnabled || !ac.ridOnline) continue;
      if ((ac.maxAltM || 120) < task.altMaxM || (ac.maxRadiusKm || 0) < task.radiusKm) continue;
      if (ac.insuranceValidUntil && daysBetween(date, ac.insuranceValidUntil) < 0) continue;
      if (tasks.some((o) => o.id !== task.id && o.aircraftId === ac.id && timeTooClose(task, o))) continue;
      return ac;
    }
    return null;
  }
  function findReplacementPilot(task, tasks, opts = {}) {
    const pilots = opts.pilots || DATA.pilots;
    const fleet = opts.fleet || DATA.enterpriseFleet;
    for (const p of pilots) {
      if (p.id === task.pilotId) continue;
      const tmp = Object.assign({}, task, { pilotId: p.id });
      const pIssues = detectSingleIssues(tmp, { fleet, pilots, mode: 'enterprise' }).filter((i) => i.category === 'pilot');
      if (pIssues.length) continue;
      if (task.requiredQual && !p.quals.includes(task.requiredQual)) continue;
      if (tasks.some((o) => o.id !== task.id && o.pilotId === p.id && timeTooClose(task, o))) continue;
      return p;
    }
    return null;
  }
  function shiftTaskOutOfZones(task, opts = {}) {
    const fleet = opts.fleet || DATA.enterpriseFleet;
    const pilots = opts.pilots || DATA.pilots;
    const blockers = detectSingleIssues(task, { fleet, pilots, mode: 'enterprise' }).filter((i) => i.category === 'geographic' && i.severity === 'blocker');
    if (!blockers.length) return null;
    let center = task.center.slice();
    let changed = false;
    for (const issue of blockers) {
      const z = DATA.zones.find((x) => x.id === (issue.meta && issue.meta.zoneId));
      if (!z) continue;
      const need = (z.type === 'airport' ? z.outerRadiusKm : z.radiusKm) + task.radiusKm + 0.12;
      let vx = center[0] - z.center[0], vy = center[1] - z.center[1];
      let len = Math.hypot(vx, vy);
      if (len < 1e-9) { vx = 1; vy = 0; len = 1; }
      const d = distanceKm(center, z.center);
      const deltaKm = Math.max(need - d, 0.2);
      const degPerKmLon = 1 / (111.32 * Math.cos((z.center[1] * Math.PI) / 180));
      const degPerKmLat = 1 / 110.574;
      center = [+(center[0] + (vx / len) * deltaKm * degPerKmLon).toFixed(6), +(center[1] + (vy / len) * deltaKm * degPerKmLat).toFixed(6)];
      changed = true;
    }
    if (!changed) return null;
    const loc = String(task.locationName || '').replace(/（演练）|（演示）/g, '');
    return { center, locationName: `${loc}·外移缓冲带（演练）` };
  }
  const PRIORITY_RANK = { emergency: 3, high: 2, normal: 1 };

  function optimizeEnterpriseSchedule(inputTasks, opts = {}) {
    const fleet = opts.fleet || DATA.enterpriseFleet;
    const pilots = opts.pilots || DATA.pilots;
    const work = cloneTasks(inputTasks || DATA.enterpriseTasks);
    const eopts = { fleet, pilots, mode: 'enterprise' };
    const beforeIssues = detectAllConflicts(work, eopts);
    const beforeScore = scoreIssues(beforeIssues);
    const changes = [];
    const changedIds = new Set();
    let guard = 0;
    let progressed = true;
    while (progressed && guard < 8) {
      progressed = false;
      guard++;
      /* 1) RID 不可用 → 换在线航空器 */
      for (const t of work) {
        const ridIssues = detectSingleIssues(t, eopts).filter((i) => i.category === 'rid');
        if (!ridIssues.length) continue;
        const rep = findReplacementAircraft(t, work, eopts);
        if (rep) {
          const old = fleet.find((a) => a.id === t.aircraftId);
          changes.push({
            taskId: t.id, type: 'rid_swap', title: `${t.id} 更换在线航空器`,
            detail: `${old ? old.name : t.aircraftId} RID 离线 → 换用「${rep.name}」（RID 在线 ${rep.ridSignal}%、电量 ${rep.batteryPct}%、保险有效），任务时段不变。`,
          });
          t.aircraftId = rep.id; changedIds.add(t.id); progressed = true;
        }
      }
      /* 2) 重点管控/禁飞区 → 作业圈整体外移 */
      for (const t of work) {
        const shift = shiftTaskOutOfZones(t, eopts);
        if (shift) {
          const movedM = Math.round(distanceKm(t.center, shift.center) * 1000);
          changes.push({
            taskId: t.id, type: 'geofence_shift', title: `${t.id} 作业点外移出管控区`,
            detail: `识别到进入重点管控区，作业圈整体外移约 ${movedM} m 至「${shift.locationName}」，保持原时段与高度层。`,
          });
          t.center = shift.center; t.locationName = shift.locationName; changedIds.add(t.id); progressed = true;
        }
      }
      /* 3) 任务间时空冲突 → 低优先级任务顺延 */
      const taskConflicts = detectAllConflicts(work, eopts).filter((i) => i.category === 'task');
      if (taskConflicts.length) {
        const issue = taskConflicts[0];
        const a = work.find((t) => t.id === issue.taskId);
        const b = work.find((t) => t.id === issue.relatedTaskId);
        if (a && b) {
          let mover = a, other = b;
          const ra = PRIORITY_RANK[a.priority] || 1, rb = PRIORITY_RANK[b.priority] || 1;
          if (ra > rb || (ra === rb && (a.startMin < b.startMin || (a.startMin === b.startMin && a.id < b.id)))) {
            mover = b; other = a;
          }
          const dur = mover.endMin - mover.startMin;
          const oldStart = mover.startMin;
          let solved = false;
          for (let ns = oldStart + 15; ns + dur <= 18 * 60; ns += 15) {
            const cand = Object.assign({}, mover, { startMin: ns, endMin: ns + dur });
            const others = work.filter((x) => x.id !== mover.id);
            const candIssues = detectConflicts(cand, Object.assign({}, eopts, { tasks: others }));
            if (candIssues.length === 0) {
              mover.startMin = ns; mover.endMin = ns + dur;
              changes.push({
                taskId: mover.id, type: 'reschedule', title: `${mover.id} 自动顺延，为${other.priority === 'high' || other.priority === 'emergency' ? '应急任务' : '冲突任务'}让行`,
                detail: `${fmtRange(oldStart, oldStart + dur)} → ${fmtRange(ns, ns + dur)}，消解与 ${other.id}「${other.title}」的时空冲突，并自动避开顺延后新增的管制/气象/资源冲突。`,
              });
              changedIds.add(mover.id); progressed = true; solved = true;
              break;
            }
          }
          if (!solved) break;
        }
      }
      /* 4) 飞手执照/保险临期或过期 → 换用资质匹配且保险充足的飞手 */
      for (const t of work) {
        const pIssues = detectSingleIssues(t, eopts).filter((i) => i.category === 'pilot' && i.severity !== 'advisory');
        if (!pIssues.length) continue;
        const rep = findReplacementPilot(t, work, eopts);
        if (rep) {
          const old = pilots.find((p) => p.id === t.pilotId);
          const pc = pIssues[0].code || '';
          const why = pc.includes('insurance') ? (pc.includes('expiring') ? '保险临期' : pc.includes('expired') ? '保险过期' : '保险不合规') : pc.includes('license') ? (pc.includes('expiring') ? '执照临期' : pc.includes('expired') ? '执照过期' : '执照不合规') : '资质不匹配';
          changes.push({
            taskId: t.id, type: 'pilot_swap', title: `${t.id} 更换合规飞手`,
            detail: `${old ? old.name : t.pilotId}（${why}）→ 换用「${rep.name}」：${rep.licenseType}、执照至 ${rep.licenseValidUntil}、保险至 ${rep.insuranceValidUntil}，具「${t.requiredQual}」资质且时段可用。`,
          });
          t.pilotId = rep.id; changedIds.add(t.id); progressed = true;
        }
      }
      /* 5) 航空器保险过期 → 换机 */
      for (const t of work) {
        const aIssues = detectSingleIssues(t, eopts).filter((i) => i.category === 'aircraft' && i.severity === 'blocker');
        if (!aIssues.length) continue;
        const rep = findReplacementAircraft(t, work, eopts);
        if (rep) {
          changes.push({ taskId: t.id, type: 'aircraft_swap', title: `${t.id} 更换合规航空器`, detail: `原航空器存在保险/能力阻断项，换用「${rep.name}」。` });
          t.aircraftId = rep.id; changedIds.add(t.id); progressed = true;
        }
      }
    }
    work.forEach((t) => {
      if (changedIds.has(t.id)) t.status = '已优化';
      else if (t.status === '待报备' || t.status === '待优化') t.status = '预审通过';
    });
    const afterIssues = detectAllConflicts(work, eopts);
    const afterScore = scoreIssues(afterIssues);
    return { tasks: work, changes, beforeIssues, afterIssues, beforeScore, afterScore, changedIds: Array.from(changedIds) };
  }

  /* ---------- 应急演练：一键匹配机组与时段 ---------- */
  function planEmergencyDrill(tasks, opts = {}) {
    const fleet = opts.fleet || DATA.enterpriseFleet;
    const pilots = opts.pilots || DATA.pilots;
    const eopts = { fleet, pilots, mode: 'enterprise' };
    const base = DATA.emergencyDrill;
    const pilotOrder = ['P05', 'P03', 'P01', 'P02', 'P04'].map((id) => pilots.find((p) => p.id === id)).filter(Boolean);
    const acOrder = ['U03', 'U02', 'U06', 'U05', 'U01', 'U04'].map((id) => fleet.find((a) => a.id === id)).filter(Boolean);
    const tried = [];
    for (let start = base.earliestStartMin; start + base.durationMin <= 17 * 60 + 30; start += 15) {
      for (const p of pilotOrder) {
        if (base.requiredQual && !p.quals.includes(base.requiredQual)) continue;
        for (const ac of acOrder) {
          const cand = Object.assign({}, base, { startMin: start, endMin: start + base.durationMin, pilotId: p.id, aircraftId: ac.id, status: '应急待排', emergency: true });
          const issues = detectConflicts(cand, Object.assign({}, eopts, { tasks: tasks }));
          if (issues.length === 0) {
            return {
              found: true, task: cand, issues: [], score: scoreIssues([]),
              pilot: p, aircraft: ac,
              rationale: [
                `飞手 ${p.name}：${p.licenseType}，执照至 ${p.licenseValidUntil}、保险至 ${p.insuranceValidUntil}，具备「${base.requiredQual}」资质`,
                `航空器 ${ac.name}：RID 在线 ${ac.ridSignal}%、电量 ${ac.batteryPct}%、保险至 ${ac.insuranceValidUntil}`,
                `时段 ${fmtRange(start, start + base.durationMin)} 与前后任务均保持 ≥ ${T.taskBufferMin} 分钟间隔，避开了临时管制与午后大风`,
              ],
            };
          }
          tried.push({ start: fmtRange(start, start + base.durationMin), pilot: p.name, aircraft: ac.name, reasons: issues.map((i) => i.title) });
        }
      }
    }
    return { found: false, tried: tried.slice(0, 8) };
  }

  /* ---------- RID 模拟遥测 ---------- */
  function simulateRidFrame(aircraft, task, tick = 0) {
    if (!aircraft) return { online: false, status: '未选择机型', signalPct: 0 };
    const online = !!(aircraft.ridSupported && aircraft.ridRegistered && (task && task.isPersonal ? (task.ridEnabled && task.ridOnline) : (aircraft.ridEnabled && aircraft.ridOnline)));
    if (!online) {
      return {
        online: false, status: aircraft.ridSupported ? 'RID 信号丢失（模拟）' : '不支持 RID',
        sn: aircraft.sn || '', signalPct: 0, batteryPct: aircraft.batteryPct || 0, timestamp: DATA.meta.demoDate + ' ' + DATA.meta.demoClock,
      };
    }
    const center = (task && task.center) || [113.736, 34.790];
    const radiusKm = 0.16;
    const angle = tick * 0.55;
    const lat = center[1] + (radiusKm / 110.574) * Math.sin(angle);
    const lon = center[0] + (radiusKm / (111.32 * Math.cos((center[1] * Math.PI) / 180))) * Math.cos(angle);
    const altBase = task ? Math.round((task.altMinM + task.altMaxM) / 2) : 80;
    const altM = altBase + Math.round(6 * Math.sin(tick * 0.8));
    const speedMs = +(6.8 + Math.sin(tick * 0.9) * 0.8).toFixed(1);
    const headingDeg = Math.round((((Math.atan2(Math.cos(angle), -Math.sin(angle)) * 180) / Math.PI) + 360) % 360);
    const signalPct = Math.max(76, Math.round((aircraft.ridSignal || 95) - Math.abs(Math.sin(tick * 0.4)) * 6));
    const batteryPct = Math.max(20, +((aircraft.batteryPct || 90) - tick * 0.2).toFixed(1));
    const mm = (DATA.meta.demoClock || '11:45');
    return {
      online: true, status: 'RID 广播正常', sn: aircraft.sn, lon: +lon.toFixed(6), lat: +lat.toFixed(6),
      altM, speedMs, headingDeg, signalPct, batteryPct, timestamp: `${DATA.meta.demoDate} ${mm}:${pad((tick * 3) % 60)}`,
      controlStation: { lon: +center[0].toFixed(6), lat: +center[1].toFixed(6) },
    };
  }

  function personalRidChecks(task) {
    const ac = (task && task.aircraft) || {};
    return [
      { key: 'support', label: '机型支持 RID 远程识别', pass: !!ac.ridSupported, detail: ac.ridSupported ? `内置 RID 广播模块 · ${ac.name || ''}` : '该机型不支持 RID，官方检测无法识别' },
      { key: 'register', label: '已完成实名登记并绑定设备', pass: !!(ac.ridRegistered && ac.registered !== false), detail: ac.ridRegistered && ac.registered !== false ? `登记信息已绑定 · SN ${ac.sn || '—'}` : '请先在官方渠道完成实名登记与设备绑定' },
      { key: 'enabled', label: 'RID 广播开关已开启', pass: task ? !!task.ridEnabled : false, detail: task && task.ridEnabled ? '飞控广播开关处于开启状态' : '广播开关未开启，检测端读不到“电子车牌”' },
      { key: 'online', label: '实时检测：RID 广播在线', pass: !!(task && task.ridEnabled && task.ridOnline), detail: task && task.ridEnabled && task.ridOnline ? '已收到 RID 广播帧 · 信号稳定' : '未收到 RID 广播信号（模拟）' },
    ];
  }

  function ridChecksForAircraft(aircraft) {
    const ac = aircraft || {};
    return [
      { key: 'support', label: '机型支持 RID', pass: !!ac.ridSupported, detail: ac.ridSupported ? '支持' : '不支持' },
      { key: 'register', label: '实名登记并绑定', pass: !!ac.ridRegistered, detail: ac.ridRegistered ? ac.sn || '已绑定' : '未绑定' },
      { key: 'enabled', label: 'RID 广播开启', pass: !!ac.ridEnabled, detail: ac.ridEnabled ? '已开启' : '未开启' },
      { key: 'online', label: '广播在线检测', pass: !!(ac.ridEnabled && ac.ridOnline), detail: ac.ridOnline ? `信号 ${ac.ridSignal || '—'}%` : '未收到广播（模拟）' },
    ];
  }

  ZFT.engine = {
    timeToMin, minToTime, fmtRange, fmtDuration, daysBetween, distanceKm, timeOverlap, timeTooClose, activeOverlap, slotsInRange,
    getAircraft, getPilot, buildPersonalTask, ridState,
    detectSingleIssues, detectPairIssues, detectConflicts, detectAllConflicts, scoreIssues, verdict, materialReview,
    optimizePersonalPlan, optimizeEnterpriseSchedule, planEmergencyDrill, simulateRidFrame, personalRidChecks, ridChecksForAircraft,
    cloneTasks,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = ZFT.engine;
})(typeof window !== 'undefined' ? window : globalThis);
