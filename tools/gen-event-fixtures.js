'use strict';
// ============================================================
// gen-event-fixtures.js - the golden cases of event-plan.js (O1115 the event pass)
// ============================================================
// Writes test/fixtures/event-plan/cases.json: hand-picked inputs (the CASES below) and what event-plan.js gives for them today.
// The client replays the same file against its vendor copy, so a rule or a row layout that moves on one side only turns one of
// the two suites red. Kinds:
//   units:   { id, lane, info } -> unitsOf(the event's shipped cfg, lane, info)
//   tier:    { id, units } -> [pointsOf, tierOf]
//   window:  { id, at } -> [inWindow, showOpen] at a time given as an offset { from: 'start' | 'end', ms }
//   row:     { cells: [[units, tier, done]...], minute } -> rowEncode(...) and its rowDecode / cellOf 0 / cellOf 1
//   rowin:   { d } -> [rowDecode(d), cellOf(d, 0)]
//   cfg:     { id, tune } -> tuneParse(id, tune) and, when good, cfgEncode(cfg) and cfgDecode of it
//   cfgin:   { d } -> cfgDecode(d)
// Usage: node tools/gen-event-fixtures.js [--check]  (prints the FIXTURES_HASH to set in event-plan.js)
// ============================================================
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const FILE = path.join(__dirname, '..', 'test', 'fixtures', 'event-plan', 'cases.json');

function cases(EP) {
  const ok = EP.cfgEncode(EP.copyCfg(EP.eventOf(0)));
  const row1 = EP.rowEncode([EP.cellPack(600, 3, false)], 29400000);
  return [
    { name: 'mm full match (pf 1)', kind: 'units', id: 0, lane: 'mm', info: { pf: 1 } },
    { name: 'mm no fraction = full', kind: 'units', id: 0, lane: 'mm', info: {} },
    { name: 'mm two of six levels', kind: 'units', id: 0, lane: 'mm', info: { pf: 2 / 6 } },
    { name: 'mm four of six levels', kind: 'units', id: 0, lane: 'mm', info: { pf: 4 / 6 } },
    { name: 'mm nothing played', kind: 'units', id: 0, lane: 'mm', info: { pf: 0 } },
    { name: 'mm a fraction over 1 is a full match', kind: 'units', id: 0, lane: 'mm', info: { pf: 1.5 } },
    { name: 'room of 3 levels (3 points, not 6)', kind: 'units', id: 0, lane: 'room', info: { lv: 3 } },
    { name: 'room of 6 levels', kind: 'units', id: 0, lane: 'room', info: { lv: 6 } },
    { name: 'room of 9 levels', kind: 'units', id: 0, lane: 'room', info: { lv: 9 } },
    { name: 'room past its domain is capped', kind: 'units', id: 0, lane: 'room', info: { lv: 40 } },
    { name: 'bot six levels', kind: 'units', id: 0, lane: 'bot', info: { lv: 6 } },
    { name: 'bot two levels', kind: 'units', id: 0, lane: 'bot', info: { lv: 2 } },
    { name: 'bot past six is capped', kind: 'units', id: 0, lane: 'bot', info: { lv: 9 } },
    { name: 'endless 0 -> 20', kind: 'units', id: 0, lane: 'endless', info: { a: 0, b: 20 } },
    { name: 'endless a segment 12 -> 15', kind: 'units', id: 0, lane: 'endless', info: { a: 12, b: 15 } },
    { name: 'endless classic one level (x0.5: 1.5 rounds to 2)', kind: 'units', id: 0, lane: 'endless', info: { a: 4, b: 5, mult: 0.5 } },
    { name: 'endless classic two levels (x0.5)', kind: 'units', id: 0, lane: 'endless', info: { a: 4, b: 6, mult: 0.5 } },
    { name: 'endless backwards pays nothing', kind: 'units', id: 0, lane: 'endless', info: { a: 9, b: 4 } },
    { name: 'endless a mult over 1 is read as 1', kind: 'units', id: 0, lane: 'endless', info: { a: 0, b: 2, mult: 3 } },
    { name: 'an unknown lane pays nothing', kind: 'units', id: 0, lane: 'couch', info: { lv: 6 } },
    { name: 'tier: 119 units = 19 points, none yet', kind: 'tier', id: 0, units: 119 },
    { name: 'tier: 120 units = 20 points, tier 1', kind: 'tier', id: 0, units: 120 },
    { name: 'tier: 509 units = 84 points, tier 2', kind: 'tier', id: 0, units: 509 },
    { name: 'tier: 1679 units = 279 points, tier 7', kind: 'tier', id: 0, units: 1679 },
    { name: 'tier: 1680 units = 280 points, topped', kind: 'tier', id: 0, units: 1680 },
    { name: 'tier: far past the top stays 8', kind: 'tier', id: 0, units: 60000 },
    { name: 'window: a minute before the start', kind: 'window', id: 0, at: { from: 'start', ms: -60000 } },
    { name: 'window: the start', kind: 'window', id: 0, at: { from: 'start', ms: 0 } },
    { name: 'window: a minute before the end', kind: 'window', id: 0, at: { from: 'end', ms: -60000 } },
    { name: 'window: the end (grace: counted, not shown)', kind: 'window', id: 0, at: { from: 'end', ms: 0 } },
    { name: 'window: the last minute of the grace', kind: 'window', id: 0, at: { from: 'end', ms: 6 * 3600000 - 60000 } },
    { name: 'window: the grace over', kind: 'window', id: 0, at: { from: 'end', ms: 6 * 3600000 } },
    { name: 'row: one cell', kind: 'row', cells: [[600, 3, false]], minute: 29400000 },
    { name: 'row: topped', kind: 'row', cells: [[1680, 8, true]], minute: 29400000 },
    { name: 'row: two cells (the spring event appended)', kind: 'row', cells: [[1680, 8, true], [42, 0, false]], minute: 29500000 },
    { name: 'row: units past 16 bits are capped', kind: 'row', cells: [[70000, 8, true]], minute: 29400000 },
    { name: 'rowin: another magic', kind: 'rowin', d: [0xCF | (1 << 8), 29400000, 5, 0] },
    { name: 'rowin: another version', kind: 'rowin', d: [(row1[0] & ~0xFF00) | (2 << 8)].concat(row1.slice(1)) },
    { name: 'rowin: cut short', kind: 'rowin', d: row1.slice(0, 2) },
    { name: 'rowin: no cell yet', kind: 'rowin', d: EP.rowEncode([], 29400000) },
    { name: 'rowin: longer than its cells (a later block) reads its cells', kind: 'rowin', d: row1.concat([0, 0, 0]) },
    { name: 'cfg: the shipped numbers', kind: 'cfg', id: 0, tune: '' },
    { name: 'cfg: a full tune', kind: 'cfg', id: 0, tune: 'start=2026-12-18T18:00Z; end=2027-01-05T16:00Z; grace=8; mm=12; room=7; bot=5; endless=4; tiers=20,50,85,120,160,200,240,300' },
    { name: 'cfg: points lowered only', kind: 'cfg', id: 0, tune: 'room=4' },
    { name: 'cfg: an unknown key refuses the whole tune', kind: 'cfg', id: 0, tune: 'mm=12;foo=1' },
    { name: 'cfg: a unit past the bound', kind: 'cfg', id: 0, tune: 'mm=61' },
    { name: 'cfg: tiers not rising', kind: 'cfg', id: 0, tune: 'tiers=20,50,85,120,160,200,240,240' },
    { name: 'cfg: tiers of another count', kind: 'cfg', id: 0, tune: 'tiers=20,50,85,120,160,200,280' },
    { name: 'cfg: the start moved past the bound', kind: 'cfg', id: 0, tune: 'start=2026-10-01T00:00Z' },
    { name: 'cfg: the end before the start', kind: 'cfg', id: 0, tune: 'end=2026-12-17T00:00Z' },
    { name: 'cfg: a key twice', kind: 'cfg', id: 0, tune: 'mm=9;mm=8' },
    { name: 'cfg: a malformed time', kind: 'cfg', id: 0, tune: 'start=2026-12-18 02:00' },
    { name: 'cfg: an event this build does not know', kind: 'cfg', id: 7, tune: '' },
    { name: 'cfgin: the shipped row', kind: 'cfgin', d: ok },
    { name: 'cfgin: another magic', kind: 'cfgin', d: [0xCC].concat(ok.slice(1)) },
    { name: 'cfgin: cut short', kind: 'cfgin', d: ok.slice(0, 12) },
    { name: 'cfgin: a unit out of bounds', kind: 'cfgin', d: ok.slice(0, 6).concat([99], ok.slice(7)) },
  ];
}
function replay(EP, c) {
  if (c.kind === 'units') return EP.unitsOf(EP.copyCfg(EP.eventOf(c.id)), c.lane, c.info);
  if (c.kind === 'tier') { const cfg = EP.copyCfg(EP.eventOf(c.id)); return [EP.pointsOf(cfg, c.units), EP.tierOf(cfg, c.units)]; }
  if (c.kind === 'window') {
    const cfg = EP.copyCfg(EP.eventOf(c.id)), t = (c.at.from === 'end' ? cfg.endMs : cfg.startMs) + c.at.ms;
    return [EP.inWindow(cfg, t), EP.showOpen(cfg, t)];
  }
  if (c.kind === 'row') {
    const d = EP.rowEncode(c.cells.map((x) => EP.cellPack(x[0], x[1], x[2])), c.minute);
    return { d, dec: EP.rowDecode(d), c0: EP.cellOf(d, 0), c1: EP.cellOf(d, 1) };
  }
  if (c.kind === 'rowin') return [EP.rowDecode(c.d), EP.cellOf(c.d, 0)];
  if (c.kind === 'cfg') {
    const r = EP.tuneParse(c.id, c.tune);
    if (!r.cfg) return { bad: r.bad };
    const d = EP.cfgEncode(r.cfg);
    return { bad: r.bad, cfg: r.cfg, d, back: EP.cfgDecode(d) };
  }
  if (c.kind === 'cfgin') return EP.cfgDecode(c.d);
  throw new Error('kind ' + c.kind);
}
function build(EP) {
  return { about: 'golden cases of event-plan.js (O1115); generated by tools/gen-event-fixtures.js -- do not edit by hand', rulesVer: EP.RULES_VER,
    cases: cases(EP).map((c) => { const { name, kind } = c, inp = Object.assign({}, c); delete inp.name; delete inp.kind; return { name, kind, in: inp, out: replay(EP, c) }; }) };
}
const canonHash = (text) => crypto.createHash('sha256').update(JSON.stringify(JSON.parse(text))).digest('hex').slice(0, 16);
function render(doc) {
  return '{\n  "about": ' + JSON.stringify(doc.about) + ',\n  "rulesVer": ' + JSON.stringify(doc.rulesVer) + ',\n  "cases": [\n'
    + doc.cases.map((c) => '    ' + JSON.stringify(c)).join(',\n') + '\n  ]\n}\n';
}
if (require.main === module) {
  const EP = require(path.join(__dirname, '..', 'event-plan.js'));
  const text = render(build(EP));
  if (process.argv.includes('--check')) {
    let cur = '';
    try { cur = fs.readFileSync(FILE, 'utf8'); } catch (e) {}
    if (cur !== text) { console.log('event-plan fixtures: stale -- node tools/gen-event-fixtures.js'); process.exit(1); }
  } else {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE, text);
  }
  console.log('FIXTURES_HASH = ' + canonHash(text) + ' (' + JSON.parse(text).cases.length + ' cases)');
}
module.exports = { FILE, cases, replay, build, render, canonHash };
