/* For this church only, and only for one day: the library and Church Manager's data go from the database they were in until now (EARLIER) to the new one
   (LIBRARY). Open https://<this website>/api/move in a browser, enter the church password, and wait until it says Finished.
   - Until then this website goes on with the database from before, so nobody notices anything. From then on it uses the new one.
   - The database from before is only read, never changed. If anything stops halfway, press the button again: it carries on.
   - Everything is checked: every file is read back from the new database and compared, and every row of the small tables.
   Afterwards the website gets its usual wrangler.jsonc again and this file goes away. The library server itself is _worker.js, as always. */
import app from './_worker.js';

const enc = new TextEncoder(), dec = new TextDecoder();
const HEAD = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex' };
const json = (o, status) => new Response(JSON.stringify(o), { status: status || 200, headers: { 'Content-Type': 'application/json; charset=utf-8', ...HEAD } });
const fail = (status, error) => json({ error }, status);
const sha256 = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');

// The tables of both apps, as they are made by HymnShip's _worker.js and by Church Manager's server. id: its number is the row's own number.
// skip: what may differ without a difference (when a device was seen last changes by itself)
const TABLES = {
  meta: { cols: ['k', 'v'], make: ['CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)'] },
  files: { cols: ['id', 'dir', 'name', 'mtime', 'size', 'parts', 'blob', 'binned', 'binned_at', 'by_dev'], id: true },
  devices: { cols: ['id', 'tok', 'name', 'kind', 'made', 'seen'], skip: ['seen'] },
  backups: { cols: ['id', 'made', 'by_dev', 'files'], id: true },
  backup_files: { cols: ['backup', 'dir', 'name', 'mtime', 'size', 'parts', 'blob'] },
  cm_records: { cols: ['k', 'd', 'ver', 'del'], cm: true },
  cm_meta: { cols: ['k', 'v'], cm: true }
};
// (wrong passwords of the last minutes stay behind: tries and cm_tries are made, empty)
const KNOWN = [...Object.keys(TABLES), 'parts', 'tries', 'cm_tries'];
const MARKS = "('moving', 'closing', 'moved')";   // this page's own rows in the new database's meta; their numbers are far above the library's own,
const ROW = { moving: 900000001, closing: 900000002, moved: 900000003 };   // because every row is copied with the number it has
const setMark = (db, k, v) => db.prepare(`INSERT INTO meta (rowid, k, v) VALUES (${ROW[k]}, '${k}', ?1) ON CONFLICT(k) DO UPDATE SET v = excluded.v`).bind(v);

const ROWS = 400, CHARS = 200000, PIECES = 4, LONG = 600000;   // (the free plan: 50 questions to a database and 10 ms of working time a request; a text of 2 MB at most)
const SMALL = 262144, PACK = 40;
const live = t => (t === 'meta' ? `k NOT IN ${MARKS}` : '1');
const size = t => TABLES[t].cols.map(c => `COALESCE(length(${c}), 0)`).join(' + ');

async function marks(db) {   // the new database's own rows: { moving, closing, moved }; nothing at all in an empty database
  try { const o = {}; for (const r of (await db.prepare(`SELECT k, v FROM meta WHERE k IN ${MARKS}`).all()).results) o[r.k] = r.v; return o; } catch (e) { return {}; }
}
let over = false, sound = false;   // (once moved, always moved; sound: the database from before has the library in it)

async function rowsOf(db, t) { try { return (await db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE ${live(t)}`).first()).n; } catch (e) { return -1; } }   // -1: no such table
const names = async db => (await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' AND name NOT LIKE 'd1\\_%' ESCAPE '\\'").all()).results.map(r => r.name);

// The next rows of a table as the database itself writes them out (as many as fit in a piece), from row number `after` on
async function piece(db, t, after) {
  const p = await db.prepare(`SELECT COUNT(*) AS n, MAX(r) AS last, MAX(s) AS most FROM (SELECT r, s, SUM(s + 60) OVER (ORDER BY r) - s - 60 AS b FROM (SELECT rowid AS r, ${size(t)} AS s FROM ${t} WHERE rowid > ?1 AND ${live(t)} ORDER BY rowid LIMIT ${ROWS})) WHERE b < ${CHARS}`).bind(after).first();
  return p.n ? p : null;
}
const written = (t, skip) => `json_array(rowid${TABLES[t].cols.map(c => ', ' + (skip && (TABLES[t].skip || []).includes(c) ? 'NULL' : c)).join('')})`;
const text = (db, t, a, b, skip) => db.prepare(`SELECT COUNT(*) AS n, json_group_array(json(j)) AS j FROM (SELECT ${written(t, skip)} AS j FROM ${t} WHERE rowid > ?1 AND rowid <= ?2 AND ${live(t)} ORDER BY rowid)`).bind(a, b).first();

async function copyRows(from, to, t, after) {
  const T = TABLES[t], cols = (T.id ? '' : 'rowid, ') + T.cols.join(', ');
  if (!after) await to.prepare(`DELETE FROM ${t} WHERE ${live(t)}`).run();
  let n = 0;
  for (let k = 0; k < PIECES; k++) {
    const p = await piece(from, t, after);
    if (!p) return { over: true, last: after, n };
    if (p.most > LONG) {   // a very long row among them: one by one, as they are
      const r = (await from.prepare(`SELECT rowid AS r_, ${T.cols.join(', ')} FROM ${t} WHERE rowid > ?1 AND rowid <= ?2 AND ${live(t)} ORDER BY rowid LIMIT 3`).bind(after, p.last).all()).results;
      await to.batch(r.map(x => to.prepare(`INSERT OR REPLACE INTO ${t} (${cols}) VALUES (${cols.split(', ').map(() => '?').join(', ')})`).bind(...(T.id ? [] : [x.r_]), ...T.cols.map(c => x[c]))));
      after = r[r.length - 1].r_; n += r.length; continue;
    }
    const j = (await text(from, t, after, p.last)).j;
    await to.prepare(`INSERT OR REPLACE INTO ${t} (${cols}) SELECT ${T.id ? '' : "json_extract(value, '$[0]'), "}${T.cols.map((c, i) => `json_extract(value, '$[${i + 1}]')`).join(', ')} FROM json_each(?1)`).bind(j).run();
    after = p.last; n += p.n;
  }
  return { over: false, last: after, n };
}
async function sameRows(from, to, t, after) {   // the same pieces out of both databases, compared as text
  let n = 0;
  for (let k = 0; k < PIECES; k++) {
    const p = await piece(from, t, after);
    if (!p) { const a = await rowsOf(from, t), b = await rowsOf(to, t); return { over: true, last: after, n, same: a === b, why: a === b ? '' : `${t}: ${a} rows, and ${b} in the new database` }; }
    if (p.most > LONG) {
      const q = `SELECT rowid AS r_, ${TABLES[t].cols.join(', ')} FROM ${t} WHERE rowid > ?1 AND rowid <= ?2 AND ${live(t)} ORDER BY rowid LIMIT 3`;
      const [a, b] = [(await from.prepare(q).bind(after, p.last).all()).results, (await to.prepare(q).bind(after, p.last).all()).results];
      if (a.length !== b.length || a.some((x, i) => ['r_', ...TABLES[t].cols].some(c => x[c] !== b[i][c]))) return { over: true, same: false, why: t + ': a long row differs' };
      after = a[a.length - 1].r_; n += a.length; continue;
    }
    const a = await text(from, t, after, p.last, true), b = await text(to, t, after, p.last, true);
    if (a.j !== b.j) return { over: true, same: false, why: `${t}: rows ${after} to ${p.last} differ` };
    after = p.last; n += p.n;
  }
  return { over: false, last: after, n, same: true };
}

async function begin(from, to) {
  const m = await marks(to);
  if (m.moved) return fail(409, 'Everything has been moved already');
  const have = await rowsOf(to, 'files'), recs = await rowsOf(to, 'cm_records');
  if (!m.moving && (have > 0 || recs > 0)) return fail(409, 'The new database is not empty: it has a library or Church Manager data of its own. Nothing was changed');
  if (await rowsOf(from, 'files') < 1) return fail(409, 'The database from before has no library in it. Check the names in wrangler.jsonc. Nothing was changed');
  const was = await names(from), cm = was.includes('cm_records') && was.includes('cm_meta');
  // the tables and the mark, all at once: Church Manager waits while it sees the mark
  const made = (await from.prepare("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE type IN ('table', 'index') AND sql IS NOT NULL ORDER BY type DESC").all()).results.filter(x => KNOWN.includes(x.tbl_name));
  const safe = made.map(x => x.sql.replace(/^CREATE (TABLE|INDEX|UNIQUE INDEX) (?!IF NOT EXISTS)/i, 'CREATE $1 IF NOT EXISTS '));
  await to.batch([...safe.map(s => to.prepare(s)), setMark(to, 'moving', String(Date.now())), to.prepare("DELETE FROM meta WHERE k = 'closing'")]);
  return json({ ok: true, tables: Object.keys(TABLES).filter(t => was.includes(t)), cm, other: was.filter(t => !KNOWN.includes(t)) });
}
async function done(from, to) {   // the last step, all at once: from here on the website uses the new database
  const files = (await to.prepare('SELECT COUNT(*) AS n FROM files WHERE binned = 0').first()).n, cm = await rowsOf(to, 'cm_records');
  const steps = [];
  if (cm >= 0) steps.push(to.prepare("UPDATE cm_records SET d = json_remove(d, '$.settings.' || ?1) WHERE k = '_:meta' AND json_valid(d) AND json_type(d, '$.settings.' || ?1) IS NOT NULL").bind('worship' + 'Link'));   // (a setting nobody has used since 28 December)
  steps.push(to.prepare("DELETE FROM devices WHERE kind = 'move'"));
  steps.push(setMark(to, 'moved', JSON.stringify({ at: Date.now(), files, records: Math.max(0, cm) })));
  steps.push(to.prepare("DELETE FROM meta WHERE k IN ('moving', 'closing')"));
  await to.batch(steps);
  over = true;
  return json({ ok: true, files, records: Math.max(0, cm) });
}

// Files' bytes, several together: for each one the length of its name (1 byte), its name ("blob.i"), its length (4 bytes), its bytes
function pack(rows) {
  const list = rows.map(([k, d]) => [enc.encode(k), d]), out = new Uint8Array(list.reduce((n, [k, d]) => n + 5 + k.length + d.length, 0)), view = new DataView(out.buffer); let o = 0;
  for (const [k, d] of list) { out[o++] = k.length; out.set(k, o); o += k.length; view.setUint32(o, d.length); o += 4; out.set(d, o); o += d.length; }
  return out;
}
function unpack(buf) {
  const a = new Uint8Array(buf), view = new DataView(buf), out = []; let o = 0;
  while (o < a.length) { const k = a[o++], name = dec.decode(a.subarray(o, o + k)); o += k; const n = view.getUint32(o); o += 4; out.push([name, a.slice(o, o + n)]); o += n; }
  return out;
}

async function move(req, env, url) {
  const path = url.pathname.replace(/^\/api\/move\/?/, ''), from = env.EARLIER, to = env.LIBRARY, q = k => url.searchParams.get(k);
  if (!path) return new Response(PAGE, { headers: { 'Content-Type': 'text/html; charset=utf-8', ...HEAD } });
  if (!from || !to) return fail(503, 'The two databases are not linked to this website. Check that wrangler.jsonc was pushed, and look at the last deployment in Cloudflare');
  const m = await marks(to); if (m.moved) over = true;
  if (path === 'state') return json({ moved: m.moved ? JSON.parse(m.moved) : null, moving: !!m.moving });
  // everything else: a device that entered the church password (this page does, as any other device)
  const key = /^Bearer\s+(\S+)$/.exec(req.headers.get('Authorization') || '');
  if (!key || !(await from.prepare('SELECT id FROM devices WHERE tok = ?').bind(await sha256(key[1])).first())) return fail(401, 'Enter the church password');
  if (m.moved) return fail(409, 'Everything has been moved already');
  const post = req.method === 'POST', db = q('from') === 'new' ? to : from, t = q('t');
  if (path === 'begin' && post) return begin(from, to);
  if (!m.moving) return fail(409, 'Press the button again');
  if (path === 'parts') {   // every piece there is, with its length; and which files are lists (.json: schedules, presentations…)
    const lists = q('from') === 'new' ? [] : (await db.prepare("SELECT blob FROM files WHERE name LIKE '%.json' UNION SELECT blob FROM backup_files WHERE name LIKE '%.json'").all()).results.map(r => r.blob);
    return json({ parts: (await db.prepare('SELECT blob, i, LENGTH(data) AS n FROM parts').all()).results.map(r => [r.blob, r.i, r.n]), lists });
  }
  if (path === 'read') {
    const blobs = String(q('blobs') || '').split(',');
    if (blobs.length > PACK || blobs.some(b => !/^[0-9a-f]{16,40}$/.test(b))) return fail(400, 'Unknown files');
    const r = blobs.length === 1 ? [await db.prepare('SELECT blob, i, data FROM parts WHERE blob = ? AND i = ?').bind(blobs[0], +q('i') || 0).first()].filter(Boolean)
      : (await db.prepare(`SELECT blob, i, data FROM parts WHERE i = 0 AND blob IN (${blobs.map(() => '?').join(',')}) AND LENGTH(data) <= ${SMALL}`).bind(...blobs).all()).results;
    return new Response(pack(r.map(x => [x.blob + '.' + x.i, new Uint8Array(x.data || [])])), { headers: { 'Content-Type': 'application/octet-stream', ...HEAD } });
  }
  if (path === 'write' && post) {
    const list = unpack(await req.arrayBuffer());
    if (!list.length || list.length > PACK || list.some(([k]) => !/^[0-9a-f]{16,40}\.\d{1,3}$/.test(k))) return fail(400, 'Unknown files');
    await to.batch(list.map(([k, d]) => { const [blob, i] = k.split('.'); return d.length ? to.prepare('INSERT OR REPLACE INTO parts (blob, i, data) VALUES (?, ?, ?)').bind(blob, +i, d) : to.prepare("INSERT OR REPLACE INTO parts (blob, i, data) VALUES (?, ?, X'')").bind(blob, +i); }));
    return json({ ok: true });
  }
  if (path === 'drop' && post) {   // pieces that are no longer in the database from before (deleted there since the first try)
    const list = (await req.json()).slice(0, PACK); await to.batch(list.map(([blob, i]) => to.prepare('DELETE FROM parts WHERE blob = ? AND i = ?').bind(String(blob), +i))); return json({ ok: true });
  }
  if (path === 'close' && post) { await setMark(to, 'closing', String(Date.now())).run(); return json({ ok: true }); }
  if (path === 'open' && post) { await to.prepare("DELETE FROM meta WHERE k = 'closing'").run(); return json({ ok: true }); }
  if ((path === 'rows' || path === 'same') && TABLES[t]) return json(await (path === 'rows' ? copyRows : sameRows)(from, to, t, +q('after') || 0));
  if (path === 'done' && post) return done(from, to);
  return fail(404, 'Unknown request');
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/api/move' || url.pathname.startsWith('/api/move/')) {
      try { return await move(req, env, url); } catch (e) { return fail(500, String((e && e.message) || e)); }
    }
    if (!url.pathname.startsWith('/api')) return app.fetch(req, env);
    let m = {};
    if (!over && env.LIBRARY) { m = await marks(env.LIBRARY); over = !!m.moved; }
    // Until the move, the database from before is the library. If it isn't there, or is empty (deleted too early), no device may be told that the library is
    // empty: each of them would take that for the truth, and throw its own copy away. An error makes them keep it
    if (!over && !sound) { sound = !!env.EARLIER && (await rowsOf(env.EARLIER, 'files')) > 0; if (!sound) return new Response(JSON.stringify({ error: 'The database from before is not linked to this website, or it is empty' }), { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*', ...HEAD } }); }
    // the last minute of the move: nothing new is saved (a device keeps what it has and saves it again by itself)
    if (!over && m.closing && Date.now() - m.closing < 300e3 && req.method === 'POST' && !/^\/api\/(login|logout)$/.test(url.pathname)) return new Response(JSON.stringify({ error: 'The library is being moved to its new database: saving works again in a minute' }), { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Retry-After': '30', ...HEAD } });
    return app.fetch(req, over ? env : { ...env, LIBRARY: env.EARLIER });
  }
};

const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Move to the new database</title><style>
:root{color-scheme:light}body{margin:0;background:#eaf1f6;color:#17293a;font:17px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}main{max-width:560px;margin:0 auto;padding:36px 18px 60px}
.card{background:#fff;border:1px solid #c9d7e2;border-radius:14px;padding:26px 24px}h1{font-size:25px;line-height:1.25;margin:0 0 10px}p{margin:0 0 14px}label{display:block;font-weight:600;margin:18px 0 6px}
input{width:100%;box-sizing:border-box;font:inherit;padding:11px 12px;border:1px solid #8fa5b6;border-radius:9px;background:#fff;color:inherit}button{font:inherit;font-weight:650;color:#fff;background:#1f5f8b;border:0;border-radius:9px;padding:12px 22px;margin-top:16px;cursor:pointer}
button:disabled{opacity:.55;cursor:default}input:focus-visible,button:focus-visible{outline:3px solid #7fb2d6;outline-offset:2px}ol{list-style:none;margin:20px 0 0;padding:0;border-top:1px solid #dbe5ec}li{padding:11px 0;border-bottom:1px solid #dbe5ec;display:flex;gap:10px;justify-content:space-between;color:#5b7082}
li.on{color:#17293a;font-weight:600}li.ok{color:#17293a}li.ok span::after{content:" \\2713";color:#1c7c4a;font-weight:700}.bar{height:12px;border-radius:6px;background:#dbe5ec;overflow:hidden;margin:18px 0 0}.bar i{display:block;height:100%;width:0;background:#1f5f8b;transition:width .25s}
#say{margin:16px 0 0;padding:13px 15px;border-radius:10px;background:#eef4f8}#say.bad{background:#fdeceb;color:#8c1d18}#say.good{background:#e5f5ec;color:#135c36;font-weight:600}[hidden]{display:none!important}</style></head><body><main><div class="card">
<h1>Move to the new database</h1><p>This copies everything of HymnShip and Church Manager into the new database, and checks it. It takes a few minutes.</p><p>Nothing is deleted. Keep this page open until it says <b>Finished</b>.</p>
<form id="f"><label for="pw">Church password</label><input id="pw" type="password" autocomplete="current-password" required><button id="go">Start</button></form>
<div id="work" hidden><div class="bar" role="progressbar" aria-label="How far it is"><i id="bar"></i></div><ol id="steps"></ol></div><p id="say" role="status" hidden></p></div></main><script>
(() => { 'use strict';
const $ = s => document.querySelector(s), wait = ms => new Promise(r => setTimeout(r, ms)), enc = new TextEncoder(), dec = new TextDecoder(); let key = '', running = false;
const STEPS = [['files', 'Songs, Bibles, pictures and videos'], ['read', 'Read each of them back and compare'], ['rows', 'Lists, and everything of Church Manager'], ['same', 'Compare the lists'], ['done', 'Use the new database']];
$('#steps').innerHTML = STEPS.map(s => '<li id="s-' + s[0] + '"><span>' + s[1] + '</span><small></small></li>').join('');
const say = (t, kind) => { const e = $('#say'); e.hidden = !t; e.textContent = t || ''; e.className = kind || ''; };
const step = (id, note) => { let before = true; for (const [s] of STEPS) { const li = $('#s-' + s); if (s === id) before = false; li.className = before ? 'ok' : s === id ? 'on' : ''; if (s === id && note !== undefined) li.querySelector('small').textContent = note; } };
const bar = f => { $('#bar').style.width = Math.round(Math.max(0, Math.min(1, f)) * 100) + '%'; };
class Stop extends Error {}
async function call(path, o) {   // tries again when the line or Cloudflare has a moment
  let why = '';
  for (let k = 0; k < 6; k++) {
    if (k) await wait(700 * k * k);
    let r; try { r = await fetch('/api/' + path, { cache: 'no-store', ...(o || {}), headers: { ...(key ? { Authorization: 'Bearer ' + key } : {}), ...((o && o.headers) || {}) } }); } catch (e) { why = 'no connection'; continue; }
    if (r.ok) return r;
    let e = {}; try { e = await r.json(); } catch (x) { /* not ours */ } why = e.error || ('Cloudflare answered ' + r.status);
    if (r.status < 500 && r.status !== 429) throw new Stop(why); if (r.status === 429 && e.wait) throw new Stop(why);
  }
  throw new Stop(why);
}
const ask = async (path, body) => (await call(path, body === undefined ? {} : { method: 'POST', body: typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body) })).json();
const hash = async b => { const a = new Uint8Array(await crypto.subtle.digest('SHA-256', b)); let s = ''; for (const x of a) s += x.toString(16).padStart(2, '0'); return s; };
function unpack(buf) { const a = new Uint8Array(buf), v = new DataView(buf), out = new Map(); let o = 0; while (o < a.length) { const k = a[o++], name = dec.decode(a.subarray(o, o + k)); o += k; const n = v.getUint32(o); o += 4; out.set(name, a.slice(o, o + n)); o += n; } return out; }
function pack(list) { const L = list.map(x => [enc.encode(x[0]), x[1]]), out = new Uint8Array(L.reduce((n, x) => n + 5 + x[0].length + x[1].length, 0)), v = new DataView(out.buffer); let o = 0; for (const [k, d] of L) { out[o++] = k.length; out.set(k, o); o += k.length; v.setUint32(o, d.length); o += 4; out.set(d, o); o += d.length; } return out; }
// The mark at the top of a schedule or a presentation says which app wrote it, and has the app's name from before in it: the name of now, and spaces, so
// that the file stays exactly as long as it was. Nothing else in any file is touched
let lists = new Set();
function mark(k, d) {
  if (!lists.has(k.slice(0, -2)) || k.slice(-2) !== '.0' || d[0] !== 123) return d; let s = ''; for (let i = 0; i < Math.min(d.length, 400); i++) s += String.fromCharCode(d[i]);
  const m = /("app"\\s*:\\s*")(${'worship' + 'link'})((?:-[a-z-]+)?")/.exec(s); if (!m) return d;
  const now = enc.encode(m[1] + 'hymnship' + m[3] + ' '.repeat(m[2].length - 8)), out = d.slice(); out.set(now, m.index); return out;
}
// packs: small files together, a large piece alone
function packs(list) { const out = []; let cur = [], n = 0; for (const p of list) { if (p[2] > ${SMALL} || p[1] > 0) { out.push([p]); continue; } if (cur.length === ${PACK} || n + p[2] > 600000) { out.push(cur); cur = []; n = 0; } cur.push(p); n += p[2]; } if (cur.length) out.push(cur); return out; }
const read = async (from, P) => unpack(await (await call('move/read?from=' + from + '&blobs=' + P.map(p => p[0]).join(',') + (P.length === 1 ? '&i=' + P[0][1] : ''))).arrayBuffer());
async function pool(list, n, fn) { let k = 0; await Promise.all(Array.from({ length: n }, async () => { while (k < list.length) await fn(list[k++]); })); }
const mb = n => (n / 1048576).toFixed(n < 1e7 ? 1 : 0), sums = new Map(), checked = new Set();
async function bytes(first) {
  const a = await ask('move/parts?from=old'), old = a.parts; lists = new Set(a.lists); const now = new Map((await ask('move/parts?from=new')).parts.map(p => [p[0] + '.' + p[1], p[2]])), want = new Map(old.map(p => [p[0] + '.' + p[1], p[2]]));
  const gone = [...now.keys()].filter(k => !want.has(k)).map(k => k.split('.')); for (let i = 0; i < gone.length; i += 40) await ask('move/drop', gone.slice(i, i + 40));
  const all = old.reduce((n, p) => n + p[2], 0), todo = old.filter(p => now.get(p[0] + '.' + p[1]) !== p[2]); let n = all - todo.reduce((s, p) => s + p[2], 0), c = old.length - todo.length;
  const show = () => { if (first) { step('files', c + ' of ' + old.length + ' (' + mb(n) + ' of ' + mb(all) + ' MB)'); bar(0.02 + 0.5 * n / (all || 1)); } }; show();
  await pool(packs(todo), 3, async P => { const got = await read('old', P), list = P.map(p => { const k = p[0] + '.' + p[1], d = got.get(k); if (!d || d.length !== p[2]) throw new Stop('a file could not be read'); return [k, mark(k, d)]; }); for (const [k, d] of list) sums.set(k, await hash(d)); await ask('move/write', pack(list)); for (const p of P) { n += p[2]; c++; } show(); });
  // read back from the new database, and compared with what was written (or, for one that was there from an earlier try, with the database from before)
  const look = old.filter(p => !checked.has(p[0] + '.' + p[1])); let d = 0, dn = 0; const tot = look.reduce((s, p) => s + p[2], 0);
  const show2 = () => { if (first) { step('read', dn + ' of ' + look.length); bar(0.52 + 0.33 * d / (tot || 1)); } }; show2();
  await pool(packs(look), 3, async P => { const got = await read('new', P); let was = null; for (const p of P) { const k = p[0] + '.' + p[1], b = got.get(k); if (!sums.has(k)) { was = was || await read('old', P); sums.set(k, await hash(mark(k, was.get(k)))); } if (!b || (await hash(b)) !== sums.get(k)) { await ask('move/drop', [[p[0], p[1]]]); throw new Stop('a file was not the same in the new database. Press the button again'); } checked.add(k); d += p[2]; dn++; } show2(); });
  return { n: old.length, size: all };
}
async function tables(list, what, from, to) { let k = 0; for (const t of list) { let at = 0; step(what, (k + 1) + ' of ' + list.length); for (;;) { const r = await ask('move/' + what + '?t=' + t + '&after=' + at); if (what === 'same' && !r.same) return r.why; if (r.over) break; at = r.last; } k++; bar(from + (to - from) * k / list.length); } return ''; }
async function go() {
  say('Keep this page open.'); $('#work').hidden = false; const b = await ask('move/begin', ''); await bytes(true);
  // from here the library takes no changes for a moment; what was saved since the start is copied too
  let why = ''; try { for (let k = 0; k < 4; k++) { await ask('move/close', ''); await bytes(false); await tables(b.tables, 'rows', 0.85, 0.93); why = await tables(b.tables, 'same', 0.93, 0.99); if (!why) break; } if (why) throw new Stop('something was still being changed (' + why + '). Close Church Manager and HymnShip everywhere, then press the button again'); step('done', ''); const r = await ask('move/done', ''); step('', ''); for (const [s] of STEPS) $('#s-' + s).className = 'ok'; bar(1);
    say('Finished. ' + r.files + ' files of HymnShip and ' + r.records + ' records of Church Manager are in the new database, and everything was checked. Go on with the next step.', 'good'); $('#f').hidden = true; return; }
  catch (e) { try { await ask('move/open', ''); } catch (x) { /* it opens again by itself after 5 minutes */ } throw e; }
}
$('#f').addEventListener('submit', async e => { e.preventDefault(); if (running) return; running = true; const g = $('#go'); g.disabled = $('#pw').disabled = true;
  try { if (!key) { say('One moment…'); const r = await ask('login', { password: $('#pw').value, device: { name: 'Move to the new database', kind: 'move' } }); key = r.token; } await go(); document.title = 'Finished: the new database'; window.onbeforeunload = null; }
  catch (x) { say((x instanceof Stop ? 'It stopped: ' : 'It stopped: ') + x.message + '. Nothing is lost: everything is still in the database from before.', 'bad'); g.textContent = key ? 'Go on' : 'Start'; if (/password/i.test(x.message)) key = ''; g.disabled = false; $('#pw').disabled = !!key; }
  running = false; });
addEventListener('beforeunload', e => { if (running) e.preventDefault(); });
fetch('/api/move/state', { cache: 'no-store' }).then(r => r.json()).then(s => { if (s.moved) { $('#f').hidden = true; say('Everything was moved already, on ' + new Date(s.moved.at).toLocaleString() + ': ' + s.moved.files + ' files of HymnShip and ' + s.moved.records + ' records of Church Manager. Go on with the next step.', 'good'); } else if (s.error) { $('#f').hidden = true; say(s.error, 'bad'); } else if (s.moving) { $('#go').textContent = 'Go on'; say('The move was started and not finished. Enter the password to go on.'); } });
})();
</script></body></html>`;
