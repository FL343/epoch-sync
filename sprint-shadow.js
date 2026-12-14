'use strict';
// ============================================================
// sprint-shadow.js - O1107 shadow: the new-player sprint of ranked versus, what it WOULD add -- pure, nothing applied
// ============================================================
// Why (cloud A98; the user, 2026-11-28, through the 0.7.2 coordinator: "a low placement but a high bonus is a better
//   experience", "no back pay", "the first 20 matches rush toward where the skill is"): 25.5 % of the players who first played
//   ranked after 11-19 placed in bronze (the design aimed at 10 %), and a bronze player climbs 15-18 points a match. The rule
//   the user chose (companion FU5 notes rank-top-a98.md section 7, the simulation rank-top-a98-sprint-sim.md; "then three times,
//   ship it and watch two weeks of real numbers"; before it is switched on he sees the simulation and the real numbers):
//     in a player's first SPRINT.GAMES ranked versus matches (his placement match included), a line whose delta before the
//     series clamp is a gain, while his points are under his target, gains (K - 1) x that delta more -- at most up to the target;
//     a loss is untouched; past the 20th match, or at the target, nothing.
//   The target: the lower of (T1) the placement of his displayed rating now (seedLp of mu - 3 sigma: it climbs on its own as
//   sigma shrinks, so alone it would turn the rule into "every win x K") and (T2) the placement of his mean skill read at the
//   design uncertainty (sigma 3.8) less SPRINT.MARGIN -- both on the STORED rating (mu, sigma), the pair the simulation ran on
//   and the one the repeat-group decay holds back (two new accounts trading wins gain nothing more). seedLp caps both at 3200.
// This file only computes; the job logs per line what K = SPRINT.K would add, so the real numbers of matches 5..20 (the
//   simulation saw at most 8) exist before the rule body (points-plan.js settleLine, RULES_VER 4) is switched on. Nothing here
//   moves a point. SPRINT_SHADOW=off switches the call off (validate.js).
// Pure: no clock, no I/O, no environment. test/sprint-shadow.js.
// ============================================================
const P = require('./points-plan.js');
const ts = require('./trueskill.js');

const SPRINT = { GAMES: 20, SIGMA: 3.8, MARGIN: 200, K: 3 };

// the two readings of his target and the target itself (the lower one, never under 0)
function targetOf(mu, sigma) {
  const t1 = P.seedLp(ts.displayRating(mu, sigma));
  const t2 = P.seedLp(ts.displayRating(mu, SPRINT.SIGMA)) - SPRINT.MARGIN;
  return { t1, t2, target: Math.max(0, Math.min(t1, t2)) };
}
// what the rule at K would add to one line: d0 = the line's delta before the series clamp, lp = his points before the match
function wouldAdd(d0, lp, target, K) {
  const k = Number.isFinite(K) ? K : SPRINT.K;
  if (!((d0 | 0) > 0) || (lp | 0) >= (target | 0) || !(k > 1)) return 0;
  return Math.min(Math.round((k - 1) * (d0 | 0)), (target | 0) - (lp | 0));
}
// one line of a ranked versus settle -> null (not in the sprint: his ranked matches before this one at or past SPRINT.GAMES)
//   or { game: this match's number in his ranked career (1-based), t1, t2, target, under, add }
//   gamesBefore = his ranked matches before this one, mu / sigma = his stored rating before it, lp = his points before it
function lineOf(gamesBefore, mu, sigma, lp, d0, K) {
  const g = Math.max(0, gamesBefore | 0);
  if (g >= SPRINT.GAMES) return null;
  const t = targetOf(mu, sigma);
  return { game: g + 1, t1: t.t1, t2: t.t2, target: t.target, under: (lp | 0) < t.target, add: wouldAdd(d0, lp, t.target, K) };
}

module.exports = { SPRINT, targetOf, wouldAdd, lineOf };
