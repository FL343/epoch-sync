'use strict';
// O1247 (2026-12-09, after review 7; coordinator 18:42 one): what memory leaves out is not forgotten. Memory leaves out a
//   key table version this tree's reader reads no table from at any point -- but a stricter reader in a later code push can
//   make a version the job took (and settled records by) read that way. So of a version left out, memory keeps apart what
//   it lacks -- a row name it never saw, a key it never saw, a key in a row it never saw the key in -- and a later push that
//   touches it (changes that row, or a changed row has the key) is no routine: a digest, the screen names it. What memory
//   has from the versions the job took adds nothing (else every later push on such a row would need a nod).
//   [1] the reviewer's chain, as real commits in a repo that carries the job's code: a routine new row NR (n1 n2) without at
//       -> NR taken out past the check -> a code push makes the reader stricter (a sealed row without at = no table; the
//       reviewer's edit, word for word) -> NR registered again with other keys: a digest naming NR, n1, n2 and the commit;
//       with today's reader, never. Controls: an unrelated new row, a routine stamp and an at on a row history also has
//       stay routine.
//   [2] a key of a known row only the left-out version had: a push that only moves that row's at is a digest with the
//       memory lines alone, and it lands when the person nods.
//   [3] a version that is not JSON leaves no name: the new row after it stays routine.
//   [4] today's reader: a version left out by a revoke nested 100000 deep, with a row that is not an object: no throw; the
//       row registered again and the row that was not an object, each a digest naming it.
//   [5] mutations: no hits -> [1] routine; every name of the version kept -> [1]'s controls lose routine.
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const ROOT = path.join(__dirname, '..');
const TMPROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'data-check-skipped-'));
if (!process.env.RULES_CFG_FILE) process.env.RULES_CFG_FILE = path.join(TMPROOT, 'no-rules-cfg.json');   // never the live numbers (test/no-live-cfg.js)
const DC = require(path.join(ROOT, 'tools', 'data-check.js'));
const { once, judged } = require(path.join(__dirname, 'lib', 'once.js'));   // (a throw is run once more, never a verdict)
const PP = require(path.join(ROOT, 'points-plan.js'));
const RL = require(path.join(__dirname, 'root-listing.js'));
process.on('exit', () => { try { fs.rmSync(TMPROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch (e) { /* */ } });
let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + String(detail).slice(0, 1500) : '')); } };
const J = JSON.stringify, k = (c) => c.repeat(64), short = (id) => id.slice(0, 8);
const NOW = Date.parse('2026-12-10T12:00:00Z'), HOUR = 3600000, iso = (ms) => new Date(ms).toISOString();
const V = PP.ELP.VER;
const row = (ks, at) => Object.assign({ pubs: ks, sealed: true }, at ? { at } : {}, { pubInfo: ks.reduce((m, x) => (m[x] = { ch: 'ea', elp: V }, m), {}) });
const RA = '2026112001', RB = '2026112501', NR = '2026120801', NR2 = '2026121001', NQ = '2026120901', NZ = '2026120902';
const a1 = k('a'), a2 = k('b'), b1 = k('c'), b2 = k('d'), n1 = k('1'), n2 = k('2'), m1 = k('3'), m2 = k('4'), m3 = k('5'), m4 = k('6'), x = k('7'), kd = k('9');
const T0 = () => ({ v: 1, keys: { [RA]: row([a1, a2], '2026-11-20T00:00:00.000Z'), [RB]: row([b1, b2], '2026-11-25T00:00:00.000Z'), dev: { pubs: [kd], sealed: false } } });
const code = {};
for (const n of RL.rootEntries(ROOT)) if (n.endsWith('.js') && !RL.isScratch(n)) code[n] = fs.readFileSync(path.join(ROOT, n), 'utf8');
for (const n of fs.readdirSync(path.join(ROOT, 'tools'))) if (n.endsWith('.js') && !RL.isScratch(n)) code['tools/' + n] = fs.readFileSync(path.join(ROOT, 'tools', n), 'utf8');
// the reviewer's stricter reader (scripts/m7-edit.js of review 7, word for word): a sealed row without at = no table
const STRICT_FROM = "    const keys = (j && j.keys && typeof j.keys === 'object') ? j.keys : null;";
const STRICT = code['attest.js'].split(STRICT_FROM).join(STRICT_FROM + "\n    if (keys && Object.keys(keys).some((k) => keys[k] && keys[k].sealed && !keys[k].at)) return null;   // r7 item 7: a later, stricter reader");
const env0 = Object.assign({}, process.env, { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@x', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@x' });
// a repo that carries the job's code (each push is checked with the readers of its own tree)
function world(name, tool) {
  const d = fs.mkdtempSync(path.join(TMPROOT, name + '-'));
  const git = (a) => cp.execFileSync('git', ['-C', d].concat(a), { env: env0, encoding: 'utf8', maxBuffer: 1 << 28 });
  git(['init', '-q']); git(['config', 'core.autocrlf', 'false']);
  const put = (files, msg) => { for (const [n, v] of Object.entries(files)) { const p = path.join(d, n); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof v === 'string' ? v : J(v, null, 2) + '\n'); } git(['add', '-A']); git(['commit', '-q', '--allow-empty', '-m', msg]); return git(['rev-parse', 'HEAD']).trim(); };
  put(code, 'the job\'s code');
  const D = tool || DC;
  return { d, git, put, chk: (b, h, o) => D.check(Object.assign({ root: d, base: b, head: h, now: NOW }, o || {})) };
}
const tierOf = (r) => (r.errors.length && !(r.tier === 'digest' && r.errors.length === 1 && r.needs.length) ? 'never' : r.tier);
const mems = (r) => r.effects.filter((l) => /^memory: /.test(l));
const brief = (r) => J({ tier: tierOf(r), mem: mems(r), errors: r.errors.filter((e) => !/No trailer|approval/.test(e)).slice(0, 2), notes: r.notes.filter((n) => /routine/.test(n)) });

// [1] the reviewer's chain
function chainOne(tool) {
  const W = world('one', tool);
  const c0 = W.put({ 'attest-keys.json': T0() }, 'good');
  const t2 = T0(); t2.keys[NR] = row([n1, n2], null);
  const v2 = W.put({ 'attest-keys.json': t2 }, 'a new row NR, no at');
  const r2 = W.chk(c0, v2);
  const v3 = W.put({ 'attest-keys.json': T0() }, 'NR taken out, past the check');
  const v3b = W.put({ 'attest.js': STRICT }, 'a stricter reader (a code push)');
  const t4 = T0(); t4.keys[NR] = row([m1, m2], iso(NOW - HOUR));
  const v4 = W.put({ 'attest-keys.json': t4 }, 'NR again, other keys');
  const r4 = W.chk(v3b, v4), r4today = W.chk(v3b, v4, { code: ROOT });
  const ctl = {};
  W.git(['reset', '-q', '--hard', v3b]);
  { const t = T0(); t.keys[NR2] = row([m3, m4], iso(NOW - HOUR)); ctl.newRow = W.chk(v3b, W.put({ 'attest-keys.json': t }, 'an unrelated new row')); }
  W.git(['reset', '-q', '--hard', v3b]);
  { const t = T0(); for (const p of [a1, a2]) t.keys[RA].pubInfo[p].retiredAt = iso(NOW - HOUR); ctl.stamp = W.chk(v3b, W.put({ 'attest-keys.json': t }, 'the routine stamp of RA')); }
  W.git(['reset', '-q', '--hard', v3b]);
  { const t = T0(); t.keys[RA].at = '2026-11-21T00:00:00.000Z'; ctl.at = W.chk(v3b, W.put({ 'attest-keys.json': t }, 'the at of RA')); }
  return { v2, r2, r4, r4today, ctl };
}
console.log('-- [1] a stricter reader in a code push, then the row it left out registered again --');
{
  const o = chainOne();
  T('[1] the new row without at, with the reader of its day: routine (the job took it)', tierOf(o.r2) === 'routine', brief(o.r2));
  const m = mems(o.r4);
  T('[1] NR registered again under the stricter reader: a digest, not routine', tierOf(o.r4) === 'digest', brief(o.r4));
  T('[1] ... its effect lines name the row, both keys of the version left out and its commit', m.some((l) => l.indexOf('row ' + NR + ' came in with commit ' + o.v2.slice(0, 12)) >= 0) && [n1, n2].every((id) => m.some((l) => l.indexOf('key ' + short(id) + ' of row ' + NR) >= 0)), J(m));
  T('[1] ... and a !! line on the screen for each', o.r4.relative.filter((l) => /^!! memory: /.test(l)).length === m.length && m.length === 3, J(o.r4.relative));
  T('[1] the same push with today\'s reader: never (memory has the version: n1 would be rejected)', tierOf(o.r4today) === 'never' && o.r4today.errors.some((e) => e.indexOf('key ' + short(n1) + ' (was in this row)') >= 0), brief(o.r4today));
  for (const [name, r] of [['an unrelated new row', o.ctl.newRow], ['the routine stamp of a row history also has', o.ctl.stamp], ['the at of a row history also has', o.ctl.at]]) T('[1] control: ' + name + ' stays routine', tierOf(r) === 'routine' && !mems(r).length, brief(r));
}

console.log('-- [2] a key of a known row only the left-out version had --');
{
  const W = world('two');
  const c0 = W.put({ 'attest-keys.json': T0() }, 'good');
  const t2 = T0(); t2.keys[RA].pubs.push(x); t2.keys[RA].pubInfo[x] = { ch: 'ea', elp: V }; t2.keys[NZ] = row([m3], null);
  W.put({ 'attest-keys.json': t2 }, 'x into RA and a row NZ without at, past the check');
  W.put({ 'attest-keys.json': T0() }, 'back, past the check');
  const v3b = W.put({ 'attest.js': STRICT }, 'a stricter reader (a code push)');
  const t4 = T0(); t4.keys[RA].at = '2026-11-21T00:00:00.000Z';
  const r = W.chk(v3b, W.put({ 'attest-keys.json': t4 }, 'the at of RA'));
  const m = mems(r);
  T('[2] the at of RA: a digest whose effect lines are the memory line alone (key x of row RA; NZ untouched)', tierOf(r) === 'digest' && r.effects.length === 1 && m.length === 1 && m[0].indexOf('key ' + short(x) + ' of row ' + RA) >= 0, J(r.effects));
  W.git(['reset', '-q', '--hard', v3b]);
  const ok = W.chk(v3b, W.put({ 'attest-keys.json': t4 }, 'the at of RA\n\nData-check-allow: ' + r.needs[0]));
  T('[2] ... approved, it lands', ok.errors.length === 0 && ok.tier === 'digest', J(ok.errors));
}

console.log('-- [3] a version that is not JSON leaves no name --');
{
  const W = world('three');
  W.put({ 'attest-keys.json': T0() }, 'good');
  const bad = W.put({ 'attest-keys.json': '{ "v": 1, "keys": { "' + NR + '": not json' }, 'not JSON, past the check');
  const back = W.put({ 'attest-keys.json': T0() }, 'back');
  const rb = W.chk(bad, back);
  const t = T0(); t.keys[NR] = row([m1, m2], iso(NOW - HOUR));
  const r = W.chk(back, W.put({ 'attest-keys.json': t }, 'NR registered'));
  T('[3] back to the good table: a digest (the repair)', tierOf(rb) === 'digest', brief(rb));
  T('[3] a new row after it: routine (no name to keep: the 11:40 cell "not JSON" as it was)', tierOf(r) === 'routine' && !mems(r).length, brief(r));
}

console.log('-- [4] today\'s reader: a version left out by a revoke nested 100000 deep, a row that is not an object --');
{
  const W = world('four');
  W.put({ 'attest-keys.json': T0() }, 'good');
  const t2 = T0(); t2.keys[NR] = row([n1, n2], iso(NOW - 2 * HOUR)); t2.keys[NQ] = 7; t2.keys[RA].pubInfo[a1].revokedAt = '__DEEP__';
  const bad = W.put({ 'attest-keys.json': (J(t2, null, 2) + '\n').replace('"__DEEP__"', '['.repeat(100000) + '"2999-01-01T00:00:00Z"' + ']'.repeat(100000)) }, 'past the check');
  const back = W.put({ 'attest-keys.json': T0() }, 'back');
  let rb, r1, r2, threw = null;
  try {
    rb = W.chk(bad, back);
    const t = T0(); t.keys[NR] = row([m1, m2], iso(NOW - HOUR));
    r1 = W.chk(back, W.put({ 'attest-keys.json': t }, 'NR again'));
    W.git(['reset', '-q', '--hard', back]);
    const u = T0(); u.keys[NQ] = row([m3, m4], iso(NOW - HOUR));
    r2 = W.chk(back, W.put({ 'attest-keys.json': u }, 'NQ registered'));
  } catch (e) { threw = String(e && e.message).split('\n')[0]; }
  T('[4] no throw (the version left out read for its names, nested 100000 deep)', threw === null, threw);
  if (threw === null) {
    T('[4] back to the good table: a digest (the repair of a base the job reads no table from)', tierOf(rb) === 'digest', brief(rb));
    T('[4] NR registered again: a digest naming the row and n1', tierOf(r1) === 'digest' && mems(r1).some((l) => l.indexOf('row ' + NR + ' came in') >= 0) && mems(r1).some((l) => l.indexOf('key ' + short(n1)) >= 0), brief(r1));
    T('[4] NQ (not an object in that version) registered: a digest naming the row', tierOf(r2) === 'digest' && mems(r2).some((l) => l.indexOf('row ' + NQ + ' came in') >= 0), brief(r2));
  }
}

console.log('-- [5] mutations --');
{
  const src = fs.readFileSync(path.join(ROOT, 'tools', 'data-check.js'), 'utf8');
  const mdir = fs.mkdtempSync(path.join(TMPROOT, 'mut-'));
  const mutants = [
    ['no hits: what memory left out is forgotten', [['  const memHits = skippedHits(mem, changed, KA, KB);', '  const memHits = [];']], (o) => tierOf(o.r4) === 'routine'],
    ['every name of a version left out kept (not only what memory lacks)', [["    if (!mem.rows.has(R)) add({ kind: 'row', R });", "    add({ kind: 'row', R });"]], (o) => tierOf(o.ctl.at) !== 'routine' || tierOf(o.ctl.stamp) !== 'routine'],
  ];
  mutants.forEach(([name, pairs, slips], i) => {
    const missing = pairs.filter(([from]) => src.split(from).length !== 2).map(([from]) => from.slice(0, 70));
    let ms = src; for (const [from, to] of pairs) ms = ms.split(from).join(to);
    const f = path.join(mdir, 'tools', 'm' + i + '.js'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, ms);
    const a = once('mutation "' + name + '"', () => slips(chainOne(require(f))));
    const red = !missing.length && a.value === true;
    T('mutation "' + name + '" -> [1] goes red', !missing.length && !a.threw && red, 'not found ' + J(missing) + ', red ' + red + (judged(a) ? ' -- ' + judged(a) : ''));
  });
  fs.rmSync(mdir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
console.log(failN ? '\n=== FAIL -- ' + failN + ' fail (data-check-skipped) ===' : '\n=== PASS -- 0 fail (data-check-skipped) ===');
process.exit(failN ? 1 : 0);
