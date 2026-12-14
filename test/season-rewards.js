'use strict';
// ============================================================
// season-rewards.js -- O1152 the season's reward table (points-plan.js SEASON_REWARDS; companion KNIFE_O1152_SEASON_PLAN 3.8)
// ============================================================
//   [1] shape: every season's rows frozen, a bit / a kind / items; 'matches' min > 0, 'tier' an LP_SEG index of gold and up,
//       'top' board 'versus' | 'endless' and n > 0
//   [2] the bits: inside grant_box's words (GRANT_WORDS x 32), in word 0 (never revoked), unique over every season, and none of the
//       bits already taken (the redeem catalog, the campaign's banner / title, the supporter pack's, the classic owners')
//   [3] the founding season (0) as agreed with the rewards route (2026-12-02): 8 banner (10 matches), 9..13 the tier avatars gold ..
//       grandmaster (a bit per tier, ascending), 14 the versus top 100, 15 the endless top 100; the item ids unique
//   [4] mutations: a bit on the supporter pack's, a duplicate bit, a bit in word 1, a tier under gold -> each caught by the checks
// Usage: node test/season-rewards.js
// ============================================================
const path = require('path');
const ROOT = path.join(__dirname, '..');
const PP = require(path.join(ROOT, 'points-plan.js'));
const V = require(path.join(ROOT, 'validate.js'));
const C = require(path.join(ROOT, 'campaign.js'));

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const J = JSON.stringify;

const TAKEN = new Set(Object.keys(V.REDEEM_CATALOG).map(Number).concat([C.BIT_BANNER, C.BIT_TITLE, V.SUPPORTER.GRANT_BIT, V.CLASSIC_OWNERS.BIT]));
// every problem of a reward table (an empty list = fine)
function problems(table) {
  const out = [], seen = new Map(), items = new Set();
  for (const s of Object.keys(table)) {
    const rows = table[s];
    if (!Array.isArray(rows) || !rows.length) { out.push('season ' + s + ': no rows'); continue; }
    for (const r of rows) {
      const at = 'season ' + s + ' bit ' + r.bit;
      if (!Number.isInteger(r.bit) || r.bit < 0 || r.bit >= 32 * V.GRANT_WORDS) out.push(at + ': outside grant_box');
      else if (r.bit >= 32) out.push(at + ': not in word 0 (a revocable word)');
      if (TAKEN.has(r.bit)) out.push(at + ': already taken');
      if (seen.has(r.bit)) out.push(at + ': also season ' + seen.get(r.bit)); else seen.set(r.bit, s);
      if (r.kind === 'matches') { if (!(r.min > 0)) out.push(at + ': matches without a min'); }
      else if (r.kind === 'tier') { if (!(Number.isInteger(r.tier) && r.tier >= 2 && r.tier < PP.LP_SEG.length)) out.push(at + ': tier not gold .. grandmaster'); }
      else if (r.kind === 'top') { if (!(r.board === 'versus' || r.board === 'endless') || !(r.n > 0)) out.push(at + ': top without a board / n'); }
      else out.push(at + ': unknown kind ' + r.kind);
      if (!Array.isArray(r.items) || !r.items.length) out.push(at + ': no items');
      for (const it of r.items || []) { if (items.has(it)) out.push(at + ': item ' + it + ' twice'); items.add(it); }
    }
    const tiers = rows.filter((r) => r.kind === 'tier');
    for (let i = 1; i < tiers.length; i++) if (!(tiers[i].tier > tiers[i - 1].tier && tiers[i].bit > tiers[i - 1].bit)) out.push('season ' + s + ': tier rows not ascending');
  }
  return out;
}

console.log('=== the season reward table (O1152) ===');
const R = PP.SEASON_REWARDS;
// [1] + [2]
T('[1] frozen: the table, every season, every row', Object.isFrozen(R) && Object.keys(R).every((s) => Object.isFrozen(R[s]) && R[s].every((r) => Object.isFrozen(r) && Object.isFrozen(r.items))));
T('[1] [2] no problem in the table (shape, bits inside word 0, unique, none taken: ' + J([...TAKEN].sort((a, b) => a - b)) + ')', problems(R).length === 0, J(problems(R)));
// [3]
{
  const s0 = R[0] || [];
  T('[3] season 0: bits 8..15 in order', J(s0.map((r) => r.bit)) === J([8, 9, 10, 11, 12, 13, 14, 15]), J(s0.map((r) => r.bit)));
  T('[3] season 0: 8 = 10 matches -> the banner', J(s0[0]) === J({ bit: 8, kind: 'matches', min: 10, items: ['sea0_banner'] }), J(s0[0]));
  T('[3] season 0: 9..13 = gold, platinum, diamond, master, grandmaster: the avatar and the tier title of that tier on one bit (the user 12-02 via the rewards route)', J(s0.slice(1, 6).map((r) => [r.kind, r.tier, r.items])) === J([['tier', 2, ['sea0_av_gold', 'sea0_ttl_gold']], ['tier', 3, ['sea0_av_plat', 'sea0_ttl_plat']], ['tier', 4, ['sea0_av_dia', 'sea0_ttl_dia']], ['tier', 5, ['sea0_av_master', 'sea0_ttl_master']], ['tier', 6, ['sea0_av_gm', 'sea0_ttl_gm']]]));
  T('[3] season 0: 14 = the versus top 100 (avatar + title), 15 = the endless top 100 (avatar + title)',
    J(s0.slice(6).map((r) => [r.kind, r.board, r.n, r.items])) === J([['top', 'versus', 100, ['sea0_top_av', 'sea0_top_title']], ['top', 'endless', 100, ['sea0_abyss_av', 'sea0_abyss_title']]]));
  T('[3] the tiers read LP_SEG: gold starts at 2000, grandmaster at 8000', PP.LP_SEG[2].min === 2000 && PP.LP_SEG[6].min === 8000);
}
// [4] mutations of the data: each must be caught
{
  const clone = () => JSON.parse(J(R));
  const mut = (label, f) => { const t = clone(); f(t); T('[4] mutation caught: ' + label, problems(t).length > 0, J(problems(t))); };
  mut('a bit on the supporter pack\'s (7)', (t) => { t[0][0].bit = V.SUPPORTER.GRANT_BIT; });
  mut('a bit on the campaign banner\'s', (t) => { t[0][0].bit = C.BIT_BANNER; });
  mut('a duplicate bit (two rows on 9)', (t) => { t[0][2].bit = 9; });
  mut('a bit in word 1 (40)', (t) => { t[0][7].bit = 40; });
  mut('a tier under gold (silver avatar)', (t) => { t[0][1].tier = 1; });
  mut('an item twice', (t) => { t[0][2].items = ['sea0_av_gold']; });
  mut('a title twice (the gold title on the platinum bit too)', (t) => { t[0][2].items = ['sea0_av_plat', 'sea0_ttl_gold']; });
  mut('a top on another board', (t) => { t[0][6].board = 'depth'; });
}

console.log(failN ? ('season-rewards: ' + failN + ' FAIL') : 'season-rewards: all ok');
process.exit(failN ? 1 : 0);
