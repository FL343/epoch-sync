'use strict';
// ============================================================
// elp-rejudge-real.js -- O1286 (plan section 7 item 8): the real rejudges, as the plan's section 5 table has them, on de-identified
//   slices of the reconciliation state (test/fixtures/o1286-rejudge-real.json: the state of the pass that paid each, players replaced
//   by fake ids f1286..., run ids / seeds / readings / times as they were; made by a replay of the history with the new code).
//   [1] each of the 12: the pass judges exactly that run, pays what the table says (the smaller of the pass difference and the
//       shadow), the points / the run's d and target move by it, the cell goes; a second pass pays nothing
//   [2] the one that is not paid (fixtures/o1286-rejudge-real-nopay.json, when present): it settled after its final segment had come
//       -- no cell kept, no rejudge on its settle pass nor on the next
//   [3] mutations: no rejudge / the pass difference alone / the shadow alone turn [1] red
// ============================================================
const path = require('path'), fs = require('fs'), os = require('os');
const ROOT = path.join(__dirname, '..').replace(/\\/g, '/');
const FIX = JSON.parse(fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'o1286-rejudge-real.json'), 'utf8'));
const NOPAY_F = path.join(ROOT, 'test', 'fixtures', 'o1286-rejudge-real-nopay.json');
for (const k of Object.keys(process.env)) if (/^ELP_/.test(k) || k === 'SEASON_NOW') delete process.env[k];
for (const k of ['PT_MODE', 'COUCH_DUO']) delete process.env[k];
Object.assign(process.env, FIX.env);   // the job's own ELP_* as the replay ran it
process.env.STATE_SALT = 's';
process.env.RULES_CFG_FILE = path.join(os.tmpdir(), 'no-rules-cfg-' + process.pid, 'rules-cfg.json');   // O1247: never the live remote numbers
const SRC = fs.readFileSync(path.join(ROOT, 'validate.js'), 'utf8');
let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };
const J = (x) => JSON.stringify(x), clone = (x) => JSON.parse(J(x));
function load(src) {
  const m = src.replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/__dirname/g, J(ROOT));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elp-rejudge-real-')), p = path.join(dir, 'validate.js');
  fs.writeFileSync(p, m);
  try { return require(p); } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} }
}
function sReal(m) {
  const e = [];
  for (const c of FIX.cases) {
    const w = c.want, S = clone(c.S), key = w.p + '|' + w.fam + '|' + c.season, ak = w.p + '|all|' + c.season;
    const row0 = (S.hist[key].runs || []).find((r) => (r[8] >>> 0) === w.seed), lp0 = S.hist[ak].lp;
    if (lp0 !== w.lp0) { e.push(c.name + ': the slice starts at ' + lp0 + ', the table at ' + w.lp0); continue; }
    const was = row0 ? row0[4] : null;
    const out = m.elpSettleAll(S, c.season, c.t), rj = (out.rejudge || []).filter((x) => x.p8 === w.p.slice(0, 8));
    if (!(rj.length === 1 && rj[0].why === w.why && rj[0].give === w.give && rj[0].D === w.D && rj[0].T === w.T && (rj[0].seed >>> 0) === w.seed)) { e.push(c.name + ': judged ' + J(rj) + ', want ' + J(w)); continue; }
    if (S.hist[ak].lp !== lp0 + w.give) e.push(c.name + ": points " + lp0 + " -> " + S.hist[ak].lp + ", want +" + w.give);
    const row = (S.hist[key].runs || []).find((r) => (r[8] >>> 0) === w.seed);
    if (row && was != null && (row[4] !== was + w.give || row[5] !== w.T || row.length > 13)) e.push(c.name + ': the run records d ' + row[4] + ' T ' + row[5] + ' cell ' + (row.length > 13));
    const lp1 = S.hist[ak].lp, again = m.elpSettleAll(S, c.season, c.t + 3600e3);
    if ((again.rejudge || []).some((x) => x.p8 === w.p.slice(0, 8) && x.why === 'paid') || S.hist[ak].lp < lp1) e.push(c.name + ': a second pass moved him');
  }
  return e;
}
function sNoPay(m, F) {
  const e = [], S = clone(F.S), key = F.p + '|' + F.fam + '|' + F.season;
  const out = m.elpSettleAll(S, F.season, F.t), row = (S.hist[key].runs || []).find((r) => (r[0] >>> 0) === F.run);
  if ((out.rejudge || []).some((x) => x.p8 === F.p.slice(0, 8))) e.push('judged on its settle pass: ' + J(out.rejudge));
  if (!row || !row[3]) e.push('did not settle on its pass');
  else if (row.length > 13) e.push('kept a cell: ' + J(row[13]));
  if (row && !((row[7] | 0) & 1)) e.push('its final segment had not come (flags ' + row[7] + ')');
  const again = m.elpSettleAll(S, F.season, F.t + 3600e3);
  if ((again.rejudge || []).some((x) => x.p8 === F.p.slice(0, 8))) e.push('judged on the next pass');
  return e;
}
const base = load(SRC);
console.log('-- [1] the ' + FIX.cases.length + ' real rejudges --');
const R1 = sReal(base);
T('[1] each pays what the plan\'s table says (' + FIX.cases.map((c) => '+' + c.want.give).join(' ') + '), once', FIX.cases.length === 12 && R1.length === 0, R1.join(' | '));
const NOPAY = fs.existsSync(NOPAY_F) ? JSON.parse(fs.readFileSync(NOPAY_F, 'utf8')) : null;
if (NOPAY) { console.log('-- [2] the one not paid --'); const R2 = sNoPay(base, NOPAY); T('[2] settled after its final: no cell, never judged', R2.length === 0, R2.join(' | ')); }
console.log('-- [3] mutations --');
for (const [name, a, b] of [
  ['no rejudge', 'if (elpRejOpens(st, p, s).length) for (const e of elpRejudge(st, p, s, nowMs)) rej.push(e);', ''],
  ['the pass difference alone', 'giveOf = (e) => Math.min((e[1] | 0) - was, e[2] | 0)', 'giveOf = (e) => ((e[1] | 0) - was)'],
  ['the shadow alone', 'giveOf = (e) => Math.min((e[1] | 0) - was, e[2] | 0)', 'giveOf = (e) => (e[2] | 0)'],
]) {
  let red = false;
  if (SRC.indexOf(a) < 0) { T('[3] mutation "' + name + '": anchor missing', false); continue; }
  red = sReal(load(SRC.split(a).join(b))).length > 0;
  T('[3] mutation "' + name + '" turns [1] red', red);
}
console.log(failN ? 'FAIL (elp-rejudge-real) ' + failN : 'PASS (elp-rejudge-real)');
process.exit(failN ? 1 : 0);
