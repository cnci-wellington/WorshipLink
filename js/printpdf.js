/* Print schedule (HymnShip 1.0.1, asked for on 2 January 2027): the open schedule as a PDF file, in one of two ways.
     Plain   the words in letters as big as the page allows, one song to a page (A4 upright): to read on a phone or to print. This is Church
             Manager's PDF of the songs (its js/songpdf.js), without the chords.
     Slides  every slide in a box: black letters on white (since 1.0.2; they were white on black, as in Preview, and took much ink), its section in bold
             and its number, one under the other (A4 upright, three big slides to a page or four; since 1.0.3).
   The file is written here, not by the browser's print window: so it is the same in the desktop app and on every phone and computer, and a click
   gives the file itself. The words are real text in the standard PDF font (Helvetica, which every viewer has), so a page is a few kilobytes and stays
   sharp however far it is zoomed. That font has the letters of English, Filipino, Spanish and the like; a macron (Maori) is drawn over its letter
   here, and words in another script are drawn with the device's own fonts and put in as a picture.
   Plain:
     - The letters are as big as fits: up to 28 points (24 looks like a phone's own text once the page fills its screen) and down to 18 (still read
       without zooming). A song that doesn't fit on one page at 18 gets two, again with the biggest letters that fit. Only a very long one goes under
       18 to stay on two, and never under 14; longer still, it takes as many pages as it needs.
     - A line stays whole if letters of 19 or more manage that. A page breaks between two sections where that costs little.
     - The margin is 5 mm: home and office printers can't print closer to the paper's edge than 3 to 5.
   No dependencies. js/app.js (openSchedPrint) gives it what is in the schedule:
     { title, items: [{ n, title, meta, note (of its section), credit, sections: [{ label, lines: [text or { head: text }] }], slides: [see slides()] }] } */
(function () {
  'use strict';
  // A4, in points (72 to the inch)
  const W = 595.28, H = 841.89, M = 14.2, WIDE = W - 2 * M;
  const BIG = 28, ONE = 18, LEAST = 14;
  const INK = '#111111', GREY = '#4F5661', RULE = '#BFC6D1';
  const REG = 1, BOLD = 2, ITAL = 3;

  // ---------- Letters ----------
  // The width of each letter (codes 32 to 255) in thousandths of the letter size, two base-36 digits each
  const WIDTHS = {
    1: "7q7q9vfgfgopij5b9999atg87q997q7qfgfgfgfgfgfgfgfgfgfg7q7qg8g8g8fgs7ijijk2k2ijgzlmk27qdwijfgn5k2lmijlmk2ijgzk2ijq8ijijgz7q7q7qd1fg99fgfgdwfgfg7qfgfg6666dw66n5fgfgfgfg99dw7qfgdwk2dwdwdw9a789ag89qfg9q66fg99rsfgfg99rsij99rs9qgz9q9q666699999qfgrs99rsdw99q89qdwij7q99fgfgfgfg78fg99khaafgg899kh99b4g8999999fgex7q9999a5fgn6n6n6gzijijijijijijrsk2ijijijij7q7q7q7qk2k2lmlmlmlmlmg8lmk2k2k2k2ijijgzfgfgfgfgfgfgopdwfgfgfgfg7q7q7q7qfgfgfgfgfgfgfgg8gzfgfgfgfgdwfgdw",
    2: "7q99d6fgfgopk26m9999atg87q997q7qfgfgfgfgfgfgfgfgfgfg9999g8g8g8gzr3k2k2k2k2ijgzlmk27qfgk2gzn5k2lmijlmk2ijgzk2ijq8ijijgz997q99g8fg99fggzfggzfg99gzgz7q7qfg7qopgzgzgzgzatfg99gzfglmfgfgdwat7satg89qfg9q7qfgdwrsfgfg99rsij99rs9qgz9q9q7q7qdwdw9qfgrs99rsfg99q89qdwij7q99fgfgfgfg7sfg99khaafgg899kh99b4g8999999gzfg7q9999a5fgn6n6n6gzk2k2k2k2k2k2rsk2ijijijij7q7q7q7qk2k2lmlmlmlmlmg8lmk2k2k2k2ijijgzfgfgfgfgfgfgopfgfgfgfgfg7q7q7q7qgzgzgzgzgzgzgzg8gzgzgzgzgzfggzfg"
  };
  function unpack(s) { const out = []; for (let i = 0; i < s.length; i += 2) out.push(parseInt(s.substr(i, 2), 36)); return out; }
  const REGW = unpack(WIDTHS[1]), BOLDW = unpack(WIDTHS[2]);
  const EXTRA = "\u20AC\uFFFF\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u0160\u2039\u0152\uFFFF\u017D\uFFFF\uFFFF\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u0161\u203A\u0153\uFFFF\u017E\u0178";
  const ALIKE = { "\t": 32, "\u00A0": 32, "\u2002": 32, "\u2003": 32, "\u2009": 32, "\u202F": 32, "\u02BB": 145, "\u02BC": 146, "\u2032": 39, "\u2033": 34, "\u2010": 45, "\u2011": 45, "\u2212": 150, "\u266D": 98, "\u266F": 35 };
  const NONE = /[\u200B-\u200F\u2060\uFEFF\u00AD]/;
  // (code 1 is an i without its dot, so a macron can sit on it)
  const MACRON = { "\u0101": 97, "\u0113": 101, "\u012B": 1, "\u014D": 111, "\u016B": 117, "\u0100": 65, "\u0112": 69, "\u012A": 73, "\u014C": 79, "\u016A": 85 };
  // A text as the font's own letters: [{ c: its code, m: a macron over it }], or null when it has a letter the font hasn't
  function shape(text) {
    const out = [];
    const s = String(text == null ? "" : text);
    for (const ch of (s.normalize ? s.normalize("NFC") : s)) {
      const n = ch.codePointAt(0);
      if (NONE.test(ch)) continue;
      if (MACRON[ch]) { out.push({ c: MACRON[ch], m: true }); continue; }
      const c = ALIKE[ch] || (n >= 32 && n < 127 || n > 160 && n < 256 ? n : EXTRA.indexOf(ch) >= 0 ? 128 + EXTRA.indexOf(ch) : 0);
      if (!c) return null;
      out.push({ c: c, m: false });
    }
    return out;
  }
  function wide(c, f) { return c === 1 ? 0.278 : (f === BOLD ? BOLDW : REGW)[c - 32] / 1000; }
  const FONT = '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif';
  let pen = null;
  function canvasFont(f, px) { return (f === ITAL ? "italic " : "") + (f === BOLD ? "700 " : "400 ") + px + "px " + FONT; }
  // A text's width at letter size 1
  let known = new Map();
  function width(text, f) {
    const key = f + "|" + text;
    let w = known.get(key);
    if (w !== undefined) return w;
    const g = shape(text);
    if (g) w = g.reduce(function (n, x) { return n + wide(x.c, f); }, 0);
    else {
      if (!pen) pen = document.createElement("canvas").getContext("2d");
      pen.font = canvasFont(f, 100);
      w = pen.measureText(text).width / 100;
    }
    known.set(key, w);
    return w;
  }

  // ---------- Lines and pages ----------
  /* What goes on a page of its own: { n, title, meta, sections: [{ label, lines: [text or { head: text }] }], credit }
     A row: { h: its height, parts: [{ x, y (its baseline, from the row's top), t, f, z, c }] } */
  // Where a line may go on in the next row: after a space, and between the letters of Chinese and Japanese
  const ABC = "\\u2E80-\\u9FFF\\uF900-\\uFAFF\\uFF00-\\uFFEF";
  const BITS = new RegExp("[" + ABC + "]\\s*|[^\\s" + ABC + "]+\\s*|\\s+", "g");
  const ENDS = new RegExp("[\\s" + ABC + "]$"), STARTS = new RegExp("^[\\s" + ABC + "]");
  function wrapWords(text, f, z, max, lead) {
    const out = [];
    let cur = "";
    const room = function () { return max - (out.length ? lead || 0 : 0) + 0.01; };
    const fits = function (t) { return width(t.replace(/\s+$/, ""), f) * z <= room(); };
    (String(text).trim().replace(/\s+/g, " ").match(BITS) || []).forEach(function (w) {
      if (fits(cur + w)) { cur += w; return; }
      if (cur) { out.push(cur.trim()); cur = ""; }
      // a word wider than the page is cut where it has to be
      while (!fits(w)) {
        const abc = Array.from(w);
        let n = abc.length - 1;
        while (n > 1 && !fits(abc.slice(0, n).join(""))) n--;
        if (n < 1) break;
        out.push(abc.slice(0, n).join("")); w = abc.slice(n).join("");
      }
      cur = w;
    });
    if (cur.trim() || !out.length) out.push(cur.trim());
    return out;
  }
  function plainRows(text, f, z, c, opt) {
    const o = opt || {}, lead = o.lead || 0, h = (o.h || 1.28) * z;
    return wrapWords(text, f, z, WIDE, lead).map(function (t, i) { return { h: h, broken: i > 0, parts: [{ x: i ? lead : 0, y: h * 0.76, t: t, f: f, z: z, c: c }] }; });
  }
  // The page's top: the title, where it stands in the schedule and who it is by, a line
  function headRows(song) {
    const rows = [];
    const title = (song.n ? song.n + ". " : "") + song.title;
    let z = 26;
    while (z > 20 && width(title, BOLD) * z > WIDE) z -= 0.5;
    const lines = wrapWords(title, BOLD, z, WIDE, 0);
    lines.forEach(function (t) { rows.push({ h: z * 1.16, parts: [{ x: 0, y: z * 0.92, t: t, f: BOLD, z: z, c: INK }] }); });
    if (song.meta) plainRows(song.meta, REG, 15, GREY, { h: 1.25 }).forEach(function (r) { rows.push(r); });
    rows.push({ h: 7, parts: [], rule: 4 });
    return rows;
  }
  // The top of a song's next page: small, one line
  function nextHead(song, page, of) {
    const z = 14, no = "Page " + page + " of " + of, at = WIDE - width(no, REG) * z;
    let t = song.title;
    if (width(t, BOLD) * z > at - 12) {
      const abc = Array.from(t);
      while (abc.length > 1 && width(abc.join("") + "\u2026", BOLD) * z > at - 12) abc.pop();
      t = abc.join("").trim() + "\u2026";
    }
    return [{ h: z * 1.2, parts: [{ x: 0, y: z * 0.9, t: t, f: BOLD, z: z, c: GREY }, { x: at, y: z * 0.9, t: no, f: REG, z: z, c: GREY }] }, { h: 6, parts: [], rule: 3 }];
  }
  function tall(rows) { return rows.reduce(function (n, r) { return n + r.h; }, 0); }

  // The song's sections and its end (whose song it is), at letter size z
  function blocks(song, z) {
    const out = song.sections.map(function (s, i) {
      const rows = [];
      if (s.label) rows.push({ h: z * 0.98, label: true, parts: [{ x: 0, y: z * 0.74, t: s.label, f: BOLD, z: z * 0.74, c: GREY }] });
      s.lines.forEach(function (l) {
        const head = typeof l !== "string";   // { head: text }: the heading of a presentation's slide
        plainRows(head ? l.head : l, head ? BOLD : REG, z, INK, { lead: z * 0.9, h: 1.26 }).forEach(function (r) { rows.push(r); });
      });
      return { gap: i ? (s.label ? 0.42 : 0.5) * z : 0.12 * z, rows: rows };
    });
    const end = [];
    if (song.credit) plainRows(song.credit, REG, 9.5, GREY, { h: 1.3 }).forEach(function (r) { end.push(r); });
    if (end.length) out.push({ gap: 7, rows: end, end: true });
    return out;
  }
  // Puts the sections on pages. whole: a section never goes over a page's end (unless it's longer than a page).
  function flow(song, z, whole) {
    const list = blocks(song, z), head = headRows(song), cont = tall(nextHead(song, 1, 1));
    const pages = [[]];
    let y = tall(head), broken = 0, over = false, fresh = true;
    const room = H - 2 * M;
    const turn = function () { pages.push([]); y = cont; fresh = true; };
    list.forEach(function (b) {
      const h = tall(b.rows), all = whole || b.end;
      b.rows.forEach(function (r) {
        if (r.broken && !b.end) broken++;
        r.parts.forEach(function (p) { if (p.x + width(p.t, p.f) * p.z > WIDE + 0.6) over = true; });
      });
      if (all && !fresh && y + b.gap + h > room && h + cont <= room) turn();
      if (!fresh || pages.length === 1) y += b.gap;
      b.rows.forEach(function (r, i) {
        // a heading stays with its first line
        const need = r.h + (r.label && b.rows[i + 1] ? b.rows[i + 1].h : 0);
        if (y + need > room + 0.01 && !fresh) turn();
        pages[pages.length - 1].push({ y: y, r: r });
        y += r.h; fresh = false;
      });
    });
    return { z: z, pages: pages, broken: broken, over: over, head: head };
  }
  // The biggest letters, in steps of half a point, that put the song on so many pages. A way that breaks lines or
  // sections has to be worth its cost. (Bigger letters never fit where smaller ones don't: so the search halves the
  // steps that are left each time, and a phone needs a few tries for a song, not dozens.)
  function biggest(song, count, from, to, ways) {
    let best = null;
    ways.forEach(function (w) {
      const at = function (step) {
        const r = flow(song, from - step / 2, w.whole);
        return r.pages.length <= count && !r.over && (w.wrap || !r.broken) ? r : null;
      };
      // steps down from the biggest: "no" is too big (or not better than what's found already), "yes" fits
      let no = -1, yes = Math.round((from - to) * 2);
      if (best) yes = Math.min(yes, Math.ceil((from - w.cost - best.score) * 2) - 1);
      if (yes < 0) return;
      let r = at(0);
      if (r) yes = 0;
      else {
        if (!yes || !(r = at(yes))) return;
        no = 0;
      }
      while (yes - no > 1) {
        const mid = (yes + no) >> 1, t = at(mid);
        if (t) { yes = mid; r = t; } else no = mid;
      }
      best = { score: r.z - w.cost, r: r };
    });
    return best && best.r;
  }
  function layout(song) {
    const one = biggest(song, 1, BIG, ONE, [{ whole: true, wrap: false, cost: 0 }, { whole: true, wrap: true, cost: 9 }]);
    if (one) return one;
    const ways = [{ whole: true, wrap: false, cost: 0 }, { whole: false, wrap: false, cost: 2.5 }, { whole: true, wrap: true, cost: 9 }, { whole: false, wrap: true, cost: 11 }];
    const any = [{ whole: false, wrap: true, cost: 0 }];
    return biggest(song, 2, BIG, ONE, ways) || biggest(song, 2, ONE - 0.5, LEAST, any) ||
      biggest(song, flow(song, ONE, false).pages.length, BIG, ONE, ways) || biggest(song, 99, ONE - 0.5, 8, any) || flow(song, LEAST, false);
  }

  /* ---------- The file ----------
     A page is filled from its top left corner; what is drawn later lies over what was drawn before. */
  const num = n => String(Math.round(n * 100) / 100);
  const ink = c => [1, 3, 5].map(i => num(parseInt(c.substr(i, 2), 16) / 255)).join(' ');
  const chars = codes => '(' + codes.map(c => (c === 40 || c === 41 || c === 92 ? '\\' + String.fromCharCode(c) : c < 32 || c > 126 ? '\\' + ('00' + c.toString(8)).slice(-3) : String.fromCharCode(c))).join('') + ')';
  function utf16(s) { let h = 'FEFF'; for (let i = 0; i < s.length; i++) h += ('000' + s.charCodeAt(i).toString(16)).slice(-4); return '<' + h.toUpperCase() + '>'; }
  // A line in another script, as a picture: { w, h, data (JPEG), up: how far its top is above the baseline }
  function picture(t, f, z, c, back) {
    const k = 5, cv = document.createElement('canvas'), g = cv.getContext('2d');
    cv.width = Math.ceil((width(t, f) * z + 2) * k); cv.height = Math.ceil(z * 1.35 * k);
    g.fillStyle = back; g.fillRect(0, 0, cv.width, cv.height);
    g.fillStyle = c; g.font = canvasFont(f, z * k); g.textBaseline = 'alphabetic'; g.fillText(t, 0, z * k);
    return { w: cv.width / k, h: cv.height / k, up: z, pw: cv.width, ph: cv.height, data: atob(cv.toDataURL('image/jpeg', 0.92).split(',')[1]) };
  }
  function newFile(title) {
    const objs = [], add = s => { objs.push(s); return objs.length; };
    const cat = add(''), tree = add(''), res = add('');
    // (the letters' widths go along, for a viewer that puts another font in Helvetica's place)
    const fonts = [['Helvetica', REGW, 32, 0, 88], ['Helvetica-Bold', BOLDW, 32, 0, 118], ['Helvetica-Oblique', REGW, 96, -12, 88]].map(n => {
      const d = add('<</Type/FontDescriptor/FontName/' + n[0] + '/Flags ' + n[2] + '/FontBBox[-170 -228 1003 962]/ItalicAngle ' + n[3] + '/Ascent 718/Descent -207/CapHeight 718/StemV ' + n[4] + '>>');
      return add('<</Type/Font/Subtype/Type1/BaseFont/' + n[0] + '/FontDescriptor ' + d + ' 0 R/FirstChar 1/LastChar 255/Widths[278 ' + '0 '.repeat(30) + n[1].join(' ') + ']/Encoding<</Type/Encoding/BaseEncoding/WinAnsiEncoding/Differences[1/dotlessi]>>>>');
    });
    const pages = [], marks = [], pics = []; let now = null;
    const jpeg = p => { pics.push(add('<</Type/XObject/Subtype/Image/Width ' + p.pw + '/Height ' + p.ph + '/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ' + p.data.length + '>>\nstream\n' + p.data + '\nendstream')); return pics.length; };
    const colour = c => { if (now.last !== c) { now.ops.push(ink(c) + ' rg'); now.last = c; } };
    const round = (x, y, w, h, r) => {   // the outline of a box with round corners
      const b = now.h - y - h, k = r * 0.4477, p = (...a) => a.map(num).join(' ');
      return p(x + r, b) + ' m ' + p(x + w - r, b) + ' l ' + p(x + w - k, b, x + w, b + k, x + w, b + r) + ' c ' + p(x + w, b + h - r) + ' l ' + p(x + w, b + h - k, x + w - k, b + h, x + w - r, b + h) + ' c ' +
        p(x + r, b + h) + ' l ' + p(x + k, b + h, x, b + h - k, x, b + h - r) + ' c ' + p(x, b + r) + ' l ' + p(x, b + k, x + k, b, x + r, b) + ' c h';
    };
    const F = {
      page(w, h) { now = { w, h, ops: [], last: '' }; pages.push(now); return now; },
      mark(t) { marks.push({ t, page: pages.length - 1 }); },
      on(i) { now = pages[i]; now.last = ''; }, get count() { return pages.length; },
      // t written from x on, y: its baseline from the page's top, f: the font, z: its size, c: its colour, back: what is behind it
      text(t, x, y, f, z, c, back) {
        const g = shape(t), base = now.h - y;
        if (!g) { const p = picture(t, f, z, c, back || '#FFFFFF'); now.ops.push('q ' + num(p.w) + ' 0 0 ' + num(p.h) + ' ' + num(x) + ' ' + num(base + p.up - p.h) + ' cm /I' + jpeg(p) + ' Do Q'); return; }
        colour(c);
        let s = 'BT /F' + f + ' ' + num(z) + ' Tf 1 0 0 1 ' + num(x) + ' ' + num(base) + ' Tm ' + chars(g.map(q => q.c)) + ' Tj ET';
        // the macrons are drawn as small bars: every viewer has its own idea of where the font's macron belongs
        let at = 0, bars = '';
        for (const q of g) {
          const w = wide(q.c, f);
          if (q.m) { const bw = Math.min(0.31, w * 0.92), up = q.c >= 65 && q.c <= 90 ? 0.785 : 0.6; bars += ' ' + num(x + (at + (w - bw) / 2) * z) + ' ' + num(base + up * z) + ' ' + num(bw * z) + ' ' + num((f === BOLD ? 0.095 : 0.07) * z) + ' re'; }
          at += w;
        }
        if (bars) s = '/Span<</ActualText' + utf16(t) + '>>BDC ' + s + bars + ' f EMC';
        now.ops.push(s);
      },
      line(x1, x2, y) { now.ops.push(ink(RULE) + ' RG 0.8 w ' + num(x1) + ' ' + num(now.h - y) + ' m ' + num(x2) + ' ' + num(now.h - y) + ' l S'); },
      box(x, y, w, h, r, c) { colour(c); now.ops.push(round(x, y, w, h, r) + ' f'); },
      frame(x, y, w, h, r, c, line) { now.ops.push(ink(c) + ' RG ' + num(line) + ' w ' + round(x, y, w, h, r) + ' S'); },
      // a picture (JPEG) that fills a box with round corners
      image(p, x, y, w, h, r) { now.ops.push('q ' + round(x, y, w, h, r) + ' W n ' + num(w) + ' 0 0 ' + num(h) + ' ' + num(x) + ' ' + num(now.h - y - h) + ' cm /I' + jpeg(p) + ' Do Q'); },
      bytes() {
        const ids = pages.map(p => { const body = p.ops.join('\n'), s = add('<</Length ' + body.length + '>>\nstream\n' + body + '\nendstream'); return add('<</Type/Page/Parent ' + tree + ' 0 R/MediaBox[0 0 ' + p.w + ' ' + p.h + ']/Resources ' + res + ' 0 R/Contents ' + s + ' 0 R>>'); });
        objs[res - 1] = '<</Font<<' + fonts.map((id, i) => '/F' + (i + 1) + ' ' + id + ' 0 R').join('') + '>>' + (pics.length ? '/XObject<<' + pics.map((id, i) => '/I' + (i + 1) + ' ' + id + ' 0 R').join('') + '>>' : '') + '>>';
        objs[tree - 1] = '<</Type/Pages/Count ' + ids.length + '/Kids[' + ids.map(id => id + ' 0 R').join(' ') + ']>>';
        // what is in the schedule as bookmarks, for a viewer that shows them
        let outline = '';
        if (marks.length > 1) {
          const root = add(''), first = objs.length + 1;
          marks.forEach((m, i) => add('<</Title' + utf16(m.t) + '/Parent ' + root + ' 0 R/Dest[' + ids[m.page] + ' 0 R/Fit]' + (i ? '/Prev ' + (first + i - 1) + ' 0 R' : '') + (i + 1 < marks.length ? '/Next ' + (first + i + 1) + ' 0 R' : '') + '>>'));
          objs[root - 1] = '<</Type/Outlines/Count ' + marks.length + '/First ' + first + ' 0 R/Last ' + (first + marks.length - 1) + ' 0 R>>'; outline = '/Outlines ' + root + ' 0 R';
        }
        objs[cat - 1] = '<</Type/Catalog/Pages ' + tree + ' 0 R/PageLayout/OneColumn/ViewerPreferences<</DisplayDocTitle true>>' + outline + '>>';
        const info = add('<</Title' + utf16(title || 'Schedule') + '/Producer(HymnShip)>>');
        let file = '%PDF-1.4\n%\u00E2\u00E3\u00CF\u00D3\n'; const at = objs.map((o, i) => { const n = file.length; file += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; return n; }), xref = file.length;
        file += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + at.map(n => ('000000000' + n).slice(-10) + ' 00000 n \n').join('') + 'trailer\n<</Size ' + (objs.length + 1) + '/Root ' + cat + ' 0 R/Info ' + info + ' 0 R>>\nstartxref\n' + xref + '\n%%EOF\n';
        const out = new Uint8Array(file.length); for (let i = 0; i < file.length; i++) out[i] = file.charCodeAt(i);
        return out;
      }
    };
    return F;
  }
  const label = it => (it.n ? it.n + '. ' : '') + it.title;

  /* ---------- Plain ---------- */
  function plain({ title, items }) {
    known = new Map();
    const F = newFile(title);
    for (const it of items) {
      const l = layout(it);
      l.pages.forEach((list, i) => {
        F.page(W, H); if (!i) F.mark(label(it));
        let y = 0;
        for (const r of i ? nextHead(it, i + 1, l.pages.length) : l.head) { for (const p of r.parts) F.text(p.t, M + p.x, M + y + p.y, p.f, p.z, p.c); if (r.rule) F.line(M, W - M, M + y + r.rule); y += r.h; }
        for (const o of list) for (const p of o.r.parts) F.text(p.t, M + p.x, M + o.y + p.y, p.f, p.z, p.c);
      });
    }
    return F.bytes();
  }

  /* ---------- Slides ----------
     A4 upright, one slide under the other, three to a page, as big as the page allows (since 1.0.3, asked for on 2 January 2027; it was two beside each
     other, four to a page on its side). Four to a page where the item then takes a page less and its letters stay big. Every song, passage and
     presentation begins on a page of its own. At the top: its title and who it is by, and at the right the note of its section, on each of its pages.
     A slide: { tag, part ("1/2"), lines: [text] }                                    a song
              { tag, verses: [{ n, t }], head }  or  cols: [{ head, verses | text }]   a passage; two translations, or the Tithes slide
              { tag, heading, text, align, pic: { src, fit: 'contain' | 'cover', play } }   a presentation (play: a video) */
  const PER = 3, GAP = 7, R = 9, CW = WIDE, TOP = 27, LOW = 8, SIDE = 16, WHITE = '#FFFFFF', BLACK = '#000000';
  // Words of different letters on one line (a verse with its small number): [{ t, f, k (size), up, c }] → rows of parts
  function runRows(runs, z, max) {
    const rows = [[]]; let x = 0;
    for (const r of runs) for (const w of String(r.t).replace(/\s+/g, ' ').match(BITS) || []) {
      const wd = width(w.replace(/\s+$/, ''), r.f) * z * (r.k || 1);
      if (x && x + wd > max + 0.01) { rows.push([]); x = 0; }
      const row = rows[rows.length - 1], last = row[row.length - 1];
      if (last && last.r === r) last.t += w; else row.push({ r, x, t: w });
      x += width(w, r.f) * z * (r.k || 1);
    }
    return rows.filter(r => r.length);
  }
  const verseRuns = vs => vs.reduce((a, v) => a.concat([{ t: v.n + '\u00A0', f: REG, k: 0.66, up: 0.3, c: GREY }, { t: v.t + ' ', f: REG, c: BLACK }]), []);
  // A line that takes more than one row: the same number of rows, but each begins where a phrase does ("I once was lost but now I'm found, / was blind
  // but now I see"), or else so that they are about as long as each other and no word stands alone. Every way to cut it is weighed: how much room its rows
  // leave, and ODD for each row that doesn't end with a comma or another sign
  const SIGN = /[,;:.!?\u2026\u2014\u2013]["'\u201D\u2019)\]]*\s*$/, ODD = 0.2;
  function evenly(t, f, z, w, rows) {
    const W = String(t).trim().replace(/\s+/g, ' ').match(BITS) || [], n = W.length, x = [0], end = [], back = []; let cost = [0];
    W.forEach((b, i) => { end.push(x[i] + width(b.trim(), f) * z); x.push(x[i] + width(b, f) * z); });
    for (let k = 1; k <= rows.length; k++) {   // cost[j]: the first j words in k rows, the best way; back: where the last of these rows begins
      const next = [], from = [];
      for (let j = k; j <= n; j++) for (let i = k - 1; i < j; i++) {
        const wide = end[j - 1] - x[i]; if (cost[i] === undefined || wide > w + 0.01) continue;
        const c = cost[i] + (1 - wide / w) ** 2 + (j === n || SIGN.test(W[j - 1]) ? 0 : ODD); if (next[j] === undefined || c < next[j]) { next[j] = c; from[j] = i; }
      }
      cost = next; back.push(from);
    }
    if (cost[n] === undefined) return rows;   // (a word wider than the box has been cut)
    const out = []; for (let k = rows.length - 1, j = n; k >= 0; k--) { const i = back[k][j]; out.unshift(W.slice(i, j).join('').trim()); j = i; }
    return out;
  }
  // The blocks of a slide at letter size z: each { x, w, rows: [{ h, parts: [{ x, t, f, z, up, c }] }] }; and whether a line of a song had to be broken
  function slideRows(s, z, even) {
    const room = CW - 2 * SIDE; let broken = false;
    const set = (t, f, k, c, w, align) => {
      let list = wrapWords(t, f, z * k, w, 0);
      if (list.length > 1) { broken = true; if (even) list = evenly(t, f, z * k, w, list); }
      return list.map(x => { const wd = width(x, f) * z * k; return { h: z * k * 1.28, parts: [{ x: align === 'left' ? 0 : align === 'right' ? w - wd : (w - wd) / 2, t: x, f, z: z * k, up: 0, c }] }; });
    };
    const runs = (r, w) => runRows(r, z, w).map(row => ({ h: z * 1.28, parts: row.map(p => ({ x: p.x, t: p.t, f: p.r.f, z: z * (p.r.k || 1), up: (p.r.up || 0) * z, c: p.r.c })) }));
    if (s.cols) {
      const w = (room - 22) / 2; return { broken: false, blocks: s.cols.map((c, i) => ({ x: SIDE + i * (w + 22), w, rows: [].concat(c.head ? set(c.head, BOLD, 0.72, GREY, w, 'left') : [], c.verses ? runs(verseRuns(c.verses), w) : String(c.text || '').split('\n').reduce((a, t) => a.concat(t ? set(t, REG, 0.94, BLACK, w, 'left') : []), [])) })) };
    }
    if (s.verses) return { broken: false, blocks: [{ x: SIDE, w: room, rows: runs(verseRuns(s.verses), room) }] };
    if (s.lines) return { blocks: [{ x: SIDE, w: room, rows: s.lines.reduce((a, t) => a.concat(set(t, REG, 1, BLACK, room, s.align || 'center')), []) }], broken };
    return { blocks: [{ x: SIDE, w: room, rows: [].concat(s.heading ? set(s.heading, BOLD, 1.12, BLACK, room, s.align || 'center') : [], s.text ? String(s.text).split('\n').reduce((a, t) => a.concat(t.trim() ? set(t, REG, 1, BLACK, room, s.align || 'center') : [{ h: z * 0.6, parts: [] }]), []) : []) }], broken };
  }
  // The biggest letters for a slide in a box of that height: 32 points and less. A line stays whole where that costs less than a seventh of their size
  // (27 points with whole lines are better than 32 with a broken one); otherwise it goes on in a second row
  const LARGE = 32, SMALL = 8, WORTH = 6 / 7;
  function best(s, high) {
    let any = 0;
    for (let z = LARGE; z >= SMALL && (!any || z >= any * WORTH); z -= 0.5) { const r = slideRows(s, z); if (!r.blocks.every(b => tall(b.rows) <= high - TOP - LOW + 0.01)) continue; if (!r.broken) return z; if (!any) any = z; }
    return any || SMALL;
  }
  // The same letters for all slides of an item, unless one of them has so much on it that the others would get much smaller for it
  const BIG_ENOUGH = 22;
  const sizesOf = (it, high) => { const z = it.slides.map(s => best(s, high)), same = Math.max(Math.min(...z), BIG_ENOUGH); return z.map(x => Math.min(same, x)); };
  // A picture of the library as a JPEG of the box's shape: all of it (or filling the box, very light, behind words)
  async function loadPic(pic, words, high) {
    const img = pic.src ? await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('picture')); i.src = pic.src; }).catch(e => { if (pic.play) return null; throw e; }) : null;
    const k = 2, cv = document.createElement('canvas'), g = cv.getContext('2d'); cv.width = Math.round(CW * k); cv.height = Math.round(high * k);
    g.fillStyle = WHITE; g.fillRect(0, 0, cv.width, cv.height);
    if (img && img.naturalWidth) {
      const s = Math[pic.fit === 'cover' && words ? 'max' : 'min'](cv.width / img.naturalWidth, cv.height / img.naturalHeight), w = img.naturalWidth * s, h = img.naturalHeight * s;
      g.drawImage(img, (cv.width - w) / 2, (cv.height - h) / 2, w, h); if (words) { g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(0, 0, cv.width, cv.height); }
    }
    if (pic.play) {   // a video: the play sign, as in Preview
      const x = cv.width / 2, y = cv.height * 0.55, r = cv.height * 0.13;
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = 'rgba(0,0,0,.6)'; g.fill(); g.lineWidth = r * 0.12; g.strokeStyle = '#FFFFFF'; g.stroke();
      g.beginPath(); g.moveTo(x - r * 0.32, y - r * 0.48); g.lineTo(x + r * 0.52, y); g.lineTo(x - r * 0.32, y + r * 0.48); g.closePath(); g.fillStyle = '#FFFFFF'; g.fill();
    }
    return { pw: cv.width, ph: cv.height, data: atob(cv.toDataURL('image/jpeg', 0.85).split(',')[1]) };
  }
  function drawSlide(F, s, x, y, high, z, no, pic) {
    if (pic) F.image(pic, x, y, CW, high, R);
    F.frame(x, y, CW, high, R, '#3A3F47', 0.9);
    const r = slideRows(s, z, true), space = high - TOP - LOW, most = Math.max(...r.blocks.map(b => tall(b.rows)));   // (two columns begin at the same height)
    for (const b of r.blocks) {
      let at = y + TOP + Math.max(0, (space - most) / 2);
      for (const row of b.rows) { for (const p of row.parts) F.text(p.t, x + b.x + p.x, at + row.h * 0.5 + z * 0.35 - p.up, p.f, p.z, p.c); at += row.h; }
    }
    // the section, in bold, and the number: over everything (on a picture each has a white spot behind it)
    const tz = 15, part = s.part ? '(' + s.part + ')' : '', tw = width(s.tag, BOLD) * tz + (part ? width(' ' + part, REG) * tz : 0), nw = width(String(no), REG) * 13;
    if (pic) { F.box(x + 6, y + 5, tw + 12, 21, 4, WHITE); F.box(x + CW - nw - 18, y + 5, nw + 12, 21, 4, WHITE); }
    F.text(s.tag, x + 12, y + 20.5, BOLD, tz, BLACK); if (part) F.text(part, x + 12 + width(s.tag + ' ', BOLD) * tz, y + 20.5, REG, tz, BLACK);
    F.text(String(no), x + CW - 12 - nw, y + 20.5, REG, 13, GREY);
  }
  const cut = (t, f, z, max) => { if (width(t, f) * z <= max) return t; const a = Array.from(t); while (a.length > 1 && width(a.join('') + '\u2026', f) * z > max) a.pop(); return a.join('').trim() + '\u2026'; };
  /* What stands over the slides of an item, on each of its pages, and under them: { h, foot, parts: [{ t, x, y, f, z, c }], low: [the same, from the foot's top] }
     The note is at the right, as big as fits in the two rows that the title and the line under it take; only a very long one makes the top higher. */
  function around(it) {
    const parts = [], low = [], name = label(it); let h = 32, room = WIDE;
    if (it.note) {
      const max = Math.max(WIDE * 0.5, WIDE - width(name, BOLD) * 17 - 20); let z = 13, list = [];
      const rows = t => { const r = wrapWords(t, BOLD, z, max, 0); return r.length > 1 ? evenly(t, BOLD, z, max, r) : r; };
      for (; z >= 9; z -= 0.5) { list = it.note.split('\n').reduce((a, t) => a.concat(t.trim() ? rows(t) : []), []); if (list.length * z * 1.2 <= 31) break; }
      if (z < 9) z = 9;
      const wide = Math.max(...list.map(t => width(t, BOLD) * z));
      list.forEach((t, i) => parts.push({ t, x: WIDE - width(t, BOLD) * z, y: z * 0.95 + i * z * 1.2, f: BOLD, z, c: BLACK }));
      h = Math.max(h, list.length * z * 1.2 + 3); room = WIDE - wide - 16;
    }
    let z = 17; while (z > 13 && width(name, BOLD) * z > room) z -= 0.5;
    parts.push({ t: cut(name, BOLD, z, room), x: 0, y: 14, f: BOLD, z, c: INK });
    if (it.meta) parts.push({ t: cut(it.meta, REG, 10.5, room), x: 0, y: 26.5, f: REG, z: 10.5, c: GREY });
    // whose song it is: at the foot of its pages
    let foot = 11;
    if (it.credit) { const list = wrapWords(it.credit, REG, 7.5, WIDE - 150, 0); list.forEach((t, i) => low.push({ t, x: 0, y: 9 + i * 9, f: REG, z: 7.5, c: GREY })); foot = 2 + list.length * 9; }
    return { h, foot, parts, low };
  }
  async function slides({ title, items, progress }) {
    known = new Map();
    const F = newFile(title), all = items.reduce((n, it) => n + it.slides.length, 0); let k = 0;
    for (const it of items) {
      if (!it.slides.length) continue;
      const a = around(it), boxes = n => (H - 2 * M - a.h - a.foot - (n - 1) * GAP) / n; let per = PER, high = boxes(per), sizes = sizesOf(it, high);
      if (Math.ceil(it.slides.length / 4) < Math.ceil(it.slides.length / PER)) { const z = sizesOf(it, boxes(4)); if (Math.min(...z) >= BIG_ENOUGH) { per = 4; high = boxes(4); sizes = z; } }
      for (let i = 0; i < it.slides.length; i++) {
        if (i % per === 0) {
          F.page(W, H); if (!i) F.mark(label(it));
          for (const p of a.parts) F.text(p.t, M + p.x, M + p.y, p.f, p.z, p.c);
          for (const p of a.low) F.text(p.t, M + p.x, H - M - a.foot + p.y, p.f, p.z, p.c);
        }
        const s = it.slides[i]; let pic = null;
        if (s.pic) { try { pic = await loadPic(s.pic, !!(s.heading || s.text), high); } catch (e) { if (!s.heading && !s.text) s.text = '(a picture that is not on this device)'; } }
        drawSlide(F, s, M, M + a.h + (i % per) * (high + GAP), high, sizes[i], i + 1, pic);
        k++; if (progress) await progress(k, all);
      }
    }
    // the schedule's name and the page's number at the foot of each page
    for (let i = 0; i < F.count; i++) { F.on(i); const no = ` \u00B7 ${i + 1} / ${F.count}`, t = cut(title, REG, 8, 140 - width(no, REG) * 8) + no; F.text(t, W - M - width(t, REG) * 8, H - M - 2, REG, 8, GREY); }
    return F.bytes();
  }
  window.CMPrint = { plain, slides };
})();
