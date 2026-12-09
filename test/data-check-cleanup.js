'use strict';
// O1247 (2026-12-10, coordinator 00:45 four-2): cleaning up never turns a finished check into a throw, and a temporary
//   file written again is retried -- neither can move a tier. tools/data-check.js check() removes its temporary folders
//   in a finally (a throw there was "could not check", exit 2, after the answer was done); rulesEff and the job's table
//   read write a temporary file again and again (Windows: another process -- a virus scanner -- can hold the old one a
//   moment). Made to fail here in-process, only for the tool's own temporary paths, and put back after:
//   [1] every delete of the tool's temporary folders throws EBUSY: the same tier, digest, errors and effects as a clean
//       run; one note names what was left behind (not an effect line); the command's exit code is the clean one.
//   [2] the first write of each temporary file throws EPERM: the same result as a clean run (the write is retried).
//   [3] the reminder a reader change gets when it alone makes log entries be written back otherwise (the wording; the
//       tier rule that uses it is the top commit's).
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const ROOT = path.join(__dirname, '..');
const TMPROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'dccleanup-'));
if (!process.env.RULES_CFG_FILE) process.env.RULES_CFG_FILE = path.join(TMPROOT, 'no-rules-cfg.json');   // never the live numbers (test/no-live-cfg.js)
const DC = require(path.join(ROOT, 'tools', 'data-check.js'));
const S = require(path.join(__dirname, 'lib', 'data-check-paths.js'));
const RL = require(path.join(__dirname, 'root-listing.js'));
const { once, judged } = require(path.join(__dirname, 'lib', 'once.js'));   // (a throw is run once more, never a verdict)
process.on('exit', () => { try { fs.rmSync(TMPROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch (e) { /* */ } });
let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + String(detail).slice(0, 1500) : '')); } };
const J = JSON.stringify, hx = (c) => c.repeat(64);
const K = S.kit(ROOT), NOW = S.NOW, HOUR = 3600000;
// the tool's own temporary folders: os.tmpdir()/data-check-XXXXXX and data-check-code-XXXXXX
const TOOL_TMP = (p) => { const rel = path.relative(os.tmpdir(), String(p)); return !rel.startsWith('..') && /^data-check-(code-)?[A-Za-z0-9]{6}([\\/]|$)/.test(rel); };
const left = [];
function patched(name, impl, fn) {
  const real = fs[name];
  fs[name] = function (...args) { return impl(real, ...args); };
  try { return fn(); } finally { fs[name] = real; }
}
// a repo that carries the job's code (each push read with the readers of its own tree: the tool makes a code folder)
const W = fs.mkdtempSync(path.join(TMPROOT, 'w-'));
const env0 = Object.assign({}, process.env, { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@x', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@x' });
const git = (a) => cp.execFileSync('git', ['-C', W].concat(a), { env: env0, encoding: 'utf8', maxBuffer: 1 << 28 });
git(['init', '-q']); git(['config', 'core.autocrlf', 'false']);
const put = (files, msg) => { for (const [n, v] of Object.entries(files)) { const p = path.join(W, n); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, v); } git(['add', '-A']); git(['commit', '-q', '--allow-empty', '-m', msg]); return git(['rev-parse', 'HEAD']).trim(); };
const code = {};
for (const n of RL.rootEntries(ROOT)) if (n.endsWith('.js') && !RL.isScratch(n)) code[n] = fs.readFileSync(path.join(ROOT, n), 'utf8');
for (const n of fs.readdirSync(path.join(ROOT, 'tools'))) if (n.endsWith('.js') && !RL.isScratch(n)) code['tools/' + n] = fs.readFileSync(path.join(ROOT, 'tools', n), 'utf8');
const c0 = put(Object.assign({ 'attest-keys.json': J(K.table(), null, 2) + '\n', 'rules-cfg.json': J(K.rules(), null, 2) + '\n' }, code), 'code + good data');
// a push with effects (a digest): a revoke stamp on a live key, and the next revision of the remote numbers
const t1 = K.table(); t1.keys['2099010101'].pubInfo[hx('d')].revokedAt = new Date(NOW - HOUR).toISOString();
const r0 = K.rules(), v1 = Object.assign({}, r0.vals, { [K.PP.CFG_KEYS[0]]: r0.vals[K.PP.CFG_KEYS[0]] === 0.5 ? 0.6 : 0.5 });
const c1 = put({ 'attest-keys.json': J(t1, null, 2) + '\n', 'rules-cfg.json': K.RC.render({ rev: 3, vals: v1 }, [{ rev: 2, vals: r0.vals, until: new Date(NOW - HOUR).toISOString() }].concat(r0.log)) }, 'a revoke, the next revision');
const chk = () => DC.check({ root: W, base: c0, head: c1, now: NOW });
const sameAs = (a, b) => a.tier === b.tier && a.digest === b.digest && J(a.errors) === J(b.errors) && J(a.effects) === J(b.effects) && J(a.relative) === J(b.relative);
const clean = chk();

console.log('-- [1] every delete of the tool\'s temporary folders throws --');
{
  let hits = 0;
  const x = once('[1] the check, deletes failing', () => patched('rmSync', (real, p, o) => { if (TOOL_TMP(p)) { hits++; left.push(p); const e = new Error('EBUSY: resource busy or locked, rmdir \'' + p + '\''); e.code = 'EBUSY'; throw e; } return real(p, o); }, chk));
  const r = x.value || {};
  T('[1] the check returns (no throw: cleaning up is not the check), deletes tried ' + hits, !x.threw && hits >= 2, judged(x));
  T('[1] ... the same tier, digest, errors, effects and screen as a clean run (' + clean.tier + ')', !x.threw && clean.tier === 'digest' && sameAs(r, clean), J({ r: [r.tier, r.digest], clean: [clean.tier, clean.digest] }));
  T('[1] ... one note says what was left behind; no effect line does', !x.threw && (r.notes || []).filter((n) => /a temporary folder was left behind/.test(n)).length === 1 && !(r.effects || []).some((l) => /left behind/.test(l)), J(r.notes));
  const io = () => { const out = [], err = []; return { out, err, io: { log: (s) => out.push(String(s)), err: (s) => err.push(String(s)) } }; };
  const a = io(), b = io();
  const sa = DC.cli(['--root', W, '--base', c0, '--head', c1], a.io);
  const sb = patched('rmSync', (real, p, o) => { if (TOOL_TMP(p)) { left.push(p); const e = new Error('EBUSY'); e.code = 'EBUSY'; throw e; } return real(p, o); }, () => DC.cli(['--root', W, '--base', c0, '--head', c1], b.io));
  T('[1] the command: the clean exit code (' + sa + ') with deletes failing, not 2', sa === 1 && sb === sa && !b.err.some((l) => /could not check/.test(l)), J({ sa, sb, err: b.err.slice(0, 2) }));
}

console.log('-- [2] the first write of each temporary file throws --');
{
  const seen = new Set();
  let hits = 0;
  const x = once('[2] the check, first writes failing', () => patched('writeFileSync', (real, p, ...rest) => { if (TOOL_TMP(p) && /(rules-cfg|attest-keys)\.json$/.test(String(p)) && !seen.has(String(p))) { seen.add(String(p)); hits++; const e = new Error('EPERM: operation not permitted, open \'' + p + '\''); e.code = 'EPERM'; throw e; } return real(p, ...rest); }, chk));
  T('[2] the check returns, the same result as a clean run (each temporary file\'s first write failed: ' + hits + ')', !x.threw && hits >= 2 && sameAs(x.value, clean), judged(x) + J({ hits, r: x.value && [x.value.tier, x.value.digest] }));
}

console.log('-- [3] the reminder of a reader change --');
{
  const m = 'rules-cfg.json: the log has 2 entries tools/rules-cfg.js writes back otherwise (revision 3, 1): its next set would change them -- write them as it does';
  const got = typeof DC.writesBackNote === 'function' ? DC.writesBackNote(m) : null;
  T('[3] the line: !! and the revisions, that the file did not change, that the next set rewrites them and goes on its own with a nod',
    got === '!! rules-cfg.json: this push\'s readers write back 2 log entries otherwise (revision 3, 1); the file is as it was -- the next set of tools/rules-cfg.js rewrites them: push that on its own (it needs an approval)', J(got));
}
for (const p of left) { try { fs.rmSync(p, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch (e) { /* */ } }
console.log(failN ? '\n=== FAIL -- ' + failN + ' fail (data-check-cleanup) ===' : '\n=== PASS -- 0 fail (data-check-cleanup) ===');
process.exit(failN ? 1 : 0);
