'use strict';
// O1310 (2026-12-20): a quick / ranked 2V2 or 3V3 one player dropped out of around the team gamble, who never came back. His client wrote the
//   early refusal at the drop, the key read as a lone dissent (Q51), and a first strike left the match unsettled for everybody. Now, when he
//   sat on the opening host's own side and every other account of the start roster wrote an agreeing record, it settles without him
//   (validate.js earlyRefusalAlone, the switch T2_EARLY_SETTLE); he is excused: no leave, no points moved. Anything else: the old rule.
//   [1] the shape, in process: what it takes (quick, ranked, a 2V2, a couch pair at the table) and everything (a match that turned into a brawl too)
//       it must leave alone
//   [2] the real main() over the live order (starts; his refusal; the others' records minutes on): held for the grace, then settled --
//       the five are paid, he is no leaver and pays nothing; the same writes and state as the Q443 settle of a second strike (the marks of
//       the strike aside); beside a match he wrote nothing for: the five get the same
//   [3] left alone, through the main(): the opposing side, a sixth account without a record, the switch off, a key judged free before
//   [4] the stored verdict: a later run settles it with him still excused when his record is gone; his finished record that comes before
//       the settle settles everybody
//   [5] the strike: marked er, counts towards settling a later match of his, never towards convicting him (with the Q443 hold off too)
//   [6] seedcap: the key is audited on the five's scores; audited before on the refusal alone = taken again, once; switch off = as before
//   [7] wiring: the line in validate.yml and in seedcap.yml's main-channel step, nowhere else
//   [8] the cap (the user 2026-12-20: 2 per 7 days, shared with the other excuses of EAC_EXCUSE): under it excused and spent; past it the
//       match settles for the others exactly as when he wrote nothing, and he is a leave; old excuses out of the window do not count
//   [9] his own host-yield note beside it (Q510: a host of that side who handed the match over): one seat, one kind -- this one. Its own
//       allowance is spent, the shared list is not, and past it (switch on) the note opens no second excuse
//   [M] mutants
// Usage: node test/early-refusal-alone.js
const fs = require('fs'), path = require('path');
for (const k of ['PT_MODE', 'APPLY_MMR', 'ABSENT_GRACE_MS', 'STARTS_MATURITY_MS', 'GITHUB_STEP_SUMMARY', 'T2LD_K', 'T2LD_WINDOW_MS', 'T2LD_HOLD_LONE']) delete process.env[k];
process.env.STATE_SALT = 's'; process.env.T2_EARLY_SETTLE = '1';
const H = require('./lib/settle-stub.js');
const v = require(path.join(H.ROOT, 'validate.js')), sc = require(path.join(H.ROOT, 'seedcap.js'));

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };
const J = JSON.stringify, MIN = 60000, HOUR = 3600000, DAY = 24 * HOUR;
const P = [7310, 7311, 7312, 7313, 7314, 7315].map(H.SID);   // 3V3: seats 0-2 the opening host's side, 3-5 the other
const FIN = [9200, 8100, 7400, 6900, 6300, 5800], DIS = [3100, 2800, 2500, 2600, 2200, 1900];
const X = 1;   // the seat that drops
const pids = (ros) => Object.fromEntries(ros.map((s, i) => [i, s]).filter(([, s]) => s !== '0').map(([i, s]) => [i, v.pid(s)]));
// his own side wins unless o.win; o.conv = the match turned into a brawl (ranks = places by money), its block on every finished record
const TDB = (from, mask) => [0xEB | (1 << 8) | (4 << 16), from, mask, 0, 0];
function resD(mt, hash, seat, o) {
  o = o || {};
  const ros = o.ros || P, ts = ros.length / 2, win = o.win | 0, team = (seat / ts) | 0, sco = o.sc || FIN.slice(0, ros.length);
  const rank = o.rank != null ? o.rank : o.conv ? 1 + sco.filter((x) => x > sco[seat]).length : (team === win ? 1 + seat % ts : ts + 1 + seat % ts);
  const d = H.rec(0xB1, mt, hash, seat, rank, rank === 1 || (!o.conv && team === win && rank > 0), ros, sco, o.disp | 0);
  if (o.lv != null) d[7] = (o.lv << 1) | (d[7] & 1);
  d[9] = o.dur || 780;
  if (o.tag != null) d.push(0x74320000 | o.tag);
  if (o.conv) d.push(...TDB(o.conv[0], o.conv[1]));
  return d;
}
const earlyD = (mt, hash, o) => { o = o || {}; const ros = o.ros || P; return resD(mt, hash, o.seat != null ? o.seat : X, Object.assign({ rank: 0, disp: 2, lv: 2, dur: 300, sc: DIS.slice(0, ros.length) }, o, { conv: null })); };
const parsed = (sid, d, i) => ({ steamID: sid, shard: i | 0, d, dispCode: d[10 + (d[8] | 0)] | 0, disp: v.dispName(d[10 + (d[8] | 0)] | 0), roster: v.decodeRoster(d) });
// the key as it stands after the grace: his refusal, the others' finished records
function group(mt, hash, o) {
  o = o || {}; const ros = o.ros || P, at = o.seat != null ? o.seat : X;
  return ros.map((sid, s) => (sid === '0' ? null : s === at ? parsed(sid, earlyD(mt, hash, Object.assign({ ros, seat: at }, o.dis || {})), s) : parsed(sid, resD(mt, hash, s, Object.assign({ ros, win: o.win, conv: o.conv, sc: o.sc }, (o.fin && o.fin[s]) || {})), s))).filter(Boolean);
}
const start = (ros) => ({ t0: Date.now() - 20 * MIN, roster: pids(ros || P) });
const vecOf = (r) => J(r.d.slice(10, 10 + (r.d[8] | 0)));
const asSc = (r) => ({ d: r.d, roster: r.roster, w: String(r.steamID) });

const mutants = [];
function mutant(from, to, tag) {
  const src = fs.readFileSync(path.join(H.ROOT, 'validate.js'), 'utf8');
  if (src.split(from).length !== 2) { T(tag + ' mutant anchor found exactly once', false, from.slice(0, 90)); return null; }
  const out = path.join(H.ROOT, '.mutant-early-alone-' + process.pid + '-' + mutants.length + '-validate.js');
  fs.writeFileSync(out, src.replace(from, () => to)); mutants.push(out); return out;
}

const BOARDS = () => [{ id: 5, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] }, { id: 7, name: 'points', entries: P.map((s) => ({ steamID: s, score: 2000 })) }, { id: 8, name: 'cp_bank', entries: [] }, { id: 9, name: 'trust_tier', entries: [] }];
// the live order. o.seat: who drops; o.note: his host-yield exit note (0xBD, 12) is up from the second step on; o.none: he wrote nothing at all; o.miss: this seat's finished record never comes; o.back: his finished record
//   comes with that step; o.gone: his refusal is off the shards from that step on; o.env / o.script / o.seed
function play(mt, hash, o) {
  o = o || {};
  const at = o.seat != null ? o.seat : X, ros = P;
  const st = ros.map((sid, s) => ({ sid, d: H.rec(0xB2, mt, hash, s, 0, false, ros, null) }));
  const dis = { sid: ros[at], d: earlyD(mt, hash, { seat: at }) }, own = { sid: ros[at], d: resD(mt, hash, at, { win: o.win }) };
  const fin = ros.map((sid, s) => ({ sid, d: resD(mt, hash, s, { win: o.win, conv: o.conv }) })).filter((_, s) => s !== at && s !== o.miss);
  const yld = { sid: ros[at], d: H.rec(0xBD, mt, hash, at, 0, false, ros, null, 12) };
  const at2 = (i) => st.concat(o.note ? [yld] : [], o.none || (o.gone != null && i >= o.gone) ? [] : [dis], i >= 2 ? fin : [], o.back != null && i >= o.back ? [own] : []);
  const gaps = [0, 4 * MIN, 10 * MIN, 6 * MIN, 10 * MIN, 30 * MIN, 2 * HOUR, 10 * MIN], runs = [];
  let state = null;
  for (let i = 0; i < gaps.length; i++) {
    const files = state ? H.advance(state, gaps[i]) : (o.seed ? JSON.parse(J(o.seed)) : null);
    const r = H.runCron(H.shardBoards(i === 0 ? st : at2(i), BOARDS()), files, Object.assign({ T2_EARLY_SETTLE: '1' }, o.env || {}), o.script || null, 'early-alone');
    runs.push(r); state = r.state;
    if (r.code !== 0) break;
  }
  return { runs, key: H.keyOf(fin[0].d), ok: runs.length === gaps.length && runs.every((r) => r.code === 0) };
}
const last = (m) => m.runs[m.runs.length - 1], sg = (r) => r.state.SIGNALS_FILE || {};
const verdict = (m) => (sg(last(m)).t2lv || {})[m.key] || {};
const posts = (m, b, sid) => m.runs.reduce((a, r) => a.concat(H.postsOf(r, b, sid).map((x) => x.score)), []);
const leaves = (m, sid) => Math.max(...m.runs.map((r) => ((r.state.LEAVERS_FILE || {})[v.pid(sid)] || {}).leaves | 0));
const strikes = (m, sid) => (sg(last(m)).t2ld || {})[v.pid(sid)] || [];
const others = (at) => P.filter((_, s) => s !== at);
const pay = (m, at) => J(others(at).map((s) => [posts(m, 5, s), posts(m, 6, s), posts(m, 7, s)]));   // XP, hidden rating, points: the values
const payNoRating = (m, at) => J(others(at).map((s) => [posts(m, 5, s), posts(m, 7, s)]));
const settledRun = (m) => m.runs.findIndex((r) => posts({ runs: [r] }, 6, P[0]).length > 0);
const prior = (mt, sid, n, extra) => ({ SIGNALS_FILE: { players: {}, t2ld: { [v.pid(sid)]: Array.from({ length: n }, (_, i) => Object.assign({ m: (111 + i) + '_222_' + mt, t: Date.now() - (5 + i) * DAY, h: v.pid(H.SID(7399)), o: 0 }, extra || {})) } } });

console.log('=== a 2V2 / 3V3 one player dropped out of early on the opening host\'s side settles without him (O1310) ===');
try {
  // ---- [1] the shape ----
  {
    const E = (g, p) => v.earlyRefusalAlone(g, p === undefined ? start() : p, vecOf);
    const g = group(8, 0x7310), x = E(g);
    T('[1] quick 3V3: seat 1 named, the five agreeing records', !!x && x.sid === P[1] && x.seat === 1 && x.rest.length === 5 && x.rest.every((r) => r.steamID !== P[1]));
    T('[1] ranked 3V3, a mixed table, his side losing, seat 2, and the codes 3 and 4', !!E(group(9, 0x7311)) && !!E(group(8 | (0x3F << 11), 0x7312)) && !!E(group(8, 0x7313, { win: 1 })) && !!E(group(8, 0x7314, { seat: 2 }))
      && [3, 4].every((c) => !!E(group(8, 0x7315 + c, { dis: { disp: c } }))));
    const q = P.slice(0, 4);
    T('[1] a 2V2 (three agreeing)', !!E(group(5, 0x7320, { ros: q }), start(q)));
    const c6 = [P[0], '0', P[2], P[3], '0', P[5]], cmt = 8 | (((1 << 1) | (1 << 4)) << 17);   // seats 1 and 4: guests of 0 and 3
    T('[1] couch guests at the table (four accounts, six seats)', !!E(group(cmt, 0x7321, { ros: c6, seat: 2 }), start(c6)));
    T('[1] left alone: a match that turned into a brawl, with and without his seat among the gone', E(group(8, 0x7322, { conv: [2, 1 << X] })) === null && E(group(8, 0x7323, { conv: [2, 1 << 4] })) === null);
    const no = (why, grp, p) => T('[1] left alone: ' + why, v.earlyRefusalAlone(grp, p === undefined ? start() : p, vecOf) === null);
    no('he sat on the other side', group(8, 0x7330, { seat: 3 }));
    no('he is the opening host himself', group(8, 0x7331, { seat: 0 }));
    no('another account of the start roster wrote nothing', group(8, 0x7332).filter((r) => r.steamID !== P[4]));
    no('the opening host wrote nothing', group(8, 0x7333).filter((r) => r.steamID !== P[0]));
    no('a second one refused', group(8, 0x7334, { fin: { 2: { rank: 0, disp: 2, lv: 2, sc: DIS } } }));
    no('the others disagree on the scores', group(8, 0x7335, { fin: { 5: { sc: FIN.map((s) => s + 1) } } }));
    no('the others disagree on the winner', group(8, 0x7336, { fin: { 5: { rank: 1 } } }));
    no('no start roster', group(8, 0x7337), null);
    no('a start roster its voters split / a first-sighting entry', group(8, 0x7338), Object.assign(start(), { split: 1 }));
    no('a first-sighting entry', group(8, 0x7339), Object.assign(start(), { synth: 1 }));
    no('the start roster seats him elsewhere', group(8, 0x733A), { roster: Object.assign(pids(P), { 1: v.pid(P[2]), 2: v.pid(P[1]) }) });
    no('the start roster seats an account the records do not know', group(8, 0x733B), { roster: Object.assign(pids(P), { 4: v.pid(H.SID(7398)) }) });
    { const sw = [P[2], P[1], P[0], P[3], P[4], P[5]];   // the records seat the start roster's host at 2, its seat 2 at 0 (the seat gate drops this in main)
      no('the records name another opening host than the start roster', group(8, 0x734B, { ros: sw })); }
    no('his record names a seat', group(8, 0x733C, { dis: { tag: 1 } }));
    no('his record is as long as theirs', group(8, 0x733D, { dis: { lv: 6 } }));
    no('his record ended by his own choice (5)', group(8, 0x733E, { dis: { disp: 5 } }));
    no('a brawl code, a friends\' room', group(3, 0x733F));
    { const a = group(8, 0x7340); a.t2Aside = [{ sid: P[0], seat: 0 }]; no('the opening host had dropped and come back himself', a); }
    { const own = [P[0], P[1], P[2], '0', '0', '0']; no('nobody of the other side among the writers', group(8, 0x7341, { ros: own }), start(own)); }
  }
  // ---- [2] the main() ----
  const PAID = {};
  for (const [nm, mt, hash] of [['quick', 8, 0x7350], ['ranked', 9, 0x7351]]) {
    const m = play(mt, hash), none = play(mt, hash, { none: true }), q443 = play(mt, hash, { env: { T2_EARLY_SETTLE: '' }, seed: prior(mt, P[X], 1) }), same = play(mt, hash, { seed: prior(mt, P[X], 1) });
    PAID[mt] = m;
    T('[2] ' + nm + ': held while his finished record may come, then settled: the five rated once, nobody a leaver', m.ok && settledRun(m) >= 3 && others(X).every((s) => posts(m, 6, s).length === 1) && P.every((s) => leaves(m, s) === 0)
      && m.runs.slice(0, settledRun(m)).some((r) => /wrote only an early team-gamble refusal/.test(r.out)) && m.runs.some((r) => /settles without him: an early refusal on the opening host's side/.test(r.out)), J([m.ok, settledRun(m), others(X).map((s) => posts(m, 6, s).length), P.map((s) => leaves(m, s))]));
    T('[2] ' + nm + ': nothing of his moves (no rating, no points, no fine); flagged once; the verdict stored with his excuse', posts(m, 6, P[X]).length === 0 && posts(m, 7, P[X]).length === 0 && verdict(m).v === 'settle' && J(verdict(m).ex) === J([v.pid(P[X])])
      && strikes(m, P[X]).length === 1 && strikes(m, P[X])[0].er === 1, J([posts(m, 6, P[X]), posts(m, 7, P[X]), verdict(m), strikes(m, P[X])]));
    // the settle of a second strike under the Q443 hold is the treatment he had before: every write the same, the state too but for the marks
    const clean = (r) => { const s = JSON.parse(J(sg(r))); for (const k of Object.keys(s.t2ld || {})) for (const e of s.t2ld[k]) { delete e.er; delete e.hd; delete e.t; } const t = s.t2lv || {}; for (const k of Object.keys(t)) { delete t[k].t; delete t[k].er; } return J([s.t2ld, t]); };
    T('[2] ' + nm + ': as the Q443 settle of a second strike, but for the mark on the strike', pay(same, X) === pay(q443, X) && clean(last(same)) === clean(last(q443)) && settledRun(same) === settledRun(q443), J([pay(same, X), pay(q443, X)]));
    T('[2] ' + nm + ': the five get what they get when he wrote nothing (there he is a leaver)', pay(m, X) === pay(none, X) && leaves(none, P[X]) === 1, J([pay(m, X), pay(none, X), leaves(none, P[X])]));
  }
  {
    const lost = play(9, 0x7352, { win: 1 }), lostNone = play(9, 0x7352, { win: 1, none: true }), lostQ443 = play(9, 0x7352, { win: 1, env: { T2_EARLY_SETTLE: '' }, seed: prior(9, P[X], 1) });
    // an excused seat is left out of the team's hidden rating, as every excuse is (Q56 / Q443 / O886): his side lost, so his teammates lose less
    //   rating and the winners gain less than when he is a leave (rated at his pre-match rating) -- points, XP and CP as there
    T('[2] ranked, his side lost: every value as the Q443 settle of a second strike (the excused seat out of the rating)', lost.ok && pay(lost, X) === pay(lostQ443, X), J([pay(lost, X), pay(lostQ443, X)]));
    T('[2] ranked, his side lost: XP and points as when he wrote nothing; the hidden ratings not (the leave is rated, the excuse is not)', payNoRating(lost, X) === payNoRating(lostNone, X) && pay(lost, X) !== pay(lostNone, X), J([pay(lost, X), pay(lostNone, X)]));
    T('[2] ranked, his side lost: his teammates pay no more than when he wrote nothing', lost.ok && [0, 2].every((s) => posts(lost, 7, P[s]).slice(-1)[0] >= posts(lostNone, 7, P[s]).slice(-1)[0]), J([0, 2].map((s) => [posts(lost, 7, P[s]), posts(lostNone, 7, P[s])])));
  }
  // ---- [3] left alone ----
  const free = (m, at) => m.ok && verdict(m).v === 'free' && P.every((s) => posts(m, 6, s).length === 0) && strikes(m, P[at]).length === 1 && strikes(m, P[at])[0].er == null;
  T('[3] on the other side: unsettled as before', free(play(8, 0x7360, { seat: 3 }), 3));
  T('[3] a sixth account whose record never came: unsettled as before', (() => { const m = play(8, 0x7361, { miss: 4 }); return m.ok && verdict(m).v !== 'settle' && P.every((s) => posts(m, 6, s).length === 0); })());
  T('[3] the switch off (unset, \'0\', \'on\'): unsettled as before', ['', '0', 'on'].every((e, i) => free(play(8, 0x7362 + i, { env: { T2_EARLY_SETTLE: e } }), X)));
  {
    const key = H.keyOf(resD(8, 0x7366, 0)), seed = { SIGNALS_FILE: { players: {}, flagged: { [key]: Date.now() - HOUR }, t2ld: { [v.pid(P[X])]: [{ m: key, t: Date.now() - HOUR, h: v.pid(P[0]), o: 0 }] }, t2lv: { [key]: { p: v.pid(P[X]), t: Date.now() - HOUR, v: 'free' } } } };
    const m = play(8, 0x7366, { seed });
    T('[3] judged free before the rule came: stays free', m.ok && verdict(m).v === 'free' && P.every((s) => posts(m, 6, s).length === 0));
    T('[3] a match that turned into a brawl (his seat among the gone / another\'s), either side winning: unsettled as before', [[X, 0], [X, 1], [4, 0]].every(([seat, win], i) => free(play(9, 0x7367 + i, { conv: [2, 1 << seat], win }), X)));
  }
  // ---- [4] the stored verdict ----
  {
    const at = settledRun(PAID[8]);
    const gone = play(8, 0x7370, { gone: at });
    T('[4] his refusal off the shards when it settles: he is excused all the same', gone.ok && others(X).every((s) => posts(gone, 6, s).length === 1) && leaves(gone, P[X]) === 0, J([at, others(X).map((s) => posts(gone, 6, s).length), leaves(gone, P[X])]));
    const back = play(8, 0x7371, { back: 3 });
    T('[4] his finished record came while the key was held: all six settle, nobody struck', back.ok && P.every((s) => posts(back, 6, s).length === 1) && strikes(back, P[X]).length === 0, J([P.map((s) => posts(back, 6, s).length), strikes(back, P[X])]));
  }
  // ---- [5] the strike ----
  {
    const next = (extra, env, seat) => play(9, 0x7380, { seat: seat == null ? 3 : seat, seed: prior(9, P[seat == null ? 3 : seat], 1, extra), env });
    const held = next({ er: 1 }), was = next({});
    T('[5] a later refusal on the other side, after one of these: settles as after any strike, he is excused', held.ok && verdict(held).v === 'settle' && leaves(held, P[3]) === 0 && pay(held, 3) === pay(was, 3), J([verdict(held), leaves(held, P[3])]));
    const off = { T2LD_HOLD_LONE: '0' }, convict = next({}, off), spare = next({ er: 1 }, off);
    T('[5] with the Q443 hold off: a plain first strike convicts on the second, one of these does not', leaves(convict, P[3]) === 1 && leaves(spare, P[3]) === 0 && verdict(spare).v === 'settle', J([leaves(convict, P[3]), leaves(spare, P[3]), verdict(spare)]));
    const again = play(9, 0x7381, { seed: prior(9, P[X], 3), env: off });
    { const mixed = { SIGNALS_FILE: { players: {}, t2ld: { [v.pid(P[3])]: [0, 1, 2].map((i) => Object.assign({ m: (131 + i) + '_222_9', t: Date.now() - (5 + i) * DAY, h: v.pid(H.SID(7399)), o: 0 }, i === 0 ? { er: 1 } : {})) } } };
      const m3 = play(9, 0x7382, { seat: 3, seed: mixed, env: off });
      T('[5] with the hold off: one of these beside two plain strikes -- the plain ones convict him on their own', leaves(m3, P[3]) === 1, J([leaves(m3, P[3]), verdict(m3)])); }
    T('[5] with the hold off and three strikes behind him: this shape still settles without convicting him', again.ok && verdict(again).v === 'settle' && leaves(again, P[X]) === 0);
  }
  // ---- [6] seedcap ----
  {
    const g = group(8, 0x7390).map(asSc), m = H.keyOf(g[0].d), starts = { [m]: start() }, st = () => ({ audited: {}, chain: {} });
    const x = sc.pendingOfGroup(st(), m, g, { starts });
    T('[6] audited on the five\'s scores, the five its claimants', !!x && J(x.scores) === J(FIN) && J(x.self) === J([0, 2, 3, 4, 5]) && x.w === 5, J(x && [x.scores, x.self, x.w]));
    const outside = g.concat([Object.assign(asSc(parsed(H.SID(7397), resD(8, 0x7390, 4, { sc: DIS }), 9)))]);
    T('[6] a record of an account the start roster does not seat changes nothing', (() => { const y = sc.pendingOfGroup(st(), m, outside, { starts }); return !!y && J(y.scores) === J(FIN); })());
    const p = sc.pickAuditable(st(), { [m]: g }, { starts });
    T('[6] picked once, marked al', p.length === 1 && p[0].al === 1 && !p[0].re);
    const alone = { audited: { [m]: { c: 50000, s: 3100, o: 0, t: 1, k: 'root' } }, chain: {} }, p2 = sc.pickAuditable(alone, { [m]: g }, { starts });
    T('[6] audited before on the refusal alone: taken again, once, on the five\'s scores', p2.length === 1 && p2[0].re === 1 && p2[0].al === 1 && J(p2[0].scores) === J(FIN)
      && sc.pickAuditable({ audited: { [m]: { c: 1, s: 1, o: 0, t: 1, k: 'root', al: 1 } }, chain: {} }, { [m]: g }, { starts }).length === 0);
    T('[6] settled already, its start entry gone: audited all the same, by the roster the records name', (() => { const y = sc.pendingOfGroup(st(), m, g, { starts: {} }); return !!y && J(y.scores) === J(FIN) && J(y.self) === J([0, 2, 3, 4, 5]); })());
    T('[6] a start entry its voters split, a caller without the starts file, or the other side: not auditable, as before', sc.pendingOfGroup(st(), m, g, {}) === null && sc.pendingOfGroup(st(), m, g, { starts: { [m]: Object.assign(start(), { split: 1 }) } }) === null && (() => { const h = group(8, 0x7391, { seat: 3 }).map(asSc), k = H.keyOf(h[0].d); return sc.pendingOfGroup(st(), k, h, { starts: { [k]: start() } }) === null; })());
    const r = require('child_process').spawnSync(process.execPath, ['-e', 'const s=require(process.argv[1]);process.stdout.write(String(s.earlyAloneRecs(process.argv[2],JSON.parse(process.argv[3]),JSON.parse(process.argv[4]))))', path.join(H.ROOT, 'seedcap.js'), m, J(g), J(starts)], { env: Object.assign({}, process.env, { T2_EARLY_SETTLE: '' }), encoding: 'utf8' });
    T('[6] the switch off in the audit step: not auditable, as before', r.status === 0 && r.stdout === 'null', r.stderr.slice(0, 200));
    T('[6] applyAudit keeps the mark', /if \(x\.al\) st\.audited\[x\.m\]\.al = 1;/.test(fs.readFileSync(path.join(H.ROOT, 'seedcap.js'), 'utf8')));
  }
  // ---- [8] the cap ----
  // (the user 2026-12-20: 2 per 7 days, an allowance of its own; behind T2_EARLY_CAP, '0' as shipped = past it counted and still excused)
  {
    const DAYS = (n) => Math.floor((Date.now() - n * DAY) / 1000), ON = { T2_EARLY_CAP: '1' };
    const lea = (m) => (((last(m).state.LEAVERS_FILE || {})[v.pid(P[X])]) || {}).ea || [], led = (m) => (((last(m).state.LEAVERS_FILE || {})[v.pid(P[X])]) || {}).ed || [];
    const seed = (o) => ({ LEAVERS_FILE: { [v.pid(P[X])]: Object.assign({ leaves: 0, lastMatch: '' }, o) } });
    const first = PAID[9];
    const one = play(9, 0x73C0, { seed: seed({ ea: [DAYS(2)] }), env: ON });
    const past = play(9, 0x73C1, { seed: seed({ ea: [DAYS(1), DAYS(3)] }), env: ON }), pastNone = play(9, 0x73C1, { seed: seed({ ea: [DAYS(1), DAYS(3)] }), none: true, env: ON });
    const pastOff = play(9, 0x73C3, { seed: seed({ ea: [DAYS(1), DAYS(3)] }) });
    const old = play(9, 0x73C2, { seed: seed({ ea: [DAYS(8), DAYS(9)] }), env: ON });
    const shared = play(9, 0x73C4, { seed: seed({ ed: [DAYS(1), DAYS(3)] }), env: ON });
    T('[8] the first one (the switch as shipped): excused, one of his own allowance spent, the shared list untouched', first.ok && leaves(first, P[X]) === 0 && lea(first).length === 1 && led(first).length === 0
      && first.runs.some((r) => r.out.indexOf('excused, no conviction (O1310; 1 of 2 in the window)') >= 0), J([lea(first), led(first)]));
    T('[8] the switch on, one in the window already: excused, the second spent', one.ok && leaves(one, P[X]) === 0 && lea(one).length === 2 && posts(one, 7, P[X]).length === 0, J(lea(one)));
    T('[8] the switch on, two in the window: the match settles for everybody as when he wrote nothing (every value), and he is a leave', past.ok && leaves(past, P[X]) === 1 && pay(past, X) === pay(pastNone, X)
      && J(posts(past, 7, P[X])) === J(posts(pastNone, 7, P[X])) && posts(past, 7, P[X]).length === 1 && past.runs.some((r) => /past 2 excuses in the window -- convicted as a leave \(O1310\)/.test(r.out)) && lea(past).length === 2, J([pay(past, X), pay(pastNone, X), posts(past, 7, P[X]), posts(pastNone, 7, P[X])]));
    T('[8] ... his verdict, strike and flag as the excused one\'s (the verdict is the match\'s, the cap is the settle\'s)', verdict(past).v === 'settle' && strikes(past, P[X])[0].er === 1);
    T('[8] the switch as shipped, two in the window: still excused, counted (a third on his list), logged as past it', pastOff.ok && leaves(pastOff, P[X]) === 0 && lea(pastOff).length === 3 && posts(pastOff, 7, P[X]).length === 0
      && pastOff.runs.some((r) => r.out.indexOf('3 of 2 in the window, past it: counted only, the cap is off') >= 0), J([lea(pastOff), leaves(pastOff, P[X])]));
    T('[8] the switch on, two older than seven days: excused', old.ok && leaves(old, P[X]) === 0 && lea(old).length === 1, J(lea(old)));
    T('[8] its own allowance: two anti-cheat / early-host / migration excuses in the window do not stop it (switch on), and it takes none of theirs', shared.ok && leaves(shared, P[X]) === 0 && lea(shared).length === 1 && led(shared).length === 2, J([lea(shared), led(shared)]));
    {   // and the other way: an excuse given here leaves the O886 / Q414 / Q471 list as it was
      const lv = last(first).state.LEAVERS_FILE || {}, h = v.pid(P[X]), now = Date.now();
      const plan = v.eacExcusePlan([], [{ steamID: P[X], seat: X }], { nd: [h] }, lv, now, () => false, null);
      T('[8] its own allowance: after this one, an anti-cheat note of his is the first of that list', v.eacExcuseUsed(lv, h, now) === 0 && v.t2EarlyUsed(lv, h, now) === 1 && plan.ex.has(h) && plan.ex.get(h).by === 'note', J([v.eacExcuseUsed(lv, h, now), v.t2EarlyUsed(lv, h, now)]));
    }
  }
  // ---- [9] a host-yield note of his beside the early refusal (Q510) ----
  const NOW_S = Math.floor(Date.now() / 1000), FULL = [NOW_S - 86400, NOW_S - 3 * 86400], EA2 = { LEAVERS_FILE: { [v.pid(P[X])]: { leaves: 0, lastMatch: '', ea: FULL } } }, ED2 = { LEAVERS_FILE: { [v.pid(P[X])]: { leaves: 0, lastMatch: '', ed: FULL } } };
  const listOf = (m, k) => (((last(m).state.LEAVERS_FILE || {})[v.pid(P[X])]) || {})[k] || [];
  const said = (m, re) => m.runs.some((r) => re.test(r.out)), Q510_LINE = /handed the match over to the (?:new host|majority's new host)/;
  {
    const both = play(9, 0x73D0, { note: true }), bare = play(9, 0x73D0);
    const kept = both.runs.some((r) => ((((r.state.STARTS_FILE || {})[both.key]) || {}).ny || []).indexOf(v.pid(P[X])) >= 0);
    T('[9] both: the note is on the key\'s entry, he is excused as the early one -- his own allowance spent once, the shared list untouched, no leave', both.ok && kept && leaves(both, P[X]) === 0 && listOf(both, 'ea').length === 1 && listOf(both, 'ed').length === 0
      && said(both, /dropped out early on the opening host's side and never came back -- excused, no conviction \(O1310; 1 of 2 in the window\)/) && !said(both, Q510_LINE), J([kept, leaves(both, P[X]), listOf(both, 'ea'), listOf(both, 'ed')]));
    T('[9] ... and the note changes nobody\'s XP, rating or points', bare.ok && pay(both, X) === pay(bare, X) && J(posts(both, 7, P[X])) === J(posts(bare, 7, P[X])), J([pay(both, X), pay(bare, X)]));
    const sharedFull = play(9, 0x73D1, { note: true, seed: ED2 });
    T('[9] the shared list full (two in the window): excused all the same, that list as it was', sharedFull.ok && leaves(sharedFull, P[X]) === 0 && J(listOf(sharedFull, 'ed')) === J(FULL) && listOf(sharedFull, 'ea').length === 1, J([listOf(sharedFull, 'ea'), listOf(sharedFull, 'ed')]));
    const past = play(9, 0x73D2, { note: true, seed: EA2, env: { T2_EARLY_CAP: '1' } });
    T('[9] the switch on, his own allowance full: a leave, the note opens no second excuse on the shared list', past.ok && leaves(past, P[X]) === 1 && listOf(past, 'ed').length === 0 && listOf(past, 'ea').length === 2
      && said(past, /past 2 excuses in the window -- convicted as a leave \(O1310\)/) && !said(past, Q510_LINE), J([leaves(past, P[X]), listOf(past, 'ed')]));
    const h = v.pid(P[X]), plan = (x, pend, early) => v.eacExcusePlan([], [Object.assign({ steamID: P[X], seat: X }, x)], pend, {}, Date.now(), () => false, early || null).ex.get(h);
    T('[9] the plan, one kind each: the mark alone, the note alone, both, both beside an anti-cheat note', J([plan({ er: 1 }, {}), plan({}, { ny: [h] }), plan({ er: 1 }, { ny: [h] }), plan({ er: 1 }, { nd: [h], ny: [h] })].map((x) => x && x.by)) === J(['alone', 'yield', 'alone', 'note']));
  }
  // ---- [7] wiring ----
  {
    const y = (f) => fs.readFileSync(path.join(H.ROOT, '.github/workflows', f), 'utf8'), n = (s) => (s.match(/^ {10}T2_EARLY_SETTLE: '1'/gm) || []).length;
    const sy = y('seedcap.yml'), step = sy.slice(sy.lastIndexOf('- name:', sy.indexOf('SEEDCAP_CHANNEL: ea')), sy.indexOf('run: node seedcap.js', sy.indexOf('SEEDCAP_CHANNEL: ea')));
    T('[7] validate.yml and the main channel\'s audit step carry the same line; the other channels none', n(y('validate.yml')) === 1 && n(sy) === 1 && n(step) === 1 && n(y('demo.yml')) === 0 && n(y('playtest.yml')) === 0);
    const cap = (s) => (s.match(/^ {10}T2_EARLY_CAP: '0'$/gm) || []).length, capAny = (s) => (s.match(/T2_EARLY_CAP\b/g) || []).length;
    T('[7] the cap ships off: T2_EARLY_CAP \'0\' in validate.yml\'s run step, named nowhere else among the workflows', cap(y('validate.yml')) === 1 && capAny(y('validate.yml')) >= 1
      && ['seedcap.yml', 'demo.yml', 'playtest.yml'].every((f) => capAny(y(f)) === 0) && v.T2_EARLY_EXCUSE.ENFORCE === false);
  }
  // ---- [M] mutants ----
  {
    const E = (file, grp, p) => { const mv = require(file); return mv.earlyRefusalAlone(grp, p === undefined ? start() : p, vecOf); };
    const unit = (tag, from, to, grp, p) => { const s = mutant(from, to, tag); if (s) T('[M] ' + tag + ' -> [1]', v.earlyRefusalAlone(grp, p === undefined ? start() : p, vecOf) === null && E(s, grp, p) !== null); };
    unit('the side is not asked', 'if (!ld || ld.opp || !ld.host', 'if (!ld || !ld.host', group(8, 0x73A0, { seat: 3 }));
    unit('the others on the start roster are not asked', "  for (const s of Object.keys(ro)) if (ro[s] != null && ro[s] !== me && !wrote.has(ro[s])) return null;\n", '', group(8, 0x73A1).filter((r) => r.steamID !== P[4]));
    unit('his record may be as long as theirs', ' || !rejoinEarlyOnly(ld.recs, ld.rest)) return null;\n  const me', ') return null;\n  const me', group(8, 0x73A2, { dis: { lv: 6 } }));
    unit('the host who came back is not asked', "  if ((g.t2Aside || []).some((a) => (a.seat | 0) === 0)) return null;\n", '', (() => { const a = group(8, 0x73A3); a.t2Aside = [{ sid: P[0], seat: 0 }]; return a; })());
    unit('his seat on the start roster is not asked', "  if (ro[ld.seat] !== me) return null;\n", '', group(8, 0x73A4), { roster: Object.assign(pids(P), { 1: v.pid(P[2]), 2: v.pid(P[1]) }) });
    { const own = [P[0], P[1], P[2], '0', '0', '0']; unit('the other side is not asked', "  if (!ld.rest.some((r) => teamOfSeat(r.d[5] | 0, ts) !== teamOfSeat(0, ts))) return null;\n", '', group(8, 0x73A5, { ros: own }), start(own)); }
    unit('the opening host at seat 0 not asked', "  if (!ld.rest.some((r) => (r.d[5] | 0) === 0 && pid(String(r.steamID)) === ro[0])) return null;\n", '',
      group(8, 0x73A6, { ros: [P[2], P[1], P[0], P[3], P[4], P[5]] }));
    unit('a match that turned is not asked', "  if (teamDropOf(g)) return null;\n", '', group(8, 0x73A7, { conv: [2, 1 << X] }));
    const mf = mutant("else if (vd === 'settle' && list.some((e) => e && e.er) && t2ldVerdict(list.filter((e) => e && !e.er), cur, now) !== 'settle')", "else if (vd === 'settle' && list.some((e) => e && e.er))", 'one er spares him whatever the plain strikes say');
    if (mf) T('[M] one er strike spares him whatever the plain ones say -> [5] two plain strikes no longer convict', leaves(play(9, 0x73B4, { seat: 3, env: { T2LD_HOLD_LONE: '0' }, script: mf,
      seed: { SIGNALS_FILE: { players: {}, t2ld: { [v.pid(P[3])]: [0, 1, 2].map((i) => Object.assign({ m: (141 + i) + '_222_9', t: Date.now() - (5 + i) * DAY, h: v.pid(H.SID(7399)), o: 0 }, i === 0 ? { er: 1 } : {})) } } } }), P[3]) === 0);
    const ms = mutant("else if (vd === 'settle' && list.some((e) => e && e.er) &&", "else if (false && vd === 'settle' && list.some((e) => e && e.er) &&", 'the mark not read');
    if (ms) T('[M] the mark on the strike not read -> [5] convicts him', leaves(play(9, 0x73B0, { seat: 3, seed: prior(9, P[3], 1, { er: 1 }), env: { T2LD_HOLD_LONE: '0' }, script: ms }), P[3]) === 1);
    const ex = mutant("if (Array.isArray(c.t2er)) for (const x of leavers0) if (c.t2er.indexOf(pid(String(x.steamID))) >= 0) x.er = 1;", '', 'his seat not marked for the plan');
    if (ex) T('[M] his seat not marked for the plan -> [2] he is a leaver', leaves(play(9, 0x73B1, { script: ex }), P[X]) === 1);
    const twoEa = { LEAVERS_FILE: { [v.pid(P[X])]: { leaves: 0, lastMatch: '', ea: [Math.floor(Date.now() / 1000) - 3600, Math.floor(Date.now() / 1000) - 7200] } } };
    const twoEd = { LEAVERS_FILE: { [v.pid(P[X])]: { leaves: 0, lastMatch: '', ed: [Math.floor(Date.now() / 1000) - 3600, Math.floor(Date.now() / 1000) - 7200] } } };
    const capOff = mutant("      if (over && T2_EARLY_EXCUSE.ENFORCE) capped.push(", "      if (over) capped.push(", 'the switch not read');
    if (capOff) T('[M] the switch not read (always enforced) -> [8] the shipped switch convicts him', leaves(play(9, 0x73B2, { seed: twoEa, script: capOff }), P[X]) === 1);
    const capNone = mutant("      if (over && T2_EARLY_EXCUSE.ENFORCE) capped.push(", "      if (false) capped.push(", 'the cap not read');
    if (capNone) T('[M] the cap not read -> [8] the switch on, he is excused past it', leaves(play(9, 0x73B5, { seed: twoEa, env: { T2_EARLY_CAP: '1' }, script: capNone }), P[X]) === 0);
    const sharedM = mutant("      const over = t2EarlyUsed(leavers, h, now) >= T2_EARLY_EXCUSE.CAP;\n", "      const over = eacExcuseUsed(leavers, h, now) >= T2_EARLY_EXCUSE.CAP;\n", 'the shared list read');
    if (sharedM) T('[M] the shared list read instead of its own -> [8] two anti-cheat excuses stop it', leaves(play(9, 0x73B6, { seed: twoEd, env: { T2_EARLY_CAP: '1' }, script: sharedM }), P[X]) === 1);
    const spend = mutant("        noteT2Early(leavers, hx, nowMs);\n", '', 'nothing spent');
    if (spend) { const m = play(9, 0x73B7, { script: spend }); T('[M] the excuse not spent -> [8] his allowance stays empty', m.ok && ((((last(m).state.LEAVERS_FILE || {})[v.pid(P[X])]) || {}).ea || []).length === 0 && leaves(m, P[X]) === 0); }
    const yFirst = mutant("    if (!by && x.er) by = 'alone';", "    if (!by && ny.indexOf(h) >= 0) by = 'yield';\n    if (!by && x.er) by = 'alone';", 'the host-yield note read first');
    if (yFirst) { const m = play(9, 0x73D3, { note: true, script: yFirst }), f = play(9, 0x73D4, { note: true, seed: ED2, script: yFirst });
      T('[M] the host-yield note read first -> [9] the shared list pays for it, and full it convicts him', listOf(m, 'ed').length === 1 && listOf(m, 'ea').length === 0 && leaves(f, P[X]) === 1, J([listOf(m, 'ed'), listOf(m, 'ea'), leaves(f, P[X])])); }
    const twice = mutant("      if (over && T2_EARLY_EXCUSE.ENFORCE) capped.push(", "      if (over && T2_EARLY_EXCUSE.ENFORCE && ny.indexOf(h) >= 0) ex.set(h, { by: 'yield', seat: x.seat | 0, who: [] }); else if (over && T2_EARLY_EXCUSE.ENFORCE) capped.push(", 'a second excuse past the first');
    if (twice) T('[M] past his own allowance the note excuses him -> [9] no leave', leaves(play(9, 0x73D5, { note: true, seed: EA2, env: { T2_EARLY_CAP: '1' }, script: twice }), P[X]) === 0);
    const back = mutant("const erPart = (xs) => Object.assign({ t2ex: xs.filter((h) => erNow.indexOf(h) < 0) }", "const erPart = (xs) => Object.assign({ t2ex: xs }", 'the Q56 excuse kept');
    if (back) T('[M] the verdict still excuses him itself (the cap skipped) -> [8] he is excused past it', leaves(play(9, 0x73B3, { seed: twoEa, env: { T2_EARLY_CAP: '1' }, script: back }), P[X]) === 0);
  }
} finally { for (const f of mutants) { try { fs.unlinkSync(f); } catch (e) {} } }
console.log(failN ? ('early-refusal-alone: ' + failN + ' FAIL') : 'early-refusal-alone: all ok');
process.exit(failN ? 1 : 0);
