'use strict';
// O1197-C (client 0.7.9): the contract slot on the reconcile side -- the 4th build slot (build bits 27-31) signed once at the 15th
//   level (pick-log bits 60-62 = signing record S) and the self-chosen replacement (pick-log values 6 / 7).
// [1] shape before everything: S > 4 / S without the signing draw -> picks-shape; code without S (or S 1..3 without code) -> build-shape
// [2] competitive gate (season coordinator 2026-12-05, four conditions): contract slot on a competitive record counts only when the
//     record's season is an integer >= PACT_SEASON_MIN and <= the reconcile season at the first hold (f.pactSeen); otherwise perk_wait
//     (not a forgery, nobody flagged). Casual records never wait. Mutations: gate answering perk_forge / gate before shape -> red.
// [3] isPrefix (T4 / T18): S never changes once signed; an old-rules run (past the signing draw unsigned) never grows one; a token resume
//     at or before the signing draw may sign again.
// [4] signed runs end to end: client-shaped logs (vendor pactCandidates / pactApply / pickApply) verify; buildAt / buildsOf carry the
//     signing from the signing draw on; debtCashOf counts the debt contract's signing (Lv1 cash, in every range touching the signing
//     window 15..20) and upgrades (at their draw depth); mutation: the signing at its draw depth only -> red.
// [5] pactHold / pactSeen: the first hold keeps { t0, ps }, waits, goes after the chain wait (not settled), prunes, counts;
//     pactWaitPrune (also from the job's pruneSolo: rules-season review D) + mutation: pruned after the map is taken -> red.
// [6] seedcap: needPact spots the top bits; a core without pact=1 defers those groups.
// [7] validate.js wiring pins: the three competitive call sites pass f.pactSeen and the two lanes hold on perk_wait (the solo wait
//     notes its run, elpHold(false): review A -- its main() test is test/elp-gap-hold.js [3] / [4]); pruneSolo prunes; casual untouched.
// [8] solo lane model: (a) / (b) in order, a run goes together; (c) ACCEPTED edge (review C): a segment first seen after its run went
//     and the gate opened settles by the gap rule (part paid, only ever more).
// [10] watch counter (FU10 + FU6 12-06, the opening watch; counting only): pactRec (code or signing record) + every call site of
//     validate.js pactCount pinned (veto / held name the match: one line each, so a watch counts each match once), nothing else reads
//     the counts, the log line comes before the summary path check; mutation: pactRec
//     without the signing record -> red. The real job's counts: test/elp-gap-hold.js [3] (held / settled).
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const perks = require(path.join(ROOT, 'perks.js'));
const A = require(path.join(ROOT, 'attest.js'));
const P = perks.load();

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (m, c) => (c ? ok(m) : bad(m));
const eq = (m, got, exp) => { const a = JSON.stringify(got), b = JSON.stringify(exp); if (a === b) ok(m + ' = ' + a); else bad(m + ' = ' + a + ' (EXPECT ' + b + ')'); };

// a client-shaped run (client endless-run order: drawCtxAt -> candidates -> pickApply; signing window after the 3rd draw)
let seed = 11970;
const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed / 4294967296; };
function runLog(o) {
  const base = { mode: o.pc >= 2 ? 'coop' : 'solo', seasonId: o.season, channel: 'ea', runSeed: o.runSeed, casual: !!o.casual };
  const sS = P.seasonSeed(o.season);
  const E = { build: 0, picksArr: P.emptyPicks(), drawIdx: 0, skipBank: 0, gates: o.gates == null ? 3 : o.gates };
  for (let k = 0; k < o.draws; k++) {
    if (k === P.PACT_AT_DRAW && (E.gates & 1)) {
      const pc = P.pactCandidates(sS, E.build, base);
      let s = o.sign || 1;
      if (o.want != null) { const i = pc.findIndex(c => c.id === o.want); s = i >= 0 ? i + 1 : 4; }
      if (s >= 1 && s <= 3 && !pc[s - 1]) s = 4;
      if (!P.pactApply(E, s, s === 4 ? 0 : pc[s - 1].code)) throw new Error('pactApply');
    }
    const ctx = P.drawCtxAt(sS, E.picksArr, k, base);
    const cs = P.candidates(sS, P.depthOfDraw(k), E.build >>> 0, k, E.skipBank | 0, Object.assign({}, base, ctx));
    let ch = (rnd() < 0.1 || !cs.length) ? 5 : 1 + Math.floor(rnd() * cs.length);
    const up = cs.findIndex(c => c.slot === 3);
    if (up >= 0 && (o.upgrade || rnd() < 0.6)) ch = up + 1;
    if (ch === 4 && !E.skipBank) ch = 1;
    const sw = P.selfPickIdx(cs);
    if (o.swap && sw >= 0 && rnd() < 0.5 && P.swapSlotOf(E.build, cs, 6) >= 0) ch = 6;
    let slot = -1, id = 0, lv = 0, clr = -1;
    if (ch === 6 || ch === 7) { slot = P.swapSlotOf(E.build, cs, ch); id = cs[sw].id; lv = 1; }
    else if (ch !== 5) { const c = cs[ch - 1]; slot = c.slot; id = c.id; lv = c.lv; clr = c.clr != null ? c.clr : -1; }
    if (!P.pickApply(E, k, ch, slot, id, lv, clr)) throw new Error('pickApply ' + k + ' ' + ch);
  }
  const pk = P.packPicks(E.picksArr);
  return { build: E.build >>> 0, picksLo: pk.lo, picksHi: pk.hi, seasonId: o.season, endDepth: P.depthOfDraw(o.draws - 1) + 2, runSeed: o.runSeed, flags: o.flags | 0, E };
}

console.log('=== [1] shape before the gate ===');
{
  const f = runLog({ pc: 1, season: 1, runSeed: 101, draws: 6, sign: 2 });
  const arr = P.unpackPicks(f.picksLo, f.picksHi);
  T('fixture: a signed log carries S 2 and a contract code', arr.pact === 2 && P.pactCodeOfBuild(f.build) !== 0);
  const F = (o) => Object.assign({}, f, { pactSeen: 1 }, o);
  eq('S 5 (bit 60-62 = 5) -> picks-shape', perks.verifyPerkPicks(F({ picksHi: (f.picksHi & 0x0fffffff) | (5 << 28) }), null, 1, 'ea').why, 'picks-shape');
  eq('bit 63 set -> picks-shape', perks.verifyPerkPicks(F({ picksHi: f.picksHi | (1 << 31) }), null, 1, 'ea').why, 'picks-shape');
  const two = P.packPicks([1, 1], 4);
  eq('S on a 2-draw log -> picks-shape', perks.verifyPerkPicks(F({ build: 0, picksLo: two.lo, picksHi: two.hi }), null, 1, 'ea').why, 'picks-shape');
  eq('contract code without S -> build-shape', perks.verifyPerkPicks(F({ picksHi: f.picksHi & 0x0fffffff }), null, 1, 'ea').why, 'build-shape');
  eq('S 2 without a contract code -> build-shape', perks.verifyPerkPicks(F({ build: f.build & 0x7ffffff }), null, 1, 'ea').why, 'build-shape');
  eq('the same shapes on a competitive record before the gate season still reject (shape first)', perks.verifyPerkPicks(F({ seasonId: 0, pactSeen: 0, picksHi: f.picksHi & 0x0fffffff }), null, 1, 'ea').why, 'build-shape');
  eq('the honest record (gate open: season 1, seen 1) verifies', [perks.verifyPerkPicks(F(), null, 1, 'ea').ok, perks.verifyPerkPicks(F(), null, 1, 'ea').build], [true, f.build]);
}

console.log('=== [2] competitive season gate ===');
{
  const fs1 = runLog({ pc: 1, season: 1, runSeed: 202, draws: 7, sign: 1 });
  const fs0 = runLog({ pc: 1, season: 0, runSeed: 203, draws: 7, sign: 3 });
  const fd = runLog({ pc: 1, season: 0, runSeed: 204, draws: 7, sign: 4 });   // declined: S 4, no code
  const fOld = runLog({ pc: 1, season: 0, runSeed: 205, draws: 7, gates: 0 });  // slot off: S 0, old rules
  const V = (f, o) => perks.verifyPerkPicks(Object.assign({}, f, o), null, (o && o.pc) || 1, 'ea');
  eq('competitive solo, season 0 (founding) -> perk_wait (gate N = 1)', [V(fs0, { pactSeen: 0 }).reason, V(fs0, { pactSeen: 0 }).why], ['perk_wait', 'pact-season']);
  eq('declined (S 4, no code) is a contract-slot record too -> perk_wait', V(fd, { pactSeen: 0 }).reason, 'perk_wait');
  eq('old-rules record (slot off, S 0) on season 0 -> verified as before', V(fOld, { pactSeen: 0 }).ok, true);
  eq('season 1 record, reconcile season 1 -> ok', V(fs1, { pactSeen: 1 }).ok, true);
  eq('season 1 record first held while the reconcile was in season 0 (a client stamping a season ahead) -> perk_wait', V(fs1, { pactSeen: 0 }).reason, 'perk_wait');
  eq('no pactSeen passed (a caller that forgot it) -> perk_wait, never a pass', V(fs1, {}).reason, 'perk_wait');
  eq('season -1 / missing on a contract record -> perk_wait', [V(fs1, { seasonId: -1, pactSeen: 1 }).reason, V(fs1, { seasonId: undefined, pactSeen: 1 }).reason], ['perk_wait', 'perk_wait']);
  eq('casual solo (SEG_CASUAL) / classic never waits', [V(fs0, { flags: A.SEG_CASUAL, pactSeen: 0 }).ok, V(fs0, { flags: A.SEG_CASUAL }).ok], [true, true]);
  const ft = runLog({ pc: 2, season: 0, runSeed: 206, draws: 7, sign: 2, flags: A.SEG_COMP });
  eq('team competitive (pc 2, SEG_COMP) season 0 -> perk_wait; the same log as casual co-op (no SEG_COMP) -> ok', [V(ft, { pc: 2, pactSeen: 0 }).reason, V(ft, { pc: 2, flags: 0, pactSeen: 0 }).ok], ['perk_wait', true]);
  const pv = V(fs0, { pactSeen: 0 });
  eq('perk_wait carries the record season and the season it was judged by', [pv.season, pv.seen], [0, 0]);
  // mutations
  const SRC = fs.readFileSync(path.join(ROOT, 'perks.js'), 'utf8');
  const loadMut = (a, b) => {
    if (SRC.split(a).length !== 2) throw new Error('anchor ' + a.slice(0, 50));
    const m = { exports: {} };
    new Function('module', 'exports', 'require', '__dirname', SRC.replace(a, b))(m, m.exports, (p) => require(p.startsWith('.') ? path.join(ROOT, p) : p), ROOT);
    return m.exports;
  };
  const M0 = loadMut('const PACT_SEASON_MIN = 1;', 'const PACT_SEASON_MIN = 0;');
  eq('PACT_SEASON_MIN 0 (open in the founding season): the season-0 record verifies; a season-1 stamp seen in season 0 still waits', [M0.verifyPerkPicks(Object.assign({}, fs0, { pactSeen: 0 }), null, 1, 'ea').ok, M0.verifyPerkPicks(Object.assign({}, fs1, { pactSeen: 0 }), null, 1, 'ea').reason], [true, 'perk_wait']);
  const M1 = loadMut("return { ok: false, reason: 'perk_wait', why: 'pact-season', season: f && f.seasonId, seen: f && f.pactSeen };", "return { ok: false, reason: 'perk_forge', why: 'pact-season' };");
  T('mutation: the gate answers perk_forge -> this check sees a forgery verdict (red)', M1.verifyPerkPicks(Object.assign({}, fs0, { pactSeen: 0 }), null, 1, 'ea').reason === 'perk_forge');
}

console.log('=== [3] isPrefix with the signing record (T4 / T18) ===');
{
  const L = (arr, S) => P.packPicks(arr, S);
  const p3 = L([1, 2, 1], 0), p3s1 = L([1, 2, 1], 1), p4s1 = L([1, 2, 1, 3], 1), p4s2 = L([1, 2, 1, 3], 2), p4s0 = L([1, 2, 1, 3], 0), p5s0 = L([1, 2, 1, 3, 1], 0), p5s3 = L([1, 2, 1, 3, 1], 3);
  const ip = (a, b, up) => perks.isPrefix(a.lo, a.hi, b.lo, b.hi, up);
  eq('T4: signed 1, a later segment signed 2 -> not a prefix', ip(p4s1, p4s2), false);
  eq('signed 1 -> same 1 later -> prefix', ip(p3s1, p4s1), true);
  eq('signed, then a later segment without S -> not a prefix', ip(p4s1, p4s0), false);
  eq('prev 3 draws unsigned (closed at the 15th level, signing window not reached) -> a later segment may sign', ip(p3, p4s2), true);
  eq('T18: prev 4 draws unsigned (old-rules run) -> a later segment with a contract slot is rejected', ip(p4s0, p5s3), false);
  eq('old-rules run stays unsigned -> prefix', ip(p4s0, p5s0), true);
  eq('T18: a token resume at the 10th-level checkpoint (upTo 2) may sign another contract', ip(p4s1, L([1, 2, 3, 3], 2), 2), true);
  eq('a token resume at the 15th-level checkpoint (upTo 3) may sign again (the checkpoint can predate the signing)', ip(p4s1, L([1, 2, 1, 2], 2), 3), true);
  eq('a token resume past the signing (upTo 4) keeps the signing record', [ip(p4s1, L([1, 2, 1, 3], 2), 4), ip(p4s1, L([1, 2, 1, 3, 2], 1), 4)], [false, true]);
  eq('the picks themselves are compared as before (a changed pick -> not a prefix)', ip(p4s1, L([1, 2, 2, 3], 1)), false);
}

console.log('=== [4] signed runs end to end (verify / buildAt / buildsOf / debtCashOf) ===');
{
  let allOk = true, swaps = 0, n = 0;
  for (let i = 0; i < 60; i++) {
    const comp = i % 3 !== 0;
    const pc = (i % 4 === 1) ? 2 : 1;
    const flags = comp ? (pc >= 2 ? A.SEG_COMP : 0) : (pc >= 2 ? 0 : A.SEG_CASUAL);
    const f = runLog({ pc, season: 1, runSeed: 3000 + i * 17, draws: 4 + (i % 9), sign: 1 + (i % 4), swap: i % 2 === 0, flags, casual: !comp && pc >= 2 });
    const arr = P.unpackPicks(f.picksLo, f.picksHi);
    swaps += arr.filter(v => v === 6 || v === 7).length;
    const pv = perks.verifyPerkPicks(Object.assign({}, f, { pactSeen: 1 }), null, pc, 'ea');
    if (!pv.ok || pv.build !== f.build) { allOk = false; console.log('    run ' + i + ' ' + JSON.stringify(pv)); }
    n++;
  }
  T('60 client-shaped runs (signed / declined, 6 / 7 swaps ' + swaps + ', solo / team, competitive gate open / casual) verify to the client build', allOk && n === 60 && swaps > 0);
  // buildAt / buildsOf: no contract before the signing draw, the contract from it on
  const f = runLog({ pc: 1, season: 1, runSeed: 4242, draws: 6, sign: 1 });
  const g = Object.assign({}, f, { pactSeen: 1 });
  const b10 = perks.buildAt(g, 10, 1, 'ea'), b15 = perks.buildAt(g, 15, 1, 'ea'), b30 = perks.buildAt(g, 30, 1, 'ea');
  eq('buildAt 10 (2 draws): no contract slot; buildAt 15 (3 draws + the signing): the contract; buildAt 30 == the record build', [P.pactCodeOfBuild(b10.build), P.pactCodeOfBuild(b15.build) !== 0, b30.build === f.build], [0, true, true]);
  const bl = perks.buildsOf(g, 1, 'ea');
  eq('buildsOf: per-draw list, the contract code from the 3rd entry on', [bl.ok, bl.builds.map(b => P.pactCodeOfBuild(b) !== 0)], [true, [false, false, true, true, true, true]]);
  // debt contract signed (Lv1 cash at the 15th level) + its upgrades (that tier's cash)
  let fd = null;
  for (let i = 0; i < 200 && !fd; i++) {
    const t = runLog({ pc: 1, season: 1, runSeed: 9000 + i, draws: 12, want: 46, upgrade: true });
    if (P.pactOfBuild(t.build) && P.pactOfBuild(t.build).id === 46) fd = t;
  }
  T('found a run that signed the debt contract', !!fd);
  if (fd) {
    const lv = P.pactOfBuild(fd.build).lv;
    const want = [1, 2, 3].filter(l => l <= lv).reduce((s, l) => s + P.feeCashOf(46, l), 0);
    const dc = perks.debtCashOf(Object.assign({}, fd, { pactSeen: 1 }), 1, 'ea', 0, 999);
    eq('debtCashOf counts the signing (Lv1 cash) and every contract-slot upgrade (Lv' + lv + ')', dc.cash, want);
    eq('debtCashOf over [0, 14] (before the signing) = 0; over [15, 15] = the Lv1 cash', [perks.debtCashOf(fd, 1, 'ea', 0, 14).cash, perks.debtCashOf(fd, 1, 'ea', 15, 15).cash], [0, P.feeCashOf(46, 1)]);
    // the client pays the signing cash at the level it signs (15..20: a re-asked co-op signing or a resumed run signs later, before the
    //   4th draw), the log puts the contract at the signing draw (15) -> a segment inside the window that starts after the 15th level
    //   must still see it (coordinator FU10 / core-n 2026-12-06: fee= has to match what the guard paid, or an honest run is capped short)
    const lv1 = P.feeCashOf(46, 1), seg = (M, a, b) => M.debtCashOf(fd, 1, 'ea', a, b).cash;
    eq('debtCashOf over [16, 16] / [17, 18] (a segment inside the signing window, after the signing draw\'s depth) = the Lv1 cash', [seg(perks, 16, 16), seg(perks, 17, 18)], [lv1, lv1]);
    eq('debtCashOf over [0, 20] + [21, 999] = the whole log (the window lies inside the first part: nothing lost, nothing twice)', seg(perks, 0, 20) + seg(perks, 21, 999), want);
    const SRC4 = fs.readFileSync(path.join(ROOT, 'perks.js'), 'utf8');
    const mut4 = (pairs) => {
      let s = SRC4;
      for (const [a, b] of pairs) { if (s.split(a).length !== 2) throw new Error('anchor ' + a.slice(0, 50)); s = s.replace(a, b); }
      const m = { exports: {} };
      new Function('module', 'exports', 'require', '__dirname', s)(m, m.exports, (p) => require(p.startsWith('.') ? path.join(ROOT, p) : p), ROOT);
      return m.exports;
    };
    const MW = mut4([['if (drawIn || (k === signK && signIn)) {', 'if (drawIn) {'], ['if (!((s === 3 && k === signK) ? signIn : drawIn)) continue;', 'if (!drawIn) continue;']]);
    T('mutation: the signing counted at its draw depth only (the rule before) -> a segment [17, 18] that signed sees 0 (capped short; red)', seg(MW, 17, 18) === 0 && seg(MW, 15, 15) === lv1);
  }
}

console.log('=== [5] pactHold / pactSeen ===');
{
  //   the clock is per run (key = chain key), not per segment (rules-season 2026-12-06)
  const st = { runs: { r1: { max: 15 }, r2: { max: 15 } } }, RUN = {}, DAY = 86400000, WAIT = 7 * DAY, t0 = 1700000000000;
  eq('pactSeen without a hold = the season passed in', perks.pactSeen(st, 'r1', 0), 0);
  eq('first hold of the run -> wait, keeps { t0, ps } on the run key', [perks.pactHold(st, 'r1', { seen: 0, season: 0 }, t0, WAIT, RUN, 1, 'solo m1'), st.pactWait.r1], ['wait', { t0, ps: 0 }]);
  eq('pactSeen after the hold = the season at the run\'s first hold (not the season now)', perks.pactSeen(st, 'r1', 1), 0);
  eq('a later segment of the same run joins the same clock (first t0 / ps kept)', [perks.pactHold(st, 'r1', { seen: 1 }, t0 + 3 * DAY, WAIT, RUN, 1, 'solo m2'), st.pactWait.r1.t0, st.pactWait.r1.ps], ['wait', t0, 0]);
  eq('past the chain wait from the run\'s first hold -> every segment of the run goes (the late one too)', [perks.pactHold(st, 'r1', { seen: 0 }, t0 + WAIT + 1, WAIT, RUN, 1, 'solo m1'), perks.pactHold(st, 'r1', { seen: 0 }, t0 + WAIT + 2, WAIT, RUN, 1, 'solo m2')], ['gone', 'gone']);
  eq('team hold counts every seat', [perks.pactHold(st, 'r2', { seen: 0 }, t0 + WAIT + 2, WAIT, RUN, 3, 'team comp m3'), RUN.pactHold, RUN.pactHoldSeats, RUN.pactHoldGone], ['wait', 5, 7, 2]);
  delete st.runs.r1;   // the run left the chain memory (run TTL)
  perks.pactHold(st, 'r3', { seen: 0 }, t0 + WAIT + 2 * DAY, WAIT, RUN, 1, 'solo m4');
  eq('an entry lives while its run does: r1 (run gone, held past the wait + 1 day) pruned; r2 (run kept) / r3 kept', Object.keys(st.pactWait).sort(), ['r2', 'r3']);
  // rules-season review D: pruned with the solo state too (the gate open = no hold any more = pactHold never runs again)
  const s2 = { runs: { k: {} }, pactWait: { k: { t0, ps: 0 }, gone: { t0, ps: 0 }, fresh: { t0: t0 + 8 * DAY, ps: 0 } } };
  eq('pactWaitPrune: a gone run past the wait + 1 day goes; a kept run / a recent hold stays', [perks.pactWaitPrune(s2, t0 + 8 * DAY + 1, WAIT), Object.keys(s2.pactWait).sort()], [1, ['fresh', 'k']]);
  const s3 = { runs: {}, pactWait: { gone: { t0, ps: 0 } } }, s4 = { runs: {}, wait: {} };
  eq('pactWaitPrune: an emptied map leaves the state (no pactWait key); a state that never held stays as it was', [perks.pactWaitPrune(s3, t0 + 9 * DAY, WAIT), 'pactWait' in s3, perks.pactWaitPrune(s4, t0, WAIT), JSON.stringify(s4)], [1, false, 0, '{"runs":{},"wait":{}}']);
  const SRC5 = fs.readFileSync(path.join(ROOT, 'perks.js'), 'utf8'), A5 = '  pactWaitPrune(st, nowMs, maxMs);\n  const pw = st.pactWait || (st.pactWait = {});';
  T('pactHold prunes before it takes the map (an emptied map dropped after would lose this hold)', SRC5.split(A5).length === 2);
  const m5 = { exports: {} };
  new Function('module', 'exports', 'require', '__dirname', SRC5.replace(A5, '  const pw = st.pactWait || (st.pactWait = {});\n  pactWaitPrune(st, nowMs, maxMs);'))(m5, m5.exports, (p) => require(p.startsWith('.') ? path.join(ROOT, p) : p), ROOT);
  const s5 = { runs: {}, pactWait: { gone: { t0, ps: 0 } } };
  m5.exports.pactHold(s5, 'new', { seen: 0 }, t0 + 9 * DAY, WAIT, null, 1, 'solo m5');
  T('mutation: pruned after the map is taken -> the new run\'s hold is lost with the emptied map (red)', !(s5.pactWait && s5.pactWait.new));
}

console.log('=== [6] seedcap: contract-slot groups wait for a core that reads them ===');
{
  const sc = require(path.join(ROOT, 'seedcap.js'));
  const code = (P.pactCodeOf(46, 1) << 27) >>> 0;
  eq('needPact: top bits in build / buildEnd / builds; none -> false', [sc.needPact({ p: { build: code | 5 } }), sc.needPact({ p: { build: 5, buildEnd: code } }), sc.needPact({ p: { build: 5, builds: [5, code | 5] } }), sc.needPact({ p: { build: 0x7ffffff, builds: [1, 2] } })], [true, true, true, false]);
  const fake = (v) => () => ({ map: { p0: { v } } });
  eq('cliSupportsPact reads pact=1 off the V answer', [sc.cliSupportsPact(fake('build=1 builds=1 pact=1')), sc.cliSupportsPact(fake('build=1 builds=1 fee=1'))], [true, false]);
  const src = fs.readFileSync(path.join(ROOT, 'seedcap.js'), 'utf8');
  T('auditPending defers needPact groups on a primary core without pact=1, and the overlap / exact cores skip those lines', /if \(pending\.some\(needPact\) && !cliSupportsPact\(runPrimary\)\)/.test(src) && (src.match(/if \(!okPact && needPact\(x\)\) (return|continue);/g) || []).length === 2);
  // review F5 (FU6 2026-12-07): the deferral is a job warning, not a plain log line (only this probe; the other five stay console.log).
  //   Behaviour: seedcap.js loaded with runCli answering a V probe that reads everything but pact=1; one contract-slot group in.
  const vmod = require(path.join(ROOT, 'validate.js'));
  const RC = 'function runCli(lines, exe) {';
  const deferRun = (s) => {
    const m = { exports: {} };
    new Function('module', 'exports', 'require', '__dirname', s.replace(/^#![^\n]*/, '').replace(RC, RC +' return { map: { p0: { v: \'build=1 builds=1 reroll=1 classic=1 fee=1 rv=1 chars=1\' } } };'))(m, m.exports, (p) => require(p.startsWith('.') ? path.join(ROOT, p) : p), ROOT);
    const warns = [], logs = [], w0 = vmod.ghWarn, l0 = console.log;
    vmod.ghWarn = (x) => { warns.push(String(x)); };
    console.log = (x) => { logs.push(String(x)); };
    let out;
    try { out = m.exports.auditPending([{ m: 'f5', p: { build: code | 5 } }], { cores: [{ exe: 'fake-core' }], live: [], channel: 'ea' }); } finally { vmod.ghWarn = w0; console.log = l0; }
    return { warns: warns.filter(x => /CLI ignores the contract slot/.test(x)), logs: logs.filter(x => /CLI ignores the contract slot/.test(x)), deferred: out.deferred, pending: out.pending.length };
  };
  T('only the contract-slot probe warns (exactly one v.ghWarn \'seedcap: CLI ignores\' in seedcap.js)', src.split("v.ghWarn('seedcap: CLI ignores").length === 2 && src.split("v.ghWarn('seedcap: CLI ignores the contract slot").length === 2);
  eq('a primary core without pact=1: the group is deferred and the job gets a warning (not a log line)', deferRun(src), { warns: ['seedcap: CLI ignores the contract slot (build top bits) -- 1 contract-slot groups deferred until the CLI is refreshed'], logs: [], deferred: 1, pending: 0 });
  const r5 = deferRun(src.replace("v.ghWarn('seedcap: CLI ignores the contract slot", "console.log('seedcap: CLI ignores the contract slot"));
  T('mutation: the deferral back to console.log -> no warning (red)', r5.warns.length === 0 && r5.logs.length === 1 && r5.deferred === 1);
}

console.log('=== [7] validate.js wiring (only the three competitive call sites) ===');
{
  const s = fs.readFileSync(path.join(ROOT, 'validate.js'), 'utf8');
  const calls = s.match(/perks\.verifyPerkPicks\([^\n]*\n/g) || [];
  eq('five call sites, three pass pactSeen (solo lane / Q418 seat-only / team competitive lane)', [calls.length, calls.filter(l => /pactSeen: perks\.pactSeen\(soloState, key, seasonAt\(seasonNowMs\(\)\)\)/.test(l)).length], [5, 3]);
  T('pruneSolo prunes the contract-slot hold clocks next to the Q418 audit memory (rules-season review D)', /delete st\.soAud\[m\];[^\n]*\n  perks\.pactWaitPrune\(st, nowMs, COMP\.CHAIN_WAIT_MS\);/.test(s));
  T('casual call sites untouched (casualLateResumeAt / casual co-op lane): no pactSeen', calls.filter(l => /casualLateResumeAt|flags: fl \| attest\.SEG_RESUMED|pvC = /.test(l) || /\{ build: t\.build >>> 0/.test(l)).every(l => !/pactSeen/.test(l)));
  T('solo lane (clock per run key): wait -> the run noted (elpHold(false), Q433; rules-season review A) and return false before any flag; gone -> soloDone', /if \(pv\.reason === 'perk_wait' && perks\.pactHold\(soloState, key, pv, nowMs, COMP\.CHAIN_WAIT_MS, RUN, cc \? 2 : 1, [^\n]*\) === 'wait'\) \{ elpHold\(false\); return false; \}\s*\/\/[^\n]*\n\s*if \(pv\.reason === 'perk_wait'\) \{ soloDone\(\); return false; \}/.test(s)
    && s.indexOf("if (pv.reason === 'perk_wait'") < s.indexOf('recordFlag(signals, c.g, m, nowMs); sigDirty = true; trustTouched.add(sid); }   // Q425'));
  T('team competitive lane (clock per run key): the whole match waits (continue); gone -> processed', /if \(pvT\.reason === 'perk_wait'\) \{ if \(perks\.pactHold\(soloState, key, pvT, nowMs, COMP\.CHAIN_WAIT_MS, RUN, pc7, [^\n]*\) !== 'wait'\) processed\.add\(c\.m\); continue; \}/.test(s));
  eq('four calls still end with PERK_CH (channel-perk-rules count unchanged; casualLateResumeAt passes its own ch)', calls.filter(l => /, PERK_CH\);/.test(l)).length, 4);
}

console.log('=== [8] solo lane model: held segments release in order, a run goes together (rules-season 2026-12-06) ===');
// The solo lane's order of checks, with the real pieces: soloChainPlan (gapSettle, one object per job run) -> verifyPerkPicks (+ f.pactSeen)
//   -> perk_wait: pactHold (wait = skip; gone = processed, not settled) -> soloAdvance. Segments are taken in depth order, as the job
//   sorts fresh records (validate.js freshOrder). "Gate open" = the reader with PACT_SEASON_MIN 0 (the one-constant push).
{
  const v = require(path.join(ROOT, 'validate.js'));
  const SRC = fs.readFileSync(path.join(ROOT, 'perks.js'), 'utf8');
  const m0 = { exports: {} };
  new Function('module', 'exports', 'require', '__dirname', SRC.replace('const PACT_SEASON_MIN = 1;', 'const PACT_SEASON_MIN = 0;'))(m0, m0.exports, (p) => require(p.startsWith('.') ? path.join(ROOT, p) : p), ROOT);
  const OPEN = m0.exports, SHUT = perks;
  const HOUR = 3600000, DAY = 24 * HOUR, T0 = Date.UTC(2026, 11, 20, 12);
  // one signed competitive run (season 0 = the founding season: the gate N = 1 holds it); segment records 15 -> 20 and 20 -> 25
  const r = runLog({ pc: 1, season: 0, runSeed: 777001, draws: 5, sign: 1 });
  const arr = P.unpackPicks(r.picksLo, r.picksHi);
  const cutRec = (k) => { const a = arr.slice(0, k); while (a.length < 20) a.push(0); a.pact = arr.pact; const pk = P.packPicks(a); return { picksLo: pk.lo, picksHi: pk.hi, build: perks.buildAt(Object.assign({}, r, { pactSeen: 0 }), k * 5, 1, 'ea').build }; };
  const segOf = (m, sd, ed, k) => ({ m, f: Object.assign({ startDepth: sd, endDepth: ed, flags: 0, seasonId: 0, runSeed: r.runSeed }, cutRec(k)) });
  const segs = [segOf('mA', 15, 20, 4), segOf('mB', 20, 25, 5)];
  T('fixture: both segments carry the contract slot (build code + S) and each verifies once the gate is open', segs.every(s => P.pactCodeOfBuild(s.f.build) !== 0 && OPEN.verifyPerkPicks(Object.assign({}, s.f, { pactSeen: 0 }), null, 1, 'ea').ok));
  // runs the model from t0 to t1 hourly; gateAt = the moment the reader opens (null = never); arrive[m] = when the segment first shows up;
  //   keyOf = which key the hold clock uses (the run key = the fix; per segment = the mutation); order = 1 depth order / -1 reversed (mutation)
  function model(o) {
    const key = v.soloRunKey('p1', 0, r.runSeed);
    const st = { runs: { [key]: { max: 15, ms: 0, saves: {}, t: T0 } }, wait: {}, held: {} };
    const out = {}, done = new Set(), RUN = {};
    for (let t = T0; t <= o.t1; t += HOUR) {
      const mod = (o.gateAt != null && t >= o.gateAt) ? OPEN : SHUT;
      const gs = { seen: {} };
      const list = segs.filter(s => !done.has(s.m) && t >= ((o.arrive && o.arrive[s.m]) || T0));
      if (o.order === -1) list.reverse();
      for (const s of list) {
        const plan = v.soloChainPlan(st, key, s.f, s.m, t, { gapSettle: gs, requireTag: false });
        if (plan.ok === null) continue;
        if (plan.ok === false) { done.add(s.m); out[s.m] = 'reject:' + plan.reason; continue; }
        const hk = o.keyOf ? o.keyOf(key, s.m) : key;
        const pv = mod.verifyPerkPicks(Object.assign({}, s.f, { pactSeen: mod.pactSeen(st, hk, 0) }), st.runs[key], 1, 'ea');
        if (pv.reason === 'perk_wait') { if (mod.pactHold(st, hk, pv, t, v.COMP.CHAIN_WAIT_MS, RUN, 1, 'model ' + s.m) !== 'wait') { done.add(s.m); out[s.m] = 'gone'; } continue; }
        if (!pv.ok) { done.add(s.m); out[s.m] = 'forge:' + pv.why; continue; }
        v.soloAdvance(st, key, s.f, s.m, plan, t);
        done.add(s.m);
        out[s.m] = 'settled proven ' + plan.proven + (plan.gap ? ' gap' : '') + (plan.truncated ? ' truncated' : '') + (plan.waitedOut ? ' waitedOut' : '');
      }
    }
    return out;
  }
  const log = console.log; console.log = () => {};   // the model's hold lines (one per segment per hour)
  const a = model({ t1: T0 + 3 * DAY, gateAt: T0 + 3 * DAY });
  const aRev = model({ t1: T0 + 3 * DAY, gateAt: T0 + 3 * DAY, order: -1 });
  const b = model({ t1: T0 + 8 * DAY, gateAt: null });
  const bLate = model({ t1: T0 + 9 * DAY, gateAt: T0 + 8 * DAY, arrive: { mB: T0 + 3 * DAY } });
  const bLateSeg = model({ t1: T0 + 9 * DAY, gateAt: T0 + 8 * DAY, arrive: { mB: T0 + 3 * DAY }, keyOf: (k, m) => m });
  // (c) accepted edge (rules-season review C): the later segment first shows up on day 9 (parked, resumed), after the run went on day 7
  //   and the gate opened on day 8 -> not held (the clock is read only for a segment the gate holds), the gap rule settles it
  const cAfter = model({ t1: T0 + 14 * DAY, gateAt: T0 + 8 * DAY, arrive: { mB: T0 + 9 * DAY } });
  console.log = log;
  eq('(a) held two days, gate opens on day 3: both segments settle in order with full credit (no gap / truncation / waitedOut)', a, { mA: 'settled proven 15', mB: 'settled proven 20' });
  T('(a) mutation: the later segment taken first when the gate opens -> it settles past the gap (truncated) / the earlier one is lost (red) -- ' + JSON.stringify(aRev), JSON.stringify(aRev) !== JSON.stringify(a));
  eq('(b) the gate never opens: past the wait both go -- not settled, nobody flagged, nothing truncated in between', b, { mA: 'gone', mB: 'gone' });
  eq('(b) the second segment arrives 3 days later, the gate opens on day 8: the run went on day 7 as a whole, neither settles', bLate, { mA: 'gone', mB: 'gone' });
  T('(c) ACCEPTED (rules-season review C, perks.js pactHold comment; do not "fix" into all-or-nothing): a segment first seen after its run went and the gate opened settles past the gone one by the gap rule -- part of the run paid (only ever more; decision 10) -- ' + JSON.stringify(cAfter),
    cAfter.mA === 'gone' && /^settled .*gap/.test(cAfter.mB || ''));
  T('(b) mutation: the clock per segment -> the late segment outlives the first, then settles past the gap when the gate opens (part of the run paid; red) -- ' + JSON.stringify(bLateSeg), JSON.stringify(bLateSeg) !== JSON.stringify(bLate) && /gap|truncated/.test(bLateSeg.mB || ''));
}

console.log('=== [9] seedcap: the signing segment capped with and without the contract, the larger kept (plan §3.2 / §4.4, plan-core 2026-12-06) ===');
{
  const sc = require(path.join(ROOT, 'seedcap.js'));
  const r = runLog({ pc: 1, season: 1, runSeed: 515151, draws: 5, sign: 1 });
  const arr = P.unpackPicks(r.picksLo, r.picksHi);
  const tailOf = (sd, ed, k, S) => { const a = arr.slice(0, k); while (a.length < 20) a.push(0); const pk = P.packPicks(a, S); const t = { picksLo: pk.lo, picksHi: pk.hi, seasonId: 1, startDepth: sd, endDepth: ed, runSeed: r.runSeed, flags: 0 }; t.build = (perks.buildAt(t, ed, 1, 'ea').build) >>> 0; return t; };
  const t1520 = tailOf(15, 20, 4, arr.pact), t2025 = tailOf(20, 25, 5, arr.pact);
  const b15 = perks.buildAt(t1520, 15, 1, 'ea').build >>> 0, b20 = perks.buildAt(t2025, 20, 1, 'ea').build >>> 0;
  T('fixture: the [15, 20] segment starts with the contract in its build (the signing folded in after the 3rd draw)', P.pactCodeOfBuild(b15) !== 0);
  const alt = sc.pactAltOf(t1520, b15, null);
  eq('pactAltOf [15, 20]: the same build without the contract code', alt && [alt.build, P.pactCodeOfBuild(alt.build)], [b15 & 0x7ffffff, 0]);
  eq('pactAltOf [20, 25] (the 4th draw came after the signing) / no signing record / declined (S 4) -> null', [sc.pactAltOf(t2025, b20, null), sc.pactAltOf(tailOf(15, 20, 4, 0), b15 & 0x7ffffff, null), sc.pactAltOf(Object.assign({}, t1520, { picksHi: (t1520.picksHi & 0x0fffffff) | (4 << 28) }), b15 & 0x7ffffff, null)], [null, null, null]);
  const bl = perks.buildsOf(Object.assign({}, t2025, { endDepth: 25 }), 2, 'ea');
  const altL = sc.pactAltOf(Object.assign({}, t2025, { startDepth: 0, endDepth: 25 }), bl.builds[0], bl.builds);
  eq('session-level list (casual co-op): only the build after the 3rd draw loses the contract', altL && altL.builds.map((b, k) => [k, P.pactCodeOfBuild(b) !== 0]), [[0, false], [1, false], [2, false], [3, true], [4, true]]);
  // a late signer (signed at the 17th level): the CLI's cap with the contract is lower than what the levels without it paid
  const fakeCli = (lines) => {
    const map = {};
    for (const l of lines) { const t = l.split(' '); const bd = (+t[8]) >>> 0; map[t[1]] = { cap: (bd >>> 27) ? 1000 : 1200 }; }
    return map;
  };
  const x = { p: Object.assign({ entry: 'endless', pc: 1, startDepth: 15, endDepth: 20, startBank: 0, seasonId: 1, build: b15, builds: null, buildEnd: t1520.build, fee: 0, rv: 2 }, { pactAlt: alt }), runSeed: r.runSeed };
  const bank = 1150;
  const capOf = (lf, fold) => fold(fakeCli(lf(x, 0, { builds: true, fee: true, rv: true }))).m0.cap;
  eq('a run that signed at the 17th level, banked 1150: capped max(with 1000, without 1200) = 1200 -> not vetoed', [capOf(sc.linesFor, sc.foldPactAlt), bank <= capOf(sc.linesFor, sc.foldPactAlt)], [1200, true]);
  T('mutation: only the contract line (back to one line) -> cap 1000 < 1150 = a false veto (red)', capOf((xx, i, c) => [sc.linesFor(xx, i, c)[0]], sc.foldPactAlt) === 1000);
  T('mutation: the two answers not folded (the m line only) -> cap 1000 (red)', capOf(sc.linesFor, (m) => m) === 1000);
  eq('no signing record: one line, as before', sc.linesFor({ p: Object.assign({}, x.p, { pactAlt: null }), runSeed: r.runSeed }, 0, {}).length, 1);
  const src = fs.readFileSync(path.join(ROOT, 'seedcap.js'), 'utf8');
  T('auditPending: the primary / overlap / exact runs all send linesFor and fold before reading m<i>', /const res = runPrimary\(linesOfAll\(pending, capsPrimary\)\);/.test(src) && /foldPactAlt\(res\.map\);/.test(src)
    && (src.match(/lines\.push\(\.\.\.linesFor\(x, i, caps\)\);/g) || []).length === 2 && /mergeCaps\(res\.map, foldPactAlt\(r2\.map\)\);/.test(src) && /foldPactAlt\(r3\.map\);/.test(src));
  // a big backlog (2026-12-07: the live shards replayed on a scratch state = 167460 auditable groups; [].concat(...list) overflowed the
  //   call stack, before the contract slot the primary run sent one line per item): the primary run's lines are flat, never spread
  const caps9 = { builds: true, fee: true, rv: true };
  const many = new Array(200000).fill(null).map((_, k) => ({ p: Object.assign({}, x.p, { pactAlt: k % 50 === 0 ? alt : null }), runSeed: r.runSeed }));
  let all = null, threw = null;
  try { all = sc.linesOfAll(many, caps9); } catch (e) { threw = String(e && e.message); }
  eq('linesOfAll: 200000 pending groups (1 in 50 with the no-contract variant) -> 204000 lines, no throw', [threw, all && all.length], [null, 204000]);
  let spreadThrew = false;
  try { [].concat(...many.map((xx, k) => sc.linesFor(xx, k, caps9))); } catch (e) { spreadThrew = e instanceof RangeError; }
  T('mutation: the old [].concat(...list) on the same backlog -> RangeError (call stack; red)', spreadThrew);
  const code9 = src.replace(/\/\/[^\n]*/g, '');   // comments may name the old form
  T('seedcap.js spreads no per-group list into a call (no concat(...); the only push(...) are the two linesFor ones, <= 2 lines each)', !/concat\(\.\.\./.test(code9) && (code9.match(/push\(\.\.\./g) || []).length === 2);
}

console.log('=== [10] watch counter (FU10 + FU6 12-06): counting only ===');
{
  eq('pactRec: code only / declined S 4 only / both / neither / null', [perks.pactRec({ build: (4 << 27) >>> 0, picksHi: 0 }), perks.pactRec({ build: 5, picksHi: 4 << 28 }), perks.pactRec({ build: (13 << 27) >>> 0, picksHi: 1 << 28 }), perks.pactRec({ build: 0x7ffffff, picksHi: 0x0fffffff }), perks.pactRec(null)], [true, true, true, false, false]);
  const V = fs.readFileSync(path.join(ROOT, 'validate.js'), 'utf8');
  const sites = [
    ['solo veto', /RUN\.seedcapVeto = \(RUN\.seedcapVeto \| 0\) \+ 1;\n      pactCount\('veto', f, m\);/],
    ['solo held', /    if \(pv\.reason === 'perk_wait'\) pactCount\('held', f, m\);[^\n]*\n    if \(pv\.reason === 'perk_wait' && perks\.pactHold\(/],
    ['solo forge / chain', /      RUN\.perkRej = \(RUN\.perkRej \| 0\) \+ 1;\n      pactCount\(pv\.reason === 'perk_chain' \? 'chain' : 'forge', f\);/],
    ['solo settled', /    pactCount\('settled', f\);[^\n]*\n    console\.log\('  ' \+ laneTag \+ ' settle '/],
    ['main-path veto (team endless lanes)', /try \{ if \(isEndlessMt\(matchType\)\) pactCount\('veto', endlessTail\(g\[0\]\.d\), c\.m\); \} catch \(e\) \{\}/],
    ['team competitive held', /        if \(pvT\.reason === 'perk_wait'\) pactCount\('held', f, c\.m\);/],
    ['team competitive forge / chain', /pactCount\(pvT\.reason === 'perk_chain' \? 'chain' : 'forge', f\);/],
    ['team competitive settled', /        pactCount\('settled', f\);[^\n]*\n        processed\.add\(c\.m\); settledEndlessComp\+\+;/],
    ['casual co-op forge (above RUN.perkRej: endless-host-copied [8] anchors RUN.perkRej + the ghWarn as one two-line block)', /        pactCount\('forge', t\);[^\n]*\n        RUN\.perkRej = \(RUN\.perkRej \| 0\) \+ 1;\n        ghWarn\('match=' \+ c\.m \+ ': endless perk REJECT/],
    ['casual co-op settled / resume-loose', /pactCount\(perkLoose \? 'loose' : 'settled', t\);/],
  ];
  for (const [n, re] of sites) T('call site: ' + n, re.test(V));
  eq('pactCount: 10 call sites + its definition', (V.match(/pactCount\(/g) || []).length, 11);
  T('nothing reads the counts but the log line and the summary row (pactW_ only in pactCount / pactWatchLine / the summary)', (V.match(/pactW_/g) || []).length === 3);
  T('pactCount only adds to RUN (and, given a match key, logs it -- veto / held only)', /function pactCount\(kind, f, m\) \{ if \(perks\.pactRec\(f\)\) \{ const k = 'pactW_' \+ kind; RUN\[k\] = \(RUN\[k\] \| 0\) \+ 1; if \(m != null\) console\.log\('  contract-slot ' \+ kind \+ ' match=' \+ m \+ ' \(O1197-C watch\)'\); \} \}/.test(V)
    && (V.match(/pactCount\('(veto|held)', (?:f|endlessTail\(g\[0\]\.d\)), (m|c\.m)\)/g) || []).length === 4 && !/pactCount\('(forge|chain|settled|loose)'[^;]*, (m|c\.m)\)/.test(V) && !/pactCount\(pv[CT]?\.reason[^;]*, (m|c\.m)\)/.test(V));
  T('the log line is printed before the summary path check (the step summary is not in the job log)', /function writeRunSummary\(\) \{\n  \{ const l = pactWatchLine\(\); if \(l\) console\.log\(l\); \}/.test(V));
  // mutation: pactRec without the signing record -> a declined run (S 4, no contract code) is missed (the first eq above goes red)
  const PS = fs.readFileSync(path.join(ROOT, 'perks.js'), 'utf8');
  const recLine = 'function pactRec(f) { return !!f && (((((f.build >>> 0) >>> 27) & 31) !== 0) || ((((f.picksHi | 0) >>> 28) & 0xf) !== 0)); }';
  T('mutation anchor: pactRec is that one line', PS.split(recLine).length === 2);
  const mut = new Function('return ' + recLine.replace(' || ((((f.picksHi | 0) >>> 28) & 0xf) !== 0)', '').replace('function pactRec(f) {', '(function (f) {') + ')')();
  T('mutation: pactRec without the signing record -> a declined run (S 4) is missed (red)', mut({ build: 5, picksHi: 4 << 28 }) === false && mut({ build: (4 << 27) >>> 0 }) === true);
}

console.log(failN ? ('=== FAIL -- ' + failN + ' fail (pact-slot) ===') : '=== PASS -- 0 fail (pact-slot) ===');
process.exit(failN ? 1 : 0);
