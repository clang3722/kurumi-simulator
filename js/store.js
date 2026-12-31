/* store.js — 多世界存档：IndexedDB 主存，localStorage 自动降级；支持列表/保存/加载/删除/导入导出 */
(function (root) {
  'use strict';
  const MS = root.MS = root.MS || {};
  const DB_NAME = 'marketsim-v2';
  const STORE = 'worlds';
  const LS_KEY = 'marketsim-v2:worlds';
  const LS_CURRENT = 'marketsim-v2:current';
  const LS_MIRROR = 'marketsim-v2:latest'; // 当前世界同步镜像（防 IndexedDB 异步事务在进程被杀时丢失）

  let backend = 'idb';
  let dbPromise = null;
  let memFallback = null; // 极少数环境 IndexedDB 和 localStorage 都不可用时的内存存储

  function hasIDB() { try { return typeof indexedDB !== 'undefined' && indexedDB; } catch (e) { return false; } }
  function hasLS() { try { localStorage.setItem('__ms_t', '1'); localStorage.removeItem('__ms_t'); return true; } catch (e) { return false; } }
  if (!hasIDB()) backend = hasLS() ? 'local' : 'memory';

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      let req;
      try { req = indexedDB.open(DB_NAME, 1); } catch (e) { reject(e); return; }
      req.onupgradeneeded = function () {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('IndexedDB 打开失败')); };
    }).catch(function (e) {
      backend = hasLS() ? 'local' : 'memory';
      return null;
    });
    return dbPromise;
  }

  function idbTx(mode) {
    return openDB().then(function (db) {
      if (!db) return null;
      return db.transaction(STORE, mode).objectStore(STORE);
    });
  }
  function reqP(req) {
    return new Promise(function (resolve, reject) {
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  /* ---- localStorage / memory 辅助 ---- */
  function lsAll() {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function lsWrite(obj) {
    try { localStorage.setItem(LS_KEY, JSON.stringify(obj)); }
    catch (e) { memFallback = obj; backend = 'memory'; }
  }
  function memAll() { if (!memFallback) memFallback = {}; return memFallback; }

  function summaryOf(w) {
    let tv = 0;
    try { tv = MS.World.totalValue(w); } catch (e) {}
    return {
      id: w.id, name: w.name, market: w.market, mode: w.mode, seed: w.seed,
      tick: w.tick, tradeTick: w.tradeTick, createdAt: w.createdAt || 0, updatedAt: w.updatedAt || Date.now(),
      totalValue: tv, initialCapital: w.player.initialCapital, currency: w.currency,
      stocks: w.stocks ? w.stocks.length : 0, agents: w.agents ? w.agents.length : 0,
      dataSource: w.dataSource ? w.dataSource.label : '',
      xp: w.meta ? w.meta.xp || 0 : 0,
      tickValue: tv,
    };
  }

  /* 同步写入当前世界镜像到 localStorage：即使 IndexedDB 异步事务未落盘就被杀进程，也能恢复最新进度。
     少量多次、单世界不超过 ~4MB；写失败（配额/隐私模式/Node 环境）静默忽略。 */
  function mirrorSync(world) {
    if (!world || !world.id) return false;
    try {
      if (typeof localStorage === 'undefined') return false;
      const payload = MS.World.serialize(world);
      payload.updatedAt = Date.now();
      payload._summary = summaryOf(world);
      const body = JSON.stringify(payload);
      if (body.length > 4 * 1024 * 1024) return false;
      localStorage.setItem(LS_MIRROR, body);
      localStorage.setItem(LS_CURRENT, world.id);
      return true;
    } catch (e) { return false; }
  }
  function readMirror(id) {
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(LS_MIRROR);
      if (!raw) return null;
      const p = JSON.parse(raw);
      if (!p || !p.id) return null;
      if (id && p.id !== id) return null;
      return p;
    } catch (e) { return null; }
  }
  function clearMirror(id) {
    try {
      if (typeof localStorage === 'undefined') return;
      if (!id) { localStorage.removeItem(LS_MIRROR); return; }
      const m = readMirror();
      if (m && m.id === id) localStorage.removeItem(LS_MIRROR);
    } catch (e) { /* ignore */ }
  }

  async function save(world) {
    if (!world || !world.id) return { ok: false, error: '世界对象无效' };
    world.updatedAt = Date.now();
    // 先同步写一份 localStorage 镜像（在第一个 await 之前完成），保证切后台/杀进程也不丢最新进度
    mirrorSync(world);
    const payload = MS.World.serialize(world);
    payload.updatedAt = world.updatedAt;
    payload._summary = summaryOf(world);
    try {
      if (backend === 'idb') {
        const store = await idbTx('readwrite');
        if (store) { await reqP(store.put(payload)); return { ok: true, backend: 'idb' }; }
      }
      if (backend === 'local') {
        const all = lsAll(); all[payload.id] = payload; lsWrite(all);
        return { ok: true, backend: 'local' };
      }
      const all = memAll(); all[payload.id] = payload;
      return { ok: true, backend: 'memory' };
    } catch (e) {
      try {
        const all = lsAll(); all[payload.id] = payload; lsWrite(all);
        backend = 'local';
        return { ok: true, backend: 'local', warning: 'IndexedDB 写入失败，已降级 localStorage' };
      } catch (e2) {
        const all = memAll(); all[payload.id] = payload;
        backend = 'memory';
        return { ok: true, backend: 'memory', warning: '浏览器存储不可用，仅保存在内存中' };
      }
    }
  }

  async function list() {
    try {
      let rows = [];
      if (backend === 'idb') {
        const store = await idbTx('readonly');
        if (store) {
          const all = await reqP(store.getAll());
          rows = (all || []).map(function (p) { return p._summary || summaryOf(p); });
        }
      } else if (backend === 'local') {
        const all = lsAll();
        rows = Object.keys(all).map(function (k) { return all[k]._summary || summaryOf(all[k]); });
      } else {
        const all = memAll();
        rows = Object.keys(all).map(function (k) { return all[k]._summary || summaryOf(all[k]); });
      }
      // 合并同步镜像：IndexedDB 尚未落盘或为空时，仍能在列表中看到最近的世界
      const m = readMirror();
      if (m) {
        const ms = m._summary || summaryOf(m);
        const idx = rows.findIndex(function (r) { return r.id === ms.id; });
        if (idx < 0) rows.push(ms);
        else if ((ms.updatedAt || 0) > (rows[idx].updatedAt || 0)) rows[idx] = ms;
      }
      return rows.sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
    } catch (e) { return []; }
  }

  async function load(id) {
    try {
      let payload = null;
      if (backend === 'idb') {
        const store = await idbTx('readonly');
        if (store) payload = await reqP(store.get(id));
      } else if (backend === 'local') payload = lsAll()[id] || null;
      else payload = memAll()[id] || null;
      // 读取失败或主存落后时用同步镜像（进程被杀前最后一次同步写入）兜底
      if (backend !== 'memory') {
        const m = readMirror(id);
        if (m && (!payload || (m.updatedAt || 0) > (payload.updatedAt || 0))) payload = m;
      }
      if (!payload) return { ok: false, error: '存档不存在' };
      const w = MS.World.revive(payload);
      if (!w) return { ok: false, error: '存档损坏或格式不兼容' };
      delete w._summary;
      return { ok: true, world: w };
    } catch (e) { return { ok: false, error: '读取失败：' + (e.message || e) }; }
  }

  async function remove(id) {
    try {
      clearMirror(id);
      if (backend === 'idb') {
        const store = await idbTx('readwrite');
        if (store) { await reqP(store.delete(id)); return { ok: true }; }
      }
      if (backend === 'local') { const all = lsAll(); delete all[id]; lsWrite(all); return { ok: true }; }
      const all = memAll(); delete all[id]; return { ok: true };
    } catch (e) { return { ok: false, error: e.message || String(e) }; }
  }

  async function clearAll() {
    try {
      clearMirror();
      if (backend === 'idb') {
        const store = await idbTx('readwrite');
        if (store) { await reqP(store.clear()); return { ok: true }; }
      }
      if (backend === 'local') { lsWrite({}); return { ok: true }; }
      memFallback = {}; return { ok: true };
    } catch (e) { return { ok: false, error: e.message || String(e) }; }
  }

  /* 记住当前打开的世界 id */
  function setCurrent(id) { try { if (hasLS()) localStorage.setItem(LS_CURRENT, id || ''); } catch (e) {} }
  function getCurrent() { try { return hasLS() ? localStorage.getItem(LS_CURRENT) || '' : ''; } catch (e) { return ''; } }

  function backendName() {
    if (backend === 'idb') return 'IndexedDB';
    if (backend === 'local') return 'localStorage（降级）';
    return '内存（无持久化）';
  }
  async function ensureIdb() { await openDB(); return backendName(); }

  MS.Store = { save, list, load, remove, clearAll, setCurrent, getCurrent, backendName, ensureIdb, summaryOf, mirrorSync, readMirror };
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : globalThis));
if (typeof module !== 'undefined' && module.exports) module.exports = (typeof window !== 'undefined' ? window : globalThis).MS;
