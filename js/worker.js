/* worker.js — Web Worker：高倍速批量推进世界、回测、算法竞技场、蒙特卡洛重计算 */
/* 依赖与主线程同一套引擎，保证结果与主线程一致 */
if (typeof importScripts === 'function') {
  var _base = (typeof location !== 'undefined' && location.href) ? location.href.replace(/worker\.js.*$/, '') : '';
  var _deps = ['util.js', 'rng.js', 'data.js', 'clock.js', 'agents.js', 'events.js', 'orderbook.js', 'world.js', 'meta.js', 'play.js', 'trade.js', 'predict.js', 'engine.js'];
  for (var _i = 0; _i < _deps.length; _i++) importScripts(_base + _deps[_i]);
}

(function (root) {
  'use strict';
  var MS = root.MS;
  if (!MS || typeof importScripts !== 'function') return;

  function advanceWorld(world, steps) {
    var engine = new MS.MarketEngine(world);
    var tradeEngine = (MS.Trade && MS.Trade.TradingEngine) ? new MS.Trade.TradingEngine(world) : null;
    var n = Math.max(1, Math.floor(steps) || 1);
    for (var i = 0; i < n; i++) {
      engine.step();
      if (tradeEngine && MS.Trade.checkStops) MS.Trade.checkStops(world, tradeEngine);
    }
    return world;
  }

  root.onmessage = function (ev) {
    var msg = ev.data || {};
    var id = msg.id;
    try {
      if (msg.type === 'batch') {
        var w = MS.World.revive(msg.world);
        if (!w) throw new Error('世界数据无效');
        advanceWorld(w, msg.steps);
        // 保留 notices 供主线程弹提示，其余按常规序列化
        var notices = (w.meta && w.meta.notices) ? w.meta.notices.slice(-20) : [];
        var out = MS.World.serialize(w);
        out.meta.notices = notices;
        root.postMessage({ id: id, ok: true, type: 'batch', world: out });
      } else if (msg.type === 'backtest') {
        var bt = MS.Predict.backtestMA(msg.closes, msg.fast, msg.slow, msg.feeRate, msg.capital);
        root.postMessage({ id: id, ok: true, type: 'backtest', result: bt });
      } else if (msg.type === 'arena') {
        var ar = MS.Predict.runArena(msg.closes, msg.opts || {});
        root.postMessage({ id: id, ok: true, type: 'arena', result: ar });
      } else if (msg.type === 'mc') {
        var mc = MS.Predict.monteCarlo(msg.closes, msg.steps, msg.sims);
        root.postMessage({ id: id, ok: true, type: 'mc', result: mc });
      } else {
        root.postMessage({ id: id, ok: false, error: '未知任务类型: ' + msg.type });
      }
    } catch (e) {
      root.postMessage({ id: id, ok: false, type: msg.type, error: (e && e.message) ? e.message : String(e) });
    }
  };
})(typeof self !== 'undefined' ? self : this);
