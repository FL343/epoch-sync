'use strict';
// O1122 shadow (companion RELEASE_073_PLAN section 9.2; gap-shadow.js): a ranked versus table with a diamond-and-up points
// line logs its rating spread and, per such line, the delta it settles with, the same line read as no mismatch (no strong-side
// cut) and read as a mismatch (the cut). Log only -- nothing moves a point, points-plan.js is untouched (RULES_VER stays).
//   [1] a fair brawl of four (spread 150, under the threshold): the official plan is none (the plain line), yet the table is
//       logged -- the 0-400 tables are the ones a slope changes; the leader's line: settled +30 = no cut, cut +10, strong side
//   [2] a mismatch (spread over 400): read as is (k 1), the settled line is the cut one; a catch-up line: logged apart, never
//       in the readings; a weak side and a loser read as such; a team table reads its team rows
//   [3] the golden cases (fixtures/points-plan/cases.json, every match case, every line read): the reading the current rule
//       picks gives the settled delta (less the catch-up) everywhere; a strong side's win: cut <= no cut
//   [4] random tables (fixed seeds; every match code of the golden cases, units / guests / ranks / tiers / deserved points at
//       random): the same self-check, and the inputs and the official plan rows come out unchanged
//   [5] the log line: no id for a guest, an absent or a finished seat; a points line carries its short id and its numbers
//   [6] wiring (validate.js): one call, after the plan and before the settles, inside try / catch, behind GAP_SHADOW_ON and a
//       ranked table; its team argument is the plan's, character for character; nothing else reads its result; points-plan.js
//       does not know it
//   [7] over the REAL validate.js main() (offline board stub): a ranked brawl with a diamond line logs one gap-shadow line and
//       the run's summary; GAP_SHADOW=off logs none and every board write and state file is the same byte for byte; the
//       shadow throwing: a warning, the same writes and state; the same pair pinned on the two sides of 00:00 UTC (O1128:
//       the UTC day numbers in the state are the run's own stamps too)
//   [M] mutations, each must turn its check red
const fs = require('fs'), os = require('os'), path = require('path');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB.concat(['CATCH_UP', 'GAP_SHADOW'])) delete process.env[k];
process.env.STATE_SALT = 's';
const PP = require(path.join(H.ROOT, 'points-plan.js'));
const GS0 = require(path.join(H.ROOT, 'gap-shadow.js'));
const VSRC = fs.readFileSync(H.VALIDATE, 'utf8');

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };
const J = JSON.stringify;
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const allL = (rows) => { const k = {}; for (const r of rows) k[r.steamID] = 'L'; return k; };
const row = (id, seat, mmr, rank, lp, des) => Object.assign({ steamID: id, seat, mmr, rank, lp }, des ? { des } : {});

// ---- [1] / [2] ----
function oneOff(GS) {
  const off = [];
  {
    const parts = [row('a', 0, 2100, 1, 4500), row('b', 1, 2000, 2, 3000), row('c', 2, 1980, 3, 2500), row('d', 3, 1950, 4, 2400)];
    const rs = PP.matchPlan(parts, 2, {});
    const sh = GS.shadowOf({ planIn: parts, matchType: 2, rsPlan: rs, kinds: allL(parts), team: {} });
    const l = sh && sh.lines[0];
    if (rs !== null) off.push('[1] the fair brawl has an official plan: ' + J(rs));
    if (!sh) off.push('[1] the fair brawl (spread 150) logged nothing');
    else {
      if (!(sh.spread === 150 && sh.k === 3 && sh.lines.length === 1)) off.push('[1] spread / k / lines: ' + J([sh.spread, sh.k, sh.lines.length]));
      if (!(l && l.side === 'S' && l.won && l.adj === 30 && l.noCut === 30 && l.cut === 10 && l.ok)) off.push('[1] the leader: ' + J(l));
    }
  }
  {
    // a mismatch: the leader (catch-up: deserved 5000 over his 4500), a diamond weak loser, two players under the floor
    const parts = [row('a', 0, 2600, 1, 4500, 5000), row('b', 1, 2000, 2, 3000), row('c', 2, 1900, 3, 2500), row('d', 3, 1700, 4, 4200)];
    const rs = PP.matchPlan(parts, 2, {});
    const sh = GS.shadowOf({ planIn: parts, matchType: 2, rsPlan: rs, kinds: allL(parts), team: {} });
    const a = sh && sh.lines.find((x) => x.steamID === 'a'), d = sh && sh.lines.find((x) => x.steamID === 'd');
    if (!(sh && sh.k === 1 && sh.lines.length === 2 && sh.diffs === 0)) off.push('[2] the mismatch: ' + J(sh && [sh.k, sh.lines.length, sh.diffs]));
    else {
      if (!(a.side === 'S' && a.won && a.cu > 0 && a.adj === rs.a.adjDelta - rs.a.catchUp && a.adj === a.cut && a.noCut === 30 && a.desGap === 500)) off.push('[2] the leader with a catch-up: ' + J([a, rs.a]));
      if (!(d.side === 'W' && !d.won && d.adj === rs.d.adjDelta && d.adj === d.cut)) off.push('[2] the diamond weak loser: ' + J([d, rs.d]));
    }
  }
  {
    // a team table (ranked true 2V2, mt 6): the strong team wins
    const parts = [row('a', 0, 2600, 1, 4600), row('b', 1, 2500, 2, 4100), row('c', 2, 2000, 3, 3000), row('d', 3, 1900, 4, 2800)];
    const team = { scores: [900, 800, 300, 200], leaverSeats: [], winTeam: 0 };
    const rs = PP.matchPlan(parts, 6, team);
    const sh = GS.shadowOf({ planIn: parts, matchType: 6, rsPlan: rs, kinds: allL(parts), team });
    if (!(sh && sh.lines.length === 2 && sh.diffs === 0 && sh.lines.every((x) => x.side === 'S' && x.won && x.cut <= x.noCut && x.cut < x.noCut))) off.push('[2] the team table: ' + J(sh));
  }
  return off;
}
{ const off = oneOff(GS0); T('[1] a fair brawl (spread 150) is logged: the leader settled +30 = no cut, cut +10 / [2] a mismatch reads as is, a catch-up apart, a weak loser, a team table', off.length === 0, off.join(' | ')); }

// ---- [3] the golden cases ----
const CASES = JSON.parse(fs.readFileSync(path.join(H.ROOT, 'fixtures', 'points-plan', 'cases.json'), 'utf8')).cases.filter((c) => c.kind === 'match');
function goldenOff(GS) {
  const off = [];
  let lines = 0, strongWins = 0;
  for (const c of CASES) {
    const parts = c.in.parts.map((p) => Object.assign({ steamID: p.id }, p));
    const team = c.in.team || {};
    const rs = PP.matchPlan(parts, c.in.mt, team);
    const sh = GS.shadowOf({ planIn: parts, matchType: c.in.mt, rsPlan: rs, kinds: allL(parts), team, floor: 0 });
    if (!sh) { off.push(c.name + ': nothing logged'); continue; }
    lines += sh.lines.length;
    for (const l of sh.lines) {
      if (l.checked && !l.ok) off.push(c.name + ' ' + l.steamID + ': settled ' + l.adj + ', no cut ' + l.noCut + ', cut ' + l.cut + ' (spread ' + sh.spread + ')');
      if (l.side === 'S' && l.won) { strongWins++; if (!(l.cut <= l.noCut)) off.push(c.name + ' ' + l.steamID + ': a strong win cut over no cut ' + J(l)); }
    }
    if (off.length > 8) break;
  }
  return { off, lines, strongWins };
}
{ const g = goldenOff(GS0); T('[3] the golden cases (' + CASES.length + ' tables, ' + g.lines + ' lines, ' + g.strongWins + ' strong wins): the current rule\'s reading gives the settled delta less the catch-up everywhere; cut <= no cut', g.off.length === 0 && g.lines > 200 && g.strongWins > 20, g.off.join(' | ')); }

// ---- [4] random tables ----
const MTS = Array.from(new Set(CASES.map((c) => c.in.mt)));
function randomOff(GS, n) {
  const off = [];
  const r = rng(0x1122);
  let tables = 0, cuts = 0;
  for (let i = 0; i < n && off.length < 6; i++) {
    const mt = MTS[Math.floor(r() * MTS.length)];
    const isTeam = PP.isTeamMt(mt), ts = isTeam ? PP.teamSizeOfMt(mt) : 0;
    const pc = isTeam ? 2 * ts : 2 + Math.floor(r() * 5);
    const ranks = Array.from({ length: pc }, (_, k) => k + 1).sort(() => r() - 0.5);
    const parts = [];
    for (let s = 0; s < pc; s++) {
      const p = row('p' + s, s, 1200 + Math.floor(r() * 1800), ranks[s], Math.floor(r() * 9000));
      if (r() < 0.3) p.des = p.lp + Math.floor(r() * 2000);
      parts.push(p);
    }
    const team = isTeam ? { scores: parts.map(() => Math.floor(r() * 1000)), leaverSeats: [], winTeam: r() < 0.5 ? null : (r() < 0.5 ? 0 : 1) } : {};
    if (isTeam && r() < 0.25) team.finished = [{ seat: pc - 1, mmr: 1200 + Math.floor(r() * 1800), lp: Math.floor(r() * 9000) }];
    if (isTeam && team.finished) parts.pop();
    const kinds = allL(parts);
    for (const p of parts) if (r() < 0.1) kinds[p.steamID] = 'q';
    const inCopy = J([parts, team, kinds]);
    const rs = PP.matchPlan(parts, mt, team);
    const rsCopy = J(rs);
    const sh = GS.shadowOf({ planIn: parts, matchType: mt, rsPlan: rs, kinds, team, floor: 0 });
    if (J([parts, team, kinds]) !== inCopy) off.push('table ' + i + ' (mt ' + mt + '): the inputs changed');
    if (J(rs) !== rsCopy) off.push('table ' + i + ' (mt ' + mt + '): the official plan rows changed');
    if (!sh) continue;
    tables++;
    for (const l of sh.lines) {
      if (l.checked && !l.ok) off.push('table ' + i + ' (mt ' + mt + ') ' + l.steamID + ': settled ' + l.adj + ', no cut ' + l.noCut + ', cut ' + l.cut + ' (spread ' + sh.spread + ', k ' + sh.k + ')');
      if (l.side === 'S' && l.won && l.cut < l.noCut) cuts++;
    }
  }
  return { off, tables, cuts };
}
{ const x = randomOff(GS0, 3000); T('[4] random tables (' + x.tables + ' logged, ' + x.cuts + ' strong wins the cut lowers): the self-check holds, inputs and the official rows unchanged', x.off.length === 0 && x.tables > 2000 && x.cuts > 200, x.off.join(' | ')); }

// ---- [5] the log line ----
{
  const parts = [row('a', 0, 2600, 1, 4500), row('g', 1, 2600, 2, 4500), row('c', 2, 1900, 3, 2500), row('d', 3, 1800, 4, 2400)];
  const team = { scores: [900, 800, 300, 200], leaverSeats: [3], winTeam: 0, absent: [{ seat: 3, mmr: 1700, lp: 2000 }], finished: [] };
  const kinds = { a: 'L', g: 'g', c: 'L', d: 'q' };
  const sh = GS0.shadowOf({ planIn: parts, matchType: 6, rsPlan: PP.matchPlan(parts, 6, team), kinds, team });
  const s = GS0.lineOf(sh, 6, (id) => 'ID' + id);
  T('[5] the log line: the points line carries its id and numbers, a guest and an absent seat none, the table not self-checked with an absent seat (Q167)',
    /^mt 0x6 pc 4 spread 800 thr 400 k 1 \| s0=IDa,L,m2600,p4500,r1,S\+,a-?\d+,n-?\d+,f-?\d+,c0,e0 ; s1=-,g,m2600,p4500,r2 ; s2=IDc,L,m1900,p2500,r3 ; s3=IDd,q,m1800,p2400,r4 ; s3=-,A,m1700,p2000,r0$/.test(s)
    && sh.lines.length === 1 && sh.lines[0].checked === false && !/IDg/.test(s), s);
}

// ---- [6] wiring ----
function wiringOff(src, ppSrc) {
  const off = [];
  const calls = src.split('gapShadow.shadowOf(').length - 1;
  if (calls !== 1) off.push('shadowOf is called ' + calls + ' time(s)');
  const iPlan = src.indexOf('const rsPlan = matchPlan(planIn, matchType, {'), iOwn = src.indexOf('const rsPlanOwn = ownRows ?'), iCall = src.indexOf('gapShadow.shadowOf(');
  const iLoop = src.indexOf('const sl = settleLine(cur, rs, rankX[r.id], nP, lineMode(r.id));');
  if (!(iPlan > 0 && iOwn > iPlan && iCall > iOwn && iLoop > iCall)) off.push('the call is not after the plan and before the settles');
  const block = src.slice(src.lastIndexOf('if (GAP_SHADOW_ON', iCall), iLoop);
  //   (O1152: and only while the season's closing rush is off -- the shadow reads the rules of rush 1, its self-check would differ)
  if (!/^if \(GAP_SHADOW_ON && lpId && anyLp && rankedNow && RUSH_RUN === 1\) \{[^\n]*\s*try \{/.test(block)) off.push('the call is not behind GAP_SHADOW_ON, a ranked table and the rush off, inside try');
  if (!/\} catch \(eG\) \{ gapRun\.fails\+\+; ghWarn\('gap-shadow /.test(block)) off.push('no catch that warns');
  const planArg = (/const rsPlan = matchPlan\(planIn, matchType, (\{[^\n]*?\}), RUSH_RUN\);/.exec(src) || [])[1];
  const shArg = (/\n\s*team: (\{[^\n]*?\}) \}\);/.exec(block) || [])[1];
  if (!planArg || planArg !== shArg) off.push('the team argument differs: plan ' + planArg + ' / shadow ' + shArg);
  if ((src.match(/\bgapSh\b/g) || []).length !== (block.match(/\bgapSh\b/g) || []).length) off.push('the shadow\'s result is read outside its block');
  if (!/^const GAP_SHADOW_ON = String\(process\.env\.GAP_SHADOW \|\| ''\)\.toLowerCase\(\) !== 'off';$/m.test(src)) off.push('no GAP_SHADOW switch');
  if (/gap-shadow|gapShadow/.test(ppSrc)) off.push('points-plan.js mentions the shadow');
  return off;
}
const PSRC = fs.readFileSync(path.join(H.ROOT, 'points-plan.js'), 'utf8');
{ const off = wiringOff(VSRC, PSRC); T('[6] wiring: one call after the plan, before the settles, behind the switch, inside try / catch; the team argument is the plan\'s; nothing else reads it; points-plan.js untouched', off.length === 0, off.join(' | ')); }

// ---- [7] over the real main() ----
const MIN = 60000, RATING = 6, POINTS = 7;
const A = H.SID(5101), B = H.SID(5102), E = H.SID(5103), D = H.SID(5104);
const v = require(H.VALIDATE);
const SKILL0 = () => ({ [v.pid(A)]: { mu: 30, sigma: 2 }, [v.pid(B)]: { mu: 25, sigma: 4 }, [v.pid(E)]: { mu: 36, sigma: 2 }, [v.pid(D)]: { mu: 27, sigma: 3 } });
const LP0 = () => ({ [A]: 3500, [B]: 2400, [E]: 6400, [D]: 2500 });
function play(env, script) {
  const R2 = [E, A, B, D];
  const sc = R2.map((s, seat) => 6100 - 900 * seat);
  const S = R2.map((s, seat) => ({ sid: s, d: H.rec(0xB2, 2, 0x1122, seat, 0, false, R2, R2.map(() => 0)) }));
  const R = R2.map((s, seat) => ({ sid: s, d: H.rec(0xB1, 2, 0x1122, seat, seat + 1, seat === 0, R2, sc) }));
  const lp = LP0();
  const boards = (recs) => H.shardBoards(recs, [{ id: 5, name: 'progress', entries: [] }, { id: RATING, name: 'rating', entries: [] },
    { id: POINTS, name: 'points', entries: Object.keys(lp).map((s) => ({ steamID: s, score: lp[s] })) }, { id: 8, name: 'cp_bank', entries: [] }]);
  const rs = [];
  let state = null;
  for (const [ms, recs] of [[0, S], [6 * MIN, S.concat(R)]]) {
    const r = H.runCron(boards(recs), state ? H.advance(state, ms) : { SKILL_FILE: SKILL0() }, env || {}, script || null, 'gap-shadow');
    rs.push(r); state = r.state;
    if (r.code !== 0) break;
  }
  return { rs, last: rs[rs.length - 1], key: H.keyOf(S[0].d), out: rs.map((x) => x.out).join('') };
}
const settled = (m) => m.rs.every((r) => r.code === 0) && new Set(m.last.state.PROCESSED_FILE || []).has(m.key);
const writes = (m) => m.rs.map((r) => r.posts.filter((p) => /SetLeaderboardScore/.test(p.url)).map((p) => p.body).sort()).map((x) => J(x)).join('\n');
// the state files with the run's own wall-clock stamps read as one (settle-stub.js rawUnclocked): every number within 3 days of
//   now in ms, seconds or minutes (the state carries all three: pending writes / signals / starts in ms, the streak events of
//   xp.json and likes.json in unix minutes) and every whole number within 3 days of today's UTC day number (SIGNALS_FILE day.d,
//   XP_FILE lastWinDay). The control run below (`off`) runs 70 s later on a shifted clock, so a ms / second / minute stamp the
//   reading misses turns [7] red every time; the pinned pair (on 2 minutes before 00:00 UTC, off 2 minutes after) does the same
//   for a day stamp. O1128 (11-30, cloud mail M1227): the day numbers were not read as stamps, and [7] went red whenever the
//   suite started in the minute before UTC midnight (the two runs on two UTC days), on reconcile main as well.
const NOW0 = H.NOW0;
const raw = (m) => H.rawUnclocked(m.last.raw);
const LATER = H.clockEnv(70);
const ROOT = H.ROOT.replace(/\\/g, '/');
function mutant(pairs, file) {
  let m = fs.readFileSync(path.join(H.ROOT, file || 'validate.js'), 'utf8');
  for (const [good, badS] of pairs) { if (m.indexOf(good) < 0) throw new Error('mutation anchor missing: ' + good.slice(0, 80)); m = m.split(good).join(badS); }
  m = m.replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/__dirname/g, JSON.stringify(ROOT));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gap-shadow-mut-'));
  const p = path.join(dir, file || 'validate.js'); fs.writeFileSync(p, m);
  return { path: p, mod: () => { delete require.cache[p]; return require(p); }, src: m, done: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} } };
}
const on = play(), off = play(Object.assign({ GAP_SHADOW: 'off' }, LATER));
{
  const lines = (on.out.match(/  gap-shadow [^\n]*/g) || []);
  T('[7] the real main(): one gap-shadow line for the table (the diamond line with its numbers), the run\'s summary; GAP_SHADOW=off: none',
    settled(on) && settled(off) && lines.length === 1 && lines[0].indexOf('gap-shadow ' + on.key + ': mt 0x2 pc 4 spread ') === 2 && /,L,m\d+,p6400,r1,[SWM]\+,a\d+,n\d+,f\d+,c0,e0 ; /.test(lines[0])
    && /\ngap-shadow: 1 ranked versus table\(s\) with a diamond-and-up points line, 1 such line\(s\), 0 self-check difference\(s\), 0 throw\(s\)/.test(on.out)
    && !/gap-shadow/.test(off.out), lines.join(' / ') + ' / ' + (on.out.match(/\ngap-shadow:[^\n]*/) || [''])[0]);
  T('[7] ... and every board write the same byte for byte, every state file the same but for the run\'s own clock stamps, on and off (the off run 70 s later: its raw state does differ)',
    writes(on) === writes(off) && raw(on) === raw(off) && J(on.last.raw) !== J(off.last.raw), (writes(on) === writes(off)) ? (raw(on) === raw(off) ? 'the control run is not later (no clock shift?)' : 'state differs') : 'writes differ');
}
// the pinned pair (O1128): the same two runs, `on` 2 minutes before the next 00:00 UTC and the control 2 minutes after it (both
//   from this process's clock, on top of any nightly shift), so they fall on two UTC days on every run, not only when the
//   suite happens to start in the minute before midnight. Two minutes each side: a run of play() takes about a second here, a
//   loaded test box many times that.
const dayOf = (m) => ((m.last.state.SIGNALS_FILE || {}).day || {}).d;
const toMid = H.toMidnightSec();
const onM = play(H.clockEnv(toMid - 120)), offM = play(Object.assign({ GAP_SHADOW: 'off' }, H.clockEnv(toMid + 120)));
{
  T('[7] the pinned pair falls on two UTC days (SIGNALS_FILE day.d one apart: the clock pin took)', settled(onM) && settled(offM) && Number.isInteger(dayOf(onM)) && dayOf(offM) === dayOf(onM) + 1,
    'day.d ' + dayOf(onM) + ' / ' + dayOf(offM));
  T('[7] ... and across 00:00 UTC every board write the same byte for byte, every state file the same but for the run\'s own clock stamps (the UTC day numbers among them)',
    writes(onM) === writes(offM) && raw(onM) === raw(offM), writes(onM) === writes(offM) ? 'state differs' : 'writes differ');
}
{
  const mu = mutant([['const gapSh = gapShadow.shadowOf({', 'const gapSh = (() => { throw new Error(\'boom\'); })() || gapShadow.shadowOf({']]);
  try {
    const m = play(null, mu.path);
    T('[7] the shadow throwing: the run exits 0, a warning, the same writes and state as with it off', settled(m) && /::warning::gap-shadow [^\n]*: boom -- the match settled as ever/.test(m.out)
      && writes(m) === writes(off) && raw(m) === raw(off) && /0 such line\(s\), 0 self-check difference\(s\), 1 throw\(s\)/.test(m.out), m.last.out.slice(-400));
  } finally { mu.done(); }
}

// ---- [M] mutations ----
{
  const pure = [
    ['[1] the mismatch reading is not over the threshold (k without the +1)', [['Math.floor(thr / spread) + 1', 'Math.floor(thr / spread)']], (G) => oneOff(G).length > 0],
    ['[2] the readings keep the deserved points (a catch-up inside them)', [['delete o.des; return o;', 'return o;']], (G) => oneOff(G).length > 0],
    ['[3] the self-check picks the wrong reading', [['adj === (spread > thr ? cut : noCut)', 'adj === (spread > thr ? noCut : cut)']], (G) => goldenOff(G).off.length > 0],
    ['[4] the readings change the plan rows in place', [['const o = Object.assign({}, r, { mmr: (r.mmr | 0) * k });', 'const o = Object.assign(r, { mmr: (r.mmr | 0) * k });']], (G) => randomOff(G, 400).off.length > 0],
    ['[4] a finished seat left out of the spread', [['planIn.concat(finished).map(', 'planIn.map(']], (G) => randomOff(G, 3000).off.length > 0],
    ['[5] a guest printed with his id', [["const show = r.steamID != null && (r.kind === 'L'", "const show = r.steamID != null && (r.kind === 'g' || r.kind === 'L'"]], (G) => {
      const parts = [row('a', 0, 2600, 1, 4500), row('g', 1, 2600, 2, 4500)];
      return /IDg/.test(G.lineOf(G.shadowOf({ planIn: parts, matchType: 2, rsPlan: PP.matchPlan(parts, 2, {}), kinds: { a: 'L', g: 'g' }, team: {} }), 2, (id) => 'ID' + id));
    }],
  ];
  for (const [name, pairs, isRed] of pure) {
    const mu = mutant(pairs, 'gap-shadow.js');
    let red = false;
    try { red = !!isRed(mu.mod()); } catch (e) { red = true; console.log('    (' + (e && e.message) + ')'); } finally { mu.done(); }
    T('[M] "' + name + '" turns its check red', red);
  }
  const wiring = [
    ['[6] the shadow\'s team argument drops the finished seats', [['team: { scores, leaverSeats: leavers0.concat(namedOnly).map(x => x.seat), winTeam: t2Win, absent: absentIn, finished: finishedIn } });', 'team: { scores, leaverSeats: leavers0.concat(namedOnly).map(x => x.seat), winTeam: t2Win, absent: absentIn } });']]],
    ['[6] the call out of its try / catch', [['} catch (eG) { gapRun.fails++; ghWarn(', '} finally { gapRun.fails += 0; } if (0) ghWarn(']]],
    ['[6] the settle reads the shadow', [['const sl = settleLine(cur, rs, rankX[r.id], nP, lineMode(r.id));', 'const sl = settleLine(cur, rs, rankX[r.id], nP, lineMode(r.id)); void (typeof gapSh !== \'undefined\' && gapSh.k);']]],
    ['[6] the switch gone', [["const GAP_SHADOW_ON = String(process.env.GAP_SHADOW || '').toLowerCase() !== 'off';", 'const GAP_SHADOW_ON = true;']]],
  ];
  for (const [name, pairs] of wiring) {
    const mu = mutant(pairs);
    let red = false;
    try { red = wiringOff(mu.src, PSRC).length > 0; } catch (e) { red = true; console.log('    (' + (e && e.message) + ')'); } finally { mu.done(); }
    T('[M] "' + name + '" turns its check red', red);
  }
  // the clock reading (settle-stub.js stampOf) with one kind of stamp left in: the pair that shows it must differ, on every run.
  //   A missing anchor or a mutant that does not load is a FAIL, not a red.
  const clockMut = [
    ['[7] the minute stamps left in (xp.json streak events, likes.json)', "  : Math.abs(x - now0 / 60000) < CLOCK_SPAN / 60000 ? 'Tmin' :", '  :', [on, off], 'the control being 70 s later'],
    ['[7] the UTC day numbers left in (O1128 undone)', " : (Number.isInteger(x) && Math.abs(x - now0 / DAY) < CLOCK_SPAN / DAY) ? 'Tday' : x);", ' : x);', [onM, offM], 'the pinned pair being on two UTC days'],
  ];
  for (const [name, good, bad, [a, b], why] of clockMut) {
    let red = false, err = '';
    try { const mu = H.stubMutant(good, bad); try { red = mu.mod.rawUnclocked(a.last.raw, NOW0) !== mu.mod.rawUnclocked(b.last.raw, NOW0); } finally { mu.done(); } } catch (e) { err = String((e && e.message) || e); }
    T('[M] "' + name + '" turns the state check red (every run, ' + why + ')', red, err);
  }
  {
    const mu = mutant([['const gapSh = gapShadow.shadowOf({', 'const gapSh = (() => { for (const k in (rsPlan || {})) rsPlan[k].adjDelta += 1; return null; })() || gapShadow.shadowOf({']]);
    let red = false;
    try { const m = play(null, mu.path); red = settled(m) && !(writes(m) === writes(off) && raw(m) === raw(off)); } finally { mu.done(); }
    T('[M] "[7] the shadow changes a plan row" turns the byte-for-byte check red (the run still settles: the change, not a crash, is what is caught)', red);
  }
}

console.log(failN ? ('gap-shadow: ' + failN + ' FAIL') : 'gap-shadow: all ok');
process.exit(failN ? 1 : 0);
