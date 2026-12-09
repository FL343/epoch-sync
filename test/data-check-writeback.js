'use strict';
// O1247 (2026-12-09, after review 7; coordinator 18:42 two): every log entry of the remote numbers file as
//   tools/rules-cfg.js writes it back. An entry it writes otherwise (an until of '' dropped, a number 1e-13 off the 0.001
//   grid rounded, a field or a name it does not know dropped) changes under its next set, which the log rule refuses -- every
//   later set stuck; and "1e-13 off" needs no bypass: a hand-written next revision brings it in with one nod.
//   [1] the head: such an entry is a self-check finding, never -- the hand-written revision with its first entry 1e-13 off;
//       the real tool's next set lands (a digest).
//   [2] two-way, on every way the reader writes an entry back (rules-cfg.js read() / points-plan.js rulesCfgOf): an entry
//       is named exactly when the real tool's read() then render() changes it.
//   [3] the real tool's own output is a fixed point: 127 sets in a row (past the log cap of 126), no finding.
//   [4] a base that came in past the check with such an entry (the repair, narrow): the real tool's next set and the good
//       file back are each a digest; fixing the entry and changing another is never; a code push is routine.
//   [5] the other findings keep the repair they had (an until that is not a string: wide, as before).
//   [6] mutations: the head rule out ([1] lands); the repair wide ([4] the other change lands); the good version's form not
//       allowed ([4] the good file back with an until of '' refused).
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const ROOT = path.join(__dirname, '..');
const TMPROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'data-check-writeback-'));
if (!process.env.RULES_CFG_FILE) process.env.RULES_CFG_FILE = path.join(TMPROOT, 'no-rules-cfg.json');   // never the live numbers (test/no-live-cfg.js)
const DC = require(path.join(ROOT, 'tools', 'data-check.js'));
const { once, judged } = require(path.join(__dirname, 'lib', 'once.js'));   // (a throw is run once more, never a verdict)
const PP = require(path.join(ROOT, 'points-plan.js')), RC = require(path.join(ROOT, 'tools', 'rules-cfg.js'));
const V = require(path.join(ROOT, 'validate.js')), A = require(path.join(ROOT, 'attest.js'));
const S = require(path.join(__dirname, 'lib', 'data-check-paths.js'));
process.on('exit', () => { try { fs.rmSync(TMPROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch (e) { /* */ } });
let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + String(detail).slice(0, 1500) : '')); } };
const J = JSON.stringify, clone = (o) => JSON.parse(J(o));
const K = S.kit(ROOT), NOW = S.NOW, HOUR = 3600000, iso = (ms) => new Date(ms).toISOString();
const ctx = { A, PP, V, RC, channels: A.KEY_CHANNELS, elpMax: PP.ELP.VER };
const KEYS = PP.CFG_KEYS, K0 = KEYS[0], K1 = KEYS[1];
const vals0 = () => { const o = {}; for (const x of KEYS) o[x] = PP.DEFAULTS[x]; return o; };
const GOOD = K.rules();   // { rev: 2, vals, log: [{ rev: 1, vals, until }] }, as tools/rules-cfg.js renders it
const goodText = J(GOOD, null, 2) + '\n';
const tierOf = (r) => (r.errors.length && !(r.tier === 'digest' && r.errors.length === 1 && r.needs.length) ? 'never' : r.tier);
const brief = (r) => J({ tier: tierOf(r), errors: r.errors.filter((e) => !/No trailer|approval/.test(e)).slice(0, 2), repairs: r.effects.filter((l) => /^repair/.test(l)) });
const WB = /tools\/rules-cfg\.js writes back otherwise/;
// the real tool: its read() of a text, then its render() / its next()
const rcRead = (text) => { const f = path.join(TMPROOT, 'rc.json'); fs.writeFileSync(f, text); return RC.read(f); };
const realNext = (text, v) => { const rd = rcRead(text); const nx = RC.next(rd.cfg, rd.log, { [K0]: v }, iso(NOW - HOUR)); return RC.render(nx.cfg, nx.log); };
const env0 = Object.assign({}, process.env, { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@x', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@x' });
function world(tool) {
  const d = fs.mkdtempSync(path.join(TMPROOT, 'w-'));
  const git = (a) => cp.execFileSync('git', ['-C', d].concat(a), { env: env0, encoding: 'utf8', maxBuffer: 1 << 26 });
  git(['init', '-q']); git(['config', 'core.autocrlf', 'false']);
  const put = (files, msg) => { for (const [n, v] of Object.entries(files)) fs.writeFileSync(path.join(d, n), v); git(['add', '-A']); git(['commit', '-q', '--allow-empty', '-m', msg]); return git(['rev-parse', 'HEAD']).trim(); };
  const c0 = put({ 'attest-keys.json': J(K.table(), null, 2) + '\n', 'rules-cfg.json': goodText }, 'good');
  const D = tool || DC;
  return { d, git, put, c0, chk: (b, h) => D.check({ root: d, code: ROOT, base: b, head: h, now: NOW }) };
}

// [1] the head, no bypass
function headCase(tool) {
  const W = world(tool);
  const near = Object.assign(vals0(), { [K1]: PP.DEFAULTS[K1] + 1e-13 });
  const hand = RC.render({ rev: 3, vals: Object.assign(vals0(), { [K0]: 0.6 }) }, [{ rev: 2, vals: near, until: iso(NOW - HOUR) }].concat(GOOD.log));
  const r = W.chk(W.c0, W.put({ 'rules-cfg.json': hand }, 'revision 3 by hand, its first entry 1e-13 off'));
  W.git(['reset', '-q', '--hard', W.c0]);
  const real = W.chk(W.c0, W.put({ 'rules-cfg.json': realNext(goodText, 0.6) }, 'the real tool\'s next set'));
  return { r, real };
}
console.log('-- [1] the head --');
{
  const o = headCase();
  T('[1] revision 3 written by hand, its first log entry 1e-13 off: never, named (the real tool would write it otherwise)', tierOf(o.r) === 'never' && o.r.errors.some((e) => WB.test(e)), brief(o.r));
  T('[1] control: the real tool\'s next set: a digest', tierOf(o.real) === 'digest', brief(o.real));
}

console.log('-- [2] named exactly when the real tool writes the entry back otherwise --');
{
  const SHAPES = [
    ['until ""', (e) => { e.until = ''; }], ['until 0', (e) => { e.until = 0; }], ['until false', (e) => { e.until = false; }], ['until null', (e) => { e.until = null; }],
    ['until 7', (e) => { e.until = 7; }], ['until a date alone', (e) => { e.until = '2098-12-01'; }], ['until any string', (e) => { e.until = 'x'; }], ['no until', (e) => { delete e.until; }],
    ['a number 1e-13 off', (e) => { e.vals[K1] += 1e-13; }], ['a number 1e-8 off (past the tolerance)', (e) => { e.vals[K1] += 1e-8; }], ['another number on the grid', (e) => { e.vals[K1] = 0.123; }],
    ['a name it does not know', (e) => { e.vals.FOO = 1; }], ['a name missing', (e) => { delete e.vals[K1]; }], ['a number out of range', (e) => { e.vals[K1] = 2; }],
    ['a number written as a string', (e) => { e.vals[K1] = String(e.vals[K1]); }], ['the names in another order', (e) => { const v = {}; for (const x of KEYS.slice().reverse()) v[x] = e.vals[x]; e.vals = v; }],
    ['a field it does not know', (e) => { e.note = 'x'; }], ['the fields in another order', (e) => { const o = { until: e.until, vals: e.vals, rev: e.rev }; for (const x of Object.keys(e)) delete e[x]; Object.assign(e, o); }],
    ['rev 1.5', (e) => { e.rev = 1.5; }], ['rev "1"', (e) => { e.rev = '1'; }], ['rev 200', (e) => { e.rev = 200; }], ['vals a list', (e) => { e.vals = [1]; }],
  ];
  const wrong = [], counts = { named: 0, changed: 0 };
  for (const [name, f] of SHAPES) {
    const o = clone(GOOD); f(o.log[0]);
    const text = J(o, null, 2) + '\n';
    const rd = rcRead(text);
    const back = JSON.parse(RC.render(rd.cfg, rd.log)).log;
    const changed = J(o.log.map(DC.canon)) !== J(back.map(DC.canon));
    const named = DC.rulesAbs(DC.rulesEff(text, ctx)).length > 0;
    if (changed) counts.changed++;
    if (named) counts.named++;
    if (changed !== named) wrong.push(name + ': written back otherwise ' + changed + ', named ' + named);
  }
  T('[2] ' + SHAPES.length + ' shapes of a log entry: named exactly when the real tool\'s read() then render() changes it (' + counts.changed + ' change, ' + counts.named + ' named)', wrong.length === 0, J(wrong));
  T('[2] ... the shapes reach both sides (some change, some do not)', counts.changed >= 10 && counts.changed < SHAPES.length, J(counts));
}

console.log('-- [3] the real tool\'s own output --');
{
  let cur = { rev: 0, vals: vals0() }, log = [], t = Date.parse('2098-01-01T00:00:00Z'), sets = 0;
  const found = [];
  for (let i = 0; sets < 127 && i < 400; i++) {
    const x = KEYS[i % KEYS.length], v = ((i * 37) % 1000) / 1000;
    let nx = null; try { nx = RC.next(cur, log, { [x]: v === cur.vals[x] ? (Math.round(v * 1000) + 1) % 1000 / 1000 : v }, iso(t += HOUR)); } catch (e) { nx = null; }
    if (!nx) continue;
    sets++;
    const text = RC.render(nx.cfg, nx.log);
    const f = DC.rulesAbs(DC.rulesEff(text, ctx));
    if (f.length) found.push('set ' + sets + ': ' + f[0]);
    const rd = rcRead(text); cur = rd.cfg; log = rd.log;
  }
  T('[3] ' + sets + ' real sets in a row (the log at ' + log.length + ', its cap ' + RC.LOG_CAP + '): no file of them has a finding', sets === 127 && log.length === RC.LOG_CAP && found.length === 0, J(found.slice(0, 3)));
}

console.log('-- [4] a base with such an entry, past the check --');
const REPAIR_SHAPES = [['until ""', (e) => { e.until = ''; }], ['a number 1e-13 off', (e) => { e.vals[K1] += 1e-13; }], ['a field it does not know', (e) => { e.note = 'x'; }], ['a name it does not know', (e) => { e.vals.FOO = 1; }], ['an until that is not a string (the old kind)', (e) => { e.until = 7; }]];
function repairCase(tool, name) {
  const f = REPAIR_SHAPES.find((x) => x[0] === name)[1];
  const W = world(tool);
  const o = clone(GOOD); f(o.log[0]);
  const bad = W.put({ 'rules-cfg.json': J(o, null, 2) + '\n' }, 'past the check');
  const out = {};
  out.set = W.chk(bad, W.put({ 'rules-cfg.json': realNext(J(o, null, 2) + '\n', 0.6) }, 'the real tool\'s next set'));
  W.git(['reset', '-q', '--hard', bad]);
  out.back = W.chk(bad, W.put({ 'rules-cfg.json': goodText }, 'the good file back'));
  W.git(['reset', '-q', '--hard', bad]);
  const more = clone(GOOD); more.log.push({ rev: 0, vals: vals0(), until: '2098-11-01T00:00:00.000Z' });
  out.more = W.chk(bad, W.put({ 'rules-cfg.json': J(more, null, 2) + '\n' }, 'the entry fixed, and another entry added'));
  W.git(['reset', '-q', '--hard', bad]);
  out.code = W.chk(bad, W.put({ 'x.txt': 'x' }, 'a code push'));
  return out;
}
for (const [name] of REPAIR_SHAPES.slice(0, 4)) {
  const o = repairCase(null, name);
  T('[4] ' + name + ': the real tool\'s next set lands (a digest, the repair named)', tierOf(o.set) === 'digest' && o.set.effects.some((l) => /^repair: base rules-cfg\.json/.test(l) && WB.test(l)), brief(o.set));
  T('[4] ' + name + ': the good file back lands (a digest)', tierOf(o.back) === 'digest', brief(o.back));
  T('[4] ' + name + ': the entry fixed and another entry added: never (the repair changes those entries and nothing else)', tierOf(o.more) === 'never' && o.more.errors.some((e) => /the log changed at revision/.test(e)), brief(o.more));
  T('[4] ' + name + ': a code push: routine, the entry a preexisting note', tierOf(o.code) === 'routine' && o.code.preexisting.some((l) => WB.test(l)), J({ tier: tierOf(o.code), pre: o.code.preexisting }));
}

console.log('-- [5] the other findings keep their repair --');
{
  const o = repairCase(null, REPAIR_SHAPES[4][0]);
  T('[5] an until that is not a string: the real tool\'s next set, the good file back, and the fix with another entry each land (a digest: the wide repair, as before)', [o.set, o.back, o.more].every((r) => tierOf(r) === 'digest'), J([o.set, o.back, o.more].map(brief)));
}

console.log('-- [6] mutations --');
{
  const src = fs.readFileSync(path.join(ROOT, 'tools', 'data-check.js'), 'utf8');
  const mdir = fs.mkdtempSync(path.join(TMPROOT, 'mut-'));
  const mutants = [
    ['the head rule out', [["    if (odd.length) out.push('rules-cfg.json: the log has ' + odd.length", "    if (false) out.push('rules-cfg.json: the log has ' + odd.length"]], (D) => tierOf(headCase(D).r) !== 'never'],
    ['the repair wide', [['  if (rbText != null && rbText !== rh && rulesAbs(ra0).length && !ra0.bad && Array.isArray(ra0.back) && rulesAbs(ra0).every((m) => WRITES_BACK.test(m))) {', '  if (false) {']], (D) => tierOf(repairCase(D, 'a number 1e-13 off').more) !== 'never'],
    ['the good version\'s form not allowed', [['.concat(lgLog.filter((y) => isObj(y) && isObj(x) && y.rev === x.rev).map(canon))', '']], (D) => tierOf(repairCase(D, 'until ""').back) !== 'digest'],
  ];
  mutants.forEach(([name, pairs, red], i) => {
    const missing = pairs.filter(([from]) => src.split(from).length !== 2).map(([from]) => from.slice(0, 70));
    let ms = src; for (const [from, to] of pairs) ms = ms.split(from).join(to);
    const f = path.join(mdir, 'tools', 'm' + i + '.js'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, ms);
    const a = once('mutation "' + name + '"', () => red(require(f)));
    const r = !missing.length && a.value === true;
    T('mutation "' + name + '" -> its case goes red', !missing.length && !a.threw && r, 'not found ' + J(missing) + ', red ' + r + (judged(a) ? ' -- ' + judged(a) : ''));
  });
  fs.rmSync(mdir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
console.log(failN ? '\n=== FAIL -- ' + failN + ' fail (data-check-writeback) ===' : '\n=== PASS -- 0 fail (data-check-writeback) ===');
process.exit(failN ? 1 : 0);
