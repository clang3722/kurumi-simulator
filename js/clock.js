/* clock.js — 模拟时钟 / 交易日历 / 三时钟分离（模拟时钟、撮合时钟、渲染时钟由 app 调度） */
(function (root) {
  'use strict';
  const MS = root.MS = root.MS || {};

  const TICK_MS = 3000;      // 1x 下每 3 秒推进 1 个基础周期
  const TICKS_PER_DAY = 240; // 1 模拟日 = 240 tick = 24h（每 tick 6 分钟）
  const SPEEDS = [1, 2, 4, 8, 16, 32, 64, 128, 256];

  /* 模拟时钟：只负责把真实时间折算成应推进的 tick 数，支持批量补算 */
  class SimClock {
    constructor(opts) {
      opts = opts || {};
      this.tickMs = opts.tickMs || TICK_MS;
      this.speed = opts.speed || 1;
      this.paused = !!opts.paused;
      this.accum = 0;
      this.maxBatch = opts.maxBatch || 512;
    }
    advance(dtRealMs) {
      if (this.paused || dtRealMs <= 0) return 0;
      this.accum += Math.min(dtRealMs, 2000) * this.speed;
      let n = 0;
      while (this.accum >= this.tickMs && n < this.maxBatch) {
        this.accum -= this.tickMs;
        n++;
      }
      if (this.accum >= this.tickMs) this.accum = 0; // 超上限丢弃积压，避免雪崩
      return n;
    }
    setSpeed(s) { this.speed = SPEEDS.indexOf(s) >= 0 ? s : Math.max(1, Number(s) || 1); this.accum = 0; }
    pause() { this.paused = true; }
    resume() { this.paused = false; this.accum = 0; }
  }

  /* 某个市场在某一 tick 是否处于交易时段。非拟真模式为连续交易（简化）。 */
  function isTradingTick(tick, world) {
    if (!world) return true;
    if (world.mode !== 'realistic') return true;
    const m = world.market === 'MULTI' ? MS.MARKETS.CN : MS.MARKETS[world.market];
    if (!m) return true;
    const minOfDay = (tick % TICKS_PER_DAY) * 6; // 0..1434，每 tick 6 分钟
    for (let i = 0; i < m.sessions.length; i++) {
      const s = m.sessions[i];
      if (minOfDay >= s[0] && minOfDay < s[1]) return true;
    }
    return false;
  }

  /* 时钟展示：tick → { day, hhmm, minutes, trading } */
  function clockOf(tick, world) {
    tick = Math.max(0, Math.floor(tick || 0));
    const day = Math.floor(tick / TICKS_PER_DAY) + 1;
    const tInDay = tick % TICKS_PER_DAY;
    const minutes = tInDay * 6;
    const h = Math.floor(minutes / 60), m = minutes % 60;
    return {
      day: day,
      tInDay: tInDay,
      minutes: minutes,
      hhmm: String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0'),
      trading: isTradingTick(tick, world),
    };
  }
  function fmtClock(tick, world) {
    const c = clockOf(tick, world);
    return 'D' + c.day + ' ' + c.hhmm;
  }
  /* 模拟日期：D1 对应 2026-01-05（周一）起按自然日推进，仅用于展示 */
  const BASE_DATE = new Date(2026, 0, 5);
  function fmtDate(tick) {
    const d = new Date(BASE_DATE.getTime() + Math.floor((tick || 0) / TICKS_PER_DAY) * 86400000);
    const wd = ['日', '一', '二', '三', '四', '五', '六'][d.getDay()];
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 周' + wd;
  }
  function isNewDay(tick) { return tick > 0 && tick % TICKS_PER_DAY === 0; }
  function isFirstTradingTick(tick, world) {
    if (!world) return false;
    if (world.mode !== 'realistic') return false;
    return isTradingTick(tick, world) && !isTradingTick(tick - 1, world);
  }
  function isLastTradingTick(tick, world) {
    if (!world) return false;
    if (world.mode !== 'realistic') return false;
    return isTradingTick(tick, world) && !isTradingTick(tick + 1, world);
  }

  MS.SimClock = SimClock;
  MS.TICK_MS = TICK_MS;
  MS.TICKS_PER_DAY = TICKS_PER_DAY;
  MS.SPEEDS = SPEEDS;
  MS.Clock = { TICK_MS, TICKS_PER_DAY, SPEEDS, isTradingTick, clockOf, fmtClock, fmtDate, isNewDay, isFirstTradingTick, isLastTradingTick };
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : globalThis));
if (typeof module !== 'undefined' && module.exports) module.exports = (typeof window !== 'undefined' ? window : globalThis).MS;
