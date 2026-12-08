'use strict';
// O1247 (2026-12-08, v5): tools/data-check.js -- the check of the two data files out of the code fingerprint (the key table,
//   the remote numbers; tools/code-hash.js DATA_JSON). Fixtures only, never the live files: a test that reads the live data
//   would bring back "bad data -> the next code proof red -> the reconcile stalls". The live files are checked by the tool
//   itself before every push to main and by data-check.yml on main ([8] keeps the rest of the suite off them too).
//   Two more files test the tool: test/data-check-chain.js (a judge that signs real records and runs them through the job's
//   own functions, over fixed and random chains of pushes) and test/data-check-verifiers.js (the seven verifiers of the job
//   give the outcome the tool works out).
//   [1] raw text: keys written twice
//   [2] the self-check of the key table (fields, pubs, junk keys, the dev row, channels, elp, time format) and the part of
//       the table each finding belongs to (a row, two rows, the top)
//   [3] the outcome model against the job's own functions: over a grid of stamp mixes x instants x the four readings, the
//       tool's outcome equals verifySoloRecord + soloSettleGate on a record signed by the key; segment edges are exact; the
//       recovery lane stays inert
//   [4] the key table, push by push on a throwaway git repo: each routine shape, what is not routine, what never passes,
//       the digest and its trailers, preexisting findings, repairs, the memory (history)
//   [5] the remote numbers: the real tool's writes, the revision, the log, the numbers a revision had, names the reader does
//       not know, repairs
//   [6] the command: --base required, no --now / --allow, --self-only, a tree / an empty value, a data file that cannot be
//       read, the readers taken from --head (and the base's own readers for "preexisting"), required as a module
//   [7] wiring: DATA_JSON = the two files; data-check.yml on every push to main, no concurrency, outside the settle path
//   [8] no test reads the live data files from the repo root, except the reviewed few (each with its reason)
//   [9] the job never reads a key row's `at` (the routine "at changed" relies on it); every code read of the two data files
//       goes through the readers the tool loads (attest.loadPubTable / validate.js loadRulesCfg)
//   [10] mutations of tools/data-check.js turn the matching case red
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
process.on('exit', () => { try { fs.rmSync(TMPROOT, { recursive: true, force: true }); } catch (e) { /* */ } });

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

console.log('-- [1] raw text --');
{
  T('[1] a key written twice is named with its path', J(DC.dupKeys('{"a":{"b":1,"b":2},"c":[{"d":1,"d":1}]}')) === J(['/a/b', '/c[0]/d']));
  T('[1] a clean text, a BOM, escaped quotes: nothing named', DC.dupKeys('﻿{"a":"x\\"y","b":{"a":1}}').length === 0);
  T('[1] empty objects and lists, nested lists, braces inside strings: nothing named', DC.dupKeys('{"a":{},"b":[],"c":[[{"d":1}],[]],"e":"}{][,\\"","f":[1, 2 ,3]}').length === 0);
  T('[1] a key twice inside a list item, after a BOM, after an empty object', J(DC.dupKeys('﻿{"z":{},"x":[{"a":1},{"a":1,"a":2}],"y":[],"y":1}')) === J(['/x[1]/a', '/y']));
  let deep = null; try { DC.dupKeys('['.repeat(300) + ']'.repeat(300)); } catch (e) { deep = e.message; }
  T('[1] nested deeper than 200 -> throws (the command: could not check)', /nested too deep/.test(String(deep)), String(deep));
  T('[1] a string value holding a brace or a space is read as one string (the key after it is still seen)', J(DC.dupKeys('{"a":"}","a":1}')) === J(['/a']) && J(DC.dupKeys('{"a":"x y","b":{"c":1,"c":2}}')) === J(['/b/c']));
}

console.log('-- [2] the self-check of the key table --');
{
  T('[2] the fixture table passes', msgs(table()).length === 0, J(msgs(table())));
  const bad = (name, f, re) => { const t = table(); f(t); const m = msgs(t); T('[2] ' + name, has(m, re), J(m)); };
  bad('a sealed key without ch', (t) => delete info(t, '2026112201', 'c').ch, /needs ch/);
  bad('an unknown channel', (t) => { info(t, '2026112201', 'c').ch = 'beta'; }, /needs ch/);
  bad('an ea key of 2026112202 or later without elp', (t) => delete info(t, '2099010101', 'd').elp, /needs elp/);
  { const t = table(); t.keys['2026112102'] = { pubs: [hx('6')], sealed: true, at: '2026-11-21T00:00:00Z', pubInfo: { [hx('6')]: { ch: 'ea' } } };
    T('[2] an ea key of a build before 2026112202 without elp: fine for the self-check (it settles under version 6)', !has(msgs(t), /needs elp/), J(msgs(t))); }
  bad('an elp newer than the reader', (t) => { info(t, '2099010101', 'd').elp = PP.ELP.VER + 1; }, /newer than this tree reads/);
  bad('an elp below 7', (t) => { info(t, '2099010101', 'd').elp = 6; }, /is not 7\.\./);
  bad('elp written as a string', (t) => { info(t, '2099010101', 'd').elp = '8'; }, /is not 7\.\./);
  bad('elp on a demo key', (t) => { info(t, '2026100101', 'a').elp = 7; }, /elp on a demo key/);
  bad('ch written as a list', (t) => { info(t, '2026112201', 'c').ch = ['ea']; }, /ch is an object or a list|needs ch/);
  bad('a typo\'d field', (t) => { info(t, '2026112201', 'c').retiredAT = '2099-01-01T00:00:00Z'; }, /unknown field "retiredAT"/);
  bad('a typo\'d row field', (t) => { t.keys['2026112201'].pub = []; }, /unknown field "pub"/);
  bad('an unknown top-level field', (t) => { t.extra = 1; }, /unknown top-level field/);
  bad('v not 1', (t) => { t.v = 2; }, /v is 2/);
  bad('a key in two rows', (t) => { t.keys['2026112201'].pubs.push(hx('d')); t.keys['2026112201'].pubInfo[hx('d')] = { ch: 'ea', elp: 7 }; }, /in row .* as well/);
  bad('no dev row', (t) => delete t.keys.dev, /dev row must be there/);
  bad('the dev row sealed', (t) => { t.keys.dev.sealed = true; }, /dev row must be there/);
  bad('a time without its zone', (t) => { info(t, '2026111801', 'b').retiredAt = '2026-11-21T00:00:00'; }, /not a time written/);
  bad('an all-0 key', (t) => { t.keys['2099020101'] = { pubs: [hx('0')], sealed: true, pubInfo: { [hx('0')]: { ch: 'ea', elp: PP.ELP.VER } } }; }, /all 0 \/ all f \/ the dev key/);
  bad('the dev key in a build row', (t) => { t.keys['2099020101'] = { pubs: [hx('9')], sealed: true, pubInfo: { [hx('9')]: { ch: 'ea', elp: PP.ELP.VER } } }; }, /all 0 \/ all f \/ the dev key|in row dev as well/);
  bad('a pub in capitals', (t) => { t.keys['2026112201'].pubs = [hx('C')]; t.keys['2026112201'].pubInfo = { [hx('C')]: { ch: 'ea', elp: 7 } }; }, /not 64 lowercase hex/);
  bad('a pub with 0x', (t) => { t.keys['2026112201'].pubs = ['0x' + hx('c')]; }, /not 64 lowercase hex/);
  bad('a pub with a tail', (t) => { t.keys['2026112201'].pubs = [hx('c') + 'ab']; }, /not 64 lowercase hex/);
  bad('an unsealed build row', (t) => { t.keys['2026112201'].sealed = false; }, /a build row is sealed/);
  bad('sealed written as a string', (t) => { t.keys['2026112201'].sealed = 'true'; }, /sealed must be true or false/);
  bad('a row name that is not a build number', (t) => { t.keys[' 2099020101'] = t.keys['2026112201']; delete t.keys['2026112201']; }, /10-digit build number/);
  bad('a row that is not an object', (t) => { t.keys['2099020101'] = []; }, /2099020101: not an object/);
  bad('pubs empty', (t) => { t.keys['2026112201'].pubs = []; }, /pubs must be a non-empty list/);
  bad('pubs written as an object', (t) => { t.keys['2026112201'].pubs = { a: hx('c') }; }, /pubs must be a non-empty list/);
  bad('the same pub twice in a row', (t) => { t.keys['2026112201'].pubs.push(hx('c')); }, /the same pub twice/);
  bad('pubInfo for a key not in pubs', (t) => { t.keys['2026112201'].pubInfo[hx('5')] = { ch: 'ea' }; }, /pubInfo for a key not in pubs/);
  T('[2] a table that is not an object / keys that are not an object / null', has(msgs([]), /not an object/) && has(msgs({ v: 1, keys: [] }), /keys is not an object/) && has(msgs(null), /not an object/));
  // each finding belongs to a part of the table (a push that leaves that part as it was may carry it as preexisting)
  { const t = table(); t.keys['2026112201'].sealed = 'yes'; t.extra = 1; t.keys['2026112201'].pubs.push(hx('d')); t.keys['2026112201'].pubInfo[hx('d')] = { ch: 'ea', elp: 7 };
    const f = DC.keysAbs(t, ctx);
    const u = (re) => J((f.find((x) => re.test(x.msg)) || {}).units);
    T('[2] the parts: a row\'s own finding = that row; a key in two rows = both rows; a top-level field = the top',
      u(/sealed must be/) === J(['row:2026112201']) && u(/as well/) === J(['row:2099010101', 'row:2026112201']) && u(/top-level/) === J(['top']), J(f)); }
  { const t = table(); t.keys['2099020101'] = { pubs: [hx('9')], sealed: true, pubInfo: { [hx('9')]: { ch: 'ea', elp: PP.ELP.VER } } };
    const f = DC.keysAbs(t, ctx).find((x) => /the dev key/.test(x.msg));
    T('[2] the dev key in a build row belongs to that row and to the dev row', !!f && J(f.units) === J(['row:2099020101', 'row:dev']), J(f)); }
  { const t = table();
    t.keys['2099020101'] = { pubs: [hx('7')], sealed: true, pubInfo: { [hx('7')]: { ch: 'ea', elp: 7 } } };
    T('[2] a note (never red): an ea key whose elp is below a smaller build\'s', DC.keysNotes(t).length === 1 && msgs(t).length === 0, J(DC.keysNotes(t))); }
}

console.log('-- [3] the outcome model = the job\'s own functions --');
{
  const PKCS8 = Buffer.from('302e020100300506032b657004220420', 'hex');
  const priv = crypto.createPrivateKey({ key: Buffer.concat([PKCS8, crypto.createHash('sha256').update('dc-test-model').digest()]), format: 'der', type: 'pkcs8' });
  const pub = crypto.createPublicKey(priv).export({ type: 'spki', format: 'der' }).slice(-32).toString('hex');
  const other = hx('7');
  const R = '2099010101';
  const SIDS = ['76561198000000001'].map((s) => { const b = BigInt(s); return [Number(b & 0xFFFFFFFFn) | 0, Number((b >> 32n) & 0xFFFFFFFFn) | 0]; })[0];
  const base = [0xB1, 3, 7, A.hash32('m1'), 77, 0, 1, 0, 1, 600, 5000, 0, SIDS[0], SIDS[1], 1, 6, 0, 0, 0, 0, Number(R) | 0, 3, 0, 0, 0];
  const sig = crypto.sign(null, A.toBytes(base), priv);
  const rec = base.slice(); for (let i = 0; i < 16; i++) rec.push(sig.readInt32LE(i * 4));
  const job = (ent, lane, t) => {
    const v = A.verifySoloRecord(rec, A.applyKeyPolicy(ent === undefined ? {} : { [R]: ent }, { channel: lane, nowMs: t }));
    const prod = A.soloSettleGate(v, {}), test = A.soloSettleGate(v, { allowDevKey: true });
    if (v.ok) return prod.settle ? 'accept(sealed,elp' + v.elp + ')' : test.settle ? 'accept(unsealed,elp' + v.elp + ')' : 'odd';
    return (v.pending ? 'pending(' : 'reject(') + v.reason + ')';
  };
  const S = [undefined, NOW - 10 * DAY, NOW - 3 * DAY, NOW + DAY];
  const KEEP = [undefined, NOW + 5 * DAY, NOW - 20 * DAY];
  const RV = [undefined, NOW - HOUR, NOW + 2 * DAY];
  const mixes = [];
  for (const rt of S) for (const keep of KEEP) for (const rv of RV) for (const ch of ['ea', 'demo', undefined]) for (const sealed of [true, false]) for (const mine of [true, false]) {
    const i = Object.assign({}, ch ? { ch } : {}, ch === 'ea' ? { elp: 8 } : {}, rt !== undefined ? { retiredAt: iso(rt) } : {}, keep !== undefined ? { keepUntil: iso(keep) } : {}, rv !== undefined ? { revokedAt: iso(rv) } : {});
    mixes.push({ pubs: [mine ? pub : other], sealed, pubInfo: { [mine ? pub : other]: i } });
  }
  mixes.push(undefined, { pubs: [], sealed: true }, { pubs: [other, pub], sealed: true, pubInfo: { [other]: { ch: 'ea', elp: 8 }, [pub]: { ch: 'ea', elp: 7 } } }, 'not a row', { pubs: 'x', sealed: true });
  let n = 0, off = 0; const first = [];
  const instants = [-8.64e15, NOW - 30 * DAY, NOW - 3 * DAY - 1, NOW - 3 * DAY + 1, NOW + 4 * DAY + 1, NOW, NOW + 5 * DAY + 1, NOW + 2 * DAY, NOW + 3 * DAY, NOW + 9 * DAY, 8.64e15];
  for (const ent of mixes) for (const lane of ['ea', 'playtest', 'demo', null]) for (const t of instants) {
    n++;
    const a = DC.outcomeAt(A, R, ent, pub, lane, t), b = job(ent, lane, t);
    if (a !== b) { off++; if (first.length < 3) first.push(J(ent) + ' ' + lane + ' ' + iso(Math.max(-8.64e15, Math.min(8.64e15, t))) + ': ' + a + ' / ' + b); }
  }
  T('[3] the tool\'s outcome = verifySoloRecord + soloSettleGate on a signed record, all ' + n + ' (row, reading, instant) cases (' + mixes.length + ' rows)', off === 0 && n > 2000, off + ' off: ' + first.join(' | '));
  // segment edges are exact: the outcome at an edge differs from the one a millisecond before
  let edges = 0, bad = 0;
  for (const ent of mixes.filter((x) => x && typeof x === 'object')) for (const c of DC.rowCells(A, R, ent, ent)) for (const [s, o] of c.after.slice(1)) {
    edges++;
    const lane = c.lane === 'unbound' ? null : c.lane;
    if (c.id === pub && (job(ent, lane, s) !== o || job(ent, lane, s - 1) === o)) bad++;
  }
  T('[3] every segment edge of ' + edges + ' is the first instant of its outcome', bad === 0 && edges > 50, String(bad));
  T('[3] the lines: one per (row, key, change), the readings that change alike on one line, the 64-hex key, segments with "from <time>"',
    (() => { const a = { pubs: [pub], sealed: true, pubInfo: { [pub]: { ch: 'ea', elp: 8 } } }, b = clone(a); b.pubInfo[pub].retiredAt = iso(NOW); const l = DC.keyLines(DC.rowCells(A, R, a, b));
      return l.length === 1 && l[0] === 'key ' + R + ' ' + pub + ' ea,unbound: accept(sealed,elp8) => accept(sealed,elp8); from ' + iso(NOW + 7 * DAY + 1) + ' pending(key-retired)'; })());
  // applyKeyPolicy's other input: the exempt rows (the recovery file recover-shards.json, retire stamps not applied), a reading
  //   the model does not have. The file is inert past its until (2026-10-09).
  const live = A.KEY_CHANNELS.filter((c) => V.loadRecover(path.join(ROOT, 'recover-shards.json'), c, Date.parse('2026-12-08T00:00:00Z')) !== null);
  T('[3] the recovery file (applyKeyPolicy\'s exempt rows) is inert from 2026-12-08 on, on every channel. If this is red: before the recovery file is used again, give data-check\'s model the exempt rows (no retire stamp applied to them) -- tools/data-check.js outcomeAt / rowCells, and test/data-check-chain.js',
    live.length === 0, J(live));
}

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

console.log('-- [4] the key table, push by push --');
{
  const Rp = repo('keys');
  const c0 = Rp.commit({ 'attest-keys.json': table() }, 'base');
  // routine shapes
  let p = push(Rp, c0, { 'attest-keys.json': tbl((t) => { t.keys['2099010201'] = { pubs: [hx('1'), hx('2')], sealed: true, at: iso(NOW), pubInfo: { [hx('1')]: { ch: 'ea', elp: PP.ELP.VER }, [hx('2')]: { ch: 'ea', elp: PP.ELP.VER } } }; }) });
  T('[4] routine: a new row (never seen, two ea keys with elp, sealed) -> no trailer', p.tier === 'routine' && !p.first && has(p.r.notes, /routine: new row 2099010201/), J(p.r));
  const c1 = p.c;
  p = push(Rp, c1, { 'attest-keys.json': tbl((t) => { t.keys['2099010201'] = { pubs: [hx('1'), hx('2'), hx('3')], sealed: true, at: iso(NOW), pubInfo: { [hx('1')]: { ch: 'ea', elp: PP.ELP.VER }, [hx('2')]: { ch: 'ea', elp: PP.ELP.VER }, [hx('3')]: { ch: 'ea', elp: PP.ELP.VER } } }; }) });
  T('[4] routine: a key added to a row with no stamp (its ch and elp)', p.tier === 'routine' && has(p.r.notes, /routine: key added 2099010201/), J(p.r));
  const c2 = p.c;
  const t2 = JSON.parse(Rp.g('show', c2 + ':attest-keys.json'));
  const stampAt = (rt) => { const t = clone(t2); for (const k of ['d', 'e']) t.keys['2099010101'].pubInfo[hx(k)].retiredAt = iso(rt); return t; };
  T('[4] routine: a retire stamp (both keys of the row) in the window, the head has a successor', push(Rp, c2, { 'attest-keys.json': stampAt(NOW - 2 * HOUR) }).tier === 'routine');
  Rp.g('reset', '-q', '--hard', c2);
  T('[4] routine: the window edges: push - 24 h and push + 1 h are in', push(Rp, c2, { 'attest-keys.json': stampAt(NOW - DAY) }).tier === 'routine' && (Rp.g('reset', '-q', '--hard', c2), push(Rp, c2, { 'attest-keys.json': stampAt(NOW + HOUR) }).tier === 'routine'));
  Rp.g('reset', '-q', '--hard', c2);
  p = push(Rp, c2, { 'attest-keys.json': stampAt(NOW - DAY - 1000) });
  T('[4] not routine: a stamp a second before push - 24 h (a digest; the reason named)', p.tier === 'digest' && has(p.first.notes, /not within push - 24 h/), J(p.first && p.first.notes));
  Rp.g('reset', '-q', '--hard', c2);
  p = push(Rp, c2, { 'attest-keys.json': stampAt(NOW + HOUR + 1000) });
  T('[4] not routine: a stamp a second after push + 1 h', p.tier === 'digest', J(p.first && p.first.notes));
  Rp.g('reset', '-q', '--hard', c2);
  T('[4] routine: a row\'s at changed', push(Rp, c2, { 'attest-keys.json': (() => { const t = clone(t2); t.keys['2026112201'].at = iso(NOW); return t; })() }).tier === 'routine');
  Rp.g('reset', '-q', '--hard', c2);
  T('[4] routine: two rows, each its own shape (a new row and an at)', push(Rp, c2, { 'attest-keys.json': (() => { const t = clone(t2); t.keys['2026112201'].at = iso(NOW); t.keys['2099010301'] = { pubs: [hx('4')], sealed: true, pubInfo: { [hx('4')]: { ch: 'demo' } } }; return t; })() }).tier === 'routine');
  Rp.g('reset', '-q', '--hard', c2);
  // not routine
  const dig = (label, f, re) => { Rp.g('reset', '-q', '--hard', c2); const t = clone(t2); f(t); const q = push(Rp, c2, { 'attest-keys.json': t }); T('[4] not routine (a digest): ' + label, q.tier === 'digest' && (!re || has((q.first || q.r).notes, re)), q.tier + ' ' + J((q.first || q.r).notes) + ' ' + J((q.first || q.r).errors).slice(0, 300)); return q; };
  dig('the at and a stamp of one row (D: two shapes in one row)', (t) => { t.keys['2099010101'].at = iso(NOW - 7 * DAY); for (const k of ['d', 'e']) t.keys['2099010101'].pubInfo[hx(k)].retiredAt = iso(NOW - 2 * HOUR); }, /not one of the routine shapes/);
  dig('the at and a retire stamp in the window of one row (only a key added takes the at along)', (t) => { t.keys['2099010101'].at = iso(NOW - HOUR); for (const k of ['d', 'e']) t.keys['2099010101'].pubInfo[hx(k)].retiredAt = iso(NOW - HOUR); }, /not one of the routine shapes/);
  { Rp.g('reset', '-q', '--hard', c2); const t = clone(t2); t.keys['2099010201'].at = iso(NOW - HOUR); t.keys['2099010201'].pubs.push(hx('5')); t.keys['2099010201'].pubInfo[hx('5')] = { ch: 'ea', elp: PP.ELP.VER };
    const q = push(Rp, c2, { 'attest-keys.json': t });
    T('[4] routine: a key added with the row\'s at changed in the same push (the release tool writes both; the only shape that takes the at along)', q.tier === 'routine' && has(q.r.notes, /routine: key added 2099010201$/), J(q.r.notes) + J(q.r.errors).slice(0, 300)); }
  { Rp.g('reset', '-q', '--hard', c2); const t = clone(t2); t.keys['2099010201'].at = iso(NOW - HOUR); t.keys['2099010201'].pubs.unshift(hx('5')); t.keys['2099010201'].pubInfo[hx('5')] = { ch: 'ea', elp: PP.ELP.VER };
    const q = push(Rp, c2, { 'attest-keys.json': t });
    T('[4] routine: the key added first in the list, as the release tool writes it (with the at)', q.tier === 'routine' && has(q.r.notes, /routine: key added 2099010201$/), J(q.r.notes) + J(q.r.errors).slice(0, 300)); }
  dig('a key added and the row\'s own keys put in another order', (t) => { const p = t.keys['2099010201'].pubs; t.keys['2099010201'].pubs = [p[2], hx('5'), p[0], p[1]]; t.keys['2099010201'].pubInfo[hx('5')] = { ch: 'ea', elp: PP.ELP.VER }; }, /not one of the routine shapes/);
  dig('a stamp on the newest row (no successor in the head)', (t) => { for (const k of ['1', '2', '3']) t.keys['2099010201'].pubInfo[hx(k)].retiredAt = iso(NOW - HOUR); }, /no successor/);
  dig('a stamp whose only successor carries a revoke', (t) => { t.keys['2099010201'].pubInfo[hx('1')].revokedAt = iso(NOW + 30 * DAY); for (const k of ['d', 'e']) t.keys['2099010101'].pubInfo[hx(k)].retiredAt = iso(NOW - HOUR); }, /not one of the routine shapes|no successor/);
  dig('a stamp and a revoke on the same key', (t) => { t.keys['2099010101'].pubInfo[hx('d')].retiredAt = iso(NOW - HOUR); t.keys['2099010101'].pubInfo[hx('d')].revokedAt = iso(NOW + DAY); }, /not only a retire stamp/);
  dig('a stamp and a relabel of the other key', (t) => { t.keys['2099010101'].pubInfo[hx('d')].retiredAt = iso(NOW - HOUR); t.keys['2099010101'].pubInfo[hx('e')].ch = 'demo'; delete t.keys['2099010101'].pubInfo[hx('e')].elp; }, /not only a retire stamp/);
  dig('a relabel (ea -> demo)', (t) => { t.keys['2026112201'].pubInfo[hx('c')] = { ch: 'demo' }; });
  dig('the rules version of a key (elp)', (t) => { t.keys['2099010101'].pubInfo[hx('d')].elp = 7; });
  dig('a new key that carries a revoke', (t) => { t.keys['2099010401'] = { pubs: [hx('4')], sealed: true, pubInfo: { [hx('4')]: { ch: 'ea', elp: PP.ELP.VER, revokedAt: iso(NOW + 9 * DAY) } } }; }, /carries a stamp/);
  dig('a new key that carries keepUntil', (t) => { t.keys['2099010401'] = { pubs: [hx('4')], sealed: true, pubInfo: { [hx('4')]: { ch: 'ea', elp: PP.ELP.VER, keepUntil: iso(NOW + 9 * DAY) } } }; }, /carries a stamp/);
  dig('a key added to a row with a stamp', (t) => { t.keys['2026111801'].pubs.push(hx('4')); t.keys['2026111801'].pubInfo[hx('4')] = { ch: 'ea' }; }, /row with a stamp/);
  dig('a key added to a row with a revoke', (t) => { t.keys['2026100101'].pubs.push(hx('4')); t.keys['2026100101'].pubInfo[hx('4')] = { ch: 'demo' }; }, /row with a stamp/);
  dig('a key added with another channel than its row', (t) => { t.keys['2099010201'].pubs.push(hx('4')); t.keys['2099010201'].pubInfo[hx('4')] = { ch: 'demo' }; }, /another ch \/ elp/);
  dig('a key added with another elp than its row', (t) => { t.keys['2099010201'].pubs.push(hx('4')); t.keys['2099010201'].pubInfo[hx('4')] = { ch: 'ea', elp: 7 }; }, /another ch \/ elp/);
  dig('a key added to the dev row', (t) => { t.keys.dev.pubs.push(hx('4')); }, /the dev row/);
  dig('a new ea row without elp (a build before 2026112202: the self-check takes it, the routine does not)', (t) => { t.keys['2026112103'] = { pubs: [hx('4')], sealed: true, pubInfo: { [hx('4')]: { ch: 'ea' } } }; }, /without elp/);
  dig('keepUntil on a stamped key', (t) => { t.keys['2026111801'].pubInfo[hx('b')].keepUntil = iso(NOW + 9 * DAY); });
  const pd = dig('a whole row without a stamp removed (it may be live)', (t) => { delete t.keys['2026112201']; }, /a row removed/);
  T('[4] ... the screen marks it (not in the digest)', has(pd.first.relative, /^!! row 2026112201 removed and none of its keys carries a retire stamp/), J(pd.first.relative));
  dig('a key added that carries keepUntil (a stamp the reader does not act on alone)', (t) => { t.keys['2099010201'].pubs.push(hx('4')); t.keys['2099010201'].pubInfo[hx('4')] = { ch: 'ea', elp: PP.ELP.VER, keepUntil: iso(NOW + 9 * DAY) }; }, /carries a stamp/);
  { // a key added to a row whose keys differ in their channel (a row that came in that way), the new key like the first one
    Rp.g('reset', '-q', '--hard', c2); const tm = clone(t2); tm.keys['2099010801'] = { pubs: [hx('1').slice(0, 62) + '88', hx('2').slice(0, 62) + '88'], sealed: true, pubInfo: { [hx('1').slice(0, 62) + '88']: { ch: 'ea', elp: PP.ELP.VER }, [hx('2').slice(0, 62) + '88']: { ch: 'demo' } } };
    const cm = Rp.commit({ 'attest-keys.json': tm }, 'a mixed row (not checked)');
    const tn = clone(tm); tn.keys['2099010801'].pubs.push(hx('3').slice(0, 62) + '88'); tn.keys['2099010801'].pubInfo[hx('3').slice(0, 62) + '88'] = { ch: 'ea', elp: PP.ELP.VER };
    const q = push(Rp, cm, { 'attest-keys.json': tn });
    T('[4] not routine (a digest): a key added to a row whose keys differ in ch / elp, the new key like the first', q.tier === 'digest' && has(q.first.notes, /whose keys differ in ch \/ elp/), J(q.first && q.first.notes)); }
  { // a retire stamp put on a key that carried one before (stamped, then the stamp taken off: both pushes on record)
    Rp.g('reset', '-q', '--hard', c2); const s1 = clone(t2); s1.keys['2099010101'].pubInfo[hx('d')].retiredAt = iso(NOW - 3 * DAY);
    const cs1 = Rp.commit({ 'attest-keys.json': s1 }, 'stamped (not checked)'); const s2 = clone(t2); const cs2 = Rp.commit({ 'attest-keys.json': s2 }, 'stamp taken off (not checked)');
    const s3 = clone(t2); s3.keys['2099010101'].pubInfo[hx('d')].retiredAt = iso(NOW - HOUR);
    const q = push(Rp, cs2, { 'attest-keys.json': s3 });
    T('[4] not routine (a digest): a retire stamp on a key stamped before (the history remembers it)', q.tier === 'digest' && has(q.first.notes, /was stamped before/) && !!cs1, J(q.first && q.first.notes)); }
  { // a retire stamp on a key whose revoke is in force: the stamp changes nothing -- not the routine outcome
    Rp.g('reset', '-q', '--hard', c2); const r1 = clone(t2); r1.keys['2099010101'].pubInfo[hx('e')].revokedAt = iso(NOW - DAY);
    const cr = Rp.commit({ 'attest-keys.json': r1 }, 'revoked (not checked)'); const r2 = clone(r1); r2.keys['2099010101'].pubInfo[hx('e')].retiredAt = iso(NOW - HOUR);
    const q = push(Rp, cr, { 'attest-keys.json': r2 });
    T('[4] not routine (a digest): a retire stamp that does not retire its key on its channel (the key is revoked already)', q.tier === 'digest' && has(q.first.notes, /does not retire it on its channel ea/), J(q.first && q.first.notes)); }
  // never
  const nev = (label, f, re, base, now) => { const b = base || c2; Rp.g('reset', '-q', '--hard', b); const t = JSON.parse(Rp.g('show', b + ':attest-keys.json')); f(t); const q = push(Rp, b, { 'attest-keys.json': t }, 'never', now); T('[4] never: ' + label, q.tier === 'never' && !q.first && has(q.r.errors, re) && q.r.errors.indexOf(DC.NEVER_NOTE) >= 0 && !q.r.needs.length, q.tier + ' ' + J(q.r.errors).slice(0, 400)); return q; };
  nev('a key that went live (a retire stamp) dropped', (t) => { delete t.keys['2026111801']; }, /went live \(a retire stamp in history\) and leaves its row/);
  // A: the stamp taken off first (a digest), then the key dropped: the history still knows it went live
  Rp.g('reset', '-q', '--hard', c2);
  const ta = clone(t2); delete ta.keys['2026111801'].pubInfo[hx('b')].retiredAt; delete ta.keys['2026111801'].pubInfo[hx('b')].keepUntil;
  const pa = push(Rp, c2, { 'attest-keys.json': ta }, 'unstamp');
  T('[4] A step 1: the stamp of a key that went live taken off -> a digest (lands with the person\'s yes)', pa.tier === 'digest', J(pa.r.errors));
  nev('A step 2: then that key dropped (the history remembers the stamp)', (t) => { delete t.keys['2026111801']; }, /went live \(a retire stamp in history\)/, pa.c);
  nev('B: one key of a row that stays dropped (its records would be rejected)', (t) => { t.keys['2099010101'].pubs = [hx('d')]; delete t.keys['2099010101'].pubInfo[hx('e')]; }, /reject\(bad-sig\) on the (production|test) board.*revoked \(and the right one added\)/);
  Rp.g('reset', '-q', '--hard', c2);
  { const t = clone(t2); t.keys['2099010101'].pubInfo[hx('e')].revokedAt = iso(NOW); t.keys['2099010101'].pubs.push(hx('6')); t.keys['2099010101'].pubInfo[hx('6')] = { ch: 'ea', elp: PP.ELP.VER };
    const q = push(Rp, c2, { 'attest-keys.json': t });
    T('[4] the fix for a key registered by mistake: revoke it and add the right one in one push -> a digest whose lines say so', q.tier === 'digest' && has(q.first.effects, new RegExp('^key 2099010101 ' + hx('e') + ' ea,unbound: accept\\(sealed,elp' + PP.ELP.VER + '\\) => accept\\(sealed,elp' + PP.ELP.VER + '\\); from ' + iso(NOW).replace(/[.]/g, '\\.') + ' pending\\(key-revoked\\)$')), J(q.first && q.first.effects)); }
  nev('a key moved to another row', (t) => { t.keys['2099010101'].pubs = [hx('d')]; delete t.keys['2099010101'].pubInfo[hx('e')]; t.keys['2099010201'].pubs.push(hx('e')); t.keys['2099010201'].pubInfo[hx('e')] = { ch: 'ea', elp: PP.ELP.VER }; }, /reject\(bad-sig\)/);
  // C: a revoke in force
  Rp.g('reset', '-q', '--hard', c2);
  const tc = clone(t2); tc.keys['2099010101'].pubInfo[hx('e')].revokedAt = iso(NOW - DAY);
  const cc = push(Rp, c2, { 'attest-keys.json': tc }).c;
  nev('C: a revoke in force moved later', (t) => { t.keys['2099010101'].pubInfo[hx('e')].revokedAt = '2999-01-01T00:00:00Z'; }, /revoke in force .* moved later or taken off/, cc);
  nev('a revoke in force taken off', (t) => { delete t.keys['2099010101'].pubInfo[hx('e')].revokedAt; }, /revoke in force/, cc);
  nev('a key whose revoke is in force dropped', (t) => { t.keys['2099010101'].pubs = [hx('d')]; delete t.keys['2099010101'].pubInfo[hx('e')]; }, /is revoked and leaves its row/, cc);
  Rp.g('reset', '-q', '--hard', cc);
  { const t = JSON.parse(Rp.g('show', cc + ':attest-keys.json')); t.keys['2099010101'].pubInfo[hx('e')].revokedAt = iso(NOW - 2 * DAY);
    T('[4] a revoke in force moved earlier -> a digest', push(Rp, cc, { 'attest-keys.json': t }).tier === 'digest'); }
  { Rp.g('reset', '-q', '--hard', c2); const t = clone(t2); t.keys['2099010101'].pubInfo[hx('e')].revokedAt = iso(NOW + DAY);
    const cf = push(Rp, c2, { 'attest-keys.json': t }).c; const t3 = JSON.parse(Rp.g('show', cf + ':attest-keys.json')); delete t3.keys['2099010101'].pubInfo[hx('e')].revokedAt;
    T('[4] a revoke not yet in force taken off -> a digest (not never)', push(Rp, cf, { 'attest-keys.json': t3 }).tier === 'digest'); }
  nev('a sealed row unsealed', (t) => { t.keys['2026112201'].sealed = false; }, /sealed true -> false|a build row is sealed/);
  nev('a pub written in capitals (the self-check)', (t) => { t.keys['2026112201'].pubs = [hx('C')]; t.keys['2026112201'].pubInfo = { [hx('C')]: { ch: 'ea', elp: 7 } }; }, /not 64 lowercase hex/);
  { Rp.g('reset', '-q', '--hard', c2); const text = Rp.g('show', c2 + ':attest-keys.json').replace('"2026112201": {', '"2026112201": {"pubs":["' + hx('4') + '"],"sealed":true},\n    "2026112201": {');
    const c = Rp.commit({ 'attest-keys.json': text }, 'dup'); const r = Rp.chk(c2, c);
    T('[4] never: a row written twice in the text (the self-check in the command)', r.tier === 'never' && has(r.errors, /key written twice in the text.*\/keys\/2026112201/), J(r.errors)); }
  // the digest and its trailers
  Rp.g('reset', '-q', '--hard', c2);
  const td = clone(t2); td.keys['2026111801'].pubInfo[hx('b')].keepUntil = iso(NOW + 9 * DAY);
  const cd = Rp.commit({ 'attest-keys.json': td }, 'keep');
  const rd = Rp.chk(c2, cd);
  T('[4] a digest: dc5-<16 hex>, the effect lines, the need named', rd.tier === 'digest' && /^dc5-[0-9a-f]{16}$/.test(rd.digest) && J(rd.needs) === J([rd.digest]) && rd.effects.length > 0 && has(rd.errors, /need the approval/), J(rd));
  const withMsg = (msg) => { Rp.g('reset', '-q', '--hard', c2); return Rp.commit({ 'attest-keys.json': td }, msg); };
  T('[4] the trailer in the trailer block -> ok', Rp.chk(c2, withMsg('keep\n\nData-check-allow: ' + rd.digest)).errors.length === 0);
  T('[4] the trailer in the middle of the body -> not read', Rp.chk(c2, withMsg('keep\n\nData-check-allow: ' + rd.digest + '\nmore text after it\n\nlast paragraph')).errors.length > 0);
  T('[4] a quoted / indented trailer -> not read', Rp.chk(c2, withMsg('keep\n\n> Data-check-allow: ' + rd.digest + '\n    Data-check-allow: ' + rd.digest)).errors.length > 0);
  { const r = Rp.chk(c2, withMsg('keep\n\nData-check-allow: dc5-0123456789abcdef'));
    T('[4] another digest -> red: it approves no change of this push (the one needed named)', has(r.errors, /approves no change of this push \(this push needs dc5-/), J(r.errors)); }
  T('[4] a trailer not in the form -> red', has(Rp.chk(c2, withMsg('keep\n\nData-check-allow: longer:2026111801')).errors, /not dc5-<16 hex>/));
  { const c = withMsg('keep\n\nData-check-allow: ' + rd.digest + '\nData-check-allow: dc5-0123456789abcdef');
    T('[4] the right digest and an unused one -> red (the unused one)', has(Rp.chk(c2, c).errors, /approves no change/)); }
  { Rp.g('reset', '-q', '--hard', c2); const c3 = Rp.commit({ 'attest-keys.json': td }, 'keep\n\nData-check-allow: ' + rd.digest); const c4 = Rp.commit({ 'x.txt': '1' }, 'more');
    T('[4] two commits in the push, the trailer on the first -> ok (the digest covers the push)', Rp.chk(c2, c4).errors.length === 0 && !!c3); }
  { Rp.g('reset', '-q', '--hard', c2); const t = clone(t2); t.keys['2026112201'].at = iso(NOW); const c = Rp.commit({ 'attest-keys.json': t }, 'at\n\nData-check-allow: ' + rd.digest);
    T('[4] a routine push with a trailer -> red (it needs none)', has(Rp.chk(c2, c).errors, /this push needs none/)); }
  { Rp.g('reset', '-q', '--hard', c2); const t = clone(t2); t.keys['2026112201'].at = iso(NOW); const cm = Rp.commit({ 'attest-keys.json': t }, 'someone else pushed'); const c = Rp.commit({ 'attest-keys.json': Object.assign(clone(td), { keys: Object.assign(clone(td).keys, { '2026112201': t.keys['2026112201'] }) }) }, 'keep\n\nData-check-allow: ' + rd.digest);
    T('[4] the base moved (someone pushed in between): the old approval is stale', has(Rp.chk(cm, c).errors, /approves no change/)); }
  { Rp.g('reset', '-q', '--hard', c2); const c = Rp.commit({ 'attest-keys.json': J(td) }, 'the same table written on one line');
    T('[4] the digest binds the bytes (the same effect written another way: another digest)', Rp.chk(c2, c).digest !== rd.digest && Rp.chk(c2, c).effects.join() === rd.effects.join()); }
  { Rp.g('reset', '-q', '--hard', c2); const t = clone(t2); t.keys['2099010201'].pubInfo[hx('1')].keepUntil = iso(NOW + DAY);
    const r = Rp.chk(c2, Rp.commit({ 'attest-keys.json': t }, 'no effect'));
    T('[4] a change the reader does not act on (keepUntil without a stamp): a digest with no key line, the raw path named', r.tier === 'digest' && r.effects.length === 0 && has(r.rawPaths, /keys\.2099010201\.pubInfo\./), J(r)); }
  { Rp.g('reset', '-q', '--hard', c2); const t = clone(t2); for (const k of ['d', 'e']) t.keys['2099010101'].pubInfo[hx(k)].retiredAt = iso(NOW - 7 * DAY + 2 * MIN); t.keys['2099010101'].at = iso(NOW - 7 * DAY);
    const r = Rp.chk(c2, Rp.commit({ 'attest-keys.json': t }, 'D'));
    T('[4] D on the screen: "!! ... pending(key-retired) starts in 3 min" (not in the digest)', r.tier === 'digest' && has(r.relative, /^!! key 2099010101 \w{8} ea: pending\(key-retired\) starts in 3 min$/) && !has(r.effects, /starts in/), J(r.relative)); }
  // preexisting
  Rp.g('reset', '-q', '--hard', c2);
  const tp = clone(t2); tp.keys['2026112201'].sealed = 'true';
  const cp0 = Rp.commit({ 'attest-keys.json': tp }, 'came in past the check');
  { const t = clone(tp); t.keys['2099010501'] = { pubs: [hx('5')], sealed: true, pubInfo: { [hx('5')]: { ch: 'ea', elp: PP.ELP.VER } } };
    const q = push(Rp, cp0, { 'attest-keys.json': t });
    T('[4] preexisting: a finding of a row this push leaves as it was -> a note; the unrelated new row stays routine', q.tier === 'routine' && has(q.r.preexisting, /^preexisting: attest-keys\.json 2026112201: sealed must be true or false/), J(q.r)); }
  Rp.g('reset', '-q', '--hard', cp0);
  { const t = clone(tp); t.keys['2026112201'].at = iso(NOW);
    const q = push(Rp, cp0, { 'attest-keys.json': t });
    T('[4] preexisting is not for a row this push touches: it must pass the self-check then', q.tier === 'never' && has(q.r.errors, /2026112201: sealed must be true or false/), J(q.r.errors)); }
  Rp.g('reset', '-q', '--hard', cp0);
  { const t = clone(tp); t.keys['2026112201'].sealed = true;
    const q = push(Rp, cp0, { 'attest-keys.json': t });
    T('[4] the way out: the row fixed -> a digest with the repair line (the sealed rule does not apply to a row the base cannot read)', q.tier === 'digest' && has(q.first.effects, /^repair: base row 2026112201 fails the self-check \(sealed must be true or false\)$/), J(q.first && q.first.effects)); }
  // repair: a base that does not parse
  Rp.g('reset', '-q', '--hard', c2);
  const cb = Rp.commit({ 'attest-keys.json': '{"v":1,"keys":' }, 'broken');
  { const q = push(Rp, cb, { 'attest-keys.json': t2 });
    T('[4] repair: a base that does not parse -> compared with the last version that does, a repair line, a digest', q.tier === 'digest' && has(q.first.effects, /^repair: base attest-keys\.json unreadable \(not JSON\), compared with [0-9a-f]{40}$/) && q.first.effects.length === 1, J(q.first && q.first.effects)); }
  // memory: a key that went live and is not in its row in the base
  Rp.g('reset', '-q', '--hard', c2);
  { const t = clone(t2); delete t.keys['2026111801']; const cx = Rp.commit({ 'attest-keys.json': t }, 'came in past the check');
    const t3 = clone(t); t3.keys['2099010601'] = { pubs: [hx('6')], sealed: true, pubInfo: { [hx('6')]: { ch: 'ea', elp: PP.ELP.VER } } };
    const q = push(Rp, cx, { 'attest-keys.json': t3 });
    T('[4] preexisting: a key that went live is not in its row in the base -> a note, the push routine', q.tier === 'routine' && has(q.r.preexisting, /key bbbbbbbb went live in row 2026111801 and is not in that row in the base/), J(q.r));
    Rp.g('reset', '-q', '--hard', cx);
    const t4 = clone(t); t4.keys['2026111801'] = t2.keys['2026111801'];
    T('[4] ... the way out (the key back with its stamp) -> a digest', push(Rp, cx, { 'attest-keys.json': t4 }).tier === 'digest'); }
  Rp.g('reset', '-q', '--hard', c2);
  { const t = clone(t2); delete t.keys['2099010201']; const cz = push(Rp, c2, { 'attest-keys.json': t }).c;   // (a row without a stamp dropped: a digest)
    const t5 = JSON.parse(Rp.g('show', cz + ':attest-keys.json')); t5.keys['2099010201'] = { pubs: [hx('8')], sealed: true, pubInfo: { [hx('8')]: { ch: 'ea', elp: PP.ELP.VER } } };
    const q5 = push(Rp, cz, { 'attest-keys.json': t5 });
    T('[4] not routine: a row name used before (dropped, then a row of that name again)', q5.tier === 'digest' && has(q5.first.notes, /a row name seen before/), J(q5.first && q5.first.notes));
    Rp.g('reset', '-q', '--hard', cz);
    const t6 = JSON.parse(Rp.g('show', cz + ':attest-keys.json')); t6.keys['2099010701'] = { pubs: [hx('1')], sealed: true, pubInfo: { [hx('1')]: { ch: 'ea', elp: PP.ELP.VER } } };
    const q6 = push(Rp, cz, { 'attest-keys.json': t6 });
    T('[4] not routine: a new row with a key seen before (in the dropped row)', q6.tier === 'digest' && has(q6.first.notes, /seen before/), J(q6.first && q6.first.notes)); }
  // the second lock (unit): a shape whose outcome is not the shape's
  { const a = { pubs: [hx('d')], sealed: true, pubInfo: { [hx('d')]: { ch: 'ea', elp: 8 } } }, b = clone(a); b.pubInfo[hx('d')].retiredAt = iso(NOW - 7 * DAY + MIN);
    const cells = DC.rowCells(A, '2099010101', a, b);
    const why = DC.effectLock(cells, new Map([['2099010101', { shape: 'retire stamp', keys: [DC.identOf(hx('d'))], ch: ['ea'] }]]), {}, NOW);
    T('[4] the second lock: a retire stamp whose key is held within 6 days of the push is not the routine outcome', why.length > 0, J(why));
    const b2 = clone(a); b2.pubInfo[hx('d')].retiredAt = iso(NOW);
    T('[4] the second lock: the routine retire passes it', DC.effectLock(DC.rowCells(A, '2099010101', a, b2), new Map([['2099010101', { shape: 'retire stamp', keys: [DC.identOf(hx('d'))], ch: ['ea'] }]]), {}, NOW).length === 0);
    T('[4] the second lock: a row with no shape that changes an outcome', DC.effectLock(cells, new Map(), {}, NOW).length > 0); }
  // memory against the history: a shallow clone cannot check; a blob-less clone reads the history in one batch
  { let e = null; const sh = path.join(TMPROOT, 'shallow'); cp.execFileSync('git', ['clone', '-q', '--depth', '2', 'file://' + Rp.dir.replace(/\\/g, '/'), sh], { stdio: 'ignore' });
    try { DC.check({ root: sh, code: ROOT, base: 'HEAD~1', head: 'HEAD', now: NOW }); } catch (x) { e = x.message; }
    T('[4] a shallow clone -> could not check (throws)', /shallow clone/.test(String(e)), String(e)); }
  { // the source serves filters (set before the clone: else git falls back to a full clone and nothing is tested)
    Rp.g('config', 'uploadpack.allowFilter', 'true'); Rp.g('config', 'uploadpack.allowAnySHA1InWant', 'true');
    { const tv = JSON.parse(Rp.g('show', 'HEAD:attest-keys.json')); for (let i = 0; i < 9; i++) { tv.keys['2026112201'].at = iso(NOW - (20 - i) * HOUR); Rp.commit({ 'attest-keys.json': tv }, 'at ' + i); } }
    const bl = path.join(TMPROOT, 'blobless'); cp.execFileSync('git', ['clone', '-q', '--filter=blob:none', '--no-checkout', 'file://' + Rp.dir.replace(/\\/g, '/'), bl], { stdio: 'ignore' });
    const head = Rp.g('rev-parse', 'HEAD').trim();
    const missing = () => cp.execFileSync('git', ['-C', bl, 'rev-list', '--objects', '--missing=print', '--all'], { encoding: 'utf8' }).split('\n').filter((l) => l[0] === '?').length;
    const before = missing(), versions = Rp.g('log', '--format=%H', head, '--', 'attest-keys.json').trim().split('\n').length;
    const trace = path.join(TMPROOT, 'blobless-trace.txt');
    let r = null, e = null;
    process.env.GIT_TRACE = trace;
    try { r = DC.check({ root: bl, code: ROOT, base: head + '~1', head, now: NOW }); } catch (x) { e = x.message; } finally { delete process.env.GIT_TRACE; }
    // (one "built-in: git ... fetch" line per fetch process; a lazy fetch of a missing object starts one such process each)
    const fetches = (fs.existsSync(trace) ? fs.readFileSync(trace, 'utf8') : '').split('\n').filter((l) => /trace: built-in: git( -c \S+)* fetch( |$)/.test(l)).length;
    T('[4] a blob-less clone (' + before + ' blobs missing, ' + versions + ' versions of the table): checked, the history fetched in a few batches, not blob by blob (' + fetches + ' fetches)',
      !e && r && before >= 8 && versions >= 8 && fetches >= 1 && fetches <= 6, String(e) + ' tier ' + (r && r.tier) + ' fetches ' + fetches); }
}

console.log('-- [5] the remote numbers --');
{
  const Rp = repo('rules');
  const c0 = Rp.commit({ 'attest-keys.json': table() }, 'base');
  const f = path.join(Rp.dir, 'rules-cfg.json');
  const set = (over, at) => { const r = RC.read(f); const nx = RC.next(r.cfg, r.log, over, iso(at === undefined ? NOW - MIN : at)); fs.writeFileSync(f, RC.render(nx.cfg, nx.log)); return fs.readFileSync(f, 'utf8'); };
  const k0 = PP.CFG_KEYS[0], k1 = PP.CFG_KEYS[1];
  const r1 = set({ [k0]: 0.5 });
  let p = push(Rp, c0, { 'rules-cfg.json': r1 });
  T('[5] the real tool\'s first set (no file -> revision 1): a digest; its lines name the numbers and the log entry', p.tier === 'digest' && has(p.first.effects, /^rules current: rev 0 \{.*\} => rev 1 \{.*"COUCH_SOLO_LOSS":0\.5/) && has(p.first.effects, /^rules log: \+ rev 0 \{.*\} until 2099-/), J(p.first && p.first.effects));
  const c1 = p.c;
  const r2 = set({ [k0]: 0.4 });
  p = push(Rp, c1, { 'rules-cfg.json': r2 });
  T('[5] the real tool\'s next set: a digest that lands', p.tier === 'digest');
  const c2 = p.c;
  const o2 = JSON.parse(r2);
  const nev = (label, text, re, base) => { const b = base || c2; Rp.g('reset', '-q', '--hard', b); const q = push(Rp, b, { 'rules-cfg.json': text }); T('[5] never: ' + label, q.tier === 'never' && has(q.r.errors, re), q.tier + ' ' + J(q.r.errors).slice(0, 400)); };
  nev('the same revision with other numbers', J(Object.assign(clone(o2), { vals: Object.assign({}, o2.vals, { [k1]: 0.3 }) })), /revision 2 kept with other numbers/);
  nev('the revision down (the old file back)', r1, /revision went down 2 -> 1/);
  nev('the file removed', null, /revision went down 2 -> 0 \(the file is gone\)/);
  nev('a revision skipped', RC.render({ rev: 4, vals: Object.assign({}, o2.vals, { [k1]: 0.3 }) }, [{ rev: 2, vals: o2.vals, until: iso(NOW) }].concat(o2.log)), /only the next revision \(3\)/);
  nev('H: a log entry for the next revision', J(Object.assign(clone(o2), { log: o2.log.concat([{ rev: 3, vals: Object.assign({}, o2.vals, { COUCH_LP_MULT: 0.1 }) }]) })), /the log changed at revision 2/);
  nev('a logged revision\'s numbers changed', J(Object.assign(clone(o2), { log: [Object.assign({}, o2.log[0], { vals: Object.assign({}, o2.log[0].vals, { [k1]: 0.2 }) })].concat(o2.log.slice(1)) })), /the log changed at revision 2/);
  const next3 = (log, until) => RC.render({ rev: 3, vals: Object.assign({}, o2.vals, { [k1]: 0.3 }) }, log || [{ rev: 2, vals: o2.vals, until: until || iso(NOW - MIN) }].concat(o2.log));
  nev('the next revision without the current numbers in its log', next3(o2.log), /is not the base's current numbers/);
  nev('the next revision with an extra entry in its log', next3([{ rev: 2, vals: o2.vals, until: iso(NOW - MIN) }].concat(o2.log, [{ rev: 0, vals: vals0() }])), /is not the base's current numbers/);
  nev('the next revision, its new entry until after push + 1 h', next3(null, iso(NOW + 2 * HOUR)), /until an ISO time, not after the push/);
  nev('the next revision, its new entry until not a time', next3(null, 'yesterday'), /until an ISO time/);
  Rp.g('reset', '-q', '--hard', c2);
  T('[5] the next revision written as the tool writes it (until = push - 1 min) -> a digest', push(Rp, c2, { 'rules-cfg.json': next3() }).tier === 'digest');
  nev('a name this tree\'s reader does not know', J(Object.assign(clone(o2), { vals: Object.assign({}, o2.vals, { COUCH_NEW_KNOB: 0.5 }) })), /names this tree's reader does not know: vals\.COUCH_NEW_KNOB/);
  nev('the self-check: not usable', '{"rev":2,"vals":{}}', /the job cannot use it/);
  // a revision that was in force with other numbers
  Rp.g('reset', '-q', '--hard', c2);
  const cdown = Rp.commit({ 'rules-cfg.json': r1 }, 'came in past the check: revision 2 -> 1');
  { const r = RC.read(f); const nx = RC.next(r.cfg, r.log, { [k1]: 0.25 }, iso(NOW - MIN));
    nev('the real tool writes revision 2 again with other numbers than it had', RC.render(nx.cfg, nx.log), /revision 2 was in force with other numbers/, cdown);
    Rp.g('reset', '-q', '--hard', cdown);
    const back = RC.render({ rev: 2, vals: o2.vals }, [{ rev: 1, vals: JSON.parse(r1).vals, until: iso(NOW - MIN) }].concat(JSON.parse(r1).log));
    T('[5] ... the way out: revision 2 written back with its numbers -> a digest', push(Rp, cdown, { 'rules-cfg.json': back }).tier === 'digest'); }
  // a base that fails the self-check
  Rp.g('reset', '-q', '--hard', c2);
  const stuffed = J(Object.assign(clone(o2), { log: o2.log.concat([{ rev: 3, vals: Object.assign({}, o2.vals, { COUCH_LP_MULT: 0.1 }) }]) }));
  const cs = Rp.commit({ 'rules-cfg.json': stuffed }, 'came in past the check: a log entry for revision 3');
  { const q = push(Rp, cs, { 'attest-keys.json': tbl((t) => { t.keys['2026112201'].at = iso(NOW); }) });
    T('[5] preexisting: the remote numbers file left as it was -> a note; a routine key push stays routine', q.tier === 'routine' && has(q.r.preexisting, /^preexisting: rules-cfg\.json: the log has revision 3 at or above/), J(q.r)); }
  Rp.g('reset', '-q', '--hard', cs);
  { const q = push(Rp, cs, { 'rules-cfg.json': r2 });
    T('[5] the way out (the entry taken out): a repair line, a digest', q.tier === 'digest' && has(q.first.effects, /^repair: base rules-cfg\.json fails the self-check \(the log has revision 3/), J(q.first && q.first.effects)); }
  Rp.g('reset', '-q', '--hard', cs);
  { const r = RC.read(f); const nx = RC.next(r.cfg, r.log, { [k1]: 0.25 }, iso(NOW - MIN));
    const q = push(Rp, cs, { 'rules-cfg.json': RC.render(nx.cfg, nx.log) });
    T('[5] ... the real tool over that file: its log still has revision 3 at revision 3 -> never (the entry has to come out by hand)', q.tier === 'never' && has(q.r.errors, /the log has revision 3 at or above the current revision 3|a revision twice/), J(q.r.errors)); }
  // the cap of the log
  { const Rq = repo('cap');
    const vals = (i) => Object.assign(vals0(), { [k0]: (i % 900) / 1000 + 0.05 });
    const log = []; for (let i = 125; i >= 0; i--) log.push(Object.assign({ rev: i, vals: i === 0 ? vals0() : vals(i) }, { until: iso(NOW - (200 - i) * MIN) }));
    const full = RC.render({ rev: 126, vals: vals(126) }, log);
    const cq = Rq.commit({ 'attest-keys.json': table(), 'rules-cfg.json': full }, 'full log');
    const nx = RC.next({ rev: 126, vals: vals(126) }, log, { [k1]: 0.5 }, iso(NOW - MIN));
    const q = push(Rq, cq, { 'rules-cfg.json': RC.render(nx.cfg, nx.log) });
    T('[5] the log at its cap (126): the oldest entry drops out as the tool writes it -> a digest, the line names it', q.tier === 'digest' && has(q.first.effects, /^rules log: - rev 0 /), J(q.r.errors) + J(q.first && q.first.effects)); }
}

console.log('-- [6] the command --');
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
{
  const { Rc, files, k0, k1, lowered } = CODEREPO;
  const Rp = Rc, c0 = k0;
  const io = () => { const out = [], err = []; return { out, err, io: { log: (x) => out.push(x), err: (x) => err.push(x) } }; };
  const run = (args) => { const o = io(); const status = DC.cli(['--root', Rp.dir].concat(args), o.io); return { status, out: o.out.join('\n'), err: o.err.join('\n') }; };
  T('[6] no --base -> exit 2 (a usage error, never "ok")', run(['--head', c0]).status === 2);
  T('[6] --base "" / --head "" -> exit 2', run(['--base', '', '--head', c0]).status === 2 && run(['--base', c0, '--head', '']).status === 2);
  T('[6] --base without a value -> exit 2', run(['--head', c0, '--base']).status === 2);
  T('[6] no --now (the push instant is the clock): --now -> exit 2', run(['--base', c0, '--head', c0, '--now', '2099-01-01T00:00:00Z']).status === 2);
  T('[6] no --allow (trailers only): --allow -> exit 2', run(['--base', c0, '--head', c0, '--allow', 'x']).status === 2);
  T('[6] --self-only takes no --base', run(['--self-only', '--base', c0]).status === 2);
  T('[6] --self-only: the self-check alone', run(['--self-only', '--head', c0]).status === 0);
  T('[6] an unknown rev / a tree as --head -> exit 2', run(['--base', c0, '--head', 'nosuchrev']).status === 2 && run(['--base', c0, '--head', c0 + '^{tree}']).status === 2);
  T('[6] --base all zeros: a new branch -> the self-check only', /new branch/.test(run(['--base', '0'.repeat(40), '--head', c0]).out));
  T('[6] --json', (() => { const r = run(['--base', c0, '--head', c0, '--json']); try { const j = JSON.parse(r.out); return r.status === 0 && j.tier === 'routine'; } catch (e) { return false; } })());
  { const rd = fs.mkdtempSync(path.join(TMPROOT, 'unreadable-')); fs.mkdirSync(path.join(rd, 'attest-keys.json')); cp.execFileSync('git', ['-C', rd, 'init', '-q']);
    const o = io(); const st = DC.cli(['--root', rd, '--self-only'], o.io);
    T('[6] a data file on disk that cannot be read -> exit 2 (not "missing")', st === 2 && /could not check/.test(o.err.join(' ')), st + o.out.join(' ') + o.err.join(' ')); }
  const r = cp.spawnSync(process.execPath, ['-e', 'require(process.argv[1]); console.log("loaded")', path.join(ROOT, 'tools', 'data-check.js')], { encoding: 'utf8', timeout: 60000 });
  T('[6] required as a module it runs nothing (the command only when run as one)', r.status === 0 && /loaded/.test(r.stdout), r.status + r.stdout + r.stderr);
  // the readers: from --head's tree, and the base's own for "preexisting"
  const pp = files['points-plan.js'];
  T('[6] (setup) the lowered reader differs', lowered !== pp);
  const rr = DC.check({ root: Rc.dir, base: k0, head: k1, now: NOW });
  T('[6] a push that changes only the readers and turns the live data bad -> red (not "preexisting": the base\'s own readers took it)', rr.errors.length > 0 && has(rr.errors, /newer than this tree reads/) && !has(rr.preexisting, /newer than this tree reads/), J(rr.errors).slice(0, 300) + J(rr.preexisting).slice(0, 200));
  T('[6] the readers come from --head\'s tree (the code there), not from the checkout running the tool', /the tree of/.test(rr.code));
  fs.writeFileSync(path.join(Rc.dir, 'points-plan.js'), pp);   // the disk says the old reader; --head says the lowered one
  T('[6] --head reads the commit\'s code, not the files on disk', DC.check({ root: Rc.dir, base: k0, head: k1, now: NOW }).errors.length > 0 && DC.check({ root: Rc.dir, base: k0, now: NOW }).errors.length === 0);
  fs.writeFileSync(path.join(Rc.dir, 'points-plan.js'), lowered);
  // the head, through the whole command path (the pins of the previous version)
  const R6 = repo('heads');
  const h0 = R6.commit({ 'x.txt': 'no data yet' }, 'a base with no history of the data files');
  const h1 = R6.commit({ 'attest-keys.json': table() }, 'the table comes in');
  { const r = R6.chk(h0, h1); T('[6] a base with no history of the files: every row new (not routine: the dev row), a digest -- checked, not thrown', r.tier === 'digest' && has(r.notes, /not in the base -- every row is new/), J(r.notes)); }
  for (const [name, text] of [['null', 'null'], ['0', '0'], ['false', 'false']]) {
    R6.g('reset', '-q', '--hard', h1); const c = R6.commit({ 'attest-keys.json': text }, 'table ' + name); const r = R6.chk(h1, c);
    T('[6] a key table written as ' + name + ' -> never: not an object (it parses, so it is checked)', r.tier === 'never' && has(r.errors, /^attest-keys\.json: not an object$/), J(r.errors));
  }
  R6.g('reset', '-q', '--hard', h1);
  { const c = R6.commit({ 'attest-keys.json': null }, 'no table'); const r = R6.chk(h1, c); T('[6] a head without the key table -> never: missing', r.tier === 'never' && has(r.errors, /^attest-keys\.json: missing$/), J(r.errors)); }
  R6.g('reset', '-q', '--hard', h1);
  { const c = R6.commit({ 'attest-keys.json': '{"v":1,"keys":' }, 'broken table'); const r = R6.chk(h1, c); T('[6] a head whose key table does not parse -> never: not JSON', r.tier === 'never' && has(r.errors, /^attest-keys\.json: not JSON/), J(r.errors)); }
  // the self-check alone (--self-only, or a new branch) names what it finds
  R6.g('reset', '-q', '--hard', h1);
  { const bad = table(); bad.v = 2; const c = R6.commit({ 'attest-keys.json': bad }, 'v 2');
    const r = DC.check({ root: R6.dir, code: ROOT, base: '0'.repeat(40), head: c, now: NOW });
    T('[6] a new branch (--base all zeros): the self-check names a bad head', r.errors.length > 0 && has(r.errors, /v is 2, not 1/), J(r.errors));
    const o = io(); const st = DC.cli(['--root', R6.dir, '--self-only'], o.io);
    T('[6] --self-only on the files on disk: the self-check names a bad table, exit 1', st === 1 && /v is 2, not 1/.test(o.out.join('\n')), st + ' ' + o.out.join(' | ').slice(0, 300) + o.err.join(' ')); }
  // a history blob that cannot be read -> could not check
  { const R7 = repo('lost'); const a0 = R7.commit({ 'attest-keys.json': table() }, 'v0'); const t = table(); t.keys['2026112201'].at = iso(NOW); const a1 = R7.commit({ 'attest-keys.json': t }, 'v1');
    const blob = R7.g('rev-parse', a0 + ':attest-keys.json').trim(); const t2 = clone(t); t2.keys['2026112201'].at = iso(NOW + MIN); const a2 = R7.commit({ 'attest-keys.json': t2 }, 'v2');
    const loose = path.join(R7.dir, '.git', 'objects', blob.slice(0, 2), blob.slice(2));
    let e = null;
    try { fs.rmSync(loose); DC.check({ root: R7.dir, code: ROOT, base: a1, head: a2, now: NOW }); } catch (x) { e = x.message; }
    T('[6] a history blob that cannot be read -> could not check (throws; the command exits 2)', /blob not readable/i.test(String(e)), String(e)); }
  // a base moved by a commit that does not touch the data (the 5-minute state commits; a rebase): the approval holds
  { const R8 = repo('moved'); const b0 = R8.commit({ 'attest-keys.json': table(), 'state.json': '{}' }, 'base');
    const t = table(); t.keys['2026111801'].pubInfo[hx('b')].keepUntil = iso(NOW + 9 * DAY);
    const p1 = R8.commit({ 'attest-keys.json': t }, 'keep'); const d = R8.chk(b0, p1).digest;
    R8.g('reset', '-q', '--hard', b0); const b1 = R8.commit({ 'state.json': '{"n":1}' }, 'a state commit lands first');
    const p2 = R8.commit({ 'attest-keys.json': t }, 'keep\n\nData-check-allow: ' + d);
    const r = R8.chk(b1, p2);
    T('[6] the base moved by a commit that does not touch the data: the same digest, the approval holds', r.errors.length === 0 && r.digest === d, J(r.errors));
    // the same push gives the same digest on every machine (the gate runs on Windows, the alert on Linux): pinned
    T('[6] the digest of a fixed push is the pinned one (the same on Windows and on Linux)', d === 'dc5-' + DIGEST_PIN, d); }
  // what the person reads: the command's text for a push that needs approval, and for one that never passes (the readers
  //   from --head's tree, the clock as the push instant)
  { const Rc2 = CODEREPO.Rc;
    Rc2.g('checkout', '-q', '--detach', CODEREPO.k0);
    const t = table(); t.keys['2026112201'].pubInfo[hx('c')].revokedAt = new Date(Date.now() + 2 * HOUR).toISOString();
    t.keys['2099010101'].pubInfo[hx('d')].keepUntil = '2099-06-01T00:00:00Z';
    const cd = Rc2.commit({ 'attest-keys.json': t }, 'revoke c in two hours');
    const o = io(); const st = DC.cli(['--root', Rc2.dir, '--base', CODEREPO.k0, '--head', cd], o.io); const out = o.out.join('\n');
    const dg = (/^Data-check-allow: (dc5-[0-9a-f]{16})$/m.exec(out) || [])[1];
    T('[6] the screen of a push that needs approval: the effect lines, the meaning from now with the !! mark, the raw paths, the trailer to write, exit 1',
      st === 1 && /^effects \(these lines are what a digest approves\):$/m.test(out) && new RegExp('^  key 2026112201 ' + hx('c') + ' ea,unbound: accept\\(sealed,elp7\\) => accept\\(sealed,elp7\\); from \\S+ pending\\(key-revoked\\)$', 'm').test(out)
      && /^relative to now \(not in the digest\):$/m.test(out) && /^  !! key 2026112201 c{8} ea: pending\(key-revoked\) starts in 2\.0 h$/m.test(out)
      && /^raw changes: .*attest-keys\.json keys\.2099010101\.pubInfo\.d{8}/m.test(out) && !!dg && /put that line in the trailer block/.test(out), out.slice(0, 1200));
    Rc2.g('checkout', '-q', '--detach', CODEREPO.k0);
    const ca = Rc2.commit({ 'attest-keys.json': t }, 'revoke c in two hours\n\nData-check-allow: ' + dg);
    const o2 = io(); const st2 = DC.cli(['--root', Rc2.dir, '--base', CODEREPO.k0, '--head', ca], o2.io);
    T('[6] ... with that line in the trailer block: exit 0, "ok (digest)"', st2 === 0 && /^data-check: ok \(digest\)$/m.test(o2.out.join('\n')), o2.out.join('\n').slice(-400));
    Rc2.g('checkout', '-q', '--detach', CODEREPO.k0);
    const tn = table(); delete tn.keys['2026111801'];
    const cn = Rc2.commit({ 'attest-keys.json': tn }, 'drop a row that went live');
    const o3 = io(); const st3 = DC.cli(['--root', Rc2.dir, '--base', CODEREPO.k0, '--head', cn], o3.io); const out3 = o3.out.join('\n');
    T('[6] the screen of a push that never passes: the finding, the sentence on the only way out, no trailer offered, exit 1',
      st3 === 1 && /^BAD  attest-keys\.json 2026111801 key b{8}: went live/m.test(out3) && out3.indexOf('BAD  ' + DC.NEVER_NOTE) >= 0 && !/^Data-check-allow:/m.test(out3), out3.slice(0, 800)); }
}

console.log('-- [7] wiring --');
{
  T('[7] DATA_JSON of tools/code-hash.js = exactly the two files checked here (the lists are not data: they stay code)', J(CH.DATA_JSON.slice().sort()) === J(['attest-keys.json', 'rules-cfg.json']));
  const src = fs.readFileSync(path.join(ROOT, 'tools', 'data-check.js'), 'utf8');
  T('[7] tools/data-check.js reads no list (lists/** are code, guarded by their own tests)', !/lists\//.test(src.replace(/^\s*\/\/.*$/gm, '')));
  T('[7] the readers the tool loads by path (for the push gate\'s "the tool and the data in one push" rule): attest.js, validate.js, points-plan.js, tools/rules-cfg.js',
    /'attest\.js'/.test(src) && /'validate\.js'/.test(src) && /'points-plan\.js'/.test(src) && /'tools', 'rules-cfg\.js'/.test(src));
  const wf = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'data-check.yml'), 'utf8');
  const onBlock = (wf.match(/\non:\n([\s\S]*?)\n[a-z]/) || [])[1] || '';
  T('[7] data-check.yml runs on every push to main: no paths filter', /push:\n\s+branches: \[main\]/.test(onBlock) && !/paths(-ignore)?:/.test(onBlock), onBlock);
  T('[7] data-check.yml has no concurrency group', !/\nconcurrency:/.test(wf) && !/^\s+concurrency:/m.test(wf));
  T('[7] data-check.yml: base = the commit before the push, head = the pushed one; no --allow, no --now', /node tools\/data-check\.js --base "\$\{\{ github\.event\.before \}\}" --head "\$\{\{ github\.sha \}\}"/.test(wf) && !/--allow|--now/.test(wf));
  T('[7] data-check.yml: full history without blobs (memory + trailers reachable), read-only, no secret, no push',
    /filter: blob:none/.test(wf) && /fetch-depth: 0/.test(wf) && /permissions:\n  contents: read\n/.test(wf) && !/secrets\./.test(wf) && !/git (push|add|commit)/.test(wf));
  T('[7] data-check.yml has no step named run / test (the fallback layers and the test-step pins key on those names)', !/- name: (run|test)\s*\n/.test(wf));
  const vy = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'validate.yml'), 'utf8');
  T('[7] outside the settle path: validate.yml does not call it', !/data-check/.test(vy));
  const rm = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  T('[7] README: the data files, the three tiers and the digest trailer', /Data-check-allow: dc5-/.test(rm) && /routine/.test(rm) && /never/.test(rm));
}

console.log('-- [8] no test reads the live data files from the repo root --');
// The two data files are out of the code fingerprint: a test that reads them gets proved only on the next code push, with
//   whatever the data is by then -- a legal data change would turn that proof red (the stall the data left the fingerprint
//   for). The few left read the live file only in a way legal data can never break (each says why).
const ROOT_READ = /(?:require\('path'\)|path)\.(?:join|resolve)\(\s*(?:H\.ROOT|ROOT|__dirname\s*,\s*'\.\.'|path\.dirname\(\s*(?:H\.)?VALIDATE\s*\))\s*,\s*'(attest-keys\.json|rules-cfg\.json)'/g;
const LIVE_READS = {
  'test/attest.js|attest-keys.json': [1, 'loads the live table and checks the dev row is there and unsealed -- data-check enforces the same'],
  'test/bot-key-wait.js|attest-keys.json': [1, 'takes the live table as a base and adds its 2099 test keys -- it only needs the table to parse'],
  'test/recover-shards.js|attest-keys.json': [1, 'C: the four keys recover-shards.json names carry retire and revoke stamps, so data-check never lets them go; C also reads their own at -- dead October demo builds'],
  'test/guest-seat-settle.js|rules-cfg.json': [2, '[8] the live rules-cfg.json is usable -- the same reader as data-check\'s self-check'],
};
function liveReads(s) { return Array.from(String(s).matchAll(ROOT_READ), (m) => m[1]); }
{
  const self = path.basename(__filename);
  const files = fs.readdirSync(__dirname).filter((f) => f.endsWith('.js') && f !== self).map((f) => 'test/' + f)
    .concat(fs.readdirSync(path.join(__dirname, 'lib')).filter((f) => f.endsWith('.js')).map((f) => 'test/lib/' + f));
  const found = {};
  for (const f of files) for (const d of liveReads(fs.readFileSync(path.join(ROOT, f), 'utf8'))) found[f + '|' + d] = (found[f + '|' + d] || 0) + 1;
  const unlisted = Object.keys(found).filter((k) => !LIVE_READS[k] || found[k] > LIVE_READS[k][0]).map((k) => k + ' x' + found[k]);
  const stale = Object.keys(LIVE_READS).filter((k) => (found[k] || 0) < LIVE_READS[k][0]).map((k) => k + ' x' + (found[k] || 0));
  T('[8] no test reads a live data file from the repo root beyond the reviewed list (' + files.length + ' files scanned)', unlisted.length === 0, unlisted.join(' '));
  T('[8] every entry of the reviewed list still reads what it says', stale.length === 0, stale.join(' '));
  // (the examples are put together at run time: written out whole they would read as made-up root paths to test/root-listing.js [3])
  const UP = "__dirname, '" + "..'";
  const q = (fn, root, rest) => fn + '(' + root + ', ' + rest.map((x) => "'" + x + "'").join(', ') + ')';
  T('[8] the scan sees each way of naming the repo root', [q('path.join', 'ROOT', ['attest-keys.json']), q('path.join', 'H.ROOT', ['rules-cfg.json']), q('path.join', UP, ['rules-cfg.json']),
    q("require('path').join", UP, ['attest-keys.json']), q('path.resolve', 'path.dirname(H.VALIDATE)', ['attest-keys.json']), q('path.join', 'path.dirname(VALIDATE)', ['rules-cfg.json'])].every((s) => liveReads(s).length === 1));
  T('[8] ... and not a temp copy or a fixture', ["path.join(TREE, 'attest-keys.json')", "path.join(tmp, 'rules-cfg.json')", "path.join(__dirname, 'fixtures', 'attest-keys.json')"].every((s) => liveReads(s).length === 0));
}

console.log('-- [9] the job never reads a key row\'s at; the data files only through the readers the tool loads --');
function atReads(src) { return Array.from(String(src).replace(/\/\/.*$/gm, '').matchAll(/([A-Za-z_$][\w$]*|[\])])\s*(?:\??\.at\b|\[\s*['"]at['"]\s*\])/g), (m) => m[1]).filter((v) => v !== 'loc' && v !== 'f'); }
{
  const as = fs.readFileSync(path.join(ROOT, 'attest.js'), 'utf8'), vs = fs.readFileSync(path.join(ROOT, 'validate.js'), 'utf8');
  T('[9] attest.js reads .at only on its record locators (loc / f)', atReads(as).length === 0, J(atReads(as)));
  const vcode = vs.replace(/\/\/.*$/gm, '');
  T('[9] validate.js reads attest-keys.json only through loadJobPubTable (one place) and never names pubInfo',
    (vcode.match(/attest-keys\.json/g) || []).length === 1 && /function loadJobPubTable[\s\S]{0,400}attest-keys\.json/.test(vcode) && !/pubInfo/.test(vcode));
  T('[9] the scan sees a new read of a row\'s at (mutation)', atReads('const t = ent.at;').length === 1 && atReads('const t = keys[row].at;').length === 1 && atReads('rowOf(k).at').length === 1 && atReads("loc.at + f.at + x['at']").length === 1);
  const t1 = table(), t2 = clone(t1);
  for (const r of Object.keys(t2.keys)) t2.keys[r].at = '2001-01-01T00:00:00Z';
  const pol = (t) => J(A.applyKeyPolicy(t.keys, { channel: 'ea', nowMs: NOW }), (k, v) => (k === 'at' ? undefined : v));
  T('[9] attest.applyKeyPolicy: the same verdicts with every at changed', pol(t1) === pol(t2));
  const RL = require(path.join(__dirname, 'root-listing.js'));
  const codeFiles = [];
  for (const n of RL.rootEntries(ROOT)) {
    if (/^(test|node_modules|\.git|lists)$/.test(n)) continue;
    const p = path.join(ROOT, n);
    if (fs.statSync(p).isDirectory()) { for (const m of fs.readdirSync(p)) if (m.endsWith('.js') && !RL.isScratch(m)) codeFiles.push(n + '/' + m); } else if (n.endsWith('.js') && !RL.isScratch(n)) codeFiles.push(n);
  }
  const reads = (re, own) => { const bad = []; for (const f of codeFiles) { if (own.indexOf(f) >= 0) continue; fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').forEach((l, i) => { const c = l.replace(/\/\/.*$/, ''); if (re.test(c)) bad.push(f + ':' + (i + 1) + ' ' + c.trim().slice(0, 80)); }); } return bad; };
  const SELF = ['tools/data-check.js', 'tools/code-hash.js'];
  const kb = reads(/attest-keys\.json/, SELF.concat(['attest.js'])).filter((x) => !/loadPubTable\(/.test(x));
  T('[9] every code read of attest-keys.json goes through attest.loadPubTable (' + codeFiles.length + ' code files scanned)', kb.length === 0 && codeFiles.length > 30, kb.join(' | '));
  const rb = reads(/rules-cfg\.json/, SELF.concat(['tools/rules-cfg.js', 'tools/run-tests.js'])).filter((x) => !/^validate\.js:\d+ const RULES_CFG_FILE = /.test(x));
  T('[9] every code read of rules-cfg.json is validate.js RULES_CFG_FILE (read by loadRulesCfg) or tools/rules-cfg.js', rb.length === 0, rb.join(' | '));
  const readers = ['seedcap.js', 'audit.js', 'campaign.js', 'campaign-endless.js', 'campaign-story.js', 'rfduo.js'];
  const off = readers.filter((f) => { const s = fs.readFileSync(path.join(ROOT, f), 'utf8'); return atReads(s).length > 0 || /pubInfo/.test(s.replace(/\/\/.*$/gm, '')); });
  T('[9] the other files that take key rows (' + readers.join(' / ') + ') never read at or pubInfo', off.length === 0, off.join(' '));
  T('[9] the reader scan sees a direct read (mutation)', reads(/attest-keys\.json/, []).some((x) => /^attest\.js:/.test(x) && !/loadPubTable\(/.test(x)));
}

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
  const lands = (M, base, files, now) => { W.g('reset', '-q', '--hard', base); const c = W.commit(files, 'x'); let r; try { r = M.check({ root: W.dir, code: ROOT, base, head: c, now: now === undefined ? NOW : now }); } catch (e) { return false; }
    if (!r.errors.length) return true; if (!r.needs.length) return false; W.g('reset', '-q', '--soft', base); const c2 = W.commit(files, 'x\n\nData-check-allow: ' + r.needs[0]); try { return M.check({ root: W.dir, code: ROOT, base, head: c2, now: now === undefined ? NOW : now }).errors.length === 0; } catch (e) { return false; } };
  const routine = (M, base, files, now) => { W.g('reset', '-q', '--hard', base); const c = W.commit(files, 'x'); try { const r = M.check({ root: W.dir, code: ROOT, base, head: c, now: now === undefined ? NOW : now }); return r.errors.length === 0 && r.tier === 'routine'; } catch (e) { return false; } };
  const wRev = (() => { W.g('reset', '-q', '--hard', w0); const t = table(); t.keys['2099010101'].pubInfo[hx('e')].revokedAt = iso(NOW - DAY); return W.commit({ 'attest-keys.json': t }, 'revoked'); })();
  const wR2 = (() => { W.g('reset', '-q', '--hard', w0); const f = path.join(W.dir, 'rules-cfg.json'); let r = RC.read(f); let nx = RC.next(r.cfg, r.log, { [PP.CFG_KEYS[0]]: 0.5 }, iso(NOW - MIN)); fs.writeFileSync(f, RC.render(nx.cfg, nx.log)); W.commit({}, 'r1'); r = RC.read(f); nx = RC.next(r.cfg, r.log, { [PP.CFG_KEYS[0]]: 0.4 }, iso(NOW - MIN)); fs.writeFileSync(f, RC.render(nx.cfg, nx.log)); return W.commit({}, 'r2'); })();
  const r2 = JSON.parse(W.g('show', wR2 + ':rules-cfg.json'));
  const mutants = [
    ['a key that went live may leave its row', "if ((mem.stamped.has(id) || revoked) && inHead.indexOf(id) < 0) never(", "if (false) never(",
      (M) => lands(M, w0, { 'attest-keys.json': wt((t) => delete t.keys['2026111801']) })],
    ['a revoke in force may move later', "if (!ok) never('attest-keys.json ' + R + ' key ' + short(id) + ': its revoke in force", "if (false) never('attest-keys.json ' + R + ' key ' + short(id) + ': its revoke in force",
      (M) => lands(M, wRev, { 'attest-keys.json': wt((t) => { t.keys['2099010101'].pubInfo[hx('e')].revokedAt = '2999-01-01T00:00:00Z'; }) })],
    ['a new rejection may happen (B)', "if (f(o2) === 'reject' && f(o1) !== 'reject') { never(", "if (false) { never(",
      (M) => lands(M, w0, { 'attest-keys.json': wt((t) => { t.keys['2099010101'].pubs = [hx('d')]; delete t.keys['2099010101'].pubInfo[hx('e')]; }) })],
    ['a stamp needs no successor', "if (!succ) return fail(", "if (false) return fail(",
      (M) => routine(M, w0, { 'attest-keys.json': wt((t) => { for (const k of ['d', 'e']) t.keys['2099010101'].pubInfo[hx(k)].retiredAt = iso(NOW - HOUR); }) })],
    ['any shape may take the at along (a retire stamp with its row\'s at)', "if (diff.size === 1 && diff.has('pubInfo') && isObj(a.pubInfo)", "if ([...diff].every((f) => f === 'pubInfo' || f === 'at') && diff.has('pubInfo') && isObj(a.pubInfo)",
      (M) => routine(M, w0, { 'attest-keys.json': wt((t) => { t.keys['2099020101'] = { pubs: [hx('4')], sealed: true, pubInfo: { [hx('4')]: { ch: 'ea', elp: PP.ELP.VER } } }; t.keys['2099010101'].at = iso(NOW - HOUR); for (const k of ['d', 'e']) t.keys['2099010101'].pubInfo[hx(k)].retiredAt = iso(NOW - HOUR); }) })],
    // (a shape mutant alone is caught by the second lock -- the outcome is not the shape's -- so these two also take the lock off)
    ['an at with another change in one row is "at" (and the second lock off)', "if (diff.size === 1 && diff.has('at')) {", "if (diff.has('at')) {",
      (M) => routine(M, w0, { 'attest-keys.json': wt((t) => { t.keys['2099020101'] = { pubs: [hx('4')], sealed: true, pubInfo: { [hx('4')]: { ch: 'ea', elp: PP.ELP.VER } } }; t.keys['2099010101'].at = iso(NOW - 7 * DAY); for (const k of ['d', 'e']) t.keys['2099010101'].pubInfo[hx(k)].retiredAt = iso(NOW - 7 * DAY + MIN); }) }),
      "const lock = effectLock(cells, shapes.of, KA, now);", "const lock = [];"],
    ['the stamp window off (and the second lock off)', "if (rt === null || rt < now - DAY || rt > now + HOUR) return fail(", "if (rt === null) return fail(",
      (M) => routine(M, w0, { 'attest-keys.json': wt((t) => { t.keys['2099020101'] = { pubs: [hx('4')], sealed: true, pubInfo: { [hx('4')]: { ch: 'ea', elp: PP.ELP.VER } } }; for (const k of ['d', 'e']) t.keys['2099010101'].pubInfo[hx(k)].retiredAt = iso(NOW - 7 * DAY + MIN); }) }),
      "const lock = effectLock(cells, shapes.of, KA, now);", "const lock = [];"],
    ['a row name seen before is new', "if (mem.rows.has(R)) return fail(", "if (false) return fail(",
      (M) => { W.g('reset', '-q', '--hard', w0); const t = table(); delete t.keys['2099010101']; const c = W.commit({ 'attest-keys.json': t }, 'drop'); return routine(M, c, { 'attest-keys.json': wt((x) => { x.keys['2099010101'] = { pubs: [hx('5')], sealed: true, pubInfo: { [hx('5')]: { ch: 'ea', elp: PP.ELP.VER } } }; }) }); }],
    ['any dc5 approves', "if (digest && t.value === digest) { found = true; continue; }", "if (digest) { found = true; continue; }",
      (M) => { W.g('reset', '-q', '--hard', w0); const c = W.commit({ 'attest-keys.json': wt((t) => { t.keys['2026111801'].pubInfo[hx('b')].keepUntil = iso(NOW + 9 * DAY); }) }, 'x\n\nData-check-allow: dc5-0123456789abcdef'); try { return M.check({ root: W.dir, code: ROOT, base: w0, head: c, now: NOW }).errors.length === 0; } catch (e) { return false; } }],
    ['a trailer anywhere in the body (the body grepped, not git\'s trailer block)', "'--format=%H%x00%(trailers:key=Data-check-allow,valueonly)%x1e'", "'--format=%H%x00%B%x1e'",
      (M) => { W.g('reset', '-q', '--hard', w0); const files = { 'attest-keys.json': wt((t) => { t.keys['2026111801'].pubInfo[hx('b')].keepUntil = iso(NOW + 9 * DAY); }) }; const c = W.commit(files, 'x'); const d = M.check({ root: W.dir, code: ROOT, base: w0, head: c, now: NOW }).digest; W.g('reset', '-q', '--soft', w0); const c2 = W.commit(files, 'x\n\nData-check-allow: ' + d + '\nmore\n\nlast'); try { return M.check({ root: W.dir, code: ROOT, base: w0, head: c2, now: NOW }).errors.length === 0; } catch (e) { return false; } },
      "for (const v of t.split('\\n').map((x) => x.trim()).filter(Boolean))", "for (const v of t.split('\\n').map((x) => (/^Data-check-allow:\\s*(.*)$/i.exec(x.trim()) || [])[1]).filter(Boolean))"],
    ['the log need not be the base\'s (a logged revision\'s numbers changed)', "if (rb.rev === ra.rev && !same(rb.log, ra.log)) red(", "if (false) red(",
      (M) => lands(M, wR2, { 'rules-cfg.json': J(Object.assign(clone(r2), { log: [Object.assign({}, r2.log[0], { vals: Object.assign({}, r2.log[0].vals, { [PP.CFG_KEYS[1]]: 0.2 }) })].concat(r2.log.slice(1)) })) })],
    ['a revision may skip', "else if (rb.rev > ra.rev + 1) red(", "else if (false) red(",
      (M) => lands(M, wR2, { 'rules-cfg.json': RC.render({ rev: 4, vals: Object.assign({}, r2.vals, { [PP.CFG_KEYS[1]]: 0.3 }) }, [{ rev: 2, vals: r2.vals, until: iso(NOW) }].concat(r2.log)) })],
    ['a revision may come back with other numbers', "else if (rb.rev === ra.rev + 1 && mem.revLast.has(rb.rev) && mem.revLast.get(rb.rev) !== J(rb.vals)) red(", "else if (false) red(",
      (M) => { W.g('reset', '-q', '--hard', wR2); const f = path.join(W.dir, 'rules-cfg.json'); const r1 = W.g('show', wR2 + '~1:rules-cfg.json'); const cd = W.commit({ 'rules-cfg.json': r1 }, 'down'); const r = RC.read(f); const nx = RC.next(r.cfg, r.log, { [PP.CFG_KEYS[1]]: 0.25 }, iso(NOW - MIN)); return lands(M, cd, { 'rules-cfg.json': RC.render(nx.cfg, nx.log) }); }],
    ['a name the reader does not know may come in', "if (newNames.length) red(", "if (false) red(",
      (M) => lands(M, wR2, { 'rules-cfg.json': J(Object.assign(clone(r2), { vals: Object.assign({}, r2.vals, { COUCH_NEW_KNOB: 0.5 }) })) })],
    ['preexisting for a row the push touches', "if (f.units.every(unitSame) && baseMsgs.has(f.msg)) pre.push(", "if (baseMsgs.has(f.msg)) pre.push(",
      (M) => { W.g('reset', '-q', '--hard', w0); const t = table(); t.keys['2026112201'].sealed = 'true'; const c = W.commit({ 'attest-keys.json': t }, 'past the check'); const t2 = clone(t); t2.keys['2026112201'].at = iso(NOW); return lands(M, c, { 'attest-keys.json': t2 }); }],
    ['the base read with the head\'s readers', "keysAbs(ja, ctx.base || ctx)", "keysAbs(ja, ctx)",
      (M) => { try { return M.check({ root: CODEREPO.Rc.dir, base: CODEREPO.k0, head: CODEREPO.k1, now: NOW }).errors.length === 0; } catch (e) { return false; } }],
    ['--base not required', "if (!opts.selfOnly && (opts.base === undefined || opts.base === null)) throw new Error(", "if (false) throw new Error(",
      (M) => { try { M.check({ root: W.dir, code: ROOT, head: w0, now: NOW }); return true; } catch (e) { return false; } }],
    ['a shallow clone accepted', "=== 'true') throw new Error('a shallow clone", "=== 'never') throw new Error('a shallow clone",
      (M) => { const sh = path.join(TMPROOT, 'mutsh'); if (!fs.existsSync(sh)) { W.g('reset', '-q', '--hard', w0); W.commit({ 'x.txt': '1' }, 'one more'); cp.execFileSync('git', ['clone', '-q', '--depth', '1', 'file://' + W.dir.replace(/\\/g, '/'), sh], { stdio: 'ignore' }); }
        try { M.check({ root: sh, code: ROOT, base: 'HEAD', head: 'HEAD', now: NOW }); return true; } catch (e) { return false; } }],
  ];
  try {
    mutants.forEach(([name, from, to, slips, from2, to2], n) => {
      let ms = src.split(from).join(to);
      if (from2) ms = ms.split(from2).join(to2);
      const f = path.join(mdir, 'tools', 'm' + n + '.js');
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, ms);
      let ok = false;
      const M = require(f);
      try { ok = slips(M) === true; } catch (e) { ok = false; }
      // the same probe on the original must not slip (else the probe proves nothing)
      let orig = true; try { orig = slips(DC) === true; } catch (e) { orig = false; }
      T('[10] mutation "' + name + '" -> the case slips through the mutant, not through the tool', ms !== src && (!from2 || ms.indexOf(to2) >= 0) && ok && !orig, 'changed ' + (ms !== src) + ', mutant ' + ok + ', original ' + orig);
    });
  } finally { fs.rmSync(mdir, { recursive: true, force: true }); }
  const fake = 'const keys = JSON.parse(fs.readFileSync(path.join(__dirname, ' + "'" + "..', 'attest-keys.json'), 'utf8'));";
  T('[10] mutation "a new test reads the live key table" -> the [8] scan names it', liveReads(fake).length === 1 && !LIVE_READS['test/new.js|' + liveReads(fake)[0]]);
}

const skippedParts = [process.env.DATA_CHECK_SKIP_SELFMUT ? 'the in-file mutations left out (DATA_CHECK_SKIP_SELFMUT)' : ''].filter(Boolean).join('; ');
console.log(failN ? '\n=== FAIL -- ' + failN + ' fail (data-check) ===' : '\n=== PASS -- 0 fail (data-check)' + (skippedParts ? ' -- ' + skippedParts : '') + ' ===');
process.exit(failN ? 1 : 0);
