'use strict';
// O1324 the top curve of the versus points: near the end of the scale a win is worth less and a loss costs a little less, so that
//   nobody climbs to 9999 and the first places are told apart by their play. Put AROUND points-plan.js settleLine for the season in
//   force; that file does not know it.
//   NOTE: the day the curve goes into points-plan.js itself (the next rules version), this file and its two lines in validate.js go out
//     in the same push -- with both in, a line would be bent twice.
//   The rule, for a versus line (mode.topSoft) of a player who stands at `cur` points before the match, cur >= from:
//     t = min(1, (cur - from) / (to - from));  a gain x (1 - t);  a loss x (1 - (1 - loss) * t);  rounded, never -0
//     highFrom / highLoss (optional, together): from highFrom points on a loss x highLoss instead -- it may be over 1. A PROTECTED
//     loss (flag 2) and a match that turned into a brawl take the smaller of the two factors: both have a promise of their own, and
//     neither is ever made larger.
//   The bent points then go through settleLine once more as a plan row, so the landing under the top tier, the hold of a protected
//   loss and the bounds are that file's own. The other team's floor of a turned brawl (O1094): each line is bent, then the higher
//   one is taken -- the order settleLine itself has.
//   The endless settles never come here (points-plan.js calls its own settleLine), nor does a line under `from`.
// The numbers: literal lines of validate.yml's run step (the recovery layers replay that step's env), read by parse() --
//   TOP_CURVE '1' = on, '0' / absent = off; TOP_CURVE_FROM / TOP_CURVE_TO whole points, 8000 <= from < to <= 9999; TOP_CURVE_LOSS over 0, up to 1
//   TOP_CURVE_HIGH_FROM (from..9999) / TOP_CURVE_HIGH_LOSS (over 0, up to 4): both or neither.
//   Off = wrap() hands back settleLine itself, the very function. Anything missing, malformed or out of range while on = off, and
//   `bad` says why (validate.js warns once a run).
const GAIN_END = 9999, LOSS_MAX = 4;

// the run step's env -> { cfg: { from, to, loss, highFrom, highLoss } | null, bad: '' | why it is off }
function parse(env, PP) {
  const get = (k) => String(env[k] == null ? '' : env[k]).trim(), off = (bad) => ({ cfg: null, bad });
  const sw = get('TOP_CURVE');
  if (sw === '' || sw === '0') return off('');
  if (sw !== '1') return off('TOP_CURVE is neither 0 nor 1');
  const num = (k) => (/^\d{1,4}(\.\d{1,3})?$/.test(get(k)) ? Number(get(k)) : NaN), whole = (k) => (Number.isInteger(num(k)) ? num(k) : NaN);
  const top = PP.LP_SEG[PP.LP_SEG.length - 1].min, from = whole('TOP_CURVE_FROM'), to = whole('TOP_CURVE_TO'), loss = num('TOP_CURVE_LOSS');
  if (!(from >= top && to > from && to <= GAIN_END)) return off('TOP_CURVE_FROM / TOP_CURVE_TO: not ' + top + ' <= from < to <= ' + GAIN_END);
  if (!(loss > 0 && loss <= 1)) return off('TOP_CURVE_LOSS: not over 0, up to 1');
  const cfg = { from, to, loss, highFrom: 0, highLoss: 0 };
  if (get('TOP_CURVE_HIGH_FROM') !== '' || get('TOP_CURVE_HIGH_LOSS') !== '') {
    cfg.highFrom = whole('TOP_CURVE_HIGH_FROM'); cfg.highLoss = num('TOP_CURVE_HIGH_LOSS');
    if (!(cfg.highFrom >= from && cfg.highFrom <= GAIN_END && cfg.highLoss > 0 && cfg.highLoss <= LOSS_MAX)) return off('TOP_CURVE_HIGH_FROM / TOP_CURVE_HIGH_LOSS: not both there, from..' + GAIN_END + ' and over 0, up to ' + LOSS_MAX);
  }
  return { cfg, bad: '' };
}

// the points d of one line of a player at cur (kept: a loss that takes the smaller of the two factors)
function bend(cfg, cur, d, kept) {
  if (cur < cfg.from || !d) return d;
  const t = Math.min(1, (cur - cfg.from) / (cfg.to - cfg.from));
  let k = d > 0 ? 1 - t : 1 - (1 - cfg.loss) * t;
  if (d < 0 && cfg.highFrom && cur >= cfg.highFrom) k = kept ? Math.min(k, cfg.highLoss) : cfg.highLoss;
  return Math.round(d * k) || 0;
}

// settleLine with the curve around it: the same arguments, the same result shape; a line the curve changed -- its points, or which of
//   the two lines of a turned brawl is his -- carries `was` = the very line settleLine gives without the curve
function wrap(PP, cfg) {
  const line = PP.settleLine;
  if (!cfg) return line;
  const one = (cur, plan, rank, pc, m, conv) => {   // one line, no floor
    const l = line(cur, plan, rank, pc, m), flag = plan ? plan.flag : 0, d0 = bend(cfg, cur | 0, l.d0, conv || flag === 2);
    if (d0 === l.d0) return l;
    const b = line(cur, { adjDelta: d0, flag, won: l.won, conv }, rank, pc, { topSoft: true, seeded: m.seeded, placing: m.placing });
    const out = Object.assign({}, l, b);
    if (!b.held) delete out.held;
    return out;
  };
  return function settleLineTop(cur, plan, rank, pc, mode) {
    const was = line(cur, plan, rank, pc, mode), m = (mode !== null && typeof mode === 'object') ? mode : {};
    if (!m.topSoft || (cur | 0) < cfg.from || (plan && plan.still)) return was;
    const conv = !!m.conv || !!(plan && plan.conv), floor = (conv && plan && plan.floor) || null;
    let out = one(cur, floor ? Object.assign({}, plan, { floor: null }) : plan, rank, pc, m, conv);
    if (floor) { const fl = one(cur, floor, rank, pc, Object.assign({}, m, { sprint: 0 }), true); if (fl.nv > out.nv) out = Object.assign({}, fl, { floor: true }); }
    // the same points by the other of the two lines is a change too (- 2 and a floor of - 1 are both - 1 at the top: a tie, his own line):
    //   who won and which row the receipt names go by the line
    return (out.d0 === was.d0 && out.d === was.d && !out.floor === !was.floor) ? was : Object.assign({}, out, { was });
  };
}

// the log's words for a line the curve moved ('' for any other)
function tag(l) { return !l.was ? '' : ' [TOP CURVE ' + (l.was.d0 >= 0 ? '+' : '') + l.was.d0 + ' -> ' + (l.d0 >= 0 ? '+' : '') + l.d0 + ']'; }
// the points a line leaves him at without the curve: the week's grace of an absent player goes where it went without it (validate.js
//   lateShadow, the conviction)
function plainNv(l) { return l.was ? l.was.nv : l.nv; }
// ... and for the run
function say(cfg) { return 'top curve: on from ' + cfg.from + ', no gain from ' + cfg.to + ' on, a loss x ' + cfg.loss + ' there' + (cfg.highFrom ? ', x ' + cfg.highLoss + ' from ' + cfg.highFrom : '') + ' (O1324)'; }

module.exports = { parse, bend, wrap, plainNv, tag, say };
