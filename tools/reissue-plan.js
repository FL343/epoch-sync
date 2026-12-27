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
//   - what is wrong with the list, entry by entry (listFaults; on stderr, exit 1): one the job would skip, and one it would pay in
//     part only -- it marks an entry done once whatever it could read of it, so a slip in a field's name is never made up later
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

// pure: what is wrong with a list, ['<id>: <why>', ...]. raw = the file, list = loadReissue's reading of it, refMs = the day it is
//   judged on (the until may lie at most half a year after it). Used by the dry run and by test/reissue-list.js on the shipped list.
const FIELDS = ['pid', 'xp', 'board', 'depth', 'team', 'run', 'note'], TOP = ['v', 'channel', 'until', 'about', 'entries'], UNTIL_MAX_MS = 183 * 86400000;
function listFaults(raw, list, refMs) {
  const J = JSON.stringify, out = [], ents = (raw && raw.entries) || {}, seen = {};
  for (const k of Object.keys(raw || {})) if (TOP.indexOf(k) < 0) out.push('(list): unknown field ' + k);
  if (!(Date.parse(raw && raw.until) - refMs <= UNTIL_MAX_MS)) out.push('(list): until ' + (raw && raw.until) + ' is unreadable or more than half a year away');
  for (const id of Object.keys(ents)) {
    const r = ents[id] || {}, e = list && list.entries.find((x) => x.id === id), bad = (why) => out.push(id + ': ' + why);
    for (const k of Object.keys(r)) if (FIELDS.indexOf(k) < 0) bad('unknown field ' + k);
    if (r.board == null && (r.depth != null || r.team != null)) bad('a depth or a team without a board');
    if (!e) { bad('the job skips it as malformed'); continue; }
    if (e.pid !== r.pid || J(e.xp) !== J(r.xp || null) || e.board !== (r.board || null) || e.depth !== (r.board ? r.depth : 0) || J(e.team) !== J(r.team || null)) bad('the job reads it otherwise than written: ' + J(e));
    const same = J([e.pid, e.xp, e.board, e.depth]);
    if (seen[same]) bad('the same as ' + seen[same]); else seen[same] = id;
  }
  return out;
}

function main() {
  const listFile = path.resolve(arg('list', path.join(ROOT, 'lists', 'reissue.json')));
  const channel = arg('channel', 'ea');
  const raw = readJson(listFile);
  const list = v.loadReissue(listFile, channel, Date.now());
  if (!list) {
    // nothing would be done: exit 1 too, and when the file itself is open for this channel, say what is wrong with its entries
    if (raw && raw.v === 1 && String(raw.channel || '') === channel && Date.parse(raw.until) > Date.now()) for (const f of listFaults(raw, null, Date.now())) console.error('reissue-plan: FAULT ' + f);
    console.log('reissue-plan: ' + listFile + ' has no entry this job would read (absent, malformed, past until, or not channel ' + channel + ')');
    return 1;
  }
  const faults = listFaults(raw, list, Date.now());
  for (const f of faults) console.error('reissue-plan: FAULT ' + f);
  const solo = readJson(path.resolve(arg('solo', path.join(ROOT, 'endless-solo.json'))));
  const sc = readJson(path.resolve(arg('seedcap', path.join(ROOT, 'seedcap.json'))));
  const rows = planRows(list, raw, solo, sc);
  if (process.argv.includes('--json')) { console.log(JSON.stringify(rows, null, 1)); return faults.length ? 1 : 0; }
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
  return faults.length ? 1 : 0;
}

module.exports = { planRows, listFaults };
if (require.main === module) process.exit(main());
