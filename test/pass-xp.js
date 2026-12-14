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
// The coordinator's review of 12-01:
//   [13] the guest's main must name the friend himself: the two others naming him while the main abstains (or names another) ->
//       nothing (mutant: the main's check taken out -> credited)
//   [14] a friends' room: only a named guest seat plays -- one with an unnamed guest seat settles without it (the ruling of 12-01
//       10:0x): out of N, its writers get what a room without that seat gives (the ghost seated last pays nobody), counted
//       'pass: unnamed N'; with the switch off the same room is held as ever (on != off there, by design); a room of two accounts
//       and no guest: on == off (mutants: the unnamed seat in N / every guest room held / not counted)
//   [15] every network call of the pass throws (ownership, the claim board, the free app's board): the run ends 0 and every core
//       write and state file is the run without the pass; a quiet run too (mutants: a fence taken out -> the run dies)
//   [16] the rows: at most PASS_WRITES_PER_RUN a run (the rest next run), a failed write waits (10 min, doubling), a row failing
//       14 days is not tried until his XP moves, none past the run's stop (mutants: each taken out -> caught)
//   [17] a state made after the file was lost reads his row first: written = his row + this match (a read that fails: no write,
//       the next run seeds and writes; mutant: no seed -> the row shrinks -- caught)
//   [18] the settle's promotion takes a waiting XP write of his as his row (mutant: the board read instead -> the waiting XP lost)
//   [19] he owned the game before his first pass match here: nothing added, marked, no more pass XP (mutant: merged anyway)
//   [20] the cloud audit of segment 101 (W408): PASS_ON off in the playtest / demo job (a fresh load) / the lone lane needs one
//       account (two accounts, one writer -> not it) / LONE_MULT == BOT_XP.loneMult / Q464 bought after: merged once, then nothing
//       (mutants: !PT_MODE out / the one-account check out / LONE_MULT 1 / not marked after the merge); and the harness reads the
//       run-end pulse's minute as one in every whole-run comparison (shape / coreShape: two runs straddling a minute were red)
const fs = require('fs'), path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB) delete process.env[k];
for (const k of H.FILE_VARS) delete process.env[k];
process.env.RULES_CFG_FILE = path.join(require('os').tmpdir(), 'no-rules-cfg-' + process.pid, 'rules-cfg.json');   // O1247: never the live remote numbers (data; tools/run-tests.js)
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
const PASSB = 12;
function boardsOf(recs, xp0, claims, passRows) {
  return H.shardBoards(recs, [{ id: XPB, name: 'progress', entries: Object.keys(xp0 || {}).map((s) => ({ steamID: s, score: xp0[s] })) }, { id: RATING, name: 'rating', entries: [] },
    { id: POINTS, name: 'points', entries: [] }, { id: CPB, name: 'cp_bank', entries: [] }, VG, { id: CLAIM, name: 'pass_claims', entries: (claims || []).map((s) => ({ steamID: s, score: 1 })) }]
    .concat(passRows ? [{ id: PASSB, name: 'pass_xp', entries: Object.keys(passRows).map((s) => ({ steamID: s, score: passRows[s] })) }] : []));
}
// steps: [[ms since the previous run, records]]; env per run; files0 = the first run's state
function run(steps, env, files0, script, extra) {
  const rs = []; let state = null;
  const xp0 = Object.assign({}, (extra && extra.xp0) || {});
  for (const [ms, recs] of steps) {
    const files = state ? H.advance(state, ms) : Object.assign({}, files0 || {});
    const r = H.runCron(boardsOf(recs, xp0, extra && extra.claims, extra && extra.passRows), files, (extra && extra.envAt) ? Object.assign({}, env || {}, extra.envAt[rs.length] || {}) : (env || null), script || null, 'pass-xp');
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
// the run-end pulse (writePulse: score = the unix minute the run ended, details 0xCC): two runs compared here straddle a minute
//   now and then (often on a loaded machine: the 12-01 full runs) -> its minute read as one, like the state's stamps
const unpulse = (body) => String(body).replace(/(&score=)[0-9]+(&scoremethod=ForceUpdate&format=json&details=%cc%00%00%00)/i, '$1M$2');
// the run's posts and state with the stamps read as one (the posts' details too)
const shape = (m) => J({ posts: m.rs.map((r) => r.posts.map((p) => unpulse(p.body))), state: H.rawUnclocked(m.last.raw) });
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
  const mx = run([[MIN, []], [MIN, []]], env, m1.last.state, vMut(['      st.mg = st.t | 0;\n      st.own = 1;\n      run.promoted', '      run.promoted'], '[10]'), { claims: [F] });
  T('[10] mutant (mg not moved, not marked) -> added again -- caught', mx.okAll && xpPosts(mx, F).length === 2 && xpOf(mx, F) === 2 * tF, J(xpPosts(mx, F)));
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

// ==== the coordinator's review of 12-01 ====
const passSets = (r) => r.posts.filter((p) => /SetLeaderboardScore/.test(p.url) && /(?:^|&)appid=5049460(&|$)/.test(p.body));
// the run's core: every post but the free app's, every state file but the pass state (stamps read as one)
const coreShape = (m) => J({
  posts: m.rs.map((r) => r.posts.filter((p) => !/(?:^|&)appid=5049460(&|$)/.test(p.body)).map((p) => unpulse(p.body))),
  state: H.rawUnclocked(Object.fromEntries(Object.keys(m.last.raw).filter((k) => k !== 'PASS_XP_FILE').map((k) => [k, m.last.raw[k]]))),
});
// what differs between two runs' cores (the failure detail)
const coreDiff = (a, b) => {
  const out = [], core = (r) => ((r || {}).posts || []).filter((p) => !/(?:^|&)appid=5049460(&|$)/.test(p.body)).map((p) => unpulse(p.body));
  a.rs.forEach((r, i) => { const pa = core(r), pb = core(b.rs[i]); if (J(pa) !== J(pb)) out.push('run ' + i + ' posts: ' + J(pa.filter((x) => pb.indexOf(x) < 0)).slice(0, 300) + ' vs ' + J(pb.filter((x) => pa.indexOf(x) < 0)).slice(0, 300)); });
  for (const k of new Set(Object.keys(a.last.raw).concat(Object.keys(b.last.raw)))) {
    if (k === 'PASS_XP_FILE') continue;
    const x = H.rawUnclocked({ [k]: a.last.raw[k] || '' }), y = H.rawUnclocked({ [k]: b.last.raw[k] || '' });
    if (x !== y) out.push(k + ': ' + x.slice(0, 400) + ' vs ' + y.slice(0, 400));
  }
  return out.join(' | ');
};
// the step at which the key settled (its first run with the key processed), or -1
const settleStep = (m, key) => m.rs.findIndex((r) => new Set(r.state.PROCESSED_FILE || []).has(key));

// ---- [13] the guest's main must name the friend himself ----
if (on(13)) {
  const S = SIDS(10260), [A, B, C, F] = S, F2 = H.SID(10269);
  const blk = PS.encode({ 1: F }, 4);
  const abst = quickTable(0x10261, S, { blkAll: null, blk: { 2: blk, 3: blk } });
  const m = run(SETTLE(abst), PASS_ON);
  T('[13] the main (A) abstains, B and C name F: the table settles, nobody credited', m.okAll && settled(m, abst.key) && passOf(m, F) === null && passPosts(m).length === 0, J(passState(m)) + m.out.slice(-800));
  const other = quickTable(0x10262, S, { blkAll: null, blk: { 0: PS.encode({ 1: F2 }, 4), 2: blk, 3: blk } });
  const m2 = run(SETTLE(other), PASS_ON);
  T('[13] the main names F2, B and C name F: nobody credited (neither)', m2.okAll && settled(m2, other.key) && passOf(m2, F) === null && passOf(m2, F2) === null, J(passState(m2)));
  const all = run(SETTLE(quickTable(0x10263, S)), PASS_ON);
  T('[13] control: the main and the others name F -> credited', all.okAll && !!passOf(all, F));
  const mx = run(SETTLE(abst), PASS_ON, null, vMut(["    if (!main || (main.r.d[5] | 0) !== seat - 1 || !main.b || String(main.b[k]) !== String(out[k])) delete out[k];\n", ''], '[13]'));
  T('[13] mutant (the main\'s check taken out) -> F credited on the two others\' word -- caught', mx.okAll && !!passOf(mx, F), J(passState(mx)));
  T('[13] unit: passSeatsOf drops the seat its main does not name', J(v.passSeatsOf(abst.R.map((x) => ({ d: x.d, steamID: x.sid })), false)) === '{}'
    && J(v.passSeatsOf(quickTable(0x10263, S).R.map((x) => ({ d: x.d, steamID: x.sid })), false)) === J({ 1: F }));
}

// ---- [14] a friends' room: only a named guest seat plays ----
if (on(14)) {
  const [A, C, F] = SIDS(10270);
  const two = match(10, 0x10271, [A, C], [0, 1]);
  const offT = run(SETTLE(two)), onT = run(SETTLE(two), PASS_ON);
  T('[14] two accounts, no guest: settles, on == off (posts and state)', offT.okAll && settled(offT, two.key) && onT.okAll && shape(onT) === shape(offT));
  // the ghost guest seated last (the collusion case: a bigger N would pay the writers its place); the room without that seat = the
  //   yardstick (A first, C second in both)
  const ghost = match(10 | G(0b010), 0x10272, [A, Z, C], [0, 2], { blkAll: [], sc: [6000, 1000, 4000] });
  const bare = match(10, 0x10276, [A, C], [0, 1], { sc: [6000, 4000] });
  const offG = run(SETTLE(ghost)), onG = run(SETTLE(ghost), PASS_ON), onB = run(SETTLE(bare), PASS_ON);
  const sumOf = (m) => (xpOf(m, A) | 0) + (xpOf(m, C) | 0);
  T('[14] switch off: two accounts + a guest seat -> held as ever (as live)', offG.okAll && !settled(offG, ghost.key) && xpOf(offG, A) == null && xpOf(offG, C) == null, offG.out.slice(-600));
  T('[14] switch on: a guest seat nobody names -> the room settles, the seat out of N: A / C get what the room without it gives, nobody else',
    onG.okAll && settled(onG, ghost.key) && onB.okAll && settled(onB, bare.key) && xpOf(onG, A) > 0 && xpOf(onG, A) === xpOf(onB, A) && xpOf(onG, C) === xpOf(onB, C)
      && sumOf(onG) === sumOf(onB) && passState(onG) === null && passPosts(onG).length === 0,
    J([xpOf(onG, A), xpOf(onG, C), xpOf(onB, A), xpOf(onB, C)]) + onG.out.slice(-800));
  T('[14] counted: \'pass: unnamed 1\' and the room\'s line', /pass: .*unnamed 1/.test(onG.out) && /guest seat 1 named by nobody/.test(onG.out), onG.out.slice(-600));
  const half = match(10 | G(0b010), 0x10273, [A, Z, C], [0, 2], { blkAll: null, blk: { 2: PS.encode({ 1: F }, 3) }, sc: [6000, 1000, 4000] });
  const onH = run(SETTLE(half), PASS_ON);
  T('[14] the guest named by C only (not his main A): settles without the seat, F not credited',
    onH.okAll && settled(onH, half.key) && xpOf(onH, A) === xpOf(onB, A) && xpOf(onH, C) === xpOf(onB, C) && passOf(onH, F) === null && /unnamed 1/.test(onH.out), J([xpOf(onH, A), xpOf(onH, C)]));
  const named = match(10 | G(0b010), 0x10274, [A, Z, C], [0, 2], { blkAll: PS.encode({ 1: F }, 3) });
  const onN = run(SETTLE(named), PASS_ON);
  T('[14] control: named by both writers and his main -> settles, the friend credited, nothing counted', onN.okAll && settled(onN, named.key) && !!passOf(onN, F) && !/unnamed/.test(onN.out));
  const IN_N = "  return { guests: seats.filter((s) => named[s] != null), lone: !!c.passLone, unnamed };\n";
  const mx = run(SETTLE(ghost), PASS_ON, null, vMut([IN_N, "  return { guests: seats, lone: !!c.passLone, unnamed };\n"], '[14]'));
  T('[14] mutant (the unnamed seat in N) -> the writers take the ghost\'s place -- caught', mx.okAll && settled(mx, ghost.key) && sumOf(mx) > sumOf(onB), J([xpOf(mx, A), xpOf(mx, C)]));
  const mh = run(SETTLE(ghost), PASS_ON, null, vMut(['    const pvGuests = PASS_ON && base === PRIVATE_XP.MT;\n', '    const pvGuests = false;\n'], '[14]'));
  T('[14] mutant (every friends\' room with a guest held, as off) -> caught', mh.okAll && !settled(mh, ghost.key));
  const mc = run(SETTLE(ghost), PASS_ON, null, vMut(["  if (run && unnamed.length) { run.unnamed = (run.unnamed | 0) + unnamed.length;", "  if (false) { run.unnamed = (run.unnamed | 0) + unnamed.length;"], '[14]'));
  T('[14] mutant (not counted) -> caught', mc.okAll && !/unnamed 1/.test(mc.out));
  // the advisor's case (12-01): the guest's main never wrote a result -- the guest is no player of the settle, the room's two writers
  //   settle as before (holding it would hold them for good: a friends' room has no maturity void)
  const [D] = SIDS(10275);
  const away = match(10 | G(0b0010), 0x10275, [A, Z, C, D], [2, 3], { blkAll: PS.encode({ 1: F }, 4) });
  const awaySteps = SETTLE(away).concat([[45 * MIN, away.all], [MIN, away.all]]);   // A wrote a start: Q121 waits for his result until the match must be over
  const onA = run(awaySteps, PASS_ON);
  T('[14] the guest\'s main wrote no result: C and D settle (the guest out of N), the friend not credited', onA.okAll && settled(onA, away.key) && xpOf(onA, C) > 0 && xpOf(onA, D) > 0 && xpOf(onA, A) == null && passOf(onA, F) === null,
    onA.out.slice(-800));
  T('[14] the guest\'s main wrote no result: not counted as unnamed', !/unnamed/.test(onA.out));
}

// ---- [15] every network call of the pass throws: the core of the run as without the pass ----
if (on(15)) {
  const S = SIDS(10280), [A, B, C, F] = S, O3 = SIDS(10290);
  // A is a pass friend of an earlier table (so a promotion candidate here: he writes, he owns the game since now)
  const m0 = run(SETTLE(quickTable(0x10281, [O3[0], O3[1], O3[2], A])), PASS_ON);
  const t = quickTable(0x10282, S);
  const own = { PASS_CLAIM_LB: 'pass_claims', STUB_OWN: J({ [A]: true }) };
  const THROW = { STUB_THROW: J(['CheckAppOwnership', 'appid=5049460', 'leaderboardid=' + CLAIM + '(&|$)']) };
  const off = run(SETTLE(t), Object.assign({}, own, THROW), m0.last.state, null, { claims: [A] });
  const onX = run(SETTLE(t), Object.assign({}, own, THROW, PASS_ON), m0.last.state, null, { claims: [A] });
  T('[15] setup: A has pass XP from the earlier table', !!passOf(m0, A) && (passOf(m0, A).t | 0) > 0);
  T('[15] on, every pass call throwing: exit 0, settled, the core (posts and state) == the switch off', onX.okAll && settled(onX, t.key) && coreShape(onX) === coreShape(off),
    coreDiff(onX, off) + ' || ' + onX.out.slice(-600));
  T('[15] ... the failures warned (the promotion, the rows), A not promoted', /pass promote .* failed/.test(onX.out) && /pass rows failed|pass board .* not resolved/.test(onX.out) && !(passOf(onX, A) || {}).own);
  const ok = run(SETTLE(t), Object.assign({}, own, PASS_ON), m0.last.state, null, { claims: [A] });
  T('[15] control: nothing throwing -> A promoted (the core differs: that is what the fence kept out)', ok.okAll && !!(passOf(ok, A) || {}).own && coreShape(ok) !== coreShape(off));
  const unfenceP = vMut([["      run.promoteFail = (run.promoteFail | 0) + 1;\n", "      throw e;\n"], ["    } catch (e) { passRun.err = (passRun.err | 0) + 1; ghWarn('pass promotion failed (", "    } catch (e) { throw e; ghWarn('pass promotion failed ("],
    ["        passQ.ps = JSON.parse(before);\n", "        throw e;\n"]], '[15]');
  const mP = run(SETTLE(t), Object.assign({}, own, THROW, PASS_ON), m0.last.state, unfenceP, { claims: [A] });
  T('[15] mutant (the promotion unfenced) -> the run dies -- caught', !mP.okAll, mP.out.slice(-400));
  const mR = run(SETTLE(t), Object.assign({}, own, THROW, PASS_ON), m0.last.state, vMut(["    run.err = (run.err | 0) + 1;\n    ghWarn('pass rows failed (", "    throw e;\n    ghWarn('pass rows failed ("], '[15]'), { claims: [A] });
  T('[15] mutant (the rows unfenced) -> the run dies -- caught', !mR.okAll, mR.out.slice(-400));
  // a fault inside the friend's credit (a mutant makes it throw): fenced -> the core as off; unfenced -> the run dies
  const boom = ["  const got = passPlan.capCredit(st, today, gain, PASS_DAY_CAP);", "  const got = (() => { throw new Error('boom'); })();"];
  const mB = run(SETTLE(t), PASS_ON, null, vMut([boom], '[15]'));
  const offB = run(SETTLE(t));
  T('[15] a fault in the friend\'s credit: fenced -> exit 0, the core == off', mB.okAll && settled(mB, t.key) && coreShape(mB) === coreShape(offB), coreDiff(mB, offB) + ' || ' + mB.out.slice(-300));
  const mBx = run(SETTLE(t), PASS_ON, null, vMut([boom, ["} catch (eP) { passRun.err = (passRun.err | 0) + 1; ghWarn('pass credit ' + c.m + ' failed (' + String((eP && eP.message) || eP).slice(0, 100) + ') -- the match settles without it (O1014)'); }", "} catch (eP) { throw eP; }"]], '[15]'));
  T('[15] mutant (the credit unfenced) -> the run dies -- caught', !mBx.okAll);
  // a quiet run (nothing to settle): A on the claim board, his row waiting (its write failed in the earlier run)
  const m0f = run(SETTLE(quickTable(0x10283, [O3[3], O3[4], O3[5], A])), Object.assign({ STUB_POST_RC: J({ pass_xp: 500 }) }, PASS_ON));
  const qT = { STUB_THROW: J(['CheckAppOwnership', 'appid=5049460']) };
  const qOff = run([[0, []]], Object.assign({}, own, qT), H.advance(m0f.last.state, 30 * MIN), null, { claims: [A] });
  const qOn = run([[0, []]], Object.assign({}, own, qT, PASS_ON), H.advance(m0f.last.state, 30 * MIN), null, { claims: [A] });
  T('[15] quiet run, the pass calls throwing: exit 0, the core == off', qOn.okAll && coreShape(qOn) === coreShape(qOff) && /pass promote .* failed/.test(qOn.out) && /pass rows failed|not resolved/.test(qOn.out), coreDiff(qOn, qOff) + ' || ' + J(passOf(m0f, A)) + ' ' + qOn.out.split(String.fromCharCode(10)).filter((l) => /pass/.test(l)).join(' / '));
  const qX = run([[0, []]], Object.assign({}, own, qT, PASS_ON), H.advance(m0f.last.state, 30 * MIN), unfenceP, { claims: [A] });
  T('[15] mutant (the quiet promotion unfenced) -> the run dies -- caught', !qX.okAll);
}

// ---- [16] the rows: a cap a run, waiting after a failure, expiring, the run's stop ----
if (on(16)) {
  const S = SIDS(10300), S2 = SIDS(10310), F1 = S[3], F2 = S2[3];
  const t1 = quickTable(0x10301, S), t2 = quickTable(0x10302, S2);
  const steps = SETTLE([t1, t2]).concat([[MIN, t1.all.concat(t2.all)]]);
  const firstWith = (m) => m.rs.findIndex((r) => passSets(r).length > 0);
  const m = run(steps, Object.assign({ PASS_WRITES_PER_RUN: '1' }, PASS_ON));
  const k = firstWith(m);
  T('[16] PASS_WRITES_PER_RUN 1: one row in the first run that writes, the other in the next; both land', m.okAll && k >= 0 && passSets(m.rs[k]).length === 1 && k + 1 < m.rs.length && passSets(m.rs[k + 1]).length === 1
    && (passOf(m, F1) || {}).w === (passOf(m, F1) || {}).t && (passOf(m, F2) || {}).w === (passOf(m, F2) || {}).t, J([k, m.rs.map((r) => passSets(r).length)]));
  const mx = run(steps, Object.assign({ PASS_WRITES_PER_RUN: '1' }, PASS_ON), null, vMut(['    if (due.length > PASS_ROW.PER_RUN) {', '    if (false) {'], '[16]'));
  T('[16] mutant (no cap) -> both in one run -- caught', mx.okAll && passSets(mx.rs[firstWith(mx)]).length === 2);
  // a failed write waits: 10 min after the first failure in a row, doubling (phase 1 fails every write; phase 2 starts from its
  //   last failure: a minute on -> nothing, the wait + a minute on -> written)
  const t3 = quickTable(0x10303, SIDS(10320)), F3 = SIDS(10320)[3];
  const ph1 = run(SETTLE(t3), Object.assign({ STUB_POST_RC: J({ pass_xp: 500 }) }, PASS_ON));
  const f3 = (passOf(ph1, F3) || {}).rf | 0, wait3 = 10 * MIN * Math.pow(2, f3 - 1);
  const ago = Date.now() - Number((passOf(ph1, F3) || {}).ra);   // the time since his last failure the phase-2 clock starts from
  const st3 = [[0, []], [MIN, []], [wait3, []]];
  const w = run(st3, PASS_ON, ph1.last.state);
  T('[16] a failed write (' + f3 + ' in a row): none at once or a minute on (it waits ' + (wait3 / MIN) + ' min), written once the wait is over', ph1.okAll && f3 >= 1 && ago < wait3 - 2 * MIN && w.okAll
    && passSets(w.rs[0]).length === 0 && passSets(w.rs[1]).length === 0 && passSets(w.rs[2]).length === 1 && (passOf(w, F3) || {}).w === (passOf(w, F3) || {}).t && (passOf(w, F3) || {}).rf == null,
    J([f3, ago, w.rs.map((r) => passSets(r).length)]) + J(passOf(w, F3)));
  const wx = run(st3, PASS_ON, ph1.last.state, vMut(['  if (!((st.rf | 0) > 0) || !(Number(st.ra) > 0)) return 0;', '  return 0;'], '[16]'));
  T('[16] mutant (no wait) -> tried again at once -- caught', wx.okAll && passSets(wx.rs[0]).length === 1);
  // failing 14 days: not tried again until his XP moves
  const t4 = quickTable(0x10304, SIDS(10330)), F4 = SIDS(10330)[3];
  const m4 = run(SETTLE(t4), PASS_ON);
  const files = JSON.parse(J(m4.last.state)), p4 = v.pid(F4);
  Object.assign(files.PASS_XP_FILE[p4], { w: 0, rf: 3, ra: Date.now() - 2 * 86400000, rb: Date.now() - 15 * 86400000 });
  const t5 = quickTable(0x10305, SIDS(10340).slice(0, 3).concat([F4]));
  const exSteps = [[MIN, []], [2 * 60 * MIN, []]].concat(SETTLE(t5));
  const exA = { envAt: { 0: { STUB_POST_RC: J({ pass_xp: 500 }) } } };
  const ex = run(exSteps, PASS_ON, files, null, exA);
  const xIdx = 1, moved = ex.rs.findIndex((r, i) => i >= 2 && passSets(r).length > 0);
  T('[16] failing 14 days: one more try fails -> x set; 2 h on not tried; once his XP moves (a new table) tried and landed', ex.okAll && passSets(ex.rs[0]).length === 1 && passSets(ex.rs[xIdx]).length === 0
    && moved >= 2 && (passOf(ex, F4) || {}).w === (passOf(ex, F4) || {}).t && (passOf(ex, F4) || {}).x == null, J(ex.rs.map((r) => passSets(r).length)) + J(passOf(ex, F4)));
  const exx = run(exSteps, PASS_ON, files, vMut(['      if (st.x != null) { run.expired = (run.expired | 0) + 1; return false; }\n', ''], '[16]'), exA);
  T('[16] mutant (no expiry) -> tried 2 h on -- caught', exx.okAll && passSets(exx.rs[xIdx]).length === 1);
  // the run's stop: none started past it, the next run writes
  const t6 = quickTable(0x10306, SIDS(10350)), F6 = SIDS(10350)[3];
  const stopSteps = SETTLE(t6).concat([[MIN, t6.all]]);
  const stopA = { envAt: { 0: { PASS_STOP_AT_S: '0' }, 1: { PASS_STOP_AT_S: '0' }, 2: { PASS_STOP_AT_S: '0' }, 3: { PASS_STOP_AT_S: '0' } } };
  const sp = run(stopSteps, PASS_ON, null, null, stopA);
  T('[16] PASS_STOP_AT_S 0: no row while it holds (the credit kept), written the run after', sp.okAll && sp.rs.slice(0, 4).every((r) => passSets(r).length === 0) && passSets(sp.rs[4]).length === 1 && (passOf(sp, F6) || {}).w === (passOf(sp, F6) || {}).t,
    J(sp.rs.map((r) => passSets(r).length)));
  const spx = run(stopSteps, PASS_ON, null, vMut([['    if (!due.length || passLate()) {', '    if (!due.length) {'], ['    const late = () => Date.now() - t0 >= PASS_ROW.WRITE_BUDGET_MS || passLate();', '    const late = () => Date.now() - t0 >= PASS_ROW.WRITE_BUDGET_MS;']], '[16]'), stopA);
  T('[16] mutant (the stop ignored) -> written while it holds -- caught', spx.okAll && spx.rs.slice(0, 4).some((r) => passSets(r).length > 0));
}

// ---- [17] a state made after the file was lost reads his row first ----
if (on(17)) {
  const S = SIDS(10360), F = S[3];
  const t = quickTable(0x10361, S);
  const want = v.computeXpGain('valid', 1, 5000, false, false, 1, v.xpBoostMult(v.xpLevelOf(0), false, 0));
  const m = run(SETTLE(t), PASS_ON, null, null, { passRows: { [F]: 5000 } });
  T('[17] his row 5000 on pass_xp, no state: written 5000 + ' + want + ', t the same', m.okAll && passScore(m, F) === 5000 + want && (passOf(m, F) || {}).t === 5000 + want && !(passOf(m, F) || {}).ns, J(passOf(m, F)) + m.out.slice(-600));
  const steps = SETTLE(t).concat([[25 * MIN, t.all]]);   // past a wait of two failures in a row (20 min)
  const rf = { passRows: { [F]: 5000 }, envAt: { 0: { STUB_FAIL: J({ pass_xp: 500 }) }, 1: { STUB_FAIL: J({ pass_xp: 500 }) }, 2: { STUB_FAIL: J({ pass_xp: 500 }) }, 3: { STUB_FAIL: J({ pass_xp: 500 }) } } };
  const r = run(steps, PASS_ON, null, null, rf);
  T('[17] the read fails: no write while it does; the run after reads, adds and writes 5000 + ' + want, r.okAll && r.rs.slice(0, 4).every((x) => passSets(x).length === 0) && passScore(r, F) === 5000 + want,
    J(r.rs.map((x) => passSets(x).length)) + J(passOf(r, F)));
  const mx = run(SETTLE(t), PASS_ON, null, vMut(["    const seed = due.filter((p) => ps[p].ns);", "    const seed = [];\n    for (const p of due) delete ps[p].ns;"], '[17]'), { passRows: { [F]: 5000 } });
  T('[17] mutant (no seed) -> his row written down to ' + want + ' -- caught', mx.okAll && passScore(mx, F) === want);
  // the advisor's case (12-01): every run is cut right after his row lands (the step's time limit); the next run sees the row as
  //   written -- the seed must not be added a second time (it is saved before the first write goes out)
  const cut = { passRows: { [F]: 5000 }, envAt: { 0: { STUB_EXIT_ON: J(['SetLeaderboardScore.*appid=5049460']) }, 1: { STUB_EXIT_ON: J(['SetLeaderboardScore.*appid=5049460']) }, 2: { STUB_EXIT_ON: J(['SetLeaderboardScore.*appid=5049460']) }, 3: { STUB_EXIT_ON: J(['SetLeaderboardScore.*appid=5049460']) } } };
  const c1 = run(SETTLE(t), PASS_ON, null, null, cut);
  const c2 = run([[0, []]], PASS_ON, c1.last.state, null, { passRows: { [F]: 5000 + want } });
  T('[17] cut right after the row landed: the next run (the row as written) writes 5000 + ' + want + ' again, no growth', c1.okAll && passScore(c1, F) === 5000 + want && c2.okAll && passScore(c2, F) === 5000 + want && (passOf(c2, F) || {}).t === 5000 + want,
    J([passScore(c1, F), passScore(c2, F), passOf(c1, F), passOf(c2, F)]));
  const noSave = vMut(['      savePass(ps);\n    }\n    await mapPool(due, CONCURRENCY', '    }\n    await mapPool(due, CONCURRENCY'], '[17]');
  const c1x = run(SETTLE(t), PASS_ON, null, noSave, cut);
  const c2x = run([[0, []]], PASS_ON, c1x.last.state, noSave, { passRows: { [F]: 5000 + want } });
  T('[17] mutant (the seed not saved before the writes) -> the row read back and added twice -- caught', c2x.okAll && passScore(c2x, F) === 5000 + 2 * want, J([passScore(c2x, F), passOf(c2x, F)]));
}

// ---- [18] the settle's promotion takes his waiting XP write as his row ----
if (on(18)) {
  const S = SIDS(10370), F = S[3], D = SIDS(10380);
  const m1 = run(SETTLE(quickTable(0x10371, S)), PASS_ON);
  const tF = (passOf(m1, F) || {}).t | 0;
  const own = match(1, 0x10372, [F, D[0], D[1]], [0, 1, 2]);
  const m2 = run(SETTLE(own), Object.assign({ STUB_FAIL_POST: J({ progress: 500 }) }, PASS_ON), m1.last.state);
  const xF = xpOf(m2, F);
  const other = match(1, 0x10373, [D[2], D[3], D[4]], [0, 1, 2]);
  const base = run(SETTLE(other), PASS_ON, m2.last.state, null, { xp0: {} });
  const k = settleStep(base, other.key);
  const envAt = { [k]: { PASS_CLAIM_LB: 'pass_claims', STUB_OWN: J({ [F]: true }) } };
  const m3 = run(SETTLE(other), PASS_ON, m2.last.state, null, { xp0: {}, claims: [F], envAt });
  const at = m3.rs[k] ? H.postsOf(m3.rs[k], XPB, F) : [];
  T('[18] his XP write of ' + xF + ' waits; the settle (step ' + k + ') promotes: his row = ' + xF + ' + ' + tF, tF > 0 && xF > 0 && m3.okAll && k >= 0 && at.length === 1 && at[0].score === xF + tF && /pass promote/.test(m3.rs[k].out),
    J([k, at, xF, tF]) + (m3.rs[k] ? m3.rs[k].out.slice(-800) : ''));
  const mx = run(SETTLE(other), PASS_ON, m2.last.state, vMut(['      if (base == null && waitingOf) {', '      if (false) {'], '[18]'), { xp0: {}, claims: [F], envAt });
  const atx = mx.rs[k] ? H.postsOf(mx.rs[k], XPB, F) : [];
  T('[18] mutant (his row read off the board instead) -> ' + tF + ', the waiting ' + xF + ' lost -- caught', mx.okAll && atx.length === 1 && atx[0].score === tF, J(atx));
}

// ---- [19] he owned the game before his first pass match here ----
if (on(19)) {
  const S = SIDS(10390), F = S[3];
  const m1 = run(SETTLE(quickTable(0x10391, S)), PASS_ON);
  const tF = (passOf(m1, F) || {}).t | 0;
  const env = Object.assign({ PASS_CLAIM_LB: 'pass_claims', STUB_OWN: J({ [F]: '2020-01-01T00:00:00Z' }) }, PASS_ON);
  const m2 = run([[MIN, []]], env, m1.last.state, null, { claims: [F] });
  T('[19] owned since 2020: nothing onto his XP row, marked (own), mg as it was', tF > 0 && m2.okAll && xpPosts(m2, F).length === 0 && (passOf(m2, F) || {}).own === 1 && !(passOf(m2, F) || {}).mg, J(passOf(m2, F)));
  const t2 = quickTable(0x10392, SIDS(10395).slice(0, 3).concat([F]));
  const m3 = run(SETTLE(t2), PASS_ON, m2.last.state);
  T('[19] a later table naming him as a friend: no more pass XP', m3.okAll && settled(m3, t2.key) && (passOf(m3, F) || {}).t === tF && /owns the game -- no pass XP/.test(m3.out), J(passOf(m3, F)));
  const mx = run([[MIN, []]], env, m1.last.state, vMut(['      if (!(Number(st.fc) > 0) || lic <= Number(st.fc)) {', '      if (false) {'], '[19]'), { claims: [F] });
  T('[19] mutant (the license time not looked at) -> ' + tF + ' merged -- caught', mx.okAll && xpOf(mx, F) === tF);
  const bought = run([[MIN, []]], Object.assign({}, env, { STUB_OWN: J({ [F]: new Date((passOf(m1, F) || {}).fc + 60000).toISOString() }) }), m1.last.state, null, { claims: [F] });
  T('[19] control: bought a minute after his first pass match -> ' + tF + ' merged, marked', bought.okAll && xpOf(bought, F) === tF && (passOf(bought, F) || {}).own === 1, J(passOf(bought, F)));
}

// ---- [20] the cloud audit of segment 101 (W408): three mutants nothing caught, and Q464 once more ----
if (on(20)) {
  const { spawnSync } = require('child_process');
  // the playtest / demo job never runs the pass (PASS_ON = !PT_MODE && PASS_XP === '1'): read off a fresh load of the job
  const passOnOf = (file, env) => {
    const r = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(require(' + J(file) + ').PASS_ON))'],
      { env: Object.assign({}, process.env, { STATE_SALT: 's', PT_MODE: '', PASS_XP: '' }, env), encoding: 'utf8' });
    return String(r.stdout || '').trim() || ('ERR ' + String(r.stderr || '').slice(0, 300));
  };
  const pt = passOnOf(H.VALIDATE, { PT_MODE: '1', PASS_XP: '1' }), main = passOnOf(H.VALIDATE, { PASS_XP: '1' }), offD = passOnOf(H.VALIDATE, {});
  T('[20] PASS_ON: the playtest / demo job with PASS_XP=1 -> false; the main job -> true; unset -> false', pt === 'false' && main === 'true' && offD === 'false', J([pt, main, offD]));
  const mPt = vMut(['const PASS_ON = !PT_MODE && String', 'const PASS_ON = String'], '[20]');
  const ptM = mPt ? passOnOf(mPt, { PT_MODE: '1', PASS_XP: '1' }) : 'no mutant';
  T('[20] mutant (!PT_MODE taken out) -> the playtest job runs the pass -- caught', ptM === 'true', ptM);
  // the harness: unpulse reads the pulse's minute as one and touches no other post (an XP row with the same score stays as it is)
  const pb = 'key=k&appid=1&leaderboardid=9&steamid=1&score=29935001&scoremethod=ForceUpdate&format=json&details=%cc%00%00%00%03';
  const xb = 'key=k&appid=1&leaderboardid=5&steamid=1&score=29935001&scoremethod=ForceUpdate&format=json&details=%ce%00%00%00';
  T('[20] harness: the pulse\'s minute read as one, nothing else', unpulse(pb) !== pb && unpulse(pb.replace('29935001', '29935002')) === unpulse(pb) && unpulse(xb) === xb);
  // the lone lane is one account and his friend alone: a room of two accounts where only one wrote is not it (Q316's one voice)
  const [A, C, F] = SIDS(10400);
  const t = match(10 | G(0b010), 0x10401, [A, Z, C], [0], { blkAll: PS.encode({ 1: F }, 3) });
  const steps = SETTLE(t).concat([[45 * MIN, t.all], [MIN, t.all]]);   // C wrote a start: Q121 waits for his result until the match must be over
  const m = run(steps, PASS_ON);
  T('[20] two accounts, only A wrote, his block names F: not the lone lane -- F not credited, no x' + PS.LONE_MULT, m.okAll && passOf(m, F) === null && !/lone x/.test(m.out), J([xpOf(m, A), passOf(m, F)]) + m.out.slice(-800));
  const mx = run(steps, PASS_ON, null, vMut(['  if (acc.length !== 1 || (acc[0] | 0) !== seat || String(ro[seat]) !== w) return false;', '  if ((acc[0] | 0) !== seat || String(ro[seat]) !== w) return false;'], '[20]'));
  T('[20] mutant (the lone lane not checking one account) -> F credited at x' + PS.LONE_MULT + ' -- caught', mx.okAll && !!passOf(mx, F), J(passOf(mx, F)));
  // the lone lane's discount is the bot matches' one (the user 11-30: x0.6 like a match against bots); [7] reads PS.LONE_MULT
  //   for its want, so the number itself is pinned here
  T('[20] pass-plan LONE_MULT == BOT_XP.loneMult (' + v.BOT_XP.loneMult + ')', PS.LONE_MULT === v.BOT_XP.loneMult && PS.LONE_MULT === 0.6, J([PS.LONE_MULT, v.BOT_XP.loneMult]));
  const ps1 = psMut(['const LONE_MULT = 0.6;', 'const LONE_MULT = 1;'], '[20]');
  T('[20] mutant (LONE_MULT 1) -> caught', !!ps1 && ps1.LONE_MULT !== v.BOT_XP.loneMult);
  // Q464 (the audit's probe): bought after his first pass match -> merged once; named again later -> no more pass XP, nothing
  //   more merged (the case owned before is [19])
  const S = SIDS(10410), FF = S[3];
  const m1 = run(SETTLE(quickTable(0x10411, S)), PASS_ON);
  const tF = (passOf(m1, FF) || {}).t | 0;
  const env = Object.assign({ PASS_CLAIM_LB: 'pass_claims', STUB_OWN: J({ [FF]: new Date((passOf(m1, FF) || {}).fc + 60000).toISOString() }) }, PASS_ON);
  const b1 = run([[MIN, []]], env, m1.last.state, null, { claims: [FF] });
  const t2 = quickTable(0x10412, SIDS(10415).slice(0, 3).concat([FF]));
  const b2 = run(SETTLE(t2).concat([[24 * 60 * MIN, []]]), env, b1.last.state, null, { claims: [FF], xp0: { [FF]: xpOf(b1, FF) } });
  T('[20] Q464: bought after -> ' + tF + ' merged once; a later table naming him -> no more pass XP, his XP row not moved again',
    tF > 0 && xpOf(b1, FF) === tF && b2.okAll && settled(b2, t2.key) && (passOf(b2, FF) || {}).t === tF && xpPosts(b2, FF).length === 0, J([xpOf(b1, FF), passOf(b2, FF), xpPosts(b2, FF).length]));
  const mq = vMut(['      st.mg = st.t | 0;\n      st.own = 1;\n      run.promoted', '      st.mg = st.t | 0;\n      run.promoted'], '[20]');
  const q1 = run([[MIN, []]], env, m1.last.state, mq, { claims: [FF] });
  const q2 = run(SETTLE(t2).concat([[24 * 60 * MIN, []]]), env, q1.last.state, mq, { claims: [FF], xp0: { [FF]: xpOf(q1, FF) } });
  T('[20] mutant (not marked after the merge) -> the later table credits him again -- caught', q1.okAll && q2.okAll && (passOf(q2, FF) || {}).t > tF, J([passOf(q1, FF), passOf(q2, FF)]));
}

console.log(failN ? ('\npass-xp: FAIL x' + failN) : '\npass-xp: all ok');
process.exit(failN ? 1 : 0);
