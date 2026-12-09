'use strict';
// O1247 (2026-12-10, coordinator 00:45 A): a throw is not a verdict. test/lib/once.js runs a cell that throws once more
//   and prints the rerun; the full-path scan's checks go through it. Held: a cell that throws once gives the verdict of
//   the healthy run, and the rerun is printed ("  again ..."); a cell that throws twice comes back as thrown, with both
//   texts, not as a verdict; the scan over a tool whose check throws once per case gives the healthy scan's result.
//   (coordinator 12-10 03:55) A probe that catches a throw to false (test/data-check-mutants.js) records it: on the side
//   that should come out true (trueOrThrow), false over a caught exception is run once more with its text, and a second
//   time comes back as thrown; false with nothing caught stays false; on the tool's side the throw stays the answer and
//   its text is handed over for the detail. Mutation: the rerun taken out -> the probe that threw once comes out false.
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..');
const TMPROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'data-check-once-'));
if (!process.env.RULES_CFG_FILE) process.env.RULES_CFG_FILE = path.join(TMPROOT, 'no-rules-cfg.json');   // never the live numbers (test/no-live-cfg.js)
const DC = require(path.join(ROOT, 'tools', 'data-check.js'));
const S = require(path.join(__dirname, 'lib', 'data-check-paths.js'));
const { once, judged, caught, taken, trueOrThrow } = require(path.join(__dirname, 'lib', 'once.js'));
process.on('exit', () => { try { fs.rmSync(TMPROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch (e) { /* */ } });
let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + String(detail).slice(0, 1500) : '')); } };
const J = JSON.stringify;
// what once() prints, caught
const said = (fn) => { const log = console.log, out = []; console.log = (s) => out.push(String(s)); try { return { r: fn(), out }; } finally { console.log = log; } };

console.log('-- once --');
{
  let n = 0;
  const x = said(() => once('a cell', () => { if (++n === 1) throw new Error('EBUSY: the first time'); return 42; }));
  T('a cell that throws once: the value of the second run, and one printed line naming the cell and the exception', x.r.value === 42 && !x.r.threw && x.out.length === 1 && /^  again a cell -- threw, run once more: Error: EBUSY: the first time/.test(x.out[0]), J(x));
  T('... the printed line is neither "  ok" nor "  FAIL" (the assertion titles stay the same list)', !/^  (ok|FAIL) /.test(x.out[0]), x.out[0]);
  let m = 0;
  const y = said(() => once('another', () => { m++; throw new Error('EPERM ' + m); }));
  T('a cell that throws twice: thrown, both texts kept, run exactly twice', !!y.r.threw && m === 2 && /EPERM 1/.test(y.r.threw[0]) && /EPERM 2/.test(y.r.threw[1]) && /not judged \(threw twice\)/.test(judged(y.r)), J(y.r));
  let k = 0;
  const z = said(() => once('a wrong answer', () => { k++; return false; }));
  T('a wrong answer is not run again (only a throw is)', z.r.value === false && k === 1 && z.out.length === 0, J({ k, out: z.out }));
}

console.log('-- a probe that catches a throw to false (caught / trueOrThrow) --');
{
  // a probe as test/data-check-mutants.js writes one: the check under try, a throw caught to false
  const probe = (check) => { try { return check() === 'slips'; } catch (e) { return caught(e, false); } };
  let n = 0;
  const x = said(() => once('a mutant\'s probe', () => trueOrThrow(() => probe(() => { if (++n === 1) throw new Error('EBUSY: inside the probe, the first time'); return 'slips'; }))));
  T('the side that should be true, the probe throws once inside: run once more, true, one printed line carrying the caught text', x.r.value === true && !x.r.threw && n === 2 && x.out.length === 1 && /^  again a mutant's probe -- threw, run once more: .*false over 1 caught exception: Error: EBUSY: inside the probe, the first time/.test(x.out[0]), J({ n, x }));
  let m = 0;
  const y = said(() => once('a mutant\'s probe', () => trueOrThrow(() => probe(() => { m++; throw new Error('EPERM inside ' + m); }))));
  T('... it throws both times: thrown, not judged, both texts carrying the caught exception', !!y.r.threw && m === 2 && /EPERM inside 1/.test(y.r.threw[0]) && /EPERM inside 2/.test(y.r.threw[1]) && /not judged \(threw twice\)/.test(judged(y.r)), J(y.r));
  let k = 0;
  const z = said(() => once('a mutant\'s probe', () => trueOrThrow(() => probe(() => { k++; return 'refused'; }))));
  T('... false with nothing caught: false, not run again, nothing printed', z.r.value === false && k === 1 && z.out.length === 0, J({ k, z }));
  taken();
  const t = probe(() => { throw new Error('--base is required'); }), sw = taken();
  T('the tool\'s side: a throw caught to false stays false (it is the answer), its text handed over once (taken() clears)', t === false && sw.length === 1 && /--base is required/.test(sw[0]) && taken().length === 0, J({ t, sw }));
}
{
  // mutation: trueOrThrow without its throw -> the probe that threw once comes out false (a red with no text)
  const src = fs.readFileSync(path.join(__dirname, 'lib', 'once.js'), 'utf8');
  const from = '  if (v !== true && sw.length) throw new Error(';
  const mdir = fs.mkdtempSync(path.join(TMPROOT, 'lib-'));
  fs.writeFileSync(path.join(mdir, 'once.js'), src.split(from).join('  if (false) throw new Error('));
  const L = require(path.join(mdir, 'once.js'));
  const probe = (check) => { try { return check() === 'slips'; } catch (e) { return L.caught(e, false); } };
  let n = 0;
  const x = said(() => L.once('a mutant\'s probe', () => L.trueOrThrow(() => probe(() => { if (++n === 1) throw new Error('EBUSY'); return 'slips'; }))));
  T('mutation "false over a caught exception kept as the answer" -> the probe that threw once comes out false', src.split(from).length === 2 && x.r.value === false && n === 1, J({ n, x }));
}

console.log('-- the scan, a tool whose check throws once per case --');
{
  const one = ['rev', 'a number'];
  const healthy = S.judge('rules', S.scan(ROOT, DC, 'rules', TMPROOT, [one]));
  let calls = 0;
  const flaky = Object.assign({}, DC, { check: (o) => { calls++; if (calls % 2 === 1) throw new Error('EBUSY: resource busy or locked (a check that throws once)'); return DC.check(o); } });
  const x = said(() => S.judge('rules', S.scan(ROOT, flaky, 'rules', TMPROOT, [one])));
  T('the scan of ' + one.join(' as ') + ' over a check that throws every other call: the healthy result (' + healthy.fails.length + ' fails, ' + healthy.met.length + ' whitelisted)', J(x.r.fails) === J(healthy.fails) && J(x.r.met) === J(healthy.met), J({ flaky: x.r, healthy }));
  T('... each thrown check printed once ("again scan rules, a check ...")', x.out.filter((l) => /^  again scan rules, a check/.test(l)).length === calls / 2, J({ calls, lines: x.out.length }));
  const dead = Object.assign({}, DC, { check: () => { throw new Error('EPERM: always'); } });
  const y = said(() => S.scan(ROOT, dead, 'rules', TMPROOT, [one]));
  T('a check that always throws: the cells are THREW with the text (the judge fails them), not a verdict', y.r.length === 1 && Object.values(y.r[0].out).every((t) => /^THREW .*EPERM: always/.test(t)), J(y.r));
}
console.log(failN ? '\n=== FAIL -- ' + failN + ' fail (data-check-once) ===' : '\n=== PASS -- 0 fail (data-check-once) ===');
process.exit(failN ? 1 : 0);
