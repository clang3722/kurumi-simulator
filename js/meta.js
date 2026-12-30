/* meta.js — 游戏化层：任务、成就、收藏、剧情、等级 XP（源自久留美原版的成长系统） */
(function (root) {
  'use strict';
  const MS = root.MS = root.MS || {};
  const U = MS.util;

  function notify(world, msg, cls, extra) {
    if (!world.meta.notices) world.meta.notices = [];
    world.meta.notices.push(Object.assign({ msg: msg, cls: cls || '' }, extra || {}));
    if (world.meta.notices.length > 20) world.meta.notices.shift();
  }

  function levelOf(xp) { return Math.floor(Math.sqrt(Math.max(0, xp) / 80)) + 1; }
  function xpOfLevel(lv) { return (lv - 1) * (lv - 1) * 80; }
  function levelTitle(lv) { return lv >= 8 ? '市场宗师' : lv >= 5 ? '资深投资人' : lv >= 3 ? '进阶学徒' : '新人投资者'; }

  function addXP(world, n) {
    const m = world.meta;
    const before = levelOf(m.xp);
    m.xp += n;
    const after = levelOf(m.xp);
    if (after > before) {
      notify(world, '等级提升！达到 Lv.' + after + '（' + levelTitle(after) + '）', 'reward');
      if (after === 3) unlockCollection(world, 'lv3');
      if (after === 5) unlockCollection(world, 'lv5');
      if (after === 8) unlockCollection(world, 'lv8');
      checkAchs(world);
    }
  }
  function grantReward(world, rw) {
    if (!rw) return;
    if (rw.xp) addXP(world, rw.xp);
    if (rw.cash) {
      world.player.cash += rw.cash;
      notify(world, '获得奖励资金 ' + MS.util.fmtMoney(rw.cash, world.currency), 'reward');
    }
  }

  const mk = function () { return { id: '', name: '', desc: '', type: '', target: 1, reward: {}, progress: 0, claimed: false }; };
  function genMainTasks(world) {
    const cap = world.player.initialCapital;
    const scale = U.clamp(cap / 2000, 0.2, 50);
    const rp = Math.max(15, Math.round(cap * 0.012));
    const at = Math.round(cap * 1.06);
    const mt = Math.max(40, Math.round(60 * Math.sqrt(scale)));
    const tc = U.clamp(Math.round(4 + scale * 1.5), 4, 14);
    const vw = Math.min(6, 3 + Math.floor(scale));
    const mkT = function (id, name, desc, type, target, reward) {
      return Object.assign(mk(), { id: id, name: name, desc: desc, type: type, target: target, reward: reward });
    };
    return [
      mkT('m1', '初次入市', '完成第一笔股票交易', 'trades', 1, { xp: 30, cash: Math.max(5, Math.round(10 * scale)) }),
      mkT('m2', '认识市场', '查看 ' + vw + ' 只不同股票的详情页', 'views', vw, { xp: 25 }),
      mkT('m3', '第一次盈利', '累计已实现收益达到 ' + U.fmtNum(rp, 0) + ' ' + world.currency, 'realized', rp, { xp: 60, cash: Math.round(rp * 0.4) }),
      mkT('m4', '稳定投资', '连续持有资产 ' + U.fmtNum(mt, 0) + ' 个模拟周期', 'hold', mt, { xp: 45 }),
      mkT('m5', '资产成长', '总资产达到 ' + U.fmtNum(at, 0) + ' ' + world.currency, 'assets', at, { xp: 80, cash: Math.round(cap * 0.01) }),
      mkT('m6', '风险意识', '在设置中完成一次风险偏好检查', 'risk', 1, { xp: 35 }),
      mkT('m7', '投资记录', '完成 ' + tc + ' 笔有效交易', 'trades', tc, { xp: 70, cash: Math.max(10, Math.round(20 * scale)) }),
    ];
  }
  function genDailyTasks(day, seed) {
    const pool = [
      Object.assign(mk(), { id: 'd_t', name: '今日交易', desc: '今天完成 2 笔交易', type: 'dayTrades', target: 2, reward: { xp: 15, cash: 5 } }),
      Object.assign(mk(), { id: 'd_p', name: '小幅盈利', desc: '今日已实现收益为正', type: 'dayProfitPos', target: 1, reward: { xp: 20, cash: 6 } }),
      Object.assign(mk(), { id: 'd_v', name: '保持关注', desc: '今天查看 3 次股票详情', type: 'dayViews', target: 3, reward: { xp: 10, cash: 3 } }),
      Object.assign(mk(), { id: 'd_e', name: '风声入耳', desc: '今天经历 1 次市场事件', type: 'events', target: 1, reward: { xp: 12, cash: 4 } }),
    ];
    const out = [];
    for (let i = 0; i < pool.length; i++) {
      const idx = Math.floor(U.h32(seed, day * 13 + i, 42) * pool.length) % pool.length;
      const t = Object.assign({}, pool[idx], { id: pool[idx].id + '_' + day, progress: 0, claimed: false });
      if (!out.find(function (o) { return o.name === t.name; })) out.push(t);
      if (out.length >= 2) break;
    }
    return out;
  }
  function genWeeklyTasks(week, seed, capital) {
    const scale = U.clamp(capital / 2000, 0.2, 50);
    return [
      Object.assign(mk(), { id: 'w1_' + week, name: '周常：稳健操作', desc: '本周（5 天内）完成 8 笔交易', type: 'weekTrades', target: 8, reward: { xp: 50, cash: Math.max(10, Math.round(15 * scale)) } }),
      Object.assign(mk(), { id: 'w2_' + week, name: '周常：观察者', desc: '本周经历 3 次市场事件', type: 'weekEvents', target: 3, reward: { xp: 40, cash: 8 } }),
    ];
  }

  function taskProgress(world, t) {
    const s = world.stats;
    switch (t.type) {
      case 'trades': return s.trades;
      case 'views': return Object.keys(s.views).length;
      case 'realized': return Math.max(0, s.realized);
      case 'hold': return s.maxHold;
      case 'assets': return s.assetsPeak;
      case 'risk': return s.riskChecks;
      case 'dayTrades': return s.dayTrades;
      case 'dayProfitPos': return s.profitToday > 0 ? 1 : 0;
      case 'dayViews': return s.dayViews || 0;
      case 'weekTrades': return s.weekTrades || 0;
      case 'weekEvents': return s.weekEvents || 0;
      case 'events': return s.events;
      case 'collect': return Object.keys(world.meta.collection).length;
      case 'lab': return s.lab || 0;
      default: return t.progress;
    }
  }

  function refreshTasks(world) {
    const m = world.meta;
    const day = Math.floor(world.tick / MS.TICKS_PER_DAY) + 1;
    if (!m.tasks.main.length) m.tasks.main = genMainTasks(world);
    if (!m.tasks.daily.length || m.tasks.dailyDay !== day) {
      m.tasks.daily = genDailyTasks(day, world.seed);
      m.tasks.dailyDay = day;
      m.tasks.dailyTradesStart = world.stats.trades;
    }
    const wk = Math.ceil(day / 5);
    if (!m.tasks.weekly.length || m.tasks.weeklyDay !== wk) {
      m.tasks.weekly = genWeeklyTasks(wk, world.seed, world.player.initialCapital);
      m.tasks.weeklyDay = wk;
      world.stats.weekEvents = 0;
    }
    const all = [].concat(m.tasks.main, m.tasks.daily, m.tasks.weekly, m.tasks.hidden);
    for (const t of all) {
      let p;
      if (t.type === 'dayTrades') p = world.stats.trades - (m.tasks.dailyTradesStart || 0);
      else p = taskProgress(world, t);
      p = Math.min(p, t.target);
      if (p !== t.progress) t.progress = p;
      if (t.progress >= t.target && !t.notified && !t.claimed) {
        t.notified = true;
        notify(world, '任务完成：' + t.name + '（可领取奖励）', 'reward');
      }
    }
  }

  function claimTask(world, list, id) {
    const arr = world.meta.tasks[list] || [];
    const t = arr.find(function (x) { return x.id === id; });
    if (!t || t.claimed || t.progress < t.target) return false;
    t.claimed = true;
    world.meta.tasks.history.push({ name: t.name, tick: world.tick, reward: t.reward });
    if (world.meta.tasks.history.length > 60) world.meta.tasks.history.shift();
    grantReward(world, t.reward);
    notify(world, '已领取奖励：' + t.name, 'reward');
    maybeUnlockHidden(world);
    refreshTasks(world);
    return true;
  }

  function maybeUnlockHidden(world) {
    const m = world.meta;
    const done = m.tasks.main.filter(function (t) { return t.claimed; }).length;
    const has = function (id) { return m.tasks.hidden.some(function (t) { return t.id === id; }); };
    const add = function (t) { m.tasks.hidden.push(Object.assign(mk(), t)); notify(world, '发现隐藏任务：' + t.name, 'reward'); };
    const cap = world.player.initialCapital;
    if (done >= 3 && !has('h1')) add({ id: 'h1', name: '隐藏：收藏家', desc: '解锁任意 2 件收藏品', type: 'collect', target: 2, reward: { xp: 60, cash: Math.round(cap * 0.01) } });
    if (done >= 7 && !has('h2')) add({ id: 'h2', name: '隐藏：身经百战', desc: '累计完成 20 笔交易', type: 'trades', target: 20, reward: { xp: 80, cash: Math.round(cap * 0.02) } });
    if (done >= 7 && !has('h3')) add({ id: 'h3', name: '隐藏：研究员', desc: '在算法竞技场完成 1 次回测', type: 'lab', target: 1, reward: { xp: 70, cash: Math.round(cap * 0.01) } });
  }

  const ACHS = [
    { id: 'first_trade', name: '初出茅庐', desc: '完成第一笔交易', cond: function (w) { return w.stats.trades >= 1; }, xp: 20 },
    { id: 'trades10', name: '勤于复盘', desc: '累计完成 10 笔交易', cond: function (w) { return w.stats.trades >= 10; }, xp: 40 },
    { id: 'profit100', name: '小有斩获', desc: '累计已实现收益为正', cond: function (w) { return w.stats.realized > 0; }, xp: 60 },
    { id: 'profit500', name: '市场老手', desc: '累计已实现收益 ≥ 初始资金的 1%', cond: function (w) { return w.stats.realized >= w.player.initialCapital * 0.01; }, xp: 120 },
    { id: 'peak2x', name: '资产翻倍', desc: '总资产达到初始资金 2 倍', cond: function (w) { return w.stats.assetsPeak >= w.player.initialCapital * 2; }, xp: 150 },
    { id: 'day5', name: '五日同行', desc: '世界运行至第 5 个交易日', cond: function (w) { return w.tick >= 5 * MS.TICKS_PER_DAY; }, xp: 50 },
    { id: 'event5', name: '风云观察', desc: '经历 5 次市场事件', cond: function (w) { return w.stats.events >= 5; }, xp: 40 },
    { id: 'lv5', name: '成长之证', desc: '达到等级 5', cond: function (w) { return levelOf(w.meta.xp) >= 5; }, xp: 80 },
    { id: 'collector', name: '收藏之心', desc: '解锁 5 件收藏品', cond: function (w) { return Object.keys(w.meta.collection).length >= 5; }, xp: 70 },
    { id: 'lab1', name: '策略研究者', desc: '完成一次算法回测', cond: function (w) { return (w.stats.lab || 0) >= 1; }, xp: 50 },
    { id: 'hold200', name: '与时间同行', desc: '单次连续持有 200 个周期', cond: function (w) { return w.stats.maxHold >= 200; }, xp: 90 },
    { id: 'guess3', name: '盘感新星', desc: '盘感挑战连续猜中 3 次', cond: function (w) { return !!(w.play && w.play.guessBest >= 3); }, xp: 60 },
    { id: 'ipo_hit', name: '打新锦鲤', desc: '打新申购中签 1 次', cond: function (w) { return !!(w.play && w.play.ipoHit >= 1); }, xp: 60 },
  ];
  function checkAchs(world) {
    for (const a of ACHS) {
      if (!world.meta.ach[a.id] && a.cond(world)) {
        world.meta.ach[a.id] = world.tick + 1;
        addXP(world, a.xp);
        notify(world, '成就解锁：' + a.name, 'reward');
        unlockCollection(world, 'badge_' + a.id);
      }
    }
  }

  const COLLECTS = [
    { id: 'lv3', ico: '🎀', name: '三级缎带', desc: '达到等级 3 获得。' },
    { id: 'lv5', ico: '🌸', name: '五级花印', desc: '达到等级 5 获得。' },
    { id: 'lv8', ico: '👑', name: '八级冠饰', desc: '达到等级 8 获得。' },
    { id: 'badge_first_trade', ico: '🌱', name: '初次入市徽章', desc: '完成第一笔交易的纪念徽章。' },
    { id: 'badge_profit100', ico: '📈', name: '小有斩获徽章', desc: '首次实现累计盈利。' },
    { id: 'badge_peak2x', ico: '💎', name: '资产翻倍徽章', desc: '总资产达到初始资金 2 倍。' },
    { id: 'ev_bull', ico: '🍃', name: '暖风纪念卡', desc: '经历利好市场事件有概率获得。' },
    { id: 'ev_bear', ico: '🍂', name: '冷雨纪念卡', desc: '经历利空市场事件有概率获得。' },
    { id: 'lab_use', ico: '🔭', name: '研究员笔记', desc: '在算法竞技场完成回测获得。' },
    { id: 'peak3x', ico: '🌟', name: '三倍星光', desc: '总资产达到初始资金 3 倍。' },
    { id: 'badge_guess3', ico: '🔮', name: '盘感水晶球', desc: '盘感挑战连续猜中 3 次获得。' },
    { id: 'badge_ipo_hit', ico: '🎁', name: '打新锦鲤签', desc: '打新申购中签 1 次获得。' },
  ];
  function unlockCollection(world, id) {
    if (!world || world.meta.collection[id]) return;
    const c = COLLECTS.find(function (x) { return x.id === id; });
    if (!c) return;
    world.meta.collection[id] = world.tick + 1;
    notify(world, '收藏解锁：' + c.name, 'reward');
  }

  const STORY = [
    { id: 's1', at: function () { return true; }, title: '初入市场', txt: '久留美攥着存折站在交易所门口。数字在屏幕上流动，像糖果店门口的风铃。她深吸一口气：「那么，从这里开始吧。」' },
    { id: 's2', at: function (w) { return w.stats.trades >= 1; }, title: '第一次交易', txt: '指尖按下确认的那一刻，心跳快了半拍。买入的不只是几手股票，还有一个关于未来的小小约定。' },
    { id: 's3', at: function (w) { return w.stats.realized > 0; }, title: '第一次盈利', txt: '账户里的数字轻轻向上跳了一下。久留美把这一刻记在日记本的第一页：「原来耐心是有味道的，甜甜的。」' },
    { id: 's4', at: function (w) { return w.stats.events >= 1; }, title: '市场波动', txt: '新闻栏忽然刷过一条消息，行情像被风吹过的湖面。她学会了盯紧屏幕，也学会了深呼吸。' },
    { id: 's5', at: function (w) { return levelOf(w.meta.xp) >= 3; }, title: '新的领域', txt: '熟悉了基础操作之后，久留美开始留意不同行业的曲线。世界比想象中更大，也更有趣。' },
    { id: 's6', at: function (w) { return w.stats.assetsPeak >= w.player.initialCapital * 1.5; }, title: '长期的目标', txt: '资产悄悄越过了出发时的一半路程。她在书桌贴上便利贴：「不着急，慢慢来。」' },
    { id: 's7', at: function (w) { return w.stats.events >= 5; }, title: '风云之中', txt: '第五次市场事件来临时，久留美没有慌张。她翻着自己的交易笔记，把每一次波动都变成了下一页的经验。' },
    { id: 's8', at: function (w) { return (w.stats.lab || 0) >= 1; }, title: '研究者的午后', txt: '实验室的曲线图铺了一整张桌子。「原来策略是可以被检验的，」她眨眨眼，「连犯错都变得有价值了。」' },
    { id: 's9', at: function (w) { return Object.keys(w.meta.ach).length >= 6; }, title: '徽章与回响', txt: '六枚徽章在收藏册里轻轻反光。久留美合上册子，望向窗外的市场：「下一个故事，由我自己来写。」' },
  ];
  function checkStory(world) {
    for (const s of STORY) {
      if (!world.meta.story.seen[s.id] && s.at(world)) {
        world.meta.story.seen[s.id] = world.tick + 1;
        addXP(world, 25);
        notify(world, '剧情 · ' + s.title, 'story', { modalTitle: '剧情 · ' + s.title, modalText: s.txt });
      }
    }
  }

  function initWorld(world) {
    if (!world.meta) return;
    world.meta.notices = world.meta.notices || [];
    if (!world.meta.tasks.main.length) world.meta.tasks.main = genMainTasks(world);
    refreshTasks(world);
    checkStory(world);
  }

  function onTick(world) {
    const s = world.stats, m = world.meta;
    let holding = false;
    for (const c in world.player.positions) { if (world.player.positions[c].qty > 0) { holding = true; break; } }
    if (holding) {
      if (!m.holdStart) m.holdStart = world.tick;
      s.maxHold = Math.max(s.maxHold, world.tick - m.holdStart);
    } else m.holdStart = world.tick;
    const total = MS.World.totalValue(world);
    if (total > s.assetsPeak) { s.assetsPeak = total; if (total >= world.player.initialCapital * 3) unlockCollection(world, 'peak3x'); }
  }
  function onTrade(world) {
    refreshTasks(world); checkAchs(world); checkStory(world);
  }
  function onTickLite(world) {
    // 每 10 tick 做一次完整检查
    if (world.tick % 10 === 0) { refreshTasks(world); checkAchs(world); checkStory(world); }
  }
  function onDay(world, day) {
    world.stats.dayTrades = 0; world.stats.profitToday = 0; world.stats.dayViews = 0;
    if (day % 5 === 0) world.stats.weekTrades = 0;
    refreshTasks(world); checkAchs(world); checkStory(world);
  }
  function onEvent(world, ev) {
    if (ev.type === 'halt') return;
    if (ev.impact > 0 && U.h32(world.seed, ev.tick, 88) < 0.35) unlockCollection(world, 'ev_bull');
    if (ev.impact < 0 && U.h32(world.seed, ev.tick, 89) < 0.35) unlockCollection(world, 'ev_bear');
    refreshTasks(world); checkAchs(world);
  }

  MS.Game = { notify, levelOf, xpOfLevel, levelTitle, addXP, grantReward, genMainTasks, genDailyTasks, genWeeklyTasks,
    taskProgress, refreshTasks, claimTask, checkAchs, ACHS, COLLECTS, unlockCollection, STORY, checkStory,
    initWorld, onTick, onTickLite, onTrade, onDay, onEvent };
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : globalThis));
if (typeof module !== 'undefined' && module.exports) module.exports = (typeof window !== 'undefined' ? window : globalThis).MS;
