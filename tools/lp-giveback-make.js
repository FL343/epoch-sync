#!/usr/bin/env node
'use strict';
// ============================================================
// tools/lp-giveback-make.js -- the local sheets of the points give-back (O1326) -> one list for lists/lp-giveback.json
// ============================================================
// The sheets stay on the operator's machine (they say why, and what the row was before and after); the list is public and holds
//   the pseudonym, the match and the points only. One sheet per cause, tab separated, UTF-8, first line = the names below (any
//   order; more columns are kept out of the list):
//     day      YYYY-MM-DD, the day the points were taken
//     cause    a short slug: td / leave / decay / ...
//     key      pid + '|' + m -- the row's one key, the same across every sheet
//     pid      the account's pseudonym, all 16 hex digits
//     m        the match key (hash_seed_type); decay rows: decay-<name>, one row per player with the season's total
//     before   his points before the points were taken
//     after    his points after it
//     owed     the points to give back = before - after (a smaller number is allowed and reported: part of it was right)
//     now      (optional) his points today: shows where he lands, and whether that is across a tier line
//     note     (optional)
// Every fault is listed and then nothing is written. Prints a table to read through (short pseudonyms) and the totals by cause.
// Usage: node tools/lp-giveback-make.js --id=<slug> --season=<n> --until=<ISO time> [--out=<file>] <sheet.tsv> [<sheet.tsv> ...]
// ============================================================
const fs = require('fs'), path = require('path');
const PP = require('../points-plan.js');
const NEED = ['day', 'cause', 'key', 'pid', 'm', 'before', 'after', 'owed'];
const TIERS = ['bronze', 'silver', 'gold', 'platinum', 'diamond', 'master', 'grandmaster'];
const MAX = 500;   // = LP_GIVEBACK.MAX of validate.js (pinned by test/lp-giveback.js)

// pure: [{ name, text }] -> { rows: [{ ...columns, src }], faults: [text], notes: [text] }
function readSheets(sheets) {
  const rows = [], faults = [], notes = [], seen = new Map();
  for (const S of sheets) {
    const L = String(S.text).replace(/^\uFEFF/, '').split(/\r?\n/).map((l, i) => [l, i + 1]).filter((x) => x[0].trim() && !/^#/.test(x[0]));
    const head = L.length ? L[0][0].split('\t').map((x) => x.trim()) : [];
    const miss = NEED.filter((c) => head.indexOf(c) < 0);
    if (miss.length) { faults.push(S.name + ': no column ' + miss.join(', ')); continue; }
    for (const [line, n] of L.slice(1)) {
      const c = line.split('\t'), r = { src: S.name + ':' + n };
      head.forEach((h, i) => { r[h] = String(c[i] == null ? '' : c[i]).trim(); });
      const bad = (w) => faults.push(r.src + ': ' + w), int = (x) => /^-?\d+$/.test(x);
      if (!/^\d{4}-\d\d-\d\d$/.test(r.day)) bad('day is not YYYY-MM-DD');
      if (!/^[a-z][a-z0-9-]{0,23}$/.test(r.cause)) bad('cause is not a short slug');
      if (!/^[0-9a-f]{16}$/.test(r.pid)) bad('pid is not 16 hex digits');
      if (!/^(-?\d{1,10}_-?\d{1,10}_\d{1,10}|decay-[a-z0-9-]{1,24})$/.test(r.m)) bad('m is neither a match key nor decay-<name>');
      if (r.key !== r.pid + '|' + r.m) bad('key is not pid|m');
      if (![r.before, r.after, r.owed].every(int)) { bad('before / after / owed are not whole numbers'); continue; }
      r.before |= 0; r.after |= 0; r.owed |= 0;
      const took = r.before - r.after;
      if (!(r.owed > 0)) bad('owed is not above 0');
      if (r.owed > took) bad('owed ' + r.owed + ' is more than was taken (' + took + ')');
      else if (r.owed < took) notes.push(r.src + ': owed ' + r.owed + ' of the ' + took + ' taken');
      if (r.owed > MAX) bad('owed is over ' + MAX);
      if (r.now != null && r.now !== '' && !int(r.now)) bad('now is not a whole number');
      r.now = (r.now != null && int(r.now)) ? r.now | 0 : null;
      if (seen.has(r.key)) bad('the same player and match as ' + seen.get(r.key)); else seen.set(r.key, r.src);
      rows.push(r);
    }
  }
  return { rows, faults, notes };
}
// pure: where each player lands, his rows added up in the list's order; -> [{ pid, from, to, cross }] for the rows with a `now`
function landings(rows) {
  const by = new Map();
  for (const r of rows) { const e = by.get(r.pid) || { pid: r.pid, from: r.now, add: 0 }; if (e.from == null) e.from = r.now; e.add += r.owed; by.set(r.pid, e); }
  return [...by.values()].filter((e) => e.from != null).map((e) => { const to = Math.min(PP.LP_MAX, e.from + e.add); return { pid: e.pid, from: e.from, to, cross: PP.lpTierIdx(e.from) !== PP.lpTierIdx(to) }; });
}
function toList(rows, o) { return { v: 1, channel: 'ea', id: o.id, season: o.season, until: o.until, rows: rows.map((r) => [r.pid, r.m, r.owed]) }; }

if (require.main === module) {
  const opt = {}, files = [];
  for (const a of process.argv.slice(2)) { const m = /^--([a-z]+)=(.*)$/.exec(a); if (m) opt[m[1]] = m[2]; else files.push(a); }
  const season = Number(opt.season), t = Date.parse(opt.until || '');
  if (!files.length || !/^[a-z0-9-]{1,32}$/.test(opt.id || '') || !/^\d+$/.test(opt.season || '') || !(t > Date.now())) { console.error('usage: node tools/lp-giveback-make.js --id=<slug> --season=<n> --until=<ISO time, ahead> [--out=<file>] <sheet.tsv> ...'); process.exit(2); }
  const R = readSheets(files.map((f) => ({ name: path.basename(f), text: fs.readFileSync(f, 'utf8') })));
  for (const r of R.rows) console.log([r.day, r.cause, r.pid.slice(0, 8), r.m, '+' + r.owed, r.before + ' -> ' + r.after].join('  '));
  for (const n of R.notes) console.log('note: ' + n);
  const land = landings(R.rows), cross = land.filter((e) => e.cross);
  for (const e of cross) console.log('ACROSS A TIER LINE: ' + e.pid.slice(0, 8) + ' ' + e.from + ' -> ' + e.to + ' (' + TIERS[PP.lpTierIdx(e.from)] + ' -> ' + TIERS[PP.lpTierIdx(e.to)] + ')');
  const sum = {}; for (const r of R.rows) { const s = sum[r.cause] = sum[r.cause] || [0, 0]; s[0]++; s[1] += r.owed; }
  console.log(R.rows.length + ' row(s), ' + new Set(R.rows.map((r) => r.pid)).size + ' player(s), +' + R.rows.reduce((a, r) => a + r.owed, 0) + '; ' + Object.keys(sum).map((c) => c + ' ' + sum[c][0] + ' / +' + sum[c][1]).join(', ')
    + '; across a tier line ' + cross.length + (R.rows.some((r) => r.now == null) ? ' of those with a "now" (' + R.rows.filter((r) => r.now == null).length + ' row(s) without one)' : ''));
  if (R.faults.length) { for (const x of R.faults) console.error('FAULT ' + x); console.error(R.faults.length + ' fault(s): nothing written'); process.exit(1); }
  const out = JSON.stringify([toList(R.rows, { id: opt.id, season, until: new Date(t).toISOString() })], null, 1) + '\n';
  if (opt.out) { fs.writeFileSync(opt.out, out); console.log('written: ' + opt.out); } else console.log(out);
}
module.exports = { readSheets, landings, toList, NEED, MAX };
