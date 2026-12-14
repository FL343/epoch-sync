// ============================================================
// season.js -- seasonal points ladder (2026-08-01): season clock, per-season
// board naming, lazy soft-reset seeding.
// ============================================================
// Covers: seasonAt table lookup (preseason 0 / exact boundary / between rows /
// past the last row), seasonBoardName (id 0 and 1+ shapes), softResetLp landing
// table (per-tier targets: one tier down, 60 under the line -- O786 2026-11-09; the min() guard, band
// safety of every landing target), seasonSeedLp priority (previous-season entry
// beats the display seed; absent -> the display seed, soft-reset from season 1 on), and table-shape
// invariants that future season appends must keep.
// Usage: node test/season.js
// ============================================================
'use strict';
const V = require('../validate.js');
const { SEASONS, seasonAt, seasonBoardName, SOFT_RESET, softResetLp, seasonSeedLp, seedLp, LP_SEG, boundaryOf } = V;

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const eq = (label, got, exp) => {
  if (JSON.stringify(got) === JSON.stringify(exp)) ok(label + ' = ' + JSON.stringify(got));
  else bad(label + ' = ' + JSON.stringify(got) + ' (EXPECT ' + JSON.stringify(exp) + ')');
};
const t = (label, cond) => cond ? ok(label) : bad(label);

console.log('=== season clock (table lookup, id 0 = preseason) ===');
// O1152 schedule (the user 2026-12-01 / 12-02; companion KNIFE_O1152_SEASON_PLAN section 3.1): the instants written a second way,
//   as Beijing wall clock (+08:00), so a month index or a UTC / Beijing slip in the table's Date.UTC(...) cannot pass
const BJ = (s) => Date.parse(s + '+08:00');
const C0 = BJ('2026-12-31T12:00:00'), O1 = BJ('2026-12-31T20:00:00'), C1 = BJ('2027-02-02T12:00:00'), O2 = BJ('2027-02-02T20:00:00');
eq('table rows', SEASONS.map(s => s.id), [1, 2, 3]);
eq('O1152: season 1 = the founding season closes 2026-12-31 12:00 Beijing, season 1 opens 20:00 the same day', [SEASONS[0].prevClose, SEASONS[0].start], [C0, O1]);
eq('O1152: season 2 = season 1 closes 2027-02-02 12:00 Beijing, season 2 opens 20:00 the same day', [SEASONS[1].prevClose, SEASONS[1].start], [C1, O2]);
eq('O1152: season 3 is not scheduled (both instants at SEASON_UNSCHEDULED, 2099-01-01 UTC)', [SEASONS[2].prevClose, SEASONS[2].start], [V.SEASON_UNSCHEDULED, V.SEASON_UNSCHEDULED]);
t('O1152: the table is usable (seasonTableOk)', V.seasonTableOk(SEASONS));
eq('O1152: season 0 until season 1 opens (12-02, the close, inside the break, 1 ms before the opening), 1 from the opening to season 2\'s, then 2 (season 3 never reached by a job: 2098)',
  [Date.UTC(2026, 11, 2), C0 - 1, C0, O1 - 1, O1, C1 - 1, C1, O2 - 1, O2, Date.UTC(2060, 0, 1), Date.UTC(2098, 11, 31)].map(seasonAt), [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2]);
eq('O1152: the break -- closed from the close to the opening, the id stays the season before', [C0 - 1, C0, O1 - 1, O1, C1 - 1, C1, O2].map((x) => { const p = V.seasonPhaseAt(x); return p.id + (p.open ? 'o' : 'c'); }), ['0o', '0c', '0c', '1o', '1o', '1c', '2o']);
{
  // mutations (a copy of validate.js, loaded in-process): the two slips a Date.UTC table invites -- the hour written as Beijing
  //   (12 / 4 swapped for 20 / 12) and the month as a calendar month (12 for December rolls into the next year) -- and the
  //   O844 placeholder back on row 1: each turns the pins above red
  const fs = require('fs'), path = require('path'), os = require('os');
  const ROOT = path.join(__dirname, '..').replace(/\\/g, '/'), GOOD = '{ id: 1, start: Date.UTC(2026, 11, 31, 12), prevClose: Date.UTC(2026, 11, 31, 4) },';
  const src = fs.readFileSync(path.join(__dirname, '..', 'validate.js'), 'utf8');
  const load = (to) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'season-o1152-')), p = path.join(dir, 'validate.js');
    fs.writeFileSync(p, src.split(GOOD).join(to).replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/__dirname/g, JSON.stringify(ROOT)));
    try { return require(p); } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} }
  };
  const pinned = (m) => m.SEASONS[0].prevClose === C0 && m.SEASONS[0].start === O1 && m.seasonAt(O1) === 1 && m.seasonAt(O1 - 1) === 0;
  if (src.indexOf(GOOD) < 0) bad('O1152 mutation anchor missing: ' + GOOD);
  else {
    t('O1152 mutation: the Beijing hours written as UTC (20 / 12) -> the pins turn red', !pinned(load('{ id: 1, start: Date.UTC(2026, 11, 31, 20), prevClose: Date.UTC(2026, 11, 31, 12) },')));
    t('O1152 mutation: the calendar month (12) for December -> the pins turn red', !pinned(load('{ id: 1, start: Date.UTC(2026, 12, 31, 12), prevClose: Date.UTC(2026, 12, 31, 4) },')));
    t('O1152 mutation: row 1 back on the O844 placeholder -> the pins turn red', !pinned(load('{ id: 1, start: SEASON_UNSCHEDULED, prevClose: SEASON_UNSCHEDULED },')));
    t('O1152 mutation: the copy with the good row passes (the harness itself)', pinned(load(GOOD)));
  }
}
{
  let increasing = true;
  for (let i = 1; i < SEASONS.length; i++) if (SEASONS[i].start <= SEASONS[i - 1].start || SEASONS[i].id !== SEASONS[i - 1].id + 1) increasing = false;
  t('rows strictly increasing (start + contiguous ids)', increasing);
}
eq('before season 1 -> preseason 0', seasonAt(Date.UTC(2026, 7, 1)), 0);
eq('one ms before season 1 opens -> 0', seasonAt(O1 - 1), 0);
eq('exact season-1 opening -> 1', seasonAt(O1), 1);
eq('mid season 1 -> 1', seasonAt(Date.UTC(2027, 0, 15)), 1);
eq('exact season-2 opening -> 2', seasonAt(O2), 2);
eq('past the last scheduled row stays 2 (schedule a row to change seasons)', seasonAt(Date.UTC(2090, 1, 1)), 2);

console.log('=== board naming ===');
eq('preseason 0 -> base board', seasonBoardName('x', 0), 'x');
eq('season 1 -> x_s1', seasonBoardName('x', 1), 'x_s1');
eq('season 2 -> x_s2', seasonBoardName('x', 2), 'x_s2');
eq('test-env base derives the same way', seasonBoardName('x_test', 2), 'x_test_s2');

console.log('=== soft reset landing table ===');
eq('one target per tier', SOFT_RESET.length, LP_SEG.length);
// O786 (user calls 2026-11-09, A72 + "reveal at most diamond"): one tier down, 60 under the line of the tier finished in (the
//   promotion band of the tier below); bronze kept but never above the silver landing; grandmaster with master (diamond)
eq('targets', SOFT_RESET, [540, 540, 1940, 2940, 3940, 5940, 5940]);
eq('bronze 300 keeps', softResetLp(300), 300);
eq('bronze 590 -> 540 (never above the silver landing)', softResetLp(590), 540);
eq('silver 1000 -> 540', softResetLp(1000), 540);
eq('silver top 1999 -> 540', softResetLp(1999), 540);
eq('gold floor 2000 -> 1940', softResetLp(2000), 1940);
eq('gold top 2999 -> 1940', softResetLp(2999), 1940);
eq('platinum 3200 -> 2940', softResetLp(3200), 2940);
eq('diamond 4700 -> 3940', softResetLp(4700), 3940);
eq('diamond top 5999 -> 3940', softResetLp(5999), 3940);
eq('master 6500 -> 5940', softResetLp(6500), 5940);
eq('grandmaster 8500 -> 5940 (reveal at most diamond)', softResetLp(8500), 5940);
eq('ceiling 9999 -> 5940', softResetLp(9999), 5940);
// the min() guard: a target can never RAISE points (protects against a mis-edited table)
eq('guard: value below its target stays (min)', softResetLp(0), 0);
{
  // every landing target must drop at least one tier and never rise
  let drops = true;
  for (let i = 0; i < LP_SEG.length; i++) {
    const target = SOFT_RESET[i];
    if (target == null || i === 0) continue;   // bronze: kept (the target only caps it under the silver landing)
    if (target >= LP_SEG[i].min) drops = false;
  }
  t('every target past bronze lands below its own tier floor', drops);
}

console.log('=== seeding priority (lazy season seed) ===');
eq('previous entry wins: prev 8500 -> 5940 (display ignored)', seasonSeedLp(8500, 2000, true), 5940);
eq('previous entry wins: prev 1000 -> 540', seasonSeedLp(1000, 1740, true), 540);
eq('prev 0 is still an entry (not null) -> 0', seasonSeedLp(0, 1740, true), 0);
eq('preseason, no previous entry -> display seed identity', seasonSeedLp(null, 1500, false), seedLp(1500));
eq('season 1+, no previous entry -> the display seed soft-reset (O786 one ruler)', seasonSeedLp(null, 1900, true), softResetLp(seedLp(1900)));
eq('no previous entry, weak display -> 0', seasonSeedLp(null, 900, true), 0);

console.log('=== landing targets vs decisive-series bands (crossline skip is REQUIRED) ===');
// O786: every landing past bronze sits in the PROMOTION band of the tier below (the first match of the season is a promotion
// match, A72); none in a relegation band any more (the old 2000 / 3000 / 4000 landings were, and a first-match loss dropped a
// tier). The seeded settle still skips the clamp (seededNow) until the placement-match rules (O717) say otherwise.
for (const x of [540, 1940, 2940, 3940, 5940]) eq(x + ' lands in a promotion band', boundaryOf(x), 'promotion');

console.log('');
if (failN) { console.log('FAIL x ' + failN); process.exit(1); }
console.log('ALL PASS (season)');
