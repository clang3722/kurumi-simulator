/* events.js — 市场事件调度器：规则 + 概率 + 市场状态 + 随机种子，模板生成，AI 可选增强 */
(function (root) {
  'use strict';
  const MS = root.MS = root.MS || {};
  const U = MS.util;

  const TYPE_LABEL = {
    earnings: '财报', forecast: '业绩预告', contract: '订单', tech: '技术', rumor: '传闻',
    policy: '政策', macro: '宏观', liquidity: '流动性', flow: '资金', halt: '停牌', ai: 'AI 事件',
    buyback: '回购', rating: '评级', insider: '增减持', dividend: '分红', legal: '诉讼',
    supply: '供应链', demand: '需求', regulation: '监管', fx: '汇率', central: '央行',
    geopolitics: '地缘', commodity: '商品', unlock: '解禁', management: '管理层',
    cyber: '安全', capacity: '产能', approval: '获批', recall: '质量',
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

  /* ================= 本地事件模板池（全部离线，不依赖网络） ================= */
  // 个股利好模板
  const STOCK_POS = [
    { type: 'earnings', t: '发布超预期财报', d: '季度业绩与毛利率均高于市场预期，多家机构上调目标价。', mag: [0.02, 0.07], rem: [40, 140], fv: 0.5 },
    { type: 'forecast', t: '上修业绩预告', d: '公司上调下一报告期业绩预告区间，盈利能力改善。', mag: [0.015, 0.05], rem: [40, 120], fv: 0.45 },
    { type: 'contract', t: '获得大额订单', d: '公司公告中标重大项目，市场预期未来数个季度收入增厚。', mag: [0.015, 0.05], rem: [30, 90], fv: 0.4 },
    { type: 'tech', t: '取得技术突破', d: '公司公布新产品与专利进展，市场关注度上升。', mag: [0.01, 0.04], rem: [30, 90], fv: 0.35 },
    { type: 'rating', t: '获机构上调评级', d: '多家卖方机构上调公司评级与目标价，资金关注度提升。', mag: [0.008, 0.03], rem: [30, 80], fv: 0.3 },
    { type: 'buyback', t: '宣布大额股份回购', d: '公司公告以自有资金回购股份用于注销或股权激励，提振每股收益预期。', mag: [0.01, 0.035], rem: [40, 100], fv: 0.35 },
    { type: 'insider', t: '获大股东增持', d: '控股股东或董监高宣布增持计划，释放长期信心信号。', mag: [0.008, 0.03], rem: [30, 80], fv: 0.3 },
    { type: 'dividend', t: '宣布高比例分红', d: '公司提高现金分红比例或派发特别股息，股息吸引力上升。', mag: [0.006, 0.025], rem: [30, 80], fv: 0.25 },
    { type: 'approval', t: '核心产品获批上市', d: '公司核心新产品取得上市许可或关键资质，打开新的收入空间。', mag: [0.015, 0.05], rem: [40, 120], fv: 0.45 },
    { type: 'capacity', t: '新产能提前投产', d: '新建产线提前投产并进入爬坡，供给能力提升。', mag: [0.008, 0.03], rem: [40, 100], fv: 0.3 },
    { type: 'flow', t: '获纳入重要指数', d: '股票被纳入重要宽基指数，被动资金配置需求增加。', mag: [0.008, 0.025], rem: [30, 80], fv: 0.3 },
    { type: 'legal', t: '重大诉讼达成和解', d: '公司公告重大诉讼达成和解，此前计提的或有负债有望冲回。', mag: [0.008, 0.03], rem: [30, 70], fv: 0.3 },
    { type: 'demand', t: '核心产品提价', d: '公司宣布上调主要产品出厂价，市场预期毛利率改善。', mag: [0.01, 0.035], rem: [30, 90], fv: 0.35 },
    { type: 'management', t: '核心管理层增持', d: '董事长与核心高管集体增持，并承诺锁定一段时间。', mag: [0.006, 0.02], rem: [25, 70], fv: 0.25 },
  ];
  // 个股利空模板
  const STOCK_NEG = [
    { type: 'earnings', t: '财报不及预期', d: '季度营收与利润低于预期，机构下调盈利预测。', mag: [0.02, 0.07], rem: [40, 140], fv: 0.5 },
    { type: 'forecast', t: '下修业绩预告', d: '公司下调下一报告期业绩预告区间，短期业绩承压。', mag: [0.015, 0.05], rem: [40, 120], fv: 0.45 },
    { type: 'contract', t: '遭重要客户削减订单', d: '公司主要客户下调采购计划，市场担忧收入增速放缓。', mag: [0.015, 0.05], rem: [30, 90], fv: 0.4 },
    { type: 'insider', t: '公告大股东减持计划', d: '公司公告重要股东减持计划，短期资金面承压。', mag: [0.01, 0.035], rem: [30, 90], fv: 0.35 },
    { type: 'rating', t: '遭机构下调评级', d: '多家机构下调公司评级或目标价，市场情绪转弱。', mag: [0.008, 0.03], rem: [30, 80], fv: 0.3 },
    { type: 'regulation', t: '收到监管问询函', d: '交易所就公司财务或信息披露发出问询函，要求补充说明。', mag: [0.012, 0.04], rem: [30, 90], fv: 0.35 },
    { type: 'legal', t: '遭监管立案调查', d: '公司公告收到立案告知书，存在合规与处罚不确定性。', mag: [0.02, 0.055], rem: [40, 120], fv: 0.4 },
    { type: 'management', t: '核心高管离职', d: '公司公告核心高管因个人原因辞职，市场担忧经营连续性。', mag: [0.008, 0.025], rem: [25, 70], fv: 0.25 },
    { type: 'capacity', t: '工厂临时停产', d: '公司部分产线因设备检修或事故临时停产，产量短期受影响。', mag: [0.015, 0.045], rem: [30, 90], fv: 0.35 },
    { type: 'supply', t: '供应链中断', d: '关键原材料或零部件供应中断，交付节奏延后。', mag: [0.01, 0.04], rem: [30, 80], fv: 0.3 },
    { type: 'cyber', t: '发生数据泄露事件', d: '公司系统遭遇网络攻击，部分用户数据泄露，面临合规与声誉风险。', mag: [0.01, 0.03], rem: [25, 70], fv: 0.3 },
    { type: 'recall', t: '产品召回', d: '公司公告对部分批次产品实施召回，产生额外成本与品牌影响。', mag: [0.01, 0.035], rem: [30, 80], fv: 0.3 },
    { type: 'unlock', t: '限售股解禁', d: '大量限售股份即将解禁流通，市场担忧减持压力。', mag: [0.008, 0.025], rem: [30, 80], fv: 0.25 },
    { type: 'dividend', t: '取消分红计划', d: '公司因现金流压力取消原定分红方案，股东回报预期下降。', mag: [0.006, 0.02], rem: [25, 70], fv: 0.25 },
    { type: 'flow', t: '遭调出重要指数', d: '股票被调出重要指数成分股，被动资金面临减配。', mag: [0.008, 0.02], rem: [25, 70], fv: 0.25 },
  ];

  // 板块利好 / 利空模板
  const SECTOR_POS = [
    { type: 'policy', t: '迎来政策支持', d: '政策与基本面消息利好该板块，相关公司股价可能受益。' },
    { type: 'demand', t: '需求回暖', d: '下游订单与开工率回升，板块景气度改善。' },
    { type: 'demand', t: '产业链提价', d: '主要产品价格上调，市场预期板块利润率修复。' },
    { type: 'demand', t: '库存去化完成', d: '渠道库存回落至健康水平，补库需求启动。' },
    { type: 'demand', t: '出口订单增长', d: '海外订单明显增加，出口链公司收入预期上修。' },
    { type: 'policy', t: '行业标准落地', d: '行业新标准正式实施，龙头公司份额有望提升。' },
    { type: 'policy', t: '行业集中度提升', d: '落后产能出清，头部企业议价能力增强。' },
    { type: 'supply', t: '原材料成本回落', d: '上游价格下行，板块成本压力缓解。' },
  ];
  const SECTOR_NEG = [
    { type: 'regulation', t: '监管趋严', d: '监管政策收紧，相关公司合规成本上升，板块估值承压。' },
    { type: 'demand', t: '需求走弱', d: '终端需求疲软，订单增速放缓，板块盈利预期下修。' },
    { type: 'supply', t: '成本上升', d: '原材料与人工成本上涨，板块毛利空间受到挤压。' },
    { type: 'supply', t: '产能过剩引发价格战', d: '行业供给过剩，产品价格竞争加剧，利润率下滑。' },
    { type: 'policy', t: '出口受限 / 关税上调', d: '贸易壁垒提高，出口业务面临不确定性。' },
    { type: 'demand', t: '渠道库存高企', d: '渠道库存积压，短期补库意愿低迷。' },
    { type: 'regulation', t: '安全环保检查升级', d: '行业迎来专项检查，部分企业面临限产整改。' },
    { type: 'policy', t: '补贴退坡', d: '行业补贴与优惠政策退坡，盈利模型面临重估。' },
  ];

  // 全市场宏观模板
  const MACRO_POS = [
    { type: 'macro', t: '宏观数据好于预期', d: '最新经济数据超出预期，市场情绪回暖。' },
    { type: 'central', t: '央行降准降息', d: '货币政策边际宽松，市场流动性预期改善。' },
    { type: 'liquidity', t: '市场流动性转暖', d: '资金面宽松，市场风险偏好回升。' },
    { type: 'flow', t: '外资净流入', d: '北向 / 海外资金持续净流入，权重股获得增量买盘。' },
    { type: 'fx', t: '汇率企稳回升', d: '本币汇率走强，外资配置意愿提升。' },
    { type: 'policy', t: '稳市场政策出台', d: '监管层释放稳定市场信号，提振投资者信心。' },
    { type: 'commodity', t: '大宗商品价格走强', d: '原油与有色金属价格上涨，周期板块盈利预期改善。' },
    { type: 'geopolitics', t: '贸易摩擦缓和', d: '贸易谈判取得进展，外部不确定性下降。' },
    { type: 'macro', t: '海外市场大涨带动', d: '隔夜外盘主要指数收涨，风险偏好传导至本地市场。' },
    { type: 'policy', t: '减税降费政策落地', d: '企业税负下降，盈利与现金流预期改善。' },
  ];
  const MACRO_NEG = [
    { type: 'macro', t: '宏观经济数据走弱', d: '最新经济数据不及预期，市场避险情绪上升。' },
    { type: 'central', t: '流动性收紧 / 加息预期升温', d: '市场担忧货币政策收紧，高估值资产承压。' },
    { type: 'liquidity', t: '市场流动性紧张', d: '资金面偏紧，避险情绪升温，波动加大。' },
    { type: 'flow', t: '外资净流出', d: '北向 / 海外资金持续净流出，权重股承压。' },
    { type: 'fx', t: '汇率大幅波动', d: '本币汇率快速贬值，外资风险偏好下降。' },
    { type: 'geopolitics', t: '地缘冲突升级', d: '地缘政治紧张局势升级，全球风险资产承压。' },
    { type: 'commodity', t: '大宗商品价格剧烈波动', d: '原油等商品价格大幅波动，通胀与成本担忧升温。' },
    { type: 'regulation', t: '监管收紧 / 去杠杆', d: '监管政策收紧，市场风险偏好回落。' },
    { type: 'geopolitics', t: '贸易摩擦升级', d: '关税与贸易限制措施升级，出口链与风险资产承压。' },
    { type: 'macro', t: '海外市场大跌拖累', d: '隔夜外盘主要指数重挫，恐慌情绪蔓延。' },
  ];

  /* 可能生成一个事件；返回事件或 null */
  function maybeGenerate(world, rng) {
    if (!world || world.events.length >= 14) return null;
    const sent = world.marketSentiment || 0;
    const realistic = MS.Data.modeOf(world).domainRules;
    // 事件更丰富：基础概率提高，市场波动越大事件越频繁
    const stress = Math.abs(sent) * 0.012 + (realistic ? 0.006 : 0.003);
    if (!rng.chance(0.02 + stress)) return null;
    return generate(world, rng);
  }

  function generate(world, rng) {
    const stocks = world.stocks;
    const r = rng.next();
    const sentiment = world.marketSentiment || 0;
    // 市场状态影响方向概率：极端乐观偏利空，极端悲观偏利好
    const posBias = 0.5 - sentiment * 0.25;

    if (r < 0.48) {
      /* ---------- 个股事件（40% 概率） ---------- */
      const stock = rng.pick(stocks);
      const roll = rng.next();
      // 拟真模式保留停牌核查
      if (MS.Data.isRealistic(world) && roll > 0.94) {
        const dur = rng.int(40, 120);
        const ev = makeEvent(world, {
          scope: 'stock', symbols: [stock.symbol], type: 'halt', haltSymbol: stock.symbol,
          title: stock.name + '触发异常波动核查，临时停牌',
          description: '公司股票自现在起停牌约 ' + Math.round(dur / 10) + ' 个模拟小时，等待信息披露。',
          impact: 0, remaining: dur, sentiment: -0.08,
        });
        stock.haltedUntil = world.tick + dur;
        return addEvent(world, ev);
      }
      // 约 12% 为未证实传闻（方向随机、幅度小、持续短）
      if (roll < 0.12) {
        const dir = rng.chance(0.5) ? 1 : -1;
        const mag = rng.float(0.005, 0.02);
        const ev = makeEvent(world, {
          scope: 'stock', symbols: [stock.symbol], type: 'rumor',
          title: '市场传闻：' + stock.name + '（未证实）',
          description: '市场流传关于' + stock.name + '的消息，尚未获得公司公告证实，请谨慎对待。',
          impact: dir * mag, remaining: rng.int(15, 40),
        });
        return addEvent(world, ev);
      }
      const positive = rng.chance(posBias);
      const pool = positive ? STOCK_POS : STOCK_NEG;
      const tpl = rng.pick(pool);
      const mag = rng.float(tpl.mag[0], tpl.mag[1]);
      const ev = makeEvent(world, {
        scope: 'stock', symbols: [stock.symbol], type: tpl.type,
        title: stock.name + tpl.t,
        description: stock.name + '：' + tpl.d,
        impact: positive ? mag : -mag,
        remaining: rng.int(tpl.rem[0], tpl.rem[1]),
      });
      if (tpl.fv) stock.fairValue *= 1 + ev.impact * tpl.fv;
      return addEvent(world, ev);
    }

    if (r < 0.76) {
      /* ---------- 板块事件（28% 概率） ---------- */
      const sec = rng.pick(world.sectors);
      const affected = stocks.filter(function (s) { return s.sector === sec.name; });
      if (!affected.length) return null;
      const positive = rng.chance(posBias);
      const tpl = rng.pick(positive ? SECTOR_POS : SECTOR_NEG);
      const mag = rng.float(0.01, 0.05);
      const ev = makeEvent(world, {
        scope: 'sector', symbols: affected.map(function (s) { return s.symbol; }), sectors: [sec.name], type: tpl.type,
        title: sec.name + '行业' + tpl.t,
        description: tpl.d,
        impact: positive ? mag : -mag, remaining: rng.int(50, 200),
      });
      sec.factor += ev.impact * 0.4;
      affected.forEach(function (s) { s.fairValue *= 1 + ev.impact * 0.3; });
      return addEvent(world, ev);
    }

    /* ---------- 全市场宏观事件（24% 概率） ---------- */
    const positive = rng.chance(posBias);
    const tpl = rng.pick(positive ? MACRO_POS : MACRO_NEG);
    const mag = rng.float(0.008, 0.035);
    const ev = makeEvent(world, {
      scope: 'market', symbols: stocks.map(function (s) { return s.symbol; }), type: tpl.type,
      title: tpl.t, description: tpl.d,
      impact: positive ? mag : -mag, remaining: rng.int(70, 220),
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
