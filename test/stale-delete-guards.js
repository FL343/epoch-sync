'use strict';
// O1224 (2026-12-06): the steps that act on a read and cannot be taken back wait until the read cannot be behind a write.
//   [1] the cup: a week's verdict (taken from one read of its boards, kept for good) waits until the week has stood still
//       CUP_SETTLE_LAG_MS (30 min) -- the last runs of the week land on its boards minutes after midnight, and a read right then
//       can come from a copy behind them. 10 minutes after the week: not settled (logged); 40 minutes after: settled.
//       CUP_SETTLE_LAG_MS=0: right away (the job before). Mutant: the wait taken away -> settled at 10 minutes.
//   [2] the mute board: an automatic mute write or an expired row's delete goes only when his own row, read again right before,
//       is what the bulk read showed (the ops tool writes manual mutes there too): a bulk read behind a renewal -> no delete; his
//       own read failing -> no delete, the run goes on. Mutant: the check before the delete taken away -> the renewal deleted.
// Over the REAL validate.js main() (a quiet run) against the offline board stub (test/lib/settle-stub.js).
const path = require('path'), fs = require('fs');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB) delete process.env[k];
process.env.STATE_SALT = 's';
const v = require(H.VALIDATE);

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const eq = (label, got, want) => T(label + ' = ' + JSON.stringify(got), JSON.stringify(got) === JSON.stringify(want), 'EXPECT ' + JSON.stringify(want));
const SRC = H.SRC;

// ---- [1] the cup waits for the closed week to stand still ----
{
  const WK = v.cupWeekId(Date.parse('2026-12-07T00:10:00Z')), PREV = v.cupWeekBack(WK, 1), BEFORE = v.cupWeekBack(WK, 2);
  const solo0 = () => ({ runs: {}, wait: {}, ms: {}, held: {}, hist: {}, cup: { s: BEFORE, w: {} } });
  const at = (iso, env, script) => H.runCron(H.shardBoards([], []), { SOLO_FILE: solo0() }, Object.assign({ SEASON_NOW: iso }, env || {}), script || null, 'stale-delete-guards');
  const cupS = (r) => (((r.state.SOLO_FILE || {}).cup) || {}).s;
  const r10 = at('2026-12-07T00:10:00Z'), r40 = at('2026-12-07T00:40:00Z');
  eq('[1] 10 minutes after the week: not settled (cup.s stays on the week before); 40 minutes after: settled', [r10.code, cupS(r10), r40.code, cupS(r40)], [0, BEFORE, 0, PREV]);
  T('[1] logged: settled once its boards have stood still', new RegExp('cup: week ' + PREV + ' ended less than 30 min ago -- settled once its boards have stood still that long \\(O1224\\)').test(r10.out), r10.out.split('\n').filter((l) => /cup/.test(l)).join(' | '));
  const off = at('2026-12-07T00:10:00Z', { CUP_SETTLE_LAG_MS: '0' });
  eq('[1] CUP_SETTLE_LAG_MS=0: settled right away (the job before O1224)', [off.code, cupS(off)], [0, PREV]);
  const cut = "      if (cupEdition(wk) >= 1 && seasonNowMs() < cupWeekStart(cupNextWeek(wk)) + CUP_SETTLE_LAG_MS) {   // O1224: its boards still settling\n";
  T('[1] (mutant anchor found once)', SRC.split(cut).length === 2);
  const m = path.join(path.dirname(H.VALIDATE), '.mutant-stale-delete-guards-' + process.pid + '.js');
  fs.writeFileSync(m, SRC.split(cut).join("      if (false) {\n"));
  try { const rm = at('2026-12-07T00:10:00Z', null, m); eq('[1] mutant (no wait): settled 10 minutes after the week', [rm.code, cupS(rm)], [0, PREV]); }
  finally { try { fs.unlinkSync(m); } catch (e) {} }
}

// ---- [2] the mute board: a row is written / deleted only when his own read agrees with the bulk read ----
//   The ops tool writes manual mutes on the same board. A bulk read from a copy behind a renewal shows the old, expired row: its
//   delete would remove the renewed mute. X_LAG (as test/stale-grant-read.js) lays an older row over the bulk read only.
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
    if (info && Array.isArray(info.leaderboardEntries)) info.leaderboardEntries = info.leaderboardEntries.map((e) => (String(e.steamID) in lag ? Object.assign({}, e, { score: lag[String(e.steamID)] }) : e));
    const t = JSON.stringify(o);
    return { ok: r.ok, status: r.status, text: async () => t };
  };
  process.argv[1] = process.env.X_VALIDATE;
  require('module').runMain();
}
{
  const os = require('os');
  const LAGJS = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'stale-delete-guards-lag-')), 'lag.js');
  fs.writeFileSync(LAGJS, '(' + lagMain.toString() + ')();\n');
  const MUTE = 31, REP = 32, M = H.SID(5), FAR = 99999999;
  const boards = (until) => H.shardBoards([], [{ id: MUTE, name: 'chat_mute', entries: [{ steamID: M, score: until }] }, { id: REP, name: 'chat_report_box', entries: [] }]);
  const go = (until, lag, script) => H.runCron(boards(until), null, { X_LAG: JSON.stringify(lag || {}), X_VALIDATE: script || H.VALIDATE }, LAGJS, 'stale-delete-guards');
  const dels = (r) => r.posts.filter((p) => /DeleteLeaderboardScore/.test(p.url) && p.body.indexOf('leaderboardid=' + MUTE + '&') >= 0).length;
  const ref = go(1);
  eq('[2] (the reference: an expired row on the mute board is deleted)', [ref.code, dels(ref)], [0, 1]);
  const w = go(FAR, { rows: { [MUTE]: { [M]: 1 } } });
  eq('[2] the bulk read shows the old expired row, his own read the renewed mute: not deleted', [w.code, dels(w)], [0, 0]);
  T('[2] logged: left for the next run', /chat-mute: [0-9a-f]{8}: his row read again \(99999999\) is not the one the board read showed \(1\) -- left for the next run \(O1224\)/.test(w.out), w.out.split('\n').filter((l) => /chat-mute/.test(l)).join(' | '));
  const f = go(1, { failAround: [MUTE] });
  eq('[2] his own read failing: not deleted, the run ends normally', [f.code, dels(f)], [0, 0]);
  const cut = '          if (!(await muteSame(d.sid))) continue;   // O1224\n';
  T('[2] (mutant anchor found once)', SRC.split(cut).length === 2);
  const m = path.join(path.dirname(H.VALIDATE), '.mutant-stale-delete-guards-m-' + process.pid + '.js');
  fs.writeFileSync(m, SRC.split(cut).join(''));
  try { const rm = go(FAR, { rows: { [MUTE]: { [M]: 1 } } }, m); eq('[2] mutant (no check before the delete): the renewed mute deleted', [rm.code, dels(rm)], [0, 1]); }
  finally { try { fs.unlinkSync(m); } catch (e) {} try { fs.rmSync(path.dirname(LAGJS), { recursive: true, force: true }); } catch (e) {} }
  T('[2] the automatic mute write is checked the same way', /for \(const w of p\.writes\) \{\n\s+if \(!\(await muteSame\(w\.sid\)\)\) continue;   \/\/ O1224/.test(SRC));
}

console.log('=== ' + (failN === 0 ? 'PASS' : 'FAIL') + ' -- ' + failN + ' fail (stale-delete-guards) ===');
process.exit(failN === 0 ? 0 : 1);
