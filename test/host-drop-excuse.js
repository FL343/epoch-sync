'use strict';
// Q514 (cloud audit 2026-12-23, a player's report): the opening host's own line drops for a while, the whole table loses him
//   at once, and he plays the match out.
//   The shape: a matchmade table of six; the host (seat 0) loses the network. Four joiners each wait for him, go to the menu
//   and write an exit note (0xBD: 'host-left' / 'level-begin-timeout' / 'migrate-disband'), no settle record. The host and
//   the one still linked to him finish and settle (a consistent group). Before: four absent seats with starts of their own,
//   four convictions (a leave, the streak, ranked: the fine) -- a note was read only where the host had left too (Q471).
//   Now, where the host played on, the absent seats are a strict majority of the table (by accounts and by seats, a couch
//   pair's guest with his main) and every one of them left a note, they are excused under the SAME per-account cap as O886 /
//   Q414 / Q471 (2 per 7 days, one list). Anything short of that is convicted as before: one cable pulled, a pair of them,
//   a whole 3V3 team, a table where one of the absent left no note.
// End-to-end over the REAL validate.js main() against an offline stateful board stub (the harness of
//   test/migrate-disband-excuse.js, the table generalised to five / six seats, teams and a couch pair), plus units.
//   [1] units: hostLinkLost and eacExcusePlan
//   [2] ranked, six players, the reported shape: all four excused (no leave, no points write, the excuse listed, the summary
//       row); the finishers' writes are the control's byte for byte
//   [3] control (no note at all) and three notes of four: all four convicted, the two runs byte for byte the same
//   [4] five players: three of them gone excused, two of them gone convicted; four players, two gone: convicted
//   [5] a whole 3V3 team gone with its notes (3 of 6): convicted; the same with a couch pair in the other team (3 of 5
//       accounts, 3 of 6 seats): convicted
//   [6] 3V3, four gone, one left in each team or the losing team all gone: excused, and the finishers' points, XP and hidden
//       ratings are the control's byte for byte (the excused seats still count as the side that lost: Q136, Q167); nothing
//       of the excused players' own moves
//   [7] a couch pair among the gone (3 accounts of 5, 4 seats of 6): excused
//   [8] the host among the absent: not this rule (Q471 as before)
//   [9] the cap is O886's
//   [10] a confessed quit is never excused; with a note of his own the others are, without one they are not
//   [11] the notes are the starts entry's: remembered when the row is overwritten, an outsider's does not count, a note that
//       lands after the settle changes nothing
//   [12] an eac-drop note reads first and counts as a note; a migrate-disband one is no longer "stayed" on such a table
//   [13] quick: no exit-rate hit
//   [14] wiring pins + mutants
//   [15] one of the four has no start record (it never landed): his note counts him among the gone, the other three are
//       excused; with no note either, or a seat of a pulled team's opponents that never got in: convicted as before
//   [16] a 3V3 that turned into a brawl (O1094) before the host's line dropped: the finishers keep the control's floor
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'host-drop-'));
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
const writesFor = (r, boardId, sid) => posts(r, boardId).filter(p => new RegExp('steamid=' + sid + '(&|$)').test(p.body)).map(p => noKey(p.body));
const pointsWritesFor = (r, sid) => writesFor(r, 7, sid);
const processedHas = (r, key) => (r.state.PROCESSED_FILE || []).indexOf(key) >= 0;
const leaverOf = (r, sid) => ((r.state.LEAVERS_FILE || {})[v.pid(sid)]) || {};
const leavesOf = (r, sid) => leaverOf(r, sid).leaves | 0;
const edOf = (r, sid) => (leaverOf(r, sid).ed || []).length;
const startsOf = (r, key) => (r.state.STARTS_FILE || {})[key] || {};
const rowOf = (re) => (r) => { const m = re.exec(r.summary || ''); return m ? JSON.stringify(m.slice(1).map(Number)) : 'no row'; };
const sum514 = rowOf(/\| absent seats of a table that lost its opening host [^|]*\(Q514\) \| ([0-9]+) \/ ([0-9]+) \|/);
const sum471 = rowOf(/\| absent seats a failed host migration sent to the menu, [^|]*\(Q471\) \| ([0-9]+) \/ ([0-9]+) \/ ([0-9]+) \|/);
const sum886 = rowOf(/\| absent seats the anti-cheat removed, excused at a settle: [^|]*\| ([0-9]+) \/ ([0-9]+) \/ ([0-9]+) \|/);
const leaverLines = (r) => r.out.split('\n').filter(l => /leaver/.test(l)).join(' | ').slice(0, 1500);

const SID = (n) => '7656119800000' + String(1000 + n);
const P = [1, 2, 3, 4, 5, 6].map(SID), X = SID(88), G = '0';   // G: a couch pair's guest seat (no account of its own)
const sidPair = (sid) => { const b = BigInt(sid); return [Number(b & 0xFFFFFFFFn) | 0, Number((b >> 32n) & 0xFFFFFFFFn) | 0]; };
// a table: { mt, h, ros, sc, win }. Free for all: ranks by money. 3V3: seats 0-2 v 3-5, `win` = the winning team, ranks as the client's
const isTeam3 = (mt) => (mt & 0xF) === 8 || (mt & 0xF) === 9;
const SC = [9000, 7500, 6000, 4500, 3000, 1500];
function rec(t, magic, seat, disp) {
  const zero = magic !== 0xB1, pc = t.ros.length, sc = t.sc || SC;   // a start (0xB2), a confession (0xB5) and an exit note (0xBD) carry zeroed results
  const rank = isTeam3(t.mt) ? (((seat / 3) | 0) === (t.win | 0) ? 1 : 4) + (seat % 3) : 1 + sc.slice(0, pc).filter((x) => x > sc[seat]).length;
  const won = isTeam3(t.mt) ? ((seat / 3) | 0) === (t.win | 0) : rank === 1;
  const d = [magic, 3, t.mt, t.h | 0, 1234, seat, zero ? 0 : rank, zero ? 0 : ((6 << 1) | (won ? 1 : 0)), pc, zero ? 0 : 720];
  for (let s = 0; s < pc; s++) d.push(zero ? 0 : sc[s]);
  d.push(disp | 0);
  for (const s of t.ros) { const p = sidPair(s); d.push(p[0], p[1]); }
  return { sid: t.ros[seat], d };
}
const keyOf = (t) => (t.h | 0) + '_1234_' + t.mt;
const seatsOf = (t) => t.ros.map((_, i) => i).filter((i) => t.ros[i] !== G);
// everybody started; `fin` finished; notes: { seat: disposition }; extra: records as they are
const recsOf = (t, fin, notes, extra) => fin.map((s) => rec(t, 0xB1, s, 0)).concat(seatsOf(t).map((s) => rec(t, 0xB2, s, 0)),
  Object.keys(notes || {}).map((s) => rec(t, 0xBD, s | 0, notes[s])), extra || []);
const confess = (t, seat) => rec(t, 0xB5, seat, 5);
function boardsWith(recs) {   // recs spread over distinct shard rows (one account = one entry per shard)
  const boards = [], used = {};
  for (let i = 0; i < 50; i++) boards.push({ id: 1000 + i, name: 'shard_' + i, entries: [] });
  for (const r of recs) { used[r.sid] = used[r.sid] || 0; boards[used[r.sid]++].entries.push({ steamID: r.sid, score: 1, details: r.d }); }
  boards.push({ id: 5, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] },
    { id: 7, name: 'points', entries: P.concat([X]).map(s => ({ steamID: s, score: 2500 })) }, { id: 8, name: 'cp_bank', entries: [] });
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
  const script = path.join(__dirname, '..', '.mutant-host-drop-' + process.pid + '-' + tag.replace(/[^a-z0-9]/gi, '') + '.js');
  fs.writeFileSync(script, SRC.replace(from, () => to));
  mutants.push(script);
  return script;
};
const sameWrites = (a, b, sids, boards) => sids.every((sid) => (boards || [5, 6, 7]).every((id) => JSON.stringify(writesFor(a, id, sid)) === JSON.stringify(writesFor(b, id, sid))));
const ratingOf = (r, sid) => JSON.stringify((r.state.SKILL_FILE || {})[v.pid(sid)]) || 'none';
const sameSkill = (a, b, sids) => sids.every((sid) => ratingOf(a, sid) === ratingOf(b, sid) && ratingOf(a, sid) !== 'none');
const excusedAll = (a, t, seats) => a.allOk && processedHas(a.r3, keyOf(t)) && seats.every((s) => leavesOf(a.r3, t.ros[s]) === 0 && edOf(a.r3, t.ros[s]) === 1 && pointsWritesFor(a.r3, t.ros[s]).length === 0);
const convictedAll = (a, t, seats) => a.allOk && processedHas(a.r3, keyOf(t)) && seats.every((s) => leavesOf(a.r3, t.ros[s]) === 1 && edOf(a.r3, t.ros[s]) === 0);
const finedAll = (a, t, seats) => seats.every((s) => { const w = pointsWritesFor(a.r3, t.ros[s]); return w.length === 1 && /score=2400(&|$)/.test(w[0]); });
const EXC = (seat) => new RegExp('seat ' + seat + ' = [^\\n]* lost the opening host with the rest of the table \\(he played on; [0-9] seats gone, an exit note of each\\) -- excused, no conviction \\(Q514; [0-9] of 2 in the window\\)');
const CAPPED = /seat 1 = [^\n]* lost the opening host with the rest of the table \(his own exit note\) but past 2 excuses in the window -- convicted as a leave \(Q514\)/;

// the ranked seats on bits 11-16, the guest seats on bits 17-22 (points-plan.js)
const MASKED = (base, ros) => { let m = base; ros.forEach((s, i) => { m |= s === G ? (1 << (17 + i)) : (1 << (11 + i)); }); return m; };
const six = (h, o) => Object.assign({ mt: 2, h, ros: P }, o || {});
const team = (h, o) => Object.assign({ mt: 9, h, ros: P, win: 0 }, o || {});
const COUCH = [P[0], P[1], G, P[3], P[4], P[5]];   // seat 1 brought a guest, on seat 2

console.log('=== a table that lost its opening host while he played on is excused, under the shared cap (Q514) ===');
try {
  // ---- [1] units ----
  {
    const g6 = (t, fin) => fin.map((s) => { const r = rec(t, 0xB1, s, 0); return { steamID: r.sid, d: r.d }; });
    const L = (t, seats) => seats.map((s) => ({ seat: s, steamID: t.ros[s] }));
    const nt = (t, seats) => ({ noted: seats.map((s) => v.pid(t.ros[s])) });
    const lost = (t, gone, noted, named) => v.hostLinkLost(g6(t, seatsOf(t).filter((s) => gone.concat(named || []).indexOf(s) < 0)), L(t, gone), nt(t, noted || gone), L(t, named || []));
    const t6 = six(0x5101), t5 = six(0x5102, { ros: P.slice(0, 5) }), t4 = six(0x5103, { ros: P.slice(0, 4) }), t3 = team(0x5104);
    T('[1] six players: four gone and noted -> lost; three -> not', lost(t6, [1, 2, 3, 4]) === true && lost(t6, [1, 2, 3]) === false);
    T('[1] five: three gone -> lost; two -> not. Four: two gone -> not', lost(t5, [1, 2, 4]) === true && lost(t5, [1, 2]) === false && lost(t4, [1, 2]) === false);
    T('[1] one of the gone without a note -> not', [1, 2, 3, 4].every((s) => lost(t6, [1, 2, 3, 4], [1, 2, 3, 4].filter((x) => x !== s)) === false));
    T('[1] the opening host among the gone -> not (Q471 reads that)', lost(t6, [0, 1, 2, 3]) === false);
    T('[1] a whole 3V3 team (3 of 6) -> not; it and one of the other team -> lost', lost(t3, [3, 4, 5]) === false && lost(t3, [2, 3, 4, 5]) === true);
    const ca = team(0x5105, { ros: [P[0], G, P[2], P[3], P[4], P[5]] }), cb = team(0x5106, { ros: COUCH });
    ca.mt = MASKED(8, ca.ros); cb.mt = MASKED(8, cb.ros);
    T('[1] a couch pair at the table: the other whole team gone is 3 of 5 accounts but 3 of 6 seats -> not', lost(ca, [3, 4, 5]) === false);
    T('[1] ... a couch main gone counts his guest: 3 of 5 accounts, 4 of 6 seats -> lost', lost(cb, [1, 3, 5]) === true);
    const cc = team(0x5107, { ros: [P[0], P[1], G, P[3], G, P[5]] }); cc.mt = MASKED(8, cc.ros);
    T('[1] ... two couch mains gone are 4 of 6 seats but 2 of 4 accounts (two lines) -> not', lost(cc, [1, 3]) === false);
    T('[1] a seat only the others name (no start of his read) counts where he left a note; without one -> not', lost(t6, [1, 2, 3], [1, 2, 3, 4], [4]) === true && lost(t6, [1, 2, 3], [1, 2, 3], [4]) === false);
    T('[1] ... a couch main named only brings his guest; the opening host named only -> not; nobody but named-only seats -> nothing to excuse', lost(cb, [3, 5], [1, 3, 5], [1]) === true
      && lost(t6, [1, 2, 3], [0, 1, 2, 3], [0]) === false && lost(t6, [], [1, 2, 3, 4], [1, 2, 3, 4]) === false);
    T('[1] ... a whole 3V3 team and one of the winners who never got in (no note) -> not', lost(t3, [3, 4, 5], [3, 4, 5], [2]) === false);
    T('[1] nothing absent / no group / no entry -> not', v.hostLinkLost([], [], {}) === false && v.hostLinkLost(null, L(t6, [1, 2, 3, 4]), nt(t6, [1, 2, 3, 4])) === false
      && v.hostLinkLost(g6(t6, [0, 5]), null, null) === false && v.hostLinkLost(g6(t6, [0, 5]), L(t6, [1, 2, 3, 4]), null) === false);
    const now = 1800000000000, gone = [1, 2, 3, 4], g = g6(t6, [0, 5]), h = (s) => v.pid(t6.ros[s]);
    const plan = (pend, leavers, skip) => v.eacExcusePlan(g, L(t6, gone), pend, leavers || {}, now, skip, null);
    const p1 = plan(nt(t6, gone));
    T('[1] plan: all four excused by hostlink, nobody capped or stayed', p1.ex.size === 4 && [...p1.ex.values()].every((e) => e.by === 'hostlink' && e.who.length === 0) && [...p1.ex.values()].map((e) => e.seat).join() === '1,2,3,4'
      && p1.capped.length === 0 && p1.stayed.length === 0, JSON.stringify([...p1.ex]));
    const p2 = plan(Object.assign(nt(t6, gone), { nd: [h(1)], nm: [h(2)] }));
    T('[1] plan: an eac-drop note reads first (note); a migrate-disband one is excused here, not stayed', p2.ex.get(h(1)).by === 'note' && p2.ex.get(h(2)).by === 'hostlink' && p2.stayed.length === 0);
    const used = {}; v.noteEacExcuse(used, h(3), now - 86400000); v.noteEacExcuse(used, h(3), now - 3600000);
    const p3 = plan(Object.assign(nt(t6, gone), { nm: [h(3)] }), used);
    T('[1] plan: two excuses of any kind in the window -> that one capped by hostlink, the others excused', p3.ex.size === 3 && !p3.ex.has(h(3)) && JSON.stringify(p3.capped) === JSON.stringify([{ h: h(3), seat: 3, by: 'hostlink' }]) && p3.stayed.length === 0);
    const p4 = plan(nt(t6, gone), {}, (x) => x === h(4));
    T('[1] plan: not his to excuse (confessed / already excused) -> left out, the others excused', p4.ex.size === 3 && !p4.ex.has(h(4)) && p4.capped.length === 0);
    const p5 = plan(Object.assign(nt(t6, [1, 2, 3]), { nm: [h(3)] }));
    const p6 = v.eacExcusePlan(g, L(t6, [1, 2, 3]), nt(t6, gone), {}, now, null, null, L(t6, [4]));
    T('[1] plan: the named-only seat is read, never excused', [...p6.ex.keys()].join() === [1, 2, 3].map(h).join() && p6.capped.length === 0);
    T('[1] plan: one note missing -> nobody by hostlink, the migrate-disband one stayed as before', p5.ex.size === 0 && JSON.stringify(p5.stayed) === JSON.stringify([{ h: h(3), seat: 3 }]));
  }

  // ---- [2] the reported shape / [3] the controls ----
  const H = 0x5141, t2 = six(H), GONE = [1, 2, 3, 4], FIN = [0, 5], N4 = { 1: 2, 2: 2, 3: 3, 4: 4 };
  const ex = threeRuns(recsOf(t2, FIN, N4)), ctl = threeRuns(recsOf(t2, FIN));
  {
    const r = ex.r3;
    T('[2] three runs exit 0, the match settles on run 3', ex.allOk && !processedHas(ex.r2, keyOf(t2)) && processedHas(r, keyOf(t2)), r.out.slice(-600));
    T('[2] all four: no exit-rate hit, one excuse listed, no points / rating / XP write (2500 stays)', excusedAll(ex, t2, GONE) && GONE.every((s) => writesFor(r, 6, P[s]).length === 0 && writesFor(r, 5, P[s]).length === 0), leaverLines(r));
    T('[2] logged one by one, no conviction or fine line', GONE.every((s) => EXC(s).test(r.out)) && !/in roster, no record/.test(r.out) && !/leaver LP /.test(r.out), leaverLines(r));
    T('[2] summary rows: Q514 4 / 0, Q471 and O886 untouched', sum514(r) === '[4,0]' && sum471(r) === '[0,0,0]' && sum886(r) === '[0,0,0]', sum514(r) + sum471(r) + sum886(r));
    T('[2] the finishers\' points, rating and XP writes are the control\'s byte for byte', sameWrites(r, ctl.r3, [P[0], P[5]]) && pointsWritesFor(r, P[0]).length >= 1, JSON.stringify(pointsWritesFor(r, P[0])) + ' vs ' + JSON.stringify(pointsWritesFor(ctl.r3, P[0])));
    const part = threeRuns(recsOf(t2, FIN, { 1: 2, 2: 2, 3: 3 }));
    T('[3] control (no note): all four convicted, 100 points each (2500 -> 2400), the row 0 / 0', convictedAll(ctl, t2, GONE) && finedAll(ctl, t2, GONE) && sum514(ctl.r3) === '[0,0]' && !/Q514/.test(ctl.r3.out), leaverLines(ctl.r3));
    T('[3] three notes of four (one closed the game): all four convicted, every write the control\'s byte for byte', convictedAll(part, t2, GONE) && sameWrites(part.r3, ctl.r3, P) && sum514(part.r3) === '[0,0]', leaverLines(part.r3));
  }

  // ---- [4] other table sizes ----
  {
    const t5 = six(0x5151, { ros: P.slice(0, 5) }), t5b = six(0x5152, { ros: P.slice(0, 5) }), t4 = six(0x5153, { ros: P.slice(0, 4) });
    T('[4] five players, three gone: excused', excusedAll(threeRuns(recsOf(t5, [0, 3], { 1: 2, 2: 2, 4: 2 })), t5, [1, 2, 4]));
    const b = threeRuns(recsOf(t5b, [0, 3, 4], { 1: 2, 2: 2 }));
    T('[4] five players, two gone: convicted', convictedAll(b, t5b, [1, 2]) && finedAll(b, t5b, [1, 2]) && sum514(b.r3) === '[0,0]');
    const c = threeRuns(recsOf(t4, [0, 3], { 1: 2, 2: 2 }));
    T('[4] four players, two gone: convicted', convictedAll(c, t4, [1, 2]) && finedAll(c, t4, [1, 2]));
    const one = six(0x5154), d = threeRuns(recsOf(one, [0, 1, 2, 3, 5], { 4: 2 }));
    T('[4] six players, one cable pulled: convicted, note or no note', convictedAll(d, one, [4]) && finedAll(d, one, [4]));
  }

  // ---- [5] a whole 3V3 team ----
  const TA = team(0x5161), TC = team(0x5162, { ros: [P[0], G, P[2], P[3], P[4], P[5]] }); TC.mt = MASKED(8, TC.ros);
  {
    const a = threeRuns(recsOf(TA, [0, 1, 2], { 3: 2, 4: 2, 5: 2 })), a0 = threeRuns(recsOf(TA, [0, 1, 2]));
    T('[5] ranked 3V3, the losing team pulls its cables together (3 of 6, all noted): all three convicted and fined', convictedAll(a, TA, [3, 4, 5]) && finedAll(a, TA, [3, 4, 5]), leaverLines(a.r3));
    T('[5] ... every write is the no-note control\'s byte for byte (the winners keep their win)', sameWrites(a.r3, a0.r3, P) && pointsWritesFor(a.r3, P[0]).length === 1 && /score=25[0-9][0-9]/.test(pointsWritesFor(a.r3, P[0])[0]), JSON.stringify(pointsWritesFor(a.r3, P[0])));
    const c = threeRuns(recsOf(TC, [0, 2], { 3: 2, 4: 2, 5: 2 }));
    T('[5] the same with a couch pair in the other team (3 of 5 accounts, 3 of 6 seats): convicted and fined', convictedAll(c, TC, [3, 4, 5]) && finedAll(c, TC, [3, 4, 5]), leaverLines(c.r3));
  }

  // ---- [6] 3V3, four gone ----
  {
    const a = team(0x5171), n = { 1: 2, 2: 2, 3: 2, 4: 2 };
    const r = threeRuns(recsOf(a, [0, 5], n)), c = threeRuns(recsOf(a, [0, 5]));
    T('[6] one left in each team: the four excused', excusedAll(r, a, [1, 2, 3, 4]), leaverLines(r.r3));
    T('[6] ... the two finishers\' points, XP and rating writes and their stored ratings are the control\'s byte for byte', sameWrites(r.r3, c.r3, [P[0], P[5]]) && sameSkill(r.r3, c.r3, [P[0], P[5]]) && [P[0], P[5]].every((s) => pointsWritesFor(r.r3, s).length === 1), JSON.stringify([P[0], P[5]].map((s) => [pointsWritesFor(r.r3, s), pointsWritesFor(c.r3, s)])));
    T('[6] ... an excused loser stands in for the winner\'s hidden rating as the control\'s convicted one does (Q167), his own ranked rating never takes the loss', /leaver-ghost/.test(r.r3.out) && !/leaver-ranked/.test(r.r3.out) && ratingOf(r.r3, P[4]) === 'none'
      && /leaver-ghost/.test(c.r3.out) && c.r3.out.split('leaver-ranked').length === 3 && ratingOf(c.r3, P[4]) !== 'none', leaverLines(r.r3));
    const b = team(0x5172), m = { 1: 2, 3: 2, 4: 2, 5: 2 };
    const q = threeRuns(recsOf(b, [0, 2], m)), qc = threeRuns(recsOf(b, [0, 2]));
    const score = (x, sid) => { const w = pointsWritesFor(x, sid).map((y) => (/score=([0-9]+)/.exec(y) || [])[1] | 0); return w.length ? w[w.length - 1] : 2500; };
    T('[6] the losing team all gone, one of the winners too: the four excused', excusedAll(q, b, [1, 3, 4, 5]), leaverLines(q.r3));
    T('[6] ... they still lost: the two finishers take their win (more than 2500), points, XP, rating writes and stored ratings the control\'s byte for byte', score(q.r3, P[0]) > 2500 && score(q.r3, P[2]) > 2500 && writesFor(q.r3, 5, P[0]).length >= 1
      && sameWrites(q.r3, qc.r3, [P[0], P[2]]) && sameSkill(q.r3, qc.r3, [P[0], P[2]]) && !/no-loser/.test(q.r3.out), [score(q.r3, P[0]), score(q.r3, P[2]), score(qc.r3, P[0]), score(qc.r3, P[2])].join());
    T('[6] ... nothing of the four\'s own moves: no points, XP or rating write, no stored rating', [1, 3, 4, 5].every((s) => [5, 6, 7].every((id) => writesFor(q.r3, id, P[s]).length === 0) && ratingOf(q.r3, P[s]) === 'none') && !/leaver-ranked/.test(q.r3.out));
  }

  // ---- [7] a couch pair among the gone ----
  {
    const t = team(0x5181, { ros: COUCH }); t.mt = MASKED(8, t.ros);
    const a = threeRuns(recsOf(t, [0, 4], { 1: 2, 3: 2, 5: 2 }));
    T('[7] 3V3, a couch main and two others gone (3 of 5 accounts, 4 of 6 seats): excused', excusedAll(a, t, [1, 3, 5]) && sum514(a.r3) === '[3,0]', leaverLines(a.r3));
  }

  // ---- [8] the host among the absent ----
  {
    const t = six(0x5191), a = threeRuns(recsOf(t, [4, 5], { 1: 2, 2: 4, 3: 2, 0: 2 }));
    T('[8] the opening host gone too: not this rule -- the migrate-disband note excuses its writer (Q471), the host and the host-left ones convicted as before',
      a.allOk && leavesOf(a.r3, P[2]) === 0 && edOf(a.r3, P[2]) === 1 && convictedAll(a, t, [0, 1, 3]) && sum514(a.r3) === '[0,0]' && sum471(a.r3) === '[1,0,0]', leaverLines(a.r3));
  }

  // ---- [9] the cap ----
  const nowS = Math.floor(Date.now() / 1000), day = 86400;
  const withEd = (list) => ({ LEAVERS_FILE: { [v.pid(P[1])]: { leaves: 0, lastMatch: '', ed: list } } });
  const tCap = six(0x51a1);
  {
    const a = threeRuns(recsOf(tCap, FIN, N4), { files: withEd([nowS - 2 * day, nowS - day]) });
    T('[9] two excuses inside 7 days (any kind): the third is convicted and fined, the other three excused', a.allOk && leavesOf(a.r3, P[1]) === 1 && finedAll(a, tCap, [1]) && edOf(a.r3, P[1]) === 2 && excusedAll(a, tCap, [2, 3, 4]), leaverLines(a.r3));
    T('[9] ... logged and counted (3 / 1), the O886 row untouched', CAPPED.test(a.r3.out) && sum514(a.r3) === '[3,1]' && sum886(a.r3) === '[0,0,0]', sum514(a.r3));
    const t = six(0x51a2), b = threeRuns(recsOf(t, FIN, N4), { files: withEd([nowS - 9 * day, nowS - 8 * day]) });
    T('[9] both older than the window: excused again', excusedAll(b, t, GONE));
  }

  // ---- [10] confessions ----
  {
    const t = six(0x51b1), a = threeRuns(recsOf(t, FIN, N4, [confess(t, 4)]));
    T('[10] one of the four confessed a quit and left a note too: his confession counts once, no excuse; the other three excused', a.allOk && leavesOf(a.r3, P[4]) === 1 && edOf(a.r3, P[4]) === 0 && excusedAll(a, t, [1, 2, 3]) && sum514(a.r3) === '[3,0]', leaverLines(a.r3));
    const u = six(0x51b2), b = threeRuns(recsOf(u, FIN, { 1: 2, 2: 2, 3: 2 }, [confess(u, 4)]));
    T('[10] ... confessed without a note: the other three convicted as before', convictedAll(b, u, [1, 2, 3]) && leavesOf(b.r3, P[4]) === 1 && sum514(b.r3) === '[0,0]', leaverLines(b.r3));
  }

  // ---- [11] where the notes are read ----
  {
    const t = six(0x51c1), a = threeRuns(recsOf(t, FIN, N4), { recs2: recsOf(t, FIN) });
    T('[11] the note rows overwritten before the settle: still excused (kept on the starts entry)', excusedAll(a, t, GONE) && (startsOf(a.r1, keyOf(t)).noted || []).length === 4, leaverLines(a.r3));
    const u = six(0x51c2), out = rec(u, 0xBD, 4, 2); out.sid = X;
    const b = threeRuns(recsOf(u, FIN, { 1: 2, 2: 2, 3: 2 }, [out]));
    T('[11] an outsider\'s note in the fourth\'s name does not count: all four convicted', convictedAll(b, u, GONE) && leavesOf(b.r3, X) === 0, leaverLines(b.r3));
    const w = six(0x51c3), wn = recsOf(w, FIN, { 1: 2, 2: 2, 3: 2 });
    const c = threeRuns(wn), late = runCron(boardsWith(recsOf(w, FIN, N4)), advance(c.r3.state, FLOOR));
    T('[11] the fourth\'s note landing after the settle changes nothing: the four convictions stand, once each', c.allOk && late.code === 0 && GONE.every((s) => leavesOf(late, P[s]) === 1 && edOf(late, P[s]) === 0));
    const y = six(0x51c4), d = threeRuns(recsOf(y, FIN, { 1: 2, 2: 2, 3: 2 }), { recs3: recsOf(y, FIN, N4) });
    T('[11] ... landing before it (the last run of the wait): all four excused', excusedAll(d, y, GONE), leaverLines(d.r3));
  }

  // ---- [12] the other kinds of note ----
  {
    const t = six(0x51d1), a = threeRuns(recsOf(t, FIN, { 1: 9, 2: 4, 3: 4, 4: 2 }));
    T('[12] an eac-drop note among the four reads first (O886 row 0 / 1 / 0), the other three by this rule, no migrate-disband one stayed',
      excusedAll(a, t, GONE) && sum886(a.r3) === '[0,1,0]' && sum514(a.r3) === '[3,0]' && sum471(a.r3) === '[0,0,0]', sum886(a.r3) + sum514(a.r3) + sum471(a.r3));
  }

  // ---- [13] quick ----
  {
    const t = six(0x51e1, { mt: 1 }), a = threeRuns(recsOf(t, FIN, N4)), c = threeRuns(recsOf(t, FIN));
    T('[13] quick: excused, no exit-rate hit (the control: one each)', excusedAll(a, t, GONE) && convictedAll(c, t, GONE) && sameWrites(a.r3, c.r3, [P[0], P[5]]));
  }

  // ---- [15] one of the four without a start record ----
  const t15 = six(0x5201), TP = team(0x5203), noStart = (recs, seat) => recs.filter((x) => !(x.d[0] === 0xB2 && x.d[5] === seat));
  {
    const a = threeRuns(noStart(recsOf(t15, FIN, N4), 4)), c = threeRuns(noStart(recsOf(t15, FIN), 4));
    T('[15] all four left a note, the start record of one never landed: the other three excused (4 seats gone in the log), he is no leaver (Q69) and spends no excuse', excusedAll(a, t15, [1, 2, 3]) && /played on; 4 seats gone/.test(a.r3.out)
      && leavesOf(a.r3, P[4]) === 0 && edOf(a.r3, P[4]) === 0 && sum514(a.r3) === '[3,0]' && /seat 4 = [^\n]*not a leaver \(Q69\)/.test(a.r3.out), leaverLines(a.r3));
    T('[15] ... the finishers\' writes are the control\'s byte for byte', convictedAll(c, t15, [1, 2, 3]) && sameWrites(a.r3, c.r3, [P[0], P[5]]) && sameSkill(a.r3, c.r3, [P[0], P[5]]));
    const u = six(0x5202), b = threeRuns(noStart(recsOf(u, FIN, { 1: 2, 2: 2, 3: 2 }), 4));
    T('[15] he left no note either (he never got into the match, or closed the game): the other three convicted and fined', convictedAll(b, u, [1, 2, 3]) && finedAll(b, u, [1, 2, 3]) && sum514(b.r3) === '[0,0]', leaverLines(b.r3));
    const d = threeRuns(noStart(recsOf(TP, [0, 1], { 3: 2, 4: 2, 5: 2 }), 2));
    T('[15] a 3V3 team pulls its cables, one of the winners never got in: the three convicted and fined', convictedAll(d, TP, [3, 4, 5]) && finedAll(d, TP, [3, 4, 5]) && sum514(d.r3) === '[0,0]', leaverLines(d.r3));
  }

  // ---- [16] a 3V3 that had turned into a brawl ----
  {
    const t = team(0x5211, { sc: [9000, 100, 5000, 200, 7000, 3000] }), gone = [1, 3, 4, 5];   // seat 3 gone when it turned; ranks by money from there
    const turn = (recs) => recs.map((q) => {
      if (q.d[0] !== 0xB1) return q;
      const d = q.d.slice(); d[6] = 1 + t.sc.filter((x) => x > t.sc[d[5]]).length; d[7] = (6 << 1) | (d[6] === 1 ? 1 : 0);
      return { sid: q.sid, d: d.concat([(0xD8 | (1 << 8) | (6 << 16)) | 0, 0x03020100, 0x00000201, (v.TD_MAGIC | (v.TD_VER << 8) | (v.TD_LEN << 16)) | 0, 2, 1 << 3, 0, 0]) };
    });
    const a = threeRuns(turn(recsOf(t, [0, 2], { 1: 2, 3: 2, 4: 2, 5: 2 }))), c = threeRuns(turn(recsOf(t, [0, 2])));
    T('[16] turned into a brawl, then the table lost its host: the four excused, the two finishers\' writes the control\'s byte for byte (their team floor stands)', excusedAll(a, t, gone) && convictedAll(c, t, gone) && /turned into a brawl/.test(a.r3.out)
      && !/no team floor/.test(a.r3.out) && sameWrites(a.r3, c.r3, [P[0], P[2]]) && pointsWritesFor(a.r3, P[2]).length === 1, JSON.stringify([pointsWritesFor(a.r3, P[2]), pointsWritesFor(c.r3, P[2])]));
  }

  // ---- [14] wiring pins + mutants ----
  {
    const main = SRC.slice(SRC.indexOf('async function main() {'));
    T('[14] through the O886 branch (one spend, the t2ex join), never a branch of its own', SRC.split('noteEacExcuse(').length === 3 && SRC.split('for (const h of edPlan.ex.keys()) t2ex.add(h);').length === 2 && SRC.split('hostLinkLost(').length === 3);
    T('[14] one plan per settle', main.split('eacExcusePlan(').length === 2);
    const c5 = () => recsOf(TC, [0, 2], { 3: 2, 4: 2, 5: 2 }), tH = six(0x5192), t5 = six(0x51f1, { ros: P.slice(0, 5) }), tg = team(0x51f2, { ros: COUCH }); tg.mt = MASKED(8, tg.ros);
    const tL = team(0x51f3), nL = { 1: 2, 3: 2, 4: 2, 5: 2 }, cL = threeRuns(recsOf(tL, [0, 2]));   // the losing team all gone, and its control
    const MT = [
      ['[14a] the host played on', 'if (abs.some((x) => (x.seat | 0) === 0)) return false;', '',
        () => recsOf(tH, [4, 5], { 0: 2, 1: 2, 2: 2, 3: 2 }), (m) => leavesOf(m.r3, P[1]) === 0, 'a table whose host left is excused by this rule'],
      ['[14b] every one a note', 'if (!abs.every((x) => noted.indexOf', 'if (!abs.some((x) => noted.indexOf',
        () => recsOf(t2, FIN, { 1: 2, 2: 2, 3: 3 }), (m) => leavesOf(m.r3, P[4]) === 0, 'one note vouches for the table'],
      ['[14c] by seats', ' && seats * 2 > pc;', ';', c5, (m) => leavesOf(m.r3, P[3]) === 0, 'a whole 3V3 team against a couch pair is excused'],
      ['[14d] a strict majority of seats and accounts', 'return abs.length * 2 > accountSeatsOf(mt, pc) && seats * 2 > pc;', 'return abs.length * 2 >= accountSeatsOf(mt, pc) && seats * 2 >= pc;',
        () => recsOf(TA, [0, 1, 2], { 3: 2, 4: 2, 5: 2 }), (m) => leavesOf(m.r3, P[3]) === 0, 'a whole 3V3 team is excused'],
      ['[14e] a majority at all', 'return abs.length * 2 > accountSeatsOf(mt, pc) && seats * 2 > pc;', 'return true;',
        () => recsOf(t5, [0, 3, 4], { 1: 2, 2: 2 }), (m) => leavesOf(m.r3, P[1]) === 0, 'two of five are excused'],
      ['[14f] the guest with his main', '(guestSeatOfMain(mt, x.seat) >= 0 ? 2 : 1)', '1',
        () => recsOf(tg, [0, 4], { 1: 2, 3: 2, 5: 2 }), (m) => leavesOf(m.r3, P[1]) === 1, 'a couch main counts one seat'],
      ['[14g] the shared cap', "if (eacExcuseUsed(leavers, h, now) >= EAC_EXCUSE.CAP) capped.push({ h, seat: x.seat | 0, by: 'hostlink' });", "if (false) capped.push({ h, seat: x.seat | 0, by: 'hostlink' });",
        () => recsOf(tCap, FIN, N4), (m) => leavesOf(m.r3, P[1]) === 0, 'the third in 7 days is excused', withEd([nowS - 2 * day, nowS - day])],
      ['[14h] the run counter', "(edX.by === 'hostlink' ? 'hostLinkExcused' : 'eacExcusedNote')", "'eacExcusedNote'",
        () => recsOf(t2, FIN, N4), (m) => sum514(m.r3) !== '[4,0]' || sum886(m.r3) !== '[0,0,0]', 'counted as anti-cheat excuses'],
      ['[14k] a named-only seat with a note counts', 'const abs = leavers0.concat(namedOnly || []), noted', 'const abs = leavers0, noted',
        () => noStart(recsOf(t15, FIN, N4), 4), (m) => leavesOf(m.r3, P[1]) === 1, 'three of the four are convicted when the fourth has no start record'],
      ['[14l] ... only with a note', 'if (!abs.every((x) => noted.indexOf', 'if (!leavers0.every((x) => noted.indexOf',
        () => noStart(recsOf(TP, [0, 1], { 3: 2, 4: 2, 5: 2 }), 2), (m) => leavesOf(m.r3, P[3]) === 0, 'a pulled 3V3 team is excused when an opponent never got in'],
      ['[14m] the excused side still lost (Q136)', 'leavers0.filter(countsLost).map((x) => x.seat)) : null;', 'leavers0.filter((x) => !t2ex.has(pid(String(x.steamID)))).map((x) => x.seat)) : null;',
        () => recsOf(tL, [0, 2], nL), (m) => pointsWritesFor(m.r3, P[0]).length === 0, 'the finishers win nothing when the losing team is all excused'],
      ['[14n] ... and is rated against (Q167)', '=== 1 - winTeam && countsLost(x)) ghostLoss.push(x);', '=== 1 - winTeam && !t2ex.has(pid(String(x.steamID)))) ghostLoss.push(x);',
        () => recsOf(tL, [0, 2], nL), (m) => m.r3.out.indexOf('leaver-ghost') < 0 && !sameSkill(m.r3, cL.r3, [P[0], P[2]]), 'the finishers\' ratings are not the control\'s'],
      ['[14o] ... while his own rating stays', 'if (gIds.has(o.id) && !hostLost.has(pid(String(o.id)))) ghostRanked.push(o);', 'if (gIds.has(o.id)) ghostRanked.push(o);',
        () => recsOf(tL, [0, 2], nL), (m) => /leaver-ranked/.test(m.r3.out) && ratingOf(m.r3, P[4]) !== 'none', 'an excused loser\'s ranked rating takes the loss'],
      ['[14i] stayed cleared', '    stayed.length = 0;\n', '',
        null, null, 'a migrate-disband note excused here is also listed as stayed'],
    ];
    for (const [tag, from, to, recs, red, what, files] of MT) {
      const s = mutant(from, to, tag);
      if (!s) continue;
      if (!recs) {
        const m = require(s), h = (i) => v.pid(P[i]), g = [0, 5].map((i) => { const r = rec(t2, 0xB1, i, 0); return { steamID: r.sid, d: r.d }; });
        T(tag + ' mutant (' + what + '): the unit in [1] goes red', m.eacExcusePlan(g, GONE.map((i) => ({ seat: i, steamID: P[i] })), { noted: GONE.map(h), nm: [h(2)] }, {}, Date.now(), null, null).stayed.length === 1);
        continue;
      }
      const m = threeRuns(recs(), { script: s, files });
      T(tag + ' mutant (' + what + '): the case above goes red', m.allOk && !!red(m), leaverLines(m.r3) + ' ' + sum514(m.r3) + ' ' + m.r3.out.slice(-200));
    }
    const off = mutant('  if (hostLinkLost(g, leavers0, pend, namedOnly)) {', '  if (false) {', '[14j]');
    if (off) {
      const m = threeRuns(recsOf(t2, FIN, { 1: 2, 2: 2, 3: 3, 4: 2 }), { script: off });
      T('[14j] the rule off (the job before Q514): the noted table settles byte for byte as the control -- all four convicted', convictedAll(m, t2, GONE) && sameWrites(m.r3, ctl.r3, P));
    }
  }
} finally {
  for (const f of mutants) { try { fs.unlinkSync(f); } catch (e) {} }
}
console.log(failN ? '=== FAIL -- ' + failN + ' fail (host-drop-excuse) ===' : '=== PASS -- 0 fail (host-drop-excuse) ===');
process.exit(failN ? 1 : 0);
