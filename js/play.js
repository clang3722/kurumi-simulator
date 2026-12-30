/* play.js — 玩法扩展：盘感挑战（每日猜涨跌）、打新申购（IPO 新股上市） */
(function (root) {
  'use strict';
  const MS = root.MS = root.MS || {};
  const U = MS.util;

  const IPO_LOT = 500;        // 每签 500 股
  const IPO_HIT_RATE = 0.35;  // 中签率（确定性模拟，不是真实概率）
  const IPO_A = ['星海', '云岚', '极光', '北辰', '青禾', '远山', '星河', '拾光', '澄明', '万象', '初晴', '霜叶', '望舒', '南风'];
  const IPO_B = ['生物', '科技', '能源', '智造', '消费', '数据', '材料', '医械', '物流', '芯片', '传媒', '环保', '食品', '机器人'];

  function dayOf(world) { return Math.floor(world.tick / MS.TICKS_PER_DAY) + 1; }

  /* 补齐玩法的持久化字段（兼容旧存档） */
  function ensure(world) {
    if (!world.play) world.play = {};
    const pl = world.play;
    if (pl.guess === undefined) pl.guess = null;
    if (!Array.isArray(pl.guessHistory)) pl.guessHistory = [];
    if (typeof pl.guessStreak !== 'number') pl.guessStreak = 0;
    if (typeof pl.guessBest !== 'number') pl.guessBest = 0;
    if (typeof pl.guessTotal !== 'number') pl.guessTotal = 0;
    if (typeof pl.guessRight !== 'number') pl.guessRight = 0;
    if (pl.ipo === undefined) pl.ipo = null;
    if (typeof pl.ipoSeq !== 'number') pl.ipoSeq = 0;
    if (typeof pl.ipoLastDay !== 'number') pl.ipoLastDay = -99;
    if (typeof pl.ipoHit !== 'number') pl.ipoHit = 0;
    if (typeof pl.ipoAppliedTotal !== 'number') pl.ipoAppliedTotal = 0;
    if (!Array.isArray(pl.ipoHistory)) pl.ipoHistory = [];
    return pl;
  }

  function initWorld(world) {
    if (!world) return;
    const pl = ensure(world);
    // 新世界（或旧存档第一次进入）先给一只正在招股的新股，玩家立刻就能玩打新
    if (!pl.ipo && !pl.ipoSeq) makeIPO(world);
  }

  /* ================= 盘感挑战 ================= */
  /* 每个模拟日可猜一次：次日跨日时按收盘价相对猜价的方向结算 */
  function guess(world, symbol, dir) {
    if (!world || !world.player) return { ok: false, error: '世界未就绪' };
    const pl = ensure(world);
    const day = dayOf(world);
    if (pl.guess && pl.guess.day === day) return { ok: false, error: '今天已经猜过了，等下一交易日开盘结算' };
    const stock = MS.World.getStock(world, symbol);
    if (!stock) return { ok: false, error: '请选择要猜的股票' };
    const dirN = dir === 'down' ? 'down' : 'up';
    pl.guess = { day: day, symbol: stock.symbol, name: stock.name, dir: dirN, refPrice: stock.price, tick: world.tick };
    return { ok: true, guess: pl.guess };
  }

  function settleGuess(world, day, pl) {
    const g = pl.guess;
    if (!g) return;
    if (g.day >= day) return;
    const stock = MS.World.getStock(world, g.symbol);
    pl.guess = null;
    if (!stock) return;
    const ret = g.refPrice > 0 ? (stock.price - g.refPrice) / g.refPrice : 0;
    const hit = (g.dir === 'up' && ret > 0.00005) || (g.dir === 'down' && ret < -0.00005);
    const xp = hit ? Math.min(60, 12 + pl.guessStreak * 6) : 2;
    if (hit) {
      pl.guessRight++;
      pl.guessStreak++;
      if (pl.guessStreak > pl.guessBest) pl.guessBest = pl.guessStreak;
    } else {
      pl.guessStreak = 0;
    }
    pl.guessTotal++;
    pl.guessHistory.unshift({
      day: g.day, symbol: g.symbol, name: g.name, dir: g.dir,
      refPrice: g.refPrice, endPrice: stock.price, ret: ret, hit: hit, xp: xp,
      streak: hit ? pl.guessStreak : 0,
    });
    if (pl.guessHistory.length > 30) pl.guessHistory.length = 30;
    if (MS.Game) {
      if (xp > 0) MS.Game.addXP(world, xp);
      MS.Game.notify(world, '盘感挑战：猜' + (g.dir === 'up' ? '涨' : '跌') + '「' + g.name + '」' +
        (hit ? '命中！' : '没中') + '（实际 ' + U.fmtPct(ret) + '，+' + xp + ' XP' + (hit ? '，连击 ' + pl.guessStreak : '') + '）', hit ? 'reward' : '');
    }
  }

  /* ================= 打新申购（IPO） ================= */
  function ipoCost(ipo) { return U.round2(ipo.issuePrice * ipo.lot); }

  function makeIPO(world) {
    const pl = ensure(world);
    const seq = pl.ipoSeq + 1;
    const day = dayOf(world);
    const rng = new MS.RNG((U.h32(world.seed, seq * 131 + 17, 7771) >>> 0) || 1);
    const markets = ['CN', 'HK', 'US'];
    const market = world.market === 'MULTI' ? markets[Math.floor(rng.next() * 3) % 3] : world.market;
    const sectorNames = (world.sectors || []).map(function (x) { return x.name; });
    if (!sectorNames.length) sectorNames.push('其他');
    const sector = sectorNames[Math.floor(rng.next() * sectorNames.length) % sectorNames.length];
    let name = IPO_A[Math.floor(rng.next() * IPO_A.length) % IPO_A.length] + IPO_B[Math.floor(rng.next() * IPO_B.length) % IPO_B.length];
    let sym = 'IPO' + ('000' + seq).slice(-3);
    let guard = 0;
    while (MS.World.getStock(world, sym) && guard++ < 50) sym += 'A';
    const issuePrice = U.round2(8 + rng.next() * 46);
    const vol = 0.24 + rng.next() * 0.34;
    const beta = 0.75 + rng.next() * 0.65;
    const shares = Math.round(2e6 + rng.next() * 3.5e6);
    // 首日开盘表现：约 18% 破发，其余上涨（种子确定性）
    const r = rng.next();
    const firstDayRet = r < 0.18 ? -(0.05 + rng.next() * 0.22) : (0.08 + rng.next() * 0.62);
    const openPrice = Math.max(0.5, U.roundTo(issuePrice * (1 + firstDayRet), 0.01));
    pl.ipo = {
      seq: seq, symbol: sym, name: name, sector: sector, market: market,
      issuePrice: issuePrice, shares: shares, vol: vol, beta: beta,
      liquidity: Math.max(1e6, Math.round(shares * issuePrice * 0.55)),
      lot: IPO_LOT, hitRate: IPO_HIT_RATE,
      openPrice: openPrice, dayOpened: day, status: 'open',
      applied: false, lots: 0, paid: 0, createdAt: world.tick,
    };
    pl.ipoSeq = seq;
    if (MS.Game) {
      MS.Game.notify(world, '新股招股：' + name + '（' + sym + '）发行价 ' + issuePrice.toFixed(2) + '，每签 ' + IPO_LOT + ' 股，下一交易日开盘公布中签并上市。', 'reward');
    }
    return pl.ipo;
  }

  function applyIPO(world) {
    const pl = ensure(world);
    const ipo = pl.ipo;
    if (!ipo || ipo.status !== 'open') return { ok: false, error: '当前没有可申购的新股' };
    if (ipo.applied) return { ok: false, error: '已提交申购，等下一交易日开盘公布结果' };
    const cost = ipoCost(ipo);
    const p = world.player;
    if (p.cash < cost - 1e-6) return { ok: false, error: '可用资金不足（需冻结 ' + U.fmtMoney(cost, world.currency) + '）' };
    p.cash -= cost;
    p.ipoFrozen = (p.ipoFrozen || 0) + cost;
    ipo.applied = true; ipo.lots = 1; ipo.paid = cost;
    pl.ipoAppliedTotal = (pl.ipoAppliedTotal || 0) + 1;
    return { ok: true, cost: cost, ipo: ipo };
  }

  function buildIPOStock(world, ipo) {
    const rng = new MS.RNG((U.h32(world.seed, ipo.seq * 97 + 5, 8811) >>> 0) || 1);
    const n = 24, bars = [];
    let px = ipo.issuePrice;
    const interval = world.barInterval || 10;
    for (let i = 0; i < n; i++) {
      const last = i === n - 1;
      const c = last ? ipo.openPrice : Math.max(0.01, U.roundTo(px * (1 + (rng.next() - 0.5) * 0.02), 0.01));
      const hi = Math.max(px, c) * (1 + rng.next() * 0.012);
      const lo = Math.min(px, c) * (1 - rng.next() * 0.012);
      bars.push({
        t: i * interval, o: px,
        h: U.roundTo(hi, 0.01), l: Math.max(0.01, U.roundTo(lo, 0.01)), c: c,
        v: Math.round(ipo.shares / 80 * (0.6 + rng.next() * 0.9)),
      });
      px = c;
    }
    const stock = {
      symbol: ipo.symbol, name: ipo.name, sector: ipo.sector, market: ipo.market,
      price: ipo.openPrice, prevClose: ipo.issuePrice, initialPrice: ipo.issuePrice,
      dayRef: ipo.openPrice, fairValue: ipo.openPrice * (1 + (rng.next() - 0.5) * 0.06),
      vol: ipo.vol, beta: ipo.beta, liquidity: ipo.liquidity, shares: ipo.shares,
      momentum: 0, reversion: 0.012, momentumWeight: 0.045, sectorWeight: 0.22,
      history: bars, haltedUntil: 0, limitUp: null, limitDown: null,
      realSnapshot: false, isIPO: true, issuePrice: ipo.issuePrice,
    };
    stock.maShort = ipo.openPrice; stock.maLong = ipo.issuePrice;
    MS.World.recalcMA(stock);
    MS.World.computeLimits(world, stock);
    return stock;
  }

  function settleIPO(world, day, pl) {
    const ipo = pl.ipo;
    if (ipo && ipo.status === 'open' && ipo.dayOpened < day) {
      const p = world.player;
      const applied = !!ipo.applied;
      const hit = applied && U.h32(world.seed, ipo.seq * 31 + day * 7, 4242) < ipo.hitRate;
      let resultMsg = '';
      if (applied) {
        const cost = ipo.paid || ipoCost(ipo);
        p.ipoFrozen = Math.max(0, (p.ipoFrozen || 0) - cost);
        if (hit) {
          const pos = p.positions[ipo.symbol] || (p.positions[ipo.symbol] = { qty: 0, avgCost: 0, todayQty: 0, frozenQty: 0 });
          pos.qty += ipo.lot;
          pos.avgCost = ipo.issuePrice;
          pos.todayQty = 0;
          pl.ipoHit = (pl.ipoHit || 0) + 1;
          resultMsg = '中签 1 签（' + ipo.lot + ' 股）！';
        } else {
          p.cash += cost;
          resultMsg = '未中签，冻结资金 ' + U.fmtMoney(cost, world.currency) + ' 已退回。';
        }
      }
      const stock = buildIPOStock(world, ipo);
      world.stocks.push(stock);
      const firstChg = ipo.issuePrice > 0 ? ipo.openPrice / ipo.issuePrice - 1 : 0;
      pl.ipoHistory.unshift({
        seq: ipo.seq, symbol: ipo.symbol, name: ipo.name, sector: ipo.sector, market: ipo.market,
        issuePrice: ipo.issuePrice, openPrice: ipo.openPrice, firstChg: firstChg,
        applied: applied, hit: hit, day: day,
      });
      if (pl.ipoHistory.length > 12) pl.ipoHistory.length = 12;
      pl.ipo = null;
      pl.ipoLastDay = day;
      if (MS.Game) {
        MS.Game.notify(world, '新股上市：' + ipo.name + '（' + ipo.symbol + '）开盘 ' + ipo.openPrice.toFixed(2) +
          '（较发行价 ' + U.fmtPct(firstChg) + '）' + (resultMsg ? ' · 打新结果：' + resultMsg : ''), 'reward');
      }
    }
    // 新股上市后隔 2 个交易日再开下一只招股
    if (!pl.ipo && day - pl.ipoLastDay >= 2) makeIPO(world);
  }

  /* 每个新交易日由引擎调用 */
  function onNewDay(world, day) {
    if (!world) return;
    if (day === undefined) day = dayOf(world);
    const pl = ensure(world);
    settleGuess(world, day, pl);
    settleIPO(world, day, pl);
  }

  MS.Play = {
    IPO_LOT, IPO_HIT_RATE,
    ensure, initWorld, onNewDay, guess, applyIPO, ipoCost, makeIPO, buildIPOStock,
    settleGuess, settleIPO, state: function (w) { return ensure(w); },
  };
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : globalThis));
if (typeof module !== 'undefined' && module.exports) module.exports = (typeof window !== 'undefined' ? window : globalThis).MS;
