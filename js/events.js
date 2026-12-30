/* events.js — 市场事件调度器：规则 + 概率 + 市场状态 + 随机种子，模板生成，AI 可选增强 */
(function (root) {
  'use strict';
  const MS = root.MS = root.MS || {};
  const U = MS.util;

  const TYPE_LABEL = {
    earnings: '财报', tech: '技术', contract: '订单', rumor: '传闻', policy: '政策', macro: '宏观',
    liquidity: '流动性', flow: '资金', halt: '停牌', ai: 'AI 事件',
  };

  function pushNews(world, ev) {
    const item = Object.assign({ simTime: world.tick, clock: (MS.Clock ? MS.Clock.fmtClock(world.tick, world) : '') }, ev);
    world.news.unshift(item);
    if (world.news.length > 120) world.news.length = 120;
  }

  function makeEvent(world, p) {
    world._evSeq = (world._evSeq || 0) + 1;
    const ev = {
      id: 'ev_' + world.tick + '_' + world._evSeq,
      tick: world.tick,
      scope: p.scope, symbols: p.symbols || [], sectors: p.sectors || [],
      title: p.title, description: p.description || '',
      impact: U.clamp(p.impact, -0.08, 0.08),
      remaining: p.remaining || 60, total: p.remaining || 60,
      sentiment: p.sentiment !== undefined ? p.sentiment : U.clamp(p.impact * 6, -0.5, 0.5),
      type: p.type || 'macro', isReal: false,
      source: p.source || 'template', haltSymbol: p.haltSymbol || null,
    };
    return ev;
  }

  function addEvent(world, ev) {
    world.events.push(ev);
    if (world.events.length > 14) world.events.shift();
    pushNews(world, ev);
    return ev;
  }

  /* 可能生成一个事件；返回事件或 null */
  function maybeGenerate(world, rng) {
    if (!world || world.events.length >= 10) return null;
    const sent = world.marketSentiment || 0;
    const stress = Math.abs(sent) * 0.012 + (world.mode === 'minimal' ? 0 : 0.004);
    if (!rng.chance(0.012 + stress)) return null;
    return generate(world, rng);
  }

  function generate(world, rng) {
    const stocks = world.stocks;
    const r = rng.next();
    const sentiment = world.marketSentiment || 0;
    // 市场状态影响方向概率：极端乐观偏利空，极端悲观偏利好
    let posBias = 0.5 - sentiment * 0.25;
    if (r < 0.48) {
      // 个股事件
      const stock = rng.pick(stocks);
      const tpl = rng.next();
      const positive = rng.chance(posBias);
      let ev;
      if (tpl < 0.34) {
        const mag = rng.float(0.02, 0.07);
        ev = makeEvent(world, {
          scope: 'stock', symbols: [stock.symbol], type: 'earnings',
          title: positive ? stock.name + '发布超预期财报' : stock.name + '财报不及预期',
          description: positive ? stock.name + '季度业绩与毛利率均高于市场预期，多家机构上调目标价。'
            : stock.name + '季度营收与利润低于预期，机构下调盈利预测。',
          impact: positive ? mag : -mag, remaining: rng.int(40, 140),
        });
        stock.fairValue *= 1 + ev.impact * 0.5;
      } else if (tpl < 0.58) {
        const mag = rng.float(0.015, 0.05);
        ev = makeEvent(world, {
          scope: 'stock', symbols: [stock.symbol], type: positive ? 'contract' : 'earnings',
          title: positive ? stock.name + '获得大额订单' : stock.name + '遭重要客户削减订单',
          description: positive ? '公司公告中标重大项目，市场预期未来数个季度收入增厚。' : '公司主要客户下调采购计划，短期业绩承压。',
          impact: positive ? mag : -mag, remaining: rng.int(30, 90),
        });
        stock.fairValue *= 1 + ev.impact * 0.4;
      } else if (tpl < 0.82) {
        const mag = rng.float(0.005, 0.02);
        const dir = rng.chance(0.5) ? 1 : -1;
        ev = makeEvent(world, {
          scope: 'stock', symbols: [stock.symbol], type: 'rumor',
          title: (dir > 0 ? '*ST ' : '') + stock.name + '市场传闻（未证实）',
          description: '市场流传关于' + stock.name + '的消息，尚未获得公司公告证实，请谨慎对待。',
          impact: dir * mag, remaining: rng.int(15, 40),
        });
      } else if (world.mode === 'realistic' && world.market !== 'MULTI' && stock.market === (world.market === 'MULTI' ? stock.market : world.market)) {
        // 停牌核查（仅拟真模式）
        const dur = rng.int(40, 120);
        ev = makeEvent(world, {
          scope: 'stock', symbols: [stock.symbol], type: 'halt', haltSymbol: stock.symbol,
          title: stock.name + '触发异常波动核查，临时停牌',
          description: '公司股票自现在起停牌约 ' + Math.round(dur / 10) + ' 个模拟小时，等待信息披露。',
          impact: 0, remaining: dur, sentiment: -0.08,
        });
        stock.haltedUntil = world.tick + dur;
      } else {
        const mag = rng.float(0.01, 0.03);
        ev = makeEvent(world, {
          scope: 'stock', symbols: [stock.symbol], type: positive ? 'tech' : 'flow',
          title: positive ? stock.name + '取得技术突破' : stock.name + '遭机构减持',
          description: positive ? '公司公布新产品与专利进展，市场关注度上升。' : '公司公告重要股东减持计划，短期资金面承压。',
          impact: positive ? mag : -mag, remaining: rng.int(30, 90),
        });
      }
      return addEvent(world, ev);
    }
    if (r < 0.76) {
      // 行业事件
      const sec = rng.pick(world.sectors);
      const affected = stocks.filter(function (s) { return s.sector === sec.name; });
      if (!affected.length) return null;
      const positive = rng.chance(posBias);
      const mag = rng.float(0.01, 0.05);
      const kinds = positive
        ? [sec.name + '行业迎来政策支持', sec.name + '行业需求回暖', sec.name + '产业链提价']
        : [sec.name + '行业监管趋严', sec.name + '行业需求走弱', sec.name + '行业成本上升'];
      const title = rng.pick(kinds);
      const ev = makeEvent(world, {
        scope: 'sector', symbols: affected.map(function (s) { return s.symbol; }), sectors: [sec.name], type: 'policy',
        title: title,
        description: (positive ? '政策与基本面消息利好' : '政策与基本面消息不利') + sec.name + '板块，相关公司股价可能承压或受益。',
        impact: positive ? mag : -mag, remaining: rng.int(60, 200),
      });
      sec.factor += ev.impact * 0.4;
      affected.forEach(function (s) { s.fairValue *= 1 + ev.impact * 0.3; });
      return addEvent(world, ev);
    }
    // 宏观 / 流动性事件
    const positive = rng.chance(posBias);
    const mag = rng.float(0.008, 0.035);
    const liq = rng.chance(0.3);
    const ev = makeEvent(world, {
      scope: 'market', symbols: stocks.map(function (s) { return s.symbol; }), type: liq ? 'liquidity' : 'macro',
      title: liq ? (positive ? '市场流动性转暖' : '市场流动性紧张') : (positive ? '宏观数据好于预期' : '宏观经济数据走弱'),
      description: liq ? (positive ? '资金面宽松，市场风险偏好回升。' : '资金面偏紧，避险情绪升温，波动加大。')
        : (positive ? '最新经济数据超出预期，市场情绪回暖。' : '最新经济数据不及预期，市场避险情绪上升。'),
      impact: positive ? mag : -mag, remaining: rng.int(80, 220),
    });
    world.marketFactor += ev.impact * 0.25;
    stocks.forEach(function (s) { s.fairValue *= 1 + ev.impact * 0.15; });
    return addEvent(world, ev);
  }

  /* AI 生成事件：只接受文本与受约束的影响范围/强度，价格撮合仍由本地引擎决定 */
  function fromAI(world, parsed, rng) {
    if (!parsed || !parsed.title) return null;
    const stocks = world.stocks;
    let scope = ['stock', 'sector', 'market'].indexOf(parsed.scope) >= 0 ? parsed.scope : 'market';
    let symbols = [], sectors = [];
    if (scope === 'stock') {
      const s = stocks.find(function (x) { return x.symbol === parsed.symbol || x.name === parsed.symbol || x.name === parsed.name; });
      if (!s) { scope = 'market'; } else { symbols = [s.symbol]; }
    } else if (scope === 'sector') {
      const sec = world.sectors.find(function (x) { return x.name === parsed.sector; });
      if (!sec) { scope = 'market'; } else { sectors = [sec.name]; symbols = stocks.filter(function (s) { return s.sector === sec.name; }).map(function (s) { return s.symbol; }); }
    }
    if (scope === 'market') symbols = stocks.map(function (s) { return s.symbol; });
    const impact = U.clamp(Number(parsed.impact) || 0, -0.06, 0.06);
    const ev = makeEvent(world, {
      scope: scope, symbols: symbols, sectors: sectors,
      title: String(parsed.title).slice(0, 60), description: String(parsed.description || '').slice(0, 200),
      impact: impact, remaining: U.clamp(Number(parsed.remaining) || 80, 20, 200),
      sentiment: U.clamp(impact * 6, -0.4, 0.4), type: 'ai', source: 'ai',
    });
    return addEvent(world, ev);
  }

  MS.Events = { TYPE_LABEL, maybeGenerate, generate, addEvent, makeEvent, fromAI, pushNews };
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : globalThis));
if (typeof module !== 'undefined' && module.exports) module.exports = (typeof window !== 'undefined' ? window : globalThis).MS;
