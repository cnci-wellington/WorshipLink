/* Persistent storage in IndexedDB (falls back to memory if unavailable, e.g. private mode). */
(function () {
  'use strict';
  const DB_NAME = 'worshiplink', VERSION = 3, STORES = ['songs', 'bibles', 'kv', 'biblecache', 'backgrounds'];
  let dbp = null;
  const mem = { songs: new Map(), bibles: new Map(), kv: new Map(), biblecache: new Map(), backgrounds: new Map() };

  function open() {
    if (dbp) return dbp;
    dbp = new Promise(resolve => {
      try {
        const req = indexedDB.open(DB_NAME, VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch (e) { resolve(null); }
    });
    return dbp;
  }

  function tx(store, mode, fn) {
    return open().then(db => new Promise((resolve, reject) => {
      if (!db) { resolve(fn(null)); return; }
      const t = db.transaction(store, mode);
      const s = t.objectStore(store);
      let result;
      Promise.resolve(fn(s)).then(r => { result = r; });
      t.oncomplete = () => resolve(result);
      // (HymnShip 1.0.0: the transaction's own error is still empty at this moment; "nothing" as the reason broke the message about it)
      t.onerror = e => reject(t.error || (e.target && e.target.error) || new Error('Storage failed'));
      t.onabort = () => reject(t.error || new Error('Storage aborted (storage full?)'));
    }));
  }
  /* HymnShip 1.0.0: Safari in a private window has the database, but can't keep a picture or a video in it ("Error preparing Blob/File data to be
     stored in object store"): the library stopped loading there at its first background, without the schedules and the presentations. The bytes and
     the type are kept then, and made into a picture or a video again when they are read. */
  const plainObj = o => !!o && typeof o === 'object' && (Array.isArray(o) || Object.getPrototypeOf(o) === Object.prototype);
  const hasBlob = (o, d = 0) => o instanceof Blob || (d < 3 && plainObj(o) && Object.values(o).some(v => hasBlob(v, d + 1)));
  async function toBytes(o, d = 0) {
    if (o instanceof Blob) return { _bytes: await o.arrayBuffer(), type: o.type };
    if (d >= 3 || !plainObj(o)) return o;
    const out = Array.isArray(o) ? [] : {};
    for (const k of Object.keys(o)) out[k] = await toBytes(o[k], d + 1);
    return out;
  }
  function fromBytes(o, d = 0) {
    if (o && o._bytes instanceof ArrayBuffer) return new Blob([o._bytes], { type: o.type });
    if (d >= 3 || !plainObj(o)) return o;
    const out = Array.isArray(o) ? [] : {};
    for (const k of Object.keys(o)) if (k !== '_asBytes') out[k] = fromBytes(o[k], d + 1);
    return out;
  }
  const back = r => (r && r._asBytes ? fromBytes(r) : r);
  /* HymnShip 1.0.0: a device with no room left. The copies of what the library has online, and small things like the open schedule and the notes, then stay
     in memory while the page is open, and app.js says so once ('cm-store-full'); before, loading stopped at the first picture or Bible that didn't fit,
     and the app stayed empty without a word. Songs and Bibles that are only in this browser (a website without a library) are still an error for whoever saves them. */
  const kept = {};
  for (const s of STORES) kept[s] = new Map();
  const canWait = store => store !== 'songs' && store !== 'bibles';

  const reqP = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

  const Store = {
    async persistent() { return !!(await open()); },   // 1.4.0: false = the copies are only in memory (private mode)
    all(store) {
      return tx(store, 'readonly', s => s ? reqP(s.getAll()) : [...mem[store].values()]).then(l => {
        const k = kept[store];
        l = l.map(back);
        return k.size ? l.filter(o => !k.has(o.id)).concat([...k.values()]) : l;
      });
    },
    keys(store) {
      return tx(store, 'readonly', s => s ? reqP(s.getAllKeys()) : [...mem[store].keys()]).then(l => (kept[store].size ? [...new Set([...l, ...kept[store].keys()])] : l));
    },
    get(store, id) {
      if (kept[store].has(id)) return Promise.resolve(kept[store].get(id));
      return tx(store, 'readonly', s => s ? reqP(s.get(id)) : mem[store].get(id)).then(back);
    },
    async put(store, obj) {
      const write = o => tx(store, 'readwrite', s => { if (s) s.put(o); else mem[store].set(o.id, o); }).then(() => { kept[store].delete(obj.id); });
      let why;
      try { return await write(obj); } catch (e) { why = e; }
      if (hasBlob(obj)) { try { return await write({ ...(await toBytes(obj)), _asBytes: true }); } catch (e) { why = e; } }
      if (!canWait(store)) throw why;
      kept[store].set(obj.id, obj);
      window.dispatchEvent(new CustomEvent('cm-store-full', { detail: why }));
    },
    putMany(store, list) {
      return tx(store, 'readwrite', s => { for (const o of list) { if (s) s.put(o); else mem[store].set(o.id, o); } });
    },
    del(store, id) {
      kept[store].delete(id);
      return tx(store, 'readwrite', s => { if (s) s.delete(id); else mem[store].delete(id); });
    },
    clear(store) {
      kept[store].clear();
      return tx(store, 'readwrite', s => { if (s) s.clear(); else mem[store].clear(); });
    },
    async getKV(id, fallback) { const r = await Store.get('kv', id); return r ? r.value : fallback; },
    setKV(id, value) { return Store.put('kv', { id, value }); }
  };
  window.CMStore = Store;
})();
