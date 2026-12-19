'use strict';
// O1152 segment C (2026-12-04, the coordinator 17:2x): the decay in force, through the real job (stubbed Steam). The rule is
// points-plan.js decayJudgeOf (test/decay-rules.js); the shadow and its wiring test/decay-shadow.js. Season 1 day 6 (the first
// days a decay can take points are from 2027-01-05 20:00 Beijing on).
//   [1] in force: the version gate at the package is seen and latched; versus: the one short of three loses 50 through his points
//       write (score 6400 -> 6350, receipt DECAY_MH -50 with LEAVE on his row); endless: the chain memory 7000 -> 6950 and the row
//       goes out with it (receipt + the countdown tail, diamond and up); one never shown the tail (versus: never stamped in force;
//       endless: no tail on his row) is held 'notail'
//   [2] not in force: the gate under the package (or none), season 0, SEASON_DECAY=shadow -> the posts of SEASON_DECAY=off
//   [3] once a day: a run cut right after its first decay write leaves the day marked -- the next run that day takes nothing more
//   [4] a failed decay write waits as his row; the next day's decay builds on it (6350 -> 6300 while the board still reads 6400)
//   [5] a settle in the next run builds on the decayed row (Steam still answering the row of before): 50 under the same settle
//       without the decay
//   [6] a run that settles a match of his and judges the day: he is held ('settling'), his settle write goes out as ever
//   [7] day after day through the real job: 6400 -> 6350 ... -> 6121 (his tier's line + 121), then nothing more
//   [8] the rating row of a ranked settle while in force carries the countdown tail (10 ints, the settle's minute)
//   [9] the same evening judged again on an older state: the receipt on his row names the evening, nothing more is taken
//   [10] a recovery layer (no GITHUB_ACTIONS) in force: nothing taken on either board, the day marked, the tails kept
//   [M] mutations: the day marker saved after the writes / the settling hold gone / the notail hold gone / in force without
//       the gate -> red
// Usage: node test/decay-live.js
const fs = require('fs'), os = require('os'), path = require('path');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB.concat(['DECAY_STATE_FILE', 'DECAY_MIN_GATE'])) delete process.env[k];
process.env.STATE_SALT = 's';
const v = require(H.VALIDATE);
const PP = require(path.join(H.ROOT, 'points-plan.js'));

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const J = JSON.stringify;
const clone = (o) => JSON.parse(J(o));
const DAY = 86400000, MIN = 60000;
const S1 = Date.UTC(2026, 11, 31, 12);
const min = (ms) => Math.floor(ms / MIN);
const NOW6 = S1 + 6 * DAY + 2 * 3600000 + 5 * MIN;   // the day is judged JUDGE_LAG_MS (2 h) after it began (segment 129 P2)
const at = (ms) => ({ SEASON_NOW: new Date(ms).toISOString(), DECAY_MIN_GATE: '2026121701' });   // the gate number named (its secret); [2] unsets it
const GATE = 2026121701;

const RATING = 6, POINTS1 = 31, ENDL1 = 32, VGATE = 40;
const ring = (n) => [0, 0, 0, 0, 0, 0, 0xC6, n].concat(Array.from({ length: n }, (_, i) => [7000 + i, 20, (PP.RULES_VER << 8)]).flat());
const A = H.SID(7101), A2 = H.SID(7102), B = H.SID(7103), C = H.SID(7104), E = H.SID(7105), E2 = H.SID(7106), F = H.SID(7107), P = H.SID(7108), G = H.SID(7109), U = H.SID(7110);
const elpRow = (lp, tail) => PP.elpRowDetails({ n: 5, tier: PP.lpTierIdx(lp), placed: 1, h: {}, dk: tail ? [] : null }, []);
const rows0 = () => ({
  // U: first on the board, still placing (one settled match): takes no place in the top (the board page's count, season-iface 10)
  points: [{ steamID: U, score: 9000, details: ring(1) }, { steamID: A, score: 6400, details: ring(4) }, { steamID: A2, score: 6380, details: ring(4) }, { steamID: B, score: 6300, details: ring(4) }, { steamID: C, score: 6060, details: ring(4) }],
  endless: [{ steamID: E, score: 7000, details: elpRow(7000, true) }, { steamID: E2, score: 6950, details: elpRow(6950, false) }, { steamID: F, score: 6900, details: elpRow(6900, true) }],
});
const boardsOf = (rows, recs, gate) => H.shardBoards(recs || [], [{ id: 5, name: 'progress', entries: [] }, { id: RATING, name: 'rating', entries: [] }, { id: 7, name: 'points', entries: [] },
  { id: POINTS1, name: 'points_s1', entries: rows.points.map((e) => Object.assign({}, e)) }, { id: ENDL1, name: 'endless_rating_all_s1', entries: rows.endless.map((e) => Object.assign({}, e)) },
  { id: 8, name: 'cp_bank', entries: [] }].concat(gate === null ? [] : [{ id: VGATE, name: 'version_gate', entries: [{ steamID: G, score: gate == null ? GATE : gate }] }]));
const decay0 = () => ({ v: 1, since: S1 - 3 * DAY, vs: {
  [v.pid(A)]: { s: 1, n: 9, m: [], lv: 1 }, [v.pid(A2)]: { s: 1, n: 9, m: [] },
  [v.pid(B)]: { s: 1, n: 9, m: [min(NOW6 - DAY), min(NOW6 - 2 * DAY), min(NOW6 - 3 * DAY)], lv: 1 }, [v.pid(C)]: { s: 1, n: 9, m: [], lv: 1 } }, day: {} });
const allE = (lp) => ({ lp, placed: 1, seedRun: null, n: 5, ring: [], t: 0 });
const solo0 = () => ({ hist: {
  [v.pid(E) + '|all|1']: allE(7000), [v.pid(E2) + '|all|1']: allE(6950), [v.pid(F) + '|all|1']: allE(6900),
  [v.pid(F) + '|solo|1']: { best: [0, 0], runs: [[11, 5, NOW6 - DAY, 1, 0, 0, NOW6 - DAY], [12, 5, NOW6 - 2 * DAY, 1, 0, 0, NOW6 - 2 * DAY], [13, 5, NOW6 - 3 * DAY, 1, 0, 0, NOW6 - 3 * DAY]], old: [], t: 0 } } });
const posts = (r, id, sid) => H.postsOf(r, id, sid);
const decayRec = (det) => { const e = PP.lpDetailsOf(det || []).ring.find((x) => x.mh === PP.DECAY_MH); return e ? { delta: e.delta, low: e.flags & 0xff } : null; };
const keyPosts = (r) => r.posts.filter((p) => !/cron_pulse|FindOrCreate|details=%cc%00%00%00/.test(p.url + p.body)).map((p) => p.url + ' ' + p.body).sort();
const lines = (out) => out.split('\n').filter((l) => /^decay(-shadow)? (versus|endless) /.test(l));
const run1 = (files, env, script, rows, recs, gate) => H.runCron(boardsOf(rows || rows0(), recs, gate), files, Object.assign(at(NOW6), env || {}), script || null, 'decay-live');

// ---- [1] in force ----
function case1(script) {
  const r = run1({ DECAY_STATE_FILE: decay0(), SOLO_FILE: solo0() }, null, script);
  const pa = posts(r, POINTS1, A), pe = posts(r, ENDL1, E);
  const st = r.state.DECAY_STATE_FILE || {}, solo = r.state.SOLO_FILE || {};
  const ce = (solo.hist || {})[v.pid(E) + '|all|1'] || {};
  return { r, pa, pe, st, ce,
    vsOk: pa.length === 1 && pa[0].score === 6350 && J(decayRec(pa[0].details)) === J({ delta: -50, low: 4 }) && posts(r, POINTS1, A2).length === 0 && posts(r, POINTS1, B).length === 0 && posts(r, POINTS1, C).length === 0,
    enOk: ce.lp === 6950 && (ce.ring || []).some((x) => x.mh === PP.DECAY_MH && x.delta === -50 && (x.flags & 0xff) === 4)
      && pe.length === 1 && pe[0].score === 6950 && (() => { const o = PP.elpRowOf(pe[0].details); return !!(o && o.decay && o.ring.some((x) => x.mh === PP.DECAY_MH && x.delta === -50 && (x.flags & 0xff) === 4)); })()
      // E2 keeps his points; the first run in force gives his diamond row its tail (the row goes out at the same score)
      && ((solo.hist || {})[v.pid(E2) + '|all|1'] || {}).lp === 6950 && posts(r, ENDL1, E2).every((p) => p.score === 6950 && !!PP.elpRowOf(p.details).decay),
    held: lines(r.out) };
}
{
  const c = case1(null);
  T('[1] the version gate at the package: latched in the decay state, the run in force', c.r.code === 0 && c.st.gate === GATE && /decay: the version gate stands at 2026121701 -- in force/.test(c.r.out), c.r.out.slice(-800));
  T('[1] versus: 6400 -> 6350 through his points write, the receipt DECAY_MH -50 with LEAVE; the one never shown the tail held, met / floor untouched', c.vsOk && c.held.some((l) => / versus season 1 day 6: .*1 lose .*held: .*notail 1/.test(l) && /in force/.test(l)), J(c.pa.map((p) => [p.score, decayRec(p.details)])) + ' ' + J(c.held));
  T('[1] places count the placed only: the row still placing above him takes none (4 of 5 rows in the top, he is #1), and is never taken',
    c.held.some((l) => new RegExp(' versus season 1 day 6: top 4 read, 1 lose \\[#1 ' + v.pid(A).slice(0, 8) + ' 6400 -> 6350').test(l)) && posts(c.r, POINTS1, U).length === 0, J(c.held));
  T('[1] endless: the chain memory 7000 -> 6950 with the receipt, the row goes out with it (receipt + tail); the row without a tail held', c.enOk && c.held.some((l) => / endless season 1 day 6: .*1 lose .*held: .*notail 1/.test(l)), J([c.ce, c.pe.map((p) => p.score)]) + ' ' + J(c.held));
}
// ---- [2] not in force ----
{
  const off = run1({ DECAY_STATE_FILE: decay0(), SOLO_FILE: solo0() }, { SEASON_DECAY: 'off' });
  const under = run1({ DECAY_STATE_FILE: decay0(), SOLO_FILE: solo0() }, null, null, null, null, 2026120202);
  const none = run1({ DECAY_STATE_FILE: decay0(), SOLO_FILE: solo0() }, null, null, null, null, null);
  const sh = run1({ DECAY_STATE_FILE: decay0(), SOLO_FILE: solo0() }, { SEASON_DECAY: 'shadow' });
  const typo = run1({ DECAY_STATE_FILE: decay0(), SOLO_FILE: solo0() }, { SEASON_DECAY: 'of' });
  const offNone = run1({ DECAY_STATE_FILE: decay0(), SOLO_FILE: solo0() }, { SEASON_DECAY: 'off' }, null, null, null, null);
  const same = (r, o) => r.code === 0 && J(keyPosts(r)) === J(keyPosts(o || off)) && lines(r.out).every((l) => /^decay-shadow /.test(l)) && !(r.state.DECAY_STATE_FILE || {}).gate;
  T('[2] the gate under the package / no gate board / SEASON_DECAY=shadow / a typo (of): the shadow only, the posts of SEASON_DECAY=off', same(under) && same(none, offNone) && same(sh) && same(typo) && lines(under.out).length === 2,
    J([under, none, sh, typo].map((r) => [r.code, keyPosts(r).length, lines(r.out).length])) + ' off ' + keyPosts(off).length + ' / ' + keyPosts(offNone).length);
  // the coordinator 12-04 18:2x: DECAY_MIN_GATE unset (or not a number) = the package that shows the decay not named yet -> never in force
  const unset = run1({ DECAY_STATE_FILE: decay0(), SOLO_FILE: solo0() }, { DECAY_MIN_GATE: '' }), junk = run1({ DECAY_STATE_FILE: decay0(), SOLO_FILE: solo0() }, { DECAY_MIN_GATE: 'x' });
  T('[2] DECAY_MIN_GATE unset or junk, the version gate at the package: the shadow only (the cautious default), the posts of SEASON_DECAY=off',
    same(unset) && same(junk) && /DECAY_MIN_GATE is not set/.test(unset.out), J([unset, junk].map((r) => [r.code, keyPosts(r).length, lines(r.out).length])));
  const s0 = H.runCron(boardsOf(rows0()), { DECAY_STATE_FILE: Object.assign(decay0(), { since: Date.UTC(2026, 10, 20) }) }, at(Date.UTC(2026, 11, 20, 12, 5)), null, 'decay-live');
  T('[2] season 0 (the founding season, 12-20): never in force (no gate latched, no decay write)', s0.code === 0 && !(s0.state.DECAY_STATE_FILE || {}).gate && posts(s0, POINTS1, A).length === 0 && !/O1152, in force/.test(s0.out));
}
// ---- [3] once a day ----
function case3(script) {
  const r0 = run1({ DECAY_STATE_FILE: decay0(), SOLO_FILE: solo0() }, { STUB_EXIT_ON: J(['leaderboardid=' + POINTS1 + '&steamid=' + A]) }, script);
  const r1 = H.runCron(boardsOf(rows0()), H.advance(r0.state, 5 * MIN), at(NOW6 + 5 * MIN), script || null, 'decay-live');
  return { r0, r1, first: posts(r0, POINTS1, A).length, again: posts(r1, POINTS1, A).length };
}
{
  const c = case3(null);
  // (the cut came in the versus step: the endless board's day is still to be judged, and the next run does it)
  T('[3] a run cut right after its first decay write: the day was marked before it, the next run that day takes nothing more on that board', c.first === 1 && c.r1.code === 0 && c.again === 0
    && !lines(c.r1.out).some((l) => /^decay versus /.test(l)) && lines(c.r1.out).some((l) => /^decay endless season 1 day 6: /.test(l)),
    J([c.first, c.again, lines(c.r1.out)]));
}
// ---- [4] a failed write waits, the next day builds on it ----
{
  const r0 = run1({ DECAY_STATE_FILE: decay0(), SOLO_FILE: solo0() }, { STUB_FAIL_POST: J({ points_s1: 500 }) });
  const w = ((r0.state.PENDING_WRITES_FILE || {})[v.pid(A)] || {}).w || null;
  const r1 = H.runCron(boardsOf(rows0()), H.advance(r0.state, DAY), at(NOW6 + DAY), null, 'decay-live');
  const p1 = posts(r1, POINTS1, A);
  T('[4] a failed decay write waits as his row (6350 + its receipt); the next day builds on it: 6300 while the board still reads 6400',
    r0.code === 0 && w && (w.v | 0) === 6350 && J(decayRec(w.d)) === J({ delta: -50, low: 4 }) && r1.code === 0 && p1.length === 1 && p1[0].score === 6300 && J(decayRec(p1[0].details)) === J({ delta: -100, low: 4 }),
    J([w && w.v, p1.map((p) => [p.score, decayRec(p.details)])]) + ' ' + r1.out.slice(-500));
}
// ---- [5] / [6] settles ----
function match(mt, hash, ros) {
  const sc = ros.map((_, i) => 6000 - 1000 * i);
  const S = ros.map((s, seat) => ({ sid: s, d: H.rec(0xB2, mt, hash, seat, 0, false, ros, sc) }));
  const R = ros.map((s, seat) => ({ sid: s, d: H.rec(0xB1, mt, hash, seat, seat + 1, seat === 0, ros, sc) }));
  return { S, R, all: S.concat(R), mh: hash | 0 };
}
{
  const m = match(2, 0x71501, [A, P]);
  const settle = (decayOn) => {
    // the decay's run sees no start of his (a start not settled yet holds him that day: segment 129 P2, decay-shadow.js [7] / [8]);
    //   his match starts in the next run (the day already judged) and settles in the one after
    const env = decayOn ? {} : { SEASON_DECAY: 'shadow' };
    const r0 = run1({ DECAY_STATE_FILE: decay0(), SOLO_FILE: solo0() }, decayOn ? null : env, null, null, null);
    const rS = H.runCron(boardsOf(rows0(), m.S), H.advance(r0.state, 5 * MIN), Object.assign(at(NOW6 + 5 * MIN), env), null, 'decay-live');
    const r1 = H.runCron(boardsOf(rows0(), m.all), H.advance(rS.state, 5 * MIN), Object.assign(at(NOW6 + 10 * MIN), env), null, 'decay-live');
    const pa = posts(r1, POINTS1, A).filter((p) => PP.receiptOf(p.details, m.mh));
    return { r0, r1, pa, decayed: posts(r0, POINTS1, A).length };
  };
  const on = settle(true), sh = settle(false);
  T('[5] a settle in the next run builds on the decayed row (Steam still reads 6400): 50 under the same settle without the decay, the decay receipt kept',
    on.decayed === 1 && sh.decayed === 0 && on.pa.length === 1 && sh.pa.length === 1 && on.pa[0].score === sh.pa[0].score - 50 && !!decayRec(on.pa[0].details) && /\[stale-read\] points/.test(on.r1.out),
    J([on.pa.map((p) => p.score), sh.pa.map((p) => p.score)]) + ' ' + on.r1.out.slice(-400));
}
function case6(script) {
  const m = match(2, 0x71601, [A, P]);
  // the starts' run: today already judged on both boards (nothing taken); then the day's markers cleared: the settling run judges it
  const r0 = H.runCron(boardsOf(rows0(), m.S), { DECAY_STATE_FILE: Object.assign(decay0(), { day: { '1:versus': 6, '1:endless': 6 } }), SOLO_FILE: solo0() }, at(NOW6), script || null, 'decay-live');
  const st0 = H.advance(r0.state, 5 * MIN);
  st0.DECAY_STATE_FILE = Object.assign(clone(st0.DECAY_STATE_FILE || decay0()), { day: {} });
  const r1 = H.runCron(boardsOf(rows0(), m.all), st0, at(NOW6 + 5 * MIN), script || null, 'decay-live');
  const pa = posts(r1, POINTS1, A);
  return { r1, pa, mh: m.mh };
}
{
  const c = case6(null);
  T('[6] a run that settles a match of his and judges the day: held (settling), his one points write is the settle\'s, no decay receipt',
    c.r1.code === 0 && c.pa.length === 1 && !!PP.receiptOf(c.pa[0].details, c.mh) && !decayRec(c.pa[0].details) && lines(c.r1.out).some((l) => / versus season 1 day 6: .*held: .*settling 1/.test(l)),
    J(c.pa.map((p) => [p.score, decayRec(p.details)])) + ' ' + J(lines(c.r1.out)));
  const ce = (((c.r1.state.SOLO_FILE || {}).hist || {})[v.pid(E) + '|all|1']) || {};
  T('[6] the same settling run\'s endless decay reaches the saved chain memory (7000 -> 6950 with its receipt)', ce.lp === 6950 && (ce.ring || []).some((x) => x.mh === PP.DECAY_MH && x.delta === -50), J(ce));
}
// ---- [7] day after day ----
{
  const rows = rows0();
  let state = { DECAY_STATE_FILE: decay0(), SOLO_FILE: solo0() };
  const seen = [];
  for (let d = 0; d < 8; d++) {
    const r = H.runCron(boardsOf(rows), d ? H.advance(state, DAY) : state, at(NOW6 + d * DAY), null, 'decay-live');
    state = r.state;
    for (const p of posts(r, POINTS1, A)) { seen.push(p.score); const e = rows.points.find((x) => x.steamID === A); e.score = p.score; e.details = p.details; }
    if (r.code !== 0) { seen.push('exit ' + r.code); break; }
  }
  T('[7] day after day through the real job: 6350, 6300, 6250, 6200, 6150, 6121 (his tier\'s line + 121), then nothing more', J(seen) === J([6350, 6300, 6250, 6200, 6150, 6121]), J(seen));
}
// ---- [9] the same evening judged on an older state ----
function case9(script) {   // the job judged and its state was lost (a run cut before its persist step, a recovery layer on an older mirror): the row says it
  const rows = rows0(), before = { DECAY_STATE_FILE: decay0(), SOLO_FILE: solo0() };
  const r0 = run1(before, null, script, rows), p0 = posts(r0, POINTS1, A); const e = rows.points.find((x) => x.steamID === A); e.score = p0[0].score; e.details = p0[0].details;
  const r1 = H.runCron(boardsOf(rows), before, at(NOW6 + 10 * MIN), script || null, 'decay-live'), r2 = H.runCron(boardsOf(rows), H.advance(r0.state, DAY), at(NOW6 + DAY), script || null, 'decay-live');
  return [p0[0].score, posts(r1, POINTS1, A).length, posts(r2, POINTS1, A).map((p) => p.score).join()].join('/');
}
{ const c = case9(null); T('[9] the same evening judged again on the state of before it: nothing more (his receipt names the evening); the next evening takes on', c === '6350/0/6300', c); }
// ---- [10] a recovery layer ----
function case10(script) {
  const r = run1({ DECAY_STATE_FILE: decay0(), SOLO_FILE: solo0() }, { GITHUB_ACTIONS: '' }, script), back = H.runCron(boardsOf(rows0()), H.advance(r.state, 10 * MIN), at(NOW6 + 10 * MIN), script || null, 'decay-live');
  const lp = (((r.state.SOLO_FILE || {}).hist || {})[v.pid(E) + '|all|1'] || {}).lp, e2 = posts(r, ENDL1, E2);
  return [r.code, posts(r, POINTS1, A).length, lp, J(r.state.DECAY_STATE_FILE.day), e2.length > 0 && e2.every((p) => !!PP.elpRowOf(p.details).decay), posts(back, POINTS1, A).length, (r.out.match(/this is not the main chain/g) || []).length].join(' ');
}
const WANT10 = '0 0 7000 {"1:versus":6,"1:endless":6} true 0 2';
{ const c = case10(null); T('[10] a recovery layer in force: nothing taken on either board, the day marked so the main chain does not make it up, the tails kept', c === WANT10, c); }
// ---- [8] the rating row's tail ----
{
  const Q = H.SID(7201), m = match(2, 0x72001, [Q, P]), t0 = NOW6 + 2 * 3600000;
  const r0 = run1({ DECAY_STATE_FILE: decay0(), SOLO_FILE: solo0() }, null, null, null, m.S);
  const r1 = H.runCron(boardsOf(rows0(), m.all), H.advance(r0.state, 2 * 3600000), at(t0), null, 'decay-live');
  const pq = posts(r1, RATING, Q), d = pq.length ? pq[pq.length - 1].details : null, rd = d ? PP.ratingDetailsOf(d) : null;
  const sk = ((r1.state.SKILL_FILE || {})[v.pid(Q)]) || {};
  T('[8] a ranked settle while in force: his rating row carries the tail (10 ints, the settle run\'s minute), his saved skill entry keeps it (a rating write that waits is rebuilt from it)',
    r1.code === 0 && d && d.length === 10 && rd && J(rd.decay) === J([min(t0)]) && rd.sprint === 0 && J(sk.dk) === J({ s: 1, m: [min(t0)] }), J(d) + ' ' + J(sk.dk) + ' ' + r1.out.slice(-300));
}

// ---- [M] mutations ----
{
  const ROOT = H.ROOT.replace(/\\/g, '/');
  const mutant = (pairs) => {
    let m = fs.readFileSync(H.VALIDATE, 'utf8');
    for (const [a, b] of pairs) { if (m.indexOf(a) < 0) throw new Error('mutation anchor missing: ' + a.slice(0, 80)); m = m.split(a).join(b); }
    m = m.replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/__dirname/g, JSON.stringify(ROOT));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'decay-live-mut-')), p = path.join(dir, 'validate.js');
    fs.writeFileSync(p, m);
    return { p, done: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} } };
  };
  const caught = (label, pairs, red) => {
    let mu = null;
    try { mu = mutant(pairs); T('[M] ' + label, red(mu.p)); } catch (e) { bad('[M] ' + label + ': ' + e.message); } finally { if (mu) mu.done(); }
  };
  caught('the day marker saved only after the writes -> [3] takes again', [["        if (live) { if (!saveDecayState(ds)) { ghWarn('decay ' + mode + ': the day marker did not save -- nothing taken today (O1152)'); continue; } dirty = false; }\n", '']],
    (p) => case3(p).again > 0);
  caught('the settling hold gone -> [6] the decay write goes out too', [["(decayHold && decayHold.has(sid)) ? 'settling' : ", '']],
    (p) => { const c = case6(p); return c.pa.length !== 1 || !!decayRec(c.pa[c.pa.length - 1].details) || c.pa.length > 1; });
  caught('the evening on the receipt not read -> [9] taken twice', [["decayShadow.dayOfRow(row.det) >= day ? 'landed' : (decayHold && decayHold.has(sid)) ? 'settling' : !decayShadow", "(decayHold && decayHold.has(sid)) ? 'settling' : !decayShadow"]],
    (p) => case9(p) !== '6350/0/6300');
  caught('a recovery layer takes as the main chain does -> [10]', [['if (live && !MAIN_CHAIN) {', 'if (false) {']], (p) => case10(p) !== WANT10);
  caught('the notail hold gone -> [1] the one never shown the tail loses too', [["!decayShadow.versusTailed(ds, k) ? 'notail' : ", '']],
    (p) => posts(case1(p).r, POINTS1, A2).length > 0);
  caught('places by the raw board position (a row still placing takes one) -> [1] he is #2', [['          return placed ? Object.assign({}, e, { rank: ++n }) : null; }).filter((e) => e && e.rank <= D.TOP); }', '          return Object.assign({}, e, { rank: ++n }); }).filter((e) => e && e.rank <= D.TOP); }']],
    (p) => !lines(case1(p).r.out).some((l) => new RegExp('\\[#1 ' + v.pid(A).slice(0, 8)).test(l)));
  caught('DECAY_MIN_GATE unset reads as the season package again -> [2] the unset case takes points', [['Number.isFinite(n) && n > 0) ? n : Infinity; })();', 'Number.isFinite(n) && n > 0) ? n : RUSH_MIN_GATE; })();']],
    (p) => posts(run1({ DECAY_STATE_FILE: decay0(), SOLO_FILE: solo0() }, { DECAY_MIN_GATE: '' }, p), POINTS1, A).length > 0);
  caught('in force without the gate -> [2] the gate under the package takes points', [['        if (Number(ds.gate) >= DECAY_MIN_GATE) { DECAY_LIVE = true; DECAY_SEASON = s0.id; }', '        if (true) { DECAY_LIVE = true; DECAY_SEASON = s0.id; }']],
    (p) => posts(run1({ DECAY_STATE_FILE: decay0(), SOLO_FILE: solo0() }, null, p, null, null, 2026120202), POINTS1, A).length > 0);
}

console.log(failN ? ('decay-live: ' + failN + ' FAIL') : 'decay-live: all ok');
process.exit(failN ? 1 : 0);
