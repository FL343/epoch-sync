'use strict';
// O1247 (2026-12-09, v7; coordinator 11:50 two-2 and two-3): the full-path scan of tools/data-check.js -- the key table: a
//   pubInfo entry, a key's fields (ch, elp, retiredAt, keepUntil, revokedAt), the dev row (the row, its pubs, a pubs entry, sealed),
//   and (review 7) a live key's revokedAt / retiredAt written as 7.
//   The holds and the whitelists: test/lib/data-check-paths.js. Then mutations of the tool: each reader the "can the job use
//   it" walk asks, and each catch of a job's function, taken out -> the matching path throws ("could not check": exit 2).
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..');
const TMPROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'data-check-paths-keys-'));
if (!process.env.RULES_CFG_FILE) process.env.RULES_CFG_FILE = path.join(TMPROOT, 'no-rules-cfg.json');   // never the live numbers (test/no-live-cfg.js)
const DC = require(path.join(ROOT, 'tools', 'data-check.js'));
const S = require(path.join(__dirname, 'lib', 'data-check-paths.js'));
const { once, judged } = require(path.join(__dirname, 'lib', 'once.js'));   // (a throw is run once more, never a verdict)
process.on('exit', () => { try { fs.rmSync(TMPROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch (e) { /* */ } });
let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + String(detail).slice(0, 1500) : '')); } };
const J = JSON.stringify;

console.log('-- the key table: a key\'s fields, the dev row --');
const t0 = Date.now();
const cases = S.scan(ROOT, DC, 'keys', TMPROOT);
const j = S.judge('keys', cases);
T('the key table, a key\'s fields and the dev row: ' + cases.length + ' cases x 5 pushes (' + ((Date.now() - t0) / 1000).toFixed(0) + ' s): no throw; the head never; back to the good file a digest or routine (whitelisted: ' + j.met.length + ')', cases.length === 10 * S.SHAPES.length + 2 && j.fails.length === 0, J(j.fails));
T('no whitelist entry stays for a case gone', j.stale.length === 0, J(j.stale));

console.log('-- mutations: a reader of the walk, a catch, taken out --');
{
  const src = fs.readFileSync(path.join(ROOT, 'tools', 'data-check.js'), 'utf8');
  const mdir = fs.mkdtempSync(path.join(TMPROOT, 'mut-'));
  // [name, [[from, to]], the case it must break]
  const mutants = [
    ['the walk does not ask keyElpVer', [["try { ctx.A.keyElpVer(e, p); } catch (x) {", "try { void 0; } catch (x) {"]], ['elp', '100000 deep']],
    ['the walk does not ask loadPubTable', [["try { r = ctx.A.loadPubTable(file, { channel: lane, nowMs: t }); } catch (e) { r = null; }", "r = {};"]], ['revokedAt', '100000 deep']],
    ['keyHoldReason not caught in the revoke rule (a retire stamp nested deep, the base read in part)', [["try { held = A.keyHoldReason(R, ea, p, { channel: null, nowMs: now }); } catch (e) { held = null; }", "held = A.keyHoldReason(R, ea, p, { channel: null, nowMs: now });"]], ['retiredAt', '100000 deep']],
  ];
  try {
    mutants.forEach(([name, pairs, one], n) => {
      let ms = src;
      const missing = pairs.filter(([from]) => ms.indexOf(from) < 0).map(([from]) => from.slice(0, 70));
      for (const [from, to] of pairs) ms = ms.split(from).join(to);
      const f = path.join(mdir, 'tools', 'm' + n + '.js');
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, ms);
      const a = once('mutation "' + name + '", the mutant\'s scan', () => S.judge('keys', S.scan(ROOT, require(f), 'keys', TMPROOT, [one], true)).fails.some((x) => / THREW /.test(x)));
      const b = once('mutation "' + name + '", the tool\'s scan', () => S.judge('keys', S.scan(ROOT, DC, 'keys', TMPROOT, [one])).fails);
      const red = a.value === true, orig = b.threw ? true : b.value.length > 0;
      T('mutation "' + name + '" -> the scan of ' + one.join(' as ') + ' throws under the mutant (exit 2), is green under the tool', !missing.length && !a.threw && !b.threw && red && !orig, 'not found ' + J(missing) + ', mutant red ' + red + ', original red ' + orig + (b.value && b.value.length ? ' ' + J(b.value.slice(0, 3)) : '') + (judged(a, b) ? ' -- ' + judged(a, b) : ''));
    });
  } finally { fs.rmSync(mdir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
}
console.log(failN ? '\n=== FAIL -- ' + failN + ' fail (data-check-paths-keys) ===' : '\n=== PASS -- 0 fail (data-check-paths-keys) ===');
process.exit(failN ? 1 : 0);
