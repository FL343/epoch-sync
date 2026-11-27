'use strict';
// O785 / O786 (companion KNIFE_O785_LP_LANDING_PLAN sections 3 and 7, user calls 2026-11-09): a tier change sticks, and a new
//   season measures everybody with one ruler. A class lock over every tier, every landing and every call site, not a point fix:
//   [L1] every tier past bronze: min + PROMO_LAND and min - RELEG_LAND sit in no series band (a promotion does not land in the
//        new tier's relegation band, a demotion not in the lower tier's promotion band)
//   [L2] softResetLp over 0..LP_MAX: monotone non-decreasing, never raises; every landing past bronze is in a promotion band at
//        the line it is under minus RESET_UNDER (60), grandmaster with master (the reveal is at most diamond), bronze kept but
//        never above the silver landing
//   [L3] one ruler: with a previous season a player without a row lands at softResetLp(seedLp(display)); one whose last finish
//        equals that seed starts exactly there too; the preseason keeps the plain seed; every seasonSeedLp( call in validate.js
//        passes its three arguments
//   [L4] Monte Carlo on the real settleLine (fixed seed): an even-level player (top half half the time) in 2 / 4 / 6 seat FFA
//        and 2v2 team matches, 300 players x 400 matches each, from mid silver and from every season landing: promotions undone
//        within 3 matches <= 15 %, tier changes per 100 matches <= 3 (the old +10 / -15 landings: 87 %, 13-33)
//   [L5] O1093 (companion KNIFE_O1093 sections 2.3 / 3.2 / 7 T6; the user's calls of 2026-11-26 / 27): the soft top tier of a
//        versus line. [L1] holds for it with its own landings (into the top tier: the line + TOP_LAND, where no band is in
//        force; out of it: the line - RELEG_LAND, under master's promotion band). Monte Carlo on the real reducedStakesPlan +
//        settleLine (fixed seeds, several groups; 4-player brawls, a share of them mismatches with him on the strong side) for
//        two players at the edge of grandmaster: dropping is MORE likely than under the rules of before (the median stay in
//        the top tier is shorter), and the tier does not flicker (a promotion undone within 3 matches <= 20 %, tier changes
//        <= 4 per 100 matches).
//   [M]  mutations, each must turn its check red: the landings back to 10 / 15 -> [L1] [L4]; the old soft-reset table -> [L2];
//        the hasPrevSeason branch removed -> [L3]; the top tier's drop landing where the points fell / its landing back to
//        150 / its relegation series back -> [L5]
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'points-plan.js'), 'utf8');
const VSRC = fs.readFileSync(path.join(ROOT, 'validate.js'), 'utf8');
const PP = require(path.join(ROOT, 'points-plan.js'));

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };

function loadVariant(pairs) {
  let s = SRC;
  for (const [a, b] of pairs) { if (s.indexOf(a) < 0) throw new Error('mutation anchor missing: ' + a.slice(0, 80)); s = s.split(a).join(b); }
  const win = {}; new Function('window', s)(win); return win.POINTS_PLAN;
}
const RESET_UNDER = 60;

// [L1] soft = the versus reading (O1093: the top tier lands TOP_LAND over its line and has no relegation band); without it the
//   reading of before, which the endless settles keep
const SOFT = { topSoft: true };
function landingsOff(M, soft) {
  const off = [], o = soft ? SOFT : undefined, top = M.LP_SEG.length - 1;
  for (let i = 1; i < M.LP_SEG.length; i++) {
    const up = M.LP_SEG[i].min + ((soft && i === top) ? M.TOP_LAND : M.PROMO_LAND), down = M.LP_SEG[i].min - M.RELEG_LAND;
    if (M.boundaryOf(up, o) !== null) off.push('up into tier ' + i + ' lands ' + up + ' (' + M.boundaryOf(up, o) + ')');
    if (M.boundaryOf(down, o) !== null) off.push('down from tier ' + i + ' lands ' + down + ' (' + M.boundaryOf(down, o) + ')');
    // ... and the settle really lands there: the bottom of the promotion band with a top-half finish, the bottom of the tier
    //   with a last place (the top tier under soft: by its own points; elsewhere: the relegation series)
    const upNv = M.settleLine(M.LP_SEG[i].min - M.BOUNDARY_MARGIN, null, 1, 4, soft ? SOFT : false).nv;
    const downNv = M.settleLine(M.LP_SEG[i].min + 1, null, 4, 4, soft ? SOFT : false).nv;
    if (upNv !== up) off.push('a promotion into tier ' + i + ' lands ' + upNv + ', want ' + up);
    if (downNv !== down) off.push('a drop out of tier ' + i + ' lands ' + downNv + ', want ' + down);
  }
  return off;
}
// [L2]
function resetOff(M) {
  const off = [];
  let prev = -1;
  for (let lp = 0; lp <= M.LP_MAX; lp++) {
    const v = M.softResetLp(lp);
    if (v > lp) { off.push(lp + ' raised to ' + v); break; }
    if (v < prev) { off.push(lp + ' lands ' + v + ' under ' + (lp - 1) + ' -> ' + prev); break; }
    prev = v;
  }
  const S = M.LP_SEG, R = M.SOFT_RESET;
  for (let i = 1; i < S.length; i++) {
    const want = i === S.length - 1 ? S[i - 1].min - RESET_UNDER : S[i].min - RESET_UNDER;
    if ((R[i] | 0) !== want) off.push('tier ' + i + ' lands ' + R[i] + ', want ' + want);
    if (M.boundaryOf(R[i] | 0) !== 'promotion') off.push('tier ' + i + ' landing ' + R[i] + ' is not in a promotion band');
  }
  if (M.softResetLp(S[1].min - 1) > M.softResetLp(S[1].min)) off.push('the top of bronze lands above the silver landing');
  return off;
}
// [L3]
function rulerOff(M) {
  const off = [];
  for (let d = 800; d <= 2700; d += 5) {
    const fresh = M.seasonSeedLp(null, d, true);
    if (fresh !== M.softResetLp(M.seedLp(d))) { off.push('display ' + d + ': a player without a row lands ' + fresh + ', want ' + M.softResetLp(M.seedLp(d))); break; }
    if (M.seasonSeedLp(M.seedLp(d), d, true) !== fresh) { off.push('display ' + d + ': a last finish at the display seed starts elsewhere'); break; }
    if (M.seasonSeedLp(null, d, false) !== M.seedLp(d)) { off.push('display ' + d + ': the preseason does not keep the plain seed'); break; }
  }
  return off;
}
// the arguments of every seasonSeedLp( call in a source (the destructured import has no paren)
function callArgs(src, fn) {
  const out = [];
  const re = new RegExp('\\b' + fn + '\\(', 'g');
  let m;
  while ((m = re.exec(src))) {
    if (/function\s+$/.test(src.slice(Math.max(0, m.index - 12), m.index))) continue;   // the definition
    let depth = 0, args = 1, i = m.index + m[0].length, empty = true;
    for (; i < src.length; i++) {
      const ch = src[i];
      if (ch === '(' || ch === '[' || ch === '{') depth++;
      else if (ch === ')' || ch === ']' || ch === '}') { if (depth === 0) break; depth--; }
      else if (ch === ',' && depth === 0) args++;
      if (!/\s/.test(ch)) empty = false;
    }
    out.push({ at: src.slice(0, m.index).split('\n').length, args: empty ? 0 : args });
  }
  return out;
}
// [L4]
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function churn(M, kind, start, seed) {
  const r = rng(seed);
  const tier = (lp) => M.lpTierIdx(lp);
  let promos = 0, undone = 0, changes = 0, n = 0;
  for (let p = 0; p < 300; p++) {
    let lp = start, last = null;
    for (let i = 0; i < 400; i++) {
      const t0 = tier(lp);
      let sl;
      if (kind === 'team') {
        const won = r() < 0.5;
        const parts = [0, 1, 2, 3].map((s) => ({ steamID: 'p' + s, seat: s, mmr: 1500, lp }));
        const row = M.teamLpPlan(parts, 6, won ? [10, 10, 1, 1] : [1, 1, 10, 10], [], won ? 0 : 1, [], []).p0;
        sl = M.settleLine(lp, row, 1, 4, SOFT);   // O1093: a versus line
      } else {
        const pc = kind, half = Math.floor(pc / 2), odd = pc % 2;
        let rank = r() < 0.5 ? 1 + Math.floor(r() * (half + odd)) : half + odd + 1 + Math.floor(r() * half);
        rank = Math.min(rank, pc);
        sl = M.settleLine(lp, null, rank, pc, SOFT);   // O1093: a versus line
      }
      lp = sl.nv; n++;
      const t1 = tier(lp);
      if (t1 > t0) { promos++; changes++; last = i; }
      if (t1 < t0) { changes++; if (last != null && i - last <= 3) undone++; last = null; }
    }
  }
  return { undone: promos ? undone / promos : 0, per100: 100 * changes / n };
}
function churnOff(M) {
  const off = [], seen = [];
  const starts = [1300].concat(M.SOFT_RESET.slice(1, 6));
  let k = 0;
  for (const kind of [2, 4, 6, 'team']) for (const start of starts) {
    const c = churn(M, kind, start, 9001 + (k++) * 7919);
    seen.push(kind + '@' + start + ' ' + (100 * c.undone).toFixed(0) + '%/' + c.per100.toFixed(1));
    if (c.undone > 0.15 || c.per100 > 3) off.push(kind + ' seats from ' + start + ': undone ' + (100 * c.undone).toFixed(1) + ' %, ' + c.per100.toFixed(1) + ' changes / 100');
  }
  return { off, seen };
}

// [L5] the edge of the top tier. A player: m = the share of his matches that are mismatches with him on the strong side (the
//   real reducedStakesPlan row: his win cut to the tier's rs, his loss halved), top = how often he finishes in the top half
//   of a 4-player brawl. mode = the line's mode (SOFT = the versus rules; false = the rules of before: + PROMO_LAND and the
//   relegation series in the top tier).
const EDGE = [{ name: 'even (mismatches 0.6, top half 0.6)', m: 0.6, top: 0.6 }, { name: 'ahead (mismatches 0.9, top half 0.75)', m: 0.9, top: 0.75 }];
function topEdge(M, who, mode, seed, N) {
  const r = rng(seed), GM = M.LP_SEG[M.LP_SEG.length - 1].min;
  let lp = GM - 100, inTop = 0, changes = 0, promos = 0, undone = 0, last = null, stay = 0;
  const stays = [];
  for (let i = 0; i < N; i++) {
    const rank = r() < who.top ? 1 + Math.floor(r() * 2) : 3 + Math.floor(r() * 2);
    let row = null;
    if (r() < who.m) row = M.reducedStakesPlan([{ steamID: 'me', seat: 0, mmr: 2400, rank, lp }].concat([1, 2, 3].map((k) => ({ steamID: 'o' + k, seat: k, mmr: 1500, rank: ((rank - 1 + k) % 4) + 1, lp: 2500 }))), 2, 0, 0).me;
    const was = lp >= GM;
    lp = M.settleLine(lp, row, rank, 4, mode).nv;
    const is = lp >= GM;
    if (is) { inTop++; stay++; }
    if (!was && is) { promos++; changes++; last = i; }
    if (was && !is) { changes++; stays.push(stay); stay = 0; if (last != null && i - last <= 3) undone++; last = null; }
  }
  stays.sort((a, b) => a - b);
  return { share: inTop / N, per100: 100 * changes / N, undone: promos ? undone / promos : 0, median: stays.length ? stays[stays.length >> 1] : Infinity, promos };
}
function topEdgeOff(M) {
  const off = [], seen = [];
  for (const who of EDGE) for (const seed of [1093, 20261127, 7850]) {
    const now = topEdge(M, who, SOFT, seed, 12000), before = topEdge(M, who, false, seed, 12000);
    seen.push(who.name.split(' ')[0] + '#' + seed + ' ' + (100 * now.undone).toFixed(0) + '%/' + now.per100.toFixed(1) + '/stay ' + now.median + ' (before ' + before.median + ')');
    if (!(now.promos >= 20)) off.push(who.name + ' seed ' + seed + ': only ' + now.promos + ' promotions (the simulation does not reach the top tier)');
    if (now.undone > 0.20) off.push(who.name + ' seed ' + seed + ': ' + (100 * now.undone).toFixed(1) + ' % of promotions undone within 3 matches');
    if (now.per100 > 4) off.push(who.name + ' seed ' + seed + ': ' + now.per100.toFixed(1) + ' tier changes per 100 matches');
    if (!(now.median < before.median)) off.push(who.name + ' seed ' + seed + ': the median stay ' + now.median + ' is not shorter than before (' + before.median + ')');
  }
  return { off, seen };
}

console.log('=== O785 / O786 series landings and season start (PROMO_LAND ' + PP.PROMO_LAND + ', RELEG_LAND ' + PP.RELEG_LAND + ', SOFT_RESET ' + JSON.stringify(PP.SOFT_RESET) + ', LP_SEED ' + JSON.stringify(PP.LP_SEED) + ') ===');
const l1 = landingsOff(PP);
T('[L1] every promotion / demotion landing sits outside both series bands (the reading without topSoft: the endless settles)', !l1.length, l1.join('; '));
const l1s = landingsOff(PP, true);
T('[L1] ... and so does every landing of a versus line (topSoft: into the top tier the line + ' + PP.TOP_LAND + ', out of it the line - ' + PP.RELEG_LAND + ')', !l1s.length && PP.TOP_LAND === 20, l1s.join('; '));
const l2 = resetOff(PP);
T('[L2] the season reset is monotone, never raises, and lands every tier past bronze 60 under its line (grandmaster with master)', !l2.length, l2.join('; '));
const l3 = rulerOff(PP);
T('[L3] one ruler: with a previous season a player without a row lands like one whose finish was his display seed', !l3.length, l3.join('; '));
const calls = callArgs(VSRC, 'seasonSeedLp'), short = calls.filter((c) => c.args !== 3);
T('[L3] every seasonSeedLp( call in validate.js passes 3 arguments (' + calls.length + ' calls)', calls.length >= 3 && !short.length, short.map((c) => 'line ' + c.at + ': ' + c.args).join('; '));
const t0 = Date.now(), l4 = churnOff(PP);
T('[L4] even-level players: promotions undone within 3 matches <= 15 %, tier changes <= 3 per 100 (' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)', !l4.off.length, l4.off.join('; '));
console.log('        ' + l4.seen.join(' | '));
const t5 = Date.now(), l5 = topEdgeOff(PP);
T('[L5] the edge of the top tier, versus: a promotion undone within 3 matches <= 20 %, tier changes <= 4 per 100, the stay shorter than under the rules of before (' + ((Date.now() - t5) / 1000).toFixed(1) + ' s)', !l5.off.length, l5.off.join('; '));
console.log('        ' + l5.seen.join(' | '));

// [M]
const old = loadVariant([['const BOUNDARY_MARGIN = 120, PROMO_LAND = 150, RELEG_LAND = 150, TOP_LAND = 20;', 'const BOUNDARY_MARGIN = 120, PROMO_LAND = 10, RELEG_LAND = 15, TOP_LAND = 20;']]);
T('[M] the landings back to 10 / 15 turn [L1] red', landingsOff(old).length > 0 && landingsOff(old, true).length > 0);
const oc = churnOff(old);
T('[M] the landings back to 10 / 15 turn [L4] red (' + oc.seen[0] + ')', oc.off.length > 0);
const oldTable = loadVariant([['const SOFT_RESET = [540, 540, 1940, 2940, 3940, 5940, 5940];', 'const SOFT_RESET = [null, null, 1200, 2000, 3000, 4000, 5000];']]);
T('[M] the old soft-reset table turns [L2] red (' + resetOff(oldTable)[0] + ')', resetOff(oldTable).length > 0);
const twoRulers = loadVariant([['return hasPrevSeason === true ? softResetLp(seedLp(display)) : seedLp(display);', 'return seedLp(display);']]);
T('[M] the hasPrevSeason branch removed turns [L3] red', rulerOff(twoRulers).length > 0);
const shortSrc = VSRC.replace(', disp, seasonId >= 1);', ', disp);');
T('[M] a call site that drops the third argument turns [L3] red', shortSrc !== VSRC && callArgs(shortSrc, 'seasonSeedLp').some((c) => c.args !== 3));
// O1093 [L5]
const whereItFell = loadVariant([['else d = Math.min(d, LP_SEG[TOP_TIER].min - RELEG_LAND - cur);', 'else d = d + 0;']]);
{ const o = topEdgeOff(whereItFell); T('[M] the top tier\'s drop landing where the points fell (inside master\'s promotion band) turns [L1] and [L5] red (' + (o.off[0] || '') + ')', landingsOff(whereItFell, true).length > 0 && o.off.length > 0); }
const land150 = loadVariant([['const BOUNDARY_MARGIN = 120, PROMO_LAND = 150, RELEG_LAND = 150, TOP_LAND = 20;', 'const BOUNDARY_MARGIN = 120, PROMO_LAND = 150, RELEG_LAND = 150, TOP_LAND = 150;']]);
{ const o = topEdgeOff(land150); T('[M] the top tier\'s landing back to 150 over the line turns [L5] red: dropping is no more likely (' + (o.off[0] || '') + ')', o.off.length > 0); }
const seriesBack = loadVariant([["if (i > 0 && lp - LP_SEG[i].min <= BOUNDARY_MARGIN && !(i === TOP_TIER && opts && opts.topSoft)) return 'relegation';", "if (i > 0 && lp - LP_SEG[i].min <= BOUNDARY_MARGIN) return 'relegation';"]]);
{ const o = topEdgeOff(seriesBack); T('[M] the relegation series back in the top tier (a landing 20 over the line inside it) turns [L1] and [L5] red (' + (o.off[0] || '') + ')', landingsOff(seriesBack, true).length > 0 && o.off.length > 0); }

console.log(failN ? ('lp-landing: ' + failN + ' FAIL') : 'lp-landing: all ok');
process.exit(failN ? 1 : 0);
