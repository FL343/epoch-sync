'use strict';
// O1107 shadow (sprint-shadow.js): a ranked versus line in a player's first 20 ranked matches logs his sprint target (the lower
// of the placement of his displayed rating and that of his mean skill at sigma 3.8 less 200, both on the stored rating) and
// what the new-player sprint at K 3 would add (a gain under the target: (K - 1) x the gain, at most up to the target). Log
// only -- nothing moves a point, points-plan.js is untouched (RULES_VER stays).
//   [1] pure: the target's two readings and the lower of them, seedLp's cap (3200), never under 0; wouldAdd: a loss / a draw /
//       at the target / K <= 1 = 0, (K - 1) x the gain, capped at the distance to the target; lineOf: null from the 21st match
//   [2] wiring (validate.js): one call, in the ranked points loop right after settleLine, behind SPRINT_SHADOW_ON and inside
//       try / catch; it reads the career matrix less this match (creditCareerMatch runs above it), the stored rating before
//       the match (tsIn), the points before (cur) and d0; its note only goes on the log line; points-plan.js does not know it
//   [3] over the REAL validate.js main() (offline board stub): a new account (no ranked match yet) wins a ranked FFA of three
//       -> his settle line carries the sprint note (match 1/20, the target, what K 3 would add) and the run's summary;
//       SPRINT_SHADOW=off logs none, and every board write and state file is the same (clock stamps aside; the control run is
//       70 s later); an account with 20 ranked matches gets no note; the shadow throwing: a warning, the same writes and state
//   [M] mutations, each must turn its check red
const fs = require('fs'), os = require('os'), path = require('path');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB.concat(['CATCH_UP', 'GAP_SHADOW', 'SPRINT_SHADOW'])) delete process.env[k];
process.env.STATE_SALT = 's';
const PP = require(path.join(H.ROOT, 'points-plan.js'));
const TS = require(path.join(H.ROOT, 'trueskill.js'));
const VSRC = fs.readFileSync(H.VALIDATE, 'utf8');
const PSRC = fs.readFileSync(path.join(H.ROOT, 'points-plan.js'), 'utf8');

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };
const J = JSON.stringify;
const ROOT = H.ROOT.replace(/\\/g, '/');
function mutant(pairs, file) {
  let m = fs.readFileSync(path.join(H.ROOT, file || 'validate.js'), 'utf8');
  for (const [good, badS] of pairs) { if (m.indexOf(good) < 0) throw new Error('mutation anchor missing: ' + good.slice(0, 80)); m = m.split(good).join(badS); }
  m = m.replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/__dirname/g, JSON.stringify(ROOT));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sprint-shadow-mut-'));
  const p = path.join(dir, file || 'validate.js'); fs.writeFileSync(p, m);
  return { path: p, mod: () => { delete require.cache[p]; return require(p); }, src: m, done: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} } };
}
const S0 = require(path.join(H.ROOT, 'sprint-shadow.js'));

// ---- [1] pure ----
function pureOff(S) {
  const off = [];
  const t1 = (mu, sg) => PP.seedLp(TS.displayRating(mu, sg)), t2 = (mu) => PP.seedLp(TS.displayRating(mu, 3.8)) - 200;
  for (const [mu, sg] of [[25, 8.33], [27, 4.4], [30, 3.0], [20, 2], [40, 1], [33, 2.5]]) {
    const t = S.targetOf(mu, sg), want = Math.max(0, Math.min(t1(mu, sg), t2(mu)));
    if (!(t.t1 === t1(mu, sg) && t.t2 === t2(mu) && t.target === want)) off.push('targetOf(' + mu + ', ' + sg + ') ' + J(t) + ' want ' + want);
  }
  if (S.targetOf(60, 1).target > 3200 - 200 || S.targetOf(60, 1).t1 !== 3200) off.push('the cap: ' + J(S.targetOf(60, 1)));
  if (S.targetOf(10, 8).target !== 0) off.push('never under 0: ' + J(S.targetOf(10, 8)));
  if (S.targetOf(30, 3.0).target !== 2576 || S.targetOf(27, 4.4).target !== 2008) off.push('two known targets: ' + J([S.targetOf(30, 3.0), S.targetOf(27, 4.4)]));
  const wa = [[30, 500, 900, 3, 60], [30, 880, 900, 3, 20], [-5, 100, 900, 3, 0], [0, 100, 900, 3, 0], [30, 900, 900, 3, 0], [30, 950, 900, 3, 0], [30, 100, 900, 1, 0], [7, 100, 900, 3, 14], [7, 100, 900, 2.5, 11]];
  for (const [d, lp, tg, k, want] of wa) if (S.wouldAdd(d, lp, tg, k) !== want) off.push('wouldAdd(' + [d, lp, tg, k] + ') = ' + S.wouldAdd(d, lp, tg, k) + ' want ' + want);
  if (S.lineOf(20, 30, 3, 100, 30) !== null || S.lineOf(25, 30, 3, 100, 30) !== null) off.push('the 21st match is in the sprint');
  const l = S.lineOf(19, 30, 3, 100, 30);
  if (!(l && l.game === 20 && l.target === 2576 && l.under && l.add === 60)) off.push('the 20th match: ' + J(l));
  const l0 = S.lineOf(0, 30, 3, 2600, 30);
  if (!(l0 && l0.game === 1 && !l0.under && l0.add === 0)) off.push('over the target: ' + J(l0));
  return off;
}
{ const off = pureOff(S0); T('[1] the target (lower of the two readings, the cap, never under 0), wouldAdd (losses / at the target / K <= 1 = 0; (K - 1) x the gain capped at the target), lineOf (20 matches, then null)', off.length === 0, off.join(' | ')); }

// ---- [2] wiring ----
function wiringOff(src, ppSrc) {
  const off = [];
  const calls = src.split('sprintShadow.lineOf(').length - 1;
  if (calls !== 1) off.push('lineOf called ' + calls + ' time(s)');
  const iSl = src.indexOf('const sl = settleLine(cur, rs, rankX[r.id], nP, lineMode(r.id));'), iCall = src.indexOf('sprintShadow.lineOf('), iLog = src.indexOf("console.log('  settle ' + c.m + ': ' + plog(r.id)");
  if (!(iSl > 0 && iCall > iSl && iLog > iCall)) off.push('the call is not between settleLine and the settle line\'s log');
  const iCareer = src.indexOf('if (xpId) creditCareerMatch(g, matchType, rankX, xpState, careerTouched);');
  if (!(iCareer > 0 && iCareer < iSl)) off.push('the career matrix is not credited ahead of the call (the -1 assumes it is)');
  const block = src.slice(src.lastIndexOf('if (SPRINT_SHADOW_ON) {', iCall), src.indexOf('\n          }\n', iCall) + 12);
  if (!/^if \(SPRINT_SHADOW_ON\) \{\s*try \{/.test(block)) off.push('not behind SPRINT_SHADOW_ON, inside try');
  if (!/\} catch \(eS\) \{ sprintRun\.fails\+\+; ghWarn\('sprint shadow /.test(block)) off.push('no catch that warns');
  if (!/sprintShadow\.lineOf\(Math\.max\(0, catchTab\.rankedGamesOf\(xpState\[pid\(r\.id\)\]\) - 1\), pre\.mu, pre\.sigma, cur, d0 - \(sl\.sprint \| 0\)\)/.test(block)) off.push('the call does not read (career - 1, the stored rating before, cur, d0 before the sprint the rule added)');
  if (!/const pre = tsIn\.find\(\(t\) => String\(t\.id\) === String\(r\.id\)\);/.test(block)) off.push('the rating is not tsIn\'s (the stored one before the match)');
  if ((src.match(/\bsprintNote\b/g) || []).length !== 3 || !/\+ sprintNote   \/\/ O1107 shadow/.test(src)) off.push('sprintNote read anywhere but the log line');   // declared, set, read once
  if (!/^const SPRINT_SHADOW_ON = String\(process\.env\.SPRINT_SHADOW \|\| ''\)\.toLowerCase\(\) !== 'off';$/m.test(src)) off.push('no SPRINT_SHADOW switch');
  if (/sprint-shadow|sprintShadow/.test(ppSrc)) off.push('points-plan.js mentions the shadow');
  return off;
}
{ const off = wiringOff(VSRC, PSRC); T('[2] wiring: one call between settleLine and the log, behind the switch, inside try / catch; it reads career - 1 (credited above), the stored rating before (tsIn), cur, d0 before the sprint the rule added (RULES_VER 4); the note only on the log line; points-plan.js untouched', off.length === 0, off.join(' | ')); }

// ---- [3] the real main() ----
const MIN = 60000, RATING = 6, POINTS = 7;
const A = H.SID(5301), B = H.SID(5302), C = H.SID(5303);
const v = require(H.VALIDATE);
// A: a new account (no ranked match yet: no xp entry), a strong stored rating; B / C: 20+ ranked matches each
const SKILL0 = () => ({ [v.pid(A)]: { mu: 31, sigma: 3.2 }, [v.pid(B)]: { mu: 25, sigma: 2 }, [v.pid(C)]: { mu: 24, sigma: 2 } });
const XP20 = () => ({ lastWinDay: 0, games: 40, cm: { '1:0': [22, 9000, 10, 12], '0:0': [18, 4000, 9, 9] } });
const XP0 = () => ({ [v.pid(B)]: XP20(), [v.pid(C)]: XP20() });
const LP0 = () => ({ [A]: 400, [B]: 1500, [C]: 1400 });
function play(env, script) {
  const R2 = [A, B, C];
  const sc = R2.map((s, seat) => 6100 - 900 * seat);
  const S = R2.map((s, seat) => ({ sid: s, d: H.rec(0xB2, 2, 0x1107, seat, 0, false, R2, R2.map(() => 0)) }));
  const R = R2.map((s, seat) => ({ sid: s, d: H.rec(0xB1, 2, 0x1107, seat, seat + 1, seat === 0, R2, sc) }));
  const lp = LP0();
  const boards = (recs) => H.shardBoards(recs, [{ id: 5, name: 'progress', entries: [] }, { id: RATING, name: 'rating', entries: [] },
    { id: POINTS, name: 'points', entries: Object.keys(lp).map((s) => ({ steamID: s, score: lp[s] })) }, { id: 8, name: 'cp_bank', entries: [] }]);
  const rs = [];
  let state = null;
  for (const [ms, recs] of [[0, S], [6 * MIN, S.concat(R)]]) {
    const r = H.runCron(boards(recs), state ? H.advance(state, ms) : { SKILL_FILE: SKILL0(), XP_FILE: XP0() }, env || {}, script || null, 'sprint-shadow');
    rs.push(r); state = r.state;
    if (r.code !== 0) break;
  }
  return { rs, last: rs[rs.length - 1], key: H.keyOf(S[0].d), out: rs.map((x) => x.out).join('') };
}
const settled = (m) => m.rs.every((r) => r.code === 0) && new Set(m.last.state.PROCESSED_FILE || []).has(m.key);
const writes = (m) => m.rs.map((r) => r.posts.filter((p) => /SetLeaderboardScore/.test(p.url)).map((p) => p.body).sort()).map((x) => J(x)).join('\n');
// the state with the run's own clock stamps read as one: settle-stub.js rawUnclocked (ms / s / unix-minute stamps and whole UTC
//   day numbers; O1128: a reading of this file's own without the day numbers went red whenever the suite started in the minute
//   before 00:00 UTC -- test/gap-shadow.js [7] pins a pair across midnight, test/clock-mask.js keeps one reading for all)
const raw = (m) => H.rawUnclocked(m.last.raw);
const LATER = H.clockEnv(70);
const on = play(), off = play(Object.assign({ SPRINT_SHADOW: 'off' }, LATER));
const want = S0.targetOf(31, 3.2);
{
  const lineA = (on.out.match(new RegExp('  settle ' + on.key + ': ' + v.pid(A).slice(0, 8) + ' [^\\n]*')) || [''])[0];
  const lineB = (on.out.match(new RegExp('  settle ' + on.key + ': ' + v.pid(B).slice(0, 8) + ' [^\\n]*')) || [''])[0];
  const d = (/\| pts 400\+(\d+)->/.exec(lineA) || [])[1] | 0;
  const add = S0.wouldAdd(d, 400, want.target);
  T('[3] the real main(): the new account\'s first ranked win carries the note (match 1/20, his target, what K 3 would add), the 20-match account none, the run\'s summary; SPRINT_SHADOW=off: none',
    settled(on) && settled(off) && d > 0 && add > 0
    && lineA.indexOf(' [sprint shadow: match 1/20, target ' + want.target + ' (t1 ' + want.t1 + ' t2 ' + want.t2 + '), K 3 would add +' + add + ', nothing applied (O1107)]') > 0
    && lineB && !/sprint shadow/.test(lineB) && /\nsprint-shadow: 1 ranked versus line\(s\) in a player's first 20 ranked matches, 1 under the target, 1 of them a gain, K 3 would add /.test(on.out)
    && !/sprint/.test(off.out), lineA + ' / ' + (on.out.match(/\nsprint-shadow:[^\n]*/) || [''])[0]);
  T('[3] ... every board write the same byte for byte, every state file the same but for the run\'s own clock stamps, on and off (the off run 70 s later)',
    writes(on) === writes(off) && raw(on) === raw(off) && J(on.last.raw) !== J(off.last.raw), writes(on) === writes(off) ? 'state differs' : 'writes differ');
}
{
  const mu = mutant([['const sp = pre ? sprintShadow.lineOf(', 'const sp = (() => { throw new Error(\'boom\'); })() ? sprintShadow.lineOf(']]);
  try {
    const m = play(null, mu.path);
    // (it throws on every ranked line of the table -- three -- before anything is read)
    T('[3] the shadow throwing: the run exits 0, a warning a line, the same writes and state as with it off', settled(m) && (m.out.match(/::warning::sprint shadow [^\n]*: boom -- the line settled as ever \(O1107\)/g) || []).length === 3
      && writes(m) === writes(off) && raw(m) === raw(off) && /sprint-shadow: 0 ranked versus line\(s\)[^\n]*, 3 throw\(s\)/.test(m.out), (m.out.match(/[^\n]*sprint[^\n]*/g) || []).join(' / ').slice(0, 600));
  } finally { mu.done(); }
}

// ---- [M] ----
{
  const pure = [
    ['[1] the target the higher reading', ['target: Math.max(0, Math.min(t1, t2))', 'target: Math.max(0, Math.max(t1, t2))']],
    ['[1] no margin', ['MARGIN: 200,', 'MARGIN: 0,']],
    ['[1] a loss would add', ["if (!((d0 | 0) > 0) || (lp | 0) >= (target | 0) || !(k > 1)) return 0;", "if ((lp | 0) >= (target | 0) || !(k > 1)) return 0;"]],
    ['[1] not capped at the target', ['return Math.min(Math.round((k - 1) * (d0 | 0)), (target | 0) - (lp | 0));', 'return Math.round((k - 1) * (d0 | 0));']],
    ['[1] 21 matches', ['if (g >= SPRINT.GAMES) return null;', 'if (g > SPRINT.GAMES) return null;']],
  ];
  for (const [name, pair] of pure) {
    const mu = mutant([pair], 'sprint-shadow.js');
    let red = false;
    try { red = pureOff(mu.mod()).length > 0; } catch (e) { red = true; } finally { mu.done(); }
    T('[M] "' + name + '" turns [1] red', red);
  }
  const wiring = [
    ['[2] the career count not less this match', ['catchTab.rankedGamesOf(xpState[pid(r.id)]) - 1)', 'catchTab.rankedGamesOf(xpState[pid(r.id)]))']],
    ['[2] the rating after the match', ['pre.mu, pre.sigma, cur, d0 - (sl.sprint | 0))', 'r.mu, r.sigma, cur, d0 - (sl.sprint | 0))']],
    ['[2] the line after the sprint the rule added', ['cur, d0 - (sl.sprint | 0))', 'cur, d0)']],
    ['[2] out of its try / catch', ['} catch (eS) { sprintRun.fails++; ghWarn(', '} finally { sprintRun.fails += 0; } if (0) ghWarn(']],
    ['[2] the switch gone', ["const SPRINT_SHADOW_ON = String(process.env.SPRINT_SHADOW || '').toLowerCase() !== 'off';", 'const SPRINT_SHADOW_ON = true;']],
  ];
  for (const [name, pair] of wiring) {
    const mu = mutant([pair]);
    let red = false;
    try { red = wiringOff(mu.src, PSRC).length > 0; } catch (e) { red = true; } finally { mu.done(); }
    T('[M] "' + name + '" turns [2] red', red);
  }
  {
    const mu = mutant([['const sp = pre ? sprintShadow.lineOf(', 'const sp = (() => { lp[r.id] = (lp[r.id] | 0) + 1; return pre; })() ? sprintShadow.lineOf(']]);
    let red = false;
    try { const m = play(null, mu.path); red = settled(m) && !(writes(m) === writes(off) && raw(m) === raw(off)); } finally { mu.done(); }
    T('[M] "[3] the shadow moves a point" turns the byte-for-byte check red', red);
  }
}

console.log(failN ? ('sprint-shadow: ' + failN + ' FAIL') : 'sprint-shadow: all ok');
process.exit(failN ? 1 : 0);
