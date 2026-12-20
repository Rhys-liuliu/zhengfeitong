/*
 * 郑飞通 · 交互原型主程序
 * 纯原生 JS 单页应用：无外部资源依赖，可本地双击或部署 GitHub Pages。
 */
(function () {
  'use strict';
  const DATA = window.ZFT.DATA;
  const E = window.ZFT.engine;
  const AI = window.ZFT.ai;
  const appEl = document.getElementById('app');
  const modalEl = document.getElementById('modal-root');
  const toastEl = document.getElementById('toast-root');

  /* ============================================================
     0. 工具函数与图标
     ============================================================ */
  const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pad2 = (n) => String(n).padStart(2, '0');

  /* ---------- 实时天气（Open-Meteo 郑州当前实况 + 演示预报兜底） ---------- */
  const WEATHER_URL = 'https://api.open-meteo.com/v1/forecast?latitude=34.7466&longitude=113.6254&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,wind_gusts_10m&hourly=temperature_2m,relative_humidity_2m,precipitation,weather_code,visibility,wind_speed_10m,wind_gusts_10m&timezone=Asia%2FShanghai&forecast_days=2&wind_speed_unit=ms';
  let weatherFetching = false;
  let weatherTimer = null;
  function msToBeaufort(ms) {
    const thresholds = [0.3, 1.6, 3.4, 5.5, 8.0, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7];
    for (let i = 0; i < thresholds.length; i++) if (ms < thresholds[i]) return i;
    return 12;
  }
  function wmoText(code) {
    if (code === 0) return '晴';
    if (code === 1 || code === 2) return code === 1 ? '晴间少云' : '多云';
    if (code === 3) return '阴';
    if (code === 45 || code === 48) return '雾';
    if ([51, 53, 55, 56, 57].includes(code)) return '毛毛雨';
    if ([61, 63, 65, 66, 67].includes(code)) return '雨';
    if ([71, 73, 75, 77].includes(code)) return '雪';
    if ([80, 81, 82].includes(code)) return '阵雨';
    if ([85, 86].includes(code)) return '阵雪';
    if ([95, 96, 99].includes(code)) return '雷雨';
    return '多云';
  }
  function weatherSummaryHtml() {
    const lw = DATA.weather.live;
    if (lw) {
      return `<span class="weather-dot"></span><b>实时天气</b> ${esc(lw.clock)} · ${esc(lw.condition)} ${lw.tempC}℃ · ${lw.windLevel} 级风（阵风 ${lw.gustLevel} 级）· 能见度 ${lw.visibilityKm} km`;
    }
    const fallback = DATA.weather.slots.find((s) => s.hour === 12) || DATA.weather.slots[0];
    return `12:00 模拟气象：${fallback.tempC}℃ / ${fallback.windLevel} 级风 / 能见度 ${fallback.visibilityKm} km（离线演示）`;
  }
  function weatherTitleText() {
    const lw = DATA.weather.live;
    if (lw) return `数据来源：${lw.source} · 郑州 · ${lw.updatedLabel} 更新；当前小时实况已同步到预检，其余时段为演示预报；仅作演示参考`;
    return '实时天气暂不可用（离线或网络受限），当前显示演示气象切片';
  }
  function updateWeatherDom() {
    const txt = document.getElementById('map-weather-text');
    if (txt) txt.innerHTML = weatherSummaryHtml();
    const line = document.getElementById('map-weather-line');
    if (line) line.title = weatherTitleText();
  }
  async function fetchLiveWeather() {
    if (weatherFetching || typeof fetch !== 'function') return;
    weatherFetching = true;
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = setTimeout(() => { if (ctrl) ctrl.abort(); }, 6000);
    try {
      const res = await fetch(WEATHER_URL, { signal: ctrl ? ctrl.signal : undefined, cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      const cur = data.current;
      if (!cur || cur.temperature_2m == null || cur.wind_speed_10m == null) throw new Error('empty current weather');
      const hourly = data.hourly || {};
      const timeList = Array.isArray(hourly.time) ? hourly.time : [];
      let idx = timeList.findIndex((t) => String(t).slice(0, 13) === String(cur.time).slice(0, 13));
      if (idx < 0) idx = timeList.findIndex((t) => String(t).startsWith(String(cur.time).slice(0, 11)));
      const visM = idx >= 0 && hourly.visibility && Number.isFinite(Number(hourly.visibility[idx])) ? Number(hourly.visibility[idx]) : 10000;
      const windMs = Math.max(0, Number(cur.wind_speed_10m) || 0);
      const gustMs = Math.max(windMs, Number(cur.wind_gusts_10m) || 0);
      const windLevel = msToBeaufort(windMs), gustLevel = msToBeaufort(gustMs);
      const hour = parseInt(String(cur.time).slice(11, 13), 10);
      const live = {
        place: '郑州', source: 'Open-Meteo', time: cur.time, clock: String(cur.time).slice(11, 16),
        updatedLabel: String(cur.time).slice(5, 16).replace('T', ' '), tempC: Math.round(Number(cur.temperature_2m)),
        condition: wmoText(Number(cur.weather_code)), windMs: +windMs.toFixed(1), windLevel, gustMs: +gustMs.toFixed(1), gustLevel,
        visibilityKm: Math.max(0.1, +(visM / 1000).toFixed(1)), humidity: cur.relative_humidity_2m,
        precipMm: Number(cur.precipitation) || 0, weatherCode: Number(cur.weather_code),
      };
      DATA.weather.live = live;
      const slot = DATA.weather.slots.find((s) => s.hour === hour);
      if (slot) {
        Object.assign(slot, {
          tempC: live.tempC, windLevel: live.windLevel, windMs: live.windMs, gustLevel: live.gustLevel, gustMs: live.gustMs,
          visibilityKm: live.visibilityKm, precip: live.precipMm > 0 ? `${live.precipMm} mm` : '无', condition: live.condition, live: true,
        });
      }
      updateWeatherDom();
    } catch (err) {
      // 断网、超时或接口异常：自动保留演示气象切片，不阻断演示，也不记录 console error
    } finally {
      clearTimeout(timer);
      weatherFetching = false;
    }
  }

  const ICON_PATHS = {
    dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    alert: '<path d="m21.7 18-8-14a2 2 0 0 0-3.4 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3Z"/><path d="M12 9v4M12 17h.01"/>',
    alertCircle: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>',
    fileCheck: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><path d="m9 15 2 2 4-4"/>',
    fileText: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h6"/>',
    drone: '<circle cx="5" cy="5" r="2.5"/><circle cx="19" cy="5" r="2.5"/><circle cx="5" cy="19" r="2.5"/><circle cx="19" cy="19" r="2.5"/><path d="M7 7l3 3m7-3-3 3M7 17l3-3m7 3-3-3"/><rect x="10" y="10" width="4" height="4" rx="1"/>',
    radio: '<circle cx="12" cy="12" r="2"/><path d="M16.2 7.8a6 6 0 0 1 0 8.4M7.8 16.2a6 6 0 0 1 0-8.4M19.1 4.9a10 10 0 0 1 0 14.2M4.9 19.1a10 10 0 0 1 0-14.2"/>',
    ledger: '<path d="M4 4a2 2 0 0 1 2-2h13v20H6a2 2 0 0 1-2-2Z"/><path d="M8 6h7M8 10h7M8 14h4"/>',
    settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2Z"/><circle cx="12" cy="12" r="3"/>',
    sparkles: '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/><path d="M5 3v4M3 5h4M19 17v4M17 19h4"/>',
    shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1Z"/><path d="m9 12 2 2 4-4"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    checkCircle: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    xCircle: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/>',
    arrowRight: '<path d="M5 12h14M12 5l7 7-7 7"/>',
    chevronRight: '<path d="m9 18 6-6-6-6"/>',
    play: '<path d="m6 3 14 9-14 9Z"/>',
    stop: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5M21 12a9 9 0 0 1-15 6.7L3 16M3 21v-5h5"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    mapPin: '<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    wind: '<path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2M9.6 4.6A2 2 0 1 1 11 8H2M12.6 19.4A2 2 0 1 0 14 16H2"/>',
    route: '<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h8a4 4 0 0 0 0-8H8a4 4 0 0 1 0-8h8"/>',
    layers: '<path d="m12 2 10 5-10 5L2 7Z"/><path d="m2 12 10 5 10-5M2 17l10 5 10-5"/>',
    crosshair: '<circle cx="12" cy="12" r="10"/><path d="M22 12h-4M6 12H2M12 6V2M12 22v-4"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
    wifi: '<path d="M5 12.55a11 11 0 0 1 14.08 0M1.42 9a16 16 0 0 1 21.16 0M8.53 16.11a6 6 0 0 1 6.95 0M12 20h.01"/>',
    wifiOff: '<path d="M12 20h.01M8.5 16.11a6 6 0 0 1 6.95 0M5 12.55a11 11 0 0 1 3.5-2.45M15.5 10.1A11 11 0 0 1 19 12.55M2 2l20 20M1.42 9a16 16 0 0 1 4.8-3.2M10.4 5.1A16 16 0 0 1 22.58 9"/>',
    battery: '<rect x="2" y="7" width="18" height="10" rx="2"/><path d="M22 11v2M6 11v2"/>',
    zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9Z"/>',
    building: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M16 6h.01M12 6h.01M12 10h.01M16 10h.01M8 10h.01M8 14h.01M12 14h.01M16 14h.01"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M2 14h4M10 8h4M18 16h4"/>',
    activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
    external: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z"/>',
    target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    flag: '<path d="M4 22V4c4-4 8 4 15 0v11c-7 4-11-4-15 0"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10"/>',
    cpu: '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3"/>',
    cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
    clipboard: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 12h6M9 16h4"/>',
    compass: '<circle cx="12" cy="12" r="10"/><path d="m16.24 7.76-2.12 6.36-6.36 2.12 2.12-6.36Z"/>',
    tool: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76Z"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
    signal: '<path d="M2 20h.01M7 20v-4M12 20v-8M17 20V8M22 20V4"/>',
    radar: '<circle cx="12" cy="12" r="2"/><path d="M12 2a10 10 0 1 0 10 10"/><path d="M12 7a5 5 0 1 0 5 5"/><path d="M12 12 19 5"/>',
  };
  function icon(name, size = 16, cls = '') {
    const s = size || 16;
    return `<svg class="icon ${cls}" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ICON_PATHS.info}</svg>`;
  }
  function brandMark(size = 26) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 48 48" fill="none" aria-hidden="true"><path d="M24 4 40 10v11c0 10.5-6.7 17.7-16 23C14.7 38.7 8 31.5 8 21V10Z" fill="rgba(45,212,191,.14)" stroke="#62e4d6" stroke-width="1.7"/><path d="m15.5 29 8.5-17 8.5 17-8.5-4.4Z" fill="#60e3d5"/><circle cx="24" cy="24" r="2.3" fill="#0b1f33"/><path d="M11 34.5c8.6-3.3 17.4-3.3 26 0" stroke="#60e3d5" stroke-width="1.2" stroke-linecap="round" opacity=".55"/></svg>`;
  }

  function downloadText(filename, text, mime = 'text/plain;charset=utf-8') {
    const blob = new Blob(['\ufeff' + text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 400);
  }
  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
    } catch (e) { /* fallback */ }
    try {
      const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok;
    } catch (e) { return false; }
  }
  function toast(msg, type = 'info') {
    const div = document.createElement('div');
    div.className = 'toast ' + type;
    div.innerHTML = (type === 'error' ? icon('alertCircle', 16) : type === 'success' ? icon('checkCircle', 16) : icon('sparkles', 16)) + `<span>${esc(msg)}</span>`;
    toastEl.appendChild(div);
    setTimeout(() => { div.style.opacity = '0'; div.style.transform = 'translateY(8px)'; div.style.transition = 'all .25s'; setTimeout(() => div.remove(), 280); }, 3600);
  }
  function statusClass(status) {
    if (/已排期|预审通过|已归档|全程|在线/.test(status)) return 'green';
    if (/已优化/.test(status)) return 'blue';
    if (/应急|待出动|应急待排/.test(status)) return 'orange';
    if (/待优化|待报备|临期/.test(status)) return 'amber';
    if (/离线|阻断|不符/.test(status)) return 'red';
    return 'gray';
  }

  /* ============================================================
     1. 全局状态
     ============================================================ */
  const RECORDS_KEY = 'zft_records_v1';
  function loadRecords() {
    try { const raw = localStorage.getItem(RECORDS_KEY); if (raw) return JSON.parse(raw); } catch (e) { /* ignore */ }
    return [];
  }
  function saveRecords(records) {
    try { localStorage.setItem(RECORDS_KEY, JSON.stringify(records)); } catch (e) { /* ignore */ }
  }

  const LEDGER_SEED = [
    { id: 'LED-20261220-03', date: '2026-12-20', time: '08:30–09:30', task: '龙子湖校区外环配电线路巡检', pilot: '陈工', aircraft: '备用六号', rid: '全程在线', risk: '低风险', status: '已归档', source: '企业端' },
    { id: 'LED-20261219-07', date: '2026-12-19', time: '14:00–15:10', task: '经开区输电通道例行巡检', pilot: '王工', aircraft: '巡检一号', rid: '全程在线', risk: '低风险', status: '已归档', source: '企业端' },
    { id: 'LED-20261218-02', date: '2026-12-18', time: '10:15–11:00', task: '如意湖周边城市影像采集（演示）', pilot: '小郑', aircraft: 'Mini 4 Pro', rid: '全程在线', risk: '低风险', status: '已归档', source: '个人端' },
  ];

  function defaultPersonalState() {
    const plan = clone(DATA.defaultPersonalPlan);
    return {
      plan,
      layers: { zones: true, tfrs: true, tasks: true, density: true },
      mapView: { k: 1, tx: 0, ty: 0 },
      opt: null,
      adopted: false,
      lastAdoption: null,
      tab: 'diagnosis',
      scanning: false,
      ridScan: null,
      ridTick: 0,
      materialGenerated: false,
      materialText: '',
      submission: { stage: 0, demoNo: '' },
      flight: { active: false, tick: 0, done: false },
      aiSummary: null,
      nluSummary: '',
      copilotLog: [],
      locSearch: { results: null, message: '', customOpen: false },
    };
  }

  const state = {
    mode: 'personal',
    modal: null,
    aiConfig: AI.getConfig(),
    personal: defaultPersonalState(),
    enterprise: {
      section: 'overview',
      tasks: E.cloneTasks(DATA.enterpriseTasks),
      optimization: null,
      coordinatedTasks: null,
      emergencyOpen: false,
      ridSelected: 'U03',
      ridTick: 0,
      ridSim: { aircraftId: null, until: 0 },
      ridExtraAlerts: [],
      filter: 'all',
      aiSummary: null,
      copilotLog: [],
    },
    records: loadRecords(),
    ledger: LEDGER_SEED.slice(),
    modalSettings: { testing: false, testResult: null },
  };
  state.enterprise.coordinatedTasks = E.optimizeEnterpriseSchedule(E.cloneTasks(DATA.enterpriseTasks)).tasks;

  let flightTimer = null;
  let ridTimer = null;
  let emergencyRunId = 0;
  let emergencyTimeouts = [];
  let personalEnhanceToken = 0;
  let enterpriseEnhanceToken = 0;

  function activeCoordinatedTasks() { return state.enterprise.coordinatedTasks || DATA.enterpriseTasks; }
  function activePersonalEvaluation() {
    return buildEvaluation(state.personal.plan);
  }
  function buildEvaluation(plan) {
    const task = E.buildPersonalTask(plan);
    const issues = E.detectConflicts(task, { tasks: activeCoordinatedTasks() });
    const score = E.scoreIssues(issues);
    const verdict = E.verdict(score, issues);
    const review = E.materialReview(task, issues);
    return { plan, task, issues, score, verdict, review };
  }
  function withReview(after) {
    if (!after) return null;
    return Object.assign({}, after, { review: E.materialReview(after.task, after.issues) });
  }

  /* ============================================================
     2. 地图 SVG 渲染
     ============================================================ */
  const MAP_W = 900, MAP_H = 720, MAP_PAD = 20;
  function project(coord) {
    const b = DATA.map.bbox;
    return {
      x: MAP_PAD + ((coord[0] - b.minLon) / (b.maxLon - b.minLon)) * (MAP_W - MAP_PAD * 2),
      y: MAP_PAD + ((b.maxLat - coord[1]) / (b.maxLat - b.minLat)) * (MAP_H - MAP_PAD * 2),
    };
  }
  function unproject(x, y) {
    const b = DATA.map.bbox;
    return [
      b.minLon + ((x - MAP_PAD) / (MAP_W - MAP_PAD * 2)) * (b.maxLon - b.minLon),
      b.maxLat - ((y - MAP_PAD) / (MAP_H - MAP_PAD * 2)) * (b.maxLat - b.minLat),
    ];
  }
  const MAP_MIN_K = 0.8, MAP_MAX_K = 6;
  function defaultMapView() { return { k: 1, tx: 0, ty: 0 }; }
  function clampMapView(v) {
    const k = clamp(v.k || 1, MAP_MIN_K, MAP_MAX_K);
    const w = MAP_W * k, h = MAP_H * k;
    let tx = v.tx || 0, ty = v.ty || 0;
    tx = w <= MAP_W ? (MAP_W - w) / 2 : clamp(tx, MAP_W - w, 0);
    ty = h <= MAP_H ? (MAP_H - h) / 2 : clamp(ty, MAP_H - h, 0);
    return { k, tx, ty };
  }
  function mapViewFor(center, k) {
    const q = project(center);
    const kk = clamp(k || 1.7, MAP_MIN_K, MAP_MAX_K);
    return clampMapView({ k: kk, tx: MAP_W / 2 - q.x * kk, ty: MAP_H / 2 - q.y * kk });
  }
  function zoomMapAt(sx, sy, factor) {
    const p = state.personal; const old = p.mapView || defaultMapView();
    const nk = clamp(old.k * factor, MAP_MIN_K, MAP_MAX_K);
    const f = nk / old.k;
    p.mapView = clampMapView({ k: nk, tx: sx - (sx - old.tx) * f, ty: sy - (sy - old.ty) * f });
    applyMapViewDom();
  }
  function applyMapViewDom() {
    const v = state.personal.mapView || defaultMapView();
    const svg = document.getElementById('personal-map-svg'); if (!svg) return;
    svg.classList.toggle('zoomed', v.k > 1.8);
    const vp = svg.querySelector('#personal-map-viewport');
    if (vp) vp.setAttribute('transform', `translate(${v.tx.toFixed(2)} ${v.ty.toFixed(2)}) scale(${v.k.toFixed(4)})`);
    const planLabel = svg.querySelector('.map-plan-label');
    if (planLabel) {
      const px = parseFloat(planLabel.dataset.px), py = parseFloat(planLabel.dataset.py), pr = parseFloat(planLabel.dataset.r);
      const ls = 1 / Math.max(1, v.k * 0.72);
      planLabel.setAttribute('transform', `translate(${px.toFixed(1)},${(py + pr + 21 * ls).toFixed(1)}) scale(${ls.toFixed(3)}) translate(-98,0)`);
    }
    const lvl = document.getElementById('map-zoom-level'); if (lvl) lvl.textContent = `${Math.round(v.k * 100)}%`;
    const lab = svg.querySelector('#map-scale-label');
    if (lab) { const km = 2 / v.k; lab.textContent = km >= 1 ? `${km.toFixed(1)} km` : `${Math.round(km * 1000)} m`; }
  }
  function pts(points) { return points.map((p) => { const q = project(p); return `${q.x.toFixed(1)},${q.y.toFixed(1)}`; }).join(' '); }
  const ZONE_COLOR = { inspection: '#0fa6a6', emergency_survey: '#ef7623', city: '#1d9bd1', personal: '#0b8e98' };
  function svgText(x, y, text, cls, extra = '') { return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" class="${cls}" ${extra}>${esc(text)}</text>`; }
  // 在线高德地图瓦片层（style=8 标准道路图）；离线时瓦片加载失败会自动露出下方离线示意底图
  const AMAP_TILE_Z = 14;
  function lonLatToTile(lon, lat, z) {
    const n = 2 ** z;
    const latRad = (lat * Math.PI) / 180;
    return [
      Math.floor(((lon + 180) / 360) * n),
      Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n),
    ];
  }
  function tileBoundsLonLat(x, y, z) {
    const n = 2 ** z;
    const lonL = (x / n) * 360 - 180, lonR = ((x + 1) / n) * 360 - 180;
    const latT = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
    const latB = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 1)) / n))) * 180) / Math.PI;
    return [lonL, latT, lonR, latB];
  }
  function amapTileLayerHtml() {
    const b = DATA.map.bbox, z = AMAP_TILE_Z;
    const [xw, yn] = lonLatToTile(b.minLon, b.maxLat, z);
    const [xe, ys] = lonLatToTile(b.maxLon, b.minLat, z);
    const imgs = [];
    for (let x = xw - 1; x <= xe + 1; x++) {
      for (let y = yn - 1; y <= ys + 1; y++) {
        const [lonL, latT, lonR, latB] = tileBoundsLonLat(x, y, z);
        const tl = project([lonL, latT]), br = project([lonR, latB]);
        if (br.x < 0 || tl.x > MAP_W || br.y < 0 || tl.y > MAP_H) continue;
        const sub = ((x + y) % 4) + 1;
        const href = `https://webrd0${sub}.is.autonavi.com/appmaptile?lang=zh_cn&amp;size=1&amp;scale=1&amp;style=8&amp;x=${x}&amp;y=${y}&amp;z=${z}`;
        imgs.push(`<image href="${href}" x="${(tl.x - 0.25).toFixed(2)}" y="${(tl.y - 0.25).toFixed(2)}" width="${(br.x - tl.x + 0.5).toFixed(2)}" height="${(br.y - tl.y + 0.5).toFixed(2)}" preserveAspectRatio="none" pointer-events="none"/>`);
      }
    }
    return `<g id="personal-amap-layer" class="amap-tile-layer" pointer-events="none" aria-hidden="true">${imgs.join('')}</g>`;
  }

  function buildMapSvg(opts) {
    // opts: {layers, tasks, plan, evaluation, enterpriseIssues, showTasks, flightFrame, now}
    const layers = opts.layers || { zones: true, tfrs: true, tasks: true, density: true };
    const parts = [];
    parts.push(`<defs>
      <linearGradient id="zftMapBg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e9f4f6"/><stop offset=".55" stop-color="#dfeef2"/><stop offset="1" stop-color="#d5e8ef"/></linearGradient>
      <pattern id="zftHatchRed" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" stroke="#df4b4f" stroke-opacity=".28" stroke-width="2"/></pattern>
      <pattern id="zftHatchAmber" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" stroke="#e59a22" stroke-opacity=".24" stroke-width="2"/></pattern>
      <pattern id="zftHatchOrange" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><line x1="0" y1="0" x2="0" y2="8" stroke="#e97123" stroke-opacity=".32" stroke-width="2"/></pattern>
      <filter id="zftBlur"><feGaussianBlur stdDeviation="6"/></filter>
      <filter id="zftShadow"><feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#0b1f33" flood-opacity=".22"/></filter>
    </defs>`);
    parts.push(`<rect x="0" y="0" width="${MAP_W}" height="${MAP_H}" fill="url(#zftMapBg)"/>`);

    // 经纬网格
    for (let lon = 113.64; lon <= 113.88; lon += 0.04) {
      const a = project([lon, DATA.map.bbox.minLat]), b = project([lon, DATA.map.bbox.maxLat]);
      parts.push(`<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" class="map-grid-line"/>`);
    }
    for (let lat = 34.72; lat <= 34.86; lat += 0.04) {
      const a = project([DATA.map.bbox.minLon, lat]), b = project([DATA.map.bbox.maxLon, lat]);
      parts.push(`<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" class="map-grid-line"/>`);
    }

    // 示意片区
    const districts = [
      { name: '惠济区', pts: [[113.63, 34.882], [113.73, 34.884], [113.77, 34.862], [113.74, 34.839], [113.66, 34.838], [113.62, 34.855]], fill: 'rgba(160,205,205,.28)' },
      { name: '金水区', pts: [[113.645, 34.838], [113.74, 34.839], [113.77, 34.824], [113.742, 34.783], [113.675, 34.779], [113.638, 34.805]], fill: 'rgba(176,216,211,.34)' },
      { name: '郑东新区', pts: [[113.742, 34.839], [113.82, 34.848], [113.872, 34.809], [113.858, 34.756], [113.80, 34.748], [113.742, 34.783]], fill: 'rgba(190,225,222,.38)' },
      { name: '二七区', pts: [[113.62, 34.795], [113.675, 34.779], [113.708, 34.754], [113.688, 34.708], [113.624, 34.71], [113.62, 34.75]], fill: 'rgba(197,223,230,.36)' },
      { name: '管城回族区', pts: [[113.675, 34.779], [113.742, 34.783], [113.798, 34.748], [113.78, 34.704], [113.708, 34.70], [113.688, 34.728]], fill: 'rgba(182,219,228,.34)' },
      { name: '经开区', pts: [[113.75, 34.74], [113.80, 34.748], [113.875, 34.73], [113.87, 34.70], [113.76, 34.70]], fill: 'rgba(166,212,224,.32)' },
    ];
    districts.forEach((d) => parts.push(`<polygon points="${pts(d.pts)}" fill="${d.fill}" stroke="rgba(255,255,255,.7)" stroke-width="1.5"/>`));

    // 道路示意
    const roads = [
      { p: [[113.62, 34.808], [113.68, 34.804], [113.74, 34.798], [113.80, 34.79], [113.88, 34.782]], w: 4.5 },
      { p: [[113.62, 34.762], [113.70, 34.766], [113.77, 34.764], [113.88, 34.752]], w: 3.2 },
      { p: [[113.64, 34.86], [113.70, 34.83], [113.733, 34.80], [113.76, 34.75], [113.79, 34.70]], w: 4 },
      { p: [[113.70, 34.70], [113.706, 34.76], [113.712, 34.82], [113.72, 34.88]], w: 3.5 },
      { p: [[113.80, 34.70], [113.785, 34.76], [113.79, 34.82], [113.80, 34.88]], w: 3.2 },
    ];
    roads.forEach((r) => parts.push(`<polyline points="${pts(r.p)}" class="map-road" stroke-width="${r.w}"/>`));
    // 更细一级的街区路网与道路名（示意），放大后可见
    const minorRoads = [
      [[113.70, 34.79], [113.77, 34.78], [113.82, 34.77]],
      [[113.735, 34.84], [113.742, 34.80], [113.748, 34.75]],
      [[113.76, 34.84], [113.765, 34.81], [113.78, 34.76], [113.80, 34.71]],
      [[113.665, 34.79], [113.72, 34.785], [113.77, 34.775], [113.815, 34.795]],
      [[113.70, 34.75], [113.77, 34.748], [113.82, 34.74]],
      [[113.72, 34.745], [113.732, 34.77], [113.75, 34.80], [113.765, 34.83]],
      [[113.785, 34.838], [113.82, 34.822], [113.85, 34.80]],
    ];
    minorRoads.forEach((r) => parts.push(`<polyline points="${pts(r)}" fill="none" stroke="rgba(255,255,255,.46)" stroke-width="1.6" stroke-linecap="round"/>`));
    [['金水东路', [113.802, 34.791], -4], ['中州大道', [113.727, 34.744], -72], ['京广快速路', [113.666, 34.811], -78], ['陇海快速路', [113.752, 34.741], 3], ['郑开大道', [113.835, 34.772], -7]].forEach(([name, c, rot]) => {
      const q = project(c);
      parts.push(`<text class="map-road-label" x="${q.x.toFixed(1)}" y="${q.y.toFixed(1)}" font-size="10.5" font-weight="600" fill="rgba(58,102,124,.62)" transform="rotate(${rot} ${q.x.toFixed(1)} ${q.y.toFixed(1)})" pointer-events="none">${esc(name)}</text>`);
    });
    // 环路示意
    const ring = [[113.665, 34.825], [113.72, 34.836], [113.785, 34.826], [113.818, 34.788], [113.805, 34.735], [113.752, 34.714], [113.694, 34.72], [113.66, 34.758], [113.665, 34.825]];
    parts.push(`<polyline points="${pts(ring)}" fill="none" stroke="rgba(255,255,255,.62)" stroke-width="3" stroke-linecap="round"/>`);
    const ring2 = [[113.69, 34.812], [113.74, 34.822], [113.782, 34.804], [113.79, 34.764], [113.754, 34.737], [113.70, 34.744], [113.682, 34.78], [113.69, 34.812]];
    parts.push(`<polyline points="${pts(ring2)}" fill="none" stroke="rgba(255,255,255,.52)" stroke-width="2.5" stroke-linecap="round"/>`);

    // 黄河与湖泊水系
    const riverCtrl = [[113.62, 34.858], [113.66, 34.868], [113.70, 34.862], [113.74, 34.872], [113.78, 34.868], [113.82, 34.878], [113.88, 34.868]];
    parts.push(`<path d="${riverCtrl.map((p, i) => { const q = project(p); return `${i ? 'L' : 'M'}${q.x.toFixed(1)} ${q.y.toFixed(1)}`; }).join(' ')}" fill="none" stroke="#8ecfe5" stroke-width="24" stroke-linecap="round" stroke-linejoin="round" opacity=".62"/>`);
    parts.push(`<path d="${riverCtrl.map((p, i) => { const q = project(p); return `${i ? 'L' : 'M'}${q.x.toFixed(1)} ${q.y.toFixed(1)}`; }).join(' ')}" fill="none" stroke="#b7e3f1" stroke-width="11" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/>`);
    parts.push(`<path d="${riverCtrl.map((p, i) => { const q = project(p); return `${i ? 'L' : 'M'}${q.x.toFixed(1)} ${q.y.toFixed(1)}`; }).join(' ')}" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="2" stroke-dasharray="10 12" stroke-linecap="round"/>`);
    const riverLabelP = project([113.73, 34.852]);
    parts.push(svgText(riverLabelP.x, riverLabelP.y, '黄 河', 'map-water-label', 'font-size="13" font-weight="700" opacity=".8"'));
    const lakes = [
      { c: [113.758, 34.807], rx: 29, ry: 15, rot: -28, name: '龙湖', lx: 32, ly: -18 },
      { c: [113.7345, 34.7885], rx: 15, ry: 23, rot: 15, name: '如意湖', lx: 19, ly: 26 },
      { c: [113.775, 34.798], rx: 16, ry: 12, rot: 0, name: '龙子湖', lx: 18, ly: 23 },
    ];
    const planP = opts.plan ? project(opts.plan.center) : null;
    lakes.forEach((l) => {
      const p = project(l.c);
      parts.push(`<ellipse cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" rx="${l.rx}" ry="${l.ry}" fill="#99d8ea" stroke="#fff" stroke-width="1.6" opacity=".9" transform="rotate(${l.rot} ${p.x.toFixed(1)} ${p.y.toFixed(1)})"/>`);
      const coveredByPin = planP && Math.hypot(p.x - planP.x, p.y - planP.y) < 46;
      if (!coveredByPin) parts.push(svgText(p.x + l.lx, p.y + l.ly, l.name, 'map-water-label', 'font-size="13"'));
    });
    // 重点地标（示意）
    [['郑州东站', [113.773, 34.758], 'station'], ['国际会展中心', [113.741, 34.787], 'dot'], ['郑州之林', [113.735, 34.774], 'dot'], ['龙子湖高校园区', [113.776, 34.800], 'dot']].forEach(([name, c, kind]) => {
      const q = project(c);
      if (kind === 'station') parts.push(`<rect x="${(q.x - 4).toFixed(1)}" y="${(q.y - 4).toFixed(1)}" width="8" height="8" rx="1.5" fill="#4d7d95" stroke="#fff" stroke-width="1.4"/><text class="map-poi-label" x="${(q.x + 7).toFixed(1)}" y="${(q.y + 4).toFixed(1)}" font-size="11.5" font-weight="700" fill="#3e647a">${esc(name)}</text>`);
      else parts.push(`<circle cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="2.8" fill="#6d97a8" stroke="#fff" stroke-width="1"/><text class="map-poi-label" x="${(q.x + 6).toFixed(1)}" y="${(q.y + 3).toFixed(1)}" font-size="10.5" font-weight="600" fill="rgba(56,95,116,.75)">${esc(name)}</text>`);
    });

    // 片区文字
    [['惠济区', [113.682, 34.864]], ['金水区', [113.688, 34.816]], ['郑东新区', [113.805, 34.826]], ['二七区', [113.646, 34.746]], ['管城回族区', [113.735, 34.733]], ['经开区', [113.835, 34.722]]].forEach(([name, c]) => {
      const p = project(c); parts.push(svgText(p.x, p.y, name, 'map-district', 'font-size="15"'));
    });
    // 在线底图：优先加载高德地图标准瓦片；离线时自动露出上面的离线示意底图
    if (opts.useAmap !== false) parts.push(amapTileLayerHtml());

    // 静态重点管控与拥挤区
    DATA.zones.forEach((z) => {
      if (z.type === 'airport') return; // 机场位于示意区外，由文字说明
      const p = project(z.center);
      const r = Math.max(10, z.radiusKm * 40);
      if (z.type === 'prohibited') {
        if (!layers.zones) return;
        parts.push(`<g><title>${esc(z.name)}：${esc(z.description)}</title><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}" fill="rgba(223,75,79,.10)" stroke="#df4b4f" stroke-width="1.8" stroke-dasharray="5 4"/><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}" fill="url(#zftHatchRed)"/><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="#df4b4f" stroke="#fff" stroke-width="1.5"/></g>`);
        parts.push(svgText(p.x + 6, p.y - r - 5, z.short || z.name, 'map-zone-label', 'font-size="13" fill="#a93036"'));
      } else if (z.type === 'dense' && layers.density) {
        const active = z.active ? `${E.minToTime(z.active[0])}–${E.minToTime(z.active[1])}` : '全天';
        parts.push(`<g><title>${esc(z.name)}：${esc(z.description)}</title><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}" fill="rgba(245,158,11,.12)" stroke="#e59a22" stroke-width="1.6" stroke-dasharray="3 4"/><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}" fill="url(#zftHatchAmber)"/><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.5" fill="#e59a22" stroke="#fff" stroke-width="1.3"/></g>`);
        if (!z.active) parts.push(svgText(p.x + 5, p.y - r - 5, `${z.short || '密集区'} · ${active}`, 'map-zone-label', 'font-size="12.5" fill="#996000"'));
      }
    });

    // 动态临时管制
    if (layers.tfrs) {
      DATA.tfrs.forEach((tfr) => {
        const p = project(tfr.center);
        const r = Math.max(18, tfr.radiusKm * 40);
        const label = `${tfr.id} · ${E.fmtRange(tfr.active[0], tfr.active[1])}`;
        parts.push(`<g><title>${esc(tfr.name)}（演示临时管制）：${esc(tfr.description)}</title><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r + 7}" fill="rgba(239,118,35,.08)" stroke="rgba(239,118,35,.35)" stroke-width="1" stroke-dasharray="2 5"/><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}" fill="rgba(239,118,35,.16)" stroke="#e97123" stroke-width="2" stroke-dasharray="6 4"/><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}" fill="url(#zftHatchOrange)"/></g>`);
        const hideLabel = (opts.hideTfrLabelIds || ['TFR-02']).includes(tfr.id);
        if (!hideLabel) parts.push(svgText(p.x - r - 6, p.y - r + 4, label, 'map-zone-label', 'font-size="12.5" fill="#b45309" text-anchor="end"'));
      });
    }

    // 企业任务（个人地图显示协同建议时刻表）
    const tasksForMap = opts.tasks || [];
    if (layers.tasks) {
      tasksForMap.forEach((t, idx) => {
        const p = project(t.center);
        const color = ZONE_COLOR[t.type] || '#1d9bd1';
        const r = Math.max(10, (t.radiusKm || 0.5) * 40);
        parts.push(`<g class="map-task-g"><title>${esc(t.id)} ${esc(t.title)}｜${E.fmtRange(t.startMin, t.endMin)}｜${esc(t.locationName || '')}</title><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}" fill="${color}" fill-opacity=".11" stroke="${color}" stroke-width="1.4" stroke-dasharray="3 3"/><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="5" fill="${color}" stroke="#fff" stroke-width="1.8"/></g>`);
        // 只给部分任务打标签，避免拥挤
        if (opts.showTaskLabels !== false && t.id !== 'E-07' && t.id !== 'E-02') {
          let lx = p.x + 8, ly = p.y - 7;
          if (t.id === 'E-01') { lx = p.x - 34; ly = p.y - r - 8; }
          if (t.id === 'E-03') { lx = p.x + 12; ly = p.y + 4; }
          if (t.id === 'E-04') { lx = p.x + 9; ly = p.y + 12; }
          if (t.id === 'E-06') { lx = p.x + 8; ly = p.y - 8; }
          if (t.id === 'E-05') { lx = p.x + 8; ly = p.y + 13; }
          parts.push(svgText(lx, ly, t.id, 'map-task-label', `font-size="12.5" fill="${color}"`));
        }
      });
    }

    // 企业地图冲突连线
    if (opts.conflictPairs && opts.conflictPairs.length) {
      opts.conflictPairs.forEach(([a, b]) => {
        const pa = project(a.center), pb = project(b.center);
        const mx = (pa.x + pb.x) / 2, my = (pa.y + pb.y) / 2 - 24;
        parts.push(`<path d="M${pa.x.toFixed(1)} ${pa.y.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${pb.x.toFixed(1)} ${pb.y.toFixed(1)}" fill="none" stroke="#df4b4f" stroke-width="2" stroke-dasharray="6 5" opacity=".85"/>`);
        parts.push(`<circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="11" fill="#df4b4f" stroke="#fff" stroke-width="2"/><path d="M${(mx - 4).toFixed(1)} ${my.toFixed(1)}h8M${mx.toFixed(1)} ${(my - 4).toFixed(1)}v8" stroke="#fff" stroke-width="2" stroke-linecap="round" transform="rotate(45 ${mx.toFixed(1)} ${my.toFixed(1)})"/>`);
      });
    }

    // 个人计划点位
    if (opts.plan) {
      const plan = opts.plan; const p = project(plan.center); const ev = opts.evaluation;
      let color = '#0fa6a6', fill = 'rgba(15,166,166,.12)';
      if (ev && ev.issues) {
        if (ev.issues.some((i) => i.severity === 'blocker')) { color = '#df4b4f'; fill = 'rgba(223,75,79,.12)'; }
        else if (ev.issues.some((i) => i.severity === 'warning')) { color = '#e59a22'; fill = 'rgba(245,158,11,.14)'; }
        else { color = '#149b68'; fill = 'rgba(20,155,104,.13)'; }
      }
      const r = Math.max(16, (plan.radiusKm || 0.45) * 40);
      // 以计划点为中心的 1 km / 2 km 距离参考圈（示意，36 px ≈ 1 km）
      [1, 2].forEach((km) => {
        const rr = km * 36;
        parts.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${rr}" fill="none" stroke="${color}" stroke-opacity=".18" stroke-width="1" stroke-dasharray="2 6" pointer-events="none"/>`);
        parts.push(`<text class="map-ring-label" x="${(p.x + rr - 18).toFixed(1)}" y="${(p.y - 3).toFixed(1)}" font-size="10.5" font-weight="600" fill="${color}" opacity=".55" pointer-events="none">${km} km</text>`);
      });
      parts.push(`<g><title>当前计划：${esc(plan.locationName)}｜${E.fmtRange(plan.startMin, plan.endMin)}｜最大高度 ${plan.altMaxM}m</title>`);
      parts.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}" fill="${fill}" stroke="${color}" stroke-width="2.4"/>`);
      parts.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}" fill="none" stroke="${color}" stroke-width="1.6" class="map-pulse-ring"/>`);
      parts.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="8" fill="${color}" stroke="#fff" stroke-width="2.5" filter="url(#zftShadow)"/><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="2.4" fill="#fff"/>`);
      parts.push(`</g>`);
      const kView = Math.max(1, (opts.view && opts.view.k) || 1);
      const labelScale = 1 / Math.max(1, kView * 0.72);
      const ly = p.y + r + 21 * labelScale;
      const rawLabel = `${plan.presetId === 'custom' ? (plan.locationName || '自定义点位') : plan.locationName}`;
      const label = rawLabel.length > 14 ? rawLabel.slice(0, 13) + '…' : rawLabel;
      parts.push(`<g class="map-plan-label" data-px="${p.x.toFixed(1)}" data-py="${p.y.toFixed(1)}" data-r="${r}" transform="translate(${p.x.toFixed(1)},${ly.toFixed(1)}) scale(${labelScale.toFixed(3)}) translate(-98,0)"><rect width="196" height="26" rx="13" fill="rgba(255,255,255,.94)" stroke="${color}" stroke-opacity=".38"/><circle cx="14" cy="13" r="3.6" fill="${color}"/>${svgText(24, 17.5, label, '', 'font-size="12.5" font-weight="700" fill="#18364c"')}</g>`);
      // 无人机实时标记（飞行演示）
      if (opts.flightFrame && opts.flightFrame.online) {
        const fp = project([opts.flightFrame.lon, opts.flightFrame.lat]);
        parts.push(`<g id="personal-drone-marker" transform="translate(${fp.x.toFixed(1)},${fp.y.toFixed(1)})"><circle r="13" fill="rgba(45,212,191,.22)" stroke="#10a39f" stroke-width="1" stroke-dasharray="3 3"/><circle r="6" fill="#0b1f33" stroke="#67efe3" stroke-width="2"/><path d="M0 -10 3 -4H-3Z" fill="#67efe3"/></g>`);
      }
    }

    // 比例尺、指北针、声明（固定，不随缩放移动）
    const k0 = (opts.view && opts.view.k) || 1;
    const scaleKm = 2 / k0;
    const scaleLabel = scaleKm >= 1 ? `${scaleKm.toFixed(1)} km` : `${Math.round(scaleKm * 1000)} m`;
    parts.push(`<g transform="translate(24,658)"><line x1="0" y1="0" x2="72" y2="0" stroke="#2d566e" stroke-width="2.5"/><line x1="0" y1="-5" x2="0" y2="5" stroke="#2d566e" stroke-width="2"/><line x1="72" y1="-5" x2="72" y2="5" stroke="#2d566e" stroke-width="2"/><text id="map-scale-label" x="3" y="17" font-size="11.5" fill="#355c73" font-weight="600">${esc(scaleLabel)}</text></g>`);
    parts.push(`<g transform="translate(842,58)"><circle r="25" fill="rgba(255,255,255,.78)" stroke="rgba(46,86,110,.18)"/><path d="M0 -17 5.6 5 0 1 -5.6 5Z" fill="#0b1f33"/><path d="M0 17 5.6 5 0 1 -5.6 5Z" fill="#b6cbd8"/><text x="-4.5" y="-28" font-size="11.5" font-weight="800" fill="#24455b">N</text></g>`);
    parts.push(`<text x="24" y="704" font-size="11" fill="#55778d" font-weight="600">底图：在线时 © 高德地图（离线自动回退示意底图）· 非测绘成果 · 叠加层/空域/RID 数据为演示模拟</text>`);
    const fixed = parts.splice(parts.length - 3, 3);
    const defs = parts[0];
    const bg = parts[1];
    const body = parts.slice(2).join('');
    const v = opts.view || { k: 1, tx: 0, ty: 0 };
    const zoomCls = ((opts.view && opts.view.k) || 1) > 1.8 ? ' zoomed' : '';
    return `<svg id="${opts.svgId || 'zft-map-svg'}" class="map-svg${zoomCls}" viewBox="0 0 ${MAP_W} ${MAP_H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="郑州主城区低空运行示意地图（可缩放、拖拽与点击选点）">
      ${defs}
      <clipPath id="zftMapClip"><rect x="0" y="0" width="${MAP_W}" height="${MAP_H}"/></clipPath>
      ${bg}
      <g id="personal-map-viewport" clip-path="url(#zftMapClip)" transform="translate(${(v.tx || 0).toFixed(2)} ${(v.ty || 0).toFixed(2)}) scale(${(v.k || 1).toFixed(4)})">${body}</g>
      ${fixed.join('')}
      <g id="personal-map-crosshair" pointer-events="none" style="display:none">
        <line id="map-cross-h" x1="0" x2="${MAP_W}" y1="0" y2="0" stroke="#0b8e98" stroke-width="1" stroke-dasharray="4 4" opacity=".8"/>
        <line id="map-cross-v" x1="0" x2="0" y1="0" y2="${MAP_H}" stroke="#0b8e98" stroke-width="1" stroke-dasharray="4 4" opacity=".8"/>
        <circle id="map-cross-c" cx="0" cy="0" r="7" fill="none" stroke="#0b8e98" stroke-width="1.6"/>
      </g>
    </svg>`;
  }

  /* ============================================================
     3. 顶栏与通用标签
     ============================================================ */
  function enginePillHtml() {
    const online = AI.isOnlineReady(state.aiConfig);
    return `<button class="engine-pill ${online ? 'online' : ''}" data-action="open-settings" title="点击配置混合 AI（在线大模型优先，离线自动兜底）">${icon(online ? 'cpu' : 'shield', 12)}<span class="engine-dot"></span>${online ? '在线大模型 · ' + esc(state.aiConfig.model) : 'AI 混合模式 · 本地离线引擎'}</button>`;
  }
  function renderTopbar() {
    return `<header class="topbar"><div class="topbar-inner">
      <div class="brand">
        <div class="brand-mark">${brandMark(28)}</div>
        <div class="brand-text"><div class="brand-name">郑飞通<em>郑州低空 · 报备助手</em></div><div class="brand-slogan">让每一次起飞，有备而来</div></div>
      </div>
      <div class="top-center">
        <div class="workspace-pill" aria-label="当前工作台">
          <span class="workspace-dot"></span>${icon('drone', 15)}<span>个人飞手版</span><span class="workspace-sep"></span><span class="workspace-sub">PERSONAL FLIGHT DESK</span>
        </div>
      </div>
      <div class="top-right">
        ${enginePillHtml()}
        <span class="demo-badge">演示数据 · 非官方审批</span>
        <button class="icon-btn" data-action="open-settings" title="AI 设置">${icon('settings', 16)}</button>
      </div>
    </div></header>`;
  }
  function renderFooterNote() {
    return `<div class="footer-note">${icon('info', 13)}<span>${esc(DATA.meta.dataNoticeLong)} 本版本仅面向个人娱乐飞行：不替代官方审批，亦未接入真实 UOM 或官方 RID 系统；预检规则与列表中的其他飞行任务均为演示数据，正式运行需主管部门授权、权威数据接入与专家校准。</span></div>`;
  }

  /* ============================================================
     4. 个人飞手端
     ============================================================ */
  function personalCurrentEvaluation() {
    const p = state.personal;
    if (p.opt) {
      if (p.adopted && p.opt.after) {
        const after = p.opt.after;
        return Object.assign({}, after, { plan: p.opt.after.plan || p.plan, review: E.materialReview(after.task, after.issues) });
      }
      return Object.assign({}, p.opt.before, { review: E.materialReview(p.opt.before.task, p.opt.before.issues) });
    }
    return buildEvaluation(p.plan);
  }
  function invalidatePersonalResults() {
    const p = state.personal;
    if (p.flight && p.flight.active) return; // 飞行演示中不改写当前结果
    p.opt = null; p.adopted = false; p.lastAdoption = null; p.ridScan = null; p.ridTick = 0;
    p.materialGenerated = false; p.materialText = '';
    p.submission = { stage: 0, demoNo: '' };
    p.aiSummary = null;
    if (p.flight && p.flight.done) p.flight = { active: false, tick: 0, done: false };
  }
  function syncPersonalForm() {
    const p = state.personal.plan;
    const get = (id) => { const el = document.getElementById(id); return el ? el.value : null; };
    const purpose = get('pf-purpose'); if (purpose !== null) p.purpose = purpose.trim() || '个人娱乐航拍（演示）';
    const date = get('pf-date'); if (date) p.date = date;
    const st = get('pf-start'); if (st) p.startMin = E.timeToMin(st);
    const en = get('pf-end'); if (en) p.endMin = E.timeToMin(en);
    const alt = get('pf-alt'); if (alt !== null) p.altMaxM = parseInt(alt, 10);
    const ac = get('pf-aircraft'); if (ac) p.aircraftId = ac;
    const rid = document.getElementById('pf-rid'); if (rid) {
      p.ridEnabled = !!rid.checked;
      if (!p.ridEnabled) p.ridOnline = false;
    }
    return p;
  }
  function searchPersonalPlaces(query) {
    const raw = String(query || '').trim();
    const p = state.personal;
    const ls = p.locSearch || (p.locSearch = { results: null, message: '', customOpen: false });
    if (!raw) {
      ls.results = null; ls.message = '请输入地点关键词，或直接输入“经度, 纬度”（如 113.7360, 34.7900）'; ls.customOpen = false;
      render(); return;
    }
    const b = DATA.map.bbox;
    const coordMatch = raw.replace(/，/g, ',').match(/^\s*(?:经度|lon|E)?\s*(-?\d{2,3}(?:\.\d+)?)\s*[,\s]+\s*(?:纬度|lat|N)?\s*(-?\d{1,2}(?:\.\d+)?)\s*$/i);
    if (coordMatch) {
      const lon = parseFloat(coordMatch[1]), lat = parseFloat(coordMatch[2]);
      if (lon < b.minLon || lon > b.maxLon || lat < b.minLat || lat > b.maxLat) {
        ls.results = null; ls.message = `坐标超出当前演示区域（经度 ${b.minLon}–${b.maxLon}，纬度 ${b.minLat}–${b.maxLat}）`; ls.customOpen = false;
        render(); toast('坐标超出当前演示区域（郑州主城区）', 'error'); return;
      }
      applyPersonalPoint([lon, lat], '自定义点位（坐标搜索）', `已定位自定义坐标：${lon.toFixed(5)}, ${lat.toFixed(5)}（已放大定位）`);
      return;
    }
    const norm = raw.toLowerCase().replace(/\s+/g, '');
    const tokens = raw.toLowerCase().split(/\s+/).filter(Boolean);
    const scored = (DATA.personalPlaces || []).map((place) => {
      const hay = `${place.name} ${place.address || ''} ${(place.aliases || []).join(' ')}`.toLowerCase();
      const hayNorm = hay.replace(/\s+/g, '');
      let score = 0;
      if (hayNorm.includes(norm)) score += 100;
      tokens.forEach((t) => { if (hay.includes(t)) score += 20; });
      if (place.name.toLowerCase().startsWith(norm)) score += 30;
      if (!score) return null;
      const dx = (place.center[0] - p.plan.center[0]) * 93;
      const dy = (place.center[1] - p.plan.center[1]) * 111;
      return { place, score, distKm: Math.hypot(dx, dy) };
    }).filter(Boolean).sort((a, b2) => b2.score - a.score || a.distKm - b2.distKm).slice(0, 6);
    ls.customOpen = false;
    if (scored.length) { ls.results = scored; ls.message = ''; }
    else { ls.results = null; ls.message = `未找到「${raw}」· 试试“如意湖 / 龙子湖 / 郑州东站 / 二七广场”等关键词，或输入“经度, 纬度”/点击地图选点`; }
    render();
  }
  function applyPersonalPoint(center, name, msg) {
    const p = state.personal;
    invalidatePersonalResults(); personalEnhanceToken++;
    p.plan.center = [+center[0].toFixed(6), +center[1].toFixed(6)];
    p.plan.presetId = 'custom'; p.plan.locationName = name; p.plan.radiusKm = 0.45;
    p.locSearch = { results: null, message: '', customOpen: false };
    p.mapView = mapViewFor(p.plan.center, 1.9);
    render();
    toast(msg, 'success');
  }
  function applyCustomCoordinateInputs(lonRaw, latRaw) {
    const p = state.personal;
    const b = DATA.map.bbox;
    const ls = p.locSearch || (p.locSearch = { results: null, message: '', customOpen: true });
    const lon = parseFloat(String(lonRaw).trim()), lat = parseFloat(String(latRaw).trim());
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
      ls.results = null; ls.message = '请输入有效的经度与纬度（十进制小数，例如经度 113.736、纬度 34.790）'; ls.customOpen = true;
      render(); toast('请输入有效的经度和纬度', 'error'); return;
    }
    if (lon < b.minLon || lon > b.maxLon || lat < b.minLat || lat > b.maxLat) {
      ls.results = null; ls.message = `坐标超出当前演示区域（经度 ${b.minLon}–${b.maxLon}，纬度 ${b.minLat}–${b.maxLat}）`; ls.customOpen = true;
      render(); toast('坐标超出当前演示区域（郑州主城区）', 'error'); return;
    }
    applyPersonalPoint([lon, lat], '自定义点位（精确坐标）', `已应用自定义坐标：${lon.toFixed(5)}, ${lat.toFixed(5)}（已放大定位）`);
  }
  function fillQuickPlan(kind) {
    const p = state.personal;
    invalidatePersonalResults();
    let plan = clone(DATA.defaultPersonalPlan);
    if (kind === 'afternoon') {
      Object.assign(plan, { purpose: '周六下午城市航拍（演示）', note: '周六下午去如意湖拍 1 小时，用 Mini 4 Pro', startMin: 840, endMin: 900, altMaxM: 150, ridEnabled: false, ridOnline: false });
    } else if (kind === 'legacy') {
      Object.assign(plan, { purpose: '旧机型航拍测试（演示反例）', presetId: 'ruyi', locationName: '郑东新区·如意湖文化广场', center: [113.736, 34.790], startMin: 600, endMin: 660, altMaxM: 100, aircraftId: 'legacy', ridEnabled: false, ridOnline: false, note: '旧款、未登记、保险过期的反例' });
    } else {
      Object.assign(plan, { purpose: '周末城市航拍（演示）', note: '周末全天在如意湖航拍（演示输入）' });
    }
    p.plan = plan; p.nluSummary = ''; p.aiSummary = null; p.copilotLog = [];
    p.locSearch = { results: null, message: '', customOpen: false };
    p.mapView = defaultMapView();
    render();
    toast(kind === 'legacy' ? '已填入反例：旧款机型 + 未登记 + 保险过期' : '已填入演示飞行计划，点击「开始冲突预检」', 'info');
  }
  function applyLocationPreset(presetId) {
    const preset = DATA.personalPresets.find((x) => x.id === presetId);
    if (!preset) return;
    const p = state.personal;
    invalidatePersonalResults();
    p.plan.presetId = preset.id; p.plan.locationName = preset.name; p.plan.center = preset.center.slice(); p.plan.radiusKm = preset.radiusKm || 0.45;
    p.mapView = mapViewFor(p.plan.center, 1.7);
    render();
  }
  function handleNluParse(text) {
    const p = state.personal;
    if (!text || !text.trim()) { toast('请先输入一句飞行需求', 'info'); return; }
    invalidatePersonalResults();
    const res = AI.localParseIntent(text, p.plan);
    p.plan = Object.assign({}, res.plan, { center: res.plan.center.slice() });
    p.nluSummary = res.summary;
    p.aiSummary = null; p.copilotLog = [];
    p.locSearch = { results: null, message: '', customOpen: false };
    p.mapView = mapViewFor(p.plan.center, 1.7);
    render();
    toast(`AI 语义解析完成：${res.summary}`, 'success');
  }

  function renderPersonalPlanPanel() {
    const p = state.personal; const plan = p.plan;
    const dur = plan.endMin - plan.startMin;
    const long = dur > DATA.thresholds.personalWindowWarnMin || dur <= 0;
    const acGroups = [];
    DATA.personalAircraft.forEach((a) => {
      const groupName = a.series || '其他机型';
      let g = acGroups.find((x) => x.name === groupName);
      if (!g) { g = { name: groupName, items: [] }; acGroups.push(g); }
      g.items.push(a);
    });
    const acOptions = acGroups.map((g) => `<optgroup label="${esc(g.name)}">${g.items.map((a) => `<option value="${a.id}" ${a.id === plan.aircraftId ? 'selected' : ''} title="${esc(a.note || '')}">${esc(a.shortName)}</option>`).join('')}</optgroup>`).join('');
    const locState = p.locSearch || { results: null, message: '', customOpen: false };
    const locResultsHtml = locState.results && locState.results.length
      ? `<div class="loc-results" role="listbox" aria-label="地点搜索结果">${locState.results.map((r, i) => `<button type="button" class="loc-result" role="option" data-action="loc-pick-result" data-index="${i}"><span class="loc-result-ico">${icon('mapPin', 12)}</span><span class="loc-result-text"><b>${esc(r.place.name)}</b><small>${esc(r.place.address || '')} · ${r.place.center[0].toFixed(4)}, ${r.place.center[1].toFixed(4)} · 约 ${r.distKm.toFixed(1)} km</small></span>${icon('chevronRight', 12)}</button>`).join('')}</div>`
      : '';
    const locMsgHtml = locState.message ? `<div class="loc-msg">${icon('info', 11)}<span>${esc(locState.message)}</span></div>` : '';
    const locCustomHtml = locState.customOpen
      ? `<div class="loc-custom-panel"><div class="loc-custom-row"><div><label class="label" for="pf-custom-lon">经度</label><input id="pf-custom-lon" class="input" type="number" step="0.000001" min="113.62" max="113.88" value="${plan.center[0].toFixed(6)}" placeholder="113.736000" /></div><div><label class="label" for="pf-custom-lat">纬度</label><input id="pf-custom-lat" class="input" type="number" step="0.000001" min="34.70" max="34.88" value="${plan.center[1].toFixed(6)}" placeholder="34.790000" /></div></div><div class="loc-custom-actions"><button type="button" class="btn btn-primary btn-sm" data-action="loc-apply-custom">${icon('check', 12)}应用坐标</button><button type="button" class="btn btn-ghost btn-sm" data-action="loc-toggle-custom">收起</button><span>演示区域：113.62–113.88, 34.70–34.88</span></div></div>`
      : '';
    const activeAc = DATA.personalAircraft.find((a) => a.id === plan.aircraftId) || DATA.personalAircraft[0];
    return `<section class="panel plan-panel" aria-label="飞行计划">
      <div class="panel-title-row"><h2>${icon('sliders', 16)}飞行计划</h2><span class="step-chip">STEP 01 · 输入</span></div>
      <div class="nlu-box">
        <div class="nlu-label">${icon('sparkles', 12)}一句话告诉郑飞通，你打算怎么飞</div>
        <div class="nlu-input-row">
          <input id="pf-nlu" class="nlu-input" type="text" placeholder="例：周六下午想去如意湖航拍 1 小时，用 Mini 4 Pro…" autocomplete="off" />
          <button class="nlu-send" data-action="nlu-send" title="AI 解析飞行意图">${icon('send', 13)}</button>
        </div>
        <div class="quick-chips">
          <button class="chip" data-action="nlu-parse" data-text="周六下午想在如意湖航拍1小时，用Mini 4 Pro，开启RID">下午·如意湖·1h</button>
          <button class="chip" data-action="nlu-parse" data-text="周末全天如意湖航拍，限高150米">全天·如意湖</button>
          <button class="chip" data-action="nlu-parse" data-text="周六上午在龙子湖拍校园，用旧款飞机，高度100米">龙子湖·旧机型</button>
        </div>
        <div id="pf-nlu-summary" class="nlu-summary ${p.nluSummary ? 'show' : ''}">${esc(p.nluSummary)}</div>
      </div>
      <div class="form-group">
        <label class="label" for="pf-purpose">任务性质与飞行目的 <small>演示飞手 · 小郑</small></label>
        <input id="pf-purpose" class="input" type="text" value="${esc(plan.purpose)}" maxlength="40" placeholder="例如：周末城市航拍" />
      </div>
      <div class="form-group">
        <div class="label"><span>作业点位</span><small>搜索地点 / 自定义坐标 / 地图选点</small></div>
        <div class="loc-search-row">
          <span class="loc-search-ico">${icon('search', 14)}</span>
          <input id="pf-loc-search" class="input loc-search-input" type="text" placeholder="搜索地点，或输入 经度, 纬度" autocomplete="off" aria-label="搜索作业地点或输入经纬度" />
          <button type="button" class="btn btn-primary btn-sm loc-search-btn" data-action="loc-search">搜索</button>
        </div>
        ${locResultsHtml}${locMsgHtml}${locCustomHtml}
        <div class="loc-current-card">
          <div class="loc-current-main">${icon('mapPin', 13)}<div><b>${esc(plan.locationName)}</b><span>经度 ${plan.center[0].toFixed(6)} · 纬度 ${plan.center[1].toFixed(6)} · 半径 ${plan.radiusKm} km</span></div></div>
          <div class="loc-current-actions">
            <button type="button" class="loc-mini-btn" data-action="loc-toggle-custom">${icon('crosshair', 11)}自定义</button>
            <button type="button" class="loc-mini-btn" data-action="loc-use-map">${icon('mapPin', 11)}地图选点</button>
          </div>
        </div>
      </div>
      <div class="form-group">
        <div class="form-row-2">
          <div><label class="label" for="pf-date">飞行日期</label><input id="pf-date" class="input" type="date" value="${esc(plan.date)}" /></div>
          <div><label class="label" for="pf-aircraft">航空器 <small>DJI 全系</small></label><select id="pf-aircraft" class="select" title="${esc(activeAc.note || '')}" aria-label="选择航空器机型">${acOptions}</select></div>
        </div>
      </div>
      <div class="form-group">
        <div class="label"><span>计划起止时间</span><small>长时段是退回高发诱因</small></div>
        <div class="time-row">
          <input id="pf-start" class="input" type="time" value="${E.minToTime(plan.startMin)}" />
          <input id="pf-end" class="input" type="time" value="${E.minToTime(plan.endMin)}" />
        </div>
        <div class="duration-hint ${long ? 'warn' : ''}" id="pf-duration-hint">${icon('clock', 13)}<span>时段跨度 <b>${dur > 0 ? E.fmtDuration(dur) : '时间无效'}</b>${dur > DATA.thresholds.personalWindowWarnMin ? ' · 跨度偏长，容易叠加冲突' : dur > 0 ? ' · 跨度合理' : ' · 请调整结束时间'}</span></div>
      </div>
      <div class="form-group">
        <label class="label" for="pf-alt">计划最大飞行高度 <small>演示限高 120 m</small></label>
        <div class="range-line">
          <input id="pf-alt" class="range" type="range" min="30" max="200" step="5" value="${plan.altMaxM}" />
          <output class="range-val" id="pf-alt-val" style="${plan.altMaxM > 120 ? 'color:#c43d43' : ''}">${plan.altMaxM} m</output>
        </div>
      </div>
      <div class="switch-row">
        <div class="switch-text"><strong>${icon(plan.ridEnabled ? 'radio' : 'wifiOff', 13)}RID 远程识别广播</strong><span id="pf-rid-hint">${plan.ridEnabled ? (plan.ridOnline ? '已开启 · 预检在线' : '已开启 · 还需实时检测') : '未开启 · 官方检测读不到“电子车牌”'}</span></div>
        <label class="switch"><input id="pf-rid" type="checkbox" ${plan.ridEnabled ? 'checked' : ''} /><span class="switch-slider"></span></label>
      </div>
      <div class="plan-submit-row">
        <button class="btn btn-primary btn-block" data-action="run-precheck">${icon('scan', 16)}开始冲突预检${icon('arrowRight', 15)}</button>
        <button class="btn btn-ghost btn-sm" data-action="fill-quick" data-preset="weekend" title="重置为演示示例">${icon('refresh', 14)}</button>
      </div>
      <div class="plan-footnote">${icon('info', 12)}<span>所用机型：${esc(activeAc.shortName)} · 演示规则：水平缓冲 ${DATA.thresholds.horizontalBufferKm} km、垂直 ${DATA.thresholds.verticalBufferM} m、任务间隔 ${DATA.thresholds.taskBufferMin} 分钟；非真实审批口径。</span></div>
    </section>`;
  }

  function renderPersonalMapPanel(evaluation) {
    const p = state.personal; const plan = p.plan; const layers = p.layers;
    const flightFrame = p.flight && p.flight.active ? E.simulateRidFrame(E.buildPersonalTask(plan).aircraft, E.buildPersonalTask(plan), p.flight.tick) : null;
    const svg = buildMapSvg({
      svgId: 'personal-map-svg', layers, tasks: activeCoordinatedTasks(), plan, evaluation, flightFrame,
      showTaskLabels: false, hideTfrLabelIds: ['TFR-02'], view: p.mapView || defaultMapView(),
    });
    const mv = p.mapView || defaultMapView();
    const ev = evaluation; const hasOpt = !!p.opt;
    let hud = `<div class="map-hud-badge"><span class="dot pulse-dot"></span>空域态势 · 滚轮缩放 / 拖拽平移 / 点击选点</div>`;
    if (hasOpt) {
      const c = ev.verdict.tone === 'red' ? 'red' : ev.verdict.tone === 'green' ? 'green' : '';
      hud += `<div class="map-hud-badge ${c}"><span class="dot"></span>${p.adopted ? '已采纳 AI 优化 · ' : '预检结论 · '}${esc(ev.verdict.label)} · ${ev.score} 分</div>`;
    } else if (p.flight && p.flight.active) {
      hud = `<div class="map-hud-badge green"><span class="dot pulse-dot"></span>飞行演示中 · RID 在线 · 实时遥测</div>`;
    }
    const layerBtns = [
      ['zones', '静态管控', '#df4b4f'], ['tfrs', '临时管制', '#e97123'], ['tasks', '其他任务', '#0fa6a6'], ['density', '人群密集', '#e59a22'],
    ].map(([k, label, color]) => `<button class="layer-pill ${layers[k] ? 'active' : ''}" data-action="toggle-layer" data-layer="${k}"><i style="background:${layers[k] ? '' : color}"></i>${label}</button>`).join('');
    const blockers = ev.issues.filter((i) => i.severity === 'blocker').length;
    const ready = blockers === 0;
    let actionHtml = '';
    if (p.flight && p.flight.active) {
      actionHtml = `<span class="pill pill-teal"><span class="dot pulse-dot"></span>飞行中 · RID 在线</span>`;
    } else if (p.flight && p.flight.done) {
      actionHtml = `<button class="btn btn-soft btn-sm" data-action="personal-tab" data-tab="progress">${icon('fileCheck', 14)}查看飞行记录${icon('chevronRight', 13)}</button>`;
    } else if (hasOpt && ready && p.submission.stage >= 3) {
      actionHtml = `<button class="btn btn-primary btn-sm" data-action="start-flight">${icon('play', 13)}确认起飞（演示）</button>`;
    } else if (hasOpt && ready) {
      actionHtml = `<button class="btn btn-soft btn-sm" data-action="personal-tab" data-tab="progress">${icon('route', 14)}去完成演示审批${icon('chevronRight', 13)}</button>`;
    } else if (hasOpt && !ready) {
      actionHtml = `<span class="pill pill-red"><span class="dot"></span>${blockers} 项阻断待消解</span>`;
    } else {
      actionHtml = `<span class="map-foot-note">${icon('crosshair', 11)} 放大后可更精确选点</span>`;
    }
    return `<section class="panel map-panel" aria-label="郑州空域态势沙盘">
      <div class="map-head">
        <div class="map-title"><strong>${icon('compass', 15)}郑州主城区 · 空域态势沙盘</strong><span>${esc(DATA.meta.demoDateLabel)} · 演示时钟 ${esc(DATA.meta.demoClock)} · 示意底图 / 模拟图层</span></div>
        <div class="layer-pills">${layerBtns}</div>
      </div>
      <div class="map-canvas">
        <div class="map-scan-line ${p.scanning ? '' : 'hidden'}"></div>
        ${svg}
        <div class="map-overlay-tl">${hud}</div>
        <div class="map-overlay-br">
          <div class="map-legend">
            <span class="legend-item"><i class="legend-swatch" style="background:rgba(223,75,79,.25);border:1px solid #df4b4f"></i>重点管控</span>
            <span class="legend-item"><i class="legend-swatch" style="background:rgba(239,118,35,.25);border:1px solid #e97123"></i>临时管制</span>
            <span class="legend-item"><i class="legend-swatch" style="background:rgba(245,158,11,.25);border:1px solid #e59a22"></i>人群密集</span>
            <span class="legend-item"><i class="legend-swatch" style="background:rgba(15,166,166,.3);border:1px solid #0fa6a6"></i>其他飞行任务</span>
          </div>
          <div class="map-weather-line" id="map-weather-line" title="${esc(weatherTitleText())}">${icon('wind', 11)}<span id="map-weather-text">${weatherSummaryHtml()}</span></div>
        </div>
        <div class="map-zoom-controls" aria-label="地图缩放与定位">
          <button class="map-zoom-btn" data-action="map-zoom-in" title="放大（也可滚轮向上）">+</button>
          <div class="map-zoom-level" id="map-zoom-level" title="当前放大倍数">${Math.round(mv.k * 100)}%</div>
          <button class="map-zoom-btn" data-action="map-zoom-out" title="缩小（也可滚轮向下）">−</button>
          <button class="map-zoom-btn" data-action="map-zoom-locate" title="定位当前计划点并放大">${icon('crosshair', 14)}</button>
          <button class="map-zoom-btn" data-action="map-zoom-reset" title="适应全图">${icon('refresh', 13)}</button>
        </div>
      </div>
      <div class="map-foot">
        <div class="map-coords">${icon('mapPin', 13)}起降点 <b>${plan.center[0].toFixed(5)}, ${plan.center[1].toFixed(5)}</b> · 半径 <b>${plan.radiusKm} km</b> · 限高 <b>${plan.altMaxM} m</b><span class="cursor-readout">${icon('crosshair', 12)}光标 <b id="map-cursor-coords">移动查看</b></span></div>
        <div style="display:flex;align-items:center;gap:9px;flex-wrap:wrap">${actionHtml}</div>
      </div>
    </section>`;
  }

  function issueCardHtml(i) {
    const block = i.severity === 'blocker';
    return `<article class="issue-card ${block ? 'blocker' : 'warning'}">
      <div class="issue-head"><div class="issue-title">${icon(block ? 'xCircle' : 'alertCircle', 15)}<span>${esc(i.title)}</span></div><span class="issue-sev">${block ? '阻断项' : '预警'}</span></div>
      <p class="issue-detail">${esc(i.detail)}</p>
      <div class="issue-advice">${icon('sparkles', 12)}<span>${esc(i.advice)}</span></div>
    </article>`;
  }
  function aiSummaryHtml(scope, summary) {
    const s = summary || { text: '', engine: 'local' };
    const online = s.engine === 'online';
    return `<div class="ai-summary ${online ? '' : 'local'}" data-ai-summary="${scope}">
      <div class="ai-summary-head">${icon('sparkles', 12)}<span class="ai-summary-engine">${online ? '在线大模型 · ' + esc(s.model || state.aiConfig.model) : '本地离线引擎'}</span><span>· AI 调度参谋</span></div>
      <div class="ai-summary-text">${esc(s.text)}</div>
    </div>`;
  }
  function updateAiSummaryDom(scope, res) {
    const el = document.querySelector(`[data-ai-summary="${scope}"]`);
    if (!el || !res) return;
    if (el.classList.contains('ai-card-summary')) {
      el.textContent = res.text;
      const modeEl = document.querySelector('.ai-card-mode');
      if (modeEl) modeEl.textContent = res.engine === 'online' ? '在线大模型' : '本地离线引擎';
      return;
    }
    el.classList.toggle('local', res.engine !== 'online');
    const eng = el.querySelector('.ai-summary-engine'); if (eng) eng.textContent = res.engine === 'online' ? `在线大模型 · ${res.model || state.aiConfig.model}` : '本地离线引擎';
    const txt = el.querySelector('.ai-summary-text'); if (txt) txt.textContent = res.text;
  }

  function renderPersonalDiagnosisTab(ev) {
    const p = state.personal; const opt = p.opt;
    if (!opt) {
      return `<div class="empty-state">
        <div class="empty-orb">${icon('radar', 38)}</div>
        <h3>先做一次起飞前预检</h3>
        <p>郑飞通会把你填写的计划与临时管制、既有任务、地理环境、气象、机型能力和 RID 状态做交叉比对，再给出可执行的修改建议。</p>
        <div class="scan-steps">
          <div class="scan-step"><span class="ico">${icon('shield', 13)}</span><span><b>B–F 冲突检测</b>：临时管制 · 任务时空冲突 · 地理 · 气象 · 机型能力</span></div>
          <div class="scan-step"><span class="ico">${icon('radio', 13)}</span><span><b>RID 电子车牌</b>：支持 · 实名绑定 · 广播开启 · 在线检测</span></div>
          <div class="scan-step"><span class="ico">${icon('fileCheck', 13)}</span><span><b>材料预审</b>：10 项清单逐条检查，输出辅助报备单与飞后台账</span></div>
        </div>
        <button class="btn btn-primary btn-block" style="margin-top:7px" data-action="run-precheck">${icon('scan', 15)}开始冲突预检${icon('arrowRight', 14)}</button>
      </div>`;
    }
    const before = opt.before; const after = opt.after;
    const adopted = p.adopted && after;
    const shown = adopted ? after : before;
    const blockers = shown.issues.filter((i) => i.severity === 'blocker').length;
    const warnings = shown.issues.filter((i) => i.severity === 'warning').length;
    const color = shown.verdict.tone === 'red' ? '#df4b4f' : shown.verdict.tone === 'green' ? '#149b68' : '#e59a22';
    const sortedIssues = shown.issues.slice().sort((a, b) => (a.severity === 'blocker' ? 0 : 1) - (b.severity === 'blocker' ? 0 : 1));
    let html = '';
    if (adopted) {
      html += `<div class="success-banner">${icon('checkCircle', 18)}<span>已采纳 AI 优化方案：${blockers === 0 ? '所有阻断项已消解' : '仍有阻断项，请继续处理'}${shown.issues.length === 0 ? '，冲突与预警清零，可进入材料预审。' : '。'}</span></div>`;
      if (p.lastAdoption) html += `<div class="improvement-row"><span>预审评分</span><b>${p.lastAdoption.beforeScore}</b><span class="arrow">→</span><b>${p.lastAdoption.afterScore}</b><span>· ${p.lastAdoption.changes.length} 项修改已应用</span></div>`;
    }
    html += `<div class="gauge-row">
      <div class="gauge" style="--val:${shown.score};--color:${color}"><div class="gauge-inner"><span class="gauge-score">${shown.score}</span><span class="gauge-label">预审评分（模拟）</span></div></div>
      <div class="verdict ${shown.verdict.tone}"><span class="verdict-tag">${icon(shown.verdict.tone === 'green' ? 'shield' : 'alert', 12)}${adopted ? 'AI 优化后' : '预检结论'}</span><div class="verdict-title">${esc(shown.verdict.label)}</div><div class="verdict-sub">${esc(shown.verdict.sub)}</div></div>
    </div>`;
    const summary = p.aiSummary || { text: adopted ? `已采纳 AI 优化方案，预审评分 ${before.score} → ${shown.score}，当前${shown.verdict.label}。` : AI.localPersonalSummary(opt, p.plan), engine: 'local' };
    html += aiSummaryHtml('personal', summary);
    if (adopted) {
      if (shown.issues.length) html += `<div class="issue-list">${sortedIssues.map(issueCardHtml).join('')}</div>`;
      else {
        html += `<div class="section-mini-title">${icon('fileCheck', 13)}下一步：材料预审与报备闭环</div>
        <div class="suggestion-card">
          <div class="suggestion-head"><div class="suggestion-icon">${icon('check', 15)}</div><div><strong>方案已就绪，可生成辅助报备材料</strong><span>当前 ${E.fmtRange(shown.plan.startMin, shown.plan.endMin)} · 最大高度 ${shown.plan.altMaxM} m · RID 已开启并在线</span></div></div>
          <div class="btn-row"><button class="btn btn-primary btn-sm" style="flex:1" data-action="generate-material">${icon('fileText', 14)}生成辅助报备材料</button><button class="btn btn-ghost btn-sm" style="flex:1" data-action="personal-tab" data-tab="material">${icon('clipboard', 14)}查看预审清单</button></div>
        </div>`;
      }
    } else {
      if (before.issues.length === 0) {
        html += `<div class="success-banner">${icon('checkCircle', 18)}<span>未发现阻断项与预警：当前计划满足演示规则，可直接进入材料预审。</span></div>`;
        html += `<div class="btn-row"><button class="btn btn-primary btn-sm" data-action="personal-tab" data-tab="material">${icon('fileCheck', 14)}进入材料预审</button></div>`;
      } else {
        html += `<div class="section-mini-title">${icon('alert', 13)}冲突诊断 · 共 ${before.issues.length} 项（${blockers} 阻断 / ${warnings} 预警）</div><div class="issue-list">${sortedIssues.map(issueCardHtml).join('')}</div>`;
        if (after) {
          const altText = (opt.alternatives && opt.alternatives.length) ? `<div style="font-size:10.5px;color:#668396;margin-top:6px;line-height:1.6">${icon('clock', 11)} 备选窗口：${opt.alternatives.map((a) => `${esc(a.range)}（${a.score} 分）`).join(' · ')}（同一位置，均避开冲突）</div>` : '';
          html += `<div class="section-mini-title">${icon('sparkles', 13)}AI 优化建议 · 一键消解</div>
          <div class="suggestion-card">
            <div class="suggestion-head"><div class="suggestion-icon">${icon('sparkles', 15)}</div><div><strong>把“被退回”改成“可提交”</strong><span>采纳后预计评分 ${before.score} → ${after.score}，冲突与预警清零</span></div></div>
            <div class="change-list">${opt.changes.map((c) => `<div class="change-item">${icon('checkCircle', 13)}<span>${esc(c)}</span></div>`).join('')}</div>
            ${altText}
            <div class="suggestion-actions"><button class="btn btn-primary" data-action="adopt-personal">${icon('sparkles', 14)}采纳 AI 优化方案</button></div>
          </div>`;
        } else {
          html += `<div class="section-mini-title">${icon('alert', 13)}未找到可自动消解的窗口</div><div class="issue-card warning"><div class="issue-detail">当前点位在演示日内难以完全避开全部冲突，请更换点位或日期后重新预检。</div></div>`;
        }
      }
    }
    html += renderCopilotAsk('personal', p.copilotLog, 'personal-copilot-input');
    return html;
  }
  function renderCopilotAsk(scope, log, inputId) {
    const items = (log || []).slice(-2).map((x) => `<div class="qa-item"><div class="q">${icon('message', 11)}<span>${esc(x.q)}</span></div><div class="a">${esc(x.a)}</div></div>`).join('');
    return `<div class="copilot-ask">
      <div class="copilot-ask-label">${icon('sparkles', 12)}问问 AI 调度参谋</div>
      <div class="copilot-ask-row"><input id="${inputId}" type="text" placeholder="为什么被退回？为什么建议这个时段？" autocomplete="off" /><button data-action="ask-copilot" data-scope="${scope}" title="发送问题">${icon('send', 13)}</button></div>
      ${items}
    </div>`;
  }

  function renderPersonalMaterialTab(ev) {
    const p = state.personal; const opt = p.opt;
    if (!opt) return `<div class="empty-state"><div class="empty-orb">${icon('fileCheck', 36)}</div><h3>预检通过后，生成报备材料</h3><p>郑飞通不会替你“伪造通过”，而是把冲突预检结论、机型与 RID 信息、时段和高度整理成可核对的辅助报备单，帮你减少因材料缺项、时段过长造成的退回。</p></div>`;
    const cur = p.adopted && opt.after ? opt.after : opt.before;
    const review = cur.review;
    const blockers = cur.issues.filter((i) => i.severity === 'blocker').length;
    const canGenerate = blockers === 0;
    const color = review.score >= 90 ? '#149b68' : review.score >= 70 ? '#e59a22' : '#df4b4f';
    return `<div class="review-head">
        <div class="mini-ring" style="--val:${review.score};--color:${color}"><div><b>${review.score}</b><span>材料评分</span></div></div>
        <div><h3>报备材料预审 · ${review.passCount}/${review.total} 项通过</h3><p>${canGenerate ? '阻断项已清零，可生成辅助报备材料并复制到 UOM 官方渠道提交。' : `还有 ${blockers} 项阻断未消解，建议先按 AI 建议处理后再生成正式辅助材料。`}</p></div>
      </div>
      <div class="check-list">${review.items.map((it) => `<div class="check-item ${it.pass ? '' : 'fail'}"><span class="check-icon">${icon(it.pass ? 'check' : 'x', 11)}</span><div class="check-text"><strong>${esc(it.label)}</strong><span>${esc(it.detail)}</span></div></div>`).join('')}</div>
      <div class="btn-row" style="margin-bottom:8px">
        <button class="btn btn-primary" style="flex:1" data-action="generate-material" ${canGenerate ? '' : 'disabled'}>${icon('fileText', 15)}${p.materialGenerated ? '查看 / 下载辅助材料' : '生成辅助报备材料'}</button>
        ${p.materialGenerated ? `<span class="pill pill-green">${icon('checkCircle', 11)} 已生成</span>` : ''}
      </div>
      <div class="plan-footnote">${icon('info', 12)}<span>辅助材料不等于官方申请表，最终字段与要求请以 UOM 官方 App / 网站为准；本原型不向任何官方系统自动提交。</span></div>`;
  }

  function renderPersonalRidTab(ev) {
    const p = state.personal;
    const task = p.opt ? (p.adopted && p.opt.after ? p.opt.after.task : p.opt.before.task) : E.buildPersonalTask(p.plan);
    const checks = p.ridScan ? p.ridScan.checks : E.personalRidChecks(task);
    const allPass = checks.every((c) => c.pass);
    const online = !!(task.ridEnabled && task.ridOnline);
    const tick = p.flight && p.flight.active ? p.flight.tick : 3;
    const frame = online ? E.simulateRidFrame(task.aircraft, task, tick) : E.simulateRidFrame(task.aircraft, task, 0);
    const ac = task.aircraft || {};
    const blips = online ? `<span class="radar-blip" style="left:68%;top:30%"></span><span class="radar-blip" style="left:34%;top:62%;width:4px;height:4px"></span>` : `<span class="radar-blip red" style="left:62%;top:38%"></span>`;
    const frameHtml = p.flight && p.flight.active
      ? `<div class="flight-live">
          <div class="flight-live-head"><span>${icon('radio', 12)} 飞行演示中 · RID 实时广播帧（模拟）</span><b>${icon('activity', 11)} <span data-p-live="status">${esc(frame.status)}</span></b></div>
          <div class="live-grid">
            <div class="live-cell"><span>高度 (m)</span><b data-p-live="alt">${frame.altM}</b></div>
            <div class="live-cell"><span>速度 (m/s)</span><b data-p-live="speed">${frame.speedMs}</b></div>
            <div class="live-cell"><span>信号 (%)</span><b data-p-live="signal">${frame.signalPct}</b></div>
            <div class="live-cell"><span>经度</span><b data-p-live="lon">${frame.lon}</b></div>
            <div class="live-cell"><span>纬度</span><b data-p-live="lat">${frame.lat}</b></div>
            <div class="live-cell"><span>电量 (%)</span><b data-p-live="battery">${frame.batteryPct}</b></div>
          </div>
        </div>`
      : `<div class="rid-frame">
          <div class="rid-frame-head"><span>RID 广播帧（模拟解析）</span><b>${online ? icon('wifi', 12) + '在线 · 信号 ' + frame.signalPct + '%' : icon('wifiOff', 12) + '未收到广播'}</b></div>
          ${online ? `<div class="frame-grid">
            <div class="frame-cell"><span>SN</span><b>${esc((frame.sn || '').slice(-10))}</b></div>
            <div class="frame-cell"><span>高度 (m)</span><b data-p-rid="alt">${frame.altM}</b></div>
            <div class="frame-cell"><span>速度 (m/s)</span><b data-p-rid="speed">${frame.speedMs}</b></div>
            <div class="frame-cell"><span>信号 (%)</span><b data-p-rid="signal">${frame.signalPct}</b></div>
            <div class="frame-cell"><span>经度</span><b data-p-rid="lon">${frame.lon.toFixed(4)}</b></div>
            <div class="frame-cell"><span>纬度</span><b data-p-rid="lat">${frame.lat.toFixed(4)}</b></div>
            <div class="frame-cell"><span>航向 (°)</span><b data-p-rid="heading">${frame.headingDeg}</b></div>
            <div class="frame-cell"><span>电量 (%)</span><b data-p-rid="battery">${frame.batteryPct}</b></div>
          </div>` : `<div style="font-size:11px;color:#9db9cc;line-height:1.65">${icon('wifiOff', 13)} 官方 RID 检测在起飞前读不到这架飞机的“电子车牌”。请确认广播开关已开启且模块在线，再重新检测。</div>`}
        </div>`;
    return `<div class="rid-radar-wrap">
        <div class="rid-radar"><div class="radar-cross-h"></div><div class="radar-cross-v"></div><div class="radar-sweep ${online ? '' : 'off'}"></div>${blips}<div class="rid-radar-center">${icon(online ? 'drone' : 'wifiOff', 22)}</div><div class="radar-status ${online ? '' : 'red'}">${online ? 'RID ONLINE · ' + frame.signalPct + '%' : 'NO SIGNAL · 检测失败'}</div></div>
        <div class="rid-side-info"><h3>${allPass ? 'RID 起飞前检测通过' : online ? '已开启，等待完成检测' : 'RID 起飞前检测未通过'}</h3><p>${online ? `检测到 ${esc(ac.shortName || '机型')} 的 RID 广播，身份与位置信息完整，满足演示口径的“电子车牌”要求。` : '当前飞机无法被检测端识别，属于报备与起飞的阻断项。开启广播后仍需重新检测确认在线。'}</p><span class="pill ${allPass ? 'pill-green' : 'pill-red'}">${icon(allPass ? 'checkCircle' : 'xCircle', 11)} ${checks.filter((c) => c.pass).length}/${checks.length} 项自检通过</span></div>
      </div>
      ${frameHtml}
      <div class="check-list">${checks.map((c) => `<div class="check-item ${c.pass ? '' : 'fail'}"><span class="check-icon">${icon(c.pass ? 'check' : 'x', 11)}</span><div class="check-text"><strong>${esc(c.label)}</strong><span>${esc(c.detail)}</span></div></div>`).join('')}</div>
      <div class="btn-row"><button class="btn btn-primary" style="flex:1" data-action="rid-scan">${icon('scan', 15)}${online && allPass ? '重新检测 RID 广播' : '开始 / 重新检测 RID'}</button></div>
      <div class="plan-footnote" style="margin-top:8px">${icon('info', 12)}<span>原型用模拟广播帧演示官方“飞行器 RID 检测”的逻辑：机型支持、实名绑定、广播开启、实时在线四步缺一不可；不代表真实设备检测结果。</span></div>`;
  }

  function renderPersonalProgressTab(ev) {
    const p = state.personal; const opt = p.opt;
    if (!opt) return `<div class="empty-state"><div class="empty-orb">${icon('route', 36)}</div><h3>报备进度与飞后台账</h3><p>完成冲突预检并采纳 AI 优化后，这里会串起“辅助材料 → 演示提交 → 进度跟踪 → 起飞确认 → 飞行记录归档”的完整闭环。</p></div>`;
    const cur = p.adopted && opt.after ? opt.after : opt.before;
    const blockers = cur.issues.filter((i) => i.severity === 'blocker').length;
    const ready = blockers === 0;
    if (!ready) return `<div class="empty-state"><div class="empty-orb">${icon('alertCircle', 36)}</div><h3>仍有 ${blockers} 项阻断项未消解</h3><p>先在「诊断」页采纳 AI 优化建议，消除空域冲突、高度超限与 RID 问题后，才能进入报备与起飞流程。</p><button class="btn btn-primary btn-sm" data-action="personal-tab" data-tab="diagnosis">${icon('arrowRight', 14)}返回诊断</button></div>`;
    const stage = p.submission.stage; const done = p.flight && p.flight.done;
    const liveFrame = p.flight && p.flight.active ? E.simulateRidFrame(cur.task.aircraft, cur.task, p.flight.tick || 0) : null;
    const liveHtml = liveFrame ? `<div class="flight-live">
        <div class="flight-live-head"><span>${icon('activity', 12)} 飞行演示中 · 实时遥测（模拟）</span><b>${icon('activity', 11)} <span data-p-live="status">${esc(liveFrame.status)}</span></b></div>
        <div class="live-grid">
          <div class="live-cell"><span>高度 (m)</span><b data-p-live="alt">${liveFrame.altM}</b></div>
          <div class="live-cell"><span>速度 (m/s)</span><b data-p-live="speed">${liveFrame.speedMs}</b></div>
          <div class="live-cell"><span>信号 (%)</span><b data-p-live="signal">${liveFrame.signalPct}</b></div>
          <div class="live-cell"><span>经度</span><b data-p-live="lon">${liveFrame.lon}</b></div>
          <div class="live-cell"><span>纬度</span><b data-p-live="lat">${liveFrame.lat}</b></div>
          <div class="live-cell"><span>电量 (%)</span><b data-p-live="battery">${liveFrame.batteryPct}</b></div>
        </div>
      </div>` : '';
    const items = [
      { title: '冲突预检通过', state: 'done', desc: `${cur.score} 分 · ${cur.verdict.label} · ${E.fmtRange(cur.plan ? cur.plan.startMin : cur.task.startMin, cur.plan ? cur.plan.endMin : cur.task.endMin)}` },
      { title: '生成辅助报备材料', state: p.materialGenerated ? 'done' : 'current', desc: p.materialGenerated ? '辅助报备单已生成，可复制/下载后提交至 UOM 官方渠道' : '把预审清单、RID 状态与优化说明整理成可核对的材料' },
      { title: '演示提交并跟踪', state: stage >= 1 ? 'done' : 'pending', desc: stage >= 1 ? `演示编号 ${esc(p.submission.demoNo)}（非官方 UOM 编号，仅用于演示进度跟踪）` : '点击“模拟提交”，体验进度透明化与节点提醒' },
      { title: '审核进度跟踪', state: stage >= 3 ? 'done' : stage >= 1 ? 'current' : 'pending', desc: stage >= 3 ? '演示结果：审核通过（不代表官方结果）' : stage === 2 ? '审核中 · 演示估算约 1 个工作日；可查看卡点与补正提醒' : stage === 1 ? '已模拟提交，等待受理（演示）' : '模拟提交后推进演示审批节点' },
      { title: '起飞确认与飞行记录归档', state: done ? 'done' : stage >= 3 ? 'current' : 'pending', desc: done ? '飞行演示完成 · 实时遥测正常 · 已自动生成飞行记录' : stage >= 3 ? '演示审批已通过，可点击“确认起飞（演示）”体验实时遥测与飞后归档' : '真实飞行须以官方审批结果为准' },
    ];
    let actions = '';
    if (!p.materialGenerated) actions = `<button class="btn btn-soft" style="flex:1" data-action="generate-material">${icon('fileText', 15)}生成辅助报备材料</button>`;
    else if (stage === 0) actions = `<button class="btn btn-primary" style="flex:1" data-action="submission-next">${icon('send', 14)}模拟提交并跟踪（演示）</button>`;
    else if (stage === 1) actions = `<button class="btn btn-primary" style="flex:1" data-action="submission-next">${icon('activity', 14)}推进演示进度：模拟已受理</button>`;
    else if (stage === 2) actions = `<button class="btn btn-primary" style="flex:1" data-action="submission-next">${icon('checkCircle', 14)}推进演示进度：模拟审核通过</button>`;
    else if (stage >= 3 && !(p.flight && p.flight.active) && !done) actions = `<button class="btn btn-primary" style="flex:1" data-action="start-flight">${icon('play', 14)}确认起飞（演示）</button>`;
    else if (p.flight && p.flight.active) actions = `<span class="pill pill-teal" style="flex:1;justify-content:center;padding:9px 12px"><span class="dot pulse-dot"></span> 飞行演示中 · 正在回传实时遥测</span>`;
    else if (done) actions = `<span class="pill pill-green" style="flex:1;justify-content:center;padding:9px 12px">${icon('checkCircle', 13)} 飞行演示完成 · 记录已自动归档</span>`;
    const personalRecords = (state.records || []).slice(0, 2);
    return `${liveHtml}<div class="timeline">${items.map((it) => `<div class="timeline-item ${it.state}"><span class="timeline-dot"></span><div class="timeline-content"><strong>${esc(it.title)}</strong><span>${esc(it.desc)}</span></div></div>`).join('')}</div>
      <div class="btn-row" style="margin-bottom:9px">${actions}</div>
      <div class="plan-footnote" style="margin-bottom:10px">${icon('info', 12)}<span>“模拟提交 / 演示编号 / 演示审核结果”均为原型演示，不代表已向 UOM 提交或已获批准；真实飞行必须取得官方批准并遵守相关规定。</span></div>
      <div class="section-mini-title">${icon('ledger', 13)}近期飞行记录</div>
      <div class="records-list">${personalRecords.length ? personalRecords.map((r) => `<div class="record-item"><div><b>${esc(r.purpose || r.task || '个人飞行')}</b><span>${esc(r.date || '')} · ${esc(r.timeRange || r.time || '')} · ${esc(r.aircraftName || r.aircraft || '')}</span></div><span class="pill pill-green">${icon('checkCircle', 10)} ${esc(r.ridStatus || r.rid || 'RID 在线')}</span></div>`).join('') : `<div class="record-item"><div><b>还没有个人飞行记录</b><span>完成一次演示飞行后，这里会自动生成你的归档记录</span></div></div>`}</div>`;
  }

  function renderPersonalCopilot(ev) {
    const p = state.personal; const opt = p.opt;
    let diagBadge = '', diagCls = 'red';
    if (opt) {
      const cur = p.adopted && opt.after ? opt.after : opt.before;
      const n = cur.issues.length;
      diagBadge = n ? String(n) : '0';
      diagCls = cur.issues.some((i) => i.severity === 'blocker') ? 'red' : n ? '' : 'green';
    }
    const curForReview = opt ? (p.adopted && opt.after ? opt.after : opt.before) : null;
    const matReview = curForReview ? E.materialReview(curForReview.task, curForReview.issues) : null;
    if (p.tab === 'rid') p.tab = 'progress';
    const tabsDef = [
      ['diagnosis', '诊断', diagBadge, diagCls],
      ['material', '材料预审', matReview ? `${matReview.passCount}/${matReview.total}` : '', matReview ? (matReview.passCount === matReview.total ? 'green' : 'red') : ''],
      ['progress', '进度 · 记录', p.submission.stage >= 1 ? (p.flight && p.flight.done ? '✓' : String(p.submission.stage)) : '', p.flight && p.flight.done ? 'green' : ''],
    ];
    const tabs = tabsDef.map(([k, label, badge, cls]) => `<button class="tab ${p.tab === k ? 'active' : ''}" data-action="personal-tab" data-tab="${k}">${label}${badge !== '' ? `<span class="tab-badge ${cls}">${esc(badge)}</span>` : ''}</button>`).join('');
    let body = '';
    if (p.tab === 'material') body = renderPersonalMaterialTab(ev);
    else if (p.tab === 'progress') body = renderPersonalProgressTab(ev);
    else body = renderPersonalDiagnosisTab(ev);
    return `<section class="panel copilot-panel" aria-label="AI 调度参谋">
      <div class="copilot-head">
        <div class="copilot-title-row">
          <div class="copilot-title"><div class="copilot-avatar">${icon('sparkles', 17)}</div><div><strong>AI 调度参谋</strong><span>理解意图 · 解释冲突 · 给出可执行改法</span></div></div>
          <span class="copilot-mode">${AI.isOnlineReady(state.aiConfig) ? icon('cpu', 11) + ' 在线优先 · 离线兜底' : icon('cpu', 11) + ' 混合 AI · 本地引擎'}</span>
        </div>
        <div class="tabs" role="tablist">${tabs}</div>
      </div>
      <div class="tab-body fade-up" id="personal-tab-body">${body}</div>
    </section>`;
  }

  function renderPersonalView() {
    const p = state.personal;
    const ev = personalCurrentEvaluation();
    const plan = p.plan; const dur = plan.endMin - plan.startMin;
    const story = `<div class="story-strip">
      <div class="panel story-card"><div class="story-icon red">${icon('alertCircle', 18)}</div><div><strong>真实痛点 · 3 次白区报备均被退回</strong><p>用户提供的 UOM 记录（已脱敏）显示：个人娱乐申请连续被“不予批准”，审批意见出现 <b>“空域冲突”</b> 与 <b>“个人飞行请在适飞空域…”</b>；其中两条申请时段长达 <b>10 小时</b>和 <b>13.5 小时</b>，起飞/降落状态为空。</p></div></div>
      <div class="panel story-card"><div class="story-icon teal">${icon('shield', 18)}</div><div><strong>郑飞通解法 · 把退回原因前置成预检</strong><p>不替代 UOM 审批：以 <b>动态管制、任务时空冲突、地理环境、气象时段、机型/资质匹配</b> 五维检测，加 <b>RID 电子车牌四步自检</b>；先给可执行的改期/改点/降高建议，再生成辅助材料。</p></div></div>
      <div class="panel story-card"><div class="story-icon amber">${icon('route', 18)}</div><div><strong>个人闭环 · 不只看冲突，还管 RID 与飞后记录</strong><p>把全天申请改成 <b>1 小时低风险窗口</b>；起飞前完成 RID 四步自检，飞行中查看模拟遥测，落地后自动归档个人飞行记录——让每一次起飞都有据可查。</p></div></div>
    </div>`;
    return `<main class="personal-view">
      <section class="personal-hero">
        <div class="hero-left">
          <div class="hero-kicker">${icon('drone', 14)}个人飞手版 · PERSONAL PILOT <span style="color:#8da4b5;font-weight:600;letter-spacing:.4px">/ 个人娱乐飞行报备助手</span></div>
          <h1 class="hero-title">起飞前，先让空域<span>告诉你答案</span></h1>
          <p class="hero-desc">输入一句飞行想法，郑飞通在提交前完成空域冲突预检、RID 电子车牌自检与报备材料预审——把“被退回”变成可执行的改法，而不是漫长的等待。</p>
        </div>
        <div class="hero-stats">
          <div class="hero-stat"><b class="red">3 / 3</b><span>真实案例被退回</span></div>
          <div class="hero-stat"><b class="teal">29 → 98</b><span>AI 优化前后评分</span></div>
          <div class="hero-stat"><b>7 类 + RID</b><span>冲突与合规检查</span></div>
          <div class="hero-stat"><b>10h → 1h</b><span>长时段压缩为短窗口</span></div>
        </div>
      </section>
      <div class="workspace-grid">
        ${renderPersonalPlanPanel()}
        <div class="center-col">${renderPersonalMapPanel(ev)}</div>
        ${renderPersonalCopilot(ev)}
      </div>
      ${story}
    </main>`;
  }

  /* ============================================================
     5. 企业指挥端
     ============================================================ */
  function entIssues() { return E.detectAllConflicts(state.enterprise.tasks, { mode: 'enterprise' }); }
  function entReview(task) {
    const issues = E.detectConflicts(task, { tasks: state.enterprise.tasks, mode: 'enterprise' });
    return { issues, review: E.materialReview(task, issues) };
  }
  function entStatusDerived(task) {
    const st = task.status || '待报备';
    return st;
  }
  function entCounts() {
    const tasks = state.enterprise.tasks;
    const issues = entIssues();
    const blockers = issues.filter((i) => i.severity === 'blocker').length;
    const warnings = issues.filter((i) => i.severity === 'warning').length;
    const pending = tasks.filter((t) => /待报备|待优化|待出动|应急待排/.test(t.status || '')).length;
    const ridOk = tasks.filter((t) => {
      const ac = E.getAircraft(t) || {};
      return ac.ridSupported && ac.ridRegistered && ac.ridEnabled && ac.ridOnline;
    }).length;
    const reviews = tasks.map((t) => entReview(t).review.score);
    const avgReview = reviews.length ? Math.round(reviews.reduce((a, b) => a + b, 0) / reviews.length) : 0;
    const fleetOnline = DATA.enterpriseFleet.filter((a) => a.ridOnline && a.ridEnabled).length;
    return { tasks, issues, blockers, warnings, pending, ridOk, ridPct: tasks.length ? Math.round((ridOk / tasks.length) * 100) : 0, avgReview, fleetOnline, fleetTotal: DATA.enterpriseFleet.length };
  }
  function entSummaryText() {
    const en = state.enterprise;
    if (en.aiSummary && en.aiSummary.text) return en.aiSummary;
    const c = entCounts();
    if (en.optimization) {
      let text = AI.localEnterpriseSummary(en.optimization);
      if (en.tasks.some((t) => t.id === 'E-08')) {
        const em = en.tasks.find((t) => t.id === 'E-08');
        const p = DATA.pilots.find((x) => x.id === em.pilotId); const ac = DATA.enterpriseFleet.find((x) => x.id === em.aircraftId);
        text += ` 应急演练任务 E-08 已加入排期：${p ? p.name : ''} / ${ac ? ac.name : ''}，${E.fmtRange(em.startMin, em.endMin)}。`;
      }
      return { text, engine: 'local' };
    }
    const scoreNow = E.scoreIssues(c.issues);
    return { text: `识别到 ${c.issues.length} 项风险（${c.blockers} 阻断 / ${c.warnings} 预警）：RID 广播离线、进入重点管控区、任务时空冲突、飞手保险临期。建议执行「AI 一键智能排期」：自动换机 → 外移作业点 → 常规任务让行 → 更换合规飞手，预计评分 ${scoreNow} → 98。`, engine: 'local' };
  }
  function entConflictPairs(issues, tasks) {
    const seen = new Set(); const pairs = [];
    for (const i of issues) {
      if (i.category !== 'task' || !i.relatedTaskId) continue;
      const key = [i.taskId, i.relatedTaskId].sort().join('|');
      if (seen.has(key)) continue; seen.add(key);
      const a = tasks.find((t) => t.id === i.taskId), b = tasks.find((t) => t.id === i.relatedTaskId);
      if (a && b) pairs.push([a, b]);
    }
    return pairs;
  }
  function typePill(task) { return `<span class="type-pill ${esc(task.type || 'inspection')}">${icon(task.type === 'inspection' ? 'zap' : task.type === 'emergency_survey' ? 'alert' : 'building', 11)}${esc(task.typeLabel || '任务')}</span>`; }
  function priorityTag(task) {
    if (task.priority === 'emergency') return `<span class="pill pill-orange" style="padding:2px 6px;font-size:9.5px">应急</span>`;
    if (task.priority === 'high') return `<span class="pill pill-amber" style="padding:2px 6px;font-size:9.5px">高优</span>`;
    return '';
  }
  function entTaskRowsHtml(tasks, withReview) {
    return tasks.map((t) => {
      const ac = E.getAircraft(t, { fleet: DATA.enterpriseFleet }) || {};
      const p = E.getPilot(t, { pilots: DATA.pilots }) || {};
      const ridOk = ac.ridSupported && ac.ridRegistered && ac.ridEnabled && ac.ridOnline;
      const rev = withReview ? entReview(t).review : null;
      return `<tr data-task-row="${t.id}">
        <td><span class="task-id">${esc(t.id)}</span></td>
        <td><div class="task-title-cell"><b>${esc(t.title)}</b><span>${esc(t.locationName || '')}</span></div></td>
        <td>${typePill(t)} ${priorityTag(t)}</td>
        <td><strong class="mono" style="font-size:10.5px;font-weight:600">${E.fmtRange(t.startMin, t.endMin)}</strong><div style="font-size:9.5px;color:#8a9eae">${E.fmtDuration(t.endMin - t.startMin)}</div></td>
        <td><div class="crew-cell"><b>${esc(p.name || '待匹配')}</b><span>${esc(ac.name || '待匹配')} · ${t.altMinM}–${t.altMaxM}m</span></div></td>
        <td><span class="rid-indicator ${ridOk ? 'on' : 'off'}">${icon(ridOk ? 'wifi' : 'wifiOff', 12)}${ridOk ? '在线' : '离线'}</span></td>
        ${withReview ? `<td><span class="pill ${rev.score >= 90 ? 'pill-green' : rev.score >= 70 ? 'pill-amber' : 'pill-red'}">${rev.score} 分</span></td>` : ''}
        <td><span class="status-pill ${statusClass(entStatusDerived(t))}"><span class="dot"></span>${esc(entStatusDerived(t))}</span></td>
      </tr>`;
    }).join('');
  }
  function renderEnterpriseSidebar() {
    const c = entCounts();
    const items = [
      ['overview', '总览驾驶舱', 'dashboard', ''],
      ['tasks', '任务调度', 'calendar', String(c.tasks.length)],
      ['conflicts', '冲突协调', 'alert', c.issues.length ? String(c.issues.length) : '0', c.issues.length ? 'red' : 'green'],
      ['filings', '报备预审', 'fileCheck', `${c.avgReview}`],
      ['fleet', '机队与飞手', 'drone', `${DATA.enterpriseFleet.length + DATA.pilots.length}`],
      ['rid', 'RID 监测', 'radio', `${c.fleetOnline}/${c.fleetTotal}`, c.fleetOnline === c.fleetTotal ? 'green' : 'red'],
      ['ledger', '合规台账', 'ledger', ''],
    ];
    return `<aside class="sidebar" aria-label="企业端导航">
      <div class="side-workspace"><div class="side-ws-icon">${icon('building', 17)}</div><div><b>豫电巡检 × 应急测绘</b><span>联合运行队（演示）</span></div></div>
      <div class="side-section-label">运行指挥</div>
      <nav class="side-nav">${items.map(([key, label, ico, badge, cls]) => `<button class="nav-item ${state.enterprise.section === key ? 'active' : ''}" data-action="ent-nav" data-section="${key}"><span class="nav-ico">${icon(ico, 16)}</span><span>${label}</span>${badge !== '' ? `<span class="nav-badge ${cls || ''}">${esc(badge)}</span>` : ''}</button>`).join('')}</nav>
      <div class="side-foot">
        <div class="side-date-card"><span>演示日 · DEMO DATE</span><b>${esc(DATA.meta.demoDateLabel)} · ${esc(DATA.meta.demoClock)}</b></div>
        <div class="side-ai-note">${icon('sparkles', 12)}<span>本地离线引擎已接管调度推理；配置在线大模型后自动增强解释文本，断网不影响演示。</span></div>
        <div class="side-ai-note">${icon('shield', 12)}<span>所有数据为模拟；不替代官方审批，不接入真实 UOM / RID 系统。</span></div>
      </div>
    </aside>`;
  }
  function entTopbar() {
    const section = state.enterprise.section;
    const meta = {
      overview: ['企业指挥端 · OPERATIONS', '企业运行总览', '平时少被退回，战时快速合规出动 · 电力巡检保常态 / 应急测绘抢时间'],
      tasks: ['任务调度 · SCHEDULING', '多任务调度台', '多机 · 多人 · 多任务统一排期，AI 自动为应急任务让行'],
      conflicts: ['冲突协调 · CONFLICT DESK', '冲突与预警处置', '时空冲突 · 临时管制 · 地理管控 · RID · 资质保险，一处发现、一键消解'],
      filings: ['报备预审 · PRE-REVIEW', '批量报备预审', '每项任务 10 项清单逐条检查：先预审、再生成辅助材料、最后到 UOM 官方渠道提交'],
      fleet: ['机队与飞手 · RESOURCES', '机队与飞手管理', 'RID 在线率、执照与保险有效期、任务资质匹配，一屏掌握'],
      rid: ['RID 监测 · REMOTE ID', 'RID 远程识别监测', '无人机“电子车牌”实时在线看板 · 模拟遥测与离线告警'],
      ledger: ['合规台账 · LEDGER', '飞行合规台账', '飞前预审、飞中监测、飞后留痕：可追溯、可导出、可复盘'],
    }[section];
    const c = entCounts();
    const optimizedDone = !!state.enterprise.optimization && c.issues.length === 0;
    return `<div class="ent-topbar">
      <div class="ent-title-block"><div class="ent-eyebrow">${icon('building', 13)}${esc(meta[0])}</div><h1 class="ent-page-title">${esc(meta[1])}</h1><p class="ent-sub">${esc(meta[2])}</p></div>
      <div class="ent-actions">
        <button class="btn btn-ghost" data-action="reset-enterprise">${icon('refresh', 14)}重置演示</button>
        <button class="btn btn-warn" data-action="start-emergency">${icon('alert', 15)}应急演练 · 一键出动</button>
        <button class="btn btn-primary" data-action="optimize-enterprise" ${optimizedDone ? 'disabled' : ''}>${icon(optimizedDone ? 'checkCircle' : 'sparkles', 15)}${optimizedDone ? '排期已优化 · 0 冲突' : 'AI 一键智能排期'}</button>
      </div>
    </div>`;
  }

  function renderEntOverview() {
    const en = state.enterprise; const tasks = en.tasks; const c = entCounts(); const issues = c.issues;
    const optimized = !!en.optimization && issues.length === 0;
    const score = E.scoreIssues(issues);
    const kpis = [
      { ico: 'calendar', cls: 'teal', label: '今日飞行任务', val: tasks.length, unit: '项', note: `电力巡检 ${tasks.filter((t) => t.type === 'inspection').length} · 应急测绘 ${tasks.filter((t) => t.type === 'emergency_survey').length} · 城市巡查 ${tasks.filter((t) => t.type === 'city').length}` },
      { ico: 'fileCheck', cls: 'blue', label: '待报备 / 待优化', val: c.pending, unit: '项', note: optimized ? '全部预审通过，可批量报备' : '一键排期后待报备清零', valCls: c.pending ? '' : 'green' },
      { ico: 'alert', cls: c.issues.length ? 'red' : 'green', label: '冲突与预警', val: c.blockers + c.warnings, unit: '项', note: c.issues.length ? `阻断 ${c.blockers} · 预警 ${c.warnings}` : '全部消解 · 0 残留', valCls: c.issues.length ? 'red' : 'green' },
      { ico: 'radio', cls: c.ridPct === 100 ? 'green' : 'amber', label: '任务 RID 合规率', val: c.ridPct, unit: '%', note: `机队在线 ${c.fleetOnline}/${c.fleetTotal} 架 · U04 离线未排班`, valCls: c.ridPct === 100 ? 'green' : 'amber' },
      { ico: 'shield', cls: c.avgReview >= 100 ? 'green' : 'violet', label: '材料预审均分', val: c.avgReview, unit: '分', note: optimized ? '7 项任务全部通过 10/10 清单' : 'AI 优化后可提升至 100 分', valCls: c.avgReview >= 100 ? 'green' : '' },
    ];
    const kpiHtml = `<div class="kpi-row">${kpis.map((k) => `<div class="panel kpi-card"><div class="kpi-icon ${k.cls}">${icon(k.ico, 18)}</div><div class="kpi-info"><div class="kpi-label">${esc(k.label)}</div><div class="kpi-val ${k.valCls || ''}">${k.val}<small>${esc(k.unit)}</small></div><div class="kpi-note">${esc(k.note)}</div></div></div>`).join('')}</div>`;
    const pairs = entConflictPairs(issues, tasks);
    const mapSvg = buildMapSvg({ svgId: 'ent-map-svg', layers: { zones: true, tfrs: false, tasks: true, density: true }, tasks, conflictPairs: pairs });
    const mapHud = optimized
      ? `<div class="map-hud-badge green"><span class="dot pulse-dot"></span>今日 ${tasks.length} 项任务 · 全部合规可报备 · 预审 ${score} 分</div>`
      : `<div class="map-hud-badge red"><span class="dot pulse-dot"></span>今日 ${tasks.length} 项任务 · ${c.blockers} 项阻断 / ${c.warnings} 项预警 待处置</div>`;
    const summary = entSummaryText();
    const aiOnline = summary.engine === 'online';
    let aiBody = '';
    if (!en.optimization) {
      aiBody += `<div class="ai-card-summary" data-ai-summary="enterprise">${esc(summary.text)}</div>`;
      aiBody += `<div class="ai-issue-mini-list">${issues.slice(0, 5).map((i) => `<div class="ai-issue-mini ${i.severity}"><span class="mini-dot"></span><div><b>${esc(i.taskId)} · ${esc(i.title)}</b></div></div>`).join('')}</div>`;
      aiBody += `<div class="ai-card-actions"><button class="btn btn-primary" style="flex:1.3" data-action="optimize-enterprise">${icon('sparkles', 15)}AI 一键智能排期 · 消解冲突</button><button class="btn btn-ghost" data-action="ent-nav" data-section="conflicts">查看 ${issues.length} 项明细</button></div>`;
    } else {
      const changes = en.optimization.changes || [];
      aiBody += `<div class="ai-card-summary" data-ai-summary="enterprise">${esc(summary.text)}</div>`;
      aiBody += `<div style="display:flex;gap:6px;margin-bottom:7px;position:relative;z-index:1"><span class="pill pill-green">${icon('checkCircle', 11)} 冲突清零</span><span class="pill pill-teal">评分 ${en.optimization.beforeScore} → ${en.optimization.afterScore || 98}</span><span class="pill pill-blue">${changes.length} 项自动调整</span></div>`;
      aiBody += `<div class="ai-card-changes">${changes.map((ch) => `<div class="dark-change">${icon('checkCircle', 12)}<div><b>${esc(ch.title)}</b> · ${esc(ch.detail)}</div></div>`).join('')}</div>`;
      aiBody += `<div class="ai-card-actions"><button class="btn btn-primary" style="flex:1" data-action="ent-nav" data-section="conflicts">${icon('fileCheck', 14)}查看调整明细</button><button class="btn btn-ghost" data-action="ent-nav" data-section="tasks">${icon('calendar', 14)}查看新排期</button></div>`;
    }
    const aiCard = `<div class="ent-ai-card">
      <div class="ai-card-head"><div class="ai-card-title"><div class="ai-orb">${icon('sparkles', 17)}</div><div><b>AI 调度参谋</b><span>多任务冲突推理 · 应急优先 · 资源约束求解</span></div></div><span class="ai-card-mode">${aiOnline ? '在线大模型' : '本地离线引擎'}</span></div>
      ${aiBody}
    </div>`;
    const resourceRow = `<div class="ent-resource-row">
      <div class="resource-mini-card"><b>${c.fleetOnline} / ${c.fleetTotal}</b><span>RID 在线航空器</span></div>
      <div class="resource-mini-card"><b>${DATA.pilots.filter((p) => E.daysBetween(DATA.meta.demoDate, p.insuranceValidUntil) > DATA.thresholds.insuranceWarnDays).length} / ${DATA.pilots.length}</b><span>保险充足飞手</span></div>
      <div class="resource-mini-card"><b>2 类</b><span>电力巡检 + 应急测绘</span></div>
    </div>`;
    return `${kpiHtml}
    <div class="ent-grid-main">
      <section class="panel ent-map-card">
        <div class="ent-map-head"><div><h3>${icon('compass', 15)}郑州主城区 · 企业任务空域态势</h3><p>${esc(DATA.meta.demoDateLabel)} · 演示时钟 ${esc(DATA.meta.demoClock)} · 示意底图 / 模拟任务</p></div><span class="pill ${optimized ? 'pill-green' : 'pill-red'}">${icon(optimized ? 'checkCircle' : 'alert', 11)} ${optimized ? '全部冲突已消解' : `待消解 ${issues.length} 项`}</span></div>
        <div class="ent-map-body">${mapSvg}<div class="ent-map-overlay">${mapHud}</div><div class="ent-map-legend"><span class="legend-item"><i class="legend-swatch" style="background:rgba(223,75,79,.25);border:1px solid #df4b4f"></i>重点管控</span><span class="legend-item"><i class="legend-swatch" style="background:rgba(245,158,11,.25);border:1px solid #e59a22"></i>人群密集</span><span class="legend-item"><i class="legend-swatch" style="background:rgba(15,166,166,.3);border:1px solid #0fa6a6"></i>电力巡检</span><span class="legend-item"><i class="legend-swatch" style="background:rgba(239,118,35,.3);border:1px solid #ef7623"></i>应急测绘</span><span class="legend-item"><i class="legend-swatch" style="background:rgba(29,155,209,.3);border:1px solid #1d9bd1"></i>城市巡查</span><span class="legend-item" style="color:#c4383e">${icon('alert', 11)} 红色虚线＝任务时空冲突</span></div></div>
      </section>
      <div style="display:flex;flex-direction:column;gap:11px;min-width:0">${aiCard}${resourceRow}</div>
    </div>
    <section class="panel table-card">
      <div class="table-head"><div><h3>${icon('calendar', 15)}今日任务队列</h3><p>按起飞时间排序 · 点击右上角「AI 一键智能排期」可实时看到冲突消解前后对比</p></div><button class="link-btn" data-action="ent-nav" data-section="tasks">全部任务与甘特图 ${icon('chevronRight', 13)}</button></div>
      <div class="table-scroll"><table class="data-table"><thead><tr><th>编号</th><th>任务 / 地点</th><th>类型</th><th>时段</th><th>机组</th><th>RID</th><th>状态</th></tr></thead><tbody>${entTaskRowsHtml(tasks, false)}</tbody></table></div>
    </section>`;
  }

  function renderGantt(tasks, issues, optimized) {
    const conflictIds = new Set();
    issues.forEach((i) => { if (['task', 'resource'].includes(i.category)) { conflictIds.add(i.taskId); if (i.relatedTaskId) conflictIds.add(i.relatedTaskId); } });
    const startDay = 8 * 60, totalMin = 10 * 60;
    const hours = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];
    const rows = tasks.slice().sort((a, b) => a.startMin - b.startMin).map((t) => {
      const left = ((t.startMin - startDay) / totalMin) * 100;
      const width = Math.max(2, ((t.endMin - t.startMin) / totalMin) * 100);
      const conflict = conflictIds.has(t.id);
      return `<div class="gantt-row"><div class="gantt-label"><b>${esc(t.id)}</b><span style="overflow:hidden;text-overflow:ellipsis">${esc(t.typeLabel)}${t.id === 'E-08' ? ' · 应急' : ''}</span></div><div class="gantt-track"><div class="gantt-bar ${esc(t.type)} ${conflict ? 'conflict' : ''} ${t.emergency ? 'emergency' : ''}" style="left:${left.toFixed(2)}%;width:${width.toFixed(2)}%" title="${esc(t.title)}｜${E.fmtRange(t.startMin, t.endMin)}">${esc(t.id)} ${t.id === 'E-04' || t.id === 'E-08' ? '应急' : ''}</div></div></div>`;
    }).join('');
    const pNow = (705 - startDay) / totalMin;
    const nowLeft = `calc(${(pNow * 100).toFixed(4)}% + ${(130 * (1 - pNow)).toFixed(2)}px)`;
    return `<section class="panel gantt-card">
      <div class="gantt-head"><h3>${icon('activity', 15)}任务 / 资源时间轴 <span style="font-weight:500;font-size:10.5px;color:#879bac">08:00–18:00 · ${optimized ? '优化后排期' : '当前排期'}</span></h3><div class="gantt-legend"><span class="legend-item"><i class="legend-swatch" style="background:#12a3a0"></i>电力巡检</span><span class="legend-item"><i class="legend-swatch" style="background:#ef7623"></i>应急测绘</span><span class="legend-item"><i class="legend-swatch" style="background:#2799cb"></i>城市巡查</span><span class="legend-item"><i class="legend-swatch" style="background:#fff;border:2px solid #e5484d"></i>冲突标记</span></div></div>
      <div class="gantt-wrap"><div class="gantt-inner">
        <div class="gantt-hours">${hours.map((h) => `<div class="gantt-hour">${pad2(h)}:00</div>`).join('')}</div>
        <div style="position:relative">${rows}<div class="gantt-now" style="left:${nowLeft}"></div></div>
      </div></div>
      <div class="gantt-footnote">${icon('info', 12)}<span>每格 1 小时；时间轴为演示日模拟排期，红色描边表示仍存在时空/资源冲突，优化后自动消除。应急任务优先级最高，常规巡检自动让行。</span></div>
    </section>`;
  }
  function renderEntTasks() {
    const en = state.enterprise; const c = entCounts(); const optimized = !!en.optimization && c.issues.length === 0;
    const filter = en.filter || 'all';
    const filters = [['all', '全部任务'], ['inspection', '电力巡检'], ['emergency_survey', '应急测绘'], ['city', '城市巡查']];
    const filtered = filter === 'all' ? en.tasks : en.tasks.filter((t) => t.type === filter);
    return `${renderGantt(en.tasks, c.issues, optimized)}
      <section class="panel table-card">
        <div class="table-head"><div><h3>${icon('calendar', 15)}任务清单与资源指派</h3><p>${en.tasks.length} 项任务 · ${en.tasks.filter((t) => t.emergency).length} 项应急 · 所有指派均经过 RID / 资质 / 保险校验</p></div>
        <div class="filter-chips">${filters.map(([k, label]) => `<button class="filter-chip ${filter === k ? 'active' : ''}" data-action="task-filter" data-filter="${k}">${label}</button>`).join('')}</div></div>
        <div class="table-scroll"><table class="data-table"><thead><tr><th>编号</th><th>任务 / 地点</th><th>类型</th><th>时段</th><th>机组与高度层</th><th>RID</th><th>预审</th><th>状态</th></tr></thead><tbody>${entTaskRowsHtml(filtered, true)}</tbody></table></div>
      </section>`;
  }
  function renderEntConflicts() {
    const en = state.enterprise; const c = entCounts(); const issues = c.issues;
    if (!issues.length) {
      const changes = en.optimization ? en.optimization.changes : [];
      return `<section class="panel"><div class="empty-success fade-up">
        <div class="success-orb">${icon('checkCircle', 30)}</div>
        <h3>冲突与预警已全部清零</h3>
        <p>AI 调度参谋已自动完成 ${changes.length} 项调整，预审评分由 <b>${en.optimization ? en.optimization.beforeScore : 98}</b> 提升至 <b>${en.optimization ? en.optimization.afterScore || 98 : 98}</b>；当前 ${en.tasks.length} 项任务的时空冲突、临时管制、RID、资质与保险检查全部通过，可进入批量报备预审。</p>
        <div class="btn-row" style="margin:5px 0 4px"><button class="btn btn-primary" data-action="ent-nav" data-section="filings">${icon('fileCheck', 15)}进入批量报备预审</button><button class="btn btn-ghost" data-action="ent-nav" data-section="tasks">${icon('calendar', 15)}查看新排期</button></div>
        <div class="change-log">${changes.map((ch, i) => `<div class="change-log-item"><span class="num">${pad2(i + 1)}</span><div><b>${esc(ch.title)}</b>${esc(ch.detail)}</div></div>`).join('')}</div>
        <div class="modal-note" style="max-width:820px;margin:6px 0 0;text-align:left">${icon('info', 13)}<span>以上为演示级自动排期结果，不代表真实空域审批或运行许可；实际运行需结合主管部门要求与现场条件人工复核。</span></div>
      </div></section>`;
    }
    const cards = issues.slice().sort((a, b) => (a.severity === 'blocker' ? 0 : 1) - (b.severity === 'blocker' ? 0 : 1)).map((i) => {
      const isBlock = i.severity === 'blocker';
      const task = en.tasks.find((t) => t.id === i.taskId);
      return `<article class="panel conflict-card ${isBlock ? 'blocker' : 'warning'}">
        <div class="conflict-head"><h3>${icon(isBlock ? 'xCircle' : 'alertCircle', 17)}<span>${esc(i.title)}</span></h3><span class="pill ${isBlock ? 'pill-red' : 'pill-amber'}">${isBlock ? '阻断项' : '预警'} · ${esc(i.code)}</span></div>
        <div class="conflict-meta"><span class="task-id">${esc(i.taskId)}</span>${i.relatedTaskId ? `<span class="task-id">关联 ${esc(i.relatedTaskId)}</span>` : ''}${task ? typePill(task) : ''}<span class="muted" style="font-size:10.5px">类别：${esc({ dynamic: '动态管制', geographic: '地理管控', rid: 'RID 远程识别', pilot: '人员资质', aircraft: '航空器能力', task: '任务时空冲突', resource: '资源占用', weather: '气象', altitude: '高度'}[i.category] || i.category)}</span></div>
        <p class="conflict-detail">${esc(i.detail)}</p>
        <div class="conflict-advice">${icon('sparkles', 13)}<span><b>AI 调度建议：</b>${esc(i.advice)}</span></div>
      </article>`;
    }).join('');
    return `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:11px"><div><span class="pill pill-red">${icon('alert', 11)} 阻断 ${c.blockers} 项</span> <span class="pill pill-amber" style="margin-left:4px">预警 ${c.warnings} 项</span> <span class="muted" style="font-size:11px;margin-left:6px">当前预审评分 ${E.scoreIssues(issues)} · 可一键自动消解</span></div><button class="btn btn-primary btn-sm" data-action="optimize-enterprise">${icon('sparkles', 14)}AI 一键智能排期，自动消解全部冲突</button></div>
    <div class="conflict-list fade-up">${cards}</div>`;
  }
  function renderEntFilings() {
    const c = entCounts(); const en = state.enterprise; const issues = c.issues;
    const cards = en.tasks.map((t) => {
      const { review } = entReview(t);
      const fails = review.items.filter((i) => !i.pass);
      const cls = review.score >= 90 ? 'good' : review.score >= 70 ? 'mid' : 'bad';
      const ac = E.getAircraft(t) || {}; const p = E.getPilot(t) || {};
      return `<article class="panel review-card">
        <div class="review-card-head"><div class="review-title-mini"><b>${esc(t.id)} · ${esc(t.title)}</b><span>${E.fmtRange(t.startMin, t.endMin)} · ${esc(p.name || '待匹配')} / ${esc(ac.name || '待匹配')} · ${typePill(t)}</span></div><div class="score-badge ${cls}"><b>${review.score}</b><span>${review.passCount}/${review.total} 项通过</span></div></div>
        <div class="review-mini-checks">${review.items.map((it) => `<span class="review-mini-check ${it.pass ? '' : 'fail'}">${icon(it.pass ? 'check' : 'x', 10)} ${esc(it.label.split('与')[0].split(' / ')[0].replace('最大飞行高度符合演示限高', '高度合规').replace('起降点', '坐标').replace('与其他飞行任务无时空冲突', '任务间隔'))}</span>`).join('')}</div>
        <div class="review-card-foot"><span>${fails.length ? `需补正：${fails.map((f) => esc(f.label)).join('、')}` : '预审通过 · 可生成辅助报备单'}</span><button class="link-btn" data-action="generate-task-review" data-id="${t.id}">${icon('fileText', 12)}生成预审单</button></div>
      </article>`;
    }).join('');
    const ready = en.tasks.filter((t) => entReview(t).review.passCount === 10).length;
    return `<div class="panel" style="padding:11px 13px;margin-bottom:12px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
        <div style="display:flex;align-items:center;gap:9px;flex-wrap:wrap"><span class="pill pill-teal">${icon('fileCheck', 12)} 批量预审 ${en.tasks.length} 项</span><span class="pill pill-green">${ready} 项可直接报备</span>${en.tasks.length - ready ? `<span class="pill pill-red">${en.tasks.length - ready} 项需补正 / 优化</span>` : ''}<span class="muted" style="font-size:11px">均分 ${c.avgReview} 分 · 预审为模拟规则，最终以官方为准</span></div>
        <div class="btn-row"><button class="btn btn-soft btn-sm" data-action="download-batch-review">${icon('download', 14)}导出批量预审报告</button>${issues.length ? `<button class="btn btn-primary btn-sm" data-action="optimize-enterprise">${icon('sparkles', 14)}一键优化后批量通过</button>` : ''}</div>
      </div>
      <div class="review-grid fade-up">${cards}</div>`;
  }

  function renderEntFleet() {
    const fleetCards = DATA.enterpriseFleet.map((ac) => {
      const checks = E.ridChecksForAircraft(ac);
      const pass = checks.filter((c) => c.pass).length;
      const alert = !ac.ridOnline || !ac.ridEnabled;
      const warn = ac.firmware !== '正常';
      const cls = alert ? 'red' : warn ? 'amber' : 'green';
      const alertTxt = alert ? `${ac.name} RID 广播离线：连续心跳丢失（模拟），已从调度池剔除` : warn ? `${ac.firmwareNote}` : `RID 自检 ${pass}/${checks.length} 通过 · 可执行任务`;
      return `<article class="panel fleet-card ${alert ? 'alert' : warn ? 'warn' : ''}">
        <div class="fleet-card-head"><div class="fleet-head"><div class="fleet-ico">${icon('drone', 17)}</div><div><b>${esc(ac.name)} <span style="font-family:var(--mono);font-size:9.5px;color:#7890a3;font-weight:600">${esc(ac.id)}</span></b><span>${esc(ac.model)}</span></div></div><span class="pill pill-${alert ? 'red' : warn ? 'amber' : 'green'}">${icon(ac.ridOnline ? 'wifi' : 'wifiOff', 10)} ${esc(ac.status)}</span></div>
        <div class="fleet-specs">
          <div class="spec"><span>RID 信号</span><b class="mono">${ac.ridOnline ? ac.ridSignal + '%' : '0% · 离线'}</b></div>
          <div class="spec"><span>电量</span><b class="mono">${ac.batteryPct}%</b></div>
          <div class="spec"><span>演示限高</span><b class="mono">${ac.maxAltM} m</b></div>
          <div class="spec" style="grid-column:span 2"><span>SN / 实名绑定</span><b class="mono">${esc(ac.sn)}</b></div>
          <div class="spec"><span>保险有效至</span><b class="mono">${esc(ac.insuranceValidUntil.slice(5))}</b></div>
        </div>
        <div class="fleet-alert ${cls}">${icon(alert ? 'alertCircle' : warn ? 'alert' : 'checkCircle', 12)}<span>${esc(alertTxt)}</span></div>
        <div class="btn-row" style="margin-top:8px"><button class="link-btn" data-action="rid-open" data-id="${ac.id}">${icon('radio', 12)}在 RID 监测中查看 ${icon('chevronRight', 11)}</button><span class="muted" style="font-size:9.5px;margin-left:auto">${esc(ac.base)}</span></div>
      </article>`;
    }).join('');
    const pilotCards = DATA.pilots.map((p) => {
      const licDays = E.daysBetween(DATA.meta.demoDate, p.licenseValidUntil);
      const insDays = E.daysBetween(DATA.meta.demoDate, p.insuranceValidUntil);
      const alerts = [];
      if (insDays < 0) alerts.push(`保险已过期 ${Math.abs(insDays)} 天`); else if (insDays <= DATA.thresholds.insuranceWarnDays) alerts.push(`保险临期：还剩 ${insDays} 天（${p.insuranceValidUntil} 到期）`);
      if (licDays < 0) alerts.push(`执照已过期 ${Math.abs(licDays)} 天`); else if (licDays <= DATA.thresholds.licenseWarnDays) alerts.push(`执照临期：还剩 ${licDays} 天`);
      const alert = alerts.length > 0;
      return `<article class="panel pilot-card ${alert ? 'alert' : ''}">
        <div class="pilot-card-head"><div class="pilot-avatar">${esc(p.name.slice(0, 1))}</div><div><b>${esc(p.name)}</b><span>${esc(p.role)} · ${esc(p.licenseType)}</span></div></div>
        <div class="pilot-meta">
          <div><span>执照有效期</span><b style="font-family:var(--mono);font-size:10px">${esc(p.licenseValidUntil)}</b></div>
          <div><span>保险有效期</span><b style="font-family:var(--mono);font-size:10px">${esc(p.insuranceValidUntil)}</b></div>
          <div><span>可执行任务</span><b style="font-size:9.5px;color:#3d5c74;text-align:right">${esc(p.quals.join(' / '))}</b></div>
        </div>
        <div class="fleet-alert ${alert ? 'amber' : 'green'}">${icon(alert ? 'alert' : 'checkCircle', 12)}<span>${alert ? alerts.join('；') + '，AI 自动换人' : `证照与保险均有效 · 执照剩余 ${licDays} 天`}</span></div>
      </article>`;
    }).join('');
    return `<div class="section-subhead"><div><h3>${icon('drone', 16)}航空器机队 <span style="font-family:var(--mono);font-size:11px;color:#869cad;font-weight:500">FLEET · ${DATA.enterpriseFleet.length} 架</span></h3><p>RID 广播在线状态、实名绑定、电量与固件版本（演示数据）</p></div><span class="pill pill-teal">${icon('cpu', 11)} 机队 RID 在线 ${DATA.enterpriseFleet.filter((a) => a.ridOnline).length}/${DATA.enterpriseFleet.length}</span></div>
      <div class="fleet-grid">${fleetCards}</div>
      <div class="section-subhead"><div><h3>${icon('users', 16)}飞手与资质 <span style="font-family:var(--mono);font-size:11px;color:#869cad;font-weight:500">PILOTS · ${DATA.pilots.length} 人</span></h3><p>执照等级、保险有效期与任务资质匹配；临期/过期自动预警并参与排期约束</p></div><span class="pill pill-green">${icon('shield', 11)} 演示日 ${esc(DATA.meta.demoDate)}</span></div>
      <div class="pilot-grid">${pilotCards}</div>`;
  }

  function entRidAlerts() {
    const base = [
      { id: 'a-u04', severity: 'red', title: '巡检四号（U04）RID 广播离线', detail: '连续 3 次心跳未收到广播（模拟），已从可调度机组中剔除；E-02 原指派已由 AI 建议更换为备用六号。', time: '11:42', aircraftId: 'U04' },
      { id: 'a-u05', severity: 'amber', title: '测绘五号（U05）固件版本偏旧', detail: 'RID 广播在线但固件版本偏旧（演示提示），建议起飞前升级飞控与 RID 模块。', time: '11:38', aircraftId: 'U05' },
      { id: 'a-hb', severity: 'teal', title: '机队 RID 心跳巡检完成', detail: '5/6 架航空器 RID 广播在线；实名绑定、广播开关已核验（模拟）。', time: '11:35', aircraftId: '' },
    ];
    return [...state.enterprise.ridExtraAlerts, ...base].sort((a, b) => String(b.time).localeCompare(String(a.time)));
  }
  function entRidState() {
    const en = state.enterprise;
    const ac = DATA.enterpriseFleet.find((a) => a.id === en.ridSelected) || DATA.enterpriseFleet[0];
    const simActive = en.ridSim && en.ridSim.aircraftId === ac.id && Date.now() < en.ridSim.until;
    const displayAc = Object.assign({}, ac, { ridOnline: ac.ridOnline && !simActive, status: simActive ? 'RID 信号中断（模拟）' : ac.status });
    const sampleTask = (en.tasks.find((t) => t.aircraftId === ac.id) || { center: [113.736, 34.790], altMinM: 60, altMaxM: 100, isPersonal: false });
    const frame = E.simulateRidFrame(displayAc, sampleTask, en.ridTick || 2);
    return { ac, displayAc, simActive, frame, online: frame.online };
  }
  function renderEntRid() {
    const rs = entRidState(); const en = state.enterprise; const frame = rs.frame; const online = rs.online;
    const alerts = entRidAlerts();
    const onlineFleet = DATA.enterpriseFleet.filter((a) => a.ridOnline && !(en.ridSim && en.ridSim.aircraftId === a.id && Date.now() < en.ridSim.until)).length;
    const rows = DATA.enterpriseFleet.map((ac) => {
      const simActive = en.ridSim && en.ridSim.aircraftId === ac.id && Date.now() < en.ridSim.until;
      const on = ac.ridOnline && !simActive;
      const sig = on ? ac.ridSignal : 0;
      const barsCls = !on ? '' : ac.firmware !== '正常' ? 'warn' : 'on';
      return `<button class="rid-aircraft-row ${en.ridSelected === ac.id ? 'active' : ''} ${!on ? 'offline' : ''}" data-action="rid-select" data-id="${ac.id}">
        <div class="rid-row-main"><b>${esc(ac.name)} <span style="font-family:var(--mono);font-size:9px;color:#8398aa;font-weight:500">${esc(ac.id)}</span></b><span>${esc(ac.model)} · ${esc(ac.sn)}</span></div>
        <span class="signal-bars ${barsCls}"><i></i><i></i><i></i><i></i></span>
        <span class="pill ${!on ? 'pill-red' : 'pill-green'}" style="padding:2px 6px;font-size:9px">${simActive ? '中断' : !on ? '离线' : ac.ridSignal + '%'}</span>
      </button>`;
    }).join('');
    const gridCells = online
      ? `<div class="telemetry-cell"><span>广播 SN</span><b data-e-rid="sn">${esc(frame.sn)}</b></div>
         <div class="telemetry-cell"><span>经度 (Lon)</span><b data-e-rid="lon">${frame.lon.toFixed(5)}</b></div>
         <div class="telemetry-cell"><span>纬度 (Lat)</span><b data-e-rid="lat">${frame.lat.toFixed(5)}</b></div>
         <div class="telemetry-cell"><span>高度 (m)</span><b data-e-rid="alt">${frame.altM}</b></div>
         <div class="telemetry-cell"><span>速度 (m/s)</span><b data-e-rid="speed">${frame.speedMs}</b></div>
         <div class="telemetry-cell"><span>航向 (°)</span><b data-e-rid="heading">${frame.headingDeg}</b></div>
         <div class="telemetry-cell"><span>信号强度 (%)</span><b data-e-rid="signal">${frame.signalPct}</b></div>
         <div class="telemetry-cell"><span>电池电量 (%)</span><b data-e-rid="battery">${frame.batteryPct}</b></div>
         <div class="telemetry-cell"><span>控制站</span><b style="font-size:10px">${esc(rs.ac.base)}</b></div>`
      : `<div class="telemetry-cell" style="grid-column:1/-1"><span>RID 广播帧</span><b style="color:#ffb3b3">${esc(frame.status || '未收到广播')} · 无法解析身份/位置/速度</b></div>
         <div class="telemetry-cell"><span>广播 SN</span><b>${esc(rs.ac.sn)}</b></div>
         <div class="telemetry-cell"><span>实名绑定</span><b>已登记</b></div>
         <div class="telemetry-cell"><span>处理建议</span><b style="font-size:10px">上电重检 / 换在线机</b></div>`;
    const alertItems = alerts.map((a) => `<div class="alert-item ${a.severity}"><span class="alert-dot"></span><div class="alert-body"><b>${esc(a.title)}</b><span>${esc(a.detail)}</span></div><span class="alert-time">${esc(a.time)}</span></div>`).join('');
    return `<div class="rid-layout fade-up">
      <section class="panel rid-radar-panel">
        <h3>${icon('radio', 15)}RID 广播态势</h3>
        <div class="big-radar">
          <div class="radar-cross-h"></div><div class="radar-cross-v"></div>
          <div class="radar-sweep ${online ? '' : 'off'}"></div>
          ${online ? `<span class="radar-blip" style="left:66%;top:31%"></span><span class="radar-blip" style="left:34%;top:62%;width:4px;height:4px"></span><span class="radar-blip" style="left:49%;top:37%;width:4px;height:4px"></span>` : `<span class="radar-blip red" style="left:61%;top:40%"></span>`}
          <div class="rid-radar-center" style="display:flex;flex-direction:column;align-items:center;gap:3px">${icon(online ? 'drone' : 'wifiOff', 26)}<span style="font-size:9px;color:${online ? '#8ff2e7' : '#ffb3b3'};font-weight:700">${online ? 'RID ONLINE' : 'NO SIGNAL'}</span></div>
          <span class="radar-range-label">模拟探测域 · 示意</span>
        </div>
        <div class="rid-readout">
          <div><span>机队在线</span><b>${onlineFleet} / ${DATA.enterpriseFleet.length}</b></div>
          <div><span>今日异常事件</span><b>${alerts.filter((a) => a.severity === 'red').length} 起</b></div>
          <div><span>心跳周期</span><b>实时模拟</b></div>
          <div><span>数据口径</span><b>演示遥测</b></div>
        </div>
        <div class="plan-footnote">${icon('info', 12)}<span>RID 相当于无人机“电子车牌”：广播身份、位置、速度、高度与控制站信息。此面板为模拟遥测，不代表真实设备检测结果。</span></div>
      </section>
      <section class="panel rid-list">
        <h3>${icon('drone', 15)}机队 RID 状态 <span class="muted" style="font-weight:500;font-size:10px">点击切换</span></h3>
        ${rows}
      </section>
      <section class="panel rid-live-panel">
        <div class="rid-live-head"><div><h3>${icon('activity', 15)}RID 实时广播帧 · ${esc(rs.ac.name)}</h3><p>模拟解析：身份 · 位置 · 速度 · 高度 · 控制站</p></div><span class="pill ${online ? 'pill-green' : 'pill-red'}">${icon(online ? 'wifi' : 'wifiOff', 11)} ${online ? '广播正常' : rs.simActive ? '模拟中断' : '离线'}</span></div>
        <div class="rid-big-readout">
          <div class="rid-big-top"><b>${icon(online ? 'radio' : 'wifiOff', 13)}${online ? 'REMOTE ID 广播帧' : '未收到 RID 广播'}</b><span data-e-rid="timestamp">${esc((frame.timestamp || DATA.meta.demoDate + ' ' + DATA.meta.demoClock))}</span></div>
          <div class="telemetry-grid">${gridCells}</div>
        </div>
        <div class="rid-actions-row">
          <button class="btn btn-primary btn-sm" style="flex:1" data-action="rid-simulate" ${!rs.ac.ridOnline || rs.simActive ? 'disabled' : ''}>${icon('alert', 14)}${rs.simActive ? '信号中断模拟中…' : '模拟一次 RID 信号中断'}</button>
          <button class="btn btn-ghost btn-sm" data-action="rid-refresh">${icon('refresh', 14)}刷新扫描</button>
        </div>
        <div class="plan-footnote">${icon('info', 12)}<span>${online ? '“模拟信号中断”会在 3.5 秒内让该机广播掉线并产生告警，随后自动恢复，用于演示飞行中 RID 状态监测。' : '该机当前 RID 离线，无法生成广播帧；调度引擎已将其从任务指派中剔除。'}</span></div>
      </section>
      <section class="panel alerts-panel" style="grid-column:1/-1">
        <h3>${icon('bell', 15)}RID 告警与事件 <span class="muted" style="font-weight:500;font-size:10px">模拟 · 实时滚动</span></h3>
        <div class="alert-list" style="max-height:170px">${alertItems}</div>
      </section>
    </div>`;
  }

  function combinedLedger() {
    const personalMapped = (state.records || []).map((r) => ({
      id: r.id, date: r.date, time: r.timeRange || r.time, task: r.purpose ? `${r.taskKind || '个人娱乐'}｜${r.purpose}` : (r.task || '个人飞行'),
      pilot: r.pilotName || '小郑', aircraft: r.aircraftName || '', rid: r.ridStatus || '全程在线', risk: (r.score || 98) >= 90 ? '低风险' : '中风险', status: '已归档', source: '个人端',
    }));
    return [...personalMapped, ...state.ledger];
  }
  function renderEntLedger() {
    const rows = combinedLedger();
    const ridAll = rows.length ? Math.round((rows.filter((r) => /全程在线|在线/.test(r.rid)).length / rows.length) * 100) : 100;
    return `<div class="ledger-summary">
      <div class="panel ledger-stat"><div class="ico">${icon('ledger', 18)}</div><div><b>${rows.length}</b><span>可追溯飞行记录（含演示归档）</span></div></div>
      <div class="panel ledger-stat"><div class="ico" style="background:var(--green-soft);color:var(--green)">${icon('radio', 18)}</div><div><b>${ridAll}%</b><span>飞行记录 RID 全程在线率</span></div></div>
      <div class="panel ledger-stat"><div class="ico" style="background:var(--blue-soft);color:#167ca8">${icon('shield', 18)}</div><div><b>100%</b><span>预审—飞行—归档闭环覆盖率</span></div></div>
    </div>
    <section class="panel table-card">
      <div class="table-head"><div><h3>${icon('ledger', 15)}飞行合规台账 <span style="font-weight:500;font-size:10.5px;color:#879bac">含个人端归档记录</span></h3><p>每次飞行自动归集：时间、机组、RID 状态、风险等级与任务来源</p></div><div class="btn-row"><button class="btn btn-soft btn-sm" data-action="ledger-report">${icon('fileText', 14)}生成复盘简报</button><button class="btn btn-primary btn-sm" data-action="ledger-csv">${icon('download', 14)}导出 CSV 台账</button></div></div>
      <div class="table-scroll"><table class="data-table"><thead><tr><th>记录编号</th><th>日期 / 时段</th><th>任务</th><th>飞手</th><th>航空器</th><th>RID 状态</th><th>风险</th><th>来源</th><th>状态</th></tr></thead><tbody>
        ${rows.map((r) => `<tr><td><span class="task-id">${esc(r.id)}</span></td><td><strong style="font-family:var(--mono);font-size:10.5px">${esc(r.date)}</strong><div style="font-size:9.5px;color:#8a9eae">${esc(r.time || '')}</div></td><td><div class="task-title-cell"><b>${esc(r.task)}</b></div></td><td>${esc(r.pilot)}</td><td>${esc(r.aircraft)}</td><td><span class="rid-indicator on">${icon('wifi', 12)}${esc(r.rid)}</span></td><td><span class="pill pill-green">${esc(r.risk)}</span></td><td><span class="pill pill-gray">${esc(r.source)}</span></td><td><span class="status-pill ${statusClass(r.status)}"><span class="dot"></span>${esc(r.status)}</span></td></tr>`).join('')}
      </tbody></table></div>
    </section>
    <div class="modal-note" style="margin-top:12px">${icon('info', 13)}<span>台账为演示数据，用于展示“飞前预审—飞中 RID 监测—飞后自动归档”的闭环；个人端完成飞行演示后，记录会自动出现在此台账中（保存在本机浏览器）。</span></div>`;
  }

  function renderEnterpriseView() {
    const section = state.enterprise.section;
    let content = '';
    if (section === 'tasks') content = renderEntTasks();
    else if (section === 'conflicts') content = renderEntConflicts();
    else if (section === 'filings') content = renderEntFilings();
    else if (section === 'fleet') content = renderEntFleet();
    else if (section === 'rid') content = renderEntRid();
    else if (section === 'ledger') content = renderEntLedger();
    else content = renderEntOverview();
    return `<div class="enterprise-layout">
      ${renderEnterpriseSidebar()}
      <main class="ent-main">${entTopbar()}<div class="fade-up">${content}</div></main>
    </div>${renderFooterNote()}`;
  }

  /* ============================================================
     6. 报告生成、弹窗
     ============================================================ */
  function buildPersonalMaterialText() {
    const p = state.personal; const opt = p.opt;
    const cur = opt ? (p.adopted && opt.after ? opt.after : opt.before) : buildEvaluation(p.plan);
    const review = E.materialReview(cur.task, cur.issues);
    const changes = p.lastAdoption ? p.lastAdoption.changes : (opt && opt.changes ? opt.changes : []);
    return AI.generateMaterialText(p.plan, cur.task, review, changes);
  }
  function buildTaskReviewText(task) {
    const { issues, review } = entReview(task);
    const ac = E.getAircraft(task) || {}; const p = E.getPilot(task) || {};
    const lines = [];
    lines.push(`郑飞通 · 企业飞行任务预审单（演示生成）`);
    lines.push('────────────────────────────────────────');
    lines.push(`预审时间：${DATA.meta.demoDate} ${DATA.meta.demoClock}（演示时钟）`);
    lines.push(`任务编号：${task.id}    任务类型：${task.typeLabel}    优先级：${task.priority === 'emergency' ? '应急' : task.priority === 'high' ? '高优' : '常规'}`);
    lines.push(`任务名称：${task.title}`);
    lines.push(`作业地点：${task.locationName}（示意坐标 ${task.center[0].toFixed(5)}, ${task.center[1].toFixed(5)}；半径 ${task.radiusKm} km）`);
    lines.push(`计划时段：${E.fmtRange(task.startMin, task.endMin)}（${E.fmtDuration(task.endMin - task.startMin)}）；高度层 ${task.altMinM}–${task.altMaxM} m`);
    lines.push(`机组指派：${p.name || '待匹配'}（${p.licenseType || '—'}，执照至 ${p.licenseValidUntil || '—'}，保险至 ${p.insuranceValidUntil || '—'}）`);
    lines.push(`航空器：${ac.name || '待匹配'}（${ac.model || '—'}），SN ${ac.sn || '—'}；RID ${ac.ridSupported && ac.ridEnabled && ac.ridOnline ? '支持 / 已开启 / 在线' : '未通过'}`);
    lines.push('');
    lines.push(`一、预审结论：${review.score} 分（${review.passCount}/${review.total} 项通过） · ${E.verdict(E.scoreIssues(issues), issues).label}`);
    lines.push('二、10 项预审清单');
    review.items.forEach((it) => lines.push(`[${it.pass ? '✓' : '×'}] ${it.label}：${it.detail}`));
    lines.push('三、冲突与预警明细');
    if (!issues.length) lines.push('无 — 未发现阻断或预警项。');
    else issues.forEach((i, idx) => lines.push(`${idx + 1}. [${i.severity === 'blocker' ? '阻断' : '预警'}] ${i.title}\n   说明：${i.detail}\n   AI 建议：${i.advice}`));
    lines.push('');
    lines.push('四、合规声明');
    lines.push('1. 本预审单由郑飞通演示级规则引擎与 AI 辅助生成，数据为模拟数据，不代表官方 UOM 受理或批准；');
    lines.push('2. 报备前请以 UOM 官方字段与主管部门要求为准，并完成人工复核；');
    lines.push('3. 真实飞行须取得官方批准，并全程保持 RID 广播开启、按批准的空域、时段与高度飞行。');
    lines.push('────────────────────────────────────────');
    lines.push('郑飞通 · 让每一次起飞，有备而来');
    return lines.join('\n');
  }
  function buildBatchReviewReport() {
    const en = state.enterprise; const c = entCounts();
    const lines = [];
    lines.push('郑飞通 · 企业批量报备预审报告（演示生成）');
    lines.push('════════════════════════════════════════');
    lines.push(`生成时间：${DATA.meta.demoDate} ${DATA.meta.demoClock}（演示时钟）`);
    lines.push(`任务总数：${en.tasks.length}；可报备：${en.tasks.filter((t) => entReview(t).review.passCount === 10).length}；需补正：${en.tasks.filter((t) => entReview(t).review.passCount < 10).length}`);
    lines.push(`当前冲突/预警：${c.issues.length} 项（阻断 ${c.blockers} / 预警 ${c.warnings}）；预审均分：${c.avgReview}`);
    lines.push('');
    en.tasks.forEach((t) => {
      const { issues, review } = entReview(t);
      const ac = E.getAircraft(t) || {}; const p = E.getPilot(t) || {};
      lines.push(`■ ${t.id}｜${t.title}`);
      lines.push(`  时段：${E.fmtRange(t.startMin, t.endMin)}｜类型：${t.typeLabel}｜地点：${t.locationName}`);
      lines.push(`  机组：${p.name || '—'} / ${ac.name || '—'}｜RID：${ac.ridOnline ? '在线' : '离线'}｜预审：${review.score} 分（${review.passCount}/${review.total}）`);
      if (issues.length) issues.forEach((i) => lines.push(`  - [${i.severity === 'blocker' ? '阻断' : '预警'}] ${i.title}：${i.advice}`));
      else lines.push('  - 全部检查通过。');
      lines.push('');
    });
    lines.push('说明：演示数据与演示规则，不代表官方审批结果；正式报备请以 UOM 官方渠道为准。');
    lines.push('郑飞通 · 让每一次起飞，有备而来');
    return lines.join('\n');
  }
  function buildLedgerReport() {
    const rows = combinedLedger(); const c = entCounts();
    const lines = [];
    lines.push('郑飞通 · 低空运行合规复盘简报（演示生成）');
    lines.push('════════════════════════════════════════');
    lines.push(`生成时间：${DATA.meta.demoDate} ${DATA.meta.demoClock}（演示时钟）`);
    lines.push(`一、今日运行概况`);
    lines.push(`- 排期任务：${c.tasks.length} 项（电力巡检 ${c.tasks.filter((t) => t.type === 'inspection').length} 项、应急测绘 ${c.tasks.filter((t) => t.type === 'emergency_survey').length} 项、城市巡查 ${c.tasks.filter((t) => t.type === 'city').length} 项）`);
    lines.push(`- 当前冲突/预警：${c.issues.length} 项；预审评分：${E.scoreIssues(c.issues)} 分`);
    lines.push(`- 机队 RID 在线：${c.fleetOnline}/${c.fleetTotal} 架；任务 RID 合规率：${c.ridPct}%`);
    lines.push(`- 可追溯飞行记录：${rows.length} 条`);
    lines.push('');
    lines.push('二、今日自动调整记录（演示）');
    if (state.enterprise.optimization && state.enterprise.optimization.changes.length) {
      state.enterprise.optimization.changes.forEach((ch, i) => lines.push(`${i + 1}. ${ch.title}：${ch.detail}`));
    } else lines.push('暂无自动调整记录（尚未执行一键智能排期或当前排期无冲突）。');
    lines.push('');
    lines.push('三、RID 告警摘要（模拟）');
    entRidAlerts().forEach((a) => lines.push(`- [${a.time}] ${a.title}：${a.detail}`));
    lines.push('');
    lines.push('四、飞行台账');
    if (!rows.length) lines.push('暂无归档记录。');
    else rows.forEach((r) => lines.push(`- ${r.id}｜${r.date} ${r.time}｜${r.task}｜${r.pilot} / ${r.aircraft}｜RID ${r.rid}｜${r.status}`));
    lines.push('');
    lines.push('说明：以上均为演示数据与模拟遥测，不构成真实运行或官方合规审计结论；正式运行须以主管部门要求为准。');
    lines.push('郑飞通 · 让每一次起飞，有备而来');
    return lines.join('\n');
  }
  function openReportModal(title, text, filename) {
    state.modal = { type: 'report', title, text, filename };
    renderModal();
  }
  function openMaterialModal() {
    const p = state.personal; const cur = personalCurrentEvaluation();
    const blockers = cur.issues.filter((i) => i.severity === 'blocker').length;
    if (blockers > 0) { toast('仍有阻断项，请先采纳 AI 优化方案后再生成辅助材料', 'error'); return; }
    p.materialGenerated = true; p.materialText = buildPersonalMaterialText();
    state.modal = { type: 'material', text: p.materialText };
    render(); renderModal();
  }
  function renderModal() {
    if (!state.modal) { modalEl.innerHTML = ''; return; }
    const m = state.modal; let html = '';
    if (m.type === 'material') {
      html = `<div class="modal modal-lg" role="dialog" aria-modal="true">
        <div class="modal-head"><div><h3>${icon('fileText', 18)}辅助报备材料（演示生成）</h3><p>郑飞通已把预审清单、优化说明、RID 状态整理成可核对的辅助报备单</p></div><button class="modal-close" data-action="close-modal">${icon('x', 16)}</button></div>
        <div class="modal-body"><div class="modal-note">${icon('shield', 14)}<span>这是辅助整理材料，<b>不是官方申请表，也不代表已向 UOM 提交或获批</b>。请复制/下载后，按照 UOM 官方 App 或网站的实际字段逐项填写并提交；官方审批结果为准。</span></div><div class="material-pre" id="material-pre">${esc(m.text)}</div></div>
        <div class="modal-foot"><button class="btn btn-ghost" data-action="close-modal">关闭</button><button class="btn btn-soft" data-action="copy-material">${icon('copy', 14)}复制材料</button><button class="btn btn-primary" data-action="download-material">${icon('download', 14)}下载 TXT</button></div>
      </div>`;
    } else if (m.type === 'report') {
      html = `<div class="modal modal-lg" role="dialog" aria-modal="true">
        <div class="modal-head"><div><h3>${icon('fileText', 18)}${esc(m.title)}</h3><p>演示生成 · 可复制或下载用于复盘与展示</p></div><button class="modal-close" data-action="close-modal">${icon('x', 16)}</button></div>
        <div class="modal-body"><div class="material-pre">${esc(m.text)}</div></div>
        <div class="modal-foot"><button class="btn btn-ghost" data-action="close-modal">关闭</button><button class="btn btn-soft" data-action="copy-report">${icon('copy', 14)}复制</button><button class="btn btn-primary" data-action="download-report">${icon('download', 14)}下载 TXT</button></div>
      </div>`;
    } else if (m.type === 'settings') {
      const c = state.aiConfig; const ms = state.modalSettings || {};
      const tr = ms.testResult;
      html = `<div class="modal" role="dialog" aria-modal="true">
        <div class="modal-head"><div><h3>${icon('sparkles', 18)}混合 AI 设置</h3><p>在线大模型优先增强解释；未配置、超时或报错时自动切换本地离线引擎</p></div><button class="modal-close" data-action="close-modal">${icon('x', 16)}</button></div>
        <div class="modal-body">
          <div class="modal-note">${icon('lock', 14)}<span><b>隐私与稳定：</b>API Key 仅保存在当前浏览器会话（sessionStorage），请求由浏览器直接发往你填写的兼容服务商，不经过郑飞通服务器（本项目为纯静态原型）。即使在线模型不可用，所有演示流程仍由本地离线引擎完整运行。</span></div>
          <div class="settings-grid">
            <div class="form-group"><label class="label" for="ai-enabled">启用在线大模型增强</label><label class="switch" style="margin-top:2px"><input id="ai-enabled" type="checkbox" ${c.enabled ? 'checked' : ''} /><span class="switch-slider"></span></label></div>
            <div class="form-group"><label class="label" for="ai-base">API Base URL（OpenAI 兼容）</label><input id="ai-base" class="input" type="text" value="${esc(c.baseUrl)}" placeholder="https://api.openai.com/v1" /></div>
            <div class="form-group"><label class="label" for="ai-model">模型名称</label><input id="ai-model" class="input" type="text" value="${esc(c.model)}" placeholder="gpt-4o-mini / deepseek-chat / qwen-plus…" /></div>
            <div class="form-group"><label class="label" for="ai-key">API Key（仅当前会话保存）</label><input id="ai-key" class="input" type="password" value="${esc(c.apiKey || '')}" placeholder="sk-…" autocomplete="off" /></div>
            <div class="settings-tip">支持任何 OpenAI 兼容的 <code>/chat/completions</code> 接口（如 OpenAI、DeepSeek、通义千问兼容模式等）；服务商需允许浏览器跨域（CORS）请求。演示现场建议保持离线兜底；若要展示真实在线调用，请提前确认网络、CORS 与额度。</div>
            <div id="ai-test-result" class="test-result ${tr ? (tr.ok ? 'ok' : 'fail') : ''}" style="${tr ? '' : 'display:none'}">${tr ? esc(tr.text) : ''}</div>
          </div>
        </div>
        <div class="modal-foot"><button class="btn btn-ghost" data-action="close-modal">取消</button><button class="btn btn-soft" data-action="test-ai" ${ms.testing ? 'disabled' : ''}>${icon('wifi', 14)}${ms.testing ? '测试中…' : '测试连接'}</button><button class="btn btn-primary" data-action="save-ai">${icon('check', 14)}保存设置</button></div>
      </div>`;
    } else if (m.type === 'emergency') {
      html = renderEmergencyModal(m);
    }
    modalEl.innerHTML = `<div class="modal-backdrop" data-action="modal-backdrop">${html}</div>`;
  }
  function renderEmergencyModal(m) {
    const step = m.step || 0; const running = m.running; const em = m.result;
    const stepDefs = [
      ['识别灾情与空域约束', '读取模拟险情位置、临时管制与气象切片'],
      ['匹配可用机组与资质', '筛选 RID 在线、保险有效、具应急测绘资质的飞手与航空器'],
      ['搜索无冲突时段', '15 分钟粒度搜索，满足任务间隔与资源约束'],
      ['生成辅助报备并锁定任务', '输出应急飞行计划、预审结论与可出动机组'],
    ];
    const stepsHtml = stepDefs.map(([title, desc], i) => `<div class="em-step ${step > i ? 'done' : step === i && running ? 'active' : step > i && !running ? 'done' : ''}"><span class="n">${step > i || (step >= 4) ? '✓' : i + 1}</span><b>${title}</b><span style="font-size:9.5px;line-height:1.45">${desc}</span></div>`).join('');
    let body = `<div class="em-hero"><div class="em-hero-ico">${icon('alert', 20)}</div><div><b>${esc(DATA.emergencyDrill.title)}</b><p>${esc(DATA.emergencyDrill.description)}</p></div></div>
      <div class="em-steps">${stepsHtml}</div><div class="em-progress"><i style="width:${Math.min(100, step * 25)}%"></i></div>`;
    if (running) {
      body += `<div class="test-result" style="margin:0">${icon('sparkles', 14)} AI 调度参谋正在计算：${step < 4 ? stepDefs[Math.min(step, 3)][1] : '整理结果…'}</div>
        <div class="modal-note" style="margin-top:11px;margin-bottom:0">${icon('info', 13)}<span>应急演练为模拟场景，灵感来自 2026 年广西水灾中无人机参与应急救援的公开报道。真实应急飞行须服从主管部门统一指挥与现行法规要求。</span></div>`;
      return `<div class="modal modal-lg emergency-modal" role="dialog" aria-modal="true"><div class="modal-head"><div><h3>${icon('zap', 18)}应急演练 · 一键出动</h3><p>模拟郑州黄河沿岸防汛侦察突发指令</p></div><button class="modal-close" data-action="close-modal">${icon('x', 16)}</button></div><div class="modal-body">${body}</div></div>`;
    }
    if (em && em.found) {
      const t = em.task;
      body += `<div class="em-result fade-up">
        <div class="em-result-top"><div class="ok-ico">${icon('check', 16)}</div><div><b>已生成可执行的应急出动方案（演示）</b><span>在保证合规约束的前提下，优先保障应急救援时效</span></div></div>
        <div class="em-facts">
          <div class="em-fact"><span>锁定飞行时段</span><b class="mono">${E.fmtRange(t.startMin, t.endMin)}</b></div>
          <div class="em-fact"><span>执行机组</span><b>${esc(em.pilot.name)} · ${esc(em.pilot.licenseType)}</b></div>
          <div class="em-fact"><span>航空器</span><b>${esc(em.aircraft.name)} · RID ${em.aircraft.ridSignal}%</b></div>
          <div class="em-fact"><span>任务区域 / 高度层</span><b>${esc(t.locationName)}</b></div>
        </div>
        <div class="em-rationale">${(em.rationale || []).map((r) => `<div>${icon('checkCircle', 12)}<span>${esc(r)}</span></div>`).join('')}</div>
      </div>
      <div class="modal-note">${icon('info', 13)}<span>该方案由演示级规则引擎自动生成，已同步完成常规任务让行；真实应急任务须以主管部门指令与审批为准，并遵守临时空域管理要求。${m.autoOptimized ? '系统已自动完成全局冲突消解并将 E-08 加入今日任务。' : 'E-08 已加入今日任务排期。'}</span></div>`;
      return `<div class="modal modal-lg emergency-modal" role="dialog" aria-modal="true"><div class="modal-head"><div><h3>${icon('zap', 18)}应急演练 · 一键出动结果</h3><p>模拟指令 → 合规校核 → 机组锁定 → 辅助报备单</p></div><button class="modal-close" data-action="close-modal">${icon('x', 16)}</button></div><div class="modal-body">${body}</div><div class="modal-foot"><button class="btn btn-ghost" data-action="close-modal">关闭</button><button class="btn btn-soft" data-action="emergency-view-tasks">${icon('calendar', 14)}查看任务排期</button><button class="btn btn-primary" data-action="emergency-view-rid">${icon('radio', 14)}查看该机 RID 监测</button></div></div>`;
    }
    body += `<div class="test-result fail">未在当前资源与时段约束下找到可自动出动的窗口，请人工协调备用机组或申请临时空域。</div>`;
    return `<div class="modal modal-lg emergency-modal"><div class="modal-head"><div><h3>${icon('zap', 18)}应急演练 · 一键出动</h3></div><button class="modal-close" data-action="close-modal">${icon('x', 16)}</button></div><div class="modal-body">${body}</div><div class="modal-foot"><button class="btn btn-ghost" data-action="close-modal">关闭</button></div></div>`;
  }

  /* ============================================================
     7. 业务动作
     ============================================================ */
  let precheckTimer = null;
  function enhancePersonalSummary(kind, fallback, payload) {
    const token = ++personalEnhanceToken;
    AI.enhance(kind, fallback, payload).then((res) => {
      if (token !== personalEnhanceToken || !state.personal.opt) return;
      if (res.engine === 'online' || res.fallback) {
        state.personal.aiSummary = res;
        updateAiSummaryDom('personal', res);
      }
    }).catch(() => { /* 本地兜底，无需提示 */ });
  }
  function enhanceEnterpriseSummary(fallback, payload) {
    const token = ++enterpriseEnhanceToken;
    AI.enhance('enterprise_schedule', fallback, payload).then((res) => {
      if (token !== enterpriseEnhanceToken || !state.enterprise.optimization) return;
      if (res.engine === 'online' || res.fallback) {
        state.enterprise.aiSummary = res;
        updateAiSummaryDom('enterprise', res);
      }
    }).catch(() => { /* 本地兜底 */ });
  }
  function performPrecheck() {
    const p = state.personal; p.scanning = false;
    const before = buildEvaluation(p.plan);
    const opt = E.optimizePersonalPlan(p.plan, { tasks: activeCoordinatedTasks() });
    p.opt = { before, after: withReview(opt.after), changes: opt.changes, alternatives: opt.alternatives };
    p.adopted = false; p.lastAdoption = null; p.ridScan = null; p.ridTick = 0;
    p.materialGenerated = false; p.materialText = ''; p.submission = { stage: 0, demoNo: '' };
    p.flight = { active: false, tick: 0, done: false }; p.tab = 'diagnosis';
    const local = AI.localPersonalSummary(p.opt, p.plan);
    p.aiSummary = { text: local, engine: 'local' };
    render();
    const payload = {
      plan: { location: p.plan.locationName, time: E.fmtRange(p.plan.startMin, p.plan.endMin), alt: p.plan.altMaxM, aircraft: p.plan.aircraftId, ridEnabled: p.plan.ridEnabled },
      beforeIssues: before.issues.map((i) => ({ severity: i.severity, title: i.title })),
      recommended: opt.after ? { time: E.fmtRange(opt.after.plan.startMin, opt.after.plan.endMin), alt: opt.after.plan.altMaxM, score: opt.after.score } : null,
      changes: opt.changes,
    };
    enhancePersonalSummary('personal_preflight', local, payload);
  }
  function runPrecheck() {
    const p = state.personal;
    if (p.scanning) return;
    if (p.flight && p.flight.active) { toast('飞行演示进行中，请稍候', 'info'); return; }
    syncPersonalForm();
    if (p.plan.endMin <= p.plan.startMin) { toast('结束时间必须晚于开始时间，请调整后再预检', 'error'); return; }
    if (!p.plan.center || p.plan.center.length !== 2) { toast('请选择或在地图上点击一个作业点位', 'error'); return; }
    p.scanning = true; p.opt = null; p.adopted = false; p.ridScan = null; p.tab = 'diagnosis'; p.aiSummary = null;
    render();
    if (precheckTimer) clearTimeout(precheckTimer);
    precheckTimer = setTimeout(() => { precheckTimer = null; performPrecheck(); }, 430);
  }
  function adoptPersonal() {
    const p = state.personal; const opt = p.opt;
    if (!opt || !opt.after) { toast('当前没有可采纳的 AI 方案', 'error'); return; }
    const before = opt.before; const changes = opt.changes.slice();
    const newPlan = clone(opt.after.plan); newPlan.center = newPlan.center.slice();
    p.plan = newPlan;
    const afterEval = buildEvaluation(newPlan);
    p.opt = { before, after: withReview(Object.assign({}, afterEval, { plan: newPlan })), changes, alternatives: opt.alternatives };
    p.adopted = true;
    p.lastAdoption = { changes: changes.slice(), beforeScore: before.score, afterScore: afterEval.score };
    p.ridScan = { done: true, passed: true, checks: E.personalRidChecks(afterEval.task), frame: E.simulateRidFrame(afterEval.task.aircraft, afterEval.task, 3) };
    p.materialGenerated = false; p.materialText = ''; p.submission = { stage: 0, demoNo: '' };
    p.flight = { active: false, tick: 0, done: false }; p.copilotLog = [];
    const local = `已采纳 AI 优化方案：${changes.join('；')}。预审评分由 ${before.score} 提升到 ${afterEval.score}，${afterEval.verdict.label}。下一步可生成辅助报备材料，并按演示流程完成提交与起飞监测。`;
    p.aiSummary = { text: local, engine: 'local' };
    p.tab = 'diagnosis';
    render();
    toast(`已采纳 AI 优化方案：评分 ${before.score} → ${afterEval.score}，冲突与预警清零`, 'success');
    enhancePersonalSummary('personal_adopted', local, { changes, beforeScore: before.score, afterScore: afterEval.score, plan: { time: E.fmtRange(newPlan.startMin, newPlan.endMin), alt: newPlan.altMaxM, location: newPlan.locationName } });
  }
  function ridScanPersonal() {
    const p = state.personal; syncPersonalForm();
    const prevOnline = !!p.plan.ridOnline;
    p.plan.ridOnline = !!p.plan.ridEnabled;
    const ridStateChanged = prevOnline !== !!p.plan.ridOnline;
    p.ridTick = (p.ridTick || 0) + 1;
    const task = E.buildPersonalTask(p.plan);
    const checks = E.personalRidChecks(task);
    const passed = checks.every((c) => c.pass);
    p.ridScan = { done: true, passed, checks, frame: E.simulateRidFrame(task.aircraft, task, p.ridTick + 2) };
    if (p.opt) {
      if (p.adopted && p.opt.after) {
        const ev = buildEvaluation(p.plan);
        p.opt.before = Object.assign({}, p.opt.before, {});
        p.opt.after = withReview(Object.assign({}, ev, { plan: p.plan }));
      } else {
        const ev = buildEvaluation(p.plan);
        p.opt.before = ev;
        const fresh = E.optimizePersonalPlan(p.plan, { tasks: activeCoordinatedTasks() });
        p.opt.after = withReview(fresh.after);
        p.opt.changes = fresh.changes; p.opt.alternatives = fresh.alternatives;
        p.aiSummary = { text: AI.localPersonalSummary(p.opt, p.plan), engine: 'local' };
      }
      if (ridStateChanged) { p.materialGenerated = false; p.materialText = ''; p.submission = { stage: 0, demoNo: '' }; }
    }
    render();
    toast(passed ? 'RID 检测通过：已收到广播帧，电子车牌在线（模拟）' : '未检测到 RID 广播：请先开启 RID 广播开关，再重新检测', passed ? 'success' : 'error');
  }
  function generateMaterialAction() { openMaterialModal(); }
  function submissionNext() {
    const p = state.personal; const cur = personalCurrentEvaluation();
    if (cur.issues.some((i) => i.severity === 'blocker')) { toast('仍有阻断项，无法进入演示报备流程', 'error'); return; }
    const stage = p.submission.stage;
    if (stage === 0) {
      if (!p.materialGenerated) { p.materialGenerated = true; p.materialText = buildPersonalMaterialText(); }
      if (!p.submission.demoNo) p.submission.demoNo = `DEMO-${p.plan.date.replace(/-/g, '')}-${String(101 + (state.records.length || 0)).padStart(3, '0')}`;
      p.submission.stage = 1;
      toast(`已记录演示提交：${p.submission.demoNo}（非官方 UOM 编号，仅用于演示进度跟踪）`, 'success');
    } else if (stage === 1) {
      p.submission.stage = 2; toast('演示进度：已受理，进入审核中（模拟）', 'info');
    } else if (stage === 2) {
      p.submission.stage = 3; toast('演示进度：审核通过（模拟结果，不代表官方批准）；真实飞行须以官方结果为准', 'success');
    }
    render();
  }
  function updatePersonalFlightDom(frame) {
    if (!frame || !frame.online) return;
    $$('[data-p-live]').forEach((el) => {
      const k = el.getAttribute('data-p-live');
      if (k === 'status') el.textContent = frame.status;
      else if (k === 'alt') el.textContent = frame.altM;
      else if (k === 'speed') el.textContent = frame.speedMs;
      else if (k === 'signal') el.textContent = frame.signalPct;
      else if (k === 'lon') el.textContent = frame.lon;
      else if (k === 'lat') el.textContent = frame.lat;
      else if (k === 'battery') el.textContent = frame.batteryPct;
    });
    $$('[data-p-rid]').forEach((el) => {
      const k = el.getAttribute('data-p-rid');
      if (k === 'alt') el.textContent = frame.altM;
      else if (k === 'speed') el.textContent = frame.speedMs;
      else if (k === 'signal') el.textContent = frame.signalPct;
      else if (k === 'lon') el.textContent = frame.lon.toFixed(4);
      else if (k === 'lat') el.textContent = frame.lat.toFixed(4);
      else if (k === 'heading') el.textContent = frame.headingDeg;
      else if (k === 'battery') el.textContent = frame.batteryPct;
    });
    const svg = document.getElementById('personal-map-svg');
    const marker = svg && svg.querySelector('#personal-drone-marker');
    if (marker) {
      const q = project([frame.lon, frame.lat]);
      marker.setAttribute('transform', `translate(${q.x.toFixed(1)},${q.y.toFixed(1)})`);
    }
  }
  function startDemoFlight() {
    const p = state.personal; const cur = personalCurrentEvaluation();
    if (!p.opt || cur.issues.some((i) => i.severity === 'blocker')) { toast('仍有阻断项，不能进入起飞演示', 'error'); return; }
    if (p.submission.stage < 3) { toast('请先在「进度 · 记录」中完成模拟审批并取得演示通过结果', 'info'); p.tab = 'progress'; render(); return; }
    if (p.flight && p.flight.active) return;
    if (flightTimer) { clearInterval(flightTimer); flightTimer = null; }
    const task = cur.task; const plan = p.plan;
    p.flight = { active: true, tick: 0, done: false }; p.tab = 'progress';
    render();
    toast('已确认起飞（演示）：正在回传实时遥测，右侧进度页实时显示中…', 'info');
    let tick = 0;
    flightTimer = setInterval(() => {
      tick += 1;
      if (!state.personal.flight || !state.personal.flight.active) { clearInterval(flightTimer); flightTimer = null; return; }
      state.personal.flight.tick = tick;
      const frame = E.simulateRidFrame(task.aircraft, task, tick);
      updatePersonalFlightDom(frame);
      if (tick >= 8) {
        clearInterval(flightTimer); flightTimer = null;
        finishDemoFlight(cur, task, plan);
      }
    }, 520);
  }
  function finishDemoFlight(cur, task, plan) {
    const p = state.personal;
    p.flight = { active: false, tick: 8, done: true };
    p.submission.stage = 4;
    const now = new Date();
    const record = {
      id: `ZF-${p.plan.date.replace(/-/g, '')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`,
      date: p.plan.date, timeRange: E.fmtRange(p.plan.startMin, p.plan.endMin),
      taskKind: p.plan.taskKind, purpose: p.plan.purpose, locationName: p.plan.locationName,
      aircraftName: task.aircraft.shortName || task.aircraft.name, aircraftSn: task.aircraft.sn, pilotName: DATA.personalPilot.name,
      altMaxM: p.plan.altMaxM, durationMin: p.plan.endMin - p.plan.startMin, score: cur.score,
      ridStatus: '全程在线 · 8/8 帧正常', source: '个人端', status: '已归档', createdAt: now.toISOString(),
    };
    state.records.unshift(record);
    state.records = state.records.slice(0, 20);
    saveRecords(state.records);
    p.tab = 'progress';
    render();
    toast('飞行演示完成：实时遥测正常，飞行记录已自动归档到「近期飞行记录」', 'success');
  }
  function askCopilot(scope) {
    const inputId = scope === 'personal' ? 'personal-copilot-input' : '';
    const input = inputId ? document.getElementById(inputId) : null;
    const q = input ? input.value.trim() : '';
    if (!q) { toast('请输入你的问题', 'info'); return; }
    if (state.mode === 'personal') syncPersonalForm();
    const cur = personalCurrentEvaluation();
    const ctx = { personalOpt: state.personal.opt, enterpriseOpt: state.enterprise.optimization, evaluation: cur };
    const a = AI.localCopilotAnswer(q, ctx);
    if (scope === 'personal') {
      state.personal.copilotLog.push({ q, a }); state.personal.copilotLog = state.personal.copilotLog.slice(-6);
    } else {
      state.enterprise.copilotLog.push({ q, a }); state.enterprise.copilotLog = state.enterprise.copilotLog.slice(-6);
    }
    render();
  }

  function optimizeEnterpriseAction() {
    const en = state.enterprise; const hasEmergency = en.tasks.some((t) => t.id === 'E-08');
    if (en.optimization && hasEmergency) {
      // 已包含应急任务且无冲突时无需重排
      toast('当前排期已包含应急任务且无冲突，无需再次优化', 'info'); return;
    }
    const opt = E.optimizeEnterpriseSchedule(E.cloneTasks(en.tasks));
    if (opt.changes.length === 0 && en.optimization) { toast('当前排期已无冲突，无需再次优化', 'info'); return; }
    en.tasks = opt.tasks; en.optimization = opt; en.aiSummary = { text: AI.localEnterpriseSummary(opt), engine: 'local' };
    en.coordinatedTasks = E.optimizeEnterpriseSchedule(E.cloneTasks(DATA.enterpriseTasks)).tasks;
    render();
    toast(`AI 一键排期完成：自动生成 ${opt.changes.length} 项调整，冲突与预警清零（评分 ${opt.beforeScore} → ${opt.afterScore}）`, 'success');
    enhanceEnterpriseSummary(en.aiSummary.text, { changes: opt.changes.map((c) => ({ task: c.taskId, type: c.type, detail: c.detail })), beforeIssues: opt.beforeIssues.map((i) => i.title), beforeScore: opt.beforeScore, afterScore: opt.afterScore });
  }
  function resetEnterpriseAction() {
    const en = state.enterprise;
    emergencyRunId++; emergencyTimeouts.forEach((t) => clearTimeout(t)); emergencyTimeouts = [];
    en.tasks = E.cloneTasks(DATA.enterpriseTasks); en.optimization = null; en.aiSummary = null;
    en.ridExtraAlerts = []; en.ridSim = { aircraftId: null, until: 0 }; en.ridSelected = 'U03'; en.section = 'overview'; en.filter = 'all';
    enterpriseEnhanceToken++;
    if (state.modal) { state.modal = null; renderModal(); }
    render(); toast('企业端演示已重置为初始状态', 'info');
    scrollToTop();
  }
  function startEmergency() {
    emergencyRunId++;
    emergencyTimeouts.forEach((t) => clearTimeout(t)); emergencyTimeouts = [];
    const runId = emergencyRunId;
    const wasOptimized = !!state.enterprise.optimization;
    state.modal = { type: 'emergency', step: 0, running: true, result: null, autoOptimized: !wasOptimized };
    renderModal();
    [1, 2, 3, 4].forEach((i) => {
      const tid = setTimeout(() => {
        if (runId !== emergencyRunId || !state.modal || state.modal.type !== 'emergency' || !state.modal.running) return;
        state.modal.step = i;
        if (i < 4) { renderModal(); return; }
        finishEmergency(runId, wasOptimized);
      }, i * 480);
      emergencyTimeouts.push(tid);
    });
  }
  function finishEmergency(runId, wasOptimized) {
    const en = state.enterprise;
    let baseTasks = en.tasks.filter((t) => t.id !== 'E-08').map((t) => Object.assign({}, t, { center: t.center.slice() }));
    let baseOpt;
    if (en.optimization) {
      baseOpt = Object.assign({}, en.optimization, { tasks: baseTasks, changes: en.optimization.changes || [] });
    } else {
      baseOpt = E.optimizeEnterpriseSchedule(baseTasks);
      baseTasks = baseOpt.tasks;
    }
    const em = E.planEmergencyDrill(baseTasks);
    if (em.found) {
      const merged = baseTasks.concat([Object.assign({}, em.task, { status: '已出动', emergency: true })]);
      baseOpt.tasks = merged; baseOpt.afterIssues = []; baseOpt.afterScore = 98;
      en.tasks = merged; en.optimization = baseOpt; en.aiSummary = null;
    }
    state.modal = { type: 'emergency', step: 4, running: false, result: em, autoOptimized: !wasOptimized };
    render(); renderModal();
    if (em.found) {
      const fallback = entSummaryText().text;
      state.enterprise.aiSummary = { text: fallback, engine: 'local' };
      enhanceEnterpriseSummary(fallback, { emergency: { title: em.task.title, time: E.fmtRange(em.task.startMin, em.task.endMin), pilot: em.pilot.name, aircraft: em.aircraft.name }, rationale: em.rationale, changes: (state.enterprise.optimization.changes || []).map((c) => c.title) });
    }
  }
  function scrollToTop() { try { window.scrollTo({ top: 0, behavior: 'instant' }); } catch (e) { window.scrollTo(0, 0); } }
  function switchMode(mode) {
    if (state.personal.flight && state.personal.flight.active) { toast('个人端飞行演示进行中，请等待完成后再切换', 'info'); return; }
    if (state.mode === mode) return;
    state.mode = mode; state.modal = null; renderModal(); render(); scrollToTop();
  }

  /* ===== RID 定时更新 ===== */
  function updateEnterpriseRidLiveDom() {
    const rs = entRidState(); const frame = rs.frame;
    if (!rs.online) return;
    const mapSet = (key, val) => { const el = document.querySelector(`[data-e-rid="${key}"]`); if (el) el.textContent = val; };
    mapSet('lon', frame.lon.toFixed(5)); mapSet('lat', frame.lat.toFixed(5)); mapSet('alt', frame.altM);
    mapSet('speed', frame.speedMs); mapSet('heading', frame.headingDeg); mapSet('signal', frame.signalPct);
    mapSet('battery', frame.batteryPct); mapSet('timestamp', frame.timestamp || `${DATA.meta.demoDate} ${DATA.meta.demoClock}`);
  }
  function manageRidTimer() {
    if (ridTimer) { clearInterval(ridTimer); ridTimer = null; }
    if (state.mode === 'enterprise' && state.enterprise.section === 'rid') {
      ridTimer = setInterval(() => {
        if (state.mode !== 'enterprise' || state.enterprise.section !== 'rid') return;
        state.enterprise.ridTick += 1;
        updateEnterpriseRidLiveDom();
      }, 950);
    }
  }
  function afterRender() {
    const svg = document.getElementById('personal-map-svg');
    if (svg) {
      const p = state.personal;
      if (!p.mapView) p.mapView = defaultMapView();
      let drag = null; let suppressClick = false;
      const localPoint = (e) => {
        const r = svg.getBoundingClientRect();
        return { x: ((e.clientX - r.left) / r.width) * MAP_W, y: ((e.clientY - r.top) / r.height) * MAP_H, rect: r };
      };
      const updateCursor = (e) => {
        const pt = localPoint(e); const v = p.mapView || defaultMapView();
        const ll = unproject((pt.x - v.tx) / v.k, (pt.y - v.ty) / v.k);
        const b = DATA.map.bbox;
        const inb = ll[0] >= b.minLon && ll[0] <= b.maxLon && ll[1] >= b.minLat && ll[1] <= b.maxLat;
        const cross = svg.querySelector('#personal-map-crosshair'); const out = document.getElementById('map-cursor-coords');
        if (inb) {
          if (cross) cross.style.display = '';
          const hline = svg.querySelector('#map-cross-h'), vline = svg.querySelector('#map-cross-v'), cc = svg.querySelector('#map-cross-c');
          if (hline) { hline.setAttribute('y1', pt.y.toFixed(1)); hline.setAttribute('y2', pt.y.toFixed(1)); }
          if (vline) { vline.setAttribute('x1', pt.x.toFixed(1)); vline.setAttribute('x2', pt.x.toFixed(1)); }
          if (cc) { cc.setAttribute('cx', pt.x.toFixed(1)); cc.setAttribute('cy', pt.y.toFixed(1)); }
          if (out) out.textContent = `${ll[0].toFixed(5)}, ${ll[1].toFixed(5)}`;
        } else {
          if (cross) cross.style.display = 'none';
          if (out) out.textContent = '移入地图查看';
        }
        return { pt, ll, inb };
      };
      svg.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || (p.flight && p.flight.active)) return;
        drag = { x: e.clientX, y: e.clientY, tx: p.mapView.tx, ty: p.mapView.ty, moved: false };
        try { svg.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      });
      svg.addEventListener('pointermove', (e) => {
        updateCursor(e);
        if (!drag) return;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.hypot(dx, dy) > 3) drag.moved = true;
        if (drag.moved) {
          const r = svg.getBoundingClientRect();
          const kx = (dx / r.width) * MAP_W, ky = (dy / r.height) * MAP_H;
          p.mapView = clampMapView({ k: p.mapView.k, tx: drag.tx + kx, ty: drag.ty + ky });
          applyMapViewDom(); updateCursor(e);
        }
      });
      const endDrag = (e) => {
        if (!drag) return;
        if (drag.moved) { suppressClick = true; setTimeout(() => { suppressClick = false; }, 90); }
        drag = null;
        try { svg.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      };
      svg.addEventListener('pointerup', endDrag);
      svg.addEventListener('pointercancel', () => { drag = null; });
      svg.addEventListener('pointerleave', () => {
        if (drag) return;
        const cross = svg.querySelector('#personal-map-crosshair'); if (cross) cross.style.display = 'none';
        const out = document.getElementById('map-cursor-coords'); if (out) out.textContent = '移动查看';
      });
      svg.addEventListener('wheel', (e) => {
        e.preventDefault();
        if (p.flight && p.flight.active) return;
        const r = svg.getBoundingClientRect();
        const sx = ((e.clientX - r.left) / r.width) * MAP_W;
        const sy = ((e.clientY - r.top) / r.height) * MAP_H;
        zoomMapAt(sx, sy, e.deltaY < 0 ? 1.18 : 1 / 1.18);
        updateCursor(e);
      }, { passive: false });
      svg.addEventListener('click', (e) => {
        if (suppressClick) return;
        if (p.flight && p.flight.active) { toast('飞行演示进行中，暂不支持移动点位', 'info'); return; }
        const pt = localPoint(e); const v = p.mapView || defaultMapView();
        const cx = (pt.x - v.tx) / v.k, cy = (pt.y - v.ty) / v.k;
        if (cx < 0 || cx > MAP_W || cy < 0 || cy > MAP_H) { toast('请在地图内容范围内选点，或点击右侧刷新按钮适应全图', 'info'); return; }
        const ll = unproject(clamp(cx, MAP_PAD, MAP_W - MAP_PAD), clamp(cy, MAP_PAD, MAP_H - MAP_PAD));
        const b = DATA.map.bbox;
        p.plan.center = [+clamp(ll[0], b.minLon, b.maxLon).toFixed(6), +clamp(ll[1], b.minLat, b.maxLat).toFixed(6)];
        p.plan.presetId = 'custom'; p.plan.locationName = '自定义点位（地图选点）'; p.plan.radiusKm = 0.45;
        invalidatePersonalResults(); personalEnhanceToken++;
        render(); toast(`已选点：${p.plan.center[0].toFixed(5)}, ${p.plan.center[1].toFixed(5)} · 当前缩放 ${Math.round(v.k * 100)}%，可放大继续微调`, 'info');
      });
    }
    manageRidTimer();
  }
  function render() {
    const view = renderPersonalView();
    appEl.innerHTML = renderTopbar() + view + renderFooterNote();
    afterRender();
    renderModal();
  }

  /* ============================================================
     8. 事件委托
     ============================================================ */
  function readAiForm() {
    const en = document.getElementById('ai-enabled');
    return {
      enabled: !!(en && en.checked),
      baseUrl: (document.getElementById('ai-base') || {}).value || '',
      model: (document.getElementById('ai-model') || {}).value || '',
      apiKey: (document.getElementById('ai-key') || {}).value || '',
      timeoutMs: 6500,
    };
  }
  function setAiTestUi(result, testing) {
    const el = document.getElementById('ai-test-result');
    if (el) {
      el.style.display = result ? '' : (testing ? '' : 'none');
      el.className = 'test-result ' + (result ? (result.ok ? 'ok' : 'fail') : '');
      el.textContent = result ? result.text : testing ? '正在请求在线模型，请稍候（最多 6.5 秒，失败自动回退本地引擎）…' : '';
    }
    const btn = document.querySelector('[data-action="test-ai"]');
    if (btn) { btn.disabled = !!testing; btn.innerHTML = icon('wifi', 14) + (testing ? '测试中…' : '测试连接'); }
  }
  async function testAiConnection() {
    const cfg = readAiForm();
    state.modalSettings = { testing: true, testResult: null };
    if (!AI.isOnlineReady(cfg)) {
      const res = { ok: false, text: '请先勾选“启用在线大模型增强”，并填写 Base URL、模型名称与 API Key。' };
      state.modalSettings = { testing: false, testResult: res }; setAiTestUi(res, false); return;
    }
    setAiTestUi(null, true);
    try {
      const text = await AI.callLLM(cfg, '你是连接测试助手，只回复“连接正常”四个字。', '请回复：连接正常', { maxTokens: 16, temperature: 0 });
      const res = { ok: true, text: `连接成功：模型 ${cfg.model} 返回「${text.slice(0, 40)}」。保存后即启用在线增强；失败时仍会自动回退本地离线引擎。` };
      state.modalSettings = { testing: false, testResult: res };
      setAiTestUi(res, false);
    } catch (err) {
      const res = { ok: false, text: `连接失败：${err && err.message ? err.message : '网络或接口异常'}。演示不会中断——本地离线引擎已兜底，可继续使用。` };
      state.modalSettings = { testing: false, testResult: res };
      setAiTestUi(res, false);
    }
  }
  function saveAiSettings() {
    const cfg = readAiForm();
    if (cfg.enabled && (!cfg.apiKey || !cfg.baseUrl || !cfg.model)) {
      const res = { ok: false, text: '启用在线大模型需要同时填写 Base URL、模型名称与 API Key；也可以关闭在线开关，仅使用本地离线引擎。' };
      state.modalSettings = { testing: false, testResult: res }; setAiTestUi(res, false); return;
    }
    state.aiConfig = AI.saveConfig(cfg);
    state.modal = null; renderModal(); render();
    toast(AI.isOnlineReady(state.aiConfig) ? `已启用混合 AI：在线模型 ${state.aiConfig.model} 优先，失败自动回退本地引擎` : '已保存：使用本地离线引擎（可随时重新配置在线大模型）', 'success');
  }
  function closeModal() {
    if (state.modal && state.modal.type === 'emergency' && state.modal.running) {
      emergencyRunId++; emergencyTimeouts.forEach((t) => clearTimeout(t)); emergencyTimeouts = [];
    }
    state.modal = null; renderModal();
  }
  function updateFormHints() {
    const p = state.personal.plan; const dur = p.endMin - p.startMin;
    const hint = document.getElementById('pf-duration-hint');
    if (hint) {
      const long = dur > DATA.thresholds.personalWindowWarnMin || dur <= 0;
      hint.className = 'duration-hint' + (long ? ' warn' : '');
      hint.innerHTML = `${icon('clock', 13)}<span>时段跨度 <b>${dur > 0 ? E.fmtDuration(dur) : '时间无效'}</b>${dur > DATA.thresholds.personalWindowWarnMin ? ' · 跨度偏长，容易叠加冲突' : dur > 0 ? ' · 跨度合理' : ' · 请调整结束时间'}</span>`;
    }
    const altVal = document.getElementById('pf-alt-val'); if (altVal) { altVal.textContent = `${p.altMaxM} m`; altVal.style.color = p.altMaxM > 120 ? '#c43d43' : ''; }
    const ridHint = document.getElementById('pf-rid-hint'); if (ridHint) ridHint.textContent = p.ridEnabled ? (p.ridOnline ? '已开启 · 预检在线' : '已开启 · 还需实时检测') : '未开启 · 官方检测读不到“电子车牌”';
  }

  function handleAction(action, btn, e) {
    if (action === 'switch-mode') { switchMode(btn.dataset.mode); return; }
    if (action === 'open-settings') { state.modal = { type: 'settings' }; state.modalSettings = { testing: false, testResult: null }; renderModal(); return; }
    if (action === 'close-modal') { closeModal(); return; }
    if (action === 'modal-backdrop') { if (e.target === btn) closeModal(); return; }
    if (action === 'copy-material' || action === 'copy-report') {
      const text = action === 'copy-material' ? state.personal.materialText : (state.modal && state.modal.text) || '';
      copyText(text).then((ok) => toast(ok ? '已复制到剪贴板' : '复制失败，请手动选择文本复制', ok ? 'success' : 'error')); return;
    }
    if (action === 'download-material') { downloadText(`郑飞通_辅助报备材料_${state.personal.plan.date}.txt`, state.personal.materialText); toast('已下载辅助报备材料 TXT', 'success'); return; }
    if (action === 'download-report') { if (state.modal) { downloadText(state.modal.filename || '郑飞通_报告.txt', state.modal.text); toast('已下载报告 TXT', 'success'); } return; }
    if (action === 'test-ai') { testAiConnection(); return; }
    if (action === 'save-ai') { saveAiSettings(); return; }
    if (action === 'emergency-view-tasks') { state.modal = null; state.enterprise.section = 'tasks'; render(); return; }
    if (action === 'emergency-view-rid') { const em = state.modal && state.modal.result; state.modal = null; if (em && em.aircraft) state.enterprise.ridSelected = em.aircraft.id; state.enterprise.section = 'rid'; render(); return; }

    if (state.mode === 'personal') syncPersonalForm();

    if (action === 'map-zoom-in' || action === 'map-zoom-out') {
      const p = state.personal; if (!p.mapView) p.mapView = defaultMapView();
      zoomMapAt(MAP_W / 2, MAP_H / 2, action === 'map-zoom-in' ? 1.3 : 1 / 1.3);
      return;
    }
    if (action === 'map-zoom-reset') {
      state.personal.mapView = defaultMapView(); applyMapViewDom(); return;
    }
    if (action === 'map-zoom-locate') {
      const p = state.personal; if (!p.mapView) p.mapView = defaultMapView();
      p.mapView = mapViewFor(p.plan.center, Math.max(p.mapView.k, 2.6));
      applyMapViewDom(); toast(`已定位当前计划点并放大至 ${Math.round(p.mapView.k * 100)}%，可继续用 +/− 或滚轮微调`, 'info'); return;
    }
    if (action === 'loc-search') {
      const inp = document.getElementById('pf-loc-search');
      searchPersonalPlaces(inp ? inp.value : '');
      return;
    }
    if (action === 'loc-pick-result') {
      const idx = parseInt(btn.dataset.index, 10);
      const r = state.personal.locSearch && state.personal.locSearch.results ? state.personal.locSearch.results[idx] : null;
      if (!r) { toast('搜索结果已过期，请重新搜索', 'info'); return; }
      applyPersonalPoint(r.place.center, r.place.name, `已选择：${r.place.name}（示意坐标，已放大定位）`);
      return;
    }
    if (action === 'loc-toggle-custom') {
      const ls = state.personal.locSearch || (state.personal.locSearch = { results: null, message: '', customOpen: false });
      ls.customOpen = !ls.customOpen; ls.results = null; ls.message = '';
      render();
      if (ls.customOpen) setTimeout(() => { const el = document.getElementById('pf-custom-lon'); if (el) { el.focus(); el.select(); } }, 0);
      return;
    }
    if (action === 'loc-apply-custom') {
      const lonEl = document.getElementById('pf-custom-lon'), latEl = document.getElementById('pf-custom-lat');
      applyCustomCoordinateInputs(lonEl ? lonEl.value : '', latEl ? latEl.value : '');
      return;
    }
    if (action === 'loc-use-map') {
      const ls = state.personal.locSearch || (state.personal.locSearch = { results: null, message: '', customOpen: false });
      ls.results = null; ls.message = ''; ls.customOpen = false;
      render();
      const mapEl = document.querySelector('.map-panel');
      if (mapEl) setTimeout(() => { try { mapEl.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {} }, 0);
      toast('请在地图上点击任意位置选点；可先用滚轮放大再点击，选点更精确', 'info');
      return;
    }
    if (action === 'fill-quick') { fillQuickPlan(btn.dataset.preset || 'weekend'); return; }
    if (action === 'pick-location') { applyLocationPreset(btn.dataset.id); return; }
    if (action === 'toggle-layer') { const k = btn.dataset.layer; state.personal.layers[k] = !state.personal.layers[k]; render(); return; }
    if (action === 'nlu-parse') { handleNluParse(btn.dataset.text || ''); return; }
    if (action === 'nlu-send') { const el = document.getElementById('pf-nlu'); handleNluParse(el ? el.value : ''); return; }
    if (action === 'run-precheck') { runPrecheck(); return; }
    if (action === 'personal-tab') { state.personal.tab = btn.dataset.tab || 'diagnosis'; render(); return; }
    if (action === 'adopt-personal') { adoptPersonal(); return; }
    if (action === 'generate-material') { generateMaterialAction(); return; }
    if (action === 'rid-scan') { ridScanPersonal(); return; }
    if (action === 'submission-next') { submissionNext(); return; }
    if (action === 'start-flight') { startDemoFlight(); return; }
    if (action === 'ask-copilot') { askCopilot(btn.dataset.scope || 'personal'); return; }

    if (action === 'ent-nav') { state.enterprise.section = btn.dataset.section || 'overview'; render(); scrollToTop(); return; }
    if (action === 'reset-enterprise') { resetEnterpriseAction(); return; }
    if (action === 'optimize-enterprise') { optimizeEnterpriseAction(); return; }
    if (action === 'start-emergency') { startEmergency(); return; }
    if (action === 'task-filter') { state.enterprise.filter = btn.dataset.filter || 'all'; render(); return; }
    if (action === 'rid-open') { state.enterprise.ridSelected = btn.dataset.id; state.enterprise.section = 'rid'; render(); scrollToTop(); return; }
    if (action === 'rid-select') { state.enterprise.ridSelected = btn.dataset.id; state.enterprise.ridTick = 0; render(); return; }
    if (action === 'rid-refresh') { state.enterprise.ridTick += 1; updateEnterpriseRidLiveDom(); toast('RID 扫描已刷新（模拟遥测）', 'info'); return; }
    if (action === 'rid-simulate') {
      const rs = entRidState(); const en = state.enterprise;
      if (!rs.ac.ridOnline || rs.simActive) return;
      en.ridSim = { aircraftId: rs.ac.id, until: Date.now() + 3500 };
      en.ridExtraAlerts.unshift({ id: 'sim-' + Date.now(), severity: 'red', title: `${rs.ac.name}（${rs.ac.id}）RID 信号中断（模拟）`, detail: '模拟广播信号丢失，地面站监测到信号中断并触发告警；3.5 秒后自动恢复。', time: '11:45', aircraftId: rs.ac.id });
      render(); toast(`已模拟 ${rs.ac.name} RID 信号中断，3.5 秒后自动恢复`, 'error');
      setTimeout(() => {
        if (state.enterprise.ridSim && state.enterprise.ridSim.aircraftId === rs.ac.id) {
          state.enterprise.ridSim = { aircraftId: null, until: 0 };
          state.enterprise.ridExtraAlerts.unshift({ id: 'rec-' + Date.now(), severity: 'teal', title: `${rs.ac.name}（${rs.ac.id}）RID 信号恢复`, detail: '广播心跳恢复，遥测帧重新上线（模拟）。', time: '11:45', aircraftId: rs.ac.id });
          if (state.mode === 'enterprise' && state.enterprise.section === 'rid') render();
        }
      }, 3600);
      return;
    }
    if (action === 'generate-task-review') {
      const task = state.enterprise.tasks.find((t) => t.id === btn.dataset.id);
      if (task) openReportModal(`企业飞行任务预审单 · ${task.id}`, buildTaskReviewText(task), `郑飞通_${task.id}_预审单.txt`);
      return;
    }
    if (action === 'download-batch-review') {
      downloadText(`郑飞通_批量报备预审报告_${DATA.meta.demoDate}.txt`, buildBatchReviewReport());
      toast('已导出批量报备预审报告 TXT', 'success'); return;
    }
    if (action === 'ledger-csv') {
      const rows = combinedLedger();
      const headers = ['记录编号', '日期', '时段', '任务', '飞手', '航空器', 'RID状态', '风险', '来源', '状态'];
      const escCsv = (v) => `"${String(v === undefined || v === null ? '' : v).replace(/"/g, '""')}"`;
      const csv = [headers.map(escCsv).join(','), ...rows.map((r) => [r.id, r.date, r.time, r.task, r.pilot, r.aircraft, r.rid, r.risk, r.source, r.status].map(escCsv).join(','))].join('\r\n');
      downloadText(`郑飞通_合规台账_${DATA.meta.demoDate}.csv`, csv, 'text/csv;charset=utf-8');
      toast('已导出合规台账 CSV（含 UTF-8 BOM，可直接用 Excel 打开）', 'success'); return;
    }
    if (action === 'ledger-report') {
      openReportModal('低空运行合规复盘简报（演示）', buildLedgerReport(), `郑飞通_合规复盘简报_${DATA.meta.demoDate}.txt`); return;
    }
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (btn.disabled) return;
    try { handleAction(action, btn, e); }
    catch (err) { console.error('[郑飞通] 操作失败', err); toast('操作出现异常，已保留当前演示状态：' + (err && err.message ? err.message : '未知错误'), 'error'); }
  });
  document.addEventListener('input', (e) => {
    if (e.target && e.target.id === 'pf-alt') {
      const v = parseInt(e.target.value, 10);
      const out = document.getElementById('pf-alt-val'); if (out) { out.textContent = `${v} m`; out.style.color = v > 120 ? '#c43d43' : ''; }
    }
    if (e.target && (e.target.id === 'pf-start' || e.target.id === 'pf-end')) {
      const st = E.timeToMin((document.getElementById('pf-start') || {}).value || '09:00');
      const en = E.timeToMin((document.getElementById('pf-end') || {}).value || '19:00');
      const p = state.personal.plan; p.startMin = st; p.endMin = en; updateFormHints();
    }
  });
  document.addEventListener('change', (e) => {
    const id = e.target && e.target.id;
    if (!id || !['pf-purpose', 'pf-date', 'pf-start', 'pf-end', 'pf-alt', 'pf-aircraft', 'pf-rid'].includes(id)) return;
    syncPersonalForm();
    invalidatePersonalResults();
    personalEnhanceToken++;
    updateFormHints();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.modal) { closeModal(); return; }
    if (e.key !== 'Enter') return;
    if (e.target && e.target.id === 'pf-nlu') { e.preventDefault(); handleNluParse(e.target.value); }
    if (e.target && e.target.id === 'pf-loc-search') { e.preventDefault(); const searchBtn = document.querySelector('[data-action="loc-search"]'); if (searchBtn) searchBtn.click(); }
    if (e.target && e.target.id === 'personal-copilot-input') { e.preventDefault(); askCopilot('personal'); }
    if (e.target && e.target.id === 'ent-copilot-input') { e.preventDefault(); askCopilot('enterprise'); }
  });
  window.addEventListener('beforeunload', () => {
    if (flightTimer) clearInterval(flightTimer);
    if (ridTimer) clearInterval(ridTimer);
    if (precheckTimer) clearTimeout(precheckTimer);
    if (weatherTimer) clearInterval(weatherTimer);
  });

  render();
  fetchLiveWeather();
  weatherTimer = setInterval(fetchLiveWeather, 10 * 60 * 1000);
  window.__ZFT__ = { state, E, DATA };
})();
