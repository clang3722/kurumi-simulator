/* ui.js — 基础 UI、主题、toast/modal、图表绘制、首页 / 行情 / 股票详情 / 交易 页面 */
(function (root) {
  'use strict';
  const MS = root.MS = root.MS || {};
  const U = MS.util, esc = U.escapeHtml;
  const UI = MS.UI = MS.UI || {};

  const THEMES = [
    { id: 'terminal', name: '午夜终端', desc: '深蓝金融终端（默认）', light: false, colors: ['#0a1120', '#121c31', '#3b82f6', '#22d3ee', '#f6465d'] },
    { id: 'ocean', name: '深海蓝', desc: '冷静通透的海蓝', light: false, colors: ['#061c2c', '#0b2c42', '#22d3ee', '#38bdf8', '#34d399'] },
    { id: 'forest', name: '森林绿', desc: '低刺激护眼绿', light: false, colors: ['#0a1a12', '#122a1d', '#34d399', '#a3e635', '#f87171'] },
    { id: 'sunset', name: '落日橙', desc: '温暖的黄昏配色', light: false, colors: ['#1a0e08', '#2a1810', '#fb923c', '#f43f5e', '#4ade80'] },
    { id: 'midnight', name: '午夜紫', desc: '霓虹紫调', light: false, colors: ['#0d0a1c', '#181334', '#a78bfa', '#f472b6', '#34d399'] },
    { id: 'sakura', name: '樱花粉', desc: '柔和明亮的粉色日间主题', light: true, colors: ['#fff3f7', '#ffffff', '#ec4899', '#f472b6', '#e11d48'] },
    { id: 'paper', name: '纸墨', desc: '护眼浅色纸张', light: true, colors: ['#f4efe4', '#fffdf8', '#b45309', '#0f766e', '#dc2626'] },
    { id: 'daylight', name: '晴空白', desc: '干净清爽的工作日白', light: true, colors: ['#eef3fb', '#ffffff', '#2563eb', '#0ea5e9', '#e11d48'] },
    { id: 'mint', name: '薄荷绿', desc: '清凉护眼的薄荷日间', light: true, colors: ['#eefaf4', '#ffffff', '#10b981', '#14b8a6', '#e11d48'] },
    { id: 'sky', name: '天空蓝', desc: '通透明亮的天空日间', light: true, colors: ['#eef7ff', '#ffffff', '#0284c7', '#38bdf8', '#e11d48'] },
    { id: 'cream', name: '奶油暖阳', desc: '柔和温暖的奶油黄日间', light: true, colors: ['#fbf5e8', '#fffdf7', '#d97706', '#059669', '#dc2626'] },
    { id: 'lavender', name: '薰衣草', desc: '低饱和度的紫色日间', light: true, colors: ['#f5f2ff', '#ffffff', '#7c3aed', '#ec4899', '#e11d48'] },
  ];

  UI.state = {
    theme: 'terminal', updown: 'red',
    listFilter: { sector: 'ALL', sort: 'chg', tag: 'ALL', q: '' },
    detailSymbol: null, klineRange: 80, guessSymbol: null,
    tradeSymbol: null, tradeSide: 'buy', tradeType: 'market', qty: '', amount: '', limit: '',
    tradeResult: null,
    predCache: null,
    aiHome: null, aiBusy: false,
    labOut: {}, labBusy: false,
    arena: { symbol: null, fast: 5, slow: 20, fee: 0.001, horizon: 1, result: null, arenaRes: null, mcRes: null, busy: false, weightsMode: 'auto' },
    worldForm: { name: '', capital: '100000', seed: '', agents: '120', market: 'CN', mode: 'standard', scope: 'ALL',
      sectors: [], symbols: '', snapshot: null, snapshotMeta: null, syncState: null, syncMsg: '', importText: '' },
    worldList: [], exportText: '', importSaveText: '',
    toastTimer: null,
  };
  UI.THEMES = THEMES;
  UI.actions = UI.actions || {};
  UI.inputs = UI.inputs || {};

  /* ============ 主题 / 外观 ============ */
  function loadAppearance() {
    try {
      const th = localStorage.getItem('marketsim:theme'); if (th && THEMES.some(function (t) { return t.id === th; })) UI.state.theme = th;
      const ud = localStorage.getItem('marketsim:updown'); if (ud === 'red' || ud === 'green') UI.state.updown = ud;
    } catch (e) { /* ignore */ }
    applyTheme(UI.state.theme, true);
    applyUpDown(UI.state.updown, true);
  }
  function applyTheme(id, silent) {
    if (!THEMES.some(function (t) { return t.id === id; })) id = 'terminal';
    UI.state.theme = id;
    document.body.dataset.theme = id;
    try { localStorage.setItem('marketsim:theme', id); } catch (e) {}
    if (!silent) { toast('已切换主题：' + (THEMES.find(function (t) { return t.id === id; }) || {}).name, 'ok'); refresh(true); }
  }
  function applyUpDown(v, silent) {
    UI.state.updown = v === 'green' ? 'green' : 'red';
    document.body.dataset.updown = UI.state.updown;
    try { localStorage.setItem('marketsim:updown', UI.state.updown); } catch (e) {}
    if (!silent) { toast('涨跌颜色：' + (UI.state.updown === 'red' ? '红涨绿跌' : '绿涨红跌'), 'ok'); refresh(true); }
  }
  UI.applyTheme = applyTheme;
  UI.applyUpDown = applyUpDown;
  /* UI.refresh 在下方定义（ui2 之后补齐页面渲染）；此处的 refresh 供主题/外观切换时立即重绘 */
  function refresh(force) { if (UI.refresh) UI.refresh(force === undefined ? true : force); }

  /* ============ Toast / Modal ============ */
  function toast(msg, cls, ms) {
    const rootEl = document.getElementById('toast-root');
    if (!rootEl) return;
    const d = document.createElement('div');
    d.className = 'toast ' + (cls || '');
    d.innerHTML = esc(msg);
    rootEl.appendChild(d);
    while (rootEl.children.length > 5) rootEl.removeChild(rootEl.firstChild);
    setTimeout(function () {
      d.classList.add('out');
      setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 220);
    }, ms || 3200);
  }
  function modal(opts) {
    return new Promise(function (resolve) {
      const rootEl = document.getElementById('modal-root');
      if (!rootEl) { resolve(false); return; }
      opts = opts || {};
      const btns = opts.buttons || [{ text: '知道了', value: true, cls: 'primary' }];
      const inp = opts.input || null;
      rootEl.innerHTML = '<div class="modal-mask"><div class="modal"><h3>' + esc(opts.title || '') + '</h3>' +
        (opts.portrait ? '<div class="story-portrait">' + opts.portrait + '</div>' : '') +
        (opts.text ? '<div class="body">' + esc(opts.text) + '</div>' : '') +
        (inp ? '<input class="input" id="modal-input" style="margin-top:6px" value="' + esc(inp.value || '') + '" placeholder="' + esc(inp.placeholder || '') + '">' : '') +
        '<div class="foot">' +
        btns.map(function (b, i) { return '<button class="btn ' + (b.cls || '') + '" data-mb="' + i + '">' + esc(b.text) + '</button>'; }).join('') +
        '</div></div></div>';
      const close = function (val) {
        if (val === true && inp) { const ie = rootEl.querySelector('#modal-input'); val = ie ? ie.value : ''; }
        rootEl.innerHTML = '';
        document.removeEventListener('keydown', onKey);
        resolve(val);
      };
      const onKey = function (e) {
        if (e.key === 'Escape') close(false);
        if (e.key === 'Enter' && inp) close(true);
      };
      document.addEventListener('keydown', onKey);
      rootEl.querySelectorAll('[data-mb]').forEach(function (b) {
        b.addEventListener('click', function () { close(btns[Number(b.dataset.mb)].value); });
      });
      rootEl.querySelector('.modal-mask').addEventListener('click', function (e) { if (e.target.classList.contains('modal-mask')) close(false); });
      if (inp) { const ie = rootEl.querySelector('#modal-input'); if (ie) { ie.focus(); ie.select(); } }
    });
  }
  UI.toast = toast; UI.modal = modal;

  /* ============ Canvas 通用 ============ */
  function cssVar(name, fallback) {
    try {
      const v = getComputedStyle(document.body).getPropertyValue(name).trim();
      return v || fallback;
    } catch (e) { return fallback; }
  }
  function setupCanvas(canvas, height) {
    if (!canvas) return null;
    const dpr = Math.min(3, root.devicePixelRatio || 1);
    const w = canvas.clientWidth || (canvas.parentNode && canvas.parentNode.clientWidth) || 600;
    const h = height || canvas.clientHeight || 240;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    canvas.style.height = h + 'px';
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx: ctx, w: w, h: h };
  }

  /* 高 DPI K 线图：蜡烛 + MA5 / MA20 + 成交量 + 价格轴 */
  function drawKline(canvas, bars, opts) {
    opts = opts || {};
    const s = setupCanvas(canvas, opts.height || 320);
    if (!s) return;
    const ctx = s.ctx, W = s.w, H = s.h;
    const bg = cssVar('--chart-bg', '#0d1729'), grid = cssVar('--grid', 'rgba(128,140,160,.12)');
    const textC = cssVar('--muted', '#8b9bb8'), upC = cssVar('--up', '#f6465d'), downC = cssVar('--down', '#2ebd85');
    const ma5C = cssVar('--warn', '#f59e0b'), ma20C = cssVar('--accent2', '#22d3ee');
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    if (!bars || !bars.length) {
      ctx.fillStyle = textC; ctx.font = '13px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('暂无行情数据', W / 2, H / 2); return;
    }
    const range = (opts.range === 0 || !opts.range) ? bars.length : opts.range;
    const data = range >= bars.length ? bars : bars.slice(-range);
    const n = data.length;
    const padL = 8, padR = 58, padT = 10, padB = 22, volH = Math.round(H * 0.2);
    const priceTop = padT, priceBot = H - padB - volH - 8;
    let lo = Infinity, hi = -Infinity, vmax = 0;
    for (const b of data) { if (b.l < lo) lo = b.l; if (b.h > hi) hi = b.h; if (b.v > vmax) vmax = b.v; }
    if (!isFinite(lo) || !isFinite(hi) || hi <= lo) { hi = lo * 1.02 + 0.01; lo = lo * 0.98 - 0.01; }
    const padP = (hi - lo) * 0.08; lo -= padP; hi += padP;
    const plotW = W - padL - padR;
    const step = plotW / Math.max(1, n);
    const xOf = function (i) { return padL + step * (i + 0.5); };
    const yOf = function (p) { return priceTop + (hi - p) / (hi - lo) * (priceBot - priceTop); };
    // 网格与价格刻度
    ctx.strokeStyle = grid; ctx.lineWidth = 1;
    ctx.font = '11px -apple-system, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    for (let k = 0; k <= 4; k++) {
      const p = hi - (hi - lo) * k / 4; const y = Math.round(yOf(p)) + 0.5;
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke();
      ctx.fillStyle = textC; ctx.fillText(p >= 1000 ? p.toFixed(0) : p.toFixed(2), W - padR + 6, y);
    }
    // 成交量
    const volTop = priceBot + 14, volBot = H - padB;
    const closesAll = bars.map(function (b) { return b.c; });
    const ma5 = MS.Predict.emaSeries ? null : null;
    // 计算 MA（使用全部 bars 的简单移动平均，与指标口径一致）
    const startIdx = bars.length - n;
    const ma5v = [], ma20v = [];
    for (let i = 0; i < n; i++) {
      const gi = startIdx + i;
      ma5v.push(gi >= 4 ? (closesAll[gi] + closesAll[gi - 1] + closesAll[gi - 2] + closesAll[gi - 3] + closesAll[gi - 4]) / 5 : null);
      ma20v.push(gi >= 19 ? (function () { let t = 0; for (let j = 0; j < 20; j++) t += closesAll[gi - j]; return t / 20; })() : null);
    }
    for (let i = 0; i < n; i++) {
      const b = data[i], x = xOf(i);
      const up = b.c >= b.o;
      const bw = Math.max(1, Math.min(9, step * 0.62));
      ctx.strokeStyle = up ? upC : downC; ctx.fillStyle = up ? upC : downC;
      const yO = yOf(b.o), yC = yOf(b.c), yH = yOf(b.h), yL = yOf(b.l);
      ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, yH); ctx.lineTo(Math.round(x) + 0.5, yL); ctx.stroke();
      const top = Math.min(yO, yC), hgt = Math.max(1, Math.abs(yC - yO));
      if (opts.hollow && up && bw > 3) {
        ctx.fillStyle = bg; ctx.fillRect(x - bw / 2, top, bw, hgt);
        ctx.strokeRect(x - bw / 2 + 0.5, top + 0.5, bw - 1, hgt - 1);
      } else ctx.fillRect(x - bw / 2, top, bw, hgt);
      if (vmax > 0) {
        const vh = Math.max(1, b.v / vmax * (volBot - volTop));
        ctx.globalAlpha = 0.55; ctx.fillRect(x - bw / 2, volBot - vh, bw, vh); ctx.globalAlpha = 1;
      }
    }
    // 均线
    const drawMA = function (arr, color) {
      ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.beginPath();
      let started = false;
      for (let i = 0; i < n; i++) {
        if (arr[i] === null || arr[i] === undefined) continue;
        const x = xOf(i), y = yOf(arr[i]);
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };
    drawMA(ma5v, ma5C); drawMA(ma20v, ma20C);
    // 最新价标签
    const last = data[n - 1];
    const lc = last.c >= last.o ? upC : downC;
    ctx.fillStyle = lc; ctx.fillRect(W - padR + 2, yOf(last.c) - 9, 52, 18);
    ctx.fillStyle = '#fff'; ctx.fillText(last.c >= 1000 ? last.c.toFixed(0) : last.c.toFixed(2), W - padR + 6, yOf(last.c));
    // 图例
    ctx.textAlign = 'left'; ctx.font = '10.5px sans-serif';
    ctx.fillStyle = ma5C; ctx.fillText('MA5', padL + 4, padT + 8);
    ctx.fillStyle = ma20C; ctx.fillText('MA20', padL + 36, padT + 8);
    ctx.fillStyle = textC; ctx.fillText('最近 ' + n + ' 根 K 线 · 每根 ' + (opts.barInterval || 10) + ' tick', padL + 78, padT + 8);
  }
  UI.drawKline = drawKline;

  /* 迷你走势图 */
  function drawSpark(canvas, closes, color) {
    const s = setupCanvas(canvas, 24);
    if (!s) return;
    const ctx = s.ctx, W = s.w, H = s.h;
    ctx.clearRect(0, 0, W, H);
    if (!closes || closes.length < 2) return;
    let lo = Math.min.apply(null, closes), hi = Math.max.apply(null, closes);
    if (hi <= lo) hi = lo + 1;
    ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.beginPath();
    for (let i = 0; i < closes.length; i++) {
      const x = 1 + i / (closes.length - 1) * (W - 2), y = 2 + (hi - closes[i]) / (hi - lo) * (H - 4);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  UI.drawSpark = drawSpark;

  /* 通用折线图（指数 / 情绪 / 资金流 / 回测曲线） */
  function drawLines(canvas, series, opts) {
    opts = opts || {};
    const s = setupCanvas(canvas, opts.height || 180);
    if (!s) return;
    const ctx = s.ctx, W = s.w, H = s.h;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = cssVar('--chart-bg', '#0d1729'); ctx.fillRect(0, 0, W, H);
    const grid = cssVar('--grid', 'rgba(128,140,160,.12)'), textC = cssVar('--muted', '#8b9bb8');
    const padL = 8, padR = 52, padT = 10, padB = 20;
    const active = series.filter(function (se) { return se.data && se.data.length; });
    if (!active.length) { ctx.fillStyle = textC; ctx.font = '12px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(opts.empty || '暂无数据', W / 2, H / 2); return; }
    let lo = Infinity, hi = -Infinity;
    active.forEach(function (se) { for (const p of se.data) { if (p.v < lo) lo = p.v; if (p.v > hi) hi = p.v; } });
    if (!isFinite(lo)) { lo = 0; hi = 1; }
    if (opts.zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    if (hi <= lo) { hi = lo + 1; }
    const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
    const pw = W - padL - padR, ph = H - padT - padB;
    const yOf = function (v) { return padT + (hi - v) / (hi - lo) * ph; };
    ctx.strokeStyle = grid; ctx.lineWidth = 1; ctx.font = '10.5px sans-serif'; ctx.fillStyle = textC; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    for (let k = 0; k <= 4; k++) {
      const v = hi - (hi - lo) * k / 4, y = Math.round(yOf(v)) + 0.5;
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke();
      ctx.fillText(opts.fmt ? opts.fmt(v) : (Math.abs(v) >= 1000 ? v.toFixed(0) : v.toFixed(2)), W - padR + 6, y);
    }
    if (opts.zero && lo < 0 && hi > 0) {
      ctx.strokeStyle = cssVar('--border2', '#2d4066'); ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(padL, yOf(0)); ctx.lineTo(W - padR, yOf(0)); ctx.stroke(); ctx.setLineDash([]);
    }
    active.forEach(function (se) {
      const d = se.data, n = d.length;
      ctx.strokeStyle = se.color || cssVar('--accent', '#3b82f6'); ctx.lineWidth = se.width || 1.8; ctx.beginPath();
      const xOf = function (i) { return padL + (n === 1 ? 0.5 : i / (n - 1)) * pw; };
      for (let i = 0; i < n; i++) { const x = xOf(i), y = yOf(d[i].v); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.stroke();
      if (se.fill) {
        ctx.lineTo(padL + pw, padT + ph); ctx.lineTo(padL, padT + ph); ctx.closePath();
        ctx.globalAlpha = 0.12; ctx.fillStyle = se.color || cssVar('--accent', '#3b82f6'); ctx.fill(); ctx.globalAlpha = 1;
      }
    });
    if (opts.labels && opts.labels.length) {
      ctx.fillStyle = textC; ctx.font = '10px sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(opts.labels[0], padL, H - 8);
      ctx.textAlign = 'right'; ctx.fillText(opts.labels[opts.labels.length - 1], W - padR, H - 8);
    }
  }
  UI.drawLines = drawLines;

  /* ============ 小工具 ============ */
  function chg(world, stock) {
    const ref = stock.prevClose || stock.initialPrice || stock.price;
    const abs = stock.price - ref;
    return { abs: abs, pct: ref ? abs / ref : 0 };
  }
  UI.chg = chg;
  function cls(v) { return v > 0 ? 'up' : v < 0 ? 'down' : 'muted'; }
  function pctHtml(v) { return '<span class="' + cls(v) + '">' + U.fmtPct(v) + '</span>'; }
  function money(n, world, digits) { return U.fmtMoney(n, world ? world.currency : 'CNY', digits); }
  function stockRow(world, s) {
    const c = chg(world, s);
    const bars = s.history || [];
    const closes = bars.slice(-24).map(function (b) { return b.c; });
    return '<tr class="clickable" data-act="open-stock" data-symbol="' + esc(s.symbol) + '">' +
      '<td><div class="stock-cell"><div><div class="nm">' + esc(s.name) + '</div><div class="cd">' + esc(s.symbol) + ' · ' + esc(s.sector) + '</div></div></div></td>' +
      '<td><span class="pill-val">' + s.price.toFixed(2) + '</span></td>' +
      '<td class="' + cls(c.pct) + '">' + U.fmtPct(c.pct) + '</td>' +
      '<td>' + (s.maShort ? s.maShort.toFixed(2) : '--') + '</td>' +
      '<td>' + (s.maLong ? s.maLong.toFixed(2) : '--') + '</td>' +
      '<td><canvas class="spark" data-spark="' + esc(s.symbol) + '"></canvas></td>' +
      '</tr>';
  }
  UI.stockRow = stockRow;

  /* ============ 页面：极简单页首页 ============ */
  /* 极简模式：顶部趋势图 → 图下交易（仅买卖 + 盈亏统计）→ 下方多只股票可选；仍保留 AI / 算法 / 百科工具入口 */
  function renderMinimalHome(app) {
    const w = app.world;
    const p = w.player;
    const mode = MS.Data.modeOf(w);
    const total = MS.World.totalValue(w);
    const holdVal = MS.World.holdingsValue(w);
    const init = p.initialCapital || 1;
    const totalRet = total - init;
    const posKeys = Object.keys(p.positions).filter(function (k) { return p.positions[k].qty > 0; });
    let sym = UI.state.tradeSymbol;
    if (!sym || !MS.World.getStock(w, sym)) sym = UI.state.tradeSymbol = w.stocks[0].symbol;
    const s = MS.World.getStock(w, sym);
    const c = chg(w, s);
    const bars = s.history || [];
    const closes = bars.slice(-60).map(function (b) { return b.c; });
    const pos = p.positions[s.symbol];
    const sellable = MS.Trade.sellableQty(w, s);
    const clock = MS.Clock.clockOf(w.tick, w);
    const lv = MS.Game.levelOf(w.meta.xp);
    const res = UI.state.tradeResult;
    const amount = Math.max(0, Number(UI.state.amount) || 0);
    const estQty = s.price > 0 ? Math.floor(amount / s.price) : 0;
    const estValue = estQty * s.price;
    const estFee = MS.Trade.calcFee(w, s, 'buy', estValue);
    const idx = w.index, idxH = idx.history || [];
    const idxPrev = idxH.length > 1 ? idxH[idxH.length - 2].v : idx.value;
    const idxChg = idxPrev ? (idx.value - idxPrev) / idxPrev : 0;

    let posMini = '<span class="muted">当前未持有 ' + esc(s.name) + '</span>';
    if (pos && pos.qty > 0) {
      const mv = pos.qty * s.price, pl = mv - pos.avgCost * pos.qty, plPct = pos.avgCost ? s.price / pos.avgCost - 1 : 0;
      posMini = '<span>持仓 <b>' + U.fmtNum(pos.qty, 0) + '</b> 股</span><span>可卖 <b>' + U.fmtNum(sellable, 0) + '</b></span><span>成本 <b>' + pos.avgCost.toFixed(2) + '</b></span>' +
        '<span class="' + cls(pl) + '">浮盈 <b>' + (pl >= 0 ? '+' : '') + U.fmtMoney(pl, w.currency) + '（' + U.fmtPct(plPct) + '）</b></span>';
    }

    let html = '<div class="page-head"><div><h2>极简交易</h2><p>' + esc(w.name) + ' · ' + esc(MS.MARKETS[w.market].name) + ' · 极简单页 · ' + MS.Clock.fmtDate(w.tick) + '（' + clock.hhmm + '）</p></div>' +
      '<div class="row"><span class="badge accent-bg">Lv.' + lv + ' · ' + MS.Game.levelTitle(lv) + '</span><span class="badge ' + (app.paused ? 'warn-bg' : 'ok-bg') + '">' + (app.paused ? '已暂停' : '运行中 ' + (app.speed || 1) + 'x') + '</span></div></div>';

    // 1) 顶部趋势图
    html += '<div class="card tight mini-top" data-guide="stats"><div class="row between mini-quote-row">' +
      '<div><div class="mini-name">' + esc(s.name) + ' <span class="muted mono" style="font-weight:500;font-size:13px">' + esc(s.symbol) + '</span> <span class="badge">' + esc(s.sector) + '</span>' + (pos && pos.qty > 0 ? ' <span class="badge accent-bg">持仓</span>' : '') + '</div>' +
      '<div class="mini-price"><span class="big ' + cls(c.pct) + '">' + s.price.toFixed(2) + '</span> <span class="chg ' + cls(c.pct) + '">' + (c.abs >= 0 ? '+' : '') + c.abs.toFixed(2) + ' (' + U.fmtPct(c.pct) + ')</span></div></div>' +
      '<div class="mini-idx tiny muted">指数 <b>' + idx.value.toFixed(2) + '</b> <span class="' + cls(idxChg) + '">' + U.fmtPct(idxChg) + '</span> · 昨收 ' + (s.prevClose || s.initialPrice).toFixed(2) + ' · 股本参考市值 ' + money(s.price * (s.shares || 0), w) + '</div></div>' +
      '<div class="chart-box mt8" style="border:0;background:transparent"><canvas id="mini-trend" style="width:100%;height:200px"></canvas></div>' +
      '<div class="tiny muted">收盘价走势 · 最近 ' + closes.length + ' 根 K 线（每根 ' + (w.barInterval || 10) + ' tick）· 点击下方股票可切换</div></div>';

    // 盈亏统计
    html += '<div class="grid c4 mt12">' +
      statCard('总资产', money(total, w), '初始 ' + money(init, w) + ' · 收益率 ' + U.fmtPct(totalRet / init), totalRet >= 0 ? 'up' : 'down') +
      statCard('可用现金', money(p.cash, w), '冻结 ' + money(p.frozenCash || 0, w)) +
      statCard('持仓市值', money(holdVal, w), posKeys.length + ' 只持仓 · 浮动盈亏随行情变动') +
      statCard('已实现盈亏', (p.realizedPnl >= 0 ? '+' : '') + money(p.realizedPnl, w), '累计手续费 ' + money(p.fees, w), p.realizedPnl >= 0 ? 'up' : 'down') +
      '</div>';

    // 2) 图下交易：仅买入 / 卖出
    html += '<div class="card mt12" data-guide="trade"><div class="card-title">交易 · ' + esc(s.name) + ' <small>按金额一键成交 · 简化费率 0.03% · 极简单页采购</small></div>' +
      '<div class="row between" style="align-items:flex-end;margin-bottom:8px"><div class="trade-quote"><span class="big ' + cls(c.pct) + '">' + s.price.toFixed(2) + '</span><span class="chg ' + cls(c.pct) + '">' + U.fmtPct(c.pct) + '</span><span class="badge">昨收 ' + (s.prevClose || s.initialPrice).toFixed(2) + '</span></div>' +
      '<div class="mini-pos-mini">' + posMini + '</div></div>' +
      '<div class="row"><div class="field" style="flex:1"><label>金额（' + esc(MS.MARKETS[w.market].symbol) + '）</label><input class="input" type="number" min="0" step="1" placeholder="输入金额，例如 5000" data-input="trade-amount" value="' + esc(UI.state.amount) + '"></div></div>' +
      '<div class="row mt8"><span class="tiny muted">快捷：</span>' + [[1000, '1千'], [5000, '5千'], [10000, '1万'], [50000, '5万']].map(function (x) { return '<button class="chip" data-act="trade-amount-set" data-amount="' + x[0] + '">' + x[1] + '</button>'; }).join('') +
      '<button class="chip" data-act="trade-amount-set" data-amount="all">全部现金</button></div>' +
      '<div class="trade-est"><div class="te"><div class="k">预估股数</div><div class="v">' + U.fmtNum(estQty, 0) + ' 股</div></div><div class="te"><div class="k">预估金额</div><div class="v">' + money(estValue, w) + '</div></div><div class="te"><div class="k">预估手续费（0.03%）</div><div class="v">' + money(estFee, w) + '</div></div></div>' +
      '<div class="row mt12"><button class="btn buy mini-buy" style="flex:1" data-act="trade-submit" data-side="buy">买入</button><button class="btn sell mini-sell" style="flex:1" data-act="trade-submit" data-side="sell">卖出</button></div>' +
      (res ? '<div class="mt8 ' + (res.ok ? 'ok' : 'danger') + '" style="font-size:13px;font-weight:600">' + esc(res.msg) + '</div>' : '') +
      '<div class="tiny muted mt8">按金额以市价成交，系统自动取整为整数股；卖出按金额卖出可卖持仓（金额大于等于可卖市值时全部卖出）。</div></div>';

    // 持仓（简表）
    if (posKeys.length) {
      html += '<div class="card mt12" data-guide="positions"><div class="card-title">我的持仓 <small>' + posKeys.length + ' 只 · 点击股票切换</small></div><div class="table-wrap"><table class="tbl"><thead><tr><th>股票</th><th>持仓</th><th>成本</th><th>现价</th><th>浮动盈亏</th><th>操作</th></tr></thead><tbody>' +
        posKeys.map(function (k) {
          const pk = w.player.positions[k], ss = MS.World.getStock(w, k);
          if (!ss || pk.qty <= 0) return '';
          const val = pk.qty * ss.price, pl = val - pk.avgCost * pk.qty, plPct = pk.avgCost ? ss.price / pk.avgCost - 1 : 0;
          return '<tr class="clickable ' + (k === s.symbol ? 'row-on' : '') + '" data-act="mini-select" data-symbol="' + esc(k) + '"><td><b>' + esc(ss.name) + '</b><div class="tiny muted">' + esc(k) + '</div></td><td>' + U.fmtNum(pk.qty, 0) + '</td><td>' + pk.avgCost.toFixed(2) + '</td><td>' + ss.price.toFixed(2) + '</td>' +
            '<td class="' + cls(pl) + '">' + (pl >= 0 ? '+' : '') + U.fmtMoney(pl, w.currency) + ' <span class="tiny">(' + U.fmtPct(plPct) + ')</span></td>' +
            '<td><button class="btn xs sell" data-act="mini-sell-all" data-symbol="' + esc(k) + '">全部卖出</button></td></tr>';
        }).join('') + '</tbody></table></div></div>';
    }

    // 3) 下方多只股票可选
    const sorted = w.stocks.slice().sort(function (a, b) { return Math.abs(chg(w, b).pct) - Math.abs(chg(w, a).pct); });
    html += '<div class="card mt12"><div class="card-title">选择股票 <small>共 ' + w.stocks.length + ' 只 · 按涨跌幅绝对值排序 · 点击切换上方趋势图与交易</small></div>' +
      '<div class="mini-list">' + sorted.map(function (x) {
        const xc = chg(w, x);
        const xp = w.player.positions[x.symbol];
        return '<button class="mini-row ' + (x.symbol === s.symbol ? 'on' : '') + '" data-act="mini-select" data-symbol="' + esc(x.symbol) + '">' +
          '<span class="mr-name">' + esc(x.name) + '<i>' + esc(x.symbol) + '</i></span>' +
          '<span class="mr-px mono ' + cls(xc.pct) + '">' + x.price.toFixed(2) + '</span>' +
          '<span class="mr-pct mono ' + cls(xc.pct) + '">' + U.fmtPct(xc.pct) + '</span>' +
          (xp && xp.qty > 0 ? '<span class="badge accent-bg">持</span>' : '<span class="mr-dot"></span>') +
          '</button>';
      }).join('') + '</div></div>';

    // 保留入口：AI / 本地算法 / 百科工具 / 任务 / 世界
    html += '<div class="card mt12"><div class="card-title">研究与工具 <small>极简也能用</small></div><div class="grid c3">' +
      '<button class="btn" data-act="nav" data-nav="lab">🧪 AI 实验室（零 Token）</button>' +
      '<button class="btn" data-act="nav" data-nav="arena">⚔️ 本地算法 / 回测</button>' +
      '<button class="btn" data-act="nav" data-nav="tools">📚 市场百科与小工具</button>' +
      '<button class="btn" data-act="nav" data-nav="tasks">🎯 成长任务</button>' +
      '<button class="btn" data-act="nav" data-nav="settings">⚙️ 设置</button>' +
      '<button class="btn" data-act="nav" data-nav="worlds">🗂 世界管理</button></div></div>';

    // 小挑战（盘感 / 打新）保留在底部，兼容今日指引
    html += '<div class="grid c2 mt12" data-guide="play">' + guessCard(w) + ipoCard(w) + '</div>';
    html += guideCard(w);
    return html;
  }

  /* ============ 页面：首页 ============ */
  UI.renderHome = function (app) {
    const w = app.world; if (!w) return emptyView();
    if (MS.Data.modeOf(w).singlePage) return renderMinimalHome(app);
    const p = w.player;
    const total = MS.World.totalValue(w);
    const holdVal = MS.World.holdingsValue(w);
    const posCount = Object.keys(p.positions).filter(function (k) { return p.positions[k].qty > 0; }).length;
    const init = p.initialCapital || 1;
    const totalRet = total - init;
    const idx = w.index;
    const idxHist = idx.history || [];
    const idxPrev = idxHist.length > 1 ? idxHist[idxHist.length - 2].v : idx.value;
    const idxChg = idxPrev ? (idx.value - idxPrev) / idxPrev : 0;
    const sent = w.marketSentiment || 0;
    let upN = 0, downN = 0, flatN = 0;
    w.stocks.forEach(function (s) { const c = chg(w, s); if (c.pct > 0.0001) upN++; else if (c.pct < -0.0001) downN++; else flatN++; });
    const clock = MS.Clock.clockOf(w.tick, w);
    const lv = MS.Game.levelOf(w.meta.xp);
    const nextXp = MS.Game.xpOfLevel(lv + 1), curXp = MS.Game.xpOfLevel(lv);
    const xpPct = Math.max(0, Math.min(1, (w.meta.xp - curXp) / Math.max(1, nextXp - curXp)));
    const mode = MS.Data.modeOf(w);
    const news = (w.news || []).slice(0, 6);
    const hot = w.stocks.slice().sort(function (a, b) { return Math.abs(chg(w, b).pct) - Math.abs(chg(w, a).pct); }).slice(0, 6);
    const aiOut = UI.state.aiHome;

    return '<div class="page-head"><div><h2>久留美陪你盯盘 📈</h2><p>' + esc(w.name) + ' · ' + esc(MS.MARKETS[w.market].name) + ' · ' + esc(mode.name) + ' · ' + MS.Clock.fmtDate(w.tick) + '（模拟时钟 ' + clock.hhmm + '）</p>' + kurumiTipHtml(w) + '</div>' +
      '<div class="row"><span class="badge accent-bg">Lv.' + lv + ' · ' + MS.Game.levelTitle(lv) + '</span><span class="badge">' + esc(w.dataSource ? w.dataSource.label : '内置离线快照') + '</span></div></div>' +

      guideCard(w) +

      '<div class="grid c4" data-guide="stats">' +
      statCard('总资产', money(total, w), '初始 ' + money(init, w) + ' · 收益率 ' + U.fmtPct(totalRet / init), totalRet >= 0 ? 'up' : 'down') +
      statCard('可用现金', money(p.cash, w), '冻结 ' + money(p.frozenCash || 0, w)) +
      statCard('持仓市值', money(holdVal, w), posCount + ' 只持仓 · 浮盈随行情变动') +
      statCard('已实现盈亏', (p.realizedPnl >= 0 ? '+' : '') + money(p.realizedPnl, w), '累计手续费 ' + money(p.fees, w), p.realizedPnl >= 0 ? 'up' : 'down') +
      '</div>' +

      '<div class="grid c3 mt16">' +
      '<div class="card"><div class="card-title">虚拟市场指数 <small>' + pctHtml(idxChg) + '</small></div>' +
      '<div style="font-size:26px;font-weight:800;font-variant-numeric:tabular-nums">' + idx.value.toFixed(2) + '</div>' +
      '<div class="chart-box mt8" style="border:0;background:transparent"><canvas id="home-idx" style="width:100%"></canvas></div></div>' +

      '<div class="card"><div class="card-title">市场情绪 <small>' + (sent > 0.2 ? '偏暖' : sent < -0.2 ? '偏冷' : '中性') + '</small></div>' +
      '<div class="sentiment-bar"><span class="down tiny">恐慌</span><div class="track"><div class="marker" style="left:' + (50 + sent * 45) + '%"></div></div><span class="up tiny">贪婪</span></div>' +
      '<div class="row mt12" style="gap:14px"><div><div class="muted tiny">情绪值</div><div style="font-weight:800">' + (sent >= 0 ? '+' : '') + (sent * 100).toFixed(1) + '</div></div>' +
      '<div><div class="muted tiny">涨 / 平 / 跌</div><div><span class="up">' + upN + '</span> / ' + flatN + ' / <span class="down">' + downN + '</span></div></div></div>' +
      '<div class="row mt12"><span class="badge accent-bg">速度 ' + (app.speed || 1) + 'x</span><span class="badge ' + (app.paused ? 'warn-bg' : 'ok-bg') + '">' + (app.paused ? '已暂停' : '运行中') + '</span><span class="badge">' + esc(MS.MARKETS[w.market].name) + '制度</span><span class="badge">' + (clock.trading ? '交易时段' : '休市') + '</span></div></div>' +

      '<div class="card"><div class="card-title">成长等级 <small>XP ' + w.meta.xp + '</small></div>' +
      '<div class="row"><div class="lv-num" style="font-size:34px">Lv.' + lv + '</div><div style="flex:1;margin-left:12px"><div style="font-weight:700">' + MS.Game.levelTitle(lv) + '</div>' +
      '<div class="progress thin mt8"><i style="width:' + (xpPct * 100).toFixed(1) + '%"></i></div><div class="tiny muted mt4">距下一级 ' + Math.max(0, nextXp - w.meta.xp) + ' XP</div></div></div>' +
      '<div class="row mt12"><span class="badge">成就 ' + Object.keys(w.meta.ach).length + '/' + MS.Game.ACHS.length + '</span><span class="badge">收藏 ' + Object.keys(w.meta.collection).length + '/' + MS.Game.COLLECTS.length + '</span><span class="badge">交易 ' + w.stats.trades + ' 笔</span></div>' +
      '<div class="row mt12"><button class="btn sm primary" data-act="nav" data-nav="tasks">查看任务</button><button class="btn sm" data-act="nav" data-nav="trade">去交易</button></div></div>' +
      '</div>' +

      '<div class="grid c3 mt16">' +
      '<div class="card span2"><div class="card-title">热门股票 <small>按涨跌幅绝对值排序</small></div><div class="table-wrap"><table class="tbl"><thead><tr><th>股票</th><th>现价</th><th>涨跌幅</th><th>MA5</th><th>MA20</th><th>近 24 根走势</th></tr></thead><tbody>' +
      hot.map(function (s) { return stockRow(w, s); }).join('') + '</tbody></table></div></div>' +
      '<div class="card"><div class="card-title">AI 解说 <small>' + (MS.AI.ensureCfg().localTemplate ? '本地模板 · 零 Token' : 'AI 已关闭') + '</small></div>' +
      '<div class="ai-output">' + (aiOut ? '<span class="src">' + esc(aiOut.source === 'remote' ? '远端 AI' : '本地模板') + '</span>\n' + esc(aiOut.text) : '点击下方按钮生成今日盘面解说（本地模板默认零 Token，可在 AI 实验室配置远端模型）。') + '</div>' +
      '<div class="row mt8"><button class="btn sm primary" data-act="home-ai" ' + (UI.state.aiBusy ? 'disabled' : '') + '>' + (UI.state.aiBusy ? '生成中…' : '生成盘面解说') + '</button><button class="btn sm" data-act="nav" data-nav="lab">AI 实验室</button></div></div>' +
      '</div>' +

      '<div class="grid c2 mt16" data-guide="play">' + guessCard(w) + ipoCard(w) + '</div>' +

      '<div class="grid c2 mt16">' +
      '<div class="card"><div class="card-title">最新市场动态 <small>' + (w.events.length ? w.events.length + ' 个事件进行中' : '暂无事件') + '</small></div>' +
      '<div class="news-list">' + (news.length ? news.map(function (n) { return newsItem(w, n); }).join('') : '<div class="muted small">世界刚刚开始，随着时间推进会不断出现新闻与事件。可以加快速度观察市场变化。</div>') + '</div></div>' +
      '<div class="card"><div class="card-title">快捷入口</div><div class="grid c2">' +
      '<button class="btn" data-act="nav" data-nav="market">📈 查看行情</button>' +
      '<button class="btn" data-act="nav" data-nav="trade">💱 买入卖出</button>' +
      '<button class="btn" data-act="nav" data-nav="overview">🌐 市场全景</button>' +
      '<button class="btn" data-act="nav" data-nav="arena">⚔️ 算法回测</button>' +
      '<button class="btn" data-act="nav" data-nav="lab">🧪 AI 实验室</button>' +
      '<button class="btn" data-act="nav" data-nav="worlds">🗂 世界管理</button></div>' +
      '<div class="small muted mt12">模拟周期：' + U.fmtNum(w.tick, 0) + ' tick · 股票 ' + w.stocks.length + ' 只 · Agent ' + w.agents.length + ' 个 · 种子 ' + w.seed + '</div></div>' +
      '</div>';
  };

  const KURUMI_TIPS = [
    '看不懂的行情就先看，别追高。',
    '先设好止损，再想能赚多少。',
    '手续费也是成本，别频繁乱交易。',
    '模拟盘亏的是经验，赚的是手感。',
    '每天猜一次涨跌，盘感是练出来的。',
    '打新中不中看运气，资金别全冻上。',
    '行情不好就歇一会儿，市场明天还开着。',
  ];
  function kurumiTip(w) {
    const day = Math.floor(w.tick / MS.TICKS_PER_DAY) + 1;
    return KURUMI_TIPS[U.h32(w.seed || 1, day, 7) % KURUMI_TIPS.length];
  }
  function kurumiTipHtml(w) {
    return '<div class="kurumi-tip"><span class="kt-ava">🧒</span><span><b>久留美说：</b>' + esc(kurumiTip(w)) + '</span></div>';
  }
  function guideCard(w) {
    const list = MS.Guide.checklist(w);
    const done = list.filter(function (x) { return x.done; }).length;
    const pct = list.length ? done / list.length * 100 : 0;
    const g = MS.Guide.ensure(w);
    const items = list.map(function (it) {
      return '<div class="guide-item ' + (it.done ? 'done' : '') + '">' +
        '<span class="gi-check">' + (it.done ? '✓' : '○') + '</span>' +
        '<span class="gi-main"><b>' + esc(it.title) + '</b><span>' + esc(it.hint) + '</span></span>' +
        (it.done ? '<span class="badge ok-bg">已完成</span>' : '<button class="btn xs primary" data-act="guide-go" data-go="' + esc(it.go) + '">去完成</button>') +
        '</div>';
    }).join('');
    return '<div class="card mt16 guide-card" data-guide="guide">' +
      '<div class="card-title">今日指引 <small>' + done + ' / ' + list.length + ' 完成 · 全部完成奖励 ' + MS.Guide.REWARD_XP + ' XP' + (g.rewarded ? '（已领取）' : '') + '</small>' +
      '<span><button class="btn xs" data-act="guide-start">' + (g.done ? '重看新手引导' : '打开新手引导') + '</button></span></div>' +
      '<div class="progress thin"><i style="width:' + pct.toFixed(0) + '%"></i></div>' +
      '<div class="guide-list mt12">' + items + '</div>' +
      (g.rewarded ? '<div class="tiny up mt8">全部完成，奖励已到账。继续去 AI 实验室、算法竞技场和成长任务里逛逛吧！</div>' : '') +
      '</div>';
  }

  function guessCard(w) {
    const pl = MS.Play.ensure(w);
    const day = Math.floor(w.tick / MS.TICKS_PER_DAY) + 1;
    const hot = w.stocks.slice().sort(function (a, b) { return Math.abs(chg(w, b).pct) - Math.abs(chg(w, a).pct); });
    let sym = UI.state.guessSymbol;
    if (!sym || !MS.World.getStock(w, sym)) { sym = UI.state.guessSymbol = (hot[0] || w.stocks[0]).symbol; }
    const g = pl.guess;
    const acc = pl.guessTotal ? pl.guessRight / pl.guessTotal : 0;
    let body;
    if (g && g.day === day) {
      body = '<div class="row between"><span class="badge accent-bg">今日已猜 · 等待结算</span><span class="badge">第 ' + day + ' 天</span></div>' +
        '<div class="small" style="margin-top:10px">你猜 <b>' + esc(g.name) + '</b> 明日 <b class="' + (g.dir === 'up' ? 'up' : 'down') + '">' + (g.dir === 'up' ? '看涨 ↑' : '看跌 ↓') + '</b>（猜价 ' + g.refPrice.toFixed(2) + '）</div>' +
        '<div class="tiny muted mt8">下一交易日开盘按收盘价相对猜价结算。命中获得 XP，连续命中奖励递增（最高 60 XP）。</div>';
    } else {
      body = '<div class="row"><select class="select" style="flex:1;min-width:150px" data-change="guess-symbol">' +
        w.stocks.map(function (s) { return '<option value="' + esc(s.symbol) + '" ' + (s.symbol === sym ? 'selected' : '') + '>' + esc(s.name + ' (' + s.symbol + ')') + ' · ' + s.price.toFixed(2) + '</option>'; }).join('') + '</select></div>' +
        '<div class="row mt8"><button class="btn buy" style="flex:1" data-act="guess-submit" data-dir="up">猜明天涨 ↑</button><button class="btn sell" style="flex:1" data-act="guess-submit" data-dir="down">猜明天跌 ↓</button></div>' +
        '<div class="tiny muted mt8">每个模拟日可猜一次，次日开盘按收盘价方向结算；命中 +XP，连击奖励递增。</div>';
    }
    const hist = pl.guessHistory.slice(0, 5).map(function (h) {
      return '<div class="row between tiny" style="padding:3px 0"><span>第 ' + h.day + ' 天 · ' + esc(h.name) + ' · 猜' + (h.dir === 'up' ? '涨' : '跌') + '</span><span class="' + (h.hit ? 'up' : 'down') + '">' + (h.hit ? '命中' : '未中') + ' ' + U.fmtPct(h.ret) + ' · +' + h.xp + ' XP</span></div>';
    }).join('');
    return '<div class="card" data-guide="guess"><div class="card-title">盘感挑战 <small>连击 ' + pl.guessStreak + ' · 最佳 ' + pl.guessBest + ' · 准确率 ' + (pl.guessTotal ? (acc * 100).toFixed(0) + '%' : '--') + '（' + pl.guessRight + '/' + pl.guessTotal + '）</small></div>' +
      body + (hist ? '<div class="mt12" style="border-top:1px solid var(--border);padding-top:6px">' + hist + '</div>' : '') + '</div>';
  }

  function ipoCard(w) {
    const pl = MS.Play.ensure(w);
    const ipo = pl.ipo;
    let body = '';
    if (ipo && ipo.status === 'open') {
      const cost = MS.Play.ipoCost(ipo);
      body = '<div class="row between"><div><div style="font-weight:800;font-size:16px">' + esc(ipo.name) + ' <span class="muted small">' + esc(ipo.symbol) + '</span></div>' +
        '<div class="row mt8"><span class="badge accent-bg">招股中</span><span class="badge">' + esc(MS.MARKETS[ipo.market].name) + '</span><span class="badge">' + esc(ipo.sector) + '</span><span class="badge">每签 ' + ipo.lot + ' 股</span><span class="badge warn-bg">中签率约 ' + Math.round(ipo.hitRate * 100) + '%</span></div></div>' +
        '<div style="text-align:right"><div class="tiny muted">发行价</div><div style="font-size:20px;font-weight:800">' + ipo.issuePrice.toFixed(2) + '</div></div></div>' +
        '<div class="row between mt12"><div class="small">申购 1 签需冻结 <b>' + money(cost, w) + '</b> <span class="tiny muted">（可用 ' + money(w.player.cash, w) + '）</span></div>' +
        (ipo.applied ? '<span class="badge ok-bg">已申购 · 等待下一交易日开盘公布</span>' : '<button class="btn sm primary" data-act="ipo-apply">申购 1 签</button>') + '</div>' +
        '<div class="small muted mt8">下一交易日开盘公布中签并上市：中签获得 ' + ipo.lot + ' 股，未中签全额退回冻结资金。上市首日价格由模拟引擎生成，可能上涨也可能破发。</div>';
    } else {
      body = '<div class="small muted">暂无招股中的新股。每只新股上市后隔 2 个交易日开启下一只招股。</div>';
    }
    const hist = pl.ipoHistory.slice(0, 3).map(function (h) {
      const dirCls = h.firstChg >= 0 ? 'up' : 'down';
      return '<div class="row between tiny" style="padding:3px 0"><span>' + esc(h.name) + ' <span class="muted">' + esc(h.symbol) + '</span></span><span>发行 ' + h.issuePrice.toFixed(2) + ' → 开盘 <span class="' + dirCls + '">' + h.openPrice.toFixed(2) + '（' + U.fmtPct(h.firstChg) + '）</span>' + (h.applied ? (h.hit ? ' · 中签' : ' · 未中') : ' · 未参与') + '</span></div>';
    }).join('');
    return '<div class="card" data-guide="ipo"><div class="card-title">打新申购 <small>中签 ' + pl.ipoHit + ' 次 · 参与 ' + pl.ipoAppliedTotal + ' 次</small></div>' + body +
      (hist ? '<div class="mt12" style="border-top:1px solid var(--border);padding-top:6px">' + hist + '</div>' : '') + '</div>';
  }

  function emptyView() {
    return '<div class="card"><h2 style="margin:0 0 8px">还没有世界</h2><p class="muted">请到「世界管理」创建一个模拟世界。</p><button class="btn primary" data-act="nav" data-nav="worlds">前往世界管理</button></div>';
  }
  function statCard(k, v, s, vCls) {
    return '<div class="stat"><div class="k">' + esc(k) + '</div><div class="v ' + (vCls || '') + '">' + esc(v) + '</div><div class="s">' + esc(s) + '</div></div>';
  }
  function newsItem(w, n) {
    const dir = n.impact > 0.005 ? 'up' : n.impact < -0.005 ? 'down' : 'muted';
    return '<div class="news-item"><div class="ttl"><span class="badge">' + esc((MS.Events.TYPE_LABEL && MS.Events.TYPE_LABEL[n.type]) || '事件') + '</span>' + esc(n.title || '') + '</div>' +
      (n.description ? '<div class="dsc">' + esc(n.description) + '</div>' : '') +
      '<div class="meta"><span>' + esc(n.clock || '') + '</span><span class="' + dir + '">影响 ' + U.fmtPct(n.impact * 10, 1) + '</span><span>' + (n.scope === 'stock' ? '个股' : n.scope === 'sector' ? '板块' : '全市场') + '</span><span>' + (n.source === 'ai' ? 'AI 生成' : n.source === 'real' ? '真实数据' : '本地引擎') + '</span></div></div>';
  }
  UI.newsItem = newsItem;

  /* ============ 页面：行情列表 ============ */
  UI.renderMarket = function (app) {
    const w = app.world; if (!w) return emptyView();
    const f = UI.state.listFilter;
    const tag = f.tag || 'ALL';
    const sectors = [];
    w.stocks.forEach(function (s) { if (sectors.indexOf(s.sector) < 0) sectors.push(s.sector); });
    if (f.sector !== 'ALL' && sectors.indexOf(f.sector) < 0) f.sector = 'ALL';
    const held = function (s) { const p = w.player.positions[s.symbol]; return !!(p && p.qty > 0); };
    let list = w.stocks.filter(function (s) {
      if (f.sector !== 'ALL' && s.sector !== f.sector) return false;
      if (f.q) {
        const q = f.q.toLowerCase();
        if (s.symbol.toLowerCase().indexOf(q) < 0 && s.name.toLowerCase().indexOf(q) < 0) return false;
      }
      const c = chg(w, s).pct;
      if (tag === 'HOLD' && !held(s)) return false;
      if (tag === 'UP' && !(c > 0.0001)) return false;
      if (tag === 'DOWN' && !(c < -0.0001)) return false;
      if (tag === 'LIMIT' && !(MS.Data.isRealistic(w) && s.limitUp && (s.price >= s.limitUp - 1e-9 || s.price <= s.limitDown + 1e-9))) return false;
      return true;
    });
    const sorters = {
      chg: function (a, b) { return chg(w, b).pct - chg(w, a).pct; },
      price: function (a, b) { return b.price - a.price; },
      name: function (a, b) { return a.symbol < b.symbol ? -1 : 1; },
      vol: function (a, b) { return (b.vol || 0) - (a.vol || 0); },
    };
    list = list.slice().sort(sorters[f.sort] || sorters.chg);
    const total = w.player.initialCapital;

    // 市场摘要
    let upN = 0, downN = 0, flatN = 0, avg = 0, best = null, worst = null;
    w.stocks.forEach(function (s) {
      const c = chg(w, s).pct; avg += c;
      if (c > 0.0001) upN++; else if (c < -0.0001) downN++; else flatN++;
      if (!best || c > chg(w, best).pct) best = s;
      if (!worst || c < chg(w, worst).pct) worst = s;
    });
    avg /= Math.max(1, w.stocks.length);
    const holdN = w.stocks.filter(held).length;
    const curSort = f.sort || 'chg';
    const th = function (id, label) {
      return '<th class="sortable ' + (curSort === id ? 'active' : '') + '" data-act="mkt-sort" data-sort="' + id + '" title="点击按' + label + '排序">' + label + (curSort === id ? ' ↓' : '') + '</th>';
    };
    const tags = [['ALL', '全部 ' + w.stocks.length], ['HOLD', '持仓 ' + holdN], ['UP', '上涨 ' + upN], ['DOWN', '下跌 ' + downN], ['LIMIT', '涨跌停']];

    return '<div class="page-head"><div><h2>行情</h2><p>' + esc(MS.MARKETS[w.market].name) + ' · 共 ' + w.stocks.length + ' 只 · 数据来源：' + esc(w.dataSource ? w.dataSource.label : '内置') + '</p></div>' +
      '<div class="row"><button class="btn sm" data-act="updown-toggle">切换涨跌颜色（当前' + (UI.state.updown === 'red' ? '红涨绿跌' : '绿涨红跌') + '）</button></div></div>' +

      '<div class="mkt-summary">' +
      '<div class="ms-item"><div class="k">涨跌分布</div><div class="v"><span class="up">' + upN + '</span> <span class="muted" style="font-size:12px">涨</span> · <span class="muted">' + flatN + '</span> <span class="muted" style="font-size:12px">平</span> · <span class="down">' + downN + '</span> <span class="muted" style="font-size:12px">跌</span></div><div class="s">平均涨跌 <span class="' + cls(avg) + '">' + U.fmtPct(avg) + '</span></div></div>' +
      '<div class="ms-item"><div class="k">领涨</div><div class="v">' + (best ? esc(best.name) : '--') + '</div><div class="s ' + (best ? cls(chg(w, best).pct) : '') + '">' + (best ? best.price.toFixed(2) + ' ' + U.fmtPct(chg(w, best).pct) : '') + '</div></div>' +
      '<div class="ms-item"><div class="k">领跌</div><div class="v">' + (worst ? esc(worst.name) : '--') + '</div><div class="s ' + (worst ? cls(chg(w, worst).pct) : '') + '">' + (worst ? worst.price.toFixed(2) + ' ' + U.fmtPct(chg(w, worst).pct) : '') + '</div></div>' +
      '<div class="ms-item"><div class="k">我的持仓</div><div class="v">' + holdN + ' <span class="muted" style="font-size:12px">只</span></div><div class="s">可用 ' + money(w.player.cash, w) + ' · 初始 ' + money(total, w) + '</div></div>' +
      '</div>' +

      '<div class="card tight" data-guide="market">' +
      '<div class="tbl-tools">' +
      '<div class="row"><input class="input" style="width:190px" placeholder="搜索代码 / 名称" data-input="mkt-search" value="' + esc(f.q) + '">' +
      '<select class="select" style="width:auto" data-change="mkt-sector"><option value="ALL">全部板块</option>' + sectors.map(function (sc) { return '<option value="' + esc(sc) + '" ' + (f.sector === sc ? 'selected' : '') + '>' + esc(sc) + '</option>'; }).join('') + '</select></div>' +
      '<div class="row">' + tags.map(function (t) { return '<button class="chip ' + (tag === t[0] ? 'active' : '') + '" data-act="mkt-tag" data-tag="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>' +
      '</div>' +
      '<div class="table-wrap has-sticky"><table class="tbl sticky-first"><thead><tr>' +
      '<th>股票</th>' + th('price', '现价') + th('chg', '涨跌幅') + '<th>MA5</th><th>MA20</th><th>RSI</th>' + th('vol', '波动率') + '<th>状态</th><th>近 24 根走势</th></tr></thead><tbody>' +
      (list.length ? list.map(function (s) {
        const c = chg(w, s), isHold = held(s);
        const bars = s.history || [];
        const closes = bars.slice(-40).map(function (b) { return b.c; });
        let rsi = '--';
        if (closes.length >= 15) { const r = MS.Predict.rsiAt(closes, closes.length - 1, 14); if (r !== null) rsi = r.toFixed(0); }
        let stateBadge = '';
        if ((s.haltedUntil || 0) > w.tick) stateBadge = '<span class="badge warn-bg">停牌</span>';
        else if (MS.Data.isRealistic(w) && s.limitUp && s.price >= s.limitUp - 1e-9) stateBadge = '<span class="badge up-bg">涨停</span>';
        else if (MS.Data.isRealistic(w) && s.limitDown && s.price <= s.limitDown + 1e-9) stateBadge = '<span class="badge down-bg">跌停</span>';
        else if (s.limitUp) stateBadge = '<span class="tiny muted">' + s.limitDown.toFixed(2) + ' ~ ' + s.limitUp.toFixed(2) + '</span>';
        else stateBadge = '<span class="tiny muted">T+0 · 无涨跌停</span>';
        return '<tr class="clickable" data-act="open-stock" data-symbol="' + esc(s.symbol) + '">' +
          '<td><div class="stock-cell"><div><div class="nm">' + esc(s.name) + (isHold ? '<span class="hold-dot">持仓</span>' : '') + '</div><div class="cd">' + esc(s.symbol) + ' · ' + esc(s.sector) + '</div></div></div></td>' +
          '<td><span class="pill-val">' + s.price.toFixed(2) + '</span></td>' +
          '<td class="' + cls(c.pct) + '">' + U.fmtPct(c.pct) + '</td>' +
          '<td>' + (s.maShort ? s.maShort.toFixed(2) : '--') + '</td>' +
          '<td>' + (s.maLong ? s.maLong.toFixed(2) : '--') + '</td>' +
          '<td>' + rsi + '</td><td>' + ((s.vol || 0) * 100).toFixed(0) + '%</td><td>' + stateBadge + '</td>' +
          '<td><canvas class="spark" data-spark="' + esc(s.symbol) + '"></canvas></td></tr>';
      }).join('') : '<tr><td colspan="9" class="muted" style="text-align:center;padding:26px">没有匹配的股票（试试切换筛选或清空搜索）</td></tr>') +
      '</tbody></table></div>' +
      '<div class="row between" style="padding:8px 12px 4px"><span class="tiny faint">共 ' + list.length + ' / ' + w.stocks.length + ' 只 · 横向滑动表格时股票名称固定在左侧，表头排序可点击 · 点击任意行查看详情</span><span class="tiny muted">每 450ms 原地刷新数据，不打断滚动</span></div></div>';
  };

  /* ============ 页面：股票详情 ============ */
  UI.renderDetail = function (app) {
    const w = app.world; if (!w) return emptyView();
    const s = MS.World.getStock(w, UI.state.detailSymbol) || w.stocks[0];
    if (!s) return emptyView();
    UI.state.detailSymbol = s.symbol;
    const c = chg(w, s);
    const mode = MS.Data.modeOf(w);
    const bars = s.history || [];
    const closes = bars.map(function (b) { return b.c; });
    const ind = closes.length >= 26 ? MS.Predict.indicatorsFromCloses(closes) : null;
    const halted = (s.haltedUntil || 0) > w.tick;
    const limitUpHit = MS.Data.isRealistic(w) && s.limitUp && s.price >= s.limitUp - 1e-9;
    const limitDownHit = MS.Data.isRealistic(w) && s.limitDown && s.price <= s.limitDown + 1e-9;
    const hold = w.player.positions[s.symbol];

    let html = '<div class="page-head"><div class="row"><button class="btn sm" data-act="nav" data-nav="market">← 返回行情</button>' +
      '<div><h2 style="display:inline">' + esc(s.name) + ' <span class="muted" style="font-weight:500;font-size:14px">' + esc(s.symbol) + '</span></h2>' +
      '<p>' + esc(s.sector) + ' · ' + esc(MS.MARKETS[w.market === 'MULTI' ? s.market : w.market].name) + ' · 公允值 ' + s.fairValue.toFixed(2) + ' · 偏离 ' + U.fmtPct((s.price / Math.max(0.01, s.fairValue) - 1), 1) + '</p></div></div>' +
      '<div class="row">' + (hold && hold.qty > 0 ? '<button class="btn sm sell" data-act="goto-trade" data-symbol="' + esc(s.symbol) + '" data-side="sell">卖出</button>' : '') + '<button class="btn sm primary" data-act="goto-trade" data-symbol="' + esc(s.symbol) + '" data-side="buy">' + (hold && hold.qty > 0 ? '买入' : '去交易') + '</button></div></div>';

    html += '<div class="card"><div class="row between"><div>' +
      '<div style="font-size:30px;font-weight:800;font-variant-numeric:tabular-nums" class="' + cls(c.pct) + '">' + s.price.toFixed(2) + '</div>' +
      '<div class="' + cls(c.pct) + '" style="font-weight:700">' + (c.abs >= 0 ? '+' : '') + c.abs.toFixed(2) + ' (' + U.fmtPct(c.pct) + ')</div></div>' +
      '<div class="row">' + (halted ? '<span class="badge warn-bg">停牌中</span>' : '') + (limitUpHit ? '<span class="badge up-bg">涨停</span>' : '') + (limitDownHit ? '<span class="badge down-bg">跌停</span>' : '') +
      '<span class="badge">昨收 ' + (s.prevClose || s.initialPrice).toFixed(2) + '</span>' +
      (s.limitUp ? '<span class="badge">涨停 ' + s.limitUp.toFixed(2) + '</span><span class="badge">跌停 ' + s.limitDown.toFixed(2) + '</span>' : '<span class="badge">无涨跌停</span>') +
      '<span class="badge">' + (MS.Data.rulesFor(w, s).market.t1 ? 'T+1' : 'T+0') + '</span>' +
      (hold ? '<span class="badge accent-bg">持仓 ' + U.fmtNum(hold.qty, 0) + ' 股 · 成本 ' + hold.avgCost.toFixed(2) + '</span>' : '<span class="badge">未持仓</span>') +
      '</div></div></div>';

    html += '<div class="grid c3 mt12">';
    // K 线
    html += '<div class="card span2"><div class="card-title">K 线图 <div class="seg">' + [[40, '40根'], [80, '80根'], [160, '160根'], [0, '全部']].map(function (x) {
      return '<button class="' + (UI.state.klineRange === x[0] ? 'active' : '') + '" data-act="kline-range" data-range="' + x[0] + '">' + x[1] + '</button>';
    }).join('') + '</div></div>' +
      '<div class="chart-box"><canvas id="detail-kline" style="width:100%;height:330px"></canvas></div>' +
      '<div class="chart-legend"><span><i style="background:' + cssVar('--up') + '"></i>上涨</span><span><i style="background:' + cssVar('--down') + '"></i>下跌</span><span><i style="background:' + cssVar('--warn') + '"></i>MA5</span><span><i style="background:' + cssVar('--accent2') + '"></i>MA20</span><span>每根 K 线 = ' + (w.barInterval || 10) + ' tick</span></div></div>';

    // 技术指标
    html += '<div class="card"><div class="card-title">技术指标 <small>' + (mode.indicators ? '本地计算' : '当前模式已隐藏指标') + '</small></div>';
    if (!mode.indicators) html += '<div class="muted small">当前模式隐藏技术指标面板。可在世界管理中新开「拟真模式」世界查看完整指标、盘口与预测。</div>';
    else if (!ind) html += '<div class="muted small">历史数据不足（需 ≥ 26 根 K 线）。</div>';
    else {
      const kv = function (k, v, cl) { return '<div class="row between" style="padding:5px 0;border-bottom:1px dashed var(--border)"><span class="muted small">' + k + '</span><span class="mono ' + (cl || '') + '" style="font-weight:700">' + v + '</span></div>'; };
      html += kv('MA5 / MA10', ind.ma5.toFixed(2) + ' / ' + ind.ma10.toFixed(2)) +
        kv('MA20 / MA60', ind.ma20.toFixed(2) + ' / ' + (ind.ma60 !== null ? ind.ma60.toFixed(2) : '--')) +
        kv('EMA12 / EMA26', ind.ema12.toFixed(2) + ' / ' + ind.ema26.toFixed(2)) +
        kv('RSI(14)', ind.rsi14 !== null ? ind.rsi14.toFixed(1) + (ind.rsi14 > 70 ? ' 超买' : ind.rsi14 < 30 ? ' 超卖' : '') : '--', ind.rsi14 > 70 ? 'down' : ind.rsi14 < 30 ? 'up' : '') +
        kv('MACD / 信号 / 柱', ind.macd.macd.toFixed(3) + ' / ' + ind.macd.signal.toFixed(3) + ' / ' + ind.macd.hist.toFixed(3), ind.macd.hist >= 0 ? 'up' : 'down') +
        kv('布林 上 / 中 / 下', ind.bb.upper.toFixed(2) + ' / ' + ind.bb.mid.toFixed(2) + ' / ' + ind.bb.lower.toFixed(2)) +
        kv('20 日波动率', (ind.vol20 * 100).toFixed(2) + '%') +
        kv('年化波动率', ((s.vol || 0) * 100).toFixed(1) + '%') +
        kv('日成交额(参考)', U.fmtMoney(s.liquidity, MS.MARKETS[w.market === 'MULTI' ? s.market : w.market].currency)) +
        kv('总股本(参考)', U.fmtNum(s.shares, 0) + ' 股');
    }
    html += '</div></div>';

    // 盘口 + 预测
    html += '<div class="grid c3 mt12">';
    if (mode.orderbook) {
      const book = MS.OrderBook.buildBook(w, s);
      const lot = MS.OrderBook.lotOf(w, s);
      const lvl = function (side, lv, i) {
        const q = lv.qty;
        const maxQ = Math.max(book.bids[4].qty, book.asks[4].qty);
        return '<div class="lvl"><div class="bar" style="width:' + Math.min(100, q / maxQ * 100).toFixed(0) + '%;background:' + (side === 'ask' ? cssVar('--up') : cssVar('--down')) + '"></div>' +
          '<span class="lb">' + (side === 'ask' ? '卖' : '买') + (5 - i) + '</span><span class="px ' + (side === 'ask' ? 'up' : 'down') + '">' + lv.price.toFixed(2) + '</span><span class="qt">' + U.fmtNum(q, 0) + '</span></div>';
      };
      html += '<div class="card"><div class="card-title">五档盘口 <small>确定性盘口 · 每手 ' + lot + ' 股</small></div><div class="book">' +
        '<div class="book-col asks"><div class="book-head"><span>卖盘</span><span>数量</span></div>' + book.asks.map(function (lv, i) { return lvl('ask', lv, i); }).slice().reverse().join('') + '</div>' +
        '<div class="book-col bids"><div class="book-head"><span>买盘</span><span>数量</span></div>' + book.bids.map(function (lv, i) { return lvl('bid', lv, i); }).join('') + '</div></div>' +
        '<div class="book-spread">买卖价差 ' + book.spread.toFixed(2) + '（' + (book.spread / s.price * 10000).toFixed(0) + ' bp） · 市价单按盘口逐档撮合</div></div>';
    } else {
      html += '<div class="card"><div class="card-title">盘口</div><div class="muted small">当前模式隐藏五档盘口，市价单按盘口撮合后以成交均价结算。</div></div>';
    }

    if (mode.prediction) {
      let pred = null, predErr = null;
      try { pred = getPrediction(w, s); } catch (e) { predErr = e.message || String(e); }
      html += '<div class="card span2"><div class="card-title">本地多模型预测 <small>零 Token · 无未来数据泄漏 · 预测仅供参考</small>' +
        '<span><button class="btn xs" data-act="pred-log" data-symbol="' + esc(s.symbol) + '">记录本次预测</button></span></div>';
      if (predErr) html += '<div class="danger small">预测计算失败：' + esc(predErr) + '</div>';
      else if (!pred) html += '<div class="muted small">历史数据不足（需 ≥ 26 根 K 线），暂时无法预测。</div>';
      else {
        const cb = pred.combined;
        html += '<div class="row" style="gap:18px;align-items:flex-start"><div style="flex:1;min-width:200px">' +
          '<div class="pred-bar"><div class="u" style="width:' + (cb.up * 100).toFixed(0) + '%"></div><div class="f" style="width:' + (cb.flat * 100).toFixed(0) + '%"></div><div class="d" style="width:' + (cb.down * 100).toFixed(0) + '%"></div></div>' +
          '<div class="pred-pct"><span class="up">上涨 ' + (cb.up * 100).toFixed(1) + '%</span><span class="muted">震荡 ' + (cb.flat * 100).toFixed(1) + '%</span><span class="down">下跌 ' + (cb.down * 100).toFixed(1) + '%</span></div>' +
          '<div class="row mt8"><span class="badge">预期收益 ' + U.fmtPct(cb.exp * 5, 2) + '（5 根）</span><span class="badge">置信度 ' + (cb.conf * 100).toFixed(0) + '%</span>' +
          (cb.risk ? '<span class="badge warn-bg">风险 ' + (cb.risk * 100).toFixed(2) + '%</span>' : '') +
          '<span class="badge">权重：' + (w.settings.autoWeights ? '自动' : '手动') + '</span></div>' +
          (cb.range ? '<div class="tiny muted mt8">蒙特卡洛 90% 区间：' + cb.range[0].toFixed(2) + ' ~ ' + cb.range[1].toFixed(2) + '，中位数 ' + cb.median.toFixed(2) + '</div>' : '') +
          '</div><div style="flex:1;min-width:220px">' +
          pred.models.map(function (m) {
            if (!m.out) return '<div class="model-row"><span>' + esc(m.name) + ' <span class="faint tiny">' + esc(m.group) + '</span></span><span class="muted tiny">数据不足</span><span></span></div>';
            const wgt = pred.weights[m.id] !== undefined ? pred.weights[m.id] : 1;
            const dir = m.out.up >= m.out.down ? 'up' : 'down';
            return '<div class="model-row"><span>' + esc(m.name) + ' <span class="faint tiny">' + esc(m.group) + '</span></span>' +
              '<div class="progress thin ' + dir + '" title="上涨概率"><i style="width:' + (m.out.up * 100).toFixed(0) + '%"></i></div>' +
              '<span class="' + dir + '">' + (m.out.up * 100).toFixed(0) + '% <span class="faint tiny">w' + wgt.toFixed(1) + '</span></span></div>';
          }).join('') + '</div></div>';
        // 预测记录命中率
        const logs = (w.predLog || []).filter(function (l) { return l.sym === s.symbol && l.actual !== null; });
        if (logs.length) {
          const hit = logs.filter(function (l) { return l.correct; }).length;
          const mae = logs.reduce(function (a, l) { return a + Math.abs(l.actual - l.exp); }, 0) / logs.length;
          html += '<div class="row mt8"><span class="badge">预测对照 ' + logs.length + ' 条</span><span class="badge ok-bg">方向命中率 ' + (hit / logs.length * 100).toFixed(0) + '%</span><span class="badge">平均绝对误差 ' + (mae * 100).toFixed(2) + '%</span></div>';
        } else html += '<div class="tiny muted mt8">尚无已结算的预测记录，可点击「记录本次预测」，1 根 K 线后自动对照实际涨跌。</div>';
      }
      html += '</div>';
    } else {
      html += '<div class="card span2"><div class="card-title">预测</div><div class="muted small">当前模式已隐藏预测功能。本地 12 模型预测可在「拟真模式」世界或 AI 实验室中使用。</div></div>';
    }
    html += '</div>';
    return html;
  };

  function getPrediction(w, s) {
    const key = s.symbol + '|' + w.tick + '|' + w.tradeTick + '|' + s.price.toFixed(3);
    if (UI.state.predCache && UI.state.predCache.key === key) return UI.state.predCache.value;
    const val = MS.Predict.predictStock(w, s);
    UI.state.predCache = { key: key, value: val };
    return val;
  }
  UI.getPrediction = getPrediction;

  /* ============ 页面：交易 ============ */
  UI.renderTrade = function (app) {
    const w = app.world; if (!w) return emptyView();
    const mode = MS.Data.modeOf(w);
    let sym = UI.state.tradeSymbol;
    if (!sym || !MS.World.getStock(w, sym)) sym = UI.state.tradeSymbol = w.stocks[0].symbol;
    const s = MS.World.getStock(w, sym);
    const c = chg(w, s);
    const st = MS.Trade.stockState(w, s);
    const pos = w.player.positions[s.symbol];
    const sellable = MS.Trade.sellableQty(w, s);
    const lot = MS.OrderBook.lotOf(w, s);
    const rules = MS.Data.rulesFor(w, s);
    const side = UI.state.tradeSide === 'sell' ? 'sell' : 'buy';
    const type = mode.limit ? UI.state.tradeType : 'market';
    const res = UI.state.tradeResult;
    const minLot = mode.domainRules && lot > 1 ? lot : 1;
    const mktName = MS.MARKETS[w.market === 'MULTI' ? s.market : w.market].name;

    // 预估金额与费用
    let estQty = 0, estPrice = s.price, estValue = 0, estFee = 0;
    if (mode.byAmount) {
      const amt = Math.max(0, Number(UI.state.amount) || 0);
      estQty = s.price > 0 ? Math.floor(amt / s.price) : 0;
      estValue = estQty * s.price;
      estFee = MS.Trade.calcFee(w, s, side, estValue);
    } else {
      estQty = Math.floor((Number(UI.state.qty) || 0) / minLot) * minLot;
      estPrice = type === 'limit' ? (Number(UI.state.limit) || Number(s.price.toFixed(2))) : s.price;
      estValue = estQty * estPrice;
      estFee = estValue > 0 ? MS.Trade.calcFee(w, s, side, estValue) : 0;
    }
    const estTotal = side === 'buy' ? estValue + estFee : estValue - estFee;

    // 持仓浮盈摘要
    let posMini = '<span class="muted">当前未持有 ' + esc(s.name) + '，下单后这里显示持仓成本与浮盈</span>';
    if (pos && pos.qty > 0) {
      const mv = pos.qty * s.price, pl = mv - pos.avgCost * pos.qty, plPct = pos.avgCost ? s.price / pos.avgCost - 1 : 0;
      posMini = '<span>持仓 <b>' + U.fmtNum(pos.qty, 0) + '</b> 股</span><span>可卖 <b>' + U.fmtNum(sellable, 0) + '</b> 股</span><span>成本 <b>' + pos.avgCost.toFixed(2) + '</b></span>' +
        '<span>市值 <b>' + money(mv, w) + '</b></span><span class="' + cls(pl) + '">浮动盈亏 <b>' + (pl >= 0 ? '+' : '') + U.fmtMoney(pl, w.currency) + '（' + U.fmtPct(plPct) + '）</b></span>';
    }

    // 快捷切换股票（持仓优先 + 涨跌幅活跃股）
    const quick = [];
    w.stocks.forEach(function (x) { const p = w.player.positions[x.symbol]; if (p && p.qty > 0) quick.push(x); });
    w.stocks.slice().sort(function (a, b) { return Math.abs(chg(w, b).pct) - Math.abs(chg(w, a).pct); }).forEach(function (x) { if (quick.indexOf(x) < 0) quick.push(x); });
    const qchips = quick.slice(0, 8).map(function (x) {
      const px = w.player.positions[x.symbol];
      return '<button class="chip ' + (x.symbol === s.symbol ? 'active' : '') + '" data-act="trade-switch" data-symbol="' + esc(x.symbol) + '">' + esc(x.name) + (px && px.qty > 0 ? ' · 持' : '') + ' <span class="' + cls(chg(w, x).pct) + '">' + U.fmtPct(chg(w, x).pct) + '</span></button>';
    }).join('');

    // 盘口
    const book = mode.orderbook ? MS.OrderBook.buildBook(w, s) : null;
    let bookHtml = '<div class="card"><div class="card-title">' + (book ? '五档盘口' : '行情摘要') + ' <small>' + (book ? '确定性盘口 · 每手 ' + lot + ' 股 · 点击价格可填入限价' : '当前模式隐藏盘口') + '</small></div>';
    if (book) {
      const maxQ = Math.max(book.bids[4].qty, book.asks[4].qty);
      const lvl = function (sd, lv, i) {
        return '<div class="lvl clickable" data-act="trade-pick-price" data-price="' + lv.price.toFixed(2) + '" title="点击填入限价 ' + lv.price.toFixed(2) + '">' +
          '<div class="bar" style="width:' + Math.min(100, lv.qty / maxQ * 100).toFixed(0) + '%;background:' + (sd === 'ask' ? cssVar('--up') : cssVar('--down')) + '"></div>' +
          '<span class="lb">' + (sd === 'ask' ? '卖' : '买') + (5 - i) + '</span><span class="px ' + (sd === 'ask' ? 'up' : 'down') + '">' + lv.price.toFixed(2) + '</span><span class="qt">' + U.fmtNum(lv.qty, 0) + '</span></div>';
      };
      bookHtml += '<div class="book-col asks" style="margin-bottom:6px">' + book.asks.map(function (lv, i) { return lvl('ask', lv, i); }).slice().reverse().join('') + '</div>' +
        '<div class="book-spread">价差 ' + book.spread.toFixed(2) + '（' + (book.spread / Math.max(0.01, s.price) * 10000).toFixed(0) + ' bp）</div>' +
        '<div class="book-col bids">' + book.bids.map(function (lv, i) { return lvl('bid', lv, i); }).join('') + '</div>' +
        '<div class="tiny muted mt8" style="line-height:1.7">市价单按五档逐档撮合，超出五档部分按末档价加冲击' + (mode.domainRules ? '；拟真模式含滑点与市场冲击' : '') + '。当前价差与深度为确定性模拟盘口。</div>';
    } else {
      bookHtml += '<div class="muted small" style="line-height:1.9">昨收 ' + (s.prevClose || s.initialPrice).toFixed(2) + '<br>现价 ' + s.price.toFixed(2) + '<br>涨跌 ' + (c.abs >= 0 ? '+' : '') + c.abs.toFixed(2) + '（' + U.fmtPct(c.pct) + '）<br>波动率 ' + ((s.vol || 0) * 100).toFixed(0) + '%<br>当前模式按金额市价成交，不展示盘口与委托类型。</div>';
    }
    bookHtml += '</div>';

    let html = '<div class="page-head"><div><h2>交易</h2><p>可用现金 ' + money(w.player.cash, w) + ' · 冻结 ' + money(w.player.frozenCash || 0, w) + ' · 持仓市值 ' + money(MS.World.holdingsValue(w), w) + '</p></div>' +
      '<div class="row"><span class="badge accent-bg">' + esc(mode.short) + '模式</span><span class="badge ' + (st.trading ? 'ok-bg' : 'warn-bg') + '">' + (st.trading ? '交易时段' : '非交易时段') + '</span>' + (st.halted ? '<span class="badge warn-bg">停牌</span>' : '') + '</div></div>';

    html += '<div class="trade-grid">';
    // 下单卡
    html += '<div class="card" data-guide="trade"><div class="card-title">下单 <small>' + esc(mktName) + ' · ' + (rules.market.t1 ? 'T+1' : 'T+0') + ' · ' + (rules.market.limitPct ? '涨跌停 ±' + (rules.market.limitPct * 100) + '%' : '无涨跌停') + ' · 每手 ' + lot + ' 股</small></div>' +
      '<div class="row" style="margin-bottom:8px"><label class="small muted" style="width:40px">股票</label><select class="select" style="flex:1;min-width:180px" data-change="trade-symbol">' +
      w.stocks.map(function (x) { return '<option value="' + esc(x.symbol) + '" ' + (x.symbol === s.symbol ? 'selected' : '') + '>' + esc(x.name + ' (' + x.symbol + ')') + ' — ' + x.price.toFixed(2) + '</option>'; }).join('') + '</select></div>' +
      '<div class="row" style="margin-bottom:10px"><span class="tiny muted">快捷：</span>' + qchips + '</div>' +
      '<div class="row between" style="align-items:flex-end"><div class="trade-quote"><span class="big ' + cls(c.pct) + '">' + s.price.toFixed(2) + '</span>' +
      '<span class="chg ' + cls(c.pct) + '">' + (c.abs >= 0 ? '+' : '') + c.abs.toFixed(2) + ' (' + U.fmtPct(c.pct) + ')</span>' +
      '<span class="badge">昨收 ' + (s.prevClose || s.initialPrice).toFixed(2) + '</span>' +
      (MS.Data.isRealistic(w) && s.limitUp ? '<span class="badge">涨停 ' + s.limitUp.toFixed(2) + ' / 跌停 ' + s.limitDown.toFixed(2) + '</span>' : '') +
      '</div></div>' +
      '<div class="pos-mini">' + posMini + '</div>';

    if (mode.byAmount) {
      html += '<div class="row mt12"><div class="field" style="flex:1"><label>金额（' + esc(rules.market.symbol) + '）</label><input class="input" type="number" min="0" step="1" placeholder="例如 5000" data-input="trade-amount" value="' + esc(UI.state.amount) + '"></div></div>' +
        '<div class="row mt8"><span class="tiny muted">快捷：</span>' + [[1000, '1千'], [5000, '5千'], [10000, '1万'], [50000, '5万']].map(function (x) { return '<button class="chip" data-act="trade-amount-set" data-amount="' + x[0] + '">' + x[1] + '</button>'; }).join('') +
        '<button class="chip" data-act="trade-amount-set" data-amount="all">全部现金</button></div>' +
        '<div class="trade-est"><div class="te"><div class="k">预估成交股数</div><div class="v">' + U.fmtNum(estQty, 0) + ' 股</div></div><div class="te"><div class="k">预估金额</div><div class="v">' + money(estValue, w) + '</div></div><div class="te"><div class="k">预估手续费（0.03%）</div><div class="v">' + money(estFee, w) + '</div></div></div>' +
        '<div class="row mt12"><button class="btn buy" style="flex:1" data-act="trade-submit" data-side="buy">按金额买入</button><button class="btn sell" style="flex:1" data-act="trade-submit" data-side="sell">按金额卖出</button></div>' +
        '<div class="tiny muted mt8">' + (mode.singlePage ? '极简单页' : '标准模式（原极简玩法）') + '：按金额市价成交，系统自动取整为整数股；隐藏复杂委托与盘口。</div>';
    } else {
      html += '<div class="row mt12"><div class="seg"><button class="' + (side === 'buy' ? 'active' : '') + '" data-act="trade-side" data-side="buy">买入</button><button class="' + (side === 'sell' ? 'active' : '') + '" data-act="trade-side" data-side="sell">卖出</button></div>' +
        '<div class="seg">' + (mode.limit ? '<button class="' + (type === 'market' ? 'active' : '') + '" data-act="trade-type" data-type="market">市价委托</button><button class="' + (type === 'limit' ? 'active' : '') + '" data-act="trade-type" data-type="limit">限价委托</button>' : '<button class="active">仅市价委托</button>') + '</div></div>' +
        '<div class="form-grid mt12">' +
        '<div class="field"><label>数量（股）' + (rules.market.lot > 1 ? ' · 需为 ' + lot + ' 整数倍' : '') + '</label><input class="input" type="number" min="0" step="' + (rules.market.lot > 1 ? lot : 1) + '" placeholder="' + (side === 'buy' ? '买入数量' : '卖出数量') + '" data-input="trade-qty" value="' + esc(UI.state.qty) + '">' +
        '<div class="row" style="gap:6px;margin-top:4px"><button class="btn xs" data-act="trade-fill" data-fill="0.25">1/4</button><button class="btn xs" data-act="trade-fill" data-fill="0.5">1/2</button><button class="btn xs" data-act="trade-fill" data-fill="0.75">3/4</button><button class="btn xs" data-act="trade-fill" data-fill="1">全部</button></div></div>' +
        (type === 'limit' ? '<div class="field"><label>限价（' + esc(rules.market.symbol) + '）</label><input class="input" type="number" min="0" step="' + rules.market.priceUnit + '" data-input="trade-limit" value="' + esc(UI.state.limit || s.price.toFixed(2)) + '" placeholder="' + s.price.toFixed(2) + '"><div class="hint">限价当日有效（拟真模式收盘自动撤销）· 点右侧盘口可快速填价</div></div>' : '<div class="field"><label>市价委托</label><div class="input" style="opacity:.8">按盘口逐档成交' + (mode.domainRules ? '，超出五档按末档价加冲击' : '') + '</div><div class="hint">想指定成交价？切换到「限价委托」或点击右侧盘口价格</div></div>') +
        '</div>' +
        '<div class="trade-est"><div class="te"><div class="k">预估' + (type === 'limit' ? '委托' : '成交') + '金额</div><div class="v">' + money(estValue, w) + '</div></div><div class="te"><div class="k">预估手续费</div><div class="v">' + money(estFee, w) + '</div></div><div class="te"><div class="k">' + (side === 'buy' ? '预估需付合计' : '预估到手金额') + '</div><div class="v">' + money(estTotal, w) + '</div></div></div>' +
        '<div class="row mt12 between"><div class="small muted">' + (side === 'buy' ? '按现价最多可买约 ' + U.fmtNum(Math.floor(w.player.cash / (Math.max(0.01, s.price) * 1.004) / minLot) * minLot, 0) + ' 股' : '当前可卖 ' + U.fmtNum(sellable, 0) + ' 股') +
        (estQty > 0 ? ' · 预估 ' + U.fmtNum(estQty, 0) + ' 股' : '') + '</div>' +
        '<button class="btn ' + (side === 'buy' ? 'buy' : 'sell') + '" style="min-width:150px" data-act="trade-submit">' + (side === 'buy' ? '买入' : '卖出') + (type === 'limit' ? '（限价）' : '（市价）') + '</button></div>' +
        (MS.Data.isRealistic(w) && !st.trading ? (type !== 'limit' ? '<div class="tiny warn mt8">非交易时段：市价单不可用，仅可挂限价委托，开市后自动参与撮合（开盘首个 tick 集合竞价）。</div>' : '<div class="tiny muted mt8">非交易时段：限价委托将挂起，开市后参与撮合。</div>') : '');
    }
    if (res) html += '<div class="mt12 ' + (res.ok ? 'ok' : 'danger') + '" style="font-size:13px;font-weight:600">' + esc(res.msg) + '</div>';
    html += '<div class="tiny faint mt8">规则：' + esc(describeRules(rules, mode)) + '</div>';
    html += '</div>';

    html += bookHtml;
    html += '</div>';

    // 挂单
    html += '<div class="card mt12"><div class="card-title">当前委托 <small>' + w.player.pendingOrders.length + ' 笔</small></div>';
    if (w.player.pendingOrders.length) {
      html += '<div class="table-wrap"><table class="tbl"><thead><tr><th>时间</th><th>股票</th><th>方向</th><th>剩余数量</th><th>限价</th><th>冻结金额</th><th>操作</th></tr></thead><tbody>' +
        w.player.pendingOrders.map(function (o) {
          const os = MS.World.getStock(w, o.symbol);
          return '<tr><td>' + o.tick + '</td><td>' + esc(os ? os.name : o.symbol) + '</td><td class="' + (o.side === 'buy' ? 'up' : 'down') + '">' + (o.side === 'buy' ? '买入' : '卖出') + '</td><td>' + U.fmtNum(o.qty, 0) + '</td><td>' + Number(o.limitPrice).toFixed(2) + '</td><td>' + money(o.frozenCash || 0, w) + '</td><td><button class="btn xs danger" data-act="cancel-order" data-id="' + esc(o.id) + '">撤单</button></td></tr>';
        }).join('') + '</tbody></table></div>';
    } else html += '<div class="muted small">暂无挂单。限价委托未立即成交的部分会显示在这里，撤单后冻结资金/股份立即释放。</div>';
    html += '</div>';

    // 条件单
    const stops = w.player.stops || [];
    html += '<div class="card mt12"><div class="card-title">条件单（止损 / 止盈） <small>' + stops.length + ' 笔 · 触发时按市价卖出全部可卖持仓</small></div>';
    if (stops.length) {
      html += '<div class="table-wrap"><table class="tbl"><thead><tr><th>股票</th><th>类型</th><th>触发价</th><th>现价</th><th>状态</th><th>操作</th></tr></thead><tbody>' +
        stops.map(function (st) {
          const ss = MS.World.getStock(w, st.symbol);
          if (!ss) return '';
          const near = st.kind === 'stop' ? st.price >= ss.price * 0.98 : st.price <= ss.price * 1.02;
          return '<tr><td>' + esc(ss.name) + '</td><td><span class="badge ' + (st.kind === 'stop' ? 'warn-bg' : 'ok-bg') + '">' + (st.kind === 'stop' ? '止损' : '止盈') + '</span></td><td>' + Number(st.price).toFixed(2) + '</td><td>' + ss.price.toFixed(2) + '</td><td>' + (near ? '<span class="tiny up">接近触发</span>' : '<span class="tiny muted">监控中</span>') + '</td><td><button class="btn xs danger" data-act="stop-del" data-id="' + esc(st.id) + '">撤销</button></td></tr>';
        }).join('') + '</tbody></table></div>';
    } else html += '<div class="muted small">还没有条件单。在下方持仓里点「止损 / 止盈」设置触发价，价格触及后自动市价卖出；拟真模式下仅在交易时段触发，停牌或 T+1 不可卖时自动等待。</div>';
    html += '</div>';

    // 持仓
    html += '<div class="card mt12" data-guide="positions"><div class="card-title">我的持仓 <small>' + Object.keys(w.player.positions).filter(function (k) { return w.player.positions[k].qty > 0; }).length + ' 只</small></div>';
    const posKeys = Object.keys(w.player.positions).filter(function (k) { return w.player.positions[k].qty > 0; });
    if (posKeys.length) {
      html += '<div class="table-wrap"><table class="tbl"><thead><tr><th>股票</th><th>持仓</th><th>可卖</th><th>成本价</th><th>现价</th><th>市值</th><th>浮动盈亏</th><th>操作</th></tr></thead><tbody>' +
        posKeys.map(function (k) {
          const p = w.player.positions[k], ss = MS.World.getStock(w, k);
          if (!ss || p.qty <= 0) return '';
          const val = p.qty * ss.price, pl = val - p.avgCost * p.qty, plPct = p.avgCost ? (ss.price / p.avgCost - 1) : 0;
          const sq = MS.Trade.sellableQty(w, ss);
          return '<tr><td><div class="nm" style="font-weight:700">' + esc(ss.name) + '</div><div class="cd tiny muted">' + esc(k) + '</div></td><td>' + U.fmtNum(p.qty, 0) + '</td><td>' + U.fmtNum(sq, 0) + '</td><td>' + p.avgCost.toFixed(2) + '</td><td>' + ss.price.toFixed(2) + '</td><td>' + money(val, w) + '</td>' +
            '<td class="' + cls(pl) + '">' + (pl >= 0 ? '+' : '') + U.fmtMoney(pl, w.currency) + ' <span class="tiny">(' + U.fmtPct(plPct) + ')</span></td>' +
            '<td><button class="btn xs primary" data-act="trade-switch" data-symbol="' + esc(k) + '" data-side="buy">买入</button> <button class="btn xs" data-act="pick-sell" data-symbol="' + esc(k) + '">卖出</button> <button class="btn xs" data-act="stop-set" data-symbol="' + esc(k) + '" data-kind="stop">止损</button> <button class="btn xs" data-act="stop-set" data-symbol="' + esc(k) + '" data-kind="take">止盈</button></td></tr>';
        }).join('') + '</tbody></table></div>';
    } else html += '<div class="muted small">暂无持仓。买入后这里会显示成本、浮盈和可卖数量。</div>';
    html += '</div>';

    // 成交记录
    html += '<div class="card mt12"><div class="card-title">成交记录 <small>最近 ' + Math.min(30, w.player.trades.length) + ' 笔 / 共 ' + w.player.trades.length + ' 笔保存</small></div>';
    if (w.player.trades.length) {
      html += '<div class="table-wrap"><table class="tbl"><thead><tr><th>时间</th><th>股票</th><th>方向</th><th>数量</th><th>成交价</th><th>金额</th><th>手续费</th><th>已实现盈亏</th></tr></thead><tbody>' +
        w.player.trades.slice(0, 30).map(function (t) {
          const ts = MS.World.getStock(w, t.symbol);
          return '<tr><td class="tiny muted">' + esc(t.clock || '') + '</td><td>' + esc(ts ? ts.name : t.symbol) + '</td><td class="' + (t.side === 'buy' ? 'up' : 'down') + '">' + (t.side === 'buy' ? '买入' : '卖出') + '</td><td>' + U.fmtNum(t.qty, 0) + '</td><td>' + Number(t.price).toFixed(2) + '</td><td>' + money(t.value, w) + '</td><td>' + U.fmtNum(t.fee, 2) + '</td>' +
            '<td class="' + (t.pnl === undefined ? 'muted' : cls(t.pnl)) + '">' + (t.pnl === undefined ? '--' : (t.pnl >= 0 ? '+' : '') + U.fmtNum(t.pnl, 2)) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    } else html += '<div class="muted small">还没有成交记录，去下第一笔单吧。</div>';
    html += '</div>';
    return html;
  };

  function describeRules(rules, mode) {
    const f = rules.fee || {}, key = rules.key, m = rules.market || {};
    const parts = [];
    if (key === 'CN') {
      parts.push('T+1', '涨跌停 ±' + ((m.limitPct || 0.1) * 100) + '%', '佣金 ' + ((f.commission || 0.0003) * 10000).toFixed(0) + '‱（最低 ' + (f.minCommission || 5) + '）', '过户费 ' + ((f.transfer || 0.00001) * 100).toFixed(3) + '%', '卖出印花税 ' + ((f.stampSell || 0.0005) * 100).toFixed(2) + '%');
    } else if (key === 'HK') {
      parts.push('T+0', '无涨跌停', '佣金 ' + ((f.commission || 0.0003) * 10000).toFixed(0) + '‱（最低 ' + (f.minCommission || 3) + '）', '双边印花税 ' + ((f.stampBoth || 0.001) * 100).toFixed(2) + '%', '交易征费 ' + ((f.levy || 0.0000565) * 100).toFixed(4) + '%');
    } else {
      parts.push('T+0', '无涨跌停', '佣金 ' + ((f.commission || 0.0003) * 10000).toFixed(0) + '‱（最低 ' + (f.minCommission || 1) + '）', '卖出 SEC 费 ' + ((f.secFeeSell || 0.0000278) * 100).toFixed(4) + '%');
    }
    if (mode && mode.feeSimplified) parts.push('简化费率 0.03% · 按金额市价成交');
    if (mode && mode.domainRules) parts.push('含交易时段 / 集合竞价 / 跨日撤单 / 滑点与冲击');
    return parts.join(' · ');
  }

  /* ============ 视图渲染 / 刷新 / 顶栏与侧边栏 ============ */
  const PAGE_FN = { home: 'renderHome', market: 'renderMarket', detail: 'renderDetail', trade: 'renderTrade', overview: 'renderOverview',
    lab: 'renderLab', arena: 'renderArena', worlds: 'renderWorlds', tasks: 'renderTasks', settings: 'renderSettings', tools: 'renderTools' };

  /* 轻量 DOM morph：自动刷新时原地更新节点，不重建 DOM，保留滚动位置、焦点与输入状态 */
  function morphAttrs(a, b, skip) {
    for (let i = a.attributes.length - 1; i >= 0; i--) {
      const name = a.attributes[i].name;
      if (skip && skip.indexOf(name) >= 0) continue;
      if (!b.hasAttribute(name)) a.removeAttribute(name);
    }
    for (let i = 0; i < b.attributes.length; i++) {
      const at = b.attributes[i];
      if (skip && skip.indexOf(at.name) >= 0) continue;
      if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value);
    }
  }
  function morphNode(a, b) {
    if (!a || !b) return;
    if (a.nodeType !== b.nodeType) { if (a.parentNode) a.parentNode.replaceChild(b, a); return; }
    if (a.nodeType === 3 || a.nodeType === 8) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
    if (a.nodeType !== 1) return;
    if (a.tagName !== b.tagName) { if (a.parentNode) a.parentNode.replaceChild(b, a); return; }
    const tag = a.tagName;
    const focused = (typeof document !== 'undefined' && document.activeElement === a);
    if (focused && (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT')) return;
    if (tag === 'CANVAS') { morphAttrs(a, b, ['width', 'height']); return; }
    if (tag === 'INPUT') {
      morphAttrs(a, b, ['value', 'checked']);
      const isCheck = a.type === 'checkbox' || a.type === 'radio';
      if (isCheck) {
        const want = b.hasAttribute('checked');
        if (a.checked !== want) a.checked = want;
      } else if (a.value !== b.value) a.value = b.value;
      return;
    }
    if (tag === 'TEXTAREA') {
      morphAttrs(a, b, []);
      if (a.value !== b.value) a.value = b.value;
      return;
    }
    morphAttrs(a, b, []);
    const ac = Array.prototype.slice.call(a.childNodes);
    const bc = Array.prototype.slice.call(b.childNodes);
    let i = 0;
    for (; i < bc.length; i++) {
      if (i < ac.length) morphNode(ac[i], bc[i]);
      else a.appendChild(bc[i]);
    }
    while (ac.length > i) { a.removeChild(ac[ac.length - 1]); ac.pop(); }
    if (tag === 'SELECT' && a.value !== b.value) a.value = b.value;
  }
  UI.morphNode = morphNode;

  UI.renderView = function (forceFull) {
    const appObj = MS.app; if (!appObj) return;
    const view = document.getElementById('view'); if (!view) return;
    const w = appObj.world;
    const tab = appObj.gate ? 'worlds' : (appObj.tab || 'home');
    let html;
    try {
      const fn = UI[PAGE_FN[tab] || 'renderHome'];
      html = fn ? fn(appObj) : emptyView();
    } catch (e) {
      console.error('render error', e);
      html = '<div class="card"><b>页面渲染出错：</b> ' + esc(e && e.message ? e.message : String(e)) + '<div class="mt8"><button class="btn sm primary" data-act="nav" data-nav="home">返回首页</button></div></div>';
    }
    const key = tab + '|' + (w ? w.id : 'none') + '|' + (appObj.gate ? 'gate' : 'open');
    const canMorph = !forceFull && UI._renderKey === key && view.firstChild;
    if (canMorph) {
      const tmp = document.createElement('div');
      tmp.innerHTML = html;
      const keepTop = view.scrollTop;
      const ac = Array.prototype.slice.call(view.childNodes);
      const bc = Array.prototype.slice.call(tmp.childNodes);
      let i = 0;
      for (; i < bc.length; i++) {
        if (i < ac.length) morphNode(ac[i], bc[i]);
        else view.appendChild(bc[i]);
      }
      while (ac.length > i) { view.removeChild(ac[ac.length - 1]); ac.pop(); }
      if (view.scrollTop !== keepTop) view.scrollTop = keepTop;
    } else {
      const scrollTop = view.scrollTop;
      view.innerHTML = html;
      view.scrollTop = (UI._renderKey === key) ? scrollTop : 0;
      UI._renderKey = key;
    }
    try { if (UI.afterRender) UI.afterRender(tab, appObj); } catch (e2) { console.error('afterRender error', e2); }
    UI.updateChrome(appObj);
  };

  /* 刷新当前页面：焦点在输入框内时默认跳过（force=true 时重渲染并恢复焦点与光标） */
  UI.refresh = function (force) {
    const ae = document.activeElement;
    const activeKey = ae && ae.dataset && ae.dataset.input ? ae.dataset.input : null;
    if (!force && activeKey) return;
    const tag = ae ? ae.tagName : '';
    const editable = activeKey && (tag === 'INPUT' || tag === 'TEXTAREA');
    const selStart = editable && ae.selectionStart !== undefined && ae.type !== 'checkbox' && ae.type !== 'number' ? ae.selectionStart : null;
    UI.renderView();
    if (editable) {
      const el = document.querySelector('[data-input="' + activeKey + '"]');
      if (el && el !== document.activeElement) {
        el.focus();
        if (selStart !== null) { try { el.setSelectionRange(selStart, selStart); } catch (e) { /* number 输入框不支持 */ } }
      }
    }
  };

  /* 顶栏/侧边栏中需要高频更新的数值（不重渲染页面，不打断输入） */
  UI.updateTopbar = function (appObj) {
    const w = appObj.world; if (!w) return;
    const clockEl = document.getElementById('tb-clock');
    if (clockEl) {
      const c = MS.Clock.clockOf(w.tick, w);
      clockEl.textContent = 'D' + c.day + ' ' + c.hhmm + (appObj.paused ? ' · 已暂停' : ' · ' + (appObj.speed || 1) + 'x');
      clockEl.className = 'tb-clock ' + (appObj.paused ? 'closed' : (c.trading ? 'live' : 'closed'));
    }
    const total = MS.World.totalValue(w);
    const init = w.player.initialCapital || 1;
    const pct = (total - init) / init;
    const vEl = document.getElementById('tb-assets-value');
    const pEl = document.getElementById('tb-assets-pct');
    if (vEl) vEl.textContent = U.fmtMoney(total, w.currency);
    if (pEl) { pEl.textContent = (pct >= 0 ? '+' : '') + U.fmtPct(pct); pEl.className = 'p ' + (pct >= 0 ? 'up' : 'down'); }
    const dayEl = document.getElementById('sb-world-day');
    if (dayEl) dayEl.textContent = 'D' + (Math.floor(w.tick / MS.TICKS_PER_DAY) + 1) + ' · ' + MS.Clock.fmtClock(w.tick, w).split(' ')[1];
    updateTicker(appObj);
  };

  /* 常驻市场动态条：仅标准 / 拟真显示；极简单页不显示 */
  function updateTicker(appObj) {
    const bar = document.getElementById('live-ticker'); if (!bar) return;
    const w = appObj.world;
    const show = !!(w && !appObj.gate && MS.Data.modeOf(w).ticker);
    if (bar.hidden === show) bar.hidden = !show;
    if (!show) return;
    const news = w.news || [];
    const body = document.getElementById('live-ticker-body');
    const cnt = document.getElementById('live-ticker-count');
    if (body) {
      if (news.length) {
        const top = news.slice(0, 2).map(function (n) {
          const dir = n.impact > 0.005 ? 'up' : n.impact < -0.005 ? 'down' : 'muted';
          return '<span class="tk-tag">' + esc((MS.Events.TYPE_LABEL && MS.Events.TYPE_LABEL[n.type]) || '事件') + '</span><span class="tk-ttl">' + esc(n.title || '') + '</span><span class="' + dir + '">' + U.fmtPct((n.impact || 0) * 10, 1) + '</span><span class="tk-time">' + esc(n.clock || '') + '</span>';
        }).join('<span class="tk-sep">｜</span>');
        if (body.dataset.sig !== news[0].id + '|' + news.length) { body.innerHTML = top; body.dataset.sig = news[0].id + '|' + news.length; }
      } else if (body.dataset.sig !== 'empty') { body.innerHTML = '<span class="tk-ttl muted">暂无市场动态，随时间推进会不断出现新闻与事件</span>'; body.dataset.sig = 'empty'; }
    }
    if (cnt) cnt.textContent = news.length ? '进行中 ' + w.events.length + ' · 共 ' + news.length + ' 条' : '';
  }
  UI.updateTicker = updateTicker;

  /* 顶栏、速度按钮、导航激活态、侧边栏世界卡 */
  UI.updateChrome = function (appObj) {
    const w = appObj.world;
    document.body.classList.toggle('gate', !!appObj.gate);
    document.body.classList.toggle('mode-mini', !!(w && MS.Data.modeOf(w).singlePage));
    const tab = appObj.gate ? 'worlds' : (appObj.tab || 'home');
    const titleEl = document.getElementById('tb-title');
    if (titleEl) titleEl.textContent = w ? w.name : '久留美模拟器';
    document.querySelectorAll('#speed-group .speed-btn, #sidebar .speed-btn').forEach(function (b) {
      b.classList.toggle('active', Number(b.dataset.speed) === appObj.speed);
    });
    const pauseBtn = document.getElementById('btn-pause');
    if (pauseBtn) {
      pauseBtn.textContent = appObj.paused ? '▶' : '⏸';
      pauseBtn.classList.toggle('on', !!appObj.paused);
      pauseBtn.title = appObj.paused ? '继续（空格）' : '暂停（空格）';
    }
    document.querySelectorAll('.nav-item[data-nav]').forEach(function (b) {
      const nav = b.dataset.nav;
      const active = nav === tab || (tab === 'detail' && nav === 'market');
      b.classList.toggle('active', active);
    });
    const nameEl = document.getElementById('sb-world-name');
    const modeEl = document.getElementById('sb-world-mode');
    if (nameEl) nameEl.textContent = w ? w.name : '尚未载入世界';
    if (modeEl) modeEl.textContent = w ? (MS.MARKETS[w.market].name + ' · ' + MS.Data.modeOf(w).short) : '—';
    const st = document.getElementById('sb-save-text');
    if (st) st.textContent = '自动存档 10s · ' + (appObj.lastSaveAt ? ('上次 ' + new Date(appObj.lastSaveAt).toTimeString().slice(0, 8)) : '等待首次保存');
    UI.updateTopbar(appObj);
    updateTicker(appObj);
  };

  UI.loadAppearance = loadAppearance;

  UI.helpers = { statCard, newsItem, emptyView, cls, pctHtml, money, cssVar, chg };
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : globalThis));
if (typeof module !== 'undefined' && module.exports) module.exports = (typeof window !== 'undefined' ? window : globalThis).MS;
