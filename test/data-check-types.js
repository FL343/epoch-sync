'use strict';
// O1247 (2026-12-09, v7; coordinator 11:40 two): a value of a shape its reader flattens. tools/rules-cfg.js read() turns a
//   log entry's fields into the values it reads (String() of until, the numbers of rev and vals) and its next set writes those
//   back: an entry of another shape that the reader still reads would change under a routine set -- no one approved that.
//   A property, with the real tools/rules-cfg.js as the judge: every field of a log entry (rev, vals, until, a number in
//   vals), one at a time, of a shallow wrong shape -- a one-entry list around a good value, a number, an object, null --
//   is either named by the self-check, or the real tool's next set leaves that entry byte for byte as it was. No third way.
//   [1] the property    [2] a base with such an entry: preexisting / a repair (the way back, the real tool's next set);
//   a head with it: never    [3] mutations of tools/data-check.js turn the matching case red
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const ROOT = path.join(__dirname, '..');
const TMPROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'data-check-types-'));
if (!process.env.RULES_CFG_FILE) process.env.RULES_CFG_FILE = path.join(TMPROOT, 'no-rules-cfg.json');   // never the live numbers (test/no-live-cfg.js)
const DC = require(path.join(ROOT, 'tools', 'data-check.js'));
const { once, judged } = require(path.join(__dirname, 'lib', 'once.js'));   // (a throw is run once more, never a verdict)
const PP = require(path.join(ROOT, 'points-plan.js'));
const RC = require(path.join(ROOT, 'tools', 'rules-cfg.js'));
const V = require(path.join(ROOT, 'validate.js'));
process.on('exit', () => { try { fs.rmSync(TMPROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch (e) { /* */ } });

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + String(detail).slice(0, 600) : '')); } };
const J = JSON.stringify;
const NOW = Date.parse('2099-01-03T00:00:00Z');
const MIN = 60000;
const iso = (ms) => new Date(ms).toISOString();
const has = (list, re) => (list || []).some((m) => re.test(m));
const vals0 = () => { const o = {}; for (const k of PP.CFG_KEYS) o[k] = PP.DEFAULTS[k]; return o; };
const K0 = PP.CFG_KEYS[0];
// a file at revision 2 whose log holds revision 1 (written as the real tool writes it), then one field of that entry replaced
const UNTIL = '2099-01-01T00:00:00.000Z';
const fileWith = (field, v) => {
  const vals = vals0(), v1 = Object.assign(vals0(), { [K0]: vals[K0] === 0.5 ? 0.4 : 0.5 });
  const o = JSON.parse(RC.render({ rev: 2, vals }, [{ rev: 1, vals: v1, until: UNTIL }]));
  const e = o.log[0];
  if (field === 'vals.' + K0) e.vals[K0] = v; else if (v === undefined) delete e[field]; else e[field] = v;
  return J(o, null, 2) + '\n';
};
const good = fileWith('until', UNTIL);
const goodOf = (field) => (field === 'rev' ? 1 : field === 'until' ? UNTIL : field === 'vals' ? JSON.parse(good).log[0].vals : JSON.parse(good).log[0].vals[K0]);
const shapes = (g) => [['a one-entry list around the good value', [g]], ['a number', 7], ['an object', { x: g }], ['null', null]];
const ctx = { V, RC, PP, tmp: TMPROOT };
const named = (text) => DC.rulesAbs(DC.rulesEff(text, ctx));
// the real tool's next set: read, next (a number changed), render -- the entry of revision 1 as written before and after
const afterSet = (text) => {
  const f = path.join(TMPROOT, 'set-rules-cfg.json');
  fs.writeFileSync(f, text);
  const cur = RC.read(f);
  const nx = RC.next(cur.cfg, cur.log, { [PP.CFG_KEYS[1]]: cur.cfg.vals[PP.CFG_KEYS[1]] === 0.25 ? 0.3 : 0.25 }, iso(NOW - MIN));
  const before = JSON.parse(text).log.find((x) => x && J(x.rev) === J(JSON.parse(text).log[0].rev));
  const after = nx ? JSON.parse(RC.render(nx.cfg, nx.log)).log.slice(1).find((x) => J(Object.keys(x).sort()) !== '[]' && J(x.rev) === J(before.rev)) : null;
  return { same: !!after && J(after) === J(before), before: J(before), after: J(after) };
};

console.log('-- [1] the property: named, or left as it was by the real tool --');
{
  const third = [];
  let n = 0;
  for (const field of ['rev', 'vals', 'until', 'vals.' + K0]) for (const [label, v] of shapes(goodOf(field))) {
    n++;
    const text = fileWith(field, v);
    const f = named(text);
    if (f.length) continue;
    const s = afterSet(text);
    if (!s.same) third.push(field + ' as ' + label + ': not named, and the real tool\'s set writes it ' + s.before + ' -> ' + s.after);
  }
  T('[1] every field of a log entry (rev, vals, until, a number in vals) of a shallow wrong shape (' + n + ' cases): named by the self-check, or the real tool\'s next set leaves it byte for byte', third.length === 0 && n === 16, J(third));
  T('[1] the good file: nothing named, and the real tool\'s set leaves the entry as it was', named(good).length === 0 && afterSet(good).same, J(named(good)) + J(afterSet(good)));
}

console.log('-- [2] a base and a head with such an entry --');
function repo(name) {
  const dir = fs.mkdtempSync(path.join(TMPROOT, name + '-'));
  const g = (...args) => cp.execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@localhost', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false'].concat(args), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  g('init', '-q');
  const commit = (files, msg) => { for (const k of Object.keys(files)) fs.writeFileSync(path.join(dir, k), files[k]); g('add', '-A'); g('commit', '-q', '--allow-empty', '-m', msg || 'x'); return g('rev-parse', 'HEAD').trim(); };
  const run = (base, head, M) => { try { return (M || DC).check({ root: dir, code: ROOT, base, head, now: NOW }); } catch (e) { return { threw: String(e && e.message).split('\n')[0], tier: 'threw', errors: ['threw'], notes: [], preexisting: [], effects: [], needs: [] }; } };
  return { dir, g, commit, run };
}
const tierOf = (r) => (r.threw ? 'threw: ' + r.threw : r.errors.length && !(r.tier === 'digest' && r.errors.length === 1 && r.needs.length) ? 'never' : r.tier);
const keys = J({ v: 1, keys: { '2099010101': { pubs: ['d'.repeat(64), 'e'.repeat(64)], sealed: true, pubInfo: { ['d'.repeat(64)]: { ch: 'ea', elp: PP.ELP.VER }, ['e'.repeat(64)]: { ch: 'ea', elp: PP.ELP.VER } } }, dev: { pubs: ['9'.repeat(64)], sealed: false } } }, null, 2) + '\n';
const R = repo('until');
const odd = fileWith('until', [UNTIL]);
const c0 = R.commit({ 'attest-keys.json': keys, 'rules-cfg.json': good }, 'good');
const c1 = R.commit({ 'rules-cfg.json': odd }, 'came in past the check: an until in a list');
{
  let r = R.run(c1, R.commit({ 'x.txt': 'x' }, 'code only'));
  T('[2] a base whose log entry\'s until is a list: code only -> routine, a preexisting note', tierOf(r) === 'routine' && has(r.preexisting, /until is not a string/), tierOf(r) + ' ' + J(r.preexisting) + J(r.errors).slice(0, 300));
  R.g('reset', '-q', '--hard', c1);
  r = R.run(c1, R.commit({ 'rules-cfg.json': good }, 'back'));
  T('[2] ... back to the good file -> a digest with its repair line', tierOf(r) === 'digest' && has(r.effects, /^repair: base rules-cfg\.json fails the self-check \(the log has 1 entry whose until is not a string/), tierOf(r) + ' ' + J(r.effects) + J(r.errors).slice(0, 300));
  R.g('reset', '-q', '--hard', c1);
  const f = path.join(TMPROOT, 'real-set.json'); fs.writeFileSync(f, odd);
  const cur = RC.read(f), nx = RC.next(cur.cfg, cur.log, { [PP.CFG_KEYS[1]]: 0.25 }, iso(NOW - MIN));
  r = R.run(c1, R.commit({ 'rules-cfg.json': RC.render(nx.cfg, nx.log) }, 'the real tool\'s next set'));
  T('[2] ... the real tool\'s next set on it -> a digest with its repair line (not never: the routine way stays open)', tierOf(r) === 'digest' && has(r.effects, /^repair: base rules-cfg\.json/), tierOf(r) + ' ' + J(r.effects) + J(r.errors).slice(0, 300));
  R.g('reset', '-q', '--hard', c0);
  r = R.run(c0, R.commit({ 'rules-cfg.json': odd }, 'pushed'));
  T('[2] the same as a head -> never, the entry named', tierOf(r) === 'never' && has(r.errors, /until is not a string/), tierOf(r) + ' ' + J(r.errors).slice(0, 300));
}

console.log('-- [3] mutations --');
{
  const src = fs.readFileSync(path.join(ROOT, 'tools', 'data-check.js'), 'utf8');
  const mdir = fs.mkdtempSync(path.join(TMPROOT, 'mut-'));
  const mutants = [
    ['a log entry\'s until of any shape (the new rule off)', [["if (untilOdd.length) out.push(", "if (false) out.push("]],
      (M) => { for (const [, v] of shapes(UNTIL)) { const text = fileWith('until', v); if (!M.rulesAbs(M.rulesEff(text, ctx)).length && !afterSet(text).same) return true; } return false; }],
  ];
  try {
    mutants.forEach(([name, pairs, slips], n) => {
      let ms = src;
      const missing = pairs.filter(([from]) => ms.indexOf(from) < 0).map(([from]) => from.slice(0, 70));
      for (const [from, to] of pairs) ms = ms.split(from).join(to);
      const file = path.join(mdir, 'tools', 'm' + n + '.js');
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, ms);
      const a = once('[3] "' + name + '", the mutant', () => slips(require(file)) === true);
      const b = once('[3] "' + name + '", the tool', () => slips(DC) === true);
      const ok = a.value === true, orig = b.value === true;
      T('[3] mutation "' + name + '" -> the case slips through the mutant, not through the tool', !missing.length && !a.threw && !b.threw && ok && !orig, 'not found ' + J(missing) + ', mutant ' + ok + ', original ' + orig + (judged(a, b) ? ' -- ' + judged(a, b) : ''));
    });
  } finally { fs.rmSync(mdir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
}

console.log(failN ? '\n=== FAIL -- ' + failN + ' fail (data-check-types) ===' : '\n=== PASS -- 0 fail (data-check-types) ===');
process.exit(failN ? 1 : 0);
