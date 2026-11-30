'use strict';
// O1128 (2026-11-30, cloud mail M1227): one reading of a run's own clock stamps for every test that compares two runs of the
// real main() on clocks 70 s apart (test/lib/settle-stub.js stampOf / unclock / rawUnclocked). The day numbers were not in the
// reading that test/gap-shadow.js built for itself, so it went red whenever the suite started in the minute before 00:00 UTC
// (on reconcile main as well); test/gap-shadow.js [7] now pins a pair of runs on the two sides of midnight.
//   [1] what the reading takes as a stamp: ms / seconds / unix minutes within 3 days of now, whole UTC day numbers within 3
//       days of today; what it keeps: numbers far from all four, a day number's neighbour that is not whole, counts, strings;
//       two states that differ only in stamps read the same, a real difference stays
//   [2] one reading for all: no test under test/ builds its own stamp mask (a `Math.abs(<x> - NOW0` reading), and every test
//       that runs on a shifted clock (settle-stub.js clockEnv / tools/fake-clock.js in a child's env) and reads a run's raw
//       state does it through rawUnclocked / unclock
//   [M] mutations, each must turn its check red
const fs = require('fs'), path = require('path');
const H = require('./lib/settle-stub.js');

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };
const J = JSON.stringify;
const DAY = 86400000;

// ---- [1] ----
const N0 = Date.UTC(2026, 10, 29, 23, 59, 40);   // 20 s before a UTC midnight
function readingOff(S) {
  const off = [];
  const want = (x, k, what) => { const got = S.stampOf(x, N0); if (got !== k) off.push(what + ' ' + x + ': ' + J(got) + ' (want ' + J(k) + ')'); };
  const d0 = Math.floor(N0 / DAY);
  want(N0, 'Tms', 'ms now'); want(N0 + 70000, 'Tms', 'ms 70 s on'); want(N0 - 2 * DAY, 'Tms', 'ms 2 days back');
  want(Math.floor(N0 / 1000), 'Ts', 'seconds now'); want(Math.floor(N0 / 1000) + 2 * 86400, 'Ts', 'seconds 2 days on');
  want(Math.floor(N0 / 60000), 'Tmin', 'minutes now'); want(Math.floor(N0 / 60000) - 1440, 'Tmin', 'minutes a day back');
  want(d0, 'Tday', 'day today'); want(d0 + 1, 'Tday', 'day tomorrow'); want(d0 - 2, 'Tday', 'day 2 days back');
  want(N0 + 4 * DAY, N0 + 4 * DAY, 'ms 4 days on'); want(d0 + 5, d0 + 5, 'day 5 days on'); want(d0 + 0.5, d0 + 0.5, 'not a whole day');
  for (const x of [0, 1, 3, 2400, 6400, 4386, -20]) want(x, x, 'count');
  const st = (d, t, lp) => ({ day: { d, n: { a: 1 } }, x: { lastWinDay: d, games: 1, e: [[Math.floor(t / 60000), 4386, 1]] }, w: { t, lp } });
  const A = { SIGNALS_FILE: J(st(d0, N0, 3500)), BAD: 'not json' }, B = { SIGNALS_FILE: J(st(d0 + 1, N0 + 130000, 3500)), BAD: 'not json' };
  if (J(S.unclock(st(d0, N0, 3500), N0)) !== J({ day: { d: 'Tday', n: { a: 1 } }, x: { lastWinDay: 'Tday', games: 1, e: [['Tmin', 4386, 1]] }, w: { t: 'Tms', lp: 3500 } })) off.push('unclock of a nested state: ' + J(S.unclock(st(d0, N0, 3500), N0)));
  if (S.rawUnclocked(A, N0) !== S.rawUnclocked(B, N0)) off.push('two states 130 s apart across midnight read differently');
  if (S.rawUnclocked(A, N0) === S.rawUnclocked({ SIGNALS_FILE: J(st(d0, N0, 3501)), BAD: 'not json' }, N0)) off.push('a real difference (lp 3500 / 3501) read as the same');
  if (S.unclock(Date.now()) !== 'Tms') off.push('now0 left out: not read against the time the stub was loaded');
  return off;
}
{ const off = readingOff(H); T('[1] the reading: ms / s / min stamps and whole UTC day numbers within 3 days read as stamps, the rest kept; stamps only = the same, a real difference stays', off.length === 0, off.join(' | ')); }

// ---- [2] ----
const TD = path.join(H.ROOT, 'test');
const TESTS = fs.readdirSync(TD).filter((f) => /\.js$/.test(f)).sort().map((f) => [f, fs.readFileSync(path.join(TD, f), 'utf8')]);
const OWN_MASK = new RegExp('Math\\.abs\\(\\s*\\w+\\s*-\\s*NOW0\\b');
const SHIFTED = new RegExp('clockEnv\\(|tools/fake-clock\\.js');
function scanOff(list) {
  const off = [];
  for (const [f, s] of list) {
    if (OWN_MASK.test(s)) off.push(f + ': builds its own clock-stamp mask (use settle-stub.js rawUnclocked / unclock)');
    if (SHIFTED.test(s) && /\.raw\b/.test(s) && !/\brawUnclocked\(|\bunclock\(/.test(s)) off.push(f + ': reads raw state across a shifted clock without rawUnclocked / unclock');
  }
  return off;
}
{
  const off = scanOff(TESTS);
  const users = TESTS.filter(([, s]) => /\brawUnclocked\(/.test(s)).map(([f]) => f);
  T('[2] no test builds its own stamp mask; a test on a shifted clock reads raw state through the one reading (' + users.join(', ') + ')', off.length === 0 && users.indexOf('gap-shadow.js') >= 0, off.join(' | ') || 'gap-shadow.js does not use rawUnclocked');
}

// ---- [M] ----
{
  const clauses = [
    ['the day numbers left out of the reading (O1128 undone)', " : (Number.isInteger(x) && Math.abs(x - now0 / DAY) < CLOCK_SPAN / DAY) ? 'Tday' : x);", ' : x);'],
    ['a day number need not be whole', '(Number.isInteger(x) && Math.abs(x - now0 / DAY)', '(Math.abs(x - now0 / DAY)'],
    ['the minute stamps left out', "  : Math.abs(x - now0 / 60000) < CLOCK_SPAN / 60000 ? 'Tmin' :", '  :'],
    ['the ms stamps left out', "(Math.abs(x - now0) < CLOCK_SPAN ? 'Tms' : ", '('],
    ['the default now0 dropped', 'const n = now0 === undefined ? NOW0 : now0;', 'const n = now0 === undefined ? 0 : now0;'],
  ];
  for (const [name, good, bad] of clauses) {
    let red = false, err = '';
    try { const mu = H.stubMutant(good, bad); try { red = readingOff(mu.mod).length > 0; } finally { mu.done(); } } catch (e) { err = String((e && e.message) || e); }
    T('[M] "[1] ' + name + '" turns its check red', red, err);
  }
  const own = ['own-mask.js', "const stampOf = (x) => (Math.abs(x - " + "NOW0) < SPAN ? 'Tms' : x);\nconst raw = (m) => JSON.stringify(m.last.raw);"];   // split: this file is scanned too
  const noRead = ['no-read.js', "const LATER = H.clockEnv(70);\nconst raw = (m) => JSON.stringify(m.last.raw);"];
  const fakeEnv = ['fake-env.js', "const E = { NODE_OPTIONS: '--require tools/fake-clock.js' };\nconst same = (a, b) => JSON.stringify(a.last.raw) === JSON.stringify(b.last.raw);"];
  for (const [name, extra] of [['a test with its own stamp mask', own], ['a shifted-clock test reading raw state as is', noRead], ['a fake-clock env reading raw state as is', fakeEnv]]) {
    T('[M] "[2] ' + name + '" turns the scan red', scanOff(TESTS.concat([extra])).length > 0);
  }
}

console.log(failN ? ('clock-mask: ' + failN + ' FAIL') : 'clock-mask: all ok');
process.exit(failN ? 1 : 0);
