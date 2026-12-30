/* guide.js — 新手引导（可跳过、可重看）与「今日指引」清单（纯逻辑 + DOM 浮层，Node 可测试逻辑部分） */
(function (root) {
  'use strict';
  const MS = root.MS = root.MS || {};
  const U = MS.util;
  const REWARD_XP = 60;

  /* 今日指引清单：每项对应一个新手可完成的小目标 */
  const CHECKLIST = [
    { id: 'market', title: '去行情页看看', hint: '筛一筛股票，点开一只看 K 线和五档盘口', go: 'market',
      done: function (w, f) { return !!(f.market || Object.keys(w.stats.views || {}).length); } },
    { id: 'trade', title: '完成第一笔交易', hint: '买入或卖出任意股票，体验撮合和手续费', go: 'trade',
      done: function (w) { return (w.stats.trades || 0) >= 1; } },
    { id: 'guess', title: '盘感挑战猜一次', hint: '在首页猜某只股票明天涨还是跌，次日开盘结算', go: 'guess',
      done: function (w, f) { const p = w.play || {}; return !!(f.guess || p.guessTotal > 0 || p.guess); } },
    { id: 'ipo', title: '打新申购一次', hint: '首页申购 1 签新股，下一交易日公布中签并上市', go: 'ipo',
      done: function (w, f) { const p = w.play || {}; return !!(f.ipo || p.ipoAppliedTotal > 0); } },
    { id: 'stop', title: '设置止损 / 止盈', hint: '交易页给持仓加一张条件单，触价自动卖出', go: 'stop',
      done: function (w, f) { return !!(f.stop || (w.player.stops && w.player.stops.length)); } },
    { id: 'lab', title: '逛逛 AI 实验室', hint: '零 Token 本地预测、回测和 12 模型竞技场', go: 'lab',
      done: function (w, f) { return !!(f.lab || (w.stats.lab || 0) >= 1); } },
    { id: 'risk', title: '完成风险偏好检查', hint: '打开设置页，点一下保守 / 平衡 / 激进', go: 'risk',
      done: function (w) { return (w.stats.riskChecks || 0) >= 1; } },
  ];

  /* 新手引导步骤：target 为高亮目标选择器（数组按顺序回退，找不到则面板居中） */
  const STEPS = [
    { id: 'welcome', icon: '🧒', tab: 'home', center: true, title: '欢迎来到久留美模拟器！',
      text: '我是久留美，年纪不大，盯盘可是认真的。\n这里是完全离线的虚拟股市：真实的交易规则、五档盘口撮合、手续费、T+1 / 涨跌停，但钱是模拟的，不会动你一分真钱。\n花半分钟带你逛一圈，不想看随时可以「跳过」。' },
    { id: 'topbar', icon: '⏱', tab: 'home', target: ['#speed-group', '.tb-clock'], title: '先看顶栏：时间、速度和暂停',
      text: '中间显示模拟日期和时钟：1 个模拟日 = 240 个周期，1x 下大约 12 分钟；点速度按钮可以 1x ~ 256x 加速，16x 以上自动切到后台 Worker 批量计算。\n⏸ 或空格键随时暂停；💾 立即存档，平时每 10 秒自动保存一次。' },
    { id: 'assets', icon: '💰', tab: 'home', target: ['.tb-assets', '[data-guide="stats"]'], title: '你的资产在这里',
      text: '总资产 = 可用现金 + 冻结资金（挂单 / 打新）+ 持仓市值。\n红涨绿跌还是绿涨红跌，可以在「设置」里按习惯切换。' },
    { id: 'nav', icon: '🧭', tab: 'home', target: ['.sidebar', '#btn-menu'], mobileTarget: '#btn-menu', title: '左侧导航（手机上点左上角 ☰）',
      text: '行情：看全部股票、筛选排序和搜索。\n交易：下单、看持仓和条件单。\n市场：涨跌分布、板块、资金流和新闻。\nAI 实验室 / 算法竞技场：本地预测、回测和模型比拼。\n成长任务：做任务领 XP 和现金奖励。' },
    { id: 'checklist', icon: '✅', tab: 'home', target: ['[data-guide="guide"]'], title: '今日指引：不知道干嘛就看这里',
      text: '首页这张清单会列出新手该做的 7 件小事，每完成一项自动打勾。\n全部完成额外奖励 ' + REWARD_XP + ' XP。点「去完成」会直接带你去对应位置。' },
    { id: 'market', icon: '📈', tab: 'market', target: ['[data-guide="market"]'], title: '行情页：先学会看',
      text: '顶部可以按板块筛选、搜索代码或名称、点表头排序。\n点任意一行进入股票详情：K 线、五档盘口、12 个本地模型的预测对照都在那里。\n表格可以横向滑动，股票名称固定在左边。' },
    { id: 'trade', icon: '💱', tab: 'trade', target: ['[data-guide="trade"]'], title: '交易页：下第一单',
      text: '先选股票，再选买入或卖出，填数量（或金额），点提交。\n标准 / 极简模式随时按市价成交；极致拟真模式有交易时段、集合竞价、涨跌停、T+1、跨日撤单等规则，非交易时段会如实拒绝。\n持仓行上的「止损」「止盈」可以设置条件单，触价自动按市价卖出。' },
    { id: 'play', icon: '🔮', tab: 'home', target: ['[data-guide="play"]'], title: '久留美的小挑战：盘感 + 打新',
      text: '盘感挑战：每个模拟日猜一只股票明天涨还是跌，次日开盘结算，连击越高 XP 越多，三连击有成就。\n打新申购：新股招股时冻结资金申购 1 签（500 股），下一交易日开盘公布中签并上市，可能吃肉也可能破发。\n开户资金不够？先做交易任务或回主页领打新 / 盘感奖励。' },
    { id: 'more', icon: '🧪', tab: 'home', target: ['.sidebar [data-nav="lab"]', '#btn-menu'], mobileTarget: '#btn-menu', title: '还有 AI 实验室、竞技场和成长任务',
      text: 'AI 实验室和算法竞技场全部在浏览器本地计算，默认零 Token；配置远端 AI 为可选项。\n成长任务里可以领等级奖励、成就、收藏和久留美的剧情故事。\n遇到问题随时点顶栏的「?」重新打开这份引导。' },
    { id: 'done', icon: '🚀', tab: 'home', center: true, title: '准备好了，开始交易吧！',
      text: '建议顺序：先去行情页看一只股票 → 去交易页买入 100 股 → 首页猜一次盘感、申购一次新股 → 回首页把「今日指引」逐项打勾。\n记住：这里是模拟盘，亏了是经验，赚了是手感。祝玩得开心！' },
  ];

  /* ================= 逻辑部分（Node 可直接测试） ================= */
  function ensure(world) {
    if (!world.meta) world.meta = {};
    const m = world.meta;
    if (!m.guide || typeof m.guide !== 'object') m.guide = {};
    const g = m.guide;
    if (typeof g.done !== 'boolean') g.done = false;
    if (typeof g.skipped !== 'boolean') g.skipped = false;
    if (typeof g.step !== 'number') g.step = 0;
    if (!g.flags || typeof g.flags !== 'object') g.flags = {};
    if (typeof g.rewarded !== 'boolean') g.rewarded = false;
    if (typeof g.xpGiven !== 'boolean') g.xpGiven = false;
    if (typeof g.opened !== 'boolean') g.opened = false;
    if (world.play === undefined) world.play = {};
    if (!world.player.stops) world.player.stops = [];
    return g;
  }

  function mark(world, key) {
    if (!world || !key) return;
    const g = ensure(world);
    if (g.flags[key] !== true) g.flags[key] = true;
  }

  function checklist(world) {
    const g = ensure(world);
    return CHECKLIST.map(function (it) {
      return { id: it.id, title: it.title, hint: it.hint, go: it.go, done: !!it.done(world, g.flags) };
    });
  }

  function doneCount(world) {
    return checklist(world).filter(function (x) { return x.done; }).length;
  }

  /* 每 450ms 由主循环调用：7 项全部完成时一次性发奖励 */
  function tick(world) {
    if (!world) return;
    const g = ensure(world);
    if (g.rewarded) return;
    const list = checklist(world);
    if (list.length && list.every(function (x) { return x.done; })) {
      g.rewarded = true;
      g.rewardedAt = world.tick;
      if (MS.Game) {
        MS.Game.addXP(world, REWARD_XP);
        MS.Game.notify(world, '今日指引 ' + list.length + ' 项全部完成！奖励 +' + REWARD_XP + ' XP', 'reward');
      }
    }
  }

  /* 完成 / 跳过引导（不依赖 DOM，可测试） */
  function finish(world) {
    if (!world) return;
    closeUI();
    const g = ensure(world);
    const first = !g.done;
    g.done = true; g.skipped = false; g.step = 0; g.finishedAt = world.tick;
    if (first && !g.xpGiven) {
      g.xpGiven = true;
      if (MS.Game) {
        MS.Game.addXP(world, 20);
        MS.Game.notify(world, '新手引导完成：+20 XP。完成首页「今日指引」还有 ' + REWARD_XP + ' XP！', 'reward');
      }
    }
    toast('新手引导完成，去下第一单吧！', 'ok');
    persist();
  }

  function skip(world) {
    if (!world) return;
    closeUI();
    const g = ensure(world);
    g.done = true; g.skipped = true; g.step = 0; g.skippedAt = world.tick;
    toast('已跳过引导；点顶栏「?」或设置里随时可以重看', '');
    persist();
  }

  function toast(msg, cls) {
    if (MS.UI && MS.UI.toast) MS.UI.toast(msg, cls || '');
  }
  function persist() {
    try { if (MS.app && MS.app.saveNow) MS.app.saveNow(false); } catch (e) { /* ignore */ }
  }

  /* ================= DOM 浮层部分 ================= */
  let active = false;
  let idx = 0;
  let ringTimer = null;
  let keyHandler = null;

  function isBrowser() { return typeof document !== 'undefined' && typeof window !== 'undefined'; }

  function stepTarget(step) {
    if (!step || !step.target) return null;
    let list = Array.isArray(step.target) ? step.target.slice() : [step.target];
    if (isBrowser() && window.innerWidth <= 860 && step.mobileTarget) list = [step.mobileTarget].concat(list);
    for (const sel of list) {
      let nodes = [];
      try { nodes = document.querySelectorAll(sel); } catch (e) { nodes = []; }
      for (const n of nodes) {
        const r = n.getBoundingClientRect();
        if (r.width > 2 && r.height > 2 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth) return n;
      }
    }
    return null;
  }

  function updateRing() {
    if (!active || !isBrowser()) return;
    const ring = document.getElementById('guide-ring');
    if (!ring) return;
    const step = STEPS[idx];
    const el = step.center ? null : stepTarget(step);
    if (!el) { ring.style.display = 'none'; return; }
    const r = el.getBoundingClientRect();
    const pad = 6;
    ring.style.display = 'block';
    ring.style.left = Math.max(2, r.left - pad) + 'px';
    ring.style.top = Math.max(2, r.top - pad) + 'px';
    ring.style.width = Math.min(window.innerWidth - 4, r.width + pad * 2) + 'px';
    ring.style.height = Math.min(window.innerHeight - 4, r.height + pad * 2) + 'px';
  }

  function renderPanel() {
    if (!isBrowser()) return;
    let rootEl = document.getElementById('guide-root');
    if (!rootEl) { rootEl = document.createElement('div'); rootEl.id = 'guide-root'; document.body.appendChild(rootEl); }
    const step = STEPS[idx];
    const total = STEPS.length;
    const hasTarget = !step.center && !!stepTarget(step);
    const dots = STEPS.map(function (s, i) { return '<i class="' + (i === idx ? 'on' : i < idx ? 'past' : '') + '"></i>'; }).join('');
    rootEl.innerHTML = '<div id="guide-ring" class="guide-ring" style="display:none"></div>' +
      '<div class="guide-panel' + (hasTarget ? '' : ' center') + '" role="dialog" aria-label="新手引导">' +
        '<div class="guide-top"><span class="guide-ico">' + (step.icon || '🧒') + '</span>' +
          '<span class="guide-step">久留美新手引导 · ' + (idx + 1) + ' / ' + total + '</span>' +
          '<button class="guide-x" data-act="guide-skip" title="跳过引导（Esc）">跳过</button></div>' +
        '<div class="guide-title">' + U.escapeHtml(step.title) + '</div>' +
        '<div class="guide-text">' + U.escapeHtml(step.text).replace(/\n/g, '<br>') + '</div>' +
        '<div class="guide-dots">' + dots + '</div>' +
        '<div class="guide-foot">' +
          (idx > 0 ? '<button class="btn sm" data-act="guide-prev">← 上一步</button>' : '<span></span>') +
          '<div class="row">' +
            (idx < total - 1
              ? '<button class="btn sm" data-act="guide-skip">跳过</button><button class="btn sm primary" data-act="guide-next">下一步 →</button>'
              : '<button class="btn sm" data-act="guide-skip">关闭</button><button class="btn sm primary" data-act="guide-finish">完成引导，开始交易！</button>') +
          '</div>' +
        '</div>' +
      '</div>';
  }

  function showStep() {
    if (!isBrowser()) return;
    const step = STEPS[idx];
    if (step.tab && MS.app && !MS.app.gate && MS.app.tab !== step.tab) MS.app.setTab(step.tab);
    renderPanel();
    updateRing();
    if (!step.center) {
      setTimeout(function () {
        if (!active) return;
        const el = stepTarget(step);
        if (el && el.scrollIntoView) { try { el.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (e) { /* ignore */ } }
        updateRing();
      }, 90);
    }
  }

  function bindKeys() {
    if (!isBrowser() || keyHandler) return;
    keyHandler = function (e) {
      if (!active) return;
      if (e.key === 'Escape') { e.preventDefault(); skip(MS.app && MS.app.world); }
      else if (e.key === 'ArrowRight' && idx < STEPS.length - 1) { e.preventDefault(); idx++; showStep(); }
      else if (e.key === 'ArrowLeft' && idx > 0) { e.preventDefault(); idx--; showStep(); }
    };
    document.addEventListener('keydown', keyHandler);
  }
  function unbindKeys() {
    if (!isBrowser() || !keyHandler) return;
    document.removeEventListener('keydown', keyHandler);
    keyHandler = null;
  }

  function closeUI() {
    active = false;
    if (ringTimer) { clearInterval(ringTimer); ringTimer = null; }
    unbindKeys();
    if (!isBrowser()) return;
    const r = document.getElementById('guide-root');
    if (r) r.innerHTML = '';
  }

  function start(world, from) {
    if (!isBrowser()) return false;
    if (!MS.app || MS.app.gate) return false;
    world = world || MS.app.world;
    if (!world) return false;
    ensure(world);
    active = true;
    idx = Math.max(0, Math.min(STEPS.length - 1, Number(from) || 0));
    world.meta.guide.opened = true;
    world.meta.guide.step = idx;
    showStep();
    if (ringTimer) clearInterval(ringTimer);
    ringTimer = setInterval(updateRing, 200);
    bindKeys();
    return true;
  }

  /* 进入新世界时自动尝试打开引导；若正有剧情弹窗则等它关掉 */
  function maybeStart(world) {
    if (!isBrowser() || !world) return;
    const g = ensure(world);
    if (g.done || g.skipped) return;
    let tries = 0;
    const tryStart = function () {
      if (!MS.app || MS.app.gate) return;
      const cur = MS.app.world;
      if (!cur || cur.id !== world.id) return;
      const mr = document.getElementById('modal-root');
      if (mr && mr.children.length > 0 && tries++ < 80) { setTimeout(tryStart, 250); return; }
      if (active) return;
      start(cur, 0);
    };
    setTimeout(tryStart, 650);
  }

  /* 在 [data-guide-go] 清单项里点击「去完成」：先关掉当前引导（不标记完成），再跳到对应位置 */
  function go(world, key) {
    if (!world) return;
    closeUI();
    const app = MS.app;
    if (!app) return;
    const scrollTo = function (sel, msg) {
      setTimeout(function () {
        const el = document.querySelector(sel);
        if (el) {
          try { el.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (e) { /* ignore */ }
          el.classList.add('guide-flash');
          setTimeout(function () { el.classList.remove('guide-flash'); }, 1500);
        }
        if (msg) toast(msg, '', 4500);
      }, 90);
    };
    if (key === 'market') { app.setTab('market'); return; }
    if (key === 'trade') { app.setTab('trade'); return; }
    if (key === 'lab') { app.setTab('lab'); return; }
    if (key === 'risk') {
      app.setTab('settings');
      scrollTo('[data-guide="risk"]', '在「风险偏好检查」里点任意一种偏好就完成了');
      return;
    }
    if (key === 'guess') {
      app.setTab('home');
      scrollTo('[data-guide="guess"]', '在「盘感挑战」卡片里选一只股票，点「猜明天涨 ↑」或「猜明天跌 ↓」');
      return;
    }
    if (key === 'ipo') {
      app.setTab('home');
      scrollTo('[data-guide="ipo"]', '在「打新申购」卡片里点「申购 1 签」（可用资金要够冻结）');
      return;
    }
    if (key === 'stop') {
      const held = Object.keys(world.player.positions || {}).filter(function (k) { return world.player.positions[k].qty > 0; });
      if (held.length && MS.UI && MS.UI.state) MS.UI.state.tradeSymbol = held[0];
      app.setTab('trade');
      scrollTo('[data-guide="positions"]', held.length ? '在下方「我的持仓」行点「止损」或「止盈」设置触发价' : '先买 100 股，再去「我的持仓」行点「止损 / 止盈」');
      return;
    }
    app.setTab('home');
  }

  /* ================= 动作注册 ================= */
  if (MS.UI === undefined) MS.UI = {};
  MS.UI.actions = MS.UI.actions || {};
  const A = MS.UI.actions;
  A['guide-start'] = function () {
    const app = MS.app;
    if (!app || app.gate || !app.world) return;
    ensure(app.world);
    start(app.world, 0);
  };
  A['guide-next'] = function () {
    if (!active) return;
    if (idx < STEPS.length - 1) { idx++; if (MS.app && MS.app.world) ensure(MS.app.world).step = idx; showStep(); }
    else finish(MS.app && MS.app.world);
  };
  A['guide-prev'] = function () {
    if (!active || idx <= 0) return;
    idx--; if (MS.app && MS.app.world) ensure(MS.app.world).step = idx; showStep();
  };
  A['guide-skip'] = function () { skip(MS.app && MS.app.world); };
  A['guide-finish'] = function () { finish(MS.app && MS.app.world); };
  A['guide-go'] = function (ds) { go(MS.app && MS.app.world, ds.go); };

  MS.Guide = {
    REWARD_XP: REWARD_XP, STEPS: STEPS, CHECKLIST: CHECKLIST,
    ensure: ensure, mark: mark, checklist: checklist, doneCount: doneCount, tick: tick,
    finish: finish, skip: skip, start: start, maybeStart: maybeStart, go: go, close: closeUI,
    isActive: function () { return active; },
    currentStep: function () { return active ? idx : -1; },
  };
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : globalThis));
if (typeof module !== 'undefined' && module.exports) module.exports = (typeof window !== 'undefined' ? window : globalThis).MS;
