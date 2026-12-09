'use strict';
// O1247 (2026-12-10, coordinator 00:45 three, 00:50 two): a remote number (knob) added or taken out has a way through the
//   check that does not go around the gate -- the gate holds a push that changes both the readers (points-plan.js,
//   tools/rules-cfg.js) and a data file -- in two pushes: the readers first, then the file. The readers come from the
//   commits, as in a real push; the knob is built from this tree's own CFG_KEYS / DEFAULTS (test/lib/knob.js: appended,
//   a missing one read as its default, the names before still required), every file by the real tool of its tree (read /
//   next / render) -- no count of names is written here.
//   [1] a name added:
//       a. the readers alone, the file not touched -> not refused: one "!!" reminder (the next set rewrites the log
//          entries; push that on its own), the tier by the rest -- routine;
//       b. with a on main: a new row -> routine (the finding preexisting); code alone -> routine;
//       c. then the file alone, written back by the new tool -> a digest; a set of the new tool (an old knob; the new
//          knob) -> a digest;
//       d. with c on main: a new row -> routine (nothing to remind); a set -> a digest; code alone -> routine.
//   [2] a name taken out (the last one): a. the readers alone -> not refused, the reminder; b. with a on main, the file
//       written back -> a digest; c. with b on main, a new row and code alone -> routine.
//       e. no base (a new branch, the self-check alone) with a on main: never on those entries until the file is
//          rewritten -- as before, reported, not changed here; with c on main: nothing found.
//   [3] still never: the readers with the file changed by one byte (the file this push touches is held to the tool's
//       writing, r7); the name added strictly (the job itself could not read the file); readers that also drop a log
//       entry of the file; readers that bring a second new finding besides the entries written back otherwise.
//   [4] a base whose log already had an entry written otherwise (it came in past the check): the readers alone -> that
//       finding stays preexisting, the reminder for the rest.
//   [5] mutations: the excuse taken out -> [1]a, [2]a and [4] red; the file not held byte for byte -> the one-byte cell
//       red; one written-back finding enough (some, not every) -> the second-finding cell red.
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const ROOT = path.join(__dirname, '..');
const TMPROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'dcknob-'));
if (!process.env.RULES_CFG_FILE) process.env.RULES_CFG_FILE = path.join(TMPROOT, 'no-rules-cfg.json');   // never the live numbers (test/no-live-cfg.js)
const DC = require(path.join(ROOT, 'tools', 'data-check.js'));
const RL = require(path.join(__dirname, 'root-listing.js'));
const KN = require(path.join(__dirname, 'lib', 'knob.js'));
const { once, judged } = require(path.join(__dirname, 'lib', 'once.js'));   // (a throw is run once more, never a verdict)
process.on('exit', () => { try { fs.rmSync(TMPROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch (e) { /* */ } });
let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + String(detail).slice(0, 1500) : '')); } };
const J = JSON.stringify, k = (c) => c.repeat(64);
const NOW = Date.parse('2026-12-10T12:00:00Z'), HOUR = 3600000, iso = (ms) => new Date(ms).toISOString();
// the code of this tree (each push read with the readers of its own tree)
const F0 = {};
for (const n of RL.rootEntries(ROOT)) if (n.endsWith('.js') && !RL.isScratch(n)) F0[n] = fs.readFileSync(path.join(ROOT, n), 'utf8');
for (const n of fs.readdirSync(path.join(ROOT, 'tools'))) if (n.endsWith('.js') && !RL.isScratch(n)) F0['tools/' + n] = fs.readFileSync(path.join(ROOT, 'tools', n), 'utf8');
const changed = (a, b) => { const o = {}; for (const n of Object.keys(b)) if (a[n] !== b[n]) o[n] = b[n]; return o; };
const NEW = 'ZZ_KNOB_NEW';
const F1 = KN.addNames(F0, [NEW], 'fill'), F2 = KN.addNames(F0, [NEW], 'strict'), DR = KN.dropLast(F0), F3 = DR.files;
// readers that also drop a log entry: the knob, and a log entry below revision 2 no longer read
const F4 = Object.assign({}, F1, { 'points-plan.js': F1['points-plan.js'].replace('function rulesCfgOf(o) {', () => 'function rulesCfgOf(o) {\n    if (o && typeof o === \'object\' && Number.isInteger(o.rev) && o.rev < 2 && !(\'log\' in o)) return null;   // (test: a log entry below revision 2 dropped)') });
// readers that bring a second new finding besides the entries written back otherwise: the knob, and the current revision
//   read two lower (the log then has revisions at or above it)
const F5 = Object.assign({}, F1, { 'points-plan.js': F1['points-plan.js'].replace('function rulesCfgOf(o) {', () => 'function rulesCfgOf(o) {\n    if (o && typeof o === \'object\' && \'log\' in o && Number.isInteger(o.rev) && o.rev > 1) o = Object.assign({}, o, { rev: o.rev - 2 });   // (test: the current revision read two lower)') });
const D1 = changed(F0, F1), D2 = changed(F0, F2), D3 = changed(F0, F3), D4 = changed(F0, F4), D5 = changed(F0, F5);
// each tree's own tool, loaded from a folder of its code
const toolOf = (files, name) => {
  const dir = path.join(TMPROOT, 'code-' + name);
  for (const [n, v] of Object.entries(files)) { const p = path.join(dir, n); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, v); }
  return require(path.join(dir, 'tools', 'rules-cfg.js'));
};
const RC0 = toolOf(F0, 'f0'), RC1 = toolOf(F1, 'f1'), RC3 = toolOf(F3, 'f3');
const PP0 = require(path.join(TMPROOT, 'code-f0', 'points-plan.js'));
const tmpf = path.join(TMPROOT, 'rules-cfg.json');
const readWith = (RC, text) => { if (text == null) fs.rmSync(tmpf, { force: true }); else fs.writeFileSync(tmpf, text); const r = RC.read(tmpf); if (r.bad) throw new Error('the tool cannot read it: ' + r.bad); return r; };
const setWith = (RC, text, over, at) => { const r = readWith(RC, text); const nx = RC.next(r.cfg, r.log, over, iso(at)); if (!nx) throw new Error('no change: ' + J(over)); return RC.render(nx.cfg, nx.log); };
const backWith = (RC, text) => { const r = readWith(RC, text); return RC.render(r.cfg, r.log); };
// three sets of the tool of today, on three of its names (values off every default)
const names0 = KN.namesOf(F0['points-plan.js']);
const grid = ['0.123', '0.234', '0.345'];
const today = () => { let t = null; for (let i = 0; i < 3; i++) t = setWith(RC0, t, { [names0[i % names0.length]]: Number(grid[i]) }, NOW - (30 - 10 * i) * HOUR); return t; };
const V = PP0.ELP.VER;
const row = (ks, at) => ({ pubs: ks, sealed: true, at, pubInfo: ks.reduce((m, x) => (m[x] = { ch: 'ea', elp: V }, m), {}) });
const table = () => ({ v: 1, keys: { '2026112001': row([k('a'), k('b')], '2026-11-20T00:00:00.000Z'), '2026112501': row([k('c')], '2026-11-25T00:00:00.000Z'), dev: { pubs: [k('9')], sealed: false } } });
const withRow = (t, R, key) => { const o = JSON.parse(J(t)); o.keys[R] = row([key], R.slice(0, 4) + '-' + R.slice(4, 6) + '-' + R.slice(6, 8) + 'T00:00:00.000Z'); return o; };
const env0 = Object.assign({}, process.env, { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@x', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@x' });
const tierOf = (r) => (r.errors.length && !(r.tier === 'digest' && r.errors.length === 1 && r.needs.length) ? 'never' : r.tier);
const brief = (r) => (r.threw ? judged(r) : J({ tier: tierOf(r.value), errors: r.value.errors.filter((e) => !/No trailer|approval/.test(e)).map((e) => e.slice(0, 260)).slice(0, 3), pre: r.value.preexisting.slice(0, 2), rel: r.value.relative.filter((l) => /rules-cfg/.test(l)) }));
const NOTE = /^!! rules-cfg\.json: this push's readers write back (\d+) log entr(?:y|ies) otherwise \(revision [^)]*\); the file is as it was/;
const notes = (r) => r.relative.filter((l) => NOTE.test(l));
function repo(name, D) {
  const d = fs.mkdtempSync(path.join(TMPROOT, name + '-'));
  const git = (a) => cp.execFileSync('git', ['-C', d].concat(a), { env: env0, encoding: 'utf8', maxBuffer: 1 << 28 });
  git(['init', '-q']); git(['config', 'core.autocrlf', 'false']);
  const put = (files, msg) => { for (const [n, v] of Object.entries(files)) { const p = path.join(d, n); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof v === 'string' ? v : J(v, null, 2) + '\n'); } git(['add', '-A']); git(['commit', '-q', '--allow-empty', '-m', msg]); return git(['rev-parse', 'HEAD']).trim(); };
  const chk = (b, h, label) => once(label + ' (' + name + ')', () => D.check({ root: d, base: b, head: h, now: NOW }));
  const at = (b, files, msg, label) => { git(['reset', '-q', '--hard', b]); return chk(b, put(files, msg), label); };
  const self = (h, label) => once(label + ' (' + name + ')', () => D.check({ root: d, base: '0'.repeat(40), head: h, now: NOW }));   // (a new branch: the self-check alone)
  // a push that lands: committed on b, approved with its digest when it needs one -> the new head, or null
  const land = (b, files, msg) => {
    git(['reset', '-q', '--hard', b]);
    const h = put(files, msg), x = chk(b, h, 'land ' + msg);
    if (x.threw) return { head: null, x };
    if (tierOf(x.value) === 'routine') return { head: h, x };
    if (tierOf(x.value) !== 'digest') return { head: null, x };
    git(['reset', '-q', '--hard', b]);
    const h2 = put(files, msg + '\n\nData-check-allow: ' + x.value.needs[0]), y = chk(b, h2, 'land (approved) ' + msg);
    return { head: !y.threw && !y.value.errors.length ? h2 : null, x, y };
  };
  return { d, git, put, chk, at, self, land };
}
const isT = (x, t) => !x.threw && tierOf(x.value) === t;
const comment = (files) => ({ 'validate.js': files['validate.js'] + '\n// a comment\n' });

function cases(D) {
  const out = {};
  // [1] a name added
  {
    const W = repo('add', D);
    W.put(Object.assign({ 'attest-keys.json': table() }, F0), 'code + table');
    const t0 = today(), base = W.put({ 'rules-cfg.json': t0 }, 'three sets of the tool of today');
    out.add_a = W.at(base, D1, 'the readers: a knob added', '[1]a');
    out.add_strict = W.at(base, D2, 'the readers: a knob added strictly', '[3] strict');
    out.add_drop = W.at(base, D4, 'the readers: a knob added, a log entry dropped', '[3] drop');
    out.add_byte = W.at(base, Object.assign({}, D1, { 'rules-cfg.json': t0 + '\n' }), 'the readers + the file one byte longer', '[3] byte');
    out.add_two = W.at(base, D5, 'the readers: a knob added, the current revision read lower', '[3] two');
    const A = W.land(base, D1, 'the readers: a knob added');
    out.add_land = A;
    if (A.head) {
      out.add_self_a = W.self(A.head, '[1]e no base, a on main');
      out.add_b_row = W.at(A.head, { 'attest-keys.json': withRow(table(), '2026120901', k('e')) }, 'a new row', '[1]b row');
      out.add_b_code = W.at(A.head, comment(F1), 'code alone', '[1]b code');
      const t1 = backWith(RC1, t0);
      out.add_c_back = W.at(A.head, { 'rules-cfg.json': t1 }, 'the file written back', '[1]c back');
      out.add_c_old = W.at(A.head, { 'rules-cfg.json': setWith(RC1, t0, { [names0[0]]: 0.5 }, NOW - HOUR) }, 'a set, an old knob', '[1]c old');
      out.add_c_new = W.at(A.head, { 'rules-cfg.json': setWith(RC1, t0, { [NEW]: 0.5 }, NOW - HOUR) }, 'a set, the new knob', '[1]c new');
      const C = W.land(A.head, { 'rules-cfg.json': t1 }, 'the file written back');
      out.add_c_land = C;
      if (C.head) {
        out.add_self_c = W.self(C.head, '[1]e no base, c on main');
        out.add_d_row =W.at(C.head, { 'attest-keys.json': withRow(table(), '2026120901', k('e')) }, 'a new row', '[1]d row');
        out.add_d_set = W.at(C.head, { 'rules-cfg.json': setWith(RC1, t1, { [NEW]: 0.25 }, NOW - HOUR) }, 'a set', '[1]d set');
        out.add_d_code = W.at(C.head, comment(F1), 'code alone', '[1]d code');
      }
    }
  }
  // [2] the last name taken out
  {
    const W = repo('drop', D);
    W.put(Object.assign({ 'attest-keys.json': table() }, F0), 'code + table');
    const t0 = today(), base = W.put({ 'rules-cfg.json': t0 }, 'three sets of the tool of today');
    out.drop_a = W.at(base, D3, 'the readers: the last knob taken out', '[2]a');
    const A = W.land(base, D3, 'the readers: the last knob taken out');
    out.drop_land = A;
    if (A.head) {
      const t1 = backWith(RC3, t0);
      out.drop_b_back = W.at(A.head, { 'rules-cfg.json': t1 }, 'the file written back', '[2]b back');
      const B = W.land(A.head, { 'rules-cfg.json': t1 }, 'the file written back');
      out.drop_b_land = B;
      if (B.head) {
        out.drop_c_row = W.at(B.head, { 'attest-keys.json': withRow(table(), '2026120901', k('e')) }, 'a new row', '[2]c row');
        out.drop_c_code = W.at(B.head, comment(F3), 'code alone', '[2]c code');
      }
    }
  }
  // [4] a base whose log already had an entry written otherwise
  {
    const W = repo('odd', D);
    W.put(Object.assign({ 'attest-keys.json': table() }, F0), 'code + table');
    const o = JSON.parse(today()); const i = o.log.length - 1; o.log[i].until = '';   // (an until the tool drops: written back otherwise)
    const base = W.put({ 'rules-cfg.json': J(o, null, 2) + '\n' }, 'an entry written otherwise, past the check');
    out.odd_base = W.chk(base, base, '[4] the base itself');
    out.odd_a = W.at(base, D1, 'the readers: a knob added', '[4]');
    out.odd_rev = String(o.log[i].rev);
  }
  return out;
}
const c = cases(DC);
const has = (x, re) => !x.threw && x.value.preexisting.some((l) => re.test(l));
const WB = /^preexisting: rules-cfg\.json: the log has \d+ entr(?:y|ies) tools\/rules-cfg\.js writes back otherwise/;
console.log('-- [1] a name added: the readers first, then the file --');
T('[1]a the readers alone (the file not touched): routine, no finding, one "!!" reminder for every log entry', isT(c.add_a, 'routine') && !c.add_a.value.errors.length && notes(c.add_a.value).length === 1 && Number(NOTE.exec(notes(c.add_a.value)[0])[1]) === JSON.parse(today()).log.length, brief(c.add_a));
T('[1]b with a on main: a new row -> routine (the finding preexisting, no reminder)', isT(c.add_b_row || { threw: ['not reached'] }, 'routine') && has(c.add_b_row, WB) && !notes(c.add_b_row.value).length, c.add_b_row ? brief(c.add_b_row) : J(c.add_land && c.add_land.x && brief(c.add_land.x)));
T('[1]b ... code alone -> routine', isT(c.add_b_code || { threw: ['not reached'] }, 'routine'), c.add_b_code ? brief(c.add_b_code) : 'not reached');
T('[1]c then the file alone, written back by the new tool -> a digest; it lands with the approval', isT(c.add_c_back || { threw: ['not reached'] }, 'digest') && !!(c.add_c_land && c.add_c_land.head), c.add_c_back ? brief(c.add_c_back) : 'not reached');
T('[1]c ... a set of the new tool -> a digest (an old knob, the new knob)', isT(c.add_c_old || { threw: ['not reached'] }, 'digest') && isT(c.add_c_new, 'digest'), c.add_c_old ? brief(c.add_c_old) + ' / ' + brief(c.add_c_new) : 'not reached');
T('[1]d with c on main: a new row -> routine, nothing to remind; a set -> a digest; code alone -> routine', isT(c.add_d_row || { threw: ['not reached'] }, 'routine') && !c.add_d_row.value.preexisting.length && !notes(c.add_d_row.value).length && isT(c.add_d_set, 'digest') && isT(c.add_d_code, 'routine'), c.add_d_row ? brief(c.add_d_row) + ' / ' + brief(c.add_d_set) + ' / ' + brief(c.add_d_code) : 'not reached');
console.log('-- [2] the last name taken out --');
T('[2]a the readers alone: routine, no finding, the "!!" reminder', isT(c.drop_a, 'routine') && !c.drop_a.value.errors.length && notes(c.drop_a.value).length === 1, brief(c.drop_a));
T('[2]b with a on main: the file written back -> a digest; it lands with the approval', isT(c.drop_b_back || { threw: ['not reached'] }, 'digest') && !!(c.drop_b_land && c.drop_b_land.head), c.drop_b_back ? brief(c.drop_b_back) : 'not reached');
T('[2]c with b on main: a new row -> routine; code alone -> routine', isT(c.drop_c_row || { threw: ['not reached'] }, 'routine') && isT(c.drop_c_code, 'routine'), c.drop_c_row ? brief(c.drop_c_row) + ' / ' + brief(c.drop_c_code) : 'not reached');
console.log('-- [3] still never --');
const wbErr = (x) => !x.threw && x.value.errors.some((e) => /^rules-cfg\.json: the log has \d+ entr(?:y|ies) tools\/rules-cfg\.js writes back otherwise/.test(e));
T('[3] the readers and the file one byte longer, one push: never (the file this push touches is held to the writing)', isT(c.add_byte, 'never') && wbErr(c.add_byte) && !notes(c.add_byte.value).length, brief(c.add_byte));
T('[3] the name added strictly (a file without it unusable): never -- the job could not use the file', isT(c.add_strict, 'never') && c.add_strict.value.errors.some((e) => /^rules-cfg\.json: the job cannot use it/.test(e)), brief(c.add_strict));
T('[3] readers that also drop a log entry: never', isT(c.add_drop, 'never') && c.add_drop.value.errors.some((e) => /the reader cannot read/.test(e)), brief(c.add_drop));
T('[3] readers that bring a second new finding besides the entries written back otherwise (the current revision read lower): never', isT(c.add_two, 'never') && wbErr(c.add_two) && c.add_two.value.errors.some((e) => /at or above the current revision/.test(e)) && !notes(c.add_two.value).length, brief(c.add_two));
console.log('-- [1]e no base (a new branch, the self-check alone): as before, not changed in this version --');
// (the self-check of a push with no base has no base to excuse a finding against: between the two pushes, a new branch
//   is refused on the entries written back otherwise until the file is rewritten -- reported, not changed (the scope of
//   this version is the pushes with a base); the push after the file landed is clean again)
T('[1]e with a on main, a new branch (no base): never, the entries written back otherwise named', isT(c.add_self_a || { threw: ['not reached'] }, 'never') && wbErr(c.add_self_a), c.add_self_a ? brief(c.add_self_a) : 'not reached');
T('[1]e with c on main (the file rewritten), a new branch: the self-check finds nothing', !!c.add_self_c && !c.add_self_c.threw && tierOf(c.add_self_c.value) === 'self-check' && !c.add_self_c.value.errors.length, c.add_self_c ? brief(c.add_self_c) : 'not reached');
console.log('-- [4] a base with an entry written otherwise already --');
T('[4] (the base: its own finding names revision ' + c.odd_rev + ')', !c.odd_base.threw && c.odd_base.value.preexisting.some((l) => WB.test(l) && l.indexOf('(revision ' + c.odd_rev + ')') >= 0), brief(c.odd_base));
T('[4] the readers alone: not refused -- the base\'s finding stays preexisting, the reminder for the rest', !c.odd_a.threw && !c.odd_a.value.errors.length && c.odd_a.value.preexisting.some((l) => WB.test(l) && l.indexOf('(revision ' + c.odd_rev + ')') >= 0) && notes(c.odd_a.value).length === 1, brief(c.odd_a));
console.log('-- [5] mutation --');
{
  const src = fs.readFileSync(path.join(ROOT, 'tools', 'data-check.js'), 'utf8');
  const from = 'const readersOnly = rh === rbText && fresh.length > 0 && fresh.every((m) => WRITES_BACK.test(m));';
  const muts = [
    { name: 'the excuse taken out', to: 'const readersOnly = false;', cells: ['add_a', 'drop_a', 'odd_a'], red: (t) => t === 'never', says: '[1]a, [2]a and [4] red (never)' },
    { name: 'the file not held to byte for byte', to: 'const readersOnly = fresh.length > 0 && fresh.every((m) => WRITES_BACK.test(m));', cells: ['add_byte'], red: (t) => t !== 'never', says: '[3] the file one byte longer red (it lands)' },
    { name: 'one written-back finding enough (some, not every)', to: 'const readersOnly = rh === rbText && fresh.length > 0 && fresh.some((m) => WRITES_BACK.test(m));', cells: ['add_two'], red: (t) => t !== 'never', says: '[3] the second new finding red (it lands)' },
  ];
  muts.forEach((mu, i) => {
    const mdir = fs.mkdtempSync(path.join(TMPROOT, 'mut-'));
    const f = path.join(mdir, 'tools', 'm' + i + '.js'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, src.split(from).join(mu.to));
    const a = once('mutation "' + mu.name + '"', () => { const m = cases(require(f)); return mu.cells.map((x) => (m[x].threw ? 'threw' : tierOf(m[x].value))); });
    T('mutation "' + mu.name + '" -> ' + mu.says, src.split(from).length === 2 && !a.threw && a.value.every(mu.red), 'found ' + (src.split(from).length === 2) + ' ' + J(a.value) + (judged(a) ? ' -- ' + judged(a) : ''));
  });
}
console.log(failN ? '\n=== FAIL -- ' + failN + ' fail (data-check-knob) ===' : '\n=== PASS -- 0 fail (data-check-knob) ===');
process.exit(failN ? 1 : 0);
