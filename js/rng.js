/* rng.js — 可复现随机数生成器（mulberry32），状态可存取，保证同种子同序列 */
(function (root) {
  'use strict';
  const MS = root.MS = root.MS || {};

  class RNG {
    constructor(seed) {
      this.initial = (Number(seed) >>> 0) || 1;
      this.state = this.initial;
    }
    next() {
      this.state = (this.state + 0x6D2B79F5) >>> 0;
      let t = this.state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    int(min, max) { return Math.floor(this.next() * (max - min + 1)) + min; }
    float(min, max) { return min + this.next() * (max - min); }
    chance(p) { return this.next() < p; }
    normal() {
      let u = 0, v = 0;
      while (u === 0) u = this.next();
      while (v === 0) v = this.next();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    }
    pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
    shuffle(arr) {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(this.next() * (i + 1));
        const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
      }
      return arr;
    }
    getState() { return this.state; }
    setState(s) { this.state = (Number(s) >>> 0) || 1; }
    reset() { this.state = this.initial; }
  }

  /* 确定性高斯：不消耗 RNG 序列，用于不重要的展示型随机 */
  function detNormal(seed, a, b) {
    const u = Math.max(1e-9, MS.util.h32(seed, a, b));
    const v = MS.util.h32(seed, a + 1, b + 7);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  MS.RNG = RNG;
  MS.detNormal = detNormal;
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : globalThis));
if (typeof module !== 'undefined' && module.exports) module.exports = (typeof window !== 'undefined' ? window : globalThis).MS;
