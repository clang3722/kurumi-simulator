/* realdata.js — 真实行情快照同步（联网可选）与历史/自选数据导入；真实数据只作为初始快照，不重置虚拟世界 */
(function (root) {
  'use strict';
  const MS = root.MS = root.MS || {};

  function decodeGBK(buf) {
    try { return new TextDecoder('gbk').decode(buf); }
    catch (e) { try { return new TextDecoder('utf-8').decode(buf); } catch (e2) { return ''; } }
  }

  function parseTencent(text) {
    const out = {};
    const re = /v_([a-z0-9]+)="([^"]*)"/g;
    let m;
    while ((m = re.exec(text))) {
      const qcode = m[1], parts = m[2].split('~');
      if (parts.length < 35) continue;
      const price = Number(parts[3]);
      if (!isFinite(price) || price <= 0) continue;
      out[qcode] = {
        name: parts[1], code: parts[2], price: price,
        prevClose: Number(parts[4]) || price, open: Number(parts[5]) || price,
        high: Number(parts[33]) || price, low: Number(parts[34]) || price,
        time: parts[30] || '', changePct: Number(parts[32]) || 0,
      };
    }
    return out;
  }

  async function fetchBatch(codes, timeoutMs) {
    const url = 'https://qt.gtimg.cn/q=' + codes.join(',');
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(function () { ctrl.abort(); }, timeoutMs || 8000) : null;
    try {
      const res = await fetch(url, { signal: ctrl ? ctrl.signal : undefined, cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const buf = await res.arrayBuffer();
      return parseTencent(decodeGBK(buf));
    } finally { if (timer) clearTimeout(timer); }
  }

  /* 同步所选市场/股票的真实最新价快照；失败如实返回 error，不伪造 */
  async function syncQuotes(stocks, timeoutMs) {
    const list = stocks.map(function (s) {
      return { stock: s, qcode: MS.Data.tencentCode(s) };
    });
    const result = { ok: false, quotes: [], failed: [], source: 'tencent', syncedAt: Date.now(), error: null };
    if (!list.length) { result.error = '没有可同步的股票'; return result; }
    try {
      for (let i = 0; i < list.length; i += 40) {
        const chunk = list.slice(i, i + 40);
        const map = await fetchBatch(chunk.map(function (x) { return x.qcode; }), timeoutMs);
        chunk.forEach(function (x) {
          const q = map[x.qcode.toLowerCase()] || map[x.qcode];
          if (!q) { result.failed.push(x.stock.symbol); return; }
          result.quotes.push({
            symbol: x.stock.symbol, market: x.stock.market, name: x.stock.name || q.name,
            price: q.price, prevClose: q.prevClose, open: q.open, high: q.high, low: q.low,
            quoteTime: q.time, changePct: q.changePct, real: true,
          });
        });
      }
      result.ok = result.quotes.length > 0;
      if (!result.ok) result.error = '行情接口未返回有效数据';
    } catch (e) {
      result.error = (e && e.message === 'Failed to fetch') ? '网络不可用或跨域被拦截（离线时请使用内置快照）' : ('同步失败：' + (e && e.message ? e.message : String(e)));
    }
    return result;
  }

  /* 解析导入文本：支持 JSON 数组/对象，或 CSV（symbol,name,sector,price[,market] 或 含 OHLC 历史行） */
  function parseImport(text) {
    if (!text || !text.trim()) return { ok: false, error: '内容为空' };
    const t = text.trim();
    try {
      if (t[0] === '[' || t[0] === '{') {
        const j = JSON.parse(t);
        const arr = Array.isArray(j) ? j : (j.stocks || j.data || []);
        if (!Array.isArray(arr) || !arr.length) return { ok: false, error: 'JSON 中没有股票数组' };
        const stocks = [];
        for (const x of arr) {
          const price = Number(x.price || x.close || x.c);
          if (!x.symbol || !isFinite(price) || price <= 0) continue;
          const st = {
            symbol: String(x.symbol), name: String(x.name || x.symbol), sector: String(x.sector || '其他'),
            price: price, market: x.market || 'CN', vol: Number(x.vol) || 0.3, beta: Number(x.beta) || 1,
            liquidity: Number(x.liquidity) || 2e7, real: false,
          };
          if (Array.isArray(x.history) && x.history.length) {
            st.history = x.history.map(function (b, i) {
              return { t: i * 10, o: Number(b.o || b.open), h: Number(b.h || b.high), l: Number(b.l || b.low), c: Number(b.c || b.close), v: Number(b.v || b.volume) || 0 };
            }).filter(function (b) { return isFinite(b.o) && isFinite(b.h) && isFinite(b.l) && isFinite(b.c); });
            if (st.history.length) st.price = st.history[st.history.length - 1].c;
          }
          stocks.push(st);
        }
        if (!stocks.length) return { ok: false, error: '没有可用的股票记录' };
        return { ok: true, stocks: stocks };
      }
      // CSV
      const lines = t.split(/\r?\n/).filter(function (l) { return l.trim() && !l.trim().startsWith('#'); });
      if (lines.length < 2) return { ok: false, error: 'CSV 行数不足' };
      const header = lines[0].split(',').map(function (s) { return s.trim().toLowerCase(); });
      const idx = function (n) { return header.indexOf(n); };
      const iSym = idx('symbol'), iName = idx('name'), iSec = idx('sector'), iPrice = idx('price') >= 0 ? idx('price') : idx('close');
      const iMkt = idx('market');
      if (iSym < 0 || iPrice < 0) return { ok: false, error: 'CSV 表头需包含 symbol 与 price/close 列' };
      const iOpen = idx('open'), iHigh = idx('high'), iLow = idx('low'), iVol = idx('volume') >= 0 ? idx('volume') : idx('vol');
      const map = {};
      for (let li = 1; li < lines.length; li++) {
        const c = lines[li].split(',').map(function (s) { return s.trim(); });
        const sym = c[iSym]; const price = Number(c[iPrice]);
        if (!sym || !isFinite(price) || price <= 0) continue;
        let st = map[sym];
        if (!st) {
          st = map[sym] = { symbol: sym, name: iName >= 0 && c[iName] ? c[iName] : sym, sector: iSec >= 0 && c[iSec] ? c[iSec] : '其他',
            price: price, market: iMkt >= 0 && c[iMkt] ? c[iMkt] : 'CN', vol: 0.3, beta: 1, liquidity: 2e7, real: false };
          if (iOpen >= 0 && iHigh >= 0 && iLow >= 0) st.history = [];
        }
        if (st.history && iOpen >= 0 && iHigh >= 0 && iLow >= 0) {
          const o = Number(c[iOpen]), h = Number(c[iHigh]), l = Number(c[iLow]);
          if ([o, h, l, price].every(isFinite)) st.history.push({ t: st.history.length * 10, o: o, h: h, l: l, c: price, v: iVol >= 0 ? Number(c[iVol]) || 0 : 0 });
        }
        st.price = price;
      }
      const stocks = Object.keys(map).map(function (k) { return map[k]; });
      if (!stocks.length) return { ok: false, error: 'CSV 中没有有效记录' };
      return { ok: true, stocks: stocks };
    } catch (e) { return { ok: false, error: '解析失败：' + (e.message || e) }; }
  }

  MS.RealData = { syncQuotes, parseTencent, parseImport };
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : globalThis));
if (typeof module !== 'undefined' && module.exports) module.exports = (typeof window !== 'undefined' ? window : globalThis).MS;
