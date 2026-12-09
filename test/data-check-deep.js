'use strict';
// O1247 (2026-12-09, v7): tools/data-check.js and a data file nested deep. The job reads its files with JSON.parse, which takes
//   any depth; the tool scans the raw text (keys written twice), compares values (canonical JSON) and shows them -- each of
//   those once recursed, and a table nested a few hundred deep made every later push "could not check" (exit 2), the push
//   that repairs it too (review r6, the one must-fix). A base the job reads is the table live settles by: the tool compares
//   with it as it is (never with an older version: a real change the same bypass carried would then be off the screen), the
//   depth a finding of the place it is in, the head nested deep is refused (exit 1).
//   [1] the scan: a value nested past its depth is stepped over without recursion, the scan goes on after it, the place is
//       named (its row, or the top)
//   [2] canonical JSON / JSON text with no recursion limit: the same text as JSON.stringify where that works
//   [3] a base nested deep (250 and 100000 levels; a row's unknown field, the top, a keepUntil the job never reads, the
//       remote numbers file): code only, a new row elsewhere, a stamp elsewhere -- checked, routine, the depth a preexisting
//       note; the way back -- a digest with its repair line; the head nested so -- never (a finding, no throw)
//   [4] the bypass carried a real change: back to the last good table is never (the new row leaves, on the screen); only the
//       deep value off is the repair; a revoke nested in lists whose time inside moves to the past is never
//   [5] mutations of tools/data-check.js turn the matching case red
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const ROOT = path.join(__dirname, '..');
const TMPROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'data-check-deep-'));
if (!process.env.RULES_CFG_FILE) process.env.RULES_CFG_FILE = path.join(TMPROOT, 'no-rules-cfg.json');   // never the live numbers (test/no-live-cfg.js)
const DC = require(path.join(ROOT, 'tools', 'data-check.js'));
const PP = require(path.join(ROOT, 'points-plan.js'));
const RC = require(path.join(ROOT, 'tools', 'rules-cfg.js'));
process.on('exit', () => { try { fs.rmSync(TMPROOT, { recursive: true, force: true }); } catch (e) { /* */ } });

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + String(detail).slice(0, 600) : '')); } };
const J = JSON.stringify;
const clone = (o) => JSON.parse(J(o));
const NOW = Date.parse('2099-01-03T00:00:00Z');
const DAY = 86400000, HOUR = 3600000;
const iso = (ms) => new Date(ms).toISOString();
const hx = (c) => c.repeat(64);
const has = (list, re) => (list || []).some((m) => re.test(m));
const LIVE = '2099010101';
function table() {
  return { v: 1, keys: {
    '2026111801': { pubs: [hx('b')], sealed: true, at: '2026-11-18T00:00:00.000Z', pubInfo: { [hx('b')]: { ch: 'ea', retiredAt: '2026-11-21T00:00:00.000Z', keepUntil: '2026-12-01T00:00:00.000Z' } } },
    '2026112201': { pubs: [hx('c'), hx('a')], sealed: true, at: '2026-11-22T00:00:00.000Z', pubInfo: { [hx('c')]: { ch: 'ea', elp: 7 }, [hx('a')]: { ch: 'ea', elp: 7 } } },
    [LIVE]: { pubs: [hx('d'), hx('e')], sealed: true, at: '2099-01-01T00:00:00.000Z', pubInfo: { [hx('d')]: { ch: 'ea', elp: PP.ELP.VER }, [hx('e')]: { ch: 'ea', elp: PP.ELP.VER } } },
    dev: { pubs: [hx('9')], sealed: false },
  } };
}
// n lists around inner (none: the innermost list is empty), as text -- never built as an object here (JSON.stringify of one
//   100000 deep would throw in this test itself)
const nestText = (n, inner) => '['.repeat(n) + (inner === undefined ? '' : J(inner)) + ']'.repeat(n);
const MARK = '"__DEEP__"';
// the text of a table with the value at a place nested n deep
const deepTable = (f, n, inner) => { const t = table(); f(t, MARK.slice(1, -1)); const s = J(t, null, 2) + '\n'; if (s.indexOf(MARK) < 0) throw new Error('no mark'); return s.replace(MARK, nestText(n, inner)); };
const AT = {
  row: (t, m) => { t.keys[LIVE].junk = m; },
  top: (t, m) => { t.junk = m; },
  keepUntil: (t, m) => { t.keys['2026112201'].pubInfo[hx('c')].keepUntil = m; },   // (no retiredAt: the job never reads it)
};
// a new row, two fresh keys (a valid one: any 32 bytes import as an ed25519 key)
let nk = 0;
const freshKey = () => { nk++; return (nk.toString(16).padStart(4, '0')).repeat(16); };
const mkRow = () => { const k = [freshKey(), freshKey()]; const r = { pubs: k, sealed: true, at: iso(NOW - HOUR), pubInfo: {} }; for (const p of k) r.pubInfo[p] = { ch: 'ea', elp: PP.ELP.VER }; return r; };
const stamped = (r, at) => { const x = clone(r); for (const p of x.pubs) x.pubInfo[p].retiredAt = at; return x; };
// (spliced into the text: the table around it may be too deep to write again with JSON.stringify)
const withRowText = (text, R, r) => { const KK = '"keys": {'; const i = text.indexOf(KK); if (i < 0) throw new Error('no keys'); const j = i + KK.length; return text.slice(0, j) + '\n    "' + R + '": ' + J(r || mkRow()) + ',' + text.slice(j); };

function repo(name) {
  const dir = fs.mkdtempSync(path.join(TMPROOT, name + '-'));
  const g = (...args) => cp.execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@localhost', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false'].concat(args), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28 });
  g('init', '-q');
  const commit = (files, msg) => { for (const k of Object.keys(files)) { const p = path.join(dir, k); if (files[k] === null) fs.rmSync(p, { force: true }); else fs.writeFileSync(p, typeof files[k] === 'string' ? files[k] : J(files[k], null, 2) + '\n'); } g('add', '-A'); g('commit', '-q', '--allow-empty', '-m', msg || 'x'); return g('rev-parse', 'HEAD').trim(); };
  const chk = (base, head, M) => (M || DC).check({ root: dir, code: ROOT, base, head, now: NOW });
  const run = (base, head, M) => { try { return chk(base, head, M); } catch (e) { return { threw: String(e && e.message).split('\n')[0], tier: 'threw', errors: ['threw'], notes: [], preexisting: [], effects: [], needs: [] }; } };
  return { dir, g, commit, chk, run };
}
const tierOf = (r) => (r.threw ? 'threw: ' + r.threw : r.errors.length && !(r.tier === 'digest' && r.errors.length === 1 && r.needs.length) ? 'never' : r.tier);

console.log('-- [1] the scan --');
{
  let e = null, d = null;
  try { d = DC.dupKeys(nestText(300)); } catch (x) { e = x.message; }
  T('[1] a list 300 deep: no throw, the place named once', e === null && d.length === 0 && Array.isArray(d.deep) && d.deep.length === 1, e || J(d && d.deep && d.deep.map((x) => x.path.slice(0, 40))));
  const s = '{"keys":{"' + LIVE + '":{"junk":' + nestText(250) + ',"pubs":[1],"pubs":[2]}},"a":1,"a":2}';
  d = DC.dupKeys(s);
  T('[1] the scan goes on after a value it steps over: the keys written twice after it are named', J(d) === J(['/keys/' + LIVE + '/pubs', '/a']), J(d));
  T('[1] the place it stepped over is the row\'s', d.deep.length === 1 && d.deep[0].unit === 'row:' + LIVE && d.deep[0].path.indexOf('/keys/' + LIVE + '/junk') === 0, J(d.deep.map((x) => [x.unit, x.path.slice(0, 40)])));
  const big = DC.dupKeys('{"v":1,"junk":' + nestText(100000) + ',"keys":{}}');
  T('[1] 100000 deep at the top: no throw, the place is the top', big.deep.length === 1 && big.deep[0].unit === 'top', J(big.deep.map((x) => x.unit)));
  const f = DC.dupFindings('{"v":1,"keys":{"' + LIVE + '":{"x":' + nestText(250) + ',"y":' + nestText(250) + '}},"z":' + nestText(250) + '}');
  T('[1] as findings: one per place (a row, the top), each with its unit', f.length === 2 && has(f.map((x) => x.msg), /nested deeper than 200 at \/keys\/2099010101\/x.*\(and 1 more\)/) && f.some((x) => x.units[0] === 'top') && f.some((x) => x.units[0] === 'row:' + LIVE), J(f));
  T('[1] strings with brackets and quotes inside a value it steps over do not end it early', J(DC.dupKeys('{"a":' + '['.repeat(250) + '"]]]\\"}}"' + ']'.repeat(250) + ',"a":1}')) === J(['/a']));
}

console.log('-- [2] JSON text with no recursion limit --');
{
  const sortRep = (k, x) => (!!x && typeof x === 'object' && !Array.isArray(x) ? Object.keys(x).sort().reduce((m, y) => (m[y] = x[y], m), {}) : x);
  const vals = [table(), null, 0, -0, 1.5e300, 'x"\\ y', [], {}, [1, [2, [3, {}]]], { b: 1, a: [null, true, 'z'], 10: 1, 9: 2, dev: 3, '2026120101': 4 },
    JSON.parse('{"__proto__":{"x":1},"a":1}'), { u: undefined, a: [undefined, () => 1], f: () => 1 }, [{ z: { y: { x: [{}] } } }]];
  let bad = [];
  for (const v of vals) {
    if (DC.jtext(v, false) !== JSON.stringify(v)) bad.push('plain ' + JSON.stringify(v));
    if (DC.jtext(v, true) !== JSON.stringify(v, sortRep)) bad.push('sorted ' + JSON.stringify(v, sortRep));
  }
  T('[2] the text equals JSON.stringify (plain and sorted) on ' + vals.length + ' values', bad.length === 0, J(bad));
  const deep = JSON.parse('{"a":' + nestText(100000, 'x') + '}');
  let e = null, t = null; try { t = DC.canon(deep); } catch (x) { e = x.message; }
  T('[2] canonical JSON of a value 100000 deep: no throw, the whole text', e === null && t === '{"a":' + nestText(100000, 'x') + '}', e || (t && t.length));
}

console.log('-- [3] a base nested deep --');
const rgood = RC.render({ rev: 1, vals: (() => { const o = {}; for (const k of PP.CFG_KEYS) o[k] = PP.DEFAULTS[k]; return o; })() }, []);
// the remote numbers nested deep: a name the reader does not know (no self-check finding: the base passes, its way back is a
//   digest), a log entry the reader drops (a finding: preexisting, its way back a repair)
const rulesDeep = (n, where) => { const o = JSON.parse(rgood); if (where === 'rules-name') o.junk = '__DEEP__'; else o.log.push('__DEEP__'); return (J(o, null, 2) + '\n').replace(MARK, nestText(n)); };
for (const n of [250, 100000]) {
  for (const where of ['row', 'top', 'keepUntil', 'rules-name', 'rules-log']) {
    const rules = /^rules/.test(where);
    const R = repo('deep-' + where + '-' + n);
    const good = J(table(), null, 2) + '\n';
    const c0 = R.commit({ 'attest-keys.json': good, 'rules-cfg.json': rgood }, 'good');
    const bad = rules ? null : deepTable(AT[where], n);
    const c1 = R.commit(rules ? { 'rules-cfg.json': rulesDeep(n, where) } : { 'attest-keys.json': bad }, 'came in past the check');
    const name = '[3] ' + n + ' deep, ' + where + ': ';
    const code = R.commit({ 'x.txt': 'x' }, 'code only');
    let r = R.run(c1, code);
    const preRe = where === 'rules-name' ? null : where === 'rules-log' ? /the reader cannot read/ : /nested deeper than 200/;
    T(name + 'code only -> routine' + (preRe ? ', a preexisting note' : ''), tierOf(r) === 'routine' && (!preRe || has(r.preexisting, preRe)), tierOf(r) + ' ' + J(r.errors).slice(0, 300) + J(r.preexisting).slice(0, 300));
    if (!rules) {
      const r1 = mkRow(), r2 = mkRow();
      R.g('reset', '-q', '--hard', c1);
      const nr = R.commit({ 'attest-keys.json': withRowText(bad, '2099020101', r1) }, 'a new row');
      r = R.run(c1, nr);
      T(name + 'a new row elsewhere -> routine', tierOf(r) === 'routine', tierOf(r) + ' ' + J(r.errors).slice(0, 300) + J(r.notes).slice(0, 200));
      const nr2 = R.commit({ 'attest-keys.json': withRowText(withRowText(bad, '2099020101', r1), '2099020201', r2) }, 'a successor of it');
      const st = R.commit({ 'attest-keys.json': withRowText(withRowText(bad, '2099020101', stamped(r1, iso(NOW - HOUR))), '2099020201', r2) }, 'stamp another row');
      r = R.run(nr2, st);
      T(name + 'a stamp of another row -> routine', tierOf(r) === 'routine', tierOf(r) + ' ' + J(r.errors).slice(0, 300) + J(r.notes).slice(0, 300));
    }
    R.g('reset', '-q', '--hard', c1);
    const back = R.commit(rules ? { 'rules-cfg.json': rgood } : { 'attest-keys.json': good }, 'back to the good one');
    r = R.run(c1, back);
    const re = where === 'rules-name' ? null : where === 'rules-log' ? /^repair: base rules-cfg\.json / : where === 'top' ? /^repair: base attest-keys\.json fails the self-check at the top / : new RegExp('^repair: base row ' + (where === 'row' ? LIVE : '2026112201') + ' ');
    T(name + 'back to the good one -> a digest' + (re ? ', its repair line on the screen' : ''), tierOf(r) === 'digest' && (!re || has(r.effects, re)), tierOf(r) + ' ' + J(r.effects).slice(0, 300) + J(r.errors).slice(0, 200));
    R.g('reset', '-q', '--hard', c0);
    const hb = R.commit(rules ? { 'rules-cfg.json': rulesDeep(n, where) } : { 'attest-keys.json': bad }, 'the deep one pushed');
    r = R.run(c0, hb);
    T(name + 'the same as a head -> never (a finding, no throw)', tierOf(r) === 'never' && (rules || has(r.errors, /nested deeper than 200/)), tierOf(r) + ' ' + J(r.errors).slice(0, 300));
  }
}

console.log('-- [4] the bypass carried a real change --');
for (const n of [250, 100000]) {
  const R = repo('deep-row-' + n);
  const good = J(table(), null, 2) + '\n';
  const c0 = R.commit({ 'attest-keys.json': good }, 'good');
  const bad = withRowText(deepTable(AT.top, n), '2099030101');
  const c1 = R.commit({ 'attest-keys.json': bad }, 'came in past the check: a deep value and a new row');
  const back = R.commit({ 'attest-keys.json': good }, 'back to the last good table');
  let r = R.run(c1, back);
  T('[4] ' + n + ' deep: back to the last good table -> never, the new row leaving named', tierOf(r) === 'never' && has(r.errors, /2099030101: the row is removed/), tierOf(r) + ' ' + J(r.errors).slice(0, 300));
  R.g('reset', '-q', '--hard', c1);
  const off = (() => { const t = JSON.parse(bad); delete t.junk; return J(t, null, 2) + '\n'; })();
  const only = R.commit({ 'attest-keys.json': off }, 'only the deep value off');
  r = R.run(c1, only);
  T('[4] ' + n + ' deep: only the deep value off, the row staying -> a digest with the top repair line', tierOf(r) === 'digest' && has(r.effects, /^repair: base attest-keys\.json fails the self-check at the top /), tierOf(r) + ' ' + J(r.effects).slice(0, 300) + J(r.errors).slice(0, 200));
}
{
  const R = repo('deep-revoke');
  const c0 = R.commit({ 'attest-keys.json': table() }, 'good');
  const put = (inner) => deepTable((t, m) => { t.keys[LIVE].pubInfo[hx('e')].revokedAt = m; }, 250, inner);
  const c1 = R.commit({ 'attest-keys.json': put('2999-01-01T00:00:00Z') }, 'came in past the check: a revoke far out, nested in lists');
  const c2 = R.commit({ 'attest-keys.json': put(iso(NOW - HOUR)) }, 'the time inside moved to the past');
  const r = R.run(c1, c2);
  T('[4] a revoke nested in lists, the time inside moved to the past -> never (no preexisting note takes it)', tierOf(r) === 'never' && !has(r.preexisting, /revokedAt/), tierOf(r) + ' ' + J(r.preexisting).slice(0, 300));
  void c0;
}

console.log('-- [5] mutations --');
{
  const src = fs.readFileSync(path.join(ROOT, 'tools', 'data-check.js'), 'utf8');
  const mdir = fs.mkdtempSync(path.join(TMPROOT, 'mut-'));
  const R = repo('mut');
  const good = J(table(), null, 2) + '\n';
  const c0 = R.commit({ 'attest-keys.json': good }, 'good');
  const badTop = withRowText(deepTable(AT.top, 250), '2099030101');
  const cTop = R.commit({ 'attest-keys.json': badTop }, 'past the check: deep at the top and a new row');
  const back = R.commit({ 'attest-keys.json': good }, 'back');
  R.g('reset', '-q', '--hard', cTop);
  const off = R.commit({ 'attest-keys.json': (() => { const t = JSON.parse(badTop); delete t.junk; return J(t, null, 2) + '\n'; })() }, 'only the value off');
  R.g('reset', '-q', '--hard', c0);
  const c100k = R.commit({ 'attest-keys.json': deepTable(AT.row, 100000) }, 'past the check: 100000 deep');
  // [name, [[from, to], ...], probe]: the probe is true when the bad case happens (a throw, the row leaving unseen, ...)
  const mutants = [
    ['the scan throws past its depth again (every later push could not check)', [["if (depth > DEEP && (s[i] === '{' || s[i] === '[')) { deep.push({ path: p, unit: u }); skip(); return; }", "if (depth > DEEP) throw new Error('nested too deep');"]],
      (M) => !!R.run(cTop, back, M).threw],
    ['a base nested deep is read as one the tool cannot read (compared with an older version: the new row it carried is off the screen)',
      [["if (!why && !(isObj(j) && isObj(j.keys))) why = 'no keys object';", "if (!why && !(isObj(j) && isObj(j.keys))) why = 'no keys object'; if (!why && dupKeys(kbText).deep.length) why = 'nested too deep';"],
        ["if (!mem.lastGood[KEYS_FILE]) mem.lastGood[KEYS_FILE] = { text, blob: v.blob };", "if (!mem.lastGood[KEYS_FILE] && !dupKeys(text).deep.length) mem.lastGood[KEYS_FILE] = { text, blob: v.blob };"]],
      (M) => { const r = R.run(cTop, back, M); return !r.threw && !has(r.errors, /2099030101: the row is removed/); }],
    ['canonical JSON recurses (a value 100000 deep throws it)', [["const canon = (v) => { try { return J0(v, SORTED); } catch (e) { if (e instanceof RangeError) return jtext(v, true); throw e; } };", "const canon = (v) => J0(v, SORTED);"]],
      (M) => { R.g('reset', '-q', '--hard', c100k); const b = R.commit({ 'attest-keys.json': good }, 'back'); return !!R.run(c100k, b, M).threw; }],
    ['the scan stops at a value it steps over (a key written twice after it unseen)', [["deep.push({ path: p, unit: u }); skip(); return; }", "deep.push({ path: p, unit: u }); i = s.length; return; }"]],
      (M) => M.dupKeys('{"a":' + nestText(250) + ',"b":1,"b":2}').length === 0],
    ['no repair line for a top that came in bad', [["repairs.push('repair: base attest-keys.json fails the self-check at the top ('", "void ('repair: base attest-keys.json fails the self-check at the top ('"]],
      (M) => { const r = R.run(cTop, off, M); return !r.threw && !has(r.effects, /fails the self-check at the top/); }],
  ];
  try {
    mutants.forEach(([name, pairs, slips], n) => {
      let ms = src;
      const missing = pairs.filter(([from]) => ms.indexOf(from) < 0).map(([from]) => from.slice(0, 70));
      for (const [from, to] of pairs) ms = ms.split(from).join(to);
      const f = path.join(mdir, 'tools', 'm' + n + '.js');
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, ms);
      let ok = false;
      try { ok = slips(require(f)) === true; } catch (e) { ok = false; }
      let orig = true; try { orig = slips(DC) === true; } catch (e) { orig = false; }
      T('[5] mutation "' + name + '" -> the case slips through the mutant, not through the tool', !missing.length && ok && !orig, 'not found ' + J(missing) + ', mutant ' + ok + ', original ' + orig);
    });
  } finally { fs.rmSync(mdir, { recursive: true, force: true }); }
}

console.log(failN ? '\n=== FAIL -- ' + failN + ' fail (data-check-deep) ===' : '\n=== PASS -- 0 fail (data-check-deep) ===');
process.exit(failN ? 1 : 0);
