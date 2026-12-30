/* world.js — 独立世界：创建、历史预生成、序列化/恢复、复制/分支/导入导出 */
(function (root) {
  'use strict';
  const MS = root.MS = root.MS || {};
  const U = MS.util;
  const TICKS_PER_YEAR = 252 * 240;
  const BAR_INTERVAL = 10;
  const PRE_BARS = 60;

  function getStock(world, symbol) {
    if (!world) return null;
    for (let i = 0; i < world.stocks.length; i++) if (world.stocks[i].symbol === symbol) return world.stocks[i];
    return null;
  }

  function computeLimits(world, stock) {
    const mode = MS.Data.modeOf(world);
    const rules = MS.Data.rulesFor(world, stock);
    const pct = rules.market.limitPct;
    if (!mode.domainRules || pct === null || pct === undefined) {
      stock.limitUp = null; stock.limitDown = null; return;
    }
    const unit = rules.market.priceUnit || 0.01;
    const ref = stock.dayRef || stock.initialPrice || stock.price;
    stock.limitUp = U.roundTo(ref * (1 + pct), unit);
    stock.limitDown = U.roundTo(ref * (1 - pct), unit);
  }

  function buildStock(def, market, rng, inherited) {
    const s = {
      symbol: def.symbol, name: def.name, sector: def.sector || '其他',
      market: def.market || market, price: 0, prevClose: 0, initialPrice: 0, dayRef: 0,
      fairValue: 0, vol: def.vol || 0.3, beta: def.beta || 1, liquidity: def.liquidity || 1e7,
      shares: Math.max(1e6, Math.round((def.liquidity || 1e7) / Math.max(def.price || 10, 0.01) * 100)),
      momentum: 0, reversion: 0.008 + rng.next() * 0.012,
      momentumWeight: 0.04 + rng.next() * 0.04, sectorWeight: 0.2 + rng.next() * 0.15,
      history: [], haltedUntil: 0, limitUp: null, limitDown: null,
      realSnapshot: !!def.real, maShort: 0, maLong: 0,
    };
    const base = Math.max(0.1, Number(def.price) || 10);
    // 导入的历史 K 线：优先直接使用（至少 5 根），否则用种子预生成 60 根历史
    if (Array.isArray(def.history) && def.history.length >= 5) {
      const bars = def.history.map(function (b, i) {
        return { t: i * BAR_INTERVAL, o: Math.max(0.01, b.o), h: Math.max(0.01, b.h), l: Math.max(0.01, b.l), c: Math.max(0.01, b.c), v: Math.max(0, b.v || 0) };
      });
      const lastC = bars[bars.length - 1].c;
      s.history = bars;
      s.price = lastC;
      s.prevClose = bars[bars.length - 2].c;
      s.initialPrice = bars[0].o || lastC;
      s.dayRef = s.prevClose;
      s.fairValue = lastC * (1 + (rng.next() - 0.5) * 0.04);
      s.momentum = 0; s.maShort = lastC; s.maLong = bars[0].c;
      recalcMA(s);
      return s;
    }
    let p = base * (0.96 + rng.next() * 0.08);
    let fv = p * (1 + (rng.next() - 0.5) * 0.1);
    let momentum = 0;
    let marketFactor = 0, secFactor = 0;
    const bars = [];
    let bar = null;
    const sigmaTick = s.vol * Math.sqrt(1 / TICKS_PER_YEAR) * 2.4;
    const dailyShares = s.shares;
    for (let i = 0; i < PRE_BARS * BAR_INTERVAL; i++) {
      marketFactor = marketFactor * 0.97 + rng.normal() * 0.0006;
      secFactor = secFactor * 0.98 + rng.normal() * 0.0004;
      const drift = s.reversion * Math.log(Math.max(0.01, fv) / p) + s.momentumWeight * momentum +
        s.beta * marketFactor + s.sectorWeight * secFactor;
      const ret = U.clamp(drift + sigmaTick * rng.normal(), -0.05, 0.05);
      let np = Math.max(0.01, p * Math.exp(ret));
      momentum = momentum * 0.9 + ret * 0.5;
      fv *= Math.exp(rng.normal() * 0.0005);
      if (i % BAR_INTERVAL === 0) {
        bar = { t: (bars.length) * BAR_INTERVAL, o: p, h: Math.max(p, np), l: Math.min(p, np), c: np, v: Math.round(dailyShares / 24 * (0.5 + rng.next() * 1.2)) };
        bars.push(bar);
      } else {
        bar.h = Math.max(bar.h, np); bar.l = Math.min(bar.l, np); bar.c = np;
        bar.v += Math.round(dailyShares / 24 * (0.5 + rng.next() * 1.2) / BAR_INTERVAL);
      }
      p = np;
    }
    s.history = bars;
    s.price = bars[bars.length - 1].c;
    s.prevClose = bars[bars.length - 2].c;
    s.initialPrice = bars[0].o;
    // 涨跌停基准应为上一交易日收盘价（预生成历史的最后两根 K 线），否则会出现“跌停价高于现价”
    s.dayRef = s.prevClose || s.price;
    s.fairValue = s.price * (1 + (rng.next() - 0.5) * 0.06);
    s.maShort = s.price; s.maLong = s.price;
    return s;
  }

  /* config: {id?, name, market, mode, seed, initialCapital, agentCount, sectors?, symbols?, snapshot?, dataSource?} */
  function createWorld(config) {
    const market = MS.MARKETS[config.market] ? config.market : 'CN';
    const mode = MS.MODES[config.mode] ? config.mode : 'standard';
    const seed = (Number(config.seed) >>> 0) || 1;
    const rng = new MS.RNG(seed);
    let defs = MS.Data.universe(market).map(function (s) { return Object.assign({}, s); });
    if (config.snapshot && config.snapshot.length) {
      // 用同步/导入的真实快照覆盖内置数据
      const snapMap = {};
      config.snapshot.forEach(function (x) { snapMap[x.symbol] = x; });
      defs = config.snapshot.map(function (x) {
        const tpl = MS.Data.STOCKS.find(function (t) { return t.symbol === x.symbol; });
        return Object.assign({}, tpl || {}, x, { market: market === 'MULTI' ? (x.market || (tpl ? tpl.market : 'CN')) : market });
      });
    }
    if (config.symbols && config.symbols.length) {
      const set = config.symbols;
      defs = defs.filter(function (d) { return set.indexOf(d.symbol) >= 0; });
    }
    if (config.sectors && config.sectors.length) {
      const secs = config.sectors;
      defs = defs.filter(function (d) { return secs.indexOf(d.sector) >= 0; });
    }
    if (!defs.length) defs = MS.Data.universe(market).slice(0, 10).map(function (s) { return Object.assign({}, s); });

    const stocks = defs.map(function (d) { return buildStock(d, market, rng); });
    const sectorNames = [];
    stocks.forEach(function (s) { if (sectorNames.indexOf(s.sector) < 0) sectorNames.push(s.sector); });
    const sectors = sectorNames.map(function (n) { return { name: n, factor: 0, flow: 0 }; });

    const agentCount = U.clamp(Number(config.agentCount) || 120, 5, 2000);
    const agents = MS.Agents.createAgents(rng, stocks, agentCount);
    // 注入初始 maShort/maLong 供专业交易者
    stocks.forEach(function (s) { recalcMA(s); });

    let initialCap = 0;
    stocks.forEach(function (s) { initialCap += s.initialPrice * s.shares; });
    if (!isFinite(initialCap) || initialCap <= 0) initialCap = 1;

    const indexHistory = [];
    for (let i = 0; i < PRE_BARS; i++) {
      let sum = 0;
      stocks.forEach(function (s) {
        const w = (s.shares * s.initialPrice) / initialCap;
        const bar = s.history[Math.min(i, s.history.length - 1)];
        sum += (bar.c / Math.max(0.0001, s.initialPrice)) * w;
      });
      indexHistory.push({ t: i * BAR_INTERVAL, v: 1000 * sum });
    }

    const cap = Number(config.initialCapital) || 100000;
    const w = {
      version: 2,
      id: config.id || U.uid('w'),
      name: config.name || (MS.MARKETS[market].name + ' · ' + MS.MODES[mode].name),
      seed: seed, market: market, mode: mode,
      currency: MS.MARKETS[market].currency,
      createdAt: config.createdAt || Date.now(),
      tick: 0, tradeTick: PRE_BARS * BAR_INTERVAL, barInterval: BAR_INTERVAL,
      rngState: rng.getState(), _evSeq: 0,
      initialCap: initialCap,
      marketFactor: 0, marketSentiment: 0, sentimentHistory: [{ t: 0, v: 0 }],
      stocks: stocks, sectors: sectors, agents: agents,
      events: [], news: [], currentBars: {},
      index: { value: indexHistory[indexHistory.length - 1].v, history: indexHistory },
      player: {
        cash: cap, initialCapital: cap, positions: {}, frozenCash: 0,
        trades: [], pendingOrders: [], stops: [], realizedPnl: 0, fees: 0, t1Bought: {}, ipoFrozen: 0,
      },
      playerFlow: {},
      flowHistory: [{ t: 0, v: 0 }],
      predLog: [],
      settings: { speed: 1, paused: false, upRed: MS.MARKETS[market].upRed, autoWeights: true, modelWeights: null },
      stats: {
        trades: 0, views: {}, realized: 0, maxHold: 0, assetsPeak: cap, riskChecks: 0,
        dayTrades: 0, events: 0, profitToday: 0, dayViews: 0, weekTrades: 0, lab: 0, day: 1,
      },
      meta: { xp: 0, tasks: { main: [], daily: [], dailyDay: 1, weekly: [], weeklyDay: 1, hidden: [], history: [] },
        ach: {}, collection: {}, story: { seen: {} }, holdStart: 0, riskStyle: null, notices: [] },
      dataSource: config.dataSource || (config.snapshot && config.snapshotMeta
        ? { type: config.snapshotMeta.type || 'snapshot', label: config.snapshotMeta.label || '自定义快照', syncedAt: Date.now() }
        : (config.snapshot ? { type: 'snapshot', label: '自定义快照', syncedAt: Date.now() } : { type: 'builtin', label: '内置离线快照', syncedAt: null })),
      snapshotOrigin: config.snapshot ? (config.snapshotMeta || { type: 'imported', label: '导入快照' }) : null,
      play: {},
    };
    w.stocks.forEach(function (s) { computeLimits(w, s); });
    if (MS.Game && MS.Game.initWorld) MS.Game.initWorld(w);
    if (MS.Play && MS.Play.initWorld) MS.Play.initWorld(w);
    if (MS.Guide && MS.Guide.ensure) MS.Guide.ensure(w);
    return w;
  }

  function recalcMA(stock) {
    const h = stock.history;
    if (!h || !h.length) { stock.maShort = stock.price; stock.maLong = stock.price; return; }
    const n = h.length;
    const s5 = n >= 5 ? h.slice(n - 5).reduce(function (a, b) { return a + b.c; }, 0) / 5 : h[n - 1].c;
    const s20 = n >= 20 ? h.slice(n - 20).reduce(function (a, b) { return a + b.c; }, 0) / 20 : h[0].c;
    stock.maShort = s5; stock.maLong = s20;
  }

  /* -------- 序列化 / 恢复 -------- */
  function serialize(w) {
    const copy = Object.assign({}, w, {
      stocks: w.stocks.map(function (s) {
        return Object.assign({}, s, { history: s.history.slice(-220) });
      }),
      news: w.news.slice(0, 80),
      events: w.events.slice(0, 20),
      players: undefined,
    });
    copy.index = { value: w.index.value, history: w.index.history.slice(-400) };
    copy.sentimentHistory = w.sentimentHistory.slice(-240);
    copy.flowHistory = w.flowHistory.slice(-240);
    copy.agents = w.agents.map(function (a) {
      return Object.assign({}, a, { watchlist: a.watchlist.slice(0, 24) });
    });
    copy.player = Object.assign({}, w.player, {
      trades: w.player.trades.slice(0, 120),
      pendingOrders: w.player.pendingOrders.slice(0, 60),
      stops: (w.player.stops || []).slice(0, 20),
    });
    copy.predLog = (w.predLog || []).slice(-80);
    copy.meta = Object.assign({}, w.meta, { notices: [] });
    return copy;
  }

  /* 对加载的存档补齐缺失字段，保证旧版本可继续运行 */
  function revive(data) {
    if (!data || typeof data !== 'object') return null;
    if (!data.stocks || !data.stocks.length || !data.seed) return null;
    data.version = 2;
    data.stocks = data.stocks || [];
    data.agents = data.agents || [];
    data.sectors = data.sectors || [];
    data.index = data.index || { value: 1000, history: [], base: 1000 };
    data.index.history = data.index.history || [];
    data.tick = data.tick || 0;
    data.tradeTick = data.tradeTick || 0;
    data.barInterval = data.barInterval || BAR_INTERVAL;
    data._evSeq = data._evSeq || 0;
    data.marketFactor = data.marketFactor || 0;
    data.marketSentiment = data.marketSentiment || 0;
    data.sentimentHistory = data.sentimentHistory || [{ t: data.tick, v: 0 }];
    data.flowHistory = data.flowHistory || [{ t: data.tick, v: 0 }];
    data.events = data.events || []; data.news = data.news || [];
    data.currentBars = data.currentBars || {};
    data.playerFlow = data.playerFlow || {};
    data.predLog = data.predLog || [];
    data.player = Object.assign({ cash: 0, initialCapital: 1, positions: {}, frozenCash: 0, trades: [], pendingOrders: [], stops: [], realizedPnl: 0, fees: 0, t1Bought: {}, ipoFrozen: 0 }, data.player || {});
    if (!Array.isArray(data.player.stops)) data.player.stops = [];
    data.player.ipoFrozen = data.player.ipoFrozen || 0;
    data.play = data.play || {};
    data.settings = Object.assign({ speed: 1, paused: false, upRed: true, autoWeights: true, modelWeights: null }, data.settings || {});
    data.stats = Object.assign({ trades: 0, views: {}, realized: 0, maxHold: 0, assetsPeak: data.player.initialCapital || 1, riskChecks: 0, dayTrades: 0, events: 0, profitToday: 0, dayViews: 0, weekTrades: 0, lab: 0, day: 1 }, data.stats || {});
    data.meta = Object.assign({ xp: 0, tasks: { main: [], daily: [], dailyDay: 1, weekly: [], weeklyDay: 1, hidden: [], history: [] }, ach: {}, collection: {}, story: { seen: {} }, holdStart: 0, riskStyle: null, notices: [] }, data.meta || {});
    if (MS.Game && MS.Game.initWorld) MS.Game.initWorld(data);
    if (MS.Play && MS.Play.initWorld) MS.Play.initWorld(data);
    if (MS.Guide && MS.Guide.ensure) MS.Guide.ensure(data);
    data.stocks.forEach(function (s) {
      s.history = s.history || [];
      s.momentum = s.momentum || 0;
      s.haltedUntil = s.haltedUntil || 0;
      s.dayRef = s.dayRef || s.initialPrice || s.price;
      s.maShort = s.maShort || s.price; s.maLong = s.maLong || s.price;
      if (s.limitUp === undefined) computeLimits(data, s);
    });
    data.agents.forEach(function (a) { a.watchlist = a.watchlist || []; a.holdings = a.holdings || {}; });
    return data;
  }

  /* 分支：从当前状态复制出独立世界，之后行情路径分叉 */
  function branchWorld(w, name) {
    const copy = U.deepClone(serialize(w));
    copy.id = U.uid('w');
    copy.name = name || (w.name + ' · 分支');
    copy.createdAt = Date.now();
    copy.seed = ((w.seed * 1664525 + 1013904223) >>> 0) || 1;
    copy.rngState = ((w.rngState ^ 0x9E3779B9) >>> 0) || 1;
    copy.dataSource = Object.assign({}, w.dataSource, { branchedFrom: w.id });
    return copy;
  }

  /* 导出为可分享的文本（base64 JSON） */
  function exportWorld(w) {
    const json = JSON.stringify(Object.assign({}, serialize(w), { exportedAt: Date.now() }));
    if (typeof btoa === 'function') return btoa(unescape(encodeURIComponent(json)));
    return Buffer.from(json, 'utf8').toString('base64');
  }
  function importWorld(text) {
    if (!text || typeof text !== 'string') return { ok: false, error: '空存档' };
    try {
      let json = text.trim();
      if (json[0] !== '{') {
        if (typeof atob === 'function') json = decodeURIComponent(escape(atob(json)));
        else json = Buffer.from(json, 'base64').toString('utf8');
      }
      const data = JSON.parse(json);
      if (data && data.world && !data.stocks) data.stocks = data.world.stocks; // 兼容 Kurumi 旧格式
      const revived = revive(data);
      if (!revived) return { ok: false, error: '存档格式不正确' };
      return { ok: true, world: revived };
    } catch (e) { return { ok: false, error: '导入失败：' + e.message }; }
  }

  function holdingsValue(w) {
    let v = 0;
    for (const sym in w.player.positions) {
      const p = w.player.positions[sym];
      const s = getStock(w, sym);
      if (s && p.qty > 0) v += p.qty * s.price;
    }
    return v;
  }
  function totalValue(w) {
    return w.player.cash + (w.player.frozenCash || 0) + (w.player.ipoFrozen || 0) + holdingsValue(w);
  }

  MS.World = {
    TICKS_PER_YEAR, BAR_INTERVAL, PRE_BARS, getStock, computeLimits, recalcMA,
    createWorld, serialize, revive, branchWorld, exportWorld, importWorld, holdingsValue, totalValue,
  };
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : globalThis));
if (typeof module !== 'undefined' && module.exports) module.exports = (typeof window !== 'undefined' ? window : globalThis).MS;
