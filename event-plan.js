'use strict';
// ============================================================
// event-plan.js - the event pass (O1115 "Winter Rush Pass"): the event table, the points rules and the two board rows, one
//   copy for this job and for the client
// ============================================================
// O1115 (2026-12-03, the companion repo's plan mvp/KNIFE_O1115_XMAS_PASS_PLAN.md sections 3 and 5; the user's eight answers
// of 12-03 are its section 1): a free eight-tier track for the winter sale. Every settled seat that earns XP earns event
// units by mode alone (no win, no XP boost of any kind): a matchmade match 10 units a level (6 levels), a friends' room 6
// a level, a bot match 4 a level, endless 3 a level passed (classic endless at its XP rate); 6 units = 1 event point, 280
// points tops the track. The job counts them inside the event's window on its OWN clock (a record's time is the client's)
// and writes two boards:
//   event_box  one row per account, trusted write, global read:
//                [BOX_MAGIC | BOX_VER << 8 | cells << 16, minute written, cell 0, cell 1, ...]   score = units of the newest cell
//              cell k belongs to event k (0 this one, 1 kept for the spring one): units in bits 0-15 (65535 at most), the tier
//              in bits 16-19 (written out, only ever raised: a reader checks a cosmetic by the tier alone, never by a points
//              line of his own build), bit 20 = the track topped; the other bits 0. A later event only appends a cell (the
//              version stays); a reader wants the magic, a version it knows and the row long enough for its cell -- a row
//              short of it is "nothing yet".
//   event_cfg  one carrier row, trusted write, global read: the numbers in force (the shipped ones below, or the job's tune):
//                [CFG_MAGIC | CFG_VER << 8 | len << 16, event id, start minute, end minute, grace minutes, units per point,
//                 mm, room, bot, endless (units a level), tier count, tier lines (points) ...]
//              The client shows the track and counts its optimistic units by it (by the shipped numbers when it reads none).
// No grant bits: the event cosmetics are proven by event_box alone (the companion's plan section 5.3 says why).
// Both sides run THIS file: the job requires it (event-pass.js), and the companion repo vendors a comment-stripped copy into
// the client (byte-locked by its schema lockstep test; both repos replay the golden cases fixtures/event-plan/cases.json).
// Rules for this file (as pass-plan.js / streak-plan.js):
//   - self-contained: no require, no process.env, no clock, no I/O (Date.UTC only, a pure function);
//   - line comments only, never two slashes inside a string, ASCII-only code (the vendor copy strips comments line by line);
//   - CommonJS when `this` is this file's own exports object, else window.EVENT_PLAN.
// RULES_VER: +1 in the same change as anything here that changes a row or a rule. FIXTURES_HASH: canonical hash of
//   fixtures/event-plan/cases.json (tools/gen-event-fixtures.js prints it), same change.
// ============================================================
(function (cjs, root, factory) {
  const api = factory();
  if (cjs) module.exports = api;
  else if (root) root.EVENT_PLAN = api;
})(typeof module === 'object' && !!module && typeof exports === 'object' && this === exports, typeof window !== 'undefined' ? window : null, function () {
  const RULES_VER = 1;
  const FIXTURES_HASH = 'e1546e7d3d7c120e';
  const BOX_MAGIC = 0xE7, BOX_VER = 1;
  const CFG_MAGIC = 0xE9, CFG_VER = 1;
  const BOX = 'event_box';
  const CFG = 'event_cfg';
  const LANES = ['mm', 'room', 'bot', 'endless'];
  const MAX_UNITS = 0xFFFF;       // a cell's unit field (16 bits)
  const MAX_TIER = 15;            // a cell's tier field (4 bits)
  const MAX_CELLS = 62;           // a leaderboard row holds at most 64 ints (head + minute + cells)
  const MM_LEVELS = 6;            // a matchmade match: six levels (the XP progress fraction counts them)
  const ROOM_MAX_LV = 15;         // a friends' room: 3 / 6 / 9 levels (the XP lane's own domain is 1..15)
  const BOT_MAX_LV = 6;           // a bot match: at most six levels passed
  const ENDLESS_MAX_LV = 1000;    // one endless settle never pays more levels than this (the pacing gate binds far below it)
  const MIN = 60000;
  // the events, oldest first; an event's id is its cell. These are the shipped numbers: the job may tune them (tuneParse) and
  //   publishes the numbers in force on event_cfg. Times UTC: 0 = Beijing 2026-12-18 02:00 (the winter sale) .. 2027-01-06
  //   00:00 (the end of 01-05); graceMs: a match played before the end and settled up to this late still counts (the job's
  //   receipt wait), see inWindow.
  const EVENTS = [
    { id: 0, startMs: Date.UTC(2026, 11, 17, 18, 0), endMs: Date.UTC(2027, 0, 5, 16, 0), graceMs: 6 * 3600000, upp: 6,
      u: { mm: 10, room: 6, bot: 4, endless: 3 }, tiers: [20, 50, 85, 120, 160, 200, 240, 280] },
  ];
  // the bounds a tune must keep (else the whole tune is refused and the shipped numbers stay)
  const BOUND = { UNIT_MAX: 60, TIER_MAX: 10000, SPAN_MAX_MS: 45 * 86400000, SHIFT_MAX_MS: 30 * 86400000, GRACE_MAX_H: 24 };

  function eventOf(id) { for (const e of EVENTS) if (e.id === (id | 0)) return e; return null; }
  function copyCfg(e) { return { id: e.id | 0, startMs: e.startMs, endMs: e.endMs, graceMs: e.graceMs, upp: e.upp | 0, u: { mm: e.u.mm | 0, room: e.u.room | 0, bot: e.u.bot | 0, endless: e.u.endless | 0 }, tiers: e.tiers.slice() }; }
  function clampInt(x, lo, hi) { const n = Math.floor(Number(x)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo; }

  // the units one XP credit earns. lane: 'mm' (info.pf = the XP progress fraction, 1 = the full match) / 'room' (info.lv = the
  //   room's levels) / 'bot' (info.lv = levels passed) / 'endless' (info.a -> info.b = the depth the XP paid for, info.mult = the
  //   lane's XP rate, 1 unless classic). Whole numbers; a lane it does not know, or nothing played, -> 0.
  function unitsOf(cfg, lane, info) {
    const i = info || {}, u = (cfg && cfg.u) || {};
    if (lane === 'mm') {
      const pf = (i.pf == null) ? 1 : Number(i.pf);
      const lv = Number.isFinite(pf) ? clampInt(Math.round(pf * MM_LEVELS), 0, MM_LEVELS) : 0;
      return lv * (u.mm | 0);
    }
    if (lane === 'room') return clampInt(i.lv, 0, ROOM_MAX_LV) * (u.room | 0);
    if (lane === 'bot') return clampInt(i.lv, 0, BOT_MAX_LV) * (u.bot | 0);
    if (lane === 'endless') {
      const d = clampInt((i.b | 0) - (i.a | 0), 0, ENDLESS_MAX_LV);
      const m = (i.mult == null) ? 1 : Number(i.mult);
      const mm = (Number.isFinite(m) && m > 0) ? Math.min(1, m) : 1;
      return Math.round(d * (u.endless | 0) * mm);
    }
    return 0;
  }
  // whole event points of a unit count (the client shows these)
  function pointsOf(cfg, units) { const upp = (cfg && cfg.upp) | 0; return upp > 0 ? Math.floor(Math.max(0, units | 0) / upp) : 0; }
  // the tier a unit count reaches by cfg's lines (0 = none yet .. tiers.length = topped)
  function tierOf(cfg, units) {
    const p = pointsOf(cfg, units), t = (cfg && cfg.tiers) || [];
    let n = 0;
    for (const line of t) if (p >= (line | 0)) n++;
    return Math.min(n, MAX_TIER);
  }
  // does a credit settled at nowMs (the job's clock) count? start .. end + grace
  function inWindow(cfg, nowMs) { return !!cfg && nowMs >= cfg.startMs && nowMs < cfg.endMs + (cfg.graceMs | 0); }
  // does the client show the event as running at nowMs (its server clock)? start .. end
  function showOpen(cfg, nowMs) { return !!cfg && nowMs >= cfg.startMs && nowMs < cfg.endMs; }

  // ---- event_box ----
  function cellPack(units, tier, done) {
    return (clampInt(units, 0, MAX_UNITS) | (clampInt(tier, 0, MAX_TIER) << 16) | (done ? (1 << 20) : 0)) | 0;
  }
  function cellUnpack(c) { const x = c | 0; return { units: x & 0xFFFF, tier: (x >>> 16) & 0xF, done: ((x >>> 20) & 1) === 1 }; }
  // cells: [cell 0, cell 1, ...] (packed ints) -> the row's details
  function rowEncode(cells, minute) {
    const cs = (cells || []).slice(0, MAX_CELLS).map((c) => c | 0);
    return [(BOX_MAGIC | (BOX_VER << 8) | (cs.length << 16)) | 0, minute | 0].concat(cs);
  }
  // details -> { minute, cells: [packed] } or null (not this row / a version this build does not know / cut short)
  function rowDecode(d) {
    if (!Array.isArray(d) || d.length < 2) return null;
    const h = d[0] | 0;
    if ((h & 0xFF) !== BOX_MAGIC || ((h >>> 8) & 0xFF) !== BOX_VER) return null;
    const n = (h >>> 16) & 0xFF;
    if (n > MAX_CELLS || d.length < 2 + n) return null;
    return { minute: d[1] | 0, cells: d.slice(2, 2 + n).map((c) => c | 0) };
  }
  // event k's cell of a row's details -> { units, tier, done } or null (no such row / no cell k yet)
  function cellOf(d, k) {
    const r = rowDecode(d);
    if (!r || (k | 0) < 0 || (k | 0) >= r.cells.length) return null;
    return cellUnpack(r.cells[k | 0]);
  }

  // ---- event_cfg ----
  function cfgEncode(cfg) {
    const t = (cfg.tiers || []).map((x) => x | 0);
    const body = [cfg.id | 0, Math.floor(cfg.startMs / MIN), Math.floor(cfg.endMs / MIN), Math.floor((cfg.graceMs | 0) / MIN), cfg.upp | 0,
      cfg.u.mm | 0, cfg.u.room | 0, cfg.u.bot | 0, cfg.u.endless | 0, t.length].concat(t);
    return [(CFG_MAGIC | (CFG_VER << 8) | ((body.length + 1) << 16)) | 0].concat(body);
  }
  // details -> the cfg, or null (not this row / another version / cut short / a number out of bounds)
  function cfgDecode(d) {
    if (!Array.isArray(d) || d.length < 11) return null;
    const h = d[0] | 0;
    if ((h & 0xFF) !== CFG_MAGIC || ((h >>> 8) & 0xFF) !== CFG_VER) return null;
    const len = (h >>> 16) & 0xFF, nt = d[10] | 0;
    if (nt < 1 || nt > MAX_TIER || len !== 11 + nt || d.length < len) return null;
    const cfg = { id: d[1] | 0, startMs: (d[2] | 0) * MIN, endMs: (d[3] | 0) * MIN, graceMs: (d[4] | 0) * MIN, upp: d[5] | 0,
      u: { mm: d[6] | 0, room: d[7] | 0, bot: d[8] | 0, endless: d[9] | 0 }, tiers: d.slice(11, 11 + nt).map((x) => x | 0) };
    return cfgCheck(cfg, eventOf(cfg.id)) ? null : cfg;
  }
  // why cfg breaks the bounds around its shipped event base (a string), or '' when it keeps them
  function cfgCheck(cfg, base) {
    if (!base) return 'event';
    if (!(cfg.upp === base.upp)) return 'upp';
    for (const k of LANES) { const v = cfg.u[k]; if (!Number.isInteger(v) || v < 0 || v > BOUND.UNIT_MAX) return k; }
    if (!Number.isFinite(cfg.startMs) || Math.abs(cfg.startMs - base.startMs) > BOUND.SHIFT_MAX_MS) return 'start';
    if (!Number.isFinite(cfg.endMs) || Math.abs(cfg.endMs - base.endMs) > BOUND.SHIFT_MAX_MS) return 'end';
    if (!(cfg.endMs > cfg.startMs) || cfg.endMs - cfg.startMs > BOUND.SPAN_MAX_MS) return 'span';
    if (!Number.isInteger(cfg.graceMs) || cfg.graceMs < 0 || cfg.graceMs > BOUND.GRACE_MAX_H * 3600000) return 'grace';
    const t = cfg.tiers;
    if (!Array.isArray(t) || t.length !== base.tiers.length) return 'tiers';
    for (let i = 0; i < t.length; i++) if (!Number.isInteger(t[i]) || t[i] < 1 || t[i] > BOUND.TIER_MAX || (i > 0 && t[i] <= t[i - 1])) return 'tiers';
    if (t[t.length - 1] * cfg.upp > MAX_UNITS) return 'tiers';
    return '';
  }
  // a tune over event id's shipped numbers: 'key=value;key=value' (keys start / end: YYYY-MM-DDTHH:MMZ, grace: hours, mm / room /
  //   bot / endless: units a level, tiers: points, comma-separated, as many as shipped). '' / null = the shipped numbers.
  //   -> { cfg, bad: '' | why }: anything wrong (an unknown key, a malformed value, a bound) refuses the WHOLE tune.
  function tuneParse(id, s) {
    const base = eventOf(id);
    if (!base) return { cfg: null, bad: 'event' };
    const cfg = copyCfg(base);
    const txt = (s == null) ? '' : String(s).trim();
    if (!txt) return { cfg, bad: '' };
    const iso = (v) => {
      const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})Z$/.exec(v);
      return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : NaN;
    };
    const seen = {};
    for (const part of txt.split(';')) {
      const p = part.trim();
      if (!p) continue;
      const m = /^([a-z]+)=(.+)$/.exec(p);
      if (!m || seen[m[1]]) return { cfg: copyCfg(base), bad: 'syntax ' + p.slice(0, 40) };
      seen[m[1]] = 1;
      const k = m[1], v = m[2].trim();
      if (k === 'start' || k === 'end') { const t = iso(v); if (!Number.isFinite(t)) return { cfg: copyCfg(base), bad: k }; cfg[k + 'Ms'] = t; }
      else if (k === 'grace') { if (!/^\d{1,2}$/.test(v)) return { cfg: copyCfg(base), bad: k }; cfg.graceMs = (+v) * 3600000; }
      else if (LANES.indexOf(k) >= 0) { if (!/^\d{1,3}$/.test(v)) return { cfg: copyCfg(base), bad: k }; cfg.u[k] = +v; }
      else if (k === 'tiers') { if (!/^\d{1,5}(,\d{1,5})*$/.test(v)) return { cfg: copyCfg(base), bad: k }; cfg.tiers = v.split(',').map((x) => +x); }
      else return { cfg: copyCfg(base), bad: 'key ' + k };
    }
    const why = cfgCheck(cfg, base);
    return why ? { cfg: copyCfg(base), bad: why } : { cfg, bad: '' };
  }
  return {
    RULES_VER, FIXTURES_HASH, BOX_MAGIC, BOX_VER, CFG_MAGIC, CFG_VER, BOX, CFG, LANES, MAX_UNITS, MAX_TIER, MAX_CELLS, EVENTS, BOUND,
    eventOf, copyCfg, unitsOf, pointsOf, tierOf, inWindow, showOpen, cellPack, cellUnpack, rowEncode, rowDecode, cellOf,
    cfgEncode, cfgDecode, cfgCheck, tuneParse,
  };
});
