/*
 * 郑飞通 · 演示数据与领域模型
 * 说明：本项目为黑客松原型，以下空域、临时管制、气象、机队、人员、任务等
 * 均为自制模拟数据，仅用于产品演示，不代表真实空域、气象或官方审批结果。
 */
(function (global) {
  'use strict';
  const ZFT = global.ZFT || (global.ZFT = {});

  /* 大疆消费级机型库辅助构造器：统一演示参数口径（非官方规格） */
  function djiModel(series, id, shortName, weightG, opt = {}) {
    const wind = opt.wind == null ? 5 : opt.wind;
    const vis = opt.vis == null ? 5 : opt.vis;
    const endurance = opt.endurance == null ? 30 : opt.endurance;
    const radius = opt.radius == null ? 8 : opt.radius;
    return {
      id, name: `${shortName}（${weightG}g${opt.tag ? ' ' + opt.tag : ''}）`, shortName, series,
      manufacturer: 'DJI 大疆', category: weightG <= 249 ? '轻型' : '消费级', weightG,
      ridSupported: true, ridRegistered: true, sn: `DEMO-RID-${id.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-8)}`,
      maxAltM: 120, maxWindLevel: wind, minVisibilityKm: vis, enduranceMin: endurance, maxRadiusKm: radius,
      insuranceValidUntil: opt.insurance || '2027-12-31', registered: true,
      note: `演示参数（非官方规格）：约 ${weightG} g、抗风 ${wind} 级、单架次续航约 ${endurance} 分钟`,
    };
  }

  const DATA = {
    meta: {
      brand: '郑飞通',
      brandEn: 'ZHENGFEI TONG',
      slogan: '让每一次起飞，有备而来',
      subSlogan: 'UOM 报备前置预审 · 空域冲突预检 · RID 远程识别监测',
      hackathon: '郑州航空工业管理学院 × 中源黑客松 2026',
      track: '04 低空经济与智慧空港',
      demoDate: '2026-12-20',
      demoDateLabel: '2026-12-20 周日',
      demoClock: '11:45',
      version: 'v1.0 · Hackathon Demo',
      dataNotice: '演示数据 · 非官方审批结果 · 不接入真实 UOM / RID 系统',
      dataNoticeLong: '本原型所有空域、临时管制、气象、机队、任务与 RID 数据均为自制模拟数据，用于产品演示；不代表真实空域状态、气象预报或官方审批/检测结果。最终报备与审批请以 UOM 等官方渠道为准。',
      emergencyReference: '应急场景灵感来自 2026 年广西水灾中无人机参与应急救援的公开报道；原型内为郑州本地模拟演练。',
    },

    map: {
      bbox: { minLon: 113.62, maxLon: 113.88, minLat: 34.70, maxLat: 34.88 },
      attribution: '示意底图 · 非测绘成果 · 非官方空域图',
    },

    thresholds: {
      taskBufferMin: 15,
      horizontalBufferKm: 0.5,
      verticalBufferM: 30,
      personalWindowWarnMin: 240,
      personalHardAltM: 120,
      enterpriseHardAltM: 120,
      insuranceWarnDays: 7,
      licenseWarnDays: 30,
      suggestedDurationMin: 60,
      maxSuggestDurationMin: 120,
      scoreMax: 98,
      scoreMin: 12,
    },

    /* 静态基础图层（演示）：机场净空、重点管控、人群密集与高校区域 */
    zones: [
      {
        id: 'Z-AIRPORT', type: 'airport', name: '新郑国际机场净空保护区（演示）',
        center: [113.842, 34.520], innerRadiusKm: 5, outerRadiusKm: 15, active: null,
        severity: 'blocker', short: '机场净空',
        description: '内圈为核心净空保护范围，外圈为净空保护过渡范围；原型用简化同心圆表达，非真实净空边界。',
      },
      {
        id: 'Z-EASTSTATION', type: 'prohibited', name: '郑州东站铁路枢纽重点管控区（演示）',
        center: [113.773, 34.758], radiusKm: 0.9, active: null,
        severity: 'blocker', short: '铁路枢纽管控',
        description: '模拟铁路客运枢纽及周边重点管控范围，飞行计划不得进入。',
      },
      {
        id: 'Z-GOV', type: 'prohibited', name: '省行政办公区周边重点管控区（演示）',
        center: [113.704, 34.770], radiusKm: 0.6, active: null,
        severity: 'blocker', short: '重点区域管控',
        description: '模拟党政机关及重点部位周边管控范围。',
      },
      {
        id: 'Z-DENSE-RUYI', type: 'dense', name: '如意湖文化广场大型活动人群密集区（演示）',
        center: [113.737, 34.790], radiusKm: 0.55, active: [840, 1080],
        severity: 'warning', short: '人群密集',
        description: '模拟周末 14:00–18:00 大型群众性活动期间的人群密集区域，建议避让或缩小作业半径。',
      },
      {
        id: 'Z-DENSE-LONGZI', type: 'dense', name: '龙子湖高校园区（演示）',
        center: [113.776, 34.802], radiusKm: 1.0, active: null,
        severity: 'warning', short: '高校密集区',
        description: '模拟高校校区与师生密集区域，建议避开上下课高峰并控制高度。',
      },
      {
        id: 'Z-DENSE-ERQI', type: 'dense', name: '二七商圈（演示）',
        center: [113.665, 34.758], radiusKm: 0.8, active: null,
        severity: 'warning', short: '商圈密集区',
        description: '模拟二七商圈高密度人流区域。',
      },
    ],

    /* 动态临时管制（演示通告） */
    tfrs: [
      {
        id: 'TFR-01', name: '如意湖水上运动体验活动（演练）', center: [113.7355, 34.7895],
        radiusKm: 0.75, active: [840, 960], altMaxM: 150, severity: 'blocker',
        source: '模拟临时管制通告', short: '如意湖临时管制',
        description: '模拟 12 月 20 日 14:00–16:00 如意湖水域水上活动临时管制，半径 750 米、真高 150 米以下禁止未经批准的飞行。',
      },
      {
        id: 'TFR-02', name: '龙湖水域水上训练（演练）', center: [113.760, 34.808],
        radiusKm: 0.45, active: [600, 690], altMaxM: 150, severity: 'blocker',
        source: '模拟临时管制通告', short: '龙湖临时管制',
        description: '模拟 12 月 20 日 10:00–11:30 龙湖水域水上训练临时管制。',
      },
    ],

    /* 演示日逐小时气象（模拟）：windLevel 为蒲福风级，能见度为 km */
    weather: {
      date: '2026-12-20',
      source: '模拟气象切片（非真实预报）',
      live: null,
      slots: [
        { hour: 8, windLevel: 2, windMs: 2.6, visibilityKm: 10, precip: '无', tempC: 0, condition: '晴' },
        { hour: 9, windLevel: 3, windMs: 4.2, visibilityKm: 10, precip: '无', tempC: 1, condition: '晴' },
        { hour: 10, windLevel: 3, windMs: 4.8, visibilityKm: 10, precip: '无', tempC: 2, condition: '晴' },
        { hour: 11, windLevel: 4, windMs: 6.1, visibilityKm: 9, precip: '无', tempC: 3, condition: '晴间少云' },
        { hour: 12, windLevel: 4, windMs: 6.5, visibilityKm: 9, precip: '无', tempC: 4, condition: '晴间少云' },
        { hour: 13, windLevel: 4, windMs: 6.8, visibilityKm: 8, precip: '无', tempC: 5, condition: '多云' },
        { hour: 14, windLevel: 4, windMs: 7.0, visibilityKm: 8, precip: '无', tempC: 5, condition: '多云' },
        { hour: 15, windLevel: 5, windMs: 8.6, visibilityKm: 7, precip: '无', tempC: 4, condition: '多云' },
        { hour: 16, windLevel: 5, windMs: 9.4, visibilityKm: 6, precip: '无', tempC: 3, condition: '多云' },
        { hour: 17, windLevel: 6, windMs: 11.5, visibilityKm: 5, precip: '无', tempC: 1, condition: '阴' },
        { hour: 18, windLevel: 6, windMs: 12.2, visibilityKm: 4, precip: '无', tempC: 0, condition: '阴' },
      ],
    },

    /* 个人消费级机型库：大疆 DJI 消费级全系（演示参数，非官方规格）+ 1 个演示反例 */
    personalAircraft: [
      // Mini 系列
      djiModel('Mini 系列', 'mini5pro', 'Mini 5 Pro', 249.9, { wind: 5, vis: 5, endurance: 36, radius: 10, insurance: '2027-08-31' }),
      djiModel('Mini 系列', 'mini4pro', 'Mini 4 Pro', 249, { wind: 5, vis: 5, endurance: 34, radius: 8, insurance: '2027-03-31' }),
      djiModel('Mini 系列', 'mini4k', 'Mini 4K', 246, { wind: 5, vis: 5, endurance: 31, radius: 7, insurance: '2027-04-30' }),
      djiModel('Mini 系列', 'mini3pro', 'Mini 3 Pro', 249, { wind: 5, vis: 5, endurance: 34, radius: 8, insurance: '2027-02-28' }),
      djiModel('Mini 系列', 'mini3', 'Mini 3', 248, { wind: 5, vis: 5, endurance: 38, radius: 8, insurance: '2027-05-15' }),
      djiModel('Mini 系列', 'mini2se', 'Mini 2 SE', 249, { wind: 5, vis: 5, endurance: 31, radius: 7, insurance: '2027-06-30' }),
      djiModel('Mini 系列', 'mini2', 'Mini 2', 249, { wind: 5, vis: 5, endurance: 31, radius: 8, insurance: '2027-01-31' }),
      djiModel('Mini 系列', 'minise', 'Mini SE', 249, { wind: 5, vis: 4, endurance: 30, radius: 6, insurance: '2027-07-31' }),
      djiModel('Mini 系列', 'minix1', 'Mavic Mini', 249, { wind: 5, vis: 4, endurance: 30, radius: 6, insurance: '2027-09-30' }),
      // Air 系列
      djiModel('Air 系列', 'air3s', 'Air 3S', 724, { wind: 5, vis: 5, endurance: 45, radius: 12, insurance: '2027-05-20' }),
      djiModel('Air 系列', 'air3', 'Air 3', 720, { wind: 5, vis: 5, endurance: 46, radius: 12, insurance: '2027-06-15' }),
      djiModel('Air 系列', 'air2s', 'Air 2S', 595, { wind: 5, vis: 5, endurance: 31, radius: 10, insurance: '2027-03-10' }),
      djiModel('Air 系列', 'mavicair2', 'Mavic Air 2', 570, { wind: 5, vis: 5, endurance: 34, radius: 10, insurance: '2027-04-20' }),
      djiModel('Air 系列', 'mavicair', 'Mavic Air', 430, { wind: 4, vis: 4, endurance: 21, radius: 7, insurance: '2027-08-15' }),
      // Mavic 系列
      djiModel('Mavic 系列', 'mavic4pro', 'Mavic 4 Pro', 1063, { wind: 6, vis: 5, endurance: 51, radius: 15, insurance: '2027-09-30' }),
      djiModel('Mavic 系列', 'mavic3procine', 'Mavic 3 Pro Cine', 899, { wind: 6, vis: 5, endurance: 43, radius: 12, insurance: '2027-01-31', tag: '大师版' }),
      djiModel('Mavic 系列', 'mavic3pro', 'Mavic 3 Pro', 895, { wind: 6, vis: 5, endurance: 43, radius: 12, insurance: '2027-01-15' }),
      djiModel('Mavic 系列', 'mavic3classic', 'Mavic 3 Classic', 895, { wind: 6, vis: 5, endurance: 46, radius: 12, insurance: '2027-07-31' }),
      djiModel('Mavic 系列', 'mavic3', 'Mavic 3', 895, { wind: 6, vis: 5, endurance: 46, radius: 12, insurance: '2027-05-31' }),
      djiModel('Mavic 系列', 'mavic2pro', 'Mavic 2 Pro', 907, { wind: 5, vis: 5, endurance: 31, radius: 10, insurance: '2027-06-30' }),
      djiModel('Mavic 系列', 'mavic2zoom', 'Mavic 2 Zoom', 905, { wind: 5, vis: 5, endurance: 31, radius: 10, insurance: '2027-07-15' }),
      djiModel('Mavic 系列', 'mavicproplatinum', 'Mavic Pro Platinum', 734, { wind: 5, vis: 4, endurance: 30, radius: 9, insurance: '2027-10-31' }),
      djiModel('Mavic 系列', 'mavicpro', 'Mavic Pro', 734, { wind: 5, vis: 4, endurance: 27, radius: 9, insurance: '2027-09-30' }),
      // Avata / Neo / Flip / FPV
      djiModel('Avata / Neo / Flip / FPV', 'avata2', 'Avata 2', 377, { wind: 5, vis: 4, endurance: 23, radius: 8, insurance: '2027-05-31' }),
      djiModel('Avata / Neo / Flip / FPV', 'avata', 'Avata', 410, { wind: 5, vis: 4, endurance: 18, radius: 7, insurance: '2027-06-30' }),
      djiModel('Avata / Neo / Flip / FPV', 'neo2', 'Neo 2', 160, { wind: 4, vis: 4, endurance: 19, radius: 6, insurance: '2027-08-31' }),
      djiModel('Avata / Neo / Flip / FPV', 'neo', 'Neo', 135, { wind: 4, vis: 4, endurance: 18, radius: 6, insurance: '2027-07-31' }),
      djiModel('Avata / Neo / Flip / FPV', 'flip', 'Flip', 249, { wind: 5, vis: 5, endurance: 31, radius: 8, insurance: '2027-08-31' }),
      djiModel('Avata / Neo / Flip / FPV', 'fpv', 'DJI FPV', 795, { wind: 6, vis: 5, endurance: 20, radius: 10, insurance: '2027-04-30' }),
      // 经典 / Phantom
      djiModel('经典 / Phantom', 'spark', 'Spark', 300, { wind: 4, vis: 4, endurance: 16, radius: 5, insurance: '2027-08-31' }),
      djiModel('经典 / Phantom', 'phantom4prov2', 'Phantom 4 Pro V2.0', 1375, { wind: 5, vis: 5, endurance: 30, radius: 12, insurance: '2027-09-30' }),
      djiModel('经典 / Phantom', 'phantom4pro', 'Phantom 4 Pro', 1388, { wind: 5, vis: 5, endurance: 30, radius: 12, insurance: '2027-10-31' }),
      djiModel('经典 / Phantom', 'phantom4adv', 'Phantom 4 Advanced', 1368, { wind: 5, vis: 5, endurance: 30, radius: 12, insurance: '2027-07-31' }),
      djiModel('经典 / Phantom', 'phantom4', 'Phantom 4', 1380, { wind: 5, vis: 5, endurance: 28, radius: 10, insurance: '2027-06-30' }),
      djiModel('经典 / Phantom', 'phantom3', 'Phantom 3 4K', 1236, { wind: 4, vis: 4, endurance: 25, radius: 8, insurance: '2027-05-31' }),
      // 演示反例
      {
        id: 'legacy', name: '旧款四旋翼（不支持 RID · 演示反例）', shortName: '旧款四旋翼', series: '演示反例', manufacturer: '演示反例',
        category: '轻型', weightG: 780, ridSupported: false, ridRegistered: false, sn: 'DEMO-NO-RID-0001',
        maxAltM: 120, maxWindLevel: 4, minVisibilityKm: 5, enduranceMin: 25, maxRadiusKm: 6,
        insuranceValidUntil: '2026-11-30', registered: false,
        note: '演示反例：不支持 RID 广播、未完成实名登记、保险已过期',
      },
    ],

    personalPilot: {
      id: 'P-PERSONAL', name: '小郑（演示飞手）', kind: 'personal',
      registered: true, licenseType: '实名登记', licenseValidUntil: '2027-06-30',
      insuranceValidUntil: '2027-03-31', note: '已完成实名登记，保险在有效期内（演示数据）',
    },

    /* 企业机队（演示）：U04 模拟 RID 信号丢失，U05 固件版本偏旧 */
    enterpriseFleet: [
      {
        id: 'U01', name: '巡检一号', model: '行业多旋翼 M350 级（演示）', category: '行业级',
        sn: 'DEMO-RID-U01-8A2K', ridSupported: true, ridRegistered: true, ridEnabled: true,
        ridOnline: true, ridSignal: 98, firmware: '正常', firmwareNote: '固件已是最新（演示）',
        maxAltM: 120, maxWindLevel: 7, minVisibilityKm: 3, enduranceMin: 55, maxRadiusKm: 15,
        batteryPct: 92, insuranceValidUntil: '2027-06-30', status: '在线', base: '郑东新区机库',
      },
      {
        id: 'U02', name: '测绘二号', model: '行业四旋翼 M30 级（演示）', category: '行业级',
        sn: 'DEMO-RID-U02-5B7M', ridSupported: true, ridRegistered: true, ridEnabled: true,
        ridOnline: true, ridSignal: 95, firmware: '正常', firmwareNote: '固件已是最新（演示）',
        maxAltM: 120, maxWindLevel: 7, minVisibilityKm: 3, enduranceMin: 45, maxRadiusKm: 12,
        batteryPct: 86, insuranceValidUntil: '2027-04-30', status: '在线', base: '郑东新区机库',
      },
      {
        id: 'U03', name: '应急三号', model: '行业四旋翼 M30 级（演示）', category: '行业级',
        sn: 'DEMO-RID-U03-2C9Q', ridSupported: true, ridRegistered: true, ridEnabled: true,
        ridOnline: true, ridSignal: 97, firmware: '正常', firmwareNote: '固件已是最新（演示）',
        maxAltM: 120, maxWindLevel: 7, minVisibilityKm: 3, enduranceMin: 45, maxRadiusKm: 12,
        batteryPct: 88, insuranceValidUntil: '2027-07-31', status: '在线', base: '黄河前置备勤点',
      },
      {
        id: 'U04', name: '巡检四号', model: '轻型四旋翼（演示）', category: '轻型行业机',
        sn: 'DEMO-RID-U04-6E1R', ridSupported: true, ridRegistered: true, ridEnabled: true,
        ridOnline: false, ridSignal: 0, firmware: '正常', firmwareNote: 'RID 广播模块信号丢失（模拟）',
        maxAltM: 120, maxWindLevel: 6, minVisibilityKm: 4, enduranceMin: 38, maxRadiusKm: 8,
        batteryPct: 64, insuranceValidUntil: '2027-02-28', status: 'RID 离线', base: '郑东新区机库',
      },
      {
        id: 'U05', name: '测绘五号', model: '行业四旋翼 M30 级（演示）', category: '行业级',
        sn: 'DEMO-RID-U05-7H4D', ridSupported: true, ridRegistered: true, ridEnabled: true,
        ridOnline: true, ridSignal: 91, firmware: '版本偏旧', firmwareNote: '固件版本偏旧，建议起飞前升级（演示）',
        maxAltM: 120, maxWindLevel: 7, minVisibilityKm: 3, enduranceMin: 42, maxRadiusKm: 12,
        batteryPct: 78, insuranceValidUntil: '2027-02-28', status: '在线 · 固件提示', base: '经开区机库',
      },
      {
        id: 'U06', name: '备用六号', model: '行业四旋翼 M30 级（演示）', category: '行业级',
        sn: 'DEMO-RID-U06-9J3S', ridSupported: true, ridRegistered: true, ridEnabled: true,
        ridOnline: true, ridSignal: 93, firmware: '正常', firmwareNote: '固件已是最新（演示）',
        maxAltM: 120, maxWindLevel: 7, minVisibilityKm: 3, enduranceMin: 45, maxRadiusKm: 12,
        batteryPct: 100, insuranceValidUntil: '2027-04-30', status: '在线 · 可顶班', base: '郑东新区机库',
      },
    ],

    /* 企业飞手（演示）：P04 保险 2 天后到期 */
    pilots: [
      {
        id: 'P01', name: '王工', role: '电力巡检组长', licenseType: '超视距等级',
        licenseNo: 'DEMO-CAAC-001', licenseValidUntil: '2027-09-30', insuranceValidUntil: '2027-08-31',
        quals: ['电力巡检', '应急测绘', '城市巡查'], phone: '138****0001',
      },
      {
        id: 'P02', name: '李工', role: '巡检飞手', licenseType: '视距内等级',
        licenseNo: 'DEMO-CAAC-002', licenseValidUntil: '2027-03-31', insuranceValidUntil: '2027-03-20',
        quals: ['电力巡检', '城市巡查'], phone: '138****0002',
      },
      {
        id: 'P03', name: '张工', role: '应急测绘飞手', licenseType: '超视距等级',
        licenseNo: 'DEMO-CAAC-003', licenseValidUntil: '2027-01-31', insuranceValidUntil: '2027-02-28',
        quals: ['应急测绘', '电力巡检'], phone: '138****0003',
      },
      {
        id: 'P04', name: '赵工', role: '巡检飞手', licenseType: '视距内等级',
        licenseNo: 'DEMO-CAAC-004', licenseValidUntil: '2027-05-31', insuranceValidUntil: '2026-12-22',
        quals: ['电力巡检'], phone: '138****0004',
      },
      {
        id: 'P05', name: '陈工', role: '应急救援组长', licenseType: '超视距等级',
        licenseNo: 'DEMO-CAAC-005', licenseValidUntil: '2027-06-30', insuranceValidUntil: '2027-07-31',
        quals: ['应急测绘', '电力巡检', '城市巡查'], phone: '138****0005',
      },
    ],

    /* 企业演示日任务（基线）：待预审 / 已排期 / 待优化 */
    enterpriseTasks: [
      {
        id: 'E-01', title: '220kV 输电通道精细化巡检', type: 'inspection', typeLabel: '电力巡检',
        planKind: 'routine', priority: 'normal', requiredQual: '电力巡检',
        startMin: 540, endMin: 690, locationName: '郑东新区·众意西路输电通道（演示）',
        center: [113.745, 34.803], radiusKm: 0.6, altMinM: 60, altMaxM: 100,
        pilotId: 'P01', aircraftId: 'U01', status: '待报备', emergency: false,
        description: '沿众意西路 220kV 线路对杆塔、绝缘子、通道环境进行精细化巡检（模拟任务）。',
      },
      {
        id: 'E-02', title: '龙湖变电站周边通道例行巡检', type: 'inspection', typeLabel: '电力巡检',
        planKind: 'routine', priority: 'normal', requiredQual: '电力巡检',
        startMin: 630, endMin: 720, locationName: '郑东新区·龙湖变电站周边（演示）',
        center: [113.790, 34.825], radiusKm: 0.5, altMinM: 30, altMaxM: 80,
        pilotId: 'P02', aircraftId: 'U04', status: '待报备', emergency: false,
        description: '对龙湖变电站周边输电通道及站外设备进行例行巡检（模拟任务）。',
      },
      {
        id: 'E-03', title: '内涝风险区正射影像采集（演练）', type: 'emergency_survey', typeLabel: '应急测绘',
        planKind: 'emergency', priority: 'high', requiredQual: '应急测绘',
        startMin: 600, endMin: 660, locationName: '郑东新区·如意湖东侧风险点（演练）',
        center: [113.736, 34.790], radiusKm: 0.8, altMinM: 80, altMaxM: 120,
        pilotId: 'P03', aircraftId: 'U02', status: '待报备', emergency: false,
        description: '模拟汛期内涝风险区正射影像采集，为排涝调度提供底图（演练任务）。',
      },
      {
        id: 'E-04', title: '黄河沿岸南岸防汛侦察（演练）', type: 'emergency_survey', typeLabel: '应急测绘',
        planKind: 'emergency', priority: 'high', requiredQual: '应急测绘',
        startMin: 780, endMin: 870, locationName: '黄河风景名胜区南岸（演练）',
        center: [113.670, 34.870], radiusKm: 0.9, altMinM: 80, altMaxM: 120,
        pilotId: 'P05', aircraftId: 'U03', status: '已排期', emergency: false,
        description: '模拟黄河沿岸水位、堤防与滩区灾情侦察，为应急指挥提供实时画面（演练任务）。',
      },
      {
        id: 'E-05', title: '经开区输电通道例行巡检', type: 'inspection', typeLabel: '电力巡检',
        planKind: 'routine', priority: 'normal', requiredQual: '电力巡检',
        startMin: 840, endMin: 930, locationName: '经开区·航海东路输电通道（演示）',
        center: [113.770, 34.720], radiusKm: 0.7, altMinM: 50, altMaxM: 100,
        pilotId: 'P04', aircraftId: 'U05', status: '待报备', emergency: false,
        description: '对经开区航海东路沿线输电通道开展例行巡检（模拟任务）。',
      },
      {
        id: 'E-06', title: '郑州东站周边秩序巡查（演练）', type: 'city', typeLabel: '城市巡查',
        planKind: 'routine', priority: 'normal', requiredQual: '城市巡查',
        startMin: 930, endMin: 990, locationName: '郑州东站东广场外围（演练）',
        center: [113.785, 34.757], radiusKm: 0.5, altMinM: 40, altMaxM: 80,
        pilotId: 'P02', aircraftId: 'U01', status: '待优化', emergency: false,
        description: '模拟郑州东站周边人流、秩序与市政设施巡查（演练任务）。',
      },
      {
        id: 'E-07', title: '龙子湖校区外环配电线路巡检', type: 'inspection', typeLabel: '电力巡检',
        planKind: 'routine', priority: 'normal', requiredQual: '电力巡检',
        startMin: 510, endMin: 570, locationName: '龙子湖高校园区外环（演示）',
        center: [113.793, 34.800], radiusKm: 0.4, altMinM: 30, altMaxM: 60,
        pilotId: 'P05', aircraftId: 'U06', status: '已排期', emergency: false,
        description: '对龙子湖高校园区外环配电线路进行精细化巡检（模拟任务）。',
      },
    ],

    /* 应急演练一键出动模板 */
    emergencyDrill: {
      id: 'E-08',
      title: '黄河沿岸南岸防汛应急测绘（演练）',
      type: 'emergency_survey', typeLabel: '应急测绘',
      planKind: 'emergency', priority: 'emergency', requiredQual: '应急测绘',
      startMin: 705, endMin: 765, durationMin: 60, earliestStartMin: 705,
      locationName: '黄河风景名胜区南岸·险工段（演练）',
      center: [113.670, 34.870], radiusKm: 0.6, altMinM: 60, altMaxM: 100,
      pilotId: null, aircraftId: null, status: '待出动', emergency: true,
      description: '模拟汛期突发险情：应急指挥部要求 1 小时内完成险工段正射影像与堤防巡查，为抢险处置提供第一手底图（演练）。',
    },

    /* 个人飞手演示点位 */
    personalPresets: [
      {
        id: 'ruyi', name: '郑东新区·如意湖文化广场', short: '如意湖', center: [113.736, 34.790],
        tag: '城市地标 · 周末人群密集', radiusKm: 0.45,
      },
      {
        id: 'longzi', name: '龙子湖高校园区', short: '龙子湖', center: [113.776, 34.802],
        tag: '高校校区 · 人员密集', radiusKm: 0.45,
      },
      {
        id: 'east', name: '郑州东站周边', short: '郑州东站', center: [113.785, 34.757],
        tag: '铁路枢纽 · 重点管控', radiusKm: 0.45,
      },
      {
        id: 'yellow', name: '黄河风景名胜区南岸', short: '黄河景区', center: [113.670, 34.870],
        tag: '开阔水域 · 景区', radiusKm: 0.45,
      },
    ],

    defaultPersonalPlan: {
      taskKind: '个人娱乐',
      purpose: '周末城市航拍（演示）',
      presetId: 'ruyi',
      locationName: '郑东新区·如意湖文化广场',
      center: [113.736, 34.790],
      radiusKm: 0.45,
      date: '2026-12-20',
      startMin: 540,          // 09:00
      endMin: 1140,           // 19:00（对应真实案例中过长的申请时段）
      altMaxM: 150,
      aircraftId: 'mini4pro',
      ridEnabled: false,
      ridOnline: false,
      emergencyPlan: true,
      pilotId: 'P-PERSONAL',
      note: '周六想拍如意湖全景，计划全天都申报（演示输入）',
    },

    /* 个人版地点搜索索引（郑州主城区示意坐标，非测绘/非实时 POI；支持多关键词与别名） */
    personalPlaces: [
      { id: 'ruyi', name: '如意湖文化广场', address: '郑东新区 CBD · 湖景/地标', center: [113.736, 34.790], aliases: ['如意湖', '文化广场', '大玉米', '郑东新区'] },
      { id: 'cbd-expo', name: '郑州国际会展中心', address: '郑东新区 CBD · 展馆', center: [113.741, 34.787], aliases: ['会展中心', '郑交会', '国际会展'] },
      { id: 'cbd-tower', name: '千玺广场（大玉米）', address: '郑东新区 CBD · 地标', center: [113.7405, 34.786], aliases: ['千玺广场', '大玉米', '绿地中心', '玉米楼'] },
      { id: 'cbd-art', name: '河南艺术中心', address: '郑东新区 CBD · 文化场馆', center: [113.742, 34.789], aliases: ['艺术中心', '河南艺术'] },
      { id: 'zzforest', name: '郑州之林', address: '郑东新区 · 城市公园', center: [113.735, 34.774], aliases: ['郑州之林公园', '之林'] },
      { id: 'longhu-park', name: '龙湖公园', address: '郑东新区 · 龙湖水域', center: [113.754, 34.806], aliases: ['龙湖', '北龙湖', '龙湖水域'] },
      { id: 'longhu-wetland', name: '北龙湖湿地公园', address: '郑东新区 · 湿地公园', center: [113.758, 34.812], aliases: ['北龙湖', '湿地公园'] },
      { id: 'longzihu', name: '龙子湖高校园区', address: '郑东新区 · 高校', center: [113.776, 34.802], aliases: ['龙子湖', '高校园区', '大学城'] },
      { id: 'zua', name: '郑州航空工业管理学院（龙子湖校区）', address: '郑东新区 · 高校', center: [113.780, 34.800], aliases: ['郑航', '航院', '郑州航院', '郑航龙子湖', '郑州航空工业管理学院'] },
      { id: 'henau', name: '河南农业大学（龙子湖校区）', address: '郑东新区 · 高校', center: [113.786, 34.798], aliases: ['河南农大', '农大', '河南农业大学'] },
      { id: 'ncwu', name: '华北水利水电大学（龙子湖校区）', address: '郑东新区 · 高校', center: [113.770, 34.795], aliases: ['华水', '华北水院', '华北水利水电大学'] },
      { id: 'zzd', name: '郑州东站', address: '郑东新区 · 铁路枢纽', center: [113.773, 34.758], aliases: ['东站', '高铁站', '郑州东'] },
      { id: 'zzd-east', name: '郑州东站东广场', address: '郑东新区 · 站前广场', center: [113.778, 34.757], aliases: ['东广场', '东站东广场'] },
      { id: 'sports-park', name: '郑东新区市民体育公园', address: '郑东新区 · 运动公园', center: [113.752, 34.760], aliases: ['体育公园', '市民体育公园'] },
      { id: 'jicheng', name: '祭城', address: '郑东新区 · 街区', center: [113.764, 34.772], aliases: ['祭城社区', '祭城街道'] },
      { id: 'putian', name: '圃田', address: '郑东新区 · 街区', center: [113.803, 34.755], aliases: ['圃田乡', '圃田商业'] },
      { id: 'jialu', name: '贾鲁河', address: '郑东新区 · 水系', center: [113.742, 34.818], aliases: ['贾鲁河公园', '贾鲁河畔'] },
      { id: 'yellow', name: '黄河风景名胜区南岸', address: '惠济区 · 黄河/景区', center: [113.670, 34.870], aliases: ['黄河', '黄河景区', '南岸', '黄河风景名胜区'] },
      { id: 'zzstation', name: '郑州站', address: '二七区 · 铁路枢纽', center: [113.662, 34.752], aliases: ['郑州火车站', '火车站'] },
      { id: 'erqi', name: '二七广场', address: '二七区 · 商圈', center: [113.665, 34.758], aliases: ['二七塔', '二七纪念塔', '德化街', '二七'] },
      { id: 'museum', name: '河南博物院', address: '金水区 · 文化场馆', center: [113.674, 34.786], aliases: ['博物院', '河南省博物院'] },
      { id: 'zijingshan', name: '紫荆山公园', address: '金水区 · 公园/商圈', center: [113.688, 34.764], aliases: ['紫荆山', '紫荆山广场'] },
      { id: 'people-park', name: '人民公园', address: '金水区 · 城市公园', center: [113.663, 34.767], aliases: ['郑州人民公园'] },
      { id: 'bishagang', name: '碧沙岗公园', address: '中原区 · 城市公园', center: [113.631, 34.756], aliases: ['碧沙岗'] },
      { id: 'zzu', name: '郑州大学（南校区）', address: '二七区 · 高校（示意）', center: [113.638, 34.742], aliases: ['郑大', '郑州大学', '郑大南校区'] },
      { id: 'fortune-tower', name: '中原福塔', address: '管城区 · 地标', center: [113.725, 34.722], aliases: ['福塔', '河南广播电视塔'] },
      { id: 'shangdu-park', name: '郑州商都遗址公园', address: '管城区 · 遗址公园', center: [113.687, 34.748], aliases: ['商都遗址', '商代都城', '商都公园'] },
      { id: 'confucius-temple', name: '郑州文庙', address: '管城区 · 文化古迹', center: [113.688, 34.751], aliases: ['文庙', '郑州孔庙'] },
      { id: 'century-park', name: '郑州世纪欢乐园', address: '管城区 · 游乐场', center: [113.725, 34.731], aliases: ['世纪欢乐园'] },
      { id: 'etdz-square', name: '经开区中心广场', address: '经开区 · 城市广场', center: [113.784, 34.724], aliases: ['经开区', '经开广场', '中心广场'] },
      { id: 'jinshui-road', name: '金水东路（沿线）', address: '郑东新区 · 主干道', center: [113.780, 34.790], aliases: ['金水东路', '金水东路沿线'] },
      { id: 'zhongzhou-road', name: '中州大道（沿线）', address: '金水区/郑东新区 · 主干道', center: [113.725, 34.760], aliases: ['中州大道', '中州大道沿线'] },
      { id: 'dongfeng-canal', name: '东风渠（沿线）', address: '金水区 · 水系', center: [113.700, 34.802], aliases: ['东风渠', '东风渠公园', '东风渠畔'] },
      { id: 'zzuli', name: '郑州轻工业大学（东风校区）', address: '金水区 · 高校', center: [113.674, 34.805], aliases: ['郑州轻工业大学', '轻大', '郑轻', '郑州轻院'] },
    ],

    /* 复现真实痛点的脱敏摘要（来自用户提供的 UOM 记录截图） */
    realCases: [
      { tail: '9404', submitted: '2026-11-06', kind: '个人娱乐', flightWindow: '11-08 09:00–19:00（10 小时）', result: '不予批准', opinion: '个人飞行请在适飞空域…' },
      { tail: '0417', submitted: '2026-09-12', kind: '个人娱乐', flightWindow: '09-13 08:00–21:29（13.5 小时）', result: '不予批准', opinion: '空域冲突' },
      { tail: '3117', submitted: '2026-09-08', kind: '个人娱乐', flightWindow: '未完整显示', result: '不予批准', opinion: '未完整显示' },
    ],

    /* 个性化标签 */
    typeMeta: {
      inspection: { label: '电力巡检', color: 'teal', icon: 'zap' },
      emergency_survey: { label: '应急测绘', color: 'orange', icon: 'alert' },
      city: { label: '城市巡查', color: 'blue', icon: 'building' },
    },
  };

  ZFT.DATA = DATA;
  if (typeof module !== 'undefined' && module.exports) module.exports = DATA;
})(typeof window !== 'undefined' ? window : globalThis);
