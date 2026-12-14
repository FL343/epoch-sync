'use strict';
// endless co-op settle authority (match type 7): depth tail decode, depth-scaled sanity bounds,
// pacing gate with the start-chain credit rule, canonical per-seat CP debit replay, board key
// packing, matchmade CP earn mirror, and the start-orphan exemption.
const path = require('path');
process.env.RULES_CFG_FILE = require('path').join(require('os').tmpdir(), 'no-rules-cfg-' + process.pid, 'rules-cfg.json');   // O1247: never the live remote numbers (data), also when this file is run directly
const v = require(path.join(__dirname, '..', 'validate.js'));
const { ENDLESS, isEndlessMt, endlessTail, endlessGoalBase, endlessGoalFor, endlessCpGain, endlessContinueCost, endlessNib, endlessDebits, packEndlessScore, unpackEndlessScore, endlessRequiredMs, rosterConsensus, recordEndlessSignals, creditCp, sanityFlags, reconcileStarts, decodeRoster, sigPlayer, pairKey, pid } = v;

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const eq = (label, got, exp) => { const a = JSON.stringify(got), b = JSON.stringify(exp); if (a === b) ok(label + ' = ' + a); else bad(label + ' = ' + a + ' (EXPECT ' + b + ')'); };
const has = (label, got, flag) => { if (got.indexOf(flag) >= 0) ok(label + ' -> ' + flag); else bad(label + ' missing ' + flag + ' got=' + JSON.stringify(got)); };
const not = (label, got, flag) => { if (got.indexOf(flag) < 0) ok(label + ' (no ' + flag + ')'); else bad(label + ' unexpectedly flagged ' + flag + ' got=' + JSON.stringify(got)); };

const A = '76561198000000001', B = '76561198000000002', C = '76561198000000003';
const sidPair = (sid) => { const b = BigInt(sid); return [Number(b & 0xFFFFFFFFn) | 0, Number((b >> 32n) & 0xFFFFFFFFn) | 0]; };
// full wire-form type-7 settle record: 10 header + 2 scores + disp + 2x2 roster + 4 tail = 21 ints
function mk7(writer, seat, o) {
  o = o || {};
  const mt = o.mt == null ? 7 : o.mt;
  const scores = o.scores || [4000, 3500];
  const d = [0xB1, 3, mt, 222, 9, seat, 0, 0, (o.pc == null ? 2 : o.pc), (o.dur == null ? 1200 : o.dur)];
  for (let i = 0; i < (o.pc == null ? 2 : o.pc); i++) d.push(scores[i] | 0);
  d.push(o.disp == null ? 0 : o.disp);
  const ros = o.rosterSids || [A, B];
  for (const sid of ros) { const p = sidPair(sid); d.push(p[0], p[1]); }
  if (!o.noTail) d.push(o.startDepth | 0, o.endDepth == null ? 6 : o.endDepth | 0, o.cont | 0, o.tokens | 0);
  if (!o.noTail && o.seasonId != null) d.push(o.seasonId | 0);   // 5th tail int (2026-09-05 season snapshot)
  if (!o.noTail && o.seasonId != null && o.flags != null) d.push(o.flags | 0);   // 6th tail int (team competitive segment flags)
  if (!o.noTail && o.seasonId != null && o.flags != null && o.build != null) d.push(o.build | 0, o.picksLo | 0, o.picksHi | 0);   // 7th..9th (2026-09-07 perk build + pick log)
  if (!o.noTail && o.seasonId != null && o.flags != null && o.build != null && o.rerollLo != null) d.push(o.rerollLo | 0, o.rerollHi | 0);   // 10th..11th (2026-09-11 reroll bitmap)
  return { steamID: writer, d, roster: decodeRoster(d), dispCode: (o.disp == null ? 0 : o.disp) };
}
const grp = (...rs) => rs;

console.log('=== endless settle authority (type 7) ===');

// -- constants pinned (companion-repo lockstep re-pins the client-shared subset) --
eq('config pinned (levelSecs/frac/depthCap/scoreMult/scale/div)',
  [ENDLESS.MT, ENDLESS.LEVEL_SECONDS, ENDLESS.PACE_FRAC, ENDLESS.DEPTH_CAP, ENDLESS.SCORE_MULT, ENDLESS.BOARD_SCALE, ENDLESS.TIEBREAK_DIV],
  [7, 75, 0.5, 200000, 10, 10000, 1000]);   // O114 2026-08-26: level timer 60->75 (client lockstep)
eq('goal curve pinned', ENDLESS.GOAL, { start: 650, addonStart: 275, growEarly: 250, growLate: 50, earlyLevels: 9 });
eq('cp config pinned', ENDLESS.CP, { base: 10, rankBonus: [10, 5, 0, 0], rankedMult: 2.0 });
eq('continue ladder pinned', ENDLESS.CONTINUE, { base: 20, esc: 1.5 });
eq('isEndlessMt(7/0x17/2)', [isEndlessMt(7), isEndlessMt(0x17), isEndlessMt(2)], [true, true, false]);

// -- goal curve: value-pinned to the classic table (quadratic ramp then near-linear) --
eq('goalBase 1..12 (classic table)', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(endlessGoalBase),
  [650, 1175, 1950, 2975, 4250, 5775, 7550, 9575, 11850, 14375, 16950, 19575]);
eq('late slope: addon grows +50/level after the ramp', (endlessGoalBase(13) - endlessGoalBase(12)) - (endlessGoalBase(12) - endlessGoalBase(11)), 50);
eq('goalFor scales by player count', endlessGoalFor(5, 2), endlessGoalBase(5) * 2);
eq('goalBase clamps depth<1', endlessGoalBase(0), 650);

// -- tail decode --
const clean = mk7(A, 0, { startDepth: 0, endDepth: 6, cont: 0, tokens: 0 });
eq('tail decode (4-int legacy tail -> seasonId -1, flags 0, no perks)', endlessTail(clean.d), { startDepth: 0, endDepth: 6, continuesUsed: 0, tokensCp: 0, seasonId: -1, flags: 0, build: 0, picksLo: 0, picksHi: 0, rerollLo: 0, rerollHi: 0, resumeTag: 0 });
eq('missing tail -> null', endlessTail(mk7(A, 0, { noTail: true }).d), null);

// -- CP gain mirror (client computeCpGain): base 10 + rank bonus (valid only), ranked x2 --
eq('cp gain probes [valid r0 q, valid r0 rk, valid r1 q, valid r3 q, innocent q, innocent rk, abandoner]',
  [endlessCpGain('valid', 0, false), endlessCpGain('valid', 0, true), endlessCpGain('valid', 1, false), endlessCpGain('valid', 3, false), endlessCpGain('innocent', -1, false), endlessCpGain('innocent', -1, true), endlessCpGain('abandoner', 0, true)],
  [20, 40, 15, 10, 10, 20, 0]);

// -- continue ladder + canonical per-seat debit replay --
eq('continue ladder 1..5', [1, 2, 3, 4, 5].map(endlessContinueCost), [20, 30, 45, 68, 101]);
eq('nib decode', [endlessNib(0x21, 0), endlessNib(0x21, 1)], [1, 2]);
// knife-B (2026-08-13): the replay covers all 8 structural seats (production pc = 2-3; sanity
// pins nibbles beyond the seat count to zero, so the extra slots stay 0).
const Z6 = [0, 0, 0, 0, 0, 0];
eq('debits: single payer seat0 x2', endlessDebits(2), [50, 0].concat(Z6));
eq('debits: single payer seat1 x2', endlessDebits(2 << 4), [0, 50].concat(Z6));
eq('debits: seat0 x2 + seat1 x1 (seat-ascending rungs)', endlessDebits(2 | (1 << 4)), [50, 45].concat(Z6));
eq('debits sum == full ladder regardless of split', endlessDebits(1 | (2 << 4))[0] + endlessDebits(1 | (2 << 4))[1], 20 + 30 + 45);
eq('debits: none', endlessDebits(0), [0, 0].concat(Z6));
eq('debits: seat2 x1 after seat0 x1 (trio, rung order 0->2)', endlessDebits(1 | (1 << 8)), [20, 0, 30].concat([0, 0, 0, 0, 0]));
eq('nib decode seat2', endlessNib(0x321, 2), 3);

// -- board key packing: lex-monotone in (depth, team score), tiebreak saturates --
eq('pack(5, 3210000)/unpack', unpackEndlessScore(packEndlessScore(5, 3210000)), { depth: 5, tiebreak: 3210 });
eq('tiebreak saturation keeps depth dominance', packEndlessScore(5, 999999999) < packEndlessScore(6, 0), true);
eq('negative team score clamps tiebreak to 0', unpackEndlessScore(packEndlessScore(3, -500)).tiebreak, 0);
eq('depth cap fits int32 with headroom', packEndlessScore(ENDLESS.DEPTH_CAP, 999999999) <= 2147483647, true);

// -- pacing: depth-scaled minimum real time, start credit only up to the proven chain --
eq('fresh 0->10 needs 10 levels x 37.5s', endlessRequiredMs({ startDepth: 0, endDepth: 10 }, 0), 10 * 37500);
eq('resume 8->10 with chain 8: only the gain is owed', endlessRequiredMs({ startDepth: 8, endDepth: 10 }, 8), 2 * 37500);
eq('resume 8->10 with NO chain: full span owed (no time credit for an unproven start)', endlessRequiredMs({ startDepth: 8, endDepth: 10 }, 0), 10 * 37500);
eq('chain deeper than claim credits only startDepth', endlessRequiredMs({ startDepth: 8, endDepth: 10 }, 20), 2 * 37500);
eq('no gain -> no wait', endlessRequiredMs({ startDepth: 5, endDepth: 5 }, 5), 0);

// -- sanity branch (flag-don't-settle) --
const pair = (o) => grp(mk7(A, 0, o), mk7(B, 1, o));
eq('clean endless record -> []', sanityFlags(pair({ startDepth: 0, endDepth: 6 })), []);
eq('clean resumed record (deep scores under depth-scaled cap) -> []', sanityFlags(pair({ startDepth: 15, endDepth: 22, scores: [60000, 55000] })), []);
has('premade mask forged onto endless (0x17)', sanityFlags(pair({ mt: 0x17 })), 'mask');
// knife-B (2026-08-13): 3 seats are now a legal co-op form; client knife 3.7a (2026-09-12): 4 seats too (ENDLESS_MAX_PC); 5 stays forged
const trio = (o) => grp(mk7(A, 0, Object.assign({ pc: 3, scores: [400, 300, 200], rosterSids: [A, B, C] }, o)),
                        mk7(B, 1, Object.assign({ pc: 3, scores: [400, 300, 200], rosterSids: [A, B, C] }, o)));
eq('clean pc=3 record -> [] (knife-B trio track)', sanityFlags(trio({ startDepth: 0, endDepth: 6 })), []);
const D = '76561198000000004';
const quad = (o) => grp(mk7(A, 0, Object.assign({ pc: 4, scores: [400, 300, 200, 100], rosterSids: [A, B, C, D] }, o)),
                        mk7(B, 1, Object.assign({ pc: 4, scores: [400, 300, 200, 100], rosterSids: [A, B, C, D] }, o)));
eq('clean pc=4 record -> [] (knife 3.7a quad track)', sanityFlags(quad({ startDepth: 0, endDepth: 6 })), []);
has('quad: continues in seat-4 nibble forged (mask scales with pc)', sanityFlags(quad({ cont: 1 << 16 })), 'cont');
not('quad: seat-3 continue nibble legal', sanityFlags(quad({ cont: 1 << 12 })), 'cont');
has('pc=5 stays forged (ENDLESS_MAX_PC 4)', sanityFlags(grp(mk7(A, 0, { pc: 5, scores: [1, 2, 3, 4, 5], rosterSids: [A, B, C] }), mk7(B, 1, { pc: 5, scores: [1, 2, 3, 4, 5], rosterSids: [A, B, C] }))), 'pc');
eq('ENDLESS_MAX_PC exported = 4 (client registry lockstep)', v.ENDLESS_MAX_PC, 4);
has('trio: continues in seat-3 nibble forged (mask scales with pc)', sanityFlags(trio({ cont: 1 << 12 })), 'cont');
not('trio: seat-2 continue nibble legal', sanityFlags(trio({ cont: 1 << 8 })), 'cont');
not('trio: score cap scales x3 (14k at depth 6 x3 players)', sanityFlags(trio({ startDepth: 0, endDepth: 6, scores: [14000, 100, 100] })), 'score');
has('trio: score over its own x3 cap still flags (60k at depth 1)', sanityFlags(trio({ startDepth: 0, endDepth: 1, scores: [60000, 100, 100] })), 'score');
has('missing tail', sanityFlags(pair({ noTail: true })), 'tail');
has('depth inversion (end < start)', sanityFlags(pair({ startDepth: 9, endDepth: 3 })), 'depth');
has('depth over structural cap', sanityFlags(pair({ startDepth: 0, endDepth: 300000 })), 'depth');
has('continues in nonexistent seat nibbles', sanityFlags(pair({ cont: 1 << 8 })), 'cont');
has('tokensCp nonzero (retired channel = tamper tell)', sanityFlags(pair({ tokens: 1 })), 'tokens');
has('score over depth-scaled cap (13k at depth 1)', sanityFlags(pair({ startDepth: 0, endDepth: 1, scores: [14000, 100] })), 'score');
not('same 14k score is fine at depth 6 (cap scales)', sanityFlags(pair({ startDepth: 0, endDepth: 6, scores: [14000, 100] })), 'score');
has('score under shared floor', sanityFlags(pair({ scores: [-60000, 100] })), 'score');
not('marathon session duration is legal for endless', sanityFlags(pair({ dur: 90000 })), 'duration');
has('negative duration still garbage', sanityFlags(pair({ dur: -5 })), 'duration');
has('dup writer still applies', sanityFlags(grp(mk7(A, 0, {}), mk7(A, 1, {}))), 'dup-writer');

// -- roster consensus (CP debits target the roster, not just writers) --
eq('rosterConsensus 2/2 agreement', rosterConsensus(pair({})), { 0: A, 1: B });
eq('rosterConsensus split vote -> seat dropped', rosterConsensus(grp(mk7(A, 0, {}), mk7(B, 1, { rosterSids: [C, B] }))), { 1: B });

// -- endless signals: participation counter + co-op pair edge (backs report verification + audit closure) --
{
  const s = { day: { d: 0, n: {} }, players: {}, pairs: {}, flagged: {}, rep: {}, rseen: {} };
  recordEndlessSignals(s, [A, B], 5000);
  const pa = s.players[pid(A)], pb = s.players[pid(B)], pe = s.pairs[pairKey(pid(A), pid(B))];
  eq('both players get e counter (incl. potential non-writers)', [pa && pa.e, pb && pb.e], [1, 1]);
  eq('no matchmade counters polluted (g/w stay 0)', [pa.g | 0, pa.w | 0], [0, 0]);
  eq('pair edge n/t recorded (co-op = together)', [pe && pe.n, pe && pe.t], [1, 1]);
}

// -- matchmade CP earn mirror (creditCp beside creditXp; endless never passes through here) --
{
  const cp = {}, changed = {};
  const gq = [
    { steamID: A, d: [0xB1, 3, 1, 1, 1, 0, 1, 1, 2, 600, 500, 400], dispCode: 0 },
    { steamID: B, d: [0xB1, 3, 1, 1, 1, 1, 0, 2, 2, 600, 500, 400], dispCode: 2 },
  ];
  creditCp(gq, 1, { [A]: 1, [B]: 2 }, cp, changed);
  eq('quick: valid rank1 +20, innocent +10', [cp[A], cp[B]], [20, 10]);
  creditCp(gq, 2, { [A]: 1, [B]: 2 }, cp, changed);
  eq('ranked doubles (accumulates on the wallet)', [cp[A], cp[B]], [20 + 40, 10 + 20]);
  const gAb = [{ steamID: A, d: [0xB1, 3, 2, 1, 1, 0, 0, 2, 2, 600, 0, 0], dispCode: 5 }];
  const cp2 = {}, ch2 = {};
  creditCp(gAb, 2, { [A]: 2 }, cp2, ch2);
  eq('abandoner earns nothing (no wallet entry)', cp2[A] == null, true);
}

// -- start-orphan exemption: a type-7 orphan start never convicts, and is TTL-pruned --
{
  const D = '76561198000000004';
  const leavers = {}, processed = new Set();
  const pending = {
    m7: { t0: 0, mt: 7, roster: { 0: pid(A), 1: pid(B) }, settled: [] },            // mature far past matchmade maturity
    m7old: { t0: -(31 * 86400000), mt: 7, roster: { 0: pid(A) }, settled: [] },     // past the endless TTL
    mq: { t0: 0, mt: 1, roster: { 0: pid(C), 1: pid(D) }, settled: [], started: [pid(C), pid(D)] },   // matchmade control: convicts (both wrote their own start, Q69)
  };
  const res = reconcileStarts([], {}, new Set(), processed, pending, leavers, 8 * 3600 * 1000, 2 * 3600 * 1000);
  eq('type-7 orphan start: entry kept as pacing anchor', !!pending.m7, true);
  eq('type-7 orphan start: zero exit-rate hits on its roster', [leavers[pid(A)], leavers[pid(B)]], [undefined, undefined]);
  eq('matchmade control still convicts both absentees', [res.convicted, leavers[pid(C)] && leavers[pid(C)].leaves], [2, 1]);
  eq('type-7 entry past TTL pruned silently', pending.m7old, undefined);
  eq('type-7 keys never marked processed by the orphan path', processed.has('m7'), false);
}

// -- M3 (2026-07-19 audit): zero-tail abstention -- a cold reconnector who lands straight on
//    results carries an all-zero tail with honest scores; the strict byte-equal vector used to
//    flag the whole group forged (never settles). Abstention: scores strict, non-zero tails
//    strict, all-zero = no claim; canonical (non-zero) record keys the settle. --
{
  const { endlessAbstention } = v;
  const host = mk7(A, 0, { startDepth: 0, endDepth: 6, cont: 0x21, tokens: 0 });
  const zero = mk7(B, 1, { startDepth: 0, endDepth: 0, cont: 0, tokens: 0 });
  let r = endlessAbstention([zero, host], 8);
  eq('zero-tail abstains: consistent, canon = non-zero record', [r.same, r.canonIdx], [true, 1]);
  r = endlessAbstention([host, zero], 8);
  eq('order agnostic (canon already at 0)', [r.same, r.canonIdx], [true, 0]);
  const forged = mk7(B, 1, { startDepth: 0, endDepth: 9, cont: 0, tokens: 0 });
  eq('fabricated NON-zero tail stays inconsistent (flags as before)', endlessAbstention([host, forged], 8).same, false);
  const badScore = mk7(B, 1, { scores: [4000, 9999], startDepth: 0, endDepth: 0, cont: 0, tokens: 0 });
  eq('score divergence never excused by abstention', endlessAbstention([host, badScore], 8).same, false);
  const zero2 = mk7(A, 0, { startDepth: 0, endDepth: 0, cont: 0, tokens: 0 });
  eq('all-zero group: consistent at depth 0 (no entry/debit downstream)', endlessAbstention([zero2, zero], 8), { same: true, canonIdx: 0 });
  eq('missing tail stays malformed/inconsistent', endlessAbstention([host, mk7(B, 1, { noTail: true })], 8).same, false);
}

// -- 2026-09-05: 5th tail int = season snapshot (world replay key) + depth-progress XP --
{
  const { endlessAbstention, computeXpEndless, creditXpEndless, ENDLESS_XP, PRIVATE_XP } = v;
  const s1 = mk7(A, 0, { startDepth: 0, endDepth: 6, seasonId: 1 });
  eq('tail decode with seasonId', endlessTail(s1.d), { startDepth: 0, endDepth: 6, continuesUsed: 0, tokensCp: 0, seasonId: 1, flags: 0, build: 0, picksLo: 0, picksHi: 0, rerollLo: 0, rerollHi: 0, resumeTag: 0 });
  eq('tail decode with the 6th int (segment flags)', endlessTail(mk7(A, 0, { startDepth: 5, endDepth: 10, seasonId: 1, flags: 9 }).d).flags, 9);
  // 2026-09-07: 7th..9th ints = perk build word + pick log (lo/hi); 9-int tails are consistency-compared in full (lockstep build)
  {
    const p9 = mk7(A, 0, { startDepth: 0, endDepth: 6, seasonId: 1, flags: 0, build: 41411, picksLo: 1567312775, picksHi: 2874452 });
    eq('9-int tail decode (build / picksLo / picksHi)', [endlessTail(p9.d).build, endlessTail(p9.d).picksLo, endlessTail(p9.d).picksHi], [41411, 1567312775, 2874452]);
    const p11 = mk7(A, 0, { startDepth: 0, endDepth: 9, seasonId: 1, flags: 0, build: 0, picksLo: 0, picksHi: 0, rerollLo: 5, rerollHi: 0 });
    eq('11-int tail decode (rerollLo / rerollHi; 2026-09-11)', [endlessTail(p11.d).rerollLo, endlessTail(p11.d).rerollHi, endlessTail(p9.d).rerollLo], [5, 0, 0]);
    eq('rerollChain: bits at depth 3+9 with endDepth 9 -> ok; bit at depth 12 (k=3) with endDepth 9 -> reroll-ahead; lost bit vs run -> reroll-lost',
      [v.rerollChain({ rerollLo: 5, rerollHi: 0, endDepth: 9 }, null), v.rerollChain({ rerollLo: 8, rerollHi: 0, endDepth: 9 }, null), v.rerollChain({ rerollLo: 4, rerollHi: 0, endDepth: 14 }, { rr: { lo: 5, hi: 0 } }), v.rerollChain({ rerollLo: 13, rerollHi: 0, endDepth: 14 }, { rr: { lo: 5, hi: 0 } })],
      [null, 'reroll-ahead', 'reroll-lost', null]);
    // O218 casual token resume (e2e 2026-09-12): row = checkpoint snapshot at depth 5 -> the dead timeline's bits for targets 6/9 (k=1,2)
    //   may be lost; a lost bit for target 3 (k=0, decided before the checkpoint) is still a rejection; competitive keeps the full rule
    eq('rerollChain casual resume: bits beyond the resume depth may be lost (5: k>=1 masked) / bit <= resume depth lost -> reroll-lost / resumeAt 6 keeps k=1 / competitive unchanged',
      [v.rerollChain({ rerollLo: 1, rerollHi: 0, endDepth: 8 }, { rr: { lo: 7, hi: 0 } }, 3, 5), v.rerollChain({ rerollLo: 2, rerollHi: 0, endDepth: 8 }, { rr: { lo: 3, hi: 0 } }, 3, 5),
       v.rerollChain({ rerollLo: 1, rerollHi: 0, endDepth: 8 }, { rr: { lo: 3, hi: 0 } }, 3, 6), v.rerollChain({ rerollLo: 1, rerollHi: 0, endDepth: 8 }, { rr: { lo: 3, hi: 0 } }, 3), v.rerollChain({ rerollLo: 1, rerollHi: 0, endDepth: 8 }, { rr: { lo: 3, hi: 0 } }, 0, 5)],
      [null, 'reroll-lost', 'reroll-lost', 'reroll-lost', null]);
    eq('9-int tail record length = 11 + 3pc + 9', p9.d.length, 11 + 3 * 2 + 9);
    const p9b = mk7(B, 1, { startDepth: 0, endDepth: 6, seasonId: 1, flags: 0, build: 41411, picksLo: 1567312775, picksHi: 2874452 });
    const p9x = mk7(B, 1, { startDepth: 0, endDepth: 6, seasonId: 1, flags: 0, build: 41412, picksLo: 1567312775, picksHi: 2874452 });
    eq('abstention vector covers the perk ints: same build -> consistent', v.endlessAbstention([p9, p9b], 8).same, true);
    eq('abstention vector covers the perk ints: a different build word -> inconsistent', v.endlessAbstention([p9, p9x], 8).same, false);
    eq('a 9-int tail still passes sanity (perk ints carry no domain of their own here)', sanityFlags(grp(p9, p9b)), []);
    // replay gate exported for the lanes: build 0 / picks 0 is trivially fine, a build without a log is not
    eq('verifyPerkPicks exported: no perks -> ok', v.verifyPerkPicks({ build: 0, picksLo: 0, picksHi: 0, seasonId: 1, endDepth: 6 }, null, 2).ok, true);
    eq('verifyPerkPicks exported: build without a pick log -> perk_forge', v.verifyPerkPicks({ build: 41411, picksLo: 0, picksHi: 0, seasonId: 1, endDepth: 6 }, null, 2).reason, 'perk_forge');
  }
  eq('5-int tail record -> [] (season in domain)', sanityFlags(grp(s1, mk7(B, 1, { startDepth: 0, endDepth: 6, seasonId: 1 }))), []);
  has('season out of domain flags', sanityFlags(grp(mk7(A, 0, { seasonId: 5000 }), mk7(B, 1, { seasonId: 5000 }))), 'season');
  not('legacy 4-int tail never flags season', sanityFlags(pair({ startDepth: 0, endDepth: 6 })), 'season');
  // abstention with 5-int tails: a zero tail is "first four zero" (the snapshot is not a claim about the run)
  const host5 = mk7(A, 0, { startDepth: 0, endDepth: 6, cont: 0x21, seasonId: 2 });
  const zero5 = mk7(B, 1, { startDepth: 0, endDepth: 0, cont: 0, seasonId: 2 });
  eq('5-int zero tail abstains (canon = non-zero record)', endlessAbstention([zero5, host5], 8), { same: true, canonIdx: 1 });
  const seasonForged = mk7(B, 1, { startDepth: 0, endDepth: 6, cont: 0x21, seasonId: 3 });
  eq('season mismatch between non-zero tails = inconsistent', endlessAbstention([host5, seasonForged], 8).same, false);
  eq('identical 5-int tails consistent', endlessAbstention([host5, mk7(B, 1, { startDepth: 0, endDepth: 6, cont: 0x21, seasonId: 2 })], 8), { same: true, canonIdx: 0 });
  // depth-progress XP (client mirror pinned by the companion lockstep suite)
  eq('ENDLESS_XP pinned (perDepth 9 == PRIVATE_XP.perLevel)', [ENDLESS_XP.perDepth, PRIVATE_XP.perLevel], [9, 9]);
  eq('computeXpEndless probes [0->20, 15->22, 5->5, 9->3, 0->10 x1.4]',
    [computeXpEndless(0, 20, 1), computeXpEndless(15, 22, 1), computeXpEndless(5, 5, 1), computeXpEndless(9, 3, 1), computeXpEndless(0, 10, 1.4)], [180, 63, 0, 0, 126]);
  const xp = {}, ch = {};
  creditXpEndless([s1, mk7(B, 1, { startDepth: 0, endDepth: 6, seasonId: 1, disp: 5 })], endlessTail(s1.d), xp, ch, null);
  eq('writers credited (+54 for 0->6), abandoner nothing', [xp[A], ch[A], xp[B] == null], [54, 54, true]);
  const xp2 = { [A]: 300 * 5 + 1 }, ch2 = {};   // level 5 -> +5% boost (pre-credit board value)
  creditXpEndless([mk7(A, 0, { startDepth: 0, endDepth: 10 })], { startDepth: 0, endDepth: 10 }, xp2, ch2, null);
  eq('level boost applies (Lv5 +5%: 90 -> 95)', xp2[A] - 1501, 95);
  eq('day cap raised to the 24h ceiling (25000)', PRIVATE_XP.dayCapXp, 25000);
}

console.log('=== ' + (failN === 0 ? 'PASS' : 'FAIL') + ' — ' + failN + ' fail (endless-settle) ===');
process.exit(failN === 0 ? 0 : 1);
