'use strict';
// ============================================================
// giveback-list.js -- the give-back list (O1220, 2026-12-06; validate.js GIVEBACK_FILE / loadGiveback)
// ============================================================
// The XP / CP this job took from players by counting from a copy of the board behind its own last write is added back, flat,
//   once per player, through the settle's own write path.
//   [1] loadGiveback: version / channel / until / id gate a list, a malformed row is skipped on its own, one list or several
//   [2] e2e over the REAL main(): the dry run prints the lines and writes / keeps nothing; the run that applies writes each
//       row once -- his row + what he is owed (XP and CP), on top of this run's own credit for a player who also settles --
//       and records it in endless-solo.json gb; the next run does nothing
//   [3] a run killed the moment the board took a give-back write: the next run sends the same value, never the amount twice
//   [4] a player whose row is not in this run's read waits (never counted from 0) and is paid by a later run; a fully banned
//       one waits; a player on the CP read only is found through it
//   [5] at most GIVEBACK_PER_RUN rows a run, the rest by the next runs (file order)
//   [6] PT_MODE / another channel / past until / no file = nothing -- past until whatever the state: a list paid out and
//       retired is not paid again by a run whose endless-solo.json holds no mark (lost, unreadable, rolled back)
//   [7] the row paid is kept as his last write: a read behind it in the next run does not take it back
//   [8] wiring pins: after the settle loop's last seedcap restore, before the dry-run return and the state save
//   [9] mutations
//   [10] the shipped lists/giveback.json: o1220 (paid out in full 2026-12-06) stays in the file, retired; no list is shipped
//        live for long; ids are unique
// Usage: node test/giveback-list.js
// ============================================================
const fs = require('fs'), path = require('path'), os = require('os');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB) delete process.env[k];
process.env.STATE_SALT = 's';
const v = require(H.VALIDATE);

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const J = JSON.stringify;
const NOW = Date.now(), MIN = 60000;
const XP = 5, CP = 8, BAN = 72;

// ---- [1] the loader ----
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'giveback-load-'));
  const f = path.join(dir, 'g.json');
  const P = (n) => v.pid(H.SID(n));
  const until = new Date(NOW + 86400000).toISOString();
  const load = (o, ch) => { fs.writeFileSync(f, J(o)); return v.loadGiveback(f, ch === undefined ? 'ea' : ch, NOW); };
  const good = { v: 1, channel: 'ea', id: 'o1220', until, rows: { [P(1)]: [100, 0], [P(2)]: [0, 40], [P(3)]: [2344, 40] } };
  const L = load(good);
  T('[1] a well-formed list: its rows in file order', L.length === 1 && L[0].id === 'o1220' && J(L[0].rows) === J([[P(1), 100, 0], [P(2), 0, 40], [P(3), 2344, 40]]), J(L));
  T('[1] version / channel / id / until gate the list', !load(Object.assign({}, good, { v: 2 })).length && !load(Object.assign({}, good, { channel: 'demo' })).length && !load(good, 'demo').length && !load(good, null).length
    && !load(Object.assign({}, good, { id: 'Bad Id' })).length && !load(Object.assign({}, good, { until: new Date(NOW - 1000).toISOString() })).length && !load(Object.assign({}, good, { until: 'x' })).length);
  const mixed = load(Object.assign({}, good, { rows: { [P(1)]: [100, 0], 'nothex': [5, 5], [P(2)]: [-1, 0], [P(3)]: [1.5, 0], [P(4)]: [0, 0], [P(5)]: [v.GIVEBACK_MAX.xp + 1, 0], [P(6)]: [0, v.GIVEBACK_MAX.cp + 1], [P(7)]: [5], [P(8)]: '5', [P(9)]: [7, 3] } }));
  T('[1] a malformed row is skipped on its own (pseudonym, negative, fraction, both zero, over the fuse, shape)', mixed.length === 1 && J(mixed[0].rows) === J([[P(1), 100, 0], [P(9), 7, 3]]), J(mixed));
  const two = load([good, Object.assign({}, good, { id: 'o1220-b', rows: { [P(4)]: [9, 0] } }), Object.assign({}, good, { id: 'gone', until: new Date(NOW - 1).toISOString() })]);
  T('[1] several lists in one file: each gated on its own', two.length === 2 && two[1].id === 'o1220-b' && J(two[1].rows) === J([[P(4), 9, 0]]), J(two));
  fs.writeFileSync(f, '{not json');
  T('[1] unreadable / absent file: nothing', !v.loadGiveback(f, 'ea', NOW).length && !v.loadGiveback(path.join(dir, 'none.json'), 'ea', NOW).length);
  T('[1] GIVEBACK_FILE defaults to lists/giveback.json beside the code', path.resolve(v.GIVEBACK_FILE) === path.resolve(path.join(path.dirname(H.VALIDATE), 'lists', 'giveback.json')) || !!process.env.GIVEBACK_FILE);
  fs.rmSync(dir, { recursive: true, force: true });
}

// ---- e2e world: one quick 1V1 (A beats B) on the shards + five listed accounts ----
const A = H.SID(12301), B = H.SID(12302);
const S1 = H.SID(12311), S2 = H.SID(12312), S3 = H.SID(12313), S4 = H.SID(12314), S5 = H.SID(12315);
const XPROWS = { [A]: 300, [B]: 300, [S1]: 413, [S2]: 5000, [S3]: 700, [S4]: 900, [S5]: 100 };
const CPROWS = { [A]: 50, [B]: 50, [S1]: 205, [S2]: 60, [S3]: 10, [S5]: 30 };   // S4 has no CP row
const OWED = { [A]: [150, 20], [S1]: [2344, 40], [S2]: [481, 0], [S3]: [0, 15], [S4]: [77, 0], [S5]: [5, 5] };
const until = new Date(NOW + 86400000).toISOString();
const listOf = (sids, o) => Object.assign({ v: 1, channel: 'ea', id: 'o1220', until, rows: Object.fromEntries(sids.map((s) => [v.pid(s), OWED[s]])) }, o || {});
const ALL = [S1, A, S2, S3, S4, S5];
function recsOf(hash, startsOnly) {
  const ros = [A, B], sc = [6000, 3000];
  const S = ros.map((s, seat) => ({ sid: s, d: H.rec(0xB2, 1, hash, seat, 0, false, ros, sc) }));
  return startsOnly ? S : S.concat(ros.map((s, seat) => ({ sid: s, d: H.rec(0xB1, 1, hash, seat, seat + 1, seat === 0, ros, sc) })));
}
const world = (o) => {
  o = o || {};
  const xr = Object.assign({}, XPROWS, o.xp || {}), cr = Object.assign({}, CPROWS, o.cp || {});
  const ents = (m, hide) => Object.keys(m).filter((s) => !(hide || []).includes(s)).map((s) => ({ steamID: s, score: m[s] }));
  const b = [{ id: XP, name: 'progress', entries: ents(xr, o.noXp) }, { id: 6, name: 'rating', entries: [] }, { id: 7, name: 'points', entries: [] }, { id: CP, name: 'cp_bank', entries: ents(cr, o.noCp) }];
  if (o.ban) b.push({ id: BAN, name: 'ban_board', entries: o.ban.map((s) => ({ steamID: s, score: 1, details: [0, 0] })) });
  return H.shardBoards(recsOf(o.hash || 0x12301, o.startsOnly), b);
};
// a match settles on the run after the one that first saw its starts: step 0 = the starts alone, no list (state0: its state, or
//   the state given advanced); step 1 (5 min on) = the results, with the list -- the run every check below looks at
const pre = (o, files) => H.runCron(world(Object.assign({}, o || {}, { startsOnly: true })), files || null, null, null, 'giveback-list');
const run = (o, files, env, script) => {
  const p = pre(o, files);
  if (p.code !== 0) return p;
  return H.runCron(world(o), Object.assign({ GIVEBACK_FILE: (o && o.list) || listOf(ALL) }, H.advance(p.state, 5 * MIN)), env || null, script || null, 'giveback-list');
};
// the same two steps on top of an earlier run's state (the boards as given), with the list
const next = (state, o, env, script) => {
  const p = H.runCron(world(Object.assign({}, o, { startsOnly: true })), Object.assign({ GIVEBACK_FILE: listOf(ALL) }, H.advance(state, 5 * MIN)), env || null, script || null, 'giveback-list');
  if (p.code !== 0) return p;
  const r = H.runCron(world(o), Object.assign({ GIVEBACK_FILE: listOf(ALL) }, H.advance(p.state, 5 * MIN)), env || null, script || null, 'giveback-list');
  r.pre = p;
  return r;
};
const xpTo = (r, sid) => H.postsOf(r, XP, sid).map((p) => p.score);
const cpTo = (r, sid) => H.postsOf(r, CP, sid).map((p) => p.score);
const gbOf = (r) => (((r.state.SOLO_FILE || {}).gb) || {}).o1220 || {};
const paidLines = (r) => (r.out.match(/^ {2}giveback o1220: [0-9a-f]{8} /gm) || []).length;
// what A gets from the match alone (no list)
const plain = (() => { const p = pre(); return H.runCron(world(), H.advance(p.state, 5 * MIN), null, null, 'giveback-list'); })();
const A_XP = xpTo(plain, A)[0], A_CP = cpTo(plain, A)[0];

// ---- [2] ----
let applied = null;
{
  T('[2] baseline: the match alone writes A\'s XP and CP once, no give-back line', plain.code === 0 && xpTo(plain, A).length === 1 && cpTo(plain, A).length === 1 && A_XP > 300 && A_CP > 50 && paidLines(plain) === 0, J([xpTo(plain, A), cpTo(plain, A)]));
  const dry = run(null, null, { APPLY_MMR: '0' });
  T('[2] the dry run (APPLY_MMR=0) prints each row and writes / keeps nothing', dry.code === 0 && /APPLY_MMR=0 dry-run, nothing written/.test(dry.out) && paidLines(dry) === 6
    && !H.setPosts(dry, XP).length && !H.setPosts(dry, CP).length && !Object.keys(gbOf(dry)).length, dry.out.slice(-600));
  const r = run();
  applied = r;
  T('[2] the run that applies: each listed XP row = his row + what he is owed, written once', r.code === 0 && J(xpTo(r, S1)) === J([413 + 2344]) && J(xpTo(r, S2)) === J([5000 + 481]) && J(xpTo(r, S4)) === J([900 + 77])
    && J(xpTo(r, S5)) === J([100 + 5]) && !xpTo(r, S3).length, J([xpTo(r, S1), xpTo(r, S2), xpTo(r, S3), xpTo(r, S4), xpTo(r, S5)]) + ' ' + r.out.slice(-800));
  T('[2] ... each listed CP row the same; no CP write where none is owed', J(cpTo(r, S1)) === J([205 + 40]) && J(cpTo(r, S3)) === J([10 + 15]) && J(cpTo(r, S5)) === J([30 + 5]) && !cpTo(r, S2).length && !cpTo(r, S4).length,
    J([cpTo(r, S1), cpTo(r, S2), cpTo(r, S3), cpTo(r, S4), cpTo(r, S5)]));
  T('[2] a player who also settles this run gets it on top of the run\'s own credit (one write each)', J(xpTo(r, A)) === J([A_XP + 150]) && J(cpTo(r, A)) === J([A_CP + 20]), J([xpTo(r, A), A_XP, cpTo(r, A), A_CP]));
  T('[2] B (not listed) as without the list', J(xpTo(r, B)) === J(xpTo(plain, B)) && J(cpTo(r, B)) === J(cpTo(plain, B)));
  T('[2] every row is recorded in endless-solo.json gb, the lines and the summary carry it', J(Object.keys(gbOf(r)).sort()) === J(ALL.map((s) => v.pid(s)).sort()) && paidLines(r) === 6
    && new RegExp('giveback o1220: ' + v.pid(S1).slice(0, 8) + ' xp \\+2344 \\(413 -> 2757\\) cp \\+40 \\(205 -> 245\\) \\(O1220\\)').test(r.out)
    && /give-back list \(GIVEBACK_FILE, O1220\)[^|]*\| 6 \/ 0; 6 \/ 6 \|/.test(r.summary), (r.summary.match(/give-back[^\n]*/) || [''])[0] + ' ' + J(gbOf(r)));
  // the next run: the boards as the first run left them, a new match of A and B
  const after = (base, posts) => { const m = Object.assign({}, base); for (const p of posts) m[/steamid=([0-9]+)/.exec(p.body)[1]] = Number(/score=(-?[0-9]+)/.exec(p.body)[1]); return m; };
  const xp2 = after(XPROWS, H.setPosts(r, XP)), cp2 = after(CPROWS, H.setPosts(r, CP));
  const r2 = next(r.state, { xp: xp2, cp: cp2, hash: 0x12302 });
  T('[2] the next runs pay nothing again: no give-back line, the listed rows untouched, A settles his next match from his paid row', r2.code === 0 && paidLines(r2) === 0 && paidLines(r2.pre) === 0 && !xpTo(r2, S1).length && !cpTo(r2, S1).length && !xpTo(r2, S2).length
    && !xpTo(r2.pre, S1).length && xpTo(r2, A).length === 1 && xpTo(r2, A)[0] > A_XP + 150 && xpTo(r2, A)[0] < A_XP + 150 + 2 * (A_XP - 300) + 200
    && /give-back list \(GIVEBACK_FILE, O1220\)[^|]*\| 0 \/ 0; 6 \/ 6 \|/.test(r2.summary), J([xpTo(r2, S1), xpTo(r2, A)]) + (r2.summary.match(/give-back[^\n]*/) || [''])[0]);
}

// ---- [3] killed the moment the board took a give-back write ----
{
  // the wrapper kills the run (exit 137) right after the stub took S1's XP POST: the state is on disk (saved ahead), no answer seen
  function killMain(board, sid) {
    const f0 = global.fetch;
    global.fetch = async (url, init) => {
      const b = String((init && init.body) || '');
      const hit = init && init.method === 'POST' && /SetLeaderboardScore/.test(String(url)) && new RegExp('leaderboardid=' + board + '(&|$)').test(b) && new RegExp('steamid=' + sid + '(&|$)').test(b);
      const r = await f0(url, init);
      if (hit) process.exit(137);
      return r;
    };
    process.argv[1] = process.env.X_VALIDATE;
    require('module').runMain();
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'giveback-kill-'));
  const wrap = path.join(dir, 'kill.js');
  fs.writeFileSync(wrap, '(' + killMain.toString() + ')(' + XP + ', ' + J(S1) + ');\n');
  const k = run(null, null, { X_VALIDATE: H.VALIDATE, CONCURRENCY: '1' }, wrap);
  const took = xpTo(k, S1);
  T('[3] the run dies (137) once the board took S1\'s give-back write; its mark is on disk already (saved ahead of the writes)', k.code === 137 && J(took) === J([413 + 2344]) && gbOf(k)[v.pid(S1)] === 1, k.code + ' ' + J(took) + ' ' + J(gbOf(k)));
  // the next run: Steam holds 2757 for S1 (or a copy behind it: 413) -- either way the same absolute value goes again, never 2757 + 2344
  for (const [label, seen] of [['the row as Steam took it', 413 + 2344], ['a copy behind the write', 413]]) {
    const xpNow = Object.assign({}, XPROWS, { [S1]: seen });
    const n = H.runCron(world({ xp: xpNow, hash: 0x12303 }), Object.assign({ GIVEBACK_FILE: listOf(ALL) }, H.advance(k.state, 5 * MIN)), null, null, 'giveback-list');
    const w = xpTo(n, S1);
    T('[3] the next run reading ' + label + ': S1 written 2757 again at most (never the amount twice), the rest of the list paid', n.code === 0 && w.every((x) => x === 413 + 2344) && w.length <= 1
      && J(xpTo(n, S2)) === J([5000 + 481]) && J(Object.keys(gbOf(n)).sort()) === J(ALL.map((s) => v.pid(s)).sort()), J(w) + ' ' + n.out.slice(-500));
  }
  fs.rmSync(dir, { recursive: true, force: true });
}

// ---- [4] waits ----
{
  const r = run({ noXp: [S2], ban: [S5] });
  T('[4] S2 not on this run\'s XP read: waits, nothing written for him (never from 0); S5 fully banned: waits; the others paid', r.code === 0 && !xpTo(r, S2).length && !xpTo(r, S5).length && !cpTo(r, S5).length
    && J(xpTo(r, S1)) === J([413 + 2344]) && !gbOf(r)[v.pid(S2)] && !gbOf(r)[v.pid(S5)] && gbOf(r)[v.pid(S1)] === 1 && /giveback o1220: 2 row\(s\) not on this run's board reads or fully banned -- wait/.test(r.out)
    && /give-back list \(GIVEBACK_FILE, O1220\)[^|]*\| 4 \/ 2; 4 \/ 6 \|/.test(r.summary), J([xpTo(r, S2), xpTo(r, S5), gbOf(r)]) + (r.summary.match(/give-back[^\n]*/) || [''])[0]);
  const xp2 = Object.assign({}, XPROWS, { [S1]: 2757 }), cp2 = Object.assign({}, CPROWS, { [S1]: 245 });
  const r2 = H.runCron(world({ xp: xp2, cp: cp2, hash: 0x12304 }), Object.assign({ GIVEBACK_FILE: listOf(ALL) }, H.advance(r.state, 5 * MIN)), null, null, 'giveback-list');
  T('[4] a later run that reads them pays both, once', r2.code === 0 && J(xpTo(r2, S2)) === J([5000 + 481]) && J(xpTo(r2, S5)) === J([100 + 5]) && J(cpTo(r2, S5)) === J([30 + 5]) && !xpTo(r2, S1).length
    && gbOf(r2)[v.pid(S2)] === 1 && gbOf(r2)[v.pid(S5)] === 1, J([xpTo(r2, S2), xpTo(r2, S5), cpTo(r2, S5), xpTo(r2, S1)]));
  // S3 is owed CP only and is on the CP read only
  const r3 = run({ noXp: [S3] });
  T('[4] an account on the CP read only (owed CP only) is found through it and paid', r3.code === 0 && J(cpTo(r3, S3)) === J([10 + 15]) && gbOf(r3)[v.pid(S3)] === 1, J(cpTo(r3, S3)));
  // owed CP, no CP row in the read: waits
  const r4 = run({ noCp: [S1] });
  T('[4] owed XP and CP, his CP row not in the read: the whole row waits (neither board written for him)', r4.code === 0 && !xpTo(r4, S1).length && !cpTo(r4, S1).length && !gbOf(r4)[v.pid(S1)], J([xpTo(r4, S1), cpTo(r4, S1)]));
}

// ---- [5] the per-run cap ----
{
  const r = run(null, null, { GIVEBACK_PER_RUN: '2' });
  T('[5] GIVEBACK_PER_RUN=2: the first two rows of the file this run', r.code === 0 && paidLines(r) === 2 && J(Object.keys(gbOf(r)).sort()) === J([v.pid(S1), v.pid(A)].sort()) && !xpTo(r, S2).length, J(gbOf(r)));
  const r2 = H.runCron(world({ hash: 0x12305, xp: { [S1]: 2757 }, cp: { [S1]: 245 } }), Object.assign({ GIVEBACK_FILE: listOf(ALL) }, H.advance(r.state, 5 * MIN)), { GIVEBACK_PER_RUN: '2' }, null, 'giveback-list');
  T('[5] ... the next two the run after', r2.code === 0 && paidLines(r2) === 2 && gbOf(r2)[v.pid(S2)] === 1 && gbOf(r2)[v.pid(S3)] === 1 && !gbOf(r2)[v.pid(S4)] && !xpTo(r2, S1).length, J(gbOf(r2)));
}

// ---- [6] inert ----
{
  const none = (r) => r.code === 0 && paidLines(r) === 0 && !xpTo(r, S1).length && !Object.keys(gbOf(r)).length;
  T('[6] another channel named in the list: nothing', none(run({ list: listOf(ALL, { channel: 'demo' }) })));
  // run() starts from no state: no row is marked paid. That is the run after endless-solo.json was lost / unreadable (loadSolo
  //   answers that with an empty state) or rolled back behind the pay-out -- a retired list must stay unpaid there.
  const exp = run({ list: listOf(ALL, { until: new Date(NOW - 60000).toISOString() }) });
  T('[6] past until: nothing, though no row is marked paid in the state (a retired list is not paid again when the marks are gone)', none(exp) && !cpTo(exp, S1).length && !xpTo(exp, S2).length
    && !/giveback o1220/.test(exp.out) && !((exp.state.SOLO_FILE || {}).gb), exp.out.slice(-300));
  T('[6] no list file: nothing', none(H.runCron(world(), null, null, null, 'giveback-list')));
  const pt = run(null, null, { PT_MODE: '1', DEMO_APPID: '1' });
  T('[6] the demo / playtest job (PT_MODE): nothing', paidLines(pt) === 0 && !xpTo(pt, S1).length, pt.out.slice(-300));
}

// ---- [7] the row paid is kept as his last write ----
{
  const r = applied;
  const e = ((r.state.PENDING_WRITES_FILE || {})[v.pid(S1)]) || {};
  T('[7] the paid rows are his last XP / CP writes in the backlog (xl / cl)', e.xl && e.xl.v === 2757 && e.cl && e.cl.v === 245, J(e));
  // the next run reads a copy behind the give-back (413 / 205) while S1 is on the list (already paid): nothing is written for him,
  //   and a settle of A from a copy behind HIS give-back counts from the kept write
  const r2 = next(r.state, { hash: 0x12306 });
  const wA = xpTo(r2, A);
  T('[7] the next run reads the boards as they were before the give-back (copies behind it): A settles from his paid row, not the copy', r2.code === 0 && wA.length === 1 && wA[0] > A_XP + 150
    && /\[stale-read\] xp /.test(r2.out) && !xpTo(r2, S1).length, J(wA) + ' ' + r2.out.slice(-500));
}

// ---- [8] wiring pins ----
const SRC = fs.readFileSync(H.VALIDATE, 'utf8');
{
  const iStep = SRC.indexOf('const lists = loadGiveback(GIVEBACK_FILE, KEY_CHANNEL, nowMs);');
  const iLoopEnd = SRC.lastIndexOf('if (scPendingRestore) { scRestore(scPendingRestore); scPendingRestore = null; }');
  const iDry = SRC.indexOf("if (!APPLY_MMR) { console.log('APPLY_MMR=0 dry-run, nothing written'); return; }", iStep);
  const iSave = SRC.indexOf('  saveSettled(true);', iStep);
  T('[8] the step runs after the settle loop\'s last seedcap restore, before the dry-run return and the state save', iStep > 0 && iLoopEnd > 0 && iLoopEnd < iStep && iStep < iDry && iDry < iSave, [iLoopEnd, iStep, iDry, iSave].join(' '));
  T('[8] no seedcap restore after the step (scRestore puts CP and the XP state back: it must not run over a paid row)', SRC.indexOf('scRestore(', iStep) < 0, String(SRC.indexOf('scRestore(', iStep)));
  T('[8] the mark is set in the solo state the settle saves ahead of its writes', /\(\(soloState\.gb = soloState\.gb \|\| \{\}\)\[L\.id\] = soloState\.gb\[L\.id\] \|\| \{\}\)\[p\] = 1;/.test(SRC) && /saveSolo\(soloState, nowMs\);/.test(SRC.slice(SRC.indexOf('const saveSettled = (checkpoint) => {'), SRC.indexOf('const saveSettled = (checkpoint) => {') + 1200)));
}

// ---- [9] mutations ----
function mutant(good, badSrc, label, check) {
  if (SRC.indexOf(good) < 0) { T('[9] mutation anchor present: ' + label, false, good.slice(0, 80)); return; }
  const p = path.join(path.dirname(H.VALIDATE), '.mutant-giveback-' + process.pid + '.js');
  fs.writeFileSync(p, SRC.split(good).join(badSrc));
  try { T('[9] mutation (' + label + ') goes red', check(p)); } finally { try { fs.rmSync(p, { force: true }); } catch (e) {} }
}
// the mark not kept -> the next run pays again
mutant('((soloState.gb = soloState.gb || {})[L.id] = soloState.gb[L.id] || {})[p] = 1;', ';', 'the mark not kept', (p) => {
  const r = run(null, null, null, p);
  const r2 = H.runCron(world({ hash: 0x12307, xp: { [S1]: 2757 }, cp: { [S1]: 245 } }), Object.assign({ GIVEBACK_FILE: listOf(ALL) }, H.advance(r.state, 5 * MIN)), null, p, 'giveback-list');
  return r.code === 0 && r2.code === 0 && J(xpTo(r2, S1)) === J([2757 + 2344]);
});
// a row not in the read counted from 0
mutant("(ax > 0 && xp[sid] == null) || (ac > 0 && cp[sid] == null)) { waitL++; continue; }", "false) { waitL++; continue; }", 'a missing row counted from 0', (p) => {
  const r = run({ noCp: [S1] }, null, null, p);
  return r.code === 0 && J(cpTo(r, S1)) === J([40]);
});
// the cap ignored
mutant('if (budget <= 0) break;', '', 'the per-run cap ignored', (p) => { const r = run(null, null, { GIVEBACK_PER_RUN: '2' }, p); return r.code === 0 && paidLines(r) === 6; });
// a banned account paid
mutant('(bans && bans.has(sid)) || ', '', 'a fully banned account paid', (p) => { const r = run({ ban: [S5] }, null, null, p); return r.code === 0 && J(xpTo(r, S5)) === J([105]); });
// the until gate gone: a retired list is paid by a run whose state holds no mark
mutant('if (!(until > nowMs)) continue;', '', 'a list past its until still paid', (p) => {
  const r = run({ list: listOf(ALL, { until: new Date(NOW - 60000).toISOString() }) }, null, null, p);
  return r.code === 0 && paidLines(r) === 6 && J(xpTo(r, S1)) === J([413 + 2344]);
});

// ---- [10] the shipped list file ----
{
  const file = path.join(path.dirname(H.VALIDATE), 'lists', 'giveback.json');
  let j = null;
  try { j = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {}
  const lists = j ? (Array.isArray(j) ? j : [j]) : [];
  const o = lists.filter((L) => L && L.id === 'o1220');
  // o1220 was paid out in full on 2026-12-06 (6741 of 6741 rows marked) and then retired. Its rows stay for the record and so
  //   that a later list cannot take its id; its until stays in the past: live again, nothing but the marks in endless-solo.json
  //   would stand between a run and 6741 rows paid a second time (see [6]).
  T('[10] the shipped file reads and holds the o1220 list once, with its rows', lists.length >= 1 && o.length === 1 && o[0].v === 1 && Object.keys(o[0].rows || {}).length === 6741, lists.length + ' ' + o.length);
  T('[10] o1220 is retired: its until is not after 2026-12-06T14:09Z and loadGiveback gives no o1220 list', o.length === 1 && Date.parse(o[0].until) <= Date.parse('2026-12-06T14:09:00Z')
    && !v.loadGiveback(file, 'ea', NOW).some((L) => L.id === 'o1220'), o.length ? String(o[0].until) : 'no o1220 list');
  // a list is live only while it is being paid: none is shipped live further ahead than LIVE_MAX_DAYS (retire it -- its until into
  //   the past -- with the first code push after its last row is marked)
  const LIVE_MAX_DAYS = 14;
  const far = lists.filter((L) => L && Date.parse(String(L.until || '')) > NOW + LIVE_MAX_DAYS * 86400000).map((L) => L.id + ' until ' + L.until);
  T('[10] no shipped list is live more than ' + LIVE_MAX_DAYS + ' days ahead', !far.length, far.join('; '));
  const ids = lists.map((L) => L && L.id);
  T('[10] list ids are unique in the shipped file (the paid marks are kept per id)', new Set(ids).size === ids.length, J(ids));
}

console.log(failN ? '\n=== FAIL -- ' + failN + ' fail (giveback-list) ===' : '\n=== PASS -- 0 fail (giveback-list) ===');
process.exit(failN ? 1 : 0);
