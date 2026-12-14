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
//   [3] static, on the workflows: a step that starts test files itself instead of through tools/run-tests.js (the nightly
//       tools/time-bomb.js, the shadow's own checks) sets RULES_CFG_FILE to a file that does not exist; over 200 tests load
//       validate.js in their own process, so the place to point it away is the one that starts them (2026-12-15: the first
//       write of the numbers, 12-19, would have turned catch-up / points-plan-fixtures red every night)
//   [4] the files whose checks a moved number turns red when they are run directly (all of test/*.js run one by one, 2026-12-15, with
//       the revision prepared for 12-19 and with every number moved) point RULES_CFG_FILE away themselves; each runs green here
//       beside a live file with every number moved, and one without its line turns red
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

// ---- [3] the workflows ----
function directSteps(yml) {   // the steps that start test files without the runner -> [{ name, ok }]
  const out = [];
  for (const step of yml.replace(/\r\n/g, '\n').split(/\n(?= {6}- )/).slice(1)) {
    const code = step.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
    const tb = /node tools\/time-bomb\.js/.test(code) && !/ --runner /.test(code);
    const direct = /\bnode (?:shadow\/)?test\//.test(code) || (/in (?:shadow\/)?test\/\*\.js/.test(code) && /\bnode "?\$/.test(code));
    if (!tb && !direct) continue;
    out.push({ name: (/name: (.*)/.exec(step) || [])[1] || '?', ok: /^ {10}RULES_CFG_FILE: \$\{\{ runner\.temp \}\}\/no-live-data\/rules-cfg\.json/m.test(code) });
  }
  return out;
}
{
  const WF = path.join(ROOT, '.github', 'workflows');
  const found = [], bad = [];
  for (const f of fs.readdirSync(WF).filter((x) => /\.ya?ml$/.test(x))) for (const s of directSteps(fs.readFileSync(path.join(WF, f), 'utf8'))) { found.push(f + ' "' + s.name + '"'); if (!s.ok) bad.push(f + ' "' + s.name + '"'); }
  T('[3] every workflow step that starts test files without the runner points RULES_CFG_FILE away (' + found.join(', ') + ')', bad.length === 0 && found.some((x) => /^audit\.yml/.test(x)), bad.join(' '));
  const audit = fs.readFileSync(path.join(WF, 'audit.yml'), 'utf8');
  const cut = audit.replace(/^ {10}RULES_CFG_FILE:.*\n/m, '');
  T('[3] mutation "the nightly time-bomb step without it" -> caught', cut !== audit && directSteps(cut).some((s) => !s.ok));
  const step = (run) => '    steps:\n      - name: x\n        run: ' + run + '\n';
  T('[3] the scan: node test/x.js and a loop over test/*.js are direct; the runner is not',
    directSteps(step('node test/a.js')).length === 1 && directSteps(step('for f in test/*.js; do node "$f"; done')).length === 1 && directSteps(step('node tools/run-tests.js --jobs=4 test/*.js')).length === 0);
}

// ---- [4] the files that read the numbers, run directly ----
{
  const READS_NUMBERS = ['catch-up.js', 'endless-settle.js', 'points-plan-fixtures.js', 'reissue-list.js'];
  const LOAD = /const v = require\([^\n]*;\n/, SET = /^process\.env\.RULES_CFG_FILE = [^\n]*\n/m;
  const points = (src) => { const i = src.search(LOAD), j = src.search(SET); return j >= 0 && i > j; };
  const missing = READS_NUMBERS.filter((f) => !points(fs.readFileSync(path.join(__dirname, f), 'utf8')));
  T('[4] ' + READS_NUMBERS.join(' / ') + ': RULES_CFG_FILE is pointed away before validate.js is loaded', missing.length === 0, missing.join(' '));
  // endless-settle.js (one second) for real, as if a legal live file with every number moved lay beside the code (the read of it is
  //   answered in the child; nothing is written into the checkout)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'no-live-cfg-run-'));
  try {
    const PP = require(path.join(ROOT, 'points-plan.js')), vals = {};
    for (const k of PP.CFG_KEYS) vals[k] = Math.round((PP.DEFAULTS[k] + (PP.DEFAULTS[k] >= 0.5 ? -0.3 : 0.3)) * 1000) / 1000;
    const cfg = { rev: 7, vals }, file = path.join(__dirname, 'endless-settle.js'), src = fs.readFileSync(file, 'utf8');
    const env = Object.assign({}, process.env); delete env.RULES_CFG_FILE;
    const run = (body) => {
      const s = path.join(tmp, 'run.js');
      fs.writeFileSync(s, "const fs = require('fs'), path = require('path'), Module = require('module'); const real = fs.readFileSync, root = " + JSON.stringify(ROOT) + ';\n' +
        'fs.readFileSync = function (p, ...a) { return typeof p === "string" && path.basename(p) === "rules-cfg.json" && path.resolve(path.dirname(p)) === path.resolve(root) ? ' + JSON.stringify(JSON.stringify(cfg)) + ' : real.call(this, p, ...a); };\n' +
        'const file = ' + JSON.stringify(file) + ', m = new Module(file, null); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file)); m._compile(' + JSON.stringify(body) + ', file);\n');
      return cp.spawnSync(process.execPath, [s], { encoding: 'utf8', timeout: 120000, env });
    };
    const a = run(src), b = run(src.replace(SET, ''));
    T('[4] endless-settle.js run directly beside a live file with every number moved: green', !!PP.rulesCfgOf(cfg) && a.status === 0, (a.stdout + a.stderr).slice(-400));
    T('[4] mutation "without its line" -> red', src.replace(SET, '') !== src && b.status === 1 && /FAIL/.test(b.stdout), (b.stdout + b.stderr).slice(-300));
  } finally { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {} }
}

console.log(failN ? '\n=== FAIL -- ' + failN + ' fail (no-live-cfg) ===' : '\n=== PASS -- 0 fail (no-live-cfg) ===');
process.exit(failN ? 1 : 0);
