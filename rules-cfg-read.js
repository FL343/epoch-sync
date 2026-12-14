'use strict';
// ============================================================
// rules-cfg-read.js -- the one reading of rules-cfg.json (O989 / O1152, 2026-12-08)
// ============================================================
// The job (validate.js loadRulesCfg), the operator tool (tools/rules-cfg.js show / check / set) and the canary
//   (.github/workflows/canary.yml: the file the job reads now, every few hours) all read the file through this, so "not usable"
//   means one thing everywhere -- the push gate of O1247 runs tools/rules-cfg.js check too (the season coordinator 2026-12-08:
//   "the check and the job: one implementation"). Why the canary: a file the job cannot use makes every run fall back to the
//   defaults (and hold every couch match) with nothing but a warning in the run log nobody reads (the rules-season review
//   2026-12-08); the canary turns it into a failed workflow (GitHub's failure e-mail + the client repo's CI health line).
// readRulesCfg(file, PP) -> { cfg: { rev, vals }, obj: the parsed file (null when there is none / it is not JSON), bad: why the
//   job cannot use it (absent = usable) }. No file / an empty object = revision 0, the defaults. PP = points-plan.js.
// Node built-ins only (the canary checks out this file, tools/rules-cfg.js, points-plan.js and rules-cfg.json, nothing else).
// ============================================================
const fs = require('fs');
function readRulesCfg(file, PP) {
  const dflt = () => { const vals = {}; for (const k of PP.CFG_KEYS) vals[k] = PP.DEFAULTS[k]; return { rev: 0, vals }; };
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return (e && e.code === 'ENOENT') ? { cfg: dflt(), obj: null } : { cfg: dflt(), obj: null, bad: 'unreadable (' + (e && e.code) + ')' }; }
  let o;
  try { o = JSON.parse(text); } catch (e) { return { cfg: dflt(), obj: null, bad: 'not JSON' }; }
  if (o && typeof o === 'object' && !Array.isArray(o) && !Object.keys(o).length) return { cfg: dflt(), obj: o };
  const cfg = PP.rulesCfgOf(o);
  return cfg ? { cfg, obj: o } : { cfg: dflt(), obj: o, bad: 'rev or a value out of range' };
}
module.exports = { readRulesCfg };
