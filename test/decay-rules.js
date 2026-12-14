'use strict';
// O1152 segment C (2026-12-04): the inactivity decay's shared rules in points-plan.js -- the countdown tail on the two rows, the
// job's judgement of a day and the client's view of it (companion KNIFE_O1152_SEASON_PLAN sections 3.6 / 4.4; the user's numbers
// of 2026-12-01: the top 20, fewer than 3 ranked matches in 5 days, 50 a day, never out of the tier, not in a season's first 5
// days; the decay itself is the job's decay-shadow.js, on another branch).
//   [1] the tail: newest 3 minutes, newest first, 0-padded; a tail of another magic / version or a short one reads null
//   [2] the rating row: no tail = the ints of before (4, or 6 in the sprint); with a tail the sprint pair is there (0 / 0 outside
//       the sprint, read as no sprint) and the tail reads back; a decoder from before the tail reads the same numbers
//   [3] the endless points row: the longest row (every family's version 7 and 8 levels, a full ring) is 58 ints, 62 with the
//       tail (a Steam row holds 64); the tail leaves every other field as it was; a ring cut short reads no tail
//   [4] the judgement: closed / grace / rush / top / tier (diamond and up only, the user 12-04) / placing / met / floor / decay at their edges on the real season 1 dates
//       (first judged day 2027-01-05 12:00 UTC = 20:00 Beijing; the last before the rush 2027-01-25 12:00 UTC)
//   [5] never out of the tier: every points value 0..9999 -> the decay never takes it under its tier's line + 121, never into a
//       relegation band; FLOOR_OVER is BOUNDARY_MARGIN + 1
//   [6] a season of decay, day by day, for six play patterns (the player outcomes): no tier lost, the decay stops the day the
//       third match settles, nobody loses in the grace days or the rush, the most anyone loses is 50 a judged day
//   [7] the client's view agrees with the job: view.at = the first day decayJudgeOf takes points when no more matches come,
//       view.need = the matches short at view.next (500 random cases)
//   [M] mutations of points-plan.js (a temp copy): the grace gone / the floor gone / the rush gone / the window from now / the
//       rating row without the pair's place / the endless tail one int off -> red
// Usage: node test/decay-rules.js
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const PP_FILE = path.join(ROOT, 'points-plan.js');

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const J = JSON.stringify;

const DAY = 86400000;
const S1 = Date.UTC(2026, 11, 31, 12), C1 = Date.UTC(2027, 1, 2, 4);   // season 1: opens 2026-12-31 20:00 Beijing, closes 2027-02-02 12:00
const min = (ms) => Math.floor(ms / 60000);

function checks(P, tag) {
  const D = P.SEASON_RULES.DECAY, r = {};
  // [1]
  r.tail = J(P.decayTail([5, 0, -3, 9, 7, 2, NaN])) === J([0xF2 | (1 << 8), 9, 7, 5]) && J(P.decayTail([])) === J([0xF2 | (1 << 8), 0, 0, 0])
    && J(P.decayTailOf([0, 0xF2 | (1 << 8), 9, 0, 0], 1)) === J([9]) && P.decayTailOf([0xF2 | (2 << 8), 9, 7, 5], 0) === null
    && P.decayTailOf([0xF3 | (1 << 8), 9, 7, 5], 0) === null && P.decayTailOf([0xF2 | (1 << 8), 9, 7], 0) === null;
  // [2]
  const old = (det) => ({ rating: det[1] | 0, rulesVer: det[2] | 0, des: det.length >= 4 ? Math.max(0, det[3] | 0) : 0,
    sprint: det.length >= 6 ? Math.max(0, det[4] | 0) : 0, left: det.length >= 6 ? Math.max(0, det[5] | 0) : 0 });
  const R = P.RULES_VER, a = P.ratingDetails(1500, 0), b = P.ratingDetails(1500, 6200, 5100, 7), c = P.ratingDetails(1500, 6200, 0, 0, [29000002, 29000001]),
    d = P.ratingDetails(1500, 6200, 5100, 7, [29000003]), ca = P.ratingDetailsOf(c), da = P.ratingDetailsOf(d);
  r.rating = J(a) === J([0xCB, 1500, R, 0]) && J(b) === J([0xCB, 1500, R, 6200, 5100, 7]) && J(Object.keys(P.ratingDetailsOf(a))) === J(['rating', 'rulesVer', 'des', 'sprint', 'left']) && !('decay' in P.ratingDetailsOf(b))
    && c.length === 10 && J(c.slice(4, 6)) === J([0, 0]) && ca.sprint === 0 && ca.left === 0 && J(ca.decay) === J([29000002, 29000001])
    && J(d.slice(0, 6)) === J(b) && da.sprint === 5100 && da.left === 7 && J(da.decay) === J([29000003])
    && J(old(c)) === J({ rating: 1500, rulesVer: R, des: 6200, sprint: 0, left: 0 }) && J(old(d)) === J(old(b));
  // [3]
  const h = {}, lv = {}, lv8 = {};
  for (const f of P.ELP_FAMS) { h[f] = 1200; lv[f] = { L: 100000, Lm: 100000, s: 1, last: 0, run: 2 }; lv8[f] = { L: 100000, Lm: 100000, s: 1, last: 1, run: 3 }; }
  const ring = Array.from({ length: P.RECEIPT_CAP }, (_, i) => ({ mh: 1000 + i, delta: -5 + i, flags: 4 }));
  const row = { n: 9, tier: 4, placed: 1, h, lv, lv8 }, e0 = P.elpRowDetails(row, ring), e1 = P.elpRowDetails(Object.assign({ dk: [3, 1, 2, 4] }, row), ring);
  const o0 = P.elpRowOf(e0), o1 = P.elpRowOf(e1), strip = (o) => { const x = Object.assign({}, o); delete x.decay; return J(x); };
  const s0 = P.elpRowDetails({ n: 1, tier: 1, placed: 1, h: {} }, ring.slice(0, 2)), s1 = P.elpRowDetails({ n: 1, tier: 1, placed: 1, h: {}, dk: [77] }, ring.slice(0, 2));
  const cut = e1.slice(0, e1.length - 4 - 3);   // the tail and the last ring entry gone, the ring still says 8
  r.endless = e0.length === 58 && e1.length === 62 && J(e1.slice(0, 58)) === J(e0) && !('decay' in o0) && J(o1.decay) === J([4, 3, 2]) && strip(o1) === strip(o0)
    && J(P.elpRowOf(s1).decay) === J([77]) && strip(P.elpRowOf(s1)) === strip(P.elpRowOf(s0)) && !('decay' in P.elpRowOf(cut));
  // [4]
  const j = (now, mins, extra) => P.decayJudgeOf(Object.assign({ start: S1, close: C1, now, mins, lp: 7000, rank: 1, placed: true }, extra || {}));
  const d5 = S1 + 5 * DAY, d25 = S1 + 25 * DAY, d26 = S1 + 26 * DAY;
  const w = (k) => j(k, []).why;
  const rf = P.decayRushFrom(C1);   // 2027-01-26 04:00 UTC, inside day 25 (which began 2027-01-25 12:00 UTC)
  r.edges = w(S1 - 1) === 'closed' && w(C1) === 'closed' && w(S1) === 'grace' && w(d5 - 1) === 'grace' && w(d5) === 'decay'
    && P.decayDayOf(S1, rf) === 25 && w(rf - 60000) === 'decay' && w(rf) === 'rush' && w(rf + 3600000) === 'rush'   // day 25 judged late, past the rush start: not judged
    && P.DECAY_TAIL.N >= D.MATCHES   // a tail carries every time a judgement reads
    && d5 === Date.UTC(2027, 0, 5, 12) && w(d25 + 3 * 3600000) === 'decay' && d25 === Date.UTC(2027, 0, 25, 12) && w(d26) === 'rush' && w(C1 - 1) === 'rush'
    && j(d5, [], { rank: 21 }).why === 'top' && j(d5, [], { rank: 20 }).why === 'decay' && j(d5, [], { rank: 0 }).why === 'top' && j(d5, [], { rank: undefined }).why === 'top'
    && j(d5, [], { placed: false }).why === 'placing'
    && j(d5, [min(d5 - 5 * DAY) + 1, min(d5 - DAY), min(d5 - 1)]).why === 'met'
    && j(d5, [min(d5 - 5 * DAY), min(d5 - DAY), min(d5 - 60000)]).why === 'decay'   // the first exactly 5 days before: out of the window
    && j(d5 + 3600000, [min(d5 - DAY), min(d5 - 60000), min(d5 + 1800000)]).why === 'met'   // a match after the day began counts (a late run)
    && j(d5 + 3600000, [min(d5 - 5 * DAY) + 30, min(d5 - DAY), min(d5 - 60000)]).why === 'met'   // the window opens 5 days before the day began, not before the run
    && j(d5, [], { lp: 6121 }).why === 'floor' && j(d5, [], { lp: 6060 }).why === 'floor' && j(d5, [], { lp: 6150 }).amount === 29 && j(d5, [], { lp: 6171 }).amount === 50
    && j(d5, [], { lp: 8100 }).why === 'floor' && j(d5, [], { lp: 9999 }).amount === 50
    && P.decayMinLp() === 4000 && D.MIN_TIER === 4   // diamond and up only (the user 2026-12-04)
    && j(d5, [], { lp: 100 }).why === 'tier' && j(d5, [], { lp: 3999 }).why === 'tier' && j(d5, [], { lp: 4000 }).why === 'floor' && j(d5, [], { lp: 4171 }).amount === 50
    && j(d5, [], { close: 0 }).why === 'decay' && j(S1 + 400 * DAY, [], { close: 0 }).why === 'decay';
  // [5]
  let crossed = 0;
  for (let lp = 0; lp <= 9999; lp++) {
    const x = j(d5, [], { lp }), nv = lp - x.amount;
    if (x.amount < 0 || x.amount > D.PER_DAY || P.lpSeg(nv).min !== P.lpSeg(lp).min || (x.amount > 0 && (P.boundaryOf(nv) === 'relegation' || nv < P.decayFloorOf(lp)))) crossed++;
  }
  r.tier = crossed === 0 && D.FLOOR_OVER === P.BOUNDARY_MARGIN + 1;
  // [6]
  const patterns = {
    idle: () => [],                                    // never plays
    daily1: (d) => [d],                                // one a day
    every4x3: (d) => (d % 4 === 0 ? [d, d, d] : []),   // three every fourth day
    stopsDay8: (d) => (d < 8 ? [d, d] : []),           // two a day, then gone
    backDay12: (d) => (d === 12 ? [d, d, d] : []),     // idle, three on day 12
    late: (d) => (d >= 6 ? [d, d, d] : []),            // three a day from day 6
  };
  const sim = {};
  for (const name of Object.keys(patterns)) {
    let lp = name === 'backDay12' ? 7000 : 6400; const mins = [], log = [];
    for (let d = 0; d <= 35; d++) {
      const at = S1 + d * DAY + 300000;   // the day's first run, five minutes in
      const x = j(at, mins.slice(), { lp });
      if (x.amount > 0) { lp -= x.amount; log.push([d, x.amount]); }
      for (const k of patterns[name](d)) mins.push(min(S1 + k * DAY + 3600000));   // his matches of the day, an hour after the run
    }
    sim[name] = { lp, log };
  }
  const days = (n) => sim[n].log.map((x) => x[0]);
  if (tag === 'live' && process.env.DECAY_DEBUG) console.log(J(sim));
  r.sim = sim.idle.lp === 6121 && J(days('idle')) === J([5, 6, 7, 8, 9, 10]) && sim.idle.log[5][1] === 29   // 6400 -> 6121: 5 x 50 + 29, never under the floor
    && sim.daily1.log.length === 0 && sim.every4x3.log.length === 0
    && J(days('stopsDay8')) === J([12, 13, 14, 15, 16, 17])   // two a day to day 7: day 12's window opens at day 7's start -> two, and down
    && J(days('backDay12')) === J([5, 6, 7, 8, 9, 10, 11, 12, 18, 19, 20, 21, 22, 23, 24, 25]) && sim.backDay12.lp === 6200   // three on day 12 hold days 13-17; the rush from day 26
    && J(days('late')) === J([5, 6]) && sim.late.lp === 6300   // the day after his three it stops
    && Object.values(sim).every((s) => s.lp >= 6121 && s.log.every(([d, a]) => d >= D.GRACE_DAYS && S1 + d * DAY < P.decayRushFrom(C1) && a > 0 && a <= D.PER_DAY));
  // [7]
  let seed = 7, disagree = 0, cases = 0;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let k = 0; k < 500; k++) {
    const now = S1 + Math.floor(rnd() * 34 * DAY), m = [];
    const nm = Math.floor(rnd() * 6);
    for (let i = 0; i < nm; i++) m.push(min(now - Math.floor(rnd() * 9 * DAY)));
    const v = P.decayViewOf({ start: S1, close: C1, now, mins: m });
    let at = 0;
    for (let d = P.decayDayOf(S1, now) + 1; d < 60; d++) { const t = S1 + d * DAY; if (t >= C1) break; const x = j(t, m); if (x.why === 'rush') break; if (x.amount > 0) { at = t; break; } }
    const next = Math.max(P.decayDayOf(S1, now) + 1, D.GRACE_DAYS);
    const nextT = S1 + next * DAY < P.decayRushFrom(C1) ? S1 + next * DAY : 0;
    const need = nextT ? Math.max(0, D.MATCHES - m.filter((x) => x * 60000 > nextT - D.DAYS * DAY).length) : 0;
    const grace = now < S1 + D.GRACE_DAYS * DAY ? S1 + D.GRACE_DAYS * DAY : 0;
    cases++;
    if (v.at !== at || v.next !== nextT || v.need !== need || v.grace !== grace) { if (disagree++ < 3 && tag === 'live') console.log('    view/judge: ' + J({ now, m, v, at, nextT, need, grace })); }
  }
  const vx = P.decayViewOf({ start: S1, close: C1, now: C1, mins: [] });
  r.view = disagree === 0 && cases === 500 && vx.next === 0 && vx.at === 0;
  return r;
}

const P = require(PP_FILE);
const r = checks(P, 'live');
T('[1] the tail: newest 3, newest first, 0-padded; another magic / version / a short tail = null', r.tail);
T('[2] the rating row: no tail = the ints of before; with it the sprint pair is there (0 / 0 = no sprint) and an older decoder reads the same', r.rating);
T('[3] the endless row: longest 58 ints, 62 with the tail; nothing else moves; a ring cut short reads no tail', r.endless);
T('[4] the judgement at its edges on the season 1 dates (first judged day 2027-01-05 12:00 UTC, the rush from day 26)', r.edges);
T('[5] never out of the tier: 0..9999 never under the line + 121, never into a relegation band; FLOOR_OVER = BOUNDARY_MARGIN + 1', r.tier);
T('[6] a season day by day, six play patterns: no tier lost, stops the day after the third match, nothing in grace or rush', r.sim);
T('[7] the client view agrees with the job\'s judgement (500 random cases)', r.view);

// ---- [M] mutations ----
{
  const src = fs.readFileSync(PP_FILE, 'utf8');
  const mutant = (pairs) => {
    let m = src;
    for (const [a, b] of pairs) { if (m.indexOf(a) < 0) throw new Error('mutation anchor missing: ' + a.slice(0, 80)); m = m.split(a).join(b); }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'decay-rules-mut-')), p = path.join(dir, 'points-plan.js');
    fs.writeFileSync(p, m);
    try { return checks(require(p), 'mutant'); } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} }
  };
  const caught = (label, pairs, red) => { try { T('[M] ' + label, red(mutant(pairs))); } catch (e) { bad('[M] ' + label + ': ' + e.message); } };
  caught('no grace days -> [4] / [6] red', [["if (day < D.GRACE_DAYS) return no('grace');", '']], (x) => !x.edges && !x.sim);
  caught('no floor (always PER_DAY) -> [5] / [6] red', [['const lp = o.lp | 0, amount = Math.min(D.PER_DAY, lp - decayFloorOf(lp));', 'const lp = o.lp | 0, amount = D.PER_DAY;']], (x) => !x.tier && !x.sim);
  caught('no rush -> [4] red', [["if (now >= decayRushFrom(close)) return no('rush');", '']], (x) => !x.edges);
  caught('no diamond gate (every tier decays) -> [4] red', [["    if ((o.lp | 0) < decayMinLp()) return no('tier');   // diamond and up only (the user 2026-12-04)\n", '']], (x) => !x.edges);
  caught('the rush read at the day\'s start only (a late run judges inside the rush) -> [4] red', [["if (now >= decayRushFrom(close)) return no('rush');", "if (dayStart >= decayRushFrom(close)) return no('rush');"]], (x) => !x.edges);
  caught('the window counted back from now -> [4] red', [['if (decayCount(o.mins, dayStart - D.DAYS * DECAY_DAY_MS) >= D.MATCHES)', 'if (decayCount(o.mins, now - D.DAYS * DECAY_DAY_MS) >= D.MATCHES)']], (x) => !x.edges);
  caught('the rating row without the pair\'s place -> [2] red', [["    else if (tail) out.push(0, 0);   // O1152: the pair's place before a decay tail\n", '']], (x) => !x.rating);
  caught('the endless tail read one int late -> [3] red', [['if (ring.length === n) decay = decayTailOf(det, at + 2 + 3 * n);', 'if (ring.length === n) decay = decayTailOf(det, at + 3 + 3 * n);']], (x) => !x.endless);
}

console.log(failN ? ('decay-rules: ' + failN + ' FAIL') : 'decay-rules: all ok');
process.exit(failN ? 1 : 0);
