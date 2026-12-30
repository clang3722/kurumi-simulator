/* util.js — 通用工具（浏览器 / Worker / Node 通用） */
(function (root) {
  'use strict';
  const MS = root.MS = root.MS || {};

  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function round2(x) { return Math.round((x + Number.EPSILON) * 100) / 100; }
  function roundPrice(p) { return p >= 1 ? Math.round(p * 100) / 100 : Math.round(p * 10000) / 10000; }
  function roundTo(p, unit) { unit = unit || 0.01; return Math.round(p / unit) * unit; }
  function fmtNum(n, digits) {
    if (digits === undefined) digits = 2;
    if (n === null || n === undefined || !isFinite(n)) return '--';
    return Number(n).toLocaleString('zh-CN', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }
  function currencySymbol(currency) {
    return currency === 'USD' ? '$' : currency === 'HKD' ? 'HK$' : currency === 'EUR' ? '€' : '¥';
  }
  function fmtMoney(n, currency, digits) {
    if (n === null || n === undefined || !isFinite(n)) return '--';
    const sym = currencySymbol(currency || 'CNY');
    if (digits === undefined) {
      if (Math.abs(n) >= 1e8) return sym + (n / 1e8).toFixed(2) + '亿';
      if (Math.abs(n) >= 1e4) return sym + (n / 1e4).toFixed(2) + '万';
      return sym + fmtNum(n, 2);
    }
    return sym + fmtNum(n, digits);
  }
  function fmtPct(n, digits) {
    if (n === null || n === undefined || !isFinite(n)) return '--';
    if (digits === undefined) digits = 2;
    return (n > 0 ? '+' : '') + (n * 100).toFixed(digits) + '%';
  }
  function fmtSigned(n, digits) {
    if (n === null || n === undefined || !isFinite(n)) return '--';
    return (n > 0 ? '+' : '') + fmtNum(n, digits === undefined ? 2 : digits);
  }
  function escapeHtml(s) {
    if (s === null || s === undefined) return '';
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.floor(Math.random() * 1e6).toString(36);
  }
  /* 字符串 → 32 位无符号种子；纯数字直接取模 */
  function parseSeed(str) {
    if (str === null || str === undefined || str === '') return (Math.random() * 4294967296) >>> 0;
    str = String(str).trim();
    if (/^\d+$/.test(str)) return (Number(str) >>> 0) || 1;
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0) || 1;
  }
  /* 确定性哈希随机：同一 (seed,a,b) 永远同一结果（不消耗 RNG 序列） */
  function h32(a, b, c) {
    let x = (a ^ Math.imul(b | 0, 0x9E3779B9) ^ Math.imul(c | 0, 0x85EBCA6B)) >>> 0;
    x = Math.imul(x ^ (x >>> 15), 0x2C1B3C6D) >>> 0;
    x = Math.imul(x ^ (x >>> 12), 0x297A2D39) >>> 0;
    x ^= x >>> 15;
    return (x >>> 0) / 4294967296;
  }
  function strHash(s) {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return h >>> 0;
  }
  function deepClone(obj) { return JSON.parse(JSON.stringify(obj)); }
  function debounce(fn, ms) {
    let t = null;
    return function () {
      const args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  }

  MS.util = { clamp, round2, roundPrice, roundTo, fmtNum, fmtMoney, fmtPct, fmtSigned, currencySymbol,
    escapeHtml, uid, parseSeed, h32, strHash, deepClone, debounce };
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : globalThis));
if (typeof module !== 'undefined' && module.exports) module.exports = (typeof window !== 'undefined' ? window : globalThis).MS;
