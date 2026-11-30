'use strict';
// O778 (companion KNIFE_O778_LEAVER_EASE_PLAN; the user's call 2026-11-09 on the leaver research): the leaves eased behind
// LEAVER_EASE=1 -- the XP table (30 events, <= 10% no discount, 10-20% x0.75, more x0.5) and the ranked leave ladder (the 1st
// leave = his tier's last place + 10, the 2nd 60, the 3rd and on 100; one level down per 10 finishes; never more than the
// fine of the day LEAVER_LP_FINE). Unset = the rules before, byte for byte.
//   [1] the ladder, pure: the 1st step per tier (gold 27), the steps, the cap of the day (O777 50), the level down per 10
//       finishes (quick and ranked: noteFinish), a level back at 0 forgets the history, a retraction / a fine that never landed
//       takes its entry off (its finishes join the one before), an O777-marked leave and the switch off write nothing, the fold
//       past KEEP entries, an entry with no ladder byte for byte the same through noteFinish / unnoteLeave
//   [P1] property (fixed seeds, random leaves / finishes / retractions / caps / points): every fine <= the fine of the day,
//        >= 0, the level 0..3; with the switch off every fine IS the fine of the day and no ladder state appears
//   [P2] property: the eased XP factor >= the old table's for every leaves 0..60 / finishes 0..300 (the old table read off
//        this file's own source line, which stays as it was)
//   [2] the confession path (reconcileConfessions, in process, switch on): 27 then 60 then 100 on a gold account; a write that
//       fails leaves no entry; a quick seat none; switched off: 100 each time, no ladder state
//   [3] over the REAL validate.js main() (offline board stub): a ranked FFA of three, the seat that wrote only its start is
//       convicted -- switched on: 2500 -> 2473, the ladder entry, the log line's step; switched off: 2400 and no ladder state
//   [4] the live combination: the leaver lines of validate.yml's run step as they stand (the launch week's fine and instant
//       while still ahead -- a synthetic day ahead once it is past, so the nightly +14 / +35 day runs stay meaningful -- and the
//       Q447 grace) with the switch on, through the real main()
//   [W] the switch line (O778 turned on 2026-11-30): in validate.yml's run step, if there, exactly LEAVER_EASE: '1', once; on
//       no other workflow and nowhere else in validate.yml. Absent passes (off = delete the line: a red test would skip the
//       settle, so the emergency off must not need a test edit)
//   [M] mutations, each must turn its check red
const fs = require('fs'), os = require('os'), path = require('path');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB.concat(['LEAVER_EASE', 'ABSENT_GRACE_N'])) delete process.env[k];
process.env.STATE_SALT = 's';
const ROOT = H.ROOT.replace(/\\/g, '/');
const SRC = fs.readFileSync(H.VALIDATE, 'utf8');

// validate.yml's run step (the validate.js one; its job has a gate step with its own env before it) and its env lines
function runStepOf(yml) { const at = yml.indexOf('\n      - name: run\n'), end = yml.indexOf('\n      - name: ', at + 1); return at < 0 ? null : yml.slice(at, end < 0 ? yml.length : end); }
function runEnvOf(yml) { const run = runStepOf(yml) || '', out = {}; for (const l of run.split('\n')) { const m = /^ {10}([A-Z_0-9]+):\s*(.*)$/.exec(l); if (m) out[m[1]] = m[2].trim(); } return out; }
// [W] -> what is off with the switch line (comments aside): in the run step at most once and then exactly LEAVER_EASE: '1';
//   nowhere else in validate.yml; on no other workflow (main channel only)
function wiringOff(yml, others) {
  const off = [], run = runStepOf(yml), names = (s) => s.split('\n').filter((l) => /\bLEAVER_EASE\b/.test(l) && !/^\s*#/.test(l));
  if (run == null) return ['validate.yml: no run step'];
  const inRun = names(run);
  if (inRun.length > 1) off.push('the run step names it ' + inRun.length + ' times');
  if (inRun.length === 1 && inRun[0] !== "          LEAVER_EASE: '1'") off.push('the run step line is not LEAVER_EASE: \'1\': ' + inRun[0].trim());
  const outside = names(yml.split(run).join(''));
  if (outside.length) off.push('validate.yml outside the run step: ' + outside.map((l) => l.trim()).join(' / '));
  for (const [f, s] of Object.entries(others)) if (/\bLEAVER_EASE\b/.test(s)) off.push(f + ' names it (main channel only)');
  return off;
}

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };
const J = JSON.stringify;
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// a copy of validate.js (optionally mutated) loaded with the switch on or off
const copies = [];
function load(on, pairs) {
  let m = SRC;
  for (const [good, badS] of (pairs || [])) { if (m.indexOf(good) < 0) throw new Error('mutation anchor missing: ' + good.slice(0, 80)); m = m.split(good).join(badS); }
  m = m.replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/__dirname/g, JSON.stringify(ROOT));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'leave-ladder-'));
  const p = path.join(dir, 'validate.js'); fs.writeFileSync(p, m);
  copies.push(dir);
  const was = process.env.LEAVER_EASE;
  if (on) process.env.LEAVER_EASE = '1'; else delete process.env.LEAVER_EASE;
  try { delete require.cache[p]; return Object.assign(require(p), { __path: p }); }
  finally { if (was == null) delete process.env.LEAVER_EASE; else process.env.LEAVER_EASE = was; }
}
const PP = require(path.join(H.ROOT, 'points-plan.js'));
const lastPlace = (cur) => PP.lpDelta(cur, 2, 2);   // the 1st step reads it: round(-loss + drip) of his tier

// ---- [1] the ladder, pure ----
function pureOff(V) {
  const off = [];
  if (!V.LEAVER_EASE_ON) return ['the switch is not on in this copy'];
  const tiers = [[300, 20], [1000, 23], [2500, 27], [3500, 30], [4500, 33], [7000, 31], [8500, 30]];
  for (const [cur, want] of tiers) if (V.ladderFine({}, cur, 100) !== want) off.push('1st step at ' + cur + ': ' + V.ladderFine({}, cur, 100) + ' (want ' + want + ' = 10 - ' + lastPlace(cur) + ')');
  const lv = {}, p = 'p';
  const leave = (m) => { V.noteLeave(lv, p, m); return V.ladderAdd(lv, p, m); };
  const fin = (n) => { for (let i = 0; i < n; i++) V.noteFinish(lv, p, 999); };
  if (V.ladderFine(lv[p], 2500, 100) !== 27) off.push('no entry: not the 1st step');
  leave('11_1_2');
  if (V.ladderFine(lv[p], 2500, 100) !== 60) off.push('after one: ' + V.ladderFine(lv[p], 2500, 100) + ' (want 60)');
  if (V.ladderFine(lv[p], 2500, 50) !== 50) off.push('the cap of the day (50): ' + V.ladderFine(lv[p], 2500, 50));
  leave('12_1_2');
  if (V.ladderFine(lv[p], 2500, 100) !== 100) off.push('after two: ' + V.ladderFine(lv[p], 2500, 100) + ' (want 100)');
  leave('13_1_2'); leave('14_1_2');
  if (V.ladderLevelOf(lv[p]) !== 3) off.push('the level past three: ' + V.ladderLevelOf(lv[p]));
  fin(9);
  if (V.ladderLevelOf(lv[p]) !== 3) off.push('9 finishes moved the level: ' + V.ladderLevelOf(lv[p]));
  fin(1);
  if (V.ladderLevelOf(lv[p]) !== 2 || V.ladderFine(lv[p], 2500, 100) !== 100) off.push('10 finishes: level ' + V.ladderLevelOf(lv[p]) + ' (want 2), fine ' + V.ladderFine(lv[p], 2500, 100));
  fin(10);
  if (V.ladderLevelOf(lv[p]) !== 1 || V.ladderFine(lv[p], 2500, 100) !== 60) off.push('20 finishes: level ' + V.ladderLevelOf(lv[p]) + ' (want 1)');
  fin(10);
  if (V.ladderLevelOf(lv[p]) !== 0 || 'lr' in lv[p] || 'lb' in lv[p]) off.push('30 finishes: the history not forgotten ' + J(lv[p]));
  // a retraction (unnoteLeave) and a fine that never landed (ladderDrop)
  leave('21_1_2'); fin(4); leave('22_1_2');
  V.unnoteLeave(lv, p, '22_1_2');
  if (V.ladderLevelOf(lv[p]) !== 1 || !lv[p].lr || J(lv[p].lr) !== J([[21, 4]])) off.push('retracted: ' + J(lv[p].lr));
  V.ladderDrop(lv[p], '21_1_2');
  if ('lr' in lv[p]) off.push('the last entry dropped, the ladder stays: ' + J(lv[p]));
  if (V.ladderDrop(lv[p], '99_1_2') !== false) off.push('a match never on the ladder dropped something');
  // an O777-marked leave (its w entry [mh, g, 1]) is not on the ladder
  const lm = {}; V.noteLeave(lm, p, '31_1_2', true);
  if (V.ladderAdd(lm, p, '31_1_2') !== false || 'lr' in lm[p]) off.push('a marked leave went on the ladder: ' + J(lm[p]));
  // the fold past KEEP
  const lk = {};
  for (let i = 0; i < V.LEAVE_LADDER.KEEP + 4; i++) { V.noteLeave(lk, p, (40 + i) + '_1_2'); V.ladderAdd(lk, p, (40 + i) + '_1_2'); }
  if (!(lk[p].lr.length === V.LEAVE_LADDER.KEEP && lk[p].lb === 3 && V.ladderLevelOf(lk[p]) === 3)) off.push('the fold: ' + J(lk[p]));
  // an entry with no ladder: byte for byte through noteFinish / unnoteLeave
  const lo = {}; V.noteLeave(lo, p, '51_1_2'); V.noteFinish(lo, p, 5);
  const before = J(lo);
  V.noteFinish(lo, p, 6); V.unnoteLeave(lo, p, '52_1_2');
  const plain = {}; V.noteLeave(plain, p, '51_1_2'); V.noteFinish(plain, p, 5); V.noteFinish(plain, p, 6); V.unnoteLeave(plain, p, '52_1_2');
  if (J(lo) !== J(plain) || /"lr"|"lb"/.test(J(lo)) || !before) off.push('no ladder: the entry changed shape ' + J(lo));
  return off;
}
const ON = load(true), OFF = load(false);
{ const off = pureOff(ON); T('[1] the ladder: 1st step per tier (gold 27) / 60 / 100 / the cap of the day / one down per 10 finishes / back at 0 forgets / a retraction and a dropped fine come off / a marked leave stays off / the fold / no ladder = the entry as before', off.length === 0, off.join(' | ')); }
{
  const lv = {}; OFF.noteLeave(lv, 'p', '1_1_2');
  T('[1] switched off: the fine of the day (100 / 50) whatever the history, nothing written', OFF.LEAVER_EASE_ON === false && OFF.ladderFine({ lr: [[1, 0], [2, 0]] }, 2500, 100) === 100
    && OFF.ladderFine({}, 2500, 50) === 50 && OFF.ladderAdd(lv, 'p', '1_1_2') === false && !('lr' in lv.p));
}

// ---- [P1] every fine at most the fine of the day ----
function propOff(V, seeds, switchedOn) {
  const off = [];
  for (const seed of seeds) {
    const r = rng(seed), lv = {}, p = 'p', live = [];
    let n = 0;
    for (let step = 0; step < 4000 && off.length < 5; step++) {
      const x = r();
      if (x < 0.25) {
        const m = (++n) + '_7_2', cap = r() < 0.5 ? 100 : 50, cur = Math.floor(r() * 9500);
        const fine = V.ladderFine(lv[p], cur, cap);
        if (!(fine >= 0 && fine <= cap)) off.push('seed ' + seed + ': fine ' + fine + ' at cap ' + cap);
        if (!switchedOn && fine !== cap) off.push('seed ' + seed + ': switched off, fine ' + fine + ' (the fine of the day ' + cap + ')');
        V.noteLeave(lv, p, m, r() < 0.1);   // sometimes an O777-marked one
        const took = PP.leaverLpPenalty(cur, fine) < cur;
        if (took && r() < 0.9) { V.ladderAdd(lv, p, m); live.push(m); }
      } else if (x < 0.3 && live.length) {
        const m = live.splice(Math.floor(r() * live.length), 1)[0];
        if (r() < 0.5) V.unnoteLeave(lv, p, m); else V.ladderDrop(lv[p], m);
      } else V.noteFinish(lv, p, step);
      const L = V.ladderLevelOf(lv[p]);
      if (!(L >= 0 && L <= 3)) off.push('seed ' + seed + ': level ' + L);
      if (!switchedOn && lv[p] && ('lr' in lv[p] || 'lb' in lv[p])) off.push('seed ' + seed + ': switched off, ladder state ' + J(lv[p]));
    }
  }
  return off;
}
{ const off = propOff(ON, [1, 2, 3, 778, 1122], true); T('[P1] random histories (5 seeds x 4000 steps, switch on): every fine 0..the fine of the day, the level 0..3', off.length === 0, off.join(' | ')); }
{ const off = propOff(OFF, [1, 2, 3], false); T('[P1] ... switched off: every fine IS the fine of the day, no ladder state ever', off.length === 0, off.join(' | ')); }

// ---- [P2] the eased XP factor never below the old one ----
const OLD_XP = (() => { const m = /^const LEAVER_XP = (\{ minSample: 20, window: 50, tiers: \[[^\n]*\] \});$/m.exec(SRC); return m ? new Function('return ' + m[1])() : null; })();
const factorBy = (t, leaves, games) => { const tot = leaves + games, rate = tot > 0 ? leaves / Math.max(tot, t.minSample) : 0; for (const x of t.tiers) if (rate <= x.maxRate) return x.factor; return t.tiers[t.tiers.length - 1].factor; };
function xpOff(V) {
  const off = [];
  if (!OLD_XP) return ['the old table line is not in validate.js as it was'];
  if (J(OFF.LEAVER_XP) !== J(OLD_XP)) off.push('switched off, the table is not the old one: ' + J(OFF.LEAVER_XP));
  if (!(V.LEAVER_XP.minSample === 30 && J(V.LEAVER_XP.tiers) === J([{ maxRate: 0.10, factor: 1.0 }, { maxRate: 0.20, factor: 0.75 }, { maxRate: 1.01, factor: 0.5 }]) && V.LEAVER_XP.window === 50)) off.push('switched on, the table: ' + J(V.LEAVER_XP));
  for (let l = 0; l <= 60 && off.length < 5; l++) for (let g = 0; g <= 300; g++) {
    const a = V.effectiveLeaverFactor(l, g), b = factorBy(OLD_XP, l, g);
    if (a < b) { off.push(l + ' leaves / ' + g + ' finishes: x' + a + ' under the old x' + b); break; }
  }
  if (V.effectiveLeaverFactor(3, 27) !== 1) off.push('3 leaves in a first 30: x' + V.effectiveLeaverFactor(3, 27));
  return off;
}
{ const off = xpOff(ON); T('[P2] the eased XP table (30 / 10% / 20% / x0.75 / x0.5) never below the old one (leaves 0..60 x finishes 0..300); 3 leaves in a first 30 = x1; switched off = the old table', off.length === 0, off.join(' | ')); }

// ---- [2] the confession path ----
async function confOff(V, switchedOn) {
  const off = [];
  const A = '76561198000000001', board = { [A]: 2500 }, st = {}, leavers = {};
  let failNext = false;
  const opts = { penalty: 100, lpMax: 9999, maturityMs: 2 * 3600 * 1000, appliesLpFn: (mt) => (mt & 0xF) === 2, seedFor: () => 0,
    readLp: async (sid) => ({ score: board[sid], details: null }),
    writeLp: async (sid, score) => { if (failNext) return false; board[sid] = score; return true; } };
  const conf = (m, mt) => ({ steamID: A, p: V.pid(A), m, mt, dispCode: 5 });
  const NOW = 10 * 86400000;
  const seen = [];
  for (const m of ['61_1_2', '62_1_2', '63_1_2']) { const b0 = board[A]; await V.reconcileConfessions([conf(m, 2)], {}, new Set(), st, leavers, NOW, opts); seen.push(b0 - board[A]); }
  const want = switchedOn ? [27, 60, 100] : [100, 100, 100];
  if (J(seen) !== J(want)) off.push('fines ' + J(seen) + ' (want ' + J(want) + ')');
  const e = leavers[V.pid(A)];
  if (switchedOn && !(e && e.lr && e.lr.length === 3)) off.push('the ladder: ' + J(e));
  if (!switchedOn && e && ('lr' in e || 'lb' in e)) off.push('switched off, ladder state ' + J(e));
  failNext = true;
  const lb = J(e.lr || null);
  await V.reconcileConfessions([conf('64_1_2', 2)], {}, new Set(), st, leavers, NOW, opts);
  if (J(e.lr || null) !== lb || st[V.pid(A) + '|64_1_2'].ded !== 0) off.push('a write that failed: ' + J(e.lr) + ' ded ' + st[V.pid(A) + '|64_1_2'].ded);
  failNext = false;
  await V.reconcileConfessions([conf('65_1_1', 1)], {}, new Set(), st, leavers, NOW, opts);
  if (J(e.lr || null) !== lb) off.push('a quick seat went on the ladder: ' + J(e.lr));
  return off;
}

(async () => {
  { const off = await confOff(ON, true); T('[2] confessions (switch on): a gold account 27 / 60 / 100, each on the ladder; a failed write none; a quick seat none', off.length === 0, off.join(' | ')); }
  { const off = await confOff(OFF, false); T('[2] confessions switched off: 100 each time, no ladder state', off.length === 0, off.join(' | ')); }

  // ---- [3] the real main(): a ranked FFA of three, seat 2 wrote only its start ----
  const MIN = 60000;
  let nid = 600;
  const ids = (k) => Array.from({ length: k }, () => H.SID(nid++));
  function conviction(env, script, files0) {
    const P = ids(3), sc = [9000, 6000, 3000], h = 0x7781;
    const S = P.map((s, seat) => ({ sid: s, d: H.rec(0xB2, 2, h, seat, 0, false, P, null) }));
    const R = [0, 1].map((seat) => ({ sid: P[seat], d: H.rec(0xB1, 2, h, seat, seat + 1, seat === 0, P, sc) }));
    const vis = S.concat(R);
    const steps = [[0, S], [12 * MIN, vis], [6 * MIN, vis], [6 * MIN, vis], [ON.LEAVE_CONFIRM_MS - 23 * MIN, vis]];
    const pts = {}; let state = null; const rs = [];
    for (const [ms, recs] of steps) {
      const boards = H.shardBoards(recs, [{ id: 5, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] },
        { id: 7, name: 'points', entries: P.map((s) => ({ steamID: s, score: pts[s] == null ? 2500 : pts[s] })) }, { id: 8, name: 'cp_bank', entries: [] }]);
      const r = H.runCron(boards, state ? H.advance(state, ms) : (files0 ? files0(P) : null), env || {}, script || null, 'leave-ladder');
      for (const x of H.setPosts(r, 7)) { const s = /steamid=([0-9]+)/.exec(x.body)[1]; pts[s] = Number(/score=(-?[0-9]+)/.exec(x.body)[1]); }
      rs.push(r); state = r.state;
      if (r.code !== 0) break;
    }
    const gone = P[2], lv = ((rs[rs.length - 1].state.LEAVERS_FILE || {})[ON.pid(gone)]) || {};
    return { rs, ok: rs.length === steps.length && rs.every((r) => r.code === 0), pts: pts[gone], lv, out: rs.map((r) => r.out).join('') };
  }
  const on = conviction({ LEAVER_EASE: '1' }), offR = conviction();
  T('[3] the real main(), switched on: the convicted gold seat 2500 -> 2473 (last place -17, + 10), his ladder entry, the log names the step and the cap',
    on.ok && on.pts === 2473 && on.lv.lr && on.lv.lr.length === 1 && /leaver LP [^\n]*pts 2500-27->2473 \[ladder step 1 of the fine of the day 100\] \(O778\)/.test(on.out)
    && /leaver ease \(O778\): XP discount from 30 events/.test(on.out), J([on.ok, on.pts, on.lv]) + ' ' + (on.out.match(/leaver LP[^\n]*/g) || []).join(' / '));
  T('[3] ... switched off: 2400 (the fine of 100), no ladder state, no O778 line', offR.ok && offR.pts === 2400 && !('lr' in offR.lv) && !/O778/.test(offR.out), J([offR.ok, offR.pts, offR.lv]));

  // ---- [4] the live combination (O778 turned on 2026-11-30): the leaver lines of validate.yml's run step as they stand + the
  //   switch -- the O777 launch week (XP record-only, the ranked fine of the day, every leave marked) and the Q447 grace ----
  const YML = fs.readFileSync(path.join(H.ROOT, '.github', 'workflows', 'validate.yml'), 'utf8');
  const RUN = runEnvOf(YML), unq = (v) => (v == null ? null : String(v).replace(/^'(.*)'$/, '$1'));
  const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const FUT = iso(Date.now() + 24 * 3600 * 1000);
  // the launch week's instant while still ahead (an hour's margin for the run); once past, a synthetic day ahead (the nightly
  //   +14 / +35 day clocks): the combination stays under test, the instant itself is pinned in test/channel-leaver-record-only.js
  const yUntil = unq(RUN.LEAVER_LP_EASY_UNTIL), open = !!yUntil && Date.parse(yUntil) > Date.now() + 3600 * 1000;
  const EASY = unq(RUN.LEAVER_LP_EASY) != null ? unq(RUN.LEAVER_LP_EASY) : '50', UNTIL = open ? yUntil : FUT;
  const LIVE = { LEAVER_EASE: '1', LEAVER_XP_RECORD_ONLY_UNTIL: UNTIL, LEAVER_LP_EASY: EASY, LEAVER_LP_EASY_UNTIL: UNTIL };
  const f1 = Math.min(27, Number(EASY)), tail = f1 < Number(EASY) ? ' of the fine of the day ' + EASY : '';
  console.log('    [4] the run step\'s leaver lines: LEAVER_LP_EASY ' + (RUN.LEAVER_LP_EASY || '(none: 50)') + ', until ' + (yUntil || '(none)')
    + (open ? '' : ' (past or none: a synthetic ' + FUT + ')') + ', ABSENT_GRACE_N ' + (RUN.ABSENT_GRACE_N || '(none)') + ', LEAVER_EASE ' + (RUN.LEAVER_EASE || '(none: off)'));
  {
    if (unq(RUN.ABSENT_GRACE_N) === '1') {
      const g = conviction(Object.assign({ ABSENT_GRACE_N: '1' }, LIVE));
      T('[4] live combination, his first absence of the week: graced (not fined, the board 2500), no ladder entry', g.ok && g.pts == null && !('lr' in g.lv) && /not fined -- his first absence in 7 days/.test(g.out), J([g.ok, g.pts, g.lv]) + ' ' + (g.out.match(/leaver LP[^\n]*/g) || []).join(' / '));
    } else T('[4] (validate.yml carries no Q447 grace: the graced case not run)', true);
    // the winner (seat 0) carries 5 old leaves: the eased table reads x0.75 for them (the old x0.3), the launch week pins x1
    const f = conviction(LIVE, null, (P) => ({ LEAVERS_FILE: { [ON.pid(P[0])]: { leaves: 5, lastMatch: 'x' } } }));
    const lpRe = new RegExp('leaver LP [^\\n]*pts 2500-' + f1 + '->' + (2500 - f1) + ' \\[ladder step 1' + tail + '\\] \\(O778\\)');
    T('[4] ... not graced (no grace knob): gold 2500 -> ' + (2500 - f1) + ' (step 1, 27, under the fine of the day ' + EASY + '), no ladder entry (the launch week marked the leave); XP pinned x1, the eased table read x0.75',
      f.ok && f.pts === 2500 - f1 && !('lr' in f.lv) && lpRe.test(f.out)
      && / x1 \(record-only, would be x0\.75\)/.test(f.out), J([f.ok, f.pts, f.lv]) + ' ' + (f.out.match(/leaver LP[^\n]*|  xp [^\n]*record-only[^\n]*/g) || []).join(' / '));
  }

  // ---- [W] the switch line ----
  {
    const others = Object.fromEntries(fs.readdirSync(path.join(H.ROOT, '.github', 'workflows')).filter((f) => /\.ya?ml$/.test(f) && f !== 'validate.yml')
      .map((f) => [f, fs.readFileSync(path.join(H.ROOT, '.github', 'workflows', f), 'utf8')]));
    const off = wiringOff(YML, others);
    T('[W] validate.yml: the switch line ' + (RUN.LEAVER_EASE ? 'LEAVER_EASE: \'1\' in the run step, once' : 'absent (the switch is off)') + '; nowhere else, on no other workflow', off.length === 0, off.join(' | '));
    // the mutations run on a copy that carries the line (inserted after the Q447 one if this file has none)
    const LINE = "          LEAVER_EASE: '1'\n";
    const withL = YML.indexOf(LINE) >= 0 ? YML : YML.replace("          ABSENT_GRACE_N: '1'\n", "          ABSENT_GRACE_N: '1'\n" + LINE);
    T('[W] (the mutation base carries the line once)', withL.split(LINE).length === 2);
    const muts = [
      ['the value \'0\'', (s) => s.replace(LINE, "          LEAVER_EASE: '0'\n"), {}],
      ['unquoted 1', (s) => s.replace(LINE, '          LEAVER_EASE: 1\n'), {}],
      ['\'true\'', (s) => s.replace(LINE, "          LEAVER_EASE: 'true'\n"), {}],
      ['set twice', (s) => s.replace(LINE, LINE + LINE), {}],
      ['moved to the persist step', (s) => s.replace(LINE, '').replace('          JOB_LIMIT_S: \'600\'\n', '          JOB_LIMIT_S: \'600\'\n' + LINE), {}],
      ['also on the demo twin', (s) => s, { 'demo.yml': "        env:\n          PT_MODE: '1'\n" + LINE }],
    ];
    for (const [name, mut, extra] of muts) {
      const s = mut(withL);
      T('[M] "[W] ' + name + '" turns the switch-line check red', s !== withL || Object.keys(extra).length ? wiringOff(s, Object.assign({}, others, extra)).length > 0 : false);
    }
    T('[W] the line deleted passes (off = delete the line, no test edit)', wiringOff(withL.replace(LINE, ''), others).length === 0, wiringOff(withL.replace(LINE, ''), others).join(' | '));
  }

  // ---- [M] mutations ----
  const pure = [
    ['[P1] the cap of the day not applied', [['return Math.max(0, Math.min(f, Math.max(0, cap | 0)));', 'return Math.max(0, f);']], (V) => propOff(V, [1, 2], true).length > 0],
    ['[1] the 2nd step at 120', [['STEP2: 60,', 'STEP2: 120,']], (V) => pureOff(V).length > 0],
    ['[1] no level down for finishes', [['- Math.floor(Math.max(0, (x && x[1]) | 0) / LEAVE_LADDER.CLEAN));', ');']], (V) => pureOff(V).length > 0],
    ['[1] noteFinish does not count on the ladder', [['if (e && Array.isArray(e.lr) && e.lr.length) { e.lr[e.lr.length - 1][1] = (e.lr[e.lr.length - 1][1] | 0) + 1; ladderTidy(e); }', '']], (V) => pureOff(V).length > 0],
    ['[1] a retraction leaves the ladder alone', [['  ladderDrop(e, m);   // O778', '  // O778']], (V) => pureOff(V).length > 0],
    ['[1] an O777-marked leave goes on the ladder', [['if (Array.isArray(e.w) && e.w.some((x) => x && (x[0] | 0) === mh && x[2])) return false;', '']], (V) => pureOff(V).length > 0],
    ['[1] the switch off still writes the ladder', [['if (!LEAVER_EASE_ON || !e) return false;', 'if (!e) return false;']], (V) => propOff(V, [1], false).length > 0],
    ['[P2] the eased table with a x0.3 tier', [["{ maxRate: 0.20, factor: 0.75 }, { maxRate: 1.01, factor: 0.5 }] };\nif (LEAVER_EASE_ON)", "{ maxRate: 0.20, factor: 0.75 }, { maxRate: 1.01, factor: 0.3 }] };\nif (LEAVER_EASE_ON)"]], (V) => xpOff(V).length > 0],
  ];
  for (const [name, pairs, isRed] of pure) {
    let red = false;
    const on2 = load(true, pairs);
    const offOne = (name.indexOf('switch off') >= 0) ? load(false, pairs) : on2;
    try { red = !!(await isRed(name.indexOf('switch off') >= 0 ? offOne : on2)); } catch (e) { red = true; console.log('    (' + (e && e.message) + ')'); }
    T('[M] "' + name + '" turns its check red', red);
  }
  {
    // the settle path: the fine back to the flat one -> [3] red
    const mu = load(true, [['const nv = leaverLpPenalty(cur, graced ? gFine : fineL);', 'const nv = leaverLpPenalty(cur, graced ? gFine : LEAVER_LP_FINE);']]);
    const m = conviction({ LEAVER_EASE: '1' }, mu.__path);
    T('[M] "[3] the settle path fines the flat fine" turns the real-main check red', !(m.ok && m.pts === 2473), J([m.ok, m.pts]));
  }
  {
    const mu = load(true, [['const lvl = ladderLevelOf(leavers[c.p]), fine = ladderFine(leavers[c.p], base, opts.penalty);', 'const lvl = ladderLevelOf(leavers[c.p]), fine = opts.penalty;']]);
    const off = await confOff(mu, true);
    T('[M] "[2] the confession fines the flat fine" turns its check red', off.length > 0);
  }
  for (const d of copies) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) {} }
  console.log(failN ? ('leave-ladder: ' + failN + ' FAIL') : 'leave-ladder: all ok');
  process.exit(failN ? 1 : 0);
})();
