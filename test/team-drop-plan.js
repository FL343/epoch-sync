'use strict';
// O1094 (companion KNIFE_O1094 section 3.4; the user's calls of 2026-11-26 / 11-27): the points of a matchmade 2V2 / 3V3 that
//   turned into a brawl when a random teammate dropped -- points-plan.js convertedPlan / settleLine (a row marked conv) /
//   convOppTeam / convWon. Rules only (no job run: test/team-drop.js runs the reconcile).
//   [1] constants and the two small readings (which team is "the other team"; who is recorded as a winner)
//   [2] the table of the plan document: an even match, three players left, by tier -- first / second / third and the
//       other team's team win
//   [3] the rows: what they carry, who carries a floor, when nobody does
//   [4] the line: no relegation series, the promotion series as ever, the floor on the points a player ends with; under
//       O1093's soft top tier (topSoft, every versus line of the job): no landing under the grandmaster line either, a
//       promotion into grandmaster lands 20 over the line on the floor line too
//   [5] which matches plan at all (quick: none; a mixed table: yes; a code that cannot turn ignores the bag)
//   [6] the old paths: a bag without conv plans exactly as before
//   [7] player outcomes over five seeds x 40,000 random turned matches (real rules): every delta inside the bounds but a
//       promotion landing, nobody forced down a tier, the other team never under its team win on the points it ends with
//       (seeded / placement matches, versus lines with the soft top tier and players with deserved points included),
//       recorded as winners
//   [8] mutants: each rule taken out turns a check above red
//   node test/team-drop-plan.js
const fs = require('fs'), path = require('path');
const FILE = path.join(__dirname, '..', 'points-plan.js');
const SRC = fs.readFileSync(FILE, 'utf8');
const PP = require(FILE);

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const J = JSON.stringify;

const P = (id, seat, rank, lp, mmr) => ({ steamID: id, seat, rank, lp, mmr: mmr == null ? 1500 : mmr });
// 2V2, seat 1 dropped for good: seats 0 (his teammate), 2, 3 (the other team) left, placed as given
const three = (lp, r0, r2, r3) => [P('a', 0, r0, lp), P('c', 2, r2, lp), P('d', 3, r3, lp)];
const bag = (mask, o) => Object.assign({ scores: [0, 0, 0, 0], leaverSeats: [], conv: { mask } }, o || {});
const lineOf = (mod, parts, plan, id, mode) => { const p = parts.find((x) => x.steamID === id); return mod.settleLine(p.lp, plan[id], p.rank, parts.length, mode || {}); };

// every check of [1]..[6] as one function of the module, so a mutant can be run through the same checks ([8])
function unitChecks(M) {
  const out = [];
  const C = (label, cond, detail) => out.push([label, !!cond, detail]);
  // ---- [1] ----
  C('[1] the bounds: +30 / -10', M.CONV_MAX === 30 && M.CONV_MIN === -10);
  C('[1] the codes that can turn: quick / ranked 2V2 and 3V3 only', J([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].filter(M.turnsMt)) === J([5, 6, 8, 9]));
  C('[1] the other team, 2V2: seat 1 gone -> team 1; seat 2 gone -> team 0; seats 1 + 2 (both teams) -> none; no seat -> none',
    J([M.convOppTeam(6, 2), M.convOppTeam(6, 4), M.convOppTeam(6, 6), M.convOppTeam(6, 0)]) === J([1, 0, -1, -1]));
  C('[1] the other team, 3V3: seat 4 gone -> team 0; seats 0 + 1 -> team 1; seats 2 + 3 -> none; a bit past the seats is not a seat',
    J([M.convOppTeam(9, 16), M.convOppTeam(9, 3), M.convOppTeam(9, 12), M.convOppTeam(6, 0x30)]) === J([0, 1, -1, -1]));
  C('[1] recorded as a winner: the other team whatever the place; anybody else by first place only',
    M.convWon(6, 2, 2, 3) === true && M.convWon(6, 2, 3, 2) === true && M.convWon(6, 2, 0, 1) === true && M.convWon(6, 2, 0, 2) === false && M.convWon(6, 2, 1, 4) === false);
  C('[1] recorded as a winner, seats of both teams gone: first place only', M.convWon(6, 6, 3, 1) === true && M.convWon(6, 6, 3, 2) === false && M.convWon(6, 6, 0, 2) === false);
  // ---- [2] the plan document's table (section 2.2): three players of an even match, by tier ----
  const TABLE = [[1000, 30, 4, -10, 24], [2500, 30, 3, -10, 21], [3500, 30, 2, -10, 18], [4500, 30, 2, -10, 16], [6500, 23, 1, -10, 12]];
  for (const [lp, d1, d2, d3, tw] of TABLE) {
    const parts = three(lp, 1, 2, 3), plan = M.matchPlan(parts, 6, bag(2));
    const got = plan && ['a', 'c', 'd'].map((id) => plan[id].adjDelta);
    C('[2] ' + lp + ' points: by place ' + [d1, d2, d3].join(' / '), J(got) === J([d1, d2, d3]), J(got));
    C('[2] ' + lp + ' points: the other team\'s team win is ' + tw, plan && plan.c.floor && plan.c.floor.adjDelta === tw && plan.d.floor.adjDelta === tw, plan && J(plan.c.floor));
    // the teammate who stayed, placed last, against what today's rules gave him (a shielded team loss): never under -10
    const dLast = lineOf(M, parts, plan, 'd').nv - lp, cMid = lineOf(M, parts, plan, 'c').nv - lp, aTop = lineOf(M, parts, plan, 'a').nv - lp;
    C('[2] ' + lp + ' points: the lines -- the one who stayed and placed first ' + d1 + ', the other team\'s two players ' + Math.max(d2, tw) + ' / ' + Math.max(d3, tw) + ' (never under the team win)',
      aTop === d1 && cMid === Math.max(d2, tw) && dLast === Math.max(d3, tw), [aTop, cMid, dLast].join(','));
  }
  // ---- [3] rows ----
  {
    const parts = three(2500, 3, 1, 2), plan = M.matchPlan(parts, 6, bag(2));
    C('[3] every row is marked conv and says why (team_drop first; conv_cap where the bounds moved it)',
      plan && ['a', 'c', 'd'].every((id) => plan[id].conv === true && plan[id].why[0] === 'team_drop') && plan.a.why.indexOf('conv_cap') > 0 && plan.c.why.indexOf('conv_cap') > 0 && plan.d.why.indexOf('conv_cap') < 0, plan && J([plan.a.why, plan.c.why, plan.d.why]));
    C('[3] the floor rows: only the other team\'s players, a win of their team, labelled team_floor',
      plan && !plan.a.floor && plan.c.floor && plan.d.floor && plan.d.floor.won === true && plan.d.floor.conv === true && plan.d.floor.why.indexOf('team_floor') === 1, plan && J(plan.d.floor));
    C('[3] normalDelta = the brawl\'s own number before the bounds (the reveal\'s "normal")', plan && plan.a.normalDelta === -17 && plan.c.normalDelta === 38 && plan.d.normalDelta === 3, plan && J([plan.a.normalDelta, plan.c.normalDelta, plan.d.normalDelta]));
    const off = M.matchPlan(parts, 6, bag(2, { conv: { mask: 2, floor: false } }));
    C('[3] floor: false (the job\'s call) -- nobody carries a floor, the places and the bounds as they were',
      off && !off.c.floor && !off.d.floor && J(['a', 'c', 'd'].map((id) => off[id].adjDelta)) === J(['a', 'c', 'd'].map((id) => plan[id].adjDelta)));
    const both = M.matchPlan(parts, 6, bag(6));
    C('[3] seats of both teams gone: no floor for anybody', both && !both.a.floor && !both.c.floor && !both.d.floor);
    // the mismatch compensation of a brawl applies (the brawl planner on the same seats), then the bounds
    const mm = [P('a', 0, 1, 2500, 900), P('c', 2, 2, 2500, 2100), P('d', 3, 3, 2500, 2100)];
    const pm = M.matchPlan(mm, 6, bag(2, { conv: { mask: 2, floor: false } }));
    C('[3] a mismatched table: the weak player placed first is an upset (flag 1, why upset), the strong one placed last takes the halved upset loss',
      pm && pm.a.flag === 1 && pm.a.why.indexOf('upset') > 0 && pm.d.why.indexOf('upset_loss') > 0 && pm.d.adjDelta === Math.max(-10, Math.round(-20 * 0.5 + 3)), pm && J([pm.a, pm.d]));
  }
  // ---- [4] the line ----
  {
    // a relegation band (gold line 2000 + 60): placed last
    const rel = [P('a', 0, 3, 2060), P('c', 2, 1, 2500), P('d', 3, 2, 2500)];
    const pr = M.matchPlan(rel, 6, bag(2)), lr = lineOf(M, rel, pr, 'a');
    C('[4] placed last in the relegation band: -10, no forced drop (the brawl rules would land him 150 under the line)', lr.d === -10 && lr.nv === 2050 && lr.clamped === false, J(lr));
    const plainRel = M.settleLine(2060, null, 3, 3, {});
    C('[4] (contrast) the same place in a plain brawl is relegated', plainRel.nv === 1850 && plainRel.clamped === true, J(plainRel));
    // a promotion band (gold line 2000 - 60): the one who stayed, placed first -> crosses up as ever
    const pro = [P('a', 0, 1, 1940), P('c', 2, 2, 2500), P('d', 3, 3, 2500)];
    const pp = M.matchPlan(pro, 6, bag(2)), lp1 = lineOf(M, pro, pp, 'a');
    C('[4] placed first in the promotion band: promoted to the line + 150 (a landing, past the +30 bound)', lp1.nv === 2150 && lp1.clamped === true && lp1.won === true, J(lp1));
    // the other team's player, placed LAST, in the promotion band: his team win promotes him (the floor on the points he ends with)
    const fl = [P('a', 0, 1, 2500), P('c', 2, 2, 2500), P('d', 3, 3, 2940)];
    const pf = M.matchPlan(fl, 6, bag(2)), lf = lineOf(M, fl, pf, 'd');
    const teamWin = M.settleLine(2940, M.teamLpPlan(fl, 6, [0, 0, 0, 0], [], 1).d, 3, 3, {});
    C('[4] the other team\'s player placed last in the promotion band: promoted like a team win (3150), not held at his brawl place', lf.nv === 3150 && lf.floor === true && lf.nv === teamWin.nv, J(lf) + ' vs team win ' + J(teamWin));
    C('[4] ... and the brawl row alone would have left him at 2930 (the floor is taken on the points, not on the delta)', M.settleLine(2940, Object.assign({}, pf.d, { floor: undefined }), 3, 3, {}).nv === 2930);
    // seeded: no clamp either way; placing: held under master
    const ls = lineOf(M, fl, pf, 'd', { seeded: true });
    C('[4] a seed settle skips the series on both lines (floor +' + pf.d.floor.adjDelta + ')', ls.nv === 2940 + pf.d.floor.adjDelta && ls.clamped === false, J(ls));
    const top = [P('a', 0, 1, 2500), P('c', 2, 2, 2500), P('d', 3, 3, 5990)];
    const pt = M.matchPlan(top, 6, bag(2)), lt = lineOf(M, top, pt, 'd', { placing: true });
    C('[4] a placement match stays under master on the floor line too', lt.nv === 5999 && lt.capped === true, J(lt));
    // O1093's soft top tier (every versus line of the job passes topSoft): a grandmaster who leaves the tier by his own points
    //   lands 150 under the line -- not in a turned match, where a line never lands under its own delta
    if (M.TOP_LAND != null) {
      const gm = [P('a', 0, 3, 8005), P('c', 2, 1, 2500), P('d', 3, 2, 2500)];
      const pg = M.matchPlan(gm, 6, bag(2)), lg = lineOf(M, gm, pg, 'a', { topSoft: true });
      C('[4] topSoft: a grandmaster at 8005 placed last loses his 10 and no more (7995: no landing 150 under the line)', lg.d === -10 && lg.nv === 7995 && lg.clamped === false && !lg.held, J(lg));
      const plainGm = M.settleLine(8005, { adjDelta: -10, flag: 0, won: false }, 3, 3, { topSoft: true });
      C('[4] topSoft (contrast): the same loss on a plain versus line lands at 7850', plainGm.nv === 7850 && plainGm.clamped === true, J(plainGm));
      const up = [P('a', 0, 1, 2500), P('c', 2, 2, 2500), P('d', 3, 3, 7940)];
      const pu = M.matchPlan(up, 6, bag(2)), lu = lineOf(M, up, pu, 'd', { topSoft: true });
      C('[4] topSoft: the other team\'s master placed last in the promotion band is promoted on his team win, 20 over the line (8020)', lu.nv === 8020 && lu.floor === true && lu.clamped === true, J(lu));
      // the catch-up rides the brawl row into the bounds: a diamond player under his deserved points, the strong side placed first
      const cu = [Object.assign(P('a', 0, 1, 4500, 2300), { des: 5200 }), P('c', 2, 2, 4500, 1500), P('d', 3, 3, 4500, 1500)];
      const pcu = M.matchPlan(cu, 6, bag(2, { conv: { mask: 2, floor: false } })), raw = M.reducedStakesPlan(cu, 2, 0, 0);
      C('[4] the catch-up is in the brawl delta before the bounds (raw ' + (raw && raw.a.adjDelta) + ' with catchUp ' + (raw && raw.a.catchUp) + ' -> ' + (pcu && pcu.a.adjDelta) + '): never past +30; reported on the row only where the bounds left it whole',
        raw && raw.a.catchUp > 0 && pcu.a.adjDelta === Math.min(30, raw.a.adjDelta) && (pcu.a.adjDelta === raw.a.adjDelta ? pcu.a.catchUp === raw.a.catchUp : pcu.a.catchUp === undefined), J([raw && raw.a, pcu && pcu.a]));
    }
    // the caller may pass mode.conv itself; a row says so anyway
    const bare = { adjDelta: -10, flag: 0, normalDelta: -17, won: false, why: [] };
    C('[4] mode.conv alone (a row without the mark) reads the same: no relegation', M.settleLine(2060, bare, 3, 3, { conv: true }).nv === 2050 && M.settleLine(2060, bare, 3, 3, {}).nv === 1850);
  }
  // ---- [5] which matches plan ----
  {
    const parts = three(2500, 1, 2, 3);
    C('[5] a quick 2V2 / 3V3 (no ranked seat): no points plan', M.matchPlan(parts, 5, bag(2)) === null && M.matchPlan(parts, 8, bag(2)) === null);
    const mixed = 5 | ((1 << 0 | 1 << 3) << M.RANKED_SEAT_SHIFT);
    const pm = M.matchPlan(parts, mixed, bag(2));
    C('[5] a mixed table (the quick code with ranked seats 0 and 3): rows for every seat, as its team plan gives them', pm && Object.keys(pm).length === 3 && pm.d.floor && pm.d.floor.adjDelta === 21, pm && J(pm.d));
    const brawl = [P('a', 0, 1, 2500), P('b', 1, 2, 2500), P('c', 2, 3, 2500)];
    C('[5] a code that cannot turn ignores the bag: a brawl / a team brawl plan as ever', J(M.matchPlan(brawl, 2, bag(2))) === J(M.matchPlan(brawl, 2, {}))
      && J(M.matchPlan(three(2500, 1, 2, 3), 4, bag(2, { scores: [9, 0, 1, 1] }))) === J(M.matchPlan(three(2500, 1, 2, 3), 4, { scores: [9, 0, 1, 1], leaverSeats: [] })));
    C('[5] a 3V3: the other team is three players', (() => {
      const p6 = [P('a', 0, 1, 2500), P('b', 1, 4, 2500), P('d', 3, 2, 2500), P('e', 4, 3, 2500), P('f', 5, 5, 2500)];
      const q = M.matchPlan(p6, 9, { scores: [0, 0, 0, 0, 0, 0], leaverSeats: [2], conv: { mask: 4 } });
      return q && !q.a.floor && !q.b.floor && q.d.floor && q.e.floor && q.f.floor && q.f.adjDelta === -10 && lineOf(M, p6, q, 'f').nv === 2500 + q.f.floor.adjDelta;
    })());
  }
  // ---- [6] the old paths ----
  {
    const t4 = [P('a', 0, 3, 2500), P('b', 1, 4, 2400), P('c', 2, 1, 2600), P('d', 3, 2, 800, 900)];
    const teamBag = { scores: [1, 2, 9, 8], leaverSeats: [1], winTeam: 1, absent: [], finished: [] };
    C('[6] a team match that did not turn: matchPlan is teamLpPlan, with no conv key or a null one',
      J(M.matchPlan(t4, 6, teamBag)) === J(M.teamLpPlan(t4, 6, teamBag.scores, teamBag.leaverSeats, 1, [], [])) && J(M.matchPlan(t4, 6, Object.assign({ conv: null }, teamBag))) === J(M.matchPlan(t4, 6, teamBag)));
    const rowT = M.matchPlan(t4, 6, teamBag).a;
    C('[6] its rows carry no conv mark and settle with the relegation series as ever', rowT.conv === undefined && M.settleLine(2060, { adjDelta: -7, flag: 0, won: false }, 3, 4, {}).nv === 1850);
  }
  return out;
}
console.log('=== O1094: the points of a 2V2 / 3V3 that turned into a brawl (points-plan.js) ===');
for (const [label, cond, detail] of unitChecks(PP)) T(label, cond, detail);
T('[6] the rules version and the golden-case hash are not this change\'s to move (RULES_VER 2 here; rank-top moved it to 3, rules-073 to 4 for 0.7.3 with this plan in)', PP.RULES_VER === 2 || PP.RULES_VER === 3 || PP.RULES_VER === 4, String(PP.RULES_VER));

// ---- [7] player outcomes ----
function mulberry32(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const LINES = [600, 2000, 3000, 4000, 6000, 8000];
// one random turned match -> { parts, mt, team bag, mode per id }
function randomMatch(rnd) {
  const ri = (n) => Math.floor(rnd() * n);
  const three3 = rnd() < 0.4, ts = three3 ? 3 : 2, pc = 2 * ts;
  let mt = three3 ? 9 : 6;
  if (rnd() < 0.3) { let m = 0; for (let s = 0; s < pc; s++) if (rnd() < 0.6) m |= 1 << s; if (!m) m = 1; mt = (three3 ? 8 : 5) | (m << PP.RANKED_SEAT_SHIFT); }
  let mask = 1 << ri(pc);
  if (rnd() < 0.25) mask |= 1 << ri(pc);
  const here = [];
  for (let s = 0; s < pc; s++) if (((mask >> s) & 1) ? rnd() < 0.4 : rnd() < 0.95) here.push(s);
  while (here.length < 2) { const s = ri(pc); if (here.indexOf(s) < 0) here.push(s); }
  here.sort((a, b) => a - b);
  const lpOf = () => { const k = rnd(); if (k < 0.45) return ri(10000); const l = LINES[ri(LINES.length)]; return Math.max(0, Math.min(9999, l + ri(280) - 140)); };
  const wide = rnd() < 0.4;
  const mmrOf = () => 1500 + (wide ? ri(1600) - 800 : ri(300) - 150);
  const scores = []; for (let s = 0; s < pc; s++) scores.push(rnd() < 0.1 ? 5000 : ri(20000));
  const parts = here.map((s) => { const row = { steamID: 'p' + s, seat: s, lp: lpOf(), mmr: mmrOf() }; if (rnd() < 0.3) row.des = row.lp + ri(1500); return row; });   // des: O1093's deserved points
  const so = [...parts].sort((a, b) => scores[b.seat] - scores[a.seat]); let rk = 1;
  for (let i = 0; i < so.length; i++) { if (i > 0 && scores[so[i].seat] < scores[so[i - 1].seat]) rk = i + 1; so[i].rank = rk; }
  const gone = []; for (let s = 0; s < pc; s++) if (here.indexOf(s) < 0) gone.push(s);
  const absent = gone.filter(() => rnd() < 0.7).map((s) => ({ seat: s, mmr: mmrOf(), lp: lpOf() }));
  const mode = {};
  for (const p of parts) { const k = rnd(); mode[p.steamID] = k < 0.1 ? { seeded: true } : (k < 0.3 ? { placing: true } : {}); if (rnd() < 0.8) mode[p.steamID].topSoft = true; }   // the job's versus lines pass topSoft
  return { parts, mt, ts, mask, scores, mode, team: { scores, leaverSeats: gone, absent, finished: [], conv: { mask, floor: rnd() < 0.85 } } };
}
// the invariants of one match under module M; returns the first breach as text, or ''
function breach(M, x) {
  const plan = M.matchPlan(x.parts, x.mt, x.team);
  if (!plan) return 'no plan';
  // the other team, read here on its own (not through the module under test): the one team with no seat in the mask
  const inMask = [0, 0];
  for (let s = 0; s < 2 * x.ts; s++) if ((x.mask >> s) & 1) inMask[s < x.ts ? 0 : 1]++;
  const opp = (inMask[0] && !inMask[1]) ? 1 : ((inMask[1] && !inMask[0]) ? 0 : -1), floorOn = x.team.conv.floor !== false && opp >= 0;
  const teamPlan = floorOn ? PP.teamLpPlan(x.parts, x.mt, x.scores, x.team.leaverSeats, opp, x.team.absent, x.team.finished) : null;
  for (const p of x.parts) {
    const row = plan[p.steamID], mode = x.mode[p.steamID], pc = x.parts.length;
    if (!row || row.conv !== true) return 'a row without the conv mark';
    const sl = M.settleLine(p.lp, row, p.rank, pc, mode), d = sl.nv - p.lp;
    const mine = opp >= 0 && (p.seat < x.ts ? 0 : 1) === opp;
    if (!!row.floor !== (floorOn && mine)) return 'floor row on the wrong player (seat ' + p.seat + ', mask ' + x.mask + ')';
    // the bounds: a line that is not a promotion landing moves the points by -10 .. +30
    const landing = sl.clamped && sl.won;
    if (!landing && (d < PP.CONV_MIN || d > PP.CONV_MAX)) return 'outside the bounds: ' + d + ' at ' + p.lp + ' place ' + p.rank + '/' + pc + ' ' + J(mode);
    if (landing && d < 0) return 'a landing that loses points';
    // nobody forced down: the points never end more than 10 under where they were
    if (sl.nv < Math.max(0, p.lp + PP.CONV_MIN)) return 'forced down: ' + p.lp + ' -> ' + sl.nv;
    if (!sl.won && sl.clamped) return 'a series landing on the losing side';
    // the other team: never under the team win, on the points it ends with; recorded as a winner
    if (floorOn && mine) {
      const ref = PP.settleLine(p.lp, teamPlan[p.steamID], p.rank, pc, mode);
      if (sl.nv < ref.nv) return 'under the team win: ' + sl.nv + ' < ' + ref.nv + ' at ' + p.lp + ' place ' + p.rank + '/' + pc + ' ' + J(mode);
      if (!M.convWon(x.mt, x.mask, p.seat, p.rank)) return 'the other team not recorded as a winner';
    } else if (M.convWon(x.mt, x.mask, p.seat, p.rank) !== (p.rank === 1 || mine)) return 'win record off (seat ' + p.seat + ' place ' + p.rank + ')';
  }
  return '';
}
const SEEDS = [11, 2026, 1127, 40507, 990013], PER_SEED = 40000;
function simulate(M, perSeed) {
  let n = 0, floors = 0, landings = 0;
  for (const seed of SEEDS) {
    const rnd = mulberry32(seed);
    for (let i = 0; i < perSeed; i++) {
      const x = randomMatch(rnd), b = breach(M, x);
      if (b) return { bad: 'seed ' + seed + ' #' + i + ': ' + b, n };
      n++;
      const plan = M.matchPlan(x.parts, x.mt, x.team);
      for (const p of x.parts) { const sl = M.settleLine(p.lp, plan[p.steamID], p.rank, x.parts.length, x.mode[p.steamID]); if (sl.floor) floors++; if (sl.clamped) landings++; }
    }
  }
  return { bad: '', n, floors, landings };
}
{
  const r = simulate(PP, PER_SEED);
  T('[7] ' + SEEDS.length + ' seeds x ' + PER_SEED + ' turned matches: inside the bounds, nobody forced down, the other team never under its team win, win records right', !r.bad && r.n === SEEDS.length * PER_SEED, r.bad);
  T('[7] the sample reaches the cases that matter (lines settled on the floor: ' + r.floors + '; promotion landings: ' + r.landings + ')', r.floors > 5000 && r.landings > 2000, J(r));
}

// ---- [8] mutants ----
const mut = (label, pairs) => {
  let s = SRC;
  for (const [from, to] of pairs) { if (s.split(from).length !== 2) { bad('[8] mutation anchor not found exactly once: ' + label + ' (' + from.slice(0, 60) + ')'); return null; } s = s.replace(from, to); }
  const win = {};
  try { new Function('window', s)(win); } catch (err) { bad('[8] mutation ' + label + ' does not load: ' + err.message); return null; }
  return win.POINTS_PLAN;
};
// (a mutant that makes a check throw is a red check too: the row it reads is gone)
const redUnits = (M) => { try { return unitChecks(M).filter((c) => !c[1]).map((c) => c[0]); } catch (err) { return ['[throw] ' + err.message]; } };
const expectRed = (label, pairs, unitRe, simToo) => {
  const M = mut(label, pairs);
  if (!M) return;
  const red = redUnits(M), sim = simToo ? simulate(M, 4000) : { bad: 'not run' };
  T('[8] mutant (' + label + '): ' + (unitRe ? 'the unit checks' : '') + (unitRe && simToo ? ' and ' : '') + (simToo ? 'the player-outcome run' : '') + ' go red',
    (!unitRe || red.some((l) => unitRe.test(l) || l.indexOf('[throw]') === 0)) && (!simToo || !!sim.bad), 'units red: ' + (red.slice(0, 3).join(' | ') || 'none') + '; sim: ' + (sim.bad || 'green'));
};
expectRed('the bounds off', [['const adj = Math.max(CONV_MIN, Math.min(CONV_MAX, raw));', 'const adj = raw;']], /^\[2\]/, true);
expectRed('only the upper bound', [['const adj = Math.max(CONV_MIN, Math.min(CONV_MAX, raw));', 'const adj = Math.min(CONV_MAX, raw);']], /^\[2\]/, true);
expectRed('no floor', [["if (tw) row.floor = { adjDelta: tw.adjDelta, flag: tw.flag === 1 ? 1 : 0, normalDelta: tw.normalDelta, won: true, why: ['team_drop', 'team_floor'].concat(tw.why || []), conv: true };", 'void tw;']], /^\[2\].*team win/, true);
expectRed('the floor taken on the delta, not on the points',
  [["if (tw) row.floor = { adjDelta: tw.adjDelta, flag: tw.flag === 1 ? 1 : 0, normalDelta: tw.normalDelta, won: true, why: ['team_drop', 'team_floor'].concat(tw.why || []), conv: true };", 'if (tw) row.adjDelta = Math.max(row.adjDelta, tw.adjDelta);']], /^\[4\] the other team's player placed last in the promotion band/, true);
expectRed('the relegation series kept', [['    if (conv && d < d0) d = d0;\n', '']], /^\[4\] placed last in the relegation band/, true);
expectRed('the landing under the top tier\'s line kept', [['    if (conv && d < d0) d = d0;\n', '    if (conv && d < d0 && !(soft && (cur | 0) >= LP_SEG[TOP_TIER].min)) d = d0;\n']], /^\[4\] topSoft: a grandmaster at 8005/, true);
expectRed('the floor line read without the caller\'s mode', [['const fl = settleLine(cur, plan.floor, rank, pc, Object.assign({}, m, { sprint: 0 }));', 'const fl = settleLine(cur, plan.floor, rank, pc, { seeded: seeded, placing: placing });']], /^\[4\] topSoft: the other team's master/, false);   // (the unit check only: that line then lands higher, which no player-outcome check counts as a breach)
expectRed('a row\'s own mark not read', [['const conv = !!m.conv || !!(plan && plan.conv);', 'const conv = !!m.conv;']], /^\[4\] placed last in the relegation band/, true);
expectRed('the floor given whatever the job says', [['const opp = cv.floor === false ? -1 : convOppTeam(matchType, cv.mask);', 'const opp = convOppTeam(matchType, cv.mask);']], /^\[3\] floor: false/, true);
expectRed('seats of both teams still leave a "other team"', [['return (a && !b) ? 1 : ((b && !a) ? 0 : -1);', 'return a >= b ? 1 : 0;']], /^\[1\] the other team/, true);
expectRed('the win record by first place only', [['return (opp >= 0 && teamOfSeat(seat, teamSizeOfMt(matchType)) === opp) || (rank | 0) === 1;', 'return (rank | 0) === 1;']], /^\[1\] recorded as a winner: the other team/, true);
expectRed('the brawl read on the team code (no mismatch compensation)', [['const brawlMt = ((matchType | 0) & ~0x7FF) | 2;', 'const brawlMt = matchType | 0;']], /^\[3\] a mismatched table/, false);
expectRed('matchPlan does not route a turned match', [['if (t.conv && turnsMt(matchType)) return convertedPlan(parts, matchType, t, rush);', '']], /^\[2\]/, true);   // (O1152: + the rush argument)
expectRed('a code that cannot turn takes the bag', [['if (t.conv && turnsMt(matchType)) return convertedPlan(parts, matchType, t, rush);', 'if (t.conv) return convertedPlan(parts, matchType, t, rush) || teamLpPlan(parts, matchType, t.scores, t.leaverSeats, t.winTeam, t.absent, t.finished, rush);'],
  ['if (!anyAppliesLp(matchType) || !turnsMt(matchType) || !parts || !parts.length) return null;', 'if (!anyAppliesLp(matchType) || !isTeamMt(matchType) || !parts || !parts.length) return null;']], /^\[5\] a code that cannot turn/, false);

console.log(failN ? ('=== FAIL -- ' + failN + ' fail (team-drop-plan) ===') : '=== PASS -- 0 fail (team-drop-plan) ===');
process.exit(failN ? 1 : 0);
