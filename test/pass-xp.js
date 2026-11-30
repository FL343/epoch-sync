'use strict';
// O1014 the friend's pass (companion plan mvp/FRIEND_PASS_PLAN.md section 3.6; the block and its rules: pass-plan.js). Over the
// REAL validate.js main() (offline board stub, test/lib/settle-stub.js) unless a section says "unit":
//   [1] unit: the block round trip, a malformed block 'bad', the per-record rules (guest seats only / no account of the table /
//       not the writer / no repeat), the writers' vote (strict majority and two at least; the lone lane one; an account voted
//       two seats goes nowhere), the daily cap; mutants of pass-plan.js (each rule taken out -> caught)
//   [2] every block reader of the job walks past the remote guest block (the eac-drop block / the gamble refusal block / the
//       team-drop block after it still read)
//   [3] the switch off (the job of before O1014): a couch match with the block settles exactly as without it (posts and state)
//   [4] the switch on, no block: exactly as the switch off (posts and state) -- the guard the user's comparison rests on
//   [5] on, a quick table with a pass friend named by all writers: the writers' XP as without the block, the friend credited
//       creditXp's formula for his seat into pass-xp.json and written onto pass_xp of the free app (5049460); mutant (the
//       guest seat taken as ranked x1.25) caught
//   [6] on, the block's rules at the table: the friend named by one writer of three -> nothing (mutant: the two-voice floor
//       taken out -> credited); a block naming an account of the table -> nothing
//   [7] on, a friends' room of one account and his friend (passLone): x0.6 each after pacing; off -> held (nothing); mutant
//       (the lane taken out) -> nothing
//   [8] on, a friends' room of two accounts and a friend: the transfer runs over the three, sums to zero, each credited
//   [9] on, the daily cap (PASS_DAY_CAP_XP) is the hard limit; an overlap (two tables naming him, or an honest next match first
//       seen late) is counted, never refused (mutant: refused -> the honest second match lost); APPLY_MMR=0 writes nothing
//   [10] on, the promotion: a claim row + strict ownership -> his pass XP onto his XP row once (a second run adds nothing;
//       mutant: mg not moved -> added again); not owned -> nothing
//   [11] on, Steam answers 27 for his pass row: held a day (no write the next run), the XP kept
//   [12] the old job (origin/main's validate.js, when git has it): the block is invisible to it
const fs = require('fs'), path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB) delete process.env[k];
for (const k of H.FILE_VARS) delete process.env[k];
process.env.STATE_SALT = 's';
const v = require(H.VALIDATE);
const PP = require(path.join(H.ROOT, 'points-plan.js'));
const PS = require(path.join(H.ROOT, 'pass-plan.js'));

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + String(detail).slice(0, 1500) : '')); };
const J = JSON.stringify;
const G = (seats) => seats << PP.GUEST_SEAT_SHIFT;
const ONLY = (process.argv[2] || '').split(',').filter(Boolean);
const on = (n) => !ONLY.length || ONLY.indexOf(String(n)) >= 0;
const MIN = 60000;
const GRACE = (v.ABSENT_GRACE_MS || 0) + MIN;
const XPB = 5, RATING = 6, POINTS = 7, CPB = 8, VGATE = 9, CLAIM = 11;
const OPS = H.SID(9000001);
const VG = { id: VGATE, name: 'version_gate', entries: [{ steamID: OPS, score: 1 }] };
const PASS_ON = { PASS_XP: '1' };
function boardsOf(recs, xp0, claims) {
  return H.shardBoards(recs, [{ id: XPB, name: 'progress', entries: Object.keys(xp0 || {}).map((s) => ({ steamID: s, score: xp0[s] })) }, { id: RATING, name: 'rating', entries: [] },
    { id: POINTS, name: 'points', entries: [] }, { id: CPB, name: 'cp_bank', entries: [] }, VG, { id: CLAIM, name: 'pass_claims', entries: (claims || []).map((s) => ({ steamID: s, score: 1 })) }]);
}
// steps: [[ms since the previous run, records]]; env per run; files0 = the first run's state
function run(steps, env, files0, script, extra) {
  const rs = []; let state = null;
  const xp0 = Object.assign({}, (extra && extra.xp0) || {});
  for (const [ms, recs] of steps) {
    const files = state ? H.advance(state, ms) : Object.assign({}, files0 || {});
    const r = H.runCron(boardsOf(recs, xp0, extra && extra.claims), files, env || null, script || null, 'pass-xp');
    rs.push(r); state = r.state;
    for (const p of H.setPosts(r, XPB)) xp0[/steamid=([0-9]+)/.exec(p.body)[1]] = Number(/score=(-?[0-9]+)/.exec(p.body)[1]);
    if (r.code !== 0) break;
  }
  return { rs, last: rs[rs.length - 1], out: rs.map((r) => r.out).join(''), okAll: rs.every((r) => r.code === 0), xp: xp0 };
}
function rec(magic, mt, hash, seat, rank, win, ros, sc, disp, prog) {
  const zero = magic !== 0xB1, pc = ros.length;
  const d = [magic, zero ? 1 : 3, mt, hash | 0, 1234, seat, zero ? 0 : rank, zero ? 0 : (((prog == null ? 6 : prog) << 1) | (win ? 1 : 0)), pc, zero ? 0 : 720];
  for (let i = 0; i < pc; i++) d.push(zero ? 0 : ((sc || [])[i] | 0));
  d.push(disp | 0);
  for (const s of ros) { const p = H.sidPair(s); d.push(p[0], p[1]); }
  return d;
}
const Z = '0';
// a table: every account seat writes its start, `res` = the seats writing a result; blk = { writerSeat: block ints } appended to
//   that writer's result (o.blkAll: the same block on every result)
function match(mt, hash, ros, res, o) {
  o = o || {};
  const sc = o.sc || ros.map((_, i) => 6000 - 1000 * i);
  const rankOf = (seat) => 1 + sc.filter((x) => x > sc[seat]).length;
  const St = ros.map((s, seat) => ({ sid: s, seat, d: rec(0xB2, mt, hash, seat, 0, false, ros, sc) })).filter((x) => x.sid !== Z);
  const R = res.map((seat) => {
    const d = rec(0xB1, mt, hash, seat, rankOf(seat), rankOf(seat) === 1, ros, sc, 0, o.prog);
    const b = (o.blk && o.blk[seat]) || o.blkAll || [];
    return { sid: ros[seat], seat, d: d.concat(b) };
  });
  return { S: St, R, all: St.concat(R), key: hash + '_1234_' + mt, sc, ros, mt, rankOf };
}
const SETTLE = (mm) => { const ms = Array.isArray(mm) ? mm : [mm]; const cat = (f) => [].concat(...ms.map(f)); return [[0, cat((m) => m.S)], [5 * MIN, cat((m) => m.all)], [GRACE, cat((m) => m.all)], [6 * MIN, cat((m) => m.all)]]; };
const settled = (m, key) => new Set(m.last.state.PROCESSED_FILE || []).has(key);
const xpPosts = (m, sid) => [].concat(...m.rs.map((r) => H.postsOf(r, XPB, sid)));
const xpOf = (m, sid) => { const w = xpPosts(m, sid); return w.length ? w[w.length - 1].score : null; };
const passState = (m) => m.last.state.PASS_XP_FILE || null;
const passOf = (m, sid) => { const s = passState(m); return s ? (s[v.pid(sid)] || null) : null; };
const passPosts = (m, sid) => [].concat(...m.rs.map((r) => r.posts.filter((p) => /SetLeaderboardScore/.test(p.url) && /(?:^|&)appid=5049460(&|$)/.test(p.body) && (!sid || new RegExp('steamid=' + sid + '(&|$)').test(p.body)))));
const passScore = (m, sid) => { const w = passPosts(m, sid); return w.length ? Number(/score=(-?[0-9]+)/.exec(w[w.length - 1].body)[1]) : null; };
// the run's posts and state with the stamps read as one (the posts' details too)
const shape = (m) => J({ posts: m.rs.map((r) => r.posts.map((p) => p.body)), state: H.rawUnclocked(m.last.raw) });
// ---- mutants (copies beside the job, so their relative requires resolve) ----
const tmpFiles = [];
process.on('exit', () => { for (const f of tmpFiles) { try { fs.unlinkSync(f); } catch (e) {} } });
let mutN = 0;
function mutantOf(file, edits, tag) {
  let src = fs.readFileSync(file, 'utf8');
  for (const [from, to] of edits) {
    if (src.split(from).length !== 2) { bad(tag + ' mutant anchor not found exactly once: ' + from.slice(0, 90)); return null; }
    src = src.replace(from, to);
  }
  const f = path.join(H.ROOT, '.mutant-pass-xp-' + process.pid + '-' + (++mutN) + '.js');
  fs.writeFileSync(f, src); tmpFiles.push(f);
  return f;
}
const vMut = (edits, tag) => mutantOf(H.VALIDATE, Array.isArray(edits[0]) ? edits : [edits], tag);
function psMut(edit, tag) {   // a copy of pass-plan.js with the edit, loaded directly (unit) -> the module, or null
  const f = mutantOf(path.join(H.ROOT, 'pass-plan.js'), [edit], tag);
  if (!f) return null;
  delete require.cache[require.resolve(f)];
  return require(f);
}
function vPsMut(edit, tag) {   // a copy of validate.js that requires a copy of pass-plan.js with the edit
  const pf = mutantOf(path.join(H.ROOT, 'pass-plan.js'), [edit], tag);
  return pf ? mutantOf(H.VALIDATE, [["require('./pass-plan.js')", "require('./" + path.basename(pf) + "')"]], tag) : null;
}
const SIDS = (base) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => H.SID(base + i));

console.log('=== O1014 the friend\'s pass: the remote guest block, the friend\'s XP, the promotion ===');

// ---- [1] unit: pass-plan.js ----
if (on(1)) {
  const [A, B, C, F, F2] = SIDS(10140);
  const ros = [A, Z, B, C];
  const base = rec(0xB1, 1 | G(0b0010), 7, 0, 1, true, ros, [4, 3, 2, 1]);
  const blk = PS.encode({ 1: F }, 4);
  T('[1] encode: header 0xD2 v1 len 3, mask seat 1, the sid as lo / hi', blk.length === 4 && (blk[0] & 0xff) === 0xD2 && ((blk[0] >>> 8) & 0xff) === 1 && ((blk[0] >>> 16) & 0xff) === 3 && blk[1] === 2 && PS.sidOf(blk[2], blk[3]) === F, J(blk));
  const b1 = PS.blockOf(base.concat(blk));
  T('[1] blockOf round trip', b1 && b1.mask === 2 && b1.sids[1] === F, J(b1));
  T('[1] no block / endless record -> null', PS.blockOf(base) === null && PS.blockOf(rec(0xB1, 7, 7, 0, 1, true, ros, [4, 3, 2, 1]).concat(blk)) === null);
  T('[1] a cut block / a mask past the seats / a length off / a top byte set -> bad', PS.blockOf(base.concat(blk.slice(0, 3))) === 'bad'
    && PS.blockOf(base.concat([blk[0], 0x20 | 2].concat(blk.slice(2)))) === 'bad' && PS.blockOf(base.concat([(blk[0] & 0xff00ffff) | (5 << 16), 2, blk[2], blk[3], 0, 0])) === 'bad'
    && PS.blockOf(base.concat([blk[0] | (1 << 24)].concat(blk.slice(1)))) === 'bad');
  const ch = (bk, writer, gm) => PS.checked(PS.blockOf(base.concat(bk)), v.decodeRoster(base), writer, gm == null ? 2 : gm);
  T('[1] checked: the friend at a guest seat, nobody of the table -> kept', J(ch(blk, A)) === J({ 1: F }));
  T('[1] checked: a seat that is not a guest seat -> null', ch(PS.encode({ 2: F }, 4), A) === null);
  T('[1] checked: an account of the table -> null', ch(PS.encode({ 1: B }, 4), A) === null);
  T('[1] checked: the writer himself -> null', ch(PS.encode({ 1: F }, 4), F) === null);
  T('[1] checked: one account on two seats -> null', ch(PS.encode({ 1: F, 3: F }, 4), A, 0b1010) === null);
  T('[1] checked: not an individual account -> null; encode refuses one', ch([blk[0], 2, 5, 0], A) === null && PS.encode({ 1: '12345' }, 4).length === 0);
  T('[1] majority: two of three -> his; one of three -> nothing; one of one (not lone) -> nothing; lone one -> his',
    J(PS.majority([{ 1: F }, { 1: F }, null], false)) === J({ 1: F }) && J(PS.majority([{ 1: F }, null, null], false)) === '{}'
    && J(PS.majority([{ 1: F }], false)) === '{}' && J(PS.majority([{ 1: F }], true)) === J({ 1: F }) && J(PS.majority([{ 1: F }, null], true)) === '{}');
  T('[1] majority: two of four -> nothing (strict)', J(PS.majority([{ 1: F }, { 1: F }, null, null], false)) === '{}');
  T('[1] majority: an account the vote gives two seats goes nowhere', J(PS.majority([{ 1: F, 3: F2 }, { 1: F, 3: F }, { 1: F2, 3: F }], false)) === '{}');
  const st = {};
  T('[1] capCredit: the day\'s room, then 0, a new day resets', PS.capCredit(st, 100, 30, 50) === 30 && PS.capCredit(st, 100, 30, 50) === 20 && PS.capCredit(st, 100, 30, 50) === 0 && PS.capCredit(st, 101, 30, 50) === 30);
  // mutants: each rule taken out -> caught
  const m1 = psMut(['if (!sidOk(sid) || at.has(sid) || sid === String(writer) || seen.has(sid)) return null;', 'if (!sidOk(sid) || sid === String(writer) || seen.has(sid)) return null;'], '[1]');
  T('[1] mutant (the table\'s accounts not refused) -> an account of the table kept -- caught', m1 && m1.checked(m1.blockOf(base.concat(PS.encode({ 1: B }, 4))), v.decodeRoster(base), A, 2) !== null);
  const m2 = psMut(['if ((blk.mask & ~(guestMask | 0)) !== 0) return null;', ''], '[1]');
  T('[1] mutant (the guest-seat rule taken out) -> a player seat named -- caught', m2 && m2.checked(m2.blockOf(base.concat(PS.encode({ 2: F }, 4))), v.decodeRoster(base), A, 2) !== null);
  const m3 = psMut(['(bestN >= 2 && bestN * 2 > n)', '(bestN * 2 > n)'], '[1]');
  T('[1] mutant (the two-voice floor taken out) -> one of one credits -- caught', m3 && J(m3.majority([{ 1: F }], false)) === J({ 1: F }));
}

// ---- [2] every block reader walks past the remote guest block ----
if (on(2)) {
  const [A, B, C, F] = SIDS(10150);
  const ros = [A, Z, B, C];
  const d0 = rec(0xB1, 1 | G(0b0010), 8, 2, 3, false, ros, [4, 3, 2, 1]);
  const pass = PS.encode({ 1: F }, 4);
  const ed = [(v.ED_MAGIC | (v.ED_VER << 8) | (v.ED_LEN << 16)) | 0, 0b1000];
  const recOf = (d) => ({ d, steamID: B, roster: v.decodeRoster(d) });
  T('[2] the eac-drop block after the pass block still reads (eacDropMaskOf)', v.eacDropMaskOf(recOf(d0.concat(pass, ed))) === 0b1000 && v.eacDropMaskOf(recOf(d0.concat(ed))) === 0b1000);
  T('[2] the pass block after the eac-drop block still reads (blockOf)', (PS.blockOf(d0.concat(ed, pass)) || {}).mask === 2);
  if (typeof v.gambleTagOf === 'function') {
    const gt = [0xDB | (1 << 8) | (1 << 16), 0b0001];
    T('[2] the gamble refusal block after the pass block still reads (gambleTagOf)', J(v.gambleTagOf(recOf(d0.concat(pass, gt)))) === J(v.gambleTagOf(recOf(d0.concat(gt)))), J([v.gambleTagOf(recOf(d0.concat(pass, gt))), v.gambleTagOf(recOf(d0.concat(gt)))]));
  }
  if (typeof v.teamDropOf === 'function') {
    const dT = rec(0xB1, 5, 8, 2, 3, false, [A, B, C, F], [4, 3, 2, 1]);
    const td = [(0xEB | (1 << 8) | (4 << 16)) | 0, 2, 0, 0, 0];
    T('[2] the team-drop block after a pass-shaped block still reads (teamDropOf)', J(v.teamDropOf(recOf(dT.concat(pass, td)))) === J(v.teamDropOf(recOf(dT.concat(td)))));
  }
}

// a quick table of three accounts and A's friend F at seat 1 (every writer writes the block unless o says otherwise)
const quickTable = (hash, S, o) => {
  const [A, B, C, F] = S;
  const blk = PS.encode({ 1: F }, 4);
  return match(1 | G(0b0010), hash, [A, Z, B, C], [0, 2, 3], Object.assign({ blkAll: blk }, o || {}));
};

// ---- [3] / [4] the switch off with the block = without it; the switch on without a block = off ----
if (on(3) || on(4)) {
  const S = SIDS(10160);
  const withB = quickTable(0x10161, S), noB = quickTable(0x10161, S, { blkAll: [] });
  const offB = run(SETTLE(withB)), offN = run(SETTLE(noB)), onN = run(SETTLE(noB), PASS_ON);
  T('[3] off: the couch table with the block settles', offB.okAll && settled(offB, withB.key), offB.out.slice(-800));
  T('[3] off: posts and state with the block == without it (the block is invisible to the job of before)', shape(offB) === shape(offN));
  T('[3] off: no pass state, no write to the free app', passState(offB) === null && passPosts(offB).length === 0);
  T('[4] on, no block: posts and state == off (the comparison the push rests on)', onN.okAll && shape(onN) === shape(offN));
}

// ---- [5] on: a quick table with a pass friend ----
if (on(5)) {
  const S = SIDS(10170), [A, B, C, F] = S;
  const t = quickTable(0x10171, S), noB = quickTable(0x10171, S, { blkAll: [] });
  const m = run(SETTLE(t), PASS_ON), base = run(SETTLE(noB), PASS_ON);
  const want = v.computeXpGain('valid', 1, 5000, false, false, 1, v.xpBoostMult(v.xpLevelOf(0), false, 0));
  T('[5] settles; the writers\' XP as without the block', m.okAll && settled(m, t.key) && [A, B, C].every((s) => xpOf(m, s) === xpOf(base, s) && xpOf(m, s) > 0), J([A, B, C].map((s) => [xpOf(m, s), xpOf(base, s)])));
  const ps = passOf(m, F);
  T('[5] the friend: creditXp\'s formula for seat 1 (2nd place, 5000 money, not ranked) = ' + want, !!ps && ps.t === want && ps.w === want, J(ps) + m.out.slice(-1200));
  T('[5] his row on pass_xp of app 5049460 = ' + want + '; his account nowhere on the full game\'s boards', passScore(m, F) === want && xpOf(m, F) == null
    && m.rs.every((r) => !r.posts.some((p) => /appid=1(&|$)/.test(p.body) && new RegExp('steamid=' + F + '(&|$)').test(p.body))), J(passPosts(m, F).map((p) => p.body)));
  T('[5] the state names him only sealed (no steamID in pass-xp.json)', m.last.raw.PASS_XP_FILE && m.last.raw.PASS_XP_FILE.indexOf(F) < 0 && /"s":"~/.test(m.last.raw.PASS_XP_FILE));
  const mx = run(SETTLE(t), PASS_ON, null, vMut(["const gain = computeXpGain(cls, ((rankOf[gid] || 1) | 0) - 1, scores[seat] | 0, false, firstWin,", "const gain = computeXpGain(cls, ((rankOf[gid] || 1) | 0) - 1, scores[seat] | 0, true, firstWin,"], '[5]'));
  T('[5] mutant (the guest seat taken as ranked x1.25) -> another number -- caught', mx.okAll && (passOf(mx, F) || {}).t !== want, J(passOf(mx, F)));
}

// ---- [6] the rules at the table ----
if (on(6)) {
  const S = SIDS(10180), [A, B, C, F] = S;
  const blk = PS.encode({ 1: F }, 4);
  const one = quickTable(0x10181, S, { blkAll: null, blk: { 0: blk } });
  const m = run(SETTLE(one), PASS_ON);
  T('[6] the friend named by one writer of three -> nothing (the table settles as ever)', m.okAll && settled(m, one.key) && passOf(m, F) === null && passPosts(m).length === 0, J(passState(m)));
  const mx = run(SETTLE(one), PASS_ON, null, vPsMut(['(bestN >= 2 && bestN * 2 > n)', '(bestN >= 1)'], '[6]'));
  T('[6] mutant (the vote floor taken out) -> credited -- caught', mx.okAll && !!passOf(mx, F), J(passState(mx)));
  const tab = quickTable(0x10182, S, { blkAll: PS.encode({ 1: B }, 4) });
  const m2 = run(SETTLE(tab), PASS_ON);
  T('[6] a block naming an account of the table -> nothing, and the table settles', m2.okAll && settled(m2, tab.key) && passOf(m2, B) === null && passPosts(m2).length === 0);
}

// ---- [7] the owner and his friend alone in a friends' room ----
if (on(7)) {
  const [A, F] = SIDS(10190);
  const t = match(10 | G(0b10), 0x10191, [A, Z], [0], { blkAll: PS.encode({ 1: F }, 2) });
  const P = v.PRIVATE_XP.base + v.PRIVATE_XP.perLevel * 6;
  const want = Math.round(P * PS.LONE_MULT);
  const m = run(SETTLE(t), PASS_ON);
  T('[7] on: settles on its one writer; A +' + want + ' (P ' + P + ' x' + PS.LONE_MULT + ')', m.okAll && settled(m, t.key) && xpOf(m, A) === want, J([xpOf(m, A)]) + m.out.slice(-1500));
  T('[7] on: the friend +' + want, (passOf(m, F) || {}).t === want && passScore(m, F) === want, J(passOf(m, F)));
  const off = run(SETTLE(t));
  T('[7] off: held (the friends\' room may carry no guest seat) -- nobody credited', off.okAll && !settled(off, t.key) && xpOf(off, A) == null && passState(off) === null);
  const mx = run(SETTLE(t), PASS_ON, null, vMut(["else if (writers < 2 && same && PASS_ON && passLoneShape(g)) {", "else if (false) {"], '[7]'));
  T('[7] mutant (the lane taken out) -> nothing -- caught', mx.okAll && xpOf(mx, A) == null && passOf(mx, F) === null);
  const noB = match(10 | G(0b10), 0x10192, [A, Z], [0], { blkAll: [] });
  const m2 = run(SETTLE(noB), PASS_ON);
  T('[7] on, the same room without the block (a couch guest) -> not this lane, nothing', m2.okAll && xpOf(m2, A) == null && passState(m2) === null);
}

// ---- [8] a friends' room of two accounts and a friend ----
if (on(8)) {
  const [A, C, F] = SIDS(10200);
  const t = match(10 | G(0b010), 0x10201, [A, Z, C], [0, 2], { blkAll: PS.encode({ 1: F }, 3) });
  const P = v.PRIVATE_XP.base + v.PRIVATE_XP.perLevel * 6, Tt = Math.round(P * v.PRIVATE_XP.transferFrac);
  const m = run(SETTLE(t), PASS_ON);
  const a = xpOf(m, A), c = xpOf(m, C), f = (passOf(m, F) || {}).t;
  T('[8] places 1 / 2 / 3 over the three: A P+' + Tt + ', the friend P, C P-' + Tt + '; the transfer sums to 0', m.okAll && a === P + Tt && f === P && c === P - Tt && (a - P) + (f - P) + (c - P) === 0, J([a, f, c, P, Tt]) + m.out.slice(-1200));
}

// ---- [9] the daily cap, one match at a time ----
if (on(9)) {
  const S = SIDS(10210), [A, B, C, F] = S;
  const t = quickTable(0x10211, S);
  const m = run(SETTLE(t), Object.assign({ PASS_DAY_CAP_XP: '50' }, PASS_ON));
  T('[9] PASS_DAY_CAP_XP 50: the friend +50 (day-capped)', m.okAll && (passOf(m, F) || {}).t === 50 && /day-capped from/.test(m.out), J(passOf(m, F)));
  const S2 = SIDS(10220);
  const t2 = quickTable(0x10221, [S2[0], S2[1], S2[2], F]);
  const both = run(SETTLE([t, t2]), PASS_ON);
  const one = run(SETTLE(t), PASS_ON);
  T('[9] two overlapping tables naming him: both credit (the cap is the hard limit), the overlap counted', both.okAll && settled(both, t.key) && settled(both, t2.key) && (passOf(both, F) || {}).t === 2 * (passOf(one, F) || {}).t && /counted only \(overlap, O1014\)/.test(both.out), J([passOf(both, F), passOf(one, F)]));
  // the advisor's case: an honest next match whose start this job saw late -- run 0 sees only the first table's starts, the run
  //   10 min on sees its results and the second table's starts together, both settle: the friend is credited for both
  const S3 = SIDS(10225);
  const u1 = quickTable(0x10226, [S3[0], S3[1], S3[2], F]), u2 = quickTable(0x10227, [S3[3], S3[4], S3[5], F]);
  const seq = run([[0, u1.S], [10 * MIN, u1.all.concat(u2.S)], [5 * MIN, u1.all.concat(u2.all)], [GRACE, u1.all.concat(u2.all)], [6 * MIN, u1.all.concat(u2.all)]], PASS_ON);
  const oneU = run(SETTLE(u1), PASS_ON);
  T('[9] an honest next match first seen late: both credited', seq.okAll && settled(seq, u1.key) && settled(seq, u2.key) && (passOf(seq, F) || {}).t === 2 * (passOf(oneU, F) || {}).t, J([passOf(seq, F), passOf(oneU, F)]));
  const mx = run(SETTLE([t, t2]), PASS_ON, null, vMut(["    console.log('  pass ' + plog(sid) + ' ' + kind + ' ' + m + ': began before the end of the last match he was credited for -- counted only (overlap, O1014)');\n  }", "    console.log('  pass ' + plog(sid) + ' ' + kind + ' ' + m + ': began before the end of the last match he was credited for -- counted only (overlap, O1014)');\n    return 0;\n  }"], '[9]'));
  T('[9] mutant (the overlap refused, the code before) -> the second table credits nothing -- caught', mx.okAll && (passOf(mx, F) || {}).t === (passOf(one, F) || {}).t, J(passOf(mx, F)));
  const seqX = run([[0, u1.S], [10 * MIN, u1.all.concat(u2.S)], [5 * MIN, u1.all.concat(u2.all)], [GRACE, u1.all.concat(u2.all)], [6 * MIN, u1.all.concat(u2.all)]], PASS_ON, null,
    vMut(["    console.log('  pass ' + plog(sid) + ' ' + kind + ' ' + m + ': began before the end of the last match he was credited for -- counted only (overlap, O1014)');\n  }", "    console.log('  pass ' + plog(sid) + ' ' + kind + ' ' + m + ': began before the end of the last match he was credited for -- counted only (overlap, O1014)');\n    return 0;\n  }"], '[9]'));
  T('[9] mutant (the overlap refused) on the honest late case -> his second match lost -- caught (the bug the advisor found, 12-01)', seqX.okAll && (passOf(seqX, F) || {}).t === (passOf(oneU, F) || {}).t, J(passOf(seqX, F)));
  const dry = run(SETTLE(t), Object.assign({ APPLY_MMR: '0' }, PASS_ON));
  T('[9] APPLY_MMR=0 (dry run): no pass state written, nothing written to the free app', dry.okAll && passState(dry) === null && passPosts(dry).length === 0);
}

// ---- [10] the promotion ----
if (on(10)) {
  const S = SIDS(10230), [A, B, C, F] = S;
  const t = quickTable(0x10231, S);
  const m1 = run(SETTLE(t), PASS_ON);
  const tF = (passOf(m1, F) || {}).t;
  const env = Object.assign({ PASS_CLAIM_LB: 'pass_claims', STUB_OWN: J({ [F]: true }) }, PASS_ON);
  const m2 = run([[MIN, []], [MIN, []]], env, m1.last.state, null, { claims: [F] });
  T('[10] a claim + strict ownership: +' + tF + ' onto his XP row, once (the next run adds nothing)', m2.okAll && tF > 0 && xpPosts(m2, F).length === 1 && xpOf(m2, F) === tF && (passOf(m2, F) || {}).mg === tF, J([xpPosts(m2, F), passOf(m2, F)]) + m2.out.slice(-800));
  const mx = run([[MIN, []], [MIN, []]], env, m1.last.state, vMut(['    st.mg = st.t | 0;\n    run.promoted', '    run.promoted'], '[10]'), { claims: [F] });
  T('[10] mutant (mg not moved) -> added again -- caught', mx.okAll && xpPosts(mx, F).length === 2 && xpOf(mx, F) === 2 * tF, J(xpPosts(mx, F)));
  const no = run([[MIN, []]], Object.assign({ PASS_CLAIM_LB: 'pass_claims' }, PASS_ON), m1.last.state, null, { claims: [F] });
  T('[10] not owned -> nothing', no.okAll && xpPosts(no, F).length === 0 && !(passOf(no, F) || {}).mg);
  // a settling run: he bought and plays as an account (no claim board) -> his match XP + the pass XP on the same row
  const S2 = SIDS(10235), own = match(1, 0x10236, [F, S2[0], S2[1]], [0, 1, 2]);
  const plain = run(SETTLE(own), PASS_ON), prom = run(SETTLE(own), Object.assign({ STUB_OWN: J({ [F]: true }) }, PASS_ON), m1.last.state);
  T('[10] a settle of his as a writer: his match XP + ' + tF + ' on his XP row (promoted with the settle\'s writes)', prom.okAll && xpOf(plain, F) > 0 && xpOf(prom, F) === xpOf(plain, F) + tF && (passOf(prom, F) || {}).mg === tF, J([xpOf(plain, F), xpOf(prom, F), passOf(prom, F)]));
}

// ---- [11] 27 on his pass row ----
if (on(11)) {
  const S = SIDS(10240), [A, B, C, F] = S;
  const t = quickTable(0x10241, S);
  const m = run(SETTLE(t), Object.assign({ STUB_POST_RC: J({ pass_xp: 27 }) }, PASS_ON));
  const p = passOf(m, F) || {};
  T('[11] answered 27: marked, the XP kept, not landed', m.okAll && p.t > 0 && (p.w | 0) === 0 && Number(p.g) > 0, J(p));
  const n = run([[MIN, []]], PASS_ON, m.last.state);
  T('[11] the next run (within a day): no write of his row', n.okAll && passPosts(n, F).length === 0);
}

// ---- [12] the old job reads past the block ----
if (on(12)) {
  const g = spawnSync('git', ['show', 'origin/main:validate.js'], { cwd: H.ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });
  if (g.status !== 0 || !g.stdout) console.log('  skip  [12] origin/main:validate.js not available here');
  else {
    const f = path.join(H.ROOT, '.mutant-pass-xp-main-' + process.pid + '.js');
    fs.writeFileSync(f, g.stdout); tmpFiles.push(f);
    const S = SIDS(10250);
    const withB = quickTable(0x10251, S), noB = quickTable(0x10251, S, { blkAll: [] });
    const a = run(SETTLE(withB), null, null, f), b = run(SETTLE(noB), null, null, f);
    T('[12] origin/main\'s job: posts and state with the block == without it', a.okAll && settled(a, withB.key) && shape(a) === shape(b));
  }
}

console.log(failN ? ('\npass-xp: FAIL x' + failN) : '\npass-xp: all ok');
process.exit(failN ? 1 : 0);
