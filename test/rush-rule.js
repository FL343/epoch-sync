'use strict';
// O1152 the season's closing rush (points-plan.js rushOf / rushLine / rushTrim; matchPlan's 4th argument, settleLine mode.rush,
// endlessSettleLv8's 8th): in the last days of a season every ranked versus line and every version 9 endless line moves x rush
// (the job's season clock and its rules-cfg RUSH_X; 1 = off), except the line of a diamond-and-up player on the strong side of a
// mismatch who is not catching up (held: his line of rush 1); a strong-side player catching up doubles, his gain up to his
// deserved points; a doubled line never ends in another tier than its line of rush 1 (one point under the next line / on its own).
//   [1] off = before: a fixed-seed table of matches (FFA, a party pair, a trio, 2V2 / 3V3, a turned brawl, a couch pair, every
//       mode) -- matchPlan with rush omitted / 1 / 0.5 / NaN and settleLine with mode.rush the same: deep-equal to the call
//       without it; endlessSettleLv8 the same (the golden cases chain that to RULES_VER 3)
//   [2] the band walk: every start 260 under to 260 over every tier line, a spread of plan deltas both signs, won / not, every
//       shape (plain, PROTECTED, seeded, placing, conv, a team floor), rush 1.5 and 2 -> the line ends in the tier of its line of
//       rush 1, with the same series outcome (promoted / dropped / neither), never a smaller move than rush 1; the result says
//       rush, and rushTrim exactly when the trim moved it
//   [2b] the new-player sprint (SPRINT_X 0.2) and the rush on together: the same walk, the sprint's extra inside its own bound
//   [3] who doubles (random tables, rush 2): a row on the strong side (why 'expected' / 'upset_loss') at diamond and up whose
//       deserved points are not over his points = his line of rush 1, why 'rush_held', no rush on the row; the same row catching
//       up doubles, a gain never over max(des - points, its rush-1 line); every other row doubles (rush 2 on the row, d1 = its
//       rush-1 delta, why 'rush'); a `still` row never; a doubled row never moves less than its rush-1 line
//   [4] a turned brawl (O1094): every line inside CONV_MIN .. CONV_MAX at rush 2 (the bounds do not double), the floor row doubles
//   [5] endless (version 9): rush 2 -> the delta at most 2 x SWING_CAP, the tier of the rush-1 line, never a smaller move; the
//       protection and the gate as at rush 1
//   [M] mutations of points-plan.js, each must turn its check red
const fs = require('fs'), os = require('os'), path = require('path');
const H = require('./lib/settle-stub.js');
const PP0 = require(path.join(H.ROOT, 'points-plan.js'));

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };
const J = JSON.stringify;
const SEG = PP0.LP_SEG, TOP = SEG.length - 1;
const tierOf = (PP, x) => PP.lpTierIdx(Math.max(0, Math.min(PP.LP_MAX, x)));
const seriesOf = (PP, cur, l) => { const a = tierOf(PP, cur), b = tierOf(PP, l.nv); return b > a ? 'up' : b < a ? 'down' : '-'; };

// a fixed-seed table of matches (every plan shape the job settles)
function tables(n, seed0) {
  let seed = seed0 >>> 0;
  const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 1) / 0x7fffffff; };
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const out = [];
  const shapes = [
    { mt: 2, pc: [2, 6] }, { mt: 2 | (1 << 4), pc: [4, 6] }, { mt: 2 | (1 << 8), pc: [5, 6] }, { mt: 2 | (1 << 17), pc: [4, 6] },
    { mt: 4, pc: [4, 4] }, { mt: 6, pc: [4, 4] }, { mt: 9, pc: [6, 6] }, { mt: 6, pc: [4, 4], conv: true }, { mt: 9, pc: [6, 6], conv: true },
  ];
  for (let i = 0; i < n; i++) {
    const sh = shapes[i % shapes.length], pc = ri(sh.pc[0], sh.pc[1]);
    const near = rnd() < 0.5;   // points near a tier line
    const parts = [];
    for (let s = 0; s < pc; s++) {
      const lp = near ? Math.max(0, Math.min(9999, SEG[ri(1, TOP)].min + ri(-200, 200))) : ri(0, 9999);
      parts.push({ steamID: 'p' + s, seat: s, mmr: ri(700, 3300), rank: s + 1, lp, des: rnd() < 0.4 ? ri(3500, 9999) : 0 });
    }
    for (let k = pc - 1; k > 0; k--) { const j = ri(0, k); const t = parts[k].rank; parts[k].rank = parts[j].rank; parts[j].rank = t; }
    const team = PP0.isTeamMt(sh.mt) ? { scores: parts.map(() => ri(0, 5000)), leaverSeats: [], winTeam: rnd() < 0.5 ? null : ri(0, 1) } : undefined;
    if (sh.conv) Object.assign(team, { conv: { mask: 1 << ri(0, pc - 1), floor: rnd() < 0.8 } });
    out.push({ mt: sh.mt, pc, parts, team, mode: (p) => ({ topSoft: true, seeded: (p.rank + i) % 17 === 0, placing: (p.rank + i) % 11 === 0 }) });
  }
  return out;
}
const TABS = tables(6000, 0x1152);

// ---- [1] off = before ----
function offSame(PP) {
  let bad = '';
  for (const t of TABS) {
    const a = PP.matchPlan(t.parts, t.mt, t.team);
    for (const r of [1, 0.5, NaN, undefined, -3]) {
      const b = PP.matchPlan(t.parts, t.mt, t.team, r);
      if (J(a) !== J(b)) { bad = 'plan mt ' + t.mt + ' rush ' + r; break; }
      if (/"rush|"d1"|rush_held/.test(J(b))) { bad = 'a rush trace at rush ' + r + ': ' + J(b).slice(0, 200); break; }
      for (const p of t.parts) {
        const la = PP.settleLine(p.lp, a && a[p.steamID], p.rank, t.pc, t.mode(p)), lb = PP.settleLine(p.lp, b && b[p.steamID], p.rank, t.pc, Object.assign({ rush: r }, t.mode(p)));
        if (J(la) !== J(lb)) { bad = 'line ' + J(la) + ' / ' + J(lb); break; }
        if ('rush' in lb || 'rushTrim' in lb) { bad = 'a rush trace on the line ' + J(lb); break; }
      }
      if (bad) break;
    }
    if (bad) break;
  }
  for (let lp = 0; lp <= 9999 && !bad; lp += 11) for (const isPass of [true, false]) {
    const a = PP.endlessSettleLv8(lp, isPass, 1500, [2, 6, 10, 15, 24, 35, 42], 1, 'solo', 20);
    for (const r of [1, undefined, 0]) { const b = PP.endlessSettleLv8(lp, isPass, 1500, [2, 6, 10, 15, 24, 35, 42], 1, 'solo', 20, r); if (J(a) !== J(b) || /"rush|"d1"/.test(J(b))) { bad = 'endless ' + lp; break; } }
  }
  return bad;
}
T('[1] off = before: matchPlan / settleLine / endlessSettleLv8 with rush omitted, 1, 0.5, NaN, -3 deep-equal, and no rush trace anywhere (no rush / d1 / rush_held / rushTrim; the golden cases pin the numbers: test/points-plan-fixtures.js) (' + TABS.length + ' tables, every plan shape)', offSame(PP0) === '', offSame(PP0));

// ---- [2] the band walk ----
function bandWalk(PP) {
  const bads = [];
  let n = 0;
  const shapes = [
    (d, won) => ({ adjDelta: d, flag: 0, won, normalDelta: d }),
    (d, won) => ({ adjDelta: d, flag: d < 0 ? 2 : 0, won, normalDelta: d }),
    (d, won) => ({ adjDelta: d, flag: 0, won, normalDelta: d, conv: true }),
    (d, won) => ({ adjDelta: Math.max(-10, Math.min(30, d)), flag: 0, won, normalDelta: d, conv: true, floor: { adjDelta: d + 3, flag: 0, won: true, normalDelta: d + 3, conv: true } }),
  ];
  const modes = [{ topSoft: true }, { topSoft: true, seeded: true }, { topSoft: true, placing: true }, {}];
  for (let k = 1; k <= TOP; k++) for (let cur = Math.max(0, SEG[k].min - 260); cur <= Math.min(9999, SEG[k].min + 260); cur += 3) {
    for (const d1 of [-50, -37, -22, -9, -1, 1, 6, 14, 27, 33, 45, 50]) for (const won of [true, false]) for (const mk of shapes) for (const md of modes) for (const r of [1.5, 2]) {
      const row1 = mk(d1, won), d2 = Math.round(row1.adjDelta * r);
      const row2 = Object.assign({}, row1, { adjDelta: d2, rush: r, d1: row1.adjDelta });
      if (row1.floor) row2.floor = Object.assign({}, row1.floor, { adjDelta: Math.round(row1.floor.adjDelta * r), rush: r, d1: row1.floor.adjDelta });
      const l1 = PP.settleLine(cur, row1, 0, 0, md), l2 = PP.settleLine(cur, row2, 0, 0, md);
      n++;
      const why = [];
      if (tierOf(PP, l2.nv) !== tierOf(PP, l1.nv)) why.push('tier');
      if (seriesOf(PP, cur, l2) !== seriesOf(PP, cur, l1)) why.push('series');
      if ((l1.d > 0 && l2.d < l1.d) || (l1.d < 0 && l2.d > l1.d)) why.push('smaller');
      if (l2.rush !== r) why.push('no rush on the line');
      if (why.length && bads.length < 6) bads.push(why.join('+') + ' cur ' + cur + ' d1 ' + d1 + ' won ' + won + ' ' + J(md) + ' ' + J(l1) + ' / ' + J(l2));
    }
  }
  // the plain path (no plan row): lpDelta x rush
  for (let cur = 0; cur <= 9999; cur += 5) for (let pc = 2; pc <= 6; pc++) for (let rank = 1; rank <= pc; rank++) for (const md of modes) {
    const l1 = PP.settleLine(cur, null, rank, pc, md), l2 = PP.settleLine(cur, null, rank, pc, Object.assign({ rush: 2 }, md));
    n++;
    const why = [];
    if (tierOf(PP, l2.nv) !== tierOf(PP, l1.nv)) why.push('tier');
    if (seriesOf(PP, cur, l2) !== seriesOf(PP, cur, l1)) why.push('series');
    if ((l1.d > 0 && l2.d < l1.d) || (l1.d < 0 && l2.d > l1.d)) why.push('smaller');
    if (l2.rush !== 2) why.push('no rush on the line');
    if (!l2.rushTrim && l2.d0 !== Math.round(l1.d0 * 2)) why.push('not x2');
    if (why.length && bads.length < 6) bads.push('plain ' + why.join('+') + ' cur ' + cur + ' ' + J(l1) + ' / ' + J(l2));
  }
  return { n, bads };
}
{
  const w = bandWalk(PP0);
  T('[2] the band walk (' + w.n + ' lines): rush 1.5 / 2 ends in the tier of the rush-1 line, the same series outcome, never a smaller move; every doubled line says rush', !w.bads.length, w.bads.join(' | '));
  const trims = [[8030, -20, false], [470, 70, true], [4150, -80, false]].map(([cur, d, won]) => PP0.settleLine(cur, { adjDelta: Math.round(d * 2), flag: 0, won, rush: 2, d1: d }, 0, 0, { topSoft: true }));
  T('[2] rushTrim marks a trimmed line: a grandmaster at 8030 losing 20 x 2 stops at 8000 (rush 1 stays in the tier; no landing at 7850) / bronze 470 (outside the band) with a line of +70 x 2 stops at 599 / diamond 4150 (outside the band) with a line of -80 x 2 stops at 4000',
    trims[0].nv === 8000 && trims[0].rushTrim === true && trims[1].nv === 599 && trims[1].rushTrim === true && trims[2].nv === 4000 && trims[2].rushTrim === true, J(trims));
}
// ---- [2b] the new-player sprint and the rush both on (SPRINT_X 0.2 = K 3, rush 2: both knobs can be live together) ----
function sprintWalk(PP) {
  const bads = []; let n = 0;
  PP.configure({ SPRINT_X: 0.2 });
  try {
    for (let k = 1; k <= TOP; k++) for (let cur = Math.max(0, SEG[k].min - 260); cur <= Math.min(3200, SEG[k].min + 130); cur += 3) {
      for (const d1 of [1, 6, 14, 27, 45, 50, -9, -22]) for (const target of [0, 900, 2000, 3200]) for (const md of [{ topSoft: true }, { topSoft: true, placing: true }]) {
        const won = d1 > 0;
        const row1 = { adjDelta: d1, flag: 0, won, normalDelta: d1 }, row2 = { adjDelta: 2 * d1, flag: 0, won, normalDelta: 2 * d1, rush: 2, d1 };
        const m = Object.assign({ sprint: target }, md);
        const l1 = PP.settleLine(cur, row1, 0, 0, m), l2 = PP.settleLine(cur, row2, 0, 0, m);
        n++;
        const why = [];
        if (tierOf(PP, l2.nv) !== tierOf(PP, l1.nv)) why.push('tier');
        if (seriesOf(PP, cur, l2) !== seriesOf(PP, cur, l1)) why.push('series');
        if ((l1.d > 0 && l2.d < l1.d) || (l1.d < 0 && l2.d > l1.d)) why.push('smaller');
        if ((l2.sprint | 0) > Math.max(0, Math.min(target - cur, 2 * (2 * d1)))) why.push('the sprint\'s extra over min(target - points, (K - 1) x the doubled gain)');   // (O1107's own bound: test/sprint-rule.js [1])
        if (why.length && bads.length < 6) bads.push(why.join('+') + ' cur ' + cur + ' d1 ' + d1 + ' target ' + target + ' ' + J(md) + ' ' + J(l1) + ' / ' + J(l2));
      }
    }
  } finally { PP.configure({}); }
  return { n, bads };
}
{
  const w = sprintWalk(PP0);
  T('[2b] the sprint (K 3) and the rush (x 2) on together (' + w.n + ' lines): the tier and the series of the rush-1 line, never a smaller move, the sprint extra inside its own bound', !w.bads.length, w.bads.join(' | '));
}

// ---- [3] who doubles ----
// the strong side, recomputed here (not read off the plan's labels: a strong unit at a middle place of an odd table has a zero
//   base and no label): a mismatch (spread over RS_THRESHOLD) and the player's unit over the table's mean -- a team code by
//   the team's average, a solo of a brawl by his own rating; null = a brawl with party bits (the units are the planner's)
function strongOf(PP, t, p) {
  const mmrs = t.parts.map((q) => q.mmr | 0), mis = Math.max.apply(null, mmrs) - Math.min.apply(null, mmrs) > PP.RS_THRESHOLD;
  const mean = mmrs.reduce((a, b) => a + b, 0) / mmrs.length;
  if (PP.isTeamMt(t.mt)) { const ts = PP.teamSizeOfMt(t.mt), tm = t.parts.filter((q) => PP.teamOfSeat(q.seat, ts) === PP.teamOfSeat(p.seat, ts)); return mis && tm.reduce((a, q) => a + (q.mmr | 0), 0) / tm.length > mean; }
  if (PP.premadeMaskOf(t.mt) || PP.premadeTrioAtOf(t.mt) || PP.guestSeatMaskOf(t.mt)) return null;
  return mis && (p.mmr | 0) > mean;
}
function whoDoubles(PP) {
  const bads = []; let n = 0, held = 0, catching = 0, doubled = 0;
  for (const t of TABS) {
    if (t.team && t.team.conv) continue;
    const p1 = PP.matchPlan(t.parts, t.mt, t.team), p2 = PP.matchPlan(t.parts, t.mt, t.team, 2);
    if (!p2) continue;
    for (const p of t.parts) {
      const a = p1[p.steamID], b = p2[p.steamID];
      if (!a || !b) continue;
      n++;
      const st = strongOf(PP, t, p), strong = st != null ? st : (a.why.indexOf('expected') >= 0 || a.why.indexOf('upset_loss') >= 0);
      const ch = (p.des | 0) > (p.lp | 0);
      const err = [];
      if (a.still) { if (b.rush || J(a) !== J(b)) err.push('still doubled'); }
      else if (b.why.indexOf('rush_held') >= 0) {
        held++;
        const a2 = Object.assign({}, a, { why: a.why.concat(['rush_held']) });
        if (J(a2) !== J(b)) err.push('held row not its rush-1 row');
        if (!(p.lp >= 4000 && !ch && st !== false)) err.push('held but not a strong diamond-and-up player who is not catching up');
      } else {
        doubled++;
        if (st === true && p.lp >= 4000 && !ch) err.push('a strong diamond-and-up player not catching up doubled');
        if (b.rush !== 2 || b.d1 !== a.adjDelta || b.why.indexOf('rush') < 0) err.push('not marked doubled');
        if ((a.adjDelta > 0 && b.adjDelta < a.adjDelta) || (a.adjDelta < 0 && b.adjDelta > a.adjDelta)) err.push('smaller');
        if (strong && p.lp >= 4000 && ch) { catching++; if (b.adjDelta > 0 && b.adjDelta > Math.max(p.des - p.lp, a.adjDelta)) err.push('over the deserved points'); }
        else if (!strong && a.adjDelta !== 0 && Math.abs(b.adjDelta - 2 * a.adjDelta) > 1) err.push('not x2');
      }
      if (err.length && bads.length < 6) bads.push(err.join('+') + ' ' + J(p) + ' ' + J(a) + ' / ' + J(b));
    }
  }
  return { n, held, catching, doubled, bads };
}
{
  const w = whoDoubles(PP0);
  T('[3] who doubles (' + w.n + ' rows: ' + w.held + ' held, ' + w.catching + ' catching up, ' + w.doubled + ' doubled): the strong side at diamond and up not catching up = his rush-1 row + \'rush_held\'; catching up doubles up to his deserved points; every other row x 2 (d1, \'rush\'); a still row never',
    !w.bads.length && w.held > 50 && w.catching > 20 && w.doubled > 1000, w.bads.join(' | '));
}

// ---- [4] a turned brawl ----
{
  let bad = '', rows = 0, floors = 0;
  for (const t of TABS) {
    if (!(t.team && t.team.conv)) continue;
    const p2 = PP0.matchPlan(t.parts, t.mt, t.team, 2), p1 = PP0.matchPlan(t.parts, t.mt, t.team);
    if (!p2) continue;
    for (const p of t.parts) {
      const b = p2[p.steamID], a = p1[p.steamID];
      rows++;
      if (b.adjDelta < PP0.CONV_MIN || b.adjDelta > PP0.CONV_MAX) { bad = 'out of the bounds ' + J(b); break; }
      if (b.floor) { floors++; if (a.floor.adjDelta !== 0 && !b.floor.rush && a.floor.why.indexOf('expected') < 0) { bad = 'floor not doubled ' + J(b.floor); break; } }
    }
    if (bad) break;
  }
  T('[4] a turned brawl at rush 2: every line inside CONV_MIN .. CONV_MAX (' + rows + ' rows), the floor rows double (' + floors + ')', !bad && rows > 100 && floors > 20, bad);
}

// ---- [5] endless (version 9) ----
function endlessWalk(PP) {
  const bads = []; let n = 0;
  const pass = [2, 6, 10, 15, 24, 35, 42];
  for (let lp = 0; lp <= 9999; lp += 3) for (const isPass of [true, false]) for (const lm of [300, 1500, 3500, 4300]) {
    const a = PP.endlessSettleLv8(lp, isPass, lm, pass, 2, 'solo', 25), b = PP.endlessSettleLv8(lp, isPass, lm, pass, 2, 'solo', 25, 2);
    n++;
    const err = [];
    if (Math.abs(b.d0) > 2 * PP.ELP.SWING_CAP) err.push('over the doubled cap');
    if (tierOf(PP, b.nv) !== tierOf(PP, a.nv)) err.push('tier');
    if ((a.d > 0 && b.d < a.d) || (a.d < 0 && b.d > a.d)) err.push('smaller');
    if (a.protect !== b.protect && !(b.protect && !a.protect)) err.push('protection');
    if (err.length && bads.length < 6) bads.push(err.join('+') + ' lp ' + lp + ' ' + isPass + ' ' + lm + ' ' + J(a) + ' / ' + J(b));
  }
  return { n, bads };
}
{
  const w = endlessWalk(PP0);
  T('[5] endless version 9 (' + w.n + ' lines): rush 2 at most 2 x SWING_CAP, the tier of its rush-1 line, never a smaller move, the protection as at rush 1', !w.bads.length, w.bads.join(' | '));
  const big = PP0.endlessDeltaLv8(2100, true, 4300, [2, 6, 10, 15, 24, 35, 42], 2, 'solo', 25, 2), one = PP0.endlessDeltaLv8(2100, true, 4300, [2, 6, 10, 15, 24, 35, 42], 2, 'solo', 25);
  T('[5] the delta doubles before the swing cap (a capped rush-1 delta goes past 119) and carries d1 / rush', one.d === PP0.ELP.SWING_CAP ? big.d > PP0.ELP.SWING_CAP && big.d1 === one.d && big.rush === 2 : big.d1 === one.d && big.rush === 2, J([one.d, big.d, big.d1]));
}

// ---- [M] mutations ----
function ppMutant(good, badS) {
  const src = fs.readFileSync(path.join(H.ROOT, 'points-plan.js'), 'utf8');
  if (src.indexOf(good) < 0) throw new Error('mutation anchor missing: ' + good.slice(0, 80));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rush-rule-mut-'));
  const p = path.join(dir, 'points-plan.js'); fs.writeFileSync(p, src.split(good).join(badS));
  try { return { mod: require(p), done: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} } }; }
  catch (e) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e2) {} throw e; }
}
const caught = (label, good, badS, redFn) => {
  let mu = null, red = false, why = '';
  try { mu = ppMutant(good, badS); red = !!redFn(mu.mod); } catch (e) { why = String(e && e.message); }
  finally { if (mu) mu.done(); }
  T('[M] mutation caught: ' + label, red, why);
};
caught('no trim (a doubled line crosses a tier line by itself)', '      if (t !== d0) { d0 = t; trimmed = true; }', '      if (false) { d0 = t; trimmed = true; }', (PP) => bandWalk(PP).bads.length > 0);
caught('the held rule off (the strong diamond side doubles too)', 'if (strong && lp >= CATCH_FLOOR && !catching) return', 'if (false) return', (PP) => whoDoubles(PP).bads.length > 0);
caught('the catching-up gain not held to the deserved points', 'if (strong && lp >= CATCH_FLOOR && d > 0) d = Math.max(d1, Math.min(d, (p.des | 0) - lp));', '', (PP) => whoDoubles(PP).bads.length > 0);
caught('the plain path not doubled', 'const dPlan = plan ? plan.adjDelta : rushMul(dPlan1, rPlain);', 'const dPlan = plan ? plan.adjDelta : dPlan1;', (PP) => bandWalk(PP).bads.length > 0);
caught('the brawl bounds doubled', '      const adj = Math.max(CONV_MIN, Math.min(CONV_MAX, raw));\n      const why = [\'team_drop\'].concat(b && b.why ? b.why : []);\n      if (!b && rr !== 1)', '      const adj = Math.max(CONV_MIN * rr, Math.min(CONV_MAX * rr, raw));\n      const why = [\'team_drop\'].concat(b && b.why ? b.why : []);\n      if (!b && rr !== 1)', (PP) => {
  for (const t of TABS) { if (!(t.team && t.team.conv)) continue; const p2 = PP.matchPlan(t.parts, t.mt, t.team, 2); if (p2) for (const k of Object.keys(p2)) if (p2[k].adjDelta > PP.CONV_MAX || p2[k].adjDelta < PP.CONV_MIN) return true; }
  return false;
});
caught('the endless cap not doubled', 'const d = capped(Math.round(raw * rr), Math.round(ELP.SWING_CAP * rr));', 'const d = capped(Math.round(raw * rr), ELP.SWING_CAP);', (PP) => {
  const big = PP.endlessDeltaLv8(2100, true, 4300, [2, 6, 10, 15, 24, 35, 42], 2, 'solo', 25, 2); return !(big.d > PP.ELP.SWING_CAP);
});
caught('rush 1 not off (a rush of 1 still marks the rows)', 'function rushOf(x) { const r = Number(x); return (r > 1) ? Math.min(RUSH_MAX, r) : 1; }', 'function rushOf(x) { const r = Number(x); return (r > 1) ? Math.min(RUSH_MAX, r) : 1.0000001; }', (PP) => offSame(PP) !== '');

console.log(failN ? ('rush-rule: ' + failN + ' FAIL') : 'rush-rule: all ok');
process.exit(failN ? 1 : 0);
