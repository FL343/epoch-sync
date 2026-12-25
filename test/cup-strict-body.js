'use strict';
// ============================================================
// test/cup-strict-body.js -- a weekly cup board read that answers HTTP 200 without leaderboardEntryInformation (cloud deep audit
// DEEP-cupsettle, 2026-12-24). A settled week is kept for good (cup.s moves past it), so a family whose board read came back like
// that used to settle as a week nobody entered: no podium, no honor row, no title, nothing carried. Now such a read throws when the
// board listing shows the board holding rows (the record shards' rule, R1-B2-04) and the week is settled next run.
//   [1] the solo board of week V2_FROM answers 200 without entry information: the week waits (warned); the next clean run settles
//       it with its 40 entrants and podium
//   [2] a board the listing shows empty answering that way reads as before (nobody entered): a really empty board never holds a week
//   [3] CUP_STRICT_BODY=0: the old reading (the escape hatch)
//   [4] mutant: the weekly read without the strict options -> [1] red
// Usage: node test/cup-strict-body.js
// ============================================================
const fs = require('fs'), path = require('path');
const S = require('./lib/settle-stub.js');
for (const k of S.SCRUB) delete process.env[k];
process.env.RULES_CFG_FILE = path.join(require('os').tmpdir(), 'no-rules-cfg-' + process.pid, 'rules-cfg.json');
process.env.STATE_SALT = 's';
const v = require(path.join(__dirname, '..', 'validate.js'));

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };
const C = v.CUP, SID = S.SID, WEEK_MS = 7 * 86400000;
const wkAdd = (w, k) => v.cupWeekId(v.cupWeekStart(w) + k * WEEK_MS);
const midweek = (w) => new Date(v.cupWeekStart(w) + 2.5 * 86400000).toISOString();
const team = (sids, score) => [score | 0, 0].concat(v.teamBlock(sids));
const FAM = { 1: 'endless_comp_solo', 2: 'endless_comp_duo', 3: 'endless_comp_trio', 4: 'endless_comp_quad' };
const W1 = C.V2_FROM, W0 = wkAdd(W1, -1);
function world() {
  const b = [
    { id: 5, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] }, { id: 7, name: 'points', entries: [] },
    { id: 8, name: 'cp_bank', entries: [] }, { id: 9, name: 'trust_tier', entries: [] }, { id: 10, name: 'report_box', entries: [] },
    { id: 15, name: 'endless_board', entries: [] }, { id: 11, name: 'endless_board_trio', entries: [] }, { id: 12, name: 'endless_board_quad', entries: [] },
    { id: 14, name: 'endless_comp_solo', entries: [] }, { id: 16, name: 'endless_comp_duo', entries: [] }, { id: 13, name: 'endless_comp_trio', entries: [] }, { id: 17, name: 'endless_comp_quad', entries: [] },
    { id: 40, name: 'version_gate', entries: [{ steamID: SID(777), score: 2026100101, details: [] }] },
    { id: 50, name: 'endless_cup', entries: [] }, { id: 51, name: 'endless_cup_honor', entries: [] }, { id: 52, name: 'endless_cup_hall', entries: [] },
  ];
  [W0, W1].forEach((w, i) => { for (const pc of [1, 2, 3, 4]) b.push({ id: 5000 + i * 10 + pc, name: FAM[pc] + '_w' + w, entries: [] }); });   // (ids clear of the shard boards')
  const put = (bd, sid, score, det) => { bd.entries.push({ steamID: sid, score, details: det || [score, 0] }); };
  const wb = (wk, pc) => b.find((x) => x.name === FAM[pc] + '_w' + wk);
  for (let i = 0; i < C.THR_SOLO; i++) put(wb(W0, 1), SID(100 + i), 1000 - i);
  for (let i = 0; i < C.THR_SOLO; i++) put(wb(W1, 1), SID(200 + i), 1000 - i);
  for (let i = 0; i < 10; i++) { const a = SID(400 + 2 * i), c = SID(401 + 2 * i), s = 600 - i; put(wb(W1, 2), a, s, team([a, c], s)); put(wb(W1, 2), c, s, team([a, c], s)); }
  return b;
}
const env = { SEASON_NOW: midweek(wkAdd(W1, 1)) };
const solo0 = () => ({ runs: {}, wait: {}, ms: {}, held: {}, hist: {}, cup: { s: wkAdd(W0, -1), w: {} } });
const cupOf = (r) => ((r.state.SOLO_FILE || {}).cup) || {};
const MAL = (pc, wk) => JSON.stringify({ [FAM[pc] + '_w' + wk]: true });
const run = (boards, solo, extra, script) => S.runCron(S.shardBoards([], boards), { SOLO_FILE: solo }, Object.assign({}, env, extra || {}), script || null, 'cup-strict-body');
const B = world();

console.log('-- [1] a 200 without entry information on a board the listing shows with rows --');
const r1 = run(B, solo0(), { STUB_MALFORMED: MAL(1, W1) });
const c1 = cupOf(r1);
T('[1] the run exits 0; week V2_FROM - 1 settled, week V2_FROM not (it waits)', r1.code === 0 && c1.s === W0 && !(c1.w || {})[W1], 'settled up to ' + c1.s);
T('[1] warned: the read failed, settled next run', /cup: week \d+ read failed \(.*without entry information.*\) -- settled next run/.test(r1.out));
const r1b = run(B, r1.state.SOLO_FILE, {});
const v1 = (cupOf(r1b).w || {})[W1] || {};
T('[1] the next clean run settles it: 40 solo entrants held, podium and 4th place, duo held', r1b.code === 0 && cupOf(r1b).s === W1 && JSON.stringify(v1.n) === '[40,10,0,0]' && JSON.stringify(v1.h) === '[1,1,0,0]' && v1.pod[1] && v1.pod[1].length === 3 && v1.p4 && v1.p4[1] && v1.p4[1].length === 1, JSON.stringify(v1).slice(0, 200));

console.log('-- [2] a board the listing shows empty --');
{
  const B2 = JSON.parse(JSON.stringify(B));
  B2.find((x) => x.name === FAM[3] + '_w' + W1).entries = [];
  const r2 = run(B2, solo0(), { STUB_MALFORMED: MAL(3, W1) });
  const v2 = (cupOf(r2).w || {})[W1] || {};
  T('[2] reads as before: the week settles, the trio family has nobody', r2.code === 0 && cupOf(r2).s === W1 && (v2.n || [])[2] === 0 && JSON.stringify(v2.h) === '[1,1,0,0]', JSON.stringify(v2).slice(0, 160));
}

console.log('-- [3] CUP_STRICT_BODY=0 --');
{
  const r3 = run(B, solo0(), { STUB_MALFORMED: MAL(1, W1), CUP_STRICT_BODY: '0' });
  const v3 = (cupOf(r3).w || {})[W1] || {};
  T('[3] the old reading: settled with the solo family empty', r3.code === 0 && cupOf(r3).s === W1 && (v3.n || [])[0] === 0, JSON.stringify(v3).slice(0, 160));
}

console.log('-- [4] mutant --');
{
  const SRC = fs.readFileSync(path.join(__dirname, '..', 'validate.js'), 'utf8');
  const from = ", { strictBody: CUP_STRICT_BODY, expectEntries: !!ls && ((ls.entries || ls.Entries) | 0) > 0 });";
  if (SRC.split(from).length !== 2) T('[4] mutant anchor found exactly once', false);
  else {
    const script = path.join(__dirname, '..', '.mutant-cup-strict-body-' + process.pid + '.js');
    try {
      fs.writeFileSync(script, SRC.replace(from, () => ');'));
      const m = run(B, solo0(), { STUB_MALFORMED: MAL(1, W1) }, script);
      const cm = cupOf(m);
      T('[4] mutant (the weekly read without the strict options: the week settles with the solo family empty) is caught', cm.s === W1 && (((cm.w || {})[W1] || {}).n || [])[0] === 0, 'settled up to ' + cm.s);
    } finally { try { fs.unlinkSync(script); } catch (e) {} }
  }
}

console.log(failN ? 'FAILED ' + failN + ' (cup-strict-body)' : 'ALL PASS (cup-strict-body)');
process.exit(failN ? 1 : 0);
