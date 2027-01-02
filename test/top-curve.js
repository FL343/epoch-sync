'use strict';
// O1324 the top curve of the versus points (top-curve.js, put around points-plan.js settleLine by validate.js; off unless the run step
// of validate.yml says TOP_CURVE: '1').
//   [1] off ('0' or absent) is settleLine itself, the very function; validate.js has one settleLine, the wrapped one, for all its calls;
//       points-plan.js has no curve of its own (the two together would bend a line twice)
//   [2] on: nothing under 8000 moves, a line without topSoft (the endless settles) does not, at any score
//   [3] "a versus line of a player who stood at 8000-9998 ends at 9998 at most": every score x every gain +1..+238 (238 = the
//       largest gain a line can carry: a promotion's landing), plain and doubled matches of every size; a player at 9999 who wins
//       stays there. Where a win rounds to nothing: +20 from 9950, +40 (doubled) from 9975
//   [4] the shape: a gain never grows with the score, 0 at the end; a loss never over what it was nor under x 0.6 of it; nobody gains
//       or loses more than without the curve; a line that leaves the top tier lands at 7850 as before; never -0
//   [5] nothing goes round it: the catch-up, the rush, a turned brawl and its floor, a pair, a team; by each player's own points; the
//       result carries `was` = the line without the curve, and is no series landing; a turned brawl with a floor, every pair of points:
//       each line on the curve, then the higher, a tie his own -- also where the points are those of before and only the line is not
//   [6] the second loss factor (TOP_CURVE_HIGH_*): the same random tables at x 0.5, x 2 and x 4 from 9500: at 1 or less nobody loses
//       more than without the curve, over 1 only who stands at 9500 and over -- never a PROTECTED loss or a turned brawl
//   [7] the numbers: the ranges, anything else = off and said why; the lines of validate.yml (literals the recovery layers can replay),
//       and what they say today (LIVE), to the letter
//   [9] the numbers in force: a loss costs what it always did, a gain is the one of the tables above
//   The tables run on a loss x 0.6 (ENV, the numbers of season 0), whatever is in force: at x 1 no loss moves, and most of the
//     mutations below could not be told from the real thing.
//   [8] over the REAL main(): a match of three at 8500-9500 settles on the curve (the board, the receipt, the log's tag after the
//       points, the rush shadow's line), off = every write of before, numbers out of range = off with a warning; the lone-1V1 payment
//       and lateShadow take the same line
//   [M] mutations, each must turn its check red
const fs = require('fs'), os = require('os'), path = require('path');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB.concat(['CATCH_UP', 'GAP_SHADOW', 'SPRINT_SHADOW', 'RUSH_SHADOW', 'RULES_CFG_FILE', 'TOP_CURVE_HIGH_FROM', 'TOP_CURVE_HIGH_LOSS'])) delete process.env[k];
process.env.RULES_CFG_FILE = path.join(os.tmpdir(), 'no-rules-cfg-' + process.pid, 'rules-cfg.json');   // O1247: never the live remote numbers
process.env.STATE_SALT = 's';

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };
const J = JSON.stringify, SRC = fs.readFileSync(path.join(H.ROOT, 'top-curve.js'), 'utf8');
const load = (src) => { const m = { exports: {} }; new Function('module', 'exports', src).call(m.exports, m, m.exports); return m.exports; };
const PP = require(path.join(H.ROOT, 'points-plan.js')), TC = require(path.join(H.ROOT, 'top-curve.js'));
const ENV = { TOP_CURVE: '1', TOP_CURVE_FROM: '8000', TOP_CURVE_TO: '9999', TOP_CURVE_LOSS: '0.6' }, envOf = (o) => Object.assign({}, ENV, o || {});
// the numbers in force: the lines of validate.yml's run step, all of them. Another number there = this line in the same push
const LIVE = { TOP_CURVE: '1', TOP_CURVE_FROM: '8000', TOP_CURVE_TO: '9999', TOP_CURVE_LOSS: '1' };
const onOf = (M, o) => { const p = M.parse(envOf(o), PP); if (!p.cfg) throw new Error('not usable: ' + p.bad); return M.wrap(PP, p.cfg); };
const line = (S, cur, rank, pc, rush, plan) => S(cur, plan || null, rank, pc, Object.assign({ topSoft: true }, rush > 1 ? { rush } : {}));
const CONV = { adjDelta: -10, flag: 0, won: false, conv: true }, PROT = { adjDelta: -12, flag: 2, won: false };

// ---- random tables ----
function maker(seed) {
  let q = seed; const rnd = () => { q = (q + 0x6D2B79F5) | 0; let t = Math.imul(q ^ (q >>> 15), 1 | q); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1)), pick = (a) => a[ri(0, a.length - 1)];
  const score = () => { const r = rnd(); return r < 0.3 ? ri(7900, 8100) : r < 0.5 ? ri(9800, 9999) : r < 0.8 ? ri(8000, 9999) : ri(0, 9999); };
  return () => {
    const kind = pick(['ffa', 'ffa', 'ffa', 'pair', 'trio', 'couch', 't2', 't2m1', 't3', 'conv2', 'conv3']), team = { t2: 6, t2m1: 4, t3: 9, conv2: 6, conv3: 9 }[kind];
    let mt = team || 2; const n = team ? 2 * PP.teamSizeOfMt(mt) : kind === 'trio' ? ri(4, 6) : (kind === 'pair' || kind === 'couch') ? ri(3, 6) : ri(2, 6);
    if (kind === 'pair') mt |= 1 << 4; if (kind === 'trio') mt |= 1 << 8; if (kind === 'couch') mt |= 1 << 18;
    if (!team && rnd() < 0.3) mt = (mt & ~0xF) | 1 | (((1 << n) - 1) << 11);   // the one quick + ranked queue, every seat ranked
    const rk = [...Array(n).keys()].map((i) => [rnd(), i]).sort((a, b) => a[0] - b[0]).map((x) => x[1] + 1);
    const ps = rk.map((r, i) => Object.assign({ steamID: 'p' + i, seat: i, mmr: ri(900, 2400), rank: r, lp: score() }, rnd() < 0.4 ? { des: ri(4000, 9999) } : {}));
    const tm = team ? { scores: rk.map((r) => 10000 - 900 * r), leaverSeats: rnd() < 0.25 ? [ri(0, n - 1)] : [], winTeam: ri(0, 1), absent: [], finished: [] } : {};
    if (/^conv/.test(kind)) tm.conv = { mask: 1 << ri(0, n - 1), floor: rnd() < 0.8 };
    return { kind, mt, ps, tm, rush: pick([1, 1, 2, 1.5]), sprint: rnd() < 0.3 ? ri(500, 3200) : 0 };
  };
}
const linesOf = (S, t) => { const pl = PP.matchPlan(t.ps, t.mt, t.tm, t.rush); return t.ps.map((p) => S(p.lp, pl && pl[p.steamID], p.rank, t.ps.length, { topSoft: true, rush: t.rush, sprint: t.sprint })); };
// the line by the book: the rule written out again on settleLine's own pieces -- each of the two lines of a turned brawl by itself, then
//   the higher one; the landing under 8000 (7850; a protected loss stops on 8000; a turned brawl by his own points)
//   (hi: the second loss factor, from 9500; a protected loss and a turned brawl take the smaller of the two)
function byBook(t, p, end, hi, loss) { const pl = PP.matchPlan(t.ps, t.mt, t.tm, t.rush); return byRow(p.lp, pl && pl[p.steamID], p.rank, t.ps.length, { rush: t.rush, sprint: t.sprint }, end, hi, loss); }
function byRow(lp, row, rank, pc, mode, end, hi, loss) {
  const p = { lp }, w = Math.min(1, (lp - 8000) / (end - 8000));
  const one = (r, sprint) => {
    const l = PP.settleLine(lp, r, rank, pc, Object.assign({ topSoft: true }, mode, { sprint })), d = l.d0, conv = !!(r && r.conv) || !!mode.conv, safe = conv || !!(r && r.flag === 2), slope = 1 - (loss ? 1 - loss : 0.4) * w;
    const b = (Math.round(d > 0 ? d * (1 - w) : d * (!hi || p.lp < 9500 ? slope : safe ? Math.min(slope, hi) : hi)) || 0);
    const prot = !!(r && r.flag === 2), e = p.lp + b >= 8000 ? b : prot ? 8000 - p.lp : conv ? b : Math.min(b, 7850 - p.lp);
    return { d0: b, d: e, nv: Math.max(0, Math.min(9999, p.lp + e)), won: l.won };
  };
  const own = one(row && row.floor ? Object.assign({}, row, { floor: null }) : row, mode.sprint);
  if (row && (row.conv || mode.conv) && row.floor) { const fl = one(row.floor, 0); if (fl.nv > own.nv) { fl.floor = true; return fl; } }
  return own;
}
// -> null, or what a line without topSoft gives differently with the curve on (at any score)
function endlessDiff(M) {
  const S = onOf(M, { TOP_CURVE_HIGH_FROM: '9000', TOP_CURVE_HIGH_LOSS: '4' });
  for (let lp = 0; lp <= 9999; lp += 7) for (const row of [{ adjDelta: 60, flag: 0, won: true }, { adjDelta: -30, flag: 0, won: false }, null]) for (const mode of [false, true, {}, { seeded: true }, { placing: true }, { rush: 2 }, undefined]) if (J(S(lp, row, 1, 2, mode)) !== J(PP.settleLine(lp, row, 1, 2, mode))) return 'at ' + lp;
  return null;
}
// everything asked of the curve while it is on (the two ends it is meant for) -> the list of what is off
const ENDS = [[9999, 0], [9500, 0]], HIGHS = [[9999, 0.5], [9999, 2], [9999, 4]], LIVES = [[Number(LIVE.TOP_CURVE_TO), 0, Number(LIVE.TOP_CURVE_LOSS)]];
function onOff(M, sets, tables) {
  const bad = new Set(), say = (x) => { if (bad.size < 12) bad.add(x); };
  for (const [end, hi, loss] of sets || ENDS) {
    const next = maker(4231), S = onOf(M, Object.assign({ TOP_CURVE_TO: String(end) }, loss ? { TOP_CURVE_LOSS: String(loss) } : {}, hi ? { TOP_CURVE_HIGH_FROM: '9500', TOP_CURVE_HIGH_LOSS: String(hi) } : {})), N = tables || 6000; let moved = 0, floors = 0, more = 0;
    for (let i = 0; i < N; i++) {
      const t = next(), o = linesOf(PP.settleLine, t), a = linesOf(S, t), pl = PP.matchPlan(t.ps, t.mt, t.tm, t.rush);
      t.ps.forEach((p, k) => {
        const x = a[k], y = o[k], at = t.kind + ' ' + p.lp + ' ' + y.d + ' -> ' + x.d;
        if (p.lp < 8000) { if (J(x) !== J(y)) say('under 8000: ' + at); return; }
        if (x.was) moved++; if (x.floor) floors++;
        if (x.nv > Math.max(p.lp, y.nv)) say('gained more: ' + at); 
        if (x.nv < Math.min(p.lp, y.nv)) { const row = pl && pl[p.steamID]; more++; if (!(hi > 1 && p.lp >= 9500 && !(row && (row.conv || row.flag === 2)))) say('lost more: ' + at); }
        if (p.lp < 9999 && x.nv > 9998) say('reached 9999: ' + at);
        if (p.lp >= end && x.d > 0) say('a gain past the end: ' + at);
        if (x.nv < 8000 && y.nv >= 8000) say('left the tier: ' + at);
        if (x.clamped && x.nv >= 8000) say('a series landing at the top: ' + at);
        if (Object.is(x.d, -0) || Object.is(x.d0, -0)) say('-0: ' + at);
        if (loss === 1 && y.d <= 0 && J(x) !== J(y)) say('a loss moved at x 1: ' + at);
        const b = byBook(t, p, end, hi, loss);
        if (x.d0 !== b.d0 || x.d !== b.d || x.nv !== b.nv || !!x.floor !== !!b.floor) say('not by the book (' + J(b) + '): ' + at + ' ' + J(x));
        if (!!x.was !== (b.d0 !== y.d0 || b.d !== y.d || !!b.floor !== !!y.floor) || (x.was && J(x.was) !== J(y))) say('was: ' + at + ' ' + J(x));
      });
    }
    if (!(moved > N / (loss === 1 ? 4 : 2) && floors > N / 60) || (hi > 1) !== (more > 0)) say('the curve moved only ' + moved + ' lines, ' + floors + ' of them on the floor; ' + more + ' lost more');
  }
  return [...bad];
}

// ---- [1] off ----
T('[1] off: TOP_CURVE \'0\', empty or absent, whatever the numbers, gives settleLine itself (the very function) and nothing to say',
  [{ TOP_CURVE: '0' }, { TOP_CURVE: '' }, { TOP_CURVE: undefined }, { TOP_CURVE: '0', TOP_CURVE_TO: 'x' }].every((o) => { const p = TC.parse(envOf(o), PP); return p.cfg === null && p.bad === '' && TC.wrap(PP, p.cfg) === PP.settleLine; }) && TC.parse({}, PP).cfg === null);
// validate.js: one settleLine, the wrapped one, under all its calls (test/catch-up.js [T9] counts them: four, every one a versus line)
function wireOff(src) {
  const code = src.replace(/\/\/.*$/gm, ''), off = [];
  if (code.split("const TOP_CURVE = topCurve.parse(process.env, pointsPlan), settleLine = topCurve.wrap(pointsPlan, TOP_CURVE.cfg);").length !== 2) off.push('the wiring line');
  if (/pointsPlan\.settleLine\b/.test(code) || (code.match(/\bsettleLine\b(?!\()/g) || []).length !== 1) off.push('settleLine is also reached another way');
  if ((code.match(/\bsettleLine\(/g) || []).length !== 4) off.push('not four calls');
  return off;
}
T('[1] validate.js names settleLine once, as the wrapped one, and calls it in four places', wireOff(H.SRC).length === 0, wireOff(H.SRC).join(' | '));

// the curve in one place only: the day points-plan.js has one of its own, top-curve.js and its lines go out in the same push (both = bent twice)
const inBoth = (P, src) => ['topCurve', 'TOP_FROM', 'TOP_TO', 'TOP_LOSS'].some((k) => k in P) || (P.CFG_KEYS || []).some((k) => /^TOP_(FROM|TO|LOSS|HIGH|CURVE)/.test(k)) || /\btopCurve\b|\btop-curve\b/.test(src.replace(/\/\/.*$/gm, ''));
T('[1] points-plan.js has no curve of its own (while this wrapper stands around it)', !inBoth(PP, fs.readFileSync(path.join(H.ROOT, 'points-plan.js'), 'utf8')));
T('[1] ... and a rules file that had one would turn this red: by its export, its remote number, its source',
  inBoth(Object.assign({}, PP, { topCurve: () => 0 }), '') && inBoth(Object.assign({}, PP, { CFG_KEYS: PP.CFG_KEYS.concat(['TOP_TO']) }), '') && inBoth(PP, 'if (soft) d0 = topCurve(cur, d0);') && !inBoth(PP, '// topCurve in a comment only'));

// ---- [2] - [4] on ----
const S = onOf(TC);
{ const off = onOff(TC); T('[2] [4] on, to 9999 and to 9500: nothing under 8000 moves; nobody gains or loses more; a gain is 0 past the end; nobody leaves the tier who did not; no series mark; every line is the rule written out again', off.length === 0, off.join(' | ').slice(0, 900)); }
T('[2] a line without topSoft (the endless settles; a boolean mode) does not move, at any score', endlessDiff(TC) === null, endlessDiff(TC));
const climbOff = (M) => {
  const S1 = onOf(M), cfg = M.parse(ENV, PP).cfg;
  for (let c = 8000; c <= 9998; c++) {
    for (let d = 1; d <= 238; d++) if (c + M.bend(cfg, c, d) > 9998) return 'from ' + c + ' by +' + d;
    for (let pc = 2; pc <= 6; pc++) for (let r = 1; r <= pc; r++) for (const x of [1, 2]) if (line(S1, c, r, pc, x).nv > 9998) return 'from ' + c + ', place ' + r + ' of ' + pc + ', rush ' + x;
  }
  return line(S1, 9999, 1, 6).nv === 9999 ? null : '9999 does not hold';
};
T('[3] a player who stood at 8000-9998 ends at 9998 at most: every score x every gain +1..+238, and every place of every plain and doubled match; at 9999 a win keeps it', climbOff(TC) === null, climbOff(TC));
const CFG = TC.parse(ENV, PP).cfg;
{
  const zero = (d) => { for (let c = 8000; c <= 9999; c++) if (TC.bend(CFG, c, d) === 0) return c; return null; };
  T('[3] a win rounds to nothing from 9950 (+20) and from 9975 (+40, doubled)', zero(20) === 9950 && zero(40) === 9975, J([zero(20), zero(40)]));
  const up = [], dn = []; for (let c = 8000; c <= 9999; c++) { up.push(TC.bend(CFG, c, 20)); dn.push(TC.bend(CFG, c, -20)); }
  T('[4] a gain never grows with the score (20 at 8000, 0 at 9999); a loss shrinks from 20 to 12 and never under', up.every((x, i) => !i || x <= up[i - 1]) && up[0] === 20 && up[1999] === 0
    && dn.every((x, i) => (!i || x >= dn[i - 1]) && x >= -20 && x <= -12) && dn[0] === -20 && dn[1999] === -12, J([up[0], up[1999], dn[0], dn[1999]]));
  T('[4] the table of the spec (place 1 / 6 of a fair six): 8500 +15/-18, 9000 +10/-16, 9500 +5/-14, 9900 +1/-12, 9999 0/-12; a loss at 8000 still lands at 7850',
    J([8500, 9000, 9500, 9900, 9999].map((c) => [line(S, c, 1, 6).d, line(S, c, 6, 6).d])) === J([[15, -18], [10, -16], [5, -14], [1, -12], [0, -12]]) && line(S, 8000, 6, 6).nv === 7850 && line(S, 8000, 6, 6).clamped === true);
}
// a line the curve moved AND that leaves the tier: the landing is settleLine's, on the bent points
const landOff = (M) => { const L = onOf(M, { TOP_CURVE_FROM: '8000', TOP_CURVE_TO: '8010', TOP_CURVE_LOSS: '0.6' }), a = line(L, 8005, 6, 6), b = line(L, 8005, 6, 6, 1, PROT), c = line(L, 8005, 4, 4, 1, CONV), g = line(onOf(M, { TOP_CURVE_TO: '8010', TOP_CURVE_LOSS: '0.1' }), 8009, 6, 6, 1, PROT);
  return J([[a.nv, a.d0, a.clamped, !!a.held], [b.nv, b.d0, b.clamped, !!b.held], [c.nv, c.d0, c.clamped, !!c.held], [g.nv, g.d0, g.clamped, 'held' in g]]) === J([[7850, -16, true, false], [8000, -10, false, true], [7997, -8, false, false], [8007, -2, false, false]]) ? null : J([a, b, c, g]); };
T('[4] bent and under the line: 8005 - 16 lands at 7850, a protected - 10 stops on 8000, a turned brawl\'s - 8 stands at 7997; a protected - 12 the curve keeps over the line (- 2) is no hold', landOff(TC) === null, landOff(TC));
const zeroOff = (M) => { const c = M.parse(envOf({ TOP_CURVE_LOSS: '0.001' }), PP).cfg; return Object.is(M.bend(c, 9999, -20), 0) && Object.is(line(M.wrap(PP, c), 9999, 6, 6).d, 0); };
T('[4] a loss that rounds to nothing is 0, never -0', zeroOff(TC));

// ---- [5] nothing goes round it ----
// by hand: [what, the players, the match type, ...] his line without the curve and with it
function roundIt(M) {
  const S1 = onOf(M), bad = [], two = (lp, des) => [{ steamID: 'a', seat: 0, mmr: 2200, rank: 1, lp, des }, { steamID: 'b', seat: 1, mmr: 1200, rank: 2, lp: 5000 }];
  const ask = (what, parts, mt, tm, rush, id) => {
    const pl = PP.matchPlan(parts, mt, tm || {}, rush || 1), p = parts.find((x) => x.steamID === id), m = Object.assign({ topSoft: true }, rush > 1 ? { rush } : {});
    const a = PP.settleLine(p.lp, pl && pl[id], p.rank, parts.length, m), b = S1(p.lp, pl && pl[id], p.rank, parts.length, m), w = (p.lp - 8000) / 1999, want = Math.round(a.d * (a.d > 0 ? 1 - w : 1 - 0.4 * w));
    if (!(a.d !== 0 && want !== a.d && b.d === want && b.d0 === want && J(b.was) === J(a) && !b.clamped && b.won === a.won && !!b.floor === !!a.floor)) bad.push(what + ' ' + J(a) + ' -> ' + J(b) + ' want ' + want);
  };
  ask('the catch-up', two(9000, 9900), 2, null, 1, 'a');
  ask('the catch-up doubled', two(9000, 9900), 2, null, 2, 'a');
  const three = [1, 2, 3].map((r) => ({ steamID: 'abc'[r - 1], seat: r - 1, mmr: 1500, rank: r, lp: 9000 }));
  ask('the rush on a fair table', three, 2, null, 2, 'a');
  ask('... its loss', three, 2, null, 2, 'c');
  const four = (lps) => lps.map((lp, i) => ({ steamID: 'abcd'[i], seat: i, mmr: 1500, rank: i + 1, lp })), win0 = { scores: [9, 8, 7, 6], leaverSeats: [], winTeam: 0, absent: [], finished: [] };
  ask('a team win', four([9000, 8400, 9000, 8400]), 6, win0, 1, 'a');
  ask('... his teammate by his own points', four([9000, 8400, 9000, 8400]), 6, win0, 1, 'b');
  ask('a turned brawl', four([9000, 9000, 9000, 9000]), 6, Object.assign({}, win0, { conv: { mask: 1, floor: false } }), 1, 'a');
  ask('a turned brawl on the other team\'s floor', [4, 3, 2, 1].map((r, i) => ({ steamID: 'abcd'[i], seat: i, mmr: 1500, rank: r, lp: 9000 })), 6, Object.assign({}, win0, { scores: [6, 7, 8, 9], conv: { mask: 4, floor: true } }), 2, 'a');
  ask('a pair', [1, 2, 3, 4].map((r) => ({ steamID: 'abcd'[r - 1], seat: r - 1, mmr: 1500, rank: r, lp: r < 3 ? 9000 : 8200 })), 2 | (1 << 4), null, 1, 'a');
  return bad;
}
{ const bad = roundIt(TC); T('[5] the catch-up, the rush (a gain, a loss), a team win, each by his own points, a turned brawl, its floor, a pair: all on the curve, `was` = the line without it, no series mark', bad.length === 0, bad.join(' | ').slice(0, 900)); }

// every pair of points of a turned brawl's two lines, the mark on the row or on the mode only -> null, or the first that is not by the book
function floorOff(M) {
  let ties = 0;
  for (const end of [9999, 9500]) { const S1 = onOf(M, { TOP_CURVE_TO: String(end) });
    for (const lp of [8000, 8001, 8004, 8400, 9000, 9499, 9750, 9990, 9999]) for (let a = -20; a <= 30; a++) for (let b = -20; b <= 30; b++) for (const onMode of [false, true]) {
      const mk = (d, won, o) => Object.assign({ adjDelta: d, flag: d < 0 ? 2 : 1, won }, onMode ? {} : { conv: true }, o), row = mk(a, false, { floor: mk(b, true) }), mode = Object.assign({ topSoft: true }, onMode ? { conv: true } : {});
      const x = S1(lp, row, 3, 4, mode), y = PP.settleLine(lp, row, 3, 4, mode), k = byRow(lp, row, 3, 4, onMode ? { conv: true } : {}, end, 0);
      if (x.d0 !== k.d0 || x.d !== k.d || x.nv !== k.nv || x.won !== k.won || !!x.floor !== !!k.floor) return 'at ' + lp + ', ' + a + ' / floor ' + b + (onMode ? ' (mode)' : '') + ': ' + J(x) + ' for ' + J(k);
      if (!!x.was !== (k.d0 !== y.d0 || k.d !== y.d || !!k.floor !== !!y.floor) || (x.was && J(x.was) !== J(y))) return 'was, at ' + lp + ', ' + a + ' / ' + b + ': ' + J(x);
      if (k.d0 === y.d0 && k.d === y.d && !!k.floor !== !!y.floor) ties++;
    } }
  return ties > 20 ? null : 'only ' + ties + ' ties of that shape';
}
T('[5] a turned brawl with a floor, every pair of points -20..+30 at nine scores, the mark on the row or on the mode: points, who won, which line, `was` -- by the book', floorOff(TC) === null, floorOff(TC));

// a seed settle and a placement match take the curve like any versus line (the spec: no exception; neither can stand at 8000 today -- the
//   highest seed is 5940, the placement cap 5999)
const seedOff = (M) => { const S1 = onOf(M), at = (rank, o) => S1(9000, null, rank, 6, Object.assign({ topSoft: true }, o)).d0; return J([at(1, { seeded: true }), at(6, { seeded: true }), at(1, { placing: true }), at(6, { placing: true })]) === J([10, -16, 10, -16]) ? null : J([at(1, { seeded: true }), at(6, { seeded: true }), at(1, { placing: true }), at(6, { placing: true })]); };
T('[5] a seed settle and a placement match: on the curve too', seedOff(TC) === null, seedOff(TC));

// ---- [6] the second loss factor ----
function highOff(M) {
  const bad = [], at = (o) => onOf(M, Object.assign({ TOP_CURVE_HIGH_FROM: '9500', TOP_CURVE_HIGH_LOSS: '2' }, o)), x2 = at(), x4 = at({ TOP_CURVE_HIGH_LOSS: '4' });
  if (J([9499, 9500, 9999].map((c) => line(x2, c, 6, 6).d)) !== J([-14, -40, -40])) bad.push('x 2 from 9500');
  if (line(x2, 9700, 6, 6, 2).d !== -80) bad.push('doubled'); if (line(x2, 9700, 1, 6).d !== 3) bad.push('a gain moved');
  if (line(x4, 9700, 6, 6).d !== -80 || line(at({ TOP_CURVE_HIGH_LOSS: '0.5' }), 9700, 6, 6).d !== -10) bad.push('x 4 / x 0.5');
  if (line(x4, 9700, 6, 6, 1, PROT).d !== -8 || line(x4, 9700, 4, 4, 1, CONV).d !== -7) bad.push('a protected loss / a turned brawl off the slope');
  return bad;
}
T('[6] TOP_CURVE_HIGH_FROM 9500, _LOSS 2: a loss x 2 from 9500 on (doubled: x 2 of it), a gain and the scores under it as they were; x 4, x 0.5; a PROTECTED loss and a turned brawl stay on the slope', highOff(TC).length === 0, highOff(TC).join(' | '));
{ const off = onOff(TC, HIGHS); T('[6] the random tables at x 0.5, x 2, x 4 from 9500: every line by the book; at x 0.5 nobody loses more than without the curve, over 1 only at 9500 and over, never a PROTECTED loss or a turned brawl', off.length === 0, off.join(' | ').slice(0, 900)); }

// ---- [7] the numbers ----
const BADNUM = [{ TOP_CURVE: 'on' }, { TOP_CURVE: '2' }, { TOP_CURVE: 'true' }, { TOP_CURVE_FROM: '7999' }, { TOP_CURVE_FROM: '' }, { TOP_CURVE_FROM: '8000.5' }, { TOP_CURVE_TO: '8000' }, { TOP_CURVE_TO: '10000' }, { TOP_CURVE_TO: undefined }, { TOP_CURVE_TO: '9e3' },
  { TOP_CURVE_LOSS: '1.1' }, { TOP_CURVE_LOSS: '-0.1' }, { TOP_CURVE_LOSS: '.6' }, { TOP_CURVE_LOSS: '' }, { TOP_CURVE_LOSS: 'NaN' }, { TOP_CURVE_LOSS: '0' }, { TOP_CURVE_HIGH_FROM: '9500', TOP_CURVE_HIGH_LOSS: '0' }, { TOP_CURVE_HIGH_FROM: '9500' }, { TOP_CURVE_HIGH_LOSS: '2' }, { TOP_CURVE_HIGH_FROM: '7000', TOP_CURVE_HIGH_LOSS: '2' }, { TOP_CURVE_HIGH_FROM: '9500', TOP_CURVE_HIGH_LOSS: '4.1' }];
const numOff = (M) => BADNUM.filter((o) => { const p = M.parse(envOf(o), PP); return p.cfg !== null || !p.bad; });
T('[7] a number missing, malformed or out of its range, or a switch that is neither 0 nor 1: off, and it says which', numOff(TC).length === 0, J(numOff(TC)));
T('[7] the numbers in force', J(CFG) === J({ from: 8000, to: 9999, loss: 0.6, highFrom: 0, highLoss: 0 }) && J(TC.parse(envOf({ TOP_CURVE_HIGH_FROM: '9500', TOP_CURVE_HIGH_LOSS: '1.5' }), PP).cfg) === J({ from: 8000, to: 9999, loss: 0.6, highFrom: 9500, highLoss: 1.5 }), J(CFG));
{
  const WF = path.join(H.ROOT, '.github', 'workflows'), yml = fs.readFileSync(path.join(WF, 'validate.yml'), 'utf8'), at = yml.indexOf('\n      - name: run\n'), run = yml.slice(at, yml.indexOf('\n      - name: ', at + 1));
  const env = {}; for (const m of run.matchAll(/^          (TOP_CURVE[A-Z0-9_]*):\s*(.*)$/gm)) env[m[1]] = m[2].trim();
  const lit = Object.keys(env).length >= 4 && Object.values(env).every((x) => /^'[0-9.]+'$/.test(x)), vals = {}; for (const k of Object.keys(env)) vals[k] = env[k].slice(1, -1);
  T('[7] validate.yml run step: TOP_CURVE \'0\' or \'1\' and its numbers, quoted literals that make a curve when it is on', at > 0 && lit && /^[01]$/.test(vals.TOP_CURVE) && TC.parse(Object.assign({}, vals, { TOP_CURVE: '1' }), PP).cfg !== null, J(env));
  const elsewhere = fs.readdirSync(WF).filter((f) => /\.ya?ml$/.test(f) && f !== 'validate.yml' && /\bTOP_CURVE/.test(fs.readFileSync(path.join(WF, f), 'utf8')));
  T('[7] ... and they are the numbers in force, to the letter: from 8000, to 9999, a loss x 1, no second loss factor', J(vals) === J(LIVE), J(vals));
  T('[7] TOP_CURVE on no other workflow (the twins have no points board)', elsewhere.length === 0, elsewhere.join(','));
}

// ---- [8] the real main() ----
const v = require(H.VALIDATE), A = H.SID(6324), B = H.SID(6325), C = H.SID(6326), POINTS = 7, RATING = 6, MIN = 60000;
const XPN = (n) => ({ lastWinDay: 0, games: n, cm: { '1:0': [n, 500 * n, Math.ceil(n / 2), n] } });
const boards = (recs, lp) => H.shardBoards(recs, [{ id: 5, name: 'progress', entries: [] }, { id: RATING, name: 'rating', entries: [] }, { id: POINTS, name: 'points', entries: Object.keys(lp).map((s) => ({ steamID: s, score: lp[s] })) }, { id: 8, name: 'cp_bank', entries: [] }, { id: 61, name: 'version_gate', entries: [{ steamID: H.SID(6399), score: 2026121401 }] }]);
// steps: [[ms since the run before, the records on the shards]] -> the runs' reading
function play(env, lp, steps, files, script) {
  const rs = []; let state = null;
  for (const [ms, recs] of steps) { const r = H.runCron(boards(recs, lp), state ? H.advance(state, ms) : files, Object.assign({ TIERCUT_CARRIER_SID: H.SID(6399) }, env), script || null, 'top-curve'); rs.push(r); state = r.state; if (r.code !== 0) break; }
  const m = { ok: rs.length === steps.length && rs.every((r) => r.code === 0), out: rs.map((x) => x.out).join(''), state };
  m.row = (s, b) => { const w = [].concat(...rs.map((r) => H.postsOf(r, b || POINTS, s))); return w.length ? w[w.length - 1] : { score: null, details: [] }; };
  m.pts = (s) => m.row(s).score;
  m.receipt = (s) => PP.lpDetailsOf(m.row(s).details).ring[0] || {};
  m.line = (s) => (m.out.match(new RegExp('  settle [0-9_]+: ' + v.pid(s).slice(0, 8) + ' [^\\n]*')) || [''])[0];
  // (the pulse row's score is the minute of the run: left out, its numbers kept)
  const isPulse = (b) => (H.postDetails(b) || [])[0] === PP.PULSE_MAGIC, sets = () => rs.map((r) => r.posts.filter((p) => /SetLeaderboardScore/.test(p.url)).map((p) => (isPulse(p.body) ? p.body.replace(/&score=\d+/, '') : p.body)));
  m.pulses = () => [].concat(...sets()).filter(isPulse).length;
  m.writes = () => sets().map((x) => J(x.sort())).join('\n');
  // every write but the points rows, the deserved points apart (the 4th number of a rating row: O1093 reads them off the points board)
  m.rest = () => [].concat(...sets()).filter((b) => !/leaderboardid=7(&|$)/.test(b)).map((b) => { const d = H.postDetails(b) || []; return J([b.replace(/&details=.*$/, ''), d[0] === PP.RATING_MAGIC ? d.slice(0, 3) : d]); }).sort();
  return m;
}
const R3 = [A, B, C], S3 = R3.map((s, seat) => ({ sid: s, d: H.rec(0xB2, 2, 0x1324, seat, 0, false, R3, [0, 0, 0]) })), E3 = R3.map((s, seat) => ({ sid: s, d: H.rec(0xB1, 2, 0x1324, seat, seat + 1, seat === 0, R3, [6100, 5200, 4300]) }));
const three = (env, script) => { const skill = {}, xp = {}; for (const s of R3) { skill[v.pid(s)] = { mu: 25, sigma: 2 }; xp[v.pid(s)] = XPN(40); } return play(env, { [A]: 9000, [B]: 8700, [C]: 9500 }, [[0, S3], [6 * MIN, S3.concat(E3)]], { SKILL_FILE: skill, XP_FILE: xp }, script); };
const OFFENV = envOf({ TOP_CURVE: '0' });
{
  const bare = three({}), off = three(OFFENV), on = three(ENV), bad = three(envOf({ TOP_CURVE_TO: '99999' }));
  T('[8] off: the match of three settles + 20 / 0 / - 20; with the lines of the workflow at \'0\' every write is the one without them, the log has no word of it',
    bare.ok && J(R3.map(bare.pts)) === J([9020, 8700, 9480]) && off.ok && off.writes() === bare.writes() && off.pulses() === 2 && !/top curve/i.test(off.out + bare.out), J(R3.map(bare.pts)));
  T('[8] on: 9000 + 10, 8700 as it was, 9500 - 14', on.ok && J(R3.map(on.pts)) === J([9010, 8700, 9486]), J(R3.map(on.pts)));
  T('[8] ... the receipt is what the board moved, no series / reveal mark on it', on.receipt(A).delta === 10 && on.receipt(C).delta === -14 && ((on.receipt(A).flags | on.receipt(C).flags) & 0xff) === 0, J([on.receipt(A), on.receipt(C)]));
  const des = (m) => R3.map((s) => m.row(s, RATING).details[3]);
  T('[8] ... nothing else is written differently (the pulse row included) but the deserved points on the rating rows: the scores at their places of the board as it now stands',
    J(on.rest()) === J(off.rest()) && on.rest().length >= 8 && on.pulses() === 2 && J(des(off)) === J([9480, 9020, 8700]) && J(des(on)) === J([9486, 9010, 8700]), J([on.rest().length, des(off), des(on)]));
  T('[8] ... the log says the curve once a run, keeps "pts old+moved->new" whole and names the curve after it; not on a line it did not move',
    / \| pts 9000\+10->9010 .*\[TOP CURVE \+20 -> \+10\]/.test(on.line(A)) && / \| pts 9500-14->9486 .*\[TOP CURVE -20 -> -14\]/.test(on.line(C)) && !/TOP CURVE/.test(on.line(B)) && (on.out.match(/^top curve: on from 8000, no gain from 9999 on, a loss x 0\.6 there \(O1324\)$/gm) || []).length === 2, on.line(A));
  T('[8] ... the rush shadow\'s line takes it too: what a doubled match would settle is + 20, not + 40', /\[rush-shadow x2: \+20/.test(on.line(A)) && /\[rush-shadow x2: \+40/.test(off.line(A)), on.line(A));
  const live = three(LIVE);
  T('[9] over the real main(), the numbers in force: 9000 + 10, 8700 as it was, 9500 - 20 (the whole loss), its receipt the same, no curve named on it; the log says x 1 once a run',
    live.ok && J(R3.map(live.pts)) === J([9010, 8700, 9480]) && live.receipt(A).delta === 10 && live.receipt(C).delta === -20 && /\[TOP CURVE \+20 -> \+10\]/.test(live.line(A)) && / \| pts 9500-20->9480/.test(live.line(C)) && !/TOP CURVE/.test(live.line(C) + live.line(B))
    && (live.out.match(/^top curve: on from 8000, no gain from 9999 on, a loss x 1 there \(O1324\)$/gm) || []).length === 2 && !/::warning::top curve/.test(live.out), J(R3.map(live.pts)) + ' ' + live.line(C));
  T('[8] numbers out of range: off (every write as off) and a warning each run', bad.ok && bad.writes() === off.writes() && (bad.out.match(/::warning::top curve: off, its numbers are not usable \(TOP_CURVE_FROM \/ TOP_CURVE_TO/g) || []).length === 2, J(R3.map(bad.pts)));
}
// a ranked 1V1 only its winner wrote (Q184), paid in the job's other points line: the silent seat was counted once before by another opponent
const W = H.SID(6327), L = H.SID(6328), PRIOR = H.SID(6329);
function lone(env, script) {
  const ro = [W, L], d0 = H.rec(0xB2, 2, 0x1325, 0, 0, false, ro, [0, 0]), d1 = H.rec(0xB1, 2, 0x1325, 0, 1, true, ro, [7000, 4000]), sig = { g: 3, w: 2, v: 0, f: 0, ns: 0, disp: [3, 0, 0, 0, 0, 0, 0], s1: 0, s2: 0, smax: 0, at: Date.now(), l1: 1, l1o: [v.pid(PRIOR)] };
  const st = { sid: W, d: d0 }, en = { sid: W, d: d1 };
  return play(env, { [W]: 9000, [L]: 9000 }, [[0, [st]], [10 * MIN, [st, en]], [120 * MIN, [st, en]]], { SIGNALS_FILE: { day: { d: 0, n: {} }, players: { [v.pid(L)]: sig }, pairs: {}, flagged: {}, rep: {}, rseen: {} } }, script);
}
{
  const off = lone(OFFENV), on = lone(ENV);
  T('[8] the lone-1V1 payment (the job\'s other points line): a win at 9000 pays half of what it paid', off.ok && on.ok && off.pts(W) > 9000 && on.pts(W) - 9000 === Math.round((off.pts(W) - 9000) * (1 - 1000 / 1999)) && on.pts(L) === null, J([off.pts(W), on.pts(W), on.pts(L)]));
}
// two absences of one player (5000 points) in a doubled week: first from a party whose other member wins at 8550, the next day alone. The
//   first takes his fine whole (his party's share covers it), so the grace of the week is the second's -- with the curve as without it
//   (read on the curve the share no longer covers it: the grace would go to the first to save a few points, and the second be fined
//   whole, 33 -> 61). His entry keeps the share on the curve: what a late result gives back is counted by what the mate really got
const QX = H.SID(6330), QM = H.SID(6331), QR = [1, 2, 3, 4].map((i) => H.SID(6331 + i));
//   trio: a party of three instead, the mates at 9980 and 5000
const QN = H.SID(6336), QE = H.SID(6337);
function absences(env, script, trio) {
  const a = trio ? [QM, QN, QX, QR[0], QR[1], QE] : [QM, QX, QR[0], QR[1]], b = [QX, QR[2], QR[3]], s1 = trio ? [8000, 7000, 100, 5000, 3000, 2000] : [8000, 100, 5000, 3000], s2 = [100, 6000, 4000], mt = 2 | (trio ? 1 << 8 : 1 << 4), lp = { [QX]: 5000, [QM]: trio ? 9980 : 8550 }; if (trio) { lp[QN] = 5000; lp[QE] = 8000; } for (const s of QR) lp[s] = 8000;
  const of = (ros, magic, mt, h, sc, rank) => ros.map((s, i) => ({ sid: s, d: H.rec(magic, mt, h, i, magic === 0xB1 ? rank[i] : 0, magic === 0xB1 && rank[i] === 1, ros, sc) })).filter((r, i) => magic === 0xB2 || ros[i] !== QX);
  const A0 = of(a, 0xB2, mt, 0x501, s1), A1 = A0.concat(of(a, 0xB1, mt, 0x501, s1, trio ? [1, 2, 6, 3, 4, 5] : [1, 4, 2, 3])), B0 = A1.concat(of(b, 0xB2, 2, 0x502, s2)), B1 = B0.concat(of(b, 0xB1, 2, 0x502, s2, [3, 1, 2]));
  const e = Object.assign({ SEASON_NOW: '2026-12-28T00:00:00Z', ABSENT_GRACE_N: '1', LEAVER_EASE: '1' }, env), m = play(e, lp, [[0, A0], [8 * MIN, A1], [150 * MIN, A1], [1440 * MIN, B0], [8 * MIN, B1], [150 * MIN, B1]], { RULES_CFG_FILE: { rev: 1, vals: { COUCH_SOLO_LOSS: 0.8, COUCH_PAIR_WIN: 0.85, COUCH_DUO_MULT: 1, COUCH_LP_MULT: 1, RUSH_X: 1 } } }, script);
  const st = m.state.CONFESSIONS_FILE || {}, of1 = (h) => { const k = Object.keys(st).find((x) => x.startsWith(v.pid(QX) + '|' + h + '_')); return k ? [st[k].ded, st[k].g, st[k].gr || 0] : null; };
  return J([of1(0x501), of1(0x502), m.pts(QX), m.pts(QM)]);
}
{
  const off = absences(OFFENV), on = absences(ENV);
  T('[8] two absences in a week cost with the curve what they cost without it (33 + 0, the grace on the second), while the mate\'s win is on the curve', off === '[[33,38,0],[0,0,1],4967,8590]' && on === '[[33,28,0],[0,0,1],4967,8579]', off + ' / ' + on);
}
{
  // the mate at 9980 gains nothing by his absence on the curve, but did without it: he still counts for the grace, or it moves (24 + 33)
  const off = absences(OFFENV, null, true), on = absences(ENV, null, true), cut = (x) => J(JSON.parse(x).slice(0, 2));
  T('[8] ... and in a party of three, a mate at 9980 whose win is worth nothing on the curve: the fines and the grace as without it', cut(off) === '[[33,35,0],[0,0,1]]' && cut(on) === '[[33,24,0],[0,0,1]]', off + ' / ' + on);
}
// the mates' gain: the smaller of the two, the one without the curve third; a landing that only the curve avoids (8050 - 51) is no gain
const gainsOf = (file) => { for (const k of Object.keys(ENV)) process.env[k] = ENV[k]; delete require.cache[require.resolve(file)]; try { const V2 = require(file), r = (lp, d, alt) => V2.lateShadow([{ steamID: 'm', seat: 0, mmr: 1500, rank: 1, lp }], { steamID: 'x', seat: 1, mmr: 1500, rank: 4, lp: 5000 }, { m: TC.plainNv({ nv: d[0] }) }, new Set(), () => ({ m: alt }), new Set([0]), null, { m: d[1] }).g; return J([r(9000, [20, 40], { adjDelta: 2, flag: 0, won: true }), r(8050, [-50, -200], { adjDelta: -60, flag: 0, won: false }), r(9980, [0, 19], { adjDelta: 2, flag: 0, won: true })]); } finally { for (const k of Object.keys(ENV)) delete process.env[k]; delete require.cache[require.resolve(file)]; } };
T('[8] lateShadow, the gain of a mate at 9000 (+ 20 for + 40; with him there + 1 for + 2): 19, 38 without the curve; none where both land under the line without it; at 9980 nothing on the curve, 17 without it: listed', gainsOf(H.VALIDATE) === '[[["m",19,38]],[],[["m",0,17]]]', gainsOf(H.VALIDATE));
// a leaver's late result: his own line and his partner's gain -- on the same curve as the settle
function lateOff(file) {
  const row = (id, seat, rank, lp) => ({ steamID: id, seat, mmr: 1500, rank, lp }), at = (o) => {
    for (const k of Object.keys(ENV)) if (o) process.env[k] = o[k]; else delete process.env[k];
    delete require.cache[require.resolve(file)];
    try { return require(file).lateShadow([row('a', 0, 1, 9000), row('b', 1, 2, 9000)], row('x', 2, 3, 9500), { a: 20, b: -20 }, new Set(), () => null, new Set()).w; } finally { for (const k of Object.keys(ENV)) delete process.env[k]; delete require.cache[require.resolve(file)]; }
  };
  return J([at(null), at(ENV)]);
}
T('[8] lateShadow (a late result\'s own line): - 20 off, - 14 on', lateOff(H.VALIDATE) === '[-20,-14]', lateOff(H.VALIDATE));
// a turned brawl whose floor wins without the curve and ties with it: the line changes by the choice alone, and the log says so
const tieOff = (M) => { const row = Object.assign({}, CONV, { adjDelta: 0, flag: 2, floor: { adjDelta: 10, flag: 1, won: true, conv: true } }), l = line(onOf(M), 9984, 3, 4, 1, row); return J([l.d, !!l.floor, M.tag(l), M.plainNv(l)]); };
T('[8] 9984 in a turned brawl, + 10 by the floor without the curve, the brawl\'s own + 0 with it: tagged', tieOff(TC) === J([0, false, ' [TOP CURVE +10 -> +0]', 9994]), tieOff(TC));

// ---- [9] the numbers in force ----
const liveOff = (M) => {
  const c = M.parse(LIVE, PP).cfg, c0 = M.parse(ENV, PP).cfg; if (!c) return 'off';
  for (let cur = 8000; cur <= 9999; cur++) for (let d = 1; d <= 60; d++) { if (M.bend(c, cur, -d) !== -d || M.bend(c, cur, -d, true) !== -d) return 'a loss of ' + d + ' at ' + cur; if (M.bend(c, cur, d) !== M.bend(c0, cur, d)) return 'a gain of ' + d + ' at ' + cur; }
  const S1 = M.wrap(PP, c), t = [8500, 9000, 9500, 9800, 9900, 9999].map((x) => [line(S1, x, 1, 6).d, line(S1, x, 6, 6).d]);
  return J(t) === J([[15, -20], [10, -20], [5, -20], [2, -20], [1, -20], [0, -20]]) ? null : J(t);
};
T('[9] every loss -1..-60 at every score 8000-9999 is what it was, every gain the one of the tables above; place 1 / 6 of a fair six: 8500 +15/-20, 9000 +10/-20, 9500 +5/-20, 9800 +2/-20, 9900 +1/-20, 9999 0/-20', liveOff(TC) === null, liveOff(TC));
{ const off = onOff(TC, LIVES); T('[9] the random tables on the numbers in force: every line by the book, no loss moves', off.length === 0, off.join(' | ').slice(0, 900)); }

// ---- [M] mutations ----
function mut(name, from, to, red) {
  if (SRC.split(from).length !== 2) { T('[M] ' + name, false, 'anchor found ' + (SRC.split(from).length - 1) + ' times'); return; }
  let is = false, why = ''; try { if (red(TC)) throw new Error('red without it too'); is = !!red(load(SRC.replace(from, () => to))); } catch (e) { why = String(e && e.message); } T('[M] ' + name + ' -> red', is, why);
}
const offRed = (M) => [{ TOP_CURVE: '0' }, { TOP_CURVE: undefined }].some((o) => { const p = M.parse(envOf(o), PP); return p.cfg !== null || M.wrap(PP, p.cfg) !== PP.settleLine; });
mut('on without the switch', "const sw = get('TOP_CURVE');", "const sw = get('TOP_CURVE') || '1';", offRed);
mut('off is another function of the same numbers', 'if (!cfg) return line;', 'if (!cfg) return (...a) => line(...a);', offRed);
mut('every line takes it, the endless too', 'if (!m.topSoft || (cur | 0) < cfg.from', 'if ((cur | 0) < cfg.from', (M) => endlessDiff(M));
mut('the 8000 line the wrong way round', 'if (cur < cfg.from || !d) return d;', 'if (cur > cfg.from || !d) return d;', (M) => onOff(M).length);
mut('a seed settle and a placement match left out', 'if (!m.topSoft || (cur | 0) < cfg.from', 'if (!m.topSoft || m.seeded || m.placing || (cur | 0) < cfg.from', (M) => seedOff(M));
mut('a start under the top tier taken', 'from >= top && ', '', (M) => numOff(M).length);
mut('the choice between the two lines of a turned brawl not seen where the points are the same', ' && !out.floor === !was.floor)', ')', (M) => floorOff(M));
mut('a tie of the two lines given to the floor', 'if (fl.nv > out.nv)', 'if (fl.nv >= out.nv)', (M) => floorOff(M));
mut('a line with a plan goes round it (the catch-up, a team, a pair)', 'if (d0 === l.d0) return l;', 'if (d0 === l.d0 || plan) return l;', (M) => roundIt(M).length);
mut('a doubled line goes round it', 'if (d0 === l.d0) return l;', 'if (d0 === l.d0 || l.rush) return l;', (M) => roundIt(M).length);
mut('a turned brawl goes round it', 'if (d0 === l.d0) return l;', 'if (d0 === l.d0 || conv) return l;', (M) => roundIt(M).length);
mut('the floor of a turned brawl picked before the curve', 'let out = one(cur, floor ? Object.assign({}, plan, { floor: null }) : plan, rank, pc, m, conv);\n    if (floor) {', 'let out = one(cur, plan, rank, pc, m, conv);\n    if (false) {', (M) => onOff(M).length);
mut('the landing skipped', "const out = Object.assign({}, l, b);", "const out = Object.assign({}, l, { d0, d: d0, nv: Math.max(0, Math.min(PP.LP_MAX, cur + d0)) });", (M) => landOff(M));
mut('a hold of before the curve left on the line', 'if (!b.held) delete out.held;', '', (M) => landOff(M));
mut('a gain left at the end', 'let k = d > 0 ? 1 - t :', 'let k = d > 0 ? 1 - 0.9 * t :', (M) => climbOff(M));
mut('a win of at least + 1', 'return Math.round(d * k) || 0;', 'return Math.round(d * k) || (d > 0 ? 1 : 0);', (M) => climbOff(M));
mut('-0 left in', 'return Math.round(d * k) || 0;', 'return Math.round(d * k);', (M) => !zeroOff(M));
mut('a protected loss pays the second factor', 'k = kept ? Math.min(k, cfg.highLoss) : cfg.highLoss;', 'k = cfg.highLoss;', (M) => onOff(M, HIGHS, 1500).length);
mut('the second factor from the start on', 'cfg.highFrom && cur >= cfg.highFrom)', 'cfg.highFrom)', (M) => onOff(M, HIGHS, 1500).length);
mut('the second factor on top of the slope', ': cfg.highLoss;', ': k * cfg.highLoss;', (M) => onOff(M, HIGHS, 1500).length);
mut('the curve before the rush (the undoubled line bent, then doubled)', 'd0 = bend(cfg, cur | 0, l.d0, conv || flag === 2);', 'd0 = Math.round((l.rush || 1) * bend(cfg, cur | 0, Math.round(l.d0 / (l.rush || 1)), conv || flag === 2)) || 0;', (M) => onOff(M).length);
mut('the curve before the catch-up (only the plain part bent)', 'd0 = bend(cfg, cur | 0, l.d0, conv || flag === 2);', 'cu = plan ? plan.catchUp | 0 : 0, d0 = bend(cfg, cur | 0, l.d0 - cu, conv || flag === 2) + cu;', (M) => roundIt(M).length);
mut('a number out of range taken as it is', "if (!(loss > 0 && loss <= 1)) return off('TOP_CURVE_LOSS: not over 0, up to 1');", '', (M) => numOff(M).length);
mut('the loss factor of season 0 whatever the number', '1 - (1 - cfg.loss) * t', '1 - 0.4 * t', (M) => liveOff(M));
mut('... in the random tables', '1 - (1 - cfg.loss) * t', '1 - 0.4 * t', (M) => onOff(M, LIVES, 1500).length);
// the wiring: a copy of validate.js with one line changed
function vmut(name, from, to, red) {
  const f = path.join(H.ROOT, '.mutant-top-curve-' + process.pid + '.js'); let is = false, why = '';
  try { if (H.SRC.split(from).length !== 2) throw new Error('anchor'); fs.writeFileSync(f, H.SRC.replace(from, () => to)); is = !!red(f, H.SRC.replace(from, () => to)); } catch (e) { why = String(e && e.message); } finally { try { fs.unlinkSync(f); } catch (e) {} }
  T('[M] ' + name + ' -> red', is, why);
}
vmut('the wrapped line not used by the job', 'settleLine = topCurve.wrap(pointsPlan, TOP_CURVE.cfg);', 'settleLine = pointsPlan.settleLine;', (f, s) => wireOff(s).length && lateOff(f) !== '[-20,-14]' && J(R3.map(three(ENV, f).pts)) === J([9020, 8700, 9480]) && lone(ENV, f).pts(W) === lone(OFFENV).pts(W));
vmut('lateShadow not a versus line (a late result pays back another number than the settle took)', 'return settleLine(cur, rs, r.rank | 0, n, versusLine({', 'return settleLine(cur, rs, r.rank | 0, n, ({', (f) => lateOff(f) === '[-20,-20]');
vmut('the lone-1V1 payment on the module\'s own line', 'const sl = settleLine(cur, (plan && plan[sid]) || null, 1, 2,', 'const sl = pointsPlan.settleLine(cur, (plan && plan[sid]) || null, 1, 2,', (f, s) => wireOff(s).length && lone(ENV, f).pts(W) === lone(OFFENV).pts(W));
vmut('the grace of the week by the share on the curve (33 -> 61)', 'absentGraceSaves(cur, fineL, absentGraceFine(fineL, share0))', 'absentGraceSaves(cur, fineL, gFine)', (f) => /^\[\[28,28,1\],\[33,0,0\],/.test(absences(ENV, f)));
vmut('a mate listed by his gain on the curve only (the one at 9980 drops out, the grace moves)', 'if (gain0 > 0) g.push(', 'if (gain > 0) g.push(', (f) => gainsOf(f) !== gainsOf(H.VALIDATE) && absences(ENV, f, true) !== absences(ENV, null, true));
vmut('the share without the curve kept for the give-back', 'const gain0 = was - (topCurve.plainNv(l) - (r.lp | 0)), gain = Math.min(gain0, (moved[r.steamID] | 0) - (l.nv - (r.lp | 0)));', 'const gain0 = was - (topCurve.plainNv(l) - (r.lp | 0)), gain = gain0;', (f) => gainsOf(f) !== gainsOf(H.VALIDATE));
vmut('the mate\'s move without the curve not kept', ' if (sl.was) lpPlain[r.id] = topCurve.plainNv(sl) - cur;', '', (f) => absences(ENV, f) !== absences(ENV));
vmut('no warning for numbers out of range', 'if (TOP_CURVE.bad) ghWarn(', 'if (false) ghWarn(', (f) => !/::warning::top curve/.test(three(envOf({ TOP_CURVE_TO: '99999' }), f).out));
console.log('=== ' + (failN === 0 ? 'PASS' : 'FAIL') + ' -- ' + failN + ' fail (top-curve) ===');
process.exit(failN === 0 ? 0 : 1);
