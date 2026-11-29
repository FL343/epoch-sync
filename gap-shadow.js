'use strict';
// ============================================================
// gap-shadow.js - O1122 shadow: the rating spread of a ranked versus table that has a diamond-and-up points line, pure
// ============================================================
// Why (the user, 2026-11-29, companion RELEASE_073_PLAN section 9.2): "the bigger the hidden-rating gap of a match, the
//   fewer points diamond and up should gain -- a ratio, not a cut". Today a table whose plan ratings spread more than
//   RS_THRESHOLD (400) is a mismatch and the strong side's win drops straight to its tier's rs (diamond 0.30, master 0.15,
//   grandmaster 0); under 400 the win is full. The planned rule replaces that one cut with a slope down to the same floor.
//   Where the slope reaches its floor decides whether the top climbs slower or faster than today, and that depends on how
//   the spreads of these tables fall (0-200 / 200-400 / 400-800 / 800 and up) -- a number nobody has measured.
// So the job logs, per such table, the raw numbers a later look needs to try any slope offline: every row of the plan (seat,
//   kind, plan rating, points, place) and for each diamond-and-up points line the delta it settled with, the same line with
//   no strong-side cut (the table read as no mismatch) and with the cut (the table read as a mismatch), his catch-up and
//   his deserved points. Nothing here moves a point: points-plan.js is untouched (RULES_VER stays 3) and the settle never
//   reads what this returns. GAP_SHADOW=off switches the call off (validate.js).
// The two readings come from the official planner itself (no formula is copied here): every plan rating of the table is
//   multiplied by k -- every side of the table (a unit's or a team's average above / under / at the mean) stays the same,
//   only the spread moves. k = 0: no spread, no mismatch (the no-cut reading); k = the least whole number that takes the
//   spread over the threshold: the mismatch reading (k = 1 when the table already is one). Deserved points are taken off
//   both readings so the catch-up never adds in them; the line's own catch-up is logged apart.
// Self-check: the reading the current rule picks (the mismatch one over the threshold, the no-cut one at or under it) must
//   give the line's delta less its catch-up. A team table with a convicted absent seat is not checked (Q167: the strong
//   team's win can read the absent seat's rating, which the no-cut reading drops by design).
// Pure: no clock, no I/O, no environment. test/gap-shadow.js.
// ============================================================
const P = require('./points-plan.js');

const GAP_FLOOR = 4000;   // diamond and up: the lines the planned rule is for (points-plan.js CATCH_FLOOR, the same line)

// the plan rows with every rating multiplied by k and no deserved points (the shadow's readings never add a catch-up)
function scaledRows(rows, k) {
  return (rows || []).map((r) => { const o = Object.assign({}, r, { mmr: (r.mmr | 0) * k }); delete o.des; return o; });
}
// the delta a plan gives one row, or the plain delta at his own place when no plan applies (points-plan.js settleLine's d0)
function deltaOf(plan, row, pc) {
  const pr = plan && plan[row.steamID];
  return pr ? (pr.adjDelta | 0) : P.lpDelta(row.lp | 0, row.rank | 0, pc);
}
// the side the mismatch reading put a row on (its labels: points-plan.js whyOf): S strong, W weak, M neither
function sideOf(pr) {
  const w = (pr && pr.why) || [];
  if (w.indexOf('expected') >= 0 || w.indexOf('upset_loss') >= 0) return 'S';
  if (w.indexOf('upset') >= 0 || w.indexOf('mismatch') >= 0) return 'W';
  return 'M';
}
function spreadOf(xs) { return xs.length ? Math.max.apply(null, xs) - Math.min.apply(null, xs) : 0; }

// inp: { planIn: the plan rows the settle passed (guests included), matchType, team: the team argument of matchPlan
//   ({ scores, leaverSeats, winTeam, absent, finished }), rsPlan: the plan the settle reads, kinds: { [steamID]: 'L' a
//   points line of this settle with a points row before it / 'g' guest / 'q' a seat that writes no points / 'z' seeded by
//   this settle / 'x' rated against, never rated (Q227) / 'o' settles on its own plan (Q264) } }
// -> null (no diamond-and-up points line at this table) or { spread, thr, k, rows, lines, diffs }:
//   rows: every row of the table in the plan's order ({ seat, kind, mmr, lp, rank, steamID } -- the team's absent 'A' and
//   finished 'F' rows carry no steamID); lines: per diamond-and-up 'L' row { steamID, seat, side, won, adj (his delta less
//   his catch-up), noCut, cut, cu (his catch-up), desGap (deserved points over his points, 0 = none), checked, ok }.
function shadowOf(inp) {
  const planIn = inp.planIn || [], mt = inp.matchType, kinds = inp.kinds || {}, team = inp.team || {};
  const isTeam = P.isTeamMt(mt);
  const floor = Number.isFinite(inp.floor) ? inp.floor : GAP_FLOOR;   // (a test reads every line with floor 0; the job passes none)
  const cand = planIn.filter((r) => kinds[r.steamID] === 'L' && (r.lp | 0) >= floor);
  if (!cand.length) return null;
  const thr = Number(P.RS_THRESHOLD);
  // the ratings the rule reads for the spread: the FFA plan's rows; a team plan's rows + the seats that finished (Q183)
  const finished = isTeam ? (team.finished || []) : [];
  const spread = spreadOf(planIn.concat(finished).map((r) => r.mmr | 0));
  const k = spread > 0 ? Math.floor(thr / spread) + 1 : 0;
  const pc = planIn.length;
  const teamAt = (kk) => (isTeam ? Object.assign({}, team, { absent: scaledRows(team.absent, kk), finished: scaledRows(team.finished, kk) }) : team);
  const planNo = P.matchPlan(scaledRows(planIn, 0), mt, teamAt(0));
  const planCut = k > 0 ? P.matchPlan(scaledRows(planIn, k), mt, teamAt(k)) : planNo;
  const absentHere = isTeam && (team.absent || []).length > 0;
  const lines = [];
  for (const r of cand) {
    const pr = inp.rsPlan && inp.rsPlan[r.steamID];
    const cu = (pr && pr.catchUp) | 0;
    const adj = deltaOf(inp.rsPlan, r, pc) - cu;
    const noCut = deltaOf(planNo, r, pc), cut = deltaOf(planCut, r, pc);
    const won = pr ? !!pr.won : ((r.rank | 0) <= (pc + 1) / 2);
    const side = k > 0 ? sideOf(planCut && planCut[r.steamID]) : 'M';
    const checked = !absentHere;
    const ok = !checked || adj === (spread > thr ? cut : noCut);
    lines.push({ steamID: r.steamID, seat: r.seat | 0, side, won, adj, noCut, cut, cu, desGap: Math.max(0, (r.des | 0) - (r.lp | 0)), checked, ok });
  }
  const rows = planIn.map((r) => ({ seat: r.seat | 0, kind: kinds[r.steamID] || '?', mmr: r.mmr | 0, lp: r.lp | 0, rank: r.rank | 0, steamID: r.steamID }))
    .concat((isTeam ? (team.absent || []) : []).map((a) => ({ seat: a.seat | 0, kind: 'A', mmr: a.mmr | 0, lp: a.lp | 0, rank: 0 })))
    .concat(finished.map((a) => ({ seat: a.seat | 0, kind: 'F', mmr: a.mmr | 0, lp: a.lp | 0, rank: 0 })));
  return { spread, thr, k, rows, lines, diffs: lines.filter((l) => !l.ok).length };
}

// one log line (after "gap-shadow <match>: "): id(steamID) -> the log's short id ('-' when none should be printed)
//   mt <hex> pc <n> spread <S> thr <T> k <k> | per row: s<seat>=<id>,<kind>,m<mmr>,p<lp>,r<rank>; a diamond-and-up line adds
//   ,<side><+ won|- lost>,a<adj>,n<noCut>,f<cut>,c<catch-up>,e<deserved over points>[,DIFF] -- rows separated by ' ; '
function lineOf(sh, matchType, id) {
  const byId = new Map(sh.lines.map((l) => [l.steamID, l]));
  const toks = sh.rows.map((r) => {
    const show = r.steamID != null && (r.kind === 'L' || r.kind === 'q' || r.kind === 'z' || r.kind === 'o' || r.kind === 'x');
    let t = 's' + r.seat + '=' + (show ? id(r.steamID) : '-') + ',' + r.kind + ',m' + r.mmr + ',p' + r.lp + ',r' + r.rank;
    const l = r.steamID != null && byId.get(r.steamID);
    if (l) t += ',' + l.side + (l.won ? '+' : '-') + ',a' + l.adj + ',n' + l.noCut + ',f' + l.cut + ',c' + l.cu + ',e' + l.desGap + (l.ok ? '' : ',DIFF');
    return t;
  });
  return 'mt 0x' + ((matchType >>> 0).toString(16)) + ' pc ' + sh.rows.filter((r) => r.kind !== 'A' && r.kind !== 'F').length
    + ' spread ' + sh.spread + ' thr ' + sh.thr + ' k ' + sh.k + ' | ' + toks.join(' ; ');
}

module.exports = { GAP_FLOOR, scaledRows, shadowOf, lineOf, spreadOf };
