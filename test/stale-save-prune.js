'use strict';
// O1224 (2026-12-06, the user's call: decide by whether the player has played this season): the past-season prune of the competitive save boxes no longer deletes a save a player
// just wrote. After a season turn the first runs take the past-season rows 50 a box a run (1921 solo rows on 12-06: three hours and
// more) while players come back and save new runs; a bulk read from a copy behind such a save showed his old row, and its delete took
// the new save. An account with an endless record of this season on the run's shards is left alone (a competitive save is always
// written with a suspended segment record of that season); the rest are read again right before the delete; a run whose shard read
// is not complete prunes nothing. Self-contained (it goes with the season layer, the other O1224 parts separately).
//   [3] a settling run in season 1: the inactive row pruned, the active and the re-read rows kept; mutants: the season check / the
//       read before the delete taken away
// Over the REAL validate.js main() against the offline board stub (test/lib/settle-stub.js); X_LAG lays an older row over the bulk read.
const path = require('path'), fs = require('fs');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB) delete process.env[k];
process.env.STATE_SALT = 's';

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const eq = (label, got, want) => T(label + ' = ' + JSON.stringify(got), JSON.stringify(got) === JSON.stringify(want), 'EXPECT ' + JSON.stringify(want));
const SRC = H.SRC;
function lagMain() {
  const f0 = global.fetch, X = JSON.parse(process.env.X_LAG || '{}');
  global.fetch = async (url, init) => {
    const u = String(url);
    const m = /GetLeaderboardEntries/.test(u) && /leaderboardid=([0-9]+)/.exec(u);
    if (!m) return f0(url, init);
    const around = /RequestAroundUser/.test(u);
    if (around && (X.failAround || []).includes(Number(m[1]))) return { ok: false, status: 500, text: async () => '{"error":"injected"}' };
    const lag = (X.rows || {})[m[1]];
    if (!lag || around) return f0(url, init);
    const r = await f0(url, init);
    if (!r.ok) return r;
    const o = JSON.parse(await r.text()), info = o.leaderboardEntryInformation;
    const heads = (X.oldHead || {})[m[1]] || {};
    const hex = (arr) => arr.map((n) => { const b = ((n | 0) >>> 0).toString(16).padStart(8, '0'); return b.slice(6, 8) + b.slice(4, 6) + b.slice(2, 4) + b.slice(0, 2); }).join('');
    if (info && Array.isArray(info.leaderboardEntries)) info.leaderboardEntries = info.leaderboardEntries.map((e) => (String(e.steamID) in lag ? Object.assign({}, e, { score: lag[String(e.steamID)] }, heads[String(e.steamID)] ? { detailData: hex(heads[String(e.steamID)]) } : {}) : e));
    const t = JSON.stringify(o);
    return { ok: r.ok, status: r.status, text: async () => t };
  };
  process.argv[1] = process.env.X_VALIDATE;
  require('module').runMain();
}
// ---- [3] the past-season prune of the competitive save boxes (the user's call 2026-12-06: whether he played this season) ----
//   A settling run in season 1 (a co-op run of A and B). The solo save box holds past-season rows of
//   P  nothing this season: pruned
//   A  a season-1 co-op record and start on the shards: kept (his save may be newer than the copy read)
//   T  a season-1 solo record (one seat) on the shards, no start: kept
//   S  only a start first sighted this season, no record yet (a run started, saved before its first segment record was read): kept
//   R  the bulk read shows his old row, his own read his new season-1 save: kept
//   Mutants: the record evidence / the start evidence / the read before the delete taken away -> T / S / R deleted.
//   [4] the limits (the season grants and the heartbeat come right after): own reads capped a box a run; the first failed own read
//       ends the box; nothing once the run is SAVE_PRUNE_STOP_MS in. A mutant each.
{
  const os = require('os');
  const LAGJS = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'stale-save-prune-')), 'lag.js');
  fs.writeFileSync(LAGJS, '(' + lagMain.toString() + ')();\n');
  const S1_NOW = '2099-01-10T12:00:00Z', CUR = require('../validate.js').seasonAt(Date.parse(S1_NOW)) | 0, SBX = 41, A = H.SID(1), B = H.SID(2), P = H.SID(7), R = H.SID(8), Sx = H.SID(9), Tx = H.SID(10);
  const rec7 = (hash, seat, ros, sd, ed, sc) => { const d = [0xB1, 3, 7, hash, 9, seat, 0, 0, ros.length, 900]; for (const x of sc) d.push(x); d.push(0); for (const r of ros) d.push(...H.sidPair(r)); d.push(sd, ed, 0, 0, CUR, 0); return d; };
  const start7 = (hash, seat, ros) => { const d = [0xB2, 1, 7, hash, 9, seat, 0, 0, ros.length, 0]; for (let i = 0; i < ros.length; i++) d.push(0); d.push(0); for (const r of ros) d.push(...H.sidPair(r)); return d; };
  const recs = [{ sid: A, d: start7(0x7100, 0, [A, B]) }, { sid: B, d: start7(0x7100, 1, [A, B]) }, { sid: A, d: rec7(0x7100, 0, [A, B], 0, 5, [400, 300]) }, { sid: B, d: rec7(0x7100, 1, [A, B], 0, 5, [400, 300]) },
    { sid: Tx, d: rec7(0x7200, 0, [Tx], 0, 5, [500]) }, { sid: Sx, d: start7(0x7300, 0, [Sx]) }];
  const SB = (season) => [0xBA | (1 << 8), season, 0, 2026090601, 7, 9, 9, 9, 9];
  const boards = (more) => H.shardBoards(recs, [{ id: 5, name: 'progress', entries: [] }, { id: 8, name: 'cp_bank', entries: [] }, { id: 6, name: 'rating', entries: [] }, { id: 7, name: 'points', entries: [] }, { id: 10, name: 'report_box', entries: [] }, { id: 40, name: 'version_gate', entries: [{ steamID: H.SID(777), score: 2026100101 }] },
    { id: SBX, name: 'endless_save_box_solo', entries: [P, A, R, Sx, Tx].map((x) => ({ steamID: x, score: 1, details: SB(x === R ? CUR : CUR - 1) })).concat((more || []).map((x) => ({ steamID: x, score: 1, details: SB(CUR - 1) }))) }]);
  const go = (script, envX, more, lagX) => {
    const env = Object.assign({ SEASON_NOW: S1_NOW, X_VALIDATE: script || H.VALIDATE, X_LAG: JSON.stringify({}) }, envX || {});
    const r1 = H.runCron(boards(more), null, env, LAGJS, 'stale-save-prune');
    // the settling run: R's row in the bulk read is his old past-season save (a copy from before his new one)
    const lag2 = Object.assign({ rows: { [SBX]: { [R]: 1 } }, oldHead: { [SBX]: { [R]: SB(CUR - 1) } } }, lagX || {});
    return H.runCron(boards(more), r1.state ? H.advance(r1.state, 10 * 60000) : null, Object.assign({}, env, { X_LAG: JSON.stringify(lag2) }), LAGJS, 'stale-save-prune');
  };
  const delsOf = (r) => r.posts.filter((p) => /DeleteLeaderboardScore/.test(p.url) && p.body.indexOf('leaderboardid=' + SBX + '&') >= 0).map((p) => (/steamid=([0-9]+)/.exec(p.body) || [])[1]).sort();
  const w = go();
  if (w.code !== 0) console.log(w.out.slice(-2500));   // (the run's tail when it did not end normally)
  eq('[3] the settling run in season 1: only P\'s old row pruned; A, T (records), S (a start) and R (his own read) kept', [w.code, delsOf(w)], [0, [P]]);
  T('[3] logged: kept rows counted', /save box: 4 past-season row\(s\) kept this run -- played this season, or not past-season when read again \(O1224\)/.test(w.out), w.out.split('\n').filter((l) => /save box/.test(l)).join(' | '));
  const mut = (from, to, fn) => { T('[3] (mutant anchor found once)', SRC.split(from).length === 2); const m = path.join(path.dirname(H.VALIDATE), '.mutant-stale-save-prune-' + process.pid + '-' + Math.random().toString(36).slice(2) + '.js'); fs.writeFileSync(m, SRC.split(from).join(to)); try { fn(go(m)); } finally { try { fs.unlinkSync(m); } catch (e) {} } };
  const KEEP = '        if (seasonActive.has(String(e.steamID)) || seasonActiveP.has(pid(String(e.steamID)))) { nKept++; continue; }   // O1224: played this season\n';
  mut(KEEP, KEEP.replace('seasonActive.has(String(e.steamID)) || ', ''), (r) => eq('[3] mutant (no record evidence): T deleted (A still named by his start)', [r.code, delsOf(r)], [0, [P, Tx].sort()]));
  mut(KEEP, KEEP.replace(' || seasonActiveP.has(pid(String(e.steamID)))', ''), (r) => eq('[3] mutant (no start evidence): S deleted', [r.code, delsOf(r)], [0, [P, Sx].sort()]));
  mut("        if (!e2 || !h2 || (h2.seasonId | 0) >= (seasonId | 0)) {", "        if (!e2) {", (r) => eq('[3] mutant (no read before the delete): R\'s new save deleted', [r.code, delsOf(r)], [0, [P, R].sort()]));
  // ---- [4] the prune leaves the season grants and the heartbeat their time: own reads capped a box a run, the first failed own
  //   read ends the box, nothing more once the run is SAVE_PRUNE_STOP_MS in. P2: one more inactive past-season row.
  const P2 = H.SID(11);
  const mutX = (from, to, envX, lagX, fn) => { T('[4] (mutant anchor found once)', SRC.split(from).length === 2); const m = path.join(path.dirname(H.VALIDATE), '.mutant-stale-save-prune-' + process.pid + '-' + Math.random().toString(36).slice(2) + '.js'); fs.writeFileSync(m, SRC.split(from).join(to)); try { fn(go(m, envX, [P2], lagX)); } finally { try { fs.unlinkSync(m); } catch (e) {} } };
  const all = go(null, null, [P2]);
  eq('[4] (the reference with P2: P and P2 pruned)', [all.code, delsOf(all)], [0, [P, P2].sort()]);
  const capped = go(null, { SAVE_PRUNE_READS: '1' }, [P2]);
  T('[4] own reads capped (SAVE_PRUNE_READS=1): one row pruned this run, the rest next run', capped.code === 0 && delsOf(capped).length === 1 && /save box: 1 own reads this run -- the rest next run \(O1224\)/.test(capped.out), JSON.stringify(delsOf(capped)));
  mutX('        if (nRead >= SAVE_PRUNE_READS) {', '        if (false) {', { SAVE_PRUNE_READS: '1' }, null, (r) => eq('[4] mutant (no cap): both pruned', [r.code, delsOf(r)], [0, [P, P2].sort()]));
  const failed = go(null, null, [P2], { failAround: [SBX] });
  const nFail = (r) => (r.out.match(/his own row read failed -- this box waits for the next run \(O1224\)/g) || []).length;
  eq('[4] the first own read failing: nothing pruned, the box left after that one try, the run ends normally', [failed.code, delsOf(failed), nFail(failed)], [0, [], 1]);
  mutX(" his own row read failed -- this box waits for the next run (O1224)'); break; }", " his own row read failed -- this box waits for the next run (O1224)'); continue; }", null, { failAround: [SBX] }, (r) => T('[4] mutant (a failed read does not end the box): every row tried', r.code === 0 && nFail(r) >= 2, String(nFail(r))));
  const late = go(null, { SAVE_PRUNE_STOP_MS: '0' }, [P2]);
  T('[4] the run past the fence (SAVE_PRUNE_STOP_MS=0): nothing read or pruned, logged', late.code === 0 && delsOf(late).length === 0 && /past-season prune stopped: the run is [0-9]+ s in -- the rest next run \(O1224\)/.test(late.out), late.out.split('\n').filter((l) => /prune/.test(l)).join(' | '));
  mutX('  const pruneLate = () => Date.now() - (Number(RUN.t0) || Date.now()) >= SAVE_PRUNE_STOP_MS;', '  const pruneLate = () => false;', { SAVE_PRUNE_STOP_MS: '0' }, null, (r) => eq('[4] mutant (no fence): pruned anyway', [r.code, delsOf(r)], [0, [P, P2].sort()]));
  T('[3] a run whose shard read is not complete prunes nothing', /if \(sbxId && seasonId >= 1 && !shardsComplete\) \{ console\.log\(sbxLabel \+ ': shard read not complete this run -- no past-season prune \(O1224\)'\); continue; \}/.test(SRC));
  try { fs.rmSync(path.dirname(LAGJS), { recursive: true, force: true }); } catch (e) {}
}

console.log('=== ' + (failN === 0 ? 'PASS' : 'FAIL') + ' -- ' + failN + ' fail (stale-save-prune) ===');
process.exit(failN === 0 ? 0 : 1);
