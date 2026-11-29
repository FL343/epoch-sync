'use strict';
// ============================================================
// elp-level-rewalk.js -- Q451 (cloud audit 2026-11-26, M1076 question 2): a late segment's depth on a run settled already, on the REAL
//   ratingHistUpsert / elpSettleAll / elpQ451Lift / ratingHistRemove. Before Q451 the raise moved the depth only: the run's points and
//   the level chain it stepped stayed those of the shallower depth (a placement miss floored at that depth x 1.15). Now the chain
//   walked again at the new depth is kept as an EXTRA reading of the family (c.lvx / c.lvx8): it enters the verdict / points and a
//   placement's seed, never the carry, the set, the row's level or the runs' states.
//   [1] a version 7 placement run idle-settled at depth 5 (target 7) and raised to 6 by its late final segment, then two placement
//       runs: every state the job carries and every run's points stay those of the twin never raised; the seed is the one of the
//       twin whose run settled at 6 from the start (above the never-raised twin's); the extra walks on run by run
//   [2] a version 7 points run (placed) idle-settled short of its target, raised to it: its points stay; the extra = run 1 stepped
//       again at its line; the next run ending at the line his client showed scores the twin's (the extra reads its own, deeper line:
//       a miss there), the next run reaching the extra's own line scores the extra's pass there (more); the states stay
//   [3] the final segment's USER_QUIT after an idle settle (same depth): R1's level as the extra (nothing else moves)
//   [4] version 8: [1] on the version 8 rules (a miss floored past the grow phase); a version 7 extra read onto version 8 at the
//       family's first version 8 run exactly as the job reads the version 7 level (elpLevelInit8 under its lines and depth cap); that
//       run at his client's line scores the twin's, at the extra's own line more
//   [5] never worse (brute force: versions 7 / 8, placed / placing, own level / a duo team, misses / passes / quits / deaths): a settle
//       with extras against its twin without -- every state the job carries the same, the points and the seed at least the twin's
//       (and above it somewhere), the team mate's settle and the team entry the same to the byte
//   [6] the lift (once a season): runs the job raised before Q451, later runs settled on -- each chain walked from its first raised
//       run through the later ones, each on the walked level's own line (an independent walk here; the same as the twin settled at the
//       raised depth from the start), nothing else moves, a second lift adds nothing, a chain the set covers gains nothing, a player
//       with no raised run gains nothing; the upkeep calls it once a season after O1015's
//   [7] a conviction's replay drops the family's extras (version 7: lvx; version 8: lvx8, the version 7 ones stay)
//   [8] never above the chain of the depth he played (a grid of later depths, versions 7 / 8): the seed at most the higher of the
//       twin never raised and the twin settled deep from the start (above the never-raised one somewhere), the extra the deep twin's
//       level wherever one is kept; the lines an extra reads (its own; a team run each team line, raised to its own where deeper)
//   [9] mutations: each check above turns red on the matching break
// ============================================================
const path = require('path'), fs = require('fs'), os = require('os');
for (const k of ['ELP_PUB_VER', 'ELP_CUTOVER_MS', 'ELP_DEV_VER', 'ELP_IDLE_MS', 'PT_MODE', 'SEASON_NOW', 'COUCH_DUO']) delete process.env[k];
process.env.STATE_SALT = 's';
const ROOT = path.join(__dirname, '..');
const v = require(path.join(ROOT, 'validate.js'));
const attest = require(path.join(ROOT, 'attest.js'));
const PP = require(path.join(ROOT, 'points-plan.js'));
const SRC = fs.readFileSync(path.join(ROOT, 'validate.js'), 'utf8');

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const J = (x) => JSON.stringify(x);
const F = attest.SEG_FINAL, MIN = 60000, T0 = 1764000000000;
const SID = (n) => '7656119800' + String(n).padStart(7, '0');
const P = (m, n) => m.pid(SID(n));
const C = (st, p) => st.hist[v.elpAllKey(p, 0)];
const H = (st, p, fam) => st.hist[v.ratingHistKey(p, fam || 'solo', 0)];
const runOf = (st, p, id, fam) => ((H(st, p, fam) || { runs: [] }).runs).find((q) => (q[0] >>> 0) === (id >>> 0));
const S = (L, Lm, s, last, run) => ({ L, Lm, s, last, run });
const V7 = { v7: true, quit: false }, V7Q = { v7: true, quit: true }, V8 = { v7: false, quit: false, v8: true };
const IDLE = () => v.RATING.IDLE_MS;
const seedOff = (off) => { for (let s = 1; s < 5000; s++) if (PP.targetOffset(s) === off) return s; throw new Error('no seed with offset ' + off); };
const stateOf = (a) => (Array.isArray(a) ? S(a[0], a[1], a[2], a[3], a[4]) : null);
// the fields the extras may never move: the levels, the sets, every run's settle cells and states
const frozen = (st, p, fam) => J({ c: (({ lv, lvs, lv8, lvs8, placed, seedRun }) => ({ lv, lvs, lv8, lvs8, placed, seedRun }))(C(st, p) || {}), runs: ((H(st, p, fam) || {}).runs || []).map((r) => [r[0], r[3], r[10], r[11], r[12]]) });
const pts = (st, p, fam) => J({ lp: (C(st, p) || {}).lp, runs: ((H(st, p, fam) || {}).runs || []).map((r) => [r[0], r[4], r[5]]) });
function seg(m, st, p, fam, rid, depth, at, flags, seed, lv) { m.ratingHistUpsert(st, p, fam, 0, rid, depth, at, flags, seed, lv); }

// ---- [1] a version 7 placement run raised from 5 to 6 ----
// mode: 'raise' (idle settle at 5, the late final segment at 6), 'shallow' (never raised), 'deep' (idle settle at 6)
function place7(m, mode, o) {
  o = o || {};
  const st = { hist: {} }, p = P(m, 1), t0 = T0, s1 = seedOff(1), s2 = seedOff(0), s3 = seedOff(-1), lv = o.lv || V7, fam = o.fam || 'solo';
  seg(m, st, p, fam, 9101, mode === 'deep' ? 6 : 5, t0, 0, s1, lv);   // a checkpoint segment, then the client goes quiet
  m.elpSettleAll(st, 0, t0 + IDLE() + MIN);                              // the idle settle at its depth
  if (mode === 'raise') seg(m, st, p, fam, 9101, 6, t0 + IDLE() + 2 * MIN, F, s1, lv);   // its final segment comes late
  const after1 = J(C(st, p).lvx || null);
  for (const [k, rid, sd] of [[0, 9102, s2], [1, 9103, s3]]) {
    const at = t0 + IDLE() + (10 + 10 * k) * MIN;
    seg(m, st, p, fam, rid, o.deepDepth || 40, at, F, sd, lv); m.elpSettleAll(st, 0, at + MIN);   // past every target: passes
  }
  return { st, p, fam, after1 };
}
function sPlace7(m) {
  const e = [], A = place7(m, 'raise'), B = place7(m, 'shallow'), Cw = place7(m, 'deep');
  const r1 = runOf(B.st, B.p, 9101);
  if (!r1 || r1[3] !== 2 || (r1[5] | 0) < 7 || J(r1[11].slice(0, 2)) !== J([575, 575])) return ['the world is not a real test: run 1 ' + J(r1 && [r1.slice(0, 6), r1[10], r1[11]])];
  if (A.after1 !== J({ solo: [S(690, 690, PP.ELP7.S_START, -1, 0)] })) e.push('the raise to 6 kept ' + A.after1 + ', not the miss floored at 6 x 1.15 (690)');
  if (frozen(A.st, A.p) !== frozen(B.st, B.p)) e.push('a state the job carries moved: ' + frozen(A.st, A.p).slice(0, 300) + ' vs ' + frozen(B.st, B.p).slice(0, 300));
  const rA = A.st.hist[v.ratingHistKey(A.p, 'solo', 0)].runs, rB = B.st.hist[v.ratingHistKey(B.p, 'solo', 0)].runs;
  if (J(rA.slice(0, 2).map((r) => [r[4], r[5]])) !== J(rB.slice(0, 2).map((r) => [r[4], r[5]]))) e.push('a placement run\'s cells moved ' + J([rA, rB].map((x) => x.map((r) => [r[4], r[5]]))));
  const lpA = C(A.st, A.p).lp, lpB = C(B.st, B.p).lp, lpC = C(Cw.st, Cw.p).lp;
  if (!(C(A.st, A.p).placed && C(B.st, B.p).placed && C(Cw.st, Cw.p).placed)) e.push('a twin did not place ' + J([lpA, lpB, lpC]));
  if (!(lpC > lpB)) e.push('the world is not a real test: the deep twin seeds ' + lpC + ', the shallow ' + lpB);
  if (lpA !== lpC) e.push('the raised run\'s seed ' + lpA + ' != the twin settled at 6 from the start ' + lpC + ' (never raised: ' + lpB + ')');
  const xC = C(Cw.st, Cw.p).lv.solo, xA = (C(A.st, A.p).lvx || {}).solo;
  if (!Array.isArray(xA) || J(xA[0]) !== J(xC)) e.push('the extra after the placement ' + J(xA) + ' != the deep twin\'s level ' + J(xC));
  return e;
}

// ---- [2] a version 7 points run raised to its target ----
function holder(m, n, o) {
  o = o || {};
  const st = { hist: {} }, p = P(m, n), t0 = T0 + 1000 * n * MIN, fam = o.fam || 'solo', ds = o.ds || [12, 11, 13];
  const runs = ds.map((d, i) => [80000 + 100 * n + i, d, t0 + i * MIN, 2, 0, d, t0 + i * MIN, 1 | m.ELP_R_V7, 40000 + 100 * n + i]);
  st.hist[m.ratingHistKey(p, fam, 0)] = { best: [0, 0], runs, old: [], t: t0 };
  st.hist[m.elpAllKey(p, 0)] = { lp: o.lp || 3200, placed: 1, seedRun: [fam, runs[0][0]], n: ds.length, ring: [], t: t0, lv: { [fam]: o.x || S(3000, 2950, 3, 1, 2) }, ...(o.lv8 ? { lv8: { [fam]: o.lv8 } } : {}) };
  return { st, p, t0, at: t0 + 30 * MIN, fam };
}
function points7(m, raise, o) {
  o = o || {};
  const x0 = S(1300, 1250, 3, 1, 2), w = holder(m, 2, { lp: 2200, x: x0 }), s1 = seedOff(0), t1 = PP.elpTargetOfL(x0.L, s1);   // gold: the miss's level reads his tier, the pass's the next (no swing cap)
  seg(m, w.st, w.p, 'solo', 9201, t1 - 3, w.at, 0, s1, V7);   // a checkpoint short of its line, the client quiet
  m.elpSettleAll(w.st, 0, w.at + IDLE() + MIN);                // the idle settle: a miss
  const mid = { pts: pts(w.st, w.p), lv: J(C(w.st, w.p).lv) };
  if (raise) seg(m, w.st, w.p, 'solo', 9201, t1, w.at + IDLE() + 2 * MIN, F, s1, o.quitLate ? V7Q : V7);
  if (o.quitOnly) seg(m, w.st, w.p, 'solo', 9201, t1 - 3, w.at + IDLE() + 2 * MIN, F, s1, V7Q);
  const xb = C(w.st, w.p).lv.solo, s2 = seedOff(1), t2 = PP.elpTargetOfL(xb.L, s2);   // his client shows the job's level's line
  if (!o.stop) { seg(m, w.st, w.p, 'solo', 9202, o.d2 != null ? o.d2 : t2, w.at + IDLE() + 20 * MIN, F, s2, V7); m.elpSettleAll(w.st, 0, w.at + IDLE() + 21 * MIN); }
  return { ...w, mid, t1, t2, s2 };
}
function sPoints7(m) {
  const e = [];
  const P0 = points7(m, true, { stop: true }), ra0 = runOf(P0.st, P0.p, 9201);
  const want = PP.elpLevelStep(stateOf(ra0[10]), { pass: true, depth: P0.t1, T: ra0[10][6], quit: false, placing: -1 });
  if (J((C(P0.st, P0.p).lvx || {}).solo || []) !== J([want])) e.push('the raise kept ' + J(C(P0.st, P0.p).lvx) + ', not run 1 stepped again at its line ' + J(want));
  const tX = PP.elpTargetOfL(want.L, P0.s2);
  if (!(tX > P0.t2)) return e.concat(['the world is not a real test: the extra\'s line ' + tX + ' is not past his client\'s ' + P0.t2]);
  // (a) the next run ends at his client's line
  const A = points7(m, true), B = points7(m, false);
  const ra = runOf(A.st, A.p, 9201), rb = runOf(B.st, B.p, 9201);
  if (!rb || !((rb[5] | 0) > (rb[1] | 0))) return e.concat(['the world is not a real test: the idle settle passed ' + J(rb && rb.slice(0, 6))]);
  if (J([ra[4], ra[5]]) !== J([rb[4], rb[5]])) e.push('the raised run\'s points moved ' + J([ra.slice(0, 6), rb.slice(0, 6)]));
  if (frozen(A.st, A.p) !== frozen(B.st, B.p)) e.push('a state the job carries moved ' + frozen(A.st, A.p).slice(0, 300) + ' vs ' + frozen(B.st, B.p).slice(0, 300));
  const n2a = runOf(A.st, A.p, 9202), n2b = runOf(B.st, B.p, 9202);
  if (!n2a || n2a[3] !== 2 || !n2b || n2b[3] !== 2) return e.concat(['run 2 did not settle']);
  if ((n2b[5] | 0) !== A.t2 || (n2a[5] | 0) !== A.t2) e.push('run 2 ended at its line ' + A.t2 + ': judged against ' + J([n2a[5], n2b[5]]));
  if ((n2a[4] | 0) !== (n2b[4] | 0)) e.push('run 2 at his client\'s line ' + A.t2 + ' scored ' + n2a[4] + ' with the extra, the twin ' + n2b[4] + ' (the extra judged on the easier line his lower level showed)');
  // (b) the next run reaches the extra's own line
  const Ad = points7(m, true, { d2: tX }), Bd = points7(m, false, { d2: tX });
  const m2a = runOf(Ad.st, Ad.p, 9202), m2b = runOf(Bd.st, Bd.p, 9202);
  if (!m2a || m2a[3] !== 2 || !m2b || m2b[3] !== 2) return e.concat(['run 2 at the extra\'s line did not settle']);
  if (frozen(Ad.st, Ad.p) !== frozen(Bd.st, Bd.p)) e.push('a state the job carries moved at the extra\'s line');
  const sl = PP.endlessSettleLv((C(Bd.st, Bd.p).lp | 0) - (m2b[4] | 0), true, want.Lm, v.elpLinesByFam(Ad.st, 0, Ad.at, 7).solo, PP.targetOffset(P0.s2), 'solo', PP.elpLineOfL(want.L));
  if (!((m2a[4] | 0) > (m2b[4] | 0)) || (m2a[4] | 0) !== sl.d) e.push('run 2 at the extra\'s own line ' + tX + ' scored ' + m2a[4] + ' (the twin ' + m2b[4] + '), not the extra\'s pass there ' + sl.d);
  if (!((C(Ad.st, Ad.p).lvx || {}).solo || []).length) e.push('no extra after run 2');
  return e;
}
// ---- [3] the final segment's quit after the idle settle ----
function sQuit(m) {
  const e = [], A = points7(m, false, { quitOnly: true, stop: true }), B = points7(m, false, { stop: true });
  const ra = runOf(A.st, A.p, 9201);
  if (!((ra[7] | 0) & m.ELP_R_QUIT)) return ['the world is not a real test: the quit bit did not come ' + J(ra.slice(0, 8))];
  if (frozen(A.st, A.p) !== frozen(B.st, B.p) || pts(A.st, A.p) !== pts(B.st, B.p)) e.push('the late quit moved a state or a point');
  const want = PP.elpLevelStep(stateOf(ra[10]), { pass: false, depth: ra[1] | 0, T: ra[10][6], quit: true, placing: -1 });
  const xs = (C(A.st, A.p).lvx || {}).solo || [];
  if (J(xs) !== J([want])) e.push('the late quit kept ' + J(xs) + ', not R1\'s level ' + J(want));
  if (C(B.st, B.p).lvx) e.push('no quit, no raise: an extra all the same ' + J(C(B.st, B.p).lvx));
  return e;
}

// ---- [4] version 8 ----
function place8(m, mode) {
  const st = { hist: {} }, p = P(m, 4), t0 = T0, s1 = seedOff(2), s2 = seedOff(0), s3 = seedOff(-1);
  seg(m, st, p, 'solo', 9401, mode === 'deep' ? 24 : 22, t0, 0, s1, V8);
  m.elpSettleAll(st, 0, t0 + IDLE() + MIN);
  if (mode === 'raise') seg(m, st, p, 'solo', 9401, 24, t0 + IDLE() + 2 * MIN, F, s1, V8);
  for (const [k, rid, sd, d] of [[0, 9402, s2, 60], [1, 9403, s3, 20]]) { const at = t0 + IDLE() + (10 + 10 * k) * MIN; seg(m, st, p, 'solo', rid, d, at, F, sd, V8); m.elpSettleAll(st, 0, at + MIN); }   // a pass, then a miss (under the seed cap)
  return { st, p };
}
function sV8(m) {
  const e = [], A = place8(m, 'raise'), B = place8(m, 'shallow'), Cw = place8(m, 'deep');
  const r1 = runOf(B.st, B.p, 9401);
  if (!r1 || r1[3] !== 2 || (r1[5] | 0) < 25 || !(r1[11][0] > 2000)) return ['the world is not a real test: run 1 ' + J(r1 && [r1.slice(0, 6), r1[10], r1[11]])];
  if (frozen(A.st, A.p) !== frozen(B.st, B.p)) e.push('a version 8 state moved ' + frozen(A.st, A.p).slice(0, 300));
  const lpA = C(A.st, A.p).lp, lpB = C(B.st, B.p).lp, lpC = C(Cw.st, Cw.p).lp;
  if (!(lpC > lpB)) e.push('the world is not a real test: the version 8 twins seed ' + J([lpB, lpC]));
  if (lpA !== lpC) e.push('version 8: the raised run\'s seed ' + lpA + ' != the deep twin\'s ' + lpC + ' (never raised ' + lpB + ')');
  if (C(A.st, A.p).lvx || !((C(A.st, A.p).lvx8 || {}).solo || []).length) e.push('version 8 extras not on lvx8 ' + J([C(A.st, A.p).lvx, C(A.st, A.p).lvx8]));
  // a version 7 extra at the family's first version 8 run
  const x7 = S(1500, 1450, 3, 1, 1), hi = S(2600, 2500, 3, 1, 1), mk = (withX) => {
    const w = holder(m, 5, { x: x7, ds: [30, 28, 32] }), c = C(w.st, w.p);   // deep runs: the depth cap leaves both readings their own
    if (withX) c.lvx = { solo: [hi] };
    return w;
  };
  const wa = mk(true), wb = mk(false), at = wa.at, r = [9501, 0, at, 0, 0, 0, at, 1 | m.ELP_R_V8, 7];
  const ctx = { order: new Map(), h0: new Map(), oldUntil: m.elpOldUntil(wa.st) };
  const got = m.elpLvExtra8Before(wa.st, wa.p, C(wa.st, wa.p), H(wa.st, wa.p), 'solo', 0, 9501, at, at + MIN, ctx);
  const depths = H(wa.st, wa.p).runs.map((q) => q[1] | 0).reverse(), l7 = v.elpLinesByFam(wa.st, 0, at, 7).solo;
  const want = PP.elpLevelInit8(hi, depths, l7, PP.ELP8.PRIOR.solo);
  if (!got.some((x) => J(x) === J(want))) e.push('the first version 8 run\'s extras ' + J(got) + ' miss the version 7 extra read as the job reads the level ' + J(want));
  if (m.elpLvExtra8Before(wb.st, wb.p, C(wb.st, wb.p), H(wb.st, wb.p), 'solo', 0, 9501, at, at + MIN, ctx).length) e.push('no version 7 extra, extras all the same');
  void r;
  const s8 = seedOff(0), st8 = (w) => m.elpLevelBefore8(w.st, w.p, C(w.st, w.p), H(w.st, w.p), 'solo', 0, runOf(w.st, w.p, 9501), at, at + MIN, ctx);
  const firstV8 = (depthOf) => {   // the family's first version 8 run with and without the version 7 extra, at depthOf(base line, extra line)
    const a = mk(true), b = mk(false);
    for (const w of [a, b]) seg(m, w.st, w.p, 'solo', 9501, 0, at, 0, s8, V8);
    const tb = PP.elpTargetOfL8(st8(b)[0].L, s8), tx = PP.elpTargetOfL8(Math.max.apply(null, got.map((x) => x.L)), s8), d = depthOf(tb, tx);
    for (const w of [a, b]) { seg(m, w.st, w.p, 'solo', 9501, d, at + MIN, F, s8, V8); m.elpSettleAll(w.st, 0, at + 2 * MIN); }
    return { a, b, tb, tx, ra: runOf(a.st, a.p, 9501), rb: runOf(b.st, b.p, 9501) };
  };
  const L1 = firstV8((tb) => tb), L2 = firstV8((tb, tx) => tx);
  if (!(L1.tx > L1.tb)) return e.concat(['the world is not a real test: the extra\'s version 8 line ' + L1.tx + ' is not past his client\'s ' + L1.tb]);
  for (const w of [L1, L2]) if (!w.ra || w.ra[3] !== 2 || !w.rb || w.rb[3] !== 2) return e.concat(['the first version 8 run did not settle']);
  for (const w of [L1, L2]) if (frozen(w.a.st, w.a.p) !== frozen(w.b.st, w.b.p)) e.push('the first version 8 run\'s states moved with a version 7 extra');
  if ((L1.ra[4] | 0) !== (L1.rb[4] | 0)) e.push('the first version 8 run at his client\'s line ' + L1.tb + ' scored ' + L1.ra[4] + ' with the version 7 extra, the twin ' + L1.rb[4]);
  if (!((L2.ra[4] | 0) > (L2.rb[4] | 0))) e.push('the first version 8 run at the extra\'s own line ' + L2.tx + ' scored ' + L2.ra[4] + ' with the version 7 extra, no more than without (' + L2.rb[4] + ')');
  if (!((C(L2.a.st, L2.a.p).lvx8 || {}).solo || []).length || J(C(L2.a.st, L2.a.p).lvx) !== J({ solo: [hi] })) e.push('after the first version 8 run: lvx8 ' + J(C(L2.a.st, L2.a.p).lvx8) + ' lvx ' + J(C(L2.a.st, L2.a.p).lvx));
  return e;
}

// ---- [5] never worse ----
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function rState(R, v8, lo) {
  const E = v8 ? PP.ELP8 : PP.ELP7, L = Math.max(v8 ? 2000 : E.L_MIN, Math.round(lo + R() * (v8 ? 2500 : 3500)));
  const last = Math.floor(R() * 3) - 1;
  return S(L, Math.max(v8 ? 2000 : E.L_MIN, L + Math.round((R() - 0.5) * 600)), E.S_MIN + Math.floor(R() * (E.S_MAX - E.S_MIN + 1)), last, last < 0 ? 0 : 1 + Math.floor(R() * E.RUN_CAP));
}
function world5(m, k, o, withX) {
  const st = { hist: {} }, p = P(m, 100 + k), q = P(m, 600 + k), t0 = T0 + 50 * k * MIN, fam = o.team ? 'duo' : 'solo', rid = 95000 + k;
  const mkEntry = (pp, n, x, xs) => {
    const runs = [12, 11, 13].map((d, i) => [80000 + 7 * k + i + (pp === q ? 3 : 0), d, t0 + i * MIN, 2, 0, d, t0 + i * MIN, 1 | m.ELP_R_V7, 40000 + 7 * k + i]);
    st.hist[m.ratingHistKey(pp, fam, 0)] = { best: [0, 0], runs, old: [], t: t0 };
    const c = st.hist[m.elpAllKey(pp, 0)] = { lp: o.placed ? o.lp : null, placed: o.placed ? 1 : 0, seedRun: o.placed ? [fam, runs[0][0]] : null, n: o.placed ? 3 : n, ring: [], t: t0 };
    if (o.v8) { c.lv = { [fam]: S(1500, 1500, 2, -1, 0) }; c.lv8 = { [fam]: x }; if (xs) c.lvx8 = { [fam]: xs }; } else { c.lv = { [fam]: x }; if (xs) c.lvx = { [fam]: xs }; }
  };
  mkEntry(p, o.n, o.x, withX ? o.xs : null);
  if (o.team) mkEntry(q, o.n, o.xq, null);
  const at = t0 + 30 * MIN, lv = o.v8 ? V8 : (o.quit ? V7Q : V7), lvT = { v7: !o.v8, quit: false, v8: !!o.v8 };
  if (o.team) { m.elpTeamNote(st, rid, [p, q], fam, 0, at); for (const pp of [p, q]) seg(m, st, pp, fam, rid, o.depth, at, F, o.seed, lvT); }
  else seg(m, st, p, fam, rid, o.depth, at, F, o.seed, o.v8 ? { v7: false, quit: !!o.quit, v8: true } : lv);
  m.elpSettleAll(st, 0, at + MIN);
  return { st, p, q, fam, rid };
}
function sNever(m) {
  const e = [], R = rng(451);
  let n = 0, better = 0, betterSeed = 0, teams = 0;
  for (let k = 0; k < 240 && e.length < 4; k++) {
    const v8 = k % 2 === 1, team = (k >> 1) % 3 === 2, placed = (k >> 2) % 3 !== 0, nPl = Math.floor(R() * 3);
    const x = rState(R, v8, v8 ? 2000 : 400), xq = rState(R, v8, v8 ? 2000 : 400);
    const xs = []; for (let i = 0, nx = 1 + Math.floor(R() * 3); i < nx; i++) { const y = rState(R, v8, (v8 ? 2000 : 400)); xs.push(R() < 0.7 ? S(x.L + 50 + Math.round(R() * 900), x.Lm + Math.round(R() * 900), y.s, y.last, y.run) : y); }
    const seed = 1 + Math.floor(R() * 4000), line = team ? Math.max(x.L, xq.L) : x.L, tb = v8 ? PP.elpTargetOfL8(line, seed) : PP.elpTargetOfL(line, seed);
    const depth = Math.max(0, [tb - 2, tb - 1, tb, tb, tb + 1, 0][Math.floor(R() * 6)]), quit = !team && R() < 0.15;
    const o = { v8, team, placed, n: nPl, lp: 400 + Math.floor(R() * 4000), x, xq, xs, seed, depth, quit };
    let A, B;
    try { A = world5(m, k, o, true); B = world5(m, k, o, false); } catch (err) { e.push('case ' + k + ' threw ' + err.message); continue; }
    const ra = runOf(A.st, A.p, A.rid, A.fam), rb = runOf(B.st, B.p, B.rid, B.fam);
    if (!ra || ra[3] !== 2 || !rb || rb[3] !== 2) { e.push('case ' + k + ' did not settle ' + J(o)); continue; }
    n++; if (team) teams++;
    if (frozen(A.st, A.p, A.fam) !== frozen(B.st, B.p, B.fam)) e.push('case ' + k + ' ' + J({ v8, team, placed, depth, tb }) + ': a state the job carries moved ' + frozen(A.st, A.p, A.fam).slice(0, 240) + ' vs ' + frozen(B.st, B.p, B.fam).slice(0, 240));
    const ca = C(A.st, A.p), cb = C(B.st, B.p);
    if (cb.placed && !(ca.placed && (ca.lp | 0) >= (cb.lp | 0))) e.push('case ' + k + ' ' + J({ v8, team, placed, depth, tb }) + ': points ' + ca.lp + ' < without ' + cb.lp);
    if ((ca.lp | 0) > (cb.lp | 0)) { if (placed) better++; else betterSeed++; }
    if (team) {
      if (J([C(A.st, A.q), H(A.st, A.q, 'duo')]) !== J([C(B.st, B.q), H(B.st, B.q, 'duo')])) e.push('case ' + k + ': the team mate\'s settle moved');
      if (J(A.st.elpTeam) !== J(B.st.elpTeam)) e.push('case ' + k + ': the team entry moved ' + J([A.st.elpTeam, B.st.elpTeam]).slice(0, 300));
    }
  }
  if (n < 200) e.push('only ' + n + ' cases settled');
  if (!better || !betterSeed || !teams) e.push('the brute force is not a real test: ' + better + ' points runs and ' + betterSeed + ' seeds above the twin, ' + teams + ' team cases');
  return e;
}

// ---- [6] the lift ----
// a player of the job before Q451: run 1 idle-settled at 5 (a miss floored at 5), its depth raised to 6 under the settle (the old
//   job's ratingHistUpsert moved r[1] only), runs 2 and 3 passes (the placement), run 4 a points run ending at the line his client
//   showed (a pass there; a miss on the deeper line the walked level reads)
function liftWorld(m, n, raise, d4) {   // raise: true (the old job raised run 1 under its settle), 'deep' (run 1 at 6 from the start)
  const st = { hist: {} }, p = P(m, n), t0 = T0 + 3000 * n * MIN, s = [seedOff(1), seedOff(0), seedOff(-1), seedOff(1)];
  seg(m, st, p, 'solo', 9601, raise === 'deep' ? 6 : 5, t0, 0, s[0], V7); m.elpSettleAll(st, 0, t0 + IDLE() + MIN);
  if (raise === true) runOf(st, p, 9601)[1] = 6;
  for (const [k, rid, d] of [[0, 9602, 40], [1, 9603, 40]]) { const at = t0 + IDLE() + (10 + 10 * k) * MIN; seg(m, st, p, 'solo', rid, d, at, F, s[k + 1], V7); m.elpSettleAll(st, 0, at + MIN); }
  const at4 = t0 + IDLE() + 40 * MIN, t4 = PP.elpTargetOfL(C(st, p).lv.solo.L, s[3]), dd = d4 != null ? d4 : t4;
  seg(m, st, p, 'solo', 9604, dd, at4, F, s[3], V7); m.elpSettleAll(st, 0, at4 + MIN);
  return { st, p, t0, d4: dd };
}
// the chain from run 1 at the depth it holds now (on its recorded target), each later run on the walked level's own line (own) or on
//   the target the job's chain recorded there (!own); independent of the job's helper
function walkHere(st, p, own) {
  let x = null;
  for (const r of H(st, p).runs) {
    if (!r[3] || !Array.isArray(r[10])) continue;
    const T = (!x || !own) ? r[10][6] : PP.elpTargetOfL(x.L, r[8] | 0);
    if (!x) x = stateOf(r[10]);
    x = PP.elpLevelStep(x, { pass: (r[1] | 0) >= T, depth: r[1] | 0, T, quit: !!((r[7] | 0) & 8), placing: r[10][5] });
  }
  return x;
}
function sLift(m) {
  const e = [], A = liftWorld(m, 61, true), B = liftWorld(m, 62, false);
  if (C(A.st, A.p).lvx) return ['the world is not a real test: the raise under the settle walked already'];
  const st = { hist: Object.assign({}, A.st.hist, B.st.hist) };
  const want = walkHere(st, A.p, true), rec = walkHere(st, A.p, false), before = J(st), D = liftWorld(m, 64, 'deep', A.d4);
  const lvA = C(st, A.p).lv.solo;
  if (!want || (lvA.L >= want.L && lvA.Lm >= want.Lm)) return ['the world is not a real test: the walk ' + J(want) + ' is covered by the job\'s level ' + J(lvA)];
  if (J(want) === J(rec)) return ['the world is not a real test: the walk on the recorded targets ends where the walk on its own lines does ' + J(want)];
  if (J(want) !== J(C(D.st, D.p).lv.solo)) e.push('the walk on its own lines ' + J(want) + ' != the level of the twin settled at 6 from the start ' + J(C(D.st, D.p).lv.solo));
  const lf = m.elpQ451Lift(st, 0, A.t0 + IDLE() + 300 * MIN);
  const xs = (C(st, A.p).lvx || {}).solo;
  if (J(xs) !== J([want])) e.push('the lift kept ' + J(xs) + ', not the chain walked from the raised run through the later ones ' + J(want));
  if (lf.players !== 1 || lf.runs !== 1 || lf.adds.length !== 1 || lf.adds[0].rid !== 9601) e.push('the lift reported ' + J(lf));
  if (C(st, B.p).lvx) e.push('a player with no raised run gained ' + J(C(st, B.p).lvx));
  const strip = (s0) => { const c = JSON.parse(s0); for (const k of Object.keys(c.hist)) { delete c.hist[k].lvx; delete c.hist[k].lvx8; } return J(c); };
  if (strip(J(st)) !== strip(before)) e.push('the lift moved something besides the extras');
  const once = J(st), lf2 = m.elpQ451Lift(st, 0, A.t0 + IDLE() + 310 * MIN);
  if (lf2.adds.length || J(st) !== once) e.push('a second lift added ' + J(lf2));
  // a chain the set covers already: nothing kept
  const W = liftWorld(m, 63, true), c = C(W.st, W.p), wv = walkHere(W.st, W.p, true);
  c.lvs.solo = c.lvs.solo.concat([wv]);
  const lf3 = m.elpQ451Lift(W.st, 0, W.t0 + IDLE() + 300 * MIN);
  if (c.lvx || lf3.adds.length) e.push('a chain the set covers gained ' + J([c.lvx, lf3]));
  // the players the user decided otherwise for on 2026-11-26 (ELP_Q451_SKIP): the pass leaves them out, nothing moves; the others still
  const SKIP = ['8a680db9', '96287345', '512c1118', '099a6de8', '0c33cb20', '4059c681', '608ab617', '5b32728a', '08efcd26', '4d86d44b', 'f0c1ee76', '01a7212e', '712ac213', '67042dba', '82dec599'];
  if (J((m.ELP_Q451_SKIP || []).slice().sort()) !== J(SKIP.slice().sort())) e.push('the players left out are ' + J(m.ELP_Q451_SKIP) + ', not the 15 the user decided otherwise for');
  if (lf.skipped !== 0) e.push('the lift left out ' + lf.skipped + ' entries of players not on the list');
  for (const pre of [SKIP[0], SKIP[14]]) {
    const Q = liftWorld(m, 65, true), sk = pre + Q.p.slice(8), stK = { hist: {} }, stN = JSON.parse(J(Q.st));
    for (const k of Object.keys(Q.st.hist)) stK.hist[k.split(Q.p).join(sk)] = JSON.parse(J(Q.st.hist[k]));
    const beforeK = J(stK), lfK = m.elpQ451Lift(stK, 0, Q.t0 + IDLE() + 300 * MIN), lfN = m.elpQ451Lift(stN, 0, Q.t0 + IDLE() + 300 * MIN);
    if (lfN.adds.length !== 1) { e.push('the world is not a real test: the same player off the list gained ' + J(lfN)); break; }
    if (J(stK) !== beforeK || lfK.adds.length || lfK.skipped !== 1) e.push('a player the user decided otherwise for (' + pre + '...) was lifted ' + J(lfK));
  }
  // the upkeep: once a season, after O1015's lift and before the settle
  const iQ = SRC.indexOf('const lf = elpQ451Lift(st, seasonId, nowMs);'), iO = SRC.indexOf('const lf = elpO1015Lift(st, seasonId, nowMs);'), iS = SRC.indexOf('const done = elpSettleAll(st, seasonId, nowMs);');
  if (!(iO > 0 && iQ > iO && iS > iQ) || SRC.indexOf('if (st.elp3 && !(st.elp3.q451 && (st.elp3.q451.season | 0) === (seasonId | 0))) {') < 0 || SRC.indexOf('st.elp3.q451 = { at: nowMs, season: seasonId | 0,') < 0) e.push('the upkeep does not run the Q451 lift once a season between O1015\'s and the settle');
  return e;
}

// ---- [7] a conviction ----
function sConvict(m) {
  const e = [], A = place7(m, 'raise');
  if (!((C(A.st, A.p).lvx || {}).solo || []).length) return ['the world is not a real test: no version 7 extra'];
  m.ratingHistRemove(A.st, A.p, 'solo', 0, 9103);
  if (C(A.st, A.p).lvx) e.push('a version 7 conviction left the extras ' + J(C(A.st, A.p).lvx));
  const B = place8(m, 'raise'), cB = C(B.st, B.p);
  cB.lvx = { solo: [S(900, 900, 2, -1, 0)] };
  if (!((cB.lvx8 || {}).solo || []).length) return e.concat(['the world is not a real test: no version 8 extra']);
  m.ratingHistRemove(B.st, B.p, 'solo', 0, 9403);
  if (cB.lvx8) e.push('a version 8 conviction left the version 8 extras ' + J(cB.lvx8));
  if (J(cB.lvx) !== J({ solo: [S(900, 900, 2, -1, 0)] })) e.push('a version 8 conviction moved the version 7 extras ' + J(cB.lvx));
  return e;
}

// ---- [8] never above the chain of the depth he played ----
function chainWorld(m, mode, ver, d1s, d1d, ds) {   // mode: 'raise' (idle settle at d1s, the late final segment at d1d), 'shallow', 'deep'
  const st = { hist: {} }, p = P(m, 8), t0 = T0, lv = ver === 8 ? V8 : V7, sd = [seedOff(1), seedOff(0), seedOff(-1), seedOff(2)], out = [];
  seg(m, st, p, 'solo', 9801, mode === 'deep' ? d1d : d1s, t0, 0, sd[0], lv);
  m.elpSettleAll(st, 0, t0 + IDLE() + MIN);
  if (mode === 'raise') seg(m, st, p, 'solo', 9801, d1d, t0 + IDLE() + 2 * MIN, F, sd[0], lv);
  const kl = ver === 8 ? 'lv8' : 'lv', kx = ver === 8 ? 'lvx8' : 'lvx';
  for (let k = 0; k < ds.length; k++) {
    const at = t0 + IDLE() + (10 + 10 * k) * MIN; seg(m, st, p, 'solo', 9802 + k, ds[k], at, F, sd[k + 1], lv); m.elpSettleAll(st, 0, at + MIN);
    const c = C(st, p); out.push({ lv: c[kl] && c[kl].solo, lvs: (c[ver === 8 ? 'lvs8' : 'lvs'] || {}).solo || [], lvx: (c[kx] || {}).solo || [], lp: c.lp == null ? null : c.lp | 0, placed: c.placed | 0 });
  }
  return out;
}
function sChain(m) {
  const e = [];
  let n = 0, above = 0, kept = 0;
  for (const [ver, pairs, grid] of [[7, [[5, 8], [3, 5]], [0, 5, 6, 8, 12]], [8, [[18, 22], [22, 24]], [0, 18, 22, 26, 30]]]) {
    for (const [a, b] of pairs) for (const d2 of grid) for (const d3 of grid) for (const d4 of grid) {
      if (e.length > 3) break;
      const ds = [d2, d3, d4], R = chainWorld(m, 'raise', ver, a, b, ds), D = chainWorld(m, 'deep', ver, a, b, ds), B = chainWorld(m, 'shallow', ver, a, b, ds);
      n++;
      const tag = 'v' + ver + ' ' + a + '->' + b + ' then ' + J(ds);
      const k = R.findIndex((x) => x.placed);
      if (k < 0 || D[k].placed !== 1 || B[k].placed !== 1) { e.push(tag + ': the twins did not place together'); continue; }
      if (R[k].lp > Math.max(D[k].lp, B[k].lp)) e.push(tag + ': seed ' + R[k].lp + ' above both the twin never raised (' + B[k].lp + ') and the one settled deep (' + D[k].lp + ')');
      if (R[k].lp > B[k].lp) above++;
      for (let i = 0; i < R.length; i++) {
        const dl = D[i].lv, xs = R[i].lvx;
        if (!dl || !xs.length) continue;
        kept++;
        if (J(xs[0]) !== J(dl) && i <= k) e.push(tag + ' run ' + (i + 2) + ': the own extra (the first of ' + J(xs) + ') is not the deep twin\'s level ' + J(dl));
      }
    }
  }
  if (n < 200 || !above || !kept) e.push('the grid is not a real test: ' + n + ' worlds, ' + above + ' seeds above the never-raised twin, ' + kept + ' extras kept');
  // the lines an extra reads: its own; a team run each team line and each extra's own level, raised to its own where that is deeper
  //   (ln: the line itself, the fallback's)
  const hiX = S(2400, 2350, 3, 1, 2), loX = S(1500, 1500, 2, 0, 1), lo = S(1100, 1080, 3, 1, 2);
  const rdT = m.elpLvExtraReads([hiX], [{ x: lo, L: 1200 }, { x: lo, L: 2800 }, { x: lo, L: 900, verdictOnly: true }], true).map((rd) => [rd.L, rd.ln]).sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
  if (J(rdT) !== J([[2400, 1200], [2400, 2400], [2800, 2800]])) e.push('a team run\'s extra read the lines ' + J(rdT) + ', not each team line and its own level, raised to its own where that is deeper ([2400,1200],[2400,2400],[2800,2800])');
  const rd2 = m.elpLvExtraReads([loX, hiX], [{ x: lo, L: 1200 }], true).filter((rd) => rd.x === loX).map((rd) => [rd.L, rd.ln]).sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
  if (J(rd2) !== J([[1500, 1200], [1500, 1500], [2400, 2400]])) e.push('a team run\'s own extra read the lines ' + J(rd2) + ', not the team line and every extra\'s level ([1500,1200],[1500,1500],[2400,2400])');
  // the pick among the extra readings: those whose target reaches the depth; none: the rule's own (the highest line, the first on a
  //   tie: the family's own extra), judged on that line -- not the extra with the highest level
  const took = (xa, depth) => { const t = []; m.elpLvChooseExtra(xa, depth, false, 0, false, (x) => x, (a) => t.push([a.rd.L, a.rd.ln, a.t]), (L) => L / 100); return t; };
  const tk1 = took([{ rd: { x: loX, L: 1500, ln: 1500, extra: true }, t: 10 }, { rd: { x: hiX, L: 2400, ln: 2400, extra: true }, t: 5 }], 8);
  if (J(tk1) !== J([[1500, 1500, 10]])) e.push('the extra readings kept at depth 8 ' + J(tk1) + ', not only the one whose target reaches it ([1500,1500,10])');
  const tk2 = took([{ rd: { x: hiX, L: 2400, ln: 1200, extra: true }, t: 3 }, { rd: { x: loX, L: 1500, ln: 1500, extra: true }, t: 4 }, { rd: { x: hiX, L: 2400, ln: 1500, extra: true }, t: 5 }], 8);
  if (J(tk2) !== J([[1500, 1500, 15]])) e.push('no extra reading reaching depth 8: the fallback took ' + J(tk2) + ', not the first on the highest line, judged on that line ([1500,1500,15])');
  const rdS = m.elpLvExtraReads([hiX], [{ x: lo, L: 1100 }], false).map((rd) => [rd.L, rd.ln]);
  if (J(rdS) !== J([[2400, 2400]])) e.push('a solo run\'s extra read the lines ' + J(rdS) + ', not its own ([2400,2400])');
  return e;
}
// ---- [8b] the same on a duo team: both members' run 1 raised, then the team's runs (the M1085 pairs' case, review round 1) ----
// v7first: run 1 a version 7 run, the later ones version 8 (the first version 8 run reads the version 7 extra through each line pair)
function duoWorld(m, mode, v7first, d1s, d1d, ds, k0) {
  const st = { hist: {} }, p = P(m, 21), q = P(m, 22), t0 = T0 + 20000 * (k0 | 0) * MIN, sd = [seedOff(1), seedOff(-2), seedOff(-1), seedOff(2)], out = [];
  const team = (rid, depth, at, flags, seed, lv) => { m.elpTeamNote(st, rid, [p, q], 'duo', 0, at); for (const x of [p, q]) seg(m, st, x, 'duo', rid, depth, at, flags, seed, lv); };
  team(9851, mode === 'deep' ? d1d : d1s, t0, 0, sd[0], v7first ? V7 : V8);
  m.elpSettleAll(st, 0, t0 + IDLE() + MIN);
  if (mode === 'raise') for (const x of [p, q]) seg(m, st, x, 'duo', 9851, d1d, t0 + IDLE() + 2 * MIN, F, sd[0], v7first ? V7 : V8);
  for (let k = 0; k < ds.length; k++) {
    const at = t0 + IDLE() + (10 + 10 * k) * MIN; team(9852 + k, ds[k], at, F, sd[k + 1], V8); m.elpSettleAll(st, 0, at + MIN);
    const c = C(st, p); out.push({ lp: c.lp == null ? null : c.lp | 0, placed: c.placed | 0, lvx8: (c.lvx8 || {}).duo || [], lv8: (c.lv8 || {}).duo || null });
  }
  return out;
}
function sChainDuo(m) {
  const e = [];
  let n = 0, above = 0, fell = 0, own = 0, k0 = 0;
  for (const [v7first, pairs, grid] of [[true, [[5, 8], [3, 6]], [0, 15, 20, 25, 30, 40]], [false, [[18, 22], [20, 26]], [0, 18, 22, 26, 30, 40]]]) {
    for (const [a, b] of pairs) for (const d2 of grid) for (const d3 of grid) {
      if (e.length > 3) break;
      const ds = [d2, d3], R = duoWorld(m, 'raise', v7first, a, b, ds, k0++), D = duoWorld(m, 'deep', v7first, a, b, ds, k0++), B = duoWorld(m, 'shallow', v7first, a, b, ds, k0++);
      const k = R.findIndex((x) => x.placed);
      if (k < 0 || D[k].placed !== 1 || B[k].placed !== 1) { e.push('duo ' + J([v7first, a, b, ds]) + ': the twins did not place together'); continue; }
      n++;
      if (R[k].lp > Math.max(D[k].lp, B[k].lp)) e.push('duo ' + (v7first ? 'v7 -> v8 ' : 'v8 ') + a + '->' + b + ' then ' + J(ds) + ': seed ' + R[k].lp + ' above both the twin never raised (' + B[k].lp + ') and the one settled deep (' + D[k].lp + ')');
      if (R[k].lp > B[k].lp) above++;
      if (ds[k - 1] >= 40) fell++;
      // the family's own extra (the first) is the level the twin settled deep carries (the job's own chain at the depth he played)
      for (let i = 0; i < R.length; i++) {
        if (!R[i].lvx8.length || !D[i].lv8) continue;
        own++;
        if (J(R[i].lvx8[0]) !== J(D[i].lv8) && e.length < 4) e.push('duo ' + (v7first ? 'v7 -> v8 ' : 'v8 ') + a + '->' + b + ' then ' + J(ds) + ' run ' + (i + 2) + ': the own extra ' + J(R[i].lvx8[0]) + ' is not the deep twin\'s level ' + J(D[i].lv8));
      }
    }
  }
  if (n < 120 || !above || !fell || own < 100) e.push('the duo grid is not a real test: ' + n + ' worlds, ' + above + ' seeds above the never-raised twin, ' + fell + ' placements deeper than every target, ' + own + ' own extras');
  return e;
}

const SCEN = [
  ['[1] a version 7 placement run raised from 5 to 6: the states and points the job carries stay those of the twin never raised, the seed is the one of the twin settled at 6', sPlace7],
  ['[2] a version 7 points run raised to its line: its points stay; the next run at his client\'s line scores the twin\'s, at the extra\'s own line the extra\'s pass (more); the states stay', sPoints7],
  ['[3] the final segment\'s quit after an idle settle: R1\'s level as the extra, nothing else moves', sQuit],
  ['[4] version 8: the raise on the version 8 rules (seed of the deep twin, lvx8); a version 7 extra read onto version 8 at the family\'s first version 8 run (his client\'s line: the twin\'s points; its own line: more)', sV8],
  ['[5] never worse: versions 7 / 8, placed / placing, own level / a duo team -- the states the same, the points / seed at least the twin\'s, the team mate the same', sNever],
  ['[6] the lift: each raised chain walked through its later runs on its own lines (= the twin settled deep), nothing else moves, once only, covered chains and unraised players gain nothing; the upkeep runs it once a season', sLift],
  ['[7] a conviction\'s replay drops the family\'s extras (version 7; version 8 drops lvx8 only)', sConvict],
  ['[8] never above the chain of the depth he played: the seed at most the higher twin, the extra the deep twin\'s level; the lines an extra reads (its own; a team line or an extra\'s level, raised to its own)', sChain],
  ['[8b] the same on a duo team (both members raised; version 7 -> 8 and version 8; placements deeper than every target): the seed at most the higher twin', sChainDuo],
];
console.log('-- Q451: a late segment\'s depth on a settled run (the job) --');
for (const [label, fn] of SCEN) { let errs; try { errs = fn(v); } catch (err) { errs = ['threw ' + (err && err.stack ? err.stack.split('\n').slice(0, 3).join(' | ') : err)]; } T(label, !errs.length, errs.slice(0, 3).join(' | ')); }

function mutantOf(pairs) {
  const R = ROOT.replace(/\\/g, '/');
  let s = SRC;
  for (const [good, badS] of pairs) { if (s.indexOf(good) < 0) throw new Error('mutation anchor missing: ' + good.slice(0, 90)); s = s.split(good).join(badS); }
  s = s.replace(/require\('\.\//g, "require('" + R + '/').replace(/__dirname/g, JSON.stringify(R));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elp-rewalk-'));
  const p = path.join(dir, 'validate.js'); fs.writeFileSync(p, s);
  try { delete require.cache[p]; return require(p); } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} }
}
const MUTS = [
  ['the extras reach the base choice (the carry / the outs)', [['const ch = elpLvChoose0(reads.filter((rd) => !rd.extra), depth', 'const ch = elpLvChoose0(reads, depth']], sNever],
  ['no extra reading read (version 7)', [['  for (const rd of elpLvExtraReads(X, reads, !!team)) reads.push(rd);   // Q451: the pick and the seed only', '']], sPoints7],
  ['the extras read the lines his client showed (not their own)', [['  if (!team) { for (const x of xs) out.push({ x, L: x.L, ln: x.L, extra: true }); return out; }', '  team = true;'], ['out.push({ x, L: Math.max(L, x.L), ln: L, extra: true });', 'out.push({ x, L, ln: L, extra: true });']], sPoints7],
  ['the same, caught by the grid against the deep twin', [['  if (!team) { for (const x of xs) out.push({ x, L: x.L, ln: x.L, extra: true }); return out; }', '  team = true;'], ['out.push({ x, L: Math.max(L, x.L), ln: L, extra: true });', 'out.push({ x, L, ln: L, extra: true });']], sChain],
  ['a team run\'s extra reads the team line where its own is deeper', [['out.push({ x, L: Math.max(L, x.L), ln: L, extra: true });', 'out.push({ x, L, ln: L, extra: true });']], sChain],
  ['the version 8 extras read the lines his client showed', [['  if (!team) { for (const x of xs) out.push({ x, L: x.L, ln: x.L, extra: true }); return out; }', '  team = true;'], ['out.push({ x, L: Math.max(L, x.L), ln: L, extra: true });', 'out.push({ x, L, ln: L, extra: true });']], sV8],
  ['the walk judges the later runs on the targets the job\'s chain recorded', [['t = !own ? tRec : team ? Math.max(tRec, tx) : tx;', 't = tRec;']], sLift],
  ['the version 7 seed ignores the extras', [['for (const x of ch.outs.concat(ch.outsX)) for (const tb of tabs) lp', 'for (const x of ch.outs) for (const tb of tabs) lp']], sPlace7],
  ['the version 8 seed ignores the extras', [['for (const x of ch.outs.concat(ch.outsX)) for (const tb of tabs8) lp', 'for (const x of ch.outs) for (const tb of tabs8) lp']], sV8],
  ['a late segment walks nothing (rule 3 gone)', [['    if (lv0 && ((r[1] | 0) > lv0[0] || ((r[7] | 0) & ELP_R_QUIT) !== lv0[1])) elpLvRewalk(st, p, fam, seasonId, h, i, nowMs);', '']], sPlace7],
  ['a late quit walks nothing', [[' || ((r[7] | 0) & ELP_R_QUIT) !== lv0[1])) elpLvRewalk(', ')) elpLvRewalk(']], sQuit],
  ['the extras do not walk on after a run (version 7)', [['  if (X.length || ch.outsX.length) elpLvExtraPut(c, fam, false, elpLvOwnFirst(ch.outsX), set);   // Q451: the extras go on (unless the set covers them)', '']], sPlace7],
  ['the walk stops at the raised run (the later runs not walked)', [['  let ends = [walk(x1, i + 1, v8)], e8 = v8;', '  let ends = [x1], e8 = v8;']], sLift],
  ['a covered extra is kept', [['    if (bs.some(cov(x)) || keep.some(cov(x))) continue;', '    if (keep.some(cov(x))) continue;'], ['  if (keep.length === 1 && own && bs.some(cov(own))) keep.length = 0;', '']], sLift],
  ['the lift moves the level the job carries', [['  const kept = elpLvExtraPut(c, fam, e8, had.concat(ends), base);', '  if (e8) (c.lv8 = c.lv8 || {})[fam] = ends[0]; else (c.lv = c.lv || {})[fam] = ends[0];\n  const kept = elpLvExtraPut(c, fam, e8, had.concat(ends), base);']], sLift],
  ['the lift adds nothing', [['        const xs = elpLvRewalk(st, p, fam, s, h, i, nowMs);', '        const xs = [];']], sLift],
  ['the first version 8 run reads no version 7 extra', [['  const x7s = elpLvExtra(c, fam, false);\n  if (!x7s.length) return [];', '  const x7s = elpLvExtra(c, fam, false);\n  return [];']], sV8],
  ['a version 7 conviction keeps the extras', [['  elpLvExtraPut(c, fam, false, [], []);   // Q451: the family\'s extras leave with the set', '']], sConvict],
  ['a version 8 conviction keeps the extras', [['  elpLvExtraPut(c, fam, true, [], []);   // Q451: the family\'s version 8 extras leave with the set', '']], sConvict],
  // review round 1: the fallback took the reading with the highest level (the highest extra state) where no extra reached the depth
  ['round 1 (the fallback takes the extra with the highest level; a team run\'s extras read the base lines only), the duo grid', [['    let hi = null; for (const a of xa) if (!hi || a.rd.ln > hi.rd.ln) hi = a;\n    keep = [{ rd: { x: hi.rd.x, L: hi.rd.ln, ln: hi.rd.ln, extra: true }, t: tOf(hi.rd.ln) }];', '    let hi = null; for (const a of xa) if (!hi || a.rd.L > hi.rd.L) hi = a;\n    keep = [hi];'], ['.map((rd) => rd.L).concat(xs.map((x) => x.L)))];', '.map((rd) => rd.L))];']], sChainDuo],
  ['the fallback alone takes the extra with the highest level (the unit check)', [['    let hi = null; for (const a of xa) if (!hi || a.rd.ln > hi.rd.ln) hi = a;\n    keep = [{ rd: { x: hi.rd.x, L: hi.rd.ln, ln: hi.rd.ln, extra: true }, t: tOf(hi.rd.ln) }];', '    let hi = null; for (const a of xa) if (!hi || a.rd.L > hi.rd.L) hi = a;\n    keep = [hi];']], sChain],
  ['the fallback judged on the extra\'s own level (not the line)', [['keep = [{ rd: { x: hi.rd.x, L: hi.rd.ln, ln: hi.rd.ln, extra: true }, t: tOf(hi.rd.ln) }];', 'keep = [hi];']], sChain],
  ['an extra reading whose target does not reach the depth is kept (review Y8)', [['  let keep = resumed ? xa : xa.filter((a) => a.t >= depth);', '  let keep = xa;']], sChain],
  ['a team run\'s extras do not read the extras\' levels as team lines', [['.map((rd) => rd.L).concat(xs.map((x) => x.L)))];', '.map((rd) => rd.L))];']], sChain],
  ['the family\'s own extra is not kept first (the highest goes first)', [['  const u = elpLvUniq(xs || []), own = u[0], keep = own ? [own] : [];', '  const u = elpLvUniq(xs || []).sort((a, b) => (b.L - a.L) || (b.Lm - a.Lm)), own = u[0], keep = own ? [own] : [];']], sChainDuo],
  ['the run\'s lowest extra step does not go first', [['elpLvOwnFirst(ch.outsX)', 'ch.outsX']], sChainDuo],
  ['the one-time pass does not leave out the players the user decided otherwise for', [['    if (ELP_Q451_SKIP.includes(k.slice(0, 8))) { out.skipped++; continue; }', '']], sLift],
];
console.log('-- [9] mutations --');
for (const [label, pairs, fn] of MUTS) {
  let red = false, why = '';
  try { const e = fn(mutantOf(pairs)); red = e.length > 0; why = e[0] || ''; }
  catch (err) { if (/anchor missing/.test(err.message)) { bad('[9] ' + label + ': ' + err.message); continue; } red = true; why = 'threw: ' + err.message.slice(0, 80); }
  T('[9] mutation "' + label + '" turns its check red', red, why);
}
console.log(failN ? 'FAIL (elp-level-rewalk) ' + failN : 'elp-level-rewalk: all ok');
process.exit(failN ? 1 : 0);
