/* ui2.js — 市场全景 / AI 实验室 / 算法竞技场 / 世界管理 / 成长任务 / 设置 页面 + 全部交互动作 */
(function (root) {
  'use strict';
  const MS = root.MS = root.MS || {};
  const U = MS.util, esc = U.escapeHtml;
  const UI = MS.UI;
  const H = UI.helpers;
  const cls = H.cls, money = H.money, cssVar = H.cssVar;
  const A = UI.actions, I = UI.inputs;

  function app() { return MS.app; }
  function world() { return MS.app && MS.app.world; }
  function fmtTime(ts) {
    try { const d = new Date(ts); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); } catch (e) { return '--'; }
  }

  /* ================= 页面：市场全景 ================= */
  UI.renderOverview = function (appObj) {
    const w = appObj.world; if (!w) return H.emptyView();
    const sent = w.marketSentiment || 0;
    const c = { up: 0, down: 0, flat: 0 }, avg = w.stocks.reduce(function (a, s) { return a + H.chg(w, s).pct; }, 0) / Math.max(1, w.stocks.length);
    let limitUpN = 0, limitDownN = 0, haltedN = 0;
    w.stocks.forEach(function (s) {
      const p = H.chg(w, s).pct;
      if (p > 0.0001) c.up++; else if (p < -0.0001) c.down++; else c.flat++;
      if ((s.haltedUntil || 0) > w.tick) haltedN++;
      else if (MS.Data.isRealistic(w) && s.limitUp && s.price >= s.limitUp - 1e-9) limitUpN++;
      else if (MS.Data.isRealistic(w) && s.limitDown && s.price <= s.limitDown + 1e-9) limitDownN++;
    });
    // 板块统计
    const secs = w.sectors.map(function (sec) {
      const list = w.stocks.filter(function (s) { return s.sector === sec.name; });
      const chgAvg = list.reduce(function (a, s) { return a + H.chg(w, s).pct; }, 0) / Math.max(1, list.length);
      const leader = list.slice().sort(function (a, b) { return H.chg(w, b).pct - H.chg(w, a).pct; })[0];
      return { name: sec.name, chg: chgAvg, flow: sec.flow || 0, n: list.length, leader: leader, factor: sec.factor || 0 };
    }).sort(function (a, b) { return b.chg - a.chg; });

    let html = '<div class="page-head"><div><h2>市场全景</h2><p>' + esc(w.name) + ' · ' + MS.Clock.fmtDate(w.tick) + ' · ' + esc(MS.Data.modeOf(w).name) + '</p></div>' +
      '<div class="row"><button class="btn sm primary" data-act="ov-ai" ' + (UI.state.aiBusy ? 'disabled' : '') + '>' + (UI.state.aiBusy ? '生成中…' : 'AI 盘面简报') + '</button></div></div>';

    if (UI.state.aiHome && UI.state.aiHome.overview) {
      html += '<div class="card tight mb12" style="margin-bottom:12px"><div class="ai-output"><span class="src">' + esc(UI.state.aiHome.overview.source === 'remote' ? '远端 AI' : '本地模板') + '</span>\n' + esc(UI.state.aiHome.overview.text) + '</div></div>';
    }

    html += '<div class="grid c4">' +
      '<div class="card"><div class="card-title">涨跌分布</div><div class="row" style="font-size:20px;font-weight:800"><span class="up">' + c.up + '</span><span class="muted" style="font-size:14px">涨</span><span class="down">' + c.down + '</span><span class="muted" style="font-size:14px">跌</span><span>' + c.flat + '</span><span class="muted" style="font-size:14px">平</span></div>' +
      '<div class="progress thin mt8"><i style="width:' + (c.up / Math.max(1, w.stocks.length) * 100).toFixed(0) + '%;background:var(--up)"></i></div><div class="tiny muted mt8">平均涨跌 ' + U.fmtPct(avg) + ' · 涨停 ' + limitUpN + ' · 跌停 ' + limitDownN + ' · 停牌 ' + haltedN + '</div></div>' +
      '<div class="card"><div class="card-title">虚拟指数</div><div style="font-size:22px;font-weight:800">' + w.index.value.toFixed(2) + '</div><div class="tiny muted">历史 ' + w.index.history.length + ' 个采样点</div></div>' +
      '<div class="card"><div class="card-title">市场情绪</div><div class="row"><span class="badge ' + (sent > 0.2 ? 'up-bg' : sent < -0.2 ? 'down-bg' : '') + '" style="font-size:14px;padding:4px 12px">' + (sent > 0 ? '+' : '') + (sent * 100).toFixed(1) + '</span><span class="small muted">' + (sent > 0.35 ? '贪婪' : sent > 0.15 ? '偏暖' : sent < -0.35 ? '恐慌' : sent < -0.15 ? '偏冷' : '中性') + '</span></div>' +
      '<div class="sentiment-bar mt8"><span class="down tiny">恐慌</span><div class="track"><div class="marker" style="left:' + (50 + sent * 45) + '%"></div></div><span class="up tiny">贪婪</span></div></div>' +
      '<div class="card"><div class="card-title">市场因子</div><div class="row"><span class="badge">宏观因子 ' + ((w.marketFactor || 0) * 100).toFixed(3) + '%</span><span class="badge">事件 ' + w.events.length + ' 个</span><span class="badge">Agent ' + w.agents.length + '</span></div>' +
      '<div class="tiny muted mt8">模拟周期 ' + U.fmtNum(w.tick, 0) + ' · K线 ' + U.fmtNum(w.tradeTick, 0) + ' 根</div></div>' +
      '</div>';

    html += '<div class="grid c2 mt12">' +
      '<div class="card"><div class="card-title">指数走势 <small>每 5 tick 采样</small></div><canvas id="ov-index" style="width:100%"></canvas></div>' +
      '<div class="card"><div class="card-title">情绪与资金流 <small>情绪(蓝) / 净资金流(橙，归一到全市场流动性)</small></div><canvas id="ov-sent" style="width:100%"></canvas></div>' +
      '</div>';

    html += '<div class="grid c2 mt12">' +
      '<div class="card"><div class="card-title">板块表现 <small>按平均涨跌幅排序</small></div><div class="table-wrap"><table class="tbl"><thead><tr><th>板块</th><th>平均涨跌</th><th>成分股</th><th>净资金流</th><th>领涨股</th></tr></thead><tbody>' +
      secs.map(function (s) {
        return '<tr><td><b>' + esc(s.name) + '</b></td><td class="' + cls(s.chg) + '">' + U.fmtPct(s.chg) + '</td><td>' + s.n + '</td>' +
          '<td class="' + (s.flow > 0 ? 'up' : s.flow < 0 ? 'down' : 'muted') + '">' + (s.flow >= 0 ? '+' : '-') + U.fmtMoney(Math.abs(s.flow), w.currency) + '</td>' +
          '<td>' + (s.leader ? esc(s.leader.name) + ' <span class="' + cls(H.chg(w, s.leader).pct) + '">' + U.fmtPct(H.chg(w, s.leader).pct) + '</span>' : '--') + '</td></tr>';
      }).join('') + '</tbody></table></div></div>' +
      '<div class="card"><div class="card-title">进行中的市场事件 <small>' + w.events.length + ' 个</small></div>' +
      (w.events.length ? '<div class="news-list">' + w.events.slice().reverse().map(function (ev) {
        return '<div class="news-item"><div class="ttl"><span class="badge">' + esc(MS.Events.TYPE_LABEL[ev.type] || '事件') + '</span>' + esc(ev.title) + '<span class="badge ' + (ev.impact > 0.005 ? 'up-bg' : ev.impact < -0.005 ? 'down-bg' : '') + '">' + U.fmtPct(ev.impact * 10, 1) + '</span></div>' +
          '<div class="dsc">' + esc(ev.description || '') + '</div><div class="meta"><span>剩余 ' + ev.remaining + ' / ' + ev.total + ' tick</span><span>' + (ev.scope === 'stock' ? '个股 ' + (ev.symbols || []).join('、') : ev.scope === 'sector' ? '板块 ' + (ev.sectors || []).join('、') : '全市场') + '</span><span>' + (ev.source === 'ai' ? 'AI 生成' : '本地引擎') + '</span></div></div>';
      }).join('') + '</div>' : '<div class="muted small">当前没有进行中的事件。事件会随机出现，也会受市场情绪影响方向。</div>') +
      '<div class="row mt8"><button class="btn sm" data-act="ov-ai-event">AI 解读最新事件</button></div></div>' +
      '</div>';

    // Agent 分布与活动
    const byType = {};
    w.agents.forEach(function (a) { const t = byType[a.type] || (byType[a.type] = { n: 0, cash: 0 }); t.n++; t.cash += a.cash; });
    html += '<div class="grid c2 mt12">' +
      '<div class="card"><div class="card-title">市场参与者（Agent） <small>' + w.agents.length + ' 个 · 9 类</small></div><div class="table-wrap"><table class="tbl"><thead><tr><th>类型</th><th>数量</th><th>合计现金</th><th>占比</th></tr></thead><tbody>' +
      MS.Agents.TYPES.map(function (t) {
        const d = byType[t.type] || { n: 0, cash: 0 };
        return '<tr><td>' + esc(t.label) + '</td><td>' + d.n + '</td><td>' + U.fmtMoney(d.cash, w.currency) + '</td><td>' + (d.n / Math.max(1, w.agents.length) * 100).toFixed(1) + '%</td></tr>';
      }).join('') + '</tbody></table></div></div>' +
      '<div class="card"><div class="card-title">最新 Agent 交易动态 <small>最近 ' + Math.min(10, (w.agentActivity || []).length) + ' 条</small></div>' +
      ((w.agentActivity || []).length ? '<div class="table-wrap"><table class="tbl"><thead><tr><th>参与者</th><th>类型</th><th>股票</th><th>方向</th><th>金额</th></tr></thead><tbody>' +
        w.agentActivity.slice(0, 10).map(function (a) {
          return '<tr><td>' + esc(a.name) + '</td><td class="muted">' + esc(MS.Agents.LABELS[a.type] || a.type) + '</td><td>' + esc(a.symbol) + '</td><td class="' + (a.side === 'buy' ? 'up' : 'down') + '">' + (a.side === 'buy' ? '买入' : '卖出') + '</td><td>' + U.fmtMoney(a.amount, w.currency) + '</td></tr>';
        }).join('') + '</tbody></table></div>' : '<div class="muted small">还没有 Agent 交易，稍微运行一会儿。</div>') +
      '</div></div>';

    html += '<div class="card mt12"><div class="card-title">新闻流 <small>最近 ' + Math.min(40, w.news.length) + ' 条</small></div>' +
      (w.news.length ? '<div class="news-list" style="max-height:420px">' + w.news.slice(0, 40).map(function (n) { return UI.newsItem(w, n); }).join('') + '</div>' : '<div class="muted small">暂无新闻。</div>') + '</div>';
    return html;
  };

  /* ================= 页面：AI 实验室 ================= */
  UI.renderLab = function (appObj) {
    const w = appObj.world;
    const cfg = MS.AI.ensureCfg();
    const feats = [
      ['commentary', '行情解说', '结合指数、情绪与事件生成盘面解说'],
      ['marketBrief', '盘面简报', '面向市场全景的简短每日简报'],
      ['eventNarration', '事件解读', '解读最新市场事件的影响范围与方向'],
      ['stockComment', '个股点评', '结合技术指标与本地预测点评个股'],
      ['riskHint', '风险提示', '根据波动率与市场情绪给出风险提示'],
    ];
    const budgetPct = Math.min(100, cfg.tokenBudget > 0 ? cfg.tokensUsed / cfg.tokenBudget * 100 : 100);
    let html = '<div class="page-head"><div><h2>AI 实验室</h2><p>算法优先，AI 可选：默认全部本地模板，零 Token、完全离线；接入 OpenAI 兼容 API 后失败自动回退本地。</p></div>' +
      '<span class="badge ' + (cfg.enabled ? 'ok-bg' : '') + '">' + (cfg.enabled ? 'AI 总开关：开' : 'AI 总开关：关（零 Token）') + '</span></div>';

    html += '<div class="grid c3">' +
      '<div class="card"><div class="card-title">总开关</div>' +
      '<label class="switch"><input type="checkbox" data-change="ai-enabled" ' + (cfg.enabled ? 'checked' : '') + '><span class="track"></span><span>启用 AI 增强</span></label>' +
      '<div class="tiny muted mt8">关闭时所有功能只走本地模板或保持沉默，不产生任何 Token。开启后仅对下列已勾选的功能尝试调用远端 API。</div>' +
      '<div class="row mt12"><label class="switch"><input type="checkbox" data-change="ai-local" ' + (cfg.localTemplate ? 'checked' : '') + '><span class="track"></span><span>本地模板解说</span></label></div>' +
      '<div class="tiny muted mt8">本地模板由规则生成，不需要联网，不调用任何模型。</div></div>' +

      '<div class="card"><div class="card-title">API 配置 <small>OpenAI 兼容 /chat/completions</small></div>' +
      '<div class="form-grid">' +
      '<div class="field full"><label>Base URL</label><input class="input" data-input="lab-baseUrl" value="' + esc(cfg.baseUrl) + '" placeholder="https://api.openai.com/v1"></div>' +
      '<div class="field full"><label>API Key（仅保存在本机浏览器）</label><input class="input" type="password" data-input="lab-apiKey" value="' + esc(cfg.apiKey) + '" placeholder="sk-..."></div>' +
      '<div class="field"><label>模型</label><input class="input" data-input="lab-model" value="' + esc(cfg.model) + '"></div>' +
      '<div class="field"><label>Temperature</label><input class="input" type="number" step="0.1" min="0" max="2" data-input="lab-temp" value="' + esc(cfg.temperature) + '"></div>' +
      '</div><div class="row mt8"><button class="btn sm primary" data-act="lab-save">保存配置</button><span class="tiny muted">' + (cfg.lastError ? '上次错误：' + esc(cfg.lastError) : '未配置 Key 时远端调用会失败并回退本地') + '</span></div></div>' +

      '<div class="card"><div class="card-title">Token 预算 <small>' + cfg.tokensUsed + ' / ' + cfg.tokenBudget + '</small></div>' +
      '<div class="progress ' + (budgetPct > 90 ? 'down' : '') + '"><i style="width:' + budgetPct.toFixed(1) + '%"></i></div>' +
      '<div class="field mt12"><label>预算上限（tokens）</label><input class="input" type="number" min="0" step="1000" data-input="lab-budget" value="' + esc(cfg.tokenBudget) + '"></div>' +
      '<div class="row mt8"><button class="btn sm" data-act="lab-reset-budget">重置已用 Token</button><button class="btn sm" data-act="lab-zero">切回零 Token 模式</button></div>' +
      '<div class="tiny muted mt8">超出预算后远端调用会被拒绝并回退本地模板，不会继续消耗。</div></div>' +
      '</div>';

    html += '<div class="section-title">功能开关（每项独立）</div><div class="grid c2">';
    feats.forEach(function (f) {
      html += '<div class="card"><div class="row between"><div><b>' + f[1] + '</b><div class="tiny muted">' + f[2] + '</div></div>' +
        '<label class="switch"><input type="checkbox" data-change="ai-feature" data-feature="' + f[0] + '" ' + (cfg.features[f[0]] ? 'checked' : '') + '><span class="track"></span></label></div>' +
        '<div class="row mt8"><button class="btn sm" data-act="lab-run" data-feature="' + f[0] + '" ' + (UI.state.labBusy ? 'disabled' : '') + '>' + (UI.state.labBusy ? '生成中…' : '试一下') + '</button>' +
        '<span class="tiny muted">' + (cfg.enabled && cfg.features[f[0]] ? (cfg.apiKey ? '将调用远端 API，失败回退本地' : '未填 Key：将回退本地模板') : (cfg.localTemplate ? '总开关/功能关闭：仅本地模板' : '已关闭')) + '</span></div>' +
        (UI.state.labOut[f[0]] ? '<div class="ai-output mt8"><span class="src">' + esc(UI.state.labOut[f[0]].source === 'remote' ? '远端 AI' : '本地模板') + (UI.state.labOut[f[0]].warning ? ' · 已回退' : '') + '</span>\n' + esc(UI.state.labOut[f[0]].text) + (UI.state.labOut[f[0]].warning ? '\n（' + esc(UI.state.labOut[f[0]].warning) + '）' : '') + '</div>' : '') +
        '</div>';
    });
    html += '</div>';

    html += '<div class="card mt12"><div class="card-title">AI 生成市场事件 <small>可选 · 仅远端 AI · 默认关闭</small></div>' +
      '<div class="row"><button class="btn sm" data-act="lab-gen-event" ' + (UI.state.labBusy ? 'disabled' : '') + '>生成一条事件</button>' +
      '<span class="tiny muted">需要同时满足：AI 总开关开启、勾选「事件解读」、填写 API Key 且未超预算；否则拒绝生成（不会用本地随机数冒充 AI 事件）。生成的影响范围与幅度会被本地引擎限制。当前事件 ' + (w ? w.events.length : 0) + ' 个</span></div>' +
      (UI.state.aiGenMsg ? '<div class="tiny ' + (UI.state.aiGenOk ? 'ok' : 'warn') + ' mt8">' + esc(UI.state.aiGenMsg) + '</div>' : '') + '</div>';

    html += '<div class="card mt12"><div class="card-title">安全边界</div><ul class="small muted" style="margin:0;padding-left:18px">' +
      '<li>AI 只生成文字解说，不参与撮合、不修改价格、不预测真实市场。</li>' +
      '<li>「生成事件」仅在开启 eventNarration 并成功调用远端时可用，事件的影响范围与幅度受本地引擎上限约束。</li>' +
      '<li>所有本地指标与预测模型（MA/EMA/RSI/MACD/布林/ARIMA/GARCH/RF/XGB/LGBM/LSTM/MC）均在浏览器本地计算，零 Token、无未来数据泄漏。</li>' +
      '<li>API Key 只保存在当前浏览器的 localStorage 中，不会上传到除你配置的 Base URL 之外的任何地方。</li></ul></div>';
    return html;
  };

  /* ================= 页面：算法竞技场 ================= */
  UI.renderArena = function (appObj) {
    const w = appObj.world; if (!w) return H.emptyView();
    const st = UI.state.arena;
    let sym = st.symbol;
    if (!sym || !MS.World.getStock(w, sym)) sym = st.symbol = w.stocks[0].symbol;
    const s = MS.World.getStock(w, sym);
    const closes = s.history.map(function (b) { return b.c; });
    const res = st.result, ar = st.arenaRes, mc = st.mcRes;
    let html = '<div class="page-head"><div><h2>算法竞技场</h2><p>本地回测 / 模型对比 / 蒙特卡洛，全部零 Token；重计算优先在 Web Worker 中执行，失败自动回退主线程。</p></div>' +
      '<span class="badge">' + (appObj.workerReady ? 'Worker：可用' : 'Worker：已回退主线程') + '</span></div>';

    html += '<div class="card"><div class="card-title">回测参数 <small>样本：' + esc(s.name) + ' 共 ' + closes.length + ' 根 K 线</small></div>' +
      '<div class="grid c5">' +
      '<div class="field"><label>股票</label><select class="select" data-change="arena-symbol">' + w.stocks.map(function (x) { return '<option value="' + esc(x.symbol) + '" ' + (x.symbol === sym ? 'selected' : '') + '>' + esc(x.name + ' ' + x.symbol) + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label>快均线</label><input class="input" type="number" min="2" max="60" data-input="arena-fast" value="' + esc(st.fast) + '"></div>' +
      '<div class="field"><label>慢均线</label><input class="input" type="number" min="3" max="120" data-input="arena-slow" value="' + esc(st.slow) + '"></div>' +
      '<div class="field"><label>单边手续费率（%）</label><input class="input" type="number" min="0" step="0.01" data-input="arena-fee" value="' + esc((st.fee * 100).toFixed(2)) + '"></div>' +
      '<div class="field"><label>&nbsp;</label><button class="btn primary" data-act="arena-run" ' + (st.busy ? 'disabled' : '') + '>' + (st.busy ? '计算中…' : '运行均线回测') + '</button></div>' +
      '</div><div class="tiny muted mt8">策略：快线上穿慢线全仓买入，下穿清仓（含手续费），与同期买入持有对比。</div></div>';

    html += '<div class="grid c3 mt12">' +
      '<div class="card span2"><div class="card-title">均线策略 vs 买入持有 <small>' + esc(s.name) + '</small></div>' +
      (res ? '<div class="row" style="gap:18px;margin-bottom:8px">' +
        '<div><div class="tiny muted">策略收益</div><div style="font-size:18px;font-weight:800" class="' + cls(res.ret) + '">' + U.fmtPct(res.ret) + '</div></div>' +
        '<div><div class="tiny muted">买入持有</div><div style="font-size:18px;font-weight:800" class="' + cls(res.buyHoldRet) + '">' + U.fmtPct(res.buyHoldRet) + '</div></div>' +
        '<div><div class="tiny muted">超额收益</div><div style="font-size:18px;font-weight:800" class="' + cls(res.ret - res.buyHoldRet) + '">' + U.fmtPct(res.ret - res.buyHoldRet) + '</div></div>' +
        '<div><div class="tiny muted">交易次数</div><div style="font-size:18px;font-weight:800">' + res.trades + '</div></div></div>' +
        '<div class="chart-legend"><span><i style="background:' + cssVar('--accent') + '"></i>均线策略</span><span><i style="background:' + cssVar('--warn') + '"></i>买入持有</span></div>' +
        '<canvas id="arena-curve" style="width:100%"></canvas>' :
        '<div class="muted small">尚未运行回测。当前样本 ' + closes.length + ' 根 K 线，至少需要慢均线 + 3 根。</div>') +
      '</div>' +
      '<div class="card"><div class="card-title">手动权重模式</div><div class="seg"><button class="' + (w.settings.autoWeights ? 'active' : '') + '" data-act="arena-weight-mode" data-mode="auto">自动权重</button><button class="' + (!w.settings.autoWeights ? 'active' : '') + '" data-act="arena-weight-mode" data-mode="manual">手动权重</button></div>' +
      '<div class="tiny muted mt8">自动权重：按历史 walk-forward 命中率给模型分配 0.35 ~ 3.0 的权重（不使用未来数据）。手动权重在下方表格中调整（0 表示禁用该模型）。</div>' +
      '<canvas id="arena-mc" style="width:100%;margin-top:10px"></canvas>' +
      '<div class="row mt8"><button class="btn sm" data-act="arena-mc" ' + (st.busy ? 'disabled' : '') + '>运行蒙特卡洛</button><span class="tiny muted">5 步 · 160 条路径</span></div>' +
      (mc ? '<div class="tiny muted mt8">中位数 ' + mc.median.toFixed(2) + ' · 90% 区间 ' + mc.range[0].toFixed(2) + ' ~ ' + mc.range[1].toFixed(2) + ' · 上涨 ' + (mc.up * 100).toFixed(0) + '% / 下跌 ' + (mc.down * 100).toFixed(0) + '%</div>' : '') +
      '</div></div>';

    html += '<div class="card mt12"><div class="card-title">多模型竞技场（walk-forward） <small>12 个本地模型 · 预测下一根 K 线方向并对比实际</small>' +
      '<span><button class="btn sm primary" data-act="arena-models" ' + (st.busy ? 'disabled' : '') + '>' + (st.busy ? '计算中…' : '运行模型竞技场') + '</button></span></div>';
    if (ar) {
      html += '<div class="row" style="margin-bottom:8px"><span class="badge">测试样本 ' + ar.samples + ' 个</span><span class="badge">预测周期 ' + ar.horizon + ' 根 K 线</span><span class="badge accent-bg">组合方向：' + (ar.combined ? (ar.combined.up >= ar.combined.down ? '看涨' : '看跌') + '（涨 ' + (ar.combined.up * 100).toFixed(0) + '% / 跌 ' + (ar.combined.down * 100).toFixed(0) + '%）' : '--') + '</span></div>' +
        '<div class="table-wrap"><table class="tbl"><thead><tr><th>#</th><th>模型</th><th>组别</th><th>方向准确率</th><th>MAE</th><th>综合分</th><th>最新方向概率</th><th>权重</th></tr></thead><tbody>' +
        ar.models.map(function (m, i) {
          const wv = w.settings.autoWeights ? (MS.Predict.getWeights ? '自动' : '自动') : (Object.assign({}, MS.Predict.DEFAULT_WEIGHTS, w.settings.modelWeights || {})[m.id] || 0);
          const lp = m.latest ? ('涨 ' + (m.latest.up * 100).toFixed(0) + '% / 跌 ' + (m.latest.down * 100).toFixed(0) + '%') : '--';
          const wCell = w.settings.autoWeights ? '<span class="muted">自动</span>' :
            '<input class="input" style="width:64px;padding:3px 6px;font-size:12px" type="number" min="0" max="3" step="0.1" data-input="arena-w" data-id="' + m.id + '" value="' + esc((Object.assign({}, MS.Predict.DEFAULT_WEIGHTS, w.settings.modelWeights || {})[m.id] || 0)) + '">';
          return '<tr><td>' + (i + 1) + '</td><td><b>' + esc(m.name) + '</b></td><td class="muted">' + esc(m.group) + '</td><td>' + (m.acc === null ? '--' : (m.acc * 100).toFixed(1) + '%') + '</td><td>' + (m.mae === null ? '--' : (m.mae * 100).toFixed(2) + '%') + '</td><td>' + (m.score === null ? '--' : m.score.toFixed(3)) + '</td><td class="tiny">' + lp + '</td><td>' + wCell + '</td></tr>';
        }).join('') + '</tbody></table></div>' +
        '<div class="tiny muted mt8">方向准确率按阈值 0.2% 判定平盘不计入；综合分 = 准确率 − MAE×20；最新方向概率为用全部历史训练后对下一根 K 线的预测。</div>';
    } else html += '<div class="muted small">点击「运行模型竞技场」，对当前股票的 ' + closes.length + ' 根 K 线做滚动窗口检验，排列出各模型的方向准确率与误差。</div>';
    html += '</div>';

    // 预测对照
    const logs = (w.predLog || []).slice().reverse();
    const settled = logs.filter(function (l) { return l.actual !== null; });
    const hit = settled.filter(function (l) { return l.correct; }).length;
    const mae = settled.length ? settled.reduce(function (a, l) { return a + Math.abs(l.actual - l.exp); }, 0) / settled.length : 0;
    html += '<div class="card mt12"><div class="card-title">预测对照与历史误差 <small>共 ' + logs.length + ' 条 · 已结算 ' + settled.length + ' 条 · 命中率 ' + (settled.length ? (hit / settled.length * 100).toFixed(0) + '%' : '--') + ' · MAE ' + (settled.length ? (mae * 100).toFixed(2) + '%' : '--') + '</small></div>';
    if (logs.length) {
      html += '<div class="table-wrap"><table class="tbl"><thead><tr><th>股票</th><th>记录时间</th><th>预测时价格</th><th>预测方向（涨/平/跌）</th><th>实际涨跌</th><th>结果</th></tr></thead><tbody>' +
        logs.slice(0, 30).map(function (l) {
          const dir = l.up >= l.down && l.up >= l.flat ? 'up' : (l.down >= l.flat ? 'down' : 'flat');
          return '<tr><td>' + esc(l.sym) + '</td><td>' + U.fmtNum(l.t, 0) + '</td><td>' + Number(l.price).toFixed(2) + '</td><td>' + (l.up * 100).toFixed(0) + '% / ' + (l.flat * 100).toFixed(0) + '% / ' + (l.down * 100).toFixed(0) + '%</td>' +
            '<td>' + (l.actual === null ? '<span class="muted">待结算</span>' : '<span class="' + cls(l.actual) + '">' + U.fmtPct(l.actual) + '</span>') + '</td>' +
            '<td>' + (l.actual === null ? '⏳' : l.correct ? '<span class="ok">命中</span>' : '<span class="danger">未中</span>') + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    } else html += '<div class="muted small">还没有预测记录。可在股票详情页点击「记录本次预测」，1 根 K 线后自动结算对照。</div>';
    html += '</div>';
    return html;
  };

  /* ================= 页面：世界管理 ================= */
  UI.renderWorlds = function (appObj) {
    const w = appObj.world;
    const gate = !!appObj.gate;
    const f = UI.state.worldForm;
    const list = UI.state.worldList || [];
    const markets = [['CN', 'A股'], ['HK', '港股'], ['US', '美股'], ['MULTI', '多市场']];
    const modes = [
      ['minimal', MS.MODES.minimal, ['单页：趋势图 + 买卖', '按金额成交 · 0.03% 费率', '无行情 / 盘口 / 预测页']],
      ['standard', MS.MODES.standard, ['原极简玩法：按金额买卖', '0.03% 简化费率', '隐藏盘口 / 限价 / 预测']],
      ['realistic', MS.MODES.realistic, ['五档盘口 + 市价 / 限价', '交易时段 / 集合竞价 / T+1', '涨跌停 / 停牌 / 跨日撤单 / 冲击']],
    ];
    const scopes = [['ALL', '全市场内置'], ['SECTOR', '按板块选择'], ['CUSTOM', '自选代码'], ['SYNC', '联网同步真实快照'], ['IMPORT', '导入历史数据']];
    const uni = MS.Data.universe(f.market);
    const sectors = [];
    uni.forEach(function (s) { if (sectors.indexOf(s.sector) < 0) sectors.push(s.sector); });
    const curMode = MS.MODES[f.mode] || MS.MODES.standard;

    let html = '';
    if (gate) {
      html += '<div class="gate-hero"><h2>先选一个世界，再开始交易</h2>' +
        '<p>久留美模拟器的每个世界都有独立的随机种子、独立存档和独立行情路径。先选择一个已有存档，或者在下面创建一个新世界：可以自定义市场（A股 / 港股 / 美股 / 多市场）、模式（极简 / 标准 / 极致拟真）、初始资金、随机种子、Agent 数量和股票范围。</p>' +
        '<div class="gate-steps"><span class="gate-step"><b>1</b>选择已有世界 或 创建新世界</span><span class="gate-step"><b>2</b>进入后解锁行情 / 交易 / 算法等全部页面</span><span class="gate-step"><b>3</b>每个世界独立存档，随时可切换</span></div>' +
        '<div class="gate-tip">选择或创建后本次浏览会话会保持进入状态；下次重新打开仍会先回到这里让你选，不会自动替你开局。</div></div>';
    } else {
      html += '<div class="page-head"><div><h2>世界管理</h2><p>每个世界拥有独立随机种子、独立存档与独立行情路径；可复制、分支、导出文本存档或导入恢复。</p></div>' +
        '<span class="badge">存储后端：' + esc(appObj.storageBackend || MS.Store.backendName()) + '</span></div>';
    }

    // 已有世界列表（首屏门里优先展示，方便先选）
    const listSection = (function () {
      if (!list.length) {
        if (gate) return '';
        return '<div class="section-title">我的世界存档 <small style="font-weight:400">0 个</small></div><div class="card muted small">还没有存档。创建第一个世界吧！</div>';
      }
      return '<div class="section-title">' + (gate ? '选择已有世界' : '我的世界存档') + ' <small style="font-weight:400">' + list.length + ' 个</small></div>' +
        '<div class="grid c3">' + list.map(function (sc) {
          const isCur = w && sc.id === w.id;
          const mInfo = MS.MARKETS[sc.market] || { name: sc.market }, mdInfo = MS.MODES[sc.mode] || { short: sc.mode };
          return '<div class="world-card ' + (isCur ? 'current' : '') + '"><div class="row between"><div class="wn">' + esc(sc.name) + '</div>' + (isCur ? '<span class="badge accent-bg">当前</span>' : '') + '</div>' +
            '<div class="wm"><span class="badge accent-bg">' + esc(mInfo.name) + '</span><span class="badge">' + esc(mdInfo.short) + '</span><span class="badge">种子 ' + esc(sc.seed) + '</span></div>' +
            '<div class="ws"><span>总资产</span><b>' + U.fmtMoney(sc.totalValue || 0, sc.currency) + '</b><span>交易日</span><b>第 ' + (Math.floor((sc.tick || 0) / MS.TICKS_PER_DAY) + 1) + ' 天</b><span>股票 / Agent</span><b>' + (sc.stocks || 0) + ' / ' + (sc.agents || 0) + '</b><span>更新时间</span><b>' + fmtTime(sc.updatedAt) + '</b></div>' +
            '<div class="tiny muted">' + esc(sc.dataSource || '内置离线快照') + ' · 等级 ' + MS.Game.levelOf(sc.xp || 0) + '</div>' +
            '<div class="row"><button class="btn sm primary" data-act="world-load" data-id="' + esc(sc.id) + '">' + (gate ? '进入这个世界' : '加载') + '</button><button class="btn sm" data-act="world-branch" data-id="' + esc(sc.id) + '">分支</button><button class="btn sm" data-act="world-export" data-id="' + esc(sc.id) + '">导出</button><button class="btn sm danger" data-act="world-delete" data-id="' + esc(sc.id) + '">删除</button></div></div>';
        }).join('') + '</div>';
    })();

    // 新建世界表单（始终完整展示：名称/资金/市场/模式/种子/Agent/股票范围）
    let formHtml = '<div class="section-title">' + (gate ? '或者：创建新世界' : '创建新世界') + ' <small style="font-weight:400">种子与初始资金决定这一局的起点</small></div>' +
      '<div class="card"><div class="form-grid">' +
      '<div class="field"><label>世界名称</label><input class="input" data-input="wf-name" value="' + esc(f.name || '') + '" placeholder="例如：我的 A 股实验"></div>' +
      '<div class="field"><label>初始资金（默认 100,000）</label><input class="input" type="number" min="1000" step="1000" data-input="wf-capital" value="' + esc(f.capital || '100000') + '">' +
      '<div class="chips mt8">' + [[100000, '10 万'], [300000, '30 万'], [500000, '50 万'], [1000000, '100 万']].map(function (x) { return '<button class="chip ' + (String(f.capital) === String(x[0]) ? 'active' : '') + '" data-act="wf-capital-set" data-v="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="field"><label>市场制度（A股 / 港股 / 美股规则严格分开）</label><div class="seg">' + markets.map(function (m) { return '<button class="' + (f.market === m[0] ? 'active' : '') + '" data-act="wf-market" data-market="' + m[0] + '">' + m[1] + '</button>'; }).join('') + '</div>' +
      '<div class="hint">A股：T+1 · 涨跌停 ±10% · 每手 100 股 ｜ 港股：T+0 · 无涨跌停 · 每手 100 股 ｜ 美股：T+0 · 无涨跌停 · 1 股起 ｜ 多市场：按各股票所属市场规则，时钟按 A 股</div></div>' +
      '<div class="field"><label>随机种子（留空则随机生成；同种子 + 同配置 = 同行情路径）</label><div class="row"><input class="input" style="flex:1;min-width:140px" data-input="wf-seed" value="' + esc(f.seed || '') + '" placeholder="整数或任意字符串"><button class="btn sm" data-act="wf-seed-rand">随机</button></div><div class="hint">记录下种子可以复现整局行情；分支世界会派生新种子。</div></div>' +
      '<div class="field"><label>Agent 数量（默认 120）</label><input class="input" type="number" min="5" max="2000" step="5" data-input="wf-agents" value="' + esc(f.agents || '120') + '"><div class="hint">9 类参与者：散户 / 长线 / 机构 / 量化 / 专业交易者 / 被动资金 / 做市商 / 套利者 / 新闻交易者。</div></div>' +
      '</div>' +

      '<div class="field mt12"><label>模式（极简 / 标准 / 极致拟真）</label><div class="mode-grid">' + modes.map(function (m) {
        const md = m[1], on = f.mode === m[0];
        return '<button class="mode-card ' + (on ? 'active' : '') + '" data-act="wf-mode" data-mode="' + m[0] + '"><div class="mn">' + (on ? '● ' : '○ ') + esc(md.name) + '</div><div class="md">' + esc(md.desc) + '</div><div class="mtags">' + m[2].map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('') + '</div></button>';
      }).join('') + '</div><div class="hint mt8">当前模式：<b>' + esc(curMode.name) + '</b> — ' + esc(curMode.desc) + '</div></div>' +

      '<div class="field mt12"><label>股票范围（当前市场可选 ' + uni.length + ' 只）</label><div class="seg">' + scopes.map(function (sc) { return '<button class="' + (f.scope === sc[0] ? 'active' : '') + '" data-act="wf-scope" data-scope="' + sc[0] + '">' + sc[1] + '</button>'; }).join('') + '</div></div>';

    if (f.scope === 'SECTOR') {
      formHtml += '<div class="row mt8">' + sectors.map(function (sc) {
        const on = (f.sectors || []).indexOf(sc) >= 0;
        return '<button class="btn xs ' + (on ? 'primary' : '') + '" data-act="wf-sector" data-sector="' + esc(sc) + '">' + esc(sc) + '</button>';
      }).join('') + '<span class="tiny muted">已选 ' + (f.sectors || []).length + ' 个板块（不选 = 全部）</span></div>';
    } else if (f.scope === 'CUSTOM') {
      formHtml += '<div class="field mt8"><label>自选代码（逗号或空格分隔）</label><input class="input" data-input="wf-symbols" value="' + esc(f.symbols || '') + '" placeholder="例如：600519,000858,300750（或美股 AAPL,MSFT）"><div class="hint">该代码不在当前市场内置清单中时将被忽略。可选代码示例：' + uni.slice(0, 6).map(function (s) { return s.symbol; }).join('、') + '…</div></div>';
    } else if (f.scope === 'SYNC') {
      formHtml += '<div class="card tight mt8" style="background:var(--card2)"><div class="row between"><div><b class="small">联网同步真实行情快照</b><div class="tiny muted">从公开行情接口（腾讯 qt.gtimg.cn）拉取当前市场的真实最新价，仅作为新世界的初始快照；之后的走势仍由本地虚拟引擎生成，不会伪装成真实行情。</div></div>' +
        '<button class="btn sm primary" data-act="world-sync" ' + (f.syncState === 'loading' ? 'disabled' : '') + '>' + (f.syncState === 'loading' ? '同步中…' : '开始同步') + '</button></div>' +
        (f.snapshot ? '<div class="row mt8"><span class="badge ok-bg">已同步 ' + f.snapshot.length + ' 只</span><span class="badge">' + esc(f.snapshotMeta && f.snapshotMeta.label || '') + '</span><button class="btn xs" data-act="wf-clear-snapshot">清除快照</button></div>' : '') +
        (f.syncMsg ? '<div class="tiny ' + (f.snapshot ? 'ok' : 'warn') + ' mt8">' + esc(f.syncMsg) + '</div>' : '<div class="tiny muted mt8">离线或接口不可用时会明确提示失败，并回退到内置快照，不会伪造同步状态。</div>') +
        '</div>';
    } else if (f.scope === 'IMPORT') {
      formHtml += '<div class="card tight mt8" style="background:var(--card2)"><b class="small">导入历史数据 / 自选数据</b><div class="tiny muted">支持 JSON（数组或 {stocks:[...]}，字段 symbol,name,sector,price,market，可选 history:[{o,h,l,c,v}]）或 CSV（symbol,name,sector,price[,market][,open,high,low,volume] 多行可组成历史 K 线）。</div>' +
        '<textarea class="textarea mt8" rows="4" data-input="wf-import-text" placeholder="粘贴 JSON 或 CSV 数据…">' + esc(f.importText || '') + '</textarea>' +
        '<div class="row mt8"><input type="file" accept=".json,.csv,.txt" data-change="wf-import-file" class="small" style="max-width:220px"><button class="btn sm primary" data-act="wf-parse-import">解析导入数据</button>' +
        (f.snapshot ? '<span class="badge ok-bg">已解析 ' + f.snapshot.length + ' 只</span><button class="btn xs" data-act="wf-clear-snapshot">清除</button>' : '') + '</div>' +
        (f.syncMsg ? '<div class="tiny ' + (f.snapshot ? 'ok' : 'danger') + ' mt8">' + esc(f.syncMsg) + '</div>' : '') + '</div>';
    }
    formHtml += '<div class="row mt12 between"><div class="tiny muted">规则说明：极简模式为单页极简（趋势图 + 买卖 + 盈亏统计 + 股票列表，无行情/交易独立页）；标准模式沿用原极简玩法（按金额一键买卖、简化费率、隐藏盘口与预测）；极致拟真启用五档盘口、限价单、交易时段、集合竞价、涨跌停、停牌、T+1、当日有效委托与市场冲击。' + (f.scope === 'SYNC' || f.scope === 'IMPORT' ? '<br>当前数据来源：' + (f.snapshot ? esc(f.snapshotMeta ? f.snapshotMeta.label : '自定义快照') + '（' + f.snapshot.length + ' 只）' : '尚未成功获取快照 → 将使用内置离线快照') : '') + '</div>' +
      '<button class="btn primary" style="min-width:170px" data-act="world-create">' + (gate ? '创建并进入世界' : '创建并进入世界') + '</button></div></div>';

    // 当前世界操作（非首屏门）
    let curHtml = '';
    if (!gate && w) {
      curHtml += '<div class="card"><div class="card-title">当前世界 <small>' + esc(w.name) + '</small></div>' +
        '<div class="row"><span class="badge accent-bg">' + esc(MS.MARKETS[w.market].name) + '</span><span class="badge">' + esc(MS.Data.modeOf(w).name) + '</span><span class="badge">种子 ' + esc(w.seed) + '</span><span class="badge">' + w.stocks.length + ' 只股票</span><span class="badge">' + w.agents.length + ' 个 Agent</span><span class="badge">第 ' + (Math.floor(w.tick / MS.TICKS_PER_DAY) + 1) + ' 天</span><span class="badge">' + esc(w.dataSource ? w.dataSource.label : '内置离线快照') + '</span></div>' +
        '<div class="row mt12"><button class="btn sm primary" data-act="world-save">立即保存</button><button class="btn sm" data-act="world-branch">复制并分支（新路径）</button><button class="btn sm" data-act="world-export">导出为文本存档</button><button class="btn sm" data-act="world-rename">重命名</button><button class="btn sm danger" data-act="world-delete" data-id="' + esc(w.id) + '">删除当前世界</button></div></div>';
    } else if (!gate && !w) {
      curHtml += '<div class="card muted small">当前没有打开的世界，请在下方创建或加载一个。</div>';
    }
    if (UI.state.exportText) {
      curHtml += '<div class="card mt12"><div class="card-title">导出文本存档（base64，可复制保存或发给朋友导入）<span><button class="btn xs" data-act="export-copy">复制</button><button class="btn xs" data-act="export-close">关闭</button></span></div>' +
        '<textarea class="textarea" id="export-box" rows="5" readonly>' + esc(UI.state.exportText) + '</textarea></div>';
    }

    const importHtml = '<div class="section-title">导入存档</div><div class="card"><div class="field"><label>粘贴 base64 存档文本或 JSON</label><textarea class="textarea" rows="3" data-input="import-save-text" placeholder="粘贴导出的文本…">' + esc(UI.state.importSaveText || '') + '</textarea></div>' +
      '<div class="row mt8"><input type="file" accept=".txt,.json" data-change="import-save-file" class="small" style="max-width:220px"><button class="btn sm primary" data-act="world-import-save">导入存档</button></div></div>';

    if (gate) {
      html += listSection + formHtml + importHtml;
    } else {
      html += curHtml + listSection + formHtml + importHtml;
    }
    return html;
  };

  /* ================= 页面：成长任务 ================= */
  UI.renderTasks = function (appObj) {
    const w = appObj.world; if (!w) return H.emptyView();
    MS.Game.refreshTasks(w);
    const m = w.meta;
    const lv = MS.Game.levelOf(m.xp), cur = MS.Game.xpOfLevel(lv), next = MS.Game.xpOfLevel(lv + 1);
    const xpPct = Math.max(0, Math.min(100, (m.xp - cur) / Math.max(1, next - cur) * 100));
    const taskCard = function (t, listKey) {
      const done = t.progress >= t.target, claimed = t.claimed;
      const pc = Math.min(100, t.progress / Math.max(1, t.target) * 100);
      const rw = [];
      if (t.reward && t.reward.xp) rw.push(t.reward.xp + ' XP');
      if (t.reward && t.reward.cash) rw.push(money(t.reward.cash, w));
      return '<div class="card tight" style="background:var(--card2)"><div class="row between"><div><b>' + esc(t.name) + '</b>' + (claimed ? ' <span class="badge ok-bg">已领取</span>' : done ? ' <span class="badge accent-bg">可领取</span>' : '') + '<div class="tiny muted">' + esc(t.desc) + '</div></div>' +
        '<div class="row">' + (rw.length ? '<span class="badge">' + esc(rw.join(' + ')) + '</span>' : '') +
        (done && !claimed ? '<button class="btn xs primary" data-act="claim-task" data-list="' + listKey + '" data-id="' + esc(t.id) + '">领取奖励</button>' : '') + '</div></div>' +
        '<div class="progress thin mt8"><i style="width:' + pc.toFixed(0) + '%"></i></div><div class="tiny muted mt4">' + U.fmtNum(Math.min(t.progress, t.target), 0) + ' / ' + U.fmtNum(t.target, 0) + '</div></div>';
    };
    let html = '<div class="page-head"><div><h2>成长任务</h2><p>任务、成就、收藏与剧情：久留美陪你做任务攒 XP，和交易、盘感挑战、打新、条件单数据全部打通。</p></div></div>';
    html += '<div class="lv-card"><div class="row between"><div class="row"><div class="lv-num">Lv.' + lv + '</div><div style="margin-left:14px"><div style="font-weight:800;font-size:15px">' + MS.Game.levelTitle(lv) + '</div><div class="small muted">累计 XP：' + m.xp + ' · 距下一级 ' + Math.max(0, next - m.xp) + ' XP</div></div></div>' +
      '<div class="row"><span class="badge">成就 ' + Object.keys(m.ach).length + '/' + MS.Game.ACHS.length + '</span><span class="badge">收藏 ' + Object.keys(m.collection).length + '/' + MS.Game.COLLECTS.length + '</span><span class="badge">已完成任务 ' + m.tasks.history.length + '</span></div></div>' +
      '<div class="progress mt12"><i style="width:' + xpPct.toFixed(1) + '%"></i></div></div>';

    html += '<div class="grid c2 mt12"><div class="stack">' +
      '<div><div class="section-title">主线任务</div><div class="stack">' + m.tasks.main.map(function (t) { return taskCard(t, 'main'); }).join('') + '</div></div>' +
      '<div><div class="section-title">隐藏任务</div>' + (m.tasks.hidden.length ? '<div class="stack">' + m.tasks.hidden.map(function (t) { return taskCard(t, 'hidden'); }).join('') + '</div>' : '<div class="card tight muted small">完成更多主线任务可发现隐藏任务。</div>') + '</div>' +
      '</div><div class="stack">' +
      '<div><div class="section-title">每日任务（第 ' + (Math.floor(w.tick / MS.TICKS_PER_DAY) + 1) + ' 天）</div><div class="stack">' + m.tasks.daily.map(function (t) { return taskCard(t, 'daily'); }).join('') + '</div></div>' +
      '<div><div class="section-title">每周任务</div><div class="stack">' + m.tasks.weekly.map(function (t) { return taskCard(t, 'weekly'); }).join('') + '</div></div>' +
      '<div><div class="section-title">今日统计</div><div class="card tight"><div class="row"><span class="badge">今日交易 ' + w.stats.dayTrades + '</span><span class="badge">今日事件 ' + w.stats.events + '</span><span class="badge">查看股票 ' + Object.keys(w.stats.views || {}).length + '</span><span class="badge">最大连续持有 ' + w.stats.maxHold + ' tick</span><span class="badge">总交易 ' + w.stats.trades + ' 笔</span></div></div></div>' +
      '</div></div>';

    html += '<div class="section-title">成就</div><div class="ach-grid">' + MS.Game.ACHS.map(function (a) {
      const got = !!m.ach[a.id];
      return '<div class="ach ' + (got ? 'got' : '') + '"><div class="ico">' + (got ? '🏆' : '🔒') + '</div><div class="nm">' + esc(a.name) + '</div><div class="ds">' + esc(a.desc) + '</div><div class="tiny muted mt4">+' + a.xp + ' XP</div></div>';
    }).join('') + '</div>';

    html += '<div class="section-title">收藏</div><div class="ach-grid">' + MS.Game.COLLECTS.map(function (citem) {
      const got = !!m.collection[citem.id];
      return '<div class="ach ' + (got ? 'got' : '') + '" style="opacity:' + (got ? 1 : 0.4) + '"><div class="ico">' + (got ? citem.ico : '❔') + '</div><div class="nm">' + (got ? esc(citem.name) : '未解锁') + '</div><div class="ds">' + esc(citem.desc) + '</div></div>';
    }).join('') + '</div>';

    html += '<div class="section-title">剧情</div><div class="stack">' + MS.Game.STORY.map(function (s) {
      const seen = m.story.seen[s.id];
      return '<div class="story-item" style="' + (seen ? '' : 'opacity:.5;border-left-color:var(--border2)') + '"><div class="st">' + (seen ? '📖 ' + esc(s.title) : '🔒 未解锁剧情') + '</div>' + (seen ? '<div class="tx">' + esc(s.txt) + '</div>' : '') + '</div>';
    }).join('') + '</div>';
    return html;
  };

  /* ================= 页面：市场百科与小工具 ================= */
  function toolsState() {
    if (!UI.state.tools) {
      UI.state.tools = {
        cat: '全部', q: '', symbol: null,
        pos: { capital: '100000', riskPct: '2', entry: '', stop: '' },
        be: { buy: '', buyFee: '0.0003', sellFee: '0.0013' },
        comp: { principal: '100000', rate: '0.08', periods: '10' },
        dca: { amount: '1000', every: '5' },
        grid: { lower: '', upper: '', grids: '10', capital: '100000' },
      };
    }
    return UI.state.tools;
  }
  const toolNum = function (v) { const n = Number(v); return isFinite(n) ? n : 0; };
  const toolInput = function (key, label, val, step) {
    return '<div class="field"><label>' + esc(label) + '</label><input class="input" type="number" step="' + (step || 'any') + '" data-input="' + key + '" value="' + esc(val === undefined || val === null ? '' : String(val)) + '"></div>';
  };

  UI.renderTools = function (appObj) {
    const w = appObj.world; if (!w) return H.emptyView();
    const T = MS.Tools, st = toolsState();
    const cat = st.cat || '全部';
    const q = String(st.q || '').trim().toLowerCase();
    const terms = T.TERMS.filter(function (it) {
      if (cat !== '全部' && it.cat !== cat) return false;
      if (q && it.t.toLowerCase().indexOf(q) < 0 && it.d.toLowerCase().indexOf(q) < 0) return false;
      return true;
    });

    let html = '<div class="page-head"><div><h2>市场百科与小工具</h2><p>真实市场术语词典 + 扩展技术指标 + 风险统计 + 本地计算器（全部本地计算，零 Token、离线可用）。所有数值基于当前模拟世界，不是真实行情。</p></div>' +
      '<span class="badge accent-bg">术语 ' + T.TERMS.length + ' 条</span></div>';

    // 术语
    html += '<div class="card" data-guide="tools"><div class="card-title">市场术语词典 <small>' + terms.length + ' / ' + T.TERMS.length + ' 条</small></div>' +
      '<div class="row"><input class="input" style="max-width:260px" placeholder="搜索术语或关键词，如 PE / 止损 / 回撤" data-input="tools-q" value="' + esc(st.q || '') + '"></div>' +
      '<div class="row mt8">' + T.TERM_CATS.map(function (c) { return '<button class="chip ' + (cat === c ? 'active' : '') + '" data-act="tools-cat" data-cat="' + esc(c) + '">' + esc(c) + '</button>'; }).join('') + '</div>' +
      '<div class="term-list mt12">' + (terms.length ? terms.map(function (it) {
        return '<div class="term-item"><div class="ti-t"><b>' + esc(it.t) + '</b><span class="badge">' + esc(it.cat) + '</span></div><div class="ti-d">' + esc(it.d) + '</div></div>';
      }).join('') : '<div class="muted small">没有匹配的术语，换个关键词试试。</div>') + '</div></div>';

    // 当前股票选择
    let sym = st.symbol;
    if (!sym || !MS.World.getStock(w, sym)) sym = st.symbol = (UI.state.tradeSymbol && MS.World.getStock(w, UI.state.tradeSymbol)) ? UI.state.tradeSymbol : w.stocks[0].symbol;
    const s = MS.World.getStock(w, sym);
    const bars = s.history || [];
    const closes = bars.map(function (b) { return b.c; });
    const ex = T.extraIndicators(bars);
    const rs = T.riskStats(closes, { periodsPerYear: 252, rf: 0.02 });
    const val = T.valuation(w, s);

    const kvRow = function (k, v, cl) { return '<div class="row between kv-line"><span class="muted small">' + k + '</span><span class="mono ' + (cl || '') + '" style="font-weight:700">' + v + '</span></div>'; };
    const fmtN = function (v, d) { return (v === null || v === undefined || !isFinite(v)) ? '--' : Number(v).toFixed(d === undefined ? 2 : d); };

    html += '<div class="section-title">当前股票指标与风险统计</div>' +
      '<div class="card"><div class="row" style="margin-bottom:10px"><label class="small muted" style="width:70px">分析标的</label><select class="select" style="flex:1;min-width:180px" data-change="tools-symbol">' +
      w.stocks.map(function (x) { return '<option value="' + esc(x.symbol) + '" ' + (x.symbol === sym ? 'selected' : '') + '>' + esc(x.name + ' (' + x.symbol + ') — ' + x.price.toFixed(2)) + '</option>'; }).join('') + '</select>' +
      '<span class="badge">样本 ' + bars.length + ' 根 K 线</span></div>' +
      '<div class="grid c3">' +
      '<div><div class="card-title">扩展技术指标 <small>本地计算</small></div>' +
      (ex.ok ? kvRow('KDJ (9,3,3)', fmtN(ex.kdj.k, 1) + ' / ' + fmtN(ex.kdj.d, 1) + ' / ' + fmtN(ex.kdj.j, 1), ex.kdj.k > 80 ? 'down' : ex.kdj.k < 20 ? 'up' : '') +
        kvRow('ATR(14)', fmtN(ex.atr14, 3) + '（' + fmtN(ex.atrPct, 2) + '%）') +
        kvRow('OBV 能量潮', U.fmtNum(ex.obv, 0)) +
        kvRow('CCI(14)', fmtN(ex.cci14, 1), ex.cci14 > 100 ? 'down' : ex.cci14 < -100 ? 'up' : '') +
        kvRow('WR(14)', fmtN(ex.wr14, 1), ex.wr14 > 80 ? 'up' : ex.wr14 < 20 ? 'down' : '') +
        kvRow('BIAS 乖离率 6/12', fmtN(ex.bias6, 2) + '% / ' + fmtN(ex.bias12, 2) + '%') +
        kvRow('DMI (+DI / −DI / ADX)', fmtN(ex.dmi.pdi, 1) + ' / ' + fmtN(ex.dmi.mdi, 1) + ' / ' + fmtN(ex.dmi.adx, 1)) +
        kvRow('VWAP 成交量加权均价', fmtN(ex.vwap, 2)) +
        kvRow('量比（5 / 20 根均量）', fmtN(ex.volRatio, 2)) +
        kvRow('MA5 / MA10 / MA20', fmtN(ex.ma.ma5, 2) + ' / ' + fmtN(ex.ma.ma10, 2) + ' / ' + fmtN(ex.ma.ma20, 2)) +
        kvRow('MA60', ex.ma.ma60 === null ? '--' : fmtN(ex.ma.ma60, 2))
        : '<div class="muted small">历史数据不足，至少需要 15 根 K 线。</div>') + '</div>' +
      '<div><div class="card-title">风险统计 <small>基于全部历史收盘价</small></div>' +
      (rs ? kvRow('年化收益', U.fmtPct(rs.annRet), cls(rs.annRet)) +
        kvRow('年化波动率', U.fmtPct(rs.annVol)) +
        kvRow('夏普比率', fmtN(rs.sharpe, 2)) +
        kvRow('索提诺比率', fmtN(rs.sortino, 2)) +
        kvRow('卡玛比率', fmtN(rs.calmar, 2)) +
        kvRow('最大回撤', U.fmtPct(-rs.maxDrawdown), 'down') +
        kvRow('历史 VaR 95%', U.fmtPct(rs.var95), 'down') +
        kvRow('历史 CVaR 95%', U.fmtPct(rs.cvar95), 'down') +
        kvRow('偏度 / 超额峰度', fmtN(rs.skew, 2) + ' / ' + fmtN(rs.excessKurt, 2)) +
        kvRow('上涨周期占比', U.fmtPct(rs.winRate))
        : '<div class="muted small">历史样本不足（至少需要 12 个价格点）。</div>') + '</div>' +
      '<div><div class="card-title">估值与交易参考 <small>模拟字段口径</small></div>' +
      (val ? kvRow('现价 / 模拟公允值', fmtN(val.price, 2) + ' / ' + fmtN(val.fairValue, 2)) +
        kvRow('偏离公允值', U.fmtPct(val.deviation), cls(-val.deviation)) +
        kvRow('参考总市值', U.fmtMoney(val.marketCap, MS.MARKETS[w.market === 'MULTI' ? s.market : w.market].currency)) +
        kvRow('参考股本', U.fmtNum(val.shares, 0) + ' 股') +
        kvRow('年化波动率（模型）', U.fmtPct(val.annVol)) +
        kvRow('Beta 参考', fmtN(val.beta, 2)) +
        kvRow('流动性（日成交额参考）', U.fmtMoney(val.liquidity, MS.MARKETS[w.market === 'MULTI' ? s.market : w.market].currency)) +
        kvRow('每手股数', U.fmtNum(MS.OrderBook.lotOf(w, s), 0) + ' 股') +
        kvRow('当前模式', esc(MS.Data.modeOf(w).name))
        : '<div class="muted small">暂无数据。</div>') + '</div>' +
      '</div><div class="tiny muted mt8">口径说明：年化按 252 周期换算、无风险利率按 2% 简化；VaR/CVaR 为历史模拟法 95% 置信水平下的单周期损失。偏度 > 0 表示右偏（大涨尾部更长），超额峰度 > 0 表示肥尾。指标基于模拟历史生成，仅用于学习与练习。</div></div>';

    // 小工具计算器（输入留空时采用与表单显示一致的现价默认值）
    const posEntry = toolNum(st.pos.entry) || s.price, posStop = toolNum(st.pos.stop) || s.price * 0.92;
    const beBuy = toolNum(st.be.buy) || s.price;
    const gridLower = toolNum(st.grid.lower) || s.price * 0.8, gridUpper = toolNum(st.grid.upper) || s.price * 1.2;
    const posRes = T.positionSize({ capital: toolNum(st.pos.capital), riskPct: toolNum(st.pos.riskPct), entry: posEntry, stop: posStop });
    const beRes = T.breakEvenPrice({ buyPrice: beBuy, buyFeeRate: toolNum(st.be.buyFee), sellFeeRate: toolNum(st.be.sellFee) });
    const compRes = T.compound({ principal: toolNum(st.comp.principal), rate: toolNum(st.comp.rate), periods: toolNum(st.comp.periods) });
    const dcaRes = T.dca(closes, toolNum(st.dca.amount), toolNum(st.dca.every));
    const gridRes = T.gridPlan({ lower: gridLower, upper: gridUpper, grids: toolNum(st.grid.grids), capital: toolNum(st.grid.capital) });
    const out = function (r, okHtml, errText) {
      if (r && r.ok) return '<div class="tool-out ok">' + okHtml + '</div>';
      return '<div class="tool-out muted">' + esc((r && r.error) || errText || '填写参数后显示结果') + '</div>';
    };

    html += '<div class="section-title">本地小工具计算器</div><div class="grid c3">' +
      // 仓位计算器
      '<div class="card"><div class="card-title">仓位计算器 <small>按单笔风险比例反推股数</small></div>' +
      '<div class="form-grid">' + toolInput('tools-pos-capital', '总资金', st.pos.capital, '1000') + toolInput('tools-pos-risk', '单笔最大亏损 %', st.pos.riskPct, '0.1') +
      toolInput('tools-pos-entry', '入场价', st.pos.entry || posEntry.toFixed(2), '0.01') + toolInput('tools-pos-stop', '止损价', st.pos.stop || posStop.toFixed(2), '0.01') + '</div>' +
      out(posRes, '<div>可买 <b>' + U.fmtNum(posRes.qty, 0) + '</b> 股 · 占用资金 <b>' + U.fmtMoney(posRes.positionValue, w.currency) + '</b>（' + U.fmtPct(posRes.usagePct) + '）</div>' +
        '<div class="tiny">单笔风险 ' + U.fmtMoney(posRes.riskAmount, w.currency) + ' · 每股风险 ' + fmtN(posRes.perShareRisk, 2) + ' · 实际最大亏损 ' + U.fmtMoney(posRes.actualRisk, w.currency) + (posRes.capped ? '（资金不足已按可买上限截断）' : '') + '</div>', '填写有效的资金、风险比例、入场价与止损价') + '</div>' +
      // 盈亏平衡
      '<div class="card"><div class="card-title">盈亏平衡价 <small>计入买卖费率</small></div>' +
      '<div class="form-grid">' + toolInput('tools-be-buy', '买入价', st.be.buy || beBuy.toFixed(2), '0.01') + toolInput('tools-be-buyfee', '买入费率（小数）', st.be.buyFee, '0.0001') + toolInput('tools-be-sellfee', '卖出费率（小数）', st.be.sellFee, '0.0001') + '</div>' +
      out(beRes, '<div>卖出需高于 <b>' + fmtN(beRes.breakEven, 3) + '</b> 才回本，需上涨 <b>' + U.fmtPct(beRes.gainPct) + '</b></div><div class="tiny">合计费率 ' + (beRes.feeRate * 100).toFixed(3) + '% · A股参考：买入 0.0003、卖出 0.0013（佣金 0.03% + 过户费 + 印花税 0.05%）</div>', '请输入有效的买入价') + '</div>' +
      // 复利
      '<div class="card"><div class="card-title">复利计算器 <small>本金 × (1 + 收益率)^期数</small></div>' +
      '<div class="form-grid">' + toolInput('tools-comp-principal', '本金', st.comp.principal, '1000') + toolInput('tools-comp-rate', '每期收益率（小数）', st.comp.rate, '0.01') + toolInput('tools-comp-periods', '期数', st.comp.periods, '1') + '</div>' +
      out(compRes, '<div>期末资产 <b>' + U.fmtMoney(compRes.final, w.currency) + '</b>，盈利 <b class="' + cls(compRes.profit) + '">' + U.fmtMoney(compRes.profit, w.currency) + '</b></div><div class="tiny">资金倍数 ' + fmtN(compRes.multiple, 3) + ' 倍 · 复利效应来自收益再投入</div>', '请输入有效本金') + '</div>' +
      // 定投对比
      '<div class="card"><div class="card-title">定投对比回测 <small>' + esc(s.name) + ' · 历史 ' + closes.length + ' 根</small></div>' +
      '<div class="form-grid">' + toolInput('tools-dca-amount', '每期投入', st.dca.amount, '100') + toolInput('tools-dca-every', '间隔 K 线数', st.dca.every, '1') + '</div>' +
      out(dcaRes, '<div>定投收益 <b class="' + cls(dcaRes.ret) + '">' + U.fmtPct(dcaRes.ret) + '</b>（' + dcaRes.buys + ' 期，投入 ' + U.fmtMoney(dcaRes.invested, w.currency) + '）</div>' +
        '<div class="tiny">一次性买入持有收益 <b class="' + cls(dcaRes.holdRet) + '">' + U.fmtPct(dcaRes.holdRet) + '</b> · 定投均价 ' + fmtN(dcaRes.avgCost, 2) + ' · 期末市值 ' + U.fmtMoney(dcaRes.finalValue, w.currency) + '</div><div class="tiny muted">未计手续费；仅用于比较投入节奏与波动摊薄效果。</div>', '样本不足或金额无效') + '</div>' +
      // 网格计划
      '<div class="card"><div class="card-title">网格计划 <small>区间等分挂单测算</small></div>' +
      '<div class="form-grid">' + toolInput('tools-grid-lower', '价格下限', st.grid.lower || gridLower.toFixed(2), '0.01') + toolInput('tools-grid-upper', '价格上限', st.grid.upper || gridUpper.toFixed(2), '0.01') +
      toolInput('tools-grid-grids', '网格数', st.grid.grids, '1') + toolInput('tools-grid-capital', '总资金', st.grid.capital, '1000') + '</div>' +
      out(gridRes, '<div>每格投入 <b>' + U.fmtMoney(gridRes.perGrid, w.currency) + '</b> · 网格间距 <b>' + fmtN(gridRes.step, 3) + '</b>（' + U.fmtPct(gridRes.stepPct) + '）</div>' +
        '<div class="tiny">各档买入参考占用 ' + U.fmtMoney(gridRes.totalCost, w.currency) + ' · 剩余 ' + U.fmtMoney(gridRes.leftover, w.currency) + ' · 共 ' + (gridRes.levels ? gridRes.levels.length : 0) + ' 个价位档</div><div class="tiny muted">简化模型：每格按固定资金买整股，未计手续费与单边趋势风险。</div>', '区间无效：上限需大于下限且下限大于 0') + '</div>' +
      // 凯利公式（静态计算）
      (function () {
        return '<div class="card"><div class="card-title">凯利公式速算 <small>理论最优下注比例</small></div>' +
          '<div class="form-grid">' + toolInput('tools-kelly-p', '胜率 %', (st.kelly && st.kelly.p) || '55', '1') + toolInput('tools-kelly-b', '盈亏比（盈利 / 亏损）', (st.kelly && st.kelly.b) || '1.5', '0.1') + '</div>' +
          (function () {
            const kr = T.kelly ? T.kelly({ winProb: toolNum((st.kelly && st.kelly.p) || '55') / 100, payoff: toolNum((st.kelly && st.kelly.b) || '1.5') }) : null;
            return out(kr, '<div>凯利比例 <b>' + (kr.full * 100).toFixed(1) + '%</b> · 半凯利 <b>' + (kr.half * 100).toFixed(1) + '%</b></div><div class="tiny">' + esc(kr.note) + '</div>', '胜率需在 0~100% 且盈亏比需大于 0');
          })() + '</div>';
      })() +
      '</div>';

    html += '<div class="card mt12"><div class="card-title">术语与算法小抄</div><div class="small muted" style="line-height:1.9">' +
      '· 趋势类指标（MA / EMA / MACD / DMI）回答“现在往哪走”；摆动类指标（RSI / KDJ / WR / CCI）回答“是不是涨跌过头了”；量能类指标（OBV / 量比 / VWAP）回答“有没有资金配合”。<br>' +
      '· 风险统计看三件事：波动（年化波动率 / ATR）、回撤（最大回撤 / 卡玛）、尾部（VaR / CVaR / 偏度 / 峰度）。夏普看总波动，索提诺只看下跌波动。<br>' +
      '· 仓位管理先定止损距离，再按“单笔最多亏总资金 X%”反推股数；凯利公式给出理论最优，实战一般用半凯利或更小。<br>' +
      '· 回测要计手续费与滑点，避免未来函数与过拟合；本页所有指标与计算器都在本机实时计算，不上传数据。</div></div>';
    return html;
  };

  /* ================= 页面：设置 ================= */
  UI.renderSettings = function (appObj) {
    const w = appObj.world;
    const cfg = MS.AI.ensureCfg();
    let html = '<div class="page-head"><div><h2>设置</h2><p>主题、涨跌颜色、速度、风险偏好与存储。</p></div></div>';

    const themeCard = function (t) {
      return '<div class="theme-card ' + (UI.state.theme === t.id ? 'active' : '') + '" data-act="theme-set" data-theme="' + t.id + '"><div class="theme-swatch">' + t.colors.map(function (c) { return '<i style="background:' + c + '"></i>'; }).join('') + '</div><div class="nm">' + esc(t.name) + '</div><div class="ds">' + esc(t.desc) + '</div></div>';
    };
    const darkThemes = UI.THEMES.filter(function (t) { return !t.light; });
    const lightThemes = UI.THEMES.filter(function (t) { return t.light; });
    html += '<div class="section-title">主题（共 ' + UI.THEMES.length + ' 套） <small style="font-weight:400">深色 ' + darkThemes.length + ' 套 · 日间 ' + lightThemes.length + ' 套</small></div>' +
      '<div class="tiny muted" style="margin-bottom:6px">深色主题</div><div class="theme-grid">' + darkThemes.map(themeCard).join('') + '</div>' +
      '<div class="tiny muted" style="margin:12px 0 6px">日间主题（浅色 / 护眼）</div><div class="theme-grid">' + lightThemes.map(themeCard).join('') + '</div>';

    html += '<div class="grid c2 mt16">' +
      '<div class="card"><div class="card-title">涨跌颜色</div><div class="seg"><button class="' + (UI.state.updown === 'red' ? 'active' : '') + '" data-act="updown-set" data-v="red">红涨绿跌（A股/港股习惯）</button><button class="' + (UI.state.updown === 'green' ? 'active' : '') + '" data-act="updown-set" data-v="green">绿涨红跌（美股习惯）</button></div>' +
      '<div class="tiny muted mt8">K 线、涨跌幅、买卖按钮与预测条都会同步切换。</div></div>' +
      '<div class="card"><div class="card-title">模拟速度与时间</div><div class="seg">' + MS.SPEEDS.map(function (s) { return '<button class="' + (appObj.speed === s ? 'active' : '') + '" data-act="set-speed" data-speed="' + s + '">' + s + 'x</button>'; }).join('') + '</div>' +
      '<div class="tiny muted mt8">基础周期 3 秒 / tick（1x），一个模拟日 = 240 tick（12 分钟 @1x）。16x 及以上自动使用 Web Worker 批量推进；暂停与速度切换随时可用（空格键暂停/继续）。加速只加快模拟时钟与撮合时钟，不跳过任何事件或撮合。</div></div>' +
      '</div>';

    html += '<div class="grid c2 mt12">' +
      '<div class="card" data-guide="risk"><div class="card-title">风险偏好检查 <small>' + (w && w.stats.riskChecks ? '已完成' : '未完成') + '</small></div>' +
      (w && w.meta.riskStyle ? '<div class="row"><span class="badge accent-bg">当前偏好：' + (w.meta.riskStyle === 'conservative' ? '保守型' : w.meta.riskStyle === 'aggressive' ? '激进型' : '平衡型') + '</span><span class="tiny muted">风险偏好只用于提示与任务，不改变撮合规则。</span></div>' :
        '<div class="row"><button class="btn sm" data-act="risk-check" data-style="conservative">保守型</button><button class="btn sm" data-act="risk-check" data-style="balanced">平衡型</button><button class="btn sm" data-act="risk-check" data-style="aggressive">激进型</button></div><div class="tiny muted mt8">完成风险偏好检查可领取主线任务奖励（+35 XP）。</div>') +
      '</div>' +
      '<div class="card"><div class="card-title">存储与备份</div><div class="row"><span class="badge ok-bg">' + esc(appObj.storageBackend || MS.Store.backendName()) + '</span><span class="badge">每 10 秒自动保存</span><span class="badge">最后保存 ' + (appObj.lastSaveAt ? fmtTime(appObj.lastSaveAt) : '--') + '</span></div>' +
      '<div class="row mt12"><button class="btn sm primary" data-act="world-save">立即保存</button><button class="btn sm danger" data-act="reset-all">清空全部存档</button></div>' +
      '<div class="tiny muted mt8">IndexedDB 不可用时自动降级 localStorage；file:// 直接打开时也可离线使用（Service Worker 仅在 http/https 下生效）。</div></div>' +
      '</div>';

    html += '<div class="card mt12"><div class="card-title">AI 与离线</div><div class="row"><span class="badge ' + (cfg.enabled ? 'ok-bg' : '') + '">AI 总开关：' + (cfg.enabled ? '开' : '关（零 Token）') + '</span><span class="badge">本地模板：' + (cfg.localTemplate ? '开' : '关') + '</span><span class="badge">已用 Token ' + cfg.tokensUsed + '/' + cfg.tokenBudget + '</span></div>' +
      '<div class="row mt12"><button class="btn sm" data-act="nav" data-nav="lab">前往 AI 实验室</button><button class="btn sm" data-act="nav" data-nav="worlds">前往世界管理</button></div></div>';

    html += '<div class="card mt12"><div class="card-title">新手引导</div><div class="small muted" style="line-height:1.9">第一次进入新世界会自动弹出分步引导，随时可以跳过；之后想重看，点顶栏「?」或下面的按钮。首页「今日指引」列出 7 个新手小目标，全部完成奖励 ' + MS.Guide.REWARD_XP + ' XP。</div>' +
      '<div class="row mt12"><button class="btn sm primary" data-act="guide-start">重看新手引导</button><button class="btn sm" data-act="nav" data-nav="home">回首页看今日指引</button></div></div>';

    html += '<div class="card mt12"><div class="card-title">关于久留美模拟器 v1.1.0</div><div class="small muted" style="line-height:1.9">' +
      '开源、完全离线的股票市场模拟游戏：ABM 多主体市场 + 极简 / 标准 / 拟真三模式 + 五档盘口逐档撮合 + 12 个本地预测模型 + 算法竞技场 + 市场百科与本地计算器 + 盘感挑战 + 打新申购 + 止损止盈条件单 + 成长系统。<br>' +
      '技术栈：原生 HTML / CSS / JavaScript，Canvas 高 DPI 图表，IndexedDB / localStorage，Service Worker / PWA，Web Worker；无后端、无需登录、不依赖外部 CDN。桌面浏览器、手机浏览器和 Android APK 均可离线游玩。<br>' +
      '许可：MIT License，可自由使用、修改、再分发（无需署名）。源码与 APK 见 GitHub 仓库。<br>' +
      '声明：内置行情为离线示例快照，虚拟行情完全由随机种子与本地引擎生成；联网同步与 AI 调用均为可选，失败会如实提示并回退本地。所有内容仅供学习娱乐，不构成投资建议。</div></div>';
    return html;
  };

  /* ================= 页面后处理（绘制图表） ================= */
  UI.afterRender = function (tab, appObj) {
    const w = appObj.world; if (!w) return;
    if (tab === 'home') {
      const cv = document.getElementById('home-idx');
      if (cv) UI.drawLines(cv, [{ data: w.index.history.map(function (p) { return { t: p.t, v: p.v }; }), color: cssVar('--accent'), fill: true }], { height: 90, zero: false, fmt: function (v) { return v.toFixed(0); } });
      const mt = document.getElementById('mini-trend');
      if (mt) {
        const ms = MS.World.getStock(w, UI.state.tradeSymbol) || w.stocks[0];
        if (ms) {
          const closes = (ms.history || []).slice(-60).map(function (b) { return { t: b.t, v: b.c }; });
          const up = H.chg(w, ms).pct >= 0;
          UI.drawLines(mt, [{ data: closes, color: up ? cssVar('--up') : cssVar('--down'), width: 2, fill: true }], { height: 200, fmt: function (v) { return v.toFixed(2); } });
        }
      }
    }
    if (tab === 'detail') {
      const s = MS.World.getStock(w, UI.state.detailSymbol) || w.stocks[0];
      const cv = document.getElementById('detail-kline');
      if (cv) UI.drawKline(cv, s.history || [], { range: (UI.state.klineRange === 0 || !UI.state.klineRange) ? 0 : UI.state.klineRange, height: 330, barInterval: w.barInterval || 10, hollow: true });
    }
    if (tab === 'market' || tab === 'home') {
      const sparks = document.querySelectorAll('canvas[data-spark]');
      sparks.forEach(function (cv) {
        const s = MS.World.getStock(w, cv.dataset.spark);
        if (!s) return;
        const closes = (s.history || []).slice(-24).map(function (b) { return b.c; });
        const c = H.chg(w, s);
        UI.drawSpark(cv, closes, c.pct >= 0 ? cssVar('--up') : cssVar('--down'));
      });
    }
    if (tab === 'overview') {
      const cv1 = document.getElementById('ov-index');
      if (cv1) UI.drawLines(cv1, [{ data: w.index.history.map(function (p) { return { t: p.t, v: p.v }; }), color: cssVar('--accent'), fill: true }], { height: 190, fmt: function (v) { return v.toFixed(0); } });
      const cv2 = document.getElementById('ov-sent');
      if (cv2) UI.drawLines(cv2, [
        { data: (w.sentimentHistory || []).map(function (p) { return { t: p.t, v: p.v }; }), color: cssVar('--accent') },
        { data: (w.flowHistory || []).map(function (p) { return { t: p.t, v: p.v }; }), color: cssVar('--warn') },
      ], { height: 190, zero: true, fmt: function (v) { return v.toFixed(2); } });
    }
    if (tab === 'arena') {
      const st = UI.state.arena;
      const cv = document.getElementById('arena-curve');
      if (cv && st.result) {
        const curve = st.result.curve || [];
        const cap = 10000;
        const bh = curve.map(function (p) { return { t: p.i, v: p.i > 0 && w ? null : null }; });
        const s = MS.World.getStock(w, st.symbol);
        const closes = s ? s.history.map(function (b) { return b.c; }) : [];
        const bhData = curve.map(function (p) { return { t: p.i, v: closes[p.i] !== undefined ? cap * closes[p.i] / closes[0] : cap }; });
        UI.drawLines(cv, [
          { data: curve.map(function (p) { return { t: p.i, v: p.v }; }), color: cssVar('--accent'), width: 2, fill: true },
          { data: bhData, color: cssVar('--warn'), width: 1.5 },
        ], { height: 200, fmt: function (v) { return v.toFixed(0); } });
      }
      const cvMc = document.getElementById('arena-mc');
      if (cvMc && st.mcRes && st.mcRes.range) {
        const mc = st.mcRes, s = MS.World.getStock(w, st.symbol);
        const base = s ? s.price : mc.median;
        UI.drawLines(cvMc, [{ data: [{ v: mc.range[0] }, { v: base }, { v: mc.median }, { v: mc.range[1] }], color: cssVar('--accent2'), width: 2 }], { height: 90, fmt: function (v) { return v.toFixed(2); } });
      } else if (cvMc) {
        const ctx = cvMc.getContext('2d');
        const dpr = Math.min(3, root.devicePixelRatio || 1);
        cvMc.width = Math.round((cvMc.clientWidth || 300) * dpr); cvMc.height = Math.round(90 * dpr);
        cvMc.style.height = '90px';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, cvMc.width, 90);
        ctx.fillStyle = cssVar('--muted', '#888'); ctx.font = '12px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('运行蒙特卡洛后显示 90% 价格区间', (cvMc.clientWidth || 300) / 2, 48);
      }
    }
  };

  /* ================= 动作：通用 ================= */
  A['nav'] = function (ds) { MS.app.setTab(ds.nav); };
  A['updown-toggle'] = function () { UI.applyUpDown(UI.state.updown === 'red' ? 'green' : 'red'); };
  A['open-stock'] = function (ds) {
    UI.state.detailSymbol = ds.symbol;
    UI.state.klineRange = 80;
    UI.state.predCache = null;
    const w = world();
    if (w) { w.stats.views = w.stats.views || {}; if (!w.stats.views[ds.symbol]) { w.stats.views[ds.symbol] = 1; w.stats.dayViews = (w.stats.dayViews || 0) + 1; } }
    MS.app.setTab('detail');
  };
  A['goto-trade'] = function (ds) {
    UI.state.tradeSymbol = ds.symbol; UI.state.tradeResult = null; UI.state.tradeSide = ds.side === 'sell' ? 'sell' : 'buy'; UI.state.qty = ''; UI.state.amount = ''; UI.state.limit = '';
    MS.app.setTab('trade');
  };
  A['kline-range'] = function (ds) { const n = Number(ds.range); UI.state.klineRange = isFinite(n) && n >= 0 ? n : 80; UI.refresh(true); };

  /* 首页 / 市场 AI */
  A['home-ai'] = async function () {
    const w = world(); if (!w) return;
    UI.state.aiBusy = true; UI.refresh(true);
    try {
      const idxH = w.index.history || [];
      const prev = idxH.length > 1 ? idxH[idxH.length - 2].v : w.index.value;
      const r = await MS.AI.explain(w, 'commentary', { indexRet: prev ? (w.index.value - prev) / prev : 0 });
      UI.state.aiHome = r;
      if (!r.ok) UI.toast(r.error || 'AI 未开启', 'err');
    } catch (e) { UI.toast('AI 解说失败：' + (e.message || e), 'err'); }
    UI.state.aiBusy = false; UI.refresh(true);
  };
  A['ov-ai'] = async function () {
    const w = world(); if (!w) return;
    UI.state.aiBusy = true; UI.refresh(true);
    try {
      const idxH = w.index.history || [];
      const prev = idxH.length > 1 ? idxH[idxH.length - 2].v : w.index.value;
      const r = await MS.AI.explain(w, 'marketBrief', { indexRet: prev ? (w.index.value - prev) / prev : 0 });
      UI.state.aiHome = Object.assign({}, UI.state.aiHome || {}, { overview: r });
      if (!r.ok) UI.toast(r.error || 'AI 未开启', 'err');
    } catch (e) { UI.toast('AI 简报失败：' + (e.message || e), 'err'); }
    UI.state.aiBusy = false; UI.refresh(true);
  };
  A['ov-ai-event'] = async function () {
    const w = world(); if (!w) return;
    const ev = w.events.length ? w.events[w.events.length - 1] : (w.news && w.news[0]);
    if (!ev) { UI.toast('当前还没有事件可解读', ''); return; }
    UI.state.aiBusy = true; UI.refresh(true);
    try {
      const r = await MS.AI.explain(w, 'eventNarration', { event: ev });
      UI.state.aiHome = Object.assign({}, UI.state.aiHome || {}, { overview: r });
      if (!r.ok) UI.toast(r.error || 'AI 未开启', 'err');
    } catch (e) { UI.toast('AI 解读失败：' + (e.message || e), 'err'); }
    UI.state.aiBusy = false; UI.refresh(true);
  };
  A['pred-log'] = function (ds) {
    const w = world(); if (!w) return;
    const s = MS.World.getStock(w, ds.symbol); if (!s) return;
    const pred = UI.getPrediction(w, s);
    if (!pred || !pred.combined) { UI.toast('数据不足，无法记录预测', 'err'); return; }
    MS.Predict.recordLog(w, s, pred.combined, 1);
    UI.toast('已记录 ' + s.name + ' 的预测，1 根 K 线后自动结算对照', 'ok');
    UI.refresh(true);
  };

  /* ================= 动作：交易 ================= */
  A['trade-side'] = function (ds) { UI.state.tradeSide = ds.side === 'sell' ? 'sell' : 'buy'; UI.state.tradeResult = null; UI.refresh(true); };
  A['trade-type'] = function (ds) { UI.state.tradeType = ds.type === 'limit' ? 'limit' : 'market'; UI.refresh(true); };
  A['trade-fill'] = async function (ds) {
    const w = world(); const s = MS.World.getStock(w, UI.state.tradeSymbol); if (!s) return;
    const f = Number(ds.fill) || 1;
    const mode = MS.Data.modeOf(w);
    const lot = MS.OrderBook.lotOf(w, s);
    const st = MS.Trade.stockState(w, s);
    if (mode.byAmount) {
      if (UI.state.tradeSide === 'buy') {
        const px = UI.state.tradeType === 'limit' ? (Number(UI.state.limit) || s.price) : s.price * 1.004;
        UI.state.amount = String(Math.floor(w.player.cash * f / Math.max(0.01, px)));
      } else {
        const pos = w.player.positions[s.symbol];
        UI.state.amount = String(Math.floor((pos ? pos.qty : 0) * s.price * f));
      }
      UI.refresh(true); return;
    }
    const lp = UI.state.tradeType === 'limit' ? (Number(UI.state.limit) || s.price) : s.price * 1.004;
    if (UI.state.tradeSide === 'buy') {
      const budget = w.player.cash * f;
      let qty = Math.floor(budget / (lp * 1.002) / lot) * lot;
      if (qty < lot) qty = 0;
      UI.state.qty = String(qty);
    } else {
      const sq = MS.Trade.sellableQty(w, s);
      let qty = Math.floor(sq * f);
      if (mode.domainRules && lot > 1) qty = Math.floor(qty / lot) * lot;
      UI.state.qty = String(qty);
    }
    UI.refresh(true);
  };
  A['trade-switch'] = function (ds) {
    if (!ds.symbol) return;
    UI.state.tradeSymbol = ds.symbol; UI.state.tradeResult = null; UI.state.qty = ''; UI.state.amount = ''; UI.state.limit = '';
    if (ds.side === 'sell' || ds.side === 'buy') UI.state.tradeSide = ds.side;
    UI.refresh(true);
  };
  A['trade-pick-price'] = function (ds) {
    const p = Number(ds.price); if (!isFinite(p) || p <= 0) return;
    UI.state.tradeType = 'limit'; UI.state.limit = p.toFixed(2); UI.state.tradeResult = null;
    UI.refresh(true);
  };
  A['trade-amount-set'] = function (ds) {
    const w = world(); if (!w) return;
    UI.state.amount = ds.amount === 'all' ? String(Math.floor(w.player.cash * 100) / 100) : String(ds.amount || '');
    UI.refresh(true);
  };
  A['mkt-sort'] = function (ds) { UI.state.listFilter.sort = ds.sort || 'chg'; UI.refresh(true); };
  A['mkt-tag'] = function (ds) { UI.state.listFilter.tag = ds.tag || 'ALL'; UI.refresh(true); };
  A['wf-capital-set'] = function (ds) { wf().capital = String(ds.v || '100000'); UI.refresh(true); };
  A['wf-seed-rand'] = function () { wf().seed = String(Math.floor(Math.random() * 4294967295) + 1); UI.refresh(true); };
  A['guess-submit'] = function (ds) {
    const w = world(); if (!w) return;
    const sym = UI.state.guessSymbol || (w.stocks[0] && w.stocks[0].symbol);
    const r = MS.Play.guess(w, sym, ds.dir);
    if (!r.ok) { UI.toast(r.error, 'err'); return; }
    UI.toast('已记下：猜「' + r.guess.name + '」明日' + (r.guess.dir === 'up' ? '上涨' : '下跌') + '，下一交易日开盘结算', 'ok');
    UI.refresh(true);
  };
  A['ipo-apply'] = function () {
    const w = world(); if (!w) return;
    const r = MS.Play.applyIPO(w);
    if (!r.ok) { UI.toast(r.error, 'err'); return; }
    UI.toast('申购成功：已冻结 ' + U.fmtMoney(r.cost, w.currency) + '，下一交易日开盘公布中签结果并上市', 'ok');
    UI.refresh(true);
  };
  A['stop-set'] = async function (ds) {
    const w = world(); if (!w) return;
    const s = MS.World.getStock(w, ds.symbol); if (!s) return;
    const kind = ds.kind === 'take' ? 'take' : 'stop';
    const isStop = kind === 'stop';
    const suggest = (s.price * (isStop ? 0.92 : 1.08)).toFixed(2);
    const val = await UI.modal({
      title: (isStop ? '设置止损' : '设置止盈') + ' · ' + s.name,
      text: '现价 ' + s.price.toFixed(2) + '。触发后按市价卖出全部可卖持仓，' + (isStop ? '止损价需低于现价。' : '止盈价需高于现价。') + '拟真模式下仅在交易时段触发；停牌或 T+1 不可卖时自动等待。',
      input: { value: suggest, placeholder: '触发价' },
      buttons: [{ text: '取消', value: false }, { text: '确认设置', value: true, cls: 'primary' }],
    });
    if (val === false || val === null || val === undefined || val === '') return;
    const r = MS.Trade.addStop(w, s.symbol, kind, val);
    if (!r.ok) { UI.toast(r.error, 'err'); return; }
    UI.toast((isStop ? '止损' : '止盈') + '条件单已设置：' + s.name + ' @ ' + r.stop.price.toFixed(2), 'ok');
    UI.refresh(true);
  };
  A['stop-del'] = function (ds) {
    const w = world(); if (!w) return;
    const r = MS.Trade.removeStop(w, ds.id);
    if (!r.ok) { UI.toast(r.error, 'err'); return; }
    UI.toast('条件单已撤销', 'ok');
    UI.refresh(true);
  };
  A['pick-sell'] = function (ds) {
    UI.state.tradeSide = 'sell'; UI.state.tradeType = 'market'; UI.state.tradeSymbol = ds.symbol; UI.state.qty = ''; UI.state.tradeResult = null; UI.refresh(true);
    const v = document.getElementById('view'); if (v) v.scrollTop = 0;
  };
  A['trade-submit'] = async function (ds, el) {
    const appObj = MS.app; const w = world(); if (!w) return;
    await appObj.drain();
    const s = MS.World.getStock(w, UI.state.tradeSymbol);
    if (!s) { UI.toast('请选择股票', 'err'); return; }
    const side = ds.side || UI.state.tradeSide;
    let res;
    if (MS.Data.modeOf(w).byAmount) {
      res = appObj.tradeEngine.placeByAmount(s.symbol, side, UI.state.amount);
    } else {
      const type = MS.Data.modeOf(w).limit ? UI.state.tradeType : 'market';
      res = appObj.tradeEngine.placeOrder({ symbol: s.symbol, side: side, type: type, qty: Number(UI.state.qty), limitPrice: type === 'limit' ? Number(UI.state.limit || s.price) : undefined });
    }
    if (!res.ok) {
      UI.state.tradeResult = { ok: false, msg: '下单失败：' + res.error };
      UI.toast('下单失败：' + res.error, 'err');
    } else if (res.pending) {
      UI.state.tradeResult = { ok: true, msg: '委托已提交：已成交 ' + U.fmtNum(res.filledQty || 0, 0) + ' 股，剩余 ' + U.fmtNum(res.order ? res.order.qty : 0, 0) + ' 股挂单中（均价 ' + (res.price || 0).toFixed(2) + '，手续费 ' + U.fmtNum(res.fee || 0, 2) + '）' };
      UI.toast('委托已提交，部分/全部挂单等待成交', 'ok');
      UI.state.qty = '';
    } else {
      UI.state.tradeResult = { ok: true, msg: (side === 'buy' ? '买入成功' : '卖出成功') + '：' + U.fmtNum(res.qty, 0) + ' 股，均价 ' + Number(res.price).toFixed(2) + '，金额 ' + U.fmtMoney(res.value, w.currency) + '，手续费 ' + U.fmtNum(res.fee, 2) + (res.fills && res.fills.length > 1 ? '（分 ' + res.fills.length + ' 档成交）' : '') };
      UI.toast((side === 'buy' ? '买入成功' : '卖出成功') + ' ' + U.fmtNum(res.qty, 0) + ' 股 @ ' + Number(res.price).toFixed(2), 'ok');
      UI.state.qty = ''; if (MS.Data.modeOf(w).byAmount) UI.state.amount = '';
    }
    UI.refresh(true);
  };
  A['cancel-order'] = async function (ds) {
    await MS.app.drain();
    const r = MS.app.tradeEngine.cancelOrder(ds.id);
    if (r.ok) UI.toast('已撤单，冻结资金/股份已释放', 'ok'); else UI.toast('撤单失败：' + r.error, 'err');
    UI.refresh(true);
  };

  /* ================= 动作：百科小工具 / 极简单页 / 常驻动态条 ================= */
  A['tools-cat'] = function (ds) { toolsState().cat = ds.cat || '全部'; UI.refresh(true); };
  A['mini-select'] = function (ds) {
    if (!ds.symbol) return;
    UI.state.tradeSymbol = ds.symbol; UI.state.tradeResult = null; UI.state.detailSymbol = ds.symbol;
    UI.refresh(true);
    const v = document.getElementById('view'); if (v) v.scrollTop = 0;
  };
  A['mini-sell-all'] = async function (ds) {
    const appObj = MS.app, w = world(); if (!w || !ds.symbol) return;
    await appObj.drain();
    const s = MS.World.getStock(w, ds.symbol); if (!s) return;
    const r = appObj.tradeEngine.placeByAmount(s.symbol, 'sell', 1e15);
    if (!r.ok) { UI.state.tradeResult = { ok: false, msg: '卖出失败：' + r.error }; UI.toast('卖出失败：' + r.error, 'err'); }
    else {
      UI.state.tradeResult = { ok: true, msg: '卖出成功：' + U.fmtNum(r.qty, 0) + ' 股，均价 ' + Number(r.price).toFixed(2) + '，金额 ' + U.fmtMoney(r.value, w.currency) + '，手续费 ' + U.fmtNum(r.fee, 2) };
      UI.toast('已全部卖出 ' + s.name + ' ' + U.fmtNum(r.qty, 0) + ' 股 @ ' + Number(r.price).toFixed(2), 'ok');
    }
    UI.refresh(true);
  };
  A['ticker-more'] = function () {
    const appObj = MS.app, w = world(); if (!w) return;
    if (MS.Data.modeOf(w).singlePage) return;
    if (appObj.tab !== 'home') appObj.setTab('home');
    setTimeout(function () {
      const el = document.querySelector('.news-list');
      if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };
  (function () {
    [['pos', ['capital', 'riskPct', 'entry', 'stop']],
     ['be', ['buy', 'buyFee', 'sellFee']],
     ['comp', ['principal', 'rate', 'periods']],
     ['dca', ['amount', 'every']],
     ['grid', ['lower', 'upper', 'grids', 'capital']],
     ['kelly', ['p', 'b']]].forEach(function (grp) {
      grp[1].forEach(function (field) {
        I['tools-' + grp[0] + '-' + field] = function (el) {
          const st = toolsState();
          st[grp[0]] = st[grp[0]] || {};
          st[grp[0]][field] = el.value;
          UI.refresh(true);
        };
      });
    });
    UI.inputs['tools-q'] = function (el) { toolsState().q = el.value; UI.refresh(true); };
  })();

  /* ================= 动作：AI 实验室 ================= */
  function saveAIConfig() {
    try { localStorage.setItem('marketsim:aiconfig', JSON.stringify(MS.AI.ensureCfg())); } catch (e) {}
  }
  A['lab-save'] = function () {
    const cfg = MS.AI.ensureCfg();
    const clampNum = function (v, a, b, d) { const n = Number(v); return isFinite(n) ? Math.max(a, Math.min(b, n)) : d; };
    cfg.temperature = clampNum(cfg.temperature, 0, 2, 0.7);
    cfg.tokenBudget = Math.max(0, Math.floor(clampNum(cfg.tokenBudget, 0, 1e9, 60000)));
    cfg.baseUrl = String(cfg.baseUrl || '').trim();
    cfg.model = String(cfg.model || '').trim() || 'gpt-4o-mini';
    saveAIConfig();
    UI.toast('AI 配置已保存到本机', 'ok');
    UI.refresh(true);
  };
  A['lab-reset-budget'] = function () { const cfg = MS.AI.ensureCfg(); cfg.tokensUsed = 0; cfg.lastError = null; saveAIConfig(); UI.toast('Token 计数已重置', 'ok'); UI.refresh(true); };
  A['lab-zero'] = function () {
    const cfg = MS.AI.ensureCfg();
    cfg.enabled = false; cfg.apiKey = '';
    for (const k in cfg.features) cfg.features[k] = false;
    saveAIConfig(); UI.toast('已切回零 Token 模式（AI 总开关关闭，Key 已清空）', 'ok'); UI.refresh(true);
  };
  A['lab-gen-event'] = async function () {
    const w = world(); if (!w) return;
    await MS.app.drain();
    const cfg = MS.AI.ensureCfg();
    UI.state.aiGenMsg = '';
    if (!(cfg.enabled && cfg.features.eventNarration && cfg.apiKey)) {
      UI.state.aiGenOk = false;
      UI.state.aiGenMsg = '未生成：需要开启 AI 总开关、勾选「事件解读」并填写 API Key（当前为本地/零 Token 模式，不生成事件）。';
      UI.toast('未启用远端 AI 事件生成', 'err');
      UI.refresh(true); return;
    }
    UI.state.labBusy = true; UI.refresh(true);
    try {
      const before = w.events.length;
      const ev = await MS.AI.generateEvent(w);
      UI.state.labBusy = false;
      UI.state.aiGenOk = !!ev;
      if (ev) { UI.state.aiGenMsg = '已生成事件：' + ev.title + '（影响 ' + U.fmtPct(ev.impact * 10, 1) + '，剩余 ' + ev.remaining + ' tick）'; UI.toast('AI 事件已写入虚拟市场', 'ok'); }
      else { UI.state.aiGenMsg = '生成失败：远端 AI 未返回有效事件' + (cfg.lastError ? '（' + cfg.lastError + '）' : '') + '，世界未改变。'; UI.toast('AI 事件生成失败', 'err'); }
    } catch (e) { UI.state.labBusy = false; UI.state.aiGenOk = false; UI.state.aiGenMsg = '生成失败：' + (e.message || e); }
    UI.state.labBusy = false; UI.refresh(true);
  };
  A['lab-run'] = async function (ds) {
    const w = world(); if (!w) return;
    const feature = ds.feature;
    UI.state.labBusy = true; UI.refresh(true);
    try {
      const ctx = {};
      const idxH = w.index.history || [];
      const prev = idxH.length > 1 ? idxH[idxH.length - 2].v : w.index.value;
      ctx.indexRet = prev ? (w.index.value - prev) / prev : 0;
      const curStock = MS.World.getStock(w, UI.state.detailSymbol) || w.stocks[0];
      ctx.stock = curStock;
      try { ctx.pred = UI.getPrediction(w, curStock); } catch (e) { ctx.pred = null; }
      ctx.event = (w.events && w.events.length ? w.events[w.events.length - 1] : (w.news && w.news[0])) || null;
      const r = await MS.AI.explain(w, feature, ctx);
      UI.state.labOut[feature] = r;
      if (!r.ok) UI.toast(r.error || '生成失败', 'err');
      else if (r.warning) UI.toast(r.warning, '');
    } catch (e) { UI.toast('生成失败：' + (e.message || e), 'err'); }
    UI.state.labBusy = false; UI.refresh(true);
  };
  I['lab-baseUrl'] = function (el) { MS.AI.ensureCfg().baseUrl = el.value; };
  I['lab-apiKey'] = function (el) { MS.AI.ensureCfg().apiKey = el.value; };
  I['lab-model'] = function (el) { MS.AI.ensureCfg().model = el.value; };
  I['lab-temp'] = function (el) { MS.AI.ensureCfg().temperature = Number(el.value); };
  I['lab-budget'] = function (el) { MS.AI.ensureCfg().tokenBudget = Number(el.value); };

  /* ================= 动作：算法竞技场 ================= */
  function arenaCloses() {
    const w = world(); const s = MS.World.getStock(w, UI.state.arena.symbol); if (!s) return [];
    return s.history.map(function (b) { return b.c; });
  }
  A['arena-run'] = async function () {
    const appObj = MS.app; const w = world(); if (!w) return;
    const st = UI.state.arena;
    const closes = arenaCloses();
    const fast = Math.max(2, Math.min(120, Math.floor(Number(st.fast) || 5)));
    const slow = Math.max(fast + 1, Math.min(250, Math.floor(Number(st.slow) || 20)));
    const feeRate = Math.max(0, Math.min(0.05, Number(st.fee) || 0));
    if (closes.length < slow + 3) { UI.toast('样本不足：需要至少 ' + (slow + 3) + ' 根 K 线（当前 ' + closes.length + ' 根）', 'err'); return; }
    st.busy = true; UI.refresh(true);
    try {
      const r = await appObj.workerCall('backtest', { closes: closes, fast: fast, slow: slow, feeRate: feeRate, capital: 10000 });
      if (r.ok && r.result) { st.result = r.result; w.stats.lab = (w.stats.lab || 0) + 1; UI.toast('回测完成：策略 ' + U.fmtPct(r.result.ret) + ' vs 买入持有 ' + U.fmtPct(r.result.buyHoldRet), 'ok'); }
      else UI.toast('回测失败：' + (r.error || '未知错误'), 'err');
    } catch (e) { UI.toast('回测失败：' + (e.message || e), 'err'); }
    st.busy = false; UI.refresh(true);
  };
  A['arena-models'] = async function () {
    const appObj = MS.app; const w = world(); if (!w) return;
    const st = UI.state.arena;
    const closes = arenaCloses();
    if (closes.length < 45) { UI.toast('样本不足：至少需要约 45 根 K 线', 'err'); return; }
    st.busy = true; UI.refresh(true);
    try {
      const horizon = Math.max(1, Math.min(10, Math.floor(Number(st.horizon) || 1)));
      let weights;
      if (!w.settings.autoWeights) weights = Object.assign({}, MS.Predict.DEFAULT_WEIGHTS, w.settings.modelWeights || {});
      const r = await appObj.workerCall('arena', { closes: closes, opts: { horizon: horizon, weights: weights } });
      if (r.ok && r.result) { st.arenaRes = r.result; w.stats.lab = (w.stats.lab || 0) + 1; UI.toast('模型竞技场完成，共检验 ' + r.result.samples + ' 个样本', 'ok'); }
      else UI.toast('竞技场计算失败：' + (r.error || '未知错误'), 'err');
    } catch (e) { UI.toast('竞技场计算失败：' + (e.message || e), 'err'); }
    st.busy = false; UI.refresh(true);
  };
  A['arena-mc'] = async function () {
    const appObj = MS.app; const w = world(); if (!w) return;
    const st = UI.state.arena; const closes = arenaCloses();
    if (closes.length < 25) { UI.toast('样本不足，至少需要 25 根 K 线', 'err'); return; }
    st.busy = true; UI.refresh(true);
    try {
      const r = await appObj.workerCall('mc', { closes: closes, steps: 5, sims: 240 });
      if (r.ok && r.result) st.mcRes = r.result; else UI.toast('蒙特卡洛失败：' + (r.error || '未知错误'), 'err');
    } catch (e) { UI.toast('蒙特卡洛失败：' + (e.message || e), 'err'); }
    st.busy = false; UI.refresh(true);
  };
  A['arena-weight-mode'] = function (ds) {
    const w = world(); if (!w) return;
    w.settings.autoWeights = ds.mode !== 'manual';
    if (!w.settings.autoWeights) w.settings.modelWeights = Object.assign({}, MS.Predict.DEFAULT_WEIGHTS, w.settings.modelWeights || {});
    UI.toast(w.settings.autoWeights ? '预测权重：自动（按历史命中率）' : '预测权重：手动可调', 'ok');
    UI.state.predCache = null; UI.refresh(true);
  };
  I['arena-w'] = function (el, ds) {
    const w = world(); if (!w) return;
    const id = ds.id; const v = Math.max(0, Math.min(3, Number(el.value) || 0));
    w.settings.modelWeights = Object.assign({}, MS.Predict.DEFAULT_WEIGHTS, w.settings.modelWeights || {});
    w.settings.modelWeights[id] = v;
    w.settings.autoWeights = false;
    UI.state.predCache = null;
  };
  I['arena-fast'] = function (el) { UI.state.arena.fast = Number(el.value) || 5; };
  I['arena-slow'] = function (el) { UI.state.arena.slow = Number(el.value) || 20; };
  I['arena-fee'] = function (el) { const v = Number(el.value); UI.state.arena.fee = isFinite(v) ? Math.max(0, v) / 100 : 0.001; };

  /* ================= 动作：世界管理 ================= */
  function wf() { return UI.state.worldForm; }
  A['wf-market'] = function (ds) {
    const f = wf(); f.market = ds.market; f.snapshot = null; f.syncState = null; f.syncMsg = ''; f.sectors = []; f.symbols = '';
    if (f.scope === 'SYNC' || f.scope === 'IMPORT') { /* 保留范围 */ }
    UI.refresh(true);
  };
  A['wf-mode'] = function (ds) { wf().mode = ds.mode; UI.refresh(true); };
  A['wf-scope'] = function (ds) { const f = wf(); f.scope = ds.scope; f.syncMsg = ''; if (ds.scope === 'ALL' || ds.scope === 'SECTOR' || ds.scope === 'CUSTOM') { f.snapshot = null; f.snapshotMeta = null; } UI.refresh(true); };
  A['wf-sector'] = function (ds) {
    const f = wf(); f.sectors = f.sectors || [];
    const i = f.sectors.indexOf(ds.sector);
    if (i >= 0) f.sectors.splice(i, 1); else f.sectors.push(ds.sector);
    UI.refresh(true);
  };
  A['wf-clear-snapshot'] = function () { const f = wf(); f.snapshot = null; f.snapshotMeta = null; f.syncMsg = ''; UI.refresh(true); };
  A['world-sync'] = async function () {
    const f = wf();
    const uni = MS.Data.universe(f.market);
    f.syncState = 'loading'; f.syncMsg = ''; UI.refresh(true);
    try {
      const res = await MS.RealData.syncQuotes(uni, 9000);
      if (res.ok && res.quotes.length) {
        const bySym = {};
        res.quotes.forEach(function (q) { bySym[q.symbol] = q; });
        f.snapshot = uni.filter(function (s) { return bySym[s.symbol]; }).map(function (s) {
          const q = bySym[s.symbol];
          return { symbol: s.symbol, name: s.name || q.name, sector: s.sector, market: s.market, price: q.price, prevClose: q.prevClose, open: q.open, high: q.high, low: q.low, vol: s.vol, beta: s.beta, liquidity: s.liquidity, real: true, realPrice: q.price, quoteTime: q.quoteTime };
        });
        if (!f.snapshot.length) { f.snapshot = null; f.syncMsg = '接口返回的代码与当前股票池不匹配，未采用。'; }
        else {
          f.snapshotMeta = { type: 'network', label: '联网同步真实快照 ' + res.quotes.length + '/' + uni.length + ' 只 · ' + fmtTime(res.syncedAt) };
          f.syncMsg = '同步成功：' + f.snapshot.length + ' 只股票（失败 ' + res.failed.length + ' 只' + (res.failed.length ? '：' + res.failed.slice(0, 6).join('、') : '') + '）。真实价格仅作为新世界初始快照。';
        }
      } else {
        f.snapshot = null; f.snapshotMeta = null;
        f.syncMsg = '联网同步失败：' + (res.error || '接口无响应') + '。未获得任何真实数据，将继续使用内置离线快照（绝不伪造同步状态）。';
        UI.toast('联网同步失败，已回退内置快照', 'err');
      }
    } catch (e) {
      f.snapshot = null; f.snapshotMeta = null;
      f.syncMsg = '联网同步失败：' + (e.message || e) + '。将继续使用内置离线快照。';
      UI.toast('联网同步失败，已回退内置快照', 'err');
    }
    f.syncState = 'done'; UI.refresh(true);
  };
  A['wf-parse-import'] = function () {
    const f = wf();
    const r = MS.RealData.parseImport(f.importText || '');
    if (!r.ok) { f.snapshot = null; f.snapshotMeta = null; f.syncMsg = '导入解析失败：' + r.error; UI.toast('解析失败：' + r.error, 'err'); }
    else {
      f.snapshot = r.stocks;
      f.snapshotMeta = { type: 'imported', label: '导入数据 ' + r.stocks.length + ' 只' };
      f.syncMsg = '解析成功：共 ' + r.stocks.length + ' 只股票' + (r.stocks[0].history ? '（含历史 K 线 ' + r.stocks[0].history.length + ' 根）' : '') + '。';
      UI.toast('已解析 ' + r.stocks.length + ' 只股票', 'ok');
    }
    UI.refresh(true);
  };
  A['world-create'] = async function () {
    const appObj = MS.app; const f = wf();
    await appObj.drain();
    const cfg = {
      name: (f.name || '').trim() || undefined,
      market: f.market, mode: f.mode,
      seed: f.seed ? U.parseSeed(f.seed) : undefined,
      initialCapital: Math.max(1000, Number(f.capital) || 100000),
      agentCount: Math.max(5, Math.min(2000, Math.floor(Number(f.agents) || 120))),
    };
    if (!cfg.seed) cfg.seed = Math.floor(Math.random() * 4294967295) + 1;
    if (f.scope === 'SECTOR' && f.sectors && f.sectors.length) cfg.sectors = f.sectors.slice();
    if (f.scope === 'CUSTOM') {
      const syms = String(f.symbols || '').split(/[,\s，、]+/).map(function (s) { return s.trim().toUpperCase(); }).filter(Boolean);
      if (syms.length) cfg.symbols = syms;
    }
    if ((f.scope === 'SYNC' || f.scope === 'IMPORT') && f.snapshot && f.snapshot.length) {
      cfg.snapshot = f.snapshot;
      cfg.snapshotMeta = f.snapshotMeta;
      cfg.dataSource = { type: f.snapshotMeta && f.snapshotMeta.type || 'snapshot', label: f.snapshotMeta ? f.snapshotMeta.label : '自定义快照', syncedAt: Date.now() };
    } else {
      cfg.dataSource = { type: 'builtin', label: '内置离线快照', syncedAt: null };
    }
    let w;
    try { w = MS.World.createWorld(cfg); } catch (e) { UI.toast('创建世界失败：' + (e.message || e), 'err'); return; }
    // 重置表单
    UI.state.worldForm = { name: '', capital: '100000', seed: '', agents: '120', market: f.market, mode: 'standard', scope: 'ALL', sectors: [], symbols: '', snapshot: null, snapshotMeta: null, syncState: null, syncMsg: '', importText: '' };
    UI.state.predCache = null; UI.state.arena.symbol = null; UI.state.arena.result = null; UI.state.arena.arenaRes = null; UI.state.arena.mcRes = null;
    appObj.adoptWorld(w);
    const saved = await MS.Store.save(w);
    appObj.lastSaveAt = Date.now(); appObj.storageBackend = MS.Store.backendName();
    await appObj.refreshWorldList();
    UI.toast('世界已创建：' + w.name + '（种子 ' + w.seed + '，' + w.stocks.length + ' 只股票）', 'ok', 4200);
    if (appObj.gate && appObj.exitGate) appObj.exitGate(); else appObj.setTab('home');
  };
  A['world-save'] = async function () { await MS.app.saveNow(true); };
  A['world-load'] = async function (ds) {
    const appObj = MS.app;
    await appObj.drain();
    const r = await MS.Store.load(ds.id);
    if (!r.ok) { UI.toast('加载失败：' + r.error, 'err'); return; }
    UI.state.predCache = null; UI.state.tradeResult = null; UI.state.detailSymbol = null; UI.state.arena.result = null; UI.state.arena.arenaRes = null; UI.state.arena.mcRes = null; UI.state.arena.symbol = null;
    appObj.adoptWorld(r.world);
    await appObj.refreshWorldList();
    UI.toast('已进入世界：' + r.world.name, 'ok');
    if (appObj.gate && appObj.exitGate) appObj.exitGate(); else appObj.setTab('home');
  };
  A['world-branch'] = async function (ds) {
    const appObj = MS.app;
    await appObj.drain();
    let src = world();
    let loadName = '';
    if (ds.id && (!src || ds.id !== src.id)) {
      const r = await MS.Store.load(ds.id);
      if (!r.ok) { UI.toast('分支失败：' + r.error, 'err'); return; }
      src = r.world; loadName = src.name;
    }
    if (!src) { UI.toast('没有可分支的世界', 'err'); return; }
    const copy = MS.World.branchWorld(src, src.name + ' · 分支');
    copy.updatedAt = Date.now();
    await MS.Store.save(copy);
    if (ds.id && (!world() || ds.id !== world().id)) {
      UI.toast('已创建分支：' + copy.name + '（未切换当前世界）', 'ok');
      await appObj.refreshWorldList();
      UI.refresh(true);
    } else {
      appObj.adoptWorld(copy);
      await appObj.refreshWorldList();
      UI.toast('已复制并分支到新世界：' + copy.name + '（新种子 ' + copy.seed + '）', 'ok');
      if (appObj.gate && appObj.exitGate) appObj.exitGate(); else appObj.setTab('home');
    }
  };
  A['world-export'] = async function (ds) {
    let w = world();
    if (ds.id && (!w || ds.id !== w.id)) {
      const r = await MS.Store.load(ds.id);
      if (!r.ok) { UI.toast('导出失败：' + r.error, 'err'); return; }
      w = r.world;
    }
    if (!w) return;
    try { UI.state.exportText = MS.World.exportWorld(w); UI.toast('已生成 base64 文本存档', 'ok'); UI.refresh(true); }
    catch (e) { UI.toast('导出失败：' + (e.message || e), 'err'); }
  };
  A['export-close'] = function () { UI.state.exportText = ''; UI.refresh(true); };
  A['export-copy'] = async function () {
    const box = document.getElementById('export-box');
    const text = UI.state.exportText || '';
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); UI.toast('已复制到剪贴板', 'ok'); return; }
    } catch (e) {}
    if (box) { box.select(); try { document.execCommand('copy'); UI.toast('已复制到剪贴板', 'ok'); return; } catch (e) {} }
    UI.toast('复制失败，请手动全选复制', 'err');
  };
  A['world-rename'] = async function () {
    const w = world(); if (!w) return;
    const val = await UI.modal({ title: '重命名世界', text: '', input: { value: w.name, placeholder: '新的世界名称' }, buttons: [{ text: '取消', value: false }, { text: '保存', value: true, cls: 'primary' }] });
    if (!val || typeof val !== 'string') return;
    const nm = val.trim(); if (!nm) { UI.toast('名称不能为空', 'err'); return; }
    w.name = nm.slice(0, 40); await MS.app.saveNow(false); await MS.app.refreshWorldList(); UI.toast('已重命名', 'ok'); UI.refresh(true);
  };
  A['world-delete'] = async function (ds) {
    const appObj = MS.app;
    const id = ds.id; if (!id) return;
    const target = (UI.state.worldList || []).find(function (s) { return s.id === id; });
    await appObj.drain();
    const ok = await UI.modal({ title: '删除世界', text: '确定删除「' + (target ? target.name : id) + '」吗？此操作不可恢复（建议先导出备份）。', buttons: [{ text: '取消', value: false }, { text: '确认删除', value: true, cls: 'danger' }] });
    if (!ok) return;
    const r = await MS.Store.remove(id);
    if (!r.ok) { UI.toast('删除失败：' + r.error, 'err'); return; }
    let cur = world();
    if (cur && cur.id === id) {
      const list = await MS.Store.list();
      if (list.length) {
        const loaded = await MS.Store.load(list[0].id);
        if (loaded.ok) { cur = loaded.world; appObj.adoptWorld(cur); }
      } else {
        if (appObj.enterGate) appObj.enterGate(); else appObj.world = null;
      }
    }
    await appObj.refreshWorldList();
    UI.toast('已删除世界', 'ok');
    if (appObj.gate) UI.renderView(true); else UI.refresh(true);
  };
  A['world-import-save'] = async function () {
    const appObj = MS.app;
    const text = (UI.state.importSaveText || '').trim();
    if (!text) { UI.toast('请先粘贴存档文本或选择存档文件', 'err'); return; }
    await appObj.drain();
    const r = MS.World.importWorld(text);
    if (!r.ok) { UI.toast(r.error || '导入失败', 'err'); return; }
    const w = r.world;
    const list = await MS.Store.list();
    if (list.some(function (s) { return s.id === w.id; })) { w.id = U.uid('w'); w.name = (w.name || '导入世界') + '（导入）'; }
    w.updatedAt = Date.now();
    UI.state.predCache = null; UI.state.tradeResult = null; UI.state.detailSymbol = null; UI.state.arena.result = null; UI.state.arena.arenaRes = null; UI.state.arena.mcRes = null; UI.state.arena.symbol = null;
    appObj.adoptWorld(w);
    await MS.Store.save(w);
    UI.state.importSaveText = '';
    await appObj.refreshWorldList();
    UI.toast('存档导入成功：' + w.name, 'ok');
    if (appObj.gate && appObj.exitGate) appObj.exitGate(); else appObj.setTab('home');
  };
  A['reset-all'] = async function () {
    const ok = await UI.modal({ title: '清空全部存档', text: '将删除本机所有世界存档（包括当前世界），且不可恢复。确定继续吗？', buttons: [{ text: '取消', value: false }, { text: '全部清空', value: true, cls: 'danger' }] });
    if (!ok) return;
    await MS.app.drain();
    await MS.Store.clearAll();
    UI.state.worldList = [];
    UI.state.exportText = ''; UI.state.importSaveText = '';
    if (MS.app.enterGate) MS.app.enterGate(); else MS.app.world = null;
    await MS.app.refreshWorldList();
    UI.toast('已清空全部存档，请重新创建或导入世界', 'ok');
    UI.renderView(true);
  };

  /* 表单输入 */
  I['wf-name'] = function (el) { wf().name = el.value; };
  I['wf-capital'] = function (el) { wf().capital = el.value; };
  I['wf-seed'] = function (el) { wf().seed = el.value; };
  I['wf-agents'] = function (el) { wf().agents = el.value; };
  I['wf-symbols'] = function (el) { wf().symbols = el.value; };
  I['wf-import-text'] = function (el) { wf().importText = el.value; };
  I['import-save-text'] = function (el) { UI.state.importSaveText = el.value; };
  I['mkt-search'] = function (el) { UI.state.listFilter.q = el.value; UI.refresh(true); };
  I['trade-qty'] = function (el) { UI.state.qty = el.value; UI.refresh(true); };
  I['trade-amount'] = function (el) { UI.state.amount = el.value; UI.refresh(true); };
  I['trade-limit'] = function (el) { UI.state.limit = el.value; UI.refresh(true); };

  /* ================= 动作：任务 / 设置 ================= */
  A['claim-task'] = async function (ds) {
    await MS.app.drain();
    const w = world(); if (!w) return;
    const ok = MS.Game.claimTask(w, ds.list, ds.id);
    if (ok) { UI.toast('奖励已领取', 'ok'); UI.refresh(true); } else UI.toast('任务尚未完成或已领取', 'err');
  };
  A['theme-set'] = function (ds) { UI.applyTheme(ds.theme); };
  A['updown-set'] = function (ds) { UI.applyUpDown(ds.v); };
  A['set-speed'] = function (ds) { MS.app.setSpeed(Number(ds.speed) || 1); UI.refresh(true); };
  A['risk-check'] = async function (ds) {
    await MS.app.drain();
    const w = world(); if (!w) return;
    w.meta.riskStyle = ds.style; w.stats.riskChecks = (w.stats.riskChecks || 0) + 1;
    MS.Game.refreshTasks(w);
    UI.toast('已完成风险偏好检查：' + (ds.style === 'conservative' ? '保守型' : ds.style === 'aggressive' ? '激进型' : '平衡型'), 'ok');
    UI.refresh(true);
  };

  /* ================= 复选框 / 下拉 change ================= */
  const C = (UI.changes = UI.changes || {});
  C['mkt-sector'] = function (el) { UI.state.listFilter.sector = el.value; UI.refresh(true); el.blur(); };
  C['guess-symbol'] = function (el) { UI.state.guessSymbol = el.value; };
  C['tools-symbol'] = function (el) { toolsState().symbol = el.value; UI.refresh(true); el.blur(); };
  C['trade-symbol'] = function (el) { UI.state.tradeSymbol = el.value; UI.state.tradeResult = null; UI.state.qty = ''; UI.state.amount = ''; UI.state.limit = ''; UI.refresh(true); el.blur(); };
  C['arena-symbol'] = function (el) { UI.state.arena.symbol = el.value; UI.state.arena.result = null; UI.state.arena.arenaRes = null; UI.state.arena.mcRes = null; UI.refresh(true); el.blur(); };
  C['ai-enabled'] = function (el) { MS.AI.ensureCfg().enabled = el.checked; saveAIConfig(); UI.toast(el.checked ? 'AI 总开关已开启（仅对勾选功能调用远端/本地）' : 'AI 总开关已关闭（零 Token）', 'ok'); UI.refresh(true); };
  C['ai-local'] = function (el) { MS.AI.ensureCfg().localTemplate = el.checked; saveAIConfig(); UI.refresh(true); };
  C['ai-feature'] = function (el, ds) { MS.AI.ensureCfg().features[ds.feature] = el.checked; saveAIConfig(); UI.refresh(true); };
  C['wf-import-file'] = function (el) {
    const file = el.files && el.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = function () { wf().importText = String(reader.result || ''); UI.toast('已读取文件：' + file.name + '，请点击「解析导入数据」', 'ok'); UI.refresh(true); };
    reader.onerror = function () { UI.toast('文件读取失败', 'err'); };
    reader.readAsText(file);
  };
  C['import-save-file'] = function (el) {
    const file = el.files && el.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = function () { UI.state.importSaveText = String(reader.result || ''); UI.toast('已读取存档文件，请点击「导入存档」', 'ok'); UI.refresh(true); };
    reader.onerror = function () { UI.toast('文件读取失败', 'err'); };
    reader.readAsText(file);
  };
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : globalThis));
if (typeof module !== 'undefined' && module.exports) module.exports = (typeof window !== 'undefined' ? window : globalThis).MS;
