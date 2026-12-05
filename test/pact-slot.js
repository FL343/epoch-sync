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
//     signing from the signing draw on; debtCashOf counts the debt contract's signing (Lv1 cash) and upgrades.
// [5] pactHold / pactSeen: the first hold keeps { t0, ps }, waits, goes after the chain wait (not settled), prunes, counts.
// [6] seedcap: needPact spots the top bits; a core without pact=1 defers those groups.
// [7] validate.js wiring pins: the three competitive call sites pass f.pactSeen and the two lanes hold on perk_wait; the casual sites untouched.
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
  }
}

console.log('=== [5] pactHold / pactSeen ===');
{
  const st = {}, RUN = {}, DAY = 86400000, WAIT = 7 * DAY, t0 = 1700000000000;
  eq('pactSeen without a hold = the season passed in', perks.pactSeen(st, 'm1', 0), 0);
  eq('first hold -> wait, keeps { t0, ps }', [perks.pactHold(st, 'm1', { seen: 0, season: 0 }, t0, WAIT, RUN, 1, 'solo m1'), st.pactWait.m1], ['wait', { t0, ps: 0 }]);
  eq('pactSeen after the hold = the season at the first hold (not the season now)', perks.pactSeen(st, 'm1', 1), 0);
  eq('a later hold keeps the first t0 / ps', [perks.pactHold(st, 'm1', { seen: 1 }, t0 + DAY, WAIT, RUN, 1, 'solo m1'), st.pactWait.m1.t0, st.pactWait.m1.ps], ['wait', t0, 0]);
  eq('past the chain wait -> gone', perks.pactHold(st, 'm1', { seen: 0 }, t0 + WAIT + 1, WAIT, RUN, 1, 'solo m1'), 'gone');
  eq('team hold counts every seat', [perks.pactHold(st, 'm2', { seen: 0 }, t0 + WAIT + 2, WAIT, RUN, 3, 'team comp m2'), RUN.pactHold, RUN.pactHoldSeats, RUN.pactHoldGone], ['wait', 4, 6, 1]);
  perks.pactHold(st, 'm3', { seen: 0 }, t0 + WAIT + 2 * DAY, WAIT, RUN, 1, 'solo m3');
  eq('entries past the wait + 1 day are pruned (m1 gone, m2 / m3 kept)', Object.keys(st.pactWait).sort(), ['m2', 'm3']);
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
}

console.log('=== [7] validate.js wiring (only the three competitive call sites) ===');
{
  const s = fs.readFileSync(path.join(ROOT, 'validate.js'), 'utf8');
  const calls = s.match(/perks\.verifyPerkPicks\([^\n]*\n/g) || [];
  eq('five call sites, three pass pactSeen (solo lane / Q418 seat-only / team competitive lane)', [calls.length, calls.filter(l => /pactSeen: perks\.pactSeen\(soloState, (m|c\.m), seasonAt\(seasonNowMs\(\)\)\)/.test(l)).length], [5, 3]);
  T('casual call sites untouched (casualLateResumeAt / casual co-op lane): no pactSeen', calls.filter(l => /casualLateResumeAt|flags: fl \| attest\.SEG_RESUMED|pvC = /.test(l) || /\{ build: t\.build >>> 0/.test(l)).every(l => !/pactSeen/.test(l)));
  T('solo lane: wait -> return false before any flag; gone -> soloDone', /if \(pv\.reason === 'perk_wait' && perks\.pactHold\(soloState, m, pv, nowMs, COMP\.CHAIN_WAIT_MS, RUN, cc \? 2 : 1, [^\n]*\) === 'wait'\) return false;\s*\/\/[^\n]*\n\s*if \(pv\.reason === 'perk_wait'\) \{ soloDone\(\); return false; \}/.test(s)
    && s.indexOf("if (pv.reason === 'perk_wait'") < s.indexOf('recordFlag(signals, c.g, m, nowMs); sigDirty = true; trustTouched.add(sid); }   // Q425'));
  T('team competitive lane: the whole match waits (continue); gone -> processed', /if \(pvT\.reason === 'perk_wait'\) \{ if \(perks\.pactHold\(soloState, c\.m, pvT, nowMs, COMP\.CHAIN_WAIT_MS, RUN, pc7, [^\n]*\) !== 'wait'\) processed\.add\(c\.m\); continue; \}/.test(s));
  eq('four calls still end with PERK_CH (channel-perk-rules count unchanged; casualLateResumeAt passes its own ch)', calls.filter(l => /, PERK_CH\);/.test(l)).length, 4);
}

console.log(failN ? ('=== FAIL -- ' + failN + ' fail (pact-slot) ===') : '=== PASS -- 0 fail (pact-slot) ===');
process.exit(failN ? 1 : 0);
