'use strict';
// O1247 (2026-12-08): no test reads the live remote numbers (rules-cfg.json beside the code).
//   A full run with a legal, non-default rules-cfg.json at the repo root (written by tools/rules-cfg.js set) turned
//   catch-up / guest-seat-settle / points-plan-fixtures red: each loads validate.js in its own process, and validate.js
//   configures points-plan.js from that file at load time. So a write of the remote numbers could never get a green proof
//   of the code, and every later code push would be red until the numbers went back to the defaults.
//   [1] tools/run-tests.js hands every file a RULES_CFG_FILE that does not exist (= revision 0, the defaults; ENOENT is "no
//       file", never "bad"), and leaves one the caller set alone; a mutant runner without that default is caught
//   [2] static, on the test sources: a file that takes RULES_CFG_FILE out of its own env (a delete loop over FILE_VARS, a
//       delete list naming it, delete process.env.RULES_CFG_FILE) and then loads validate.js in its own process has to point
//       RULES_CFG_FILE somewhere of its own between the two (else it reads the live file again); the scan sees each way of
//       taking it out x each way of loading validate.js, and passes the right shapes
//   Not covered: a test that builds its own env by hand and spawns validate.js outside test/lib/settle-stub.js (none today;
//   the stub points every *_FILE of validate.js at a temp dir). A file run directly (node test/x.js) still reads the live one.
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const ROOT = path.join(__dirname, '..');
let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };

console.log('=== no test reads the live remote numbers (O1247) ===');
// ---- [1] the runner ----
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'no-live-cfg-'));
try {
  const w = (n, body) => { const p = path.join(dir, n); fs.writeFileSync(p, body); return p; };
  const envNoCfg = Object.assign({}, process.env); delete envNoCfg.RULES_CFG_FILE;
  const runEnv = (runner, files, env) => cp.spawnSync(process.execPath, [runner, '--jobs=2'].concat(files), { encoding: 'utf8', timeout: 120000, env });
  const RUNNER = path.join(ROOT, 'tools', 'run-tests.js');
  const sees = w('sees.js', "const f = process.env.RULES_CFG_FILE; const fs = require('fs'), path = require('path');\n" +
    "console.log('cfg file ' + f); process.exit(f && !fs.existsSync(path.dirname(f)) ? 0 : 5);");
  const keeps = w('keeps.js', 'process.exit(process.env.RULES_CFG_FILE === process.env.EXPECT_CFG ? 0 : 6);');
  const inproc = w('inproc.js', 'process.env.STATE_SALT = "s"; const v = require(' + JSON.stringify(path.join(ROOT, 'validate.js')) + ');\n' +
    "console.log('cfg rev ' + v.RULES_CFG.rev + ' bad ' + !!v.RULES_CFG.bad); process.exit(v.RULES_CFG.rev === 0 && !v.RULES_CFG.bad ? 0 : 7);");
  let r = runEnv(RUNNER, [sees, inproc], envNoCfg);
  T('[1] a file sees RULES_CFG_FILE pointing into a dir that does not exist; validate.js loaded in its own process reads revision 0, not bad',
    r.status === 0 && /cfg file .*run-tests-no-live-data-/.test(r.stdout) && /cfg rev 0 bad false/.test(r.stdout), r.stdout.slice(-400));
  const mine = path.join(dir, 'my-cfg.json');
  r = runEnv(RUNNER, [keeps], Object.assign({}, envNoCfg, { RULES_CFG_FILE: mine, EXPECT_CFG: mine }));
  T('[1] a RULES_CFG_FILE the caller set reaches the file unchanged', r.status === 0, r.stdout.slice(-300));
  const rsrc = fs.readFileSync(RUNNER, 'utf8');
  const msrc = rsrc.replace('if (!CHILD_ENV.RULES_CFG_FILE) CHILD_ENV.RULES_CFG_FILE =', 'if (false) CHILD_ENV.RULES_CFG_FILE =');
  const mutRunner = w('run-tests-mut.js', msrc);
  r = runEnv(mutRunner, [sees], envNoCfg);
  T('[1] mutation "the runner without the default" -> the probe turns red', msrc !== rsrc && r.status === 1, r.stdout.slice(-300));
} finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} }

// ---- [2] the test sources ----
function liveCfgRead(src) {
  const load = src.search(/require\(\s*(?:H\.VALIDATE|VALIDATE|path\.join\([^)]*'validate\.js'\s*\)|'\.\.\/validate(?:\.js)?')\s*\)/);
  if (load < 0) return null;
  const scrubRe = /for \(const \w+ of [^)]*FILE_VARS[^)]*\) delete process\.env\[\w+\]|\[[^\]]*'RULES_CFG_FILE'[^\]]*\][^\n]*delete process\.env|delete process\.env\.RULES_CFG_FILE/g;
  let scrub = -1;
  for (const m of src.matchAll(scrubRe)) if (m.index < load) scrub = m.index;
  if (scrub < 0) return null;
  const set = src.slice(scrub, load).search(/process\.env\.RULES_CFG_FILE\s*=/);
  return set >= 0 ? null : 'takes RULES_CFG_FILE out of its env, then loads validate.js in its own process without pointing it anywhere';
}
{
  const files = fs.readdirSync(__dirname).filter((f) => f.endsWith('.js') && f !== path.basename(__filename)).map((f) => 'test/' + f)   // (this file's own examples below are the shapes it looks for)
    .concat(fs.readdirSync(path.join(__dirname, 'lib')).filter((f) => f.endsWith('.js')).map((f) => 'test/lib/' + f));
  const bad = files.filter((f) => liveCfgRead(fs.readFileSync(path.join(ROOT, f), 'utf8')));
  T('[2] no test takes RULES_CFG_FILE out of its env and then loads validate.js in its own process unpointed (' + files.length + ' files scanned)', bad.length === 0, bad.join(' '));
  const head = "const H = require('./lib/settle-stub.js');\nfor (const k of H.SCRUB) delete process.env[k];\n";
  const scrubs = ['for (const k of H.FILE_VARS) delete process.env[k];\n', "for (const k of H.SCRUB.concat(['LEAVER_EASE', 'RULES_CFG_FILE'])) delete process.env[k];\n", 'delete process.env.RULES_CFG_FILE;\n'];
  const loads = ['const v = require(H.VALIDATE);\n', "const v = require(path.join(H.ROOT, 'validate.js'));\n"];
  let caught = 0, total = 0;
  for (const s of scrubs) for (const l of loads) { total++; if (liveCfgRead(head + s + l)) caught++; }
  T('[2] the scan sees each way of taking it out x each way of loading validate.js (mutation: the pointing line removed)', caught === total, caught + ' / ' + total);
  T('[2] ... and passes the same file with the pointing line, or without the scrub, or loading validate.js only in children',
    !liveCfgRead(head + scrubs[0] + "process.env.RULES_CFG_FILE = path.join(os.tmpdir(), 'x', 'rules-cfg.json');\n" + loads[0]) && !liveCfgRead(head + loads[0]) && !liveCfgRead(head + scrubs[0] + 'H.runCron(b, null);\n'));
}

console.log(failN ? '\n=== FAIL -- ' + failN + ' fail (no-live-cfg) ===' : '\n=== PASS -- 0 fail (no-live-cfg) ===');
process.exit(failN ? 1 : 0);
