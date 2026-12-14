'use strict';
const { SEASON_TABLE: LEGACY_TABLE } = require('./lib/legacy-season-table.js');   // O1152: the 2099 turn these tests were written against
// ============================================================
// endless-rating.js - O728 endless competitive points (user calls 2026-11-08; companion KNIFE_O728_ENDLESS_LP_PLAN), the cron half
// ============================================================
// Replaces the O103 rating (75 % season best + 25 % mean). Every settled COMPETITIVE endless segment enters / raises its run in a
// per-(player, family, season) history (endless-solo.json `hist`, pid-keyed); each run settles ONCE, in start order, by
// points-plan.js ELP (its own golden cases + test/endless-lp.js); the pass-line table (v2) rides the endless_tiercut carrier.
// O825 (2026-11-10, ELP v4): the runs of every family settle onto ONE points value a player a season (the entry pid|all|season:
// lp / placed / seedRun [fam, runId] / n / ring); the row (v2) sits on endless_rating_all (+ season twins); the four per-family
// boards are no longer read or written. Sections [1]-[12] below hold what held before, read on the points entry; [13]-[15] are new.
//   [1] history: a run enters with its flags and run seed, later segments raise it in place, final sticks, the save bit follows the
//       newest segment, a run that left never re-enters
//   [2] when a run settles: final / a newer run / idle 24 h without a save point; a save point waits; start order; an ended season
//       and the split couch history ('duoc') settle nothing
//   [3] placement: four runs of d 0 (a receipt each, no row), the fifth seeds from the hidden skill over the five (SEEDED receipt);
//       the placement targets (silver first, then the skill so far)
//   [4] points: each run = points-plan.js endlessSettle at the points before and the hidden skill of the runs before; receipts
//       keyed by the run seed (SERIES / PROTECT_RS); the line sets a target may have come from, the best for the player taken
//   [5] window + conviction: settled runs past the window go to gone; a conviction refunds a settled run (in the window or gone) as
//       recorded (VOID receipt), takes the placement back when it was the seeding run, removes an unsettled one; no re-entry
//   [6] pass lines: prior with few players, live percentile middles with many, the blend, rising by one; the recorded tables (the
//       one in force at an instant, 14 days kept, due on a new day / season / rules), the v2 carrier codec (v1 = no table), prune
//   [7] wiring pins: provisioning, the three lanes feed the history with flags + run seed (EA only), the team's final ends a dropped
//       member's run, the couch family, the correction, the upkeep on every exit path (before the save), the projection lane
//   [8] end to end over the REAL validate.js main() (offline board stub, settle-free tick): rows rewritten / deleted from the history,
//       an idle run settled and saved, the table published (blend), current on the second tick, republished the next day and at once
//       on a rules change, carrier env / none; season 1 (12-01): the season boards, no rows (placement again), a season-1 table
//   [9] end to end settle: a duo competitive run over two segments (the second final) enters both writers' history and settles as
//       their first placement run (d 0, a receipt keyed by the run seed)
//  [10] mutation self-checks on validate.js copies: each rule of [2]-[5] turns red when changed
//  [11] O803 (ELP v3) the one target of a team run: the lane records the roster by run id (elpTeam), the first settle of the run
//       freezes teamHiddenOf over every member's skill BEFORE the run (settled runs first seen no later than it; placing = the
//       plain mean so far; no entry = null) and the later settlers reuse it -- two seats settled a day apart, with a run of the
//       second seat in between that moves his skill (800 -> 1440), still read the same T (their d differ, their own skill); a placing seat
//       reads the team level for his target but seeds from his own skill; no roster (solo / couch / an older run) = own skill;
//       entries older than TAB_DAYS leave once nobody still carries the run. Mutations: the memo dropped (recomputed at each
//       settle) -> the second seat's T differs -> red; the roster's skills read through the settler's own -> red
//  [12] Q395 / RC2-01 (cloud audit 2026-11-10): a team's two runs settled in ONE pass freeze the same team level (and give every
//       seat the same T and d) as in two passes -- the member reading counts the runs this pass settles that come before the run in
//       his own list; the fixed point of the audit both entry orders, a 400-roster sweep (placing seats inside), two runs at the
//       same instant, the reading itself, one predicate for the loop and the reading (static); mutations: only settled runs counted
//       (the code before) -> red; no cut at the run's place in the list -> red
//  [13] O825 one points value: runs of several families settle onto one entry in start order (first seen, run id, family); a
//       family held back by a save point does not hold the others back; the result does not depend on the key order of the
//       state file (T7: the entries of one player and the players shuffled -> the same state); the placement counts the runs
//       of every family and seeds from the five read on the solo scale; a family never played borrows (its first target is
//       not the silver line); a team run takes the team length factor and the team gate; a conviction refunds onto the one
//       entry whatever the family, the seeding run of any family takes the placement back; the row carries the four skills,
//       computed at the player's last settle pass / conviction and kept (a row moves with its player, never with the table);
//       a state of the older shape (points on the family entries, runs marked 1): no crash, nothing refunded from runs that
//       never paid into these points, the placement starts over, the old fields stay untouched
//  [14] T8 the guard: a throw inside the endless settle (a malformed entry) does not stop the reconcile -- REAL main(): exit 0,
//       a warning, the chain memory of the lane as it was (no run half settled), the later lanes ran; without the guard the
//       run dies (mutation, a copy of validate.js run as the entry module); the row plan has its own guard
//  [15] channels: the playtest / demo twin (PT_MODE) settles no endless points and creates no points board; a rig that redirected
//       the per-family boards (ENDLESS_RATING_LB_SOLO = ..._test) and does not name the one board gets endless_rating_all_test,
//       never the production name
//  [16] the review round: the frozen team level never depends on the walk (a fuzz over key orders; the member reading looks at the
//       runs before the run only, never at his points entry as it is now; the level is read at the run's own first tick, not the
//       first settler's copy); a run started before his placement reads both targets it may have shown; a late segment on a
//       settled run refreshes the row's skills; the placement taken back clears the changes recorded before it; a damaged
//       entry is left alone and reported
//  [19] ELP version 6 (user calls 2026-11-18: three placement runs, the worst one dropped at the seed; the players who already hold three
//       or four runs are placed at once): the state the five-run job left -> one pass seeds whoever holds three settled runs or more
//       without a new run (the newest settled run carries the seed; a placement a conviction took back still waits for a run); the
//       old-client window (st.elp3): the fourth and fifth settled run take no points on a miss, a run reads the target a five-run
//       client showed beside this version's (alone and in the level a team freezes), outside the window and without the stamp the
//       pure rule; the rows owed (ratingOwed; REAL main(): written through the ids of the xp board, a fully banned account left
//       alone, nothing remembered); the upkeep guard restores the stamp too. Mutations for each.
//  [20] Q426 (cloud audit 2026-11-20, review M867): a family short of its own runs borrows the newest runs of the other families,
//       newest as his client played them -- the job adds a reading for every set of them his play may have borrowed (elpBorrowOrders:
//       of the runs first seen at the run's own tick, each family's played-before ones, any number; of runs of several families first
//       seen together earlier, any merge that keeps each family's order). The audit's two worlds (repro-q426.js: a pass on his dial was a
//       miss) and the review's third (a run of another family parked in the tie, read at its save depth); random one-player worlds: every
//       skill his client read from its own history is a reading of the job (also inside the old-client window), the readings are only
//       added, the points never below the reading he took. Mutations for each part.
// Usage: node test/endless-rating.js
// ============================================================
const { spawnSync } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const SCRUB = ['PT_MODE', 'STRICT_BOARDS', 'APPLY_MMR', 'ALLOW_TEST', 'DEMO_APPID', 'RANKED_LB', 'LP_LB', 'XP_LB', 'STARTS_MATURITY_MS', 'CONFESS_PRUNE_MS',
  'SEEDCAP_ENFORCE', 'SEEDCAP_REJECT', 'GITHUB_STEP_SUMMARY', 'LEDGER_SHARDS', 'PT_SHARD_COUNT', 'ABSENT_GRACE_MS', 'READ_RETRY_MS', 'SANITY_MIN_START_AGE_MS', 'BOT_PACE_FRAC',
  'SHARD_STRICT_BODY', 'SEASON_NOW', 'ENDLESS_LB', 'ENDLESS_LB_TRIO', 'ENDLESS_LB_QUAD', 'COMP_CHAIN_WAIT_MS', 'ENDLESS_PACE_FRAC', 'CP_LB', 'TRUST_LB', 'REPORT_LB',
  'ENDLESS_COMP_LB_DUO', 'ENDLESS_COMP_LB_TRIO', 'ENDLESS_COMP_LB_QUAD', 'ENDLESS_RATING_LB', 'ENDLESS_RATING_LB_SOLO', 'ENDLESS_RATING_LB_DUO', 'ENDLESS_RATING_LB_TRIO', 'ENDLESS_RATING_LB_QUAD',
  'ENDLESS_TIERCUT_LB', 'TIERCUT_CARRIER_SID', 'ELP_IDLE_MS', 'COUCH_DUO'];
for (const k of SCRUB) delete process.env[k];
// Q433 (2): a newer run now gives an unfinished run up only after RATING.GIVEUP_MS (2 h) with neither a segment of it nor the newer
// run new. The worlds below were written for the instant rule (a newer run settles the older one in the same pass); a grace of 0 is
// that rule exactly (elpGiveUpDue is true at once; test/elp-newer-grace.js [5] checks the two agree on random histories), so this file
// keeps reading them so, and the grace itself is tested in test/elp-newer-grace.js. The child runs below inherit it.
process.env.ELP_GIVEUP_MS = '0';
process.env.STATE_SALT = 's';   // same salt as the child runs below, so v.pid() addresses their state rows
const v = require(path.join(__dirname, '..', 'validate.js'));
const attest = require(path.join(__dirname, '..', 'attest.js'));
const PP = require(path.join(__dirname, '..', 'points-plan.js'));

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const eq = (label, got, exp) => { const a = JSON.stringify(got), b = JSON.stringify(exp); if (a === b) ok(label + ' = ' + a); else bad(label + ' = ' + a + ' (EXPECT ' + b + ')'); };

const R = v.RATING, ELP = PP.ELP, F = attest.SEG_FINAL, SUS = attest.SEG_SUSPENDED;
const SOLO = ELP.PRIOR.solo;
const SID = (n) => '7656119800' + String(n).padStart(7, '0');
const P = (sid) => v.pid(sid);
const H = (st, p, fam, s) => st.hist[v.ratingHistKey(p, fam == null ? 'solo' : fam, s == null ? 0 : s)];   // a family entry (the runs)
const C = (st, p, s) => st.hist[v.elpAllKey(p, s == null ? 0 : s)];   // O825: the points entry (lp / placed / n / ring / seedRun)
const DAY = 86400000;
// a player's runs (depths, all final), first seen one minute apart from t0, run ids 100.., run seeds 500..
function played(st, p, depths, t0, fam, s) { depths.forEach((d, i) => v.ratingHistUpsert(st, p, fam || 'solo', s || 0, 100 + i, d, t0 + i * 60000, F, 500 + i)); }

// ---- [1] history ----
console.log('-- [1] run history --');
{
  const st = { hist: {} };
  const pA = P(SID(1));
  const h = v.ratingHistUpsert(st, pA, 'solo', 0, 11, 5, 1000, 0, -7);
  eq('[1] first segment enters the run: [runId, depth, firstSeen, settled 0, d 0, T 0, lastSeen, flags 0, run seed]', h.runs, [[11, 5, 1000, 0, 0, 0, 1000, 0, -7]]);
  v.ratingHistUpsert(st, pA, 'solo', 0, 11, 10, 2000, SUS, -7);
  eq('[1] a later segment raises it in place; a save-point segment sets the save bit', [h.runs.length, h.runs[0][1], h.runs[0][2], h.runs[0][6], h.runs[0][7]], [1, 10, 1000, 2000, 2]);
  v.ratingHistUpsert(st, pA, 'solo', 0, 11, 7, 3000, attest.SEG_RESUMED, -7);
  eq('[1] a shallower resumed segment never lowers the run; the newest segment without a save clears the save bit', [h.runs[0][1], h.runs[0][7]], [10, 0]);
  v.ratingHistUpsert(st, pA, 'solo', 0, 11, 12, 4000, F, -7);
  v.ratingHistUpsert(st, pA, 'solo', 0, 11, 12, 5000, SUS, -7);
  eq('[1] the final bit sticks (a stray save after it changes nothing)', h.runs[0][7], 1);
  eq('[1] best kept for the logs', h.best, [11, 12]);
  h.old.push(99); (h.gone = []).push([98, 4, 3]);
  v.ratingHistUpsert(st, pA, 'solo', 0, 99, 3, 6000, F, 1); v.ratingHistUpsert(st, pA, 'solo', 0, 98, 3, 6000, F, 1);
  eq('[1] a run that left (old / gone) never re-enters', h.runs.map((r) => r[0]), [11]);
  v.ratingHistUpsert(st, pA, 'solo', 1, 11, 2, 7000, 0, 1); v.ratingHistUpsert(st, pA, 'duo', 0, 11, 2, 7000, 0, 1);
  eq('[1] families and seasons are separate entries', Object.keys(st.hist).sort(), [pA + '|duo|0', pA + '|solo|0', pA + '|solo|1']);
}

// ---- [2] when a run settles ----
console.log('-- [2] when a run settles --');
{
  const now = 100 * DAY;
  const st = { hist: {} }, p = P(SID(2));
  v.ratingHistUpsert(st, p, 'solo', 0, 1, 6, now - 60000, 0, 9);
  eq('[2] a run with no final segment, seen a minute ago, waits', v.elpSettleAll(st, 0, now).length, 0);
  v.ratingHistUpsert(st, p, 'solo', 0, 1, 7, now - 30000, F, 9);
  const d1 = v.elpSettleAll(st, 0, now);
  eq('[2] its final segment settles it (at the deepest depth)', [d1.length, H(st, p).runs[0][3], H(st, p).runs[0][1]], [1, 2, 7]);   // settled mark 2 = onto the one points value
  eq('[2] a settled run never settles again', v.elpSettleAll(st, 0, now + DAY).length, 0);
  v.ratingHistUpsert(st, p, 'solo', 0, 2, 4, now - R.IDLE_MS - 1, 0, 10);
  eq('[2] no segment for 24 h and no save point: settles at the depth reached (a crash / a killed process)', [v.elpSettleAll(st, 0, now).length, H(st, p).runs[1][3], H(st, p).runs[1][1]], [1, 2, 4]);
  v.ratingHistUpsert(st, p, 'solo', 0, 3, 8, now - 3 * DAY, SUS, 11);
  eq('[2] idle 3 days with a save point open: waits (it may still be resumed)', v.elpSettleAll(st, 0, now).length, 0);
  v.ratingHistUpsert(st, p, 'solo', 0, 4, 1, now, 0, 12);
  const d2 = v.elpSettleAll(st, 0, now);
  eq('[2] a newer run starts: the saved run settles at its depth (starting another gives the save up), the newer one waits', [d2.length, d2[0] && d2[0].runId, H(st, p).runs[3][3]], [1, 3, 0]);
  const s2 = { hist: {} }, q = P(SID(3));
  played(s2, q, [3, 9, 1], now - DAY);
  eq('[2] several runs settle in first-seen order', v.elpSettleAll(s2, 0, now).map((x) => x.runId), [100, 101, 102]);
  const s3 = { hist: {} };
  played(s3, q, [5, 5], now - DAY, 'solo', 0); played(s3, q, [5], now - DAY, 'duoc', 1); played(s3, q, [5], now - DAY, 'solo', 1);
  eq('[2] only the current season settles; the split couch history (duoc) settles nothing', v.elpSettleAll(s3, 1, now).map((x) => x.k.split('|').slice(1).join('|')), ['solo|1']);
}

// ---- [3] placement ----
console.log('-- [3] placement --');
{
  const now = 100 * DAY;
  const st = { hist: {} }, p = P(SID(4));
  played(st, p, [4, 12], now - DAY);
  const d2 = v.elpSettleAll(st, 0, now), h = C(st, p);
  eq('[3] two placement runs: d 0 each, not placed, no row', [d2.map((x) => x.d), h.placed | 0, h.n, v.ratingScoreOf(st, p, 0)], [[0, 0], 0, 2, null]);
  eq('[3] placement targets: the first from the silver line, the next from the plain mean of the runs so far',
    d2.map((x) => x.T), [PP.targetOf(0, SOLO, 500, null, true), PP.targetOf(0, SOLO, 501, 400, true)]);
  eq('[3] each placement run leaves a receipt of 0 keyed by its run seed', h.ring.map((e) => [e.mh, e.delta]), [[501, 0], [500, 0]]);
  v.ratingHistUpsert(st, p, 'solo', 0, 102, 7, now - DAY + 2 * 60000, F, 502);
  const d3 = v.elpSettleAll(st, 0, now);
  // ELP version 6: the third run completes the placement; the seed reads the three with the lowest left out -- (12 + 7) / 2 = 9.5
  const seed = PP.endlessSeedLp(950, SOLO);
  eq('[3] the third seeds the points from its three runs with the lowest left out (4, 12, 7 -> 9.5; its own target still read the plain mean of the two before)', [d3[0].seeded, h.placed, h.lp, d3[0].d, h.seedRun, PP.elpSeedHidden([['solo', 7], ['solo', 12], ['solo', 4]], ELP.PRIOR), d3[0].T],
    [true, 1, seed, seed, ['solo', 102], 950, PP.targetOf(0, SOLO, 502, 800, true)]);
  T('[3] (the trimmed reading of the same three runs -- the middle one, 7 -- would seed lower)', PP.endlessSeedLp(PP.hiddenOf([7, 12, 4]), SOLO) < seed && PP.hiddenOf([7, 12, 4]) === 700);
  const top = h.ring[0];
  T('[3] its receipt carries the seed as the change and SEEDED', top.mh === 502 && top.delta === seed && (top.flags & PP.RECEIPT_F.SEEDED) !== 0, JSON.stringify(top));
  const row = v.ratingScoreOf(st, p, 0), back = PP.elpRowOf(row.details);
  eq('[3] the row now: score = the points, details = points-plan.js elpRowDetails v2 (n, tier, placed, the four skills: solo his own, the families never played read his solo runs on their scale, ring)', [row.score, back.n, back.h.solo, back.h.duo, back.h.quad, back.tier, back.placed, back.ring.length],
    [seed, 3, PP.hiddenOf([7, 12, 4]), PP.elpHiddenFor('duo', [7, 12, 4].map((d) => ['solo', d]), ELP.PRIOR), PP.elpHiddenFor('quad', [7, 12, 4].map((d) => ['solo', d]), ELP.PRIOR), PP.lpTierIdx(seed), true, 3]);
  // the fourth run is a points run: the skill of the three before it (trimmed from three runs on: the middle one)
  v.ratingHistUpsert(st, p, 'solo', 0, 103, 9, now - DAY + 3 * 60000, F, 503);
  const d4 = v.elpSettleAll(st, 0, now), T4 = PP.targetOf(seed, SOLO, 503, 700, false), want4 = PP.endlessSettle(seed, 9 >= T4, 700, SOLO, PP.targetOffset(503));
  eq('[3] the fourth is a points run: target and points from the hidden skill of the three before it (7.0), no longer a placement run', [d4.length, d4[0].seeded, d4[0].T, d4[0].d, h.lp, h.n], [1, false, T4, want4.nv - seed, want4.nv, 4]);
}

// ---- [4] points ----
console.log('-- [4] points --');
{
  const now = 100 * DAY;
  const st = { hist: {} }, p = P(SID(5));
  played(st, p, [10, 10, 10, 10, 10], now - 2 * DAY);
  v.elpSettleAll(st, 0, now);
  const h = C(st, p);
  let lp = h.lp, before = [10, 10, 10, 10, 10];
  const plan = [[0, 14], [1, 2], [2, 25], [3, 9], [4, 11]];   // [index, depth]
  let okAll = true, why = '';
  for (const [i, depth] of plan) {
    const id = 200 + i, seed = 900 + i * 7;
    v.ratingHistUpsert(st, p, 'solo', 0, id, depth, now - DAY + i * 60000, F, seed);
    const x = v.elpSettleAll(st, 0, now)[0];
    const Hb = PP.hiddenOf(before), Tg = PP.targetOf(lp, SOLO, seed, Hb, false), want = PP.endlessSettle(lp, depth >= Tg, Hb, SOLO, PP.targetOffset(seed));
    const rc = h.ring[0];
    const flags = (want.protect ? ELP.PROTECT_RS : 0) | (want.clamped ? PP.RECEIPT_F.SERIES : 0);
    if (!(x.d === want.nv - lp && x.T === Tg && h.lp === want.nv && rc.mh === seed && rc.delta === x.d && (rc.flags & 0xff) === flags)) { okAll = false; why = JSON.stringify([i, x, want, rc]); }
    lp = h.lp; before = [depth].concat(before);
  }
  T('[4] five rated runs: each = endlessSettle(points before, pass = depth >= target, the hidden skill of the runs BEFORE it, the prior lines, the seed offset), receipt keyed by the run seed', okAll, why);
  // the series clamp and the protection reach the receipt
  const s2 = { hist: {} }, q = P(SID(6));
  played(s2, q, [10, 10, 10, 10, 10], now - 2 * DAY); v.elpSettleAll(s2, 0, now);
  const hq = C(s2, q); hq.lp = 2050;
  v.ratingHistUpsert(s2, q, 'solo', 0, 300, 0, now - DAY, F, 4242); v.elpSettleAll(s2, 0, now);
  T('[4] a miss in the relegation band with the skill at the gold line: protected (no forced drop), RS bits = PROTECT_RS', hq.lp >= 2000 && (hq.ring[0].flags & PP.RECEIPT_F.RS) === ELP.PROTECT_RS, JSON.stringify([hq.lp, hq.ring[0]]));
  const s3 = { hist: {} }, r = P(SID(7));
  played(s3, r, [3, 3, 3, 3, 3], now - 2 * DAY); v.elpSettleAll(s3, 0, now);
  const hr = C(s3, r); hr.lp = 2050;
  v.ratingHistUpsert(s3, r, 'solo', 0, 300, 0, now - DAY, F, 4242); v.elpSettleAll(s3, 0, now);
  T('[4] the same miss with the skill at bronze: rated above his skill, he drops like in versus (O785: no floor below master; 2000 - RELEG_LAND, no PROTECT_RS)', hr.lp === 2000 - PP.RELEG_LAND && (hr.ring[0].flags & PP.RECEIPT_F.RS) !== ELP.PROTECT_RS, JSON.stringify([hr.lp, hr.ring[0]]));
  hr.lp = 6100;
  v.ratingHistUpsert(s3, r, 'solo', 0, 301, 0, now - DAY + 60000, F, 4243); v.elpSettleAll(s3, 0, now);
  T('[4] at master the same miss drops to diamond (the strict factor, the series clamp to 6000 - RELEG_LAND)', hr.lp <= 6000 - PP.RELEG_LAND && PP.lpTierIdx(hr.lp) === 4, JSON.stringify([hr.lp, hr.ring[0]]));
  // the line sets: the run first seen under a table, a looser table now (or the reverse): the better for the player
  const strict = [3, 8, 14, 20, 30, 45, 60], loose = [2, 5, 8, 12, 20, 30, 45];
  const mk = (tabs) => { const s = { hist: {}, elpTab: tabs }; played(s, P(SID(8)), [8, 8, 8, 8, 8], now - 10 * DAY); return s; };
  const tabAt = (ms, pass) => ({ day: 1, season: 0, ms, key: v.elpTableKey(), byFam: { solo: { N: 300, pass } } });
  let differed = 0;
  for (const [label, tabs] of [['strict then, loose now', [tabAt(now - 20 * DAY, strict), tabAt(now - DAY / 2, loose)]], ['loose then, strict now', [tabAt(now - 20 * DAY, loose), tabAt(now - DAY / 2, strict)]]]) {
    const s = mk(tabs); v.elpSettleAll(s, 0, now - DAY);   // placed under the first table
    const hh = C(s, P(SID(8))), lp0 = hh.lp;
    v.ratingHistUpsert(s, P(SID(8)), 'solo', 0, 400, 9, now - DAY, F, 77);
    v.elpSettleAll(s, 0, now);
    const each = [strict, loose].map((ls) => PP.endlessSettle(lp0, 9 >= PP.targetOf(lp0, ls, 77, 800, false), 800, ls, PP.targetOffset(77)).nv);
    if (each[0] !== each[1]) differed++;
    T('[4] ' + label + ': the run takes the line set that leaves the most points (' + each.join(' / ') + ')', hh.lp === Math.max.apply(null, each), JSON.stringify([hh.lp, each]));
  }
  T('[4] (the two line sets gave different points in at least one of the two)', differed >= 1);
  T('[4] elpRunRk (the receipt key, lockstep with the client): the run seed | 0, the season left out', v.elpRunRk(1, 4294967295) === -1 && v.elpRunRk(0, -5) === -5 && v.elpRunRk(3, 2147483648) === -2147483648 && v.elpRunRk(0, 77) === 77);
  T('[4] elpCandidates: in force a day before the first sighting, at it, now (distinct)', JSON.stringify(v.elpCandidates({ elpTab: [tabAt(10, strict), tabAt(20 * DAY, loose)] }, 'solo', 0, 20 * DAY + 5, 30 * DAY)) === JSON.stringify([strict, loose])
    && JSON.stringify(v.elpCandidates({}, 'duo', 0, 5, 6)) === JSON.stringify([ELP.PRIOR.duo]));
}

// ---- [5] window + conviction ----
console.log('-- [5] window + conviction --');
{
  const now = 100 * DAY;
  const st = { hist: {} }, p = P(SID(9));
  played(st, p, [8, 8, 8, 8, 8, 12, 12, 2, 12, 12, 12, 12, 12], now - DAY);
  v.elpSettleAll(st, 0, now);
  const h = H(st, p), c = C(st, p);
  eq('[5] 13 settled runs: the window keeps 10, the 3 oldest go to gone with their d and run seed (and to old)', [h.runs.length, h.gone.map((g) => g[0]), h.gone.map((g) => g[2]), h.old], [10, [100, 101, 102], [500, 501, 502], [100, 101, 102]]);
  // conviction of a rated run in the window
  const r7 = h.runs.find((r) => r[0] === 107), d7 = r7[4], lp0 = c.lp;
  T('[5] (the convicted run moved points)', d7 !== 0, String(d7));
  T('[5] a conviction removes a settled run and refunds its points as recorded (its receipt, keyed by its seed: VOID, net change 0)', v.ratingHistRemove(st, p, 'solo', 0, 107) && c.lp === Math.max(0, lp0 - d7) && c.ring[0].mh === 507 && c.ring[0].delta === 0 && (c.ring[0].flags & PP.RECEIPT_F.VOID) !== 0 && c.n === 12 && !h.runs.some((r) => r[0] === 107),
    JSON.stringify([c.lp, lp0, d7, c.ring[0]]));
  const lp1 = c.lp, g = h.gone.find((x) => x[0] === 101);
  T('[5] a run out of the window (gone, a placement run of d 0): removed, nothing to refund, VOID receipt', v.ratingHistRemove(st, p, 'solo', 0, 101) && c.lp === lp1 && !h.gone.some((x) => x[0] === 101) && c.ring[0].mh === 501 && g[1] === 0 && g[3] === 1);
  v.ratingHistUpsert(st, p, 'solo', 0, 107, 30, now, F, 507);
  T('[5] the convicted run never comes back', !h.runs.some((r) => r[0] === 107));
  // the seeding run
  const s2 = { hist: {} }, q = P(SID(10));
  played(s2, q, [9, 9, 9, 9, 9, 9], now - DAY); v.elpSettleAll(s2, 0, now);
  const hq = C(s2, q);
  T('[5] convicting the seeding run (the third) takes the placement back (no row), VOID receipt of the seed', hq.seedRun[0] === 'solo' && hq.seedRun[1] === 102 && v.ratingHistRemove(s2, q, 'solo', 0, 102) && !hq.placed && hq.lp == null && hq.seedRun === null && v.ratingScoreOf(s2, q, 0) === null && hq.ring[0].mh === 502 && (hq.ring[0].flags & PP.RECEIPT_F.VOID) !== 0);
  // ELP version 6: he still holds five settled runs, but a placement a conviction took back is not seeded again by a pass without a new run
  const idle = v.elpSettleAll(s2, 0, now + 1);
  T('[5] ... a pass without a new run leaves him unplaced (took: only the players the three-run rule finds unplaced are seeded without a run)', idle.length === 0 && !hq.placed && hq.took === 1 && hq.n === 5 && v.ratingScoreOf(s2, q, 0) === null, JSON.stringify([idle.length, hq.placed, hq.took, hq.n]));
  v.ratingHistUpsert(s2, q, 'solo', 0, 120, 9, now, F, 620); v.elpSettleAll(s2, 0, now + 2);
  T('[5] ... and the next settled run seeds again (six runs settled, the mark gone)', hq.placed === 1 && hq.seedRun[1] === 120 && hq.n === 6 && hq.took === undefined && hq.lp === PP.endlessSeedLp(900, SOLO), JSON.stringify([hq.placed, hq.seedRun, hq.n, hq.took, hq.lp]));
  const s3 = { hist: {} }, r = P(SID(11));
  v.ratingHistUpsert(s3, r, 'solo', 0, 1, 5, now, 0, 3);
  T('[5] an unsettled convicted run: removed, no receipt', v.ratingHistRemove(s3, r, 'solo', 0, 1) && H(s3, r).runs.length === 0 && !C(s3, r));
  T('[5] no history / unknown run: false', !v.ratingHistRemove(s3, P(SID(12)), 'solo', 0, 1) && !v.ratingHistRemove(s3, r, 'solo', 0, 999));
  // the team's final for a member who stopped writing
  const s4 = { hist: {} }, m = P(SID(13));
  v.ratingHistUpsert(s4, m, 'duo', 0, 77, 6, now - 60000, 0, 8);
  T('[5] ratingHistFinal: marks an existing run final once; unknown run / no history = false', v.ratingHistFinal(s4, m, 'duo', 0, 77) && !v.ratingHistFinal(s4, m, 'duo', 0, 77) && !v.ratingHistFinal(s4, m, 'duo', 0, 78) && !v.ratingHistFinal(s4, P(SID(14)), 'duo', 0, 77)
    && v.elpSettleAll(s4, 0, now).length === 1 && H(s4, m, 'duo').runs[0][1] === 6);
}

// ---- [6] pass lines + tables ----
console.log('-- [6] pass lines + tables --');
{
  eq('[6] no placed players = the prior', v.elpLinesOf([], SOLO).pass, SOLO);
  const few = []; for (let i = 0; i < 20; i++) few.push(5000);
  eq('[6] 20 placed players = still the prior (w 0)', [v.elpLinesOf(few, SOLO).pass, v.elpLinesOf(few, SOLO).w], [SOLO, 0]);
  const many = []; for (let i = 0; i < 200; i++) many.push((i + 1) * 100);   // skills 1..200 levels
  const L = v.elpLinesOf(many, SOLO);
  // top 1 % = rank 2 (199), 4 % = 8 (193), 10 % = 20 (181), 20 % = 40 (161), 35 % = 70 (131), 60 % = 120 (81)
  eq('[6] 200 placed players = the live lines (w 1): each tier the middle of its span (grandmaster: its cut + half the master span)', [L.w, L.pass], [1, [41, 106, 146, 171, 187, 196, 202]]);
  const mid = []; for (let i = 0; i < 110; i++) mid.push(4000);
  const B = v.elpLinesOf(mid, SOLO);
  eq('[6] 110 players (all at 40): the blend w = 0.5 of the prior and the live middles (bronze 20, the rest 40)', [B.w, B.pass], [0.5, SOLO.map((x, k) => Math.round(0.5 * x + 0.5 * (k === 0 ? 20 : 40)))]);
  T('[6] the lines rise by one at least and start at 1 (a flat field)', (() => { const z = v.elpLinesOf(new Array(250).fill(0), SOLO).pass; return z.every((x, k) => x >= (k ? z[k - 1] + 1 : 1)); })());
  const now = 50 * DAY;
  const st = {};
  T('[6] due with no table; recorded; not due the same day / season / rules', v.tiercutDue(st, 0, 20261001) && (v.elpTabRecord(st, 0, 20261001, now, { solo: { N: 3, pass: SOLO } }), !v.tiercutDue(st, 0, 20261001)));
  T('[6] due on another day, another season, other rules (the key)', v.tiercutDue(st, 0, 20261002) && v.tiercutDue(st, 1, 20261001) && (() => { const t = v.elpTabNewest(st); const k = t.key; t.key = 'x'; const due = v.tiercutDue(st, 0, 20261001); t.key = k; return due; })());
  v.elpTabRecord(st, 0, 20261002, now + DAY, { solo: { N: 4, pass: [1, 2, 3, 4, 5, 6, 7] } });
  eq('[6] the table in force at an instant: the newest at or before it (the prior before any)', [v.elpLinesAt(st, 'solo', 0, now - 1), v.elpLinesAt(st, 'solo', 0, now + 5), v.elpLinesAt(st, 'solo', 0, now + DAY), v.elpLinesAt(st, 'duo', 0, now + DAY), v.elpLinesAt(st, 'solo', 1, now + DAY)],
    [SOLO, SOLO, [1, 2, 3, 4, 5, 6, 7], ELP.PRIOR.duo, SOLO]);
  v.elpTabRecord(st, 0, 20261020, now + 20 * DAY, {});
  eq('[6] tables older than 14 days leave the chain memory', st.elpTab.map((t) => t.day), [20261020]);
  const det = v.tiercutEncode(1, { solo: { N: 7, pass: SOLO } });
  eq('[6] carrier v2 = points-plan.js elpTableDetails (39 ints, magic | 2 << 8); decode round trip; v1 / foreign / short = no table', [det.length, det[0], v.tiercutDecode(20261201, det).byFam.solo, v.tiercutDecode(1, [0xEC | 256].concat(det.slice(1))), v.tiercutDecode(1, det.slice(0, 20)), R.TC_VERS],
    [39, 0xEC | (2 << 8), { N: 7, pass: SOLO }, null, null, [0, 1, 2]]);
  T('[6] the version registry reading (architecture decision 9): TC_VER 2 = points-plan.js ELP.TC_VER, TC_MAGIC = ELP.TC_MAGIC; v0 / v1 rows are taken (read as no table, never an error)',
    R.TC_VER === ELP.TC_VER && R.TC_MAGIC === ELP.TC_MAGIC && v.tiercutDecode(1, [0xEC].concat(new Array(29).fill(0))) === null && v.tiercutDecode(1, [0xEC | 256].concat(new Array(29).fill(0))) === null);
  T('[6] O825 the points row versions (architecture decision 9): this job writes ROW_VER 2, ROW_VER_LV 3 for a player holding a level (O942) and ROW_VER_LV8 4 for one holding a version 8 level (O991); a v1 row (the per-family row before O825) is taken as no row, never an error; the readers list says so',
    JSON.stringify(R.ROW_VERS) === '[1,2,3,4]' && ELP.ROW_VER === 2 && ELP.ROW_VER_LV === 3 && ELP.ROW_VER_LV8 === 4 && R.ROW_VERS.indexOf(ELP.ROW_VER) >= 0 && R.ROW_VERS.indexOf(ELP.ROW_VER_LV) >= 0 && R.ROW_VERS.indexOf(ELP.ROW_VER_LV8) >= 0 && PP.elpRowOf([0xEE | 256, 6, 950, 1, 1, 198, 0]) === null && PP.elpRowOf(PP.elpRowDetails({ n: 6, tier: 1, placed: 1, h: { solo: 950 } }, [])).h.solo === 950
    && (PP.elpRowDetails({ n: 1, tier: 0, placed: 1 }, [])[0] >>> 8) === 2);
  eq('[6] day = UTC calendar day YYYYMMDD', [v.tiercutDay(Date.UTC(2026, 11, 1, 0, 0, 0)), v.tiercutDay(Date.UTC(2026, 11, 1, 23, 59, 59)), v.tiercutDay(Date.UTC(2026, 11, 2))], [20261201, 20261201, 20261202]);
  const sp = { hist: { 'a|solo|0': {}, 'b|duo|1': {}, 'c|solo|2': {}, 'd|quad|3': {} } };
  eq('[6] prune keeps the current and the previous season', [v.pruneRatingHist(sp, 2), Object.keys(sp.hist).sort()], [1, ['b|duo|1', 'c|solo|2', 'd|quad|3']]);
  const hs = { hist: {} }; played(hs, 'pa', [9, 9, 9, 9, 9], 0); played(hs, 'pb', [9, 9], 0); played(hs, 'pc', [4, 4, 4, 4, 4], 0, 'duo'); v.elpSettleAll(hs, 0, DAY);
  eq('[6] elpHiddensOf: the players with MIN_RUNS settled runs of the family this season, over their own runs', [v.elpHiddensOf(hs, 'solo', 0), v.elpHiddensOf(hs, 'duo', 0), v.elpHiddensOf(hs, 'trio', 0)], [{ pa: 900 }, { pc: 400 }, {}]);
  eq('[6] tier names of points values (grants / logs)', [0, 599, 600, 2000, 3999, 4000, 6000, 8000, 9999].map((x) => v.ratingTierOf(x)), ['bronze', 'bronze', 'silver', 'gold', 'platinum', 'diamond', 'master', 'grandmaster', 'grandmaster']);
}

// ---- [7] wiring pins ----
console.log('-- [7] wiring pins --');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'validate.js'), 'utf8');
{
  T('[7] the one points board + carrier provisioned up-front on the EA app (trusted), after the classic surface', /\[SAVE_BOX_LB_CLASSIC_QUAD, false\],[^\n]*\n\s*\[ENDLESS_RATING_LB, true\], \[ENDLESS_TIERCUT_LB, true\],[^\n]*\n\s*\[ENDLESS_LB_OVERALL, true\], \[ENDLESS_LB_CLASSIC_OVERALL, true\],[^\n]*\n\s*\[ENDLESS_CUP_LB, true\], \[ENDLESS_CUP_HONOR_LB, true\]\]\) \{/.test(SRC));
  T('[7] the playtest / demo board plan does NOT provision the rating surface (EA only)', !/ratingLb|ENDLESS_RATING_LB|ENDLESS_TIERCUT_LB/.test(SRC.slice(SRC.indexOf('function ptBoardPlan('), SRC.indexOf('return { create, forbidden };'))));
  T('[7] solo competitive lane feeds the history with the segment flags and the run seed (EA only)', /if \(!PT_MODE\) \{ ratingHistUpsert\(soloState, p, 'solo', f\.seasonId, ratingRunId\(key\), f\.endDepth, nowMs, f\.flags, f\.runSeed, elpSegLv\(v, f\)\); ratingTouched\.add\(sid\); \}/.test(SRC));
  T('[7] team competitive lane feeds the history per writer (run seed = d[4] of the group; O991: + the version 8 bit of the segment)', /if \(!PT_MODE\) \{ ratingHistUpsert\(soloState, pid\(sid\), fam\.low, t\.seasonId, ratingRunId\(key\), f\.endDepth, nowMs, f\.flags, g\[0\]\.d\[4\] \| 0, \{ v7: !!\(\(f\.flags \| 0\) & attest\.SEG_LINE\), quit: false, v8: !!\(\(f\.flags \| 0\) & attest\.SEG_V8\) \}\); ratingTouched\.add\(sid\); \}/.test(SRC));
  T('[7] team lane: the team\'s final segment ends the run of a roster member who stopped writing (and touches him) -- not on a one-writer settle (Q406)', /if \(!PT_MODE && !c\.enLone && \(\(f\.flags \| 0\) & attest\.SEG_FINAL\)\) for \(const sidR of rosterSids\) \{ if \(writerSids\.indexOf\(sidR\) >= 0\) continue; if \(ratingHistFinal\(soloState, pid\(sidR\), fam\.low, t\.seasonId, ratingRunId\(key\)\)\) ratingTouched\.add\(sidR\); \}/.test(SRC));
  const lane = SRC.slice(SRC.indexOf("if ((t.flags | 0) & attest.SEG_COMP) {"), SRC.indexOf('// casual co-op: a shared perk build'));
  T('[7] team lane: the history write sits behind the reject-window skip (inside the writer loop, after the `continue`)', lane.indexOf('inside seedcap reject window -- outputs skipped') < lane.indexOf('ratingHistUpsert(soloState, pid(sid), fam.low'));
  T('[7] casual / classic lanes never feed the history (only three upsert sites, all competitive: solo / team / couch)', (SRC.match(/ratingHistUpsert\(soloState,/g) || []).length === 3);
  T('[7] O803: the team lane records the roster by run id (every roster seat, pid-keyed, the family and the season), once per settled segment, EA only; no other lane does',
    /if \(!PT_MODE\) elpTeamNote\(soloState, ratingRunId\(key\), rosterSids\.map\(\(x\) => pid\(String\(x\)\)\), fam\.low, t\.seasonId, nowMs\);/.test(lane) && (SRC.match(/elpTeamNote\(soloState,/g) || []).length === 1);
  T('[7] O803 / O825: the settle reads the team level into the target only (targetOf th) and the own skill of the run\'s family into the points line (endlessSettle H, fam), placing included; ELP version 6: the seed reads its runs on the solo scale with the lowest left out (elpSeedHidden), and every reading takes the count of the old-client window (mn)',
    /const t = pointsPlan\.targetOf\(cur, tb\[fam\], seed, th, false\), sl = pointsPlan\.endlessSettle\(cur, depth >= t, H, tb\[fam\], off, fam\);/.test(SRC) && /const ths = teamH !== undefined \? \[teamH\] : \(\(H == null && before && before\.length\) \? \[H, pointsPlan\.elpHiddenFor\(fam, before, tb, 1, mn\)\] : \[H\]\);/.test(SRC)
    && /const ph = pointsPlan\.elpHiddenFor\(fam, before, tb, 1, mn\); ts\.push\(pointsPlan\.targetOf\(0, tb\[fam\], seed, teamH === undefined \? ph : teamH, true\)\);/.test(SRC)
    && /pointsPlan\.endlessSeedLp\(pointsPlan\.elpSeedHidden\(all, tb\), tb\.solo\)/.test(SRC) && !/elpHiddenFor\('solo', five, tb\)/.test(SRC));
  T('[7] O803 / O825 / O785 / version 6 / O942 / O991: the table key carries the PUBLISHED version (RATING.PUB_VER: 6 by default, 7 / 8 from ELP_PUB_VER at each gate; points-plan.js ELP.VER is 8) and the two team constants: the pass-line table is re-recorded and republished on the first run under new rules, never by the rules bump alone', /function elpTableKey\(\) \{ return JSON\.stringify\(\[RATING\.PUB_VER, /.test(SRC) && ELP.VER === 8 && v.RATING.PUB_VER === 6 && v.elpTableKey().startsWith('[6,') && v.elpTableKey().endsWith(',1300,110]'));
  T('[7] couch competitive lane feeds the duo history while merged (couchRatingFam), with flags and run seed', /if \(!PT_MODE\) \{ ratingHistUpsert\(soloState, p, couchRatingFam\(\), f\.seasonId, ratingRunId\(key\), f\.endDepth, nowMs, f\.flags, f\.runSeed, elpSegLv\(v, f\)\); ratingTouched\.add\(sid\); \}/.test(SRC) && /function couchRatingFam\(\) \{ return COUCH_DUO_SPLIT \? 'duoc' : 'duo'; \}/.test(SRC));
  T('[7] seedcap correction takes the convicted run out of the flagged seats (solo: runSeed key; team: roster set key; couch: the couch family)',
    /ratingHistRemove\(soloState, pid\(sidC\), famR, tC\.seasonId, ratingRunId\(keyR \|\| soloRunKey\(pid\(sidC\), tC\.seasonId, cg\[0\]\.d\[4\] \| 0\)\)\)/.test(SRC) && /teamRunKey\(Object\.values\(rosterC\)\.map\(String\), tC\.seasonId, cg\[0\]\.d\[4\] \| 0\)/.test(SRC) && /couchCor \? couchRatingFam\(\)/.test(SRC));
  T('[7] every exit path: the upkeep (settle + table) before the projection; the settle-free returns save when it changed',
    (SRC.match(/const st0 = loadSolo\(\); const elpCh = await elpUpkeep\(st0\); await maintainRating\(st0, new Set\(\)\); if \(\(await maintainCup\(st0, null\) \|\| elpCh\) && APPLY_MMR\) saveSolo\(st0, nowMs\);/g) || []).length === 2);
  // O1115: the event pass's count line (no board write, its own state file only) may sit right after saveSettled(true); nothing else may
  T('[7] main path: upkeep, then prune, then the state save, then the projection beside trust',
    /\n  await elpUpkeep\(soloState\);[^\n]*\n  \{ const nPr = pruneRatingHist\(soloState, seasonId\);[^\n]*\n[^\n]*\n  saveSettled\(true\);\n(?:  if \(EVT_ON\) \{ try \{ eventPass\.count\([^\n]*\n)?  await maintainRating\(soloState, ratingTouched\);[^\n]*\n  await maintainTrust\(\);/.test(SRC));
  const up = SRC.slice(SRC.indexOf('const elpUpkeep = async (st) => {'), SRC.indexOf('const maintainRating = async (st, touched) => {'));
  T('[7] upkeep: EA only; settles the current season; records the table when due, with the bans', /if \(PT_MODE \|\| !st\) return false;/.test(up) && /elpSettleAll\(st, seasonId, nowMs\)/.test(up) && /if \(tiercutDue\(st, seasonId, day\)\) \{/.test(up) && /await banSetOnce\(\)/.test(up) && /elpTabRecord\(st, seasonId, day, nowMs, byFam\)/.test(up));
  const laneSrc = SRC.slice(SRC.indexOf('const maintainRating = async (st, touched) => {'), SRC.indexOf('const persistStartsSide = () => {'));
  T('[7] projection: EA only (PT_MODE returns first); a read failure skips the board and never deletes', /^\s*if \(PT_MODE\) return;/m.test(laneSrc) && /skipped this run, nothing deleted/.test(laneSrc));
  T('[7] projection: season >= 1 resolves the twin, season 0 the base board; ForceUpdate rows with the points details; DeleteLeaderboardScore',
    /seasonId >= 1 \? \(await resolveSeasonBoard\(lr, ENDLESS_RATING_LB, seasonId\)\)\.id : \(byName0\(ENDLESS_RATING_LB\) \|\| await findOrCreateBoard\(ENDLESS_RATING_LB, true\)\)/.test(laneSrc) && /scoremethod: 'ForceUpdate', format: 'json' \}, w\.details\);/.test(laneSrc) && /DeleteLeaderboardScore/.test(laneSrc));
  T('[7] table: the newest recorded one, published when the carrier row differs; carrier = env, else the row on the board, else version_gate',
    /const tab = elpTabNewest\(st\);/.test(laneSrc) && /let carrier = TIERCUT_CARRIER_SID \|\| carrierOnBoard;/.test(laneSrc) && /byName0\('version_gate'\)/.test(laneSrc) && /published\.day === \(tab\.day \| 0\) && sameInts\(published\.det, detTc\)/.test(laneSrc));
  T('[7] summary row present (runs settled / rows / table)', /endless points \(O728\): runs settled \/ rows written \/ deleted \/ pass-line table/.test(SRC) && /s\('elpSettled', 0\)/.test(SRC));
  T('[7] rating writes do not look like endless ladder writes (board-build-details pin counts [w.ts | 0, w.build | 0] writes only)', !/w\.details\]\);/.test(SRC));
  T('[7] loadSolo initialises hist (an older state file reads as empty history)', /st\.hist = st\.hist \|\| \{\}; return st;/.test(SRC) && /\{ runs: \{\}, wait: \{\}, ms: \{\}, held: \{\}, hist: \{\} \}/.test(SRC));
  T('[7] the O103 rating code is gone (75 / 25 weights, the cut table, the merged couch view)', !/W_BEST|W_AVG|ratingCutsOf|ratingHistView/.test(SRC));
  T('[7] O825: the projection writes ONE board (ENDLESS_RATING_LB = endless_rating_all); the four per-family names appear only where they are declared, listed (RATING_FAMS) and exported (solo also where the one board\'s default follows a redirected rig) -- nothing resolves, reads or writes them',
    v.ENDLESS_RATING_LB === 'endless_rating_all' && /const name = seasonBoardName\(ENDLESS_RATING_LB, seasonId\);/.test(laneSrc) && !/RATING_FAMS/.test(laneSrc)
    && Object.entries({ SOLO: 6, DUO: 4, TRIO: 4, QUAD: 4 }).every(([f, n]) => (SRC.match(new RegExp('ENDLESS_RATING_LB_' + f + '\\b', 'g')) || []).length === n));
  T('[7] O825: the upkeep runs under the guard (the four parts of the chain memory restored on a throw -- hist, elpTeam, elpTab and the version 6 stamp elp3 --, a warning, false); the row plan has its own', /if \(back\[3\] === null\) delete st\.elp3; else st\.elp3 = back\[3\];/.test(up) && /try \{ keep = JSON\.stringify\(/.test(up) && /it never runs without its way back/.test(up) && /try \{ return await elpUpkeepRun\(st\); \}\n\s*catch \(e\) \{\n\s*const back = JSON\.parse\(keep\);/.test(up) && /st\.hist = back\[0\];/.test(up) && /the lane is skipped this run/.test(up)
    && /\} catch \(e\) \{ ghWarn\('rating: the row plan threw/.test(laneSrc));
  T('[7] O825 / RC2: one order for the settle loop and every reading of the pass (elpPassOrder over elpPendingSettles, taken once when the pass begins: ctx.order; no second copy of the condition)',
    /ctx\.order\.set\(p, elpPassOrder\(st, p, seasonNow \| 0, nowMs\)\);/.test(v.elpSettleAll.toString()) && /const order = ctx\.order\.get\(p\);/.test(v.elpSettleAll.toString()) && (v.elpSettleAll.toString().match(/elpPassOrder\(/g) || []).length === 1
    && /elpOrderOf\(ctx, st, p, s, nowMs\)/.test(v.elpMemberHiddenBefore.toString()) && /function elpOrderOf\(ctx, st, p, s, nowMs\) \{ return \(ctx && ctx\.order && ctx\.order\.has\(p\)\) \? ctx\.order\.get\(p\) : elpPassOrder\(st, p, s, nowMs\); \}/.test(SRC)
    && !/elpAllOf|placed/.test(v.elpMemberHiddenBefore.toString())
    && /elpPendingSettles\(h, nowMs\)/.test(v.elpPassOrder.toString()) && ![v.elpSettleAll, v.elpPassOrder, v.elpMemberHiddenBefore, v.elpRunsBefore, v.elpMergeByStart, v.elpBeforeItems, v.elpBeforeLists, v.elpRowSkill, v.elpMemberReadings, v.elpTeamPick].some((f) => /IDLE_MS|\[7\]/.test(f.toString())));
}

// ---- e2e harness (test/team-comp-ghost-xp.js shape: offline stateless board stub, every *_FILE redirected into a temp cwd) ----
const VALIDATE = path.join(__dirname, '..', 'validate.js');
const FILE_VARS = Array.from(new Set(Array.from(SRC.matchAll(/process\.env\.([A-Z0-9_]+_FILE)\b/g), m => m[1])));
const STUB = [
  "const fs = require('fs');",
  "const FX = JSON.parse(fs.readFileSync(process.env.STUB_FIXTURE, 'utf8'));",
  'const byId = {}; for (const b of FX.boards) byId[String(b.id)] = b;',
  'let nextId = 90000;',
  'const resp = (o, st) => { const t = JSON.stringify(o); return { ok: (st || 200) < 400, status: st || 200, text: async () => t }; };',
  'global.fetch = async (url, init) => {',
  '  const u = String(url);',
  "  if (init && init.method === 'POST') {",
  "    fs.appendFileSync(process.env.STUB_LOG, JSON.stringify({ url: u, body: String(init.body || '') }) + '\\n');",
  '    if (/FindOrCreateLeaderboard/.test(u)) { const nm = /name=([^&]+)/.exec(String(init.body || \'\')); const have = nm ? FX.boards.find(b => b.name === decodeURIComponent(nm[1])) : null; const id = have ? have.id : nextId++; return resp({ result: { result: 1, leaderboard: { leaderBoardID: id, leaderboardid: id } } }); }',
  '    return resp({ result: { result: 1 } });',
  '  }',
  '  if (/GetLeaderboardsForGame/.test(u)) return resp({ response: { leaderboards: FX.boards.map(b => ({ id: b.id, name: b.name, entries: b.entries.length })) } });',
  '  if (/GetLeaderboardEntries/.test(u)) {',
  '    const b = byId[/leaderboardid=([0-9]+)/.exec(u)[1]];',
  '    let ents = b ? b.entries : [];',
  '    const around = /RequestAroundUser/.test(u) ? /steamid=([0-9]+)/.exec(u)[1] : null;',
  '    if (around) ents = ents.filter(e => String(e.steamID) === around);',
  '    const rs = /rangestart=([0-9]+)/.exec(u);',
  '    if (!around && rs && Number(rs[1]) > 1) ents = [];',
  '    return resp({ leaderboardEntryInformation: { leaderboardEntries: ents.map(e => ({ steamID: String(e.steamID), score: e.score | 0, detailData: e.detailData || \'\' })) } });',
  '  }',
  '  return resp({});',
  '};',
].join('\n');
const hexLE = (arr) => arr.map(n => { const b = ((n | 0) >>> 0).toString(16).padStart(8, '0'); return b.slice(6, 8) + b.slice(4, 6) + b.slice(2, 4) + b.slice(0, 2); }).join('');
function runCron(boards, files, env, validatePath) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'endless-rating-'));
  try {
    const stub = path.join(dir, 'stub.js'); fs.writeFileSync(stub, STUB);
    const fxPath = path.join(dir, 'fx.json');
    fs.writeFileSync(fxPath, JSON.stringify({ boards: boards.map(b => ({ id: b.id, name: b.name, entries: (b.entries || []).map(e => ({ steamID: e.steamID, score: e.score | 0, detailData: hexLE(e.details || []) })) })) }));
    const logPath = path.join(dir, 'post.log'); fs.writeFileSync(logPath, '');
    const stateEnv = {};
    for (const k of FILE_VARS) stateEnv[k] = path.join(dir, k.toLowerCase() + '.json');
    for (const k of Object.keys(files || {})) fs.writeFileSync(stateEnv[k], JSON.stringify(files[k]));
    const base = Object.assign({}, process.env);
    for (const k of SCRUB) delete base[k];
    const e = Object.assign(base, {
      STEAM_PUBLISHER_KEY: 'k', APPID: '1', LB_PREFIX: 'shard_', RANKED_LB: 'rating', LP_LB: 'points', XP_LB: 'progress', STATE_SALT: 's',
      SEASON_NOW: '2026-10-01T12:00:00Z',   // pre-season (season 0): rating boards are the base names; day 20261001
      STUB_FIXTURE: fxPath, STUB_LOG: logPath, CONCURRENCY: '1', STRICT_BOARDS: '0', READ_RETRY_MS: '0',
    }, stateEnv, env || {});
    const sumPath = path.join(dir, 'summary.md');
    if (e.GITHUB_STEP_SUMMARY === 'auto') e.GITHUB_STEP_SUMMARY = sumPath;   // [14]: the run summary, read back below
    const r = spawnSync(process.execPath, ['-r', stub, validatePath || VALIDATE], { env: e, encoding: 'utf8', cwd: dir, timeout: 120000 });
    const posts = fs.readFileSync(logPath, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
    const state = {};
    for (const k of FILE_VARS) { try { state[k] = JSON.parse(fs.readFileSync(stateEnv[k], 'utf8')); } catch (err) {} }
    let summary = ''; try { summary = fs.readFileSync(sumPath, 'utf8'); } catch (err) {}
    return { code: r.status, out: (r.stdout || '') + (r.stderr || ''), posts, state, summary };
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (err) {} }
}
// stored instants move back instead of waiting (pacing / maturity)
function advance(state, ms) {
  const files = JSON.parse(JSON.stringify(state));
  const st = files.STARTS_FILE || {};
  for (const k of Object.keys(st)) { if (st[k] && st[k].t0) st[k].t0 -= ms; if (st[k] && st[k].absentAt) st[k].absentAt -= ms; }
  const sg = files.SIGNALS_FILE;
  if (sg && sg.players) for (const k of Object.keys(sg.players)) if (sg.players[k].bz) sg.players[k].bz -= ms;
  const so = files.SOLO_FILE;
  if (so && so.wait) for (const k of Object.keys(so.wait)) if (so.wait[k] && so.wait[k].t0) so.wait[k].t0 -= ms;
  return files;
}
const BOARD = { progress: 5, cp: 8, compDuo: 16, compTrio: 13, compQuad: 17, rSolo: 30, rDuo: 31, rTrio: 32, rQuad: 33, rAll: 34, tiercut: 41, vgate: 40 };
const CARRIER = SID(777);
function world(rows, extraRating, tiercutRows) {
  const boards = [];
  for (let i = 0; i < 50; i++) boards.push({ id: 1000 + i, name: 'shard_' + i, entries: [] });
  const used = {};
  for (const r of (rows || [])) { used[r.sid] = used[r.sid] || 0; boards[used[r.sid]++].entries.push({ steamID: r.sid, score: 1, details: r.d }); }
  boards.push({ id: BOARD.progress, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] }, { id: 7, name: 'points', entries: [] },
    { id: BOARD.cp, name: 'cp_bank', entries: [SID(1), SID(2)].map(s => ({ steamID: s, score: 1000 })) },
    { id: 9, name: 'trust_tier', entries: [] }, { id: 10, name: 'report_box', entries: [] },
    { id: 15, name: 'endless_board', entries: [] }, { id: 11, name: 'endless_board_trio', entries: [] }, { id: 12, name: 'endless_board_quad', entries: [] },
    { id: BOARD.compDuo, name: 'endless_comp_duo', entries: [] }, { id: BOARD.compTrio, name: 'endless_comp_trio', entries: [] }, { id: BOARD.compQuad, name: 'endless_comp_quad', entries: [] },
    { id: BOARD.rAll, name: 'endless_rating_all', entries: (extraRating && extraRating.all) || [] },
    { id: BOARD.rSolo, name: 'endless_rating_solo', entries: (extraRating && extraRating.solo) || [] }, { id: BOARD.rDuo, name: 'endless_rating_duo', entries: [] },
    { id: BOARD.rTrio, name: 'endless_rating_trio', entries: [] }, { id: BOARD.rQuad, name: 'endless_rating_quad', entries: [] },
    { id: BOARD.tiercut, name: 'endless_tiercut', entries: tiercutRows || [] },
    { id: BOARD.vgate, name: 'version_gate', entries: [{ steamID: CARRIER, score: 2026100101 }] });
  return boards;
}
const postsTo = (r, boardId, kind) => r.posts.filter(x => new RegExp(kind || 'SetLeaderboardScore').test(x.url) && new RegExp('leaderboardid=' + boardId + '(&|$)').test(x.body));
const field = (w, name) => { const m = new RegExp('(?:^|&)' + name + '=([^&]*)').exec(w.body); return m ? decodeURIComponent(m[1]) : null; };
const detailsOf = (w) => { const m = /details=((?:%[0-9a-f]{2})+)/.exec(w.body); if (!m) return []; const bytes = m[1].split('%').filter(Boolean).map(h => parseInt(h, 16)); const out = []; for (let i = 0; i + 4 <= bytes.length; i += 4) out.push(bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16) | (bytes[i + 3] << 24)); return out; };

// ---- [8] e2e: settle-free tick -- the upkeep settles an idle run, the projection rewrites / deletes rows, the table ----
console.log('-- [8] e2e: points rows + the pass-line table on a settle-free tick --');
{
  const T0 = Date.now() - 3 * DAY;
  const hist = {};
  const placed = [], exp = {};
  for (let i = 0; i < 25; i++) { const sid = SID(100 + i); played({ hist }, P(sid), [i + 3, i + 3, i + 3, i + 3, i + 13], T0); placed.push(sid); }
  const sidIdle = SID(150);
  played({ hist }, P(sidIdle), [9, 9, 9, 9, 9, 9], T0);
  for (const sid of [SID(200), SID(201)]) played({ hist }, P(sid), [9, 9], T0);   // two runs: still in the placement (ELP version 6: three runs place)
  v.elpSettleAll({ hist }, 0, T0 + DAY);
  // the idle one: a seventh run, last seen 25 h ago, never final, no save point
  v.ratingHistUpsert({ hist }, P(sidIdle), 'solo', 0, 777, 2, Date.now() - 25 * 3600000, 0, 4321);
  for (const sid of placed) exp[sid] = v.ratingScoreOf({ hist }, P(sid), 0);
  const after = JSON.parse(JSON.stringify({ hist }));
  v.elpSettleAll(after, 0, Date.now());
  exp[sidIdle] = v.ratingScoreOf(after, P(sidIdle), 0);
  const stale = placed.concat([sidIdle]).map((sid) => ({ steamID: sid, score: 1, details: [0, 0, 0, 0] }))
    .concat([SID(200), SID(201)].map((sid) => ({ steamID: sid, score: 500, details: [9, 900, 2, 0] })))   // not placed (two runs): deleted
    .concat([{ steamID: SID(300), score: 777, details: [] }]);   // no history: deleted
  const solo = { runs: {}, wait: {}, ms: {}, held: {}, hist };
  // the same stale rows sit on the old solo board too: the job must not touch them there (O825: that board is no longer read or written)
  const r1 = runCron(world([], { all: stale, solo: stale }), { SOLO_FILE: solo });
  T('[8] run exits 0 (no fresh matches)', r1.code === 0, r1.out.slice(-600));
  const w1 = postsTo(r1, BOARD.rAll);
  const wrote = {}; for (const w of w1) wrote[field(w, 'steamid')] = { s: Number(field(w, 'score')), det: detailsOf(w) };
  T('[8] 26 placed players rewritten: score = points, details = the points row (ForceUpdate)', w1.length === 26 && placed.concat([sidIdle]).every((sid) => wrote[sid] && wrote[sid].s === exp[sid].score && JSON.stringify(wrote[sid].det) === JSON.stringify(exp[sid].details)) && w1.every((w) => field(w, 'scoremethod') === 'ForceUpdate'),
    'writes=' + w1.length + ' sample=' + JSON.stringify(wrote[sidIdle]) + ' exp=' + JSON.stringify(exp[sidIdle]));
  const hI = ((r1.state.SOLO_FILE || {}).hist || {})[P(sidIdle) + '|solo|0'], cI = ((r1.state.SOLO_FILE || {}).hist || {})[P(sidIdle) + '|all|0'];
  T('[8] the idle run (25 h, no save point) settled on the settle-free tick and the chain memory was saved', !!hI && !!cI && hI.runs.some((r) => r[0] === 777 && r[3] === 2) && cI.ring[0].mh === 4321 && /endless points solo /.test(r1.out), JSON.stringify(hI && hI.runs.slice(-2)));
  eq('[8] the three rows of no placed player deleted (two with two runs, one without history)', postsTo(r1, BOARD.rAll, 'DeleteLeaderboardScore').map((w) => field(w, 'steamid')).sort(), [SID(200), SID(201), SID(300)].sort());
  T('[8] O825: the four per-family boards are left alone -- nothing written, nothing deleted (the stale rows on the old solo board stay)', [BOARD.rSolo, BOARD.rDuo, BOARD.rTrio, BOARD.rQuad].every((id) => postsTo(r1, id).length === 0 && postsTo(r1, id, 'DeleteLeaderboardScore').length === 0)
    && !/provisioned endless_rating_(solo|duo|trio|quad)/.test(r1.out));
  const tc1 = postsTo(r1, BOARD.tiercut);
  T('[8] table published once, under the version_gate carrier account, score = UTC day of the (pinned) clock', tc1.length === 1 && field(tc1[0], 'steamid') === CARRIER && Number(field(tc1[0], 'score')) === 20261001, JSON.stringify(tc1.map((w) => w.body)));
  if (tc1.length) {
    const dec = v.tiercutDecode(Number(field(tc1[0], 'score')), detailsOf(tc1[0]));
    const hs = Object.values(v.elpHiddensOf(after, 'solo', 0));
    const want = v.elpLinesOf(hs, SOLO);
    // (O991: the table carries the PUBLISHED version -- 6 with the levers off; points-plan.js VER_OK is [8] since version 8, so a
    //   version 8 copy reads this table with rulesSame false: the constants are checked one by one instead)
    T('[8] v2 table: solo = the blend over the 26 placed (w = 6/180), duo..quad = the prior with N 0; the rules constants ride along', !!dec && dec.season === 0 && dec.ver === 6 && dec.gapUp === ELP.GAP_UP && dec.gapDown === ELP.GAP_DOWN && dec.stakeStep === ELP.STAKE_STEP && dec.spread === ELP.SPREAD && dec.byFam.solo.N === 26 && JSON.stringify(dec.byFam.solo.pass) === JSON.stringify(want.pass) && Math.abs(want.w - 6 / 180) < 1e-9
      && dec.byFam.duo.N === 0 && JSON.stringify(dec.byFam.duo.pass) === JSON.stringify(ELP.PRIOR.duo) && JSON.stringify(dec.byFam.quad.pass) === JSON.stringify(ELP.PRIOR.quad), JSON.stringify(dec));
    const tabs = (r1.state.SOLO_FILE || {}).elpTab || [];
    T('[8] the table is recorded in the chain memory (the settle reads the one in force)', tabs.length === 1 && tabs[0].day === 20261001 && tabs[0].season === 0 && JSON.stringify(tabs[0].byFam.solo.pass) === JSON.stringify(dec.byFam.solo.pass));
    T('[8] the summary line reports the field (numbers only: placed players, median points, median skill a family)', /rating summary \{"rated":26,"p50":\d+,"p50hidden100":\{"solo":\d+,"duo":\d+,"trio":\d+,"quad":\d+\}\}/.test(r1.out) && !new RegExp(SID(100)).test(r1.out.split('rating summary')[1] || ''));
    const current = placed.concat([sidIdle]).map((sid) => ({ steamID: sid, score: exp[sid].score, details: exp[sid].details }));
    const carrierRow = [{ steamID: CARRIER, score: 20261001, details: detailsOf(tc1[0]) }];
    const r2 = runCron(world([], { all: current }, carrierRow), { SOLO_FILE: r1.state.SOLO_FILE });
    T('[8] second tick, everything current: zero rating writes / deletes, table not republished (same day, same rules)', r2.code === 0 && postsTo(r2, BOARD.rAll).length === 0 && postsTo(r2, BOARD.rAll, 'DeleteLeaderboardScore').length === 0 && postsTo(r2, BOARD.tiercut).length === 0 && ((r2.state.SOLO_FILE || {}).elpTab || []).length === 1,
      r2.out.split('\n').filter((l) => /tiercut|rating|endless points/.test(l)).join(' | '));
    const r3 = runCron(world([], { all: current }, carrierRow), { SOLO_FILE: r1.state.SOLO_FILE }, { SEASON_NOW: '2026-10-02T00:00:01Z' });
    const tc3 = postsTo(r3, BOARD.tiercut);
    T('[8] next UTC day: recorded and republished (score 20261002) under the SAME account as the row on the board; rows untouched', r3.code === 0 && tc3.length === 1 && Number(field(tc3[0], 'score')) === 20261002 && field(tc3[0], 'steamid') === CARRIER && postsTo(r3, BOARD.rAll).length === 0 && ((r3.state.SOLO_FILE || {}).elpTab || []).length === 2, JSON.stringify(tc3.map((w) => w.body)));
    // a rules change (the recorded table was made under other rules) the same day: recorded again at once; the board row (an older
    //   prior's lines) differs -> republished the same day
    const s6 = JSON.parse(JSON.stringify(r1.state.SOLO_FILE)); s6.elpTab[0].key = 'old rules';
    const oldDet = detailsOf(tc1[0]).slice(); oldDet[8] += 1;
    const r6 = runCron(world([], { all: current }, [{ steamID: CARRIER, score: 20261001, details: oldDet }]), { SOLO_FILE: s6 });
    const tc6 = postsTo(r6, BOARD.tiercut), tabs6 = (r6.state.SOLO_FILE || {}).elpTab || [];
    T('[8] rules changed the same day: a new table recorded at once, the carrier row (other lines) republished the same day', r6.code === 0 && tc6.length === 1 && Number(field(tc6[0], 'score')) === 20261001 && tabs6.length === 2 && tabs6[1].key === v.elpTableKey(), JSON.stringify([tc6.length, tabs6.map((t) => t.key.slice(0, 12))]));
    const r4 = runCron(world([], { all: current }, []), { SOLO_FILE: r1.state.SOLO_FILE }, { TIERCUT_CARRIER_SID: SID(555) });
    const tc4 = postsTo(r4, BOARD.tiercut);
    T('[8] TIERCUT_CARRIER_SID pins the carrier account (an empty carrier board: published)', tc4.length === 1 && field(tc4[0], 'steamid') === SID(555));
    const noVg = world([], { all: current }, []).filter((b) => b.name !== 'version_gate');
    const r5 = runCron(noVg, { SOLO_FILE: r1.state.SOLO_FILE });
    T('[8] no carrier account available (no version_gate row, env unset): not published, run green, rows maintained', r5.code === 0 && postsTo(r5, BOARD.tiercut).length === 0 && /no carrier account/.test(r5.out));
    // season 1 (S1 opens 2026-12-01): the season boards, nobody placed yet (placement again), a season-1 table of the prior
    const r7 = runCron(world([], { all: current }, carrierRow), { SOLO_FILE: r1.state.SOLO_FILE }, { SEASON_NOW: '2099-01-01T00:10:00Z', SEASON_TABLE: LEGACY_TABLE });
    const tc7 = postsTo(r7, BOARD.tiercut), dec7 = tc7.length ? v.tiercutDecode(Number(field(tc7[0], 'score')), detailsOf(tc7[0])) : null;
    T('[8] season 1: the season-1 points board is resolved, the season-0 rows are not touched, no row written (nobody placed in season 1)', r7.code === 0 && /season board created: endless_rating_all_s1 /.test(r7.out) && !/season board created: endless_rating_(solo|duo|trio|quad)_s1/.test(r7.out) && postsTo(r7, BOARD.rAll).length === 0 && postsTo(r7, BOARD.rAll, 'DeleteLeaderboardScore').length === 0
      && Array.from(r7.out.matchAll(/season board created: endless_rating_[a-z]+_s1 id=(\d+)/g)).map((mm) => mm[1]).every((id) => postsTo(r7, id).length === 0 && postsTo(r7, id, 'DeleteLeaderboardScore').length === 0),
      r7.out.split('\n').filter((l) => /rating|tiercut/.test(l)).join(' | '));
    T('[8] season 1: a season-1 table of the prior lines (N 0) published on day 20990101', !!dec7 && dec7.season === 1 && dec7.day === 20990101 && dec7.byFam.solo.N === 0 && JSON.stringify(dec7.byFam.solo.pass) === JSON.stringify(SOLO), JSON.stringify(dec7));
  }
}

// ---- [9] e2e settle: a duo competitive run over two segments, the second final ----
console.log('-- [9] e2e: a settled duo run -> history -> placement run 1 --');
{
  const sidPair = (sid) => { const b = BigInt(sid); return [Number(b & 0xFFFFFFFFn) | 0, Number((b >> 32n) & 0xFFFFFFFFn) | 0]; };
  const SEED = 9;
  function rec7(hash, seat, ros, sd, ed, flags) {
    const pc = ros.length;
    const d = [0xB1, 3, 7, hash | 0, SEED, seat, 0, 0, pc, 900];
    for (let i = 0; i < pc; i++) d.push([400, 300][i]);
    d.push(0);
    for (const s of ros) { const p = sidPair(s); d.push(p[0], p[1]); }
    d.push(sd | 0, ed | 0, 0, 0, 0, flags | 0);
    return d;
  }
  function start7(hash, seat, ros) {
    const pc = ros.length;
    const d = [0xB2, 1, 7, hash | 0, SEED, seat, 0, 0, pc, 0];
    for (let i = 0; i < pc; i++) d.push(0);
    d.push(0);
    for (const s of ros) { const p = sidPair(s); d.push(p[0], p[1]); }
    return d;
  }
  const seg = (hash, ros, sd, ed, fl) => ros.map((sid, i) => ({ sid, d: start7(hash, i, ros) })).concat(ros.map((sid, i) => ({ sid, d: rec7(hash, i, ros, sd, ed, attest.SEG_COMP | (fl | 0)) })));
  const ros = [SID(1), SID(2)];
  const rows1 = seg(0x4a01, ros, 0, 5);
  const r1 = runCron(world(rows1), null);
  T('[9] first sighting: paced (nothing settled yet), run green', r1.code === 0 && /endless-comp-pacing/.test(r1.out), r1.out.slice(-400));
  const r2 = runCron(world(rows1), advance(r1.state, 10 * 60000));
  const key = v.teamRunKey(ros, 0, SEED), rid = v.ratingRunId(key);
  const hA = ((r2.state.SOLO_FILE || {}).hist || {})[P(SID(1)) + '|duo|0'], hB = ((r2.state.SOLO_FILE || {}).hist || {})[P(SID(2)) + '|duo|0'];
  T('[9] ten minutes later the segment settles: both writers get the duo run at depth 5 with the run seed, not final, not settled', r2.code === 0 && /endless-comp settle/.test(r2.out) && hA && hB && hA.runs.length === 1 && hA.runs[0][0] === rid && hA.runs[0][1] === 5 && hA.runs[0][8] === SEED && hA.runs[0][7] === 0 && hA.runs[0][3] === 0 && hB.runs[0][1] === 5,
    JSON.stringify([hA, hB]) + ' ' + r2.out.split('\n').filter((l) => /endless-comp|rating/.test(l)).join(' | '));
  T('[9] the history has no steamID (pid-keyed, like the chain memory)', !JSON.stringify((r2.state.SOLO_FILE || {}).hist).includes(SID(1)));
  const rows2 = rows1.concat(seg(0x4a02, ros, 5, 10, F));
  const r3 = runCron(world(rows2), advance(r2.state, 10 * 60000));
  const r4 = runCron(world(rows2), advance(r3.state, 10 * 60000));
  const hA4 = ((r4.state.SOLO_FILE || {}).hist || {})[P(SID(1)) + '|duo|0'], hB4 = ((r4.state.SOLO_FILE || {}).hist || {})[P(SID(2)) + '|duo|0'], cA4 = ((r4.state.SOLO_FILE || {}).hist || {})[P(SID(1)) + '|all|0'];
  T('[9] the final segment (5 -> 10) raises the same run and ends it: settled for both as placement run 1 (d 0, a target), a receipt of 0 keyed by the run seed',
    r3.code === 0 && r4.code === 0 && hA4 && hB4 && cA4 && hA4.runs.length === 1 && hA4.runs[0][1] === 10 && hA4.runs[0][3] === 2 && hA4.runs[0][4] === 0 && hA4.runs[0][5] >= 1 && cA4.n === 1 && !cA4.placed
      && cA4.ring.length === 1 && cA4.ring[0].mh === SEED && cA4.ring[0].delta === 0 && hB4.runs[0][3] === 2,
    JSON.stringify([hA4, hB4, cA4]) + ' ' + r4.out.split('\n').filter((l) => /endless-comp|endless points/.test(l)).join(' | '));
  T('[9] nobody placed after one run -> no row written (the points board, the old duo board)', postsTo(r4, BOARD.rAll).length === 0 && postsTo(r4, BOARD.rDuo).length === 0);
  const tm2 = ((r2.state.SOLO_FILE || {}).elpTeam || {})[String(rid)], tm4 = ((r4.state.SOLO_FILE || {}).elpTeam || {})[String(rid)];
  T('[9] O803: the lane recorded the run\'s roster by run id (both pids, duo, season 0) on the first segment, and the settle froze the team level (nobody with a skill: null, has) -- the entry rides the chain memory',
    !!tm2 && JSON.stringify(tm2.r) === JSON.stringify([P(SID(1)), P(SID(2))].sort()) && tm2.fam === 'duo' && tm2.s === 0 && !tm2.has && !!tm4 && tm4.has === 1 && tm4.h === null && /team level none/.test(r4.out), JSON.stringify([tm2, tm4]));
  T('[9] O803: the roster entry has no steamID either', !JSON.stringify((r4.state.SOLO_FILE || {}).elpTeam).includes(SID(1)));
}

// ---- [11] O803: the one target of a team run (the frozen team level) ----
console.log('-- [11] O803 team runs: the roster by run id, the frozen team level, one T for every seat --');
// the pair: A (placed, five duo runs at 20 = skill 2000) and B (placed, five at 8 = 800) share run RID at depth 14; the team level
//   1400 gives T = targetOf(.., 1400); A settles first, B a day later after two deep runs of his own (his skill moves to 1440)
const DUO = ELP.PRIOR.duo;
function teamWorld(m) {
  const now = 100 * DAY, st = { hist: {} };
  const play = (p, depths, t0) => depths.forEach((d, i) => m.ratingHistUpsert(st, p, 'duo', 0, 100 + i, d, t0 + i * 60000, F, 500 + i));
  play('A', [20, 20, 20, 20, 20], now - 5 * DAY); play('B', [8, 8, 8, 8, 8], now - 5 * DAY);
  m.elpSettleAll(st, 0, now - 4 * DAY);
  return { st, now };
}
// A's record first (t1), B's record of the same run a day later (t3), B's two own runs (t2) in between
function teamScenario(m, opts) {
  const { st, now } = teamWorld(m), RID = 9001, t1 = now - 3 * DAY, t2 = now - 2 * DAY, t3 = now - DAY;
  m.ratingHistUpsert(st, 'A', 'duo', 0, RID, 14, t1, F, 777);
  if (!(opts && opts.noNote)) m.elpTeamNote(st, RID, ['A', 'B'], 'duo', 0, t1);
  const d1 = m.elpSettleAll(st, 0, t1 + 60000);
  m.ratingHistUpsert(st, 'B', 'duo', 0, 300, 40, t2, F, 900); m.ratingHistUpsert(st, 'B', 'duo', 0, 301, 40, t2 + 60000, F, 901);
  const d2 = m.elpSettleAll(st, 0, t2 + 120000);
  m.ratingHistUpsert(st, 'B', 'duo', 0, RID, 14, t3, F, 777);
  if (!(opts && opts.noNote)) m.elpTeamNote(st, RID, ['A', 'B'], 'duo', 0, t3);
  const d3 = m.elpSettleAll(st, 0, now);
  return { st, RID, a: d1.find((x) => x.runId === RID && x.k === 'A|duo|0'), b: d3.find((x) => x.runId === RID && x.k === 'B|duo|0'), mid: d2, now };
}
{
  const sc = teamScenario(v), { st, RID, a, b } = sc;
  const Tw = PP.targetOf(0, DUO, 777, 1400, false);
  T('[11] A settles first: his target = targetOf(.., teamHiddenOf([2000, 800]) = 1400) = ' + Tw + ' (own skill would give ' + PP.targetOf(0, DUO, 777, 2000, false) + '); the team level is frozen in the entry (h 1400, has)',
    !!a && a.T === Tw && a.teamH === 1400 && st.elpTeam && st.elpTeam[String(RID)] && st.elpTeam[String(RID)].h === 1400 && st.elpTeam[String(RID)].has === 1, JSON.stringify([a, st.elpTeam]));
  const hB2 = PP.hiddenOf([40, 40, 8, 8, 8, 8, 8]), th2 = PP.teamHiddenOf([2000, hB2]);
  T('[11] in between B settles two runs of his own (40 / 40): his skill moves 800 -> ' + hB2 + ' (their targets read his own skill: no roster)', sc.mid.length === 2 && sc.mid.every((x) => x.teamH === undefined) && hB2 === 1440 && st.hist['B|duo|0'].runs.filter((r) => r[3]).length === 8, JSON.stringify(sc.mid));
  T('[11] B settles the shared run a day later: the SAME target ' + Tw + ' (the frozen level, not teamHiddenOf([2000, ' + hB2 + ']) = ' + th2 + ' -> ' + PP.targetOf(0, DUO, 777, th2, false) + ')', !!b && b.T === Tw && b.teamH === 1400 && b.T === a.T && PP.targetOf(0, DUO, 777, th2, false) !== Tw, JSON.stringify(b));
  const hA = st.hist['A|duo|0'], hB = st.hist['B|duo|0'], rA = hA.runs.find((r) => r[0] === RID), rB = hB.runs.find((r) => r[0] === RID), cA = st.hist['A|all|0'], cB = st.hist['B|all|0'];
  T('[11] both passed (14 >= ' + Tw + '): their d differ (own tier / own skill: A ' + rA[4] + ', B ' + rB[4] + ') and keep one sign; receipts keyed by the run seed 777 for both', a.pass && b.pass && rA[4] > 0 && rB[4] > 0 && rA[4] !== rB[4] && rA[5] === Tw && rB[5] === Tw
    && cA.ring.some((e) => e.mh === 777 && e.delta === rA[4]) && cB.ring.some((e) => e.mh === 777 && e.delta === rB[4]), JSON.stringify([rA, rB]));
  // a miss for both: the same run at depth 5 (below T) with another seed -> both lose, by different amounts
  {
    const { st: s2, now: n2 } = teamWorld(v), RID2 = 9002, t = n2 - DAY;
    v.ratingHistUpsert(s2, 'A', 'duo', 0, RID2, 5, t, F, 778); v.ratingHistUpsert(s2, 'B', 'duo', 0, RID2, 5, t, F, 778); v.elpTeamNote(s2, RID2, ['A', 'B'], 'duo', 0, t);
    const dd = v.elpSettleAll(s2, 0, n2), xa = dd.find((x) => x.k === 'A|duo|0'), xb = dd.find((x) => x.k === 'B|duo|0');
    T('[11] the same run missed by the team (depth 5 < T ' + xa.T + '): both lose (A ' + xa.d + ' / B ' + xb.d + '), one T, different d', xa.T === xb.T && xa.T === PP.targetOf(0, DUO, 778, 1400, false) && !xa.pass && !xb.pass && xa.d < 0 && xb.d < 0 && xa.d !== xb.d, JSON.stringify([xa, xb]));
  }
  // a placing seat: C has no duo run yet, D is placed at 2000; the team level = teamHiddenOf([null, 2000]) = 2000 -> C's target reads it,
  //   C's seed (his third run: ELP version 6) reads his own runs
  {
    const now = 100 * DAY, s3 = { hist: {} };
    [20, 20, 20, 20, 20].forEach((d, i) => v.ratingHistUpsert(s3, 'D', 'duo', 0, 100 + i, d, now - 5 * DAY + i * 60000, F, 500 + i)); v.elpSettleAll(s3, 0, now - 4 * DAY);
    const t = now - DAY;
    v.ratingHistUpsert(s3, 'C', 'duo', 0, 9003, 18, t, F, 779); v.ratingHistUpsert(s3, 'D', 'duo', 0, 9003, 18, t, F, 779); v.elpTeamNote(s3, 9003, ['C', 'D'], 'duo', 0, t);
    const dd = v.elpSettleAll(s3, 0, now), xc = dd.find((x) => x.k === 'C|duo|0'), xd = dd.find((x) => x.k === 'D|duo|0');
    T('[11] a placing seat (no duo run yet) beside a placed one: the team level is the placed seat\'s (' + xc.teamH + '), both read T ' + xc.T + ' (not the silver line ' + PP.targetOf(0, DUO, 779, null, true) + '); the placing seat moves no points (d 0)',
      xc.teamH === 2000 && xc.T === xd.T && xc.T === PP.targetOf(0, DUO, 779, 2000, true) && xc.d === 0 && !s3.hist['C|all|0'].placed, JSON.stringify([xc, xd]));
    // C plays two more team runs with D (deep, 30): the third seeds from C's OWN three runs (the lowest left out), not from the team level
    let d5 = [];   // one settle per run (as the job sees them): each run's team level reads the runs settled before it
    for (let i = 0; i < 2; i++) { const rid = 9010 + i, tt = now - DAY + (i + 1) * 3600000; v.ratingHistUpsert(s3, 'C', 'duo', 0, rid, 30, tt, F, 800 + i); v.ratingHistUpsert(s3, 'D', 'duo', 0, rid, 30, tt, F, 800 + i); v.elpTeamNote(s3, rid, ['C', 'D'], 'duo', 0, tt); d5 = v.elpSettleAll(s3, 0, tt + 1); }
    const hc = s3.hist['C|all|0'], last = d5.filter((x) => x.k === 'C|duo|0').pop(), three = [30, 30, 18].map((d) => ['duo', d]);
    //   the team level of that third run: C's two runs before it (the plain mean, 24.0) and D's seven (five at 20, the 18, the 30: trimmed = 20.0) -> 22.0
    T('[11] the placing seat\'s third run seeds from his own three depths read on the solo scale with the lowest left out (elpSeedHidden of three duo runs = ' + PP.elpSeedHidden(three, ELP.PRIOR) + ': the two at 30; O825 / version 6), while its target read the team level ' + last.teamH,
      last && last.seeded && hc.placed === 1 && hc.n === 3 && hc.lp === Math.max.apply(null, v.elpCandidateTabs(s3, 0, now, now + DAY).map((tb) => PP.endlessSeedLp(PP.elpSeedHidden(three, tb), tb.solo))) && hc.seedRun[0] === 'duo'
      && PP.elpSeedHidden(three, ELP.PRIOR) === PP.elpConvert(3000, ELP.PRIOR.duo, ELP.PRIOR.solo) && last.teamH === 2200 && last.teamH === PP.teamHiddenOf([PP.hiddenOf([30, 18], 1), PP.hiddenOf([30, 18, 20, 20, 20, 20, 20])]), JSON.stringify([last, hc.lp]));
  }
  // nobody with a skill: two new seats -> the team level is null (frozen as null) and the target is the silver line
  {
    const now = 100 * DAY, s4 = { hist: {} }, t = now - DAY;
    v.ratingHistUpsert(s4, 'E', 'duo', 0, 9020, 9, t, F, 790); v.ratingHistUpsert(s4, 'F', 'duo', 0, 9020, 9, t, F, 790); v.elpTeamNote(s4, 9020, ['E', 'F'], 'duo', 0, t);
    const dd = v.elpSettleAll(s4, 0, now);
    T('[11] two seats without a run yet: the team level is null (frozen with has), both read the silver line + the offset', dd.length === 2 && dd.every((x) => x.teamH === null && x.T === PP.targetOf(0, DUO, 790, null, true)) && s4.elpTeam['9020'].has === 1 && s4.elpTeam['9020'].h === null, JSON.stringify([dd, s4.elpTeam]));
  }
  // no roster recorded = own skill (solo, the couch pair, a run that entered before the rule)
  {
    const { st: s5, now: n5 } = teamWorld(v), t = n5 - DAY;
    v.ratingHistUpsert(s5, 'A', 'duo', 0, 9030, 14, t, F, 791); v.ratingHistUpsert(s5, 'B', 'duo', 0, 9030, 14, t, F, 791);
    const dd = v.elpSettleAll(s5, 0, n5), xa = dd.find((x) => x.k === 'A|duo|0'), xb = dd.find((x) => x.k === 'B|duo|0');
    T('[11] no roster recorded for the run: each seat reads his own skill, as before (A ' + xa.T + ' / B ' + xb.T + '), teamH undefined', xa.teamH === undefined && xb.teamH === undefined && xa.T === PP.targetOf(0, DUO, 791, 2000, false) && xb.T === PP.targetOf(0, DUO, 791, 800, false) && xa.T !== xb.T, JSON.stringify([xa, xb]));
    T('[11] elpTeamNote records team families only, two seats or more, sorted pids; a second note refreshes at and keeps the roster', v.elpTeamNote(s5, 1, ['x'], 'duo', 0, 5) === null && v.elpTeamNote(s5, 1, ['x', 'y'], 'solo', 0, 5) === null && v.elpTeamNote(s5, 1, ['x', 'y'], 'duoc', 0, 5) === null
      && JSON.stringify(v.elpTeamNote(s5, 2, ['y', 'x'], 'trio', 1, 5)) === JSON.stringify({ r: ['x', 'y'], fam: 'trio', s: 1, at: 5, t0: 5 }) && v.elpTeamNote(s5, 2, ['y', 'x'], 'trio', 1, 9).at === 9 && s5.elpTeam['2'].t0 === 5 && JSON.stringify(s5.elpTeam['2'].r) === JSON.stringify(['x', 'y']));
  }
  // the member reading: settled runs first seen no later than the run, the run itself left out; placed / placing / none
  {
    const s6 = { hist: {} }, t0 = 1000;
    [5, 6, 7, 8, 9].forEach((d, i) => v.ratingHistUpsert(s6, 'G', 'duo', 0, 100 + i, d, t0 + i, F, 500 + i)); v.elpSettleAll(s6, 0, t0 + 10);
    v.ratingHistUpsert(s6, 'G', 'duo', 0, 200, 50, t0 + 20, F, 600); v.elpSettleAll(s6, 0, t0 + 30);
    T('[11] elpMemberHiddenBefore: the settled runs first seen no later than the run (the run itself left out; later runs do not count): five or more = hiddenOf, fewer = their plain mean -- whatever his placement is NOW (O825 review: the reading looks at those runs only)',
      v.elpMemberHiddenBefore(s6, 'G', 'duo', 0, 999, t0 + 15) === PP.hiddenOf([9, 8, 7, 6, 5]) && v.elpMemberHiddenBefore(s6, 'G', 'duo', 0, 200, t0 + 20) === PP.hiddenOf([9, 8, 7, 6, 5]) && v.elpMemberHiddenBefore(s6, 'G', 'duo', 0, 999, t0 + 25) === PP.hiddenOf([50, 9, 8, 7, 6, 5])
      && v.elpMemberHiddenBefore(s6, 'G', 'duo', 0, 999, t0 + 3) === 650 && PP.hiddenOf([8, 7, 6, 5], 1) === 650);   // four runs before the run: their plain mean, though he is placed by now
    const s7 = { hist: {} };
    [5, 6].forEach((d, i) => v.ratingHistUpsert(s7, 'K', 'duo', 0, 100 + i, d, t0 + i, F, 500 + i)); v.elpSettleAll(s7, 0, t0 + 10);
    T('[11] elpMemberHiddenBefore: placing -> the plain mean of the runs so far (minRuns 1); none settled yet -> null; no entry -> null',
      v.elpMemberHiddenBefore(s7, 'K', 'duo', 0, 999, t0 + 15) === 550 && v.elpMemberHiddenBefore(s7, 'K', 'duo', 0, 999, t0 - 1) === null && v.elpMemberHiddenBefore(s7, 'Z', 'duo', 0, 999, t0 + 15) === null);
  }
  // expiry
  {
    const now = 100 * DAY, s8 = { hist: {} };
    v.elpTeamNote(s8, 1, ['a', 'b'], 'duo', 0, now - (R.TAB_DAYS + 1) * DAY);   // old, nobody carries it
    v.elpTeamNote(s8, 2, ['a', 'b'], 'duo', 0, now - (R.TAB_DAYS + 1) * DAY); v.ratingHistUpsert(s8, 'b', 'duo', 0, 2, 3, now - (R.TAB_DAYS + 1) * DAY, SUS, 7);   // old, b still carries it (a save point open)
    v.elpTeamNote(s8, 3, ['a', 'b'], 'duo', 0, now - DAY);   // fresh
    v.elpTeamNote(s8, 4, ['a', 'b'], 'duo', 1, now - (R.TAB_DAYS + 1) * DAY); v.ratingHistUpsert(s8, 'b', 'duo', 1, 4, 3, now - (R.TAB_DAYS + 1) * DAY, SUS, 7);   // old, another season (never settles)
    v.elpSettleAll(s8, 0, now);
    eq('[11] expiry at the end of elpSettleAll: older than TAB_DAYS and nobody of the current season still carries the run -> gone; still carried -> kept; fresh -> kept; an ended season\'s -> gone', Object.keys(s8.elpTeam).sort(), ['2', '3']);
    T('[11] elpTeamTrim on a state without the field / an empty pending set', v.elpTeamTrim({}, now) === 0 && v.elpTeamTrim({ elpTeam: { 9: { at: 0 } } }, now) === 1);
  }
  // mutations (the loader of [10])
  {
    const ROOT = path.join(__dirname, '..').replace(/\\/g, '/');
    const mutant = (pairs) => {
      let m = SRC;
      for (const [good, badS] of pairs) { if (m.indexOf(good) < 0) throw new Error('mutation anchor missing: ' + good.slice(0, 90)); m = m.split(good).join(badS); }
      m = m.replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/__dirname/g, JSON.stringify(ROOT));
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'endless-rating-o803-'));
      const p = path.join(dir, 'validate.js'); fs.writeFileSync(p, m);
      try { delete require.cache[p]; return require(p); } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} }
    };
    const sameT = (m) => { const r = teamScenario(m); return !!r.a && !!r.b && r.a.T === r.b.T && r.a.T === PP.targetOf(0, DUO, 777, 1400, false); };
    T('[11] baseline holds: both seats read the frozen team level', sameT(v));
    // the memo: between the two seats' settles, late segments raise two of B's runs from BEFORE the shared run (8 -> 40: his skill then
    //   reads 1867, not 800) -- the frozen level keeps the target A already settled against
    const memoT = (m) => { const { st, now } = teamWorld(m), RID = 9001, t1 = now - 3 * DAY, t3 = now - DAY;
      m.ratingHistUpsert(st, 'A', 'duo', 0, RID, 14, t1, F, 777); m.elpTeamNote(st, RID, ['A', 'B'], 'duo', 0, t1); const a = m.elpSettleAll(st, 0, t1 + 60000).find((x) => x.runId === RID);
      m.ratingHistUpsert(st, 'B', 'duo', 0, 100, 40, t1 + 120000, F, 500); m.ratingHistUpsert(st, 'B', 'duo', 0, 101, 40, t1 + 120000, F, 501);
      m.ratingHistUpsert(st, 'B', 'duo', 0, RID, 14, t3, F, 777); m.elpTeamNote(st, RID, ['A', 'B'], 'duo', 0, t3); const b = m.elpSettleAll(st, 0, now).find((x) => x.runId === RID);
      return !!a && !!b && a.T === b.T && b.teamH === 1400 && PP.hiddenOf([8, 8, 8, 40, 40]) === 1867 && PP.targetOf(0, DUO, 777, PP.teamHiddenOf([2000, 1867]), false) !== a.T; };
    T('[11] the frozen level holds when a member\'s earlier runs move between the two seats\' settles (late segments raise two of them)', memoT(v));
    let red = false;
    try { red = !memoT(mutant([['  if (tm.has) return tm.h;', '']])); } catch (e) { red = /anchor missing/.test(e.message) ? (bad('[11] ' + e.message), false) : true; }
    T('[11] mutation "the memo dropped (the team level recomputed at every settle)" turns the second seat\'s T red (his raised runs would move it)', red);
    let red2 = false;
    try { red2 = !sameT(mutant([['tm.h = elpTeamPick(tm.r.map((p) => elpMemberReadings(st, p, fam, s, r[0] >>> 0, at, nowMs, ctx)), elpCandidateTabs(st, s, at, nowMs).map((tb) => tb[fam]));', 'tm.h = elpMemberHiddenBefore(st, tm.r[0], fam, s, r[0] >>> 0, at, nowMs, ctx);']])); } catch (e) { red2 = /anchor missing/.test(e.message) ? (bad('[11] ' + e.message), false) : true; }
    T('[11] mutation "the team level read from one seat" turns the target red', red2);
    let red3 = false;
    try { red3 = !sameT(mutant([['const ths = teamH !== undefined ? [teamH] : ', 'const ths = false ? [teamH] : ']])); } catch (e) { red3 = /anchor missing/.test(e.message) ? (bad('[11] ' + e.message), false) : true; }
    T('[11] mutation "the target reads the own skill again" turns it red', red3);
  }
}

// ---- [12] Q395 / RC2-01: a team's two runs settled in one pass freeze the same team level as in two passes ----
console.log('-- [12] Q395: two runs of a team in one settle pass = in two passes --');
{
  // the cloud audit's case (archive/CLOUD_AUDIT_RC2_2026-11 RC2-01, the fixed point): X and Y five duo runs at 14-16 each, then the
  //   team run A (depth 2) and right after it B (depth 12). Two passes: A settles alone, B next time. One pass: both at once, the
  //   entries walked one by one -- before the fix B's level was frozen while the later entry still held A unsettled (1459, not 1450).
  //   order = which member's entry the pass walks first (the entries keep the order they entered the chain memory)
  const now = 100 * DAY;
  function pairWorld(m, order, depths) {
    const st = { hist: {} };
    for (const p of order) (depths[p] || []).forEach((d, i) => m.ratingHistUpsert(st, p, 'duo', 0, (p === order[0] ? 100 : 200) + i, d, now - 10 * DAY + i * 60000, F, (p === order[0] ? 500 : 600) + i));
    m.elpSettleAll(st, 0, now - 9 * DAY);
    return st;
  }
  const ing = (m, st, members, rid, d, seed, t, flags) => { for (const p of members) m.ratingHistUpsert(st, p, 'duo', 0, rid, d, t, flags == null ? F : flags, seed); m.elpTeamNote(st, rid, members.slice(), 'duo', 0, t); };
  // two runs A then B of the roster; split = A settles in a pass of its own; returns { sameT, lvlB, Tb, d (per member) }
  function twoRuns(m, order, depths, run, split) {
    const st = pairWorld(m, order, depths), tA = now - 600000, tB = split === 'tie' ? tA : now - 120000;
    ing(m, st, order, 7001, run.dA, run.sA, tA);
    if (split === true) m.elpSettleAll(st, 0, tA + 1000);
    ing(m, st, order, 9001, run.dB, run.sB, tB);
    const o = m.elpSettleAll(st, 0, now), b = o.filter((x) => x.runId === 9001), a = o.filter((x) => x.runId === 7001);
    return { st, a, b, lvlB: b.length ? b[0].teamH : undefined, Tb: b.length ? b[0].T : undefined, oneT: new Set(b.map((x) => x.T)).size === 1,
      d: order.map((p) => (st.hist[v.ratingHistKey(p, 'duo', 0)].runs.find((r) => r[0] === 9001) || [])[4]) };
  }
  const FIX = { X: [14, 15, 16, 15, 14], Y: [14, 15, 16, 15, 14] }, RUN = { dA: 2, sA: 4242, dB: 12, sB: 5151 };
  for (const order of [['X', 'Y'], ['Y', 'X']]) {
    const two = twoRuns(v, order, FIX, RUN, true), one = twoRuns(v, order, FIX, RUN, false);
    const want = PP.teamHiddenOf(order.map((p) => PP.hiddenOf([2].concat(FIX[p].slice().reverse()))));
    T('[12] fixed point, entries ' + order.join(' then ') + ': one pass freezes B\'s team level ' + one.lvlB + ' = two passes ' + two.lvlB + ' = every member\'s skill with A counted (' + want + '); one T ' + one.Tb + ', the same d',
      one.lvlB === two.lvlB && one.lvlB === want && one.Tb === two.Tb && one.oneT && two.oneT && JSON.stringify(one.d) === JSON.stringify(two.d), JSON.stringify([one.lvlB, two.lvlB, want, one.d, two.d]));
  }
  // a sweep: duo / trio, histories of 0..8 runs (placing seats included, the fifth run placing inside the pass), both entry orders
  let s0 = 20261110;
  const rnd = () => { s0 = (Math.imul(s0, 1103515245) + 12345) >>> 0; return s0 / 4294967296; };
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  function sweep(m, n) {
    let diff = 0, first = null;
    for (let t = 0; t < n; t++) {
      const size = ri(2, 3), names = ['M0', 'M1', 'M2'].slice(0, size), depths = {};
      for (const p of names) depths[p] = Array.from({ length: ri(0, 8) }, () => ri(1, 30));
      const run = { dA: ri(0, 30), sA: ri(1, 2 ** 31 - 1), dB: ri(0, 30), sB: ri(1, 2 ** 31 - 1) };
      const order = rnd() < 0.5 ? names : names.slice().reverse();
      const multi = (mm, sp) => { const st = { hist: {} }; for (const p of order) (depths[p] || []).forEach((d, i) => mm.ratingHistUpsert(st, p, 'duo', 0, 100 * (1 + names.indexOf(p)) + i, d, now - 10 * DAY + i * 60000, F, 500 + 100 * names.indexOf(p) + i)); mm.elpSettleAll(st, 0, now - 9 * DAY);
        const tA = now - 600000, tB = now - 120000; ing(mm, st, order, 7001, run.dA, run.sA, tA); if (sp) mm.elpSettleAll(st, 0, tA + 1000); ing(mm, st, order, 9001, run.dB, run.sB, tB);
        const o = mm.elpSettleAll(st, 0, now).filter((x) => x.runId === 9001);
        return JSON.stringify({ h: o.length ? o[0].teamH : 'none', T: o.map((x) => x.T), d: order.map((p) => (st.hist[mm.ratingHistKey(p, 'duo', 0)].runs.find((r) => r[0] === 9001) || [])[4]) }); };
      const a = multi(m, true), b = multi(m, false);
      if (a !== b) { diff++; if (!first) first = { depths, run, order, two: a, one: b }; }
    }
    return { diff, first };
  }
  { const r = sweep(v, 400); T('[12] sweep 400 rosters (duo / trio, 0..8 runs each, both entry orders): one pass = two passes for B\'s level, every T and every d (' + r.diff + ' differ)', r.diff === 0, JSON.stringify(r.first)); }
  // two runs first seen in the same pass (the same instant): A's level counts nothing of B (it came after A in every list)
  {
    const one = twoRuns(v, ['X', 'Y'], FIX, RUN, 'tie'), wantA = PP.teamHiddenOf(['X', 'Y'].map((p) => PP.hiddenOf(FIX[p].slice().reverse())));
    T('[12] A and B first seen at the same instant: A\'s level is the skill before A (' + wantA + '), B\'s counts A', one.a.length === 2 && one.a[0].teamH === wantA && one.lvlB === PP.teamHiddenOf(['X', 'Y'].map((p) => PP.hiddenOf([2].concat(FIX[p].slice().reverse())))), JSON.stringify([one.a.map((x) => x.teamH), one.lvlB]));
  }
  // the reading itself: a member's run the pass will settle counts before the next run of his list; one that waits does not
  {
    const st = { hist: {} }, t0 = now - DAY;
    [8, 10, 12, 14, 16].forEach((d, i) => v.ratingHistUpsert(st, 'Q', 'duo', 0, 100 + i, d, t0 + i, F, 500 + i)); v.elpSettleAll(st, 0, t0 + 10);
    v.ratingHistUpsert(st, 'Q', 'duo', 0, 300, 20, t0 + 20, F, 700);   // final, not settled yet: this pass settles it
    v.ratingHistUpsert(st, 'Q', 'duo', 0, 301, 40, t0 + 30, SUS, 701);   // a save point open: waits
    const before300 = v.elpMemberHiddenBefore(st, 'Q', 'duo', 0, 300, t0 + 20, now), before301 = v.elpMemberHiddenBefore(st, 'Q', 'duo', 0, 301, t0 + 30, now), after = v.elpMemberHiddenBefore(st, 'Q', 'duo', 0, 999, t0 + 40, now);
    const w5 = PP.hiddenOf([16, 14, 12, 10, 8]), w6 = PP.hiddenOf([20, 16, 14, 12, 10, 8]), w7 = PP.hiddenOf([40, 20, 16, 14, 12, 10, 8]);
    T('[12] elpMemberHiddenBefore: the run itself never counts (' + before300 + '); a final run the pass settles counts before the next run (' + before301 + '); a run with a save point open does not (' + after + ', not ' + w7 + ')',
      w5 !== w6 && w6 !== w7 && before300 === w5 && before301 === w6 && after === w6, JSON.stringify([before300, before301, after, w5, w6, w7]));
    T('[12] elpRunReady / elpPendingSettles: final or a newer run or idle without a save; the pass\'s prefix stops at the first that waits',
      v.elpRunReady(st.hist['Q|duo|0'], 5, now) && !v.elpRunReady(st.hist['Q|duo|0'], 6, now) && JSON.stringify([...v.elpPendingSettles(st.hist['Q|duo|0'], now)]) === '[5]'
      && v.elpRunReady({ runs: [[1, 3, 0, 0, 0, 0, 0, 0, 1]] }, 0, R.IDLE_MS) && !v.elpRunReady({ runs: [[1, 3, 0, 0, 0, 0, 0, 2, 1]] }, 0, R.IDLE_MS) && !v.elpRunReady({ runs: [[1, 3, 0, 0, 0, 0, 0, 0, 1]] }, 0, R.IDLE_MS - 1));
  }
  // static: the settle loop and the reading share one predicate (they must not drift)
  {
    const sa = v.elpSettleAll.toString(), ps = v.elpPendingSettles.toString();
    T('[12] the settle loop and the member reading both decide through elpPendingSettles -> elpRunReady (no second copy of the condition)', /elpPassOrder\(/.test(sa) && /elpPendingSettles\(h, nowMs\)/.test(v.elpPassOrder.toString()) && /if \(!elpRunReady\(h, i, nowMs\)\) break;/.test(ps) && !/IDLE_MS/.test(sa) && !/IDLE_MS/.test(ps));
  }
  // mutations (the loader of [11])
  {
    const ROOT = path.join(__dirname, '..').replace(/\\/g, '/');
    const mutant = (pairs) => {
      let m = SRC;
      for (const [good, badS] of pairs) { if (m.indexOf(good) < 0) throw new Error('mutation anchor missing: ' + good.slice(0, 90)); m = m.split(good).join(badS); }
      m = m.replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/__dirname/g, JSON.stringify(ROOT));
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'endless-rating-q395-'));
      const p = path.join(dir, 'validate.js'); fs.writeFileSync(p, m);
      try { delete require.cache[p]; return require(p); } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} }
    };
    const fixedPointSame = (m) => ['XY', 'YX'].every((o) => { const ord = o.split(''); const a = twoRuns(m, ord, FIX, RUN, true), b = twoRuns(m, ord, FIX, RUN, false); return a.lvlB === b.lvlB && a.Tb === b.Tb; });
    let red = false;
    // O942: the pass now walks every player's runs by first seen, which settles a member's earlier run before the next team run
    //   freezes (one pass = two passes on its own): the reading's own fix is shown on the walk player by player it was made for
    try { const mm = mutant([['    const ok = j != null && (ix < 0 || j < ix);', '    const ok = false;'], ['const t = leftAt(x); if (!q || t < qt) { q = x; qt = t; }', 'const t = 0; if (!q) { q = x; qt = t; }']]); red = !fixedPointSame(mm) && sweep(mm, 200).diff > 0; } catch (e) { red = /anchor missing/.test(e.message) ? (bad('[12] ' + e.message), false) : true; }
    T('[12] mutation "only the runs settled already count" (the code before the fix, on the walk player by player) turns the fixed point and the sweep red', red);
    let red2 = false;
    try { const mm = mutant([['    const ok = j != null && (ix < 0 || j < ix);', '    const ok = j != null;']]); const one = twoRuns(mm, ['X', 'Y'], FIX, RUN, 'tie'); red2 = one.a[0].teamH !== PP.teamHiddenOf(['X', 'Y'].map((p) => PP.hiddenOf(FIX[p].slice().reverse()))); } catch (e) { red2 = /anchor missing/.test(e.message) ? (bad('[12] ' + e.message), false) : true; }
    T('[12] mutation "no cut at the run\'s place in the list" counts B inside A\'s level when both came at the same instant -> red', red2);
  }
}

// ---- [10] mutation self-checks (validate.js copies loaded in-process; main() only runs as the entry module) ----
console.log('-- [10] mutation self-checks --');
{
  const ROOT = path.join(__dirname, '..').replace(/\\/g, '/');
  const mutant = (pairs) => {
    let m = SRC;
    for (const [good, badS] of pairs) { if (m.indexOf(good) < 0) throw new Error('mutation anchor missing: ' + good.slice(0, 90)); m = m.split(good).join(badS); }
    m = m.replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/__dirname/g, JSON.stringify(ROOT));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'endless-rating-mut-'));
    const p = path.join(dir, 'validate.js'); fs.writeFileSync(p, m);
    try { delete require.cache[p]; return require(p); } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} }
  };
  const now = 100 * DAY;
  const scen = {
    finalSettles: (m) => { const st = { hist: {} }; m.ratingHistUpsert(st, 'x', 'solo', 0, 1, 5, now - 60000, F, 1); return m.elpSettleAll(st, 0, now).length === 1; },
    saveWaits: (m) => { const st = { hist: {} }; m.ratingHistUpsert(st, 'x', 'solo', 0, 1, 5, now - 3 * DAY, SUS, 1); return m.elpSettleAll(st, 0, now).length === 0; },
    newerSettles: (m) => { const st = { hist: {} }; m.ratingHistUpsert(st, 'x', 'solo', 0, 1, 5, now - 60000, 0, 1); m.ratingHistUpsert(st, 'x', 'solo', 0, 2, 5, now, 0, 2); return m.elpSettleAll(st, 0, now).length === 1; },
    bestCandidate: (m) => {
      const strict = [3, 8, 14, 20, 30, 45, 60], loose = [2, 5, 8, 12, 20, 30, 45];
      const st = { hist: {}, elpTab: [{ day: 1, season: 0, ms: now - 20 * DAY, key: m.elpTableKey(), byFam: { solo: { N: 300, pass: strict } } }, { day: 2, season: 0, ms: now - DAY / 2, key: m.elpTableKey(), byFam: { solo: { N: 300, pass: loose } } }] };
      [8, 8, 8, 8, 8].forEach((d, i) => m.ratingHistUpsert(st, 'x', 'solo', 0, 100 + i, d, now - 10 * DAY + i, F, 500 + i)); m.elpSettleAll(st, 0, now - DAY);
      const lp0 = st.hist['x|all|0'].lp; m.ratingHistUpsert(st, 'x', 'solo', 0, 400, 9, now - DAY, F, 77); m.elpSettleAll(st, 0, now);
      const each = [strict, loose].map((ls) => PP.endlessSettle(lp0, 9 >= PP.targetOf(lp0, ls, 77, 800, false), 800, ls, PP.targetOffset(77)).nv);
      return st.hist['x|all|0'].lp === Math.max.apply(null, each);
    },
    // ELP version 6: the third run seeds from the three with the lowest left out -- 4, 12, 7 -> (12 + 7) / 2 = 9.5
    //   (the third run itself seeds -- its settle says so; a placement that only the no-run seeding of the pass completes is the mutation below)
    seedOverAll: (m) => { const st = { hist: {} }; [4, 12, 7].forEach((d, i) => m.ratingHistUpsert(st, 'x', 'solo', 0, 100 + i, d, now - DAY + i, F, 500 + i)); const out = m.elpSettleAll(st, 0, now); const c = st.hist['x|all|0']; return c.placed === 1 && c.lp === PP.endlessSeedLp(950, SOLO) && out.length === 3 && out[2].runId === 102 && out[2].seeded === true && !out[2].noRun; },
    skillBefore: (m) => {
      // nine runs 12..28 (skill 2000 = diamond); a platinum player misses with a 0: the skill of the runs before (diamond) protects
      //   and halves the loss; counting the run itself (1900 = platinum) would not
      const st = { hist: {} }; [12, 14, 16, 18, 20, 22, 24, 26, 28].forEach((d, i) => m.ratingHistUpsert(st, 'x', 'solo', 0, 100 + i, d, now - 2 * DAY + i, F, 500 + i)); m.elpSettleAll(st, 0, now);
      const h = st.hist['x|all|0']; h.lp = 3500; m.ratingHistUpsert(st, 'x', 'solo', 0, 200, 0, now - DAY, F, 900); m.elpSettleAll(st, 0, now);
      return h.lp === PP.endlessSettle(3500, false, 2000, SOLO, PP.targetOffset(900)).nv && PP.endlessSettle(3500, false, 2000, SOLO, PP.targetOffset(900)).nv !== PP.endlessSettle(3500, false, 1900, SOLO, PP.targetOffset(900)).nv;
    },
    receiptBySeed: (m) => { const st = { hist: {} }; m.ratingHistUpsert(st, 'x', 'solo', 0, 1, 5, now - 60000, F, 4321); m.elpSettleAll(st, 0, now); return st.hist['x|all|0'].ring[0].mh === 4321; },
    refund: (m) => {
      const st = { hist: {} }; [10, 10, 10, 10, 10, 30].forEach((d, i) => m.ratingHistUpsert(st, 'x', 'solo', 0, 100 + i, d, now - DAY + i, F, 500 + i)); m.elpSettleAll(st, 0, now);
      const h = st.hist['x|solo|0'], c = st.hist['x|all|0'], lp0 = c.lp, d = h.runs[5][4]; m.ratingHistRemove(st, 'x', 'solo', 0, 105); return d !== 0 && c.lp === lp0 - d;
    },
    unplace: (m) => { const st = { hist: {} }; [10, 10, 10, 10, 10].forEach((d, i) => m.ratingHistUpsert(st, 'x', 'solo', 0, 100 + i, d, now - DAY + i, F, 500 + i)); m.elpSettleAll(st, 0, now); m.ratingHistRemove(st, 'x', 'solo', 0, 102); return !st.hist['x|all|0'].placed; },   // 102 = the seeding run (the third)
    goneRefund: (m) => {
      // 16 runs: the 6 oldest leave the window, run 105 (the first rated one) among them; its conviction still refunds its points
      const st = { hist: {} }; for (let i = 0; i < 16; i++) m.ratingHistUpsert(st, 'x', 'solo', 0, 100 + i, 10, now - DAY + i, F, 500 + i); m.elpSettleAll(st, 0, now);
      const h = st.hist['x|solo|0'], c = st.hist['x|all|0'], g = (h.gone || []).find((x) => x[0] === 105), lp0 = c.lp;
      const dd = g ? g[1] : null; m.ratingHistRemove(st, 'x', 'solo', 0, 105);
      return dd != null && dd !== 0 && c.lp === lp0 - dd;
    },
    liveLines: (m) => { const many = []; for (let i = 0; i < 200; i++) many.push((i + 1) * 100); return JSON.stringify(m.elpLinesOf(many, SOLO).pass) === JSON.stringify([41, 106, 146, 171, 187, 196, 202]); },
  };
  const cases = [
    ['a final run waits', 'finalSettles', [['return !!(((r[7] | 0) & 1) || newer ||', 'return !!(newer ||']]],   // elpRunReady (Q395: the one predicate)
    ['an open save point settles at idle', 'saveWaits', [['(idle && !((r[7] | 0) & 2))', 'idle']]],
    ['a newer run does not settle the one before', 'newerSettles', [['((r[7] | 0) & 1) || newer || (idle', '((r[7] | 0) & 1) || (idle']]],
    ['the worst line set taken', 'bestCandidate', [['if (!best || sl.nv > best.sl.nv) best = { sl, t };', 'if (!best || sl.nv < best.sl.nv) best = { sl, t };']]],
    ['the seed without the seeding run', 'seedOverAll', [['const all = [[fam, depth]].concat(elpSettledRuns(st, p, s));', 'const all = elpSettledRuns(st, p, s);']]],
    ['the trimmed mean at the seed (three runs = the middle one)', 'seedOverAll', [['pointsPlan.endlessSeedLp(pointsPlan.elpSeedHidden(all, tb), tb.solo)', "pointsPlan.endlessSeedLp(pointsPlan.elpHiddenFor('solo', all, tb), tb.solo)"]]],
    ['the placement still takes five runs', 'seedOverAll', [['    if (((c.n | 0) + 1) >= ELP.MIN_RUNS) {', '    if (((c.n | 0) + 1) >= ELP.MIN_RUNS_OLD) {']]],
    ['the skill counts the run being settled', 'skillBefore', [['      const H = before === null ? rowH : pointsPlan.elpHiddenFor(fam, before, tb, undefined, mn);', '      const H = before === null ? rowH : pointsPlan.elpHiddenFor(fam, [[fam, depth]].concat(before), tb, undefined, mn);']]],
    ['receipts keyed by the run id', 'receiptBySeed', [['c.ring = receiptPush(c.ring || [], elpRunRk(s, r[8]), d, flags, 0xff);', 'c.ring = receiptPush(c.ring || [], r[0] | 0, d, flags, 0xff);']]],
    ['a conviction keeps the points', 'refund', [['const nv = Math.max(0, Math.min(LP_MAX, (c.lp | 0) - d));', 'const nv = c.lp | 0;']]],
    ['a convicted seeding run keeps the placement', 'unplace', [['if (c.placed && Array.isArray(c.seedRun) && c.seedRun[0] === fam && (c.seedRun[1] >>> 0) === runId) {', 'if (false) {']]],
    ['runs out of the window forgotten (no refund)', 'goneRefund', [['(h.gone = h.gone || []).push(g[3] === 2 ? [g[0] >>> 0, g[4] | 0, g[8] | 0, 1] : [g[0] >>> 0, g[4] | 0, g[8] | 0]);', '']]],
    ['the live lines never used', 'liveLines', [['out.push(Math.round((1 - w) * pr + w * (N ? lv : pr)));', 'out.push(pr);']]],
  ];
  for (const k of Object.keys(scen)) T('[10] baseline holds: ' + k, scen[k](v));
  for (const [name, sk, pairs] of cases) {
    let red = false;
    try { red = !scen[sk](mutant(pairs)); } catch (e) { red = /anchor missing/.test(e.message) ? (bad('[10] ' + e.message), false) : true; }
    T('[10] mutation "' + name + '" turns ' + sk + ' red', red);
  }
}

// ---- [13] O825: one points value over the four families ----
console.log('-- [13] O825: one points value a player a season --');
// a copy of validate.js with edits, loaded in-process (the loader of [10]) -- or its path, to run as the entry module ([14])
function mutantOf(pairs, asPath) {
  const ROOT = path.join(__dirname, '..').replace(/\\/g, '/');
  let m = SRC;
  for (const [good, badS] of pairs) { if (m.indexOf(good) < 0) throw new Error('mutation anchor missing: ' + good.slice(0, 90)); m = m.split(good).join(badS); }
  m = m.replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/__dirname/g, JSON.stringify(ROOT));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'endless-rating-o825-'));
  const p = path.join(dir, 'validate.js'); fs.writeFileSync(p, m);
  if (asPath) return { path: p, done: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} } };
  try { delete require.cache[p]; return require(p); } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} }
}
const redBy = (label, pairs, holds) => { let red = false; try { red = !holds(mutantOf(pairs)); } catch (e) { red = /anchor missing/.test(e.message) ? (bad(label + ': ' + e.message), false) : true; } return red; };
const LN = ELP.PRIOR, MIN = 60000;
const canon = (o) => JSON.stringify(o, (k, x) => (x && typeof x === 'object' && !Array.isArray(x)) ? Object.keys(x).sort().reduce((r, kk) => { r[kk] = x[kk]; return r; }, {}) : x);
// a player placed by five solo runs at depth 10 (ids 100.., seeds 500..), settled
function soloPlaced(m, p, t0, st) { st = st || { hist: {} }; [10, 10, 10, 10, 10].forEach((d, i) => m.ratingHistUpsert(st, p, 'solo', 0, 100 + i, d, t0 + i * MIN, F, 500 + i)); m.elpSettleAll(st, 0, t0 + DAY); return st; }
// (a)-(c) a duo run then a solo run of one placed player, first seen a minute apart, settled in ONE pass: start order, one chain of points
function crossScenario(m) {
  const now = 100 * DAY, st = soloPlaced(m, 'X', now - 5 * DAY);
  const lp0 = st.hist['X|all|0'].lp;
  m.ratingHistUpsert(st, 'X', 'solo', 0, 301, 12, now - DAY + MIN, F, 9302);   // the solo run enters the file FIRST but started second
  m.ratingHistUpsert(st, 'X', 'duo', 0, 300, 20, now - DAY, F, 9301);
  const out = m.elpSettleAll(st, 0, now);
  return { st, lp0, out, now };
}
function crossHolds(m) {
  const { st, lp0, out } = crossScenario(m), c = st.hist['X|all|0'];
  const solo5 = [10, 10, 10, 10, 10].map((d) => ['solo', d]);
  const hDuo = PP.elpHiddenFor('duo', solo5, LN), tDuo = PP.targetOf(lp0, LN.duo, 9301, hDuo, false), sDuo = PP.endlessSettle(lp0, 20 >= tDuo, hDuo, LN.duo, PP.targetOffset(9301), 'duo');
  const hSolo = PP.hiddenOf([10, 10, 10, 10, 10]), tSolo = PP.targetOf(sDuo.nv, LN.solo, 9302, hSolo, false), sSolo = PP.endlessSettle(sDuo.nv, 12 >= tSolo, hSolo, LN.solo, PP.targetOffset(9302), 'solo');
  return out.length === 2 && out[0].runId === 300 && out[1].runId === 301 && out[0].T === tDuo && out[0].d === sDuo.nv - lp0 && out[1].T === tSolo && out[1].d === sSolo.nv - sDuo.nv && c.lp === sSolo.nv && c.n === 7
    && c.ring[0].mh === 9302 && c.ring[1].mh === 9301 && st.hist['X|duo|0'].runs[0][3] === 2 && st.hist['X|solo|0'].runs[5][3] === 2 && st.hist['X|duo|0'].lp === undefined;
}
// (d) a family held back by a save point does not hold the other families back; the late run reads the runs first seen no later than it
function stuckScenario(m) {
  const now = 100 * DAY, st = { hist: {} };
  [16, 16, 16, 16, 16].forEach((d, i) => m.ratingHistUpsert(st, 'Y', 'duo', 0, 100 + i, d, now - 9 * DAY + i * MIN, F, 500 + i)); m.elpSettleAll(st, 0, now - 8 * DAY);
  m.ratingHistUpsert(st, 'Y', 'solo', 0, 200, 9, now - 6 * DAY, SUS, 9200);                                    // a solo run, its save point open
  [40, 40, 40].forEach((d, i) => m.ratingHistUpsert(st, 'Y', 'duo', 0, 300 + i, d, now - 5 * DAY + i * MIN, F, 9300 + i));   // three deep duo runs after it
  const first = m.elpSettleAll(st, 0, now - 4 * DAY), lpMid = st.hist['Y|all|0'].lp;
  m.ratingHistUpsert(st, 'Y', 'solo', 0, 200, 11, now - 3 * DAY, F, 9200);                                      // resumed and finished
  const second = m.elpSettleAll(st, 0, now - 2 * DAY);
  return { st, first, second, lpMid };
}
function stuckHolds(m) {
  const { st, first, second, lpMid } = stuckScenario(m);
  const duo5 = [16, 16, 16, 16, 16].map((d) => ['duo', d]), hSolo = PP.elpHiddenFor('solo', duo5, LN);   // the five duo runs before it; not the three deep ones after
  const T = PP.targetOf(lpMid, LN.solo, 9200, hSolo, false), sl = PP.endlessSettle(lpMid, 11 >= T, hSolo, LN.solo, PP.targetOffset(9200), 'solo');
  const later = PP.elpHiddenFor('solo', [40, 40, 40, 16, 16, 16, 16, 16].map((d) => ['duo', d]), LN);
  return first.length === 3 && first.every((x) => x.k === 'Y|duo|0') && st.hist['Y|solo|0'].runs[0][3] === 2 && second.length === 1 && second[0].runId === 200 && second[0].T === T && st.hist['Y|all|0'].lp === sl.nv
    && later !== hSolo && PP.targetOf(lpMid, LN.solo, 9200, later, false) !== T;
}
// (e) T7: one pass over three players, four families, ties, a shared team run and a waiting run -- whatever the key order of the file
function shuffleWorld(m, order) {
  const now = 100 * DAY, t = now - DAY, st = { hist: {} };
  const ops = [
    ['P1', 'solo', 11, 7, t, 811], ['P1', 'duo', 12, 14, t, 812], ['P1', 'quad', 13, 20, t + MIN, 813], ['P1', 'trio', 14, 18, t + MIN, 814], ['P1', 'solo', 15, 9, t + 2 * MIN, 815], ['P1', 'solo', 16, 30, t + 3 * MIN, 816],
    ['P2', 'duo', 21, 22, t - MIN, 821], ['P2', 'duo', 12, 14, t, 812], ['P2', 'solo', 23, 5, t, 823], ['P2', 'trio', 24, 26, t + MIN, 824], ['P2', 'solo', 25, 6, t + 2 * MIN, 825], ['P2', 'duo', 26, 19, t + 3 * MIN, 826],
    ['P3', 'quad', 31, 12, t, 831], ['P3', 'solo', 35, 4, t + MIN, 835], ['P3', 'quad', 33, 15, t + 2 * MIN, 833], ['P3', 'trio', 34, 9, t + 2 * MIN, 834], ['P3', 'solo', 32, 8, t + 3 * MIN, 832, SUS],   // P3's newest solo run left a save point: it waits
  ];
  for (const [p, fam, id, d, at, seed, fl] of ops) m.ratingHistUpsert(st, p, fam, 0, id, d, at, fl == null ? F : fl, seed);
  m.elpTeamNote(st, 12, ['P1', 'P2'], 'duo', 0, t);
  const keys = order(Object.keys(st.hist)), hist = {};
  for (const k of keys) hist[k] = st.hist[k];
  st.hist = hist;
  const out = m.elpSettleAll(st, 0, now);
  return { st, out: out.map((x) => [x.k, x.runId, x.d, x.T, x.teamH === undefined ? 'own' : x.teamH]).sort() };
}
function shuffleDiffs(m) {
  let seed = 825;
  const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed / 4294967296; };
  const base = shuffleWorld(m, (k) => k), want = canon([base.st.hist, base.st.elpTeam, base.out]);
  let diff = 0;
  const orders = [(k) => k.slice().reverse(), (k) => k.slice().sort(), (k) => k.slice().sort().reverse()];
  for (let i = 0; i < 20; i++) orders.push((k) => { const a = k.slice(); for (let j = a.length - 1; j > 0; j--) { const x = Math.floor(rnd() * (j + 1)); [a[j], a[x]] = [a[x], a[j]]; } return a; });
  for (const o of orders) { const r = shuffleWorld(m, o); if (canon([r.st.hist, r.st.elpTeam, r.out]) !== want) diff++; }
  return { diff, n: orders.length, base };
}
// (k) a team run where one seat never played the family: the team level reads his solo runs on the duo scale
function teamBorrowHolds(m) {
  const now = 100 * DAY, st = soloPlaced(m, 'M', now - 5 * DAY);
  [24, 24, 24, 24, 24].forEach((d, i) => m.ratingHistUpsert(st, 'N', 'duo', 0, 100 + i, d, now - 5 * DAY + i * MIN, F, 600 + i)); m.elpSettleAll(st, 0, now - 4 * DAY);
  const t = now - DAY;
  m.ratingHistUpsert(st, 'M', 'duo', 0, 9100, 18, t, F, 9101); m.ratingHistUpsert(st, 'N', 'duo', 0, 9100, 18, t, F, 9101); m.elpTeamNote(st, 9100, ['M', 'N'], 'duo', 0, t);
  const out = m.elpSettleAll(st, 0, now), hM = PP.elpHiddenFor('duo', [10, 10, 10, 10, 10].map((d) => ['solo', d]), LN), lvl = PP.teamHiddenOf([hM, 2400]);
  return hM === 1600 && lvl === 2000 && out.length === 2 && out.every((x) => x.teamH === lvl && x.T === PP.targetOf(0, LN.duo, 9101, lvl, false)) && st.elpTeam['9100'].h === lvl;
}
// the rows after a table change: 30 solo players placed under the prior, their rows current; a new table moves the duo lines.
//   Returns { before: writes with the rows current, after: writes once the table moved, next: writes after one player settles a
//   run, moved: his row's duo skill changed with the new lines }
function rowsStableDetail(m) {
  const now = 100 * DAY, st = { hist: {}, elpTab: [] }, sids = [];
  for (let i = 0; i < 30; i++) { const sid = SID(3000 + i); sids.push(sid); [10, 12, 14, 9, 11].forEach((d, j) => m.ratingHistUpsert(st, P(sid), 'solo', 0, 100 + j, d + (i % 5), now - 5 * DAY + j * MIN, F, 500 + j)); }
  m.elpSettleAll(st, 0, now - 4 * DAY);
  const rows = {}; for (const sid of sids) { const w = m.ratingScoreOf(st, P(sid), 0, now - 4 * DAY); rows[sid] = { s: w.score, det: w.details }; }
  const before = m.ratingPlan(st, 0, rows, new Set(sids), now - 4 * DAY).writes.length;
  const byFam = {}; for (const f of PP.ELP_FAMS) byFam[f] = { N: 300, w: 1, pass: ELP.PRIOR[f].slice() };
  byFam.duo = { N: 300, w: 1, pass: [4, 12, 20, 30, 40, 50, 60] };
  m.elpTabRecord(st, 0, 20261002, now - 3 * DAY, byFam);
  const after = m.ratingPlan(st, 0, rows, new Set(sids), now).writes.length;
  m.ratingHistUpsert(st, P(sids[0]), 'solo', 0, 200, 12, now - DAY, F, 900); m.elpSettleAll(st, 0, now);
  const pl = m.ratingPlan(st, 0, rows, new Set(sids), now), w0 = pl.writes.find((w) => w.sid === sids[0]);
  const was = PP.elpRowOf(rows[sids[0]].det).h.duo, is = w0 ? PP.elpRowOf(w0.details).h.duo : null;
  return { before, after, next: pl.writes.length, was, is, want: PP.elpHiddenFor('duo', m.elpSettledRuns(st, P(sids[0]), 0), m.elpLinesByFam(st, 0, now)) };
}
const rowsStable = (m) => { const r = rowsStableDetail(m); return r.before === 0 && r.after === 0 && r.next === 1 && r.is === r.want && r.is !== r.was; };
// the placement over the families as a check (a placing player has no row: nothing but the runs before a run gives its target)
function placeTargets(m) {
  const now = 100 * DAY, st = { hist: {} }, t = now - DAY, plan = [['solo', 10], ['duo', 16], ['quad', 16]], got = [], want = [];   // ELP version 6: three placement runs
  plan.forEach(([fam, d], i) => { m.ratingHistUpsert(st, 'Z', fam, 0, 400 + i, d, t + i * MIN, F, 9400 + i); const x = m.elpSettleAll(st, 0, t + i * MIN + 1)[0]; got.push(x ? x.T : null);
    want.push(PP.targetOf(0, LN[fam], 9400 + i, PP.elpHiddenFor(fam, plan.slice(0, i).reverse(), LN, 1), true)); });
  return JSON.stringify(got) === JSON.stringify(want) && want[1] !== PP.targetOf(0, LN.duo, 9401, null, true);
}
// (i) a chain memory of the older shape: the points on the family entry, its runs marked 1, no points entry
function legacyWorld() {
  const now = 100 * DAY, t0 = now - 5 * DAY, runs = [];
  [9, 9, 9, 9, 9, 14].forEach((d, i) => runs.push([100 + i, d, t0 + i * MIN, 1, i < 4 ? 0 : (i === 4 ? 1900 : 57), 6, t0 + i * MIN, 1, 500 + i]));
  const ring = [{ mh: 505, delta: 57, flags: 256 }, { mh: 504, delta: 1900, flags: 256 | PP.RECEIPT_F.SEEDED }];
  return { now, st: { hist: { 'L|solo|0': { best: [105, 14], runs, old: [], gone: [[90, 33, 490]], t: t0, lp: 1957, placed: 1, n: 6, ring, seedRun: 104 } } } };
}
function legacyHolds(m) {
  const { now, st } = legacyWorld(), was = JSON.stringify(st.hist['L|solo|0']);
  const idle = m.elpSettleAll(st, 0, now).length === 0 && !st.hist['L|all|0'] && m.ratingScoreOf(st, 'L', 0) === null && JSON.stringify(st.hist['L|solo|0']) === was;
  m.ratingHistUpsert(st, 'L', 'solo', 0, 700, 11, now - MIN, F, 9700);
  const x = m.elpSettleAll(st, 0, now)[0], c = st.hist['L|all|0'], h = st.hist['L|solo|0'];
  const Tw = PP.targetOf(0, LN.solo, 9700, PP.elpHiddenFor('solo', [14, 9, 9, 9, 9, 9].map((d) => ['solo', d]), LN, 1), true);
  const first = !!x && x.d === 0 && !x.seeded && x.T === Tw && Tw !== PP.targetOf(0, LN.solo, 9700, null, true) && c.n === 1 && !c.placed && c.lp === null && h.lp === 1957 && h.placed === 1 && h.n === 6 && h.seedRun === 104 && h.ring.length === 2;
  const ringWas = JSON.stringify(c.ring);
  const conv = m.ratingHistRemove(st, 'L', 'solo', 0, 105) && !h.runs.some((r) => r[0] === 105) && c.n === 1 && c.lp === null && JSON.stringify(c.ring) === ringWas && h.lp === 1957;
  const gone = m.ratingHistRemove(st, 'L', 'solo', 0, 90) && c.n === 1 && JSON.stringify(c.ring) === ringWas;
  return { idle, first, conv, gone, all: idle && first && conv && gone };
}
{
  const now = 100 * DAY;
  // (a)-(c)
  const cs = crossScenario(v), c = cs.st.hist['X|all|0'];
  T('[13] a duo run and a solo run of one player settle in one pass in START order (the duo run first seen a minute earlier, though its entry is the later key) onto ONE chain of points: ' + cs.lp0 + ' -> ' + (cs.lp0 + cs.out[0].d) + ' -> ' + c.lp + '; n 7, both receipts on the one ring; the family entries carry no points', crossHolds(v), JSON.stringify([cs.out, c]));
  const solo5 = [10, 10, 10, 10, 10].map((d) => ['solo', d]);
  T('[13] the first duo run of a solo player: its target reads his solo runs on the duo scale (skill ' + PP.elpHiddenFor('duo', solo5, LN) + ' -> T ' + cs.out[0].T + '), not the silver line (' + PP.targetOf(cs.lp0, LN.duo, 9301, null, false) + ')', cs.out[0].T === PP.targetOf(cs.lp0, LN.duo, 9301, 1600, false) && cs.out[0].T !== PP.targetOf(cs.lp0, LN.duo, 9301, null, false));
  { const hD = 1600, t = cs.out[0].T, team = PP.endlessSettle(cs.lp0, 20 >= t, hD, LN.duo, PP.targetOffset(9301), 'duo'), solo = PP.endlessSettle(cs.lp0, 20 >= t, hD, LN.duo, PP.targetOffset(9301));
    T('[13] the duo run takes the team length factor (d ' + cs.out[0].d + ' = endlessSettle(.., duo); the same run read as solo would give ' + solo.d + ')', cs.out[0].d === team.d && team.plan.team === true && team.d !== solo.d, JSON.stringify([team.d, solo.d])); }
  // the team gate reaches the settle: a diamond player on the duo master line is held at 5879 on a duo run, promoted on a solo one
  {
    const st = { hist: {} }, m = LN.duo[5];
    [m, m, m, m, m].forEach((d, i) => v.ratingHistUpsert(st, 'G', 'duo', 0, 100 + i, d, now - 5 * DAY + i * MIN, F, 500 + i)); v.elpSettleAll(st, 0, now - 4 * DAY);
    st.hist['G|all|0'].lp = 5850; v.ratingHistUpsert(st, 'G', 'duo', 0, 200, 60, now - DAY, F, 9200); v.elpSettleAll(st, 0, now);
    const s2 = { hist: {} }, ms = LN.solo[5];
    [ms, ms, ms, ms, ms].forEach((d, i) => v.ratingHistUpsert(s2, 'G', 'solo', 0, 100 + i, d, now - 5 * DAY + i * MIN, F, 500 + i)); v.elpSettleAll(s2, 0, now - 4 * DAY);
    s2.hist['G|all|0'].lp = 5850; v.ratingHistUpsert(s2, 'G', 'solo', 0, 200, 60, now - DAY, F, 9200); v.elpSettleAll(s2, 0, now);
    T('[13] the team gate reaches the settle: a duo-only player whose skill sits ON the duo master line stops at 5879 (the gate asks the line x 1.10); a solo-only player on the solo master line goes on (' + s2.hist['G|all|0'].lp + ')', st.hist['G|all|0'].lp === 5879 && s2.hist['G|all|0'].lp > 5879, JSON.stringify([st.hist['G|all|0'].lp, s2.hist['G|all|0'].lp]));
  }
  // (l) the pass order itself
  {
    const st = { hist: {} }, t = now - DAY;
    v.ratingHistUpsert(st, 'O', 'quad', 0, 5, 3, t, F, 1); v.ratingHistUpsert(st, 'O', 'solo', 0, 9, 3, t, F, 2); v.ratingHistUpsert(st, 'O', 'duo', 0, 7, 3, t, F, 3); v.ratingHistUpsert(st, 'O', 'trio', 0, 2, 3, t - 1, F, 4);
    v.ratingHistUpsert(st, 'O', 'solo', 0, 1, 3, t + 1, F, 5); v.ratingHistUpsert(st, 'O', 'duoc', 0, 99, 3, t - 5, F, 6);
    eq('[13] elpPassOrder: first seen, then the lower run id, never the key order; a family lists its own runs in its own order (solo 9 before solo 1); the split couch family is not in it', v.elpPassOrder(st, 'O', 0, now).map((o) => o.fam + ' ' + o.r[0]), ['trio 2', 'quad 5', 'duo 7', 'solo 9', 'solo 1']);
    const s2 = { hist: {} }; v.ratingHistUpsert(s2, 'O', 'duo', 0, 7, 3, t, F, 3); v.ratingHistUpsert(s2, 'O', 'solo', 0, 7, 3, t, F, 2);
    eq('[13] the same instant and the same run id in two families: the earlier family (solo) first', v.elpPassOrder(s2, 'O', 0, now).map((o) => o.fam), ['solo', 'duo']);
    eq('[13] elpSettledRuns: every settled run, newest first, as [family, depth]', (v.elpSettleAll(st, 0, now), v.elpSettledRuns(st, 'O', 0)), [['solo', 3], ['solo', 3], ['duo', 3], ['quad', 3], ['trio', 3]]);
  }
  // (d)
  { const s = stuckScenario(v);
    T('[13] a solo run with its save point open waits; the three duo runs started after it settle meanwhile (a family held back does not hold the others back)', s.first.length === 3 && s.first.every((x) => x.k === 'Y|duo|0'), JSON.stringify(s.first));
    T('[13] ... and once it is finished it settles onto the points as they stand then, its target read from the runs first seen no later than it (the five duo runs at 16, not the three at 40 that came after): T ' + (s.second[0] && s.second[0].T), stuckHolds(v), JSON.stringify(s.second)); }
  // (e) T7
  { const r = shuffleDiffs(v);
    T('[13] T7: the same pass over ' + r.n + ' key orders of the state file (reversed, sorted, 20 shuffles; 3 players, 4 families, ties, a shared team run, a waiting run): the same chain memory and the same settles every time (' + r.diff + ' differ)', r.diff === 0 && r.base.out.length === 16);
    T('[13] T7 (the world is not trivial): the waiting run stays unsettled, the team run froze one level for both seats, three points entries', r.base.st.hist['P3|solo|0'].runs[1][3] === 0 && r.base.st.hist['P3|solo|0'].runs[0][3] === 2 && r.base.st.elpTeam['12'].has === 1 && ['P1', 'P2', 'P3'].every((p) => !!r.base.st.hist[p + '|all|0'])
      && new Set(r.base.out.filter((x) => x[1] === 12).map((x) => x[3])).size === 1, JSON.stringify(r.base.out)); }
  // (f) the placement over the families
  {
    const st = { hist: {} }, t = now - DAY, plan = [['solo', 10], ['duo', 16], ['quad', 16]], T4 = [], seen = [];   // ELP version 6: three placement runs, here of three families
    let d5 = null;
    plan.forEach(([fam, d], i) => { v.ratingHistUpsert(st, 'Z', fam, 0, 400 + i, d, t + i * MIN, F, 9400 + i); const x = v.elpSettleAll(st, 0, t + i * MIN + 1)[0]; T4.push(x.T); if (i === 2) d5 = x;
      seen.push(PP.targetOf(0, LN[fam], 9400 + i, PP.elpHiddenFor(fam, plan.slice(0, i).reverse(), LN, 1), true)); });
    const cz = st.hist['Z|all|0'], five = plan.slice().reverse(), seedLp = PP.endlessSeedLp(PP.elpSeedHidden(five, LN), LN.solo);   // five: the placement's runs, newest first (three of them now)
    eq('[13] the placement counts the runs of every family: three runs of three families, the targets from the runs so far read on each run\'s family scale (the first: the silver line)', T4, seen);
    T('[13] ... the third (a quad run) seeds from the three read on the SOLO scale, the lowest left out: ' + JSON.stringify(five) + ' -> skill ' + PP.elpSeedHidden(five, LN) + ' -> ' + seedLp + ' points; one row from now on', d5.seeded && cz.placed === 1 && cz.lp === seedLp && cz.n === 3 && cz.seedRun[0] === 'quad' && cz.seedRun[1] === 402
      && PP.elpSeedHidden(five, LN) === 1000 && T4[0] === PP.targetOf(0, LN.solo, 9400, null, true) && v.ratingScoreOf(st, 'Z', 0).score === seedLp, JSON.stringify([d5, cz]));
    // (h) the row and the plan
    const row = v.ratingScoreOf(st, 'Z', 0), back = PP.elpRowOf(row.details);
    eq('[13] the row v2: the points, n 3, the tier, the four skills = elpHiddenFor of each family over every settled run (newest first)', [row.score, back.n, back.tier, back.placed, back.h, back.ring.length],
      [seedLp, 3, PP.lpTierIdx(seedLp), true, { solo: PP.elpHiddenFor('solo', five, LN), duo: PP.elpHiddenFor('duo', five, LN), trio: PP.elpHiddenFor('trio', five, LN), quad: PP.elpHiddenFor('quad', five, LN) }, 3]);
    const sidZ = SID(900), sidQ = SID(901), stP = { hist: {} };
    plan.forEach(([fam, d], i) => v.ratingHistUpsert(stP, P(sidZ), fam, 0, 400 + i, d, t + i * MIN, F, 9400 + i)); v.ratingHistUpsert(stP, P(sidQ), 'duo', 0, 1, 5, t, F, 7); v.elpSettleAll(stP, 0, now);
    const rowZ = v.ratingScoreOf(stP, P(sidZ), 0);
    const pl = v.ratingPlan(stP, 0, { [sidQ]: { s: 5, det: [1] }, [SID(902)]: { s: 9, det: [] } }, new Set([sidZ]), now);
    T('[13] ratingPlan (one board): the placed player written with his row, a row of a player not placed / without history deleted; a current row is left alone', pl.writes.length === 1 && pl.writes[0].sid === sidZ && pl.writes[0].score === rowZ.score && JSON.stringify(pl.writes[0].details) === JSON.stringify(rowZ.details)
      && JSON.stringify(pl.deletes.sort()) === JSON.stringify([sidQ, SID(902)].sort()) && v.ratingPlan(stP, 0, { [sidZ]: { s: rowZ.score, det: rowZ.details } }, new Set([sidZ]), now).writes.length === 0, JSON.stringify(pl));
    // (g) a conviction refunds onto the one entry, whatever the family; the seeding run of any family takes the placement back
    v.ratingHistUpsert(st, 'Z', 'quad', 0, 410, 40, t + 10 * MIN, F, 9410); v.elpSettleAll(st, 0, now);
    const dq = st.hist['Z|quad|0'].runs.find((r) => r[0] === 410)[4], lpq = cz.lp;
    T('[13] a convicted quad run gives its points back on the one entry (VOID receipt keyed by its seed, n - 1); naming another family finds nothing', dq > 0 && !v.ratingHistRemove(st, 'Z', 'solo', 0, 410) && cz.lp === lpq && v.ratingHistRemove(st, 'Z', 'quad', 0, 410) && cz.lp === lpq - dq && cz.n === 3 && cz.ring[0].mh === 9410 && (cz.ring[0].flags & PP.RECEIPT_F.VOID) !== 0, JSON.stringify([dq, lpq, cz]));
    T('[13] the seeding run was a quad run: convicting it takes the placement back (no row); the same run id under another family does not', !v.ratingHistRemove(st, 'Z', 'trio', 0, 402) && cz.placed === 1 && v.ratingHistRemove(st, 'Z', 'quad', 0, 402) && !cz.placed && cz.lp === null && cz.seedRun === null && cz.n === 2 && v.ratingScoreOf(st, 'Z', 0) === null);
    v.ratingHistUpsert(st, 'Z', 'solo', 0, 420, 10, t + 20 * MIN, F, 9420); const again = v.elpSettleAll(st, 0, now + 1)[0];
    T('[13] ... and the next settled run (a solo one) seeds again', again.seeded && cz.placed === 1 && cz.seedRun[0] === 'solo' && cz.seedRun[1] === 420, JSON.stringify([again, cz.seedRun]));
  }
  // the row moves with its player only: the four skills are kept on the entry, a new table does not rewrite the rows
  T('[13] a row moves with its player, never with the table: 30 placed solo players, then a table whose DUO lines moved -- no row to write (their duo / trio / quad skills are borrowed solo runs read through the lines: read fresh, all 30 rows would move); the next settle of a player writes his row under the new lines', rowsStable(v), JSON.stringify(rowsStableDetail(v)));
  // (k)
  T('[13] O803 over O825: a seat who never played duo beside a duo player: the team level reads his solo runs on the duo scale (1600 with 2400 -> 2000), one target for both', teamBorrowHolds(v));
  // (i) the older shape
  { const r = legacyHolds(v);
    T('[13] a chain memory of the older shape (points on the family entry, runs marked 1): nothing settles, no points entry appears, no row, the entry byte for byte as it was', r.idle);
    T('[13] ... his next run is placement run 1 of the one points value (d 0); its target reads his older runs (not the silver line); the old fields stay where they were', r.first);
    T('[13] ... a conviction of a run the older job settled removes the run and refunds nothing here (its d never entered these points): no receipt, n unchanged -- in the window and in gone', r.conv && r.gone); }
  // mutations
  T('[13] baseline holds for the mutations below', crossHolds(v) && stuckHolds(v) && shuffleDiffs(v).diff === 0 && teamBorrowHolds(v) && legacyHolds(v).all && rowsStable(v) && placeTargets(v));
  T('[13] mutation "the row\'s skills read fresh at every projection" turns the row check red (a table change rewrites all 30 rows)', redBy('[13] fresh skills', [['  const hs = (Array.isArray(c.h) && c.h.length === pointsPlan.ELP_FAMS.length) ? c.h : elpSkillsOf(', '  const hs = (c.h === 0) ? c.h : elpSkillsOf(']], rowsStable));
  T('[13] mutation "a conviction leaves the kept skills as they were" is caught: the removed run still counts in his row', redBy('[13] stale skills', [['  if (hit && c) c.h = elpSkillsOf(st, p, seasonId, Infinity);', '']], (m) => {
    // five runs at 10, then two at 40 (the trimmed mean keeps one of them: 1600); one of the two convicted -> 1000
    const st = soloPlaced(m, 'W', 100 * DAY - 5 * DAY); m.ratingHistUpsert(st, 'W', 'solo', 0, 300, 40, 100 * DAY - DAY, F, 9300); m.ratingHistUpsert(st, 'W', 'solo', 0, 301, 40, 100 * DAY - DAY + MIN, F, 9301); m.elpSettleAll(st, 0, 100 * DAY);
    const h0 = m.ratingScoreOf(st, 'W', 0).h.solo; m.ratingHistRemove(st, 'W', 'solo', 0, 300);
    return h0 === 1600 && PP.hiddenOf([40, 40, 10, 10, 10, 10, 10]) === 1600 && m.ratingScoreOf(st, 'W', 0).h.solo === 1000 && PP.hiddenOf([40, 10, 10, 10, 10, 10]) === 1000; }));
  const CMP = '      if (fa < fb || (fa === fb && (a[0] >>> 0) < (b[0] >>> 0))) pick = i;';
  T('[13] mutation "the families one after the other (no start order across them)" turns the cross-family chain red (the solo run would settle before the duo run that started first)', redBy('[13] families in turn', [[CMP, '']], crossHolds));
  T('[13] mutation "the entries walked in the key order of the file, each in turn" (the walk before O825) turns T7 red',
    redBy('[13] key order', [[CMP, ''], ['  for (const fam of pointsPlan.ELP_FAMS) { const h = st && st.hist && st.hist[ratingHistKey(p, fam, s)]; if (elpEntryOk(h)) out.push({ fam, h }); }\n  return out;',
      "  for (const k of Object.keys((st && st.hist) || {})) for (const fam of pointsPlan.ELP_FAMS) { const h = st.hist[k]; if (k === ratingHistKey(p, fam, s) && elpEntryOk(h)) out.push({ fam, h }); }\n  return out;"]], (m) => shuffleDiffs(m).diff === 0));
  T('[13] mutation "a run that may not settle yet holds every family back" turns the waiting-run check red', redBy('[13] one family holds all',
    [['  return elpMergeByStart(elpFamEntries(st, p, s).map(({ fam, h }) => { const soon = elpPendingSettles(h, nowMs); return { fam, h, runs: h.runs.filter((x, i) => soon.has(i)) }; }));',
      '  const fe = elpFamEntries(st, p, s); if (fe.some(({ h }) => h.runs.some((x, i) => !x[3] && !elpRunReady(h, i, nowMs)))) return [];\n  return elpMergeByStart(fe.map(({ fam, h }) => { const soon = elpPendingSettles(h, nowMs); return { fam, h, runs: h.runs.filter((x, i) => soon.has(i)) }; }));']], stuckHolds));
  T('[13] mutation "the late run reads every settled run (the ones started after it too)" turns the waiting-run check red', redBy('[13] later runs counted', [["    if ((f === fam && (x[0] >>> 0) === rid) || (x[2] || 0) > at) continue;", "    if (f === fam && (x[0] >>> 0) === rid) continue;"]], stuckHolds));
  T('[13] mutation "the runs before a run = his runs of that family only" turns the placement targets red (a placing player has no row to read; a placed one\'s row carries the borrowed skill -- RC2-03 -- so the cross-family checks alone would not see it)', redBy('[13] own family only', [["    if ((f === fam && (x[0] >>> 0) === rid) || (x[2] || 0) > at) continue;", "    if (f !== fam || (x[0] >>> 0) === rid || (x[2] || 0) > at) continue;"]], placeTargets));
  T('[13] mutation "the points line does not take the family" turns the cross-family chain red (no team length factor)', redBy('[13] no fam', [['sl = pointsPlan.endlessSettle(cur, depth >= t, H, tb[fam], off, fam);', 'sl = pointsPlan.endlessSettle(cur, depth >= t, H, tb[fam], off);']], crossHolds));
  T('[13] mutation "a run the older job settled is refunded from the one points value" turns the older-shape check red', redBy('[13] legacy refund', [['if (r[3] === 2) d = r[4] | 0;', 'if (r[3]) d = r[4] | 0;']], (m) => legacyHolds(m).conv));
  T('[13] mutation "the points kept on the family entry" (a second entry a family) turns the cross-family chain red', redBy('[13] points per family', [["  const k = elpAllKey(p, seasonId);\n  let c = st && st.hist ? st.hist[k] : null;", "  const k = elpAllKey(p, seasonId) + (make === true ? '' : '');\n  let c = null;"]], crossHolds));
}

// ---- [14] T8: a throw inside the endless settle never stops the reconcile (REAL main()) ----
console.log('-- [14] T8: the guard around the endless settle --');
{
  const T0 = Date.now() - 3 * DAY, hist = {}, sidV = SID(600), sidBad = SID(601);
  played({ hist }, P(sidV), [9, 9, 9, 9, 9], T0); v.elpSettleAll({ hist }, 0, T0 + DAY);
  v.ratingHistUpsert({ hist }, P(sidV), 'solo', 0, 777, 12, Date.now() - 25 * 3600000, 0, 4321);   // idle 25 h: this pass settles it -- before the walk reaches the broken entry
  const rowV = v.ratingScoreOf({ hist }, P(sidV), 0);
  const good = JSON.parse(JSON.stringify(hist));
  // an entry the shape check lets through and the settle throws on: eleven final runs (all settle, in memory) and an `old` that is no
  //   list -- the window trim at the END of the pass throws on it, after every run of every player was settled in memory
  hist['zz|solo|0'] = { best: [0, 0], runs: Array.from({ length: 11 }, (x, i) => [900 + i, 5, T0 + i * 60000, 0, 0, 0, T0 + i * 60000, 1, 800 + i]), old: 7, t: 0 };
  const solo = { runs: {}, wait: {}, ms: {}, held: {}, hist, elpTeam: { 5: { r: ['a', 'b'], fam: 'duo', s: 0, at: Date.now() } } };
  const rows = [{ steamID: sidV, score: rowV.score, details: rowV.details }];
  const r1 = runCron(world([], { all: rows }), { SOLO_FILE: solo }, { GITHUB_STEP_SUMMARY: 'auto' });
  const h1 = ((r1.state.SOLO_FILE || {}).hist || {});
  T('[14] the settle throws (a damaged entry the shape check cannot see): the run still exits 0, with a warning that the lane is skipped', r1.code === 0 && /::warning::endless points: the settle threw \(.*\) -- the lane is skipped this run/.test(r1.out), r1.out.slice(-700));
  T('[14] the chain memory of the lane is as it was: the good player\'s run (settled in memory before the throw) is NOT half settled -- still unsettled, his points and receipts untouched, the roster entry kept, no table recorded',
    JSON.stringify(h1[P(sidV) + '|solo|0']) === JSON.stringify(solo.hist[P(sidV) + '|solo|0']) && JSON.stringify(h1[P(sidV) + '|all|0']) === JSON.stringify(solo.hist[P(sidV) + '|all|0']) && h1[P(sidV) + '|solo|0'].runs[5][3] === 0
    && JSON.stringify((r1.state.SOLO_FILE || {}).elpTeam) === JSON.stringify(solo.elpTeam) && !((r1.state.SOLO_FILE || {}).elpTab || []).length && !/endless points solo .*run 309 /.test(r1.out.split('the settle threw')[1] || ''), JSON.stringify(h1[P(sidV) + '|solo|0']));
  T('[14] the lanes after it ran: the row of the good player is left as it is (current), nothing deleted, the run summary is written and names the thrown settle', postsTo(r1, BOARD.rAll).length === 0 && postsTo(r1, BOARD.rAll, 'DeleteLeaderboardScore').length === 0
    && /SETTLE THREW, lane skipped/.test(r1.summary || '') && /endless points \(O728\)/.test(r1.summary || ''), (r1.summary || '').split('\n').filter((l) => /endless points/.test(l)).join(' | '));
  // the same state with the entry repaired: the lane settles the run and the row moves
  const r2 = runCron(world([], { all: rows }), { SOLO_FILE: Object.assign({}, solo, { hist: good }) });
  const h2 = ((r2.state.SOLO_FILE || {}).hist || {});
  T('[14] (the same tick without the malformed entry settles the run, writes the row and records the table: the guard hides nothing)', r2.code === 0 && !/the settle threw/.test(r2.out) && h2[P(sidV) + '|solo|0'].runs[5][3] === 2 && postsTo(r2, BOARD.rAll).length === 1 && ((r2.state.SOLO_FILE || {}).elpTab || []).length === 1);
  // the row plan's own guard: a placed player whose family entry is malformed, with a row on the board
  const hist3 = JSON.parse(JSON.stringify(good));
  hist3[P(sidBad) + '|all|0'] = { lp: 2500, placed: 1, seedRun: ['solo', 1], n: 5, ring: 5, h: [1000, null, null, null], t: 0 };   // a ring that is no list: the row cannot be built
  const r3 = runCron(world([], { all: rows.concat([{ steamID: sidBad, score: 2500, details: [1] }]) }), { SOLO_FILE: Object.assign({}, solo, { hist: hist3 }) });
  T('[14] a throw while planning the rows (a damaged points entry): warned, the rows skipped, nothing written or deleted, the run exits 0 and the table lane still answers', r3.code === 0 && /::warning::rating: the row plan threw/.test(r3.out) && postsTo(r3, BOARD.rAll).length === 0 && postsTo(r3, BOARD.rAll, 'DeleteLeaderboardScore').length === 0 && /tiercut: /.test(r3.out), r3.out.slice(-500));
  // mutation: without the guard the reconcile dies on the same state
  let red = false, mu = null;
  try {
    mu = mutantOf([['    try { return await elpUpkeepRun(st); }\n    catch (e) {', '    if (st) return await elpUpkeepRun(st);\n    try { }\n    catch (e) {']], true);
    const rm = runCron(world([], { all: rows }), { SOLO_FILE: solo }, null, mu.path);
    red = rm.code !== 0 && !/the lane is skipped this run/.test(rm.out);
  } catch (e) { red = /anchor missing/.test(e.message) ? (bad('[14] ' + e.message), false) : true; } finally { if (mu) mu.done(); }
  T('[14] mutation "no guard around the endless settle": the same state stops the whole reconcile (exit != 0) -- red', red);
}

// ---- [15] channels: the playtest / demo twin settles no endless points and creates no points board ----
console.log('-- [15] PT_MODE: no endless points, no points board --');
{
  const hist = {}, sid = SID(700);
  played({ hist }, P(sid), [9, 9, 9, 9, 9, 9], Date.now() - 3 * DAY);   // six final runs, none settled: an EA tick would settle them all
  const solo = { runs: {}, wait: {}, ms: {}, held: {}, hist };
  const noAll = world([], {}).filter((b) => !/^endless_rating_/.test(b.name) && b.name !== 'endless_tiercut');
  const named = (r, nm) => r.posts.filter((x) => /FindOrCreateLeaderboard/.test(x.url) && new RegExp('name=' + nm + '(&|$)').test(x.body)).length;
  const ea = runCron(noAll, { SOLO_FILE: solo });
  T('[15] the EA job on an app without the boards: provisions endless_rating_all (trusted) and the table carrier, none of the four per-family boards, and settles the six runs', ea.code === 0 && named(ea, 'endless_rating_all') >= 1 && named(ea, 'endless_tiercut') >= 1
    && ['solo', 'duo', 'trio', 'quad'].every((f) => named(ea, 'endless_rating_' + f) === 0) && /provisioned endless_rating_all \(trusted\)/.test(ea.out) && ((ea.state.SOLO_FILE || {}).hist || {})[P(sid) + '|all|0'].n === 6, ea.out.slice(-500));
  // a rig written before O825: it redirects the four per-family boards to _test names and does not know ENDLESS_RATING_LB
  const OLD_RIG = { ENDLESS_RATING_LB_SOLO: 'endless_rating_solo_test', ENDLESS_RATING_LB_DUO: 'endless_rating_duo_test', ENDLESS_RATING_LB_TRIO: 'endless_rating_trio_test', ENDLESS_RATING_LB_QUAD: 'endless_rating_quad_test' };
  const rig = runCron(noAll, { SOLO_FILE: solo }, OLD_RIG);
  T('[15] a rig that redirects the per-family boards to _test and does not name the one board: the points rows go to endless_rating_all_test -- the production name is neither created nor written', rig.code === 0 && named(rig, 'endless_rating_all_test') >= 1 && named(rig, 'endless_rating_all') === 0
    && /provisioned endless_rating_all_test \(trusted\)/.test(rig.out) && ((rig.state.SOLO_FILE || {}).hist || {})[P(sid) + '|all|0'].placed === 1, rig.out.split('\n').filter((l) => /endless_rating/.test(l)).join(' | '));
  const rig2 = runCron(noAll, { SOLO_FILE: solo }, Object.assign({ ENDLESS_RATING_LB: 'my_points' }, OLD_RIG));
  T('[15] ... and a rig that names the one board gets that name', rig2.code === 0 && named(rig2, 'my_points') >= 1 && named(rig2, 'endless_rating_all[a-z_]*') === 0);
  { let red = false, mu = null;
    try { mu = mutantOf([["process.env.ENDLESS_RATING_LB || ('endless_rating_all' + ((/^endless_rating_solo(_[A-Za-z0-9_]+)$/.exec(ENDLESS_RATING_LB_SOLO) || [])[1] || ''));", "process.env.ENDLESS_RATING_LB || 'endless_rating_all';"]], true);
      const rm = runCron(noAll, { SOLO_FILE: solo }, OLD_RIG, mu.path); red = named(rm, 'endless_rating_all') >= 1 && named(rm, 'endless_rating_all_test') === 0; }
    catch (e) { red = /anchor missing/.test(e.message) ? (bad('[15] ' + e.message), false) : true; } finally { if (mu) mu.done(); }
    T('[15] mutation "the one board always defaults to the production name": the old rig would create and write endless_rating_all -- red', red); }
  for (const [label, env] of [['playtest', { PT_MODE: '1' }], ['demo', { PT_MODE: '1', DEMO_APPID: '1' }]]) {
    const pt = runCron(noAll.filter((b) => b.name !== 'rating' && b.name !== 'points'), { SOLO_FILE: solo }, env);   // the trial channels refuse an app that holds the ranked boards
    const hp = ((pt.state.SOLO_FILE || {}).hist || {});
    T('[15] the ' + label + ' twin (PT_MODE) on the same state: exits 0, creates no points board and no table carrier, settles nothing (no points entry, the runs untouched), writes no row',
      pt.code === 0 && named(pt, 'endless_rating_[a-z0-9_]*') === 0 && named(pt, 'endless_tiercut') === 0 && !/endless points /.test(pt.out) && !/rating summary|tiercut/.test(pt.out)
      && !hp[P(sid) + '|all|0'] && (!hp[P(sid) + '|solo|0'] || hp[P(sid) + '|solo|0'].runs.every((r) => r[3] === 0)), pt.out.slice(-600));
  }
}

// ---- [16] the review round (fresh-eye review 2026-11-10): the frozen team level never depends on the walk; small hardenings ----
console.log('-- [16] O825 review round --');
{
  const now = 100 * DAY;
  // (a) random histories under six key orders: 4 players, 4 families, shared team runs, many first-seen ties, save points, two passes
  function fuzzDiffs(m, seed0, iters) {
    let seed = seed0;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const ri = (n) => Math.floor(rnd() * n);
    const FM = ['solo', 'duo', 'trio', 'quad'], SIZE = { solo: 1, duo: 2, trio: 3, quad: 4 }, PL = ['p0', 'p1', 'p2', 'p3'], HR = 3600000, t0 = Date.UTC(2026, 10, 20);
    const canonSt = (st) => { const o = {}; for (const k of Object.keys(st.hist).sort()) { const h = st.hist[k]; if (h.runs && !h.runs.length && !(h.gone || []).length && k.indexOf('|all|') < 0) continue; o[k] = h; } return canon([o, st.elpTeam || {}]); };
    let diff = 0;
    for (let it = 0; it < iters; it++) {
      const ev = []; let id = 1000, at = t0;
      for (let i = 0, N = 6 + ri(20); i < N; i++) { if (rnd() < 0.4) at += ri(3) * HR; const fam = FM[ri(4)]; ev.push({ at, pl: PL.slice().sort(() => rnd() - 0.5).slice(0, SIZE[fam]), fam, id: id++, depth: 3 + ri(40), fl: rnd() < 0.15 ? SUS : F }); }
      const keys = []; for (const p of PL) for (const f of FM) keys.push(m.ratingHistKey(p, f, 0));
      const res = [];
      for (let o = 0; o < 6; o++) {
        const order = o === 0 ? keys.slice() : o === 1 ? keys.slice().reverse() : keys.slice().sort(() => rnd() - 0.5);
        const st = { hist: {} };
        for (const k of order) st.hist[k] = { best: [0, 0], runs: [], old: [], t: 0 };
        for (const e of ev) { for (const p of e.pl) m.ratingHistUpsert(st, p, e.fam, 0, e.id, e.depth, e.at, e.fl, e.id); if (e.pl.length > 1) m.elpTeamNote(st, e.id, e.pl, e.fam, 0, e.at); }
        m.elpSettleAll(st, 0, ev[Math.floor(ev.length / 2)].at + 1); m.elpSettleAll(st, 0, ev[ev.length - 1].at + 30 * HR);
        res.push(canonSt(st));
      }
      if (res.some((x) => x !== res[0])) diff++;
    }
    return diff;
  }
  T('[16] T7 fuzz: 240 random histories (4 players, 4 families, shared team runs, first-seen ties, save points, two passes) under 6 key orders each -- the same chain memory every time', fuzzDiffs(v, 1, 80) + fuzzDiffs(v, 7, 80) + fuzzDiffs(v, 13, 80) === 0);
  T('[16] mutation "the member reading switches on his points entry as it is NOW" (placed by later runs of another family -> the default reading; not yet -> the plain mean) makes the frozen team level depend on the walk -- the fuzz turns red',
    redBy('[16] placed switch', [["  return b.runs.length ? pointsPlan.elpHiddenFor(fam, b.runs, elpLinesByFam(st, s, firstSeen), 1) : null;\n}", "  const cNow = elpAllOf(st, p, s);\n  if (cNow && cNow.placed) return pointsPlan.elpHiddenFor(fam, b.runs, elpLinesByFam(st, s, firstSeen));\n  return b.runs.length ? pointsPlan.elpHiddenFor(fam, b.runs, elpLinesByFam(st, s, firstSeen), 1) : null;\n}"]], (m) => fuzzDiffs(m, 1, 80) + fuzzDiffs(m, 7, 80) === 0));
  // O942 (second opinion 2026-11-21 night): the pass walks every player's runs in ONE order by first seen (a version 7 team run needs
  //   its members' earlier runs settled before its line freezes). Version 6 reads the pass context only, so the walk must not move it:
  //   the T7 worlds settled by the one walk and by the walk player by player (the code before O942) end byte for byte the same. (T7
  //   above cannot show it any more: the key order now only breaks first-seen ties.)
  const WALK_OLD = [['const t = leftAt(x); if (!q || t < qt) { q = x; qt = t; }', 'const t = 0; if (!q) { q = x; qt = t; }']];
  const PLACED_NOW = [["  return b.runs.length ? pointsPlan.elpHiddenFor(fam, b.runs, elpLinesByFam(st, s, firstSeen), 1) : null;\n}", "  const cNow = elpAllOf(st, p, s);\n  if (cNow && cNow.placed) return pointsPlan.elpHiddenFor(fam, b.runs, elpLinesByFam(st, s, firstSeen));\n  return b.runs.length ? pointsPlan.elpHiddenFor(fam, b.runs, elpLinesByFam(st, s, firstSeen), 1) : null;\n}"]];
  function walkDiffs(mA, mB, seed0, iters) {
    let seed = seed0;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const ri = (n) => Math.floor(rnd() * n);
    const FM = ['solo', 'duo', 'trio', 'quad'], SIZE = { solo: 1, duo: 2, trio: 3, quad: 4 }, PL = ['p0', 'p1', 'p2', 'p3'], HR = 3600000, t0 = Date.UTC(2026, 10, 20);
    const canonSt = (st) => { const o = {}; for (const k of Object.keys(st.hist).sort()) { const h = st.hist[k]; if (h.runs && !h.runs.length && !(h.gone || []).length && k.indexOf('|all|') < 0) continue; o[k] = h; } return canon([o, st.elpTeam || {}]); };
    let diff = 0;
    for (let it = 0; it < iters; it++) {
      const ev = []; let id = 1000, at = t0;
      for (let i = 0, N = 6 + ri(20); i < N; i++) { if (rnd() < 0.4) at += ri(3) * HR; const fam = FM[ri(4)]; ev.push({ at, pl: PL.slice().sort(() => rnd() - 0.5).slice(0, SIZE[fam]), fam, id: id++, depth: 3 + ri(40), fl: rnd() < 0.15 ? SUS : F }); }
      const order = PL.slice().sort(() => rnd() - 0.5);   // the players in a random order: the old walk takes them one by one
      const settleBy = (m) => {
        const st = { hist: {} };
        for (const p of order) for (const f of FM) st.hist[m.ratingHistKey(p, f, 0)] = { best: [0, 0], runs: [], old: [], t: 0 };
        for (const e of ev) { for (const p of e.pl) m.ratingHistUpsert(st, p, e.fam, 0, e.id, e.depth, e.at, e.fl, e.id); if (e.pl.length > 1) m.elpTeamNote(st, e.id, e.pl, e.fam, 0, e.at); }
        m.elpSettleAll(st, 0, ev[Math.floor(ev.length / 2)].at + 1); m.elpSettleAll(st, 0, ev[ev.length - 1].at + 30 * HR);
        return canonSt(st);
      };
      if (settleBy(mA) !== settleBy(mB)) diff++;
    }
    return diff;
  }
  { let mOld = null, mNowA = null, mNowB = null;
    try { mOld = mutantOf(WALK_OLD); mNowA = mutantOf(PLACED_NOW); mNowB = mutantOf(PLACED_NOW.concat(WALK_OLD)); } catch (e) { bad('[16] O942 walk: ' + e.message); }
    if (mOld) T('[16] O942: the one walk by first seen moves no version 6 result -- 240 random worlds settled by it and by the walk player by player (the code before) end byte for byte the same', walkDiffs(v, mOld, 3, 80) + walkDiffs(v, mOld, 11, 80) + walkDiffs(v, mOld, 23, 80) === 0);
    if (mNowA && mNowB) T('[16] O942: ... and the comparison sees a walk-dependent reading (the member reading switches on his points entry as it is NOW): it turns red', walkDiffs(mNowA, mNowB, 3, 80) + walkDiffs(mNowA, mNowB, 11, 80) > 0);
  }
  // (b) the members' copies of a team run first seen at different ticks: the level is read at the run's own first tick, whoever settles first
  function lateCopy(m, aFirst) {
    const st = { hist: {} }, HR = 3600000, t0 = now - 20 * HR, ps = aFirst ? ['A', 'B'] : ['B', 'A'];
    for (const p of ps) st.hist[m.ratingHistKey(p, 'solo', 0)] = { best: [0, 0], runs: [], old: [], t: 0 };
    for (const p of ps) st.hist[m.ratingHistKey(p, 'duo', 0)] = { best: [0, 0], runs: [], old: [], t: 0 };
    for (let i = 0; i < 5; i++) { m.ratingHistUpsert(st, 'A', 'solo', 0, 100 + i, 10, t0 - 10 * HR + i, F, 100 + i); m.ratingHistUpsert(st, 'B', 'solo', 0, 200 + i, 10, t0 - 10 * HR + i, F, 200 + i); }
    m.elpSettleAll(st, 0, t0 - 5 * HR);
    m.ratingHistUpsert(st, 'A', 'duo', 0, 999, 20, t0 + HR, 0, 999); m.elpTeamNote(st, 999, ['A', 'B'], 'duo', 0, t0 + HR);          // A's copy: the lane sees the run
    m.ratingHistUpsert(st, 'B', 'solo', 0, 300, 60, t0 + 2 * HR, F, 300); m.ratingHistUpsert(st, 'B', 'solo', 0, 301, 60, t0 + 3 * HR, F, 301);   // B plays two deep solo runs meanwhile
    m.elpSettleAll(st, 0, t0 + 4 * HR);
    m.ratingHistUpsert(st, 'B', 'duo', 0, 999, 20, t0 + 5 * HR, F, 999); m.elpTeamNote(st, 999, ['A', 'B'], 'duo', 0, t0 + 5 * HR);   // B's records arrive late
    // O942: the pass walks the runs by first seen -- A's copy (seen first) settles first whenever both are final; B goes first when
    //   A's final segment comes a pass later
    let out;
    if (aFirst) { m.ratingHistFinal(st, 'A', 'duo', 0, 999); out = m.elpSettleAll(st, 0, t0 + 6 * HR); }
    else { out = m.elpSettleAll(st, 0, t0 + 6 * HR); m.ratingHistFinal(st, 'A', 'duo', 0, 999); out = out.concat(m.elpSettleAll(st, 0, t0 + 7 * HR)); }
    return { h: st.elpTeam['999'].h, t0: st.elpTeam['999'].t0 === t0 + HR, at: st.elpTeam['999'].at === t0 + 5 * HR, T: out.filter((x) => x.runId === 999).map((x) => x.T), first: out[0] && out[0].k.slice(0, 1) };
  }
  const lateSame = (m) => { const a = lateCopy(m, true), b = lateCopy(m, false); return a.first === 'A' && b.first === 'B' && a.h === b.h && JSON.stringify(a.T) === JSON.stringify(b.T) && a.T.length === 2 && a.T[0] === a.T[1]; };
  { const a = lateCopy(v, true), b = lateCopy(v, false), want = PP.teamHiddenOf([1600, 1600]);
    T('[16] a team run whose two copies were first seen four hours apart (one seat\'s records came late; he played two deep solo runs meanwhile): the level is read at the run\'s own first tick (' + want + ': both seats as they stood then), the same whoever settles first (A first ' + a.h + ' / B first ' + b.h + '), one target ' + a.T[0],
      lateSame(v) && a.h === want && a.t0 && a.at && b.t0, JSON.stringify([a, b])); }
  T('[16] mutation "the level read at the first settler\'s copy" turns it red (B first: his two deep runs count)', redBy('[16] first settler', [['  const at = tm.t0 || (r[2] ? r[2] : nowMs);', '  const at = (r[2] ? r[2] : nowMs);']], lateSame));
  T('[16] an entry noted before t0 existed still freezes (the first settler\'s copy, as before)', (() => { const st = { hist: {} }, t = now - DAY; v.ratingHistUpsert(st, 'E', 'duo', 0, 9, 9, t, F, 9); v.ratingHistUpsert(st, 'F', 'duo', 0, 9, 9, t, F, 9); st.elpTeam = { 9: { r: ['E', 'F'], fam: 'duo', s: 0, at: t } }; const o = v.elpSettleAll(st, 0, now); return o.length === 2 && st.elpTeam['9'].has === 1 && o[0].T === o[1].T; })());
  // (c) a run started before his placement and settled after it: the target reads both ways, the better one for him
  function heldTarget(m) {
    const st = { hist: {} }, t = now - 9 * DAY;
    let seed = 9500; while (PP.targetOffset(seed) !== 0) seed++;
    [3, 3].forEach((d, i) => m.ratingHistUpsert(st, 'Q', 'duo', 0, 100 + i, d, t + i * MIN, F, 500 + i)); m.elpSettleAll(st, 0, t + DAY);
    m.ratingHistUpsert(st, 'Q', 'solo', 0, 200, 4, t + 2 * DAY, SUS, seed);                                                      // a solo run, its save point open: two runs before it
    [3, 3, 3].forEach((d, i) => m.ratingHistUpsert(st, 'Q', 'duo', 0, 300 + i, d, t + 3 * DAY + i * MIN, F, 600 + i)); m.elpSettleAll(st, 0, t + 4 * DAY);   // three more duo runs: the first of them places him (ELP version 6: three runs), the other two are points runs
    const c = st.hist['Q|all|0'], lp0 = c.lp;
    m.ratingHistUpsert(st, 'Q', 'solo', 0, 200, 4, t + 5 * DAY, F, seed);
    const x = m.elpSettleAll(st, 0, t + 6 * DAY)[0];
    const hp = PP.elpHiddenFor('solo', [['duo', 3], ['duo', 3]], LN, 1), tStart = PP.targetOf(lp0, LN.solo, seed, hp, false), tSilver = PP.targetOf(lp0, LN.solo, seed, null, false);
    return { placed: c.placed === 1 && c.n === 6, x, hp, tStart, tSilver, lp0, want: PP.endlessSettle(lp0, 4 >= tStart, null, LN.solo, 0, 'solo').nv, lp: c.lp };
  }
  const heldOk = (m) => { const r = heldTarget(m); return r.placed && r.tStart <= 4 && r.tSilver > 4 && r.x.T === r.tStart && r.x.pass === true && r.lp === r.want && r.lp > r.lp0; };
  { const r = heldTarget(v);
    T('[16] a solo run started after two (duo) runs, held by its save point while three more duo runs placed him, finished at depth 4: its target is the one the dial showed at its start (the plain mean of the two runs before it, read on the solo scale: ' + r.tStart + '), not the silver line (' + r.tSilver + ') -- it passes (+' + (r.lp - r.lp0) + ')', heldOk(v), JSON.stringify(r)); }
  T('[16] mutation "a placed player\'s target under MIN_RUNS values reads the silver line only" turns it red (the run would miss)', redBy('[16] one reading', [["((H == null && before && before.length) ? [H, pointsPlan.elpHiddenFor(fam, before, tb, 1, mn)] : [H])", "[H]"]], heldOk));
  // (d) a late segment raises a run that is settled already: the skills kept for his row follow
  function lateRaise(m) {
    const st = soloPlaced(m, 'U', now - 5 * DAY);
    m.ratingHistUpsert(st, 'U', 'solo', 0, 299, 40, now - 3 * DAY, F, 9299);   // a deep run, so that the raised one stays inside the trimmed mean
    m.ratingHistUpsert(st, 'U', 'solo', 0, 300, 5, now - 2 * DAY, 0, 9300); m.elpSettleAll(st, 0, now);   // idle two days, no save point: settled at depth 5
    const lp1 = st.hist['U|all|0'].lp, h1 = m.ratingScoreOf(st, 'U', 0).h.solo;
    m.ratingHistUpsert(st, 'U', 'solo', 0, 300, 45, now + MIN, F, 9300);   // the client came back: the run went on to 45
    const row = m.ratingScoreOf(st, 'U', 0);
    return { h1, h2: row.h.solo, want: PP.hiddenOf([45, 40, 10, 10, 10, 10, 10]), was: PP.hiddenOf([5, 40, 10, 10, 10, 10, 10]), lpSame: st.hist['U|all|0'].lp === lp1 && st.hist['U|solo|0'].runs[6][3] === 2 && st.hist['U|solo|0'].runs[6][1] === 45 };
  }
  const raiseOk = (m) => { const r = lateRaise(m); return r.h1 === r.was && r.h2 === r.want && r.want !== r.was && r.lpSame; };
  T('[16] a late segment raises a run settled already (idle settle at 5, then the client came back: 45): the points stay as settled, the skills kept for his row are read again (' + lateRaise(v).h1 + ' -> ' + lateRaise(v).h2 + ')', raiseOk(v), JSON.stringify(lateRaise(v)));
  T('[16] mutation "the kept skills ignore a raised settled run" turns it red', redBy('[16] stale after a raise', [['      if (r[3] && ELP.PRIOR[fam]) { const c = elpAllOf(st, p, seasonId); if (c) { c.h = elpSkillsOf(st, p, seasonId, nowMs); c.ht = nowMs; } }', '']], raiseOk));
  // (e) the placement taken back clears the changes recorded before it: a later conviction of one of those runs refunds nothing
  function twiceConvicted(m) {
    const st = { hist: {} }, t = now - 3 * DAY;
    [10, 10, 10, 10, 10, 30, 30].forEach((d, i) => m.ratingHistUpsert(st, 'V', i === 6 ? 'duo' : 'solo', 0, 100 + i, d, t + i * MIN, F, 500 + i)); m.elpSettleAll(st, 0, t + DAY);
    const c = st.hist['V|all|0'], d5 = st.hist['V|solo|0'].runs[5][4], d6 = st.hist['V|duo|0'].runs[0][4];
    m.ratingHistRemove(st, 'V', 'solo', 0, 102);                                              // the seeding run (the third) convicted: placement taken back
    m.ratingHistUpsert(st, 'V', 'solo', 0, 120, 10, t + 2 * DAY, F, 620); m.elpSettleAll(st, 0, t + 2 * DAY + 1);   // the next run seeds again
    const lpNew = c.lp, placed = c.placed;
    const hit1 = m.ratingHistRemove(st, 'V', 'solo', 0, 105), lpA = c.lp, hit2 = m.ratingHistRemove(st, 'V', 'duo', 0, 106), lpB = c.lp;
    return { d5, d6, placed, lpNew, lpA, lpB, hit1, hit2, voids: c.ring.filter((e) => (e.flags & PP.RECEIPT_F.VOID) && (e.mh === 505 || e.mh === 506)).map((e) => e.delta) };
  }
  const twiceOk = (m) => { const r = twiceConvicted(m); return r.d5 > 0 && r.d6 > 0 && r.placed === 1 && r.hit1 && r.hit2 && r.lpA === r.lpNew && r.lpB === r.lpNew; };
  { const r = twiceConvicted(v);
    T('[16] after the seeding run was convicted and the next run seeded again (' + r.lpNew + '), convicting two runs settled before that (a solo one +' + r.d5 + ', a duo one +' + r.d6 + ') takes nothing from the new points: those changes left with the old placement', twiceOk(v), JSON.stringify(r)); }
  T('[16] mutation "the changes recorded before a placement was taken back stay refundable" turns it red (the new points would pay for the old ones)', redBy('[16] double refund', [["      for (const e of elpFamEntries(st, p, seasonId)) { for (const r of e.h.runs) if (r[3] === 2) r[4] = 0; for (const g of (e.h.gone || [])) if (Array.isArray(g) && g[3]) g[1] = 0; } }", "    }"]], twiceOk));
  // (f) a damaged entry is left alone: nobody else waits for it
  function damaged(m) {
    const st = soloPlaced(m, 'OKP', now - 5 * DAY);
    st.hist['BADP|solo|0'] = { best: [0, 0], runs: [null, 7], old: [], t: 0 };
    st.hist['BADP|duo|0'] = { best: [0, 0], runs: [[1, 9, now - DAY, 0, 0, 0, now - DAY, 1, 77]], old: [], t: 0 };
    m.ratingHistUpsert(st, 'OKP', 'solo', 0, 300, 12, now - DAY, F, 9300);
    const out = m.elpSettleAll(st, 0, now);
    const lines = m.elpHiddensOf(st, 'solo', 0);
    const up = m.ratingHistUpsert(st, 'BADP', 'solo', 0, 5, 8, now, F, 78);   // his next segment: the entry is repaired on the way in (no throw)
    return { n: out.length, bad: out.bad, okSettled: st.hist['OKP|solo|0'].runs[5][3] === 2, badDuo: st.hist['BADP|duo|0'].runs[0][3] === 2, badKept: JSON.stringify(st.hist['BADP|solo|0'].runs.slice(0, 1)) !== '[null]' && up.runs.length === 1 && up.runs[0][0] === 5, lines: Object.keys(lines) };
  }
  { const r = damaged(v);
    T('[16] a damaged history entry (a run that is no list) is left alone and reported: the other players settle, his other family settles, the pass lines skip it; his next segment repairs the entry on the way in', r.n === 2 && JSON.stringify(r.bad) === '["BADP|solo|0"]' && r.okSettled && r.badDuo && r.badKept && JSON.stringify(r.lines) === '["OKP"]', JSON.stringify(r)); }
  T('[16] mutation "any entry with a runs list is read" throws on the damaged one (the lane would stop for everyone until the guard)', (() => { let threw = false; try { const m = mutantOf([['const elpEntryOk = (h) => !!h && Array.isArray(h.runs) && h.runs.every(Array.isArray);', 'const elpEntryOk = (h) => !!h && Array.isArray(h.runs);']]); damaged(m); } catch (e) { threw = !/anchor missing/.test(e.message); if (!threw) bad('[16] ' + e.message); } return threw; })());
}

// ---- [17] RC2-02 / RC2-03 (cloud audit 2026-11-11): the readings a client may have fixed the target from ----
console.log('-- [17] RC2-02 / RC2-03: a family that borrows -- what the client may have held when the run started --');
{
  const now = 100 * DAY, HR = 3600000, t0 = now - 9 * DAY, t = now - 3 * DAY, B = 9001;   // B: the duo run under test
  let SEED = 9700; while (PP.targetOffset(SEED) !== 0) SEED++;   // a run seed without an offset: the target is the line itself
  const solo5 = [12, 12, 12, 12, 12].map((d) => ['solo', d]), own2 = [['duo', 30], ['duo', 10]];
  const hWithout = PP.elpHiddenFor('duo', own2.concat(solo5), LN), hWith = PP.elpHiddenFor('duo', [['solo', 7]].concat(own2, solo5), LN), hFinal = PP.elpHiddenFor('duo', [['solo', 13]].concat(own2, solo5), LN);
  const tOf = (h) => PP.targetOf(0, LN.duo, SEED, h, false);
  T('[17] the numbers: five solo runs at 12 and two duo runs (10, 30) -- the duo skill borrows the newest solo run and keeps the middle of the three: ' + hWithout + ' (target ' + tOf(hWithout) + '); with one more solo run at 7 before it ' + hWith + ' (target ' + tOf(hWith) + '); the same run at 13: ' + hFinal + ' (target ' + tOf(hFinal) + '). A duo run at 17 passes the second target only',
    hWithout === 1920 && hWith === 1150 && hFinal === 2080 && tOf(hWithout) === 19 && tOf(hWith) === 11 && tOf(hFinal) === 21);
  // player p: five solo runs at 12 (placed by them), then his own duo runs; settled a day later
  function base(m, p, duoOwn, st) {
    st = st || { hist: {}, elpTab: [] };
    [12, 12, 12, 12, 12].forEach((d, i) => m.ratingHistUpsert(st, p, 'solo', 0, 100 + i, d, t0 + i * MIN, F, 500 + i));
    (duoOwn || [10, 30]).forEach((d, i) => m.ratingHistUpsert(st, p, 'duo', 0, 150 + i, d, t0 + (5 + i) * MIN, F, 550 + i));
    m.elpSettleAll(st, 0, t0 + DAY);
    return st;
  }
  const runB = (out) => out.find((x) => x.runId === B && x.k.split('|')[1] === 'duo');
  // (a) TIE: a solo run A (depth 7) and the duo run B first seen at the same instant; the job orders the two by run id
  function tie(m, idA, duoOwn) {
    const st = base(m, 'X', duoOwn);
    m.ratingHistUpsert(st, 'X', 'solo', 0, idA, 7, t, F, 9801); m.ratingHistUpsert(st, 'X', 'duo', 0, B, 17, t, F, SEED);
    const order = m.elpPassOrder(st, 'X', 0, t + MIN), lists = m.elpBeforeLists ? m.elpBeforeLists(st, 'X', 0, 'duo', B, t, order) : [], listsA = m.elpBeforeLists ? m.elpBeforeLists(st, 'X', 0, 'solo', idA, t, order) : [];
    const out = m.elpSettleAll(st, 0, t + MIN);
    return { out, b: runB(out), a: out.find((x) => x.runId === idA), first: out[0] && out[0].runId, lists, listsA };
  }
  const tieOk = (m) => [9002, 9000].every((idA) => { const r = tie(m, idA); return r.out.length === 2 && r.first === Math.min(idA, B) && !!r.b && r.b.T === 11 && r.b.pass === true && r.b.d > 0; });
  { const hi = tie(v, 9002), lo = tie(v, 9000);
    T('[17] RC2-02 (same pass): a solo run and a duo run first seen at the same instant -- the job settles the lower run id first, the player played them in one order. The duo run reads both orders and takes the better: target 11 whichever id is lower (B first: ' + JSON.stringify([hi.b.T, hi.b.pass, hi.b.d]) + ' / A first: ' + JSON.stringify([lo.b.T, lo.b.pass, lo.b.d]) + '), the job\'s own reading alone would say 19 and a miss for one of them',
      tieOk(v) && hi.first === B && lo.first === 9000 && hi.b.alts === 2 && lo.b.alts === 2 && hi.b.d === lo.b.d, JSON.stringify([hi.out, lo.out]));
    eq('[17] elpBeforeLists (B settles first by id): the job\'s own list first (A not in it), then the list with A', hi.lists.map((l) => [l.length, l[0]]), [[7, ['duo', 30]], [8, ['solo', 7]]]);
    eq('[17] elpBeforeLists (A settles first by id): the job\'s own list first (A in it), then the list without A', lo.lists.map((l) => [l.length, l[0]]), [[8, ['solo', 7]], [7, ['duo', 30]]]);
    T('[17] the solo run of the pair (five own solo runs before it): its skill is the same from every list -- one target (alts 1), whichever id is lower', hi.a.alts === 1 && lo.a.alts === 1 && hi.a.T === lo.a.T && hi.listsA.length === 2 && new Set(hi.listsA.concat(lo.listsA).map((l) => PP.elpHiddenFor('solo', l, LN))).size === 1, JSON.stringify([hi.a, lo.a])); }
  // (b) SAVE: a solo run S parked at a save point (depth 7) before B; the job has not settled S, the client counted it at its save depth
  function save(m, segs, duoOwn) {
    const st = base(m, 'X', duoOwn);
    for (const [d, fl, at] of segs) m.ratingHistUpsert(st, 'X', 'solo', 0, 9003, d, at, fl, 9801);
    m.ratingHistUpsert(st, 'X', 'duo', 0, B, 17, t, F, SEED);
    const out = m.elpSettleAll(st, 0, t + MIN);
    return { st, out, b: runB(out), S: st.hist['X|solo|0'].runs[5] };
  }
  const PARKED = [[7, SUS, t - HR]], PARKED2 = [[5, 0, t - 2 * HR], [7, SUS, t - HR]];
  const saveOk = (m, segs) => { const r = save(m, segs); return r.out.length === 1 && !!r.b && r.b.T === 11 && r.b.pass === true && r.S[3] === 0 && r.S[1] === 7; };
  { const r = save(v, PARKED), r2 = save(v, PARKED2);
    T('[17] RC2-02 (save point): a solo run parked at depth 7 before the duo run -- it waits (not settled), the duo run still reads it at its save depth beside the job\'s own reading: target 11, passed (+' + r.b.d + '); the save point is kept on the run (r[9] = [7, seen, 0 = still parked])', saveOk(v, PARKED) && r.b.alts === 2 && JSON.stringify(r.S[9]) === JSON.stringify([7, t - HR, 0]) && r.S.length === 10, JSON.stringify([r.out, r.S]));
    T('[17] ... the same when the run entered unparked (depth 5) and was parked by a later segment (depth 7)', saveOk(v, PARKED2) && JSON.stringify(r2.S[9]) === JSON.stringify([7, t - HR, 0]) && r2.S[2] === t - 2 * HR, JSON.stringify([r2.out, r2.S])); }
  // (b2) a run of another family that never ended (a crash after a checkpoint, a seat that left its team): the client noted it at
  //   the checkpoint, the job settles it only once it lies idle (a day)
  { const CRASH = [[7, 0, t - HR]], r = save(v, CRASH);
    T('[17] RC2-02 (never ended): a solo run with one plain segment (depth 7, no final, not parked) before the duo run -- the job has not settled it (it waits ' + (R.IDLE_MS / HR) + ' h idle), the duo run still reads it at that depth: target 11, passed; no save point on it',
      saveOk(v, CRASH) && r.b.alts === 2 && r.S.length === 9 && R.IDLE_MS > 2 * HR, JSON.stringify([r.out, r.S]));
    // ... but a run that MOVED after the duo run was first seen was not left behind when it started: no such reading
    const st = base(v, 'X');
    v.ratingHistUpsert(st, 'X', 'solo', 0, 9003, 7, t - HR, 0, 9801); v.ratingHistUpsert(st, 'X', 'duo', 0, B, 17, t, F, SEED); v.ratingHistUpsert(st, 'X', 'solo', 0, 9003, 9, t + HR, 0, 9801);
    const b = runB(v.elpSettleAll(st, 0, t + 2 * HR));
    T('[17] ... a plain run that moved after the duo run was first seen (a segment an hour later) was not left behind when the duo run started: the job\'s own reading only (target 19, a miss)', !!b && b.T === 19 && b.pass === false && b.alts === 1, JSON.stringify(b));
    eq('[17] elpOpenAt: parked then -> its save depth; never ended, not parked, nothing seen after `at` -> the depth the job holds; ended / parked now without a save point by then / moved since -> none',
      [v.elpOpenAt([1, 7, 10, 0, 0, 0, 10, 0, 0], 20), v.elpOpenAt([1, 7, 10, 0, 0, 0, 30, 0, 0], 20), v.elpOpenAt([1, 7, 10, 0, 0, 0, 10, 1, 0], 20), v.elpOpenAt([1, 9, 10, 0, 0, 0, 30, 2, 0, [9, 30, 0]], 20), v.elpOpenAt([1, 9, 10, 0, 0, 0, 15, 2, 0, [9, 15, 0]], 20), v.elpOpenAt([1, 13, 10, 2, 0, 0, 30, 1, 0, [7, 12, 30]], 20)],
      [7, null, null, null, 9, 7]); }
  // the save points on the run: [depth, seen at, gone on at] x n
  { const st = { hist: {} }, k = 'U|solo|0', snap = () => JSON.stringify(st.hist[k].runs[0][9]);
    v.ratingHistUpsert(st, 'U', 'solo', 0, 1, 7, 1000, SUS, 11); const a = snap();
    v.ratingHistUpsert(st, 'U', 'solo', 0, 1, 7, 1500, SUS, 11); const a2 = snap();   // the same save point read again
    v.ratingHistUpsert(st, 'U', 'solo', 0, 1, 9, 2000, SUS, 11); const b = snap();    // gone on and parked again, seen as one segment
    v.ratingHistUpsert(st, 'U', 'solo', 0, 1, 11, 2500, 0, 11); const b2 = snap();    // gone on
    v.ratingHistUpsert(st, 'U', 'solo', 0, 1, 13, 3000, F, 11); const c = snap();
    v.ratingHistUpsert(st, 'U', 'solo', 0, 1, 13, 4000, SUS, 11); const d = snap();   // a stray parked segment after the final one
    v.ratingHistUpsert(st, 'U', 'solo', 0, 2, 4, 5000, F, 12); v.ratingHistUpsert(st, 'U', 'solo', 0, 3, 4, 6000, 0, 13);
    v.ratingHistUpsert(st, 'U', 'solo', 0, 4, 6, 7000, SUS, 14); v.ratingHistUpsert(st, 'U', 'solo', 0, 4, 12, 8000, F, 14);   // parked, then its final segment
    eq('[17] ratingHistUpsert: the save points (r[9]) -- one added when the run parks (the same depth again adds none), closed when the next segment comes (another save point, a plain segment, the final one), untouched after the final segment; a run that never parked has none',
      [a, a2, b, b2, c, d, st.hist[k].runs[1].length, st.hist[k].runs[2].length, JSON.stringify(st.hist[k].runs[3][9])], ['[7,1000,0]', '[7,1000,0]', '[7,1000,2000,9,2000,0]', '[7,1000,2000,9,2000,2500]', '[7,1000,2000,9,2000,2500]', '[7,1000,2000,9,2000,2500]', 9, 9, '[6,7000,8000]']);
    const run = (sv) => [1, 0, 0, 0, 0, 0, 0, 0, 0, sv];
    eq('[17] elpSaveAt: the depth a run stood parked at when a run first seen at `at` started -- its newest save point seen by then, unless it had gone on from it before `at`',
      [v.elpSaveAt([1, 0, 0, 0, 0, 0, 0, 0, 0], 5), v.elpSaveAt(run([7, 10, 0]), 9), v.elpSaveAt(run([7, 10, 0]), 10), v.elpSaveAt(run([7, 10, 0]), 99), v.elpSaveAt(run([7, 10, 20]), 15), v.elpSaveAt(run([7, 10, 20]), 20), v.elpSaveAt(run([7, 10, 20]), 21),
        v.elpSaveAt(run([7, 10, 20, 9, 20, 0]), 15), v.elpSaveAt(run([7, 10, 20, 9, 20, 0]), 25), v.elpSaveAt(run([7, 10, 20, 9, 20, 30]), 31), v.elpSaveAt(run(7), 50)],
      [null, null, 7, 7, 7, 7, null, 7, 9, null, null]); }
  // (c) SAVE2: S parked (7), then B, then S went on to its final depth 13 -- all before one pass (and: B settled while S was parked)
  function save2(m, split, duoOwn) {
    const st = base(m, 'X', duoOwn), out = [];
    m.ratingHistUpsert(st, 'X', 'solo', 0, 9003, 7, t - HR, SUS, 9801); m.ratingHistUpsert(st, 'X', 'duo', 0, B, 17, t, F, SEED);
    if (split) out.push(...m.elpSettleAll(st, 0, t + MIN));
    m.ratingHistUpsert(st, 'X', 'solo', 0, 9003, 13, t + HR, F, 9801);
    out.push(...m.elpSettleAll(st, 0, t + 2 * HR));
    return { st, out, b: runB(out), s: out.find((x) => x.runId === 9003), lp: st.hist['X|all|0'].lp, S: st.hist['X|solo|0'].runs[5] };
  }
  const save2Ok = (m) => { const one = save2(m, false), two = save2(m, true); return one.out.length === 2 && one.out[0].runId === 9003 && !!one.b && one.b.T === 11 && one.b.pass === true && one.S[1] === 13 && !!two.b && two.b.T === 11 && one.b.d === two.b.d && one.s.d === two.s.d && one.lp === two.lp; };
  { const one = save2(v, false), two = save2(v, true);
    T('[17] RC2-02 (parked, then finished): the solo run parked at 7, the duo run played, the solo run finished at 13 -- one pass settles the solo run first and its own reading counts it at 13 (target 21: a miss); the reading at its save depth gives the target the dial showed (11): passed. One pass = two passes (the duo run settled while the other was parked): ' + JSON.stringify([one.b.T, one.b.d, one.lp]) + ' / ' + JSON.stringify([two.b.T, two.b.d, two.lp]),
      save2Ok(v) && JSON.stringify(one.S[9]) === JSON.stringify([7, t - HR, t + HR]) && one.b.alts >= 2 && one.s.alts === 1, JSON.stringify([one.out, two.out])); }
  // (c2) a run that was parked and went on BEFORE the other run was first seen counts at what it reached, like any run
  function wentOn(m) {
    const st = base(m, 'X');
    m.ratingHistUpsert(st, 'X', 'solo', 0, 9003, 7, t - 3 * HR, SUS, 9801);
    m.ratingHistUpsert(st, 'X', 'solo', 0, 9003, 13, t - 2 * HR, F, 9801); m.elpSettleAll(st, 0, t - 2 * HR + MIN);
    m.ratingHistUpsert(st, 'X', 'duo', 0, B, 17, t, F, SEED);
    return { b: runB(m.elpSettleAll(st, 0, t + MIN)), S: st.hist['X|solo|0'].runs[5] };
  }
  const wentOnOk = (m) => { const r = wentOn(m); return !!r.b && r.b.T === 21 && r.b.pass === false && r.b.alts === 1; };
  T('[17] a run that was parked (7) and finished (13) two hours BEFORE the duo run was first seen counts at 13 only: target 21, one reading -- a save point is no lower reading for every later run', wentOnOk(v) && JSON.stringify(wentOn(v).S[9]) === JSON.stringify([7, t - 3 * HR, t - 2 * HR]), JSON.stringify(wentOn(v)));
  // (c3) two save points of one run: the duo run reads the one the other run stood at when the duo run was first seen
  function twoSaves(m) {
    const st = base(m, 'X');
    m.ratingHistUpsert(st, 'X', 'solo', 0, 9003, 7, t - 3 * HR, SUS, 9801);   // the solo run parked at 7
    m.ratingHistUpsert(st, 'X', 'duo', 0, B, 6, t - 2 * HR, SUS, SEED);        // the duo run started (the dial read the solo run at 7) and was parked itself
    m.ratingHistUpsert(st, 'X', 'solo', 0, 9003, 9, t - HR, SUS, 9801);        // the solo run went on, parked again at 9
    m.ratingHistUpsert(st, 'X', 'solo', 0, 9003, 13, t, F, 9801);              // ... and finished at 13
    m.ratingHistUpsert(st, 'X', 'duo', 0, B, 12, t + HR, F, SEED);             // the duo run finished at 12 (between the target of its start, 11, and that of the newer save point, 14)
    return { b: runB(m.elpSettleAll(st, 0, t + 2 * HR)), S: st.hist['X|solo|0'].runs[5] };
  }
  const twoSavesOk = (m) => { const r = twoSaves(m); return !!r.b && r.b.T === 11 && r.b.pass === true; };
  { const h9 = PP.elpHiddenFor('duo', [['solo', 9]].concat(own2, solo5), LN);
    T('[17] two save points of one run (7, then 9, then finished at 13) around a duo run that started while it stood at 7 and was itself parked meanwhile: the duo run (finished at 12) reads the save point of ITS start (7 -> target 11: passed), not the newest one (9 -> target ' + tOf(h9) + ': a miss) nor the final depth (21)',
      twoSavesOk(v) && tOf(h9) === 14 && h9 === 1450 && JSON.stringify(twoSaves(v).S[9]) === JSON.stringify([7, t - 3 * HR, t - HR, 9, t - HR, t]), JSON.stringify(twoSaves(v))); }
  // (d) a family he has MIN_RUNS own runs in: nothing of this moves it
  { const OWN5 = [20, 20, 20, 20, 20], tOwn = tOf(PP.hiddenOf(OWN5));
    const got = [tie(v, 9002, OWN5).b, tie(v, 9000, OWN5).b, save(v, PARKED, OWN5).b, save2(v, false, OWN5).b, save2(v, true, OWN5).b];
    T('[17] a family he has five own runs in is never touched: the same four situations with five own duo runs at 20 -- one target (' + tOwn + ', alts 1) every time, the run at 17 misses as before', tOwn === 20 && got.every((x) => !!x && x.T === tOwn && x.alts === 1 && x.pass === false), JSON.stringify(got)); }
  // (e) RC2-03: the row's skills were computed under the lines of his last settle pass; a new table moved the solo lines since
  const NEWSOLO = [2, 6, 10, 13, 24, 35, 42];
  const newTab = (m, st, ms) => { const byFam = {}; for (const f of PP.ELP_FAMS) byFam[f] = { N: 300, w: 1, pass: ELP.PRIOR[f].slice() }; byFam.solo = { N: 300, w: 1, pass: NEWSOLO.slice() }; m.elpTabRecord(st, 0, 20261002, ms, byFam); };
  function rowCouch(m, opts) {
    const st = { hist: {}, elpTab: [] };
    [12, 12, 12, 12, 12].forEach((d, i) => m.ratingHistUpsert(st, 'R', 'solo', 0, 100 + i, d, t0 + i * MIN, F, 500 + i)); m.elpSettleAll(st, 0, t0 + DAY);
    const c = st.hist['R|all|0'], row = (c.h || []).slice(), ht = c.ht;
    if (opts && opts.noStamp) delete c.ht;
    newTab(m, st, t0 + 2 * DAY);
    const lines = m.elpLinesByFam(st, 0, t), hJob = PP.elpHiddenFor('duo', solo5, lines);
    m.ratingHistUpsert(st, 'R', 'duo', 0, B, 20, t, F, SEED);   // no roster: the couch pair / a run from before the roster rule
    const out = m.elpSettleAll(st, 0, t + MIN);
    return { row, ht, hJob, tJob: PP.targetOf(0, lines.duo, SEED, hJob, false), tRow: PP.targetOf(0, lines.duo, SEED, row[1], false), b: runB(out), solo: lines.solo, htAfter: c.ht, rowAfter: c.h };
  }
  const rowCouchOk = (m) => { const r = rowCouch(m); return r.row[1] === 1920 && r.hJob === 2133 && r.tJob === 21 && r.tRow === 19 && !!r.b && r.b.T === 19 && r.b.pass === true && r.b.d > 0; };
  { const r = rowCouch(v), n = rowCouch(v, { noStamp: true });
    T('[17] RC2-03 (couch / no roster): his row carries the duo skill 1920 (five solo runs read through the lines of his last settle pass); a new table moved the solo lines (' + JSON.stringify(r.solo) + '): read fresh the skill is ' + r.hJob + ' (target ' + r.tJob + '). The client read the row (target ' + r.tRow + '): the run at 20 passes -- the settle takes the row\'s skill as one more reading',
      rowCouchOk(v) && r.b.alts === 2 && r.ht === t0 + DAY && r.htAfter === t + MIN && JSON.stringify(r.solo) === JSON.stringify(NEWSOLO), JSON.stringify(r));
    T('[17] ... the row is stamped when its skills are computed (ht); an entry without the stamp (the job before this rule) gives no row reading: target ' + n.b.T + ', a miss -- and is stamped by this pass', n.b.T === 21 && n.b.pass === false && n.b.alts === 1 && n.htAfter === t + MIN, JSON.stringify(n.b)); }
  // (f) RC2-03 in a team: the hello carried the row's skill -- the frozen level takes it when it gives the lower line
  function rowTeam(m) {
    const st = { hist: {}, elpTab: [] };
    [12, 12, 12, 12, 12].forEach((d, i) => m.ratingHistUpsert(st, 'M', 'solo', 0, 100 + i, d, t0 + i * MIN, F, 500 + i));
    [24, 24, 24, 24, 24].forEach((d, i) => m.ratingHistUpsert(st, 'N', 'duo', 0, 200 + i, d, t0 + i * MIN, F, 600 + i)); m.elpSettleAll(st, 0, t0 + DAY);
    const rowM = st.hist['M|all|0'].h[1];
    newTab(m, st, t0 + 2 * DAY);
    const lines = m.elpLinesByFam(st, 0, t), hJob = PP.elpHiddenFor('duo', solo5, lines);
    for (const p of ['M', 'N']) m.ratingHistUpsert(st, p, 'duo', 0, B, 21, t, F, SEED);
    m.elpTeamNote(st, B, ['M', 'N'], 'duo', 0, t);
    const out = m.elpSettleAll(st, 0, t + MIN).filter((x) => x.runId === B);
    return { out, own: PP.teamHiddenOf([hJob, 2400]), row: PP.teamHiddenOf([rowM, 2400]), frozen: st.elpTeam[String(B)].h, lineOwn: PP.targetLineOf(0, lines.duo, PP.teamHiddenOf([hJob, 2400]), false), lineRow: PP.targetLineOf(0, lines.duo, PP.teamHiddenOf([rowM, 2400]), false) };
  }
  const rowTeamOk = (m) => { const r = rowTeam(m); return r.own === 2267 && r.row === 2160 && r.lineOwn === 22 && r.lineRow === 21 && r.frozen === 2160 && r.out.length === 2 && r.out.every((x) => x.T === 21 && x.pass === true && x.teamH === 2160); };
  { const r = rowTeam(v);
    T('[17] RC2-03 (team): the member\'s hello carried his row\'s duo skill (1920, level ' + r.row + ', line ' + r.lineRow + '); read fresh under the new lines the level is ' + r.own + ' (line ' + r.lineOwn + '). The run freezes the level with the lower line: both seats read target 21 and pass at 21', rowTeamOk(v), JSON.stringify(r)); }
  // (g) the row's skill is a reading only when the row carried it by the time the run was first seen
  function lateRow(m) {
    const st = { hist: {} };
    [16, 16, 16, 16, 16].forEach((d, i) => m.ratingHistUpsert(st, 'Y', 'duo', 0, 100 + i, d, now - 9 * DAY + i * MIN, F, 500 + i)); m.elpSettleAll(st, 0, now - 8 * DAY);
    m.ratingHistUpsert(st, 'Y', 'solo', 0, 200, 4, now - 6 * DAY, SUS, SEED);                                              // a solo run, parked
    [3, 3, 3].forEach((d, i) => m.ratingHistUpsert(st, 'Y', 'duo', 0, 300 + i, d, now - 5 * DAY + i * MIN, F, 9300 + i)); m.elpSettleAll(st, 0, now - 4 * DAY);   // three shallow duo runs after it: his row moves down
    const rowLater = st.hist['Y|all|0'].h[0];
    m.ratingHistUpsert(st, 'Y', 'solo', 0, 200, 7, now - 3 * DAY, F, SEED);
    const x = m.elpSettleAll(st, 0, now - 2 * DAY)[0];
    return { x, rowLater, hBefore: PP.elpHiddenFor('solo', [16, 16, 16, 16, 16].map((d) => ['duo', d]), LN) };
  }
  const lateRowOk = (m) => { const r = lateRow(m); return r.hBefore === 1000 && r.rowLater === 200 && PP.targetOf(0, LN.solo, SEED, 200, false) === 2 && !!r.x && r.x.runId === 200 && r.x.T === 10 && r.x.pass === false; };   // the row after the three shallow duo runs: the three newest duo runs (3, 3, 3) read on the solo scale = 2.0

  { const r = lateRow(v);
    T('[17] a row computed AFTER the run was first seen is no reading for it: a solo run parked while his skill read 1000 (target 10); three shallow runs then move his row to ' + r.rowLater + ' (target 2); finished at 7 the run still reads target 10 -- a miss (the client fixed the target when it started)', lateRowOk(v) && r.x.alts === 1, JSON.stringify(r)); }
  // (g2) a run of his own family that never ended settles when the next one comes: the client had no receipt to wait for and read the row
  function danglingRow(m) {
    const st = { hist: {} };
    [10, 14, 16, 18, 22].forEach((d, i) => m.ratingHistUpsert(st, 'D', 'duo', 0, 100 + i, d, t0 + i * MIN, F, 500 + i)); m.elpSettleAll(st, 0, t0 + DAY);
    const row = st.hist['D|all|0'].h[1];
    m.ratingHistUpsert(st, 'D', 'duo', 0, 300, 30, t - HR, 0, 9300);   // a duo run that never ended (a crash after the checkpoint at 30)
    const mid = m.elpSettleAll(st, 0, t - HR + MIN).length;
    m.ratingHistUpsert(st, 'D', 'duo', 0, B, 16, t, F, SEED);
    const out = m.elpSettleAll(st, 0, t + MIN);
    return { row, mid, o: out.find((x) => x.runId === 300), b: runB(out) };
  }
  const danglingRowOk = (m) => { const r = danglingRow(m); return r.row === 1600 && r.mid === 0 && !!r.o && !!r.b && r.b.T === 16 && r.b.pass === true; };
  { const r = danglingRow(v), hw = PP.hiddenOf([30, 22, 18, 16, 14, 10]);
    T('[17] a run of his own family that never ended (depth 30) settles when his next run of the family comes; the job\'s own reading of that next run counts it (skill ' + hw + ', target ' + tOf(hw) + ': a miss at 16) -- his client had no receipt to wait for and read the row (1600, target 16): the row\'s skill stays a reading, the run passes. The one case a family with five own runs reads a second target',
      danglingRowOk(v) && hw === 1750 && tOf(hw) === 17 && r.b.alts === 2 && r.o.alts === 1, JSON.stringify(r)); }
  // (h) the row's skill is no reading when a run of his that this pass settles surely came first: two runs in one pass = in two
  function chainDiffs(m, n) {
    let s0 = 20261111, diff = 0;
    const rnd = () => { s0 = (Math.imul(s0, 1103515245) + 12345) >>> 0; return s0 / 4294967296; }, ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
    for (let i = 0; i < n; i++) {
      const fams = rnd() < 0.5 ? ['duo', 'duo'] : (rnd() < 0.5 ? ['solo', 'duo'] : ['duo', 'solo']);
      const depths = Array.from({ length: ri(5, 8) }, () => ri(1, 30)), run = { dA: ri(0, 30), sA: ri(1, 2 ** 31 - 1), dB: ri(0, 30), sB: ri(1, 2 ** 31 - 1) };
      const go = (split) => { const st = { hist: {} }; depths.forEach((d, j) => m.ratingHistUpsert(st, 'C', 'duo', 0, 100 + j, d, now - 10 * DAY + j * MIN, F, 500 + j)); m.elpSettleAll(st, 0, now - 9 * DAY);
        const tA = now - 10 * MIN, tB = now - 2 * MIN; m.ratingHistUpsert(st, 'C', fams[0], 0, 7001, run.dA, tA, F, run.sA); if (split) m.elpSettleAll(st, 0, tA + 1000); m.ratingHistUpsert(st, 'C', fams[1], 0, 9001, run.dB, tB, F, run.sB);
        m.elpSettleAll(st, 0, now); const r = st.hist['C|' + fams[1] + '|0'].runs.find((x) => x[0] === 9001); return JSON.stringify([r[4], r[5], st.hist['C|all|0'].lp]); };
      if (go(true) !== go(false)) diff++;
    }
    return diff;
  }
  T('[17] two runs of one player, minutes apart (300 histories; the same family or two): settled in one pass = in two passes -- the row\'s skill is no reading for the second while the first surely came before it (' + chainDiffs(v, 300) + ' differ)', chainDiffs(v, 300) === 0);
  // (i) the team level a run freezes: the job's own stands unless another combination of the members' readings gives a LOWER line
  { const D = LN.duo, L = (th) => PP.targetLineOf(0, D, th, false);
    eq('[17] elpTeamPick: one reading each -> the job\'s own; a second reading with a lower line wins (2000 / 1500 with 800 -> 1150); one with the same line does not move the level (1990 below, 2010 above: own 1400 stands); among the lowest lines the highest level; none + a value',
      [v.elpTeamPick([[2000], [800]], [D]), v.elpTeamPick([[2000, 1500], [800]], [D]), v.elpTeamPick([[2000, 1990], [800]], [D]), v.elpTeamPick([[2000, 2010], [800]], [D]), v.elpTeamPick([[2000, 1500, 1450], [800]], [D]), v.elpTeamPick([[null, 1600], [2400]], [D]), v.elpTeamPick([[1600, null], [2400]], [D]), v.elpTeamPick([[null], [null]], [D])],
      [1400, 1150, 1400, 1400, 1150, 2000, 2000, null]);
    T('[17] elpTeamPick lines: ' + [1400, 1395, 1405, 1150, 1125, 2000, 2400].map((x) => x + ' -> ' + L(x)).join(', '), L(1400) === 14 && L(1395) === 14 && L(1405) === 14 && L(1150) === 11 && L(1125) === 11 && L(2000) === 20 && L(2400) === 24);
    const big = [0, 1, 2, 3].map((i) => [2600, 2400, 2200, 2000, 1800, 1600, 1400, 1200, 1000 + i]), pick = v.elpTeamPick(big, [D]);
    T('[17] elpTeamPick past 4096 combinations (four members, nine readings each): each member\'s lowest reading -- the lowest line is still found (' + L(pick) + ', own ' + L(2600) + ')', L(pick) === L(PP.teamHiddenOf(big.map((x) => Math.min.apply(null, x)))) && L(pick) < L(2600)); }
  // the tie through a team run: member M (borrows) played a solo run at the instant the team run was first seen
  function teamTie(m, idA) {
    const st = base(m, 'M');
    [24, 24, 24, 24, 24].forEach((d, i) => m.ratingHistUpsert(st, 'N', 'duo', 0, 200 + i, d, t0 + i * MIN, F, 600 + i)); m.elpSettleAll(st, 0, t0 + DAY + 1);
    m.ratingHistUpsert(st, 'M', 'solo', 0, idA, 7, t, F, 9801);
    for (const p of ['M', 'N']) m.ratingHistUpsert(st, p, 'duo', 0, B, 20, t, F, SEED);
    m.elpTeamNote(st, B, ['M', 'N'], 'duo', 0, t);
    const out = m.elpSettleAll(st, 0, t + MIN).filter((x) => x.runId === B);
    return { out, frozen: st.elpTeam[String(B)].h };
  }
  const teamTieOk = (m) => [9002, 9000].every((idA) => { const r = teamTie(m, idA); return r.frozen === PP.teamHiddenOf([hWith, 2400]) && r.out.length === 2 && r.out.every((x) => x.T === 18 && x.pass === true); });
  T('[17] RC2-02 in a team: the member who borrows played a solo run at the instant the team run came -- the level freezes with the lower line (his skill with that run: ' + PP.teamHiddenOf([hWith, 2400]) + ' -> target 18; without: ' + PP.teamHiddenOf([hWithout, 2400]) + ' -> 21), whichever id is lower; both seats pass (the run reached 20)',
    teamTieOk(v) && PP.teamHiddenOf([hWith, 2400]) === 1775 && PP.teamHiddenOf([hWithout, 2400]) === 2160 && PP.targetLineOf(0, LN.duo, 2160, false) === 21);
  // (j) never below the job's own reading: random worlds, the code against a copy that reads the job's own only (the code before the fix)
  const OWN_ONLY = [
    ['  for (const tieAll of [false, true]) for (const saved of [false, true]) {', '  for (const tieAll of []) for (const saved of [false, true]) {'],
    ['befores.concat(rowH == null ? [] : [null])', 'befores'],
    ['tm.h = elpTeamPick(tm.r.map((p) => elpMemberReadings(st, p, fam, s, r[0] >>> 0, at, nowMs, ctx)), elpCandidateTabs(st, s, at, nowMs).map((tb) => tb[fam]));', 'tm.h = pointsPlan.teamHiddenOf(tm.r.map((p) => elpMemberHiddenBefore(st, p, fam, s, r[0] >>> 0, at, nowMs, ctx)));'],
  ];
  function neverWorse(m0, m1, seed0, iters) {
    let seed = seed0;
    const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed / 4294967296; }, ri = (n) => Math.floor(rnd() * n);
    const FM = ['solo', 'duo', 'trio', 'quad'], SIZE = { solo: 1, duo: 2, trio: 3, quad: 4 }, PL = ['p0', 'p1', 'p2', 'p3'], T0 = Date.UTC(2026, 10, 20);
    const res = { worse: 0, baseDiff: 0, moved: 0, firsts: 0, first: null };
    for (let it = 0; it < iters; it++) {
      const pick = (fam) => PL.slice().sort(() => rnd() - 0.5).slice(0, SIZE[fam]);
      const baseEv = [], lastEv = []; let id = 1000, at = T0;
      for (let i = 0, N = 6 + ri(14); i < N; i++) { at += (1 + ri(3)) * HR; const fam = FM[ri(4)]; baseEv.push({ at, pl: pick(fam), fam, id: id++, depth: 3 + ri(40), fl: F }); }
      const tabAt = rnd() < 0.5 ? at + 2 * DAY : 0, tabFam = FM[ri(4)], shift = 1 + ri(4);
      at += 4 * DAY;
      for (let i = 0, N = 3 + ri(4); i < N; i++) {
        if (rnd() < 0.5) at += (1 + ri(2)) * HR;
        const fam = FM[ri(4)], e = { at, pl: pick(fam), fam, id: id++, depth: 3 + ri(40), fl: rnd() < 0.25 ? SUS : F };
        lastEv.push(e);
        if (e.fl === SUS && rnd() < 0.5) lastEv.push({ at: at + (rnd() < 0.5 ? 0 : HR), pl: e.pl, fam, id: e.id, depth: e.depth + ri(10), fl: F, more: 1 });   // parked, then finished later in the batch
      }
      const end = at + 2 * HR;
      const play = (m) => {
        const st = { hist: {}, elpTab: [] };
        const feed = (e) => { for (const p of e.pl) m.ratingHistUpsert(st, p, e.fam, 0, e.id, e.depth, e.at, e.fl, e.id); if (e.pl.length > 1 && !e.more) m.elpTeamNote(st, e.id, e.pl, e.fam, 0, e.at); };
        for (const e of baseEv) { feed(e); m.elpSettleAll(st, 0, e.at + MIN); }
        const baseSt = canon([st.hist, st.elpTeam || {}]), placed = {};
        for (const p of PL) placed[p] = !!(st.hist[p + '|all|0'] && st.hist[p + '|all|0'].placed);
        if (tabAt) { const byFam = {}; for (const f of PP.ELP_FAMS) byFam[f] = { N: 300, w: 1, pass: ELP.PRIOR[f].slice() }; byFam[tabFam] = { N: 300, w: 1, pass: ELP.PRIOR[tabFam].map((x, i) => x + (i ? shift : 0)) }; m.elpTabRecord(st, 0, 20261125, tabAt, byFam); }
        for (const e of lastEv.slice().sort((a, b) => a.at - b.at)) feed(e);
        return { baseSt, placed, out: m.elpSettleAll(st, 0, end) };
      };
      const a = play(m0), b = play(m1);
      if (a.baseSt !== b.baseSt) { res.baseDiff++; continue; }
      if (JSON.stringify(a.out.map((x) => [x.k, x.runId, x.T, x.d])) !== JSON.stringify(b.out.map((x) => [x.k, x.runId, x.T, x.d]))) res.moved++;
      for (const p of PL) {
        const x0 = a.out.find((x) => x.k.split('|')[0] === p), x1 = b.out.find((x) => x.k.split('|')[0] === p);
        if (!x0 && !x1) continue;
        res.firsts++;
        const bad1 = !x0 || !x1 || x0.runId !== x1.runId || x0.k !== x1.k || (a.placed[p] ? x1.d < x0.d : x1.T > x0.T);
        if (bad1) { res.worse++; if (!res.first) res.first = { it, p, x0, x1 }; }
      }
    }
    return res;
  }
  { let m0 = null, r = null;
    try { m0 = mutantOf(OWN_ONLY); r = neverWorse(m0, v, 11, 150); } catch (e) { bad('[17] never-worse: ' + e.message); }
    if (r) {
      T('[17] never below the job\'s own reading: 150 random worlds (4 players, 4 families, clean history, then a table change and a last batch with ties, save points and parked-then-finished runs, one pass) -- against a copy that reads the job\'s own only, every player\'s first run of the pass gets the same or more (placed: the points; placing: the same target or a lower one): ' + r.worse + ' worse of ' + r.firsts + '; the clean history settles the same in both (' + r.baseDiff + ' differ)',
        r.worse === 0 && r.baseDiff === 0 && r.firsts > 300, JSON.stringify(r.first));
      T('[17] ... and the worlds are not trivial: the readings move a target or the points in ' + r.moved + ' of the 150', r.moved >= 20);
    } }
  // wiring pins
  T('[17] wiring: the settle takes the pass context (order + the rows as the pass began), the member readings and the team pick; the log line says when more than one target was read; the stamp is written where the skills are (the pass end, a seed without a new run, a late raise)',
    /const x = elpSettleRun\(st, q\.p, q\.c, o\.h, o\.r, o\.fam, seasonNow \| 0, nowMs, ctx\);/.test(SRC) && /const ctx = \{ order: new Map\(\), h0: new Map\(\), oldUntil: elpOldUntil\(st\) \};/.test(SRC) && /ctx\.h0\.set\(p, \{ h: c0\.h\.slice\(\), ht: Number\(c0\.ht\), lv: c0\.lv \? JSON\.parse\(JSON\.stringify\(c0\.lv\)\) : null \}\);/.test(SRC)
    && /\(x\.alts > 1 \? ' \(best of ' \+ x\.alts \+ ' targets his client may have shown\)' : ''\)/.test(SRC) && (SRC.match(/c\.ht = nowMs;/g) || []).length === 3 && !/\bht \| 0\b/.test(SRC)
    && [v.elpSaveAt, v.elpOpenAt, v.elpBeforeItems, v.elpBeforeLists, v.elpRowSkill, v.elpMemberReadings, v.elpTeamPick].every((f) => typeof f === 'function'));
  // mutations
  T('[17] baseline holds for the mutations below', tieOk(v) && saveOk(v, PARKED) && saveOk(v, PARKED2) && saveOk(v, [[7, 0, t - HR]]) && save2Ok(v) && wentOnOk(v) && twoSavesOk(v) && danglingRowOk(v) && rowCouchOk(v) && rowTeamOk(v) && lateRowOk(v) && teamTieOk(v) && chainDiffs(v, 120) === 0);
  T('[17] mutation "two runs first seen at the same instant: the job\'s id order only" turns the same-pass check red (the duo run settled first by id would miss)', redBy('[17] tie', [['  for (const tieAll of [false, true]) for (const saved of [false, true]) {', '  for (const tieAll of [false]) for (const saved of [false, true]) {']], tieOk));
  T('[17] mutation "a run parked at a save point never counts" turns the save-point checks red (parked; parked then finished)', redBy('[17] saved', [['  for (const tieAll of [false, true]) for (const saved of [false, true]) {', '  for (const tieAll of [false, true]) for (const saved of [false]) {']], (m) => saveOk(m, PARKED) || save2Ok(m)));
  T('[17] mutation "a run that enters parked carries no save point" turns the save-point check red', redBy('[17] no save point on entry', [['    h.runs.push(sus ? [runId, depth, nowMs, 0, 0, 0, nowMs, fin | sus | vb, runSeed | 0, [depth, nowMs, 0]] : ', '    h.runs.push(false ? [runId, depth, nowMs, 0, 0, 0, nowMs, fin | sus | vb, runSeed | 0, [depth, nowMs, 0]] : ']], (m) => saveOk(m, PARKED)));   // O991: the version bit is vb (7 or 8)
  T('[17] mutation "a later segment that parks the run records no save point" turns the two-segment check red', redBy('[17] no save point later', [['      else if (!open || (sv[sv.length - 3] | 0) !== (r[1] | 0)) { if (open) sv[sv.length - 1] = nowMs; (r[9] = sv || []).push(r[1] | 0, nowMs, 0); }', '']], (m) => saveOk(m, PARKED2)));
  const SAVE_AT = '    return (!sv[i + 2] || Number(sv[i + 2]) >= at) ? Math.max(0, sv[i] | 0) : null;';
  T('[17] mutation "a run that went on counts at what it reached only" turns the parked-then-finished and the two-save-point checks red (the parked one alone still holds)', redBy('[17] save point dropped', [[SAVE_AT, '    return !sv[i + 2] ? Math.max(0, sv[i] | 0) : null;']], (m) => save2Ok(m) || twoSavesOk(m))
    && !redBy('[17] save point dropped (control)', [[SAVE_AT, '    return !sv[i + 2] ? Math.max(0, sv[i] | 0) : null;']], (m) => saveOk(m, PARKED)));
  T('[17] mutation "a run that was ever parked counts at its save depth for good" turns the went-on-before check red (a lower reading for every later run)', redBy('[17] save point for good', [[SAVE_AT, '    return Math.max(0, sv[i] | 0);']], wentOnOk));
  T('[17] mutation "the newest save point only" turns the two-save-point check red (the run reads the save point of its own start)', redBy('[17] newest save point', [['    if (!(Number(sv[i + 1]) <= at)) continue;   // a save point seen after it: not what the client held then\n', '']], twoSavesOk));
  T('[17] mutation "the gone-on time is never written" turns the went-on-before check red', redBy('[17] never closed', [['      if (!sus) { if (open) sv[sv.length - 1] = nowMs; }', '      if (!sus) { }']], wentOnOk));
  const OPEN_AT = '  return (!elpRunEnded(x) && !elpRunParked(x) && !((x[6] || 0) > at)) ? Math.max(0, x[1] | 0) : null;';
  T('[17] mutation "a run that never ended counts only once it settles" turns the never-ended check red (the parked one still holds)', redBy('[17] never ended', [[OPEN_AT, '  return null;']], (m) => saveOk(m, [[7, 0, t - HR]])) && !redBy('[17] never ended (control)', [[OPEN_AT, '  return null;']], (m) => saveOk(m, PARKED)));
  T('[17] mutation "the row\'s skill is no reading across a run that never ended" turns the own-family check red (the run would miss at the target the job reads)', redBy('[17] row across a run that never ended', [['    if (!elpRunEnded(o.r)) continue;   // it never ended: no receipt the client could have been waiting for\n', '']], danglingRowOk));
  T('[17] mutation "the row\'s skill is no reading of the settle" turns the couch check red (the fresh skill under the new lines: a miss)', redBy('[17] no row reading', [['befores.concat(rowH == null ? [] : [null])', 'befores']], rowCouchOk));
  T('[17] mutation "the row\'s skill is no reading of a member" turns the team check red', redBy('[17] no row reading (team)', [['  if (rs != null) add(rs);', '']], rowTeamOk));
  T('[17] mutation "the row\'s skill whenever it was computed" turns the late-row check red (the run would pass on a skill his row got after it started)', redBy('[17] no stamp check', [['  if (!h0 || !(Number(h0.ht) <= at)) return null;', '  if (!h0) return null;']], lateRowOk));
  T('[17] mutation "the stamp through | 0" (a millisecond clock cut to 32 bits) turns the late-row check red', redBy('[17] stamp | 0', [['  if (!h0 || !(Number(h0.ht) <= at)) return null;', '  if (!h0 || !((h0.ht | 0) <= at)) return null;']], lateRowOk));
  T('[17] mutation "the row\'s skill though a run of his surely came first" turns one pass = two passes red', redBy('[17] row over a pending run', [['    if (o.fam === fam || !(fs0 === at || elpSaveAt(o.r, at) != null)) return null;', '']], (m) => chainDiffs(m, 300) === 0));
  T('[17] mutation "the team level from the job\'s own readings only" (the code before the fix) turns both team checks red', redBy('[17] team own only', [OWN_ONLY[2]], (m) => teamTieOk(m) || rowTeamOk(m)));
  T('[17] mutation "a reading with the SAME line moves the level" turns the pick red (own 1400 must stand beside 1405)', redBy('[17] pick on a tie', [['(line === bestLine && bestLine < ownLine && ', '(line === bestLine && ']], (m) => m.elpTeamPick([[2000, 2010], [800]], [LN.duo]) === 1400));
  T('[17] mutation "the pick takes the higher line" turns the pick red', redBy('[17] pick higher', [['    if (line < bestLine || (', '    if (line > bestLine || (']], (m) => m.elpTeamPick([[2000, 1500], [800]], [LN.duo]) === 1150 && m.elpTeamPick([[1600, null], [2400]], [LN.duo]) === 2000));
}

// ---- [18] Q402 / Q403 (cloud audit 2026-11-14): the order of a pass the job cannot know -- around the placement line, the one that leaves the player the most ----
console.log('-- [18] Q402 / Q403: around the placement line, the order his play may have had that leaves him the most --');
{
  const HR = 3600000, T0 = Date.UTC(2026, 10, 18);
  const lpOf = (st, p) => { const c = st.hist[p + '|all|0']; return (c && c.placed) ? (c.lp | 0) : -1; };
  const names = (order) => order.map((o) => o.fam + ' ' + (o.r[0] >>> 0));
  const NONE = { picks: null };   // the pass in the job's own orders (the settle before this rule)
  // Q402: two solo placement runs settled (ELP version 6: the third run places); a trio run parked (seen, never settled); then a NEW
  //   trio run and a solo run, both finished, first seen in one late pass. "Solo first, then the new trio run" (the parked run is
  //   counted after the solo run) and "the new trio run first, then solo" (the parked run is the third) hand the job the very same data.
  function q402World(m) {
    const st = { hist: {} };
    [12, 14].forEach((d, i) => m.ratingHistUpsert(st, 'Q', 'solo', 0, 100 + i, d, T0 + HR + i * MIN, F, 500 + i));
    m.elpSettleAll(st, 0, T0 + 2 * HR, NONE);
    const tP = T0 + 3 * HR;
    m.ratingHistUpsert(st, 'Q', 'trio', 0, 200, 20, tP, SUS, 600);
    m.elpSettleAll(st, 0, tP, NONE);
    const tX = tP + 45 * MIN;
    m.ratingHistUpsert(st, 'Q', 'trio', 0, 201, 18, tX, F, 601);
    m.ratingHistUpsert(st, 'Q', 'solo', 0, 300, 6, tX, F, 700);
    return { st, at: tX, p: 'Q' };
  }
  // Q403: `base` solo runs settled; then the batch, every run finished and first seen at the same tick
  const batchWorld = (base, batch) => (m) => {
    const st = { hist: {} };
    base.forEach((d, i) => m.ratingHistUpsert(st, 'Z', 'solo', 0, 100 + i, d, T0 + HR + i * MIN, F, 500 + i));
    m.elpSettleAll(st, 0, T0 + 2 * HR, NONE);
    const tX = T0 + 5 * HR;
    for (const [fam, id, d, seed] of batch) m.ratingHistUpsert(st, 'Z', fam, 0, id, d, tX, F, seed);
    return { st, at: tX, p: 'Z' };
  };
  const q403World = batchWorld([12], [['solo', 20, 6, 720], ['solo', 21, 8, 721], ['trio', 30, 20, 730]]);    // not placed, the pass crosses the line: the job's own order is the worst of three
  const ownBestWorld = batchWorld([12], [['solo', 20, 12, 720], ['solo', 21, 30, 721], ['trio', 30, 3, 730]]);   // ... the job's own order is the best of three
  const placedWorld = batchWorld([12, 14, 16], [['solo', 20, 3, 720], ['trio', 30, 40, 730], ['duo', 40, 2, 740]]);   // placed before the pass
  const belowWorld = batchWorld([], [['solo', 20, 30, 720], ['trio', 30, 3, 730]]);   // two runs in all, below the line (three)
  const forced = (m, world, i) => { const w = world(m), pk = new Map(); if (i) pk.set(w.p, i); const out = m.elpSettleAll(w.st, 0, w.at, { picks: pk }); return { lp: lpOf(w.st, w.p), out, st: w.st }; };
  const settled = (m, world, opt) => { const w = world(m), out = m.elpSettleAll(w.st, 0, w.at, opt); return { lp: lpOf(w.st, w.p), out, st: w.st, picks: out.picks, dropped: out.dropped }; };
  const ordersOf = (m, world) => { const w = world(m); return m.elpPassOrders(w.st, w.p, 0, w.at, m.elpLeftOf(w.st, w.p, 0)); };
  // a tie that lies wholly before the line (two runs tied, then three alone: the first of them is the third run, it seeds) / wholly behind it (the run on the line alone, then two tied)
  const tieBeforeWorld = (m) => { const w = batchWorld([], [['solo', 20, 6, 720], ['trio', 30, 20, 730]])(m); [21, 22, 23].forEach((id, i) => m.ratingHistUpsert(w.st, 'Z', 'solo', 0, id, 9 + i, w.at + (i + 1) * MIN, F, 740 + i)); w.at += 4 * MIN; return w; };
  const tieBehindWorld = (m) => { const w = batchWorld([12, 14], [['solo', 20, 6, 720]])(m); m.ratingHistUpsert(w.st, 'Z', 'solo', 0, 21, 8, w.at + MIN, F, 721); m.ratingHistUpsert(w.st, 'Z', 'trio', 0, 30, 20, w.at + MIN, F, 730); w.at += 2 * MIN; return w; };
  // Q402 without a tie: the solo run was first seen (a checkpoint) between the parked run and the new trio run, its final segment in the late pass
  function q402EarlyWorld(m) {
    const st = { hist: {} };
    [12, 14].forEach((d, i) => m.ratingHistUpsert(st, 'Q', 'solo', 0, 100 + i, d, T0 + HR + i * MIN, F, 500 + i));
    m.elpSettleAll(st, 0, T0 + 2 * HR, NONE);
    const tP = T0 + 3 * HR;
    m.ratingHistUpsert(st, 'Q', 'trio', 0, 200, 20, tP, SUS, 600);
    m.elpSettleAll(st, 0, tP, NONE);
    m.ratingHistUpsert(st, 'Q', 'solo', 0, 300, 3, tP + 20 * MIN, 0, 700);   // a checkpoint of the solo run: seen, not ready
    m.elpSettleAll(st, 0, tP + 20 * MIN, NONE);
    const tX = tP + 45 * MIN;
    m.ratingHistUpsert(st, 'Q', 'solo', 0, 300, 6, tX, F, 700);
    m.ratingHistUpsert(st, 'Q', 'trio', 0, 201, 18, tX, F, 601);
    return { st, at: tX, p: 'Q' };
  }
  // the pick = the best of every order, never below the job's own, and exactly the settle of that order
  function bestHolds(m, world, wantPick) {
    const n = ordersOf(m, world).length, each = [];
    for (let i = 0; i < n; i++) each.push(forced(m, world, i));
    const got = settled(m, world), max = Math.max.apply(null, each.map((x) => x.lp)), ix = each.findIndex((x) => x.lp === max);
    return got.lp === max && got.lp >= each[0].lp && canon(got.st.hist) === canon(each[ix].st.hist) && JSON.stringify(got.picks) === JSON.stringify(wantPick) && got.dropped === 0;
  }
  const q402Holds = (m) => {
    const o = ordersOf(m, q402World).map(names), got = settled(m, q402World), c = got.st.hist['Q|all|0'];
    return JSON.stringify(o) === JSON.stringify([['trio 200', 'trio 201', 'solo 300'], ['solo 300', 'trio 200', 'trio 201'], ['trio 200', 'solo 300', 'trio 201']])
      && bestHolds(m, q402World, [['Q', 1, 3]]) && got.lp > forced(m, q402World, 0).lp && JSON.stringify(c.seedRun) === JSON.stringify(['solo', 300])
      && got.out.map((x) => x.runId).join(',') === '300,200,201' && got.out[1].pass === true && got.out[1].d > 0;
  };
  const q403Holds = (m) => {
    const o = ordersOf(m, q403World).map(names), f = [0, 1, 2].map((i) => forced(m, q403World, i).lp);
    return JSON.stringify(o) === JSON.stringify([['solo 20', 'solo 21', 'trio 30'], ['solo 20', 'trio 30', 'solo 21'], ['trio 30', 'solo 20', 'solo 21']])
      && f[1] === f[2] && f[1] > f[0] && bestHolds(m, q403World, [['Z', 1, 3]]);   // #1 and #2 leave the same: the earlier one is taken
  };
  const ownBestHolds = (m) => { const f = [0, 1, 2].map((i) => forced(m, ownBestWorld, i).lp); return f[0] > f[1] && f[0] > f[2] && bestHolds(m, ownBestWorld, []) && canon(settled(m, ownBestWorld).st.hist) === canon(settled(m, ownBestWorld, NONE).st.hist); };
  const sameAsOwn = (m, world) => { const a = settled(m, world), b = settled(m, world, NONE); return a.picks.length === 0 && a.dropped === 0 && canon([a.st.hist, a.out.map((x) => [x.k, x.runId, x.d, x.T])]) === canon([b.st.hist, b.out.map((x) => [x.k, x.runId, x.d, x.T])]); };
  const untouched = (m, world) => {   // the trials write nothing: the state after elpPickOrders is the state before, and the pick is found
    const w = world(m), before = canon([w.st.hist, w.st.elpTeam || null]);
    const picks = m.elpPickOrders(w.st, [w.p], 0, w.at, { order: new Map([[w.p, m.elpPassOrder(w.st, w.p, 0, w.at)]]), h0: new Map() });
    return canon([w.st.hist, w.st.elpTeam || null]) === before && picks.get(w.p) === 1;
  };
  T('[18] Q402: a parked run given up in the pass that first sees the new run of its family AND a finished run of another family -- three orders (the job\'s own first; the parked run after the other family\'s run; between): the one that leaves the most is settled (the solo run seeds, the parked run is a points run that passed), never below the job\'s own; the result is exactly the settle of that order', q402Holds(v));
  T('[18] Q403: three runs of two families first seen at the same tick across the line -- every merge that keeps a family\'s own order; the job\'s own (by run id) leaves the least here, the first of the two best is taken', q403Holds(v));
  T('[18] the job\'s own order stands when no other leaves more (no pick; the state is the one the job\'s own orders leave, byte for byte)', ownBestHolds(v));
  T('[18] a placed player keeps the job\'s own order: nothing is tried, the pass settles byte for byte as before (six orders exist)', ordersOf(v, placedWorld).length === 6 && sameAsOwn(v, placedWorld));
  T('[18] a pass that stays below the placement line keeps the job\'s own order (nothing to try: every order puts the same runs before the line)', ordersOf(v, belowWorld).length === 1 && sameAsOwn(v, belowWorld) && settled(v, belowWorld).lp === -1);
  T('[18] a tie that lies wholly before the line, or wholly behind it, is left as the job has it (the same runs count before the line either way): one order each, the pass settles as before',
    ordersOf(v, tieBeforeWorld).length === 1 && sameAsOwn(v, tieBeforeWorld) && settled(v, tieBeforeWorld).lp >= 0 && ordersOf(v, tieBehindWorld).length === 1 && sameAsOwn(v, tieBehindWorld) && settled(v, tieBehindWorld).lp >= 0);
  { const o = ordersOf(v, q402EarlyWorld).map(names), f = [0, 1].map((i) => forced(v, q402EarlyWorld, i).lp);
    T('[18] Q402 without a tie (the solo run first seen between the parked run and the new one): the job\'s own order (the parked run first) and the base order (the solo run first: finished before the parked run was given up) -- the better of the two is settled',
      JSON.stringify(o) === JSON.stringify([['trio 200', 'solo 300', 'trio 201'], ['solo 300', 'trio 200', 'trio 201']]) && f[1] > f[0] && bestHolds(v, q402EarlyWorld, [['Q', 1, 2]]), JSON.stringify([o, f])); }
  T('[18] the trials write nothing into the state (the player\'s entries and the team entries are copied; the order is rebuilt over the copies)', untouched(v, q402World) && untouched(v, q403World));
  // elpPlaceAt / elpPassOrders on their own
  { const st = { hist: {} };
    v.ratingHistUpsert(st, 'A', 'trio', 0, 1, 9, 1000, SUS, 11); v.ratingHistUpsert(st, 'A', 'trio', 0, 2, 9, 5000, F, 12); v.ratingHistUpsert(st, 'A', 'trio', 0, 3, 9, 7000, SUS, 13);
    v.ratingHistUpsert(st, 'A', 'duo', 0, 4, 9, 2000, SUS, 14); v.ratingHistUpsert(st, 'A', 'duo', 0, 4, 12, 3000, F, 14); v.ratingHistUpsert(st, 'A', 'duo', 0, 5, 9, 6000, F, 15);
    const tr = H(st, 'A', 'trio'), du = H(st, 'A', 'duo');
    eq('[18] the instant a run takes its place at: a parked run a newer run of its family gives up = that run\'s first tick; a finished run, a parked run with no newer run, a run that was parked and went on = its own', [v.elpPlaceAt(tr, 0), v.elpPlaceAt(tr, 1), v.elpPlaceAt(tr, 2), v.elpPlaceAt(du, 0), v.elpPlaceAt(du, 1)], [5000, 5000, 7000, 2000, 6000]);
    const one = { hist: {} }; [1, 2, 3].forEach((i) => v.ratingHistUpsert(one, 'B', 'solo', 0, i, 9, 1000, F, 20 + i));
    eq('[18] one family: the job\'s own order only', v.elpPassOrders(one, 'B', 0, 2000, 1).map(names), [['solo 1', 'solo 2', 'solo 3']]);
    const two = { hist: {} }; v.ratingHistUpsert(two, 'C', 'solo', 0, 9, 9, 1000, F, 31); v.ratingHistUpsert(two, 'C', 'duo', 0, 8, 9, 2000, F, 32); v.ratingHistUpsert(two, 'C', 'solo', 0, 7, 9, 2000, F, 33);
    eq('[18] the line on the second run: a run first seen earlier never moves behind a run of another family seen later; the two seen together come both ways', v.elpPassOrders(two, 'C', 0, 3000, 2).map(names), [['solo 9', 'solo 7', 'duo 8'], ['solo 9', 'duo 8', 'solo 7']]);
    eq('[18] the line on the first run (seen alone) / past the end of the pass / not given: the job\'s own order only', [1, 3, undefined].map((left) => v.elpPassOrders(two, 'C', 0, 3000, left).length), [1, 1, 1]);
    const many = { hist: {} }; let id = 1;
    for (const fam of PP.ELP_FAMS) for (let i = 0; i < 2; i++) { v.ratingHistUpsert(many, 'D', fam, 0, id, 9, 1000, F, 40 + id); id++; }
    const os = v.elpPassOrders(many, 'D', 0, 2000, 1), keys = new Set(os.map((o) => names(o).join('>')));
    T('[18] past the cap (eight runs tied over four families: 2520 merges) the first ' + v.ELP_ORDER_CAP + ' walked are tried, all different, the job\'s own first, each a merge that keeps a family\'s own order',
      os.length === v.ELP_ORDER_CAP && keys.size === os.length && names(os[0]).join('>') === names(v.elpPassOrder(many, 'D', 0, 2000)).join('>')
      && os.every((o) => o.length === 8 && PP.ELP_FAMS.every((fam) => { const ids = o.filter((x) => x.fam === fam).map((x) => x.r[0]); return ids.length === 2 && ids[0] < ids[1]; })));
  }
  // the row's skill stays a reading of a parked run settled after runs first seen later than it (review round 1 of the cloud draft: 14 of 228 cells lost it)
  const rowLaterHolds = (m) => {
    const st = { hist: {} };
    m.ratingHistUpsert(st, 'R', 'solo', 0, 150, 9, 4500, F, 550); m.ratingHistUpsert(st, 'R', 'trio', 0, 200, 20, 5000, SUS, 600); m.ratingHistUpsert(st, 'R', 'duo', 0, 300, 9, 9000, F, 700); m.ratingHistUpsert(st, 'R', 'trio', 0, 201, 9, 9000, F, 601);
    const tr = H(st, 'R', 'trio'), du = H(st, 'R', 'duo'), so = H(st, 'R', 'solo'), h0 = new Map([['R', { h: [1000, 2100, 2200, 2300], ht: 4000 }]]);
    const later = { order: new Map([['R', [{ fam: 'duo', h: du, r: du.runs[0] }, { fam: 'trio', h: tr, r: tr.runs[0] }, { fam: 'trio', h: tr, r: tr.runs[1] }]]]), h0 };   // the duo run (seen at 9000) before the parked trio run (seen at 5000)
    const earlier = { order: new Map([['R', [{ fam: 'solo', h: so, r: so.runs[0] }, { fam: 'trio', h: tr, r: tr.runs[0] }, { fam: 'trio', h: tr, r: tr.runs[1] }]]]), h0 };   // a finished solo run seen at 4500 before it: it surely came first
    return m.elpRowSkill(later, 'R', 'trio', 200, 5000) === 2200 && m.elpRowSkill(earlier, 'R', 'trio', 200, 5000) === null;
  };
  T('[18] the row\'s skill is still a reading of a parked run that the picked order settles after a run first seen later (that run cannot have been waiting for its receipt when the parked run started); a finished run seen before it still takes the reading away', rowLaterHolds(v));
  // the guard: a pick that leaves anybody below the job's own orders is given up. Shown with a picker that takes the WORST order.
  const WORST = [['if (lp > bestLp) { best = i; bestLp = lp; }', 'if (lp < bestLp) { best = i; bestLp = lp; }']];
  const GUARD = ['    if (raised || pids.some((p) => got(p) < own(p))) { out.dropped = picks.size; picks = new Map(); }\n', ''];
  const guardHolds = (m) => { const a = settled(m, ownBestWorld), b = settled(m, ownBestWorld, NONE); return a.lp === b.lp && canon(a.st.hist) === canon(b.st.hist); };
  { let mw = null;
    try { mw = mutantOf(WORST); } catch (e) { bad('[18] guard: ' + e.message); }
    if (mw) { const a = settled(mw, ownBestWorld);
      T('[18] the guard: with a picker that takes the worst order, the whole pass is settled on two copies, somebody ends below the job\'s own orders -> the pick is given up (dropped 1), the pass settles in the job\'s own orders', guardHolds(mw) && a.dropped === 1 && a.picks.length === 0); }
  }
  // review round 1 (2026-11-18): the guard above compares the points of ONE pass. A team run freezes its level at its first settle; a
  //   member whose copy of that run settles in a LATER pass reads the frozen level for his target and is in nobody's comparison.
  //   The stored world (the cloud review's generator, rv-xpass.js --seed=2 --players=3 --late=0.3, world 11001, as it came; found
  //   again under three placement runs -- the review's own world 1354 was a five-run world): p1's pass would take the other of
  //   its two orders, which freezes duo run 1401181143 at 1550 where the job's own orders freeze 1100; p2's copy of that run
  //   settles three passes later -- target 16 and a miss (-7) instead of target 12 and a pass (+53). The guard gives such picks
  //   up: p2 gets what he got before.
  const LATE = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'elp-mate-late-11001.json'), 'utf8')), LATE_RUN = 1401181143;
  const latePlay = (m, opt) => {
    const st = { hist: {} }, got = { picks: 0, dropped: 0, p2: null }; let si = 0;
    for (const at of LATE.passes) {
      while (si < LATE.segs.length && LATE.segs[si].t <= at) { const g = LATE.segs[si++]; m.ratingHistUpsert(st, g.p, g.fam, 0, g.id, g.depth, at, g.fl, g.id); if (g.roster.length > 1) m.elpTeamNote(st, g.id, g.roster, g.fam, 0, at); }
      const out = m.elpSettleAll(st, 0, at, opt);
      for (const x of out) if (x.k === 'p2|duo|0' && (x.runId >>> 0) === LATE_RUN) got.p2 = { T: x.T, pass: x.pass, d: x.d, teamH: x.teamH };
      got.picks += out.picks.length; got.dropped += out.dropped;
    }
    got.lp = lpOf(st, 'p2');
    return got;
  };
  const lateHolds = (m) => { const a = latePlay(m, undefined), b = latePlay(m, NONE); return !!a.p2 && !!b.p2 && a.p2.T <= b.p2.T && a.lp >= b.lp; };
  // Q426 (cloud audit 2026-11-20): a family short of its own runs now reads every order of the other families' runs his client may
  //   have held (elpBorrowOrders) -- the same readings whichever order the pass settles in. In both stored worlds here the picks no
  //   longer move the level a team run freezes, and across the random worlds the guard has nothing left to give up. The guard stays
  //   (a pick still moves a parked run, and the job's own reading a tie keeps); its checks run on a copy WITHOUT the Q426 lists (vg:
  //   the readings it was written against), where the stored worlds still need it; the code itself (v) is checked beside them.
  const NO_Q426 = ['    if (tieAll && (!saved || use.some((it) => it.save != null))) for (const list of elpBorrowOrders(use, fam, at, saved, ks)) addMore(list);   // Q426 (the tie cut whole = the reading without it; no save depth = the reading without them)\n', ''];
  let vg = null;
  try { vg = mutantOf([NO_Q426]); } catch (e) { bad('[18] the copy without the Q426 lists: ' + e.message); }
  vg = vg || v;
  { const a = latePlay(vg, undefined), b = latePlay(vg, NONE);
    eq('[18] review round 1 -- a teammate whose copy of a team run settles in a later pass: the level the run froze under the job\'s own orders (1100: target 12, a pass, +53, 1742 in the end)', [b.p2, b.lp], [{ T: 12, pass: true, d: 53, teamH: 1100 }, 1742]);
    T('[18] ... the picks that would freeze that run higher (1550: target 16, a miss) are given up: the late teammate settles exactly as under the job\'s own orders (the guard gave ' + a.dropped + ' pick(s) up over the world\'s ' + LATE.passes.length + ' passes; the readings before Q426)', lateHolds(vg) && canon([a.p2, a.lp]) === canon([b.p2, b.lp]) && a.dropped >= 1);
    const a2 = latePlay(v, undefined), b2 = latePlay(v, NONE);
    T('[18] ... with the Q426 readings the same world: the picks freeze no higher level, the late teammate settles exactly as under the job\'s own orders (' + JSON.stringify(a2.p2) + ', the guard gave ' + a2.dropped + ' up)', lateHolds(v) && canon([a2.p2, a2.lp]) === canon([b2.p2, b2.lp]), JSON.stringify([a2, b2]));
  }
  // the local review (2026-11-19): the branch "one side froze a team level, the other froze none" was pinned by nothing -- with it
  //   turned off every check here stayed green. A level that turns into NO level cannot be compared by its line (there is none): the
  //   run is then read on the silver line, which is HIGHER than the line of a low level. The stored world (the local review's
  //   generator fuzz-late.js, world 2828, --late=0.3, its first four passes as that tool feeds the lane; found under three placement
  //   runs): in pass 1 the picks of p2 and p0 would settle duo run 164747 before either member holds a skill -- it freezes with no
  //   level (target 12) where the job's own orders freeze 200 (target 4); p1's copy of the run settles one pass later. The guard
  //   gives the picks up whenever the two sides differ there.
  const ONE = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'elp-onesided-2828.json'), 'utf8')), ONE_RUN = 164747;
  const onePlay = (m, opt) => {
    const st = { hist: {} }, got = { picks: 0, dropped: 0, p1: null };
    ONE.passes.forEach((at, j) => {
      for (const o of ONE.ops[j]) {
        if (o[0] === 'up') m.ratingHistUpsert(st, o[1], o[2], 0, o[3], o[4], at, o[5], o[3]);
        else if (o[0] === 'team') m.elpTeamNote(st, o[1], o[2], o[3], 0, at);
        else { const h = st.hist[m.ratingHistKey(o[1], o[2], 0)], r = h && Array.isArray(h.runs) ? h.runs.find((x) => (x[0] >>> 0) === (o[3] >>> 0)) : null; if (r && !((r[7] | 0) & 1)) r[7] = 1; }   // the run ended, seen from a teammate's final segment
      }
      const out = m.elpSettleAll(st, 0, at, opt);
      for (const x of out) if (x.k === 'p1|duo|0' && (x.runId >>> 0) === ONE_RUN) got.p1 = { T: x.T, pass: x.pass, d: x.d, teamH: x.teamH };
      got.picks += out.picks.length; got.dropped += out.dropped;
    });
    return got;
  };
  const oneHolds = (m) => { const a = onePlay(m, undefined), b = onePlay(m, NONE); return !!a.p1 && !!b.p1 && a.p1.T <= b.p1.T && canon(a.p1) === canon(b.p1); };
  { const a = onePlay(vg, undefined), b = onePlay(vg, NONE);
    eq('[18] the local review -- a team run that freezes a LOW level under the job\'s own orders (200: the late teammate reads target 4, a pass, +119)', b.p1, { T: 4, pass: true, d: 119, teamH: 200 });
    T('[18] ... and NO level under the picks (the silver line: target 12): the picks are given up (' + a.dropped + '), the late teammate settles exactly as under the job\'s own orders (the readings before Q426)', oneHolds(vg) && a.dropped >= 1 && a.picks === 0);
    const a2 = onePlay(v, undefined), b2 = onePlay(v, NONE);
    T('[18] ... with the Q426 readings the same world: the late teammate settles exactly as under the job\'s own orders (' + JSON.stringify(a2.p1) + ', the guard gave ' + a2.dropped + ' up)', oneHolds(v) && canon(a2.p1) === canon(b2.p1), JSON.stringify([a2, b2]));
  }
  // random worlds ACROSS passes (the local review's oracle): two to five players, team runs whose members' copies arrive in the same
  //   pass, one or several passes later, a day or two later, or never; parked runs; passes half an hour to eight hours apart. At every
  //   pass that applied picks the world forks: that pass in the job's own orders (A) or as the job settles it (B), every later pass in
  //   the job's own orders in both. H1 = a team run settled in a LATER pass reads a higher target in B (the late-teammate class);
  //   H4 = a picked player ends the fork pass lower in B; H3 = a pass whose picks were given up differs from the job's own settle.
  function lateWorlds(m, seed0, iters, plate, stopAtH1) {
    const SZ = { solo: 1, duo: 2, trio: 3, quad: 4 }, clone = (o) => JSON.parse(JSON.stringify(o));
    const res = { H1: 0, H3: 0, H4: 0, forks: 0, dropped: 0, lower: 0, worlds: 0, first: null };
    for (let it = 0; it < iters; it++) {
      let s = ((seed0 + it) * 2654435761 + 12345) >>> 0;
      const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return s / 4294967296; }, ri = (n) => Math.floor(rnd() * n);
      const NP = 2 + ri(4), PL = Array.from({ length: NP }, (x, i) => 'p' + i), busy = {}; for (const p of PL) busy[p] = T0;
      const runs = []; let clock = T0; const idBase = 1000 + ri(1e6);
      for (let i = 0, NR = 8 + ri(18); i < NR; i++) {
        clock += ri(30) * MIN;
        const fams = ['solo', 'duo', 'duo', 'trio', 'trio', 'quad'].filter((f) => SZ[f] <= NP), fam = fams[ri(fams.length)];
        const roster = PL.slice().sort(() => rnd() - 0.5).slice(0, SZ[fam]);
        const start = Math.max(clock, ...roster.map((p) => busy[p]));
        const dur = (8 + ri(40)) * MIN, kind = rnd(), D = 3 + ri(35);
        const segs = [{ t: start, depth: 1 + ri(4), fl: 0 }];
        if (kind < 0.72) { if (rnd() < 0.5) segs.push({ t: start + Math.floor(dur / 2), depth: Math.max(2, D >> 1), fl: 0 }); segs.push({ t: start + dur, depth: D, fl: F }); }
        else if (kind < 0.88) segs.push({ t: start + dur, depth: D, fl: SUS });   // parked: a newer run of the family gives it up
        else segs.push({ t: start + Math.floor(dur / 2), depth: D, fl: 0 });       // never ended: settles idle
        for (const p of roster) busy[p] = start + dur + MIN;
        const delay = {};
        for (const p of roster) { const r = rnd(); delay[p] = (fam === 'solo' || r >= plate) ? { x: 0 } : (r < plate * 0.3 ? { x: 1 } : r < plate * 0.55 ? { x: 2 + ri(6) } : r < plate * 0.8 ? { ms: (1 + ri(2)) * DAY + ri(6) * HR } : { never: 1 }); }
        const from = {}; for (const p of roster) from[p] = (delay[p].x === 0 || rnd() < 0.6) ? 0 : ri(segs.length);
        runs.push({ id: (idBase + i * 7919) >>> 0, fam, roster, segs, delay, from });
      }
      const last = Math.max(...runs.map((r) => r.segs[r.segs.length - 1].t)), passes = []; let t = T0 + 20 * MIN;
      while (t < last + 4 * DAY) { passes.push(t); t += rnd() < 0.3 ? (1 + ri(8)) * HR : 30 * MIN; if (t > last + DAY) t += 6 * HR; }
      const idxAt = (ms) => { let lo = 0; while (lo < passes.length && passes[lo] < ms) lo++; return lo; };
      const del = [], byPass = {};
      for (const r of runs) r.segs.forEach((g, si) => { for (const p of r.roster) { const dl = si < r.from[p] ? { x: 0 } : r.delay[p]; if (dl.never) continue; const j = dl.ms ? idxAt(g.t + dl.ms) : idxAt(g.t) + (dl.x | 0); if (j < passes.length) del.push({ j, r, si, p }); } });
      del.sort((a, b) => a.j - b.j || a.r.segs[a.si].t - b.r.segs[b.si].t || a.r.id - b.r.id || (a.p < b.p ? -1 : 1));
      for (const d of del) (byPass[d.j] = byPass[d.j] || []).push(d);
      // a pass fed as the lane feeds it: per segment the new writers upserted at the pass tick, the roster noted, a final marks the run
      //   ended in the copy of a member who did not write that segment himself
      const feed = (st, j, wrote) => {
        const groups = new Map();
        for (const d of byPass[j] || []) { const k = d.r.id + ':' + d.si; if (!groups.has(k)) groups.set(k, { r: d.r, si: d.si, ps: [] }); groups.get(k).ps.push(d.p); }
        for (const g of groups.values()) {
          const seg = g.r.segs[g.si], key = g.r.id + ':' + g.si, ws = wrote.get(key) || new Set(); wrote.set(key, ws);
          for (const p of g.ps) { m.ratingHistUpsert(st, p, g.r.fam, 0, g.r.id, seg.depth, passes[j], seg.fl, g.r.id); ws.add(p); }
          if (g.r.roster.length > 1) m.elpTeamNote(st, g.r.id, g.r.roster, g.r.fam, 0, passes[j]);
          if (seg.fl & F) for (const q of g.r.roster) if (!ws.has(q)) { const h = st.hist[m.ratingHistKey(q, g.r.fam, 0)], r = h && Array.isArray(h.runs) ? h.runs.find((x) => (x[0] >>> 0) === (g.r.id >>> 0)) : null; if (r && !((r[7] | 0) & 1)) r[7] = 1; }
        }
      };
      const copyW = (w) => new Map([...w].map(([k, x]) => [k, new Set(x)]));
      const st = { hist: {} }, wrote = new Map(), forks = [];
      for (let j = 0; j < passes.length; j++) {
        feed(st, j, wrote);
        const pre = clone(st), preWrote = copyW(wrote), out = m.elpSettleAll(st, 0, passes[j]);
        if (out.dropped) { res.dropped += out.dropped; const a = clone(pre); m.elpSettleAll(a, 0, passes[j], NONE); if (canon([a.hist, a.elpTeam || null]) !== canon([st.hist, st.elpTeam || null])) res.H3++; }
        if (out.picks.length) forks.push({ j, pre, preWrote, picked: out.picks.map((x) => x[0]) });
      }
      for (const fk of forks) {
        res.forks++;
        const branch = (first) => {
          const s2 = clone(fk.pre), wr = copyW(fk.preWrote), recs = new Map();
          m.elpSettleAll(s2, 0, passes[fk.j], first);
          const lpAt = {}; for (const p of PL) lpAt[p] = lpOf(s2, p);
          for (let j = fk.j + 1; j < passes.length; j++) { feed(s2, j, wr); for (const x of m.elpSettleAll(s2, 0, passes[j], NONE)) recs.set(x.k + '#' + (x.runId >>> 0), x); }
          return { recs, lpAt };
        };
        const A = branch(NONE), B = branch(undefined);
        for (const p of fk.picked) if (B.lpAt[p] < A.lpAt[p]) res.H4++;
        for (const [key, x] of B.recs) {
          const y = A.recs.get(key);
          if (!y || x.teamH === undefined || y.teamH === undefined) continue;
          if (x.T > y.T) { res.H1++; if (!res.first) res.first = { world: seed0 + it, fork: fk.j, key, own: [y.T, y.pass, y.d, y.teamH], picked: [x.T, x.pass, x.d, x.teamH] }; }
          else if (x.T < y.T) res.lower++;
        }
      }
      res.worlds++;
      if (stopAtH1 && res.H1) break;
    }
    return res;
  }
  const LATE_WORLDS = 150, lateWorldsHold = (m) => lateWorlds(m, 1, LATE_WORLDS, 0.3, true).H1 === 0;
  { const r = lateWorlds(v, 1, LATE_WORLDS, 0.3), rg = lateWorlds(vg, 1, LATE_WORLDS, 0.3);
    T('[18] ' + LATE_WORLDS + ' random worlds across passes (members\' copies of a team run arriving passes or days apart, or never): no team run settled in a later pass reads a higher target because of an earlier pass\'s picks (' + r.H1 + '; ' + rg.H1 + ' with the readings before Q426), no picked player ends his pass lower (' + r.H4 + ' / ' + rg.H4 + '), a pass whose picks were given up is the job\'s own settle byte for byte (' + r.H3 + ' / ' + rg.H3 + ' differ)', r.H1 === 0 && r.H4 === 0 && r.H3 === 0 && rg.H1 === 0 && rg.H4 === 0 && rg.H3 === 0, JSON.stringify([r.first, rg.first]));
    T('[18] ... and the worlds are not trivial: picks applied in ' + r.forks + ' passes (' + rg.forks + ' before Q426), the guard gave picks up ' + rg.dropped + ' times with the readings before Q426 (' + r.dropped + ' with them); ' + rg.lower + ' later team-run settles read a LOWER target after a pick', r.forks >= 10 && rg.forks >= 10 && rg.dropped >= 3);
  }
  // random worlds: four players, four families, team runs, parked runs, ties -- nobody ever ends a pass below what the job's own orders leave him; the result does not depend on the key order of the file
  function worlds(m, seed0, iters) {
    let seed = seed0;
    const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed / 4294967296; }, ri = (n) => Math.floor(rnd() * n);
    const FM = ['solo', 'duo', 'trio', 'quad'], SIZE = { solo: 1, duo: 2, trio: 3, quad: 4 }, PL = ['p0', 'p1', 'p2', 'p3'];
    const res = { below: 0, picked: 0, pickedPlayers: 0, dropped: 0, gained: 0, shuffled: 0, first: null };
    for (let it = 0; it < iters; it++) {
      const team = (fam) => PL.slice().sort(() => rnd() - 0.5).slice(0, SIZE[fam]);
      const ids = Array.from({ length: 24 }, (x, i) => 1000 + i).sort(() => rnd() - 0.5);   // run ids say nothing of the start order
      const baseEv = [], lastEv = []; let at = T0, k = 0;
      for (let i = 0, N = ri(7); i < N; i++) { at += (1 + ri(3)) * HR; const fam = FM[ri(4)]; baseEv.push({ at, pl: team(fam), fam, id: ids[k++], depth: 3 + ri(30), fl: rnd() < 0.2 ? SUS : F }); }
      at += DAY;
      for (let i = 0, N = 3 + ri(6); i < N; i++) { if (rnd() < 0.3) at += (1 + ri(2)) * HR; const fam = FM[ri(4)]; lastEv.push({ at, pl: team(fam), fam, id: ids[k++], depth: 3 + ri(30), fl: rnd() < 0.2 ? SUS : F }); }
      const end = at + HR;
      const play = (opt, shuffle) => {
        const st = { hist: {} };
        const feed = (e) => { for (const p of e.pl) m.ratingHistUpsert(st, p, e.fam, 0, e.id, e.depth, e.at, e.fl, e.id); if (e.pl.length > 1) m.elpTeamNote(st, e.id, e.pl, e.fam, 0, e.at); };
        for (const e of baseEv) { feed(e); m.elpSettleAll(st, 0, e.at + MIN, NONE); }
        for (const e of lastEv) feed(e);
        if (shuffle) { const hist = {}; for (const key of Object.keys(st.hist).reverse()) hist[key] = st.hist[key]; st.hist = hist; }
        return { st, out: m.elpSettleAll(st, 0, end, opt) };
      };
      const a = play(NONE), b = play(undefined), c = play(undefined, true);
      if (b.out.picks.length) { res.picked++; res.pickedPlayers += b.out.picks.length; }
      res.dropped += b.out.dropped;
      if (canon([b.st.hist, b.st.elpTeam || null]) !== canon([c.st.hist, c.st.elpTeam || null])) res.shuffled++;
      for (const p of PL) {
        const x0 = lpOf(a.st, p), x1 = lpOf(b.st, p);
        if (x1 > x0) res.gained++;
        if (x1 < x0) { res.below++; if (!res.first) res.first = { it, p, x0, x1 }; }
      }
    }
    return res;
  }
  { const r = worlds(v, 402, 400);
    T('[18] 400 random worlds (four players, four families, team runs with a frozen level, parked runs, ties, run ids in no order; a short history, then a last batch in one pass): nobody ends the pass below what the job\'s own orders leave him (' + r.below + '); the same state whatever the key order of the file (' + r.shuffled + ' differ)', r.below === 0 && r.shuffled === 0, JSON.stringify(r.first));
    T('[18] ... and the worlds are not trivial: an order was picked in ' + r.picked + ' of them (' + r.pickedPlayers + ' players), ' + r.gained + ' players ended above the job\'s own orders; the guard gave ' + r.dropped + ' picks up', r.picked >= 20 && r.gained >= 20);
    let mg = null;
    try { mg = mutantOf([GUARD]); } catch (e) { bad('[18] no-guard copy: ' + e.message); }
    if (mg) { const g = worlds(mg, 402, 400); console.log('  note  [18] without the guard, the same 400 worlds: ' + g.below + ' players below the job\'s own orders (teammates of a picked player)'); }
  }
  // wiring pins
  const sa = v.elpSettleAll.toString(), pk = v.elpPickOrders.toString();
  T('[18] wiring: the picks are taken before anything settles and written into the pass context (every reading of the pass sees them); the gate (not placed when the pass begins, the pass reaches MIN_RUNS, two runs or more); the job\'s own order is tried first and a tie keeps it; the log names a picked pass',
    sa.indexOf('elpPickOrders(st, pids, seasonNow | 0, nowMs, ctx)') > 0 && sa.indexOf('ctx.order.set(p, orders[i]);') > 0 && sa.indexOf('ctx.order.set(p, orders[i]);') < sa.indexOf('const order = ctx.order.get(p);')
    && pk.indexOf('if (!own || own.length < 2 || (c0 && c0.placed)) continue;') > 0 && pk.indexOf('if (own.length <= left) continue;') > 0 && pk.indexOf('elpPassOrders(st, p, s, nowMs, left)') > 0
    && sa.indexOf('elpPassOrders(st, p, seasonNow | 0, nowMs, elpLeftOf(st, p, seasonNow | 0))') > 0 && /let best = 0, bestLp = elpTryOrder\(st, p, s, nowMs, ctx, orders\[0\]\);/.test(pk) && /if \(lp > bestLp\)/.test(pk)
    && /const own = elpPassOrder\(st, p, s, nowMs\)/.test(v.elpPassOrders.toString()) && /const out = \[own\]/.test(v.elpPassOrders.toString())
    && /the order of this pass taken among/.test(SRC) && /picked order\(s\) given up/.test(SRC));
  // mutations
  T('[18] baseline holds for the mutations below', q402Holds(v) && q403Holds(v) && ownBestHolds(v) && sameAsOwn(v, placedWorld) && untouched(v, q402World) && rowLaterHolds(v) && guardHolds(v) && lateHolds(v) && oneHolds(v) && lateHolds(vg) && oneHolds(vg));
  T('[18] mutation "a level on one side, none on the other, is not a difference" turns the one-sided check red: the late teammate reads the silver line (target 12) where the job\'s own orders gave him target 4',
    redBy('[18] one-sided', [NO_Q426, ['return (la === null || lb === null) ? a.h !== b.h : la > lb;', 'return (la === null || lb === null) ? false : la > lb;']], oneHolds));
  T('[18] mutation "the guard compares the points of the pass only" turns the random worlds across passes red too (a class check, not only the two stored worlds)',
    redBy('[18] points only (worlds across passes)', [NO_Q426, ['    if (raised || pids.some((p) => got(p) < own(p))) {', '    if (pids.some((p) => got(p) < own(p))) {']], lateWorldsHold));
  T('[18] mutation "the guard compares the points of the pass only" (the guard before the review) turns the late-teammate check red: his target goes up a level, a pass becomes a miss',
    redBy('[18] points only', [NO_Q426, ['    if (raised || pids.some((p) => got(p) < own(p))) {', '    if (pids.some((p) => got(p) < own(p))) {']], lateHolds));
  T('[18] mutation "a level frozen LOWER gives the picks up, a higher one passes" turns the late-teammate check red (the direction: a higher level is the one that hurts)',
    redBy('[18] direction', [NO_Q426, ['a.h !== b.h : la > lb;', 'a.h !== b.h : la < lb;']], lateHolds));
  T('[18] mutation "a team run counts as covered once ANY copy of it settled" turns the late-teammate check red (the exemption is for a run whose every member settled in this pass)',
    redBy('[18] any copy', [NO_Q426, ['return e.r.every((q) => { const h = cp.hist[ratingHistKey(q, e.fam, e.s)];', 'return e.r.some((q) => { const h = cp.hist[ratingHistKey(q, e.fam, e.s)];']], lateHolds));
  const PICK = ['elpPickOrders(st, pids, seasonNow | 0, nowMs, ctx);', 'new Map();'];
  T('[18] mutation "the job\'s own order always" (the settle before this rule) turns the Q402 and the Q403 checks red', redBy('[18] no pick', [PICK], q402Holds) && redBy('[18] no pick (Q403)', [PICK], q403Holds));
  const PLACE = '  return (elpRunParked(r) && !elpRunEnded(r) && i < h.runs.length - 1) ? (h.runs[i + 1][2] || 0) : (r[2] || 0);';
  T('[18] mutation "a parked run takes its place at its own first tick" turns the Q402 check red (the order the solo-first play had is never tried); the tie of Q403 still holds', redBy('[18] parked at its own tick', [[PLACE, '  return r[2] || 0;']], q402Holds) && !redBy('[18] parked at its own tick (control)', [[PLACE, '  return r[2] || 0;']], q403Holds));
  const WALK = '      cur.push(order[i][at2[i]++]); walk(); at2[i]--; cur.pop();';
  T('[18] mutation "runs seen together come one way only" turns the Q403 check red', redBy('[18] one merge', [[WALK, WALK + ' break;']], q403Holds));
  T('[18] mutation "a tie takes the later order" turns the Q403 check red (the first of the two best)', redBy('[18] tie later', [['if (lp > bestLp) { best = i; bestLp = lp; }', 'if (lp >= bestLp) { best = i; bestLp = lp; }']], q403Holds));
  T('[18] mutation "the order that leaves the least" without the guard turns the own-order check red (with the guard the pick is given up: checked above)', redBy('[18] worst, no guard', [WORST[0], GUARD], guardHolds) && !redBy('[18] worst, guarded (control)', WORST, guardHolds));
  T('[18] mutation "the trial settles the runs of the state itself" turns the nothing-written check red', redBy('[18] trial on the originals', [[' return { fam: o.fam, h: hT, r: hT.runs[o.h.runs.indexOf(o.r)] }; });', ' return { fam: o.fam, h: o.h, r: o.r }; });']], (m) => untouched(m, q402World)));
  T('[18] mutation "the picks are not written into the pass context" turns the Q402 check red', redBy('[18] picks not applied', [['    ctx.order.set(p, orders[i]);\n', '']], q402Holds));
  T('[18] mutation "the row\'s skill goes when a run seen later is settled before" (the line before the fix) turns the row check red', redBy('[18] row over a later run', [['    if (j === ix || (ix >= 0 && j > ix) || fs0 > at) continue;', '    if (j === ix || (ix >= 0 ? j > ix : fs0 > at)) continue;']], rowLaterHolds));
}

// ---- [19] ELP version 6 (three placement runs): the seed without a new run, the old-client window, the rows owed ----
console.log('-- [19] ELP version 6: the players the three-run rule finds unplaced, the old-client window, the rows owed --');
{
  const HR = 3600000, now = 100 * DAY, WIN = R.OLD_CLIENT_MS;
  let SEED0 = 9700; while (PP.targetOffset(SEED0) !== 0) SEED0++;   // a run seed without an offset
  // the job before version 6, to build the states it left behind: five placement runs, nobody seeded by a pass
  const OLD_JOB = [['    if (((c.n | 0) + 1) >= ELP.MIN_RUNS) {', '    if (((c.n | 0) + 1) >= ELP.MIN_RUNS_OLD) {'], ['    if (!c || c.placed || c.took || (c.n | 0) < ELP.MIN_RUNS) continue;', '    if (true) continue;']];
  let OLD = null; try { OLD = mutantOf(OLD_JOB); } catch (e) { bad('[19] the old job: ' + e.message); }
  // players = [[p, [depth | [fam, depth], ..]], ..]: every run final, a minute apart, settled by the old job two days ago
  const oldState = (players, st) => {
    st = st || { hist: {} };
    for (const [p, runs] of players) runs.forEach((r, i) => { const fam = Array.isArray(r) ? r[0] : 'solo', d = Array.isArray(r) ? r[1] : r; OLD.ratingHistUpsert(st, p, fam, 0, 100 + i, d, now - 3 * DAY + i * MIN, F, 500 + i); });
    OLD.elpSettleAll(st, 0, now - 2 * DAY);
    return st;
  };
  const WORLD = [['A', [4, 12, 7]], ['B', [13, 7, 2, ['duo', 51]]], ['C', [9, 9]], ['D', [10, 10, 10, 10, 10]]];
  if (OLD) {
    // (a) the state the old job left, then one pass of this job with no new run
    const st = oldState(WORLD), was = (p) => { const c = st.hist[p + '|all|0']; return [c.placed | 0, c.n | 0, c.lp]; };
    const before = { A: was('A'), B: was('B'), C: was('C'), D: was('D') }, ringA = st.hist['A|all|0'].ring.map((e) => [e.mh, e.delta]);
    eq('[19] the state the five-run job left: three, four and two settled placement runs not placed (receipts of 0); five runs placed', [before.A, before.B, before.C, before.D[0], before.D[1], ringA], [[0, 3, null], [0, 4, null], [0, 2, null], 1, 5, [[502, 0], [501, 0], [500, 0]]]);
    const lpD = before.D[2], out = v.elpSettleAll(st, 0, now), cA = st.hist['A|all|0'], cB = st.hist['B|all|0'], cC = st.hist['C|all|0'], cD = st.hist['D|all|0'];
    const seedA = PP.endlessSeedLp(950, SOLO), runsB = [['duo', 51], ['solo', 2], ['solo', 7], ['solo', 13]], seedB = PP.endlessSeedLp(PP.elpSeedHidden(runsB, LN), SOLO);
    eq('[19] one pass of this job, no new run: the two who hold three settled runs or more are seeded (A from 4, 12, 7 with the 4 left out: 9.5; B from his four with the 2 left out -- the duo run read on the solo scale: 22.89, the cap), the others untouched',
      [out.map((x) => [x.k, x.runId, x.d, x.seeded, x.noRun]), [cA.placed, cA.lp, cA.n], [cB.placed, cB.lp, cB.n], [cC.placed | 0, cC.lp, cC.n], [cD.placed, cD.lp, cD.n], PP.elpSeedHidden(runsB, LN)],
      [[['A|solo|0', 102, seedA, true, true], ['B|duo|0', 103, seedB, true, true]], [1, seedA, 3], [1, seedB, 4], [0, null, 2], [1, lpD, 5], 2289]);
    T('[19] ... no run is settled again: the newest settled run carries the seed (seedRun, its d), its placement receipt moved to the front with the points and SEEDED (the ring still holds one receipt a run); the row\'s skills and their stamp are written; the row exists',
      JSON.stringify(cA.seedRun) === JSON.stringify(['solo', 102]) && st.hist['A|solo|0'].runs[2][4] === seedA && st.hist['A|solo|0'].runs.every((r) => r[3] === 2) && JSON.stringify(cA.ring.map((e) => [e.mh, e.delta])) === JSON.stringify([[502, seedA], [501, 0], [500, 0]])
      && (cA.ring[0].flags & PP.RECEIPT_F.SEEDED) !== 0 && JSON.stringify(cB.seedRun) === JSON.stringify(['duo', 103]) && cA.ht === now && Array.isArray(cA.h) && cA.h[0] === PP.hiddenOf([7, 12, 4])
      && v.ratingScoreOf(st, 'A', 0).score === seedA && PP.elpRowOf(v.ratingScoreOf(st, 'A', 0).details).n === 3 && v.ratingScoreOf(st, 'C', 0) === null, JSON.stringify([cA, cB.seedRun]));
    eq('[19] the next pass finds nothing more (seeded once)', [v.elpSettleAll(st, 0, now + 5 * MIN).length, cA.lp, cB.lp], [0, seedA, seedB]);
    T('[19] a conviction of that seed run takes the placement back like any seed run\'s (VOID receipt, no row), and the passes after it leave him alone (took) until his next run seeds again',
      v.ratingHistRemove(st, 'B', 'duo', 0, 103) && !cB.placed && cB.lp === null && cB.took === 1 && cB.n === 3 && v.elpSettleAll(st, 0, now + 10 * MIN).length === 0 && !cB.placed
      && (v.ratingHistUpsert(st, 'B', 'solo', 0, 300, 9, now + HR, F, 9300), v.elpSettleAll(st, 0, now + HR + MIN).some((x) => x.runId === 300 && x.seeded && !x.noRun)) && cB.placed === 1 && cB.took === undefined, JSON.stringify(cB));
    // C plays his third run: seeded by the run itself, as any player
    v.ratingHistUpsert(st, 'C', 'solo', 0, 300, 3, now + HR, F, 9301);
    const oc = v.elpSettleAll(st, 0, now + 2 * HR);
    eq('[19] the one with two runs is seeded by his third run itself (9, 9, 3 -> 9.0)', [oc.map((x) => [x.runId, x.seeded, !!x.noRun]), cC.lp], [[[300, true, false]], PP.endlessSeedLp(900, SOLO)]);
  }
  // (b) the old-client window: a player seeded with three runs, then misses -- his fourth and fifth settled runs take no points inside the window
  const seeded3 = (m, stamp) => { const st = oldState([['W', [10, 10, 10]]]); if (stamp != null) st.elp3 = { at: stamp }; m.elpSettleAll(st, 0, now); return st; };
  const missAt = (m, st, id, at) => { m.ratingHistUpsert(st, 'W', 'solo', 0, id, 0, at, F, 9000 + id); return m.elpSettleAll(st, 0, at + MIN).find((x) => x.runId === id); };
  const windowRuns = (m) => {
    const st = seeded3(m, now), c = st.hist['W|all|0'], lp0 = c.lp;
    const r4 = missAt(m, st, 204, now + HR), r5 = missAt(m, st, 205, now + 2 * HR), lpMid = c.lp, r6 = missAt(m, st, 206, now + 3 * HR);
    return { lp0, lpMid, lp: c.lp, d: [r4.d, r5.d, r6.d], held: [r4.held, r5.held, r6.held], pass: [r4.pass, r5.pass, r6.pass], rc: c.ring.find((e) => e.mh === 9204), n: c.n };
  };
  const windowHolds = (m) => { const r = windowRuns(m); return r.d[0] === 0 && r.d[1] === 0 && r.held[0] === true && r.held[1] === true && r.lpMid === r.lp0 && r.d[2] < 0 && r.held[2] === false && r.lp === r.lp0 + r.d[2] && r.pass.every((x) => x === false); };
  const noStampLoses = (m) => { const st = seeded3(m, null), c = st.hist['W|all|0'], lp0 = c.lp, x = missAt(m, st, 204, now + HR); return x.d < 0 && !x.held && c.lp === lp0 + x.d; };
  const afterLoses = (m) => { const st = seeded3(m, now), c = st.hist['W|all|0'], lp0 = c.lp, x = missAt(m, st, 204, now + WIN + HR); return x.d < 0 && !x.held && c.lp === lp0 + x.d; };
  const parkedHeld = (m) => {   // a run parked BEFORE the rule came (its first tick stays) and given up a week later: still a run a five-run client started
    const st = oldState([['W', [10, 10, 10]]]); m.ratingHistUpsert(st, 'W', 'solo', 0, 250, 1, now - HR, SUS, 9250); st.elp3 = { at: now }; m.elpSettleAll(st, 0, now);
    const c = st.hist['W|all|0'], lp0 = c.lp; m.ratingHistUpsert(st, 'W', 'solo', 0, 251, 30, now + 7 * DAY, F, 9251);
    const out = m.elpSettleAll(st, 0, now + 7 * DAY + MIN), x = out.find((y) => y.runId === 250), y = out.find((z) => z.runId === 251);
    return !!x && x.d === 0 && x.held === true && !!y && y.d > 0 && c.lp === lp0 + y.d;
  };
  // rolling audit 56: a five-run build's record still verifies until its key has been retired KEY_RETIRE_GRACE_MS (attest.js), and a
  //   run whose uploads all failed is first seen when the retry sends it -- the window must outlast that grace (a miss first seen
  //   at the end of the grace is still held)
  const graceHeld = (m) => { const st = seeded3(m, now), c = st.hist['W|all|0'], lp0 = c.lp, x = missAt(m, st, 204, now + attest.KEY_RETIRE_GRACE_MS); return m.RATING.OLD_CLIENT_MS > attest.KEY_RETIRE_GRACE_MS && x.d === 0 && x.held === true && c.lp === lp0; };
  const passAdds = (m) => { const st = seeded3(m, now), c = st.hist['W|all|0'], lp0 = c.lp; m.ratingHistUpsert(st, 'W', 'solo', 0, 204, 30, now + HR, F, 9204); const x = m.elpSettleAll(st, 0, now + HR + MIN)[0]; return x.pass && x.d > 0 && !x.held && c.lp === lp0 + x.d; };
  if (OLD) {
    const r = windowRuns(v);
    T('[19] the old-client window (st.elp3 stamped; ' + (WIN / HR) + ' h): a player seeded with three runs misses three times -- the fourth and the fifth settled run take no points (a five-run client showed "placement run, no points"; receipt 0, no flags), the sixth loses as any run (' + r.d.join(' / ') + ')',
      windowHolds(v) && r.rc && r.rc.delta === 0 && (r.rc.flags & 0xff) === 0 && r.n === 6, JSON.stringify(r));
    T('[19] ... a pass inside the window still adds; without the stamp (the pure rule) and for a run first seen after the window the same miss loses; a run parked before the rule came keeps its first tick -- given up a week later it still takes nothing',
      passAdds(v) && noStampLoses(v) && afterLoses(v) && parkedHeld(v));
    T('[19] ... the window outlasts the grace a retired build key still verifies (' + (attest.KEY_RETIRE_GRACE_MS / DAY) + ' d; window ' + (WIN / DAY) + ' d): a five-run client\'s miss first seen then (its uploads all failed, the retry sent it after the update) is still held (rolling audit 56)', graceHeld(v));
    eq('[19] elpOldUntil / elpMins: no stamp = no window; inside the window the readings also take the old count (5)', [v.elpOldUntil({}), v.elpOldUntil({ elp3: { at: 1000 } }), v.elpMins({ oldUntil: 2000 }, 1999), v.elpMins({ oldUntil: 2000 }, 2000), v.elpMins({}, 5), v.elpMins(null, 5)], [-Infinity, 1000 + WIN, [undefined, 5], [undefined], [undefined], [undefined]]);
  }
  // (c) the readings of a five-run client inside the window: five solo runs at 12, then 4, 4, 20 (the newest), two own duo runs (10, 30).
  //   Counting three the duo skill borrows the newest solo run only: [30, 10, 28.44] -> 28.44 (target 28); a five-run client borrowed
  //   three: [30, 10, 28.44, 6.5, 6.5] -> 14.98 (target 15). A duo run at 20 passes on the old dial only.
  const RUNS_R = [12, 12, 12, 12, 12, 4, 4, 20, ['duo', 10], ['duo', 30]];
  const listR = [['duo', 30], ['duo', 10], ['solo', 20], ['solo', 4], ['solo', 4]].concat([12, 12, 12, 12, 12].map((d) => ['solo', d]));
  const soloWorld = (m, stamp, at) => {
    const st = { hist: {} }; RUNS_R.forEach((r, i) => { const fam = Array.isArray(r) ? r[0] : 'solo', d = Array.isArray(r) ? r[1] : r; m.ratingHistUpsert(st, 'R', fam, 0, 100 + i, d, now - 3 * DAY + i * MIN, F, 500 + i); });
    m.elpSettleAll(st, 0, now - 2 * DAY);
    if (stamp != null) st.elp3 = { at: stamp };
    const c = st.hist['R|all|0'], lp0 = c.lp; m.ratingHistUpsert(st, 'R', 'duo', 0, 900, 20, at, F, SEED0);
    const x = m.elpSettleAll(st, 0, at + MIN)[0];
    return { x, lp0, lp: c.lp, n: c.n };
  };
  const oldDialHolds = (m) => { const r = soloWorld(m, now, now + HR); return r.x.T === 15 && r.x.pass === true && r.x.d > 0 && r.x.alts >= 2 && !r.x.held && r.lp === r.lp0 + r.x.d && r.n === 11; };
  const newDialOnly = (m, stamp, at) => { const r = soloWorld(m, stamp, at); return r.x.T === 28 && r.x.pass === false && r.x.d < 0 && r.x.alts === 1; };
  T('[19] the numbers: counting three his duo skill reads ' + PP.elpHiddenFor('duo', listR, LN) + ' (target ' + PP.targetOf(0, LN.duo, SEED0, PP.elpHiddenFor('duo', listR, LN), false) + '), counting five ' + PP.elpHiddenFor('duo', listR, LN, undefined, 5) + ' (target ' + PP.targetOf(0, LN.duo, SEED0, PP.elpHiddenFor('duo', listR, LN, undefined, 5), false) + ')',
    PP.elpHiddenFor('duo', listR, LN) === 2844 && PP.elpHiddenFor('duo', listR, LN, undefined, 5) === 1498 && PP.targetOf(0, LN.duo, SEED0, 2844, false) === 28 && PP.targetOf(0, LN.duo, SEED0, 1498, false) === 15);
  T('[19] inside the window a run reads the target a five-run client showed beside this version\'s and takes the better: the duo run at 20 passes at 15 (ten settled runs: the no-points rule is not what helps him); without the stamp, or first seen after the window, it reads 28 and misses',
    oldDialHolds(v) && newDialOnly(v, null, now + HR) && newDialOnly(v, now, now + WIN + HR), JSON.stringify(soloWorld(v, now, now + HR)));
  // ... and the level a team freezes: the member above with a duo player at 24 -- his reading counted five gives the lower line
  const teamWorld6 = (m, stamp) => {
    const st = { hist: {} }; RUNS_R.forEach((r, i) => { const fam = Array.isArray(r) ? r[0] : 'solo', d = Array.isArray(r) ? r[1] : r; m.ratingHistUpsert(st, 'R', fam, 0, 100 + i, d, now - 3 * DAY + i * MIN, F, 500 + i); });
    [24, 24, 24, 24, 24].forEach((d, i) => m.ratingHistUpsert(st, 'N', 'duo', 0, 200 + i, d, now - 3 * DAY + i * MIN, F, 600 + i));
    m.elpSettleAll(st, 0, now - 2 * DAY);
    if (stamp != null) st.elp3 = { at: stamp };
    const t = now + HR; for (const p of ['R', 'N']) m.ratingHistUpsert(st, p, 'duo', 0, 901, 22, t, F, SEED0); m.elpTeamNote(st, 901, ['R', 'N'], 'duo', 0, t);
    return { out: m.elpSettleAll(st, 0, t + MIN).filter((x) => x.runId === 901), frozen: st.elpTeam['901'].h };
  };
  const teamOldHolds = (m) => { const r = teamWorld6(m, now); return r.frozen === 1949 && r.out.length === 2 && r.out.every((x) => x.T === 19 && x.pass === true && x.d > 0); };
  T('[19] ... the same for the level a team freezes: with his reading counted five the level is ' + PP.teamHiddenOf([1498, 2400]) + ' (line 19), counted three ' + PP.teamHiddenOf([2844, 2400]) + ' (line 26); inside the window the run freezes the lower line and both seats pass at 22; without the stamp it freezes 2622 and both miss',
    teamOldHolds(v) && PP.teamHiddenOf([1498, 2400]) === 1949 && PP.teamHiddenOf([2844, 2400]) === 2622 && (() => { const r = teamWorld6(v, null); return r.frozen === 2622 && r.out.every((x) => x.T === 26 && x.pass === false); })());
  // (d) the rows owed
  {
    const st = { hist: { 'a|all|0': { placed: 1, lp: 1500 }, 'b|all|0': { placed: 1, lp: 0 }, 'c|all|0': { placed: 0, lp: null }, 'd|all|1': { placed: 1, lp: 9 }, 'e|solo|0': { runs: [] }, 'f|all|0': { placed: 1, lp: null } } };
    eq('[19] ratingOwed: the placed players of the season whose key is not among the rows / the accounts of this run', [Array.from(v.ratingOwed(st, 0, new Set(['a']))), Array.from(v.ratingOwed(st, 0, new Set())).sort(), Array.from(v.ratingOwed(st, 1, null)), Array.from(v.ratingOwed({}, 0, new Set()))], [['b'], ['a', 'b'], ['d'], []]);
  }
  if (OLD) {
    // REAL main(): the state the old job left (three accounts with three / four runs, one of them fully banned; one with two runs), no fresh
    //   match, the xp board lists the accounts
    const sanctions = require(path.join(__dirname, '..', 'sanctions.js'));
    const sA = SID(1901), sB = SID(1902), sBan = SID(1903), sC = SID(1904);
    const mkState = () => oldState([[P(sA), [4, 12, 7]], [P(sB), [13, 7, 2, ['duo', 51]]], [P(sBan), [20, 20, 20]], [P(sC), [9, 9]]]);
    const boardsOf = (rows, opts) => {
      const b = world([], { all: rows || [] });
      if (!(opts && opts.noXp)) b.find((x) => x.name === 'progress').entries = [sA, sB, sBan, sC, SID(1999)].map((sid) => ({ steamID: sid, score: 10 }));
      b.push({ id: 55, name: 'ban_board', entries: [{ steamID: sBan, score: 1, details: sanctions.banDetails(0, sanctions.ACT_FULL, '') }] });
      return b;
    };
    const solo0 = () => ({ runs: {}, wait: {}, ms: {}, held: {}, hist: mkState().hist });
    const want = (() => { const st = mkState(); v.elpSettleAll(st, 0, now); return { [sA]: v.ratingScoreOf(st, P(sA), 0), [sB]: v.ratingScoreOf(st, P(sB), 0) }; })();
    const r1 = runCron(boardsOf(), { SOLO_FILE: solo0() });
    const w1 = postsTo(r1, BOARD.rAll), wrote = {}; for (const w of w1) wrote[field(w, 'steamid')] = Number(field(w, 'score'));
    const s1 = (r1.state.SOLO_FILE || {}), h1 = s1.hist || {};
    T('[19] REAL main(), the first run under the rule: exit 0; the three accounts with three runs or more are seeded in the chain memory; the rows of the two that are not banned are written through the ids of the xp board (score = the seed); the fully banned one and the one with two runs get none; the rule\'s first run is stamped (elp3)',
      r1.code === 0 && w1.length === 2 && wrote[sA] === want[sA].score && wrote[sB] === want[sB].score && wrote[sA] === PP.endlessSeedLp(950, SOLO)
      && [sA, sB, sBan].every((sid) => h1[P(sid) + '|all|0'] && h1[P(sid) + '|all|0'].placed === 1) && !h1[P(sC) + '|all|0'].placed && s1.elp3 && s1.elp3.at > 0
      && (r1.out.match(/seeded without a new run/g) || []).length === 3 && /rating: 3 placed player\(s\) without a row and without a record this run -- 2 resolved through the xp board, 1 fully banned left alone/.test(r1.out) && /the three-run placement rule starts with this run/.test(r1.out),
      r1.out.split('\n').filter((l) => /endless points|rating:/.test(l)).join(' | ').slice(0, 900));
    const rows2 = [sA, sB].map((sid) => ({ steamID: sid, score: want[sid].score, details: want[sid].details }));
    const r2 = runCron(boardsOf(rows2), { SOLO_FILE: s1 });
    T('[19] ... the next run (the two rows on the board): nothing written or deleted, nobody seeded again, the stamp not moved', r2.code === 0 && postsTo(r2, BOARD.rAll).length === 0 && postsTo(r2, BOARD.rAll, 'DeleteLeaderboardScore').length === 0 && !/seeded without a new run/.test(r2.out) && ((r2.state.SOLO_FILE || {}).elp3 || {}).at === s1.elp3.at && !/the three-run placement rule starts/.test(r2.out),
      r2.out.split('\n').filter((l) => /endless points|rating:/.test(l)).join(' | ').slice(0, 600));
    const r3 = runCron(boardsOf(null, { noXp: true }), { SOLO_FILE: solo0() });
    T('[19] ... an xp board that lists nobody: seeded in the chain memory, no row written this run (the next run with the board tries again: nothing is remembered, the rows are still owed)', r3.code === 0 && postsTo(r3, BOARD.rAll).length === 0 && /3 placed player\(s\) without a row and without a record this run -- 0 resolved/.test(r3.out)
      && Array.from(v.ratingOwed(r3.state.SOLO_FILE, 0, new Set())).length === 3, r3.out.split('\n').filter((l) => /rating:/.test(l)).join(' | '));
    // the guard restores the stamp too: a malformed entry throws inside the settle on the rule's first run -> no seed, no stamp, the lane retried
    //   (the damage of [14]: an entry the shape check lets through whose old is no list -- the window trim at the end of the pass throws on it)
    const bad0 = solo0(); bad0.hist['zz|solo|0'] = { best: [0, 0], runs: Array.from({ length: 11 }, (x, i) => [900 + i, 5, now - DAY + i * MIN, 0, 0, 0, now - DAY + i * MIN, 1, 800 + i]), old: 7, t: 0 };
    const r4 = runCron(boardsOf(), { SOLO_FILE: bad0 });
    const s4 = r4.state.SOLO_FILE || {};
    T('[19] the upkeep guard restores four parts: a throw inside the settle of the rule\'s first run leaves nobody seeded AND no stamp (elp3) -- the window opens with the first run that goes through', r4.code === 0 && /the settle threw/.test(r4.out) && s4.elp3 === undefined && !((s4.hist || {})[P(sA) + '|all|0'] || {}).placed && postsTo(r4, BOARD.rAll).length === 0,
      r4.out.split('\n').filter((l) => /endless points|rating:/.test(l)).join(' | ').slice(0, 500) + ' elp3=' + JSON.stringify(s4.elp3));
    // mutations run as the entry module
    const asMain = (label, pairs, isRed) => { let mm = null; try { mm = mutantOf(pairs, true); } catch (e) { bad('[19] ' + label + ': ' + e.message); return false; } try { return isRed(mm.path); } finally { mm.done(); } };
    T('[19] mutation "the rows owed are not resolved" (touched accounts only, the job before): the two rows are never written -- red', asMain('rows owed', [["            if (owed.size && touched && typeof touched.add === 'function' && (", "            if (false && owed.size && touched && typeof touched.add === 'function' && ("]], (pth) => postsTo(runCron(boardsOf(), { SOLO_FILE: solo0() }, null, pth), BOARD.rAll).length === 0));
    // O827: a fully banned account's row write is also held back by the row plan's own ban filter (ratingBanFilter), so with the
    //   rows owed resolving him (the mutation) the board still gets no row of his -- the mutation reads as the rows owed's own line
    //   (3 resolved, none left alone), and the second layer is checked on the same run
    {
      let mOut = '', mBanRow = true;
      const red = asMain('banned resolved', [['if (bans.has(sid)) { banned++; continue; }', 'if (false) { banned++; continue; }']], (pth) => {
        const r = runCron(boardsOf(), { SOLO_FILE: solo0() }, null, pth); mOut = r.out; mBanRow = postsTo(r, BOARD.rAll).some((w) => field(w, 'steamid') === sBan);
        return /-- 3 resolved through the xp board/.test(r.out) && !/fully banned left alone/.test(r.out);
      });
      T('[19] mutation "a fully banned account is resolved too" resolves him (3 resolved, none left alone) -- red', red, mOut.split('\n').filter((l) => /rating:/.test(l)).join(' | ').slice(0, 400));
      T('[19] ... and O827 still keeps his row off the board (the row plan\'s ban filter: 1 write of a fully banned account not sent)', !mBanRow && /rating: 1 write\(s\) of fully banned account\(s\) not sent, 0 row\(s\) of theirs deleted \(O827\)/.test(mOut), mOut.split('\n').filter((l) => /rating:/.test(l)).join(' | ').slice(0, 400));
    }
    T('[19] mutation "the guard restores three parts" leaves the stamp behind after a throw (the window would start though nothing was seeded) -- red', asMain('three parts', [['      if (back[3] === null) delete st.elp3; else st.elp3 = back[3];\n', '']], (pth) => { const s = runCron(boardsOf(), { SOLO_FILE: bad0 }, null, pth).state.SOLO_FILE || {}; return s.elp3 !== undefined; }));
  }
  // in-process mutations
  if (OLD) {
    const seedsNow = (m) => { const st = oldState(WORLD); const out = m.elpSettleAll(st, 0, now); return out.length === 2 && st.hist['A|all|0'].placed === 1 && st.hist['A|all|0'].lp === PP.endlessSeedLp(950, SOLO) && st.hist['B|all|0'].placed === 1 && !st.hist['C|all|0'].placed; };
    const tookHolds = (m) => { const st = oldState(WORLD); m.elpSettleAll(st, 0, now); m.ratingHistRemove(st, 'B', 'duo', 0, 103); return m.elpSettleAll(st, 0, now + MIN).length === 0 && !st.hist['B|all|0'].placed; };
    T('[19] baseline holds for the mutations below', seedsNow(v) && tookHolds(v) && windowHolds(v) && passAdds(v) && noStampLoses(v) && afterLoses(v) && parkedHeld(v) && oldDialHolds(v) && teamOldHolds(v));
    const SEED_NOW = '    if (!c || c.placed || c.took || (c.n | 0) < ELP.MIN_RUNS) continue;';
    T('[19] mutation "nobody is seeded without a new run" turns the seed check red (the players with three or four runs wait for a run they may never play)', redBy('[19] no seed without a run', [[SEED_NOW, '    if (true) continue;']], seedsNow));
    T('[19] mutation "the seed without a run reads the trimmed mean" turns the seed check red (4, 12, 7 would seed from 7.0)', redBy('[19] trimmed seed without a run', [['  const lp = Math.max.apply(null, tabs.map((tb) => pointsPlan.endlessSeedLp(pointsPlan.elpSeedHidden(runs, tb), tb.solo)));', "  const lp = Math.max.apply(null, tabs.map((tb) => pointsPlan.endlessSeedLp(pointsPlan.elpHiddenFor('solo', runs, tb), tb.solo)));"]], seedsNow));
    T('[19] mutation "a placement a conviction took back is seeded again by the next pass" turns the took check red', redBy('[19] took ignored', [[SEED_NOW, '    if (!c || c.placed || (c.n | 0) < ELP.MIN_RUNS) continue;']], tookHolds));
    const HELD = '    held = mins.length > 1 && (c.n | 0) < ELP.MIN_RUNS_OLD && best.sl.nv < cur;';
    T('[19] mutation "a miss inside the window takes points" turns the window check red', redBy('[19] no hold', [[HELD, '    held = false;']], windowHolds));
    T('[19] mutation "every miss inside the window takes nothing" (the count dropped) turns the window check red (the sixth run must lose)', redBy('[19] hold without the count', [[HELD, '    held = mins.length > 1 && best.sl.nv < cur;']], windowHolds));
    T('[19] mutation "the window never closes" turns the after-the-window check red', redBy('[19] window for good', [['return a > 0 ? a + RATING.OLD_CLIENT_MS : -Infinity; }', 'return a > 0 ? Infinity : -Infinity; }']], afterLoses));
    T('[19] mutation "the window is 72 h again" (shorter than the key grace) turns the grace check red', redBy('[19] window 72 h', [['  OLD_CLIENT_MS: attest.KEY_RETIRE_GRACE_MS + 24 * 3600000,', '  OLD_CLIENT_MS: 72 * 3600000,']], graceHeld));
    T('[19] mutation "the window opens without a stamp" turns the pure-rule check red', redBy('[19] window without a stamp', [['return a > 0 ? a + RATING.OLD_CLIENT_MS : -Infinity; }', 'return Infinity; }']], noStampLoses));
    const MINS = "function elpMins(ctx, at) { return (ctx && ctx.oldUntil > at) ? [undefined, ELP.MIN_RUNS_OLD] : [undefined]; }";
    T('[19] mutation "the readings never take the old count" turns the old-dial checks red (the run a five-run client showed passed would miss; the team would freeze the higher line)', redBy('[19] no old count', [[MINS, 'function elpMins(ctx, at) { return [undefined]; }']], oldDialHolds) && redBy('[19] no old count (team)', [[MINS, 'function elpMins(ctx, at) { return [undefined]; }']], teamOldHolds));
    T('[19] mutation "the member readings without the old count" turns the team check red (the solo one still holds)', redBy('[19] members without the old count', [['for (const tb of tabs) for (const mn of elpMins(ctx, at)) {', 'for (const tb of tabs) for (const mn of [undefined]) {']], teamOldHolds)
      && !redBy('[19] members without the old count (control)', [['for (const tb of tabs) for (const mn of elpMins(ctx, at)) {', 'for (const tb of tabs) for (const mn of [undefined]) {']], oldDialHolds));
    T('[19] mutation "the trials of a picked pass lose the window" (the context copy without it) turns a picked pass inside the window red', redBy('[19] trial context', [['  const ctxT = { order: new Map(ctx.order), h0: ctx.h0, oldUntil: ctx.oldUntil, memo: ctx.memo, trial: p };', '  const ctxT = { order: new Map(ctx.order), h0: ctx.h0, memo: ctx.memo, trial: p };']], (m) => {
      // inside the window the trial of an order must settle as the pass will (a miss the window holds costs nothing in the trial either): two runs before,
      //   four runs of two families at one tick -- the order that leaves the most (3438, the second of four) is only the best when the last run's miss is held
      const mk = () => { const st = { hist: {}, elp3: { at: now } }; [28, 27].forEach((d, i) => m.ratingHistUpsert(st, 'T', 'solo', 0, 100 + i, d, now - DAY + i * MIN, F, 500 + i)); m.elpSettleAll(st, 0, now - DAY + HR, { picks: null });
        for (const [fam, id, d, sd] of [['solo', 20, 29, 859], ['duo', 21, 21, 813], ['solo', 22, 34, 743], ['solo', 23, 1, 728]]) m.ratingHistUpsert(st, 'T', fam, 0, id, d, now + HR, F, sd); return st; };
      const st = mk(), out = m.elpSettleAll(st, 0, now + HR + MIN), got = st.hist['T|all|0'].lp;
      const each = [0, 1, 2, 3].map((i) => { const s2 = mk(), pk = new Map(); if (i) pk.set('T', i); m.elpSettleAll(s2, 0, now + HR + MIN, { picks: pk }); return s2.hist['T|all|0'].lp; });
      return got === Math.max.apply(null, each) && got === 3438 && JSON.stringify(out.picks) === JSON.stringify([['T', 1, 4]]) && out.dropped === 0;
    }));
  }
  // wiring pins
  T('[19] wiring: the stamp is written once by the upkeep (never by the settle itself: a test without one runs the pure rule), the settle context carries the window, the seed without a run comes after every player\'s runs settled and before the windows are trimmed',
    /if \(!st\.elp3\) \{ st\.elp3 = \{ at: nowMs \}; stamped = true;/.test(SRC) && !/elp3 = /.test(v.elpSettleAll.toString()) && /oldUntil: elpOldUntil\(st\)/.test(v.elpSettleAll.toString())
    && v.elpSettleAll.toString().indexOf('const x = elpSeedNow(st, p, c, seasonNow | 0, nowMs);') > v.elpSettleAll.toString().indexOf('const x = elpSettleRun(st, p, c, o.h, o.r, o.fam, seasonNow | 0, nowMs, ctx);')
    && v.elpSettleAll.toString().indexOf('const x = elpSeedNow(st, p, c, seasonNow | 0, nowMs);') < v.elpSettleAll.toString().indexOf('elpTrim(e.h);') && /let ch = done\.length > 0 \|\| stamped;/.test(SRC));
}

// ---- [20] Q426 (cloud audit 2026-11-20, review M867): the runs of the other families a family short of its own runs borrows ----
console.log('-- [20] Q426: a family short of its own runs borrows the newest runs of the others -- in the order he played them --');
{
  const HR = 3600000, MIN = 60000, T0 = Date.UTC(2026, 10, 25), LN = ELP.PRIOR;
  let SEED0 = 9700; while (PP.targetOffset(SEED0) !== 0) SEED0++;   // a run seed without an offset: the target is the line itself
  const quiet = (fn) => { const w = console.warn, l = console.log; console.warn = () => {}; console.log = () => {}; try { return fn(); } finally { console.warn = w; console.log = l; } };
  // a world: ONE player's runs played one after another ({ fam, id, depth, start, end, seed }), the job's passes at the instants given; a run
  //   is first seen (its one final segment) at the first pass at or after its end, the runs of one pass entering in the order played.
  //   Returns per run id { x (its settle), placed (before it, in the job), cur (his points before it) }. opt: elpSettleAll's; st0: a state to start from
  const seenOf = (r, passes) => passes.find((at) => at >= r.end);
  function play(m, runs, passes, opt, st0) {
    const st = st0 || { hist: {}, elpTab: [] }, got = new Map();
    let lp = null;
    for (const at of passes) {
      for (const r of runs.filter((y) => seenOf(y, passes) === at).sort((a, b) => a.end - b.end)) m.ratingHistUpsert(st, 'P', r.fam, 0, r.id, r.depth, at, F, r.seed);
      for (const x of quiet(() => m.elpSettleAll(st, 0, at, opt))) {
        got.set(x.runId + '|' + x.k.split('|')[1], { x, placed: lp != null, cur: lp });
        lp = lp == null ? (x.seeded ? x.d : null) : lp + x.d;
      }
    }
    return got;
  }
  // what his client read for run X: every run that ended before X started, the newest first (endless-tier.js _runs) -- while a run of his
  //   still waits for its receipt (pending: the job saw it after X started), else the row
  const before = (runs, X) => runs.filter((y) => y !== X && y.end <= X.start).sort((a, b) => b.end - a.end).map((y) => [y.fam, y.depth]);
  const pending = (runs, passes, X) => runs.some((y) => y !== X && y.end <= X.start && seenOf(y, passes) > X.start);
  // the target his dial showed for X and how the job settled it (repro-q426.js, the audit's two worlds)
  function dialAndJob(m, runs, passes, X) {
    const b = before(runs, X), placed = b.length >= ELP.MIN_RUNS, h = PP.elpHiddenFor(X.fam, b, LN, placed ? undefined : 1);
    const dialT = PP.targetOf(0, LN[X.fam], X.seed, h, !placed), g = play(m, runs, passes).get(X.id + '|' + X.fam), x = g && g.x;
    return { dialT, h, T: x ? x.T : null, pass: x ? x.pass : null, d: x ? x.d : null, hurt: !!x && X.depth >= dialT && (!x.pass || x.d < 0) };
  }
  const solo = (id, depth, end) => ({ fam: 'solo', id, depth, start: end - 30 * MIN, end, seed: id });
  // world 1, a tie: the job first sees solo #4 (ended before trio X started), X and solo #5 (played after X) in one pass, an hour after X.
  //   Trio holds two runs of its own and borrows one: his client borrowed #4 (depth 6); the job tried "both solo runs" (it reads #5,
  //   depth 10) and "neither" (the solo run before them, depth 10) -- the line went up, a pass on his dial became a miss
  const W1 = (() => {
    const P1 = T0 + 30 * MIN, P2 = T0 + 4 * HR, P3 = T0 + 10 * HR;
    const X = { fam: 'trio', id: 203, depth: 12, start: T0 + 8 * HR + 5 * MIN, end: T0 + 8 * HR + 40 * MIN, seed: SEED0 };
    return { passes: [P1, P2, P3], X, runs: [solo(101, 10, T0), solo(102, 10, T0 + 5 * MIN), solo(103, 10, T0 + 10 * MIN),
      { fam: 'trio', id: 201, depth: 24, start: T0 + 2 * HR, end: T0 + 2.5 * HR, seed: 201 }, { fam: 'trio', id: 202, depth: 8, start: T0 + 3 * HR, end: T0 + 3.5 * HR, seed: 202 },
      solo(104, 6, T0 + 8 * HR), X, solo(105, 10, T0 + 9 * HR)] };
  })();
  // world 2, an earlier tick: duo D (played first, run id 302) and trio R (played second, run id 301) first seen in one pass; quad X started
  //   after both, before that pass, and borrows one run: his client borrowed R (depth 3), the job took the higher run id, D (depth 30)
  const W2 = (() => {
    const P1 = T0 + 30 * MIN, P2 = T0 + 4 * HR, P3 = T0 + 8 * HR, P4 = T0 + 9 * HR;
    const X = { fam: 'quad', id: 403, depth: 15, start: T0 + 7.5 * HR + 5 * MIN, end: T0 + 8.5 * HR, seed: SEED0 };
    return { passes: [P1, P2, P3, P4], X, runs: [solo(101, 10, T0), solo(102, 10, T0 + 5 * MIN), solo(103, 10, T0 + 10 * MIN),
      { fam: 'quad', id: 401, depth: 10, start: T0 + 2 * HR, end: T0 + 2.5 * HR, seed: 401 }, { fam: 'quad', id: 402, depth: 40, start: T0 + 3 * HR, end: T0 + 3.5 * HR, seed: 402 },
      { fam: 'duo', id: 302, depth: 30, start: T0 + 6 * HR, end: T0 + 6.5 * HR, seed: 302 }, { fam: 'trio', id: 301, depth: 3, start: T0 + 7 * HR, end: T0 + 7.5 * HR, seed: 301 }, X] };
  })();
  const w1 = (m) => dialAndJob(m, W1.runs, W1.passes, W1.X), w2 = (m) => dialAndJob(m, W2.runs, W2.passes, W2.X);
  const w1Holds = (m) => { const r = w1(m); return !r.hurt && r.T <= r.dialT; }, w2Holds = (m) => { const r = w2(m); return !r.hurt && r.T <= r.dialT; };
  // world 3, a run parked in the tie (review round 1, M867 Q426 review world 3: its repro-q426-saved.js): world 1 with solo #4 saved at depth 6 at
  //   8:00 (before trio X started at 8:05; his client holds a parked run at its save depth and borrows it), resumed after X ended (8:40) and
  //   finished at depth 20 (9:00), then solo #5 (depth 10). The job first sees #4 (the save segment and the final one), X and #5 in one pass.
  //   Only the reading "the tie without #5, #4 at its save depth" is his: the job's own and "the tie whole / none" borrow #5 or the solo run
  //   before them (target 16), the new lists without the save depth borrow #4 at 20 (target 24) -- the reading sits in the saved branch alone
  const W3 = (() => {
    const P1 = T0 + 30 * MIN, P2 = T0 + 4 * HR, P3 = T0 + 10 * HR;
    // segments in the order they reach the lane: [pass, fam, id, depth, flags, seed]
    const segs = [[P1, 'solo', 101, 10, F, 101], [P1, 'solo', 102, 10, F, 102], [P1, 'solo', 103, 10, F, 103], [P2, 'trio', 201, 24, F, 201], [P2, 'trio', 202, 8, F, 202],
      [P3, 'solo', 104, 6, SUS, 104], [P3, 'trio', 203, 12, F, SEED0], [P3, 'solo', 104, 20, F, 104], [P3, 'solo', 105, 10, F, 105]];
    // his client when X started, newest first: #4 at its save depth, trio 202, 201, solo 103..101 (placed: six runs before)
    const b = [['solo', 6], ['trio', 8], ['trio', 24], ['solo', 10], ['solo', 10], ['solo', 10]];
    return { passes: [P1, P2, P3], segs, dialT: PP.targetOf(0, LN.trio, SEED0, PP.elpHiddenFor('trio', b, LN), false) };
  })();
  const w3 = (m) => {
    const st = { hist: {}, elpTab: [] }; let x = null;
    for (const at of W3.passes) {
      for (const g of W3.segs.filter((y) => y[0] === at)) m.ratingHistUpsert(st, 'P', g[1], 0, g[2], g[3], at, g[4], g[5]);
      for (const o of quiet(() => m.elpSettleAll(st, 0, at))) if (o.runId === 203 && o.k.split('|')[1] === 'trio') x = o;
    }
    return { dialT: W3.dialT, T: x ? x.T : null, pass: x ? x.pass : null, d: x ? x.d : null, hurt: !!x && 12 >= W3.dialT && (!x.pass || x.d < 0) };
  };
  const w3Holds = (m) => { const r = w3(m); return !r.hurt && r.T != null && r.T <= r.dialT; };
  // random worlds: one player, five to thirteen runs of the four families one after another (run ids in no order), passes 25 min to 6 h apart
  function gen(seed) {
    let s = seed >>> 0;
    const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return s / 4294967296; }, ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
    const FAMS = ['solo', 'solo', 'duo', 'trio', 'quad'], runs = [], ids = new Set();
    let t = T0;
    for (let i = ri(5, 13); i > 0; i--) {
      const start = t + ri(1, 50) * MIN, end = start + ri(8, 45) * MIN;
      let id; do id = ri(1, 99999); while (ids.has(id)); ids.add(id);
      runs.push({ fam: FAMS[ri(0, 4)], id, depth: ri(0, 36), start, end, seed: 7000 + ri(0, 9999) }); t = end;
    }
    const passes = []; let p = T0 + ri(10, 90) * MIN;
    for (;;) { passes.push(p); if (p >= t) break; p += ri(25, 360) * MIN; }
    return { runs, passes };
  }
  // (a) the readings: a copy that hands out the lists a settle read (befores) and the counts (mins). For every run his client read from its
  //   own history (a run still pending), the skill it read -- for each count the job takes, as a placement run (min 1) and as a points
  //   run -- is the skill of one of the job's lists. old: inside the old-client window (st.elp3: the counts 3 and 5)
  const EXPOSE = ['  return { d, T, pass, seeded, teamH, alts, held };', '  return { d, T, pass, seeded, teamH, alts, held, befores, mins };'];
  function readingsOracle(m, n, old) {
    const o = { checked: 0, miss: 0, borrowed: 0, first: null };
    for (let w = 0; w < n; w++) {
      const { runs, passes } = gen(4260 + w), got = play(m, runs, passes, undefined, { hist: {}, elpTab: [], elp3: old ? { at: T0 } : undefined });
      for (const X of runs) {
        const g = got.get(X.id + '|' + X.fam);
        if (!g || !pending(runs, passes, X)) continue;
        const b = before(runs, X);
        for (const mn of g.x.mins) for (const min of [undefined, 1]) {
          const h = PP.elpHiddenFor(X.fam, b, LN, min, mn), hs = g.x.befores.map((L) => PP.elpHiddenFor(X.fam, L, LN, min, mn));
          o.checked++;
          if (hs.indexOf(h) < 0) { o.miss++; if (!o.first) o.first = { w, run: X.id, fam: X.fam, mn, min, h, hs }; }
          else if (hs[0] !== h) o.borrowed++;
        }
      }
    }
    return o;
  }
  // (b) only added: the same worlds settled in the job's own orders (picks off: both copies settle the same runs in the same order) by the
  //   code and by a copy without the Q426 lists -- every list of the copy is among the code's, the job's own first; no list twice; past them
  //   at most ELP_BORROW_CAP lists, each borrowing for some count (elpBorrowCounts) a set of runs no list before it borrows
  function onlyAdded(m, m0, n) {
    const o = { settles: 0, extra: 0, bad: 0, first: null };
    const sig = (L, fam, k) => L.filter((x) => x[0] !== fam).slice(0, k).map((x) => x[0] + ':' + (x[1] | 0)).sort().join(',');
    for (let w = 0; w < n; w++) {
      const { runs, passes } = gen(4260 + w), st0 = () => ({ hist: {}, elpTab: [], elp3: { at: T0 } });
      const a = play(m, runs, passes, { picks: null }, st0()), b = play(m0, runs, passes, { picks: null }, st0());
      for (const [key, g] of a) {
        const B = g.x.befores.map((L) => JSON.stringify(L)), B0 = b.get(key).x.befores.map((L) => JSON.stringify(L)), fam = key.split('|')[1], set0 = new Set(B0);
        const own = Math.min(ELP.WINDOW, g.x.befores[0].filter((x) => x[0] === fam).length);
        const ks = [...new Set(g.x.mins.map((mn) => (mn == null ? ELP.MIN_RUNS : mn) - own).filter((k) => k >= 1))];
        const sigs = ks.map(() => new Set());
        let fine = B[0] === B0[0] && B0.every((x) => B.indexOf(x) >= 0) && new Set(B).size === B.length, extra = 0;
        g.x.befores.forEach((L, i) => {
          const gs = ks.map((k) => sig(L, fam, k));
          if (!set0.has(B[i])) { extra++; if (!gs.some((x, j) => !sigs[j].has(x))) fine = false; }
          gs.forEach((x, j) => sigs[j].add(x));
        });
        if (extra > v.ELP_BORROW_CAP) fine = false;
        o.settles++; o.extra += extra;
        if (!fine) { o.bad++; if (!o.first) o.first = { w, key, B, B0 }; }
      }
    }
    return o;
  }
  // (c) the points: the code itself (no copy), the job's picks on, outside the window -- every run his client read from its own history and
  //   the job settled with the placement as his client had it: a placement run's target no higher than his dial; a points run leaves
  //   him no less than the settle at the reading his client took
  function pointsOracle(m, n) {
    const o = { checked: 0, worse: 0, other: 0, first: null };
    for (let w = 0; w < n; w++) {
      const { runs, passes } = gen(4260 + w), got = play(m, runs, passes);
      for (const X of runs) {
        const g = got.get(X.id + '|' + X.fam);
        if (!g || !pending(runs, passes, X)) continue;
        const b = before(runs, X), placed = b.length >= ELP.MIN_RUNS;
        if (placed !== g.placed) { o.other++; continue; }
        o.checked++;
        let fine;
        if (!placed) fine = g.x.T <= PP.targetOf(0, LN[X.fam], X.seed, PP.elpHiddenFor(X.fam, b, LN, 1), true);
        else {
          const H = PP.elpHiddenFor(X.fam, b, LN), t = PP.targetOf(g.cur, LN[X.fam], X.seed, H, false);
          fine = g.cur + g.x.d >= PP.endlessSettle(g.cur, X.depth >= t, H, LN[X.fam], PP.targetOffset(X.seed), X.fam).nv;
        }
        if (!fine) { o.worse++; if (!o.first) o.first = { w, run: X.id, fam: X.fam, placed, x: g.x }; }
      }
    }
    return o;
  }
  const NO_Q426 = ['    if (tieAll && (!saved || use.some((it) => it.save != null))) for (const list of elpBorrowOrders(use, fam, at, saved, ks)) addMore(list);   // Q426 (the tie cut whole = the reading without it; no save depth = the reading without them)\n', ''];
  const N = 300;
  let VX = null, VX0 = null;
  try { VX = mutantOf([EXPOSE]); VX0 = mutantOf([EXPOSE, NO_Q426]); } catch (e) { bad('[20] the copies that hand out the readings: ' + e.message); }
  { const r1 = w1(v), r2 = w2(v);
    T('[20] world 1, a tie (solo #4 played before trio X, solo #5 after it, all three first seen in one pass): the job reads what his client borrowed (solo #4, depth 6) -- target ' + r1.T + ' = his dial ' + r1.dialT + ', depth 12 a pass, ' + (r1.d > 0 ? '+' : '') + r1.d, r1.T === r1.dialT && r1.pass === true && r1.d > 0 && !r1.hurt, JSON.stringify(r1));
    T('[20] world 2, an earlier tick (duo D played first with the higher run id, trio R second, first seen together): quad X reads R as his client did -- target ' + r2.T + ' = his dial ' + r2.dialT + ', depth 15 a pass, ' + (r2.d > 0 ? '+' : '') + r2.d, r2.T === r2.dialT && r2.pass === true && r2.d > 0 && !r2.hurt, JSON.stringify(r2));
    const r3 = w3(v);
    T('[20] world 3, a run of another family parked in the tie (solo #4 saved at depth 6 before trio X started, resumed and finished at 20 after it, solo #5 after that, all first seen in one pass): the job reads #4 at its save depth as his client did -- target ' + r3.T + ' = his dial ' + r3.dialT + ', depth 12 a pass, ' + (r3.d > 0 ? '+' : '') + r3.d, r3.T === r3.dialT && r3.pass === true && r3.d > 0 && !r3.hurt, JSON.stringify(r3));
  }
  if (VX && VX0) {
    const a = readingsOracle(VX, N, false), b = readingsOracle(VX, N, true);
    T('[20] ' + N + ' random worlds (one player, the four families played one after another, run ids in no order, passes 25 min to 6 h apart): every skill his client read from its own history is among the job\'s readings -- ' + a.checked + ' readings, ' + a.miss + ' missing; inside the old-client window (the counts 3 and 5) ' + b.checked + ', ' + b.miss + ' missing',
      a.miss === 0 && b.miss === 0, JSON.stringify(a.first || b.first));
    const a0 = readingsOracle(VX0, N, false), b0 = readingsOracle(VX0, N, true);
    T('[20] ... and the worlds are not trivial: ' + (a.borrowed + b.borrowed) + ' of those readings are not the job\'s own (another order of the borrowed runs); without the Q426 lists ' + (a0.miss + b0.miss) + ' of them are missing',
      a.borrowed + b.borrowed > 0 && a0.miss > 0 && b0.miss > 0);
    const c = onlyAdded(VX, VX0, N);
    T('[20] the readings are only added (' + c.settles + ' settles, the job\'s own orders): every list the job read before is still read, its own first; no list twice; ' + c.extra + ' new lists, at most ' + v.ELP_BORROW_CAP + ' a run, each borrowing a set of runs no list before it borrows', c.bad === 0 && c.extra > 0, JSON.stringify(c.first));
  }
  { const p = pointsOracle(v, N);
    T('[20] the points (the code itself, the picks on): ' + p.checked + ' runs his client read from its own history -- no placement run reads a target above his dial, no points run leaves him less than the reading his client took (' + p.worse + '; ' + p.other + ' runs the job placed otherwise than his client, left to [18])', p.worse === 0 && p.checked > 0, JSON.stringify(p.first));
  }
  // wiring: both readers pass the counts of the settle
  T('[20] wiring: the settle, the member reading and (O942) the starts of a first version 7 run pass elpMins(ctx, at) to elpBeforeLists (the counts the borrowing is made for), the only three callers; every walk of elpBorrowOrders stops once it holds ELP_BORROW_LEAVES lists (a pass that sees dozens of runs at once stays seconds, not minutes)',
    SRC.indexOf('elpBeforeLists(st, p, s, fam, r[0] >>> 0, at, (ctx && ctx.order && ctx.order.has(p)) ? ctx.order.get(p) : null, elpMins(ctx, at))') > 0
    && SRC.indexOf('elpBeforeLists(st, p, s, fam, runId, at, elpOrderOf(ctx, st, p, s, nowMs), elpMins(ctx, at))') > 0
    && SRC.indexOf('const tabs = elpCandidateTabs(st, s, at, nowMs, ELP_V7_TABS), mins = elpMins(ctx, at);') > 0 && SRC.indexOf('elpBeforeLists(st, p, s, fam, runId, at, elpOrderOf(ctx, st, p, s, nowMs), mins)') > 0   // O942: the starts of a family's first version 7 run (elpLevelStarts; O991: tables of version 7 or older)
    && (SRC.match(/elpBeforeLists\(/g) || []).length === 4
    && (v.elpBorrowOrders.toString().match(/out\.length >= ELP_BORROW_LEAVES/g) || []).length === 4);
  // mutations
  if (VX) {
    const NONE_ALL = [['        for (let a = 0; a + c.get(f) <= len(f); a++) { d.set(f, a); go(j + 1); }', '        for (let a = 0; a + c.get(f) <= len(f) && a < 1; a++) { d.set(f, a); go(j + 1); }'],
      ['      for (let a = 0; a <= len(tf[j]); a++) { d.set(tf[j], a); go(j + 1, left + len(tf[j]) - a); }', '      for (const a of [0, len(tf[j])]) { d.set(tf[j], a); go(j + 1, left + len(tf[j]) - a); }']];
    const TIE_ONLY = [['  if (!open) return [];', '  if (!tie) return [];']];
    const COUNTS = [['  for (const mn of ((Array.isArray(mins) && mins.length) ? mins : [undefined])) {', '  for (const mn of [undefined]) {']];
    const ALWAYS = [['if (more < ELP_BORROW_CAP && g.some((x, i) => !sigs[i].has(x))) {', 'if (more < ELP_BORROW_CAP) {']];
    const NO_SAVED = [['  if (need < 1) return [];', '  if (need < 1 || saved) return [];']];
    const NO_SAVE_DEPTH = [['  const dep = (it) => (saved && it.save != null) ? it.save : (it.r[1] | 0), out = [], NO_CUT = new Set();', '  const dep = (it) => (it.r[1] | 0), out = [], NO_CUT = new Set();']];
    const missOf = (pairs, old) => { let mm = null; try { mm = mutantOf([EXPOSE].concat(pairs)); } catch (e) { bad('[20] ' + e.message); return 0; } return readingsOracle(mm, N, old).miss; };
    T('[20] mutation "no Q426 lists" (the call taken out) turns both worlds red (the line his dial did not show: a miss and points taken)', redBy('[20] no Q426', [NO_Q426], w1Holds) && redBy('[20] no Q426', [NO_Q426], w2Holds));
    T('[20] mutation "the runs of a tie count none or all of them" (before Q426) turns world 1 and the random worlds red; world 2 (no tie) holds',
      redBy('[20] none / all', NONE_ALL, w1Holds) && !redBy('[20] none / all (control)', NONE_ALL, w2Holds) && missOf(NONE_ALL, false) > 0);
    T('[20] mutation "only a tie is a choice" (the runs of several families first seen together at an earlier tick in the job\'s order) turns world 2 and the random worlds red; world 1 holds',
      redBy('[20] tie only', TIE_ONLY, w2Holds) && !redBy('[20] tie only (control)', TIE_ONLY, w1Holds) && missOf(TIE_ONLY, false) > 0);
    T('[20] mutation "no new lists for the reading with the save depths" (the saved branch) turns world 3 red (a miss, points taken); worlds 1 and 2 hold',
      redBy('[20] no saved lists', NO_SAVED, w3Holds) && !redBy('[20] no saved lists (control 1)', NO_SAVED, w1Holds) && !redBy('[20] no saved lists (control 2)', NO_SAVED, w2Holds));
    T('[20] mutation "the new lists read a parked run at its final depth" (no save depth) turns world 3 red; worlds 1 and 2 hold',
      redBy('[20] no save depth', NO_SAVE_DEPTH, w3Holds) && !redBy('[20] no save depth (control 1)', NO_SAVE_DEPTH, w1Holds) && !redBy('[20] no save depth (control 2)', NO_SAVE_DEPTH, w2Holds));
    T('[20] mutation "no Q426 lists" turns world 3 red too', redBy('[20] no Q426 (world 3)', [NO_Q426], w3Holds));
    T('[20] mutation "the borrowing made for the count 3 only" turns the random worlds inside the old-client window red (a five-run client borrows more); outside it they hold',
      missOf(COUNTS, true) > 0 && missOf(COUNTS, false) === 0);
    T('[20] mutation "every list added" (no check that it borrows something new) turns the only-added check red', (() => { let mm = null; try { mm = mutantOf([EXPOSE].concat(ALWAYS)); } catch (e) { bad('[20] ' + e.message); return false; } return onlyAdded(mm, VX0, N).bad > 0; })());
  }
}

if (failN) { console.log('FAIL (endless-rating) ' + failN); process.exit(1); } else console.log('ALL PASS (endless-rating)');
