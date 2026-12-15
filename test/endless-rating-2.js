'use strict';
// ============================================================
// endless-rating-2.js - the second half of test/endless-rating.js (what it tests and why: the header there): the end of the O825
//   review round and the cloud audits after it. Shared helpers: test/lib/endless-rating-kit.js.
// ============================================================
//  [16] the review round: the frozen team level never depends on the walk (the fuzz over key orders: test/endless-rating.js; the member reading looks at the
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
// Usage: node test/endless-rating-2.js
// ============================================================
const fs = require('fs'), path = require('path'), os = require('os');
const { v, attest, PP, bad, T, eq, R, ELP, F, SUS, SOLO, SID, P, H, DAY, SRC, runCron, BOARD, world, postsTo,
  field, mutantOf, redBy, LN, MIN, canon, soloPlaced, done } = require('./lib/endless-rating-kit.js');

// ---- [16] the review round, from the one walk on (the fuzz over key orders and its mutation: test/endless-rating.js) ----
console.log('-- [16] O825 review round --');
{
  const now = 100 * DAY;
  // O942 (second opinion 2026-11-21 night): the pass walks every player's runs in ONE order by first seen (a version 7 team run needs
  //   its members' earlier runs settled before its line freezes). Version 6 reads the pass context only, so the walk must not move it:
  //   the T7 worlds settled by the one walk and by the walk player by player (the code before O942) end byte for byte the same. (T7,
  //   in test/endless-rating.js, cannot show it any more: the key order now only breaks first-seen ties.)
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

done('endless-rating-2');
