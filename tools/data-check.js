#!/usr/bin/env node
'use strict';
// ============================================================
// tools/data-check.js -- the check of the data files that are out of the code fingerprint (O1247, 2026-12-08, v5)
// ============================================================
// Why: tools/code-hash.js leaves the key table (attest-keys.json) and the remote numbers (rules-cfg.json) out of the
//   fingerprint (DATA_JSON), so a push of one no longer makes the reconcile prove the whole suite again. The suite never
//   guarded their content; this does, before every push to main (the operators' push gate) and on main by
//   .github/workflows/data-check.yml (an alert outside the settle path). The hand-written lists (lists/**) stay code.
// What it compares: what the job would DO differently -- the outcome of a record, worked out with the job's own reader:
//   - the key table, per (row, key): attest.applyKeyPolicy reads the row (the reader treats each row on its own) and the
//     outcome follows verifySoloRecord's order -- no row, or a row with no keys left = pending(unknown-key); the key among
//     the row's usable keys = accept(sealed|unsealed, elpN) (unsealed is rejected on the production board, dev-key-on-prod);
//     among its held keys = pending(key-<why>); else reject(bad-sig) (the solo lane and the match signature also flag it).
//     Four readings (channel ea / playtest / demo / null = "unbound", validate.js KEY_CHANNEL), over time: the outcome
//     changes only at the thresholds of the row's stamps (revoke at rv, retire past max(rt + grace, keepUntil); each +-1 ms).
//     Each row also has its "other keys" (a record signed by a key the row does not list). test/data-check-chain.js signs
//     real records with keys it holds and checks every outcome here against the job's functions themselves;
//     test/data-check-verifiers.js checks that the job's seven verifiers (solo, couch, match signature, campaign, campaign
//     endless, campaign story, rfduo) all give these outcomes, and that no eighth one appears unseen.
//   - the remote numbers: the revision and its numbers as validate.loadRulesCfg reads the file (no file / {} = revision 0,
//     the defaults) and the log as tools/rules-cfg.js read() reads it (a record for people: the job reads only the
//     current numbers, a settled couch match carries its revision and is never read again).
//   The readers (attest.js, validate.js, points-plan.js, tools/rules-cfg.js -- loaded by path: a push gate that refuses
//   "this tool and the data in one push" names them) are the ones of the tree pushed (--head): its *.js files are read out
//   of the commit. Whether a self-check finding was there before is asked of the base's own readers (a push that changes
//   only the readers and so turns the live data bad is this push's). The facts of the past (a key that ever carried a
//   retire stamp, a row name or a key ever seen, the numbers a revision last had in force) come from the git history of
//   the two files up to the base -- they must be kept in a file before that history is ever squashed.
// Three tiers for a push (--base -> --head):
//   never (no trailer lets it through) -- judged base -> head, the facts from history:
//     a key that went live (a retire stamp in any version so far, or a revoke in force in the base) leaves its row ·
//     a revoke in force is moved later or taken off · a (row, key) of either side becomes rejected where it was accepted or
//     pending (on either board) · the dev key becomes accepted on the production board · sealed (a boolean in a base row
//     that passes the self-check) changes · the revision goes down or skips, keeps its number with other numbers, or takes
//     a number it last had in force with other numbers · the log is not the base's (same revision: entry for entry; the
//     next revision: the base's current numbers in front, until an ISO time not after the push + 1 h, then the base's log,
//     126 entries at most) · a name the head's reader does not know and the base does not have · the self-check (the
//     format; the numbers usable; no logged revision at or above the current one, none twice).
//     preexisting: a self-check finding of a row (or the top of the table, or the remote numbers file) this push leaves
//     as it was is a note, not a finding -- something that came in past the check must not block every later push. If one
//     must land, only the push gate's override with the user's yes (this check, run on main, then alerts once).
//   routine (no trailer) -- every changed row has exactly ONE of these shapes (the same shape on several of its keys is
//     fine), the remote numbers file is the base's byte for byte, nothing outside the rows changed, AND the outcomes
//     change only the way the shape says (the second lock: a shape is not trusted on its own):
//     new row (name and keys never seen, no stamp, sealed, ea keys with elp): its keys pending / rejected -> accepted or
//       pending; its other keys pending -> rejected · key added (not the dev row; no key of the base row carries a stamp; the
//       key never seen, no stamp, the row's ch and elp; the row's at may change with it -- the only shape that may take
//       the at along): rejected -> accepted or pending · retire stamp (only retiredAt
//       added; the key never stamped before; push - 24 h <= stamp <= push + 1 h; the head has a successor of the key's
//       channel: a sealed row with a larger build number, a key of that channel, no key stamped or revoked): accepted for
//       good -> accepted until push + 6 days or later, then pending(key-retired), on its own channel at least · at changed:
//       no outcome changes.
//   digest (the person approves the effect lines; a commit of the push carries Data-check-allow: dc5-<16 hex> in its
//     trailer block, as git parses it) -- the rest. The digest is sha256 over the blob ids of both files on both sides and
//     the sorted effect lines; a digest no change uses, or a trailer not in that form, is red.
// Usage: node tools/data-check.js --base <rev|000...0> [--head <rev>] [--json] [--root <dir>]
//        node tools/data-check.js --self-only [--head <rev>] [--json] [--root <dir>]
//   --head absent = the files on disk, read with the code on disk; --base all-zero = a new branch: the self-check only.
//   No --now: the push instant is the clock (the module's check({ now }) is for tests).
// Exit: 0 good · 1 the data is not pushed / not kept as is · 2 could not check (usage, an unknown rev, a shallow clone, a
//   blob of the history that cannot be read, a reader that crashed). Never 0 for "could not check".
// ============================================================
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const KEYS_FILE = 'attest-keys.json', RULES_FILE = 'rules-cfg.json';
const ELP_FROM = 2026112202;   // the first ea package whose keys carry elp (O942, endless rules version 7)
const ELP_MIN = 7;
const ROW_FIELDS = ['pubs', 'sealed', 'at', 'pubInfo'];
const INFO_FIELDS = ['ch', 'elp', 'retiredAt', 'keepUntil', 'revokedAt'];
const STAMPS = ['retiredAt', 'keepUntil', 'revokedAt'];
const HEX64 = /^[0-9a-f]{64}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const isoMs = (v) => { if (typeof v !== 'string' || !ISO.test(v)) return null; const t = Date.parse(v); return Number.isFinite(t) ? t : null; };
const readerMs = (v) => { const t = Date.parse(String(v || '')); return Number.isFinite(t) ? t : null; };   // attest.js isoMs
const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const ZERO = /^0+$/;
const J = JSON.stringify;
const FAR = 8.64e15;
const DAY = 86400000, HOUR = 3600000;
const short = (p) => String(p).slice(0, 8);
const TAG = 'data-check v5';
const LANES = ['ea', 'playtest', 'demo', null];
const laneName = (l) => (l === null ? 'unbound' : l);
const OTHER = '(other keys)';
const NEVER_NOTE = 'No trailer lets this through. If it must land, only the push gate\'s override with the user\'s yes; this check on main then alerts once and treats it as preexisting from then on.';

// canonical JSON (keys sorted), for "did this part change"
const canon = (v) => J(v, (k, x) => (isObj(x) ? Object.keys(x).sort().reduce((m, y) => (m[y] = x[y], m), {}) : x));

// ---------- the raw text: keys written twice ----------
// JSON.parse keeps the last of two equal keys without a word: text that already parsed -> ['<path>/<key>', ...]
function dupKeys(text) {
  const s = String(text), out = [];
  let i = 0;
  const ws = () => { while (i < s.length && (s[i] === ' ' || s[i] === '\n' || s[i] === '\r' || s[i] === '\t')) i++; };
  const str = () => {
    let j = i + 1;
    while (j < s.length && s[j] !== '"') j += s[j] === '\\' ? 2 : 1;
    const raw = s.slice(i, j + 1);
    i = j + 1;
    try { return JSON.parse(raw); } catch (e) { return raw; }
  };
  const val = (p, depth) => {
    ws();
    if (depth > 200) throw new Error('nested too deep');
    if (s[i] === '{') {
      i++; ws();
      if (s[i] === '}') { i++; return; }
      const seen = new Set();
      for (;;) {
        ws();
        const k = str();
        if (seen.has(k)) out.push(p + '/' + k); else seen.add(k);
        ws(); i++;   // ':'
        val(p + '/' + k, depth + 1);
        ws();
        if (s[i] === ',') { i++; continue; }
        i++; return;   // '}'
      }
    }
    if (s[i] === '[') {
      i++; ws();
      if (s[i] === ']') { i++; return; }
      for (let n = 0; ; n++) {
        val(p + '[' + n + ']', depth + 1);
        ws();
        if (s[i] === ',') { i++; continue; }
        i++; return;   // ']'
      }
    }
    if (s[i] === '"') { str(); return; }
    while (i < s.length && ',]} \n\r\t'.indexOf(s[i]) < 0) i++;
  };
  if (s.charCodeAt(0) === 0xfeff) i = 1;
  val('', 0);
  return out;
}

// ---------- the key table: the self-check ----------
// a parsed table -> [{ msg, units: ['row:<R>' | 'top'] }]; ctx = { channels, elpMax }
function keysAbs(j, ctx) {
  const out = [];
  const top = (msg) => out.push({ msg: 'attest-keys.json: ' + msg, units: ['top'] });
  const at = (R, msg, more) => out.push({ msg: 'attest-keys.json ' + R + ': ' + msg, units: ['row:' + R].concat((more || []).map((x) => 'row:' + x)) });
  if (!isObj(j)) { top('not an object'); return out; }
  for (const f of Object.keys(j)) if (f !== 'v' && f !== 'keys') top('unknown top-level field "' + f + '"');
  if (j.v !== 1) top('v is ' + J(j.v) + ', not 1');
  if (!isObj(j.keys)) { top('keys is not an object'); return out; }
  const K = j.keys, seen = {};
  const dev = K.dev;
  if (!isObj(dev) || dev.sealed !== false || !Array.isArray(dev.pubs) || !dev.pubs.length) at('dev', 'the dev row must be there, unsealed (sealed:false), with its pubs');
  const devPubs = isObj(dev) && Array.isArray(dev.pubs) ? dev.pubs : [];
  for (const R of Object.keys(K)) {
    const e = K[R];
    if (R !== 'dev' && !/^[0-9]{10}$/.test(R)) at(R, 'a row name is a 10-digit build number or "dev"');
    if (!isObj(e)) { at(R, 'not an object'); continue; }
    for (const f of Object.keys(e)) if (ROW_FIELDS.indexOf(f) < 0) at(R, 'unknown field "' + f + '"');
    if (typeof e.sealed !== 'boolean') at(R, 'sealed must be true or false');
    if (R !== 'dev' && e.sealed !== true) at(R, 'a build row is sealed (only the dev row is not)');
    if (e.at !== undefined && isoMs(e.at) === null) at(R, 'at is not a time written YYYY-MM-DDTHH:MM:SSZ: ' + J(e.at));
    if (!Array.isArray(e.pubs) || !e.pubs.length) { at(R, 'pubs must be a non-empty list'); continue; }
    for (const p of e.pubs) {
      if (typeof p !== 'string' || !HEX64.test(p)) { at(R, 'a pub is not 64 lowercase hex: ' + J(p).slice(0, 80)); continue; }
      if (R !== 'dev' && (/^0+$/.test(p) || /^f+$/.test(p) || devPubs.indexOf(p) >= 0)) at(R, 'key ' + short(p) + ' is all 0 / all f / the dev key -- not a package key', ['dev']);
      if (seen[p]) at(R, 'key ' + short(p) + ' is in row ' + seen[p] + ' as well', [seen[p]]);
      seen[p] = R;
    }
    if (new Set(e.pubs).size !== e.pubs.length) at(R, 'the same pub twice');
    const info = e.pubInfo;
    if (info !== undefined && !isObj(info)) { at(R, 'pubInfo is not an object'); continue; }
    for (const p of Object.keys(info || {})) if (e.pubs.indexOf(p) < 0) at(R, 'pubInfo for a key not in pubs: ' + short(p));
    for (const p of e.pubs) {
      const i = (info || {})[p], kp = 'key ' + short(p) + ': ';
      if (i !== undefined && !isObj(i)) { at(R, kp + 'pubInfo entry is not an object'); continue; }
      for (const f of Object.keys(i || {})) if (INFO_FIELDS.indexOf(f) < 0) at(R, kp + 'unknown field "' + f + '"');
      for (const f of STAMPS) if (i && i[f] !== undefined && isoMs(i[f]) === null) at(R, kp + f + ' is not a time written YYYY-MM-DDTHH:MM:SSZ: ' + J(i[f]));
      for (const f of ['ch', 'elp']) if (i && i[f] !== undefined && i[f] !== null && typeof i[f] === 'object') at(R, kp + f + ' is an object or a list');
      if (!e.sealed) continue;
      if (!i || ctx.channels.indexOf(i.ch) < 0) { at(R, kp + 'a sealed key needs ch in ' + ctx.channels.join(' / ') + ' (unlabeled = accepted on every channel)'); continue; }
      if (i.elp === undefined) { if (i.ch === 'ea' && Number(R) >= ELP_FROM) at(R, kp + 'an ea key of build ' + ELP_FROM + ' or later needs elp (missing = its runs settle under endless rules version 6)'); }
      else if (i.ch !== 'ea') at(R, kp + 'elp on a ' + i.ch + ' key (only ea packages carry the endless rules version)');
      else if (!Number.isInteger(i.elp) || i.elp < ELP_MIN) at(R, kp + 'elp ' + J(i.elp) + ' is not ' + ELP_MIN + '..' + ctx.elpMax);
      else if (i.elp > ctx.elpMax) at(R, kp + 'elp ' + i.elp + ' is newer than this tree reads (points-plan.js ELP.VER ' + ctx.elpMax + '): push the reader first');
    }
  }
  return out;
}
// keys written twice, as findings (a row's own, or the top of the table)
function dupFindings(text) {
  return dupKeys(text).map((p) => { const m = /^\/keys\/([^/]+)/.exec(p); return { msg: 'attest-keys.json: key written twice in the text (only the last one counts): ' + p, units: [m ? 'row:' + m[1] : 'top'] }; });
}
// notes (never red): an ea key whose elp is below the highest elp of a smaller build number
function keysNotes(j) {
  const out = [], K = (j && isObj(j.keys)) ? j.keys : {};
  let best = 0, bestRow = null;
  for (const R of Object.keys(K).filter((r) => /^[0-9]{10}$/.test(r)).sort()) {
    const e = K[R];
    if (!isObj(e) || !e.sealed || !Array.isArray(e.pubs)) continue;
    const vers = e.pubs.map((p) => ((e.pubInfo || {})[p] || {})).filter((i) => i.ch === 'ea').map((i) => (Number.isInteger(i.elp) ? i.elp : 6));
    if (!vers.length) continue;
    const lo = Math.min(...vers);
    if (lo < best) out.push('attest-keys.json ' + R + ': elp ' + lo + ' is below elp ' + best + ' of the smaller build ' + bestRow + ' (fine for a hotfix cut from an older release line; otherwise check the label)');
    if (Math.max(...vers) > best) { best = Math.max(...vers); bestRow = R; }
  }
  return out;
}

// ---------- the key table: outcomes (the job's reader) ----------
const SPKI = Buffer.from('302a300506032b6570032100', 'hex');
const identCache = new Map();
// the key a raw entry verifies as (attest pubKeyObj: SPKI prefix + Buffer.from(hex)); null = it verifies nothing
function identOf(raw) {
  const k = typeof raw === 'string' ? raw : J(raw);
  if (identCache.has(k)) return identCache.get(k);
  let id = null;
  try { id = crypto.createPublicKey({ key: Buffer.concat([SPKI, Buffer.from(raw, 'hex')]), format: 'der', type: 'spki' }).export({ type: 'spki', format: 'der' }).slice(-32).toString('hex'); } catch (e) { id = null; }
  identCache.set(k, id);
  return id;
}
// a row name a record can claim (verifySoloRecord: keyName = 'dev' or String(keyId >>> 0))
const claimable = (R) => R === 'dev' || (/^[1-9][0-9]{0,9}$/.test(R) && Number(R) <= 4294967295);
// the outcome of a record signed by identity id claiming row R, the row's raw entry ent, read on lane at instant t
function outcomeAt(A, R, ent, id, lane, t) {
  const e = A.applyKeyPolicy({ [R]: ent }, { channel: lane, nowMs: t })[R];
  const held = (e && Array.isArray(e.held)) ? e.held : [];
  if (!e || !Array.isArray(e.pubs) || !(e.pubs.length || held.length)) return 'pending(unknown-key)';
  if (id !== OTHER) {
    for (const p of e.pubs) if (identOf(p) === id) return 'accept(' + (e.sealed ? 'sealed' : 'unsealed') + ',elp' + A.keyElpVer(e, p) + ')';
    for (const h of held) if (identOf(h.pub) === id) return 'pending(key-' + h.reason + ')';
  }
  return 'reject(bad-sig)';
}
function rowThresholds(A, ents) {
  const out = new Set([-FAR, FAR]);
  for (const e of ents) {
    if (!isObj(e) || !isObj(e.pubInfo)) continue;
    for (const p of Object.keys(e.pubInfo)) {
      const i = e.pubInfo[p];
      if (!isObj(i)) continue;
      for (const f of STAMPS) {
        const v = readerMs(i[f]);
        if (v === null) continue;
        for (const b of [v, v + A.KEY_RETIRE_GRACE_MS]) for (const d of [-1, 0, 1]) out.add(b + d);
      }
    }
  }
  return [...out].filter((x) => x >= -FAR && x <= FAR).sort((a, b) => a - b);
}
const identsOf = (e) => (isObj(e) && Array.isArray(e.pubs) ? e.pubs.map(identOf).filter(Boolean) : []);
// row R: base entry a, head entry b (undefined = no row) -> [{ R, id, lane, before: segs, after: segs }] for every (row, key)
//   of either side and the row's other keys, every lane
function rowCells(A, R, a, b) {
  const cands = rowThresholds(A, [a, b]);
  const ids = [...new Set(identsOf(a).concat(identsOf(b)))].concat([OTHER]);
  const segsOf = (ent, id, lane) => {
    const segs = [];
    for (const c of cands) { const o = outcomeAt(A, R, ent, id, lane, c); if (!segs.length || segs[segs.length - 1][1] !== o) segs.push([c, o]); }
    return segs;
  };
  const out = [];
  for (const id of ids) for (const lane of LANES) out.push({ R, id, lane: laneName(lane), before: segsOf(a, id, lane), after: segsOf(b, id, lane) });
  return out;
}
const segStr = (segs) => segs.map(([s, o], i) => (i === 0 ? o : 'from ' + new Date(s).toISOString() + ' ' + o)).join('; ');
const lookup = (segs, t) => { let o = segs[0][1]; for (const [s, x] of segs) if (s <= t) o = x; return o; };
const prodOf = (o) => (/^accept\(sealed/.test(o) ? 'settle' : /^accept\(unsealed/.test(o) ? 'reject' : /^pending/.test(o) ? 'pending' : 'reject');
const testOf = (o) => (/^accept/.test(o) ? 'settle' : /^pending/.test(o) ? 'pending' : 'reject');
// cells -> effect lines (lanes with the same before / after on one line)
function keyLines(cells) {
  const by = new Map();
  for (const c of cells) {
    const x = segStr(c.before), y = segStr(c.after);
    if (x === y) continue;
    const k = c.R + '\u0000' + c.id + '\u0000' + x + ' => ' + y;
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(c.lane);
  }
  return [...by].map(([k, lanes]) => { const [R, id, d] = k.split('\u0000'); return 'key ' + R + ' ' + id + ' ' + lanes.join(',') + ': ' + d; });
}

// ---------- the remote numbers ----------
// text (null = no file) -> { bad, rev, vals, log: [{ rev, vals, until? }], raw } as the head's readers read it
function rulesEff(text, ctx) {
  if (!ctx.tmp) ctx.tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'data-check-'));   // (one per check; check() removes it)
  const f = path.join(ctx.tmp, RULES_FILE);
  try { fs.unlinkSync(f); } catch (e) { /* none yet */ }
  if (text != null) fs.writeFileSync(f, text);
  const cur = ctx.V.loadRulesCfg(f), rd = ctx.RC.read(f);
  let raw = null;
  if (text != null) { try { raw = JSON.parse(text); } catch (e) { raw = null; } }
  return { bad: cur.bad || null, rev: cur.rev, vals: cur.vals, log: rd.bad ? [] : rd.log.map((x) => Object.assign({ rev: x.rev, vals: x.vals }, x.until ? { until: x.until } : {})), raw };
}
const curStr = (r) => (r.bad ? 'unusable(' + r.bad + ')' : 'rev ' + r.rev + ' ' + J(r.vals));
const logStr = (x) => 'rev ' + x.rev + ' ' + J(x.vals) + (x.until ? ' until ' + x.until : '');
function rulesLines(a, b) {
  const out = [];
  if (curStr(a) !== curStr(b)) out.push('rules current: ' + curStr(a) + ' => ' + curStr(b));
  const rest = a.log.map(logStr);
  for (const l of b.log.map(logStr)) { const i = rest.indexOf(l); if (i >= 0) rest.splice(i, 1); else out.push('rules log: + ' + l); }
  for (const l of rest) out.push('rules log: - ' + l);
  return out;
}
// the self-check of a remote numbers side -> [message]
function rulesAbs(r) {
  if (r.bad) return ['rules-cfg.json: the job cannot use it (' + r.bad + ')'];
  const revs = r.log.map((x) => x.rev);
  const out = [];
  if (revs.some((x) => x >= r.rev)) out.push('rules-cfg.json: the log has revision ' + revs.filter((x) => x >= r.rev).join(', ') + ' at or above the current revision ' + r.rev);
  if (new Set(revs).size !== revs.length) out.push('rules-cfg.json: the log has a revision twice (' + revs.filter((x, i) => revs.indexOf(x) !== i).join(', ') + ')');
  return out;
}
// the names of a raw file the reader does not know (top-level / vals / log entries / their vals)
function unknownNames(raw, keys) {
  const out = new Set();
  if (!isObj(raw)) return out;
  for (const k of Object.keys(raw)) if (['rev', 'vals', 'log'].indexOf(k) < 0) out.add(k);
  if (isObj(raw.vals)) for (const k of Object.keys(raw.vals)) if (keys.indexOf(k) < 0) out.add('vals.' + k);
  if (Array.isArray(raw.log)) for (const x of raw.log) {
    if (!isObj(x)) continue;
    for (const k of Object.keys(x)) if (['rev', 'vals', 'until'].indexOf(k) < 0) out.add('log[].' + k);
    if (isObj(x.vals)) for (const k of Object.keys(x.vals)) if (keys.indexOf(k) < 0) out.add('log[].vals.' + k);
  }
  return out;
}

// ---------- git ----------
function gitIn(root) {
  return (args, input) => cp.execFileSync('git', ['-C', root].concat(args), { maxBuffer: 1 << 30, input, stdio: [input == null ? 'ignore' : 'pipe', 'pipe', 'pipe'] });
}
// blob ids -> contents (one cat-file process; a blob-less clone fetches the missing ones in one request first)
const PROMISOR = new Map();   // root -> the promisor remote of a blob-less clone ('' = none); read once per process
function promisorOf(root) {
  if (PROMISOR.has(root)) return PROMISOR.get(root);
  const git = gitIn(root);
  const cfgGet = (args) => { try { return String(git(['config'].concat(args))).trim(); } catch (e) { return ''; } };
  // (remote.<name>.promisor = true; older git wrote extensions.partialclone = <name>)
  const promisor = (cfgGet(['--get-regexp', '^remote\\..*\\.promisor$']).split('\n').map((l) => l.split(/\s+/)).find((x) => x[1] === 'true') || [])[0];
  const name = promisor ? promisor.replace(/^remote\./, '').replace(/\.promisor$/, '') : cfgGet(['--get', 'extensions.partialclone']);
  PROMISOR.set(root, name);
  return name;
}
// walk = the rev-list arguments whose objects hold the ids (a tree, or the history of the two files)
function readBlobs(root, ids, walk) {
  const git = gitIn(root);
  if (!ids.length) return new Map();
  const promisorName = walk ? promisorOf(root) : '';
  if (promisorName) {
    // a blob-less clone (data-check.yml's checkout; the operators' clones): on demand one by one is about 2 s a blob
    //   (96 versions on 2026-12-08: 198 s cold, 3 s batched). Which are missing comes from rev-list --missing=print, which
    //   never fetches (cat-file --batch-check would fetch each missing one right there, one by one); then one fetch for all.
    //   The fetch writes git objects into the clone and nothing else.
    const want = new Set(ids);
    const missing = String(git(['rev-list', '--objects', '--missing=print'].concat(walk))).split('\n').filter((l) => l[0] === '?' && want.has(l.slice(1).trim())).map((l) => l.slice(1).trim());
    if (missing.length) { try { git(['-c', 'fetch.negotiationAlgorithm=noop', 'fetch', '-q', '--no-tags', '--no-write-fetch-head', '--no-auto-maintenance', '--stdin', promisorName], [...new Set(missing)].join('\n') + '\n'); } catch (e) { /* on demand below */ } }
  }
  const outBuf = git(['cat-file', '--batch'], ids.join('\n') + '\n');
  const texts = new Map();
  let off = 0;
  while (off < outBuf.length) {
    const nl = outBuf.indexOf(10, off);
    const head = outBuf.slice(off, nl).toString('utf8');
    const hm = /^([0-9a-f]+) (\w+) (\d+)$/.exec(head);
    if (!hm) throw new Error('blob not readable: ' + head.slice(0, 120));
    const size = Number(hm[3]);
    texts.set(hm[1], outBuf.slice(nl + 1, nl + 1 + size));
    off = nl + 1 + size + 1;
  }
  for (const id of ids) if (!texts.has(id)) throw new Error('blob not readable: ' + id);
  return texts;
}
// a side: a commit, or (rev null) the files on disk -> { read(file) -> text | null, blob(file) -> id | '-' }
function side(root, rev) {
  const git = gitIn(root);
  const ids = {};
  if (rev) {
    for (const l of String(git(['ls-tree', rev + '^{commit}', '--', KEYS_FILE, RULES_FILE])).split('\n')) {   // (throws on an unknown rev)
      const m = /^\d+ blob ([0-9a-f]+)\t(.+)$/.exec(l);
      if (m) ids[m[2]] = m[1];
    }
  }
  const texts = rev ? readBlobs(root, Object.values(ids), [rev + '^{tree}']) : null;
  return {
    read: (f) => {
      if (!rev) { try { return fs.readFileSync(path.join(root, f), 'utf8'); } catch (e) { if (e && e.code === 'ENOENT') return null; throw e; } }
      return ids[f] ? texts.get(ids[f]).toString('utf8') : null;
    },
    blob: (f, text) => {
      if (rev) return ids[f] || '-';
      return text == null ? '-' : String(git(['hash-object', '--stdin', '--path=' + f], text)).trim();
    },
  };
}
// the job's reader as a commit carries it: its *.js files written out to a temp dir (no tar needed) -> { dir, key } (key = the
//   files and their blobs; same = the key given: no copy, dir null)
function codeOfCommit(root, rev, same) {
  const git = gitIn(root);
  const list = String(git(['ls-tree', '-r', '-z', rev + '^{commit}'])).split('\0').filter(Boolean).map((l) => /^\d+ blob ([0-9a-f]+)\t(.+)$/.exec(l)).filter((m) => m && /\.js$/.test(m[2]));
  const key = list.map((m) => m[1] + ' ' + m[2]).join('\n');
  if (same !== undefined && same !== null && key === same) return { dir: null, key };
  const texts = readBlobs(root, [...new Set(list.map((m) => m[1]))], [rev + '^{tree}']);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'data-check-code-'));
  for (const m of list) { const p = path.join(dir, m[2]); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, texts.get(m[1])); }
  return { dir, key };
}
function loadReaders(code) {
  const A = require(path.join(code, 'attest.js')), PP = require(path.join(code, 'points-plan.js'));
  return { code, A, PP, V: require(path.join(code, 'validate.js')), RC: require(path.join(code, 'tools', 'rules-cfg.js')), channels: A.KEY_CHANNELS, elpMax: PP.ELP.VER };
}

// ---------- memory: the facts of the past, from the base backwards ----------
// -> { stamped: Map id -> Set rows (rows it carried a retire stamp in), ids: Set, rows: Set, revLast: Map rev -> J(vals)
//      (the newest version it was in force), lastGood: { [file]: { text, blob } }, versions }
function memory(root, base, ctx, bs) {
  const mem = { stamped: new Map(), ids: new Set(), rows: new Set(), revLast: new Map(), lastGood: {}, versions: 0 };
  const git = gitIn(root);
  if (String(git(['rev-parse', '--is-shallow-repository'])).trim() === 'true') throw new Error('a shallow clone: the history (the memory) is not all there');
  const log = String(git(['log', '-m', '--raw', '--no-abbrev', '--format=C %H', base, '--', KEYS_FILE, RULES_FILE]));
  const vers = [], seenBlob = new Set();
  for (const l of log.split('\n')) {
    const m = /^:\d+ \d+ [0-9a-f]+ ([0-9a-f]+) [A-Z]\d*\t(.+)$/.exec(l);
    if (!m || /^0+$/.test(m[1]) || (m[2] !== KEYS_FILE && m[2] !== RULES_FILE)) continue;
    if (seenBlob.has(m[2] + ' ' + m[1])) continue;
    seenBlob.add(m[2] + ' ' + m[1]);
    vers.push({ file: m[2], blob: m[1] });
  }
  // the base's own copies too (a base whose file never changed in a commit of its own still has it)
  bs = bs || side(root, base);
  for (const f of [KEYS_FILE, RULES_FILE]) { const b = bs.blob(f); if (b !== '-' && !seenBlob.has(f + ' ' + b)) { seenBlob.add(f + ' ' + b); vers.unshift({ file: f, blob: b }); } }
  if (!vers.length) return mem;
  const texts = readBlobs(root, [...new Set(vers.map((v) => v.blob))], [base, '--', KEYS_FILE, RULES_FILE]);
  mem.versions = vers.length;
  for (const v of vers) {   // newest first
    const text = texts.get(v.blob).toString('utf8');
    if (v.file === KEYS_FILE) {
      let j = null;
      try { j = JSON.parse(text); } catch (e) { j = null; }
      if (!isObj(j) || !isObj(j.keys)) continue;
      if (!mem.lastGood[KEYS_FILE]) mem.lastGood[KEYS_FILE] = { text, blob: v.blob };
      for (const R of Object.keys(j.keys)) {
        mem.rows.add(R);
        const e = j.keys[R];
        if (!isObj(e) || !Array.isArray(e.pubs)) continue;
        for (const p of e.pubs) {
          const id = identOf(p);
          if (!id) continue;
          mem.ids.add(id);
          const i = isObj(e.pubInfo) && isObj(e.pubInfo[p]) ? e.pubInfo[p] : null;
          if (i && i.retiredAt !== undefined) { if (!mem.stamped.has(id)) mem.stamped.set(id, new Set()); mem.stamped.get(id).add(R); }
        }
      }
    } else {
      const r = rulesEff(text, ctx);
      if (r.bad) continue;
      if (!mem.lastGood[RULES_FILE] && !rulesAbs(r).length) mem.lastGood[RULES_FILE] = { text, blob: v.blob };
      if (!mem.revLast.has(r.rev)) mem.revLast.set(r.rev, J(r.vals));
    }
  }
  return mem;
}

// ---------- trailers ----------
const DIGEST_FORM = /^dc5-[0-9a-f]{16}$/;
function trailersOf(root, base, head) {
  const out = String(gitIn(root)(['log', '--format=%H%x00%(trailers:key=Data-check-allow,valueonly)%x1e', base + '..' + head]));
  const vals = [];
  for (const rec of out.split('\x1e')) {
    const [c, t] = rec.replace(/^\n/, '').split('\0');
    if (!c || t === undefined) continue;
    for (const v of t.split('\n').map((x) => x.trim()).filter(Boolean)) vals.push({ commit: c.trim(), value: v });
  }
  return vals;
}

// ---------- the whole check ----------
// opts = { root (a git checkout), code (the readers; default: --head's tree, or the disk), base (rev | all-zero; required
//   unless selfOnly), head (rev | null = disk), now (ms; tests only), selfOnly } ->
//   { tier, errors, notes, preexisting, effects, rawPaths, relative, digest, needs, trailers, code }
function check(opts) {
  if (opts.base === '' || opts.head === '') throw new Error('--base / --head is empty: give a commit (all zeros for "no base")');
  if (!opts.selfOnly && (opts.base === undefined || opts.base === null)) throw new Error('--base is required (a commit, or all zeros for a new branch); --self-only for the self-check alone');
  const root = opts.root || ROOT;
  const now = Number.isFinite(opts.now) ? opts.now : Date.now();
  const hasBase = !opts.selfOnly && !ZERO.test(String(opts.base));
  // the readers: the head's (its effects, its self-check) and the base's (is a self-check finding of the base's own? a push
  //   that changes only the readers and turns the live data bad is then not "preexisting": the base's readers took it)
  const tmps = [];
  let headDir, baseDir;
  if (opts.code) { headDir = baseDir = opts.code; }
  else {
    const h = opts.head ? codeOfCommit(root, opts.head) : null;
    if (h) tmps.push(h.dir);
    headDir = h ? h.dir : ROOT;
    if (hasBase) {
      const b = codeOfCommit(root, opts.base, h ? h.key : null);
      if (b.dir) tmps.push(b.dir);
      baseDir = b.dir || headDir;
    }
  }
  let ctx = null, bctx = null;
  try {
    ctx = loadReaders(headDir);
    bctx = baseDir && baseDir !== headDir ? loadReaders(baseDir) : ctx;
    ctx.base = bctx;
    const r = run(ctx, root, opts, now);
    r.code = opts.code ? 'the code option' : opts.head ? 'the tree of ' + opts.head : 'the code on disk';
    return r;
  } finally {
    for (const d of tmps) fs.rmSync(d, { recursive: true, force: true });
    for (const c of [ctx, bctx]) if (c && c.tmp) { fs.rmSync(c.tmp, { recursive: true, force: true }); c.tmp = null; }
  }
}
function run(ctx, root, opts, now) {
  const A = ctx.A;
  const base = opts.selfOnly || ZERO.test(String(opts.base)) ? null : opts.base;
  const H = side(root, opts.head || null), B = base ? side(root, base) : null;
  const errors = [], notes = [], pre = [], effects = [], rawPaths = [], relative = [];
  const res = { tier: 'never', errors, notes, preexisting: pre, effects, rawPaths, relative, digest: null, needs: [], trailers: [] };
  const never = (m) => errors.push(m);
  // ---- the head: the self-check ----
  const kh = H.read(KEYS_FILE), rh = H.read(RULES_FILE);
  let jh = null, parsed = false;   // (parsed, not jh: a table written as null / false / 0 parses and is checked)
  if (kh == null) never('attest-keys.json: missing');
  else { try { jh = JSON.parse(kh); parsed = true; } catch (e) { never('attest-keys.json: not JSON (' + e.message + ') -- every signed record would wait'); } }
  const headFind = parsed ? dupFindings(kh).concat(keysAbs(jh, ctx)) : [];
  if (parsed) notes.push(...keysNotes(jh));
  const rb = rulesEff(rh, ctx);
  const rulesHeadFind = rulesAbs(rb);
  if (!base) {
    for (const f of headFind) never(f.msg);
    errors.push(...rulesHeadFind);
    notes.push(opts.selfOnly ? 'self-check only (no base)' : 'no base (a new branch): the self-check only, nothing compared');
    res.tier = errors.length ? 'never' : 'routine';
    return res;
  }
  const mem = memory(root, base, ctx, B);
  // ---- the base ----
  const kbText = B.read(KEYS_FILE), rbText = B.read(RULES_FILE);
  const repairs = [];
  let ja = null;
  if (kbText == null) { ja = { v: 1, keys: {} }; notes.push('attest-keys.json: not in the base -- every row is new'); }
  else {
    let j = null, why = null;
    try { j = JSON.parse(kbText); } catch (e) { why = 'not JSON'; }
    if (!why && !(isObj(j) && isObj(j.keys))) why = 'no keys object';
    if (why) {
      const g = mem.lastGood[KEYS_FILE];
      ja = g ? JSON.parse(g.text) : { v: 1, keys: {} };
      repairs.push('repair: base attest-keys.json unreadable (' + why + '), compared with ' + (g ? g.blob : 'an empty table (no readable version in history)'));
    } else ja = j;
  }
  const baseFind = kbText != null && !repairs.length ? dupFindings(kbText).concat(keysAbs(ja, ctx.base || ctx)) : [];   // (the base's readers)
  const ra0 = rulesEff(rbText, ctx);
  let ra = ra0, rulesRepair = null;
  if (rbText != null && rbText !== rh && rulesAbs(ra0).length) {
    rulesRepair = rulesAbs(ra0)[0];
    if (ra0.bad) { const g = mem.lastGood[RULES_FILE]; ra = g ? rulesEff(g.text, ctx) : rulesEff(null, ctx); }
    repairs.push('repair: base rules-cfg.json fails the self-check (' + rulesRepair.replace(/^rules-cfg\.json: /, '') + ')' + (ra0.bad ? ', compared with ' + (mem.lastGood[RULES_FILE] ? mem.lastGood[RULES_FILE].blob : 'the defaults') : ''));
  }
  // ---- what changed ----
  const KA = isObj(ja) && isObj(ja.keys) ? ja.keys : {}, KB = isObj(jh) && isObj(jh.keys) ? jh.keys : {};
  const rows = [...new Set(Object.keys(KA).concat(Object.keys(KB)))].sort();
  const changed = parsed ? rows.filter((R) => canon(KA[R]) !== canon(KB[R])) : [];
  const unitSame = (u) => (u === 'top' ? (isObj(ja) && isObj(jh) && canon(Object.assign({}, ja, { keys: null })) === canon(Object.assign({}, jh, { keys: null })) && repairs.every((x) => !/attest-keys/.test(x)))
    : changed.indexOf(u.slice(4)) < 0 && repairs.every((x) => !/attest-keys/.test(x)));
  const baseMsgs = new Set(baseFind.map((f) => f.msg));
  // the self-check: a finding of a unit this push leaves as it was (and that the base has too) is preexisting
  for (const f of headFind) { if (f.units.every(unitSame) && baseMsgs.has(f.msg)) pre.push('preexisting: ' + f.msg); else never(f.msg); }
  const rulesBaseFind = rulesAbs(rulesEff(rbText, ctx.base || ctx));   // (the base's readers)
  for (const m of rulesHeadFind) { if (rh === rbText && rulesBaseFind.indexOf(m) >= 0) pre.push('preexisting: ' + m); else never(m); }
  // a key that went live is not in its row in the base (it came in past the check)
  for (const [id, rs] of mem.stamped) for (const R of rs) if (identsOf(KA[R]).indexOf(id) < 0) pre.push('preexisting: key ' + short(id) + ' went live in row ' + R + ' and is not in that row in the base');
  // base rows that fail the self-check and that this push changes: repaired (no sealed rule, never routine)
  const baseRowBad = new Map();
  for (const f of baseFind) for (const u of f.units) if (u.startsWith('row:') && !baseRowBad.has(u.slice(4))) baseRowBad.set(u.slice(4), f.msg);
  for (const R of changed) if (baseRowBad.has(R) && R in KA) repairs.push('repair: base row ' + R + ' fails the self-check (' + baseRowBad.get(R).replace(/^attest-keys\.json \S+: /, '') + ')');
  // ---- outcomes of the changed rows ----
  const cells = [];
  for (const R of changed) if (claimable(R)) cells.push(...rowCells(A, R, KA[R], KB[R]));
  const kLines = keyLines(cells);
  // ---- never: keys ----
  for (const R of Object.keys(KA)) {
    const ea = KA[R];
    if (!isObj(ea) || !Array.isArray(ea.pubs)) continue;
    const inHead = identsOf(KB[R]);
    for (const p of ea.pubs) {
      const id = identOf(p);
      if (!id) continue;
      const revoked = A.keyHoldReason(R, ea, p, { channel: null, nowMs: now }) === 'revoked';
      if ((mem.stamped.has(id) || revoked) && inHead.indexOf(id) < 0) never('attest-keys.json ' + R + ' key ' + short(id) + ': ' + (mem.stamped.has(id) ? 'went live (a retire stamp in history)' : 'is revoked') + ' and leaves its row -- a key that went live never goes; to stop taking it, revoke it (revokedAt)');
      if (revoked && inHead.indexOf(id) >= 0) {
        const rv = readerMs(((ea.pubInfo || {})[p] || {}).revokedAt);
        const eb = KB[R], ok = eb.pubs.filter((q) => identOf(q) === id).every((q) => { const v = readerMs(((isObj(eb.pubInfo) && isObj(eb.pubInfo[q])) ? eb.pubInfo[q] : {}).revokedAt); return v !== null && v <= rv; });
        if (!ok) never('attest-keys.json ' + R + ' key ' + short(id) + ': its revoke in force (' + ea.pubInfo[p].revokedAt + ') is moved later or taken off -- a revoke in force only ever moves earlier');
      }
    }
  }
  // (a record signed by the dev key is never a player's: on the production board it is rejected by design, dev-key-on-prod)
  const devIds = new Set(identsOf(KA.dev).concat(identsOf(KB.dev)));
  for (const c of cells) {
    const at = [...new Set(c.before.map((x) => x[0]).concat(c.after.map((x) => x[0])))];
    const boards = devIds.has(c.id) ? [['test', testOf]] : [['production', prodOf], ['test', testOf]];
    let named = false;
    if (c.id !== OTHER) for (const t of at) {
      const o1 = lookup(c.before, t), o2 = lookup(c.after, t);
      for (const [board, f] of boards) {
        if (f(o2) === 'reject' && f(o1) !== 'reject') { never('attest-keys.json ' + c.R + ' key ' + short(c.id) + ' ' + c.lane + ': ' + o1 + ' -> ' + o2 + ' on the ' + board + ' board -- a record that waited or settled would be rejected' + (/bad-sig/.test(o2) ? ' and flagged' : '') + '; a key registered by mistake is revoked (and the right one added) in the same push'); named = true; break; }
      }
      if (named) break;
    }
    if (devIds.has(c.id) && c.after.some(([, o]) => prodOf(o) === 'settle') && !c.before.some(([, o]) => prodOf(o) === 'settle')) never('attest-keys.json ' + c.R + ': the dev key (its private half is public) would settle on the production board');
  }
  for (const R of changed) {
    const ea = KA[R], eb = KB[R];
    if (isObj(ea) && isObj(eb) && typeof ea.sealed === 'boolean' && !baseRowBad.has(R) && eb.sealed !== ea.sealed) never('attest-keys.json ' + R + ': sealed ' + ea.sealed + ' -> ' + J(eb.sealed));
  }
  // ---- never: the remote numbers ----
  const rLines = rulesLines(ra0.bad ? ra : ra0, rb);
  if (rh !== rbText && !rb.bad) {
    const red = (m) => never('rules-cfg.json: ' + m);
    if (!ra.bad) {
      if (rb.rev < ra.rev) red('revision went down ' + ra.rev + ' -> ' + rb.rev + (rh == null ? ' (the file is gone)' : ''));
      else if (rb.rev > ra.rev + 1) red('revision ' + ra.rev + ' -> ' + rb.rev + ': only the next revision (' + (ra.rev + 1) + ') may follow (tools/rules-cfg.js set)');
      else if (rb.rev === ra.rev && J(rb.vals) !== J(ra.vals)) red('revision ' + ra.rev + ' kept with other numbers (tools/rules-cfg.js set raises the revision)');
      else if (rb.rev === ra.rev + 1 && mem.revLast.has(rb.rev) && mem.revLast.get(rb.rev) !== J(rb.vals)) red('revision ' + rb.rev + ' was in force with other numbers (' + mem.revLast.get(rb.rev) + '); write it back with those numbers first');
      if (!rulesRepair) {
        const same = (x, y) => J(x) === J(y);
        if (rb.rev === ra.rev && !same(rb.log, ra.log)) red('the log changed at revision ' + ra.rev + ' -- the log is the base\'s, entry for entry');
        if (rb.rev === ra.rev + 1) {
          const first = rb.log[0], want = ra.log.slice(0, ctx.RC.LOG_CAP - 1);
          const u = first && first.until !== undefined ? isoMs(first.until) : null;
          if (!first || first.rev !== ra.rev || J(first.vals) !== J(ra.vals) || u === null || u > now + HOUR || !same(rb.log.slice(1), want)) red('the log of revision ' + rb.rev + ' is not the base\'s current numbers (until an ISO time, not after the push + 1 h) in front of the base\'s log');
        }
      }
    }
    const newNames = [...unknownNames(rb.raw, ctx.PP.CFG_KEYS)].filter((x) => !unknownNames(ra0.raw, ctx.PP.CFG_KEYS).has(x));
    if (newNames.length) red('names this tree\'s reader does not know: ' + newNames.join(', ') + ' (an old tool\'s set would drop them)');
  }
  // ---- the tier ----
  effects.push(...repairs, ...kLines.concat(rLines).sort());
  // raw changes with no effect line (a field the reader does not read, a name it does not know)
  for (const R of changed) {
    const a = KA[R], b = KB[R];
    if (!isObj(a) || !isObj(b)) { rawPaths.push('attest-keys.json keys.' + R + (isObj(a) ? ' removed' : ' added')); continue; }
    for (const f of new Set(Object.keys(a).concat(Object.keys(b)))) {
      if (f === 'pubInfo' && isObj(a.pubInfo) && isObj(b.pubInfo)) {
        for (const p of new Set(Object.keys(a.pubInfo).concat(Object.keys(b.pubInfo)))) if (canon(a.pubInfo[p]) !== canon(b.pubInfo[p])) rawPaths.push('attest-keys.json keys.' + R + '.pubInfo.' + short(p));
      } else if (canon(a[f]) !== canon(b[f])) rawPaths.push('attest-keys.json keys.' + R + '.' + f);
    }
  }
  if (parsed && isObj(ja) && canon(Object.assign({}, ja, { keys: null })) !== canon(Object.assign({}, jh, { keys: null }))) rawPaths.push('attest-keys.json (top level)');
  if (rh !== rbText) rawPaths.push('rules-cfg.json' + (rh == null ? ' removed' : rbText == null ? ' added' : ''));
  // relative to now (not in the digest)
  for (const c of cells) {
    if (segStr(c.before) === segStr(c.after)) continue;
    for (const [s, o] of c.after.slice(1)) {
      if (c.before.some(([s2, o2]) => s2 === s && o2 === o)) continue;
      const d = s - now, fresh = /^pending/.test(o) && /^accept/.test(lookup(c.after, s - 1)) && d < 6 * DAY;
      relative.push((fresh ? '!! ' : '   ') + 'key ' + c.R + ' ' + short(c.id) + ' ' + c.lane + ': ' + o + (d <= 0 ? ' already since ' + new Date(s).toISOString() : ' starts in ' + (d < HOUR ? Math.ceil(d / 60000) + ' min' : d < 2 * DAY ? (d / HOUR).toFixed(1) + ' h' : (d / DAY).toFixed(1) + ' days')));
    }
  }
  for (const R of changed) if (isObj(KA[R]) && !(R in KB) && KA[R].pubs.every((p) => !isObj((KA[R].pubInfo || {})[p]) || KA[R].pubInfo[p].retiredAt === undefined)) relative.push('!! row ' + R + ' removed and none of its keys carries a retire stamp: this may be a package that is live');
  const dedupe = (xs) => [...new Set(xs)];
  res.relative = dedupe(relative);
  if (errors.length) { res.tier = 'never'; errors.push(NEVER_NOTE); return finishTrailers(res, root, base, opts, null); }
  // routine: one shape per changed row, the remote numbers untouched, nothing else changed, and the outcomes as the shape says
  const shapes = routineShapes(ctx, KA, KB, changed, mem, now, rh === rbText && !repairs.length && (!parsed || canon(Object.assign({}, ja, { keys: null })) === canon(Object.assign({}, jh, { keys: null }))));
  if (shapes.ok) {
    const lock = effectLock(cells, shapes.of, KA, now);
    if (lock.length) notes.push('the routine shape' + (shapes.list.length > 1 ? 's' : '') + ' (' + shapes.list.join(', ') + ') but not the routine outcome: ' + lock.slice(0, 3).join(' | '));
    else { res.tier = 'routine'; notes.push('routine: ' + (shapes.list.join(', ') || 'no change')); return finishTrailers(res, root, base, opts, null); }
  } else if (shapes.why) notes.push('not routine: ' + shapes.why);
  // digest
  const blobs = [B.blob(KEYS_FILE, kbText), B.blob(RULES_FILE, rbText), H.blob(KEYS_FILE, kh), H.blob(RULES_FILE, rh)];
  res.digest = 'dc5-' + crypto.createHash('sha256').update(TAG + '\n' + blobs.join(' ') + '\n' + effects.join('\n')).digest('hex').slice(0, 16);
  res.tier = 'digest';
  return finishTrailers(res, root, base, opts, res.digest);
}
function finishTrailers(res, root, base, opts, digest) {
  const trailers = base && opts.head ? trailersOf(root, base, opts.head) : [];
  res.trailers = trailers.map((t) => t.value);
  let found = false;
  for (const t of trailers) {
    if (!DIGEST_FORM.test(t.value)) { res.errors.push('Data-check-allow: ' + t.value + ' (commit ' + t.commit.slice(0, 9) + '): not dc5-<16 hex>'); continue; }
    if (digest && t.value === digest) { found = true; continue; }
    res.errors.push('Data-check-allow: ' + t.value + ' (commit ' + t.commit.slice(0, 9) + ') approves no change of this push' + (digest ? ' (this push needs ' + digest + ': the data or the base changed since it was approved)' : ' (this push needs none)'));
  }
  if (digest && !found) { res.needs = [digest]; res.errors.push('the effects above need the approval of the person who pushes: Data-check-allow: ' + digest); }
  return res;
}
// -> { ok, of: Map row -> { shape, keys }, list, why }
function routineShapes(ctx, KA, KB, changed, mem, now, restSame) {
  const of = new Map(), list = [];
  if (!restSame) return { ok: false, why: 'the remote numbers, the top of the table or a repaired base changed' };
  const noStamp = (i) => !isObj(i) || STAMPS.every((f) => i[f] === undefined);
  const inf = (e, p) => (isObj(e) && isObj(e.pubInfo) && isObj(e.pubInfo[p]) ? e.pubInfo[p] : {});
  for (const R of changed) {
    const a = KA[R], b = KB[R];
    const fail = (why) => ({ ok: false, why: R + ': ' + why });
    if (R === 'dev') return fail('the dev row');
    if (!isObj(b) || !Array.isArray(b.pubs)) return fail('a row removed');
    if (!isObj(a)) {   // S1 new row
      if (mem.rows.has(R)) return fail('a row name seen before');
      if (b.sealed !== true) return fail('a new row not sealed');
      for (const p of b.pubs) {
        const id = identOf(p), i = inf(b, p);
        if (!id || mem.ids.has(id)) return fail('key ' + short(p) + ' seen before');
        if (!noStamp(i)) return fail('key ' + short(p) + ' carries a stamp');
        if (i.ch === 'ea' && i.elp === undefined) return fail('ea key ' + short(p) + ' without elp');
      }
      of.set(R, { shape: 'new row', keys: b.pubs.map(identOf) }); list.push('new row ' + R);
      continue;
    }
    const diff = new Set(Object.keys(a).concat(Object.keys(b)).filter((f) => canon(a[f]) !== canon(b[f])));
    if (diff.size === 1 && diff.has('at')) { of.set(R, { shape: 'at', keys: [] }); list.push('at ' + R); continue; }
    if (!Array.isArray(a.pubs)) return fail('a base row without pubs');
    // the keys added may stand anywhere in the list (the release tool puts the new one first; the reader tries the keys of a
    //   row in turn and the keys differ, so their order changes no outcome), the row's own keys keep their order
    const added = b.pubs.filter((p) => a.pubs.indexOf(p) < 0);
    // (a key added may carry the row's at in the same push: the release tool writes both when the second package's key of a
    //   build comes in -- 6 of the 7 key-added pushes on main; nothing reads a row's at, test/data-check.js [9] and the
    //   verifier matrix keep that true. Only this shape: a retire stamp with an at is still not routine.)
    if (b.pubs.length > a.pubs.length && canon(b.pubs.filter((p) => a.pubs.indexOf(p) >= 0)) === canon(a.pubs) && new Set(b.pubs).size === b.pubs.length && [...diff].every((f) => f === 'pubs' || f === 'pubInfo' || f === 'at')
      && a.pubs.every((p) => canon(inf(a, p)) === canon(inf(b, p))) && Object.keys(isObj(b.pubInfo) ? b.pubInfo : {}).every((p) => a.pubs.indexOf(p) >= 0 || added.indexOf(p) >= 0)) {   // S2 key added
      const ch0 = inf(a, a.pubs[0]).ch, elp0 = inf(a, a.pubs[0]).elp;
      if (!a.pubs.every((p) => noStamp(inf(a, p)))) return fail('a key added to a row with a stamp');
      if (!a.pubs.every((p) => inf(a, p).ch === ch0 && inf(a, p).elp === elp0)) return fail('a key added to a row whose keys differ in ch / elp');
      for (const p of added) {
        const id = identOf(p), i = inf(b, p);
        if (!id || mem.ids.has(id) || identsOf(a).indexOf(id) >= 0) return fail('key ' + short(p) + ' seen before');
        if (!noStamp(i)) return fail('key ' + short(p) + ' carries a stamp');
        if (i.ch !== ch0 || i.elp !== elp0) return fail('key ' + short(p) + ': another ch / elp than its row');
      }
      of.set(R, { shape: 'key added', keys: added.map(identOf) }); list.push('key added ' + R);
      continue;
    }
    if (diff.size === 1 && diff.has('pubInfo') && isObj(a.pubInfo) && isObj(b.pubInfo) && canon(Object.keys(a.pubInfo).sort()) === canon(Object.keys(b.pubInfo).sort())) {   // S3 retire stamp
      const stamped = [];
      for (const p of Object.keys(b.pubInfo)) {
        const x = inf(a, p), y = inf(b, p);
        if (canon(x) === canon(y)) continue;
        const y2 = Object.assign({}, y); delete y2.retiredAt;
        if (x.retiredAt !== undefined || y.retiredAt === undefined || canon(x) !== canon(y2)) return fail('key ' + short(p) + ': not only a retire stamp put on');
        const id = identOf(p);
        if (!id || mem.stamped.has(id)) return fail('key ' + short(p) + ' was stamped before');
        const rt = isoMs(y.retiredAt);
        if (rt === null || rt < now - DAY || rt > now + HOUR) return fail('key ' + short(p) + ': the stamp is not within push - 24 h .. push + 1 h');
        const succ = Object.keys(KB).some((S) => S !== R && /^[0-9]{10}$/.test(S) && Number(S) > Number(R) && isObj(KB[S]) && KB[S].sealed === true && Array.isArray(KB[S].pubs)
          && KB[S].pubs.some((q) => inf(KB[S], q).ch === y.ch) && KB[S].pubs.every((q) => inf(KB[S], q).retiredAt === undefined && inf(KB[S], q).revokedAt === undefined));
        if (!succ) return fail('key ' + short(p) + ': no successor of channel ' + y.ch + ' in the head (a larger build, sealed, no key stamped or revoked)');
        stamped.push(id);
      }
      of.set(R, { shape: 'retire stamp', keys: stamped, ch: stamped.map((id) => inf(b, b.pubs.find((q) => identOf(q) === id)).ch) }); list.push('retire stamp ' + R);
      continue;
    }
    return fail('not one of the routine shapes (' + [...diff].join(', ') + ' changed)');
  }
  return { ok: true, of, list };
}
// the second lock: -> [why] (empty = every changed outcome is a transition of its row's shape)
function effectLock(cells, of, KA, now) {
  const out = [];
  const one = (segs) => (segs.length === 1 ? segs[0][1] : null);
  const own = new Set();
  for (const c of cells) {
    const x = segStr(c.before), y = segStr(c.after);
    const s = of.get(c.R);
    if (x === y) continue;
    let fine = false;
    if (!s) fine = false;
    else if (s.shape === 'new row' || s.shape === 'key added') {
      if (c.id === OTHER) fine = s.shape === 'new row' && x === 'pending(unknown-key)' && y === 'reject(bad-sig)';
      else fine = s.keys.indexOf(c.id) >= 0 && one(c.before) !== null && !/^accept/.test(one(c.before)) && one(c.after) !== null && /^accept\(sealed|^pending/.test(one(c.after));
    } else if (s.shape === 'retire stamp') {
      const b0 = one(c.before);
      fine = c.id !== OTHER && s.keys.indexOf(c.id) >= 0 && b0 !== null && /^accept/.test(b0) && c.after.length === 2 && c.after[0][1] === b0 && c.after[1][1] === 'pending(key-retired)' && c.after[1][0] >= now + 6 * DAY;
      if (fine) own.add(c.R + '\u0000' + c.id + '\u0000' + c.lane);
    }
    if (!fine) out.push(c.R + ' ' + (c.id === OTHER ? OTHER : short(c.id)) + ' ' + c.lane + ': ' + x + ' => ' + y);
  }
  // a retire stamp must take effect on its key's own channel
  for (const [R, s] of of) if (s.shape === 'retire stamp') s.keys.forEach((id, i) => { if (!own.has(R + '\u0000' + id + '\u0000' + s.ch[i])) out.push(R + ' ' + short(id) + ': the stamp does not retire it on its channel ' + s.ch[i]); });
  return out;
}

function cli(argv, io) {
  const out = io || { log: (s) => console.log(s), err: (s) => console.error(s) };
  const val = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
  for (let i = 0; i < argv.length; i++) {
    if (['--base', '--head', '--root'].indexOf(argv[i]) >= 0) { if (argv[i + 1] === undefined || /^--/.test(argv[i + 1])) { out.err('data-check: ' + argv[i] + ' needs a value'); return 2; } i++; continue; }
    if (argv[i] === '--json' || argv[i] === '--self-only') continue;
    out.err('usage: node tools/data-check.js --base <rev|000...0> [--head <rev>] [--json] [--root <dir>]  |  --self-only [--head <rev>] [--json] [--root <dir>]  (unknown: ' + argv[i] + ')');
    return 2;
  }
  const selfOnly = argv.indexOf('--self-only') >= 0;
  if (!selfOnly && val('--base') === undefined) { out.err('data-check: --base is required (a commit, or all zeros for a new branch); --self-only for the self-check alone'); return 2; }
  if (selfOnly && val('--base') !== undefined) { out.err('data-check: --self-only takes no --base'); return 2; }
  let r;
  try { r = check({ root: val('--root') || ROOT, base: val('--base'), head: val('--head'), selfOnly }); } catch (e) { out.err('data-check: could not check -- ' + (e && e.message ? e.message.split('\n')[0] : e)); return 2; }
  if (argv.indexOf('--json') >= 0) { out.log(J(r)); return r.errors.length ? 1 : 0; }
  out.log('data-check: readers from ' + r.code);
  for (const n of r.notes) out.log('note: ' + n);
  for (const n of r.preexisting) out.log(n);
  if (r.effects.length && r.tier !== 'routine') { out.log('effects (these lines are what a digest approves):'); for (const l of r.effects) out.log('  ' + l); }
  if (r.relative.length) { out.log('relative to now (not in the digest):'); for (const l of r.relative) out.log('  ' + l); }
  if (r.rawPaths.length && r.tier !== 'routine') out.log('raw changes: ' + r.rawPaths.join(' · '));
  for (const e of r.errors) out.log('BAD  ' + e);
  if (r.needs.length) out.log('Data-check-allow: ' + r.needs[0] + '\n  (to approve: put that line in the trailer block -- the last paragraph -- of a commit of this push)');
  out.log(r.errors.length ? 'data-check: ' + r.errors.length + ' finding(s) -- the data is not pushed / not kept as is' : 'data-check: ok (' + r.tier + ')');
  return r.errors.length ? 1 : 0;
}

module.exports = { dupKeys, keysAbs, keysNotes, identOf, outcomeAt, rowCells, keyLines, rulesEff, rulesLines, rulesAbs, unknownNames, memory, side, codeOfCommit,
  trailersOf, check, cli, routineShapes, effectLock, ELP_FROM, ISO, FAR, TAG, OTHER, NEVER_NOTE };

if (require.main === module) process.exit(cli(process.argv.slice(2)));
