'use strict';
// O1224 (2026-12-06): a read of an endless best board from a copy behind this job's own last write no longer sends a player's best
// backwards. The settle writes a best only above the row it reads; Steam answers a read from one of several copies of a board (O481,
// O1220), and a bulk read's pages can come from different copies -- a read behind the last write (or one that missed him: no row)
// took a shallower run of his as a new best and its ForceUpdate went over the deeper one. Now the backlog (PENDING_WRITES_FILE)
// keeps his last landed best per board (el = { [board]: { v, t } }) for EB_LAST_HOLD_MS (30 min); after the bulk reads a row
// below it, or none, is taken as that value for the run's readers (the best map only, never written again).
// Over the REAL validate.js main() against an offline board stub whose endless boards carry over from run to run (each landed
//   ForceUpdate applied, a delete removes the row); a step can read a copy of some rows from before (LAG: board -> sid -> row | null)
//   [1] units: ebLastLive, prunePendingWrites (el past the hold dropped, a live one kept), pwMapNames seals the keys of el
//   [2] no row in the copy read: the shallower run is not written, A keeps his deeper best, one [stale-read] endless line;
//       [2b] the hold off (EB_LAST_HOLD_MS=0, the job before O1224): the shallower run goes over it
//   [3] an older row in the copy read (lower than the kept write): the same
//   [4] a row above the kept write (written by something else): taken as read
//   [5] the kept write past the hold: not used (the shallower run goes over it, as before)
//   [6] a fully banned account with no row in the read: not filled in; [6b] not banned: filled in
//   [7] a seedcap correction that deletes the row drops the kept write: a later honest run between the two is written
//   [8] the normal path (no copy behind): every endless best write byte for byte what it is with the hold off
//   [9] season 1 + the cup open: this week's board behind the write -- the weekly best not sent backwards either
//   [10] mutants: not laid (the call taken away) -> [2] red; nothing kept (the keep taken away) -> [2] red; the seedcap drop taken
//        away -> [7] red
//   [11] wiring pins
// State isolation is structural (every *_FILE var scanned and redirected, cwd = temp dir), like test/endless-best-owed.js.
const { spawnSync } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB.concat(['SEASON_NOW', 'ENDLESS_LB', 'ENDLESS_COMP_LB_DUO', 'EB_LAST_HOLD_MS', 'PAGE_CAP'])) delete process.env[k];
process.env.STATE_SALT = 's';
const v = require(H.VALIDATE);

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const eq = (label, got, want) => T(label + ' = ' + JSON.stringify(got), JSON.stringify(got) === JSON.stringify(want), 'EXPECT ' + JSON.stringify(want));
const SRC = H.SRC, FILE_VARS = H.FILE_VARS;

const S0_NOW = '2026-10-01T12:00:00Z', S1_NOW = '2027-01-10T12:00:00Z', WEEK = v.cupWeekId(Date.parse(S1_NOW));   // S1_NOW: inside season 1 of the rules-4 season table (2026-12-31 .. 2027-02-02); 2099 is past season 2 there
const EN = 15, COMP2 = 16, OV_CAS = 31, COMP2_S1 = 24, COMP2_W = 25, BAN = 9;
const BEST = { [EN]: 'endless_board', [COMP2]: 'endless_comp_duo', [OV_CAS]: 'endless_board_overall', [COMP2_S1]: 'endless_comp_duo_s1', [COMP2_W]: v.cupWeekBoardName('endless_comp_duo', WEEK) };
const STUB = [
  "const fs = require('fs');",
  "const FX = JSON.parse(fs.readFileSync(process.env.STUB_FIXTURE, 'utf8'));",
  'const byId = {}; for (const b of FX.boards) byId[String(b.id)] = b;',
  'let nextId = 90000;',
  'const resp = (o, st) => { const t = JSON.stringify(o); return { ok: (st || 200) < 400, status: st || 200, text: async () => t }; };',
  'global.fetch = async (url, init) => {',
  '  const u = String(url);',
  "  if (init && init.method === 'POST') {",
  "    const body = String(init.body || '');",
  "    fs.appendFileSync(process.env.STUB_LOG, JSON.stringify({ url: u, body }) + '\\n');",
  '    if (/FindOrCreateLeaderboard/.test(u)) {',
  "      const nm = decodeURIComponent((/(?:^|&)name=([^&]*)/.exec(body) || [])[1] || '');",
  '      const had = FX.boards.find((b) => b.name === nm);',
  '      return resp({ result: { result: 1, leaderboard: { leaderBoardID: had ? had.id : nextId++ } } });',
  '    }',
  '    return resp({ result: { result: 1 } });',
  '  }',
  '  if (/GetLeaderboardsForGame/.test(u)) return resp({ response: { leaderboards: FX.boards.map(b => ({ id: b.id, name: b.name, entries: b.entries.length })) } });',
  '  if (/GetLeaderboardEntries/.test(u)) {',
  '    const bid = /leaderboardid=([0-9]+)/.exec(u)[1], b = byId[bid];',
  '    let ents = b ? b.entries : [];',
  '    const around = /RequestAroundUser/.test(u) ? /steamid=([0-9]+)/.exec(u)[1] : null;',
  '    if (around) ents = ents.filter(e => String(e.steamID) === around);',
  '    const rs = /rangestart=([0-9]+)/.exec(u);',
  '    if (!around && rs && Number(rs[1]) > 1) ents = [];',
  "    return resp({ leaderboardEntryInformation: { leaderboardEntries: ents.map(e => ({ steamID: String(e.steamID), score: e.score | 0, detailData: e.detailData || '' })) } });",
  '  }',
  '  return resp({});',
  '};',
].join('\n');
const hexLE = H.hexLE;
function runCron(script, boards, files, envExtra) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stale-endless-read-'));
  try {
    const stub = path.join(dir, 'stub.js'); fs.writeFileSync(stub, STUB);
    const fxPath = path.join(dir, 'fx.json'); fs.writeFileSync(fxPath, JSON.stringify({ boards }));
    const logPath = path.join(dir, 'post.log'); fs.writeFileSync(logPath, '');
    const sumPath = path.join(dir, 'summary.md'); fs.writeFileSync(sumPath, '');
    const stateEnv = {};
    for (const k of FILE_VARS) stateEnv[k] = path.join(dir, k.toLowerCase() + '.json');
    for (const k of Object.keys(files || {})) if (stateEnv[k]) fs.writeFileSync(stateEnv[k], JSON.stringify(files[k]));
    const e = H.childEnv({
      STEAM_PUBLISHER_KEY: 'k', APPID: '1', LB_PREFIX: 'shard_', RANKED_LB: 'rating', LP_LB: 'points', XP_LB: 'progress', STATE_SALT: 's',
      SEASON_NOW: S0_NOW, STUB_FIXTURE: fxPath, STUB_LOG: logPath, CONCURRENCY: '1', STRICT_BOARDS: '0', READ_RETRY_MS: '0', GITHUB_STEP_SUMMARY: sumPath,
    }, stateEnv, envExtra || {});
    const r = spawnSync(process.execPath, ['-r', stub, script || H.VALIDATE], { env: e, encoding: 'utf8', cwd: dir, timeout: 120000 });
    const posts = fs.readFileSync(logPath, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
    const state = {};
    for (const k of FILE_VARS) { try { state[k] = JSON.parse(fs.readFileSync(stateEnv[k], 'utf8')); } catch (err) {} }
    if (state.PENDING_WRITES_FILE) state.PENDING_WRITES_FILE = v.pwMapNames(state.PENDING_WRITES_FILE, v.pwOpenName, 's');   // O807: board names sealed on disk
    return { code: r.status, out: (r.stdout || '') + (r.stderr || ''), posts, state, summary: fs.readFileSync(sumPath, 'utf8') };
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (err) {} }
}
// the chain memories and the backlog's times age by the step between runs (H.advance, el included; the waiting bests ew here)
function advance(state, ms) {
  const files = H.advance(state, ms);
  const so = files.SOLO_FILE;
  if (so && so.wait) for (const k of Object.keys(so.wait)) if (so.wait[k] && so.wait[k].t0) so.wait[k].t0 -= ms;
  const pw = files.PENDING_WRITES_FILE;
  if (pw) for (const k of Object.keys(pw)) { const m = pw[k] && pw[k].ew; if (m) for (const b of Object.keys(m)) if (m[b] && m[b].t) m[b].t -= ms; }   // (el: H.advance)
  return files;
}
const SID = H.SID, sidPair = H.sidPair, SEED = 9, MIN = 60000;
function rec7(hash, seat, ros, sd, ed, flags, sc, season, seed) {
  const d = [0xB1, 3, 7, hash | 0, seed || SEED, seat, 0, 0, ros.length, 900];
  for (let i = 0; i < ros.length; i++) d.push(sc[i] | 0);
  d.push(0);
  for (const s of ros) { const p = sidPair(s); d.push(p[0], p[1]); }
  d.push(sd | 0, ed | 0, 0, 0, season | 0, flags | 0);
  return d;
}
function start7(hash, seat, ros, seed) {
  const d = [0xB2, 1, 7, hash | 0, seed || SEED, seat, 0, 0, ros.length, 0];
  for (let i = 0; i < ros.length; i++) d.push(0);
  d.push(0);
  for (const s of ros) { const p = sidPair(s); d.push(p[0], p[1]); }
  return d;
}
const SEG_COMP = 8;
function world(opt) {
  const w = { recs: [], b: {}, state: null, log: [], hn: 0x6a10, script: (opt && opt.script) || null, env: (opt && opt.env) || {}, files: (opt && opt.files) || null, bans: (opt && opt.bans) || null };
  for (const id of Object.keys(BEST)) w.b[id] = {};
  return w;
}
// the boards a step reads: the world's rows, with `lag` (board -> sid -> row | null) laid over them -- a copy from before
function boardsOf(w, lag) {
  const boards = [];
  for (let i = 0; i < 50; i++) boards.push({ id: 1000 + i, name: 'shard_' + i, entries: [] });
  const used = {};
  for (const r of w.recs) { used[r.sid] = used[r.sid] || 0; boards[used[r.sid]++].entries.push({ steamID: r.sid, score: 1, detailData: hexLE(r.d) }); }
  boards.push({ id: 5, name: 'progress', entries: [] }, { id: 8, name: 'cp_bank', entries: [SID(1), SID(2)].map(s => ({ steamID: s, score: 1000 })) },
    { id: 10, name: 'report_box', entries: [] }, { id: 6, name: 'rating', entries: [] }, { id: 7, name: 'points', entries: [] },
    { id: 40, name: 'version_gate', entries: [{ steamID: SID(777), score: 2026100101 }] });
  if (w.bans) boards.push({ id: BAN, name: 'ban_board', entries: w.bans.map((s) => ({ steamID: s, score: 1, detailData: hexLE([0, 0]) })) });
  for (const id of Object.keys(BEST)) {
    const rows = Object.assign({}, w.b[id]);
    const lg = lag && lag[id];
    if (lg) for (const s of Object.keys(lg)) { if (lg[s] == null) delete rows[s]; else rows[s] = { score: lg[s], hex: '' }; }
    boards.push({ id: Number(id), name: BEST[id], entries: Object.keys(rows).map((s) => ({ steamID: s, score: rows[s].score | 0, detailData: rows[s].hex || '' })) });
  }
  return boards;
}
const bodyHex = (body) => { const m = /(?:^|&)details=((?:%[0-9a-f]{2})+)/i.exec(body); return m ? m[1].split('%').filter(Boolean).join('') : ''; };
function step(w, ms, lag, envExtra) {
  if (w.state && w.state.__failed) return null;
  const files = w.state ? advance(w.state, ms) : w.files;
  const r = runCron(w.script, boardsOf(w, lag), files, Object.assign({}, w.env, envExtra || {}));
  w.log.push(r);
  if (r.code !== 0) { w.state = { __failed: true }; return r; }
  w.state = r.state;
  for (const p of r.posts) {
    const bid = (/leaderboardid=([0-9]+)/.exec(p.body) || [])[1], sid = (/steamid=([0-9]+)/.exec(p.body) || [])[1];
    if (!w.b[bid]) continue;
    if (/SetLeaderboardScore/.test(p.url)) w.b[bid][sid] = { score: Number(/score=(-?[0-9]+)/.exec(p.body)[1]), hex: bodyHex(p.body) };
    else if (/DeleteLeaderboardScore/.test(p.url)) delete w.b[bid][sid];
  }
  return r;
}
const A = SID(1), B = SID(2), ROS = [A, B];
// one co-op run of A and B (seat 0 = A) to depth ed: sighted by one step (paced), settled by the next (`gap` later, default 10 min);
//   o.lag = the copy the settling step reads. Returns its match key.
function run(w, flags, ed, sc, o) {
  o = o || {};
  const h = ++w.hn;
  w.recs.push({ sid: A, d: start7(h, 0, ROS, o.seed) }, { sid: B, d: start7(h, 1, ROS, o.seed) }, { sid: A, d: rec7(h, 0, ROS, o.sd | 0, ed, flags, sc, o.season, o.seed) }, { sid: B, d: rec7(h, 1, ROS, o.sd | 0, ed, flags, sc, o.season, o.seed) });
  step(w, o.sightGap || 5 * MIN, null, o.env);
  step(w, o.gap || 10 * MIN, o.lag || null, o.env);
  return h + '_' + (o.seed || SEED) + '_7';
}
const quiet = (w, n, env) => { for (let i = 0; i < n; i++) step(w, 5 * MIN, null, env); };
const fine = (w) => !(w.state && w.state.__failed) && w.log.every((r) => r.code === 0);
const row = (w, bid, s) => (w.b[bid][s] ? w.b[bid][s].score : null);
const outOf = (w) => w.log.map((r) => r.out).join('\n');
const writesOf = (r, bid, s) => r.posts.filter((p) => /SetLeaderboardScore/.test(p.url) && new RegExp('leaderboardid=' + bid + '(&|$)').test(p.body) && p.body.indexOf('steamid=' + s) >= 0).map((p) => Number(/score=(-?[0-9]+)/.exec(p.body)[1]));
const allWrites = (w, bid, s) => w.log.reduce((a, r) => a.concat(writesOf(r, bid, s)), []);
const elOf = (w, s) => ((((w.state && w.state.PENDING_WRITES_FILE) || {})[v.pid(s)]) || {}).el || null;
const staleN = (w) => (outOf(w).match(/\[stale-read\] endless /g) || []).length;
const P5 = v.packEndlessScore(5, 700), P3 = v.packEndlessScore(3, 350), P2 = v.packEndlessScore(2, 150), P7 = v.packEndlessScore(7, 900), P1 = v.packEndlessScore(1, 100);
const DEEP = [400, 300], SHALLOW = [200, 150], LOW = [100, 50], LOW1 = [60, 40], DEEPER = [500, 400];
const OFF = { EB_LAST_HOLD_MS: '0' };
// the course: a deep run (depth 5) lands, then a shallower run (depth 3) settles in a step that reads `lag`
function course(script, lag, env, gap) {
  const w = world({ script, env });
  run(w, 0, 5, DEEP);
  run(w, 0, 3, SHALLOW, { lag, gap });
  return w;
}
// mutants: validate.js with one part of the fix taken away
const CUT = {
  noLay: ['    await ebLastLay(byName);   // O1224: the last landed bests first (a read behind them takes them)\n', ''],
  noKeep: ['      ebLastKeep(k, name, w.s);   // O1224 (before the return below: most landed writes have no waiting write)\n', ''],
  noSeedcapDrop: ['          if (dC) ebLastDrop(sidC, dC.name);   // O1224: the kept last write goes with the row (whether or not the delete is known to have landed)\n', ''],
};
let mutN = 0;
function withMutant(key, fn) {
  const [from, to] = CUT[key];
  const n = SRC.split(from).length - 1;
  if (n !== 1) { bad('mutant ' + key + ': anchor found ' + n + ' times'); return; }
  const script = path.join(path.dirname(H.VALIDATE), '.mutant-stale-endless-read-' + process.pid + '-' + (++mutN) + '.js');
  fs.writeFileSync(script, SRC.split(from).join(to));
  try { fn(script); } finally { try { fs.unlinkSync(script); } catch (e) {} }
}

// ---- [1] units ----
{
  const now = 9e12, H30 = 30 * MIN;
  T('[1] ebLastLive: inside the hold yes, past it no, a malformed entry no', v.ebLastLive({ v: 5, t: now - H30 + 1 }, now) && !v.ebLastLive({ v: 5, t: now - H30 - 1 }, now) && !v.ebLastLive({ v: 'x', t: now }, now) && !v.ebLastLive(null, now) && !v.ebLastLive([1], now));
  const s = { a: { el: { endless_board: { v: 50001, t: now - H30 - 1 }, endless_comp_duo: { v: 30001, t: now - 5 } } }, b: { el: { endless_board: { v: 9, t: now - H30 - 1 } } }, c: { el: [1, 2] } };
  v.prunePendingWrites(s, now);
  eq('[1] prunePendingWrites: an el past the hold dropped (quietly), a live one kept, an emptied entry removed, a non-map el removed', s, { a: { el: { endless_comp_duo: { v: 30001, t: now - 5 } } } });
  const sealed = v.pwMapNames({ p: { el: { endless_board: { v: 1, t: 2 } } } }, v.pwSealName, 's');
  const k0 = Object.keys(sealed.p.el)[0];
  T('[1] pwMapNames seals the keys of el (O807) and opens them again', k0[0] === '~' && Object.keys(v.pwMapNames(sealed, v.pwOpenName, 's').p.el)[0] === 'endless_board', k0);
}

// ---- [2] no row in the copy read ----
const refW = course(null, null);
T('[2] (the reference: A ends at depth 5, the shallower run not written)', fine(refW) && row(refW, EN, A) === P5 && JSON.stringify(allWrites(refW, EN, A)) === JSON.stringify([P5]), JSON.stringify([row(refW, EN, A), allWrites(refW, EN, A)]));
{
  const w = course(null, { [EN]: { [A]: null } });
  eq('[2] the settling step reads a copy without A\'s row: the shallower run is not written, A keeps depth 5; the kept write is the depth-5 one', [fine(w), row(w, EN, A), allWrites(w, EN, A), elOf(w, A) && elOf(w, A).endless_board && elOf(w, A).endless_board.v], [true, P5, [P5], P5]);
  T('[2] logged and counted: one [stale-read] endless line for A, the summary row', staleN(w) === 1 && /\[stale-read\] endless endless_board [0-9a-f]{8}: read no row without the last write of this job \(50001, [0-9]+ s ago\) -> that write is his row \(O1224\)/.test(outOf(w))
    && /\| endless best rows read behind the last write of this job, that write taken instead \(\[stale-read\] endless, O1224\) \| 1 \|/.test(w.log[3].summary), outOf(w).split('\n').filter((l) => /stale-read/.test(l)).join(' | '));
  const off = course(null, { [EN]: { [A]: null } }, OFF);
  eq('[2b] the hold off (EB_LAST_HOLD_MS=0, the job before O1224): the shallower run goes over the deeper best', [fine(off), row(off, EN, A), allWrites(off, EN, A), elOf(off, A)], [true, P3, [P5, P3], null]);
}
// ---- [3] an older row in the copy ----
{
  const w = course(null, { [EN]: { [A]: P2 } });
  eq('[3] the copy shows an older, lower row of A (depth 2): A keeps depth 5', [fine(w), row(w, EN, A), allWrites(w, EN, A), staleN(w)], [true, P5, [P5], 1]);
  const off = course(null, { [EN]: { [A]: P2 } }, OFF);
  eq('[3b] hold off: the shallower run goes over it', [fine(off), row(off, EN, A)], [true, P3]);
}
// ---- [4] a row above the kept write ----
{
  const w = course(null, { [EN]: { [A]: P7 } });
  eq('[4] the copy shows a row above the kept write (another writer, deeper): taken as read, nothing written, no [stale-read]', [fine(w), allWrites(w, EN, A), staleN(w)], [true, [P5], 0]);
}
// ---- [5] past the hold ----
{
  const w = course(null, { [EN]: { [A]: null } }, null, 40 * MIN);
  eq('[5] the kept write is past the hold when the copy is read (the shallower run settles 45 minutes later): not used -- as before', [fine(w), row(w, EN, A), staleN(w)], [true, P3, 0]);
}
// ---- [6] banned ----
{
  const mk = (bans) => { const w = world({ bans }); run(w, 0, 5, DEEP); run(w, 0, 3, SHALLOW, { lag: { [EN]: { [A]: null } } }); return w; };
  const w = mk([A]);
  eq('[6] A fully banned and no row of his in the read (the sanctions job moved it off): not filled in from the kept write', [fine(w), staleN(w), /\[stale-read\] endless endless_board [0-9a-f]{8}/.test(outOf(w))], [true, 0, false]);
  const nb = mk([SID(55)]);
  eq('[6b] somebody else banned: A filled in', [fine(nb), staleN(nb), row(nb, EN, A)], [true, 1, P5]);
}
// ---- [7] a seedcap correction deletes the row: the kept write goes with it ----
{
  const C = SID(3), D = SID(4), SC = { SEEDCAP_ENFORCE: '1' };
  // A + B: an older run (depth 2), then the convicted run (depth 5, lands); the correction is applied in a run that settles a match of
  //   two other players (C + D); then A + B play an honest depth-3 run (between the two)
  const mk = (script) => {
    const w = world({ script });
    run(w, 0, 2, LOW);
    const key = run(w, 0, 5, DEEP);
    w.state.SC_STATE_FILE = { corrections: [{ id: 'co1224', m: key, seats: [0, 1] }] };
    const h = ++w.hn, R2 = [C, D];
    w.recs.push({ sid: C, d: start7(h, 0, R2) }, { sid: D, d: start7(h, 1, R2) }, { sid: C, d: rec7(h, 0, R2, 0, 1, 0, LOW1) }, { sid: D, d: rec7(h, 1, R2, 0, 1, 0, LOW1) });
    step(w, 2 * MIN, null, SC); step(w, 3 * MIN, null, SC);
    run(w, 0, 3, SHALLOW, { env: SC, sightGap: 2 * MIN, gap: 3 * MIN });
    return w;
  };
  const w = mk(null);
  const dels = w.log.reduce((a, r) => a + r.posts.filter((p) => /DeleteLeaderboardScore/.test(p.url) && p.body.indexOf('leaderboardid=' + EN + '&') >= 0 && p.body.indexOf('steamid=' + A) >= 0).length, 0);
  eq('[7] the convicted depth-5 row deleted, the kept write dropped with it; the honest depth-3 run afterwards is written', [fine(w), dels, row(w, EN, A)], [true, 1, P3]);
  withMutant('noSeedcapDrop', (m) => { const x = mk(m); eq('[7] mutant (the seedcap drop taken away): the kept convicted write stands in for the deleted row, the honest run is not written', [fine(x), row(x, EN, A) === P3], [true, false]); });
}
// ---- [8] the normal path ----
{
  const mkC = (env) => { const w = world({ env }); run(w, 0, 2, LOW); run(w, 0, 5, DEEP); run(w, 0, 3, SHALLOW); run(w, 0, 7, DEEPER); quiet(w, 1); return w; };
  const on = mkC(null), off = mkC(OFF);
  const wr = (w) => w.log.map((r) => r.posts.filter((p) => /SetLeaderboardScore|DeleteLeaderboardScore/.test(p.url) && Object.keys(BEST).some((b) => p.body.indexOf('leaderboardid=' + b + '&') >= 0)).map((p) => p.body.replace(/&details=[^&]*/, '') + '|' + bodyHex(p.body)));
  T('[8] no copy behind: every endless best / composite write byte for byte what it is with the hold off (5 runs, a quiet one)', fine(on) && fine(off) && JSON.stringify(wr(on)) === JSON.stringify(wr(off)) && staleN(on) === 0, JSON.stringify(wr(on)).slice(0, 300));
}
// ---- [9] season 1 + the cup open: this week's board ----
{
  const env = { SEASON_NOW: S1_NOW };
  const mk = (e) => { const w = world({ env: Object.assign({}, env, e || {}) }); run(w, SEG_COMP, 5, DEEP, { season: 1 }); run(w, SEG_COMP, 3, SHALLOW, { season: 1, seed: 11, lag: { [COMP2_W]: { [A]: null }, [COMP2]: { [A]: null }, [COMP2_S1]: { [A]: null } } }); return w; };
  const w = mk(), off = mk(OFF);
  eq('[9] the competitive duo lifetime / season / this week\'s boards all read behind: none of the three sent backwards', [fine(w), [COMP2, COMP2_S1, COMP2_W].map((b) => row(w, b, A))], [true, [P5, P5, P5]]);
  eq('[9b] hold off: all three go backwards', [fine(off), [COMP2, COMP2_S1, COMP2_W].map((b) => row(off, b, A))], [true, [P3, P3, P3]]);
}
// ---- [10] mutants ----
withMutant('noLay', (m) => { const x = course(m, { [EN]: { [A]: null } }); eq('[10] mutant (not laid): the shallower run goes over the deeper best', [fine(x), row(x, EN, A)], [true, P3]); });
withMutant('noKeep', (m) => { const x = course(m, { [EN]: { [A]: null } }); eq('[10] mutant (nothing kept): the shallower run goes over the deeper best', [fine(x), row(x, EN, A), elOf(x, A)], [true, P3, null]); });
// ---- [11] wiring pins ----
{
  const iLast = SRC.indexOf('    await ebLastLay(byName);'), iLay = SRC.indexOf('        ebLay(k, d, sid, row);'), iWeek = SRC.indexOf('  const cupWeekPut = (f, sid, packed, w) => {');
  T('[11] the kept writes are laid after every best board is read and before the waiting writes', iLast > iWeek && iLay > iLast);
  const after = SRC.slice(SRC.indexOf('  const ebAfter = (name, sid, w, landed) => {'), SRC.indexOf('    RUN.ebQueued = (RUN.ebQueued | 0) + 1;'));
  T('[11] ebAfter keeps every landed write, before its first return', after.indexOf('ebLastKeep(k, name, w.s);') > 0 && after.indexOf('ebLastKeep(k, name, w.s);') < after.indexOf('return;'));
  T('[11] the seedcap correction drops the kept write when it deletes a row (lifetime / season boards and the earlier weekly boards)', /if \(dC\) ebLastDrop\(sidC, dC\.name\);/.test(SRC) && /ebLastDrop\(sidC, wbName\);\n\s+const resW = await postForm/.test(SRC));
  T('[11] the classic repack of a quiet run skips a row with a kept write', /if \(sc !== was && !ebLastOf\(String\(e\.steamID\), name\)\) rows\.push/.test(SRC));
  T('[11] the backlog header documents el and the names are sealed', /\/\/   el: \{ \[board\]: \{ v, t \} \} -- the last endless best write of this job that LANDED/.test(SRC) && /if \(o\.el && typeof o\.el === 'object' && !Array\.isArray\(o\.el\)\) \{ const m = \{\}; for \(const b of Object\.keys\(o\.el\)\) m\[fn\(b, K\)\] = o\.el\[b\]; o\.el = m; \}/.test(SRC));
}

console.log('=== ' + (failN === 0 ? 'PASS' : 'FAIL') + ' -- ' + failN + ' fail (stale-endless-read) ===');
process.exit(failN === 0 ? 0 : 1);
