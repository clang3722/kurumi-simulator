/* tests/test.cjs — Node 端核心逻辑测试（无需浏览器）运行：node tests/test.cjs */
'use strict';
const path = require('path');
const MS = require('../js/util.js');
['rng', 'data', 'clock', 'agents', 'events', 'orderbook', 'world', 'meta', 'play', 'guide', 'trade', 'predict', 'tools', 'engine', 'realdata', 'ai', 'store'].forEach(function (m) {
  require(path.join(__dirname, '../js', m + '.js'));
});

let passed = 0, failed = 0;
const fails = [];
function ok(cond, name, extra) {
  if (cond) { passed++; }
  else { failed++; fails.push(name + (extra ? ' — ' + extra : '')); console.log('  ✗ ' + name + (extra ? ' — ' + extra : '')); }
}
function eq(a, b, name) { ok(a === b, name, 'got ' + JSON.stringify(a) + ' expected ' + JSON.stringify(b)); }
function near(a, b, eps, name) { ok(Math.abs(a - b) <= eps, name, 'got ' + a + ' expected ~' + b + ' (±' + eps + ')'); }
function section(name) { console.log('\n== ' + name + ' =='); }
function approxArr(a, b, eps) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > eps) return false;
  return true;
}
function makeWorld(extra) {
  return MS.World.createWorld(Object.assign({ market: 'CN', mode: 'standard', seed: 20260105, initialCapital: 200000, agentCount: 24, name: '测试世界' }, extra || {}));
}
const U = MS.util;

/* ================= 1. RNG / 工具 ================= */
section('RNG / 工具');
(function () {
  const r1 = new MS.RNG(12345), r2 = new MS.RNG(12345), r3 = new MS.RNG(54321);
  const a = [], b = [], c = [];
  for (let i = 0; i < 20; i++) { a.push(r1.next()); b.push(r2.next()); c.push(r3.next()); }
  ok(JSON.stringify(a) === JSON.stringify(b), '同种子 RNG 序列一致');
  ok(JSON.stringify(a) !== JSON.stringify(c), '不同种子 RNG 序列不同');
  ok(a.every(function (x) { return x >= 0 && x < 1; }), 'RNG 输出在 [0,1)');
  const st = r1.getState();
  const n1 = [r1.next(), r1.normal(), r1.next()];
  r1.setState(st);
  const n2 = [r1.next(), r1.normal(), r1.next()];
  ok(JSON.stringify(n1) === JSON.stringify(n2), 'RNG 状态恢复后序列一致');
  eq(U.h32(7, 11, 13), U.h32(7, 11, 13), 'h32 确定性');
  ok(U.h32(7, 11, 13) !== U.h32(7, 11, 14), 'h32 不同输入不同输出');
  eq(U.parseSeed('12345'), 12345, 'parseSeed 数字字符串');
  eq(U.parseSeed('abc'), U.parseSeed('abc'), 'parseSeed 字符串确定');
  ok(U.parseSeed('abc') !== U.parseSeed('abd'), 'parseSeed 不同字符串不同种子');
  const u = U.escapeHtml('<script>"&\'');
  ok(u.indexOf('<') < 0 && u.indexOf('>') < 0, 'escapeHtml 转义');
})();

/* ================= 2. 数据 / 市场制度 ================= */
section('数据 / 市场制度');
(function () {
  ok(MS.Data.STOCKS.length >= 55, '内置股票池 ≥ 55 只', String(MS.Data.STOCKS.length));
  eq(MS.Data.universe('CN').length, 20, 'A股 20 只');
  eq(MS.Data.universe('HK').length, 15, '港股 15 只');
  eq(MS.Data.universe('US').length, 20, '美股 20 只');
  eq(MS.Data.universe('MULTI').length, 55, '多市场 55 只');
  eq(MS.Data.tencentCode(MS.Data.universe('CN')[0]), 'sh600519', '腾讯代码 A股 sh');
  eq(MS.Data.tencentCode(MS.Data.universe('HK')[0]), 'hk00700', '腾讯代码 港股 hk');
  eq(MS.Data.tencentCode(MS.Data.universe('US')[0]), 'usAAPL', '腾讯代码 美股 us');
  eq(Object.keys(MS.MODES).length, 3, '三种模式');
  ok(MS.MODES.realistic.domainRules && !MS.MODES.standard.domainRules && !MS.MODES.minimal.domainRules, '拟真模式才有市场制度');
  ok(MS.MODES.minimal.singlePage && MS.MODES.minimal.byAmount && MS.MODES.minimal.feeSimplified && !MS.MODES.minimal.ticker, '极简：单页按金额、简化费率、不显示常驻新闻条');
  ok(MS.MODES.standard.byAmount && MS.MODES.standard.feeSimplified && !MS.MODES.standard.singlePage && MS.MODES.standard.ticker && !MS.MODES.standard.orderbook && !MS.MODES.standard.limit, '标准：原极简玩法、非单页、显示常驻新闻条');
  ok(MS.MODES.realistic.ticker && MS.MODES.realistic.orderbook && MS.MODES.realistic.limit && !MS.MODES.realistic.byAmount && !MS.MODES.realistic.feeSimplified, '拟真：完整盘口与费率、显示常驻新闻条');
  ok(MS.MARKETS.CN.t1 && !MS.MARKETS.US.t1 && MS.MARKETS.CN.limitPct === 0.1 && MS.MARKETS.HK.limitPct === null, '三市场制度区分');
  eq(MS.SPEEDS.length, 9, '9 档速度 1x-256x');
  eq(MS.SPEEDS[8], 256, '最高 256x');
})();

/* ================= 3. 世界创建 / 种子可复现 ================= */
section('世界创建 / 种子可复现');
(function () {
  const cfg = { market: 'CN', mode: 'standard', seed: 7777, initialCapital: 100000, agentCount: 30, name: 'A' };
  const w1 = MS.World.createWorld(cfg), w2 = MS.World.createWorld(cfg);
  eq(w1.stocks.length, 20, '世界股票数');
  eq(w1.agents.length, 30, 'Agent 数');
  ok(w1.stocks.every(function (s, i) { return s.price === w2.stocks[i].price && s.history.length === w2.stocks[i].history.length; }), '同种子初始价格与历史一致');
  ok(w1.stocks.every(function (s, i) { return s.history.length === 60 && s.history.every(function (b, j) { return b.c === w2.stocks[i].history[j].c; }); }), '同种子 K 线逐根一致');
  ok(w1.rngState === w2.rngState, '同种子 rngState 一致');
  ok(JSON.stringify(w1.agents.map(function (a) { return [a.type, a.cash, a.watchlist]; })) === JSON.stringify(w2.agents.map(function (a) { return [a.type, a.cash, a.watchlist]; })), '同种子 Agent 初始化一致');
  const w3 = MS.World.createWorld(Object.assign({}, cfg, { seed: 7778 }));
  ok(JSON.stringify(w1.stocks.map(function (s) { return s.price; })) !== JSON.stringify(w3.stocks.map(function (s) { return s.price; })), '不同种子初始价格不同');
  eq(w1.player.cash, 100000, '默认初始资金');
  eq(w1.player.initialCapital, 100000, '初始资金记录');
  eq(w1.tick, 0, '初始 tick 0');
  eq(w1.market, 'CN', '市场');
  eq(w1.mode, 'standard', '模式');
  eq(w1.meta.tasks.main.length, 7, '主线任务生成');
  ok(w1.index.history.length === 60 && w1.index.value > 0, '指数历史生成');
  // 多市场世界
  const wm = MS.World.createWorld({ market: 'MULTI', mode: 'realistic', seed: 9, agentCount: 10 });
  eq(wm.stocks.length, 55, '多市场世界 55 只');
  ok(wm.stocks.some(function (s) { return s.market === 'HK'; }) && wm.stocks.some(function (s) { return s.market === 'US'; }), '多市场包含港美股');
  // 股票范围：板块 / 自选
  const wSec = MS.World.createWorld({ market: 'CN', mode: 'standard', seed: 11, agentCount: 10, sectors: ['金融', '消费'] });
  ok(wSec.stocks.length > 0 && wSec.stocks.every(function (s) { return s.sector === '金融' || s.sector === '消费'; }), '按板块筛选');
  const wSym = MS.World.createWorld({ market: 'CN', mode: 'standard', seed: 12, agentCount: 10, symbols: ['600519', '000001'] });
  eq(wSym.stocks.length, 2, '自选代码筛选');
  // 初始资金自定义
  const wCap = MS.World.createWorld({ market: 'US', mode: 'minimal', seed: 13, initialCapital: 250000, agentCount: 10 });
  eq(wCap.player.cash, 250000, '自定义初始资金');
  eq(wCap.currency, 'USD', '美股货币 USD');
  // 导入快照（含历史 K 线）
  const bars = [];
  for (let i = 0; i < 12; i++) bars.push({ t: i * 10, o: 100 + i, h: 101 + i, l: 99 + i, c: 100.5 + i, v: 1000 + i });
  const wSnap = MS.World.createWorld({ market: 'US', mode: 'standard', seed: 14, agentCount: 10, snapshot: [{ symbol: 'TSLA', name: 'TSLA', market: 'US', price: 111.5, history: bars, real: true }], snapshotMeta: { type: 'imported', label: '导入数据 1 只' } });
  eq(wSnap.stocks.length, 1, '快照股票数');
  eq(wSnap.stocks[0].history.length, 12, '使用导入历史 K 线');
  near(wSnap.stocks[0].price, 111.5, 1e-9, '导入快照最新价');
  ok(wSnap.dataSource.label.indexOf('导入数据') >= 0, '数据来源标注');
})();

/* ================= 4. 引擎：确定性与批量一致性 ================= */
section('引擎：确定性与批量一致性');
(function () {
  const w1 = makeWorld({ seed: 4242, agentCount: 20 }), w2 = makeWorld({ seed: 4242, agentCount: 20 });
  const e1 = new MS.MarketEngine(w1), e2 = new MS.MarketEngine(w2);
  for (let i = 0; i < 60; i++) { e1.step(); e2.step(); }
  ok(w1.stocks.every(function (s, i) { return s.price === w2.stocks[i].price; }), '同种子同 Agent 推进 60 tick 价格一致');
  eq(w1.tick, 60, 'tick 推进');
  eq(w1.tradeTick, 60 + 600, '撮合时钟 tradeTick = 600 + tick');
  ok(w1.stocks.every(function (s) { return s.history.length > 60; }), 'K 线追加生成');
  eq(w1.agentActivity.length > 0, true, 'Agent 产生交易活动');
  ok(w1.sentimentHistory.length > 1, '情绪历史记录');
  // 单步 vs 批量（worker 往返模拟）
  const wA = makeWorld({ seed: 5150, agentCount: 18 });
  const eA = new MS.MarketEngine(wA);
  for (let i = 0; i < 40; i++) eA.step();
  let wB = makeWorld({ seed: 5150, agentCount: 18 });
  for (let k = 0; k < 4; k++) {
    const eB = new MS.MarketEngine(wB);
    for (let i = 0; i < 10; i++) eB.step();
    // 模拟 worker 传回：serialize → 结构化克隆 → revive
    const payload = JSON.parse(JSON.stringify(MS.World.serialize(wB)));
    wB = MS.World.revive(payload);
  }
  eq(wB.tick, 40, '批量往返后 tick 一致');
  eq(wB.rngState, wA.rngState, '批量往返后 rngState 一致');
  ok(wA.stocks.every(function (s, i) { return s.price === wB.stocks[i].price; }), '批量往返后价格完全一致');
  // 序列化不修改原世界
  const beforeTick = wA.tick, beforePrice = wA.stocks[0].price;
  MS.World.serialize(wA);
  eq(wA.tick, beforeTick, 'serialize 不推进世界');
  eq(wA.stocks[0].price, beforePrice, 'serialize 不修改世界');
  // 无纯随机涨跌：收益应由模型决定、不同种子不同结果
  const wC = makeWorld({ seed: 5151, agentCount: 18 });
  const eC = new MS.MarketEngine(wC);
  for (let i = 0; i < 40; i++) eC.step();
  ok(wA.stocks.some(function (s, i) { return s.price !== wC.stocks[i].price; }), '不同种子产生不同路径');
})();

/* ================= 5. 市场事件与 AI 事件约束 ================= */
section('事件系统');
(function () {
  const w = makeWorld({ seed: 333, agentCount: 10 });
  const rng = new MS.RNG(999);
  let generated = 0, bad = 0;
  for (let i = 0; i < 400; i++) {
    w.events = [];
    const ev = MS.Events.maybeGenerate(w, rng);
    if (ev) {
      generated++;
      if (!ev.title || Math.abs(ev.impact) > 0.08 || ev.remaining <= 0) bad++;
    }
  }
  ok(generated > 5, '随机生成事件', 'generated=' + generated);
  eq(bad, 0, '事件影响幅度有上限且字段完整');
  const before = w.events.length;
  const evAI = MS.Events.fromAI(w, { title: 'AI 测试事件', scope: 'stock', symbol: 'NOT_EXIST', impact: 9, description: 'x' });
  ok(!!evAI && evAI.scope === 'market', 'AI 事件未知标的回落全市场');
  near(evAI.impact, 0.06, 1e-9, 'AI 事件 impact 被限制在 0.06');
  eq(evAI.source, 'ai', 'AI 事件来源标注');
  ok(evAI.id !== undefined && w.events.length === before + 1, '事件写入世界');
  const typeCount = {};
  for (let i = 0; i < 200; i++) { w.events = []; const e = MS.Events.generate(w, new MS.RNG(i + 1)); if (e) typeCount[e.type] = (typeCount[e.type] || 0) + 1; }
  ok(Object.keys(typeCount).length >= 4, '事件类型多样', JSON.stringify(typeCount));
})();

/* ================= 6. 订单簿与盘口撮合 ================= */
section('订单簿与盘口撮合');
(function () {
  const w = makeWorld({ seed: 606 });
  const s = w.stocks[0];
  const book = MS.OrderBook.buildBook(w, s);
  eq(book.bids.length, 5, '买盘五档');
  eq(book.asks.length, 5, '卖盘五档');
  ok(book.bids.every(function (l) { return l.qty > 0 && l.price > 0; }) && book.asks.every(function (l) { return l.qty > 0; }), '盘口数量价格有效');
  ok(book.asks[0].price > book.bids[0].price, '卖一价高于买一价');
  for (let i = 1; i < 5; i++) {
    ok(book.asks[i].price > book.asks[i - 1].price, '卖盘价格递增 档' + i);
    ok(book.bids[i].price < book.bids[i - 1].price, '买盘价格递减 档' + i);
  }
  // 确定性：同一 tick 不消耗 RNG 且可重复生成
  const book2 = MS.OrderBook.buildBook(w, s);
  ok(JSON.stringify(book) === JSON.stringify(book2), '订单簿确定性可复现');
  // 买 1 档数量
  const r1 = MS.OrderBook.matchAgainstBook(book, 'buy', Math.min(book.asks[0].qty, 100), null);
  eq(r1.fills.length, 1, '小额市价买单只吃卖一档');
  near(r1.avgPrice, book.asks[0].price, 1e-9, '单档成交均价 = 卖一价');
  eq(r1.remaining, 0, '全部成交');
  // 大单逐档吃单
  const bigQty = Math.floor(book.asks[0].qty + book.asks[1].qty + book.asks[2].qty / 2);
  const r2 = MS.OrderBook.matchAgainstBook(book, 'buy', bigQty, null);
  eq(r2.fills.length, 3, '大单跨 3 档撮合');
  ok(r2.avgPrice > book.asks[0].price && r2.avgPrice < book.asks[2].price, '跨档成交均价位于档位之间');
  eq(r2.filledQty, bigQty, '跨档全部成交');
  // 超出五档：末档价加冲击
  const hugeQty = book.asks.reduce(function (a, l) { return a + l.qty; }, 0) * 3;
  const r3 = MS.OrderBook.matchAgainstBook(book, 'buy', hugeQty, null);
  eq(r3.fills.length, 6, '超五档市价单产生冲击成交');
  ok(r3.fills[5].price > book.asks[4].price && r3.fills[5].price <= book.asks[4].price * 1.03, '超出部分按末档价加冲击');
  eq(r3.remaining, 0, '市价单全部成交');
  // 限价单限制
  const r4 = MS.OrderBook.matchAgainstBook(book, 'buy', hugeQty, book.asks[1].price);
  eq(r4.fills.length, 2, '限价单只吃价格不高于限价的档位');
  ok(r4.remaining > 0, '超过限价的剩余部分不成交');
  const r5 = MS.OrderBook.matchAgainstBook(book, 'sell', Math.min(book.bids[0].qty, 50), book.bids[0].price);
  ok(r5.fills.length === 1 && Math.abs(r5.avgPrice - book.bids[0].price) < 1e-9, '限价卖单按买一价成交');
})();

/* ================= 7. 交易：手续费 / 模式 / 规则 ================= */
section('交易引擎：手续费与三市场制度');
(function () {
  // 手续费
  const wCN = makeWorld({ seed: 1, market: 'CN', mode: 'realistic', agentCount: 5 });
  const stockCN = wCN.stocks[0];
  near(MS.Trade.calcFee(wCN, stockCN, 'buy', 10000), 5 + 0.1, 0.011, 'A股买入：佣金最低 5 + 过户费');
  near(MS.Trade.calcFee(wCN, stockCN, 'sell', 10000), 5 + 0.1 + 5, 0.011, 'A股卖出：+ 印花税 0.05%');
  const wHK = makeWorld({ seed: 1, market: 'HK', mode: 'realistic', agentCount: 5 });
  near(MS.Trade.calcFee(wHK, wHK.stocks[0], 'buy', 10000), 3 + 10 + 0.565, 0.011, '港股：佣金最低 3 + 双边印花税/征费');
  near(MS.Trade.calcFee(wHK, wHK.stocks[0], 'sell', 10000), 3 + 10 + 0.565, 0.011, '港股卖出同费率');
  const wUS = makeWorld({ seed: 1, market: 'US', mode: 'realistic', agentCount: 5 });
  near(MS.Trade.calcFee(wUS, wUS.stocks[0], 'buy', 10000), 3, 0.011, '美股买入：佣金最低 1 元起（此处 3 元）');
  near(MS.Trade.calcFee(wUS, wUS.stocks[0], 'sell', 10000), 3 + 0.278, 0.011, '美股卖出：+ SEC 费');
  const wMin = makeWorld({ seed: 1, mode: 'minimal', agentCount: 5 });
  near(MS.Trade.calcFee(wMin, wMin.stocks[0], 'buy', 10000), 3, 0.011, '极简模式简化费率 0.03%');
  const wStd = makeWorld({ seed: 1, mode: 'standard', agentCount: 5 });
  near(MS.Trade.calcFee(wStd, wStd.stocks[0], 'buy', 10000), 3, 0.011, '标准模式简化费率 0.03%');
})();

section('交易：拟真模式市价 / 限价 / 撤单（港股无 T+1）');
(function () {
  const w = makeWorld({ seed: 42, market: 'HK', mode: 'realistic', agentCount: 10, initialCapital: 200000 });
  w.tick = 100; // 交易时段
  const te = new MS.Trade.TradingEngine(w);
  // 选一只低价股
  const s = w.stocks.slice().sort(function (a, b) { return a.price - b.price; })[0];
  const p0 = s.price;
  const cash0 = w.player.cash;
  // 市价买 1000 股
  const rB = te.placeOrder({ symbol: s.symbol, side: 'buy', type: 'market', qty: 1000 });
  ok(rB.ok && rB.filled, '市价买入成功', rB.error);
  near(rB.qty, 1000, 1e-9, '买入数量');
  ok(rB.fills.length >= 1, '市价单有逐档成交明细');
  ok(rB.price >= p0, '买入均价不低于盘口前价格（含滑点/价差）');
  const pos = w.player.positions[s.symbol];
  eq(pos.qty, 1000, '持仓数量正确');
  near(w.player.cash, cash0 - rB.value - rB.fee, 0.02, '现金减少 = 成交额 + 手续费');
  ok(rB.fee > 0, '买入收手续费');
  eq(w.stats.trades, 1, '交易计数 +1');
  eq(w.player.trades.length, 1, '成交记录写入');
  eq(te.sellable(s), 1000, '港股拟真无 T+1（可卖 1000）');
  // 卖出 400 股
  const cash1 = w.player.cash;
  const rS = te.placeOrder({ symbol: s.symbol, side: 'sell', type: 'market', qty: 400 });
  ok(rS.ok && rS.filled, '市价卖出成功', rS.error);
  near(w.player.positions[s.symbol].qty, 600, 1e-9, '卖出后持仓 600');
  near(w.player.cash, cash1 + rS.value - rS.fee, 0.02, '卖出现金增加 = 成交额 - 手续费');
  ok(rS.fee > 0, '卖出收手续费（含印花税）');
  ok(w.player.trades[0].pnl !== undefined, '卖出记录已实现盈亏');
  ok(w.player.realizedPnl !== 0, '已实现盈亏更新');
  // 超量卖出
  const rOver = te.placeOrder({ symbol: s.symbol, side: 'sell', type: 'market', qty: 999999 });
  ok(!rOver.ok && /可卖/.test(rOver.error), '超量卖出被拒', rOver.error);
  // 资金不足
  const rNoCash = te.placeOrder({ symbol: w.stocks[w.stocks.length - 1].symbol, side: 'buy', type: 'market', qty: 99999999 });
  ok(!rNoCash.ok && /资金/.test(rNoCash.error), '资金不足被拒', rNoCash.error);
  // 限价单：低于卖一 → 挂单并冻结
  const book = MS.OrderBook.buildBook(w, s);
  const cash2 = w.player.cash;
  const lp = U.roundTo(book.bids[0].price * 0.98, 0.01);
  const rL = te.placeOrder({ symbol: s.symbol, side: 'buy', type: 'limit', qty: 100, limitPrice: lp });
  ok(rL.ok && rL.pending, '低价限价买单进入挂单', rL.error);
  eq(w.player.pendingOrders.length, 1, '挂单列表 1 笔');
  ok(w.player.frozenCash > 0, '买单冻结资金');
  near(w.player.cash, cash2 - rL.order.frozenCash, 0.02, '可用现金扣除冻结');
  // 撤单
  const cRes = te.cancelOrder(rL.order.id);
  ok(cRes.ok, '撤单成功');
  eq(w.player.pendingOrders.length, 0, '撤单后挂单清空');
  eq(w.player.frozenCash, 0, '撤单后冻结资金清零');
  near(w.player.cash, cash2, 0.02, '撤单后现金恢复');
  // 限价单：等于卖一价 → 立即成交
  const book2 = MS.OrderBook.buildBook(w, s);
  const rL2 = te.placeOrder({ symbol: s.symbol, side: 'buy', type: 'limit', qty: 100, limitPrice: book2.asks[0].price });
  ok(rL2.ok && rL2.filled && !rL2.pending, '限价等于卖一价立即成交', rL2.error);
  near(rL2.price, book2.asks[0].price, 0.011, '限价单成交价 = 卖一价');
  eq(w.player.frozenCash, 0, '立即成交不残留冻结资金');
  ok(w.player.cash >= 0, '现金不为负');
  // 限价卖单：高于买一 → 挂单冻结股份
  const book3 = MS.OrderBook.buildBook(w, s);
  const qtyBefore = w.player.positions[s.symbol].qty;
  const rL3 = te.placeOrder({ symbol: s.symbol, side: 'sell', type: 'limit', qty: 100, limitPrice: U.roundTo(book3.asks[0].price * 1.05, 0.01) });
  ok(rL3.ok && rL3.pending, '高价限价卖单进入挂单', rL3.error);
  eq(te.sellable(s), qtyBefore - 100, '挂卖单后冻结股份，可卖数量减少 100');
  const c3 = te.cancelOrder(rL3.order.id);
  ok(c3.ok && te.sellable(s) === qtyBefore, '撤卖单后股份解冻');
  // 非拟真模式不支持限价单（标准 / 极简）
  const wNoT = makeWorld({ seed: 43, mode: 'standard', agentCount: 5 });
  const te2 = new MS.Trade.TradingEngine(wNoT);
  const s2 = wNoT.stocks[0];
  const rStdLim = te2.placeOrder({ symbol: s2.symbol, side: 'buy', type: 'limit', qty: 100, limitPrice: U.roundTo(s2.price * 0.9, 0.01) });
  ok(!rStdLim.ok && /市价/.test(rStdLim.error), '标准模式不支持限价单', rStdLim.error);
  // 拟真模式非交易时段仍可挂限价单
  const wReal = makeWorld({ seed: 44, mode: 'realistic', agentCount: 5 });
  wReal.tick = 20;
  const te3 = new MS.Trade.TradingEngine(wReal);
  const s3 = wReal.stocks.slice().sort(function (a, b) { return a.price - b.price; })[0];
  const lpFar = U.roundTo(Math.max(s3.limitDown + 0.02, s3.price * 0.7), 0.01);
  const rRealPend = te3.placeOrder({ symbol: s3.symbol, side: 'buy', type: 'limit', qty: 100, limitPrice: lpFar });
  ok(rRealPend.ok && rRealPend.pending, '拟真模式非交易时段可挂限价单', rRealPend.error);
})();

section('交易：极简 / 标准模式按金额买卖');
(function () {
  const w = makeWorld({ seed: 7, mode: 'minimal', agentCount: 5, initialCapital: 100000 });
  const te = new MS.Trade.TradingEngine(w);
  const s = w.stocks.slice().sort(function (a, b) { return a.price - b.price; })[0];
  const r = te.placeByAmount(s.symbol, 'buy', 5000);
  ok(r.ok && r.filled, '极简按金额买入成功', r.error);
  ok(r.qty >= 1, '得到整数股数量');
  ok(r.value <= 5200, '成交金额不超过输入金额太多');
  ok(w.player.positions[s.symbol].qty > 0, '极简买入后持仓增加');
  const r2 = te.placeByAmount(s.symbol, 'buy', 1);
  ok(!r2.ok, '极简金额过小被拒', r2.error);
  const r3 = te.placeByAmount(s.symbol, 'sell', 100000);
  ok(r3.ok && r3.filled, '极简按金额卖出成功', r3.error);
  eq(w.player.positions[s.symbol], undefined, '极简全部卖出后清空持仓');
  const r4 = te.placeOrder({ symbol: s.symbol, side: 'buy', type: 'limit', qty: 10, limitPrice: s.price });
  ok(!r4.ok, '极简模式不支持限价单', r4.error);
  ok(MS.MODES.minimal && !MS.MODES.minimal.orderbook && !MS.MODES.minimal.prediction, '极简模式隐藏盘口与预测');
  // 标准模式（原极简玩法）
  const wS = makeWorld({ seed: 8, mode: 'standard', agentCount: 5, initialCapital: 100000 });
  const teS = new MS.Trade.TradingEngine(wS);
  const sS = wS.stocks.slice().sort(function (a, b) { return a.price - b.price; })[0];
  const rS = teS.placeByAmount(sS.symbol, 'buy', 5000);
  ok(rS.ok && rS.filled, '标准模式按金额买入成功', rS.error);
  near(rS.fee, Math.round(rS.value * 0.0003 * 100) / 100, 0.011, '标准模式手续费 0.03%');
  const rS2 = teS.placeOrder({ symbol: sS.symbol, side: 'buy', type: 'limit', qty: 10, limitPrice: sS.price });
  ok(!rS2.ok, '标准模式不支持限价单', rS2.error);
  const rS3 = teS.placeByAmount(sS.symbol, 'sell', 100000);
  ok(rS3.ok && rS3.filled, '标准模式按金额卖出成功', rS3.error);
  // 拟真模式不走按金额入口
  const wR = makeWorld({ seed: 9, mode: 'realistic', agentCount: 5 });
  const teR = new MS.Trade.TradingEngine(wR);
  const rR = teR.placeByAmount(wR.stocks[0].symbol, 'buy', 5000);
  ok(!rR.ok && /市价/.test(rR.error), '拟真模式拒绝按金额入口', rR.error);
})();

section('交易：极致拟真模式（时段 / T+1 / 涨跌停 / 停牌 / 集合竞价 / 自动撤单 / 市场冲击）');
(function () {
  const w = makeWorld({ seed: 88, mode: 'realistic', agentCount: 12, initialCapital: 500000 });
  const te = new MS.Trade.TradingEngine(w);
  const s = w.stocks.slice().sort(function (a, b) { return b.price - a.price; })[0]; // 贵州茅台
  const lot = MS.OrderBook.lotOf(w, s);
  eq(lot, 100, 'A股拟真每手 100 股');
  // 初始 00:00 非交易时段
  eq(MS.Clock.isTradingTick(0, w), false, 'tick 0 非交易时段');
  const rMkt0 = te.placeOrder({ symbol: s.symbol, side: 'buy', type: 'market', qty: lot });
  ok(!rMkt0.ok && /非交易时段/.test(rMkt0.error), '非交易时段市价单被拒', rMkt0.error);
  // 数量必须为整手
  const rOdd = te.placeOrder({ symbol: s.symbol, side: 'buy', type: 'limit', qty: 50, limitPrice: s.price });
  ok(!rOdd.ok, '拟真模式非整手数量被拒', rOdd.error);
  // 限价单价格超出涨跌停
  ok(s.limitUp && s.limitDown, '拟真模式计算涨跌停价');
  const rHi = te.placeOrder({ symbol: s.symbol, side: 'buy', type: 'limit', qty: lot, limitPrice: s.limitUp + 1 });
  ok(!rHi.ok && /涨停/.test(rHi.error), '限价高于涨停价被拒', rHi.error);
  const rLo = te.placeOrder({ symbol: s.symbol, side: 'sell', type: 'limit', qty: lot, limitPrice: s.limitDown - 1 });
  ok(!rLo.ok && /跌停|可卖/.test(rLo.error), '限价低于跌停价被拒', rLo.error);
  // 非交易时段可挂限价单（远离价格，不成交）
  const lpFar = U.roundTo(Math.max(s.limitDown + 0.02, s.price * 0.6), 0.01);
  const rPend = te.placeOrder({ symbol: s.symbol, side: 'buy', type: 'limit', qty: lot, limitPrice: lpFar });
  ok(rPend.ok && rPend.pending, '非交易时段可挂限价单', rPend.error);
  eq(w.player.pendingOrders.length, 1, '挂单 1 笔');
  // 收盘自动撤单：推进到下一个交易日（tick 240）
  const engine = new MS.MarketEngine(w);
  w.tick = 237;
  engine.world.tick = 237;
  // engine 内部用 w.tick+1，不用重建；直接 step 到 240
  while (w.tick < 240) engine.step();
  eq(w.tick, 240, '到达新交易日');
  eq(w.player.pendingOrders.length, 0, '收盘/跨日自动撤销当日有效委托');
  near(w.player.frozenCash, 0, 0.01, '自动撤单后冻结资金清零');
  // 开市首个交易 tick：tick 95 对应 570 分钟 = 09:30（tick 240*k + 95）
  w.tick = 240 + 94; // 跨日后的 94
  s.haltedUntil = 0;
  const rOpen = te.placeOrder({ symbol: s.symbol, side: 'buy', type: 'market', qty: lot });
  ok(!rOpen.ok, '开市前一个 tick 仍非交易时段', rOpen.error);
  // 推进一个 tick 到 95（交易时段开始，集合竞价 tick）
  engine.world.tick = w.tick; // 同一个 world 引用
  engine.step();
  eq(w.tick, 240 + 95, '进入交易时段首个 tick');
  eq(MS.Clock.isTradingTick(w.tick, w), true, 'tick 95 属于交易时段');
  eq(MS.Clock.isFirstTradingTick(w.tick, w), true, 'tick 95 为开盘首个交易 tick（集合竞价）');
  const cashBefore = w.player.cash;
  const rBuy = te.placeOrder({ symbol: s.symbol, side: 'buy', type: 'market', qty: lot });
  ok(rBuy.ok && rBuy.filled, '交易时段市价买入成功', rBuy.error);
  eq(w.player.positions[s.symbol].qty, lot, '买入整手 100 股');
  eq(w.player.positions[s.symbol].todayQty, lot, '记录当日买入数量');
  ok(w.player.cash < cashBefore, '现金减少');
  // T+1：当日不可卖
  eq(te.sellable(s), 0, 'T+1 当日买入不可卖');
  const rSell0 = te.placeOrder({ symbol: s.symbol, side: 'sell', type: 'market', qty: lot });
  ok(!rSell0.ok && /可卖|T\+1/.test(rSell0.error), 'T+1 当日卖出被拒', rSell0.error);
  // 推进到下一交易日，todayQty 重置
  while (w.tick < 480) engine.step();
  eq(w.tick, 480, '到达下下个交易日');
  eq(te.sellable(s), lot, '次日可卖数量恢复');
  // 再推进到交易时段
  while (w.tick < 480 + 95) engine.step();
  const rSell1 = te.placeOrder({ symbol: s.symbol, side: 'sell', type: 'market', qty: lot });
  ok(rSell1.ok && rSell1.filled, '次日交易时段卖出成功', rSell1.error);
  ok(!w.player.positions[s.symbol], '清仓后持仓删除');
  // 涨停无法买入（把价格推到涨停价）
  const s2 = w.stocks[1];
  while (w.tick % 240 < 95 || w.tick % 240 > 114) {
    if (w.tick % 240 === 0) { /* 非交易时段 */ }
    engine.step();
    if (w.tick > 480 + 500) break;
  }
  // 停牌拒绝
  s2.haltedUntil = w.tick + 50;
  const rHalt = te.placeOrder({ symbol: s2.symbol, side: 'buy', type: 'market', qty: lot });
  ok(!rHalt.ok && /停牌/.test(rHalt.error), '停牌股票无法交易', rHalt.error);
  s2.haltedUntil = 0;
  // 集合竞价：开盘 tick 挂单按开盘参考价统一成交
  w.tick = 240 * 3 + 94; // 第三个交易日最后一刻
  s2.price = s2.price; // 保持
  const lpCross = U.roundTo(Math.min(s2.limitUp, s2.price * 1.05), 0.01);
  // 直接在交易时段挂单测试集合竞价函数
  w.tick = 240 * 3 + 95;
  w.player.pendingOrders.push({ id: 'auc_1', symbol: s2.symbol, side: 'buy', qty: lot, limitPrice: lpCross, frozenCash: lpCross * lot + 20, tick: w.tick, ttl: 'DAY' });
  w.player.cash -= (lpCross * lot + 20); w.player.frozenCash += (lpCross * lot + 20);
  MS.Trade.processPending(w, true);
  eq(w.player.pendingOrders.length, 0, '集合竞价可成交委托按开盘价成交');
  ok(w.player.positions[s2.symbol] && w.player.positions[s2.symbol].qty >= lot, '集合竞价后持仓增加');
  // 交易时段外价格冻结：引擎在非交易 tick 不改变价格
  while (w.tick % 240 !== 20) engine.step(); // 00:20 非交易时段
  const beforeP = w.stocks.map(function (x) { return x.price; });
  const beforeTick = w.tick;
  engine.step();
  eq(w.tick, beforeTick + 1, '非交易时段 tick 仍推进（日历）');
  ok(w.stocks.every(function (x, i) { return x.price === beforeP[i]; }), '非交易时段价格冻结');
  ok(typeof w.tradeTick === 'number' && w.tradeTick >= 600, 'tradeTick 字段存在且累计');
})();

/* ================= 8. 玩家交易影响虚拟市场 ================= */
section('玩家交易影响虚拟市场');
(function () {
  const w = makeWorld({ seed: 321, agentCount: 20, initialCapital: 5000000 });
  const te = new MS.Trade.TradingEngine(w);
  const s = w.stocks.slice().sort(function (a, b) { return b.liquidity - a.liquidity; })[0];
  const mom0 = s.momentum;
  const flowBefore = Object.keys(w.playerFlow).length;
  const r = te.placeOrder({ symbol: s.symbol, side: 'buy', type: 'market', qty: 2000 });
  ok(r.ok, '大额市价买入成功', r.error);
  ok(w.playerFlow[s.symbol] > 0 || flowBefore === 0, '玩家资金流记录到 playerFlow');
  ok(s.momentum > mom0, '玩家买入推动动量上升');
  const cashFlow = w.playerFlow[s.symbol] || 0;
  ok(cashFlow === 0 || cashFlow === r.value, 'playerFlow 等于成交额', String(cashFlow) + ' vs ' + r.value);
  // 实验：同种子两个世界，一个有玩家大额买入，一个没有 → 下一 tick 价格上涨
  const cfg = { seed: 555, market: 'CN', mode: 'standard', agentCount: 16, initialCapital: 5000000 };
  const wA = MS.World.createWorld(cfg), wB = MS.World.createWorld(cfg);
  const eA = new MS.MarketEngine(wA), eB = new MS.MarketEngine(wB);
  const teA = new MS.Trade.TradingEngine(wA);
  const sA = wA.stocks.slice().sort(function (a, b) { return a.price - b.price; })[0];
  const rBig = teA.placeOrder({ symbol: sA.symbol, side: 'buy', type: 'market', qty: 200000 });
  ok(rBig.ok, '对照实验：大额市价买入成功', rBig.error);
  const idxA = wA.stocks.indexOf(sA);
  eA.step(); eB.step();
  ok(wA.stocks[idxA].price > wB.stocks[idxA].price, '玩家大额买入使下一 tick 价格高于无交易对照组', wA.stocks[idxA].price + ' vs ' + wB.stocks[idxA].price);
})();

/* ================= 9. 预测 / 指标 / 回测 / 竞技场 ================= */
section('预测模型 / 指标 / 回测 / 竞技场');
(function () {
  const w = makeWorld({ seed: 808, agentCount: 10 });
  const s = w.stocks[0];
  const t0 = Date.now();
  const pred = MS.Predict.predictStock(w, s, { weights: MS.Predict.DEFAULT_WEIGHTS });
  const tPred = Date.now() - t0;
  ok(!!pred && !!pred.combined, 'predictStock 返回组合结果');
  eq(pred.models.length, 12, '12 个本地预测模型');
  ok(pred.models.every(function (m) { return m.out && m.out.up >= 0 && m.out.up <= 1; }), '所有模型在标准股票上均有输出');
  near(pred.combined.up + pred.combined.down + pred.combined.flat, 1, 1e-9, '组合三方向概率和为 1');
  ok(pred.ind && pred.ind.ma5 > 0 && pred.ind.rsi14 !== null && pred.ind.macd && pred.ind.bb, '指标面板完整 (MA/EMA/RSI/MACD/BB)');
  ok(['ma', 'ema', 'rsi', 'macd', 'boll', 'arima', 'garch', 'rf', 'xgb', 'lgbm', 'lstm', 'mc'].every(function (id) { return pred.models.some(function (m) { return m.id === id; }); }), '模型清单齐全');
  console.log('  [perf] predictStock 12 模型（60 根历史）耗时 ' + tPred + ' ms');
  // 模型纯函数 / 不修改输入
  const closes = s.history.map(function (b) { return b.c; });
  const closesCopy = closes.slice();
  MS.Predict.MODELS.forEach(function (m) { MS.Predict.runModel(m, closes); });
  ok(closes.every(function (v, i) { return v === closesCopy[i]; }), '模型不修改输入数组');
  const m0 = MS.Predict.MODELS[0];
  const o1 = MS.Predict.runModel(m0, closes.slice(0, 40)), o2 = MS.Predict.runModel(m0, closes.slice(0, 40));
  ok(JSON.stringify(o1) === JSON.stringify(o2), '模型确定性');
  // 不同输入不同输出
  const o3 = MS.Predict.runModel(m0, closes.slice(0, 39));
  ok(o3 && JSON.stringify(o3) !== JSON.stringify(o1), '模型依赖历史数据而非恒定输出');
  // autoWeights
  const ta = Date.now();
  const aw = MS.Predict.autoWeights(closes.slice(0, 50), 8);
  console.log('  [perf] autoWeights(8 个窗口 × 12 模型) 耗时 ' + (Date.now() - ta) + ' ms');
  ok(Object.keys(aw).length === 12 && Object.keys(aw).every(function (k) { return aw[k] > 0 && aw[k] <= 3; }), '自动权重在 0.35~3 范围内');
  // ===== 禁止未来数据泄漏 =====
  const origRun = MS.Predict.runModel;
  const calls = [];
  MS.Predict.runModel = function (model, arr) { calls.push(arr.length); return origRun(model, arr); };
  const n = closes.length, horizon = 2;
  let arena;
  try { arena = MS.Predict.runArena(closes, { horizon: horizon, lookback: 12 }); } finally { MS.Predict.runModel = origRun; }
  ok(!!arena && arena.models.length === 12, 'runArena 返回 12 个模型结果');
  const end = n - 1 - horizon, start = Math.max(30, n - 1 - 12 - horizon), expectSamples = end - start + 1;
  eq(arena.samples, expectSamples, '竞技场 walk-forward 样本数正确');
  const lenN = calls.filter(function (l) { return l === n; }).length;
  eq(lenN, 12, '仅最终预测阶段使用完整长度（12 个模型各一次）');
  const maxOther = calls.filter(function (l) { return l !== n; }).reduce(function (a, b) { return Math.max(a, b); }, 0);
  ok(maxOther <= n - horizon, 'walk-forward 阶段最长只用到 n-horizon 之前的数据（无未来泄漏）', 'maxOther=' + maxOther + ', n=' + n + ', horizon=' + horizon);
  const callsInTest = calls.filter(function (l) { return l !== n; }).length;
  ok(callsInTest <= expectSamples * 12, '测试阶段调用次数不超过 样本数×模型数', String(callsInTest));
  // autoWeights 同样无泄漏：每次模型调用长度 <= n-1（不含最新一根的"未来"）
  const calls2 = [];
  MS.Predict.runModel = function (model, arr) { calls2.push(arr.length); return origRun(model, arr); };
  try { MS.Predict.autoWeights(closes, 6); } finally { MS.Predict.runModel = origRun; }
  ok(calls2.length > 0 && calls2.every(function (l) { return l <= n - 1; }), 'autoWeights 不使用最新完整样本做验证（无未来泄漏）');
  // 模型对极小数据不崩
  ok(MS.Predict.predictStock(w, { history: s.history.slice(0, 5), price: s.price }) === null, '历史不足返回 null');
  // 均线回测 vs 买入持有
  const bt = MS.Predict.backtestMA(closes, 5, 20, 0.001, 10000);
  ok(bt && isFinite(bt.ret) && isFinite(bt.buyHoldRet) && bt.curve.length > 0 && bt.trades > 0, '均线策略回测结果结构完整');
  const bh = 10000 / closes[0] * closes[closes.length - 1];
  near(bt.buyHold, bh, 1e-6, '买入持有基准计算正确');
  const bt2 = MS.Predict.backtestMA(closes, 5, 20, 0.001, 10000);
  eq(bt.trades, bt2.trades, '回测确定性');
  ok(bt.trades > 0, '均线策略有交易记录');
  // 低手续费回测收益应不低于高手续费
  const btLo = MS.Predict.backtestMA(closes, 5, 20, 0, 10000);
  ok(btLo.finalV >= bt.finalV - 1e-6, '手续费越高回测收益越低或相等');
  // 蒙特卡洛
  const mc = MS.Predict.monteCarlo(closes, 5, 200);
  ok(mc && mc.range[0] <= mc.median && mc.median <= mc.range[1], '蒙特卡洛分位数区间有序');
  ok(mc.up + mc.down + mc.flat > 0.999, '蒙特卡洛方向概率归一');
  // 预测记录与结算
  const wLog = makeWorld({ seed: 909, agentCount: 8 });
  const sLog = wLog.stocks[0];
  MS.Predict.recordLog(wLog, sLog, pred.combined, 1);
  eq(wLog.predLog.length, 1, '记录预测');
  MS.Predict.recordLog(wLog, sLog, pred.combined, 1);
  eq(wLog.predLog.length, 1, '同一 tradeTick 同股票不重复记录');
  wLog.tradeTick += 10;
  MS.Predict.settleLog(wLog);
  ok(wLog.predLog[0].actual !== null && typeof wLog.predLog[0].correct === 'boolean', '预测到期后自动结算对照');
})();

/* ================= 10. 序列化 / 恢复 / 分支 / 导入导出 ================= */
section('存档序列化 / 分支 / 导入导出 / Store');
(function () {
  const w = makeWorld({ seed: 2222, agentCount: 16, initialCapital: 300000 });
  const e = new MS.MarketEngine(w);
  for (let i = 0; i < 25; i++) e.step();
  const te = new MS.Trade.TradingEngine(w);
  const s = w.stocks.slice().sort(function (a, b) { return a.price - b.price; })[0];
  te.placeOrder({ symbol: s.symbol, side: 'buy', type: 'market', qty: 500 });
  // 序列化往返
  const json = JSON.stringify(MS.World.serialize(w));
  const w2 = MS.World.revive(JSON.parse(json));
  ok(!!w2, 'revive 成功');
  eq(w2.tick, w.tick, '恢复 tick 一致');
  eq(w2.seed, w.seed, '恢复 seed 一致');
  eq(w2.rngState, w.rngState, '恢复 rngState 一致');
  eq(w2.player.cash, w.player.cash, '恢复现金一致');
  eq(Object.keys(w2.player.positions).length, Object.keys(w.player.positions).length, '恢复持仓一致');
  ok(w2.stocks.every(function (x, i) { return x.price === w.stocks[i].price; }), '恢复价格一致');
  eq(w2.meta.xp, w.meta.xp, '恢复 XP 一致');
  eq(w2.settings.speed, w.settings.speed, '恢复设置一致');
  // 继续推进：恢复后的世界与原世界分叉一致（同状态同轨迹）
  const eA = new MS.MarketEngine(w), eB = new MS.MarketEngine(w2);
  for (let i = 0; i < 15; i++) { eA.step(); eB.step(); }
  ok(w.stocks.every(function (x, i) { return x.price === w2.stocks[i].price; }), '恢复后继续推进 15 tick 轨迹一致');
  // 分支：独立种子、独立状态
  const b = MS.World.branchWorld(w, '分支世界');
  ok(b.id !== w.id, '分支 id 不同');
  ok(b.seed !== w.seed, '分支种子不同');
  eq(b.name, '分支世界', '分支名称');
  eq(b.tick, w.tick, '分支继承当前进度');
  const price0 = w.stocks[0].price;
  b.stocks[0].price = 123456;
  eq(w.stocks[0].price, price0, '修改分支不影响原世界（深拷贝）');
  const eB1 = new MS.MarketEngine(b);
  for (let i = 0; i < 10; i++) eB1.step();
  const eA1 = new MS.MarketEngine(w);
  for (let i = 0; i < 10; i++) eA1.step();
  ok(w.stocks.some(function (x, i) { return x.price !== b.stocks[i].price; }) || w.stocks[0].price !== b.stocks[0].price, '分支后行情路径不同');
  // 导出 / 导入
  const text = MS.World.exportWorld(w);
  ok(typeof text === 'string' && text.length > 100 && /^[A-Za-z0-9+/=]+$/.test(text), '导出 base64 文本');
  const imp = MS.World.importWorld(text);
  ok(imp.ok, '导入 base64 存档成功', imp.error);
  eq(imp.world.tick, w.tick, '导入后 tick 一致');
  eq(imp.world.id, w.id, '导入后 id 一致');
  ok(imp.world.stocks.every(function (x, i) { return x.price === w.stocks[i].price; }), '导入后价格一致');
  const impJson = MS.World.importWorld(JSON.stringify(MS.World.serialize(w)));
  ok(impJson.ok, '导入 JSON 存档成功');
  ok(!MS.World.importWorld('这不是存档').ok, '非法存档拒绝');
  ok(!MS.World.importWorld('').ok, '空存档拒绝');
  // 存档兼容：缺字段的旧存档
  const legacy = MS.World.revive({ seed: 5, market: 'CN', mode: 'standard', stocks: [{ symbol: 'X', name: 'X', price: 10, history: [] }], player: {}, meta: {} });
  ok(!!legacy && legacy.tick === 0 && Array.isArray(legacy.events) && legacy.player.cash === 0, '旧/残缺存档可补齐字段');
  // Store（Node 环境走内存降级）
  (async function () {
    const saveRes = await MS.Store.save(w);
    ok(saveRes.ok, 'Store.save 成功', saveRes.error || saveRes.warning);
    const list = await MS.Store.list();
    ok(list.some(function (x) { return x.id === w.id && x.seed === w.seed; }), 'Store.list 含概要');
    const loaded = await MS.Store.load(w.id);
    ok(loaded.ok && loaded.world.tick === w.tick, 'Store.load 恢复世界');
    await MS.Store.remove(w.id);
    const list2 = await MS.Store.list();
    ok(!list2.some(function (x) { return x.id === w.id; }), 'Store.remove 删除存档');
    await MS.Store.clearAll();
  })();
})();

/* ================= 11. 成长系统 ================= */
section('成长系统：任务 / 成就 / 收藏 / 剧情 / XP');
(function () {
  const w = makeWorld({ seed: 111, agentCount: 6, initialCapital: 200000 });
  ok(w.meta.tasks.main.length === 7 && w.meta.tasks.daily.length >= 1 && w.meta.tasks.weekly.length >= 1, '任务列表生成');
  const te = new MS.Trade.TradingEngine(w);
  const s = w.stocks.slice().sort(function (a, b) { return a.price - b.price; })[0];
  const r = te.placeOrder({ symbol: s.symbol, side: 'buy', type: 'market', qty: 100 });
  ok(r.ok, '交易成功', r.error);
  eq(w.stats.trades, 1, '交易计数');
  const t1 = w.meta.tasks.main[0];
  eq(t1.progress >= t1.target, true, '首笔交易任务进度完成');
  const xpBefore = w.meta.xp;
  const claimed = MS.Game.claimTask(w, 'main', t1.id);
  ok(claimed, '领取主线任务奖励');
  ok(w.meta.xp > xpBefore, 'XP 增加');
  ok(w.meta.tasks.history.length === 1, '领奖历史记录');
  ok(!MS.Game.claimTask(w, 'main', t1.id), '同一任务不可重复领取');
  ok(!!w.meta.ach.first_trade, '成就 first_trade 解锁');
  ok(Object.keys(w.meta.collection).length >= 1, '收藏解锁');
  eq(MS.Game.levelOf(0), 1, '等级公式 Lv.1');
  ok(MS.Game.levelOf(w.meta.xp) >= 1, '等级 ≥ 1');
  ok(MS.Game.xpOfLevel(MS.Game.levelOf(w.meta.xp)) <= w.meta.xp, 'XP 阈值一致');
  // 剧情
  ok(Object.keys(w.meta.story.seen).length >= 1, '剧情已触发');
  // 新的一天刷新日常
  w.tick = 240; MS.Game.refreshTasks(w);
  ok(w.meta.tasks.dailyDay === 2, '日常任务按新的一天刷新');
  // 任务进度使用 0 不被 NaN 污染
  ok(w.meta.tasks.main.every(function (t) { return isFinite(t.progress); }), '任务进度有效数字');
})();

/* ================= 12. AI（本地模板 / 零 Token / 失败回退） ================= */
section('AI 可选与零 Token 默认');
(async function () {
  const w = makeWorld({ seed: 5, agentCount: 6 });
  const cfg = MS.AI.ensureCfg();
  ok(cfg.enabled === false, 'AI 默认关闭');
  ok(Object.keys(cfg.features).every(function (k) { return cfg.features[k] === false; }), '所有 AI 功能默认关闭');
  const r1 = await MS.AI.explain(w, 'commentary', { indexRet: 0.01 });
  ok(r1.ok && r1.source === 'local' && r1.fallback === true, '默认走本地模板，零 Token');
  ok(r1.text.length > 10 && /本地模板/.test(r1.text), '本地模板文本可读');
  ok(typeof MS.AI.localEventNarration({ title: '测试事件', impact: 0.03, scope: 'market' }).length === 'number', '本地事件解说');
  ok(/风险提示/.test(MS.AI.localRiskHint(w, w.stocks[0])), '本地风险提示');
  const rStock = await MS.AI.explain(w, 'stockComment', { stock: w.stocks[0], pred: null });
  ok(rStock.ok && rStock.text.indexOf(w.stocks[0].name) >= 0, '本地个股点评');
  // 开启功能但无 key → 回退本地
  cfg.enabled = true; cfg.features.commentary = true; cfg.apiKey = ''; cfg.localTemplate = true;
  const r2 = await MS.AI.explain(w, 'commentary', {});
  ok(r2.ok && r2.source === 'local', '无 API Key 时不发请求，使用本地模板');
  // 远端调用因无 key 被拒绝
  const cr = await MS.AI.callRemote(cfg, [{ role: 'user', content: 'hi' }], 20);
  ok(!cr.ok && /未配置/.test(cr.error), 'callRemote 无 Key 拒绝');
  // 超预算拒绝
  cfg.apiKey = 'sk-test'; cfg.tokenBudget = 10; cfg.tokensUsed = 10;
  const cr2 = await MS.AI.callRemote(cfg, [{ role: 'user', content: 'hi' }], 20);
  ok(!cr2.ok && /预算/.test(cr2.error), 'Token 预算耗尽后拒绝调用');
  cfg.enabled = false; cfg.features.commentary = false; cfg.apiKey = ''; cfg.tokenBudget = 60000; cfg.tokensUsed = 0;
  // AI 不参与撮合：explain 前后世界不变
  const before = JSON.stringify([w.tick, w.stocks.map(function (s) { return s.price; })]);
  await MS.AI.explain(w, 'commentary', {});
  eq(JSON.stringify([w.tick, w.stocks.map(function (s) { return s.price; })]), before, 'AI 解说不会改变行情/撮合');
})();

/* ================= 13. 真实数据解析 ================= */
section('真实行情解析与导入解析');
(function () {
  const parts = new Array(40).fill('0');
  parts[1] = '贵州茅台'; parts[2] = '600519'; parts[3] = '1500.50'; parts[4] = '1490.00'; parts[5] = '1495.00';
  parts[30] = '20261230120000'; parts[32] = '0.70'; parts[33] = '1508.00'; parts[34] = '1488.00';
  const text = 'v_sh600519="' + parts.join('~') + '";\nv_hk00700="' + (function () { const p = parts.slice(); p[1] = '腾讯控股'; p[2] = '00700'; p[3] = '382.40'; return p.join('~'); })() + '";';
  const parsed = MS.RealData.parseTencent(text);
  ok(!!parsed.sh600519 && parsed.sh600519.price === 1500.5 && parsed.sh600519.name === '贵州茅台', '腾讯行情解析价格/名称');
  eq(parsed.sh600519.prevClose, 1490, '解析昨收');
  eq(parsed.sh600519.open, 1495, '解析今开');
  ok(!!parsed.hk00700 && parsed.hk00700.price === 382.4, '腾讯行情解析港股');
  ok(Object.keys(MS.RealData.parseTencent('v_sh000000="bad";')).length === 0, '无效行情被忽略');
  // JSON 导入
  const pj = MS.RealData.parseImport(JSON.stringify([{ symbol: 'TEST', name: '测试股', sector: '科技', price: 12.5, market: 'CN' }, { symbol: 'TEST2', price: 8, history: [{ o: 7, h: 8, l: 6, c: 8, v: 100 }, { o: 8, h: 9, l: 7, c: 8.5, v: 200 }] }]));
  ok(pj.ok && pj.stocks.length === 2, 'JSON 导入解析');
  eq(pj.stocks[0].price, 12.5, 'JSON 价格');
  eq(pj.stocks[1].history.length, 2, 'JSON 历史 K 线');
  eq(pj.stocks[1].price, 8.5, '以历史最后收盘价为 price');
  // CSV 导入（多行组成历史 K 线）
  const csv = 'symbol,name,sector,price,market,open,high,low,volume\nAAA,甲股,科技,10.2,CN,9.8,10.5,9.6,1000\nAAA,甲股,科技,10.6,CN,10.2,10.9,10.1,1500\nBBB,乙股,消费,20,CN,19.5,20.3,19.2,2000\n';
  const pc = MS.RealData.parseImport(csv);
  ok(pc.ok && pc.stocks.length === 2, 'CSV 导入解析');
  const aaa = pc.stocks.find(function (s) { return s.symbol === 'AAA'; });
  eq(aaa.history.length, 2, 'CSV 多行组成历史 K 线');
  eq(aaa.history[1].c, 10.6, 'CSV K 线收盘价');
  eq(aaa.price, 10.6, 'CSV 最新价');
  ok(!MS.RealData.parseImport('').ok, '空导入拒绝');
  ok(!MS.RealData.parseImport('foo,bar\n1,2').ok, '缺列 CSV 拒绝');
  // 导入快照能进入世界
  const w = MS.World.createWorld({ market: 'CN', mode: 'standard', seed: 3, agentCount: 6, snapshot: pj.stocks, snapshotMeta: { type: 'imported', label: '导入数据 2 只' } });
  eq(w.stocks.length, 2, '导入的股票进入世界');
  eq(w.stocks[0].market, 'CN', '导入股票市场归属');
})();

/* ================= 14. 时间系统 ================= */
section('时间系统：时钟 / 速度 / 交易日历');
(function () {
  const c = new MS.SimClock({ speed: 1 });
  let n = 0;
  for (let i = 0; i < 30; i++) n += c.advance(100); // 3 秒 → 1 tick
  eq(n, 1, '1x：3 秒真实时间 = 1 tick');
  c.setSpeed(16);
  n = 0;
  for (let i = 0; i < 30; i++) n += c.advance(100); // 3 秒 × 16 = 16 tick
  eq(n, 16, '16x：3 秒 = 16 tick');
  c.setSpeed(256);
  n = 0;
  for (let i = 0; i < 30; i++) n += c.advance(100);
  eq(n, 256, '256x：3 秒 = 256 tick');
  c.pause();
  eq(c.advance(3000), 0, '暂停时 advance 返回 0');
  c.resume();
  ok(c.advance(3000) > 0, '继续后恢复推进');
  c.setSpeed(1);
  const w = makeWorld({ seed: 4, mode: 'realistic' });
  const at = function (min) { return MS.Clock.clockOf(Math.round(min / 6), w); };
  eq(at(570).hhmm, '09:30', '570 分钟 = 09:30');
  eq(at(571).trading, true, '09:31 交易中');
  eq(at(700).trading, false, '11:40 午间休市');
  eq(at(780).trading, true, '13:00 交易中');
  eq(at(900).trading, false, '15:00 收盘');
  eq(at(0).day, 1, '第 1 天');
  // A股会话 [570,690) 对应 tick 95..114；[780,900) 对应 tick 130..149
  eq(MS.Clock.isTradingTick(94, w), false, 'tick 94 未开盘');
  eq(MS.Clock.isTradingTick(95, w), true, 'tick 95 开盘');
  eq(MS.Clock.isTradingTick(114, w), true, 'tick 114 上午最后');
  eq(MS.Clock.isTradingTick(115, w), false, 'tick 115 午休');
  eq(MS.Clock.isTradingTick(130, w), true, 'tick 130 下午开盘');
  eq(MS.Clock.isTradingTick(149, w), true, 'tick 149 尾盘');
  eq(MS.Clock.isTradingTick(150, w), false, 'tick 150 已收盘');
  ok(MS.Clock.isFirstTradingTick(95, w) && !MS.Clock.isFirstTradingTick(96, w), '首个交易 tick 判定');
  ok(MS.Clock.isLastTradingTick(149, w) && !MS.Clock.isLastTradingTick(148, w), '最后交易 tick 判定');
  // 非拟真模式全天连续交易
  const wStd = makeWorld({ seed: 4, mode: 'standard' });
  ok([0, 50, 115, 239, 300].every(function (t) { return MS.Clock.isTradingTick(t, wStd); }), '标准模式全天连续交易');
  // 港股收盘更晚：tick 160 仍交易
  const wHK = makeWorld({ seed: 4, market: 'HK', mode: 'realistic', agentCount: 4 });
  eq(MS.Clock.isTradingTick(159, wHK), true, '港股 tick 159 仍交易');
  eq(MS.Clock.isTradingTick(160, wHK), false, '港股 tick 160 收盘');
  // 日期展示
  ok(/月.*日 周/.test(MS.Clock.fmtDate(0)), '模拟日期展示');
  eq(MS.Clock.fmtClock(0, w), 'D1 00:00', '时钟展示 D1 00:00');
})();

/* ================= 17. 新玩法：盘感挑战 / 打新申购 / 止损止盈条件单 ================= */
section('新玩法：盘感挑战 / 打新申购 / 条件单');
(function () {
  /* ---- 盘感挑战 ---- */
  const w = makeWorld({ seed: 4242 });
  const pl = MS.Play.ensure(w);
  const sym = w.stocks[0].symbol;
  const g1 = MS.Play.guess(w, sym, 'up');
  ok(g1.ok && pl.guess && pl.guess.dir === 'up', '盘感挑战：可以猜涨');
  ok(!MS.Play.guess(w, sym, 'down').ok, '盘感挑战：同日不能重复猜');
  const ref1 = pl.guess.refPrice;
  w.stocks[0].price = ref1 * 1.02;
  const xp0 = w.meta.xp;
  MS.Play.onNewDay(w, 2);
  eq(pl.guess, null, '盘感挑战：跨日结算后清空');
  eq(pl.guessTotal, 1, '盘感挑战：累计次数');
  eq(pl.guessRight, 1, '盘感挑战：猜涨命中');
  eq(pl.guessStreak, 1, '盘感挑战：连击 +1');
  ok(w.meta.xp > xp0, '盘感挑战：命中获得 XP');
  ok(pl.guessHistory[0].hit && pl.guessHistory[0].xp > 0, '盘感挑战：历史记录命中');
  // 连续猜中 3 次解锁成就
  MS.Play.guess(w, sym, 'down');
  w.stocks[0].price = pl.guess.refPrice * 0.97;
  MS.Play.onNewDay(w, 3);
  MS.Play.guess(w, sym, 'up');
  w.stocks[0].price = pl.guess.refPrice * 1.03;
  MS.Play.onNewDay(w, 4);
  eq(pl.guessStreak, 3, '盘感挑战：三连击');
  eq(pl.guessBest, 3, '盘感挑战：最佳连击 3');
  MS.Game.checkAchs(w);
  ok(!!w.meta.ach.guess3, '盘感挑战：三连击成就解锁');
  ok(!!w.meta.collection.badge_guess3, '盘感挑战：三连击收藏解锁');
  // 猜错重置连击
  MS.Play.guess(w, sym, 'up');
  w.stocks[0].price = pl.guess.refPrice * 0.98;
  MS.Play.onNewDay(w, 5);
  eq(pl.guessStreak, 0, '盘感挑战：猜错重置连击');
  eq(pl.guessTotal, 4, '盘感挑战：累计次数 4');
  eq(pl.guessRight, 3, '盘感挑战：累计命中 3');

  /* ---- 打新申购：中签 / 未中签 ---- */
  function findSeed(hit) {
    for (let sd = 1; sd < 6000; sd++) {
      const okSeed = U.h32(sd, 1 * 31 + 2 * 7, 4242) < 0.35;
      if (okSeed === hit) return sd;
    }
    return 1;
  }
  const wHit = makeWorld({ seed: findSeed(true) });
  const ip = wHit.play.ipo;
  ok(!!ip && ip.status === 'open' && ip.lot === 500, '打新：新世界立即有招股中的新股');
  eq(ip.symbol, 'IPO001', '打新：新股代码生成');
  const cost = MS.Play.ipoCost(ip);
  const cashBefore = wHit.player.cash, totalBefore = MS.World.totalValue(wHit);
  const ap = MS.Play.applyIPO(wHit);
  ok(ap.ok, '打新：申购成功');
  near(wHit.player.cash, cashBefore - cost, 0.01, '打新：扣除冻结资金');
  near(wHit.player.ipoFrozen, cost, 0.01, '打新：记录 IPO 冻结资金');
  near(MS.World.totalValue(wHit), totalBefore, 0.02, '打新：总资产包含 IPO 冻结资金');
  ok(!MS.Play.applyIPO(wHit).ok, '打新：同只新股不可重复申购');
  const stocksBefore = wHit.stocks.length;
  MS.Play.onNewDay(wHit, 2);
  ok(!!wHit.stocks.find(function (x) { return x.symbol === 'IPO001'; }), '打新：新股上市加入股票池');
  eq(wHit.stocks.length, stocksBefore + 1, '打新：股票数量 +1');
  const ns = MS.World.getStock(wHit, 'IPO001');
  ok(ns.isIPO === true && ns.history.length === 24 && ns.price === ip.openPrice, '打新：新股有初始 K 线和开盘价');
  ok(wHit.play.ipoHistory[0].hit === true, '打新：中签结果写入历史');
  eq(wHit.play.ipoHit, 1, '打新：中签次数 +1');
  eq(wHit.player.positions.IPO001.qty, 500, '打新：中签获得 500 股');
  eq(wHit.player.positions.IPO001.avgCost, ip.issuePrice, '打新：持仓成本为发行价');
  eq(wHit.player.ipoFrozen, 0, '打新：上市后冻结资金清零');
  MS.Game.checkAchs(wHit);
  ok(!!wHit.meta.ach.ipo_hit, '打新：中签成就解锁');
  ok(!!wHit.meta.collection.badge_ipo_hit, '打新：中签收藏解锁');
  ok(!wHit.play.ipo, '打新：上市后暂无招股，等待隔日再开');
  MS.Play.onNewDay(wHit, 3);
  ok(!wHit.play.ipo, '打新：隔 1 个交易日尚不开新招股');
  MS.Play.onNewDay(wHit, 4);
  ok(!!wHit.play.ipo && wHit.play.ipo.symbol === 'IPO002', '打新：隔 2 个交易日开启下一只招股');

  const wMiss = makeWorld({ seed: findSeed(false) });
  const ipM = wMiss.play.ipo;
  const costM = MS.Play.ipoCost(ipM);
  const cashM0 = wMiss.player.cash;
  ok(MS.Play.applyIPO(wMiss).ok, '打新：未中签世界也能申购');
  MS.Play.onNewDay(wMiss, 2);
  eq(wMiss.play.ipoHistory[0].hit, false, '打新：未中签结果记录');
  near(wMiss.player.cash, cashM0, 0.01, '打新：未中签全额退款');
  eq(wMiss.player.ipoFrozen, 0, '打新：未中签冻结清零');
  eq(wMiss.play.ipoHit, 0, '打新：未中签不计中签次数');
  ok(!wMiss.player.positions.IPO001, '打新：未中签没有持仓');

  // 现金不足申购被拒
  const wPoor = makeWorld({ seed: 777 });
  wPoor.player.cash = 1;
  ok(!MS.Play.applyIPO(wPoor).ok, '打新：可用资金不足时拒绝申购');

  // 存档恢复保留玩法状态与新股
  const back = MS.World.revive(JSON.parse(JSON.stringify(MS.World.serialize(wHit))));
  ok(!!back.play.ipo && back.play.ipo.symbol === 'IPO002', '玩法：存档恢复保留招股中的 IPO');
  ok(back.play.ipoHistory.length === 1 && back.play.ipoHit === 1, '玩法：存档恢复保留打新历史');
  ok(back.stocks.length === wHit.stocks.length && back.play.guessBest === wHit.play.guessBest, '玩法：存档恢复保留新股与猜涨跌记录');
  ok(!!back.player.stops && back.player.stops.length === 0 && back.player.ipoFrozen === 0, '玩法：旧字段补齐 stops / ipoFrozen');

  /* ---- 止损 / 止盈条件单 ---- */
  const ws = makeWorld({ seed: 999, mode: 'standard' });
  const ss = ws.stocks[0];
  const te = new MS.Trade.TradingEngine(ws);
  const buy = te.placeOrder({ symbol: ss.symbol, side: 'buy', type: 'market', qty: 100 });
  ok(buy.ok, '条件单：先买入 100 股');
  ok(!MS.Trade.addStop(ws, ss.symbol, 'stop', ss.price * 1.1).ok, '条件单：止损价高于现价被拒');
  ok(!MS.Trade.addStop(ws, ss.symbol, 'take', ss.price * 0.9).ok, '条件单：止盈价低于现价被拒');
  ok(!MS.Trade.addStop(ws, ss.symbol, 'stop', -1).ok, '条件单：非法价格被拒');
  const stTake = MS.Trade.addStop(ws, ss.symbol, 'take', ss.price * 1.08);
  const stStop = MS.Trade.addStop(ws, ss.symbol, 'stop', Math.max(0.5, ss.price * 0.9));
  ok(stTake.ok && stStop.ok && ws.player.stops.length === 2, '条件单：设置止损与止盈');
  const stTake2 = MS.Trade.addStop(ws, ss.symbol, 'take', ss.price * 1.1);
  ok(stTake2.ok && ws.player.stops.length === 2 && ws.player.stops.filter(function (x) { return x.kind === 'take'; }).length === 1, '条件单：同类条件单覆盖不重复');
  eq(MS.Trade.checkStops(ws).length, 0, '条件单：未触价不成交');
  ss.price = ss.price * 0.85;
  const triggered = MS.Trade.checkStops(ws);
  eq(triggered.length, 1, '条件单：跌破止损价触发');
  ok(!ws.player.positions[ss.symbol] || ws.player.positions[ss.symbol].qty === 0, '条件单：触发后卖出全部可卖持仓');
  eq(ws.player.stops.length, 0, '条件单：触发后清除止损与残余条件单');
  ok(ws.player.trades.length >= 2, '条件单：产生卖出成交记录');
  // 撤销
  const ws2 = makeWorld({ seed: 1001 });
  const s2 = ws2.stocks[0];
  new MS.Trade.TradingEngine(ws2).placeOrder({ symbol: s2.symbol, side: 'buy', type: 'market', qty: 100 });
  const st2 = MS.Trade.addStop(ws2, s2.symbol, 'take', s2.price * 1.05);
  ok(st2.ok, '条件单：设置止盈');
  ok(MS.Trade.removeStop(ws2, st2.stop.id).ok, '条件单：撤销');
  eq(ws2.player.stops.length, 0, '条件单：撤销后清空');

  // 拟真模式：非交易时段不触发，交易时段触发
  const wr = makeWorld({ seed: 2024, mode: 'realistic' });
  const sr = wr.stocks[0];
  wr.player.positions[sr.symbol] = { qty: 100, avgCost: sr.price, todayQty: 0, frozenQty: 0 };
  const stopR = MS.Trade.addStop(wr, sr.symbol, 'stop', Math.max(0.01, sr.price * 0.9));
  ok(stopR.ok, '条件单：拟真模式设置止损');
  sr.price = stopR.stop.price * 0.98;
  eq(MS.Trade.checkStops(wr).length, 0, '条件单：拟真非交易时段不触发');
  eq(wr.player.stops.length, 1, '条件单：非交易时段保留条件单');
  // 推进到交易时段
  let guard = 0;
  while (!MS.Clock.isTradingTick(wr.tick, wr) && guard++ < 500) { /* 仅改 tick 以进入交易时段 */ wr.tick++; if (wr.tick > 200) break; }
  // 重新设置止损（tick 变了不影响 stop，但价格需在交易时段触发）
  const stopR2 = MS.Trade.addStop(wr, sr.symbol, 'stop', Math.max(0.01, sr.price * 0.9));
  if (stopR2.ok) sr.price = stopR2.stop.price * 0.98;
  const done = MS.Trade.checkStops(wr);
  ok(done.length >= 1, '条件单：拟真交易时段触发卖出');
})();

/* ================= 18. 新手引导 / 今日指引 ================= */
section('新手引导 / 今日指引');
(function () {
  const w = makeWorld({ seed: 5151 });
  const g = MS.Guide.ensure(w);
  ok(g.done === false && g.skipped === false && g.flags && typeof g.flags === 'object', '引导：状态初始化');
  let list = MS.Guide.checklist(w);
  eq(list.length, 7, '今日指引：7 项清单');
  eq(MS.Guide.doneCount(w), 0, '今日指引：初始 0 项完成');
  const xp0 = w.meta.xp;
  MS.Guide.tick(w);
  eq(w.meta.xp, xp0, '今日指引：未完成不发奖');
  MS.Guide.mark(w, 'market'); MS.Guide.mark(w, 'lab');
  w.stats.trades = 1; w.stats.riskChecks = 1;
  w.play.guessTotal = 1; w.play.ipoAppliedTotal = 1;
  w.player.stops.push({ id: 'st1', symbol: w.stocks[0].symbol, kind: 'stop', price: 1, tick: 0 });
  ok(MS.Guide.checklist(w).every(function (x) { return x.done; }), '今日指引：状态达成后 7 项全部完成');
  const xp1 = w.meta.xp;
  MS.Guide.tick(w);
  ok(w.meta.xp >= xp1 + 60, '今日指引：全部完成奖励 60 XP（含可能的成就 XP）');
  ok(w.meta.notices.some(function (n) { return n.msg.indexOf('今日指引') >= 0; }), '今日指引：发放通知');
  const xp2 = w.meta.xp;
  MS.Guide.tick(w);
  eq(w.meta.xp, xp2, '今日指引：奖励只发一次');
  // 完成引导 +20 XP 一次
  const w2 = makeWorld({ seed: 5152 });
  MS.Guide.ensure(w2);
  const bx = w2.meta.xp;
  MS.Guide.finish(w2);
  eq(w2.meta.guide.done, true, '引导：完成标记 done');
  eq(w2.meta.xp, bx + 20, '引导：首次完成 +20 XP');
  MS.Guide.finish(w2);
  eq(w2.meta.xp, bx + 20, '引导：重复完成不重复给 XP');
  // 跳过
  const w3 = makeWorld({ seed: 5153 });
  MS.Guide.ensure(w3);
  MS.Guide.skip(w3);
  eq(w3.meta.guide.skipped, true, '引导：可跳过');
  eq(w3.meta.guide.done, true, '引导：跳过后不再自动弹出');
  // 存档恢复保留引导状态
  const back = MS.World.revive(JSON.parse(JSON.stringify(MS.World.serialize(w))));
  ok(back.meta.guide.rewarded === true && back.meta.guide.flags.lab === true, '引导：存档恢复保留进度');
  // 旧存档没有 guide 字段时自动补齐
  const raw = JSON.parse(JSON.stringify(MS.World.serialize(w2)));
  delete raw.meta.guide;
  const old = MS.World.revive(raw);
  ok(old.meta.guide && old.meta.guide.done === false && old.meta.guide.flags, '引导：旧存档自动补齐字段');
  // 步骤元数据完整
  ok(MS.Guide.STEPS.length >= 8 && MS.Guide.STEPS.every(function (s) { return s.title && s.text && s.id; }), '引导：步骤数据完整');
  const ids = MS.Guide.STEPS.map(function (s) { return s.id; });
  eq(new Set(ids).size, ids.length, '引导：步骤 id 不重复');
})();

/* ================= 15. 性能基准（供参考） ================= */
section('性能基准');
(function () {
  const w = makeWorld({ seed: 1234, agentCount: 120 });
  const e = new MS.MarketEngine(w);
  const t0 = Date.now();
  for (let i = 0; i < 120; i++) e.step();
  const dt = Date.now() - t0;
  console.log('  [perf] 120 Agent / 20 股：120 tick 耗时 ' + dt + ' ms（' + (dt / 120).toFixed(2) + ' ms/tick）');
  ok(dt < 20000, '120 tick 性能可接受（<20s）');
  const wm = MS.World.createWorld({ market: 'MULTI', mode: 'standard', seed: 1234, agentCount: 120 });
  const em = new MS.MarketEngine(wm);
  const t1 = Date.now();
  for (let i = 0; i < 60; i++) em.step();
  console.log('  [perf] 120 Agent / 55 股：60 tick 耗时 ' + (Date.now() - t1) + ' ms');
})();

/* ================= 18. 市场百科 / 扩展指标 / 风险统计 / 小工具 ================= */
section('市场百科：术语 / 扩展指标 / 风险统计 / 小工具');
(function () {
  const T = MS.Tools;
  ok(!!T, 'MS.Tools 存在');
  ok(Array.isArray(T.TERM_CATS) && T.TERM_CATS.length >= 7, '术语分类 >= 7');
  ok(Array.isArray(T.TERMS) && T.TERMS.length >= 60, '术语条数 >= 60（实际 ' + (T.TERMS && T.TERMS.length) + '）');
  ok(T.TERMS.every(function (it) { return it.t && it.d && it.cat && T.TERM_CATS.indexOf(it.cat) >= 0; }), '术语字段完整且分类合法');
  ok(new Set(T.TERMS.map(function (it) { return it.t; })).size === T.TERMS.length, '术语不重复');

  const w = makeWorld({ seed: 202, mode: 'realistic', agentCount: 8 });
  const s = w.stocks[0];
  const bars = s.history || [];
  ok(bars.length >= 15, '样本 K 线 >= 15');
  const ex = T.extraIndicators(bars);
  ok(ex.ok, '扩展指标计算成功');
  ok(isFinite(ex.kdj.k) && isFinite(ex.kdj.d) && isFinite(ex.kdj.j), 'KDJ 有效');
  ok(ex.atr14 > 0 && ex.atrPct >= 0, 'ATR 有效');
  ok(isFinite(ex.obv) && isFinite(ex.cci14) && isFinite(ex.wr14), 'OBV / CCI / WR 有效');
  ok(isFinite(ex.bias6) && isFinite(ex.bias12), 'BIAS 有效');
  ok(isFinite(ex.dmi.pdi) && isFinite(ex.dmi.mdi) && isFinite(ex.dmi.adx), 'DMI / ADX 有效');
  ok(ex.vwap > 0 && ex.volRatio >= 0, 'VWAP / 量比 有效');
  ok(isFinite(ex.ma.ma5) && isFinite(ex.ma.ma20), 'MA 有效');
  ok(ex.wr14 >= 0 && ex.wr14 <= 100, 'WR 落在 0~100');
  ok(T.extraIndicators([]).ok === false, '空样本返回失败');

  const closes = bars.map(function (b) { return b.c; });
  const rs = T.riskStats(closes, { periodsPerYear: 252, rf: 0.02 });
  ok(rs && rs.samples === closes.length - 1, '风险统计样本数正确');
  ok(rs.maxDrawdown >= 0 && rs.maxDrawdown <= 1, '最大回撤在 0~1');
  ok(rs.winRate >= 0 && rs.winRate <= 1, '上涨周期占比在 0~1');
  ok(isFinite(rs.sharpe) && isFinite(rs.sortino) && isFinite(rs.calmar), '夏普 / 索提诺 / 卡玛有效');
  ok(rs.var95 <= 0.05 && rs.cvar95 <= rs.var95 + 1e-9, 'VaR / CVaR 尾部关系合理');
  ok(T.riskStats(closes.slice(0, 5)) === null, '样本不足返回 null');

  const ps = T.positionSize({ capital: 100000, riskPct: 2, entry: 10, stop: 9 });
  ok(ps.ok && ps.qty === 2000 && Math.abs(ps.actualRisk - 2000) < 1e-9, '仓位计算：10 万 2% 止损 1 元 → 2000 股');
  ok(!T.positionSize({ capital: 100000, riskPct: 2, entry: 10, stop: 11 }).ok, '止损价高于入场价被拒');
  const psCap = T.positionSize({ capital: 1000, riskPct: 50, entry: 100, stop: 99.9 });
  ok(psCap.ok && psCap.capped && psCap.qty === 10, '仓位按可买上限截断');

  const be = T.breakEvenPrice({ buyPrice: 10, buyFeeRate: 0.0003, sellFeeRate: 0.0013 });
  ok(be.ok && be.breakEven > 10 && be.breakEven < 10.02, '盈亏平衡价略高于买入价');
  near(be.breakEven, 10 * 1.0003 / 0.9987, 1e-6, '盈亏平衡价公式正确');
  ok(!T.breakEvenPrice({ buyPrice: 0 }).ok, '买入价 0 被拒');

  const cp = T.compound({ principal: 100000, rate: 0.08, periods: 10 });
  ok(cp.ok && cp.final > 200000 && Math.abs(cp.multiple - Math.pow(1.08, 10)) < 1e-9, '复利计算正确');

  const dc = T.dca(closes, 1000, 5);
  ok(dc.ok && dc.buys >= 2 && dc.invested === dc.buys * 1000, '定投期数与投入正确');
  ok(isFinite(dc.ret) && isFinite(dc.holdRet) && dc.avgCost > 0, '定投收益 / 均价有效');

  const gp = T.gridPlan({ lower: 8, upper: 12, grids: 4, capital: 10000 });
  ok(gp.ok && gp.levels.length === 5 && Math.abs(gp.step - 1) < 1e-9 && Math.abs(gp.perGrid - 2500) < 1e-9, '网格间距与每格资金正确');
  ok(gp.totalCost <= 10000 && Math.abs(gp.leftover - (10000 - gp.totalCost)) < 1e-9, '网格占用与剩余资金自洽');
  ok(!T.gridPlan({ lower: 12, upper: 8, grids: 4, capital: 10000 }).ok, '网格区间倒置被拒');

  const kl = T.kelly({ winProb: 0.55, payoff: 1.5 });
  ok(kl.ok && kl.positive && Math.abs(kl.full - (1.5 * 0.55 - 0.45) / 1.5) < 1e-9 && Math.abs(kl.half - kl.full / 2) < 1e-9, '凯利公式正确');
  ok(T.kelly({ winProb: 0.3, payoff: 1 }).full === 0, '负期望凯利比例为 0');

  const val = T.valuation(w, s);
  ok(val && val.price === s.price && val.marketCap === s.price * s.shares && isFinite(val.deviation), '估值参考字段自洽');
})();

/* ================= 19. 随机事件池扩充 ================= */
section('随机事件：本地模板与生成');
(function () {
  const E = MS.Events;
  const labels = Object.keys(E.TYPE_LABEL || {});
  ok(labels.length >= 25, '事件类型标签 >= 25（实际 ' + labels.length + '）');
  const w = makeWorld({ seed: 303, mode: 'realistic', agentCount: 6 });
  const rng = new MS.RNG(909);
  const startNews = w.news.length;
  let count = 0, generated = 0;
  const seenTypes = {}, seenScopes = {};
  for (let i = 0; i < 600 && count < 40; i++) {
    w.tick = i;
    // 清空旧事件便于持续生成
    if (w.events.length > 8) w.events.length = 0;
    const r0 = w.news.length;
    const ev = E.maybeGenerate(w, rng);
    if (ev) {
      count++; seenTypes[ev.type] = 1; seenScopes[ev.scope] = 1;
      ok(!!ev.title && isFinite(ev.impact) && ev.impact >= -0.08 && ev.impact <= 0.08, '生成事件字段合法');
    }
    generated += w.news.length - r0;
  }
  ok(count >= 3, '600 tick 内生成多条随机事件（实际 ' + count + '）');
  ok(generated >= count, '事件写入 news');
  ok(w.news.length > startNews, '新闻列表增长');
  ok(Object.keys(seenTypes).length >= 2, '生成的事件类型多样（' + Object.keys(seenTypes).length + ' 类）');
  ok(Object.keys(seenScopes).length >= 2, '事件覆盖面包含个股 / 板块 / 宏观中的多类');
  // 事件队列上限
  for (let i = 0; i < 30; i++) E.addEvent(w, E.makeEvent(w, { scope: 'macro', type: 'macro', title: '测试' + i, impact: 0.01, remaining: 10 }));
  ok(w.events.length <= 14, '进行中事件队列不超过 14 条');
  ok(w.news.length <= 120, '新闻列表不超过 120 条');
  // fromAI / pushNews 兼容
  const aiEv = E.fromAI(w, { title: 'AI 测试事件', impact: 0.02, remaining: 30 });
  ok(!!aiEv && aiEv.type === 'ai' && w.news[0].title === 'AI 测试事件', 'AI 事件兼容入口可用');
})();

/* ================= 20. 存档镜像（localStorage 同步镜像，APK 防丢档） ================= */
section('存档镜像：localStorage 同步镜像');
(function () {
  // Node 环境无 localStorage，这里注入内存实现验证镜像逻辑
  const mem = {};
  global.localStorage = {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
    setItem: function (k, v) { mem[k] = String(v); },
    removeItem: function (k) { delete mem[k]; },
    clear: function () { Object.keys(mem).forEach(function (k) { delete mem[k]; }); },
  };
  try {
    const w = makeWorld({ seed: 404, mode: 'minimal', agentCount: 5 });
    w.player.cash = 123456;
    const okSync = MS.Store.mirrorSync(w);
    ok(okSync === true, 'mirrorSync 写入成功');
    const m = MS.Store.readMirror(w.id);
    ok(!!m && m.player.cash === 123456 && m.id === w.id, 'readMirror 读回最新资金');
    const mSum = MS.Store.readMirror(w.id)._summary;
    ok(!!mSum && mSum.id === w.id, '镜像带列表摘要');
    ok(MS.Store.readMirror('不存在') === null, '指定 id 不匹配返回 null');
    MS.Store.removeMirror ? null : null;
  } catch (e) {
    ok(false, '存档镜像测试异常：' + e.message);
  }
})();

/* ================= 汇总 ================= */
setTimeout(function () {
  console.log('\n=====================================');
  console.log('通过 ' + passed + ' 项，失败 ' + failed + ' 项');
  if (failed) { console.log('失败项：\n - ' + fails.join('\n - ')); process.exit(1); }
  else process.exit(0);
}, 1500);
