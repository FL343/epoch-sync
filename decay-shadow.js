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
const JUDGE_SPAN_MS = 2 * 3600000;   // O1324 part B, season 0: an evening is judged within this long of its hour, or let go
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
// ---- O1324 part B: the founding season (season 0) judged before its close ----
// The rule above starts with season 1 and judges nothing in a season's last 7 days (points-plan.js decayJudgeOf, the numbers the
//   client shows from season 1 on). Season 0 alone gets this rule of its own, the versus points board only: its closing week is
//   judged, and the numbers come from the workflow's DECAY_S0 line (s0RuleOf). Every reader asks for season id 0, so from season 1
//   on the rule above is the only one again, with nothing to set back. points-plan.js is not touched: the client shows no countdown
//   in season 0, so no tail is written and no 'notail' hold applies.
// What judgeTopS0 holds, on top of the rule above:
//   - 'warm-up': a day is judged only when its whole window was recorded (window start >= since). since + GRACE_DAYS alone would,
//     for a state begun in mid-day, judge at once the day under way, whose window began hours before the first record;
//   - 'unseen': the job must have known his count since before the window began (e.f, firstSeen). The round reads the board's top
//     every day from the first run on, so a player who plays nothing at all has a baseline and is judged like anyone;
//   - 'not-yet': nothing is judged before the day named in the line (first: the players are told at least a day ahead);
//   - 'landed': his row says this very evening was taken already (the receipt carries the season day it was judged for: dayOfRow), or more
//     than this state recorded. A run whose write landed and whose state was lost (the job gone
//     before its persist step, a recovery layer on an older mirror) would take the day again: the row's own receipt (DECAY_MH, the sum
//     taken) is set against the sum recorded before each write (led), and a difference is recorded, not taken. A stale read of the row
//     shows neither the score nor the receipt of that write: the same absolute score goes out again;
//   - 'receipt-gone': this state took from him before and his row shows no decay receipt: eight matches since pushed it out of the ring, or
//     a write never went out. Nothing on the row can say what was taken, so this evening takes nothing and the next one starts over;
//     Every take is also kept as a row of its own in the state (tk: [day, pid, before, after, landed]; noteTake / takeLanded): written
//     before the write goes out; landed 1 once it is known to be on his row, -1 when the next take found a row without it (a run cut
//     before that write) -- what a give-back would be read from;
//   - 'pending': a ranked versus match of his is not settled, whatever it waits for (a record missing, a key not registered, a job behind),
//     first seen since the window began (openMatches: the starts file's entries, and the records on the shards of a key without one);
//   - 'voided': a match of his begun since then closed without counting for him -- the other side's result never came (the job voids it two
//     hours on), the results disagree, the whole match was refused -- and he did not leave it (noteOpen, noteVoid);
//   - the whole evening when the job stood still for <stop> minutes or more inside the window, all its stalls together (st, noteStall,
//     from the stall mark the job sets itself): no match is lost by a stall, but nobody could be seen playing through it;
//   - 'closing': nothing is judged in the season's last CLOSE_GUARD_MS (a late run's write must not meet the closing standings).
const S0_DEFAULT = Object.freeze({ days: 2, games: 2, loss: 100, from: 8000, top: 100, first: 20261222, stop: 120 });   // the shadow's numbers while the switch is off
const S0_RANGE = Object.freeze({ days: [1, 7], games: [1, KEEP], loss: [1, 200], from: [pp.decayMinLp(), 9999], top: [1, 100], first: [20261222, 20261231], stop: [30, 1440] });
const CLOSE_GUARD_MS = 3600000;
// the DECAY_S0 line -> { rule, bad }: '' = { null, '' } (off); 'days=2 games=2 loss=100 from=8000 top=100 first=20261224 stop=120'
//   (each exactly once, whole numbers inside S0_RANGE; first = the date of the first day judged, at 14:00 UTC; top 100 = every row read,
//   no place asked for; stop = minutes) = the rule; anything else = { null, why } (off, and the caller says so)
function s0RuleOf(v) {
  const s = String(v == null ? '' : v).trim();
  if (s === '') return { rule: null, bad: '' };
  const out = {};
  for (const tok of s.split(/\s+/)) {
    const m = /^([a-z]+)=(\d{1,8})$/.exec(tok);
    if (!m || !Object.prototype.hasOwnProperty.call(S0_RANGE, m[1]) || out[m[1]] !== undefined) return { rule: null, bad: 'cannot read "' + tok.slice(0, 30) + '"' };
    const n = Number(m[2]), r = S0_RANGE[m[1]];
    if (n < r[0] || n > r[1]) return { rule: null, bad: m[1] + ' ' + n + ' is outside ' + r[0] + '..' + r[1] };
    out[m[1]] = n;
  }
  const miss = Object.keys(S0_RANGE).filter((k) => out[k] === undefined);
  return miss.length ? { rule: null, bad: 'missing ' + miss.join(', ') } : { rule: Object.freeze(out), bad: '' };
}
// the date (YYYYMMDD, UTC) the season day `day` began on
function s0DateOf(start, day) { return Number(new Date(start + day * pp.DECAY_DAY_MS).toISOString().slice(0, 10).replace(/-/g, '')); }
// the first instant of the window that day `day` of the season opened at start is judged on
function s0WindowFrom(start, day, R) { return start + (day - R.days) * pp.DECAY_DAY_MS; }
// stamp when the job first knew each player's count (e.f, minutes); called right after every observe() of season 0
function firstSeen(st, ks, nowMs) { for (const k of ks) { const e = st.vs[k]; if (e && typeof e === 'object' && !Number.isFinite(e.f)) e.f = Math.floor(nowMs / 60000); } }
// the sum a row's decay receipt says was taken (<= 0; 0 without one)
function tookOf(det) { const e = pp.receiptOf(det, pp.DECAY_MH); return e ? Math.min(0, e.delta | 0) : 0; }
// the season day the row's decay receipt was judged for (-1: none on it). The receipt's bits 24-30 are the rules-cfg revision of a couch match
//   (points-plan.js receiptCfgRev), which a decay receipt has none of; the client does not read them off a row
function dayOfRow(det) { const e = pp.receiptOf(det, pp.DECAY_MH); return e ? pp.receiptCfgRev(e.flags) - 1 : -1; }
// the takes' own rows: one a day and player (the same day again = the same row, its numbers renewed)
//   took: what his row showed as taken when this one was judged, against led = what it should have shown; landed: it is on his row already
function noteTake(st, day, k, before, after, landed, took) {
  if (!Array.isArray(st.tk)) st.tk = [];
  const led = (st.led && st.led[k]) | 0;
  if (landed) takeLanded(st, k); else if (took !== led) for (const x of st.tk) if (x[1] === k && x[0] !== day && x[4] === 0) x[4] = -1;
  const e = st.tk.find((x) => x[0] === day && x[1] === k), row = [day, k, before | 0, after | 0, landed ? 1 : 0];
  if (e) row.forEach((x, i) => { e[i] = x; }); else st.tk.push(row);
}
function takeLanded(st, k) { for (const x of (Array.isArray(st.tk) ? st.tk : [])) if (x[1] === k && x[4] === 0) x[4] = 1; }   // his row as written carries the ones it was built on
// the ranked versus matches not settled yet -> [{ key, t0 (ms, null = no start entry), pids }]: pending = the starts file (a synth entry has
//   no roster; a '~' key is a note), recs = the start and result records read this run ({ d, roster: { seat: sid }, steamID }), closed(key) =
//   settled or closed for good, ranked(mt, seat) = that seat moves versus points, pid(sid) = the state's name of an account
function openMatches(pending, recs, closed, ranked, pid) {
  const out = new Map();
  const add = (key, t0, p) => { let m = out.get(key); if (!m) out.set(key, m = { key, t0: null, pids: new Set() }); if (t0 > 0) m.t0 = m.t0 == null ? t0 : Math.min(m.t0, t0); if (p) m.pids.add(p); };
  for (const key of Object.keys(pending || {})) {
    const p = pending[key];
    if (key.charAt(0) === '~' || !p || typeof p !== 'object' || closed(key)) continue;
    for (const seat of Object.keys(p.roster || {})) if (p.roster[seat] && ranked(p.mt | 0, seat | 0)) add(key, Number(p.t0) || 0, String(p.roster[seat]));
  }
  for (const r of (recs || [])) {
    const d = r && r.d;
    if (!Array.isArray(d)) continue;
    const key = d[3] + '_' + d[4] + '_' + d[2];
    if (closed(key)) continue;
    const t0 = pending && pending[key] && typeof pending[key] === 'object' ? Number(pending[key].t0) || 0 : 0;
    for (const seat of Object.keys(r.roster || {})) if (ranked(d[2] | 0, seat | 0)) add(key, t0, pid(String(r.roster[seat])));
    if (ranked(d[2] | 0, d[5] | 0)) add(key, t0, pid(String(r.steamID)));
  }
  return [...out.values()].map((m) => ({ key: m.key, t0: m.t0, pids: [...m.pids] }));
}
// keep the open matches of the players in cand (a Set) in the state, by key: [first seen (minute), players], until they close -> changed.
//   over(key) = settled, closed for good, or nothing of it left. A match that closes in a run in which his ranked count did not grow by it
//   closed without counting for him (e.o = his count as the last round left it): kept as a void of his (e.u), unless he left it (left(p, key)).
//   An open one is kept as long as it is there, however old: its first sight stays before the window (dropped and met again it would be new,
//   and a record nobody ever settles would hold its players every few days). keepMs: for one this run did not see at all.
function noteOpen(st, open, over, cand, nowMs, keepMs, left) {
  const op = st.op = (st.op && typeof st.op === 'object' && !Array.isArray(st.op)) ? st.op : {}, shut = {}, seen = new Set(open.map((m) => m.key));
  let ch = false;
  for (const m of open) {
    const ps = m.pids.filter((p) => cand.has(p));
    if (!ps.length) continue;
    const e = op[m.key] || (ch = true, op[m.key] = [Math.floor((m.t0 || nowMs) / 60000), []]);
    for (const p of ps) if (e[1].indexOf(p) < 0) { e[1].push(p); ch = true; }
  }
  for (const key of Object.keys(op)) {
    if (over(key)) { for (const p of op[key][1]) if (!left(p, key)) (shut[p] = shut[p] || []).push(op[key][0]); delete op[key]; ch = true; } else if (!seen.has(key) && op[key][0] * 60000 < nowMs - keepMs) { delete op[key]; ch = true; }
  }
  for (const p of Object.keys(st.vs)) {
    const e = st.vs[p], n = e && (e.n | 0);
    if (!e || typeof e !== 'object' || !(shut[p] || cand.has(p) || e.o != null)) continue;
    const c = shut[p] || [], grew = e.o == null ? 0 : Math.max(0, n - (e.o | 0));
    for (const m of c.sort((x, y) => y - x).slice(0, Math.max(0, c.length - grew))) { noteVoid(st, p, m); ch = true; }
    if (e.o !== n) { e.o = n; ch = true; }
  }
  return ch;
}
// a match of p, begun in minute m, closed without counting for him (the newest three kept)
function noteVoid(st, p, m) { const e = st.vs[p]; if (!e || typeof e !== 'object' || !(m > 0)) return false; const u = Array.isArray(e.u) ? e.u : []; if (u.indexOf(m) >= 0) return false; e.u = u.concat([m]).sort((x, y) => y - x).slice(0, 3); return true; }
const CLOSED_LEAD_MS = 3 * 3600000;   // a match begun this long before the window may have been closed inside it
// has he, since fromMs, a match not settled yet (first seen since then) / one that closed without counting for him
function matchesOf(st, open, p, fromMs, nowMs) {
  const op = st.op || {}, first = (m) => (m.t0 != null ? m.t0 : op[m.key] ? op[m.key][0] * 60000 : nowMs), u = st.vs[p] && st.vs[p].u;
  return { open: open.some((m) => m.pids.indexOf(p) >= 0 && first(m) >= fromMs), voided: Array.isArray(u) && u.some((m) => m * 60000 >= fromMs - CLOSED_LEAD_MS) };
}
// the job's stalls: mark = { from, at } (ms) of the last one, each kept once for keepMs -> changed
function noteStall(st, mark, nowMs, keepMs) {
  const was = Array.isArray(st.st) ? st.st : [], keep = was.filter((x) => Array.isArray(x) && x[1] >= nowMs - keepMs);
  let ch = keep.length !== was.length;
  if (mark && Number(mark.at) > Number(mark.from) && Number(mark.at) >= nowMs - keepMs && !keep.some((x) => x[1] === Number(mark.at))) { keep.push([Number(mark.from), Number(mark.at)]); ch = true; }
  if (ch) st.st = keep;
  return ch;
}
// minutes the job stood still between fromMs and toMs
function stalledMin(st, fromMs, toMs) { let ms = 0; for (const x of (Array.isArray(st.st) ? st.st : [])) ms += Math.max(0, Math.min(toMs, x[1]) - Math.max(fromMs, x[0])); return Math.floor(ms / 60000); }
// a take whose write failed (it waits in this state alone, never in the job's common queue of waiting writes: that one sends a score as it was
//   planned, over whatever he won since): what to do with it now. t = his newest take row, w = another write of his waiting (or null), row =
//   { score, det } on the board, live = the decay in force -> 'landed' (his row shows it), 'send' (his row is still the one it was taken
//   from), 'drop' (the decay is off, or his row moved since without it), 'wait' (another write of his goes first), 'gone' (given up before)
function waitVerdict(st, t, w, row, live) {
  if (!t) return 'gone';
  const led = (st.led && st.led[t[1]]) | 0, took = row ? tookOf(row.det) : 0;
  if (row && (dayOfRow(row.det) >= t[0] || took < led || (took < 0 && took === led))) return 'landed';
  if (t[4] !== 0) return 'gone';
  if (!live) return 'drop';
  if (w) return 'wait';
  return row && (row.score | 0) === (t[2] | 0) ? 'send' : 'drop';
}
function newestTake(st, k) { let t = null; for (const x of (Array.isArray(st.tk) ? st.tk : [])) if (x[1] === k && (!t || x[0] > t[0])) t = x; return t; }
// a take given up: never landed, and no longer counted as taken
function dropTake(st, t) { if (t[4] === 0) t[4] = -1; if (st.led && st.led[t[1]]) st.led[t[1]] = Math.min(0, (st.led[t[1]] | 0) + (t[2] - t[3])); }
// the day's judgement of the versus top: rows as judgeBoard (rank = the board's place: season 0 has no placement) -> the same shape
function judgeTopS0(st, rows, season, nowMs, R) {
  const day = pp.decayDayOf(season.start, nowMs), from = s0WindowFrom(season.start, day, R);
  const out = { day, warm: from < st.since, take: [], held: {}, landed: [] };
  const hold = (why) => { out.held[why] = (out.held[why] | 0) + 1; };
  const closing = season.close > 0 && nowMs >= season.close - CLOSE_GUARD_MS;
  for (const r of (Array.isArray(rows) ? rows : [])) {
    const lp = r.lp | 0, e = st.vs[r.k];
    if (!(r.rank >= 1 && r.rank <= R.top)) { hold('top'); continue; }
    if (closing) { hold('closing'); continue; }
    if (s0DateOf(season.start, day) < R.first) { hold('not-yet'); continue; }
    if (out.warm) { hold('warm-up'); continue; }
    if (lp < R.from) { hold('tier'); continue; }
    if (r.mins == null || !(e && Number.isFinite(e.f) && e.f * 60000 <= from)) { hold('unseen'); continue; }
    const n = r.mins.filter((m) => m * 60000 > from).length;
    if (n >= R.games) { hold('met'); continue; }
    if (r.voided) { hold('voided'); continue; }
    const amount = Math.min(R.loss, lp - pp.decayFloorOf(lp));   // never under his tier's line + FLOOR_OVER
    if (!(amount > 0)) { hold('floor'); continue; }
    const led = (st.led && st.led[r.k]) | 0, took = tookOf(r.det);
    if (dayOfRow(r.det) >= day || took < led) { hold('landed'); out.landed.push({ k: r.k, lp, amount: took < led ? led - took : Math.min(R.loss, -took) }); (st.led = st.led || {})[r.k] = took; continue; }
    if (led < 0 && !pp.receiptOf(r.det, pp.DECAY_MH)) { hold('receipt-gone'); st.led[r.k] = 0; for (const x of (st.tk || [])) if (x[1] === r.k && x[4] === 0) x[4] = -1; continue; }
    if (r.hold) { hold(r.hold); continue; }
    out.take.push({ sid: r.sid, k: r.k, rank: r.rank, lp, amount, n, det: r.det });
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

module.exports = { MODES, KEEP, JUDGE_LAG_MS, JUDGE_SPAN_MS, PENDING_MS, stateOf, modeOf, observe, versusMins, versusTailed, endlessMins, due, markDay, judgeDayOf,
  versusPending, endlessPending, judgeBoard, lineOf, S0_DEFAULT, S0_RANGE, CLOSE_GUARD_MS, s0RuleOf, s0DateOf, s0WindowFrom, firstSeen, tookOf, dayOfRow, noteTake, takeLanded, waitVerdict, newestTake, dropTake, openMatches, noteOpen, noteVoid, matchesOf, noteStall, stalledMin, CLOSED_LEAD_MS, judgeTopS0 };
