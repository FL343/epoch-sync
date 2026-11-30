'use strict';
// Golden cases of pass-plan.js (O1014 the friend's pass): the remote guest block and its rules live in one self-contained module
// that this job requires and the client runs as a comment-stripped copy (it replays the same cases).
//   [1] test/fixtures/pass-plan/cases.json is what tools/gen-pass-fixtures.js generates from pass-plan.js today
//   [2] FIXTURES_HASH in pass-plan.js is the file's canonical hash; the file's rulesVer is RULES_VER
//   [3] every case replays to its out
//   [4] the module loads the way the client loads it (new Function('window', src) -> window.PASS_PLAN), same outputs
//   [5] the module stays self-contained: no require, no process, no clock, ASCII-only code
//   [6] the block's magic is on no other block of this job (validate.js / the other modules) and fits the 64-int row
//   [7] mutation: a copy with the majority floor moved fails cases (the replay really compares)
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const PS = require(path.join(ROOT, 'pass-plan.js'));
const G = require(path.join(ROOT, 'tools', 'gen-pass-fixtures.js'));

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const J = JSON.stringify;
const text = fs.readFileSync(G.FILE, 'utf8');
const doc = JSON.parse(text);
const src = fs.readFileSync(path.join(ROOT, 'pass-plan.js'), 'utf8');

console.log('=== pass-plan golden cases (O1014) ===');
T('[1] the case file is what the generator gives today (node tools/gen-pass-fixtures.js to regenerate)', G.render(G.build(PS)) === text);
T('[2] FIXTURES_HASH = canonical hash of the case file', PS.FIXTURES_HASH === G.canonHash(text), PS.FIXTURES_HASH + ' vs ' + G.canonHash(text));
T('[2] the case file carries RULES_VER', doc.rulesVer === PS.RULES_VER && Number.isInteger(PS.RULES_VER) && PS.RULES_VER >= 1);
const replayAll = (M) => doc.cases.map((c) => J(G.replay(M, Object.assign({ kind: c.kind }, c.in))));
const want = doc.cases.map((c) => J(c.out));
{
  const got = replayAll(PS), off = got.map((g, i) => (g === want[i] ? null : doc.cases[i].name)).filter(Boolean);
  T('[3] every case replays (' + doc.cases.length + ')', !off.length, off.join(' | '));
  T('[3] coverage: every kind', ['encode', 'block', 'checked', 'majority', 'cap'].every((k) => doc.cases.some((c) => c.kind === k)));
}
{
  const win = {};
  new Function('window', src)(win);   // eslint-disable-line no-new-func
  const W = win.PASS_PLAN;
  T('[4] loads as window.PASS_PLAN; same outputs', !!W && J(replayAll(W)) === J(want));
}
{
  const code = src.split('\n').filter((l) => !/^\s*\/\//.test(l)).map((l) => l.replace(/\s\/\/ .*$/, '')).join('\n');
  T('[5] self-contained (no require / process / clock)', !/\brequire\s*\(|process\.|Date\.now|new Date\(/.test(code));
  T('[5] ASCII-only code, no block comment', !/[^\x00-\x7f]/.test(code) && src.indexOf('/*') < 0);
}
{
  const hex = '0x' + PS.MAGIC.toString(16).toUpperCase();
  const others = require(path.join(__dirname, 'root-listing.js')).rootEntries(ROOT).filter((f) => /\.js$/.test(f) && f !== 'pass-plan.js')
    .filter((f) => new RegExp('MAGIC\\s*=\\s*' + hex + '\\b', 'i').test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
  T('[6] the magic ' + hex + ' is no other block\'s here', !others.length, others.join(','));
  T('[6] the largest block (three friends) fits a 6-seat record with the character block and a signature block', 11 + 18 + 3 + PS.encode({ 1: '76561198000000009', 3: '76561198000000010', 5: '76561198000000011' }, 6).length + 21 <= PS.MAX_DETAILS);
}
{
  const f = path.join(ROOT, '.mutant-pass-plan-' + process.pid + '.js');
  try {
    fs.writeFileSync(f, src.replace('(bestN >= 2 && bestN * 2 > n)', '(bestN * 2 > n)'));
    const M = require(f);
    T('[7] mutant (the two-voice floor moved) fails a case -- caught', J(replayAll(M)) !== J(want));
  } finally { try { fs.unlinkSync(f); } catch (e) {} }
}
console.log(failN ? ('\npass-plan-fixtures: FAIL x' + failN) : '\npass-plan-fixtures: all ok');
process.exit(failN ? 1 : 0);
