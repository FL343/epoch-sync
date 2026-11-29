'use strict';
// O827: a fully banned account keeps no row on the endless points board (endless_rating_all). The sanctions job leaves this board
// alone (the reconcile owns it), so the reconcile's row plan drops a banned account's writes and deletes his row (ratingBanFilter).
// Architecture decision 10 (the coordinator's condition, 2026-11-29: the one part of the change that can take a row away): not
// knowing never takes a row away -- the ban board not read, read only part way, or a burst of bans past RATING_BAN_MAX in one run
// (a misread board, not a ban wave) all leave the plan exactly as it was: no row deleted, no write held back.
//   [1] pure: a banned write not sent, a banned row deleted once (not twice when the plan already deletes it), the others untouched;
//       bans null / empty = the plan unchanged (the same arrays)
//   [3] pure: the ban board read stopped short of its end (opts.complete false) = the plan unchanged, whatever the set says
//   [4] pure: RATING_BAN_MAX banned accounts touched in one run = applied; one more = the plan unchanged, flagged abnormal
//   [2] wiring: maintainRating feeds every rating row write and delete through it, with the run's ban set and whether that read was
//       complete (banSetOnce records readBoardAll's complete); a warning on abnormal; the sanctions reason says so
//   [M] mutations, each must turn its check red
const fs = require('fs'), path = require('path');
process.env.STATE_SALT = process.env.STATE_SALT || 's';
delete process.env.RATING_BAN_MAX;
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'validate.js'), 'utf8');
const SAN = fs.readFileSync(path.join(ROOT, 'sanctions.js'), 'utf8');
const V = require(path.join(ROOT, 'validate.js'));

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };
const J = JSON.stringify;
const plan = () => ({ writes: [{ sid: 'a', score: 4100 }, { sid: 'b', score: 900 }], deletes: ['c'] });
const existing = () => ({ a: { s: 4000 }, b: { s: 800 }, c: { s: 10 }, d: { s: 2600 } });
const same = (r, p) => r.writes === p.writes && r.deletes === p.deletes && !r.held.length && !r.gone.length;

function pureOff(f) {
  const off = [];
  const r = f(plan(), existing(), new Set(['a', 'd', 'c']), { complete: true });
  if (J(r.writes) !== J([{ sid: 'b', score: 900 }])) off.push('writes ' + J(r.writes));
  if (J(r.deletes.slice().sort()) !== J(['a', 'c', 'd'])) off.push('deletes ' + J(r.deletes));
  if (J(r.held.map((w) => w.sid)) !== J(['a']) || J(r.gone.slice().sort()) !== J(['a', 'd'])) off.push('held / gone ' + J([r.held, r.gone]));
  const p0 = plan();
  for (const bans of [null, new Set()]) if (!same(f(p0, existing(), bans, { complete: true }), p0)) off.push('bans ' + J(bans && [...bans]) + ': the plan changed');
  const rN = f(plan(), existing(), new Set(['zz']), { complete: true });
  if (J(rN.writes) !== J(plan().writes) || J(rN.deletes) !== J(plan().deletes)) off.push('a ban of an account with no row / write changed the plan');
  return off;
}
function partialOff(f) {
  const p0 = plan(), r = f(p0, existing(), new Set(['a', 'd']), { complete: false });
  return same(r, p0) ? [] : ['a ban board read part way changed the plan: ' + J([r.writes, r.deletes])];
}
function maxOff(f, max) {
  const off = [];
  const many = (n) => { const ex = {}, bans = new Set(); for (let i = 0; i < n; i++) { ex['s' + i] = { s: 100 + i }; bans.add('s' + i); } ex.keep = { s: 5 }; return { ex, bans }; };
  const a = many(max), pa = { writes: [], deletes: [] }, ra = f(pa, a.ex, a.bans, { complete: true });
  if (!(ra.gone.length === max && !ra.abnormal)) off.push(max + ' banned rows: not applied ' + J([ra.gone.length, ra.abnormal]));
  const b = many(max + 1), pb = { writes: [{ sid: 's0', score: 1 }], deletes: [] }, rb = f(pb, b.ex, b.bans, { complete: true });
  if (!(same(rb, pb) && rb.abnormal === max + 1)) off.push((max + 1) + ' banned accounts: the plan changed or not flagged ' + J([rb.deletes.length, rb.writes.length, rb.abnormal]));
  return off;
}
{ const off = pureOff(V.ratingBanFilter); T('[1] a banned account: his write not sent, his row deleted (once); the others as planned; the ban board not read / nobody banned = the plan unchanged', off.length === 0, off.join(' | ')); }
{ const off = partialOff(V.ratingBanFilter); T('[3] the ban board read stopped short of its end: no row deleted, no write held back (the plan as it was)', off.length === 0, off.join(' | ')); }
{ const off = maxOff(V.ratingBanFilter, 10); T('[4] RATING_BAN_MAX (10) banned accounts in one run: applied; 11: no row deleted, no write held back, flagged abnormal', off.length === 0, off.join(' | ')); }

const CALL = 'ratingBanFilter(ratingPlan(st, seasonId, existing, touched, nowMs), existing, await banSetOnce(), { complete: banSetFull })';
function wiringOff(src, san) {
  const off = [];
  if (src.split(CALL).length !== 2) off.push('maintainRating does not filter its plan with the run\'s ban set and its completeness');
  if ((src.match(/(?<!function )\bratingPlan\(st, /g) || []).length !== 1) off.push('a second ratingPlan call (unfiltered)');
  const i = src.indexOf('const maintainRating = async (st, touched) => {'), j = src.indexOf('for (const sid of plan.deletes) {', i), k = src.indexOf('for (const w of writes) {', i);
  if (!(i > 0 && j > i && k > i && src.indexOf('ratingBanFilter(', i) < k)) off.push('the filter is not ahead of the writes and deletes');
  if (!/banSet = fullBanSet\(br\.ents, Date\.now\(\)\); banSetFull = br\.complete !== false;/.test(src)) off.push('banSetOnce does not record the read\'s completeness');
  if (!/let banSetFull = false;/.test(src) || !/if \(!bid\) \{ banSet = new Set\(\); banSetFull = true;/.test(src)) off.push('banSetFull not false by default / not true for an app with no ban board');
  if (!/if \(plan\.abnormal\) ghWarn\(/.test(src)) off.push('no warning on an abnormal burst');
  if (!/^const RATING_BAN_MAX = Math\.max\(0, Number\(process\.env\.RATING_BAN_MAX \|\| 10\) \| 0\);$/m.test(src)) off.push('RATING_BAN_MAX not 10 by default');
  if (!/ENDLESS_RATING_LB: '[^\n]*O827, validate\.js ratingBanFilter/.test(san)) off.push('the sanctions reason does not name the reconcile\'s own ban filter');
  return off;
}
{ const off = wiringOff(SRC, SAN); T('[2] wiring: maintainRating plans through ratingBanFilter with the run\'s ban set and its completeness, ahead of its writes and deletes; one plan call; a warning on abnormal; the sanctions reason names it', off.length === 0, off.join(' | ')); }

// ---- [M] ----
{
  const fnSrc = (() => { const i = SRC.indexOf('function ratingBanFilter('), j = SRC.indexOf('\n}\n', i); return SRC.slice(i, j + 2); })();
  const load = (s) => new Function('const RATING_BAN_MAX = 10;\n' + s + '\nreturn ratingBanFilter;')();
  const cases = [
    ['[1] banned writes still sent', ["writes: plan.writes.filter((w) => !bans.has(String(w.sid)))", 'writes: plan.writes'], pureOff],
    ['[1] a banned row not deleted', ['deletes: plan.deletes.concat(gone)', 'deletes: plan.deletes'], pureOff],
    ['[1] a banned row deleted twice', ['!del0.has(String(sid))', 'true'], pureOff],
    ['[1] the ban board not read takes rows away', ['if (!bans || !bans.size || (opts && opts.complete === false)) return asWas();', 'if (!bans) bans = new Set(Object.keys(existing || {})); if (!bans.size || (opts && opts.complete === false)) return asWas();'], pureOff],
    ['[3] a part-way read applied', ['if (!bans || !bans.size || (opts && opts.complete === false)) return asWas();', 'if (!bans || !bans.size) return asWas();'], partialOff],
    ['[4] no ceiling on the burst', ['if (touched.size > RATING_BAN_MAX) return asWas({ abnormal: touched.size });', ''], (f) => maxOff(f, 10)],
    ['[4] the ceiling counts the deletes only', ['const touched = new Set(held.map((w) => String(w.sid)).concat(gone.map(String)));', 'const touched = new Set(gone.map(String));'], (f) => maxOff(f, 10).length ? maxOff(f, 10) : (() => { const ex = { keep: { s: 1 } }, bans = new Set(), w = []; for (let i = 0; i < 11; i++) { bans.add('w' + i); w.push({ sid: 'w' + i, score: 1 }); } const p = { writes: w, deletes: [] }; const r = f(p, ex, bans, { complete: true }); return same(r, p) ? [] : ['11 banned writes held']; })()],
  ];
  for (const [name, [a, b], check] of cases) {
    if (fnSrc.indexOf(a) < 0) { T('[M] "' + name + '" anchor', false, 'missing: ' + a); continue; }
    let red = false;
    try { const f = load(fnSrc.split(a).join(b)); red = check(f).length > 0; } catch (e) { red = true; }
    T('[M] "' + name + '" turns its check red', red);
  }
  const w = [
    ['[2] the plan unfiltered', [CALL, 'ratingPlan(st, seasonId, existing, touched, nowMs)']],
    ['[2] the completeness not passed', [CALL, 'ratingBanFilter(ratingPlan(st, seasonId, existing, touched, nowMs), existing, await banSetOnce())']],
    ['[2] a part-way read recorded as complete', ['banSetFull = br.complete !== false;', 'banSetFull = true;']],
  ];
  for (const [name, [a, b]] of w) T('[M] "' + name + '" turns [2] red', SRC.indexOf(a) >= 0 && wiringOff(SRC.split(a).join(b), SAN).length > 0);
}

console.log(failN ? ('rating-ban-rows: ' + failN + ' FAIL') : 'rating-ban-rows: all ok');
process.exit(failN ? 1 : 0);
