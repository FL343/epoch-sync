'use strict';
// O1247 (2026-12-09, after review 7; coordinator 18:42 three): a base the job reads in part, whose change past the check
//   also took a key out of its row (or moved it to another row). The way out that only makes the unreadable spot normal
//   is refused (the key leaves its row against the last table the job could use -- not loosened); the refusal says the way
//   that lands: add the key back into its row with a revoke stamp, or move it back, in the same push as the repair. Each
//   of those is a digest.
//   [1] taken out (the reviewer's P4a): only the spot normal -> never, naming "add it back into row RA with a revoke stamp";
//       the spot normal and the key back with a revoke -> a digest.
//   [2] moved to RB (P4b): only the spot normal -> never, naming "move it back into row RA, out of row RB"; the spot normal
//       and the key moved back -> a digest; the key in both rows -> never.
//   [3] mutation: the hint taken out -> [1] and [2] red.
//   [4] (review 8): the dev key taken out of the dev row -> "add it back into the dev row" (no stamp: the dev row is not
//       sealed; with a stamp it stays never); a key moved into a row it is alone in -> also "take that row out whole"; a
//       row taken out whole -> "put the row back whole". Each way lands (a digest).
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const ROOT = path.join(__dirname, '..');
const TMPROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'data-check-takenout-'));
if (!process.env.RULES_CFG_FILE) process.env.RULES_CFG_FILE = path.join(TMPROOT, 'no-rules-cfg.json');   // never the live numbers (test/no-live-cfg.js)
const DC = require(path.join(ROOT, 'tools', 'data-check.js'));
const { once, judged } = require(path.join(__dirname, 'lib', 'once.js'));   // (a throw is run once more, never a verdict)
const PP = require(path.join(ROOT, 'points-plan.js'));
process.on('exit', () => { try { fs.rmSync(TMPROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch (e) { /* */ } });
let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + String(detail).slice(0, 1500) : '')); } };
const J = JSON.stringify, k = (c) => c.repeat(64), short = (id) => id.slice(0, 8);
const NOW = Date.parse('2026-12-10T12:00:00Z'), HOUR = 3600000, iso = (ms) => new Date(ms).toISOString();
const V = PP.ELP.VER;
const row = (ks, at) => ({ pubs: ks, sealed: true, at, pubInfo: ks.reduce((m, x) => (m[x] = { ch: 'ea', elp: V }, m), {}) });
const RA = '2026112001', RB = '2026112501';
const a1 = k('a'), a2 = k('b'), b1 = k('c'), b2 = k('d'), kd = k('9');
const T0 = () => ({ v: 1, keys: { [RA]: row([a1, a2], '2026-11-20T00:00:00.000Z'), [RB]: row([b1, b2], '2026-11-25T00:00:00.000Z'), dev: { pubs: [kd], sealed: false } } });
// the part the job cannot read: b2 revoked on 12-01, its retire stamp nested 100000 deep (read after the revoke, not before)
const part = (o) => { o.keys[RB].pubInfo[b2].revokedAt = '2026-12-01T00:00:00.000Z'; o.keys[RB].pubInfo[b2].retiredAt = '__DEEP__'; return o; };
const fixSpot = (o) => { o.keys[RB].pubInfo[b2].revokedAt = '2026-12-01T00:00:00.000Z'; delete o.keys[RB].pubInfo[b2].retiredAt; return o; };
const deep = (o) => (J(o, null, 2) + '\n').replace('"__DEEP__"', '['.repeat(100000) + ']'.repeat(100000));
const out = (o) => { o.keys[RA].pubs = [a2]; delete o.keys[RA].pubInfo[a1]; return o; };
const moved = (o) => { out(o); o.keys[RB].pubs.push(a1); o.keys[RB].pubInfo[a1] = { ch: 'ea', elp: V }; return o; };
const env0 = Object.assign({}, process.env, { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@x', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@x' });
const tierOf = (r) => (r.errors.length && !(r.tier === 'digest' && r.errors.length === 1 && r.needs.length) ? 'never' : r.tier);
const brief = (r) => J({ tier: tierOf(r), errors: r.errors.filter((e) => !/No trailer|approval/.test(e)).map((e) => e.slice(0, 200) + ' ... ' + e.slice(-240)).slice(0, 3) });
function cases(tool) {
  const D = tool || DC, res = {};
  for (const how of ['out', 'moved']) {
    const d = fs.mkdtempSync(path.join(TMPROOT, how + '-'));
    const git = (a) => cp.execFileSync('git', ['-C', d].concat(a), { env: env0, encoding: 'utf8', maxBuffer: 1 << 28 });
    git(['init', '-q']); git(['config', 'core.autocrlf', 'false']);
    const put = (text, msg) => { fs.writeFileSync(path.join(d, 'attest-keys.json'), typeof text === 'string' ? text : J(text, null, 2) + '\n'); git(['add', '-A']); git(['commit', '-q', '-m', msg]); return git(['rev-parse', 'HEAD']).trim(); };
    const chk = (b, h) => D.check({ root: d, code: ROOT, base: b, head: h, now: NOW });
    put(T0(), 'good');
    const take = how === 'out' ? out : moved;
    const p = put(deep(take(part(T0()))), 'past the check: a1 ' + (how === 'out' ? 'out of RA' : 'moved to RB') + ', b2 read in part');
    const r = {};
    r.only = chk(p, put(take(fixSpot(T0())), 'the spot made normal, the rest kept'));
    git(['reset', '-q', '--hard', p]);
    if (how === 'out') { const o = fixSpot(T0()); o.keys[RA].pubInfo[a1].revokedAt = iso(NOW - HOUR); r.way = chk(p, put(o, 'the spot made normal, a1 back into RA with a revoke stamp')); }
    else {
      r.way = chk(p, put(fixSpot(T0()), 'the spot made normal, a1 moved back into RA'));
      git(['reset', '-q', '--hard', p]);
      const o = moved(fixSpot(T0())); o.keys[RA].pubs = [a1, a2]; o.keys[RA].pubInfo[a1] = { ch: 'ea', elp: V };
      r.both = chk(p, put(o, 'the spot made normal, a1 in RA and in RB'));
    }
    res[how] = r;
    fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
  return res;
}
const HINT_OUT = 'add it back into row ' + RA + ' with a revoke stamp (revokedAt), in the same push as the repair';
const HINT_MOVED = 'move it back into row ' + RA + ', out of row ' + RB + ', in the same push as the repair';
const leaves = (r, hint) => r.errors.some((e) => e.indexOf(RA + ' key ' + short(a1) + ': leaves its row') >= 0 && e.indexOf(hint) >= 0);
const c = cases();
console.log('-- [1] the key taken out --');
T('[1] only the unreadable spot made normal: never -- a1 leaves RA, and the refusal says the way (add it back with a revoke stamp)', tierOf(c.out.only) === 'never' && leaves(c.out.only, HINT_OUT), brief(c.out.only));
T('[1] ... the refusal of the cell a1 rejects says it too', c.out.only.errors.some((e) => e.indexOf(RA + ' key ' + short(a1) + ' ea:') >= 0 && e.indexOf(HINT_OUT) >= 0), brief(c.out.only));
T('[1] the spot made normal and a1 back into RA with a revoke stamp: a digest', tierOf(c.out.way) === 'digest', brief(c.out.way));
console.log('-- [2] the key moved to another row --');
T('[2] only the unreadable spot made normal: never -- a1 leaves RA, and the refusal says the way (move it back, out of RB)', tierOf(c.moved.only) === 'never' && leaves(c.moved.only, HINT_MOVED), brief(c.moved.only));
T('[2] the spot made normal and a1 moved back into RA: a digest', tierOf(c.moved.way) === 'digest', brief(c.moved.way));
T('[2] the spot made normal and a1 in both rows: never (one key in two rows)', tierOf(c.moved.both) === 'never', brief(c.moved.both));

// [4] (review 8, coordinator 12-10 00:45: the hints three of the reviewer's cases got wrong or lacked) -- each: only the
//   spot made normal is refused and its refusal names the way; doing what it says lands
const NX = '2026120801', kd2 = k('8');
const partA = (o) => { o.keys[RA].pubInfo[a2].revokedAt = '2026-12-01T00:00:00.000Z'; o.keys[RA].pubInfo[a2].retiredAt = '__DEEP__'; return o; };
const fixA = (o) => { o.keys[RA].pubInfo[a2].revokedAt = '2026-12-01T00:00:00.000Z'; delete o.keys[RA].pubInfo[a2].retiredAt; return o; };
const T2 = () => { const o = T0(); o.keys.dev.pubs = [kd, kd2]; return o; };   // (a dev row of two keys)
function cases2(tool) {
  const D = tool || DC, res = {};
  const world = (name, good, bad) => {
    const d = fs.mkdtempSync(path.join(TMPROOT, name + '-'));
    const git = (a) => cp.execFileSync('git', ['-C', d].concat(a), { env: env0, encoding: 'utf8', maxBuffer: 1 << 28 });
    git(['init', '-q']); git(['config', 'core.autocrlf', 'false']);
    const put = (text, msg) => { fs.writeFileSync(path.join(d, 'attest-keys.json'), typeof text === 'string' ? text : J(text, null, 2) + '\n'); git(['add', '-A']); git(['commit', '-q', '-m', msg]); return git(['rev-parse', 'HEAD']).trim(); };
    put(good, 'good');
    const p = put(deep(bad), 'past the check');
    const chk = (o, msg) => { git(['reset', '-q', '--hard', p]); return D.check({ root: d, code: ROOT, base: p, head: put(o, msg), now: NOW }); };
    return { d, chk };
  };
  // the dev key taken out of the dev row (two keys), b2 read in part
  { const W = world('dev', T2(), (() => { const o = part(T2()); o.keys.dev.pubs = [kd]; return o; })());
    res.dev = { only: W.chk((() => { const o = fixSpot(T2()); o.keys.dev.pubs = [kd]; return o; })(), 'the spot made normal'),
      way: W.chk(fixSpot(T2()), 'the spot made normal, the dev key back (no stamp)'),
      stamped: W.chk((() => { const o = fixSpot(T2()); o.keys.dev.pubInfo = { [kd2]: { revokedAt: iso(NOW - HOUR) } }; return o; })(), 'the dev key back with a revoke stamp') };
    fs.rmSync(W.d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
  // a1 moved into a new row NX it is alone in, b2 read in part
  { const W = world('alone', T0(), (() => { const o = out(part(T0())); o.keys[NX] = row([a1], '2026-12-08T00:00:00.000Z'); return o; })());
    res.alone = { only: W.chk((() => { const o = out(fixSpot(T0())); o.keys[NX] = row([a1], '2026-12-08T00:00:00.000Z'); return o; })(), 'the spot made normal'),
      empty: W.chk((() => { const o = fixSpot(T0()); o.keys[NX] = { pubs: [], sealed: true, at: '2026-12-08T00:00:00.000Z', pubInfo: {} }; return o; })(), 'a1 moved back, NX left empty'),
      way: W.chk(fixSpot(T0()), 'a1 moved back, NX taken out whole') };
    fs.rmSync(W.d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
  // RB taken out whole, a2 (in RA) read in part
  { const W = world('row', T0(), (() => { const o = partA(T0()); delete o.keys[RB]; return o; })());
    res.row = { only: W.chk((() => { const o = fixA(T0()); delete o.keys[RB]; return o; })(), 'the spot made normal'),
      way: W.chk(fixA(T0()), 'the spot made normal, RB back whole') };
    fs.rmSync(W.d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
  return res;
}
const HINT_DEV = 'add it back into the dev row (no revoke stamp: the dev row is not sealed), in the same push as the repair';
const HINT_ALONE = 'move it back into row ' + RA + ', out of row ' + NX + ' (take row ' + NX + ' out whole: it has no other key), in the same push as the repair';
const HINT_ROW = 'put the row back whole (to stop taking its keys, revoke them), in the same push as the repair';
const c2 = cases2();
console.log('-- [4] the dev key, a key moved into a row it is alone in, a row taken out whole --');
T('[4] the dev key taken out: only the spot made normal is never, and the refusal says "add it back into the dev row" (no stamp)', tierOf(c2.dev.only) === 'never' && c2.dev.only.errors.some((e) => e.indexOf('dev key ' + short(kd2) + ': leaves its row') >= 0 && e.indexOf(HINT_DEV) >= 0), brief(c2.dev.only));
T('[4] ... doing that (the dev key back, no stamp) lands: a digest', tierOf(c2.dev.way) === 'digest', brief(c2.dev.way));
T('[4] ... the dev key back with a revoke stamp stays never (no stamp on a row that is not sealed)', tierOf(c2.dev.stamped) === 'never', brief(c2.dev.stamped));
T('[4] a1 moved into NX, alone there: only the spot made normal is never, and the refusal says to take NX out whole', tierOf(c2.alone.only) === 'never' && c2.alone.only.errors.some((e) => e.indexOf(RA + ' key ' + short(a1) + ': leaves its row') >= 0 && e.indexOf(HINT_ALONE) >= 0), brief(c2.alone.only));
T('[4] ... doing that (a1 back in RA, NX taken out whole) lands: a digest; NX left empty stays never', tierOf(c2.alone.way) === 'digest' && tierOf(c2.alone.empty) === 'never', brief(c2.alone.way) + ' / ' + brief(c2.alone.empty));
T('[4] RB taken out whole: only the spot made normal is never, and the refusal of the row says to put it back whole', tierOf(c2.row.only) === 'never' && c2.row.only.errors.some((e) => e.indexOf(RB + ': the row is removed') >= 0 && e.indexOf(HINT_ROW) >= 0), brief(c2.row.only));
T('[4] ... doing that (RB back whole) lands: a digest', tierOf(c2.row.way) === 'digest', brief(c2.row.way));
console.log('-- [3] mutation --');
{
  const src = fs.readFileSync(path.join(ROOT, 'tools', 'data-check.js'), 'utf8');
  const from = "    if (!KR || !isObj(KR) || identsOf(KR[R]).indexOf(id) >= 0) return '';";
  const mdir = fs.mkdtempSync(path.join(TMPROOT, 'mut-'));
  const f = path.join(mdir, 'tools', 'm0.js'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, src.split(from).join("    return '';"));
  const a = once('mutation "the hint taken out"', () => { const m = cases(require(f)); return !leaves(m.out.only, HINT_OUT) && !leaves(m.moved.only, HINT_MOVED) && tierOf(m.out.only) === 'never'; });
  const red = a.value === true;
  T('mutation "the hint taken out" -> [1] and [2] red (the refusal stays, the way is not said)', src.split(from).length === 2 && !a.threw && red, 'found ' + (src.split(from).length === 2) + ', red ' + red + (judged(a) ? ' -- ' + judged(a) : ''));
  fs.rmSync(mdir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
console.log(failN ? '\n=== FAIL -- ' + failN + ' fail (data-check-takenout) ===' : '\n=== PASS -- 0 fail (data-check-takenout) ===');
process.exit(failN ? 1 : 0);
