'use strict';
// O1093 (companion KNIFE_O1093 sections 3.1 / 7; the user's calls of 2026-11-26 / 27): the skill catch-up of ranked versus.
// A player's deserved points = the points at the place of the points board that matches his hidden-rating place (catch-up.js
// builds the table); the job publishes them on the 4th int of his rating row and keeps them in his skill entry (`cu`); at a
// ranked settle a WIN on the strong side of a mismatch by a player at diamond or up who is under his deserved points is
// paid in full instead of cut to the tier's rs, never past the deserved points (points-plan.js catchUpOf). One-sided: nobody
// is ever lowered. A class lock, not a point fix -- the tripwires T1..T9 of the plan's section 7 live here ([T6]: the soft
// top tier, test/lp-landing.js [L5]; [T8]: the client, the companion repo's test/rank-status.js):
//   [1] the table, pure: hidden rank (ties share the better place), the points at that place, the ends, the games gate
//   [2] the ranked games of the career matrix: the ranked cells only
//   [3] the rule on one row, pure: the full win, the stop at the deserved points, the floor, a loss, a fair match, a weak side,
//       a pair (each member his own), a trio and a couch pair (their own win tax stays), a team win, the top tier's rs 0
//   [T1] one-sided, random matches (every code, units, ranks, tiers): a part whose deserved points are at or under his points
//        (or absent) settles bit for bit as without them; with any deserved points no row is ever lowered, and the rows of
//        the other players do not move
//   [T3] never past: every raised row gained at most des - points and at most the cut it took
//   [T5] a fair match, a player under the floor: bit for bit the rows of before (the same random matches + the golden cases)
//   [T7] the endless settles do not read the soft top tier: every endless settle function at the golden inputs (each also
//        moved along the top tier's line) equals the reading of a module whose topSoft is dead
//   [W]  a simulated ladder (fixed seeds, several groups; the real table + the real plan + the real line): the player first
//        by hidden rating who starts 600 behind the leader (who plays the most) draws level within 60 of his matches ([T2];
//        without the rule never, or past 180); every raise goes to a player whose points place was behind his hidden place, at the floor or up, with
//        the games ([T1]); no raise lifts a player past the points at his hidden place by more than the match's own win
//        ([T3] / [T4]: the top of the board is not inflated -- the place is counted by the test itself); the leader, sixth
//        by hidden rating, settles the same line match for match with and without the rule; the order of the top is closer
//        to the order by hidden rating than without the rule
//   [4]-[8] over the REAL validate.js main() (offline board stub): the number is published and kept; the NEXT match is paid
//        in full (the settle's line, the run's summary) while a run with CATCH_UP=off pays the cut win; a failed rating write
//        goes out again with the same number; CATCH_UP=off sweeps the rows that carry one; the table throwing leaves the run
//        settling (fail-open)
//   [5b] a brawl of four (the plan's scripted order, section 6.3): the board's leader wins -- his line is the one of a run
//        with CATCH_UP=off, bit for bit; the player under his number, second, is raised to his own full (smaller) win; the
//        two gold players settle the same either way
//   [9] the soft top tier end to end: a master's promotion lands on the line + 20, a grandmaster's loss under the line lands
//       150 under it with the receipt's SERIES
//   [T9] wiring: every settleLine( call of validate.js is a versus line (versusLine / lineMode), every plan row built for a
//        settle carries the deserved points, the table is built after the settles and before the rating rows are laid ahead
//   [M] mutations, each must turn its check red
const fs = require('fs'), os = require('os'), path = require('path');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB.concat(['CATCH_UP'])) delete process.env[k];
process.env.STATE_SALT = 's';
process.env.RULES_CFG_FILE = require('path').join(require('os').tmpdir(), 'no-rules-cfg-' + process.pid, 'rules-cfg.json');   // O1247: never the live remote numbers (data), also when this file is run directly
const v = require(H.VALIDATE);
const PP = require(path.join(H.ROOT, 'points-plan.js'));
const CU = require(path.join(H.ROOT, 'catch-up.js'));
const tsm = require(path.join(H.ROOT, 'trueskill.js'));
const PSRC = fs.readFileSync(path.join(H.ROOT, 'points-plan.js'), 'utf8');

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const J = JSON.stringify;
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const SOFT = { topSoft: true };
const loadPP = (pairs) => { let s = PSRC; for (const [a, b] of pairs) { if (s.indexOf(a) < 0) throw new Error('mutation anchor missing: ' + a.slice(0, 80)); s = s.split(a).join(b); } const w = {}; new Function('window', s)(w); return w.POINTS_PLAN; };

console.log('=== the skill catch-up of ranked versus (O1093; RULES_VER ' + PP.RULES_VER + ', floor ' + PP.CATCH_FLOOR + ', games ' + CU.CATCH_MIN_GAMES + ') ===');
// ---- [1] the table ----
// a board shaped like the live top (synthetic numbers): six players by points (points, hidden rating), plus a tail
const TOP = [[6400, 2160], [5800, 2280], [5500, 2100], [5450, 2150], [4800, 2120], [4700, 2180], [900, 1000], [600, 1000]];
const tableOn = (C) => C.tableOf(TOP.map((x) => ({ lp: x[0], hidden: x[1] })));
function pureOff(C) {
  const off = [], t = tableOn(C);
  const eq = (name, got, want) => { if (J(got) !== J(want)) off.push(name + ': ' + J(got) + ' != ' + J(want)); };
  eq('table', [t.n, t.lpDesc.slice(0, 3), t.hiddenDesc.slice(0, 3)], [8, [6400, 5800, 5500], [2280, 2180, 2160]]);
  eq('first by hidden -> the leader\'s points', C.desOf(t, 2280, 99), 6400);
  eq('second by hidden (6th by points) -> the points of place 2', C.desOf(t, 2180, 99), 5800);
  eq('the leader, third by hidden -> the points of place 3 (under his own: no pool)', C.desOf(t, 2160, 99), 5500);
  eq('a tie shares the better place', [C.hiddenRankOf(t, 1000), C.desOf(t, 1000, 99)], [7, 900]);
  eq('rated under everybody -> past the end of the board: none', [C.hiddenRankOf(t, 5), C.desOf(t, 5, 99)], [9, 0]);
  eq('rated above everybody -> place 1', [C.hiddenRankOf(t, 9999), C.desOf(t, 9999, 99)], [1, 6400]);
  eq('under ' + C.CATCH_MIN_GAMES + ' ranked games -> none', [C.desOf(t, 2280, C.CATCH_MIN_GAMES - 1), C.desOf(t, 2280, C.CATCH_MIN_GAMES)], [0, 6400]);
  eq('an empty table -> none', [C.desOf(C.tableOf([]), 2280, 99), C.desOf(null, 2280, 99), C.deservedOf([], 1)], [0, 0, 0]);
  eq('rows without a number are left out', C.tableOf([{ lp: 100, hidden: 1 }, { lp: NaN, hidden: 5 }, null, { lp: 50 }]).n, 1);
  // nobody's deserved points exceed the board's top; a player whose points place is at or above his hidden place gets a number
  //   at or under his points, one behind it a number at or over them
  const r = rng(20261127);
  for (let g = 0; g < 40; g++) {
    const rows = []; for (let i = 0; i < 60; i++) rows.push({ lp: Math.floor(r() * 8000), hidden: 900 + Math.floor(r() * 1500) });
    const tb = C.tableOf(rows);
    for (const q of rows) {
      const d = C.desOf(tb, q.hidden, 99), lpRank = 1 + rows.filter((x) => x.lp > q.lp).length, hRank = C.hiddenRankOf(tb, q.hidden);
      if (d > tb.lpDesc[0]) { off.push('above the top'); break; }
      if (lpRank <= hRank && d > q.lp) { off.push('a player ahead of his rating got a pool: ' + J([q, d, lpRank, hRank])); break; }
      if (lpRank > hRank && d < q.lp) { off.push('a player behind his rating got less than his points: ' + J([q, d, lpRank, hRank])); break; }
    }
  }
  return off;
}
{ const off = pureOff(CU); T('[1] the table: hidden rank, the points at that place, ties, the ends, the games gate, no pool for a player ahead of his rating', off.length === 0, off.join(' | ')); }
T('[1] the floor of the table\'s summary is the rule\'s own', CU.CATCH_FLOOR === PP.CATCH_FLOOR && PP.CATCH_FLOOR === PP.LP_SEG[4].min && PP.CATCH_FLOOR === 4000);
// ---- [2] ranked games ----
T('[2] ranked games = the ranked cells of the career matrix', CU.rankedGamesOf({ cm: { '0:1': [50, 1, 1, 1], '1:0': [12, 1, 1, 1], '1:3': [9, 1, 1, 1], '10:1': [7, 0, 0, 0], '4:0': [3, 0, 0, 0] } }) === 21
  && CU.rankedGamesOf({}) === 0 && CU.rankedGamesOf(null) === 0 && CU.rankedGamesOf({ cm: { '1:0': 'x' } }) === 0);

// ---- [3] the rule on one row ----
const ffa = (b, mask, trioAt) => (b | ((mask | 0) << 4) | ((trioAt | 0) << 8));
const part = (id, seat, mmr, rank, lp, des) => Object.assign({ steamID: id, seat, mmr, rank, lp }, des != null ? { des } : {});
const weak3 = (r1, r2, r3) => [part('b', 1, 1500, r1, 2400), part('c', 2, 1600, r2, 2600), part('d', 3, 1400, r3, 2000)];
function ruleOff(P) {
  const off = [], eq = (name, got, want) => { if (J(got) !== J(want)) off.push(name + ': ' + J(got) + ' != ' + J(want)); };
  const strong = (des, lp, rank, rest) => P.matchPlan([part('a', 0, 2300, rank || 1, lp == null ? 4500 : lp, des)].concat(rest || weak3(2, 3, 4)), 2).a;
  const pick = (row) => [row.adjDelta, row.normalDelta, row.catchUp | 0, row.why];
  eq('no deserved points: the cut win (diamond rs 0.30)', pick(strong(null)), [10, 30, 0, ['expected']]);
  eq('under them: the full win', pick(strong(6400)), [30, 30, 20, ['expected', 'catch_up']]);
  eq('7 under: he stops at them', pick(strong(4507)), [17, 30, 7, ['expected', 'catch_up']]);
  eq('at them / over them: nothing', [pick(strong(4500)), pick(strong(4000)), pick(strong(0))], [[10, 30, 0, ['expected']], [10, 30, 0, ['expected']], [10, 30, 0, ['expected']]]);
  eq('under the floor (platinum 3999): nothing', pick(strong(6400, 3999)), pick(strong(null, 3999)));
  eq('at the floor (4000): the full win', strong(6400, 4000).catchUp, 20);
  eq('second of four (a smaller win: 5 of 11), raised to its own full', pick(strong(6400, 4500, 2, weak3(1, 3, 4))), [11, 11, 6, ['expected', 'catch_up']]);
  eq('a loss on the strong side: the upset loss of before', J(strong(6400, 4500, 4, weak3(1, 2, 3))), J(strong(null, 4500, 4, weak3(1, 2, 3))));
  eq('a fair match: no plan', P.matchPlan([part('a', 0, 2300, 1, 4500, 6400), part('b', 1, 2250, 2, 4700)], 2), null);
  eq('the weak side wins (an upset, full already): nothing', P.matchPlan([part('w', 0, 1500, 1, 4500, 6400), part('s', 1, 2300, 2, 5200)], 2).w.catchUp, undefined);
  eq('master (rs 0.15): 4 -> 23', pick(strong(7000, 6500)), [23, 23, 19, ['expected', 'catch_up']]);
  eq('grandmaster (rs 0): 0 -> 20', pick(strong(8300, 8100)), [20, 20, 20, ['expected', 'catch_up']]);
  {   // a pair on the strong side: each member his own
    const pl = P.matchPlan([part('p0', 0, 2300, 1, 4500, 6000), part('p1', 1, 2250, 2, 4600), part('c', 2, 1500, 3, 2500), part('d', 3, 1450, 4, 2400)], ffa(2, 1, 0));
    eq('a pair: the member under his deserved points is raised, the other keeps the unit\'s delta', [pick(pl.p0), pick(pl.p1)], [[21, 21, 13, ['expected', 'catch_up']], [8, 21, 0, ['expected']]]);
  }
  {   // a trio keeps its convoy tax: the win at RS_TRIO_WIN, not in full
    const pl = P.matchPlan([part('t0', 0, 2300, 1, 4500, 6400), part('t1', 1, 2280, 2, 4600), part('t2', 2, 2260, 3, 4400), part('s3', 3, 1500, 4, 2300), part('s4', 4, 1500, 5, 2300), part('s5', 5, 1500, 6, 2300)], ffa(2, 0, 1));
    eq('a trio: raised to the taxed win (0.7), not the full one', pick(pl.t0), [14, 19, 7, ['expected', 'catch_up']]);
  }
  {   // a couch pair keeps its win tax (COUCH_PAIR_WIN 0.85); the guest's row has no deserved points of its own
    const mt = 2 | (2 << 17);   // seat 1 = the guest of seat 0
    const pl = P.matchPlan([part('m', 0, 2300, 1, 4500, 6400), part('g', 1, 2300, 2, 4500), part('c', 2, 1500, 3, 2500), part('d', 3, 1450, 4, 2400)], mt);
    eq('a couch pair: the main raised to the taxed win (0.85: 18 of 21, from 8), his guest\'s row not', [pick(pl.m), pl.g.catchUp], [[18, 21, 10, ['expected', 'catch_up']], undefined]);
  }
  {   // a team win of the strong team
    const pl = P.matchPlan([part('a0', 0, 2300, 1, 4500, 5200), part('a1', 1, 2250, 2, 4700), part('b2', 2, 1500, 3, 2400), part('b3', 3, 1450, 4, 2300)], 6, { scores: [5, 4, 3, 2], leaverSeats: [], winTeam: 0 });
    eq('a team win: the member under his deserved points gets the full halved win', [pick(pl.a0), pick(pl.a1)], [[16, 16, 10, ['expected', 'catch_up']], [6, 16, 0, ['expected']]]);
    const lost = P.matchPlan([part('a0', 0, 2300, 3, 4500, 5200), part('a1', 1, 2250, 4, 4700), part('b2', 2, 1500, 1, 2400), part('b3', 3, 1450, 2, 2300)], 6, { scores: [1, 1, 3, 2], leaverSeats: [], winTeam: 1 });
    eq('a team loss: nothing', lost.a0.catchUp, undefined);
  }
  return off;
}
{ const off = ruleOff(PP); T('[3] the rule on one row: the full win, the stop, the floor, a loss, a fair match, a pair, a trio, a couch pair, a team, the top tiers', off.length === 0, off.join(' | ')); }

// ---- [T1] [T3] [T5] random matches ----
// one random ranked match: a code (brawl 2-6 with party bits, 2v2, 3v3), ratings, points, places
function randMatch(r) {
  const kind = r();
  const pc = kind < 0.6 ? 2 + Math.floor(r() * 5) : (kind < 0.85 ? 4 : 6);
  const team = kind >= 0.6;
  let mt = team ? (pc === 4 ? 6 : 9) : 2;
  if (!team && pc >= 4 && r() < 0.3) mt = ffa(2, r() < 0.5 ? 1 : 2, 0);
  if (!team && pc === 6 && r() < 0.2) mt = ffa(2, 0, 1 + Math.floor(r() * 4));
  const hi = r() < 0.7;   // most tables carry a mismatch
  const order = Array.from({ length: pc }, (_, i) => [i + 1, r()]).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
  const parts = [];
  for (let s = 0; s < pc; s++) parts.push({ steamID: 'p' + s, seat: s, mmr: (hi && s % 2 === 0) ? 2000 + Math.floor(r() * 500) : 1200 + Math.floor(r() * 500), rank: order[s], lp: Math.floor(r() * 9000) });
  const tm = team ? { scores: parts.map(() => Math.floor(r() * 500)), leaverSeats: [], winTeam: (r() < 0.5 ? 0 : 1) } : null;
  return { mt, parts, tm };
}
const linesOf = (P, m, parts) => { const plan = P.matchPlan(parts, m.mt, m.tm); return parts.map((p) => J([plan ? plan[p.steamID] : null, P.settleLine(p.lp, plan ? plan[p.steamID] : null, p.rank, parts.length, SOFT)])); };
function randomOff(P, n) {
  const off = [], r = rng(1093);
  let raised = 0;
  for (let i = 0; i < n && off.length < 3; i++) {
    const m = randMatch(r), base = linesOf(P, m, m.parts);
    // (a) deserved points at or under the points (or none): bit for bit
    const under = m.parts.map((p) => (r() < 0.3 ? p : Object.assign({}, p, { des: Math.floor(r() * (p.lp + 1)) })));
    if (J(linesOf(P, m, under)) !== J(base)) { off.push('[T1] deserved points at or under the points moved a line: ' + J(m).slice(0, 300)); continue; }
    // (b) any deserved points: nobody lowered, the others' rows as before, a raise within its two caps, only at the floor or up
    const any = m.parts.map((p) => (r() < 0.4 ? p : Object.assign({}, p, { des: Math.floor(r() * 9999) })));
    const planA = P.matchPlan(any, m.mt, m.tm), plan0 = P.matchPlan(m.parts, m.mt, m.tm);
    if ((planA === null) !== (plan0 === null)) { off.push('[T5] a fair match got a plan: ' + J(m).slice(0, 300)); continue; }
    if (!planA) continue;
    for (const p of any) {
      const a = planA[p.steamID], b = plan0[p.steamID], more = (a.catchUp | 0);
      if (a.adjDelta < b.adjDelta) off.push('[T1] a row was lowered: ' + J([p, a, b]));
      if (!more) { if (J(a) !== J(b)) off.push('[T1] a row without a raise moved: ' + J([p, a, b])); continue; }
      raised++;
      if (a.adjDelta !== b.adjDelta + more || J(a.why) !== J(b.why.concat(['catch_up']))) off.push('a raise that is not the row of before + catchUp: ' + J([a, b]));
      if (more > (p.des | 0) - p.lp) off.push('[T3] a raise past the deserved points: ' + J([p, a]));
      if (p.lp < P.CATCH_FLOOR) off.push('[T5] a raise under the floor: ' + J([p, a]));
      if (b.why.indexOf('expected') < 0 || !b.won) off.push('a raise without the strong side\'s cut win: ' + J([p, b]));
      if (b.adjDelta + more > b.normalDelta) off.push('[T3] a raise past the uncut win: ' + J([p, a, b]));
    }
  }
  if (!off.length && raised < n / 100) off.push('the random matches hardly ever raised a row (' + raised + ' of ' + n + '): the generator no longer exercises the rule');
  return off;
}
{ const t0 = Date.now(), off = randomOff(PP, 20000); T('[T1] [T3] [T5] 20 000 random matches: one-sided, bit for bit without a pool, never past the deserved points or the uncut win, never under the floor (' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)', off.length === 0, off.join(' | ')); }
const DOC = JSON.parse(fs.readFileSync(path.join(H.ROOT, 'fixtures', 'points-plan', 'cases.json'), 'utf8'));
{
  // [T5] the golden cases whose parts carry no deserved points name no raise (the fixture's own test replays every case)
  const m = DOC.cases.filter((c) => c.kind === 'match'), plain = m.filter((c) => !c.in.parts.some((p) => p.des != null));
  T('[T5] the golden match cases without deserved points (' + plain.length + ' of ' + m.length + ') carry no catch_up; those with them cover a raise, a stop, the floor, a loss and a fair match',
    plain.length >= 60 && plain.every((c) => J(c.out).indexOf('catch') < 0) && m.length - plain.length >= 12 && m.some((c) => /"catchUp":20/.test(J(c.out))) && m.some((c) => /"catchUp":7/.test(J(c.out))));
}
// ---- [T7] the endless settles do not read the soft top tier ----
const ENDLESS_FNS = ['endlessSettle', 'endlessSettleLv', 'endlessSettleLv8'];
function endlessOff(P, Dead) {
  const off = [];
  const cases = DOC.cases.filter((c) => (c.kind === 'endless' || c.kind === 'elpLevel8') && ENDLESS_FNS.indexOf(c.in.fn) >= 0);
  const seenFn = new Set(cases.map((c) => c.in.fn));
  if (cases.length < 40 || seenFn.size !== ENDLESS_FNS.length) off.push('the golden cases no longer cover the three endless settles (' + cases.length + ' cases, ' + [...seenFn].join(',') + ')');
  // the golden inputs, then each of them moved to the edge of the top tier (the points are the first argument of every settle)
  for (const c of cases) for (const cur of [null, 7880, 7950, 7999, 8000, 8010, 8050, 8120, 8121, 9000]) {
    const args = c.in.args.slice(); if (cur != null) args[0] = cur;
    const a = J(P[c.in.fn].apply(null, args)), b = J(Dead[c.in.fn].apply(null, args));
    if (a !== b) { off.push(c.in.fn + '(' + J(args).slice(0, 60) + '): ' + a.slice(0, 80) + ' != ' + b.slice(0, 80)); break; }
  }
  return off;
}
const DEAD = loadPP([['const soft = m.topSoft ? { topSoft: true } : null;', 'const soft = null;']]);
{ const off = endlessOff(PP, DEAD); T('[T7] the three endless settles equal the reading of a module whose topSoft is dead (the golden inputs, each also moved along the top tier\'s line)', off.length === 0, off.join(' | ')); }
T('[T7] ... while a versus line does read it (the dead module lands a master promotion on the line + 150)', PP.settleLine(7900, null, 1, 4, SOFT).nv === 8020 && DEAD.settleLine(7900, null, 1, 4, SOFT).nv === 8150);

// ---- [W] a simulated ladder ----
// 40 players at 3000-6400 points; the hidden order is NOT the points order (the shape of a ladder whose leader played the most; a synthetic order): the
// leader by points is sixth by hidden rating, the five rated above him sit 600-1900 behind. Each has his own random stream
// (his places and mismatches are the same with and without the rule), plays a brawl of four per step, nearly always as the
// strong side of a mismatch, and has his deserved points refreshed after each of his matches from the board as it then
// stands -- the job's order (a settle reads the number published at his last one).
function ladder(P, C, on, seed, steps) {
  const init = rng(seed);
  const pl = [];
  for (let i = 0; i < 40; i++) pl.push({ id: i, hidden: 2300 - 9 * i, lp: 0, games: 100, top: 0.55 + 0.3 * (1 - i / 40), des: 0, desAt: 0, r: rng(seed * 131 + i * 7919 + 1), raises: 0, n: 0 });
  const byPts = [5, 0, 8, 6, 9, 3, 7, 12, 2, 28, 1, 4, 16, 15];   // points place k holds the player at hidden place byPts[k] + 1
  const rest = pl.map((p) => p.id).filter((i) => byPts.indexOf(i) < 0);
  const order = byPts.concat(rest);
  order.forEach((id, k) => { pl[id].lp = k === 0 ? 6400 : Math.max(3000, 5800 - 95 * (k - 1) - Math.floor(init() * 40)); });
  pl[39].games = 5;   // one newcomer: never a number
  const leader = order[0], chaser = 0;
  const turns = (s) => { const t = pl.slice(); if (s % 2 === 0) t.push(pl[leader]); return t; };   // the leader plays the most: 3 matches to everybody's 2
  const tableNow = () => C.tableOf(pl.map((p) => ({ lp: p.lp, hidden: p.hidden })));
  const placeOf = (p) => 1 + pl.filter((q) => q.lp > p.lp).length, hPlaceOf = (p) => 1 + pl.filter((q) => q.hidden > p.hidden).length;
  const atPlace = (p) => pl.map((q) => q.lp).sort((a, b) => b - a)[hPlaceOf(p) - 1];   // the points at his hidden place, counted here (not through the table module)
  const publish = (p) => { const t = tableNow(); p.des = C.desOf(t, p.hidden, p.games); p.desAt = atPlace(p); p.placeAt = placeOf(p); p.hPlaceAt = hPlaceOf(p); };
  if (on) for (const p of pl) publish(p);
  let level = null;
  const evs = [], line0 = [];
  for (let s = 0; s < steps; s++) {
    for (const p of turns(s)) {
      const rank = p.r() < p.top ? 1 : 2 + Math.floor(p.r() * 3), mis = p.r() < 0.85;
      const parts = [Object.assign({ steamID: 'me', seat: 0, mmr: p.hidden, rank, lp: p.lp }, (on && p.des > 0) ? { des: p.des } : {})]
        .concat([1, 2, 3].map((k) => ({ steamID: 'o' + k, seat: k, mmr: mis ? 1400 : p.hidden - 50, rank: ((rank - 1 + k) % 4) + 1, lp: 2500 })));
      const plan = P.matchPlan(parts, 2), row = plan ? plan.me : null;
      const lpB = p.lp, nv = P.settleLine(p.lp, row, rank, 4, SOFT).nv;
      if (row && row.catchUp) {
        p.raises += row.catchUp;
        evs.push({ id: p.id, lpB, placeAt: p.placeAt, hPlaceAt: p.hPlaceAt, games: p.games, to: lpB + row.adjDelta, des: p.des, at: p.desAt, win: row.normalDelta });
      }
      if (p.id === leader) line0.push(nv - lpB);
      p.lp = nv; p.n++;
      if (on) publish(p);
      if (p.id === chaser && level == null && p.lp >= Math.max.apply(null, pl.map((q) => q.lp)) - 30) level = p.n;
    }
  }
  // inversions among the 14 at the top by points: pairs whose points order contradicts the hidden order
  const topN = pl.slice().sort((a, b) => b.lp - a.lp).slice(0, 14);
  let inv = 0; for (let i = 0; i < topN.length; i++) for (let j = i + 1; j < topN.length; j++) if (topN[i].hidden < topN[j].hidden) inv++;
  return { level, evs, line0, inv, raises: pl.reduce((a, p) => a + p.raises, 0), raised: pl.filter((p) => p.raises > 0).length };
}
function ladderOff(P, C) {
  const off = [], seen = [];
  for (const seed of [1093, 7850, 20261127]) {
    const on = ladder(P, C, true, seed, 240), no = ladder(P, C, false, seed, 240);
    seen.push('#' + seed + ' level at ' + on.level + ' (without: ' + (no.level == null ? 'never' : no.level) + '), ' + on.raised + ' raised by ' + on.raises + ', inversions ' + on.inv + ' (without ' + no.inv + ')');
    if (!(on.level != null && on.level <= 60)) off.push('[T2] seed ' + seed + ': the first by hidden rating is level with the leader at match ' + on.level + ' (want <= 60)');
    if (no.level != null && no.level <= 180) off.push('[T2] seed ' + seed + ': without the rule he is level at match ' + no.level + ' already (the scenario no longer shows the gap: want never, or past 180)');
    if (no.raises !== 0 || no.evs.length) off.push('seed ' + seed + ': a raise without deserved points');
    if (!(on.evs.length >= 30)) off.push('seed ' + seed + ': only ' + on.evs.length + ' raises (the simulation does not exercise the rule)');
    for (const e of on.evs) {
      if (!(e.placeAt > e.hPlaceAt)) { off.push('[T1] seed ' + seed + ': a raise for a player whose points place ' + e.placeAt + ' was not behind his hidden place ' + e.hPlaceAt + ' when his number was published'); break; }
      if (e.lpB < P.CATCH_FLOOR || e.games < C.CATCH_MIN_GAMES) { off.push('[T5] seed ' + seed + ': a raise under the floor / the games: ' + J(e)); break; }
      if (e.to > e.at + e.win || e.des !== e.at) { off.push('[T3] [T4] seed ' + seed + ': a raise lifted a player to ' + e.to + ' (his number ' + e.des + '), past the points at his hidden place (' + e.at + ') + the match\'s own win ' + e.win); break; }
    }
    if (J(on.line0) !== J(no.line0)) off.push('[T1] seed ' + seed + ': the leader (sixth by hidden rating) settled other lines with the rule');
    if (!(on.inv < no.inv)) off.push('seed ' + seed + ': the top is not closer to the hidden order (' + on.inv + ' inversions, without ' + no.inv + ')');
  }
  return { off, seen };
}
{
  const t0 = Date.now(), w = ladderOff(PP, CU);
  T('[W] a simulated ladder: [T2] level within 60 matches (without: never, or past 180) / [T1] raises only behind the hidden place, the leader\'s lines untouched / [T3] [T4] no raise past the points at the hidden place + one win / the top closer to the hidden order (' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)', w.off.length === 0, w.off.join(' | '));
  console.log('        ' + w.seen.join(' | '));
}

// ---- the world of [4]-[9]: ranked 1V1 over the real main() ----
const MIN = 60000, RATING = 6, POINTS = 7;
const A = H.SID(4901), B = H.SID(4902), E = H.SID(4903), C = H.SID(4904), D = H.SID(4905), G = H.SID(4906), K = H.SID(4907);
// A: first by hidden rating (his RANKED rating 2360; his stored one, 1960, would be third), fourth by points; E leads the board
const SKILL0 = () => ({ [v.pid(A)]: { mu: 30, sigma: 2, rm: 40, rv: 2 }, [v.pid(B)]: { mu: 25, sigma: 4 }, [v.pid(E)]: { mu: 36, sigma: 2 }, [v.pid(C)]: { mu: 33, sigma: 2 } });   // D: a points row with no skill entry
const XP0 = () => ({ [v.pid(A)]: { lastWinDay: 0, games: 40, cm: { '1:0': [25, 9000, 20, 5], '0:0': [15, 4000, 9, 6] } }, [v.pid(B)]: { lastWinDay: 0, games: 30, cm: { '1:0': [3, 900, 1, 2], '0:0': [27, 9000, 12, 15] } } });
const LP0 = () => ({ [A]: 4500, [B]: 2400, [E]: 6400, [C]: 5000, [D]: 4800 });
function play(hash, files, lp, env, script, ros, third) {
  const R2 = ros || [A, B];
  // the seats finish in seat order (seat 0 first); scores to match
  const sc = R2.map((s, seat) => 6100 - 900 * seat);
  const S = R2.map((s, seat) => ({ sid: s, d: H.rec(0xB2, 2, hash, seat, 0, false, R2, R2.map(() => 0)) }));
  const R = R2.map((s, seat) => ({ sid: s, d: H.rec(0xB1, 2, hash, seat, seat + 1, seat === 0, R2, sc) }));
  const boards = (recs) => H.shardBoards(recs, [{ id: 5, name: 'progress', entries: [] }, { id: RATING, name: 'rating', entries: [] },
    { id: POINTS, name: 'points', entries: Object.keys(lp).map((s) => ({ steamID: s, score: lp[s] })) }, { id: 8, name: 'cp_bank', entries: [] }]);
  const rs = [];
  let state = null;
  for (const [ms, recs, e2] of [[0, S, null], [6 * MIN, S.concat(R), env && env.__settleEnv]].concat(third ? [[6 * MIN, S.concat(R), null]] : [])) {
    const e = Object.assign({}, env || {}, e2 || {}); delete e.__settleEnv;
    const r = H.runCron(boards(recs), state ? H.advance(state, ms) : files, e, script || null, 'catch-up');
    rs.push(r); state = r.state;
    if (r.code !== 0) break;
  }
  const last = rs[rs.length - 1];
  return { rs, last, key: H.keyOf(S[0].d), out: rs.map((r) => r.out).join('') };
}
const ratingWrites = (m, sid) => [].concat(...m.rs.map((r) => H.postsOf(r, RATING, sid)));
const pointsPosts = (m, sid) => [].concat(...m.rs.map((r) => H.postsOf(r, POINTS, sid)));
const pointsWrites = (m, sid) => pointsPosts(m, sid).map((w) => w.score);
const skillOf = (m, sid) => ((m.last.state.SKILL_FILE || {})[v.pid(sid)]) || null;
const settled = (m) => m.rs.every((r) => r.code === 0) && new Set(m.last.state.PROCESSED_FILE || []).has(m.key);
const planOf = (s) => tsm.displayRating(s.rm, s.rv);
const files0 = () => ({ SKILL_FILE: SKILL0(), XP_FILE: XP0() });

// ---- [4] the first match: the number is published, nothing is raised yet ----
const m1 = play(0xE101, files0(), LP0());
const m1off = play(0xE101, files0(), LP0(), { CATCH_UP: 'off' });
function firstOff(m) {
  const off = [];
  if (!settled(m)) return ['not settled: ' + m.last.out.slice(-400)];
  const wa = ratingWrites(m, A), sa = skillOf(m, A), wb = ratingWrites(m, B), sb = skillOf(m, B);
  if (!(wa.length === 1 && J(wa[0].details) === J([0xCB, planOf(sa), PP.RULES_VER, 6400]))) off.push('A\'s rating row: ' + J(wa) + ' (plan ' + (sa && planOf(sa)) + ')');
  if (!(sa && sa.cu === 6400)) off.push('A\'s skill entry: ' + J(sa));
  if (!(wb.length === 1 && J(wb[0].details.slice(2)) === J([PP.RULES_VER, 0]))) off.push('B\'s rating row: ' + J(wb));   // (O1107: SPRINT_X 0 here, so no sprint pair follows)
  if (!(sb && !('cu' in sb))) off.push('B\'s skill entry: ' + J(sb));
  return off;
}
{ const off = firstOff(m1); T('[4] A (first by hidden rating, fourth by points, 26 ranked games): rating row [0xCB, plan, RULES_VER, 6400 = the leader\'s points] + skill cu; B (4 ranked games): 0, no cu', off.length === 0, off.join(' | ')); }
T('[4] no number was published before the match: the plan\'s cut win (A +10, B the protected loss -7), the points of a run with CATCH_UP=off', J(pointsWrites(m1, A)) === J([4510]) && J(pointsWrites(m1, B)) === J([2393])
  && settled(m1off) && J(pointsWrites(m1off, A)) === J([4510]) && J(pointsWrites(m1off, B)) === J([2393]), J([pointsWrites(m1, A), pointsWrites(m1, B)]));
T('[4] the run\'s summary names the table (5 points rows, 4 at 4000 and up, 1 of them under his deserved points)', /catch-up: table of 5 points rows; 4 at 4000 and up, 1 of them under their deserved points \(1890 in all\); 2 rating row\(s\) this run, 1 published above the points of their player; the rule added 0 to 0 line\(s\) this run \(O1093\)/.test(m1.out), (m1.out.match(/catch-up[^\n]*/g) || []).join(' / '));
T('[4] a state without deserved points carries no `cu` at all (byte for byte the state of before)', !/"cu"/.test(m1off.last.raw.SKILL_FILE) && (m1.last.raw.SKILL_FILE.match(/"cu"/g) || []).length === 1);

// ---- [5] the next match is paid in full ----
const lp1 = Object.assign(LP0(), { [A]: 4510, [B]: 2393 });
const second = (env, script, st) => play(0xE102, st || m1.last.state, lp1, env, script);
const m2 = second(), m2off = play(0xE102, m1off.last.state, lp1, { CATCH_UP: 'off' });
function secondOff(m) {
  const off = [];
  if (!settled(m)) return ['not settled: ' + m.last.out.slice(-400)];
  if (J(pointsWrites(m, A)) !== J([4540])) off.push('A\'s points: ' + J(pointsWrites(m, A)) + ' (want 4540: the full win +30)');
  if (J(pointsWrites(m, B)) !== J([2386])) off.push('B\'s points: ' + J(pointsWrites(m, B)));
  if (!/pts 4510\+30->4540 \[CATCH-UP \+20 toward 6400\]/.test(m.out)) off.push('the settle\'s line does not name the raise: ' + (m.out.match(/settle [^\n]*pts 4510[^\n]*/g) || []).join(' / '));
  if (!/the rule added 20 to 1 line\(s\) this run \(O1093\)/.test(m.out)) off.push('the summary does not count it');
  return off;
}
{ const off = secondOff(m2); T('[5] the next match: A, under the number his row carried, takes the full win (+30, not +10); the line and the summary name it; B as ever', off.length === 0, off.join(' | ')); }
T('[5] a run with CATCH_UP=off pays the cut win (4520) and B the same -7: the lever moves nothing but the raise', settled(m2off) && J(pointsWrites(m2off, A)) === J([4520]) && J(pointsWrites(m2off, B)) === J(pointsWrites(m2, B)), J([pointsWrites(m2off, A), pointsWrites(m2off, B)]));
T('[5] A\'s receipt carries the raised delta (+30) and no SERIES; his row is published again with the number of this run\'s board', (() => {
  const w = pointsPosts(m2, A)[0], e = w && PP.lpDetailsOf(w.details).ring[0];
  return !!e && e.delta === 30 && !(e.flags & PP.RECEIPT_F.SERIES) && PP.receiptVer(e.flags) === PP.RULES_VER && ratingWrites(m2, A).length === 1 && ratingWrites(m2, A)[0].details[3] === 6400 && skillOf(m2, A).cu === 6400;
})(), J(pointsPosts(m2, A)));
{
  // the stop: 7 under the number -> +17
  const st = JSON.parse(J(m1.last.state)); st.SKILL_FILE[v.pid(A)].cu = 4517;
  const m = second(null, null, st);
  T('[5] 7 under the number: he stops at it (+17: 4510 -> 4527)', settled(m) && J(pointsWrites(m, A)) === J([4527]) && /\[CATCH-UP \+7 toward 4517\]/.test(m.out), J(pointsWrites(m, A)));
}

// ---- [5b] a brawl of four: the leader wins, the player under his number is second ----
{
  const P4 = H.SID(4908);
  const lp4 = Object.assign({}, lp1, { [P4]: 2500 });
  const four = (env) => play(0xE104, m1.last.state, lp4, env, null, [E, A, B, P4]);
  const on = four(), off = four({ CATCH_UP: 'off' });
  const all = (m) => [E, A, B, P4].map((x) => pointsWrites(m, x));
  T('[5b] the leader (6400, no deserved points over his own) wins: 6404 with the rule and without; the two gold players the same either way',
    settled(on) && settled(off) && J(pointsWrites(on, E)) === J([6404]) && J(pointsWrites(off, E)) === J([6404]) && J(pointsWrites(on, B)) === J(pointsWrites(off, B)) && J(pointsWrites(on, P4)) === J(pointsWrites(off, P4)), J([all(on), all(off)]));
  T('[5b] the player under his number, second of four: his smaller win in full (+11, not +5)', J(pointsWrites(on, A)) === J([4521]) && J(pointsWrites(off, A)) === J([4515]) && /pts 4510\+11->4521 \[CATCH-UP \+6 toward 6400\]/.test(on.out) && !/CATCH-UP/.test(off.out), J([pointsWrites(on, A), pointsWrites(off, A)]));
  T('[5b] the leader has 1 ranked game in this world (under the games gate): his rating row carries 0', (() => { const w = ratingWrites(on, E); return w.length === 1 && w[0].details[3] === 0 && !('cu' in skillOf(on, E)); })(), J(ratingWrites(on, E)));
}

// ---- [6] a rating write that failed goes out again with the same int ----
{
  const m = play(0xE101, files0(), LP0(), { __settleEnv: { STUB_FAIL_POST: J({ rating: 500 }) } }, null, null, true);
  const failed = H.postsOf(m.rs[1], RATING, A), again = H.postsOf(m.rs[2], RATING, A);
  T('[6] the write that failed and the one of the next run carry the same details (rebuilt from the skill state)', settled(m) && failed.length === 1 && again.length === 1
    && failed[0].details[3] === 6400 && J(again[0].details) === J(failed[0].details), J([failed, again]) + m.last.out.slice(-300));
}
// ---- [7] CATCH_UP=off ----
T('[7] CATCH_UP=off: the 4th int stays 0, no cu', settled(m1off) && ratingWrites(m1off, A).length === 1 && ratingWrites(m1off, A)[0].details[3] === 0 && !('cu' in skillOf(m1off, A)), J(ratingWrites(m1off, A)));
{
  // the state of [4] (A holds 6400) plus E holding one without playing: switched off, the settle pays the cut win, A's row goes
  //   back to 0, and E's row -- he has no match this run -- is swept: written again with 0
  const st = JSON.parse(J(m1.last.state)); st.SKILL_FILE[v.pid(E)].cu = 6000;
  const m = second({ CATCH_UP: 'off' }, null, st);
  const we = ratingWrites(m, E);
  T('[7] ... switched off over a state that holds numbers: the cut win (4520), A\'s row back to 0, the row of a player with no match swept to 0, no cu left', settled(m) && J(pointsWrites(m, A)) === J([4520])
    && ratingWrites(m, A).length === 1 && ratingWrites(m, A)[0].details[3] === 0 && we.length === 1 && we[0].details[3] === 0 && we[0].details[0] === 0xCB
    && !/"cu"/.test(m.last.raw.SKILL_FILE) && /catch-up: CATCH_UP=off -- 1 rating row\(s\) that carried deserved points written again with 0/.test(m.out), J([pointsWrites(m, A), ratingWrites(m, A), we]) + (m.out.match(/catch-up[^\n]*/g) || []).join(' / '));
}

// ---- mutated copies of validate.js / catch-up.js ----
const ROOT = H.ROOT.replace(/\\/g, '/');
function mutant(pairs, file) {
  let m = fs.readFileSync(path.join(H.ROOT, file || 'validate.js'), 'utf8');
  for (const [good, badS] of pairs) { if (m.indexOf(good) < 0) throw new Error('mutation anchor missing: ' + good.slice(0, 80)); m = m.split(good).join(badS); }
  m = m.replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/__dirname/g, JSON.stringify(ROOT));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catch-up-mut-'));
  const p = path.join(dir, file || 'validate.js'); fs.writeFileSync(p, m);
  return { path: p, mod: () => { delete require.cache[p]; return require(p); }, done: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} } };
}
// ---- [8] fail-open ----
{
  const mu = mutant([['const table = catchTab.tableOf(', 'const table = (() => { throw new Error(\'boom\'); })() || catchTab.tableOf(']]);
  try {
    const m = second(null, mu.path);
    T('[8] the table throwing: the run exits 0, the match settles on the number the run found (the full win), a warning, the number as it was', settled(m) && J(pointsWrites(m, A)) === J([4540]) && /catch-up: the table could not be built \(boom\)/.test(m.out)
      && ratingWrites(m, A).length === 1 && ratingWrites(m, A)[0].details[3] === 6400 && skillOf(m, A).cu === 6400, m.last.out.slice(-500));
  } finally { mu.done(); }
}
// ---- [9] the soft top tier end to end ----
const LPG = () => ({ [G]: 7900, [K]: 8010, [E]: 8300 });
function topOff(m) {
  const off = [];
  if (!settled(m)) return ['not settled: ' + m.last.out.slice(-400)];
  if (J(pointsWrites(m, G)) !== J([8020])) off.push('the master\'s promotion: ' + J(pointsWrites(m, G)) + ' (want 8020)');
  if (J(pointsWrites(m, K)) !== J([7850])) off.push('the grandmaster\'s drop: ' + J(pointsWrites(m, K)) + ' (want 7850)');
  const e = pointsPosts(m, K)[0] && PP.lpDetailsOf(pointsPosts(m, K)[0].details).ring[0];
  if (!(e && e.delta === -160 && (e.flags & PP.RECEIPT_F.SERIES))) off.push('the drop\'s receipt: ' + J(e));
  if (!/\[SERIES PROMOTED from 23\]/.test(m.out) || !/\[SERIES RELEGATED from -20\]/.test(m.out)) off.push('the settle\'s lines: ' + (m.out.match(/settle [^\n]*pts [^\n]*/g) || []).join(' / '));
  return off;
}
const playTop = (script) => play(0xE109, {}, LPG(), null, script, [G, K]);
{ const off = topOff(playTop()); T('[9] a fair ranked 1V1 at the top: the master at 7900 wins -> 8020 (the line + 20); the grandmaster at 8010 loses 20 -> under the line by his own points -> 7850, the receipt carries SERIES', off.length === 0, off.join(' | ')); }

// ---- [T9] wiring ----
const VSRC = H.SRC, VCODE = VSRC.replace(/\/\/.*$/gm, '');
// every settleLine( call of a source, its whole argument list
function lineCalls(src) {
  const out = [], re = /\bsettleLine\(/g;
  let m;
  while ((m = re.exec(src))) {
    let depth = 0, i = m.index + m[0].length;
    for (; i < src.length; i++) { const ch = src[i]; if (ch === '(') depth++; else if (ch === ')') { if (depth === 0) break; depth--; } }
    out.push(src.slice(m.index, i + 1));
  }
  return out;
}
function wiringOff(code) {
  const off = [], calls = lineCalls(code);
  if (calls.length !== 4) off.push('settleLine( is called ' + calls.length + ' times in validate.js (the settle, lateShadow, the lone-1V1 payment, the O1152 rush shadow: 4) -- a new call site must be a versus line too, then raise this count');
  for (const c of calls) if (!/, versusLine\(/.test(c) && !/, lineMode\(r\.id\)\)$/.test(c) && !/, Object\.assign\(lineMode\(r\.id\), \{ rush: RUSH_SHADOW_X \}\)\)$/.test(c)) off.push('a settleLine( call that is not a versus line: ' + c.slice(0, 120));
  if (!/const lineMode = \(id\) => versusLine\(\{ seeded: seededNow\.has\(id\), placing: placingNow\.has\(id\), sprint: spOf\(skill\[pid\(id\)\]\) \}\);/.test(code)) off.push('lineMode is not a versus line (with the sprint target the run found, O1107)');
  if (!/function versusLine\(mode\) \{ const m = Object\.assign\(\{\}, mode \|\| \{\}, \{ topSoft: true \}\); if \(RUSH_RUN > 1\) m\.rush = RUSH_RUN; return m; \}/.test(code)) off.push('versusLine does not set topSoft (O1152: and the run\'s rush)');
  // the plan rows of a settle carry the deserved points: the settle's own rows, a convicted leaver's would-be row, the lone-1V1 winner's
  if (!/const des = \(rankedNow && seatLp\(t\.id\)\) \? cuOf\(skill\[pid\(t\.id\)\]\) : 0;\s*if \(des > 0\) row\.des = des;/.test(code)) off.push('the settle\'s plan rows carry no deserved points');
  if (!/const desX = cuOf\(skill\[pid\(x\.steamID\)\]\); if \(desX > 0\) xr\.des = desX;/.test(code)) off.push('a leaver\'s would-be row carries no deserved points');
  if (!/reducedStakesPlan\(\[\{ steamID: sid, seat: 0, mmr, rank: 1, lp: cur, des: cuOf\(skillL\[pid\(sid\)\]\) \}/.test(code)) off.push('the lone-1V1 winner\'s row carries no deserved points');
  // (O1094 raised matchPlan( from 2 to 4: the settle also plans a match that turned into a brawl and one under the
  //   absent-teammate shield -- both from planIn, the rows that carry the deserved points; pinned on the line after)
  //   (O1152 raised them to 7 + 3: the rush shadow plans the same three settle plans and the Q264 rows at x 2, from planIn too)
  if ((code.match(/\bmatchPlan\(/g) || []).length !== 7 || (code.match(/\breducedStakesPlan\(/g) || []).length !== 3) off.push('matchPlan( / reducedStakesPlan( call sites changed (7 + 3 known: the settle\'s three -- any match, a turned one, the absent-teammate shield -- the same three of the O1152 rush shadow, and lateShadow\'s planX; the Q264 rows and the shadow\'s, the lone-1V1 payment) -- a new one must carry the deserved points, then raise these counts');
  if ((code.match(/\? matchPlan\(planIn, matchType, \{ scores, leaverSeats: /g) || []).length !== 4) off.push('the turned match\'s plan or the absent-teammate plan (the settle\'s and the rush shadow\'s) is no longer built from planIn (O1094)');
  if (!(/const rsPlan = matchPlan\(planIn, /.test(code) && /const ownRows = stoodOwn\.size \? planIn\.filter\(/.test(code) && /lateShadow\(planIn\.concat\(gx\)\.map\(withRank\), withRank\(xr\)/.test(code))) off.push('a plan is no longer built from planIn / xr');
  if (!(code.indexOf('const table = catchTab.tableOf(') > code.indexOf('const ratingSids = Object.keys(changed);')
    && code.indexOf('const table = catchTab.tableOf(') < code.indexOf("for (const sid of ratingSids) rowLayAhead('rw', sid, ratingWriteOf(sid).disp);")
    && code.indexOf("for (const sid of ratingSids) rowLayAhead('rw', sid, ratingWriteOf(sid).disp);") < code.indexOf('saveSettled(true);'))) off.push('the table is not built between the settles and the rating rows');
  if (!/const hiddenOf = \(sk\) => \{ const rr = rankedRatingOf\(sk\) \|\| /.test(code)) off.push('the table does not read the plan rating');
  if ((code.match(/det: ratingDetails\(plan, cuOf\(/g) || []).length !== 2 || (code.match(/ratingDetails\(/g) || []).length !== 2) off.push('a rating row builder does not carry the deserved points');
  if (!/if \(Number\.isFinite\(cu0\) && cu0 > 0\) ent\.cu = cu0 \| 0;/.test(code)) off.push('the settle drops cu when it rebuilds the skill entry');
  return off;
}
{ const off = wiringOff(VCODE); T('[T9] wiring: every settleLine( call is a versus line, every plan row of a settle carries the deserved points, the table sits between the settles and the rating rows', off.length === 0, off.join(' | ')); }
T('[T9] the rule is the module\'s: RULES_VER 4 (O1107 + O1094, 0.7.3), the 4th int of the rating row, the constants the client mirrors', PP.RULES_VER === 4 && J(PP.ratingDetails(1234, 6400)) === J([0xCB, 1234, 4, 6400]) && PP.TOP_LAND === 20 && PP.CATCH_FLOOR === 4000);
T('[T9] the labels are never read by the rule (points-plan.js names why only to push and to copy)', !/why\w*\.(indexOf|includes|some|find)\(/.test(PSRC.replace(/\/\/.*$/gm, '')));

// ---- [M] mutations ----
{
  // catch-up.js, pure
  const pureM = [
    ['the games gate removed', [['(rankedGames | 0) < CATCH_MIN_GAMES', 'false']], (Cm) => pureOff(Cm).length > 0],
    ['ties take the worse place', [['if (a[mid] > h) lo = mid + 1;', 'if (a[mid] >= h) lo = mid + 1;']], (Cm) => pureOff(Cm).length > 0],
    ['the deserved points read off the place below', [['(lpDesc[k - 1] | 0)', '(lpDesc[k] | 0)']], (Cm) => pureOff(Cm).length > 0],
    ['[T4] the deserved points = the top of the board, not the points at the same place', [['(lpDesc[k - 1] | 0)', '(lpDesc[0] | 0)']], (Cm) => pureOff(Cm).length > 0 && ladderOff(PP, Cm).off.some((x) => /T4/.test(x))],
  ];
  for (const [name, pairs, isRed] of pureM) {
    const mu = mutant(pairs, 'catch-up.js');
    let red = false;
    try { red = !!isRed(mu.mod()); } catch (e) { red = true; } finally { mu.done(); }
    T('[M] "' + name + '" turns its check red', red);
  }
  // points-plan.js, pure
  const CUT = 'if (lp < CATCH_FLOOR || des <= lp || full <= adj) return 0;';
  const ruleM = [
    ['[T1] two-sided: a player over his deserved points is lowered', [[CUT, 'if (lp < CATCH_FLOOR || full <= adj) return 0;']], (P) => randomOff(P, 4000).some((x) => /T1/.test(x))],
    ['[T2] the rule gone', [[CUT, 'return 0;']], (P) => ruleOff(P).length > 0 && ladderOff(P, CU).off.some((x) => /T2/.test(x))],
    ['[T3] not stopped at the deserved points', [['return Math.min(full - adj, des - lp);', 'return full - adj;']], (P) => ruleOff(P).length > 0 && randomOff(P, 4000).some((x) => /T3/.test(x))],   // (the ladder allows one match's own win past the place: [T3] there is the [T4] mutation's)
    ['[T5] no floor', [[CUT, 'if (des <= lp || full <= adj) return 0;']], (P) => ruleOff(P).length > 0 && randomOff(P, 4000).some((x) => /T5/.test(x))],
    ['a trio / a couch pair loses its own win tax under the rule', [['waived = Math.min(waived, RS_TRIO_WIN);', ''], ['waived = Math.min(waived, COUCH_PAIR_WIN);', '']], (P) => ruleOff(P).length > 0],
    ['a team win raised past its halved full win', [['let fullDelta = expected ? Math.round(base / 2 + ownSeg.drip) : adjDelta;', 'let fullDelta = expected ? Math.round(base + ownSeg.drip) : adjDelta;']], (P) => ruleOff(P).length > 0 && randomOff(P, 4000).length > 0],
    ['[T7] the endless settles read the soft top tier', [['const soft = m.topSoft ? { topSoft: true } : null;', 'const soft = { topSoft: true };']], (P) => endlessOff(P, DEAD).length > 0],
  ];
  for (const [name, pairs, isRed] of ruleM) {
    let red = false;
    try { red = !!isRed(loadPP(pairs)); } catch (e) { red = true; console.log('    (' + (e && e.message) + ')'); }
    T('[M] "' + name + '" turns its check red', red);
  }
  // validate.js: the wiring scan on mutated source, then the real main() of a mutated copy
  const scanM = [
    ['[T9] the lone-1V1 payment is not a versus line', [['1, 2, versusLine(Object.assign(placementMode(', '1, 2, (Object.assign(placementMode(']]],
    ['[T9] lateShadow is not a versus line', [['n, versusLine({ seeded: !!(seeded && seeded.has(r.steamID))', 'n, ({ seeded: !!(seeded && seeded.has(r.steamID))']]],
    ['[T9] a leaver\'s would-be row without the deserved points', [['if (desX > 0) xr.des = desX;', '']]],
  ];
  for (const [name, pairs] of scanM) {
    let src = VSRC;
    for (const [a, b] of pairs) { if (src.indexOf(a) < 0) { src = null; break; } src = src.split(a).join(b); }
    T('[M] "' + name + '" turns the wiring scan red', !!src && wiringOff(src.replace(/\/\/.*$/gm, '')).length > 0);
  }
  const e2e = [
    ['the rating row no longer carries the number', [['det: ratingDetails(plan, cuOf(skill[pid(sid)]), spOf(', 'det: ratingDetails(plan, 0, spOf(']], (p) => firstOff(play(0xE101, files0(), LP0(), null, p)).length > 0],
    ['the table reads the stored rating (the rating board\'s score) instead of the plan rating', [['const rr = rankedRatingOf(sk) || ((sk && Number.isFinite(sk.mu)', 'const rr = ((sk && Number.isFinite(sk.mu)']], (p) => firstOff(play(0xE101, files0(), LP0(), null, p)).length > 0],
    ['[T9] the settle feeds the plan no deserved points', [['if (des > 0) row.des = des;', '']], (p) => secondOff(second(null, p)).length > 0],
    ['[T9] the settle\'s line is not a versus line', [['const lineMode = (id) => versusLine({ seeded: seededNow.has(id), placing: placingNow.has(id), sprint: spOf(skill[pid(id)]) });', 'const lineMode = (id) => ({ seeded: seededNow.has(id), placing: placingNow.has(id), sprint: spOf(skill[pid(id)]) });']], (p) => topOff(playTop(p)).length > 0],
  ];
  for (const [name, pairs, isRed] of e2e) {
    const mu = mutant(pairs);
    let red = false;
    try { red = !!isRed(mu.path); } catch (e) { red = true; console.log('    (' + (e && e.message) + ')'); } finally { mu.done(); }
    T('[M] "' + name + '" turns its check red', red);
  }
}

console.log(failN ? ('catch-up: ' + failN + ' FAIL') : 'catch-up: all ok');
process.exit(failN ? 1 : 0);
