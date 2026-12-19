'use strict';
// O1324 part B: the founding season (season 0) judged before its close, the versus points board only. The rule and its holds:
// decay-shadow.js judgeTopS0; its round: validate.js decayRoundS0; the switch: the workflow's DECAY_S0 line (shipped '' = off).
//   [1] the DECAY_S0 line: '' off; seven whole numbers in range; anything else off with a reason
//   [2] pure: short of the games loses, enough does not (the window's edge exact), never under his tier's line + 121, not under
//       <from>, the top only, held: unseen / warm-up (the window's first instant before the state began) / closing
//   [3] the real job, hour by hour from a push on 12-22 10:00 Beijing: nobody loses before 12-27 22:00, then the one who plays
//       nothing at all loses four times before the close; who settled three in five days loses nothing; the season's numbers of the
//       days before the push are never read against anyone
//   [4] off (the shipped line) = the job without the decay: the same posts and the same state files but the decay's own
//   [5] season 1: with the line on every post and state file is that of the line off (in force and shadow; early, middle, closing week)
//   [6] the holds and the order of the writes: a match of his not settled yet, a settle of the same run, the day marker first,
//       a failed write waits, a failed read leaves the day open, the secret SEASON_DECAY=shadow stops it
//   [8] he played but it does not show (the ops route's two questions, 12-20): a match not settled, whenever in the window it began and
//       whatever it waits for, a match the job closed without counting it (the results disagree, a record never came: two hours on), a job that stood still, a shard not read in full -> nobody loses for it
//   [7] the workflow line, the rules file's own decay numbers as season 1 reads them
//   [M] mutations -> red
// Usage: node test/decay-s0.js
const fs = require('fs'), os = require('os'), path = require('path');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB.concat(['DECAY_STATE_FILE', 'DECAY_MIN_GATE', 'SEASON_DECAY', 'DECAY_S0'])) delete process.env[k];
process.env.STATE_SALT = 's';
const v = require(H.VALIDATE);
const PP = require(path.join(H.ROOT, 'points-plan.js'));
const DS = require(path.join(H.ROOT, 'decay-shadow.js'));

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const J = JSON.stringify;
const DAY = 86400000, HOUR = 3600000, MIN = 60000;
const min = (ms) => Math.floor(ms / MIN);
const START0 = Date.UTC(2026, 10, 17, 12), CLOSE0 = Date.UTC(2026, 11, 31, 4), S1 = Date.UTC(2026, 11, 31, 12), CLOSE1 = Date.UTC(2027, 1, 2, 4);
const LINE = 'days=5 games=3 loss=100 from=4000 top=20 first=20261222 stop=120';
const RULE = DS.s0RuleOf(LINE).rule;
const GATE = 2026121301;

// ---- [1] the line ----
function case1(D) {
  const off = D.s0RuleOf(''), off2 = D.s0RuleOf(undefined), on = D.s0RuleOf('  ' + LINE + ' ');
  const bads = ['1', 'on', 'days=5', LINE + ' days=5', LINE + ' x=1', 'days=0 games=3 loss=100 from=4000 top=20 first=20261222 stop=120', 'days=8 games=3 loss=100 from=4000 top=20 first=20261222 stop=120', 'days=5 games=4 loss=100 from=4000 top=20 first=20261222 stop=120',
    'days=5 games=3 loss=201 from=4000 top=20 first=20261222 stop=120', 'days=5 games=3 loss=-100 from=4000 top=20 first=20261222 stop=120', 'days=5 games=3 loss=100 from=3999 top=20 first=20261222 stop=120', 'days=5 games=3 loss=1.5 from=4000 top=20 first=20261222 stop=120', 'days=5 games=3 loss=100 from=4000 top=101 first=20261222 stop=120',
    'days=5 games=3 loss=100 from=4000 top=20 first=20261222', 'days=5 games=3 loss=100 from=4000 top=20 first=1227 stop=120', 'days=5 games=3 loss=100 from=4000 top=20 first=20261222 stop=29'];
  return off.rule === null && off.bad === '' && off2.rule === null && off2.bad === '' && J(on.rule) === J({ days: 5, games: 3, loss: 100, from: 4000, top: 20, first: 20261222, stop: 120 }) && on.bad === ''
    && bads.every((x) => { const r = D.s0RuleOf(x); return r.rule === null && r.bad !== ''; });
}
T('[1] the DECAY_S0 line: unset off, the seven numbers a rule, anything else off with a reason', case1(DS));

// ---- [2] pure ----
const rowWith = (d, day) => [0, 0, 0, 0, 0, 0, 0xC6, 1, PP.DECAY_MH, d, (PP.RULES_VER << 8) | 4 | ((day == null ? 0 : day + 1) << 24)];   // a row whose one receipt is the decay's, judged for that season day
const WF = (day) => START0 + (day - 5) * DAY;   // the first instant of day's five-day window
const D40 = Math.floor((Date.UTC(2026, 11, 27, 14) - START0) / DAY), NOW40 = START0 + D40 * DAY + 2 * HOUR;
function judge(D, o) {
  const f = o.f === undefined ? min(WF(D40)) : o.f;
  const st = { since: o.since === undefined ? WF(D40) : o.since, vs: { a: Object.assign({ s: 0, n: 9, m: [] }, f == null ? {} : { f }) } };
  if (o.led != null) st.led = { a: o.led };
  const now = o.now || NOW40;
  return D.judgeTopS0(st, [{ sid: 'A', k: 'a', rank: o.rank || 1, lp: o.lp === undefined ? 9999 : o.lp, mins: o.mins === undefined ? [] : o.mins, hold: o.hold || null, det: o.det || [], voided: !!o.voided }], { start: START0, close: CLOSE0 }, now, o.R || RULE);
}
function case2(D) {
  const why = (o) => { const j = judge(D, o); return j.take.length ? -j.take[0].amount : Object.keys(j.held)[0]; };
  const w = min(WF(D40));
  return { idle: why({}), two: why({ mins: [w + 1, w + 2] }), three: why({ mins: [w + 1, w + 2, w + 3] }), edge: why({ mins: [w, w + 2, w + 3] }), old: why({ mins: [w - 10, w - 20, w - 30] }),
    gm: why({ lp: 8245 }), gmLow: why({ lp: 8145 }), gmFloor: why({ lp: 8121 }), dia: why({ lp: 4200 }), diaFloor: why({ lp: 4100 }), plat: why({ lp: 3999 }), from8: why({ lp: 7999, R: Object.assign({}, RULE, { from: 8000 }) }),
    r20: why({ rank: 20 }), r21: why({ rank: 21 }), noMins: why({ mins: null }), noF: why({ f: null }), lateF: why({ f: w + 1 }), warm: why({ since: WF(D40) + 1 }), hold: why({ hold: 'pending' }), first: why({ R: Object.assign({}, RULE, { first: 20261227 }) }), notYet: why({ R: Object.assign({}, RULE, { first: 20261228 }) }),
    two2: why({ mins: [WF(D40) / MIN + 4 * 1440, WF(D40) / MIN + 4.5 * 1440], R: Object.assign({}, RULE, { days: 2, games: 2 }) }), one2: why({ mins: [WF(D40) / MIN + 4 * 1440], R: Object.assign({}, RULE, { days: 2, games: 2 }) }),
    void1: why({ voided: true }), voidMet: why({ voided: true, mins: [w + 1, w + 2, w + 3] }), landed: why({ det: rowWith(-100) }), known: why({ det: rowWith(-100), led: -100 }), behind: why({ det: [], led: -100 }), today: why({ det: rowWith(-100, D40), led: -100 }), yest: why({ det: rowWith(-100, D40 - 1), led: -100 }),
    win3: why({ mins: [w + 1, w + 2, w + 3], R: Object.assign({}, RULE, { days: 3 }) }),
    closing: why({ now: CLOSE0 - HOUR, since: 0 }), last: why({ now: CLOSE0 - HOUR - 1, since: 0, f: 1 }) };
}
const WANT2 = { idle: -100, two: -100, three: 'met', edge: -100, old: -100, gm: -100, gmLow: -24, gmFloor: 'floor', dia: -79, diaFloor: 'floor', plat: 'tier', from8: 'tier', r20: -100, r21: 'top', noMins: 'unseen', noF: 'unseen',
  lateF: 'unseen', warm: 'warm-up', hold: 'pending', first: -100, notYet: 'not-yet', two2: 'met', one2: -100, void1: 'voided', voidMet: 'met', landed: 'landed', known: -100, behind: 'receipt-gone', today: 'landed', yest: -100, win3: -100, closing: 'closing', last: -100 };
{ const got = case2(DS); T('[2] pure: who loses and who is held, every edge', J(got) === J(WANT2), J(got)); }

// ---- the real job ----
const POINTS = 7, POINTS1 = 31, ENDL1 = 32, VGATE = 40;
const ring = (n) => [0, 0, 0, 0, 0, 0, 0xC6, n].concat(Array.from({ length: n }, (_, i) => [7000 + i, 20, (PP.RULES_VER << 8)]).flat());
const A = H.SID(8101), B = H.SID(8102), C = H.SID(8103), L = H.SID(8104), P = H.SID(8105), G = H.SID(8106), E = H.SID(8107), Z = H.SID(8108);
// both clocks of a run (the season's and the job's own) at one instant, as on the live job
const at = (ms, env) => Object.assign({ SEASON_NOW: new Date(ms).toISOString(), DECAY_S0: LINE }, H.clockEnv((ms - Date.now()) / 1000), env || {});
// A plays nothing; B settles three; C two; L is a grandmaster near his line; Z under diamond
const rows0 = () => [{ steamID: A, score: 9999, details: ring(8) }, { steamID: B, score: 9300, details: ring(8) }, { steamID: C, score: 8800, details: ring(8) }, { steamID: L, score: 8245, details: ring(8) }, { steamID: Z, score: 3900, details: ring(8) }];
const boardsOf = (rows, recs) => H.shardBoards(recs || [], [{ id: 5, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] }, { id: POINTS, name: 'points', entries: rows },
  { id: 8, name: 'cp_bank', entries: [] }, { id: VGATE, name: 'version_gate', entries: [{ steamID: G, score: GATE }] }]);
const xpOf = (o) => Object.fromEntries(Object.keys(o).map((s) => [v.pid(s), { cm: { '1:1': [o[s], 100, 1, 0] }, games: o[s] }]));
const posts = (r, id, sid) => H.postsOf(r, id, sid);
const decayRec = (det) => { const e = PP.lpDetailsOf(det || []).ring.find((x) => x.mh === PP.DECAY_MH); return e ? { delta: e.delta, low: e.flags & 0xff } : null; };
const lines = (r) => r.out.split('\n').filter((l) => /^decay(-shadow)? (versus|endless) /.test(l));
const keyPosts = (r) => r.posts.filter((p) => !/cron_pulse|FindOrCreate|details=%cc%00%00%00/.test(p.url + p.body)).map((p) => p.url + ' ' + p.body).sort();
const run = (rows, files, env, script, recs) => H.runCron(boardsOf(rows, recs), files, env, script || null, 'decay-s0');
const land = (rows, r) => { for (const e of rows) for (const p of posts(r, POINTS, e.steamID)) { e.score = p.score; e.details = p.details; } };

// [3] a push on 12-22 02:00 UTC (10:00 Beijing); the instants below are UTC. games: the ranked games each has had by then
const PUSH = Date.UTC(2026, 11, 22, 2);
function chain(script, opt) {
  const o = opt || {}, rows = rows0(), took = [], push = o.push || PUSH;
  let state = { XP_FILE: xpOf({ [A]: 500, [B]: 400, [C]: 300, [L]: 200, [Z]: 10 }) };
  const step = (ms) => {
    const played = (s, n, t) => (ms >= t ? n : 0);
    // B: one on 12-23, one on 12-25, one on 12-27, then two a day; C: two on 12-24 (short of three all along); both as the matrix counts them
    state.XP_FILE = xpOf({ [A]: 500, [B]: 400 + played(B, 1, Date.UTC(2026, 11, 23, 5)) + played(B, 1, Date.UTC(2026, 11, 25, 5)) + played(B, 1, Date.UTC(2026, 11, 27, 5)) + played(B, 2, Date.UTC(2026, 11, 28, 5)) + played(B, 2, Date.UTC(2026, 11, 29, 5)) + played(B, 2, Date.UTC(2026, 11, 30, 5)),
      [C]: 300 + played(C, 2, Date.UTC(2026, 11, 24, 5)), [L]: 200, [Z]: 10 });
    const r = run(rows, state, at(ms, o.env), script);
    if (r.code !== 0) took.push('exit ' + r.code + ' ' + r.out.slice(-300));
    for (const e of rows) for (const p of posts(r, POINTS, e.steamID)) took.push([new Date(ms).toISOString().slice(5, 16), [A, B, C, L, Z].indexOf(e.steamID), p.score]);
    land(rows, r);
    state = r.state;
    return r;
  };
  const ts = [push, push + 5 * MIN];
  for (let d = 22; d <= 30; d++) for (const [h, m] of [[2, 5], [12, 5], [13, 55], [14, 0], [14, 5], [18, 0]]) { const t = Date.UTC(2026, 11, d, h, m); if (t > push + 5 * MIN) ts.push(t); }
  ts.push(CLOSE0 - 30 * MIN, CLOSE0 + 30 * MIN);
  let n = 0; for (const t of ts) if (!o.only || o.only(t)) { step(t); n++; }
  return { took, rows, state, n };
}
const D27 = [['12-27T14:00', 0, 9899], ['12-27T14:00', 2, 8700], ['12-27T14:00', 3, 8145]];
const WANT3 = D27.concat([['12-28T14:00', 0, 9799], ['12-28T14:00', 2, 8600], ['12-28T14:00', 3, 8121], ['12-29T14:00', 0, 9699], ['12-29T14:00', 2, 8500], ['12-30T14:00', 0, 9599], ['12-30T14:00', 2, 8400]]);
{
  const c = chain(null), a = c.rows.find((e) => e.steamID === A);
  T('[3] a push on 12-22 10:00 Beijing: nobody loses before 12-27 22:00; then the one who plays nothing 9999 -> 9599 in four days, the one with two 8800 -> 8400, the one near his line stops at 8121, the one with three nothing, under diamond nothing',
    J(c.took) === J(WANT3), J(c.took));
  T('[3] his row carries the receipt of the decay (one entry, -400 in all, LEAVE) and no countdown tail anywhere', J(decayRec(a.details)) === J({ delta: -400, low: 4 }) && Object.values((c.state.DECAY_STATE_FILE || {}).vs || {}).every((e) => e.lv === undefined) && !/"dk":/.test(J(c.state.SKILL_FILE || {})), J(decayRec(a.details)));
  const d3 = chain(null, { env: { DECAY_S0: LINE.replace('days=5', 'days=3') }, only: (t) => t <= PUSH + 5 * MIN || (t >= Date.UTC(2026, 11, 25, 12) && t <= Date.UTC(2026, 11, 25, 14)) });
  T('[3] a window of three days: the same push judges first on 12-25 22:00 Beijing (the warm-up follows the window)', d3.took.length >= 1 && d3.took.every((x) => x[0] === '12-25T14:00') && d3.took.some((x) => x[1] === 0), J(d3.took));
  const d2 = chain(null, { env: { DECAY_S0: 'days=2 games=2 loss=100 from=8000 top=100 first=20261222 stop=120' }, only: (t) => t <= PUSH + 5 * MIN || (t >= Date.UTC(2026, 11, 24, 12) && t <= Date.UTC(2026, 11, 25, 14)) });
  T('[3] two matches in two days, from 8000 up: the first day is 12-24 22:00 Beijing; who settled two in the window is met, who settled one is not', J(d2.took) === J([['12-24T14:00', 0, 9899], ['12-24T14:00', 1, 9200], ['12-24T14:00', 3, 8145], ['12-25T14:00', 0, 9799], ['12-25T14:00', 3, 8121]]), J(d2.took));
  const tk = ((c.state.DECAY_STATE_FILE || {}).tk || []).map(([d, k, b, a2, l]) => [d, [A, B, C, L, Z].findIndex((s) => v.pid(s) === k), b, a2, l]);
  T('[3] every take is a row of the state: the day, before, after, landed', tk.length === WANT3.length && tk.every((x) => x[4] === 1) && J(tk.map((x) => [x[0] - 40, x[1], x[3]])) === J(WANT3.map((x) => [Number(x[0].slice(3, 5)) - 27, x[1], x[2]])) && tk.filter((x) => x[1] === 3).map((x) => x[2]).join() === '8245,8145', J(tk));
  // a push after 20:00 Beijing: the window of 12-27 began before the first record -> the first day is 12-28
  const late = chain(null, { push: Date.UTC(2026, 11, 22, 12, 1), only: (t) => t <= Date.UTC(2026, 11, 22, 14, 5) || (t >= Date.UTC(2026, 11, 27, 2) && t <= Date.UTC(2026, 11, 28, 14, 5)) });
  T('[3] a push on 12-22 at 20:01 Beijing: the first day judged is 12-28 (the window of 12-27 began a minute before the first record)', late.took.length === 3 && late.took.every((x) => x[0] === '12-28T14:00'), J(late.took));
}

// ---- [4] off ----
const match = (mt, hash, ros) => {
  const sc = ros.map((_, i) => 6000 - 1000 * i);
  const S = ros.map((s, seat) => ({ sid: s, d: H.rec(0xB2, mt, hash, seat, 0, false, ros, sc) })), R = ros.map((s, seat) => ({ sid: s, d: H.rec(0xB1, mt, hash, seat, seat + 1, seat === 0, ros, sc) }));
  return { S, all: S.concat(R), mh: hash | 0 };
};
const N27 = Date.UTC(2026, 11, 27, 14, 5);
const ready = () => ({ v: 1, since: PUSH, vs: Object.fromEntries([A, B, C, L, Z].map((s) => [v.pid(s), { s: 0, n: 9, m: s === B ? [min(N27 - DAY), min(N27 - 2 * DAY), min(N27 - 3 * DAY)] : [], f: min(PUSH) }])), day: {} });
const xp9 = () => xpOf({ [A]: 9, [B]: 9, [C]: 9, [L]: 9, [Z]: 9 });
function settleTwice(env, script) {   // the starts, then the results: a ranked match of A and P settles at the judgement
  const m = match(2, 0x73101, [A, P]), rows = rows0();
  const r0 = run(rows, { XP_FILE: xp9(), DECAY_STATE_FILE: ready() }, at(N27 - 30 * MIN, env), script, m.S);
  const r1 = run(rows, r0.state, at(N27, env), script, m.all);
  return { r0, r1, m };
}
const rest = (r, ms) => { const raw = Object.assign({}, r.raw); delete raw.DECAY_STATE_FILE; return H.rawUnclocked(raw, ms); };
{
  const shipped = settleTwice({ DECAY_S0: '' }), gone = settleTwice({ DECAY_S0: '', SEASON_DECAY: 'off' });
  T('[4] the shipped line (off): the posts and every state file but the decay\'s own are those of the job without the decay, a settling run included',
    shipped.r1.code === 0 && posts(shipped.r1, POINTS, A).length === 1 && ['r0', 'r1'].every((k) => J(keyPosts(shipped[k])) === J(keyPosts(gone[k])) && rest(shipped[k], N27) === rest(gone[k], N27)) && ((shipped.r1.state.DECAY_STATE_FILE || {}).day || {})['0:versus'] === 40 && J(gone.r1.state.DECAY_STATE_FILE) === J(ready()),
    J([keyPosts(shipped.r1).length, keyPosts(gone.r1).length]));
  const q = run(rows0(), { XP_FILE: xp9(), DECAY_STATE_FILE: ready() }, at(N27, { DECAY_S0: '' })), q0 = run(rows0(), { XP_FILE: xp9(), DECAY_STATE_FILE: ready() }, at(N27, { DECAY_S0: '', SEASON_DECAY: 'off' }));
  T('[4] off on a quiet run at the judgement: logged who would lose, no post, the same state files', lines(q).length === 1 && /^decay-shadow versus season 0 day 40: top 5 read, 3 would lose/.test(lines(q)[0]) && J(keyPosts(q)) === J(keyPosts(q0)) && rest(q, N27) === rest(q0, N27), J(lines(q)));
  const b = run(rows0(), { XP_FILE: xp9(), DECAY_STATE_FILE: ready() }, at(N27, { DECAY_S0: 'days=5' }));
  T('[4] a line that is not a rule: off, and the run says so', b.code === 0 && /the DECAY_S0 line is not a rule \(missing games, loss, from, top, first, stop\)/.test(b.out) && posts(b, POINTS, A).length === 0 && /^decay-shadow /.test(lines(b)[0] || ''), J(lines(b)));
}

// ---- [5] season 1 ----
function season1(ms, env, script) {
  const tailRow = PP.elpRowDetails({ n: 5, tier: 5, placed: 1, h: {}, dk: [] }, []);
  const b = H.shardBoards([], [{ id: 5, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] }, { id: POINTS, name: 'points', entries: rows0() }, { id: POINTS1, name: 'points_s1', entries: rows0() },
    { id: ENDL1, name: 'endless_rating_all_s1', entries: [{ steamID: E, score: 7000, details: tailRow }] }, { id: 8, name: 'cp_bank', entries: [] }, { id: VGATE, name: 'version_gate', entries: [{ steamID: G, score: GATE }] }]);
  const vs = Object.fromEntries([A, B, C, L, Z].map((s) => [v.pid(s), { s: 1, n: 9, m: s === B ? [min(ms - DAY), min(ms - 2 * DAY), min(ms - 3 * DAY)] : [], f: min(PUSH), lv: 1 }]));
  return H.runCron(b, { XP_FILE: xp9(), DECAY_STATE_FILE: { v: 1, since: PUSH, vs, day: {} }, SOLO_FILE: { hist: { [v.pid(E) + '|all|1']: { lp: 7000, placed: 1, seedRun: null, n: 5, ring: [], t: 0 } } } }, at(ms, env), script || null, 'decay-s0');
}
function case5(script) {
  const out = [];
  for (const [name, ms] of [['day 2', S1 + 2 * DAY + 3 * HOUR], ['day 6', S1 + 6 * DAY + 3 * HOUR], ['closing week', CLOSE1 - 3 * DAY]]) for (const gate of [String(GATE), '']) {
    const on = season1(ms, { DECAY_MIN_GATE: gate }, script), off = season1(ms, { DECAY_MIN_GATE: gate, DECAY_S0: '' }, script);
    out.push([name + (gate ? ' in force' : ' shadow'), on.code === 0 && off.code === 0 && J(keyPosts(on)) === J(keyPosts(off)) && H.rawUnclocked(on.raw, ms) === H.rawUnclocked(off.raw, ms) && J(lines(on)) === J(lines(off)), posts(on, POINTS1, A).map((p) => p.score)]);
  }
  return out;
}
{
  const c = case5(null);
  T('[5] season 1 with the line still on: every post, state file and log line of the line off (first days, day 6, closing week; in force and shadow)', c.every((x) => x[1]), J(c));
  T('[5] and its own numbers: -50 on day 6 (9999 -> 9949), nothing in its first days or its closing week', J(c.map((x) => x[2])) === J([[], [], [9949], [], [], []]), J(c));
}

// ---- [6] holds, order, failures ----
function held6(script) {
  const m = match(2, 0x73201, [A, P]);
  const r = run(rows0(), { XP_FILE: xp9(), DECAY_STATE_FILE: ready() }, at(N27), script, m.S);
  return { r, a: posts(r, POINTS, A), c: posts(r, POINTS, C), l: lines(r)[0] || '' };
}
function settling6(script) { const s = settleTwice(null, script); return { s, a: posts(s.r1, POINTS, A), c: posts(s.r1, POINTS, C), l: lines(s.r1)[0] || '' }; }
function cut6(script) {   // the run dies right after its first decay write; the next run the same day
  const rows = rows0(), r0 = run(rows, { XP_FILE: xp9(), DECAY_STATE_FILE: ready() }, at(N27, { STUB_EXIT_ON: J(['leaderboardid=' + POINTS + '&steamid=' + A]) }), script);
  const r1 = run(rows, r0.state, at(N27 + 5 * MIN), script);
  const r2a = run(rows, r1.state, at(N27 + DAY), script), r2 = run(rows, r2a.state, at(N27 + 2 * DAY), script);   // A's write landed on Steam in r0 (the stub board keeps the row of before: as if it had not)
  return { next: (r2.state.DECAY_STATE_FILE.tk || []).filter((x) => x[1] === v.pid(C)).map((x) => x.slice(2).join()), first: posts(r0, POINTS, A).length, again: posts(r1, POINTS, A).length, tk: (r1.state.DECAY_STATE_FILE.tk || []).map((x) => x[4]).join('') };
}
function fail6(script) {   // every points write of the judgement fails; the next run (nobody played) sends them again; the one after nothing
  const rows = rows0(), f0 = run(rows, { XP_FILE: xp9(), DECAY_STATE_FILE: ready() }, at(N27, { STUB_FAIL_POST: J({ points: 500 }) }), script);
  const f1 = run(rows, f0.state, at(N27 + 10 * MIN), script), f2 = run(rows, f1.state, at(N27 + 15 * MIN), script);
  const wn = (r) => (((r.state.DECAY_STATE_FILE || {}).wait) || []).length;
  return { a1: posts(f1, POINTS, A).map((p) => [p.score, decayRec(p.details)]), a2: posts(f2, POINTS, A).length, wait: [[wn(f0), wn(f1)]], tk: [f0, f1].map((r) => (r.state.DECAY_STATE_FILE.tk || []).map((x) => x[4]).join('')) };
}
const pl = (r, s) => posts(r, POINTS, s).map((p) => p.score).join();
// ---- the two ways a row could pay twice or lose what was won (the O1247 review, 12-20) ----
const ringOf = (n, from) => Array.from({ length: n }, (_, i) => [from + i, 20, PP.RULES_VER << 8]);
const rowRing = (entries) => [0, 0, 0, 0, 0, 0, 0xC6, entries.length].concat(entries.flat());
// taken once long ago, eight matches since (no decay receipt on the row), judged tonight by a run that knows it took before -- and the same evening
//   judged twice, the second time on the state from before the first
function evict6(script) {
  const ds = Object.assign(ready(), { led: { [v.pid(A)]: -100 } }), rows = rows0(), one = { XP_FILE: xp9(), DECAY_STATE_FILE: ds };
  const r0 = run(rows, one, at(N27), script), a0 = pl(r0, A), r1 = run(rows, r0.state, at(N27 + DAY), script), a1 = pl(r1, A); land(rows, r1);
  // the row now carries one fresh receipt of -100; a mirror from before that evening, its own sum -100 of the first time
  const m = Object.assign(ready(), { led: { [v.pid(A)]: -100 }, day: { '0:versus': 40 } }), r2 = run(rows, { XP_FILE: xp9(), DECAY_STATE_FILE: m }, at(N27 + DAY + 10 * MIN), script);
  return [a0, a1, pl(r2, A)].join('/');
}
// the write of the take fails; it lands; he wins 20; then a run on the state of the failed write (his row: 9919 with the receipt) / the same without
//   the write ever having landed (10 up from 9960, no receipt) / the line switched off before it landed
function wait6(script) {
  const base = rows0(), f0 = run(base, { XP_FILE: xp9(), DECAY_STATE_FILE: ready() }, at(N27, { STUB_FAIL_POST: J({ points: 500 }) }), script);
  const won = rows0(); won[0].score = 9919; won[0].details = rowRing([[6001, 20, PP.RULES_VER << 8], [PP.DECAY_MH, -100, (PP.RULES_VER << 8) | 4 | (41 << 24)]].concat(ringOf(6, 7000)));
  const moved = rows0(); moved[0].score = 9979;
  const end = (r) => { const s = r.state.DECAY_STATE_FILE, t = s.tk.find((x) => x[1] === v.pid(A)); return [pl(r, A), t[4], (s.wait || []).includes(v.pid(A)) ? 'waits' : ''].join(); };
  const offR = run(rows0(), f0.state, at(N27 + 10 * MIN, { DECAY_S0: '' }), script);
  const still = end(run(rows0(), f0.state, at(N27 + 10 * MIN), script)), queued = Object.values(f0.state.PENDING_WRITES_FILE || {}).filter((x) => x.w).length;   // the row it was taken from: sent again; nothing in the job's common queue
  return { still, queued, won: end(run(won, f0.state, at(N27 + 10 * MIN), script)), moved: end(run(moved, f0.state, at(N27 + 10 * MIN), script)), off: end(offR), led: (offR.state.DECAY_STATE_FILE.led || {})[v.pid(A)] | 0 };
}
const WANTW = { still: '9899,1,', queued: 0, won: ',1,', moved: ',-1,', off: ',-1,', led: 0 };
// ---- the four ways a state and the board can disagree, each with a win of his after the take: one take an evening, the win kept ----
// 22:05 the take lands (9999 -> 9899), 22:45 his match settles (+20: 9919). Then the evening again on the state of before the take.
const hexOf = (rows) => rows.map((e) => ({ steamID: e.steamID, score: e.score, detailData: H.hexLE(e.details) }));
function combos6(script) {
  const before = { XP_FILE: xp9(), DECAY_STATE_FILE: ready() }, start = rows0(), rows = rows0(), r0 = run(rows, before, at(N27), script); land(rows, r0);
  const m = match(2, 0x73701, [A, P]), played = rows[0].score; rows[0].score += 20; rows[0].details = PP.lpDetails(PP.lpDetailsOf(rows[0].details).rs, PP.receiptPush(PP.lpDetailsOf(rows[0].details).ring, m.mh, 20, 0, 0));
  const T2 = N27 + HOUR, sc = (r) => pl(r, A) || '-', J9 = (r) => ((r.state.DECAY_STATE_FILE || {}).day || {})['0:versus'];
  const older = run(rows, before, at(T2), script);                                                                     // the state older than the board, the board read fresh
  const cached = run(rows, before, at(T2, { STUB_STALE: J({ points: hexOf(start) }) }), script);                        // ... and Steam's cached copy is from before the take
  const blind = run(start, before, at(T2), script, m.all);                                                             // ... and even the fresh read is: his match still lies on the shards
  const wst = Object.assign({}, run(rows0(), before, at(N27, { STUB_FAIL_POST: J({ points: 500 }) }), script).state);  // a state whose take still waits for its write (it landed since, and he won)
  const waitOld = run(rows, wst, at(T2), script), waitCached = run(rows, wst, at(T2, { STUB_STALE: J({ points: hexOf(start) }) }), script), waitBlind = run(start, wst, at(T2), script, m.S);
  const newer = Object.assign(ready(), { day: { '0:versus': 40 }, led: { [v.pid(A)]: -100 }, tk: [[40, v.pid(A), 9999, 9899, 0]] }), n1 = run(rows0(), { XP_FILE: xp9(), DECAY_STATE_FILE: newer }, at(T2), script);   // the state newer than the board: the take recorded, its write never out
  return { played, older: sc(older), cached: sc(cached), blind: sc(blind), waitOld: sc(waitOld), waitCached: sc(waitCached), waitBlind: sc(waitBlind), newer: sc(n1), newerNext: sc(run(rows0(), n1.state, at(N27 + DAY), script)), evicted: evict6(script) };
}
const WANTC = { played: 9899, older: '-', cached: '-', blind: '-', waitOld: '-', waitCached: '-', waitBlind: '-', newer: '-', newerNext: '-', evicted: '/9899/' };
function cutOne(D) { const st = { led: { a: -200 }, tk: [[39, 'a', 9999, 9899, 1], [40, 'a', 9899, 9799, 0]] }; D.noteTake(st, 41, 'a', 9899, 9799, false, -100); return st.tk.map((x) => [x[0], x[4]]); }
function lost6(script) {   // the write landed, the run's state was lost: the same day again from the state before it
  const before = { XP_FILE: xp9(), DECAY_STATE_FILE: ready() }, rows = rows0(), stale = rows0();
  const r0 = run(rows, before, at(N27), script); land(rows, r0);
  const r1 = run(rows, before, at(N27 + 10 * MIN), script), r1s = run(stale, before, at(N27 + 5 * MIN), script);   // Steam answers the new row / still the old one
  const r2 = run(rows, r1.state, at(N27 + DAY), script);
  const sc = (r) => [A, C, L].map((s) => posts(r, POINTS, s).map((p) => p.score));
  return { first: sc(r0), again: sc(r1), stale: sc(r1s), next: sc(r2), l: lines(r1)[0] || '', tk: (r1.state.DECAY_STATE_FILE.tk || []).map((x) => x.slice(2).join()) };
}
// a recovery layer (no GITHUB_ACTIONS) takes over on a mirror of the state and hands it back: it takes nothing, and the main chain neither makes the
//   layer's evening up nor takes its own twice, on whatever state it comes back
const LAYER = { GITHUB_ACTIONS: '' };
function round6(script) {
  const rows = rows0(), own = { XP_FILE: xp9(), DECAY_STATE_FILE: ready() }, took = {}, said = [];
  const go = (name, ms, st, env) => { const r = run(rows, st, at(ms, env), script); took[name] = [A, C, L].map((s) => posts(r, POINTS, s).length).join(''); if (env && /this is not the main chain/.test(r.out)) said.push(name); land(rows, r); return r; };
  // evening 1: the main chain is down, the layer has it (a take of the main chain still waits for its write: the layer leaves it alone)
  const f = go('layer, evening 1', N27, own, LAYER), m = go('main back with the state handed over', N27 + 10 * MIN, f.state);
  go('main back after midnight on its own older state', N27 + 3 * HOUR, own);
  const wst = run(rows, own, at(N27, { STUB_FAIL_POST: J({ points: 500 }) }), script).state, lw = go('layer, a take waiting', N27 + 10 * MIN, wst, LAYER);
  const kept = (lw.state.DECAY_STATE_FILE.wait || []).length;
  // evening 2: the main chain judges, then the layer on a mirror from before that, then the main chain again
  const m2 = go('main, evening 2', N27 + DAY, m.state), f2 = go('layer on the older mirror', N27 + DAY + 10 * MIN, m.state, LAYER);
  go('main with what the layer hands back', N27 + DAY + 15 * MIN, f2.state); go('main with its own', N27 + DAY + 20 * MIN, m2.state); go('main with the state of before', N27 + DAY + 25 * MIN, m.state);
  return { took, kept, said: said.length, end: [A, C, L].map((s) => rows.find((e) => e.steamID === s).score) };
}
const WANT6 = { took: { 'layer, evening 1': '000', 'main back with the state handed over': '000', 'main back after midnight on its own older state': '000', 'layer, a take waiting': '000', 'main, evening 2': '111', 'layer on the older mirror': '000',
  'main with what the layer hands back': '000', 'main with its own': '000', 'main with the state of before': '000' }, kept: 3, said: 2, end: [9899, 8700, 8145] };
// an evening first asked for two hours and more past its hour (the board unreadable, a shard missing, the job away): let go; a minute inside: judged
function span6(script) { return [119, 121].map((m) => pl(run(rows0(), { XP_FILE: xp9(), DECAY_STATE_FILE: ready() }, at(N27 - 5 * MIN + m * MIN), script), A) || '-').join('/'); }
// he wins 20 and Steam refuses the write (9320 waits in the job's backlog, the board reads 9300), still refusing when he is judged; then Steam is back
//   with his records gone from the shards (w2) / the line is switched off first (w3) / his records still there (w1): the 20 are never carried off by a take given up
function unwritten6(script) {
  const rows = rows0(); rows[0].score = 9300;
  const m = match(2, 0x73801, [A, P]), F = { STUB_FAIL_POST: J({ points: 500 }) }, ds = Object.assign(ready(), { day: { '0:versus': 39 } });
  const r0 = run(rows, { XP_FILE: xp9(), DECAY_STATE_FILE: ds }, at(N27 - 70 * MIN, F), script, m.S), r1 = run(rows, r0.state, at(N27 - 60 * MIN, F), script, m.all), win = (((r1.state.PENDING_WRITES_FILE || {})[v.pid(A)] || {}).w || {}).v | 0;
  const j = run(rows, r1.state, at(N27, F), script, m.all), w = (r) => ((((r.state.PENDING_WRITES_FILE || {})[v.pid(A)] || {}).w || {}).v | 0) - win;
  const off = run(rows, j.state, at(N27 + 10 * MIN, Object.assign({ DECAY_S0: '' }, F)), script, m.all), back = run(rows, j.state, at(N27 + 10 * MIN), script, m.all);
  return { win: win > 9300, held: /unwritten 1/.test(lines(j)[0] || ''), take: (j.state.DECAY_STATE_FILE.tk || []).filter((x) => x[1] === v.pid(A)).length, left: w(j), w2: w(run(rows, j.state, at(N27 + 10 * MIN), script)), w3: w(off), w1: Number(pl(back, A)) - win };
}
const WANTU = { win: true, held: true, take: 0, left: 0, w2: 0, w3: 0, w1: 0 };
// the other order: the take's write fails first, then he wins and that write fails too (9320 waits in the job's backlog, the take in this state, the board
//   still reads the 9300 the take was made from); Steam is back, his records gone from the shards: the take waits behind his win, it does not go out over it
function behind6(script) {
  const rows = rows0(); rows[0].score = 9300;
  const m = match(2, 0x73901, [A, P]), F = { STUB_FAIL_POST: J({ points: 500 }) };
  const r0 = run(rows, { XP_FILE: xp9(), DECAY_STATE_FILE: ready() }, at(N27, F), script), r1 = run(rows, r0.state, at(N27 + 10 * MIN, F), script, m.S), r2 = run(rows, r1.state, at(N27 + 20 * MIN, F), script, m.all);
  const w = (r) => (((r.state.PENDING_WRITES_FILE || {})[v.pid(A)] || {}).w || {}).v | 0, r3 = run(rows, r2.state, at(N27 + 30 * MIN), script);
  return { win: w(r2) > 9300, sent: pl(r3, A), kept: w(r3) === w(r2), waits: (r3.state.DECAY_STATE_FILE.wait || []).includes(v.pid(A)) };
}
const WANTB = { win: true, sent: '', kept: true, waits: true };
{
  const ro = round6(null);
  T('[6] a recovery layer takes nothing, leaves a waiting take alone, and the main chain back on any state neither makes its evening up nor takes its own twice', J(ro) === J(WANT6), J(ro));
  const sp = span6(null), uw = unwritten6(null), bh = behind6(null);
  T('[6] a take waiting for its write never goes out over a win that waits too', J(bh) === J(WANTB), J(bh));
  T('[6] an evening is judged within two hours of its hour or let go', sp === '9899/-', sp);
  T('[6] points he won that Steam has not taken yet: he is not judged on them, and no take given up carries them off', J(uw) === J(WANTU), J(uw));
  const b = run(rows0(), { XP_FILE: xp9() }, at(N27));
  T('[6] no decay-state.json yet: the run goes on, takes nothing, and writes the file with everybody on the board in it', b.code === 0 && posts(b, POINTS, A).length === 0 && (b.state.DECAY_STATE_FILE || {}).since === N27 && Object.keys(b.state.DECAY_STATE_FILE.vs).length === 5, J(b.state.DECAY_STATE_FILE || null));
}
{
  const h = held6(null);
  T('[6] a ranked match of his not settled yet: held that day, the others judged', h.a.length === 0 && h.c.length === 1 && /pending 1/.test(h.l), h.l);
  const s = settling6(null);
  T('[6] a run that settles a match of his and judges the day: held (settling), his one write is the settle\'s', s.a.length === 1 && !!PP.receiptOf(s.a[0].details, s.s.m.mh) && !decayRec(s.a[0].details) && s.c.length === 1 && s.c[0].score === 8700 && /settling 1/.test(s.l), s.l + ' ' + J(s.a.map((p) => p.score)));
  const c = cut6(null);
  T('[6] a run cut right after its first decay write: the day was marked before it, the next run takes nothing more', c.first === 1 && c.again === 0 && c.tk === '000', J(c));
  T('[6] a take whose write never went out: the next evening finds no receipt and takes nothing, the take is marked (-1), the one after takes again', J(c.next) === J(['8800,8700,-1', '8800,8700,1']), J(c.next));
  const f = fail6(null);
  T('[6] a failed decay write waits as his row and lands once (9899), no second take that day', J(f.a1) === J([[9899, { delta: -100, low: 4 }]]) && f.a2 === 0 && J(f.wait) === J([[3, 0]]) && J(f.tk) === J(['000', '111']), J(f));
  // FAIL on the points board fails every read of it (the settle's too): the run may stop early; what matters is that nothing was taken and the day stays open
  const g0 = run(rows0(), { XP_FILE: xp9(), DECAY_STATE_FILE: ready() }, at(N27, { STUB_THROW: J(['rangestart=1&rangeend=100&.*leaderboardid=' + POINTS + '&']) })), g1 = run(rows0(), Object.assign({ DECAY_STATE_FILE: ready() }, g0.state), at(N27 + 5 * MIN));
  const ev = evict6(null), wt = wait6(null), cb = combos6(null);
  T('[6] the state older / newer than the board, the receipt pushed off, Steam\'s copy old: one take an evening, and what he won since is never written over', J(cb) === J(WANTC), J(cb));
  T('[6] his decay receipt pushed off the row by eight matches: that evening takes nothing, the next one takes, and judged again on an older state with the same sum it takes nothing more', ev === '/9899/', ev);
  T('[6] a waiting take looks at his row first: shown on it = landed, moved since = given up (what he won stays), switched off = given up', J(wt) === J(WANTW), J(wt));
  T('[6] a take cut off between two that landed: the next one, built on a row short of it, marks it', J(cutOne(DS)) === '[[39,1],[40,-1],[41,0]]', J(cutOne(DS)));
  const lo = lost6(null);
  T('[6] the writes landed and the run\'s state was lost: the day judged again takes nothing more (landed), a stale read sends the same scores again, the next day goes on from there',
    J(lo.first) === J([[9899], [8700], [8145]]) && J(lo.again) === J([[], [], []]) && /landed 3/.test(lo.l) && J(lo.stale) === J(lo.first) && J(lo.next) === J([[9799], [8600], [8121]]) && J(lo.tk) === J(['9999,9899,1', '8800,8700,1', '8245,8145,1']), J(lo));
  T('[6] a ranked settle in season 0 never marks him as shown a countdown (lv would carry into season 1)', Object.values((s.s.r1.state.DECAY_STATE_FILE || {}).vs).every((e) => e.lv === undefined) && posts(s.s.r1, 6, A).every((p) => PP.ratingDetailsOf(p.details).decay === undefined));
  T('[6] a failed read: warned, nothing taken, the day left open -- the next run judges it', /decay versus: the top could not be read/.test(g0.out) && posts(g0, POINTS, A).length === 0 && J(posts(g1, POINTS, A).map((p) => p.score)) === '[9899]', g0.out.slice(-300));
  const sh = run(rows0(), { XP_FILE: xp9(), DECAY_STATE_FILE: ready() }, at(N27, { SEASON_DECAY: 'shadow' }));
  T('[6] the secret SEASON_DECAY=shadow with the line on: logged, nothing taken', sh.code === 0 && posts(sh, POINTS, A).length === 0 && /^decay-shadow versus season 0 /.test(lines(sh)[0] || ''), J(lines(sh)));
}

// ---- [8] he played but it does not show ----
const K = '777_1234_2', start = (t0) => ({ [K]: { t0, mt: 2, roster: { 0: v.pid(A), 1: v.pid(P) }, settled: [], started: [v.pid(A), v.pid(P)] } });
const day8 = (o, script) => run(rows0(), Object.assign({ XP_FILE: xp9(), DECAY_STATE_FILE: Object.assign(ready(), o.ds || {}) }, o.files || {}), at(N27, o.env), script, o.recs);
const WIN = START0 + 35 * DAY;   // 12-22 12:00 UTC: the first instant of the five days judged on 12-27
// a match still open long after its start = one the job holds (it closes the others as never settled two hours after they began: void8): held here by a
//   longer STARTS_MATURITY_MS
function open8(script) {
  const m = match(2, 0x73301, [A, P]), half = m.all.filter((r) => r.d[0] === 0xB1 && r.sid === P);   // the other seat's result alone: no start of it was ever read
  const held = (t0) => pl(day8({ files: { STARTS_FILE: start(t0) }, env: { STARTS_MATURITY_MS: String(20 * DAY) } }, script), A);
  return { h30: held(N27 - 30 * HOUR), first: held(WIN + MIN), before: held(WIN - MIN),
    rec: pl(day8({ recs: half }, script), A), recOld: pl(day8({ recs: half, ds: { cand: [v.pid(A)], op: { [m.mh + '_1234_2']: [min(WIN) - 1, [v.pid(A)]] } } }, script), A) };
}
// a record nobody ever settles, on the shards since before the push: first seen then, it holds him in no evening of the season
function stuck8(script) {
  const m = match(2, 0x73601, [A, P]), half = m.all.filter((r) => r.d[0] === 0xB1 && r.sid === P), rows = rows0(), got = [];
  let st = { XP_FILE: xp9() };
  for (const t of [PUSH].concat(Array.from({ length: 9 }, (_, i) => Date.UTC(2026, 11, 22 + i, 14, 5)))) {
    const r = run(rows, st, at(t, { DECAY_S0: 'days=2 games=2 loss=100 from=8000 top=100 first=20261224 stop=120' }), script, half);
    if (posts(r, POINTS, A).length) got.push(new Date(t).getUTCDate());
    land(rows, r); st = r.state;
  }
  return got.join() + ' open ' + Object.keys(st.DECAY_STATE_FILE.op || {}).length;
}
const WANTK = '24,25,26,27,28,29,30 open 1';
const WANT8 = { h30: '', first: '', before: '9899', rec: '', recOld: '9899' };
const op = (n, t) => Object.fromEntries(Array.from({ length: n }, (_, i) => [(900 + i) + '_5_2', [min(t) + i, [v.pid(A)]]]));
const withA = (o) => { const s = ready(); Object.assign(s.vs[v.pid(A)], o); return { vs: s.vs }; };
function void8(script) {
  // the matches open in the state, closed by now: none of them counted / both did (his count grew by two) / one of two did / he left the only one / it is gone from everywhere
  const d = (n, o, files) => pl(day8({ ds: Object.assign({ cand: [v.pid(A)], op: op(n, N27 - 40 * HOUR) }, withA(Object.assign({ o: 9 }, o || {}))), files: files || { PROCESSED_FILE: ['900_5_2', '901_5_2'] } }, script), A);
  const before = { ds: withA({ u: [min(N27 - 30 * HOUR)] }) }, old = { ds: withA({ u: [min(WIN - 4 * HOUR)] }) };
  return { none: d(2), both: d(2, { o: 7 }), one: d(2, { o: 8 }), left: d(1, null, { PROCESSED_FILE: ['900_5_2'], LEAVERS_FILE: { [v.pid(A)]: { leaves: 1, lastMatch: '900_5_2', w: [[900, 0]] } } }), gone: d(1, null, {}), kept: pl(day8(before, script), A), old: pl(day8(old, script), A) };
}
// the whole way: n matches of A and P whose two results disagree, begun in the evening, closed by the job as never settled, judged the next day
function refused8(n, script) {
  const ros = [A, P], T1 = N27 - 20 * HOUR, rows = rows0(), S = [], Rs = [];
  for (let i = 0; i < n; i++) { const m = match(2, 0x73401 + i, ros); S.push(...m.S); Rs.push({ sid: A, d: H.rec(0xB1, 2, 0x73401 + i, 0, 1, true, ros, [6000, 5000]) }, { sid: P, d: H.rec(0xB1, 2, 0x73401 + i, 1, 1, true, ros, [5000, 6000]) }); }
  const r0 = run(rows, { XP_FILE: xp9(), DECAY_STATE_FILE: Object.assign(ready(), { cand: [v.pid(A)], day: { '0:versus': 39 } }) }, at(T1), script, S);
  const r1 = run(rows, r0.state, at(T1 + 20 * MIN), script, S.concat(Rs)), r2 = run(rows, r1.state, at(T1 + 3 * HOUR), script, S.concat(Rs)), r3 = run(rows, r2.state, at(N27), script, S.concat(Rs));
  return { u: (r2.state.DECAY_STATE_FILE.vs[v.pid(A)].u || []).length, left: Object.keys(r2.state.DECAY_STATE_FILE.op || {}).length, void: /never settled -> VOID/.test(r2.out), a: pl(r3, A) };
}
const WANTR = [{ u: 1, left: 0, void: true, a: '' }, { u: 0, left: 0, void: false, a: '9899' }];
const WANTV = { none: '', both: '9899', one: '', left: '9899', gone: '', kept: '', old: '9899' };
// the job closes it in the run that judges (the other's result never came): he wrote his, so he played; the one who wrote none is charged with leaving it
function same8(who, script) {
  const m = match(2, 0x73501, [A, P]), recs = m.S.concat(m.all.filter((r) => r.d[0] === 0xB1 && r.sid === who));
  const r = day8({ recs, files: { STARTS_FILE: { [m.mh + '_1234_2']: { t0: N27 - 3 * HOUR, mt: 2, roster: { 0: v.pid(A), 1: v.pid(P) }, settled: [], s: [v.pid(A) + '@0#x', v.pid(P) + '@1#x'] } } } }, script);
  return [/never settled -> VOID/.test(r.out), pl(r, A)].join();
}
const G8 = (ms) => [{ id: 41, name: 'cron_pulse', entries: [{ steamID: G, score: min(ms), details: [0xCC, 4] }] }];
function stall8(script) {
  const st = (...x) => day8({ ds: { st: x } }, script), s = (a, b) => [N27 - a * HOUR, N27 - b * HOUR];
  const three = st(s(30, 27)), sum = st(s(60, 59), s(30, 29)), short = st([N27 - 20 * MIN, N27]), out = st(s(130, 125), s(9 * 24, 8 * 24)), edge = st([WIN - 10 * HOUR, WIN + HOUR]);
  // the job itself finds the stall: its last pulse is three hours old at the judgement
  const b = boardsOf(rows0()).concat(G8(N27 - 3 * HOUR)), live = H.runCron(b, { XP_FILE: xp9(), DECAY_STATE_FILE: ready() }, at(N27), script || null, 'decay-s0');
  const next = run(rows0(), live.state, at(N27 + 5 * MIN), script), tomorrow = run(rows0(), live.state, at(N27 + DAY), script);
  return { three: pl(three, A), sum: pl(sum, A), short: pl(short, A), out: pl(out, A), edge: pl(edge, A), kept: (out.state.DECAY_STATE_FILE.st || []).length, live: pl(live, A), liveSt: ((live.state.DECAY_STATE_FILE || {}).st || []).length, next: pl(next, A), tomorrow: pl(tomorrow, A), said: /not judged, nothing taken from anyone -- the job stood still 180 min/.test(three.out) };
}
const WANTS = { three: '', sum: '', short: '9899', out: '9899', edge: '9899', kept: 1, live: '', liveSt: 1, next: '', tomorrow: '', said: true };
// the pulse board unread in the run that comes back from a stall: the state's own clock says it (last kept 3 hours ago / 20 minutes ago)
function unread8(script) {
  const b = boardsOf(rows0()).concat(G8(N27 - 3 * HOUR)), go8 = (last) => pl(H.runCron(b, { XP_FILE: xp9(), DECAY_STATE_FILE: Object.assign(ready(), { last }) }, at(N27, { STUB_FAIL: J({ cron_pulse: 500 }) }), script || null, 'decay-s0'), A);
  return [go8(N27 - 3 * HOUR), go8(N27 - 20 * MIN)].join('/');
}
function shard8(script) { const r = day8({ env: { STUB_FAIL: J({ shard_7: 500 }) } }, script); return { code: r.code, a: pl(r, A), day: ((r.state.DECAY_STATE_FILE || {}).day || {})['0:versus'] }; }
{
  const o = open8(null), w = void8(null), s = stall8(null), sh = shard8(null);
  T('[8] a match of his not settled holds him whenever in the window it began (30 hours ago, the window\'s first minute), by a start or by one record alone; one from before the window does not', J(o) === J(WANT8), J(o));
  const rf = [refused8(1, null), refused8(0, null)], sm = [same8(A, null), same8(P, null)];
  const k8 = stuck8(null);
  T('[8] a record nobody ever settles, older than the push, holds him in none of the season\'s seven evenings', k8 === WANTK, k8);
  T('[8] the whole way: a match whose results disagree, voided by the job two hours on: nothing taken from him the next evening; none: taken', J(rf) === J(WANTR), J(rf));
  T('[8] a match closed in the very run that judges, the other\'s result never came: not taken from who wrote his, taken from who wrote none', J(sm) === J(['true,', 'true,9899']), J(sm));
  T('[8] a match that closed without counting for him holds him; one that counted, one he left, one from before the window do not', J(w) === J(WANTV), J(w));
  T('[8] the job stood still two hours or more inside the window, in one piece or several, seen by the job itself: nobody loses that evening, and it is said; 20 minutes or before the window: judged', J(s) === J(WANTS), J(s));
  const un = unread8(null);
  T('[8] the pulse board unread in the run after a stall: the state\'s own clock says it', un === '/9899', un);
  T('[8] a record shard not read in full: nothing judged, the day left open for the next run', sh.a === '' && sh.day === undefined, J(sh));
  // what the job notes by itself: a ranked match of A, open after its start, closed after its settle
}

// ---- [7] wiring ----
{
  const WFD = path.join(H.ROOT, '.github', 'workflows'), y = fs.readFileSync(path.join(WFD, 'validate.yml'), 'utf8');
  const m = y.match(/^          DECAY_S0: '([^'\n]*)'$/gm) || [], val = (/^          DECAY_S0: '([^'\n]*)'$/m.exec(y) || [])[1];
  T('[7] validate.yml: one literal DECAY_S0 line, \'\' or a rule', m.length === 1 && DS.s0RuleOf(val).bad === '', J(m));
  // the persist list: one line, the first of its kind in the file (the recovery layers and the hand-back read that one)
  const listed = (t) => { const ls = [...t.matchAll(/for f in ([^;\n]+); do/g)].map((x) => x[1].trim().split(/\s+/)).filter((x) => x.includes('processed.json')); return ls.length === 1 && ls[0].filter((x) => x === 'decay-state.json').length === 1; };
  T('[7] decay-state.json on validate.yml\'s one persist line', listed(y));
  T('[M] decay-state.json off the persist line / on a line of its own -> [7]', !listed(y.replace(' decay-state.json', '')) && !listed(y.replace(' decay-state.json', '').replace('state_files=""', 'state_files=""\n          for f in decay-state.json; do [ -f "$f" ] && state_files="$state_files $f"; done')));
  // the recovery layers replay this env block: the name there would make them the main chain (validate.js MAIN_CHAIN)
  const named = (t) => t.split('\n').some((l) => !/^\s*#/.test(l) && /\bGITHUB_ACTIONS\b/.test(l));   // in no env of the file (the step's, the job's, the workflow's), nor anywhere else but a comment
  T('[7] validate.yml never names GITHUB_ACTIONS', !named(y));
  T('[M] GITHUB_ACTIONS in the run step\'s env / in the workflow\'s -> [7]', named(y.replace(/^          DECAY_S0: /m, "          GITHUB_ACTIONS: 'true'\n          DECAY_S0: ")) && named(y.replace(/^jobs:/m, 'env: { GITHUB_ACTIONS: "true" }\njobs:')));
  // the evening on a receipt has seven bits (its day + 1): the days of a season longer than 126 would come round again
  const spans = (tab) => tab.slice(0, -1).map((x, i) => Math.ceil((tab[i + 1].start - x.start) / DAY)), tab = [{ start: START0 }].concat(v.SEASONS.filter((x) => x.id >= 1 && x.start !== x.prevClose));   // a row that opens as it closes = the placeholder for a season not dated yet
  T('[7] no season of the table is longer than 126 days (seven bits for the evening on the receipt)', tab.length >= 2 && spans(tab).every((n) => n > 0 && n <= 126), J(spans(tab)));
  T('[M] a season of 130 days -> [7]', !spans([{ start: 0 }, { start: 130 * DAY }]).every((n) => n <= 126));
  T('[7] DECAY_S0 on no other workflow', fs.readdirSync(WFD).filter((f) => /\.ya?ml$/.test(f) && f !== 'validate.yml' && /\bDECAY_S0\b/.test(fs.readFileSync(path.join(WFD, f), 'utf8'))).length === 0);
  T('[7] the rules file keeps the numbers the client shows from season 1 on (5 days, 3 matches, 50 a day, no first 5 days, no last 7, top 20, diamond up)',
    J(PP.SEASON_RULES.DECAY) === J({ TOP: 20, DAYS: 5, MATCHES: 3, PER_DAY: 50, GRACE_DAYS: 5, FLOOR_OVER: 121, MIN_TIER: 4 }) && PP.SEASON_RULES.RUSH_DAYS === 7);
}

// ---- [M] mutations ----
{
  const ROOT = H.ROOT.replace(/\\/g, '/');
  const mutant = (dsPairs, vPairs) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'decay-s0-mut-')), base = ROOT + '/';
    const cut = (src, pairs) => { for (const [a, b] of pairs) { if (src.split(a).length !== 2) throw new Error('mutation anchor: ' + a.slice(0, 80)); src = src.replace(a, () => b); } return src; };
    const fix = (s) => s.replace(/require\('\.\//g, "require('" + base).replace(/__dirname/g, J(ROOT));
    fs.writeFileSync(path.join(dir, 'decay-shadow.js'), fix(cut(fs.readFileSync(path.join(H.ROOT, 'decay-shadow.js'), 'utf8'), dsPairs)));
    fs.writeFileSync(path.join(dir, 'validate.js'), fix(cut(fs.readFileSync(H.VALIDATE, 'utf8'), vPairs)).replace("require('" + base + "decay-shadow.js')", 'require(' + J(dir.replace(/\\/g, '/') + '/decay-shadow.js') + ')'));
    return { D: require(path.join(dir, 'decay-shadow.js')), p: path.join(dir, 'validate.js'), done: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} } };
  };
  const caught = (label, dsPairs, vPairs, red) => { let mu = null; try { mu = mutant(dsPairs, vPairs); T('[M] ' + label, red(mu)); } catch (e) { bad('[M] ' + label + ': ' + e.message); } finally { if (mu) mu.done(); } };
  const pure = (mu) => J(case2(mu.D)) !== J(WANT2);
  // the days around the first judgement are enough to turn a chain red
  const few = (t) => t <= PUSH + 5 * MIN || (t >= Date.UTC(2026, 11, 23, 12) && t <= Date.UTC(2026, 11, 23, 12, 5)) || (t >= Date.UTC(2026, 11, 27, 2) && t <= Date.UTC(2026, 11, 27, 14, 5));
  T('[M] (the short chain the mutations run on takes what [3] takes on 12-27, unmutated)', J(chain(null, { only: few }).took.filter((x) => x[1] === 0)) === J(D27.filter((x) => x[1] === 0)), J(chain(null, { only: few }).took));
  caught('the warm-up as since + 5 days (the layer\'s own) -> [3] judged on 12-27 in the morning, hours of its window never recorded', [['warm: from < st.since,', 'warm: nowMs < st.since + R.days * pp.DECAY_DAY_MS,'], [' && e.f * 60000 <= from)', ')']], [['((force && !live) || gone)', '(force && !live)']],
    (mu) => pure(mu) && chain(mu.p, { only: few }).took.some((x) => x[0] < '12-27T14:00'));
  caught('no warm-up at all -> [2] / [3]', [['warm: from < st.since,', 'warm: false,']], [], pure);
  caught('a player first seen inside the window judged all the same -> [2]', [[' && e.f * 60000 <= from)', ')']], [], pure);
  caught('nothing read in the warm-up (the layer\'s own) -> [3] the one who plays nothing is never known in time', [], [['    if ((judge || waits) && !late) {', '    if ((judge || waits) && !late && now >= ds.since + 5 * pointsPlan.DECAY_DAY_MS) {']],
    (mu) => !chain(mu.p, { only: few }).took.some((x) => x[1] === 0));
  caught('enough matches loses too -> [2]', [["if (n >= R.games) { hold('met'); continue; }", '']], [], pure);
  caught('one match short of the number is enough -> [2]', [['if (n >= R.games)', 'if (n >= R.games - 1)']], [], pure);
  caught('out of his tier -> [2]', [['Math.min(R.loss, lp - pp.decayFloorOf(lp));   // never', 'R.loss;   // never']], [], pure);
  caught('the named first day not read -> [2]', [["if (s0DateOf(season.start, day) < R.first) { hold('not-yet'); continue; }", '']], [], pure);
  caught('no guard before the close -> [2]', [["if (closing) { hold('closing'); continue; }", '']], [], pure);
  caught('the season 0 round for every season -> [5] season 1 differs', [], [['if (season.id === 0) { await decayRoundS0', 'if (DECAY_S0.rule) { await decayRoundS0']], (mu) => case5(mu.p).some((x) => !x[1]));
  caught('a recovery layer takes as the main chain does -> [6]', [], [['live = force && MAIN_CHAIN;', 'live = force;']], (mu) => J(round6(mu.p)) !== J(WANT6));
  caught('what does not say where it runs reads as the main chain -> [6]', [], [["process.env.GITHUB_ACTIONS === 'true'", "process.env.GITHUB_ACTIONS !== 'false'"]], (mu) => J(round6(mu.p)) !== J(WANT6));
  caught('a waiting take sent over a win that waits too -> [6]', [["  if (w) return 'wait';\n", '']], [], (mu) => J(behind6(mu.p)) !== J(WANTB));
  caught('an evening made up the next day -> [6]', [], [['((force && !live) || gone)', '(force && !live)']], (mu) => span6(mu.p) !== '9899/-');
  caught('judged on points the board has not taken -> [6]', [], [[" : (live && !lpWritten[sid] && lpWaiting(sid)) ? 'unwritten' : null };", ' : null };']], (mu) => J(unwritten6(mu.p)) !== J(WANTU));
  caught('on while the line is off -> [4] the shipped line takes points', [], [['const force = !!DECAY_S0.rule && SEASON_DECAY', 'const force = SEASON_DECAY']],
    (mu) => posts(run(rows0(), { XP_FILE: xp9(), DECAY_STATE_FILE: ready() }, at(N27, { DECAY_S0: '' }), mu.p), POINTS, A).length > 0);
  caught('the secret does not stop it -> [6]', [], [["const force = !!DECAY_S0.rule && SEASON_DECAY === 'live' && APPLY_MMR,", 'const force = !!DECAY_S0.rule && APPLY_MMR,']],
    (mu) => posts(run(rows0(), { XP_FILE: xp9(), DECAY_STATE_FILE: ready() }, at(N27, { SEASON_DECAY: 'shadow' }), mu.p), POINTS, A).length > 0);
  caught('the day marker not on disk before the writes -> [6] taken again', [], [['const saved = live && saveDecayState(ds);', 'const saved = live;']], (mu) => cut6(mu.p).again > 0);
  caught('the row\'s own receipt not read -> [6] taken twice when the state was lost', [["{ hold('landed'); out.landed.push({ k: r.k, lp, amount: took < led ? led - took : Math.min(R.loss, -took) }); (st.led = st.led || {})[r.k] = took; continue; }", '{}']], [], (mu) => J(lost6(mu.p).again) !== J([[], [], []]) && J(round6(mu.p)) !== J(WANT6));
  caught('a take called landed before its write did -> [6]', [], [['t.lp, t.lp - t.amount, false, took);', 't.lp, t.lp - t.amount, true, took);']], (mu) => fail6(mu.p).tk[0] !== '000');
  caught('a take that never landed called landed by the next one -> [6]', [['for (const x of st.tk) if (x[1] === k && x[0] !== day && x[4] === 0) x[4] = -1;', ';']], [], (mu) => J(cutOne(mu.D)) !== '[[39,1],[40,-1],[41,0]]');
  caught('the evening not read off the receipt -> [6] taken twice on an older state', [['dayOfRow(r.det) >= day || took < led', 'took < led']], [], (mu) => evict6(mu.p) !== '/9899/');
  caught('a missing receipt taken as nothing taken -> [2]', [["hold('receipt-gone'); st.led[r.k] = 0;", "st.led[r.k] = 0;"], ["x[4] === 0) x[4] = -1; continue; }\n", "x[4] === 0) x[4] = -1; }\n"]], [], pure);
  caught('the waiting take sent without a look at his row -> [6]', [["return row && (row.score | 0) === (t[2] | 0) ? 'send' : 'drop';", "return 'send';"], ["(took < 0 && took === led))) return 'landed';", "(took < 0 && took === led))) return 'send';"]], [], (mu) => J(wait6(mu.p)) !== J(WANTW));
  caught('the top read from Steam\'s copy -> [6] his win written over', [], [["'&format=json&cb=' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8));", "'&format=json');"]], (mu) => J(combos6(mu.p)) !== J(WANTC));
  caught('a waiting take sent past a match this state has not settled -> [6]', [], [['decayShadow.matchesOf(ds, open, k, 0, nowMs).open || ', '']], (mu) => J(combos6(mu.p)) !== J(WANTC));
  caught('a failed take left in the job\'s common queue of waiting writes -> [6] his win written over', [], [['clear: 0, rev: day + 1 }], {}); return !!(res && res.ok);', 'clear: 0, rev: day + 1 }], { retry: true }); return !!(res && res.ok);']], (mu) => J(combos6(mu.p)) !== J(WANTC) || J(wait6(mu.p)) !== J(WANTW));
  caught('a take left waiting once switched off -> [6]', [], [['if (!force && Array.isArray(ds.wait) && ds.wait.length) {', 'if (false) {']], (mu) => J(wait6(mu.p)) !== J(WANTW));
  caught('season 0 stamps as in force -> [6] lv carried into season 1', [], [['catchTab.rankedGamesOf(xs0[k]) }; }), season.id, now, live);', 'catchTab.rankedGamesOf(xs0[k]) }; }), season.id, now, true);']], (mu) => Object.values((settling6(mu.p).s.r1.state.DECAY_STATE_FILE || {}).vs).some((e) => e.lv === 1));
  caught('a failed take left to a run that can name him -> [6] the one who plays nothing keeps his points', [], [['waits = live && Array.isArray(ds.wait) && ds.wait.length > 0;', 'waits = false;']], (mu) => fail6(mu.p).a1.length === 0);
  caught('the pending hold gone -> [6]', [], [["hold: mt.open ? 'pending' : ", 'hold: ']], (mu) => held6(mu.p).a.length > 0);
  const O = (f, want) => (mu) => J(f(mu.p)) !== J(want);
  caught('only the last 24 hours\' unsettled matches hold him -> [8]', [['&& first(m) >= fromMs)', '&& first(m) >= nowMs - 24 * 3600000)']], [], O(open8, WANT8));
  caught('unsettled matches known by a record alone do not hold him -> [8]', [], [['recs.concat(starts), (m) => processed.has(m)', '[], (m) => processed.has(m)']], O(open8, WANT8));
  caught('a record stuck for good holds him for ever -> [8]', [['op[m.key] ? op[m.key][0] * 60000 : nowMs)', 'nowMs)']], [], O(open8, WANT8));
  caught('a stuck record forgotten after some days and met again as new -> [8]', [['else if (!seen.has(key) && op[key][0]', 'else if (op[key][0]']], [], (mu) => stuck8(mu.p) !== WANTK);
  caught('a match closed without counting is none -> [8]', [["if (r.voided) { hold('voided'); continue; }", '']], [], O(void8, WANTV));
  caught('a match he left counts as played -> [8]', [['if (!left(p, key)) (shut', '(shut']], [], O(void8, WANTV));
  caught('a match that did count held against nobody losing -> [8]', [['Math.max(0, c.length - grew)', 'c.length']], [], O(void8, WANTV));
  caught('a void of the judging run not seen -> [8]', [], [['for (const vk of (startsRes.voided || [])) if (vk.p) for', 'for (const vk of []) if (vk.p) for']], (mu) => same8(A, mu.p) !== 'true,');
  caught('the stalls not read -> [8]', [], [['if (judge && stood >= R.stop) {', 'if (judge && stood >= 1e9) {']], O(stall8, WANTS));
  caught('only the longest stall counted -> [8]', [['ms += Math.max(0,', 'ms = Math.max(ms,']], [], O(stall8, WANTS));
  caught('the job\'s own stall mark not kept -> [8]', [], [['if (decayShadow.noteStall(ds, signals.stall, nowMs, keepMs)) dirty = true;', '']], O(stall8, WANTS));
  caught('the state\'s own clock not read -> [8]', [], [['if (RUN.pulseUnread && Number(ds.last) > 0', 'if (false && Number(ds.last) > 0']], (mu) => unread8(mu.p) !== '/9899');
  caught('a partial read judged -> [8]', [], [["} else if (judge && !shardsComplete) console", "} else if (judge && false) console"]], (mu) => shard8(mu.p).a !== '');
  caught('the voids of the kept matches not noted -> [8]', [['{ noteVoid(st, p, m); ch = true; }', '{}']], [], O(void8, WANTV));
  caught('the settling hold gone -> [6] a second write over the settle\'s', [], [["hold: mt.open ? 'pending' : (decayHold && decayHold.has(sid)) ? 'settling' : ", "hold: mt.open ? 'pending' : "], [" : (live && !lpWritten[sid] && lpWaiting(sid)) ? 'unwritten' : null };", ' : null };']], (mu) => settling6(mu.p).a.length !== 1);
}

console.log(failN ? ('decay-s0: ' + failN + ' FAIL') : 'decay-s0: all ok');
process.exit(failN ? 1 : 0);
