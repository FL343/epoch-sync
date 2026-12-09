#!/usr/bin/env node
'use strict';
// ============================================================
// tools/data-check.js -- the check of the data files that are out of the code fingerprint (O1247, 2026-12-08, v5; v7 12-09)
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
//   of the commit, and its .github/workflows/validate.yml for the job's ELP_DEV_VER (the dev key's endless rules version
//   is the job's environment, never the shell running this tool). Whether a self-check finding was there before is asked
//   of the base's own readers (a push that changes only the readers and so turns the live data bad is this push's). The
//   facts of the past (a key that ever carried a retire stamp, a row name or a key ever seen, a key's home rows -- the rows
//   it is in when it first appears --, the numbers a revision last had in force) come from the git history of the two files
//   up to the base (--full-history) -- they must be kept in a file before that history is ever squashed.
//   The cells of a changed row: every key of either side, every key whose home is that row (in neither side as it may be:
//   effect lines mark it "(was in this row)"), and the row's other keys (a key never seen).
// Three tiers for a push (--base -> --head):
//   never (no trailer lets it through) -- judged base -> head, the facts from history:
//     rows and keys only come in: a row of the base is removed · a key of a base row leaves it (a key that went live says
//     so) -- except the repairs below · a revoke in force is moved later or taken off · a cell becomes rejected where it
//     was accepted or pending (on either board; the dev keys -- by home -- on the test board) · the dev key becomes accepted
//     on the production board · sealed (a boolean in a base row that passes the self-check) changes · the revision goes
//     down or skips, keeps its number with other numbers, or takes a number it last had in force with other numbers · the
//     log, as written, is not the base's (same revision: entry for entry; the next revision: the base's current numbers in
//     front, until an ISO time not after the push + 1 h, then the base's log, 126 entries at most) · a name the head's
//     reader does not know and the base does not have · a commit of the push carries a version of a data file that is
//     neither the base's nor the pushed one (the history would remember a version no one checked: push one by one, or
//     squash; a push with a merge: squash, or rebase -- the message gives the way, not the gate's override) · the
//     self-check (the format -- keepUntil only beside retiredAt; no ch / elp / stamp on a row that is not sealed, where the
//     reader takes none of them; a row name a record can carry: 10 digits, no leading 0, at most 4294967295; nothing nested
//     deeper than 200, which the scan for keys written twice steps over --; the numbers usable; no logged revision at or
//     above the current one, none twice, none the reader drops, every entry as tools/rules-cfg.js writes it back -- its
//     read() then render()). A row or a key never leaves: the way to stop taking a key is to revoke it; the one
//     case for taking something out (a thing that must never be public written into the table) is the gate's override.
//     preexisting: a self-check finding of a row (or the top of the table, or the remote numbers file) this push leaves
//     as it was is a note, not a finding -- something that came in past the check must not block every later push. If one
//     must land, only the push gate's override with the user's yes (this check, run on main, then alerts once).
//     The repairs (never routine; their cells are not "a new rejection"): a row the base's reader cannot use as a row (not
//     an object, no list of keys, no key it can read) or whose name no edit can fix goes; a key leaves a row that is not its
//     home (a copy, or a row it was moved to past the check) while the head has it in a home -- a row of such copies goes;
//     the dev key or an all-0 / all-f key leaves a build row; a base the job cannot use (not JSON, no keys object, or
//     attest.loadPubTable -- the job's own path -- giving nothing on one of the four readings at one of the table's
//     instants, or keyElpVer throwing on a key it can use there: a stamp, a key or an elp nested some thousands deep) is
//     compared with the last version in history the job can use -- and when the job took it at some point, its rows,
//     keys, revokes and sealed are held as written too (a base read in part: only its cells go to the other version; when
//     its change past the check took a key out of its row or moved it, the refusal names the way: add it back with a
//     revoke stamp, or move it back, with the repair); a head the job cannot use is refused; a remote numbers file whose
//     only findings are log entries the tool writes back otherwise: those entries may change, to what it writes back or
//     to what the last good version had, and nothing else (the tool's next set lands); a push of readers alone (the file
//     untouched) whose only new finding is such entries -- a remote number added or taken out -- is not refused: a "!!"
//     reminder that the next set rewrites them, the tier by the rest. Memory leaves out a version the
//     job took at no point, but keeps apart what it has nowhere else (a row name, a key, a key in another row): a push
//     touching that is no routine, its screen names it (a stricter reader can leave out a version the job once took).
//     A base the job reads, however deep it is nested, is compared as it is (the job settles by it): a top that fails the
//     self-check and changes gets its repair line, as a row does.
//   routine (no trailer) -- every changed row has exactly ONE of these shapes (the same shape on several of its keys is
//     fine), the remote numbers file is the base's byte for byte, nothing outside the rows changed, AND the outcomes of each
//     changed row are EXACTLY those of the base with only that change (the second lock: the reference built from the
//     shape's own parameters, every cell, every threshold; a shape is not trusted on its own). A passive key -- one the
//     shape does not add or stamp -- carries ch / elp only:
//     new row (name and keys never seen, no stamp, sealed, ea keys with elp, none below the highest elp registered -- a
//       hotfix of an older release line is a digest, its screen says under which rules its endless runs settle; one key:
//       a note, the build's records signed by any other key are rejected until that key comes): its keys pending /
//       rejected -> accepted or
//       pending; its other keys pending -> rejected · key added (not the dev row; no key of the base row carries a stamp; the
//       key never seen, no stamp, the row's ch and elp; the row's at may change with it -- the only shape that may take
//       the at along): rejected -> accepted or pending · retire stamp (only retiredAt
//       added; the key never stamped in this row before; push - 24 h <= stamp <= push + 1 h; the head has a successor of
//       the key's channel: a sealed row with a larger build number -- a row name a record can carry --, a key of that
//       channel, no key stamped or revoked):
//       accepted exactly until stamp + grace, then pending(key-retired), on its own channel, from push + 6 days at the
//       earliest · at changed: no outcome changes. (A stamp put on with its keepUntil in one push is no routine stamp: a
//       digest, its lines say until when the key is taken -- a rollback or a second branch, someone looks.)
//   digest (the person approves the effect lines; a commit of the push carries Data-check-allow: dc5-<16 hex> in its
//     trailer block, as git parses it) -- the rest. The digest is sha256 over the blob ids of both files on both sides and
//     the sorted effect lines; a digest no change uses, or a trailer not in that form, is red. The screen also shows (not in
//     the digest): "!! ... right now" for a cell accepted before and not now (or under another elp, or unsealed); "!! ...
//     taken longer" for a cell accepted until later than before (a stamp taken off or moved later, a revoke not in force
//     moved later, a keepUntil) and "... past its retire stamp and grace" for one accepted more than 30 days past them --
//     each says until when; a stamp that makes a keepUntil of a base row take effect; a new row below the highest elp;
//     what starts later, and the raw changes of both files with their values (rawLines; a value past 2000 characters cut).
// Usage: node tools/data-check.js --base <rev|0{40}> [--head <rev>] [--json] [--root <dir>]
//        node tools/data-check.js --self-only [--head <rev>] [--json] [--root <dir>]
//   --head absent = the files on disk, read with the code on disk; --base 40 (or 64) zeros = a new branch: the self-check
//   only (the last line says "self-check only, nothing compared"); --root absent = the checkout this file is in (not the
//   current directory). No --now: the push instant is the clock (the module's check({ now }) is for tests).
// Exit: 0 good · 1 the data is not pushed / not kept as is · 2 could not check (usage, an unknown rev, a shallow clone, a
//   blob of the history that cannot be read, a reader that crashed). Never 0 for "could not check". A file that parses,
//   however deep it is nested, is checked (no recursion past a depth: the scan steps over, JSON text falls back to a
//   stack of its own, rawLines stops at 64; one the job's reader throws on is read as no table) -- test/data-check-deep.js
//   holds it at 250 and 100000 levels.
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
// a row name for a build: 10 digits a record can carry -- it holds its build number as 32 bits (verifySoloRecord: String(keyId
//   >>> 0)), so no leading 0 and at most 4294967295; a row of another name is never claimed, never a successor, and may go
const buildName = (R) => /^[1-9][0-9]{9}$/.test(R) && Number(R) <= 4294967295;
const isoMs = (v) => { if (typeof v !== 'string' || !ISO.test(v)) return null; const t = Date.parse(v); return Number.isFinite(t) ? t : null; };
// attest.js isoMs; a value nested some thousands deep makes its String() throw: attest.js then throws too (loadPubTable reads
//   no table at all, see run()), here it is no time (a threshold less: the reader that does not throw never reads it)
const readerMs = (v) => { let t; try { t = Date.parse(String(v || '')); } catch (e) { return null; } return Number.isFinite(t) ? t : null; };
const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const ZERO = /^(0{40}|0{64})$/;   // (git's "no commit": 40 zeros, or 64 in a sha256 repository; "0" is no commit name)
// JSON text with no recursion limit. The job reads its files with JSON.parse, which takes any depth; JSON.stringify recurses
//   and throws (RangeError) on a value nested some thousands deep. J and canon use JSON.stringify and, only where it throws,
//   jtext: the same text, made with a stack of its own (test/data-check-deep.js [2] holds the two equal). sorted = canon's
//   order: an object rebuilt with its keys sorted, then read in the engine's key order (index-like names first), as the
//   replacer below does.
const J0 = JSON.stringify;
function jtext(v, sorted) {
  if (v === null || typeof v !== 'object') return J0(v);
  let s = '';
  const st = [];
  const open = (x) => {
    if (Array.isArray(x)) { s += '['; st.push({ x, keys: null, i: 0 }); return; }
    const o = sorted ? Object.keys(x).sort().reduce((m, y) => (m[y] = x[y], m), {}) : x;
    s += '{'; st.push({ x: o, keys: Object.keys(o), i: 0, any: false });
  };
  open(v);
  while (st.length) {
    const f = st[st.length - 1];
    const n = f.keys ? f.keys.length : f.x.length;
    if (f.i >= n) { s += f.keys ? '}' : ']'; st.pop(); continue; }
    const i = f.i++;
    const y = f.keys ? f.x[f.keys[i]] : f.x[i];
    if (f.keys) {
      if (y === undefined || typeof y === 'function' || typeof y === 'symbol') continue;
      s += (f.any ? ',' : '') + J0(f.keys[i]) + ':';
      f.any = true;
    } else if (i) s += ',';
    if (y !== null && typeof y === 'object') open(y);
    else { const t = J0(y); s += t === undefined ? 'null' : t; }
  }
  return s;
}
const J = (v) => { try { return J0(v); } catch (e) { if (e instanceof RangeError) return jtext(v, false); throw e; } };
// a value in a message: long ones cut (a value nested deep is its own kilobytes of brackets)
const jshow = (v) => { const t = J(v); return t !== undefined && t.length > 120 ? t.slice(0, 80) + '... (' + t.length + ' characters)' : t; };
const FAR = 8.64e15;
const DAY = 86400000, HOUR = 3600000;
const short = (p) => String(p).slice(0, 8);
const TAG = 'data-check v5';
const LANES = ['ea', 'playtest', 'demo', null];
const laneName = (l) => (l === null ? 'unbound' : l);
const OTHER = '(other keys)';
// (a row or a key that leaves: the way it is done instead, and the one case that is no data change at all)
const OUT_NOTE = 'to stop taking a key, revoke it (revokedAt: from the run that reads it on, every record that key signed waits, the earlier ones too). The one case for taking something out is a thing that must never be public written into this public table (a private key): then only the push gate\'s override with the user\'s yes, and a new key -- the git history still has it, and erasing that is another matter';
const NEVER_NOTE ='No trailer lets this through. If it must land, only the push gate\'s override with the user\'s yes; this check on main then alerts once and treats it as preexisting from then on.';

// canonical JSON (keys sorted), for "did this part change"
const SORTED = (k, x) => (isObj(x) ? Object.keys(x).sort().reduce((m, y) => (m[y] = x[y], m), {}) : x);
const canon = (v) => { try { return J0(v, SORTED); } catch (e) { if (e instanceof RangeError) return jtext(v, true); throw e; } };

// ---------- the raw text: keys written twice ----------
// JSON.parse keeps the last of two equal keys without a word: text that already parsed -> ['<path>/<key>', ...], and .deep:
//   [{ path, unit }] the places a list or an object sits deeper than DEEP -- the scan steps over such a value without
//   reading it (no recursion past DEEP) and goes on after it; the job reads it (JSON.parse takes any depth), so it is a
//   finding of the place it is in (unit: 'row:<R>', or 'top'), never "could not check"
const DEEP = 200;
function dupKeys(text) {
  const s = String(text), out = [], deep = [];
  let i = 0;
  const ws = () => { while (i < s.length && (s[i] === ' ' || s[i] === '\n' || s[i] === '\r' || s[i] === '\t')) i++; };
  const str = () => {
    let j = i + 1;
    while (j < s.length && s[j] !== '"') j += s[j] === '\\' ? 2 : 1;
    const raw = s.slice(i, j + 1);
    i = j + 1;
    try { return JSON.parse(raw); } catch (e) { return raw; }
  };
  // the list or object at i, to its end, without recursion (the text parsed: brackets pair up outside strings)
  const skip = () => {
    let d = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === '"') { let j = i + 1; while (j < s.length && s[j] !== '"') j += s[j] === '\\' ? 2 : 1; i = j + 1; continue; }
      i++;
      if (c === '{' || c === '[') d++;
      else if ((c === '}' || c === ']') && --d === 0) return;
    }
  };
  const val = (p, depth, u) => {
    ws();
    if (depth > DEEP && (s[i] === '{' || s[i] === '[')) { deep.push({ path: p, unit: u }); skip(); return; }
    if (s[i] === '{') {
      i++; ws();
      if (s[i] === '}') { i++; return; }
      const seen = new Set();
      for (;;) {
        ws();
        const k = str();
        if (seen.has(k)) out.push(p + '/' + k); else seen.add(k);
        ws(); i++;   // ':'
        val(p + '/' + k, depth + 1, depth === 1 && p === '/keys' ? 'row:' + k : u);
        ws();
        if (s[i] === ',') { i++; continue; }
        i++; return;   // '}'
      }
    }
    if (s[i] === '[') {
      i++; ws();
      if (s[i] === ']') { i++; return; }
      for (let n = 0; ; n++) {
        val(p + '[' + n + ']', depth + 1, u);
        ws();
        if (s[i] === ',') { i++; continue; }
        i++; return;   // ']'
      }
    }
    if (s[i] === '"') { str(); return; }
    while (i < s.length && ',]} \n\r\t'.indexOf(s[i]) < 0) i++;
  };
  if (s.charCodeAt(0) === 0xfeff) i = 1;
  val('', 0, 'top');
  out.deep = deep;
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
  if (j.v !== 1) top('v is ' + jshow(j.v) + ', not 1');
  if (!isObj(j.keys)) { top('keys is not an object'); return out; }
  const K = j.keys, seen = {};
  const dev = K.dev;
  if (!isObj(dev) || dev.sealed !== false || !Array.isArray(dev.pubs) || !dev.pubs.length) at('dev', 'the dev row must be there, unsealed (sealed:false), with its pubs');
  const devPubs = isObj(dev) && Array.isArray(dev.pubs) ? dev.pubs : [];
  for (const R of Object.keys(K)) {
    const e = K[R];
    if (R !== 'dev' && !buildName(R)) at(R, 'a row name is a 10-digit build number a record can carry (no leading 0, at most 4294967295: a record holds it as 32 bits) or "dev"');
    if (!isObj(e)) { at(R, 'not an object'); continue; }
    for (const f of Object.keys(e)) if (ROW_FIELDS.indexOf(f) < 0) at(R, 'unknown field "' + f + '"');
    if (typeof e.sealed !== 'boolean') at(R, 'sealed must be true or false');
    if (R !== 'dev' && e.sealed !== true) at(R, 'a build row is sealed (only the dev row is not)');
    if (e.at !== undefined && isoMs(e.at) === null) at(R, 'at is not a time written YYYY-MM-DDTHH:MM:SSZ: ' + jshow(e.at));
    if (!Array.isArray(e.pubs) || !e.pubs.length) { at(R, 'pubs must be a non-empty list'); continue; }
    for (const p of e.pubs) {
      if (typeof p !== 'string' || !HEX64.test(p)) { at(R, 'a pub is not 64 lowercase hex: ' + J(p).slice(0, 80)); continue; }
      if (R !== 'dev' && (/^0+$/.test(p) || /^f+$/.test(p) || devPubs.indexOf(p) >= 0)) at(R, 'key ' + short(p) + ' is all 0 / all f / the dev key -- not a package key', ['dev']);
      if (seen[p]) at(R, 'key ' + short(p) + ' is in two rows, ' + seen[p] + ' and ' + R, [seen[p]]);
      seen[p] = R;
    }
    if (new Set(e.pubs).size !== e.pubs.length) at(R, 'the same pub twice');
    const info = e.pubInfo;
    if (info !== undefined && !isObj(info)) { at(R, 'pubInfo is not an object'); continue; }
    for (const p of Object.keys(info || {})) if (e.pubs.indexOf(p) < 0) at(R, 'pubInfo for a key not in pubs: ' + short(p));
    for (const p of e.pubs) {
      if (typeof p !== 'string') continue;   // (named above; a list nested deep throws as a property name)
      const i = (info || {})[p], kp = 'key ' + short(p) + ': ';
      if (i !== undefined && !isObj(i)) { at(R, kp + 'pubInfo entry is not an object'); continue; }
      for (const f of Object.keys(i || {})) if (INFO_FIELDS.indexOf(f) < 0) at(R, kp + 'unknown field "' + f + '"');
      for (const f of STAMPS) if (i && i[f] !== undefined && isoMs(i[f]) === null) at(R, kp + f + ' is not a time written YYYY-MM-DDTHH:MM:SSZ: ' + jshow(i[f]));
      for (const f of ['ch', 'elp']) if (i && i[f] !== undefined && i[f] !== null && typeof i[f] === 'object') at(R, kp + f + ' is an object or a list');
      // (keepUntil is read only past a retire stamp: on its own it does nothing, and a later routine stamp would take it along)
      if (i && i.keepUntil !== undefined && i.retiredAt === undefined) at(R, kp + 'keepUntil without retiredAt (it only ever extends a retire stamp)');
      // (on a row that is not sealed the reader takes none of them: keyHoldReason returns at once, keyElpVer reads ELP_DEV_VER)
      if (i && e.sealed === false && INFO_FIELDS.some((f) => i[f] !== undefined)) at(R, kp + INFO_FIELDS.filter((f) => i[f] !== undefined).join(' / ') + ' on a row that is not sealed: the reader takes none of them there (a revoke on it revokes nothing)');
      if (!e.sealed) continue;
      if (!i || ctx.channels.indexOf(i.ch) < 0) { at(R, kp + 'a sealed key needs ch in ' + ctx.channels.join(' / ') + ' (unlabeled = accepted on every channel)'); continue; }
      if (i.elp === undefined) { if (i.ch === 'ea' && Number(R) >= ELP_FROM) at(R, kp + 'an ea key of build ' + ELP_FROM + ' or later needs elp (missing = its runs settle under endless rules version 6)'); }
      else if (i.ch !== 'ea') at(R, kp + 'elp on a ' + i.ch + ' key (only ea packages carry the endless rules version)');
      else if (!Number.isInteger(i.elp) || i.elp < ELP_MIN) at(R, kp + 'elp ' + jshow(i.elp) + ' is not ' + ELP_MIN + '..' + ctx.elpMax);
      else if (i.elp > ctx.elpMax) at(R, kp + 'elp ' + i.elp + ' is newer than this tree reads (points-plan.js ELP.VER ' + ctx.elpMax + '): push the reader first');
    }
  }
  return out;
}
// keys written twice, and the places nested past the scan's depth (one finding per row or the top, its first place named),
//   as findings of the place they are in -- the base's are "preexisting" for a push that leaves the place as it was, its
//   repair for one that changes it; the head's are refused
function dupFindings(text) {
  const d = dupKeys(text);
  const out = d.map((p) => { const m = /^\/keys\/([^/]+)/.exec(p); return { msg: 'attest-keys.json: key written twice in the text (only the last one counts): ' + p, units: [m ? 'row:' + m[1] : 'top'] }; });
  const by = new Map();
  for (const x of d.deep) { if (!by.has(x.unit)) by.set(x.unit, []); by.get(x.unit).push(x.path); }
  for (const [u, ps] of by) out.push({ msg: 'attest-keys.json: nested deeper than ' + DEEP + ' at ' + (ps[0].length > 80 ? ps[0].slice(0, 80) + '...' : ps[0]) + (ps.length > 1 ? ' (and ' + (ps.length - 1) + ' more)' : '') + ' -- the scan for keys written twice steps over it (the job reads it)', units: [u] });
  return out;
}
// notes (never red): an ea key whose elp is below the highest elp of a smaller build number
function keysNotes(j) {
  const out = [], K = (j && isObj(j.keys)) ? j.keys : {};
  let best = 0, bestRow = null;
  for (const R of Object.keys(K).filter(buildName).sort()) {
    const e = K[R];
    if (!isObj(e) || !e.sealed || !Array.isArray(e.pubs)) continue;
    const vers = e.pubs.filter((p) => typeof p === 'string').map((p) => ((e.pubInfo || {})[p] || {})).filter((i) => i.ch === 'ea').map((i) => (Number.isInteger(i.elp) ? i.elp : 6));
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
// a pubInfo entry (none: {})
const infOf = (e, p) => (typeof p === 'string' && isObj(e) && isObj(e.pubInfo) && isObj(e.pubInfo[p]) ? e.pubInfo[p] : {});
// the highest elp of a sealed build row's ea key (null: none)
function elpHigh(K) {
  let hi = null;
  for (const R of Object.keys(K || {}).filter(buildName)) {
    const e = K[R];
    if (!isObj(e) || e.sealed !== true || !Array.isArray(e.pubs)) continue;
    for (const p of e.pubs) { const i = infOf(e, p); if (i.ch === 'ea' && Number.isInteger(i.elp) && (hi === null || i.elp > hi)) hi = i.elp; }
  }
  return hi;
}
// the instant a cell's last acceptance ends (Infinity: it never ends; null: never accepted)
const acceptEnd = (segs) => { let i = -1; segs.forEach(([, o], n) => { if (/^accept/.test(o)) i = n; }); return i < 0 ? null : i === segs.length - 1 ? Infinity : segs[i + 1][0]; };
const oneKeyNote = (R) => 'new row ' + R + ' has one key: from now on a record of build ' + R + ' signed by any other key is rejected, not left waiting, until that key is added -- add the key of another platform\'s package before that package goes live';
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
// can the job use this key table? attest.loadPubTable -- the job's own path: JSON.parse, the keys object, applyKeyPolicy,
//   null on anything that throws -- with the reader of the tree pushed, on each of the four readings at each instant the
//   table's stamps name and at the push; and on each key it can use there, keyElpVer -- the one reader a record's
//   verification calls on the table that loadPubTable does not (verifySoloRecord / verifyCouchRecord, after the signature;
//   it throws on an elp nested some thousands deep, and the verifier then takes the key for a bad one: bad-sig). Nothing
//   at one point, or a throw (not JSON, no keys object, a stamp, a key or an elp nested deep) = the job cannot use it there.
//   jobReadFails -> null (it can at every point) | why. The list of the job's readers: data-split-v7-design.md.
//   jobReadsSomewhere: does it give a table at one point at least? A version it gives nothing at every point the job never
//   took (not JSON and no keys object are such versions): memory leaves it out; one it reads at some points stays in memory
//   whole (the job took its keys then -- forgetting them would let a later push reject their records unnamed).
const JOB_READS = new Map();   // (question, reader, push instant, text) -> answer
function jobReadWalk(ctx, text, now, some) {
  const ck = some + '\u0000' + ctx.code + '\u0000' + now + '\u0000' + text;
  if (JOB_READS.has(ck)) return JOB_READS.get(ck);
  let why = null, j = null, any = false;
  const fails = [], pts = [];   // ('detail': every point, its answer)
  try { j = JSON.parse(text); } catch (e) { why = 'not JSON'; }
  if (!why && !(isObj(j) && isObj(j.keys))) why = 'no keys object';
  if (!why) {
    if (!ctx.tmp) ctx.tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'data-check-'));
    const file = path.join(ctx.tmp, KEYS_FILE);
    retried(() => fs.writeFileSync(file, text));
    const at = [...new Set(rowThresholds(ctx.A, Object.values(j.keys)).concat([now]))].sort((x, y) => x - y);
    walk: for (const lane of LANES) {
      for (const t of at) {
        let r;
        try { r = ctx.A.loadPubTable(file, { channel: lane, nowMs: t }); } catch (e) { r = null; }
        const wh = ' on the ' + laneName(lane) + ' reading' + (Math.abs(t) >= FAR ? '' : ' at ' + new Date(t).toISOString());
        let bad = null;
        if (r === null || r === undefined) bad = 'the job reads no table from it: loadPubTable gives nothing' + wh;
        else {
          any = true;
          if (some === true) break walk;
          for (const R of Object.keys(r)) { const e = r[R]; if (bad || !isObj(e) || !Array.isArray(e.pubs)) continue; for (const p of e.pubs) { try { ctx.A.keyElpVer(e, p); } catch (x) { bad = 'the job cannot use it: keyElpVer throws on a key of row ' + R + wh; break; } } }
        }
        if (some === 'detail') { pts.push({ lane, t, ok: !bad }); if (bad && !why) why = bad; continue; }
        if (bad) { why = bad; if (!some) break walk; }
      }
    }
  }
  const out = some === 'detail' ? { why, pts } : some ? any : why;
  JOB_READS.set(ck, out);
  return out;
}
const jobReadFails = (ctx, text, now) => jobReadWalk(ctx, text, now, false);
const jobReadsSomewhere = (ctx, text, now) => jobReadWalk(ctx, text, now, true);
// a base the job takes at some points, not at others: where it fails, and whether it takes it now (every reading)
function jobReadPart(ctx, text, now) {
  const d = jobReadWalk(ctx, text, now, 'detail');
  const failing = d.pts.filter((x) => !x.ok), nowOk = d.pts.filter((x) => x.t === now).every((x) => x.ok);
  const when = [...new Set(failing.map((x) => (Math.abs(x.t) >= FAR ? 'before every stamp' : new Date(x.t).toISOString())))];
  return { nowOk, text: 'the job cannot use it at ' + failing.length + ' of ' + d.pts.length + ' points (' + when.slice(0, 3).join(', ') + (when.length > 3 ? ', ...' : '') + '); ' + (nowOk ? 'it uses it now' : 'not now either') };
}
// row R: base entry a, head entry b (undefined = no row), hist = the identities whose home is R (memory: a row dropped and
//   registered again under its name must not reject the records of the keys it had) -> [{ R, id, lane, before: segs,
//   after: segs, was }] for every key of either side, of the row's history (was: in neither side) and the row's other keys
//   (a key never seen), every lane; more = entries whose stamps add thresholds (a reference to compare with)
function rowCells(A, R, a, b, hist, more) {
  const cands = rowThresholds(A, [a, b].concat(more || []));
  const ia = identsOf(a), ib = identsOf(b);
  const ids = [...new Set(ia.concat(ib).concat(hist || []))].concat([OTHER]);
  const out = [];
  for (const id of ids) {
    const was = id !== OTHER && ia.indexOf(id) < 0 && ib.indexOf(id) < 0;
    for (const lane of LANES) out.push({ R, id, lane: laneName(lane), before: segsOf(A, R, a, id, lane, cands), after: segsOf(A, R, b, id, lane, cands), was });
  }
  return out;
}
function segsOf(A, R, ent, id, lane, cands) {
  const segs = [];
  for (const c of cands) { const o = outcomeAt(A, R, ent, id, lane, c); if (!segs.length || segs[segs.length - 1][1] !== o) segs.push([c, o]); }
  return segs;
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
    const k = c.R + '\u0000' + c.id + (c.was ? ' (was in this row)' : '') + '\u0000' + x + ' => ' + y;
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(c.lane);
  }
  return [...by].map(([k, lanes]) => { const [R, id, d] = k.split('\u0000'); return 'key ' + R + ' ' + id + ' ' + lanes.join(',') + ': ' + d; });
}
// accepted before, and now not accepted, or accepted under another endless rules version, or unsealed where it was sealed
const elpOf = (o) => { const m = /elp(\d+)/.exec(o); return m ? m[1] : ''; };
const worseNow = (o1, o2) => /^accept/.test(o1) && o1 !== o2 && (!/^accept/.test(o2) || elpOf(o1) !== elpOf(o2) || (/^accept\(sealed/.test(o1) && !/^accept\(sealed/.test(o2)));
// the raw changes of a file, with their values (what a digest shows when the effect lines say nothing; test/data-check-chain.js
//   rawLines is the same rule): text -> leaf lines "<file> <path>: <before> -> <after>" -- objects by field (a 64-hex field
//   name shortened to 8), a list by entries ("+ <entry>" / "- <entry>", or "order <before> -> <after>"), a side that is not
//   there "(none)", not JSON "(not JSON)"; values as canonical JSON
function rawLines(file, ta, tb) {
  if (ta === tb) return [];
  const parse = (t) => { if (t == null) return { none: true }; try { return { v: JSON.parse(t) }; } catch (e) { return { bad: true }; } };
  const pa = parse(ta), pb = parse(tb);
  // (a value of more than 2000 characters -- a value nested deep -- is shown cut, with its length and a hash of it)
  const cut = (t) => (t.length > 2000 ? t.slice(0, 200) + '... (' + t.length + ' characters, sha256 ' + crypto.createHash('sha256').update(t).digest('hex').slice(0, 16) + ')' : t);
  const cv = (v) => cut(canon(v));
  const show = (p) => (p.none ? '(none)' : p.bad ? '(not JSON)' : cv(p.v));
  if (pa.none || pb.none || pa.bad || pb.bad) return [file + ': ' + show(pa) + ' -> ' + show(pb)];
  const out = [];
  const seg = (k) => (/^[0-9a-f]{64}$/.test(k) ? k.slice(0, 8) : k);
  // (objects field by field to a depth of 64 -- the tables' own fields go 4 deep; deeper, the two values whole: no recursion
  //   past it)
  const leaf = (p, x, y) => {
    if (canon(x) === canon(y)) return;
    const at = file + (p.length ? ' ' + p.join('.') : '');
    if (isObj(x) && isObj(y) && p.length < 64) { for (const k of [...new Set(Object.keys(x).concat(Object.keys(y)))].sort()) leaf(p.concat([seg(k)]), x[k], y[k]); return; }
    if (Array.isArray(x) && Array.isArray(y)) {
      const rest = x.map(canon), plus = [];
      for (const v of y) { const i = rest.indexOf(canon(v)); if (i >= 0) rest.splice(i, 1); else plus.push(canon(v)); }
      for (const v of plus) out.push(at + ': + ' + cut(v));
      for (const v of rest) out.push(at + ': - ' + cut(v));
      if (!plus.length && !rest.length) out.push(at + ': order ' + cv(x) + ' -> ' + cv(y));
      return;
    }
    out.push(at + ': ' + (x === undefined ? '(none)' : cv(x)) + ' -> ' + (y === undefined ? '(none)' : cv(y)));
  };
  leaf([], pa.v, pb.v);
  if (!out.length) out.push(file + ': (the same values, written another way)');
  return out;
}

// ---------- the remote numbers ----------
// text (null = no file) -> { bad, rev, vals, log: [{ rev, vals, until? }], raw } as the head's readers read it
// a temporary file written again and again (the same name): retried a few times when another process holds it a moment
//   (Windows: EBUSY / EPERM / EACCES) -- the check never fails for it (coordinator 12-10 00:45 four-2)
const RETRY_CODES = new Set(['EBUSY', 'EPERM', 'EACCES', 'ENOTEMPTY']);
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function retried(fn) { for (let i = 0; ; i++) { try { return fn(); } catch (e) { if (i >= 9 || !RETRY_CODES.has(e && e.code)) throw e; pause(25 * (i + 1)); } } }
function rulesEff(text, ctx) {
  if (!ctx.tmp) ctx.tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'data-check-'));   // (one per check; check() removes it)
  const f = path.join(ctx.tmp, RULES_FILE);
  // (the file of the read before goes first: a side with no file reads the defaults only when it is gone. None there yet
  //   is fine; another failure is retried, and one that stays is "could not check" -- never the read before taken for
  //   this side; review 9 S3, coordinator 12-10 04:22)
  retried(() => { try { fs.unlinkSync(f); } catch (e) { if (!(e && e.code === 'ENOENT')) throw e; } });
  if (text != null) retried(() => fs.writeFileSync(f, text));
  let cur;
  try { cur = ctx.V.loadRulesCfg(f); } catch (e) { const vals = {}; for (const k of ctx.PP.CFG_KEYS) vals[k] = ctx.PP.DEFAULTS[k]; cur = { rev: 0, vals, bad: 'the job\'s reader throws' }; }   // (the job's function: caught)
  // (tools/rules-cfg.js read() turns a log entry's until into a string: String() of a value nested some thousands deep
  //   overflows the stack -- the job never reads the log; the reader that throws reads no log, and its entries are ones
  //   "the reader cannot read", a self-check finding)
  let rd;
  try { rd = ctx.RC.read(f); } catch (e) { rd = { bad: 'read() throws', log: [] }; }
  let raw = null;
  if (text != null) { try { raw = JSON.parse(text); } catch (e) { raw = null; } }
  // back: the log as tools/rules-cfg.js writes it back (its read() then its render(), the head tree's) -- what its next set
  //   keeps of every entry
  let back = null;
  if (text != null && !rd.bad && rd.cfg) { try { back = JSON.parse(ctx.RC.render(rd.cfg, rd.log)).log; } catch (e) { back = null; } }
  return { bad: cur.bad || null, rev: cur.rev, vals: cur.vals, log: rd.bad ? [] : rd.log.map((x) => Object.assign({ rev: x.rev, vals: x.vals }, x.until ? { until: x.until } : {})), raw, back };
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
//   (the log as written: tools/rules-cfg.js read() drops an entry it cannot read, so an entry it drops is a finding too)
function rulesAbs(r) {
  if (r.bad) return ['rules-cfg.json: the job cannot use it (' + r.bad + ')'];
  const revs = r.log.map((x) => x.rev);
  const out = [];
  if (revs.some((x) => x >= r.rev)) out.push('rules-cfg.json: the log has revision ' + revs.filter((x) => x >= r.rev).join(', ') + ' at or above the current revision ' + r.rev);
  const written = rawLog(r).map((x) => (isObj(x) ? x.rev : x));
  if (new Set(written).size !== written.length) out.push('rules-cfg.json: the log has a revision twice (' + written.filter((x, i) => written.indexOf(x) !== i).map((x) => J(x)).join(', ') + ')');
  if (isObj(r.raw) && r.raw.log !== undefined && !Array.isArray(r.raw.log)) out.push('rules-cfg.json: log is not a list');
  // (a log entry's until is a string: tools/rules-cfg.js read() makes one of anything else -- String() of a list, a number,
  //   an object; null it drops -- and its next set writes that back, so the entry would change under a routine set;
  //   test/data-check-types.js holds every field of a log entry to "named, or left as it was by the real tool")
  const untilOdd = rawLog(r).filter((x) => isObj(x) && x.until !== undefined && typeof x.until !== 'string');
  if (untilOdd.length) out.push('rules-cfg.json: the log has ' + untilOdd.length + ' entr' + (untilOdd.length === 1 ? 'y' : 'ies') + ' whose until is not a string (tools/rules-cfg.js writes it back as one)');
  if (rawLog(r).length !== r.log.length) out.push('rules-cfg.json: the log has ' + (rawLog(r).length - r.log.length) + ' entr' + (rawLog(r).length - r.log.length === 1 ? 'y' : 'ies') + ' the reader cannot read (tools/rules-cfg.js read() drops them)');
  // (every log entry as tools/rules-cfg.js writes it back: one it writes otherwise -- an until of '' or 0 dropped, a number
  //   1e-13 off the 0.001 grid rounded, a field or a name it does not know dropped -- changes under its next set, which the
  //   log rule then refuses: every later set stuck. Coordinator 12-09 18:42 two. The order of fields and names is free.
  //   An until that is not a string is named above already)
  if (Array.isArray(r.back) && rawLog(r).length === r.back.length) {
    const odd = rawLog(r).map((x, i) => (isObj(x) && (x.until === undefined || typeof x.until === 'string') && canon(x) !== canon(r.back[i]) ? J(x.rev) : null)).filter((x) => x !== null);
    if (odd.length) out.push('rules-cfg.json: the log has ' + odd.length + ' entr' + (odd.length === 1 ? 'y' : 'ies') + ' tools/rules-cfg.js writes back otherwise (revision ' + odd.join(', ') + '): its next set would change ' + (odd.length === 1 ? 'it' : 'them') + ' -- write ' + (odd.length === 1 ? 'it' : 'them') + ' as it does');
  }
  return out;
}
const WRITES_BACK = /^rules-cfg\.json: the log has \d+ entr(y|ies) tools\/rules-cfg\.js writes back otherwise /;
// the reminder for that finding when this push's readers alone brought it (the file as it was): its next set rewrites them
function writesBackNote(m) {
  const x = /^rules-cfg\.json: the log has (\d+) entr(?:y|ies) tools\/rules-cfg\.js writes back otherwise \(revision ([^)]*)\)/.exec(String(m));
  if (!x) return null;
  return '!! rules-cfg.json: this push\'s readers write back ' + x[1] + ' log entr' + (x[1] === '1' ? 'y' : 'ies') + ' otherwise (revision ' + x[2] + '); the file is as it was -- the next set of tools/rules-cfg.js rewrites ' + (x[1] === '1' ? 'it' : 'them') + ': push that on its own (it needs an approval)';
}
const rawLog = (r) => (isObj(r.raw) && Array.isArray(r.raw.log) ? r.raw.log : []);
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
//   (and the job's workflow, for the environment its run step gives the reader: ELP_DEV_VER)
const JOB_WORKFLOW = '.github/workflows/validate.yml';
function codeOfCommit(root, rev, same) {
  const git = gitIn(root);
  const list = String(git(['ls-tree', '-r', '-z', rev + '^{commit}'])).split('\0').filter(Boolean).map((l) => /^\d+ blob ([0-9a-f]+)\t(.+)$/.exec(l)).filter((m) => m && (/\.js$/.test(m[2]) || m[2] === JOB_WORKFLOW));
  const key = list.map((m) => m[1] + ' ' + m[2]).join('\n');
  if (same !== undefined && same !== null && key === same) return { dir: null, key };
  const texts = readBlobs(root, [...new Set(list.map((m) => m[1]))], [rev + '^{tree}']);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'data-check-code-'));
  for (const m of list) { const p = path.join(dir, m[2]); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, texts.get(m[1])); }
  return { dir, key };
}
function loadReaders(code) {
  const A = require(path.join(code, 'attest.js')), PP = require(path.join(code, 'points-plan.js'));
  // the dev key's endless rules version is the job's environment (validate.yml's run step sets ELP_DEV_VER), not the table's:
  //   the check reads it as the job does, never from the shell it runs in (a digest must not follow whoever runs the tool)
  let elpDev = null;
  try { const m = /^\s*ELP_DEV_VER:\s*'?(\d+)'?\s*$/m.exec(fs.readFileSync(path.join(code, JOB_WORKFLOW), 'utf8')); if (m) elpDev = m[1]; } catch (e) { elpDev = null; }
  return { code, A, PP, V: require(path.join(code, 'validate.js')), RC: require(path.join(code, 'tools', 'rules-cfg.js')), channels: A.KEY_CHANNELS, elpMax: PP.ELP.VER, elpDev };
}

// ---------- memory: the facts of the past, from the base backwards ----------
// -> { stamped: Map id -> Set rows (rows it carried a retire stamp in), ids: Set, rows: Set, revLast: Map rev -> J(vals)
//      (the newest version it was in force), lastGood: { [file]: { text, blob } }, versions,
//      homes: Map id -> Set rows (the rows a key is in when it first appears; a home it later leaves while it stays in
//      another of its homes was a copy taken out, and stops being one) }
// (--full-history: a merge's side is history too, git's default simplification could drop it; --topo-order: a commit comes
//   after its children whatever its date, so "first appears" is read in the order the history was made)
function memory(root, base, ctx, bs, now) {
  const mem = { stamped: new Map(), ids: new Set(), rows: new Set(), revLast: new Map(), lastGood: {}, versions: 0, homes: new Map(), skipped: [] };
  const git = gitIn(root);
  if (String(git(['rev-parse', '--is-shallow-repository'])).trim() === 'true') throw new Error('a shallow clone: the history (the memory) is not all there');
  const log = String(git(['log', '-m', '--full-history', '--topo-order', '--raw', '--no-abbrev', '--format=C %H', base, '--', KEYS_FILE, RULES_FILE]));
  const vers = [], seenBlob = new Set(), keySeq = [];   // keySeq: the key table's versions as history has them, newest first
  let commitNow = null;
  for (const l of log.split('\n')) {
    if (/^C [0-9a-f]+$/.test(l)) { commitNow = l.slice(2); continue; }
    const m = /^:\d+ \d+ [0-9a-f]+ ([0-9a-f]+) [A-Z]\d*\t(.+)$/.exec(l);
    if (!m || /^0+$/.test(m[1]) || (m[2] !== KEYS_FILE && m[2] !== RULES_FILE)) continue;
    if (m[2] === KEYS_FILE) keySeq.push(m[1]);
    if (seenBlob.has(m[2] + ' ' + m[1])) continue;
    seenBlob.add(m[2] + ' ' + m[1]);
    vers.push({ file: m[2], blob: m[1], commit: commitNow });
  }
  // the base's own copies too (a base whose file never changed in a commit of its own still has it)
  bs = bs || side(root, base);
  for (const f of [KEYS_FILE, RULES_FILE]) {
    const b = bs.blob(f);
    if (b === '-') continue;
    if (f === KEYS_FILE && keySeq[0] !== b) keySeq.unshift(b);
    if (!seenBlob.has(f + ' ' + b)) { seenBlob.add(f + ' ' + b); vers.unshift({ file: f, blob: b, commit: base }); }
  }
  if (!vers.length) return mem;
  const texts = readBlobs(root, [...new Set(vers.map((v) => v.blob))], [base, '--', KEYS_FILE, RULES_FILE]);
  const tables = new Map();
  for (const blob of keySeq.slice().reverse()) {   // oldest first
    if (!tables.has(blob)) { const text = texts.get(blob).toString('utf8'); tables.set(blob, jobReadsSomewhere(ctx, text, Number.isFinite(now) ? now : Date.now()) ? JSON.parse(text).keys : null); }
    const K = tables.get(blob);
    if (!K) continue;
    const where = new Map();
    for (const R of Object.keys(K)) for (const id of identsOf(K[R])) { if (!where.has(id)) where.set(id, new Set()); where.get(id).add(R); }
    for (const [id, rs] of where) {
      const hs = mem.homes.get(id);
      if (!hs) { mem.homes.set(id, new Set(rs)); continue; }
      if ([...hs].some((r) => rs.has(r))) for (const r of [...hs]) if (!rs.has(r)) hs.delete(r);
    }
  }
  mem.versions = vers.length;
  const seenIn = new Map(), skippedRaw = [];   // seenIn: id -> the rows it is in, in versions the job took
  for (const v of vers) {   // newest first
    const text = texts.get(v.blob).toString('utf8');
    if (v.file === KEYS_FILE) {
      // (a version the job never took -- it gives no table at any point, not JSON among them -- leaves no fact in memory;
      //   its row names and keys are kept apart, so that a later push touching them is no routine: coordinator 12-09 18:42
      //   one -- a stricter reader in a code push can make a version the job took read as no table)
      if (!jobReadsSomewhere(ctx, text, Number.isFinite(now) ? now : Date.now())) {
        let k = null; try { const j = JSON.parse(text); if (isObj(j) && isObj(j.keys)) k = j.keys; } catch (e) { k = null; }
        if (k) skippedRaw.push({ commit: v.commit, rows: Object.keys(k).map((R) => [R, identsOf(k[R])]) });
        continue;
      }
      const j = JSON.parse(text);
      if (!mem.lastGood[KEYS_FILE] && jobReadFails(ctx, text, Number.isFinite(now) ? now : Date.now()) === null) mem.lastGood[KEYS_FILE] = { text, blob: v.blob };
      for (const R of Object.keys(j.keys)) {
        mem.rows.add(R);
        const e = j.keys[R];
        if (!isObj(e) || !Array.isArray(e.pubs)) continue;
        for (const p of e.pubs) {
          const id = identOf(p);
          if (!id) continue;
          mem.ids.add(id);
          if (!seenIn.has(id)) seenIn.set(id, new Set());
          seenIn.get(id).add(R);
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
  // of a version left out, only what memory lacks: a row name it never saw, a key it never saw, a key in a row it never saw
  //   the key in (a row and keys memory has from the versions the job took leave nothing to add -- else every later push on
  //   such a row would need a nod)
  const seenSkip = new Set();
  for (const s of skippedRaw) for (const [R, ids] of s.rows) {
    const add = (x) => { const k = x.kind + ' ' + x.R + ' ' + (x.id || ''); if (!seenSkip.has(k)) { seenSkip.add(k); mem.skipped.push(Object.assign({ commit: s.commit }, x)); } };
    if (!mem.rows.has(R)) add({ kind: 'row', R });
    for (const id of ids) {
      if (!mem.ids.has(id)) add({ kind: 'key', R, id });
      else if (!(seenIn.get(id) || new Set()).has(R)) add({ kind: 'pair', R, id });
    }
  }
  return mem;
}
// a push that touches what memory left out (a row name, or a key of a row, of a version the job read no table from): no
//   routine -- a digest, the screen names it (coordinator 12-09 18:42 one). Touches = the row is changed in this push, or a
//   changed row has (or had) the key
function skippedHits(mem, changed, KA, KB) {
  const out = [], C = new Set(changed);
  const inRow = (K, R, id) => identsOf(K[R]).indexOf(id) >= 0;
  for (const s of mem.skipped) {
    const keyRows = s.id ? changed.filter((R) => inRow(KA, R, s.id) || inRow(KB, R, s.id)) : [];
    if (!C.has(s.R) && !keyRows.length) continue;
    const what = s.kind === 'row' ? 'row ' + s.R : 'key ' + short(s.id) + ' of row ' + s.R;
    let where;
    if (s.kind === 'row') where = s.R in KB ? 'the row is in this push' : 'the row is not in this push';
    else { const rs = Object.keys(KB).filter((R) => inRow(KB, R, s.id)); where = rs.length ? 'the key is in row ' + rs.join(', ') + ' in this push' : 'the key is in no row in this push'; }
    out.push({ effect: 'memory: ' + what + ' came in with commit ' + String(s.commit || '?').slice(0, 12) + ', a version the job reads no table from (left out of memory); ' + where,
      screen: '!! memory: ' + what + ' came in with ' + String(s.commit || '?').slice(0, 12) + ', a version this tree\'s reader reads no table from at any point -- a record of it may have settled under the reader of its day; ' + where });
  }
  return out;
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
  let ctx = null, bctx = null, res = null;
  try {
    ctx = loadReaders(headDir);
    bctx = baseDir && baseDir !== headDir ? loadReaders(baseDir) : ctx;
    ctx.base = bctx;
    const prevElp = process.env.ELP_DEV_VER;
    if (ctx.elpDev === null) delete process.env.ELP_DEV_VER; else process.env.ELP_DEV_VER = ctx.elpDev;
    try {
      const r = run(ctx, root, opts, now);
      r.code = opts.code ? 'the code option' : opts.head ? 'the tree of ' + opts.head : 'the code on disk';
      res = r;
      return r;
    } finally { if (prevElp === undefined) delete process.env.ELP_DEV_VER; else process.env.ELP_DEV_VER = prevElp; }
  } finally {
    // (cleaning up is not the check: a folder another process still holds is retried, and one left behind is a note --
    //   never a throw over a finished check, which was "could not check", exit 2; coordinator 12-10 00:45 four-2)
    const left = [];
    const rm = (d) => { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch (e) { left.push(d + ' (' + ((e && e.code) || (e && e.message) || e) + ')'); } };
    for (const d of tmps) rm(d);
    for (const c of [ctx, bctx]) if (c && c.tmp) { rm(c.tmp); c.tmp = null; }
    if (left.length && res) res.notes.push('a temporary folder was left behind: ' + left.join(', ') + ' (removing it failed; the check itself is done)');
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
  const headWhy = parsed && isObj(jh) && isObj(jh.keys) ? jobReadFails(ctx, kh, now) : null;
  if (headWhy) never('attest-keys.json: ' + headWhy + ' -- every signed record would wait');
  const headFind = parsed ? dupFindings(kh).concat(keysAbs(jh, ctx)) : [];
  if (parsed) notes.push(...keysNotes(jh));
  const rb = rulesEff(rh, ctx);
  const rulesHeadFind = rulesAbs(rb);
  if (!base) {
    for (const f of headFind) never(f.msg);
    errors.push(...rulesHeadFind);
    notes.push(opts.selfOnly ? 'self-check only (no base): nothing compared' : 'no base (a new branch): the self-check only, nothing compared');
    res.tier = errors.length ? 'never' : 'self-check';
    return res;
  }
  const mem = memory(root, base, ctx, B, now);
  // the keys whose home is a row (memory): the row's cells include them, in neither side as they may be
  const rowHomes = new Map();
  for (const [id, rs] of mem.homes) for (const R of rs) { if (!rowHomes.has(R)) rowHomes.set(R, []); rowHomes.get(R).push(id); }
  // ---- the base ----
  const kbText = B.read(KEYS_FILE), rbText = B.read(RULES_FILE);
  const repairs = [];
  let ja = null, KR = null, rawFind = [];   // (KR: a base read in part, as written)
  if (kbText == null) { ja = { v: 1, keys: {} }; notes.push('attest-keys.json: not in the base -- every row is new'); }
  else {
    let j = null;
    const why = jobReadFails(ctx, kbText, now);   // (not JSON / no keys object / the job reads no table from it)
    if (!why) j = JSON.parse(kbText);
    if (why) {
      const g = mem.lastGood[KEYS_FILE];
      ja = g ? JSON.parse(g.text) : { v: 1, keys: {} };
      const gname = g ? g.blob : 'an empty table (no readable version in history)';
      // (read at one point at least -- the job took it then: its structure is judged as written too, below)
      if (jobReadsSomewhere(ctx, kbText, now)) {
        const part = jobReadPart(ctx, kbText, now);
        const raw = JSON.parse(kbText);
        KR = raw.keys;
        repairs.push('repair: base attest-keys.json read in part (' + part.text + '), its cells compared with ' + gname);
        relative.push('!! the job ' + (part.nowOk ? 'takes the base now' : 'took the base at some points') + ': the cells are compared with ' + gname + ', not with the table the job ' + (part.nowOk ? 'takes now' : 'took') + ' -- its rows, keys and revokes are held as written (the raw changes below are against the base as written)');
        rawFind = dupFindings(kbText).concat(keysAbs(raw, ctx.base || ctx));
      } else repairs.push('repair: base attest-keys.json unreadable (' + why + '), compared with ' + gname);
    } else ja = j;
  }
  const baseFind = kbText != null && !repairs.length ? dupFindings(kbText).concat(keysAbs(ja, ctx.base || ctx)) : [];   // (the base's readers)
  const ra0 = rulesEff(rbText, ctx);
  let ra = ra0, rulesRepair = null, rulesBack = null;
  if (rbText != null && rbText !== rh && rulesAbs(ra0).length && !ra0.bad && Array.isArray(ra0.back) && rulesAbs(ra0).every((m) => WRITES_BACK.test(m))) {
    // (a base whose only findings are log entries tools/rules-cfg.js writes back otherwise: the log rule compares with the
    //   log as it writes it back -- those entries may change to that and nothing else; coordinator 12-09 18:42 two. The
    //   other findings keep the repair they had)
    rulesBack = ra0.back;
    repairs.push('repair: base rules-cfg.json fails the self-check (' + rulesAbs(ra0)[0].replace(/^rules-cfg\.json: /, '') + ') -- only those entries may change, to what tools/rules-cfg.js writes back');
  } else if (rbText != null && rbText !== rh && rulesAbs(ra0).length) {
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
  // a push of readers alone -- the remote numbers file the base's byte for byte -- whose only new finding is log entries
  //   tools/rules-cfg.js now writes back otherwise (a remote number added or taken out: the reader of a file without the
  //   name takes its default) is not this push's doing: a reminder (the next set rewrites them; that push goes on its own,
  //   with an approval), the tier by the rest; what the base's readers found already stays preexisting. Any other new
  //   finding, or a file this push touches by one byte, is refused as before (coordinator 12-10 00:45 three)
  const fresh = rulesHeadFind.filter((m) => !(rh === rbText && rulesBaseFind.indexOf(m) >= 0));
  const readersOnly = rh === rbText && fresh.length > 0 && fresh.every((m) => WRITES_BACK.test(m));
  for (const m of rulesHeadFind) {
    if (rh === rbText && rulesBaseFind.indexOf(m) >= 0) pre.push('preexisting: ' + m);
    else if (readersOnly) { relative.push(writesBackNote(m)); for (const x of rulesBaseFind) if (WRITES_BACK.test(x)) pre.push('preexisting: ' + x); }
    else never(m);
  }
  // every version of a data file a commit of this push carries is the base's or the pushed one: the history remembers every
  //   version (a key's home, a row name, the numbers a revision had), and a version between them is one no one checked -- a
  //   push whose net change is nothing could leave a key under a row name a later package needs, or numbers under a revision
  const between = new Set();   // (their message gives the way: the general note on the gate's override is not added for them)
  if (opts.head) {
    const seen = new Set();
    let c = '';
    // (a push with a merge cannot go one commit at a time: squash it, or rebase it onto the base)
    const merges = String(gitIn(root)(['rev-list', '--min-parents=2', base + '..' + opts.head])).trim() !== '';
    for (const l of String(gitIn(root)(['log', '-m', '--full-history', '--raw', '--no-abbrev', '--format=C %H', base + '..' + opts.head, '--', KEYS_FILE, RULES_FILE])).split('\n')) {
      if (l.startsWith('C ')) { c = l.slice(2).trim(); continue; }
      const m = /^:\d+ \d+ [0-9a-f]+ ([0-9a-f]+) [A-Z]\d*\t(.+)$/.exec(l);
      if (!m || (m[2] !== KEYS_FILE && m[2] !== RULES_FILE)) continue;
      const blob = /^0+$/.test(m[1]) ? '-' : m[1];
      if (blob === B.blob(m[2], m[2] === KEYS_FILE ? kbText : rbText) || blob === H.blob(m[2], m[2] === KEYS_FILE ? kh : rh) || seen.has(m[2] + c)) continue;
      seen.add(m[2] + c);
      const msg = m[2] + ': commit ' + c.slice(0, 9) + ' of this push carries a version that is neither the base\'s nor the pushed one -- the history remembers every version (a key\'s home, a row name, a revision\'s numbers) and no one checked this one; ' + (merges ? 'squash the push into one commit, or rebase it onto the base (a merge cannot be pushed one commit at a time)' : 'push the commits one by one, or squash them');
      between.add(msg);
      never(msg);
    }
  }
  // a key that went live is not in its row in the base (it came in past the check)
  for (const [id, rs] of mem.stamped) for (const R of rs) if ((mem.homes.get(id) || new Set()).has(R) && identsOf(KA[R]).indexOf(id) < 0) pre.push('preexisting: key ' + short(id) + ' went live in row ' + R + ' and is not in that row in the base');
  // base rows that fail the self-check and that this push changes: repaired (no sealed rule, never routine)
  const baseRowBad = new Map();
  for (const f of baseFind) for (const u of f.units) if (u.startsWith('row:') && !baseRowBad.has(u.slice(4))) baseRowBad.set(u.slice(4), f.msg);
  for (const R of changed) if (baseRowBad.has(R) && R in KA) repairs.push('repair: base row ' + R + ' fails the self-check (' + baseRowBad.get(R).replace(/^attest-keys\.json \S+: /, '') + ')' + (R in KB ? '' : ' -- taken out'));
  // the top of a base that fails the self-check (a field the reader does not know, v, a value nested deep), changed by this
  //   push: a repair too, named on the screen like a row's
  const baseTopBad = baseFind.find((f) => f.units.indexOf('top') >= 0);
  const topSame = isObj(ja) && isObj(jh) && canon(Object.assign({}, ja, { keys: null })) === canon(Object.assign({}, jh, { keys: null }));
  if (baseTopBad && !topSame) repairs.push('repair: base attest-keys.json fails the self-check at the top (' + baseTopBad.msg.replace(/^attest-keys\.json: /, '') + ')');
  // ---- never: rows and keys only come in ----
  // A row of the base stays (dropped, its records wait unanswered past the chain wait, and a later row of that name would
  //   reject them), and a key of a base row stays in it. The repairs that take something out: a base row the reader cannot
  //   use as a row (not an object, no list of keys, no key it can read) or whose name no edit can fix (no build number) goes;
  //   a key leaves a row that is not its home (memory: a later copy, or a row it was moved to past the check) when the head
  //   has it in one of its homes (when every row it is in has been its home since it first came in, one of them may give
  //   it up); the dev key, or an all-0 / all-f key, leaves a build row. Those cells are left out of "a new rejection" below.
  //   A base read in part (the job takes it at some points): these rules judge it as written too -- a row, a key, a revoke
  //   the job took stays -- while its cells compare with the last version it can use (coordinator 12-09 11:56).
  const leaves = new Set();
  // a base read in part, whose change past the check already took key id out of row R (or moved it): the way out that only
  //   makes the unreadable spot normal is refused (the key leaves R against the last table the job could use); the refusal
  //   says the way that lands -- add it back into R with a revoke stamp, or move it back (coordinator 12-09 18:42 three);
  //   the dev row takes no stamp (it is not sealed): add it back there; a row the key was moved into that has no other key
  //   goes whole (left empty it is refused); a row taken out whole goes back whole (review 8, coordinator 12-10 00:45)
  const outHint = (R, id) => {
    if (!KR || !isObj(KR) || identsOf(KR[R]).indexOf(id) >= 0) return '';
    const there = Object.keys(KR).filter((S) => S !== R && identsOf(KR[S]).indexOf(id) >= 0);
    const alone = there.filter((S) => identsOf(KR[S]).every((x) => x === id));
    return ' -- the base as written has it out of row ' + R + ' already (a change that came in past the check): '
      + (there.length ? 'move it back into row ' + R + ', out of row ' + there.join(', ') + (alone.length ? ' (take row ' + alone.join(', ') + ' out whole: it has no other key)' : '')
        : R === 'dev' ? 'add it back into the dev row (no revoke stamp: the dev row is not sealed)' : 'add it back into row ' + R + ' with a revoke stamp (revokedAt)') + ', in the same push as the repair';
  };
  const rowOutHint = (R) => (KR && isObj(KR) && !(R in KR) ? ' -- the base as written has row ' + R + ' out already (a change that came in past the check): put the row back whole (to stop taking its keys, revoke them), in the same push as the repair' : '');
  const structural = (KX, bad, main) => {
  const devA = new Set(identsOf(KX.dev).filter((id) => (mem.homes.get(id) || new Set()).has('dev')));   // (the dev key by home)
  const rowsWith = (id) => Object.keys(KX).filter((S) => identsOf(KX[S]).indexOf(id) >= 0);
  const mayGo = (R) => !isObj(KX[R]) || !Array.isArray(KX[R].pubs) || !identsOf(KX[R]).length || (R !== 'dev' && !buildName(R));
  const mayLeave = (R, id) => {
    if (R !== 'dev' && (devA.has(id) || KX[R].pubs.some((p) => typeof p === 'string' && identOf(p) === id && (/^0+$/.test(p) || /^f+$/i.test(p))))) return 'not a package key';
    const hs = mem.homes.get(id) || new Set();
    const homeInHead = [...hs].filter((S) => identsOf(KB[S]).indexOf(id) >= 0);
    if (!hs.has(R)) {
      // (a copy only while a home of the key still has it in the head -- else the key leaves the table: never)
      if (!homeInHead.length) return null;
      return 'a copy: the key is ' + homeInHead.join(', ') + '\'s, and stays there';
    }
    const rs = rowsWith(id);
    return rs.length >= 2 && rs.every((S) => hs.has(S)) && homeInHead.some((S) => S !== R) ? 'one key in rows ' + rs.join(', ') + ' since it first came in' : null;
  };
  for (const R of Object.keys(KX)) {
    if (!(R in KB)) {
      // (a row whose every key may leave it -- copies of keys whose own rows keep them -- has no key of its own: it may go)
      const ids = identsOf(KX[R]), copies = ids.length > 0 && ids.every((id) => mayLeave(R, id));
      if (!mayGo(R) && !copies) never('attest-keys.json ' + R + ': the row is removed -- rows and keys only come in (its records would wait unanswered, and a row of that name later would reject them); ' + OUT_NOTE + (main ? rowOutHint(R) : ''));
      else {
        if (main && !bad.has(R)) repairs.push('repair: base row ' + R + ' ' + (copies ? 'holds no key of its own (' + ids.map((id) => short(id) + ': ' + mayLeave(R, id)).join('; ') + ')' : 'has no key the reader can use') + ' -- taken out');
        if (main) for (const id of ids) leaves.add(R + '\u0000' + id);
      }
      continue;
    }
    const ea = KX[R];
    if (!isObj(ea) || !Array.isArray(ea.pubs)) continue;
    const inHead = identsOf(KB[R]);
    for (const p of ea.pubs) {
      const id = identOf(p);
      if (!id || (main && leaves.has(R + '\u0000' + id))) continue;
      if (inHead.indexOf(id) < 0) {
        const why = mayLeave(R, id);
        if (why) { if (main) { leaves.add(R + '\u0000' + id); repairs.push('repair: key ' + short(id) + ' out of row ' + R + ' (' + why + ')'); } }
        else never('attest-keys.json ' + R + ' key ' + short(id) + ': leaves its row' + (mem.stamped.has(id) ? ' (it went live: a retire stamp in history)' : '') + ' -- rows and keys only come in; ' + OUT_NOTE + (main ? outHint(R, id) : ''));
        continue;
      }
      let held = null;
      try { held = A.keyHoldReason(R, ea, p, { channel: null, nowMs: now }); } catch (e) { held = null; }   // (the job's function: caught)
      if (held === 'revoked') {
        const rv = readerMs(((isObj(ea.pubInfo) && isObj(ea.pubInfo[p])) ? ea.pubInfo[p] : {}).revokedAt);
        const eb = KB[R], ok = eb.pubs.filter((q) => identOf(q) === id).every((q) => { const v = readerMs(((isObj(eb.pubInfo) && isObj(eb.pubInfo[q])) ? eb.pubInfo[q] : {}).revokedAt); return v !== null && v <= rv; });
        if (!ok) never('attest-keys.json ' + R + ' key ' + short(id) + ': its revoke in force (' + (typeof ea.pubInfo[p].revokedAt === 'string' ? ea.pubInfo[p].revokedAt : jshow(ea.pubInfo[p].revokedAt)) + ') is moved later or taken off -- a revoke in force only ever moves earlier');
      }
    }
    // (sealed, a boolean in a base row that passes the self-check, keeps its value)
    const eb = KB[R];
    if (isObj(eb) && typeof ea.sealed === 'boolean' && !bad.has(R) && eb.sealed !== ea.sealed) never('attest-keys.json ' + R + ': sealed ' + ea.sealed + ' -> ' + J(eb.sealed));
  }
  };
  structural(KA, baseRowBad, true);
  if (KR) { const rawBad = new Set(); for (const f of rawFind) for (const u of f.units) if (u.startsWith('row:')) rawBad.add(u.slice(4)); structural(KR, rawBad, false); }
  // ---- outcomes of the changed rows ----
  const cells = [];
  if (!headWhy) for (const R of changed) if (claimable(R)) cells.push(...rowCells(A, R, KA[R], KB[R], rowHomes.get(R)));
  const kLines = keyLines(cells);
  // ---- never: no new rejection ----
  // (a record signed by the dev key is never a player's: on the production board it is rejected by design, dev-key-on-prod;
  //   the dev keys are the dev row's by home -- a package key moved into the dev row past the check is still a package key)
  const devIds = new Set(identsOf(KA.dev).concat(identsOf(KB.dev)).filter((id) => !mem.homes.has(id) || mem.homes.get(id).has('dev')));
  for (const c of cells) {
    const at = [...new Set(c.before.map((x) => x[0]).concat(c.after.map((x) => x[0])))];
    const boards = devIds.has(c.id) ? [['test', testOf]] : [['production', prodOf], ['test', testOf]];
    let named = false;
    if (c.id !== OTHER && !leaves.has(c.R + '\u0000' + c.id)) for (const t of at) {
      const o1 = lookup(c.before, t), o2 = lookup(c.after, t);
      for (const [board, f] of boards) {
        if (f(o2) === 'reject' && f(o1) !== 'reject') { never('attest-keys.json ' + c.R + ' key ' + short(c.id) + (c.was ? ' (was in this row)' : '') + ' ' + c.lane + ': ' + o1 + ' -> ' + o2 + ' on the ' + board + ' board -- a record that waited or settled would be rejected' + (/bad-sig/.test(o2) ? ' and flagged' : '') + '; a key registered by mistake is revoked (and the right one added) in the same push' + outHint(c.R, c.id)); named = true; break; }
      }
      if (named) break;
    }
    if (devIds.has(c.id) && c.after.some(([, o]) => prodOf(o) === 'settle') && !c.before.some(([, o]) => prodOf(o) === 'settle')) never('attest-keys.json ' + c.R + ': the dev key (its private half is public) would settle on the production board');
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
        // (the log as written, entry for entry: an entry the reader would drop is a change too)
        // (the forms each base entry may have in the head: as written; in the repair of entries tools/rules-cfg.js writes back
        //   otherwise, such an entry may also be what it writes back, or the entry as the last good version has it)
        const lgLog = (() => { const g = mem.lastGood[RULES_FILE]; if (!rulesBack || !g) return []; try { const o = JSON.parse(g.text); return Array.isArray(o.log) ? o.log : []; } catch (e) { return []; } })();
        const forms = rawLog(ra).map((x, i) => (rulesBack && canon(x) !== canon(rulesBack[i]) ? [canon(x), canon(rulesBack[i])].concat(lgLog.filter((y) => isObj(y) && isObj(x) && y.rev === x.rev).map(canon)) : [canon(x)]));
        const logOk = (list, fs_) => list.length === fs_.length && list.every((x, i) => fs_[i].indexOf(canon(x)) >= 0);
        if (rb.rev === ra.rev && !logOk(rawLog(rb), forms)) red('the log changed at revision ' + ra.rev + ' -- the log is the base\'s, entry for entry' + (rulesBack ? ' (only its entries tools/rules-cfg.js writes back otherwise may change, to what it writes back)' : ''));
        if (rb.rev === ra.rev + 1) {
          const first = rb.log[0], firstRaw = rawLog(rb)[0], want = forms.slice(0, ctx.RC.LOG_CAP - 1);
          const u = first && first.until !== undefined ? isoMs(first.until) : null;
          if (!first || !isObj(firstRaw) || Object.keys(firstRaw).some((k) => ['rev', 'vals', 'until'].indexOf(k) < 0) || first.rev !== ra.rev || J(first.vals) !== J(ra.vals) || u === null || u > now + HOUR || !logOk(rawLog(rb).slice(1), want)) red('the log of revision ' + rb.rev + ' is not the base\'s current numbers (until an ISO time, not after the push + 1 h) in front of the base\'s log');
        }
      }
    }
    const newNames = [...unknownNames(rb.raw, ctx.PP.CFG_KEYS)].filter((x) => !unknownNames(ra0.raw, ctx.PP.CFG_KEYS).has(x));
    if (newNames.length) red('names this tree\'s reader does not know: ' + newNames.join(', ') + ' (an old tool\'s set would drop them)');
  }
  // ---- the tier ----
  const memHits = skippedHits(mem, changed, KA, KB);
  effects.push(...repairs, ...memHits.map((h) => h.effect), ...kLines.concat(rLines).sort());
  relative.push(...memHits.map((h) => h.screen));
  // the raw changes, with their values (what a digest shows when the effect lines say nothing)
  rawPaths.push(...rawLines(KEYS_FILE, kbText, kh), ...rawLines(RULES_FILE, rbText, rh));
  // relative to now (not in the digest): !! = worse right now (accepted -> not accepted / another elp / unsealed), or held
  //   from within 6 days
  const nowWorse = new Map();
  for (const c of cells) {
    if (c.id === OTHER) continue;
    const o1 = lookup(c.before, now), o2 = lookup(c.after, now);
    if (!worseNow(o1, o2)) continue;
    const k = c.R + ' ' + short(c.id) + (c.was ? ' (was in this row)' : '') + '\u0000' + o1 + ' => ' + o2;
    if (!nowWorse.has(k)) nowWorse.set(k, []);
    nowWorse.get(k).push(c.lane);
  }
  for (const [k, lanes] of nowWorse) { const [who, d] = k.split('\u0000'); relative.push('!! key ' + who + ' ' + lanes.join(',') + ': ' + d + ' right now'); }
  // !! = taken longer: the instant a cell stops being accepted comes later than before (a stamp taken off or moved later, a
  //   revoke not in force moved later, a keepUntil); or taken far: accepted more than 30 days past its retire stamp and grace.
  //   The screen says until when -- a rollback or a second branch has its reasons, a slip of a date does not
  const endStr = (e) => (e === Infinity ? 'no end' : new Date(e).toISOString());
  const longer = new Map();
  for (const c of cells) {
    if (c.id === OTHER || segStr(c.before) === segStr(c.after)) continue;
    const e1 = acceptEnd(c.before), e2 = acceptEnd(c.after);
    const p = isObj(KB[c.R]) && Array.isArray(KB[c.R].pubs) ? KB[c.R].pubs.find((q) => identOf(q) === c.id) : undefined;
    const rt = p === undefined ? null : readerMs(infOf(KB[c.R], p).retiredAt);
    const isLonger = e1 !== null && e2 !== null && e2 > e1, far = e2 !== null && rt !== null && e2 > rt + A.KEY_RETIRE_GRACE_MS + 30 * DAY + 1;
    if (!isLonger && !far) continue;
    const d = (isLonger ? 'taken longer -- accepted until ' + endStr(e2) + ' (before: until ' + endStr(e1) + ')' : 'taken until ' + endStr(e2))
      + (far ? ', ' + (e2 === Infinity ? 'with no end' : Math.round((e2 - 1 - rt - A.KEY_RETIRE_GRACE_MS) / DAY) + ' days') + ' past its retire stamp and grace' : '');
    const k = c.R + ' ' + short(c.id) + (c.was ? ' (was in this row)' : '') + '\u0000' + d;
    if (!longer.has(k)) longer.set(k, []);
    longer.get(k).push(c.lane);
  }
  for (const [k, lanes] of longer) { const [who, d] = k.split('\u0000'); relative.push('!! key ' + who + ' ' + lanes.join(',') + ': ' + d); }
  // a base row that came in with a keepUntil and no retire stamp (the reader skips it; the self-check refuses it): the stamp
  //   this push puts on makes it take effect
  for (const R of changed) {
    const a = KA[R], b = KB[R];
    if (!isObj(a) || !isObj(b) || !Array.isArray(b.pubs)) continue;
    for (const p of b.pubs) { const x = infOf(a, p), y = infOf(b, p); if (x.keepUntil !== undefined && x.retiredAt === undefined && y.retiredAt !== undefined && canon(x.keepUntil) === canon(y.keepUntil)) relative.push('!! repair of row ' + R + ': this push makes the base\'s keepUntil of key ' + short(p) + ' (' + jshow(y.keepUntil) + ') take effect'); }
  }
  // a new ea row below the highest elp registered: under which rules its endless runs settle
  const hi = elpHigh(KA);
  for (const R of changed) {
    if (R in KA || !isObj(KB[R]) || !Array.isArray(KB[R].pubs) || hi === null) continue;
    const lo = Math.min(...KB[R].pubs.map((p) => infOf(KB[R], p)).filter((i) => i.ch === 'ea' && Number.isInteger(i.elp)).map((i) => i.elp));
    if (lo < hi) relative.push('!! new row ' + R + ': its endless runs settle under rules version ' + lo + ', the highest registered is ' + hi + ' (a hotfix of an older release line; otherwise its label is wrong)');
  }
  for (const c of cells) {
    if (segStr(c.before) === segStr(c.after)) continue;
    for (const [s, o] of c.after.slice(1)) {
      if (c.before.some(([s2, o2]) => s2 === s && o2 === o)) continue;
      const d = s - now, fresh = /^pending/.test(o) && /^accept/.test(lookup(c.after, s - 1)) && d < 6 * DAY;
      relative.push((fresh ? '!! ' : '   ') + 'key ' + c.R + ' ' + short(c.id) + ' ' + c.lane + ': ' + o + (d <= 0 ? ' already since ' + new Date(s).toISOString() : ' starts in ' + (d < HOUR ? Math.ceil(d / 60000) + ' min' : d < 2 * DAY ? (d / HOUR).toFixed(1) + ' h' : (d / DAY).toFixed(1) + ' days')));
    }
  }
  // a new row with one key: the build's records signed by any other key are rejected from now on (no row: they wait)
  for (const R of changed) if (R !== 'dev' && !(R in KA) && isObj(KB[R]) && Array.isArray(KB[R].pubs) && new Set(identsOf(KB[R])).size === 1) notes.push(oneKeyNote(R));
  const dedupe = (xs) => [...new Set(xs)];
  res.relative = dedupe(relative);
  if (errors.length) { const u = [...new Set(errors)]; errors.length = 0; errors.push(...u); }
  if (errors.length) { res.tier = 'never'; if (errors.some((e) => !between.has(e))) errors.push(NEVER_NOTE); return finishTrailers(res, root, base, opts, null); }
  // routine: one shape per changed row, the remote numbers untouched, nothing else changed, and the outcomes exactly those
  //   of the base with only that change
  const shapes = routineShapes(ctx, KA, KB, changed, mem, now, rh === rbText && !repairs.length && (!parsed || canon(Object.assign({}, ja, { keys: null })) === canon(Object.assign({}, jh, { keys: null }))));
  if (memHits.length) notes.push('not routine: it touches what memory left out (' + memHits.length + ' line' + (memHits.length === 1 ? '' : 's') + ' "memory:" below)');
  else if (shapes.ok) {
    const lock = effectLock(A, cells, shapes.of, KA, KB, now, rowHomes);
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
  // a passive key (one the shape does not add or stamp) carries ch / elp only: a field with no effect of its own (keepUntil
  //   with no stamp, a revokedAt the reader does not reach) must not ride along into an outcome a routine push makes
  const passive = (i) => Object.keys(i).every((f) => f === 'ch' || f === 'elp');
  const hi = elpHigh(KA);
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
        // (an elp below the highest registered: its endless runs settle under the older rules -- a hotfix of an older release
        //   line does that on purpose, a slip of the label by mistake: someone looks)
        if (i.ch === 'ea' && Number.isInteger(i.elp) && hi !== null && i.elp < hi) return fail('key ' + short(p) + ': elp ' + i.elp + ' is below the highest registered elp ' + hi + ' (its endless runs settle under the older rules)');
      }
      of.set(R, { shape: 'new row', keys: b.pubs.map(identOf), ref: { pubs: b.pubs.slice(), sealed: true, pubInfo: b.pubs.reduce((m, p) => (m[p] = Object.assign({ ch: inf(b, p).ch }, inf(b, p).elp === undefined ? {} : { elp: inf(b, p).elp }), m), {}) } });
      list.push('new row ' + R);
      continue;
    }
    const diff = new Set(Object.keys(a).concat(Object.keys(b)).filter((f) => canon(a[f]) !== canon(b[f])));
    if (diff.size === 1 && diff.has('at')) { of.set(R, { shape: 'at', keys: [], ref: JSON.parse(J(a)) }); list.push('at ' + R); continue; }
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
      if (!a.pubs.every((p) => passive(inf(a, p)))) return fail('a key added to a row whose keys carry more than ch / elp');
      if (!a.pubs.every((p) => inf(a, p).ch === ch0 && inf(a, p).elp === elp0)) return fail('a key added to a row whose keys differ in ch / elp');
      for (const p of added) {
        const id = identOf(p), i = inf(b, p);
        if (!id || mem.ids.has(id) || identsOf(a).indexOf(id) >= 0) return fail('key ' + short(p) + ' seen before');
        if (!noStamp(i)) return fail('key ' + short(p) + ' carries a stamp');
        if (i.ch !== ch0 || i.elp !== elp0) return fail('key ' + short(p) + ': another ch / elp than its row');
      }
      const ref = JSON.parse(J(a));
      if (!isObj(ref.pubInfo)) ref.pubInfo = {};
      for (const p of added) { ref.pubs.push(p); ref.pubInfo[p] = Object.assign({ ch: ch0 }, elp0 === undefined ? {} : { elp: elp0 }); }
      of.set(R, { shape: 'key added', keys: added.map(identOf), ref }); list.push('key added ' + R);
      continue;
    }
    if (diff.size === 1 && diff.has('pubInfo') && isObj(a.pubInfo) && isObj(b.pubInfo) && canon(Object.keys(a.pubInfo).sort()) === canon(Object.keys(b.pubInfo).sort())) {   // S3 retire stamp
      const stamped = [], ref = JSON.parse(J(a));
      for (const p of Object.keys(b.pubInfo)) {
        const x = inf(a, p), y = inf(b, p);
        if (canon(x) === canon(y)) continue;
        const y2 = Object.assign({}, y); delete y2.retiredAt;
        if (x.retiredAt !== undefined || y.retiredAt === undefined || canon(x) !== canon(y2)) return fail('key ' + short(p) + ': not only a retire stamp put on');
        if (!passive(x)) return fail('key ' + short(p) + ': the base carries ' + Object.keys(x).filter((f) => f !== 'ch' && f !== 'elp').join(', ') + ' (a routine stamp is for a key with ch / elp alone)');
        const id = identOf(p);
        if (!id || (mem.stamped.get(id) || new Set()).has(R)) return fail('key ' + short(p) + ' was stamped in this row before');
        const rt = isoMs(y.retiredAt);
        if (rt === null || rt < now - DAY || rt > now + HOUR) return fail('key ' + short(p) + ': the stamp is not within push - 24 h .. push + 1 h');
        const succ = Object.keys(KB).some((S) => S !== R && buildName(S) && Number(S) > Number(R) && isObj(KB[S]) && KB[S].sealed === true && Array.isArray(KB[S].pubs)
          && KB[S].pubs.some((q) => inf(KB[S], q).ch === y.ch) && KB[S].pubs.every((q) => inf(KB[S], q).retiredAt === undefined && inf(KB[S], q).revokedAt === undefined));
        if (!succ) return fail('key ' + short(p) + ': no successor of channel ' + y.ch + ' in the head (a larger build, sealed, no key stamped or revoked)');
        ref.pubInfo[p] = Object.assign({ ch: x.ch }, x.elp === undefined ? {} : { elp: x.elp }, { retiredAt: y.retiredAt });
        stamped.push({ id, rt, ch: y.ch });
      }
      of.set(R, { shape: 'retire stamp', keys: stamped.map((s) => s.id), stamped, ref }); list.push('retire stamp ' + R);
      continue;
    }
    return fail('not one of the routine shapes (' + [...diff].join(', ') + ' changed)');
  }
  return { ok: true, of, list };
}
// the second lock: the outcomes of each changed row are EXACTLY those of the base with only its shape's change (the reference
//   the shape is built from its own parameters -- row, keys, ch / elp, stamp time -- not copied from the head), every key of
//   the row and of its history, every reading, every threshold; and that change is the routine one: added keys pending /
//   rejected -> accepted (sealed) or pending; a new row's other keys pending -> rejected; a stamped key accepted exactly
//   until stamp + grace, then pending(key-retired), on its own channel, from push + 6 days at the earliest. -> [why]
function effectLock(A, cells, of, KA, KB, now, rowHomes) {
  const out = [];
  const one = (segs) => (segs.length === 1 ? segs[0][1] : null);
  for (const [R, s] of of) {
    const a = KA[R], b = KB[R];
    const cands = rowThresholds(A, [a, b, s.ref]);
    const ids = [...new Set(identsOf(a).concat(identsOf(b)).concat(identsOf(s.ref)).concat(rowHomes.get(R) || []))].concat([OTHER]);
    const stamped = new Map((s.stamped || []).map((x) => [x.id, x]));
    for (const id of ids) for (const lane of LANES) {
      const ln = laneName(lane);
      const bs = segsOf(A, R, a, id, lane, cands), hs = segsOf(A, R, b, id, lane, cands), rs = segsOf(A, R, s.ref, id, lane, cands);
      const who = R + ' ' + (id === OTHER ? OTHER : short(id)) + ' ' + ln;
      if (segStr(hs) !== segStr(rs)) { out.push(who + ': ' + segStr(hs) + ', the base with only the ' + s.shape + ' gives ' + segStr(rs)); continue; }
      let fine;
      if (id === OTHER) fine = segStr(bs) === segStr(rs) || (s.shape === 'new row' && segStr(bs) === 'pending(unknown-key)' && segStr(rs) === 'reject(bad-sig)');
      else if ((s.shape === 'new row' || s.shape === 'key added') && s.keys.indexOf(id) >= 0) fine = one(bs) !== null && !/^accept/.test(one(bs)) && one(rs) !== null && /^accept\(sealed|^pending/.test(one(rs));
      else if (stamped.has(id)) {
        const st = stamped.get(id), b0 = one(bs);
        fine = b0 !== null && /^accept/.test(b0) ? (rs.length === 2 && rs[0][1] === b0 && rs[1][1] === 'pending(key-retired)' && rs[1][0] === st.rt + A.KEY_RETIRE_GRACE_MS + 1 && rs[1][0] >= now + 6 * DAY) : segStr(bs) === segStr(rs);
        if (ln === st.ch && !(b0 !== null && /^accept/.test(b0))) { fine = false; out.push(R + ' ' + short(id) + ': the stamp does not retire it on its channel ' + st.ch); continue; }
      } else fine = segStr(bs) === segStr(rs);
      if (!fine) out.push(who + ': ' + segStr(bs) + ' => ' + segStr(rs));
    }
  }
  return out;
}

function cliRun(argv, io) {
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
  if (r.rawPaths.length && r.tier !== 'routine') { out.log('raw changes (the files as written, before -> after):'); for (const l of r.rawPaths) out.log('  ' + l); }
  for (const e of r.errors) out.log('BAD  ' + e);
  if (r.needs.length) out.log('Data-check-allow: ' + r.needs[0] + '\n  (to approve: put that line in the trailer block -- the last paragraph -- of a commit of this push)');
  out.log(r.errors.length ? 'data-check: ' + r.errors.length + ' finding(s) -- the data is not pushed / not kept as is' : r.tier === 'self-check' ? 'data-check: ok (self-check only, nothing compared)' : 'data-check: ok (' + r.tier + ')');
  return r.errors.length ? 1 : 0;
}

// Every reading in UTC, whatever the machine's zone (O1247, coordinator 12-09 14:48): the job settles on GitHub, the
//   GitLab fallback and Cloud Run, all in UTC with no TZ set, and its readers read a time written without a zone in the
//   process's zone (attest isoMs: Date.parse(String(v)) -- a bare 7 is midnight of 2001-07-01 there). Only a file that
//   came in past the check carries such a time (the self-check takes YYYY-MM-DDTHH:MM:SSZ alone; main's 96 versions:
//   none), but then the same push gave another effect line and digest on a UTC+8 machine than on the job's. So the
//   command and each exported function run in UTC: TZ=UTC set in this process for the call (node applies a TZ set at run
//   time, Windows and Linux, tried 12-09), and the caller's zone put back after it -- on Windows deleting TZ leaves the
//   process in the last zone set, so the zone it had (Intl's name for it) is written back when deleting does not bring it
//   back. If setting TZ changes nothing the call throws: could not check (exit 2), never an answer in another zone.
//   Not chosen: a UTC child process per call (the tests make thousands of calls) and refusing when the process is not in
//   UTC (every caller would have to remember TZ=UTC -- the gate, data-check.yml, the push tool's dry run, the tests).
//   "In UTC already" is TZ=UTC itself (a call inside a call; the job's runners set no TZ, so they switch too), never a
//   reading that happens to match: a zone at +0 on one day is not UTC on another (Atlantic/Azores is +0 in July and -1
//   in January). The readings checked after setting TZ, and compared to put the caller's zone back, are a January and a
//   July instant. test/data-check-zone.js holds both entries in five zones, in summer and in winter.
const UTC_PROBES = [['2001-01-01T00:00:00', Date.UTC(2001, 0, 1)], ['2001-07-01T00:00:00', Date.UTC(2001, 6, 1)]];
const readsUtc = () => UTC_PROBES.every(([s, ms]) => Date.parse(s) === ms);
const readings = () => UTC_PROBES.map(([s]) => Date.parse(s)).join();
function utc(fn) {
  return function utcCall(...args) {
    if (process.env.TZ === 'UTC' && readsUtc()) return fn.apply(this, args);   // in UTC already (or inside a call)
    const had = Object.prototype.hasOwnProperty.call(process.env, 'TZ'), was = process.env.TZ, before = readings();
    let zone; try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { zone = undefined; }
    const putBack = () => {
      if (had) process.env.TZ = was; else delete process.env.TZ;
      if (readings() !== before && zone) process.env.TZ = zone;
    };
    process.env.TZ = 'UTC';
    if (!readsUtc()) { putBack(); throw new Error('could not read times in UTC: TZ=UTC set in this process changed nothing (node ' + process.version + ') -- run it with TZ=UTC'); }
    try { return fn.apply(this, args); } finally { putBack(); }
  };
}
function cli(argv, io) {
  const out = io || { log: (s) => console.log(s), err: (s) => console.error(s) };
  try { return utc(cliRun)(argv, out); } catch (e) { out.err('data-check: could not check -- ' + (e && e.message ? e.message.split('\n')[0] : e)); return 2; }
}

module.exports = { dupKeys, dupFindings, jtext, canon, jobReadFails, jobReadsSomewhere, jobReadPart, keysAbs, keysNotes, identOf, outcomeAt, rowCells, keyLines, rulesEff, rulesLines, rulesAbs, rawLines, unknownNames, memory, side, codeOfCommit,
  trailersOf, check, cli, writesBackNote, routineShapes, effectLock, worseNow, ELP_FROM, ISO, FAR, TAG, OTHER, NEVER_NOTE };
for (const k of Object.keys(module.exports)) if (typeof module.exports[k] === 'function' && k !== 'cli') module.exports[k] = utc(module.exports[k]);

if (require.main === module) process.exit(cli(process.argv.slice(2)));
