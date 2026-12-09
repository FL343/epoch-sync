'use strict';
// O1247 (2026-12-09, v7; coordinator 11:50 two-2): the full-path scan of tools/data-check.js -- the key table: the whole
//   file, the top (v, keys) and a build row (the row, pubs, a pubs entry, sealed, at, pubInfo). Each path replaced by six broken shapes, each
//   pushed five ways; the holds and the whitelists are in test/lib/data-check-paths.js. The key fields and the dev row:
//   test/data-check-paths-keys.js; the remote numbers: test/data-check-paths-rules.js.
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..');
const TMPROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'data-check-paths-'));
if (!process.env.RULES_CFG_FILE) process.env.RULES_CFG_FILE = path.join(TMPROOT, 'no-rules-cfg.json');   // never the live numbers (test/no-live-cfg.js)
const DC = require(path.join(ROOT, 'tools', 'data-check.js'));
const S = require(path.join(__dirname, 'lib', 'data-check-paths.js'));
process.on('exit', () => { try { fs.rmSync(TMPROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch (e) { /* */ } });
let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + String(detail).slice(0, 1500) : '')); } };
const J = JSON.stringify;

console.log('-- the key table: the top and a build row --');
const t0 = Date.now();
const cases = S.scan(ROOT, DC, 'rows', TMPROOT);
const j = S.judge('rows', cases);
T('the key table, the whole file, the top and a build row: ' + cases.length + ' cases x 5 pushes (' + ((Date.now() - t0) / 1000).toFixed(0) + ' s): no throw; the head never; back to the good file a digest or routine (whitelisted: ' + j.met.length + ')', cases.length === 9 * S.SHAPES.length && j.fails.length === 0, J(j.fails));
T('no whitelist entry stays for a case gone', j.stale.length === 0, J(j.stale));
console.log(failN ? '\n=== FAIL -- ' + failN + ' fail (data-check-paths) ===' : '\n=== PASS -- 0 fail (data-check-paths) ===');
process.exit(failN ? 1 : 0);
