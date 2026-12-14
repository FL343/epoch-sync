'use strict';
// O1152 H3 piece C (2026-12-03): the season rewards (validate.js processSeasonGrants; points-plan.js SEASON_REWARDS; season-iface
// section 7; the user 12-02 via the coordinator: "write what is due when the standings are final, again until the evening's opening,
// only add"). Built-in table: the founding season (0) closes 2026-12-31 12:00 Beijing, season 1 opens 20:00.
//   [1] pure: rankedGamesOf (the '1:<code>' career cells: CAREER_MODES index of 'ranked'); seasonGrantDue on the season 0 table (a tier grants every tier bit up to
//       it, the higher of the two boards' tiers, the top 100 of each board by rank, 10 games of versus + endless); seasonRanks
//       (ties by Steam's rank); seasonGrantWindow (the break before final: none; final or kept final: the 'break' round; season 1 open
//       with season 0's last round not written: 'last'; written: none; season 0 open: none)
//   [1b] the key shape on a real ranked settle (its seats' xp state counts 1 ranked game each)
//   [2] the real job (stubbed Steam) at 14:05 Beijing, the standings final: every due bit written in one round, the bits already on
//       a row kept, the endless score and runs from the chain memory (over the board row), an unplaced endless row gets nothing, a
//       silver player only his top-100 bit (quick games do not count); season-state.json keeps the round (g[0].first);
//       the pulse says final 1 the same run; the next run writes nothing (all held)
//   [3] the hold: one row a run (SEASON_GRANTS_PER_RUN=1) -> the pulse says final 0 while rows are owed; the run that writes the
//       last owed row says 1
//   [4] the switch: SEASON_GRANTS=off -> no grant write, the pulse's final 1 at once
//   [5] the last round: the first run of season 1 (20:05) writes what the boards still owe and keeps g[0].last + the season 1
//       games base; the run after it reads no season 0 board
//   [6] a board missing from the listing: the round stays open, the final is not held
//   [7] the full settle path at 14:05: a win carrying a player over the gold line fails to write -> the waiting write counts (the
//       board still reads the old score)
//   [8] the last round at 20:05: a write that waited through the break lands on last season's board that run -> it counts
//   [M] mutations: a tier no longer granting the lower tier bits -> [1] red; the hold dropped -> [3] red; the switch ignored -> [4]
//       red; the last round never closing -> [5] red; a board read short holding the final -> [6] red; the ranked games off
//       name-keyed cells -> [1] / [1b] red; no waiting write in the break -> [7] red; no overlay in the last round -> [8] red; the
//       endless board row over the chain memory -> [2] red
// Usage: node test/season-grants.js
const fs = require('fs'), os = require('os'), path = require('path');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB.concat(['SEASON_STATE_FILE', 'GRANT_FLOOR_FILE', 'RULES_CFG_FILE', 'ENDLESS_RATING_LB', 'ENDLESS_RATING_LB_SOLO'])) delete process.env[k];
process.env.RULES_CFG_FILE = require('path').join(require('os').tmpdir(), 'no-rules-cfg-' + process.pid, 'rules-cfg.json');   // O1247: never the live remote numbers (data; tools/run-tests.js)
process.env.STATE_SALT = 's';
const v = require(H.VALIDATE);
const PP = require(path.join(H.ROOT, 'points-plan.js'));

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const J = JSON.stringify;
const BJ = (s) => Date.parse('2026-12-31T' + s + '+08:00');
const B = (...bits) => bits.reduce((m, b) => m | (1 << b), 0) | 0;

// ---- [1] pure ----
function pureCases(V) {
  const e = [];
  const eq = (label, got, want) => { if (J(got) !== J(want)) e.push(label + ': ' + J(got) + ' != ' + J(want)); };
  // careerCellAdd keys a cell '<mode index>:<character code>' (CAREER_MODES: 0 quick, 1 ranked, ...) -- the advisor's review 12-03
  //   caught the first version reading 'ranked:*' (always 0); [1b] below checks the key shape on a real settle
  eq('rankedGamesOf: the ranked cells (1:*), not quick (0:*)', V.rankedGamesOf({ cm: { '1:1': [6, 100, 3, 3], '1:3': [4, 10, 1, 3], '0:1': [50, 1, 1, 1] } }), 10);
  eq('rankedGamesOf: a name-keyed cell is not a career cell', V.rankedGamesOf({ cm: { 'ranked:1': [9, 1, 1, 1] } }), 0);
  eq('rankedGamesOf of nothing', V.rankedGamesOf(null), 0);
  const D = (p) => V.seasonGrantDue(0, p);
  eq('gold 2000 (versus): bit 9', D({ vsLp: 2000 }), B(9));
  eq('diamond 4100 (versus): gold + platinum + diamond 9 10 11', D({ vsLp: 4100 }), B(9, 10, 11));
  eq('grandmaster 8200: 9..13', D({ vsLp: 8200 }), B(9, 10, 11, 12, 13));
  eq('silver 1999 on both: nothing', D({ vsLp: 1999, elpLp: 1500 }), 0);
  eq('the higher of the two boards: versus silver, endless platinum 3100 -> 9 10', D({ vsLp: 1500, elpLp: 3100 }), B(9, 10));
  eq('versus rank 100: bit 14; endless rank 101: no 15', D({ vsRank: 100, elpRank: 101 }), B(14));
  eq('endless rank 1: bit 15', D({ elpRank: 1 }), B(15));
  eq('10 games: bit 8; 9: none', [D({ games: 10 }), D({ games: 9 })], [B(8), 0]);
  eq('a season without a table: nothing', V.seasonGrantDue(5, { vsLp: 9000, vsRank: 1, games: 99 }), 0);
  const rk = V.seasonRanks([{ sid: 'a', score: 100, steamRank: 3 }, { sid: 'b', score: 200, steamRank: 1 }, { sid: 'c', score: 100, steamRank: 2 }, { sid: 'd', score: 100 }]);
  eq('seasonRanks: by score, ties by Steam\'s rank, then the order given', ['b', 'c', 'a', 'd'].map((s) => rk.get(s)), [1, 2, 3, 4]);
  const W = (st, t, f) => V.seasonGrantWindow(st, BJ(t), f);
  eq('window: 13:00 the break, not final -> none', W({}, '13:00:00', false), null);
  eq('window: 14:05 final -> the break round of season 0', W({}, '14:05:00', true), { S: 0, round: 'break' });
  eq('window: kept final (st.fin) -> the break round', W({ fin: { 0: 1 } }, '15:00:00', false), { S: 0, round: 'break' });
  eq('window: 20:05, season 0\'s last round not written -> last', W({ g: { 0: { first: 1 } } }, '20:05:00', false), { S: 0, round: 'last' });
  eq('window: written -> none', W({ g: { 0: { first: 1, last: 2 } } }, '20:10:00', false), null);
  eq('window: season 0 open -> none', W({}, '11:00:00', true), null);
  return e;
}
{ const e = pureCases(v); T('[1] rankedGamesOf / seasonGrantDue / seasonRanks / seasonGrantWindow (' + 18 + ' cases)', !e.length, J(e)); }
// [1b] the key shape on a real settle: a ranked match through the real job -> each seat's xp state counts one ranked game
function realCm(script) {
  const P = H.SID(9481), Q = H.SID(9482), ros = [P, Q], sc = [6000, 5000];
  const S0 = ros.map((s, seat) => ({ sid: s, d: H.rec(0xB2, 2, 0x94811, seat, 0, false, ros, sc) })), R0 = ros.map((s, seat) => ({ sid: s, d: H.rec(0xB1, 2, 0x94811, seat, seat + 1, seat === 0, ros, sc) }));
  const bd = (recs) => H.shardBoards(recs, [{ id: 5, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] }, { id: 7, name: 'points', entries: [] }, { id: 8, name: 'cp_bank', entries: [] }]);
  const r1 = H.runCron(bd(S0), null, null, script || null, 'season-grants'), r2 = H.runCron(bd(S0.concat(R0)), H.advance(r1.state, 5 * 60000), null, script || null, 'season-grants');
  const xp = r2.state.XP_FILE || {};
  return { ok: r2.code === 0 && v.rankedGamesOf(xp[v.pid(P)]) === 1 && v.rankedGamesOf(xp[v.pid(Q)]) === 1, cm: [xp[v.pid(P)] && xp[v.pid(P)].cm, xp[v.pid(Q)] && xp[v.pid(Q)].cm], out: r2.out.slice(-300) };
}
{ const c = realCm(); T('[1b] the key shape on a real settle: one ranked match -> rankedGamesOf counts 1 for each seat', c.ok, J(c.cm) + ' ' + c.out); }
// the same settle's xp state read by another build's rankedGamesOf (the mutation of [M])
let REAL_XP = null;
function realCmWith(V) {
  if (!REAL_XP) { const c = realCm(); REAL_XP = c.ok ? [c.cm[0], c.cm[1]] : null; }
  return !!REAL_XP && V.rankedGamesOf({ cm: REAL_XP[0] }) === 1 && V.rankedGamesOf({ cm: REAL_XP[1] }) === 1;
}

// ---- the real job ----
const OPS = H.SID(9401), A = H.SID(9402), Bp = H.SID(9403), C = H.SID(9404), Dp = H.SID(9405), E = H.SID(9406), F = H.SID(9407);
const GRANT = 70, PULSE = 62, POINTS = 7, ELR = 63;
const gmask = (w0, w1) => [(0xCF | (1 << 8)), 1000, w0 | 0, w1 | 0];
const elRow = (lp, placed) => PP.elpRowDetails({ n: 3, tier: PP.lpTierIdx(lp), placed: placed ? 1 : 0, h: { solo: null, duo: null, trio: null, quad: null } }, []);
const POINTS_ROWS = [{ steamID: A, score: 4100 }, { steamID: Bp, score: 2100 }, { steamID: E, score: 2050 }, { steamID: F, score: 1200 }];
const ELR_ROWS = [{ steamID: C, score: 2500, details: elRow(2500, true) }, { steamID: Dp, score: 3500, details: elRow(3500, false) }];
const XP = { [v.pid(A)]: { lastWinDay: 0, games: 12, cm: { '1:1': [10, 100, 6, 4] } }, [v.pid(F)]: { lastWinDay: 0, games: 9, cm: { '1:2': [9, 100, 1, 8], '0:2': [30, 100, 10, 20] } } };
// the chain memory: C placed at 3100 in the job's own state (the board row still reads 2500) with 10 competitive endless runs
const SOLO = { hist: { [v.elpAllKey(v.pid(C), 0)]: { lp: 3100, placed: 1, seedRun: null, n: 10, ring: [], t: 0 } } };
const boards = (grantRows) => H.shardBoards([], [{ id: 5, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] },
  { id: POINTS, name: 'points', entries: POINTS_ROWS }, { id: 8, name: 'cp_bank', entries: [] }, { id: ELR, name: 'endless_rating_all', entries: ELR_ROWS },
  { id: GRANT, name: 'grant_box', entries: grantRows }, { id: 61, name: 'version_gate', entries: [{ steamID: OPS, score: 1 }] }, { id: PULSE, name: 'cron_pulse', entries: [{ steamID: OPS, score: 1 }] }]);
const envAt = (t, extra) => Object.assign({ SEASON_NOW: new Date(BJ(t)).toISOString(), RULES_CFG_FILE: path.join(os.tmpdir(), 'season-grants-no-cfg.json') }, extra || {});
const grantsOf = (r) => { const out = {}; for (const p of r.posts) if (/SetLeaderboardScore/.test(p.url) && new RegExp('leaderboardid=' + GRANT + '(&|$)').test(p.body)) out[/steamid=([0-9]+)/.exec(p.body)[1]] = H.postDetails(p.body); return out; };
const finalOf = (r) => { const w = H.postsOf(r, PULSE, OPS); const d = w.length ? w[w.length - 1].details : null; const i = d ? d.indexOf(0x5EA5) : -1; return i < 0 ? null : d[i + 8]; };
const GR0 = [{ steamID: E, score: 2, details: gmask(B(0, 3), 0) }];   // E holds two redeemed items already
// A diamond, 10 ranked games, rank 1; B gold rank 2; C endless platinum by the chain memory (3100, the board says 2500) with 10
//   competitive endless runs, endless rank 1; E gold rank 3 (two redeemed items kept); F silver with 9 ranked games (30 quick ones do
//   not count): only the top 100 (rank 4 of the 4 rows); D's endless row is not placed: nothing
const WANT = { [A]: B(8, 9, 10, 11, 14), [Bp]: B(9, 14), [C]: B(8, 9, 10, 15), [E]: B(0, 3, 9, 14), [F]: B(14) };
const run = (t, grantRows, files, extra, script) => H.runCron(boards(grantRows), Object.assign({ SOLO_FILE: SOLO }, files || {}), envAt(t, extra), script || null, 'season-grants');
function caseFirst(script) {
  const e = [];
  const r = run('14:05:00', GR0, { XP_FILE: XP }, null, script);
  const w = grantsOf(r), got = {};
  for (const s of Object.keys(w)) got[s] = w[s][2];
  if (r.code !== 0 || J(got) !== J(WANT) || Object.values(w).some((d) => d[3] !== 0)) e.push('writes ' + J(got) + ' want ' + J(WANT) + ' ' + r.out.slice(-500));
  const st = r.state.SEASON_STATE_FILE || {};
  if (!st.g || !st.g['0'] || st.g['0'].first == null) e.push('g[0].first not kept: ' + J(st));
  if (finalOf(r) !== 1) e.push('pulse final ' + finalOf(r) + ' (want 1 the same run)');
  const after = Object.keys(WANT).map((s) => ({ steamID: s, score: 1, details: gmask(WANT[s], 0) }));
  const r2 = run('14:10:00', after, Object.assign({ XP_FILE: XP }, { SEASON_STATE_FILE: st, GRANT_FLOOR_FILE: r.state.GRANT_FLOOR_FILE || {} }), null, script);
  if (r2.code !== 0 || Object.keys(grantsOf(r2)).length || finalOf(r2) !== 1) e.push('next run: ' + J(grantsOf(r2)) + ' final ' + finalOf(r2));
  return e;
}
function caseHold(script) {
  const e = [];
  const r = run('14:05:00', GR0, { XP_FILE: XP }, { SEASON_GRANTS_PER_RUN: '1' }, script);
  if (r.code !== 0 || Object.keys(grantsOf(r)).length !== 1 || finalOf(r) !== 0) e.push('one row a run: ' + J(grantsOf(r)) + ' final ' + finalOf(r) + ' ' + r.out.slice(-400));
  const st = r.state.SEASON_STATE_FILE || {};
  if (st.g && st.g['0'] && st.g['0'].first != null) e.push('first kept while rows are owed: ' + J(st));
  const r2 = run('14:10:00', GR0, { XP_FILE: XP, SEASON_STATE_FILE: st, GRANT_FLOOR_FILE: { [v.pid(A)]: WANT[A], [v.pid(Bp)]: WANT[Bp], [v.pid(C)]: WANT[C], [v.pid(F)]: WANT[F] } }, { SEASON_GRANTS_PER_RUN: '1' }, script);
  if (r2.code !== 0 || J(Object.keys(grantsOf(r2))) !== J([E]) || finalOf(r2) !== 1) e.push('the last owed row: ' + J(grantsOf(r2)) + ' final ' + finalOf(r2) + ' ' + r2.out.slice(-400));
  return e;
}
function caseOff(script) {
  const r = run('14:05:00', GR0, { XP_FILE: XP }, { SEASON_GRANTS: 'off' }, script);
  return (r.code === 0 && !Object.keys(grantsOf(r)).length && finalOf(r) === 1 && /season grants: off/.test(r.out)) ? [] : ['off: ' + J(grantsOf(r)) + ' final ' + finalOf(r) + ' ' + r.out.slice(-300)];
}
function caseLast(script) {
  const e = [];
  const st0 = { fin: { 0: 1 }, rep: { 0: 1 }, g: { 0: { first: 1 } } };
  const r = run('20:05:00', GR0, { XP_FILE: XP, SEASON_STATE_FILE: st0 }, null, script);
  const st = r.state.SEASON_STATE_FILE || {};
  if (r.code !== 0 || J(Object.keys(grantsOf(r)).sort()) !== J(Object.keys(WANT).sort())) e.push('the last round writes what is owed: ' + J(grantsOf(r)) + ' ' + r.out.slice(-400));
  if (!st.g || st.g['0'].last == null || !st.base || !st.base['1'] || st.base['1'][v.pid(A)] !== 10 || st.base['1'][v.pid(F)] !== 9) e.push('last + base not kept: ' + J(st));
  const r2 = run('20:10:00', GR0, { XP_FILE: XP, SEASON_STATE_FILE: st }, null, script);
  if (r2.code !== 0 || Object.keys(grantsOf(r2)).length || /season 0 points board/.test(r2.out)) e.push('after the last round: ' + J(grantsOf(r2)) + ' ' + r2.out.slice(-300));
  return e;
}
{ const e = caseFirst(); T('[2] 14:05, final: every due bit written in one round (bits already held kept; unplaced endless / silver get nothing), the round kept, the pulse says 1; the next run writes nothing', !e.length, J(e)); }
{ const e = caseHold(); T('[3] one row a run: the pulse holds the final at 0 while rows are owed, says 1 on the run that writes the last one', !e.length, J(e)); }
{ const e = caseOff(); T('[4] SEASON_GRANTS=off: no grant write, the final at once', !e.length, J(e)); }
{ const e = caseLast(); T('[5] 20:05 the first run of season 1: the last round writes what is owed, keeps g[0].last and the season 1 games base; the next run reads no season 0 board', !e.length, J(e)); }
// [6] a board missing from the listing (the endless points board): the round stays open (not counted done) but the final is NOT
//   held -- the coordinator's rule: only rows owed within the run's budget may hold it, a failure never does
function caseMissing(script) {
  const bd = H.shardBoards([], [{ id: 5, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] }, { id: POINTS, name: 'points', entries: POINTS_ROWS },
    { id: 8, name: 'cp_bank', entries: [] }, { id: GRANT, name: 'grant_box', entries: GR0 }, { id: 61, name: 'version_gate', entries: [{ steamID: OPS, score: 1 }] }, { id: PULSE, name: 'cron_pulse', entries: [{ steamID: OPS, score: 1 }] }]);
  const r = H.runCron(bd, { XP_FILE: XP }, envAt('14:05:00'), script || null, 'season-grants');
  const st = r.state.SEASON_STATE_FILE || {};
  return (r.code === 0 && finalOf(r) === 1 && !(st.g && st.g['0'] && st.g['0'].first != null) && /endless_rating_all not on the listing/.test(r.out)) ? [] : ['missing board: final ' + finalOf(r) + ' ' + J(st) + ' ' + r.out.slice(-400)];
}
{ const e = caseMissing(); T('[6] the endless points board missing: the round stays open, the final is not held (says 1)', !e.length, J(e)); }

// [7] / [8] the full settle path and the score overlay (the advisor's review 12-03: the boards lag a write, and the last round has no
//   later round). G (1990, silver) beats Hh (1500) in a ranked match begun at 11:55: the win carries G over the gold line (2000).
const G = H.SID(9471), Hh = H.SID(9472);
function gMatch(hash) {
  const ros = [G, Hh], sc = [6000, 5000];
  const S0 = ros.map((s, seat) => ({ sid: s, d: H.rec(0xB2, 2, hash, seat, 0, false, ros, sc) })), R0 = ros.map((s, seat) => ({ sid: s, d: H.rec(0xB1, 2, hash, seat, seat + 1, seat === 0, ros, sc) }));
  return { S: S0, all: S0.concat(R0) };
}
const gBoards = (recs, pts) => H.shardBoards(recs, [{ id: 5, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] },
  { id: POINTS, name: 'points', entries: Object.keys(pts).map((s) => ({ steamID: s, score: pts[s] })) }, { id: 9, name: 'points_s1', entries: [] }, { id: 8, name: 'cp_bank', entries: [] },
  { id: ELR, name: 'endless_rating_all', entries: [] }, { id: GRANT, name: 'grant_box', entries: [] }, { id: 61, name: 'version_gate', entries: [{ steamID: OPS, score: 1 }] }, { id: PULSE, name: 'cron_pulse', entries: [{ steamID: OPS, score: 1 }] }]);
const FAILP = { points: 500 };
// steps [[ms, recs, t, extraEnv]]; the boards never show this run's own writes (the read lag at its worst)
function gSteps(steps, script) {
  const rs = []; let state = null;
  for (const [ms, recs, t, extra] of steps) {
    const r = H.runCron(gBoards(recs, { [G]: 1990, [Hh]: 1500 }), state ? H.advance(state, ms) : null, envAt(t, extra), script || null, 'season-grants');
    rs.push(r); state = r.state;
    if (r.code !== 0) break;
  }
  return rs;
}
function caseBreakOverlay(script) {
  // 11:55 the starts; 14:05 the results (the full path: the match settles in the break), its points writes fail -> G's 2000+ waits
  const m = gMatch(0x94701), rs = gSteps([[0, m.S, '11:55:00'], [130 * 60000, m.all, '14:05:00', { STUB_FAIL_POST: J(FAILP) }]], script);
  const r = rs[1], w = r && grantsOf(r)[G], wv = r && (((r.state.PENDING_WRITES_FILE || {})[v.pid(G)] || {}).w || {}).v;
  const okk = r && r.code === 0 && wv >= 2000 && w && ((w[2] | 0) & B(9)) !== 0 && /season grants: season 0 \(break round\)/.test(r.out);
  return okk ? [] : ['break overlay: waiting ' + wv + ' grant ' + J(w) + ' ' + (r ? r.out.slice(-500) : 'no run')];
}
function caseLastOverlay(script) {
  // the same win at 11:50, its writes failing through the break (the rewards off then), Steam back at 20:05: the first run of season 1
  //   writes it to last season's board (lpPrevWritten) and its last round must see it, though the board still reads 1990
  const m = gMatch(0x94702), off = { SEASON_GRANTS: 'off', STUB_FAIL_POST: J(FAILP) };
  const rs = gSteps([[0, m.S, '11:45:00', off], [5 * 60000, m.all, '11:50:00', off], [130 * 60000, m.all, '14:00:00', off], [365 * 60000, m.all, '20:05:00']], script);
  const r = rs[3], w = r && grantsOf(r)[G];
  const landed = r && H.postsOf(r, POINTS, G).some((p) => p.score >= 2000);
  const okk = r && r.code === 0 && landed && w && ((w[2] | 0) & B(9)) !== 0 && /season grants: season 0 \(last round\)/.test(r.out);
  return okk ? [] : ['last overlay: landed ' + landed + ' grant ' + J(w) + ' ' + (r ? r.out.slice(-500) : 'no run (' + rs.length + ')')];
}
{ const e = caseBreakOverlay(); T('[7] the full settle path at 14:05: G\'s win (1990 -> past 2000) fails to write; the board reads 1990, the waiting write counts -> gold (bit 9)', !e.length, J(e)); }
{ const e = caseLastOverlay(); T('[8] the last round (20:05): G\'s write lands on last season\'s board this very run; the board reads 1990, the landed write counts -> gold (bit 9)', !e.length, J(e)); }

// ---- [M] mutations ----
{
  const ROOT = H.ROOT.replace(/\\/g, '/');
  const mutant = (good, badS) => {
    let m = fs.readFileSync(H.VALIDATE, 'utf8');
    if (m.indexOf(good) < 0) throw new Error('mutation anchor missing: ' + good.slice(0, 80));
    m = m.split(good).join(badS).replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/__dirname/g, JSON.stringify(ROOT));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'season-grants-mut-')), p = path.join(dir, 'validate.js');
    fs.writeFileSync(p, m);
    return { p, done: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} } };
  };
  const caught = (label, good, badS, red) => {
    let mu = null;
    try { mu = mutant(good, badS); T('[M] ' + label, red(mu.p)); } catch (e) { bad('[M] ' + label + ': ' + e.message); } finally { if (mu) mu.done(); }
  };
  const mod = (p) => { delete require.cache[p]; return require(p); };
  caught('a tier grants only its own bit -> [1] red', "else if (r.kind === 'tier') due = tier >= r.tier;", "else if (r.kind === 'tier') due = tier === r.tier;", (p) => pureCases(mod(p)).length > 0);
  caught('the hold dropped -> [3] red', "SEASON_GRANT_HOLD = (win.round === 'break' && g.first == null) ? { on: true, done: false } : null;", 'SEASON_GRANT_HOLD = null;', (p) => caseHold(p).length > 0);
  caught('the switch ignored -> [4] red', "const SEASON_GRANTS_ON = !/^(off|0|false|no)$/i.test(String(process.env.SEASON_GRANTS || '').trim());", 'const SEASON_GRANTS_ON = true;', (p) => caseOff(p).length > 0);
  caught('the last round never closing -> [5] red', "if (win.round === 'last') g.last = min;", '', (p) => caseLast(p).length > 0);
  caught('a board read short holds the final -> [6] red', '      if (!vs.complete || !el.complete) SEASON_GRANT_HOLD = null;', '', (p) => caseMissing(p).length > 0);
  caught('the ranked games read off name-keyed cells (the first version) -> [1] and [1b] red', "const pre = CAREER_MODES.indexOf('ranked') + ':';", "const pre = 'ranked:';",
    (p) => pureCases(mod(p)).length > 0 && !realCmWith(mod(p)));
  caught('the waiting write not counted in the break -> [7] red', 'const lw = lpWaiting(sid); if (lw) return lw.v | 0;', '', (p) => caseBreakOverlay(p).length > 0);
  caught('no overlay in the last round -> [8] red', '} else if (prevRound) {', '} else if (false) {', (p) => caseLastOverlay(p).length > 0);
  caught('the endless board row over the chain memory -> [2] red', 'if (c && c.placed && c.lp != null) return { sid, score: c.lp | 0, steamRank: e.rank };', '', (p) => caseFirst(p).length > 0);
}

console.log(failN ? ('season-grants: ' + failN + ' FAIL') : 'season-grants: all ok');
process.exit(failN ? 1 : 0);
