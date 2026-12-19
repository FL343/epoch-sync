'use strict';
// O1152: a season's endless pass lines start from the lines the season before ended on (the user 2026-12-05; validate.js
// elpSeasonPriorNote / elpSeasonPrior8, the switch RATING.SEASON_PRIOR = ELP_SEASON_PRIOR '1', the workflow's line).
// Why: every family's lines blend from its priors into what its placed players measure (20 or fewer = the priors alone), so a new
// season's first days ran on the fixed priors, far easier than the lines the same players had measured: whoever placed on the first
// day was placed high. The seed of a placement also reads the lines of the day BEFORE the run -- before the season's first table -- so
// the blend alone would have changed nothing for a first-day placement: the fallback of elpLinesAt8 starts from them too ([3], [6]).
//   [1] the note: kept by a season's first run from the newest version 8 table of the season before, once, never moved again; other
//       seasons / versions not read; a damaged or missing family = its fixed prior; the season before stays, older ones leave; off
//       (the switch, version 7 published, season 0, no elp3 yet) = nothing written; junk never throws
//   [2] the published priors and the table's key: season 0, no entry or the switch off = the fixed object itself and the key of before,
//       byte for byte (nothing recorded or sent again on the day this lands); with an entry both follow it, per season
//   [3] the version 8 lines at an instant: before the season's first table and after the tables kept = the season's starting lines; a
//       recorded table wins; a late run of season 0 in season 1 reads season 0's; the catch-up's table (elpTabAt8) is still null there
//   [4] a client that holds no table of the season plays toward its copy's fixed prior: that line stays among the starts, and a first run that
//       ended at that target is a pass
//   [5] the blend: 20 players = the starting lines alone, 110 = half way, 200 = the players' own
//   [6] a first-day placement (three runs) is seeded on the season's starting lines, lower than on the fixed priors
//   [7] the real job across the real season turn: season 0 alike with the switch on and off; the opening held back = season 0 still; the
//       first run of season 1 logs the lines, keeps them and publishes a season-1 table of them with no player counted; the next run
//       writes nothing; the next day and 15 days on (season 0's tables gone) publish the same lines; a placement that settles in that
//       first run itself (three runs seen before the season has a table: an opening held back, a stalled job) is seeded on them too
//   [8] wiring pins, the workflow's line
//   [M] mutations, each must turn its check red
// Usage: node test/elp-season-prior.js
const fs = require('fs'), path = require('path'), os = require('os');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB.concat(['ELP_PUB_VER', 'ELP_SEASON_PRIOR', 'RULES_CFG_FILE', 'RUSH_MIN_GATE'])) delete process.env[k];
process.env.RULES_CFG_FILE = path.join(os.tmpdir(), 'no-rules-cfg-' + process.pid, 'rules-cfg.json');   // O1247: never the live remote numbers
process.env.STATE_SALT = 's';
const PP = require(path.join(H.ROOT, 'points-plan.js'));
const v = require(H.VALIDATE);

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };
const J = JSON.stringify, clone = (x) => JSON.parse(J(x));
const ROOT = H.ROOT.replace(/\\/g, '/'), DAY = 86400000, HR = 3600000;
const FIX = PP.ELP8.PRIOR, FAMS = PP.ELP_FAMS;
// what season 0 ended on (the live table of 2026-12-19)
const LAST = { solo: [14, 29, 34, 40, 52, 76, 109], duo: [14, 30, 32, 35, 39, 47, 57], trio: [24, 29, 32, 35, 38, 43, 48], quad: [27, 31, 35, 38, 42, 47, 51] };
const COUNT = { solo: 824, duo: 685, trio: 39, quad: 26 };
const OPEN = Date.parse('2026-12-31T12:00:00Z');   // season 1 opens (the built-in table)
const tab = (season, ms, byFam, ver, day) => ({ day: day || 20261231, season, ms, key: J([ver == null ? 8 : ver, 1500]), byFam: Object.fromEntries(FAMS.filter((f) => byFam[f]).map((f) => [f, { N: COUNT[f], w: 1, pass: byFam[f].slice() }])) });
const st0 = (tabs) => ({ hist: {}, elpTeam: {}, elp3: { at: 1 }, elpTab: tabs });
const on = (m, fn, ver) => { const a = m.RATING.SEASON_PRIOR, b = m.RATING.PUB_VER; m.RATING.SEASON_PRIOR = true; m.RATING.PUB_VER = ver || 8; try { return fn(); } finally { m.RATING.SEASON_PRIOR = a; m.RATING.PUB_VER = b; } };
const off = (m, fn) => { const a = m.RATING.SEASON_PRIOR, b = m.RATING.PUB_VER; m.RATING.SEASON_PRIOR = false; m.RATING.PUB_VER = 8; try { return fn(); } finally { m.RATING.SEASON_PRIOR = a; m.RATING.PUB_VER = b; } };
const noted = (m, s) => { const st = st0([tab(0, OPEN - 12 * HR, LAST)]); on(m, () => m.elpSeasonPriorNote(st, s || 1, OPEN)); return st; };

// ---- [1] the note ----
function sNote(m) {
  const e = [];
  on(m, () => {
    const OLDER = clone(LAST); OLDER.solo = [13, 28, 33, 39, 51, 75, 108];
    const st = st0([tab(0, OPEN - 36 * HR, OLDER), tab(0, OPEN - 12 * HR, LAST, 8, 20261231), tab(0, OPEN - HR, FIX, 7), tab(2, OPEN - HR, FIX)]);
    const line = m.elpSeasonPriorNote(st, 1, OPEN);
    const sp = st.elp3.sp && st.elp3.sp['1'];
    if (!sp || J(sp.byFam) !== J(LAST) || sp.day !== 20261231 || sp.ms !== OPEN || st.elp3.at !== 1) e.push('kept: ' + J(st.elp3));
    if (!/season 1 starts from the lines of season 0 as of 20261231: solo 14\/29\/34\/40\/52\/76\/109, duo /.test(line || '')) e.push('the line: ' + line);
    st.elpTab.push(tab(0, OPEN + HR, FIX));
    const was = J(st.elp3);
    if (m.elpSeasonPriorNote(st, 1, OPEN + 2 * HR) !== null || J(st.elp3) !== was) e.push('kept once, then never moved');
    // the next seasons: the one before stays (its late runs), older ones leave
    st.elpTab.push(tab(1, OPEN + 30 * DAY, LAST));
    m.elpSeasonPriorNote(st, 2, OPEN + 33 * DAY);
    if (J(Object.keys(st.elp3.sp)) !== J(['1', '2'])) e.push('season 2: ' + J(Object.keys(st.elp3.sp)));
    st.elpTab = [];
    m.elpSeasonPriorNote(st, 3, OPEN + 66 * DAY);
    if (J(Object.keys(st.elp3.sp)) !== J(['2', '3']) || J(st.elp3.sp['3'].byFam) !== '{}') e.push('season 3 (no table of season 2): ' + J(st.elp3.sp));
    // a family with damaged lines, a family the table does not hold: their fixed priors
    const d = clone(LAST); d.duo = [14, 30, 30, 35, 39, 47, 57]; d.trio = [24, 29, 32]; delete d.quad;
    const s2 = st0([tab(0, OPEN - HR, d)]); m.elpSeasonPriorNote(s2, 1, OPEN);
    const p = m.elpSeasonPrior8(s2, 1);
    if (J(p) !== J({ solo: LAST.solo, duo: FIX.duo, trio: FIX.trio, quad: FIX.quad })) e.push('a damaged family: ' + J(p));
    // no version 8 table of the season before: the fixed priors, said so, and kept so
    const s3 = st0([tab(0, OPEN - HR, LAST, 7)]), l3 = m.elpSeasonPriorNote(s3, 1, OPEN);
    if (!/season 1 starts from the fixed priors \(no version 8 table of season 0 kept\): solo fixed/.test(l3 || '') || m.elpSeasonPrior8(s3, 1) !== FIX) e.push('no table: ' + l3);
    // nothing written
    for (const [nm, fn] of [['season 0', () => m.elpSeasonPriorNote(st0([tab(0, 1, LAST)]), 0, OPEN)]]) if (fn() !== null) e.push(nm);
    const bare = { hist: {}, elpTab: [tab(0, 1, LAST)] }; if (m.elpSeasonPriorNote(bare, 1, OPEN) !== null || 'elp3' in bare) e.push('no elp3 yet');
    // junk never throws (the first time this runs for real is the opening)
    try {
      for (const x of [null, undefined, {}, { elp3: 5 }, { elp3: {}, elpTab: 7 }, { elp3: { sp: 3 }, elpTab: [null, 4, {}, { season: 0, key: 'x' }] }, { elp3: { sp: [] }, elpTab: [{ season: 0, ms: 1, key: J([8]), byFam: 9 }] }, { elp3: { sp: { 1: { byFam: 4 } } } }]) { m.elpSeasonPriorNote(x, 1, OPEN); m.elpSeasonPrior8(x, 1); m.elpTableKey(x, 1); }
    } catch (x) { e.push('junk threw: ' + x.message); }
  });
  const s4 = st0([tab(0, OPEN - HR, LAST)]);
  if (off(m, () => m.elpSeasonPriorNote(s4, 1, OPEN)) !== null || 'sp' in s4.elp3) e.push('the switch off wrote');
  if (on(m, () => m.elpSeasonPriorNote(s4, 1, OPEN), 7) !== null || 'sp' in s4.elp3) e.push('version 7 published wrote');
  return e;
}

// ---- [2] the priors and the key ----
const keyBefore = (ver, pr) => J([ver, PP.ELP.GAP_UP, PP.ELP.GAP_DOWN, PP.ELP.STAKE_STEP, PP.ELP.SPREAD, pr, 20, 200, PP.ELP.TEAM_GAIN, PP.ELP.TEAM_GATE]);
function sKey(m) {
  const e = [], st = noted(m);
  on(m, () => {
    if (m.elpPriorPub() !== FIX || m.elpPriorPub(st, 0) !== FIX || m.elpPriorPub({}, 1) !== FIX || m.elpTableKey() !== keyBefore(8, FIX) || m.elpTableKey(st, 0) !== keyBefore(8, FIX)) e.push('season 0 / no entry is not the fixed object and the key of before');
    if (J(m.elpPriorPub(st, 1)) !== J(LAST) || m.elpTableKey(st, 1) !== keyBefore(8, LAST)) e.push('season 1: ' + J(m.elpPriorPub(st, 1)));
    const t = { elp3: st.elp3, elpTab: [] }; m.elpTabRecord(t, 1, 20261231, OPEN, {});
    if (m.tiercutDue(t, 1, 20261231) || !m.tiercutDue(t, 1, 20270101) || !m.tiercutDue(t, 2, 20261231)) e.push('due: the same day and season again, or not on the next');
    if (!off(m, () => m.tiercutDue(t, 1, 20261231))) e.push('the switch turned off: the table is not due again');
  });
  if (off(m, () => m.elpPriorPub(st, 1)) !== FIX || off(m, () => m.elpTableKey(st, 1)) !== keyBefore(8, FIX)) e.push('the switch off still reads the entry');
  if (on(m, () => J(m.elpPriorPub(st, 1)), 7) !== J(PP.ELP7.PRIOR) || on(m, () => J(m.elpPriorPub(st, 1)), 6) !== J(PP.ELP.PRIOR)) e.push('version 7 / 6 published');
  return e;
}

// ---- [3] the lines at an instant ----
function sLines(m) {
  const e = [], st = noted(m), NOWL = clone(LAST); NOWL.solo = [15, 30, 36, 43, 55, 80, 120];
  on(m, () => {
    const q = (s, t, f) => J(m.elpLinesAt8(st, f || 'solo', s, t));
    if (q(1, OPEN - DAY) !== J(LAST.solo) || q(1, OPEN + HR, 'duo') !== J(LAST.duo)) e.push('before the season\'s first table: ' + q(1, OPEN - DAY));
    if (m.elpTabAt8(st, 1, OPEN + HR, 'solo') !== null) e.push('the catch-up reads the starting lines as a table');
    st.elpTab.push(tab(1, OPEN + 2 * HR, NOWL));
    if (q(1, OPEN + HR) !== J(LAST.solo) || q(1, OPEN + 3 * HR) !== J(NOWL.solo)) e.push('a recorded table');
    if (q(0, OPEN + 3 * HR) !== J(LAST.solo) || q(0, 1) !== J(FIX.solo)) e.push('season 0 read in season 1: ' + q(0, 1));
    st.elpTab = [];   // TAB_DAYS on: every table of before gone
    if (q(1, OPEN + 20 * DAY) !== J(LAST.solo)) e.push('the tables gone: ' + q(1, OPEN + 20 * DAY));
  });
  if (off(m, () => J(m.elpLinesAt8(st, 'solo', 1, OPEN - DAY))) !== J(FIX.solo)) e.push('the switch off');
  return e;
}

// ---- [4] a client on its copy's fixed prior ----
const upRun = (m, st, p, id, depth, at, seed) => m.ratingHistUpsert(st, p, 'solo', 1, id, depth, at, 2, seed, { v7: true, quit: false, v8: true });
function sClient(m) {
  const e = [], st = noted(m), p = m.pid(H.SID(11)), seed = 9901;
  on(m, () => {
    const l8s = m.elpStartInputs8(st, 'solo', 1, null, 1, OPEN + HR, OPEN + 2 * HR).l8s;
    if (J(l8s[0]) !== J(LAST.solo) || !l8s.some((x) => J(x) === J(FIX.solo))) e.push('the starts: ' + J(l8s));
    const T24 = PP.elpTargetOfL8(FIX.solo[1] * 100, seed), T29 = PP.elpTargetOfL8(LAST.solo[1] * 100, seed);
    upRun(m, st, p, 700, T24, OPEN + HR, seed);
    const done = m.elpSettleAll(st, 1, OPEN + 3 * HR), x = done.find((d) => (d.runId >>> 0) === 700);
    if (!(T24 < T29) || !x || !x.pass || x.T !== T24) e.push('a first run ended at the fixed prior\'s target ' + T24 + ' (the season\'s: ' + T29 + '): ' + J(x));
  });
  return e;
}

// ---- [5] the blend ----
function sBlend(m) {
  const e = [], st = noted(m);
  const hid = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => ['p' + i, 3000 + 10 * i]));
  on(m, () => {
    const pr = m.elpPriorPub(st, 1).solo, at = (n) => m.elpLinesSkipBanned(hid(n), null, pr);
    const a20 = at(20), a110 = at(110), a200 = at(200), own = m.elpLinesSkipBanned(hid(110), null, [1, 2, 3, 4, 5, 6, 7]);
    if (J(a20.pass) !== J(LAST.solo) || a20.N !== 20) e.push('20 players: ' + J(a20));
    if (!(a110.w === 0.5) || Math.abs(a110.pass[6] - own.pass[6] - (LAST.solo[6] - 7) / 2) > 1) e.push('110 players: ' + J([a110, own]));
    if (a200.w !== 1 || J(a200.pass) !== J(m.elpLinesSkipBanned(hid(200), null, FIX.solo).pass)) e.push('200 players: ' + J(a200));
  });
  return e;
}

// ---- [6] a first-day placement ----
function seedOf(m, sw) {   // three placement runs on the season's first day -> his points
  const st = noted(m), p = m.pid(H.SID(12));
  return (sw ? on : off)(m, () => {
    [24, 25, 26].forEach((d, i) => upRun(m, st, p, 800 + i, d, OPEN + (1 + i) * HR, 9910 + i));

    m.elpTabRecord(st, 1, 20261231, OPEN, Object.fromEntries(FAMS.map((f) => [f, { N: 0, w: 0, pass: m.elpPriorPub(st, 1)[f].slice() }])));   // the opening run's table, as the lane records it
    m.elpSettleAll(st, 1, OPEN + 5 * HR);
    const c = st.hist[m.elpAllKey(p, 1)] || {};
    return { lp: c.placed ? c.lp : null, L: c.lv8 && c.lv8.solo ? c.lv8.solo.L : null, sets: ((c.lvs8 || {}).solo || []).map((x) => x.L) };
  });
}
function sSeed(m) {
  const e = [], a = seedOf(m, true), b = seedOf(m, false);
  const want = Math.max.apply(null, [a.L].concat(a.sets).map((L) => PP.elpLevelSeed8(L, LAST.solo, LAST.solo)));
  if (a.lp == null || a.lp !== want) e.push('seeded ' + a.lp + ', on the season\'s starting lines ' + want + ' (level ' + a.L + ')');
  if (!(b.lp > a.lp)) e.push('on the fixed priors ' + b.lp + ' is not higher than ' + a.lp);
  return e;
}

// ---- [7] the real job across the turn ----
const CARRIER = H.SID(777);
function boards() {
  const b = []; for (let i = 0; i < 50; i++) b.push({ id: 1000 + i, name: 'shard_' + i, entries: [] });
  return b.concat([[5, 'progress'], [6, 'rating'], [7, 'points'], [9, 'points_s1'], [8, 'cp_bank'], [34, 'endless_rating_all'], [35, 'endless_rating_all_s1'], [41, 'endless_tiercut']].map(([id, name]) => ({ id, name, entries: [] })),
    [{ id: 40, name: 'version_gate', entries: [{ steamID: CARRIER, score: v.RUSH_MIN_GATE }] }]);
}
function job(at, files, env, script) {
  const r = H.runCron(boards(), clone(files), Object.assign({ ELP_PUB_VER: '8', ELP_SEASON_PRIOR: '1', SEASON_NOW: new Date(at).toISOString() }, H.clockEnv((at - Date.now()) / 1000), env || {}), script || null, 'elp-season-prior');
  const p = H.setPosts(r, 41)[0], tc = p ? v.tiercutDecode(Number((/(?:^|&)score=(-?[0-9]+)/.exec(p.body) || [])[1]), H.postDetails(p.body)) : null;
  return { r, tc, solo: r.state.SOLO_FILE || {}, line: (r.out.split('\n').find((l) => /^endless points: season \d+ starts from/.test(l)) || '') };
}
const world0 = () => ({ SOLO_FILE: { runs: {}, wait: {}, ms: {}, held: {}, hist: {}, elpTab: [tab(0, OPEN - 36 * HR, LAST, 8, 20261230)], elp3: { at: OPEN - 30 * DAY, q432: { season: 0 }, o1015: { season: 0 }, q451: { season: 0 } } } });
const passOf = (tc) => Object.fromEntries(FAMS.map((f) => [f, tc && tc.byFam && tc.byFam[f] ? tc.byFam[f].pass : null]));
function sJob(script) {
  const e = [];
  // season 0: the same writes and the same state with the switch on and off
  const z1 = job(OPEN - 10 * HR, world0(), null, script), z0 = job(OPEN - 10 * HR, world0(), { ELP_SEASON_PRIOR: '' }, script);
  if (z1.r.code !== 0 || z0.r.code !== 0 || J(z1.r.posts) !== J(z0.r.posts) || H.rawUnclocked(z1.r.raw, OPEN - 10 * HR) !== H.rawUnclocked(z0.r.raw, OPEN - 10 * HR) || z1.line || 'sp' in (z1.solo.elp3 || {})) e.push('season 0 differs with the switch on: ' + J([z1.r.code, z0.r.code, z1.line]));
  // season 0's last table as season 1 will find it
  const w = world0(); w.SOLO_FILE.elpTab.push(tab(0, OPEN - 12 * HR, LAST, 8, 20261231));
  const held = job(OPEN + 5 * 60000, w, { SEASON_OPEN_HOLD: '1' }, script);
  if (held.r.code !== 0 || held.line || 'sp' in (held.solo.elp3 || {})) e.push('the opening held back: ' + held.line);
  const a = job(OPEN + 5 * 60000, w, null, script);
  if (a.r.code !== 0 || !/season 1 starts from the lines of season 0 as of 20261231: solo 14\/29\/34\/40\/52\/76\/109/.test(a.line)) e.push('the first run\'s line: ' + a.r.code + ' ' + a.line + a.r.out.slice(-300));
  if (!a.tc || a.tc.season !== 1 || J(passOf(a.tc)) !== J(LAST) || FAMS.some((f) => a.tc.byFam[f].N !== 0)) e.push('the table published: ' + J(a.tc));
  if (!a.solo.elp3 || !a.solo.elp3.sp || J(a.solo.elp3.sp['1'] && a.solo.elp3.sp['1'].byFam) !== J(LAST)) e.push('kept: ' + J(a.solo.elp3));
  // a placement settled by the opening run itself: the lines are kept before the pass settles, not after
  const placeAt = (env) => {
    const x = clone(w), p = v.pid(H.SID(13));
    [24, 25, 26].forEach((d, i) => v.ratingHistUpsert(x.SOLO_FILE, p, 'solo', 1, 900 + i, d, OPEN + (1 + i) * 60000, 2, 9920 + i, { v7: true, quit: false, v8: true }));
    const r = job(OPEN + 5 * 60000, x, env, script), c = ((r.solo.hist || {})[v.elpAllKey(p, 1)]) || {};
    return { code: r.r.code, lp: c.placed ? c.lp : null, Ls: [(c.lv8 && c.lv8.solo ? c.lv8.solo.L : 0)].concat(((c.lvs8 || {}).solo || []).map((y) => y.L)) };
  };
  const pOn = placeAt(null), pOff = placeAt({ ELP_SEASON_PRIOR: '' }), wantLp = Math.max.apply(null, pOn.Ls.map((L) => PP.elpLevelSeed8(L, LAST.solo, LAST.solo)));
  if (pOn.code !== 0 || pOff.code !== 0 || pOn.lp == null || pOn.lp !== wantLp || !(pOff.lp > pOn.lp)) e.push('a placement settled by the opening run: ' + J(pOn) + ', expected ' + wantLp + ', with the switch off ' + J(pOff));
  // the published row on the board from here on (the stub's boards start empty every run): only what the job decides to record counts
  const b = job(OPEN + 12 * 60000, a.r.state, null, script), tabsOf = (x) => (x.solo.elpTab || []).filter((t) => (t.season | 0) === 1);
  if (b.r.code !== 0 || b.line || tabsOf(b).length !== 1) e.push('the next run records again: ' + J([b.line, tabsOf(b).length]));
  const c = job(OPEN + DAY, b.r.state, null, script);
  if (c.r.code !== 0 || c.line || tabsOf(c).length !== 2 || J(passOf(c.tc)) !== J(LAST)) e.push('the next day: ' + J(passOf(c.tc)));
  const d = job(OPEN + 15 * DAY, c.r.state, null, script);
  if (d.r.code !== 0 || (d.solo.elpTab || []).some((t) => (t.season | 0) === 0) || J(passOf(d.tc)) !== J(LAST)) e.push('15 days on: ' + J(passOf(d.tc)));
  // without the switch the same opening publishes the fixed priors (the job of before)
  const o = job(OPEN + 5 * 60000, w, { ELP_SEASON_PRIOR: '' }, script);
  if (o.r.code !== 0 || o.line || J(passOf(o.tc)) !== J(FIX) || 'sp' in (o.solo.elp3 || {})) e.push('the switch off: ' + J(passOf(o.tc)));
  return e;
}

console.log('=== O1152: a season starts from the lines the season before ended on ===');
const CASES = [['[1] the note: the newest version 8 table of the season before, kept once; damaged / missing = fixed; off = nothing; junk never throws', sNote],
  ['[2] the priors and the key: season 0 / no entry / off = the object and the key of before, byte for byte; season 1 its own', sKey],
  ['[3] the version 8 lines: before the season\'s first table and after the tables kept = the starting lines; the catch-up\'s table still null', sLines],
  ['[4] a client on its copy\'s fixed prior: that line stays among the starts, a first run ended at its target is a pass', sClient],
  ['[5] the blend: 20 players the starting lines alone, 110 half way, 200 the players\' own', sBlend],
  ['[6] a first-day placement is seeded on the season\'s starting lines, lower than on the fixed priors', sSeed]];
for (const [label, fn] of CASES) { const e = fn(v); T(label, e.length === 0, e.join(' | ')); }
{ const a = seedOf(v, true), b = seedOf(v, false); console.log('        (a level ' + (a.L / 100) + ' player placed on the first day: ' + a.lp + ' points, on the fixed priors ' + b.lp + ')'); }
{ const e = sJob(null); T('[7] the real job across the turn: season 0 alike on / off; held back = nothing; the first run keeps and publishes the lines; nothing twice; the same 15 days on', e.length === 0, e.join(' | ')); }

// ---- [8] wiring ----
{
  const SRC = H.SRC, WF = fs.readFileSync(path.join(H.ROOT, '.github', 'workflows', 'validate.yml'), 'utf8');
  T('[8] the note comes after elp3 is there and before the pass settles or records; its run is a change to save; elp3 is in the lane\'s snapshot',
    /if \(!st\.elp3\) \{[\s\S]{0,900}elpSeasonPriorNote\(st, seasonId, nowMs\); if \(line\) \{ stamped = true;[\s\S]*const done = elpSettleAll\(st, seasonId, nowMs\);/.test(SRC)
    && /keep = JSON\.stringify\(\[st\.hist \|\| \{\}, [^\n]*st\.elp3 === undefined \? null : st\.elp3\]\)/.test(SRC));
  T('[8] the day\'s lines blend from the season\'s priors', /elpLinesSkipBanned\(elpHiddensOf\(st, fam, seasonId\), bans, elpPriorPub\(st, seasonId\)\[fam\]\)/.test(SRC));
  T('[8] the workflow turns it on by a literal (no secret: the standby layers copy it)', /\n {10}ELP_SEASON_PRIOR: '1'\n/.test(WF) && !/secrets\.ELP_SEASON_PRIOR/.test(WF) && H.RUN_STEP_VARS.indexOf('ELP_SEASON_PRIOR') >= 0);
  T('[8] without the variable it is off (the other channels, every test)', v.RATING.SEASON_PRIOR === false);
}

// ---- [M] mutations ----
console.log('--- mutations (each must turn its check red) ---');
function mutant(pairs) {
  let m = fs.readFileSync(H.VALIDATE, 'utf8');
  for (const [good, badS] of pairs) { if (m.split(good).length !== 2) throw new Error('mutation anchor missing: ' + good.slice(0, 80)); m = m.split(good).join(badS); }
  m = m.replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/__dirname/g, J(ROOT));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elp-season-prior-mut-')), p = path.join(dir, 'validate.js');
  fs.writeFileSync(p, m);
  return { path: p, mod: () => require(p), done: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} } };
}
function caught(label, pairs, fn, real) {
  let m = null, r = false, why = '';
  try { m = mutant(pairs); const e = real ? fn(m.path) : fn(m.mod()); r = e.length > 0; why = e[0] || ''; }
  catch (e) { r = false; why = e.message; }
  finally { if (m) m.done(); }
  T('[M] ' + label, r, why);
}
const FALL = 'return (Array.isArray(p) && p.length === LP_SEG.length) ? p : elpSeasonPrior8(st, s)[fam];', FALL0 = 'return (Array.isArray(p) && p.length === LP_SEG.length) ? p : pointsPlan.ELP8.PRIOR[fam];';
caught('the fallback of the version 8 lines left on the fixed prior: a first-day placement is as high as before', [[FALL, FALL0]], sSeed);
caught('... and the instants before the season\'s first table', [[FALL, FALL0]], sLines);
caught('the published priors left fixed: the opening\'s table', [['return RATING.PUB_VER >= 8 ? elpSeasonPrior8(st, s) :', 'return RATING.PUB_VER >= 8 ? pointsPlan.ELP8.PRIOR :']], sJob, true);
caught('the key left without the season (a table is not due when the lines change)', [['function elpTableKey(st, s) { return JSON.stringify([RATING.PUB_VER, ELP.GAP_UP, ELP.GAP_DOWN, ELP.STAKE_STEP, ELP.SPREAD, elpPriorPub(st, s),', 'function elpTableKey(st, s) { return JSON.stringify([RATING.PUB_VER, ELP.GAP_UP, ELP.GAP_DOWN, ELP.STAKE_STEP, ELP.SPREAD, elpPriorPub(),']], sKey);
caught('kept again on every run', [["  if (sp[String(s | 0)]) return null;\n", '']], sNote);
caught('the newest table of any season', [['(x.season | 0) === (s | 0) - 1 && elpTabVer(x) >= 8 &&', 'elpTabVer(x) >= 8 &&']], sNote);
caught('a version 7 table read', [['(x.season | 0) === (s | 0) - 1 && elpTabVer(x) >= 8 &&', '(x.season | 0) === (s | 0) - 1 &&']], sNote);
caught('damaged lines taken as they are', [['const elpStartLinesOk = (p) => Array.isArray(p) && p.length === LP_SEG.length && p.every((x, i) => Number.isInteger(x) && x >= 1 && (i === 0 || x > p[i - 1]));', 'const elpStartLinesOk = (p) => Array.isArray(p);']], sNote);
caught('the client\'s fixed prior left out of the starts', [["elpCandidateTabs8(st, s, at, nowMs).map((tb) => tb[fam]), [pointsPlan.ELP8.PRIOR[fam]]));", "elpCandidateTabs8(st, s, at, nowMs).map((tb) => tb[fam]), []));"]], sClient);
caught('the catch-up reads the starting lines as a table of last season\'s players', [['return (b && Array.isArray(b.pass) && b.pass.length === LP_SEG.length) ? { pass: b.pass, n: b.N | 0 } : null;', 'return (b && Array.isArray(b.pass) && b.pass.length === LP_SEG.length) ? { pass: b.pass, n: b.N | 0 } : { pass: elpSeasonPrior8(st, s)[fam], n: 824 };']], sLines);
caught('the note not called by the lane', [['{ const line = elpSeasonPriorNote(st, seasonId, nowMs); if (line) { stamped = true; console.log(line); } }', '']], sJob, true);
caught('the lines kept after the pass settled: the opening run places on the fixed priors', [['    { const line = elpSeasonPriorNote(st, seasonId, nowMs); if (line) { stamped = true; console.log(line); } }\n', ''],
  ['    const done = elpSettleAll(st, seasonId, nowMs);\n', '    const done = elpSettleAll(st, seasonId, nowMs);\n    { const line = elpSeasonPriorNote(st, seasonId, nowMs); if (line) { stamped = true; console.log(line); } }\n']], (p) => sJob(p).filter((x) => /settled by the opening run/.test(x)), true);
caught('on without the switch', [["SEASON_PRIOR: String(process.env.ELP_SEASON_PRIOR || '') === '1',", 'SEASON_PRIOR: true,']], sJob, true);

console.log(failN ? 'ELP-SEASON-PRIOR: ' + failN + ' FAIL' : 'ELP-SEASON-PRIOR: ALL PASS');
process.exit(failN ? 1 : 0);
