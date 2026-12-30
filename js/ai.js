/* ai.js — AI 解说（本地模板默认零 Token，可选 OpenAI 兼容 API；失败回退本地；绝不干预撮合/价格） */
(function (root) {
  'use strict';
  const MS = root.MS = root.MS || {};

  const DEFAULT_CFG = {
    enabled: false,              // 总开关，默认关闭
    localTemplate: true,         // 本地模板解说
    features: {                  // 每功能独立开关
      commentary: false, marketBrief: false, eventNarration: false, stockComment: false, riskHint: false,
    },
    provider: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: '', model: 'gpt-4o-mini',
    tokenBudget: 60000, tokensUsed: 0, temperature: 0.7, failCount: 0, lastError: null,
  };

  function ensureCfg() {
    if (!MS.AIConfig) MS.AIConfig = JSON.parse(JSON.stringify(DEFAULT_CFG));
    const c = MS.AIConfig;
    c.features = Object.assign({ commentary: false, marketBrief: false, eventNarration: false, stockComment: false, riskHint: false }, c.features || {});
    return c;
  }
  /* 估算 token（中文按 1.5 字/token 保守估计） */
  function estimateTokens(text) { return Math.ceil((text || '').length / 1.4); }

  function localCommentary(world, ctx) {
    ctx = ctx || {};
    const idxRet = ctx.indexRet !== undefined ? ctx.indexRet : 0;
    const sent = world.marketSentiment || 0;
    const tone = sent > 0.25 ? '情绪偏暖' : sent < -0.25 ? '情绪偏冷' : '情绪平稳';
    const dir = idxRet > 0.002 ? '小幅上行' : idxRet < -0.002 ? '震荡回落' : '窄幅波动';
    const ev = world.events && world.events.length ? world.events[world.events.length - 1] : null;
    let line = '大盘指数' + dir + '，市场' + tone + '（' + (sent * 100).toFixed(1) + '）。';
    if (ev) line += ' 近期焦点：「' + ev.title + '」。';
    const hot = world.stocks.slice().sort(function (a, b) { return Math.abs(Math.log(b.price / Math.max(0.01, b.prevClose))) - Math.abs(Math.log(a.price / Math.max(0.01, a.prevClose))); })[0];
    if (hot) line += ' 波动最大的是 ' + hot.name + '（' + hot.symbol + '），现价 ' + hot.price.toFixed(2) + '。';
    line += ' 以上为本地模板解说，不构成投资建议。';
    return line;
  }

  function localEventNarration(ev) {
    if (!ev) return '';
    const dir = ev.impact > 0.01 ? '偏利好' : ev.impact < -0.01 ? '偏利空' : '影响中性';
    let t = '【' + (ev.title || '市场事件') + '】' + (ev.description || '');
    t += ' 该消息' + dir + (ev.scope === 'stock' ? '，影响个股 ' + (ev.symbols || []).join('、') : ev.scope === 'sector' ? '，影响板块 ' + (ev.sectors || []).join('、') : '，影响全市场') + '。';
    return t;
  }

  function localStockComment(world, stock, pred) {
    const closes = stock.history.map(function (b) { return b.c; });
    const ind = { rsi: 50, macd: 0, trend: '震荡' };
    if (closes.length > 26) {
      const p = MS.Predict.indicatorsFromCloses(closes);
      ind.rsi = p.rsi14 || 50;
      ind.macd = p.macd ? p.macd.macd : 0;
      ind.trend = p.ma5 > p.ma20 ? '短期均线在长期均线上方' : '短期均线在长期均线下方';
    }
    let s = stock.name + '（' + stock.symbol + '）现价 ' + stock.price.toFixed(2) + '，MA 形态：' + ind.trend + '，RSI ' + ind.rsi.toFixed(0) + '，MACD ' + (ind.macd >= 0 ? '多头' : '空头') + '。';
    if (pred && pred.combined) s += ' 本地组合模型给出上涨/下跌/震荡概率 ' + (pred.combined.up * 100).toFixed(0) + '%/' + (pred.combined.down * 100).toFixed(0) + '%/' + (pred.combined.flat * 100).toFixed(0) + '%。';
    if (stock.fairValue > stock.price * 1.05) s += ' 当前价格低于模型公允值，存在均值回归可能。';
    else if (stock.fairValue < stock.price * 0.95) s += ' 当前价格高于模型公允值，注意回调风险。';
    return s + ' 仅供参考，不构成投资建议。';
  }

  function localRiskHint(world, stock) {
    const sent = world.marketSentiment || 0;
    const vol = stock ? stock.vol : 0.3;
    return '风险提示：' + (vol > 0.4 ? '该股波动率较高，' : '') + (Math.abs(sent) > 0.4 ? '市场情绪极端，' : '') + '建议控制仓位、设置止损，不要满仓追涨杀跌。';
  }

  /* 调用 OpenAI 兼容接口（可选）。返回 {ok, text, tokens} 或 {ok:false, error}；不修改世界状态 */
  async function callRemote(cfg, messages, maxTokens) {
    if (!cfg.enabled) return { ok: false, error: 'AI 功能未开启' };
    if (!cfg.baseUrl || !cfg.apiKey) return { ok: false, error: '未配置 API 地址或密钥' };
    const c = ensureCfg();
    if (c.tokensUsed >= c.tokenBudget) return { ok: false, error: 'Token 预算已用尽（' + c.tokensUsed + '/' + c.tokenBudget + '）' };
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 15000) : null;
    try {
      const url = c.baseUrl.replace(/\/+$/, '') + '/chat/completions';
      const body = {
        model: c.model || 'gpt-4o-mini', temperature: Number(c.temperature) || 0.7,
        max_tokens: maxTokens || 180, messages: messages,
      };
      const res = await fetch(url, {
        method: 'POST', signal: ctrl ? ctrl.signal : undefined,
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + c.apiKey },
        body: JSON.stringify(body),
      });
      if (!res.ok) { const t = await res.text().catch(function () { return ''; }); throw new Error('HTTP ' + res.status + (t ? ' ' + t.slice(0, 120) : '')); }
      const data = await res.json();
      const text = data && data.choices && data.choices[0] && data.choices[0].message ? data.choices[0].message.content : '';
      if (!text) throw new Error('返回内容为空');
      const usage = (data.usage && data.usage.total_tokens) || estimateTokens(JSON.stringify(messages)) + estimateTokens(text);
      c.tokensUsed += usage;
      c.failCount = 0; c.lastError = null;
      return { ok: true, text: text, tokens: usage, remote: true };
    } catch (e) {
      c.failCount++; c.lastError = e.message || String(e);
      return { ok: false, error: c.lastError };
    } finally { if (timer) clearTimeout(timer); }
  }

  function buildPrompt(world, kind, ctx) {
    const sys = '你是一名冷静、客观的股票模拟盘解说员，用简短中文解说虚拟市场行情，不预测真实市场，不给出买卖指令，不编造数据，只依据提供的上下文。';
    let user = '当前虚拟世界：' + world.name + '，市场 ' + world.market + '，模式 ' + world.mode + '，模拟周期 ' + world.tick;
    if (kind === 'marketBrief') {
      user += '\n市场情绪 ' + (world.marketSentiment * 100).toFixed(1) + '%，指数 ' + world.index.value.toFixed(1) + '。请用不超过120字做一份盘面简报。';
    } else if (kind === 'stockComment' && ctx && ctx.stock) {
      const s = ctx.stock;
      user += '\n个股 ' + s.name + '(' + s.symbol + ') 现价 ' + s.price.toFixed(2) + '，涨跌幅相对昨收 ' + (((s.price / s.prevClose) - 1) * 100).toFixed(2) + '%，换手/流动性参考 ' + s.liquidity + '。请用不超过120字点评。';
    } else if (kind === 'eventNarration' && ctx && ctx.event) {
      user += '\n事件：' + ctx.event.title + '。' + (ctx.event.description || '') + ' 请用不超过100字解读影响。';
    } else if (kind === 'riskHint' && ctx && ctx.stock) {
      user += '\n请针对 ' + ctx.stock.name + ' 给出不超过80字的风险提示。';
    } else {
      user += '\n请用不超过100字做盘面简评。';
    }
    return [{ role: 'system', content: sys }, { role: 'user', content: user }];
  }

  /* 统一入口：feature 名对应 features 开关；enabled=false 或开关关闭时返回本地模板或空 */
  async function explain(world, feature, ctx) {
    ctx = ctx || {};
    const c = ensureCfg();
    let localText = '';
    if (feature === 'commentary') localText = localCommentary(world, ctx);
    else if (feature === 'marketBrief') localText = localCommentary(world, ctx);
    else if (feature === 'eventNarration') localText = localEventNarration(ctx.event);
    else if (feature === 'stockComment') localText = localStockComment(world, ctx.stock, ctx.pred);
    else if (feature === 'riskHint') localText = localRiskHint(world, ctx.stock);

    const featureOn = c.enabled && c.features && c.features[feature];
    if (!featureOn) {
      if (c.localTemplate && localText) return { ok: true, text: localText, source: 'local', fallback: true };
      return { ok: false, text: '', error: 'AI 功能未开启（默认零 Token）' };
    }
    // 先尝试远端，失败回退本地模板
    if (c.apiKey && c.baseUrl) {
      const r = await callRemote(c, buildPrompt(world, feature, ctx), 220);
      if (r.ok) return { ok: true, text: r.text, source: 'remote', tokens: r.tokens };
      if (c.localTemplate && localText) return { ok: true, text: localText, source: 'local', fallback: true, warning: '远端调用失败，已回退本地模板：' + r.error };
      return { ok: false, text: '', error: r.error };
    }
    if (c.localTemplate && localText) return { ok: true, text: localText, source: 'local' };
    return { ok: false, text: '', error: '未配置远端 API 且本地模板已关闭' };
  }

  /* 让 AI 生成一个事件（仅结构化文本，由本地引擎决定价格影响；AI 不直接干预撮合） */
  async function generateEvent(world, ctx) {
    const c = ensureCfg();
    if (!(c.enabled && c.features && c.features.eventNarration && c.apiKey)) return null;
    const r = await callRemote(c, [
      { role: 'system', content: '你是股票模拟游戏的事件生成器，只输出 JSON。' },
      { role: 'user', content: '生成一条虚拟市场事件，JSON 字段：scope(stock|sector|market), symbol(若scope=stock), sector(若scope=sector), title, description, impact(-0.06到0.06之间的小数), remaining(20-200整数)。可选股票：' + world.stocks.slice(0, 12).map(function (s) { return s.symbol + ':' + s.name; }).join(',') + ' 可选板块：' + world.sectors.map(function (s) { return s.name; }).join(',') + '。只输出 JSON。' },
    ], 200);
    if (!r.ok) return null;
    try {
      const m = r.text.match(/\{[\s\S]*\}/);
      if (!m) return null;
      const parsed = JSON.parse(m[0]);
      return MS.Events.fromAI(world, parsed);
    } catch (e) { return null; }
  }

  MS.AI = { DEFAULT_CFG, ensureCfg, estimateTokens, localCommentary, localEventNarration, localStockComment, localRiskHint, callRemote, explain, generateEvent };
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : globalThis));
if (typeof module !== 'undefined' && module.exports) module.exports = (typeof window !== 'undefined' ? window : globalThis).MS;
