'use strict';
// ============================================================
// elp-rejudge.js -- O1286 (2026-12-17; the user 12-13 17:01 "all as suggested", 12-16 the gate and the rush): competitive endless
//   (version 8), a placed player's run settled as a miss before its final segment came (a newer run gave it up at a save point, a
//   missing middle segment, 24 h idle). Its final segment later ended the run exactly on a target it may have had: validate.js
//   elpRejudge pays min(that pass - what the run got, the shadow - his points) once. On the REAL ratingHistUpsert / elpSettleAll.
//   [1] the main line: parked under its line, a newer run, given up as a miss (r[13] kept) -> the final segment ends on the line ->
//       paid; the points / the run's d / its target / the receipt move, the newer run does not; nothing more on later passes
//   [2] the smaller of the two: a cell whose pass difference is above the shadow pays the shadow, and the other way round
//   [3] never past the line: random later runs (0-4, random depths) -- what he holds after the rejudge is never above what he
//       would hold had the run passed when it settled (the same later runs settled from there)
//   [4] only at the end, only exactly: a parked segment standing on a kept target pays nothing (its final may end below it); a
//       final between two kept targets / deeper than every one pays nothing; no cell when the run settled after its final
//   [5] the gate: a second rejudge of one player within 7 days is not paid (logged with what it would pay); after 7 days it is
//   [6] edges: the run left the window (gone, slot 4/5) and its final came later -> paid on the gone entry; the placement taken back
//       (a conviction of the seed run) -> the cells go; the run convicted itself -> nothing; a placement run that went deeper ->
//       named, nothing moves; two open runs: paying one lowers the other's shadow
//   [7] seasons: a pass of the next season never judges a cell of the last one
//   [8] the closing rush: given up before the window, ended in it -> paid the single amount, the entry names what his screen
//       showed (doubled); settled inside the window -> the cell holds the doubled pass already
//   [9] O1300: a team run whose final segment says it ended short (elpRunLineEnd === false) is not paid; undefined / true is
//     ([9b]: the same on the job's own elpRunLineEnd, the r[7] bits the final segment's lv.end writes; [9] keeps a stub)
//   [10] static: every version 8+ settle keeps the cell and walks the shadows; the clear of a placement taken back drops the cells;
//       the main pass logs every judged run and a state change counts
//   [11] mutations: each rule above taken out turns its check red
//   [12] paid by hand already: a run a give-back plan raised to its pass (or past it) -- the rejudge pays nothing and takes no gate
//       (the second guard behind the backfill's skip of comp-passes runs; tools/o1286-backfill.js, test/o1286-backfill.js)
// ============================================================
const path = require('path'), fs = require('fs'), os = require('os');
for (const k of ['ELP_PUB_VER', 'ELP_CUTOVER_MS', 'ELP_DEV_VER', 'ELP_IDLE_MS', 'PT_MODE', 'SEASON_NOW', 'COUCH_DUO']) delete process.env[k];
process.env.STATE_SALT = 's';
process.env.RULES_CFG_FILE = path.join(os.tmpdir(), 'no-rules-cfg-' + process.pid, 'rules-cfg.json');   // O1247: never the live remote numbers
const ROOT = path.join(__dirname, '..').replace(/\\/g, '/');
const attest = require(path.join(ROOT, 'attest.js'));
const PP = require(path.join(ROOT, 'points-plan.js'));
const SRC = fs.readFileSync(path.join(ROOT, 'validate.js'), 'utf8');

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };
const J = (x) => JSON.stringify(x);
const RUSH_DECL = 'let RUSH_RUN = 1, RUSH_FROM = null;';
// a fresh copy of the job (optionally mutated); the rush pair is set through a hook only this copy carries
function load(src) {
  if (src.indexOf(RUSH_DECL) < 0) throw new Error('anchor missing: ' + RUSH_DECL);
  const m = src.replace(RUSH_DECL, RUSH_DECL + ' globalThis.__o1286Rush = (a, b) => { RUSH_RUN = a; RUSH_FROM = b; };')
    .replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/__dirname/g, J(ROOT));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elp-rejudge-'));
  const p = path.join(dir, 'validate.js');
  fs.writeFileSync(p, m);
  try { const v = require(p); v.__rush = globalThis.__o1286Rush; return v; } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} }
}
const MIN = 60000, HR = 60 * MIN, DAY = 24 * HR, T0 = 1764000000000, F = attest.SEG_FINAL, SUS = attest.SEG_SUSPENDED, V8 = { v7: true, quit: false, v8: true };
const SID = (n) => '7656119800' + String(n).padStart(7, '0');
const S = (L, Lm, s, last, run) => ({ L, Lm, s, last, run });
const rowOf = (x) => [x.L, x.Lm, x.s, x.last, x.run, -1];
const LOW = S(4350, 4440, 6, 0, 1), HIGH = S(4668, 4570, 6, 1, 1), ONE = S(4500, 4500, 6, 0, 1);
const SEEDS = []; for (const o of [1, 2, -1, 0, -2, 1]) for (let s = 1 + 1000 * SEEDS.length; ; s++) if (PP.targetOffset(s) === o) { SEEDS.push(s); break; }

// a placed player of family fam holding these version 8 readings (the first = the row's), lp points
function holder(m, st, n, fam, set, lp) {
  const p = m.pid(SID(n));
  st.hist[m.ratingHistKey(p, fam, 0)] = { best: [0, 0], runs: [[1, 44, T0, 2, 0, 44, T0, 1 | m.ELP_R_V8, 1, null, rowOf(set[0]).concat([44]), rowOf(set[0]), set.map(rowOf)]], old: [], t: T0 };
  st.hist[m.elpAllKey(p, 0)] = { lp, placed: 1, seedRun: [fam, 1], n: 5, ring: [], t: T0, lv8: { [fam]: set[0] }, lvs8: { [fam]: set.slice() } };
  return p;
}
const C = (m, st, p) => st.hist[m.elpAllKey(p, 0)];
const H = (m, st, p, fam) => st.hist[m.ratingHistKey(p, fam || 'solo', 0)];
const runOf = (m, st, p, id, fam) => H(m, st, p, fam).runs.find((q) => (q[0] >>> 0) === id);
const tgt = (L, seed) => PP.elpTargetOfL8(L, seed);

// run A (id 501, seed) parked at depth d0; run B (id 502) ends at depthB; the pass after the grace gives A up. Returns the state.
function givenUp(m, opt) {
  const o = Object.assign({ set: [ONE], lp: 4200, seed: SEEDS[0], d0: null, depthB: null, n: 1 }, opt || {});
  const st = { hist: {} }, p = holder(m, st, o.n, 'solo', o.set, o.lp);
  const tA = tgt(o.set[0].L, o.seed), d0 = o.d0 == null ? tA - 2 : o.d0, at = T0 + 10 * MIN;
  m.ratingHistUpsert(st, p, 'solo', 0, 501, d0, at, SUS, o.seed, V8);
  const sB = SEEDS[1], dB = o.depthB == null ? tgt(o.set[0].L, sB) : o.depthB;
  m.ratingHistUpsert(st, p, 'solo', 0, 502, dB, at + MIN, F, sB, V8);
  const pass1 = at + MIN + m.RATING.GIVEUP_MS + MIN;
  m.elpSettleAll(st, 0, pass1);
  return { st, p, tA, d0, pass1, seed: o.seed };
}
// A's final segment ends at depth D at time t; the next pass at t + 1 min
function finish(m, w, D, t) { m.ratingHistUpsert(w.st, w.p, 'solo', 0, 501, D, t, F, w.seed, V8); return m.elpSettleAll(w.st, 0, t + MIN); }

// ---- [1] the main line ----
function sMain(m) {
  const e = [], w = givenUp(m), A = runOf(m, w.st, w.p, 501), B0 = runOf(m, w.st, w.p, 502).slice(0, 13);
  if (!A || A[3] !== 2) return ['A did not settle at the given-up pass: ' + J(A && A.slice(0, 9))];
  if (!(A[4] < 0)) e.push('A settled as a miss should have lost points, got ' + A[4]);
  if (!Array.isArray(A[13]) || !A[13].some((c) => c[0] === w.tA)) return e.concat(['A keeps no cell for its target ' + w.tA + ': ' + J(A[13])]);
  const cell = A[13].find((c) => c[0] === w.tA), was = A[4], lp0 = C(m, w.st, w.p).lp, want = Math.min(cell[1] - was, cell[2]);
  if (!(want > 0)) e.push('nothing owed in the main line: ' + J(cell) + ' was ' + was);
  const out = finish(m, w, w.tA, w.pass1 + HR);
  const A2 = runOf(m, w.st, w.p, 501), c = C(m, w.st, w.p), rj = out.rejudge || [];
  if (c.lp !== lp0 + want) e.push('points ' + lp0 + ' -> ' + c.lp + ', want +' + want);
  if (A2[4] !== was + want || A2[5] !== w.tA) e.push('the run records d ' + A2[4] + ' / T ' + A2[5] + ', want ' + (was + want) + ' / ' + w.tA);
  if (A2.length > 13) e.push('the cell stayed: ' + J(A2[13]));
  const rk = m.elpRunRk(0, w.seed), rc = (c.ring || []).find((q) => (q.mh | 0) === rk);
  if (!rc || rc.delta !== was + want) e.push('the receipt of A says ' + J(rc) + ', want delta ' + (was + want));
  if (J(runOf(m, w.st, w.p, 502).slice(0, 13)) !== J(B0)) e.push('the newer run moved');
  if (!(rj.length === 1 && rj[0].why === 'paid' && rj[0].give === want)) e.push('the judged entry: ' + J(rj));
  const lp1 = c.lp; m.elpSettleAll(w.st, 0, w.pass1 + 2 * HR); m.elpSettleAll(w.st, 0, w.pass1 + 3 * HR);
  if (C(m, w.st, w.p).lp !== lp1) e.push('paid again on a later pass: ' + lp1 + ' -> ' + C(m, w.st, w.p).lp);
  return e;
}
// ---- [2] the smaller of the two (cells set by hand: the rule, not the numbers) ----
function sSmaller(m) {
  const e = [];
  for (const [diffBig, label] of [[true, 'the pass difference above the shadow'], [false, 'the shadow above the pass difference']]) {
    const w = givenUp(m, { n: diffBig ? 2 : 3 }), A = runOf(m, w.st, w.p, 501), was = A[4];
    A[13] = [[w.tA, was + (diffBig ? 90 : 30), diffBig ? 40 : 70, ONE.L, ONE.Lm, 1]];
    const lp0 = C(m, w.st, w.p).lp;
    finish(m, w, w.tA, w.pass1 + HR);
    const got = C(m, w.st, w.p).lp - lp0, want = diffBig ? 40 : 30;
    if (got !== want) e.push(label + ': paid ' + got + ', want ' + want);
  }
  return e;
}
// ---- [3] never past the line (random later runs) ----
function rng(seed) { let x = seed >>> 0; return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; }; }
function sNeverPast(m) {
  const e = [], R = rng(1286);
  for (let k = 0; k < 24; k++) {
    const set = R() < 0.5 ? [ONE] : [LOW, HIGH], lp = 2400 + Math.floor(R() * 5000), seed = SEEDS[k % SEEDS.length], n = 100 + k;
    const later = []; const nl = Math.floor(R() * 5); for (let i = 0; i < nl; i++) later.push([SEEDS[(k + i + 2) % SEEDS.length], 5 + Math.floor(R() * 40)]);
    // world 1: A given up as a miss, the later runs, then A ends on the target it showed
    const w = givenUp(m, { set, lp, seed, n });
    const A = runOf(m, w.st, w.p, 501); if (!A || A[3] !== 2) { e.push('k ' + k + ': A did not settle'); continue; }
    const tA = A[13] && A[13].length ? A[13][0][0] : null; if (tA == null) continue;   // nothing kept: nothing to compare
    let t = w.pass1 + HR;
    later.forEach(([s2, d2], i) => { m.ratingHistUpsert(w.st, w.p, 'solo', 0, 600 + i, d2, t, F, s2, V8); m.elpSettleAll(w.st, 0, t + MIN); t += HR; });
    const lpBefore = C(m, w.st, w.p).lp, A1 = runOf(m, w.st, w.p, 501), cell = (A1[13] || []).find((c) => c[0] === tA);
    const cap = cell ? Math.max(0, Math.min(cell[1] - A1[4], cell[2])) : 0;
    finish(m, w, tA, t); const lp1 = C(m, w.st, w.p).lp;
    if (lp1 - lpBefore > cap || lp1 < lpBefore) e.push('k ' + k + ': paid ' + (lp1 - lpBefore) + ', the cell allows ' + cap);
    // world 2: the same, A passed at tA when it settled
    const st2 = { hist: {} }, p2 = holder(m, st2, n, 'solo', set, lp), at = T0 + 10 * MIN;
    m.ratingHistUpsert(st2, p2, 'solo', 0, 501, tA, at, F, seed, V8);
    m.ratingHistUpsert(st2, p2, 'solo', 0, 502, w.st.hist[m.ratingHistKey(w.p, 'solo', 0)].runs.find((q) => q[0] === 502)[1], at + MIN, F, SEEDS[1], V8);
    m.elpSettleAll(st2, 0, w.pass1);
    t = w.pass1 + HR;
    later.forEach(([s2, d2], i) => { m.ratingHistUpsert(st2, p2, 'solo', 0, 600 + i, d2, t, F, s2, V8); m.elpSettleAll(st2, 0, t + MIN); t += HR; });
    const lp2 = C(m, st2, p2).lp;
    // informational only (the user's rule 12-13 / 12-14: the later runs and the levels stay): a later run the lower level let pass
    //   would have missed after a pass -- then he ends above this world; the plan's 2e farming model is that part, the gate bounds it
    if (lp1 > lp2) sNeverPast.above.push([k, lp1 - lp2, later.length]);
  }
  return e;
}
sNeverPast.above = [];
// ---- [4] only at the end, only exactly ----
function sExact(m) {
  const e = [];
  { // a parked segment standing on the kept target: nothing (its final may end below)
    const w = givenUp(m, { n: 4 }), lp0 = C(m, w.st, w.p).lp;
    m.ratingHistUpsert(w.st, w.p, 'solo', 0, 501, w.tA, w.pass1 + HR, SUS, w.seed, V8); m.elpSettleAll(w.st, 0, w.pass1 + HR + MIN);
    if (C(m, w.st, w.p).lp !== lp0) e.push('a save point on the target paid ' + (C(m, w.st, w.p).lp - lp0));
    if (!Array.isArray(runOf(m, w.st, w.p, 501)[13])) e.push('the cell went at a save point');
    finish(m, w, w.tA + 1, w.pass1 + 2 * HR);   // it went on past that save point and died off the kept target (a save point at 30, his line 33)
    if (C(m, w.st, w.p).lp !== lp0) e.push('went on past the save point, died off the target, and was paid');
  }
  { // between two kept targets / deeper than every one
    const set = [LOW, HIGH], seed = SEEDS.find((s) => tgt(HIGH.L, s) - tgt(LOW.L, s) >= 2);
    if (seed == null) e.push('no seed puts the two targets 2 apart');
    else for (const [Dof, label] of [[(a, b) => a + 1, 'between'], [(a, b) => b + 3, 'deeper']]) {
      const w = givenUp(m, { set, seed, n: 5, d0: tgt(LOW.L, seed) - 1 }), A = runOf(m, w.st, w.p, 501);
      if (!Array.isArray(A[13]) || A[13].length < 2) { e.push(label + ': fewer than two cells ' + J(A[13])); continue; }
      const lp0 = C(m, w.st, w.p).lp, D = Dof(tgt(LOW.L, seed), tgt(HIGH.L, seed));
      const out = finish(m, w, D, w.pass1 + HR);
      if (C(m, w.st, w.p).lp !== lp0) e.push(label + ' (' + D + ') paid ' + (C(m, w.st, w.p).lp - lp0));
      if (!((out.rejudge || [])[0] && out.rejudge[0].why === label)) e.push(label + ': entry ' + J(out.rejudge));
    }
  }
  { // the final came before the settle: settled at its true depth, no cell
    const st = { hist: {} }, p = holder(m, st, 6, 'solo', [ONE], 4200), seed = SEEDS[0], tA = tgt(ONE.L, seed);
    m.ratingHistUpsert(st, p, 'solo', 0, 501, tA - 2, T0 + 10 * MIN, F, seed, V8); m.elpSettleAll(st, 0, T0 + 20 * MIN);
    if (runOf(m, st, p, 501).length > 13) e.push('a run settled after its final keeps a cell');
  }
  return e;
}
// ---- [5] the gate ----
function sGate(m) {
  const e = [], w = givenUp(m, { n: 7 }), A = runOf(m, w.st, w.p, 501);
  if (!Array.isArray(A[13])) return ['no cell'];
  const c = C(m, w.st, w.p);
  c.rj = w.pass1;   // a rejudge paid him an hour before
  const lp0 = c.lp, out = finish(m, w, w.tA, w.pass1 + HR);
  if (C(m, w.st, w.p).lp !== lp0) e.push('paid inside the 7 days: +' + (C(m, w.st, w.p).lp - lp0));
  const r = (out.rejudge || [])[0];
  if (!(r && r.why === 'gated' && r.want > 0)) e.push('the gated entry does not carry what it would pay: ' + J(out.rejudge));
  const w2 = givenUp(m, { n: 8 }); C(m, w2.st, w2.p).rj = w2.pass1 + HR - 7 * DAY - MIN;   // 7 days and a minute before
  const l2 = C(m, w2.st, w2.p).lp; finish(m, w2, w2.tA, w2.pass1 + HR);
  if (!(C(m, w2.st, w2.p).lp > l2)) e.push('not paid after 7 days');
  if (!(C(m, w2.st, w2.p).rj === w2.pass1 + HR + MIN)) e.push('the gate time not taken: ' + C(m, w2.st, w2.p).rj);
  // the edge: the pass that judges comes at pass1 + 1 h + 1 min
  for (const [ago, pays] of [[7 * DAY - 1, false], [7 * DAY, true]]) {
    const x = givenUp(m, { n: 30 + (pays ? 1 : 0) }), cx = C(m, x.st, x.p); cx.rj = x.pass1 + HR + MIN - ago;
    const l0 = cx.lp, o = finish(m, x, x.tA, x.pass1 + HR);
    if ((cx.lp > l0) !== pays) e.push(ago + ' ms after the last one: paid ' + (cx.lp - l0));
    if (runOf(m, x.st, x.p, 501).length > 13) e.push('a judged run keeps its cell (' + (pays ? 'paid' : 'gated') + ')');
    if (!pays) { const o2 = m.elpSettleAll(x.st, 0, x.pass1 + 9 * DAY); if (cx.lp !== l0 || (o2.rejudge || []).length) e.push('a gated run is judged again once the gate is open: +' + (cx.lp - l0)); if (!(o.rejudge || []).some((r) => r.why === 'gated')) e.push('the gated one not named'); }
  }
  return e;
}
// ---- [13] the shadow's settle is the real one ----
// CLASS: after every version 8 settle of a placed player, nvAt from his own points (what the open cells' shadows walk with) = the points
//   the settle left him. The hook goes into this copy alone. Team runs with every end mark (the two lines 30 / 26), parked or not, and
//   random solo players; with the catch-up on as well. A hand copy of the settle's lines: whoever changes one side turns this red.
const HOOK = '  opens.forEach((o, i) => o.cell.forEach(', CATCH = 'let CATCH_ON = false;';
const hooked = (src) => { if (src.split(HOOK).length !== 2 || src.split(CATCH).length !== 2) throw new Error('hook anchors'); const m = load(src.replace(HOOK, (x) => '  if (wasPlaced8 && globalThis.__o1286Nv) globalThis.__o1286Nv(nvAt(cur), c.lp | 0, !!team, depth, r[7] | 0);\n' + x).replace(CATCH, CATCH + ' globalThis.__o1286Catch = (x) => { CATCH_ON = x; };')); m.__catch = globalThis.__o1286Catch; return m; };
const TABLE = (() => { const j = JSON.parse(fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'o1286-rejudge-real.json'), 'utf8')); for (const c of j.cases) for (const x of c.S.elpTab || []) if (x.byFam && x.byFam.solo && x.byFam.solo.N >= 200 && x.key.startsWith('[8,')) return Object.assign({}, x, { season: 0, ms: T0 - DAY }); return null; })();
const HI2 = S(3000, 3000, 3, 1, 1), LO2 = S(2600, 2600, 3, 1, 1), SEED2 = 2;   // duo lines 30 / 26 on this seed (test/elp-line-end.js)
// a duo run of two placed players ending at depth with the mark end (undefined: none), parked first at park; cell: an open one on seat 0
function duo(m, o) {
  const st = { hist: {} }, ps = [holder(m, st, 20, 'duo', [HI2], o.lp), holder(m, st, 21, 'duo', [LO2], 4200)], at = T0 + 10 * MIN;
  let cell = null;
  if (o.E != null) { cell = [[99, 300, o.E, 3000, 3000, 1]]; st.hist[m.ratingHistKey(ps[0], 'solo', 0)] = { best: [0, 0], runs: [[77, 10, T0, 2, -40, 12, T0, m.ELP_R_V8, 7, null, rowOf(HI2).concat([12]), rowOf(HI2), [rowOf(HI2)], cell]], old: [], t: T0 }; }
  m.elpTeamNote(st, 901, ps, 'duo', 0, at);
  if (o.park) for (const p of ps) m.ratingHistUpsert(st, p, 'duo', 0, 901, o.park, at, SUS, SEED2, V8);
  for (const p of ps) m.ratingHistUpsert(st, p, 'duo', 0, 901, o.depth, at + MIN, F, SEED2, o.end === undefined ? V8 : Object.assign({}, V8, { end: o.end }));
  m.elpSettleAll(st, 0, at + 2 * MIN);
  return { lp: C(m, st, ps[0]).lp, E: cell ? cell[0][2] : null };
}
function sClass(m) {
  const e = [], seen = { n: 0, team: 0, short: 0, caught: 0 }; let where = '';
  globalThis.__o1286Nv = (a, b, team, depth, f) => { seen.n++; if (team) seen.team++; if ((f & 96) === 32) seen.short++; if (a !== b) e.push(where + ': the shadow\'s settle ' + a + ', the real one ' + b); };
  try {
    for (const on of [false, true]) {
      m.__catch(on); PP.configure(on ? { ELP_CATCH: 0.2, ELP_CATCH_TOP: 0.6 } : null);
      for (const lp of [600, 2500, 3500, 5600]) for (const depth of [20, 26, 28, 30]) for (const park of [0, 18]) for (const end of [false, true, undefined]) { where = 'duo lp ' + lp + ' depth ' + depth + ' park ' + park + ' end ' + end; duo(m, { lp, depth, park, end }); }
      const R = rng(77);
      for (let k = 0; k < 60; k++) {
        const L = 2400 + 200 * Math.floor(R() * 14), st = { hist: {}, elpTab: TABLE ? [TABLE] : [] }, p = holder(m, st, 400 + k, 'solo', R() < 0.6 ? [S(L, L + 40, 6, 0, 1)] : [S(L, L, 6, 0, 1), S(L + 300, L + 250, 6, 1, 1)], Math.floor(R() * 9000));
        let t = T0 + HR;
        for (let i = 0; i < 8; i++) { const sd = 1 + Math.floor(R() * 60000), T1 = tgt(C(m, st, p).lv8.solo.L, sd); where = 'solo ' + k + '.' + i; m.ratingHistUpsert(st, p, 'solo', 0, 700 + i, Math.max(1, T1 - Math.floor(R() * 4)), t, F, sd, V8); for (const x of m.elpSettleAll(st, 0, t + MIN)) if (x.catchUp) seen.caught++; t += 3 * HR; }
      }
    }
  } finally { delete globalThis.__o1286Nv; m.__catch(false); PP.configure(null); }
  if (seen.n < 900 || seen.team < 300 || seen.short < 60 || seen.caught < 20) e.push('too few settles seen: ' + J(seen));
  return e.slice(0, 4);
}
// end to end: the walked difference = the same world settled from the shadow's points, for a team run with every mark
function sWalkTeam(m) {
  const e = [];
  for (const end of [false, true, undefined]) for (const [lp, E] of [[4200, 50], [2600, 120], [5600, 200]]) {
    const a = duo(m, { lp, E, depth: 26, end }), b = duo(m, { lp: lp + E, depth: 26, end });
    if (a.E !== b.lp - a.lp) e.push('end ' + end + ' lp ' + lp + ': the shadow stands ' + a.E + ' over him, settled from there ' + (b.lp - a.lp));
  }
  return e;
}
// end to end: A given up as a miss; a LATER run takes the promotion step A's pass would have taken; then A ends on its line -> what is
//   paid is the shadow's difference, under the pass difference (the plan, section 5: paying the pass difference gave too much)
function sStepTaken(m) {
  const e = []; let found = 0;
  for (let lp = 1900; lp < 6100 && found < 3; lp += 7) {
    const w = givenUp(m, { n: 50, lp }), A = runOf(m, w.st, w.p, 501);
    if (!A || !Array.isArray(A[13])) continue;
    const before = A[13].find((c) => c[0] === w.tA), e0 = before && before[2]; if (!before) continue;
    const sd = SEEDS[2], c = C(m, w.st, w.p);
    m.ratingHistUpsert(w.st, w.p, 'solo', 0, 503, tgt(c.lv8.solo.L, sd), w.pass1 + HR, F, sd, V8); m.elpSettleAll(w.st, 0, w.pass1 + HR + MIN);
    const after = A[13] && A[13].find((x) => x[0] === w.tA), pass = before[1] - A[4];
    if (!after || !(after[2] > 0 && after[2] < pass && after[2] !== e0)) continue;   // looked for: the later run moved the shadow's difference, under the pass's
    found++; const paidIs = after[2];
    const l0 = C(m, w.st, w.p).lp; finish(m, w, w.tA, w.pass1 + 2 * HR); const got = C(m, w.st, w.p).lp - l0;
    if (got !== paidIs) e.push('lp ' + lp + ': paid ' + got + ', the shadow ' + e0 + ' -> ' + after[2] + ', the pass ' + pass);
  }
  if (found < 3) e.push('only ' + found + ' worlds where a later run took the step');
  return e;
}
// ---- [14] a run that left the window keeps how its final segment ended ----
function sGoneShort(m) {
  const e = [];
  for (const [end, paid] of [[false, false], [true, true], [undefined, true]]) {
    const w = givenUp(m, { n: 60 }); let t = w.pass1 + HR;
    for (let i = 0; i < 12; i++) { m.ratingHistUpsert(w.st, w.p, 'solo', 0, 800 + i, 3, t, F, SEEDS[i % SEEDS.length], V8); m.elpSettleAll(w.st, 0, t + MIN); t += HR; }
    const g = (H(m, w.st, w.p).gone || []).find((x) => x[0] === 501);
    if (!g || !Array.isArray(g[4]) || runOf(m, w.st, w.p, 501)) { e.push('501 did not leave the window with its cell'); continue; }
    g[4] = g[4].map((c) => [c[0], c[1], 200, c[3], c[4], c[5]]);   // twelve short runs took the shadow down: something to pay again
    const l0 = C(m, w.st, w.p).lp;
    m.ratingHistUpsert(w.st, w.p, 'solo', 0, 501, w.tA, t, F, w.seed, end === undefined ? V8 : Object.assign({}, V8, { end }));
    const o = m.elpSettleAll(w.st, 0, t + MIN), r = (o.rejudge || [])[0];
    if ((C(m, w.st, w.p).lp > l0) !== paid) e.push('gone, end ' + end + ': paid ' + (C(m, w.st, w.p).lp - l0));
    if (!r || (r.why === 'ended-short') !== (end === false)) e.push('gone, end ' + end + ': named ' + J(r && r.why));
    if (g.length !== 4) e.push('gone, end ' + end + ': judged, ' + g.length + ' columns left');
  }
  return e;
}
// the closing rush goes by when a gone run ENDED (g[7]), not by when it is judged: ended before the window, judged in it = not on the rush list
function sGoneRush(m) {
  const e = [];
  for (const [inWindow, label] of [[false, 'ended before the window'], [true, 'ended in it']]) {
    const w = givenUp(m, { n: 70 }); let t = w.pass1 + HR;
    for (let i = 0; i < 12; i++) { m.ratingHistUpsert(w.st, w.p, 'solo', 0, 800 + i, 3, t, F, SEEDS[i % SEEDS.length], V8); m.elpSettleAll(w.st, 0, t + MIN); t += HR; }
    const g = (H(m, w.st, w.p).gone || []).find((x) => x[0] === 501); if (!g || !Array.isArray(g[4])) { e.push('501 did not leave the window'); continue; }
    g[4] = g[4].map((c) => [c[0], c[1], 200, c[3], c[4], 1]);
    m.ratingHistUpsert(w.st, w.p, 'solo', 0, 501, w.tA, t, F, w.seed, V8);
    if (g[5] !== w.tA || g[6] !== 0 || g[7] !== t) e.push(label + ': the columns of the end are ' + J(g.slice(5)));
    const from = inWindow ? t - MIN : t + MIN; let o;
    m.__rush(2, from); try { o = m.elpSettleAll(w.st, 0, t + HR); } finally { m.__rush(1, null); }
    const r = (o.rejudge || [])[0];
    if (!r || r.why !== 'paid' || !!r.rush !== inWindow) e.push(label + ': ' + J(r));
  }
  return e;
}
// ---- [12] paid by hand already: a run whose d a give-back plan raised to its pass (or past it) -- the rejudge moves nothing ----
function sPaid(m) {
  const e = [];
  for (const [over, n] of [[0, 18], [25, 19]]) {
    const w = givenUp(m, { n }), A = runOf(m, w.st, w.p, 501), cell = A[13] && A[13].find((c) => c[0] === w.tA);
    if (!cell) { e.push('no cell'); continue; }
    const c = C(m, w.st, w.p), up = cell[1] + over - A[4];
    A[4] += up; c.lp += up;   // what a hand give-back leaves: the run records its pass, the points carry it
    const lp0 = c.lp, d0 = A[4], rj0 = c.rj, out = finish(m, w, w.tA, w.pass1 + HR), r = (out.rejudge || [])[0];
    if (C(m, w.st, w.p).lp !== lp0 || runOf(m, w.st, w.p, 501)[4] !== d0) e.push('over ' + over + ': moved ' + lp0 + ' -> ' + C(m, w.st, w.p).lp);
    if (!(r && r.why === 'nothing-owed' && r.give === 0)) e.push('over ' + over + ': the entry ' + J(out.rejudge));
    if (C(m, w.st, w.p).rj !== rj0) e.push('over ' + over + ': the 7-day gate was taken for nothing');
  }
  return e;
}
// ---- [15] pins: a placement run keeps no cell; a give-back stops at the points' top ----
function sPins(m) {
  const e = [];
  { // not placed yet (his placement runs): the same given-up miss keeps nothing
    const st = { hist: {} }, p = holder(m, st, 41, 'solo', [ONE], 0), c = C(m, st, p);
    c.placed = 0; c.n = 1; delete c.seedRun;
    const tA = tgt(ONE.L, SEEDS[0]), at = T0 + 10 * MIN;
    m.ratingHistUpsert(st, p, 'solo', 0, 501, tA - 2, at, SUS, SEEDS[0], V8);
    m.ratingHistUpsert(st, p, 'solo', 0, 502, tgt(ONE.L, SEEDS[1]), at + MIN, F, SEEDS[1], V8);
    m.elpSettleAll(st, 0, at + MIN + m.RATING.GIVEUP_MS + MIN);
    const A = runOf(m, st, p, 501);
    if (!(A && A[3] === 2)) e.push('the placement run did not settle: ' + J(A && A.slice(0, 9)));
    else if (A.length > 13) e.push('a placement run kept a cell: ' + J(A[13]));
  }
  { // near the top: paid up to it, never past
    let capped = 0;
    for (let lp = 9700; lp <= 9999; lp += 20) {
      const w = givenUp(m, { n: 42 + lp, lp }), A = runOf(m, w.st, w.p, 501), cell = A[13] && A[13].find((x) => x[0] === w.tA);
      if (!cell) continue;
      A[13] = [[w.tA, A[4] + 500, 500, ONE.L, ONE.Lm, 1]];   // set by hand (as [2] does): owed 500, so the top binds
      const lp0 = C(m, w.st, w.p).lp, was = A[4], want = 500;
      finish(m, w, w.tA, w.pass1 + HR);
      const lp1 = C(m, w.st, w.p).lp, A2 = runOf(m, w.st, w.p, 501);
      if (lp1 > 9999 || lp1 !== Math.min(9999, lp0 + Math.max(0, want))) e.push('lp ' + lp + ': ' + lp0 + ' -> ' + lp1 + ', owed ' + want);
      if (A2[4] - was !== lp1 - lp0) e.push('lp ' + lp + ': the run records ' + (A2[4] - was) + ', the points moved ' + (lp1 - lp0));
      if (lp0 + want > 9999) capped++;
    }
    if (capped < 3) e.push('the setup: the top bound only ' + capped + ' give-back(s)');
  }
  return e;
}
// ---- [6] edges ----
function sEdges(m) {
  const e = [];
  { // gone: ELP.WINDOW more settled runs push A out, then its final comes
    const w = givenUp(m, { n: 9 }), A0 = runOf(m, w.st, w.p, 501), cell = A0[13], was = A0[4];
    let t = w.pass1 + HR;
    for (let i = 0; i < m.ELP.WINDOW + 2; i++) {   // runs that each end on the line their row showed (misses would wear the shadow down to 0)
      const s2 = SEEDS[(i + 2) % SEEDS.length], d2 = tgt(C(m, w.st, w.p).lv8.solo.L, s2);
      m.ratingHistUpsert(w.st, w.p, 'solo', 0, 700 + i, d2, t, F, s2, V8); m.elpSettleAll(w.st, 0, t + MIN); t += HR;
    }
    const h = H(m, w.st, w.p), g = (h.gone || []).find((x) => x[0] === 501);
    if (runOf(m, w.st, w.p, 501)) e.push('A still in the window after ' + (m.ELP.WINDOW + 2) + ' runs');
    else if (!g || !Array.isArray(g[4]) || g[5] !== 0 || g[3] !== 1) e.push('the gone entry carries no open cell: ' + J(g));
    else {
      const lp0 = C(m, w.st, w.p).lp;
      const out = finish(m, w, w.tA, t);
      const g2 = h.gone.find((x) => x[0] === 501), r = (out.rejudge || [])[0];
      if (!(r && r.why === 'paid' && C(m, w.st, w.p).lp === lp0 + r.give && r.give > 0)) e.push('gone: not paid ' + J(out.rejudge));
      if (!g2 || g2.length !== 4 || g2[1] !== was + (r ? r.give : 0)) e.push('gone entry after: ' + J(g2) + ' (cell ' + J(cell) + ')');
    }
  }
  { // the placement taken back (the seed run convicted): the cells go, nothing paid later
    const w = givenUp(m, { n: 10 });
    m.ratingHistRemove(w.st, w.p, 'solo', 0, 1);
    if (runOf(m, w.st, w.p, 501).length > 13) e.push('a placement taken back left the cell');
    const out = finish(m, w, w.tA, w.pass1 + HR);
    if ((out.rejudge || []).some((x) => x.why === 'paid')) e.push('paid after the placement went back');
  }
  { // the run convicted itself: nothing
    const w = givenUp(m, { n: 11 });
    m.ratingHistRemove(w.st, w.p, 'solo', 0, 501);
    const lp0 = C(m, w.st, w.p).lp, out = finish(m, w, w.tA, w.pass1 + HR);
    if (C(m, w.st, w.p).lp !== lp0 || (out.rejudge || []).length) e.push('a convicted run was judged: ' + J(out.rejudge));
  }
  { // a placement run that went deeper: named, nothing moves
    const st = { hist: {} }, p = m.pid(SID(12)), seed = SEEDS[0];
    m.ratingHistUpsert(st, p, 'solo', 0, 801, 6, T0, F, seed, V8); m.elpSettleAll(st, 0, T0 + MIN);
    const r0 = runOf(m, st, p, 801); if (!r0 || r0[3] !== 2) e.push('the placement run did not settle');
    else {
      const snap = J(st.hist[m.elpAllKey(p, 0)]);
      m.ELP_REJ_NOTES.length = 0;
      m.ratingHistUpsert(st, p, 'solo', 0, 801, 9, T0 + HR, F, seed, V8);
      const n = m.ELP_REJ_NOTES.slice(); m.ELP_REJ_NOTES.length = 0;
      if (!(n.length === 1 && n[0][3] === 6 && n[0][4] === 9)) e.push('the deeper placement run not named: ' + J(n));
      if (J(st.hist[m.elpAllKey(p, 0)].lp) !== J(JSON.parse(snap).lp)) e.push('the points moved');
    }
  }
  { // two open runs: paying one lowers the other's shadow (never below 0)
    const w = givenUp(m, { n: 13 }), A = runOf(m, w.st, w.p, 501), B = runOf(m, w.st, w.p, 502);
    B[13] = [[99, 500, 10, ONE.L, ONE.Lm, 1]]; B[7] &= ~1;   // B open too (by hand: a cell, its final not come), its shadow 10
    const out = finish(m, w, w.tA, w.pass1 + HR), r = (out.rejudge || []).find((x) => x.seed === w.seed);
    if (!(r && r.give > 0)) e.push('A not paid with B open: ' + J(out.rejudge));
    else if (B[13][0][2] !== Math.max(0, 10 - r.give)) e.push('B\'s shadow ' + B[13][0][2] + ', want ' + Math.max(0, 10 - r.give));
  }
  return e;
}
// ---- [7] seasons ----
function sSeason(m) {
  const e = [], w = givenUp(m, { n: 14 }), lp0 = C(m, w.st, w.p).lp;
  m.ratingHistUpsert(w.st, w.p, 'solo', 0, 501, w.tA, w.pass1 + HR, F, w.seed, V8);
  const out = m.elpSettleAll(w.st, 1, w.pass1 + HR + MIN);
  if (C(m, w.st, w.p).lp !== lp0 || (out.rejudge || []).length) e.push('the next season judged a cell of the last: ' + J(out.rejudge));
  if (!Array.isArray(runOf(m, w.st, w.p, 501)[13])) e.push('the next season dropped the last season\'s cell');
  return e;
}
// ---- [8] the closing rush ----
function sRush(m) {
  const e = [];
  { // given up before the window, ended in it: the single amount; the entry names the doubled screen
    const w = givenUp(m, { n: 15 }), A = runOf(m, w.st, w.p, 501), cell = A[13].find((c) => c[0] === w.tA), want = Math.min(cell[1] - A[4], cell[2]);
    const tEnd = w.pass1 + HR;
    m.__rush(2, tEnd - 10 * MIN);
    try {
      const lp0 = C(m, w.st, w.p).lp, out = finish(m, w, w.tA, tEnd), r = (out.rejudge || [])[0];
      if (C(m, w.st, w.p).lp !== lp0 + want) e.push('in the rush: paid ' + (C(m, w.st, w.p).lp - lp0) + ', want the single ' + want);
      if (!(r && r.rush && r.rush.paid === want && r.rush.shown > want)) e.push('the rush entry: ' + J(r && r.rush));
    } finally { m.__rush(1, null); }
  }
  { // settled inside the window: the cell is valued doubled already
    const st = { hist: {} }, p = holder(m, st, 16, 'solo', [ONE], 4200), seed = SEEDS[0], tA = tgt(ONE.L, seed), at = T0 + 10 * MIN;
    m.ratingHistUpsert(st, p, 'solo', 0, 501, tA - 2, at, SUS, seed, V8); m.ratingHistUpsert(st, p, 'solo', 0, 502, 30, at + MIN, F, SEEDS[1], V8);
    m.__rush(2, T0);
    try { m.elpSettleAll(st, 0, at + 2 * MIN + m.RATING.GIVEUP_MS); } finally { m.__rush(1, null); }
    const A = runOf(m, st, p, 501);
    if (!(Array.isArray(A[13]) && A[13].every((c) => c[5] === 2))) e.push('a cell kept in the window is not marked doubled: ' + J(A[13]));
  }
  return e;
}
// ---- [9] O1300 (a team run that says it ended short): the answer of elpRunLineEnd replaced ----
function sShort(mLine) {
  const e = [];
  for (const [mark, paid] of [[false, false], [true, true], [undefined, true]]) {
    const w = givenUp(mLine, { n: 17 }), A = runOf(mLine, w.st, w.p, 501);
    const lp0 = C(mLine, w.st, w.p).lp;
    mLine.ratingHistUpsert(w.st, w.p, 'solo', 0, 501, w.tA, w.pass1 + HR, F, w.seed, V8);
    globalThis.__o1286LineEnd = mark;
    try { mLine.elpSettleAll(w.st, 0, w.pass1 + HR + MIN); } finally { delete globalThis.__o1286LineEnd; }
    if ((C(mLine, w.st, w.p).lp > lp0) !== paid) e.push('marked ' + mark + ': paid ' + (C(mLine, w.st, w.p).lp - lp0) + ', want ' + (paid ? 'paid' : 'nothing'));
    void A;
  }
  return e;
}
const LINE_FN = '\nfunction elpRunLineEnd(r) { return globalThis.__o1286LineEnd; }\n';
// [9b] the same on the job's own reading (O1300 landed 12-19: r[7] bits 32 / 64 from the final segment's lv.end): no stub
function sShortReal(m) {
  const e = [];
  if (typeof m.ratingHistUpsert !== 'function') return ['ratingHistUpsert not exported'];
  for (const [end, paid] of [[false, false], [true, true], [undefined, true]]) {
    const w = givenUp(m, { n: 17 }), lp0 = C(m, w.st, w.p).lp;
    m.ratingHistUpsert(w.st, w.p, 'solo', 0, 501, w.tA, w.pass1 + HR, F, w.seed, end === undefined ? V8 : Object.assign({}, V8, { end }));
    const A = runOf(m, w.st, w.p, 501), bits = ((A && A[7]) | 0) & 96;
    if (bits !== (end === undefined ? 0 : end ? 96 : 32)) e.push('end ' + end + ': r[7] bits ' + bits);
    m.elpSettleAll(w.st, 0, w.pass1 + HR + MIN);
    if ((C(m, w.st, w.p).lp > lp0) !== paid) e.push('end ' + end + ': paid ' + (C(m, w.st, w.p).lp - lp0) + ', want ' + (paid ? 'paid' : 'nothing'));
  }
  return e;
}

// ---- run ----
const base = load(SRC);
const withLine = load(SRC + LINE_FN);
const all = (m) => ({ main: sMain(m), smaller: sSmaller(m), never: sNeverPast(m), exact: sExact(m), gate: sGate(m), edges: sEdges(m), season: sSeason(m), rush: sRush(m), paid: sPaid(m) });
console.log('-- [1]-[8] on the job as it is --');
const R0 = all(base);
T('[1] main line: given up as a miss, the final on its line pays min(pass, shadow) once; the newer run does not move', R0.main.length === 0, R0.main.join(' | '));
T('[2] the smaller of the pass difference and the shadow', R0.smaller.length === 0, R0.smaller.join(' | '));
T('[3] never more than the cell allows (min of the pass difference and the shadow), never down (24 random worlds, 0-4 later runs)', R0.never.length === 0, R0.never.join(' | '));
console.log('  note  [3] worlds that end above "passed when it settled" (a later run the lowered level let pass; the user\'s rule keeps it): ' + sNeverPast.above.length + '/24' + (sNeverPast.above.length ? ', most +' + Math.max.apply(null, sNeverPast.above.map((x) => x[1])) : ''));
T('[4] only the final, only exactly on a kept target (save point on it / between / deeper / settled after the final)', R0.exact.length === 0, R0.exact.join(' | '));
T('[5] the gate: once in 7 days, the gated one logged with what it would pay', R0.gate.length === 0, R0.gate.join(' | '));
T('[6] edges: gone / placement taken back / run convicted / placement run deeper / two open runs', R0.edges.length === 0, R0.edges.join(' | '));
T('[7] seasons: the next season never judges the last one\'s cells', R0.season.length === 0, R0.season.join(' | '));
T('[8] the closing rush: the single amount + the screen named; a cell kept in the window is doubled already', R0.rush.length === 0, R0.rush.join(' | '));
T('[12] paid by hand already (d at its pass, or past it): the rejudge moves nothing, says nothing-owed, takes no gate', R0.paid.length === 0, R0.paid.join(' | '));
console.log('-- [9] O1300 --');
const R9 = sShort(withLine);
T('[9] a team run marked short is not paid; marked full / unmarked is', R9.length === 0, R9.join(' | '));
const R9b = sShortReal(base);
T('[9b] the same on the job\'s own elpRunLineEnd (final segment lv.end -> r[7] bits 32 / 64), no stub', R9b.length === 0, R9b.join(' | '));

console.log('-- [13] the shadow walks with the real settle; [14] gone runs --');
const RC = sClass(hooked(SRC));
const R15 = sPins(base);
T('[15] a placement run keeps no cell; a give-back near the top stops at it (the run records what was paid)', R15.length === 0, R15.join(' | '));
T('[13] CLASS: nvAt from his own points = the points the settle left (duo runs with every end mark, random solo players, catch-up off and on)', RC.length === 0, RC.join(' | '));
for (const [name, fn] of [['[13] a team run with every end mark: the shadow stands where the same settle from its points would', sWalkTeam], ['[13] a later run took the promotion step: the shadow\'s difference is paid, not the pass\'s', sStepTaken], ['[14] gone + its final says it ended short: not paid; ended at the line / no mark: paid', sGoneShort], ['[14] gone: the closing rush goes by when the run ended, not by when it is judged', sGoneRush]]) { const r = fn(base); T(name, r.length === 0, r.join(' | ')); }

// ---- [10] static ----
console.log('-- [10] static --');
{
  const fnSrc = (name) => { const i = SRC.indexOf('function ' + name + '('); if (i < 0) return ''; const j = SRC.indexOf('\nfunction ', i + 10); return SRC.slice(i, j < 0 ? undefined : j); };
  const settles = [...SRC.matchAll(/function (elpSettleRunLv(\d+))\(/g)].filter((x) => Number(x[2]) >= 8).map((x) => x[1]);
  T('[10] every version 8+ settle keeps the cell (r[13]) and walks the shadows (elpRejOpens)', settles.length >= 1 && settles.every((n) => /r\[13\] = /.test(fnSrc(n)) && /elpRejOpens\(st, p, s\)/.test(fnSrc(n))), J(settles));
  const clears = SRC.split('\n').filter((l) => /if \(r\[3\] === 2\) r\[4\] = 0;/.test(l));
  T('[10] every clear of the settled runs\' points sits right after a drop of their cells', clears.length >= 1 && clears.every((l) => { const i = SRC.split('\n').indexOf(l); return /r\.splice\(13\)/.test(SRC.split('\n')[i - 1]) && /g\.splice\(4\)/.test(SRC.split('\n')[i - 1]); }), clears.length + ' clear(s)');
  T('[10] the main pass logs every judged run, its rush warning and the placement runs, and a judged run is a state change', /for \(const e of rj\) \{/.test(SRC) && /closing rush, ended on its line inside it/.test(SRC) && /placement run ' \+ \(n\[2\] >>> 0\)/.test(SRC) && /if \(rj\.length\) ch = true;/.test(SRC));
  T('[10] the rejudge never runs in the guard\'s copies (opt.picks)', /if \(!\(opt && opt\.picks !== undefined\)\) \{\n    const seen = new Set\(\);/.test(SRC));
}

// ---- [11] mutations ----
console.log('-- [11] mutations --');
function redBy(label, reps, check) {
  let src = SRC;
  for (const [a, b] of reps) { if (src.indexOf(a) < 0) { T(label + ': mutation anchor missing: ' + a.slice(0, 90), false); return false; } src = src.split(a).join(b); }
  try { return check(load(src)).length > 0; } catch (err) { console.log('  FAULT ' + label + ': ' + err); return false; }   // a copy that does not load / a check that throws is no catch
}
const M = [
  ['no rejudge at all', [['if (elpRejOpens(st, p, s).length) for (const e of elpRejudge(st, p, s, nowMs)) rej.push(e);', '']], sMain],
  ['the pass difference alone', [['giveOf = (e) => Math.min((e[1] | 0) - was, e[2] | 0)', 'giveOf = (e) => ((e[1] | 0) - was)']], sSmaller],
  ['the shadow alone', [['giveOf = (e) => Math.min((e[1] | 0) - was, e[2] | 0)', 'giveOf = (e) => (e[2] | 0)']], sSmaller],
  ['any kept target at or under the end', [['x.cell.filter((e) => (e[0] | 0) === D)', 'x.cell.filter((e) => (e[0] | 0) <= D)']], sExact],
  ['no wait for the final segment', [['if (!fin) continue;', 'if (false) continue;'], ['const D = r ? (r[1] | 0) : (g[5] | 0)', 'const D = r ? (r[1] | 0) : (g[5] | 0) || 0']], sExact],
  ['no gate', [["else if (c.rj && nowMs - Number(c.rj) < REJ_GATE_MS) e0.why = 'gated';", '']], sGate],
  ['the cell does not follow into gone', [['if (g[3] === 2 && Array.isArray(g[13])) h.gone[h.gone.length - 1].push(g[13], (g[7] | 0) & 1 ? (g[1] | 0) : 0);', '']], sEdges],
  ['the final of a gone run not noted', [['if (!((g[5] | 0) > 0)) { g[5] = Math.max(1, depth); g[6] = end; g[7] = nowMs; }', '']], sEdges],
  ['a placement taken back keeps the cells', [['for (const e of elpFamEntries(st, p, seasonId)) { for (const r of e.h.runs) if (r[3] === 2) r.splice(13); for (const g of (e.h.gone || [])) if (Array.isArray(g) && g[3]) g.splice(4); }', '']], sEdges],
  ['the deeper placement run not named', [['elpRejNotePlacing(p, fam, r, lv0[0]);', '']], sEdges],
  ['the other open run keeps its shadow', [['for (const e of y.cell) e[2] = Math.max(0, (e[2] | 0) - e0.give);', ';']], sEdges],
  ['doubled in the rush (the entry not marked)', [['e0.rush = { shown, paid: e0.give };', '']], sRush],
  ['the cell keeps no rush', [['rd.L | 0, rd.x.Lm | 0, rushR8]', 'rd.L | 0, rd.x.Lm | 0, 1]']], sRush],
  ['nothing owed still paid', [["if (give <= 0) e0.why = 'nothing-owed';", "if (false) ;"]], sPaid],
  ['a cell kept after the final', [['if (wasPlaced8 && !((r[7] | 0) & 1)) {', 'if (wasPlaced8) {']], sExact],
  ['a placement run keeps a cell', [['if (wasPlaced8 && !((r[7] | 0) & 1)) {', 'if (!((r[7] | 0) & 1)) {']], sPins],
  ['the give-back not stopped at the top', [['e0.give = Math.min(LP_MAX, (c.lp | 0) + give) - (c.lp | 0);', 'e0.give = give;']], sPins],
];
const WALK = "  opens.forEach((o, i) => o.cell.forEach((e, j) => { e[2] = shadows[i][j] - (c.lp | 0); }));\n", MARK = 'resumed8, valX, team ? elpRunLineEnd(r) : null).pick';
M.push(['the shadow not walked at all (end to end)', [[WALK, '']], sStepTaken], ['the shadow not walked at all (the team runs)', [[WALK, '']], sWalkTeam],
  ['the end mark left out of the shadow\'s settle', [[MARK, 'resumed8, valX).pick']], sWalkTeam],
  ['the gate a day short', [['const REJ_GATE_MS = 7 * 24 * 3600000;', 'const REJ_GATE_MS = 6 * 24 * 3600000;']], sGate], ['the gate closed at 7 days sharp', [['nowMs - Number(c.rj) < REJ_GATE_MS', 'nowMs - Number(c.rj) <= REJ_GATE_MS']], sGate],
  ['a gated run keeps its cell', [['    elpRejDrop(x);\n', "    if (e0.why !== 'gated') elpRejDrop(x);\n"]], sGate],
  ['a gone run forgets how it ended', [[' g[6] = end;', '']], sGoneShort], ['a gone run judged by the clock of the pass', [['(Number(g[7]) || nowMs)', 'nowMs']], sGoneRush]);
T('[11] mutation "the end mark left out of the shadow\'s settle" turns the class check red', SRC.split(MARK).length === 2 && sClass(hooked(SRC.split(MARK).join('resumed8, valX).pick'))).length > 0);
T('[11] mutation "the shadow\'s settle forgets the catch-up" turns the class check red', (() => { const a = 'if (CATCH_ON && (force || depth >= pk.t)'; return SRC.split(a).length === 2 && sClass(hooked(SRC.split(a).join('if (false && (force || depth >= pk.t)'))).length > 0; })());
for (const [name, reps, fn] of M) T('[11] mutation "' + name + '" turns its check red', redBy(name, reps, fn));
T('[11] mutation "O1300 ignored" turns [9b] red (the job\'s own reading)', (() => { const a = "else if (lineEnd === false) e0.why = 'ended-short';"; if (SRC.indexOf(a) < 0) return false; return sShortReal(load(SRC.split(a).join(''))).length > 0; })());
T('[11] mutation "O1300 ignored" turns [9] red', (() => { const a = "else if (lineEnd === false) e0.why = 'ended-short';"; if (SRC.indexOf(a) < 0) return false; return sShort(load(SRC.split(a).join('') + LINE_FN)).length > 0; })());

console.log(failN ? 'FAIL (elp-rejudge) ' + failN : 'PASS (elp-rejudge)');
process.exit(failN ? 1 : 0);
