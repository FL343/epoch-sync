'use strict';
// ============================================================
// decay-shadow.js - O1152 segment C: the inactivity decay of a season's top, as a shadow (it moves no point), pure
// ============================================================
// Why (the user, 2026-12-01, companion KNIFE_O1152_SEASON_PLAN section 3.6): "the top few who do not play X matches in a few
//   days decay" -> the top 20 of each points board (ranked versus / competitive endless) who settled fewer than 3 ranked
//   matches of the board's mode in 5 days lose 50 a day, never out of their tier, not in a season's first 5 days, not in the
//   closing rush, from season 1 on. The rule itself (which day is judged, who loses how much) is points-plan.js decayJudgeOf:
//   one function for the job and the client's countdown (decayViewOf). This file keeps what the job needs around it.
// The versus times: a ranked versus settle leaves no time on any row (the receipt ring has none) and the job kept none, so
//   this keeps its own (section 4.4): per player the job's minutes of his newest ranked versus settles of the season, stamped
//   when his ranked games (the career matrix: every settled ranked seat that did not abandon, catch-up.js rankedGamesOf) grow.
//   A versus match he left does not count toward the MATCHES (the user 2026-12-04, asked by the rules-season route: "does not
//   count").
//   observe() is called at every settle run with the players whose rating row the run writes (a ranked or a quick seat of
//   theirs settled), and once a day for the board's top (a count that grew while the settle hook missed it is stamped then:
//   a later stamp, never an earlier one -- the side of architecture decision 10). A player seen the first time has no times
//   the job can vouch for: his first judgement is skipped (why 'unseen'), his count becomes the baseline.
// The endless times are the history the job keeps anyway (the runs of each family entry of the season: settled runs, their
//   last-seen instant).
// The day: once a day per board (due / markDay, its own marker: the pass-line table's tiercutDue also fires when a line moves),
//   at the first run JUDGE_LAG_MS after the season's day began (judgeDayOf); a board read that fails closes the day with nothing
//   judged (section 4.4: "a day the board cannot be read takes nothing, the next day looks again, nothing made up"), and so does
//   a day the job never reached between its lag and its end.
// The lag and the pending hold (cloud audit segment 129 P2, 2026-12-04; the coordinator's order 2026-12-05): a match counts by the
//   job's minute at its settle, and a ranked versus match settles minutes to an hour after it ended (the absent grace, the leave
//   confirmation, the job's own delay). A player who played his third match at 19:58 on the countdown's word ("20:00") and whose
//   match settled at 20:10 lost 50 to a judgement at 20:05. So the day is judged JUDGE_LAG_MS after it began: the count has no
//   upper bound (decayJudgeOf counts every match settled after the window began), so a later judgement only gives him more time
//   and never takes a point an earlier one would not. The client's countdown keeps the day's start (it promises less than the job
//   keeps). A settle that waits longer still (a leave confirmation near its hour, a stalled job) is covered by the hold: a player
//   with a match of the board's mode the job has not settled yet, begun within PENDING_MS before the judgement, is held that day
//   ('pending' -- versusPending / endlessPending); the next day is judged as ever and nothing is taken back for the held one.
// warm-up: the job judges nothing in the first GRACE_DAYS after this state began (since): a time it never saw it cannot count.
// judgeBoard() returns what the rule takes. In the shadow validate.js logs it and applies nothing; in force (the coordinator
//   2026-12-04 17:2x: written now, pushed with H3 by 12-30) it takes the points -- see validate.js decayRound for when it is in
//   force (modeOf 'live' + season 1 on + the version gate at the package that shows it) and how (the points write with receipt
//   DECAY_MH, the endless chain memory, the countdown tail on the rows). A row that never carried the tail is held ('notail':
//   nobody loses points he was never shown a countdown for).
// State (DECAY_STATE_FILE, decay-state.json; the job alone reads it, a file of the job's like season-state.json):
//   { v: 1, since: ms, gate: the version gate once seen at the package (latched), vs: { pid: { s: season, n: ranked games as
//     last stamped, m: [minutes, newest first, at most KEEP], lv: 1 once his rating row was written with the tail } },
//     day: { '<season>:<mode>': the last day judged } }
// Pure: no clock, no I/O, no environment. test/decay-shadow.js.
// ============================================================
const pp = require('./points-plan.js');

const MODES = Object.freeze(['versus', 'endless']);
const KEEP = pp.DECAY_TAIL.N;   // the newest three: all a judgement reads (MATCHES) and all a tail carries

function stateOf(o, nowMs) {
  const ok = o && typeof o === 'object' && !Array.isArray(o) && o.v === 1 && Number.isFinite(o.since);
  const st = ok ? o : { v: 1, since: nowMs, vs: {}, day: {} };
  if (!st.vs || typeof st.vs !== 'object' || Array.isArray(st.vs)) st.vs = {};
  if (!st.day || typeof st.day !== 'object' || Array.isArray(st.day)) st.day = {};
  return st;
}
// the mode of the SEASON_DECAY switch: 'live' (unset or 'on': the decay in force where validate.js lets it be), 'off' (nothing,
//   not even the shadow: off / 0 / no / false) or 'shadow' (any other value -- a typo in a switch meant to stop it never takes points)
function modeOf(v) {
  const s = String(v == null ? '' : v).trim();
  if (s === '' || /^on$/i.test(s)) return 'live';
  return /^(off|0|no|false)$/i.test(s) ? 'off' : 'shadow';
}

// stamp the ranked versus games of players: list [{ k: pid, g: his ranked games now, g0: his ranked games as the run began
//   (null = not known) }] at instant nowMs of season s. A player seen before is stamped by his count's growth since his last
//   stamp; one seen first is stamped by the growth inside this run (g - g0) when g0 is known, else only takes the baseline.
//   live: true = their rating rows of this run carry the tail -> each is marked lv (the 'notail' hold reads it); false = written
//   without it (the decay not in force) -> the mark goes; left out = no rating write of theirs (the round's re-stamp). -> the stamps added
function observe(st, list, s, nowMs, live) {
  const min = Math.floor(nowMs / 60000);
  let added = 0;
  for (const x of (Array.isArray(list) ? list : [])) {
    if (!x || !x.k || !Number.isFinite(x.g)) continue;
    const g = Math.max(0, x.g | 0);
    let e = st.vs[x.k];
    if (!e || typeof e !== 'object' || !Array.isArray(e.m)) {
      const g0 = Number.isFinite(x.g0) ? Math.max(0, Math.min(g, x.g0 | 0)) : g;
      e = st.vs[x.k] = { s: s | 0, n: g0, m: [] };
    }
    if ((e.s | 0) !== (s | 0)) { e.s = s | 0; e.m = []; }
    const grew = Math.min(KEEP, g - (e.n | 0));
    for (let i = 0; i < grew; i++) { e.m.unshift(min); added++; }
    if (e.m.length > KEEP) e.m.length = KEEP;
    e.n = g;
    if (live === true) e.lv = 1; else if (live === false && e.lv) delete e.lv;   // undefined: not a rating write (the round's re-stamp) -- the mark stays
  }
  return added;
}
// was his rating row ever written with the tail (observe live)
function versusTailed(st, k) { const e = st.vs[k]; return !!(e && typeof e === 'object' && e.lv === 1); }
// his versus minutes of season s (newest first), or null when the job never saw him
function versusMins(st, k, s) {
  const e = st.vs[k];
  if (!e || typeof e !== 'object' || !Array.isArray(e.m)) return null;
  return (e.s | 0) === (s | 0) ? e.m.slice() : [];
}
// the minutes of the settled runs of family entries hs ([h], each { runs: [[runId, depth, firstSeenMs, settled, d, T, lastSeenMs, ...]] })
function endlessMins(hs) {
  const out = [];
  for (const h of (Array.isArray(hs) ? hs : [])) for (const r of ((h && Array.isArray(h.runs)) ? h.runs : [])) {
    if (!Array.isArray(r) || !r[3]) continue;
    const t = Math.max(Number(r[2]) || 0, Number(r[6]) || 0);
    if (t > 0) out.push(Math.floor(t / 60000));
  }
  return out.sort((a, b) => b - a).slice(0, KEEP);
}
const dayKey = (s, mode) => (s | 0) + ':' + mode;
// is day `day` of season s still to be judged on board `mode`
function due(st, s, mode, day) { return day >= 0 && st.day[dayKey(s, mode)] !== day; }
function markDay(st, s, mode, day) { st.day[dayKey(s, mode)] = day; }
// segment 129 P2: how long after a day began the job judges it, and how recent an unsettled match must be to hold its player
const JUDGE_LAG_MS = 2 * 3600000;
const PENDING_MS = 86400000;
// the day of the season opened at start that instant nowMs judges: its day once JUDGE_LAG_MS of it passed, else -1 (none yet)
function judgeDayOf(start, nowMs) {
  const day = pp.decayDayOf(start, nowMs);
  return (day >= 0 && nowMs >= start + day * pp.DECAY_DAY_MS + JUDGE_LAG_MS) ? day : -1;
}
// versus: the pids on a ranked seat of a start the job has not settled yet, at the job's instant nowMs. pending = the starts
//   file's entries ({ t0, mt, roster: { seat: pid } }; a '~' key is a note, not a start), processed = the settled keys (a Set:
//   a key settled this run is still in the file until the next run clears it), ranked(mt, seat) = that seat moves points.
function versusPending(pending, processed, nowMs, ranked) {
  const out = new Set();
  for (const m of Object.keys(pending || {})) {
    const p = pending[m];
    if (m.charAt(0) === '~' || !p || typeof p !== 'object' || (processed && processed.has(m))) continue;
    const t0 = Number(p.t0) || 0;
    if (!(t0 > 0 && nowMs - t0 <= PENDING_MS)) continue;
    for (const seat of Object.keys(p.roster || {})) if (p.roster[seat] && ranked(p.mt | 0, seat | 0)) out.add(String(p.roster[seat]));
  }
  return out;
}
// endless: does one of his family entries (hs, as endlessMins reads them) hold a run not settled yet, seen within PENDING_MS
//   before the job's instant nowMs. Its last-seen instant moves only when a segment of it settles (validate.js ratingHistUpsert),
//   so a run being played holds him, and a run parked at a save point (which the history may keep unsettled for long: IDLE_MS
//   skips a parked run) holds him for a day after its last settled segment, never longer.
function endlessPending(hs, nowMs) {
  for (const h of (Array.isArray(hs) ? hs : [])) for (const r of ((h && Array.isArray(h.runs)) ? h.runs : [])) {
    if (!Array.isArray(r) || r[3]) continue;
    const t = Math.max(Number(r[2]) || 0, Number(r[6]) || 0);
    if (t > 0 && nowMs - t <= PENDING_MS) return true;
  }
  return false;
}

// the judgement of a board's top at instant nowMs: rows [{ sid, k, rank, lp, placed, mins (null = never seen), hold (a reason the
//   caller holds him for: 'pending' / 'notail' / 'settling'), det }] in the board's order, season { start, close } -> { day, warm (true =
//   inside the warm-up: nothing judged), take: [{ sid, k, rank, lp, amount, n, det }], held: { why: count } } (n = his matches in
//   the window the rule read)
function judgeBoard(st, rows, season, nowMs) {
  const D = pp.SEASON_RULES.DECAY, day = pp.decayDayOf(season.start, nowMs);
  const out = { day, warm: nowMs < st.since + D.GRACE_DAYS * pp.DECAY_DAY_MS, take: [], held: {} };
  const hold = (why) => { out.held[why] = (out.held[why] | 0) + 1; };
  for (const r of (Array.isArray(rows) ? rows : [])) {
    if (out.warm) { hold('warm-up'); continue; }
    if (r.mins == null) { hold('unseen'); continue; }
    const j = pp.decayJudgeOf({ start: season.start, close: season.close, now: nowMs, mins: r.mins, lp: r.lp, rank: r.rank, placed: r.placed });
    const from = season.start + day * pp.DECAY_DAY_MS - D.DAYS * pp.DECAY_DAY_MS;
    if (j.amount > 0 && r.hold) { hold(r.hold); continue; }   // he would lose: held for the caller's reason
    if (j.amount > 0) out.take.push({ sid: r.sid, k: r.k, rank: r.rank, lp: r.lp | 0, amount: j.amount, n: r.mins.filter((m) => m * 60000 > from).length, det: r.det });
    else hold(j.why);
  }
  return out;
}
// the log line of a board's judgement (plog: sid -> the log's player label); live: the decay in force (the takes go out)
function lineOf(mode, s, j, rowsN, plog, live) {
  const held = Object.keys(j.held).sort().map((w) => w + ' ' + j.held[w]).join(', ');
  const take = j.take.map((t) => '#' + t.rank + ' ' + plog(t.sid) + ' ' + t.lp + ' -> ' + (t.lp - t.amount) + ' (' + t.n + ' in the window)').join('; ');
  return 'decay' + (live ? '' : '-shadow') + ' ' + mode + ' season ' + (s | 0) + ' day ' + j.day + ': top ' + rowsN + ' read, ' + j.take.length + (live ? ' lose' : ' would lose')
    + (take ? ' [' + take + ']' : '') + (held ? '; held: ' + held : '') + (live ? ' (O1152, in force)' : ' (O1152, shadow: nothing applied)');
}

module.exports = { MODES, KEEP, JUDGE_LAG_MS, PENDING_MS, stateOf, modeOf, observe, versusMins, versusTailed, endlessMins, due, markDay, judgeDayOf,
  versusPending, endlessPending, judgeBoard, lineOf };
