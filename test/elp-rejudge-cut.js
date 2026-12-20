'use strict';
// ============================================================
// elp-rejudge-cut.js -- O1286: a run of the REAL main() that dies while it pays a rejudged endless run
// ============================================================
// The chain memory holds a given-up run whose final segment came, on its line: the next pass pays it. The run dies right before each of
//   its file saves and board writes in turn (every one of them); two more runs follow. Whatever the step: his points and his row on the
//   endless points board end where the uncut run leaves them, paid once, never more on the way.
//   [1] a run that settles matches (the state is saved ahead of the board writes)
//   [2] a run with nothing to settle (the quiet road: the board is written before the state is saved)
//   [3] mutation: the payment kept out of the saved state -> paid again
// Usage: node test/elp-rejudge-cut.js
// ============================================================
const fs = require('fs'), path = require('path'), os = require('os');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB) delete process.env[k];
for (const k of Object.keys(process.env)) if (/^ELP_/.test(k)) delete process.env[k];
process.env.STATE_SALT = 's';
process.env.RULES_CFG_FILE = path.join(os.tmpdir(), 'no-rules-cfg-' + process.pid, 'rules-cfg.json');   // never the live remote numbers
const v = require(H.VALIDATE), PP = require('../points-plan.js'), attest = require('../attest.js');

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };
const J = JSON.stringify, MIN = 60000, HR = 60 * MIN, NOW = Date.now(), ALL = 35, TAG = 'elp-rejudge-cut';
const A = H.SID(12861), B = H.SID(12862), P1 = H.SID(12863), V8 = { v7: true, quit: false, v8: true };
const ENV = { ELP_PUB_VER: '8', ELP_CUTOVER_MS: '1', ELP_DEV_VER: '8', RULES_CFG_FILE: process.env.RULES_CFG_FILE };
const p1 = v.pid(P1), ONE = { L: 4500, Lm: 4500, s: 6, last: 0, run: 1 }, row1 = [4500, 4500, 6, 0, 1, -1];
const tgt = (seed) => PP.elpTargetOfL8(ONE.L, seed);
const C = (st) => st.hist[v.elpAllKey(p1, 0)], R501 = (st) => st.hist[v.ratingHistKey(p1, 'solo', 0)].runs.find((r) => r[0] === 501);
// the chain memory: 501 parked two below its line, given up as a miss (its cell kept), its final on the line came after it
const ST0 = (() => {
  const t0 = NOW - 30 * HR, st = { runs: {}, wait: {}, ms: {}, held: {}, hist: {} };
  st.hist[v.ratingHistKey(p1, 'solo', 0)] = { best: [0, 0], runs: [[1, 44, t0, 2, 0, 44, t0, 1 | v.ELP_R_V8, 1, null, row1.concat([44]), row1, [row1]]], old: [], t: t0 };
  st.hist[v.elpAllKey(p1, 0)] = { lp: 4200, placed: 1, seedRun: ['solo', 1], n: 5, ring: [], t: t0, lv8: { solo: ONE }, lvs8: { solo: [ONE] } };
  const at = t0 + 10 * MIN;
  v.ratingHistUpsert(st, p1, 'solo', 0, 501, tgt(7) - 2, at, attest.SEG_SUSPENDED, 7, V8);
  v.ratingHistUpsert(st, p1, 'solo', 0, 502, 3, at + MIN, attest.SEG_FINAL, 1009, V8);
  v.elpSettleAll(st, 0, at + 2 * MIN + v.RATING.GIVEUP_MS);
  v.ratingHistUpsert(st, p1, 'solo', 0, 501, tgt(7), NOW - HR, attest.SEG_FINAL, 7, V8);
  return st;
})();
const LP0 = C(ST0).lp;
function recsOf(hash, startsOnly) {
  const ros = [A, B], sc = [6000, 3000], s = ros.map((x, seat) => ({ sid: x, d: H.rec(0xB2, 2, hash, seat, 0, false, ros, sc) }));
  return startsOnly ? s : s.concat(ros.map((x, seat) => ({ sid: x, d: H.rec(0xB1, 2, hash, seat, seat + 1, seat === 0, ros, sc) })));
}
// run i of a chain settles match i (quiet: none); rowAll: his row on the endless points board
const world = (i, quiet, rowAll) => {
  const recs = [];
  if (!quiet) { for (let k = 0; k <= i; k++) recs.push(...recsOf(0x12861 + k)); recs.push(...recsOf(0x12861 + i + 1, true), ...recsOf(0x12861 + i + 2, true)); }
  return H.shardBoards(recs, [{ id: 5, name: 'progress', entries: [A, B, P1].map((s) => ({ steamID: s, score: 300 })) }, { id: 6, name: 'rating', entries: [] }, { id: 7, name: 'points', entries: [] }, { id: 8, name: 'cp_bank', entries: [] },
    { id: ALL, name: 'endless_rating_all', entries: [{ steamID: P1, score: rowAll.s, details: rowAll.d }] }, { id: 41, name: 'endless_tiercut', entries: [] }]);
};
const run = (i, quiet, st, rowAll, env, script) => H.runCron(world(i, quiet, rowAll), st, Object.assign({}, ENV, env || {}), script || null, TAG);
const PRE = (() => { const recs = [...recsOf(0x12861, true)]; const r = H.runCron(H.shardBoards(recs, [{ id: 5, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] }, { id: 7, name: 'points', entries: [] }]), null, ENV, null, TAG); if (r.code !== 0) throw new Error(r.out.slice(-500)); const s = H.advance(r.state, 5 * MIN); s.SOLO_FILE = ST0; return s; })();
const after = (rowAll, r) => { let x = rowAll; for (const q of H.postsOf(r, ALL, P1)) x = { s: q.score, d: q.details || [] }; return x; };

// the wrapper: at step X_DIE (a rename onto a state file, a board write) the process ends right BEFORE the step takes effect; 0 = never
function dieMain() {
  const fs0 = require('fs'), path0 = require('path'), die = Number(process.env.X_DIE || 0); let n = 0;
  const step = (what) => { n++; if (die === 0) fs0.writeSync(1, '@step ' + n + ' ' + what + '\n'); if (n === die) process.exit(137); };
  const rn = fs0.renameSync;
  fs0.renameSync = function (a, b) { step('save ' + path0.basename(String(b))); return rn.apply(fs0, arguments); };
  const f0 = global.fetch;
  global.fetch = async (url, init) => { if (init && init.method === 'POST' && /SetLeaderboardScore/.test(String(url))) step('write ' + (/leaderboardid=(\d+)/.exec(String(init.body)) || [])[1]); return f0(url, init); };
  process.argv[1] = process.env.X_VALIDATE;
  require('module').runMain();
}
const wdir = fs.mkdtempSync(path.join(os.tmpdir(), 'elp-rejudge-cut-')), WRAP = path.join(wdir, 'die.js');
fs.writeFileSync(WRAP, '(' + dieMain.toString() + ')();\n');
const ROW0 = { s: LP0, d: [0, 0, 0, 0] };
const dieAt = (k, quiet, file) => run(0, quiet, PRE, ROW0, { X_VALIDATE: file || H.VALIDATE, X_DIE: String(k) }, WRAP);
const stepsOf = (r) => (r.out.match(/^@step \d+ .*$/gm) || []).map((l) => l.replace(/^@step \d+ /, ''));
// -> { lp, row, open (the cell still there), top (the most his row ever held) } after the dead run and two more
function carryOn(d, quiet, file) {
  let st = d.state, row = after(ROW0, d), top = row.s;
  for (let i = 1; i <= 2; i++) { const r = run(i, quiet, H.advance(st, 5 * MIN), row, null, file); if (r.code !== 0) return { err: r.code + ' ' + r.out.slice(-400) }; row = after(row, r); top = Math.max(top, row.s); st = r.state; }
  return { lp: C(st.SOLO_FILE).lp, row: row.s, open: R501(st.SOLO_FILE).length > 13, top };
}
T('[0] the setup: 501 settled as a miss, its cell kept, its final on its line came', R501(ST0)[3] === 2 && R501(ST0)[4] < 0 && Array.isArray(R501(ST0)[13]) && (R501(ST0)[7] & 1) === 1, J(R501(ST0)));
const WANT = {};
for (const quiet of [false, true]) {
  const tag = quiet ? '[2] nothing to settle' : '[1] a settling run';
  const all = dieAt(0, quiet), steps = stepsOf(all), c = all.code === 0 ? C(all.state.SOLO_FILE) : {}, row = after(ROW0, all);
  WANT[quiet] = c.lp;
  const iSave = steps.indexOf('save solo_file.json'), iRow = steps.indexOf('write ' + ALL);
  T(tag + ', uncut: paid once, his row carries it', all.code === 0 && c.lp > LP0 && row.s === c.lp && R501(all.state.SOLO_FILE).length === 13 && (all.out.match(/ paid \+/g) || []).length >= 1, all.code + ' ' + J([LP0, c.lp, row.s]) + all.out.slice(-700));
  T(tag + ': its steps are seen, with ' + (quiet ? 'the row written before the state is saved' : 'the state saved before the row is written'), iSave >= 0 && iRow >= 0 && (quiet ? iRow < steps.lastIndexOf('save solo_file.json') : iSave < iRow), steps.join(', '));
  const wrong = [];
  for (let k = 1; k <= steps.length; k++) {
    const d = dieAt(k, quiet); if (d.code !== 137) { wrong.push(k + ' did not die: ' + d.code); continue; }
    const e = carryOn(d, quiet);
    if (e.err || e.lp !== c.lp || e.row !== c.lp || e.open || e.top > c.lp) wrong.push(k + ' (' + steps[k - 1] + '): ' + J(e));
  }
  T(tag + ': died before each of its ' + steps.length + ' steps, went on: the points and the row of the uncut run, never more on the way', !wrong.length && steps.length >= (quiet ? 4 : 10), wrong.slice(0, 5).join(' | '));
}
{
  const a = 'function elpRejDrop(x) { if (x.r) x.r.splice(13); else x.g.splice(4); }', SRC = fs.readFileSync(H.VALIDATE, 'utf8'), p = path.join(H.ROOT, '.mutant-elp-rejudge-cut-' + process.pid + '.js');
  const gate = 'const REJ_GATE_MS = 7 * 24 * 3600000;', take = 'if (r) { r[4] = was + e0.give; r[5] = b[0] | 0; } else g[1] = was + e0.give;';
  if (SRC.split(a).length !== 2 || SRC.split(gate).length !== 2 || SRC.split(take).length !== 2) T('[3] mutation anchors', false);
  else {
    fs.writeFileSync(p, SRC.replace(a, 'function elpRejDrop(x) {}').replace(gate, 'const REJ_GATE_MS = 0;').replace(take, ''));
    try { const e = carryOn(dieAt(0, false, p), false, p); T('[3] mutation (nothing of the payment but the points in the state) goes red', !e.err && e.lp > WANT[false], J(e)); } finally { fs.rmSync(p, { force: true }); }
  }
}
fs.rmSync(wdir, { recursive: true, force: true });
console.log(failN ? 'FAIL (elp-rejudge-cut) ' + failN : 'PASS (elp-rejudge-cut)');
process.exit(failN ? 1 : 0);
