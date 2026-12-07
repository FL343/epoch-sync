#!/usr/bin/env node
'use strict';
// ============================================================
// tools/code-hash.js -- fingerprint of the reconcile CODE, for skipping a test run that already passed (O463).
// ============================================================
// Why: validate.yml runs the whole test suite before every 5-min reconcile. As audit fixes landed end-to-end tests
//   (each spawning validate.js tens to hundreds of times) the suite went from seconds (2026-10-08) to 3+ min (10-13)
//   while the settlement itself stayed at about a second -- most of the cadence, and at that rate past the 10-min job
//   timeout (no settlement at all). Same code + same node = same verdict, so a pass needs proving once per code change.
// What goes in: every tracked file (path + blob id from `git ls-files -s`) EXCEPT the state files the workflows write
//   back on every tick (otherwise the key would change every 5 min), plus the node version. State files are read from
//   the workflows themselves -- the persist loops (`for f in a.json b.json; do` + `[ -f "$f" ]`) and the literal
//   `git add [--] <file>` lines -- so a new state file lands in the list the day its workflow learns to write it.
//   Hand-maintained root json (word lists, caps) are code: CONFIG_JSON. test/code-hash.js fails when a root-level json
//   is in none of the lists (state / CONFIG_JSON / DATA_JSON), so a new file has to be classified on purpose.
// What stays out besides the state (O1247, 2026-12-08): DATA -- files operations change for a package or a decision, not
//   for a code change: the key table (attest-keys.json, two or three pushes every package) and the remote numbers
//   (rules-cfg.json). Each push of one used to change the fingerprint and made the reconcile prove the whole suite again
//   before it settled (2026-12-05: 38 minutes without a settle after a key push), while the suite never guarded their
//   content (it only needs them to parse). Their own check is tools/data-check.js: before a push, and on main by
//   data-check.yml -- outside the settle path. DATA_JSON = exact root paths, nothing else. The hand-written lists
//   (lists/**/*.json: reissue / give-back) stay code on purpose: a few pushes a year, each one asked for anyway, and
//   their tests (test/reissue-list.js, test/giveback-list.js) are the guard against paying a list twice.
//   Kept literal in this file: the operators' local push gate (kept outside this repo) copies each tree's version of this
//   file to a temp dir, requires it and calls codeHash(ls, state, nodeVersion) -- no repo-relative require, no I/O at load.
// Usage: node tools/code-hash.js            -> prints the hex fingerprint (validate.yml: cache key tests-pass-<hex>)
//        node tools/code-hash.js --explain  -> also lists the state / config / data split (stderr)
// ============================================================
const fs = require('fs'), path = require('path'), cp = require('child_process'), crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
// 2026-11-20: pt-seedcap.json / demo-seedcap.json lost their writer (seedcap.yml's playtest / demo twin jobs retired: playtest
//   closed 10-23, demo disabled 11-16) and stay as the frozen final record (playtest.yml / demo.yml still name them, read-only)
//   -> no longer state, counted with the hand-kept json.
const CONFIG_JSON = ['confirmed-errors.json', 'feedback-mod.json', 'feedback-wordlist.json', 'gr-caps.json', 'recover-shards.json', 'resettle.json', 'rfduo-caps.json', 'pt-seedcap.json', 'demo-seedcap.json'];   // resettle.json: Q413 one-shot re-settlement list (tools/resettle-once.js)
// O1247: data, not code (see the header) -- checked by tools/data-check.js, not by the suite
const DATA_JSON = ['attest-keys.json', 'rules-cfg.json'];
function isData(p) { return DATA_JSON.indexOf(p) >= 0; }

// root-level files any workflow writes back (persist loops + literal git add)
function stateFiles(root) {
  const out = new Set();
  const dir = path.join(root, '.github', 'workflows');
  for (const f of fs.readdirSync(dir).filter((x) => /\.ya?ml$/.test(x)).sort()) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const m of src.matchAll(/for f in ([^;\n]+); do\s*\n\s*\[ -f "\$f" \]/g)) for (const n of m[1].trim().split(/\s+/)) out.add(n);
    for (const m of src.matchAll(/^\s*git add (?:-- )?([^\n]+)$/gm)) for (const n of m[1].trim().split(/\s+/)) if (!n.startsWith('$')) out.add(n);
  }
  for (const n of out) if (!/^[\w.-]+$/.test(n)) out.delete(n);   // root-level names only
  return out;
}

// `git ls-files -s` text -> fingerprint (pure: test/code-hash.js feeds it synthetic listings). State files and DATA stay out.
function codeHash(lsFiles, state, nodeVersion) {
  const lines = String(lsFiles).split('\n').filter(Boolean).filter((l) => { const p = l.split('\t')[1]; return !state.has(p) && !isData(p); });
  return crypto.createHash('sha256').update('o463-v1\n' + nodeVersion + '\n' + lines.join('\n')).digest('hex').slice(0, 40);
}

function lsFiles(root) {
  const r = cp.spawnSync('git', ['ls-files', '-s'], { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 });
  if (r.status !== 0) throw new Error('git ls-files failed: ' + (r.stderr || r.error));
  return r.stdout;
}

module.exports = { CONFIG_JSON, DATA_JSON, isData, stateFiles, codeHash, lsFiles };

if (require.main === module) {
  const state = stateFiles(ROOT);
  const ls = lsFiles(ROOT);
  if (process.argv.includes('--explain')) {
    const rootJson = ls.split('\n').filter(Boolean).map((l) => l.split('\t')[1]).filter((p) => /^[^/]+\.json$/.test(p));
    process.stderr.write('state (skipped): ' + [...state].sort().join(' ') + '\n');
    process.stderr.write('config json (hashed): ' + rootJson.filter((p) => !state.has(p) && !isData(p)).join(' ') + '\n');
    process.stderr.write('data (not hashed; tools/data-check.js): ' + ls.split('\n').filter(Boolean).map((l) => l.split('\t')[1]).filter(isData).join(' ') + '\n');
  }
  process.stdout.write(codeHash(ls, state, process.version) + '\n');
}
