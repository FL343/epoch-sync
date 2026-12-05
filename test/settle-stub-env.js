'use strict';
// test/settle-stub-env.js -- the end-to-end harness (test/lib/settle-stub.js) keeps the reconcile job's RUN-step variables
//   out of the validate.js child, whatever the parent env carries.
// Why (2026-12-05 incident): the GitLab fallback layer ran this suite with its CI variables in the env. SUPPORTER_DLC_APPID /
//   CLASSIC_APPID are read by supporters.js / classic.js (not by validate.js itself, so no hand list caught them), switched
//   those lanes on in the child, and test/guest-short-requeue.js (20) / test/pass-xp.js [10] went red there while the primary,
//   whose test step has none of them, stayed green: the fallback could not settle for three days, unseen.
// Pins: the run step's names are read from validate.yml (a variable added there is scrubbed too), every one of them is in
//   SCRUB, a real child spawned through runCron (with a probe script in place of validate.js) sees none of a polluted
//   parent's values, and the hand list alone (the code before) lets them through (mutation).
const fs = require('fs'), path = require('path'), os = require('os');
const H = require('./lib/settle-stub.js');

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };

console.log('-- the run step names --');
const CORE = ['STEAM_PUBLISHER_KEY', 'APPID', 'STATE_SALT', 'SUPPORTER_DLC_APPID', 'CLASSIC_APPID'];
T('read from validate.yml: 20+ names, the core secrets and the two app ids among them', H.RUN_STEP_VARS.length >= 20 && CORE.every((k) => H.RUN_STEP_VARS.includes(k)), H.RUN_STEP_VARS.join(' '));
T('every run step name is in SCRUB', H.RUN_STEP_VARS.every((k) => H.SCRUB.includes(k)), H.RUN_STEP_VARS.filter((k) => !H.SCRUB.includes(k)).join(' '));
{
  const wf = [
    'jobs:', '  reconcile:', '    steps:',
    '      - name: gate', '        env:', '          FLAG_URL: ${{ secrets.FLAG_URL }}', '        run: echo',
    '      - name: run', '        env:', '          # a comment line', '          APPID: ${{ secrets.APPID }}', '          STRICT_BOARDS: "1"', '', '          SUPPORTER_DLC_APPID: ${{ secrets.SUPPORTER_DLC_APPID }}',
    '        run: node validate.js', '      - name: persist', '        env:', '          OTHER: x', '        run: echo',
  ].join('\n');
  const got = H.runStepVars(wf);
  T('parser: the run step\'s env only (not the gate\'s, not persist\'s, comments and blank lines skipped)', got.join(' ') === 'APPID STRICT_BOARDS SUPPORTER_DLC_APPID', got.join(' '));
  T('parser: no run step / no env block -> nothing', H.runStepVars('steps:\n  - name: gate\n    run: x\n').length === 0 && H.runStepVars('  - name: run\n    run: node validate.js\n').length === 0);
}

console.log('-- a polluted parent env does not reach the child --');
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'settle-stub-env-'));
  const probe = path.join(dir, 'probe.js');
  fs.writeFileSync(probe, "const k = JSON.parse(process.env.PROBE_KEYS); const o = {}; for (const n of k) o[n] = process.env[n] == null ? null : process.env[n]; console.log('PROBE ' + JSON.stringify(o));\n");
  const keys = H.RUN_STEP_VARS.slice();
  const saved = {};
  for (const k of keys) { saved[k] = process.env[k]; process.env[k] = 'polluted'; }
  let seen = null, out = '';
  try {
    const r = H.runCron([], {}, { PROBE_KEYS: JSON.stringify(keys) }, probe, 'settle-stub-env');
    out = r.out;
    const line = String(r.out).split('\n').find((l) => l.startsWith('PROBE '));
    seen = line ? JSON.parse(line.slice(6)) : null;
  } finally {
    for (const k of keys) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}
  }
  T('the probe ran in the child', !!seen, out.slice(0, 300));
  if (seen) {
    T('child: SUPPORTER_DLC_APPID and CLASSIC_APPID absent', seen.SUPPORTER_DLC_APPID === null && seen.CLASSIC_APPID === null, JSON.stringify({ d: seen.SUPPORTER_DLC_APPID, c: seen.CLASSIC_APPID }));
    const leaked = keys.filter((k) => seen[k] === 'polluted');
    T('child: no run step variable carries the parent\'s value', leaked.length === 0, leaked.join(' '));
    T('child: the stub\'s own values win (APPID 1, STATE_SALT s)', seen.APPID === '1' && seen.STATE_SALT === 's');
  }
  // mutation: the hand list alone (the harness before 12-05) lets the two app ids through
  const parent = {}; for (const k of keys) parent[k] = 'polluted';
  const old = Object.assign({}, parent); for (const k of H.SCRUB_LISTED) delete old[k];
  T('mutation: the hand list alone leaks SUPPORTER_DLC_APPID / CLASSIC_APPID (what turned the fallback red)', old.SUPPORTER_DLC_APPID === 'polluted' && old.CLASSIC_APPID === 'polluted');
  const now = H.childEnv({}, {}, {}, parent);
  T('childEnv on the same parent: neither', now.SUPPORTER_DLC_APPID === undefined && now.CLASSIC_APPID === undefined);
}

console.log(failN ? ('FAIL x' + failN) : 'ALL OK (settle-stub-env)');
process.exit(failN ? 1 : 0);
