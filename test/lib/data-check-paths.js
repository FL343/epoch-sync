'use strict';
// O1247 (2026-12-09, v7; coordinator 11:50 two-2): the full-path scan of tools/data-check.js, shared by
//   test/data-check-paths.js (the key table: the top and a build row), test/data-check-paths-keys.js (a key's fields, the dev
//   row) and test/data-check-paths-rules.js (the remote numbers). A table and a remote numbers file of the live shape (made up
//   here: no test reads the live files); every path -- one of each shape -- replaced by: nested 250 deep / 100000 deep
//   (lists around the good value) / a one-entry list around it / a number / an object / null. Each pushed: code only / a new
//   row elsewhere / a stamp elsewhere / back to the good file / as the head. Held:
//   - the tool never throws (a throw is "could not check": exit 2);
//   - the head is never (refused, or the self-check fails) -- unless the value is one the job and the real tools take as it
//     is (a whitelist, each with its reason);
//   - back to the good file is a digest or routine -- unless what the job took leaves that way (a whitelist, each with its
//     reason and its way out, which is pushed too and must land: routine or a digest);
//   - the three pushes beside the change have the tier the rule gives (review 7): a base the job cannot use at every point
//     -> never; else routine, but the stamp of the previous row is a digest when the live row is no clean successor (the
//     row, its pubs, sealed or pubInfo broken, or a key of it out of service); the remote numbers group -> routine (its
//     finding a preexisting note).
//   Two cells beyond the six shapes (review 7): a live key's revokedAt / retiredAt written as 7.
//   The paths: every path the live table has had on main (all 96 versions, 12-09: the whole file, v, keys, a build row and
//   its pubs / a pubs entry / sealed / at / pubInfo / a pubInfo entry / ch / elp / retiredAt / keepUntil / revokedAt, the
//   dev row and its pubs / a pubs entry / sealed), and every path tools/rules-cfg.js writes (rev, vals, a number, log, a
//   log entry and its rev / vals / until).
//   A whitelist entry that no case meets is red too (nothing stays listed for a case gone).
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const { once } = require('./once.js');   // (a throw is run once more, never a verdict)
const J = JSON.stringify;
const NOW = Date.parse('2099-01-03T00:00:00Z');
const HOUR = 3600000;
const iso = (ms) => new Date(ms).toISOString();
const hx = (c) => c.repeat(64);
const PREV = '2099010001', LIVE = '2099010101';
function kit(ROOT) {
  const PP = require(path.join(ROOT, 'points-plan.js'));
  const RC = require(path.join(ROOT, 'tools', 'rules-cfg.js'));
  const V = PP.ELP.VER;
  // the live shape: an old demo row stamped and revoked; an ea row stamped with a keepUntil; a playtest row; the previous live
  //   row (two keys, no stamp: the one a stamp elsewhere stamps); the live row; the dev row
  const table = () => ({ v: 1, keys: {
    '2026100101': { pubs: [hx('a')], sealed: true, at: '2026-10-01T00:00:00.000Z', pubInfo: { [hx('a')]: { ch: 'demo', retiredAt: '2026-10-02T00:00:00.000Z', revokedAt: '2026-10-09T00:00:00.000Z' } } },
    '2026111801': { pubs: [hx('b')], sealed: true, at: '2026-11-18T00:00:00.000Z', pubInfo: { [hx('b')]: { ch: 'ea', elp: 7, retiredAt: '2026-11-21T00:00:00.000Z', keepUntil: '2026-12-01T00:00:00.000Z' } } },
    '2026112001': { pubs: [hx('6')], sealed: true, at: '2026-11-20T00:00:00.000Z', pubInfo: { [hx('6')]: { ch: 'playtest' } } },
    [PREV]: { pubs: [hx('c'), hx('5')], sealed: true, at: '2099-01-01T00:00:00.000Z', pubInfo: { [hx('c')]: { ch: 'ea', elp: V }, [hx('5')]: { ch: 'ea', elp: V } } },
    [LIVE]: { pubs: [hx('d'), hx('e')], sealed: true, at: '2099-01-01T12:00:00.000Z', pubInfo: { [hx('d')]: { ch: 'ea', elp: V }, [hx('e')]: { ch: 'ea', elp: V } } },
    dev: { pubs: [hx('9')], sealed: false },
  } });
  const vals0 = () => { const o = {}; for (const k of PP.CFG_KEYS) o[k] = PP.DEFAULTS[k]; return o; };
  const K0 = PP.CFG_KEYS[0];
  const rules = () => JSON.parse(RC.render({ rev: 2, vals: vals0() }, [{ rev: 1, vals: Object.assign(vals0(), { [K0]: vals0()[K0] === 0.5 ? 0.4 : 0.5 }), until: '2099-01-01T00:00:00.000Z' }]));
  const PATHS = {
    rows: [['the whole file', []], ['v', ['v']], ['keys', ['keys']], ['a build row', ['keys', LIVE]], ['pubs', ['keys', LIVE, 'pubs']], ['a pubs entry', ['keys', LIVE, 'pubs', 0]],
      ['sealed', ['keys', LIVE, 'sealed']], ['at', ['keys', LIVE, 'at']], ['pubInfo', ['keys', LIVE, 'pubInfo']]],
    keys: [['a pubInfo entry', ['keys', LIVE, 'pubInfo', hx('d')]], ['ch', ['keys', LIVE, 'pubInfo', hx('d'), 'ch']], ['elp', ['keys', LIVE, 'pubInfo', hx('d'), 'elp']],
      ['retiredAt', ['keys', '2026111801', 'pubInfo', hx('b'), 'retiredAt']], ['keepUntil', ['keys', '2026111801', 'pubInfo', hx('b'), 'keepUntil']],
      ['revokedAt', ['keys', '2026100101', 'pubInfo', hx('a'), 'revokedAt']], ['the dev row', ['keys', 'dev']], ['the dev pubs', ['keys', 'dev', 'pubs']], ['a dev pubs entry', ['keys', 'dev', 'pubs', 0]], ['dev sealed', ['keys', 'dev', 'sealed']]],
    rules: [['rev', ['rev']], ['vals', ['vals']], ['a number in vals', ['vals', K0]], ['log', ['log']], ['a log entry', ['log', 0]],
      ['a log entry\'s rev', ['log', 0, 'rev']], ['a log entry\'s vals', ['log', 0, 'vals']], ['a log entry\'s until', ['log', 0, 'until']]],
  };
  // cells beyond the six shapes: a live key's revoke / retire stamp written as 7 (the job reads 7 as a time: the live row
  //   then has a key out of service, so it is no clean successor for the stamp of the previous row)
  const EXTRA = { keys: [['a live key\'s revokedAt', ['keys', LIVE, 'pubInfo', hx('d'), 'revokedAt'], ['a number'], true], ['a live key\'s retiredAt', ['keys', LIVE, 'pubInfo', hx('d'), 'retiredAt'], ['a number'], true]] };
  return { PP, RC, V, table, rules, PATHS, EXTRA };
}
const nest = (n, v) => '['.repeat(n) + J(v) + ']'.repeat(n);
const SHAPES = [['250 deep', (v) => nest(250, v)], ['100000 deep', (v) => nest(100000, v)], ['a one-entry list', (v) => J([v])], ['a number', () => '7'], ['an object', (v) => J({ x: v })], ['null', () => 'null']];
const get = (o, ks) => ks.reduce((x, k) => x[k], o);
const textWith = (obj, ks, shape) => { if (!ks.length) return shape(obj) + '\n'; const good = get(obj, ks); get(obj, ks.slice(0, -1))[ks[ks.length - 1]] = '__MARK__'; return (J(obj, null, 2) + '\n').replace('"__MARK__"', shape(good)); };
const env = Object.assign({}, process.env, { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@x', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@x' });
// group: 'rows' | 'keys' | 'rules'; DC: the tool module; only: [[label, shape]] (a subset: the in-file mutations); mutant:
//   a mutant tool whose throw is what the case tests (its rerun line says so) ->
//   [{ label, shape, out: { code, newRow, stamp, back, head } (each a tier, or 'THREW ...'), errors: { back, head }, usable, liveBroken }]
//   usable: the job can use the base at every point (tools/data-check.js jobReadFails is null) -- the remote numbers group:
//   always (its key table is the good one); liveBroken: the live row is no sound row (the row itself, its pubs, sealed or
//   pubInfo broken) -- the stamp of the previous row has no successor; one entry, its at or a key's field broken leaves it
//   a successor (it keeps a key the job uses)
function scan(ROOT, DC, group, tmp, only, mutant) {
  const K = kit(ROOT);
  const file = group === 'rules' ? 'rules' : 'keys';
  const goodK = J(K.table(), null, 2) + '\n', goodR = J(K.rules(), null, 2) + '\n';
  const run = (d, b, h) => { try { const r = runOnce(d, b, h); return { tier: r.errors.length && !(r.tier === 'digest' && r.errors.length === 1 && r.needs.length) ? 'never' : r.tier, errors: r.errors }; } catch (e) { return { tier: 'THREW ' + String(e && e.message).split('\n')[0].slice(0, 60), errors: [] }; } };
  const newRowObj = { pubs: [hx('7'), hx('8')], sealed: true, at: iso(NOW - HOUR), pubInfo: { [hx('7')]: { ch: 'ea', elp: K.V }, [hx('8')]: { ch: 'ea', elp: K.V } } };
  // (a check that throws is run once more and printed; a second throw is the THREW below)
  const runOnce = (d, b, h) => { const x = once((mutant ? '(a mutant: its throw is what the case tests) ' : '') + 'scan ' + group + ', a check (' + d.slice(-10) + ')', () => DC.check({ root: d, code: ROOT, base: b, head: h, now: NOW })); if (x.threw) throw new Error(x.threw[1]); return x.value; };
  const out = [];
  const A = require(path.join(ROOT, 'attest.js'));
  const cells = [];
  for (const [label, ks] of K.PATHS[group]) for (const [sname, shape] of SHAPES) cells.push([label, ks, sname, shape, false]);
  for (const [label, ks, names, keyOut] of (K.EXTRA[group] || [])) for (const [sname, shape] of SHAPES.filter(([n]) => names.indexOf(n) >= 0)) cells.push([label, ks, sname, shape, keyOut]);
  for (const [label, ks, sname, shape, keyOut] of cells) {
    if (only && !only.some(([l, s]) => l === label && s === sname)) continue;
    const d = fs.mkdtempSync(path.join(tmp, 'p-'));
    const git = (a) => cp.execFileSync('git', ['-C', d].concat(a), { env, encoding: 'utf8', maxBuffer: 1 << 28 });
    git(['init', '-q']); git(['config', 'core.autocrlf', 'false']);
    const put = (files, msg) => { for (const [k, v] of Object.entries(files)) fs.writeFileSync(path.join(d, k), v); git(['add', '-A']); git(['commit', '-q', '--allow-empty', '-m', msg]); return git(['rev-parse', 'HEAD']).trim(); };
    const badText = file === 'keys' ? textWith(K.table(), ks, shape) : textWith(K.rules(), ks, shape);
    const badFiles = file === 'keys' ? { 'attest-keys.json': badText } : { 'rules-cfg.json': badText };
    const c0 = put({ 'attest-keys.json': goodK, 'rules-cfg.json': goodR }, 'good');
    const c1 = put(badFiles, 'came in past the check');
    const o = {};
    o.code = run(d, c1, put({ 'x.txt': 'x' }, 'code only'));
    // a new row elsewhere / a stamp of the previous row: spliced into the text as written (the file is kept as it is)
    let nr = null, st = null;
    if (file === 'keys') {
      const KK = '"keys": {', i = badText.indexOf(KK);
      if (i >= 0) nr = { 'attest-keys.json': badText.slice(0, i + KK.length) + '\n    "2099020101": ' + J(newRowObj) + ',' + badText.slice(i + KK.length) };
      const re = (c) => new RegExp('("' + hx(c) + '": \\{\\s*"ch": "ea",\\s*"elp": ' + K.V + ')');
      if (re('c').test(badText) && re('5').test(badText)) st = { 'attest-keys.json': badText.replace(re('c'), '$1, "retiredAt": "' + iso(NOW - HOUR) + '"').replace(re('5'), '$1, "retiredAt": "' + iso(NOW - HOUR) + '"') };
    } else {
      const t = K.table(); t.keys['2099020101'] = newRowObj; nr = { 'attest-keys.json': J(t, null, 2) + '\n' };
      const s = K.table(); for (const p of s.keys[PREV].pubs) s.keys[PREV].pubInfo[p].retiredAt = iso(NOW - HOUR); st = { 'attest-keys.json': J(s, null, 2) + '\n' };
    }
    git(['reset', '-q', '--hard', c1]);
    o.newRow = nr ? run(d, c1, put(nr, 'a new row elsewhere')) : { tier: 'n/a' };
    git(['reset', '-q', '--hard', c1]);
    o.stamp = st ? run(d, c1, put(st, 'a stamp elsewhere')) : { tier: 'n/a' };
    git(['reset', '-q', '--hard', c1]);
    o.back = run(d, c1, put(file === 'keys' ? { 'attest-keys.json': goodK } : { 'rules-cfg.json': goodR }, 'back to the good file'));
    git(['reset', '-q', '--hard', c0]);
    o.head = run(d, c0, put(badFiles, 'as the head'));
    // a whitelisted "back is never": its way out, pushed from the same base
    const wl = BACK_NEVER_OK[file + '/' + label + '/' + sname];
    if (wl) { git(['reset', '-q', '--hard', c1]); o.exit = run(d, c1, put(wl.exit(K), 'the way out')); }
    const usable = file === 'rules' || DC.jobReadFails({ A, code: ROOT, tmp: d }, badText, NOW) === null;
    out.push({ label, shape: sname, out: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.tier])), errors: { back: o.back.errors || [], head: o.head.errors || [] }, usable, liveBroken: keyOut || (file === 'keys' && ks[1] === LIVE && (ks.length === 2 || (ks.length === 3 && ['pubs', 'sealed', 'pubInfo'].indexOf(ks[2]) >= 0))) });
    fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
  return out;
}
// the whitelists: values the job and the real tools take as they are (not a broken shape) -- each with its reason
const HEAD_OK = {
  'keys/elp/a number': 'elp 7 is an elp a package carries (ELP_MIN..ELP.VER): changing a live key\'s elp is an approved change, a digest whose screen says "another elp right now"',
};
//   (each with its way out, pushed from the same base: it must be routine or a digest -- no dead end)
const BACK_NEVER_OK = {
  'keys/revokedAt/a number': { why: 'the job reads 7 as a time (attest isoMs: Date.parse(String(7)) -- midnight of 2001-07-01 in UTC, the zone the job and the tool read in; in force long ago): going back to the later revoke moves a revoke in force later -- a revoke in force only ever moves earlier. The way out writes an earlier time (2001-06-30T00:00:00.000Z)',
    exit: (K) => { const t = K.table(); t.keys['2026100101'].pubInfo[hx('a')].revokedAt = '2001-06-30T00:00:00.000Z'; return { 'attest-keys.json': J(t, null, 2) + '\n' }; } },
  'keys/a live key\'s revokedAt/a number': { why: 'as the revokedAt above, on a key of the live row: 7 is midnight of 2001-07-01 in UTC, a revoke in force; going back to no revoke takes it off -- a revoke in force only ever moves earlier. The way out writes an earlier time (2001-06-30T00:00:00.000Z)',
    exit: (K) => { const t = K.table(); t.keys[LIVE].pubInfo[hx('d')].revokedAt = '2001-06-30T00:00:00.000Z'; return { 'attest-keys.json': J(t, null, 2) + '\n' }; } },
  'rules/rev/a number': { why: 'revision 7 is a revision the job takes: going back to revision 2 takes it down -- a revision only goes up (settled couch matches carry it). The way out is revision 8 with the good numbers and revision 7 in front of the log, as tools/rules-cfg.js writes a next revision (written by hand: its next writes nothing when no number changes)',
    exit: (K) => { const r = K.rules(); return { 'rules-cfg.json': K.RC.render({ rev: 8, vals: r.vals }, [{ rev: 7, vals: r.vals, until: iso(NOW - HOUR) }].concat(r.log)) }; } },
};
// one scan -> the failures of the three holds (and the whitelist entries no case met)
function judge(group, cases) {
  const file = group === 'rules' ? 'rules' : 'keys';
  const fails = [], met = new Set();
  for (const c of cases) {
    const id = file + '/' + c.label + '/' + c.shape;
    for (const [k, t] of Object.entries(c.out)) if (/^THREW/.test(t)) fails.push(id + ': ' + k + ' ' + t);
    if (c.out.head === 'routine' || c.out.head === 'digest') { if (HEAD_OK[id]) met.add(id); else fails.push(id + ': as the head ' + c.out.head + ' (only "never" for a broken shape)'); }
    if (BACK_NEVER_OK[id] && c.out.exit !== 'routine' && c.out.exit !== 'digest') fails.push(id + ': its way out is ' + c.out.exit + ' (a dead end: a whitelisted "back is never" needs a way out that lands)');
    // (the three pushes beside the change: a base the job cannot use at every point -> never; else routine, but a stamp whose
    //   successor row is the broken one -> a digest; the remote numbers file broken -> routine, its finding a preexisting note)
    const want = file === 'rules' ? { code: 'routine', newRow: 'routine', stamp: 'routine' } : !c.usable ? { code: 'never', newRow: 'never', stamp: 'never' } : { code: 'routine', newRow: 'routine', stamp: c.liveBroken ? 'digest' : 'routine' };
    for (const k of ['code', 'newRow', 'stamp']) if (c.out[k] !== 'n/a' && c.out[k] !== want[k]) fails.push(id + ': ' + k + ' ' + c.out[k] + ', expected ' + want[k]);
    if (c.out.back === 'never') { if (BACK_NEVER_OK[id]) met.add(id); else fails.push(id + ': back to the good file never -- ' + c.errors.back.filter((e) => !/^No trailer/.test(e)).slice(0, 2).join(' | ').slice(0, 200)); }
  }
  const stale = Object.keys(HEAD_OK).concat(Object.keys(BACK_NEVER_OK)).filter((id) => id.startsWith(file + '/') && !met.has(id) && cases.some((c) => id === file + '/' + c.label + '/' + c.shape));
  return { fails, stale, met: [...met] };
}
module.exports = { scan, judge, kit, SHAPES, HEAD_OK, BACK_NEVER_OK, NOW };
