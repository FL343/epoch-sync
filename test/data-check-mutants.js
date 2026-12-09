'use strict';
// O1247 (2026-12-09, v7): moved out of test/data-check.js [10] as it was (coordinator 12-09 11:40: the file ran close to the
//   8-minute limit). Mutations of tools/data-check.js turn the matching case red. With the helpers the cases use: the
//   repo that carries the job's code (test/data-check.js [6]) and the scan for reads of the live data ([8]).
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
// before anything requires the tool: a tool that ran its command when required would end this file right here with the
//   command's exit code (0 on good data) -- every case below silently not run ([6] checks the behaviour on a real process)
if (!/\nif \(require\.main === module\) process\.exit\(cli\(process\.argv\.slice\(2\)\)\);\s*$/.test(fs.readFileSync(path.join(ROOT, 'tools', 'data-check.js'), 'utf8'))) {
  console.log('  FAIL  [6] tools/data-check.js runs its command only when run as one (the require.main === module line at its end)');
  process.exit(1);
}
const TMPROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'data-check-test-'));
if (!process.env.RULES_CFG_FILE) process.env.RULES_CFG_FILE = path.join(TMPROOT, 'no-rules-cfg.json');   // never the live numbers (test/no-live-cfg.js)
const DC = require(path.join(ROOT, 'tools', 'data-check.js'));
const { once, judged, caught, taken, trueOrThrow } = require(path.join(__dirname, 'lib', 'once.js'));   // (a throw is run once more, never a verdict)
const CH = require(path.join(ROOT, 'tools', 'code-hash.js'));
const PP = require(path.join(ROOT, 'points-plan.js'));
const V = require(path.join(ROOT, 'validate.js'));
const A = require(path.join(ROOT, 'attest.js'));
const RC = require(path.join(ROOT, 'tools', 'rules-cfg.js'));
process.on('exit', () => { try { fs.rmSync(TMPROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch (e) { /* */ } });

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };
const J = JSON.stringify;
const clone = (o) => JSON.parse(J(o));
const NOW = Date.parse('2099-01-03T00:00:00Z');   // a fixed "now" (no time bomb)
const DAY = 86400000, HOUR = 3600000, MIN = 60000;
const iso = (ms) => new Date(ms).toISOString();
const ctx = { A, PP, V, RC, channels: A.KEY_CHANNELS, elpMax: PP.ELP.VER };
const hx = (c) => c.repeat(64);
const has = (list, re) => list.some((m) => re.test(m));
const DIGEST_PIN = '4b50f3da76b24c63';   // [6]: the digest of one fixed push, the same on every machine
const msgs = (t) => DC.keysAbs(t, ctx).map((f) => f.msg);

// a table shaped like the live one (synthetic keys; the 2099 builds never collide with a real build number)
function table() {
  return { v: 1, keys: {
    '2026100101': { pubs: [hx('a')], sealed: true, at: '2026-10-01T00:00:00.000Z', pubInfo: { [hx('a')]: { ch: 'demo', retiredAt: '2026-10-02T00:00:00.000Z', revokedAt: '2026-10-09T00:00:00.000Z' } } },
    '2026111801': { pubs: [hx('b')], sealed: true, at: '2026-11-18T00:00:00.000Z', pubInfo: { [hx('b')]: { ch: 'ea', retiredAt: '2026-11-21T00:00:00.000Z', keepUntil: '2026-12-01T00:00:00.000Z' } } },
    '2026112201': { pubs: [hx('c')], sealed: true, at: '2026-11-22T00:00:00.000Z', pubInfo: { [hx('c')]: { ch: 'ea', elp: 7 } } },
    '2099010101': { pubs: [hx('d'), hx('e')], sealed: true, at: '2099-01-01T00:00:00.000Z', pubInfo: { [hx('d')]: { ch: 'ea', elp: PP.ELP.VER }, [hx('e')]: { ch: 'ea', elp: PP.ELP.VER } } },
    dev: { pubs: [hx('9')], sealed: false },
  } };
}
const info = (t, row, c) => t.keys[row].pubInfo[hx(c)];
const vals0 = () => { const o = {}; for (const k of PP.CFG_KEYS) o[k] = PP.DEFAULTS[k]; return o; };


// ---- a throwaway git repo per case group ----
function repo(name) {
  const dir = fs.mkdtempSync(path.join(TMPROOT, name + '-'));
  const g = (...args) => cp.execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@localhost', '-c', 'commit.gpgsign=false'].concat(args), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  g('init', '-q');
  const put = (o) => { for (const k of Object.keys(o || {})) { const p = path.join(dir, k); if (o[k] === null) fs.rmSync(p, { force: true }); else { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof o[k] === 'string' ? o[k] : J(o[k], null, 2) + '\n'); } } };
  const commit = (files, msg) => { put(files); g('add', '-A'); g('commit', '-q', '--allow-empty', '-m', msg || 'x'); return g('rev-parse', 'HEAD').trim(); };
  const chk = (base, head, now, more) => DC.check(Object.assign({ root: dir, code: ROOT, base, head, now: now === undefined ? NOW : now }, more || {}));
  return { dir, g, put, commit, chk };
}
// a push: commit, check; a digest is approved (the person nods) and checked again
function push(Rp, base, files, msg, now) {
  const c = Rp.commit(files, msg || 'push');
  const r = Rp.chk(base, c, now);
  if (r.tier !== 'digest' || !r.needs.length) return { c, r, tier: r.errors.length ? 'never' : r.tier };
  Rp.g('reset', '-q', '--soft', base);
  const c2 = Rp.commit(files, (msg || 'push') + '\n\nData-check-allow: ' + r.needs[0]);
  const r2 = Rp.chk(base, c2, now);
  return { c: c2, r: r2, first: r, tier: r2.errors.length ? 'never' : 'digest' };
}
const tbl = (f) => { const t = table(); if (f) f(t); return t; };

// a repo that carries the job's code (the command reads its readers out of --head's tree), and a commit whose reader knows
//   one endless rules version less (shared with [10])
const CODEREPO = (() => {
  const RL = require(path.join(__dirname, 'root-listing.js'));
  const files = {};
  for (const n of RL.rootEntries(ROOT)) if (n.endsWith('.js') && !RL.isScratch(n)) files[n] = fs.readFileSync(path.join(ROOT, n), 'utf8');
  for (const n of fs.readdirSync(path.join(ROOT, 'tools'))) if (n.endsWith('.js') && !RL.isScratch(n)) files['tools/' + n] = fs.readFileSync(path.join(ROOT, 'tools', n), 'utf8');
  files['attest-keys.json'] = table();
  const Rc = repo('code');
  const k0 = Rc.commit(files, 'code + data');
  const lowered = files['points-plan.js'].replace(/(\bVER\s*:\s*)(\d+)/, (m, a, v) => a + (Number(v) - 1));
  const k1 = Rc.commit({ 'points-plan.js': lowered }, 'a reader that knows one elp less');
  return { Rc, files, k0, k1, lowered };
})();

const ROOT_READ = /(?:require\('path'\)|path)\.(?:join|resolve)\(\s*(?:H\.ROOT|ROOT|__dirname\s*,\s*'\.\.'|path\.dirname\(\s*(?:H\.)?VALIDATE\s*\))\s*,\s*'(attest-keys\.json|rules-cfg\.json)'/g;
const LIVE_READS = {
  'test/attest.js|attest-keys.json': [1, 'loads the live table and checks the dev row is there and unsealed -- data-check enforces the same'],
  'test/bot-key-wait.js|attest-keys.json': [1, 'takes the live table as a base and adds its 2099 test keys -- it only needs the table to parse'],
  'test/recover-shards.js|attest-keys.json': [1, 'C: the four keys recover-shards.json names carry retire and revoke stamps, so data-check never lets them go; C also reads their own at -- dead October demo builds'],
  'test/guest-seat-settle.js|rules-cfg.json': [2, '[8] the live rules-cfg.json is usable -- the same reader as data-check\'s self-check'],
};
function liveReads(s) { return Array.from(String(s).matchAll(ROOT_READ), (m) => m[1]); }

console.log('-- [10] mutations of tools/data-check.js --');
// (DATA_CHECK_SKIP_SELFMUT=1: an outer mutation harness runs this file against each mutant of the tool; these in-file mutants
//   of the original are its business then, not the mutant's)
if (!process.env.DATA_CHECK_SKIP_SELFMUT) {
  const src = fs.readFileSync(path.join(ROOT, 'tools', 'data-check.js'), 'utf8');
  const mdir = fs.mkdtempSync(path.join(TMPROOT, 'mut-'));
  const W = repo('mutw');
  const w0 = W.commit({ 'attest-keys.json': table() }, 'base');
  const wt = (f) => { const t = table(); f(t); return t; };
  // each probe: the bad case of its kind, under the mutant -> true when it slips through (lands, or with no finding)
  const lands = (M, base, files, now) => { W.g('reset', '-q', '--hard', base); const c = W.commit(files, 'x'); let r; try { r = M.check({ root: W.dir, code: ROOT, base, head: c, now: now === undefined ? NOW : now }); } catch (e) { return caught(e, false); }
    if (!r.errors.length) return true; if (!r.needs.length) return false; W.g('reset', '-q', '--soft', base); const c2 = W.commit(files, 'x\n\nData-check-allow: ' + r.needs[0]); try { return M.check({ root: W.dir, code: ROOT, base, head: c2, now: now === undefined ? NOW : now }).errors.length === 0; } catch (e) { return caught(e, false); } };
  const routine = (M, base, files, now) => { W.g('reset', '-q', '--hard', base); const c = W.commit(files, 'x'); try { const r = M.check({ root: W.dir, code: ROOT, base, head: c, now: now === undefined ? NOW : now }); return r.errors.length === 0 && r.tier === 'routine'; } catch (e) { return caught(e, false); } };
  const wRev = (() => { W.g('reset', '-q', '--hard', w0); const t = table(); t.keys['2099010101'].pubInfo[hx('e')].revokedAt = iso(NOW - DAY); return W.commit({ 'attest-keys.json': t }, 'revoked'); })();
  const wR2 = (() => { W.g('reset', '-q', '--hard', w0); const f = path.join(W.dir, 'rules-cfg.json'); let r = RC.read(f); let nx = RC.next(r.cfg, r.log, { [PP.CFG_KEYS[0]]: 0.5 }, iso(NOW - MIN)); fs.writeFileSync(f, RC.render(nx.cfg, nx.log)); W.commit({}, 'r1'); r = RC.read(f); nx = RC.next(r.cfg, r.log, { [PP.CFG_KEYS[0]]: 0.4 }, iso(NOW - MIN)); fs.writeFileSync(f, RC.render(nx.cfg, nx.log)); return W.commit({}, 'r2'); })();
  const r2 = JSON.parse(W.g('show', wR2 + ':rules-cfg.json'));
  const LOCK = "const lock = effectLock(A, cells, shapes.of, KA, KB, now, rowHomes);";
  const wDrop = () => { W.g('reset', '-q', '--hard', w0); const t = table(); delete t.keys['2099010101']; return W.commit({ 'attest-keys.json': t }, 'came in past the check: a row dropped'); };
  const wKeep = () => { W.g('reset', '-q', '--hard', w0); const t = table(); t.keys['2099010201'] = { pubs: [hx('4')], sealed: true, pubInfo: { [hx('4')]: { ch: 'ea', elp: PP.ELP.VER } } }; for (const k of ['d', 'e']) t.keys['2099010101'].pubInfo[hx(k)].keepUntil = '2999-01-01T00:00:00Z'; return W.commit({ 'attest-keys.json': t }, 'came in past the check: keepUntil 2999'); };
  const wDup = () => { W.g('reset', '-q', '--hard', w0); const t = table(); t.keys['2099010101'].pubs.push(hx('c')); t.keys['2099010101'].pubInfo[hx('c')] = { ch: 'ea', elp: PP.ELP.VER }; return W.commit({ 'attest-keys.json': t }, 'came in past the check: c copied'); };
  const wDevCopy = () => { W.g('reset', '-q', '--hard', w0); const t = table(); t.keys.dev.pubs.push(hx('c')); return W.commit({ 'attest-keys.json': t }, 'came in past the check: c into the dev row'); };
  // [name, [[from, to], ...], probe]: the probe is true when the bad case slips through (lands, no finding, no mark)
  const mutants = [
    ['a row may be removed (rows only come in)', [["if (!mayGo(R) && !copies) never(", "if (false) never("]],
      (M) => lands(M, w0, { 'attest-keys.json': wt((t) => delete t.keys['2026111801']) })],
    ['a version between base and head left unchecked (a push of net nothing leaves a key under a later row name)', [["base + '..' + opts.head", "opts.head + '..' + opts.head"]],
      (M) => { W.g('reset', '-q', '--hard', w0); const t = table(); t.keys['2099121501'] = { pubs: [hx('7')], sealed: true, pubInfo: { [hx('7')]: { ch: 'ea', elp: PP.ELP.VER } } }; W.commit({ 'attest-keys.json': t }, 'a row'); const c = W.commit({ 'attest-keys.json': table() }, 'back');
        try { return M.check({ root: W.dir, code: ROOT, base: w0, head: c, now: NOW }).errors.length === 0; } catch (e) { return caught(e, false); } }],
    ['a key\'s home never shrinks (a row that gave up its copy stays a home: the key moved there past the check cannot go back)', [["if ([...hs].some((r) => rs.has(r))) for (const r of [...hs]) if (!rs.has(r)) hs.delete(r);", ""]],
      (M) => { const K = crypto.createPublicKey(crypto.createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), crypto.createHash('sha256').update('dc-test-home-shrinks').digest()]), format: 'der', type: 'pkcs8' })).export({ type: 'spki', format: 'der' }).slice(-32).toString('hex');
        const put = (rows) => { const t = table(); for (const R of rows) { t.keys[R].pubs.push(K); t.keys[R].pubInfo[K] = { ch: 'ea', elp: R === '2026112201' ? 7 : PP.ELP.VER }; } return t; };
        W.g('reset', '-q', '--hard', w0); W.commit({ 'attest-keys.json': put(['2099010101', '2026112201']) }, 'in two rows at once'); W.commit({ 'attest-keys.json': put(['2099010101']) }, 'one gave it up');
        const c = W.commit({ 'attest-keys.json': put(['2026112201']) }, 'moved past the check'); return !lands(M, c, { 'attest-keys.json': put(['2099010101']) }); }],
    ['a row of copies may not go (a row that came in with only a copy of a key: no way out)', [["copies = ids.length > 0 && ids.every((id) => mayLeave(R, id));", "copies = false;"]],
      (M) => { W.g('reset', '-q', '--hard', w0); const t = table(); t.keys['2099040101'] = { pubs: [hx('c')], sealed: true, pubInfo: { [hx('c')]: { ch: 'ea', elp: 7 } } }; const c = W.commit({ 'attest-keys.json': t }, 'a row of a copy'); return !lands(M, c, { 'attest-keys.json': table() }); }],
    ['the history keys of a row left out of its cells (a row registered again)', [["cells.push(...rowCells(A, R, KA[R], KB[R], rowHomes.get(R)))", "cells.push(...rowCells(A, R, KA[R], KB[R]))"]],
      (M) => { const c = wDrop(); return lands(M, c, { 'attest-keys.json': (() => { const t = table(); t.keys['2099010101'] = { pubs: [hx('5')], sealed: true, pubInfo: { [hx('5')]: { ch: 'ea', elp: PP.ELP.VER } } }; return t; })() }); }],
    ['a revoke in force may move later', [["if (!ok) never('attest-keys.json ' + R + ' key ' + short(id) + ': its revoke in force", "if (false) never('attest-keys.json ' + R + ' key ' + short(id) + ': its revoke in force"]],
      (M) => lands(M, wRev, { 'attest-keys.json': wt((t) => { t.keys['2099010101'].pubInfo[hx('e')].revokedAt = '2999-01-01T00:00:00Z'; }) })],
    ['a field on a row that is not sealed passes the self-check (a revoke on the dev row that revokes nothing)', [["if (i && e.sealed === false && INFO_FIELDS.some((f) => i[f] !== undefined)) at(", "if (false) at("]],
      (M) => lands(M, w0, { 'attest-keys.json': wt((t) => { t.keys.dev.pubInfo = { [hx('9')]: { revokedAt: iso(NOW - HOUR) } }; }) })],
    ['a new rejection may happen (pending -> rejected: the dropped row\'s name again, other keys)', [["if (f(o2) === 'reject' && f(o1) !== 'reject') { never(", "if (false) { never("]],
      (M) => { const c = wDrop(); return lands(M, c, { 'attest-keys.json': (() => { const t = table(); t.keys['2099010101'] = { pubs: [hx('5')], sealed: true, pubInfo: { [hx('5')]: { ch: 'ea', elp: PP.ELP.VER } } }; return t; })() }); }],
    ['keepUntil without retiredAt passes the self-check (keepUntil, then the stamp)', [["if (i && i.keepUntil !== undefined && i.retiredAt === undefined) at(", "if (false) at("]],
      (M) => lands(M, w0, { 'attest-keys.json': wt((t) => { for (const k of ['d', 'e']) t.keys['2099010101'].pubInfo[hx(k)].keepUntil = '2999-01-01T00:00:00Z'; }) })],
    ['the second lock a lower bound, not equality, and a stamped key may carry more than ch / elp (keepUntil past the check)',
      [["if (i && i.keepUntil !== undefined && i.retiredAt === undefined) at(", "if (false) at("], ["if (!passive(x)) return fail(", "if (false) return fail("], ["hs = segsOf(A, R, b, id, lane, cands), rs = segsOf(A, R, s.ref, id, lane, cands);", "hs = segsOf(A, R, b, id, lane, cands), rs = hs;"], ["&& rs[1][0] === st.rt + A.KEY_RETIRE_GRACE_MS + 1 && rs[1][0] >= now + 6 * DAY)", "&& rs[1][0] >= now + 6 * DAY)"]],
      (M) => { const c = wKeep(); return routine(M, c, { 'attest-keys.json': (() => { const t = JSON.parse(W.g('show', c + ':attest-keys.json')); for (const k of ['d', 'e']) t.keys['2099010101'].pubInfo[hx(k)].retiredAt = iso(NOW - HOUR); return t; })() }); }],
    ['one key in two rows: the later copy may not go (one key in two rows: no way out)', [["const why = mayLeave(R, id);", "const why = null;"]],
      (M) => { const c = wDup(); return !lands(M, c, { 'attest-keys.json': table() }); }],
    ['the dev key by row, not by home (a package key copied into the dev row may leave its own row)', [["const devA = new Set(identsOf(KX.dev).filter((id) => (mem.homes.get(id) || new Set()).has('dev')));", "const devA = new Set(identsOf(KX.dev));"]],
      (M) => { const c = wDevCopy(); return lands(M, c, { 'attest-keys.json': (() => { const t = JSON.parse(W.g('show', c + ':attest-keys.json')); t.keys['2026112201'].pubs = [hx('4')]; t.keys['2026112201'].pubInfo = { [hx('4')]: { ch: 'ea', elp: 7 } }; return t; })() }); }],
    ['no !! for a cell worse right now', [["if (!worseNow(o1, o2)) continue;", "continue;"]],
      (M) => { W.g('reset', '-q', '--hard', w0); const c = W.commit({ 'attest-keys.json': wt((t) => { t.keys['2026112201'].pubInfo[hx('c')] = { ch: 'demo' }; }) }, 'x'); const r = M.check({ root: W.dir, code: ROOT, base: w0, head: c, now: NOW }); return !r.relative.some((l) => /^!! key 2026112201 c{8} ea: .* right now$/.test(l)); }],
    ['the raw changes without their values (the screen)', [["rawPaths.push(...rawLines(KEYS_FILE, kbText, kh), ...rawLines(RULES_FILE, rbText, rh));", "if (kh !== kbText) rawPaths.push(KEYS_FILE); if (rh !== rbText) rawPaths.push(RULES_FILE);"]],
      (M) => { W.g('reset', '-q', '--hard', w0); const c = W.commit({ 'attest-keys.json': wt((t) => { t.keys['2026100101'].pubInfo[hx('a')].keepUntil = '2026-10-03T00:00:00.000Z'; }) }, 'x'); const r = M.check({ root: W.dir, code: ROOT, base: w0, head: c, now: NOW }); return !r.rawPaths.some((l) => /keepUntil: \(none\) -> "2026-10-03/.test(l)); }],
    ['the digest follows the shell\'s ELP_DEV_VER', [["if (ctx.elpDev === null) delete process.env.ELP_DEV_VER; else process.env.ELP_DEV_VER = ctx.elpDev;", ""]],
      (M) => { W.g('reset', '-q', '--hard', w0); const c = W.commit({ 'attest-keys.json': wt((t) => { t.keys.dev.pubs.push(hx('8')); }) }, 'x'); const was = process.env.ELP_DEV_VER;
        const d = (v) => { process.env.ELP_DEV_VER = v; try { return M.check({ root: W.dir, code: ROOT, base: w0, head: c, now: NOW }).digest; } finally { if (was === undefined) delete process.env.ELP_DEV_VER; else process.env.ELP_DEV_VER = was; } };
        return d('5') !== d('9'); }],
    ['the log judged as read(), not as written', [["const written = rawLog(r).map((x) => (isObj(x) ? x.rev : x));", "const written = r.log.map((x) => x.rev);"], ["if (rawLog(r).length !== r.log.length) out.push(", "if (false) out.push("], ["if (rb.rev === ra.rev && !logOk(rawLog(rb), forms)) red(", "if (rb.rev === ra.rev && J(rb.log) !== J(ra.log)) red("]],
      (M) => lands(M, wR2, { 'rules-cfg.json': J(Object.assign(clone(r2), { log: r2.log.concat([{ rev: 0, vals: { [PP.CFG_KEYS[0]]: 7 } }]) })) })],
    ['a stamp needs no successor', [["if (!succ) return fail(", "if (false) return fail("]],
      (M) => routine(M, w0, { 'attest-keys.json': wt((t) => { for (const k of ['d', 'e']) t.keys['2099010101'].pubInfo[hx(k)].retiredAt = iso(NOW - HOUR); }) })],
    ['a stamp\'s successor of any channel', [["KB[S].pubs.some((q) => inf(KB[S], q).ch === y.ch)", "KB[S].pubs.some((q) => true)"]],
      (M) => routine(M, w0, { 'attest-keys.json': wt((t) => { t.keys['2099020101'] = { pubs: [hx('4')], sealed: true, pubInfo: { [hx('4')]: { ch: 'demo' } } }; for (const k of ['d', 'e']) t.keys['2099010101'].pubInfo[hx(k)].retiredAt = iso(NOW - HOUR); }) })],
    ['any shape may take the at along (a retire stamp with its row\'s at)', [["if (diff.size === 1 && diff.has('pubInfo') && isObj(a.pubInfo)", "if ([...diff].every((f) => f === 'pubInfo' || f === 'at') && diff.has('pubInfo') && isObj(a.pubInfo)"]],
      (M) => routine(M, w0, { 'attest-keys.json': wt((t) => { t.keys['2099020101'] = { pubs: [hx('4')], sealed: true, pubInfo: { [hx('4')]: { ch: 'ea', elp: PP.ELP.VER } } }; t.keys['2099010101'].at = iso(NOW - HOUR); for (const k of ['d', 'e']) t.keys['2099010101'].pubInfo[hx(k)].retiredAt = iso(NOW - HOUR); }) })],
    // (a shape mutant alone is caught by the second lock -- the outcome is not the shape's -- so these two also take the lock off)
    ['an at with another change in one row is "at" (and the second lock off)', [["if (diff.size === 1 && diff.has('at')) {", "if (diff.has('at')) {"], [LOCK, "const lock = [];"]],
      (M) => routine(M, w0, { 'attest-keys.json': wt((t) => { t.keys['2099020101'] = { pubs: [hx('4')], sealed: true, pubInfo: { [hx('4')]: { ch: 'ea', elp: PP.ELP.VER } } }; t.keys['2099010101'].at = iso(NOW - 7 * DAY); for (const k of ['d', 'e']) t.keys['2099010101'].pubInfo[hx(k)].retiredAt = iso(NOW - 7 * DAY + MIN); }) })],
    ['the stamp window off (and the second lock off)', [["if (rt === null || rt < now - DAY || rt > now + HOUR) return fail(", "if (rt === null) return fail("], [LOCK, "const lock = [];"]],
      (M) => routine(M, w0, { 'attest-keys.json': wt((t) => { t.keys['2099020101'] = { pubs: [hx('4')], sealed: true, pubInfo: { [hx('4')]: { ch: 'ea', elp: PP.ELP.VER } } }; for (const k of ['d', 'e']) t.keys['2099010101'].pubInfo[hx(k)].retiredAt = iso(NOW - 7 * DAY + MIN); }) })],
    ['a row name seen before is new (a row that had no key, taken out, its name again)', [["if (mem.rows.has(R)) return fail(", "if (false) return fail("]],
      (M) => { W.g('reset', '-q', '--hard', w0); const t = table(); t.keys['2099030101'] = { sealed: true }; W.commit({ 'attest-keys.json': t }, 'no pubs'); const c = W.commit({ 'attest-keys.json': table() }, 'taken out');
        return routine(M, c, { 'attest-keys.json': wt((x) => { x.keys['2099030101'] = { pubs: [hx('5')], sealed: true, pubInfo: { [hx('5')]: { ch: 'ea', elp: PP.ELP.VER } } }; }) }); }],
    ['any dc5 approves', [["if (digest && t.value === digest) { found = true; continue; }", "if (digest) { found = true; continue; }"]],
      (M) => { W.g('reset', '-q', '--hard', w0); const c = W.commit({ 'attest-keys.json': wt((t) => { t.keys['2026111801'].pubInfo[hx('b')].keepUntil = iso(NOW + 9 * DAY); }) }, 'x\n\nData-check-allow: dc5-0123456789abcdef'); try { return M.check({ root: W.dir, code: ROOT, base: w0, head: c, now: NOW }).errors.length === 0; } catch (e) { return caught(e, false); } }],
    ['a trailer anywhere in the body (the body grepped, not git\'s trailer block)', [["'--format=%H%x00%(trailers:key=Data-check-allow,valueonly)%x1e'", "'--format=%H%x00%B%x1e'"], ["for (const v of t.split('\\n').map((x) => x.trim()).filter(Boolean))", "for (const v of t.split('\\n').map((x) => (/^Data-check-allow:\\s*(.*)$/i.exec(x.trim()) || [])[1]).filter(Boolean))"]],
      (M) => { W.g('reset', '-q', '--hard', w0); const files = { 'attest-keys.json': wt((t) => { t.keys['2026111801'].pubInfo[hx('b')].keepUntil = iso(NOW + 9 * DAY); }) }; const c = W.commit(files, 'x'); const d = M.check({ root: W.dir, code: ROOT, base: w0, head: c, now: NOW }).digest; W.g('reset', '-q', '--soft', w0); const c2 = W.commit(files, 'x\n\nData-check-allow: ' + d + '\nmore\n\nlast'); try { return M.check({ root: W.dir, code: ROOT, base: w0, head: c2, now: NOW }).errors.length === 0; } catch (e) { return caught(e, false); } }],
    ['the log need not be the base\'s (a logged revision\'s numbers changed)', [["if (rb.rev === ra.rev && !logOk(rawLog(rb), forms)) red(", "if (false) red("]],
      (M) => lands(M, wR2, { 'rules-cfg.json': J(Object.assign(clone(r2), { log: [Object.assign({}, r2.log[0], { vals: Object.assign({}, r2.log[0].vals, { [PP.CFG_KEYS[1]]: 0.2 }) })].concat(r2.log.slice(1)) })) })],
    ['a revision may skip', [["else if (rb.rev > ra.rev + 1) red(", "else if (false) red("]],
      (M) => lands(M, wR2, { 'rules-cfg.json': RC.render({ rev: 4, vals: Object.assign({}, r2.vals, { [PP.CFG_KEYS[1]]: 0.3 }) }, [{ rev: 2, vals: r2.vals, until: iso(NOW) }].concat(r2.log)) })],
    ['a revision may come back with other numbers', [["else if (rb.rev === ra.rev + 1 && mem.revLast.has(rb.rev) && mem.revLast.get(rb.rev) !== J(rb.vals)) red(", "else if (false) red("]],
      (M) => { W.g('reset', '-q', '--hard', wR2); const f = path.join(W.dir, 'rules-cfg.json'); const r1 = W.g('show', wR2 + '~1:rules-cfg.json'); const cd = W.commit({ 'rules-cfg.json': r1 }, 'down'); const r = RC.read(f); const nx = RC.next(r.cfg, r.log, { [PP.CFG_KEYS[1]]: 0.25 }, iso(NOW - MIN)); return lands(M, cd, { 'rules-cfg.json': RC.render(nx.cfg, nx.log) }); }],
    ['a revision means the numbers it first had, not the newest', [["if (!mem.revLast.has(r.rev)) mem.revLast.set(r.rev, J(r.vals));", "mem.revLast.set(r.rev, J(r.vals));"]],
      (M) => { W.g('reset', '-q', '--hard', wR2); const r1 = W.g('show', wR2 + '~1:rules-cfg.json'); W.commit({ 'rules-cfg.json': RC.render({ rev: 2, vals: Object.assign({}, r2.vals, { [PP.CFG_KEYS[1]]: 0.33 }) }, r2.log) }, 'rev 2 other numbers'); const cd = W.commit({ 'rules-cfg.json': r1 }, 'down');
        return lands(M, cd, { 'rules-cfg.json': RC.render({ rev: 2, vals: r2.vals }, [{ rev: 1, vals: JSON.parse(r1).vals, until: iso(NOW - MIN) }].concat(JSON.parse(r1).log)) }); }],
    ['a changed remote numbers file keeps its finding as preexisting', [["if (rh === rbText && rulesBaseFind.indexOf(m) >= 0) pre.push(", "if (rulesBaseFind.indexOf(m) >= 0) pre.push("]],
      (M) => { W.g('reset', '-q', '--hard', wR2); const st = J(Object.assign(clone(r2), { log: r2.log.concat([{ rev: 3, vals: Object.assign({}, r2.vals, { COUCH_LP_MULT: 0.1 }) }]) })); const c = W.commit({ 'rules-cfg.json': st }, 'stuffed'); return lands(M, c, { 'rules-cfg.json': J(JSON.parse(st), null, 4) }); }],
    ['a name the reader does not know may come in', [["if (newNames.length) red(", "if (false) red("]],
      (M) => lands(M, wR2, { 'rules-cfg.json': J(Object.assign(clone(r2), { vals: Object.assign({}, r2.vals, { COUCH_NEW_KNOB: 0.5 }) })) })],
    ['preexisting for a row the push touches', [["if (f.units.every(unitSame) && baseMsgs.has(f.msg)) pre.push(", "if (baseMsgs.has(f.msg)) pre.push("]],
      (M) => { W.g('reset', '-q', '--hard', w0); const t = table(); t.keys['2026112201'].sealed = 'true'; const c = W.commit({ 'attest-keys.json': t }, 'past the check'); const t2 = clone(t); t2.keys['2026112201'].at = iso(NOW); return lands(M, c, { 'attest-keys.json': t2 }); }],
    ['the base read with the head\'s readers', [["keysAbs(ja, ctx.base || ctx)", "keysAbs(ja, ctx)"]],
      (M) => { try { return M.check({ root: CODEREPO.Rc.dir, base: CODEREPO.k0, head: CODEREPO.k1, now: NOW }).errors.length === 0; } catch (e) { return caught(e, false); } }],
    ['--base not required', [["if (!opts.selfOnly && (opts.base === undefined || opts.base === null)) throw new Error(", "if (false) throw new Error("]],
      (M) => { try { M.check({ root: W.dir, code: ROOT, head: w0, now: NOW }); return true; } catch (e) { return caught(e, false); } }],
    ['--base 0 means "no base" (the comparison skipped)', [["const ZERO = /^(0{40}|0{64})$/;", "const ZERO = /^0+$/;"]],
      (M) => { W.g('reset', '-q', '--hard', w0); const c = W.commit({ 'attest-keys.json': wt((t) => delete t.keys['2026111801']) }, 'x'); try { return M.check({ root: W.dir, code: ROOT, base: '0', head: c, now: NOW }).errors.length === 0; } catch (e) { return caught(e, false); } }],
    ['a shallow clone accepted', [["=== 'true') throw new Error('a shallow clone", "=== 'never') throw new Error('a shallow clone"]],
      (M) => { const sh = path.join(TMPROOT, 'mutsh'); if (!fs.existsSync(sh)) { W.g('reset', '-q', '--hard', w0); W.commit({ 'x.txt': '1' }, 'one more'); cp.execFileSync('git', ['clone', '-q', '--depth', '1', 'file://' + W.dir.replace(/\\/g, '/'), sh], { stdio: 'ignore' }); }
        try { M.check({ root: sh, code: ROOT, base: 'HEAD', head: 'HEAD', now: NOW }); return true; } catch (e) { return caught(e, false); } }],
  ];
  try {
    mutants.forEach(([name, pairs, slips], n) => {
      let ms = src;
      const missing = pairs.filter(([from]) => ms.indexOf(from) < 0).map(([from]) => from.slice(0, 60));
      for (const [from, to] of pairs) ms = ms.split(from).join(to);
      const f = path.join(mdir, 'tools', 'm' + n + '.js');
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, ms);
      const M = require(f);
      // (the mutant's side should come out true: false over an exception a probe caught is run once more, its text printed)
      const a = once('[10] "' + name + '", the mutant', () => trueOrThrow(() => slips(M) === true));
      // the same probe on the original must not slip (else the probe proves nothing); a throw there is the probe's answer
      //   (--base missing, a shallow clone ...: thrown -> it does not slip), its text kept for the detail
      const b = once('[10] "' + name + '", the tool', () => { taken(); const v = slips(DC) === true; return { v, sw: taken() }; });
      const ok = a.value === true, orig = !!b.value && b.value.v === true;
      T('[10] mutation "' + name + '" -> the case slips through the mutant, not through the tool', !missing.length && !a.threw && !b.threw && ok && !orig, 'not found ' + J(missing) + ', mutant ' + ok + ', original ' + orig + (b.value && b.value.sw.length ? ' -- the tool\'s side caught: ' + b.value.sw.join(' || ') : '') + (judged(a, b) ? ' -- ' + judged(a, b) : ''));
    });

  } finally { fs.rmSync(mdir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
  const fake = 'const keys = JSON.parse(fs.readFileSync(path.join(__dirname, ' + "'" + "..', 'attest-keys.json'), 'utf8'));";
  T('[10] mutation "a new test reads the live key table" -> the [8] scan names it', liveReads(fake).length === 1 && !LIVE_READS['test/new.js|' + liveReads(fake)[0]]);
}

const skippedParts = [process.env.DATA_CHECK_SKIP_SELFMUT ? 'the in-file mutations left out (DATA_CHECK_SKIP_SELFMUT)' : ''].filter(Boolean).join('; ');
console.log(failN ? '\n=== FAIL -- ' + failN + ' fail (data-check-mutants) ===' : '\n=== PASS -- 0 fail (data-check-mutants)' + (skippedParts ? ' -- ' + skippedParts : '') + ' ===');
process.exit(failN ? 1 : 0);
