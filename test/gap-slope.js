'use strict';
// O1122 the gap slope (points-plan.js gapW / gapFactor / gapCatchFull / gapEvenAdd; five rules-cfg numbers GAP_FROM / GAP_TO /
// GAP_BOTH / GAP_CATCH / GAP_EVEN, their defaults the rules of before; the user 2026-12-02 via the coordinator: "ship it, off"):
//   [1] the defaults = before: matchPlan / settleLine over a fixed-seed table of matches (FFA, a party pair, a trio, 2V2 / 3V3, the
//       brawl, with and without the season's rush) deep-equal to the rules file before O1122 (test/fixtures/pre-o1122/points-plan.js);
//       no row carries even / 'even_catch'
//   [2] never more than before: any GAP_FROM / GAP_TO / GAP_CATCH (GAP_BOTH and GAP_EVEN off) -> no line ends higher than at the
//       defaults; GAP_BOTH on -> only a strong side's loss under RS_THRESHOLD can end higher (the one knob that gives more)
//   [3] the slope itself: a strong diamond win at a spread under, inside and over the slope takes no cut / the straight share / the
//       floor (its tier's rs), and the floor at the slope's end exactly
//   [4] the season's rush reads the one cut at RS_THRESHOLD whatever the slope: who is held never moves
//   [5] GAP_CATCH: a strong player catching up gets back (1 - GAP_CATCH) of the cut (his deserved points far)
//   [6] GAP_EVEN: an even table's catching-up winner takes GAP_EVEN x half his gain more, never past his deserved points, none
//       inside the promotion band, never past a tier line, none in the rush window; nobody else
//   [M] mutations of points-plan.js, each must turn its check red
const fs = require('fs'), os = require('os'), path = require('path');
const H = require('./lib/settle-stub.js');
const PP0 = require(path.join(H.ROOT, 'points-plan.js'));
const OLD = require(path.join(__dirname, 'fixtures', 'pre-o1122', 'points-plan.js'));

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };
const J = JSON.stringify;
const tierOf = (PP, x) => PP.lpTierIdx(Math.max(0, Math.min(PP.LP_MAX, x)));

function tables(n, seed0, near) {
  let seed = seed0 >>> 0;
  const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 1) / 0x7fffffff; };
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const out = [];
  const shapes = [{ mt: 2, pc: [2, 6] }, { mt: 2 | (1 << 4), pc: [4, 6] }, { mt: 2 | (1 << 8), pc: [5, 6] }, { mt: 4, pc: [4, 4] }, { mt: 6, pc: [4, 4] }, { mt: 9, pc: [6, 6] }];
  for (let i = 0; i < n; i++) {
    const sh = shapes[i % shapes.length], pc = ri(sh.pc[0], sh.pc[1]), mid = ri(1000, 2800), w = near ? 260 : 1200;
    const parts = [];
    for (let s = 0; s < pc; s++) parts.push({ steamID: 'p' + s, seat: s, mmr: mid + ri(-w, w), rank: s + 1, lp: near ? ri(3600, 9999) : ri(0, 9999), des: rnd() < 0.45 ? ri(3500, 9999) : 0 });
    for (let k = pc - 1; k > 0; k--) { const j = ri(0, k); const t = parts[k].rank; parts[k].rank = parts[j].rank; parts[j].rank = t; }
    const team = PP0.isTeamMt(sh.mt) ? { scores: parts.map(() => ri(0, 5000)), leaverSeats: [], winTeam: rnd() < 0.5 ? null : ri(0, 1) } : undefined;
    out.push({ mt: sh.mt, pc, parts, team, knobs: { GAP_FROM: Math.round(rnd() * 1000) / 1000, GAP_TO: Math.round(rnd() * 1000) / 1000, GAP_CATCH: Math.round(rnd() * 1000) / 1000 } });
  }
  return out;
}
const TABS = tables(6000, 0x1122, false), NEAR = tables(8000, 0x1123, true);
const lineOf = (PP, t, plan, p, rush) => PP.settleLine(p.lp, plan && plan[p.steamID], p.rank, t.pc, Object.assign({ topSoft: true }, rush ? { rush } : {}));

// ---- [1] the defaults = before ----
function sameAsBefore(PP) {
  PP.configure({});
  for (const t of TABS.concat(NEAR)) for (const rush of [undefined, 2]) {
    const a = OLD.matchPlan(t.parts, t.mt, t.team, rush), b = PP.matchPlan(t.parts, t.mt, t.team, rush);
    if (J(a) !== J(b)) return 'plan mt ' + t.mt + ' rush ' + rush + ': ' + J(a).slice(0, 160) + ' / ' + J(b).slice(0, 160);
    if (/"even"|even_catch/.test(J(b))) return 'a trace of the slope at the defaults';
    for (const p of t.parts) if (J(lineOf(OLD, t, a, p, rush)) !== J(lineOf(PP, t, b, p, rush))) return 'line';
  }
  return '';
}
T('[1] the defaults = the rules before O1122: ' + (TABS.length + NEAR.length) * 2 + ' plans (every shape, with and without the rush) and their lines deep-equal; no even / even_catch', sameAsBefore(PP0) === '', sameAsBefore(PP0));
T('[1] ... the defaults are the one cut at RS_THRESHOLD (GAP_FROM 1 = GAP_TO 1), the rest 0; five keys appended to the rules-cfg after RUSH_X (O1197 appends its three after them)', J([PP0.DEFAULTS.GAP_FROM, PP0.DEFAULTS.GAP_TO, PP0.DEFAULTS.GAP_BOTH, PP0.DEFAULTS.GAP_CATCH, PP0.DEFAULTS.GAP_EVEN]) === J([1, 1, 0, 0, 0])
  && J(PP0.CFG_KEYS.slice(PP0.CFG_KEYS.indexOf('RUSH_X') + 1, PP0.CFG_KEYS.indexOf('RUSH_X') + 6)) === J(['GAP_FROM', 'GAP_TO', 'GAP_BOTH', 'GAP_CATCH', 'GAP_EVEN']));

// ---- [2] never more than before ----
function bound(PP, both) {
  let n = 0, less = 0; const bads = [];
  for (const t of NEAR.concat(TABS)) {
    PP.configure({});
    const a = PP.matchPlan(t.parts, t.mt, t.team);
    PP.configure(Object.assign({}, t.knobs, both ? { GAP_BOTH: 1 } : {}));
    const b = PP.matchPlan(t.parts, t.mt, t.team);
    for (const p of t.parts) {
      n++;
      PP.configure({}); const l0 = lineOf(PP, t, a, p);
      PP.configure(Object.assign({}, t.knobs, both ? { GAP_BOTH: 1 } : {})); const l1 = lineOf(PP, t, b, p);
      if (l1.nv < l0.nv) less++;
      if (l1.nv > l0.nv && !(both && (b[p.steamID].why || []).indexOf('upset_loss') >= 0)) { if (bads.length < 4) bads.push(J([t.knobs, p, a && a[p.steamID], b && b[p.steamID], l0.nv, l1.nv]).slice(0, 400)); }
    }
  }
  PP.configure({});
  return { n, less, bads };
}
{
  const w = bound(PP0, false);
  T('[2] any GAP_FROM / GAP_TO / GAP_CATCH (' + w.n + ' lines): no line ends higher than at the defaults (' + w.less + ' lower)', !w.bads.length && w.less > 100, w.bads.join(' | '));
  const w2 = bound(PP0, true);
  T('[2] ... GAP_BOTH on: only a strong side\'s upset loss ends higher (the one knob that can give more)', !w2.bads.length, w2.bads.join(' | '));
}

// ---- [3] the slope itself ----
{
  const t = (spread) => ({ mt: 2, pc: 2, parts: [{ steamID: 's', seat: 0, mmr: 1000 + spread, rank: 1, lp: 4500 }, { steamID: 'w', seat: 1, mmr: 1000, rank: 2, lp: 4500 }] });
  const adj = (spread) => { const x = t(spread); const pl = PP0.matchPlan(x.parts, 2); return pl ? pl.s.adjDelta : PP0.lpDelta(4500, 1, 2); };
  PP0.configure({ GAP_FROM: 0.25, GAP_TO: 0.75 });   // the slope from 100 to 300
  const seg = PP0.lpSeg(4500), base = seg.win, want = (w) => Math.round(base * PP0.gapFactor(w, seg.rs) + seg.drip);
  const got = [adj(100), adj(200), adj(300), adj(301), adj(450)];
  PP0.configure({});
  T('[3] the slope 100 -> 300 (GAP_FROM 0.25, GAP_TO 0.75): a strong diamond win at 100 / 200 / 300 / 301 / 450 = no cut / half the cut / the floor / the floor / the floor',
    J(got) === J([base + seg.drip, want(0.5), want(1), want(1), want(1)]) && want(1) === Math.round(base * seg.rs + seg.drip), J(got));
  T('[3] gapW: 0 at or under the start, 1 over the end, exactly the floor factor at 1; GAP_FROM over GAP_TO = one cut at GAP_TO', (() => {
    PP0.configure({ GAP_FROM: 0.9, GAP_TO: 0.5 });
    const ok = PP0.gapW(200) === 0 && PP0.gapW(201) === 1 && PP0.gapFactor(1, 0.3) === 0.3;
    PP0.configure({}); return ok && PP0.gapW(400) === 0 && PP0.gapW(401) === 1;
  })());
}

// ---- [4] the rush reads the one cut ----
{
  let n = 0; const bads = [];
  for (const t of NEAR) {
    PP0.configure({}); const a = PP0.matchPlan(t.parts, t.mt, t.team, 2);
    PP0.configure(t.knobs); const b = PP0.matchPlan(t.parts, t.mt, t.team, 2);
    for (const p of t.parts) { n++; const h0 = !!(a && a[p.steamID] && a[p.steamID].why.indexOf('rush_held') >= 0), h1 = !!(b && b[p.steamID] && b[p.steamID].why.indexOf('rush_held') >= 0); if (h0 !== h1 && bads.length < 3) bads.push(J([t.knobs, p])); }
  }
  PP0.configure({});
  T('[4] the season\'s rush holds the same players under any slope (' + n + ' rows): the strong side of the one cut at RS_THRESHOLD', !bads.length, bads.join(' | '));
}

// ---- [5] GAP_CATCH ----
{
  const parts = [{ steamID: 's', seat: 0, mmr: 1900, rank: 1, lp: 4500, des: 7000 }, { steamID: 'w', seat: 1, mmr: 1000, rank: 2, lp: 300 }];
  const at = (c) => { PP0.configure({ GAP_CATCH: c }); const r = PP0.matchPlan(parts, 2).s; PP0.configure({}); return r; };
  const seg = PP0.lpSeg(4500), cut = seg.win - Math.round(seg.win * seg.rs + seg.drip) + seg.drip;
  const r0 = at(0), rh = at(0.5), r1 = at(1);
  T('[5] GAP_CATCH 0 / 0.5 / 1: a strong diamond winner catching up (deserved points far) gets the whole cut / half of it / none of it back',
    r0.adjDelta === seg.win + seg.drip && rh.adjDelta === seg.win + seg.drip - Math.round(0.5 * cut) && r1.adjDelta === Math.round(seg.win * seg.rs + seg.drip), J([r0.adjDelta, rh.adjDelta, r1.adjDelta, cut]));
}

// ---- [6] GAP_EVEN ----
function evenWalk(PP) {
  const bads = []; let n = 0, got = 0;
  PP.configure({ GAP_EVEN: 1 });
  for (let cur = 4000; cur <= 9999; cur += 7) for (const desUp of [0, 5, 40, 400]) {
    const parts = [{ steamID: 'a', seat: 0, mmr: 1500, rank: 1, lp: cur, des: desUp ? cur + desUp : 0 }, { steamID: 'b', seat: 1, mmr: 1550, rank: 2, lp: 2000 }];
    const pl = PP.matchPlan(parts, 2), plR = PP.matchPlan(parts, 2, null, 2);
    PP.configure({}); const base = PP.lpDelta(cur, 1, 2); PP.configure({ GAP_EVEN: 1 });
    const row = pl && pl.a, d = row ? row.adjDelta : base, even = (row && row.even) | 0;
    n++; if (even > 0) got++;
    const l1 = PP.settleLine(cur, row || null, 1, 2, { topSoft: true });
    PP.configure({}); const l0 = PP.settleLine(cur, null, 1, 2, { topSoft: true }); PP.configure({ GAP_EVEN: 1 });
    const err = [];
    if (even > 0 && !desUp) err.push('not catching up');
    if (desUp && even > 0 && cur + d > cur + Math.max(base, desUp)) err.push('past the deserved points');
    if (tierOf(PP, l1.nv) !== tierOf(PP, l0.nv)) err.push('another tier');
    if (even > Math.round(0.5 * base)) err.push('over half the gain');
    if (plR && plR.a && plR.a.even) err.push('in the rush');
    if (pl && pl.b && pl.b.even) err.push('the loser');
    if (err.length && bads.length < 4) bads.push(err.join('+') + ' cur ' + cur + ' des+' + desUp + ' ' + J(row) + ' ' + J([l0.nv, l1.nv]));
  }
  PP.configure({});
  return { n, got, bads };
}
{
  const w = evenWalk(PP0);
  T('[6] GAP_EVEN 1, an even table (' + w.n + ' lines, ' + w.got + ' took it): only a catching-up winner, at most half his gain, never past his deserved points, the tier of the line without it, never in the rush', !w.bads.length && w.got > 50, w.bads.join(' | '));
}

// ---- [M] mutations ----
function ppMutant(good, badS) {
  const src = fs.readFileSync(path.join(H.ROOT, 'points-plan.js'), 'utf8');
  if (src.indexOf(good) < 0) throw new Error('mutation anchor missing: ' + good.slice(0, 80));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gap-slope-mut-'));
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
caught('the floor read through 1 - w x (1 - rs) at w 1 (a float off the rules of before)', 'function gapFactor(w, floor) { return w >= 1 ? floor : 1 - w * (1 - floor); }', 'function gapFactor(w, floor) { return 1 - w * (1 - floor); }', (PP) => !(PP.gapFactor(1, 0.3) === 0.3 && PP.gapFactor(1, 0.15) === 0.15));
caught('the slope past RS_THRESHOLD (GAP_TO read x 1.5: a strong win over the threshold cut less than before)', 'const to = RS_THRESHOLD * clamp01(GAP_TO),', 'const to = RS_THRESHOLD * 1.5 * clamp01(GAP_TO),', (PP) => sameAsBefore(PP) !== '' || bound(PP, false).bads.length > 0);
caught('the rush following the slope (strong = the slope\'s branch)', '        strong = (mismatch && tAvgMmr > mean) || (won && mismatchA && tAvgMmr > meanA);', '        strong = true;', (PP) => {
  for (const t of NEAR) { PP.configure({}); const a = PP.matchPlan(t.parts, t.mt, t.team, 2); PP.configure(t.knobs); const b = PP.matchPlan(t.parts, t.mt, t.team, 2); PP.configure({}); if (J(a && Object.keys(a).map((k) => a[k].why.indexOf('rush_held') >= 0)) !== J(b && Object.keys(b).map((k) => b[k].why.indexOf('rush_held') >= 0))) return true; }
  return false;
});
caught('GAP_CATCH not read (the whole cut back whatever it says)', 'function gapCatchFull(adj, full) { const c = clamp01(GAP_CATCH); return c > 0 && full > adj ? full - Math.round(c * (full - adj)) : full; }', 'function gapCatchFull(adj, full) { return full; }', (PP) => {
  PP.configure({ GAP_CATCH: 1 }); const r = PP.matchPlan([{ steamID: 's', seat: 0, mmr: 1900, rank: 1, lp: 4500, des: 7000 }, { steamID: 'w', seat: 1, mmr: 1000, rank: 2, lp: 300 }], 2).s; PP.configure({});
  const seg = PP.lpSeg(4500); return r.adjDelta !== Math.round(seg.win * seg.rs + seg.drip);
});
caught('the even extra not held to the deserved points', 'let add = Math.min(Math.round(e * 0.5 * d), (des | 0) - c - d);', 'let add = Math.round(e * 0.5 * d);', (PP) => evenWalk(PP).bads.length > 0);
caught('the even extra inside the promotion band (the series lands it there)', '      if (gap <= BOUNDARY_MARGIN) return 0;', '', (PP) => {
  PP.configure({ GAP_EVEN: 1 }); const pl = PP.matchPlan([{ steamID: 'a', seat: 0, mmr: 1500, rank: 1, lp: 5950, des: 7000 }, { steamID: 'b', seat: 1, mmr: 1550, rank: 2, lp: 2000 }], 2); PP.configure({});
  return !!(pl && pl.a && pl.a.even);
});

console.log(failN ? ('gap-slope: ' + failN + ' FAIL') : 'gap-slope: all ok');
process.exit(failN ? 1 : 0);
