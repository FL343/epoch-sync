'use strict';
// ============================================================
// endless-cup.js - O180 Gold Rush Cup (client knife 5.1c-1, 2026-10-18): weekly competitive boards -> weekly settle -> name marks
// ============================================================
// The companion repo's KNIFE_51_SEASON_BOARDS_PLAN (sections 0c / 4.2 / 4.2b) in cron terms: every competitive endless settle on
// the EA app id also KeepBest-writes this week's board (<ladder>_w<YYYYWW>); the first run after a week ends settles it: a family
// is HELD with >= THR_SOLO players / THR_TEAM teams, its top PODIUM places win a name mark (endless_cup_honor, one row per winner,
// worn until the next settle); a carrier row (endless_cup) tells the client this week, the thresholds, the entrants and which
// editions were held. A seedcap conviction revokes the mark of the run that won it; the place is not re-awarded.
//   [1] week math: ISO weeks across year ends, Monday 00:00 UTC boundary, round trips, editions from 2026-W47
//   [2] standings: solo per player, teams per roster set (best row, members holding a row), rows without a block, podium ranking
//   [3] verdict: thresholds, podium places (ties share, next place skips), entry cap
//   [4] marks + honor rows: best place per family, revoked out, encode / decode, upkeep plan (write once, delete stale)
//   [5] carrier + held masks + revoke + prune
//   [6] wiring pins: EA-only, every exit path, weekly twin beside the season twin, conviction path, provisioning, edition gate
//   [7] e2e over the REAL validate.js main() (offline board stub): a settle-free tick in the next week settles the cup (held /
//       not held), writes the honor rows + carrier; a current second tick writes nothing; the week after deletes the old marks;
//       a revoked winner gets no row (and loses his)
//   [8] e2e settle: a duo competitive segment writes this week's duo board (created on the fly, team block, id kept in the
//       chain memory) and the carrier counts one team
//   [9] mutation self-checks
//   [10] cloud audit Q392: every written state file of the e2e runs is free of raw steamIDs (pod / rv / hw.ok hold pids); a write owed
//       past the settle run reaches the right steamID; a cup written before Q392 is scrubbed; mutation self-checks over main()
//   [11] 2026-12-07 (edition 3 lost six marks): a winner of two editions in a row keeps this week's row -- his last week's row is
//       written over, never deleted after the write (unit + e2e over main() + mutation)
//   [12] O1242 F2 / F3 (the review of [11]): a landed winner whose row reads as another week's is written again; a winner whose row
//       this job deleted for a ban is written again once unbanned whatever a lagging read shows; a deleted row is not deleted again
//       while a read lags (unit + e2e over main() + mutations)
// Usage: node test/endless-cup.js
// ============================================================
const fs = require('fs'), path = require('path');
const S = require('./lib/settle-stub.js');
for (const k of S.SCRUB) delete process.env[k];
process.env.STATE_SALT = 's';
const v = require(path.join(__dirname, '..', 'validate.js'));
const attest = require(path.join(__dirname, '..', 'attest.js'));

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const eq = (label, got, exp) => { const a = JSON.stringify(got), b = JSON.stringify(exp); if (a === b) ok(label + ' = ' + a); else bad(label + ' = ' + a + ' (EXPECT ' + b + ')'); };
const C = v.CUP;
const SID = S.SID;

// ---- [1] week math ----
console.log('-- [1] week math --');
{
  const W = (iso) => v.cupWeekId(Date.parse(iso));
  eq('[1] EA day Tue 2026-11-17 is week 2026-W47', W('2026-11-17T12:00:00Z'), 202647);
  eq('[1] Monday 00:00 UTC opens the week / Sunday 23:59:59 is the week before', [W('2026-11-16T00:00:00Z'), W('2026-11-15T23:59:59Z')], [202647, 202646]);
  eq('[1] 2026 has 53 weeks (Thu 2026-12-31 and Fri 2027-01-01 are W53; Mon 2027-01-04 is 2027-W01)', [W('2026-12-31T10:00:00Z'), W('2027-01-01T10:00:00Z'), W('2027-01-04T00:00:00Z')], [202653, 202653, 202701]);
  eq('[1] a January day in the previous ISO year (Sun 2021-01-03 = 2020-W53)', W('2021-01-03T23:00:00Z'), 202053);
  eq('[1] week start of 2026-W47 = Mon 2026-11-16 00:00 UTC', new Date(v.cupWeekStart(202647)).toISOString(), '2026-11-16T00:00:00.000Z');
  let rt = true;
  for (let t = Date.parse('2025-12-01T00:00:00Z'); t < Date.parse('2028-02-01T00:00:00Z'); t += 86400000) { const w = v.cupWeekId(t); if (v.cupWeekId(v.cupWeekStart(w)) !== w || v.cupWeekStart(w) > t || t - v.cupWeekStart(w) >= 7 * 86400000) { rt = false; break; } }
  T('[1] every day 2025-12 .. 2028-01: its week starts on or before it, less than 7 days before, and round-trips', rt);
  eq('[1] next / back across the year end', [v.cupNextWeek(202653), v.cupWeekBack(202701, 1), v.cupWeekBack(202647, 3)], [202701, 202653, 202644]);
  eq('[1] editions: W46 none, W47 = 1, W53 = 7, 2027-W01 = 8', [v.cupEdition(202646), v.cupEdition(202647), v.cupEdition(202653), v.cupEdition(202701)], [0, 1, 7, 8]);
  eq('[1] weekly board name = ladder + _w + week (a _test ladder keeps its suffix first)', [v.cupWeekBoardName('endless_comp_solo', 202647), v.cupWeekBoardName('endless_comp_duo_test', 202701)], ['endless_comp_solo_w202647', 'endless_comp_duo_test_w202701']);
}

// ---- [2] standings ----
console.log('-- [2] standings --');
const team = (sids) => [0, 0].concat(v.teamBlock(sids));
{
  const solo = v.cupStandings([{ sid: SID(1), score: 300 }, { sid: SID(2), score: 500 }, { sid: SID(3), score: 0 }], 1);
  eq('[2] solo: a group per player with a positive score, best first', solo.groups.map((g) => [g.score, g.sids]), [[500, [SID(2)]], [300, [SID(1)]]]);
  const A = SID(11), B = SID(12), Cc = SID(13), D = SID(14), N = SID(15);
  // A+B best 20 (A's row), B's own best 25 with C, D wrote with the named-only N (N holds no row)
  const rows = [{ sid: A, score: 20, det: team([A, B]) }, { sid: B, score: 25, det: team([B, Cc]) }, { sid: Cc, score: 25, det: team([B, Cc]) }, { sid: D, score: 18, det: team([D, N]) }];
  const st = v.cupStandings(rows, 2);
  eq('[2] team: a group per roster set (B+C 25, A+B 20 via A\'s row, D+N 18); n counts teams', [st.n, st.groups.map((g) => [g.score, g.sids.slice().sort()])], [3, [[25, [B, Cc].sort()], [20, [A, B].sort()], [18, [D]]]]);
  T('[2] team: a roster member holding no row on the board (named-only) is not in the group\'s sids', st.groups[2].sids.indexOf(N) < 0);
  const nb = v.cupStandings([{ sid: A, score: 9, det: [9, 0] }, { sid: B, score: 9, det: team([Cc, D]) }], 2);
  T('[2] team: a row without a block, or whose block does not hold its owner, is a group of its own', nb.n === 2 && nb.groups.every((g) => g.sids.length === 1));
  eq('[2] teamBlockSids round-trips the cron team block', v.teamBlockSids(team([A, B, Cc])), [A, B, Cc]);
  T('[2] teamBlockSids rejects a foreign magic / short block', v.teamBlockSids([0, 0, 0x55 | (1 << 8) | (2 << 16), 1, 2, 3, 4]) === null && v.teamBlockSids([0, 0, 0xD4 | (1 << 8) | (3 << 16), 1, 2]) === null);
}

// ---- [3] verdict ----
console.log('-- [3] verdict --');
const soloRows = (n, scoreOf) => Array.from({ length: n }, (_, i) => ({ sid: SID(100 + i), score: scoreOf ? scoreOf(i) : 1000 - i }));
const thr = { solo: C.THR_SOLO, team: C.THR_TEAM_V1, podium: C.PODIUM };
{
  const under = v.cupVerdict({ 1: soloRows(C.THR_SOLO - 1) }, thr);
  T('[3] ' + (C.THR_SOLO - 1) + ' solo players: not held, no podium, entrants recorded', under.h[0] === 0 && !under.pod[1] && under.n[0] === C.THR_SOLO - 1);
  const at = v.cupVerdict({ 1: soloRows(C.THR_SOLO) }, thr);
  T('[3] ' + C.THR_SOLO + ' solo players: held, podium = the top three', at.h[0] === 1 && JSON.stringify(at.pod[1].map((e) => [e[0], e[2]])) === JSON.stringify([[1, [SID(100)]], [2, [SID(101)]], [3, [SID(102)]]]));
  const tie = v.cupVerdict({ 1: soloRows(C.THR_SOLO, (i) => (i < 2 ? 900 : 800 - i)) }, thr);
  eq('[3] a tie shares the place, the next place skips (1, 1, 3)', tie.pod[1].map((e) => e[0]), [1, 1, 3]);
  const tie2 = v.cupVerdict({ 1: soloRows(C.THR_SOLO, (i) => (i === 0 ? 990 : i < 3 ? 900 : 800 - i)) }, thr);
  eq('[3] (1, 2, 2) -> the next row is 4th, no third mark', tie2.pod[1].map((e) => e[0]), [1, 2, 2]);
  const storm = v.cupVerdict({ 1: soloRows(C.THR_SOLO, () => 500) }, thr);
  T('[3] a tie storm (everyone level) caps at MAX_ENTRIES entries', storm.pod[1].length === C.MAX_ENTRIES && storm.pod[1].every((e) => e[0] === 1));
  const teams = []; for (let i = 0; i < C.THR_TEAM_V1; i++) { const a = SID(300 + 2 * i), b = SID(301 + 2 * i); teams.push({ sid: a, score: 500 - i, det: team([a, b]) }, { sid: b, score: 500 - i, det: team([a, b]) }); }
  const dv = v.cupVerdict({ 2: teams }, thr), dv2 = v.cupVerdict({ 2: teams.slice(2) }, thr);
  T('[3] ' + C.THR_TEAM_V1 + ' duo teams (' + teams.length + ' rows): held, the champion entry is the whole team', dv.h[1] === 1 && dv.n[1] === C.THR_TEAM_V1 && dv.pod[2][0][2].slice().sort().join() === [SID(300), SID(301)].sort().join());
  T('[3] ' + (C.THR_TEAM_V1 - 1) + ' duo teams: not held (teams count, not rows)', dv2.h[1] === 0 && dv2.n[1] === C.THR_TEAM_V1 - 1);
}

// ---- [4] marks + honor rows ----
console.log('-- [4] marks + honor rows --');
{
  const vd = { n: [40, 15, 0, 0], h: [1, 1, 0, 0], pod: { 1: [[1, 900, [SID(1)]], [2, 800, [SID(2)]], [3, 700, [SID(3)]]], 2: [[1, 600, [SID(2), SID(9)]], [2, 500, [SID(1), SID(2)]]] } };
  const mk = v.cupMarksOf(vd, [SID(3)]);
  eq('[4] marks: per family the best place, by family; a revoked winner out', mk, { [SID(1)]: [{ pc: 1, place: 1 }, { pc: 2, place: 2 }], [SID(2)]: [{ pc: 1, place: 2 }, { pc: 2, place: 1 }], [SID(9)]: [{ pc: 2, place: 1 }] });
  const det = v.cupHonorEncode(202647, mk[SID(1)]);
  eq('[4] honor row details [magic | ver << 8, week, (pc << 8 | place) ...]', det, [C.HONOR_MAGIC | (C.VER << 8), 202647, (1 << 8) | 1, (2 << 8) | 2]);
  eq('[4] honor decode', v.cupHonorDecode(202647, det), { week: 202647, marks: [{ pc: 1, place: 1 }, { pc: 2, place: 2 }] });
  T('[4] honor decode rejects another magic / version 0', v.cupHonorDecode(1, [0xEC, 202647, 257]) === null && v.cupHonorDecode(1, [C.HONOR_MAGIC, 202647, 257]) === null);
  const existing = {
    [SID(1)]: { s: 202647, det: det },                                                  // current -> kept
    [SID(2)]: { s: 202646, det: v.cupHonorEncode(202646, [{ pc: 1, place: 1 }]) },     // last week's row of a winner -> written over, NOT deleted (12-07, see [11])
    [SID(8)]: { s: 202646, det: v.cupHonorEncode(202646, [{ pc: 3, place: 3 }]) },     // last week's row, no mark now -> deleted
  };
  const plan = v.cupHonorPlan(existing, mk, 202647, { [SID(9)]: 1 });
  eq('[4] upkeep: a no-mark row deleted, a current row kept, a winner\'s stale row written over (not deleted), an absent row written once (one already written this week is not written back)', [plan.deletes.sort(), plan.keep, plan.writes.map((w) => w.sid)], [[SID(8)], [SID(1)], [SID(2)]]);
}

// ---- [5] carrier + held masks + revoke + prune ----
console.log('-- [5] carrier + held masks + revoke + prune --');
{
  const cup = { s: 202648, w: { 202647: { n: [40, 3, 0, 0], h: [1, 0, 0, 0], pod: {} }, 202648: { n: [45, 16, 0, 0], h: [1, 1, 0, 0], pod: {} } } };
  eq('[5] held masks relative to week 202649 (bit 0 = 202648, bit 1 = 202647)', v.cupHeldMasks(cup, 202649), [3, 1, 0, 0]);
  const det = v.cupCarrierEncode({ week: 202649, thrSolo: 40, thrTeam: 15, podium: 3, n: [12, 2, 0, 1], held: [3, 1, 0, 0], settled: 202648 });
  eq('[5] carrier details', det, [C.CARRIER_MAGIC | (C.VER << 8), 202649, 40, 15, 3, 12, 2, 0, 1, 3, 1, 0, 0, 202648]);
  const dec = v.cupCarrierDecode(202649, det);
  T('[5] carrier decode round-trips', dec && dec.week === 202649 && dec.thrSolo === 40 && dec.thrTeam === 15 && dec.podium === 3 && dec.n.join() === '12,2,0,1' && dec.held.join() === '3,1,0,0' && dec.settled === 202648);
  T('[5] carrier decode rejects a short row / another magic', v.cupCarrierDecode(1, det.slice(0, 13)) === null && v.cupCarrierDecode(1, [0xEC].concat(det.slice(1))) === null);
  const cv = { s: 202647, w: { 202647: { h: [1, 1, 0, 0], pod: { 1: [[1, 900, [SID(1)]], [2, 800, [SID(2)]]], 2: [[1, 600, [SID(1), SID(5)]]] } } } };
  eq('[5] revoke: only the entry carrying exactly the convicted score, only the convicted seats', v.cupRevoke(cv, 1, 900, [SID(1), SID(2)]), [[202647, v.pid(SID(1))]]);   // Q392: rv / the result hold pids
  T('[5] revoke: the team mark of the same player (other score) stays; a second revoke is a no-op', JSON.stringify(cv.w[202647].rv) === JSON.stringify([v.pid(SID(1))]) && v.cupRevoke(cv, 1, 900, [SID(1)]).length === 0 && v.cupRevoke(cv, 1, 900, [v.pid(SID(1))]).length === 0);
  const pr = { w: { 202630: {}, 202640: {}, 202647: {} }, wb: { 202630: { 1: 5 }, 202647: { 1: 6 } } };
  const nPr = v.pruneCup(pr, 202648);
  T('[5] prune keeps the last KEEP_WEEKS weeks (verdicts + weekly board ids)', nPr === 1 && !pr.w[202630] && pr.w[202640] && pr.w[202647] && !pr.wb[202630] && pr.wb[202647]);
}

// ---- [6] wiring pins ----
console.log('-- [6] wiring pins --');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'validate.js'), 'utf8');
{
  T('[6] cup boards provisioned on the EA app (trusted) at the tail of the up-front list (O1242: + the permanent record)', /\[ENDLESS_CUP_LB, true\], \[ENDLESS_CUP_HONOR_LB, true\], \[ENDLESS_CUP_HALL_LB, true\]\]\) \{/.test(SRC));
  T('[6] the playtest / demo board plan does not provision the cup (EA only)', !/ENDLESS_CUP|_w\d/.test(SRC.slice(SRC.indexOf('function ptBoardPlan('), SRC.indexOf('return { create, forbidden };'))));
  T('[6] the upkeep returns early on the channel twins (PT_MODE)', /const maintainCup = async \(st, counts\) => \{\n    if \(PT_MODE \|\| !st\) return false;/.test(SRC));
  T('[6] every exit path runs the upkeep: two settle-free returns (shared loaded chain memory, saved when changed) + the main path (saved again)', (SRC.match(/const st0 = loadSolo\(\); const elpCh = await elpUpkeep\(st0\); await maintainRating\(st0, new Set\(\)\); if \(\(await maintainCup\(st0, null\) \|\| elpCh\) && APPLY_MMR\) saveSolo\(st0, nowMs\);/g) || []).length === 2 && /if \(await maintainCup\(soloState, cupCounts\)\) saveSolo\(soloState, nowMs\);/.test(SRC));
  T('[6] weekly reads only on the EA app and from edition 1 (O1242: a weekly best of a run whose read failed waits, Q319)', /if \(!PT_MODE && cupEdition\(cupWeekNow\) >= 1\) \{[^\n]*\n    cupWeekTried = true;/.test(SRC) && /const cupWeekPut = \(f, sid, packed, w\) => \{\n    if \(!cupWeekTried \|\| PT_MODE\) return;/.test(SRC));
  T('[6] solo competitive lane: the weekly twin right after the season twin (its own gate: cupSeasonOk, O1242)', /changedCompSeason\[sid\] = \{ s: packed, ts: f\.score \| 0, build: f\.build >>> 0 \};[^\n]*\n      if \(cupSeasonOk\(f\.seasonId, seasonId, cupWeekNow\)\) cupWeekPut\(null, sid, packed, \{ s: packed, ts: f\.score \| 0, build: f\.build >>> 0 \}\);/.test(SRC));
  T('[6] team competitive lane: the weekly twin right after the season twin, carrying the roster (team block)', /fam\.seasonChanged\[sid\] = \{ s: packed, ts: teamT, build: f\.build >>> 0, team: rosterSids \};[^\n]*\n            if \(cupSeasonOk\(t\.seasonId, seasonId, cupWeekNow\)\) cupWeekPut\(fam, sid, packed, \{ s: packed, ts: teamT, build: f\.build >>> 0, team: rosterSids \}\);/.test(SRC));
  T('[6] the weekly rows go through ladderDetails (team block like every team row)', /leaderboardid: bid, steamid: sid, score: w\.s, scoremethod: 'ForceUpdate', format: 'json' \}, ladderDetails\(w\)\);\n      const okFlag[^\n]*\n      if \(!okFlag && !wroteGone\(sid, res\)\) ghWarn\('write ' \+ name/.test(SRC));   // O775: a result 27 marks the account, no warning
  T('[6] a conviction deletes this week\'s row (correction targets) and earlier weeks\' rows, and revokes the mark', /\[compWeekId, compWeekBest, 'solo-comp-week'\]/.test(SRC) && /\[famC\.weekId, famC\.weekBest, famC\.low \+ '-comp-week'\]/.test(SRC) && /for \(const \[wk, pidR\] of cupRevoke\(soloState\.cup, pcC, packedC, sidsC\)\)/.test(SRC));
  T('[6] the weekly board id is kept in the chain memory when the week\'s first write creates it', /\(soloState\.cup\.wb\[cupWeekNow\] = soloState\.cup\.wb\[cupWeekNow\] \|\| \{\}\)\[pc\] = bid;/.test(SRC));
  T('[6] run summary row', /Gold Rush Cup \(O180\): settled \/ honor rows written \/ deleted \/ carrier/.test(SRC));
  T('[6] the threshold override is honoured only with the _test cup boards (local end-to-end)', /if \(\/_test\$\/\.test\(ENDLESS_CUP_LB\) && \/_test\$\/\.test\(ENDLESS_CUP_HONOR_LB\) && \/_test\$\/\.test\(ENDLESS_CUP_HALL_LB\)\) \{[^\n]*\n  if \(process\.env\.CUP_THR_SOLO\)/.test(SRC) && C.THR_SOLO === 40 && C.THR_TEAM === 10 && C.THR_TEAM_V1 === 15);   // O1242: teams 10 from V2_FROM (user 12-07 Q6)
  T('[6] board names keep the env-default form the client lockstep reads', /const ENDLESS_CUP_LB = process\.env\.ENDLESS_CUP_LB \|\| 'endless_cup';/.test(SRC) && /const ENDLESS_CUP_HONOR_LB = process\.env\.ENDLESS_CUP_HONOR_LB \|\| 'endless_cup_honor';/.test(SRC));
}

// ---- e2e harness ----
const BOARD = { cp: 8, compSolo: 14, compDuo: 16, compTrio: 13, compQuad: 17, cup: 50, honor: 51, vgate: 40, wSolo: 60, wDuo: 61 };
const CARRIER = SID(777);
function world(rows, extra) {
  const b = S.shardBoards(rows || [], [
    { id: 5, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] }, { id: 7, name: 'points', entries: [] },
    { id: BOARD.cp, name: 'cp_bank', entries: [SID(1), SID(2)].map((s) => ({ steamID: s, score: 1000 })) },
    { id: 9, name: 'trust_tier', entries: [] }, { id: 10, name: 'report_box', entries: [] },
    { id: 15, name: 'endless_board', entries: [] }, { id: 11, name: 'endless_board_trio', entries: [] }, { id: 12, name: 'endless_board_quad', entries: [] },
    { id: BOARD.compSolo, name: 'endless_comp_solo', entries: [] }, { id: BOARD.compDuo, name: 'endless_comp_duo', entries: [] }, { id: BOARD.compTrio, name: 'endless_comp_trio', entries: [] }, { id: BOARD.compQuad, name: 'endless_comp_quad', entries: [] },
    { id: BOARD.vgate, name: 'version_gate', entries: [{ steamID: CARRIER, score: 2026100101 }] },
  ]);
  return b.concat(extra || []);
}
const NOW_W48 = '2026-11-24T12:00:00Z', NOW_W49 = '2026-12-02T12:00:00Z', NOW_W47 = '2026-11-20T12:00:00Z';
const run = (boards, files, env) => S.runCron(boards, files, Object.assign({ SEASON_NOW: NOW_W48 }, env || {}), null, 'endless-cup');
const setTo = (r, id) => S.setPosts(r, id);
const delTo = (r, id) => r.posts.filter((p) => /DeleteLeaderboardScore/.test(p.url) && new RegExp('leaderboardid=' + id + '(&|$)').test(p.body));
const field = (p, name) => { const m = new RegExp('(?:^|&)' + name + '=([^&]*)').exec(p.body); return m ? decodeURIComponent(m[1]) : null; };
const rowsAsEntries = (rows) => rows.map((r) => ({ steamID: r.sid, score: r.score, details: r.det || [r.score, 0] }));
function duoTeams(n) { const out = []; for (let i = 0; i < n; i++) { const a = SID(300 + 2 * i), b = SID(301 + 2 * i); out.push({ sid: a, score: 500 - i, det: [500 - i, 0].concat(v.teamBlock([a, b])) }, { sid: b, score: 500 - i, det: [500 - i, 0].concat(v.teamBlock([a, b])) }); } return out; }

const PRIV = [];   // Q392: every e2e run below, scanned in [10] for raw steamIDs in the written state
// ---- [7] e2e: settle-free ticks settle the cup ----
console.log('-- [7] e2e: weekly settle on settle-free ticks --');
{
  const wk = 202647;
  const weekBoards = (soloN, teamN) => [{ id: BOARD.wSolo, name: 'endless_comp_solo_w' + wk, entries: rowsAsEntries(soloRows(soloN)) }, { id: BOARD.wDuo, name: 'endless_comp_duo_w' + wk, entries: rowsAsEntries(duoTeams(teamN)) }];
  const cupBoards = (honorRows, carrierRows) => [{ id: BOARD.cup, name: 'endless_cup', entries: carrierRows || [] }, { id: BOARD.honor, name: 'endless_cup_honor', entries: honorRows || [] }];
  const solo0 = { runs: {}, wait: {}, ms: {}, held: {}, hist: {}, cup: { s: 202646, w: {} } };
  const r1 = run(world([], weekBoards(C.THR_SOLO, C.THR_TEAM_V1).concat(cupBoards())), { SOLO_FILE: solo0 });
  T('[7] W48 settle-free tick exits 0', r1.code === 0, r1.out.slice(-600));
  const cup1 = (r1.state.SOLO_FILE || {}).cup || {};
  T('[7] week 2026-W47 (edition 1) settled: solo ' + C.THR_SOLO + ' players + duo ' + C.THR_TEAM_V1 + ' teams both held', cup1.s === wk && cup1.w[wk] && cup1.w[wk].h.join('') === '1100' && cup1.w[wk].n.join() === [C.THR_SOLO, C.THR_TEAM_V1, 0, 0].join(), JSON.stringify(cup1).slice(0, 400));
  const hw = setTo(r1, BOARD.honor), byS = {};
  for (const p of hw) byS[field(p, 'steamid')] = { score: Number(field(p, 'score')), det: S.postDetails(p.body) };
  const expW = [SID(100), SID(101), SID(102), SID(300), SID(301), SID(302), SID(303), SID(304), SID(305)];
  T('[7] honor rows: solo top three + the three duo champion / runner-up / third teams (both members), score = the settled week', hw.length === expW.length && expW.every((s) => byS[s] && byS[s].score === wk), JSON.stringify(Object.keys(byS)));
  T('[7] honor details: the solo champion [magic, week, 1:1], the duo third-place pair [.., 2:3]', JSON.stringify(byS[SID(100)] && byS[SID(100)].det) === JSON.stringify(v.cupHonorEncode(wk, [{ pc: 1, place: 1 }])) && JSON.stringify(byS[SID(305)] && byS[SID(305)].det) === JSON.stringify(v.cupHonorEncode(wk, [{ pc: 2, place: 3 }])));
  T('[7] the written rows are remembered for the week (hw.ok, by pid -- Q392)', cup1.hw && cup1.hw.w === wk && expW.every((s) => cup1.hw.ok[v.pid(s)] === 1) && Object.keys(cup1.hw.ok).length === expW.length);
  PRIV.push(['[7] W48 settle', r1]);
  const cw = setTo(r1, BOARD.cup);
  const cdec = cw.length ? v.cupCarrierDecode(Number(field(cw[0], 'score')), S.postDetails(cw[0].body)) : null;
  T('[7] carrier published once on the version_gate account: week W48, thresholds, entrants 0 (no settle this run), held bits for W47, settled W47', cw.length === 1 && field(cw[0], 'steamid') === CARRIER && cdec && cdec.week === 202648 && cdec.thrSolo === C.THR_SOLO && cdec.thrTeam === C.THR_TEAM_V1 && cdec.podium === C.PODIUM && cdec.n.join() === '0,0,0,0' && cdec.held.join() === '1,1,0,0' && cdec.settled === wk, JSON.stringify(cdec));
  // second tick: rows current, carrier current -> nothing written
  const honorNow = expW.map((s) => ({ steamID: s, score: wk, details: byS[s].det }));
  const carrierNow = [{ steamID: CARRIER, score: 202648, details: S.postDetails(cw[0].body) }];
  const r2 = run(world([], weekBoards(C.THR_SOLO, C.THR_TEAM_V1).concat(cupBoards(honorNow, carrierNow))), { SOLO_FILE: r1.state.SOLO_FILE });
  T('[7] second tick, everything current: no honor write / delete, carrier not republished, no second settle', r2.code === 0 && setTo(r2, BOARD.honor).length === 0 && delTo(r2, BOARD.honor).length === 0 && setTo(r2, BOARD.cup).length === 0 && !/cup: settled week/.test(r2.out));
  // the week after: W48 had no boards -> settled not held, W47 marks deleted
  const r3 = run(world([], weekBoards(C.THR_SOLO, C.THR_TEAM_V1).concat(cupBoards(honorNow, carrierNow))), { SOLO_FILE: r2.state.SOLO_FILE || r1.state.SOLO_FILE }, { SEASON_NOW: NOW_W49 });
  const cup3 = (r3.state.SOLO_FILE || {}).cup || {};
  PRIV.push(['[7] second tick', r2], ['[7] W49', r3]);
  T('[7] W49: week W48 settled not held (no board), every W47 mark deleted, nothing written', r3.code === 0 && cup3.s === 202648 && cup3.w[202648] && cup3.w[202648].h.join('') === '0000' && delTo(r3, BOARD.honor).length === expW.length && setTo(r3, BOARD.honor).length === 0, r3.out.split('\n').filter((l) => /cup/.test(l)).join(' | '));
  const c3 = setTo(r3, BOARD.cup), c3d = c3.length ? v.cupCarrierDecode(Number(field(c3[0], 'score')), S.postDetails(c3[0].body)) : null;
  T('[7] W49 carrier: held bits shift (bit 1 = W47), settled W48', c3d && c3d.week === 202649 && c3d.held.join() === '2,2,0,0' && c3d.settled === 202648, JSON.stringify(c3d));
  // under the threshold: not held, no solo marks
  const r4 = run(world([], weekBoards(C.THR_SOLO - 1, C.THR_TEAM_V1 - 1).concat(cupBoards())), { SOLO_FILE: solo0 });
  const cup4 = (r4.state.SOLO_FILE || {}).cup || {};
  T('[7] ' + (C.THR_SOLO - 1) + ' players / ' + (C.THR_TEAM_V1 - 1) + ' teams: the edition is not held, no honor row', r4.code === 0 && cup4.w[wk] && cup4.w[wk].h.join('') === '0000' && setTo(r4, BOARD.honor).length === 0);
  // a revoked winner: his row deleted, nobody promoted
  const soloRv = JSON.parse(JSON.stringify(r1.state.SOLO_FILE));
  soloRv.cup.w[wk].rv = [v.pid(SID(100))];
  const r5 = run(world([], weekBoards(C.THR_SOLO, C.THR_TEAM_V1).concat(cupBoards(honorNow, carrierNow))), { SOLO_FILE: soloRv });
  T('[7] a revoked champion: his row deleted, no new row for the fourth (not re-awarded)', r5.code === 0 && delTo(r5, BOARD.honor).map((p) => field(p, 'steamid')).join() === SID(100) && setTo(r5, BOARD.honor).length === 0);
  // channel twin: nothing at all
  const r6 = run(world([], weekBoards(C.THR_SOLO, C.THR_TEAM_V1).concat(cupBoards())), { SOLO_FILE: solo0 }, { PT_MODE: '1' });
  T('[7] PT_MODE (demo / playtest job): no cup settle, no honor / carrier write', !/cup: settled week/.test(r6.out) && setTo(r6, BOARD.honor).length === 0 && setTo(r6, BOARD.cup).length === 0);
  // first run ever (no cup state): the week before this one is settled
  const r7 = run(world([], weekBoards(C.THR_SOLO, C.THR_TEAM_V1).concat(cupBoards())), { SOLO_FILE: { runs: {}, wait: {}, ms: {}, held: {}, hist: {} } });
  T('[7] first run without cup state settles last week (W47) and writes its marks', r7.code === 0 && ((r7.state.SOLO_FILE || {}).cup || {}).s === wk && setTo(r7, BOARD.honor).length === expW.length);
  // a week before edition 1: settled empty without reading
  const r8 = run(world([], cupBoards()), { SOLO_FILE: { runs: {}, wait: {}, ms: {}, held: {}, hist: {} } }, { SEASON_NOW: NOW_W47 });
  T('[7] W47 itself: W46 settled empty (edition 0), carrier for edition 1 published, no honor row', r8.code === 0 && ((r8.state.SOLO_FILE || {}).cup || {}).s === 202646 && setTo(r8, BOARD.honor).length === 0 && setTo(r8, BOARD.cup).length === 1);
}

// ---- [8] e2e settle: a duo competitive segment writes this week's duo board ----
console.log('-- [8] e2e: duo segment -> weekly board --');
{
  const SEED = 9;
  function rec7(hash, seat, ros, sd, ed, flags) {
    const pc = ros.length;
    const d = [0xB1, 3, 7, hash | 0, SEED, seat, 0, 0, pc, 900];
    for (let i = 0; i < pc; i++) d.push([400, 300][i]);
    d.push(0);
    for (const s of ros) { const p = S.sidPair(s); d.push(p[0], p[1]); }
    d.push(sd | 0, ed | 0, 0, 0, 0, flags | 0);
    return d;
  }
  function start7(hash, seat, ros) {
    const pc = ros.length;
    const d = [0xB2, 1, 7, hash | 0, SEED, seat, 0, 0, pc, 0];
    for (let i = 0; i < pc; i++) d.push(0);
    d.push(0);
    for (const s of ros) { const p = S.sidPair(s); d.push(p[0], p[1]); }
    return d;
  }
  const ros = [SID(1), SID(2)];
  const rows = ros.map((sid, i) => ({ sid, d: start7(0x5a01, i, ros) })).concat(ros.map((sid, i) => ({ sid, d: rec7(0x5a01, i, ros, 0, 5, attest.SEG_COMP) })));
  const solo0 = { runs: {}, wait: {}, ms: {}, held: {}, hist: {}, cup: { s: 202646, w: {} } };
  const boards = world(rows, [{ id: BOARD.cup, name: 'endless_cup', entries: [] }, { id: BOARD.honor, name: 'endless_cup_honor', entries: [] }]);
  const r1 = run(boards, { SOLO_FILE: solo0 }, { SEASON_NOW: NOW_W47 });
  const adv = (state, ms) => { const f = S.advance(state, ms); const so = f.SOLO_FILE; if (so && so.wait) for (const k of Object.keys(so.wait)) if (so.wait[k] && so.wait[k].t0) so.wait[k].t0 -= ms; return f; };
  const r2 = run(boards, adv(r1.state, 10 * 60000), { SEASON_NOW: NOW_W47 });
  T('[8] the duo segment settles (paced first, ten minutes later)', r1.code === 0 && r2.code === 0 && /endless-comp settle/.test(r2.out), r2.out.slice(-500));
  PRIV.push(['[8] duo segment', r1], ['[8] duo segment, ten minutes later', r2]);
  const created = r2.posts.filter((p) => /FindOrCreateLeaderboard/.test(p.url) && /name=endless_comp_duo_w202647(&|$)/.test(p.body));
  T('[8] this week\'s duo board created on the fly (trusted writes)', created.length === 1 && /onlytrustedwrites=1/.test(created[0].body));
  const wbId = (((r2.state.SOLO_FILE || {}).cup || {}).wb || {})[202647];
  const wid = wbId && wbId[2];
  const wrows = wid ? setTo(r2, wid) : [];
  T('[8] its id is kept in the chain memory, both writers\' rows written with the team block', !!wid && wrows.length === 2 && wrows.every((p) => JSON.stringify(v.teamBlockSids(S.postDetails(p.body))) === JSON.stringify(ros)), JSON.stringify(wbId));
  const cw = setTo(r2, BOARD.cup), cd = cw.length ? v.cupCarrierDecode(Number(field(cw[cw.length - 1], 'score')), S.postDetails(cw[cw.length - 1].body)) : null;
  T('[8] the carrier counts this week\'s entrants: one duo team', cd && cd.week === 202647 && cd.n.join() === '0,1,0,0', JSON.stringify(cd));
  const r0 = run(boards, adv(r1.state, 10 * 60000), { SEASON_NOW: '2026-11-10T12:00:00Z' });
  T('[8] before edition 1 (W46): the segment settles but no weekly board is created', r0.code === 0 && /endless-comp settle/.test(r0.out) && !r0.posts.some((p) => /FindOrCreateLeaderboard/.test(p.url) && /_w2026/.test(p.body)));
}

// ---- [9] mutation self-checks ----
console.log('-- [9] mutation self-checks --');
{
  const c0 = C.THR_SOLO;
  C.THR_SOLO = c0 + 1;
  T('[9] raising THR_SOLO un-holds the ' + c0 + '-player edition', v.cupVerdict({ 1: soloRows(c0) }, { solo: C.THR_SOLO, team: C.THR_TEAM_V1, podium: C.PODIUM }).h[0] === 0);
  C.THR_SOLO = c0;
  const f0 = C.FIRST_WEEK;
  C.FIRST_WEEK = 202648;
  T('[9] moving FIRST_WEEK moves edition 1', v.cupEdition(202647) === 0 && v.cupEdition(202648) === 1);
  C.FIRST_WEEK = f0;
  T('[9] restored', v.cupEdition(202647) === 1);
  T('[9] the podium-steps knob is off by default (fixed top three, user call 10-18)', Array.isArray(C.PODIUM_STEPS) && C.PODIUM_STEPS.length === 0 && v.cupPodiumFor(5000, C.PODIUM) === 3);
  C.PODIUM_STEPS = [[40, 5]];
  const wide = v.cupVerdict({ 1: soloRows(C.THR_SOLO) }, { solo: C.THR_SOLO, team: C.THR_TEAM_V1, podium: C.PODIUM });
  T('[9] knob on ([[40, 5]]): a 40-player edition marks the top five', wide.pod[1].length === 5 && wide.pod[1][4][0] === 5);
  C.PODIUM_STEPS = [];
}

// ---- [10] cloud audit Q392: the cup state carries pids, never a raw steamID ----
// endless-solo.json is committed to this PUBLIC repository every tick and git history keeps it for good; every other state file holds
//   pids only (pid() = HMAC of the steamID with the secret salt), the cup podium / revoked list / written-row memory held raw steamIDs.
console.log('-- [10] Q392: no raw steamID in the written state --');
const RAW_ID = /(^|[^0-9])\d{17}(?![0-9])/;
const rawIn = (r) => Object.keys(r.state || {}).filter((k) => RAW_ID.test(JSON.stringify(r.state[k])));
{
  T('[10] the scan has runs to scan', PRIV.length >= 5, String(PRIV.length));
  for (const [label, r] of PRIV) T('[10] ' + label + ': every written state file free of raw steamIDs', rawIn(r).length === 0, rawIn(r).join(','));
  // unit: the id helpers
  const p1 = v.pid(SID(1));
  T('[10] cupId: a raw steamID becomes its pid, a pid stays', v.cupId(SID(1)) === p1 && v.cupId(p1) === p1 && v.cupId(Number.MAX_SAFE_INTEGER) === String(Number.MAX_SAFE_INTEGER));
  const legacy = { s: 202647, w: { 202647: { n: [40, 0, 0, 0], h: [1, 0, 0, 0], pod: { 1: [[1, 900, [SID(1)]], [2, 800, [SID(2)]]] }, rv: [SID(2)] } }, hw: { w: 202647, ok: { [SID(1)]: 1 } } };
  T('[10] cupScrub: a cup written before Q392 gets pids in pod / rv / hw.ok and says it changed; a clean cup is left as is', v.cupScrub(legacy) === true && JSON.stringify(legacy.w[202647].pod[1]) === JSON.stringify([[1, 900, [p1]], [2, 800, [v.pid(SID(2))]]]) && JSON.stringify(legacy.w[202647].rv) === JSON.stringify([v.pid(SID(2))]) && legacy.hw.ok[p1] === 1 && Object.keys(legacy.hw.ok).length === 1 && v.cupScrub(legacy) === false);
  const pv = v.cupPidVerdict({ n: [1, 0, 0, 0], h: [1, 0, 0, 0], pod: { 1: [[1, 5, [SID(1)]]] } });
  T('[10] cupPidVerdict: the stored verdict names pids, counts and held bits unchanged', JSON.stringify(pv) === JSON.stringify({ n: [1, 0, 0, 0], h: [1, 0, 0, 0], pod: { 1: [[1, 5, [p1]]] } }));
}
// e2e: a write owed past the settle run (the honor board refused it) is written next run to the right steamID (that week's boards)
const wk10 = 202647;
const weekBoards10 = () => [{ id: BOARD.wSolo, name: 'endless_comp_solo_w' + wk10, entries: rowsAsEntries(soloRows(C.THR_SOLO)) }, { id: BOARD.wDuo, name: 'endless_comp_duo_w' + wk10, entries: rowsAsEntries(duoTeams(C.THR_TEAM_V1)) }];
const cupBoards10 = (honorRows) => [{ id: BOARD.cup, name: 'endless_cup', entries: [] }, { id: BOARD.honor, name: 'endless_cup_honor', entries: honorRows || [] }];
const solo10 = () => ({ runs: {}, wait: {}, ms: {}, held: {}, hist: {}, cup: { s: 202646, w: {} } });
const expW10 = [SID(100), SID(101), SID(102), SID(300), SID(301), SID(302), SID(303), SID(304), SID(305)];
const sidsSet = (r) => S.setPosts(r, BOARD.honor).map((p) => field(p, 'steamid')).sort();
{
  const f1 = run(world([], weekBoards10().concat(cupBoards10())), { SOLO_FILE: solo10() }, { STUB_FAIL_POST: JSON.stringify({ endless_cup_honor: 500 }) });
  const cupF = ((f1.state.SOLO_FILE || {}).cup || {});
  T('[10] the honor board refuses every write in the settle run: week settled, nothing remembered as written', f1.code === 0 && cupF.s === wk10 && cupF.hw && Object.keys(cupF.hw.ok).length === 0, f1.out.split('\n').filter((l) => /cup/.test(l)).join(' | '));
  const f2 = run(world([], weekBoards10().concat(cupBoards10())), { SOLO_FILE: f1.state.SOLO_FILE });
  const cupF2 = ((f2.state.SOLO_FILE || {}).cup || {});
  T('[10] next run: the owed rows are written to the winners\' steamIDs (read back off the week\'s boards), remembered by pid', f2.code === 0 && JSON.stringify(sidsSet(f2)) === JSON.stringify(expW10.slice().sort()) && expW10.every((s) => cupF2.hw.ok[v.pid(s)] === 1) && !/cup: settled week/.test(f2.out), f2.out.split('\n').filter((l) => /cup/.test(l)).join(' | '));
  PRIV.push(['[10] refused writes', f1], ['[10] owed writes', f2]);
  for (const [label, r] of PRIV.slice(-2)) T('[10] ' + label + ': state free of raw steamIDs', rawIn(r).length === 0, rawIn(r).join(','));
  // a cup written before Q392 (raw steamIDs in pod / rv / hw.ok): the first run scrubs it, rows current -> nothing rewritten, the
  //   revoked raw one stays revoked (his row deleted)
  const r1 = run(world([], weekBoards10().concat(cupBoards10())), { SOLO_FILE: solo10() });
  const honorNow = S.setPosts(r1, BOARD.honor).map((p) => ({ steamID: field(p, 'steamid'), score: Number(field(p, 'score')), details: S.postDetails(p.body) }));
  const old = JSON.parse(JSON.stringify(r1.state.SOLO_FILE));
  const un = {}; for (const s of expW10) un[v.pid(s)] = s;
  for (const e of old.cup.w[wk10].pod[1].concat(old.cup.w[wk10].pod[2])) e[2] = e[2].map((p) => un[p] || p);
  old.cup.hw.ok = {}; for (const s of expW10) old.cup.hw.ok[s] = 1;
  old.cup.w[wk10].rv = [SID(102)];
  T('[10] the legacy fixture really holds raw steamIDs', RAW_ID.test(JSON.stringify(old.cup)));
  const l1 = run(world([], weekBoards10().concat(cupBoards10(honorNow))), { SOLO_FILE: old });
  const cupL = ((l1.state.SOLO_FILE || {}).cup || {});
  T('[10] legacy cup: scrubbed and saved on the first run (warned once), nothing written, only the revoked third deleted', l1.code === 0 && /raw steamIDs in the chain memory replaced by pids \(Q392\)/.test(l1.out) && S.setPosts(l1, BOARD.honor).length === 0 && delTo(l1, BOARD.honor).map((p) => field(p, 'steamid')).join() === SID(102) && !RAW_ID.test(JSON.stringify(cupL)) && JSON.stringify(cupL.w[wk10].rv) === JSON.stringify([v.pid(SID(102))]), l1.out.split('\n').filter((l) => /cup/.test(l)).join(' | '));
  // mutation self-checks over the real main(): each removal must turn a check above red
  const SRCV = fs.readFileSync(path.join(__dirname, '..', 'validate.js'), 'utf8');
  const mutants = [
    ['settle stores the raw verdict + saveSolo does not scrub', [['v = cupPidVerdict(cupVerdict(', 'v = (cupVerdict('], ['if (st && st.cup) cupScrub(st.cup); ', '']],
      (script) => rawIn(S.runCron(world([], weekBoards10().concat(cupBoards10())), { SOLO_FILE: solo10() }, { SEASON_NOW: NOW_W48 }, script, 'endless-cup-mut')).length > 0],
    ['settle stores the raw verdict (saveSolo still scrubs): this run cannot match its winners', [['v = cupPidVerdict(cupVerdict(', 'v = (cupVerdict(']],
      (script) => S.setPosts(S.runCron(world([], weekBoards10().concat(cupBoards10())), { SOLO_FILE: solo10() }, { SEASON_NOW: NOW_W48 }, script, 'endless-cup-mut'), BOARD.honor).length !== expW10.length],
    ['no week-board read for an owed write', [['if (plan.writes.some((w) => !sidOfP[w.sid])) {', 'if (false) {']],
      (script) => sidsSet(S.runCron(world([], weekBoards10().concat(cupBoards10())), { SOLO_FILE: f1.state.SOLO_FILE }, { SEASON_NOW: NOW_W48 }, script, 'endless-cup-mut')).length === 0],
    ['maintainCup does not scrub a legacy cup (saveSolo off too)', [["if (cupScrub(cup)) { dirty = true;", "if (false) { dirty = true;"], ['if (st && st.cup) cupScrub(st.cup); ', '']],
      (script) => { const r = S.runCron(world([], weekBoards10().concat(cupBoards10(honorNow))), { SOLO_FILE: old }, { SEASON_NOW: NOW_W48 }, script, 'endless-cup-mut'); return RAW_ID.test(JSON.stringify(((r.state.SOLO_FILE || {}).cup) || {})); }],
  ];
  for (const [label, edits, check] of mutants) {
    let src = SRCV, okAnchors = true;
    for (const [from, to] of edits) { if (src.split(from).length !== 2) { okAnchors = false; bad('[10] mutant ' + label + ': anchor not found exactly once: ' + from); break; } src = src.replace(from, to); }
    if (!okAnchors) continue;
    const script = path.join(__dirname, '..', '.mutant-endless-cup-q392-' + process.pid + '.js');
    try { fs.writeFileSync(script, src); T('[10] mutant (' + label + ') is caught', check(script)); }
    finally { try { fs.unlinkSync(script); } catch (e) {} }
  }
}

// ---- [11] a winner of two editions in a row keeps this week's row (2026-12-07: edition 3 lost six marks) ----
// The settle run of 2026-W49 (edition 3) had six winners whose W48 row was still on the honor board: the upkeep planned a write (this
//   week's row) and a delete (last week's row) for each, wrote first and deleted after, and Steam keeps one row per account -- the
//   delete took the row just written; hw.ok had it as written, so it was never written back. A winner's row is never deleted now.
console.log('-- [11] a winner of two editions in a row --');
{
  const want = { [SID(2)]: [{ pc: 1, place: 1 }] };
  const ex = { [SID(2)]: { s: 202646, det: v.cupHonorEncode(202646, [{ pc: 1, place: 2 }]) }, [SID(8)]: { s: 202646, det: v.cupHonorEncode(202646, [{ pc: 1, place: 3 }]) } };
  const p1 = v.cupHonorPlan(ex, want, 202647, {});
  eq('[11] last week\'s row of this week\'s winner: written over, not deleted; a winner of last week only: deleted', [p1.writes.map((w) => w.sid), p1.deletes], [[SID(2)], [SID(8)]]);
  const p2 = v.cupHonorPlan(ex, want, 202647, { [SID(2)]: 1 });
  eq('[11] written this week but a read still shows last week\'s row: written again (O1242 F2, see [12]), never deleted', [p2.writes.map((w) => w.sid), p2.deletes], [[SID(2)], [SID(8)]]);
  const p3 = v.cupHonorPlan({ [SID(2)]: { s: 202647, det: [1, 2, 3] } }, want, 202647, {});
  eq('[11] a winner\'s unreadable row: written over, not deleted', [p3.writes.map((w) => w.sid), p3.deletes], [[SID(2)], []]);
  // two editions in a row from the verdicts themselves: the same player, the same team, another place, another family, then revoked
  const vd46 = { n: [40, 15, 15, 0], h: [1, 1, 1, 0], pod: { 1: [[1, 900, [SID(1)]], [2, 800, [SID(2)]]], 2: [[1, 600, [SID(5), SID(6)]]], 3: [[1, 500, [SID(7), SID(3), SID(4)]]] } };
  const vd47 = { n: [40, 15, 15, 0], h: [1, 1, 1, 0], pod: { 1: [[1, 990, [SID(2)]], [2, 880, [SID(1)]]], 2: [[1, 610, [SID(5), SID(6)]], [2, 590, [SID(3), SID(4)]]], 3: [[1, 510, [SID(9), SID(10), SID(11)]]] } };
  const rowsOf = (wk, marks) => { const o = {}; for (const s of Object.keys(marks)) o[s] = { s: wk, det: v.cupHonorEncode(wk, marks[s]) }; return o; };
  const m47 = v.cupMarksOf(vd47, []), ex46 = rowsOf(202646, v.cupMarksOf(vd46, []));
  const p4 = v.cupHonorPlan(ex46, m47, 202647, {});
  const rep = [SID(1), SID(2), SID(3), SID(4), SID(5), SID(6)].sort();   // solo 1 <-> 2 swap places; duo champions again; trio 3 + 4 now a duo
  eq('[11] verdicts W46 -> W47: every repeat winner (same player, same team, another place, trio -> duo) written, none deleted; the W46-only winner deleted',
    [p4.writes.map((w) => w.sid).filter((s) => rep.indexOf(s) >= 0).sort(), p4.deletes.sort(), p4.writes.length], [rep, [SID(7)], rep.length + 3]);
  eq('[11] the repeat winners\' rows carry this week\'s marks (solo 2 -> 1, trio 1 -> duo 2)', [p4.writes.find((w) => w.sid === SID(2)).details.slice(1), p4.writes.find((w) => w.sid === SID(3)).details.slice(1)],
    [[202647, (1 << 8) | 1], [202647, (2 << 8) | 2]]);
  const p5 = v.cupHonorPlan(ex46, v.cupMarksOf(vd47, [SID(2)]), 202647, {});
  T('[11] a repeat winner revoked (seedcap conviction): his stale row deleted, nothing written for him', p5.deletes.indexOf(SID(2)) >= 0 && !p5.writes.some((w) => w.sid === SID(2)));
  // e2e over the real main(): the W47 champion's W46 row is on the honor board when W47 settles
  const champ = SID(100), duo1 = [SID(300), SID(301)];   // W47 solo champion + duo champion pair, each with a W46 row (other places)
  const lastWk = [{ steamID: champ, score: 202646, details: v.cupHonorEncode(202646, [{ pc: 1, place: 2 }]) }]
    .concat(duo1.map((s) => ({ steamID: s, score: 202646, details: v.cupHonorEncode(202646, [{ pc: 2, place: 3 }]) })));
  const honorPostsOf = (r, sid) => r.posts.filter((p) => new RegExp('leaderboardid=' + BOARD.honor + '(&|$)').test(p.body) && field(p, 'steamid') === sid);
  const lastIsWrite = (r, sid) => { const ps = honorPostsOf(r, sid || champ), last = ps[ps.length - 1]; return !!last && /SetLeaderboardScore/.test(last.url) && Number(field(last, 'score')) === wk10; };
  const e1 = run(world([], weekBoards10().concat(cupBoards10(lastWk))), { SOLO_FILE: solo10() });
  T('[11] e2e: the solo champion\'s and the duo champions\' last-week rows on the board -> each one\'s last honor post is this week\'s row (no delete after it), every winner written once',
    e1.code === 0 && [champ].concat(duo1).every((s) => lastIsWrite(e1, s)) && delTo(e1, BOARD.honor).length === 0 && JSON.stringify(sidsSet(e1)) === JSON.stringify(expW10.slice().sort()),
    [champ].concat(duo1).map((s) => honorPostsOf(e1, s).map((p) => (/Delete/.test(p.url) ? 'del' : 'set ' + field(p, 'score'))).join('+')).join(' / '));
  PRIV.push(['[11] repeat winner', e1]);
  T('[11] repeat winner run: state free of raw steamIDs', rawIn(e1).length === 0, rawIn(e1).join(','));
  // the repeat champion convicted after the settle: next run deletes his (new) row and writes nothing for him; the duo pair keeps theirs
  const honorAfter = S.setPosts(e1, BOARD.honor).map((p) => ({ steamID: field(p, 'steamid'), score: Number(field(p, 'score')), details: S.postDetails(p.body) }));
  const soloRv11 = JSON.parse(JSON.stringify(e1.state.SOLO_FILE));
  soloRv11.cup.w[wk10].rv = [v.pid(champ)];
  const e2 = run(world([], weekBoards10().concat(cupBoards10(honorAfter))), { SOLO_FILE: soloRv11 });
  T('[11] e2e: the repeat champion revoked next run: his row deleted, nobody written, the repeat duo pair untouched',
    e2.code === 0 && delTo(e2, BOARD.honor).map((p) => field(p, 'steamid')).join() === champ && S.setPosts(e2, BOARD.honor).length === 0, e2.out.split('\n').filter((l) => /cup honor/.test(l)).join(' | '));
  PRIV.push(['[11] repeat winner revoked', e2]);
  // the chain stalled a week: one run settles two editions (W47 + W48); the W48 winners (W47's too) have an older row on the board
  const wkB = 202648;
  const weekBoardsB = () => [{ id: 62, name: 'endless_comp_solo_w' + wkB, entries: rowsAsEntries(soloRows(C.THR_SOLO)) }, { id: 63, name: 'endless_comp_duo_w' + wkB, entries: rowsAsEntries(duoTeams(C.THR_TEAM_V1)) }];
  const e3 = run(world([], weekBoards10().concat(weekBoardsB(), cupBoards10(lastWk))), { SOLO_FILE: solo10() }, { SEASON_NOW: NOW_W49 });
  const cupB = (e3.state.SOLO_FILE || {}).cup || {};
  const lastWriteOf = (r, sid) => { const ps = honorPostsOf(r, sid), last = ps[ps.length - 1]; return last && /SetLeaderboardScore/.test(last.url) ? Number(field(last, 'score')) : 0; };
  T('[11] e2e: one run settles two editions (the chain stalled a week): both settled, each repeat winner\'s last honor post is the later week\'s row, no delete for them',
    e3.code === 0 && cupB.s === wkB && !!(cupB.w || {})[wk10] && !!(cupB.w || {})[wkB] && [champ].concat(duo1).every((s) => lastWriteOf(e3, s) === wkB)
      && delTo(e3, BOARD.honor).every((p) => [champ].concat(duo1).indexOf(field(p, 'steamid')) < 0),
    'cup.s=' + cupB.s + ' ' + [champ].concat(duo1).map((s) => honorPostsOf(e3, s).map((p) => (/Delete/.test(p.url) ? 'del' : 'set ' + field(p, 'score'))).join('+')).join(' / '));
  PRIV.push(['[11] two editions in one run', e3]);
  // mutation over main(): the old plan (every row of another week deleted) puts the delete back after the write
  const SRCV = fs.readFileSync(path.join(__dirname, '..', 'validate.js'), 'utf8');
  const from = '  for (const sid of Object.keys(existing || {})) if (!(want && want[sid]) && !(del[sid] && now - del[sid] < CUP_DEL_LAG_MS)) deletes.push(sid);\n';
  const to = '  for (const sid of Object.keys(existing || {})) { const h = cupHonorDecode(existing[sid].s, existing[sid].det); if (!h || h.week !== (week | 0) || !want[sid]) deletes.push(sid); }\n';
  if (SRCV.split(from).length !== 2) bad('[11] mutant: anchor not found exactly once');
  else {
    const script = path.join(__dirname, '..', '.mutant-endless-cup-repeat-' + process.pid + '.js');
    try {
      fs.writeFileSync(script, SRCV.replace(from, () => to));
      const m = S.runCron(world([], weekBoards10().concat(cupBoards10(lastWk))), { SOLO_FILE: solo10() }, { SEASON_NOW: NOW_W48 }, script, 'endless-cup-mut');
      T('[11] mutant (the pre-12-07 plan: a winner\'s stale row deleted after its write) is caught', m.code === 0 && !lastIsWrite(m), honorPostsOf(m, champ).map((p) => (/Delete/.test(p.url) ? 'del' : 'set')).join(', '));
      const m3 = S.runCron(world([], weekBoards10().concat(weekBoardsB(), cupBoards10(lastWk))), { SOLO_FILE: solo10() }, { SEASON_NOW: NOW_W49 }, script, 'endless-cup-mut');
      T('[11] mutant caught on the two-editions run too', m3.code === 0 && ![champ].concat(duo1).every((s) => lastWriteOf(m3, s) === wkB), [champ].concat(duo1).map((s) => honorPostsOf(m3, s).map((p) => (/Delete/.test(p.url) ? 'del' : 'set')).join('+')).join(' / '));
    } finally { try { fs.unlinkSync(script); } catch (e) {} }
  }
}

// ---- [12] O1242 F2 / F3: the two lagging-read flaws the review of [11] found ----
console.log('-- [12] O1242 F2 / F3: lagging reads around the honor upkeep --');
{
  const want = { [SID(2)]: [{ pc: 1, place: 1 }] };
  const cur = v.cupHonorEncode(202647, want[SID(2)]);
  const old = { s: 202646, det: v.cupHonorEncode(202646, [{ pc: 1, place: 2 }]) };
  eq('[12] F2: landed + a row of another week on the board -> written again', v.cupHonorPlan({ [SID(2)]: old }, want, 202647, { [SID(2)]: 1 }).writes.map((w) => w.sid), [SID(2)]);
  eq('[12] F2: landed + no row at all (the sanctions job moved it) -> not written back', v.cupHonorPlan({}, want, 202647, { [SID(2)]: 1 }).writes.length, 0);
  eq('[12] F2: landed + this week\'s row on the board -> kept', v.cupHonorPlan({ [SID(2)]: { s: 202647, det: cur } }, want, 202647, { [SID(2)]: 1 }).keep, [SID(2)]);
  const g = v.cupHonorPlan({ [SID(2)]: { s: 202647, det: cur } }, want, 202647, { [SID(2)]: 1 }, { gone: { [SID(2)]: 1 } });
  eq('[12] F3: a winner whose row this job deleted for a ban, unbanned: written although a lagging read shows the deleted row (not kept)', [g.writes.map((w) => w.sid), g.keep], [[SID(2)], []]);
  const ex8 = { [SID(8)]: old };
  const t0 = 1e12;
  eq('[12] F3: a row deleted this week is not deleted again within 30 min (lagging read) / is after', [v.cupHonorPlan(ex8, {}, 202647, {}, { del: { [SID(8)]: t0 }, now: t0 + 29 * 60000 }).deletes, v.cupHonorPlan(ex8, {}, 202647, {}, { del: { [SID(8)]: t0 }, now: t0 + 31 * 60000 }).deletes], [[], [SID(8)]]);
  eq('[12] no opts = the plan of [11]', v.cupHonorPlan(ex8, {}, 202647, {}).deletes, [SID(8)]);
  // e2e over main(): settle W47 (r1), then the runs below start from its state
  const r1 = run(world([], weekBoards10().concat(cupBoards10())), { SOLO_FILE: solo10() });
  const honorNow = S.setPosts(r1, BOARD.honor).map((p) => ({ steamID: field(p, 'steamid'), score: Number(field(p, 'score')), details: S.postDetails(p.body) }));
  const champ = SID(100);
  const cupLines = (r) => r.out.split('\n').filter((l) => /cup|ban board/.test(l)).join(' | ');
  // F2: the champion's write landed (hw.ok) but the honor board still reads his last week's row
  const f2Board = honorNow.filter((e) => e.steamID !== champ).concat([{ steamID: champ, score: 202646, details: v.cupHonorEncode(202646, [{ pc: 1, place: 3 }]) }]);
  const e2 = run(world([], weekBoards10().concat(cupBoards10(f2Board))), { SOLO_FILE: r1.state.SOLO_FILE });
  T('[12] e2e F2: a landed champion whose row still reads as last week\'s is written again (only him), nothing deleted', e2.code === 0 && JSON.stringify(sidsSet(e2)) === JSON.stringify([champ]) && delTo(e2, BOARD.honor).length === 0, cupLines(e2));
  PRIV.push(['[12] F2', e2]);
  // F3 (gone): the champion banned -> his row deleted; then unbanned while a lagging read still shows the deleted row
  const banB = (sids) => ({ id: 70, name: 'ban_board', entries: sids.map((sid) => ({ steamID: sid, score: 1, details: [0, 1] })) });
  const g1 = run(world([], weekBoards10().concat(cupBoards10(honorNow), [banB([champ])])), { SOLO_FILE: r1.state.SOLO_FILE });
  const cupG1 = ((g1.state.SOLO_FILE || {}).cup || {});
  T('[12] e2e F3: the champion banned after the settle: his row deleted, remembered as deleted for a ban (gone) and as deleted now (del)',
    g1.code === 0 && delTo(g1, BOARD.honor).map((p) => field(p, 'steamid')).join() === champ && cupG1.hw && cupG1.hw.gone && cupG1.hw.gone[v.pid(champ)] === 1 && !cupG1.hw.ok[v.pid(champ)] && cupG1.hw.del && cupG1.hw.del[v.pid(champ)] > 0, cupLines(g1));
  const g2 = run(world([], weekBoards10().concat(cupBoards10(honorNow), [banB([])])), { SOLO_FILE: g1.state.SOLO_FILE });
  const cupG2 = ((g2.state.SOLO_FILE || {}).cup || {});
  T('[12] e2e F3: unbanned while a lagging read still shows his deleted row: written again, gone cleared, landed set',
    g2.code === 0 && JSON.stringify(sidsSet(g2)) === JSON.stringify([champ]) && !((cupG2.hw || {}).gone || {})[v.pid(champ)] && (cupG2.hw || {}).ok && cupG2.hw.ok[v.pid(champ)] === 1, cupLines(g2));
  PRIV.push(['[12] F3 ban', g1], ['[12] F3 unban', g2]);
  // F3 (del): a stale row of a non-winner deleted; the next run's read still shows it -> no second delete; 31 min later -> deleted again
  const stale = { steamID: SID(9), score: 202646, details: v.cupHonorEncode(202646, [{ pc: 1, place: 1 }]) };
  const staleBoards = () => world([], weekBoards10().concat(cupBoards10(honorNow.concat([stale]))));
  const d1 = run(staleBoards(), { SOLO_FILE: r1.state.SOLO_FILE });
  const d2 = run(staleBoards(), { SOLO_FILE: d1.state.SOLO_FILE });
  const d3 = run(staleBoards(), { SOLO_FILE: S.advance(d2.state, 31 * 60000).SOLO_FILE });
  const delSid = (r) => delTo(r, BOARD.honor).map((p) => field(p, 'steamid')).join();
  T('[12] e2e F3: a stale row deleted once; the lagging read right after does not delete it again; 31 min later it does', [d1, d2, d3].every((r) => r.code === 0) && delSid(d1) === SID(9) && delSid(d2) === '' && delSid(d3) === SID(9), [delSid(d1), delSid(d2), delSid(d3)].join(' / '));
  PRIV.push(['[12] F3 del', d1], ['[12] F3 del again', d2]);
  for (const [label, r] of PRIV.slice(-5)) T(label + ': state free of raw steamIDs (Q392; hw.gone / hw.del hold pids)', rawIn(r).length === 0, rawIn(r).join(','));
  // mutations over main(): each fix taken away turns its e2e check red
  const SRCV = fs.readFileSync(path.join(__dirname, '..', 'validate.js'), 'utf8');
  const mut12 = [
    ['F2 off (a landed winner never written again)', [[' || (cur && (cur.s | 0) !== (week | 0))) writes.push(', ') writes.push(']],
      (script) => sidsSet(S.runCron(world([], weekBoards10().concat(cupBoards10(f2Board))), { SOLO_FILE: r1.state.SOLO_FILE }, { SEASON_NOW: NOW_W48 }, script, 'endless-cup-mut')).length === 0],
    ['F3 gone off (a lagging read of the deleted row counts as current)', [['if (!gone[sid] && cur && ', 'if (cur && '], ['else if (gone[sid] || !(landed', 'else if (!(landed']],
      (script) => sidsSet(S.runCron(world([], weekBoards10().concat(cupBoards10(honorNow), [banB([])])), { SOLO_FILE: g1.state.SOLO_FILE }, { SEASON_NOW: NOW_W48 }, script, 'endless-cup-mut')).length === 0],
    ['F3 del off (deleted again on every lagging read)', [[' && !(del[sid] && now - del[sid] < CUP_DEL_LAG_MS)) deletes.push(sid);', ') deletes.push(sid);']],
      (script) => delTo(S.runCron(staleBoards(), { SOLO_FILE: d1.state.SOLO_FILE }, { SEASON_NOW: NOW_W48 }, script, 'endless-cup-mut'), BOARD.honor).length > 0],
  ];
  for (const [label, edits, check] of mut12) {
    let src = SRCV, okAnchors = true;
    for (const [from, to] of edits) { if (src.split(from).length !== 2) { okAnchors = false; bad('[12] mutant ' + label + ': anchor not found exactly once: ' + from); break; } src = src.replace(from, () => to); }
    if (!okAnchors) continue;
    const script = path.join(__dirname, '..', '.mutant-endless-cup-f23-' + process.pid + '.js');
    try { fs.writeFileSync(script, src); T('[12] mutant (' + label + ') is caught', check(script)); }
    finally { try { fs.unlinkSync(script); } catch (e) {} }
  }
}

console.log(failN ? ('FAIL (endless-cup) ' + failN) : 'ALL PASS (endless-cup)');
process.exit(failN ? 1 : 0);
