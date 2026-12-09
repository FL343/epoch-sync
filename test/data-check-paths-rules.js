'use strict';
// O1247 (2026-12-09, v7; coordinator 11:50 two-2): the full-path scan of tools/data-check.js -- the remote numbers (rev,
//   vals, a number in vals, log, a log entry and its rev / vals / until). The holds and the whitelists:
//   test/lib/data-check-paths.js. Then a mutation: the catch of tools/rules-cfg.js read() taken out -> a log entry's until
//   nested deep throws. (validate.js loadRulesCfg is caught too, but no shape here makes it throw: it reads a broken file as
//   "bad". Its catch has no case to break.) And a mutation of the scan: a whitelisted way out that does not land (revision
//   8 without 7 in front of the log) is named a dead end.
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..');
const TMPROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'data-check-paths-rules-'));
if (!process.env.RULES_CFG_FILE) process.env.RULES_CFG_FILE = path.join(TMPROOT, 'no-rules-cfg.json');   // never the live numbers (test/no-live-cfg.js)
const DC = require(path.join(ROOT, 'tools', 'data-check.js'));
const S = require(path.join(__dirname, 'lib', 'data-check-paths.js'));
process.on('exit', () => { try { fs.rmSync(TMPROOT, { recursive: true, force: true }); } catch (e) { /* */ } });
let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + String(detail).slice(0, 1500) : '')); } };
const J = JSON.stringify;

console.log('-- the remote numbers --');
const t0 = Date.now();
const cases = S.scan(ROOT, DC, 'rules', TMPROOT);
const j = S.judge('rules', cases);
T('the remote numbers: ' + cases.length + ' cases x 5 pushes (' + ((Date.now() - t0) / 1000).toFixed(0) + ' s): no throw; the head never; back to the good file a digest or routine (whitelisted: ' + j.met.length + ')', cases.length === 8 * S.SHAPES.length && j.fails.length === 0, J(j.fails));
T('no whitelist entry stays for a case gone', j.stale.length === 0, J(j.stale));

console.log('-- mutation: the catch of the log reader taken out --');
{
  const src = fs.readFileSync(path.join(ROOT, 'tools', 'data-check.js'), 'utf8');
  const mdir = fs.mkdtempSync(path.join(TMPROOT, 'mut-'));
  const from = "try { rd = ctx.RC.read(f); } catch (e) { rd = { bad: 'read() throws', log: [] }; }";
  const f = path.join(mdir, 'tools', 'm0.js');
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, src.split(from).join('rd = ctx.RC.read(f);'));
  const one = ['a log entry\'s until', '100000 deep'];
  let red = false, orig = true;
  try { red = S.judge('rules', S.scan(ROOT, require(f), 'rules', TMPROOT, [one])).fails.some((x) => / THREW /.test(x)); } catch (e) { red = false; }
  try { orig = S.judge('rules', S.scan(ROOT, DC, 'rules', TMPROOT, [one])).fails.length > 0; } catch (e) { orig = true; }
  T('mutation "the log reader not caught" -> the scan of ' + one.join(' as ') + ' throws under the mutant (exit 2), is green under the tool', src.indexOf(from) >= 0 && red && !orig, 'found ' + (src.indexOf(from) >= 0) + ', mutant red ' + red + ', original red ' + orig);
  fs.rmSync(mdir, { recursive: true, force: true });
}
console.log('-- mutation of the scan: a whitelisted way out that does not land --');
{
  // revision 8 with the good numbers but the log as it was (revision 7 not in front): refused -- the scan must say so
  const wl = S.BACK_NEVER_OK['rules/rev/a number'], keep = wl.exit;
  const one = ['rev', 'a number'];
  let red = false;
  try {
    wl.exit = (K) => { const r = K.rules(); return { 'rules-cfg.json': K.RC.render({ rev: 8, vals: r.vals }, r.log) }; };
    red = S.judge('rules', S.scan(ROOT, DC, 'rules', TMPROOT, [one])).fails.some((x) => /its way out is never/.test(x));
  } catch (e) { red = false; } finally { wl.exit = keep; }
  let orig = true;
  try { orig = S.judge('rules', S.scan(ROOT, DC, 'rules', TMPROOT, [one])).fails.length > 0; } catch (e) { orig = true; }
  T('mutation "the way out of revision 7 leaves the log as it was" -> the scan of rev as a number names a dead end; the real way out lands', red && !orig, 'mutant red ' + red + ', original red ' + orig);
}
console.log(failN ? '\n=== FAIL -- ' + failN + ' fail (data-check-paths-rules) ===' : '\n=== PASS -- 0 fail (data-check-paths-rules) ===');
process.exit(failN ? 1 : 0);
