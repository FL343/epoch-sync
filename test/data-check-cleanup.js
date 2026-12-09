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
//   [4] (review 9 S3) the temporary remote numbers file of the read before cannot be deleted: every time -> could not
//       check (exit 2), never that file read as "no file"; twice per delete, then it works -> the result of no fault.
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
console.log('-- [4] the temporary remote numbers file of the read before cannot be deleted --');
// (review 9 S3, coordinator 12-10 04:22: a side with no file reads the defaults only when the file of the read before is
//   gone. A base the job cannot use, with no good version in history, is read as "no file" right after the base itself:
//   a delete that failed in silence left the base's text there -- the head at revision 5 then read as a change from
//   "unusable" (a digest, a wrong screen) instead of 0 -> 5 (never))
{
  const W2 = fs.mkdtempSync(path.join(TMPROOT, 'w2-'));
  const git2 = (a) => cp.execFileSync('git', ['-C', W2].concat(a), { env: env0, encoding: 'utf8', maxBuffer: 1 << 28 });
  git2(['init', '-q']); git2(['config', 'core.autocrlf', 'false']);
  const put2 = (files, msg) => { for (const [n, v] of Object.entries(files)) { const p = path.join(W2, n); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, v); } git2(['add', '-A']); git2(['commit', '-q', '--allow-empty', '-m', msg]); return git2(['rev-parse', 'HEAD']).trim(); };
  const b0 = put2(Object.assign({ 'attest-keys.json': J(K.table(), null, 2) + '\n', 'rules-cfg.json': '{ not json' }, code), 'code + a remote numbers file that never parsed');
  // revision 5: five sets of the real tool from the defaults
  let cur = { rev: 0, vals: {} }, log = [];
  for (const k of K.PP.CFG_KEYS) cur.vals[k] = K.PP.DEFAULTS[k];
  for (let i = 0; i < 5; i++) { const nx = K.RC.next(cur, log, { [K.PP.CFG_KEYS[0]]: [0.11, 0.22, 0.33, 0.44, 0.55][i] }, new Date(NOW - (10 - i) * HOUR).toISOString()); cur = nx.cfg; log = nx.log; }
  const h5 = put2({ 'rules-cfg.json': K.RC.render(cur, log) }, 'revision 5');
  const chk2 = () => DC.check({ root: W2, base: b0, head: h5, now: NOW });
  const RULES_TMP = (p) => TOOL_TMP(p) && /[\\/]rules-cfg\.json$/.test(String(p));
  const normal = chk2();
  T('[4] (the push without a fault: never -- revision 0 -> 5, the defaults against the head)', normal.tier === 'never' && normal.errors.some((e) => /revision 0 -> 5/.test(e)), J({ tier: normal.tier, errors: normal.errors.slice(0, 2) }));
  const always = (real, p, ...rest) => { if (RULES_TMP(p)) { const e = new Error('EBUSY: resource busy or locked, unlink \'' + p + '\''); e.code = 'EBUSY'; throw e; } return real(p, ...rest); };
  let threw = null, r = null;
  try { r = patched('unlinkSync', always, chk2); } catch (e) { threw = e; }
  T('[4] every delete of the temporary remote numbers file fails: could not check (it throws, on that delete) -- never the read before taken for "no file" (it was ' + (r ? r.tier : 'a throw') + ')', !!threw && /EBUSY: resource busy or locked, unlink/.test(String(threw && threw.message)), r ? J({ tier: r.tier, digest: r.digest, effects: r.effects.filter((l) => /^rules current/.test(l)) }) : 'it threw: ' + String(threw && threw.stack ? threw.stack.split('\n').slice(0, 3).join(' | ') : threw).slice(0, 600));
  const io2 = () => { const out = [], err = []; return { out, err, io: { log: (s) => out.push(String(s)), err: (s) => err.push(String(s)) } }; };
  const o = io2();
  const st = patched('unlinkSync', always, () => DC.cli(['--root', W2, '--base', b0, '--head', h5], o.io));
  T('[4] ... the command exits 2 ("could not check", that delete named), not 1 with a digest to approve', st === 2 && o.err.some((l) => /could not check -- EBUSY: resource busy or locked, unlink/.test(l)) && !o.out.some((l) => /^Data-check-allow:/.test(l)), J({ st, err: o.err.slice(0, 1), out: o.out.filter((l) => /Data-check-allow|rules current/.test(l)) }));
  let k = 0;
  const twice = (real, p, ...rest) => { if (RULES_TMP(p) && (++k % 3) !== 0) { const e = new Error('EPERM: operation not permitted, unlink \'' + p + '\''); e.code = 'EPERM'; throw e; } return real(p, ...rest); };
  const x = once('[4] the check, each delete failing twice', () => patched('unlinkSync', twice, chk2));
  T('[4] each delete fails twice, then works: the same tier, digest, errors, effects and screen as without the fault', !x.threw && sameAs(x.value, normal), judged(x) + J({ r: x.value && [x.value.tier, x.value.digest], normal: [normal.tier, normal.digest] }));
  fs.rmSync(W2, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
for (const p of left) { try { fs.rmSync(p, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch (e) { /* */ } }
console.log(failN ? '\n=== FAIL -- ' + failN + ' fail (data-check-cleanup) ===' : '\n=== PASS -- 0 fail (data-check-cleanup) ===');
process.exit(failN ? 1 : 0);
