'use strict';
// ============================================================
// gen-pass-fixtures.js - the golden cases of pass-plan.js (O1014 the friend's pass)
// ============================================================
// Writes test/fixtures/pass-plan/cases.json: hand-picked inputs (the CASES below) and what pass-plan.js gives for them today. The
// client replays the same file against its vendor copy (its scripts/gen-pass-vendor.js copies it), so a block layout or a rule
// that moves on one side only turns one of the two suites red. Kinds:
//   encode:   { seats: { seat: sid }, pc } -> the block ints
//   block:    { d } -> blockOf(d)
//   checked:  { d, roster, writer, gm } -> checked(blockOf(d), roster, writer, gm)
//   majority: { per, lone } -> majority(per, lone)
//   cap:      { st, today, gains: [...], cap } -> the credits in turn and the state after
// Usage: node tools/gen-pass-fixtures.js [--check]  (prints the FIXTURES_HASH to set in pass-plan.js)
// ============================================================
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const FILE = path.join(__dirname, '..', 'test', 'fixtures', 'pass-plan', 'cases.json');   // under test/: the made-up accounts below stay with the test files
// made-up accounts, built from the lowest individual account (no account number written out in the source)
const SID = (n) => String(0x0110000100000000n + 39734272n + BigInt(n));
const A = SID(1), B = SID(2), C = SID(3), F = SID(9), F2 = SID(10);

function sidPair(PS, s) { return PS.sidInts(s); }
function recOf(PS, mt, seat, ros, tail) {
  const pc = ros.length;
  const d = [0xB1, 3, mt, 7, 1234, seat, 1, 13, pc, 720];
  for (let i = 0; i < pc; i++) d.push(1000 * (pc - i));
  d.push(0);
  for (const s of ros) { const p = s === '0' ? [0, 0] : sidPair(PS, s); d.push(p[0], p[1]); }
  return d.concat(tail || []);
}
function cases(PS) {
  const G = (m) => m << 17;
  const blk1 = PS.encode({ 1: F }, 4);
  const ros4 = [A, '0', B, C];
  const char4 = [0xD8 | (1 << 8) | (4 << 16), 0];
  return [
    { name: 'encode one friend at seat 1 of 4', kind: 'encode', seats: { 1: F }, pc: 4 },
    { name: 'encode two friends at seats 1 and 3 of 4', kind: 'encode', seats: { 1: F, 3: F2 }, pc: 4 },
    { name: 'encode nothing', kind: 'encode', seats: {}, pc: 4 },
    { name: 'encode a seat past the table -> nothing', kind: 'encode', seats: { 4: F }, pc: 4 },
    { name: 'encode a group account -> nothing', kind: 'encode', seats: { 1: '103582791429521412' }, pc: 4 },
    { name: 'block after the character block', kind: 'block', d: recOf(PS, 1 | G(2), 0, ros4, char4.concat(blk1)) },
    { name: 'block after the Q43 tail and before another block', kind: 'block', d: recOf(PS, 1 | G(2), 0, ros4, [0x74320001].concat(blk1, [0xEA | (1 << 8) | (1 << 16), 8])) },
    { name: 'no block', kind: 'block', d: recOf(PS, 1 | G(2), 0, ros4, char4) },
    { name: 'a cut block -> bad', kind: 'block', d: recOf(PS, 1 | G(2), 0, ros4, blk1.slice(0, 3)) },
    { name: 'another version -> null', kind: 'block', d: recOf(PS, 1 | G(2), 0, ros4, [(blk1[0] & ~0xff00) | (2 << 8)].concat(blk1.slice(1))) },
    { name: 'an endless record -> null', kind: 'block', d: recOf(PS, 7, 0, ros4, blk1) },
    { name: 'checked: kept', kind: 'checked', d: recOf(PS, 1 | G(2), 0, ros4, blk1), roster: { 0: A, 2: B, 3: C }, writer: A, gm: 2 },
    { name: 'checked: an account of the table', kind: 'checked', d: recOf(PS, 1 | G(2), 0, ros4, PS.encode({ 1: B }, 4)), roster: { 0: A, 2: B, 3: C }, writer: A, gm: 2 },
    { name: 'checked: the writer', kind: 'checked', d: recOf(PS, 1 | G(2), 0, ros4, blk1), roster: { 0: A, 2: B, 3: C }, writer: F, gm: 2 },
    { name: 'checked: not a guest seat', kind: 'checked', d: recOf(PS, 1 | G(2), 0, ros4, PS.encode({ 2: F }, 4)), roster: { 0: A, 3: C }, writer: A, gm: 2 },
    { name: 'majority two of three', kind: 'majority', per: [{ 1: F }, { 1: F }, null], lone: false },
    { name: 'majority one of three', kind: 'majority', per: [{ 1: F }, null, null], lone: false },
    { name: 'majority two of four', kind: 'majority', per: [{ 1: F }, { 1: F }, null, null], lone: false },
    { name: 'majority lone one', kind: 'majority', per: [{ 1: F }], lone: true },
    { name: 'majority one of one off the lone lane', kind: 'majority', per: [{ 1: F }], lone: false },
    { name: 'majority one account voted two seats', kind: 'majority', per: [{ 1: F, 3: F }, { 1: F, 3: F }], lone: false },
    { name: 'cap in one day then the next', kind: 'cap', st: {}, today: 20000, gains: [300, 300, 300], cap: 500 },
    { name: 'cap the default', kind: 'cap', st: { cd: 19999, cx: 24990 }, today: 19999, gains: [100], cap: null },
  ];
}
function replay(PS, c) {
  if (c.kind === 'encode') return PS.encode(c.seats, c.pc);
  if (c.kind === 'block') return PS.blockOf(c.d);
  if (c.kind === 'checked') return PS.checked(PS.blockOf(c.d), c.roster, c.writer, c.gm);
  if (c.kind === 'majority') return PS.majority(c.per, c.lone);
  if (c.kind === 'cap') { const st = Object.assign({}, c.st); const got = c.gains.map((g) => PS.capCredit(st, c.today, g, c.cap)); return { got, st }; }
  throw new Error('kind ' + c.kind);
}
function build(PS) {
  return { about: 'golden cases of pass-plan.js (O1014); generated by tools/gen-pass-fixtures.js -- do not edit by hand', rulesVer: PS.RULES_VER,
    cases: cases(PS).map((c) => { const { name, kind } = c, inp = Object.assign({}, c); delete inp.name; delete inp.kind; return { name, kind, in: inp, out: replay(PS, c) }; }) };
}
const canonHash = (text) => crypto.createHash('sha256').update(JSON.stringify(JSON.parse(text))).digest('hex').slice(0, 16);
function render(doc) {
  return '{\n  "about": ' + JSON.stringify(doc.about) + ',\n  "rulesVer": ' + JSON.stringify(doc.rulesVer) + ',\n  "cases": [\n'
    + doc.cases.map((c) => '    ' + JSON.stringify(c)).join(',\n') + '\n  ]\n}\n';
}
if (require.main === module) {
  const PS = require(path.join(__dirname, '..', 'pass-plan.js'));
  const text = render(build(PS));
  if (process.argv.includes('--check')) {
    const cur = fs.existsSync(FILE) ? fs.readFileSync(FILE, 'utf8') : null;
    if (cur !== text) { console.error('[pass-fixtures] drift: run node tools/gen-pass-fixtures.js'); process.exit(1); }
    console.log('[pass-fixtures] up to date (' + build(PS).cases.length + ' cases, hash ' + canonHash(text) + ')');
    process.exit(0);
  }
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, text);
  console.log('[pass-fixtures] wrote ' + build(PS).cases.length + ' cases -> FIXTURES_HASH \'' + canonHash(text) + '\'' + (PS.FIXTURES_HASH === canonHash(text) ? ' (matches pass-plan.js)' : ' (set it in pass-plan.js)'));
}
module.exports = { FILE, cases, replay, build, render, canonHash };
