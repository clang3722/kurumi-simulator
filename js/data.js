/* data.js — 市场定义、交易规则、股票宇宙（内置离线快照，源自两个原型的真实股票清单） */
(function (root) {
  'use strict';
  const MS = root.MS = root.MS || {};

  const MARKETS = {
    CN: { name: 'A股', currency: 'CNY', symbol: '¥', upRed: true, priceUnit: 0.01, lot: 100, t1: true, limitPct: 0.10,
      sessions: [[570, 690], [780, 900]], tz: 'Asia/Shanghai' },
    HK: { name: '港股', currency: 'HKD', symbol: 'HK$', upRed: true, priceUnit: 0.01, lot: 100, t1: false, limitPct: null,
      sessions: [[570, 720], [780, 960]], tz: 'Asia/Hong_Kong' },
    US: { name: '美股', currency: 'USD', symbol: '$', upRed: false, priceUnit: 0.01, lot: 1, t1: false, limitPct: null,
      sessions: [[570, 960]], tz: 'America/New_York' },
    MULTI: { name: '多市场', currency: 'CNY', symbol: '¥', upRed: true, priceUnit: 0.01, lot: 100, t1: false, limitPct: 0.10,
      sessions: [[570, 690], [780, 900]], tz: 'Asia/Shanghai' },
  };

  /* 各市场手续费与结算规则 */
  const FEES = {
    CN: { commission: 0.0003, minCommission: 5, stampSell: 0.0005, transfer: 0.00001 },
    HK: { commission: 0.0003, minCommission: 3, stampBoth: 0.001, levy: 0.0000565 },
    US: { commission: 0.0003, minCommission: 1, secFeeSell: 0.0000278 },
  };

  const MODES = {
    minimal: { id: 'minimal', name: '极简模式', short: '极简', desc: '单页极简：顶部趋势图 + 一键按金额买卖 + 盈亏统计 + 股票列表，没有行情/盘口/预测等复杂页面；仍保留 AI 实验室与本地算法工具入口。',
      orderbook: false, indicators: false, prediction: false, limit: false, factors: false, domainRules: false,
      feeSimplified: true, byAmount: true, singlePage: true, ticker: false },
    standard: { id: 'standard', name: '标准模式', short: '标准', desc: '原极简玩法：按金额一键买卖、0.03% 简化费率，隐藏盘口、限价委托、指标与预测，保留行情/交易等完整页面。',
      orderbook: false, indicators: false, prediction: false, limit: false, factors: false, domainRules: false,
      feeSimplified: true, byAmount: true, singlePage: false, ticker: true },
    realistic: { id: 'realistic', name: '极致拟真模式', short: '拟真', desc: '完整交易制度：五档盘口、市价/限价委托、交易时段、T+1、涨跌停、停牌、集合竞价、当日有效委托与市场冲击。',
      orderbook: true, indicators: true, prediction: true, limit: true, factors: true, domainRules: true,
      feeSimplified: false, byAmount: false, singlePage: false, ticker: true },
  };

  /* [symbol, name, sector, basePrice, annualVol, beta, liquidity(日成交额估算), halfSpreadBps] */
  const RAW = {
    CN: [
      ['600519', '贵州茅台', '消费', 1560, 0.28, 0.9, 5e8],
      ['000858', '五粮液', '消费', 150, 0.32, 1.0, 8e7],
      ['601318', '中国平安', '金融', 55, 0.30, 1.1, 1.2e8],
      ['600036', '招商银行', '金融', 42, 0.26, 1.0, 1e8],
      ['300750', '宁德时代', '新能源', 215, 0.45, 1.3, 1.5e8],
      ['002594', '比亚迪', '汽车', 280, 0.42, 1.2, 1.3e8],
      ['000333', '美的集团', '家电', 72, 0.28, 0.9, 6e7],
      ['600276', '恒瑞医药', '医药', 55, 0.36, 0.9, 5e7],
      ['601899', '紫金矿业', '有色', 18, 0.38, 1.1, 6e7],
      ['600900', '长江电力', '公用事业', 29, 0.18, 0.6, 4e7],
      ['601012', '隆基绿能', '新能源', 21, 0.48, 1.3, 6e7],
      ['000001', '平安银行', '金融', 11, 0.28, 1.0, 4e7],
      ['600030', '中信证券', '金融', 27, 0.34, 1.2, 7e7],
      ['601888', '中国中免', '消费', 85, 0.40, 1.1, 5e7],
      ['002415', '海康威视', '科技', 33, 0.32, 1.0, 4e7],
      ['688981', '中芯国际', '半导体', 108, 0.50, 1.4, 6e7],
      ['600887', '伊利股份', '消费', 29, 0.24, 0.8, 3e7],
      ['000651', '格力电器', '家电', 41, 0.26, 0.9, 3e7],
      ['601166', '兴业银行', '金融', 21, 0.26, 1.0, 4e7],
      ['600309', '万华化学', '化工', 78, 0.34, 1.1, 4e7],
    ],
    HK: [
      ['00700', '腾讯控股', '科技', 355, 0.34, 1.2, 3e8],
      ['09988', '阿里巴巴', '科技', 80, 0.40, 1.2, 2e8],
      ['03690', '美团', '科技', 110, 0.48, 1.3, 1.5e8],
      ['00941', '中国移动', '通信', 72, 0.22, 0.8, 8e7],
      ['01810', '小米集团', '科技', 18, 0.42, 1.1, 8e7],
      ['09618', '京东集团', '科技', 120, 0.40, 1.1, 7e7],
      ['01024', '快手', '科技', 50, 0.52, 1.3, 5e7],
      ['02318', '中国平安', '金融', 44, 0.30, 1.1, 6e7],
      ['01398', '工商银行', '金融', 4.5, 0.22, 0.8, 5e7],
      ['00939', '建设银行', '金融', 5.5, 0.22, 0.8, 5e7],
      ['00388', '香港交易所', '金融', 280, 0.30, 1.1, 8e7],
      ['01299', '友邦保险', '金融', 60, 0.28, 1.0, 6e7],
      ['02020', '安踏体育', '消费', 80, 0.34, 0.9, 4e7],
      ['00291', '华润啤酒', '消费', 35, 0.30, 0.9, 3e7],
      ['09633', '农夫山泉', '消费', 40, 0.28, 0.8, 3e7],
    ],
    US: [
      ['AAPL', '苹果', '科技', 343, 0.26, 1.1, 5e8],
      ['MSFT', '微软', '科技', 420, 0.24, 1.0, 4e8],
      ['GOOGL', '谷歌', '科技', 170, 0.30, 1.1, 3e8],
      ['AMZN', '亚马逊', '消费', 185, 0.32, 1.2, 3e8],
      ['NVDA', '英伟达', '半导体', 130, 0.55, 1.6, 4e8],
      ['TSLA', '特斯拉', '汽车', 250, 0.58, 1.6, 3e8],
      ['META', 'Meta', '科技', 500, 0.40, 1.3, 3e8],
      ['JPM', '摩根大通', '金融', 200, 0.24, 1.0, 2e8],
      ['V', 'Visa', '金融', 280, 0.20, 0.9, 1.5e8],
      ['WMT', '沃尔玛', '消费', 60, 0.18, 0.7, 1e8],
      ['XOM', '埃克森美孚', '能源', 110, 0.24, 0.8, 1.2e8],
      ['JNJ', '强生', '医药', 150, 0.16, 0.6, 8e7],
      ['PG', '宝洁', '消费', 160, 0.16, 0.6, 8e7],
      ['HD', '家得宝', '消费', 350, 0.22, 0.9, 1e8],
      ['BAC', '美国银行', '金融', 38, 0.28, 1.1, 1.2e8],
      ['NFLX', 'Netflix', '科技', 600, 0.42, 1.2, 1.5e8],
      ['AMD', 'AMD', '半导体', 160, 0.50, 1.5, 1.5e8],
      ['INTC', '英特尔', '半导体', 35, 0.40, 1.2, 8e7],
      ['PFE', '辉瑞', '医药', 28, 0.24, 0.8, 6e7],
      ['DIS', '迪士尼', '消费', 100, 0.30, 1.0, 8e7],
    ],
  };

  const STOCKS = [];
  ['CN', 'HK', 'US'].forEach(function (mkt) {
    RAW[mkt].forEach(function (r) {
      STOCKS.push({
        symbol: r[0], name: r[1], sector: r[2], market: mkt, price: r[3], vol: r[4], beta: r[5], liquidity: r[6],
        shares: Math.max(1e6, Math.round(r[6] / r[3] * 100)),
      });
    });
  });

  /* 腾讯行情代码前缀：sh / sz / hk / us */
  function tencentCode(s) {
    if (s.market === 'HK') return 'hk' + s.symbol;
    if (s.market === 'US') return 'us' + s.symbol;
    if (s.market === 'CN') return (s.symbol[0] === '6' ? 'sh' : 'sz') + s.symbol;
    return s.symbol;
  }

  function universe(market) {
    if (market === 'MULTI') return STOCKS.slice();
    return STOCKS.filter(function (s) { return s.market === market; });
  }
  function sectorsOf(market) {
    const set = [];
    universe(market).forEach(function (s) { if (set.indexOf(s.sector) < 0) set.push(s.sector); });
    return set;
  }
  function rulesFor(world, stock) {
    const key = (world && world.market === 'MULTI') ? (stock ? stock.market : 'CN') : (world ? world.market : (stock ? stock.market : 'CN'));
    const m = MARKETS[key] || MARKETS.CN;
    return { key: key, market: m, fee: FEES[key] || FEES.CN };
  }
  function isRealistic(world) { return world && world.mode === 'realistic'; }
  function modeOf(world) { return MODES[world && world.mode] || MODES.standard; }

  MS.MARKETS = MARKETS;
  MS.FEES = FEES;
  MS.MODES = MODES;
  MS.Data = { STOCKS, RAW, tencentCode, universe, sectorsOf, rulesFor, isRealistic, modeOf };
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : globalThis));
if (typeof module !== 'undefined' && module.exports) module.exports = (typeof window !== 'undefined' ? window : globalThis).MS;
