'use strict';
// O1197 R-A, the endless skill catch-up, and R-B, the endless XP multiplier (companion KNIFE_O1197_ENDLESS_FUN_PLAN sections 3.1 / 3.2 /
// 4.1 / 4.2 / 7.3; the season interface note section 11). points-plan.js elpDesOf8 / elpCatchAdd8 / endlessDeltaLv8 + endlessSettleLv8's
// 9th argument (the table the place is read on, { pass, n }) / endlessXpMul; validate.js CATCH_ON / elpCatchOffAt / elpTabAt8 /
// pulseCfgOf / computeXpEndless's 4th argument.
//   [1] T1 the factory (ELP_CATCH 0): endlessSettleLv8 / endlessDeltaLv8 with any catch table deep-equal the frozen copy before O1197
//       (test/fixtures/pre-o1197/points-plan.js) on a fixed-seed table; the rules-cfg keys of before stay first, their defaults as
//       they were; the three new keys appended with their defaults (0 / 0.4 / 0)
//   [2] T7 the plan's fixture (plan-o1197 sim/elp-catch-ref.js, 4004 rows, 824 with a catch-up; test/fixtures/o1197/elp-catch.json)
//       replays row for row through this file
//   [3] T2-T6 the walk: every start 0..9999, both outcomes, a spread of levels, K, tops, rush 1 / 2 -> a miss never moves; never
//       less; never past the place (unless already); never another tier than the line without it; nothing inside the promotion band;
//       never past the top tier; a level under the master gate (103 %) never past 5879
//   [4] T5 nobody caught up on a table of fewer than N_MIN placed players, in a team family, or with no table handed
//   [5] the rush: the delta row's d1 (the gain at rush 1) is the same with the catch-up, and the catch-up reads it (never K x the
//       doubled gain)
//   [6] R-B: endlessXpMul 1 / 2 / 3, read at most 3; computeXpEndless x it inside the one rounding (x 1 = the three-argument call);
//       creditXpEndless settles with the multiplier of the run; the reissue of old layers stays x 1
//   [7] T9 the players' results (a model of the plan's s1-catch, real rule functions, fixed seeds): a level-26 player's points after
//       60 hours the same at every K; a player of 34 or less gains at most 100 more at K 2 than at K 0 (the median of each player's
//       own difference: the same seed, the same runs); a level-26 player reaches diamond within 200 hours; a player of 55 or more
//       holds at least 800 more at K 2 after 60 hours (median)
//   [8] the job (the REAL main(), offline board stub; its own clock always at the season clock): a strong placed solo player's passed
//       run -> the catch-up on its log line, the points; the switch logged and kept (st.elpCatch); the pulse says ELP_CATCH; the
//       version gate short -> warned, no catch-up, the pulse 0; a run ended in the closing window -> none (one ended before it,
//       settled in it -> caught up); the switch off in the window and on again with the next season; the place read on the table in
//       force at the run's first sight (not the one picked for the gain, not the one in force at the settle); season 1 with its own
//       table -> caught up, with only a season-0 table -> nobody
//   (the factory -> no catch-up, no switch kept: the control of [8])
//   [9] pure readings of the job: elpTabAt8 (season, instant, version), elpCatchOffAt (the window by the clock), pulseCfgOf
//   [M] mutations, each must turn its check red
const fs = require('fs'), os = require('os'), path = require('path');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB.concat(['RULES_CFG_FILE', 'RUSH_MIN_GATE'])) delete process.env[k];
process.env.RULES_CFG_FILE = require('path').join(require('os').tmpdir(), 'no-rules-cfg-' + process.pid, 'rules-cfg.json');   // O1247: never the live remote numbers (data; tools/run-tests.js)
process.env.STATE_SALT = 's';
const PP = require(path.join(H.ROOT, 'points-plan.js'));
const PRE = require(path.join(__dirname, 'fixtures', 'pre-o1197', 'points-plan.js'));
const v = require(H.VALIDATE);

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };
const J = JSON.stringify;
const ROOT = H.ROOT.replace(/\\/g, '/');
const LIVE = [13, 29, 33, 37, 44, 67, 104], YDAY = [13, 28, 32, 36, 42, 63, 98], PRIOR = PP.ELP8.PRIOR.solo.slice(), DUO8 = PP.ELP8.PRIOR.duo.slice();
const tierOf = (P, lp) => { let i = 0; for (let k = 0; k < P.LP_SEG.length; k++) if (lp >= P.LP_SEG[k].min) i = k; return i; };
// a copy of a file of this repo with `pairs` replaced (good -> bad), loaded from a temp dir
function mutant(pairs, file) {
  let m = fs.readFileSync(path.join(H.ROOT, file), 'utf8');
  for (const [good, badS] of pairs) { if (m.indexOf(good) < 0) throw new Error('mutation anchor missing: ' + good.slice(0, 80)); m = m.split(good).join(badS); }
  m = m.replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/require\(path\.join\(__dirname, 'points-plan\.js'\)\)/g, "require('" + ROOT + "/points-plan.js')").replace(/__dirname/g, JSON.stringify(ROOT));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elp-catch-mut-'));
  const p = path.join(dir, file); fs.writeFileSync(p, m);
  return { path: p, mod: () => { delete require.cache[p]; return require(p); }, done: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} } };
}
const withCfg = (P, cfg, fn) => { P.configure(cfg); try { return fn(); } finally { P.configure({}); } };

// ---- [1] T1 the factory = before O1197 ----
console.log('=== O1197 R-A / R-B ===');
function factorySame(P) {
  let seed = 20261207; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 120000; i++) {
    const tb = [LIVE, PRIOR, DUO8, YDAY][Math.floor(rnd() * 4)], fam = tb === DUO8 ? 'duo' : (rnd() < 0.9 ? 'solo' : 'trio');
    const lp = Math.floor(rnd() * 10000), isPass = rnd() < 0.6, lm = 1500 + Math.floor(rnd() * 13000), off = Math.floor(rnd() * 5) - 2, line = Math.round(lm / 100);
    const rush = rnd() < 0.3 ? 2 : (rnd() < 0.1 ? 1.5 : 1), ct = rnd() < 0.2 ? undefined : { pass: [LIVE, YDAY, PRIOR][Math.floor(rnd() * 3)], n: rnd() < 0.8 ? 783 : 150 };
    const a = P.endlessSettleLv8(lp, isPass, lm, tb, off, fam, line, rush, ct), b = PRE.endlessSettleLv8(lp, isPass, lm, tb, off, fam, line, rush);
    const a2 = P.endlessDeltaLv8(lp, isPass, lm, tb, off, fam, line, rush, ct), b2 = PRE.endlessDeltaLv8(lp, isPass, lm, tb, off, fam, line, rush);
    if (J(a) !== J(b) || J(a2) !== J(b2)) return J({ lp, isPass, lm, off, fam, rush, ct, a, b });
  }
  return null;
}
{
  const bad1 = factorySame(PP);
  T('[1] T1 the factory (ELP_CATCH 0): endlessSettleLv8 / endlessDeltaLv8 with any catch table = the copy before O1197 (120000 fixed-seed rows)', bad1 === null, bad1);
  T('[1] the rules-cfg keys of before stay first, their defaults unchanged; O1197 appends ELP_CATCH / ELP_CATCH_TOP / ENDLESS_XP_X at 0 / 0.4 / 0',
    J(PP.CFG_KEYS.slice(0, PRE.CFG_KEYS.length)) === J(PRE.CFG_KEYS) && PRE.CFG_KEYS.every((k) => PP.DEFAULTS[k] === PRE.DEFAULTS[k])
    && J(PP.CFG_KEYS.slice(PRE.CFG_KEYS.length)) === J(['ELP_CATCH', 'ELP_CATCH_TOP', 'ENDLESS_XP_X']) && PP.DEFAULTS.ELP_CATCH === 0 && PP.DEFAULTS.ELP_CATCH_TOP === 0.4 && PP.DEFAULTS.ENDLESS_XP_X === 0
    && PP.RULES_VER === PRE.RULES_VER && PP.elpCatchK() === 0 && PP.endlessXpMul() === 1, J(PP.CFG_KEYS));
  T('[1] a rules-cfg written before O1197 (no ELP_CATCH / ELP_CATCH_TOP / ENDLESS_XP_X) reads them at their defaults',
    (() => { const o = { rev: 3, vals: {} }; for (const k of PRE.CFG_KEYS) o.vals[k] = PRE.DEFAULTS[k]; const c = PP.rulesCfgOf(o); return !!c && c.vals.ELP_CATCH === 0 && c.vals.ELP_CATCH_TOP === 0.4 && c.vals.ENDLESS_XP_X === 0; })());
}

// ---- [2] T7 the plan's fixture ----
function fixtureDiff(P) {
  const doc = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'o1197', 'elp-catch.json'), 'utf8'));
  let bad = 0, first = null, n = 0, withCatch = 0;
  for (const c of doc.cases) {
    const [tn, ctn, fam, lm100, lp, catchX, topX, rush, tabN, isPass, off, d0, d, nv, catchUp, des, flags, series] = c;
    const o = withCfg(P, { ELP_CATCH: catchX, ELP_CATCH_TOP: topX }, () => P.endlessSettleLv8(lp, !!isPass, lm100, doc.tables[tn], off, fam, Math.round(lm100 / 100), rush, { pass: doc.tables[ctn], n: tabN }));
    const got = [o.d0, o.d, o.nv, o.plan.catchUp | 0, o.plan.des | 0, (o.gated ? 1 : 0) | (o.protect ? 2 : 0) | (o.clamped ? 4 : 0), o.series || ''];
    n++; if (catchUp > 0) withCatch++;
    if (J(got) !== J([d0, d, nv, catchUp, des, flags, series])) { bad++; if (!first) first = J(c) + ' -> ' + J(got); }
  }
  return { n, withCatch, bad, first };
}
{
  const fx = fixtureDiff(PP);
  T('[2] T7 the plan\'s fixture replays row for row (' + fx.n + ' rows, ' + fx.withCatch + ' with a catch-up)', fx.n === 4004 && fx.withCatch === 824 && fx.bad === 0, fx.bad + ' differ; first ' + fx.first);
}

// ---- [3] T2-T6 the walk ----
function walk(P) {
  for (const lmLv of [20, 26, 33, 36, 40, 44, 47, 60, 68, 69, 70, 90, 107, 108, 140]) for (const K of [0.2, 0.5]) for (const topX of [0.4, 0.6]) for (const rush of [1, 2]) {
    const lm = lmLv * 100, ct = { pass: LIVE, n: 783 };
    for (let lp = 0; lp <= 9999; lp++) for (const isPass of [true, false]) {
      const a = P.endlessSettleLv8(lp, isPass, lm, LIVE, 0, 'solo', lmLv, rush);
      const b = withCfg(P, { ELP_CATCH: K, ELP_CATCH_TOP: topX }, () => P.endlessSettleLv8(lp, isPass, lm, LIVE, 0, 'solo', lmLv, rush, ct));
      const at = J({ lmLv, K, topX, rush, lp, isPass, a: [a.nv, a.series], b: [b.nv, b.series, b.plan.catchUp, b.plan.des] });
      const cu = b.plan.catchUp | 0;
      if (!isPass && J(a) !== J(b)) return 'T2 a miss moved: ' + at;
      if (b.nv < a.nv) return 'T3 less than without it: ' + at;
      if (cu > 0 && b.nv > Math.max(b.plan.des | 0, a.nv)) return 'T3 past the place: ' + at;
      if (cu > 0 && tierOf(P, b.nv) !== tierOf(P, a.nv)) return 'T4 another tier than the line without it: ' + at;
      if (cu > 0 && a.series === 'promotion') return 'T4 inside the promotion band: ' + at;
      const top = Math.round(topX * 10);
      if (cu > 0 && top < 6 && b.nv > Math.max(a.nv, P.LP_SEG[top + 1].min - P.BOUNDARY_MARGIN - 1)) return 'T6 past the top tier: ' + at;
      if (lm < LIVE[5] * P.ELP8.GATE && lp < P.LP_SEG[5].min && b.nv > Math.max(a.nv, P.LP_SEG[5].min - P.BOUNDARY_MARGIN - 1)) return 'T6 past 5879 under the master gate: ' + at;
      if (cu === 0 && J(a) !== J(b)) return 'a row without a catch-up moved: ' + at;
    }
  }
  return null;
}
// the band check, straight on elpCatchAdd8 (through the settle a gain inside the band reaches the line by itself today, so the
//   check guards the small gains only): diamond 5900 (80 under master), a gain of 20, the place far above -> nothing; 5700 -> some
function bandDirect(P) {
  return withCfg(P, { ELP_CATCH: 0.2, ELP_CATCH_TOP: 0.6 }, () => {
    const inBand = [5880, 5900, 5990, 7880, 7999].map((c) => P.elpCatchAdd8(c, 20, 20, 9000)), outBand = P.elpCatchAdd8(5700, 20, 20, 9000);
    return inBand.every((x) => x === 0) && outBand === 40 ? null : J({ inBand, outBand });
  });
}
{
  const bd = bandDirect(PP);
  T('[3] T4 elpCatchAdd8 inside the promotion band: nothing even for a small gain (outside it K x the gain, at most one under the line)', bd === null, bd);
  const w = walk(PP);
  T('[3] T2-T6 the walk (every start, both outcomes, 15 levels x K 2 / 5 x top diamond / grandmaster x rush 1 / 2): no miss moves, never less, never past the place / the tier of the line without it / the top tier / 5879 under the master gate, nothing in the promotion band', w === null, w);
}

// ---- [4] T5 who is never caught up ----
function noneDiff(P) {
  for (const [fam, tb, ct] of [['solo', LIVE, { pass: LIVE, n: 199 }], ['solo', LIVE, { pass: LIVE, n: 0 }], ['solo', LIVE, undefined], ['duo', DUO8, { pass: DUO8, n: 783 }], ['trio', DUO8, { pass: LIVE, n: 783 }], ['quad', DUO8, { pass: LIVE, n: 783 }]])
    for (let lp = 0; lp <= 9999; lp += 7) for (const lmLv of [26, 44, 70, 107]) {
      const a = P.endlessSettleLv8(lp, true, lmLv * 100, tb, 0, fam, lmLv, 1), b = withCfg(P, { ELP_CATCH: 0.5, ELP_CATCH_TOP: 0.6 }, () => P.endlessSettleLv8(lp, true, lmLv * 100, tb, 0, fam, lmLv, 1, ct));
      if (J(a) !== J(b)) return J({ fam, ct, lp, lmLv });
    }
  return null;
}
{
  const nd = noneDiff(PP);
  T('[4] T5 a table of 199 / 0 placed players, no table handed, a duo / trio / quad run: never caught up (K 5, top grandmaster)', nd === null, nd);
}

// ---- [5] the rush ----
function rushRead(P) {
  for (const lmLv of [44, 60, 90]) for (let lp = 2000; lp < 6000; lp += 11) {
    const a = P.endlessDeltaLv8(lp, true, lmLv * 100, LIVE, 0, 'solo', lmLv, 2), b = withCfg(P, { ELP_CATCH: 0.2, ELP_CATCH_TOP: 0.6 }, () => P.endlessDeltaLv8(lp, true, lmLv * 100, LIVE, 0, 'solo', lmLv, 2, { pass: LIVE, n: 783 }));
    if (b.d1 !== a.d1 || b.rush !== a.rush) return 'd1 moved ' + J({ lmLv, lp, a, b });
    if ((b.catchUp | 0) > Math.round(2 * a.d1)) return 'read the doubled gain ' + J({ lmLv, lp, a, b });
  }
  return null;
}
{
  const rr = rushRead(PP);
  T('[5] the rush x 2: the delta row keeps d1 (the gain at rush 1; settleLine\'s rushTrim reads it) and the catch-up is at most K x d1', rr === null, rr);
  const one = withCfg(PP, { ELP_CATCH: 0.2, ELP_CATCH_TOP: 0.6 }, () => PP.endlessDeltaLv8(4150, true, 6000, LIVE, 0, 'solo', 60, 2, { pass: LIVE, n: 783 }));
  T('[5] ... e.g. diamond 4150, Lm 60, x 2: d1 119 kept, the catch-up 238 = 2 x 119 (not 2 x the doubled 238)', one.d1 === 119 && one.catchUp === 238 && one.d === 476, J(one));
}

// ---- [6] R-B ----
{
  const m = (x) => withCfg(PP, { ENDLESS_XP_X: x }, () => PP.endlessXpMul());
  T('[6] endlessXpMul: 0 -> 1, 0.5 -> 2, 1 -> 3, 0.333 -> 1.666, read at most 1 (-> 3)', J([m(0), m(0.5), m(1), m(0.333), m(4)]) === J([1, 2, 3, 1.666, 3]));
  const probe = [[0, 20, 1], [15, 22, 1], [5, 5, 1], [9, 3, 1], [0, 10, 1.4], [3, 17, 1.25]];
  T('[6] computeXpEndless x 1 = the three-argument call; x 1.666 inside the one rounding (9 x delta x boost x mul, then rounded)',
    probe.every(([a, b, bm]) => v.computeXpEndless(a, b, bm, 1) === v.computeXpEndless(a, b, bm) && v.computeXpEndless(a, b, bm, 1.666) === Math.max(0, Math.round(9 * Math.max(0, b - a) * bm * 1.666)))
    && v.computeXpEndless(0, 10, 1.4, 1.666) === 210, J(probe.map(([a, b, bm]) => v.computeXpEndless(a, b, bm, 1.666))));
  const credit = (x) => withCfg(PP, { ENDLESS_XP_X: x }, () => { const xp = {}, ch = {}; const g = [{ steamID: H.SID(71), d: [0, 0, 0, 0, 0, 0], dispCode: 0 }]; v.creditXpEndless(g, { startDepth: 0, endDepth: 10 }, xp, ch, new Set()); return xp[H.SID(71)] | 0; });
  T('[6] creditXpEndless settles with the multiplier of the run (ENDLESS_XP_X 0.5: 10 levels 90 -> 180)', credit(0) === 90 && credit(0.5) === 180, J([credit(0), credit(0.5)]));
  T('[6] the reissue of old layers (reissueXpGain) stays x 1 whatever the multiplier', withCfg(PP, { ENDLESS_XP_X: 1 }, () => v.reissueXpGain([0, 10], 1)) === v.reissueXpGain([0, 10], 1) && /function reissueXpGain\(xp, bm\) \{ return xp \? Math\.round\(computeXpEndless\(xp\[0\], xp\[1\], bm\) \* CLASSIC\.XP_MUL\) : 0; \}/.test(H.SRC));
}

// ---- [7] T9 the players' results (the plan's s1-catch, smaller; real rule functions) ----
function season(P, A, K, seed0) {
  let seed = seed0 >>> 0; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return (seed + 0.5) / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  const minutesOf = (d) => (d <= 15 ? d * 1.33 : 20 + (d - 15) * 1.5);
  let x = { L: LIVE[1] * 100, Lm: LIVE[1] * 100, s: P.ELP8.S_START, last: -1, run: 0 }, lp = 0, placed = false, n = 0, min = 0, lp60 = null, tDia = null;
  for (let i = 0; i < 400 && min < 200 * 60; i++) {
    const rs = (rnd() * 4294967296) >>> 0, Tt = P.elpTargetOfL8(x.L, rs), off = P.targetOffset(rs);
    const D = Math.max(0, Math.round(15 + (A - 15) * Math.exp(0.30 * gauss()))), pass = D >= Tt, depth = pass ? Tt : Math.min(D, Tt - 1);
    const before = lp;
    if (!placed) { x = P.elpLevelStep8(x, { pass, depth, T: Tt, quit: false, placing: n }) || x; n++; if (n >= P.ELP.MIN_RUNS) { lp = P.elpLevelSeed8(x.L, LIVE, LIVE); placed = true; } }
    else {
      lp = withCfg(P, { ELP_CATCH: K, ELP_CATCH_TOP: 0.6 }, () => P.endlessSettleLv8(lp, pass, x.Lm, LIVE, off, 'solo', P.elpLineOfL8(x.L), 1, { pass: LIVE, n: 783 })).nv;
      x = P.elpLevelStep8(x, { pass, depth, T: Tt, quit: false, placing: -1 }) || x;
    }
    min += minutesOf(depth);
    if (lp60 == null && min >= 60 * 60) lp60 = before;
    if (tDia == null && placed && lp >= 4000) tDia = min / 60;
  }
  return { lp60: lp60 == null ? lp : lp60, tDia };
}
function results(P) {
  const med = (xs) => { const a = xs.slice().sort((p, q) => p - q); return a[Math.floor(a.length / 2)]; };
  const NPL = 40, of = (A, K) => Array.from({ length: NPL }, (_, i) => season(P, A, K, 1000 + A * 97 + i * 7919));
  const out = {};
  const a26 = [0, 0.1, 0.2, 0.3, 0.5].map((K) => of(26, K));
  out.same26 = a26.every((r) => r.every((p, i) => p.lp60 === a26[0][i].lp60));
  // the weak: each player's points at K 2 less his own at K 0 (the same seed: the same runs), the median (the plan's 300-player run:
  //   +31 / +56 at levels 30 / 34 on the medians themselves)
  out.weak = [30, 34].map((A) => { const k0 = of(A, 0), k2 = of(A, 0.2); return med(k2.map((p, i) => p.lp60 - k0[i].lp60)); });
  const d26 = a26[0].map((p) => p.tDia).filter((t) => t != null);
  out.dia26 = d26.length > NPL / 2 ? med(d26) : null;
  out.strong = [55, 65].map((A) => med(of(A, 0.2).map((p) => p.lp60)) - med(of(A, 0).map((p) => p.lp60)));
  out.ok = out.same26 && out.weak.every((d) => d <= 100) && out.dia26 != null && out.dia26 <= 200 && out.strong.every((d) => d >= 800);
  return out;
}
const RES = results(PP);
T('[7] T9 the players\' results: level 26 the same at every K after 60 hours; levels 30 / 34 at most +100 at K 2 (median); level 26 at diamond within 200 hours (median); levels 55 / 65 at least +800 at K 2 after 60 hours (median)', RES.ok, J(RES));

// ---- [8] the job ----
const DAY = 86400000, F = 2;
const CARRIER = H.SID(777), SOLO_ALL = 34;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'elp-catch-'));
process.on('exit', () => { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {} });
let cfgN = 0;
const cfgFile = (vals) => { const f = path.join(tmp, 'cfg-' + (cfgN++) + '.json'); fs.writeFileSync(f, J({ rev: 2, vals: Object.assign({ COUCH_SOLO_LOSS: 0.8, COUCH_PAIR_WIN: 0.85, COUCH_DUO_MULT: 1, COUCH_LP_MULT: 1 }, vals) })); return f; };
const NOCFG = path.join(tmp, 'none.json');
function boards(gate, extra) {
  const b = (extra || []).slice();
  for (let i = 0; i < 50; i++) b.push({ id: 1000 + i, name: 'shard_' + i, entries: [] });
  b.push({ id: 5, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] }, { id: 7, name: 'points', entries: [] }, { id: 8, name: 'cp_bank', entries: [] },
    // a blank row for the player (the job writes the row of a player it can name: a row, a record this run, or the xp board)
    { id: SOLO_ALL, name: 'endless_rating_all', entries: [{ steamID: P1, score: 1, details: [0, 0, 0, 0] }] }, { id: 41, name: 'endless_tiercut', entries: [] }, { id: 40, name: 'version_gate', entries: [{ steamID: CARRIER, score: gate }] });
  return b;
}
const P1 = H.SID(61), pid1 = v.pid(P1);
// a strong solo player (runs 60 .. 72 deep): three placement runs (seeded 2800 on the LIVE lines) and a passed points run, the last
//   at t0 + 3 h; the LIVE table (783 placed solo players) recorded a day before t0 (tabs: other recorded tables, [season, ms, pass])
const tabRec = (season, ms, pass) => ({ day: 1, season, ms, key: J([8]), byFam: { solo: { N: 783, w: 1, pass }, duo: { N: 0, w: 0, pass: DUO8 }, trio: { N: 0, w: 0, pass: PP.ELP8.PRIOR.trio.slice() }, quad: { N: 0, w: 0, pass: PP.ELP8.PRIOR.quad.slice() } } });
function soloWorld(t0, season, tabs) {
  const st = { hist: {} }, s = season | 0;
  st.elpTab = tabs ? tabs.map(([ts, ms, pass]) => tabRec(ts, ms, pass)) : [tabRec(s, t0 - DAY, LIVE)];
  [60, 64, 70, 72].forEach((d, i) => v.ratingHistUpsert(st, pid1, 'solo', s, 900 + i, d, t0 + i * 3600000, F, 9900 + i, { v7: true, quit: false, v8: true }));
  return { SOLO_FILE: { runs: {}, wait: {}, ms: {}, held: {}, hist: st.hist, elpTab: st.elpTab } };
}
const NOW = Date.parse('2026-10-01T00:00:00Z');
// o: { files, cfg, gate, now (the season clock, NOW by default; the job's own clock always aligned to it, so a run on a shifted
//   clock -- the nightly FAKE_CLOCK_DAYS -- reads the same instants), script }
function job(o) {
  const env = { RULES_CFG_FILE: o.cfg || NOCFG };
  const at = o.now != null ? o.now : NOW;
  Object.assign(env, { SEASON_NOW: new Date(at).toISOString() }, H.clockEnv((at - Date.now()) / 1000));
  const r = H.runCron(boards(o.gate != null ? o.gate : v.RUSH_MIN_GATE, o.extra), JSON.parse(J(o.files)), env, o.script, 'elp-catch');
  const hist = (r.state.SOLO_FILE || {}).hist || {}, c = hist[pid1 + '|all|' + (o.season | 0)] || {};
  const run387 = ((hist[pid1 + '|solo|' + (o.season | 0)] || { runs: [] }).runs || []).find((x) => (x[0] >>> 0) === 903);
  const line = (r.out.split('\n').find((l) => /endless points solo [0-9a-f]{8}: run 387 /.test(l)) || '');
  const pulse = H.setPosts(r, '[0-9]+').map((p) => H.postDetails(p.body)).find((d) => d && d[0] === PP.PULSE_MAGIC);
  const ci = 4 + PP.CFG_KEYS.indexOf('ELP_CATCH');
  return { r, c, lp: c.lp, line, catchUp: (/\[catch-up \+([0-9]+) toward ([0-9]+), O1197\]/.exec(line) || [])[1] | 0, toward: (/toward ([0-9]+), O1197/.exec(line) || [])[1] | 0,
    pulseCatch: pulse && pulse[2] === PP.PULSE_CFG ? pulse[ci] : null, sw: (r.state.SOLO_FILE || {}).elpCatch, lm: run387 && Array.isArray(run387[10]) ? run387[10][1] : null };
}
const K2 = () => cfgFile({ ELP_CATCH: 0.2, ELP_CATCH_TOP: 0.6 });
const ctl = job({ files: soloWorld(NOW - 3 * DAY), cfg: NOCFG });
const on = job({ files: soloWorld(NOW - 3 * DAY), cfg: K2() });
{
  T('[8] control (no rules-cfg): the passed points run settles 2800 -> 2919, no catch-up on its line, no switch kept, the pulse ELP_CATCH 0',
    ctl.r.code === 0 && ctl.lp === 2919 && /run 387 target \d+ passed -> \+119 \[v8\]/.test(ctl.line) && !/catch-up/.test(ctl.r.out) && ctl.sw === undefined && ctl.pulseCatch === 0, J({ lp: ctl.lp, line: ctl.line, sw: ctl.sw, pulse: ctl.pulseCatch }) + ctl.r.out.slice(-400));
  T('[8] ELP_CATCH 0.2 (K 2), top grandmaster, the gate at the season package: the run takes +80 more (one under platinum: 2999), its line says [catch-up +80 toward <the place>]',
    on.r.code === 0 && on.lp === 2999 && on.catchUp === 80 && on.toward > 2999 && /run 387 target \d+ passed -> \+199 /.test(on.line), J({ lp: on.lp, line: on.line }) + on.r.out.slice(-400));
  const row = H.setPosts(on.r, SOLO_ALL).filter((p) => new RegExp('steamid=' + P1 + '(&|$)').test(p.body)).map((p) => Number((/(?:^|&)score=(-?[0-9]+)/.exec(p.body) || [])[1]));
  T('[8] ... the points row carries it (score 2999), the switch is logged and kept on (st.elpCatch = [1, ms]), the pulse says ELP_CATCH 200',
    row.length > 0 && row[row.length - 1] === 2999 && Array.isArray(on.sw) && on.sw[0] === 1 && /endless catch-up: on \(K 2, up to tier 6\) from this run \(O1197\)/.test(on.r.out) && on.pulseCatch === 200,
    J({ row, sw: on.sw, pulse: on.pulseCatch }));
}
const low = job({ files: soloWorld(NOW - 3 * DAY), cfg: K2(), gate: v.RUSH_MIN_GATE - 1 });
T('[8] T8 the version gate one under the season package: warned, no catch-up (2919), no switch kept, the pulse ELP_CATCH 0',
  low.r.code === 0 && low.lp === 2919 && !/\[catch-up/.test(low.r.out) && low.sw === undefined && low.pulseCatch === 0
  && new RegExp('::warning::endless catch-up: ELP_CATCH is on but the version gate stands at ' + (v.RUSH_MIN_GATE - 1) + ', under the season package ' + v.RUSH_MIN_GATE).test(low.r.out),
  J({ lp: low.lp, sw: low.sw, pulse: low.pulseCatch }) + low.r.out.split('\n').filter((l) => /gate|catch/.test(l)).join(' | '));
// the closing window of season 0 (the built-in table: closes 2026-12-31 04:00 UTC, the window from 7 days before)
const CLOSE0 = Date.parse('2026-12-31T04:00:00Z'), WIN0 = CLOSE0 - PP.SEASON_RULES.RUSH_DAYS * DAY;
const inWin = job({ files: soloWorld(WIN0 + 2 * DAY), cfg: K2(), now: WIN0 + 3 * DAY });
const before = job({ files: soloWorld(WIN0 - 4 * DAY), cfg: K2(), now: WIN0 + 3 * DAY });
T('[8] a run ended in the closing window (settled in it): no catch-up (2919); the switch is not turned on there (off, nothing kept), the pulse ELP_CATCH 0',
  inWin.r.code === 0 && inWin.lp === 2919 && !/\[catch-up/.test(inWin.r.out) && inWin.sw === undefined && inWin.pulseCatch === 0, J({ lp: inWin.lp, line: inWin.line, sw: inWin.sw, pulse: inWin.pulseCatch }) + inWin.r.out.slice(-300));
T('[8] a run ended before the window, settled in it: caught up (2999) -- the run\'s own end decides', before.r.code === 0 && before.lp === 2999 && before.catchUp === 80, J({ lp: before.lp, line: before.line }));
// the count (the season coordinator 2026-12-07: one line a run while the catch-up is on, counting only) and its summary field
const CNT = /endless catch-up: ([0-9]+) run\(s\) caught up this run, \+([0-9]+) points in all \(K ([0-9.]+), up to tier ([0-9]+); counting only, O1197\)/;
const cntOf = (r) => { const m = CNT.exec(r.out); return m ? [Number(m[1]), Number(m[2])] : null; };
T('[8] the count while on: one line a run (caught up 1 run, +80; in the window 0, +0) and the run summary\'s field; none while off (the factory, the gate short)',
  J(cntOf(on.r)) === J([1, 80]) && (on.r.out.match(new RegExp(CNT.source, 'g')) || []).length === 1 && /catch-up \(O1197\): 1 run\(s\), \+80/.test(on.r.summary)
  && J(cntOf(inWin.r)) === J([0, 0]) && J(cntOf(before.r)) === J([1, 80]) && cntOf(ctl.r) === null && cntOf(low.r) === null && !/catch-up \(O1197\)/.test(ctl.r.summary),
  J({ on: cntOf(on.r), inWin: cntOf(inWin.r), before: cntOf(before.r), ctl: cntOf(ctl.r), low: cntOf(low.r) }));
// the switch across the close: on before the window, off in it, on again once season 1 opens (12-31 12:00 UTC)
{
  const empty = { SOLO_FILE: { runs: {}, wait: {}, ms: {}, held: {}, hist: {} } };
  const s1 = job({ files: empty, cfg: K2(), now: WIN0 - DAY });
  const s2 = job({ files: s1.r.state, cfg: K2(), now: WIN0 + DAY });
  const s3 = job({ files: s2.r.state, cfg: K2(), now: CLOSE0 + DAY });
  T('[8] the switch: on before the window, off in it (logged "the closing window / the break"), on again with season 1; kept as [on, the instant it changed]',
    Array.isArray(s1.sw) && s1.sw[0] === 1 && Array.isArray(s2.sw) && s2.sw[0] === 0 && s2.sw[1] > s1.sw[1] && Array.isArray(s3.sw) && s3.sw[0] === 1 && s3.sw[1] > s2.sw[1]
    && /endless catch-up: off \(the closing window \/ the break\) from this run \(was on since /.test(s2.r.out) && /endless catch-up: on \(K 2, up to tier 6\) from this run \(was off since /.test(s3.r.out)
    && s1.pulseCatch === 200 && s2.pulseCatch === 0 && s3.pulseCatch === 200, J([s1.sw, s2.sw, s3.sw, s1.pulseCatch, s2.pulseCatch, s3.pulseCatch]));
}

// the place on the table in force when the run began, not the one the gain was picked on nor the one in force at the settle. The
//   points run is first seen at FS; LIVE recorded 2 days before it (the candidate "a day before": the gain here is at the swing cap
//   on every table, so the pick ties and keeps that first candidate), YDAY half a day before it (in force at FS: the place), LIVE again
//   half an hour after it (in force at the settle)
const desOf = (lm, pass) => withCfg(PP, { ELP_CATCH: 0.2, ELP_CATCH_TOP: 0.6 }, () => PP.elpDesOf8(lm, pass, 'solo', 783));
const FS = NOW - 3 * DAY + 3 * 3600000;
const twoTabs = () => soloWorld(NOW - 3 * DAY, 0, [[0, FS - 2 * DAY, LIVE], [0, FS - DAY / 2, YDAY], [0, FS + 1800000, LIVE]]);
const two = job({ files: twoTabs(), cfg: K2() });
T('[8] the place is read on the table in force at the run\'s first sight (YDAY), not on the one picked for the gain nor the one in force at the settle (LIVE): toward = YDAY\'s place for the run\'s level',
  two.r.code === 0 && two.lm > 0 && two.catchUp > 0 && two.toward === desOf(two.lm, YDAY) && desOf(two.lm, YDAY) !== desOf(two.lm, LIVE), J({ lm: two.lm, toward: two.toward, yday: desOf(two.lm, YDAY), live: desOf(two.lm, LIVE), line: two.line }));
// season 1 (opens 2026-12-31 12:00 UTC): the run's season, its table and its board
const S1 = Date.parse('2027-01-08T00:00:00Z'), ROW_S1 = [{ id: 35, name: 'endless_rating_all_s1', entries: [{ steamID: P1, score: 1, details: [0, 0, 0, 0] }] }];
const s1on = job({ files: soloWorld(S1 - 3 * DAY, 1), cfg: K2(), now: S1, season: 1, extra: ROW_S1 });
const s1none = job({ files: soloWorld(S1 - 3 * DAY, 1, [[0, S1 - 4 * DAY, LIVE]]), cfg: K2(), now: S1, season: 1, extra: ROW_S1 });
T('[8] season 1: a run with a season-1 table of 783 caught up (2999); with only a season-0 table recorded, nobody (2919: the run reads its own season\'s tables)',
  s1on.r.code === 0 && s1on.lp === 2999 && s1on.catchUp === 80 && s1none.r.code === 0 && s1none.lp === 2919 && !/\[catch-up/.test(s1none.r.out), J({ on: [s1on.lp, s1on.line], none: [s1none.lp, s1none.line] }));

// ---- [9] pure readings of the job ----
{
  const tab = (season, ms, ver, N, pass) => ({ day: 1, season, ms, key: J([ver]), byFam: { solo: { N, w: 1, pass } } });
  const st = { elpTab: [tab(0, 100, 8, 300, YDAY), tab(0, 200, 8, 783, LIVE), tab(0, 300, 7, 900, PRIOR), tab(1, 250, 8, 500, PRIOR), tab(0, 400, 8, 784, YDAY)] };
  T('[9] elpTabAt8: the newest version 8 table of the run\'s season at or before its first sight ({ pass, n }); a version 7 one skipped; none = null',
    J(v.elpTabAt8(st, 0, 350, 'solo')) === J({ pass: LIVE, n: 783 }) && J(v.elpTabAt8(st, 0, 150, 'solo')) === J({ pass: YDAY, n: 300 }) && v.elpTabAt8(st, 0, 50, 'solo') === null
    && J(v.elpTabAt8(st, 1, 999, 'solo')) === J({ pass: PRIOR, n: 500 }) && v.elpTabAt8(st, 0, 999, 'duo') === null && J(v.elpTabAt8(st, 0, 999, 'solo')) === J({ pass: YDAY, n: 784 }));
  T('[9] elpCatchOffAt: off from RUSH_DAYS before the close and through the break; on again once the next season opens; on before the window',
    !v.elpCatchOffAt(WIN0 - 1) && v.elpCatchOffAt(WIN0) && v.elpCatchOffAt(CLOSE0 + 3600000) && !v.elpCatchOffAt(Date.parse('2026-12-31T12:00:00Z')) && !v.elpCatchOffAt(NOW));
  const cfg = { rev: 4, vals: Object.assign({}, PP.DEFAULTS, { ELP_CATCH: 0.2 }) };
  T('[9] pulseCfgOf: ELP_CATCH written 0 (same rev, the rest as the file) while the catch-up is not settled; the file itself when it is (or when it is 0)',
    v.pulseCfgOf(cfg, true) === cfg && v.pulseCfgOf(cfg, false).vals.ELP_CATCH === 0 && v.pulseCfgOf(cfg, false).rev === 4 && cfg.vals.ELP_CATCH === 0.2 && v.pulseCfgOf(cfg, false).vals.RUSH_X === cfg.vals.RUSH_X
    && v.pulseCfgOf(null, false) === null && (() => { const z = { rev: 0, vals: Object.assign({}, PP.DEFAULTS) }; return v.pulseCfgOf(z, false) === z; })());
  T('[9] source pins: the pick keeps its table; the catch-up settles once on the picked reading (its level, its table: the gain) with the table in force when the run began (the place) and the run\'s rush',
    /if \(!best \|\| sl\.nv > best\.sl\.nv\) best = \{ score: sl\.nv, sl, tb \};/.test(H.SRC)
    && /if \(CATCH_ON && pass && !elpCatchOffAt\(Number\(r\[6\]\) \|\| at\)\) \{\s*const ct = elpTabAt8\(st, s, at, fam\);\s*const slC = ct \? pointsPlan\.endlessSettleLv8\(cur, pass, ch\.pick\.rd\.x\.Lm, ch\.pick\.v\.tb\[fam\], off, fam, pointsPlan\.elpLineOfL8\(ch\.pick\.rd\.L\), rushR8, ct\) : null;/.test(H.SRC)
    && /pulseDetails\(\(RULES_CFG\.bad \|\| PT_MODE\) \? null : pulseCfgOf\(RULES_CFG, CATCH_ON && !elpCatchOffAt\(seasonNowMs\(\)\)\)\)/.test(H.SRC)
    && /CATCH_ON = !PT_MODE && pointsPlan\.elpCatchK\(\) > 0;/.test(H.SRC));
}

// ---- [M] mutations ----
console.log('--- mutations (each must turn its check red) ---');
function caughtPP(label, pairs, red) {
  let m = null, r = false;
  try { m = mutant(pairs, 'points-plan.js'); r = red(m.mod()); } catch (e) { r = /anchor missing/.test(e.message) ? false : true; if (/anchor missing/.test(e.message)) console.log('  ' + e.message); }
  finally { if (m) m.done(); }
  T('[M] mutation caught: ' + label, r);
}
caughtPP('the factory ELP_CATCH 0.1 (T1)', [['ELP_CATCH: 0, ELP_CATCH_TOP: 0.4', 'ELP_CATCH: 0.1, ELP_CATCH_TOP: 0.4']], (M) => factorySame(M) !== null);
caughtPP('a fixture constant moved: K_PER 11 (T7)', [['CATCH: Object.freeze({ K_PER: 10,', 'CATCH: Object.freeze({ K_PER: 11,']], (M) => fixtureDiff(M).bad > 0);
caughtPP('the place not a ceiling (des - cur - d dropped: T3)', [['let add = Math.min(Math.round(K * d1), des - cur - d);', 'let add = Math.round(K * d1);']], (M) => walk(M) !== null);
caughtPP('the promotion band not left alone (T4)', [['      if (gap <= BOUNDARY_MARGIN) return 0;\n      add = Math.min(add, gap - 1 - d);\n    }\n    return Math.max(0, add);', '      add = Math.min(add, gap - 1 - d);\n    }\n    return Math.max(0, add);']], (M) => walk(M) !== null || bandDirect(M) !== null);
caughtPP('N_MIN 0 (T5)', [['N_MIN: 200,', 'N_MIN: 0,']], (M) => noneDiff(M) !== null);
caughtPP('a team family caught up (T5)', [["if ((fam || 'solo') !== 'solo') return 0;", '']], (M) => noneDiff(M) !== null);
caughtPP('the master gate not holding the catch-up (T6: the place past the gate, the settle\'s gate skipped for a caught-up row)',
  [['const cap = Math.min(Math.max(ELP.GATE_TIER - 1, st == null ? 0 : st), Math.max(0, Math.min(top, elpCatchTop())));', 'const cap = Math.max(0, Math.min(top, elpCatchTop()));'],
   ['    if (top < LP_SEG.length - 1) {\n      const lineMin = LP_SEG[top + 1].min, cap = lineMin - BOUNDARY_MARGIN - 1;\n      if (cur < lineMin && nv > Math.max(cur, cap)) { nv = Math.max(cur, cap); gated = true; }\n    }\n    return { d0: r.d, d: nv - cur, nv, series: boundaryOf(cur), clamped: !protect && !gated && plain.d !== plain.d0, protect, gated, plan: r };\n  }\n  // the CP milestones',
    '    if (top < LP_SEG.length - 1 && !r.catchUp) {\n      const lineMin = LP_SEG[top + 1].min, cap = lineMin - BOUNDARY_MARGIN - 1;\n      if (cur < lineMin && nv > Math.max(cur, cap)) { nv = Math.max(cur, cap); gated = true; }\n    }\n    return { d0: r.d, d: nv - cur, nv, series: boundaryOf(cur), clamped: !protect && !gated && plain.d !== plain.d0, protect, gated, plan: r };\n  }\n  // the CP milestones']],
  (M) => walk(M) !== null);
caughtPP('the catch-up on a miss (T2: the outcome checks dropped, K x |gain|)', [['if (catchTab && isPass && elpCatchK() > 0) {', 'if (catchTab && elpCatchK() > 0) {'], ['if (!(K > 0) || !(d > 0) || !(des > cur)) return 0;', 'if (!(K > 0) || !(des > cur)) return 0;'], ['let add = Math.min(Math.round(K * d1), des - cur - d);', 'let add = Math.min(Math.round(K * Math.abs(d1)), des - cur - Math.abs(d));']], (M) => walk(M) !== null);
caughtPP('the catch-up reads the doubled gain', [['out.d, out.rush ? out.d1 : out.d, des);', 'out.d, out.d, des);']], (M) => rushRead(M) !== null);
caughtPP('the d1 of a caught-up row moved', [['if (add > 0) { out.d = out.d + add; out.catchUp = add; out.des = des; }', 'if (add > 0) { out.d = out.d + add; if (out.rush) out.d1 = out.d1 + add; out.catchUp = add; out.des = des; }']], (M) => rushRead(M) !== null);
caughtPP('the place dropped, seen by the players (T9: the weak are carried up)', [['if (!(K > 0) || !(d > 0) || !(des > cur)) return 0;', 'if (!(K > 0) || !(d > 0)) return 0;'], ['let add = Math.min(Math.round(K * d1), des - cur - d);', 'let add = Math.round(K * d1);']], (M) => !results(M).ok);
caughtPP('endlessXpMul x 2 per step (R-B: 1 + 2 x it)', [['function endlessXpMul() { return Math.round((1 + 2 * ', 'function endlessXpMul() { return Math.round((1 + 3 * ']], (M) => withCfg(M, { ENDLESS_XP_X: 0.5 }, () => M.endlessXpMul()) !== 2);
function caughtV(label, pairs, red) {
  let m = null, r = false;
  try { m = mutant(pairs, 'validate.js'); r = red(m.path); } catch (e) { r = /anchor missing/.test(e.message) ? false : true; if (/anchor missing/.test(e.message)) console.log('  ' + e.message); }
  finally { if (m) m.done(); }
  T('[M] mutation caught: ' + label, r);
}
caughtV('the version gate not held for the catch-up (T8)', [['if (!(gate >= RUSH_MIN_GATE) && CATCH_ON) {', 'if (false) {']],
  (p) => job({ files: soloWorld(NOW - 3 * DAY), cfg: K2(), gate: v.RUSH_MIN_GATE - 1, script: p }).lp === 2999);
caughtV('the closing window not read', [['if (CATCH_ON && pass && !elpCatchOffAt(Number(r[6]) || at)) {', 'if (CATCH_ON && pass) {']],
  (p) => job({ files: soloWorld(WIN0 + 2 * DAY), cfg: K2(), now: WIN0 + 3 * DAY, script: p }).lp === 2999);
caughtV('the pulse says the file\'s ELP_CATCH under the gate', [['pulseCfgOf(RULES_CFG, CATCH_ON && !elpCatchOffAt(seasonNowMs()))', 'RULES_CFG']],
  (p) => job({ files: soloWorld(NOW - 3 * DAY), cfg: K2(), gate: v.RUSH_MIN_GATE - 1, script: p }).pulseCatch === 200);
caughtV('no table recorded for the run -> the catch-up anyway (the place read on the prior lines)', [['const slC = ct ? pointsPlan.endlessSettleLv8(', 'const slC = (ct || { pass: pointsPlan.ELP8.PRIOR[fam], n: 9999 }) ? pointsPlan.endlessSettleLv8('], [', rushR8, ct) : null;', ', rushR8, ct || { pass: pointsPlan.ELP8.PRIOR[fam], n: 9999 }) : null;']],
  (p) => { const f = soloWorld(NOW - 3 * DAY); f.SOLO_FILE.elpTab = []; return job({ files: f, cfg: K2(), script: p }).catchUp > 0; });
caughtV('the XP multiplier after the rounding (R-B)', [['* (boostMult == null ? 1 : boostMult) * (xpMul == null ? 1 : xpMul)));', '* (boostMult == null ? 1 : boostMult))) * (xpMul == null ? 1 : xpMul);']],
  (p) => { const V = require(p); try { return V.computeXpEndless(0, 10, 1.4, 1.666) !== 210; } finally { delete require.cache[p]; } });
caughtV('creditXpEndless without the multiplier', [['computeXpEndless(sd, tail.endDepth, bm, pointsPlan.endlessXpMul())', 'computeXpEndless(sd, tail.endDepth, bm)']],
  (p) => { const V = require(p); try { const xp = {}; withCfg(PP, { ENDLESS_XP_X: 0.5 }, () => V.creditXpEndless([{ steamID: H.SID(71), d: [0, 0, 0, 0, 0, 0], dispCode: 0 }], { startDepth: 0, endDepth: 10 }, xp, {}, new Set())); return (xp[H.SID(71)] | 0) !== 180; } finally { delete require.cache[p]; } });
caughtV('the place read on the table in force at the settle (not at the run\'s first sight)', [['const ct = elpTabAt8(st, s, at, fam);', 'const ct = elpTabAt8(st, s, nowMs, fam);']],
  (p) => { const r = job({ files: twoTabs(), cfg: K2(), script: p }); return r.lm > 0 && r.toward !== desOf(r.lm, YDAY); });
caughtV('the place read on the table the gain was picked on', [['const ct = elpTabAt8(st, s, at, fam);', 'const ct = elpTabAt8(st, s, at, fam) && { pass: ch.pick.v.tb[fam], n: 783 };']],
  (p) => { const r = job({ files: twoTabs(), cfg: K2(), script: p }); return r.lm > 0 && r.toward !== desOf(r.lm, YDAY); });
caughtV('elpTabAt8 not keeping to the run\'s season', [['for (const x of ((st && st.elpTab) || [])) if ((x.season | 0) === (s | 0) && x.ms <= t && (!at || x.ms > at.ms) && elpTabVer(x) >= 8) at = x;\n  const b = at && at.byFam && at.byFam[fam];', 'for (const x of ((st && st.elpTab) || [])) if (x.ms <= t && (!at || x.ms > at.ms) && elpTabVer(x) >= 8) at = x;\n  const b = at && at.byFam && at.byFam[fam];']],
  (p) => job({ files: soloWorld(S1 - 3 * DAY, 1, [[0, S1 - 4 * DAY, LIVE]]), cfg: K2(), now: S1, season: 1, extra: ROW_S1, script: p }).catchUp > 0);
caughtV('the count adds the whole gain, not the catch-up', [['RUN.elpCatch = [cs.length, cs.reduce((a, x) => a + (x.catchUp | 0), 0)];', 'RUN.elpCatch = [cs.length, cs.reduce((a, x) => a + (x.d | 0), 0)];']],
  (p) => J(cntOf(job({ files: soloWorld(NOW - 3 * DAY), cfg: K2(), script: p }).r)) !== J([1, 80]));

console.log(failN ? 'FAIL (elp-catch) ' + failN : 'ALL OK (elp-catch)');
process.exit(failN ? 1 : 0);
