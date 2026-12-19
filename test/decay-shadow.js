'use strict';
// O1152 segment C (2026-12-04): the inactivity decay's shadow (decay-shadow.js + validate.js decayObserve / decayRound; the rule
// itself is points-plan.js decayJudgeOf, test/decay-rules.js). Nothing here may move a point.
//   [1] pure: modeOf; stateOf (a damaged state = a new one); observe (a first sight with the run's start count stamps the run's
//       growth, without it only the baseline; growth stamps the minute, three at most; a new season clears); versusMins (null =
//       never seen); endlessMins (settled runs only, the later of first / last seen, newest three)
//   [2] pure: judgeBoard -- the warm-up holds everyone; a player never seen is held 'unseen'; the rest by decayJudgeOf
//   [3] the real job (stubbed Steam), season 1 day 6: each board's top read once a day and logged (versus: one who would lose
//       6400 -> 6350, one met, one at the floor, one never seen; endless: one would lose, one met by his runs); the posts are
//       the posts of SEASON_DECAY=off (nothing applied); a second run the same day judges nothing; the day marker is saved
//   [4] a failed top read closes the day (warned, nothing judged, not again that day); the break and the warm-up read nothing;
//       SEASON_DECAY=off: no line, no state file
//   [5] the real job: a ranked versus match settled in season 1 stamps both players at the settle's minute (the observe hook)
//   [6] wiring: decayRound runs inside maintainRating (all three exits of the run reach it), decayObserve after the sprint
//       pairs; decay-state.json persisted (before err-reports.json), SEASON_DECAY a repository secret
//   [7] segment 129 P2 (pure): judgeDayOf (the day judged JUDGE_LAG_MS = 2 h after it began); the audit's case (third match played
//       19:58, settled 20:10, a run at 20:05) takes nothing; a settle past the lag with his start pending holds him that day and
//       takes nothing back; one who does not play still loses at each day's judgement; versusPending / endlessPending
//   [8] the real job: no judgement 5 minutes into the day; a ranked start of his not settled yet at the judgement holds him
//       (pending), a quick one does not; a competitive endless run of his being played holds him (the 24 h window itself is
//       covered by [7] only: the fixture's run times are on the season clock, the job's own clock is today); decayRound takes
//       its day from judgeDayOf
//   [M] mutations: the warm-up gone / unseen judged / the observe hook gone / the day marker never set / no lag / no
//       pending hold (pure and in decayRound, both boards) / the settled keys or runs ignored / a quick seat held -> red
// Usage: node test/decay-shadow.js
const fs = require('fs'), os = require('os'), path = require('path');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB.concat(['DECAY_STATE_FILE'])) delete process.env[k];
process.env.STATE_SALT = 's';
const v = require(H.VALIDATE);
const PP = require(path.join(H.ROOT, 'points-plan.js'));
const DS = require(path.join(H.ROOT, 'decay-shadow.js'));

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const J = JSON.stringify;
const DAY = 86400000, MIN = 60000;
const S1 = Date.UTC(2026, 11, 31, 12), C1 = Date.UTC(2027, 1, 2, 4);
const min = (ms) => Math.floor(ms / MIN);

// ---- [1] pure ----
function lvCase(DSm) {
  const s2 = DSm.stateOf(null, 0);
  DSm.observe(s2, [{ k: 'x', g: 1, g0: 0 }], 1, MIN, true); const a = DSm.versusTailed(s2, 'x');
  DSm.observe(s2, [{ k: 'x', g: 1 }], 1, 2 * MIN); const b = DSm.versusTailed(s2, 'x');
  DSm.observe(s2, [{ k: 'x', g: 1 }], 1, 3 * MIN, false); const c = DSm.versusTailed(s2, 'x');
  return a && b && !c;
}
{
  const st = DS.stateOf(null, 1000);
  const k = 'aa', k2 = 'bb', k3 = 'cc';
  const a1 = DS.observe(st, [{ k, g: 7, g0: 5 }, { k: k2, g: 4, g0: null }], 1, 10 * MIN);
  const a2 = DS.observe(st, [{ k, g: 12, g0: 7 }, { k: k2, g: 5, g0: 4 }], 1, 20 * MIN);
  const a3 = DS.observe(st, [{ k, g: 12, g0: 12 }], 2, 30 * MIN);
  st.vs[k3] = { s: 2, n: 1, m: [5] };
  const runs = [[1, 3, 100 * MIN, 1, 0, 0, 160 * MIN], [2, 3, 200 * MIN, 0, 0, 0, 260 * MIN], [3, 3, 300 * MIN, 1, 0, 0, 0], [4, 3, 50 * MIN, 1, 0, 0, 400 * MIN], [5, 1, 10 * MIN, 1, 0, 0, 20 * MIN]];
  T('[1] modeOf: unset / on = live; off / 0 / no / false = off; anything else (shadow, typos) = the shadow -- a typo never takes points',
    DS.modeOf('off') === 'off' && DS.modeOf(' OFF ') === 'off' && DS.modeOf('0') === 'off' && DS.modeOf(undefined) === 'live' && DS.modeOf('') === 'live' && DS.modeOf(' On ') === 'live'
    && DS.modeOf('shadow') === 'shadow' && DS.modeOf('of') === 'shadow' && DS.modeOf('1') === 'shadow');
  T('[1] stateOf: a damaged or foreign state = a new one from now; a good one kept (its maps repaired)',
    DS.stateOf({ v: 2, since: 5 }, 9).since === 9 && DS.stateOf([], 9).since === 9 && DS.stateOf({ v: 1, since: 5, vs: [] }, 9).since === 5 && J(DS.stateOf({ v: 1, since: 5, vs: [] }, 9).vs) === '{}');
  T('[1] observe: first sight with g0 stamps the run\'s growth (2), without g0 only the baseline; growth stamps the minute, 3 at most; a new season clears',
    a1 === 2 && a2 === 4 && a3 === 0 && J(st.vs[k]) === J({ s: 2, n: 12, m: [] }) && J(st.vs[k2]) === J({ s: 1, n: 5, m: [20] }),
    J(st.vs));
  T('[1] the shown-tail mark: set by a rating write in force, kept by a re-stamp (no rating write), gone with a rating write without the tail', lvCase(DS));
  T('[1] versusMins: null for one never seen, [] for another season, his minutes this season',
    DS.versusMins(st, 'zz', 1) === null && J(DS.versusMins(st, k2, 2)) === '[]' && J(DS.versusMins(st, k2, 1)) === '[20]' && J(DS.versusMins(st, k3, 2)) === '[5]');
  T('[1] endlessMins: settled runs only, the later of first / last seen, newest three',
    J(DS.endlessMins([{ runs: runs.slice(0, 3) }, { runs: runs.slice(3) }, null, { runs: 'x' }])) === J([400, 300, 160]));
}
// ---- [2] pure: judgeBoard ----
function case2(DSm) {
  const now = S1 + 6 * DAY + 5 * MIN, season = { start: S1, close: C1 };
  const rows = [{ sid: 'A', k: 'a', rank: 1, lp: 6400, placed: true, mins: [] }, { sid: 'B', k: 'b', rank: 2, lp: 6300, placed: true, mins: null },
    { sid: 'C', k: 'c', rank: 3, lp: 6200, placed: true, mins: [min(now - DAY), min(now - 2 * DAY), min(now - 3 * DAY)] }, { sid: 'D', k: 'd', rank: 4, lp: 6100, placed: true, mins: [] },
    { sid: 'E', k: 'e', rank: 5, lp: 3990, placed: true, mins: [] }];   // under diamond (the user 12-04: diamond and up only)
  const warm = DSm.judgeBoard({ since: now - 4 * DAY }, rows.map((x) => Object.assign({}, x)), season, now), j = DSm.judgeBoard({ since: now - 9 * DAY }, rows.map((x) => Object.assign({}, x)), season, now);
  return warm.warm && warm.take.length === 0 && warm.held['warm-up'] === 5 && !j.warm && j.day === 6 && J(j.take) === J([{ sid: 'A', k: 'a', rank: 1, lp: 6400, amount: 50, n: 0 }])
    && J(j.held) === J({ unseen: 1, met: 1, floor: 1, tier: 1 });
}
T('[2] judgeBoard: the warm-up holds everyone; never seen = unseen; the rest by decayJudgeOf (one loses 50, one met, one in the band, one under diamond)', case2(DS));

// ---- the real job ----
const POINTS1 = 31, ENDL1 = 32;
const placedRing = (n) => [0, 0, 0, 0, 0, 0, 0xC6, n].concat(Array.from({ length: n }, (_, i) => [7000 + i, 20, (PP.RULES_VER << 8)]).flat());
const elpRow = (placed) => PP.elpRowDetails({ n: 4, tier: 5, placed: placed ? 1 : 0, h: {} }, []);
const A = H.SID(6101), B = H.SID(6102), C = H.SID(6103), Dn = H.SID(6104), E = H.SID(6105), F = H.SID(6106);
const boards = (recs, extra) => H.shardBoards(recs || [], [{ id: 5, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] }, { id: 7, name: 'points', entries: [] },
  { id: POINTS1, name: 'points_s1', entries: [{ steamID: A, score: 6400, details: placedRing(4) }, { steamID: B, score: 6300, details: placedRing(4) },
    { steamID: C, score: 6060, details: placedRing(4) }, { steamID: Dn, score: 6050, details: placedRing(4) }] },
  { id: ENDL1, name: 'endless_rating_all_s1', entries: [{ steamID: E, score: 7000, details: elpRow(true) }, { steamID: F, score: 6900, details: elpRow(true) }] },
  { id: 8, name: 'cp_bank', entries: [] }].concat(extra || []));
// the run's season clock (SEASON_NOW) and the job's own clock (Date.now: the starts' t0 and the chain memory's run times the pending
//   holds read) at the same instant, as on the live job where they are one clock -- on the wall clock the "a run of his being played"
//   case held only while the real date was before the judged day (2027-01-06; red at +35 days). H.clockEnv stacks on any shift the
//   nightly clock run puts on this process.
const at = (ms) => Object.assign({ SEASON_NOW: new Date(ms).toISOString() }, H.clockEnv((ms - Date.now()) / 1000));
const NOW6 = S1 + 6 * DAY + 2 * 3600000 + 5 * MIN;   // the day is judged JUDGE_LAG_MS (2 h) after it began (segment 129 P2)
const decay0 = () => ({ v: 1, since: S1 - 3 * DAY, vs: { [v.pid(A)]: { s: 1, n: 9, m: [] }, [v.pid(B)]: { s: 1, n: 9, m: [min(NOW6 - DAY), min(NOW6 - 2 * DAY), min(NOW6 - 3 * DAY)] }, [v.pid(C)]: { s: 1, n: 9, m: [] } }, day: {} });
const solo0 = () => ({ hist: { [v.pid(F) + '|solo|1']: { best: [0, 0], runs: [[11, 5, NOW6 - DAY, 1, 0, 0, NOW6 - DAY], [12, 5, NOW6 - 2 * DAY, 1, 0, 0, NOW6 - 2 * DAY], [13, 5, NOW6 - 3 * DAY, 1, 0, 0, NOW6 - 3 * DAY]], old: [], t: 0 } } });
const lines = (out) => out.split('\n').filter((l) => /^decay-shadow /.test(l));
const keyPosts = (r) => r.posts.filter((p) => !/cron_pulse|FindOrCreate|details=%cc%00%00%00/.test(p.url + p.body)).map((p) => p.url + ' ' + p.body).sort();
function case3(script) {
  const r = H.runCron(boards(), { DECAY_STATE_FILE: decay0(), SOLO_FILE: solo0() }, at(NOW6), script, 'decay-shadow');
  const off = H.runCron(boards(), { DECAY_STATE_FILE: decay0(), SOLO_FILE: solo0() }, Object.assign(at(NOW6), { SEASON_DECAY: 'off' }), script, 'decay-shadow');
  const again = H.runCron(boards(), H.advance(r.state, 5 * MIN), at(NOW6 + 5 * MIN), script, 'decay-shadow');
  return { r, off, again, l: lines(r.out), la: lines(again.out) };
}
{
  const c = case3(null), L = c.l, plog = (s) => v.pid(s).slice(0, 8);
  const vs = L.find((l) => / versus season 1 day 6:/.test(l)) || '', en = L.find((l) => / endless season 1 day 6:/.test(l)) || '';
  T('[3] versus: top 4 read once, one would lose (6400 -> 6350, 0 in the window); met / floor / unseen held',
    c.r.code === 0 && vs.indexOf('top 4 read, 1 would lose [#1 ' + plog(A) + ' 6400 -> 6350 (0 in the window)]; held: floor 1, met 1, unseen 1') >= 0, vs + ' | ' + c.r.out.slice(-600));
  T('[3] endless: top 2 read, the one with no runs would lose 7000 -> 6950, the one with three runs this week met',
    en.indexOf('top 2 read, 1 would lose [#1 ' + plog(E) + ' 7000 -> 6950 (0 in the window)]; held: met 1') >= 0, en);
  T('[3] nothing applied: the posts are those of SEASON_DECAY=off; no line there', c.off.code === 0 && J(keyPosts(c.r)) === J(keyPosts(c.off)) && lines(c.off.out).length === 0);
  const day = (c.r.state.DECAY_STATE_FILE || {}).day || {};
  T('[3] the day marker saved (1:versus 6, 1:endless 6); the next run that day judges nothing', day['1:versus'] === 6 && day['1:endless'] === 6 && c.again.code === 0 && c.la.length === 0, J(day) + ' ' + J(c.la));
  T('[3] D (never seen) got a baseline from the career count, no stamp', J((c.r.state.DECAY_STATE_FILE.vs || {})[v.pid(Dn)]) === J({ s: 1, n: 0, m: [] }));
}
// ---- [4] ----
{
  const rf = H.runCron(boards(), { DECAY_STATE_FILE: decay0() }, Object.assign(at(NOW6), { STUB_FAIL: J({ points_s1: 500 }) }), null, 'decay-shadow');
  const dayF = ((rf.state.DECAY_STATE_FILE || {}).day || {});
  T('[4] a failed top read: warned, nothing judged on that board, the day closed (not again today); the other board judged',
    rf.code === 0 && /decay versus: the top could not be read/.test(rf.out) && !/ versus season 1 day 6:/.test(rf.out) && dayF['1:versus'] === 6 && / endless season 1 day 6:/.test(rf.out), rf.out.slice(-500));
  const rb = H.runCron(boards(), { DECAY_STATE_FILE: decay0() }, at(Date.UTC(2026, 11, 31, 8)), null, 'decay-shadow');
  const rw = H.runCron(boards(), {}, at(NOW6), null, 'decay-shadow');
  const ro = H.runCron(boards(), {}, Object.assign(at(NOW6), { SEASON_DECAY: 'off' }), null, 'decay-shadow');
  T('[4] the break: nothing (no line, no marker)', rb.code === 0 && lines(rb.out).length === 0 && J((rb.state.DECAY_STATE_FILE || {}).day || {}) === '{}');
  T('[4] a new state = the warm-up: nothing read or judged, the state saved with since = now', rw.code === 0 && lines(rw.out).length === 0 && (rw.state.DECAY_STATE_FILE || {}).since === NOW6 && J(rw.state.DECAY_STATE_FILE.day) === '{}');
  T('[4] SEASON_DECAY=off: no line, no state file', ro.code === 0 && lines(ro.out).length === 0 && ro.state.DECAY_STATE_FILE === undefined);
}
// ---- [5] the observe hook through a real ranked settle ----
function match(mt, hash, ros) {
  const sc = ros.map((_, i) => 6000 - 1000 * i);
  const S = ros.map((s, seat) => ({ sid: s, d: H.rec(0xB2, mt, hash, seat, 0, false, ros, sc) }));
  const R = ros.map((s, seat) => ({ sid: s, d: H.rec(0xB1, mt, hash, seat, seat + 1, seat === 0, ros, sc) }));
  return { S, R, all: S.concat(R), mh: hash | 0 };
}
function case5(script) {
  const P = H.SID(6201), Q = H.SID(6202), m = match(2, 0x62101, [P, Q]), t0 = S1 + 2 * DAY + 3 * 3600000;
  const r0 = H.runCron(boards(m.S), { DECAY_STATE_FILE: { v: 1, since: S1 - DAY, vs: {}, day: {} } }, at(t0), script, 'decay-shadow');
  const r1 = H.runCron(boards(m.all), H.advance(r0.state, 15 * MIN), at(t0 + 15 * MIN), script, 'decay-shadow');
  const vs = ((r1.state.DECAY_STATE_FILE || {}).vs) || {};
  return { r1, vs, P, Q, want: min(t0 + 15 * MIN) };
}
{
  const c = case5(null);
  T('[5] a ranked versus match settled in season 1: both players stamped at the settle run\'s minute (their first sight: the run\'s growth)',
    c.r1.code === 0 && J(c.vs[v.pid(c.P)]) === J({ s: 1, n: 1, m: [c.want] }) && J(c.vs[v.pid(c.Q)]) === J({ s: 1, n: 1, m: [c.want] }) && /decay-shadow: 2 ranked versus settle\(s\) stamped/.test(c.r1.out),
    J(c.vs) + ' ' + c.r1.out.slice(-800));
}
{
  // one run that settles a ranked match AND judges the day (the main path: the observe hook, then maintainRating's round)
  const P = H.SID(6301), Q = H.SID(6302), m = match(2, 0x63101, [P, Q]), t0 = NOW6 - 15 * MIN;
  const go = (extra) => {
    const r0 = H.runCron(boards(m.S), { DECAY_STATE_FILE: decay0(), SOLO_FILE: solo0() }, Object.assign(at(t0 - DAY), extra || {}), null, 'decay-shadow');
    return H.runCron(boards(m.all), H.advance(r0.state, DAY + 15 * MIN), Object.assign(at(NOW6), extra || {}), null, 'decay-shadow');
  };
  const on = go(null), off = go({ SEASON_DECAY: 'off' });
  T('[5] a run that settles a ranked match and judges the day: settled (both players stamped, the day judged and logged), its posts those of SEASON_DECAY=off',
    on.code === 0 && off.code === 0 && / versus season 1 day 6: top 4 read/.test(on.out) && /decay-shadow: 2 ranked versus settle\(s\) stamped/.test(on.out)
    && keyPosts(on).length > 0 && J(keyPosts(on)) === J(keyPosts(off)), J([keyPosts(on).length, keyPosts(off).length]) + ' ' + on.out.slice(-600));
}
// ---- [6] wiring ----
{
  const src = fs.readFileSync(H.VALIDATE, 'utf8'), yml = fs.readFileSync(path.join(H.ROOT, '.github', 'workflows', 'validate.yml'), 'utf8');
  const up = src.indexOf('const elpUpkeepRun = async (st) => {'), upEnd = src.indexOf('\n  };\n', up), upBody = src.slice(up, upEnd);
  const sprintEnd = src.indexOf("-- the pairs stay as they were (O1107)'); }\n  }\n"), obs = src.indexOf('decayObserve(ratingSids);');
  const calls = (src.match(/await elpUpkeep\((st0|soloState)\)/g) || []).length;
  T('[6] decayRound at the end of the endless lane (elpUpkeepRun; elpUpkeep on the two quiet exits and the main path: 3 calls); decayObserve right after the sprint pairs',
    /if \(await decayRound\(st\)\) ch = true;[^\n]*\n\s*return ch;\s*$/.test(upBody) && calls === 3 && sprintEnd > 0 && obs > sprintEnd && obs - sprintEnd < 80);
  T('[6] decay-state.json persisted before err-reports.json; SEASON_DECAY the repository secret on the run step',
    /for f in [^\n]*\bdecay-state\.json err-reports\.json/.test(yml) && /\n {10}SEASON_DECAY: \$\{\{ secrets\.SEASON_DECAY \}\}\n/.test(yml) && !/vars\.SEASON_DECAY/.test(yml));
}

// ---- [7] segment 129 P2 (pure): the day judged JUDGE_LAG_MS after it began; a player with a match not settled yet held that day ----
const D6 = S1 + 6 * DAY;   // day 6 of season 1 begins (20:00 Beijing)
// one player at #1 (6400, placed): two ranked versus matches settled earlier in the window; his third ends at 19:58 (D6 - 2 min)
//   and settles at o.settle (null = never); his start stays unsettled (the starts file) until then when o.pending. The job runs
//   every 5 minutes from D6 + 5 min through day 7 + 3 h, as validate.js decayRound wires the pieces. -> { take: [[day, minute
//   after the day began]], held: { why: count } }
function lagCase(DSm, o) {
  const st = DSm.stateOf(null, S1 - 3 * DAY), k = 'p1', season = { start: S1, close: C1 }, out = { take: [], held: {} };
  DSm.observe(st, [{ k, g: 1, g0: 0 }], 1, D6 - 3 * DAY);
  DSm.observe(st, [{ k, g: 2 }], 1, D6 - 2 * DAY);
  let settled = false;
  for (let t = D6 + 5 * MIN; t <= D6 + DAY + 3 * 3600000; t += 5 * MIN) {
    if (!settled && o.settle != null && t >= o.settle) { DSm.observe(st, [{ k, g: 3 }], 1, t); settled = true; }
    const day = DSm.judgeDayOf(S1, t);
    if (!DSm.due(st, 1, 'versus', day)) continue;
    DSm.markDay(st, 1, 'versus', day);
    const starts = (o.pending && !settled) ? { m1: { t0: D6 - 20 * MIN, mt: 2, roster: { 0: k, 1: 'q1' } } } : {};
    const pend = DSm.versusPending(starts, new Set(), t, () => true);
    const j = DSm.judgeBoard(st, [{ sid: 'P', k, rank: 1, lp: 6400, placed: true, mins: DSm.versusMins(st, k, 1), hold: pend.has(k) ? 'pending' : null }], season, t);
    for (const x of j.take) out.take.push([j.day, Math.round((t - (S1 + j.day * DAY)) / MIN)]);
    for (const w of Object.keys(j.held)) out.held[w] = (out.held[w] | 0) + j.held[w];
  }
  return out;
}
const lagA = (DSm) => lagCase(DSm, { settle: D6 + 10 * MIN });   // the audit's case: 19:58 played, 20:10 settled, a run at 20:05
const lagB = (DSm) => lagCase(DSm, { settle: D6 + 155 * MIN, pending: true });   // settled at 22:35, past the lag: his start pending at 22:00
function pendCase(DSm) {
  const ps = { m1: { t0: 1000 * MIN, mt: 2, roster: { 0: 'a', 1: 'b' } }, m2: { t0: 1000 * MIN, mt: 2, roster: { 0: 'c' } }, m3: { t0: 1000 * MIN - DSm.PENDING_MS - MIN, mt: 2, roster: { 0: 'd' } },
    '~m4': { t0: 1000 * MIN, roster: { 0: 'e' } }, m5: { t0: 1000 * MIN, mt: 9, roster: { 0: 'f', 1: 'g' } }, m6: { t0: 0, mt: 2, roster: { 0: 'h' } } };
  const ranked = (mt, seat) => mt === 2 || (mt === 9 && seat === 0);
  return J([...DSm.versusPending(ps, new Set(['m2']), 1000 * MIN + 5 * MIN, ranked)].sort());
}
const endCase = (DSm) => {
  const n = 5000 * MIN, h = { runs: [[1, 3, n - 3 * DAY, 1, 0, 0, n - 3 * DAY], [2, 3, n - DAY - 60 * MIN, 0, 0, 0, n - DAY - 60 * MIN, 2]] };   // run 2: parked at a save point (flag 2), its last segment 25 h ago
  return [DSm.endlessPending([h], n), DSm.endlessPending([h, { runs: [[3, 2, n - 40 * MIN, 0, 0, 0, n - 30 * MIN]] }], n), DSm.endlessPending([{ runs: [[4, 2, n - 40 * MIN, 1, 0, 0, n - 30 * MIN]] }], n)];
};
{
  T('[7] judgeDayOf: none before the season or before JUDGE_LAG_MS (2 h) into the day; the day from then on',
    DS.JUDGE_LAG_MS === 2 * 3600000 && DS.judgeDayOf(S1, S1 - MIN) === -1 && DS.judgeDayOf(S1, D6 + 5 * MIN) === -1 && DS.judgeDayOf(S1, D6 + DS.JUDGE_LAG_MS - 1) === -1
    && DS.judgeDayOf(S1, D6 + DS.JUDGE_LAG_MS) === 6 && DS.judgeDayOf(S1, D6 + DAY - 1) === 6 && DS.judgeDayOf(S1, D6 + DAY + MIN) === -1);
  const a = lagA(DS), b = lagB(DS), c = lagCase(DS, { settle: null });
  T('[7] the audit\'s case (third match played 19:58, settled 20:10, the job runs at 20:05): nothing taken that day or the next', J(a.take) === '[]' && a.held.met === 2, J(a));
  T('[7] settled at 22:35 (past the lag): his start still pending at the 22:00 judgement -> held that day, met the next; nothing taken', J(b.take) === '[]' && b.held.pending === 1 && b.held.met === 1, J(b));
  T('[7] one who does not play still loses on time: day 6 and day 7, each at its judgement 2 h into the day', J(c.take) === J([[6, 120], [7, 120]]), J(c));
  T('[7] versusPending: ranked seats of a start not settled yet, begun within PENDING_MS; a settled key / an old start / a note / a quick seat / no start time hold nobody',
    pendCase(DS) === J(['a', 'b', 'f']), pendCase(DS));
  T('[7] endlessPending: a run of his not settled yet, seen within PENDING_MS (a settled run, a run parked 25 h ago hold nobody)', J(endCase(DS)) === J([false, true, false]), J(endCase(DS)));
}
// ---- [8] segment 129 P2 through the real job: no judgement before the lag; a ranked start of his not settled yet holds him ----
function case9(script) {
  const P = H.SID(6401), m = match(2, 0x64101, [A, P]);
  const early = H.runCron(boards(), { DECAY_STATE_FILE: decay0(), SOLO_FILE: solo0() }, at(D6 + 5 * MIN), script, 'decay-shadow');
  const r0 = H.runCron(boards(m.S), { DECAY_STATE_FILE: decay0(), SOLO_FILE: solo0() }, at(NOW6 - 30 * MIN), script, 'decay-shadow');
  const r1 = H.runCron(boards(m.S), H.advance(r0.state, 30 * MIN), at(NOW6), script, 'decay-shadow');
  // endless: E (would lose, no runs settled) with a run of his being played (seen 30 minutes ago, not settled)
  const soloE = solo0(); soloE.hist[v.pid(E) + '|solo|1'] = { best: [0, 0], runs: [[21, 4, NOW6 - 40 * MIN, 0, 0, 0, NOW6 - 30 * MIN]], old: [], t: 0 };
  const rE = H.runCron(boards(), { DECAY_STATE_FILE: decay0(), SOLO_FILE: soloE }, at(NOW6), script, 'decay-shadow');
  // a quick match of his not settled yet holds nobody (it would not count toward the three either)
  const Pq = H.SID(6402), mq = match(1, 0x64102, [A, Pq]);
  const q0 = H.runCron(boards(mq.S), { DECAY_STATE_FILE: decay0(), SOLO_FILE: solo0() }, at(NOW6 - 30 * MIN), script, 'decay-shadow');
  const rQ = H.runCron(boards(mq.S), H.advance(q0.state, 30 * MIN), at(NOW6), script, 'decay-shadow');
  return { early, r0, r1, rE, rQ, l1: lines(r1.out), le: lines(early.out), lE: lines(rE.out), lQ: lines(rQ.out) };
}
{
  const c = case9(null), plog = (s) => v.pid(s).slice(0, 8);
  const vs = c.l1.find((l) => / versus season 1 day 6:/.test(l)) || '';
  T('[8] a run 5 minutes into the day judges nothing (no line, no marker): the day waits for its lag',
    c.early.code === 0 && c.le.length === 0 && J(((c.early.state.DECAY_STATE_FILE || {}).day) || {}) === '{}', J(c.le));
  T('[8] his ranked match started 21:35 and not settled at the 22:05 judgement: held (pending), nobody would lose',
    c.r0.code === 0 && c.r1.code === 0 && lines(c.r0.out).length === 0 && vs.indexOf('top 4 read, 0 would lose; held: floor 1, met 1, pending 1, unseen 1') >= 0 && vs.indexOf(plog(A)) < 0, vs + ' | ' + c.r1.out.slice(-600));
  const en = c.lE.find((l) => / endless season 1 day 6:/.test(l)) || '';
  const vq = c.lQ.find((l) => / versus season 1 day 6:/.test(l)) || '';
  T('[8] a quick match of his not settled yet at the judgement holds nobody: he would lose as ever',
    c.rQ.code === 0 && vq.indexOf('top 4 read, 1 would lose [#1 ' + plog(A) + ' 6400 -> 6350') >= 0 && !/pending/.test(vq), vq + ' | ' + c.rQ.out.slice(-400));
  T('[8] endless: a run of his being played (not settled, seen 30 minutes ago) at the judgement: held (pending), nobody would lose',
    c.rE.code === 0 && en.indexOf('top 2 read, 0 would lose; held: met 1, pending 1') >= 0, en + ' | ' + c.rE.out.slice(-600));
  const src = fs.readFileSync(H.VALIDATE, 'utf8');
  T('[8] wiring: decayRound takes its day from judgeDayOf, never the day the instant is in',
    (src.match(/day = decayShadow\.judgeDayOf\(season\.start, now\)/g) || []).length === 2 && !/day = pointsPlan\.decayDayOf\(season\.start, now\)/.test(src));
}

// ---- [M] mutations ----
{
  const ROOT = H.ROOT.replace(/\\/g, '/');
  const mutant = (file, pairs) => {
    const src = path.join(H.ROOT, file);
    let m = fs.readFileSync(src, 'utf8');
    for (const [a, b] of pairs) { if (m.indexOf(a) < 0) throw new Error('mutation anchor missing: ' + a.slice(0, 80)); m = m.split(a).join(b); }
    m = m.replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/__dirname/g, JSON.stringify(ROOT));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'decay-shadow-mut-')), p = path.join(dir, file);
    fs.writeFileSync(p, m);
    return { p, done: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} } };
  };
  const caught = (label, file, pairs, red) => {
    let mu = null;
    try { mu = mutant(file, pairs); T('[M] ' + label, red(mu.p)); } catch (e) { bad('[M] ' + label + ': ' + e.message); } finally { if (mu) mu.done(); }
  };
  const withDS = (dsPath) => {   // a validate.js that requires the mutated decay-shadow.js
    const vm = mutant('validate.js', [["const decayShadow = require('./decay-shadow.js');", 'const decayShadow = require(' + J(dsPath.replace(/\\/g, '/')) + ');']]);
    return vm;
  };
  caught('the shown-tail mark never cleared (a rating write without the tail keeps it) -> [1] red', 'decay-shadow.js', [[' else if (live === false && e.lv) delete e.lv;', '']], (p) => !lvCase(require(p)));
  caught('the warm-up gone in judgeBoard -> [2] red', 'decay-shadow.js', [["    if (out.warm) { hold('warm-up'); continue; }\n", '']], (p) => !case2(require(p)));
  // segment 129 P2
  caught('no lag (the day judged at its first run) -> [7] the audit\'s case takes 50 at 20:05 (red)', 'decay-shadow.js', [['const JUDGE_LAG_MS = 2 * 3600000;', 'const JUDGE_LAG_MS = 0;']],
    (p) => J(lagA(require(p)).take) === J([[6, 5]]));
  caught('versusPending holds nobody -> [7] the 22:35 settle takes 50 at 22:00 (red)', 'decay-shadow.js', [['  for (const m of Object.keys(pending || {})) {', '  for (const m of []) {']],
    (p) => J(lagB(require(p)).take) === J([[6, 120]]));
  caught('versusPending ignores the settled keys -> [7] a settled match still holds (red)', 'decay-shadow.js', [[' || (processed && processed.has(m))) continue;', ') continue;']],
    (p) => pendCase(require(p)) !== J(['a', 'b', 'f']));
  caught('endlessPending ignores the settled mark -> [7] a settled run holds (red)', 'decay-shadow.js', [['    if (!Array.isArray(r) || r[3]) continue;\n    const t = Math.max(Number(r[2]) || 0, Number(r[6]) || 0);\n    if (t > 0 && nowMs - t <= PENDING_MS) return true;', '    if (!Array.isArray(r)) continue;\n    const t = Math.max(Number(r[2]) || 0, Number(r[6]) || 0);\n    if (t > 0 && nowMs - t <= PENDING_MS) return true;']],
    (p) => J(endCase(require(p))) !== J([false, true, false]));
  caught('decayRound takes the day the instant is in (no lag) -> [8] a run 5 minutes into the day judges (red)', 'validate.js',
    [['day = decayShadow.judgeDayOf(season.start, now)', 'day = pointsPlan.decayDayOf(season.start, now)']], (p) => case9(p).le.length > 0);
  caught('the versus pending hold gone in decayRound -> [8] he would lose (red)', 'validate.js',
    [["const hold = pendV.has(k) ? 'pending' : !live ?", 'const hold = !live ?']], (p) => { const c = case9(p); return c.l1.some((l) => / versus season 1 day 6: top 4 read, 1 would lose/.test(l)); });
  caught('the endless pending hold gone in decayRound -> [8] he would lose (red)', 'validate.js',
    [["hold: pend ? 'pending' : (live && !(r && r.decay))", 'hold: (live && !(r && r.decay))']], (p) => { const c = case9(p); return c.lE.some((l) => / endless season 1 day 6: top 2 read, 1 would lose/.test(l)); });
  caught('every seat of a pending start holds (quick ones too) -> [8] the quick match holds him (red)', 'validate.js',
    [['(mt, seat) => !isEndlessMt(mt) && seatAppliesLp(mt, seat)', '() => true']], (p) => { const c = case9(p); return c.lQ.some((l) => / versus season 1 day 6: top 4 read, 0 would lose; held: .*pending 1/.test(l)); });
  caught('the job\'s warm-up gate gone -> a new state reads and logs the top (red)', 'validate.js',
    [['      if (now < ds.since + D.GRACE_DAYS * pointsPlan.DECAY_DAY_MS) { if (dirty) saveDecayState(ds); return false; }', '']],
    (p) => { const r = H.runCron(boards(), {}, at(NOW6), p, 'decay-shadow'); return lines(r.out).length > 0; });
  {
    let dm = null, vm = null;
    try {
      dm = mutant('decay-shadow.js', [["    if (r.mins == null) { hold('unseen'); continue; }\n", "    if (r.mins == null) r.mins = [];\n"]]);
      vm = withDS(dm.p);
      const c = case3(vm.p);
      T('[M] the unseen judged -> [3] versus line changes (red)', !c.l.some((l) => /held: floor 1, met 1, unseen 1/.test(l)));
    } catch (e) { bad('[M] unseen: ' + e.message); } finally { if (vm) vm.done(); if (dm) dm.done(); }
  }
  caught('the observe hook gone -> [5] no stamps', 'validate.js', [['  decayObserve(ratingSids);   // O1152 segment C', '  // gone']],
    (p) => { const c = case5(p); return J(c.vs[v.pid(c.P)] || null) !== J({ s: 1, n: 1, m: [c.want] }); });
  caught('the day marker never set -> [3] the next run judges again', 'validate.js', [['        decayShadow.markDay(ds, S, mode, day); dirty = true;', '        dirty = true;']],
    (p) => { const c = case3(p); return c.la.length > 0; });
}

console.log(failN ? ('decay-shadow: ' + failN + ' FAIL') : 'decay-shadow: all ok');
process.exit(failN ? 1 : 0);
