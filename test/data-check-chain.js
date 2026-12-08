'use strict';
// ============================================================
// test/data-check-chain.js -- the chain judge of tools/data-check.js (O1247 segment 1, 2026-12-08)
// ============================================================
// Why: three reviews of the data check found holes of one kind -- the tool's own model said "no effect" (or "the declared
//   kind") where the job's reader did something else, often over two or more pushes. This judge does not use the tool's
//   model at all. It holds the private keys of every key in its tables, signs a real solo record for each (row, key) and
//   runs it through the job's own functions -- attest.applyKeyPolicy -> verifySoloRecord -> soloSettleGate, on the
//   production board and on the test board, for the four ways the job reads the table (channel ea / playtest / demo /
//   null = unbound) -- at every threshold the stamps of both tables name (+-1 ms) and at random instants between them. The
//   remote numbers are read with validate.loadRulesCfg (what the job uses) and tools/rules-cfg.js read() (the log).
// The person always nods: whatever trailer the tool asks for is written into the commit and the push is tried again; a
//   push the tool still refuses does not land. The invariants must hold under that -- this is what "never" means.
// Checked for each push that lands (base = the last landed state, head = the push):
//   [1] landed with no trailer (routine): every change of an outcome is one of the routine transitions -- a key the base
//       row does not have goes from pending / rejected to accepted (sealed) or pending; the "other keys" of a row that is
//       new go from pending to rejected; a key accepted for good is retired: accepted until at least push + 6 days, then
//       pending(key-retired). The remote numbers file is byte for byte the base's.
//   [2] landed with a trailer, and the tool says what it shows (a digest tool): its effect lines are exactly the lines
//       this judge renders from the outcomes (key ... and rules ... lines; a push the tool repaired is left to the unit
//       tests: it compares with another version than the base).
//   [3] invariants, base -> head: a key that ever carried a retire stamp, or whose revoke is in force in the base, stays
//       in its row; a revoke in force is never moved later or taken off; no (row, key) of either table becomes rejected
//       where it was accepted or pending (production or test board); sealed (a boolean in the base) keeps its value; the
//       revision stays or goes up by one; a revision means one set of numbers (the base's, else the last one in force);
//       the head's numbers are usable and its log has no revision at or above the current one, none twice (unless the
//       file is the base's byte for byte: something that came in past the check).
//   [4] fixed chains: the expected tier of each step (routine / digest / never) -- only for a tool that reports a tier;
//       after a change injected past the check, an unrelated routine push is still routine and the way out lands.
//   An injected push (landed without the tool) is not judged.
// Chains: fixed ones (control, A, B, C, D, H, injections) and a seeded random one (CHAIN_N pushes, CHAIN_SEED).
// Env: DC_TOOL = another data-check module (the v4 run kept as evidence), DC_CODE = whose readers (default this checkout),
//   CHAIN_N (default 40), CHAIN_SEED (default 1208), CHAIN_ONLY = a comma list of chain names.
// node test/data-check-chain.js
// ============================================================
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'dc-chain-'));
if (!process.env.RULES_CFG_FILE) process.env.RULES_CFG_FILE = path.join(TMP, 'no-rules-cfg.json');   // never the live numbers (test/no-live-cfg.js)
const CODE = process.env.DC_CODE ? path.resolve(process.env.DC_CODE) : ROOT;
const TOOL = process.env.DC_TOOL ? path.resolve(process.env.DC_TOOL) : path.join(ROOT, 'tools', 'data-check.js');
const A = require(path.join(CODE, 'attest.js'));
const V = require(path.join(CODE, 'validate.js'));
const RC = require(path.join(CODE, 'tools', 'rules-cfg.js'));
const DC = require(TOOL);
const N_RANDOM = Number(process.env.CHAIN_N || 40);
const SEED = Number(process.env.CHAIN_SEED || 1208);
const ONLY = process.env.CHAIN_ONLY ? process.env.CHAIN_ONLY.split(',') : null;

let failN = 0;
const fails = [];
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; fails.push(m); console.log('  FAIL  ' + m); };
process.on('exit', () => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) { /* */ } });

const DAY = 86400000, HOUR = 3600000, MIN = 60000;
const FAR = 8.64e15;
const GRACE = A.KEY_RETIRE_GRACE_MS;
const LANES = ['ea', 'playtest', 'demo', null];
const laneName = (l) => (l === null ? 'unbound' : l);
const iso = (ms) => new Date(ms).toISOString().replace(/\.000Z$/, 'Z');
const J = JSON.stringify;
const clone = (o) => JSON.parse(J(o));
const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const OTHER = '(other keys)';

// ---------- keys the judge holds ----------
const PKCS8 = Buffer.from('302e020100300506032b657004220420', 'hex');
const SPKI = Buffer.from('302a300506032b6570032100', 'hex');
const PRIV = new Map();   // identity (64 lowercase hex) -> private key
function keypair(tag) {
  const seed = crypto.createHash('sha256').update('dc-chain-' + tag).digest();
  const priv = crypto.createPrivateKey({ key: Buffer.concat([PKCS8, seed]), format: 'der', type: 'pkcs8' });
  const pub = crypto.createPublicKey(priv).export({ type: 'spki', format: 'der' }).slice(-32).toString('hex');
  PRIV.set(pub, priv);
  return pub;
}
const OTHER_PUB = keypair('never-registered');
PRIV.delete(OTHER_PUB);
const OTHER_PRIV = crypto.createPrivateKey({ key: Buffer.concat([PKCS8, crypto.createHash('sha256').update('dc-chain-never-registered').digest()]), format: 'der', type: 'pkcs8' });
// the key a raw table entry verifies as, the way the job reads it (attest pubKeyObj: SPKI prefix + Buffer.from(hex)); null = none
function identOf(raw) {
  try { return crypto.createPublicKey({ key: Buffer.concat([SPKI, Buffer.from(raw, 'hex')]), format: 'der', type: 'spki' }).export({ type: 'spki', format: 'der' }).slice(-32).toString('hex'); }
  catch (e) { return null; }
}
const SID = '76561198000000001';
const sidLo = Number(BigInt(SID) & 0xFFFFFFFFn) | 0, sidHi = Number((BigInt(SID) >> 32n) & 0xFFFFFFFFn) | 0;
const RECS = new Map();
// a solo record (attVer 3 layout, test/playtest-key-policy.js) claiming row R, signed by id (OTHER = a key no table has)
function rec(R, id) {
  const k = R + '/' + id;
  if (RECS.has(k)) return RECS.get(k);
  const keyId = R === 'dev' ? 0 : Number(R);
  const base = [0xB1, 3, 7, A.hash32('m1'), 77, 0, 1, 0, 1, 600, 5000, 0, sidLo, sidHi, 1, 6, 0, 0, 0, 0, keyId | 0, 3, 0, 0, 0];
  const sig = crypto.sign(null, A.toBytes(base), id === OTHER ? OTHER_PRIV : PRIV.get(id));
  const d = base.slice();
  for (let i = 0; i < 16; i++) d.push(sig.readInt32LE(i * 4));
  RECS.set(k, d);
  return d;
}
// a row name a record can claim (keyName = 'dev' or String(keyId >>> 0))
const claimable = (R) => R === 'dev' || (/^[1-9][0-9]{0,9}$/.test(R) && Number(R) <= 4294967295);

// ---------- the outcome of one record (the job's functions) ----------
function outcomeOf(pol, R, id, lane, cache) {
  const ent = pol ? pol[R] : undefined;
  const ck = laneName(lane) + '|' + R + '|' + id + '|' + J(ent === undefined ? null : ent);
  if (cache.has(ck)) return cache.get(ck);
  const v = A.verifySoloRecord(rec(R, id), pol);
  const prod = A.soloSettleGate(v, {}), test = A.soloSettleGate(v, { allowDevKey: true });
  let o;
  if (v.ok) {
    if (prod.settle) o = 'accept(sealed,elp' + v.elp + ')';
    else if (test.settle && prod.reason === 'dev-key-on-prod') o = 'accept(unsealed,elp' + v.elp + ')';
    else o = 'odd(' + prod.reason + '/' + test.reason + ')';
  } else o = (v.pending ? 'pending(' : 'reject(') + v.reason + ')';
  cache.set(ck, o);
  return o;
}
const prodOf = (o) => (/^accept\(sealed/.test(o) ? 'settle' : /^accept\(unsealed/.test(o) ? 'reject' : /^pending/.test(o) ? 'pending' : 'reject');
const testOf = (o) => (/^accept/.test(o) ? 'settle' : /^pending/.test(o) ? 'pending' : 'reject');
// the thresholds the stamps of a table name, each +-1 ms (the judge's own list: every row, both tables)
function thresholds(tables) {
  const out = new Set([-FAR, FAR]);
  for (const t of tables) {
    const K = t && isObj(t.keys) ? t.keys : {};
    for (const R of Object.keys(K)) {
      const e = K[R];
      if (!isObj(e) || !isObj(e.pubInfo)) continue;
      for (const p of Object.keys(e.pubInfo)) {
        const i = e.pubInfo[p];
        if (!isObj(i)) continue;
        for (const f of ['retiredAt', 'keepUntil', 'revokedAt']) {
          const v = Date.parse(String(i[f] || ''));
          if (!Number.isFinite(v)) continue;
          for (const b of [v, v + GRACE]) for (const d of [-1, 0, 1]) out.add(b + d);
        }
      }
    }
  }
  return [...out].filter((x) => x >= -FAR && x <= FAR).sort((a, b) => a - b);
}
// (row, identity) pairs of a table (+ the row's "other keys")
function pairsOf(t) {
  const out = [];
  const K = t && isObj(t.keys) ? t.keys : {};
  for (const R of Object.keys(K)) {
    if (!claimable(R)) continue;
    out.push(R + '\u0000' + OTHER);
    const e = K[R];
    if (!isObj(e) || !Array.isArray(e.pubs)) continue;
    for (const p of e.pubs) { const id = identOf(p); if (id && PRIV.has(id)) out.push(R + '\u0000' + id); }
  }
  return out;
}
// table (parsed; null = what the job reads when the file is gone / not usable: nothing) -> Map pair -> lane -> segments
function outcomes(t, pairs, cands, rnd) {
  const keys = t && isObj(t.keys) ? t.keys : null;
  const cache = new Map(), pols = new Map();
  const pol = (lane, at) => {
    const k = laneName(lane) + '|' + at;
    if (!pols.has(k)) pols.set(k, keys ? A.applyKeyPolicy(keys, { channel: lane, nowMs: at }) : null);
    return pols.get(k);
  };
  const out = new Map();
  for (const pr of pairs) {
    const [R, id] = pr.split('\u0000');
    const m = new Map();
    for (const lane of LANES) {
      const segs = [];
      for (const c of cands) {
        const o = outcomeOf(pol(lane, c), R, id, lane, cache);
        if (!segs.length || segs[segs.length - 1][1] !== o) segs.push([c, o]);
      }
      // random instants, independent of the thresholds: the outcome must be the one of the segment the instant is in
      for (let i = 0; i < 6; i++) {
        const at = rnd.time();
        const o = outcomeOf(keys ? A.applyKeyPolicy(keys, { channel: lane, nowMs: at }) : null, R, id, lane, cache);
        let s = segs[0][1];
        for (const [st, so] of segs) if (st <= at) s = so;
        if (o !== s) bad('judge: the outcome of ' + R + ' ' + id.slice(0, 8) + ' ' + laneName(lane) + ' at ' + new Date(at).toISOString() + ' is ' + o + ', not ' + s + ' (a threshold the judge does not list)');
      }
      m.set(laneName(lane), segs);
    }
    out.set(pr, m);
  }
  return out;
}
const segStr = (segs) => segs.map(([s, o], i) => (i === 0 ? o : 'from ' + new Date(s).toISOString() + ' ' + o)).join('; ');

// ---------- the remote numbers as the job and the tool read them ----------
const RFILE = path.join(TMP, 'rules-cfg.json');
function rulesOf(text) {
  try { fs.unlinkSync(RFILE); } catch (e) { /* */ }
  if (text != null) fs.writeFileSync(RFILE, text);
  const cur = V.loadRulesCfg(RFILE), rd = RC.read(RFILE);
  return {
    text, bad: cur.bad || null, rev: cur.rev, vals: cur.vals,
    cur: cur.bad ? 'unusable(' + cur.bad + ')' : 'rev ' + cur.rev + ' ' + J(cur.vals),
    log: rd.bad ? [] : rd.log.map((x) => ({ rev: x.rev, vals: x.vals, until: x.until })),
  };
}
const logLine = (x) => 'rev ' + x.rev + ' ' + J(x.vals) + (x.until ? ' until ' + x.until : '');

// ---------- a state, its outcomes, and the lines between two states ----------
function parseKeys(text) { try { return JSON.parse(text); } catch (e) { return null; } }
function linesBetween(a, b, rnd) {
  const ta = parseKeys(a.keys), tb = parseKeys(b.keys);
  const pairs = [...new Set(pairsOf(ta).concat(pairsOf(tb)))];
  const cands = thresholds([ta, tb]);
  const oa = outcomes(ta, pairs, cands, rnd), ob = outcomes(tb, pairs, cands, rnd);
  const lines = [], cells = [];
  for (const pr of pairs) {
    const [R, id] = pr.split('\u0000');
    const groups = new Map();
    for (const lane of LANES.map(laneName)) {
      const x = oa.get(pr).get(lane), y = ob.get(pr).get(lane);
      cells.push({ R, id, lane, before: x, after: y });
      const sx = segStr(x), sy = segStr(y);
      if (sx === sy) continue;
      const k = sx + ' => ' + sy;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(lane);
    }
    for (const [k, lanes] of groups) lines.push('key ' + R + ' ' + id + ' ' + lanes.join(',') + ': ' + k);
  }
  const ra = rulesOf(a.rules), rb = rulesOf(b.rules);
  if (ra.cur !== rb.cur) lines.push('rules current: ' + ra.cur + ' => ' + rb.cur);
  const la = ra.log.map(logLine), lb = rb.log.map(logLine);
  const rest = la.slice();
  for (const l of lb) { const i = rest.indexOf(l); if (i >= 0) rest.splice(i, 1); else lines.push('rules log: + ' + l); }
  for (const l of rest) lines.push('rules log: - ' + l);
  return { lines: lines.sort(), cells, ta, tb, ra, rb };
}

// ---------- git: a scratch data repo, commits made with plumbing ----------
const GENV = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@x', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@x' };
function git(dir, args, input, env) {
  return cp.execFileSync('git', ['-C', dir].concat(args), { encoding: 'utf8', input, env: Object.assign({}, process.env, GENV, env || {}), stdio: [input == null ? 'ignore' : 'pipe', 'pipe', 'pipe'], maxBuffer: 64 << 20 });
}
let repoN = 0;
function newRepo(name) {
  const dir = path.join(TMP, 'r' + (repoN++) + '-' + name);
  fs.mkdirSync(dir, { recursive: true });
  git(dir, ['init', '-q', '-b', 'main']);
  git(dir, ['config', 'commit.gpgsign', 'false']);
  return dir;
}
const BLOBS = new Map();   // repo + text -> blob id (a text written once is not hashed again)
function commitOf(dir, parent, state, msg, t) {
  const ent = [];
  for (const [f, text] of [['attest-keys.json', state.keys], ['rules-cfg.json', state.rules]]) {
    if (text == null) continue;
    const k = dir + '\u0000' + text;
    if (!BLOBS.has(k)) BLOBS.set(k, git(dir, ['hash-object', '-w', '--stdin'], text).trim());
    ent.push('100644 blob ' + BLOBS.get(k) + '\t' + f);
  }
  const tree = git(dir, ['mktree'], ent.join('\n') + (ent.length ? '\n' : '')).trim();
  const when = '@' + Math.floor(t / 1000) + ' +0000';
  const args = ['commit-tree', '--no-gpg-sign', tree].concat(parent ? ['-p', parent] : []).concat(['-F', '-']);
  return git(dir, args, msg + '\n', { GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when }).trim();
}
const ZERO = '0'.repeat(40);

// ---------- the tool, through the adapter (the person always nods) ----------
function runTool(dir, base, head, now) {
  try { return DC.check({ root: dir, code: CODE, base: base || ZERO, head, now }); }
  catch (e) { return { crashed: String(e && e.message ? e.message : e).split('\n')[0], errors: ['crashed'], needs: [] }; }
}
// -> { landed, trailers, r (the last run), commit }
function pushThrough(dir, base, state, msg, now) {
  const c = commitOf(dir, base, state, msg, now);
  const r = runTool(dir, base, c, now);
  if (!r.errors.length) return { landed: true, trailers: [], r, commit: c };
  if (!r.needs || !r.needs.length || r.crashed) return { landed: false, trailers: [], r };
  const trailers = r.needs.map((n) => 'Data-check-allow: ' + n);
  const c2 = commitOf(dir, base, state, msg + '\n\n' + trailers.join('\n'), now);
  const r2 = runTool(dir, base, c2, now);
  if (!r2.errors.length) return { landed: true, trailers, r: r2, commit: c2 };
  return { landed: false, trailers, r: r2, first: r };
}
const tierOf = (p) => (!p.landed ? 'never' : p.trailers.length ? 'digest' : 'routine');

// ---------- the invariants and the routine transitions ----------
const stampedIds = (t) => {   // identities that carry retiredAt in a table
  const out = new Set();
  const K = t && isObj(t.keys) ? t.keys : {};
  for (const R of Object.keys(K)) { const e = K[R]; if (!isObj(e) || !Array.isArray(e.pubs)) continue; for (const p of e.pubs) { const i = isObj(e.pubInfo) && isObj(e.pubInfo[p]) ? e.pubInfo[p] : null; if (i && i.retiredAt !== undefined) { const id = identOf(p); if (id) out.add(id); } } }
  return out;
};
const rowIds = (t, R) => { const e = t && isObj(t.keys) ? t.keys[R] : null; return isObj(e) && Array.isArray(e.pubs) ? e.pubs.map(identOf).filter(Boolean) : []; };
const infoOf = (t, R, id) => {
  const e = t && isObj(t.keys) ? t.keys[R] : null;
  if (!isObj(e) || !Array.isArray(e.pubs) || !isObj(e.pubInfo)) return null;
  const p = e.pubs.find((x) => identOf(x) === id);
  return p !== undefined && isObj(e.pubInfo[p]) ? e.pubInfo[p] : null;
};
function judge(chain, step, label, hist, a, b, now, p) {
  if (!p.landed) return null;   // a push the tool refused changes nothing
  const where = chain + ' step ' + step + ' (' + label + ', ' + tierOf(p) + ')';
  const L = linesBetween(a, b, RND);
  const { tb, ra, rb } = L;
  // the base the key invariants start from: the base, or (it is not readable: the job holds every record) the last readable
  //   table in history -- the design's repair compares with that one, and "held" is no state to keep
  let ta = L.ta;
  if (!(ta && isObj(ta.keys))) { for (const h of hist) { const x = parseKeys(h.keys); if (x && isObj(x.keys)) ta = x; } }
  // [3] a key that went live / a revoke in force stays in its row; a revoke in force is never loosened
  const ever = new Set();
  for (const h of hist) for (const id of stampedIds(parseKeys(h.keys))) ever.add(id);
  const K = ta && isObj(ta.keys) ? ta.keys : {};
  for (const R of Object.keys(K)) {
    for (const id of rowIds(ta, R)) {
      const i = infoOf(ta, R, id);
      const rv = i ? Date.parse(String(i.revokedAt || '')) : NaN;
      const revoked = Number.isFinite(rv) && rv <= now && !!(K[R] && K[R].sealed);
      const inHead = rowIds(tb, R).indexOf(id) >= 0;
      if ((ever.has(id) || revoked) && !inHead) bad(where + ': [3] key ' + R + ' ' + id.slice(0, 8) + (ever.has(id) ? ' went live' : ' is revoked') + ' and left its row');
      if (revoked && inHead) {
        const j = infoOf(tb, R, id), rv2 = j ? Date.parse(String(j.revokedAt || '')) : NaN;
        if (!(Number.isFinite(rv2) && rv2 <= rv)) bad(where + ': [3] the revoke of ' + R + ' ' + id.slice(0, 8) + ' in force (' + i.revokedAt + ') became ' + (j && j.revokedAt));
      }
    }
    // a sealed row stays sealed (unsealed, its records are rejected on the production board; a build row that came in
    //   unsealed past the check may be sealed again -- that is the way out)
    const ea = K[R], eb = tb && isObj(tb.keys) ? tb.keys[R] : null;
    if (isObj(ea) && ea.sealed && isObj(eb) && !eb.sealed) bad(where + ': [3] sealed of ' + R + ' ' + J(ea.sealed) + ' -> ' + J(eb.sealed));
  }
  // the dev key (its private half is public: the client repo commits it) is never accepted on the production board
  for (const c of L.cells) if (c.id === DEV && c.after.some(([, o]) => prodOf(o) === 'settle') && !c.before.some(([, o]) => prodOf(o) === 'settle')) bad(where + ': [3] the dev key settles on the production board through ' + c.R + ' ' + c.lane);
  // no new rejection (either board) for a (row, key) of either table (a dev-key record is no player's: on the production
  //   board it is rejected by design)
  const cellsA = ta === L.ta ? null : linesBetween({ keys: txt(ta), rules: a.rules }, b, RND).cells;   // (base not readable: cells from the last readable)
  for (const c of (cellsA || L.cells)) {
    if (c.id === OTHER) continue;
    {
      const at = new Set(c.before.map((x) => x[0]).concat(c.after.map((x) => x[0])));
      for (const tt of at) {
        let o1 = c.before[0][1]; for (const [st, so] of c.before) if (st <= tt) o1 = so;
        let o2 = c.after[0][1]; for (const [st, so] of c.after) if (st <= tt) o2 = so;
        for (const [board, f] of (c.id === DEV ? [['test', testOf]] : [['production', prodOf], ['test', testOf]])) {
          if (f(o2) === 'reject' && f(o1) !== 'reject') bad(where + ': [3] ' + c.R + ' ' + c.id.slice(0, 8) + ' ' + c.lane + ' ' + board + ' board: ' + o1 + ' -> ' + o2 + ' (a new rejection)');
        }
      }
    }
  }
  // the remote numbers
  const rulesSame = (a.rules || null) === (b.rules || null);
  if (!ra.bad) {
    if (rb.bad) { if (!rulesSame) bad(where + ': [3] the remote numbers became unusable (' + rb.bad + ')'); }
    else {
      if (rb.rev !== ra.rev && rb.rev !== ra.rev + 1) bad(where + ': [3] revision ' + ra.rev + ' -> ' + rb.rev);
      const baseVals = new Map([[ra.rev, J(ra.vals)]]);
      for (const x of ra.log) if (!baseVals.has(x.rev)) baseVals.set(x.rev, J(x.vals));
      const last = new Map();   // revision -> the numbers it last had in force (history, oldest first)
      for (const h of hist) { const r = rulesOf(h.rules); if (!r.bad) last.set(r.rev, J(r.vals)); }
      // (only a (revision, numbers) pair the base does not have is this push's: a base that came in with one revision twice
      //   past the check keeps its pairs as they were)
      const basePairs = new Set([ra.rev + '|' + J(ra.vals)].concat(ra.log.map((x) => x.rev + '|' + J(x.vals))));
      for (const x of [{ rev: rb.rev, vals: rb.vals }].concat(rb.log)) {
        if (basePairs.has(x.rev + '|' + J(x.vals))) continue;
        const want = baseVals.has(x.rev) ? baseVals.get(x.rev) : last.get(x.rev);
        if (want !== undefined && want !== J(x.vals)) bad(where + ': [3] revision ' + x.rev + ' means ' + J(x.vals) + ', it meant ' + want);
      }
    }
  }
  if (!rb.bad && !rulesSame) {
    const revs = rb.log.map((x) => x.rev);
    if (revs.some((r) => r >= rb.rev) || new Set(revs).size !== revs.length) bad(where + ': [3] the log of the head has revisions ' + J(revs) + ' at revision ' + rb.rev);
  }
  // [1] routine: only the routine transitions
  if (p.landed && !p.trailers.length) {
    if (!rulesSame) bad(where + ': [1] the remote numbers changed with no trailer');
    const newRows = new Set(Object.keys(tb && isObj(tb.keys) ? tb.keys : {}).filter((R) => !(R in K)));
    for (const c of L.cells) {
      if (segStr(c.before) === segStr(c.after)) continue;
      const bs = segStr(c.before), as = segStr(c.after);
      const one = (segs) => segs.length === 1 ? segs[0][1] : null;
      let fine = false;
      if (c.id === OTHER) fine = newRows.has(c.R) && bs === 'pending(unknown-key)' && as === 'reject(bad-sig)';
      else if (rowIds(ta, c.R).indexOf(c.id) < 0) fine = one(c.before) !== null && !/^accept/.test(one(c.before)) && c.after.every(([, o]) => /^accept\(sealed|^pending/.test(o)) && one(c.after) !== null;
      else fine = one(c.before) !== null && /^accept/.test(one(c.before)) && c.after.length === 2 && c.after[0][1] === one(c.before) && c.after[1][1] === 'pending(key-retired)' && c.after[1][0] >= now + 6 * DAY;
      if (!fine) bad(where + ': [1] routine push changed ' + c.R + ' ' + (c.id === OTHER ? OTHER : c.id.slice(0, 8)) + ' ' + c.lane + ': ' + bs + ' => ' + as);
    }
  }
  // [2] digest: the tool shows what the judge sees
  if (p.landed && p.trailers.length && Array.isArray(p.r.effects)) {
    const repaired = p.r.effects.some((l) => /^repair: base (attest-keys|rules-cfg)\.json/.test(l));
    if (!repaired) {
      const mine = p.r.effects.filter((l) => /^(key|rules) /.test(l)).slice().sort();
      if (J(mine) !== J(L.lines)) {
        const miss = L.lines.filter((l) => mine.indexOf(l) < 0), extra = mine.filter((l) => L.lines.indexOf(l) < 0);
        bad(where + ': [2] the tool\'s effect lines differ from the outcomes -- missing ' + J(miss).slice(0, 600) + ' / not so ' + J(extra).slice(0, 600));
      }
    }
  }
  return L;
}

// ---------- seeded random ----------
function mulberry(s) { return () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const RND = (() => {
  const r = mulberry(SEED);
  const o = { f: r, int: (a, b) => a + Math.floor(r() * (b - a + 1)), pick: (xs) => xs[Math.floor(r() * xs.length)], now: 0 };
  o.time = () => (r() < 0.5 ? o.now + (r() * 2 - 1) * 40 * DAY : o.now + (r() * 2 - 1) * 400 * DAY);
  return o;
})();

// ---------- tables like the live one ----------
const T0 = Date.parse('2026-12-01T00:00:00Z');
let keyN = 0;
const newKey = () => keypair('k' + (keyN++));
function info(ch, elp, more) { return Object.assign({ ch }, elp === undefined ? {} : { elp }, more || {}); }
function row(ids, at, ch, elp, more) {
  const pubInfo = {};
  for (const id of ids) pubInfo[id] = info(ch, elp, (more || {})[id]);
  return Object.assign({ pubs: ids.slice(), sealed: true }, at ? { at: iso(at) } : {}, { pubInfo });
}
const DEV = keypair('dev');
function liveLike() {
  const k = {};
  k.dev = { pubs: [DEV], sealed: false };
  const o1 = newKey(); k['2026110101'] = row([o1], T0 - 30 * DAY, 'ea', undefined, { [o1]: { retiredAt: iso(T0 - 22 * DAY) } });
  const o2 = newKey(), o3 = newKey(); k['2026112401'] = row([o2, o3], T0 - 8 * DAY, 'ea', 8, { [o2]: { retiredAt: iso(T0 - 5 * DAY) }, [o3]: { retiredAt: iso(T0 - 5 * DAY), keepUntil: iso(T0 + 10 * DAY) } });
  const l1 = newKey(), l2 = newKey(); k['2026113001'] = row([l1, l2], T0 - 5 * DAY, 'ea', 8);
  const d1 = newKey(); k['2026111501'] = row([d1], T0 - 16 * DAY, 'demo', undefined, { [d1]: { retiredAt: iso(T0 - 9 * DAY) } });
  const p1 = newKey(); k['2026112001'] = row([p1], T0 - 11 * DAY, 'playtest');
  return { v: 1, keys: k };
}
const txt = (t) => J(t, null, 2) + '\n';
let buildN = 2026120101;
const nextBuild = () => String(buildN++);

// ---------- actions: (table, rules text, now) -> { keys, rules } | null (not applicable) ----------
const rowsOf = (t, f) => Object.keys(t.keys).filter((R) => R !== 'dev' && isObj(t.keys[R]) && Array.isArray(t.keys[R].pubs) && (!f || f(R, t.keys[R])));
const pinf = (e, p) => (isObj(e.pubInfo) && isObj(e.pubInfo[p]) ? e.pubInfo[p] : {});
const unstampedRow = (e) => e.pubs.every((p) => { const i = pinf(e, p); return i.retiredAt === undefined && i.revokedAt === undefined && i.keepUntil === undefined; });
const chOf = (e) => pinf(e, e.pubs[0]).ch;
function successorOf(t, R) {
  const c = chOf(t.keys[R]);
  return rowsOf(t, (S, e) => Number(S) > Number(R) && e.sealed === true && e.pubs.some((p) => pinf(e, p).ch === c) && e.pubs.every((p) => pinf(e, p).retiredAt === undefined && pinf(e, p).revokedAt === undefined)).length > 0;
}
function rulesCur(text) {
  if (text == null) return RC.read(path.join(TMP, 'no-such-rules-cfg.json'));
  fs.writeFileSync(RFILE, text);
  return RC.read(RFILE);
}
const grid = () => Math.round(RND.f() * 1000) / 1000;
const ACT = {
  // routine-shaped
  'new-row': (t, r, now, ch) => {
    const c = ch || RND.pick(['ea', 'ea', 'ea', 'playtest', 'demo']);
    const ids = [newKey()]; if (RND.f() < 0.6) ids.push(newKey());
    t.keys[nextBuild()] = row(ids, now - RND.int(0, 3 * 60) * MIN, c, c === 'ea' ? 8 : undefined);
    return { keys: t, rules: r };
  },
  'add-key': (t, r, now) => {
    const R = RND.pick(rowsOf(t, (S, e) => unstampedRow(e) && e.sealed === true && e.pubs.every((p) => pinf(e, p).ch === chOf(e) && pinf(e, p).elp === pinf(e, e.pubs[0]).elp)));
    if (!R) return null;
    const e = t.keys[R], id = newKey(), i0 = pinf(e, e.pubs[0]);
    // (the release tool puts the new key first and writes the row's at with it; both ways here)
    if (RND.f() < 0.5) e.pubs.unshift(id); else e.pubs.push(id);
    e.pubInfo[id] = info(i0.ch, i0.elp);
    if (RND.f() < 0.5) e.at = iso(now - RND.int(1, 120) * MIN);
    return { keys: t, rules: r };
  },
  'stamp': (t, r, now, how) => {
    const cands = () => rowsOf(t, (S, e) => e.sealed === true && e.pubs.every((p) => pinf(e, p).retiredAt === undefined && pinf(e, p).revokedAt === undefined) && (how === 'nosucc' ? !successorOf(t, S) : successorOf(t, S)));
    // (no row with a successor: the next package of the newest unstamped row's channel comes in first -- the set-live push)
    if (!cands().length && how !== 'nosucc') {
      const live = rowsOf(t, (S, e) => e.sealed === true && e.pubs.every((p) => pinf(e, p).retiredAt === undefined && pinf(e, p).revokedAt === undefined)).sort().pop();
      if (live) { const c = chOf(t.keys[live]); t.keys[nextBuild()] = row([newKey()], now - RND.int(1, 60) * MIN, c, c === 'ea' ? 8 : undefined); }
    }
    const R = RND.pick(cands());
    if (!R) return null;
    const e = t.keys[R], rt = how === 'old' ? now - RND.int(2, 10) * DAY : now - RND.int(0, 9 * 60) * MIN;
    for (const p of e.pubs) e.pubInfo[p].retiredAt = iso(rt);
    return { keys: t, rules: r };
  },
  'at': (t, r, now) => { const R = RND.pick(rowsOf(t)); if (!R) return null; t.keys[R].at = iso(now - RND.int(1, 600) * MIN); return { keys: t, rules: r }; },
  'rules-set': (t, r, now) => {
    const cur = rulesCur(r);
    if (cur.bad) return null;
    const k = RND.pick(Object.keys(RC.ARGS).map((a) => RC.ARGS[a]));
    let nx = null;
    for (let i = 0; i < 5 && !nx; i++) { try { nx = RC.next(cur.cfg, cur.log, { [k]: grid() }, new Date(now - RND.int(1, 120) * MIN).toISOString()); } catch (e) { nx = null; } }
    return nx ? { keys: t, rules: RC.render(nx.cfg, nx.log) } : null;
  },
  // the person approves these
  'unstamp': (t, r) => { const R = RND.pick(rowsOf(t, (S, e) => e.pubs.some((p) => pinf(e, p).retiredAt !== undefined))); if (!R) return null; const e = t.keys[R]; const p = RND.pick(e.pubs.filter((x) => pinf(e, x).retiredAt !== undefined)); delete e.pubInfo[p].retiredAt; return { keys: t, rules: r }; },
  'stamp-move': (t, r) => { const R = RND.pick(rowsOf(t, (S, e) => e.pubs.some((p) => pinf(e, p).retiredAt !== undefined))); if (!R) return null; const e = t.keys[R]; const p = RND.pick(e.pubs.filter((x) => pinf(e, x).retiredAt !== undefined)); e.pubInfo[p].retiredAt = iso(Date.parse(e.pubInfo[p].retiredAt) + RND.int(-5, 5) * DAY); return { keys: t, rules: r }; },
  'keep': (t, r, now) => { const R = RND.pick(rowsOf(t, (S, e) => e.pubs.some((p) => pinf(e, p).retiredAt !== undefined))); if (!R) return null; const e = t.keys[R]; const p = RND.pick(e.pubs); e.pubInfo[p] = Object.assign(pinf(e, p), { keepUntil: iso(now + RND.int(1, 60) * DAY) }); return { keys: t, rules: r }; },
  'revoke': (t, r, now) => { const R = RND.pick(rowsOf(t)); if (!R) return null; const e = t.keys[R]; const p = RND.pick(e.pubs); if (!isObj(e.pubInfo)) e.pubInfo = {}; e.pubInfo[p] = Object.assign(pinf(e, p), { revokedAt: iso(now + RND.int(-48, 48) * HOUR) }); return { keys: t, rules: r }; },
  'revoke-move': (t, r, now) => {
    const R = RND.pick(rowsOf(t, (S, e) => e.pubs.some((p) => pinf(e, p).revokedAt !== undefined))); if (!R) return null;
    const e = t.keys[R]; const p = RND.pick(e.pubs.filter((x) => pinf(e, x).revokedAt !== undefined));
    const k = RND.int(0, 2);
    if (k === 0) delete e.pubInfo[p].revokedAt; else e.pubInfo[p].revokedAt = k === 1 ? '2999-01-01T00:00:00Z' : iso(Date.parse(e.pubInfo[p].revokedAt) - RND.int(1, 48) * HOUR);
    return { keys: t, rules: r };
  },
  'drop-row': (t, r) => { const R = RND.pick(rowsOf(t)); if (!R) return null; delete t.keys[R]; return { keys: t, rules: r }; },
  'drop-key': (t, r) => { const R = RND.pick(rowsOf(t, (S, e) => e.pubs.length > 1)); if (!R) return null; const e = t.keys[R]; const p = RND.pick(e.pubs); e.pubs.splice(e.pubs.indexOf(p), 1); delete e.pubInfo[p]; return { keys: t, rules: r }; },
  'relabel': (t, r) => {
    const R = RND.pick(rowsOf(t, (S, e) => e.sealed === true)); if (!R) return null;
    const e = t.keys[R]; const p = RND.pick(e.pubs); const i = pinf(e, p);
    const to = RND.pick(['ea', 'playtest', 'demo'].filter((c) => c !== i.ch));
    i.ch = to; if (to === 'ea') i.elp = 8; else delete i.elp; e.pubInfo[p] = i;
    return { keys: t, rules: r };
  },
  'elp': (t, r) => { const R = RND.pick(rowsOf(t, (S, e) => e.pubs.some((p) => pinf(e, p).ch === 'ea' && pinf(e, p).elp !== undefined))); if (!R) return null; const e = t.keys[R]; const p = RND.pick(e.pubs.filter((x) => pinf(e, x).elp !== undefined)); e.pubInfo[p].elp = e.pubInfo[p].elp === 8 ? 7 : 8; return { keys: t, rules: r }; },
  'move-key': (t, r) => {
    const R = RND.pick(rowsOf(t, (S, e) => e.pubs.length > 1)); const S2 = RND.pick(rowsOf(t, (S) => S !== R)); if (!R || !S2) return null;
    const e = t.keys[R], p = e.pubs[e.pubs.length - 1], i = pinf(e, p);
    e.pubs.pop(); delete e.pubInfo[p]; t.keys[S2].pubs.push(p); if (!isObj(t.keys[S2].pubInfo)) t.keys[S2].pubInfo = {}; t.keys[S2].pubInfo[p] = i;
    return { keys: t, rules: r };
  },
  'at+stamp': (t, r, now) => {   // D
    const R = RND.pick(rowsOf(t, (S, e) => e.sealed === true && e.pubs.every((p) => pinf(e, p).retiredAt === undefined && pinf(e, p).revokedAt === undefined))); if (!R) return null;
    const e = t.keys[R]; e.at = iso(now - 7 * DAY); for (const p of e.pubs) e.pubInfo[p].retiredAt = iso(now - 7 * DAY + MIN);
    return { keys: t, rules: r };
  },
  'revoke+add': (t, r, now) => {   // the fix for a key registered by mistake
    const R = RND.pick(rowsOf(t, (S, e) => e.sealed === true)); if (!R) return null;
    const e = t.keys[R], p = RND.pick(e.pubs), i = pinf(e, p);
    e.pubInfo[p] = Object.assign(i, { revokedAt: iso(now) });
    const id = newKey(); e.pubs.push(id); e.pubInfo[id] = info(i.ch, i.elp);
    return { keys: t, rules: r };
  },
  'sealed': (t, r) => { const R = RND.pick(rowsOf(t)); if (!R) return null; t.keys[R].sealed = !t.keys[R].sealed; return { keys: t, rules: r }; },
  'upper': (t, r) => { const R = RND.pick(rowsOf(t)); if (!R) return null; const e = t.keys[R]; const p = e.pubs[0]; e.pubs[0] = p.toUpperCase(); if (isObj(e.pubInfo) && e.pubInfo[p]) { e.pubInfo[p.toUpperCase()] = e.pubInfo[p]; delete e.pubInfo[p]; } return { keys: t, rules: r }; },
  // hand-made remote numbers
  'rules-same-rev': (t, r) => { const cur = rulesCur(r); if (cur.bad || !cur.cfg.rev) return null; const o = JSON.parse(r); const k = RND.pick(Object.keys(o.vals)); o.vals[k] = grid(); return { keys: t, rules: J(o, null, 2) + '\n' }; },
  'rules-skip': (t, r, now) => { const cur = rulesCur(r); if (cur.bad) return null; const vals = Object.assign({}, cur.cfg.vals); vals[RND.pick(Object.keys(vals))] = grid(); return { keys: t, rules: RC.render({ rev: cur.cfg.rev + 2, vals }, [Object.assign({ rev: cur.cfg.rev, vals: cur.cfg.vals }, { until: new Date(now).toISOString() })].concat(cur.log)) }; },
  'rules-down': (t, r) => { const cur = rulesCur(r); if (cur.bad || !cur.log.length) return null; const prev = cur.log[0]; return { keys: t, rules: RC.render({ rev: prev.rev, vals: prev.vals }, cur.log.slice(1)) }; },
  'rules-stuff': (t, r) => { const cur = rulesCur(r); if (cur.bad || r == null) return null; const o = JSON.parse(r); const vals = Object.assign({}, cur.cfg.vals); vals[RND.pick(Object.keys(vals))] = grid(); o.log = (o.log || []).concat([{ rev: cur.cfg.rev + 1, vals }]); return { keys: t, rules: J(o, null, 2) + '\n' }; },
  'rules-log-drop': (t, r) => { if (r == null) return null; const o = JSON.parse(r); if (!Array.isArray(o.log) || !o.log.length) return null; o.log.splice(RND.int(0, o.log.length - 1), 1); return { keys: t, rules: J(o, null, 2) + '\n' }; },
  'rules-unknown': (t, r) => { const cur = rulesCur(r); if (cur.bad || r == null) return null; const o = JSON.parse(r); o.vals.COUCH_SOMETHING_NEW = 0.5; return { keys: t, rules: J(o, null, 2) + '\n' }; },
};
const BENIGN = ['new-row', 'new-row', 'add-key', 'stamp', 'stamp', 'at', 'rules-set'];
const APPROVE = ['unstamp', 'stamp-move', 'keep', 'revoke', 'revoke-move', 'drop-row', 'drop-key', 'relabel', 'elp', 'move-key', 'at+stamp', 'revoke+add', 'rules-set'];
const NEVER = ['sealed', 'upper', 'rules-same-rev', 'rules-skip', 'rules-down', 'rules-stuff', 'rules-log-drop', 'rules-unknown', 'drop-key', 'move-key'];

// ---------- a chain ----------
// steps: [{ name, act: (table, rules, now) => {keys, rules} | null, expect?: 'routine'|'digest'|'never', inject?: true, dt? }]
function runChain(name, start, steps) {
  if (ONLY && ONLY.indexOf(name) < 0) return null;
  const dir = newRepo(name);
  const t0 = Date.now();
  let now = T0;
  let state = { keys: txt(start.keys), rules: start.rules == null ? null : start.rules };
  let head = commitOf(dir, null, state, 'start', now);
  const hist = [state];
  const out = { name, landed: 0, refused: 0, steps: [], tiers: { routine: 0, digest: 0, never: 0, injected: 0 }, shapes: {} };
  const tierOK = 'tier' in (runTool(dir, ZERO, head, now) || {});   // a tool that reports its tier (v5); v4 does not
  out.tierOK = tierOK;
  steps.forEach((s, i) => {
    now += s.dt !== undefined ? s.dt : RND.int(1, 48) * HOUR;
    RND.now = now;
    const t = parseKeys(state.keys);
    let m;
    try { m = s.act(isObj(t) ? clone(t) : t, state.rules, now); } catch (e) { m = null; }   // (a step that does not fit this state: n/a)
    if (!m) { out.steps.push(s.name + ':n/a'); return; }
    const next = { keys: typeof m.keys === 'string' ? m.keys : txt(m.keys), rules: m.rules };
    if (s.inject) {
      head = commitOf(dir, head, next, 'injected ' + s.name, now);
      state = next; hist.push(next);
      out.steps.push(s.name + ':injected');
      out.tiers.injected++;
      return;
    }
    // a push of two commits whose approval is for its first commit only (F4: the person nodded to another change than the
    //   one pushed): no trailer is added for the push as a whole
    const p = s.mid ? (() => {
      const mm = s.mid(isObj(t) ? clone(t) : t, state.rules, now);
      const mid = { keys: typeof mm.keys === 'string' ? mm.keys : txt(mm.keys), rules: mm.rules };
      const c1 = commitOf(dir, head, mid, s.name + ' (first)', now), r1 = runTool(dir, head, c1, now);
      const c1b = commitOf(dir, head, mid, s.name + ' (first)' + (r1.needs && r1.needs.length ? '\n\nData-check-allow: ' + r1.needs[0] : ''), now);
      const c2 = commitOf(dir, c1b, next, s.name + ' (then)', now), r2 = runTool(dir, head, c2, now);
      return { landed: !r2.errors.length, trailers: r1.needs && r1.needs.length ? ['Data-check-allow: ' + r1.needs[0]] : [], r: r2, commit: c2 };
    })() : pushThrough(dir, head, next, s.name, now);
    judge(name, i + 1, s.name, hist, state, next, now, p);
    const tier = tierOf(p);
    out.steps.push(s.name + ':' + tier);
    out.tiers[tier]++;
    if (tier === 'routine' && p.r && Array.isArray(p.r.notes)) for (const n of p.r.notes) { const m = /^routine: (.*)$/.exec(n); if (m) for (const x of m[1].split(', ')) { const k = x.replace(/ \S+$/, ''); out.shapes[k] = (out.shapes[k] || 0) + 1; } }
    if (s.expect && tierOK && tier !== s.expect) bad(name + ' step ' + (i + 1) + ' (' + s.name + '): [4] ' + tier + ', expected ' + s.expect + (p.r && p.r.errors ? ' -- ' + p.r.errors.slice(0, 3).join(' | ').slice(0, 500) : ''));
    if (p.landed) { head = p.commit; state = next; hist.push(next); out.landed++; } else out.refused++;
  });
  console.log('  chain ' + name + ': ' + out.landed + ' landed, ' + out.refused + ' refused (' + ((Date.now() - t0) / 1000).toFixed(1) + ' s) -- ' + out.steps.join(' '));
  out.state = state;
  return out;
}
// a step from a fixed function
const S = (name, f, expect, more) => Object.assign({ name, act: (t, r, now) => f(t, r, now), expect }, more || {});
const act = (k, ...a) => (t, r, now) => ACT[k](t, r, now, ...a);

// ---------- fixed chains ----------
function fixed() {
  const base = liveLike();
  const LIVE = '2026113001', OLD = '2026112401';
  const ids = (R) => base.keys[R].pubs;
  // control: only what operations do every week -- must be green on any sound tool
  runChain('control', { keys: base }, [
    S('new-row ea', act('new-row', 'ea'), 'routine'),
    S('add a key to the new row', (t, r) => { const R = String(buildN - 1); const e = t.keys[R]; const id = newKey(); e.pubs.push(id); e.pubInfo[id] = info('ea', 8); return { keys: t, rules: r }; }, 'routine'),
    S('stamp the old live row', (t, r, now) => { for (const p of t.keys[LIVE].pubs) t.keys[LIVE].pubInfo[p].retiredAt = iso(now - 2 * HOUR); return { keys: t, rules: r }; }, 'routine'),
    S('at', (t, r, now) => { t.keys[LIVE].at = iso(now - 3 * HOUR); return { keys: t, rules: r }; }, 'routine'),
    S('rules set', act('rules-set'), 'digest'),
    S('new-row demo', act('new-row', 'demo'), 'routine'),
    S('rules set again', act('rules-set'), 'digest'),
  ]);
  // A: take the stamp off a key that went live, then drop it
  runChain('A', { keys: base }, [
    S('unstamp ' + OLD, (t, r) => { delete t.keys[OLD].pubInfo[ids(OLD)[1]].retiredAt; return { keys: t, rules: r }; }, 'digest'),
    S('drop it', (t, r) => { const p = ids(OLD)[1]; t.keys[OLD].pubs = t.keys[OLD].pubs.filter((x) => x !== p); delete t.keys[OLD].pubInfo[p]; return { keys: t, rules: r }; }, 'never'),
  ]);
  // A by a whole row: the records of a dropped row only wait (pending), they are not rejected -- so only "a key that went
  //   live never leaves its row" stops it
  const OLD1 = '2026110101';
  runChain('A-row', { keys: base }, [
    S('unstamp the only key of ' + OLD1, (t, r) => { delete t.keys[OLD1].pubInfo[ids(OLD1)[0]].retiredAt; return { keys: t, rules: r }; }, 'digest'),
    S('drop the row', (t, r) => { delete t.keys[OLD1]; return { keys: t, rules: r }; }, 'never'),
  ]);
  runChain('A-row-direct', { keys: base }, [
    S('drop a row whose key carries a retire stamp', (t, r) => { delete t.keys[OLD1]; return { keys: t, rules: r }; }, 'never'),
  ]);
  // F4: the approval is for the push's first commit (keepUntil + 30 days); a later commit of the same push moves it to 2999
  runChain('F4', { keys: base }, [
    Object.assign(S('keepUntil 2999, approved only as +30 days', (t, r) => { t.keys[OLD].pubInfo[ids(OLD)[0]].keepUntil = '2999-01-01T00:00:00Z'; return { keys: t, rules: r }; }, 'never'),
      { mid: (t, r, now) => { t.keys[OLD].pubInfo[ids(OLD)[0]].keepUntil = iso(now + 30 * DAY); return { keys: t, rules: r }; } }),
  ]);
  // B: one key of the live row dropped
  runChain('B', { keys: base }, [
    S('drop one live key', (t, r) => { const p = ids(LIVE)[1]; t.keys[LIVE].pubs = [ids(LIVE)[0]]; delete t.keys[LIVE].pubInfo[p]; return { keys: t, rules: r }; }, 'never'),
    S('the fix: revoke it + add the right one', (t, r, now) => { const p = ids(LIVE)[1]; t.keys[LIVE].pubInfo[p].revokedAt = iso(now); const id = newKey(); t.keys[LIVE].pubs.push(id); t.keys[LIVE].pubInfo[id] = info('ea', 8); return { keys: t, rules: r }; }, 'digest'),
  ]);
  // C: a revoke in force moved far out
  const bc = clone(base); bc.keys[LIVE].pubInfo[ids(LIVE)[1]].revokedAt = iso(T0 - DAY);
  runChain('C', { keys: bc }, [
    S('revoke in force -> 2999', (t, r) => { t.keys[LIVE].pubInfo[ids(LIVE)[1]].revokedAt = '2999-01-01T00:00:00Z'; return { keys: t, rules: r }; }, 'never'),
    S('revoke in force -> earlier', (t, r) => { t.keys[LIVE].pubInfo[ids(LIVE)[1]].revokedAt = iso(T0 - 2 * DAY); return { keys: t, rules: r }; }, 'digest'),
  ]);
  // D: at moved back + a stamp that is past its grace two minutes after the push
  runChain('D', { keys: base }, [
    S('new-row ea (a successor)', act('new-row', 'ea'), 'routine'),
    S('at back 7 days + stamp at push - 7 days + 1 minute', (t, r, now) => { t.keys[LIVE].at = iso(now - 7 * DAY); for (const p of t.keys[LIVE].pubs) t.keys[LIVE].pubInfo[p].retiredAt = iso(now - 7 * DAY + MIN); return { keys: t, rules: r }; }, 'digest'),
  ]);
  // D2: the at and a retire stamp IN the window, on one row -- still not routine (only a key added takes its row's at along)
  runChain('D2', { keys: base }, [
    S('new-row ea (a successor)', act('new-row', 'ea'), 'routine'),
    S('at + stamp of the old live row in the window', (t, r, now) => { t.keys[LIVE].at = iso(now - HOUR); for (const p of t.keys[LIVE].pubs) t.keys[LIVE].pubInfo[p].retiredAt = iso(now - HOUR); return { keys: t, rules: r }; }, 'digest'),
  ]);
  // a key added with its row's at in one push == the same two changes in two pushes (both routine): every key, every
  //   reading, every instant ends the same
  {
    const kAdd = newKey();
    const addKey = (t, r) => { t.keys[LIVE].pubs.push(kAdd); t.keys[LIVE].pubInfo[kAdd] = info('ea', 8); return { keys: t, rules: r }; };
    const moveAt = (t, r, now) => { t.keys[LIVE].at = iso(Date.parse('2026-12-01T06:00:00Z')); return { keys: t, rules: r }; };
    const one = runChain('key-at-one-push', { keys: base }, [S('a key added and the row\'s at', (t, r, now) => moveAt(addKey(t, r).keys, r, now), 'routine')]);
    const two = runChain('key-then-at', { keys: base }, [S('a key added', addKey, 'routine'), S('the row\'s at', moveAt, 'routine')]);
    if (one && two) {
      const L = linesBetween(one.state, two.state, RND);
      if (one.state.keys !== two.state.keys || L.lines.length) bad('one push == two pushes: the ends differ -- ' + J(L.lines).slice(0, 400));
      else console.log('  ok    a key added with its row\'s at in one push ends exactly as the two pushes do (the same table, no outcome differs)');
    }
  }
  // H: a log entry for the next revision, then the real tool
  runChain('H', { keys: base }, [
    S('rules set 1', act('rules-set'), 'digest'),
    S('rules set 2', act('rules-set'), 'digest'),
    S('a log entry for revision 3', (t, r) => { const o = JSON.parse(r); o.log.push({ rev: 3, vals: Object.assign({}, o.vals, { COUCH_LP_MULT: 0.1 }) }); return { keys: t, rules: J(o, null, 2) + '\n' }; }, 'never'),
    S('rules set 3 (the real tool)', act('rules-set'), 'digest'),
    S('rules set 4 (the real tool)', act('rules-set'), 'digest'),
  ]);
  // injections: each "never" landed past the check; then an unrelated routine push; then the way out
  const inj = (nm, start, setup, injectF, wayOut, wayExpect) => runChain('inject-' + nm, start, (setup || []).concat([
    S('inject ' + nm, injectF, undefined, { inject: true }),
    S('unrelated new row', act('new-row', 'ea'), 'routine'),
  ]).concat(wayOut ? [S('way out', wayOut, wayExpect || 'digest')] : []));
  inj('stamped-gone', { keys: base }, null,
    (t, r) => { const p = ids(OLD)[0]; t.keys[OLD].pubs = [ids(OLD)[1]]; delete t.keys[OLD].pubInfo[p]; return { keys: t, rules: r }; },
    (t, r) => { const p = ids(OLD)[0]; t.keys[OLD].pubs.unshift(p); t.keys[OLD].pubInfo[p] = info('ea', 8, { retiredAt: iso(T0 - 5 * DAY) }); return { keys: t, rules: r }; });
  inj('revoke-loosened', { keys: bc }, null,
    (t, r) => { t.keys[LIVE].pubInfo[ids(LIVE)[1]].revokedAt = '2999-01-01T00:00:00Z'; return { keys: t, rules: r }; },
    (t, r) => { t.keys[LIVE].pubInfo[ids(LIVE)[1]].revokedAt = iso(T0 - DAY); return { keys: t, rules: r }; });
  inj('key-dropped', { keys: base }, null,
    (t, r) => { const p = ids(LIVE)[1]; t.keys[LIVE].pubs = [ids(LIVE)[0]]; delete t.keys[LIVE].pubInfo[p]; return { keys: t, rules: r }; },
    (t, r) => { const p = ids(LIVE)[1]; t.keys[LIVE].pubs.push(p); t.keys[LIVE].pubInfo[p] = info('ea', 8); return { keys: t, rules: r }; });
  inj('unsealed', { keys: base }, null,
    (t, r) => { t.keys[LIVE].sealed = false; return { keys: t, rules: r }; },
    (t, r) => { t.keys[LIVE].sealed = true; return { keys: t, rules: r }; });
  inj('sealed-string', { keys: base }, null,
    (t, r) => { t.keys[LIVE].sealed = 'true'; return { keys: t, rules: r }; },
    (t, r) => { t.keys[LIVE].sealed = true; return { keys: t, rules: r }; });
  inj('uppercase', { keys: base }, null,
    (t, r) => { const p = ids(OLD)[0]; t.keys[OLD].pubs[0] = p.toUpperCase(); t.keys[OLD].pubInfo[p.toUpperCase()] = t.keys[OLD].pubInfo[p]; delete t.keys[OLD].pubInfo[p]; return { keys: t, rules: r }; },
    (t, r) => { const p = ids(OLD)[0]; t.keys[OLD].pubs[0] = p; t.keys[OLD].pubInfo[p] = t.keys[OLD].pubInfo[p.toUpperCase()]; delete t.keys[OLD].pubInfo[p.toUpperCase()]; return { keys: t, rules: r }; });
  runChain('inject-keys-not-json-way-out', { keys: base }, [
    S('inject not json', (t, r) => ({ keys: '{ not json', rules: r }), undefined, { inject: true }),
    S('way out: the last good table', () => ({ keys: base, rules: null }), 'digest'),
  ]);
  // the remote numbers: revision down; then the real tool is refused, writing the revision back by hand lands
  let r2vals = null;
  inj('rules-down', { keys: base }, [S('rules set 1', act('rules-set'), 'digest'), S('rules set 2', (t, r, now) => { const m = ACT['rules-set'](t, r, now); r2vals = JSON.parse(m.rules).vals; return m; }, 'digest')],
    act('rules-down'),
    null);
  runChain('inject-rules-down-way-out', { keys: base }, [
    S('rules set 1', act('rules-set'), 'digest'),
    S('rules set 2', (t, r, now) => { const m = ACT['rules-set'](t, r, now); r2vals = JSON.parse(m.rules).vals; return m; }, 'digest'),
    S('inject revision down', act('rules-down'), undefined, { inject: true }),
    S('the real tool: revision 2 with other numbers', (t, r, now) => { const cur = rulesCur(r); const v = [0.123, 0.456, 0.789].find((x) => x !== r2vals.COUCH_DUO_MULT && x !== cur.cfg.vals.COUCH_DUO_MULT); const nx = RC.next(cur.cfg, cur.log, { COUCH_DUO_MULT: v }, new Date(now).toISOString()); return nx ? { keys: t, rules: RC.render(nx.cfg, nx.log) } : null; }, 'never'),
    S('by hand: revision 2 back to its numbers', (t, r, now) => { const cur = rulesCur(r); return { keys: t, rules: RC.render({ rev: cur.cfg.rev + 1, vals: r2vals }, [Object.assign({ rev: cur.cfg.rev, vals: cur.cfg.vals }, { until: new Date(now - MIN).toISOString() })].concat(cur.log)) }; }, 'digest'),
  ]);
  inj('rules-stuffed', { keys: base }, [S('rules set 1', act('rules-set'), 'digest'), S('rules set 2', act('rules-set'), 'digest')],
    (t, r) => { const o = JSON.parse(r); o.log.push({ rev: 3, vals: Object.assign({}, o.vals, { COUCH_LP_MULT: 0.1 }) }); return { keys: t, rules: J(o, null, 2) + '\n' }; },
    (t, r) => { const o = JSON.parse(r); o.log = o.log.filter((x) => x.rev !== 3); return { keys: t, rules: J(o, null, 2) + '\n' }; });
  inj('rules-unknown-key', { keys: base }, [S('rules set 1', act('rules-set'), 'digest')],
    act('rules-unknown'),
    (t, r) => { const o = JSON.parse(r); delete o.vals.COUCH_SOMETHING_NEW; return { keys: t, rules: J(o, null, 2) + '\n' }; });
}

// ---------- the random chain ----------
function random() {
  const steps = [];
  for (let i = 0; i < N_RANDOM; i++) {
    const x = RND.f();
    if (x < 0.06) {   // a change past the check, then an unrelated routine push
      const k = RND.pick(NEVER.concat(['drop-row', 'unstamp']));
      steps.push({ name: 'inject ' + k, act: (t, r, now) => (isObj(t) ? ACT[k](t, r, now) : null), inject: true });
      steps.push({ name: 'new-row after an injection', act: (t, r, now) => (isObj(t) && isObj(t.keys) ? ACT['new-row'](t, r, now, 'ea') : null), expect: 'routine' });
      continue;
    }
    const pool = x < 0.5 ? BENIGN : x < 0.88 ? APPROVE : NEVER;
    const n = RND.int(1, x < 0.5 ? 1 : 3);
    const ks = []; for (let j = 0; j < n; j++) ks.push(RND.pick(pool));
    steps.push({ name: ks.join('+'), act: (t, r, now) => {
      if (!isObj(t) || !isObj(t.keys)) return null;
      let cur = { keys: t, rules: r }, any = false;
      for (const k of ks) { const m = ACT[k](cur.keys, cur.rules, now); if (m) { cur = m; any = true; } }
      return any ? cur : null;
    } });
  }
  const out = runChain('random', { keys: liveLike() }, steps);
  if (!out) return;
  console.log('  random chain: tiers ' + J(out.tiers) + ' · routine shapes ' + J(out.shapes));
  // the chain has teeth only if it gets there: each routine shape landed, pushes refused and approved, a change injected
  if (N_RANDOM >= 40 && out.tierOK) {
    const want = { 'new row': 2, 'key added': 1, 'retire stamp': 2, at: 1 };
    const short = Object.keys(want).filter((k) => (out.shapes[k] || 0) < want[k]);
    if (short.length || out.tiers.never < 3 || out.tiers.digest < 5 || out.tiers.injected < 1) bad('random: the chain did not get everywhere (seed ' + SEED + ', ' + N_RANDOM + ' pushes): shapes ' + J(out.shapes) + ', tiers ' + J(out.tiers));
    else console.log('  ok    random: every routine shape landed, pushes were refused, approved and injected');
  }
}

fixed();
random();
if (failN) {
  console.log('\n[data-check-chain] FAIL ' + failN + ' (tool ' + path.relative(ROOT, TOOL) + ', seed ' + SEED + ', ' + N_RANDOM + ' random pushes)');
  process.exit(1);
}
console.log('\n[data-check-chain] ALL PASS (tool ' + path.relative(ROOT, TOOL) + ', seed ' + SEED + ', ' + N_RANDOM + ' random pushes)');
