'use strict';
// ============================================================
// test/data-check-verifiers.js -- the seven places the job verifies a guard signature against the key table give the same
//   outcome tools/data-check.js works out (O1247 segment 1, 2026-12-08)
// ============================================================
// tools/data-check.js judges a push of the key table by the outcome of a record: no row (or no key left in it) = pending
//   (unknown-key) · the key among the row's usable keys = accepted (sealed or not; unsealed is rejected on the production
//   board) · held = pending (key-<why>) · else rejected (bad-sig). It works that out once, the way verifySoloRecord does --
//   and the job has seven verifiers. This file signs a real record for each of them and checks every one gives that outcome
//   on a fixed set of tables: a row the table does not have · a row without this key · the key held (retired / revoked /
//   another channel) · a row whose keys are all held and another key · an unsealed row (production gate: dev-key-on-prod;
//   test board: verified). [2] keeps the list of verifiers closed: a signature check of the job outside these seven turns
//   this file red (it was six until the matrix itself found the story lane, 2026-12-08). [3] watches them never read a
//   row's at (the data check lets an at change with no approval).
// node test/data-check-verifiers.js
// ============================================================
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
const A = require(path.join(ROOT, 'attest.js'));
const C = require(path.join(ROOT, 'campaign.js'));
const CE = require(path.join(ROOT, 'campaign-endless.js'));
const CS = require(path.join(ROOT, 'campaign-story.js'));
const RF = require(path.join(ROOT, 'rfduo.js'));
const MS = require(path.join(ROOT, 'match-sig.js'));
const DC = require(path.join(ROOT, 'tools', 'data-check.js'));

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };
const J = JSON.stringify;

const PKCS8 = Buffer.from('302e020100300506032b657004220420', 'hex');
function keypair(tag) {
  const priv = crypto.createPrivateKey({ key: Buffer.concat([PKCS8, crypto.createHash('sha256').update('dc-verifiers-' + tag).digest()]), format: 'der', type: 'pkcs8' });
  return { priv, pub: crypto.createPublicKey(priv).export({ type: 'spki', format: 'der' }).slice(-32).toString('hex') };
}
const K = keypair('key'), K2 = keypair('other');
const SID = '76561198000000001';
const sp = (s) => { const b = BigInt(s); return [Number(b & 0xFFFFFFFFn) | 0, Number((b >> 32n) & 0xFFFFFFFFn) | 0]; };
const [sidLo, sidHi] = sp(SID);
const sign = (base, priv, toBytes) => { const sig = crypto.sign(null, toBytes(base), priv); const d = base.slice(); for (let i = 0; i < 16; i++) d.push(sig.readInt32LE(i * 4)); return d; };

// ---- one record per verifier (layouts as each one's own test builds them) ----
const BUILD = {
  // test/playtest-key-policy.js soloRec (attVer 3)
  solo: (keyId, priv) => sign([0xB1, 3, 7, A.hash32('m1'), 77, 0, 1, 0, 1, 600, 5000, 0, sidLo, sidHi, 1, 6, 0, 0, 0, 0, keyId | 0, 3, 0, 0, 0], priv, A.toBytes),
  // test/couch-settle.js couchRec (two seats, the character block, the attestation block)
  couch: (keyId, priv) => {
    const n = 2, d = [0xB1, 3, 7, A.hash32('c1'), 4242, 0, 1, 0, n, 300, 600, 400, 0, sidLo, sidHi, sidLo, sidHi, 0, 5, 0, 0, 0, (A.SEG_COMP | A.SEG_COUCH | A.SEG_SUSPENDED) | 0, 0, 0, 0, 0, 0, 0];
    d.push(0xD8 | (1 << 8) | (n << 16), 2 | (3 << 8));
    d.push(0xE8 | (1 << 8) | (21 << 16), keyId | 0, 1, 0, 0x1234, 0x5678);
    return sign(d, priv, A.toBytes);
  },
  // test/match-sig.js botRec + signWith (a lone bot record, the human on seat 0)
  matchSig: (keyId, priv) => {
    const sc = [9000, 4000, 3000, 2000], pc = sc.length;
    const d = [0xB1, 3, 11, 51001, 4242, 0, 1, (6 << 1) | 1, pc, 720].concat(sc, [0], sp(SID));
    for (let i = 1; i < pc; i++) d.push(0, 0);
    d.push((0xD8 | (1 << 8) | (pc << 16)) | 0, 0x01020304);
    const h5 = MS.head(keyId, MS.packFlags({ role: MS.ROLE_OWN, seen: 1, levels: 6 }), 0, d[11 + pc]);
    const msg = MS.message(d, h5, null);
    return MS.attach(d, h5.concat(MS.sigInts([...crypto.sign(null, Buffer.from(msg), priv)])));
  },
  // test/playtest-key-policy.js campRec
  campaign: (keyId, priv) => sign([(C.CAMP_MAGIC | (C.CAMP_VER << 8)) | 0, keyId | 0, 1, 54, 54, 60, sidLo, sidHi, 29800000, 29800060, 0], priv, C.toBytes),
  // test/playtest-key-policy.js grRec
  campaignEndless: (keyId, priv) => sign([(CE.GR_MAGIC | (CE.GR_VER << 8)) | 0, keyId | 0, 1, 3, 900, 300, sidLo, sidHi, 29800000, 29800010, 0, (1 << 8) | 4, 1788300000].concat(new Array(CE.BASE_LEN - 13).fill(0)), priv, CE.toBytes),
  // test/campaign-story-settle.js buildBase (version 1, 16 ints)
  campaignStory: (keyId, priv) => sign([(CS.ST_MAGIC | (CS.ST_VER << 8)) | 0, keyId | 0, 1, 55, 9000, 3000, sidLo, sidHi, 29800001, 29800050, 0, 0, 1788300000, 0, 0, 0], priv, CE.toBytes),
  // test/rfduo-settle.js buildBase (version 1, 48 ints)
  rfduo: (keyId, priv) => {
    const g = [1500, 2500, 1800, 2000, 3000, 2800, 900], runT0 = 1793500000, t0 = Math.floor(runT0 / 60);
    const b = [(RF.MAGIC | (RF.VER << 8) | (1 << 16) | (2 << 24)) | 0, keyId | 0, 6, 9000, 7 * 62, sidLo, sidHi, t0 + 1, t0 + 9, runT0, 0, (1 | (1 << 16)) | 0, -100, 1, (5 | (2 << 16)) | 0, 1200, 3000, 0x12345678, 400, 0, 5000, 4000];
    for (let i = 0; i < 24; i++) b.push(((g[2 * i] | 0) | ((g[2 * i + 1] | 0) << 16)) | 0);
    b.push(g.length, 1);
    return sign(b, priv, CE.toBytes);
  },
};
// verifier -> the outcome in the tool's words
const VERIFY = {
  solo: (d, t) => A.verifySoloRecord(d, t),
  couch: (d, t) => A.verifyCouchRecord(d, t),
  matchSig: (d, t) => { const v = A.verifyMatchSig(d, t); return { ok: v.state === 'ok', pending: v.state === 'pending', reason: v.reason, sealed: v.sealed }; },
  campaign: (d, t) => C.verifyCampaignRecord(d, t),
  campaignEndless: (d, t) => CE.verifyGrRecord(d, t),
  campaignStory: (d, t) => CS.verifyStoryRecord(d, t),
  rfduo: (d, t) => RF.verifyRfduoRecord(d, t),
};
// the production board's gate of each (a verified record of an unsealed row)
const GATE = {
  solo: (v) => A.soloSettleGate(v, {}).reason,
  couch: (v) => A.couchSettleGate(v, {}).reason,
  matchSig: (v, d, t) => A.matchSigGate(A.verifyMatchSig(d, t), {}).reason,
  campaign: (v) => { const p = C.campaignGrantPlan(v, {}); return p.reason; },
  campaignEndless: (v) => CE.settlePlan(v, {}).reason,
  campaignStory: (v) => CS.storySettlePlan(v, {}).reason,
  rfduo: (v) => RF.settlePlan(v, {}).reason,
};
const classOf = (v) => (v.ok ? 'accept(' + (v.sealed ? 'sealed' : 'unsealed') + ')' : (v.pending ? 'pending(' : 'reject(') + v.reason + ')');
const toolClass = (o) => o.replace(/,elp\d+\)$/, ')');

console.log('-- [1] the seven verifiers x the table cases = the tool\'s outcome --');
const NOW = Date.parse('2026-12-08T00:00:00Z'), DAY = 86400000;
const R = '2026120101', ROW = Number(R);
const ent = (o) => Object.assign({ pubs: [K.pub], sealed: true, pubInfo: { [K.pub]: Object.assign({ ch: 'ea', elp: 8 }, o || {}) } });
const CASES = [
  ['a row the table does not have', {}, 'pending(unknown-key)'],
  ['a row without this key', { [R]: { pubs: [K2.pub], sealed: true, pubInfo: { [K2.pub]: { ch: 'ea', elp: 8 } } } }, 'reject(bad-sig)'],
  ['the key held: retired', { [R]: ent({ retiredAt: new Date(NOW - 10 * DAY).toISOString() }) }, 'pending(key-retired)'],
  ['the key held: revoked', { [R]: ent({ revokedAt: new Date(NOW - DAY).toISOString() }) }, 'pending(key-revoked)'],
  ['the key held: another channel', { [R]: ent({ ch: 'demo', elp: undefined }) }, 'pending(key-channel)'],
  ['a row whose keys are all held, signed by another key', { [R]: { pubs: [K2.pub], sealed: true, pubInfo: { [K2.pub]: { ch: 'ea', elp: 8, revokedAt: new Date(NOW - DAY).toISOString() } } } }, 'reject(bad-sig)'],
  ['the key in its row, sealed', { [R]: ent() }, 'accept(sealed)'],
  ['an unsealed row', { [R]: { pubs: [K.pub], sealed: false } }, 'accept(unsealed)'],
  // the order of a row's keys changes no outcome (the data check lets a key added stand anywhere in the list: the release
  //   tool puts the new key first) -- the tool's second lock holds no private key and cannot see this, so it is pinned here
  ['a row of two keys, the signing key first', { [R]: { pubs: [K.pub, K2.pub], sealed: true, pubInfo: { [K.pub]: { ch: 'ea', elp: 8 }, [K2.pub]: { ch: 'ea', elp: 8 } } } }, 'accept(sealed)'],
  ['a row of two keys, the signing key last', { [R]: { pubs: [K2.pub, K.pub], sealed: true, pubInfo: { [K.pub]: { ch: 'ea', elp: 8 }, [K2.pub]: { ch: 'ea', elp: 8 } } } }, 'accept(sealed)'],
  ['a row of two keys, the signing key first and revoked', { [R]: { pubs: [K.pub, K2.pub], sealed: true, pubInfo: { [K.pub]: { ch: 'ea', elp: 8, revokedAt: new Date(NOW - DAY).toISOString() }, [K2.pub]: { ch: 'ea', elp: 8 } } } }, 'pending(key-revoked)'],
  ['a row of two keys, the signing key last and revoked', { [R]: { pubs: [K2.pub, K.pub], sealed: true, pubInfo: { [K.pub]: { ch: 'ea', elp: 8, revokedAt: new Date(NOW - DAY).toISOString() }, [K2.pub]: { ch: 'ea', elp: 8 } } } }, 'pending(key-revoked)'],
];
const recs = {};
for (const name of Object.keys(BUILD)) recs[name] = BUILD[name](ROW, K.priv);
for (const [label, keys, want] of CASES) {
  const t = A.applyKeyPolicy(JSON.parse(J(keys)), { channel: 'ea', nowMs: NOW });
  const tool = toolClass(DC.outcomeAt(A, R, JSON.parse(J(keys))[R], K.pub, 'ea', NOW));
  const got = Object.keys(VERIFY).map((n) => n + ' ' + classOf(VERIFY[n](recs[n], t)));
  const off = got.filter((g) => g.split(' ')[1] !== want);
  T('[1] ' + label + ': the tool says ' + tool + ', all seven verifiers say ' + want, tool === want && off.length === 0, 'tool ' + tool + ' / ' + off.join(' | '));
}
{
  // (mutation) a verifier that tried only the first key of a row would fail the "signing key last" case above
  const [, keys, want] = CASES.find((c) => /signing key last$/.test(c[0]));
  const t = A.applyKeyPolicy(JSON.parse(J(keys)), { channel: 'ea', nowMs: NOW });
  const firstOnly = {}; for (const k of Object.keys(t)) firstOnly[k] = Object.assign({}, t[k], { pubs: t[k].pubs.slice(0, 1) });
  T('[1] (mutation) a verifier that tries only the first key of a row: the "signing key last" case turns', classOf(A.verifySoloRecord(recs.solo, firstOnly)) !== want);
}
{
  const t = A.applyKeyPolicy({ [R]: { pubs: [K.pub], sealed: false } }, { channel: 'ea', nowMs: NOW });
  const g = Object.keys(GATE).map((n) => n + ' ' + GATE[n](VERIFY[n](recs[n], t), recs[n], t));
  T('[1] an unsealed row: each production gate says dev-key-on-prod', g.every((x) => / dev-key-on-prod$/.test(x)), g.join(' | '));
  const gs = { solo: A.soloSettleGate(VERIFY.solo(recs.solo, t), { allowDevKey: true }).settle, couch: A.couchSettleGate(VERIFY.couch(recs.couch, t), { allowDevKey: true }).settle,
    matchSig: A.matchSigGate(A.verifyMatchSig(recs.matchSig, t), { allowDevKey: true }).reason !== 'dev-key-on-prod',
    campaign: C.campaignGrantPlan(VERIFY.campaign(recs.campaign, t), { allowDevKey: true }).reason !== 'dev-key-on-prod',
    campaignEndless: (() => { try { return CE.settlePlan(VERIFY.campaignEndless(recs.campaignEndless, t), { allowDevKey: true }).reason !== 'dev-key-on-prod'; } catch (e) { return true; } })(),
    campaignStory: (() => { try { return CS.storySettlePlan(VERIFY.campaignStory(recs.campaignStory, t), { allowDevKey: true }).reason !== 'dev-key-on-prod'; } catch (e) { return true; } })(),
    rfduo: (() => { try { return RF.settlePlan(VERIFY.rfduo(recs.rfduo, t), { allowDevKey: true }).reason !== 'dev-key-on-prod'; } catch (e) { return true; } })() };
  T('[1] an unsealed row on the test board (allowDevKey): no gate says dev-key-on-prod', Object.values(gs).every(Boolean), J(gs));
}
// a check that the matrix has teeth: a signature broken after signing is bad-sig in every verifier
{
  const t = A.applyKeyPolicy({ [R]: ent() }, { channel: 'ea', nowMs: NOW });
  const flip = (d) => { const x = d.slice(); x[x.length - 1] ^= 1; return x; };
  const g = Object.keys(VERIFY).map((n) => n + ' ' + classOf(VERIFY[n](flip(recs[n]), t)));
  T('[1] (control) a signature broken after signing: reject(bad-sig) in every verifier', g.every((x) => / reject\(bad-sig\)$/.test(x)), g.join(' | '));
}

console.log('-- [3] no verifier reads a row\'s at --');
// tools/data-check.js lets a row's at change with no approval (alone, or with a key added): that holds only while the job
//   never reads it. [9] of test/data-check.js scans the sources; this watches the verifiers do it: every row of the table
//   (as the job's policy hands it over, each carrying an at) is wrapped so that a read of its at is counted.
const atWatch = (keys) => {
  const n = { at: 0 };
  const t = A.applyKeyPolicy(keys, { channel: 'ea', nowMs: NOW });
  const out = {};
  for (const k of Object.keys(t)) {
    const row = t[k];
    out[k] = row && typeof row === 'object' ? new Proxy(row, {
      get(o, p, r) { if (p === 'at') n.at++; return Reflect.get(o, p, r); },
      has(o, p) { if (p === 'at') n.at++; return Reflect.has(o, p); },
      getOwnPropertyDescriptor(o, p) { if (p === 'at') n.at++; return Reflect.getOwnPropertyDescriptor(o, p); },
    }) : row;
  }
  return { t: out, n };
};
{
  const withAt = (keys) => { const k = JSON.parse(J(keys)); for (const r of Object.keys(k)) if (k[r] && typeof k[r] === 'object') k[r].at = '2026-12-01T00:00:00Z'; return k; };
  let reads = 0, runs = 0;
  for (const [, keys] of CASES) {
    const w = atWatch(withAt(keys));
    for (const n of Object.keys(VERIFY)) {
      const v = VERIFY[n](recs[n], w.t);
      try { GATE[n](v, recs[n], w.t); } catch (e) { /* a gate past the key check needs more fields: the verifier is what reads the table */ }
      runs++;
    }
    reads += w.n.at;
  }
  T('[3] the seven verifiers and their production gates over every case of [1] (' + runs + ' runs, each row carrying an at): no read of a row\'s at', reads === 0 && runs >= 50, reads + ' reads');
  const w = atWatch(withAt({ [R]: ent() }));
  const fake = (d, t) => { const e = t[R]; return e.at ? { ok: true } : { ok: false }; };
  fake(null, w.t);
  T('[3] (mutation) a verifier that reads a row\'s at is counted', w.n.at === 1, String(w.n.at));
}

console.log('-- [2] the list of verifiers is closed --');
// every signature check of the job's code (a crypto.verify call) sits in one of the seven functions above
const verifySites = (src) => {
  const code = String(src).replace(/\/\/.*$/gm, '');
  const out = [];
  for (const m of code.matchAll(/crypto\.verify\s*\(/g)) {
    const before = code.slice(0, m.index);
    const fn = [...before.matchAll(/function\s+(\w+)\s*\(/g)].pop();
    out.push(fn ? fn[1] : '(top level)');
  }
  return out;
};
{
  const RL = require(path.join(__dirname, 'root-listing.js'));
  const files = [];
  for (const n of RL.rootEntries(ROOT)) {
    if (/^(test|node_modules|\.git|lists)$/.test(n) || RL.isScratch(n)) continue;
    const p = path.join(ROOT, n);
    if (fs.statSync(p).isDirectory()) { for (const m of fs.readdirSync(p)) if (m.endsWith('.js') && !RL.isScratch(m)) files.push(n + '/' + m); } else if (n.endsWith('.js')) files.push(n);
  }
  const found = new Set();
  for (const f of files) for (const fn of verifySites(fs.readFileSync(path.join(ROOT, f), 'utf8'))) found.add(f + ':' + fn);
  const WANT = ['attest.js:verifySoloRecord', 'attest.js:verifyCouchRecord', 'attest.js:verifyMatchSig', 'campaign.js:verifyCampaignRecord', 'campaign-endless.js:verifyGrRecord',
    'campaign-story.js:verifyStoryRecord', 'rfduo.js:verifyRfduoRecord'];
  T('[2] every signature check of the job sits in one of the seven verifiers of the matrix (' + files.length + ' code files scanned)', J([...found].sort()) === J(WANT.slice().sort()), J([...found].sort()));
  T('[2] the matrix has the seven', J(Object.keys(VERIFY).length) === '7' && J(Object.keys(BUILD).length) === '7' && J(Object.keys(GATE).length) === '7');
  T('[2] (mutation) the scan sees a check in a new function', J(verifySites('function a(d) {}\nfunction verifyNewRecord(d, t) { return crypto.verify(null, b, k, s); }')) === J(['verifyNewRecord']));
}

console.log(failN ? '\n[data-check-verifiers] FAIL ' + failN : '\n[data-check-verifiers] ALL PASS');
process.exit(failN ? 1 : 0);
