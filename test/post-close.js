'use strict';
// O1152 (the plan, section 3.11; the user, 2026-12-01: "stop the ranked settles at noon, no ranked after the close"): a ranked
// versus match BEGUN in a season's break settles as a quick one. The job tells it by its own clock: the key's note keeps pv, the
// end of the run before the one that first saw it (the pulse row's minute), when that run is near a close (seasonCloseNear);
// postCloseNote = that run ended an hour or more after a close (CLOSE_GRACE) and the key came before the next season opened.
//   [1] pure: postCloseNote / seasonCloseNear / quickOfMt (every ranked base, the ranked-seat mask, the party and guest bits)
//   [2] the real main() (SEASON_TABLE on a synthetic clock: season 0 closes 2026-12-31T04:00Z, season 1 opens 12:00Z), a ranked
//       FFA of three seen in one run and settled in the next:
//       - begun before the close (the run before ended 30 min before it): rated -- the points move, no post-close line
//       - begun in the break (the run before ended 85 min after the close): the points do not move, the career counts it as
//         quick, the log says post-close; its note kept pv
//       - a stall across the close (the run before ended 30 min before the close, this run 90 min after): rated (it may have begun
//         in the season)
//       - inside the hour of grace (the run before ended 35 min after the close): rated
//       - far from any close (the built-in table, 20 days before its close): the note keeps no pv (its shape as before O1152)
//   [3] a confession at a table begun in the break: no points fine (the leave itself as ever)
//   [M] mutations of validate.js, each must turn its check red
const fs = require('fs'), os = require('os'), path = require('path');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB.concat(['CATCH_UP', 'GAP_SHADOW', 'SPRINT_SHADOW', 'LEAVER_EASE', 'RULES_CFG_FILE'])) delete process.env[k];
process.env.RULES_CFG_FILE = path.join(os.tmpdir(), 'no-rules-cfg-' + process.pid, 'rules-cfg.json');   // O1247: never the live remote numbers (data; tools/run-tests.js)
process.env.STATE_SALT = 's';

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };
const J = JSON.stringify;
const MIN = 60000, RATING = 6, POINTS = 7, PULSE = 62;
const A = H.SID(5511), B = H.SID(5512), C = H.SID(5513), OPS = H.SID(5590);
const v = require(H.VALIDATE);
const U = v.SEASON_UNSCHEDULED;
const C1 = Date.parse('2026-12-31T04:00:00Z'), O1 = Date.parse('2026-12-31T12:00:00Z');
const TAB = [{ id: 1, prevClose: C1, start: O1 }, { id: 2, prevClose: Date.parse('2027-02-02T04:00:00Z'), start: Date.parse('2027-02-02T12:00:00Z') }, { id: 3, prevClose: U, start: U }];
const TABLE = J([{ id: 1, prevClose: '2026-12-31T04:00:00Z', start: '2026-12-31T12:00:00Z' }, { id: 2, prevClose: '2027-02-02T04:00:00Z', start: '2027-02-02T12:00:00Z' }]);
const iso = (ms) => new Date(ms).toISOString();

console.log('=== a ranked match begun in a season\'s break settles as quick (O1152) ===');
// ---- [1] pure ----
{
  const n = (pv, t0) => ({ t0, s: [], r: 0, c: 0, pv });
  const cases = [
    ['the run before ended 85 min after the close, first seen in the break', v.postCloseNote(n(C1 + 85 * MIN, C1 + 90 * MIN), TAB), true],
    ['... ended exactly 60 min after it', v.postCloseNote(n(C1 + 60 * MIN, C1 + 62 * MIN), TAB), true],
    ['... ended 59 min after it (the grace)', v.postCloseNote(n(C1 + 59 * MIN, C1 + 62 * MIN), TAB), false],
    ['... ended before the close (a stall across it)', v.postCloseNote(n(C1 - 30 * MIN, C1 + 90 * MIN), TAB), false],
    ['... first seen after the next season opened (a season 1 match)', v.postCloseNote(n(O1 - 5 * MIN, O1 + 1), TAB), false],
    ['a note with no pv', v.postCloseNote({ t0: C1 + 90 * MIN, s: [], r: 0, c: 0 }, TAB), false],
    ['no note', v.postCloseNote(null, TAB), false],
    ['an unscheduled row only', v.postCloseNote(n(C1 + 85 * MIN, C1 + 90 * MIN), [{ id: 1, prevClose: U, start: U }]), false],
  ];
  const wrong = cases.filter(([, r, w]) => r !== w).map(([k, r]) => k + ' -> ' + r);
  T('[1] postCloseNote: ' + cases.map((c) => c[0] + ' -> ' + c[2]).join(' / '), !wrong.length, wrong.join(' | '));
  T('[1] seasonCloseNear: a day before the close to a day after the opening; not a week before; nothing scheduled -> never',
    v.seasonCloseNear(C1 - 86400000, TAB) && v.seasonCloseNear(O1 + 86400000 - 1, TAB) && !v.seasonCloseNear(C1 - 86400000 - 1, TAB) && !v.seasonCloseNear(C1 - 7 * 86400000, TAB)
    && !v.seasonCloseNear(C1, [{ id: 1, prevClose: U, start: U }]));
  const q = [[2, 1], [4, 3], [6, 5], [9, 8], [1, 1], [3, 3], [2 | (1 << 4), 1 | (1 << 4)], [2 | (2 << 8), 1 | (2 << 8)], [1 | (0b000101 << 11), 1], [5 | (0b0011 << 11), 5], [6 | (1 << 18), 5 | (1 << 18)]];
  const qw = q.filter(([m, w]) => v.quickOfMt(m) !== w).map(([m, w]) => m + ' -> ' + v.quickOfMt(m) + ' want ' + w);
  T('[1] quickOfMt: every ranked base to its quick one, a quick code as it is, the ranked-seat mask cleared, the party / trio / guest bits kept', !qw.length, qw.join(' | '));
}
// ---- [2] the real main() ----
const XPN = (n) => ({ lastWinDay: 0, games: n, cm: { '1:0': [n, 500 * n, Math.ceil(n / 2), n] } });
// o: { now (the season clock of both runs), prev (the pulse row's minute before the first run, ms), table, script, conf (C confesses) }
function play(o) {
  const R2 = [A, B, C];
  const sc = R2.map((s, seat) => 6100 - 900 * seat);
  const S = R2.map((s, seat) => ({ sid: s, d: H.rec(0xB2, 2, 0x1153, seat, 0, false, R2, R2.map(() => 0)) }));
  const R = R2.map((s, seat) => ({ sid: s, d: H.rec(0xB1, 2, 0x1153, seat, seat + 1, seat === 0, R2, sc) }));
  const lp = { [A]: 2300, [B]: 2400, [C]: 2500 };
  const sk0 = { mu: 25, sigma: 2 };
  const skill = { [v.pid(A)]: sk0, [v.pid(B)]: sk0, [v.pid(C)]: sk0 };
  const xp = { [v.pid(A)]: XPN(40), [v.pid(B)]: XPN(40), [v.pid(C)]: XPN(40) };
  // the job's own clock (Date.now: the note's t0) stands at the synthetic season clock (SEASON_NOW), as on the live job where they are
  //   one clock -- before, the job ran on the wall clock, so "first seen before the next season opened" held only while the real date
  //   was before 2026-12-31 (the nightly clock run went red at +35 days, 2027-01-09); H.clockEnv stacks on any shift that run puts on
  //   this process
  const env = Object.assign({ SEASON_NOW: iso(o.now), RULES_CFG_FILE: path.join(os.tmpdir(), 'post-close-no-cfg.json') }, H.clockEnv((o.now - Date.now()) / 1000));
  if (o.table !== false) env.SEASON_TABLE = TABLE;
  const boards = (recs, pulseMin) => H.shardBoards(recs, [{ id: 5, name: 'progress', entries: [] }, { id: RATING, name: 'rating', entries: [] },
    { id: POINTS, name: 'points', entries: Object.keys(lp).map((s) => ({ steamID: s, score: lp[s] })) }, { id: 8, name: 'cp_bank', entries: [] },
    { id: 61, name: 'version_gate', entries: [{ steamID: OPS, score: 1 }] }, { id: PULSE, name: 'cron_pulse', entries: [{ steamID: OPS, score: pulseMin }] }]);
  const rs = [];
  let state = null;
  const second = o.conf ? S.concat(R.slice(0, 2)) : S.concat(R);
  // the first run reads the starts (the pulse says the run before ended at prev); the second, 6 min later, the results
  const plan = [[0, S, Math.floor(o.prev / MIN)], [6 * MIN, second, Math.floor((o.now - 1 * MIN) / MIN)]];
  if (o.conf) {   // seat 2 wrote only its start: the conviction's timeline of test/leave-ladder.js [3] (the leave confirmed after LEAVE_CONFIRM_MS)
    const pmN = Math.floor((o.now - 1 * MIN) / MIN);
    plan.splice(1, 1, [12 * MIN, second, pmN], [6 * MIN, second, pmN], [6 * MIN, second, pmN], [v.LEAVE_CONFIRM_MS - 23 * MIN, second, pmN]);
  }
  for (const [ms, recs, pm] of plan) {
    const r = H.runCron(boards(recs, pm), state ? H.advance(state, ms) : { SKILL_FILE: skill, XP_FILE: xp }, env, o.script || null, 'post-close');
    rs.push(r); state = r.state;
    if (r.code !== 0) break;
  }
  const m = { rs, last: rs[rs.length - 1], key: H.keyOf(S[0].d), out: rs.map((x) => x.out).join(''), lp };
  m.note = () => (rs[0].state.STARTS_FILE || {})['~' + m.key] || null;
  m.settled = rs.every((r) => r.code === 0) && new Set(m.last.state.PROCESSED_FILE || []).has(m.key);
  m.pts = (sid) => { const w = [].concat(...rs.map((r) => H.postsOf(r, POINTS, sid))); return w.length ? w[w.length - 1].score : null; };
  m.cm = (sid) => J(((m.last.state.XP_FILE || {})[v.pid(sid)] || {}).cm || null);
  return m;
}
const pre = play({ now: C1 - 30 * MIN, prev: C1 - 35 * MIN });
const brk = play({ now: C1 + 90 * MIN, prev: C1 + 85 * MIN });
const stall = play({ now: C1 + 90 * MIN, prev: C1 - 30 * MIN });
const grace = play({ now: C1 + 40 * MIN, prev: C1 + 35 * MIN });
const far = play({ now: C1 - 20 * 1440 * MIN, prev: C1 - 20 * 1440 * MIN - 5 * MIN, table: false });   // O1152 schedule: the built-in table closes at C1 too, so 20 days before it
{
  T('[2] begun before the close: settled, rated (the points of all three move), no post-close line', pre.settled && pre.pts(A) > 2300 && pre.pts(C) < 2500 && !/post-close/.test(pre.out), J([pre.pts(A), pre.pts(B), pre.pts(C)]));
  T('[2] begun in the break (the run before ended 85 min after the close): settled, no points move, the log says post-close; its note kept pv',
    brk.settled && brk.pts(A) === null && brk.pts(B) === null && brk.pts(C) === null && new RegExp('  post-close ' + brk.key + ': begun after the season closed').test(brk.out) && brk.note() && brk.note().pv === Math.floor((C1 + 85 * MIN) / MIN) * MIN,
    J([brk.pts(A), brk.note()]) + ' / ' + brk.out.slice(-300));
  T('[2] ... the career counts it in a quick cell, not a ranked one (the rated table\'s cells differ)', brk.settled && brk.cm(A) !== pre.cm(A) && !/"2:/.test(brk.cm(A)), brk.cm(A) + ' / ' + pre.cm(A));
  T('[2] a stall across the close (the run before ended 30 min before it): rated', stall.settled && stall.pts(A) > 2300 && !/post-close/.test(stall.out), J([stall.pts(A), stall.note()]));
  T('[2] inside the hour of grace (the run before ended 35 min after the close): rated', grace.settled && grace.pts(A) > 2300 && !/post-close/.test(grace.out), J([grace.pts(A), grace.note()]));
  T('[2] far from any close (the built-in table, 20 days before its close): the note keeps no pv (the shape of before), rated', far.settled && far.pts(A) > 2300 && far.note() && !('pv' in far.note()), J(far.note()));
}
// ---- [3] a confession at a table begun in the break ----
{
  // C writes no result and confesses an abandon (a confession record: the job's own lane) -- a ranked leave fines his points; a
  //   match begun in the break fines none. The lane reads the same appliesLpFn the settle's quick code reads.
  const lvPre = play({ now: C1 - 30 * MIN, prev: C1 - 35 * MIN, conf: true }), lvBrk = play({ now: C1 + 90 * MIN, prev: C1 + 85 * MIN, conf: true });
  T('[3] a leaver (C wrote no result) at a ranked table: begun before the close his points are fined; begun in the break nobody\'s points move (no fine)',
    lvPre.settled && lvPre.pts(C) !== null && lvPre.pts(C) < 2500 && lvBrk.settled && lvBrk.pts(C) === null && lvBrk.pts(A) === null && /post-close/.test(lvBrk.out),
    J([lvPre.settled, lvPre.pts(C), lvBrk.settled, lvBrk.pts(C), lvBrk.pts(A)]) + ' / ' + lvPre.out.slice(-200));
  const SRC = H.SRC;
  T('[3] the confession lane asks with the key: appliesLpFn(mt, seat, m) is no ranked seat for a match begun in a season\'s break', /opts\.appliesLpFn\(c\.mt \| 0, confSeatOf\(c\), c\.m\)/.test(SRC)
    && /appliesLpFn: \(mt, seat, m\) => !\(m && postCloseNote\(startsPending\['~' \+ m\]\)\) && seatAppliesLp\(mt, seat\),/.test(SRC));
}
// ---- [M] mutations ----
const ROOT = H.ROOT.replace(/\\/g, '/');
function mutant(good, badS) {
  let m = fs.readFileSync(path.join(H.ROOT, 'validate.js'), 'utf8');
  if (m.indexOf(good) < 0) throw new Error('mutation anchor missing: ' + good.slice(0, 80));
  m = m.split(good).join(badS).replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/__dirname/g, JSON.stringify(ROOT));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'post-close-mut-'));
  const p = path.join(dir, 'validate.js'); fs.writeFileSync(p, m);
  return { path: p, mod: () => { delete require.cache[p]; return require(p); }, done: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} } };
}
const caught = (label, good, badS, redFn) => {
  let mu = null, red = false, why = '';
  try { mu = mutant(good, badS); red = !!redFn(mu); } catch (e) { why = String(e && e.message); }
  finally { if (mu) mu.done(); }
  T('[M] mutation caught: ' + label, red, why);
};
caught('the settle ignores the break (a match begun in it rated)', 'const postClose = anyAppliesLp(g[0].d[2] | 0) && postCloseNote(', 'const postClose = false && postCloseNote(',
  (mu) => { const r = play({ now: C1 + 90 * MIN, prev: C1 + 85 * MIN, script: mu.path }); return r.pts(A) !== null; });
caught('no grace (a match first seen just after the close taken as begun in the break)', 'pv >= r.prevClose + SEASON_FINAL.GRACE_MS && (t0 < r.start', 'pv >= r.prevClose && (t0 < r.start',
  (mu) => { const r = play({ now: C1 + 40 * MIN, prev: C1 + 35 * MIN, script: mu.path }); return r.pts(A) === null; });
caught('the run\'s own time in place of the end of the run before (a stall across the close strips the match)', 'SEEN_PV = (pulsePrevMin != null && seasonCloseNear(seasonNowMs())) ? pulsePrevMin * 60000 : null;', 'SEEN_PV = (pulsePrevMin != null && seasonCloseNear(seasonNowMs())) ? seasonNowMs() : null;',
  (mu) => { const r = play({ now: C1 + 90 * MIN, prev: C1 - 30 * MIN, script: mu.path }); return r.pts(A) === null; });
caught('the confession lane without the key', 'opts.appliesLpFn(c.mt | 0, confSeatOf(c), c.m)', 'opts.appliesLpFn(c.mt | 0, confSeatOf(c))',
  (mu) => !/opts\.appliesLpFn\(c\.mt \| 0, confSeatOf\(c\), c\.m\)/.test(fs.readFileSync(mu.path, 'utf8')));

console.log(failN ? ('post-close: ' + failN + ' FAIL') : 'post-close: all ok');
process.exit(failN ? 1 : 0);
