'use strict';
// O1224 (2026-12-06): the steps that act on a read and cannot be taken back wait until the read cannot be behind a write.
//   [1] the cup: a week's verdict (taken from one read of its boards, kept for good) waits until the week has stood still
//       CUP_SETTLE_LAG_MS (30 min) -- the last runs of the week land on its boards minutes after midnight, and a read right then
//       can come from a copy behind them. 10 minutes after the week: not settled (logged); 40 minutes after: settled.
//       CUP_SETTLE_LAG_MS=0: right away (the job before). Mutant: the wait taken away -> settled at 10 minutes.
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

console.log('=== ' + (failN === 0 ? 'PASS' : 'FAIL') + ' -- ' + failN + ' fail (stale-delete-guards) ===');
process.exit(failN === 0 ? 0 : 1);
