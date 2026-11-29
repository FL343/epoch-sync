'use strict';
// O827: a fully banned account keeps no row on the endless points board (endless_rating_all). The sanctions job leaves this board
// alone (the reconcile owns it), so the reconcile's row plan drops a banned account's writes and deletes his row (ratingBanFilter);
// the ban board not read (null) = the plan as it was (architecture decision 10).
//   [1] pure: a banned write not sent, a banned row deleted once (not twice when the plan already deletes it), the others untouched;
//       bans null / empty = the plan unchanged (the same arrays)
//   [2] wiring: maintainRating feeds every rating row write and delete through it, with the run's ban set; the sanctions reason says so
//   [M] mutations, each must turn its check red
const fs = require('fs'), os = require('os'), path = require('path');
process.env.STATE_SALT = process.env.STATE_SALT || 's';
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'validate.js'), 'utf8');
const SAN = fs.readFileSync(path.join(ROOT, 'sanctions.js'), 'utf8');
const V = require(path.join(ROOT, 'validate.js'));

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };
const J = JSON.stringify;

function pureOff(f) {
  const off = [];
  const plan = () => ({ writes: [{ sid: 'a', score: 4100 }, { sid: 'b', score: 900 }], deletes: ['c'] });
  const existing = { a: { s: 4000 }, b: { s: 800 }, c: { s: 10 }, d: { s: 2600 } };
  const r = f(plan(), existing, new Set(['a', 'd', 'c']));
  if (J(r.writes) !== J([{ sid: 'b', score: 900 }])) off.push('writes ' + J(r.writes));
  if (J(r.deletes.slice().sort()) !== J(['a', 'c', 'd'])) off.push('deletes ' + J(r.deletes));
  if (J(r.held.map((w) => w.sid)) !== J(['a']) || J(r.gone.slice().sort()) !== J(['a', 'd'])) off.push('held / gone ' + J([r.held, r.gone]));
  const p0 = plan();
  for (const bans of [null, new Set()]) {
    const r0 = f(p0, existing, bans);
    if (r0.writes !== p0.writes || r0.deletes !== p0.deletes || r0.held.length || r0.gone.length) off.push('bans ' + J(bans && [...bans]) + ': the plan changed');
  }
  const rN = f(plan(), existing, new Set(['zz']));
  if (J(rN.writes) !== J(plan().writes) || J(rN.deletes) !== J(plan().deletes)) off.push('a ban of an account with no row / write changed the plan');
  return off;
}
{ const off = pureOff(V.ratingBanFilter); T('[1] a banned account: his write not sent, his row deleted (once); the others as planned; the ban board not read / nobody banned = the plan unchanged', off.length === 0, off.join(' | ')); }

function wiringOff(src, san) {
  const off = [];
  if (src.split('ratingBanFilter(ratingPlan(st, seasonId, existing, touched, nowMs), existing, await banSetOnce())').length !== 2) off.push('maintainRating does not filter its plan with the run\'s ban set');
  if ((src.match(/(?<!function )\bratingPlan\(st, /g) || []).length !== 1) off.push('a second ratingPlan call (unfiltered)');
  const i = src.indexOf('const maintainRating = async (st, touched) => {'), j = src.indexOf('for (const sid of plan.deletes) {', i), k = src.indexOf('for (const w of writes) {', i);
  if (!(i > 0 && j > i && k > i && src.indexOf('ratingBanFilter(', i) < k)) off.push('the filter is not ahead of the writes and deletes');
  if (!/ENDLESS_RATING_LB: '[^\n]*O827, validate\.js ratingBanFilter/.test(san)) off.push('the sanctions reason does not name the reconcile\'s own ban filter');
  return off;
}
{ const off = wiringOff(SRC, SAN); T('[2] wiring: maintainRating plans through ratingBanFilter with the run\'s ban set, ahead of its writes and deletes; one plan call; the sanctions reason names it', off.length === 0, off.join(' | ')); }

// ---- [M] ----
{
  const fnSrc = (() => { const i = SRC.indexOf('function ratingBanFilter('), j = SRC.indexOf('\n}\n', i); return SRC.slice(i, j + 2); })();
  const load = (s) => new Function(s + '\nreturn ratingBanFilter;')();
  const cases = [
    ['[1] banned writes still sent', ["writes: plan.writes.filter((w) => !bans.has(String(w.sid)))", 'writes: plan.writes']],
    ['[1] a banned row not deleted', ['deletes: plan.deletes.concat(gone)', 'deletes: plan.deletes']],
    ['[1] a banned row deleted twice', ['!del0.has(String(sid))', 'true']],
    ['[1] the ban board not read takes rows away', ['if (!bans || !bans.size) return', 'if (!bans) bans = new Set(Object.keys(existing || {})); if (!bans.size) return']],
  ];
  for (const [name, [a, b]] of cases) {
    if (fnSrc.indexOf(a) < 0) { T('[M] "' + name + '" anchor', false, 'missing: ' + a); continue; }
    let red = false;
    try { const f = load(fnSrc.split(a).join(b)); red = pureOff(f).length > 0; } catch (e) { red = true; }
    T('[M] "' + name + '" turns [1] red', red);
  }
  const w = [
    ['[2] the plan unfiltered', ['ratingBanFilter(ratingPlan(st, seasonId, existing, touched, nowMs), existing, await banSetOnce())', 'ratingPlan(st, seasonId, existing, touched, nowMs)']],
  ];
  for (const [name, [a, b]] of w) T('[M] "' + name + '" turns [2] red', wiringOff(SRC.split(a).join(b), SAN).length > 0);
}

console.log(failN ? ('rating-ban-rows: ' + failN + ' FAIL') : 'rating-ban-rows: all ok');
process.exit(failN ? 1 : 0);
