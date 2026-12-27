#!/usr/bin/env node
'use strict';
// ============================================================
// tools/reissue-plan.js -- the offline dry run of the one-shot reissue list (cloud workbench W397, 2026-11-29)
// ============================================================
// Prints what validate.js would do for each entry of lists/reissue.json (REISSUE_FILE, loadReissue), from the public files alone --
//   no publisher key, no salt, nothing written, no request sent:
//   - the XP layers and the XP they pay at boost x1.0 and at the highest boost (level x1.3 + supporter pack = x1.4): the job
//     pays at the account's own boost on the run it applies the entry (his level is not in the public state);
//   - the ladder target (classic, or casual one-player; packed key, tie part 0) -- written only if his row on Steam is below it (KeepBest, read then);
//   - what the public state says today about the entry's run: the layer this job credited (endless-solo.json runs[run].max,
//     final / a gap settle), the deepest layer the seed-cap auditor saw for this account on that seed (seedcap.json chain), and
//     whether the entry is done already (endless-solo.json rx).
//   - the entries the job would skip as malformed, by name (on stderr; exit 1)
// Usage: node tools/reissue-plan.js [--list=lists/reissue.json] [--solo=endless-solo.json] [--seedcap=seedcap.json] [--channel=ea] [--json]
//   (paths relative to the working directory; default = the files beside the code)
// ============================================================
const fs = require('fs');
const path = require('path');
for (const k of ['PT_MODE', 'APPLY_MMR']) delete process.env[k];
const v = require('../validate.js');

const ROOT = path.join(__dirname, '..');
const arg = (name, dflt) => { const a = process.argv.find((x) => x.startsWith('--' + name + '=')); return a ? a.slice(name.length + 3) : dflt; };
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; } };

// pure: the plan rows (exported for test/reissue-list.js)
function planRows(list, raw, solo, seedcap) {
  const runs = (solo && solo.runs) || {}, rx = (solo && solo.rx) || {}, chain = (seedcap && seedcap.chain) || {};
  const hi = v.xpBoostMult(1 << 30, true);   // the top level band + the supporter pack (x1.4)
  return list.entries.map((e) => {
    const r = (raw && raw.entries && raw.entries[e.id]) || {};
    const run = r.run ? runs[r.run] : null;
    const seed = r.run ? String(r.run).split('|').pop() : null;
    const pc = r.run && String(r.run).charAt(0) === 'T' ? 2 : 1;
    const ch = seed ? chain[e.pid + ':' + pc + ':' + seed] : null;
    return {
      id: e.id, pid: e.pid.slice(0, 8),
      xp: e.xp ? { layers: e.xp[1] - e.xp[0], from: e.xp[0], to: e.xp[1], at1: v.reissueXpGain(e.xp, 1), atMax: v.reissueXpGain(e.xp, hi) } : null,
      board: e.board ? { name: e.board, depth: e.depth, packed: v.reissuePacked(e.board, e.depth), team: (e.team || []).map((p) => p.slice(0, 8)) } : null,
      run: r.run ? { max: run ? run.max | 0 : null, final: run ? !!run.final : null, gap: !!(run && run.gapT != null), reached: ch ? ch.d | 0 : null } : null,
      done: rx[e.id] || null,
    };
  });
}

// the ids of the file the job does not read (malformed: loadReissue skips them in silence)
function skippedOf(raw, list) { const got = new Set(((list && list.entries) || []).map((e) => e.id)); return Object.keys((raw && raw.entries) || {}).filter((id) => !got.has(id)); }

function main() {
  const listFile = path.resolve(arg('list', path.join(ROOT, 'lists', 'reissue.json')));
  const channel = arg('channel', 'ea');
  const raw = readJson(listFile);
  const list = v.loadReissue(listFile, channel, Date.now());
  if (!list) { console.log('reissue-plan: ' + listFile + ' has no entry this job would read (absent, malformed, past until, or not channel ' + channel + ')'); return 0; }
  const skipped = skippedOf(raw, list);
  if (skipped.length) console.error('reissue-plan: ' + skipped.length + ' entr' + (skipped.length === 1 ? 'y' : 'ies') + ' the job would SKIP as malformed: ' + skipped.join(', '));
  const solo = readJson(path.resolve(arg('solo', path.join(ROOT, 'endless-solo.json'))));
  const sc = readJson(path.resolve(arg('seedcap', path.join(ROOT, 'seedcap.json'))));
  const rows = planRows(list, raw, solo, sc);
  if (process.argv.includes('--json')) { console.log(JSON.stringify(rows, null, 1)); return skipped.length ? 1 : 0; }
  console.log('reissue-plan (dry run, nothing written): ' + rows.length + ' entr' + (rows.length === 1 ? 'y' : 'ies') + ' of ' + path.basename(listFile) + ', until ' + new Date(list.until).toISOString() + ', channel ' + channel);
  let t1 = 0, tMax = 0;
  for (const x of rows) {
    const parts = [x.id + ' ' + x.pid];
    if (x.xp) { parts.push('xp layers ' + x.xp.from + '->' + x.xp.to + ' (' + x.xp.layers + ') = +' + x.xp.at1 + ' at x1.0 .. +' + x.xp.atMax + ' at x1.4'); t1 += x.xp.at1; tMax += x.xp.atMax; }
    else parts.push('no xp');
    parts.push(x.board ? x.board.name + ' -> depth ' + x.board.depth + ' (key ' + x.board.packed + (x.board.team.length ? ', team ' + x.board.team.join('+') : '') + '; only if his row is below)' : 'no ladder');
    if (x.run) parts.push('state now: credited ' + x.run.max + (x.run.final ? ' final' : '') + (x.run.gap ? ' gap-settled' : '') + ', reached ' + (x.run.reached == null ? '?' : x.run.reached));
    parts.push(x.done ? 'DONE ' + new Date(x.done.t).toISOString() + ' (+' + x.done.xp + ' xp, ladder ' + (x.done.b || '-') + ')' : 'open');
    console.log('  ' + parts.join(' | '));
  }
  console.log('  total xp: +' + t1 + ' at x1.0 .. +' + tMax + ' at x1.4');
  return skipped.length ? 1 : 0;
}

module.exports = { planRows, skippedOf };
if (require.main === module) process.exit(main());
