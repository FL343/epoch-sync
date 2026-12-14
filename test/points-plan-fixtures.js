'use strict';
// Golden cases of points-plan.js (O480 R1): the visible points rules live in one self-contained module that the settle
// requires and the client runs as a comment-stripped copy (it replays the same cases in its schema lockstep test), so a
// number that moves on one side only turns one of the two suites red.
//   [1] fixtures/points-plan/cases.json is what tools/gen-points-fixtures.js generates from points-plan.js today
//   [2] FIXTURES_HASH in points-plan.js is the file's canonical hash; the file's rulesVer is RULES_VER
//   [3] every case replays to its out; the settle's own functions are the module's (validate.js exports them by identity)
//   [4] coverage: every case kind, and the situations the rules name, are present
//   [5] sensitivity: a knob moved through configure() moves a case, and configuring back restores every case
//   [6] the module loads the way the client loads it: comments stripped, new Function('window', src) -> window.POINTS_PLAN,
//       same outputs for every case
//   [7] the module stays self-contained: no require, no process.env, no clock, no block comment, ASCII-only code
//   [8] O991 (T1): a version 8 constant (or rule) moved on one side only turns a version 8 case (kind elpLevel8) red
const fs = require('fs');
const path = require('path');
for (const k of ['RS_THRESHOLD', 'RS_UPSET_BONUS', 'RS_STRONG_UPSET_LOSS', 'RS_SOLO_VS_TRIO', 'RS_TRIO_WIN', 'LEAVER_LP_PENALTY']) delete process.env[k];
const ROOT = path.join(__dirname, '..');
const PP = require(path.join(ROOT, 'points-plan.js'));
process.env.RULES_CFG_FILE = require('path').join(require('os').tmpdir(), 'no-rules-cfg-' + process.pid, 'rules-cfg.json');   // O1247: never the live remote numbers (data), also when this file is run directly
const v = require(path.join(ROOT, 'validate.js'));
const G = require(path.join(ROOT, 'tools', 'gen-points-fixtures.js'));

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const J = JSON.stringify;

const text = fs.readFileSync(G.FILE, 'utf8');
const doc = JSON.parse(text);

console.log('=== points-plan golden cases (O480) ===');
// [1]
T('[1] the case file is what the generator gives today (node tools/gen-points-fixtures.js to regenerate)', G.render(G.build(PP)) === text);
T('[1] the generator lists every case of the file, in order', J(doc.cases.map((c) => c.name)) === J(G.CASES.map((c) => c.name)), doc.cases.length + ' vs ' + G.CASES.length);
// [2]
T('[2] FIXTURES_HASH = canonical hash of the case file', PP.FIXTURES_HASH === G.canonHash(text), PP.FIXTURES_HASH + ' vs ' + G.canonHash(text));
T('[2] the case file carries RULES_VER', doc.rulesVer === PP.RULES_VER && Number.isInteger(PP.RULES_VER) && PP.RULES_VER >= 1, doc.rulesVer + ' vs ' + PP.RULES_VER);
// [3]
const replayAll = (M) => doc.cases.map((c) => J(G.replay(M, Object.assign({ kind: c.kind }, c.in))));
const want = doc.cases.map((c) => J(c.out));
{
  const got = replayAll(PP), off = [];
  got.forEach((g, i) => { if (g !== want[i]) off.push(doc.cases[i].name); });
  T('[3] every case replays to its out (' + doc.cases.length + ' cases)', !off.length, off.slice(0, 5).join(' | '));
}
for (const k of ['lpSeg', 'lpDelta', 'seedLp', 'softResetLp', 'seasonSeedLp', 'boundaryOf', 'crosslineDelta', 'reducedStakesPlan', 'teamLpPlan', 'leaverLpPenalty', 'appliesLp', 'isTeamMt', 'baseMt', 'premadeMaskOf', 'premadeTrioAtOf', 'teamSizeOfMt', 'teamOfSeat',
  'rankedSeatMaskOf', 'mtSansSeats', 'seatAppliesLp', 'anyAppliesLp'])
  if (v[k] !== PP[k]) bad('[3] validate.js ' + k + ' is not the module\'s function');
T('[3] the settle\'s exported rules are the module\'s own (identity)', ['LP_SEG', 'LP_SEED', 'SOFT_RESET', 'reducedStakesPlan', 'teamLpPlan', 'lpDelta', 'crosslineDelta'].every((k) => v[k] === PP[k]));
const VSRC = fs.readFileSync(path.join(ROOT, 'validate.js'), 'utf8');
T('[3] the settle composes its plan and its points line through the module (matchPlan / settleLine; O717: the line\'s mode = lineMode, seeded or a placement match)',
  /const rsPlan = matchPlan\(planIn, matchType, \{/.test(VSRC) && /const sl = settleLine\(cur, rs, rankX\[r\.id\], nP, lineMode\(r\.id\)\);/.test(VSRC)
  && /const lineMode = \(id\) => versusLine\(\{ seeded: seededNow\.has\(id\), placing: placingNow\.has\(id\), sprint: spOf\(skill\[pid\(id\)\]\) \}\);/.test(VSRC)   // O1093: + the soft top tier of a versus line (test/catch-up.js scans every call site)
  && /return settleLine\(cur, rs, r\.rank \| 0, n, /.test(VSRC));
// [4]
{
  const kinds = new Set(doc.cases.map((c) => c.kind));
  T('[4] all nine kinds present (O991: elpLevel8; O1093: line)', ['match', 'seed', 'leave', 'boundary', 'seat', 'endless', 'placement', 'elpLevel8', 'line'].every((k) => kinds.has(k)), [...kinds].join(','));
  // O991 (ELP v8, plan section 4.1 / T1): the version 8 cases name every version 8 rule the two repos share -- the state, the line /
  //   target (floor), the step (part past the grow phase, R1 / R2, placement + floor), the first level (conversion + cap), the seed,
  //   lambda, the gate, the delta / points line, the v4 row (both ways), the version 8 table, the milestones, the team line
  const fns8 = new Set(doc.cases.filter((c) => c.kind === 'elpLevel8').map((c) => c.in.fn));
  const need8 = ['elpLevelOf8', 'elpLineOfL8', 'elpTargetOfL8', 'elpLevelTarget8', 'elpTeamLine', 'elpLevelStep8', 'elpLevelInit8', 'elpLevelSeed8', 'elpPropK8', 'skillTierOf8',
    'endlessDeltaLv8', 'endlessSettleLv8', 'elpRowDetails', 'elpRowOf', 'elpTableDetails', 'elpTableOf', 'elpMilestones8'];
  T('[4] O991: the elpLevel8 cases call every version 8 rule (' + need8.length + ' functions)', need8.every((k) => fns8.has(k)), need8.filter((k) => !fns8.has(k)).join(','));
  const c8 = doc.cases.filter((c) => c.kind === 'elpLevel8'), has8 = (re) => c8.some((c) => re.test(c.name));
  T('[4] O991: the version 8 cases cover the floor, R1 / R2, the three placement steps + the miss floor, the conversion cap, lambda, the gates (103 % solo / 104 % team), the v4 row and v3 / v2 rows read beside it',
    [/stays at T_MIN/, /R1: a quit/, /R2: a death in the grow phase/, /R2 not once level 16/, /placement 0 pass/, /placement 1 miss near the target/, /placement 2 \(the last\)/, /the cap:/, /lambda, line 20/, /gate, solo Lm 35\.02 = master/, /gate, duo Lm 44\.72 = master/, /row read v4$/, /row read v3/, /row read v2/].every(has8));
  // O717: the placement matches -- the relegation band without its series, the promotion band with it, the cap under master
  //   (from a clamp and from a natural win), the same match as a sixth (placed), seeded and placing on one part, a PROTECTED loss,
  //   a team code, a part over the cap; the ring readings of placementOf (the counted flags, a full ring, no ring, the target)
  {
    const pl = doc.cases.filter((c) => c.kind === 'match' && c.in.parts.some((p) => p.placing));
    const outs = pl.flatMap((c) => c.in.parts.filter((p) => p.placing).map((p) => ({ p, o: c.out[p.id], c })));
    T('[4] placement (O717): placing parts in the relegation band (natural), the promotion band (forced up), capped at 5999, seeded + placing, PROTECTED, a team code, over the cap',
      outs.some((x) => PP.boundaryOf(x.p.lp) === 'relegation' && !x.o.won && x.o.d === x.o.d0 && !(x.c.out[x.p.id].plan && x.c.out[x.p.id].plan.flag === 2))
      && outs.some((x) => PP.boundaryOf(x.p.lp) === 'promotion' && x.o.won && x.o.clamped && !x.o.capped)
      && outs.some((x) => x.o.capped && x.o.nv === PP.PLACE_CAP) && outs.some((x) => x.o.capped && x.o.d < x.o.d0)
      && outs.some((x) => x.p.seeded && !x.o.clamped && !x.o.capped) && outs.some((x) => x.o.plan && x.o.plan.flag === 2)
      && pl.some((c) => PP.isTeamMt(c.in.mt)) && outs.some((x) => x.p.lp > PP.PLACE_CAP && x.o.capped && x.o.d === 0)
      && doc.cases.some((c) => c.kind === 'match' && !c.in.parts.some((p) => p.placing) && c.in.parts.some((p) => p.lp === 5900 && c.out[p.id].nv > PP.PLACE_CAP)));
    const pc = doc.cases.filter((c) => c.kind === 'placement').map((c) => c.out);
    T('[4] placementOf (O717; the target is ' + PP.PLACEMENT_TARGET + '): placing one under the target, placed at it and past it, VOID / LEAVE not counted, a full ring without its seed entry, no ring, a target parameter',
      PP.PLACEMENT_TARGET === 3 && pc.some((o) => !o.placed && o.n === 2) && pc.some((o) => o.placed && o.n === 3) && pc.some((o) => o.placed && o.n === 5) && pc.some((o) => !o.placed && o.n === 2 && o.seen === 4)
      && pc.some((o) => o.placed && o.n === null && o.ring) && pc.some((o) => o.placed && !o.ring) && doc.cases.some((c) => c.kind === 'placement' && (c.in.target | 0) > 0));
  }
  // O728: the endless cases call the endless functions only (the replay is PP[fn]), each of them, and the settle shapes the rules name
  const ELP_FNS = ['hiddenOf', 'teamHiddenOf', 'elpIsTeam', 'elpConvert', 'elpHiddenFor', 'elpSeedHidden', 'tierOfHidden', 'skillTierOf', 'targetOffset', 'targetLineOf', 'targetOf', 'endlessDelta', 'endlessSettle', 'endlessSeedLp', 'elpRowDetails', 'elpRowOf', 'elpTableDetails', 'elpTableOf',
    'elpLevelOf', 'elpLevelInit', 'elpLineOfL', 'elpTargetOfL', 'elpTeamLine', 'elpLevelStep', 'elpLevelSeed', 'elpPropK', 'endlessDeltaLv', 'endlessSettleLv'];   // O942 version 7: the level
  const en = doc.cases.filter((c) => c.kind === 'endless');
  T('[4] endless (O728): every endless function has a case, no other function is called', ELP_FNS.every((f) => en.some((c) => c.in.fn === f)) && en.every((c) => ELP_FNS.includes(c.in.fn)));
  // O803: the team level cases the two repos must agree on (the client reads the one team target from the same function)
  const th = en.filter((c) => c.in.fn === 'teamHiddenOf');
  T('[4] endless (O803): teamHiddenOf has 6 cases at least -- no seat, a null seat, one seat, a pair, a null among three, zeros',
    th.length >= 6 && th.some((c) => c.in.args[0].length === 0 && c.out === null) && th.some((c) => c.in.args[0].length === 1 && c.in.args[0][0] === null && c.out === null)
    && th.some((c) => c.in.args[0].length === 1 && c.out === c.in.args[0][0] && c.out != null) && th.some((c) => c.in.args[0].length === 2 && c.in.args[0].every((x) => x != null) && c.out === Math.round((c.in.args[0][0] + c.in.args[0][1]) / 2))
    && th.some((c) => c.in.args[0].length === 3 && c.in.args[0].some((x) => x === null) && c.out != null) && th.some((c) => c.in.args[0].every((x) => x === 0) && c.out === 0), th.length + ' cases');
  const es = en.filter((c) => c.in.fn === 'endlessSettle').map((c) => c.out);
  T('[4] endless: a protected miss, a protected miss at the floor (d 0), a forced drop, a forced crossing up, both board bounds',
    es.some((o) => o.protect && o.d < 0) && es.some((o) => o.protect && o.d === 0) && es.some((o) => o.clamped && o.d < o.d0) && es.some((o) => o.clamped && o.d > o.d0)
    && es.some((o) => o.nv === PP.LP_MAX) && es.some((o) => o.nv === 0));
  const ed = en.filter((c) => c.in.fn === 'endlessDelta');
  T('[4] endless: deltas of all 7 tiers, pass and miss, offsets -2 and +2, a skill above and below',
    [0, 1, 2, 3, 4, 5, 6].every((t) => ed.some((c) => PP.lpTierIdx(c.in.args[0]) === t)) && ed.some((c) => c.in.args[1]) && ed.some((c) => !c.in.args[1])
    && ed.some((c) => c.in.args[4] === -2) && ed.some((c) => c.in.args[4] === 2) && ed.some((c) => c.out.gap === 1500) && ed.some((c) => c.out.gap === 500));
  // O716: the seat cases read both ways -- the old whole-table rule (no mask: all or nothing) and a mixed mask on every quick family base
  const st = doc.cases.filter((c) => c.kind === 'seat');
  T('[4] seat: an all-ranked and an all-quick code without a mask', st.some((c) => !c.out.mask && c.out.seats.every(Boolean)) && st.some((c) => !c.out.mask && !c.out.seats.some(Boolean)));
  T('[4] seat: a mixed mask on bases 1, 5 and 8, and one beside a pair and a trio', [1, 5, 8].every((b) => st.some((c) => c.out.base === b && c.out.mask && c.out.seats.some(Boolean) && !c.out.seats.every(Boolean) || c.out.base === b && c.out.mask === 0x3F))
    && st.some((c) => c.out.mask && PP.premadeMaskOf(c.in.mt)) && st.some((c) => c.out.mask && PP.premadeTrioAtOf(c.in.mt)));
  // O716 part B: mixed tables -- a quick seat's out is null, a ranked seat has its points line; FFA and team, a plan with a flag
  const mx = doc.cases.filter((c) => c.kind === 'match' && PP.rankedSeatMaskOf(c.in.mt));
  const quickNull = mx.every((c) => c.in.parts.every((p) => PP.seatAppliesLp(c.in.mt, p.seat) ? (c.out[p.id] && typeof c.out[p.id].nv === 'number') : c.out[p.id] === null));
  T('[4] mixed tables (O716): FFA and team, a quick seat settles no line, a ranked seat its own', mx.length >= 4 && quickNull && mx.some((c) => PP.isTeamMt(c.in.mt)) && mx.some((c) => !PP.isTeamMt(c.in.mt))
    && mx.some((c) => Object.values(c.out).some((o) => o && o.plan && o.plan.flag)), mx.length + ' ' + quickNull);
  // the planners open on a mixed table (part B gate): a mixed mismatch case carries plan rows -- the gate back on appliesLp gives none
  T('[4] a mixed mismatch FFA carries plan rows (the planner gate is anyAppliesLp)', mx.some((c) => !PP.isTeamMt(c.in.mt) && Object.values(c.out).some((o) => o && o.plan)));
  const m = doc.cases.filter((c) => c.kind === 'match');
  const rows = [];
  for (const c of m) for (const id of Object.keys(c.out)) rows.push(Object.assign({ c, id }, c.out[id]));
  const sizes = new Set(m.filter((c) => !PP.isTeamMt(c.in.mt)).map((c) => c.in.parts.length));
  T('[4] FFA matches of 2..6 rated players', [2, 3, 4, 5, 6].every((n) => sizes.has(n)), [...sizes].join(','));
  T('[4] a premade pair and a premade trio', m.some((c) => PP.premadeMaskOf(c.in.mt)) && m.some((c) => PP.premadeTrioAtOf(c.in.mt)));
  T('[4] team codes 4, 6 and 9', [4, 6, 9].every((t) => m.some((c) => PP.baseMt(c.in.mt) === t)));
  T('[4] UPSET and PROTECTED rows', rows.some((r) => r.plan && r.plan.flag === 1) && rows.some((r) => r.plan && r.plan.flag === 2));
  T('[4] a promotion and a relegation forced by the series clamp', rows.some((r) => r.d > r.d0) && rows.some((r) => r.d < r.d0));
  T('[4] a seeded player (series clamp skipped)', m.some((c) => c.in.parts.some((p) => p.seeded)));
  T('[4] both board bounds hit', rows.some((r) => r.nv === PP.LP_MAX) && rows.some((r) => r.nv === 0 && r.d < 0));
  T('[4] seeds with and without a previous season row', doc.cases.some((c) => c.kind === 'seed' && c.in.prev == null) && doc.cases.some((c) => c.kind === 'seed' && c.in.prev != null));
  T('[4] team rows with leaver seats, absent rows and finished rows', m.some((c) => c.in.team && (c.in.team.leaverSeats || []).length) && m.some((c) => c.in.team && c.in.team.absent) && m.some((c) => c.in.team && c.in.team.finished));
}
// [5]
{
  const base = replayAll(PP);
  const moved = (o) => { PP.configure(o); const r = replayAll(PP); PP.configure({}); return r.filter((x, i) => x !== base[i]).length; };
  T('[5] RS_TRIO_WIN 0.5 moves a case', moved({ RS_TRIO_WIN: 0.5 }) > 0);
  T('[5] RS_THRESHOLD 500 moves a case', moved({ RS_THRESHOLD: 500 }) > 0);
  T('[5] LEAVER_LP_PENALTY 99 moves a case', moved({ LEAVER_LP_PENALTY: 99 }) > 0);
  T('[5] configure({}) restores every case and every knob', J(replayAll(PP)) === J(want) && Object.keys(PP.DEFAULTS).every((k) => PP[k] === PP.DEFAULTS[k]));
  T('[5] configure reads a missing / empty value as the default, "0" as zero', J(PP.configure({ RS_THRESHOLD: '', RS_TRIO_WIN: '0' })) === J(['RS_TRIO_WIN']) && PP.RS_THRESHOLD === 400 && PP.RS_TRIO_WIN === 0);
  PP.configure({});
}
// [6] the client's way of loading it (the strip below is the client vendor generator's line strip)
function strip(src) {
  const out = [];
  for (const raw of String(src).split(/\r?\n/)) {
    let line = raw, inS = null, cut = -1;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inS) { if (ch === '\\') { i++; continue; } if (ch === inS) inS = null; continue; }
      if (ch === "'" || ch === '"' || ch === '`') { inS = ch; continue; }
      if (ch === '/' && line[i + 1] === '/') { cut = i; break; }
    }
    if (cut >= 0) line = line.slice(0, cut);
    line = line.replace(/\s+$/, '');
    if (line.trim() === '') continue;
    out.push(line);
  }
  return out.join('\n') + '\n';
}
const SRC = fs.readFileSync(path.join(ROOT, 'points-plan.js'), 'utf8');
const code = strip(SRC);
{
  const win = {};
  let err = null;
  try { new Function('window', code)(win); } catch (e) { err = e; }
  T('[6] the stripped copy loads with new Function(\'window\', src) onto window.POINTS_PLAN', !err && win.POINTS_PLAN && typeof win.POINTS_PLAN.matchPlan === 'function', err && err.message);
  if (win.POINTS_PLAN) T('[6] the stripped copy replays every case to its out', J(replayAll(win.POINTS_PLAN)) === J(want));
  if (win.POINTS_PLAN) T('[6] the stripped copy carries the same RULES_VER and FIXTURES_HASH', win.POINTS_PLAN.RULES_VER === PP.RULES_VER && win.POINTS_PLAN.FIXTURES_HASH === PP.FIXTURES_HASH);
}
// [8] O991 T1 mutations: a version 8 constant moved on ONE side (a copy of the module, as a client copy built from another
//   points-plan.js would be) turns the version 8 cases red -- the two repos cannot drift on a number the cases name
{
  const idx8 = doc.cases.map((c, i) => (c.kind === 'elpLevel8' ? i : -1)).filter((i) => i >= 0);
  const MUT8 = [
    ['GROW_END 15 -> 14', 'GROW_END: 15, T_MIN: 20,', 'GROW_END: 14, T_MIN: 20,'],
    ['T_MIN 20 -> 21', 'GROW_END: 15, T_MIN: 20,', 'GROW_END: 15, T_MIN: 21,'],
    ['MUL gold 2400 -> 2500', 'MUL: Object.freeze([2800, 2500, 2400, 2500, 2900, 2800, 2800]),', 'MUL: Object.freeze([2800, 2500, 2500, 2500, 2900, 2800, 2800]),'],
    ['PROP.REF 2000 -> 1000 (lambda back to the version 7 base)', 'PROP: Object.freeze({ REF: 2000, LO: 500, HI: 2000 }),', 'PROP: Object.freeze({ REF: 1000, LO: 500, HI: 2000 }),'],
    ['GATE 103 -> 100', 'GATE: 103, TEAM_GATE: 104,', 'GATE: 100, TEAM_GATE: 104,'],
    ['TEAM_GATE 104 -> 110', 'GATE: 103, TEAM_GATE: 104,', 'GATE: 103, TEAM_GATE: 110,'],
    ['CONV_CAP 1150 -> 1300', 'CONV_CAP: 1150, CONV_RUNS: 3,', 'CONV_CAP: 1300, CONV_RUNS: 3,'],
    ['MISS_FLOOR 1150 -> 1000', 'PLACE: Object.freeze([1800, 1500, 1300]), MISS_FLOOR: 1150,   // both', 'PLACE: Object.freeze([1800, 1500, 1300]), MISS_FLOOR: 1000,   // both'],
    ['R2 back to "no level passed" only', 'if (!pass && depth <= ELP8.GROW_END) return x;', 'if (!pass && depth === 0) return x;'],
    ['the step on the whole level (not the part past the grow phase)', 'const up = (L, f) => G + Math.round((L - G) * f / 1000), down = (L, f) => G + Math.round((L - G) * 1000 / f);', 'const up = (L, f) => Math.round(L * f / 1000), down = (L, f) => Math.round(L * 1000 / f);'],
    ['the quad milestones = the duo ones', 'quad: Object.freeze([Object.freeze([35, 40]), Object.freeze([40, 80]), Object.freeze([44, 150])]),', 'quad: Object.freeze([Object.freeze([32, 40]), Object.freeze([36, 80]), Object.freeze([41, 150])]),'],
    ['the v4 row reader drops the version 8 states', 'if (ver === ELP.ROW_VER_LV8) ELP_FAMS.forEach((fam, i) => { lv8[fam] = stateAt(lv8At + 3 * i, elpLevelOf8); });', 'void 0;'],
  ];
  for (const [label, good, badS] of MUT8) {
    if (SRC.indexOf(good) < 0) { bad('[8] T1 mutation anchor missing: ' + label); continue; }
    const w = {};
    let red = false;
    try { new Function('window', strip(SRC.split(good).join(badS)))(w); const got = replayAll(w.POINTS_PLAN); red = idx8.some((i) => got[i] !== want[i]); } catch (e) { red = true; }
    T('[8] T1 mutation "' + label + '" turns a version 8 case red', red);
  }
}
// [7]
T('[7] no require, no process, no clock in the module code', !/\brequire\s*\(|\bprocess\b|\bDate\b|\bperformance\b/.test(code));
T('[7] no block comment in the module (the client copy strips // lines only)', !/\/\*/.test(SRC));
T('[7] ASCII-only module code', !/[^\x00-\x7f]/.test(code));

console.log(failN ? ('points-plan-fixtures: ' + failN + ' FAIL') : 'points-plan-fixtures: all ok');
process.exit(failN ? 1 : 0);
