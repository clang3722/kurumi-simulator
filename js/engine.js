/* engine.js — 市场引擎：宏观因子、板块联动、Agent 资金流、事件、情绪、指数、K线、订单撮合、涨跌停/停牌/交易日历 */
(function (root) {
  'use strict';
  const MS = root.MS = root.MS || {};
  const U = MS.util;
  const TICKS_PER_YEAR = 252 * 240;

  class MarketEngine {
    constructor(world) {
      this.world = world;
      this.rng = new MS.RNG(world.seed);
      this.rng.setState(world.rngState || world.seed);
      this.stockMap = new Map();
      world.stocks.forEach(function (s) { this.stockMap.set(s.symbol, s); }, this);
    }
    getStock(sym) { return this.stockMap.get(sym); }

    step() {
      const w = this.world;
      const t = w.tick + 1;
      const trading = MS.Clock.isTradingTick(t, w);
      if (trading) {
        this.stepMacro();
        const flow = this.collectFlows(t);
        if (w.playerFlow && Object.keys(w.playerFlow).length) {
          for (const sym in w.playerFlow) flow[sym] = (flow[sym] || 0) + w.playerFlow[sym];
          w.playerFlow = {};
        }
        let fsum = 0;
        for (const sym in flow) fsum += flow[sym];
        w._lastFlow = fsum;
        this.stepEvents(t);
        this.stepPrices(flow, t);
        this.stepSentiment(t);
        this.stepIndex(t);
        w.tradeTick++;
        this.stepBars(t);
        const opening = MS.Clock.isFirstTradingTick(t, w);
        MS.Trade.processPending(w, opening);
      }
      w.tick = t;
      w.rngState = this.rng.getState();
      if (MS.Clock.isNewDay(t)) this.onNewDay(t);
      if (MS.Predict && MS.Predict.settleLog) MS.Predict.settleLog(w);
      if (MS.Game) { MS.Game.onTick(w); MS.Game.onTickLite(w); }
    }

    stepMacro() {
      const w = this.world;
      w.marketFactor = w.marketFactor * 0.97 + this.rng.normal() * 0.0006;
      for (const sec of w.sectors) sec.factor = sec.factor * 0.98 + this.rng.normal() * 0.0004;
    }

    collectFlows(t) {
      const w = this.world;
      const flow = {};
      const act = w.agentActivity || (w.agentActivity = []);
      for (const agent of w.agents) {
        if (!this.rng.chance(agent.tradeFreq)) continue;
        const pool = agent.watchlist.length ? agent.watchlist : w.stocks.map(function (s) { return s.symbol; });
        for (let i = 0; i < pool.length && i < 12; i++) {
          const sym = pool[i];
          const stock = this.getStock(sym);
          if (!stock) continue;
          if ((stock.haltedUntil || 0) > t) continue;
          const sig = MS.Agents.signal(w, agent, stock);
          if (Math.abs(sig) < 0.35) continue;
          const amount = MS.Agents.orderSize(w, agent, stock, sig);
          if (Math.abs(amount) < 50) continue;
          const filled = MS.Agents.execute(w, agent, stock, amount);
          if (filled !== 0) {
            flow[sym] = (flow[sym] || 0) + filled;
            act.unshift({ t: t, id: agent.id, name: agent.name, type: agent.type, symbol: sym, side: filled > 0 ? 'buy' : 'sell', amount: Math.abs(filled) });
          }
        }
      }
      if (act.length > 40) act.length = 40;
      return flow;
    }

    stepEvents(t) {
      const w = this.world;
      for (const ev of w.events) ev.remaining--;
      const expired = w.events.filter(function (ev) { return ev.remaining <= 0; });
      w.events = w.events.filter(function (ev) { return ev.remaining > 0; });
      const ev = MS.Events.maybeGenerate(w, this.rng);
      if (ev) {
        w.stats.events++;
        if (MS.Game) MS.Game.onEvent(w, ev);
      }
    }

    stepPrices(flow, t) {
      const w = this.world;
      const dtFrac = 1 / TICKS_PER_YEAR;
      const realistic = MS.Data.isRealistic(w);
      const secMap = {};
      for (const sec of w.sectors) secMap[sec.name] = sec;
      // 板块资金净流入（供 UI 展示）
      for (const sec of w.sectors) sec.flow = sec.flow * 0.9;
      for (const s of w.stocks) {
        const f0 = flow[s.symbol] || 0;
        if (f0) {
          const sec = secMap[s.sector];
          if (sec) sec.flow += f0;
        }
        if ((s.haltedUntil || 0) > t) { s.momentum *= 0.8; continue; }
        const flowImpact = U.clamp(f0 / Math.max(1, s.liquidity), -0.05, 0.05);
        let eventImpact = 0;
        for (const ev of w.events) {
          if (ev.remaining <= 0) continue;
          if (ev.scope === 'market') eventImpact += ev.impact * 0.02;
          else if (ev.scope === 'sector' && ev.sectors.indexOf(s.sector) >= 0) eventImpact += ev.impact * 0.03;
          else if (ev.scope === 'stock' && ev.symbols.indexOf(s.symbol) >= 0) eventImpact += ev.impact * 0.06;
        }
        const reversion = s.reversion * Math.log(Math.max(0.01, s.fairValue) / Math.max(0.01, s.price));
        const momentum = s.momentumWeight * s.momentum;
        const macro = s.beta * w.marketFactor;
        const sec = secMap[s.sector];
        const sector = s.sectorWeight * (sec ? sec.factor : 0);
        const drift = reversion + momentum + macro + sector + flowImpact + eventImpact;
        const sigma = s.vol * Math.sqrt(dtFrac) * 2.5;
        const ret = U.clamp(drift + sigma * this.rng.normal(), -0.09, 0.09);
        let np = Math.max(0.01, U.roundPrice(s.price * Math.exp(ret)));
        if (realistic) {
          if (s.limitUp && np > s.limitUp) np = s.limitUp;
          if (s.limitDown && np < s.limitDown) np = s.limitDown;
        }
        s.price = np;
        s.momentum = s.momentum * 0.9 + ret * 0.5;
        s.fairValue *= Math.exp(this.rng.normal() * 0.0005);
        if (s.fairValue < 0.05) s.fairValue = 0.05;
      }
    }

    stepSentiment(t) {
      const w = this.world;
      let sum = 0, n = 0;
      for (const s of w.stocks) {
        if (s.prevClose > 0) { sum += (s.price - s.prevClose) / s.prevClose; n++; }
      }
      const avgRet = n ? sum / n : 0;
      let sent = w.marketSentiment * 0.96 + avgRet * 4;
      for (const ev of w.events) sent += ev.sentiment * 0.004;
      sent += (w.marketFactor || 0) * 0.5;
      w.marketSentiment = U.clamp(sent, -1, 1);
      if (t % 5 === 0) {
        w.sentimentHistory.push({ t: t, v: w.marketSentiment });
        if (w.sentimentHistory.length > 240) w.sentimentHistory.shift();
        const totalLiq = w._totalLiquidity || (w._totalLiquidity = w.stocks.reduce(function (a, s) { return a + s.liquidity; }, 0) || 1);
        w.flowHistory.push({ t: t, v: U.clamp((w._lastFlow || 0) / totalLiq, -1, 1) });
        if (w.flowHistory.length > 240) w.flowHistory.shift();
      }
    }

    stepIndex(t) {
      const w = this.world;
      let sum = 0;
      for (const s of w.stocks) {
        const weight = (s.shares * s.initialPrice) / (w.initialCap || 1);
        sum += (s.price / Math.max(0.0001, s.initialPrice)) * weight;
      }
      w.index.value = 1000 * sum;
      if (t % 5 === 0) {
        w.index.history.push({ t: t, v: w.index.value });
        if (w.index.history.length > 400) w.index.history.shift();
      }
    }

    stepBars(t) {
      const w = this.world;
      const interval = w.barInterval || 10;
      const closeBar = w.tradeTick % interval === 0;
      const symHashBase = 500;
      for (const s of w.stocks) {
        const h = U.strHash(s.symbol);
        const volAdd = Math.round((s.shares || 1e6) / 240 * (0.4 + U.h32(w.seed, h + symHashBase, t) * 1.2));
        let bar = w.currentBars[s.symbol];
        if (!bar) {
          w.currentBars[s.symbol] = { t: w.tradeTick, o: s.price, h: s.price, l: s.price, c: s.price, v: volAdd };
        } else {
          if (s.price > bar.h) bar.h = s.price;
          if (s.price < bar.l) bar.l = s.price;
          bar.c = s.price;
          bar.v += volAdd;
        }
        if (closeBar) {
          const b = w.currentBars[s.symbol];
          b.t = w.tradeTick;
          s.history.push(b);
          if (s.history.length > 320) s.history.shift();
          MS.World.recalcMA(s);
          w.currentBars[s.symbol] = { t: w.tradeTick, o: s.price, h: s.price, l: s.price, c: s.price, v: 0 };
        }
      }
    }

    onNewDay(t) {
      const w = this.world;
      const day = Math.floor(t / MS.TICKS_PER_DAY) + 1;
      if (MS.Data.isRealistic(w)) {
        // 当日有效委托在收盘/跨日时失效
        MS.Trade.cancelAllPending(w, '收盘');
      }
      for (const s of w.stocks) {
        // 新交易日：昨收与涨跌停基准都取上一交易日最后价格
        s.prevClose = s.price;
        s.dayRef = s.price;
        MS.World.computeLimits(w, s);
      }
      MS.Trade.onNewDay(w);
      w.stats.day = day;
      if (MS.Play) MS.Play.onNewDay(w, day);
      if (MS.Game) MS.Game.onDay(w, day);
    }
  }

  MS.MarketEngine = MarketEngine;
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : globalThis));
if (typeof module !== 'undefined' && module.exports) module.exports = (typeof window !== 'undefined' ? window : globalThis).MS;
