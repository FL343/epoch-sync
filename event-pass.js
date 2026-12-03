'use strict';
// ============================================================
// event-pass.js - the event pass lane (O1115): count event units of the settled seats, write event_box / event_cfg
// ============================================================
// The rules (the event table, the units, the rows) are event-plan.js, shared with the client; this file is the job's side.
//   note(RUN, lane, sid, g, info)  called by the four XP credit functions of validate.js right after a seat's XP is credited
//     (creditXp 'mm' { pf } / creditXpPrivateWith 'room' { lv } / creditXpBot 'bot' { lv } / creditXpEndless 'endless'
//     { a, tail, mult }): one line each, behind EVT_ON and a positive credit. It only appends to RUN.evNotes. It never throws
//     (the whole body is fenced; a failure is counted and warned once a run) -- the settle around it cannot notice it.
//   run(ctx)  awaited once at the end of a settling run, before the pulse (validate.js, inside try / catch behind EVT_ON):
//     the event in window on THIS run's clock (ctx.nowMs; a record's time is the client's and never read) takes the notes,
//     moves its state, writes the rows that moved (and the ones that failed before) and the carrier row of the numbers in force.
//     Outside every window with nothing left to write it returns at once: no board read, no file written, no log line -- the
//     job's output is the job's of before O1115 byte for byte (test/event-pass.js).
// Switch: validate.js EVT_ON = not the playtest / demo job (PT_MODE) and EVT_PASS === '1' (the main workflow's line; absent =
//   off, the switch of PASS_XP / LEAVER_EASE) and EVT_OFF !== '1' (the stop of a local or recovery run).
//   Knobs (environment; literal lines of the main workflow's run step -- the disaster-recovery layers replay that step and
//   refuse an expression there, so a knob moves by a push of the workflow file, not by a repository variable):
//     EVT_TUNE         a tune of the numbers of the event in window (event-plan.js tuneParse; a bad tune is refused whole, warned in window)
//     EVT_ROWS_PER_RUN   rows written a run at most (default 300; the rest wait for the next run)
//   YIELD (below): the rows wait by themselves while another lane needs the run (2026-12-31: the founding season's grant
//     writes, about 3,000 rows over some 15 runs, and nobody pushes code that day); the units are still counted and saved.
//     EVT_STOP_AT_S      no row write starts this late into the run (default 360 s; the run step is cut at 8 min)
//     EVT_WRITE_BUDGET_S the rows' own time box (default 60 s)
//     EVT_BOX_LB / EVT_CFG_LB  board names (default event_box / event_cfg; a sandbox run: *_test)
// State (EVENT_PASS_FILE, default event-pass.json; committed to the public repo): keys of the lane's own domain only
//   (pid('evt|' + account), DOMAIN), the account sealed while his row waits (as pass-xp.json): { v: 1, ev: { <event id>:
//   { <key>: { u: units, t: tier (only raised), ks: the last KEEP credit keys (salted hashes: a replay of a credit -- a
//   resettle, a recovery -- adds nothing), s: the sealed account (dropped once his row landed), w: 1 = his row is not on the
//   board yet, ns: 1 = a key this state never had: his row on the board is read and added before his first write (a state
//   lost or unreadable never writes a row smaller), f: failed writes in a row, g: when Steam last answered 27 (his row waits a
//   day) } }, cfg: { <id>: the carrier row last written (hex) }, cp: the carrier account's pid }. Not in the XP state: a seed-cap veto restores that
//   wholesale, and a vetoed match keeps its XP (and so its event units).
// Order inside run: the notes move the state -> the state is saved -> the carrier row -> the rows -> saved again. A run cut
//   after a row landed writes the same absolute row again (ForceUpdate); one cut before the first save loses that run's
//   notes (never pays twice). Every step is fenced: a failure is warned and counted, never thrown into the settle.
// ============================================================
const EP = require('./event-plan.js');

const KEEP = 8;                  // credit keys kept per account (a replay hits one of the last few credits)
const KEY_HEX = 10;              // a credit key: the first hex digits of its salted hash
const DOMAIN = 'evt';            // the lane's own pseudonym domain (validate.js laneKey's idea, Q190): an event state key is
                                 //   pid('evt|' + account) -- it matches no pid of the other state files, so the units on the
                                 //   public board tie a key of this file to an account and to nothing else
const GONE_RETRY_MS = 24 * 3600000;
const FAIL_MAX = 300;            // failed writes in a row (about a day of runs) before a row stops being tried
// windows (UTC ms, [from, to)) in which no event_box row is written (they wait; the carrier row and the counting go on):
//   Beijing 2026-12-31 12:00 (the founding season closes, its grant writes begin: about 3,000 rows over some 15 runs) .. 16:00.
//   Four hours, not more: the client drops an optimistic credit not confirmed within six (companion plan section 5.7).
const YIELD = [[Date.UTC(2026, 11, 31, 4, 0), Date.UTC(2026, 11, 31, 8, 0)]];
function yielding(now) { return YIELD.some((w) => now >= w[0] && now < w[1]); }
const VER = 1;

function envNum(k, def, lo, hi) {
  const s = process.env[k], n = Number(s);
  return (s != null && s !== '' && Number.isFinite(n)) ? Math.max(lo, Math.min(hi, Math.floor(n))) : def;
}
function boxName(sandbox) { return process.env.EVT_BOX_LB || (sandbox ? EP.BOX + '_test' : EP.BOX); }
function cfgName(sandbox) { return process.env.EVT_CFG_LB || (sandbox ? EP.CFG + '_test' : EP.CFG); }

// ---- the hook of the credit functions (never throws) ----
let noteWarned = false;
function note(RUN, lane, sid, g, info) {
  try {
    const d = g && g[0] && g[0].d;
    const i = info || {};
    const key = d ? (String(d[3]) + '_' + String(d[4]) + '_' + String(d[2])) : '';
    let x;
    if (lane === 'mm') x = { pf: (i.pf == null ? 1 : Number(i.pf)) };
    else if (lane === 'room' || lane === 'bot') x = { lv: i.lv | 0 };
    else if (lane === 'endless') x = { a: i.a | 0, b: (i.tail && i.tail.endDepth) | 0, mult: (i.mult > 0 && Number.isFinite(i.mult)) ? i.mult : 1 };
    else x = {};
    (RUN.evNotes || (RUN.evNotes = [])).push({ lane, sid: String(sid), key, info: x });
  } catch (e) {
    try {
      RUN.evNoteFail = (RUN.evNoteFail | 0) + 1;
      if (!noteWarned) { noteWarned = true; console.log('::warning::event pass: a credit note failed (' + String((e && e.message) || e).slice(0, 100) + ') -- the seat settled as ever, its event units are not counted (O1115)'); }
    } catch (e2) { /* nothing: the settle must not notice */ }
  }
}

// the event a run at nowMs counts for (the first one in window), with the numbers in force -> { cfg, bad } or null
function liveEvent(nowMs) {
  for (const e of EP.EVENTS) {
    const t = EP.tuneParse(e.id, process.env.EVT_TUNE);
    if (t.cfg && EP.inWindow(t.cfg, nowMs)) return t;
  }
  return null;
}
function loadState(ctx) {
  const empty = { v: VER, ev: {}, cfg: {} };
  try {
    const j = JSON.parse(require('fs').readFileSync(ctx.file, 'utf8'));
    if (!j || typeof j !== 'object' || (j.v | 0) !== VER || !j.ev || typeof j.ev !== 'object') return { st: empty, bad: !!j };
    if (!j.cfg || typeof j.cfg !== 'object') j.cfg = {};
    return { st: j, bad: false };
  } catch (e) { return { st: empty, bad: e && e.code !== 'ENOENT' }; }
}
// a row due now: not on the board yet, and not waiting out a day after Steam answered 27
function rowDue(e, now) { return !!(e && e.w) && !(Number(e.g) > 0 && now - Number(e.g) < GONE_RETRY_MS); }
function pendingRows(st, now) {
  for (const id of Object.keys(st.ev)) { const m = st.ev[id] || {}; for (const p of Object.keys(m)) if (rowDue(m[p], now)) return true; }
  return false;
}
// the row of one account: a cell per event up to the newest he has (0 for one he never played); score = the newest cell's units
function rowOf(st, p, minute) {
  let top = -1;
  for (const id of Object.keys(st.ev)) if (st.ev[id] && st.ev[id][p] && (id | 0) > top) top = id | 0;
  const cells = [];
  for (let k = 0; k <= top; k++) {
    const e = st.ev[String(k)] && st.ev[String(k)][p];
    const cfg = EP.eventOf(k);
    cells.push(e ? EP.cellPack(e.u | 0, e.t | 0, !!cfg && (e.t | 0) >= cfg.tiers.length) : 0);
  }
  const last = st.ev[String(top)] && st.ev[String(top)][p];
  return { d: EP.rowEncode(cells, minute), score: last ? (last.u | 0) : 0 };
}
// a failed write: counted; past FAIL_MAX failures in a row his row stops being tried (its units stay; his next credit tries again)
function giveUp(e) { e.f = (e.f | 0) + 1; if (e.f >= FAIL_MAX) { delete e.w; delete e.f; } }
const rc = (res) => res && res.json && res.json.result && res.json.result.result;
const okRes = (res) => !!res && res.ok && (rc(res) == null || rc(res) === 1);

async function run(ctx) {
  const R = { notes: 0, credited: 0, units: 0, dup: 0, late: 0, zero: 0, rows: 0, rowFail: 0, rowsLeft: 0, gone: 0, unsealed: 0, cfg: '' };
  const notes = (ctx.RUN && ctx.RUN.evNotes) || [];
  const now = ctx.nowMs;
  const live = liveEvent(now);
  const L = loadState(ctx);
  const st = L.st;
  // nothing to do: no event in window and no row waiting -> silent (the job's output of before O1115, byte for byte)
  if (!live && !pendingRows(st, now)) return R;
  const warn = ctx.warn, log = (m) => console.log(m);
  const kOf = (sid) => ctx.pid(DOMAIN + '|' + sid);
  // an unreadable file (or one of a version this job does not know): start empty -- every account then starts with ns, so
  //   his row on the board is read and added before his first write (a row is never written smaller); the old file stays in
  //   the repo's history (the persist step commits every run)
  if (L.bad) warn('event pass: ' + ctx.file + ' unreadable -- started from an empty state; every row is read back before its first write (O1115)');
  if (live && live.bad) warn('event pass: EVT_TUNE refused for event ' + live.cfg.id + ' (' + live.bad + ') -- the shipped numbers are in force (O1115)');
  const minute = Math.floor(now / 60000);
  // 1) the notes of this run
  if (live) {
    const cfg = live.cfg, id = String(cfg.id), m = st.ev[id] || (st.ev[id] = {});
    for (const n of notes) {
      R.notes++;
      const units = EP.unitsOf(cfg, n.lane, n.info);
      if (!(units > 0)) { R.zero++; continue; }
      const p = kOf(n.sid);
      const h = ctx.pid('evk|' + id + '|' + n.lane + '|' + n.key + '|' + ((n.info && n.info.a) | 0) + '|' + ((n.info && n.info.b) | 0)).slice(0, KEY_HEX);
      // ns: a key this state never had -- his row on the board (left by a state since lost) is added before his first write
      const e = m[p] || (m[p] = { u: 0, t: 0, ks: [], ns: 1 });
      if (!Array.isArray(e.ks)) e.ks = [];
      if (e.ks.indexOf(h) >= 0) { R.dup++; log('  event-pass ' + ctx.plog(n.sid) + ' ' + n.lane + ' ' + n.key.slice(0, 12) + ': credited before, nothing added (O1115)'); continue; }
      const was = e.u | 0;
      e.u = Math.min(EP.MAX_UNITS, was + units);
      e.t = Math.max(e.t | 0, EP.tierOf(cfg, e.u));   // only raised: a tier line moved up never takes a tier back
      e.ks.push(h); if (e.ks.length > KEEP) e.ks.splice(0, e.ks.length - KEEP);
      e.s = ctx.seal(n.sid); e.w = 1;
      R.credited++; R.units += units;
      log('  event-pass ' + ctx.plog(n.sid) + ' ' + n.lane + ' +' + units + ' -> ' + e.u + ' (' + EP.pointsOf(cfg, e.u) + ' pt, tier ' + e.t + ')');
    }
  } else if (notes.length) R.late = notes.length;   // a row waits, the window is closed: the notes count nothing
  if (!ctx.apply) { log('event pass: dry run (APPLY_MMR=0) -- ' + R.credited + ' credit(s) counted, nothing written or saved (O1115)'); return R; }
  const save = () => { try { ctx.save(JSON.stringify(st)); } catch (e) { warn('event pass: save failed (' + String((e && e.message) || e).slice(0, 100) + ') (O1115)'); } };
  save();
  const listing = (ctx.lr && ctx.lr.json && ctx.lr.json.response && ctx.lr.json.response.leaderboards) || [];
  const idOf = async (name, label) => {
    const f = listing.find((x) => String(x.name || x.Name) === name);
    if (f) return f.id || f.ID;
    warn('event pass: board ' + label + ' not in the listing -- created now (provision it ahead: a new board can stay out of the listing for an hour; O1115)');
    return await ctx.findOrCreateBoard(name, true, false);
  };
  // 2) the carrier row of the numbers in force (only when they moved since the last one written)
  if (live) {
    try {
      const d = EP.cfgEncode(live.cfg), hex = d.map((x) => (x >>> 0).toString(16)).join('.');
      if (st.cfg[String(live.cfg.id)] !== hex) {
        const name = cfgName(ctx.sandbox);
        const id = await idOf(name, 'event cfg');
        let carrier = process.env.TIERCUT_CARRIER_SID || null;
        if (!carrier && id) { const br = await ctx.readBoardAll(id, 'event cfg board'); if (br.ents[0]) carrier = String(br.ents[0].steamID); }
        if (!carrier) {
          const pulse = listing.find((x) => String(x.name || x.Name) === (ctx.sandbox ? 'cron_pulse_test' : 'cron_pulse'));
          if (pulse) { const br = await ctx.readBoardAll(pulse.id || pulse.ID, 'cron pulse board'); if (br.ents[0]) carrier = String(br.ents[0].steamID); }
        }
        if (!id) R.cfg = 'no board';
        else if (!carrier) { R.cfg = 'no carrier'; warn('event pass: no carrier account for ' + name + ' (TIERCUT_CARRIER_SID / the pulse row) -- not written (O1115)'); }
        else {
          const res = await ctx.postFormDetails('/ISteamLeaderboards/SetLeaderboardScore/v1/', { key: ctx.KEY, appid: ctx.APPID, leaderboardid: id, steamid: carrier, score: minute, scoremethod: 'ForceUpdate', format: 'json' }, d);
          if (okRes(res)) { st.cfg[String(live.cfg.id)] = hex; st.cp = kOf(carrier); R.cfg = 'written'; save(); log('event pass: ' + name + ' = event ' + live.cfg.id + ' ' + hex + ' (O1115)'); }
          else { R.cfg = 'failed'; warn('event pass: ' + name + ' write failed HTTP ' + (res && res.status) + ' -- next run (O1115)'); }
        }
      } else R.cfg = 'same';
    } catch (e) { R.cfg = 'error'; warn('event pass: carrier row failed (' + String((e && e.message) || e).slice(0, 100) + ') -- next run (O1115)'); }
  }
  // 3) the rows that moved (and the ones that failed before)
  try {
    const due = [];
    for (const id of Object.keys(st.ev)) for (const p of Object.keys(st.ev[id] || {})) {
      const e = st.ev[id][p];
      if (rowDue(e, now) && due.indexOf(p) < 0) due.push(p);
    }
    const per = yielding(now) ? 0 : envNum('EVT_ROWS_PER_RUN', 300, 0, 5000);
    if (yielding(now) && due.length) R.yielded = due.length;
    if (due.length > per) { R.rowsLeft += due.length - per; due.length = per; }
    if (due.length) {
      const t0 = Date.now(), stopAt = envNum('EVT_STOP_AT_S', 360, 0, 600) * 1000, budget = envNum('EVT_WRITE_BUDGET_S', 60, 0, 600) * 1000;
      const late = () => Date.now() - t0 >= budget || Date.now() - (Number(ctx.RUN && ctx.RUN.t0) || Date.now()) >= stopAt;
      const name = boxName(ctx.sandbox);
      const bid = late() ? null : await idOf(name, 'event box');
      const entriesOf = (p) => Object.keys(st.ev).map((id) => [id, st.ev[id][p]]).filter((x) => !!x[1]);
      const sidOf = (p) => {
        const sealed = entriesOf(p).map((x) => x[1].s).filter(Boolean)[0];
        const sid = sealed ? ctx.open(sealed) : null;
        return (!sid || sid[0] === '~' || !/^[0-9]{1,20}$/.test(sid)) ? null : sid;   // sealed under another salt: null
      };
      if (!bid) R.rowsLeft += due.length;
      else {
        // the seeds first (a key this state never had): his row as it stands is added, then saved before any write goes out --
        //   a run that dies after a row landed must not read that row back and add it a second time
        const seeds = due.filter((p) => entriesOf(p).some((x) => x[1].ns));
        if (seeds.length) {
          await ctx.mapPool(seeds, ctx.CONCURRENCY || 8, async (p) => {
            const sid = sidOf(p);
            if (!sid) { for (const x of entriesOf(p)) delete x[1].ns; return; }   // sealed under another salt: never readable or writable here (the write step drops it)
            if (late()) return;
            try {
              const row = await ctx.readUserEntry(bid, sid, 'event box');
              const d = row ? ctx.decodeDetails(row.detailData) : null;
              for (const [id, e] of entriesOf(p)) {
                if (!e.ns) continue;
                const c = d ? EP.cellOf(d, id | 0) : null;
                if (c && c.units > 0) {
                  const cfg = (live && String(live.cfg.id) === id) ? live.cfg : EP.copyCfg(EP.eventOf(id | 0) || EP.EVENTS[0]);
                  e.u = Math.min(EP.MAX_UNITS, (e.u | 0) + c.units);
                  e.t = Math.max(e.t | 0, c.tier, EP.tierOf(cfg, e.u));
                  R.seeded = (R.seeded | 0) + 1;
                  log('  event-pass ' + ctx.plog(sid) + ': his row on the board ' + c.units + ' (tier ' + c.tier + ') added before the first write of this state -> ' + e.u + ' (O1115)');
                }
                delete e.ns;
              }
            } catch (e) { R.seedFail = (R.seedFail | 0) + 1; warn('event pass: row ' + ctx.plog(sid) + ' not read back (' + String((e && e.message) || e).slice(0, 100) + ') -- not written this run (O1115)'); }
          });
          save();
        }
        await ctx.mapPool(due, ctx.CONCURRENCY || 8, async (p) => {
          const anyE = entriesOf(p).map((x) => x[1]);
          if (anyE.some((e) => e.ns)) { R.rowsLeft++; return; }   // not seeded this run (its read failed or the time ran out)
          const sid = sidOf(p);
          if (!sid) { for (const e of anyE) delete e.w; R.unsealed++; return; }   // sealed under another salt: never writable here, dropped (its units stay)
          if (late()) { R.rowsLeft++; return; }
          const row = rowOf(st, p, minute);
          try {
            const res = await ctx.postFormDetails('/ISteamLeaderboards/SetLeaderboardScore/v1/', { key: ctx.KEY, appid: ctx.APPID, leaderboardid: bid, steamid: sid, score: row.score, scoremethod: 'ForceUpdate', format: 'json' }, row.d);
            if (okRes(res)) { for (const e of anyE) { delete e.w; delete e.f; delete e.g; delete e.s; } R.rows++; log('  ok event-pass ' + ctx.plog(sid) + ' = ' + row.score); }   // the account goes with the row: his next credit seals it again
            else if (rc(res) === 27) { for (const e of anyE) e.g = now; R.gone++; log('  event-pass ' + ctx.plog(sid) + ': Steam answered 27 (no longer owns the app) -- his row waits a day (O1115)'); }
            else { for (const e of anyE) giveUp(e); R.rowFail++; warn('event pass: row ' + ctx.plog(sid) + ' failed HTTP ' + (res && res.status) + ' -- next run (O1115)'); }
          } catch (e) { for (const x of anyE) giveUp(x); R.rowFail++; warn('event pass: row ' + ctx.plog(sid) + ' failed (' + String((e && e.message) || e).slice(0, 100) + ') -- next run (O1115)'); }
        });
      }
    }
  } catch (e) { warn('event pass: rows failed (' + String((e && e.message) || e).slice(0, 100) + ') -- they wait for the next run (O1115)'); }
  save();
  log('event pass: ' + (live ? 'event ' + live.cfg.id + ' open (counts until ' + new Date(live.cfg.endMs + live.cfg.graceMs).toISOString() + ')' : 'no event open, rows waiting')
    + ', notes ' + R.notes + ', credited ' + R.credited + ' (+' + R.units + ' units)' + (R.dup ? ', replays ' + R.dup : '') + (R.late ? ', after the window ' + R.late : '')
    + ', rows ' + R.rows + (R.rowFail ? ' failed ' + R.rowFail : '') + (R.gone ? ' gone ' + R.gone : '') + (R.rowsLeft ? ' left ' + R.rowsLeft : '') + (R.unsealed ? ' unsealed ' + R.unsealed : '') + (R.seeded ? ' seeded ' + R.seeded : '') + (R.seedFail ? ' unread ' + R.seedFail : '') + (R.yielded ? ' (waiting out the season grant writes)' : '') + (R.cfg ? ', cfg ' + R.cfg : '') + ' (O1115)');
  if (ctx.RUN) ctx.RUN.eventPass = R.credited + '/' + R.rows;
  return R;
}

module.exports = { note, run, liveEvent, rowOf, loadState, pendingRows, rowDue, boxName, cfgName, KEEP, VER, FAIL_MAX, YIELD, yielding, DOMAIN };
