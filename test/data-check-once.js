'use strict';
// O1247 (2026-12-10, coordinator 00:45 A): a throw is not a verdict. test/lib/once.js runs a cell that throws once more
//   and prints the rerun; the full-path scan's checks go through it. Held: a cell that throws once gives the verdict of
//   the healthy run, and the rerun is printed ("  again ..."); a cell that throws twice comes back as thrown, with both
//   texts, not as a verdict; the scan over a tool whose check throws once per case gives the healthy scan's result.
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..');
const TMPROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'data-check-once-'));
if (!process.env.RULES_CFG_FILE) process.env.RULES_CFG_FILE = path.join(TMPROOT, 'no-rules-cfg.json');   // never the live numbers (test/no-live-cfg.js)
const DC = require(path.join(ROOT, 'tools', 'data-check.js'));
const S = require(path.join(__dirname, 'lib', 'data-check-paths.js'));
const { once, judged } = require(path.join(__dirname, 'lib', 'once.js'));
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
