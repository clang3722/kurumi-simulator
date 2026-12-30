/* orderbook.js — 五档订单簿（确定性生成，不消耗主 RNG 序列）+ 逐档撮合 */
(function (root) {
  'use strict';
  const MS = root.MS = root.MS || {};
  const U = MS.util;

  function tickStep(world, stock) {
    const unit = world.market === 'MULTI' ? MS.MARKETS[stock.market].priceUnit : MS.MARKETS[world.market].priceUnit;
    return Math.max(unit || 0.01, stock.price * 0.0004 * (1 + (stock.vol || 0.3)));
  }
  function priceUnit(world, stock) {
    const m = world.market === 'MULTI' ? MS.MARKETS[stock.market] : MS.MARKETS[world.market];
    return (m && m.priceUnit) || 0.01;
  }
  function lotOf(world, stock) {
    const m = world.market === 'MULTI' ? MS.MARKETS[stock.market] : MS.MARKETS[world.market];
    return (m && m.lot) || 1;
  }

  /* 生成 5 档买卖盘（买盘/卖盘均按最优价在前） */
  function buildBook(world, stock) {
    const seed = world.seed >>> 0;
    const hash = U.strHash(stock.symbol);
    const t = world.tick;
    const p = stock.price;
    const step = tickStep(world, stock);
    const unit = priceUnit(world, stock);
    const lot = lotOf(world, stock);
    const dailyShares = Math.max(lot * 20, (stock.liquidity || 1e7) / Math.max(p, 0.01));
    const volScale = 1 + (stock.vol || 0.3);
    const bids = [], asks = [];
    const spreadTicks = 1 + Math.floor(U.h32(seed, hash + 1, t) * 2);
    for (let l = 0; l < 5; l++) {
      const rndB = 0.55 + U.h32(seed, hash + 11 + l, t) * 0.9;
      const rndA = 0.55 + U.h32(seed, hash + 31 + l, t) * 0.9;
      const decay = 1 + l * 0.35;
      let qb = Math.round(dailyShares * (0.0005 + 0.0009 * rndB) * decay * volScale / lot) * lot;
      let qa = Math.round(dailyShares * (0.0005 + 0.0009 * rndA) * decay * volScale / lot) * lot;
      qb = Math.max(lot, qb); qa = Math.max(lot, qa);
      const bidP = U.roundTo(Math.max(unit, p - step * (spreadTicks + l)), unit);
      const askP = U.roundTo(p + step * (spreadTicks + l), unit);
      bids.push({ price: bidP, qty: qb });
      asks.push({ price: askP, qty: qa });
    }
    return { bids: bids, asks: asks, spread: asks[0].price - bids[0].price, unit: unit };
  }

  /* 针对订单簿撮合：side='buy' 吃卖盘，side='sell' 吃买盘；limitPrice 为 null 表示市价。
     返回 { fills:[{price,qty}], filledQty, avgPrice, remaining } */
  function matchAgainstBook(book, side, qty, limitPrice) {
    const levels = side === 'buy' ? book.asks : book.bids;
    let remain = qty;
    const fills = [];
    for (let i = 0; i < levels.length && remain > 1e-9; i++) {
      const lv = levels[i];
      if (limitPrice !== null && limitPrice !== undefined) {
        if (side === 'buy' && lv.price > limitPrice + 1e-9) break;
        if (side === 'sell' && lv.price < limitPrice - 1e-9) break;
      }
      const take = Math.min(remain, lv.qty);
      if (take > 1e-9) { fills.push({ price: lv.price, qty: take }); remain -= take; }
    }
    // 市价单：超出五档的部分按末档价加冲击全部成交（体现市场冲击）
    if ((limitPrice === null || limitPrice === undefined) && remain > 1e-9 && fills.length) {
      const last = fills[fills.length - 1].price;
      const impact = Math.min(0.02, remain / Math.max(1, levels[levels.length - 1].qty) * 0.004);
      const px = side === 'buy' ? last * (1 + impact) : last * (1 - impact);
      fills.push({ price: U.roundTo(px, book.unit), qty: remain });
      remain = 0;
    }
    let filled = 0, notional = 0;
    for (const f of fills) { filled += f.qty; notional += f.qty * f.price; }
    return { fills: fills, filledQty: filled, avgPrice: filled > 0 ? notional / filled : 0, remaining: remain };
  }

  MS.OrderBook = { tickStep, priceUnit, lotOf, buildBook, matchAgainstBook };
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : globalThis));
if (typeof module !== 'undefined' && module.exports) module.exports = (typeof window !== 'undefined' ? window : globalThis).MS;
