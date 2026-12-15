'use strict';
// ============================================================
// elp-level-ratchet.js -- O1298 (2026-12-15): competitive endless (version 8), the level a
//   settle carries to the next run (elpLvChoose08), on the REAL ratingHistUpsert / elpSettleAll.
//   The job may hold several readings of a level (c.lvs8). It used to carry the LOWEST step of all it kept, also the MISS of a
//   reading with a deeper target than the one his client showed. Two readings then traded places every run: the low one's pass went
//   up, the high one's miss came down under it, the row showed that one -- and a player who passed every run got the same target for
//   ever (the master gate reads that level). Checked:
//   [1] a placed player with two readings; his client reads the row before each run and passes: every run rises, the pass is
//       judged on the target he saw, the set closes to one reading
//   [2] the same for a team of three whose members each hold two readings
//   [3] a miss is still a miss: the level his row showed steps down; past that level's target, the other reading's step
//   [4] a client that does not read its row between runs (its own chain, from either reading): no run it ended at its target is
//       judged a miss, over every outcome of four runs
//   [5] a placement run still carries the lowest step of all kept
//   [6] mutations: the carry of before / the miss side / the set dropped turn them red
//   [7] (O1300, 2026-12-15) the order of the three choices where the row's own reading is ruled out: another state that ends exactly
//       at the depth before a deeper one's lower miss; his own state on another team line before another lower state of his; the own
//       reading first even where another one ends exactly at the depth
// ============================================================
const path = require('path'), fs = require('fs'), os = require('os');
for (const k of ['ELP_PUB_VER', 'ELP_CUTOVER_MS', 'ELP_DEV_VER', 'ELP_IDLE_MS', 'PT_MODE', 'SEASON_NOW', 'COUCH_DUO']) delete process.env[k];
process.env.STATE_SALT = 's';
process.env.RULES_CFG_FILE = require('path').join(require('os').tmpdir(), 'no-rules-cfg-' + process.pid, 'rules-cfg.json');   // O1247: never the live remote numbers (data), also when this file is run directly
const ROOT = path.join(__dirname, '..');
const v = require(path.join(ROOT, 'validate.js'));
const attest = require(path.join(ROOT, 'attest.js'));
const PP = require(path.join(ROOT, 'points-plan.js'));
const SRC = fs.readFileSync(path.join(ROOT, 'validate.js'), 'utf8');

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };
const J = (x) => JSON.stringify(x);
const MIN = 60000, T0 = 1764000000000, F = attest.SEG_FINAL, V8 = { v7: true, quit: false, v8: true };
const SID = (n) => '7656119800' + String(n).padStart(7, '0');
const S = (L, Lm, s, last, run) => ({ L, Lm, s, last, run });
const LOW = S(4350, 4440, 6, 0, 1), HIGH = S(4668, 4570, 6, 1, 1);   // one pass apart: the pair that traded places
const SEEDS = []; for (const o of [1, 2, -1, 0, -2, 1]) for (let s = 1 + 1000 * SEEDS.length; ; s++) if (PP.targetOffset(s) === o) { SEEDS.push(s); break; }   // run seeds of every target offset

const rowOf = (x) => [x.L, x.Lm, x.s, x.last, x.run, -1];
// a placed player of family fam holding these version 8 readings (the first = the row's)
function holder(m, st, n, fam, set, lp) {
  const p = m.pid(SID(n));
  st.hist[m.ratingHistKey(p, fam, 0)] = { best: [0, 0], runs: [[1, 44, T0, 2, 0, 44, T0, 1 | m.ELP_R_V8, 1, null, rowOf(set[0]).concat([44]), rowOf(set[0]), set.map(rowOf)]], old: [], t: T0 };   // a settled run that left these readings (a team run reads the members' runs)
  st.hist[m.elpAllKey(p, 0)] = { lp, placed: 1, seedRun: [fam, 1], n: 5, ring: [], t: T0, lv8: { [fam]: set[0] }, lvs8: { [fam]: set.slice() } };
  return p;
}
const C = (m, st, p) => st.hist[m.elpAllKey(p, 0)];
const runOf = (m, st, p, fam, id) => st.hist[m.ratingHistKey(p, fam, 0)].runs.find((q) => (q[0] >>> 0) === id);

function sReport(m) {
  const e = [], st = { hist: {} }, p = holder(m, st, 1, 'solo', [LOW, HIGH], 4200);
  SEEDS.forEach((seed, i) => {
    const row = C(m, st, p).lv8.solo, Tt = PP.elpTargetOfL8(row.L, seed), at = T0 + (10 + 100 * i) * MIN;
    m.ratingHistUpsert(st, p, 'solo', 0, 501 + i, Tt, at, F, seed, V8);
    m.elpSettleAll(st, 0, at + MIN);
    const r = runOf(m, st, p, 'solo', 501 + i), now = C(m, st, p).lv8.solo;
    if (!r || r[3] !== 2 || r[5] !== Tt) e.push('run ' + (i + 1) + ' judged against ' + (r && r[5]) + ', he saw ' + Tt);
    if (!(now.L > row.L) || now.last !== 1) e.push('run ' + (i + 1) + ' passed at ' + Tt + ', the level went ' + row.L + ' -> ' + now.L);
  });
  if (C(m, st, p).lvs8.solo.length !== 1) e.push('the set did not close: ' + J(C(m, st, p).lvs8.solo));
  return e;
}

function sTeam(m) {
  const e = [], st = { hist: {} };
  const ps = [1, 2, 3].map((i) => holder(m, st, 10 + i, 'trio', [S(LOW.L - 40 * i, LOW.Lm, 6, 0, 1), S(HIGH.L - 40 * i, HIGH.Lm, 6, 1, 1)], 4200));
  SEEDS.forEach((seed, i) => {
    const before = ps.map((p) => C(m, st, p).lv8.trio.L), Tt = PP.elpTargetOfL8(Math.max(...before), seed), at = T0 + (10 + 100 * i) * MIN, rid = 601 + i;
    m.elpTeamNote(st, rid, ps, 'trio', 0, at);
    for (const p of ps) m.ratingHistUpsert(st, p, 'trio', 0, rid, Tt, at, F, seed, V8);
    m.elpSettleAll(st, 0, at + MIN);
    ps.forEach((p, k) => { const now = C(m, st, p).lv8.trio; if (!(now.L > before[k])) e.push('team run ' + (i + 1) + ' passed at ' + Tt + ', seat ' + k + ' went ' + before[k] + ' -> ' + now.L); });
  });
  return e;
}

function sMiss(m) {
  const e = [], seed = SEEDS[0];
  const tl = PP.elpTargetOfL8(LOW.L, seed), th = PP.elpTargetOfL8(HIGH.L, seed);
  if (!(th > tl + 1)) return ['the two targets are not apart: ' + tl + ' / ' + th];
  for (const depth of [tl - 1, tl - 3, 20, tl + 1]) {   // tl + 1: past the low one's target, short of the high one's: the high one alone, a miss
    const st = { hist: {} }, p = holder(m, st, 1, 'solo', [LOW, HIGH], 4200), at = T0 + 10 * MIN;
    m.ratingHistUpsert(st, p, 'solo', 0, 701, depth, at, F, seed, V8);
    m.elpSettleAll(st, 0, at + MIN);
    const from = depth > tl ? [HIGH] : [LOW, HIGH], want = from.map((x) => PP.elpLevelStep8(x, { pass: false, depth, T: 0, quit: false, placing: -1 })).sort((a, b) => a.L - b.L)[0];
    if (J(C(m, st, p).lv8.solo) !== J(want)) e.push('a miss at ' + depth + ' carried ' + J(C(m, st, p).lv8.solo) + ', not ' + J(want));
  }
  return e;
}

function sNoRow(m, out) {
  const e = []; let ends = 0;
  const outs = (Tc) => [Tc, Tc - 1, Tc - 4];   // Tc - 4: the low reading's target when his client holds the high one (a death taken for a pass; his own chain has to go on)
  for (const start of [LOW, HIGH]) for (let code = 0; code < 81; code++) {
    const st = { hist: {} }, p = holder(m, st, 1, 'solo', [LOW, HIGH], 4200);
    let x = start, c = code; const tag = [];
    for (let i = 0; i < 4; i++) {
      const k = c % 3; c = (c - k) / 3;
      const Tc = PP.elpTargetOfL8(x.L, SEEDS[i]), depth = outs(Tc)[k], at = T0 + (10 + 100 * i) * MIN;
      tag.push(k ? 'd' + depth : 'p' + depth);
      m.ratingHistUpsert(st, p, 'solo', 0, 801 + i, depth, at, F, SEEDS[i], V8);
      m.elpSettleAll(st, 0, at + MIN);
      const r = runOf(m, st, p, 'solo', 801 + i);
      if (!k) { ends++; if (!r || r[5] > depth) e.push((start === LOW ? 'low ' : 'high ') + tag.join('/') + ': ended at his target ' + depth + ', judged against ' + (r && r[5])); }
      x = PP.elpLevelStep8(x, { pass: !k, depth, T: Tc, quit: false, placing: -1 });
    }
  }
  if (out) out.ends = ends;
  return e;
}

function sPlacing(m) {
  const reads = [LOW, HIGH].map((x) => ({ x, L: x.L })), seed = SEEDS[0], tl = PP.elpTargetOfL8(LOW.L, seed);
  const ch = m.elpLvChoose8(reads, tl, seed, false, 1, false, (a) => ({ score: -a.t }));
  const steps = reads.map((rd) => PP.elpLevelStep8(rd.x, { pass: tl >= PP.elpTargetOfL8(rd.L, seed), depth: tl, T: 0, quit: false, placing: 1 }).L);
  return ch.carry.after.L === Math.min(...steps) && steps[0] !== steps[1] ? [] : ['a placement run carried ' + ch.carry.after.L + ' of ' + J(steps)];
}

function sRanks(m) {
  const e = [], seed = SEEDS.find((x) => PP.targetOffset(x) === 0), Tg = (L) => PP.elpTargetOfL8(L, seed), val = () => ({ score: 0 });
  const up = (x, d) => PP.elpLevelStep8(x, { pass: true, depth: d, T: d, quit: false, placing: -1 }).L, dn = (x, d) => PP.elpLevelStep8(x, { pass: false, depth: d, T: 99, quit: false, placing: -1 }).L;
  const carry = (reads, d) => m.elpLvChoose8(reads, d, seed, false, -1, false, val).carry.after.L;
  { const ROW = S(3000, 3000, 3, 1, 1), d = Tg(LOW.L), got = carry([ROW, LOW, HIGH].map((x) => ({ x, L: x.L })), d);
    if (!(dn(HIGH, d) < up(LOW, d))) e.push('another state at the depth: the case does not tell the rules apart');
    if (got !== up(LOW, d)) e.push('another state at the depth: carried ' + got + ', want ' + up(LOW, d)); }
  { const OWN = S(3600, 3600, 3, 1, 1), OTH = S(3200, 3200, 6, 1, 1), d = Tg(3600), reads = [];
    for (const x of [OWN, OTH]) for (const ln of [30, 36, 42]) reads.push({ x, L: ln * 100 });
    const got = carry(reads, d);
    if (!(up(OTH, d) < up(OWN, d))) e.push('his own state on another line: the case does not tell the rules apart');
    if (got !== up(OWN, d)) e.push('his own state on another line: carried ' + got + ', want ' + up(OWN, d)); }
  { const ROW = S(4668, 4570, 2, 1, 1), d = Tg(LOW.L), got = carry([ROW, LOW].map((x) => ({ x, L: x.L })), d);
    if (!(d < Tg(ROW.L) && dn(ROW, d) !== up(LOW, d))) e.push('the own reading first: the case does not tell the rules apart');
    if (got !== dn(ROW, d)) e.push('the own reading first: carried ' + got + ', want ' + dn(ROW, d)); }
  return e;
}

console.log('-- O1298 the level carried after a line-end --');
const run = (label, fn) => { let e; try { e = fn(v); } catch (err) { e = ['threw: ' + String(err && err.stack || err).slice(0, 300)]; } T(label, !e.length, e.length + ': ' + e.slice(0, 3).join(' | ')); };
run('[1] every passed run raises the level his row shows, judged on the target he saw; the set closes', sReport);
run('[2] a team of three, two readings each: every passed run raises each seat', sTeam);
run('[3] a miss lowers the level: the step of the level his row showed is carried (past its target: the other reading)', sMiss);
run('[4] a client on its own chain (no row read between four runs): no line-end judged a miss', sNoRow);

run('[5] a placement run carries the lowest step of all kept, as before', sPlacing);
run('[7] the order: the own reading, then one that ends at the depth (his own state first), then the lowest', sRanks);

function mutantOf(good, badS) {
  if (SRC.split(good).length !== 2) throw new Error('mutation anchor missing: ' + good.slice(0, 80));
  const R = ROOT.replace(/\\/g, '/'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elp-ratchet-')), f = path.join(dir, 'validate.js');
  fs.writeFileSync(f, SRC.split(good).join(badS).replace(/require\('\.\//g, "require('" + R + '/').replace(/__dirname/g, J(R)));
  try { return require(f); } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} }
}
const PICK = 'if (!carry8 || rank > carry8.rank || (rank === carry8.rank && after8.L < carry8.after.L))';
for (const [label, good, badS, fn] of [
  ['the carry of before (the lowest of all kept), solo', PICK, 'if (!carry8 || after8.L < carry8.after.L)', sReport],
  ['the carry of before, a team', PICK, 'if (!carry8 || after8.L < carry8.after.L)', sTeam],
  ['the highest step is carried (a miss too)', PICK, 'if (!carry8 || after8.L > carry8.after.L)', sMiss],
  ['the rule reaches the placement runs', 'const rank = placing >= 0 ? 0 : a.rd', 'const rank = a.rd', sPlacing],
  ['another state that ends at the depth has no rank', "const rank = placing >= 0 ? 0 : a.rd === reads[0] ? 3 : a.t !== depth ? 0 : a.rd.x === reads[0].x ? 2 : 1;", "const rank = placing >= 0 ? 0 : a.rd === reads[0] ? 3 : a.t !== depth ? 0 : a.rd.x === reads[0].x ? 2 : 0;", sRanks],
  ['his own state on another line has no rank of its own', "const rank = placing >= 0 ? 0 : a.rd === reads[0] ? 3 : a.t !== depth ? 0 : a.rd.x === reads[0].x ? 2 : 1;", "const rank = placing >= 0 ? 0 : a.rd === reads[0] ? 3 : a.t !== depth ? 0 : a.rd.x === reads[0].x ? 1 : 1;", sRanks],
  ['another state before his own', "const rank = placing >= 0 ? 0 : a.rd === reads[0] ? 3 : a.t !== depth ? 0 : a.rd.x === reads[0].x ? 2 : 1;", "const rank = placing >= 0 ? 0 : a.rd === reads[0] ? 3 : a.t !== depth ? 0 : a.rd.x === reads[0].x ? 1 : 2;", sRanks],
  ['a reading that ends at the depth before the own one', "const rank = placing >= 0 ? 0 : a.rd === reads[0] ? 3 : a.t !== depth ? 0 : a.rd.x === reads[0].x ? 2 : 1;", "const rank = placing >= 0 ? 0 : a.rd === reads[0] ? 0.5 : a.t !== depth ? 0 : a.rd.x === reads[0].x ? 2 : 1;", sRanks],
  ['only the carried reading goes on (no set)', 'const set8 = elpLvSetOf(after, ch.outs);', 'const set8 = [after];', sNoRow],
]) {
  let red = false, why = '';
  try { const e = fn(mutantOf(good, badS)); red = e.length > 0; why = 'stayed green'; } catch (err) { why = String(err.message); }
  T('[6] mutation "' + label + '" turns its check red', red, why);
}
console.log(failN ? 'FAIL (elp-level-ratchet) ' + failN : 'elp-level-ratchet: all ok');
process.exit(failN ? 1 : 0);
