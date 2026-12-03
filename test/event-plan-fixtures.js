'use strict';
// Golden cases of event-plan.js (O1115 the event pass): the event table, the units rules and the two board rows live in one
// self-contained module that this job requires (event-pass.js) and the client runs as a comment-stripped copy (it replays the
// same cases).
//   [1] test/fixtures/event-plan/cases.json is what tools/gen-event-fixtures.js generates from event-plan.js today
//   [2] FIXTURES_HASH in event-plan.js is the file's canonical hash; the file's rulesVer is RULES_VER
//   [3] every case replays to its out; every kind covered
//   [4] the module loads the way the client loads it (new Function('window', src) -> window.EVENT_PLAN), same outputs
//   [5] the module stays self-contained: no require, no process, no clock, ASCII-only code
//   [6] both magics are on no other block of this job; the box row and the cfg row fit a 64-int row
//   [7] rules the user chose (companion plan section 3.2 / 3.3): a full match of each mode pays its points, 280 tops eight
//       tiers, no input carries an XP gain or boost (unitsOf reads pf / lv / a / b / mult only)
//   [M] mutations, each must fail a case: a room paid per match instead of per level; the tier field moved; the tune's bound
//       on a unit dropped
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const EP = require(path.join(ROOT, 'event-plan.js'));
const G = require(path.join(ROOT, 'tools', 'gen-event-fixtures.js'));

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const J = JSON.stringify;
const text = fs.readFileSync(G.FILE, 'utf8');
const doc = JSON.parse(text);
const src = fs.readFileSync(path.join(ROOT, 'event-plan.js'), 'utf8');

console.log('=== event-plan golden cases (O1115) ===');
T('[1] the case file is what the generator gives today (node tools/gen-event-fixtures.js to regenerate)', G.render(G.build(EP)) === text);
T('[2] FIXTURES_HASH = canonical hash of the case file', EP.FIXTURES_HASH === G.canonHash(text), EP.FIXTURES_HASH + ' vs ' + G.canonHash(text));
T('[2] the case file carries RULES_VER', doc.rulesVer === EP.RULES_VER && Number.isInteger(EP.RULES_VER) && EP.RULES_VER >= 1);
const replayAll = (M) => doc.cases.map((c) => J(G.replay(M, Object.assign({ kind: c.kind }, c.in))));
const want = doc.cases.map((c) => J(c.out));
{
  const got = replayAll(EP), off = got.map((g, i) => (g === want[i] ? null : doc.cases[i].name)).filter(Boolean);
  T('[3] every case replays (' + doc.cases.length + ')', !off.length, off.join(' | '));
  T('[3] coverage: every kind', ['units', 'tier', 'window', 'row', 'rowin', 'cfg', 'cfgin'].every((k) => doc.cases.some((c) => c.kind === k)));
  T('[3] coverage: every lane', EP.LANES.every((l) => doc.cases.some((c) => c.kind === 'units' && c.in.lane === l)));
}
{
  const win = {};
  new Function('window', src)(win);   // eslint-disable-line no-new-func
  const W = win.EVENT_PLAN;
  T('[4] loads as window.EVENT_PLAN; same outputs', !!W && J(replayAll(W)) === J(want));
}
{
  const code = src.split('\n').filter((l) => !/^\s*\/\//.test(l)).map((l) => l.replace(/\s\/\/ .*$/, '')).join('\n');
  T('[5] self-contained (no require / process / clock)', !/\brequire\s*\(|process\.|Date\.now|new Date\(|Date\.parse/.test(code));
  T('[5] ASCII-only code, no block comment', !/[^\x00-\x7f]/.test(code) && src.indexOf('/*') < 0);
  T('[5] no two slashes inside a string (the vendor copy strips comments line by line)', !/(['"])[^'"\n]*\/\/[^'"\n]*\1/.test(code));
}
{
  const listing = require(path.join(__dirname, 'root-listing.js')).rootEntries(ROOT).filter((f) => /\.js$/.test(f) && f !== 'event-plan.js');
  for (const m of [EP.BOX_MAGIC, EP.CFG_MAGIC]) {
    const hex = '0x' + m.toString(16).toUpperCase();
    const others = listing.filter((f) => new RegExp('MAGIC\\s*[=:]\\s*' + hex + '\\b', 'i').test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
    T('[6] the magic ' + hex + ' is no other block\'s here', !others.length, others.join(','));
  }
  T('[6] the two magics differ', EP.BOX_MAGIC !== EP.CFG_MAGIC);
  T('[6] a full box row fits 64 ints', EP.rowEncode(new Array(EP.MAX_CELLS).fill(0), 1).length <= 64);
  T('[6] the cfg row fits 64 ints', EP.cfgEncode(EP.copyCfg(EP.EVENTS[0])).length <= 64);
}
{
  const cfg = EP.copyCfg(EP.eventOf(0));
  const pts = (lane, info) => EP.unitsOf(cfg, lane, info) / cfg.upp;
  T('[7] a full match: matchmade 10 / friends room 6 / bot 4 points; endless 1 point per 2 levels',
    pts('mm', { pf: 1 }) === 10 && pts('room', { lv: 6 }) === 6 && pts('bot', { lv: 6 }) === 4 && pts('endless', { a: 0, b: 2 }) === 1,
    J([pts('mm', { pf: 1 }), pts('room', { lv: 6 }), pts('bot', { lv: 6 }), pts('endless', { a: 0, b: 2 })]));
  T('[7] eight tiers, 280 tops the track', cfg.tiers.length === 8 && cfg.tiers[7] === 280 && EP.tierOf(cfg, 280 * cfg.upp) === 8 && EP.tierOf(cfg, 280 * cfg.upp - 1) === 7);
  const body = /function unitsOf\(cfg, lane, info\) \{([\s\S]*?)\n  \}\n/.exec(src);
  const reads = body ? Array.from(new Set(Array.from(body[1].matchAll(/\bi\.([a-zA-Z]+)/g), (m) => m[1]))).sort() : [];
  T('[7] the units read the levels only (pf / lv / a / b / mult), never an XP gain or boost', J(reads) === J(['a', 'b', 'lv', 'mult', 'pf']), J(reads));
  T('[7] the window is the job\'s own: start .. end + 6 h (counted), start .. end (shown)', cfg.graceMs === 6 * 3600000 && cfg.endMs > cfg.startMs);
}
{
  const MUT = [
    ['a friends room paid per match', "if (lane === 'room') return clampInt(i.lv, 0, ROOM_MAX_LV) * (u.room | 0);", "if (lane === 'room') return (i.lv > 0 ? 6 : 0) * (u.room | 0);"],
    ['the tier field moved', '(clampInt(tier, 0, MAX_TIER) << 16)', '(clampInt(tier, 0, MAX_TIER) << 17)'],
    ['the bound on a unit dropped', 'if (!Number.isInteger(v) || v < 0 || v > BOUND.UNIT_MAX) return k;', 'if (!Number.isInteger(v) || v < 0) return k;'],
  ];
  for (const [label, from, to] of MUT) {
    const f = path.join(ROOT, '.mutant-event-plan-' + process.pid + '-' + label.replace(/\W+/g, '-') + '.js');
    try {
      if (src.indexOf(from) < 0) { bad('[M] ' + label + ': the anchor is gone from event-plan.js'); continue; }
      fs.writeFileSync(f, src.replace(from, to));
      const M = require(f);
      T('[M] mutant (' + label + ') fails a case -- caught', J(replayAll(M)) !== J(want));
    } finally { try { fs.unlinkSync(f); } catch (e) {} }
  }
}
console.log(failN ? ('\nevent-plan-fixtures: FAIL x' + failN) : '\nevent-plan-fixtures: all ok');
process.exitCode = failN ? 1 : 0;
