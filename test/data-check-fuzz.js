'use strict';
// O1247 (2026-12-09, v7): moved out of test/data-check.js [4] as it was (coordinator 12-09 11:40: the file ran close to the
//   8-minute limit). After a change past the check: no base that parses makes the tool throw, each such base has a way out
//   that lands, each as a head is never -- 47 bases (a row, the dev row, the whole table, the remote numbers file).
//   The base table is the one test/data-check.js [4] makes with its first two pushes (t2).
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

// the table test/data-check.js [4] makes with its first two pushes (a new row 2099010201, then a key added to it)
const t2 = tbl((t) => { t.keys['2099010201'] = { pubs: [hx('1'), hx('2'), hx('3')], sealed: true, at: iso(NOW), pubInfo: { [hx('1')]: { ch: 'ea', elp: PP.ELP.VER }, [hx('2')]: { ch: 'ea', elp: PP.ELP.VER }, [hx('3')]: { ch: 'ea', elp: PP.ELP.VER } } }; });

console.log('-- [4] after a change past the check (the fuzz) --');
{
  // after a change past the check: no base that parses makes the tool throw (a throw is "could not check": the gate
  //   refuses the push), whatever the next push is; and each such base has a way out that lands (the row back as it was, or
  //   the row that is not a row taken out)
  { const shapes = [null, [], 'x', 7, true, {}, { pubs: null, sealed: true }, { pubs: 'x', sealed: true }, { pubs: [7], sealed: true }, { pubs: [null], sealed: true },
      { pubs: [hx('c')], sealed: true, pubInfo: 'x' }, { pubs: [hx('c')], sealed: true, pubInfo: { [hx('c')]: null } }, { pubs: [hx('c')], sealed: true, pubInfo: { [hx('c')]: 'x' } },
      { pubs: [hx('c')], sealed: 'x', at: 5, pubInfo: { [hx('c')]: { ch: ['ea'], elp: {}, retiredAt: 7, keepUntil: null, revokedAt: [] } } }];
    const thrown = [], stuck = [], tf = Date.now();
    let n = 0;
    // (a repo of its own: a check reads the whole history of the table, and [4]'s repo has grown long by now)
    const Rf = repo('fuzz'), f0 = Rf.commit({ 'attest-keys.json': t2 }, 'base');
    for (const R of ['2026112201', '2099040101']) for (const v of shapes) {
      Rf.g('reset', '-q', '--hard', f0);
      const bad = clone(t2); bad.keys[R] = clone(v);
      const cb = Rf.commit({ 'attest-keys.json': bad }, 'came in past the check');
      const heads = [
        ['the way out', R in t2.keys ? clone(t2) : (() => { const x = clone(bad); delete x.keys[R]; return x; })()],
        ['an unrelated new row', (() => { const x = clone(bad); x.keys['2099050101'] = { pubs: [hx('5')], sealed: true, pubInfo: { [hx('5')]: { ch: 'ea', elp: PP.ELP.VER } } }; return x; })()],
        ['the row taken out', (() => { const x = clone(bad); delete x.keys[R]; return x; })()],
        ['a stamp elsewhere', (() => { const x = clone(bad); for (const k of ['d', 'e']) x.keys['2099010101'].pubInfo[hx(k)].retiredAt = iso(NOW - HOUR); return x; })()]];
      let out = false;
      for (const [name, h] of heads) {
        n++;
        Rf.g('reset', '-q', '--hard', cb);
        try {
          if (name === 'the way out') { if (push(Rf, cb, { 'attest-keys.json': h }).tier !== 'never') out = true; }   // (the person nods: it lands)
          else Rf.chk(cb, Rf.commit({ 'attest-keys.json': h }, name));
        } catch (e) { thrown.push(R + ' ' + J(v) + ' / ' + name + ': ' + String(e.message).split('\n')[0]); }
      }
      // the same shape as a head (the base sound): checked, not thrown
      Rf.g('reset', '-q', '--hard', f0);
      n++;
      try { const r = Rf.chk(f0, Rf.commit({ 'attest-keys.json': bad }, 'a head with it')); if (r.tier !== 'never') stuck.push(R + ' ' + J(v) + ' as a head: ' + r.tier); } catch (e) { thrown.push(R + ' ' + J(v) + ' as a head: ' + String(e.message).split('\n')[0]); }
      if (!out) stuck.push(R + ' ' + J(v) + ': no way out landed');
    }
    // the dev row, the whole table, the remote numbers file (written as text: a table null is the text "null")
    const more = [
      ...[null, [], { sealed: false }, { pubs: 'x', sealed: false }, { pubs: [], sealed: false }, { pubs: [hx('9')], sealed: 'x' }].map((v) => ['the dev row ' + J(v), (t) => { t.keys.dev = clone(v); return { keys: J(t, null, 2) + '\n' }; }]),
      ...[null, [], 7, 'x', { v: 1 }, { v: 1, keys: 'x' }].map((v) => ['the table ' + J(v), () => ({ keys: J(v) })]),
      ...[null, [], 'x', 7, { log: 'x' }, { rev: 1, vals: {}, log: [null, 5, 'x', {}] }, { rev: 'x' }].map((v) => ['rules-cfg.json ' + J(v), (t) => ({ keys: J(t, null, 2) + '\n', rules: J(v) })]),
    ];
    for (const [name, f] of more) {
      Rf.g('reset', '-q', '--hard', f0);
      const m = f(clone(t2));
      const cb = Rf.commit(Object.assign({ 'attest-keys.json': m.keys }, m.rules === undefined ? {} : { 'rules-cfg.json': m.rules }), 'came in past the check: ' + name);
      let out = false;
      for (const [hn, files] of [['the way out', { 'attest-keys.json': t2, 'rules-cfg.json': null }], ['the rest as it was, a new row', { 'attest-keys.json': (() => { const x = clone(t2); x.keys['2099050101'] = { pubs: [hx('5')], sealed: true, pubInfo: { [hx('5')]: { ch: 'ea', elp: PP.ELP.VER } } }; return x; })() }]]) {
        n++;
        Rf.g('reset', '-q', '--hard', cb);
        try {
          if (hn === 'the way out') { if (push(Rf, cb, files).tier !== 'never') out = true; }
          else Rf.chk(cb, Rf.commit(files, hn));
        } catch (e) { thrown.push(name + ' / ' + hn + ': ' + String(e.message).split('\n')[0]); }
      }
      Rf.g('reset', '-q', '--hard', f0);
      n++;
      try { const r = Rf.chk(f0, Rf.commit(Object.assign({ 'attest-keys.json': m.keys }, m.rules === undefined ? {} : { 'rules-cfg.json': m.rules }), 'a head with it')); if (r.tier !== 'never') stuck.push(name + ' as a head: ' + r.tier); } catch (e) { thrown.push(name + ' as a head: ' + String(e.message).split('\n')[0]); }
      if (!out) stuck.push(name + ': no way out landed');
    }
    T('[4] after a change past the check: ' + n + ' checks (' + ((Date.now() - tf) / 1000).toFixed(0) + ' s) over ' + (2 * shapes.length + more.length) + ' bases that came in past the check (a row, the dev row, the whole table, the remote numbers file: null / a list / a string / a number / no pubs / pubs not a list / bad entries / pubInfo not an object / a log not a list ...): none throws; each has a way out that lands; each as a head is never',
      thrown.length === 0 && stuck.length === 0 && n > 150, J(thrown.slice(0, 4)) + J(stuck.slice(0, 4))); }
}

console.log(failN ? '\n=== FAIL -- ' + failN + ' fail (data-check-fuzz) ===' : '\n=== PASS -- 0 fail (data-check-fuzz) ===');
process.exit(failN ? 1 : 0);
