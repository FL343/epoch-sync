'use strict';
// test/lib/lp-giveback-world.js -- the world of the points give-back tests (O1326): a ranked 1V1 of A and B every run, the listed
//   accounts S1..S6 on the points board. Shared by test/lp-giveback.js and test/lp-giveback-cut.js (not a test file itself).
const fs = require('fs'), path = require('path'), os = require('os');
const H = require('./settle-stub.js');
for (const k of H.SCRUB) delete process.env[k];
process.env.STATE_SALT = 's';
const v = require(H.VALIDATE);
const PP = require('../../points-plan.js');

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };
const end = (name) => { console.log(failN ? '\n=== FAIL -- ' + failN + ' fail (' + name + ') ===' : '\n=== PASS -- 0 fail (' + name + ') ==='); process.exit(failN ? 1 : 0); };
const J = JSON.stringify;
const NOW = Date.now(), MIN = 60000, DAY = 86400000;
const LP = 7, BAN = 72, F = PP.RECEIPT_F, TAG = 'lp-giveback';
const A = H.SID(13261), B = H.SID(13262);
const S1 = H.SID(13271), S2 = H.SID(13272), S3 = H.SID(13273), S4 = H.SID(13274), S5 = H.SID(13275), S6 = H.SID(13276);
const P = (sid) => v.pid(sid);
const until = new Date(NOW + 2 * DAY).toISOString();
const M = (h) => h + '_1234_2';
const M6 = (h) => h + '_-1234_262146';   // a turned match's key: its type runs to six digits
const listOf = (rows, o) => Object.assign({ v: 1, channel: 'ea', id: 'lp-a', season: 0, until, rows }, o || {});
const ring = (...evs) => PP.lpDetails(null, evs.reduce((r, e) => PP.receiptPush(r, e[0], e[1], e[2] || 0, 0), []));
// S1: the match is on his ring as a leave; S2: pushed off it long ago; S3: two matches; S4: 595 + 10 crosses a tier line
const ROWS = { [A]: { s: 1500, d: ring([51, 20]) }, [B]: { s: 1500, d: ring([52, -20]) }, [S1]: { s: 1000, d: ring([61, 30], [101, -10, F.LEAVE]) }, [S2]: { s: 2500, d: ring([62, 12]) },
  [S3]: { s: 700, d: ring([103, -6, F.LEAVE], [104, -8, F.LEAVE]) }, [S4]: { s: 595, d: ring([105, -10, F.LEAVE], [63, 5]) }, [S5]: { s: 900, d: ring([106, -30, F.LEAVE]) },
  [S6]: { s: 6500, d: ring([64, 9], [PP.DECAY_MH | 0, -90, F.LEAVE]) } };
const OWED = [[S1, 101, 10], [S2, 102, 30], [S3, 103, 6], [S3, 104, 8], [S4, 105, 10]].map((x) => [P(x[0]), M(x[1]), x[2]]);
const WANT = { [S1]: 1010, [S2]: 2530, [S3]: 714, [S4]: 605 };
const SIDS = Object.keys(WANT);
// the list of the death sweep: + a decay row (S6)
const OWED6 = OWED.concat([[P(S6), 'decay-a', 50]]), WANT6 = Object.assign({ [S6]: 6550 }, WANT), SIDS6 = Object.keys(WANT6);
const MT = 2;   // a ranked 1V1
function recsOf(hash, startsOnly) {
  const ros = [A, B], sc = [6000, 3000];
  const s = ros.map((x, seat) => ({ sid: x, d: H.rec(0xB2, MT, hash, seat, 0, false, ros, sc) }));
  return startsOnly ? s : s.concat(ros.map((x, seat) => ({ sid: x, d: H.rec(0xB1, MT, hash, seat, seat + 1, seat === 0, ros, sc) })));
}
const world = (o) => {
  o = o || {};
  const rows = o.rows || ROWS;
  const b = [{ id: 5, name: 'progress', entries: [A, B].concat(SIDS, S5, S6).map((s) => ({ steamID: s, score: 300 })) }, { id: 6, name: 'rating', entries: [] },
    { id: LP, name: 'points', entries: Object.keys(rows).filter((s) => !(o.hide || []).includes(s)).map((s) => ({ steamID: s, score: rows[s].s, details: rows[s].d })) }, { id: 8, name: 'cp_bank', entries: [] }];
  if (o.ban) b.push({ id: BAN, name: 'ban_board', entries: o.ban.map((s) => ({ steamID: s, score: 1, details: [0, 0] })) });
  const i = o.i | 0, recs = [];
  for (let k = 0; k <= i; k++) recs.push(...recsOf(0x13261 + k, o.startsOnly));
  recs.push(...recsOf(0x13261 + i + 1, true), ...recsOf(0x13261 + i + 2, true));
  return H.shardBoards(recs, b);
};
const noFile = (st) => { const s = Object.assign({}, st); delete s.LP_GIVEBACK_FILE; return s; };
// a match settles on the run after the one that first saw its starts; the list is there on the settling run
const starts = (o, st) => { const r = H.runCron(world(Object.assign({}, o, { startsOnly: true })), st ? H.advance(noFile(st), 5 * MIN) : null, null, null, TAG); if (r.code !== 0) throw new Error('starts run ' + r.code + r.out.slice(-600)); return r; };
const withList = (st, list) => Object.assign(H.advance(noFile(st), 5 * MIN), list === undefined ? { LP_GIVEBACK_FILE: listOf(OWED) } : list === null ? {} : { LP_GIVEBACK_FILE: list });
const settle = (o, st, list, env, script) => H.runCron(world(o), withList(st, list), env || null, script || null, TAG);
const PRE = starts({}).state;   // every later run: i = 1, 2, ... (its own match: a run with none is a quiet one and never gets to the list)
const to = (r, sid) => H.postsOf(r, LP, sid);
const scores = (r, sid) => to(r, sid).map((p) => p.score);
// the board after the writes of a run
const after = (rows, r) => { const m = Object.assign({}, rows); for (const s of Object.keys(m)) for (const p of to(r, s)) m[s] = { s: p.score, d: p.details || [] }; return m; };
const marks = (st) => { const o = []; for (const p of Object.keys(st.PENDING_WRITES_FILE || {})) for (const m of Object.keys(st.PENDING_WRITES_FILE[p].lg || {})) o.push(p + '|' + m); return o.sort(); };
const marks2 = (st) => Object.keys((st.SOLO_FILE || {}).lg || {}).sort();
const KEYS = OWED.map((r) => r[0] + '|' + r[1]).sort();
const lines = (r) => (r.out.match(/^ {2}points give-back lp-a: [0-9a-f]{8} .* \+\d+ \(/gm) || []).length;

const SRC = fs.readFileSync(H.VALIDATE, 'utf8');
const mutant = (good, bad, label, check) => {
  if (SRC.split(good).length !== 2) { T('[9] mutation anchor once: ' + label, false, good.slice(0, 80)); return; }
  const p = path.join(H.ROOT, '.mutant-lpgiveback-' + process.pid + '.js');
  fs.writeFileSync(p, SRC.split(good).join(bad));
  try { T('[9] mutation (' + label + ') goes red', check(p)); } finally { try { fs.rmSync(p, { force: true }); } catch (e) {} }
};
const mutant2 = (reps, label, check) => {
  if (reps.some((r) => SRC.split(r[0]).length !== 2)) { T('[9] mutation anchors once: ' + label, false); return; }
  const p = path.join(H.ROOT, '.mutant-lpgiveback-' + process.pid + '.js');
  fs.writeFileSync(p, reps.reduce((s, r) => s.split(r[0]).join(r[1]), SRC));
  try { T('[9] mutation (' + label + ') goes red', check(p)); } finally { try { fs.rmSync(p, { force: true }); } catch (e) {} }
};
const run2 = (p, st, rows, list) => settle({ i: st === PRE ? 0 : 1, rows: rows || ROWS }, st, list, null, p);
module.exports = { fs, path, os, H, v, PP, T, end, J, NOW, MIN, DAY, LP, BAN, F, TAG, A, B, S1, S2, S3, S4, S5, S6, P, until, M, M6, listOf, ring, ROWS, OWED, WANT, SIDS, OWED6, WANT6, SIDS6, MT, world, starts, withList, settle, PRE, to, scores, after, marks, marks2, KEYS, lines, SRC, mutant, mutant2, run2 };
