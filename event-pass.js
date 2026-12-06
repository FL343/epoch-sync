'use strict';
// ============================================================
// event-pass.js - the event pass lane (O1115): count event units of the settled seats, write event_box / event_cfg
// ============================================================
// The rules (the event table, the units, the rows) are event-plan.js, shared with the client; this file is the job's side.
//   note(RUN, lane, sid, g, info)  called by the four XP credit functions of validate.js right after a seat's XP is credited
//     (creditXp 'mm' { pf } / creditXpPrivateWith 'room' { lv } / creditXpBot 'bot' { lv } / creditXpEndless 'endless'
//     { a, tail, mult }): one line each, behind EVT_ON and a positive credit. It only appends to RUN.evNotes. It never throws
//     (the whole body is fenced; a failure is counted and warned once a run) -- the settle around it cannot notice it.
//   count(ctx)  called once right after the settle's marks are saved (validate.js: the line after saveSettled(true), inside
//     try / catch behind EVT_ON; FU6 2026-12-04 (B)): the event in window on THIS run's clock (ctx.nowMs; a record's time is
//     the client's and never read) takes the notes and moves its state, saved at once -- no network. Synchronous, and before any
//     write of the run goes out: a run cut anywhere later (the step's limit, a late exit 1) keeps its event units, because the
//     marks that make its settles one-shot and the units they earned reach the disk together (the persist step commits both).
//     Never before those marks: a run cut before them settles again next run, so units counted earlier would be counted twice.
//   run(ctx)  awaited once at the end of a settling run, after the season's grant writes and before the pulse (inside try /
//     catch behind EVT_ON): writes the rows that moved (and the ones that failed before) and the carrier row of the numbers in
//     force -- after every write that settles, on a time box that stops before the pulse's (priority: the settle > the pulse >
//     the season's grants > this lane). Notes left over when it starts (a credit after the count line: a wiring slip) are counted
//     there with a loud warning, so they are late but never lost (test/event-pass.js [3] pins that none can be today).
//   Outside every window with nothing left to write both return at once: no board read, no file written, no log line -- the
//     job's output is the job's of before O1115 byte for byte (test/event-pass.js).
// Switch: validate.js EVT_ON = not the playtest / demo job (PT_MODE) and EVT_PASS === '1' (the main workflow's line; absent =
//   off, the switch of PASS_XP / LEAVER_EASE) and offMode() !== '1'. EVT_OFF is the stop with no code push: the repository SECRET
//   on the main workflow (FU6 2026-12-04; trimmed and case folded, offMode()):
//     hold  -> the units are counted and kept as ever, no board is called (run() returns with one log line); lifted, the rows
//              catch up and nothing a player earned is lost -- the first choice when the writes are the trouble (decision 10)
//     1     -> the lane stands still: no note, no count, no write, the event file untouched; lifted, the waiting rows catch up,
//              but play in between earns nothing -- only when the counting itself is the trouble
//     unset / 0 -> on; anything else -> on, said once a run (a typo never silently stops or holds anything)
//   A secret because the disaster-recovery layers refuse a `${{ vars.X }}` and take an unset secret as the default.
//   Knobs (environment; literal lines of the main workflow's run step -- the disaster-recovery layers replay that step and
//   refuse a variable expression there, so a knob moves by a push of the workflow file, not by a repository variable):
//     EVT_TUNE         a tune of the numbers of the event in window (event-plan.js tuneParse; a bad tune is refused whole, warned in window)
//     EVT_ROWS_PER_RUN   rows written a run at most (default 300; the rest wait for the next run)
//     EVT_STOP_AT_S      no row write starts this late into the run (default 360 s; the run step is cut at 8 min)
//     EVT_WRITE_BUDGET_S the rows' own time box (default 60 s)
//     EVT_BOX_LB / EVT_CFG_LB  board names (default event_box / event_cfg; a sandbox run: *_test)
//   The founding season's grant writes (2026-12-31, about 3,000 rows over some 15 runs) need no yield from this lane: they
//     run earlier in every run (before the classic grant; the quiet exits too), at most 200 rows / 90 s and none started past
//     420 s, on another board (grant_box); this lane starts no write past 360 s, so a long grant run leaves it nothing to
//     write that run (the rules-season lane, 2026-12-03, answering FU6's condition (e)).
// State (EVENT_PASS_FILE, default event-pass.json; committed to the public repo): keys of the lane's own domain only
//   (pid('evt|' + account), DOMAIN), the account sealed while his row waits (as pass-xp.json): { v: 1, ev: { <event id>:
//   { <key>: { u: units, t: tier (only raised), ks: the last KEEP credit keys (salted hashes: a replay of a credit -- a
//   resettle, a recovery -- adds nothing), s: the sealed account (dropped once his row landed), w: 1 = his row is not on the
//   board yet, ns: 1 = a key this state never had: his row on the board is read and added before his first write (a state
//   lost never writes a row smaller), nr / nk / nt: what the first of two such reads found (units, tier) and when (below),
//   f: failed writes in a row, g: when Steam last answered 27 (his row waits a
//   day) } }, cfg: { <id>: the carrier row last written (hex) }, cp: the carrier account's pid }. Not in the XP state: a seed-cap veto restores that
//   wholesale, and a vetoed match keeps its XP (and so its event units).
//   A missing file is an empty state (the event's first run; a row of a key it does not have is read back before its first
//   write, ns). The read back (FU6 2026-12-06, after O1220: Steam answers a read from one of several copies of a board, and
//   one can be minutes behind a write -- every such read in the job's logs came within 10 minutes of the write it missed):
//     none of this event's units on his row -> a first-timer: written this run, no wait (the event's opening hour stays as fast as
//       ever: every account is new then and finds nothing)
//     units there (this state is behind the board) -> not written yet: what the read found is kept (nr / nk / nt) and saved,
//       the row is read again SEED_GAP later, the larger of the two reads (units only grow) is added once, then written. The
//       waiting key takes no slot of EVT_ROWS_PER_RUN (rowDue). A read that fails waits for the next run.
//     Left open, on purpose: a state lost mid-event, and the copy read still behind the FIRST row the lost state wrote him
//       (written minutes before the loss) -- that read finds no units and he is written from this state's units alone. Closing
//       it would hold every first-timer SEED_GAP whenever the file is young (a missing file cannot tell the event's first run
//       from a loss), for a state loss that needs a hand to delete a committed file.
//   The two states the board alone cannot tell apart: the event file alone lost (the settles' marks kept: the units on his row
//     are not counted again -> added, as above) and every state file one or more runs behind (a state push and its cache copy
//     both failed, or a disaster-recovery tier starting from a mirror behind): those runs' matches settle again, so a key
//     first credited there counts his units again on top of his row -> that row comes out above what he earned (never below;
//     architecture decision 10). test/event-pass.js [2] pins both.
//   A file there but unreadable, or of a version this job does not know, is NEVER read as empty: the whole lane
//   stands still that run (no count, no write) with an error line -- restore it from the repo's history (the persist step
//   commits it every run); the matches settle as ever. Rows carry absolute values (ForceUpdate), never increments: a run cut
//   after a row landed writes the same row again.
// ============================================================
const EP = require('./event-plan.js');

const KEEP = 8;                  // credit keys kept per account (a replay hits one of the last few credits)
const KEY_HEX = 10;              // a credit key: the first hex digits of its salted hash
const DOMAIN = 'evt';            // the lane's own pseudonym domain (validate.js laneKey's idea, Q190): an event state key is
                                 //   pid('evt|' + account) -- it matches no pid of the other state files, so the units on the
                                 //   public board tie a key of this file to an account and to nothing else
const GONE_RETRY_MS = 24 * 3600000;
const SEED_GAP_MS = 15 * 60000;  // the second read back of a row (header: the read back): every read behind a write in the job's
                                 //   logs came within 10 minutes of it (O1220, 2026-12-06)
const FAIL_MAX = 300;            // failed writes in a row (about a day of runs) before a row stops being tried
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
    if (lane === 'mm') {
      // the levels the writers report (validate.js matchProgressOf's domain 1..6): none = no level finished. The XP reads that
      //   as a legacy record and pays the full match (xpProgressFrac); event units go by levels played, so it pays nothing
      let lv = 0;
      for (const r of g || []) { const p = ((r && r.d && r.d[7]) | 0) >> 1; if (p >= 1 && p <= 6 && (lv === 0 || p < lv)) lv = p; }
      x = { pf: lv === 0 ? 0 : (i.pf == null ? 1 : Number(i.pf)) };
    }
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
// -> { st, bad }: a missing file = an empty state (bad false); a file there but unreadable / of another version = bad (never read
//   as empty: the caller stands the lane still)
function loadState(ctx) {
  const empty = { v: VER, ev: {}, cfg: {} };
  let text;
  try { text = require('fs').readFileSync(ctx.file, 'utf8'); } catch (e) { return { st: empty, bad: !(e && e.code === 'ENOENT') }; }
  try {
    const j = JSON.parse(text);
    if (!j || typeof j !== 'object' || (j.v | 0) !== VER || !j.ev || typeof j.ev !== 'object') return { st: null, bad: true };
    if (!j.cfg || typeof j.cfg !== 'object') j.cfg = {};
    return { st: j, bad: false };
  } catch (e) { return { st: null, bad: true }; }
}
const badLine = (ctx) => 'event pass: ' + ctx.file + ' is there but unreadable (or of a version this job does not know) -- the event lane stands still this run, nothing counted or written; restore the file from the repo history (the matches settle as ever; O1115)';
// EVT_OFF as the operator set it (a repository secret: a web paste or a pipe can leave a newline or spaces -- trimmed, case
//   folded): '1' = the stop (validate.js EVT_ON false, nothing of this lane runs), 'hold' = count, hold the writes; else on
function offMode() { return String(process.env.EVT_OFF == null ? '' : process.env.EVT_OFF).trim().toLowerCase(); }
// a key between the two reads back of his row (header: the read back): not due until SEED_GAP after the first
function seedWaiting(e, now) { return !!(e && e.ns) && Number(e.nt) > 0 && now - Number(e.nt) < SEED_GAP_MS; }
// a row due now: not on the board yet, not waiting out a day after Steam answered 27, not between the two reads back
function rowDue(e, now) { return !!(e && e.w) && !(Number(e.g) > 0 && now - Number(e.g) < GONE_RETRY_MS) && !seedWaiting(e, now); }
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

// the notes into the state (pure but for the log lines): the event in window (live) takes each credit once (ks)
function tally(ctx, st, live, notes, R) {
  const log = (m) => console.log(m);
  const kOf = (sid) => ctx.pid(DOMAIN + '|' + sid);
  {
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
  }
}
const saver = (ctx, st) => () => { try { ctx.save(JSON.stringify(st)); } catch (e) { ctx.warn('event pass: save failed (' + String((e && e.message) || e).slice(0, 100) + ') (O1115)'); } };
// the count step (see the header): takes every note of the run, counts and saves; outside every window the notes are dropped
//   silently (they count nothing). Synchronous, no network, never throws out of its fence (validate.js fences it again).
function count(ctx, why) {
  const R = { notes: 0, credited: 0, units: 0, dup: 0, zero: 0 };
  const RUN = ctx.RUN || {};
  const notes = Array.isArray(RUN.evNotes) ? RUN.evNotes : [];
  RUN.evNotes = []; RUN.evCounted = true;
  const live = liveEvent(ctx.nowMs);
  if (!live || !notes.length) return R;
  if (RUN.evBad) return R;
  const L = loadState(ctx);
  if (L.bad) { RUN.evBad = true; (ctx.err || ctx.warn)(badLine(ctx)); return R; }
  if (live.bad) ctx.warn('event pass: EVT_TUNE refused for event ' + live.cfg.id + ' (' + live.bad + ') -- the shipped numbers are in force (O1115)');
  tally(ctx, L.st, live, notes, R);
  if (ctx.apply) saver(ctx, L.st)();
  console.log('event pass: counted ' + R.credited + ' credit(s) (+' + R.units + ' units) of ' + R.notes + ' note(s)' + (R.dup ? ', replays ' + R.dup : '')
    + (ctx.apply ? ', saved' : ', dry run (APPLY_MMR=0): not saved') + (why ? ' -- ' + why : '') + ' (O1115)');
  return R;
}

async function run(ctx) {
  const R = { rows: 0, rowFail: 0, rowsLeft: 0, gone: 0, unsealed: 0, cfg: '' };
  const now = ctx.nowMs;
  const live = liveEvent(now);
  const RUN = ctx.RUN || {};
  // the fallback: notes the count step never saw (a credit after the count line, or the count line missing) -- counted now
  if (Array.isArray(RUN.evNotes) && RUN.evNotes.length && live) {
    (ctx.err || ctx.warn)('event pass: ' + RUN.evNotes.length + ' credit note(s) reached the end of the run uncounted -- counted now (a credit after the count line, or the count line missing: fix the wiring; O1115)');
    count(ctx, 'late, at the end of the run');
  }
  RUN.evNotes = [];
  if (RUN.evBad) return R;   // the count step found the file unreadable and said so
  const L = loadState(ctx);
  if (L.bad) { if (live) (ctx.err || ctx.warn)(badLine(ctx)); return R; }
  const st = L.st;
  // nothing to do: no event in window and no row waiting -> silent (the job's output of before O1115, byte for byte)
  if (!live && !pendingRows(st, now)) return R;
  // the hold (EVT_OFF 'hold', the repository secret; FU6 2026-12-04): the units were counted and saved by count() as ever, no board
  //   is called this run; lifted, the rows catch up -- nothing a player earned is lost (architecture decision 10). A value it does
  //   not know is said once and read as on (a typo must not silently stop or hold anything)
  const om = offMode();
  if (om === 'hold') { console.log('event pass: writes held (EVT_OFF hold) -- the units are counted and kept, the rows wait for the hold to lift'); R.held = true; return R; }
  if (om && om !== '0') (ctx.warn || console.log)('event pass: EVT_OFF "' + om.slice(0, 20) + '" not understood (1 = stop, hold = hold the writes) -- running as on');
  if (!ctx.apply) return R;   // dry run: the count step logged what it counted, nothing is written
  const warn = ctx.warn, log = (m) => console.log(m);
  const kOf = (sid) => ctx.pid(DOMAIN + '|' + sid);
  const minute = Math.floor(now / 60000);
  const save = saver(ctx, st);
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
    const due = [], waits = new Set();
    for (const id of Object.keys(st.ev)) for (const p of Object.keys(st.ev[id] || {})) {
      const e = st.ev[id][p];
      if (seedWaiting(e, now)) waits.add(p);
      else if (rowDue(e, now) && due.indexOf(p) < 0) due.push(p);
    }
    if (waits.size) { R.seedWait = waits.size; for (let i = due.length - 1; i >= 0; i--) if (waits.has(due[i])) due.splice(i, 1); }   // his row holds every event's cell: none written while one waits, nor a slot taken
    const per = envNum('EVT_ROWS_PER_RUN', 300, 0, 5000);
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
            if (!sid) { for (const x of entriesOf(p)) { delete x[1].ns; delete x[1].nr; delete x[1].nk; delete x[1].nt; } return; }   // sealed under another salt: never readable or writable here (the write step drops it)
            if (late()) return;
            try {
              const row = await ctx.readUserEntry(bid, sid, 'event box');
              const d = row ? ctx.decodeDetails(row.detailData) : null;
              for (const [id, e] of entriesOf(p)) {
                if (!e.ns) continue;
                const c = d ? EP.cellOf(d, id | 0) : null;
                const units = (c && c.units > 0) ? (c.units | 0) : 0, tier = (c && c.units > 0) ? (c.tier | 0) : 0;
                if (!(Number(e.nt) > 0) && units > 0) {
                  // the first read (header: the read back): units there (this state is behind his row) -> kept, read again later
                  e.nr = units; e.nk = tier; e.nt = now;
                  R.seedFirst = (R.seedFirst | 0) + 1;
                  log('  event-pass ' + ctx.plog(sid) + ': his row on the board ' + units + ' (tier ' + tier + ') -- read again in ' + Math.round(SEED_GAP_MS / 60000) + ' min before the first write of this state (O1115)');
                  continue;
                }
                // the second read (or the only one: none there, a state old enough): the larger of the two reads, added once
                const best = Math.max(e.nr | 0, units), bt = Math.max(e.nk | 0, tier);
                if (best > 0) {
                  const cfg = (live && String(live.cfg.id) === id) ? live.cfg : EP.copyCfg(EP.eventOf(id | 0) || EP.EVENTS[0]);
                  e.u = Math.min(EP.MAX_UNITS, (e.u | 0) + best);
                  e.t = Math.max(e.t | 0, bt, EP.tierOf(cfg, e.u));
                  R.seeded = (R.seeded | 0) + 1;
                  log('  event-pass ' + ctx.plog(sid) + ': his row on the board ' + best + ' (tier ' + bt + ')' + (Number(e.nt) > 0 ? ' (the larger of two reads ' + (e.nr | 0) + ' / ' + units + ')' : '') + ' added before the first write of this state -> ' + e.u + ' (O1115)');
                }
                delete e.ns; delete e.nr; delete e.nk; delete e.nt;
              }
            } catch (e) { R.seedFail = (R.seedFail | 0) + 1; warn('event pass: row ' + ctx.plog(sid) + ' not read back (' + String((e && e.message) || e).slice(0, 100) + ') -- not written this run (O1115)'); }
          });
          save();
          // the state behind the board (FU6 2026-12-06): accounts this state never had already hold this event's units -- never on a
          //   state kept run to run, so the event file was lost or put back from an older copy. One warning a run (the run's
          //   annotations), counted in the summary line ("behind the board N"); EVT_OFF=hold holds the writes while someone looks
          if (R.seedFirst) warn('event pass: ' + R.seedFirst + ' account(s) this state never had already hold this event\'s units on ' + name + ' -- the event state is BEHIND THE BOARD (' + ctx.file + ' lost or put back from an older copy?): their rows wait for a second read in ' + Math.round(SEED_GAP_MS / 60000) + ' min, then the larger is added; look before going on, EVT_OFF=hold holds the writes meanwhile (O1115)');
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
    + ', rows ' + R.rows + (R.rowFail ? ' failed ' + R.rowFail : '') + (R.gone ? ' gone ' + R.gone : '') + (R.rowsLeft ? ' left ' + R.rowsLeft : '') + (R.unsealed ? ' unsealed ' + R.unsealed : '') + (R.seeded ? ' seeded ' + R.seeded : '') + (R.seedFirst ? ' behind the board ' + R.seedFirst : '') + (R.seedWait ? ' waiting ' + R.seedWait : '') + (R.seedFail ? ' unread ' + R.seedFail : '') + (R.cfg ? ', cfg ' + R.cfg : '') + ' (O1115)');
  if (ctx.RUN) ctx.RUN.eventPass = String(R.rows);
  return R;
}

module.exports = { note, count, run, tally, liveEvent, offMode, rowOf, loadState, pendingRows, rowDue, seedWaiting, boxName, cfgName, KEEP, VER, FAIL_MAX, DOMAIN, SEED_GAP_MS };
