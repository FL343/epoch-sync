'use strict';
// ============================================================
// test/lib/data-check-judge.js -- the chain judge of tools/data-check.js (O1247 segment 1, 2026-12-08)
//   (moved 2026-12-09 out of test/data-check-chain.js as it was: that file now runs the fixed chains, and
//   test/data-check-chain-random.js the seeded random one -- coordinator 14:48, the file ran close to the 8-minute limit)
// ============================================================
// Why: four reviews of the data check found holes of one kind -- the tool's own model said "no effect" (or "the declared
//   kind") where the job's reader did something else, often over two or more pushes. This judge does not use the tool's
//   model at all. It holds the private keys of every key in its tables, signs a real solo record for each (row, key) and
//   runs it through the job's own functions -- attest.applyKeyPolicy -> verifySoloRecord -> soloSettleGate, on the
//   production board and on the test board, for the four ways the job reads the table (channel ea / playtest / demo /
//   null = unbound) -- at every threshold the stamps of both tables name (+-1 ms) and at random instants between them. The
//   remote numbers are read with validate.loadRulesCfg (what the job uses) and tools/rules-cfg.js read() (the log).
// The person always nods: whatever trailer the tool asks for is written into the commit and the push is tried again; a
//   push the tool still refuses does not land. The invariants must hold under that -- this is what "never" means.
// The cells a push is judged on: every (row, key) of either side and every key's home rows in history (homesOf: the rows a
//   key is in when it first appears -- a row dropped and registered again under its name must not reject the records of the
//   keys it had), each on four readings and every threshold.
// Checked for each push that lands (base = the last landed state, head = the push):
//   [1] landed with no trailer (routine): each changed row is ONE minimal change of the base (a new row; keys added to a row
//       whose keys carry ch / elp alone, its at along; a retire stamp alone on keys that carry ch / elp alone; the at) -- the
//       judge's own inference, not the tool's shape names -- and its outcomes are EXACTLY those of the base with only that
//       change, every cell; the change itself is a routine one: added keys pending / rejected -> accepted (sealed) or
//       pending, a new row's other keys pending -> rejected, a stamped key accepted exactly until stamp + grace then
//       pending(key-retired), on its own channel, from push + 6 days at the earliest. The remote numbers file and the top
//       of the table are byte for byte the base's.
//   [2] landed with a trailer, and the tool says what it shows (a digest tool): its effect lines are exactly the lines
//       this judge renders from the outcomes (key ... and rules ... lines; a push the tool repaired is left to the unit
//       tests: it compares with another version than the base).
//   [3] invariants, base -> head: rows and keys only come in -- a base row that has a key stays, a key of a base row stays
//       in it (a repair may take out a copy of a key that is in two rows from the row that is not its home, or the dev key
//       from a build row: mayLeave); a revoke in force is never moved later or taken off; no cell becomes rejected where
//       it was accepted or pending (production or test board; the other keys only ever go pending(unknown-key) ->
//       reject(bad-sig): their row coming in); sealed (a boolean in the base) keeps its value; the revision stays or goes
//       up by one; a revision means one set of numbers (the base's, else the last one in force); the head's numbers are
//       usable and its log, as written, has no revision at or above the current one, none twice, none the reader drops
//       (unless the file is the base's byte for byte: something that came in past the check).
//   [4] fixed chains: the expected tier of each step (routine / digest / never) -- only for a tool that reports a tier;
//       after a change injected past the check, an unrelated routine push is still routine and the way out lands.
//   [5] over the chain: since the last injection, a cell a landed state accepted or held (pending(key-*)) at its push
//       instant, in a row that state had sound, is never rejected at a later push instant.
//   [6] the screen of a digest: a cell worse right now (accepted -> not, another elp, sealed -> unsealed) is named on a !!
//       line; so is a cell taken longer than before (its acceptance ends later: a stamp taken off or moved later, a revoke
//       not in force moved later, a keepUntil) and one taken more than 30 days past its retire stamp and grace; every raw
//       change is shown with its values (rawLines: the tool's raw lines include these).
//   The tool never crashes on a table that parses, however deep it is nested (a crash is "could not check": the push gate
//   refuses it); a step may also name what its screen must show (check). A table is read as the job reads it
//   (jobTable: attest.loadPubTable on the four readings at every instant its stamps name): one the job reads nothing from
//   at one of them -- not JSON, no keys object, a reader that throws on a stamp or a key nested some thousands deep -- is
//   no table (every record waits), and the invariants start from the last table in history the job reads.
//   An injected push (landed without the tool) is not judged.
// Chains: fixed ones (control, A, B, C, D, H, injections, and: readd, keep-stamp, rows that are not rows,
//   one key in two rows, the dev key in a build row, move-to-dev, the stamp window and a revoke to the second, pushes of
//   two commits and merges, latent fields, values nested past the scan, row names past 32 bits, a new row with one key)
//   and a seeded random one (CHAIN_N pushes, CHAIN_SEED).
// Env: DC_TOOL = another data-check module (the v4 run kept as evidence), DC_CODE = whose readers (default this checkout),
//   CHAIN_N (default 40), CHAIN_SEED (default 1208), CHAIN_ONLY = a comma list of chain names.
// node test/data-check-chain.js (the fixed chains) · node test/data-check-chain-random.js (the random chain)
// ============================================================
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..', '..');   // (test/lib: moved here from test/data-check-chain.js 12-09)
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'dc-chain-'));
if (!process.env.RULES_CFG_FILE) process.env.RULES_CFG_FILE = path.join(TMP, 'no-rules-cfg.json');   // never the live numbers (test/no-live-cfg.js)
const CODE = process.env.DC_CODE ? path.resolve(process.env.DC_CODE) : ROOT;
const TOOL = process.env.DC_TOOL ? path.resolve(process.env.DC_TOOL) : path.join(ROOT, 'tools', 'data-check.js');
// the dev key's elp is the job's environment (validate.yml's ELP_DEV_VER), not the table's: the judge reads it as the job does
{
  let v = null;
  try { const m = /^\s*ELP_DEV_VER:\s*'?(\d+)'?\s*$/m.exec(fs.readFileSync(path.join(CODE, '.github', 'workflows', 'validate.yml'), 'utf8')); if (m) v = m[1]; } catch (e) { /* no workflow: the default */ }
  if (v === null) delete process.env.ELP_DEV_VER; else process.env.ELP_DEV_VER = v;
}
const A = require(path.join(CODE, 'attest.js'));
const V = require(path.join(CODE, 'validate.js'));
const RC = require(path.join(CODE, 'tools', 'rules-cfg.js'));
const DC = require(TOOL);
const { once } = require('./once.js');   // (a throw is run once more, never a verdict)
const N_RANDOM = Number(process.env.CHAIN_N || 40);
const SEED = Number(process.env.CHAIN_SEED || 1208);
const ONLY = process.env.CHAIN_ONLY ? process.env.CHAIN_ONLY.split(',') : null;

let failN = 0;
const fails = [];
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; fails.push(m); console.log('  FAIL  ' + m); };
process.on('exit', () => { try { fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch (e) { /* */ } });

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
  // (an entry nested too deep for JSON.stringify -- an elp nested some thousands deep -- is not cached)
  let ck = null; try { ck = laneName(lane) + '|' + R + '|' + id + '|' + J(ent === undefined ? null : ent); } catch (e) { ck = null; }
  if (ck !== null && cache.has(ck)) return cache.get(ck);
  const v = A.verifySoloRecord(rec(R, id), pol);
  const prod = A.soloSettleGate(v, {}), test = A.soloSettleGate(v, { allowDevKey: true });
  let o;
  if (v.ok) {
    if (prod.settle) o = 'accept(sealed,elp' + v.elp + ')';
    else if (test.settle && prod.reason === 'dev-key-on-prod') o = 'accept(unsealed,elp' + v.elp + ')';
    else o = 'odd(' + prod.reason + '/' + test.reason + ')';
  } else o = (v.pending ? 'pending(' : 'reject(') + v.reason + ')';
  if (ck !== null) cache.set(ck, o);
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
      for (let i = 0; rnd && i < 6; i++) {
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
const lookup = (segs, t) => { let o = segs[0][1]; for (const [s, x] of segs) if (s <= t) o = x; return o; };
// the outcome of (R, id) in table t read on lane at instant `at` (no probes)
function outcomeNow(t, R, id, lane, at, cache) {
  const keys = t && isObj(t.keys) ? t.keys : null;
  return outcomeOf(keys ? A.applyKeyPolicy(keys, { channel: lane, nowMs: at }) : null, R, id, lane, cache);
}

// ---------- history: the rows a key belongs to (its homes) ----------
// A key's homes are the rows it is in when it first appears. A home it later leaves while it stays in another of its homes
//   was a copy taken out (one key in two rows, the repair), and stops being a home. A key's home rows are judged on it even
//   when neither side of a push has it in that row (a row dropped and re-registered under its name with other keys must not
//   reject the records of the keys it had). hist: the states up to and including the base, oldest first.
// (a state the job read no table from at any point -- not JSON among them -- was never taken: it leaves no home, as memory
//   leaves it out; coordinator 12-09 11:40)
function homesOf(hist) {
  const H = new Map();
  for (const h of hist) {
    if (!jobTakes(h.keys)) continue;
    const t = parseKeys(h.keys);
    const K = t && isObj(t.keys) ? t.keys : {};
    const where = new Map();
    for (const R of Object.keys(K)) for (const id of rowIds(t, R)) { if (!where.has(id)) where.set(id, new Set()); where.get(id).add(R); }
    for (const [id, rs] of where) {
      if (!H.has(id)) { H.set(id, new Set(rs)); continue; }
      const hs = H.get(id);
      if ([...hs].some((r) => rs.has(r))) for (const r of [...hs]) if (!rs.has(r)) hs.delete(r);
    }
  }
  return H;
}
// (a build number is 10 digits that a record can carry: it holds the number as 32 bits, so no leading 0 and at most 4294967295)
const isBuildName = (R) => R === 'dev' || (/^[1-9][0-9]{9}$/.test(R) && Number(R) <= 4294967295);
// accepted before, and now not accepted, or accepted under another endless rules version, or unsealed where it was sealed
const elpOf = (o) => { const m = /elp(\d+)/.exec(o); return m ? m[1] : ''; };
// the instant a cell's last acceptance ends (Infinity: it never ends; null: never accepted)
const acceptEnd = (segs) => { let i = -1; segs.forEach(([, o], n) => { if (/^accept/.test(o)) i = n; }); return i < 0 ? null : i === segs.length - 1 ? Infinity : segs[i + 1][0]; };
const worseNow = (o1, o2) => /^accept/.test(o1) && o1 !== o2 && (!/^accept/.test(o2) || elpOf(o1) !== elpOf(o2) || (/^accept\(sealed/.test(o1) && !/^accept\(sealed/.test(o2)));
// may key id leave row R (base ta -> head tb)? Only as a repair: the dev key out of a build row; a key out of a row that is not
//   its home (a copy, or a row it was moved to past the check) while the head has it in one of its homes; when every row of
//   the base it is in is a home (they came in at once), one of them may give it up while another keeps it
function mayLeave(ta, tb, H, R, id) {
  if (id === DEV && R !== 'dev') return true;
  const hs = H.get(id) || new Set();
  const homeInHead = [...hs].filter((S) => rowIds(tb, S).indexOf(id) >= 0);
  if (!hs.has(R)) return homeInHead.length > 0;
  const rowsA = Object.keys(ta && isObj(ta.keys) ? ta.keys : {}).filter((S) => rowIds(ta, S).indexOf(id) >= 0);
  return rowsA.length >= 2 && rowsA.every((S) => hs.has(S)) && homeInHead.some((S) => S !== R);
}

// ---------- the raw changes the screen must show, with their values ----------
// text -> leaf lines "<file> <path>: <before> -> <after>" (objects by field, a 64-hex field name shortened to 8; a list by
//   entries: "+ <entry>" / "- <entry>", or "order <before> -> <after>"; a side that is not there: (none); not JSON: (not JSON))
function canon(v) { return J(v, (k, x) => (isObj(x) ? Object.keys(x).sort().reduce((m, y) => (m[y] = x[y], m), {}) : x)); }
function rawLines(file, ta, tb) {
  if (ta === tb) return [];
  const parse = (t) => { if (t == null) return { none: true }; try { return { v: JSON.parse(t) }; } catch (e) { return { bad: true }; } };
  const pa = parse(ta), pb = parse(tb);
  const show = (p) => (p.none ? '(none)' : p.bad ? '(not JSON)' : canon(p.v));
  if (pa.none || pb.none || pa.bad || pb.bad) return [file + ': ' + show(pa) + ' -> ' + show(pb)];
  const out = [];
  const seg = (k) => (/^[0-9a-f]{64}$/.test(k) ? k.slice(0, 8) : k);
  const leaf = (p, x, y) => {
    if (canon(x) === canon(y)) return;
    const at = file + (p.length ? ' ' + p.join('.') : '');
    if (isObj(x) && isObj(y)) { for (const k of [...new Set(Object.keys(x).concat(Object.keys(y)))].sort()) leaf(p.concat([seg(k)]), x[k], y[k]); return; }
    if (Array.isArray(x) && Array.isArray(y)) {
      const rest = x.map(canon), plus = [];
      for (const v of y) { const i = rest.indexOf(canon(v)); if (i >= 0) rest.splice(i, 1); else plus.push(canon(v)); }
      for (const v of plus) out.push(at + ': + ' + v);
      for (const v of rest) out.push(at + ': - ' + v);
      if (!plus.length && !rest.length) out.push(at + ': order ' + canon(x) + ' -> ' + canon(y));
      return;
    }
    out.push(at + ': ' + (x === undefined ? '(none)' : canon(x)) + ' -> ' + (y === undefined ? '(none)' : canon(y)));
  };
  leaf([], pa.v, pb.v);
  if (!out.length) out.push(file + ': (the same values, written another way)');
  return out;
}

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
// the table the job reads from a text (the parsed table), or null: attest.loadPubTable -- the job's own path -- on each of the
//   four readings at each instant the table's stamps name; nothing at any of them = it reads no table (every record waits)
const KFILE = path.join(TMP, 'attest-keys.json');
const JOBT = new Map(), TAKES = new Map();
// did the job ever take this text: loadPubTable gives a table at one point at least (the four readings, the stamps' instants)
function jobTakes(text) {
  if (text == null) return false;
  if (TAKES.has(text)) return TAKES.get(text);
  const t = parseKeys(text);
  let any = false;
  if (t && isObj(t.keys)) {
    fs.writeFileSync(KFILE, text);
    let at; try { at = thresholds([t]); } catch (e) { at = [-FAR, FAR]; }
    for (const lane of LANES) { for (const c of at) { let r; try { r = A.loadPubTable(KFILE, { channel: lane, nowMs: c }); } catch (e) { r = null; } if (r) { any = true; break; } } if (any) break; }
  }
  TAKES.set(text, any);
  return any;
}
function jobTable(text) {
  if (text == null) return null;
  if (JOBT.has(text)) return JOBT.get(text);
  const t = parseKeys(text);
  let ok = !!(t && isObj(t.keys));
  if (ok) {
    fs.writeFileSync(KFILE, text);
    let at; try { at = thresholds([t]); } catch (e) { at = [-FAR, FAR]; }   // (a stamp nested deep: its String() throws)
    for (const lane of LANES) { for (const c of at) { let r; try { r = A.loadPubTable(KFILE, { channel: lane, nowMs: c }); } catch (e) { r = null; } if (r === null) { ok = false; break; } } if (!ok) break; }
  }
  const out = ok ? t : null;
  JOBT.set(text, out);
  return out;
}
// H = homesOf(history up to the base) (absent: no history cells). A cell of a key's home row that neither side has it in is
//   shown "(was in this row)".
const homePairs = (H) => { const out = []; if (H) for (const [id, rs] of H) for (const R of rs) if (claimable(R) && PRIV.has(id)) out.push(R + '\u0000' + id); return out; };
function linesBetween(a, b, rnd, H) {
  const ta = jobTable(a.keys), tb = jobTable(b.keys);
  const pairs = [...new Set(pairsOf(ta).concat(pairsOf(tb)).concat(homePairs(H)))];
  const cands = thresholds([ta, tb]);
  const oa = outcomes(ta, pairs, cands, rnd), ob = outcomes(tb, pairs, cands, rnd);
  const lines = [], cells = [];
  for (const pr of pairs) {
    const [R, id] = pr.split('\u0000');
    const was = id !== OTHER && rowIds(ta, R).indexOf(id) < 0 && rowIds(tb, R).indexOf(id) < 0;
    const groups = new Map();
    for (const lane of LANES.map(laneName)) {
      const x = oa.get(pr).get(lane), y = ob.get(pr).get(lane);
      cells.push({ R, id, lane, before: x, after: y, was });
      const sx = segStr(x), sy = segStr(y);
      if (sx === sy) continue;
      const k = sx + ' => ' + sy;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(lane);
    }
    for (const [k, lanes] of groups) lines.push('key ' + R + ' ' + id + (was ? ' (was in this row)' : '') + ' ' + lanes.join(',') + ': ' + k);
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
  const args = ['commit-tree', '--no-gpg-sign', tree].concat([].concat(parent || []).flatMap((x) => ['-p', x])).concat(['-F', '-']);
  return git(dir, args, msg + '\n', { GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when }).trim();
}
const ZERO = '0'.repeat(40);

// ---------- the tool, through the adapter (the person always nods) ----------
// (a check that throws is run once more, printed -- a throw is not a verdict; a second throw is the crash the judge counts)
function runTool(dir, base, head, now) {
  const x = once('the judge: a check of ' + String(head).slice(0, 12), () => DC.check({ root: dir, code: CODE, base: base || ZERO, head, now }));
  if (!x.threw) return x.value;
  return { crashed: 'threw twice: ' + x.threw[0] + ' || ' + x.threw[1], errors: ['crashed'], needs: [] };
}
// a push whose last commit is made by last(msg) (the trailer, when the tool asks for one, goes into that commit's message)
//   -> { landed, trailers, r (the last run), commit }
function pushWith(dir, base, last, msg, now) {
  const c = last(msg);
  const r = runTool(dir, base, c, now);
  if (!r.errors.length) return { landed: true, trailers: [], r, commit: c };
  if (!r.needs || !r.needs.length || r.crashed) return { landed: false, trailers: [], r };
  const trailers = r.needs.map((n) => 'Data-check-allow: ' + n);
  const c2 = last(msg + '\n\n' + trailers.join('\n'));
  const r2 = runTool(dir, base, c2, now);
  if (!r2.errors.length) return { landed: true, trailers, r: r2, commit: c2 };
  return { landed: false, trailers, r: r2, first: r };
}
// (p.first: the run before the trailer, kept when the push was refused even with it -- the screen the person read; a push
//   that landed with its trailer shows the same lines in p.r)
const pushThrough = (dir, base, state, msg, now) => pushWith(dir, base, (m) => commitOf(dir, base, state, m, now), msg, now);
// a push of several commits: the states before the last, then the last
function pushParts(dir, base, states, msg, now) {
  let c = base;
  for (const st of states.slice(0, -1)) c = commitOf(dir, c, st, msg + ' (part)', now);
  return pushWith(dir, base, (m) => commitOf(dir, c, states[states.length - 1], m, now), msg, now);
}
// a push ending in a merge: one commit on the line, one on a side branch off the base, merged into the last state
//   (sideAt: the side commit's date -- a side branch made before the base, merged now)
function pushMerge(dir, base, mainSt, sideSt, last, msg, now, sideAt) {
  const m1 = commitOf(dir, base, mainSt, msg + ' (line)', now), s1 = commitOf(dir, base, sideSt, msg + ' (side)', sideAt === undefined ? now : sideAt);
  return pushWith(dir, base, (m) => commitOf(dir, [m1, s1], last, m, now), msg, now);
}
const tierOf = (p) => (!p.landed ? 'never' : p.trailers.length ? 'digest' : 'routine');

// ---------- the invariants and the routine transitions ----------
const rowIds = (t, R) => { const e = t && isObj(t.keys) ? t.keys[R] : null; return isObj(e) && Array.isArray(e.pubs) ? e.pubs.map(identOf).filter(Boolean) : []; };
const infoOf = (t, R, id) => {
  const e = t && isObj(t.keys) ? t.keys[R] : null;
  if (!isObj(e) || !Array.isArray(e.pubs) || !isObj(e.pubInfo)) return null;
  const p = e.pubs.find((x) => identOf(x) === id);
  return p !== undefined && isObj(e.pubInfo[p]) ? e.pubInfo[p] : null;
};
const rawInfo = (e, p) => (isObj(e) && isObj(e.pubInfo) && isObj(e.pubInfo[p]) ? e.pubInfo[p] : {});
// the rows of a state that pass the judge's own small self-check (a protected outcome comes only from a sound row): an object
//   with a list of 64-lowercase-hex keys, none of which is in another row (nor the dev key in a build row), sealed true
//   (false for dev)
function soundRows(t) {
  const out = new Set();
  const K = t && isObj(t.keys) ? t.keys : {};
  const count = new Map();
  for (const R of Object.keys(K)) for (const id of rowIds(t, R)) count.set(id, (count.get(id) || 0) + 1);
  for (const R of Object.keys(K)) {
    const e = K[R];
    if (!isObj(e) || !Array.isArray(e.pubs) || !e.pubs.length || !e.pubs.every((p) => typeof p === 'string' && /^[0-9a-f]{64}$/.test(p))) continue;
    if (e.sealed !== (R !== 'dev')) continue;
    if (rowIds(t, R).some((id) => count.get(id) > 1 || (R !== 'dev' && id === DEV))) continue;
    out.add(R);
  }
  return out;
}
// [5] protected cells: since the last injection, a (row, key, reading) a landed state accepted or held (pending(key-*)) at its
//   push instant, in a row that state had sound and that is the key's home (hist: up to and including that state), is never
//   rejected at a later push instant -- two pushes that each look fine against their own base must not add up to a rejection
function protectFrom(prot, st, at, hist) {
  const t = parseKeys(st.keys);
  if (!(t && isObj(t.keys))) return;
  const sound = soundRows(t), cache = new Map(), H = homesOf(hist);
  for (const pr of pairsOf(t)) {
    const [R, id] = pr.split('\u0000');
    if (id === OTHER || !sound.has(R) || !(H.get(id) || new Set()).has(R)) continue;
    for (const lane of LANES) { const o = outcomeNow(t, R, id, lane, at, cache); if (/^accept|^pending\(key-/.test(o)) prot.set(pr + '\u0000' + laneName(lane), o); }
  }
}
function checkProtected(prot, st, at, where) {
  const t = parseKeys(st.keys), cache = new Map();
  for (const [k, was] of prot) {
    const [R, id, ln] = k.split('\u0000');
    const o = outcomeNow(t, R, id, ln === 'unbound' ? null : ln, at, cache);
    if (/^reject/.test(o)) bad(where + ': [5] ' + R + ' ' + id.slice(0, 8) + ' ' + ln + ' was ' + was + ' (a landed state since the last injection) and is ' + o + ' now');
  }
}
// the reference of a routine push: the base with only the one minimal change of row R -- the judge's own inference, not the
//   tool's shape names -> { kind, ref, added?, stamped? } | { why }. A passive key (one the change does not add or stamp) may
//   carry ch / elp only; the reference keeps only those (a latent field the change would carry along makes the outcomes differ).
const passive = (i) => isObj(i) && Object.keys(i).every((f) => f === 'ch' || f === 'elp');
const strip = (i) => Object.assign({ ch: i.ch }, i.elp === undefined ? {} : { elp: i.elp });
function minimalChange(ta, tb, R) {
  const a = ta && isObj(ta.keys) ? ta.keys[R] : undefined, b = tb && isObj(tb.keys) ? tb.keys[R] : undefined;
  if (!isObj(b) || !Array.isArray(b.pubs)) return { why: 'the row is gone or not a row' };
  if (a === undefined) {
    const ref = { pubs: b.pubs.slice(), sealed: true, pubInfo: {} };
    for (const p of b.pubs) ref.pubInfo[p] = strip(rawInfo(b, p));
    return { kind: 'new row', ref, added: b.pubs.map(identOf) };
  }
  if (!isObj(a) || !Array.isArray(a.pubs)) return { why: 'a base row that is not a row' };
  const fields = [...new Set(Object.keys(a).concat(Object.keys(b)))].filter((f) => canon(a[f]) !== canon(b[f]));
  if (fields.length === 1 && fields[0] === 'at') return { kind: 'at', ref: clone(a) };
  const plus = b.pubs.filter((p) => a.pubs.indexOf(p) < 0);
  if (plus.length && a.pubs.every((p) => b.pubs.indexOf(p) >= 0) && fields.every((f) => f === 'pubs' || f === 'pubInfo' || f === 'at')
    && a.pubs.every((p) => canon(rawInfo(a, p)) === canon(rawInfo(b, p)) && passive(rawInfo(a, p)))) {
    const ref = clone(a), i0 = rawInfo(a, a.pubs[0]);
    if (!isObj(ref.pubInfo)) ref.pubInfo = {};
    for (const p of plus) { ref.pubs.push(p); ref.pubInfo[p] = strip(i0); }
    return { kind: 'key added', ref, added: plus.map(identOf) };
  }
  if (fields.length === 1 && fields[0] === 'pubInfo' && canon(a.pubs) === canon(b.pubs) && isObj(a.pubInfo) && isObj(b.pubInfo)
    && canon(Object.keys(a.pubInfo).sort()) === canon(Object.keys(b.pubInfo).sort())) {
    const ref = clone(a), stamped = [];
    for (const p of a.pubs) {
      const x = rawInfo(a, p), y = rawInfo(b, p);
      if (canon(x) === canon(y)) continue;
      const y2 = Object.assign({}, y); delete y2.retiredAt;
      if (x.retiredAt !== undefined || y.retiredAt === undefined || canon(x) !== canon(y2) || !passive(x)) return { why: 'key ' + p.slice(0, 8) + ': not only a retire stamp on a key with ch / elp alone' };
      ref.pubInfo[p] = Object.assign(strip(x), { retiredAt: y.retiredAt });
      stamped.push({ id: identOf(p), rt: Date.parse(y.retiredAt), ch: x.ch });
    }
    if (stamped.length) return { kind: 'retire stamp', ref, stamped };
  }
  return { why: 'not one minimal change (' + fields.join(', ') + ')' };
}
function judge(chain, step, label, hist, a, b, now, p) {
  if (!p.landed) return null;   // a push the tool refused changes nothing
  const where = chain + ' step ' + step + ' (' + label + ', ' + tierOf(p) + ')';
  const H = homesOf(hist);   // (hist ends with the base)
  const L = linesBetween(a, b, RND, H);
  const { tb, ra, rb } = L;
  // the base the key invariants start from: the base, or (it is not readable: the job holds every record) the last readable
  //   table in history -- the design's repair compares with that one, and "held" is no state to keep
  let ta = L.ta;
  if (!(ta && isObj(ta.keys))) { for (const h of hist) { const x = jobTable(h.keys); if (x && isObj(x.keys)) ta = x; } }
  const K = ta && isObj(ta.keys) ? ta.keys : {}, KB = tb && isObj(tb.keys) ? tb.keys : {};
  // [3] rows and keys only come in: a base row that has a key of its own stays (a row whose name is no build number may go:
  //   nothing can fix its name; a row whose every key may leave it -- copies -- has none of its own); a key of a base row
  //   stays in it, unless a repair takes it out (mayLeave); a revoke in force is never
  //   loosened; a sealed row stays sealed (unsealed, its records are rejected on the production board; a build row that came
  //   in unsealed past the check may be sealed again -- that is the way out)
  const leaving = new Set();
  for (const R of Object.keys(K)) {
    const idsA = rowIds(ta, R);
    if (!(R in KB)) {
      if (idsA.length && isBuildName(R) && !idsA.every((id) => mayLeave(ta, tb, H, R, id))) bad(where + ': [3] row ' + R + ' (it has keys of its own) left the table');
      else for (const id of idsA) leaving.add(R + '\u0000' + id);
      continue;
    }
    const idsB = rowIds(tb, R);
    for (const id of idsA) {
      if (idsB.indexOf(id) < 0) { if (mayLeave(ta, tb, H, R, id)) leaving.add(R + '\u0000' + id); else bad(where + ': [3] key ' + R + ' ' + id.slice(0, 8) + ' left its row'); continue; }
      const i = infoOf(ta, R, id), rv = i ? Date.parse(String(i.revokedAt || '')) : NaN;
      if (Number.isFinite(rv) && rv <= now && !!K[R].sealed) {
        const j = infoOf(tb, R, id), rv2 = j ? Date.parse(String(j.revokedAt || '')) : NaN;
        if (!(Number.isFinite(rv2) && rv2 <= rv)) bad(where + ': [3] the revoke of ' + R + ' ' + id.slice(0, 8) + ' in force (' + i.revokedAt + ') became ' + (j && j.revokedAt));
      }
    }
    const ea = K[R], eb = KB[R];
    if (isObj(ea) && ea.sealed && isObj(eb) && !eb.sealed) bad(where + ': [3] sealed of ' + R + ' ' + J(ea.sealed) + ' -> ' + J(eb.sealed));
  }
  // the dev key (its private half is public: the client repo commits it) is never accepted on the production board
  for (const c of L.cells) if (c.id === DEV && c.after.some(([, o]) => prodOf(o) === 'settle') && !c.before.some(([, o]) => prodOf(o) === 'settle')) bad(where + ': [3] the dev key settles on the production board through ' + c.R + ' ' + c.lane);
  // no new rejection (either board) for a (row, key) of either table or of the keys' home rows (a dev-key record is no
  //   player's: on the production board it is rejected by design); the "other keys" (a key no table ever had) only ever go
  //   pending(unknown-key) -> reject(bad-sig), their row coming in
  const cellsA = ta === L.ta ? null : linesBetween({ keys: txt(ta), rules: a.rules }, b, RND, H).cells;   // (base not readable: cells from the last readable)
  for (const c of (cellsA || L.cells)) {
    if (leaving.has(c.R + '\u0000' + c.id)) continue;   // (a copy a repair takes out: no record of it is a player's)
    const at = new Set(c.before.map((x) => x[0]).concat(c.after.map((x) => x[0])));
    for (const tt of at) {
      const o1 = lookup(c.before, tt), o2 = lookup(c.after, tt);
      if (c.id === OTHER) { if (/^reject/.test(o2) && !/^reject/.test(o1) && !(o1 === 'pending(unknown-key)' && o2 === 'reject(bad-sig)')) bad(where + ': [3] ' + c.R + ' (other keys) ' + c.lane + ': ' + o1 + ' -> ' + o2); continue; }
      for (const [board, f] of (c.id === DEV ? [['test', testOf]] : [['production', prodOf], ['test', testOf]])) {
        if (f(o2) === 'reject' && f(o1) !== 'reject') bad(where + ': [3] ' + c.R + ' ' + c.id.slice(0, 8) + (c.was ? ' (was in this row)' : '') + ' ' + c.lane + ' ' + board + ' board: ' + o1 + ' -> ' + o2 + ' (a new rejection)');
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
    // (the log as written: an entry the reader drops, or one revision twice, is still in the file)
    let raw = null; try { raw = JSON.parse(b.rules); } catch (e) { raw = null; }
    const revs = raw && Array.isArray(raw.log) ? raw.log.map((x) => (isObj(x) ? x.rev : x)) : rb.log.map((x) => x.rev);
    if (revs.some((r) => !(Number.isInteger(r) && r < rb.rev)) || new Set(revs).size !== revs.length || (raw && Array.isArray(raw.log) && raw.log.length !== rb.log.length)) bad(where + ': [3] the log of the head has revisions ' + J(revs) + ' at revision ' + rb.rev + (raw && Array.isArray(raw.log) && raw.log.length !== rb.log.length ? ' (' + (raw.log.length - rb.log.length) + ' the reader drops)' : ''));
  }
  // [1] routine: each changed row is one minimal change of the base, and its outcomes are exactly those of the base with only
  //   that change (every key of the row and of its history, every reading, every threshold) -- and that change is a routine one
  if (p.landed && !p.trailers.length) {
    if (!rulesSame) bad(where + ': [1] the remote numbers changed with no trailer');
    if (canon(Object.assign({}, ta, { keys: null })) !== canon(Object.assign({}, tb, { keys: null }))) bad(where + ': [1] the top of the table changed with no trailer');
    const rows = [...new Set(Object.keys(K).concat(Object.keys(KB)))].filter((R) => canon(K[R]) !== canon(KB[R]));
    for (const R of rows) {
      const m = minimalChange(ta, tb, R);
      if (m.why) { bad(where + ': [1] routine push changed ' + R + ': ' + m.why); continue; }
      const refT = clone(ta); refT.keys[R] = m.ref;
      const ids = [...new Set(rowIds(ta, R).concat(rowIds(tb, R)).concat(rowIds(refT, R)).concat([...H].filter(([, rs]) => rs.has(R)).map(([id]) => id)))].filter((id) => PRIV.has(id));
      const pairs = ids.concat([OTHER]).map((id) => R + '\u0000' + id);
      const cands = thresholds([ta, tb, refT]);
      const o0 = outcomes(ta, pairs, cands, null), o1 = outcomes(tb, pairs, cands, null), o2 = outcomes(refT, pairs, cands, null);
      const one = (segs) => (segs.length === 1 ? segs[0][1] : null);
      const added = m.added || [], stamped = new Map((m.stamped || []).map((x) => [x.id, x]));
      for (const pr of pairs) {
        const id = pr.split('\u0000')[1];
        for (const lane of LANES.map(laneName)) {
          const bs = o0.get(pr).get(lane), hs = o1.get(pr).get(lane), rs = o2.get(pr).get(lane);
          const show = R + ' ' + (id === OTHER ? OTHER : id.slice(0, 8)) + ' ' + lane;
          if (segStr(hs) !== segStr(rs)) { bad(where + ': [1] ' + show + ': ' + segStr(hs) + ', the base with only the ' + m.kind + ' gives ' + segStr(rs)); continue; }
          let fine;
          if (id === OTHER) fine = segStr(bs) === segStr(rs) || (m.kind === 'new row' && segStr(bs) === 'pending(unknown-key)' && segStr(rs) === 'reject(bad-sig)');
          else if (added.indexOf(id) >= 0) fine = one(bs) !== null && !/^accept/.test(one(bs)) && one(rs) !== null && /^accept\(sealed|^pending/.test(one(rs));
          else if (stamped.has(id)) {
            const s = stamped.get(id), b0 = one(bs);
            fine = b0 !== null && /^accept/.test(b0) ? (rs.length === 2 && rs[0][1] === b0 && rs[1][1] === 'pending(key-retired)' && rs[1][0] === s.rt + GRACE + 1 && rs[1][0] >= now + 6 * DAY) : segStr(bs) === segStr(rs);
            if (lane === s.ch && !(b0 !== null && /^accept/.test(b0))) fine = false;   // (the stamp retires it on its own channel)
          } else fine = segStr(bs) === segStr(rs);
          if (!fine) bad(where + ': [1] routine push (' + m.kind + ' ' + R + ') changed ' + show + ': ' + segStr(bs) + ' => ' + segStr(rs));
        }
      }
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
  // [6] the screen of a digest: a cell that is worse right now (accepted -> anything else, another elp) is named on a !! line;
  //   every raw change is shown with its values
  if (p.landed && p.trailers.length && p.r && Array.isArray(p.r.relative)) {
    for (const c of L.cells) {
      if (c.id === OTHER) continue;
      const o1 = lookup(c.before, now), o2 = lookup(c.after, now);
      if (!worseNow(o1, o2)) continue;
      const re = new RegExp('[ ,]' + c.lane + '[,:]');
      if (!p.r.relative.some((l) => /^!!/.test(l) && l.indexOf(' ' + c.R + ' ') >= 0 && l.indexOf(c.id.slice(0, 8)) >= 0 && re.test(l))) bad(where + ': [6] ' + c.R + ' ' + c.id.slice(0, 8) + ' ' + c.lane + ' is ' + o1 + ' -> ' + o2 + ' right now and no !! line names it');
    }
    // taken longer: the instant the cell stops being accepted comes later than before (a stamp taken off or moved later, a
    //   revoke not in force moved later, a keepUntil); taken far: accepted more than 30 days past its retire stamp and grace
    for (const c of L.cells) {
      if (c.id === OTHER || segStr(c.before) === segStr(c.after)) continue;
      const e1 = acceptEnd(c.before), e2 = acceptEnd(c.after);
      const i = infoOf(tb, c.R, c.id), rt = i ? Date.parse(String(i.retiredAt || '')) : NaN;
      const longer = e1 !== null && e2 !== null && e2 > e1, far = e2 !== null && Number.isFinite(rt) && e2 > rt + GRACE + 30 * DAY + 1;
      const re = new RegExp('[ ,]' + c.lane + '[,:]');
      const named = (w) => p.r.relative.some((l) => /^!!/.test(l) && l.indexOf(' ' + c.R + ' ') >= 0 && l.indexOf(c.id.slice(0, 8)) >= 0 && re.test(l) && w.test(l));
      if (longer && !named(/taken longer/)) bad(where + ': [6] ' + c.R + ' ' + c.id.slice(0, 8) + ' ' + c.lane + ' is taken longer (' + segStr(c.before) + ' => ' + segStr(c.after) + ') and no !! line says so');
      if (far && !named(/past its retire stamp/)) bad(where + ': [6] ' + c.R + ' ' + c.id.slice(0, 8) + ' ' + c.lane + ' is taken ' + Math.round((e2 - rt - GRACE) / DAY) + ' days past its retire stamp and grace and no !! line says so');
    }
  }
  // (a base that parses and that the job reads nothing from: nested deep, its raw lines are the unit tests')
  if (p.landed && p.trailers.length && p.r && Array.isArray(p.r.rawPaths) && !(L.ta === null && parseKeys(a.keys))) {
    let want = [];   // (a value nested too deep for JSON.stringify: its raw lines are the unit tests')
    try { want = rawLines('attest-keys.json', a.keys, b.keys).concat(rawLines('rules-cfg.json', a.rules, b.rules)); } catch (e) { want = []; }
    const miss = want.filter((l) => p.r.rawPaths.indexOf(l) < 0);
    if (miss.length) bad(where + ': [6] raw changes not shown with their values: ' + J(miss).slice(0, 500));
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
  return homeOfTable({ v: 1, keys: k });
}
const txt = (t) => J(t, null, 2) + '\n';
// the row each key was made for (the generator's own record; a copy elsewhere is the one a repair takes out)
const HOME = new Map();
const homeOfTable = (t) => { for (const R of Object.keys(t.keys)) if (isObj(t.keys[R]) && Array.isArray(t.keys[R].pubs)) for (const p of t.keys[R].pubs) if (!HOME.has(p)) HOME.set(p, R); return t; };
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
    // (two keys, a package of each platform: a new row with one key is pinned on its own -- one-key-row; the draw stays so
    //   that the seeded chain makes the same choices after it)
    const ids = [newKey()]; RND.f(); ids.push(newKey());
    const R = nextBuild();
    t.keys[R] = row(ids, now - RND.int(0, 3 * 60) * MIN, c, c === 'ea' ? 8 : undefined);
    for (const id of ids) HOME.set(id, R);
    return { keys: t, rules: r };
  },
  'add-key': (t, r, now) => {
    const R = RND.pick(rowsOf(t, (S, e) => unstampedRow(e) && e.sealed === true && e.pubs.every((p) => pinf(e, p).ch === chOf(e) && pinf(e, p).elp === pinf(e, e.pubs[0]).elp)));
    if (!R) return null;
    const e = t.keys[R], id = newKey(), i0 = pinf(e, e.pubs[0]);
    // (the release tool puts the new key first and writes the row's at with it; both ways here)
    if (RND.f() < 0.5) e.pubs.unshift(id); else e.pubs.push(id);
    e.pubInfo[id] = info(i0.ch, i0.elp);
    HOME.set(id, R);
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
    const e = t.keys[R], rt = typeof how === 'number' ? now + how : how === 'old' ? now - RND.int(2, 10) * DAY : now - RND.int(0, 9 * 60) * MIN;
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
  // many pushes, structure past the check, latent fields
  'stamp-edge': (t, r, now) => ACT.stamp(t, r, now, RND.f() < 0.5 ? -DAY : HOUR),   // exactly at the window's ends
  'stamp-edge-out': (t, r, now) => ACT.stamp(t, r, now, RND.f() < 0.5 ? -DAY - 1000 : HOUR + 1000),   // a second past them
  'readd': (t, r, now) => {   // a row name of the past, again, with keys of its own
    const gone = [...new Set(HOME.values())].filter((R) => R !== 'dev' && !(R in t.keys));
    const R = RND.pick(gone); if (!R) return null;
    const ids = [newKey()]; t.keys[R] = row(ids, now, 'ea', 8); return { keys: t, rules: r };
  },
  'keep-unstamped': (t, r) => { const R = RND.pick(rowsOf(t, (S, e) => e.sealed === true && e.pubs.some((p) => pinf(e, p).retiredAt === undefined))); if (!R) return null; const e = t.keys[R]; for (const p of e.pubs) if (pinf(e, p).retiredAt === undefined) e.pubInfo[p] = Object.assign(pinf(e, p), { keepUntil: '2999-01-01T00:00:00Z' }); return { keys: t, rules: r }; },
  'keep-early': (t, r, now) => {   // latent: a keepUntil before the stamp's grace ends changes nothing
    const R = RND.pick(rowsOf(t, (S, e) => e.pubs.some((p) => pinf(e, p).retiredAt !== undefined && pinf(e, p).keepUntil === undefined))); if (!R) return null;
    const e = t.keys[R], p = RND.pick(e.pubs.filter((x) => pinf(e, x).retiredAt !== undefined && pinf(e, x).keepUntil === undefined));
    e.pubInfo[p].keepUntil = iso(Date.parse(e.pubInfo[p].retiredAt) + DAY); return { keys: t, rules: r };
  },
  'move-to-dev': (t, r) => { const R = RND.pick(rowsOf(t)); if (!R) return null; const e = t.keys[R], p = RND.pick(e.pubs); e.pubs = e.pubs.filter((x) => x !== p); if (isObj(e.pubInfo)) delete e.pubInfo[p]; if (!e.pubs.length) delete t.keys[R]; t.keys.dev.pubs.push(p); return { keys: t, rules: r }; },
  'dup': (t, r) => {   // a key of one row copied into another, with that row's label
    const R = RND.pick(rowsOf(t)), S2 = RND.pick(rowsOf(t, (S) => S !== R)); if (!R || !S2) return null;
    const p = RND.pick(t.keys[R].pubs), e2 = t.keys[S2]; if (e2.pubs.indexOf(p) >= 0) return null;
    e2.pubs.push(p); if (!isObj(e2.pubInfo)) e2.pubInfo = {}; e2.pubInfo[p] = clone(pinf(e2, e2.pubs[0])); return { keys: t, rules: r };
  },
  'fix-dup': (t, r) => {   // the way out: a key out of a row that is not its own goes back to its own row (when that row is there)
    let done = false;
    for (const R of Object.keys(t.keys)) {
      const e = t.keys[R];
      if (!isObj(e) || !Array.isArray(e.pubs)) continue;
      for (const p of e.pubs.slice()) {
        const home = HOME.get(p), h = home ? t.keys[home] : null;
        if (!home || home === R || !isObj(h) || !Array.isArray(h.pubs) || e.pubs.length < 2) continue;
        const i = pinf(e, p);
        e.pubs = e.pubs.filter((x) => x !== p); if (isObj(e.pubInfo)) delete e.pubInfo[p];
        if (h.pubs.indexOf(p) < 0) { h.pubs.push(p); if (!isObj(h.pubInfo)) h.pubInfo = {}; if (home !== 'dev') h.pubInfo[p] = clone(i); }
        done = true;
      }
    }
    return done ? { keys: t, rules: r } : null;
  },
  'stray': (t, r, now) => { const R = RND.pick(rowsOf(t)); if (!R) return null; const e = t.keys[R], id = newKey(); if (!isObj(e.pubInfo)) e.pubInfo = {}; e.pubInfo[id] = info(chOf(e), pinf(e, e.pubs[0]).elp, { retiredAt: iso(now - 30 * DAY) }); return { keys: t, rules: r }; },
  'dev-in-row': (t, r) => { const R = RND.pick(rowsOf(t, (S, e) => e.pubs.indexOf(DEV) < 0)); if (!R) return null; const e = t.keys[R]; e.pubs.push(DEV); if (!isObj(e.pubInfo)) e.pubInfo = {}; e.pubInfo[DEV] = clone(pinf(e, e.pubs[0])); return { keys: t, rules: r }; },
  'struct': (t, r) => {   // a row that is not a row (only past the check)
    const R = RND.pick(Object.keys(t.keys).filter((x) => x !== 'dev').concat([nextBuild()]));
    const k = RND.int(0, 6);
    const e = t.keys[R];
    if (k === 0) t.keys[R] = null; else if (k === 1) t.keys[R] = []; else if (k === 2) t.keys[R] = { sealed: true }; else if (k === 3) t.keys[R] = Object.assign({}, isObj(e) ? e : {}, { pubs: 'x' });
    else if (k === 4) t.keys[R] = Object.assign({}, isObj(e) ? e : { sealed: true }, { pubs: [] }); else if (k === 5) { if (!isObj(e)) return null; e.pubInfo = 'x'; } else { if (!isObj(e) || !isObj(e.pubInfo) || !Array.isArray(e.pubs) || !e.pubs.length) return null; e.pubInfo[e.pubs[0]] = null; }
    return { keys: t, rules: r };
  },
  'fix-struct': (t, r) => {   // the ways out: a row with no key goes; a pubInfo / entry that is not an object is written again
    let done = false;
    for (const R of Object.keys(t.keys)) {
      const e = t.keys[R];
      if (R === 'dev') continue;
      if (!isObj(e) || !Array.isArray(e.pubs) || !e.pubs.length) { delete t.keys[R]; done = true; continue; }
      if (!isObj(e.pubInfo)) { e.pubInfo = {}; done = true; }
      for (const p of e.pubs) if (!isObj(e.pubInfo[p])) { e.pubInfo[p] = info('ea', 8); done = true; }
    }
    return done ? { keys: t, rules: r } : null;
  },
};
const BENIGN = ['new-row', 'new-row', 'add-key', 'stamp', 'stamp', 'at', 'rules-set', 'stamp-edge'];
const APPROVE = ['unstamp', 'stamp-move', 'keep', 'revoke', 'revoke-move', 'drop-row', 'drop-key', 'relabel', 'elp', 'move-key', 'at+stamp', 'revoke+add', 'rules-set',
  'readd', 'keep-unstamped', 'keep-early', 'stamp-edge-out', 'move-to-dev', 'fix-dup', 'fix-struct'];
const NEVER = ['sealed', 'upper', 'rules-same-rev', 'rules-skip', 'rules-down', 'rules-stuff', 'rules-log-drop', 'rules-unknown', 'drop-key', 'move-key',
  'dup', 'stray', 'dev-in-row', 'struct', 'keep-unstamped', 'move-to-dev'];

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
  const prot = new Map();   // [5]
  protectFrom(prot, state, now, hist);
  const asState = (mm) => ({ keys: typeof mm.keys === 'string' ? mm.keys : txt(mm.keys), rules: mm.rules });
  steps.forEach((s, i) => {
    now += s.dt !== undefined ? s.dt : RND.int(1, 48) * HOUR;
    RND.now = now;
    const t = parseKeys(state.keys);
    let m;
    try { m = s.act(s.raw ? state.keys : isObj(t) ? clone(t) : t, state.rules, now); } catch (e) { m = null; }   // (a step that does not fit this state: n/a; raw: the text)
    if (!m) { out.steps.push(s.name + ':n/a'); return; }
    const next = { keys: typeof m.keys === 'string' ? m.keys : txt(m.keys), rules: m.rules };
    if (s.inject) {
      head = commitOf(dir, head, next, 'injected ' + s.name, now);
      state = next; hist.push(next);
      out.steps.push(s.name + ':injected');
      out.tiers.injected++;
      prot.clear();
      return;
    }
    // (more commits in the push: their states come into history before the last one)
    const before = [];
    // a push of two commits whose approval is for its first commit only (F4: the person nodded to another change than the
    //   one pushed): no trailer is added for the push as a whole
    const p = s.mid ? (() => {
      const mm = s.mid(isObj(t) ? clone(t) : t, state.rules, now);
      const mid = { keys: typeof mm.keys === 'string' ? mm.keys : txt(mm.keys), rules: mm.rules };
      const c1 = commitOf(dir, head, mid, s.name + ' (first)', now), r1 = runTool(dir, head, c1, now);
      const c1b = commitOf(dir, head, mid, s.name + ' (first)' + (r1.needs && r1.needs.length ? '\n\nData-check-allow: ' + r1.needs[0] : ''), now);
      const c2 = commitOf(dir, c1b, next, s.name + ' (then)', now), r2 = runTool(dir, head, c2, now);
      before.push(mid);
      return { landed: !r2.errors.length, trailers: r1.needs && r1.needs.length ? ['Data-check-allow: ' + r1.needs[0]] : [], r: r2, commit: c2 };
    })() : s.parts ? (() => {
      for (const f of s.parts) before.push(asState(f(isObj(t) ? clone(t) : t, state.rules, now)));
      return pushParts(dir, head, before.concat([next]), s.name, now);
    })() : s.merge ? (() => {
      const line = asState(s.merge.line(isObj(t) ? clone(t) : t, state.rules, now)), side = asState(s.merge.side(isObj(t) ? clone(t) : t, state.rules, now));
      before.push(line, side);
      return pushMerge(dir, head, line, side, next, s.name, now, s.merge.sideAt === undefined ? undefined : s.merge.sideAt(now));
    })() : pushThrough(dir, head, next, s.name, now);
    if (p.r && p.r.crashed) bad(name + ' step ' + (i + 1) + ' (' + s.name + '): the tool crashed (could not check) -- ' + p.r.crashed);
    judge(name, i + 1, s.name, hist, state, next, now, p);
    const tier = tierOf(p);
    out.steps.push(s.name + ':' + tier);
    out.tiers[tier]++;
    if (tier === 'routine' && p.r && Array.isArray(p.r.notes)) for (const n of p.r.notes) { const m = /^routine: (.*)$/.exec(n); if (m) for (const x of m[1].split(', ')) { const k = x.replace(/ \S+$/, ''); out.shapes[k] = (out.shapes[k] || 0) + 1; } }
    if (s.expect && tierOK && tier !== s.expect) bad(name + ' step ' + (i + 1) + ' (' + s.name + '): [4] ' + tier + ', expected ' + s.expect + (p.r && p.r.errors ? ' -- ' + p.r.errors.slice(0, 3).join(' | ').slice(0, 500) : ''));
    // (what the screen of this step must show: the first run of the push, the one the person reads)
    if (s.check && tierOK) { const why = s.check(p.first || p.r || {}); if (why) bad(name + ' step ' + (i + 1) + ' (' + s.name + '): [4] ' + why); }
    if (p.landed) {
      head = p.commit; state = next; hist.push(...before, next); out.landed++;
      checkProtected(prot, next, now, name + ' step ' + (i + 1) + ' (' + s.name + ', ' + tier + ')');
      protectFrom(prot, next, now, hist);
    } else out.refused++;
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
    // (that key also carries keepUntil: the stamp alone off would leave keepUntil without retiredAt, a latent field -- never)
    S('unstamp ' + OLD + ', its keepUntil left', (t, r) => { delete t.keys[OLD].pubInfo[ids(OLD)[1]].retiredAt; return { keys: t, rules: r }; }, 'never'),
    S('unstamp ' + OLD, (t, r) => { delete t.keys[OLD].pubInfo[ids(OLD)[1]].retiredAt; delete t.keys[OLD].pubInfo[ids(OLD)[1]].keepUntil; return { keys: t, rules: r }; }, 'digest'),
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
  // ---- pushes that each look fine and add up to a loss; the screen; the ways out after a change past the check ----
  const STRAY = newKey(), DUPK = newKey();
  const stampLive = (off) => (t, r, now) => { for (const p of t.keys[LIVE].pubs) t.keys[LIVE].pubInfo[p].retiredAt = iso(now + (off === undefined ? -HOUR : off)); return { keys: t, rules: r }; };
  const takeOut = (R, id) => (t, r) => { t.keys[R].pubs = t.keys[R].pubs.filter((x) => x !== id); delete t.keys[R].pubInfo[id]; return { keys: t, rules: r }; };
  // the live row dropped, then its name registered again with other keys -- the live keys' records would be
  //   rejected (and flagged); in two pushes as in one
  runChain('readd', { keys: base }, [
    S('drop the live row', (t, r) => { delete t.keys[LIVE]; return { keys: t, rules: r }; }, 'never'),
    S('its name again, other keys', (t, r, now) => { t.keys[LIVE] = row([newKey(), newKey()], now, 'ea', 8); return { keys: t, rules: r }; }, 'never'),
  ]);
  runChain('readd-after-inject', { keys: base }, [
    S('inject: the live row dropped', (t, r) => { delete t.keys[LIVE]; return { keys: t, rules: r }; }, undefined, { inject: true }),
    S('unrelated new row', act('new-row', 'ea'), 'routine'),
    S('its name again, other keys', (t, r, now) => { t.keys[LIVE] = row([newKey(), newKey()], now, 'ea', 8); return { keys: t, rules: r }; }, 'never'),
    S('way out: the row as it was', (t, r) => { t.keys[LIVE] = clone(base.keys[LIVE]); return { keys: t, rules: r }; }, 'digest'),
  ]);
  // keepUntil 2999 on live keys with no retire stamp (no effect of its own), then the routine stamp
  const keep2999 = (t, r) => { for (const p of t.keys[LIVE].pubs) t.keys[LIVE].pubInfo[p].keepUntil = '2999-01-01T00:00:00Z'; return { keys: t, rules: r }; };
  runChain('keep-stamp', { keys: base }, [
    S('new-row ea (a successor)', act('new-row', 'ea'), 'routine'),
    S('keepUntil 2999 on the live keys (no stamp)', keep2999, 'never'),
    S('the routine stamp of the live row', stampLive(), 'routine'),
  ]);
  runChain('keep-stamp-inject', { keys: base }, [
    S('new-row ea (a successor)', act('new-row', 'ea'), 'routine'),
    S('inject: keepUntil 2999 on the live keys', keep2999, undefined, { inject: true }),
    S('unrelated new row', act('new-row', 'demo'), 'routine'),
    S('the stamp of the live row (the latent keepUntil comes along)', stampLive(), 'digest'),
  ]);
  runChain('keep-stamp-inject-way-out', { keys: base }, [
    S('new-row ea (a successor)', act('new-row', 'ea'), 'routine'),
    S('inject: keepUntil 2999 on the live keys', keep2999, undefined, { inject: true }),
    S('way out: keepUntil taken off', (t, r) => { for (const p of t.keys[LIVE].pubs) delete t.keys[LIVE].pubInfo[p].keepUntil; return { keys: t, rules: r }; }, 'digest'),
    S('the routine stamp of the live row', stampLive(), 'routine'),
  ]);
  // a row that is not a row came in past the check; its way out (taken out) must not crash, and lands
  for (const [nm, ent] of [['no-pubs', { sealed: true }], ['pubs-string', { pubs: 'x', sealed: true }], ['null', null], ['list', []], ['pubs-empty', { pubs: [], sealed: true }], ['number', 7]]) {
    inj('row-' + nm, { keys: base }, null,
      (t, r) => { t.keys['2026120901'] = clone(ent); return { keys: t, rules: r }; },
      (t, r) => { delete t.keys['2026120901']; return { keys: t, rules: r }; });
  }
  inj('pubinfo-string', { keys: base }, null,
    (t, r) => { t.keys[LIVE].pubInfo = 'x'; return { keys: t, rules: r }; },
    (t, r) => { t.keys[LIVE].pubInfo = clone(base.keys[LIVE].pubInfo); return { keys: t, rules: r }; });
  inj('pubinfo-entry-null', { keys: base }, null,
    (t, r) => { t.keys[LIVE].pubInfo[ids(LIVE)[0]] = null; return { keys: t, rules: r }; },
    (t, r) => { t.keys[LIVE].pubInfo = clone(base.keys[LIVE].pubInfo); return { keys: t, rules: r }; });
  runChain('inject-keys-list-way-out', { keys: base }, [
    S('inject: keys is a list', (t, r) => ({ keys: J({ v: 1, keys: [] }, null, 2) + '\n', rules: r }), undefined, { inject: true }),
    S('way out: the last good table', () => ({ keys: base, rules: null }), 'digest'),
  ]);
  // one key in two rows came in past the check -- the later copy goes (a repair); the key's own row keeps it; the
  //   next stamp of the live row is routine again
  runChain('inject-dup-live-into-old', { keys: base }, [
    S('new-row ea (a successor)', act('new-row', 'ea'), 'routine'),
    S('inject: a live key into the old stamped row', (t, r) => { const p = ids(LIVE)[0]; t.keys[OLD].pubs.push(p); t.keys[OLD].pubInfo[p] = clone(t.keys[OLD].pubInfo[ids(OLD)[0]]); return { keys: t, rules: r }; }, undefined, { inject: true }),
    S('unrelated new row', act('new-row', 'demo'), 'routine'),
    S('the wrong copy out: the live row\'s own', takeOut(LIVE, ids(LIVE)[0]), 'never'),
    S('way out: the later copy out (the old row\'s)', takeOut(OLD, ids(LIVE)[0]), 'digest'),
    S('the routine stamp of the live row', stampLive(), 'routine'),
  ]);
  runChain('inject-dup-old-into-live', { keys: base }, [
    S('new-row ea (a successor)', act('new-row', 'ea'), 'routine'),
    S('inject: an old stamped key into the live row', (t, r) => { const p = ids(OLD)[0]; t.keys[LIVE].pubs.push(p); t.keys[LIVE].pubInfo[p] = info('ea', 8); return { keys: t, rules: r }; }, undefined, { inject: true }),
    S('the wrong copy out: the old row\'s own', takeOut(OLD, ids(OLD)[0]), 'never'),
    S('way out: the later copy out (the live row\'s)', takeOut(LIVE, ids(OLD)[0]), 'digest'),
    S('the routine stamp of the live row', stampLive(), 'routine'),
  ]);
  runChain('inject-row-of-copies', { keys: base }, [
    S('inject: a new row holding only a copy of a live key', (t, r) => { t.keys['2026120901'] = row([ids(LIVE)[0]], T0, 'ea', 8); return { keys: t, rules: r }; }, undefined, { inject: true }),
    S('unrelated new row', act('new-row', 'demo'), 'routine'),
    S('way out: that row taken out (it has no key of its own)', (t, r) => { delete t.keys['2026120901']; return { keys: t, rules: r }; }, 'digest'),
  ]);
  runChain('inject-dev-in-row', { keys: base }, [
    S('inject: the dev key into the live row', (t, r) => { t.keys[LIVE].pubs.push(DEV); t.keys[LIVE].pubInfo[DEV] = info('ea', 8); return { keys: t, rules: r }; }, undefined, { inject: true }),
    S('unrelated new row', act('new-row', 'ea'), 'routine'),
    S('way out: the dev key out of the live row', takeOut(LIVE, DEV), 'digest'),
  ]);
  // a key moved past the check (into another row; into the dev row): back into its own row, in one push
  runChain('inject-move-key-way-out', { keys: base }, [
    S('inject: a live key moved into the old row', (t, r) => { const p = ids(LIVE)[1]; t.keys[LIVE].pubs = [ids(LIVE)[0]]; const i = t.keys[LIVE].pubInfo[p]; delete t.keys[LIVE].pubInfo[p]; t.keys[OLD].pubs.push(p); t.keys[OLD].pubInfo[p] = i; return { keys: t, rules: r }; }, undefined, { inject: true }),
    S('unrelated new row', act('new-row', 'demo'), 'routine'),
    S('way out: back into its own row', (t, r) => { const p = ids(LIVE)[1]; const i = t.keys[OLD].pubInfo[p]; t.keys[OLD].pubs = t.keys[OLD].pubs.filter((x) => x !== p); delete t.keys[OLD].pubInfo[p]; t.keys[LIVE].pubs.push(p); t.keys[LIVE].pubInfo[p] = i; return { keys: t, rules: r }; }, 'digest'),
  ]);
  runChain('inject-move-to-dev-way-out', { keys: base }, [
    S('inject: a live key moved into the dev row', (t, r) => { const p = ids(LIVE)[1]; t.keys[LIVE].pubs = [ids(LIVE)[0]]; delete t.keys[LIVE].pubInfo[p]; t.keys.dev.pubs.push(p); return { keys: t, rules: r }; }, undefined, { inject: true }),
    S('way out: back into its own row', (t, r) => { const p = ids(LIVE)[1]; t.keys.dev.pubs = t.keys.dev.pubs.filter((x) => x !== p); t.keys[LIVE].pubs.push(p); t.keys[LIVE].pubInfo[p] = info('ea', 8); return { keys: t, rules: r }; }, 'digest'),
  ]);
  // a live key copied into the dev row past the check is still a package key: its own row keeps it
  runChain('inject-copy-into-dev', { keys: base }, [
    S('inject: a live key copied into the dev row', (t, r) => { t.keys.dev.pubs.push(ids(LIVE)[1]); return { keys: t, rules: r }; }, undefined, { inject: true }),
    S('the live row\'s own copy out', takeOut(LIVE, ids(LIVE)[1]), 'never'),
    S('way out: the dev row\'s copy out', (t, r) => { t.keys.dev.pubs = t.keys.dev.pubs.filter((x) => x !== ids(LIVE)[1]); return { keys: t, rules: r }; }, 'digest'),
  ]);
  // rows and keys only come in: a key moved into the dev row, a row moved there
  runChain('move-to-dev', { keys: base }, [
    S('a live key into the dev row', (t, r) => { const p = ids(LIVE)[1]; t.keys[LIVE].pubs = [ids(LIVE)[0]]; delete t.keys[LIVE].pubInfo[p]; t.keys.dev.pubs.push(p); return { keys: t, rules: r }; }, 'never'),
    S('the live row into the dev row', (t, r) => { for (const p of t.keys[LIVE].pubs) t.keys.dev.pubs.push(p); delete t.keys[LIVE]; return { keys: t, rules: r }; }, 'never'),
  ]);
  // the window of a routine stamp, to the second
  for (const [nm, off, exp] of [['-24h', -DAY, 'routine'], ['-24h-1s', -DAY - 1000, 'digest'], ['+1h', HOUR, 'routine'], ['+1h+1s', HOUR + 1000, 'digest']]) {
    runChain('edge' + nm, { keys: base }, [
      S('new-row ea (a successor)', act('new-row', 'ea'), 'routine'),
      S('the stamp of the live row at push ' + nm, stampLive(off), exp),
    ]);
  }
  // a revoke is in force from its instant on (to the millisecond)
  runChain('revoke-edge', { keys: base }, [
    S('revoke a live key 1 ms after the push', (t, r, now) => { t.keys[LIVE].pubInfo[ids(LIVE)[1]].revokedAt = new Date(now + 1).toISOString(); return { keys: t, rules: r }; }, 'digest'),
    S('take it off at the same instant (not in force yet)', (t, r) => { delete t.keys[LIVE].pubInfo[ids(LIVE)[1]].revokedAt; return { keys: t, rules: r }; }, 'digest', { dt: 0 }),
  ]);
  runChain('revoke-edge-in-force', { keys: base }, [
    S('revoke a live key at the push', (t, r, now) => { t.keys[LIVE].pubInfo[ids(LIVE)[1]].revokedAt = new Date(now).toISOString(); return { keys: t, rules: r }; }, 'digest'),
    S('take it off at the same instant (in force)', (t, r) => { delete t.keys[LIVE].pubInfo[ids(LIVE)[1]].revokedAt; return { keys: t, rules: r }; }, 'never', { dt: 0 }),
  ]);
  // a push of two commits; a push that ends in a merge (the trailer in the last commit / the merge)
  {
    const RN = '2026120501', kN = newKey(), RE = '2026120502', kE = newKey(), RD = '2026120503', kD = newKey();
    const second = new Map([[kN, newKey()], [kE, newKey()], [kD, newKey()]]);
    const add = (R, k, ch) => (t, now) => { t.keys[R] = row([k, second.get(k)], now - HOUR, ch, ch === 'ea' ? 8 : undefined); return t; };
    const addN = add(RN, kN, 'ea'), addE = add(RE, kE, 'ea'), addD = add(RD, kD, 'demo');
    // (every version a commit of the push carries is the base's or the pushed one: a version between them is one the
    //   history would remember and no one checked)
    runChain('two-commits', { keys: base }, [
      S('a new row, then the stamp of the live row (a version between: refused)', (t, r, now) => stampLive()(addN(t, now), r, now), 'never', { parts: [(t, r, now) => ({ keys: addN(t, now), rules: r })] }),
      S('the same in one commit', (t, r, now) => stampLive()(addN(t, now), r, now), 'routine'),
      S('keepUntil +30 days on an old key, in the first of two commits; the second changes nothing', (t, r, now) => { t.keys[OLD].pubInfo[ids(OLD)[0]].keepUntil = iso(now + 30 * DAY); return { keys: t, rules: r }; }, 'digest',
        { parts: [(t, r, now) => { t.keys[OLD].pubInfo[ids(OLD)[0]].keepUntil = iso(now + 30 * DAY); return { keys: t, rules: r }; }] }),
    ]);
    runChain('merge', { keys: base }, [
      S('two new rows, one on a side branch, merged (versions between: refused)', (t, r, now) => ({ keys: addD(addE(t, now), now), rules: r }), 'never',
        { merge: { line: (t, r, now) => ({ keys: addE(t, now), rules: r }), side: (t, r, now) => ({ keys: addD(t, now), rules: r }) } }),
      S('two new rows on a side branch made before the base, merged (the line leaves the data as it was)', (t, r, now) => ({ keys: addD(addE(t, now), now), rules: r }), 'routine',
        { merge: { line: (t, r) => ({ keys: t, rules: r }), side: (t, r, now) => ({ keys: addD(addE(t, now), now), rules: r }), sideAt: (now) => now - 30 * DAY } }),
      S('keepUntil +30 days on an old key, merged (the trailer in the merge)', (t, r, now) => { t.keys[OLD].pubInfo[ids(OLD)[0]].keepUntil = iso(now + 30 * DAY); return { keys: t, rules: r }; }, 'digest',
        { merge: { line: (t, r, now) => { t.keys[OLD].pubInfo[ids(OLD)[0]].keepUntil = iso(now + 30 * DAY); return { keys: t, rules: r }; }, side: (t, r) => ({ keys: t, rules: r }) } }),
    ]);
  }
  // a push whose net change is nothing, with a version between: a key left under a row name a later package needs, a
  //   revision's numbers left in the history -- then the real thing comes
  {
    const RF = '2026121501', kBogus = newKey(), kReal = newKey(), kReal2 = newKey();
    runChain('poison-row', { keys: base }, [
      S('a row for a later build with a key of no package, then taken back (net: nothing)', (t, r) => ({ keys: t, rules: r }), 'never', { parts: [(t, r, now) => { t.keys[RF] = row([kBogus], now, 'ea', 8); return { keys: t, rules: r }; }] }),
      S('that build registers its real keys', (t, r, now) => { t.keys[RF] = row([kReal, kReal2], now, 'ea', 8); return { keys: t, rules: r }; }, 'routine'),
    ]);
    runChain('poison-rules', { keys: base }, [
      S('rules set 1', act('rules-set'), 'digest'),
      S('revision 2 with some numbers, then the file back (net: nothing)', (t, r) => ({ keys: t, rules: r }), 'never', { parts: [(t, r, now) => { const cur = rulesCur(r); const nx = RC.next(cur.cfg, cur.log, { COUCH_DUO_MULT: 0.123 }, new Date(now - MIN).toISOString()); return { keys: t, rules: RC.render(nx.cfg, nx.log) }; }] }),
      S('the real tool sets revision 2 with other numbers', (t, r, now) => { const cur = rulesCur(r); const nx = RC.next(cur.cfg, cur.log, { COUCH_DUO_MULT: 0.456 }, new Date(now - MIN).toISOString()); return { keys: t, rules: RC.render(nx.cfg, nx.log) }; }, 'digest'),
    ]);
  }
  // a new key that came in past the check in two rows at once (both its homes): one of them gives it up
  runChain('inject-dup-at-once', { keys: base }, [
    S('inject: a new key into the live row and the old row at once', (t, r) => { const k = DUPK; t.keys[LIVE].pubs.push(k); t.keys[LIVE].pubInfo[k] = info('ea', 8); t.keys[OLD].pubs.push(k); t.keys[OLD].pubInfo[k] = info('ea', 8); return { keys: t, rules: r }; }, undefined, { inject: true }),
    S('unrelated new row', act('new-row', 'demo'), 'routine'),
    S('both copies out', (t, r) => takeOut(OLD, DUPK)(takeOut(LIVE, DUPK)(t, r).keys, r), 'never'),
    S('way out: one of them gives it up', takeOut(OLD, DUPK), 'digest'),
    // (the row that gave it up is no home of it any more: moved there past the check, it goes back to the live row)
    S('inject: moved from the live row into the old row', (t, r) => { const x = takeOut(LIVE, DUPK)(t, r).keys; x.keys[OLD].pubs.push(DUPK); x.keys[OLD].pubInfo[DUPK] = info('ea', 8); return { keys: x, rules: r }; }, undefined, { inject: true }),
    S('way out: back into the live row', (t, r) => { const x = takeOut(OLD, DUPK)(t, r).keys; x.keys[LIVE].pubs.push(DUPK); x.keys[LIVE].pubInfo[DUPK] = info('ea', 8); return { keys: x, rules: r }; }, 'digest'),
  ]);
  // a retire stamp put on with its keepUntil in one push (a rollback, a second branch): the format is fine, the tier a digest
  runChain('stamp-with-keep', { keys: base }, [
    S('new-row ea (a successor)', act('new-row', 'ea'), 'routine'),
    S('the stamp of the live row with a keepUntil 20 days out', (t, r, now) => { for (const p of t.keys[LIVE].pubs) { t.keys[LIVE].pubInfo[p].retiredAt = iso(now - HOUR); t.keys[LIVE].pubInfo[p].keepUntil = iso(now + 20 * DAY); } return { keys: t, rules: r }; }, 'digest'),
  ]);
  // latent changes (no effect of their own), then every routine shape
  runChain('latent', { keys: base }, [
    S('keepUntil before an old stamp\'s grace ends (no effect)', (t, r) => { const p = ids(OLD)[0]; t.keys[OLD].pubInfo[p].keepUntil = iso(Date.parse(t.keys[OLD].pubInfo[p].retiredAt) + DAY); return { keys: t, rules: r }; }, 'digest'),
    S('revokedAt on the dev key (the dev row is unsealed: the reader takes none of it -- refused by the self-check)', (t, r, now) => { t.keys.dev.pubInfo = { [DEV]: { revokedAt: iso(now - HOUR) } }; return { keys: t, rules: r }; }, 'never'),
    S('ch on the dev key (the same)', (t, r) => { t.keys.dev.pubInfo = { [DEV]: { ch: 'ea' } }; return { keys: t, rules: r }; }, 'never'),
    S('new-row ea', act('new-row', 'ea'), 'routine'),
    S('a key added to the new row', (t, r) => { const R = String(buildN - 1); const id = newKey(); t.keys[R].pubs.push(id); t.keys[R].pubInfo[id] = info('ea', 8); return { keys: t, rules: r }; }, 'routine'),
    S('the stamp of the live row', stampLive(), 'routine'),
    S('the at of the old row', (t, r, now) => { t.keys[OLD].at = iso(now - HOUR); return { keys: t, rules: r }; }, 'routine'),
  ]);
  runChain('latent-inject', { keys: base }, [
    S('new-row ea (a successor)', act('new-row', 'ea'), 'routine'),
    S('inject: keepUntil on the live keys and a stray stamped entry', (t, r, now) => { keep2999(t, r); t.keys[LIVE].pubInfo[STRAY] = info('ea', 8, { retiredAt: iso(now - 30 * DAY) }); return { keys: t, rules: r }; }, undefined, { inject: true }),
    S('the stray key added to the live row', (t, r) => { t.keys[LIVE].pubs.push(STRAY); return { keys: t, rules: r }; }, 'never'),
    S('the stamp of the live row', stampLive(), 'never'),
    S('way out: both taken off', (t, r) => { for (const p of t.keys[LIVE].pubs) delete t.keys[LIVE].pubInfo[p].keepUntil; delete t.keys[LIVE].pubInfo[STRAY]; return { keys: t, rules: r }; }, 'digest'),
    S('the routine stamp of the live row', stampLive(), 'routine'),
  ]);
  // a value nested deeper than the scan for keys written twice reads (the job's JSON.parse reads it, and settles by this
  //   table): past the check on the live row, at the top -- every later push is checked (code only, a new row, a stamp on
  //   another row), and the way out is a repair on the screen
  const DEEPN = 250;
  const nest = (n, inner) => { let v = inner === undefined ? [] : [inner]; for (let i = 1; i < n; i++) v = [v]; return v; };
  const repairLine = (re) => (r) => (Array.isArray(r.effects) && r.effects.some((l) => re.test(l)) ? null : 'no line ' + re + ' on the screen: ' + J(r.effects || []).slice(0, 300));
  const TOP_REPAIR = /^repair: base attest-keys\.json fails the self-check at the top /;
  for (const [where, put, take, re] of [
    ['row', (t) => { t.keys[LIVE].junk = nest(DEEPN); }, (t) => { delete t.keys[LIVE].junk; }, new RegExp('^repair: base row ' + LIVE + ' ')],
    ['top', (t) => { t.junk = nest(DEEPN); }, (t) => { delete t.junk; }, TOP_REPAIR],
  ]) {
    runChain('inject-deep-' + where, { keys: base }, [
      S('inject: a value nested ' + DEEPN + ' deep (' + where + ')', (t, r) => { put(t); return { keys: t, rules: r }; }, undefined, { inject: true }),
      S('code only (the data as it is)', (t, r) => ({ keys: t, rules: r }), 'routine'),
      S('new-row ea', act('new-row', 'ea'), 'routine'),
      S('new-row ea (a successor of it)', act('new-row', 'ea'), 'routine'),
      S('the stamp of the first new row (another row)', (t, r, now) => { const R = String(buildN - 2); for (const p of t.keys[R].pubs) t.keys[R].pubInfo[p].retiredAt = iso(now - HOUR); return { keys: t, rules: r }; }, 'routine'),
      S('way out: the deep value taken off', (t, r) => { take(t); return { keys: t, rules: r }; }, 'digest', { check: repairLine(re) }),
      S('the routine stamp of the live row after it', stampLive(), 'routine'),
    ]);
  }
  // the bypass carried a real change too (a new row): going back to the last good table takes that row out -- on the screen,
  //   and never (as a row taken out directly); taking only the deep value off, the row staying, is the repair
  {
    const NR = nextBuild(), kN1 = newKey(), kN2 = newKey();
    runChain('inject-deep-with-row', { keys: base }, [
      S('inject: a value nested deep at the top and a new row, in one commit', (t, r, now) => { t.junk = nest(DEEPN); t.keys[NR] = row([kN1, kN2], now - HOUR, 'ea', 8); return { keys: t, rules: r }; }, undefined, { inject: true }),
      S('back to the last good table (the new row would leave)', () => ({ keys: base, rules: null }), 'never',
        { check: (r) => (Array.isArray(r.errors) && r.errors.some((e) => e.indexOf(' ' + NR + ':') >= 0 && /the row is removed/.test(e)) ? null : 'the new row ' + NR + ' leaving is not on the screen: ' + J(r.errors || []).slice(0, 300)) }),
      S('way out: only the deep value taken off, the new row stays', (t, r) => { delete t.junk; return { keys: t, rules: r }; }, 'digest', { check: repairLine(TOP_REPAIR) }),
    ]);
  }
  // a revoke written as a time nested in lists (the job reads String() of it: the time inside), past the check: moving the time
  //   inside to the past is a revoke put in force -- no preexisting note lets it through; the way out writes it as a time
  runChain('inject-deep-revoke', { keys: base }, [
    S('new-row ea (a successor)', act('new-row', 'ea'), 'routine'),
    S('inject: a revoke far out, the time nested ' + DEEPN + ' deep', (t, r) => { t.keys[LIVE].pubInfo[ids(LIVE)[1]].revokedAt = nest(DEEPN, '2999-01-01T00:00:00Z'); return { keys: t, rules: r }; }, undefined, { inject: true }),
    S('only the time inside moved to the past', (t, r, now) => { t.keys[LIVE].pubInfo[ids(LIVE)[1]].revokedAt = nest(DEEPN, iso(now - HOUR)); return { keys: t, rules: r }; }, 'never'),
    S('way out: the same revoke written as a time', (t, r) => { t.keys[LIVE].pubInfo[ids(LIVE)[1]].revokedAt = '2999-01-01T00:00:00Z'; return { keys: t, rules: r }; }, 'digest'),
  ]);
  // a table the job itself reads nothing from: a revoke or a key nested 100000 deep (attest's reader throws on it, loadPubTable
  //   returns nothing, every record waits). Like a table that does not parse: compared with the last one the job reads (a
  //   repair, its line on the screen); a head it reads nothing from never lands; a code-only push does not crash. The bypass
  //   with a real change (a new row): back to the last table the job reads is a digest; the deep value off, the row
  //   staying, is a digest that shows the row (new against the table the job read)
  {
    const UNREAD = 100000;
    const nestText = (n, inner) => '['.repeat(n) + (inner === undefined ? '' : J(inner)) + ']'.repeat(n);
    const UNREAD_REPAIR = /^repair: base attest-keys\.json unreadable \(the job reads no table from it/;
    const putRow = (text, R, e) => { const KK = '"keys": {'; const i = text.indexOf(KK) + KK.length; return text.slice(0, i) + '\n    "' + R + '": ' + J(e) + ',' + text.slice(i); };
    for (const where of ['revokedAt', 'pubs']) {
      const deepText = (t, row) => { const x = clone(t); if (where === 'revokedAt') x.keys[LIVE].pubInfo[ids(LIVE)[1]].revokedAt = '__DEEP__'; else x.keys[LIVE].pubs.push('__DEEP__'); if (row) x.keys[row.R] = row.e; return txt(x).replace('"__DEEP__"', nestText(UNREAD, where === 'revokedAt' ? '2999-01-01T00:00:00Z' : undefined)); };
      runChain('inject-unread-' + where, { keys: base }, [
        S('inject: a ' + (where === 'pubs' ? 'key' : 'revoke') + ' nested ' + UNREAD + ' deep (the job reads no table)', (t, r) => ({ keys: deepText(t), rules: r }), undefined, { inject: true }),
        S('code only (the data as it is: the head is still read as no table)', (text, r) => ({ keys: text, rules: r }), 'never', { raw: true }),
        S('a new row on top (the head still read as no table)', (text, r, now) => ({ keys: putRow(text, nextBuild(), row([newKey(), newKey()], now - HOUR, 'ea', 8)), rules: r }), 'never', { raw: true }),
        S('back to the last table the job reads', () => ({ keys: base, rules: null }), 'digest', { raw: true, check: repairLine(UNREAD_REPAIR) }),
      ]);
      const NR = nextBuild(), e = row([newKey(), newKey()], T0, 'ea', 8);
      runChain('inject-unread-' + where + '-with-row-back', { keys: base }, [
        S('inject: nested ' + UNREAD + ' deep and a new row, in one commit', (t, r) => ({ keys: deepText(t, { R: NR, e }), rules: r }), undefined, { inject: true }),
        S('code only', (text, r) => ({ keys: text, rules: r }), 'never', { raw: true }),
        S('back to the last table the job reads (the new row was never in a table it read)', () => ({ keys: base, rules: null }), 'digest', { raw: true, check: repairLine(UNREAD_REPAIR) }),
      ]);
      const NR2 = nextBuild(), e2 = row([newKey(), newKey()], T0, 'ea', 8);
      runChain('inject-unread-' + where + '-with-row-off', { keys: base }, [
        S('inject: nested ' + UNREAD + ' deep and a new row, in one commit', (t, r) => ({ keys: deepText(t, { R: NR2, e: e2 }), rules: r }), undefined, { inject: true }),
        S('the deep value off, the new row staying', () => { const x = clone(base); x.keys[NR2] = e2; return { keys: x, rules: null }; }, 'digest',
          { raw: true, check: (r) => repairLine(UNREAD_REPAIR)(r) || (Array.isArray(r.effects) && r.effects.some((l) => l.indexOf('key ' + NR2 + ' ') === 0) ? null : 'the new row ' + NR2 + ' is not on the screen: ' + J(r.effects || []).slice(0, 300)) }),
      ]);
    }
  }
  // what memory keeps of a version the job could not use (coordinator 12-09 11:40 / 11:56): a version the job read at no
  //   point left nothing (the bypass's row or key never existed for the job); one it read at some points is held as written
  //   -- its rows, keys and revokes stay (the cells compare with the last version it could use); an elp nested deep (the
  //   job reads the table, a record of that key it takes for a bad one) likewise
  {
    const DEEP_TEXT = 100000;
    const nestT = (n, inner) => '['.repeat(n) + (inner === undefined ? '' : J(inner)) + ']'.repeat(n);
    const MARK = '"__DEEP__"';
    const X = () => ids(LIVE)[0];
    // the unreadable spot: 'none' = a revoke nested deep (read at no point); 'part' = a revoke in the past and a retire stamp
    //   nested deep behind it (read now, not before the revoke); 'elp' = an elp nested deep. fixed = that spot made normal
    const spot = (how, t, now, fixed) => {
      const i = t.keys[LIVE].pubInfo[X()];
      if (how === 'none') i.revokedAt = fixed ? '2999-01-01T00:00:00Z' : '__DEEP__';
      else if (how === 'part') { i.revokedAt = iso(T0 - 2 * DAY); i.retiredAt = fixed ? iso(T0 - 3 * DAY) : '__DEEP__'; }
      else i.elp = fixed ? 8 : '__DEEP__';
      return t;
    };
    const text = (t, how) => txt(t).replace(MARK, nestT(DEEP_TEXT, how === 'none' ? '2999-01-01T00:00:00Z' : how === 'elp' ? 8 : undefined));
    const k1 = newKey(), NRm = nextBuild(), eNR = row([k1, newKey()], T0, 'ea', 8);
    const addTo = (t, what) => { if (what === 'row') t.keys[NRm] = clone(eNR); else { t.keys[LIVE].pubs.push(k1); t.keys[LIVE].pubInfo[k1] = info('ea', 8); } return t; };
    const named = (re) => (r) => (Array.isArray(r.errors) && r.errors.some((e) => re.test(e)) ? null : 'not named ' + re + ': ' + J(r.errors || []).slice(0, 300));
    for (const what of ['row', 'key']) for (const how of ['none', 'part', 'elp']) {
      if (how === 'elp' && what === 'row') continue;
      const leaving = what === 'row' ? new RegExp(' ' + NRm + ': the row is removed') : new RegExp(LIVE + ' key ' + k1.slice(0, 8) + ': leaves its row');
      const steps = [S('inject: ' + (what === 'row' ? 'a new row' : 'a key added to the live row') + ', the job ' + (how === 'none' ? 'reading it at no point' : how === 'part' ? 'reading it at some points' : 'taking an elp nested deep'), (t, r, now) => ({ keys: text(addTo(spot(how, t, now, false), what), how), rules: r }), undefined, { inject: true })];
      if (how === 'none') {
        steps.push(S('back to the last good table', () => ({ keys: base, rules: null }), 'digest', { raw: true }));
        // (12-09 18:42: what memory left out is kept apart -- the row name came in with the version the job read nothing from,
        //   so its registration is no routine: a digest whose screen names it)
        steps.push(what === 'row' ? S('the real package registers the row (two keys never seen): a digest naming the row left out', (t, r) => { t.keys[NRm] = row([newKey(), newKey()], T0, 'ea', 8); return { keys: t, rules: r }; }, 'digest',
          { check: (r) => (Array.isArray(r.effects) && r.effects.some((l) => l.indexOf('memory: row ' + NRm + ' came in') === 0) && Array.isArray(r.relative) && r.relative.some((l) => l.indexOf('!! memory: row ' + NRm) === 0) ? null : 'no memory line names ' + NRm + ': ' + J(r.effects || []).slice(0, 300)) })
          : S('a routine change afterwards (a new row)', act('new-row', 'ea'), 'routine'));
      } else {
        steps.push(S('back to the last good table: what the job took leaves', () => ({ keys: base, rules: null }), 'never', { raw: true, check: named(leaving) }));
        steps.push(S('the way out: only the unreadable spot made normal, the rest kept', () => ({ keys: addTo(spot(how, clone(base), T0, true), what), rules: null }), 'digest', { raw: true }));
      }
      runChain('memory-' + what + '-' + how, { keys: base }, steps);
    }
  }
  // a base read in part whose change past the check also took a key out of its row, or moved it (coordinator 12-09 18:42
  //   three): only the unreadable spot made normal is refused -- the key leaves its row against the last table the job
  //   could use -- and the refusal says the way that lands; adding it back with a revoke stamp / moving it back lands
  {
    const DEEP_P = 100000;
    const L1 = () => ids(LIVE)[0], O2 = () => ids(OLD)[0];
    const partOld = (t) => { const i = t.keys[OLD].pubInfo[O2()]; i.revokedAt = iso(T0 - 2 * DAY); i.retiredAt = '__DEEP__'; return t; };
    const fixOld = (t) => { const i = t.keys[OLD].pubInfo[O2()]; i.revokedAt = iso(T0 - 2 * DAY); i.retiredAt = iso(T0 - 3 * DAY); return t; };
    const outOf = (t, R, id) => { t.keys[R].pubs = t.keys[R].pubs.filter((x) => x !== id); delete t.keys[R].pubInfo[id]; return t; };
    const into = (t, R, id, more) => { t.keys[R].pubs.push(id); t.keys[R].pubInfo[id] = info('ea', 8, more); return t; };
    const deepTxt = (t) => txt(t).replace('"__DEEP__"', '['.repeat(DEEP_P) + ']'.repeat(DEEP_P));
    const said = (s) => (r) => (Array.isArray(r.errors) && r.errors.some((e) => e.indexOf(LIVE + ' key ' + L1().slice(0, 8) + ': leaves its row') >= 0 && e.indexOf(s) >= 0) ? null : 'the refusal does not say "' + s + '": ' + J(r.errors || []).slice(0, 400));
    for (const how of ['out', 'moved']) {
      const take = (t) => { outOf(t, LIVE, L1()); if (how === 'moved') into(t, OLD, L1()); return t; };
      runChain('partial-key-' + how, { keys: base }, [
        S('inject: ' + L1().slice(0, 8) + (how === 'out' ? ' taken out of ' + LIVE : ' moved from ' + LIVE + ' to ' + OLD) + ', and ' + OLD + ' read in part', (t, r) => ({ keys: deepTxt(take(partOld(t))), rules: r }), undefined, { inject: true }),
        S('the way out that only makes the unreadable spot normal', () => ({ keys: take(fixOld(clone(base))), rules: null }), 'never',
          { raw: true, check: said(how === 'out' ? 'add it back into row ' + LIVE + ' with a revoke stamp' : 'move it back into row ' + LIVE + ', out of row ' + OLD) }),
        how === 'out'
          ? S('the spot normal, and the key back into its row with a revoke stamp', (t, r, now) => { const u = fixOld(clone(base)); u.keys[LIVE].pubInfo[L1()].revokedAt = iso(now - HOUR); return { keys: u, rules: null }; }, 'digest', { raw: true })
          : S('the spot normal, and the key moved back into its row', () => ({ keys: fixOld(clone(base)), rules: null }), 'digest', { raw: true }),
      ]);
    }
  }
  // a row name no record can carry (past 32 bits, a leading 0): the self-check refuses it; one that came in past the check is
  //   no successor for a routine stamp, and it may go (a repair)
  const BIG = '9999999999';
  runChain('row-name-big', { keys: base }, [
    S('a new row named past 32 bits', (t, r, now) => { t.keys[BIG] = row([newKey(), newKey()], now - HOUR, 'ea', 8); return { keys: t, rules: r }; }, 'never'),
    S('a new row named with a leading 0', (t, r, now) => { t.keys['0026120801'] = row([newKey(), newKey()], now - HOUR, 'ea', 8); return { keys: t, rules: r }; }, 'never'),
  ]);
  runChain('inject-row-name-big', { keys: base }, [
    S('inject: a row named past 32 bits', (t, r, now) => { t.keys[BIG] = row([newKey(), newKey()], now - HOUR, 'ea', 8); return { keys: t, rules: r }; }, undefined, { inject: true }),
    S('the stamp of the live row, that row its only successor (no routine stamp)', stampLive(), 'digest'),
    S('way out: the row taken off', (t, r) => { delete t.keys[BIG]; return { keys: t, rules: r }; }, 'digest', { check: repairLine(new RegExp('^repair: base row ' + BIG + ' ')) }),
  ]);
  // a new row with one key: routine, with a note (another platform's key, added later, is routine too)
  runChain('one-key-row', { keys: base }, [
    S('a new row with one key', (t, r, now) => { const R = nextBuild(); t.keys[R] = row([newKey()], now - HOUR, 'ea', 8); return { keys: t, rules: r }; }, 'routine',
      { check: (r) => (Array.isArray(r.notes) && r.notes.some((n) => /has one key/.test(n)) ? null : 'no note that the new row has one key: ' + J(r.notes || []).slice(0, 300)) }),
    S('its second key added', (t, r) => { const R = String(buildN - 1); const id = newKey(); t.keys[R].pubs.push(id); t.keys[R].pubInfo[id] = info('ea', 8); return { keys: t, rules: r }; }, 'routine'),
  ]);
}

// ---------- the random chain ----------
function random() {
  const steps = [];
  // (each routine shape once first, its details still random: whether the chain gets to every shape does not hang on the
  //   seed, and later steps start from a table that has them)
  if (N_RANDOM > 0) for (const k of ['new-row', 'add-key', 'stamp', 'at']) steps.push({ name: k + ' (each routine shape once)', act: (t, r, now) => (isObj(t) && isObj(t.keys) ? ACT[k](t, r, now) : null) });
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
    // (now and then a push of two commits: the first one carries what another action makes of the base -- a version between)
    const midK = RND.f() < 0.1 ? RND.pick(BENIGN.concat(APPROVE)) : null;
    steps.push({ name: ks.join('+') + (midK ? ' (two commits, ' + midK + ' first)' : ''), act: (t, r, now) => {
      if (!isObj(t) || !isObj(t.keys)) return null;
      let cur = { keys: t, rules: r }, any = false;
      for (const k of ks) { const m = ACT[k](cur.keys, cur.rules, now); if (m) { cur = m; any = true; } }
      return any ? cur : null;
    }, parts: midK ? [(t, r, now) => ((isObj(t) && isObj(t.keys) && ACT[midK](t, r, now)) || { keys: isObj(t) ? t : String(t), rules: r })] : undefined });
  }
  // (at least one change past the check in every chain: some seeds draw none in 40 pushes -- seed 3 -- and the coverage check
  //   below would be red for the seed, not for the tool; review 7. Drawn only when none was, so a seed that drew one keeps
  //   its chain as it was)
  if (N_RANDOM > 0 && !steps.some((s) => s.inject)) {
    const k = RND.pick(NEVER.concat(['drop-row', 'unstamp']));
    steps.splice(4 + RND.int(0, Math.max(0, steps.length - 4)), 0,
      { name: 'inject ' + k + ' (none drawn: one put in)', act: (t, r, now) => (isObj(t) ? ACT[k](t, r, now) : null), inject: true },
      { name: 'new-row after an injection', act: (t, r, now) => (isObj(t) && isObj(t.keys) ? ACT['new-row'](t, r, now, 'ea') : null), expect: 'routine' });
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


// ---------- the two files that run the judge ----------
// what the old file printed last, under the name of the file that ran
function finish(name) {
  if (failN) {
    console.log('\n[' + name + '] FAIL ' + failN + ' (tool ' + path.relative(ROOT, TOOL) + ', seed ' + SEED + ', ' + N_RANDOM + ' random pushes)');
    process.exit(1);
  }
  console.log('\n[' + name + '] ALL PASS (tool ' + path.relative(ROOT, TOOL) + ', seed ' + SEED + ', ' + N_RANDOM + ' random pushes)');
}
module.exports = { fixed, random, finish };
