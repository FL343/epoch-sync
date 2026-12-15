'use strict';
// ============================================================
// elp-line-end.js -- O1300 (2026-12-15): how an online team's competitive endless run ended -- at its target line or short of it -- as the
//   final segment's records say it (two bits above the resume tag, 12th tail int), and what the settle does with it. On the REAL
//   teamLineEnd / ratingHistUpsert / elpSettleAll / main(). Checked:
//   [1] the records of a group: all say the same = read; one who does not say is no objection; two that differ, a group settled on a
//       common part (the real endlessCommonVerdict), no mark = not read, never a majority
//   [2] the bits never reach the resume tag (every reader masks 23 bits, scanned in the sources), never look like a seat count in byte 3
//   [3] the run row: from the final segment only, nothing moves after it, a member ended by the others' final segment has none
//   [4] ended at its line, whichever line of the job it was: a pass that raises the level
//   [5] ended short of its line: a miss, over all three kinds of readings (own / verdict only / extra); a run that stood parked too
//   [6] random duos and trios, clients that read their rows and clients that never do, late hellos, parked runs: the verdict is always
//       the one the records say, every line-end raises every level
//   [7] no mark / ELP_LINE_BIT=0 / a placement run / a line the job does not hold: exactly what the job gives without the bits
//   [8] main(): the marked records of one run settle (processed, boards, XP) exactly like the unmarked ones but for the run's verdict;
//       records whose marks differ settle as unmarked, and so does a run whose connection dropped (the common part of the two records)
//   [9] mutations
// ============================================================
const { spawnSync } = require('child_process');
const path = require('path'), fs = require('fs'), os = require('os');
const SCRUB = ['PT_MODE', 'STRICT_BOARDS', 'APPLY_MMR', 'ALLOW_TEST', 'DEMO_APPID', 'RANKED_LB', 'LP_LB', 'XP_LB', 'SEASON_NOW', 'ELP_IDLE_MS', 'COUCH_DUO', 'ENDLESS_LB', 'ENDLESS_LB_TRIO', 'ENDLESS_LB_QUAD',
  'ENDLESS_RATING_LB', 'ENDLESS_TIERCUT_LB', 'TIERCUT_CARRIER_SID', 'ELP_PUB_VER', 'ELP_CUTOVER_MS', 'ELP_DEV_VER', 'ELP_LINE_BIT', 'GITHUB_STEP_SUMMARY'];
for (const k of SCRUB) delete process.env[k];
process.env.STATE_SALT = 's';
const ROOT = path.join(__dirname, '..');
const v = require(path.join(ROOT, 'validate.js'));
const attest = require(path.join(ROOT, 'attest.js'));
const PP = require(path.join(ROOT, 'points-plan.js'));
const SRC = fs.readFileSync(path.join(ROOT, 'validate.js'), 'utf8');

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };
const J = (x) => JSON.stringify(x);
const MIN = 60000, DAY = 86400000, T0 = 1764000000000, F = attest.SEG_FINAL, SUS = attest.SEG_SUSPENDED;
const V8 = { v7: true, quit: false, v8: true }, END = (end) => Object.assign({}, V8, { end });
const KNOW = 1 << 23, HIT = 1 << 24, MARK = { hit: KNOW | HIT, short: KNOW, none: 0 };
const SID = (n) => '7656119800' + String(n).padStart(7, '0');
const S = (L, Lm, s, last, run) => ({ L, Lm, s, last, run });
const rowOf = (x) => [x.L, x.Lm, x.s, x.last, x.run, -1];
const SEED0 = 2;   // a run seed of target offset 0: the target is the line
const Tt = (L, seed) => PP.elpTargetOfL8(L, seed == null ? SEED0 : seed);

// a placed player of family fam holding these version 8 readings (the first = the row's), xs = his extras
function holder(m, st, n, fam, set, lp, xs, t) {
  const p = m.pid(SID(n)), t0 = t || T0;
  st.hist[m.ratingHistKey(p, fam, 0)] = { best: [0, 0], runs: [[1, 44, t0, 2, 0, 44, t0, 1 | m.ELP_R_V8, 1, null, rowOf(set[0]).concat([44]), rowOf(set[0]), set.map(rowOf)]], old: [], t: t0 };
  st.hist[m.elpAllKey(p, 0)] = Object.assign({ lp, placed: 1, seedRun: [fam, 1], n: 5, ring: [], t: t0, lv8: { [fam]: set[0] }, lvs8: { [fam]: set.slice() } }, xs ? { lvx8: { [fam]: xs } } : {});
  return p;
}
const C = (m, st, p) => st.hist[m.elpAllKey(p, 0)];
const runOf = (m, st, p, fam, id) => st.hist[m.ratingHistKey(p, fam, 0)].runs.find((q) => (q[0] >>> 0) === id);
// one team run of these members (each [set, extras]) at `depth`; o = { end, park (a save point), lv }: each member's settled run + points
function play(m, fam, members, depth, o) {
  const st = { hist: {} }, ps = members.map((x, i) => holder(m, st, 20 + i, fam, x[0], 4200, x[1])), at = T0 + 10 * MIN, rid = 901, a = o || {};
  m.elpTeamNote(st, rid, ps, fam, 0, at);
  if (a.park) for (const p of ps) m.ratingHistUpsert(st, p, fam, 0, rid, a.park, at, SUS, SEED0, V8);
  for (const p of ps) m.ratingHistUpsert(st, p, fam, 0, rid, depth, at + MIN, F, SEED0, a.end === undefined ? V8 : END(a.end));
  m.elpSettleAll(st, 0, at + 2 * MIN);
  return { st, seats: ps.map((p) => ({ r: runOf(m, st, p, fam, rid), c: C(m, st, p) })), lns: ((st.elpTeam || {})[String(rid)] || {}).lvLns8 };
}
const strip = (w) => { const s = JSON.parse(J(w.st)); for (const k of Object.keys(s.hist)) for (const r of s.hist[k].runs || []) r[7] &= ~(v.ELP_R_KNOW | v.ELP_R_HIT); return J(s); };

// ---- [1] the records of a group ----
const PC = 2, AT = 11 + 3 * PC;
const sidPair = (sid) => { const b = BigInt(sid); return [Number(b & 0xFFFFFFFFn) | 0, Number((b >> 32n) & 0xFFFFFFFFn) | 0]; };
function rec(sids, seat, tail, o) {
  const a = o || {}, d = [0xB1, 3, 7, a.hash || 0x1300, a.seed == null ? SEED0 : a.seed, seat, 0, 0, sids.length, 900];
  for (let i = 0; i < sids.length; i++) d.push((a.scores || [4000, 3000, 2000])[i]);
  d.push(a.disp | 0);
  for (const s of sids) d.push(...sidPair(s));
  for (const x of tail) d.push(x | 0);
  return { steamID: sids[seat], d, roster: v.decodeRoster(d), dispCode: a.disp | 0 };
}
const COMP = attest.SEG_COMP | attest.SEG_LINE | attest.SEG_V8;
const TAIL = (s, e, flags, w) => [s, e, 0, 0, 0, COMP | flags, 0, 0, 0, 0, 0, w];
const DUO = [SID(1), SID(2)], TRIO = [SID(1), SID(2), SID(3)];
const grp = (sids, ws) => sids.map((s, i) => rec(sids, i, TAIL(25, 26, F, ws[i])));
function sGroup(m) {
  const e = [], want = (label, g, w) => { const a = m.teamLineEnd(g); if (a.end !== w) e.push(label + ': read ' + J(a) + ', want ' + w); };
  want('both at the line', grp(DUO, [MARK.hit, MARK.hit]), true);
  want('both short of it', grp(DUO, [MARK.short, MARK.short]), false);
  want('one does not say', grp(TRIO, [MARK.hit, 0, MARK.hit | 77]), true);
  want('one says, beside a resume tag', grp(DUO, [MARK.short | 0x7FFFFF, 0]), false);
  want('nobody says', grp(DUO, [0x7FFFFF, 0]), null);
  want('two of three at the line, one not', grp(TRIO, [MARK.hit, MARK.hit, MARK.short]), null);
  want('a hit bit without the know bit', grp(DUO, [HIT, HIT]), null);
  want('tails of 11 ints (an older writer)', grp(DUO, [0, 0]).map((r) => Object.assign({}, r, { d: r.d.slice(0, AT + 11) })), null);
  // a run whose connection dropped: the one who left wrote 27, the other played on and ended at the line 28 alone
  const c = m.endlessCommonVerdict([rec(DUO, 0, TAIL(25, 28, F, MARK.hit), { disp: 0 }), rec(DUO, 1, TAIL(25, 27, 0, 0), { disp: 2, scores: [3900, 2900] })]);
  if (!c || c.depth !== 27) e.push('the common part is not the case it should be: ' + J(c && c.depth));
  else { want('settled on a common part: the depth of one, the mark of the other', c.g, null); if (!c.g.some((r) => r.d[AT + 11] & KNOW)) e.push('the common part dropped the mark by itself (the case tests nothing)'); }
  return e;
}
// ---- [2] the resume tag ----
function sTag(m) {
  const e = [];
  for (const tag of [0, 1, 0x123456, 0x7FFFFF]) for (const w of [0, MARK.short, MARK.hit]) { const t = m.endlessTail(rec(DUO, 0, TAIL(25, 26, F, tag | w)).d); if (t.resumeTag !== tag) e.push('tag ' + tag + ' read as ' + t.resumeTag + ' under the mark ' + w); }
  if (m.TAIL_KNOW !== 1 << 23 || m.TAIL_HIT !== 1 << 24) e.push('the two bits moved: ' + m.TAIL_KNOW + ' / ' + m.TAIL_HIT + ' (the clients write 23 and 24)');
  if (attest.RESUME_TAG_MASK !== 0x7FFFFF || (attest.RESUME_TAG_MASK & (KNOW | HIT))) e.push('the mark overlaps the resume tag: ' + attest.RESUME_TAG_MASK);
  for (const w of [MARK.short, MARK.hit]) for (const tag of [0, 0x7FFFFF, 0x020000, 0x080000]) { const b3 = ((tag | w) >>> 16) & 0xff; if (b3 >= 2 && b3 <= 8) e.push('byte 3 of a marked int reads as a seat count: ' + b3); }
  return e;
}
function sReaders(src) {   // every line that reads the 12th tail int masks it (or is the mark's own reader)
  const bad = [];
  for (const [f, s] of Object.entries(src)) s.split('\n').forEach((l, i) => { if (/\[\s*at \+ 11\s*\]/.test(l) && !/RESUME_TAG_MASK/.test(l) && !/const at = 11 \+ 3 \* \(r\.d\[8\] \| 0\), w = /.test(l)) bad.push(f + ':' + (i + 1)); });
  return bad;
}
// ---- [3] the run row ----
function sRow(m) {
  const e = [], st = { hist: {} }, p = m.pid(SID(1)), K = m.ELP_R_KNOW, H = m.ELP_R_HIT, bits = (id) => { const r = st.hist[m.ratingHistKey(p, 'duo', 0)].runs.find((q) => q[0] === id); return r ? r[7] & (K | H) : -1; };
  const up = (id, d, fl, end, t) => m.ratingHistUpsert(st, p, 'duo', 0, id, d, T0 + t * MIN, fl, SEED0, END(end));
  up(1, 5, 0, true, 0); if (bits(1)) e.push('a checkpoint segment left the mark');
  up(1, 8, SUS, false, 1); if (bits(1)) e.push('a save segment left the mark');
  up(1, 10, F, true, 2); if (bits(1) !== (K | H)) e.push('the final segment: ' + bits(1));
  up(1, 10, F, false, 3); if (bits(1) !== (K | H)) e.push('a later segment moved it: ' + bits(1));
  up(1, 9, 0, null, 4); if (bits(1) !== (K | H)) e.push('a late checkpoint segment took it away: ' + bits(1));
  up(2, 10, F, false, 5); if (bits(2) !== K) e.push('a first and final segment, short of the line: ' + bits(2));
  up(3, 10, F, null, 6); if (bits(3)) e.push('not known: ' + bits(3));
  up(4, 5, 0, null, 7); m.ratingHistFinal(st, p, 'duo', 0, 4); up(4, 5, F, true, 8); if (bits(4)) e.push('a run the others ended took a mark: ' + bits(4));
  return e;
}
// ---- [4] / [5] one run ----
const HI = S(3000, 3000, 3, 1, 1), LO = S(2600, 2600, 3, 1, 1);   // the member who sets the line / the other: lines 30 and 26
function sHit(m) {
  const e = [];
  for (const park of [0, 20]) {
    const w = play(m, 'duo', [[[HI]], [[LO]]], Tt(2600), { end: true, park });
    if (J(w.lns) !== '[30,26]') e.push('the lines are not the case they should be: ' + J(w.lns));
    w.seats.forEach((q, i) => { if (q.r[5] > q.r[1] || !(q.r[4] > 0)) e.push('seat ' + i + (park ? ' (parked)' : '') + ' ended at the line 26, judged against ' + q.r[5] + ', ' + q.r[4] + ' points'); if (!(q.r[11][0] > q.r[10][0])) e.push('seat ' + i + (park ? ' (parked)' : '') + ' passed, the level went ' + q.r[10][0] + ' -> ' + q.r[11][0]); });
  }
  return e;
}
function sShort(m) {
  const e = [];
  for (const park of [0, 20]) {
    const w = play(m, 'duo', [[[HI]], [[LO]]], Tt(2600), { end: false, park }), w0 = play(m, 'duo', [[[HI]], [[LO]]], Tt(2600), { park });
    if (!w0.seats.every((q) => q.r[4] > 0)) e.push('the case does not tell the rules apart');
    w.seats.forEach((q, i) => { if (q.r[5] <= q.r[1] || q.r[4] >= 0) e.push('seat ' + i + (park ? ' (parked)' : '') + ' ended short at 26, judged against ' + q.r[5] + ', ' + q.r[4] + ' points'); if (q.r[11][0] > q.r[10][0]) e.push('seat ' + i + ' ended short, the level rose'); });
  }
  return e;
}
const XT = S(3600, 4300, 3, 1, 1), TOP = S(4000, 4000, 3, 1, 1), MID = S(3400, 3400, 3, 1, 1);
function sShortExtra(m) {
  const e = [], mem = [[[TOP]], [[MID], [XT]]], w0 = play(m, 'duo', mem, Tt(3600)), w = play(m, 'duo', mem, Tt(3600), { end: false });
  if (!(w0.seats[1].r[5] === Tt(3600) && w0.seats[1].r[4] > 0)) e.push('the case does not tell the rules apart: ' + J(w0.seats[1].r));
  if (w.seats[1].r[5] <= w.seats[1].r[1] || w.seats[1].r[4] >= 0) e.push('ended short at the extra\'s line 36, judged against ' + w.seats[1].r[5] + ', ' + w.seats[1].r[4] + ' points');
  return e;
}
const pickBy = (depth) => (a) => ({ score: depth >= a.t ? 100 : -40 });
function sShortVerdictOnly(m) {
  const e = [], depth = Tt(3600), reads = [{ x: TOP, L: 4000 }, { x: MID, L: 3600, verdictOnly: true }];
  for (const resumed of [false, true]) {
    const a = m.elpLvChoose8(reads, depth, SEED0, false, -1, resumed, pickBy(depth)), b = m.elpLvChoose8(reads, depth, SEED0, false, -1, resumed, pickBy(depth), false);
    if (a.pick.t !== depth) e.push('the case does not tell the rules apart');
    if (b.pick.t !== Tt(4000)) e.push('ended short at the verdict-only line' + (resumed ? ' (parked)' : '') + ', judged against ' + b.pick.t);
  }
  const h = m.elpLvChoose8([{ x: TOP, L: 3600 }, { x: MID, L: 3600, verdictOnly: true }], depth, SEED0, false, -1, false, pickBy(depth), true);
  if (h.pick.t !== depth || h.outs.length !== 1) e.push('ended at the line: ' + J([h.pick.t, h.outs.length]));
  return e;
}
// ---- [6] random teams ----
function sRandom(m, out) {
  const e = []; let sd = 7, ends = 0, short = 0, other = 0;
  const rnd = () => { sd = (sd * 1103515245 + 12345) & 0x7fffffff; return (sd >>> 8) / 0x7fffff; };
  for (const [fam, N] of [['duo', 2], ['trio', 3]]) for (const reads of ['row', 'own', 'mix']) for (let t = 0; t < 60; t++) {
    const st = { hist: {} }, sets = [], base = 2600 + Math.floor(rnd() * 1800);
    const ps = Array.from({ length: N }, (_, i) => { const L = base + Math.floor(rnd() * 500), k = 1 + Math.floor(rnd() * 3), set = []; for (let j = 0; j < k; j++) set.push(S(L + 330 * j, L + 300 * j, 3 + j, j & 1, 1)); sets.push(set); return holder(m, st, 40 + i, fam, set, 4000); });
    const own = sets.map((s) => s[Math.floor(rnd() * s.length)]);
    for (let i = 0; i < 8; i++) {
      const xs = ps.map((p, j) => (reads === 'row' || (reads === 'mix' && rnd() < 0.5)) ? C(m, st, p).lv8[fam] : own[j]);
      const w = rnd() < 0.2 ? Math.floor(rnd() * N) : -1, L = Math.max(...xs.filter((x, j) => j !== w).map((x) => x.L)), seed = 1 + t * 100 + i, Tc = Tt(PP.elpLineOfL8(L) * 100, seed);
      const hit = rnd() < 0.5; let depth = hit ? Tc : Math.max(16, Tc - 1 - Math.floor(rnd() * 8));
      if (!hit && rnd() < 0.6) {   // at the depth of another line the job holds
        let best = 0; for (const p of ps) for (const z of C(m, st, p).lvs8[fam]) { const q = Tt(PP.elpLineOfL8(z.L) * 100, seed); if (q < Tc && q > best && q > 15) best = q; }
        if (best) { depth = best; other++; }
      }
      const rid = 5000 + i, at = T0 + (10 + 100 * i) * MIN, park = rnd() < 0.25 ? Math.floor((depth - 1) / 5) * 5 : 0;
      m.elpTeamNote(st, rid, ps, fam, 0, at);
      if (park) for (const p of ps) m.ratingHistUpsert(st, p, fam, 0, rid, park, at, SUS, seed, V8);
      for (const p of ps) m.ratingHistUpsert(st, p, fam, 0, rid, depth, at + MIN, F, seed, END(hit));
      m.elpSettleAll(st, 0, at + 2 * MIN);
      ps.forEach((p, j) => {
        const r = runOf(m, st, p, fam, rid), tag = fam + ' ' + reads + ' team ' + t + ' run ' + i + ' seat ' + j;
        if (!r || r[3] !== 2) { e.push(tag + ' not settled'); return; }
        if (hit) { ends++; if (r[5] > depth) e.push(tag + ': ended at its line ' + depth + ', judged against ' + r[5]); else if (!(r[11][0] > r[10][0])) e.push(tag + ': passed, the level went ' + r[10][0] + ' -> ' + r[11][0]); }
        else { short++; if (r[5] <= depth) e.push(tag + ': ended short at ' + depth + ', judged against ' + r[5]); }
        own[j] = PP.elpLevelStep8(xs[j], { pass: hit, depth, T: Tc, quit: false, placing: -1 });
      });
    }
  }
  if (out) Object.assign(out, { ends, short, other });
  return e;
}
// ---- [7] exactly as without ----
function withLever(val, fn) { process.env.ELP_LINE_BIT = val; try { return fn(); } finally { delete process.env.ELP_LINE_BIT; } }
function sSame(m, off) {
  const e = [];
  for (const depth of [Tt(2600), Tt(2600) - 1, Tt(3000), Tt(3000) + 4]) for (const park of [0, 20]) {
    const w0 = play(m, 'duo', [[[HI]], [[LO]]], depth, { park });
    if (J(play(m, 'duo', [[[HI]], [[LO]]], depth, { park, end: null }).st) !== J(w0.st)) e.push('not known at ' + depth + ' is not the unmarked result');
    if (off) for (const end of [true, false]) if (strip(play(off, 'duo', [[[HI]], [[LO]]], depth, { park, end })) !== J(w0.st)) e.push('ELP_LINE_BIT=0, end ' + end + ' at ' + depth + ' moved something');
  }
  // a line the job does not hold: ended at 28 (lines 30 / 26), short of a line past every one
  for (const [depth, end] of [[28, true], [Tt(3000) + 4, false]]) if (strip(play(m, 'duo', [[[HI]], [[LO]]], depth, { end })) !== J(play(m, 'duo', [[[HI]], [[LO]]], depth).st)) e.push('no line of the job fits (' + depth + ', ' + end + '): not the unmarked result');
  // a placement run, a solo run
  const reads = [HI, LO].map((x) => ({ x, L: x.L })), val = (a) => ({ score: -a.t });
  for (const end of [true, false]) { const a = m.elpLvChoose8(reads, 26, SEED0, false, 1, false, val), b = m.elpLvChoose8(reads, 26, SEED0, false, 1, false, val, end); if (J([a.pick, a.carry, a.outs]) !== J([b.pick, b.carry, b.outs])) e.push('a placement run read the mark (' + end + ')'); }
  const solo = (end) => { const st = { hist: {} }, p = holder(m, st, 1, 'solo', [LO, HI], 4200); m.ratingHistUpsert(st, p, 'solo', 0, 77, 26, T0 + 10 * MIN, F, SEED0, end === undefined ? V8 : END(end)); m.elpSettleAll(st, 0, T0 + 20 * MIN); return { st }; };
  if (strip(solo(false)) !== J(solo().st)) e.push('a run without a roster read the mark');
  return e;
}

console.log('-- O1300 how a team run ended --');
const run = (label, fn) => { let e; try { e = fn(); } catch (err) { e = ['threw: ' + String(err && err.stack || err).slice(0, 400)]; } T(label, !e.length, e.length + ': ' + e.slice(0, 3).join(' | ')); };
run('[1] the records of a group: agreed = read, silent = no objection; differing / a common part / no mark = not read', () => sGroup(v));
run('[2] the resume tag is the same under every mark; 23 bits, no overlap; byte 3 never a seat count', () => sTag(v));
const ROOTS = require(path.join(__dirname, 'root-listing.js')).rootEntries(ROOT).filter((f) => f.endsWith('.js')), TOOLS = fs.existsSync(path.join(ROOT, 'tools')) ? fs.readdirSync(path.join(ROOT, 'tools')).filter((f) => f.endsWith('.js')).map((f) => 'tools/' + f) : [];
const SRCS = {}; for (const f of ROOTS.concat(TOOLS)) SRCS[f] = fs.readFileSync(path.join(ROOT, f), 'utf8');
run('[2] every reader of the 12th tail int masks it', () => { const b = sReaders(SRCS); return b.length ? b : (/\[\s*at \+ 11\s*\]/.test(SRCS['validate.js']) ? [] : ['the scan finds no reader at all']); });
run('[3] the run row: the final segment only, nothing after it, none on a run the others ended', () => sRow(v));
run('[4] ended at its line, not the job\'s first one: a pass, the level of both rises (parked too)', () => sHit(v));
run('[5] ended short of its line, another line at the depth: a miss for both (parked too)', () => sShort(v));
run('[5] the same through an extra reading', () => sShortExtra(v));
run('[5] the same through a verdict-only reading; ended there: kept', () => sShortVerdictOnly(v));
const cnt = {};
run('[6] random teams: the verdict is the one the records say, every line-end raises the level', () => sRandom(v, cnt));
T('[6] the random teams reach the cases (line-ends ' + cnt.ends + ', short ' + cnt.short + ', short runs at the depth of another line ' + cnt.other + ')', cnt.ends > 2000 && cnt.short > 2000 && cnt.other > 300);

// a copy of validate.js (the lever's twin and the mutants)
function modOf(pairs) {
  const R = ROOT.replace(/\\/g, '/'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elp-line-end-')), f = path.join(dir, 'validate.js');
  let s = SRC;
  for (const [good, badS] of pairs) { if (s.split(good).length !== 2) throw new Error('mutation anchor x' + (s.split(good).length - 1) + ': ' + good.slice(0, 80)); s = s.split(good).join(badS); }
  fs.writeFileSync(f, s.replace(/require\('\.\//g, "require('" + R + '/').replace(/__dirname/g, J(R)));
  try { return require(f); } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (err) {} }
}
const OFF = withLever('0', () => modOf([]));
run('[7] not known / ELP_LINE_BIT=0 / no line fits / a placement run / no roster: exactly the result without the mark', () => sSame(v, OFF));

// ---- [8] main() ----
const FILE_VARS = Array.from(new Set(Array.from(SRC.matchAll(/process\.env\.([A-Z0-9_]+_FILE)\b/g), (x) => x[1])));
const STUB = [
  "const fs = require('fs');",
  "const FX = JSON.parse(fs.readFileSync(process.env.STUB_FIXTURE, 'utf8'));",
  'const byId = {}; for (const b of FX.boards) byId[String(b.id)] = b;',
  'let nextId = 90000;',
  'const resp = (o) => { const t = JSON.stringify(o); return { ok: true, status: 200, text: async () => t }; };',
  'global.fetch = async (url, init) => {',
  '  const u = String(url);',
  "  if (init && init.method === 'POST') {",
  "    fs.appendFileSync(process.env.STUB_LOG, JSON.stringify({ url: u, body: String(init.body || '') }) + '\\n');",
  '    if (/FindOrCreateLeaderboard/.test(u)) { const id = nextId++; return resp({ result: { result: 1, leaderboard: { leaderBoardID: id, leaderboardid: id } } }); }',
  '    return resp({ result: { result: 1 } });',
  '  }',
  '  if (/GetLeaderboardsForGame/.test(u)) return resp({ response: { leaderboards: FX.boards.map(b => ({ id: b.id, name: b.name, entries: b.entries.length })) } });',
  '  if (/GetLeaderboardEntries/.test(u)) {',
  '    const b = byId[/leaderboardid=([0-9]+)/.exec(u)[1]];',
  '    let ents = b ? b.entries : [];',
  '    const around = /RequestAroundUser/.test(u) ? /steamid=([0-9]+)/.exec(u)[1] : null;',
  '    if (around) ents = ents.filter(e => String(e.steamID) === around);',
  '    const rs = /rangestart=([0-9]+)/.exec(u);',
  '    if (!around && rs && Number(rs[1]) > 1) ents = [];',
  '    return resp({ leaderboardEntryInformation: { leaderboardEntries: ents.map(e => ({ steamID: String(e.steamID), score: e.score | 0, detailData: e.detailData || \'\' })) } });',
  '  }',
  '  return resp({});',
  '};',
].join('\n');
const hexLE = (arr) => arr.map((n) => { const b = ((n | 0) >>> 0).toString(16).padStart(8, '0'); return b.slice(6, 8) + b.slice(4, 6) + b.slice(2, 4) + b.slice(0, 2); }).join('');
const HASH = 0x43900, NOW = Date.now();
function job(marks, env, shape) {   // shape: each seat's [end depth, flags, disposition] (default: both 26, final, finished)
  const recs = DUO.map((s, i) => { const q = shape ? shape[i] : [26, F, 0]; return rec(DUO, i, TAIL(25, q[0], q[1], marks[i]), { hash: HASH, disp: q[2] }); }), key = v.teamRunKey(DUO, 0, SEED0), m = HASH + '_' + SEED0 + '_7';
  const solo = { runs: {}, wait: {}, ms: {}, held: {}, hist: {} };
  for (let d = 0; d < 25; d += 5) { const f = { startDepth: d, endDepth: d + 5, flags: COMP }, k = 'seg' + d, plan = v.soloChainPlan(solo, key, f, k, NOW - DAY); v.soloAdvance(solo, key, f, k, plan, NOW - DAY); }
  const ps = [holder(v, solo, 1, 'duo', [HI], 4200, null, NOW - 3 * DAY), holder(v, solo, 2, 'duo', [LO], 4200, null, NOW - 3 * DAY)], rid = v.ratingRunId(key);
  v.elpTeamNote(solo, rid, ps, 'duo', 0, NOW - DAY);
  for (const p of ps) v.ratingHistUpsert(solo, p, 'duo', 0, rid, 25, NOW - DAY, 0, SEED0, V8);
  const boards = []; for (let i = 0; i < 50; i++) boards.push({ id: 1000 + i, name: 'shard_' + i, entries: i < 2 ? [{ steamID: DUO[i], score: 1, detailData: hexLE(recs[i].d) }] : [] });
  for (const [id, name] of [[5, 'progress'], [6, 'rating'], [7, 'points'], [8, 'cp_bank'], [15, 'endless_board'], [11, 'endless_board_trio'], [12, 'endless_board_quad'], [16, 'endless_comp_duo'], [13, 'endless_comp_trio'], [17, 'endless_comp_quad']]) boards.push({ id, name, entries: [] });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elp-line-end-job-'));
  try {
    const p = (n) => path.join(dir, n), stateEnv = {};
    fs.writeFileSync(p('stub.js'), STUB); fs.writeFileSync(p('fx.json'), J({ boards })); fs.writeFileSync(p('post.log'), '');
    for (const k of FILE_VARS) stateEnv[k] = p(k.toLowerCase() + '.json');
    fs.writeFileSync(stateEnv.SOLO_FILE, J(solo));
    const starts = {}; starts[m] = { t0: NOW - 30 * MIN, mt: 7, roster: {}, settled: [] }; DUO.forEach((s, i) => { starts[m].roster[i] = v.pid(s); }); fs.writeFileSync(stateEnv.STARTS_FILE, J(starts));
    const base = Object.assign({}, process.env); for (const k of SCRUB) delete base[k];
    const r = spawnSync(process.execPath, ['-r', p('stub.js'), path.join(ROOT, 'validate.js')], { cwd: dir, encoding: 'utf8', timeout: 120000, env: Object.assign(base, { STEAM_PUBLISHER_KEY: 'k', APPID: '1', LB_PREFIX: 'shard_', RANKED_LB: 'rating', LP_LB: 'points', XP_LB: 'progress',
      STATE_SALT: 's', SEASON_NOW: '2026-10-01T12:00:00Z', STUB_FIXTURE: p('fx.json'), STUB_LOG: p('post.log'), CONCURRENCY: '1', STRICT_BOARDS: '0', READ_RETRY_MS: '0' }, stateEnv, env || {}) });
    const rd = (k) => { try { return JSON.parse(fs.readFileSync(stateEnv[k], 'utf8')); } catch (err) { return null; } }, out = (r.stdout || '') + (r.stderr || ''), so = rd('SOLO_FILE') || { hist: {} };
    const posts = fs.readFileSync(p('post.log'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => /SetLeaderboardScore/.test(x.url) && /leaderboardid=(5|8|16)(&|$)/.test(x.body)).map((x) => ['leaderboardid', 'steamid', 'score'].map((n) => (new RegExp('(?:^|&)' + n + '=([^&]*)').exec(x.body) || [])[1]).join(' ')).sort();
    const runs = ps.map((q) => ((so.hist[v.ratingHistKey(q, 'duo', 0)] || {}).runs || []).find((x) => (x[0] >>> 0) === rid));
    return { code: r.status, out, posts, processed: (rd('PROCESSED_FILE') || []).indexOf(m) >= 0, runs, signals: J(((rd('SIGNALS_FILE') || {}).flagged) || {}) };
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (err) {} }
}
{
  const none = job([0, 0]), hit = job([MARK.hit, MARK.hit]), short = job([MARK.short, MARK.short]), differ = job([MARK.hit, MARK.short]), off = job([MARK.short, MARK.short], { ELP_LINE_BIT: '0' });
  const sh = (r) => J({ code: r.code, processed: r.processed, posts: r.posts, runs: r.runs && r.runs.map((x) => x && [x[1], x[4], x[5], x[7], x[10] && x[10][0], x[11] && x[11][0]]) }) + (r.processed ? '' : r.out.slice(-400));
  const okRun = (r) => r.code === 0 && r.processed && r.runs.every((x) => x && x[3] === 2) && r.posts.length >= 4;
  T('[8] every variant settles: processed, the competitive board, XP', [none, hit, short, differ, off].every(okRun), [none, hit, short, differ, off].map(sh).join(' || '));
  T('[8] boards, XP, CP and flags are the same whatever the marks say', [hit, short, differ, off].every((r) => J(r.posts) === J(none.posts) && r.signals === none.signals), [none, hit, short].map((r) => J(r.posts)).join(' || '));
  T('[8] at the line 26: both pass and rise; short of a deeper one at 26: both miss', hit.runs.every((x) => x[4] > 0 && x[11][0] > x[10][0]) && short.runs.every((x) => x[4] < 0 && x[5] > 26 && x[11][0] < x[10][0]), sh(hit) + ' || ' + sh(short));
  const bare = (r) => J(r.runs.map((x) => [x[1], x[3], x[4], x[5], x[7] & ~(v.ELP_R_KNOW | v.ELP_R_HIT), x[10], x[11], x[12]]));
  T('[8] records that differ / the lever at 0: the unmarked verdict', bare(differ) === bare(none) && bare(off) === bare(none) && none.runs.every((x) => x[4] > 0), sh(none) + ' || ' + sh(differ) + ' || ' + sh(off));
  // the teammate lost the host at 26 (host-left), the host played on alone and ended at his line 28: settled at 26, the mark not read
  const DROP = [[28, F, 0], [26, 0, 2]], d0 = job([0, 0], null, DROP), d1 = job([MARK.hit, 0], null, DROP);
  T('[8] a dropped connection settles on the common part (26) exactly as unmarked, the mark is not read', okRun(d0) && okRun(d1) && d1.runs.every((x) => x[1] === 26 && !(x[7] & v.ELP_R_KNOW)) && bare(d0) === bare(d1) && J(d0.posts) === J(d1.posts) && /know 1\/2 not read/.test(d1.out), sh(d0) + ' || ' + sh(d1));
  T('[8] the log says how many records carry a mark and how they read (none without a mark)', /line-end \S+: know 2\/2 at the line depth 26/.test(hit.out) && /know 2\/2 short of the line depth 26/.test(short.out) && /know 2\/2 not read/.test(differ.out) && !/line-end/.test(none.out));
}

// ---- [9] mutations ----
const FIT = 'all.filter((a) => elpLvEndFits(a.t, depth, end)), ended = fit.length ? !!end : null;';
for (const [label, pairs, fn] of [
  ['a common part keeps the mark', [['    if (r.commonOwn !== undefined) mixed = true;\n', '']], sGroup],
  ['a majority decides', [['(!mixed && v.length === 1) ? v[0] : null', '(!mixed && v.length) ? v[0] : null']], sGroup],
  ['a hit bit without the know bit counts', [['if (w & TAIL_KNOW) says.set(', 'if (w & (TAIL_KNOW | TAIL_HIT)) says.set(']], sGroup],
  ['the bits moved', [['TAIL_KNOW = 1 << 23, TAIL_HIT = 1 << 24;', 'TAIL_KNOW = 1 << 25, TAIL_HIT = 1 << 26;']], sTag],
  ['the tail\'s resume tag unmasked', [['((d[at + 11] >>> 0) & attest.RESUME_TAG_MASK) : 0 };', '(d[at + 11] >>> 0) : 0 };']], sTag],
  ['any segment leaves the mark', [['const end = (fin && lv && lv.end != null)', 'const end = (lv && lv.end != null)']], sRow],
  ['a later segment moves the mark', [['? 0 : (quit | end));', '? end : (quit | end));']], sRow],
  ['the mark is lost on the next segment', [[' | ((r[7] | 0) & (ELP_R_KNOW | ELP_R_HIT)) | ', ' | ']], sRow],
  ['one reading kept after a line-end', [['  if (fit.length) keep8 = fit;', '  if (fit.length) keep8 = end ? [fit[0]] : fit;']], sRandom],
  ['a line-end is not read', [[FIT, 'all.filter((a) => !end && elpLvEndFits(a.t, depth, end)), ended = fit.length ? !!end : null;']], sHit],
  ['an end short of the line is not read', [[FIT, 'all.filter((a) => end && elpLvEndFits(a.t, depth, end)), ended = fit.length ? !!end : null;']], sShort],
  ['a parked run is left out', [['(end == null || placing >= 0) ? []', '(end == null || placing >= 0 || resumed) ? []']], sShort],
  ['a target at the depth counts as deeper', [['return end ? t === depth : t > depth;', 'return end ? t === depth : t >= depth;']], sShort],
  ['verdict-only readings left out of it', [['if (ended != null && !elpLvEndFits(a.t, depth, ended)) continue; ', '']], sShortVerdictOnly],
  ['extra readings left out of it', [['(L) => pointsPlan.elpTargetOfL8(L, seed), ch.end);', '(L) => pointsPlan.elpTargetOfL8(L, seed));']], sShortExtra],
  ['a placement run reads it', [['(end == null || placing >= 0) ? []', '(end == null) ? []']], (m) => sSame(m)],
  ['a run without a roster reads it', [['team ? elpRunLineEnd(r) : null), after', 'elpRunLineEnd(r)), after']], (m) => sSame(m)],
]) {
  let red = false, why = '';
  try { const e = fn(modOf(pairs)); red = e.length > 0; why = 'stayed green'; } catch (err) { why = String(err.message); }
  T('[9] mutation "' + label + '" turns its check red', red, why);
}
T('[9] mutation "a reader without the mask" turns the scan red', sReaders({ x: 'const t = d[at + 11] >>> 0;' }).length === 1);
T('[9] mutation "the lever ignored" turns [7] red', sSame(v, withLever('0', () => modOf([["ELP_LINE_BIT = process.env.ELP_LINE_BIT !== '0'", 'ELP_LINE_BIT = true']]))).length > 0);
console.log(failN ? 'FAIL (elp-line-end) ' + failN : 'elp-line-end: all ok');
process.exit(failN ? 1 : 0);
