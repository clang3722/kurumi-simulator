/* app.js — 应用入口：三时钟调度（模拟时钟 / 撮合时钟 / 渲染时钟）、速度与暂停、Worker 批量推进、自动存档、事件绑定、PWA */
(function (root) {
  'use strict';
  const MS = root.MS = root.MS || {};
  const UI = MS.UI;
  const app = MS.app = {
    world: null, engine: null, tradeEngine: null, clock: null,
    tab: 'home', speed: 1, paused: false,
    gate: true, workerReady: false, workerBusy: false, _worker: null, _wid: 0, _wcb: {}, _pendingSteps: 0, _drainWaiters: [],
    _batchTimer: null, _sentNotices: null, _saveWhenIdle: false,
    storageBackend: 'IndexedDB', lastSaveAt: 0, _initialized: false,
  };
  const now = function () { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); };
  let lastPump = now();

  /* ---------------- 世界切换 ---------------- */
  function adoptWorld(w) {
    app.world = w;
    app.engine = new MS.MarketEngine(w);
    app.tradeEngine = new MS.Trade.TradingEngine(w);
    if (!w.settings) w.settings = { speed: 1, paused: false, upRed: true, autoWeights: true, modelWeights: null };
    const sp = Number(w.settings.speed);
    app.speed = MS.SPEEDS.indexOf(sp) >= 0 ? sp : 1;
    app.paused = !!w.settings.paused;
    if (UI && UI.state) {
      const st = UI.state;
      if (!st.tradeSymbol || !MS.World.getStock(w, st.tradeSymbol)) st.tradeSymbol = w.stocks[0] ? w.stocks[0].symbol : null;
      if (!st.detailSymbol || !MS.World.getStock(w, st.detailSymbol)) st.detailSymbol = w.stocks[0] ? w.stocks[0].symbol : null;
      if (!st.arena.symbol || !MS.World.getStock(w, st.arena.symbol)) st.arena.symbol = w.stocks[0] ? w.stocks[0].symbol : null;
      st.predCache = null;
      // 切换世界时清理可能残留的委托输入状态，避免把上一世界的委托价/数量带过来
      st.tradeType = 'market'; st.limit = ''; st.qty = ''; st.amount = ''; st.tradeResult = null;
      st.labOut = {}; st.aiHome = null; st.exportText = ''; st.importSaveText = '';
    }
    if (app.clock) {
      app.clock.setSpeed(app.speed); app.clock.accum = 0;
      if (app.paused) app.clock.pause(); else app.clock.resume();
    }
    MS.Store.setCurrent(w.id);
    lastPump = now();
    return w;
  }
  app.adoptWorld = adoptWorld;

  /* 首屏世界门：必须选择或创建一个世界后才能进入其他页面 */
  app.exitGate = function () {
    app.gate = false;
    try { sessionStorage.setItem('marketsim:entered', '1'); } catch (e) { /* ignore */ }
    document.body.classList.remove('gate');
    app.setTab('home');
    if (MS.Guide && MS.Guide.maybeStart) MS.Guide.maybeStart(app.world);
  };
  app.enterGate = function () {
    if (MS.Guide && MS.Guide.close) MS.Guide.close();
    app.gate = true;
    app.world = null; app.engine = null; app.tradeEngine = null;
    try { sessionStorage.removeItem('marketsim:entered'); } catch (e) { /* ignore */ }
    document.body.classList.add('gate');
    app.tab = 'worlds';
    UI._renderKey = null;
    lastPump = now();
  };

  app.setTab = function (tab) {
    if (app.gate) tab = 'worlds';
    // 极简模式：行情 / 交易 / 市场 / 详情全部合并进单页首页
    else if (app.world && MS.Data.modeOf(app.world).singlePage && (tab === 'market' || tab === 'trade' || tab === 'overview' || tab === 'detail')) {
      if (tab === 'market' && MS.Guide && MS.Guide.mark) MS.Guide.mark(app.world, 'market');
      tab = 'home';
    }
    app.tab = tab;
    if (!app.gate && app.world && MS.Guide && MS.Guide.mark) MS.Guide.mark(app.world, tab);
    document.body.classList.remove('nav-open');
    const view = document.getElementById('view');
    if (view) view.scrollTop = 0;
    UI.renderView();
  };

  app.setSpeed = function (s) {
    if (app.gate) return;
    s = Number(s) || 1;
    app.speed = s;
    if (app.clock) app.clock.setSpeed(s);
    if (app.world) app.world.settings.speed = s;
    UI.updateChrome(app);
  };

  app.togglePause = function () {
    if (app.gate) return;
    app.paused = !app.paused;
    if (app.clock) { if (app.paused) app.clock.pause(); else app.clock.resume(); }
    if (app.world) app.world.settings.paused = app.paused;
    UI.updateChrome(app);
    UI.toast(app.paused ? '已暂停模拟（按空格继续）' : '继续模拟', '');
  };

  /* ---------------- 存档 ---------------- */
  /* 同步写入 localStorage 镜像：供切后台 / 进程被杀前的最后兜底（Android onPause 也会调用） */
  app.flushSave = function () {
    if (!app.world) return false;
    try { return MS.Store.mirrorSync ? MS.Store.mirrorSync(app.world) : false; } catch (e) { return false; }
  };
  app.saveNow = async function (showToast) {
    if (!app.world) return;
    try {
      const r = await MS.Store.save(app.world);
      if (r.ok) { app.lastSaveAt = Date.now(); app.storageBackend = MS.Store.backendName(); }
      if (showToast) UI.toast(r.ok ? '已保存（' + app.storageBackend + '）' : '保存失败：' + (r.error || '未知错误'), r.ok ? 'ok' : 'err');
    } catch (e) {
      if (showToast) UI.toast('保存失败：' + (e.message || e), 'err');
    }
    UI.updateChrome(app);
  };
  app.refreshWorldList = async function () {
    try { UI.state.worldList = await MS.Store.list(); } catch (e) { UI.state.worldList = []; }
    return UI.state.worldList;
  };

  /* ---------------- 主线程步骤 ---------------- */
  function stepLocal(n) {
    if (!app.engine) return;
    for (let i = 0; i < n; i++) {
      app.engine.step();
      if (app.world && app.tradeEngine && MS.Trade.checkStops) MS.Trade.checkStops(app.world, app.tradeEngine);
    }
    UI.updateTopbar(app);
  }

  /* ---------------- Worker 批量推进（速度 ≥ 16x） ---------------- */
  function flushDrain() {
    const ws = app._drainWaiters.splice(0, app._drainWaiters.length);
    ws.forEach(function (fn) { try { fn(); } catch (e) { /* ignore */ } });
  }
  app.drain = function () {
    if (!app.workerBusy) return Promise.resolve();
    return new Promise(function (resolve) {
      let done = false;
      const fin = function () { if (done) return; done = true; resolve(); };
      app._drainWaiters.push(fin);
      setTimeout(fin, 3500);
    });
  };

  function applyWorkerWorld(payload) {
    const oldNotices = app._sentNotices || []; app._sentNotices = null;
    let w = null;
    try { w = MS.World.revive(payload); } catch (e) { console.warn('revive worker world failed', e); }
    if (!w) return false;
    if (oldNotices.length) w.meta.notices = oldNotices.concat(w.meta.notices || []);
    app.world = w;
    app.engine = new MS.MarketEngine(w);
    app.tradeEngine = new MS.Trade.TradingEngine(w);
    return true;
  }

  function sendBatch() {
    if (!app._worker || !app.workerReady || app.workerBusy) return;
    const w = app.world; if (!w) return;
    let steps = app._pendingSteps | 0; app._pendingSteps = 0;
    if (steps <= 0) return;
    steps = Math.min(steps, 64);
    let payload;
    app._sentNotices = (w.meta && w.meta.notices ? w.meta.notices.slice() : []);
    if (w.meta) w.meta.notices = [];
    try { payload = MS.World.serialize(w); }
    catch (e) { app.workerBusy = false; app._pendingSteps += steps; if (w.meta) w.meta.notices = app._sentNotices; app._sentNotices = null; return; }
    app.workerBusy = true;
    const id = ++app._wid;
    try { app._worker.postMessage({ id: id, type: 'batch', world: payload, steps: steps }); }
    catch (e) {
      app.workerBusy = false; app.workerReady = false;
      if (w.meta) w.meta.notices = app._sentNotices; app._sentNotices = null;
      stepLocal(steps); flushDrain();
      return;
    }
    app._batchTimer = setTimeout(function () {
      if (!app.workerBusy) return;
      // 超时：终止 Worker 并回退主线程，补算这批步数
      try { if (app._worker) app._worker.terminate(); } catch (e) {}
      app._worker = null; app.workerReady = false; app.workerBusy = false; app._batchTimer = null;
      if (w.meta && app._sentNotices) w.meta.notices = app._sentNotices.concat(w.meta.notices || []);
      app._sentNotices = null;
      UI.toast('后台 Worker 超时，已回退主线程计算', 'err');
      if (steps > 0 && app.world === w) stepLocal(steps);
      flushDrain();
      UI.updateChrome(app);
    }, 4000);
  }

  function onWorkerMessage(ev) {
    const msg = ev.data || {};
    const cb = app._wcb[msg.id];
    if (cb) { delete app._wcb[msg.id]; try { cb(msg); } catch (e) { console.error(e); } }
    if (msg.type === 'batch') {
      if (app._batchTimer) { clearTimeout(app._batchTimer); app._batchTimer = null; }
      app.workerBusy = false;
      if (msg.ok && msg.world) applyWorkerWorld(msg.world);
      else if (msg.ok === false) UI.toast('后台批量推进失败：' + (msg.error || '未知错误') + '，已回退主线程', 'err');
      flushDrain();
      if (app._saveWhenIdle) { app._saveWhenIdle = false; app.saveNow(false); }
      UI.updateTopbar(app);
      if (app._pendingSteps > 0 && app.workerReady && app.speed >= 16) sendBatch();
    }
  }

  function initWorker() {
    if (typeof Worker === 'undefined') { app.workerReady = false; return; }
    if (typeof location !== 'undefined' && (location.protocol === 'file:' || location.protocol === 'content:')) { app.workerReady = false; return; }
    try {
      const wk = new Worker('js/worker.js');
      wk.onmessage = onWorkerMessage;
      wk.onerror = function (e) {
        console.warn('Worker error，回退主线程', e);
        app.workerReady = false;
        try { wk.terminate(); } catch (e2) {}
        app._worker = null;
        if (app.workerBusy) {
          app.workerBusy = false;
          if (app._batchTimer) { clearTimeout(app._batchTimer); app._batchTimer = null; }
          flushDrain();
        }
        UI.updateChrome(app);
      };
      app._worker = wk; app.workerReady = true;
    } catch (e) {
      console.warn('Worker 初始化失败，回退主线程', e);
      app.workerReady = false;
    }
  }

  /* 返回 Promise<{ok, result|error}>；Worker 不可用/超时自动回退主线程同步计算 */
  app.workerCall = function (type, payload) {
    return new Promise(function (resolve) {
      const localRun = function () {
        try {
          if (type === 'backtest') resolve({ ok: true, result: MS.Predict.backtestMA(payload.closes, payload.fast, payload.slow, payload.feeRate, payload.capital) });
          else if (type === 'arena') resolve({ ok: true, result: MS.Predict.runArena(payload.closes, payload.opts || {}) });
          else if (type === 'mc') resolve({ ok: true, result: MS.Predict.monteCarlo(payload.closes, payload.steps, payload.sims) });
          else resolve({ ok: false, error: '未知任务类型：' + type });
        } catch (e) { resolve({ ok: false, error: e.message || String(e) }); }
      };
      if (!app.workerReady || !app._worker) { localRun(); return; }
      const id = ++app._wid;
      app._wcb[id] = function (msg) {
        if (msg.ok) resolve({ ok: true, result: msg.result });
        else resolve({ ok: false, error: msg.error || '后台计算失败' });
      };
      try { app._worker.postMessage(Object.assign({ id: id, type: type }, payload)); }
      catch (e) { delete app._wcb[id]; localRun(); return; }
      setTimeout(function () {
        if (app._wcb[id]) { delete app._wcb[id]; localRun(); }
      }, 6000);
    });
  };

  /* ---------------- 主循环（模拟时钟驱动；撮合在每次 step 内同步完成；渲染时钟独立） ---------------- */
  function pump() {
    const t = now();
    let dt = t - lastPump; lastPump = t;
    if (dt <= 0 || !app.world || !app.clock) return;
    const n = app.clock.advance(dt);
    if (n <= 0) return;
    if (app.workerReady && app.speed >= 16) {
      app._pendingSteps += n;
      if (!app.workerBusy && app._pendingSteps > 0) sendBatch();
      else UI.updateTopbar(app);
    } else {
      stepLocal(n);
    }
  }

  function consumeNotices() {
    const w = app.world; if (!w || !w.meta) return;
    const list = w.meta.notices;
    if (!list || !list.length) return;
    const items = list.splice(0, list.length);
    for (const nt of items) {
      if (nt.modalTitle) UI.modal({ title: nt.modalTitle, text: nt.modalText, portrait: '📖' });
      else if (nt.msg) UI.toast(nt.msg, nt.cls || '');
    }
  }

  function refreshLoop() {
    if (!app.world) return;
    if (MS.Guide && MS.Guide.tick) MS.Guide.tick(app.world);
    consumeNotices();
    UI.updateTopbar(app);
    if (typeof document !== 'undefined' && document.hidden) return;
    UI.refresh(false);
  }

  function autoSaveLoop() {
    if (!app.world) return;
    if (app.workerBusy) { app._saveWhenIdle = true; return; }
    app.saveNow(false);
  }

  /* ---------------- 事件绑定（委托） ---------------- */
  function bindEvents() {
    document.addEventListener('click', function (e) {
      const t = e.target;
      if (!t || !t.closest) return;
      // 移动端菜单
      if (t.closest('#btn-menu')) { document.body.classList.toggle('nav-open'); return; }
      if (t.closest('#nav-mask')) { document.body.classList.remove('nav-open'); return; }
      // 顶栏速度/暂停/保存（世界门期间不响应）
      const spBtn = t.closest('#speed-group [data-speed]');
      if (spBtn) { if (!app.gate) app.setSpeed(Number(spBtn.dataset.speed) || 1); return; }
      if (t.closest('#btn-pause')) { if (!app.gate) app.togglePause(); return; }
      if (t.closest('#btn-save')) { if (!app.gate) app.saveNow(true); return; }
      if (t.closest('#btn-guide')) { if (!app.gate && app.world && MS.Guide) MS.Guide.start(app.world, 0); return; }
      // data-act 动作
      const actEl = t.closest('[data-act]');
      if (actEl) {
        const act = actEl.dataset.act;
        if (act === 'nav') { app.setTab(actEl.dataset.nav || 'home'); return; }
        const fn = UI.actions[act];
        if (!fn) return;
        e.preventDefault();
        try {
          const r = fn(actEl.dataset, actEl, e);
          if (r && typeof r.catch === 'function') r.catch(function (err) { UI.toast('操作失败：' + (err && err.message ? err.message : err), 'err'); console.error(err); });
        } catch (err) { UI.toast('操作失败：' + (err && err.message ? err.message : err), 'err'); console.error(err); }
        return;
      }
      // 侧边栏导航
      const navEl = t.closest('[data-nav]');
      if (navEl && navEl.classList.contains('nav-item')) { app.setTab(navEl.dataset.nav); return; }
    });

    document.addEventListener('input', function (e) {
      const el = e.target && e.target.closest ? e.target.closest('[data-input]') : null;
      if (!el) return;
      const fn = UI.inputs[el.dataset.input];
      if (fn) { try { fn(el, el.dataset, e); } catch (err) { console.error(err); } }
    });

    document.addEventListener('change', function (e) {
      const el = e.target && e.target.closest ? e.target.closest('[data-change]') : null;
      if (!el) return;
      const fn = UI.changes && UI.changes[el.dataset.change];
      if (fn) { try { fn(el, el.dataset, e); } catch (err) { UI.toast('操作失败：' + (err && err.message ? err.message : err), 'err'); console.error(err); } }
    });

    document.addEventListener('keydown', function (e) {
      if (e.code !== 'Space' && e.key !== ' ') return;
      const tag = (e.target && e.target.tagName) || '';
      if (app.gate) return;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON' || (e.target && e.target.isContentEditable)) return;
      e.preventDefault();
      app.togglePause();
    });

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', function () {
        if (document.hidden && app.world) { lastPump = now(); app.flushSave(); if (!app.workerBusy) app.saveNow(false); }
        else { lastPump = now(); }
      });
      if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('pagehide', function () { if (app.world) { app.flushSave(); app.saveNow(false); } });
        window.addEventListener('beforeunload', function () { if (app.world) app.flushSave(); });
      }
    }
  }

  /* ---------------- AI 配置持久化 ---------------- */
  function loadAIConfig() {
    const cfg = MS.AI.ensureCfg();
    try {
      const raw = localStorage.getItem('marketsim:aiconfig');
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved && typeof saved === 'object') {
        if (typeof saved.enabled === 'boolean') cfg.enabled = saved.enabled;
        if (typeof saved.localTemplate === 'boolean') cfg.localTemplate = saved.localTemplate;
        if (saved.features && typeof saved.features === 'object') Object.assign(cfg.features, saved.features);
        ['baseUrl', 'apiKey', 'model', 'temperature', 'tokenBudget', 'tokensUsed'].forEach(function (k) { if (saved[k] !== undefined) cfg[k] = saved[k]; });
      }
    } catch (e) { /* ignore */ }
  }

  function registerSW() {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    if (typeof location === 'undefined' || (location.protocol !== 'http:' && location.protocol !== 'https:')) return;
    try { navigator.serviceWorker.register('sw.js').catch(function (e) { console.warn('Service Worker 注册失败', e); }); } catch (e) { /* ignore */ }
  }

  /* ---------------- 初始化 ---------------- */
  async function init() {
    if (app._initialized) return;
    app._initialized = true;
    UI.loadAppearance();
    loadAIConfig();
    bindEvents();
    app.clock = new MS.SimClock({ speed: 1, paused: false });

    try { await MS.Store.ensureIdb(); } catch (e) { /* ignore */ }
    app.storageBackend = MS.Store.backendName();
    await app.refreshWorldList();

    let loaded = null;
    const curId = MS.Store.getCurrent();
    if (curId) {
      const r = await MS.Store.load(curId);
      if (r.ok) loaded = r.world;
    }
    if (!loaded) {
      const list = (UI.state.worldList || []).slice().sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
      if (list.length) {
        const r = await MS.Store.load(list[0].id);
        if (r.ok) loaded = r.world;
      }
    }
    // 每次新开页面先进入「世界管理」门：强制选择已有世界或创建新世界，进入后才解锁其他页面。
    // 同一标签页内刷新（sessionStorage 已标记）则恢复上次世界与进度。
    let entered = false;
    try { entered = sessionStorage.getItem('marketsim:entered') === '1'; } catch (e) { /* ignore */ }
    if (entered && loaded) {
      app.gate = false;
      document.body.classList.remove('gate');
      adoptWorld(loaded);
      app.tab = 'home';
      if (MS.Guide && MS.Guide.maybeStart) setTimeout(function () { MS.Guide.maybeStart(loaded); }, 500);
    } else {
      app.gate = true;
      document.body.classList.add('gate');
      app.world = null; app.engine = null; app.tradeEngine = null;
      app.tab = 'worlds';
    }
    initWorker();
    UI._renderKey = null;
    UI.renderView();

    setInterval(pump, 100);
    setInterval(refreshLoop, 450);
    setInterval(autoSaveLoop, 10000);

    registerSW();
    if (app.workerReady === false && typeof location !== 'undefined' && location.protocol !== 'file:') {
      console.info('[久留美模拟器] Worker 不可用，将使用主线程批量推进');
    }
  }
  app._init = init;

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { init().catch(function (e) { console.error(e); }); });
    else init().catch(function (e) { console.error(e); });
  }
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : globalThis));
if (typeof module !== 'undefined' && module.exports) module.exports = (typeof window !== 'undefined' ? window : globalThis).MS;
