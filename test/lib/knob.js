'use strict';
// O1247 (2026-12-10, coordinator 00:45 three + 00:50 two): a remote number (knob) added or taken out the way the job's own
//   code does it, built from a tree's own source -- never a hard-written list of names, so the tests run on a tree of four
//   names and on one of fourteen alike:
//   addNames(files, names, 'fill')   the names appended to CFG_KEYS (never inserted or reordered), each with its default in
//                                    DEFAULTS; the reader takes a file that lacks them (a missing one reads as DEFAULTS[k]),
//                                    the names before stay required (a file of the names it had keeps reading)
//   addNames(files, names, 'strict') the same, but a file that lacks one of them is unusable to the reader (the job itself
//                                    could not read the live file: never a way)
//   dropLast(files)                  the last name taken out of CFG_KEYS and of tools/rules-cfg.js's ARGS
//   files = { 'points-plan.js': text, 'tools/rules-cfg.js': text, ... } -> the same with those two changed. A tree whose
//   anchors moved throws "knob: cannot build" -- a test that needs the knob then fails with that, it does not pass.
const J = JSON.stringify;
function one(s, re, what) {
  const m = s.match(re);
  if (!m || s.split(m[0]).length !== 2) throw new Error('knob: cannot build on this tree -- ' + what + ' not found once');
  return m;
}
function namesOf(pp) {
  const m = one(pp, /const CFG_KEYS = Object\.freeze\(\[([^\]]*)\]\);/, 'const CFG_KEYS = Object.freeze([...]);');
  return m[1].split(',').map((x) => x.trim().replace(/^'([A-Z0-9_]+)'$/, '$1')).filter(Boolean);
}
const setNames = (pp, names) => { const m = one(pp, /const CFG_KEYS = Object\.freeze\(\[([^\]]*)\]\);/, 'CFG_KEYS'); return pp.replace(m[0], () => 'const CFG_KEYS = Object.freeze([' + names.map((n) => "'" + n + "'").join(', ') + ']);'); };
function addNames(files, names, how, def) {
  if (how !== 'fill' && how !== 'strict') throw new Error('knob: fill or strict');
  const o = Object.assign({}, files);
  let pp = o['points-plan.js'];
  const before = namesOf(pp);
  for (const n of names) if (before.indexOf(n) >= 0) throw new Error('knob: ' + n + ' is a name already');
  pp = setNames(pp, before.concat(names));
  const d = one(pp, /const DEFAULTS = Object\.freeze\(Object\.assign\(\{\}, DEFAULTS_0, \{/, 'const DEFAULTS = Object.freeze(Object.assign({}, DEFAULTS_0, {');
  pp = pp.replace(d[0], () => d[0] + ' ' + names.map((n) => n + ': ' + (def === undefined ? 1 : def) + ',').join(' '));
  const f = one(pp, /function rulesCfgOf\(o\) \{/, 'function rulesCfgOf(o) {');
  const vals = "o && typeof o === 'object' && o.vals && typeof o.vals === 'object' && !Array.isArray(o.vals)";
  pp = pp.replace(f[0], () => f[0] + (how === 'fill'
    ? '\n    if (' + vals + ') { const f = {}; for (const k of ' + J(names) + ') if (o.vals[k] === undefined) f[k] = DEFAULTS[k]; if (Object.keys(f).length) o = Object.assign({}, o, { vals: Object.assign({}, o.vals, f) }); }   // (knob: a file without the new names reads them as their defaults)'
    : '\n    if (' + vals + ' && ' + J(names) + '.some((k) => o.vals[k] === undefined)) return null;   // (knob, strict: a file without the new names is not usable)'));
  o['points-plan.js'] = pp;
  let rc = o['tools/rules-cfg.js'];
  const a = one(rc, /const ARGS = \{([^}]*)\};/, 'const ARGS = { ... };');
  rc = rc.replace(a[0], () => 'const ARGS = {' + a[1].replace(/\s+$/, '') + names.map((n) => ", '" + n.toLowerCase().replace(/_/g, '-') + "': '" + n + "'").join('') + ' };');
  o['tools/rules-cfg.js'] = rc;
  return o;
}
function dropLast(files) {
  const o = Object.assign({}, files);
  const names = namesOf(o['points-plan.js']);
  if (names.length < 2) throw new Error('knob: one name left');
  const last = names[names.length - 1];
  o['points-plan.js'] = setNames(o['points-plan.js'], names.slice(0, -1));
  const a = one(o['tools/rules-cfg.js'], new RegExp(",\\s*'[a-z0-9-]+': '" + last + "'"), 'the ARGS entry of ' + last);
  o['tools/rules-cfg.js'] = o['tools/rules-cfg.js'].replace(a[0], '');
  return { files: o, name: last };
}
module.exports = { addNames, dropLast, namesOf };
