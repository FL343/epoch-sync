'use strict';
// ============================================================
// cup-rules.js - O1242 Gold Rush Cup rules (user 12-07, companion KNIFE_O1242_CUP_RULES_PLAN): team threshold 10, a 4th place,
//   the permanent record board (endless_cup_hall), carry of a short family, editions counted by the weeks that awarded
// ============================================================
//   [1] constants: two switches (V2_FROM / CARRY_FROM), thresholds by week, the record magic is free, the record board's names
//   [2] verdict: the 4th place goes to p4 (never pod); ties; pod unchanged by it; the honor marks never hold a place 4
//   [3] editions: clock before the carry week, counted after; cup.cf written only by a run in that week (tripwire 9b); cupCatchUp
//       (start, a late push, weeks an older job settled, a chain past them)
//   [4] record rows: encode / decode / 60 cap / order / hash; add / drop / plan (set, delete, owed)
//   [5] carry helpers: merge (best per account, convicted runs out), copies owed, chain steps (close / start / move on / start over)
//   [6] carrier tail: 14 cells before CARRY_FROM, 16 after; a 0.7.11 decoder (copied below) reads the 16-cell row unchanged
//   [7] revoke: a 4th place -> r4 (not rv), the record loses that week + family only, not re-awarded
//   [8] e2e (real main(), production names): week V2_FROM - 1 settles by the old rules byte for byte (14 teams short, no p4, no
//       title); week V2_FROM: 10 teams held / 9 not, a 4th place, honor rows places 1-3 only, record rows, carrier tail
//   [9] e2e (test twins + knobs, a world carried across runs): a short week carries into the next, the next is held on the merged
//       rows, the edition counts only weeks that awarded, all four short keeps the edition, copies (KeepBest), a copy that never
//       landed changes no verdict, one run settles two weeks, a convicted run left out, record rows written once / not again /
//       a revoked title rewrites the row / an emptied record deletes it / a banned account waits / an unread ban board waits,
//       an older job's week caught up
//   [9b] CARRY_FROM out of reach leaves nothing in the state; moved to a real week, the rule starts (companion plan tripwire 9b)
//   [9c] the ban board unreadable: record rows wait, warned + run summary; 24 h on they go out; read again: cleared (tripwire 9c)
//   [9d] a seedcap conviction through the real correction path of main(): rows deleted on a chain week beyond CHECK_BACK, the run
//       left out of the chain, rv / r4, the titles dropped and their record rows deleted the same run (+ 2 mutants)
//   [9e] a winner of two new-rule editions in a row: his honor row written over (never deleted after), his record rewritten once
//   ([9f] and [9i] run the job before this push -- the whole job of the branch base, its own modules too: test/lib/old-job.js,
//   bundle test/fixtures/cup-o1242-old-job.b64.txt, unpacked into a temp dir -- in pretest or with CUP_ROLLBACK_TEST=1
//   only -- red there when it is missing; never in the reconcile job, whose test step gates settlement. Retire both and the fixture on
//   2027-01-31, by a commit; nothing turns red by itself on that day.)
//   [9f] rollback: the job before O1242 on the new state (every new key fed to it) -- exits 0, no place 4 on the honor board, the
//       new keys kept -- then the new job again catches up the week it settled
//   [9g] landing late (the old job already settled week V2_FROM): that week stays as settled -- no 4th place, no title, no edition
//       recount; the carry rule and the titles start with the next settle
//   [9h] three short weeks in a row (the chain starts over each week, nothing lost; a lost copy keeps the older week); result 27
//       on a copy (never owed again, the chain still starts over) and on a record row (held a day, then retried) (+ 3 mutants)
//   [9i] old and new side by side on a world with cup boards: the week before V2_FROM alike; every difference of week V2_FROM
//       listed (duo 10 teams held, its 6 honor rows, the 4th places, the edition count, the record rows, the carrier threshold + tail)
//   [9j] a carried best is never written lower by the week write: the carried rows laid over this week's board read (+ mutant)
//   [9m] the week that holds a season turn takes the runs of both seasons, solo and team lane; every other week is as before (+ mutants)
//   [9l] a lower weekly best that waited (the week board not read when it settled) never goes over this job's own higher write when the
//       next quiet run reads a copy behind that write (+ mutant)
//   [9k] the record board read back and checked: a missing row / title completed, an extra revoked title rewritten, an unknown
//       title left alone (warned), a lost memory washes nothing, a row on the shadow board (unban not finished) waits, a revoked
//       row deleted; units for a short read / an empty memory (+ 3 mutants)
//   [10] the written state holds pids only (Q392) + source pins
//   [11] mutation self-checks over main()
// Usage: node test/cup-rules.js
// ============================================================
const fs = require('fs'), path = require('path'), os = require('os');
const S = require('./lib/settle-stub.js');
for (const k of S.SCRUB) delete process.env[k];
process.env.RULES_CFG_FILE = require('path').join(require('os').tmpdir(), 'no-rules-cfg-' + process.pid, 'rules-cfg.json');   // O1247: never the live remote numbers (data), also when this file is run directly
process.env.STATE_SALT = 's';
const v = require(path.join(__dirname, '..', 'validate.js'));

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const eq = (label, got, exp) => { const a = JSON.stringify(got), b = JSON.stringify(exp); if (a === b) ok(label + ' = ' + a); else bad(label + ' = ' + a + ' (EXPECT ' + b + ')'); };
const C = v.CUP, SID = S.SID;
const WEEK_MS = 7 * 86400000;
const wkAdd = (w, k) => v.cupWeekId(v.cupWeekStart(w) + k * WEEK_MS);
const midweek = (w) => new Date(v.cupWeekStart(w) + 2.5 * 86400000).toISOString();
const team = (sids, score) => [score | 0, 0].concat(v.teamBlock(sids));

// ---- [1] constants ----
console.log('-- [1] constants --');
{
  eq('[1] thresholds: solo 40, teams 10 from V2_FROM (user 12-07 Q6), 15 before', [C.THR_SOLO, C.THR_TEAM, C.THR_TEAM_V1], [40, 10, 15]);
  eq('[1] cupThrFor: the week before V2_FROM 15 teams, V2_FROM 10, later 10', [v.cupThrFor(wkAdd(C.V2_FROM, -1)).team, v.cupThrFor(C.V2_FROM).team, v.cupThrFor(wkAdd(C.V2_FROM, 5)).team, v.cupThrFor(C.V2_FROM).solo, v.cupThrFor(C.V2_FROM).podium], [15, 10, 10, 40, 3]);
  T('[1] CARRY_FROM >= V2_FROM, both ISO weeks after edition 1', C.CARRY_FROM >= C.V2_FROM && v.cupEdition(C.V2_FROM) > 1 && v.cupWeekId(v.cupWeekStart(C.V2_FROM)) === C.V2_FROM && v.cupWeekId(v.cupWeekStart(C.CARRY_FROM)) === C.CARRY_FROM);
  eq('[1] titles for places 1-4; the weekly mark stays 1-3', [C.TITLE_PLACES, C.PODIUM], [4, 3]);
  const SRC = fs.readFileSync(path.join(__dirname, '..', 'validate.js'), 'utf8');
  const magics = new Set((SRC.match(/_MAGIC\s*[:=]\s*0x[0-9A-Fa-f]{2}\b/g) || []).map((m) => m.replace(/.*0x/, '0x').toUpperCase()));
  const uses = (SRC.match(/0xF1\b/gi) || []).length;
  T('[1] record magic 0xF1 (companion plan section 4.5 D), version 1, 60 titles a row; 0xF1 appears only as HALL_MAGIC in validate.js', C.HALL_MAGIC === 0xF1 && C.HALL_VER === 1 && C.HALL_MAX === 60 && uses === 1 && magics.has('0XF1'), 'uses ' + uses);
  T('[1] HALL_MAGIC / HALL_MAX / HALL_VER written in that order in one run of text (the companion persist registry reads HALL_MAGIC:0xF1,HALL_MAX:n,HALL_VER:n)', /HALL_MAGIC:0xF1,HALL_MAX:\d+,HALL_VER:1\b/.test(SRC.replace(/[ \t]/g, '')));
  eq('[1] record board names: production endless_cup_hall; with the cup test twin the default is the test twin', [v.ENDLESS_CUP_HALL_LB, /\(\/_test\$\/\.test\(ENDLESS_CUP_LB\) \? 'endless_cup_hall_test' : 'endless_cup_hall'\)/.test(SRC)], ['endless_cup_hall', true]);
  T('[1] the threshold / week knobs work only with all three cup boards on their test twins', /if \(\/_test\$\/\.test\(ENDLESS_CUP_LB\) && \/_test\$\/\.test\(ENDLESS_CUP_HONOR_LB\) && \/_test\$\/\.test\(ENDLESS_CUP_HALL_LB\)\) \{/.test(SRC) && /if \(process\.env\.CUP_V2_FROM\) CUP\.V2_FROM = /.test(SRC));
}

// ---- [2] verdict with a 4th place ----
console.log('-- [2] verdict: the 4th place --');
const soloRows = (n, scoreOf, base) => Array.from({ length: n }, (_, i) => ({ sid: SID((base || 100) + i), score: scoreOf ? scoreOf(i) : 1000 - i }));
const thrV2 = v.cupThrFor(C.V2_FROM);
{
  const rows = { 1: soloRows(C.THR_SOLO) };
  const a = v.cupVerdict(rows, thrV2, null, C.TITLE_PLACES), b = v.cupVerdict(rows, thrV2, null);
  eq('[2] 4th place in p4, places 1-3 in pod', [a.pod[1].map((e) => [e[0], e[2]]), a.p4[1].map((e) => [e[0], e[2]])], [[[1, [SID(100)]], [2, [SID(101)]], [3, [SID(102)]]], [[4, [SID(103)]]]]);
  T('[2] pod is the same with or without the 4th place; without it there is no p4 key', JSON.stringify(a.pod) === JSON.stringify(b.pod) && !('p4' in b) && JSON.stringify(a.n) === JSON.stringify(b.n) && JSON.stringify(a.h) === JSON.stringify(b.h));
  const tie3 = v.cupVerdict({ 1: soloRows(C.THR_SOLO, (i) => (i === 0 ? 900 : i === 1 ? 800 : i < 4 ? 700 : 600 - i)) }, thrV2, null, 4);
  eq('[2] tie for third (1, 2, 3, 3): no 4th place (the next place is 5)', [tie3.pod[1].map((e) => e[0]), tie3.p4[1]], [[1, 2, 3, 3], []]);
  const tie2 = v.cupVerdict({ 1: soloRows(C.THR_SOLO, (i) => (i === 0 ? 990 : i < 3 ? 900 : 800 - i)) }, thrV2, null, 4);
  eq('[2] (1, 2, 2, 4): the 4th place is the next row', [tie2.pod[1].map((e) => e[0]), tie2.p4[1].map((e) => [e[0], e[2]])], [[1, 2, 2], [[4, [SID(103)]]]]);
  const tie4 = v.cupVerdict({ 1: soloRows(C.THR_SOLO, (i) => (i < 3 ? 990 - i : i < 5 ? 500 : 400 - i)) }, thrV2, null, 4);
  eq('[2] a tie for 4th: both are 4th', tie4.p4[1].map((e) => e[0]), [4, 4]);
  const banned = v.cupVerdict(rows, thrV2, new Set([SID(101)]), 4);
  eq('[2] a fully banned 2nd: everyone below moves up, the old 5th is 4th', [banned.pod[1].map((e) => e[2][0]), banned.p4[1].map((e) => e[2][0])], [[SID(100), SID(102), SID(103)], [SID(104)]]);
  const marks = v.cupMarksOf(a, []);
  T('[2] the honor marks of a verdict with a 4th place hold places 1-3 only (a 0.7.11 client draws a 4 as a third)', Object.values(marks).every((m) => m.every((x) => x.place >= 1 && x.place <= 3)) && !marks[SID(103)]);
  const pv = v.cupPidVerdict(a);
  T('[2] cupPidVerdict turns the 4th place\'s ids into pids too', pv.p4[1][0][2][0] === v.pid(SID(103)) && pv.pod[1][0][2][0] === v.pid(SID(100)));
  const short = v.cupVerdict({ 2: [{ sid: SID(1), score: 5, det: team([SID(1), SID(2)], 5) }] }, thrV2, null, 4);
  T('[2] a family short of its threshold: no pod, no p4 entry', !short.pod[2] && !short.p4[2] && short.h[1] === 0);
}

// ---- [3] editions ----
console.log('-- [3] editions --');
{
  const CF = C.CARRY_FROM;
  const cup = { s: wkAdd(CF, 1), cf: CF, w: { [wkAdd(CF, -1)]: { h: [1, 0, 0, 0] }, [CF]: { h: [0, 0, 0, 0], ed: 0 }, [wkAdd(CF, 1)]: { h: [0, 1, 0, 0], ed: 7 } } };
  eq('[3] before the carry week the clock; from it on the stored count (0 = no edition)', [v.cupEditionOfWeek(cup, wkAdd(CF, -1)), v.cupEditionOfWeek(cup, CF), v.cupEditionOfWeek(cup, wkAdd(CF, 1)), v.cupEditionOfWeek(cup, wkAdd(CF, 9))], [v.cupEdition(wkAdd(CF, -1)), 0, 7, 0]);
  // the week the carry rule really starts: written into the state only by a run whose week has reached it (tripwire 9b)
  const c0 = { s: wkAdd(CF, -2), w: {} };
  eq('[3] a run before the carry week: nothing written (no cf, no ed); the week follows the constant', [v.cupCatchUp(c0, wkAdd(CF, -1)), 'cf' in c0, 'ed' in c0, v.cupCarryFrom(c0)], [[], false, false, CF]);
  const c1 = { s: wkAdd(CF, -1), w: {} };
  const log1 = v.cupCatchUp(c1, CF);
  T('[3] the first run in the carry week: cf = CARRY_FROM written, the count starts at the clock edition of the week before', c1.cf === CF && c1.ed === v.cupEdition(CF) - 1 && log1.length === 2 && v.cupCatchUp(c1, wkAdd(CF, 1)).length === 0, JSON.stringify(log1));
  const cl = { s: wkAdd(CF, 1), w: { [CF]: { h: [1, 0, 0, 0] }, [wkAdd(CF, 1)]: { h: [0, 1, 0, 0] } } };
  v.cupCatchUp(cl, wkAdd(CF, 2));
  T('[3] pushed after an older job settled the carry week and the next: the rule starts with the next week to settle; those two stay clock editions', cl.cf === wkAdd(CF, 2) && cl.ed === v.cupEdition(wkAdd(CF, 2)) - 1 && !('ed' in cl.w[CF]) && v.cupEditionOfWeek(cl, wkAdd(CF, 1)) === v.cupEdition(wkAdd(CF, 1)), JSON.stringify(cl));
  const cx = { s: wkAdd(CF, -1), w: {} };
  T('[3] CARRY_FROM out of reach (the fallback): many runs write nothing; moved to a real week, the next run in it starts the rule', (() => { const c0f = C.CARRY_FROM; try { C.CARRY_FROM = 209901; for (let k = 0; k < 5; k++) v.cupCatchUp(cx, wkAdd(CF, k)); const none = !('cf' in cx) && !('ed' in cx); C.CARRY_FROM = wkAdd(CF, 3); v.cupCatchUp(cx, wkAdd(CF, 2)); const still = !('cf' in cx); v.cupCatchUp(cx, wkAdd(CF, 3)); return none && still && cx.cf === wkAdd(CF, 3); } finally { C.CARRY_FROM = c0f; } })(), JSON.stringify(cx));
  // rollback: weeks >= cf that an older job settled
  const c2 = { s: wkAdd(CF, 2), cf: CF, ed: v.cupEdition(CF) - 1, w: { [CF]: { h: [1, 0, 0, 0] }, [wkAdd(CF, 1)]: { h: [0, 0, 0, 0] }, [wkAdd(CF, 2)]: { h: [0, 0, 1, 0] } }, cy: { 2: { to: CF, from: [wkAdd(CF, -1)], x: [], next: 0 }, 4: { to: wkAdd(CF, 1), from: [CF], x: [['p', 5]], next: 0 } } };
  v.cupCatchUp(c2, wkAdd(CF, 3));
  eq('[3] rollback: weeks past cf an older job settled get their editions from the held bits (awarded / none / awarded)', [c2.w[CF].ed, c2.w[wkAdd(CF, 1)].ed, c2.w[wkAdd(CF, 2)].ed, c2.ed], [v.cupEdition(CF), 0, v.cupEdition(CF) + 1, v.cupEdition(CF) + 1]);
  eq('[3] an open chain into those weeks: duo moves on past them (never held), its x kept; quad likewise', [c2.cy[2] && c2.cy[2].to, c2.cy[2] && c2.cy[2].from, c2.cy[4] && c2.cy[4].to, c2.cy[4] && c2.cy[4].x], [wkAdd(CF, 3), [wkAdd(CF, -1), CF, wkAdd(CF, 1), wkAdd(CF, 2)], wkAdd(CF, 3), [['p', 5]]]);
  const c3 = { s: wkAdd(CF, 1), cf: CF, ed: 4, w: { [CF]: { h: [0, 0, 0, 0], ed: 0 }, [wkAdd(CF, 1)]: { h: [0, 0, 1, 0] } }, cy: { 3: { to: CF, from: [wkAdd(CF, -1)], x: [], next: 0 } } };
  v.cupCatchUp(c3, wkAdd(CF, 2));
  T('[3] a chain whose family awarded in a week an older job settled closes there (cc, copies still owed)', !(c3.cy || {})[3] && c3.cc && c3.cc.length === 1 && c3.cc[0].pc === 3 && c3.cc[0].to === wkAdd(CF, 1) && c3.cc[0].from.join() === [wkAdd(CF, -1), CF].join(), JSON.stringify(c3));
}

// ---- [4] record rows ----
console.log('-- [4] record rows --');
{
  const enc = v.cupHallEncode([[5, 2, 3, 202651], [7, 1, 1, 202653], [6, 1, 4, 202652], [5, 1, 1, 202651], [7, 3, 1, 202653]]);
  eq('[4] encode: best place first, then newest edition, then family; score = titles held', [enc.score, enc.details.slice(0, 2), enc.details.slice(2).map((x) => [x >>> 8, (x >>> 4) & 15, x & 15])],
    [5, [C.HALL_MAGIC | (C.HALL_VER << 8), 5], [[7, 1, 1], [7, 3, 1], [5, 1, 1], [5, 2, 3], [6, 1, 4]]]);
  eq('[4] decode round-trips', v.cupHallDecode(enc.score, enc.details), { total: 5, entries: [{ ed: 7, pc: 1, place: 1 }, { ed: 7, pc: 3, place: 1 }, { ed: 5, pc: 1, place: 1 }, { ed: 5, pc: 2, place: 3 }, { ed: 6, pc: 1, place: 4 }] });
  T('[4] decode rejects another magic / version 0 / a short row; skips a bad entry', v.cupHallDecode(1, [0xD6 | 256, 0]) === null && v.cupHallDecode(1, [0xD3, 0]) === null && v.cupHallDecode(1, [C.HALL_MAGIC | 256, 3, 1]) === null && v.cupHallDecode(1, [C.HALL_MAGIC | 256, 2, (3 << 8) | (5 << 4) | 1, (3 << 8) | (1 << 4) | 2]).entries.length === 1);
  const many = []; for (let e = 1; e <= 70; e++) many.push([e, 1, e % 4 + 1, 202600 + e]);
  const encM = v.cupHallEncode(many), top = v.cupHallDecode(encM.score, encM.details).entries;
  T('[4] 70 titles: the row holds 60 (score 70), the 10 left off are the lowest place\'s oldest (user 12-07 Q3)', encM.score === 70 && top.length === 60 && encM.details.length === 62 && top.filter((e) => e.place === 4).length === many.filter((e) => e[2] === 4).length - 10 && Math.min(...top.filter((e) => e.place === 4).map((e) => e.ed)) > Math.max(...many.filter((e) => e[2] === 4).map((e) => e[0]).sort((a, b) => a - b).slice(0, 10)));
  const many61 = many.slice(0, 61), many62 = many61.concat([[1, 4, 4, 202500]]), e61 = v.cupHallEncode(many61), e62 = v.cupHallEncode(many62);
  T('[4] hash covers the score: a 62nd title that sorts past the 60 written leaves the details as they were, the score moves, the hash moves (the row is written again)', JSON.stringify(e61.details) === JSON.stringify(e62.details) && e61.score === 61 && e62.score === 62 && v.cupHallHash(e61) !== v.cupHallHash(e62));
  T('[4] encode takes { ed, pc, place } objects too (the companion vectors) and gives the same row', JSON.stringify(v.cupHallEncode([{ ed: 5, pc: 2, place: 3 }, { ed: 7, pc: 1, place: 1 }])) === JSON.stringify(v.cupHallEncode([[5, 2, 3, 1], [7, 1, 1, 2]])));
  T('[4] hash: same titles in any order = same hash; another title = another hash', v.cupHallHash(v.cupHallEncode([[5, 1, 1, 1], [6, 2, 2, 2]])) === v.cupHallHash(v.cupHallEncode([[6, 2, 2, 2], [5, 1, 1, 1]])) && v.cupHallHash(v.cupHallEncode([[5, 1, 1, 1]])) !== v.cupHallHash(v.cupHallEncode([[5, 1, 2, 1]])));
  // add / drop
  const W = C.V2_FROM, p = (n) => v.pid(SID(n));
  const cup = { s: W, ed: 4, w: { [W]: { n: [40, 10, 0, 0], h: [1, 1, 0, 0], pod: { 1: [[1, 9, [p(1)]], [2, 8, [p(2)]], [3, 7, [p(3)]]], 2: [[1, 6, [p(1), p(5)]]] }, p4: { 1: [[4, 6, [p(4)]]], 2: [] } }, [wkAdd(W, -1)]: { h: [1, 0, 0, 0], pod: { 1: [[1, 9, [p(9)]]] } } } };
  if (W >= C.CARRY_FROM) { cup.cf = C.CARRY_FROM; cup.w[W].ed = 9; }
  const edW = v.cupEditionOfWeek(cup, W);
  eq('[4] add: places 1-4 of every awarding family, a pid twice in two families = two titles', [v.cupHallAdd(cup, W), cup.hall[p(1)], cup.hall[p(4)]], [6, [[edW, 1, 1, W], [edW, 2, 1, W]], [[edW, 1, 4, W]]]);
  const cupB = { s: W, ed: 4, w: { [W]: { h: [0, 1, 0, 0], pod: { 2: [[1, 9, [p(60), p(61)]], [2, 8, [p(62), p(63)]], [3, 7, [p(60), p(64)]]] }, p4: { 2: [[4, 6, [p(62), p(65)]]] } } } };
  if (W >= C.CARRY_FROM) { cupB.cf = C.CARRY_FROM; cupB.w[W].ed = 9; }
  v.cupHallAdd(cupB, W);
  eq('[4] one title per edition and family: a player on two podium teams of the family keeps the better place (1st over 3rd, 2nd over 4th)', [cupB.hall[p(60)].map((e) => e[2]), cupB.hall[p(62)].map((e) => e[2]), cupB.hall[p(64)].map((e) => e[2]), cupB.hall[p(65)].map((e) => e[2])], [[1], [2], [3], [4]]);
  eq('[4] add again: nothing new; a week before V2_FROM adds nothing (user 12-07 Q4: no backfill)', [v.cupHallAdd(cup, W), v.cupHallAdd(cup, wkAdd(W, -1)), !!cup.hall[p(9)]], [0, 0, false]);
  cup.hallw = { [p(1)]: 'x' };
  T('[4] drop: only that week + family; a written record left empty stays (its row must go); an unwritten empty one leaves', v.cupHallDrop(cup, W, 2, p(1)) && cup.hall[p(1)].length === 1 && v.cupHallDrop(cup, W, 1, p(1)) && Array.isArray(cup.hall[p(1)]) && !cup.hall[p(1)].length && v.cupHallDrop(cup, W, 1, p(4)) && !(p(4) in cup.hall) && !v.cupHallDrop(cup, W, 1, p(4)));
  const plan = v.cupHallPlan(cup, new Set([p(2)]));
  eq('[4] plan: the emptied written record -> delete, the banned 2nd -> owed, the others -> set', [plan.ops.filter((o) => o.op === 'del').map((o) => o.pid), plan.owed, plan.ops.filter((o) => o.op === 'set').map((o) => o.pid).sort()], [[p(1)], [p(2)], [p(3), p(5)].sort()]);
  for (const o of plan.ops) if (o.op === 'set') cup.hallw[o.pid] = o.hash;
  eq('[4] plan after the writes: nothing but the delete and the owed one', [v.cupHallPlan(cup, new Set([p(2)])).ops.map((o) => o.op), v.cupHallPlan(cup, new Set([p(2)])).owed], [['del'], [p(2)]]);
}

// ---- [5] carry helpers ----
console.log('-- [5] carry helpers --');
{
  const r = (n, s) => ({ sid: SID(n), score: s, det: [s, 0] });
  eq('[5] merge: best row per account across boards', v.cupMergeRows([[r(1, 5), r(2, 9)], [r(1, 7), r(3, 1)]]).map((x) => [x.sid, x.score]).sort(), [[SID(1), 7], [SID(2), 9], [SID(3), 1]]);
  eq('[5] merge: a convicted run (pid, score) is left out; his other row stays', v.cupMergeRows([[r(1, 5), r(2, 9)], [r(1, 7)]], [[v.pid(SID(1)), 7]]).map((x) => [x.sid, x.score]).sort(), [[SID(1), 5], [SID(2), 9]]);
  eq('[5] copies owed: missing or lower on the target', v.cupCarryNeed([r(1, 5), r(2, 9), r(3, 4)], [r(1, 5), r(2, 3)]).map((x) => x.sid), [SID(2), SID(3)]);
  const W = C.CARRY_FROM;
  eq('[5] short, no chain, rows on the board: a chain into the next week from this week', v.cupChainStep(null, W, false, [r(1, 5)], null), { open: { to: wkAdd(W, 1), from: [W], x: [], next: 0 }, closed: null });
  eq('[5] short, no chain, an empty board: no chain', v.cupChainStep(null, W, false, null, null), { open: null, closed: null });
  const cy = { to: W, from: [wkAdd(W, -1)], x: [['q', 3]], next: 9 };
  eq('[5] held with a chain into it: the chain closes (copies owed onto this week\'s board)', v.cupChainStep(cy, W, true, [r(1, 5)], [r(2, 6)]), { open: null, closed: { to: W, from: [wkAdd(W, -1)], x: [['q', 3]], next: 0 } });
  eq('[5] short again, this week\'s board already holds every carried row: start over from this week alone', v.cupChainStep(cy, W, false, [r(1, 5), r(2, 6)], [r(2, 6)]).open, { to: wkAdd(W, 1), from: [W], x: [['q', 3]], next: 0 });
  eq('[5] short again, a carried row missing on this week\'s board: the chain keeps every week', v.cupChainStep(cy, W, false, [r(1, 5)], [r(2, 6)]).open, { to: wkAdd(W, 1), from: [wkAdd(W, -1), W], x: [['q', 3]], next: 0 });
  eq('[5] held without a chain: nothing', v.cupChainStep(null, W, true, [r(1, 5)], null), { open: null, closed: null });
  eq('[5] short, a chain that carried nothing (every carried run convicted) and an empty board: the chain ends', v.cupChainStep(cy, W, false, null, []), { open: null, closed: null });
  eq('[5] short, a chain with carried rows and no board this week: the chain keeps every week', v.cupChainStep(cy, W, false, null, [r(2, 6)]).open, { to: wkAdd(W, 1), from: [wkAdd(W, -1), W], x: [['q', 3]], next: 0 });
}

// ---- [6] carrier tail ----
console.log('-- [6] carrier tail --');
// the 0.7.11 client decoder (companion repo mvp/src/systems/endless-cup.js decodeCarrier, release/ea-0.7.9 = the code 0.7.11 ships), copied
function decodeCarrier0711(score, det) {
  const C0 = { CARRIER_MAGIC: 0xD5 };
  if (!Array.isArray(det) || det.length < 14 || ((det[0] | 0) & 0xff) !== C0.CARRIER_MAGIC || (((det[0] | 0) >>> 8) & 0xff) < 1) return null;
  return { score: score | 0, week: det[1] | 0, thrSolo: det[2] | 0, thrTeam: det[3] | 0, podium: det[4] | 0, n: det.slice(5, 9).map((x) => x | 0), held: det.slice(9, 13).map((x) => x | 0), settled: det[13] | 0 };
}
{
  const base = { week: 202652, thrSolo: 40, thrTeam: 10, podium: 3, n: [41, 12, 2, 0], held: [3, 1, 0, 0], settled: 202651 };
  const d14 = v.cupCarrierEncode(base), d16 = v.cupCarrierEncode(Object.assign({ ed: 5, carryFrom: 202651 }, base));
  eq('[6] lengths: no edition count = 14 cells, with it 16 (the count + CARRY_FROM)', [d14.length, d16.length, d16.slice(14)], [14, 16, [5, 202651]]);
  const a = v.cupCarrierDecode(202652, d14), b = v.cupCarrierDecode(202652, d16);
  T('[6] decode: the tail is null on 14 cells, read on 16; cells 0-13 the same', a.ed === null && a.carryFrom === null && b.ed === 5 && b.carryFrom === 202651 && JSON.stringify(Object.assign({}, a, { ed: 0, carryFrom: 0 })) === JSON.stringify(Object.assign({}, b, { ed: 0, carryFrom: 0 })));
  T('[6] the 0.7.11 decoder reads the 16-cell row exactly as the 14-cell one (it ignores the tail)', JSON.stringify(decodeCarrier0711(202652, d16)) === JSON.stringify(decodeCarrier0711(202652, d14)) && decodeCarrier0711(202652, d16).thrTeam === 10);
}

// ---- [7] revoke ----
console.log('-- [7] revoke --');
{
  const W = C.V2_FROM, p = (n) => v.pid(SID(n));
  const cup = { s: W, w: { [W]: { h: [1, 1, 0, 0], pod: { 1: [[1, 900, [p(1)]], [2, 800, [p(2)]], [3, 700, [p(3)]]], 2: [[1, 600, [p(4), p(5)]]] }, p4: { 1: [[4, 650, [p(4)]]], 2: [] } } } };
  if (W >= C.CARRY_FROM) { cup.cf = C.CARRY_FROM; cup.w[W].ed = 5; }
  v.cupHallAdd(cup, W);
  const out = v.cupRevoke(cup, 1, 650, [SID(4)]);
  eq('[7] the 4th place\'s run convicted: revoked into r4 (not rv), his duo title of the same week kept, nobody re-awarded', [out.map((x) => x[1]), cup.w[W].r4, cup.w[W].rv || [], cup.hall[p(4)].map((e) => e[1]), Object.keys(cup.hall).length], [[p(4)], [p(4)], [], [2], 5]);
  T('[7] his honor mark (duo champion) is untouched by a 4th-place revoke', (v.cupMarksOf(cup.w[W], cup.w[W].rv)[p(4)] || []).some((m) => m.pc === 2 && m.place === 1));
  v.cupRevoke(cup, 1, 900, [SID(1)]);
  T('[7] the champion\'s run convicted: rv as before, his record emptied (unwritten -> leaves the memory), places not re-awarded', cup.w[W].rv.join() === p(1) && !(p(1) in cup.hall) && cup.hall[p(2)][0][2] === 2 && cup.w[W].pod[1].length === 3);
  T('[7] a second revoke of the same run changes nothing', v.cupRevoke(cup, 1, 900, [SID(1)]).length === 0 && v.cupRevoke(cup, 1, 650, [SID(4)]).length === 0);
  // review C (2026-12-08): one player on two podium teams of one family (place 2 with one partner, 4th with another); a conviction
  //   takes only the convicted team's title off him, the clean one stays (or becomes his title)
  const twoTeams = () => {
    const c = { s: W, w: { [W]: { h: [0, 1, 0, 0], pod: { 2: [[1, 990, [p(70), p(71)]], [2, 800, [p(60), p(61)]], [3, 700, [p(72), p(73)]]] }, p4: { 2: [[4, 600, [p(60), p(62)]]] } } } };
    if (W >= C.CARRY_FROM) { c.cf = C.CARRY_FROM; c.w[W].ed = 5; }
    v.cupHallAdd(c, W);
    return c;
  };
  const t1 = twoTeams();
  T('[7] review C setup: his title of that week + family = his best place (2nd)', JSON.stringify(t1.hall[p(60)].map((e) => e[2])) === JSON.stringify([2]));
  v.cupRevoke(t1, 2, 600, [SID(60), SID(62)]);
  T('[7] review C: the 4th-place team convicted -> his clean 2nd stays; his 4th-place partner loses hers; nobody else moves', JSON.stringify(t1.hall[p(60)].map((e) => e[2])) === JSON.stringify([2]) && !(p(62) in t1.hall) && JSON.stringify(t1.hall[p(61)].map((e) => e[2])) === JSON.stringify([2]) && JSON.stringify(t1.w[W].r4.slice().sort()) === JSON.stringify([p(60), p(62)].sort()), JSON.stringify(t1.hall));
  const t2 = twoTeams();
  v.cupRevoke(t2, 2, 800, [SID(60), SID(61)]);
  T('[7] review C: the 2nd-place team convicted -> his title becomes the clean 4th (remembered in hallx); his 2nd-place partner loses hers', JSON.stringify(t2.hall[p(60)].map((e) => e[2])) === JSON.stringify([4]) && !(p(61) in t2.hall) && JSON.stringify((t2.hallx || {})[p(60)]) === JSON.stringify([[t2.hall[p(60)][0][0], 2, 2]]), JSON.stringify(t2.hall[p(60)]));
  v.cupRevoke(t2, 2, 600, [SID(60), SID(62)]);
  T('[7] review C: both of his teams convicted -> no title left for that week + family', !(p(60) in t2.hall) && JSON.stringify(t2.w[W].rh.map((e) => e[1]).sort()) === JSON.stringify([600, 600, 800, 800]), JSON.stringify(t2.w[W].rh));
  // mutant: the old drop (the whole week + family) in place of the recompute -> the clean 2nd is lost
  const SRC7 = fs.readFileSync(path.join(__dirname, '..', 'validate.js'), 'utf8');
  const from7 = '          cupHallRecalc(cup, Number(wk), pc, sid);\n';
  if (SRC7.split(from7).length !== 2) bad('[7] mutant review C: anchor not found exactly once');
  else {
    const script = path.join(__dirname, '..', '.mutant-cup-rules-c-' + process.pid + '.js');
    try {
      fs.writeFileSync(script, SRC7.replace(from7, () => '          cupHallDrop(cup, Number(wk), pc, sid);\n'));
      const m = require(script), c = { s: W, w: { [W]: { h: [0, 1, 0, 0], pod: { 2: [[2, 800, [p(60), p(61)]]] }, p4: { 2: [[4, 600, [p(60), p(62)]]] } } } };
      if (W >= C.CARRY_FROM) { c.cf = C.CARRY_FROM; c.w[W].ed = 5; }
      m.cupHallAdd(c, W); m.cupRevoke(c, 2, 600, [SID(60), SID(62)]);
      T('[7] mutant (a conviction drops the whole week + family: the clean 2nd lost) is caught', !(c.hall && c.hall[p(60)] && c.hall[p(60)].length));
    } finally { try { fs.unlinkSync(script); } catch (e) {} }
  }
}

// ---- e2e harness: a world carried across runs (every POST applied to the boards the next run reads) ----
const BOARD = { cp: 8, compSolo: 14, compDuo: 16, compTrio: 13, compQuad: 17, vgate: 40, cup: 50, honor: 51, hall: 52, ban: 70 };
const CARRIER = SID(777);
const FAM_BASE = { 1: 'endless_comp_solo', 2: 'endless_comp_duo', 3: 'endless_comp_trio', 4: 'endless_comp_quad' };
function makeWorld(names, weeks) {
  const boards = [
    { id: 5, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] }, { id: 7, name: 'points', entries: [] },
    { id: BOARD.cp, name: 'cp_bank', entries: [] }, { id: 9, name: 'trust_tier', entries: [] }, { id: 10, name: 'report_box', entries: [] },
    { id: 15, name: 'endless_board', entries: [] }, { id: 11, name: 'endless_board_trio', entries: [] }, { id: 12, name: 'endless_board_quad', entries: [] },
    { id: BOARD.compSolo, name: 'endless_comp_solo', entries: [] }, { id: BOARD.compDuo, name: 'endless_comp_duo', entries: [] }, { id: BOARD.compTrio, name: 'endless_comp_trio', entries: [] }, { id: BOARD.compQuad, name: 'endless_comp_quad', entries: [] },
    { id: BOARD.vgate, name: 'version_gate', entries: [{ steamID: CARRIER, score: 2026100101, details: [] }] },
    { id: BOARD.cup, name: names.cup, entries: [] }, { id: BOARD.honor, name: names.honor, entries: [] }, { id: BOARD.hall, name: names.hall, entries: [] },
  ];
  weeks.forEach((w, i) => { for (const pc of [1, 2, 3, 4]) boards.push({ id: 1000 + i * 10 + pc, name: FAM_BASE[pc] + '_w' + w, entries: [] }); });
  return { boards };
}
const boardOf = (W, name) => W.boards.find((b) => b.name === name);
const weekBoard = (W, wk, pc) => boardOf(W, FAM_BASE[pc] + '_w' + wk);
const putRow = (b, sid, score, det) => { b.entries = b.entries.filter((e) => e.steamID !== sid).concat([{ steamID: sid, score, details: det || [score, 0] }]); };
const fieldOf = (p, name) => { const m = new RegExp('(?:^|&)' + name + '=([^&]*)').exec(p.body); return m ? decodeURIComponent(m[1]) : null; };
const cloneW = (W) => JSON.parse(JSON.stringify(W));
// apply a run's writes / deletes (KeepBest / ForceUpdate as Steam does) -> the world the next run reads
function applyRun(W, r, skip) {
  const out = cloneW(W);
  for (const p of r.posts) {
    if (skip && skip(p)) continue;
    const lid = Number(fieldOf(p, 'leaderboardid')), b = out.boards.find((x) => x.id === lid);
    if (!b) continue;
    const sid = fieldOf(p, 'steamid');
    if (/DeleteLeaderboardScore/.test(p.url)) { b.entries = b.entries.filter((e) => e.steamID !== sid); continue; }
    if (!/SetLeaderboardScore/.test(p.url)) continue;
    const score = Number(fieldOf(p, 'score')), cur = b.entries.find((e) => e.steamID === sid);
    if (fieldOf(p, 'scoremethod') === 'KeepBest' && cur && cur.score >= score) continue;
    putRow(b, sid, score, S.postDetails(p.body) || []);
  }
  return out;
}
const runW = (W, solo, env, script) => S.runCron(S.shardBoards([], W.boards), { SOLO_FILE: solo }, env, script || null, 'cup-rules');
const posts = (r, id, kind) => r.posts.filter((p) => new RegExp(kind || 'SetLeaderboardScore').test(p.url) && new RegExp('leaderboardid=' + id + '(&|$)').test(p.body));
const carrierOf = (r) => { const c = posts(r, BOARD.cup); return c.length ? v.cupCarrierDecode(Number(fieldOf(c[c.length - 1], 'score')), S.postDetails(c[c.length - 1].body)) : null; };
const cupOf = (r) => ((r.state.SOLO_FILE || {}).cup) || {};
const cupLines = (r) => r.out.split('\n').filter((l) => /cup/.test(l)).join(' | ');
const PRIV = [];

// ---- [8] e2e, production names: the switch week ----
console.log('-- [8] e2e (production names): the week before V2_FROM and V2_FROM --');
const E8 = {};
{
  const W0 = wkAdd(C.V2_FROM, -1), W1 = C.V2_FROM;
  const names = { cup: 'endless_cup', honor: 'endless_cup_honor', hall: 'endless_cup_hall' };
  const W = makeWorld(names, [W0, W1]);
  const duo = (b, n, base) => { for (let i = 0; i < n; i++) { const a = SID(base + 2 * i), c = SID(base + 1 + 2 * i), s = 600 - i; putRow(b, a, s, team([a, c], s)); putRow(b, c, s, team([a, c], s)); } };
  for (const r of soloRows(C.THR_SOLO, null, 100)) putRow(weekBoard(W, W0, 1), r.sid, r.score);
  duo(weekBoard(W, W0, 2), 14, 300);                  // 14 teams in the week before V2_FROM: short under the old threshold 15
  for (const r of soloRows(C.THR_SOLO, null, 200)) putRow(weekBoard(W, W1, 1), r.sid, r.score);
  duo(weekBoard(W, W1, 2), 10, 400);                  // 10 teams at V2_FROM: held (user 12-07 Q6)
  duo(weekBoard(W, W1, 3), 9, 500);                   // 9 trio "teams" at V2_FROM: short (only the threshold matters here)
  const solo0 = { runs: {}, wait: {}, ms: {}, held: {}, hist: {}, cup: { s: wkAdd(W0, -1), w: {} } };
  const r1 = runW(W, solo0, { SEASON_NOW: midweek(wkAdd(W1, 1)) });
  const cup1 = cupOf(r1);
  E8.W = W; E8.solo0 = solo0; E8.r1 = r1; E8.W0 = W0; E8.W1 = W1;
  PRIV.push(['[8] switch week', r1]);
  T('[8] the run exits 0 and settles both weeks', r1.code === 0 && cup1.s === W1, r1.out.slice(-600));
  const v0 = (cup1.w || {})[W0] || {}, v1 = (cup1.w || {})[W1] || {};
  T('[8] week V2_FROM - 1 by the old rules: solo held, 14 duo teams short (15), no p4 key, no edition field before CARRY_FROM', JSON.stringify(v0.h) === '[1,0,0,0]' && !('p4' in v0) && (W0 >= C.CARRY_FROM ? true : !('ed' in v0)), JSON.stringify(v0).slice(0, 300));
  T('[8] week V2_FROM: 10 duo teams held, 9 trio short, a 4th place in solo and duo', JSON.stringify(v1.h) === '[1,1,0,0]' && v1.p4 && v1.p4[1] && v1.p4[1].length === 1 && v1.p4[2] && v1.p4[2].length === 1 && v1.p4[1][0][0] === 4, JSON.stringify(v1).slice(0, 400));
  const honor = posts(r1, BOARD.honor);
  T('[8] honor rows: places 1-3 of week V2_FROM only (3 solo + 3 duo teams x 2), no place 4 in any row', honor.length === 9 && honor.every((p) => Number(fieldOf(p, 'score')) === W1 && S.postDetails(p.body).slice(2).every((x) => (x & 0xff) >= 1 && (x & 0xff) <= 3)), honor.length + ' rows');
  const hall = posts(r1, BOARD.hall), ed1 = v.cupEditionOfWeek(cup1, W1);
  const hallBy = {}; for (const p of hall) hallBy[fieldOf(p, 'steamid')] = v.cupHallDecode(Number(fieldOf(p, 'score')), S.postDetails(p.body));
  T('[8] record rows: 4 solo + 4 duo teams x 2 = 12 accounts, edition of week V2_FROM, the solo 4th has "4th, solo"; nobody of week V2_FROM - 1 (no backfill)', hall.length === 12 && hallBy[SID(203)] && hallBy[SID(203)].entries.length === 1 && hallBy[SID(203)].entries[0].place === 4 && hallBy[SID(203)].entries[0].pc === 1 && hallBy[SID(203)].entries[0].ed === ed1 && ed1 >= 1 && !hallBy[SID(100)], JSON.stringify(Object.keys(hallBy).length));
  T('[8] record memory: hallw = the hash of each row written', Object.keys(cup1.hallw || {}).length === 12 && Object.keys(cup1.hall || {}).length === 12);
  const car = carrierOf(r1), cw = wkAdd(W1, 1);
  T('[8] carrier: this week\'s thresholds (40 / 10), the tail once this week >= CARRY_FROM', car && car.week === cw && car.thrSolo === 40 && car.thrTeam === 10 && (cw >= C.CARRY_FROM ? car.ed === cup1.ed && car.carryFrom === C.CARRY_FROM : car.ed === null), JSON.stringify(car));
  // the next run with the writes applied: nothing more to write
  const W2 = applyRun(W, r1);
  const r2 = runW(W2, r1.state.SOLO_FILE, { SEASON_NOW: midweek(wkAdd(W1, 1)) });
  E8.r2 = r2; E8.W2 = W2;
  T('[8] next run: no record write (memory = rows written), no honor write, no carrier write', r2.code === 0 && posts(r2, BOARD.hall).length === 0 && posts(r2, BOARD.honor).length === 0 && posts(r2, BOARD.cup).length === 0, cupLines(r2));
  PRIV.push(['[8] next run', r2]);
}

// ---- [9] e2e, test twins + knobs: carry across weeks ----
console.log('-- [9] e2e (test twins): carry across weeks --');
const K = 202649;   // the knob weeks: CUP_V2_FROM = CUP_CARRY_FROM = K (preseason weeks: no season twins in the way)
const ENVK = { ENDLESS_CUP_LB: 'endless_cup_test', ENDLESS_CUP_HONOR_LB: 'endless_cup_honor_test', CUP_THR_SOLO: '3', CUP_THR_TEAM: '2', CUP_V2_FROM: String(K), CUP_CARRY_FROM: String(K) };
const namesK = { cup: 'endless_cup_test', honor: 'endless_cup_honor_test', hall: 'endless_cup_hall_test' };
const envAt = (w, extra) => Object.assign({ SEASON_NOW: midweek(w) }, ENVK, extra || {});
const soloK = () => ({ runs: {}, wait: {}, ms: {}, held: {}, hist: {}, cup: { s: wkAdd(K, -1), w: {} } });
const E9 = {};
{
  const K1 = wkAdd(K, 1), K2 = wkAdd(K, 2), K3 = wkAdd(K, 3);
  const W = makeWorld(namesK, [K, K1, K2, K3]);
  putRow(weekBoard(W, K, 1), SID(1), 900); putRow(weekBoard(W, K, 1), SID(2), 800);   // 2 solo players in week K: short of 3 (all four families short)
  const r1 = runW(W, soloK(), envAt(K1));
  const c1 = cupOf(r1), ed0 = v.cupEdition(K) - 1;
  E9.r1 = r1; E9.W = W;
  PRIV.push(['[9] K short', r1]);
  T('[9] the hall knob default: the record board is the test twin (no write to endless_cup_hall)', !r1.posts.some((p) => /name=endless_cup_hall(&|$)/.test(p.body)) && !/endless_cup_hall[^_]/.test(r1.out.replace(/endless_cup_hall_test/g, '')), '');
  T('[9] week K: all four short -> no edition (ed 0), the count stays at its start', r1.code === 0 && c1.s === K && c1.w[K].ed === 0 && c1.ed === ed0, cupLines(r1));
  T('[9] week K: solo carries into K+1 from K; no honor / record row', c1.cy && c1.cy[1] && c1.cy[1].to === K1 && c1.cy[1].from.join() === String(K) && posts(r1, BOARD.honor).length === 0 && posts(r1, BOARD.hall).length === 0, JSON.stringify(c1.cy));
  const cp1 = posts(r1, 1011);   // week K+1 solo board
  T('[9] the two rows copied onto week K+1\'s board with KeepBest, details as they were', cp1.length === 2 && cp1.every((p) => fieldOf(p, 'scoremethod') === 'KeepBest') && JSON.stringify(cp1.map((p) => [fieldOf(p, 'steamid'), Number(fieldOf(p, 'score')), S.postDetails(p.body)]).sort()) === JSON.stringify([[SID(1), 900, [900, 0]], [SID(2), 800, [800, 0]]]), cupLines(r1));
  T('[9] the copies checked again in an hour (next set); carrier tail: the count + CARRY_FROM', c1.cy[1].next > Date.now() + 30 * 60000 && carrierOf(r1) && carrierOf(r1).ed === ed0 && carrierOf(r1).carryFrom === K, JSON.stringify(carrierOf(r1)));
  // week K+1: one new player; with the carried two, 3 entrants -> held on the merged rows
  let W1 = applyRun(W, r1);
  putRow(weekBoard(W1, K1, 1), SID(3), 700);
  const r2 = runW(W1, r1.state.SOLO_FILE, envAt(K2));
  const c2 = cupOf(r2);
  E9.r2 = r2; E9.W1 = W1;
  PRIV.push(['[9] K+1 held', r2]);
  T('[9] week K+1: held with the carried rows (3 entrants), edition = start + 1, the chain closed and gone (copies all on the board)', r2.code === 0 && c2.w[K1].h[0] === 1 && c2.w[K1].n[0] === 3 && c2.w[K1].ed === ed0 + 1 && c2.ed === ed0 + 1 && !(c2.cy || {})[1] && !(c2.cc || []).length, cupLines(r2));
  eq('[9] week K+1 podium: the carried 900 / 800 and the new 700', c2.w[K1].pod[1].map((e) => [e[0], e[1]]), [[1, 900], [2, 800], [3, 700]]);
  const hall2 = posts(r2, BOARD.hall);
  T('[9] record rows for the three, edition start + 1', hall2.length === 3 && hall2.every((p) => v.cupHallDecode(Number(fieldOf(p, 'score')), S.postDetails(p.body)).entries[0].ed === ed0 + 1), hall2.length + ' rows');
  // the copies never landed (a lagging board): the verdict is the same, the copies stay owed (cc) and are sent again
  const W1lag = applyRun(W, r1, (p) => new RegExp('leaderboardid=1011(&|$)').test(p.body));
  putRow(weekBoard(W1lag, K1, 1), SID(3), 700);
  const r2l = runW(W1lag, r1.state.SOLO_FILE, envAt(K2));
  const c2l = cupOf(r2l);
  E9.W1lag = W1lag;
  PRIV.push(['[9] K+1 copies lost', r2l]);
  T('[9] copies that never landed: same verdict (held, 900 / 800 / 700, same edition), copies sent again, owed into cc until they land', r2l.code === 0 && JSON.stringify(c2l.w[K1].pod) === JSON.stringify(c2.w[K1].pod) && c2l.w[K1].ed === ed0 + 1 && posts(r2l, 1011).length === 2 && !(c2l.cc || []).length, cupLines(r2l));
  const r2f = runW(W1lag, r1.state.SOLO_FILE, envAt(K2, { STUB_FAIL_POST: JSON.stringify({ ['endless_comp_solo_w' + K1]: 500 }) }));
  const c2f = cupOf(r2f);
  T('[9] copies refused by Steam: the closed chain stays in cc (copies owed next run), the verdict unchanged', r2f.code === 0 && (c2f.cc || []).length === 1 && c2f.cc[0].pc === 1 && c2f.cc[0].to === K1 && c2f.cc[0].next === 0 && JSON.stringify(c2f.w[K1].pod) === JSON.stringify(c2.w[K1].pod), JSON.stringify(c2f.cc));
  const W2f = applyRun(W1lag, r2f, (p) => new RegExp('leaderboardid=1011(&|$)').test(p.body));   // (the refused copies never landed)
  const r3f = runW(W2f, r2f.state.SOLO_FILE, envAt(K2));
  T('[9] the next run copies them and the closed chain leaves', r3f.code === 0 && posts(r3f, 1011).length === 2 && !(cupOf(r3f).cc || []).length, cupLines(r3f));
  PRIV.push(['[9] copies refused', r2f], ['[9] copies retried', r3f]);
  // one run settles both weeks (the chain stalled a week): K short -> carried, K+1 held on the merged rows, one edition
  const W1b = cloneW(W); putRow(weekBoard(W1b, K1, 1), SID(3), 700);
  const r4 = runW(W1b, soloK(), envAt(K2));
  const c4 = cupOf(r4);
  PRIV.push(['[9] two weeks in one run', r4]);
  T('[9] one run settles K (short) and K+1 (held on K\'s rows + its own): one edition, same podium', r4.code === 0 && c4.s === K1 && c4.w[K].ed === 0 && c4.w[K1].ed === ed0 + 1 && c4.ed === ed0 + 1 && JSON.stringify(c4.w[K1].pod) === JSON.stringify(c2.w[K1].pod), cupLines(r4));
  // a family held while another is short; then the short one held a week later on the carried rows: two editions
  const Wm = makeWorld(namesK, [K, K1, K2, K3]);
  for (const n of [1, 2, 3]) putRow(weekBoard(Wm, K, 1), SID(n), 1000 - n);
  const dteam = (b, a, c, s) => { putRow(b, a, s, team([a, c], s)); putRow(b, c, s, team([a, c], s)); };
  dteam(weekBoard(Wm, K, 2), SID(31), SID(32), 500);                                  // 1 duo team in K: short of 2
  const m1 = runW(Wm, soloK(), envAt(K1));
  const Wm1 = applyRun(Wm, m1);
  dteam(weekBoard(Wm1, K1, 2), SID(33), SID(34), 450);                                  // a 2nd duo team in K+1: with the carried one, held
  const m2 = runW(Wm1, m1.state.SOLO_FILE, envAt(K2));
  const cm1 = cupOf(m1), cm2 = cupOf(m2);
  PRIV.push(['[9] mixed K', m1], ['[9] mixed K+1', m2]);
  T('[9] solo held + duo short in K: edition start + 1, duo carries (the team block copied with its row)', m1.code === 0 && cm1.w[K].ed === ed0 + 1 && cm1.cy && cm1.cy[2] && cm1.cy[2].to === K1 && posts(m1, 1012).length === 2 && posts(m1, 1012).every((p) => JSON.stringify(v.teamBlockSids(S.postDetails(p.body))) === JSON.stringify([SID(31), SID(32)])), cupLines(m1));
  T('[9] K+1: duo held on the carried team + the new one: edition start + 2, duo champions = the carried team; solo (held in K, nobody in K+1) starts no chain', m2.code === 0 && cm2.w[K1].h.join('') === '0100' && cm2.w[K1].ed === ed0 + 2 && cm2.w[K1].pod[2][0][2].slice().sort().join() === [v.pid(SID(31)), v.pid(SID(32))].sort().join() && !(cm2.cy || {})[1] && !(cm2.cy || {})[2], cupLines(m2));
  // a convicted run left out of the merge (x): the next week's verdict does not count it, its copy is not made
  const sx = JSON.parse(JSON.stringify(r1.state.SOLO_FILE));
  sx.cup.cy[1].x = [[v.pid(SID(1)), 900]];
  const W1x = applyRun(W, r1, (p) => new RegExp('leaderboardid=1011(&|$)').test(p.body));
  putRow(weekBoard(W1x, K1, 1), SID(3), 700);
  const rx = runW(W1x, sx, envAt(K2));
  const cx = cupOf(rx);
  E9.sx = sx; E9.W1x = W1x;
  PRIV.push(['[9] convicted run left out', rx]);
  T('[9] a convicted carried run (x): K+1 has 2 entrants (short), it carries on without him, his row is not copied', rx.code === 0 && cx.w[K1].n[0] === 2 && cx.w[K1].h[0] === 0 && cx.cy && cx.cy[1] && cx.cy[1].x.length === 1 && !posts(rx, 1021).some((p) => fieldOf(p, 'steamid') === SID(1)) && posts(rx, 1021).some((p) => fieldOf(p, 'steamid') === SID(2)), cupLines(rx));   // (1021 = week K+2's solo board)
  // record upkeep after the settle: a revoked title rewrites the row; an emptied record deletes it; a banned account waits; an unread ban board waits
  const W2 = applyRun(W1, r2);
  const p1 = v.pid(SID(1)), p2 = v.pid(SID(2));
  const sr = JSON.parse(JSON.stringify(r2.state.SOLO_FILE));
  sr.cup.hall[p1].push([ed0 + 9, 2, 1, K1 + 0]);   // a second title for SID(1) (another family), then revoke it below
  const r5 = runW(W2, sr, envAt(K2));
  T('[9] a record that changed (one more title): its row rewritten once (score 2)', r5.code === 0 && posts(r5, BOARD.hall).length === 1 && fieldOf(posts(r5, BOARD.hall)[0], 'steamid') === SID(1) && Number(fieldOf(posts(r5, BOARD.hall)[0], 'score')) === 2, cupLines(r5));
  const W3 = applyRun(W2, r5);
  const sr2 = JSON.parse(JSON.stringify(r5.state.SOLO_FILE));
  const hx2 = (p, ents) => { sr2.cup.hallx = sr2.cup.hallx || {}; sr2.cup.hallx[p] = (sr2.cup.hallx[p] || []).concat(ents.map((e) => [e[0] | 0, e[1] | 0, e[2] | 0])); };   // as cupHallRecalc remembers a revoked title
  hx2(p1, sr2.cup.hall[p1].filter((e) => e[1] === 2)); hx2(p2, sr2.cup.hall[p2]);
  sr2.cup.hall[p1] = sr2.cup.hall[p1].filter((e) => e[1] !== 2);   // the extra title revoked: back to one
  sr2.cup.hall[p2] = [];                                            // SID(2)'s only title revoked: an emptied written record
  const r6 = runW(W3, sr2, envAt(K2));
  T('[9] the extra title revoked: SID(1)\'s row rewritten (score 1); SID(2) emptied: his row deleted and he leaves the memory', r6.code === 0 && posts(r6, BOARD.hall).map((p) => [fieldOf(p, 'steamid'), Number(fieldOf(p, 'score'))]).join() === [SID(1), 1].join() && posts(r6, BOARD.hall, 'DeleteLeaderboardScore').map((p) => fieldOf(p, 'steamid')).join() === SID(2) && !(p2 in (cupOf(r6).hall || {})) && !(p2 in (cupOf(r6).hallw || {})), cupLines(r6));
  PRIV.push(['[9] record rewrite', r5], ['[9] record delete', r6]);
  const Wb = applyRun(W3, r6); Wb.boards.push({ id: BOARD.ban, name: 'ban_board', entries: [{ steamID: SID(1), score: 1, details: [0, 1] }] });
  const sr3 = JSON.parse(JSON.stringify(r6.state.SOLO_FILE)); sr3.cup.hall[p1].push([ed0 + 9, 3, 2, K1]);
  const r7 = runW(Wb, sr3, envAt(K2));
  T('[9] a fully banned account whose record changed: not written (owed), its hallw kept', r7.code === 0 && posts(r7, BOARD.hall).length === 0 && /record\(s\) of fully banned accounts wait/.test(r7.out) && cupOf(r7).hallw[p1] === sr3.cup.hallw[p1], cupLines(r7));
  const r8 = runW(Wb, sr3, envAt(K2, { STUB_FAIL: JSON.stringify({ ban_board: 500 }) }));
  T('[9] the ban board not read: no record write at all this run', r8.code === 0 && posts(r8, BOARD.hall).length === 0 && /cup hall: ban board not read in full/.test(r8.out), cupLines(r8));
  const Wu = cloneW(Wb); Wu.boards = Wu.boards.filter((b) => b.name !== 'ban_board');
  const r9 = runW(Wu, sr3, envAt(K2));
  T('[9] unbanned: the owed row written', r9.code === 0 && posts(r9, BOARD.hall).map((p) => fieldOf(p, 'steamid')).join() === SID(1), cupLines(r9));
  PRIV.push(['[9] banned record', r7], ['[9] ban unread', r8], ['[9] unbanned record', r9]);
  // the steamID of a record write found on the week board when nothing else knows it (Q392: the memory holds pids)
  const sr4 = JSON.parse(JSON.stringify(r6.state.SOLO_FILE)); sr4.cup.hall[v.pid(SID(3))].push([ed0 + 9, 1, 3, K1 + 0]);
  const Wn = applyRun(W3, r6); boardOf(Wn, namesK.hall).entries = [];   // the record board shows nobody (a lagging read)
  const r10 = runW(Wn, sr4, envAt(wkAdd(K2, 1)));   // a later week: nothing settles, the week boards of K+1 hold SID(3)
  // (must-fix A: the write goes after a read of the record board and the check -- a read showing nobody also completes SID(1)'s row once)
  const ids10 = posts(r10, BOARD.hall).map((p) => fieldOf(p, 'steamid')).sort();
  T('[9] a record write whose steamID only the week board of its newest title knows: written to the right account (the empty read also completes SID(1)\'s row, nobody else)', r10.code === 0 && ids10.includes(SID(3)) && ids10.every((x) => x === SID(1) || x === SID(3)) && /cup hall check: \d+ row\(s\) completed from the memory/.test(r10.out), cupLines(r10));
  PRIV.push(['[9] record steamID from the week board', r10]);
  // an older job settled K (no edition, no chain): the new job catches up
  const so = soloK(); so.cup.s = K; so.cup.w[K] = { n: [2, 0, 0, 0], h: [0, 0, 0, 0], pod: {} }; so.cup.ed = ed0; so.cup.cf = K;   // (cf written before the rollback)
  const so2 = JSON.parse(JSON.stringify(so)); so2.cup.w[K] = { n: [3, 0, 0, 0], h: [1, 0, 0, 0], pod: { 1: [] } };
  const r11 = runW(W, so2, envAt(K1));
  T('[9] rollback: a week >= cf an older job settled: caught up (edition from its held bit), logged', r11.code === 0 && cupOf(r11).w[K].ed === ed0 + 1 && cupOf(r11).ed === ed0 + 1 && /was settled by an older job: edition/.test(r11.out), cupLines(r11));
  PRIV.push(['[9] older job caught up', r11]);
}

// ---- [9b] e2e: CARRY_FROM out of reach, then moved to a real week (companion plan tripwire 9b); [9c] the ban board unreadable ----
console.log('-- [9b] e2e: CARRY_FROM out of reach, then moved to a real week --');
const E9b = {};
{
  const K1 = wkAdd(K, 1), K2 = wkAdd(K, 2), K3 = wkAdd(K, 3);
  const W = makeWorld(namesK, [K, K1, K2, K3]);
  putRow(weekBoard(W, K, 1), SID(1), 900); putRow(weekBoard(W, K, 1), SID(2), 800);
  E9b.W = W;
  const far = { CUP_CARRY_FROM: '209901' };
  const a = runW(W, soloK(), envAt(K1, far));
  const Wa = applyRun(W, a);
  const b = runW(Wa, a.state.SOLO_FILE, envAt(K2, far));
  const ca = cupOf(a), cb = cupOf(b);
  T('[9b] CARRY_FROM out of reach: two weekly settles leave no cf / ed / chain in the state, the carrier has 14 cells, the short week is not carried',
    a.code === 0 && b.code === 0 && ![ca, cb].some((c) => 'cf' in c || 'ed' in c || 'cy' in c) && carrierOf(a) && carrierOf(a).ed === null && cb.w[K].h[0] === 0 && !('ed' in cb.w[K]), cupLines(b));
  // moved to K+2 (a real week): the run in K+2 starts the rule; K+2 short -> carried into K+3
  const Wc = applyRun(Wa, b);
  putRow(weekBoard(Wc, K2, 1), SID(5), 700); putRow(weekBoard(Wc, K2, 1), SID(6), 600);
  const near = { CUP_CARRY_FROM: String(K2) };
  const c = runW(Wc, b.state.SOLO_FILE, envAt(K2, near));
  const cc = cupOf(c);
  T('[9b] moved to week K+2: the run in K+2 writes cf = K+2 and starts the count at the clock edition of K+1; the carrier gains its tail',
    c.code === 0 && cc.cf === K2 && cc.ed === v.cupEdition(K2) - 1 && carrierOf(c) && carrierOf(c).ed === cc.ed && carrierOf(c).carryFrom === K2, cupLines(c));
  const d = runW(applyRun(Wc, c), c.state.SOLO_FILE, envAt(K3, near));
  const cd = cupOf(d);
  T('[9b] week K+2 short: carried into K+3 (the rule started), no edition for it', d.code === 0 && cd.w[K2].h[0] === 0 && cd.w[K2].ed === 0 && cd.cy && cd.cy[1] && cd.cy[1].to === K3 && cd.cy[1].from.join() === String(K2), cupLines(d));
  PRIV.push(['[9b] far, first week', a], ['[9b] far, second week', b], ['[9b] moved', c], ['[9b] carried', d]);
}
console.log('-- [9c] e2e: the ban board unreadable (record rows wait, at most CUP_BAN_WAIT_MS) --');
{
  const Wban = cloneW(E8.W); Wban.boards.push({ id: BOARD.ban, name: 'ban_board', entries: [] });
  const envBan = { SEASON_NOW: midweek(wkAdd(E8.W1, 1)), STUB_FAIL: JSON.stringify({ ban_board: 500 }) };
  const w1 = runW(Wban, E8.solo0, envBan);
  const cw1 = cupOf(w1);
  T('[9c] the ban board unreadable: the week still settles (past its own 24 h), no record row written, a warning and the run summary say so, the wait start kept',
    w1.code === 0 && cw1.s === E8.W1 && posts(w1, BOARD.hall).length === 0 && /cup hall: ban board not read in full -- record rows wait/.test(w1.out) && /record wait \/ weekly bests lost[^|]*\| 0 \/ 0 \/ \d+ \/ ban board unread \/ 0 \|/.test(w1.summary) && Number(cw1.hbu) > 0, cupLines(w1));
  const late = JSON.parse(JSON.stringify(w1.state.SOLO_FILE)); late.cup.hbu -= 25 * 3600000;
  const Wb1 = applyRun(Wban, w1);
  const w2 = runW(Wb1, late, envBan);
  T('[9c] still unreadable 25 h on: the rows go out (12 accounts), with a warning', w2.code === 0 && posts(w2, BOARD.hall).length === 12 && /written with only the accounts known banned left out/.test(w2.out), cupLines(w2));
  const w3 = runW(Wb1, w1.state.SOLO_FILE, { SEASON_NOW: midweek(wkAdd(E8.W1, 1)) });
  T('[9c] read again within the wait: the wait start cleared, the rows written', w3.code === 0 && posts(w3, BOARD.hall).length === 12 && !('hbu' in cupOf(w3)), cupLines(w3));
  E9b.Wban = Wb1; E9b.late = late; E9b.envBan = envBan;
  PRIV.push(['[9c] ban unread', w1], ['[9c] ban unread 25 h', w2], ['[9c] ban read again', w3]);
}

// ---- [9d] e2e: a seedcap conviction of a carried / awarded run, through the real correction path of main() ----
console.log('-- [9d] e2e: a seedcap conviction of a carried run (the real correction path) --');
{
  const attest = require(path.join(__dirname, '..', 'attest.js'));
  const W = 202649, W1 = wkAdd(W, 1), W2 = wkAdd(W, 2), W3 = wkAdd(W, 3), SEED = 9;
  const rec7 = (hash, seat, ros, ed) => { const d = [0xB1, 3, 7, hash | 0, SEED, seat, 0, 0, ros.length, 900]; for (let i = 0; i < ros.length; i++) d.push([400, 300][i]); d.push(0); for (const s of ros) { const p = S.sidPair(s); d.push(p[0], p[1]); } d.push(0, ed | 0, 0, 0, 0, attest.SEG_COMP); return d; };
  const start7 = (hash, seat, ros) => { const d = [0xB2, 1, 7, hash | 0, SEED, seat, 0, 0, ros.length, 0]; for (let i = 0; i < ros.length; i++) d.push(0); d.push(0); for (const s of ros) { const p = S.sidPair(s); d.push(p[0], p[1]); } return d; };
  const recsOf = (h, ros) => ros.map((sid, i) => ({ sid, d: start7(h, i, ros) })).concat(ros.map((sid, i) => ({ sid, d: rec7(h, i, ros, 5) })));
  const A = SID(41), B = SID(42), Cc = SID(43), D = SID(44), pA = v.pid(A), pB = v.pid(B);
  const HAB = 0x7a01, HCD = 0x7a02, keyAB = HAB + '_' + SEED + '_7';
  const worldD = (recs, hallRows, extra) => S.shardBoards(recs, [
    { id: 5, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] }, { id: 7, name: 'points', entries: [] },
    { id: BOARD.cp, name: 'cp_bank', entries: [A, B, Cc, D].map((s) => ({ steamID: s, score: 1000 })) }, { id: 9, name: 'trust_tier', entries: [] }, { id: 10, name: 'report_box', entries: [] },
    { id: 15, name: 'endless_board', entries: [] }, { id: 11, name: 'endless_board_trio', entries: [] }, { id: 12, name: 'endless_board_quad', entries: [] },
    { id: BOARD.compSolo, name: 'endless_comp_solo', entries: [] }, { id: BOARD.compDuo, name: 'endless_comp_duo', entries: [] }, { id: BOARD.compTrio, name: 'endless_comp_trio', entries: [] }, { id: BOARD.compQuad, name: 'endless_comp_quad', entries: [] },
    { id: BOARD.vgate, name: 'version_gate', entries: [{ steamID: CARRIER, score: 2026100101 }] },
    { id: BOARD.cup, name: 'endless_cup', entries: [] }, { id: BOARD.honor, name: 'endless_cup_honor', entries: [] }, { id: BOARD.hall, name: 'endless_cup_hall', entries: hallRows || [] },
  ].concat(extra || []));
  const solo0 = { runs: {}, wait: {}, ms: {}, held: {}, hist: {}, cup: { s: wkAdd(W, -1), w: {} } };
  const adv = (state, ms) => { const f = S.advance(state, ms); const so = f.SOLO_FILE; if (so && so.wait) for (const k of Object.keys(so.wait)) if (so.wait[k] && so.wait[k].t0) so.wait[k].t0 -= ms; return f; };
  // A + B play a competitive duo run in week W (sighted, settled ten minutes later): their row on W's duo board carries its value P
  const r1 = S.runCron(worldD(recsOf(HAB, [A, B])), { SOLO_FILE: solo0 }, { SEASON_NOW: midweek(W) }, null, 'cup-rules');
  const r2 = S.runCron(worldD(recsOf(HAB, [A, B])), adv(r1.state, 10 * 60000), { SEASON_NOW: midweek(W) }, null, 'cup-rules');
  const wid = ((((r2.state.SOLO_FILE || {}).cup || {}).wb || {})[W] || {})[2];
  const wposts = wid ? posts(r2, wid) : [];
  const P = wposts.length ? Number(fieldOf(wposts[0], 'score')) : 0;
  T('[9d] setup: the duo run settles in week W, its rows land on W\'s duo board with value P', r1.code === 0 && r2.code === 0 && wposts.length === 2 && P > 0, r2.out.slice(-400));
  // weeks later (W + 3, past CHECK_BACK): W sits in an open duo chain into W + 3; the run awarded the W duo title (pod or 4th place)
  const E = v.cupEdition(W);
  const stateFor = (asFourth) => {
    const s = JSON.parse(JSON.stringify(r2.state));
    const cup = s.SOLO_FILE.cup;
    cup.s = W2; cup.cf = W; cup.ed = E;
    cup.w = { [W]: { n: [0, 10, 0, 0], h: [0, 1, 0, 0], pod: { 2: asFourth ? [[1, P + 50, [v.pid(SID(45)), v.pid(SID(46))]]] : [[1, P, [pA, pB]]] }, p4: { 2: asFourth ? [[4, P, [pA, pB]]] : [] }, ed: E }, [W1]: { n: [0, 0, 0, 0], h: [0, 0, 0, 0], pod: {}, ed: 0 }, [W2]: { n: [0, 0, 0, 0], h: [0, 0, 0, 0], pod: {}, ed: 0 } };
    cup.wb = { [W]: { 2: 3001 } };
    cup.cy = { 2: { to: W3, from: [W], x: [], next: Date.now() + 1e9 } };
    const place = asFourth ? 4 : 1;
    cup.hall = { [pA]: [[E, 2, place, W]], [pB]: [[E, 2, place, W]] };
    const h = v.cupHallHash(v.cupHallEncode(cup.hall[pA]));
    cup.hallw = { [pA]: h, [pB]: h };
    s.SC_STATE_FILE = { corrections: [{ id: 'cl1242', m: keyAB, seats: [0, 1] }] };
    return s;
  };
  const hallRowsOf = (place) => [A, B].map((sid) => ({ steamID: sid, score: 1, details: v.cupHallEncode([[E, 2, place, W]]).details }));
  const weekW = () => ({ id: 3001, name: 'endless_comp_duo_w' + W, entries: [A, B].map((sid) => ({ steamID: sid, score: P, details: [P, 0].concat(v.teamBlock([A, B])) })) });
  // the conviction run processes another match (C + D, fresh) -- the correction is applied on a run that reaches the settle
  const convict = (asFourth, script) => S.runCron(worldD(recsOf(HAB, [A, B]).concat(recsOf(HCD, [Cc, D])), hallRowsOf(asFourth ? 4 : 1), [weekW()]), stateFor(asFourth), { SEASON_NOW: midweek(W3), SEEDCAP_ENFORCE: '1' }, script || null, 'cup-rules');
  const delsOn = (r, id) => r.posts.filter((p) => /DeleteLeaderboardScore/.test(p.url) && new RegExp('leaderboardid=' + id + '(&|$)').test(p.body)).map((p) => fieldOf(p, 'steamid')).sort();
  const c1 = convict(false), cc1 = cupOf(c1);
  E9b.convict = convict; E9b.delsOn = delsOn;
  const conv = (r) => r.out.split('\n').filter((l) => /seedcap correction|cup hall|cup carry|cup:/.test(l)).join(' | ');
  T('[9d] the conviction (run in W, chain week beyond CHECK_BACK): both rows deleted on W\'s duo board (reached through the chain)', c1.code === 0 && JSON.stringify(delsOn(c1, 3001)) === JSON.stringify([A, B].sort()) && /seedcap correction cl1242: deleted week 202649 entry/.test(c1.out), conv(c1));
  T('[9d] ... the run left out of the chain (x holds [pid, P] for both, pids only), logged', cc1.cy && cc1.cy[2] && JSON.stringify((cc1.cy[2].x || []).map((e) => [e[0], e[1]]).sort()) === JSON.stringify([[pA, P], [pB, P]].sort()) && /run left out of the size 2 carry into week 202652/.test(c1.out), JSON.stringify(cc1.cy));
  T('[9d] ... the duo mark revoked (rv), the titles of W / duo dropped, their record rows deleted the same run, the memory cleared', JSON.stringify((cc1.w[W].rv || []).slice().sort()) === JSON.stringify([pA, pB].sort()) && JSON.stringify(delsOn(c1, BOARD.hall)) === JSON.stringify([A, B].sort()) && !(pA in (cc1.hall || {})) && !(pB in (cc1.hallw || {})), conv(c1));
  const c4 = convict(true), cc4 = cupOf(c4);
  T('[9d] a 4th place run convicted: r4 (not rv), the 4th-place titles dropped and their rows deleted, the champions untouched', c4.code === 0 && JSON.stringify((cc4.w[W].r4 || []).slice().sort()) === JSON.stringify([pA, pB].sort()) && !(cc4.w[W].rv || []).length && JSON.stringify(delsOn(c4, BOARD.hall)) === JSON.stringify([A, B].sort()) && JSON.stringify(delsOn(c4, 3001)) === JSON.stringify([A, B].sort()), conv(c4));
  PRIV.push(['[9d] setup sight', r1], ['[9d] setup settle', r2], ['[9d] conviction', c1], ['[9d] 4th place conviction', c4]);
  // a closed chain (the run carried from W into W + 1, held there, copies on W + 1's board), convicted at W + 4 (both weeks past
  //   CHECK_BACK): its rows go from the source board AND from the copy on the held edition's board (review D: `target`)
  const W4 = wkAdd(W, 4);
  const convictClosed = (script) => {
    const s = JSON.parse(JSON.stringify(r2.state)), cup = s.SOLO_FILE.cup;
    cup.s = W3; cup.cf = W; cup.ed = E + 1;
    cup.w = { [W]: { n: [0, 1, 0, 0], h: [0, 0, 0, 0], pod: {}, p4: {}, ed: 0 }, [W1]: { n: [0, 10, 0, 0], h: [0, 1, 0, 0], pod: { 2: [[1, P, [pA, pB]]] }, p4: { 2: [] }, ed: E + 1 }, [W2]: { n: [0, 0, 0, 0], h: [0, 0, 0, 0], pod: {}, ed: 0 }, [W3]: { n: [0, 0, 0, 0], h: [0, 0, 0, 0], pod: {}, ed: 0 } };
    cup.wb = { [W]: { 2: 3001 }, [W1]: { 2: 3004 } };
    delete cup.cy; cup.cc = [{ pc: 2, to: W1, from: [W], x: [], next: Date.now() + 1e9 }];
    s.SC_STATE_FILE = { corrections: [{ id: 'cl1242c', m: keyAB, seats: [0, 1] }] };
    const copyW1 = { id: 3004, name: 'endless_comp_duo_w' + W1, entries: [A, B].map((sid) => ({ steamID: sid, score: P, details: [P, 0].concat(v.teamBlock([A, B])) })) };
    return S.runCron(worldD(recsOf(HAB, [A, B]).concat(recsOf(HCD, [Cc, D])), [], [weekW(), copyW1]), s, { SEASON_NOW: midweek(W4), SEEDCAP_ENFORCE: '1' }, script || null, 'cup-rules');
  };
  const cz = convictClosed(), ccz = cupOf(cz);
  T('[9d] a closed chain convicted past CHECK_BACK: rows deleted on the source board and on the copy\'s board (the held edition\'s), the run left out of the closed chain too', cz.code === 0 && JSON.stringify(delsOn(cz, 3001)) === JSON.stringify([A, B].sort()) && JSON.stringify(delsOn(cz, 3004)) === JSON.stringify([A, B].sort()) && ccz.cc && ccz.cc[0] && (ccz.cc[0].x || []).length === 2, conv(cz));
  PRIV.push(['[9d] closed chain conviction', cz]);
  // mutants of the correction path: the chain weeks left out / the run not left out of the chain / the copy's week left out
  const SRCV = fs.readFileSync(path.join(__dirname, '..', 'validate.js'), 'utf8');
  for (const [label, from, to, check] of [
    ['a conviction does not reach the chain weeks', 'for (const c of chainsC) for (const w of (c.from || []).concat([c.to]))', 'for (const c of []) for (const w of (c.from || []).concat([c.to]))', (r) => delsOn(r, 3001).length === 0],
    ['a convicted run not left out of the chain', '(c.x = c.x || []).push([pX, packedC | 0]);', 'void 0;', (r) => !((cupOf(r).cy || {})[2] || {}).x || !cupOf(r).cy[2].x.length],
    ['a conviction does not reach the copy\'s week (target)', 'for (const c of chainsC) for (const w of (c.from || []).concat([c.to]))', 'for (const c of chainsC) for (const w of (c.from || []))', null],
  ]) {
    if (!check) {   // checked on the closed chain (its target week is past CHECK_BACK)
      if (SRCV.split(from).length !== 2) { bad('[9d] mutant ' + label + ': anchor not found exactly once'); continue; }
      const script = path.join(__dirname, '..', '.mutant-cup-rules-convict-t-' + process.pid + '.js');
      try { fs.writeFileSync(script, SRCV.replace(from, () => to)); T('[9d] mutant (' + label + ') is caught', delsOn(convictClosed(script), 3004).length === 0); }
      finally { try { fs.unlinkSync(script); } catch (e) {} }
      continue;
    }
    if (SRCV.split(from).length !== 2) { bad('[9d] mutant ' + label + ': anchor not found exactly once'); continue; }
    const script = path.join(__dirname, '..', '.mutant-cup-rules-convict-' + process.pid + '.js');
    try { fs.writeFileSync(script, SRCV.replace(from, () => to)); T('[9d] mutant (' + label + ') is caught', check(convict(false, script))); }
    finally { try { fs.unlinkSync(script); } catch (e) {} }
  }
}

// ---- [9e] e2e: a winner of two new-rule editions in a row; [9f] rollback: the job before O1242 runs on the new state, then the new one again ----
console.log('-- [9e] e2e: a winner of two new-rule editions in a row --');
{
  const K1 = wkAdd(K, 1), K2 = wkAdd(K, 2);
  const W = makeWorld(namesK, [K, K1, K2]);
  for (const [n, s] of [[1, 900], [2, 800], [3, 700]]) putRow(weekBoard(W, K, 1), SID(n), s);
  for (const [n, s] of [[1, 950], [4, 850], [5, 750]]) putRow(weekBoard(W, K1, 1), SID(n), s);
  const a = runW(W, soloK(), envAt(K1));
  const Wa = applyRun(W, a);
  const b = runW(Wa, a.state.SOLO_FILE, envAt(K2));
  const Wb = applyRun(Wa, b);
  const c = runW(Wb, b.state.SOLO_FILE, envAt(K2));
  const honorOf = (r, sid) => r.posts.filter((p) => new RegExp('leaderboardid=' + BOARD.honor + '(&|$)').test(p.body) && fieldOf(p, 'steamid') === sid);
  const lastHonor = (r, sid) => { const ps = honorOf(r, sid), l = ps[ps.length - 1]; return l ? (/Delete/.test(l.url) ? 'del' : 'set ' + fieldOf(l, 'score')) : 'none'; };
  const hallSets = (r, sid) => posts(r, BOARD.hall).filter((p) => fieldOf(p, 'steamid') === sid);
  T('[9e] K then K+1 both held, SID(1) champion of both: his last honor post in the K+1 run is the K+1 row (no delete after it); the K-only winners deleted', a.code === 0 && b.code === 0 && lastHonor(b, SID(1)) === 'set ' + K1 && lastHonor(b, SID(2)) === 'del' && lastHonor(b, SID(3)) === 'del', [1, 2, 3].map((n) => lastHonor(b, SID(n))).join(' / '));
  const hs = hallSets(b, SID(1)), dec = hs.length ? v.cupHallDecode(Number(fieldOf(hs[0], 'score')), S.postDetails(hs[0].body)) : null;
  T('[9e] his record rewritten once in that run: two titles (two editions, champion both times)', hs.length === 1 && dec && dec.total === 2 && dec.entries.length === 2 && dec.entries.every((e) => e.place === 1 && e.pc === 1) && dec.entries[0].ed === dec.entries[1].ed + 1, JSON.stringify(dec));
  T('[9e] the run after: nothing written for anyone (honor and record current)', c.code === 0 && posts(c, BOARD.hall).length === 0 && posts(c, BOARD.honor).length === 0 && posts(c, BOARD.honor, 'DeleteLeaderboardScore').length === 0, cupLines(c));
  PRIV.push(['[9e] K settled', a], ['[9e] K+1 settled', b], ['[9e] current', c]);
}
console.log('-- [9f] e2e: rollback (the job before O1242 on the new state, then the new job again) --');
{
  // the job before this push = the reconcile job of the branch base, whole (validate.js, its modules, the files it reads beside the
  //   code), from test/fixtures/cup-o1242-old-job.b64.txt (test/lib/old-job.js; main right under the push, made again after
  //   every rebase; the same old code gives the same bundle). Not "the commit before the first O1242 one": the cup-honor commit for
  //   lagging reads sits between and goes out with the same push, for every week. Unpacked into a temp dir and run there, so it
  //   loads its own modules: a later change to a module of this tree cannot turn the drill red (review 2026-12-08, suggestion E).
  //   Runs in pretest (GITHUB_WORKFLOW pretest) or with CUP_ROLLBACK_TEST=1, red there when the bundle is missing; not in the
  //   reconcile job (its test step gates settlement). Retire it -- this section, [9i], the bundle and test/lib/old-job.js -- on
  //   2027-01-31, once the rollback window of the 12-19 push is long past (by a commit that deletes them; nothing goes red by itself).
  const wantOld = process.env.GITHUB_WORKFLOW === 'pretest' || process.env.CUP_ROLLBACK_TEST === '1';
  const OldJob = require('./lib/old-job.js'), OLDFX = OldJob.DEFAULT_OUT;
  let oldScript = null, oldTmp = null;
  if (wantOld && fs.existsSync(OLDFX)) {
    oldTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cup-old-job-')); const info = OldJob.unpack(OLDFX, oldTmp); oldScript = path.join(oldTmp, 'validate.js');
    const reqs = Array.from(fs.readFileSync(oldScript, 'utf8').matchAll(/require\(\s*'\.\/([^']+)'\s*\)/g), (m) => m[1]);
    T('[9f] the old job is whole: the bundle ' + info.id + ' (' + info.files.length + ' files) holds every module its validate.js loads (' + reqs.length + '), unpacked into a temp dir', reqs.length > 10 && reqs.every((r) => fs.existsSync(path.join(oldTmp, r))) && !fs.existsSync(path.join(oldTmp, 'test')), reqs.filter((r) => !fs.existsSync(path.join(oldTmp, r))).join(' '));
  }
  if (!wantOld) ok('[9f] not run here: runs in pretest (or CUP_ROLLBACK_TEST=1) only -- the reconcile job gates settlement on this suite');
  else if (!oldScript) bad('[9f] the job before O1242 is missing: ' + OLDFX);
  else {
    // the new state of [8] (production names): p4 in week V2_FROM, records + hallw, cf + ed, a carrier tail; the old job runs a week later
    const Wn = applyRun(E8.W, E8.r1);
    const wkO = wkAdd(E8.W1, 2), wkN = wkAdd(E8.W1, 3);
    const fed = JSON.parse(JSON.stringify(E8.r1.state.SOLO_FILE));   // + the new keys the new job may hold (chains, holds, revoked entries, F3 memory)
    fed.cup.cy = { 2: { to: wkO, from: [wkAdd(E8.W1, 1)], x: [['p0', 1]], g: [['p1', 2]], next: 0 } }; fed.cup.cc = [{ pc: 3, to: E8.W1, from: [E8.W0], x: [], next: 0 }];
    fed.cup.hallh = { p2: 1 }; fed.cup.hallx = { p3: [[1, 1, 1]] }; fed.cup.hallf = { p7: [1765000000000, 0] }; fed.cup.hbu = 1; fed.cup.hrn = 1234567; fed.cup.w[E8.W1].rh = [[1, 5, 'p4']]; fed.cup.hw = Object.assign({}, fed.cup.hw, { gone: { p5: 1 }, del: { p6: 1 } });
    const o = S.runCron(S.shardBoards([], Wn.boards), { SOLO_FILE: fed }, { SEASON_NOW: midweek(wkO) }, oldScript, 'cup-rules-old');
    const co = cupOf(o);
    const honorO = posts(o, BOARD.honor);
    T('[9f] the old job on the new state: exits 0, settles the next week, writes no honor row with a place 4, deletes nothing of the record board', o.code === 0 && co.s === wkAdd(E8.W1, 1) && honorO.every((p) => S.postDetails(p.body).slice(2).every((x) => (x & 0xff) <= 3)) && posts(o, BOARD.hall, 'DeleteLeaderboardScore').length === 0 && posts(o, BOARD.hall).length === 0, o.out.split('\n').filter((l) => /cup/.test(l)).join(' | ').slice(0, 600));
    T('[9f] ... the new keys stay as they were (record memory, cf / ed, the 4th place of week V2_FROM, chains, holds, revoked entries, the check / ban-wait stamps)', JSON.stringify(co.hall) === JSON.stringify(fed.cup.hall) && JSON.stringify(co.hallw) === JSON.stringify(fed.cup.hallw) && JSON.stringify(co.hallf) === JSON.stringify(fed.cup.hallf) && co.cf === fed.cup.cf && co.ed === fed.cup.ed && co.hrn === fed.cup.hrn && co.hbu === fed.cup.hbu && JSON.stringify(co.w[E8.W1].p4) === JSON.stringify(fed.cup.w[E8.W1].p4) && JSON.stringify(co.cy) === JSON.stringify(fed.cup.cy) && JSON.stringify(co.cc) === JSON.stringify(fed.cup.cc) && JSON.stringify(co.hallh) === JSON.stringify(fed.cup.hallh) && JSON.stringify(co.hallx) === JSON.stringify(fed.cup.hallx) && JSON.stringify(co.w[E8.W1].rh) === JSON.stringify(fed.cup.w[E8.W1].rh), JSON.stringify(Object.keys(co)));
    const n = S.runCron(S.shardBoards([], applyRun(Wn, o).boards), { SOLO_FILE: o.state.SOLO_FILE }, { SEASON_NOW: midweek(wkN) }, null, 'cup-rules');
    const cn = cupOf(n);
    T('[9f] the new job again: the week the old job settled gets its edition from its held bits (none held = 0), logged; no record rewrite', n.code === 0 && cn.w[wkAdd(E8.W1, 1)].ed === 0 && cn.ed === cupOf(E8.r1).ed && /was settled by an older job/.test(n.out) && posts(n, BOARD.hall).length === 0, n.out.split('\n').filter((l) => /cup/.test(l)).join(' | ').slice(0, 600));
    PRIV.push(['[9f] old job', o], ['[9f] new job again', n]);
    if (oldTmp) { try { fs.rmSync(oldTmp, { recursive: true, force: true }); } catch (e) {} }
  }
}

// ---- [9g] e2e: the code lands after the old job already settled week V2_FROM (a late push): nothing is taken back or recounted ----
console.log('-- [9g] e2e: landing after the effective week was settled by the old rules --');
{
  const V = C.V2_FROM, V1 = wkAdd(V, 1), V2 = wkAdd(V, 2);
  const names = { cup: 'endless_cup', honor: 'endless_cup_honor', hall: 'endless_cup_hall' };
  const W = makeWorld(names, [V, V1, V2]);
  const duoT = (b, n, base) => { for (let i = 0; i < n; i++) { const a = SID(base + 2 * i), c = SID(base + 1 + 2 * i), s = 600 - i; putRow(b, a, s, team([a, c], s)); putRow(b, c, s, team([a, c], s)); } };
  for (const r of soloRows(C.THR_SOLO, null, 600)) putRow(weekBoard(W, V, 1), r.sid, r.score);
  duoT(weekBoard(W, V, 2), 12, 700);                     // 12 duo teams in week V: held under the new rules, short under the old 15
  for (const r of soloRows(C.THR_SOLO, null, 800)) putRow(weekBoard(W, V1, 1), r.sid, r.score);
  duoT(weekBoard(W, V1, 2), 10, 900);
  // the old job settled week V (its verdict: no p4, no edition field; duo short under 15)
  const rowsOf = (b) => b.entries.map((e) => ({ sid: e.steamID, score: e.score, det: e.details }));
  const oldV = v.cupPidVerdict(v.cupVerdict({ 1: rowsOf(weekBoard(W, V, 1)), 2: rowsOf(weekBoard(W, V, 2)) }, { solo: C.THR_SOLO, team: C.THR_TEAM_V1, podium: C.PODIUM }, null));
  const solo = { runs: {}, wait: {}, ms: {}, held: {}, hist: {}, cup: { s: V, w: { [wkAdd(V, -1)]: { n: [0, 0, 0, 0], h: [1, 0, 0, 0], pod: {} }, [V]: JSON.parse(JSON.stringify(oldV)) } } };
  const g1 = runW(W, solo, { SEASON_NOW: midweek(V1) });
  const c1 = cupOf(g1), car1 = carrierOf(g1);
  T('[9g] the first run of the new job (week V + 1): week V stays as the old job settled it (no 4th place, no edition, duo still short), no title written',
    g1.code === 0 && JSON.stringify(c1.w[V]) === JSON.stringify(oldV) && !('p4' in c1.w[V]) && !('ed' in c1.w[V]) && c1.w[V].h[1] === 0 && posts(g1, BOARD.hall).length === 0 && !c1.hall, cupLines(g1));
  T('[9g] ... the carry rule starts with week V + 1 (cf), the edition count at the clock edition of week V (not recounted), the carrier tail says so with this week\'s team threshold 10',
    c1.cf === V1 && c1.ed === v.cupEdition(V) && car1 && car1.carryFrom === V1 && car1.ed === v.cupEdition(V) && car1.thrTeam === 10 && v.cupEditionOfWeek(c1, V) === v.cupEdition(V), JSON.stringify(car1));
  const g2 = runW(applyRun(W, g1), g1.state.SOLO_FILE, { SEASON_NOW: midweek(V2) });
  const c2 = cupOf(g2), vV1 = c2.w[V1] || {};
  const hallBy = {}; for (const p of posts(g2, BOARD.hall)) hallBy[fieldOf(p, 'steamid')] = v.cupHallDecode(Number(fieldOf(p, 'score')), S.postDetails(p.body));
  T('[9g] the next settle (week V + 1) by the new rules: duo held with 10 teams, a 4th place, titles of edition V + 1\'s clock number, nobody of week V titled',
    g2.code === 0 && vV1.h && vV1.h[1] === 1 && vV1.p4 && vV1.p4[1] && vV1.p4[1].length === 1 && vV1.ed === v.cupEdition(V1) && Object.keys(hallBy).length === 12 && Object.values(hallBy).every((d) => d.entries.every((e) => e.ed === v.cupEdition(V1))) && !Object.keys(hallBy).some((s) => Number(s.slice(-4)) >= 600 && Number(s.slice(-4)) < 800),
    cupLines(g2));
  PRIV.push(['[9g] late landing', g1], ['[9g] next settle', g2]);
  // mutant: the carry week taken from the constant alone (no "not before the next week to settle") -> week V recounted by the new job
  const SRCG = fs.readFileSync(path.join(__dirname, '..', 'validate.js'), 'utf8');
  const fromG = '  return Math.max(CUP.CARRY_FROM, cup && cup.s != null ? cupNextWeek(cup.s) : 0);\n';
  if (SRCG.split(fromG).length !== 2) bad('[9g] mutant: anchor not found exactly once');
  else {
    const script = path.join(__dirname, '..', '.mutant-cup-rules-late-' + process.pid + '.js');
    try {
      fs.writeFileSync(script, SRCG.replace(fromG, () => '  return CUP.CARRY_FROM;\n'));
      const m = cupOf(runW(W, solo, { SEASON_NOW: midweek(V1) }, script));
      T('[9g] mutant (the carry week from the constant alone: a week the old job settled gets recounted) is caught', 'ed' in ((m.w || {})[V] || {}) || m.cf !== V1, JSON.stringify({ cf: m.cf, ed: m.ed }));
    } finally { try { fs.unlinkSync(script); } catch (e) {} }
  }
}

// ---- [9h] e2e: three short weeks in a row (the chain starts over each week, nothing lost); result 27 on a copy / on a record row ----
console.log('-- [9h] e2e: a long run of short weeks; result 27 --');
{
  const K1 = wkAdd(K, 1), K2 = wkAdd(K, 2), K3 = wkAdd(K, 3), K4 = wkAdd(K, 4);
  const env4 = (w, extra) => envAt(w, Object.assign({ CUP_THR_SOLO: '4' }, extra || {}));
  const on = (id) => (p) => new RegExp('leaderboardid=' + id + '(&|$)').test(p.body);
  // one new player a week, 4 needed: K (1) -> K+1 (2) -> K+2 (3) short, K+3 (4) held; skip = posts the next run must not see (a copy lost)
  const chain4 = (script, skip, rc) => {
    let W = makeWorld(namesK, [K, K1, K2, K3, K4]);
    putRow(weekBoard(W, K, 1), SID(1), 900);
    const out = { runs: [] };
    let st = soloK();
    for (const [n, wk, sc] of [[2, K1, 800], [3, K2, 700], [4, K3, 600], [0, K4, 0]]) {
      const r = runW(W, st, env4(wk, rc && wk === K1 ? { STUB_POST_RC: JSON.stringify(rc) } : null), script);
      out.runs.push(r); st = r.state.SOLO_FILE;
      W = applyRun(W, r, skip);
      if (n) putRow(weekBoard(W, wk, 1), SID(n), sc);
    }
    return out;
  };
  const ok4 = chain4(null, null);
  const cs = ok4.runs.map(cupOf);
  T('[9h] three short weeks: the chain starts over from the last week each time (one board to read), copies all landed', ok4.runs.every((r) => r.code === 0) && JSON.stringify(cs[1].cy[1].from) === JSON.stringify([K1]) && JSON.stringify(cs[2].cy[1].from) === JSON.stringify([K2]), JSON.stringify(cs.map((c) => (c.cy || {})[1] && c.cy[1].from)));
  T('[9h] the fourth week held with all four: the week-K player still counted (1st), the 4th place in p4, edition = start + 1', cs[3].w[K3].h[0] === 1 && cs[3].w[K3].n[0] === 4 && cs[3].w[K3].pod[1][0][2][0] === v.pid(SID(1)) && cs[3].w[K3].p4[1][0][2][0] === v.pid(SID(4)) && cs[3].w[K3].ed === v.cupEdition(K) , cupLines(ok4.runs[3]));
  const lost = chain4(null, on(1011));   // the copies into K+1 never show (a lagging board): K+1 must not start over
  const cl = lost.runs.map(cupOf);
  T('[9h] the copies into K+1 never show: the chain keeps week K (does not start over), the fourth week still counts the week-K player', JSON.stringify(cl[1].cy[1].from) === JSON.stringify([K, K1]) && cl[3].w[K3].h[0] === 1 && cl[3].w[K3].pod[1].some((e) => e[2][0] === v.pid(SID(1))), JSON.stringify(cl.map((c) => (c.cy || {})[1] && c.cy[1].from)));
  PRIV.push(['[9h] chain of four', ok4.runs[3]], ['[9h] chain, copies lost', lost.runs[3]]);
  // result 27 on the copy of the week-K player (he no longer owns the app): not owed again, the chain starts over all the same
  const r27 = chain4(null, on(1011), { ['endless_comp_solo_w' + K1]: 27 });
  const c27 = r27.runs.map(cupOf);
  T('[9h] a copy answered 27: remembered in the chain (g, pid), logged; next week the chain starts over (that row can never be there)', JSON.stringify((c27[0].cy[1].g || []).map((e) => [e[0], e[1]])) === JSON.stringify([[v.pid(SID(1)), 900]]) && /answered result 27 \(no longer owns the app\) -- his carried row is not copied/.test(r27.runs[0].out) && JSON.stringify(c27[1].cy[1].from) === JSON.stringify([K1]) && !c27[1].cy[1].g, JSON.stringify(c27.map((c) => (c.cy || {})[1])));
  PRIV.push(['[9h] copy 27', r27.runs[0]], ['[9h] copy 27, next week', r27.runs[1]]);
  // result 27 on a record row: held a day (not retried every run), then tried again
  const env8 = { SEASON_NOW: midweek(wkAdd(E8.W1, 1)) };
  const h1 = runW(E8.W, E8.solo0, Object.assign({ STUB_POST_RC: JSON.stringify({ endless_cup_hall: 27 }) }, env8));
  const ch1 = cupOf(h1);
  T('[9h] record rows answered 27: none remembered as written, all held (hallh), logged (no warning per row)', h1.code === 0 && posts(h1, BOARD.hall).length === 12 && !Object.keys(ch1.hallw || {}).length && Object.keys(ch1.hallh || {}).length === 12 && /his record is tried again in a day/.test(h1.out), cupLines(h1).slice(0, 400));
  const Wh = applyRun(E8.W, h1, on(BOARD.hall));
  const h2 = runW(Wh, h1.state.SOLO_FILE, env8);
  T('[9h] the next run: no record write (held for a day), said once', h2.code === 0 && posts(h2, BOARD.hall).length === 0 && /12 record\(s\) held for a day/.test(h2.out), cupLines(h2));
  const late = JSON.parse(JSON.stringify(h1.state.SOLO_FILE)); for (const k of Object.keys(late.cup.hallh)) late.cup.hallh[k] -= 25 * 3600000;
  const h3 = runW(Wh, late, env8);
  T('[9h] a day on: tried again (written, the hold cleared)', h3.code === 0 && posts(h3, BOARD.hall).length === 12 && !Object.keys(cupOf(h3).hallh || {}).length && Object.keys(cupOf(h3).hallw || {}).length === 12, cupLines(h3));
  PRIV.push(['[9h] record 27', h1], ['[9h] record held', h2], ['[9h] record retried', h3]);
  // mutants
  const SRCV = fs.readFileSync(path.join(__dirname, '..', 'validate.js'), 'utf8');
  for (const [label, from, to, check] of [
    ['the chain starts over even when a copy is missing (rows lost)', '  const from = (full || !open) ? [wk | 0] : (open.from || []).concat([wk | 0]);\n', '  const from = [wk | 0];\n',
      (s) => { const c = cupOf(chain4(s, on(1011)).runs[3]); return !(c.w && c.w[K3] && c.w[K3].pod && c.w[K3].pod[1] && c.w[K3].pod[1].some((e) => e[2][0] === v.pid(SID(1)))); }],
    ['a row that cannot be copied keeps the chain from starting over', 'cupMergeRows([own || []], x), open.g).length === 0;', 'cupMergeRows([own || []], x)).length === 0;',
      (s) => { const c = cupOf(chain4(s, on(1011), { ['endless_comp_solo_w' + K1]: 27 }).runs[1]); return JSON.stringify(((c.cy || {})[1] || {}).from) !== JSON.stringify([K1]); }],
    ['a record answered 27 retried on every run', 'if (held.length) x.ops = x.ops.filter((o) => held.indexOf(o) < 0);', 'if (false) x.ops = x.ops.filter((o) => held.indexOf(o) < 0);',
      (s) => posts(runW(Wh, h1.state.SOLO_FILE, env8, s), BOARD.hall).length > 0],
  ]) {
    if (SRCV.split(from).length !== 2) { bad('[9h] mutant ' + label + ': anchor not found exactly once'); continue; }
    const script = path.join(__dirname, '..', '.mutant-cup-rules-9h-' + process.pid + '.js');
    try { fs.writeFileSync(script, SRCV.replace(from, () => to)); T('[9h] mutant (' + label + ') is caught', check(script)); }
    finally { try { fs.unlinkSync(script); } catch (e) {} }
  }
}

// ---- [9i] old / new on the same cup world (the replay worlds hold no cup board): every difference listed and explained ----
console.log('-- [9i] old / new side by side on a world with cup boards --');
{
  // the same job before O1242 as [9f] (fixture, pretest or CUP_ROLLBACK_TEST=1 only, red there when missing; retired with [9f])
  const wantOld = process.env.GITHUB_WORKFLOW === 'pretest' || process.env.CUP_ROLLBACK_TEST === '1';
  const OldJob = require('./lib/old-job.js'), OLDFX = OldJob.DEFAULT_OUT;
  let oldScript = null, oldTmp = null;
  if (wantOld && fs.existsSync(OLDFX)) { oldTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cup-old-job-9i-')); OldJob.unpack(OLDFX, oldTmp); oldScript = path.join(oldTmp, 'validate.js'); }
  if (!wantOld) ok('[9i] not run here: runs in pretest (or CUP_ROLLBACK_TEST=1) only -- the reconcile job gates settlement on this suite');
  else if (!oldScript) bad('[9i] the job before O1242 is missing: ' + OLDFX);
  else {
    const W0 = E8.W0, W1 = E8.W1;
    const honorSet = (r) => posts(r, BOARD.honor).map((p) => fieldOf(p, 'steamid') + '=' + fieldOf(p, 'score') + ':' + JSON.stringify(S.postDetails(p.body))).sort();
    const runBoth = (w, solo, env) => [S.runCron(S.shardBoards([], w.boards), { SOLO_FILE: solo }, env, oldScript, 'cup-rules-old'), runW(w, solo, env)];
    // 1. the week before V2_FROM, settled in V2_FROM's week (the first week of the new rules)
    const [o1, n1] = runBoth(E8.W, E8.solo0, { SEASON_NOW: midweek(W1) });
    const co1 = cupOf(o1), cn1 = cupOf(n1), car = (r) => { const c = carrierOf(r); return c ? [c.week, c.thrSolo, c.thrTeam, c.podium, c.n, c.held, c.settled, c.ed, c.carryFrom] : null; };
    T('[9i] week V2_FROM - 1: old and new settle it alike (verdict, honor rows), the same posts to the honor board', o1.code === 0 && n1.code === 0 && JSON.stringify(co1.w[W0]) === JSON.stringify(cn1.w[W0]) && JSON.stringify(honorSet(o1)) === JSON.stringify(honorSet(n1)) && honorSet(n1).length > 0, JSON.stringify([co1.w[W0], cn1.w[W0]]).slice(0, 300));
    const ca = car(o1), cb = car(n1);
    T('[9i] ... the carrier differs only where O1242 says: this week\'s team threshold 15 -> 10 and the tail (editions so far, the carry week)', JSON.stringify([ca[0], ca[1], ca[3], ca[4], ca[5], ca[6]]) === JSON.stringify([cb[0], cb[1], cb[3], cb[4], cb[5], cb[6]]) && ca[2] === 15 && cb[2] === 10 && ca[7] === null && cb[7] === v.cupEdition(W1) - 1 && cb[8] === W1, JSON.stringify([ca, cb]));
    // (hrn: the record board is on Steam in this world, so its read-back check runs on its 6 h timer with no record too -- it would
    //   warn of rows a lost memory left there -- and stamps when it is due next; review B)
    T('[9i] ... the new state only adds cf / ed and the record check\'s next time (no record, nothing for the old week)', JSON.stringify(Object.keys(cn1).filter((k) => !(k in co1)).sort()) === JSON.stringify(['cf', 'ed', 'hrn']) && !cn1.hall && posts(n1, BOARD.hall).length === 0, JSON.stringify(Object.keys(cn1)));
    // 2. week V2_FROM settled: the differences are the new rules, nothing else
    const [o2, n2] = runBoth(applyRun(E8.W, o1), o1.state.SOLO_FILE, { SEASON_NOW: midweek(wkAdd(W1, 1)) });
    const co2 = cupOf(o2), cn2 = cupOf(n2);
    const ho = honorSet(o2), hn = honorSet(n2);
    const onlyNew = hn.filter((x) => ho.indexOf(x) < 0), onlyOld = ho.filter((x) => hn.indexOf(x) < 0);
    T('[9i] week V2_FROM: solo the same both ways (held, podium, honor rows); duo 10 teams held only under the new rules', JSON.stringify(co2.w[W1].pod[1]) === JSON.stringify(cn2.w[W1].pod[1]) && co2.w[W1].h[1] === 0 && cn2.w[W1].h[1] === 1 && co2.w[W1].h[2] === 0 && cn2.w[W1].h[2] === 0, JSON.stringify([co2.w[W1].h, cn2.w[W1].h]));
    T('[9i] ... honor rows: every old row also new; the new-only rows are exactly the duo podium (3 teams x 2 = 6, places 1-3, duo family)', onlyOld.length === 0 && onlyNew.length === 6 && onlyNew.every((x) => /:\[\d+,\d+,(513|514|515)\]$/.test(x)), JSON.stringify(onlyNew));
    T('[9i] ... and only the new job: the 4th places (p4), the edition count, 12 record rows', !('p4' in co2.w[W1]) && cn2.w[W1].p4 && cn2.w[W1].ed === v.cupEdition(W1) && posts(o2, BOARD.hall).length === 0 && posts(n2, BOARD.hall).length === 12, JSON.stringify(cn2.w[W1].p4));
    PRIV.push(['[9i] new, week before', n1], ['[9i] new, week V2_FROM', n2]);
    if (oldTmp) { try { fs.rmSync(oldTmp, { recursive: true, force: true }); } catch (e) {} }
  }
}

// ---- [9j] e2e: a carried best is never written lower by the week write (review question, 2026-12-08) ----
console.log('-- [9j] e2e: the week write never goes below a carried row --');
{
  const attest = require(path.join(__dirname, '..', 'attest.js'));
  const W = 202650, P0 = wkAdd(W, -1), SEED = 9;
  const rec7 = (hash, seat, ros, ed) => { const d = [0xB1, 3, 7, hash | 0, SEED, seat, 0, 0, ros.length, 900]; for (let i = 0; i < ros.length; i++) d.push([400, 300][i]); d.push(0); for (const s of ros) { const p = S.sidPair(s); d.push(p[0], p[1]); } d.push(0, ed | 0, 0, 0, 0, attest.SEG_COMP); return d; };
  const start7 = (hash, seat, ros) => { const d = [0xB2, 1, 7, hash | 0, SEED, seat, 0, 0, ros.length, 0]; for (let i = 0; i < ros.length; i++) d.push(0); d.push(0); for (const s of ros) { const p = S.sidPair(s); d.push(p[0], p[1]); } return d; };
  const A = SID(81), B = SID(82), C = SID(83), D = SID(84), ros = [A, B];
  const recs = ros.map((sid, i) => ({ sid, d: start7(0x7b01, i, ros) })).concat(ros.map((sid, i) => ({ sid, d: rec7(0x7b01, i, ros, 5) })));
  const H = v.packEndlessScore(9, 1000), Plow = v.packEndlessScore(5, 700);
  // A + B carried a deeper run from last week (on P0's board); this week's board does not show the copy yet (a lagging read)
  const mkBoards = (rs, extra, carried) => S.shardBoards(rs, [
    { id: 5, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] }, { id: 7, name: 'points', entries: [] },
    { id: BOARD.cp, name: 'cp_bank', entries: [A, B, C, D].map((s) => ({ steamID: s, score: 1000 })) }, { id: 9, name: 'trust_tier', entries: [] }, { id: 10, name: 'report_box', entries: [] },
    { id: 15, name: 'endless_board', entries: [] }, { id: 11, name: 'endless_board_trio', entries: [] }, { id: 12, name: 'endless_board_quad', entries: [] },
    { id: BOARD.compSolo, name: 'endless_comp_solo', entries: [] }, { id: BOARD.compDuo, name: 'endless_comp_duo', entries: [] }, { id: BOARD.compTrio, name: 'endless_comp_trio', entries: [] }, { id: BOARD.compQuad, name: 'endless_comp_quad', entries: [] },
    { id: BOARD.vgate, name: 'version_gate', entries: [{ steamID: CARRIER, score: 2026100101 }] },
    { id: BOARD.cup, name: 'endless_cup', entries: [] }, { id: BOARD.honor, name: 'endless_cup_honor', entries: [] }, { id: BOARD.hall, name: 'endless_cup_hall', entries: [] },
    { id: 3002, name: 'endless_comp_duo_w' + P0, entries: ros.map((sid) => ({ steamID: sid, score: carried || H, details: [carried || H, 0].concat(v.teamBlock(ros)) })) },
  ].concat(extra || []));
  const boards = mkBoards(recs);
  const solo = { runs: {}, wait: {}, ms: {}, held: {}, hist: {}, cup: { s: P0, cf: P0, ed: v.cupEdition(P0) - 1, w: { [P0]: { n: [0, 1, 0, 0], h: [0, 0, 0, 0], pod: {}, p4: {}, ed: 0 } }, wb: { [P0]: { 2: 3002 } }, cy: { 2: { to: W, from: [P0], x: [], next: Date.now() + 1e9 } } } };
  const adv = (state, ms) => { const f = S.advance(state, ms); const so = f.SOLO_FILE; if (so && so.wait) for (const k of Object.keys(so.wait)) if (so.wait[k] && so.wait[k].t0) so.wait[k].t0 -= ms; return f; };
  const go = (script) => {
    const r1 = S.runCron(boards, { SOLO_FILE: solo }, { SEASON_NOW: midweek(W) }, script || null, 'cup-rules');
    return S.runCron(boards, adv(r1.state, 10 * 60000), { SEASON_NOW: midweek(W) }, script || null, 'cup-rules');
  };
  // this week's duo board is not on Steam yet: any write to it creates it first (a weekly best that only waits logs too, so posts only)
  const wroteWeek = (r) => r.posts.some((p) => /FindOrCreateLeaderboard/.test(p.url) && new RegExp('name=endless_comp_duo_w' + W + '(&|$)').test(p.body));
  const WN = 'endless_comp_duo_w' + W;
  const ewW = (rr, s) => ((((rr.state.PENDING_WRITES_FILE || {})[v.pid(s)] || {}).ew) || {})[WN] || null;
  const r = go();
  T('[9j] a shallower duo run of A + B this week (' + Plow + ' < carried ' + H + '): settled, but not written to this week\'s board (the carried rows laid over the read)', r.code === 0 && /endless-comp settle/.test(r.out) && !wroteWeek(r) && /carried row\(s\) of size 2 laid over this week's board read/.test(r.out), r.out.split('\n').filter((l) => /weekly best|laid over|endless-comp settle/.test(l)).join(' | '));
  PRIV.push(['[9j] carried best kept', r]);
  // the source board unreadable: that family's week writes are skipped this run (not written below the unknown carried row), said so
  const goF = (bds, failName, script) => { const env = { SEASON_NOW: midweek(W), STUB_FAIL: JSON.stringify({ [failName || 'endless_comp_duo_w' + P0]: 500 }) }; const r1 = S.runCron(bds || boards, { SOLO_FILE: solo }, env, script || null, 'cup-rules'); return S.runCron(bds || boards, adv(r1.state, 10 * 60000), env, script || null, 'cup-rules'); };
  const rf = goF();
  T('[9j] the carry source board unreadable: the duo run settles, nothing written to this week\'s board (only that family), warned', rf.code === 0 && /endless-comp settle/.test(rf.out) && !wroteWeek(rf) && /cup carry: size 2 source board read failed[^\n]*-- its weekly rows wait for the next run/.test(rf.out), rf.out.split('\n').filter((l) => /weekly|cup carry/.test(l)).join(' | ').slice(0, 300));
  PRIV.push(['[9j] source unreadable', rf]);
  // O1242 (coordinator, 2026-12-08): that run's weekly best is not lost -- it waits (Q319); the next run, the boards read, weighs it
  //   against the row read and his carried rows and writes it only where higher. Before, it was dropped (O180's read failure too).
  T('[9j] ... and the weekly best of A and B waits for the next run (Q319), not dropped', [ewW(rf, A) && ewW(rf, A).v, ewW(rf, B) && ewW(rf, B).v].join() === [Plow, Plow].join(), JSON.stringify([ewW(rf, A), ewW(rf, B)]));
  // the rest with this week's board on Steam (empty, listed): a write to it is a SetLeaderboardScore on 3003
  const WB = [{ id: 3003, name: WN, entries: [] }];
  const wrote3003 = (rr) => S.setPosts(rr, 3003).map((p) => (/steamid=(\d+)/.exec(p.body) || [])[1] + ':' + (/score=(-?\d+)/.exec(p.body) || [])[1]).sort().join();
  const ab = (sc) => [A + ':' + sc, B + ':' + sc].sort().join();
  const next = (bds, rr, script) => S.runCron(bds, adv(rr.state, 10 * 60000), { SEASON_NOW: midweek(W) }, script || null, 'cup-rules');
  const lines = (rr, re) => rr.out.split('\n').filter((l) => re.test(l)).join(' | ').slice(0, 400);
  // another duo match (C + D): makes a run that has it fresh a settling one
  const rosCD = [C, D];
  const recsCD = rosCD.map((sid, i) => ({ sid, d: start7(0x7b03, i, rosCD) })).concat(rosCD.map((sid, i) => ({ sid, d: rec7(0x7b03, i, rosCD, 5) })));
  // (a) under the carried row, the next run quiet (no fresh match): the retry weighs his carried row too -- the wait ends, no write
  const bS = mkBoards(recs, WB), rs = goF(bS), rs3 = next(bS, rs);
  T('[9j] (a) source unreadable: ' + Plow + ' waits, nothing written to this week\'s board', rs.code === 0 && wrote3003(rs) === '' && ewW(rs, A) && (ewW(rs, A).v | 0) === Plow, lines(rs, /weekly|cup carry/));
  T('[9j] (a) next run quiet, the source read: his carried row ' + H + ' counts as his row -- the wait ends, nothing written below it', rs3.code === 0 && /no fresh matches, skip/.test(rs3.out) && wrote3003(rs3) === '' && !ewW(rs3, A) && !ewW(rs3, B) && rs3.out.includes('his carried row ' + H + ' over the row (none) (O1242)') && rs3.out.includes('on ' + WN + ' found on the board: row ' + H), lines(rs3, /endless best/));
  PRIV.push(['[9j] (a) waits', rs], ['[9j] (a) quiet retry', rs3]);
  // (a2) the next run quiet but the source board still unreadable: the retry cannot weigh the carried row -- the write waits
  const nextF = (bds, rr, failName, script) => S.runCron(bds, adv(rr.state, 10 * 60000), { SEASON_NOW: midweek(W), STUB_FAIL: JSON.stringify({ [failName]: 500 }) }, script || null, 'cup-rules');
  const SRC_P0 = 'endless_comp_duo_w' + P0, rs3f = nextF(bS, rs, SRC_P0);
  T('[9j] (a2) next run quiet, the source still unreadable: nothing written, the wait stays (warned)', rs3f.code === 0 && /no fresh matches, skip/.test(rs3f.out) && wrote3003(rs3f) === '' && ewW(rs3f, A) && (ewW(rs3f, A).v | 0) === Plow && new RegExp('endless best retry of \\S+ on ' + WN + ': row read failed[^\\n]*-- waits').test(rs3f.out), lines(rs3f, /endless best/));
  PRIV.push(['[9j] (a2) quiet retry, source unreadable', rs3f]);
  // (a3) not covered (O1242 follow-up, coordinator 2026-12-08): still waiting when the week ends -> dropped, but said apart -- the
  //   warning's tail and the run summary's own count (weekly bests lost at the week's turn), on a quiet run and on a settling one
  const W2 = wkAdd(W, 1), lostOf = (rr) => { const m = /weekly bests lost at the week's turn[^|]*\| ([^|]*) \|/.exec(rr.summary || ''); return m ? m[1].split(' / ').pop().trim() : null; };
  const turnQ = S.runCron(bS, adv(rs.state, 10 * 60000), { SEASON_NOW: midweek(W2) }, null, 'cup-rules');
  const turnS = S.runCron(mkBoards(recs.concat(recsCD), WB), adv(rs.state, 10 * 60000), { SEASON_NOW: midweek(W2) }, null, 'cup-rules');
  const lostRe = new RegExp('on ' + WN + ' dropped: no longer a board this job writes[^\\n]*a Gold Rush Cup week ended with it waiting: that weekly best is LOST', 'g');
  T('[9j] (a3) still waiting when the week ends: dropped, the warning says the weekly best is LOST, the run summary counts it (quiet run / settling run)', [turnQ, turnS].every((rr) => rr.code === 0 && (rr.out.match(lostRe) || []).length === 2 && lostOf(rr) === '2' && !ewW(rr, A) && !ewW(rr, B)) && /no fresh matches, skip/.test(turnQ.out) && !/no fresh matches, skip/.test(turnS.out), [lostOf(turnQ), lostOf(turnS)].join() + ' | ' + lines(turnS, /dropped/));
  PRIV.push(['[9j] (a3) week turn, quiet', turnQ], ['[9j] (a3) week turn, settling', turnS]);
  // (b) the same wait, the next run settling another match (the settle path): the carried rows laid over the read -- no write of A / B
  const rs3b =next(mkBoards(recs.concat(recsCD), WB), rs);
  const abOf = (rr) => S.setPosts(rr, 3003).filter((p) => [A, B].includes((/steamid=(\d+)/.exec(p.body) || [])[1])).length;
  T('[9j] (b) next run settles another match: the waiting ' + Plow + ' meets the laid carried row ' + H + ' -- the wait ends, A / B not written', rs3b.code === 0 && !/no fresh matches, skip/.test(rs3b.out) && abOf(rs3b) === 0 && !ewW(rs3b, A) && !ewW(rs3b, B) && new RegExp('on ' + WN + ' \\(' + Plow + ', \\d+ tries\\) found on the board: row ' + H).test(rs3b.out), lines(rs3b, /endless best|weekly/));
  PRIV.push(['[9j] (b) settle path', rs3b]);
  // (c) a carried row under this week's run: the wait is written by the next run (quiet)
  const Hlow = v.packEndlessScore(3, 100), bL = mkBoards(recs, WB, Hlow), rl = goF(bL), rl3 = next(bL, rl);
  T('[9j] (c) carried ' + Hlow + ' under the run ' + Plow + ', source unreadable: waits, the next run writes it', Hlow < Plow && rl.code === 0 && wrote3003(rl) === '' && ewW(rl, A) && (ewW(rl, A).v | 0) === Plow && rl3.code === 0 && wrote3003(rl3) === ab(Plow) && !ewW(rl3, A) && !ewW(rl3, B), wrote3003(rl3) + ' | ' + lines(rl3, /endless best/));
  PRIV.push(['[9j] (c) written', rl3]);
  // (d) O180's own read failure (this week's board unreadable): the same wait, written by the next run
  const rp = goF(bL, WN), rp3 = next(bL, rp);
  T('[9j] (d) this week\'s board unreadable (O180\'s read failure): the weekly best waits, the next run writes it', rp.code === 0 && /weekly comp boards: read failed[^\n]*wait for the next run/.test(rp.out) && wrote3003(rp) === '' && ewW(rp, A) && (ewW(rp, A).v | 0) === Plow && rp3.code === 0 && wrote3003(rp3) === ab(Plow) && !ewW(rp3, A), wrote3003(rp3) + ' | ' + lines(rp, /weekly|endless best/));
  PRIV.push(['[9j] (d) week board unreadable', rp]);
  // must-fix B m1 / m5 (coordinator 2026-12-08): a convicted carried run (cy.x) that the source board still shows (a lagging read) is
  //   not A + B's carried row -- their own lower run this week is written: on the settle path (m1, the lay) and by a quiet retry (m5)
  const soloX = JSON.parse(JSON.stringify(solo)); soloX.cup.cy[2].x = [[v.pid(A), H], [v.pid(B), H]];
  const goX = (bds, env, script) => { const r1 = S.runCron(bds, { SOLO_FILE: soloX }, env, script || null, 'cup-rules'); return S.runCron(bds, adv(r1.state, 10 * 60000), env, script || null, 'cup-rules'); };
  const envSrcF = { SEASON_NOW: midweek(W), STUB_FAIL: JSON.stringify({ [SRC_P0]: 500 }) };
  const rx1 = goX(bS, { SEASON_NOW: midweek(W) }), rxF = goX(bS, envSrcF), rx3 = next(bS, rxF);
  T('[9j] (x) a convicted carried run the source board still shows: not laid -- A + B\'s own run ' + Plow + ' written to this week\'s board (settle path)', rx1.code === 0 && /endless-comp settle/.test(rx1.out) && wrote3003(rx1) === ab(Plow), wrote3003(rx1) + ' | ' + lines(rx1, /cup carry|weekly/));
  T('[9j] (x) ... and by a quiet retry: source unreadable, ' + Plow + ' waits; the next run (quiet, source read) writes it -- the convicted run is not his carried row', rxF.code === 0 && wrote3003(rxF) === '' && ewW(rxF, A) && (ewW(rxF, A).v | 0) === Plow && rx3.code === 0 && /no fresh matches, skip/.test(rx3.out) && wrote3003(rx3) === ab(Plow) && !ewW(rx3, A), wrote3003(rx3) + ' | ' + lines(rx3, /endless best/));
  // must-fix B m4: the carry source unread -> the carrier publishes no partial count for that family (it would miss the carried teams)
  const bC = JSON.parse(JSON.stringify(mkBoards(recs)));
  bC.find((b) => b.id === 3002).entries.push(...[C, D].map((sid) => ({ steamID: sid, score: H, details: [H, 0].concat(v.teamBlock([C, D])) })));
  const duoN = (rr) => { const m = /cup carrier: week \d+ \(edition [^)]*\) entrants (\d+)\/(\d+)\//.exec(rr.out); return m ? Number(m[2]) : null; };
  const goC = (env, script) => { const r1 = S.runCron(bC, { SOLO_FILE: solo }, env, script || null, 'cup-rules'); return S.runCron(bC, adv(r1.state, 10 * 60000), env, script || null, 'cup-rules'); };
  const rcOk = goC({ SEASON_NOW: midweek(W) }), rcF = goC(envSrcF);
  T('[9j] (m4) the carrier\'s duo entrants: 2 teams with the source read (A + B, C + D carried); with it unread no partial count (0 published, not 1)', rcOk.code === 0 && rcF.code === 0 && duoN(rcOk) === 2 && duoN(rcF) === 0, duoN(rcOk) + ' / ' + duoN(rcF));
  PRIV.push(['[9j] (x) convicted carried run, settle', rx1], ['[9j] (x) convicted carried run, quiet retry', rx3], ['[9j] (m4) source unread', rcF]);
  const SRCV = fs.readFileSync(path.join(__dirname, '..', 'validate.js'), 'utf8');
  const from = '        if (cupS.cf != null) for (const [pc, f] of [[1, null], [2, compFam.DUO], [3, compFam.TRIO], [4, compFam.QUAD]]) {\n';
  if (SRCV.split(from).length !== 2) bad('[9j] mutant: anchor not found exactly once');
  else {
    const script = path.join(__dirname, '..', '.mutant-cup-rules-9j-' + process.pid + '.js');
    try { fs.writeFileSync(script, SRCV.replace(from, () => from.replace('if (cupS.cf != null)', 'if (false)'))); T('[9j] mutant (no lay: the week write goes below the carried row) is caught', wroteWeek(go(script))); }
    finally { try { fs.unlinkSync(script); } catch (e) {} }
  }
  // O1242 (coordinator, 2026-12-08): the wait, and the write phase holding a board it did not read
  for (const [nm, a, b, caught] of [
    ['a convicted carried run laid as his carried row (m1: the settle path\'s lay ignores cy.x)', 'for (const r of cupMergeRows(lists, cy.x)) if (best[r.sid] == null', 'for (const r of cupMergeRows(lists, [])) if (best[r.sid] == null', (s) => wrote3003(goX(bS, { SEASON_NOW: midweek(W) }, s)) !== ab(Plow)],
    ['a convicted carried run taken as his carried row by the quiet retry (m5: carriedOf ignores cy.x)', 'const m = cupMergeRows(lists, cy.x);', 'const m = cupMergeRows(lists, []);', (s) => wrote3003(next(bS, goX(bS, envSrcF, s), s)) !== ab(Plow)],
    ['the carrier counts a family whose carry source was not read (m4)', 'if (cupWeekPartial.has(pc === 1 ? 0 : pc) || cupWeekNoCarry.has(pc === 1 ? 0 : pc)) return null;', 'if (cupWeekPartial.has(pc === 1 ? 0 : pc)) return null;', (s) => duoN(goC(envSrcF, s)) !== 0],
    ['a weekly best of a run whose boards were not read dropped (as before)', '    if (!cupWeekTried || PT_MODE) return;\n', '    if (!cupWeekOk || PT_MODE) return;\n    if (cupWeekNoCarry.has(f ? f.pc : 0)) return;\n', (s) => !ewW(goF(null, null, s), A)],
    ['the week write goes out though its carry source was not read (below the carried row)', 'if (!cupWeekOk || cupWeekNoCarry.has(pc === 1 ? 0 : pc)) { ghWarn(\'write weekly \'', 'if (false) { ghWarn(\'write weekly \'', (s) => wroteWeek(goF(null, null, s))],
    ['the quiet retry weighs this week\'s row only (writes below the carried row)', '      if (!fam || PT_MODE || cupEdition(wkNow) < 1) return null;\n', '      return null;\n', (s) => wrote3003(next(bS, rs, s)).includes(A + ':' + Plow)],
    ['the quiet retry takes an unreadable source board as no carried row (writes below it)', '        const e = await readUserEntry(id, sid, \'endless best retry: week \' + fw + \' (carried into this week)\');\n', '        let e = null; try { e = await readUserEntry(id, sid, \'endless best retry: week \' + fw + \' (carried into this week)\'); } catch (er) {}\n', (s) => wrote3003(nextF(bS, rs, SRC_P0, s)).includes(A + ':' + Plow)],
    ['a weekly best lost at the week\'s turn said like any dropped write (no LOST tail, not counted)', 'cupW = !listed && !!cw && CUP_FAMS.some(', 'cupW = false && !!cw && CUP_FAMS.some(', (s) => { const rr = S.runCron(bS, adv(rs.state, 10 * 60000), { SEASON_NOW: midweek(W2) }, s, 'cup-rules'); return !/weekly best is LOST/.test(rr.out) || lostOf(rr) !== '2'; }],
    // the old line on O180's own read failure (d): nothing waits and the next run writes nothing -- the row was lost before this fix
    ['O180\'s read failure: the weekly best dropped (as before)', '    if (!cupWeekTried || PT_MODE) return;\n', '    if (!cupWeekOk || PT_MODE) return;\n    if (cupWeekNoCarry.has(f ? f.pc : 0)) return;\n', (s) => { const m = goF(bL, WN, s); return m.code === 0 && !ewW(m, A) && wrote3003(next(bL, m, s)) === ''; }],
  ]) {
    if (SRCV.split(a).length !== 2) { bad('[9j] mutant anchor not found exactly once: ' + nm); continue; }
    const script = path.join(__dirname, '..', '.mutant-cup-rules-9j-' + process.pid + '.js');
    try { fs.writeFileSync(script, SRCV.replace(a, () => b)); T('[9j] mutant (' + nm + ') is caught', caught(script)); }
    finally { try { fs.unlinkSync(script); } catch (e) {} }
  }
}

// ---- [9k] e2e: the record board read back and checked (review B, 2026-12-08) ----
console.log('-- [9k] e2e: record read-back check, shadow board --');
{
  const env8 = { SEASON_NOW: midweek(wkAdd(E8.W1, 1)) };
  const hallRows = (W) => boardOf(W, 'endless_cup_hall').entries;
  const rowOf = (W, sid) => hallRows(W).find((e) => e.steamID === sid);
  const due = (st) => { const s = JSON.parse(JSON.stringify(st)); s.cup.hrn = 0; return s; };
  const hallPosts = (r, sid) => posts(r, BOARD.hall).filter((p) => !sid || fieldOf(p, 'steamid') === sid);
  const stK = E8.r1.state.SOLO_FILE, pidOf = (sid) => v.pid(sid), ed1 = v.cupEditionOfWeek(cupOf(E8.r1), E8.W1);
  // a. a row that did not stick (missing though hallw says written), b. a row missing its title
  const Wa = cloneW(E8.W2); boardOf(Wa, 'endless_cup_hall').entries = hallRows(Wa).filter((e) => e.steamID !== SID(203));
  rowOf(Wa, SID(200)).details = [v.CUP.HALL_MAGIC | 256, 0]; rowOf(Wa, SID(200)).score = 0;
  const a = runW(Wa, due(stK), env8);
  T('[9k] check due: the missing row and the row missing its title are completed from the memory (only those two), logged; the next check 45 min on (after a write)', a.code === 0 && JSON.stringify(hallPosts(a).map((p) => fieldOf(p, 'steamid')).sort()) === JSON.stringify([SID(200), SID(203)].sort()) && /row\(s\) completed from the memory/.test(a.out) && Number(cupOf(a).hrn) > Date.now() + 30 * 60000 && Number(cupOf(a).hrn) < Date.now() + 60 * 60000, cupLines(a));   // (written: the next check in CUP_HALL_RECHECK_MS)
  const a2 = runW(applyRun(Wa, a), a.state.SOLO_FILE, env8);
  T('[9k] ... the next run: no check (not due), no write', a2.code === 0 && hallPosts(a2).length === 0 && !/cup hall check/.test(a2.out), cupLines(a2));
  const chkOf = (rr) => { const m = /record read-back check[^|]*\| ([^|]*) \|/.exec(rr.summary || ''); return m ? m[1].trim() : null; };
  T('[9k] the run summary says what the check did: 2 rewritten / 0 deleted / 0 left alone; - on the run it was not due', chkOf(a) === '2 rewritten / 0 deleted / 0 left alone' && chkOf(a2) === '-', chkOf(a) + ' | ' + chkOf(a2));
  // c. an extra title the memory explains (revoked: hallx) -> rewritten from the memory; d. an extra title nobody explains -> left alone
  const Wc = cloneW(E8.W2), sc = due(stK);
  const xtra = (sid) => { const r = rowOf(Wc, sid), d = v.cupHallDecode(r.score, r.details); const ents = d.entries.map((e) => [e.ed, e.pc, e.place, 1]).concat([[ed1 + 9, 1, 3, 1]]); const enc = v.cupHallEncode(ents); r.score = enc.score; r.details = enc.details; };
  xtra(SID(201)); xtra(SID(202));
  sc.cup.hallx = { [pidOf(SID(201))]: [[ed1 + 9, 1, 3]] };
  sc.cup.hall[pidOf(SID(202))].push([ed1 + 1, 3, 2, wkAdd(E8.W1, 1)]);   // 202's memory moved on too (hallw now stale): still no write
  const c = runW(Wc, sc, env8);
  T('[9k] an extra title explained by a revocation: the row rewritten from the memory; an extra title nobody explains: that row left alone (no write though the memory changed), warned', c.code === 0 && JSON.stringify(hallPosts(c).map((p) => fieldOf(p, 'steamid'))) === JSON.stringify([SID(201)]) && Number(fieldOf(hallPosts(c)[0], 'score')) === 1 && /title\(s\) the memory does not know -- left alone/.test(c.out), cupLines(c));
  T('[9k] ... the run summary counts both: 1 rewritten / 0 deleted / 1 left alone', chkOf(c) === '1 rewritten / 0 deleted / 1 left alone', chkOf(c));
  // must-fix A (coordinator 2026-12-08, from the review of 6633cce6b..4d181aa0e): a row the check left alone stays alone. Before, the
  //   next run (the check not due: 45 min after the write of 201) wrote 202's row from the memory -- the title it does not know gone
  const titlesOf = (W, sid) => { const r = rowOf(W, sid), d = r ? v.cupHallDecode(r.score, r.details) : null; return d ? d.entries.map((e) => e.ed + ':' + e.pc + ':' + e.place).sort().join() : null; };
  const Wc2 = applyRun(Wc, c), c2 = runW(Wc2, c.state.SOLO_FILE, env8), Wc3 = applyRun(Wc2, c2), c3 = runW(Wc3, c2.state.SOLO_FILE, env8);
  const frozenSum = (rr) => { const m = /record rows left alone until a check finds them fine[^|]*\| ([^|]*) \|/.exec(rr.summary || ''); return m ? m[1].trim() : null; };
  T('[9k] ... counted in every run\'s summary (left alone / held): the check run and the next one say 1 / 0', frozenSum(c) === '1 / 0' && frozenSum(c2) === '1 / 0', frozenSum(c) + ' | ' + frozenSum(c2));
  T('[9k] ... and stays alone: the two runs after the check (not due) write nothing for 202, its unknown title still on the board', c2.code === 0 && c3.code === 0 && hallPosts(c2, SID(202)).length === 0 && hallPosts(c3, SID(202)).length === 0 && titlesOf(applyRun(Wc3, c3), SID(202)) === titlesOf(Wc, SID(202)), JSON.stringify([hallPosts(c2, SID(202)).map((p) => fieldOf(p, 'score')), hallPosts(c3, SID(202)).map((p) => fieldOf(p, 'score')), titlesOf(applyRun(Wc3, c3), SID(202)), titlesOf(Wc, SID(202))]));
  // ... a run whose only pending record op is that row reads nothing (neither the record board nor its shadow board)
  const Wq = applyRun(Wc, c); Wq.boards.push({ id: 54, name: 'endless_cup_hall_banned', entries: [] });
  const q = runW(Wq, c.state.SOLO_FILE, Object.assign({}, env8, { STUB_FAIL: JSON.stringify({ endless_cup_hall: 500, endless_cup_hall_banned: 500 }) }));
  T('[9k] ... a run whose only pending record op is that row: neither the record board nor its shadow board read (no read failure to see)', q.code === 0 && !/record board read failed|shadow board read failed/.test(q.out) && frozenSum(q) === '1 / 0', cupLines(q) + ' || ' + frozenSum(q));
  // ... a read copy behind the board shows the row without that title (another write opened the read): read fine once -- still left alone
  const restore202 = (W) => { const r = rowOf(W, SID(202)), r0 = rowOf(E8.W2, SID(202)); r.score = r0.score; r.details = r0.details.slice(); return W; };
  const Wst = restore202(applyRun(Wc, c)), sst = JSON.parse(JSON.stringify(c.state.SOLO_FILE)); sst.cup.hall[pidOf(SID(203))].push([ed1 + 1, 4, 3, wkAdd(E8.W1, 1)]);
  const st = runW(Wst, sst, env8), hfSt = (cupOf(st).hallf || {})[pidOf(SID(202))];
  T('[9k] ... a copy behind the board shows that row without the title (203\'s write opened the read): read fine once -- still left alone, 203 written', st.code === 0 && hallPosts(st, SID(202)).length === 0 && hallPosts(st, SID(203)).length === 1 && Array.isArray(hfSt) && hfSt[1] > 0, cupLines(st) + ' ' + JSON.stringify(hfSt));
  // ... read fine again at least CUP_HALL_RECHECK_MS after the first fine read: lifted, written from the memory
  const sx2 = JSON.parse(JSON.stringify(c.state.SOLO_FILE)); sx2.cup.hallf[pidOf(SID(202))] = [Date.now() - 3 * 3600e3, Date.now() - 46 * 60000]; sx2.cup.hrn = 0;
  const x2 = runW(restore202(applyRun(Wc, c)), sx2, env8);
  T('[9k] ... read fine again 46 min after the first fine read: lifted and written from the memory', x2.code === 0 && hallPosts(x2, SID(202)).length === 1 && !(cupOf(x2).hallf || {})[pidOf(SID(202))] && /left alone before now read fine/.test(x2.out) && frozenSum(x2) === '0 / 0', cupLines(x2));
  // ... a check that finds the title again forgets the earlier fine read
  const sr0 = JSON.parse(JSON.stringify(c.state.SOLO_FILE)); sr0.cup.hallf[pidOf(SID(202))] = [Date.now() - 3 * 3600e3, Date.now() - 50 * 60000]; sr0.cup.hrn = 0;
  const rr0 = runW(applyRun(Wc, c), sr0, env8), hfR = (cupOf(rr0).hallf || {})[pidOf(SID(202))];
  T('[9k] ... a check that finds the title again: still left alone, the earlier fine read forgotten', rr0.code === 0 && hallPosts(rr0, SID(202)).length === 0 && Array.isArray(hfR) && hfR[1] === 0, JSON.stringify(hfR));
  // ... his titles all revoked meanwhile (memory empty, cup.hallx explains the row) and a copy behind the board shows the row without
  //   the unknown title: the check would delete the row -- not while it is frozen (one fine read), as for a write
  const sdl = JSON.parse(JSON.stringify(c.state.SOLO_FILE)), p202 = pidOf(SID(202));
  sdl.cup.hallx = sdl.cup.hallx || {}; sdl.cup.hallx[p202] = (sdl.cup.hallx[p202] || []).concat(sdl.cup.hall[p202].map((e) => [e[0] | 0, e[1] | 0, e[2] | 0])); sdl.cup.hall[p202] = []; sdl.cup.hrn = 0;
  const dl = runW(restore202(applyRun(Wc, c)), sdl, env8), hfDl = (cupOf(dl).hallf || {})[p202];
  T('[9k] ... his titles all revoked and a copy behind the board shows the row without the unknown title: not deleted on that one fine read (still frozen)', dl.code === 0 && posts(dl, BOARD.hall, 'DeleteLeaderboardScore').length === 0 && Array.isArray(hfDl) && hfDl[1] > 0, cupLines(dl) + ' ' + JSON.stringify(hfDl));
  // ... the record board read short (more rows than PAGE_CAP pages hold): the check does not run and the write waits (counted, warned)
  const Wsh = cloneW(E8.W2), shRows = boardOf(Wsh, 'endless_cup_hall').entries, fill = v.cupHallEncode([[1, 1, 3, 1]]);
  for (let i = 0; shRows.length < 5000; i++) shRows.push({ steamID: String(76561190000000000n + BigInt(i)), score: fill.score, details: fill.details.slice() });
  const ssh = JSON.parse(JSON.stringify(stK)); ssh.cup.hall[pidOf(SID(201))].push([ed1 + 1, 2, 3, wkAdd(E8.W1, 1)]); ssh.cup.hrn = Date.now() + 1e9;
  const shr = runW(Wsh, ssh, Object.assign({}, env8, { PAGE_CAP: '1' }));
  T('[9k] the record board read short (5000 rows, PAGE_CAP 1): not checked, the pending write held (counted 1, warned)', shr.code === 0 && posts(shr, BOARD.hall).length === 0 && /cup hall check: record board read short -- not checked this run/.test(shr.out) && /record board not read in full -- 1 record write/.test(shr.out) && frozenSum(shr) === '0 / 1', cupLines(shr).slice(0, 400) + ' | ' + frozenSum(shr));
  // ... the board moved away since the last check (202's row holds a title the memory does not know), then his memory changes, the
  //   check not due: the run reads the board and checks before the write (before must-fix A: only an account's first write) -- left alone
  const Wd = cloneW(E8.W2), sd = JSON.parse(JSON.stringify(stK));
  { const r = rowOf(Wd, SID(202)), dd = v.cupHallDecode(r.score, r.details), enc = v.cupHallEncode(dd.entries.map((e) => [e.ed, e.pc, e.place, 1]).concat([[ed1 + 9, 1, 3, 1]])); r.score = enc.score; r.details = enc.details; }
  sd.cup.hall[pidOf(SID(202))].push([ed1 + 1, 3, 2, wkAdd(E8.W1, 1)]); sd.cup.hrn = Date.now() + 1e9;
  const d = runW(Wd, sd, env8);
  T('[9k] the check not due, a write pending for a row that moved away since the last check: read and checked first -- left alone (kept), not written', d.code === 0 && hallPosts(d, SID(202)).length === 0 && /title\(s\) the memory does not know -- left alone/.test(d.out) && !!(cupOf(d).hallf || {})[pidOf(SID(202))], cupLines(d));
  // must-fix B m3: the record board not read -> no record write or delete this run (first writes, changed rows), counted; next run written
  const envF = Object.assign({}, env8, { STUB_FAIL: JSON.stringify({ endless_cup_hall: 500 }) });
  const m3a = runW(E8.W, E8.solo0, envF), m3b = runW(applyRun(E8.W, m3a), m3a.state.SOLO_FILE, env8);
  const sm3 = JSON.parse(JSON.stringify(stK)); sm3.cup.hall[pidOf(SID(201))].push([ed1 + 1, 2, 3, wkAdd(E8.W1, 1)]); sm3.cup.hrn = Date.now() + 1e9;
  const m3c = runW(cloneW(E8.W2), sm3, envF);
  T('[9k] the record board not read: no first write (12 held, counted, warned), nor a changed row\'s write (1 held); the next run, read, writes the 12', m3a.code === 0 && posts(m3a, BOARD.hall).length === 0 && frozenSum(m3a) === '0 / 12' && /record board not read in full -- 12 record write/.test(m3a.out) && m3b.code === 0 && posts(m3b, BOARD.hall).length === 12 && m3c.code === 0 && posts(m3c, BOARD.hall).length === 0 && frozenSum(m3c) === '0 / 1', [frozenSum(m3a), posts(m3b, BOARD.hall).length, frozenSum(m3c), cupLines(m3a)].join(' | '));
  // must-fix B m2: the ban board unread past its cap (rows go out without it): a row missing from the record board is not completed
  //   (a banned account's row moved to the shadow board looks the same)
  const Wm2b = cloneW(E8.W2); boardOf(Wm2b, 'endless_cup_hall').entries = hallRows(Wm2b).filter((e) => e.steamID !== SID(203)); Wm2b.boards.push({ id: BOARD.ban, name: 'ban_board', entries: [] });
  const sm2 = due(stK); sm2.cup.hbu = Date.now() - v.CUP_BAN_WAIT_MS - 60000;
  const m2r = runW(Wm2b, sm2, Object.assign({}, env8, { STUB_FAIL: JSON.stringify({ ban_board: 500 }) }));
  T('[9k] the ban board unread past its cap: the check runs, a missing record row is not rewritten (it may be a banned account\'s row moved away)', m2r.code === 0 && hallPosts(m2r, SID(203)).length === 0 && /ban board still not read in full [^\n]*-- record rows written with only the accounts known banned left out/.test(m2r.out) && chkOf(m2r) === '0 rewritten / 0 deleted / 0 left alone', cupLines(m2r) + ' | ' + chkOf(m2r));
  PRIV.push(['[9k] frozen, next runs', c2], ['[9k] frozen, quiet', q], ['[9k] frozen, copy behind', st], ['[9k] lifted', x2], ['[9k] moved away', d], ['[9k] record board unread', m3a], ['[9k] ban unread past cap', m2r]);
  // e. the memory lost (fresh state), an old title on the board for a new winner: his row is not written (the old title kept), warned
  const We = cloneW(E8.W); boardOf(We, 'endless_cup_hall').entries = [{ steamID: SID(200), score: 1, details: v.cupHallEncode([[1, 1, 1, 1]]).details }];
  const se = JSON.parse(JSON.stringify(E8.solo0)); se.cup.hrn = Date.now() + 1e9;   // not due: only the first write asks for the check
  const e = runW(We, se, env8);
  T('[9k] a lost memory: a new winner whose row holds an older title is not written (his old title stays), the other new winners are; warned', e.code === 0 && hallPosts(e, SID(200)).length === 0 && hallPosts(e).length === 11 && /title\(s\) the memory does not know -- left alone/.test(e.out), cupLines(e));
  // g. the shadow board holds his row (an unban event not finished): owed, nothing written; then put back -> written
  const Wg = cloneW(E8.W2); Wg.boards.push({ id: 53, name: 'endless_cup_hall_banned', entries: [{ steamID: SID(201), score: 1, details: rowOf(Wg, SID(201)).details }] });
  const sg = JSON.parse(JSON.stringify(stK)); sg.cup.hall[pidOf(SID(201))].push([ed1 + 1, 2, 3, wkAdd(E8.W1, 1)]);
  const g = runW(Wg, sg, env8);
  T('[9k] his row on the shadow board (an unban not finished): his changed record waits, said so', g.code === 0 && hallPosts(g, SID(201)).length === 0 && /still on the shadow board \(an unban not finished\) wait/.test(g.out), cupLines(g));
  const Wg2 = cloneW(Wg); boardOf(Wg2, 'endless_cup_hall_banned').entries = [];
  const g2 = runW(Wg2, g.state.SOLO_FILE, env8);
  T('[9k] ... put back (shadow row gone): written', g2.code === 0 && hallPosts(g2, SID(201)).length === 1 && Number(fieldOf(hallPosts(g2, SID(201))[0], 'score')) === 2, cupLines(g2));
  // g'. a full ban lowered to matchmaking only (sanctions.js enactBan ACT_MM -> restoreRows: source written, then the shadow row
  //   deleted; the ban row stays, no longer a full ban): while his row is on the shadow board he waits; put back, the ban row still
  //   there, he is written (a matchmaking-only restriction keeps every ranking -- banRowFull)
  const withMm = (W0) => { const W = cloneW(W0), bb = W.boards.find((b) => b.name === 'ban_board'), mm = [{ steamID: SID(201), score: 1, details: [0, 2] }]; if (bb) bb.entries = mm; else W.boards.push({ id: BOARD.ban, name: 'ban_board', entries: mm }); return W; };
  const Wm = withMm(Wg), gm = runW(Wm, sg, env8);
  const Wm2 = withMm(Wg2), gm2 = runW(Wm2, gm.state.SOLO_FILE, env8);
  T('[9k] lowered to matchmaking only, his row still on the shadow board: waits; put back with the ban row still there: written', gm.code === 0 && hallPosts(gm, SID(201)).length === 0 && /still on the shadow board \(an unban not finished\) wait/.test(gm.out) && gm2.code === 0 && hallPosts(gm2, SID(201)).length === 1 && Number(fieldOf(hallPosts(gm2, SID(201))[0], 'score')) === 2, cupLines(gm) + ' || ' + cupLines(gm2));
  PRIV.push(['[9k] matchmaking only, shadow', gm], ['[9k] matchmaking only, put back', gm2]);
  // h. a row of an account the memory holds no title for: deleted when every title on it was revoked (hallx), else warned only
  const Wh = cloneW(E8.W2); Wh.boards.find((b) => b.name === 'endless_cup_hall').entries.push({ steamID: SID(98), score: 1, details: v.cupHallEncode([[3, 1, 2, 1]]).details }, { steamID: SID(99), score: 1, details: v.cupHallEncode([[3, 1, 3, 1]]).details });
  const sh = due(stK); sh.cup.hallx = { [pidOf(SID(98))]: [[3, 1, 2]] };
  const h = runW(Wh, sh, env8);
  T('[9k] a row whose every title was revoked: deleted; a row nobody explains: warned, left', h.code === 0 && JSON.stringify(posts(h, BOARD.hall, 'DeleteLeaderboardScore').map((p) => fieldOf(p, 'steamid'))) === JSON.stringify([SID(98)]) && /title\(s\) the memory does not know/.test(h.out), cupLines(h));
  // f. units: a short read / an empty memory change nothing
  const vf = v.cupHallVerify({ hall: { x: [[1, 1, 1, 1]] }, hallw: { x: 'h' } }, {}, { complete: false });
  const ve = v.cupHallVerify({ hall: {} }, { y: { score: 1, det: v.cupHallEncode([[1, 1, 1, 1]]).details } }, { complete: true });
  const vn = v.cupHallVerify({ hall: { x: [[1, 1, 1, 1]] }, hallw: { x: 'h' } }, {}, { complete: true, noMissing: true });
  T('[9k] units: a short read changes nothing; an empty memory freezes every row (warned); a missing row while the ban / shadow boards are not in full is not rewritten', !vf.rewrite.length && !vf.del.length && /read short/.test(vf.warn[0]) && JSON.stringify(ve.freeze) === JSON.stringify(['y']) && !ve.rewrite.length && !vn.rewrite.length);
  T('[9k] the shadow suffix is the sanctions job\'s', v.CUP_SHADOW_SUFFIX === require(path.join(__dirname, '..', 'sanctions.js')).BAN_SHADOW_SUFFIX);
  PRIV.push(['[9k] completed', a], ['[9k] extras', c], ['[9k] lost memory', e], ['[9k] shadow', g], ['[9k] shadow cleared', g2], ['[9k] revoked row', h]);
  // mutants
  const SRCV = fs.readFileSync(path.join(__dirname, '..', 'validate.js'), 'utf8');
  for (const [label, from, to, check] of [
    ['the shadow board not read as owed', 'const banP = new Set([...banP0, ...shadowP]);', 'const banP = new Set([...banP0]);', (s) => posts(runW(Wg, sg, env8, s), BOARD.hall).some((p) => fieldOf(p, 'steamid') === SID(201))],
    ['a row with an unexplained title rewritten anyway (the freeze not kept)', 'for (const p of ver.freeze) if (', 'for (const p of []) if (', (s) => posts(runW(Wc, sc, env8, s), BOARD.hall).some((p) => fieldOf(p, 'steamid') === SID(202))],
    ['no check before any write (a lost memory washes an old title)', 'const checked = () => true;', 'const checked = () => false;', (s) => posts(runW(We, se, env8, s), BOARD.hall).some((p) => fieldOf(p, 'steamid') === SID(200))],
    ['the check only before an account\'s first write (as before must-fix A: a row moved away since the last check washed)', 'const checked = () => true;', "const checked = (o) => o.op === 'set' && !((cup.hallw || {})[o.pid]);", (s) => hallPosts(runW(Wd, sd, env8, s), SID(202)).length > 0],
    ['the freeze kept but not honoured (a frozen row reopens the reads every run)', 'const frozenOf = (p) => !!(cup.hallf && cup.hallf[p]);', 'const frozenOf = (p) => false;', (s) => /record board read failed|shadow board read failed/.test(runW(Wq, c.state.SOLO_FILE, Object.assign({}, env8, { STUB_FAIL: JSON.stringify({ endless_cup_hall: 500, endless_cup_hall_banned: 500 }) }), s).out)],
    ['lifted on the first fine read (a copy behind the board washes the title)', 'const fineTwice = f[1] > 0 && nowH - f[1] >= CUP_HALL_RECHECK_MS;', 'const fineTwice = true;', (s) => hallPosts(runW(Wst, sst, env8, s), SID(202)).length > 0],
    ['never lifted (a row read fine stays frozen for good)', 'const fineTwice = f[1] > 0 && nowH - f[1] >= CUP_HALL_RECHECK_MS;', 'const fineTwice = false;', (s) => hallPosts(runW(restore202(applyRun(Wc, c)), sx2, env8, s), SID(202)).length === 0],
    ['a title seen again does not forget the earlier fine read', '!frozenOf(p) || cup.hallf[p][1] > 0', '!frozenOf(p)', (s) => { const h = (cupOf(runW(applyRun(Wc, c), sr0, env8, s)).hallf || {})[pidOf(SID(202))]; return !(Array.isArray(h) && h[1] === 0); }],
    ['a frozen row deleted on one fine read (the check\'s delete ignores the freeze)', '!frozenOf(p) && !hp.ops.some((o) => o.pid === p)) hp.ops.push({ pid: p, op: \'del\' })', '!hp.ops.some((o) => o.pid === p)) hp.ops.push({ pid: p, op: \'del\' })', (s) => posts(runW(restore202(applyRun(Wc, c)), sdl, env8, s), BOARD.hall, 'DeleteLeaderboardScore').length > 0],
    ['record writes go out though the record board was read short', 'if (hold.length) { hp.ops = hp.ops.filter((o) => !checked(o));', 'if (false) { hp.ops = hp.ops.filter((o) => !checked(o));', (s) => posts(runW(Wsh, ssh, Object.assign({}, env8, { PAGE_CAP: '1' }), s), BOARD.hall).length > 0],
    ['record writes go out though the record board was not read (m3)', 'if (hold.length) { hp.ops = hp.ops.filter((o) => !checked(o));', 'if (false) { hp.ops = hp.ops.filter((o) => !checked(o));', (s) => posts(runW(E8.W, E8.solo0, envF, s), BOARD.hall).length > 0],
    ['a missing row completed though the ban board was not read in full (m2)', 'noMissing: !banFull', 'noMissing: false', (s) => hallPosts(runW(Wm2b, sm2, Object.assign({}, env8, { STUB_FAIL: JSON.stringify({ ban_board: 500 }) }), s), SID(203)).length > 0],
    ['lowered to matchmaking only: the shadow row not read as owed', 'const banP = new Set([...banP0, ...shadowP]);', 'const banP = new Set([...banP0]);', (s) => posts(runW(Wm, sg, env8, s), BOARD.hall).some((p) => fieldOf(p, 'steamid') === SID(201))],
    ['a matchmaking-only row taken as a full ban (his titles held back)', '  if (act === BAN_ACT_MM) return false;\n', '', (s) => !posts(runW(Wm2, gm.state.SOLO_FILE, env8, s), BOARD.hall).some((p) => fieldOf(p, 'steamid') === SID(201))],
  ]) {
    if (SRCV.split(from).length !== 2) { bad('[9k] mutant ' + label + ': anchor not found exactly once'); continue; }
    const script = path.join(__dirname, '..', '.mutant-cup-rules-9k-' + process.pid + '.js');
    try { fs.writeFileSync(script, SRCV.replace(from, () => to)); T('[9k] mutant (' + label + ') is caught', check(script)); }
    finally { try { fs.unlinkSync(script); } catch (e2) {} }
  }
}

// ---- [9l] e2e: a waiting lower weekly best against this job's own landed write, read behind (rules-season's review, 2026-12-15) ----
console.log('-- [9l] e2e: a waiting lower weekly best never goes over a higher one this job landed --');
{
  const attest = require(path.join(__dirname, '..', 'attest.js')), W = 202652, NAME = 'endless_comp_duo_w' + W, env = { SEASON_NOW: midweek(W) };
  const A = SID(71), B = SID(72), ros = [A, B];
  const rec7 = (hash, seed, seat, ed) => { const d = [0xB1, 3, 7, hash | 0, seed, seat, 0, 0, 2, 900, 400, 300, 0]; for (const s of ros) d.push(...S.sidPair(s)); d.push(0, ed | 0, 0, 0, 0, attest.SEG_COMP); return d; };
  const start7 = (hash, seed, seat) => { const d = [0xB2, 1, 7, hash | 0, seed, seat, 0, 0, 2, 0, 0, 0, 0]; for (const s of ros) d.push(...S.sidPair(s)); return d; };
  const run7 = (hash, seed, ed) => ros.map((sid, i) => ({ sid, d: start7(hash, seed, i) })).concat(ros.map((sid, i) => ({ sid, d: rec7(hash, seed, i, ed) })));
  const world = (recs, sc) => S.shardBoards(recs, [
    { id: 5, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] }, { id: 7, name: 'points', entries: [] },
    { id: BOARD.cp, name: 'cp_bank', entries: ros.map((s) => ({ steamID: s, score: 1000 })) }, { id: 9, name: 'trust_tier', entries: [] }, { id: 10, name: 'report_box', entries: [] },
    { id: 15, name: 'endless_board', entries: [] }, { id: 11, name: 'endless_board_trio', entries: [] }, { id: 12, name: 'endless_board_quad', entries: [] },
    { id: BOARD.compSolo, name: 'endless_comp_solo', entries: [] }, { id: BOARD.compDuo, name: 'endless_comp_duo', entries: [] }, { id: BOARD.compTrio, name: 'endless_comp_trio', entries: [] }, { id: BOARD.compQuad, name: 'endless_comp_quad', entries: [] },
    { id: BOARD.vgate, name: 'version_gate', entries: [{ steamID: CARRIER, score: 2026100101 }] },
    { id: BOARD.cup, name: 'endless_cup', entries: [] }, { id: BOARD.honor, name: 'endless_cup_honor', entries: [] }, { id: BOARD.hall, name: 'endless_cup_hall', entries: [] },
    { id: 3003, name: NAME, entries: sc ? ros.map((sid) => ({ steamID: sid, score: sc, details: [sc, 0].concat(v.teamBlock(ros)) })) : [] },
  ]);
  const adv = (state, min) => { const f = S.advance(state, min * 60000), so = f.SOLO_FILE; if (so && so.wait) for (const k of Object.keys(so.wait)) if (so.wait[k] && so.wait[k].t0) so.wait[k].t0 -= min * 60000; return f; };
  const wrote = (r) => S.setPosts(r, 3003).map((p) => fieldOf(p, 'steamid') + ':' + fieldOf(p, 'score')).sort().join(), both = (sc) => [A + ':' + sc, B + ':' + sc].sort().join();
  const pend = (r, f) => { const x = (((r.state.PENDING_WRITES_FILE || {})[v.pid(A)] || {})[f] || {})[NAME]; return x ? x.v | 0 : null; };
  const deep = run7(0x7101, 21, 5), low = run7(0x7102, 22, 3), HI = v.packEndlessScore(5, 700), LO = v.packEndlessScore(3, 700);
  const solo0 = { runs: {}, wait: {}, ms: {}, held: {}, hist: {}, cup: { s: wkAdd(W, -1), w: {}, wb: { [W]: { 2: 3003 } } } };
  const go = (bds, files, e, script) => S.runCron(bds, files, e, script || null, 'cup-rules-9l');
  const l0 = go(world(deep), { SOLO_FILE: solo0 }, env), l1 = go(world(deep), adv(l0.state, 10), env);
  const l2 = go(world(deep.concat(low), HI), adv(l1.state, 5), env), l3 = go(world(deep.concat(low), HI), adv(l2.state, 10), Object.assign({ STUB_FAIL: JSON.stringify({ [NAME]: 500 }) }, env));
  T('[9l] set up: ' + HI + ' landed (remembered); the lower ' + LO + ' settles while the week board cannot be read -- it waits', wrote(l1) === both(HI) && pend(l1, 'el') === HI && wrote(l3) === '' && pend(l3, 'ew') === LO && pend(l3, 'el') === HI, [wrote(l1), pend(l1, 'el'), wrote(l3), pend(l3, 'ew'), pend(l3, 'el')].join(' | '));
  const behind = (script) => go(world(deep.concat(low)), adv(l3.state, 5), env, script), l4 = behind();
  T('[9l] the next run quiet, the read behind (no row shown): ' + LO + ' not written over ' + HI + ', the wait ends, what landed stays remembered', l4.code === 0 && /no fresh matches, skip/.test(l4.out) && wrote(l4) === '' && pend(l4, 'ew') === null && pend(l4, 'el') === HI && /a read behind this job's own write/.test(l4.out), [wrote(l4), pend(l4, 'ew'), pend(l4, 'el')].join(' | '));
  PRIV.push(['[9l] lower waits', l3], ['[9l] read behind', l4]);
  const SRCL = fs.readFileSync(path.join(__dirname, '..', 'validate.js'), 'utf8'), a = 'const l = ebLastOf(sid, name); if (l && (row == null || row < (l.v | 0))) {';
  if (SRCL.split(a).length !== 2) bad('[9l] mutant: anchor not found exactly once');
  else {
    const script = path.join(__dirname, '..', '.mutant-cup-rules-9l-' + process.pid + '.js');
    try { fs.writeFileSync(script, SRCL.replace(a, () => 'const l = null; if (l) {')); const m = behind(script); T('[9l] mutant (the quiet retry ignores what this job landed: the lower one goes over it) is caught', wrote(m) === both(LO), wrote(m)); }
    finally { try { fs.unlinkSync(script); } catch (e) {} }
  }
}

// ---- [9m] the week that holds a season turn (12-31 12:00Z, in week 202653) takes the runs of both seasons (coordinator 2026-12-15) ----
console.log('-- [9m] a season turn inside a cup week: both seasons count in it, every other week as before --');
{
  const attest = require(path.join(__dirname, '..', 'attest.js')), crypto = require('crypto');
  const W52 = 202652, W53 = 202653, W01 = v.cupNextWeek(W53), OPEN = Date.parse('2026-12-31T12:00:00Z');
  // the rule by itself, hour by hour: before the opening it is the old gate word for word; in the rest of that week the closed season too
  const old = (s, id) => (s | 0) === (id | 0), diff = [];
  for (let t = Date.parse('2026-10-19T00:00:00Z'); t < Date.parse('2027-01-18T00:00:00Z'); t += 3600000) { const id = v.seasonAt(t), wk = v.cupWeekId(t); for (const s of [0, 1, 2, 3]) if (v.cupSeasonOk && v.cupSeasonOk(s, id, wk) !== old(s, id)) diff.push([t, s]); }
  T('[9m] hour by hour 2026-10-19 .. 2027-01-18: the same answer as the old gate except season 0 from the opening to the end of week 202653', diff.length === (v.cupWeekStart(W01) - OPEN) / 3600000 && diff.every(([t, s]) => s === 0 && t >= OPEN && t < v.cupWeekStart(W01)), diff.length + ' differences, first ' + (diff[0] ? new Date(diff[0][0]).toISOString() + ' season ' + diff[0][1] : '-'));
  // a checkout with a key of our own in its table, for the guard-signed solo segments
  const KEY_ID = 2099111801, PKCS8 = Buffer.from('302e020100300506032b657004220420', 'hex');
  const PRIV_K = crypto.createPrivateKey({ key: Buffer.concat([PKCS8, Buffer.from('5c'.repeat(32), 'hex')]), format: 'der', type: 'pkcs8' });
  const PUB = crypto.createPublicKey(PRIV_K).export({ type: 'spki', format: 'der' }).slice(-32).toString('hex');
  const tree = fs.mkdtempSync(path.join(os.tmpdir(), 'cup-turn-'));
  try {
    require('./root-listing.js').copyRootTree(path.join(__dirname, '..'), tree, ['.git', 'test', 'node_modules']);
    const kf = path.join(tree, 'attest-keys.json'), kj = JSON.parse(fs.readFileSync(kf, 'utf8'));
    kj.keys[String(KEY_ID)] = { pubs: [PUB], sealed: true, at: '2026-10-01T00:00:00.000Z' }; fs.writeFileSync(kf, JSON.stringify(kj));
    const A = SID(91), B = SID(92), ros = [A, B], O = SID(93);
    const rec7 = (hash, seat, ed, season) => { const d = [0xB1, 3, 7, hash | 0, 31, seat, 0, 0, 2, 900, 400, 300, 0]; for (const s of ros) d.push(...S.sidPair(s)); d.push(0, ed | 0, 0, 0, season | 0, attest.SEG_COMP); return d; };
    const start7 = (hash, seat) => { const d = [0xB2, 1, 7, hash | 0, 31, seat, 0, 0, 2, 0, 0, 0, 0]; for (const s of ros) d.push(...S.sidPair(s)); return d; };
    const team = (season) => ros.map((sid, i) => ({ sid, d: start7(0x6101, i) })).concat(ros.map((sid, i) => ({ sid, d: rec7(0x6101, i, 5, season) })));
    const solo = (season) => {   // guard-signed solo segment, competitive, depth 0 -> 4 (layout of test/casual-resume-late.js soloRec)
      const h = attest.hash32('cup-turn-solo'), p = S.sidPair(O);
      const b = [0xB1, 3, 7, h, 32, 0, 1, 0, 1, 900, 1000, 0, p[0], p[1], 0, 4, 0, 0, season | 0, attest.SEG_FINAL, KEY_ID, 5, 0, 0, 0, 0, 0, 0, 0, 0];
      const sig = crypto.sign(null, attest.toBytes(b), PRIV_K), d = b.slice(); for (let i = 0; i < 16; i++) d.push(sig.readInt32LE(i * 4));
      return [{ sid: O, d: [0xB2, 1, 7, h, 32, 0, 0, 0, 1, 0, 0, 0, p[0], p[1]] }, { sid: O, d }];
    };
    const wkId = { [W52]: 3052, [W53]: 3053, [W01]: 3101 };
    const world = (recs, lane) => S.shardBoards(recs, [
      { id: 5, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] }, { id: 7, name: 'points', entries: [] },
      { id: BOARD.cp, name: 'cp_bank', entries: [A, B, O].map((s) => ({ steamID: s, score: 1000 })) }, { id: 9, name: 'trust_tier', entries: [] }, { id: 10, name: 'report_box', entries: [] },
      { id: 15, name: 'endless_board', entries: [] }, { id: 11, name: 'endless_board_trio', entries: [] }, { id: 12, name: 'endless_board_quad', entries: [] },
      { id: BOARD.compSolo, name: 'endless_comp_solo', entries: [] }, { id: BOARD.compDuo, name: 'endless_comp_duo', entries: [] }, { id: BOARD.compTrio, name: 'endless_comp_trio', entries: [] }, { id: BOARD.compQuad, name: 'endless_comp_quad', entries: [] },
      { id: BOARD.vgate, name: 'version_gate', entries: [{ steamID: CARRIER, score: 2026100101 }] },
      { id: BOARD.cup, name: 'endless_cup', entries: [] }, { id: BOARD.honor, name: 'endless_cup_honor', entries: [] }, { id: BOARD.hall, name: 'endless_cup_hall', entries: [] },
    ].concat([W52, W53, W01].map((w) => ({ id: wkId[w], name: 'endless_comp_' + lane + '_w' + w, entries: [] }))));
    const adv = (state, ms) => { const f = S.advance(state, ms), so = f.SOLO_FILE; if (so && so.wait) for (const k of Object.keys(so.wait)) if (so.wait[k] && so.wait[k].t0) so.wait[k].t0 -= ms; return f; };
    const play = (lane, now, season, env, script) => {   // -> { life: settled into the lifetime board, weeks: the week boards written }
      const w = v.cupWeekId(Date.parse(now)), pc = lane === 'solo' ? 1 : 2, e = Object.assign({ SEASON_NOW: now }, env || {}), run = script || path.join(tree, 'validate.js');
      const cup = { s: wkAdd(w, -1), cf: W52, ed: 6, w: { [wkAdd(w, -1)]: { n: [0, 0, 0, 0], h: [0, 0, 0, 0], pod: {}, p4: {}, ed: 0 } }, wb: { [w]: { [pc]: wkId[w] } } };
      const bds = world(lane === 'solo' ? solo(season) : team(season), lane), r1 = S.runCron(bds, { SOLO_FILE: { runs: {}, wait: {}, ms: {}, held: {}, hist: {}, cup } }, e, run, 'cup-turn');
      const r2 = S.runCron(bds, adv(r1.state, 10 * 60000), e, run, 'cup-turn');
      PRIV.push(['[9m] ' + lane + ' ' + now + ' season ' + season, r2]);
      const n = (id) => S.setPosts(r1, id).length + S.setPosts(r2, id).length, want = lane === 'solo' ? 1 : 2;
      return { code: r1.code || r2.code, life: n(lane === 'solo' ? BOARD.compSolo : BOARD.compDuo) === want, weeks: [W52, W53, W01].filter((x) => n(wkId[x]) === want).join(), out: r2.out };
    };
    const CASES = [   // label, now, the run's season, env, the week it has to land in ('' = none)
      ['a closed-season run settled after the opening (12-31 13:00Z)', '2026-12-31T13:00:00Z', 0, null, String(W53)],
      ['a closed-season run settled two days on (01-02 13:00Z)', '2027-01-02T13:00:00Z', 0, null, String(W53)],
      ['a new-season run in that week', '2026-12-31T13:00:00Z', 1, null, String(W53)],
      ['a closed-season run in the break (12-31 10:00Z)', '2026-12-31T10:00:00Z', 0, null, String(W53)],
      ['a closed-season run while the opening is held', '2026-12-31T13:00:00Z', 0, { SEASON_OPEN_HOLD: '1' }, String(W53)],
      ['a closed-season run that settles only the week after (01-05)', '2027-01-05T13:00:00Z', 0, null, ''],
      ['a new-season run the week after', '2027-01-05T13:00:00Z', 1, null, String(W01)],
      ['a week without a turn (12-23)', '2026-12-23T12:00:00Z', 0, null, String(W52)],
      ['a run stamped with the season not in force yet (12-23, a clock ahead)', '2026-12-23T12:00:00Z', 1, null, ''],
    ];
    for (const lane of ['duo', 'solo']) for (const [label, now, season, env, want] of CASES) {
      const r = play(lane, now, season, env);
      T('[9m] ' + lane + ': ' + label + ' -> ' + (want ? 'week ' + want : 'no week board') + ', the lifetime board as ever', r.code === 0 && r.life && r.weeks === want, 'life ' + r.life + ' weeks ' + (r.weeks || '-') + ' | ' + r.out.split('\n').filter((l) => /solo |endless-comp|reject|weekly/.test(l)).join(' | ').slice(0, 400));
    }
    const SRCM = fs.readFileSync(path.join(tree, 'validate.js'), 'utf8');
    for (const [lane, a, b] of [['solo', 'if (cupSeasonOk(f.seasonId, seasonId, cupWeekNow)) cupWeekPut(null,', 'if ((f.seasonId | 0) === (seasonId | 0)) cupWeekPut(null,'], ['duo', 'if (cupSeasonOk(t.seasonId, seasonId, cupWeekNow)) cupWeekPut(fam,', 'if ((t.seasonId | 0) === (seasonId | 0)) cupWeekPut(fam,'],
      ['duo', '(season | 0) === seasonAt(cupWeekStart(week)); }', '(season | 0) === (seasonId | 0) - 1; }']]) {
      if (SRCM.split(a).length !== 2) { bad('[9m] mutant: anchor not found exactly once: ' + a.slice(0, 60)); continue; }
      const script = path.join(tree, '.mutant-cup-turn.js'); fs.writeFileSync(script, SRCM.replace(a, () => b));
      const late = /- 1; \}$/.test(b), r = play(lane, late ? '2027-01-05T13:00:00Z' : '2026-12-31T13:00:00Z', 0, null, script);
      T('[9m] mutant (' + (late ? 'the season before always counts: a run lands in the week after its own' : lane + ' lane: the season in force now only, as before') + ') is caught', r.life && r.weeks === (late ? String(W01) : ''), 'weeks ' + (r.weeks || '-'));
    }
  } finally { try { fs.rmSync(tree, { recursive: true, force: true }); } catch (e) {} }
}

// ---- [10] Q392 + source pins ----
console.log('-- [10] pids only + source pins --');
{
  // the push hook reads every tracked file as text and refuses Chinese characters -- in a comment, or raw binary that looks like it
  //   (2026-12-15: three comments and the gzipped bundle would have stopped the push)
  const HAN = /\p{Script=Han}/u, files = ['validate.js', 'audit.js', 'sanctions.js', 'README.md', 'test/cup-rules.js', 'test/lib/old-job.js', 'test/fixtures/cup-o1242-old-job.b64.txt'];
  const has = files.filter((f) => HAN.test(fs.readFileSync(path.join(__dirname, '..', f), 'utf8')));
  T('[10] no Chinese characters in the files of this change (what the push hook refuses), the bundle included', has.length === 0 && HAN.test(String.fromCharCode(0x4e0d)), has.join(' '));
}
const RAW_ID = /(^|[^0-9])\d{17}(?![0-9])/;
const rawIn = (r) => Object.keys(r.state || {}).filter((k) => RAW_ID.test(JSON.stringify(r.state[k])));
{
  T('[10] runs to scan', PRIV.length >= 15, String(PRIV.length));
  for (const [label, r] of PRIV) T('[10] ' + label + ': written state free of raw steamIDs', rawIn(r).length === 0, rawIn(r).join(','));
  const legacy = { w: { 1: { pod: {}, p4: { 1: [[4, 5, [SID(1)]]] }, r4: [SID(1)] } }, cy: { 2: { x: [[SID(2), 5]] } }, cc: [{ x: [[SID(3), 1]] }], hall: { [SID(4)]: [] }, hallw: { [SID(4)]: 'h' } };
  T('[10] cupScrub turns raw steamIDs in p4 / r4 / chain x / record keys into pids', v.cupScrub(legacy) && !RAW_ID.test(JSON.stringify(legacy)));
  const SRC = fs.readFileSync(path.join(__dirname, '..', 'validate.js'), 'utf8');
  const mc = SRC.slice(SRC.indexOf('const maintainCup = async (st, counts) => {'), SRC.indexOf('const persistStartsSide = () => {'));
  const vsrc = SRC.slice(SRC.indexOf('function cupHallVerify('), SRC.indexOf('\n}\n', SRC.indexOf('function cupHallVerify(')));
  T('[10] the record rows come from the memory; the board is decoded only inside the read-back check, which never writes into the memory (review B: O1220)', mc.indexOf('cupHallDecode') < 0 && /cupHallPlan\(cup, /.test(mc) && /cupHallVerify\(cup, rowsH, /.test(mc) && vsrc.length > 500 && !/\bcup\.\w+(\[[^\]]*\])?\s*=[^=]/.test(vsrc) && !/\b(hall|hx)\[[^\]]*\]\s*=[^=]/.test(vsrc), 'verify ' + vsrc.length);
  T('[10] a conviction deletes on the carry chains\' weeks too and leaves the run out of them', /for \(const c of chainsC\) for \(const w of \(c\.from \|\| \[\]\)\.concat\(\[c\.to\]\)\)/.test(SRC) && /\(c\.x = c\.x \|\| \[\]\)\.push\(\[pX, packedC \| 0\]\)/.test(SRC) && /for \(const wk of weeksC\) \{/.test(SRC));
  T('[10] the carry copies are KeepBest (a late copy never lowers a better row of the week)', /leaderboardid: tid, steamid: r\.sid, score: r\.score, scoremethod: 'KeepBest'/.test(mc));
}

// ---- [11] mutation self-checks over main() ----
console.log('-- [11] mutation self-checks --');
{
  const SRCV = fs.readFileSync(path.join(__dirname, '..', 'validate.js'), 'utf8');
  const K1 = wkAdd(K, 1), K2 = wkAdd(K, 2);
  const lagRun = (script) => runW(E9.W1lag, E9.r1.state.SOLO_FILE, envAt(K2), script);
  const mutants = [
    ['the 4th place merged into pod (honor rows would carry a 4)', [['      v.pod[pc] = all.filter((e) => e[0] <= marks);\n', '      v.pod[pc] = all;\n']],
      (s) => posts(runW(E8.W, E8.solo0, { SEASON_NOW: midweek(wkAdd(E8.W1, 1)) }, s), BOARD.honor).some((p) => S.postDetails(p.body).slice(2).some((x) => (x & 0xff) === 4))],
    ['the carried rows not merged into the verdict', [['            rowsByPc[pc] = cupMergeRows([own[pc] || [], carried[pc]], cy.x);\n', '            void 0;\n']],
      (s) => { const c = cupOf(lagRun(s)); return !(c.w && c.w[K1] && c.w[K1].h[0] === 1); }],
    ['every week counted as an edition', [['        v.ed = v.h.some(Boolean) ? ++cup.ed : 0;\n', '        v.ed = ++cup.ed;\n']],
      (s) => cupOf(runW(E9.W, soloK(), envAt(K1), s)).ed !== v.cupEdition(K) - 1],
    ['the edition count starts one too high', [["  if (cup.ed == null) { cup.ed = cupEdition(cup.cf) - 1;", "  if (cup.ed == null) { cup.ed = cupEdition(cup.cf);"]],
      (s) => { const c = cupOf(runW(E9.W1, E9.r1.state.SOLO_FILE, envAt(K2), s)); const c0 = cupOf(runW(E9.W, soloK(), envAt(K1), s)); return c0.ed !== v.cupEdition(K) - 1 || (c.w && c.w[K1] && c.w[K1].ed) !== v.cupEdition(K); }],
    ['the record check\'s result not shown in the run summary (counted, shown nowhere)', [["s('cupHallCheck', '-')", "'-'"]],
      (s) => { const st = JSON.parse(JSON.stringify(E8.r1.state.SOLO_FILE)); st.cup.hrn = 0; const m = /record read-back check[^|]*\| ([^|]*) \|/.exec(runW(E8.W2, st, { SEASON_NOW: midweek(wkAdd(E8.W1, 1)) }, s).summary || ''); return !(m && m[1].trim() === '0 rewritten / 0 deleted / 0 left alone'); }],
    ['the record rewritten every run (hallw check gone)', [['    if (h === w) continue;\n', '']],
      (s) => posts(runW(E8.W2, E8.r1.state.SOLO_FILE, { SEASON_NOW: midweek(wkAdd(E8.W1, 1)) }, s), BOARD.hall).length > 0],
    ['a revoked title kept in the record', [['          cupHallRecalc(cup, Number(wk), pc, sid);\n', '']], null],   // a unit mutant (below)
    ['week V2_FROM - 1 given a 4th place (the V2_FROM gate gone)', [['bans, wk >= CUP.V2_FROM ? CUP.TITLE_PLACES : 0));', 'bans, CUP.TITLE_PLACES));']],
      (s) => { const c = cupOf(runW(E8.W, E8.solo0, { SEASON_NOW: midweek(wkAdd(E8.W1, 1)) }, s)); return !!(c.w && c.w[E8.W0] && c.w[E8.W0].p4); }],
    ['the team threshold 15 for every week', [['team: (week | 0) >= CUP.V2_FROM ? CUP.THR_TEAM : CUP.THR_TEAM_V1,', 'team: CUP.THR_TEAM_V1,']],
      (s) => { const c = cupOf(runW(E8.W, E8.solo0, { SEASON_NOW: midweek(wkAdd(E8.W1, 1)) }, s)); return !(c.w && c.w[E8.W1] && c.w[E8.W1].h[1] === 1); }],
    ['record rows written while the ban board is unread (no wait at all)', [['      const banWait = !banFull && nowH - Number(cup.hbu) < CUP_BAN_WAIT_MS;\n', '      const banWait = false;\n']],
      (s) => { const W = cloneW(E8.W); W.boards.push({ id: BOARD.ban, name: 'ban_board', entries: [] }); return posts(runW(W, E8.solo0, { SEASON_NOW: midweek(wkAdd(E8.W1, 1)), STUB_FAIL: JSON.stringify({ ban_board: 500 }) }, s), BOARD.hall).length > 0; }],
    ['the wait for an unread ban board never ends (no cap)', [['      const banWait = !banFull && nowH - Number(cup.hbu) < CUP_BAN_WAIT_MS;\n', '      const banWait = !banFull;\n']],
      (s) => posts(runW(E9b.Wban, E9b.late, Object.assign({}, E9b.envBan), s), BOARD.hall).length === 0],
    ['cf written before the week reaches it (the fallback frozen)', [['    if ((week | 0) < cf) return out;\n', '']],
      (s) => !!cupOf(runW(E9b.W, soloK(), envAt(wkAdd(K, 1), { CUP_CARRY_FROM: '209901' }), s)).cf],
    ['a convicted carried run merged back (x ignored)', [["    if (!r || r.sid == null || ex.has(pid(String(r.sid)) + ':' + (r.score | 0))) continue;", "    if (!r || r.sid == null) continue;"]],
      (s) => { const c = cupOf(runW(E9.W1x, E9.sx, envAt(K2), s)); return !(c.w && c.w[K1] && c.w[K1].n[0] === 2); }],
  ];
  for (const [label, edits, check] of mutants) {
    if (label === 'a revoked title kept in the record') {   // a unit mutant: cupRevoke loaded from the mutated source
      let src = SRCV; const [from, to] = edits[0];
      if (src.split(from).length !== 2) { bad('[11] mutant ' + label + ': anchor not found exactly once'); continue; }
      src = src.replace(from, () => to);
      const script = path.join(__dirname, '..', '.mutant-cup-rules-unit-' + process.pid + '.js');
      try {
        fs.writeFileSync(script, src);
        const m = require(script), W = C.V2_FROM, cup = { s: W, w: { [W]: { h: [1, 0, 0, 0], ed: 5, pod: { 1: [[1, 900, [v.pid(SID(1))]]] } } } };
        if (W < C.CARRY_FROM) delete cup.w[W].ed; else cup.cf = C.CARRY_FROM;
        m.cupHallAdd(cup, W); m.cupRevoke(cup, 1, 900, [SID(1)]);
        T('[11] mutant (' + label + ') is caught', !!(cup.hall && cup.hall[v.pid(SID(1))] && cup.hall[v.pid(SID(1))].length));
      } finally { try { fs.unlinkSync(script); } catch (e) {} }
      continue;
    }
    let src = SRCV, okAnchors = true;
    for (const [from, to] of edits) { if (src.split(from).length !== 2) { okAnchors = false; bad('[11] mutant ' + label + ': anchor not found exactly once: ' + from.slice(0, 70)); break; } src = src.replace(from, () => to); }
    if (!okAnchors) continue;
    const script = path.join(__dirname, '..', '.mutant-cup-rules-' + process.pid + '.js');
    try { fs.writeFileSync(script, src); T('[11] mutant (' + label + ') is caught', check(script)); }
    finally { try { fs.unlinkSync(script); } catch (e) {} }
  }
}

console.log(failN ? ('FAIL (cup-rules) ' + failN) : 'ALL PASS (cup-rules)');
process.exit(failN ? 1 : 0);
