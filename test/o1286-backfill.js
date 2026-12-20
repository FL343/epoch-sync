'use strict';
// ============================================================
// o1286-backfill.js -- O1286 section 4, the one-time backfill (tools/o1286-backfill.js plans, tools/o1286-backfill-apply.js writes).
//   On the REAL validate.js (its rejudge taken out, as the tool loads it). The "live job" of the history is the code before O1286:
//   played here by the new code with every cell stripped after each pass (the only thing O1286 changes in a pass with no rejudge).
//   [1] candidates: a run settled into points (version 8, no cell) of a placed player is one, its final come or not (marked); a run
//       with a cell / an unplaced player's is not; a run on a give-back plan (comp-passes) is skipped whole and printed; a teammate
//       rides along
//   [2] the replay: a player given up before the closing rush who settles another run inside it -- the replay sets the rush per
//       pass, no drift, and the cell written back makes the live state equal the one the new code would have kept all along
//       (every other column byte for byte); without the rush the pass goes off and the cell is not trusted
//   [3] the apply: cells only (the rest byte for byte); twice = the second writes nothing; a person moved since the plan is skipped
//       whole; a d that moved / a run finished since is skipped; a gone run gets g[4] / g[5]; a person with two runs gets both
//   [4] mutations: each guard taken out turns its check red
//   [5] a run whose final came after --finished-after (the push) gets its cell and the next pass pays it; one whose final came
//       before goes to the hand list with what the rule pays today, never written (plan section 4 rule 1 / the 12-27 list)
//   [6] a pass that moved a player's points by more than its settles (a hand give-back commit) distrusts the cells he had open
//   [8] the teammates of a pass's team runs join the replay (the newest state's team entries are not enough)
//   [7] the closing rush: a replay that reaches the calendar window without --rush is refused (RUSH_X is not in the history)
//   [9] a pass where the replay settles a run the job kept open (it held a save row / a record on its way): the next pass settles it
//       once more, so his open cells are not trusted
//   [12] a pass whose numbers are not the replay's (the switch of the catch-up the job wrote down, rules-cfg.json / ELP_* that had just
//       moved): everybody who settled a run in it loses his open cells, the others keep theirs -- on the functions, and on the command
//       over a small git history
// ============================================================
const path = require('path'), fs = require('fs'), os = require('os');
for (const k of ['ELP_PUB_VER', 'ELP_CUTOVER_MS', 'ELP_DEV_VER', 'ELP_IDLE_MS', 'PT_MODE', 'SEASON_NOW', 'COUCH_DUO']) delete process.env[k];
process.env.STATE_SALT = 's';
process.env.RULES_CFG_FILE = path.join(os.tmpdir(), 'no-rules-cfg-' + process.pid, 'rules-cfg.json');   // O1247: never the live remote numbers
const ROOT = path.join(__dirname, '..');
const attest = require(path.join(ROOT, 'attest.js'));
const PP = require(path.join(ROOT, 'points-plan.js'));
const BF_FILE = path.join(ROOT, 'tools', 'o1286-backfill.js'), AP_FILE = path.join(ROOT, 'tools', 'o1286-backfill-apply.js');
const BF_SRC = fs.readFileSync(BF_FILE, 'utf8'), AP_SRC = fs.readFileSync(AP_FILE, 'utf8');

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };
const J = (x) => JSON.stringify(x);
const clone = (x) => JSON.parse(J(x));
// a copy of a tool (optionally mutated) that loads as itself
function loadTool(src, file) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'o1286-bf-test-')), f = path.join(dir, path.basename(file));
  fs.writeFileSync(f, src.replace(/path\.join\(__dirname, '\.\.'\)/g, J(ROOT)));
  try { return require(f); } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} }
}
const BF = require(BF_FILE), AP = require(AP_FILE);
const NEW = BF.loadCode(ROOT), LIVE = BF.loadCode(ROOT, { keepRejudge: true });   // the job as the backfill runs it / the job as it will run

const MIN = 60000, HR = 60 * MIN, T0 = 1764000000000, F = attest.SEG_FINAL, SUS = attest.SEG_SUSPENDED, V8 = { v7: true, quit: false, v8: true };
const SID = (n) => '7656119800' + String(n).padStart(7, '0');
const ONE = { L: 4500, Lm: 4500, s: 6, last: 0, run: 1 };
const rowOf = (x) => [x.L, x.Lm, x.s, x.last, x.run, -1];
const SEEDS = []; for (const o of [1, 2, -1, 0, -2, 1]) for (let s = 1 + 1000 * SEEDS.length; ; s++) if (PP.targetOffset(s) === o) { SEEDS.push(s); break; }
const tgt = (L, seed) => PP.elpTargetOfL8(L, seed);
function holder(m, st, n, fam, lp) {
  const p = m.pid(SID(n));
  st.hist[m.ratingHistKey(p, fam, 0)] = { best: [0, 0], runs: [[1, 44, T0, 2, 0, 44, T0, 1 | m.ELP_R_V8, 1, null, rowOf(ONE).concat([44]), rowOf(ONE), [rowOf(ONE)]]], old: [], t: T0 };
  st.hist[m.elpAllKey(p, 0)] = { lp, placed: 1, seedRun: [fam, 1], n: 5, ring: [], t: T0, lv8: { [fam]: ONE }, lvs8: { [fam]: [ONE] } };
  return p;
}
const H = (m, st, p, fam) => st.hist[m.ratingHistKey(p, fam || 'solo', 0)];
const runOf = (m, st, p, id, fam) => H(m, st, p, fam).runs.find((q) => (q[0] >>> 0) === id);
// what the job before O1286 would have left: no cell anywhere
function strip(st) { const o = clone(st); for (const k of Object.keys(o.hist)) { const h = o.hist[k]; if (!Array.isArray(h.runs)) continue; for (const r of h.runs) if (r.length > 13) r.splice(13); for (const g of (h.gone || [])) if (Array.isArray(g) && g.length > 4) g.splice(4); } return o; }
// player n: run 501 parked under its line, run 502 final; the pass after the grace gives 501 up (as a miss)
function givenUp(m, st, n, seed, lp) {
  const p = holder(m, st, n, 'solo', lp == null ? 4200 : lp), tA = tgt(ONE.L, seed || SEEDS[0]), at = T0 + 10 * MIN;
  m.ratingHistUpsert(st, p, 'solo', 0, 501, tA - 2, at, SUS, seed || SEEDS[0], V8);
  m.ratingHistUpsert(st, p, 'solo', 0, 502, tgt(ONE.L, SEEDS[1]), at + MIN, F, SEEDS[1], V8);
  return { p, tA, pass1: at + MIN + m.RATING.GIVEUP_MS + MIN };
}

// ---- [1] candidates ----
function sCand(bf) {
  const e = [], m = NEW, st = { hist: {}, elpTeam: {} };
  const a = givenUp(m, st, 1), b = givenUp(m, st, 2), u = givenUp(m, st, 3), w = givenUp(m, st, 4);
  m.elpSettleAll(st, 0, a.pass1);
  const last = strip(st);
  w.keep = runOf(m, st, w.p, 501)[13]; runOf(m, last, w.p, 501)[13] = w.keep;   // already carries its cell
  last.hist[m.elpAllKey(u.p, 0)].placed = 0;
  const mate = m.pid(SID(9)); last.elpTeam.k1 = { r: [a.p, mate], fam: 'duo', s: 0 };
  const r = bf.pickCandidates(last, m, 0, new Set([b.p + '|501']));
  const keys = [...r.cand.keys()].filter((k) => k.endsWith('|501'));
  if (J(keys) !== J([a.p + '|solo|501'])) e.push('candidates ' + J(keys.map((k) => k.slice(0, 8) + k.slice(k.indexOf('|')))));
  const f = r.cand.get(a.p + '|solo|502');   // its final came: a candidate too (planOf decides by when), marked
  if (!(f && f.fin === true && f.finAt > 0 && !r.cand.get(a.p + '|solo|501').fin)) e.push('the finished run ' + J(f));
  if ([...r.cand.keys()].some((k) => k.startsWith(u.p) || k.startsWith(b.p + '|solo|501'))) e.push('an unplaced player / a comp-passes run is a candidate');
  if (!(r.skipped.length === 1 && r.skipped[0][0] === b.p.slice(0, 8) && r.skipped[0][2] === 501 && r.skipped[0][3] === 'comp-passes')) e.push('skipped ' + J(r.skipped));
  if (!r.pids.has(mate)) e.push('the teammate did not ride along');
  if (r.cand.get(a.p + '|solo|501').d !== runOf(m, last, a.p, 501)[4]) e.push('the candidate carries another d');
  return e;
}

// ---- [2] the replay over a rush ----
// live history: s0 (both runs in, nothing settled) -> pass 1 gives 501 up -> run 503 ends inside the rush -> pass 2 settles it doubled
function history(withRush) {
  const m = LIVE, st = { hist: {}, elpTeam: {} }, g = givenUp(m, st, 11), s0 = strip(st);
  m.elpSettleAll(st, 0, g.pass1);
  const s1 = strip(st), tEnd = g.pass1 + HR, from = g.pass1 + 30 * MIN;
  m.ratingHistUpsert(st, g.p, 'solo', 0, 503, tgt(ONE.L, SEEDS[2]) + 1, tEnd, F, SEEDS[2], V8);
  if (withRush) m.__rush(2, from);
  try { m.elpSettleAll(st, 0, tEnd + MIN); } finally { m.__rush(1, null); }
  return { g, s0, s2: strip(st), kept: st, s1settled: s1, rush: [[from, tEnd + DAYMS, 2]] };
}
const DAYMS = 24 * HR;
function sReplay(bf, opt) {
  const e = [], o = opt || {}, h = history(true), m = NEW;
  if (!(runOf(m, h.s2, h.g.p, 503) && runOf(m, h.s2, h.g.p, 503)[3])) return ['run 503 did not settle in the live history'];
  const { cand, pids } = bf.pickCandidates(h.s2, m, 0, null), bk = bf.newBook(), rushAt = bf.rushOf(o.noRush ? [] : h.rush);
  // snapshots as the history has them: s0, s1 (after pass 1, with 503's segment already in: one commit per pass), s2
  const snaps = [h.s0, h.s1settled, h.s2].map((s) => bf.viewOf(s, pids));
  // the 503 segment arrives between the passes: the pass-2 snapshot carries it, the pass-1 one does not
  for (let i = 1; i < snaps.length; i++) bf.replayPass(m, bk, snaps[i - 1], snaps[i], i, pids, rushAt, 0);
  const pl = bf.planOf(cand, bk, 0), drift = [...bk.drift.values()].flat();
  if (drift.length) e.push('went off: ' + J(drift));
  if (pl.items.length !== 1) return e.concat(['plan ' + J(pl)]);
  const live = clone(h.s2), r = AP.applyPlan(pl, h.s2, live);
  if (r.done.length !== 1) e.push('apply ' + J(r));
  if (J(live) !== J(h.kept)) e.push('the live state with the cell written back is not the state the new code keeps (the rest byte for byte)');
  return e;
}

// ---- [5] runs that ended after the settle: by the boundary ----
// live history of the job before O1286 (the new code with no rejudge, cells stripped): s0 -> pass 1 gives 501 up -> its final ends on
// its line at tf -> pass 2 (the job settles nothing of it: it is settled)
function finHistory() {
  const m = NEW, st = { hist: {}, elpTeam: {} }, g = givenUp(m, st, 31), s0 = strip(st);
  m.elpSettleAll(st, 0, g.pass1);
  const s1 = strip(st), tf = g.pass1 + 2 * HR;
  m.ratingHistUpsert(st, g.p, 'solo', 0, 501, g.tA, tf, F, SEEDS[0], V8);
  m.elpSettleAll(st, 0, tf + MIN);
  return { g, tf, snaps: [s0, s1, strip(st)] };
}
function planFor(bf, h, finAfter) {
  const m = NEW, last = h.snaps[h.snaps.length - 1], { cand, pids } = bf.pickCandidates(last, m, 0, null), bk = bf.newBook();
  const views = h.snaps.map((s) => bf.viewOf(s, pids));
  for (let i = 1; i < views.length; i++) bf.replayPass(m, bk, views[i - 1], views[i], i, pids, bf.rushOf([]), 0);
  return bf.planOf(cand, bk, 0, finAfter);
}
function sFinished(bf) {
  const e = [], h = finHistory(), last = h.snaps[2];
  if (!((runOf(NEW, last, h.g.p, 501)[7] | 0) & 1)) return ['the history: 501 did not end'];
  { // ended after the boundary: written, and the next pass of the code as it will run pays it
    const pl = planFor(bf, h, h.tf - MIN);
    if (!(pl.items.length === 1 && pl.items[0].fin === true && pl.hand.length === 0)) return e.concat(['after the boundary: ' + J({ items: pl.items.length, hand: pl.hand })]);
    const live = clone(last), r = AP.applyPlan(pl, last, live);
    if (r.done.length !== 1) e.push('apply ' + J(r));
    const lp0 = live.hist[LIVE.elpAllKey(h.g.p, 0)].lp, out = LIVE.elpSettleAll(live, 0, h.tf + 2 * HR), rj = (out.rejudge || [])[0];
    if (!(rj && rj.why === 'paid' && live.hist[LIVE.elpAllKey(h.g.p, 0)].lp === lp0 + rj.give)) e.push('the next pass: ' + J(out.rejudge));
  }
  { // ended before the boundary: not written, on the hand list with what the rule would pay
    const pl = planFor(bf, h, h.tf + MIN);
    const hd = pl.hand[0];
    if (!(pl.items.length === 0 && pl.hand.length === 1 && hd.run === 501 && hd.D === h.g.tA && hd.give > 0)) e.push('before the boundary: ' + J({ items: pl.items.length, hand: pl.hand }));
    const pn = planFor(bf, h, null);
    if (pn.items.length || pn.hand.length !== 1) e.push('no boundary: ' + J({ items: pn.items.length, hand: pn.hand.length }));
  }
  return e;
}
// ---- [6] the points moved by a hand give-back between the passes ----
function sPoints(bf) {
  const h = finHistory(), m = NEW;
  // the history without the final, and a commit that only raises his points (as a give-back plan does)
  const s1 = h.snaps[1], c = clone(s1); c.hist[m.elpAllKey(h.g.p, 0)].lp += 30; c.hist[m.elpAllKey(h.g.p, 0)].t += MIN;
  const bare = planFor(bf, { snaps: [h.snaps[0], s1] }, null);
  if (bare.items.length !== 1) return ['without the give-back: ' + J(bare)];
  const pl = planFor(bf, { snaps: [h.snaps[0], s1, c] }, null);
  return pl.items.length === 0 && pl.left.some((x) => x[3] === 'drift' && /points/.test(J(x[4]))) ? [] : ['with the give-back: ' + J({ items: pl.items.length, left: pl.left })];
}
// ---- [9] a run the job kept open that pass ----
// 501 given up (cell) -> 504 ends, the job keeps it open that pass, the replay settles it -> the job settles it. The next pass starts from
//   the live state, so the replay settles 504 again: 501's shadow would walk through it twice. Its cell must not be written as it is.
function sKeptOpen(bf) {
  const e = [], m = NEW; let n = 0, drift = 0, fresh = 0;
  for (let lp = 0; lp <= 9900; lp += 99) for (const hit of [true, false]) {
    const st = { hist: {}, elpTeam: {} }, g = givenUp(m, st, 5000 + n, null, lp), s0 = strip(st);
    m.elpSettleAll(st, 0, g.pass1);
    const s1 = strip(st); if (!Array.isArray(runOf(m, st, g.p, 501)[13])) continue;
    const T4 = tgt(st.hist[m.elpAllKey(g.p, 0)].lv8.solo.L, SEEDS[2]);
    m.ratingHistUpsert(st, g.p, 'solo', 0, 504, hit ? T4 : Math.max(1, T4 - 4), g.pass1 + HR, hit ? F : SUS, SEEDS[2], V8);
    if (!hit) m.ratingHistUpsert(st, g.p, 'solo', 0, 505, 3, g.pass1 + HR + MIN, F, SEEDS[3], V8);   // 504 parked, 505 newer: 504 is given up later, as a miss, with a cell of its own
    const kept = strip(st), late = g.pass1 + HR + 2 * MIN + (hit ? 0 : m.RATING.GIVEUP_MS); kept.hist[m.elpAllKey(g.p, 0)].t = late;
    const x = clone(st); m.elpSettleAll(x, 0, late + HR);
    const truth = J(runOf(m, x, g.p, 501)[13]), own = runOf(m, x, g.p, 504)[13], s3 = strip(x);
    n++;
    for (const [snaps, label, must] of [[[s0, s1, kept, s3], 'kept open', false], [[s0, s1, s3], 'no pass between', true]]) {
      const pl = planFor(bf, { snaps }, null), it = pl.items.find((q) => q.run === 501);
      if (it && J(it.cell) !== truth) e.push(label + ' lp ' + lp + ' ' + hit + ': 501 gets ' + J(it.cell) + ', settled once ' + truth);
      if (must && !it) e.push(label + ' lp ' + lp + ' ' + hit + ': 501 left out ' + J(pl.left.filter((q) => q[2] === 501)));
      if (!must && !it) { if (pl.left.some((q) => q[2] === 501 && q[3] === 'drift')) drift++; else e.push(label + ' lp ' + lp + ': 501 in no list'); }
      if (!must && Array.isArray(own)) { const i4 = pl.items.find((q) => q.run === 504); if (i4) { if (J(i4.cell) !== J(own)) e.push('lp ' + lp + ': 504 gets ' + J(i4.cell) + ', the job ' + J(own)); else fresh++; } }
    }
  }
  // at 0 points: the kept-open run takes nothing from him, so the points of that pass agree -- his shadow goes down all the same, twice
  {
    const st = { hist: {}, elpTeam: {} }, p = holder(m, st, 6001, 'solo', 0), at = T0 + 10 * MIN, lpOf = () => st.hist[m.elpAllKey(p, 0)].lp, cellOf = () => J(runOf(m, st, p, 501)[13]);
    m.ratingHistUpsert(st, p, 'solo', 0, 501, tgt(ONE.L, SEEDS[0]) - 2, at, SUS, SEEDS[0], V8);
    m.ratingHistUpsert(st, p, 'solo', 0, 502, 3, at + MIN, F, SEEDS[1], V8);
    const t = at + MIN + m.RATING.GIVEUP_MS + MIN, snaps = [strip(st)];
    m.elpSettleAll(st, 0, t); snaps.push(strip(st));
    const l0 = lpOf(), before = cellOf();
    m.ratingHistUpsert(st, p, 'solo', 0, 504, 3, t + HR, F, SEEDS[2], V8);
    const kept = strip(st); kept.hist[m.elpAllKey(p, 0)].t = t + HR + MIN; snaps.push(kept);
    m.elpSettleAll(st, 0, t + 2 * HR); snaps.push(strip(st));
    if (l0 !== 0 || lpOf() !== 0 || cellOf() === before) e.push('at 0 points, the setup: ' + J([l0, lpOf(), before, cellOf()]));
    const it = planFor(bf, { snaps }, null).items.find((q) => q.run === 501);
    if (it && J(it.cell) !== cellOf()) e.push('at 0 points: 501 gets ' + J(it.cell) + ', settled once ' + cellOf());
  }
  if (n < 120 || drift < 100) e.push('the setup: ' + n + ' worlds, 501 on the drift list in ' + drift);
  sKeptOpen.seen = n + ' worlds, 501 to the hand-read list in ' + drift + ', 504 with its own cell in ' + fresh;
  return e.slice(-4);
}
// ---- [10] the catch-up of the pass (rules-cfg.json as that commit held it) ----
function sCatch(bf) {
  const e = [], m = NEW, fx = JSON.parse(fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'o1286-rejudge-real.json'), 'utf8')), on = { ELP_CATCH: 0.2, ELP_CATCH_TOP: 0.6 };
  const tab = fx.cases.flatMap((c) => c.S.elpTab || []).find((x) => x.byFam && x.byFam.solo && x.byFam.solo.N >= 200 && x.key.startsWith('[8,'));
  let seen = 0;
  try {
    for (let lp = 300; lp < 4000 && seen < 3; lp += 150) {
      const st = { hist: {}, elpTeam: {}, elpTab: [Object.assign({}, tab, { season: 0, ms: T0 - 86400000 })], elpCatch: [1, T0] }, g = givenUp(m, st, 7000 + lp, null, lp), s0 = strip(st);
      m.__cfg(on); m.elpSettleAll(st, 0, g.pass1); const s1 = strip(st);
      m.ratingHistUpsert(st, g.p, 'solo', 0, 504, tgt(st.hist[m.elpAllKey(g.p, 0)].lv8.solo.L, SEEDS[2]), g.pass1 + HR, F, SEEDS[2], V8);
      const out = m.elpSettleAll(st, 0, g.pass1 + HR + MIN), truth = runOf(m, st, g.p, 501)[13], s2 = strip(st);
      if (!out.some((x) => x.catchUp) || !Array.isArray(truth)) continue;
      seen++;
      const a = planFor(bf, { snaps: [s0, s1, s2] }, null).items.find((x) => x.run === 501);
      if (!a || J(a.cell) !== J(truth)) e.push('lp ' + lp + ', the catch-up of the pass set: ' + J(a && a.cell) + ', the job ' + J(truth));
      m.__cfg(null); const b = planFor(bf, { snaps: [s0, s1, s2] }, null);
      if (b.items.some((x) => x.run === 501)) e.push('lp ' + lp + ': replayed without the catch-up and still trusted');
    }
  } finally { m.__cfg(null); }
  if (seen < 3) e.push('only ' + seen + ' worlds took a catch-up');
  const all = Object.assign({}, PP.DEFAULTS, on), full = {}; for (const k of PP.CFG_KEYS) full[k] = all[k];
  const got = [J({ rev: 1, vals: full }), J({ rev: 1, vals: Object.assign({}, full, { ELP_CATCH: 7 }) }), '{nope', null].map((x) => bf.cfgVals(x).ELP_CATCH);
  if (J(got) !== J([0.2, 0, 0, 0])) e.push('the numbers of a commit (good / out of range / not JSON / none): ' + J(got));
  return e;
}
// ---- [12] a pass whose numbers are not the replay's ----
// B's 501 is given up by pass 1; A's by pass 2, with a run that ends short: no run of pass 2 reaches its line, so it settles the same with the
//   catch-up on or off -- A's cell does not. The job ran both passes with it off. B settles nothing in pass 2.
function numbersWorld(k) {
  const m = NEW, fx = JSON.parse(fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'o1286-rejudge-real.json'), 'utf8'));
  const tab = fx.cases.flatMap((c) => c.S.elpTab || []).find((x) => x.byFam && x.byFam.solo && x.byFam.solo.N >= 200 && x.key.startsWith('[8,'));
  const st = { hist: {}, elpTeam: {}, elpTab: [Object.assign({}, tab, { season: 0, ms: T0 - 86400000 })] }, snaps = [], lp = 600 + 150 * k;
  const p = holder(m, st, 9200 + k, 'solo', lp);   // A is there from the start (the job wrote his points entry long before)
  const b = givenUp(m, st, 9100 + k, null, lp); snaps.push(strip(st));
  m.elpSettleAll(st, 0, b.pass1); snaps.push(strip(st));
  const at = b.pass1 + HR, t2 = at + MIN + m.RATING.GIVEUP_MS + MIN;
  m.ratingHistUpsert(st, p, 'solo', 0, 501, tgt(ONE.L, SEEDS[0]) - 2, at, SUS, SEEDS[0], V8);
  m.ratingHistUpsert(st, p, 'solo', 0, 502, 3, at + MIN, F, SEEDS[1], V8);
  const s = clone(st); m.elpSettleAll(st, 0, t2); snaps.push(strip(st));
  m.__cfg({ ELP_CATCH: 0.2, ELP_CATCH_TOP: 0.6 }); m.elpSettleAll(s, 0, t2); m.__cfg(null);
  const a = p, rows = (x) => J(strip(x).hist);
  return { a, b: b.p, snaps, cellA: runOf(m, st, a, 501)[13], cellB: runOf(m, st, b.p, 501)[13], blind: rows(s) === rows(st) && J(runOf(m, s, a, 501)[13]) !== J(runOf(m, st, a, 501)[13]) };
}
const CATCH = { ELP_CATCH: 0.2, ELP_CATCH_TOP: 0.6 };
function sNumbers(bf) {
  const e = [], m = NEW; let blind = 0;
  for (let k = 0; k < 8; k++) {
    const w = numbersWorld(k); if (w.blind) blind++;
    for (const [label, on2, why2, trusted] of [['the replay as the job ran', false, null, true], ['the catch-up on in the replay of pass 2, off in the job', true, null, false], ['rules-cfg.json moved on the way into pass 2', false, 'moved', false]]) {
      const last = w.snaps[2], { cand, pids } = bf.pickCandidates(last, m, 0, null), bk = bf.newBook(), views = w.snaps.map((x) => bf.viewOf(x, pids));
      try { bf.replayPass(m, bk, views[0], views[1], 1, pids, bf.rushOf([]), 0, null); if (on2) m.__cfg(CATCH); bf.replayPass(m, bk, views[1], views[2], 2, pids, bf.rushOf([]), 0, why2); } finally { m.__cfg(null); }
      const pl = bf.planOf(cand, bk, 0, null), ia = pl.items.find((x) => x.pid === w.a && x.run === 501), ib = pl.items.find((x) => x.pid === w.b && x.run === 501);
      if (!ib || J(ib.cell) !== J(w.cellB)) e.push(k + ' ' + label + ': B, who settled nothing in it, gets ' + J(ib && ib.cell));
      if (trusted ? !(ia && J(ia.cell) === J(w.cellA)) : !!ia) e.push(k + ' ' + label + ': A gets ' + J(ia && ia.cell) + ', the job ' + J(w.cellA));
      if (!trusted && !pl.left.some((x) => x[0] === w.a.slice(0, 8) && x[2] === 501 && x[3] === 'drift')) e.push(k + ' ' + label + ': A is on no list');
    }
  }
  if (blind < 3) e.push('the setup: the points show nothing while the cell moves in ' + blind + ' worlds only');
  const E = J(bf.ymlEnv('      ELP_PUB_VER: \'8\'\n      ELP_X: 5\n      OTHER: 1\n')), n = { cfg: 'a', env: E };
  if (E !== J([['ELP_PUB_VER', '8'], ['ELP_X', '5']])) e.push('the ELP_* of a workflow: ' + E);
  const got = [bf.numbersWhy(n, n, E), bf.numbersWhy({ cfg: 'b', env: E }, n, E), bf.numbersWhy({ cfg: null, env: E }, n, E), bf.numbersWhy({ cfg: 'a', env: '[]' }, n, E), bf.numbersWhy(n, n, '[]')].map((x) => x !== null);
  if (J(got) !== J([false, true, true, true, true])) e.push('numbersWhy (same / cfg moved / cfg new / ELP_* moved / not this code\'s): ' + J(got));
  return e.slice(0, 4);
}
// the command itself over a git history of the three states: which commit's numbers it reads
function sCommand(file) {
  const { execFileSync } = require('child_process'), e = [], w = numbersWorld(2), YML = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'validate.yml'), 'utf8');
  const full = {}; for (const k of PP.CFG_KEYS) full[k] = PP.DEFAULTS[k];
  const off = J({ rev: 1, vals: full }), off2 = J({ rev: 2, vals: Object.assign({}, full, { ELP_CATCH_TOP: CATCH.ELP_CATCH_TOP === full.ELP_CATCH_TOP ? 0.5 : CATCH.ELP_CATCH_TOP }) }), on = J({ rev: 2, vals: Object.assign({}, full, CATCH) });
  const ymlOld = YML.replace(/^(\s*ELP_PUB_VER:\s*)'8'/m, "$1'7'"); if (ymlOld === YML) return ['the workflow has no ELP_PUB_VER 8 line'];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'o1286-bf-git-'));
  try {
    let n = 0;
    const run = (cfgs, ymls, gap) => {   // a commit a state; gap = a commit of the state file between passes 1 and 2 that moves nothing of theirs
      const d = path.join(dir, 'r' + (n++)), g = (a) => execFileSync('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', '-c', 'core.autocrlf=false'].concat(a), { stdio: 'pipe' });
      fs.mkdirSync(path.join(d, '.github', 'workflows'), { recursive: true }); g(['init', '-q']);
      const put = (st, i) => { fs.writeFileSync(path.join(d, 'endless-solo.json'), J(st)); fs.writeFileSync(path.join(d, 'rules-cfg.json'), cfgs[i]); fs.writeFileSync(path.join(d, '.github', 'workflows', 'validate.yml'), ymls[i]); g(['add', '-A']); g(['commit', '-q', '-m', 's' + i]); };
      put(w.snaps[0], 0); put(w.snaps[1], 1); if (gap) put(Object.assign({}, w.snaps[1], { pad: 1 }), 2); put(w.snaps[2], 2);
      const out = path.join(d, 'plan.json'), env = Object.assign({}, process.env, { STATE_SALT: 's' });
      execFileSync(process.execPath, [file, d, out, '--code=' + ROOT, '--comp=none', '--rush=off', '--since=2000-01-01T00:00:00Z', '--ref=HEAD'], { env, stdio: 'pipe' });
      const pl = JSON.parse(fs.readFileSync(out, 'utf8')), has = (p) => pl.items.some((x) => x.pid === p && x.run === 501);
      return J([has(w.a), has(w.b), pl.numbers.length]);
    };
    const Y = [YML, YML, YML];
    for (const [label, got, want] of [['nothing moved', run([off, off, off], Y), [true, true, 0]], ['rules-cfg.json moved into pass 2', run([off, off, off2], Y), [false, true, 1]], ['it moved one commit before pass 2', run([off, off, off2], Y, true), [true, true, 0]],
      ['the file says on, the job ran with it off', run([off, off, on], Y, true), [false, true, 1]], ['the ELP_* of the workflow moved into pass 2', run([off, off, off], [ymlOld, ymlOld, YML]), [false, false, 2]]]) if (got !== J(want)) e.push(label + ': A / B written, passes named ' + got + ', want ' + J(want));
  } catch (err) { e.push('the command: ' + String((err.stderr && String(err.stderr)) || err).slice(0, 300)); }
  finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (err) {} }
  return e;
}
// ---- [11] a run with a cell that later runs pushed out of the table ----
function sAway(bf) {
  const e = [], m = NEW;
  for (const ends of [true, false]) {
    const st = { hist: {}, elpTeam: {} }, g = givenUp(m, st, ends ? 8001 : 8002), snaps = [strip(st)];
    m.elpSettleAll(st, 0, g.pass1); snaps.push(strip(st));
    let t = g.pass1 + HR;
    if (ends) { m.ratingHistUpsert(st, g.p, 'solo', 0, 501, g.tA, t, F, SEEDS[0], V8); snaps.push(strip(st)); t += HR; }
    for (let i = 0; i < 12; i++) { m.ratingHistUpsert(st, g.p, 'solo', 0, 600 + i, tgt(st.hist[m.elpAllKey(g.p, 0)].lv8.solo.L, SEEDS[i % 6]), t, F, SEEDS[i % 6], V8); m.elpSettleAll(st, 0, t + MIN); snaps.push(strip(st)); t += HR; }
    if (runOf(m, st, g.p, 501)) { e.push('the setup: 501 is still in the table'); continue; }
    const pl = planFor(bf, { snaps }, null), a = pl.away.filter((x) => x.run === 501);
    if (a.length !== 1 || !a[0].last || a[0].last.fin !== ends || a[0].last.D !== (ends ? g.tA : g.tA - 2)) e.push('ends ' + ends + ': ' + J(a));
    else if ((a[0].give > 0) !== ends) e.push('ends ' + ends + ': would pay ' + a[0].give);
    if (pl.items.concat(pl.hand).some((x) => x.run === 501)) e.push('ends ' + ends + ': a run out of the table is written');
  }
  return e;
}
// ---- [7] the rush guard ----
function sGuard(bf) {
  const e = [], m = NEW, inW = Date.parse('2026-12-30T00:00:00Z'), outW = Date.parse('2026-12-10T00:00:00Z');
  if (!bf.rushGuard(m, inW, undefined)) e.push('inside the window without --rush: not refused');
  if (bf.rushGuard(m, inW, 'off')) e.push('--rush=off refused');
  if (bf.rushGuard(m, inW, '1:2:2')) e.push('a given window refused');
  if (bf.rushGuard(m, outW, undefined)) e.push('outside the window refused');
  return e;
}

// ---- [8] a pass's teammates join the replay ----
function sTeam(bf) {
  const e = [], pids = new Set(['a']);
  const st = { elpTeam: { t1: { r: ['x', 'a'] }, t2: { r: ['y', 'x'] }, t3: { r: ['z', 'w'] }, bad: null } };
  if (bf.teamGrow(st, pids) !== true || J([...pids].sort()) !== J(['a', 'x', 'y'])) e.push('grown to ' + J([...pids]));
  if (bf.teamGrow(st, pids) !== false) e.push('a second call grew again');
  return e;
}

// ---- [3] the apply ----
function world() {
  const m = NEW, st = { hist: {}, elpTeam: {} }, ps = [];
  for (let n = 21; n <= 25; n++) ps.push(givenUp(m, st, n));
  // player 25 parks a second run too, given up by the same pass
  m.ratingHistUpsert(st, ps[4].p, 'solo', 0, 504, tgt(ONE.L, SEEDS[3]) - 3, T0 + 13 * MIN, SUS, SEEDS[3], V8);
  m.ratingHistUpsert(st, ps[4].p, 'solo', 0, 505, 30, T0 + 14 * MIN, F, SEEDS[4], V8);
  m.elpSettleAll(st, 0, ps[0].pass1 + 5 * MIN);
  const kept = clone(st), head = strip(st), items = [];
  for (const g of ps) for (const r of H(m, kept, g.p).runs) if (Array.isArray(r[13])) items.push({ pid: g.p, fam: 'solo', season: 0, run: r[0] >>> 0, d: r[4] | 0, gone: false, cell: r[13] });
  // player 24's run moves into gone: its cell goes to g[4]
  const h24 = H(m, head, ps[3].p), i24 = h24.runs.findIndex((r) => (r[0] >>> 0) === 501), r24 = h24.runs[i24];
  h24.gone = (h24.gone || []).concat([[r24[0], r24[4], r24[8], r24[3]]]); h24.runs.splice(i24, 1);
  const it24 = items.find((x) => x.pid === ps[3].p); it24.gone = true;
  return { m, ps, kept, head, plan: { items } };
}
function sApply(ap) {
  const e = [], w = world(), m = w.m;
  if (w.plan.items.length !== 6) return ['the world carries ' + w.plan.items.length + ' cells, want 6'];
  { // all written, cells only
    const live = clone(w.head), r = ap.applyPlan(w.plan, w.head, live);
    if (r.done.length !== 6 || r.skip.length) e.push('first apply ' + J(r));
    const back = strip(live);
    if (J(back) !== J(w.head)) e.push('something besides the cells moved');
    const g = (H(m, live, w.ps[3].p).gone || []).find((x) => (x[0] >>> 0) === 501);
    if (!(g && Array.isArray(g[4]) && g[5] === 0)) e.push('the gone run got ' + J(g));
    const two = H(m, live, w.ps[4].p).runs.filter((x) => x.length > 13).length;
    if (two !== 2) e.push('the player with two runs got ' + two + ' cell(s)');
    // twice: nothing
    const again = clone(live), r2 = ap.applyPlan(w.plan, w.head, again);
    if (r2.done.length || r2.skip.length || r2.already.length !== 6 || J(again) !== J(live)) e.push('second apply ' + J(r2));
  }
  { // a person moved since the plan (played again) -> skipped whole, the others written
    const live = clone(w.head);
    w.m.ratingHistUpsert(live, w.ps[4].p, 'solo', 0, 506, 12, T0 + DAYMS, SUS, SEEDS[5], V8);
    const r = ap.applyPlan(w.plan, w.head, live);
    if (!(r.done.length === 4 && r.skip.length === 2 && r.skip.every((x) => /moved/.test(x[1])) && J(r.moved) === J([w.ps[4].p.slice(0, 8)]))) e.push('moved person ' + J(r));
    if (H(m, live, w.ps[4].p).runs.some((x) => x.length > 13)) e.push('the moved person got a cell');
  }
  { // a d that moved / a run finished since (the head moved with it: the person-level guard alone would not see it)
    const head = clone(w.head), r0 = runOf(m, head, w.ps[0].p, 501), r1 = runOf(m, head, w.ps[1].p, 501);
    r0[4] += 5; r1[7] |= 1;
    const live = clone(head), r = ap.applyPlan(w.plan, head, live);
    const why = Object.fromEntries(r.skip.map(([t, y]) => [t.slice(0, 8), y]));
    if (!(/^d /.test(why[w.ps[0].p.slice(0, 8)] || '') && /finished/.test(why[w.ps[1].p.slice(0, 8)] || '') && r.done.length === 4)) e.push('d / finished ' + J(r));
  }
  return e;
}

// ---- run ----
console.log('-- [1]-[3] --');
const R1 = sCand(BF), R2 = sReplay(BF), R2n = sReplay(BF, { noRush: true }), R3 = sApply(AP);
T('[1] candidates: a settled run of a placed player (an open miss, a finished run marked); not a run with a cell / an unplaced player; comp-passes skipped whole; the teammate rides along', R1.length === 0, R1.join(' | '));
T('[2] the replay sets the rush per pass: no drift, and the cell written back = the state the new code keeps (the rest byte for byte)', R2.length === 0, R2.join(' | '));
T('[2] without the rush the pass goes off and the cell is not trusted', R2n.length > 0 && /went off/.test(R2n.join(' ')), R2n.join(' | '));
T('[3] the apply: cells only, twice = nothing, a moved person skipped whole, a moved d / a finished run skipped, gone gets g[4] / g[5], two runs both', R3.length === 0, R3.join(' | '));
const R5 = sFinished(BF), R6 = sPoints(BF), R7 = sGuard(BF), R8 = sTeam(BF), R9 = sKeptOpen(BF), R10 = sCatch(BF), R11 = sAway(BF), R12 = sNumbers(BF), R12c = sCommand(BF_FILE);
T('[12] a pass whose numbers are not the replay\'s (the switch, rules-cfg.json, ELP_*): who settled in it loses his open cells, the others keep theirs', R12.length === 0, R12.join(' | '));
T('[12] the command reads them from the pass\'s own commit and the one right before it', R12c.length === 0, R12c.join(' | '));
T('[11] a run with a cell that left the table is named for the hand list, with what the rule would pay when it had ended on its line; never written', R11.length === 0, R11.join(' | '));
T('[10] a pass is replayed with the catch-up the job had that day; without it a caught-up player goes off', R10.length === 0, R10.join(' | '));
T('[5] a run that ended after --finished-after gets its cell and the next pass pays it; one that ended before goes to the hand list (what the rule pays today)', R5.length === 0, R5.join(' | '));
T('[6] a pass that moved his points by more than its settles (a hand give-back) distrusts the cells he had open', R6.length === 0, R6.join(' | '));
T('[7] a replay reaching the closing rush window without --rush is refused; --rush=off / a given window / a time outside it pass', R7.length === 0, R7.join(' | '));
T('[8] the teammates of a pass\'s team runs join the replay (closed over), once', R8.length === 0, R8.join(' | '));
T('[9] a run the job kept open that the replay settles: no open cell of his is written (named on the drift list); without such a pass the cell is the one settled once (' + sKeptOpen.seen + ')', R9.length === 0, R9.join(' | '));

// ---- [4] mutations ----
console.log('-- [4] mutations --');
function red(label, src, file, anchor, repl, check) {
  if (src.indexOf(anchor) < 0) { T(label + ': mutation anchor missing: ' + anchor.slice(0, 90), false); return; }
  let r = false, why = ''; try { r = check(loadTool(src.split(anchor).join(repl), file)).length > 0; } catch (err) { why = String(err); }   // a copy that does not load / a check that throws is no catch
  T('[4] mutation "' + label + '" turns its check red', r, why);
}
{ // the control: the copies the mutations are made from pass as they are
  const bf = loadTool(BF_SRC, BF_FILE), ap = loadTool(AP_SRC, AP_FILE), r = [sCand, sFinished, sPoints, sGuard, sTeam, sKeptOpen, sCatch, sAway, sNumbers].flatMap((f) => f(bf));
  T('[4] the unmutated copies load and pass', r.length === 0 && typeof ap.applyPlan === 'function', r.join(' | '));
}
red('comp-passes not skipped', BF_SRC, BF_FILE, "if (skip.has(a[0] + '|' + (r[0] >>> 0))) { skipped.push([a[0].slice(0, 8), a[1], r[0] >>> 0, 'comp-passes']); continue; }", '', sCand);
red('a run with a cell is a candidate again', BF_SRC, BF_FILE, '!((r[7] | 0) & v.ELP_R_V8) || r.length > 13) continue;', '!((r[7] | 0) & v.ELP_R_V8)) continue;', sCand);
red('the replay never sets the rush', BF_SRC, BF_FILE, 'const [rx, ra] = rushAt(t); v.__rush(rx, ra);', '', sReplay);
red('the carried cells not put back into the pass', BF_SRC, BF_FILE, 'if (c && !c.gone && r[3] === 2) { while (r.length < 13) r.push(null); r[13] = clone_(c.cell); }', '', sReplay);
red('no person guard', AP_SRC, AP_FILE, "if (isMoved(it.pid)) { skip.push([tag, 'person moved since the plan']); movedSkip.add(it.pid.slice(0, 8)); continue; }", '', sApply);
red('no already check (a rerun reads as moved)', AP_SRC, AP_FILE, 'if (row && (it.gone ? Array.isArray(row[4]) : row.length > 13)) { already.push(tag); continue; }', '', sApply);
red('no d check', AP_SRC, AP_FILE, "if ((row[4] | 0) !== (it.d | 0)) { skip.push([tag, 'd ' + row[4] + ' != plan ' + it.d]); continue; }", '', sApply);
red('no finished check', AP_SRC, AP_FILE, "if (((row[7] | 0) & 1) && !it.fin) { skip.push([tag, 'finished since']); continue; }", '', sApply);
red('finished runs never candidates', BF_SRC, BF_FILE, "if (r[3] !== 2 || !((r[7] | 0) & v.ELP_R_V8) || r.length > 13) continue;", "if (r[3] !== 2 || !((r[7] | 0) & v.ELP_R_V8) || ((r[7] | 0) & 1) || r.length > 13) continue;", sFinished);
red('finished runs written whatever their end', BF_SRC, BF_FILE, 'if (c.fin && !(finAfter != null && c.finAt >= finAfter)) {', 'if (false) {', sFinished);
red('the points not checked', BF_SRC, BF_FILE, "if ((s.lp | 0) !== (lq.lp | 0)) offIn(", 'if (false) offIn(', sPoints);
red('a pass with a kept-open run let through', BF_SRC, BF_FILE, 'for (const [p, n] of extra) offIn(', 'if (false) for (const [p, n] of extra) offIn(', sKeptOpen);
red('runs out of the table not named', BF_SRC, BF_FILE, 'return { items, left, hand, away };', 'return { items, left, hand, away: [] };', sAway);
red('the switch of the job not compared', BF_SRC, BF_FILE, '(here !== q.catchOn ?', '(false ?', sNumbers);
red('numbers that moved let through', BF_SRC, BF_FILE, 'const why = numWhy || ', 'const why = ', sNumbers);
red('everybody goes off, settled or not', BF_SRC, BF_FILE, 'for (const p of settled) offIn(', 'for (const p of pids) offIn(', sNumbers);
red('rules-cfg.json not compared', BF_SRC, BF_FILE, 'if (before.cfg !== now.cfg)', 'if (false)', sNumbers);
red('ELP_* of another code let through', BF_SRC, BF_FILE, 'if (now.env !== codeEnv)', 'if (false)', sNumbers);
{ // the command's own line: the mutated tool runs as a file of its own
  const a = ', rushAt, SEASON, numbersWhy(before, now, codeEnv));', dir = fs.mkdtempSync(path.join(os.tmpdir(), 'o1286-bf-cmd-')), file = path.join(dir, 'o1286-backfill.js');
  let r = [], why = ''; try { fs.writeFileSync(file, BF_SRC.split(a).join(', rushAt, SEASON);').replace(/path\.join\(__dirname, '\.\.'\)/g, J(ROOT))); r = sCommand(file); } catch (err) { why = String(err); } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (err) {} }
  T('[4] mutation "the command does not say so" turns its check red', BF_SRC.split(a).length === 2 && r.length > 0 && !r.some((x) => /^the command: /.test(x)), why || r.join(' | '));
}
red('no rush guard', BF_SRC, BF_FILE, 'return from != null && t >= from ?', 'return false ?', sGuard);
red('teammates never added', BF_SRC, BF_FILE, 'for (const p of e.r) if (!pids.has(p)) { pids.add(p); grew = true; }', ';', sTeam);

console.log(failN ? 'FAIL (o1286-backfill) ' + failN : 'PASS (o1286-backfill)');
process.exit(failN ? 1 : 0);
