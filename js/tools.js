/* tools.js — 市场百科（真实术语词典）+ 扩展技术指标 + 风险统计 + 本地小工具计算器（全离线、零 Token） */
(function (root) {
  'use strict';
  const MS = root.MS = root.MS || {};

  /* ================= 市场术语词典 ================= */
  const TERM_CATS = ['全部', '基础概念', '估值指标', '技术指标', '交易制度', '参与者与资金', '风险指标', '策略工具'];
  const TERMS = [
    /* ---- 基础概念 ---- */
    { t: '股票', cat: '基础概念', d: '股份有限公司发行的所有权凭证，持有者享有分红与剩余财产分配权，并在二级市场按市价买卖。' },
    { t: '市值', cat: '基础概念', d: '总股本 × 股价，表示市场对公司的整体估值；本模拟器中按模拟股本与当前价计算。' },
    { t: '流通市值', cat: '基础概念', d: '实际可自由流通的股份数 × 股价；限售股不计入流通盘。' },
    { t: '涨跌幅', cat: '基础概念', d: '（现价 − 昨收）÷ 昨收；A股以红色表示上涨、绿色表示下跌，美股相反，可在设置中切换。' },
    { t: '振幅', cat: '基础概念', d: '（最高价 − 最低价）÷ 昨收，衡量当天价格波动范围。' },
    { t: '换手率', cat: '基础概念', d: '成交量 ÷ 流通股本，反映股票交易的活跃程度；换手过高常伴随分歧加剧。' },
    { t: '量比', cat: '基础概念', d: '当日平均每分钟成交量与过去 5 个交易日平均水平之比，大于 1 表示放量。' },
    { t: 'K线', cat: '基础概念', d: '记录一个周期内开盘价、最高价、最低价、收盘价的图表；实体表示开收区间，上下影线表示极值。' },
    { t: '多头 / 空头', cat: '基础概念', d: '多头看涨并买入，空头看跌并卖出或做空；两方力量对比决定短期价格方向。' },
    { t: '牛市 / 熊市', cat: '基础概念', d: '牛市指长期上行、情绪乐观的市场；熊市指长期下行、风险偏好低迷的市场。' },
    { t: '蓝筹股 / 成长股 / 周期股', cat: '基础概念', d: '蓝筹指规模大、盈利稳的龙头；成长股侧重高增速；周期股盈利随经济周期大幅波动。' },
    { t: 'ST / *ST', cat: '基础概念', d: '交易所对财务或经营异常的上市公司实施的风险警示标识，*ST 表示存在退市风险警示。' },
    { t: 'IPO', cat: '基础概念', d: '首次公开募股（Initial Public Offering），公司首次向公众发行股票并上市交易。' },
    { t: '打新 / 中签', cat: '基础概念', d: '参与新股申购；申购资金冻结后按规则摇号，中签者获得配售股份，未中签资金退回。' },
    { t: '复权', cat: '基础概念', d: '在分红、送股、拆股后调整历史价格，使 K 线连续可比；分前复权与后复权。' },
    { t: '停牌 / 复牌', cat: '基础概念', d: '上市公司因重大事项或异常波动暂停交易为停牌，信息披露后恢复交易为复牌。' },

    /* ---- 估值指标 ---- */
    { t: '市盈率 PE', cat: '估值指标', d: '股价 ÷ 每股收益（EPS），或总市值 ÷ 净利润；衡量为每元盈利支付的价格。亏损公司 PE 为负或失效。' },
    { t: '市盈率 TTM', cat: '估值指标', d: '按最近四个季度滚动净利润计算的市盈率，比静态 PE 更及时。' },
    { t: '市净率 PB', cat: '估值指标', d: '股价 ÷ 每股净资产，或总市值 ÷ 净资产；适合银行、保险等重资产行业。' },
    { t: '市销率 PS', cat: '估值指标', d: '总市值 ÷ 营业收入；适合尚未盈利但收入高速增长的公司。' },
    { t: 'PEG', cat: '估值指标', d: 'PE ÷ 盈利增速（百分数），用于衡量成长股估值是否合理；通常 PEG < 1 被视为相对低估。' },
    { t: '股息率', cat: '估值指标', d: '每股年度现金分红 ÷ 股价；反映现金回报水平。' },
    { t: 'ROE', cat: '估值指标', d: '净资产收益率 = 净利润 ÷ 净资产，衡量股东资金的使用效率；长期高 ROE 常是优质公司的特征。' },
    { t: 'ROA', cat: '估值指标', d: '总资产收益率 = 净利润 ÷ 总资产，反映公司全部资产的盈利能力。' },
    { t: '毛利率 / 净利率', cat: '估值指标', d: '毛利率 =（营收 − 营业成本）÷ 营收；净利率 = 净利润 ÷ 营收，衡量盈利质量与成本控制。' },
    { t: 'EBITDA', cat: '估值指标', d: '息税折旧摊销前利润，剔除资本结构与会计政策影响，常用于比较重资产公司。' },
    { t: '自由现金流', cat: '估值指标', d: '经营活动现金流减去资本开支后的剩余现金，是分红、回购与偿债的基础。' },
    { t: 'DCF', cat: '估值指标', d: '现金流折现模型：把未来自由现金流按折现率折成现值来估算企业内在价值，对假设敏感。' },
    { t: '股息贴现模型', cat: '估值指标', d: '把未来预期股息按要求回报率折现来估算股价，适合稳定分红公司。' },

    /* ---- 技术指标 ---- */
    { t: 'MA 移动平均线', cat: '技术指标', d: '过去 N 个周期收盘价的算术平均，用于平滑价格、判断趋势方向；常见 MA5 / MA10 / MA20 / MA60。' },
    { t: 'EMA 指数移动平均', cat: '技术指标', d: '对近期价格赋予更高权重的移动平均，对价格变化反应更快。' },
    { t: '金叉 / 死叉', cat: '技术指标', d: '短期均线上穿长期均线称金叉（偏多），下穿称死叉（偏空）；MACD 快慢线同理。' },
    { t: 'RSI 相对强弱指标', cat: '技术指标', d: '衡量一段时间内涨跌力量对比，取值 0~100；通常 >70 视为超买、<30 视为超卖。' },
    { t: 'MACD', cat: '技术指标', d: '指数平滑异同移动平均线：DIF（快线）与 DEA（信号线）之差形成柱状图，用于判断趋势动能。' },
    { t: '布林带 BOLL', cat: '技术指标', d: '中轨为 MA20，上下轨为中轨 ± 2 倍标准差；价格触及上轨偏强、下轨偏弱，带宽反映波动。' },
    { t: 'KDJ 随机指标', cat: '技术指标', d: '由 RSV 计算 K、D、J 三线，对短期超买超卖敏感；K/D 在 80 以上偏超买，20 以下偏超卖。' },
    { t: 'ATR 真实波幅', cat: '技术指标', d: '平均真实波幅，综合跳空与当日振幅，常用于设置止损距离与仓位。' },
    { t: 'OBV 能量潮', cat: '技术指标', d: '按涨跌方向累加成交量，用来观察量能是否配合价格趋势。' },
    { t: 'CCI 顺势指标', cat: '技术指标', d: '衡量价格偏离统计平均的程度；通常 >+100 为强势、<−100 为弱势。' },
    { t: 'WR 威廉指标', cat: '技术指标', d: '（最高价 − 收盘价）÷（最高价 − 最低价）× 100；>80 偏超卖，<20 偏超买（国内常用口径）。' },
    { t: 'BIAS 乖离率', cat: '技术指标', d: '（收盘价 − MA）÷ MA × 100，衡量价格偏离均线的程度，过大时有回归压力。' },
    { t: 'DMI / ADX', cat: '技术指标', d: '动向指标：+DI 与 −DI 比较多空方向，ADX 衡量趋势强度；ADX 越高趋势越强。' },
    { t: 'VWAP 成交量加权均价', cat: '技术指标', d: '以成交量为权重的平均价格，机构常用来评估当日执行成本与多空分界。' },
    { t: '量价背离', cat: '技术指标', d: '价格创新高但成交量或指标未同步创新高，常提示上涨动能衰减。' },
    { t: '支撑位 / 压力位', cat: '技术指标', d: '价格下方买盘较强、可能止跌的区间为支撑；上方卖盘较强、可能受阻的区间为压力。' },
    { t: '超买 / 超卖', cat: '技术指标', d: '短期涨幅或指标过极端，买方力量可能透支（超买）；反之卖方力量透支为超卖。' },
    { t: '背离', cat: '技术指标', d: '价格与指标走势方向相反的现象，如价格新高而 RSI 走低，提示趋势可能减弱。' },

    /* ---- 交易制度 ---- */
    { t: 'T+1', cat: '交易制度', d: '当日买入的股票下一交易日才能卖出，A股采用；港股、美股为 T+0。' },
    { t: 'T+0', cat: '交易制度', d: '当日买入可当日卖出，资金与股份交收更快，港股与美股采用。' },
    { t: '涨跌停', cat: '交易制度', d: '交易所限制单日最大涨跌幅度的制度；A股主板 ±10%、ST ±5%、科创板/创业板 ±20%，港股美股无涨跌停。' },
    { t: '集合竞价', cat: '交易制度', d: '开盘前（或收盘）集中撮合、按最大成交量原则确定开盘价/收盘价的机制。' },
    { t: '连续竞价', cat: '交易制度', d: '交易时段内每笔委托按“价格优先、时间优先”逐笔撮合的机制。' },
    { t: '五档盘口', cat: '交易制度', d: '显示买一至买五、卖一至卖五的价位与挂单量，反映短期供需深度。' },
    { t: '买卖价差', cat: '交易制度', d: '卖一价与买一价之差，是立即成交的隐性成本；用基点（bp）表示，1bp = 0.01%。' },
    { t: '限价委托', cat: '交易制度', d: '指定最高买入价或最低卖出价，只在该价格或更优价格成交，未成交部分挂在订单簿等待。' },
    { t: '市价委托', cat: '交易制度', d: '不指定价格、按当前对手盘逐档成交的委托，成交快但大额单会产生滑点。' },
    { t: '滑点', cat: '交易制度', d: '预期成交价与实际成交价之间的偏差，常由市场波动、深度不足与延迟造成。' },
    { t: '冲击成本', cat: '交易制度', d: '大额订单吃掉多档盘口导致均价变差，并向市场传递供需信号推动价格进一步变动。' },
    { t: '佣金', cat: '交易制度', d: '券商按成交额收取的费用，通常有最低金额（如 A股最低 5 元）。' },
    { t: '印花税', cat: '交易制度', d: '按成交额征收的税费；A股仅卖出收取 0.05%，港股双边收取 0.1%（本模拟器口径）。' },
    { t: '过户费 / 交易征费', cat: '交易制度', d: '过户费为证券登记结算收取的小额费用（A股 0.001%）；交易征费为香港市场按成交额收取的监管费用。' },
    { t: '每手 / 整手', cat: '交易制度', d: '最小交易单位；A股与港股通常每手 100 股（港股由发行人决定），美股 1 股起。' },
    { t: '流动性', cat: '交易制度', d: '资产能快速、低冲击地买卖的能力；流动性好表现为价差小、盘口厚、成交活跃。' },
    { t: '做市商', cat: '交易制度', d: '持续报出买卖双向价格并提供流动性的机构，通过买卖价差与库存管理获利。' },
    { t: '订单簿', cat: '交易制度', d: '记录所有未成交限价买单与卖单的队列，按价格优先、时间优先撮合。' },
    { t: '融资融券', cat: '交易制度', d: '向券商借入资金买入（融资）或借入证券卖出（融券），放大收益也放大风险，需要抵押与利息。' },
    { t: 'ETF / 可转债', cat: '交易制度', d: 'ETF 是跟踪指数、可像股票一样买卖的基金；可转债是可按约定价格转成股票的债券。' },

    /* ---- 参与者与资金 ---- */
    { t: '散户', cat: '参与者与资金', d: '个人投资者，资金规模小、交易分散，容易受情绪与消息影响。' },
    { t: '机构投资者', cat: '参与者与资金', d: '公募、私募、保险、养老金等专业机构，资金量大、研究能力强，对价格影响显著。' },
    { t: '量化基金', cat: '参与者与资金', d: '依靠数学模型、统计套利与程序化执行进行交易的基金，擅长捕捉短期定价偏差。' },
    { t: '被动资金', cat: '参与者与资金', d: '跟踪指数的资金，按指数权重被动买卖，调样或纳入指数时会产生可预期的资金流。' },
    { t: '套利者', cat: '参与者与资金', d: '利用同一资产或相关资产之间的价差进行低风险对冲交易，促进价格回归一致。' },
    { t: '北向资金', cat: '参与者与资金', d: '通过沪深港通从香港市场流入 A 股的资金，常被视为外资风向标。' },
    { t: '主力资金 / 游资', cat: '参与者与资金', d: '主力通常指大资金机构；游资指追逐热点题材、持仓周期短的活跃资金。' },
    { t: '净流入 / 净流出', cat: '参与者与资金', d: '一段时间内主动买入金额减去主动卖出金额，反映资金方向。' },
    { t: '羊群效应', cat: '参与者与资金', d: '投资者忽略自身信息而跟随大众买卖，容易放大行情波动与泡沫。' },
    { t: '市场情绪', cat: '参与者与资金', d: '参与者整体偏乐观（贪婪）或偏悲观（恐慌）的程度，常用情绪指标与波动率衡量。' },

    /* ---- 风险指标 ---- */
    { t: '波动率', cat: '风险指标', d: '收益率的标准差，衡量价格波动幅度；年化波动率常按周期波动 × √年周期数换算。' },
    { t: '夏普比率', cat: '风险指标', d: '（年化收益 − 无风险利率）÷ 年化波动率，衡量每承担一单位总风险获得的超额回报。' },
    { t: '索提诺比率', cat: '风险指标', d: '（年化收益 − 无风险利率）÷ 下行波动率，只惩罚下跌波动，更适合评估非对称收益策略。' },
    { t: '卡玛比率', cat: '风险指标', d: '年化收益 ÷ 最大回撤，衡量单位回撤换来的收益。' },
    { t: '最大回撤', cat: '风险指标', d: '资产净值从历史高点到随后最低点的最大跌幅，反映最坏情况下的亏损深度。' },
    { t: 'VaR / CVaR', cat: '风险指标', d: 'VaR 是在给定置信水平下某段时间内的最大预期损失；CVaR（条件 VaR）是超过 VaR 时的平均损失，更保守。' },
    { t: '贝塔 Beta', cat: '风险指标', d: '个股相对市场基准的敏感度；Beta=1 与市场同步，>1 波动更大，<1 更稳。' },
    { t: '阿尔法 Alpha', cat: '风险指标', d: '剔除市场 Beta 风险后的超额收益，衡量策略或个股相对基准的真实超额表现。' },
    { t: '偏度 / 峰度', cat: '风险指标', d: '偏度衡量收益分布的不对称性；峰度衡量极端值出现的概率，高峰度意味着肥尾风险。' },
    { t: '信息比率', cat: '风险指标', d: '超额收益 ÷ 跟踪误差，衡量主动策略相对基准的稳定超额能力。' },
    { t: '胜率 / 盈亏比', cat: '风险指标', d: '胜率是盈利交易占比；盈亏比是平均盈利 ÷ 平均亏损；长期期望由两者共同决定。' },
    { t: '凯利公式', cat: '风险指标', d: 'f* = (bp − q) ÷ b，b 为盈亏比、p 为胜率、q = 1 − p，给出理论上最优下注比例；实战常用半凯利控制风险。' },

    /* ---- 策略工具 ---- */
    { t: '仓位管理', cat: '策略工具', d: '决定单笔交易投入多少资金。常见方法有固定比例、固定金额、按止损距离反推（风险百分比法）。' },
    { t: '止损 / 止盈', cat: '策略工具', d: '提前设定亏损或盈利目标价，触及后自动卖出；可限制单笔最大亏损并锁定利润。' },
    { t: '移动止损', cat: '策略工具', d: '止损价随价格上涨而上移，锁定已有盈利，同时给价格留出正常波动空间。' },
    { t: '定投 DCA', cat: '策略工具', d: '按固定周期投入固定金额，价格低时买得多、高时买得少，摊薄平均成本。' },
    { t: '网格交易', cat: '策略工具', d: '在区间内按等间距挂买单和卖单，低买高卖赚取波动；单边趋势中可能踏空或被套。' },
    { t: '双均线策略', cat: '策略工具', d: '快均线上穿慢均线买入、下穿卖出；简单直观，震荡市易产生反复止损。' },
    { t: '回测', cat: '策略工具', d: '用历史数据模拟策略交易，评估收益、回撤、交易次数与胜率；需计入手续费与滑点。' },
    { t: '未来函数 / 前视偏差', cat: '策略工具', d: '策略在决策时使用了当时还无法获得的数据，会虚增回测收益；本模拟器的本地预测与回测均避免使用未来数据。' },
    { t: '过拟合', cat: '策略工具', d: '策略参数过度贴合历史样本，导致样本外表现变差；应使用滚动或样本外检验。' },
    { t: '蒙特卡洛模拟', cat: '策略工具', d: '基于历史统计特征随机生成大量价格路径，估计收益分布、区间与尾部风险。' },
    { t: '再平衡', cat: '策略工具', d: '定期把组合权重调回目标比例，高抛低吸控制风险暴露。' },
    { t: '滑点 / 手续费敏感性', cat: '策略工具', d: '高频或小额交易对费率非常敏感；回测时应把佣金、印花税与滑点计入成本。' },
  ];

  /* ================= 扩展技术指标 ================= */
  function sma(arr, n) {
    if (!arr.length || n <= 0) return null;
    const a = arr.slice(-n);
    return a.reduce(function (x, y) { return x + y; }, 0) / a.length;
  }
  function pctChange(a, b) { return b ? (a - b) / b * 100 : 0; }

  /* bars: [{o,h,l,c,v}]，返回扩展指标（样本不足时返回 ok:false 或 null 字段） */
  function extraIndicators(bars) {
    const out = { ok: false };
    if (!bars || bars.length < 15) return out;
    const n = bars.length;
    const closes = bars.map(function (b) { return b.c; });
    const highs = bars.map(function (b) { return b.h; });
    const lows = bars.map(function (b) { return b.l; });
    const vols = bars.map(function (b) { return b.v || 0; });
    const i = n - 1;

    // KDJ (9,3,3)
    let K = 50, D = 50, J = 50;
    for (let k = 8; k < n; k++) {
      let hh = -Infinity, ll = Infinity;
      for (let j = k - 8; j <= k; j++) { hh = Math.max(hh, highs[j]); ll = Math.min(ll, lows[j]); }
      const rsv = hh === ll ? 50 : (closes[k] - ll) / (hh - ll) * 100;
      K = K * 2 / 3 + rsv / 3;
      D = D * 2 / 3 + K / 3;
      J = 3 * K - 2 * D;
    }

    // ATR(14)：简单平均 TR
    let trSum = 0;
    for (let k = n - 14; k < n; k++) {
      const pc = k > 0 ? closes[k - 1] : closes[k];
      trSum += Math.max(highs[k] - lows[k], Math.abs(highs[k] - pc), Math.abs(lows[k] - pc));
    }
    const atr14 = trSum / 14;

    // OBV
    let obv = 0;
    for (let k = 1; k < n; k++) {
      if (closes[k] > closes[k - 1]) obv += vols[k];
      else if (closes[k] < closes[k - 1]) obv -= vols[k];
    }

    // CCI(14)
    const tp = [];
    for (let k = 0; k < n; k++) tp.push((highs[k] + lows[k] + closes[k]) / 3);
    const winTp = tp.slice(-14);
    const tpMa = winTp.reduce(function (a, b) { return a + b; }, 0) / 14;
    const tpMd = winTp.reduce(function (a, b) { return a + Math.abs(b - tpMa); }, 0) / 14;
    const cci14 = tpMd > 0 ? (tp[i] - tpMa) / (0.015 * tpMd) : 0;

    // WR(14)：>80 超卖，<20 超买（国内常用口径）
    let wrH = -Infinity, wrL = Infinity;
    for (let k = n - 14; k < n; k++) { wrH = Math.max(wrH, highs[k]); wrL = Math.min(wrL, lows[k]); }
    const wr14 = wrH === wrL ? 50 : (wrH - closes[i]) / (wrH - wrL) * 100;

    // BIAS 乖离率
    const bias6 = pctChange(closes[i], sma(closes, 6));
    const bias12 = pctChange(closes[i], sma(closes, 12));
    const bias24 = n >= 24 ? pctChange(closes[i], sma(closes, 24)) : null;

    // DMI / ADX(14)
    let smPlus = 0, smMinus = 0, smTR = 0;
    const dxs = [];
    for (let k = 1; k < n; k++) {
      const upMove = highs[k] - highs[k - 1];
      const downMove = lows[k - 1] - lows[k];
      const plusDM = upMove > downMove && upMove > 0 ? upMove : 0;
      const minusDM = downMove > upMove && downMove > 0 ? downMove : 0;
      const pc = closes[k - 1];
      const tr = Math.max(highs[k] - lows[k], Math.abs(highs[k] - pc), Math.abs(lows[k] - pc));
      if (k === n - 1) {
        // 最近 14 根汇总
        smPlus = 0; smMinus = 0; smTR = 0;
        for (let m = Math.max(1, n - 14); m < n; m++) {
          const um = highs[m] - highs[m - 1], dm = lows[m - 1] - lows[m];
          if (um > dm && um > 0) smPlus += um;
          if (dm > um && dm > 0) smMinus += dm;
          const p2 = closes[m - 1];
          smTR += Math.max(highs[m] - lows[m], Math.abs(highs[m] - p2), Math.abs(lows[m] - p2));
        }
      }
      if (smTR > 0 && k >= 14) {
        const pdi = 100 * smPlus / smTR, mdi = 100 * smMinus / smTR;
        dxs.push((pdi + mdi) > 0 ? 100 * Math.abs(pdi - mdi) / (pdi + mdi) : 0);
      }
    }
    // 简化 ADX：用最近 14 根逐根 +DI / -DI 的 DX 平均
    const recent = [];
    let trSum2 = 0, plusSum = 0, minusSum = 0;
    for (let m = Math.max(1, n - 14); m < n; m++) {
      const um = highs[m] - highs[m - 1], dm = lows[m - 1] - lows[m];
      if (um > dm && um > 0) plusSum += um;
      if (dm > um && dm > 0) minusSum += dm;
      const p2 = closes[m - 1];
      trSum2 += Math.max(highs[m] - lows[m], Math.abs(highs[m] - p2), Math.abs(lows[m] - p2));
    }
    const pdi = trSum2 > 0 ? 100 * plusSum / trSum2 : 0;
    const mdi = trSum2 > 0 ? 100 * minusSum / trSum2 : 0;
    let adx = 0;
    if (dxs.length) adx = dxs.slice(-14).reduce(function (a, b) { return a + b; }, 0) / Math.min(14, dxs.length);
    else adx = (pdi + mdi) > 0 ? 100 * Math.abs(pdi - mdi) / (pdi + mdi) : 0;

    // VWAP（样本内成交量加权均价）
    let pv = 0, vv = 0;
    for (let k = 0; k < n; k++) { pv += tp[k] * vols[k]; vv += vols[k]; }
    const vwap = vv > 0 ? pv / vv : closes[i];

    // 量比：近 5 根平均量 / 近 20 根平均量
    const vol5 = sma(vols, 5) || 0;
    const vol20 = n >= 20 ? (sma(vols, 20) || 0) : vol5;
    const vlRatio = vol20 > 0 ? vol5 / vol20 : 0;

    out.ok = true;
    out.kdj = { k: K, d: D, j: J };
    out.atr14 = atr14;
    out.atrPct = closes[i] > 0 ? atr14 / closes[i] * 100 : 0;
    out.obv = obv;
    out.cci14 = cci14;
    out.wr14 = wr14;
    out.bias6 = bias6; out.bias12 = bias12; out.bias24 = bias24;
    out.dmi = { pdi: pdi, mdi: mdi, adx: adx };
    out.vwap = vwap;
    out.volRatio = vlRatio;
    out.ma = { ma5: sma(closes, 5), ma10: sma(closes, 10), ma20: sma(closes, 20), ma60: n >= 60 ? sma(closes, 60) : null };
    return out;
  }

  /* ================= 风险统计 ================= */
  /* values 为等间隔价格/净值序列；periodsPerYear 默认 252 期/年 */
  function riskStats(values, opts) {
    if (!values || values.length < 12) return null;
    const o = opts || {};
    const ppy = o.periodsPerYear || 252;
    const rf = o.rf !== undefined ? o.rf : 0.02;
    const rets = [];
    for (let i = 1; i < values.length; i++) {
      if (values[i - 1] > 0) rets.push(values[i] / values[i - 1] - 1);
    }
    const n = rets.length;
    if (n < 2) return null;
    const mean = rets.reduce(function (a, b) { return a + b; }, 0) / n;
    let varSum = 0, downSum = 0, downN = 0;
    for (let i = 0; i < n; i++) {
      const d = rets[i] - mean;
      varSum += d * d;
      if (rets[i] < 0) { downSum += rets[i] * rets[i]; downN++; }
    }
    const std = Math.sqrt(varSum / n);
    const downStd = downN > 0 ? Math.sqrt(downSum / n) : 0;
    const annVol = std * Math.sqrt(ppy);
    const annRet = mean * ppy;
    const sharpe = annVol > 0 ? (annRet - rf) / annVol : 0;
    const downAnn = downStd * Math.sqrt(ppy);
    const sortino = downAnn > 0 ? (annRet - rf) / downAnn : 0;
    // 最大回撤
    let peak = values[0], maxDD = 0;
    for (let i = 0; i < values.length; i++) {
      if (values[i] > peak) peak = values[i];
      const dd = peak > 0 ? (peak - values[i]) / peak : 0;
      if (dd > maxDD) maxDD = dd;
    }
    const calmar = maxDD > 0 ? annRet / maxDD : 0;
    // 偏度 / 峰度
    let m3 = 0, m4 = 0;
    for (let i = 0; i < n; i++) {
      const d = (rets[i] - mean) / (std || 1);
      m3 += d * d * d; m4 += d * d * d * d;
    }
    const skew = m3 / n;
    const kurt = m4 / n - 3;
    // 历史模拟 VaR / CVaR（95%）
    const sorted = rets.slice().sort(function (a, b) { return a - b; });
    const cut = Math.max(0, Math.floor(n * 0.05));
    const var95 = sorted[cut] !== undefined ? sorted[cut] : sorted[0];
    const tail = sorted.slice(0, Math.max(1, cut + 1));
    const cvar95 = tail.reduce(function (a, b) { return a + b; }, 0) / tail.length;
    const totalRet = values[values.length - 1] / values[0] - 1;
    return {
      samples: n, totalRet: totalRet, annRet: annRet, annVol: annVol,
      sharpe: sharpe, sortino: sortino, calmar: calmar, maxDrawdown: maxDD,
      var95: var95, cvar95: cvar95, skew: skew, excessKurt: kurt,
      winRate: rets.filter(function (x) { return x > 0; }).length / n,
      periodsPerYear: ppy, rf: rf,
    };
  }

  /* ================= 小工具计算器 ================= */
  /* 仓位计算器：按单笔最大亏损比例与止损距离反推股数 */
  function positionSize(o) {
    o = o || {};
    const capital = Number(o.capital) || 0, riskPct = Number(o.riskPct) || 0;
    const entry = Number(o.entry) || 0, stop = Number(o.stop) || 0;
    if (!(capital > 0) || !(riskPct > 0) || !(entry > 0) || !(stop > 0)) return { ok: false, error: '请填写有效的资金、风险比例、入场价与止损价' };
    if (riskPct > 100) return { ok: false, error: '风险比例不能超过 100%' };
    if (stop >= entry) return { ok: false, error: '止损价必须低于入场价' };
    const riskAmount = capital * riskPct / 100;
    const perShareRisk = entry - stop;
    let qty = Math.floor(riskAmount / perShareRisk);
    const maxAffordable = Math.floor(capital / entry);
    const capped = qty > maxAffordable;
    qty = Math.min(qty, maxAffordable);
    const value = qty * entry;
    return {
      ok: true, riskAmount: riskAmount, perShareRisk: perShareRisk, perShareRiskPct: perShareRisk / entry,
      qty: qty, positionValue: value, actualRisk: qty * perShareRisk,
      actualRiskPct: capital > 0 ? qty * perShareRisk / capital : 0,
      usagePct: capital > 0 ? value / capital : 0, capped: capped,
    };
  }

  /* 盈亏平衡价：买入费率 buyFeeRate 与卖出费率 sellFeeRate 为小数（0.0003 = 0.03%） */
  function breakEvenPrice(o) {
    o = o || {};
    const buy = Number(o.buyPrice) || 0;
    const fb = Math.max(0, Number(o.buyFeeRate) || 0);
    const fs = Math.min(0.99, Math.max(0, Number(o.sellFeeRate) || 0));
    if (!(buy > 0)) return { ok: false, error: '请输入有效的买入价' };
    const price = buy * (1 + fb) / (1 - fs);
    return { ok: true, buyPrice: buy, breakEven: price, gainPct: price / buy - 1, feeRate: fb + fs };
  }

  /* 复利计算器 */
  function compound(o) {
    o = o || {};
    const principal = Number(o.principal) || 0, rate = Number(o.rate) || 0, periods = Math.floor(Number(o.periods) || 0);
    if (!(principal > 0)) return { ok: false, error: '请输入有效本金' };
    if (periods < 0 || periods > 10000) return { ok: false, error: '期数需在 0~10000 之间' };
    const final = principal * Math.pow(1 + rate, periods);
    return { ok: true, principal: principal, final: final, profit: final - principal, multiple: final / principal, periods: periods };
  }

  /* 定投回测：每 every 根 K 线投入 amount，对照一次性买入 */
  function dca(closes, amount, every) {
    if (!closes || closes.length < 2) return { ok: false, error: '样本不足' };
    amount = Number(amount) || 0; every = Math.max(1, Math.floor(Number(every) || 5));
    if (!(amount > 0)) return { ok: false, error: '请输入有效定投金额' };
    let invested = 0, shares = 0, buys = 0;
    for (let i = 0; i < closes.length; i += every) {
      if (closes[i] > 0) { shares += amount / closes[i]; invested += amount; buys++; }
    }
    const last = closes[closes.length - 1];
    const finalValue = shares * last;
    const holdRet = closes[0] > 0 ? last / closes[0] - 1 : 0;
    return {
      ok: true, invested: invested, buys: buys, shares: shares, avgCost: shares > 0 ? invested / shares : 0,
      finalValue: finalValue, ret: invested > 0 ? finalValue / invested - 1 : 0, holdRet: holdRet,
      endPrice: last,
    };
  }

  /* 网格计划：lower~upper 均分 grids 格，每格分配一份资金 */
  function gridPlan(o) {
    o = o || {};
    const lower = Number(o.lower) || 0, upper = Number(o.upper) || 0;
    const grids = Math.floor(Number(o.grids) || 0), capital = Number(o.capital) || 0;
    if (!(lower > 0) || !(upper > lower)) return { ok: false, error: '区间无效：上限需大于下限且下限大于 0' };
    if (grids < 2 || grids > 200) return { ok: false, error: '网格数量需在 2~200 之间' };
    if (!(capital > 0)) return { ok: false, error: '请输入有效资金' };
    const step = (upper - lower) / grids;
    const perGrid = capital / grids;
    const levels = [];
    let totalCost = 0;
    for (let i = 0; i <= grids; i++) {
      const price = lower + step * i;
      const qty = Math.floor(perGrid / price);
      levels.push({ price: price, qty: qty, cost: qty * price });
      if (i < grids) totalCost += qty * price;
    }
    return {
      ok: true, step: step, stepPct: step / lower, perGrid: perGrid, grids: grids,
      levels: levels, totalCost: totalCost, leftover: capital - totalCost,
    };
  }

  /* 凯利公式：winProb 为胜率 0~1，payoff 为盈亏比 b（平均盈利 ÷ 平均亏损） */
  function kelly(o) {
    o = o || {};
    const p = Number(o.winProb), b = Number(o.payoff);
    if (!(p >= 0 && p <= 1) || !(b > 0)) return { ok: false, error: '胜率需在 0~100% 且盈亏比需大于 0' };
    const q = 1 - p;
    const edge = b * p - q;
    const full = Math.max(0, edge / b);
    return {
      ok: true, p: p, q: q, b: b, edge: edge, full: full, half: full / 2, positive: edge > 0,
      note: edge > 0 ? ('正期望：理论下注 ' + (full * 100).toFixed(1) + '%，半凯利 ' + (full / 2 * 100).toFixed(1) + '%（实战通常再打折以控制回撤）') : '负期望：长期重复下注会亏损，理论最优仓位为 0（不下注）',
    };
  }

  /* 模拟标的估值参考（全部基于模拟字段，不伪装成真实基本面） */
  function valuation(world, stock) {
    if (!world || !stock) return null;
    const price = stock.price || 0, shares = stock.shares || 0;
    const fv = stock.fairValue || price;
    return {
      price: price, fairValue: fv, deviation: fv > 0 ? price / fv - 1 : 0,
      marketCap: price * shares, shares: shares, beta: stock.beta || 0,
      annVol: stock.vol || 0, liquidity: stock.liquidity || 0, sector: stock.sector || '',
    };
  }

  MS.Tools = {
    TERM_CATS, TERMS,
    extraIndicators, riskStats,
    positionSize, breakEvenPrice, compound, dca, gridPlan, kelly, valuation,
  };
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : globalThis));
if (typeof module !== 'undefined' && module.exports) module.exports = (typeof window !== 'undefined' ? window : globalThis).MS;
