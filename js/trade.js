/* trade.js — 玩家交易引擎：市价/限价、冻结资金、部分成交、滑点、手续费、T+1、涨跌停、撤单 */
(function (root) {
  'use strict';
  const MS = root.MS = root.MS || {};
  const U = MS.util;

  function calcFee(world, stock, side, value) {
    value = Math.max(0, value);
    if (!value) return 0;
    if (MS.Data.modeOf(world).feeSimplified) return Math.round(Math.max(0.01, value * 0.0003) * 100) / 100;
    const r = MS.Data.rulesFor(world, stock);
    const f = r.fee, mk = r.key;
    let fee = 0;
    if (mk === 'CN') {
      fee = Math.max(value * f.commission, f.minCommission || 0) + value * (f.transfer || 0);
      if (side === 'sell') fee += value * (f.stampSell || 0);
    } else if (mk === 'HK') {
      fee = Math.max(value * f.commission, f.minCommission || 0) + value * ((f.stampBoth || 0) + (f.levy || 0));
    } else {
      fee = Math.max(value * f.commission, f.minCommission || 0) + (side === 'sell' ? value * (f.secFeeSell || 0) : 0);
    }
    return Math.round(fee * 100) / 100;
  }

  function normQty(world, stock, side, qty) {
    qty = Number(qty);
    if (!isFinite(qty) || qty <= 0) return 0;
    const mode = MS.Data.modeOf(world);
    const lot = mode.domainRules && side === 'buy' ? MS.OrderBook.lotOf(world, stock) : 1;
    if (lot > 1) qty = Math.floor(qty / lot) * lot;
    else qty = Math.floor(qty);
    return qty;
  }

  function getPos(world, symbol) {
    return world.player.positions[symbol] || null;
  }
  function sellableQty(world, stock) {
    const pos = getPos(world, stock.symbol);
    if (!pos) return 0;
    let q = pos.qty;
    if (MS.Data.isRealistic(world) && MS.Data.rulesFor(world, stock).market.t1) q -= (pos.todayQty || 0);
    q -= (pos.frozenQty || 0);
    return Math.max(0, Math.floor(q + 1e-6));
  }

  function stockState(world, stock) {
    const halted = (stock.haltedUntil || 0) > world.tick;
    const trading = MS.Clock.isTradingTick(world.tick, world);
    const limitUp = MS.Data.isRealistic(world) ? stock.limitUp : null;
    const limitDown = MS.Data.isRealistic(world) ? stock.limitDown : null;
    return { halted: halted, trading: trading, limitUp: limitUp, limitDown: limitDown };
  }

  /* 核心结算：fromFrozen=true 时资金/冻结数量已由调用方处理一部分 */
  function settle(world, stock, side, qty, price, fee, fromFrozen) {
    const p = world.player, sym = stock.symbol;
    const value = price * qty;
    const realistic = MS.Data.isRealistic(world);
    const t1 = realistic && MS.Data.rulesFor(world, stock).market.t1;
    if (side === 'buy') {
      if (!fromFrozen) {
        const cost = value + fee;
        if (p.cash < cost - 1e-6) return false;
        p.cash -= cost;
      }
      const pos = p.positions[sym] || (p.positions[sym] = { qty: 0, avgCost: 0, todayQty: 0, frozenQty: 0 });
      const newQty = pos.qty + qty;
      pos.avgCost = (pos.avgCost * pos.qty + value + fee) / newQty;
      pos.qty = newQty;
      if (t1) pos.todayQty = (pos.todayQty || 0) + qty;
      p.trades.unshift({ tick: world.tick, clock: MS.Clock.fmtClock(world.tick, world), symbol: sym, side: side, qty: qty, price: price, fee: fee, value: value });
    } else {
      const pos = p.positions[sym];
      if (!pos || pos.qty < qty - 1e-6) return false;
      const pnl = (value - fee) - pos.avgCost * qty;
      pos.qty -= qty;
      if (fromFrozen) pos.frozenQty = Math.max(0, (pos.frozenQty || 0) - qty);
      if (pos.qty < 1e-6) delete p.positions[sym];
      p.cash += value - fee;
      p.realizedPnl += pnl;
      world.stats.realized += pnl;
      world.stats.profitToday += pnl;
      p.trades.unshift({ tick: world.tick, clock: MS.Clock.fmtClock(world.tick, world), symbol: sym, side: side, qty: qty, price: price, fee: fee, value: value, pnl: pnl });
    }
    if (p.trades.length > 200) p.trades.length = 200;
    p.fees += fee;
    world.stats.trades++; world.stats.dayTrades++; world.stats.weekTrades++;
    // 玩家交易对下一 tick 的供需冲击
    world.playerFlow[sym] = (world.playerFlow[sym] || 0) + (side === 'buy' ? value : -value);
    stock.momentum += (side === 'buy' ? 1 : -1) * Math.min(0.02, value / Math.max(1, stock.liquidity) * 0.6) * 2;
    if (MS.Game) MS.Game.onTrade(world);
    return true;
  }

  function movePrice(world, stock, avgPrice) {
    const unit = MS.OrderBook.priceUnit(world, stock);
    let px = U.roundTo(avgPrice, unit);
    if (MS.Data.isRealistic(world)) {
      if (stock.limitUp && px > stock.limitUp) px = stock.limitUp;
      if (stock.limitDown && px < stock.limitDown) px = stock.limitDown;
    }
    stock.price = Math.max(unit, px);
  }

  class TradingEngine {
    constructor(world) { this.world = world; }
    getStock(symbol) { return MS.World.getStock(this.world, symbol); }
    totalEquity() { return MS.World.totalValue(this.world); }
    calcFee(stock, side, value) { return calcFee(this.world, stock, side, value); }
    sellable(stock) { return sellableQty(this.world, stock); }
    stockState(stock) { return stockState(this.world, stock); }

    placeOrder(params) {
      const w = this.world, stock = this.getStock(params.symbol);
      if (!stock) return { ok: false, error: '未知标的' };
      const side = params.side === 'sell' ? 'sell' : 'buy';
      const type = params.type || 'market';
      const mode = MS.Data.modeOf(w);
      const st = stockState(w, stock);
      if (st.halted) return { ok: false, error: stock.name + ' 停牌中，无法交易' };
      let qty = normQty(w, stock, side, params.qty);
      if (!qty || qty <= 0) return { ok: false, error: mode.domainRules && side === 'buy' ? '数量无效（需按每手 ' + MS.OrderBook.lotOf(w, stock) + ' 股整数倍）' : '数量无效' };

      if (type === 'limit') {
        if (!mode.limit) return { ok: false, error: '当前模式仅支持市价委托' };
        const lp = Number(params.limitPrice);
        if (!isFinite(lp) || lp <= 0) return { ok: false, error: '限价无效' };
        if (MS.Data.isRealistic(w)) {
          if (stock.limitUp && lp > stock.limitUp + 1e-9) return { ok: false, error: '委托价高于涨停价 ' + stock.limitUp };
          if (stock.limitDown && lp < stock.limitDown - 1e-9) return { ok: false, error: '委托价低于跌停价 ' + stock.limitDown };
        }
        return this._placeLimit(stock, side, qty, lp);
      }
      // 市价
      if (MS.Data.isRealistic(w) && !st.trading) return { ok: false, error: '非交易时段，仅可挂限价委托' };
      return this._executeMarket(stock, side, qty);
    }

    /* 极简模式：按金额买卖 */
    placeByAmount(symbol, side, amount) {
      const w = this.world, stock = this.getStock(symbol);
      if (!stock) return { ok: false, error: '未知标的' };
      if (!MS.Data.modeOf(w).byAmount) return { ok: false, error: '当前模式请使用市价 / 限价委托' };
      amount = Number(amount);
      if (!isFinite(amount) || amount <= 0) return { ok: false, error: '请输入有效金额' };
      const st = stockState(w, stock);
      if (st.halted) return { ok: false, error: stock.name + ' 停牌中' };
      if (side === 'sell') {
        const sq = sellableQty(w, stock);
        if (sq <= 0) return { ok: false, error: '当前没有可卖持仓' };
        const qty = Math.min(sq, Math.max(1, Math.floor(amount / stock.price)));
        return this._executeMarket(stock, 'sell', qty);
      }
      const est = stock.price * 1.001;
      const qty = Math.floor(amount / est);
      if (qty < 1) return { ok: false, error: '金额不足以买入 1 股' };
      // 若估算超额，按实际最大可买缩减
      const maxQty = Math.floor(w.player.cash / (stock.price * 1.004));
      if (qty > maxQty) return this._executeMarket(stock, 'buy', Math.max(0, maxQty));
      return this._executeMarket(stock, 'buy', qty);
    }

    _executeMarket(stock, side, qty) {
      const w = this.world, p = w.player;
      if (side === 'sell') {
        const sq = sellableQty(w, stock);
        if (qty > sq + 1e-6) return { ok: false, error: '可卖数量不足（可卖 ' + U.fmtNum(sq, 0) + ' 股' + (MS.Data.isRealistic(w) && MS.Data.rulesFor(w, stock).market.t1 ? '，T+1 当日买入不可卖' : '') + '）' };
      } else {
        const st = stockState(w, stock);
        if (MS.Data.isRealistic(w) && stock.limitUp && stock.price >= stock.limitUp - 1e-9) return { ok: false, error: '涨停板无卖盘，无法买入' };
      }
      const book = MS.OrderBook.buildBook(w, stock);
      const res = MS.OrderBook.matchAgainstBook(book, side, qty, null);
      if (!res.fills.length) return { ok: false, error: '盘口无可用对手盘' };
      let totalCost = 0, totalFee = 0;
      const fills = [];
      for (const f of res.fills) {
        const fee = calcFee(w, stock, side, f.price * f.qty);
        fills.push({ price: f.price, qty: f.qty, fee: fee });
        totalCost += f.price * f.qty;
        totalFee += fee;
      }
      if (side === 'buy' && p.cash < totalCost + totalFee - 1e-6) return { ok: false, error: '可用资金不足（约需 ' + U.fmtMoney(totalCost + totalFee, w.currency) + '）' };
      for (const f of fills) {
        if (!settle(w, stock, side, f.qty, f.price, f.fee, false)) return { ok: false, error: '结算失败' };
      }
      movePrice(w, stock, res.avgPrice);
      return { ok: true, pending: false, filled: true, qty: qty, price: res.avgPrice, fee: totalFee, value: totalCost, fills: fills };
    }

    _placeLimit(stock, side, qty, limitPrice) {
      const w = this.world, p = w.player;
      const sym = stock.symbol;
      let order, fillQty = 0, fillValue = 0, fillFee = 0;
      if (side === 'buy') {
        const freeze = U.round2(limitPrice * qty + calcFee(w, stock, 'buy', limitPrice * qty) + 0.01);
        if (p.cash < freeze) return { ok: false, error: '可用资金不足（需冻结 ' + U.fmtMoney(freeze, w.currency) + '）' };
        p.cash -= freeze; p.frozenCash += freeze;
        order = { id: U.uid('o'), symbol: sym, side: 'buy', qty: qty, limitPrice: limitPrice, frozenCash: freeze, tick: w.tick, ttl: 'DAY' };
      } else {
        const sq = sellableQty(w, stock);
        if (qty > sq + 1e-6) return { ok: false, error: '可卖数量不足（可卖 ' + U.fmtNum(sq, 0) + ' 股）' };
        const pos = p.positions[sym];
        pos.frozenQty = (pos.frozenQty || 0) + qty;
        order = { id: U.uid('o'), symbol: sym, side: 'sell', qty: qty, limitPrice: limitPrice, frozenCash: 0, tick: w.tick, ttl: 'DAY' };
      }
      // 立即撮合可成交部分（按盘口）
      const book = MS.OrderBook.buildBook(w, stock);
      const res = MS.OrderBook.matchAgainstBook(book, side, qty, limitPrice);
      let remaining = qty;
      for (const f of res.fills) {
        const v = f.price * f.qty, fee = calcFee(w, stock, side, v);
        if (side === 'buy') {
          const cost = v + fee;
          order.frozenCash -= cost; p.frozenCash -= cost;
        } else {
          const pos = p.positions[sym];
          if (pos) pos.frozenQty = Math.max(0, (pos.frozenQty || 0) - f.qty);
        }
        if (settle(w, stock, side, f.qty, f.price, fee, true)) {
          remaining -= f.qty; fillQty += f.qty; fillValue += v; fillFee += fee;
        }
      }
      if (fillQty > 0) movePrice(w, stock, fillValue / fillQty);
      if (remaining <= 1e-6) {
        // 全部成交，退回冻结余款
        if (side === 'buy' && order.frozenCash > 0.001) { p.cash += order.frozenCash; p.frozenCash -= order.frozenCash; }
        if (side === 'buy') { p.frozenCash = Math.max(0, p.frozenCash); }
        return { ok: true, pending: false, filled: true, qty: fillQty, price: fillValue / fillQty, fee: fillFee, value: fillValue, fills: res.fills };
      }
      order.qty = remaining;
      // 未成交部分按限价重算冻结额，退回多冻的部分
      if (side === 'buy') {
        const need = limitPrice * remaining + calcFee(w, stock, 'buy', limitPrice * remaining) + 0.01;
        const excess = order.frozenCash - need;
        if (excess > 0) { order.frozenCash -= excess; p.frozenCash -= excess; p.cash += excess; }
      }
      p.pendingOrders.push(order);
      if (p.pendingOrders.length > 60) p.pendingOrders.length = 60;
      return { ok: true, pending: true, filledQty: fillQty, qty: fillQty, price: fillQty > 0 ? fillValue / fillQty : 0, fee: fillFee, value: fillValue, order: order };
    }

    cancelOrder(id) {
      const w = this.world, p = w.player;
      const idx = p.pendingOrders.findIndex(function (o) { return o.id === id; });
      if (idx < 0) return { ok: false, error: '订单不存在' };
      const o = p.pendingOrders[idx];
      releaseOrder(w, o);
      p.pendingOrders.splice(idx, 1);
      return { ok: true };
    }
    checkStops() { return checkStops(this.world, this); }
  }

  /* ================= 条件单：止损 / 止盈（触发时按市价卖出全部可卖持仓） ================= */
  function addStop(world, symbol, kind, price) {
    const p = world.player;
    const stock = MS.World.getStock(world, symbol);
    if (!stock) return { ok: false, error: '未知标的' };
    if (kind !== 'stop' && kind !== 'take') return { ok: false, error: '条件单类型无效' };
    price = Number(price);
    if (!isFinite(price) || price <= 0) return { ok: false, error: '请输入有效触发价' };
    const unit = MS.OrderBook.priceUnit(world, stock);
    price = U.roundTo(price, unit);
    if (price <= 0) return { ok: false, error: '触发价必须大于 0' };
    if (kind === 'stop' && price >= stock.price - 1e-9) return { ok: false, error: '止损价需低于现价 ' + stock.price.toFixed(2) };
    if (kind === 'take' && price <= stock.price + 1e-9) return { ok: false, error: '止盈价需高于现价 ' + stock.price.toFixed(2) };
    if (MS.Data.isRealistic(world) && stock.limitDown && kind === 'stop' && price < stock.limitDown) price = stock.limitDown;
    p.stops = p.stops || [];
    const idx = p.stops.findIndex(function (x) { return x.symbol === symbol && x.kind === kind; });
    const item = { id: idx >= 0 ? p.stops[idx].id : U.uid('st'), symbol: symbol, kind: kind, price: price, tick: world.tick };
    if (idx >= 0) p.stops[idx] = item; else p.stops.push(item);
    return { ok: true, stop: item };
  }

  function removeStop(world, id) {
    const p = world.player;
    if (!p.stops) return { ok: false, error: '没有条件单' };
    const idx = p.stops.findIndex(function (x) { return x.id === id; });
    if (idx < 0) return { ok: false, error: '条件单不存在' };
    p.stops.splice(idx, 1);
    return { ok: true };
  }

  /* 每个模拟周期后调用：价格触及触发价时按市价卖出可卖持仓 */
  function checkStops(world, engine) {
    const p = world.player;
    if (!p || !p.stops || !p.stops.length) return [];
    if (!engine) engine = new TradingEngine(world);
    const done = [];
    for (let i = p.stops.length - 1; i >= 0; i--) {
      const st = p.stops[i];
      const stock = MS.World.getStock(world, st.symbol);
      const pos = p.positions[st.symbol];
      if (!stock || !pos || pos.qty <= 0) { p.stops.splice(i, 1); continue; }
      if ((stock.haltedUntil || 0) > world.tick) continue;
      const state = stockState(world, stock);
      if (MS.Data.isRealistic(world) && !state.trading) continue;
      const trigger = st.kind === 'stop' ? stock.price <= st.price + 1e-9 : stock.price >= st.price - 1e-9;
      if (!trigger) continue;
      const sq = sellableQty(world, stock);
      if (sq <= 0) continue;
      const res = engine.placeOrder({ symbol: st.symbol, side: 'sell', type: 'market', qty: sq });
      if (res && res.ok && !res.pending) {
        p.stops.splice(i, 1);
        const label = st.kind === 'stop' ? '止损' : '止盈';
        const msg = label + '触发：' + stock.name + ' 卖出 ' + U.fmtNum(res.qty || sq, 0) + ' 股 @ ' + Number(res.price || stock.price).toFixed(2) + '（触发价 ' + st.price.toFixed(2) + '）';
        if (MS.Game) MS.Game.notify(world, msg, 'reward');
        done.push({ stop: st, res: res, msg: msg });
      }
    }
    return done;
  }

  function releaseOrder(world, order) {
    const p = world.player;
    if (order.side === 'buy') {
      const amt = order.frozenCash || 0;
      if (amt > 0) {
        p.frozenCash = Math.max(0, p.frozenCash - amt);
        p.cash += amt;
        order.frozenCash = 0;
      }
    } else {
      const pos = p.positions[order.symbol];
      if (pos) pos.frozenQty = Math.max(0, (pos.frozenQty || 0) - order.qty);
    }
  }

  /* 每个交易 tick 由引擎调用：撮合挂单；openingAuction 为当日首个交易 tick（拟真模式集合竞价） */
  function processPending(world, openingAuction) {
    const p = world.player;
    if (!p.pendingOrders || !p.pendingOrders.length) return;
    const keep = [];
    for (const order of p.pendingOrders) {
      const stock = MS.World.getStock(world, order.symbol);
      if (!stock) { continue; }
      if ((stock.haltedUntil || 0) > world.tick) { keep.push(order); continue; }
      const book = MS.OrderBook.buildBook(world, stock);
      let res;
      if (openingAuction) {
        // 集合竞价：以开盘参考价统一成交
        const px = stock.price;
        const cross = order.side === 'buy' ? order.limitPrice >= px : order.limitPrice <= px;
        res = cross ? { fills: [{ price: px, qty: order.qty }], remaining: 0 } : { fills: [], remaining: order.qty };
      } else {
        res = MS.OrderBook.matchAgainstBook(book, order.side, order.qty, order.limitPrice);
      }
      let remaining = order.qty;
      let filledAny = 0, lastPrice = 0;
      for (const f of res.fills) {
        const v = f.price * f.qty, fee = calcFee(world, stock, order.side, v);
        if (order.side === 'buy') {
          const cost = v + fee;
          if (order.frozenCash < cost - 0.02) { // 冻结不足（价格变动不可能超过限价），跳过
            continue;
          }
          order.frozenCash -= cost; p.frozenCash -= cost;
        } else {
          const pos = p.positions[order.symbol];
          if (!pos || pos.frozenQty < f.qty - 1e-6) continue;
          pos.frozenQty -= f.qty;
        }
        if (settle(world, stock, order.side, f.qty, f.price, fee, true)) {
          remaining -= f.qty; filledAny += f.qty; lastPrice = f.price;
        }
      }
      if (filledAny > 0 && lastPrice > 0) movePrice(world, stock, lastPrice);
      order.qty = remaining;
      if (order.qty > 1e-6) {
        if (order.side === 'buy') {
          const need = order.limitPrice * order.qty + calcFee(world, stock, 'buy', order.limitPrice * order.qty) + 0.01;
          const excess = order.frozenCash - need;
          if (excess > 0.005) { order.frozenCash -= excess; p.frozenCash -= excess; p.cash += excess; }
          p.frozenCash = Math.max(0, p.frozenCash);
        }
        keep.push(order);
      } else if (order.side === 'buy' && order.frozenCash > 0.005) {
        p.cash += order.frozenCash; p.frozenCash = Math.max(0, p.frozenCash - order.frozenCash); order.frozenCash = 0;
      }
    }
    p.pendingOrders = keep;
  }

  /* 拟真模式：每日收盘或新交易日开始时，撤销当日有效委托 */
  function cancelAllPending(world, reason) {
    const p = world.player;
    if (!p.pendingOrders || !p.pendingOrders.length) return 0;
    const n = p.pendingOrders.length;
    p.pendingOrders.forEach(function (o) { releaseOrder(world, o); });
    p.pendingOrders = [];
    if (reason && MS.Game) MS.Game.notify(world, reason + '：' + n + ' 笔当日有效委托已自动撤单', '');
    return n;
  }

  /* 新交易日：重置 T+1 与当日统计（由引擎在 tick%240===0 时调用） */
  function onNewDay(world) {
    const p = world.player;
    for (const sym in p.positions) {
      const pos = p.positions[sym];
      pos.todayQty = 0;
    }
    p.t1Bought = {};
  }

  MS.Trade = { calcFee, normQty, sellableQty, stockState, settle, movePrice, processPending, cancelAllPending, onNewDay, releaseOrder, addStop, removeStop, checkStops, TradingEngine };
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : globalThis));
if (typeof module !== 'undefined' && module.exports) module.exports = (typeof window !== 'undefined' ? window : globalThis).MS;
