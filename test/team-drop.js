'use strict';
// O1094 (companion KNIFE_O1094; the user's calls of 2026-11-26 / 11-27): a matchmade 2V2 / 3V3 that turned into a brawl
//   when a random teammate dropped. The client keeps the team code and says so on every settle record: a tail block
//   [0xEB | ver << 8 | 4 << 16, from, mask | extra << 6, absLo, absHi] (before the 0xE5 signature block), and the rank field
//   becomes the writer's own place by money. Before this change such records read as team claims: three players of a 2V2
//   whose fourth left, placed 1 / 2 / 3, are two claims for one team and one for the other -- the honest third was struck
//   as a lone dissenter and the match never settled ([10a] is that reading, as the mutant).
// End-to-end over the REAL validate.js main() against an offline stateful board stub (the harness of test/eac-excuse.js),
//   plus units on the exported helpers.
//   [1] units: the block reader (walk, version, cut short, ranges), what the other tail readers make of a record that
//       carries it (nothing), the verdict (one account one voice, a strict majority, two at least), the stamp, and
//       team2WinTeamOf under it (T2_CONV / a refusal / an abstention)
//   [2] ranked 2V2, seat 1 gone for good, the three left placed 1 / 2 / 3: settled by place inside +30 / -10, the other
//       team on its team win, nobody struck or flagged, no rating write, the leaver fined as ever, the win records
//   [3] old records settle as they did: no block (a build before this) = a block that says "did not turn" (byte for byte)
//   [4] one of three says "turned": no majority -- read as a team match, his rank no claim, nobody struck
//   [5] ranked 3V3, seats of both teams gone: no team floor, everybody by place
//   [6] the other team's player placed last in his promotion band: promoted like a team win
//   [7] quick 2V2: no points, no rating, XP and the win records as [2]
//   [8] the teammate gone for two levels who came back (TEAM_ABS_SHIELD): off = the bytes of today; on = the loser who
//       stayed is shielded, nothing of the returned player's own moves; one level = no shield
//   [9] the team that lost a player not accounted for (its seats named by the others only): by place, no floor
//   [11] one more level was played (the turn came on the round that would have ended the match), the records carry a
//        seventh level: settled as [2], XP in full
//   [12] a team-gamble refusal (rank 0) inside a turned 3V3: a refusal as ever -- the refuser struck (a first strike:
//        free), the match unsettled, nobody else flagged; units: the accusation pass and the lanes' rank copies under the
//        verdict (what they read a turned match as)
//   [14] O1276 (TEAM_BACK_CAP; the user 12-11 through FU6): a player who came back into a turned match (in the majority
//        mask, a finished record of his own) settles by place the window's first TEAM_BACK_N times (1 or 2) and is listed (leavers
//        rb); the next inside the window settles on his team's loss (the series in the band); a Q447 grace spends it (one-way, the
//        default; 'two' = each spends the other); off = every write and the list byte for byte as before; mutants m1-m7
//   [15] TEAM_DROP_NO_ENTRY: a seat gone when the match turned with no start or result of his own for it (his exit record does
//        not count: left at the character select = never entered) -- the match moves no rating and no points for anybody, XP as
//        ever, his own leave fined as ever; every other turned match byte for byte as off; mutants n1-n5. O1247 review: a seat of
//        team 1; a couch pair (the guest seat alone gone = entered with his main; the pair gone with nothing written = never
//        entered); seen agreeing earlier (record rotated off) = entered; logged once, its own summary row, no Q149 / Q136 line;
//        Q161 does not count a turned match; mutants r1-r4, r9
//   [10] mutants: each rule taken out turns a check above red
// State isolation is structural (every *_FILE var scanned and redirected, cwd = temp dir), like test/strict-gate.js.
const { spawnSync } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const SCRUB = ['TEAM_ABS_SHIELD', 'TEAM_ABS_MIN', 'EAC_EXCUSE_CAP', 'EAC_EXCUSE_WINDOW_MS', 'EAC_EXCUSE_FINE', 'PT_MODE', 'STRICT_BOARDS', 'APPLY_MMR', 'LEAVE_CONFIRM_MS', 'ABSENT_GRACE_MS', 'STARTS_MATURITY_MS', 'GITHUB_STEP_SUMMARY', 'T2LD_HOLD_LONE', 'CATCH_UP'];
for (const k of SCRUB) delete process.env[k];
process.env.STATE_SALT = 's';   // same salt as the child runs below, so v.pid() addresses their state rows
const v = require(path.join(__dirname, '..', 'validate.js'));
const MSIG = require(path.join(__dirname, '..', 'match-sig.js'));

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const J = JSON.stringify;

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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'team-drop-'));
  try {
    const stub = path.join(dir, 'stub.js'); fs.writeFileSync(stub, STUB);
    const fxPath = path.join(dir, 'fx.json');
    fs.writeFileSync(fxPath, JSON.stringify({ boards: boards.map(b => ({ id: b.id, name: b.name, entries: (b.entries || []).map(e => ({ steamID: e.steamID, score: e.score | 0, detailData: hexLE(e.details || []) })) })) }));
    const logPath = path.join(dir, 'post.log'); fs.writeFileSync(logPath, '');
    const sumPath = path.join(dir, 'summary.md'); fs.writeFileSync(sumPath, '');
    const stateEnv = {};
    for (const k of FILE_VARS) stateEnv[k] = path.join(dir, k.toLowerCase() + '.json');
    for (const k of Object.keys(files || {})) fs.writeFileSync(stateEnv[k], (files[k] && files[k].RAW != null) ? String(files[k].RAW) : JSON.stringify(files[k]));   // { RAW: text }: a file that does not parse ([14])
    const base = Object.assign({}, process.env);
    for (const k of SCRUB) delete base[k];
    const e = Object.assign(base, {
      STEAM_PUBLISHER_KEY: 'k', APPID: '1', LB_PREFIX: 'shard_', RANKED_LB: 'rating', LP_LB: 'points', XP_LB: 'progress', STATE_SALT: 's',
      STUB_FIXTURE: fxPath, STUB_LOG: logPath, GITHUB_STEP_SUMMARY: sumPath, CONCURRENCY: '1', STRICT_BOARDS: '0',
      SEASON_NOW: '2026-10-01T00:00:00Z',   // the season clock pinned (the preseason: no placement matches)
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
const leavesOf = (r, sid) => (((r.state.LEAVERS_FILE || {})[v.pid(sid)]) || {}).leaves | 0;
const sigOf = (r, sid) => (((r.state.SIGNALS_FILE || {}).players || {})[v.pid(sid)]) || {};
const strikesOf = (r, sid) => (((r.state.SIGNALS_FILE || {}).t2ld || {})[v.pid(sid)] || []).length;
const writesFor = (r, boardId, sid) => posts(r, boardId).filter(p => new RegExp('steamid=' + sid + '(&|$)').test(p.body)).map(p => noKey(p.body));
const scoreOf = (w) => { const m = /(?:^|&)score=(-?[0-9]+)/.exec(w || ''); return m ? Number(m[1]) : null; };
// the points a run left an account with (its last points write), or null when it wrote none
const ptsOf = (r, sid) => { const w = writesFor(r, 7, sid); return w.length ? scoreOf(w[w.length - 1]) : null; };
// the run summary's O1094 row: [keys read as turned, keys split, settled as a brawl, of those without the floor, under the absence shield]
const sumRow = (r) => { const m = /\| 2V2 \/ 3V3 keys of this run read as turned into a brawl [^|]*\| ([0-9]+) \/ ([0-9]+) \/ ([0-9]+) \/ ([0-9]+) \/ ([0-9]+) \|/.exec(r.summary || ''); return m ? m.slice(1).map(Number) : null; };
// the summary row of TEAM_DROP_NO_ENTRY: turned keys settled without a rating move (a seat that never entered)
const noEntryRow = (r) => { const m = /\| 2V2 \/ 3V3 keys of this run turned with a seat that never entered, settled without a rating move [^|]*\| ([0-9]+) \|/.exec(r.summary || ''); return m ? Number(m[1]) : null; };
const xpStateOf = (r, sid) => ((r.state.XP_FILE || {})[v.pid(sid)]) || {};
const wl = (r, sid) => [xpStateOf(r, sid).cw | 0, xpStateOf(r, sid).cl | 0];

const A = '76561198000000001', B = '76561198000000002', C = '76561198000000003', D = '76561198000000004', E = '76561198000000005', F = '76561198000000006';
const sidPair = (sid) => { const b = BigInt(sid); return [Number(b & 0xFFFFFFFFn) | 0, Number((b >> 32n) & 0xFFFFFFFFn) | 0]; };
// a record (result-reporter wire form): magic, ver, mt, hash, seed, seat, rank, (levels << 1) | win, pc, dur, scores, disp, roster, [tail]
function rec(magic, mt, hash, seat, ros, o) {
  o = o || {};
  const zero = magic !== 0xB1, pc = ros.length, sc = o.scores || [];
  const d = [magic, 3, mt, hash | 0, 1234, seat, zero ? 0 : (o.rank | 0), zero ? 0 : (((o.levels || 6) << 1) | (o.win ? 1 : 0)), pc, zero ? 0 : 720];
  for (let i = 0; i < pc; i++) d.push(zero ? 0 : (sc[i] | 0));
  d.push(o.disp | 0);
  for (const s of ros) { const p = sidPair(s); d.push(p[0], p[1]); }
  return d.concat(o.tail || []);
}
const CHARS = (pc) => [(0xD8 | (1 << 8) | (pc << 16)) | 0].concat(pc > 4 ? [0x03020100, 0x00000201] : [0x03020100]);   // the 5.4a char block
// the O1094 block; abs = { seat: [levels] }
const TD = (from, mask, o) => {
  o = o || {};
  let lo = 0, hi = 0;
  for (const s of Object.keys(o.abs || {})) for (const L of o.abs[s]) { if ((s | 0) < 3) lo |= 1 << (9 * (s | 0) + L); else hi |= 1 << (9 * ((s | 0) - 3) + L); }
  return [(v.TD_MAGIC | ((o.ver == null ? v.TD_VER : o.ver) << 8) | ((o.len == null ? v.TD_LEN : o.len) << 16)) | 0, from | 0, (mask | 0) | ((o.extra ? 1 : 0) << 6), lo | 0, hi | 0];
};
const settle = (mt, hash, seat, ros, o) => ({ sid: ros[seat], d: rec(0xB1, mt, hash, seat, ros, o) });
const startRec = (mt, hash, seat, ros) => ({ sid: ros[seat], d: rec(0xB2, mt, hash, seat, ros) });
const keyOf = (mt, hash) => (hash | 0) + '_1234_' + mt;
function boardsWith(recs, pts) {   // recs: [{ sid, d }] spread over distinct shard rows (one account = one entry per shard); pts: { sid: points } (default 2500 each)
  const boards = [];
  for (let i = 0; i < 50; i++) boards.push({ id: 1000 + i, name: 'shard_' + i, entries: [] });
  const used = {};
  for (const r of recs) { const k = r.sid; used[k] = used[k] || 0; boards[used[k]++].entries.push({ steamID: r.sid, score: 1, details: r.d }); }
  boards.push({ id: 5, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] },
    { id: 7, name: 'points', entries: [A, B, C, D, E, F].map(s => ({ steamID: s, score: (pts && pts[s] != null) ? pts[s] : 2500 })) }, { id: 8, name: 'cp_bank', entries: [] });
  return boards;
}
const FLOOR = v.SANITY.MIN_START_AGE_MS;
// run 1 (first sighting, deferred by the start floor), run 2 one floor later (an absent seat is waited for), run 3 past the
//   leave confirmation: the group settles
function threeRuns(recs, o) {
  o = o || {};
  const r1 = runCron(boardsWith(recs, o.pts), o.files, o.env, o.script);
  const r2 = runCron(boardsWith(recs, o.pts), advance(r1.state, FLOOR + 1000), o.env, o.script);
  const r3 = runCron(boardsWith(recs, o.pts), advance(r2.state, v.LEAVE_CONFIRM_MS), o.env, o.script);
  return { r1, r2, r3, allOk: r1.code === 0 && r2.code === 0 && r3.code === 0 };
}
const mutants = [];
const mutant = (pairs, tag) => {
  let s = SRC;
  for (const [from, to] of pairs) { if (s.split(from).length !== 2) { bad(tag + ' mutant: anchor not found exactly once (' + from.slice(0, 70) + ')'); return null; } s = s.replace(from, to); }
  const script = path.join(__dirname, '..', '.mutant-team-drop-' + process.pid + '-' + tag.replace(/[^a-z0-9]/gi, '') + '.js');
  fs.writeFileSync(script, s);
  mutants.push(script);
  return script;
};

const ROS = [A, B, C, D], ROS6 = [A, B, C, D, E, F];
// the standard turned table: a ranked 2V2 (teams A B / C D), B (seat 1) gone for good from round 3 on (he wrote his start,
//   nothing else); A, C and D played it out as a brawl and are placed 1 / 2 / 3 by money -- seat 0 "team A won", seat 2
//   "team B won", seat 3 "team B lost" under the old reading of the rank field
const SC = [9000, 100, 7000, 5000];
const TURN = () => CHARS(4).concat(TD(3, 2, { abs: { 1: [3, 4, 5, 6] } }));
const turnedTable = (mt, h, o) => {
  o = o || {};
  const tail = o.tail || TURN, sc = o.scores || SC, up = o.rankUp | 0;   // rankUp: the leaver holds more money than all three (their places among the four move down one)
  return [settle(mt, h, 0, ROS, { rank: 1 + up, win: 1, scores: sc, tail: tail(0) }), settle(mt, h, 2, ROS, { rank: 2 + up, win: 1, scores: sc, tail: tail(2) }),
    settle(mt, h, 3, ROS, { rank: (o.rank3 == null ? 3 + up : o.rank3), win: 1, scores: sc, tail: tail(3) })]
    .concat(o.noStarts ? [] : [startRec(mt, h, 0, ROS), startRec(mt, h, 2, ROS), startRec(mt, h, 3, ROS)], (o.noStarts || o.noStartB) ? [] : [startRec(mt, h, 1, ROS)]);
};
const STRUCK = /team2 (lone|team) dissent /, FLAGGED = /sanity-flagged|inconsistent\/invalid|rank-conflict/;

console.log('=== a 2V2 / 3V3 that turned into a brawl when a random teammate dropped (O1094) ===');
try {
  // ---- [1] units ----
  {
    T('[1] constants: block 0xEB v1 len 4; team2WinTeamOf\'s "agreed, no team" is no team index', v.TD_MAGIC === 0xEB && v.TD_VER === 1 && v.TD_LEN === 4 && v.T2_CONV !== 0 && v.T2_CONV !== 1 && v.T2_CONV != null);
    const R = (seat, tail, o) => ({ steamID: (o && o.sid) || ROS[seat], d: rec(0xB1, (o && o.mt) || 6, 1, seat, (o && o.ros) || ROS, Object.assign({ rank: 1, scores: SC, tail }, o)) });
    const blk = (tail, o) => v.teamDropBlockOf(R(0, tail, o));
    T('[1] reader: right after the roster; after the char block; after a block it does not know (walked past by its length)',
      J(blk(TD(3, 2))) === J({ from: 3, mask: 2, extra: 0, abs: [0, 0, 0, 0] }) && blk(CHARS(4).concat(TD(3, 2))).from === 3 && blk([(0xDB | (1 << 8) | (1 << 16)) | 0, 2].concat(TD(4, 8))).mask === 8, J(blk(TD(3, 2))));
    T('[1] reader: the extra level bit; the absences per seat (nine bits each, seats 0-2 / 3-5)',
      blk(TD(6, 2, { extra: 1 })).extra === 1 && J(blk(TD(-1, 0, { abs: { 1: [2, 3], 3: [1] } })).abs) === J([0, 12, 0, 2]) && J(v.teamDropBlockOf(R(0, TD(2, 16, { abs: { 4: [1, 2, 3] } }), { mt: 9, ros: ROS6, scores: [1, 2, 3, 4, 5, 6] })).abs) === J([0, 0, 0, 0, 14, 0]));
    T('[1] reader: a later block stays readable behind it (the 0xE5 signature block comes last)', blk(TD(3, 2).concat([(0xE5 | (1 << 8) | (2 << 16)) | 0, 7, 8])).from === 3);
    T('[1] reader: no block / another version / another length / cut short -> none',
      blk([]) === null && blk(TD(3, 2, { ver: 2 })) === null && blk(TD(3, 2, { len: 5 }).concat([0])) === null && blk(TD(3, 2).slice(0, 4)) === null);
    T('[1] reader: the client\'s own domain -- any round from 0 on is "turned" (its decoder reads it so); a mask of 0 is a turn that names no seat (no other team)',
      blk(TD(0, 2)).from === 0 && v.teamDropSays(R(0, TD(0, 2))) === true && blk(TD(3, 0)).mask === 0 && v.teamDropOpp(6, 0) === -1 && v.teamDropSays(R(0, TD(-1, 0))) === false && v.teamDropSays(R(0, [])) === false);
    T('[1] reader: words out of range -> none (a seat past the table, a mask on a match that did not turn, a round past 31 or under -1, absences of a seat that is not there)',
      blk(TD(3, 16)) === null && blk(TD(-1, 2)) === null && blk(TD(32, 2)) === null && blk(TD(-2, 0)) === null && blk(TD(-1, 0, { abs: { 4: [1] } })) === null && blk([TD(3, 2)[0], 3, 2 | 128, 0, 0]) === null);
    T('[1] reader: not on a brawl, a friends\' room or an endless record; on both team modes', blk(TD(3, 2), { mt: 2 }) === null && blk(TD(3, 2), { mt: 10 }) === null && blk(TD(-1, 0), { mt: 4 }) !== null && blk(TD(-1, 0), { mt: 3 }) !== null);
    // the other tail readers: a record with the block reads exactly as the same record without it
    {
      const gt = [(0xDB | (1 << 8) | (1 << 16)) | 0, 4], ed = [(v.ED_MAGIC | (v.ED_VER << 8) | (v.ED_LEN << 16)) | 0, 2];
      const sig = [(0xE5 | (1 << 8) | (20 << 16)) | 0].concat(new Array(20).fill(7));
      const withB = R(0, CHARS(4).concat(ed, TD(3, 2, { abs: { 1: [3, 4] } }), sig)), without = R(0, CHARS(4).concat(ed, sig));
      T('[1] the anti-cheat removal reader, the gamble reader and the lift reader walk past it', v.eacDropMaskOf(withB) === v.eacDropMaskOf(without) && v.eacDropMaskOf(withB) === 2
        && v.gambleTagOf(withB) === v.gambleTagOf(without) && J(v.liftOrphanBlockOf(Object.assign({}, withB, { d: withB.d.map((x, i) => (i === 2 ? 2 : x)) }))) === J(v.liftOrphanBlockOf(Object.assign({}, without, { d: without.d.map((x, i) => (i === 2 ? 2 : x)) }))));
      T('[1] the signature block is found behind it; the character block before it reads the same', MSIG.find(withB.d).state === 'ok' && MSIG.find(without.d).state === 'ok' && MSIG.find(withB.d).at === MSIG.find(without.d).at + 5
        && J(v.decodeCharBlock(withB.d, 11 + 12, 4)) === J(v.decodeCharBlock(without.d, 11 + 12, 4)));
      T('[1] the signed message does not cover the block or the rank field', J(MSIG.message(withB.d, withB.d.slice(MSIG.find(withB.d).at))) === J(MSIG.message(Object.assign([], without.d, { 6: 3 }), without.d.slice(MSIG.find(without.d).at))));
      T('[1] a full 3V3 record with every block fits a row (64 ints)', rec(0xB1, 9, 1, 0, ROS6, { rank: 1, scores: [1, 2, 3, 4, 5, 6], tail: [0x74320000 | 2].concat(CHARS(6), ed, TD(3, 2), sig) }).length <= 64);
    }
    // the verdict
    const says = (list) => list.map((x, i) => R(x.seat == null ? [0, 2, 3, 1][i] : x.seat, x.tail, { sid: x.sid || ('w' + i), rank: x.rank == null ? i + 1 : x.rank }));
    const tally = (list) => { const t = v.teamDropTally(says(list)); return t ? [t.from, t.mask, t.extra, t.n, t.of].join('/') : null; };
    T('[1] verdict: three of three', tally([{ tail: TD(3, 2) }, { tail: TD(3, 2) }, { tail: TD(3, 2) }]) === '3/2/0/3/3');
    T('[1] verdict: two of three (the third did not see it)', tally([{ tail: TD(3, 2) }, { tail: TD(3, 2) }, { tail: TD(-1, 0) }]) === '3/2/0/2/3');
    T('[1] verdict: one of three, two of four, one of two -> none (a strict majority)', tally([{ tail: TD(3, 2) }, { tail: TD(-1, 0) }, { tail: [] }]) === null
      && tally([{ tail: TD(3, 2) }, { tail: TD(3, 2) }, { tail: [] }, { tail: [] }]) === null && tally([{ tail: TD(3, 2) }, { tail: [] }]) === null);
    T('[1] verdict: one account alone is nothing, however many records it writes', tally([{ tail: TD(3, 2) }]) === null && tally([{ tail: TD(3, 2), sid: 'x' }, { tail: TD(3, 2), sid: 'x' }]) === null
      && tally([{ tail: TD(3, 2), sid: 'x' }, { tail: TD(3, 2), sid: 'x' }, { tail: [], sid: 'y' }]) === null);
    T('[1] verdict: the readings must be one and the same (another round, another seat, the extra level) -> none', tally([{ tail: TD(3, 2) }, { tail: TD(4, 2) }]) === null && tally([{ tail: TD(3, 2) }, { tail: TD(3, 4) }]) === null
      && tally([{ tail: TD(3, 2) }, { tail: TD(3, 2, { extra: 1 }) }]) === null && tally([{ tail: TD(3, 2) }, { tail: TD(3, 2) }, { tail: TD(4, 2) }]) === '3/2/0/2/3');
    T('[1] verdict: an account says it when one record of his does and none says another (his earlier record from before the turn does not unsay it)',
      tally([{ tail: TD(-1, 0), sid: 'x' }, { tail: TD(3, 2), sid: 'x' }, { tail: TD(3, 2), sid: 'y' }]) === '3/2/0/2/2' && tally([{ tail: TD(4, 2), sid: 'x' }, { tail: TD(3, 2), sid: 'x' }, { tail: TD(3, 2), sid: 'y' }, { tail: TD(3, 2), sid: 'z' }]) === '3/2/0/2/3');
    T('[1] verdict: only a code that can turn (quick / ranked 2V2, 3V3)', v.teamDropTally([R(0, TD(-1, 0), { mt: 4, sid: 'a' }), R(2, TD(-1, 0), { mt: 4, sid: 'b' })]) === null);
    // team2WinTeamOf under the verdict: the table of [2]
    const g3 = () => [R(0, TD(3, 2), { rank: 1 }), R(2, TD(3, 2), { rank: 2 }), R(3, TD(3, 2), { rank: 3 })];
    T('[1] the three left, placed 1 / 2 / 3: agreed (T2_CONV), no sanity flag -- the same ranks without the block are a conflict',
      v.team2WinTeamOf(g3()) === v.T2_CONV && J(v.sanityFlags(g3())) === '[]' && v.team2WinTeamOf(g3().map((r) => Object.assign({}, r, { d: r.d.slice(0, 11 + 12) }))) === null);
    T('[1] a refusal (rank 0) in a turned match stays a refusal', (() => { const g = g3(); g[2].d[6] = 0; return v.team2WinTeamOf(g) === null && v.sanityFlags(g).indexOf('rank-conflict') >= 0; })());
    T('[1] no lone dissenter among the three (Q51)', v.team2LoneDissent(g3(), (r) => J(r.d.slice(10, 14))) === null);
    // the stamp: a lane's subset reads the key's verdict
    {
      const g = g3().concat([R(1, TD(-1, 0), { rank: 4 })]);   // a fourth writer who says "did not turn": three of four still say it
      const td = v.teamDropStamp(g);
      T('[1] the stamp: one record of a stamped key alone reads the key\'s verdict (unstamped, one record is one voice: none)', td && td.n === 3 && v.teamDropOf([g[3]]) === td && v.team2WinTeamOf([g[3]]) === v.T2_CONV
        && v.teamDropOf([R(0, TD(3, 2))]) === null);
      const h = [R(0, TD(3, 2), { rank: 1 }), R(2, TD(-1, 0), { rank: 1 }), R(3, TD(-1, 0), { rank: 2 })];   // one of three says it; the others claim team B
      T('[1] a key that did not turn: the record that says "turned" makes no team claim (the others decide: team B), alone it claims nothing',
        v.teamDropStamp(h) === null && v.team2WinTeamOf(h) === 1 && v.team2WinTeamOf([h[0]]) === null && v.team2LoneDissent(h, (r) => J(r.d.slice(10, 14))) === null);
    }
    // a key that did not turn, some say it did: they abstain only while the others are two or more and the key's majority
    {
      const V4 = (r) => J(r.d.slice(10, 14));
      const one1 = [R(0, TD(3, 2), { rank: 1 }), R(2, TD(-1, 0), { rank: 1 })];   // one against one: the other claims team B
      T('[1] one says it, one claims a winner: a conflict (not the claimer\'s word alone)', v.teamDropRead(one1).abst === false && v.team2WinTeamOf(one1) === null && v.sanityFlags(one1).indexOf('rank-conflict') >= 0);
      const two2 = [R(0, TD(3, 8), { rank: 1 }), R(1, TD(3, 8), { rank: 2 }), R(2, [], { rank: 1 }), R(3, [], { rank: 2 })];   // two say it (not a majority of four), two teammates claim their team
      T('[1] two say it, two teammates claim their own team: a conflict (stripping the block does not hand them the match)', v.teamDropRead(two2).td === null && v.teamDropRead(two2).abst === false && v.team2WinTeamOf(two2) === null
        && v.team2LoneDissent(two2, V4) === null);
      const dis = [R(0, TD(3, 2), { rank: 1 }), R(2, TD(4, 2), { rank: 2 }), R(3, [], { rank: 2 })];   // two say it with different readings, one claims
      T('[1] two say it with different readings, one claims: a conflict', v.teamDropRead(dis).says === 2 && v.teamDropRead(dis).abst === false && v.team2WinTeamOf(dis) === null);
      const maj = [R(0, TD(3, 2), { rank: 1 }), R(1, [], { rank: 4 }), R(2, [], { rank: 1 }), R(3, [], { rank: 2 })];   // one of four says it; the three others agree on team B
      T('[1] one of four says it, the three others agree: he abstains, their claims decide', v.teamDropRead(maj).abst === true && v.team2WinTeamOf(maj) === 1 && J(v.sanityFlags(maj)) === '[]');
      T('[1] nobody says it: the reading of every key before this (no abstention, no verdict)', J(v.teamDropRead([R(2, [], { rank: 1 }), R(3, [], { rank: 2 })])) === J({ td: null, says: 0, abst: false }));
    }
    // a lane's rewritten copy of a record is a new object: it takes the key's reading once it is read beside a record of the key
    {
      const g = g3();
      v.teamDropStamp(g);
      const copy = Object.assign({}, g[2], { d: g[2].d.slice() });
      T('[1] a copy of a stamped record: alone it is one voice, read beside its key it carries the key\'s reading from then on',
        v.team2WinTeamOf([copy]) === null && v.team2WinTeamOf([g[0], g[1], copy]) === v.T2_CONV && v.team2WinTeamOf([copy]) === v.T2_CONV);
    }
    // the lanes that copy a rank from "the winner the others agree on" (Q68 / Q435 / Q436) and the accusation pass (Q43) read
    //   a turned 3V3: seat 4 dropped, five writers
    {
      const SC6 = [9000, 8000, 7000, 6000, 100, 5000];
      const R6 = (seat, rank, tail, o) => {
        const d = rec(0xB1, 9, 77, seat, ROS6, Object.assign({ rank, scores: SC6, tail }, o));
        return { steamID: ROS6[seat], shard: seat, dispCode: (o && o.disp) | 0, disp: 'x', d, roster: v.decodeRoster(d) };
      };
      const BLK = () => CHARS(6).concat(TD(4, 16, { abs: { 4: [4, 5, 6] } }));
      // Q435: seat 3 wrote an early migrate-disband refusal (2 levels, before the turn), came back, and his finished record is
      //   a refusal again (the warm rejoin): set aside / read as agreeing, the group settles as turned
      const warm = [R6(0, 1, BLK()), R6(1, 2, BLK()), R6(2, 3, BLK()), R6(5, 5, BLK()), R6(3, 0, CHARS(6), { disp: 4, levels: 2 }), R6(3, 0, BLK())];
      const y = v.rejoinAsideVerdict(warm);
      T('[1] Q435 in a turned match: the early refusal set aside, the warm-rejoin record read as agreeing -- the group reads as turned, no conflict',
        !!y && y.aside.length === 1 && y.g.length === 5 && v.team2WinTeamOf(y.g) === v.T2_CONV && J(v.sanityFlags(y.g)) === '[]' && y.g.every((r) => (r.d[6] | 0) >= 1 && (r.d[6] | 0) <= 6), J(y && y.g.map((r) => r.d[6])));
      // the cap audit's side of the same case (td-open checklist 4, the reader's only change seedcap sees): seedcap.js reads the key
      //   through validate.rejoinAsideVerdict, unstamped (rejoinAsideTeam stamps it). The early refusal carries the scores of the
      //   level it was written at, so only a reading that takes a turned key's ranks as places (not team claims) sets it aside and
      //   leaves one vector to audit; read as claims the key conflicts, the early record stays, the vectors differ and the key is
      //   never audited while the reconcile settles it
      {
        const sc = require(path.join(__dirname, '..', 'seedcap.js'));
        // the money mixes the teams (places 1 / 3 / 4 / 5 on seats 0 / 2 / 5 / 1: as claims seat 1's "my team lost" is the other
        //   team's win, a conflict); seat 3 (the rejoiner, second by money) refuses as in the warm case above
        const SCX = [9000, 5000, 7000, 8000, 100, 6000], EARLY = SCX.map((x) => (x / 3) | 0);
        const asSc = (r) => ({ d: r.d, roster: r.roster, w: String(r.steamID) });
        const X = (seat, rank, tail, o) => R6(seat, rank, tail, Object.assign({ scores: SCX }, o));
        const warmSc = () => [X(0, 1, BLK()), X(1, 5, BLK()), X(2, 3, BLK()), X(5, 4, BLK()), X(3, 0, CHARS(6), { disp: 4, levels: 2, scores: EARLY }), X(3, 0, BLK())].map(asSc);
        const km = keyOf(9, 77);
        const px = sc.pendingOfGroup({ audited: {}, chain: {} }, km, warmSc());
        T('[1] cap audit (seedcap pendingOfGroup) of a turned 3V3 with a warm rejoin, its early refusal at level 2: audited on the finished vector, marked ra',
          !!px && px.ra === 1 && J(px.scores) === J(SCX), J(px && { s: px.scores, ra: px.ra }));
        const pk = sc.pickAuditable({ audited: {}, chain: {} }, { [km]: warmSc() });
        T('[1] cap audit: the key picked once, marked ra, a first audit', pk.length === 1 && pk[0].ra === 1 && !pk[0].re, J(pk.map((x) => ({ ra: x.ra, re: x.re }))));
        // mutant: team2WinTeamOf reads a turned key's ranks as team claims again (taking teamDropEnsure alone out of rejoinAsideTeam
        //   is not enough: team2WinTeamOf reads the key itself when nothing stamped it); seedcap beside it, requiring that copy
        const mvs = mutant([['    if (td) continue;   // a place, not a claim\n', ''],
          ['    if (rd.says && teamDropSays(r)) { if (rd.abst) continue; return null; }   // a place in a key that did not turn: abstains, or conflicts\n', '']], 'sc1');
        if (mvs) {
          const SCSRC = fs.readFileSync(path.join(__dirname, '..', 'seedcap.js'), 'utf8'), REQ = "const v = require('./validate.js');";
          if (SCSRC.split(REQ).length !== 2) bad('[1] cap audit mutant: the seedcap require anchor not found exactly once');
          else {
            const scm = path.join(__dirname, '..', '.mutant-team-drop-' + process.pid + '-sc1s.js');
            fs.writeFileSync(scm, SCSRC.replace(REQ, "const v = require('./" + path.basename(mvs) + "');"));
            mutants.push(scm);
            const ms = require(scm);
            const mx = ms.pendingOfGroup({ audited: {}, chain: {} }, km, warmSc());
            T('[1] cap audit mutant (a turned key\'s ranks read as team claims): the check above goes red -- the key the reconcile settles is never audited',
              mx === null && ms.pickAuditable({ audited: {}, chain: {} }, { [km]: warmSc() }).length === 0, J(mx && { s: mx.scores, ra: mx.ra }));
          }
        }
      }
      // Q43: two refusers name a seat. Under the verdict there is no winning side, so the two readings that ask "is a namer on
      //   the winning side" (costly) / "are the namers all losers" (quit) come out on the lenient side: nobody is struck
      const NAME = (m) => [0x74320000 | m].concat(BLK());
      const accAbsent = [R6(0, 1, BLK()), R6(3, 3, BLK()), R6(5, 4, BLK()), R6(1, 0, NAME(1 << 4)), R6(2, 0, NAME(1 << 4))];
      v.teamDropStamp(accAbsent);
      const a1 = v.team2Accusations(accAbsent).find((e) => e.sid === ROS6[4]);
      T('[1] Q43 in a turned match: an absent seat (not the host) two refusers name is read as a quit, not struck (known shift: no losing side to tell it from "left")',
        !!a1 && a1.strike === false && a1.nc === 'quit', J(a1));
      const accHost = [R6(0, 1, BLK()), R6(3, 3, BLK()), R6(5, 4, BLK()), R6(1, 0, NAME(1)), R6(2, 0, NAME(1))];
      v.teamDropStamp(accHost);
      const a2 = v.team2Accusations(accHost).find((e) => e.sid === ROS6[0]);
      T('[1] Q43 in a turned match: a host who wrote his result, named by two refusers, is not charged "costly" (known shift: no winning side for a namer to give up)',
        !!a2 && a2.strike === false && a2.why === '', J(a2));
    }
    T('[1] the other team: the rules file\'s reading', v.teamDropOpp(6, 2) === 1 && v.teamDropOpp(6, 6) === -1 && v.teamDropOpp(9, 16) === 0);
    // the absences
    const absOf = (list) => v.teamAbsSeats(says(list)).join(',');
    T('[1] absences: a seat gone when two levels began, by two of three writers', absOf([{ tail: TD(-1, 0, { abs: { 1: [2, 3] } }) }, { tail: TD(-1, 0, { abs: { 1: [2, 3] } }) }, { tail: [] }]) === '1');
    T('[1] absences: one level is not enough; one writer is not enough; one account twice is one voice', absOf([{ tail: TD(-1, 0, { abs: { 1: [2] } }) }, { tail: TD(-1, 0, { abs: { 1: [2] } }) }]) === ''
      && absOf([{ tail: TD(-1, 0, { abs: { 1: [2, 3] } }) }, { tail: [] }]) === '' && absOf([{ tail: TD(-1, 0, { abs: { 1: [2, 3] } }), sid: 'x' }, { tail: TD(-1, 0, { abs: { 1: [2, 3] } }), sid: 'x' }, { tail: [], sid: 'y' }]) === '');
    T('[1] the switch is off unless set; two levels', v.TEAM_ABS_SHIELD === false && v.TEAM_ABS_MIN === 2);
    T('[1] the win reading: a ranking that carries its own (a turned match) is read through it, any other by careerWon',
      (() => { const rk = { a: 3, b: 1 }; const plain = [v.wonAt(6, rk, 'a'), v.wonAt(6, rk, 'b')]; rk[v.T2_WON_OF] = (sid, r) => sid === 'a' || r === 1; return J(plain) === '[false,true]' && v.wonAt(6, rk, 'a') === true && v.wonAt(6, Object.assign({}, rk), 'a') === true && Object.keys(rk).length === 2; })());
  }

  // ---- [2] the standard turned table, ranked ----
  const H2 = 0x9461;
  const base = threeRuns(turnedTable(6, H2));
  const baseChecks = (x, tag) => {
    const r = x.r3, out = [];
    const Cc = (label, cond, detail) => out.push([tag + ' ' + label, !!cond, detail]);
    Cc('three runs exit 0; the match settles on run 3', x.allOk && !processedOf(x.r2).has(keyOf(6, H2)) && processedOf(r).has(keyOf(6, H2)), r.out.slice(-700));
    Cc('nobody struck, nobody flagged', !STRUCK.test(x.r1.out + x.r2.out + r.out) && !FLAGGED.test(x.r1.out + x.r2.out + r.out) && [A, C, D].every((s) => strikesOf(r, s) === 0 && !(sigOf(r, s).f | 0)),
      (x.r1.out + r.out).split('\n').filter((l) => STRUCK.test(l) || FLAGGED.test(l)).join(' | ').slice(0, 400));
    Cc('read as turned from round 3, by the three writers', /turned into a brawl from round 3 \(seat 1 gone\): 3 of 3 writers say so/.test(r.out) && /team-drop [^\n]*settled by place \(seat 0 #1, seat 2 #2, seat 3 #3\), team 1 \(nobody of it had dropped\) recorded as the winner/.test(r.out),
      r.out.split('\n').filter((l) => /brawl|team-drop/.test(l)).join(' | ').slice(0, 500));
    Cc('A (stayed, first): +30 (38 held at the bound)', ptsOf(r, A) === 2530, String(ptsOf(r, A)));
    Cc('C (the other team, second): its team win +21 (the brawl place alone: +3)', ptsOf(r, C) === 2521, String(ptsOf(r, C)));
    Cc('D (the other team, last): its team win +21 (the brawl place alone: -10)', ptsOf(r, D) === 2521, String(ptsOf(r, D)));
    Cc('B (gone): convicted as ever -- one leave, -100 points', leavesOf(r, B) === 1 && ptsOf(r, B) === 2400, leavesOf(r, B) + ' / ' + ptsOf(r, B));
    Cc('no rating write for anybody (the hidden rating does not move), no skill entry moved', [A, B, C, D].every((s) => writesFor(r, 6, s).length === 0) && [A, C, D].every((s) => !(r.state.SKILL_FILE || {})[v.pid(s)]),
      J([A, B, C, D].map((s) => writesFor(r, 6, s).length)) + ' ' + J(Object.keys(r.state.SKILL_FILE || {})));
    Cc('no repeat-group memory moved', !Object.keys(r.state.GROUPS_FILE || {}).length, J(r.state.GROUPS_FILE));
    Cc('XP credited to the three (a write each)', [A, C, D].every((s) => writesFor(r, 5, s).length >= 1) && writesFor(r, 5, B).length === 0);
    Cc('the win records: A by his first place, C and D with their team (D placed last)', J([wl(r, A), wl(r, C), wl(r, D)]) === J([[1, 0], [1, 0], [1, 0]]), J([wl(r, A), wl(r, C), wl(r, D)]));
    Cc('the run summary counts it: read as turned 1 / split 0 / settled as a brawl 1 / without the floor 0 / absence shield 0', J(sumRow(r)) === '[1,0,1,0,0]' && J(sumRow(x.r1)) === '[1,0,0,0,0]', J([sumRow(x.r1), sumRow(r)]));
    Cc('the settle lines say so', /\(rating not moved, O1094\) \| pts 2500\+30->2530 \[BRAWL, held at 30\]/.test(r.out) && /pts 2500\+21->2521 \[BRAWL, team-win floor\]/.test(r.out), r.out.split('\n').filter((l) => /  settle /.test(l)).join(' | ').slice(0, 600));
    return out;
  };
  for (const [l, c, d] of baseChecks(base, '[2]')) T(l, c, d);
  // the leaver's conviction keeps what his own result would have given him, should it come in late (Q228): read with the
  //   same ranking and the same plan as the settle -- last of four in a brawl, held at -10 (a team loss would be -7)
  const cvOf = (r, sid, key) => ((r.state.CONFESSIONS_FILE || {})[v.pid(sid) + '|' + key]) || {};
  T('[2] B\'s conviction keeps the line his own result would have had: last of the four, -10', cvOf(base.r3, B, keyOf(6, H2)).cv === 1 && cvOf(base.r3, B, keyOf(6, H2)).w === -10, J(cvOf(base.r3, B, keyOf(6, H2))));
  //   ... and a leaver who held the most money when he left would have been first of the four: +30
  const H2B = 0x946A, RICH = { scores: [9000, 20000, 7000, 5000], rankUp: 1 };
  const rich = threeRuns(turnedTable(6, H2B, RICH));
  T('[2] a leaver holding the most money: the three settle as in [2] (places among those who finished), his would-be line is first of four, +30',
    rich.allOk && J([ptsOf(rich.r3, A), ptsOf(rich.r3, C), ptsOf(rich.r3, D), ptsOf(rich.r3, B)]) === J([2530, 2521, 2521, 2400]) && cvOf(rich.r3, B, keyOf(6, H2B)).w === 30,
    J([ptsOf(rich.r3, A), ptsOf(rich.r3, C), ptsOf(rich.r3, D), ptsOf(rich.r3, B)]) + ' ' + J(cvOf(rich.r3, B, keyOf(6, H2B))));
  base.cvOf = cvOf; base.rich = { H2B, RICH };

  // ---- [3] old records settle as they did ----
  //   the same money as a team match team B won (C first, D second, A third): no block at all (a build before this) against a
  //   block that says "did not turn" with B's absences (a build that knows the block, the switch off)
  const H3 = 0x9462;
  const teamTable = (h, tail, o) => {
    o = o || {};
    return [settle(6, h, 0, ROS, { rank: (o.rankA == null ? 3 : o.rankA), scores: SC, tail: (o.tailA || tail)(0) }), settle(6, h, 2, ROS, { rank: 1, win: 1, scores: SC, tail: tail(2) }),
      settle(6, h, 3, ROS, { rank: 2, win: 1, scores: SC, tail: tail(3) }), startRec(6, h, 0, ROS), startRec(6, h, 1, ROS), startRec(6, h, 2, ROS), startRec(6, h, 3, ROS)];
  };
  const NOBLOCK = () => CHARS(4), STAYED = () => CHARS(4).concat(TD(-1, 0, { abs: { 1: [3, 4, 5, 6] } }));
  const ctl = threeRuns(teamTable(H3, NOBLOCK));
  {
    const r = ctl.r3;
    T('[3] control (no block): a team match team B won -- C and D +21, A the shielded loss -2, B convicted', ctl.allOk && processedOf(r).has(keyOf(6, H3)) && J([ptsOf(r, A), ptsOf(r, C), ptsOf(r, D), ptsOf(r, B)]) === J([2498, 2521, 2521, 2400]) && !/brawl/.test(r.out),
      J([ptsOf(r, A), ptsOf(r, C), ptsOf(r, D), ptsOf(r, B)]));
    T('[3] control: the ratings move as ever (a rating write each)', [A, C, D].every((s) => writesFor(r, 6, s).length === 1));
    const st = threeRuns(teamTable(H3, STAYED));
    const same = [5, 6, 7, 8].every((id) => [A, B, C, D].every((s) => J(writesFor(st.r3, id, s)) === J(writesFor(r, id, s))));
    T('[3] a block that says "did not turn" (with the absences): every write of every board byte for byte the control\'s', st.allOk && same && !/brawl|team-absent/.test(st.r3.out),
      [5, 6, 7].map((id) => [A, B, C, D].map((s) => writesFor(st.r3, id, s).length).join('')).join(' / '));
    T('[3] ... and the state files that carry ratings and leaves are the control\'s', J(st.r3.state.SKILL_FILE) === J(r.state.SKILL_FILE) && J(st.r3.state.LEAVERS_FILE) === J(r.state.LEAVERS_FILE));

    // ---- [4] one of three says "turned" ----
    const SAID = () => CHARS(4).concat(TD(3, 2, { abs: { 1: [3, 4, 5, 6] } }));
    const sp = threeRuns(teamTable(H3, STAYED, { tailA: SAID, rankA: 1 }));   // A: "turned", his rank his place (1); C and D: a team match their team won
    const sameSp = [5, 6, 7, 8].every((id) => [A, B, C, D].every((s) => J(writesFor(sp.r3, id, s)) === J(writesFor(r, id, s))));
    T('[4] the run summary counts the split key (0 turned / 1 split)', J((sumRow(sp.r3) || []).slice(0, 3)) === '[0,1,0]', J(sumRow(sp.r3)));
    T('[4] one of three says it: read as a team match -- settled exactly as the control, nobody struck or flagged', sp.allOk && sameSp && !STRUCK.test(sp.r1.out + sp.r3.out) && !FLAGGED.test(sp.r1.out + sp.r3.out)
      && /1 of 3 writers say the match turned into a brawl, no majority on one reading/.test(sp.r3.out) && strikesOf(sp.r3, A) === 0,
      (sp.r1.out + sp.r3.out).split('\n').filter((l) => STRUCK.test(l) || FLAGGED.test(l) || /brawl/.test(l)).join(' | ').slice(0, 500));
    base.split = sp; base.ctl = ctl;
  }

  // ---- [5] ranked 3V3, seats of both teams gone ----
  {
    const H5 = 0x9465, SC6 = [9000, 0, 5000, 7000, 0, 3000], tail = () => CHARS(6).concat(TD(2, (1 << 1) | (1 << 4)));
    const here = [[0, 1], [2, 3], [3, 2], [5, 4]];   // seat, his place among the six by money (seats 1 and 4 hold 0)
    const recs = here.map(([s, rk]) => settle(9, H5, s, ROS6, { rank: rk, scores: SC6, tail: tail() })).concat([0, 1, 2, 3, 4, 5].map((s) => startRec(9, H5, s, ROS6)));
    const x = threeRuns(recs), r = x.r3;
    T('[5] settled, nobody struck; no team recorded as the winner', x.allOk && processedOf(r).has(keyOf(9, H5)) && !STRUCK.test(r.out) && !FLAGGED.test(r.out) && /seats of both teams were gone: no team recorded as the winner/.test(r.out), r.out.slice(-600));
    T('[5] everybody by place inside the bounds, no floor: +30 / +15 / -4 / -10', J([ptsOf(r, A), ptsOf(r, D), ptsOf(r, C), ptsOf(r, F)]) === J([2530, 2515, 2496, 2490]), J([ptsOf(r, A), ptsOf(r, D), ptsOf(r, C), ptsOf(r, F)]));
    T('[5] both leavers convicted; the win record by first place only', leavesOf(r, B) === 1 && leavesOf(r, E) === 1 && J([wl(r, A), wl(r, D), wl(r, C), wl(r, F)]) === J([[1, 0], [0, 1], [0, 1], [0, 1]]), J([wl(r, A), wl(r, D), wl(r, C), wl(r, F)]));
  }

  // ---- [6] the other team's player placed last, in his promotion band ----
  {
    const H6 = 0x9466;
    const x = threeRuns(turnedTable(6, H6), { pts: { [D]: 2940 } }), r = x.r3;
    T('[6] D (2940, placed last): promoted like a team win, to the line + 150', x.allOk && ptsOf(r, D) === 3150 && /SERIES PROMOTED/.test(r.out), String(ptsOf(r, D)));
    const y = threeRuns(turnedTable(6, H6 + 1), { pts: { [D]: 2060 } });
    T('[6] A at 2060 would be relegated by a last place in a brawl; here D (2060, last, the other team) just takes his team win, and nobody is forced down', y.allOk && ptsOf(y.r3, D) === 2081 && !/RELEGATED/.test(y.r3.out), String(ptsOf(y.r3, D)));
  }

  // ---- [7] quick 2V2 ----
  {
    const H7 = 0x9467;
    const x = threeRuns(turnedTable(5, H7)), r = x.r3;
    T('[7] quick: settled, nobody struck, no points and no rating write for anybody', x.allOk && processedOf(r).has(keyOf(5, H7)) && !STRUCK.test(r.out) && !FLAGGED.test(r.out)
      && [A, B, C, D].every((s) => writesFor(r, 7, s).length === 0 && writesFor(r, 6, s).length === 0), J([A, B, C, D].map((s) => [writesFor(r, 7, s).length, writesFor(r, 6, s).length])));
    T('[7] quick: XP credited, the win records as the ranked table\'s, B\'s leave counted', [A, C, D].every((s) => writesFor(r, 5, s).length >= 1) && J([wl(r, A), wl(r, C), wl(r, D)]) === J([[1, 0], [1, 0], [1, 0]]) && leavesOf(r, B) === 1);
  }

  // ---- [8] the teammate gone for two levels who came back ----
  {
    const H8 = 0x9468, SC8 = [6000, 900, 7000, 5000];
    const full = (h, tail, mt) => [settle(mt || 6, h, 0, ROS, { rank: 3, scores: SC8, tail: tail() }), settle(mt || 6, h, 1, ROS, { rank: 4, scores: SC8, tail: tail() }),
      settle(mt || 6, h, 2, ROS, { rank: 1, win: 1, scores: SC8, tail: tail() }), settle(mt || 6, h, 3, ROS, { rank: 2, win: 1, scores: SC8, tail: tail() })].concat([0, 1, 2, 3].map((s) => startRec(mt || 6, h, s, ROS)));
    const two = (recs, env, script) => { const r1 = runCron(boardsWith(recs), null, env, script); const r2 = runCron(boardsWith(recs), advance(r1.state, FLOOR + 1000), env, script); return { r1, r2, ok: r1.code === 0 && r2.code === 0 }; };
    const GONE2 = () => CHARS(4).concat(TD(-1, 0, { abs: { 1: [2, 3] } })), GONE1 = () => CHARS(4).concat(TD(-1, 0, { abs: { 1: [2] } }));
    const c8 = two(full(H8, NOBLOCK)), off = two(full(H8, GONE2)), on = two(full(H8, GONE2), { TEAM_ABS_SHIELD: '1' }), one = two(full(H8, GONE1), { TEAM_ABS_SHIELD: '1' });
    const pts = (x) => [A, B, C, D].map((s) => ptsOf(x.r2, s));
    T('[8] control (no block): the team loss -7 each, the win +21 each', c8.ok && processedOf(c8.r2).has(keyOf(6, H8)) && J(pts(c8)) === J([2493, 2493, 2521, 2521]), J(pts(c8)));
    T('[8] the switch off (the default): every write byte for byte the control\'s', off.ok && [5, 6, 7, 8].every((id) => [A, B, C, D].every((s) => J(writesFor(off.r2, id, s)) === J(writesFor(c8.r2, id, s)))) && !/team-absent/.test(off.r2.out), J(pts(off)));
    T('[8] the switch on: A (stayed, lost) is shielded -2 [PROTECTED]; B (gone two levels, back) -7 as he was; the winners as they were', on.ok && J(pts(on)) === J([2498, 2493, 2521, 2521])
      && /team-absent [^\n]*seat 1 gone when 2 or more levels began/.test(on.r2.out) && /pts 2500-2->2498 \[PROTECTED normal -7\]/.test(on.r2.out) && leavesOf(on.r2, B) === 0, J(pts(on)));
    T('[8] the run summary: the shield counted once with the switch on, never with it off or without a block', J(sumRow(on.r2)) === '[0,0,0,0,1]' && J(sumRow(off.r2)) === '[0,0,0,0,0]' && J(sumRow(c8.r2)) === '[0,0,0,0,0]', J([sumRow(on.r2), sumRow(off.r2), sumRow(c8.r2)]));
    T('[8] the switch on: the ratings, XP and CP writes are the control\'s (the shield is in the points plan only)', [5, 6, 8].every((id) => [A, B, C, D].every((s) => J(writesFor(on.r2, id, s)) === J(writesFor(c8.r2, id, s)))));
    T('[8] the switch on, gone for one level only: no shield', one.ok && J(pts(one)) === J(pts(c8)) && !/team-absent/.test(one.r2.out), J(pts(one)));
    // mode 1 (the ranked team brawl, code 4: the winner by money) carries the block too and takes the same shield
    const c4 = two(full(H8 + 2, NOBLOCK, 4)), off4 = two(full(H8 + 2, GONE2, 4)), on4 = two(full(H8 + 2, GONE2, 4), { TEAM_ABS_SHIELD: '1' });
    T('[8] mode 1 (code 4): control -7 / -7 / +21 / +21; the switch off = the control byte for byte; on = A shielded -2, B -7 as he was',
      c4.ok && off4.ok && on4.ok && processedOf(c4.r2).has(keyOf(4, H8 + 2)) && J(pts(c4)) === J([2493, 2493, 2521, 2521])
      && [5, 6, 7, 8].every((id) => [A, B, C, D].every((s) => J(writesFor(off4.r2, id, s)) === J(writesFor(c4.r2, id, s))))
      && J(pts(on4)) === J([2498, 2493, 2521, 2521]) && /team-absent [^\n]*seat 1 gone/.test(on4.r2.out) && J(sumRow(on4.r2)) === '[0,0,0,0,1]' && J(sumRow(off4.r2)) === '[0,0,0,0,0]', J([pts(c4), pts(off4), pts(on4)]));
    base.abs = { full, two, GONE2, c8 };
  }

  // ---- [13] two say "turned", two teammates strip the block and claim their own team: a conflict, nobody settles ----
  {
    const H13 = 0x946D;
    const SAYS = () => CHARS(4).concat(TD(3, 8)), BARE = () => CHARS(4);   // A and B: turned, seat 3 gone; C and D: no block, "team B won"
    const recs = [settle(6, H13, 0, ROS, { rank: 1, win: 1, scores: SC, tail: SAYS() }), settle(6, H13, 1, ROS, { rank: 4, scores: SC, tail: SAYS() }),
      settle(6, H13, 2, ROS, { rank: 1, win: 1, scores: SC, tail: BARE() }), settle(6, H13, 3, ROS, { rank: 2, win: 1, scores: SC, tail: BARE() })].concat([0, 1, 2, 3].map((s) => startRec(6, H13, s, ROS)));
    const x = threeRuns(recs), all = x.r1.out + x.r2.out + x.r3.out;
    T('[13] two against two: held as a rank conflict -- not settled, no points or rating write for anybody (the two who stripped the block take nothing)',
      x.allOk && !processedOf(x.r3).has(keyOf(6, H13)) && /sanity-flagged \[rank-conflict\]/.test(all) && [A, B, C, D].every((s) => writesFor(x.r3, 7, s).length === 0 && writesFor(x.r3, 6, s).length === 0)
      && /2 of 4 writers say the match turned into a brawl, no majority on one reading -- read as a team match, their ranks against the others' claims: a conflict/.test(all),
      all.split('\n').filter((l) => /brawl|sanity|dissent/.test(l)).slice(0, 4).join(' | ').slice(0, 500));
    T('[13] ... nobody is struck as a dissenter; the cost: every writer of such a key takes the usual flag of a rank conflict', [A, B, C, D].every((s) => strikesOf(x.r3, s) === 0) && !STRUCK.test(all) && [A, B, C, D].every((s) => (sigOf(x.r3, s).f | 0) >= 1),
      J([A, B, C, D].map((s) => [strikesOf(x.r3, s), sigOf(x.r3, s).f | 0])));
  }

  // ---- [9] the team that lost a player is not accounted for ----
  const H9 = 0x9469;
  const nf = threeRuns(turnedTable(6, H9, { noStartB: true }));   // B never wrote a start: named by the others only
  {
    const r = nf.r2;   // (a seat that never wrote a start is waited for by nobody: the match settles on run 2)
    T('[9] B named by the others only: settled by place, no floor -- A +30, C +3, D -10; B not convicted (Q69)', nf.allOk && processedOf(r).has(keyOf(6, H9)) && J([ptsOf(r, A), ptsOf(r, C), ptsOf(r, D), ptsOf(r, B)]) === J([2530, 2503, 2490, null]) && leavesOf(r, B) === 0,
      J([ptsOf(r, A), ptsOf(r, C), ptsOf(r, D), ptsOf(r, B)]) + ' ' + r.out.slice(-400));
    T('[9] logged: the team that lost a player not accounted for, no team floor', /team-drop [^\n]*is not accounted for at this settle \(seat 1 named by the others only\) -- settled by place inside the bounds, no team floor for team 1/.test(r.out),
      r.out.split('\n').filter((l) => /team-drop/.test(l)).join(' | ').slice(0, 500));
    T('[9] the run summary counts it as settled without the floor', J(sumRow(r)) === '[1,0,1,1,0]', J(sumRow(r)));
    T('[9] still no rating moved, nobody flagged', [A, C, D].every((s) => writesFor(r, 6, s).length === 0) && !FLAGGED.test(r.out) && !STRUCK.test(r.out));
  }

  // ---- [11] one more level was played ----
  {
    const H11 = 0x946B;
    const XTRA = () => CHARS(4).concat(TD(6, 2, { extra: 1, abs: { 1: [6, 7] } }));   // the turn on the last regular round; B gone when levels 6 and 7 began
    const t11 = turnedTable(6, H11, { tail: XTRA }).map((x) => ((x.d[0] | 0) === 0xB1 ? { sid: x.sid, d: x.d.map((n, i) => (i === 7 ? ((7 << 1) | (n & 1)) : n)) } : x));   // seven levels in the progress field
    const x = threeRuns(t11), r = x.r3;
    T('[11] an extra level, seven levels written: settled like [2] (+30 / +21 / +21, the leaver -100), nobody flagged', x.allOk && processedOf(r).has(keyOf(6, H11)) && J([ptsOf(r, A), ptsOf(r, C), ptsOf(r, D), ptsOf(r, B)]) === J([2530, 2521, 2521, 2400])
      && !FLAGGED.test(r.out) && !STRUCK.test(r.out) && /turned into a brawl from round 6 \(seat 1 gone, one more level played\): 3 of 3 writers say so/.test(r.out), J([ptsOf(r, A), ptsOf(r, C), ptsOf(r, D), ptsOf(r, B)]) + ' ' + r.out.split('\n').filter((l) => /brawl|sanity/.test(l)).join(' | ').slice(0, 300));
    T('[11] ... and the XP is paid in full (a level count past the domain is no discount)', !/  progress /.test(r.out) && [A, C, D].every((s) => writesFor(r, 5, s).length >= 1 && scoreOf(writesFor(r, 5, s).slice(-1)[0]) === scoreOf(writesFor(base.r3, 5, s).slice(-1)[0])), J([A, C, D].map((s) => [scoreOf(writesFor(r, 5, s).slice(-1)[0]), scoreOf(writesFor(base.r3, 5, s).slice(-1)[0])])));
  }

  // ---- [12] a refusal inside a turned match ----
  {
    const H12 = 0x946C, SC6 = [9000, 8000, 7000, 6000, 100, 5000];
    const BLK = () => CHARS(6).concat(TD(4, 16, { abs: { 4: [4, 5, 6] } }));
    const six = (h, rankF) => [[0, 1], [1, 2], [2, 3], [3, 4], [5, rankF]].map(([seat, rank]) => settle(9, h, seat, ROS6, { rank, win: 1, scores: SC6, tail: BLK() }))
      .concat([0, 1, 2, 3, 4, 5].map((seat) => startRec(9, h, seat, ROS6)));
    const okRun = threeRuns(six(H12, 5)), r0 = okRun.r3;
    T('[12] control: the turned 3V3, five writers placed 1..5, seat 4 gone -- settled (team 0, seats 0-2, on its team win: A +30, C +21; F last -10), nobody struck',
      okRun.allOk && processedOf(r0).has(keyOf(9, H12)) && !STRUCK.test(r0.out) && !FLAGGED.test(r0.out) && /turned into a brawl from round 4 \(seat 4 gone\): 5 of 5 writers say so/.test(r0.out)
      && ptsOf(r0, A) === 2530 && ptsOf(r0, C) === 2521 && ptsOf(r0, F) === 2490 && leavesOf(r0, E) === 1, J([A, B, C, D, F].map((s) => ptsOf(r0, s))) + ' ' + r0.out.slice(-300));
    const ref = threeRuns(six(H12 + 1, 0)), all = ref.r1.out + ref.r2.out + ref.r3.out;   // seat 5 refuses (rank 0)
    T('[12] seat 5 refuses: a refusal as ever -- he is struck (a first strike: free), the match stays unsettled', ref.allOk && /team2 lone dissent [^\n]*seat 5 = [^\n]*-> strike, verdict free/.test(all) && strikesOf(ref.r3, F) === 1 && !processedOf(ref.r3).has(keyOf(9, H12 + 1)),
      all.split('\n').filter((l) => /dissent|sanity|brawl/.test(l)).slice(0, 4).join(' | ').slice(0, 500));
    T('[12] ... and only he is flagged', (sigOf(ref.r3, F).f | 0) >= 1 && [A, B, C, D].every((s) => !(sigOf(ref.r3, s).f | 0) && strikesOf(ref.r3, s) === 0), J([A, B, C, D, F].map((s) => sigOf(ref.r3, s).f | 0)));
  }

  // ---- [14] O1276: the second come-back of an account inside the window settles as his team's loss ----
  {
    const mhOfK = (k) => { const L = {}; v.noteTeamBack(L, 'p', Date.now(), k); return L.p.rb[0][1]; };   // the match hash the lists carry (validate.js mhOfKey)
    const H13 = 0x9480, SC13 = [9000, 800, 7000, 5000];   // places: A 1, C 2, D 3, B 4 (B came back)
    const OTH = () => CHARS(4).concat(TD(3, 2, { abs: { 1: [3, 4] } })), OWN = () => CHARS(4).concat(TD(3, 2));   // B's own block: he restarted, his own absences 0
    const back = (h, o) => {
      o = o || {};
      const mt = o.mt || 6;
      return [settle(mt, h, 0, ROS, { rank: 1, win: 1, scores: SC13, tail: OTH() }), settle(mt, h, 1, ROS, { rank: 4, scores: SC13, tail: OWN(), disp: o.dispB | 0 }),
        settle(mt, h, 2, ROS, { rank: 2, win: 1, scores: SC13, tail: OTH() }), settle(mt, h, 3, ROS, { rank: 3, win: 1, scores: SC13, tail: OTH() })]
        .concat([0, 1, 2, 3].map((s) => startRec(mt, h, s, ROS)));
    };
    const two13 = (recs, o) => {
      o = o || {};
      const r1 = runCron(boardsWith(recs, o.pts), o.files, o.env, o.script);
      const r2 = runCron(boardsWith(recs, o.pts), advance(r1.state, FLOOR + 1000), o.env, o.script);
      return { r1, r2, ok: r1.code === 0 && r2.code === 0, out: r1.out + r2.out };
    };
    const T0 = Math.floor(Date.now() / 1000), ago = (days) => T0 - Math.round(days * 86400);
    const lv = (list) => ({ LEAVERS_FILE: { [v.pid(B)]: Object.assign({ leaves: 0, lastMatch: '' }, list) } });
    const rbOf = (x) => ((((x.r2.state.LEAVERS_FILE || {})[v.pid(B)]) || {}).rb) || null;
    const ON = { TEAM_BACK_CAP: '1', TEAM_BACK_N: '1' }, ON2 = { TEAM_BACK_CAP: '1', TEAM_BACK_N: '2' };
    const pts4 = (x) => [A, B, C, D].map((s) => ptsOf(x.r2, s));
    const line13 = (x) => (x.out.match(/team-drop-back[^\n]*/) || [''])[0];
    const BACKLINE = /team-drop-back [^\n]*: seat 1 = [0-9a-f]+ came back \(his own finished record\), place 4 -- /;
    const ctl = two13(back(H13));
    T('[14] control (switch off, nothing listed): B came back placed last of four: by place -10; A +30, C / D their team win +21', ctl.ok && processedOf(ctl.r2).has(keyOf(6, H13))
      && J(pts4(ctl)) === J([2530, 2490, 2521, 2521]) && BACKLINE.test(ctl.out) && /by place as before \(O1276 off\)/.test(ctl.out) && leavesOf(ctl.r2, B) === 0, J(pts4(ctl)) + ' ' + line13(ctl));
    T('[14] switch off: the control writes no rb list at all', !rbOf(ctl), J(rbOf(ctl)));
    const offL = two13(back(H13), { files: lv({ rb: [[ago(1), 1]] }) });
    T('[14] switch off with a come-back listed a day ago: every write byte for byte the control\'s, the list as it was (nothing read, nothing listed)',
      offL.ok && [5, 6, 7, 8].every((id) => [A, B, C, D].every((s) => J(writesFor(offL.r2, id, s)) === J(writesFor(ctl.r2, id, s)))) && J(rbOf(offL)) === J([[ago(1), 1]]),
      J(pts4(offL)) + ' rb ' + J(rbOf(offL)));
    const first = two13(back(H13 + 1), { env: ON });
    T('[14] switch on, his first come-back: by place as the control, listed once', first.ok && J(pts4(first)) === J([2530, 2490, 2521, 2521]) && (rbOf(first) || []).length === 1
      && /by place: 1 of 1 inside the window, listed \(O1276\)/.test(first.out), J(pts4(first)) + ' rb ' + J(rbOf(first)) + ' ' + line13(first));
    const second = two13(back(H13 + 2), { env: ON, files: lv({ rb: [[ago(2), 7]] }) });
    T('[14] switch on, the second inside the window: B on his team\'s loss -7; the stayer and the other team as the control', second.ok && J(pts4(second)) === J([2530, 2493, 2521, 2521])
      && /settled as his team's loss: 1 come-back\(s\) \/ grace\(s\) inside the window \(quota 1, shared one-way\) \(O1276\)/.test(second.out)
      && /pts 2500-7->2493 \[BRAWL, came back again: his team's loss \(O1276\)\]/.test(second.out), J(pts4(second)) + ' ' + line13(second));
    T('[14] ... and a come-back settled on the loss is not listed again', J(rbOf(second)) === J([[ago(2), 7]]), J(rbOf(second)));
    const band = two13(back(H13 + 3), { env: ON, files: lv({ rb: [[ago(2), 7]] }), pts: { [B]: 4005 } });
    const bandFirst = two13(back(H13 + 4), { env: ON, pts: { [B]: 4005 } });
    const bandOff = two13(back(H13 + 4), { pts: { [B]: 4005 } });
    T('[14] in the relegation band (4005): the second come-back takes the series, 3850; the first one as the switch off leaves him', band.ok && bandFirst.ok && bandOff.ok && ptsOf(band.r2, B) === 3850
      && /SERIES RELEGATED/.test(band.out) && ptsOf(bandFirst.r2, B) === ptsOf(bandOff.r2, B), ptsOf(band.r2, B) + ' / ' + ptsOf(bandFirst.r2, B) + ' / ' + ptsOf(bandOff.r2, B));
    const old = two13(back(H13 + 5), { env: ON, files: lv({ rb: [[ago(8), 7]] }) });
    T('[14] one listed 8 days ago is outside the window: by place, the list pruned to this one', old.ok && ptsOf(old.r2, B) === 2490 && (rbOf(old) || []).length === 1 && rbOf(old)[0][0] > ago(1), J(rbOf(old)));
    const graced = two13(back(H13 + 6), { env: ON, files: lv({ ag: [[ago(2), 9]] }) });
    T('[14] one-way (the default): a Q447 grace two days ago spends the come-back -> his team\'s loss', graced.ok && ptsOf(graced.r2, B) === 2493, String(ptsOf(graced.r2, B)) + ' ' + line13(graced));
    const hOwn = mhOfK(keyOf(6, H13 + 18)), ownG = two13(back(H13 + 18), { env: ON, files: lv({ ag: [[ago(0.01), hOwn]] }) });
    T('[14] a Q447 grace listed for this very match (convicted absent before his finished record landed) does not spend it: by place, also with N 1',
      ownG.ok && ptsOf(ownG.r2, B) === 2490, String(ptsOf(ownG.r2, B)) + ' ' + line13(ownG));
    const dispQ = two13(back(H13 + 7, { dispB: 1 }), { env: ON, files: lv({ rb: [[ago(2), 7]] }) });
    T('[14] B\'s record is not a finished one (disp 1, peers gone): not a come-back of his own -- no line, not on the loss', dispQ.ok && !/team-drop-back/.test(dispQ.out) && ptsOf(dispQ.r2, B) !== 2493, J(pts4(dispQ)));
    const quick = two13(back(H13 + 8, { mt: 5 }), { env: ON, files: lv({ rb: [[ago(2), 7]] }) });
    T('[14] a quick 2V2: no points anyway, not counted, nothing listed', quick.ok && /by place: a quick seat \(no points\), not counted/.test(quick.out) && J(rbOf(quick)) === J([[ago(2), 7]])
      && writesFor(quick.r2, 7, B).length === 0, line13(quick));
    // B came back and placed FIRST: on his team's loss row the line reads the row's own outcome (lost), never his place
    const SCT = [7000, 9500, 5000, 3000];   // places: B 1, A 2, C 3, D 4
    const backTop = (h) => [settle(6, h, 0, ROS, { rank: 2, win: 1, scores: SCT, tail: OTH() }), settle(6, h, 1, ROS, { rank: 1, win: 1, scores: SCT, tail: OWN() }),
      settle(6, h, 2, ROS, { rank: 3, win: 1, scores: SCT, tail: OTH() }), settle(6, h, 3, ROS, { rank: 4, scores: SCT, tail: OTH() })].concat([0, 1, 2, 3].map((s) => startRec(6, h, s, ROS)));
    const top95 = two13(backTop(H13 + 9), { env: ON, files: lv({ rb: [[ago(2), 7]] }), pts: { [B]: 3995 } });
    const top95first = two13(backTop(H13 + 10), { env: ON, pts: { [B]: 3995 } });
    const top05 = two13(backTop(H13 + 11), { env: ON, files: lv({ rb: [[ago(2), 7]] }), pts: { [B]: 4005 } });
    T('[14] placed first, second come-back at 3995 (the promotion band): a loss, not promoted (his first come-back there: ' + ptsOf(top95first.r2, B) + ')',
      top95.ok && top95first.ok && ptsOf(top95.r2, B) < 3995 && !/PROMOTED/.test(top95.r2.out.split('\n').filter((l) => l.includes(' settle ') && l.includes('3995')).join('\n')), ptsOf(top95.r2, B) + ' ' + line13(top95));
    T('[14] placed first, second come-back at 4005: the relegation series, 3850', top05.ok && ptsOf(top05.r2, B) === 3850 && /SERIES RELEGATED/.test(top05.out), String(ptsOf(top05.r2, B)));
    // a leaver state that does not load reads as {} (loadLeavers): everybody's first come-back -- the lenient side
    const unread = two13(back(H13 + 12), { env: ON, files: { LEAVERS_FILE: { RAW: '{not json' } } });
    T('[14] the leaver state unreadable: his first come-back (by place), listed', unread.ok && ptsOf(unread.r2, B) === 2490 && (rbOf(unread) || []).length === 1, J(pts4(unread)) + ' ' + J(rbOf(unread)));
    // the other option, TEAM_BACK_N '2': two by place and listed, the third on his team's loss
    const n2a = two13(back(H13 + 13), { env: ON2, files: lv({ rb: [[ago(2), 7]] }) });
    T('[14] N 2: the second inside the window is by place still, and listed (two now)', n2a.ok && J(pts4(n2a)) === J([2530, 2490, 2521, 2521]) && (rbOf(n2a) || []).length === 2
      && /by place: 2 of 2 inside the window, listed \(O1276\)/.test(n2a.out), J(pts4(n2a)) + ' rb ' + J(rbOf(n2a)) + ' ' + line13(n2a));
    const n2b = two13(back(H13 + 14), { env: ON2, files: lv({ rb: [[ago(3), 7], [ago(2), 8]] }) });
    T('[14] N 2: the third settles on his team\'s loss -7, the others as the control, the list as it was', n2b.ok && J(pts4(n2b)) === J([2530, 2493, 2521, 2521]) && J(rbOf(n2b)) === J([[ago(3), 7], [ago(2), 8]])
      && /settled as his team's loss: 2 come-back\(s\) \/ grace\(s\) inside the window \(quota 2, shared one-way\)/.test(n2b.out), J(pts4(n2b)) + ' ' + line13(n2b));
    const n2c = two13(back(H13 + 15), { env: ON2, files: lv({ rb: [[ago(8), 7], [ago(2), 8]] }) });
    T('[14] N 2: two listed, one of them 8 days ago: by place', n2c.ok && ptsOf(n2c.r2, B) === 2490 && (rbOf(n2c) || []).length === 2, J(rbOf(n2c)));
    const n2d = two13(back(H13 + 16), { env: ON2, files: lv({ ag: [[ago(2), 9]] }) }), n2e = two13(back(H13 + 17), { env: ON2, files: lv({ ag: [[ago(2), 9]], rb: [[ago(1), 8]] }) });
    T('[14] N 2, one-way: a Q447 grace spends one of the two -> by place with the grace alone, the loss with one come-back more', n2d.ok && n2e.ok && ptsOf(n2d.r2, B) === 2490 && ptsOf(n2e.r2, B) === 2493, ptsOf(n2d.r2, B) + ' / ' + ptsOf(n2e.r2, B));
    // a seat of each team gone and both back, both past the quota: no team recorded as the winner -> by place, nothing listed
    const BOTH = () => CHARS(4).concat(TD(3, 2 | 8));
    const backBoth = (h) => [0, 1, 2, 3].map((s) => settle(6, h, s, ROS, { rank: [1, 4, 2, 3][s], win: s === 1 ? 0 : 1, scores: SC13, tail: BOTH() })).concat([0, 1, 2, 3].map((s) => startRec(6, h, s, ROS)));
    const lv2 = () => ({ LEAVERS_FILE: { [v.pid(B)]: { leaves: 0, lastMatch: '', rb: [[ago(2), 7]] }, [v.pid(D)]: { leaves: 0, lastMatch: '', rb: [[ago(2), 8]] } } });
    const rbAt = (x, s) => (((x.r2.state.LEAVERS_FILE || {})[v.pid(s)]) || {}).rb || null;
    const bothOff = two13(backBoth(H13 + 19)), bothOn = two13(backBoth(H13 + 19), { env: ON, files: lv2() });
    T('[14] a seat of each team gone, both back past the quota: no team recorded as the winner -> both by place as with the switch off, the lists as they were',
      bothOff.ok && bothOn.ok && pts4(bothOff).every((x) => x !== null) && J(pts4(bothOn)) === J(pts4(bothOff)) && J([rbAt(bothOn, B), rbAt(bothOn, D)]) === J([[[ago(2), 7]], [[ago(2), 8]]])
      && (bothOn.out.match(/by place: no team recorded as the winner, not counted \(O1276\)/g) || []).length === 2 && !/his team's loss/.test(bothOn.out),
      J(pts4(bothOff)) + ' / ' + J(pts4(bothOn)) + ' rb ' + J([rbAt(bothOn, B), rbAt(bothOn, D)]) + ' ' + line13(bothOn));
    // units: the quota's direction (TEAM_BACK.SHARE) on copies of the module loaded with the switch on
    const withEnv = (env) => {
      const saved = {}; for (const k of Object.keys(env)) { saved[k] = process.env[k]; process.env[k] = env[k]; }
      const p = require.resolve(VALIDATE), keep = require.cache[p];
      try { delete require.cache[p]; return require(p); } finally { if (keep) require.cache[p] = keep; else delete require.cache[p]; for (const k of Object.keys(env)) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } }
    };
    const v1 = withEnv({ TEAM_BACK_CAP: '1', ABSENT_GRACE_N: '1' }), v2 = withEnv({ TEAM_BACK_CAP: '1', TEAM_BACK_SHARE: 'two', ABSENT_GRACE_N: '1' });
    T('[14] TEAM_BACK_N: \'1\' = 1; \'2\', unset and anything else = 2 (the lenient option)', J(['1', '2', '', '0', '3', 'x'].map((n) => withEnv({ TEAM_BACK_N: n }).TEAM_BACK.N)) === '[1,2,2,2,2,2]' && v.TEAM_BACK.N === 2);
    const now = Date.now(), Lrb = { p: { rb: [[Math.floor(now / 1000) - 86400, 3]] } }, Lag = { p: { ag: [[Math.floor(now / 1000) - 86400, 4]] } };
    T('[14] one-way: a come-back does not spend the Q447 grace; a grace spends the come-back', v1.TEAM_BACK.SHARE === 'one' && v1.absentGraceUsed(Lrb, 'p', now) === 0 && v1.teamBackUsed(Lag, 'p', now, '9_9_6') === 1,
      J([v1.TEAM_BACK, v1.absentGraceUsed(Lrb, 'p', now), v1.teamBackUsed(Lag, 'p', now, '9_9_6')]));
    T('[14] two-way: each spends the other', v2.TEAM_BACK.SHARE === 'two' && v2.absentGraceUsed(Lrb, 'p', now) === 1 && v2.teamBackUsed(Lag, 'p', now, '9_9_6') === 1);
    T('[14] off (the module this test loaded): the grace reads its own list only, as before', v.TEAM_BACK.ON === false && v.absentGraceUsed(Lrb, 'p', now) === 0);
    { const L = {}; v1.noteTeamBack(L, 'p', now, '5_1234_6'); v1.noteTeamBack(L, 'p', now, '5_1234_6');
      T('[14] a settle read again lists once and does not count its own listing', L.p.rb.length === 1 && v1.teamBackUsed(L, 'p', now, '5_1234_6') === 0 && v1.teamBackUsed(L, 'p', now, '6_1234_6') === 1, J(L)); }
    const gs = (seat, disp) => ({ steamID: ROS[seat], dispCode: disp, d: rec(0xB1, 6, 1, seat, ROS, { scores: SC13 }) });
    T('[14] who came back: in the mask with a finished record (disp 0 / 10), once per seat; not in the mask / disp 1 = no',
      J(v.teamBackSeats([gs(1, 10), gs(1, 0), gs(3, 0), gs(2, 1)], { mask: 2 | 4 })) === J([{ seat: 1, steamID: B }]) && J(v.teamBackSeats([gs(1, 0)], null)) === '[]',
      J(v.teamBackSeats([gs(1, 10), gs(1, 0), gs(3, 0), gs(2, 1)], { mask: 2 | 4 })));
    // the switch and the direction are literal lines of validate.yml's run step (the recovery layers replay that step's env), main channel only
    {
      const WF = path.join(__dirname, '..', '.github', 'workflows'), src = fs.readFileSync(path.join(WF, 'validate.yml'), 'utf8');
      const at = src.indexOf('\n      - name: run\n'), end = src.indexOf('\n      - name: ', at + 1), run = src.slice(at, end < 0 ? src.length : end);
      const lit = (k) => { const m = new RegExp('^          ' + k + ':\\s*(.*)$', 'm').exec(run); return m ? m[1].trim() : null; };
      T('[14] validate.yml run step: TEAM_BACK_CAP is a literal \'0\' / \'1\', TEAM_BACK_N a literal \'1\' / \'2\', TEAM_BACK_SHARE a literal \'one\' / \'two\'',
        at >= 0 && /^'[01]'$/.test(lit('TEAM_BACK_CAP') || '') && /^'[12]'$/.test(lit('TEAM_BACK_N') || '') && /^'(one|two)'$/.test(lit('TEAM_BACK_SHARE') || ''),
        lit('TEAM_BACK_CAP') + ' / ' + lit('TEAM_BACK_N') + ' / ' + lit('TEAM_BACK_SHARE'));
      const elsewhere = fs.readdirSync(WF).filter((f) => /\.ya?ml$/.test(f) && f !== 'validate.yml' && /\bTEAM_BACK_(CAP|SHARE|N|WINDOW_MS)\b/.test(fs.readFileSync(path.join(WF, f), 'utf8')));
      T('[14] TEAM_BACK_* on no other workflow (the twins have no points board)', elsewhere.length === 0, elsewhere.join(','));
    }
    // mutants: each rule taken out turns a check above red
    const M13 = (label, pairs, tag, run, isRed) => { const script = mutant(pairs, tag); if (!script) return; const x = run(script); T('[14' + tag + '] mutant (' + label + '): goes red', isRed(x), J(pts4(x)) + ' ' + line13(x)); };
    M13('the second come-back settles by place too', [['if (used >= TEAM_BACK.N) { backLoss.add(sid);', 'if (false) { backLoss.add(sid);']], 'm1',
      (script) => two13(back(H13 + 2), { env: ON, files: lv({ rb: [[ago(2), 7]] }), script }), (x) => ptsOf(x.r2, B) !== 2493);
    M13('a Q447 grace does not spend the come-back', [["stateListIn(leavers, p, 'rb', now, TEAM_BACK.MS, m) + stateListIn(leavers, p, 'ag', now, TEAM_BACK.MS, m);", "stateListIn(leavers, p, 'rb', now, TEAM_BACK.MS, m);"]], 'm2',
      (script) => two13(back(H13 + 6), { env: ON, files: lv({ ag: [[ago(2), 9]] }), script }), (x) => ptsOf(x.r2, B) !== 2493);
    M13('this match\'s own grace counts against him', [["stateListIn(leavers, p, 'ag', now, TEAM_BACK.MS, m);", "stateListIn(leavers, p, 'ag', now, TEAM_BACK.MS);"]], 'm6',
      (script) => two13(back(H13 + 18), { env: ON, files: lv({ ag: [[ago(0.01), hOwn]] }), script }), (x) => ptsOf(x.r2, B) !== 2490);
    M13('the switch not read', [["if (!TEAM_BACK.ON) how = 'by place as before (O1276 off)';", "if (false) how = '';"]], 'm3',
      (script) => two13(back(H13), { files: lv({ rb: [[ago(1), 1]] }), script }), (x) => ptsOf(x.r2, B) !== 2490 || J(rbOf(x)) !== J([[ago(1), 1]]));
    M13('the option not read: always the second', [["N: process.env.TEAM_BACK_N === '1' ? 1 : 2,", 'N: 1,']], 'm5',
      (script) => two13(back(H13 + 13), { env: ON2, files: lv({ rb: [[ago(2), 7]] }), script }), (x) => ptsOf(x.r2, B) !== 2490);
    M13('a match with no team recorded as the winner counted too', [["else if (!mine) how = 'by place: no team recorded as the winner, not counted';", "else if (false) how = '';"]], 'm7',
      (script) => two13(backBoth(H13 + 19), { env: ON, files: lv2(), script }), (x) => J(pts4(x)) !== J(pts4(bothOff)));
    M13('any record of his counts, finished or not', [['(dc !== 0 && dc !== DISP_NOSUMMARY)) continue;', 'false) continue;']], 'm4',
      (script) => two13(back(H13 + 7, { dispB: 1 }), { env: ON, files: lv({ rb: [[ago(2), 7]] }), script }), (x) => /team-drop-back/.test(x.out));
  }

  // ---- [15] a seat that never entered a turned match: no rating move for anybody ----
  {
    const NE = { TEAM_DROP_NO_ENTRY: '1' }, H15 = 0x9500, ALL4 = [A, B, C, D];
    const three = (x, s) => [ptsOf(x, s), writesFor(x, 6, s).length];
    const xpOf = (x, s) => writesFor(x, 5, s).map((w) => scoreOf(w)).slice(-1)[0];
    const anyOf = (x) => [x.r1, x.r2, x.r3].some((q) => ALL4.concat(E, F).some((s) => writesFor(q, 7, s).length || writesFor(q, 6, s).length));
    const on = threeRuns(turnedTable(6, H9, { noStartB: true }), { env: NE });
    T('[15] B never wrote anything: settled, no points and no rating for anybody (off: +30 / +3 / -10, [9]), B not convicted, nobody flagged',
      on.allOk && processedOf(on.r2).has(keyOf(6, H9)) && !anyOf(on) && leavesOf(on.r2, B) === 0 && !FLAGGED.test(on.r2.out) && !STRUCK.test(on.r2.out), J(ALL4.map((s) => three(on.r2, s))) + ' ' + on.r2.out.slice(-400));
    T('[15] ... the XP of the three as with the switch off', J([A, C, D].map((s) => xpOf(on.r2, s))) === J([A, C, D].map((s) => xpOf(nf.r2, s))) && xpOf(on.r2, A) > 0, J([A, C, D].map((s) => [xpOf(on.r2, s), xpOf(nf.r2, s)])));
    T('[15] ... logged once as such (its own summary row 1), not as settled without the floor, nor as a named-loser / no-loser hold (Q149 / Q136)',
      (on.r2.out.match(/team-drop-no-entry [^\n]*: seat 1 gone when the match turned, no start or result of his own for it -- settled without a rating move/g) || []).length === 1 && !/no team floor for team/.test(on.r2.out) && J(sumRow(on.r2)) === '[1,0,1,0,0]'
      && noEntryRow(on.r2) === 1 && !/  (named-loser|no-loser) /.test(on.r2.out),
      on.r2.out.split('\n').filter((l) => /team-drop/.test(l)).join(' | ').slice(0, 500) + ' ' + J(sumRow(on.r2)));
    // every other turned match: byte for byte as off
    const bytes = (x) => J([x.r1, x.r2, x.r3].map((q) => [5, 6, 7].map((b) => ALL4.map((s) => writesFor(q, b, s).map((w) => w.replace(/%5B.*$|\[.*$/, ''))))));
    const std = threeRuns(turnedTable(6, H15), { env: NE }), stdOff = threeRuns(turnedTable(6, H15));
    T('[15] B wrote his start: the switch changes nothing (+30 / +21 / +21, B -100)', std.allOk && J(ALL4.map((s) => ptsOf(std.r3, s))) === J([2530, 2400, 2521, 2521]) && bytes(std) === bytes(stdOff) && !/team-drop-no-entry/.test(std.r3.out), J(ALL4.map((s) => ptsOf(std.r3, s))));
    // in the mask, no start, but he came back and finished: his result is a record of his own
    const SC15 = [9000, 800, 7000, 5000], OTH = () => CHARS(4).concat(TD(3, 2, { abs: { 1: [3, 4] } })), OWN = () => CHARS(4).concat(TD(3, 2));
    const backNoStart = (h) => [settle(6, h, 0, ROS, { rank: 1, win: 1, scores: SC15, tail: OTH() }), settle(6, h, 1, ROS, { rank: 4, scores: SC15, tail: OWN() }), settle(6, h, 2, ROS, { rank: 2, win: 1, scores: SC15, tail: OTH() }),
      settle(6, h, 3, ROS, { rank: 3, win: 1, scores: SC15, tail: OTH() })].concat([0, 2, 3].map((x) => startRec(6, h, x, ROS)));
    const bk = threeRuns(backNoStart(H15 + 1), { env: NE });
    T('[15] gone when it turned, no start, but he came back and finished: by place as ever (A +30, B -10, C / D +21)', bk.allOk && J(ALL4.map((s) => ptsOf(bk.r2, s))) === J([2530, 2490, 2521, 2521]), J(ALL4.map((s) => ptsOf(bk.r2, s))));
    // a seat that was there when it turned and wrote nothing: not this rule (only the seats of the mask)
    const noD = turnedTable(6, H15 + 2).filter((x) => x.sid !== D);
    const nd = threeRuns(noD, { env: NE }), ndOff = threeRuns(noD);
    T('[15] a seat there when it turned that wrote nothing: not this rule, as off', nd.allOk && processedOf(nd.r3).has(keyOf(6, H15 + 2)) && ptsOf(nd.r3, A) != null && bytes(nd) === bytes(ndOff), J(ALL4.map((s) => [ptsOf(nd.r3, s), ptsOf(ndOff.r3, s)])));
    // seats of both teams gone, one of them never entered: nobody moves, the other one (his start is there) is fined as ever
    const SC6 = [9000, 100, 6000, 8000, 200, 5000], BLK = () => CHARS(6).concat(TD(2, 2 | 16, { abs: { 1: [2, 3], 4: [2, 3] } }));
    const both = (h) => [[0, 1], [2, 3], [3, 2], [5, 4]].map(([seat, rank]) => settle(9, h, seat, ROS6, { rank, win: 1, scores: SC6, tail: BLK() })).concat([0, 2, 3, 4, 5].map((seat) => startRec(9, h, seat, ROS6)));
    const b6 = threeRuns(both(H15 + 3), { env: NE }), b6off = threeRuns(both(H15 + 3));
    T('[15] 3V3, seats of both teams gone, seat 1 never entered: the four move nothing (off: they do); seat 4 convicted as ever',
      b6.allOk && processedOf(b6.r3).has(keyOf(9, H15 + 3)) && [A, C, D, F].every((s) => ptsOf(b6.r3, s) == null) && [A, C, D, F].some((s) => ptsOf(b6off.r3, s) != null) && leavesOf(b6.r3, E) === 1 && leavesOf(b6.r3, B) === 0
      && J([ptsOf(b6.r3, E), ptsOf(b6off.r3, E)]) === J([ptsOf(b6off.r3, E), ptsOf(b6off.r3, E)]), J([A, B, C, D, E, F].map((s) => [ptsOf(b6.r3, s), ptsOf(b6off.r3, s)])) + ' ' + leavesOf(b6.r3, E));
    // A reading (FU6 12-16): B left by himself at the character select -- his exit record (disp 5, user quit), no start: he never
    //   entered either -> the three move nothing; B fined on his exit record as ever (the ladder's first step, -100)
    const quitCs = (h) => turnedTable(6, h, { noStartB: true }).concat([{ sid: B, d: rec(0xB5, 6, h, 1, ROS, { disp: 5 }) }]);
    const qc = threeRuns(quitCs(H15 + 5), { env: NE }), qcOff = threeRuns(quitCs(H15 + 5));
    const rq = (x) => [x.r1, x.r2, x.r3].find((y) => processedOf(y).has(keyOf(6, H15 + 5))) || x.r3;   // the run that settled it (an exit record: no wait for him)
    T('[15] B left at the character select (his exit record, no start): never entered -- A / C / D move nothing (off: +30 / +21 / +21), B fined -100 either way',
      qc.allOk && qcOff.allOk && processedOf(rq(qc)).has(keyOf(6, H15 + 5)) && [A, C, D].every((s) => [qc.r1, qc.r2, qc.r3].every((y) => writesFor(y, 7, s).length === 0 && writesFor(y, 6, s).length === 0))
      && J([A, C, D].map((s) => ptsOf(rq(qcOff), s))) === J([2530, 2521, 2521]) && [qc, qcOff].every((x) => [x.r1, x.r2, x.r3].map((y) => ptsOf(y, B)).filter((p) => p != null).slice(-1)[0] === 2400)
      && /team-drop-no-entry [^\n]*: seat 1 gone when the match turned, no start or result of his own/.test(qc.r1.out + qc.r2.out + qc.r3.out),
      J([A, B, C, D].map((s) => [ptsOf(rq(qc), s), ptsOf(rq(qcOff), s)])) + ' ' + (qc.r1.out + qc.r2.out + qc.r3.out).split('\n').filter((l) => /team-drop|confess|leaver/.test(l)).join(' | ').slice(0, 600));
    // ... and with his start there (he left after it, at a level or while loading the first): entered, as off
    const quitSt = (h) => turnedTable(6, h).concat([{ sid: B, d: rec(0xB5, 6, h, 1, ROS, { disp: 5 }) }]);
    const qs = threeRuns(quitSt(H15 + 6), { env: NE }), qsOff = threeRuns(quitSt(H15 + 6));
    T('[15] B left with his start written (exit record + start): entered -- byte for byte as off', qs.allOk && bytes(qs) === bytes(qsOff) && !/team-drop-no-entry/.test(qs.r1.out + qs.r2.out + qs.r3.out),
      J(ALL4.map((s) => [ptsOf(rq(qs), s), ptsOf(rq(qsOff), s)])));
    // O1247 review (12-17): the other branches of the reading, each with its mutant
    // (a) a seat of team 1 never entered (seat 2, C): the whole table moves nothing; off: A +30 / B +3 / D -10
    const SCt1 = [9000, 7000, 100, 5000], TD1 = () => CHARS(4).concat(TD(3, 4, { abs: { 2: [3, 4, 5, 6] } }));
    const team1 = (h) => [[0, 1], [1, 2], [3, 3]].map(([seat, rank]) => settle(6, h, seat, ROS, { rank, win: 1, scores: SCt1, tail: TD1() })).concat([0, 1, 3].map((seat) => startRec(6, h, seat, ROS)));
    const runOf = (x, h, mt) => [x.r1, x.r2, x.r3].find((y) => processedOf(y).has(keyOf(mt || 6, h))) || x.r3;
    const t1 = threeRuns(team1(H15 + 7), { env: NE }), t1off = threeRuns(team1(H15 + 7));
    T('[15] a seat of team 1 never entered: the three move nothing (off: A +30 / B +3 / D -10); the summary row counts it',
      t1.allOk && processedOf(t1.r3).has(keyOf(6, H15 + 7)) && [A, B, D].every((s) => [t1.r1, t1.r2, t1.r3].every((y) => writesFor(y, 7, s).length === 0))
      && J([A, B, D].map((s) => ptsOf(runOf(t1off, H15 + 7), s))) === J([2530, 2503, 2490]) && noEntryRow(runOf(t1, H15 + 7)) === 1 && noEntryRow(runOf(t1off, H15 + 7)) === 0
      && /team-drop-no-entry [^\n]*: seat 2 gone when the match turned/.test(runOf(t1, H15 + 7).out),
      J([A, B, D].map((s) => [ptsOf(runOf(t1, H15 + 7), s), ptsOf(runOf(t1off, H15 + 7), s)])) + ' ' + noEntryRow(runOf(t1, H15 + 7)));
    // (b) / (c) a couch pair (O989) on a ranked 3V3: seat 1 is the guest of A (seat 0), no account of its own (an empty roster seat)
    //   (a couch pair is on the matchmade quick family only -- 3V3 = code 8 -- its account seats ranked by the seat mask, the guest never)
    const PPg = require(path.join(__dirname, '..', 'points-plan.js')), MTG = 8 | (0b111101 << PPg.RANKED_SEAT_SHIFT) | (0b10 << PPg.GUEST_SEAT_SHIFT);
    const ROSG = [A, '0', C, D, E, F], SCG = [9000, 0, 6000, 8000, 200, 5000];
    const couch = (h, mask, abs, writers) => writers.map(([seat, rank]) => settle(MTG, h, seat, ROSG, { rank, win: 1, scores: SCG, tail: CHARS(6).concat(TD(2, mask, { abs })) }))
      .concat(writers.map(([seat]) => startRec(MTG, h, seat, ROSG)));
    //   (b) the guest seat alone in the mask, his main played it out: the guest goes where his main goes -- entered, as off
    const gb = (h) => couch(h, 0b10, { 1: [2, 3] }, [[0, 1], [2, 3], [3, 2], [4, 5], [5, 4]]);
    const g1 = threeRuns(gb(H15 + 8), { env: NE }), g1off = threeRuns(gb(H15 + 8));
    const gbytes = (x) => J([x.r1, x.r2, x.r3].map((y) => [5, 6, 7].map((b) => [A, C, D, E, F].map((s) => writesFor(y, b, s).map((w) => w.replace(/%5B.*$|\[.*$/, ''))))));
    T('[15] a couch pair: the guest seat gone, his main played it out -- entered (as off, nothing unrated)',
      g1.allOk && g1off.allOk && processedOf(runOf(g1, H15 + 8, MTG)).has(keyOf(MTG, H15 + 8)) && gbytes(g1) === gbytes(g1off) && [C, D, E, F].some((s) => ptsOf(runOf(g1, H15 + 8, MTG), s) != null)
      && !/team-drop-no-entry/.test(g1.r1.out + g1.r2.out + g1.r3.out), J([C, D, E, F].map((s) => [ptsOf(runOf(g1, H15 + 8, MTG), s), ptsOf(runOf(g1off, H15 + 8, MTG), s)])));
    //   (c) the couch machine gone from the start, the main wrote nothing (no start, no result): both seats never entered -- nobody moves
    const gc = (h) => couch(h, 0b11, { 0: [2, 3], 1: [2, 3] }, [[2, 3], [3, 1], [4, 4], [5, 2]]);
    const g2 = threeRuns(gc(H15 + 9), { env: NE }), g2off = threeRuns(gc(H15 + 9));
    T('[15] a couch pair gone from the start, the main wrote nothing: both seats never entered -- C..F move nothing (off: they do)',
      g2.allOk && processedOf(runOf(g2, H15 + 9, MTG)).has(keyOf(MTG, H15 + 9)) && [C, D, E, F].every((s) => [g2.r1, g2.r2, g2.r3].every((y) => writesFor(y, 7, s).length === 0))
      && [C, D, E, F].some((s) => ptsOf(runOf(g2off, H15 + 9, MTG), s) != null) && /team-drop-no-entry [^\n]*: seats 0,1 gone when the match turned/.test(g2.r1.out + g2.r2.out + g2.r3.out),
      J([C, D, E, F].map((s) => [ptsOf(runOf(g2, H15 + 9, MTG), s), ptsOf(runOf(g2off, H15 + 9, MTG), s)])) + ' ' + (g2.r1.out + g2.r2.out + g2.r3.out).split('\n').filter((l) => /team-drop|turned/.test(l)).join(' | ').slice(0, 400));
    // (d) seen agreeing earlier, his record rotated off since: B (gone when it turned, came back, no start) wrote his finished
    //   record on run 1 (deferred by the start floor: his agreement is noted), gone from the shards on runs 2 / 3 -- entered, as off.
    //   No start record of anybody's: the entry is the pacing gate's first sighting (synth), so his record is on pend.agreed only
    //   (with starts the key's entry also keeps him on pend.settled, and the agreement is not what lets him in)
    const H15d = H15 + 10;
    const noStarts = () => backNoStart(H15d).filter((x) => x.d[0] !== 0xB2);
    const agreedRuns = (env, script) => {
      const r1 = runCron(boardsWith(noStarts()), null, env, script);
      const rest = noStarts().filter((x) => x.sid !== B);
      const r2 = runCron(boardsWith(rest), advance(r1.state, FLOOR + 1000), env, script);
      const r3 = runCron(boardsWith(rest), advance(r2.state, v.LEAVE_CONFIRM_MS), env, script);
      return { r1, r2, r3, allOk: r1.code === 0 && r2.code === 0 && r3.code === 0 };
    };
    const ag = agreedRuns(NE), agOff = agreedRuns();
    T('[15] seen agreeing earlier, his record rotated off: entered -- by place as off, nothing unrated',
      ag.allOk && agOff.allOk && processedOf(ag.r3).has(keyOf(6, H15d)) && bytes(ag) === bytes(agOff) && [A, C, D].some((s) => ptsOf(runOf(ag, H15d), s) != null)
      && !/team-drop-no-entry/.test(ag.r1.out + ag.r2.out + ag.r3.out) && /record gone but seen agreeing earlier/.test(ag.r2.out + ag.r3.out),
      J(ALL4.map((s) => [ptsOf(runOf(ag, H15d), s), ptsOf(runOf(agOff, H15d), s)])) + ' ' + (ag.r2.out + ag.r3.out).split('\n').filter((l) => /leaver|team-drop/.test(l)).join(' | ').slice(0, 400));
    // (e) Q161's named-loser count skips a turned match: B (never entered, signals of his own) is no unwritten team loss
    const sigB = { SIGNALS_FILE: { players: { [v.pid(B)]: { g: 3, w: 0, v: 0, f: 0, ns: 0, disp: [0, 0, 0, 0, 0, 0, 0], s1: 0, s2: 0, smax: 0, at: Date.now() } } } };
    const nlRun = (script) => threeRuns(turnedTable(6, H15 + 11, { noStartB: true }), { env: NE, files: sigB, script });
    const nl = nlRun();
    T('[15] Q161 does not count a turned match: B never entered, has signals -- no nl, no named-loser line',
      nl.allOk && !(sigOf(nl.r3, B).nl | 0) && !/named-loser/.test(nl.r1.out + nl.r2.out + nl.r3.out) && (sigOf(nl.r3, B).g | 0) >= 3, J(sigOf(nl.r3, B)));
    const q = threeRuns(turnedTable(5, H15 + 4, { noStartB: true }), { env: NE });
    T('[15] a quick 2V2: settled, XP paid, nothing else as before', q.allOk && processedOf(q.r2).has(keyOf(5, H15 + 4)) && xpOf(q.r2, A) > 0 && !anyOf(q), String(xpOf(q.r2, A)));
    {
      const WF = path.join(__dirname, '..', '.github', 'workflows'), src = fs.readFileSync(path.join(WF, 'validate.yml'), 'utf8');
      const at = src.indexOf('\n      - name: run\n'), end = src.indexOf('\n      - name: ', at + 1), run = src.slice(at, end < 0 ? src.length : end);
      T('[15] validate.yml run step: TEAM_DROP_NO_ENTRY is a literal \'0\' / \'1\', on no other workflow', /^          TEAM_DROP_NO_ENTRY: '[01]'$/m.test(run)
        && fs.readdirSync(WF).filter((f) => /\.ya?ml$/.test(f) && f !== 'validate.yml' && /TEAM_DROP_NO_ENTRY/.test(fs.readFileSync(path.join(WF, f), 'utf8'))).length === 0);
    }
    const M15 = (label, pairs, tag, run, isRed) => { const script = mutant(pairs, tag); if (!script) return; const x = run(script); T('[15' + tag + '] mutant (' + label + '): goes red', isRed(x), J(ALL4.map((s) => ptsOf(x.r3, s)))); };
    M15('points move anyway', [['lossSide.counted = !noEntry.length;', 'lossSide.counted = true;']], 'n1', (script) => threeRuns(turnedTable(6, H9, { noStartB: true }), { env: NE, script }), (x) => anyOf(x));
    M15('any seat without a record, gone or not', [['if (((turned.mask >> s) & 1) && !entered(s) && ', 'if (!entered(s) && ']], 'n2', (script) => threeRuns(noD, { env: NE, script }), (x) => bytes(x) !== bytes(ndOff));
    M15('the switch not read', [["const TEAM_DROP_NO_ENTRY = process.env.TEAM_DROP_NO_ENTRY === '1';", 'const TEAM_DROP_NO_ENTRY = true;']], 'n3', (script) => threeRuns(turnedTable(6, H9, { noStartB: true }), { script }), (x) => ptsOf(x.r2, A) !== 2530);
    M15('his exit record counts as entering (the B reading)', [['return !!(sid && own.has(pid(sid))); };', 'return !!(sid && (own.has(pid(sid)) || leavers0.some((x) => x.seat === s))); };']], 'n5',
      (script) => threeRuns(quitCs(H15 + 5), { env: NE, script }), (x) => !/team-drop-no-entry/.test(x.r1.out + x.r2.out + x.r3.out));
    M15('only team 0\'s seats read (r1)', [['for (let s = 0; s < 2 * teamSizeOfMt(matchType); s++) if (((turned.mask >> s) & 1) && !entered(s)', 'for (let s = 0; s < teamSizeOfMt(matchType); s++) if (((turned.mask >> s) & 1) && !entered(s)']], 'r1',
      (script) => threeRuns(team1(H15 + 7), { env: NE, script }), (x) => [A, B, D].some((s) => [x.r1, x.r2, x.r3].some((y) => writesFor(y, 7, s).length > 0)));
    M15('the guest does not go where his main goes (r3)', [['!(isGuestSeat(matchType, s) && entered(s - 1))', '!(false && entered(s - 1))']], 'r3',
      (script) => threeRuns(gb(H15 + 8), { env: NE, script }), (x) => gbytes(x) !== gbytes(g1off));
    M15('seen agreeing earlier does not count as entered (r2)', [['if (parts.some((p) => p.seat === s) || agreedSeats.indexOf(s) >= 0) return true;', 'if (parts.some((p) => p.seat === s)) return true;']], 'r2',
      (script) => agreedRuns(NE, script), (x) => bytes(x) !== bytes(agOff));
    M15('a turned match logged as a named-loser hold too (r4)', [['    if (noRating && !turned && namedLose.length) {', '    if (noRating && namedLose.length) {']], 'r4',
      (script) => threeRuns(turnedTable(6, H9, { noStartB: true }), { env: NE, script }), (x) => /  named-loser /.test(x.r1.out + x.r2.out + x.r3.out));
    M15('Q161 counts a turned match (r9)', [['    if (noRating && !turned) {   // O1094: a turned match', '    if (noRating) {   // O1094: a turned match']], 'r9',
      (script) => nlRun(script), (x) => (sigOf(x.r3, B).nl | 0) > 0);
    M15('a seat gone counts as never entered whatever he wrote', [['& 1) && !entered(s) && ', '& 1) && ']], 'n4', (script) => threeRuns(turnedTable(6, H15), { env: NE, script }), (x) => ptsOf(x.r3, A) !== 2530);
  }

  // ---- [10] mutants ----
  {
    const red = (x, tag) => baseChecks(x, tag).filter((c) => !c[1]).map((c) => c[0]);
    const M = (label, pairs, tag, check) => { const script = mutant(pairs, tag); if (!script) return; const res = check(script); T('[10' + tag + '] mutant (' + label + '): ' + res[0], res[1], res[2]); };
    // a: the verdict not read by team2WinTeamOf = the code before this change
    M('the ranks of a turned match read as team claims again', [['const rd = teamDropReadOf(g), td = rd.td;\n  let win = null;', 'const rd = TD_PLAIN, td = null;\n  let win = null;']], 'a', (script) => {
      const x = threeRuns(turnedTable(6, H2), { script }), all = x.r1.out + x.r2.out + x.r3.out;
      return ['[2] goes red -- the honest third struck as a lone dissenter, the match not settled', x.allOk && STRUCK.test(all) && strikesOf(x.r3, C) === 1 && !processedOf(x.r3).has(keyOf(6, H2)) && red(x, 'm').length > 0, all.split('\n').filter((l) => STRUCK.test(l)).join(' | ').slice(0, 300)];
    });
    M('one voice is a verdict', [['if (n < TD_MIN_VOTES || n * 2 <= by.size) continue;', 'if (n < 1) continue;']], 'b', (script) => {
      const SAID = () => CHARS(4).concat(TD(3, 2, { abs: { 1: [3, 4, 5, 6] } }));
      const x = threeRuns(teamTable(H3, STAYED, { tailA: SAID, rankA: 1 }), { script });
      return ['[4] goes red -- one writer turns the match', x.allOk && /turned into a brawl/.test(x.r3.out) && J(writesFor(x.r3, 7, A)) !== J(writesFor(base.split.r3, 7, A)), J(writesFor(x.r3, 7, A))];
    });
    M('a record that says "turned" claims a team in a key that did not turn', [['    if (rd.says && teamDropSays(r)) { if (rd.abst) continue; return null; }   // a place in a key that did not turn: abstains, or conflicts\n', '']], 'c', (script) => {
      const SAID = () => CHARS(4).concat(TD(3, 2, { abs: { 1: [3, 4, 5, 6] } }));
      const x = threeRuns(teamTable(H3, STAYED, { tailA: SAID, rankA: 1 }), { script }), all = x.r1.out + x.r2.out + x.r3.out;
      return ['[4] goes red -- he is struck as a lone dissenter', x.allOk && STRUCK.test(all) && strikesOf(x.r3, A) === 1, all.split('\n').filter((l) => STRUCK.test(l)).join(' | ').slice(0, 300)];
    });
    M('a record that says "turned" always abstains (no majority of the others asked)', [['return { td: null, says, abst: rest >= 2 && rest * 2 > by.size };', 'return { td: null, says, abst: true };']], 'c2', (script) => {
      const mv = require(script);
      const R = (seat, rank, tail) => ({ steamID: ROS[seat], d: rec(0xB1, 6, 1, seat, ROS, { rank, scores: SC, tail }) });
      const one1 = [R(0, 1, TD(3, 2)), R(2, 1, TD(-1, 0))], two2 = [R(0, 1, TD(3, 8)), R(1, 2, TD(3, 8)), R(2, 1, []), R(3, 2, [])];
      return ['the unit checks in [1] go red -- the claimer\'s word alone names the winner', mv.team2WinTeamOf(one1) === 1 && mv.team2WinTeamOf(two2) === 1 && v.team2WinTeamOf(one1) === null && v.team2WinTeamOf(two2) === null, mv.team2WinTeamOf(one1) + ' / ' + mv.team2WinTeamOf(two2)];
    });
    M('a copy does not take its key\'s reading', [['  for (const r of g) if (!TD_STAMP.has(r)) TD_STAMP.set(r, rd);\n', '']], 'c3', (script) => {
      const mv = require(script);
      const R = (seat, rank) => ({ steamID: ROS[seat], d: rec(0xB1, 6, 1, seat, ROS, { rank, scores: SC, tail: TD(3, 2) }) });
      const g = [R(0, 1), R(2, 2), R(3, 3)];
      mv.teamDropStamp(g);
      const copy = Object.assign({}, g[2], { d: g[2].d.slice() });
      return ['the unit check in [1] goes red -- the copy read alone is one voice again', mv.team2WinTeamOf([g[0], g[1], copy]) === mv.T2_CONV && mv.team2WinTeamOf([copy]) === null, String(mv.team2WinTeamOf([copy]))];
    });
    M('the team ranks written over the places', [['    if (isTeamMt(matchType) && !turned) {\n      const tr = isSubScoreMt(matchType) ? team2RankOf(partsG', '    if (isTeamMt(matchType)) {\n      const tr = isSubScoreMt(matchType) ? team2RankOf(partsG']], 'd', (script) => {
      const x = threeRuns(turnedTable(6, H2), { script }), r = red(x, 'm');
      return ['[2] goes red -- A is no longer first', r.some((l) => /A \(stayed, first\)/.test(l)), r.join(' | ').slice(0, 300)];
    });
    M('the ratings move', [['      } else if (turned) {\n        // O1094 (the user\'s call Q6)', '      } else if (false) {\n        // O1094 (the user\'s call Q6)'], ['      if (rankedNow && tsOut.length && !turned) {', '      if (rankedNow && tsOut.length) {'],
      ['        if (!turned) {   // Q160: the ranked rating', '        {   // Q160: the ranked rating'], ['        if (!turned) changed[r.id] = { mu: r.mu, sigma: r.sigma };', '        changed[r.id] = { mu: r.mu, sigma: r.sigma };']], 'e', (script) => {
      const x = threeRuns(turnedTable(6, H2), { script }), r = red(x, 'm');
      return ['[2] goes red -- rating writes', r.some((l) => /no rating write/.test(l)), r.join(' | ').slice(0, 300)];
    });
    M('the rating rows written back though nothing moved', [['        if (!turned) changed[r.id] = { mu: r.mu, sigma: r.sigma };', '        changed[r.id] = { mu: r.mu, sigma: r.sigma };']], 'f', (script) => {
      const x = threeRuns(turnedTable(6, H2), { script }), r = red(x, 'm');
      return ['[2] goes red -- rating writes', r.some((l) => /no rating write/.test(l)), r.join(' | ').slice(0, 300)];
    });
    M('the repeat-group memory steps', [['const gPlan = (noRating || turned) ? {} : groupDecayPlan(groupMem,', 'const gPlan = noRating ? {} : groupDecayPlan(groupMem,'], ['if (!noRating && !turned) groupsDirty = true;', 'if (!noRating) groupsDirty = true;']], 'g', (script) => {
      const x = threeRuns(turnedTable(6, H2), { script }), r = red(x, 'm');
      return ['[2] goes red -- the memory moved', r.some((l) => /repeat-group memory/.test(l)), r.join(' | ').slice(0, 300)];
    });
    M('the win record by the team ranks', [['      rankOf[T2_WON_OF] = (sid, rk) => pointsPlan.convWon(matchType, turned.mask, seatAt.has(String(sid)) ? seatAt.get(String(sid)) : -1, rk);\n', '']], 'h', (script) => {
      const x = threeRuns(turnedTable(6, H2), { script }), r = red(x, 'm');
      return ['[2] goes red -- D (the other team, placed last) recorded as a loser', r.some((l) => /the win records/.test(l)) && J(wl(x.r3, D)) === '[0,1]', r.join(' | ').slice(0, 300) + ' ' + J(wl(x.r3, D))];
    });
    M('the plan of a turned match is the team plan', [['      const rsPlanT = turned\n        ? matchPlan(', '      const rsPlanT = false\n        ? matchPlan(']], 'i', (script) => {
      const x = threeRuns(turnedTable(6, H2), { script }), r = red(x, 'm');
      return ['[2] goes red -- A takes a team loss', r.some((l) => /A \(stayed, first\)/.test(l)), r.join(' | ').slice(0, 300)];
    });
    M('the late-result shadow planned as a team match', [['            turned ? { conv: { mask: turned.mask, floor: turnedFloor } } : null), RUSH_RUN);   // O1094: the plan of the settle', '            null), RUSH_RUN);   // O1094: the plan of the settle']], 'o', (script) => {   // (O1152: + the run's rush)
      const x = threeRuns(turnedTable(6, H2), { script }), w = base.cvOf(x.r3, B, keyOf(6, H2)).w;
      return ['[2] goes red -- his would-be line is a team loss', x.allOk && w !== -10 && w != null, String(w)];
    });
    M('the late-result shadow ranked by the teams', [['          if (isTeamMt(matchType) && !turned) {   // (O1094: a turned match ranks by money)', '          if (isTeamMt(matchType)) {   // (O1094: a turned match ranks by money)']], 'p', (script) => {
      const x = threeRuns(turnedTable(6, base.rich.H2B, base.rich.RICH), { script }), w = base.cvOf(x.r3, B, keyOf(6, base.rich.H2B)).w;
      return ['[2] goes red -- the leaver who held the most is no longer first', x.allOk && w !== 30 && w != null, String(w)];
    });
    M('the floor whatever the dropped team\'s seats',[['const turnedFloor = !!(turned && turnedOpp >= 0 && lossSide && lossSide.counted);', 'const turnedFloor = !!(turned && turnedOpp >= 0);']], 'j', (script) => {
      const x = threeRuns(turnedTable(6, H9, { noStartB: true }), { script });
      return ['[9] goes red -- C and D on the floor with a made-up seat across', x.allOk && ptsOf(x.r2, D) === 2521 && ptsOf(x.r2, C) === 2521, J([ptsOf(x.r2, C), ptsOf(x.r2, D)])];
    });
    M('a turned match with its dropped team unaccounted moves nothing', [['      lossSide.counted = !noEntry.length;   // a turned match moves points either way (noRating below stays off), but for a seat that never entered\n', '']], 'k', (script) => {
      const x = threeRuns(turnedTable(6, H9, { noStartB: true }), { script });
      return ['[9] goes red -- no points line at all', x.allOk && processedOf(x.r2).has(keyOf(6, H9)) && ptsOf(x.r2, A) === null && ptsOf(x.r2, D) === null, J([ptsOf(x.r2, A), ptsOf(x.r2, D)])];
    });
    M('the absence shield on without the switch', [["const TEAM_ABS_SHIELD = process.env.TEAM_ABS_SHIELD === '1';", 'const TEAM_ABS_SHIELD = true;']], 'l', (script) => {
      const x = base.abs.two(base.abs.full(0x9468, base.abs.GONE2), null, script);
      return ['[8] goes red -- the default is no longer the bytes of today', x.ok && J(writesFor(x.r2, 7, A)) !== J(writesFor(base.abs.c8.r2, 7, A)) && ptsOf(x.r2, A) === 2498, String(ptsOf(x.r2, A))];
    });
    M('the absent seat taken for a leaver (not for the shield only)', [['      const absSeats = (TEAM_ABS_SHIELD && isTeamMt(matchType) && !turned && !noRating) ? teamAbsSeats(g) : [];', '      const absSeats = [];']], 'm', (script) => {
      const x = base.abs.two(base.abs.full(0x9468, base.abs.GONE2), { TEAM_ABS_SHIELD: '1' }, script);
      return ['[8] goes red -- the switch on shields nobody', x.ok && ptsOf(x.r2, A) === 2493, String(ptsOf(x.r2, A))];
    });
    M('the key not stamped ahead of the lanes', [['      const td = teamDropStamp(g);\n      if (td) {\n        turned++;', '      const td = teamDropTally(g);\n      if (td) {\n        turned++;'],
      ['  teamDropEnsure(g);   // O1094: under the key\'s verdict', '  void 0;   // O1094: under the key\'s verdict']], 'n', () => {
      // without the stamp a lane's one-record question reads that record alone (one voice: no verdict)
      const mv = require(mutants[mutants.length - 1]);
      const R = (seat, rank) => ({ steamID: ROS[seat], d: rec(0xB1, 6, 1, seat, ROS, { rank, scores: SC, tail: TD(3, 2) }) });
      const g = [R(0, 1), R(2, 2), R(3, 3)];
      const gr = mv.groupRecords(g.map((r) => Object.assign({ shard: 0, dispCode: 0, disp: 'finished', roster: {} }, r)), { vecOf: (r) => J(r.d.slice(10, 14)) });
      const one = gr.groups[Object.keys(gr.groups)[0]][0];
      const grOk = v.groupRecords(g.map((r) => Object.assign({ shard: 0, dispCode: 0, disp: 'finished', roster: {} }, r)), { vecOf: (r) => J(r.d.slice(10, 14)) });
      const oneOk = grOk.groups[Object.keys(grOk.groups)[0]][0];
      return ['the unit pin goes red -- one record of the key no longer reads the key\'s verdict', mv.team2WinTeamOf([one]) === null && v.team2WinTeamOf([oneOk]) === v.T2_CONV && grOk.turned === 1, String(mv.team2WinTeamOf([one])) + ' / ' + String(v.team2WinTeamOf([oneOk]))];
    });
  }
} finally {
  for (const f of mutants) { try { fs.unlinkSync(f); } catch (err) {} }
}

console.log(failN ? ('=== FAIL -- ' + failN + ' fail (team-drop) ===') : '=== PASS -- 0 fail (team-drop) ===');
process.exit(failN ? 1 : 0);
