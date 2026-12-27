'use strict';
// Q471 (cloud audit 2026-12-02; the client half is Q470): a joiner a failed host migration sent to the menu is not a leaver
//   where the opening host left the match too.
//   The shape (Q470's cloud test, PR #711): the opening host (seat 0) leaves a matchmade match of three or more, the
//   joiners elect a new host and dial it; one joiner's dial does not get through, his client goes to the menu
//   (_migrateFailDisband) and writes the exit note (0xBD) with disposition 4 'migrate-disband', no settle record. The others
//   play on under the new host and settle. Before: an absent seat with a start of his own = convicted like a quit (a leave,
//   the streak, ranked: the fine) -- the O886 note path read disposition 9 only. Now his own migrate-disband note excuses him
//   under the SAME per-account cap as O886 / Q414 (2 per 7 days, one list) -- but only where the settle shows the migration:
//   the opening host's seat is itself a convictable absent seat. A joiner whose own network dropped writes the same note
//   with the host still at the table (no migration for anybody else; anybody can make it by pulling the cable): read as
//   before, convicted (Q447's kind), logged and counted.
// End-to-end over the REAL validate.js main() against an offline stateful board stub (the harness of test/eac-excuse.js),
//   plus units on the exported helpers.
//   [1] units: the disposition, migHostLeft, eacExcusePlan (migrate / stayed / capped / the O886 kinds first)
//   [2] ranked 4P, Q470's shape: D's note excuses him (no leave, no points write, the excuse listed, summary row); the
//       host A convicted as before; the finishers' writes are the control's byte for byte
//   [3] control (no note: every client before Q470 that never wrote one, or a note that did not land): D convicted as before
//   [4] the host quit with a confession (0xB5) instead of dropping silently: the migration shows the same, D excused
//   [5] the opening host played the match out (D's own link): convicted as before, logged + counted (migHostStayed)
//   [6] the cap is O886's: two excuses of any kind inside 7 days -> convicted, logged + counted; outside -> excused again
//   [7] the note is kept on the starts entry from its first sighting (p.nm), also when the row is overwritten before the
//       settle; an outsider's note is not kept; a note for another key excuses nothing
//   [8] the host's own migrate-disband note (seat 0) excuses nobody; a host-left (2) / level-begin-timeout (3) note with
//       the host gone stays unread on a key that settles (O554 / Q221), convicted
//   [9] quick: excused -- no exit-rate hit (the control gets one)
//   [10] wiring pins + mutants
//   [11] Q510: a host cut off from the majority hands the match over to their new host and rejoins (his 'host-yield' note, 12):
//        excused where the rejoin failed, under the same cap; where it worked, a joiner of his who could not follow (a
//        migrate-disband note, the opening host among the finishers) is excused too. (On the client this takes five or six
//        players; nothing the job reads here depends on the count, so the 4P table of this file serves.)
// State isolation is structural (every *_FILE var scanned and redirected, cwd = temp dir), like test/eac-excuse.js.
const { spawnSync } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const SCRUB = ['EAC_EXCUSE_CAP', 'EAC_EXCUSE_WINDOW_MS', 'EAC_EXCUSE_FINE', 'PT_MODE', 'STRICT_BOARDS', 'APPLY_MMR', 'LEAVE_CONFIRM_MS', 'ABSENT_GRACE_MS', 'STARTS_MATURITY_MS', 'GITHUB_STEP_SUMMARY',
  'ABSENT_GRACE_N', 'ABSENT_GRACE_WINDOW_MS', 'LEAVER_LP_EASY_UNTIL', 'LEAVER_LP_EASY'];
for (const k of SCRUB) delete process.env[k];
process.env.STATE_SALT = 's';   // same salt as the child runs below, so v.pid() addresses their state rows
const v = require(path.join(__dirname, '..', 'validate.js'));

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };

const VALIDATE = path.join(__dirname, '..', 'validate.js');
const SRC = fs.readFileSync(VALIDATE, 'utf8');
const FILE_VARS = Array.from(new Set(Array.from(SRC.matchAll(/process\.env\.([A-Z0-9_]+_FILE)\b/g), m => m[1])));
const STUB = [
  "const fs = require('fs');",
  "const FX = JSON.parse(fs.readFileSync(process.env.STUB_FIXTURE, 'utf8'));",
  'const byId = {}; for (const b of FX.boards) byId[String(b.id)] = b;',
  'let nextId = 90000;',
  'const resp = (o) => { const t = JSON.stringify(o); return { ok: true, status: 200, text: async () => t }; };',
  'global.fetch = async (url, init) => {',
  '  const u = String(url);',
  "  if (init && init.method === 'POST') {",
  "    const body = String(init.body || '');",
  "    fs.appendFileSync(process.env.STUB_LOG, JSON.stringify({ url: u, body }) + '\\n');",
  '    if (/FindOrCreateLeaderboard/.test(u)) { const id = nextId++; return resp({ result: { result: 1, leaderboard: { leaderBoardID: id, leaderboardid: id } } }); }',
  '    return resp({ result: { result: 1 } });',
  '  }',
  '  if (/GetLeaderboardsForGame/.test(u)) return resp({ response: { leaderboards: FX.boards.map(b => ({ id: b.id, name: b.name, entries: b.entries.length })) } });',
  '  if (/GetLeaderboardEntries/.test(u)) {',
  '    const b = byId[/leaderboardid=([0-9]+)/.exec(u)[1]];',
  '    let ents = b ? b.entries : [];',
  '    const around = /RequestAroundUser/.test(u) ? /steamid=([0-9]+)/.exec(u)[1] : null;',
  '    if (around) ents = ents.filter(e => String(e.steamID) === around);',
  '    const rs = /rangestart=([0-9]+)/.exec(u);',
  '    if (!around && rs && Number(rs[1]) > 1) ents = [];',
  '    return resp({ leaderboardEntryInformation: { leaderboardEntries: ents.map(e => ({ steamID: String(e.steamID), score: e.score | 0, detailData: e.detailData || \'\' })) } });',
  '  }',
  '  return resp({});',
  '};',
].join('\n');
const hexLE = (arr) => arr.map(n => { const b = ((n | 0) >>> 0).toString(16).padStart(8, '0'); return b.slice(6, 8) + b.slice(4, 6) + b.slice(2, 4) + b.slice(0, 2); }).join('');

// boards: [{ id, name, entries: [{ steamID, score, details: int[] }] }]; files: { STARTS_FILE: obj, ... } carried state
function runCron(boards, files, env, script) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mig-excuse-'));
  try {
    const stub = path.join(dir, 'stub.js'); fs.writeFileSync(stub, STUB);
    const fxPath = path.join(dir, 'fx.json');
    fs.writeFileSync(fxPath, JSON.stringify({ boards: boards.map(b => ({ id: b.id, name: b.name, entries: (b.entries || []).map(e => ({ steamID: e.steamID, score: e.score | 0, detailData: hexLE(e.details || []) })) })) }));
    const logPath = path.join(dir, 'post.log'); fs.writeFileSync(logPath, '');
    const sumPath = path.join(dir, 'summary.md'); fs.writeFileSync(sumPath, '');
    const stateEnv = {};
    for (const k of FILE_VARS) stateEnv[k] = path.join(dir, k.toLowerCase() + '.json');
    for (const k of Object.keys(files || {})) fs.writeFileSync(stateEnv[k], JSON.stringify(files[k]));
    const base = Object.assign({}, process.env);
    for (const k of SCRUB) delete base[k];
    const e = Object.assign(base, {
      STEAM_PUBLISHER_KEY: 'k', APPID: '1', LB_PREFIX: 'shard_', RANKED_LB: 'rating', LP_LB: 'points', XP_LB: 'progress', STATE_SALT: 's',
      STUB_FIXTURE: fxPath, STUB_LOG: logPath, GITHUB_STEP_SUMMARY: sumPath, CONCURRENCY: '1', STRICT_BOARDS: '0',
      // pin the season clock (test/leaver-own-record.js): every test runs before each production reconcile
      SEASON_NOW: '2026-10-01T00:00:00Z',
    }, stateEnv, env || {});
    const r = spawnSync(process.execPath, ['-r', stub, script || VALIDATE], { env: e, encoding: 'utf8', cwd: dir, timeout: 120000 });
    const posts = fs.readFileSync(logPath, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
    const state = {};
    for (const k of FILE_VARS) { try { state[k] = JSON.parse(fs.readFileSync(stateEnv[k], 'utf8')); } catch (err) {} }
    return { code: r.status, out: (r.stdout || '') + (r.stderr || ''), posts, state, summary: fs.readFileSync(sumPath, 'utf8') };
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (err) {} }
}
// carry a run's state into the next run as if `ms` of wall time had passed (test/leaver-own-record.js)
function advance(state, ms) {
  const files = JSON.parse(JSON.stringify(state));
  const st = files.STARTS_FILE || {};
  for (const k of Object.keys(st)) { if (st[k] && st[k].t0) st[k].t0 -= ms; if (st[k] && st[k].absentAt) st[k].absentAt -= ms; }
  const sg = files.SIGNALS_FILE;
  if (sg && sg.players) for (const k of Object.keys(sg.players)) if (sg.players[k].bz) sg.players[k].bz -= ms;
  return files;
}
const noKey = (b) => b.replace(/&?key=[^&]*/, '');
const posts = (r, boardId) => r.posts.filter(p => /SetLeaderboardScore/.test(p.url) && new RegExp('leaderboardid=' + boardId + '(&|$)').test(p.body));
const processedOf = (r) => new Set(r.state.PROCESSED_FILE || []);
const leaverOf = (r, sid) => ((r.state.LEAVERS_FILE || {})[v.pid(sid)]) || {};
const leavesOf = (r, sid) => leaverOf(r, sid).leaves | 0;
const edOf = (r, sid) => (leaverOf(r, sid).ed || []).length;
const writesFor = (r, boardId, sid) => posts(r, boardId).filter(p => new RegExp('steamid=' + sid + '(&|$)').test(p.body)).map(p => noKey(p.body));
const pointsWritesFor = (r, sid) => writesFor(r, 7, sid);
const sumRow = (r) => { const m = /\| absent seats a failed host migration sent to the menu, [^|]*\(Q471\) \| ([0-9]+) \/ ([0-9]+) \/ ([0-9]+) \|/.exec(r.summary || ''); return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null; };
const sumO886 = (r) => { const m = /\| absent seats the anti-cheat removed, excused at a settle: [^|]*\| ([0-9]+) \/ ([0-9]+) \/ ([0-9]+) \|/.exec(r.summary || ''); return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null; };
const leaverLines = (r) => r.out.split('\n').filter(l => /leaver/.test(l)).join(' | ');

const A = '76561198000000001', B = '76561198000000002', C = '76561198000000003', D = '76561198000000004', X = '76561198000000088';
const sidPair = (sid) => { const b = BigInt(sid); return [Number(b & 0xFFFFFFFFn) | 0, Number((b >> 32n) & 0xFFFFFFFFn) | 0]; };
// 4P record (result-reporter wire form): magic, ver, mt, hash, seed, seat, rank, (progress<<1)|win, pc, dur, scores, disp, roster.
//   The scores are the table the finishers saw: the host (seat 0) left with the fewest, B leads.
const SC4 = [1500, 9000, 6000, 3000];
const RANK4 = [4, 1, 2, 3];
function rec4(magic, mt, hash, seat, ros, disp) {
  const zero = magic !== 0xB1;   // a start (0xB2), a confession (0xB5) and an exit note (0xBD) carry zeroed results
  const d = [magic, 3, mt, hash | 0, 1234, seat, zero ? 0 : RANK4[seat], zero ? 0 : ((6 << 1) | (RANK4[seat] === 1 ? 1 : 0)), 4, zero ? 0 : 720];
  for (let s = 0; s < 4; s++) d.push(zero ? 0 : SC4[s]);
  d.push(disp | 0);
  for (const s of ros) { const p = sidPair(s); d.push(p[0], p[1]); }
  return d;
}
const ROS = [A, B, C, D];
const settle = (mt, hash, seat, ros) => ({ sid: (ros || ROS)[seat], d: rec4(0xB1, mt, hash, seat, ros || ROS, 0) });
const startRec = (mt, hash, seat, ros) => ({ sid: (ros || ROS)[seat], d: rec4(0xB2, mt, hash, seat, ros || ROS, 0) });
const note = (mt, hash, seat, disp, sid) => ({ sid: sid || ROS[seat], d: rec4(0xBD, mt, hash, seat, ROS, disp) });
const confess = (mt, hash, seat) => ({ sid: ROS[seat], d: rec4(0xB5, mt, hash, seat, ROS, 5) });
const keyOf = (mt, hash) => (hash | 0) + '_1234_' + mt;
function boardsWith(recs) {   // recs: [{ sid, d }] spread over distinct shard rows (one account = one entry per shard)
  const boards = [];
  for (let i = 0; i < 50; i++) boards.push({ id: 1000 + i, name: 'shard_' + i, entries: [] });
  const used = {};
  for (const r of recs) { const k = r.sid; used[k] = used[k] || 0; boards[used[k]++].entries.push({ steamID: r.sid, score: 1, details: r.d }); }
  boards.push({ id: 5, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] },
    { id: 7, name: 'points', entries: [A, B, C, D, X].map(s => ({ steamID: s, score: 2500 })) }, { id: 8, name: 'cp_bank', entries: [] });
  return boards;
}
const FLOOR = v.SANITY.MIN_START_AGE_MS;
// run 1 (first sighting, deferred by the start floor), run 2 one floor later (Q121: the absent seats are waited for),
//   run 3 past the leave confirmation: the group settles. recs2 / recs3 default to recs1.
function threeRuns(recs1, o) {
  o = o || {};
  const r1 = runCron(boardsWith(recs1), o.files, o.env, o.script);
  const r2 = runCron(boardsWith(o.recs2 || recs1), advance(r1.state, FLOOR + 1000), o.env, o.script);
  const r3 = runCron(boardsWith(o.recs3 || o.recs2 || recs1), advance(r2.state, v.LEAVE_CONFIRM_MS), o.env, o.script);
  return { r1, r2, r3, allOk: r1.code === 0 && r2.code === 0 && r3.code === 0 };
}
const mutants = [];
const mutant = (from, to, tag) => {
  if (SRC.split(from).length !== 2) { bad(tag + ' mutant: anchor not found exactly once'); return null; }
  const script = path.join(__dirname, '..', '.mutant-mig-excuse-' + process.pid + '-' + tag.replace(/[^a-z0-9]/gi, '') + '.js');
  fs.writeFileSync(script, SRC.replace(from, to));
  mutants.push(script);
  return script;
};
const EXCUSED = /seat 3 = [^\n]* sent to the menu by a host migration he could not join \(his own migrate-disband exit note; the opening host left the match too\) -- excused, no conviction \(Q471; [0-9] of 2 in the window\)/;
const STAYED = /seat 3 = [^\n]* wrote a migrate-disband exit note, but the opening host played the match out \(no migration for the others: his own link\) -- convicted as a leave \(Q471\)/;
// Q470's table: A (seat 0, the opening host) started and left; B and C finished under the new host; D (seat 3) started and
//   was sent to the menu by the failed dial (his note: extra)
const table = (mt, h, extra) => [settle(mt, h, 1), settle(mt, h, 2), startRec(mt, h, 0), startRec(mt, h, 1), startRec(mt, h, 2), startRec(mt, h, 3)].concat(extra || []);
// the host played it out: A, B and C finished, D (seat 3) wrote his start and the note
const hostTable = (mt, h, extra) => [settle(mt, h, 0), settle(mt, h, 1), settle(mt, h, 2), startRec(mt, h, 0), startRec(mt, h, 1), startRec(mt, h, 2), startRec(mt, h, 3)].concat(extra || []);

console.log('=== a joiner a failed host migration sent to the menu is excused where the host left too (Q471) ===');
try {
  // ---- [1] units ----
  {
    T('[1] the disposition: migrate-disband (4), one of the notes the job reads, apart from eac-drop (9)',
      v.MIG_NOTE_DISP === 4 && v.dispName(4) === 'migrate-disband' && v.NOTE_DISP.has(4) && v.EAC_NOTE_DISP === 9);
    const L0 = [{ seat: 0, steamID: A }, { seat: 3, steamID: D }];
    T('[1] migHostLeft: the opening host among the convictable absent seats, the writer another account -> true', v.migHostLeft(L0, L0[1]) === true);
    T('[1] migHostLeft: the host not among them (he played on / was seen agreeing / named only) -> false', v.migHostLeft([{ seat: 3, steamID: D }], { seat: 3, steamID: D }) === false);
    T('[1] migHostLeft: the writer is the opening host himself -> false', v.migHostLeft(L0, L0[0]) === false);
    T('[1] migHostLeft: nothing / no seat -> false', v.migHostLeft([], { seat: 3, steamID: D }) === false && v.migHostLeft(null, { seat: 3, steamID: D }) === false && v.migHostLeft(L0, null) === false);
    const now = 1800000000000, plan = (leavers0, pend, leavers, skip) => v.eacExcusePlan([], leavers0, pend, leavers || {}, now, skip, null);
    const pd = v.pid(D), pa = v.pid(A);
    const p1 = plan(L0, { nm: [pd] });
    T('[1] plan: his note + the host gone -> excused by migrate', p1.ex.size === 1 && p1.ex.get(pd).by === 'migrate' && p1.ex.get(pd).seat === 3 && p1.capped.length === 0 && p1.stayed.length === 0, JSON.stringify([...p1.ex]));
    const p2 = plan([{ seat: 3, steamID: D }], { nm: [pd] });
    T('[1] plan: his note, the host not absent -> stayed (read as before), not excused', p2.ex.size === 0 && p2.capped.length === 0 && JSON.stringify(p2.stayed) === JSON.stringify([{ h: pd, seat: 3 }]));
    const p3 = plan(L0, { nm: [pa] });
    T('[1] plan: the host\'s own note -> stayed, nobody excused', p3.ex.size === 0 && JSON.stringify(p3.stayed) === JSON.stringify([{ h: pa, seat: 0 }]));
    const L = {}; v.noteEacExcuse(L, pd, now - 86400000); v.noteEacExcuse(L, pd, now - 3600000);
    const p4 = plan(L0, { nm: [pd] }, L);
    T('[1] plan: two excuses of any kind in the window -> capped by migrate (the O886 list)', p4.ex.size === 0 && JSON.stringify(p4.capped) === JSON.stringify([{ h: pd, seat: 3, by: 'migrate' }]));
    const p5 = plan(L0, { nm: [pd], nd: [pd] });
    T('[1] plan: an eac-drop note of his reads first (note)', p5.ex.get(pd).by === 'note');
    const p6 = plan(L0, { nm: [pd] }, {}, (h) => h === pd);
    T('[1] plan: not his to excuse (confessed / already excused) -> neither excused nor stayed', p6.ex.size === 0 && p6.stayed.length === 0);
    const p7 = plan(L0, {});
    T('[1] plan: no note -> nothing (the shape every old client leaves)', p7.ex.size === 0 && p7.stayed.length === 0 && p7.capped.length === 0);
    T('[1] plan: no absent seats -> the empty plan with stayed', JSON.stringify(Object.keys(plan([], { nm: [pd] }))) === '["ex","capped","stayed"]');
  }

  // ---- [2] Q470's shape / [3] the control ----
  const H2 = 0x4711;
  const ex = threeRuns(table(2, H2, [note(2, H2, 3, 4)]));
  const ctl = threeRuns(table(2, H2));
  {
    const r = ex.r3;
    T('[2] three runs exit 0; the match settles on run 3 (after the Q121 wait)', ex.allOk && !processedOf(ex.r2).has(keyOf(2, H2)) && processedOf(r).has(keyOf(2, H2)), r.out.slice(-800));
    T('[2] D: no exit-rate hit', leavesOf(r, D) === 0, 'leaves=' + leavesOf(r, D) + ' ' + leaverLines(r));
    T('[2] D: no points write at all (2500 stays), no rating write, no XP write', pointsWritesFor(r, D).length === 0 && writesFor(r, 6, D).length === 0 && writesFor(r, 5, D).length === 0, JSON.stringify(pointsWritesFor(r, D)));
    T('[2] logged as excused by the migration, 1 of 2 used', EXCUSED.test(r.out) && /Q471; 1 of 2 in the window/.test(r.out) && !/leaver LP [^\n]*seat 3/.test(r.out), leaverLines(r));
    T('[2] the excuse is listed on his leaver state (the O886 list, one entry)', edOf(r, D) === 1, JSON.stringify(leaverOf(r, D)));
    T('[2] summary rows: Q471 1 / 0 / 0, O886 untouched', JSON.stringify(sumRow(r)) === '[1,0,0]' && JSON.stringify(sumO886(r)) === '[0,0,0]', JSON.stringify(sumRow(r)) + ' ' + JSON.stringify(sumO886(r)));
    T('[2] the host who left is convicted as before (one exit-rate hit, fined)', leavesOf(r, A) === 1 && pointsWritesFor(r, A).length === 1 && edOf(r, A) === 0, 'A leaves=' + leavesOf(r, A) + ' ' + JSON.stringify(pointsWritesFor(r, A)));
    T('[2] ... the host\'s writes are the control\'s byte for byte', [5, 6, 7].every((id) => JSON.stringify(writesFor(r, id, A)) === JSON.stringify(writesFor(ctl.r3, id, A))));
    for (const [name, sid] of [['B', B], ['C', C]]) for (const [bn, id] of [['points', 7], ['rating', 6], ['XP', 5]])
      T('[2] ' + name + '\'s ' + bn + ' writes are the control\'s byte for byte (the finishers settle as they did)',
        JSON.stringify(writesFor(r, id, sid)) === JSON.stringify(writesFor(ctl.r3, id, sid)) && (id !== 7 || writesFor(r, id, sid).length >= 1), JSON.stringify(writesFor(r, id, sid)) + ' vs ' + JSON.stringify(writesFor(ctl.r3, id, sid)));
  }
  {
    const r = ctl.r3, w = pointsWritesFor(r, D);
    T('[3] control (no note): D convicted as before -- one exit-rate hit, 100 points (2500 -> 2400)', ctl.allOk && leavesOf(r, D) === 1 && w.length === 1 && /score=2400(&|$)/.test(w[0]), 'leaves=' + leavesOf(r, D) + ' ' + JSON.stringify(w));
    T('[3] control: no excuse listed, the row 0 / 0 / 0, nothing logged as Q471', edOf(r, D) === 0 && JSON.stringify(sumRow(r)) === '[0,0,0]' && !/Q471/.test(r.out), JSON.stringify(sumRow(r)));
  }

  // ---- [4] the host quit with a confession ----
  {
    const h = 0x4712;
    const a = threeRuns(table(2, h, [confess(2, h, 0), note(2, h, 3, 4)]));
    T('[4] the host confessed his quit (0xB5): the migration shows the same -- D excused, A\'s confession counts once', a.allOk && processedOf(a.r3).has(keyOf(2, h)) && leavesOf(a.r3, D) === 0 && edOf(a.r3, D) === 1
      && pointsWritesFor(a.r3, D).length === 0 && EXCUSED.test(a.r3.out) && leavesOf(a.r3, A) === 1, 'D leaves=' + leavesOf(a.r3, D) + ' A leaves=' + leavesOf(a.r3, A) + ' ' + leaverLines(a.r3));
  }

  // ---- [5] the opening host played the match out ----
  const H5 = 0x4721;
  {
    const a = threeRuns(hostTable(2, H5, [note(2, H5, 3, 4)]));
    const c = threeRuns(hostTable(2, H5));
    const w = pointsWritesFor(a.r3, D);
    T('[5] the host played on (D\'s own link dropped: no migration for anybody else): D convicted as before', a.allOk && processedOf(a.r3).has(keyOf(2, H5)) && leavesOf(a.r3, D) === 1 && w.length === 1 && /score=2400(&|$)/.test(w[0]) && edOf(a.r3, D) === 0,
      'leaves=' + leavesOf(a.r3, D) + ' ' + JSON.stringify(w) + ' ' + leaverLines(a.r3));
    T('[5] ... logged and counted (0 / 0 / 1), nothing excused', STAYED.test(a.r3.out) && !EXCUSED.test(a.r3.out) && JSON.stringify(sumRow(a.r3)) === '[0,0,1]', JSON.stringify(sumRow(a.r3)) + ' ' + leaverLines(a.r3));
    T('[5] ... every write of the four is the no-note control\'s byte for byte', c.allOk && [A, B, C, D].every((sid) => [5, 6, 7].every((id) => JSON.stringify(writesFor(a.r3, id, sid)) === JSON.stringify(writesFor(c.r3, id, sid)))));
  }

  // ---- [6] the cap is O886's ----
  {
    const nowS = Math.floor(Date.now() / 1000), day = 86400;
    const withEd = (list) => ({ files: { LEAVERS_FILE: { [v.pid(D)]: { leaves: 0, lastMatch: '', ed: list } } } });
    const a = threeRuns(table(2, 0x4731, [note(2, 0x4731, 3, 4)]), withEd([nowS - 2 * day, nowS - day]));
    const w = pointsWritesFor(a.r3, D);
    T('[6] two excuses inside 7 days (any kind: the anti-cheat\'s, Q414\'s, this): the third is convicted as a leave (exit rate + 100 points)', a.allOk && leavesOf(a.r3, D) === 1 && w.length === 1 && /score=2400(&|$)/.test(w[0]),
      'leaves=' + leavesOf(a.r3, D) + ' ' + JSON.stringify(w));
    T('[6] ... logged and counted as past the cap (0 / 1 / 0), the list not grown, the O886 row untouched',
      /seat 3 = [^\n]* sent to the menu by a host migration he could not join \(his own exit note\) but past 2 excuses in the window -- convicted as a leave \(Q471\)/.test(a.r3.out)
      && JSON.stringify(sumRow(a.r3)) === '[0,1,0]' && JSON.stringify(sumO886(a.r3)) === '[0,0,0]' && edOf(a.r3, D) === 2, JSON.stringify(sumRow(a.r3)) + ' ed=' + edOf(a.r3, D));
    const b = threeRuns(table(2, 0x4732, [note(2, 0x4732, 3, 4)]), withEd([nowS - 9 * day, nowS - 8 * day]));
    T('[6] both older than the window: excused again, the old ones pruned', b.allOk && leavesOf(b.r3, D) === 0 && edOf(b.r3, D) === 1, 'ed=' + JSON.stringify(leaverOf(b.r3, D).ed));
    const c = threeRuns(table(2, 0x4733, [note(2, 0x4733, 3, 4)]), withEd([nowS - day]));
    T('[6] one inside the window: excused, the list holds two', c.allOk && leavesOf(c.r3, D) === 0 && edOf(c.r3, D) === 2 && /Q471; 2 of 2 in the window/.test(c.r3.out));
    const e = threeRuns(table(2, 0x4734, [note(2, 0x4734, 3, 4)]), Object.assign(withEd([nowS - 2 * day, nowS - day]), { env: { EAC_EXCUSE_CAP: '3' } }));
    T('[6] the cap is the O886 job setting (EAC_EXCUSE_CAP=3: the third is excused)', e.allOk && leavesOf(e.r3, D) === 0 && edOf(e.r3, D) === 3);
  }

  // ---- [7] the note kept on the starts entry ----
  {
    const h = 0x4741;
    T('[7] the note is kept on the starts entry from its first sighting (p.nm), p.nd untouched', JSON.stringify(((ex.r1.state.STARTS_FILE || {})[keyOf(2, H2)] || {}).nm) === JSON.stringify([v.pid(D)])
      && ((ex.r1.state.STARTS_FILE || {})[keyOf(2, H2)] || {}).nd === undefined, JSON.stringify((ex.r1.state.STARTS_FILE || {})[keyOf(2, H2)]));
    const b = threeRuns(table(2, h, [note(2, h, 3, 4)]), { recs2: table(2, h), recs3: table(2, h) });
    T('[7] the note row overwritten before the settle: still excused (remembered)', b.allOk && leavesOf(b.r3, D) === 0 && edOf(b.r3, D) === 1, leaverLines(b.r3));
    const d = threeRuns(table(2, h + 1, [note(2, h + 1, 3, 4, X)]));
    T('[7] an outsider\'s migrate-disband note for the key excuses nobody and is not kept on the entry', d.allOk && leavesOf(d.r3, D) === 1 && edOf(d.r3, D) === 0 && edOf(d.r3, X) === 0
      && ((d.r1.state.STARTS_FILE || {})[keyOf(2, h + 1)] || {}).nm === undefined, JSON.stringify((d.r1.state.STARTS_FILE || {})[keyOf(2, h + 1)]));
    const e = threeRuns(table(2, h + 2, [note(2, h + 3, 3, 4)]));
    T('[7] his migrate-disband note for another key excuses nothing here', e.allOk && leavesOf(e.r3, D) === 1 && edOf(e.r3, D) === 0);
  }

  // ---- [8] the host's own note / the other dispositions ----
  {
    const h = 0x4751;
    // the host wrote a migrate-disband note himself (no honest client does: the host never runs the joiners' migration)
    const a = threeRuns(table(2, h, [note(2, h, 0, 4)]));
    T('[8] the opening host\'s own migrate-disband note excuses nobody: A and D both convicted, no excuse listed', a.allOk && leavesOf(a.r3, A) === 1 && leavesOf(a.r3, D) === 1 && edOf(a.r3, A) === 0 && edOf(a.r3, D) === 0
      && /seat 0 = [^\n]* wrote a migrate-disband exit note, but the opening host played the match out/.test(a.r3.out), leaverLines(a.r3));
    for (const [disp, nm] of [[2, 'host-left'], [3, 'level-begin-timeout']]) {
      const c = threeRuns(table(2, h + disp, [note(2, h + disp, 3, disp)]));
      T('[8] a ' + nm + ' note with the host gone stays unread on a key that settles (O554 / Q221): convicted', c.allOk && leavesOf(c.r3, D) === 1 && edOf(c.r3, D) === 0 && pointsWritesFor(c.r3, D).length === 1
        && !/Q471/.test(c.r3.out) && ((c.r1.state.STARTS_FILE || {})[keyOf(2, h + disp)] || {}).nm === undefined, 'leaves=' + leavesOf(c.r3, D));
    }
  }

  // ---- [9] quick ----
  {
    const q = threeRuns(table(1, 0x4761, [note(1, 0x4761, 3, 4)]));
    const qc = threeRuns(table(1, 0x4762));
    T('[9] quick: excused -- no exit-rate hit (the control gets one), no points surface either way', q.allOk && qc.allOk && leavesOf(q.r3, D) === 0 && edOf(q.r3, D) === 1 && leavesOf(qc.r3, D) === 1
      && pointsWritesFor(q.r3, D).length === 0 && pointsWritesFor(qc.r3, D).length === 0, 'excused leaves=' + leavesOf(q.r3, D) + ' control leaves=' + leavesOf(qc.r3, D));
  }

  // ---- [10] wiring pins + mutants ----
  {
    const main = SRC.slice(SRC.indexOf('async function main() {'));
    const iNd = main.indexOf('if (p.nd.indexOf(h) < 0) p.nd.push(h);'), iNm = main.indexOf('if (p.nm.indexOf(h) < 0) p.nm.push(h);'), iSettle = main.indexOf('const edPlan = eacExcusePlan(');
    T('[10] the migrate-disband notes are kept right after the eac-drop ones, before the settle loop reads the plan', iNd > 0 && iNm > iNd && iNm - iNd < 800 && iSettle > iNm, [iNd, iNm, iSettle].join(','));
    T('[10] the migrate excuse goes through the O886 branch (one spend, the t2ex join), never a branch of its own',
      SRC.split('noteEacExcuse(').length === 3 && SRC.split('for (const h of edPlan.ex.keys()) t2ex.add(h);').length === 2
      && /const edRun = edX\.by === 'block' \? 'eacExcused' : \(edX\.by === 'early' \? 'earlyExcused' : \(edX\.by === 'migrate' \? 'migExcused' : \(edX\.by === 'yield' \? 'yieldExcused' : \(edX\.by === 'hostlink' \? 'hostLinkExcused' : 'eacExcusedNote'\)\)\)\);/.test(SRC));
    const loop = main.slice(main.indexOf('const edCap = edPlan.capped.find('), main.indexOf('noteLeave(leavers, pid(x.steamID), c.m); leaverHits++;'));
    T('[10] past the cap and the host-stayed note are only logged and counted ahead of the conviction (nothing skipped there)', loop.length > 0 && loop.length < 3600 && !/\bcontinue\b/.test(loop), String(loop.length));

    const MT = [
      ['[10a] the host condition', '  return !!host && !!x && pid(String(host.steamID)) !== pid(String(x.steamID));', '  return true;',
        () => hostTable(2, H5, [note(2, H5, 3, 4)]), (m) => leavesOf(m.r3, D) === 0, 'a note with the host at the table excuses'],
      ['[10b] the writer is not the host', '  return !!host && !!x && pid(String(host.steamID)) !== pid(String(x.steamID));', '  return !!host && !!x;',
        () => table(2, 0x4751, [note(2, 0x4751, 0, 4)]), (m) => leavesOf(m.r3, A) === 0, 'the host\'s own note excuses him'],
      ['[10c] note disposition', 'if ((n.dispCode | 0) !== MIG_NOTE_DISP) continue;', 'if ((n.dispCode | 0) === 0) continue;',
        () => table(2, 0x4752, [note(2, 0x4752, 3, 2)]), (m) => leavesOf(m.r3, D) === 0, 'a host-left note excuses on a key that settles'],
      ['[10d] roster member', "if (!p || !p.roster || !Object.keys(p.roster).some((seat) => p.roster[seat] === h)) continue;\n    if (!Array.isArray(p.nm)) p.nm = [];", "if (!p || !p.roster) continue;\n    if (!Array.isArray(p.nm)) p.nm = [];",
        () => table(2, 0x4742, [note(2, 0x4742, 3, 4, X)]), (m) => JSON.stringify(((m.r1.state.STARTS_FILE || {})[keyOf(2, 0x4742)] || {}).nm || []) === JSON.stringify([v.pid(X)]), 'an outsider\'s note is kept on the entry'],
      ['[10e] the notes read', "const nm = (pend && Array.isArray(pend.nm)) ? pend.nm : [];", 'const nm = [];',
        () => table(2, H2, [note(2, H2, 3, 4)]), (m) => leavesOf(m.r3, D) === 1, 'Q470\'s shape convicted again'],
      ['[10f] stayed listed', 'else { stayed.push({ h, seat: x.seat | 0 }); continue; }', 'else continue;',
        () => hostTable(2, H5, [note(2, H5, 3, 4)]), (m) => JSON.stringify(sumRow(m.r3)) !== '[0,0,1]', 'the host-stayed note is not counted'],
      ['[10g] run counter', "(edX.by === 'migrate' ? 'migExcused' : (edX.by === 'yield' ? 'yieldExcused' : (edX.by === 'hostlink' ? 'hostLinkExcused' : 'eacExcusedNote')))", "'eacExcusedNote'",
        () => table(2, H2, [note(2, H2, 3, 4)]), (m) => JSON.stringify(sumRow(m.r3)) !== '[1,0,0]' || JSON.stringify(sumO886(m.r3)) !== '[0,0,0]', 'counted as an anti-cheat note excuse'],
      ['[10h] cap shared', 'if (eacExcuseUsed(leavers, h, now) >= EAC_EXCUSE.CAP) {', 'if (by !== \'migrate\' && eacExcuseUsed(leavers, h, now) >= EAC_EXCUSE.CAP) {',
        () => table(2, 0x4731, [note(2, 0x4731, 3, 4)]), (m) => leavesOf(m.r3, D) === 0, 'the third in 7 days is excused', 'cap'],
    ];
    for (const [tag, from, to, recsOf, red, what, mode] of MT) {
      const s = mutant(from, to, tag);
      if (!s) continue;
      const o = { script: s };
      if (mode === 'cap') { const nowS = Math.floor(Date.now() / 1000); o.files = { LEAVERS_FILE: { [v.pid(D)]: { leaves: 0, lastMatch: '', ed: [nowS - 2 * 86400, nowS - 86400] } } }; }
      const m = threeRuns(recsOf(), o);
      T(tag + ' mutant (' + what + '): the case above goes red', m.allOk && !!red(m), 'D leaves=' + leavesOf(m.r3, D) + ' A leaves=' + leavesOf(m.r3, A) + ' ' + JSON.stringify(sumRow(m.r3)) + ' ' + m.r3.out.slice(-300));
    }
    // the reader off: a job without Q471 settles the noted table exactly as the no-note control ([3])
    const s3 = mutant('if ((n.dispCode | 0) !== MIG_NOTE_DISP) continue;', 'if ((n.dispCode | 0) !== MIG_NOTE_DISP || 1) continue;', '[10i]');
    if (s3) {
      const m = threeRuns(table(2, H2, [note(2, H2, 3, 4)]), { script: s3 });
      const same = [A, B, C, D].every((sid) => [5, 6, 7].every((id) => JSON.stringify(writesFor(m.r3, id, sid)) === JSON.stringify(writesFor(ctl.r3, id, sid))));
      T('[10i] reader off (the job before Q471): the noted table settles byte for byte as the control -- D convicted, same writes for all four',
        m.allOk && same && leavesOf(m.r3, D) === 1 && edOf(m.r3, D) === 0, 'leaves=' + leavesOf(m.r3, D));
    }
  }

  // ---- [11] Q510: the host handed the match over ----
  {
    const sumY = (r) => { const m = /\| hosts who handed the match over [^|]*\(Q510\) \| ([0-9]+) \/ ([0-9]+) \|/.exec(r.summary || ''); return m ? [Number(m[1]), Number(m[2])] : null; };
    const same = (x, y, sids) => sids.every((sid) => [5, 6, 7].every((id) => JSON.stringify(writesFor(x.r3, id, sid)) === JSON.stringify(writesFor(y.r3, id, sid))));
    const YIELDED = /seat 0 = [^\n]* handed the match over to the new host of the majority he was cut off from and did not make it back \(his own host-yield exit note\) -- excused, no conviction \(Q510; 1 of 2 in the window\)/;
    // he never made it back: B, C and D finished under the new host, A (seat 0) has a start and maybe the note
    const lost = (mt, h, extra) => [settle(mt, h, 1), settle(mt, h, 2), settle(mt, h, 3), startRec(mt, h, 0), startRec(mt, h, 1), startRec(mt, h, 2), startRec(mt, h, 3)].concat(extra || []);
    T('[11] the disposition: host-yield (12), one of the notes the job reads', v.YIELD_NOTE_DISP === 12 && v.dispName(12) === 'host-yield' && v.NOTE_DISP.has(12));
    const a = threeRuns(lost(2, 0x4771, [note(2, 0x4771, 0, 12)])), ac = threeRuns(lost(2, 0x4771));
    T('[11] A handed over, the rejoin failed: excused -- no exit-rate hit, no points write; logged and counted (1 / 0), one entry on the O886 list', a.allOk && processedOf(a.r3).has(keyOf(2, 0x4771)) && leavesOf(a.r3, A) === 0 && edOf(a.r3, A) === 1
      && pointsWritesFor(a.r3, A).length === 0 && YIELDED.test(a.r3.out) && JSON.stringify(sumY(a.r3)) === '[1,0]' && JSON.stringify(sumRow(a.r3)) === '[0,0,0]' && JSON.stringify(sumO886(a.r3)) === '[0,0,0]', leaverLines(a.r3) + ' ' + JSON.stringify(sumY(a.r3)));
    T('[11] ... the control (no note) convicts him; the finishers\' writes are byte for byte the same either way', ac.allOk && leavesOf(ac.r3, A) === 1 && pointsWritesFor(ac.r3, A).length === 1 && same(a, ac, [B, C, D]), leaverLines(ac.r3));
    const b = threeRuns(hostTable(2, 0x4772, [note(2, 0x4772, 0, 12), note(2, 0x4772, 3, 4)])), bc = threeRuns(hostTable(2, 0x4772));
    T('[11] A handed over and made it back (he finished), D could not follow (his migrate-disband note): D excused, nobody else moves', b.allOk && processedOf(b.r3).has(keyOf(2, 0x4772)) && leavesOf(b.r3, D) === 0 && edOf(b.r3, D) === 1
      && leavesOf(b.r3, A) === 0 && edOf(b.r3, A) === 0 && JSON.stringify(sumRow(b.r3)) === '[1,0,0]' && JSON.stringify(sumY(b.r3)) === '[0,0]' && same(b, bc, [A, B, C]) && leavesOf(bc.r3, D) === 1, leaverLines(b.r3));
    const c = threeRuns(lost(2, 0x4773, [note(2, 0x4773, 0, 12), confess(2, 0x4773, 0)]));
    T('[11] A handed over, came back and quit (0xB5): his confession counts once, the note excuses nothing', c.allOk && leavesOf(c.r3, A) === 1 && edOf(c.r3, A) === 0, leaverLines(c.r3));
    const nowS = Math.floor(Date.now() / 1000);
    const capped = { files: { LEAVERS_FILE: { [v.pid(A)]: { leaves: 0, lastMatch: '', ed: [nowS - 2 * 86400, nowS - 86400] } } } };
    const d = threeRuns(lost(2, 0x4774, [note(2, 0x4774, 0, 12)]), capped);
    T('[11] past the shared cap: convicted as a leave, logged and counted (0 / 1)', d.allOk && leavesOf(d.r3, A) === 1 && edOf(d.r3, A) === 2 && JSON.stringify(sumY(d.r3)) === '[0,1]'
      && /seat 0 = [^\n]* handed the match over to the majority's new host \(his own exit note\) but past 2 excuses in the window -- convicted as a leave \(Q510\)/.test(d.r3.out), leaverLines(d.r3));
    const e = threeRuns(hostTable(2, 0x4775, [note(2, 0x4775, 0, 12, X), note(2, 0x4775, 3, 4)]));
    T('[11] an outsider\'s host-yield note is not kept and opens nothing: D convicted as before', e.allOk && leavesOf(e.r3, D) === 1 && ((e.r1.state.STARTS_FILE || {})[keyOf(2, 0x4775)] || {}).ny === undefined, leaverLines(e.r3));
    for (const [tag, from, to, recs, red] of [
      ['[11a] his own note', "    if (!by && ny.indexOf(h) >= 0) by = 'yield';", "", lost(2, 0x4771, [note(2, 0x4771, 0, 12)]), (m) => leavesOf(m.r3, A) === 1],
      ['[11b] the joiner who could not follow', '|| ny.length) by', ') by', hostTable(2, 0x4772, [note(2, 0x4772, 0, 12), note(2, 0x4772, 3, 4)]), (m) => leavesOf(m.r3, D) === 1],
      ['[11c] note disposition', 'if ((n.dispCode | 0) !== YIELD_NOTE_DISP) continue;', 'if ((n.dispCode | 0) === 0) continue;', lost(2, 0x4776, [note(2, 0x4776, 0, 2)]), (m) => leavesOf(m.r3, A) === 0],
      ['[11d] run counter', "(edX.by === 'yield' ? 'yieldExcused' : (edX.by === 'hostlink' ? 'hostLinkExcused' : 'eacExcusedNote'))", "'eacExcusedNote'", lost(2, 0x4771, [note(2, 0x4771, 0, 12)]), (m) => JSON.stringify(sumY(m.r3)) !== '[1,0]'],
    ]) {
      const s = mutant(from, to, tag);
      if (s) { const m = threeRuns(recs, { script: s }); T(tag + ' mutant: the case above goes red', m.allOk && !!red(m), leaverLines(m.r3)); }
    }
  }
} finally {
  for (const f of mutants) { try { fs.unlinkSync(f); } catch (e) {} }
}
console.log(failN ? '=== FAIL -- ' + failN + ' fail (migrate-disband-excuse) ===' : '=== PASS -- 0 fail (migrate-disband-excuse) ===');
process.exit(failN ? 1 : 0);
