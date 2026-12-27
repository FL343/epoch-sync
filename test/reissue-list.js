'use strict';
// ============================================================
// reissue-list.js -- the one-shot reissue list (cloud workbench W397, 2026-11-29; validate.js REISSUE_FILE / loadReissue)
// ============================================================
// Five accounts whose classic endless runs settled short of the depth they reached get the classic depth XP of the missing
//   layers (and two of them a classic duo ladder row), once, taking nothing from anyone (architecture decision 10).
//   [1] loadReissue: the list as the job reads it -- version / channel / until gate the whole file, a malformed entry is
//       skipped on its own (pseudonym, xp range, board name, depth, the duo team naming the entry's own account)
//   [2] reissueXpGain = the settle's classic XP (creditXpEndless: computeXpEndless x CLASSIC.XP_MUL) for the same layers;
//       reissueStep: KeepBest (his row or this run's best at or above the target = no write), tie part 0
//   [3] the shipped lists/reissue.json: its first five entries exactly as the draft (W397 README; done, never edited), every
//       entry added since free of faults (tools/reissue-plan.js listFaults: skipped, read in part, a misspelt field, until too far off;
//       a changed depth or until needs no edit of this file), on the main channel only; the offline dry run (tools/reissue-plan.js) prints the numbers
//   [4] e2e over the REAL main() (test/lib/settle-stub.js): the APPLY_MMR=0 dry run prints the lines and writes / keeps
//       nothing; the run that applies writes each XP row once (+ the exact gain at the account's boost) and the duo ladder
//       row only below the target (team block in seat order), records each entry in endless-solo.json rx; the next run does
//       nothing; an account not on the XP board read (or a duo teammate not on it) / a fully banned one waits and is paid
//       on a later run; PT_MODE / another channel / past until = nothing
//   [4b] the casual one-player ladder (board 'casual-solo', 2026-12-27) over the real main(): his row below the target is raised (his
//       build kept, tie part 0), no row = written, a higher row = not written, never his XP, never the season twin (also run
//       inside season 1), once; the composite casual ladder follows; his row not read = waits, a write that fails = tried again
//   [5] wiring pins: after the settle loop, before the dry-run return; the per-account ladder read failing leaves the entry
//   [6] mutations: each one of the rules above removed from a copy of validate.js turns a check red
// Usage: node test/reissue-list.js
// ============================================================
const fs = require('fs'), path = require('path'), os = require('os');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB) delete process.env[k];
process.env.STATE_SALT = 's';   // the child runs use 's' too, so v.pid() names their accounts
process.env.RULES_CFG_FILE = require('path').join(require('os').tmpdir(), 'no-rules-cfg-' + process.pid, 'rules-cfg.json');   // O1247: never the live remote numbers (data), also when this file is run directly
const v = require(path.join(__dirname, '..', 'validate.js'));
const plan = require(path.join(__dirname, '..', 'tools', 'reissue-plan.js'));

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const J = JSON.stringify;
const NOW = Date.now();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reissue-list-'));
const listAt = (obj, name) => { const p = path.join(tmp, (name || 'l') + '.json'); fs.writeFileSync(p, typeof obj === 'string' ? obj : J(obj)); return p; };
const P = (n) => v.pid(H.SID(n));

console.log('=== the one-shot reissue list (W397) ===');
// ---- [1] loadReissue ----
const good = () => ({ v: 1, channel: 'ea', until: new Date(NOW + 86400000).toISOString(), entries: {
  'a-solo': { pid: P(1), xp: [85, 334] },
  'b-duo': { pid: P(2), xp: [15, 40], board: 'classic-duo', depth: 40, team: [P(3), P(2)] },
  'c-solo-board': { pid: P(4), board: 'classic-solo', depth: 12 },
} });
{
  const L = v.loadReissue(listAt(good()), 'ea', NOW);
  T('[1] a good list: three entries, fields as written', !!L && J(L.entries) === J([
    { id: 'a-solo', pid: P(1), xp: [85, 334], board: null, depth: 0, team: null },
    { id: 'b-duo', pid: P(2), xp: [15, 40], board: 'classic-duo', depth: 40, team: [P(3), P(2)] },
    { id: 'c-solo-board', pid: P(4), xp: null, board: 'classic-solo', depth: 12, team: null }]), J(L));
  T('[1] another channel / past until / version 2 / absent / not JSON -> null', v.loadReissue(listAt(good()), 'demo', NOW) === null && v.loadReissue(listAt(good()), 'playtest', NOW) === null
    && v.loadReissue(listAt(good()), null, NOW) === null && v.loadReissue(listAt(good()), 'ea', NOW + 2 * 86400000) === null
    && v.loadReissue(listAt(Object.assign(good(), { v: 2 })), 'ea', NOW) === null && v.loadReissue(path.join(tmp, 'none.json'), 'ea', NOW) === null
    && v.loadReissue(listAt('{ not json'), 'ea', NOW) === null && v.loadReissue(listAt(Object.assign(good(), { until: 'soon' })), 'ea', NOW) === null);
  const bads = {
    'bad-pid': { pid: 'C0293DFF2D82BC5E', xp: [1, 2] }, 'short-pid': { pid: P(5).slice(0, 8), xp: [1, 2] },
    'xp-back': { pid: P(5), xp: [40, 15] }, 'xp-zero': { pid: P(5), xp: [3, 3] }, 'xp-neg': { pid: P(5), xp: [-1, 4] }, 'xp-float': { pid: P(5), xp: [1, 2.5] }, 'xp-one': { pid: P(5), xp: [4] },
    'board-name': { pid: P(5), board: 'classic-trio', depth: 9, team: [P(5), P(6)] }, 'depth-0': { pid: P(5), board: 'classic-solo', depth: 0 },
    'duo-no-team': { pid: P(5), board: 'classic-duo', depth: 9 }, 'duo-not-his': { pid: P(5), board: 'classic-duo', depth: 9, team: [P(6), P(7)] },
    'duo-twice': { pid: P(5), board: 'classic-duo', depth: 9, team: [P(5), P(5)] }, 'nothing': { pid: P(5) }, 'Bad Id': { pid: P(5), xp: [1, 2] },
    'bad-xp-with-board': { pid: P(5), xp: [9, 2], board: 'classic-solo', depth: 9 },
    'casual-with-xp': { pid: P(5), xp: [2, 9], board: 'casual-solo', depth: 9 }, 'casual-no-depth': { pid: P(5), board: 'casual-solo' }, 'casual-duo': { pid: P(5), board: 'casual-duo', depth: 9, team: [P(5), P(6)] },
  };
  const L2 = v.loadReissue(listAt(Object.assign(good(), { entries: Object.assign({}, good().entries, bads) })), 'ea', NOW);
  T('[1] each malformed entry is skipped on its own, the good ones stand', !!L2 && J(L2.entries.map((e) => e.id)) === J(['a-solo', 'b-duo', 'c-solo-board']), J(L2 && L2.entries.map((e) => e.id)));
  T('[1] a list of malformed entries only -> null', v.loadReissue(listAt(Object.assign(good(), { entries: bads })), 'ea', NOW) === null);
}
{
  const L = v.loadReissue(listAt(Object.assign(good(), { entries: { 'd-casual': { pid: P(6), board: 'casual-solo', depth: 186 } } })), 'ea', NOW);
  T('[1] a casual one-player ladder entry: a depth and no xp', !!L && J(L.entries) === J([{ id: 'd-casual', pid: P(6), xp: null, board: 'casual-solo', depth: 186, team: null }]), J(L));
}
// ---- [2] XP + KeepBest ----
{
  const g = (sd, ed, bm) => { const xp = {}, ch = {}; const sid = H.SID(9); v.creditXpEndless([{ steamID: sid, d: [0, 0, 7, 0, 0, 0], dispCode: 0 }], { startDepth: sd, endDepth: ed }, xp, ch, null, v.CLASSIC.XP_MUL); return xp[sid] | 0; };
  T('[2] reissueXpGain = the settle\'s classic credit for the same layers (x1.0)', [[85, 334], [15, 40], [15, 44], [14, 39], [0, 1]].every(([a, b]) => v.reissueXpGain([a, b], 1) === g(a, b, 1)));
  T('[2] the numbers of the draft: 249 layers +1121, 25 layers +113, 29 layers +131 (9 per layer x 0.5)', J([v.reissueXpGain([85, 334], 1), v.reissueXpGain([15, 40], 1), v.reissueXpGain([15, 44], 1), v.reissueXpGain([14, 39], 1)]) === J([1121, 113, 131, 113]));
  T('[2] the boost multiplies before the x0.5 (x1.4 = +1569 for the 249 layers); no xp = 0', v.reissueXpGain([85, 334], 1.4) === Math.round(Math.round(9 * 249 * 1.4) * 0.5) && v.reissueXpGain([85, 334], 1.4) === 1569 && v.reissueXpGain(null, 1.4) === 0);
  const e = { xp: [15, 40], board: 'classic-duo', depth: 40 };
  T('[2] reissueStep: no row -> written at depth x BOARD_SCALE (tie part 0)', J(v.reissueStep(e, null, null, 1)) === J({ gain: 113, packed: 400000 }) && v.packClassicScore(40, 0) === 40 * v.ENDLESS.BOARD_SCALE);
  T('[2] reissueStep: his row below -> written; at the target or above -> not written (nothing lowered)', v.reissueStep(e, v.packClassicScore(39, 99999), null, 1).packed === 400000
    && v.reissueStep(e, 400000, null, 1).packed === 0 && v.reissueStep(e, v.packClassicScore(40, 1), null, 1).packed === 0 && v.reissueStep(e, v.packClassicScore(48, 0), null, 1).packed === 0);
  T('[2] reissueStep: this run\'s best above the target (a settle raised it) -> not written, whatever the row read', v.reissueStep(e, null, v.packClassicScore(41, 0), 1).packed === 0 && v.reissueStep(e, 100000, 450000, 1).packed === 0);
  const c = { xp: null, board: 'casual-solo', depth: 186 };
  T('[2] casual-solo: the key of that ladder\'s own packing (a bank of 0), KeepBest, no xp', v.reissuePacked('casual-solo', 186) === v.packEndlessScore(186, 0) && J(v.reissueStep(c, v.packEndlessScore(176, 9e6), null, 1.4)) === J({ gain: 0, packed: v.packEndlessScore(186, 0) })
    && v.reissueStep(c, v.packEndlessScore(186, 5000), null, 1).packed === 0 && v.reissueStep(c, v.packEndlessScore(176, 0), v.packEndlessScore(190, 0), 1).packed === 0
    && v.reissuePacked('classic-duo', 40) === v.packClassicScore(40, 0));
  const det = (b) => ({ detailData: [0, b].map((n) => Buffer.from(Int32Array.of(n).buffer).toString('hex')).join('') });
  T('[2] reissueBuild: the row a settle of this run is writing, else the row on the board, else 0', J([v.reissueBuild({ build: 7 }, det(2026120402)), v.reissueBuild(undefined, det(2026120402)), v.reissueBuild({ s: 1, ts: 0 }, det(9)), v.reissueBuild(undefined, null)]) === J([7, 2026120402, 9, 0]));
  T('[2] reissueStep: no board -> the XP only', J(v.reissueStep({ xp: [14, 39] }, null, null, 1)) === J({ gain: 113, packed: 0 }));
}
// ---- [3] the shipped list ----
const REAL = path.join(H.ROOT, 'lists', 'reissue.json');
const T_LIST = Date.parse('2026-12-01T00:00:00Z');   // a fixed instant inside the shipped list's window (not the wall clock: no time bomb when it closes)
const RAW = JSON.parse(fs.readFileSync(REAL, 'utf8')), UNTIL = Date.parse(RAW.until);
{
  const L = v.loadReissue(REAL, 'ea', T_LIST);
  T('[3] lists/reissue.json: no fault in the list (' + Object.keys(RAW.entries).length + ' entries, each read as written)', !!L && L.entries.length === Object.keys(RAW.entries).length && plan.listFaults(RAW, L, T_LIST).length === 0, J(plan.listFaults(RAW, L, T_LIST)));
  {
    const more = JSON.parse(J(RAW)); more.until = '2027-02-01T00:00:00Z';
    Object.assign(more.entries, { 'x-classic': { pid: P(1), board: 'classic-solo', depth: 361, note: 'n' }, 'x-casual': { pid: P(2), board: 'casual-solo', depth: 186 } });
    const faultsOf = (o) => plan.listFaults(o, v.loadReissue(listAt(o, 'fl'), 'ea', T_LIST), T_LIST), withE = (e) => { const o = JSON.parse(J(more)); o.entries.x = e; return o; };
    const cls = { pid: P(3), board: 'classic-solo', depth: 40, xp: [10, 40] }, sans = (o, k, add) => { const c = Object.assign({}, o, add || {}); delete c[k]; return c; };
    T('[3] listFaults: two good entries more, until moved, one with xp and a ladder: none', J(faultsOf(more)) === '[]' && J(faultsOf(withE(cls))) === '[]', J([faultsOf(more), faultsOf(withE(cls))]));
    const SLIPS = [
      ['an xp on a casual one', withE({ pid: P(3), board: 'casual-solo', depth: 9, xp: [2, 9] }), /^x: the job skips it/], ['a board name with a slip', withE(Object.assign({}, cls, { board: 'classic_solo' })), /^x: the job skips it/],
      ['the field board misspelt, xp there (the XP alone would be paid, the entry done)', withE(sans(cls, 'board', { bord: 'classic-solo' })), /^x: unknown field bord/],
      ['no board, a depth and an xp', withE(sans(cls, 'board')), /^x: a depth or a team without a board/], ['the field xp misspelt, a ladder there', withE(sans(cls, 'xp', { exp: [10, 40] })), /^x: unknown field exp/],
      ['one entry twice under two names', withE(Object.assign({}, more.entries['x-casual'])), /^x: the same as x-casual/],
      ['until a year too far', Object.assign({}, more, { until: '2028-01-10T00:00:00Z' }), /^\(list\): until 2028/], ['a field of the list misspelt', Object.assign({}, more, { utnil: 'x' }), /^\(list\): unknown field utnil/],
    ];
    for (const [name, o, re] of SLIPS) { const f = faultsOf(o); T('[3] listFaults names ' + name, f.some((x) => re.test(x)), J(f)); }
    const pl = (o) => require('child_process').spawnSync(process.execPath, [path.join(H.ROOT, 'tools', 'reissue-plan.js'), '--list=' + listAt(Object.assign({}, o, { until: new Date(NOW + 86400000).toISOString() }), 'pl')], { encoding: 'utf8' });
    const pb = pl(withE(sans(cls, 'board', { bord: 'classic-solo' }))), pg = pl(more), pa = pl(Object.assign({}, more, { entries: { a: sans(cls, 'pid', { pdi: P(3) }), b: Object.assign({}, cls, { board: 'classic_solo' }) } }));
    T('[3] ... also when every entry is malformed: each one named, exit 1', pa.status === 1 && /FAULT a: unknown field pdi/.test(pa.stderr) && /FAULT a: the job skips it/.test(pa.stderr) && /FAULT b: the job skips it/.test(pa.stderr), J([pa.status, pa.stderr, pa.stdout]));
    const px = require('child_process').spawnSync(process.execPath, [path.join(H.ROOT, 'tools', 'reissue-plan.js'), '--list=' + listAt(Object.assign({}, more, { until: new Date(NOW - 86400000).toISOString() }), 'px')], { encoding: 'utf8' });
    T('[3] ... and a list past its until: nothing would be done, exit 1, no entry blamed', px.status === 1 && /no entry this job would read/.test(px.stdout) && !/FAULT/.test(px.stderr), J([px.status, px.stderr, px.stdout]));
    T('[3] the dry run prints the faults and exits 1 (0 on a list without one)', pb.status === 1 && /FAULT x: unknown field bord/.test(pb.stderr) && pg.status === 0 && !/FAULT/.test(pg.stderr + pg.stdout), J([pb.status, pb.stderr, pg.status, pg.stderr]));
  }
  T('[3] lists/reissue.json: the five entries of the draft stand first, unchanged', !!L && J(L.entries.slice(0, 5)) === J([
    { id: 'w395-solo-c0293dff', pid: 'c0293dff2d82bc5e', xp: [85, 334], board: null, depth: 0, team: null },
    { id: 'w395-team1-2793170a', pid: '2793170a9e3d6a63', xp: [15, 40], board: 'classic-duo', depth: 40, team: ['a07c09c7ab695963', '2793170a9e3d6a63'] },
    { id: 'w395-team1-a07c09c7', pid: 'a07c09c7ab695963', xp: [15, 44], board: 'classic-duo', depth: 44, team: ['a07c09c7ab695963', '2793170a9e3d6a63'] },
    { id: 'w395-team2-61b560c5', pid: '61b560c5a327768f', xp: [14, 39], board: null, depth: 0, team: null },
    { id: 'w395-team2-e7fdda8d', pid: 'e7fdda8db3f4df51', xp: [14, 39], board: null, depth: 0, team: null }]), J(L));
  T('[3] lists/reissue.json: main channel only (the playtest / demo jobs read nothing), closed from its until on', v.loadReissue(REAL, 'demo', T_LIST) === null && v.loadReissue(REAL, 'playtest', T_LIST) === null
    && !!L && L.until === UNTIL && !!v.loadReissue(REAL, 'ea', UNTIL - 1) && v.loadReissue(REAL, 'ea', UNTIL) === null);
  T('[3] REISSUE_FILE defaults to the file beside the code', path.resolve(v.REISSUE_FILE) === path.resolve(REAL) || !!process.env.REISSUE_FILE);
  const rows = plan.planRows(L, RAW, { runs: { 'T|2793170a9e3d6a63+a07c09c7ab695963|0|1613826803': { max: 15 } }, rx: { 'w395-team2-e7fdda8d': { t: 1, xp: 113, b: 0 } } },
    { chain: { '2793170a9e3d6a63:2:1613826803': { d: 40 }, 'a07c09c7ab695963:2:1613826803': { d: 44 }, 'c0293dff2d82bc5e:1:918040754': { d: 439 } } }).slice(0, 5);
  T('[3] the offline dry run: the same layers / XP / ladder keys, the state as given', J(rows.map((r) => [r.id, r.xp && r.xp.layers, r.xp && r.xp.at1, r.xp && r.xp.atMax, r.board && r.board.packed])) === J([
    ['w395-solo-c0293dff', 249, 1121, 1569, null], ['w395-team1-2793170a', 25, 113, 158, 400000], ['w395-team1-a07c09c7', 29, 131, 183, 440000],
    ['w395-team2-61b560c5', 25, 113, 158, null], ['w395-team2-e7fdda8d', 25, 113, 158, null]])
    && rows[1].run.max === 15 && rows[1].run.reached === 40 && rows[2].run.reached === 44 && rows[0].run.reached === 439 && rows[0].run.max === null && !!rows[4].done && !rows[0].done, J(rows));
}
// ---- [4] e2e over the real main() ----
const A = H.SID(9701), B = H.SID(9702);
const S1 = H.SID(9711), S2 = H.SID(9712), S3 = H.SID(9713), S4 = H.SID(9714), S5 = H.SID(9715);
let XP2 = 0; while (v.xpLevelOf(XP2) < 12) XP2 += 100;   // S2 at a level with a boost (x1.1)
const BOOST2 = v.xpBoostMult(v.xpLevelOf(XP2), false);
const list = (o) => Object.assign({ v: 1, channel: 'ea', until: new Date(NOW + 86400000).toISOString(), entries: {
  'r-solo': { pid: v.pid(S1), xp: [85, 334] },
  'r-duo-2': { pid: v.pid(S2), xp: [15, 40], board: 'classic-duo', depth: 40, team: [v.pid(S3), v.pid(S2)] },
  'r-duo-3': { pid: v.pid(S3), xp: [15, 44], board: 'classic-duo', depth: 44, team: [v.pid(S3), v.pid(S2)] },
  'r-xp-4': { pid: v.pid(S4), xp: [14, 39] },
  'r-xp-5': { pid: v.pid(S5), xp: [14, 39] },
} }, o || {});
// one quick 2P match on the shards (a run with something to settle reaches the main path) + the boards
const recs = (() => {
  const ros = [A, B], hash = 0x39701, sc = [6000, 3000];
  return ros.map((s, seat) => ({ sid: s, d: H.rec(0xB2, 2, hash, seat, 0, false, ros, sc) })).concat(ros.map((s, seat) => ({ sid: s, d: H.rec(0xB1, 2, hash, seat, seat + 1, seat === 0, ros, sc) })));
})();
const XPROWS = { [S1]: 1000, [S2]: XP2, [S3]: 500, [S4]: 200, [S5]: 300 };
const BOARD = { xp: 5, duo: 70, solo: 71, ban: 72 };
const world = (o) => {
  o = o || {};
  const xpEnts = [A, B, S1, S2, S3, S4, S5].filter((s) => !(o.noXp || []).includes(s)).map((s) => ({ steamID: s, score: XPROWS[s] == null ? 0 : XPROWS[s] }));
  const b = [{ id: BOARD.xp, name: 'progress', entries: xpEnts }, { id: 6, name: 'rating', entries: [] }, { id: 7, name: 'points', entries: [] }, { id: 8, name: 'cp_bank', entries: [] },
    { id: BOARD.duo, name: 'endless_classic_duo', entries: [{ steamID: S2, score: v.packClassicScore(20, 5000), details: [5000, 0] }, { steamID: S3, score: v.packClassicScore(50, 7000), details: [7000, 0] }] },
    { id: BOARD.solo, name: 'endless_classic_solo', entries: [{ steamID: S1, score: v.packClassicScore(439, 9000), details: [9000, 0] }] }];
  if (o.ban) b.push({ id: BOARD.ban, name: 'ban_board', entries: o.ban.map((s) => ({ steamID: s, score: 1, details: [0] })) });
  return H.shardBoards(recs, b);
};
const run = (o, files, env, script) => H.runCron(world(o), Object.assign({ REISSUE_FILE: (o && o.list) || list() }, files || {}), env, script, 'reissue-list');
const xpTo = (r, sid) => H.postsOf(r, BOARD.xp, sid).map((p) => p.score);
const duoTo = (r, sid) => H.postsOf(r, BOARD.duo, sid);
const gainOf = (xp, bm) => v.reissueXpGain(xp, bm);
const EXPECT = { [S1]: 1000 + gainOf([85, 334], 1), [S2]: XP2 + gainOf([15, 40], BOOST2), [S3]: 500 + gainOf([15, 44], 1), [S4]: 200 + gainOf([14, 39], 1), [S5]: 300 + gainOf([14, 39], 1) };
const rxOf = (r) => ((r.state.SOLO_FILE || {}).rx) || {};
const applied = (r, sids) => sids.every((s) => J(xpTo(r, s)) === J([EXPECT[s]]));
{
  const dry = run(null, null, { APPLY_MMR: '0' });
  T('[4] the dry run (APPLY_MMR=0) prints each entry with its numbers', dry.code === 0 && /APPLY_MMR=0 dry-run, nothing written/.test(dry.out)
    && new RegExp('reissue r-solo: ' + v.pid(S1).slice(0, 8) + ' = ' + v.pid(S1).slice(0, 8) + ' xp layers 85->334 x0.5 \\+1121 \\(1000 -> 2121\\)').test(dry.out)
    && /reissue r-duo-2: .* boost x1\.1 x0\.5 \+124 .*classic duo ladder [0-9]+ -> 400000 \(depth 40\)/.test(dry.out) && /reissue r-duo-3: .*classic duo ladder row 50[0-9]{4} already at or above depth 44 -- not written/.test(dry.out), dry.out.slice(-2500));
  T('[4] the dry run writes nothing and keeps nothing', dry.posts.filter((p) => /SetLeaderboardScore|DeleteLeaderboardScore/.test(p.url)).length === 0 && J(rxOf(dry)) === '{}');

  const r = run();
  T('[4] the run that applies: one XP write per account = his row + the gain at his boost', r.code === 0 && applied(r, [S1, S2, S3, S4, S5]), J([S1, S2, S3, S4, S5].map((s) => xpTo(r, s))) + ' want ' + J(EXPECT) + ' ' + r.out.slice(-1500));
  const d2 = duoTo(r, S2);
  T('[4] the duo ladder: his row below the target -> 400000, details [0, 0] + the team block in seat order (S3, S2)', d2.length === 1 && d2[0].score === 400000
    && J(d2[0].details) === J([0, 0].concat(v.teamBlock([S3, S2]))), J(d2));
  T('[4] the duo ladder: a row above the target (50 > 44) is not written; no classic solo ladder write (no board in his entry)', duoTo(r, S3).length === 0 && H.postsOf(r, BOARD.solo, S1).length === 0);
  T('[4] each entry is recorded in endless-solo.json rx (the gain, the ladder key)', J(Object.keys(rxOf(r)).sort()) === J(['r-duo-2', 'r-duo-3', 'r-solo', 'r-xp-4', 'r-xp-5'])
    && rxOf(r)['r-duo-2'].b === 400000 && rxOf(r)['r-duo-3'].b === 0 && rxOf(r)['r-solo'].xp === gainOf([85, 334], 1) && rxOf(r)['r-duo-2'].xp === gainOf([15, 40], BOOST2), J(rxOf(r)));
  T('[4] the run summary carries the counts', /one-shot reissue list \(REISSUE_FILE, W397\): [^|]*\| 5 \/ 0; 5 \/ 5 \|/.test(r.summary), (r.summary.match(/one-shot reissue[^\n]*/) || [''])[0]);
  const again = run(null, H.advance(r.state, 5 * 60000));
  T('[4] the next run pays nothing again (rx)', again.code === 0 && [S1, S2, S3, S4, S5].every((s) => xpTo(again, s).length === 0 && duoTo(again, s).length === 0)
    && J(Object.keys(rxOf(again)).sort()) === J(Object.keys(rxOf(r)).sort()), again.out.slice(-800));
}
{
  // an account not on the XP board read waits; a duo teammate missing holds the duo entry of the other one too
  const r = run({ noXp: [S5, S3] });
  T('[4] not on the XP board read: S5 waits, S3 waits, S2 (his teammate S3 missing) waits; S1 / S4 paid', r.code === 0 && applied(r, [S1, S4])
    && xpTo(r, S5).length === 0 && xpTo(r, S3).length === 0 && xpTo(r, S2).length === 0 && duoTo(r, S2).length === 0
    && J(Object.keys(rxOf(r)).sort()) === J(['r-solo', 'r-xp-4']) && /reissue r-xp-5: .* not on this run's XP board read -- waits/.test(r.out) && /reissue r-duo-2: .*\(team .*\) not on this run's XP board read -- waits/.test(r.out), r.out.slice(-1500));
  const later = run(null, H.advance(r.state, 5 * 60000));
  T('[4] ... and paid on a later run that reads them (the two paid before stay paid)', later.code === 0 && applied(later, [S2, S3, S5]) && xpTo(later, S1).length === 0 && xpTo(later, S4).length === 0
    && duoTo(later, S2).length === 1 && Object.keys(rxOf(later)).length === 5, later.out.slice(-1200));
}
{
  const r = run({ ban: [S4] });
  T('[4] a fully banned account waits (no write, no rx); the others are paid', r.code === 0 && xpTo(r, S4).length === 0 && !rxOf(r)['r-xp-4'] && applied(r, [S1, S2, S3, S5]) && /reissue r-xp-4: .* fully banned -- waits/.test(r.out), r.out.slice(-1000));
}
{
  const none = (r) => r.code === 0 && [S1, S2, S3, S4, S5].every((s) => xpTo(r, s).length === 0 && duoTo(r, s).length === 0) && J(rxOf(r)) === '{}' && !/reissue r-/.test(r.out);
  const pt = run(null, null, { PT_MODE: '1', RANKED_LB: '', LP_LB: '' });
  T('[4] PT_MODE (a playtest / demo job): nothing', none(pt), pt.out.slice(-600));
  T('[4] a list for another channel: nothing', none(run({ list: list({ channel: 'demo' }) })));
  T('[4] past until: nothing', none(run({ list: list({ until: new Date(NOW - 60000).toISOString() }) })));
  T('[4] no list file: nothing', none(H.runCron(world(), null, null, null, 'reissue-list')));
}
// ---- [4b] the casual one-player ladder ----
const C1 = H.SID(9721), C2 = H.SID(9722), C3 = H.SID(9723), C4 = H.SID(9724);
const CB = { solo: 73, twin: 74, over: 75 }, BUILD = 2026120402;
const casList = (o) => list(Object.assign({ entries: {
  'c-up': { pid: v.pid(C1), board: 'casual-solo', depth: 186 }, 'c-high': { pid: v.pid(C2), board: 'casual-solo', depth: 186 },
  'c-new': { pid: v.pid(C3), board: 'casual-solo', depth: 12 }, 'c-xp': { pid: v.pid(C4), board: 'casual-solo', depth: 12, xp: [2, 12] },
} }, o || {}));
const casWorld = () => {
  const boards = [{ id: BOARD.xp, name: 'progress', entries: [A, B, C1, C2, C3, C4].map((s) => ({ steamID: s, score: 700 })) }, { id: 6, name: 'rating', entries: [] }, { id: 7, name: 'points', entries: [] }, { id: 8, name: 'cp_bank', entries: [] },
    { id: CB.solo, name: 'endless_board_solo', entries: [{ steamID: C1, score: v.packEndlessScore(176, 3e6), details: [3000000, BUILD] }, { steamID: C2, score: v.packEndlessScore(186, 9e6), details: [9000000, BUILD] }] },
    { id: CB.twin, name: 'endless_board_solo_s1', entries: [{ steamID: C1, score: v.packEndlessScore(20, 0), details: [0, BUILD] }] },
    { id: CB.over, name: 'endless_board_overall', entries: [] }, { id: BOARD.duo, name: 'endless_classic_duo', entries: [] }, { id: BOARD.solo, name: 'endless_classic_solo', entries: [] }];
  return H.shardBoards(recs, boards);
};
const casRun = (files, env, script) => H.runCron(casWorld(), Object.assign({ REISSUE_FILE: casList() }, files || {}), env, script, 'reissue-list');
const casTo = (r, sid) => H.postsOf(r, CB.solo, sid);
const casUp = (r) => { const p = casTo(r, C1); return p.length === 1 && p[0].score === v.packEndlessScore(186, 0) && J(p[0].details) === J([0, BUILD]); };
const casQuiet = (r, sids) => sids.every((s) => casTo(r, s).length === 0);
const casNoXp = (r) => [C1, C2, C3, C4].every((s) => xpTo(r, s).length === 0);
{
  const dry = casRun(null, { APPLY_MMR: '0' });
  T('[4b] the dry run prints the lines, writes and keeps nothing', dry.code === 0 && /reissue c-up: .* no xp; casual solo ladder 176\d{4} -> 1860000 \(depth 186\) \(W397\)/.test(dry.out) && dry.posts.filter((p) => /SetLeaderboardScore/.test(p.url)).length === 0 && J(rxOf(dry)) === '{}', dry.out.slice(-1500));
  const r = casRun();
  T('[4b] his row at 176 -> 186: one write, the bank 0, the build of his row kept', r.code === 0 && casUp(r), J(casTo(r, C1)) + r.out.slice(-1500));
  T('[4b] a row at 186 with a bank stands (not lowered to the bare 186); no row -> written, build 0', casQuiet(r, [C2]) && casTo(r, C3).length === 1 && casTo(r, C3)[0].score === v.packEndlessScore(12, 0) && J(casTo(r, C3)[0].details) === J([0, 0]), J([casTo(r, C2), casTo(r, C3)]));
  T('[4b] no XP moves; an entry that asks for xp too is not read at all', casNoXp(r) && casQuiet(r, [C4]) && J(Object.keys(rxOf(r)).sort()) === J(['c-high', 'c-new', 'c-up']) && rxOf(r)['c-up'].xp === 0 && rxOf(r)['c-up'].b === 1860000 && rxOf(r)['c-high'].b === 0, J(rxOf(r)));
  T('[4b] the season twin and the classic ladders are not written', [CB.twin, BOARD.solo, BOARD.duo].every((b) => [C1, C2, C3].every((s) => H.postsOf(r, b, s).length === 0)));
  const ov = H.postsOf(r, CB.over, C1);
  T('[4b] the composite casual ladder follows in the same run (186, one player)', ov.length === 1 && ov[0].score === 18600 && J(ov[0].details) === J([18600, BUILD, 1]), J(ov));
  const s1 = casRun(null, { SEASON_NOW: '2027-01-03T04:00:00Z' });
  T('[4b] inside season 1: the lifetime row is raised, his season row is not', s1.code === 0 && casUp(s1) && H.postsOf(s1, CB.twin, C1).length === 0, s1.code + ' ' + J(casTo(s1, C1)) + s1.out.slice(-1500));
  const un = casRun(null, { STUB_THROW: J(['RequestAroundUser&steamid=' + C1 + '&leaderboardid=' + CB.solo + '&']) });
  T('[4b] his ladder row not read: that entry waits (no write, not done), the others go on; the next run raises it', un.code === 0 && casQuiet(un, [C1]) && !rxOf(un)['c-up'] && !!rxOf(un)['c-new'] && /reissue c-up: .* casual solo row read failed .* waits/.test(un.out)
    && casUp(casRun(H.advance(un.state, 5 * 60000))), un.code + un.out.slice(-1200));
  const nw = casRun(null, { STUB_FAIL_POST: J({ endless_board_solo: 500 }) }), nw2 = casRun(H.advance(nw.state, 5 * 60000));
  T('[4b] the ladder write failed: the entry is done, the row owed is written by the next run', nw.code === 0 && !!rxOf(nw)['c-up'] && nw2.code === 0 && casUp(nw2) && !/reissue c-/.test(nw2.out), J(casTo(nw2, C1)) + nw2.out.slice(-1200));
  const again = casRun(H.advance(r.state, 5 * 60000));
  T('[4b] the next run writes nothing again (rx), also over a board that still reads 176', again.code === 0 && casQuiet(again, [C2, C3]) && !/reissue c-/.test(again.out) && Object.keys(rxOf(again)).length === 3, J(casTo(again, C1)) + again.out.slice(-800));
}
// ---- [5] wiring ----
{
  const SRC = H.SRC;
  const iStep = SRC.indexOf('const rl = loadReissue(REISSUE_FILE, KEY_CHANNEL, nowMs);');
  T('[5] the step sits after the settle loop (the likes lane) and before the dry-run return and the write-ahead save', iStep > SRC.indexOf('await processLikes(likeKeys, xpId ? xpState : null);')
    && SRC.indexOf("if (!APPLY_MMR) { console.log('APPLY_MMR=0 dry-run, nothing written'); return; }", iStep) < SRC.indexOf('// ---- O124 seedcap corrections', iStep) && iStep < SRC.indexOf('const saveSettled = (checkpoint) => {'));
  T('[5] a failing per-account ladder read leaves the entry (try / catch -> waits, before any XP)', /try \{ const en = await readUserEntry\(F\.id, sid, 'reissue ' \+ fl\)[^\n]*\}\n\s*catch \(err\) \{ nWait\+\+;[^\n]*-- waits \(W397\)'\); continue; \}/.test(SRC)
    && SRC.indexOf("catch (err) { nWait++;") < SRC.indexOf('const bm = xpBoostMult(xpLevelOf(xp[sid] | 0), !!(spSet && spSet.has(sid)));'));
  T('[5] the writes go through the settle\'s own pools (changedXp + the classic ladder pools: write-ahead, retries)', /if \(st\.gain > 0\) \{ xp\[sid\] = was \+ st\.gain; changedXp\[sid\] = xp\[sid\]; \}/.test(SRC) && /F\.changed\[sid\] = e\.team \?/.test(SRC));
  T('[5] a row left alone is logged by what the target was held against (his row or this run\'s best); the build looks at this run\'s write first', SRC.indexOf('const stands = F ? Math.max(row == null ? -1 : row, F.best[sid] == null ? -1 : F.best[sid]) : -1;') > 0
    && SRC.indexOf("'row ' + stands + ' already at or above depth '") > 0 && SRC.indexOf("build = reissueBuild(F.changed[sid], en);") > 0);
  T('[5] casual-solo names the casual one-player pool (its best map, its write pool, its board), no season one', SRC.indexOf("e.board === 'casual-solo' ? { id: enSoloId, best: endlessSoloBest, changed: changedEndlessSolo, name: ENDLESS_LB_SOLO } : null;") > 0);
  T('[5] the done mark lives in the chain memory saved with the settle (saveSettled -> saveSolo)', /\(soloState\.rx = soloState\.rx \|\| \{\}\)\[e\.id\] = \{ t: nowMs, xp: st\.gain, b: st\.packed \};/.test(SRC) && /saveSolo\(soloState, nowMs\);\n\s*saveConfessions/.test(SRC));
}
// ---- [6] mutations ----
const ROOT = H.ROOT.replace(/\\/g, '/');
function mutant(pairs) {
  let m = H.SRC;
  for (const [g, b] of pairs) { if (m.indexOf(g) < 0) throw new Error('mutation anchor missing: ' + g.slice(0, 80)); m = m.split(g).join(b); }
  m = m.replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/__dirname/g, J(ROOT));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reissue-list-mut-'));
  const p = path.join(dir, 'validate.js'); fs.writeFileSync(p, m);
  return { path: p, mod: () => { delete require.cache[p]; return require(p); }, done: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} } };
}
{
  const pure = [
    ['the channel gate dropped', [["if (!j || j.v !== 1 || !channel || String(j.channel || '') !== String(channel)) return null;", 'if (!j || j.v !== 1) return null;']], (m) => m.loadReissue(REAL, 'demo', T_LIST) !== null],
    ['until ignored', [['if (!(until > nowMs)) return null;\n  const ents', 'const ents']], (m) => m.loadReissue(REAL, 'ea', UNTIL + 86400000) !== null],
    ['the x0.5 of classic dropped', [['Math.round(computeXpEndless(xp[0], xp[1], bm) * CLASSIC.XP_MUL)', 'Math.round(computeXpEndless(xp[0], xp[1], bm))']], (m) => m.reissueXpGain([15, 40], 1) !== 113],
    ['KeepBest dropped (the target written over a higher row)', [['return { gain, packed: packed > have ? packed : 0 };', 'return { gain, packed };']], (m) => m.reissueStep({ xp: [15, 44], board: 'classic-duo', depth: 44 }, m.packClassicScore(50, 0), null, 1).packed !== 0],
    ['casual-solo takes xp (paid as classic)', [["    if (board === 'casual-solo' && e.xp != null) continue;\n", '']], (m) => !!m.loadReissue(listAt(Object.assign(good(), { entries: { x: { pid: P(5), xp: [2, 9], board: 'casual-solo', depth: 9 } } }), 'mx'), 'ea', NOW)],
    ['the build on the board over the one this run writes', [["((ch && ch.build) || (en && decodeDetails(en.detailData)[1]) || 0)", "((en && decodeDetails(en.detailData)[1]) || (ch && ch.build) || 0)"]], (m) => m.reissueBuild({ build: 7 }, { detailData: '0000000009000000' }) !== 7],
    ['the duo team check dropped', [['team[0] !== team[1] && team.indexOf(e.pid) >= 0', 'true']], (m) => !!m.loadReissue(listAt(Object.assign(good(), { entries: { x: { pid: P(5), board: 'classic-duo', depth: 9, team: [P(6), P(7)] } } }), 'mt'), 'ea', NOW)],
  ];
  for (const [name, pairs, isRed] of pure) {
    const mu = mutant(pairs);
    let red = false;
    try { red = !!isRed(mu.mod()); } catch (e) { red = true; } finally { mu.done(); }
    T('[6] mutation "' + name + '" is caught', red);
  }
  const e2e = [
    ['once only dropped (every entry every run)', [['const open = rl ? rl.entries.filter((e) => !rx[e.id]) : [];', 'const open = rl ? rl.entries.slice() : [];']],
      (p) => { const r = run(null, null, null, p); const a = run(null, H.advance(r.state, 5 * 60000), null, p); return xpTo(a, S4).length > 0; }],
    ['the done mark not kept', [['(soloState.rx = soloState.rx || {})[e.id] = { t: nowMs, xp: st.gain, b: st.packed };', '']],
      (p) => { const r = run(null, null, null, p); const a = run(null, H.advance(r.state, 5 * 60000), null, p); return xpTo(a, S4).length > 0; }],
    ['the ban check dropped', [["if (bans && bans.has(sid)) { nWait++; console.log(tag + ' fully banned -- waits (W397)'); continue; }", '']], (p) => xpTo(run({ ban: [S4] }, null, null, p), S4).length > 0],
    ['casual-solo written to the classic pool', [["{ id: enSoloId, best: endlessSoloBest, changed: changedEndlessSolo, name: ENDLESS_LB_SOLO } : null;", '{ id: enClassicSoloId, best: endlessClassicSoloBest, changed: changedEndlessClassicSolo, name: ENDLESS_LB_CLASSIC_SOLO } : null;']], (p) => !casUp(casRun(null, null, p))],
    ['casual-solo writes the season twin', [["changed: changedEndlessSolo, name: ENDLESS_LB_SOLO } : null;", "changed: new Proxy({}, { set: (o, k, w) => { changedEndlessSolo[k] = w; changedEndlessSoloSeason[k] = w; return true; } }), name: ENDLESS_LB_SOLO } : null;"]],
      (p) => { const r = casRun(null, { SEASON_NOW: '2027-01-03T04:00:00Z' }, p); return r.code === 0 && H.postsOf(r, CB.twin, C1).length > 0; }],
    ['the build of his row dropped', [["if (e.board === 'casual-solo') build = reissueBuild(F.changed[sid], en);", '']], (p) => !casUp(casRun(null, null, p))],
    ['KeepBest dropped on the casual ladder', [['return { gain, packed: packed > have ? packed : 0 };', 'return { gain, packed };']], (p) => casTo(casRun(null, null, p), C2).length > 0],
    ['the casual done mark not kept', [['(soloState.rx = soloState.rx || {})[e.id] = { t: nowMs, xp: st.gain, b: st.packed };', '']], (p) => { const r = casRun(null, null, p); const a = casRun(H.advance(r.state, 5 * 60000), null, p); return /reissue c-/.test(a.out); }],
    ['the teammate check dropped (a duo row without its team)', [[" || (e.team || []).some((p) => !sidOf[p])) { nWait++;", ') { nWait++;']], (p) => { const r = run({ noXp: [S3] }, null, null, p); return xpTo(r, S2).length > 0; }],
    ['the dry run keeps the step (the step after the dry-run return)', [["  if (!APPLY_MMR) { console.log('APPLY_MMR=0 dry-run, nothing written'); return; }\n", ''], ['  // W397: the one-shot reissue list (REISSUE_FILE, loadReissue)', "  if (!APPLY_MMR) { console.log('APPLY_MMR=0 dry-run, nothing written'); return; }\n  // W397: the one-shot reissue list (REISSUE_FILE, loadReissue)"]],
      (p) => !/reissue r-solo: /.test(run(null, null, { APPLY_MMR: '0' }, p).out)],
  ];
  for (const [name, pairs, isRed] of e2e) {
    const mu = mutant(pairs);
    let red = false;
    try { red = !!isRed(mu.path); } catch (e) { red = true; console.log('    (' + (e && e.message) + ')'); } finally { mu.done(); }
    T('[6] mutation "' + name + '" is caught by the e2e run', red);
  }
}

try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
if (failN) { console.log('FAIL (reissue-list): ' + failN); process.exit(1); }
console.log('ALL PASS (reissue-list)');
