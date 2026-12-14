'use strict';
// O989 / O1152 (2026-12-08, the season coordinator after the rules-season review of "a rules-cfg.json the job cannot use"): such a
//   file makes every run fall back to the defaults and hold every couch match (with no limit; the kept records of Q373 last 24 h)
//   while the only sign is a warning in the run log nobody reads. The canary (.github/workflows/canary.yml) now checks the file on
//   main every few hours and fails -- GitHub's failure e-mail, the client repo's CI health line. Not on the settle path. And the
//   job, tools/rules-cfg.js (the push gate of O1247 runs its check) and the canary read the file one way: rules-cfg-read.js.
//   [1] the canary: a step runs exactly `node tools/rules-cfg.js check`, even when the freshness step failed (if: !cancelled()),
//       after a non-cone sparse checkout of rules-cfg-read.js + tools/rules-cfg.js + points-plan.js + rules-cfg.json (itself run
//       even when freshness failed); the workflow may read contents
//   [2] those four files are enough: copied alone into an empty dir, the step's command exits 1 on each way a file is unusable and
//       0 on a usable one (old keys only / every key / an empty object) and on none
//   [3] one reading: validate.js loadRulesCfg and tools/rules-cfg.js check agree on every file of [2] (usable or not, and the
//       numbers); both read through rules-cfg-read.js
//   [M] mutations: the step without its if / the step gone / the checkout without a file -> [1] red; a check that always exits 0,
//       a points-plan.js that needs one more file -> [2] red; a tool reading the file its own way (taking revision 128) -> [3] red
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB) delete process.env[k];
for (const k of H.FILE_VARS) delete process.env[k];
process.env.RULES_CFG_FILE = path.join(os.tmpdir(), 'no-rules-cfg-' + process.pid, 'rules-cfg.json');   // never the live remote numbers
process.env.STATE_SALT = 's';
const v = require(H.VALIDATE);
const ROOT = H.ROOT;
const PP = require(path.join(ROOT, 'points-plan.js'));

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rules-cfg-canary-'));
process.on('exit', () => { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {} });
console.log('=== rules-cfg canary + one reading (O989 / O1152) ===');

// ---- [1] the canary ----
const FILES = ['rules-cfg-read.js', 'tools/rules-cfg.js', 'points-plan.js', 'rules-cfg.json'];
function canaryProblems(src) {
  const out = [];
  const steps = src.split(/\n(?=      - )/);
  const step = (re) => steps.find((s) => re.test(s));
  const chk = step(/\n\s+run: node tools\/rules-cfg\.js check\s*(\n|$)/) || (/^      - [\s\S]*run: node tools\/rules-cfg\.js check\s*$/m.test(steps[steps.length - 1]) ? steps[steps.length - 1] : null);
  if (!chk) out.push('no step runs exactly "node tools/rules-cfg.js check"');
  else if (!/\n\s+if: \$\{\{ !cancelled\(\) \}\}/.test(chk)) out.push('the rules-cfg step does not run when the freshness step failed (if: ${{ !cancelled() }})');
  const co = step(/uses: actions\/checkout@/);
  if (!co) out.push('no checkout step');
  else {
    if (!/\n\s+if: \$\{\{ !cancelled\(\) \}\}/.test(co)) out.push('the checkout does not run when the freshness step failed');
    if (!/sparse-checkout-cone-mode: false/.test(co)) out.push('the sparse checkout is not non-cone (single files)');
    for (const f of FILES) if (!new RegExp('\\n\\s+' + f.replace(/[.\/]/g, (c) => '\\' + c) + '\\s*\\n').test(co + '\n')) out.push('the checkout leaves out ' + f);
    if (chk && steps.indexOf(co) > steps.indexOf(chk)) out.push('the checkout comes after the check');
  }
  if (!/\npermissions:[\s\S]*?\n  contents: read/.test(src)) out.push('the workflow may not read contents');
  return out;
}
const CANARY = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'canary.yml'), 'utf8');
{
  const p = canaryProblems(CANARY);
  T('[1] canary.yml: checkout of the four files, then "node tools/rules-cfg.js check", both run even when freshness failed; contents: read', p.length === 0, p.join('; '));
  const muts = [
    ['the check step without its if', CANARY.replace(/(- name: rules-cfg\n)\s+if: \$\{\{ !cancelled\(\) \}\}\n/, '$1')],
    ['the check step gone', CANARY.replace(/\n      - name: rules-cfg\n[\s\S]*$/, '\n')],
    ['the checkout without points-plan.js', CANARY.replace(/\n\s+points-plan\.js\n/, '\n')],
    ['the checkout without its if', CANARY.replace(/(- name: checkout the remote numbers\n)\s+if: \$\{\{ !cancelled\(\) \}\}\n/, '$1')],
  ];
  for (const [what, m] of muts) T('[M] mutation "' + what + '" -> [1] red', m !== CANARY && canaryProblems(m).length > 0, m === CANARY ? 'mutation did not apply' : '');
}

// ---- [2] the four files alone; [3] the job's reading agrees ----
const K4 = { COUCH_SOLO_LOSS: 0.8, COUCH_PAIR_WIN: 0.7, COUCH_DUO_MULT: 1, COUCH_LP_MULT: 1 };
const all = (over) => { const o = {}; for (const k of PP.CFG_KEYS) o[k] = PP.DEFAULTS[k]; return Object.assign(o, over); };
const CASES = [
  ['no file', null, true],
  ['an empty object', '{}', true],
  ['the four old keys only (rev 1)', JSON.stringify({ rev: 1, vals: K4 }), true],
  ['every key, the 12-18 numbers (rev 2)', JSON.stringify({ rev: 2, vals: all({ ELP_CATCH: 0.2, ELP_CATCH_TOP: 0.6, ENDLESS_XP_X: 0.5, RUSH_X: 1 }), log: [{ rev: 1, vals: K4 }] }), true],
  ['not JSON', '{"rev": 1, "vals": {', false],
  ['revision 128', JSON.stringify({ rev: 128, vals: all({}) }), false],
  ['a number over 1', JSON.stringify({ rev: 3, vals: all({ RUSH_X: 1.5 }) }), false],
  ['four decimals', JSON.stringify({ rev: 3, vals: all({ ELP_CATCH: 0.1234 }) }), false],
  ['revision 0 off the defaults', JSON.stringify({ rev: 0, vals: all({ COUCH_PAIR_WIN: 0.7 }) }), false],
  ['an old key missing', JSON.stringify({ rev: 3, vals: { COUCH_SOLO_LOSS: 0.8, COUCH_PAIR_WIN: 0.7, COUCH_DUO_MULT: 1 } }), false],
  ['an array', '[1, 2]', false],
  ['unreadable (a directory)', 'DIR', false],
];
function lay(dir, body, ppSrc, toolSrc) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, 'tools'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'rules-cfg-read.js'), path.join(dir, 'rules-cfg-read.js'));
  fs.writeFileSync(path.join(dir, 'tools', 'rules-cfg.js'), toolSrc || fs.readFileSync(path.join(ROOT, 'tools', 'rules-cfg.js'), 'utf8'));
  fs.writeFileSync(path.join(dir, 'points-plan.js'), ppSrc || fs.readFileSync(path.join(ROOT, 'points-plan.js'), 'utf8'));
  const f = path.join(dir, 'rules-cfg.json');
  if (body === 'DIR') fs.mkdirSync(f); else if (body != null) fs.writeFileSync(f, body);
  return f;
}
const step = (dir) => { const r = cp.spawnSync(process.execPath, [path.join('tools', 'rules-cfg.js'), 'check'], { cwd: dir, encoding: 'utf8', env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot || '' } }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
const shown = (out) => { const m = /^rev (\d+)\s+(.*)$/m.exec(out); if (!m) return null; const vals = {}; for (const kv of m[2].trim().split(/\s+/)) { const [k, x] = kv.split('='); vals[k] = Number(x); } return { rev: Number(m[1]), vals }; };
{
  const bad2 = [], bad3 = [];
  CASES.forEach(([what, body, usable], i) => {
    const dir = path.join(tmp, 'c' + i), f = lay(dir, body);
    const r = step(dir);
    if (r.code !== (usable ? 0 : 1)) bad2.push(what + ': exit ' + r.code + ' ' + r.out.trim().slice(0, 160));
    const j = v.loadRulesCfg(f);
    if (!!j.bad === usable) bad3.push(what + ': the job ' + (j.bad ? 'refuses (' + j.bad + ')' : 'takes it') + ', the check exits ' + r.code);
    else if (usable) { const s = shown(r.out); if (!s || s.rev !== j.rev || PP.CFG_KEYS.some((k) => s.vals[k] !== j.vals[k])) bad3.push(what + ': the check shows ' + JSON.stringify(s) + ', the job reads ' + JSON.stringify(j)); }
  });
  T('[2] the four files alone: the check exits 1 on each of ' + CASES.filter((c) => !c[2]).length + ' unusable files, 0 on ' + CASES.filter((c) => c[2]).length + ' usable ones (none / {} / old keys / every key)', bad2.length === 0, bad2.join(' | '));
  T('[3] the job (validate.js loadRulesCfg) and the check agree on all ' + CASES.length + ' files, numbers included', bad3.length === 0, bad3.join(' | '));
  const vsrc = fs.readFileSync(H.VALIDATE, 'utf8'), tsrc = fs.readFileSync(path.join(ROOT, 'tools', 'rules-cfg.js'), 'utf8');
  const body = (src, head) => { const i = src.indexOf(head); return i < 0 ? '' : src.slice(i, src.indexOf('\n}', i)); };
  T('[3] both read through rules-cfg-read.js (validate.js loadRulesCfg, tools/rules-cfg.js read)', /rules-cfg-read\.js/.test(body(vsrc, 'function loadRulesCfg(')) && /rules-cfg-read\.js/.test(body(tsrc, 'function read(')) && !/JSON\.parse/.test(body(vsrc, 'function loadRulesCfg(')) && !/JSON\.parse/.test(body(tsrc, 'function read(')));
  // mutations
  const tool = tsrc;
  const always0 = tool.replace("if (r.bad) { console.error('rules-cfg: ' + file + ' is not usable (' + r.bad + '): the job runs the defaults and holds every couch match'); return 1; }", "if (r.bad) { console.error('rules-cfg: not usable'); return 0; }");
  { const dir = path.join(tmp, 'm1'); lay(dir, '{"rev": 1', null, always0); const r = step(dir); T('[M] mutation "the check always exits 0" -> [2] red (a broken file passes)', always0 !== tool && r.code === 0); }
  { const pp = "require('./streak-plan.js');\n" + fs.readFileSync(path.join(ROOT, 'points-plan.js'), 'utf8'); const dir = path.join(tmp, 'm2'); lay(dir, JSON.stringify({ rev: 1, vals: K4 }), pp); const r = step(dir); T('[M] mutation "points-plan.js needs one more file" -> [2] red (the four files are not enough: the step fails on a usable file)', r.code !== 0); }
  {
    const own = tool.replace("const r = require(path.join(__dirname, '..', 'rules-cfg-read.js')).readRulesCfg(file, PP);", "const r = (() => { let o; try { o = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return { cfg: { rev: 0, vals: {} }, obj: null }; } return { cfg: { rev: o.rev | 0, vals: o.vals || {} }, obj: o }; })();");
    const dir = path.join(tmp, 'm3'), f = lay(dir, JSON.stringify({ rev: 128, vals: all({}) }), null, own);
    const r = step(dir);
    T('[M] mutation "the tool reads the file its own way" -> [3] red (it takes revision 128, the job refuses it)', own !== tool && r.code === 0 && !!v.loadRulesCfg(f).bad);
  }
}

console.log(failN ? '\n=== FAIL -- ' + failN + ' fail (rules-cfg-canary) ===' : '\n=== PASS -- 0 fail (rules-cfg-canary) ===');
process.exit(failN ? 1 : 0);
