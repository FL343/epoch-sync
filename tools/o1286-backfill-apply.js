'use strict';
// tools/o1286-backfill-apply.js -- O1286 section 4: write the backfill plan's cells (tools/o1286-backfill.js) into a live
//   endless-solo.json. Adds cells only: no points, no d / T, no other field moves. A manual change of the live state: the user nods
//   it through on its own (plan section 4), rehearsed first in the sandbox on the day's state.
// Guards: a person whose entries changed since the plan's head state (played again, settled again, anything) is skipped whole and
//   reported (the next window picks them up with a new plan); a run that is gone from the table / not settled / finished since /
//   has another d than the plan wrote is skipped and reported.
// Run twice = the second run finds every cell there and writes nothing (cut after the push = done; cut before = nothing changed,
//   run again).
// usage: node tools/o1286-backfill-apply.js <plan.json> <state at plan.head (endless-solo.json)> <live endless-solo.json> [--write]
//   without --write it only says what it would do; --write rewrites the live file in place (tmp + rename, the file's own layout).
const fs = require('fs');
const J = JSON.stringify;
// a person's fingerprint: every hist entry under their id + every team entry they are in
function finger(st, p) {
  const o = [];
  for (const k of Object.keys(st.hist || {}).sort()) if (k.slice(0, k.indexOf('|')) === p) o.push([k, st.hist[k]]);
  for (const k of Object.keys(st.elpTeam || {}).sort()) { const e = st.elpTeam[k]; if (e && Array.isArray(e.r) && e.r.includes(p)) o.push(['team:' + k, e]); }
  return J(o);
}
// applies in place on live; returns { done, already, skip: [[tag, why]], moved: [p8] }
function applyPlan(plan, head, live) {
  const moved = new Map();
  const isMoved = (p) => { if (!moved.has(p)) moved.set(p, finger(head, p) !== finger(live, p)); return moved.get(p); };
  const done = [], skip = [], already = [], movedSkip = new Set();
  for (const it of plan.items || []) {
    const tag = it.pid.slice(0, 8) + ' ' + it.fam + '#' + (it.run >>> 0);
    const h = live.hist && live.hist[it.pid + '|' + it.fam + '|' + it.season];
    // already there (an earlier --write) comes first: a rerun after a push is a no-op though the person now differs from the head by that cell
    const row = h && (it.gone ? (h.gone || []).find((g) => Array.isArray(g) && (g[0] >>> 0) === (it.run >>> 0)) : (h.runs || []).find((r) => (r[0] >>> 0) === (it.run >>> 0)));
    if (row && (it.gone ? Array.isArray(row[4]) : row.length > 13)) { already.push(tag); continue; }
    if (isMoved(it.pid)) { skip.push([tag, 'person moved since the plan']); movedSkip.add(it.pid.slice(0, 8)); continue; }
    if (!h) { skip.push([tag, 'no table']); continue; }
    if (!row) { skip.push([tag, it.gone ? 'not in gone' : 'not in the table']); continue; }
    if (it.gone) {
      if ((row[1] | 0) !== (it.d | 0)) { skip.push([tag, 'gone d ' + row[1] + ' != plan ' + it.d]); continue; }
      while (row.length < 4) row.push(0);
      row[4] = it.cell; row[5] = 0;
    } else {
      if (row[3] !== 2) { skip.push([tag, 'not settled into points (r[3]=' + row[3] + ')']); continue; }
      if (((row[7] | 0) & 1) && !it.fin) { skip.push([tag, 'finished since']); continue; }
      if ((row[4] | 0) !== (it.d | 0)) { skip.push([tag, 'd ' + row[4] + ' != plan ' + it.d]); continue; }
      while (row.length < 13) row.push(null);
      row[13] = it.cell;
    }
    done.push(tag);
  }
  return { done, already, skip, moved: [...movedSkip] };
}
module.exports = { finger, applyPlan };

if (require.main === module) {
  const [planFile, headFile, liveFile] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const WRITE = process.argv.includes('--write');
  if (!planFile || !headFile || !liveFile) { console.error('usage: node tools/o1286-backfill-apply.js <plan.json> <head endless-solo.json> <live endless-solo.json> [--write]'); process.exit(2); }
  const plan = JSON.parse(fs.readFileSync(planFile, 'utf8')), head = JSON.parse(fs.readFileSync(headFile, 'utf8'));
  const raw = fs.readFileSync(liveFile, 'utf8'), live = JSON.parse(raw);
  const r = applyPlan(plan, head, live);
  console.log('O1286 backfill apply' + (WRITE ? '' : ' (dry run)') + ': ' + r.done.length + ' cell(s) ' + (WRITE ? 'written' : 'to write') + ', ' + r.already.length + ' already there, ' + r.skip.length + ' skipped (' + r.moved.length + ' person(s) moved since the plan)');
  for (const [t, why] of r.skip) console.log('  skip ' + t + ': ' + why);
  if (WRITE && r.done.length) {
    const tmp = liveFile + '.o1286-tmp';
    fs.writeFileSync(tmp, raw.endsWith('\n') ? J(live) + '\n' : J(live)); fs.renameSync(tmp, liveFile);
    console.log('wrote ' + liveFile);
  }
}
