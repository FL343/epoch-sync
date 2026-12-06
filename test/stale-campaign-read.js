'use strict';
// O1224 (2026-12-06): the campaign endless / story ladders (d1..d3) and the couch classic duo ladder (rfduo) write a record's score
// only above the row they read. A read behind this job's last write of the player (two records of his settled in consecutive runs,
// the second worse than the first but better than the copy read) wrote the worse one over the better. Each lane's state now keeps
// his last landed write per ladder (lw, EB_LAST_HOLD_MS) and lays it over the row read (the comparison only; nothing is written
// from it). The lanes need guard-signed records to settle end to end (test/campaign-endless-settle.js, test/rfduo-settle.js);
// here the step that decides is driven directly with a copy behind the write, plus the wiring of all three lanes.
//   [1] laneLastKeep / laneLastLay: a row read behind the kept write (lower, or none) takes it; a row above it is left as read;
//       another ladder's / another player's kept write is not used; a kept write past the hold is not used; counted
//   [2] laneLastPrune: past the hold dropped, a malformed lw removed
//   [3] the hold off (EB_LAST_HOLD_MS=0, the job before O1224): nothing kept, nothing laid
//   [4] the lane decision on top: with the kept write a worse second record is "same" (not written), without it it is written
//   [5] wiring: each of the three lanes lays the kept writes right after it builds its best map from the ladder read and before
//       it walks the box, keeps every landed write, and its state save prunes lw; mutants (one lane's lay taken away) caught
//   [6] the state files stay free of SteamIDs (keys are pseudonyms)
const path = require('path'), fs = require('fs'), { spawnSync } = require('child_process');
for (const k of ['EB_LAST_HOLD_MS']) delete process.env[k];
process.env.STATE_SALT = 's';
const VAL = path.join(__dirname, '..', 'validate.js');
const v = require(VAL);
const SRC = fs.readFileSync(VAL, 'utf8');

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const eq = (label, got, want) => T(label + ' = ' + JSON.stringify(got), JSON.stringify(got) === JSON.stringify(want), 'EXPECT ' + JSON.stringify(want));
const A = '76561198000000001', B = '76561198000000002', MIN = 60000, NOW = 9e12;

// ---- [1] keep / lay ----
{
  const st = {};
  v.laneLastKeep(st, v.pid(A) + '|ce1', 900, NOW);
  v.laneLastKeep(st, v.pid(B) + '|ce2', 700, NOW);
  eq('[1] laneLastKeep: keyed by pseudonym + ladder', Object.keys(st.lw).sort(), [v.pid(A) + '|ce1', v.pid(B) + '|ce2'].sort());
  const best = { [A]: 500 }, ents = [{ steamID: A }, { steamID: B }];
  const n = v.laneLastLay(st, best, ents, 'ce1', NOW + 5 * MIN, 'campaign endless ladder d1');
  eq('[1] the copy shows an older row of A on d1 (500 < his last write 900): taken as 900; B\'s kept write is for d2, not used here', [n, best[A], best[B]], [1, 900, undefined]);
  const b2 = {}; v.laneLastLay(st, b2, ents, 'ce1', NOW + 5 * MIN, 'x');
  eq('[1] no row at all in the copy: the kept write', b2[A], 900);
  const b3 = { [A]: 1200 }; v.laneLastLay(st, b3, ents, 'ce1', NOW + 5 * MIN, 'x');
  eq('[1] a row above the kept write (a later record landed): left as read', b3[A], 1200);
  const b4 = { [A]: 500 }; v.laneLastLay(st, b4, ents, 'ce1', NOW + 31 * MIN, 'x');
  eq('[1] the kept write past the hold: not used', b4[A], 500);
  const b5 = { [A]: 500 }; v.laneLastLay(st, b5, [{ steamID: B }], 'ce1', NOW + 5 * MIN, 'x');
  eq('[1] only the box rows\' owners are looked at (A has no box row this run)', b5[A], 500);
}
// ---- [2] prune ----
{
  const st = { lw: { a: { v: 1, t: NOW - 31 * MIN }, b: { v: 2, t: NOW } } };
  v.laneLastPrune(st, NOW);
  eq('[2] past the hold dropped, a live one kept', st, { lw: { b: { v: 2, t: NOW } } });
  const s2 = { lw: { a: { v: 1, t: NOW - 31 * MIN } } }; v.laneLastPrune(s2, NOW); eq('[2] emptied: removed', s2, {});
  const s3 = { lw: [1] }; v.laneLastPrune(s3, NOW); eq('[2] malformed: removed', s3, {});
}
// ---- [3] the hold off ----
{
  const r = spawnSync(process.execPath, ['-e', "process.env.STATE_SALT='s'; const v = require(" + JSON.stringify(VAL) + "); const st = {}; v.laneLastKeep(st, 'k|ce1', 9, 1); const best = { a: 1 }; const n = v.laneLastLay({ lw: { [v.pid('a') + '|ce1']: { v: 9, t: 1 } } }, best, [{ steamID: 'a' }], 'ce1', 1, 'x'); console.log(JSON.stringify([st, n, best]));"],
    { env: Object.assign({}, process.env, { EB_LAST_HOLD_MS: '0' }), encoding: 'utf8' });
  eq('[3] EB_LAST_HOLD_MS=0: nothing kept, nothing laid', (r.stdout || '').trim(), JSON.stringify([{}, 0, { a: 1 }]));
}
// ---- [4] the lane decision on top ----
{
  // the lanes' rule: a record is written only when its score is above best[sid] (else counted "same")
  const decide = (best, sid, score) => (best[sid] != null && score <= best[sid]) ? 'same' : 'write';
  const st = {}; v.laneLastKeep(st, v.pid(A) + '|rf', 1377, NOW);
  const copy = { [A]: 900 }, guarded = Object.assign({}, copy);
  v.laneLastLay(st, guarded, [{ steamID: A }], 'rf', NOW + 5 * MIN, 'rfduo ladder');
  eq('[4] his second record (1100) after a first that landed (1377), read from a copy showing 900: written without the kept write, "same" with it',
    [decide(copy, A, 1100), decide(guarded, A, 1100)], ['write', 'same']);
}
// ---- [5] wiring ----
const LANES = [
  { name: 'campaign endless', fn: 'const processCampaignEndless = async', st: 'st', tag: "'ce' + dif", label: "'campaign endless ladder d' + dif" },
  { name: 'campaign story', fn: 'const processCampaignStory = async', st: 'sst', tag: "'cs' + dif", label: "'campaign story ladder d' + dif" },
  { name: 'rfduo', fn: 'const processRfduo = async', st: 'st', tag: "'rf'", label: "'rfduo ladder'" },
];
const READ = '        for (const e of lb.ents) best[String(e.steamID)] = e.score | 0;\n';
const layLine = (x) => '        laneLastLay(' + x.st + ', best, box.ents, ' + x.tag + ', nowMs, ' + x.label + ');   // O1224: his last landed write over a row read behind it\n';
const keepLine = (x) => "          best[sid] = f.score | 0; nUp++; laneLastKeep(" + x.st + ", pid(sid) + '|' + " + x.tag + ", f.score, nowMs);   // O1224\n";
const wired = (src) => LANES.map((x) => {
  const a = src.indexOf(x.fn), body = src.slice(a, src.indexOf('\n  };\n', a));
  const iRead = body.indexOf(READ), iLay = body.indexOf(layLine(x)), iBox = body.indexOf('        for (const e of box.ents) {');
  return a > 0 && iRead > 0 && iLay === iRead + READ.length && iBox > iLay && body.indexOf(keepLine(x)) > iBox;
});
{
  const w = wired(SRC);
  T('[5] each lane lays the kept writes right after its best map is read, before the box walk, and keeps every landed write', w.every(Boolean), LANES.filter((x, i) => !w[i]).map((x) => x.name).join(', '));
  T('[5] the state saves prune lw (campaign endless + story in saveCe, rfduo in saveRfduo)', /laneLastPrune\(s0, nowMs\);   \/\/ O1224\n  \}\n  laneLastPrune\(st, nowMs\);   \/\/ O1224\n  try \{ writeStateFile\(CAMPAIGN_ENDLESS_FILE/.test(SRC)
    && /laneLastPrune\(st, nowMs\);   \/\/ O1224\n  try \{ writeStateFile\(RFDUO_FILE/.test(SRC));
  for (const x of LANES) {
    const m = SRC.split(layLine(x)).join('');
    const w2 = wired(m);
    T('[5] mutant (' + x.name + ': the lay taken away) caught', w2.filter(Boolean).length === 2 && !w2[LANES.indexOf(x)]);
  }
}
// ---- [6] no SteamIDs ----
{
  const st = {}; v.laneLastKeep(st, v.pid(A) + '|cs1', 5, NOW);
  T('[6] the kept writes name players by pseudonym only', JSON.stringify(st).indexOf(A) < 0);
}

console.log('=== ' + (failN === 0 ? 'PASS' : 'FAIL') + ' -- ' + failN + ' fail (stale-campaign-read) ===');
process.exit(failN === 0 ? 0 : 1);
