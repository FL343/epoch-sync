'use strict';
// O1247 (2026-12-09, v7): tools/data-check.js -- the edges review r6 found (each case red on v6 df6f774d, then fixed):
//   [1] the screen says when a cell is taken longer (a stamp taken off or moved later, a revoke not in force moved later) and
//       when it is taken more than 30 days past its retire stamp and grace; a stamp that makes a keepUntil that came in past
//       the check take effect is named. Display only: the tier and the digest stay (test/data-check.js [6] pins a digest).
//   [2] a row name no record can carry (a leading 0, past 4294967295 -- a record holds its build number as 32 bits) fails the
//       self-check; one that came in past the check may go (a repair) and is no successor for a routine stamp
//   [3] a new ea row whose elp is below the highest one registered is a digest, the screen saying under which version its
//       endless runs settle
//   [4] a push whose commits carry a version between base and head: the message gives the way (one by one / squash; a merge:
//       squash or rebase) and not the gate's override; a key moved past the check out of its home, then out of the table, is
//       never; a merge that makes a version of its own is seen
//   [5] a new row with one key: a note on what that does to the other platform's records (the tier is the routine one)
//   [6] mutations of tools/data-check.js turn the matching case red
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const ROOT = path.join(__dirname, '..');
const TMPROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'data-check-edges-'));
if (!process.env.RULES_CFG_FILE) process.env.RULES_CFG_FILE = path.join(TMPROOT, 'no-rules-cfg.json');   // never the live numbers (test/no-live-cfg.js)
const DC = require(path.join(ROOT, 'tools', 'data-check.js'));
const { once, judged } = require(path.join(__dirname, 'lib', 'once.js'));   // (a throw is run once more, never a verdict)
const PP = require(path.join(ROOT, 'points-plan.js'));
const A = require(path.join(ROOT, 'attest.js'));
process.on('exit', () => { try { fs.rmSync(TMPROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch (e) { /* */ } });

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + String(detail).slice(0, 700) : '')); } };
const J = JSON.stringify;
const clone = (o) => JSON.parse(J(o));
const NOW = Date.parse('2099-01-03T00:00:00Z');
const DAY = 86400000, HOUR = 3600000;
const iso = (ms) => new Date(ms).toISOString();
const hx = (c) => c.repeat(64);
const has = (list, re) => (list || []).some((m) => re.test(m));
const ctx = { channels: A.KEY_CHANNELS, elpMax: PP.ELP.VER };
const V8 = PP.ELP.VER;
const LIVE = '2099010101', OLD = '2026112201';
function table() {
  return { v: 1, keys: {
    '2026111801': { pubs: [hx('b')], sealed: true, at: '2026-11-18T00:00:00.000Z', pubInfo: { [hx('b')]: { ch: 'ea', retiredAt: '2026-11-21T00:00:00.000Z', keepUntil: '2026-12-01T00:00:00.000Z' } } },
    [OLD]: { pubs: [hx('c'), hx('a')], sealed: true, at: '2026-11-22T00:00:00.000Z', pubInfo: { [hx('c')]: { ch: 'ea', elp: 7 }, [hx('a')]: { ch: 'ea', elp: 7 } } },
    [LIVE]: { pubs: [hx('d'), hx('e')], sealed: true, at: '2099-01-01T00:00:00.000Z', pubInfo: { [hx('d')]: { ch: 'ea', elp: V8 }, [hx('e')]: { ch: 'ea', elp: V8 } } },
    dev: { pubs: [hx('9')], sealed: false },
  } };
}
const tbl = (f) => { const t = table(); if (f) f(t); return t; };
const row = (ks, ch, elp, more) => ({ pubs: ks.slice(), sealed: true, at: iso(NOW - HOUR), pubInfo: ks.reduce((m, k) => (m[k] = Object.assign({ ch }, elp === undefined ? {} : { elp }, more || {}), m), {}) });
function repo(name) {
  const dir = fs.mkdtempSync(path.join(TMPROOT, name + '-'));
  const g = (...args) => cp.execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@localhost', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false'].concat(args), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  g('init', '-q');
  const commit = (files, msg) => { for (const k of Object.keys(files)) { const p = path.join(dir, k); if (files[k] === null) fs.rmSync(p, { force: true }); else fs.writeFileSync(p, typeof files[k] === 'string' ? files[k] : J(files[k], null, 2) + '\n'); } g('add', '-A'); g('commit', '-q', '--allow-empty', '-m', msg || 'x'); return g('rev-parse', 'HEAD').trim(); };
  const run = (base, head, M) => { try { return (M || DC).check({ root: dir, code: ROOT, base, head, now: NOW }); } catch (e) { return { threw: String(e && e.message).split('\n')[0], tier: 'threw', errors: ['threw'], notes: [], preexisting: [], effects: [], relative: [], needs: [] }; } };
  return { dir, g, commit, run };
}
const tierOf = (r) => (r.threw ? 'threw: ' + r.threw : r.errors.length && !(r.tier === 'digest' && r.errors.length === 1 && r.needs.length) ? 'never' : r.tier);
// a push from a base table: the base commit, then the head -> the run
function pushOf(R, baseT, headT, M) { R.g('checkout', '-q', '--detach', R.base0); const b = R.commit({ 'attest-keys.json': baseT }, 'base'); const h = R.commit({ 'attest-keys.json': headT }, 'head'); return R.run(b, h, M); }
const R0 = repo('edges'); R0.base0 = R0.commit({ 'x.txt': '0' }, 'root');
const stampRow = (t, R, at, more) => { for (const p of t.keys[R].pubs) Object.assign(t.keys[R].pubInfo[p], { retiredAt: at }, more || {}); };
const SUCC = '2099010201';
const withSucc = (t) => { t.keys[SUCC] = row([hx('4'), hx('5')], 'ea', V8); return t; };

console.log('-- [1] the screen: taken longer, taken far --');
// each case: [label, base, head, the !! line wanted (or null: none of these lines)]
const longer = [
  ['a stamp taken off', tbl((t) => { withSucc(t); stampRow(t, OLD, iso(NOW - 2 * DAY)); }), tbl((t) => withSucc(t)),
    new RegExp('^!! key ' + OLD + ' cccccccc ea,unbound: taken longer -- accepted until no end \\(before: until ' + iso(NOW + 5 * DAY + 1).replace(/\./g, '\\.') + '\\)$')],
  ['a stamp moved later', tbl((t) => { withSucc(t); stampRow(t, OLD, iso(NOW - 2 * DAY)); }), tbl((t) => { withSucc(t); stampRow(t, OLD, iso(NOW - DAY)); }),
    /^!! key 2026112201 cccccccc ea,unbound: taken longer -- accepted until 2099-01-09T00:00:00\.001Z \(before: until 2099-01-08T00:00:00\.001Z\)$/],
  ['a revoke not in force moved later', tbl((t) => { t.keys[LIVE].pubInfo[hx('e')].revokedAt = iso(NOW + 3 * DAY); }), tbl((t) => { t.keys[LIVE].pubInfo[hx('e')].revokedAt = iso(NOW + 9 * DAY); }),
    /^!! key 2099010101 eeeeeeee ea,unbound: taken longer -- accepted until 2099-01-12T00:00:00\.000Z \(before: until 2099-01-06T00:00:00\.000Z\)$/],
  ['a stamp with a keepUntil 60 days out, in one push', tbl((t) => withSucc(t)), tbl((t) => { withSucc(t); stampRow(t, LIVE, iso(NOW - HOUR), { keepUntil: iso(NOW + 60 * DAY) }); }),
    /^!! key 2099010101 dddddddd ea,unbound: taken until 2099-03-04T00:00:00\.001Z, 53 days past its retire stamp and grace$/],
  ['a stamp with a keepUntil 20 days out: no line', tbl((t) => withSucc(t)), tbl((t) => { withSucc(t); stampRow(t, LIVE, iso(NOW - HOUR), { keepUntil: iso(NOW + 20 * DAY) }); }), null],
  ['a keepUntil moved from 20 to 60 days out (longer, and far)', tbl((t) => { withSucc(t); stampRow(t, LIVE, iso(NOW - HOUR), { keepUntil: iso(NOW + 20 * DAY) }); }), tbl((t) => { withSucc(t); stampRow(t, LIVE, iso(NOW - HOUR), { keepUntil: iso(NOW + 60 * DAY) }); }),
    /^!! key 2099010101 dddddddd ea,unbound: taken longer -- accepted until 2099-03-04T00:00:00\.001Z \(before: until 2099-01-23T00:00:00\.001Z\), 53 days past its retire stamp and grace$/],
];
for (const [label, b, h, want] of longer) {
  const r = pushOf(R0, b, h);
  const lines = (r.relative || []).filter((l) => /taken (longer|until)|past its retire stamp/.test(l));
  T('[1] ' + label + ': ' + (want ? 'the !! line says until when' : 'no such line') + ' (a digest)', tierOf(r) === 'digest' && (want ? lines.some((l) => want.test(l)) : lines.length === 0), tierOf(r) + ' ' + J(r.relative));
}
{
  // a keepUntil came in past the check with no retire stamp (the reader skips it); the stamp of a later push makes it take
  //   effect: the repair says so
  const b = tbl((t) => { withSucc(t); for (const p of t.keys[LIVE].pubs) t.keys[LIVE].pubInfo[p].keepUntil = '2999-01-01T00:00:00Z'; });
  const h = clone(b); stampRow(h, LIVE, iso(NOW - HOUR));
  const r = pushOf(R0, b, h);
  T('[1] the stamp on a keepUntil that came in past the check: a repair, and the screen says the keepUntil takes effect', tierOf(r) === 'digest' && has(r.effects, /^repair: base row 2099010101 fails the self-check \(key \w+: keepUntil without retiredAt/)
    && has(r.relative, /^!! repair of row 2099010101: this push makes the base's keepUntil of key dddddddd \("2999-01-01T00:00:00Z"\) take effect$/) && has(r.relative, /^!! key 2099010101 dddddddd ea,unbound: taken until 2999-01-01T00:00:00\.001Z, \d+ days past its retire stamp and grace$/), tierOf(r) + ' ' + J(r.relative) + J(r.effects));
}

console.log('-- [2] row names --');
{
  const msgs = (t) => DC.keysAbs(t, ctx).map((f) => f.msg);
  for (const [R, bad] of [['9999999999', true], ['4294967296', true], ['0026120801', true], ['4294967295', false], ['1000000000', false]]) {
    const t = tbl((x) => { x.keys[R] = row([hx('7'), hx('8')], 'ea', V8); });
    T('[2] the self-check: row name ' + R + (bad ? ' is no build number a record can carry' : ' is one'), has(msgs(t), new RegExp('^attest-keys\\.json ' + R + ': a row name is a 10-digit build number a record can carry')) === bad, J(msgs(t)));
  }
  let r = pushOf(R0, table(), tbl((t) => { t.keys['9999999999'] = row([hx('7'), hx('8')], 'ea', V8); }));
  T('[2] a new row named 9999999999 -> never', tierOf(r) === 'never' && has(r.errors, /9999999999: a row name is a 10-digit build number a record can carry/), tierOf(r) + ' ' + J(r.errors));
  const big = tbl((t) => { t.keys['9999999999'] = row([hx('7'), hx('8')], 'ea', V8); });
  r = pushOf(R0, big, table());
  T('[2] the same row, come in past the check, taken out -> a digest with its repair line', tierOf(r) === 'digest' && has(r.effects, /^repair: base row 9999999999 fails the self-check \(a row name is a 10-digit build number a record can carry/), tierOf(r) + ' ' + J(r.effects) + J(r.errors));
  const st = clone(big); stampRow(st, LIVE, iso(NOW - HOUR));
  r = pushOf(R0, big, st);
  T('[2] it is no successor: the stamp of the live row, that row its only larger one -> not routine (a digest)', tierOf(r) === 'digest' && has(r.notes, /no successor of channel ea/), tierOf(r) + ' ' + J(r.notes));
}

console.log('-- [3] a new row\'s elp below the highest registered --');
{
  let r = pushOf(R0, table(), tbl((t) => { t.keys['2099020101'] = row([hx('7'), hx('8')], 'ea', V8 - 1); }));
  T('[3] a new ea row with elp ' + (V8 - 1) + ' (the highest is ' + V8 + ') -> a digest; the screen says under which version its runs settle', V8 - 1 >= 7 && tierOf(r) === 'digest' && has(r.notes, /elp \d+ is below the highest registered elp/)
    && has(r.relative, new RegExp('^!! new row 2099020101: its endless runs settle under rules version ' + (V8 - 1) + ', the highest registered is ' + V8 + ' ')), tierOf(r) + ' ' + J(r.notes) + J(r.relative));
  r = pushOf(R0, table(), tbl((t) => { t.keys['2099020101'] = row([hx('7'), hx('8')], 'ea', V8); }));
  T('[3] the same row with the highest elp -> routine, no such line', tierOf(r) === 'routine' && !has(r.relative, /endless runs settle under/), tierOf(r) + ' ' + J(r.relative));
}

console.log('-- [4] versions between, merges, a key out of its home --');
const BETWEEN = /carries a version that is neither the base's nor the pushed one/;
const NEVER_RE = /^No trailer lets this through/;   // (the general note: the gate's override)
{
  const R = repo('between');
  const b0 = R.commit({ 'attest-keys.json': table() }, 'base');
  R.commit({ 'attest-keys.json': tbl((t) => withSucc(t)) }, 'a new row');
  const h = R.commit({ 'attest-keys.json': tbl((t) => { withSucc(t); t.keys['2099020301'] = row([hx('7'), hx('8')], 'ea', V8); }) }, 'another new row');
  let r = R.run(b0, h);
  T('[4] two data commits in one push -> never; the way given is one by one or squash; no word of the override', tierOf(r) === 'never' && has(r.errors, /push the commits one by one, or squash them$/) && !has(r.errors, NEVER_RE), J(r.errors));
  R.g('checkout', '-q', '--detach', b0);
  const h2 = R.commit({ 'attest-keys.json': tbl((t) => { delete t.keys[OLD]; }) }, 'a row taken out');
  R.g('checkout', '-q', '--detach', b0); R.commit({ 'attest-keys.json': tbl((t) => withSucc(t)) }, 'x');
  const h3 = R.commit({ 'attest-keys.json': tbl((t) => { delete t.keys[OLD]; }) }, 'and a row taken out');
  r = R.run(b0, h3);
  T('[4] with another finding beside it, the general note stays', tierOf(r) === 'never' && has(r.errors, BETWEEN) && has(r.errors, NEVER_RE), J(r.errors));
  void h2;
  // a merge whose sides both change the data: squash or rebase, not one by one
  R.g('checkout', '-q', '--detach', b0);
  const L = R.commit({ 'attest-keys.json': tbl((t) => withSucc(t)) }, 'line: a new row');
  R.g('checkout', '-q', '--detach', b0);
  const S = R.commit({ 'attest-keys.json': tbl((t) => { t.keys['2099020301'] = row([hx('7'), hx('8')], 'ea', V8); }) }, 'side: another new row');
  R.g('checkout', '-q', '--detach', L);
  try { R.g('merge', '-q', '--no-ff', '--no-commit', S); } catch (e) { /* the data conflicts: written below */ }
  fs.writeFileSync(path.join(R.dir, 'attest-keys.json'), J(tbl((t) => { withSucc(t); t.keys['2099020301'] = row([hx('7'), hx('8')], 'ea', V8); }), null, 2) + '\n');
  R.g('add', '-A'); R.g('commit', '-q', '-m', 'merge');
  const M = R.g('rev-parse', 'HEAD').trim();
  r = R.run(b0, M);
  T('[4] a merge whose sides both change the data -> never; the way given is squash or rebase, not one by one', tierOf(r) === 'never' && has(r.errors, /squash the push into one commit, or rebase it onto the base/) && !has(r.errors, /one by one/) && !has(r.errors, NEVER_RE), J(r.errors));
}
{
  // a merge that makes a version of its own (an evil merge: neither side changed the data), then a commit to the head
  const R = repo('evil');
  const b0 = R.commit({ 'attest-keys.json': table() }, 'base');
  const L = R.commit({ 'x.txt': '1' }, 'line: code');
  R.g('checkout', '-q', '--detach', b0);
  const S = R.commit({ 'y.txt': '1' }, 'side: code');
  R.g('checkout', '-q', '--detach', L);
  R.g('merge', '-q', '--no-ff', '--no-commit', S);
  fs.writeFileSync(path.join(R.dir, 'attest-keys.json'), J(tbl((t) => { t.keys['2099020301'] = row([hx('7'), hx('8')], 'ea', V8); }), null, 2) + '\n');
  R.g('add', '-A'); R.g('commit', '-q', '-m', 'merge with a version of its own');
  const M = R.g('rev-parse', 'HEAD').trim();
  const h = R.commit({ 'attest-keys.json': tbl((t) => withSucc(t)) }, 'the head');
  const r = R.run(b0, h);
  T('[4] a merge that makes a version of its own, then the head -> never, the merge named', tierOf(r) === 'never' && has(r.errors, new RegExp('commit ' + M.slice(0, 9) + ' of this push ' + BETWEEN.source.replace(/^carries/, 'carries'))), J(r.errors));
}
{
  // a key moved past the check out of its home into another row; then out of the table: never (it is no copy)
  const moved = tbl((t) => { t.keys[LIVE].pubs = [hx('d')]; delete t.keys[LIVE].pubInfo[hx('e')]; t.keys[OLD].pubs.push(hx('e')); t.keys[OLD].pubInfo[hx('e')] = { ch: 'ea', elp: 7 }; });
  const R = repo('moved');
  const b0 = R.commit({ 'attest-keys.json': table() }, 'base');
  const c1 = R.commit({ 'attest-keys.json': moved }, 'past the check: e moved into another row');
  const out = clone(moved); out.keys[OLD].pubs = [hx('c'), hx('a')]; delete out.keys[OLD].pubInfo[hx('e')];
  const c2 = R.commit({ 'attest-keys.json': out }, 'e out of the table');
  let r = R.run(c1, c2);
  T('[4] a key moved out of its home past the check, then out of the table -> never (no copy: its home no longer has it)', tierOf(r) === 'never' && has(r.errors, /2026112201 key eeeeeeee: leaves its row/) && !has(r.effects, /a copy/), tierOf(r) + ' ' + J(r.errors) + J(r.effects));
  R.g('checkout', '-q', '--detach', c1);
  const back = R.commit({ 'attest-keys.json': table() }, 'e back home');
  r = R.run(c1, back);
  T('[4] the way out: back into its home -> a digest, the copy named with its home', tierOf(r) === 'digest' && has(r.effects, /^repair: key eeeeeeee out of row 2026112201 \(a copy: the key is 2099010101's, and stays there\)$/), tierOf(r) + ' ' + J(r.effects));
  void b0;
}

console.log('-- [5] a new row with one key --');
{
  let r = pushOf(R0, table(), tbl((t) => { t.keys['2099020101'] = row([hx('7')], 'ea', V8); }));
  T('[5] a new row with one key -> routine, the note on the other platform\'s records', tierOf(r) === 'routine' && has(r.notes, /^new row 2099020101 has one key: from now on a record of build 2099020101 signed by any other key is rejected, not left waiting, until that key is added/), tierOf(r) + ' ' + J(r.notes));
  r = pushOf(R0, table(), tbl((t) => { t.keys['2099020101'] = row([hx('7'), hx('8')], 'ea', V8); }));
  T('[5] with two keys: no such note', tierOf(r) === 'routine' && !has(r.notes, /has one key/), J(r.notes));
  r = pushOf(R0, tbl((t) => { t.keys['2099020101'] = row([hx('7')], 'ea', V8); }), tbl((t) => { t.keys['2099020101'] = row([hx('7'), hx('8')], 'ea', V8); }));
  T('[5] its second key added later -> routine', tierOf(r) === 'routine', tierOf(r) + ' ' + J(r.notes));
}

console.log('-- [6] mutations --');
{
  const src = fs.readFileSync(path.join(ROOT, 'tools', 'data-check.js'), 'utf8');
  const mdir = fs.mkdtempSync(path.join(TMPROOT, 'mut-'));
  const unstamp = () => pushOf(R0, tbl((t) => { withSucc(t); stampRow(t, OLD, iso(NOW - 2 * DAY)); }), tbl((t) => withSucc(t)), M0);
  let M0 = null;
  const via = (f) => (M) => { M0 = M; try { return f(); } finally { M0 = null; } };
  const mutants = [
    ['no line for a cell taken longer', [["const isLonger = e1 !== null && e2 !== null && e2 > e1,", "const isLonger = false,"]],
      via(() => !has(unstamp().relative, /taken longer/))],
    ['no line for a cell taken far past its stamp', [["far = e2 !== null && rt !== null && e2 > rt + A.KEY_RETIRE_GRACE_MS + 30 * DAY + 1;", "far = false;"]],
      via(() => !has(pushOf(R0, tbl((t) => withSucc(t)), tbl((t) => { withSucc(t); stampRow(t, LIVE, iso(NOW - HOUR), { keepUntil: iso(NOW + 60 * DAY) }); }), M0).relative, /past its retire stamp/))],
    ['a row name is any 10 digits again', [["const buildName = (R) => /^[1-9][0-9]{9}$/.test(R) && Number(R) <= 4294967295;", "const buildName = (R) => /^[0-9]{10}$/.test(R);"]],
      via(() => tierOf(pushOf(R0, table(), tbl((t) => { t.keys['9999999999'] = row([hx('7'), hx('8')], 'ea', V8); }), M0)) === 'routine')],
    ['a successor of any name', [["const succ = Object.keys(KB).some((S) => S !== R && buildName(S) &&", "const succ = Object.keys(KB).some((S) => S !== R &&"]],
      via(() => { const big = tbl((t) => { t.keys['9999999999'] = row([hx('7'), hx('8')], 'ea', V8); }); const st = clone(big); stampRow(st, LIVE, iso(NOW - HOUR)); return tierOf(pushOf(R0, big, st, M0)) === 'routine'; })],
    ['a new row\'s elp below the highest is routine', [["if (i.ch === 'ea' && Number.isInteger(i.elp) && hi !== null && i.elp < hi) return fail(", "if (false) return fail("]],
      via(() => tierOf(pushOf(R0, table(), tbl((t) => { t.keys['2099020101'] = row([hx('7'), hx('8')], 'ea', V8 - 1); }), M0)) === 'routine')],
    ['the override note after a version between', [["if (errors.some((e) => !between.has(e))) errors.push(NEVER_NOTE);", "errors.push(NEVER_NOTE);"]],
      via(() => { const R = repo('m-between'); const b0 = R.commit({ 'attest-keys.json': table() }, 'base'); R.commit({ 'attest-keys.json': tbl((t) => withSucc(t)) }, 'a'); const h = R.commit({ 'attest-keys.json': tbl((t) => { withSucc(t); t.keys['2099020301'] = row([hx('7'), hx('8')], 'ea', V8); }) }, 'b'); return has(R.run(b0, h, M0).errors, NEVER_RE); })],
    ['a key out of a row that is not its home is a copy even when its home no longer has it (m04)', [["if (!homeInHead.length) return null;", "if (!homeInHead.length) return 'a copy';"]],
      via(() => { const R = repo('m04'); R.commit({ 'attest-keys.json': table() }, 'base'); const moved = tbl((t) => { t.keys[LIVE].pubs = [hx('d')]; delete t.keys[LIVE].pubInfo[hx('e')]; t.keys[OLD].pubs.push(hx('e')); t.keys[OLD].pubInfo[hx('e')] = { ch: 'ea', elp: 7 }; });
        const c1 = R.commit({ 'attest-keys.json': moved }, 'moved'); const out = clone(moved); out.keys[OLD].pubs = [hx('c'), hx('a')]; delete out.keys[OLD].pubInfo[hx('e')]; const c2 = R.commit({ 'attest-keys.json': out }, 'out'); return tierOf(R.run(c1, c2, M0)) !== 'never'; })],
    ['a merge\'s own version unseen (m46: the log without -m)', [["['log', '-m', '--full-history', '--raw', '--no-abbrev', '--format=C %H', base + '..' + opts.head", "['log', '--full-history', '--raw', '--no-abbrev', '--format=C %H', base + '..' + opts.head"]],
      via(() => { const R = repo('m46'); const b0 = R.commit({ 'attest-keys.json': table() }, 'base'); const L = R.commit({ 'x.txt': '1' }, 'l'); R.g('checkout', '-q', '--detach', b0); const S = R.commit({ 'y.txt': '1' }, 's'); R.g('checkout', '-q', '--detach', L); R.g('merge', '-q', '--no-ff', '--no-commit', S);
        fs.writeFileSync(path.join(R.dir, 'attest-keys.json'), J(tbl((t) => { t.keys['2099020301'] = row([hx('7'), hx('8')], 'ea', V8); }), null, 2) + '\n'); R.g('add', '-A'); R.g('commit', '-q', '-m', 'm');
        const h = R.commit({ 'attest-keys.json': tbl((t) => withSucc(t)) }, 'h'); return !has(R.run(b0, h, M0).errors, BETWEEN); })],
    ['no note on a new row with one key', [["notes.push(oneKeyNote(R));", "void oneKeyNote(R);"]],
      via(() => !has(pushOf(R0, table(), tbl((t) => { t.keys['2099020101'] = row([hx('7')], 'ea', V8); }), M0).notes, /has one key/))],
  ];
  try {
    mutants.forEach(([name, pairs, slips], n) => {
      let ms = src;
      const missing = pairs.filter(([from]) => ms.indexOf(from) < 0).map(([from]) => from.slice(0, 70));
      for (const [from, to] of pairs) ms = ms.split(from).join(to);
      const f = path.join(mdir, 'tools', 'm' + n + '.js');
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, ms);
      const a = once('[6] "' + name + '", the mutant', () => slips(require(f)) === true);
      const b = once('[6] "' + name + '", the tool', () => slips(DC) === true);
      const ok = a.value === true, orig = b.value === true;
      T('[6] mutation "' + name + '" -> the case slips through the mutant, not through the tool', !missing.length && !a.threw && !b.threw && ok && !orig, 'not found ' + J(missing) + ', mutant ' + ok + ', original ' + orig + (judged(a, b) ? ' -- ' + judged(a, b) : ''));
    });
  } finally { fs.rmSync(mdir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
}

console.log(failN ? '\n=== FAIL -- ' + failN + ' fail (data-check-edges) ===' : '\n=== PASS -- 0 fail (data-check-edges) ===');
process.exit(failN ? 1 : 0);
