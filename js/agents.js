/* agents.js — 市场参与者（Agent-Based Modeling）：9 类独立个体，各有资金/风险/频率/情绪/策略 */
(function (root) {
  'use strict';
  const MS = root.MS = root.MS || {};
  const U = MS.util;

  const TYPES = [
    { type: 'retail', label: '普通散户', weight: 0.36, cap: [2e4, 4e5], freq: [0.05, 0.22], risk: [0.4, 1.0] },
    { type: 'longTerm', label: '长期投资者', weight: 0.09, cap: [2e5, 2e6], freq: [0.01, 0.04], risk: [0.2, 0.5] },
    { type: 'institution', label: '机构资金', weight: 0.10, cap: [2e6, 5e7], freq: [0.02, 0.08], risk: [0.3, 0.7] },
    { type: 'quant', label: '量化交易者', weight: 0.10, cap: [5e5, 1e7], freq: [0.12, 0.4], risk: [0.5, 0.9] },
    { type: 'profTrader', label: '专业交易者', weight: 0.08, cap: [2e5, 3e6], freq: [0.1, 0.3], risk: [0.4, 0.8] },
    { type: 'passive', label: '被动资金', weight: 0.07, cap: [1e6, 2e7], freq: [0.005, 0.02], risk: [0.2, 0.4] },
    { type: 'marketMaker', label: '做市商', weight: 0.08, cap: [1e6, 1e7], freq: [0.25, 0.6], risk: [0.1, 0.3] },
    { type: 'arbitrageur', label: '套利者', weight: 0.07, cap: [3e5, 5e6], freq: [0.12, 0.35], risk: [0.4, 0.8] },
    { type: 'newsTrader', label: '新闻交易者', weight: 0.05, cap: [1e5, 2e6], freq: [0.15, 0.4], risk: [0.4, 0.8] },
  ];
  const LABELS = {};
  TYPES.forEach(function (t) { LABELS[t.type] = t.label; });

  const NAMES_A = ['晨星', '远航', '青禾', '磐石', '长河', '朝露', '松风', '北辰', '南屿', '白泽', '知秋', '望海', '云栖', '栖梧', '临渊'];
  const NAMES_B = ['资本', '基金', '资管', '投资', 'quant', '工作室', '账户', '组合'];

  function createAgents(rng, stocks, count) {
    count = Math.max(5, Math.min(2000, count || 100));
    const agents = [];
    for (let i = 0; i < count; i++) {
      const r = rng.next();
      let acc = 0, spec = TYPES[0];
      for (const t of TYPES) { acc += t.weight; if (r < acc) { spec = t; break; } }
      const cash = rng.float(spec.cap[0], spec.cap[1]) * (count > 300 ? 2 : 1);
      const tradeFreq = rng.float(spec.freq[0], spec.freq[1]);
      const risk = rng.float(spec.risk[0], spec.risk[1]);
      const pool = stocks.slice();
      rng.shuffle(pool);
      const n = Math.min(stocks.length, 3 + Math.floor(rng.next() * Math.min(10, stocks.length)));
      const watchlist = pool.slice(0, n).map(function (s) { return s.symbol; });
      const agent = {
        id: 'a_' + i, type: spec.type, label: spec.label,
        name: rng.pick(NAMES_A) + rng.pick(NAMES_B) + (i % 97),
        cash: cash, holdings: {}, risk: risk,
        emotion: rng.float(0.4, 1.0), confidence: rng.float(0.4, 1.0),
        tradeFreq: tradeFreq, watchlist: watchlist,
        horizon: spec.type === 'longTerm' || spec.type === 'passive' ? 'long' : (spec.type === 'quant' || spec.type === 'arbitrageur' ? 'short' : 'mid'),
        stopLoss: spec.type === 'institution' || spec.type === 'longTerm' ? 0.12 : rng.float(0.04, 0.15),
      };
      // 初始建仓一部分
      if (rng.chance(0.6)) {
        const sym = rng.pick(watchlist);
        const stock = stocks.find(function (s) { return s.symbol === sym; });
        const val = cash * rng.float(0.1, 0.45);
        if (stock && stock.price > 0) {
          agent.holdings[sym] = val / stock.price;
          agent.cash -= val;
        }
      }
      agents.push(agent);
    }
    return agents;
  }

  /* 决策信号：返回 -1..1（正=买入倾向） */
  function signal(world, agent, stock) {
    const m = stock.momentum;
    const fairGap = Math.log(Math.max(0.01, stock.fairValue) / Math.max(0.01, stock.price));
    const sent = world.marketSentiment || 0;
    switch (agent.type) {
      case 'retail': return U.clamp(m * 6 + sent * 0.5 * agent.emotion, -1, 1);
      case 'longTerm': return U.clamp(fairGap * 2.0 * agent.confidence, -0.8, 0.8);
      case 'institution': return U.clamp(fairGap * 1.5, -0.6, 0.6);
      case 'quant': return U.clamp(m * 5 + fairGap * 0.8 - (stock.vol - 0.3) * 0.6, -1, 1);
      case 'profTrader': {
        const ma = stock.maShort || stock.price, maLong = stock.maLong || stock.price;
        const trend = maLong > 0 ? (ma - maLong) / maLong : 0;
        return U.clamp(trend * 22 + m * 2 - fairGap * 0.3, -0.9, 0.9);
      }
      case 'marketMaker': {
        const inv = agent.holdings[stock.symbol] || 0;
        const targetInv = (agent.cash * 0.08) / Math.max(stock.price, 0.01);
        const s = (targetInv - inv) / (targetInv + 1);
        return U.clamp(s * 0.6, -0.4, 0.4);
      }
      case 'passive': return U.clamp(fairGap * 0.4, -0.2, 0.2);
      case 'arbitrageur': return U.clamp(-fairGap * 1.5, -0.8, 0.8);
      case 'newsTrader': {
        let ev = 0;
        for (const e of world.events) {
          if (e.scope === 'stock' && e.symbols.indexOf(stock.symbol) >= 0) ev += e.impact;
          else if (e.scope === 'sector' && e.sectors.indexOf(stock.sector) >= 0) ev += e.impact * 0.6;
          else if (e.scope === 'market') ev += e.impact * 0.3;
        }
        return U.clamp(ev * 8 + sent * 0.3, -1, 1);
      }
      default: return 0;
    }
  }

  /* Agent 下单量：返回正=买入金额，负=卖出金额 */
  function orderSize(world, agent, stock, sig) {
    const pos = agent.holdings[stock.symbol] || 0;
    // 止损：亏损超阈值时强制减仓
    if (pos > 0 && stock.fairValue > 0) {
      const avg = agent.avgCost && agent.avgCost[stock.symbol] ? agent.avgCost[stock.symbol] : stock.price;
      if (stock.price < avg * (1 - agent.stopLoss) && sig > -0.2) sig = -0.8 * agent.risk;
    }
    if (sig > 0) {
      const budget = Math.min(agent.cash * 0.08 * agent.risk, agent.cash * 0.4);
      return budget * sig;
    }
    if (pos <= 0) return 0;
    const value = pos * stock.price;
    return -value * 0.35 * Math.abs(sig);
  }

  /* 执行 Agent 交易，返回对个股的净资金流（正=净买入） */
  function execute(world, agent, stock, amount) {
    if (amount > 0) {
      const cost = Math.min(amount, agent.cash);
      if (cost < 50) return 0;
      const qty = cost / stock.price;
      agent.cash -= cost;
      agent.holdings[stock.symbol] = (agent.holdings[stock.symbol] || 0) + qty;
      return cost;
    }
    const qty = agent.holdings[stock.symbol] || 0;
    if (qty <= 0) return 0;
    const sellQty = Math.min(qty, -amount / stock.price);
    if (sellQty <= 0) return 0;
    const value = sellQty * stock.price;
    agent.holdings[stock.symbol] -= sellQty;
    if (agent.holdings[stock.symbol] < 1e-9) delete agent.holdings[stock.symbol];
    agent.cash += value;
    return -value;
  }

  MS.Agents = { TYPES, LABELS, createAgents, signal, orderSize, execute };
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : globalThis));
if (typeof module !== 'undefined' && module.exports) module.exports = (typeof window !== 'undefined' ? window : globalThis).MS;
