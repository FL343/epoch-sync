'use strict';
// O1175 (2026-12-03, with O1152 H3): every trusted board the reconcile job writes or provisions is classified for the audit -- either
// read by audit.js's foreign-writer closure or exempt there with its reason (audit.js TRUSTED_EXEMPT). The competitive endless points
// board (endless_rating_all, O825) and its season twins were never audited until this (warn only for now: RATING_WARN_ONLY).
//   [1] the scan of validate.js finds the trusted writes: `[NAME, true]` provision pairs, findOrCreateBoard(NAME, true) and
//       findOrCreateBoard(NAME) (trusted by default), resolveSeasonBoard(lr, NAME) (a season twin is created trusted); NAME an
//       identifier (or a local whose sources are pinned in DYNAMIC below, by count)
//   [2] every identifier found is audited (named in audit.js's trusted lists) or exempt (TRUSTED_EXEMPT), never both; every exempt
//       entry is still a trusted write of validate.js (no stale reason); every dynamic local is pinned by its count
//   [3] audit.js reads endless_rating_all and its _s<N> twins, warn only (a violation on that label is a warning, not a red run)
//   [M] mutations: a new `[NEW_LB, true]` provision in validate.js -> [2] red; an exemption dropped -> [2] red; the endless points
//       board taken off the audit -> [2] and [3] red; a new findOrCreateBoard(name, true) -> [2] red (the count)
// Usage: node test/audit-trusted-boards.js
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const J = JSON.stringify;

// the locals validate.js passes as a trusted board name, with what they are -- pinned by count (a new one is a new board to classify)
const DYNAMIC = Object.freeze({
  name: { n: 3, why: 'resolveSeasonBoard\'s own season twin (its base is classified), the cron pulse (ops carrier row), the cup\'s weekly boards (rotating, ops carrier rows)' },
  lbName: { n: 5, why: 'the campaign ladders campaign_endless_d<N> / campaign_story_d<N> (guard-signed records, like rfduo) and the team / classic family ladders (ENDLESS_COMP_LB_* / ENDLESS_LB_CLASSIC_*, audited)' },
  base: { n: 1, why: 'resolveSeasonBoard itself (every caller\'s base is classified)' },
  tgtName: { n: 1, why: 'O1242: the cup\'s weekly board a short family\'s rows are copied onto (the same rotating boards as under `name`: cupWeekBoardName of an audited ladder)' },
});

function scan(src) {
  const out = new Map();
  const add = (tok, where) => { if (!out.has(tok)) out.set(tok, []); out.get(tok).push(where); };
  for (const m of src.matchAll(/\[([A-Z][A-Z0-9_]*), true\]/g)) add(m[1], 'provision');
  for (const m of src.matchAll(/findOrCreateBoard\(([A-Za-z0-9_]+), true[,)]/g)) add(m[1], 'findOrCreate');
  for (const m of src.matchAll(/findOrCreateBoard\(([A-Za-z0-9_]+)\)/g)) add(m[1], 'findOrCreate (trusted by default)');
  for (const m of src.matchAll(/resolveSeasonBoard\(lr, ([A-Za-z0-9_]+)/g)) add(m[1], 'season');
  return out;
}
// the identifiers audit.js's closure reads: the bodies of trustedWant / ENDLESS_TRUSTED / ENDLESS_SEASONED / LIKE_TRUSTED / RATING_AUDITED
function audited(asrc) {
  const ids = new Set();
  for (const re of [/const trustedWant = \[([^\n]*)\];/, /const ENDLESS_TRUSTED = \[([\s\S]*?)\];/, /const ENDLESS_SEASONED = \[([\s\S]*?)\];/, /const LIKE_TRUSTED = \[([^\n]*)\];/, /const RATING_AUDITED = \[([^\n]*)\];/]) {
    const m = re.exec(asrc);
    if (m) for (const t of m[1].replace(/\/\/[^\n]*/g, '').matchAll(/\b([A-Z][A-Z0-9_]*_LB[A-Z0-9_]*)\b/g)) ids.add(t[1]);
  }
  if (/if \(XP_LB\) trustedWant\.push\(\[XP_LB, 'xp'\]\)/.test(asrc)) ids.add('XP_LB');
  return ids;
}
function exemptOf(asrc) {
  const m = /const TRUSTED_EXEMPT = Object\.freeze\(\{([\s\S]*?)\n\}\);/.exec(asrc);
  return m ? [...m[1].matchAll(/^\s*([A-Z][A-Z0-9_]*):/gm)].map((x) => x[1]) : [];
}
function check(vsrc, asrc) {
  const e = [];
  const found = scan(vsrc), aud = audited(asrc), ex = exemptOf(asrc);
  for (const [tok, where] of found) {
    if (DYNAMIC[tok]) { if (where.length !== DYNAMIC[tok].n) e.push('local ' + tok + ' passed as a trusted board ' + where.length + ' times (pinned ' + DYNAMIC[tok].n + '): classify the new one'); continue; }
    if (!/^[A-Z]/.test(tok)) { e.push('local ' + tok + ' passed as a trusted board (' + where.join(', ') + '): name it in DYNAMIC with its sources'); continue; }
    const a = aud.has(tok), x = ex.indexOf(tok) >= 0;
    if (!a && !x) e.push(tok + ' (' + [...new Set(where)].join(', ') + ') is neither audited nor exempt in audit.js');
    if (a && x) e.push(tok + ' is both audited and exempt');
  }
  for (const k of ex) if (!found.has(k)) e.push('exempt ' + k + ' is no longer a trusted write of validate.js (drop the stale reason)');
  for (const k of Object.keys(DYNAMIC)) if (!found.has(k)) e.push('dynamic ' + k + ' no longer found (re-pin DYNAMIC)');
  return { e, found, aud, ex };
}
const VSRC = fs.readFileSync(path.join(ROOT, 'validate.js'), 'utf8'), ASRC = fs.readFileSync(path.join(ROOT, 'audit.js'), 'utf8');
{
  const r = check(VSRC, ASRC);
  const named = [...r.found.keys()].filter((t) => /^[A-Z]/.test(t));
  T('[1] the scan finds the trusted writes of validate.js (' + named.length + ' boards by name + ' + Object.keys(DYNAMIC).length + ' pinned locals)', named.length >= 25 && r.found.has('ENDLESS_RATING_LB') && r.found.has('GRANT_LB') && r.found.has('LP_LB'), J(named));
  T('[2] every one is audited (' + named.filter((t) => r.aud.has(t)).length + ') or exempt with a reason (' + r.ex.length + '), never both; no stale exemption; the locals pinned', !r.e.length, J(r.e));
}
{
  const A = require(path.join(ROOT, 'audit.js'));
  const v = require(path.join(ROOT, 'validate.js'));
  T('[3] audit.js reads endless_rating_all (' + v.ENDLESS_RATING_LB + ') as "endless rating", its twins by `<name>_s<N>`, warn only',
    J(A.RATING_AUDITED) === J([[v.ENDLESS_RATING_LB, 'endless rating']]) && A.warnOnlyLabel('endless rating entry 0123 outside cron state') && A.warnOnlyLabel('endless rating_s1 entry x')
    && !A.warnOnlyLabel('points entry x') && /n\.indexOf\(ENDLESS_RATING_LB \+ '_s'\) === 0\) trustedWant\.push\(\[n, 'endless rating_s'/.test(ASRC)
    && /if \(warnOnlyLabel\(v\)\) \{ warnOnlyN\+\+;/.test(ASRC));
}
// ---- [M] mutations (on the texts) ----
{
  const red = (label, vsrc, asrc) => T('[M] ' + label, check(vsrc, asrc).e.length > 0);
  red('a new `[NEW_LB, true]` provision in validate.js', VSRC.replace('[ENDLESS_CUP_LB, true],', '[ENDLESS_CUP_LB, true], [NEW_SEASON_THING_LB, true],'), ASRC);
  red('an exemption dropped (the tiercut carrier)', VSRC, ASRC.replace(/\n  ENDLESS_TIERCUT_LB: [^\n]*/, ''));
  red('the endless points board taken off the audit', VSRC, ASRC.replace('const RATING_AUDITED = [[ENDLESS_RATING_LB, \'endless rating\']];', 'const RATING_AUDITED = [];'));
  red('a new findOrCreateBoard(name, true)', VSRC + '\nasync function x() { const name = "y"; await findOrCreateBoard(name, true); }\n', ASRC);
}
console.log(failN ? ('audit-trusted-boards: ' + failN + ' FAIL') : 'audit-trusted-boards: all ok');
process.exit(failN ? 1 : 0);
