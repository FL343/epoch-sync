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
