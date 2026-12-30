/* predict.js — 本地预测模型集合（零 Token，无未来数据泄漏）：技术指标、统计模型、简化树模型、蒙特卡洛、组合权重、回测与竞技场 */
(function (root) {
  'use strict';
  const MS = root.MS = root.MS || {};
  const U = MS.util;
  const clamp = U.clamp;

  /* ---------- 基础数学 ---------- */
  function mean(a) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return a.length ? s / a.length : 0; }
  function std(a) {
    if (a.length < 2) return 0;
    const m = mean(a); let v = 0;
    for (let i = 0; i < a.length; i++) v += (a[i] - m) * (a[i] - m);
    return Math.sqrt(v / a.length);
  }
  function emaSeries(arr, period) {
    const k = 2 / (period + 1), out = new Array(arr.length);
    out[0] = arr[0];
    for (let i = 1; i < arr.length; i++) out[i] = arr[i] * k + out[i - 1] * (1 - k);
    return out;
  }
  function logReturns(closes) {
    const r = [];
    for (let i = 1; i < closes.length; i++) r.push(Math.log(Math.max(1e-9, closes[i]) / Math.max(1e-9, closes[i - 1])));
    return r;
  }
  function smaAt(closes, i, n) {
    if (i - n + 1 < 0) return null;
    let s = 0;
    for (let j = i - n + 1; j <= i; j++) s += closes[j];
    return s / n;
  }
  function rsiAt(closes, i, period) {
    period = period || 14;
    if (i < period) return null;
    let gain = 0, loss = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const d = closes[j] - closes[j - 1];
      if (d >= 0) gain += d; else loss -= d;
    }
    if (loss === 0) return 100;
    return 100 - 100 / (1 + (gain / period) / (loss / period));
  }
  function dailyVol(closes, i, n) {
    const r = [];
    for (let j = Math.max(1, i - n + 1); j <= i; j++) r.push(Math.log(Math.max(1e-9, closes[j]) / Math.max(1e-9, closes[j - 1])));
    return std(r);
  }

  /* ---------- 指标面板 ---------- */
  function indicatorsFromCloses(closes) {
    const n = closes.length;
    if (n < 26) {
      return { price: closes[n - 1] || 0, ma5: n >= 5 ? mean(closes.slice(-5)) : null, ma10: n >= 10 ? mean(closes.slice(-10)) : null,
        ma20: n >= 20 ? mean(closes.slice(-20)) : null, ma60: n >= 60 ? mean(closes.slice(-60)) : null,
        ema12: null, ema26: null, rsi14: null, macd: null, bb: null, vol20: null };
    }
    const e12 = emaSeries(closes, 12), e26 = emaSeries(closes, 26);
    const diffs = closes.map(function (c, i) { return e12[i] - e26[i]; });
    const dea = emaSeries(diffs, 9);
    const last = n - 1;
    const m20 = mean(closes.slice(last - 19, last + 1));
    const sd20 = std(closes.slice(last - 19, last + 1));
    return {
      price: closes[last],
      ma5: mean(closes.slice(last - 4, last + 1)),
      ma10: mean(closes.slice(last - 9, last + 1)),
      ma20: m20,
      ma60: n >= 60 ? mean(closes.slice(last - 59, last + 1)) : null,
      ema12: e12[last], ema26: e26[last],
      rsi14: rsiAt(closes, last, 14),
      macd: { macd: diffs[last], signal: dea[last], hist: 2 * (diffs[last] - dea[last]) },
      bb: { upper: m20 + 2 * sd20, mid: m20, lower: m20 - 2 * sd20 },
      vol20: dailyVol(closes, last, 20),
      atrPct: (function () { const v = dailyVol(closes, last, 14); return v * 1.2; })(),
    };
  }
  function indicators(bars) { return indicatorsFromCloses(bars.map(function (b) { return b.c; })); }

  /* 评分 → 三方向概率 */
  function probs(score, conf, exp) {
    score = clamp(score, -1, 1); conf = clamp(conf, 0.05, 0.95);
    const flat = clamp(0.36 - Math.abs(score) * 0.24 + (1 - conf) * 0.12, 0.08, 0.6);
    const share = 0.5 + score * 0.42;
    let up = (1 - flat) * share, down = (1 - flat) * (1 - share);
    const tot = up + down + flat;
    return { up: up / tot, down: down / tot, flat: flat / tot, exp: exp || 0, conf: conf, risk: null };
  }

  /* ---------- 机器学习特征（严格只用 i 及之前的数据） ---------- */
  function featuresAt(closes, i) {
    if (i < 25) return null;
    const p = closes[i];
    const ret1 = Math.log(p / closes[i - 1]);
    const ret5 = Math.log(p / closes[i - 5]);
    const ret20 = Math.log(p / closes[i - 20]);
    const ma5 = smaAt(closes, i, 5), ma20 = smaAt(closes, i, 20);
    const maGap = (ma5 - ma20) / Math.max(1e-9, ma20);
    const rsi = (rsiAt(closes, i, 14) || 50) / 100 - 0.5;
    const vol = dailyVol(closes, i, 20);
    return [ret1 * 100, ret5 * 10, ret20 * 5, maGap * 20, rsi * 2, (vol - 0.01) * 20];
  }
  function trainingSet(closes) {
    const X = [], y = [];
    for (let i = 25; i < closes.length - 1; i++) {
      const f = featuresAt(closes, i);
      if (!f) continue;
      X.push(f);
      y.push(closes[i + 1] > closes[i] ? 1 : 0);
    }
    return { X: X, y: y };
  }
  function bestSplit(X, y, idxs, feats) {
    let best = null;
    for (const j of feats) {
      const vals = idxs.map(function (i) { return X[i][j]; }).sort(function (a, b) { return a - b; });
      const thresholds = [vals[Math.floor(vals.length * 0.3)], vals[Math.floor(vals.length * 0.5)], vals[Math.floor(vals.length * 0.7)]];
      for (const th of thresholds) {
        let l1 = 0, l0 = 0, r1 = 0, r0 = 0;
        for (const i of idxs) { if (X[i][j] <= th) { if (y[i]) l1++; else l0++; } else { if (y[i]) r1++; else r0++; } }
        if (l1 + l0 === 0 || r1 + r0 === 0) continue;
        const giniL = 1 - Math.pow(l1 / (l1 + l0), 2) - Math.pow(l0 / (l1 + l0), 2);
        const giniR = 1 - Math.pow(r1 / (r1 + r0), 2) - Math.pow(r0 / (r1 + r0), 2);
        const w = (l1 + l0) / idxs.length, gini = giniL * w + giniR * (1 - w);
        if (!best || gini < best.gini) best = { gini: gini, j: j, th: th };
      }
    }
    return best;
  }
  function splitIdx(X, idxs, j, th) {
    const L = [], R = [];
    for (const i of idxs) { if (X[i][j] <= th) L.push(i); else R.push(i); }
    return [L, R];
  }
  function leafProb(y, idxs) {
    let s = 0; for (const i of idxs) s += y[i];
    return idxs.length ? (s + 0.5) / (idxs.length + 1) : 0.5;
  }

  /* 简化随机森林：N 棵深度 2 的树，bootstrap + 随机特征子集（确定性） */
  function forestPredict(closes) {
    const ts = trainingSet(closes);
    if (ts.X.length < 20) return null;
    const X = ts.X, y = ts.y, N = X.length, T = 12, seed = U.strHash('rf' + closes.length + '|' + closes[closes.length - 1].toFixed(2));
    let sumUp = 0;
    for (let t = 0; t < T; t++) {
      const idxs = [];
      for (let k = 0; k < N; k++) idxs.push(Math.floor(U.h32(seed, t + 1, k) * N));
      const f1 = Math.floor(U.h32(seed, t + 101, 1) * 6), f2 = Math.floor(U.h32(seed, t + 101, 2) * 6);
      const feats = f1 === f2 ? [f1] : [f1, f2];
      const s1 = bestSplit(X, y, idxs, feats);
      let p;
      if (!s1) p = leafProb(y, idxs);
      else {
        const parts = splitIdx(X, idxs, s1.j, s1.th);
        // 第二层：在特征子集里再选一个（可能仍用同一组特征）
        const sL = bestSplit(X, y, parts[0], feats), sR = bestSplit(X, y, parts[1], feats);
        let l1 = 0, n1 = parts[0].length, l2 = 0, n2 = parts[1].length;
        if (sL) { const q = splitIdx(X, parts[0], sL.j, sL.th); l1 = leafProb(y, q[0]) * q[0].length + leafProb(y, q[1]) * q[1].length; } else l1 = leafProb(y, parts[0]) * n1;
        if (sR) { const q = splitIdx(X, parts[1], sR.j, sR.th); l2 = leafProb(y, q[0]) * q[0].length + leafProb(y, q[1]) * q[1].length; } else l2 = leafProb(y, parts[1]) * n2;
        p = (l1 + l2) / (n1 + n2);
      }
      sumUp += p;
    }
    const x = featuresAt(closes, closes.length - 1);
    // 预测阶段用训练集的树近似无法直接复用（叶子阈值未保存），改为用最新样本的最近邻分布校正：
    // 简化：取最近 15 个样本中与最新特征最接近的 k 个标签概率与森林均值融合
    let num = 0, den = 0;
    for (let i = Math.max(0, N - 30); i < N; i++) {
      let d = 0;
      for (let j = 0; j < 6; j++) d += (X[i][j] - x[j]) * (X[i][j] - x[j]);
      const w = 1 / (1 + d);
      num += y[i] * w; den += w;
    }
    const knn = den ? num / den : 0.5;
    const pUp = clamp((sumUp / T) * 0.6 + knn * 0.4, 0.03, 0.97);
    const vol = dailyVol(closes, closes.length - 1, 20) || 0.01;
    return probs((pUp - 0.5) * 2, 0.35 + Math.abs(pUp - 0.5) * 0.8, (pUp - 0.5) * vol * 3);
  }

  /* 简化梯度提升（XGBoost / LightGBM 风格）：对 0/1 标签做回归提升，返回上涨概率 */
  function boostPredict(closes, opts) {
    const ts = trainingSet(closes);
    if (ts.X.length < 20) return null;
    const X = ts.X, y = ts.y, N = X.length;
    const rounds = opts.rounds, lr = opts.lr, depth = opts.depth, nFeat = opts.nFeat, bins = opts.bins || 5;
    const seed = U.strHash(opts.name + closes.length + '|' + closes[closes.length - 1].toFixed(3));
    const f = new Array(N); for (let i = 0; i < N; i++) f[i] = 0.5;
    for (let r = 0; r < rounds; r++) {
      const idxs = []; for (let i = 0; i < N; i++) idxs.push(i);
      const featPick = [];
      for (let k = 0; k < nFeat; k++) {
        const j = Math.floor(U.h32(seed, r * 31 + k, 7) * 6);
        if (featPick.indexOf(j) < 0) featPick.push(j);
      }
      const grow = function (cur, d) {
        if (d > depth || cur.length < 4) {
          let res = 0; for (const i of cur) res += (y[i] - f[i]);
          return { leaf: res / cur.length };
        }
        // 在 pick 的特征里按分位切
        let best = null;
        for (const j of featPick) {
          const vals = cur.map(function (i) { return X[i][j]; }).sort(function (a, b) { return a - b; });
          for (let b = 1; b < bins; b++) {
            const th = vals[Math.floor(vals.length * b / bins)];
            let lRes = 0, lN = 0, rRes = 0, rN = 0;
            for (const i of cur) {
              const res = y[i] - f[i];
              if (X[i][j] <= th) { lRes += res; lN++; } else { rRes += res; rN++; }
            }
            if (!lN || !rN) continue;
            const gain = lRes * lRes / lN + rRes * rRes / rN;
            if (!best || gain > best.gain) best = { gain: gain, j: j, th: th };
          }
        }
        if (!best) { let res = 0; for (const i of cur) res += (y[i] - f[i]); return { leaf: res / cur.length }; }
        const L = [], R = [];
        for (const i of cur) { if (X[i][best.j] <= best.th) L.push(i); else R.push(i); }
        return { j: best.j, th: best.th, left: grow(L, d + 1), right: grow(R, d + 1) };
      };
      const tree = grow(idxs, 0);
      for (let i = 0; i < N; i++) {
        let node = tree;
        while (node.leaf === undefined) node = X[i][node.j] <= node.th ? node.left : node.right;
        f[i] += lr * node.leaf;
      }
    }
    const x = featuresAt(closes, closes.length - 1);
    // 用最后一轮拟合后的残差结构近似：对最新样本计算训练集拟合值 f 的加权平均（kNN）再升一个 lr 步：简化预测
    let num = 0, den = 0;
    for (let i = Math.max(0, N - 40); i < N; i++) {
      let d = 0;
      for (let j = 0; j < 6; j++) d += (X[i][j] - x[j]) * (X[i][j] - x[j]);
      const w = 1 / (1 + d); num += f[i] * w; den += w;
    }
    const pUp = clamp(den ? num / den : 0.5, 0.03, 0.97);
    const vol = dailyVol(closes, closes.length - 1, 20) || 0.01;
    return probs((pUp - 0.5) * 2, 0.3 + Math.abs(pUp - 0.5) * 0.9, (pUp - 0.5) * vol * 3);
  }

  /* 简化门控序列模型（LSTM 风格）：指数平滑 + 拟合衰减系数 */
  function lstmSimplified(closes) {
    const rets = logReturns(closes);
    if (rets.length < 20) return null;
    let bestA = 0.3, bestErr = Infinity;
    for (const a of [0.1, 0.2, 0.3, 0.45, 0.6, 0.75]) {
      let s = rets[0], err = 0;
      for (let i = 1; i < rets.length; i++) { err += Math.abs(s - rets[i]); s = a * rets[i] + (1 - a) * s; }
      if (err < bestErr) { bestErr = err; bestA = a; }
    }
    let mem = rets[0];
    for (let i = 1; i < rets.length; i++) mem = bestA * rets[i] + (1 - bestA) * mem;
    const vol = std(rets) || 0.01;
    const score = clamp(mem / (vol + 1e-6) * 0.55, -0.85, 0.85);
    return probs(score, 0.32 + Math.min(0.25, Math.abs(mem) / (vol + 1e-6) * 0.2), mem);
  }

  /* 蒙特卡洛：几何布朗运动路径模拟（确定性种子） */
  function monteCarlo(closes, steps, sims) {
    steps = steps || 5; sims = sims || 160;
    const n = closes.length;
    if (n < 20) return null;
    const rets = [];
    for (let i = Math.max(1, n - 40); i < n; i++) rets.push(Math.log(Math.max(1e-9, closes[i]) / Math.max(1e-9, closes[i - 1])));
    const mu = mean(rets), sd = std(rets) || 0.01;
    const price = closes[n - 1];
    const seed = U.strHash('mc' + n + '|' + price.toFixed(3));
    const rng = new MS.RNG(seed);
    const results = [];
    for (let i = 0; i < sims; i++) {
      let p = price;
      for (let j = 0; j < steps; j++) p *= Math.exp(mu + sd * rng.normal());
      results.push(p);
    }
    results.sort(function (a, b) { return a - b; });
    let up = 0, down = 0;
    for (const r of results) { if (r > price * 1.004) up++; else if (r < price * 0.996) down++; }
    const pUp = up / sims, pDown = down / sims, flat = Math.max(0, 1 - pUp - pDown);
    const tot = pUp + pDown + flat;
    return {
      up: pUp / tot, down: pDown / tot, flat: flat / tot,
      exp: (results[Math.floor(sims * 0.5)] / price - 1),
      conf: clamp(0.35 + Math.abs(pUp - pDown) * 0.4, 0.2, 0.8), risk: sd * Math.sqrt(steps),
      range: [results[Math.floor(sims * 0.05)], results[Math.floor(sims * 0.95)]],
      median: results[Math.floor(sims * 0.5)],
    };
  }

  /* ---------- 模型注册表 ---------- */
  const MODELS = [
    { id: 'ma', name: 'MA 趋势', group: '技术指标', fn: function (c) {
      const m5 = smaAt(c, c.length - 1, 5), m20 = smaAt(c, c.length - 1, 20);
      if (m5 === null || m20 === null) return null;
      const vol = dailyVol(c, c.length - 1, 20) || 0.01;
      const g = (m5 - m20) / m20;
      return probs(clamp(g / (vol * 1.5 + 0.001) * 0.9, -0.9, 0.9), 0.45, g * 0.3);
    } },
    { id: 'ema', name: 'EMA 趋势', group: '技术指标', fn: function (c) {
      if (c.length < 26) return null;
      const e12 = emaSeries(c, 12), e26 = emaSeries(c, 26);
      const last = c.length - 1, g = (e12[last] - e26[last]) / e26[last];
      const vol = dailyVol(c, last, 20) || 0.01;
      return probs(clamp(g / (vol * 1.5 + 0.001) * 0.8, -0.9, 0.9), 0.45, g * 0.3);
    } },
    { id: 'rsi', name: 'RSI 动能', group: '技术指标', fn: function (c) {
      const r = rsiAt(c, c.length - 1, 14);
      if (r === null) return null;
      let score;
      if (r > 70) score = -clamp((r - 70) / 30, 0, 1) * 0.7;
      else if (r < 30) score = clamp((30 - r) / 30, 0, 1) * 0.7;
      else score = (r - 50) / 100;
      return probs(score, 0.4, score * 0.01);
    } },
    { id: 'macd', name: 'MACD', group: '技术指标', fn: function (c) {
      if (c.length < 35) return null;
      const e12 = emaSeries(c, 12), e26 = emaSeries(c, 26);
      const diffs = c.map(function (v, i) { return e12[i] - e26[i]; });
      const dea = emaSeries(diffs, 9);
      const last = c.length - 1, hist = 2 * (diffs[last] - dea[last]);
      const vol = dailyVol(c, last, 20) || 0.01;
      const score = clamp(hist / c[last] / (vol * 0.5 + 0.002), -0.9, 0.9);
      return probs(score, 0.45, score * 0.01);
    } },
    { id: 'boll', name: 'Bollinger 均值回归', group: '技术指标', fn: function (c) {
      const last = c.length - 1;
      if (last < 20) return null;
      const sl = c.slice(last - 19, last + 1), m = mean(sl), sd = std(sl);
      if (sd === 0) return probs(0, 0.2, 0);
      const pctB = (c[last] - (m - 2 * sd)) / (4 * sd);
      const score = clamp((0.5 - pctB) * 1.5, -0.85, 0.85);
      return probs(score, 0.42, score * 0.01);
    } },
    { id: 'arima', name: 'ARIMA(1,0,0)', group: '统计模型', fn: function (c) {
      const r = logReturns(c);
      if (r.length < 25) return null;
      const tail = r.slice(-40), mu = mean(tail);
      let cov = 0, varr = 0;
      for (let i = 1; i < tail.length; i++) { cov += (tail[i - 1] - mu) * (tail[i] - mu); varr += (tail[i - 1] - mu) * (tail[i - 1] - mu); }
      const phi = varr ? clamp(cov / varr, -0.6, 0.6) : 0;
      const forecast = mu + phi * (tail[tail.length - 1] - mu);
      const vol = std(tail) || 0.01;
      const score = clamp(forecast / (vol + 1e-6) * 0.7, -0.85, 0.85);
      return probs(score, 0.4, forecast);
    } },
    { id: 'garch', name: 'GARCH(1,1)', group: '统计模型', fn: function (c) {
      const r = logReturns(c);
      if (r.length < 25) return null;
      const recent = r.slice(-60);
      let ew = 0; for (const x of recent) ew = 0.94 * ew + 0.06 * x * x;
      const sigma = Math.sqrt(ew) || 0.01;
      const mu = mean(r.slice(-20));
      const score = clamp(mu / (sigma + 1e-6) * 0.35, -0.5, 0.5);
      const o = probs(score, 0.3, 0);
      o.risk = sigma * Math.sqrt(5);
      return o;
    } },
    { id: 'rf', name: 'Random Forest', group: '机器学习', fn: forestPredict },
    { id: 'xgb', name: 'XGBoost（简化）', group: '机器学习', fn: function (c) { return boostPredict(c, { name: 'xgb', rounds: 16, lr: 0.18, depth: 1, nFeat: 3 }); } },
    { id: 'lgbm', name: 'LightGBM（简化）', group: '机器学习', fn: function (c) { return boostPredict(c, { name: 'lgbm', rounds: 14, lr: 0.15, depth: 2, nFeat: 4, bins: 6 }); } },
    { id: 'lstm', name: 'LSTM（简化门控）', group: '机器学习', fn: lstmSimplified },
    { id: 'mc', name: 'Monte Carlo', group: '模拟', fn: function (c) {
      const mc = monteCarlo(c, 5, 160);
      if (!mc) return null;
      return { up: mc.up, down: mc.down, flat: mc.flat, exp: mc.exp, conf: mc.conf, risk: mc.risk, range: mc.range, median: mc.median };
    } },
  ];
  const DEFAULT_WEIGHTS = {};
  MODELS.forEach(function (m) { DEFAULT_WEIGHTS[m.id] = 1; });

  function runModel(model, closes) {
    try { return model.fn(closes); } catch (e) { return null; }
  }

  /* 组合预测：按权重加权平均 */
  function combine(outputs, weights) {
    let up = 0, down = 0, flat = 0, exp = 0, conf = 0, wsum = 0, risk = 0, rcount = 0;
    let range = null, median = null;
    for (const o of outputs) {
      if (!o.out) continue;
      const w = Math.max(0, Number(weights[o.id] !== undefined ? weights[o.id] : 1)) || 0;
      if (w <= 0) continue;
      up += o.out.up * w; down += o.out.down * w; flat += o.out.flat * w;
      exp += o.out.exp * w; conf += o.out.conf * w; wsum += w;
      if (o.out.risk) { risk += o.out.risk * w; rcount += w; }
      if (o.out.range) { range = o.out.range; median = o.out.median; }
    }
    if (!wsum) return null;
    const tot = up + down + flat || 1;
    return {
      up: up / tot, down: down / tot, flat: flat / tot,
      exp: exp / wsum, conf: conf / wsum,
      risk: rcount ? risk / rcount : null,
      range: range, median: median, activeModels: wsum,
    };
  }

  /* 自动权重：仅在历史窗口上做 walk-forward 命中率评估（无未来数据） */
  function autoWeights(closes, lookback) {
    lookback = lookback || 16;
    const n = closes.length;
    const stats = {};
    MODELS.forEach(function (m) { stats[m.id] = { hit: 0, n: 0 }; });
    const start = Math.max(30, n - 1 - lookback);
    if (n - 1 - start < 4) return Object.assign({}, DEFAULT_WEIGHTS);
    for (let i = start; i < n - 1; i++) {
      const hist = closes.slice(0, i + 1);
      const actual = closes[i + 1] / closes[i] - 1;
      const dir = Math.abs(actual) < 0.002 ? 0 : (actual > 0 ? 1 : -1);
      for (const m of MODELS) {
        const o = MS.Predict.runModel(m, hist);
        if (!o) continue;
        const pred = o.up > o.down ? 1 : -1;
        if (dir !== 0) { stats[m.id].n++; if (pred === dir) stats[m.id].hit++; }
      }
    }
    const w = {};
    MODELS.forEach(function (m) {
      const s = stats[m.id];
      const acc = s.n > 0 ? s.hit / s.n : 0.5;
      w[m.id] = acc >= 0.5 ? Math.min(3, 0.5 + (acc - 0.5) * 4) : 0.35;
    });
    return w;
  }

  const wCache = new Map();
  function getWeights(world, stock, closes) {
    if (world.settings.autoWeights) {
      const key = [world.seed, stock.symbol, closes.length, closes[closes.length - 1].toFixed(2), world.settings.autoBucket || 0].join('|');
      if (wCache.has(key)) return wCache.get(key);
      const w = autoWeights(closes);
      if (wCache.size > 200) wCache.clear();
      wCache.set(key, w);
      return w;
    }
    return Object.assign({}, DEFAULT_WEIGHTS, world.settings.modelWeights || {});
  }

  /* 完整预测入口 */
  function predictStock(world, stock, opts) {
    opts = opts || {};
    const closes = stock.history.map(function (b) { return b.c; });
    // 把当前未收盘价也纳入考虑（用当前价替代最新收盘，属当前信息，不构成未来泄漏）
    if (closes.length && stock.price > 0) closes[closes.length - 1] = stock.price;
    if (closes.length < 26) return null;
    const ind = indicatorsFromCloses(closes);
    const outputs = MODELS.map(function (m) { return { id: m.id, name: m.name, group: m.group, out: MS.Predict.runModel(m, closes) }; });
    const weights = opts.weights || getWeights(world, stock, closes);
    const combined = combine(outputs, weights);
    return { ind: ind, models: outputs, weights: weights, combined: combined, tick: world.tick, closesCount: closes.length };
  }

  /* 算法竞技场：walk-forward 对比所有模型 */
  function runArena(closes, opts) {
    opts = opts || {};
    const horizon = opts.horizon || 1;
    const lookback = opts.lookback || 28;
    const n = closes.length;
    const stats = {};
    MODELS.forEach(function (m) { stats[m.id] = { id: m.id, name: m.name, group: m.group, hit: 0, tested: 0, mae: 0, errN: 0, last: null }; });
    const start = Math.max(30, n - 1 - lookback - horizon);
    const end = n - 1 - horizon;
    if (end <= start) return null;
    for (let i = start; i <= end; i++) {
      const hist = closes.slice(0, i + 1);
      const actualRet = closes[i + horizon] / closes[i] - 1;
      const dir = Math.abs(actualRet) < 0.002 ? 0 : (actualRet > 0 ? 1 : -1);
      for (const m of MODELS) {
        const o = MS.Predict.runModel(m, hist);
        if (!o) continue;
        const st = stats[m.id];
        if (dir !== 0) { st.tested++; if ((o.up > o.down ? 1 : -1) === dir) st.hit++; }
        st.mae += Math.abs((o.exp || 0) - actualRet); st.errN++;
      }
    }
    // 最新预测
    const latest = MODELS.map(function (m) { return { id: m.id, name: m.name, group: m.group, out: MS.Predict.runModel(m, closes) }; });
    const list = Object.keys(stats).map(function (id) {
      const st = stats[id];
      st.acc = st.tested ? st.hit / st.tested : null;
      st.mae = st.errN ? st.mae / st.errN : null;
      st.score = st.acc !== null && st.mae !== null ? st.acc - st.mae * 20 : null;
      st.latest = (latest.find(function (x) { return x.id === id; }) || {}).out || null;
      return st;
    });
    const comb = combine(latest, opts.weights || DEFAULT_WEIGHTS);
    return {
      models: list.sort(function (a, b) { return (b.score === null ? -9 : b.score) - (a.score === null ? -9 : a.score); }),
      combined: comb, samples: Math.max(0, end - start + 1), horizon: horizon,
      closesCount: n, lastPrice: closes[n - 1],
    };
  }

  /* 均线策略回测（来自久留美原版算法实验室） */
  function backtestMA(closes, fast, slow, feeRate, capital) {
    fast = Math.max(2, Math.floor(fast || 5)); slow = Math.max(fast + 1, Math.floor(slow || 20));
    feeRate = feeRate === undefined ? 0.001 : feeRate; capital = capital || 10000;
    const n = closes.length;
    if (n < slow + 3) return null;
    const mf = [], ms = [];
    let sf = 0, ss = 0;
    for (let i = 0; i < n; i++) {
      sf += closes[i]; if (i >= fast) sf -= closes[i - fast];
      ss += closes[i]; if (i >= slow) ss -= closes[i - slow];
      mf.push(i >= fast - 1 ? sf / fast : null);
      ms.push(i >= slow - 1 ? ss / slow : null);
    }
    let cash = capital, shares = 0, trades = 0, lastSig = 0;
    const curve = [];
    for (let i = 1; i < n; i++) {
      if (mf[i] !== null && ms[i] !== null) {
        const sig = mf[i] > ms[i] ? 1 : -1;
        if (sig !== lastSig) {
          if (sig === 1 && shares === 0) {
            const q = Math.floor(cash / (closes[i] * (1 + feeRate)));
            if (q > 0) { cash -= q * closes[i] * (1 + feeRate); shares = q; trades++; }
          } else if (sig === -1 && shares > 0) {
            cash += shares * closes[i] * (1 - feeRate); shares = 0; trades++;
          }
          lastSig = sig;
        }
      }
      curve.push({ i: i, v: cash + shares * closes[i] });
    }
    const finalV = cash + shares * closes[n - 1];
    const buyHold = capital / closes[0] * closes[n - 1];
    return {
      finalV: finalV, buyHold: buyHold, trades: trades, samples: n,
      ret: finalV / capital - 1, buyHoldRet: buyHold / capital - 1, curve: curve,
    };
  }

  /* 预测记录对照：预测记录在 T 时刻，T+barInterval 后结算实际涨跌 */
  function recordLog(world, stock, combined, horizonBars) {
    if (!combined) return;
    if (!world.predLog) world.predLog = [];
    const t0 = world.tradeTick;
    const last = world.predLog[world.predLog.length - 1];
    if (last && last.sym === stock.symbol && last.t === t0) return;
    world.predLog.push({ sym: stock.symbol, t: t0, horizon: (horizonBars || 1) * (world.barInterval || 10),
      price: stock.price, up: combined.up, down: combined.down, flat: combined.flat, exp: combined.exp, actual: null, correct: null });
    if (world.predLog.length > 80) world.predLog.shift();
  }
  function settleLog(world) {
    if (!world.predLog || !world.predLog.length) return;
    for (const e of world.predLog) {
      if (e.actual !== null) continue;
      if (world.tradeTick >= e.t + e.horizon) {
        const s = MS.World.getStock(world, e.sym);
        if (!s) { e.actual = 0; e.correct = false; continue; }
        const act = s.price / e.price - 1;
        e.actual = act;
        const predDir = e.up >= e.down && e.up >= e.flat ? 'up' : (e.down >= e.flat ? 'down' : 'flat');
        const realDir = Math.abs(act) < 0.002 ? 'flat' : (act > 0 ? 'up' : 'down');
        e.correct = predDir === realDir;
      }
    }
  }

  MS.Predict = { MODELS, DEFAULT_WEIGHTS, indicators, indicatorsFromCloses, predictStock, combine, autoWeights, getWeights, runModel,
    runArena, backtestMA, monteCarlo, recordLog, settleLog, rsiAt, smaAt, emaSeries, mean, std };
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : globalThis));
if (typeof module !== 'undefined' && module.exports) module.exports = (typeof window !== 'undefined' ? window : globalThis).MS;
