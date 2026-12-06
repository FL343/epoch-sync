'use strict';
// O1220 (2026-12-06): a read of the XP / CP board from a copy behind this job's own last write no longer costs a player his XP
// or CP. Steam answers each read from one of several copies of a board (O481); the bulk read's pages can come from different
// copies, so a player whose rank just moved can be on neither page. The settle read such an older value (or no row: 0), added
// this run's credit and its ForceUpdate wrote over the newer row -- live 11-25..12-06, every six hours 90-380 players, one
// new player 2757 -> 413 (level 9 -> 1). The points rows had O481's check since 10-18; the XP / CP rows had none. Now the
// backlog (PENDING_WRITES_FILE) keeps his last landed XP / CP write (xl / cl) for ROW_LAST_HOLD_MS (30 min); a read behind it
// takes it, counted and logged ([stale-read] xp / cp).
//   [1] XP: the row from before his last match (a lagging copy): the next settle counts from the kept write, one [stale-read]
//       xp; [1b] the hold off (ROW_LAST_HOLD_MS=0, the job before O1220): the first match's XP lost
//   [2] XP: no row at all on a complete read: the kept write, not 0; [2b] hold off: from 0
//   [3] XP: a row above the kept write (a raise by hand) is taken as read -- XP only grows, the larger is right
//   [4] current rows: every XP and CP write byte for byte what it is with the hold off (the normal path unchanged)
//   [5] a kept write past the hold is not used
//   [6] CP: a copy behind the kept write (older, lower): the kept write; [6b] a copy above it (from before a debit -- CP can go
//       down): the kept write too; [6c] hold off: the copy's value
//   [7] pure: rowReadStale, rowLastLive, the prune of xl / cl, their board names sealed on disk
//   [8] source pins: every read of the XP / CP board that feeds a write goes through the check (rowFresh / rowLastSids), and the
//       landed-write hook keeps the last write
//   [9] mutations: the check taken away -> [1] red; the hold keeping nothing -> [1] red
//   [10] a player missing from the COMPLETE bulk read (the pages came from different copies), no kept write inside the hold: his
//       own read is his row -- XP not from 0, the wallet not re-seeded ([missed-row]; ROW_MISS_READ=1); [10b] off (the
//       default): from 0 / the starter seed (the job before); [10c] a new player (no row in his own read either) settles
//       from 0 as before; [10d] his own read failing does not stop the run: he settles as the bulk read showed him
//   [11] a CP write answered failed drops the kept write (Steam may have taken it): the backlog holds the waiting write, no cl
//   [12] a fully banned account with no XP row (the sanctions job moved it off) is not filled in from the kept write;
//       [12b] not banned: filled in
const path = require('path'), fs = require('fs'), os = require('os');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB) delete process.env[k];
process.env.STATE_SALT = 's';
const v = require(H.VALIDATE);

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const J = JSON.stringify;
const clone = (o) => JSON.parse(J(o));

const MIN = 60000;
const XP = 5, RATING = 6, POINTS = 7, CP = 8;
const rowsOf = (m) => Object.keys(m).map((s) => ({ steamID: s, score: m[s].score, details: m[s].details || [] }));
const BAN = 9;
const boardsOf = (recs, xp, cp, bans) => H.shardBoards(recs, [{ id: XP, name: 'progress', entries: rowsOf(xp) }, { id: RATING, name: 'rating', entries: [] },
  { id: POINTS, name: 'points', entries: [] }, { id: CP, name: 'cp_bank', entries: rowsOf(cp) }]
  .concat(bans ? [{ id: BAN, name: 'ban_board', entries: bans.map((sid) => ({ steamID: sid, score: 1, details: [0, 0] })) }] : []));
// the run of a step with X_HIDE = { sids, boards }: the bulk reads (RequestGlobal) of those boards come back without those
//   players' rows -- pages from different copies of the board; a player's own read (RequestAroundUser) shows his row
function hideMain() {
  const f0 = global.fetch, X = JSON.parse(process.env.X_HIDE || '{}');
  global.fetch = async (url, init) => {
    const u = String(url);
    if (process.env.X_FAIL_AROUND && /GetLeaderboardEntries/.test(u) && /RequestAroundUser/.test(u)) return { ok: false, status: 500, text: async () => '{"error":"injected"}' };
    const m = /GetLeaderboardEntries/.test(u) && /RequestGlobal/.test(u) && /leaderboardid=([0-9]+)/.exec(u);
    if (!m || !(X.boards || []).includes(Number(m[1]))) return f0(url, init);
    const r = await f0(url, init);
    if (!r.ok) return r;
    const o = JSON.parse(await r.text()), info = o.leaderboardEntryInformation;
    if (info && Array.isArray(info.leaderboardEntries)) info.leaderboardEntries = info.leaderboardEntries.filter((e) => !(X.sids || []).includes(String(e.steamID)));
    const t = JSON.stringify(o);
    return { ok: r.ok, status: r.status, text: async () => t };
  };
  process.argv[1] = process.env.X_VALIDATE;
  require('module').runMain();
}
const HIDE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'stale-xp-cp-hide-')), 'hide.js');
fs.writeFileSync(HIDE, '(' + hideMain.toString() + ')();\n');
process.on('exit', () => { try { fs.rmSync(path.dirname(HIDE), { recursive: true, force: true }); } catch (e) {} });
const sidOf = (p) => /steamid=([0-9]+)/.exec(p.body)[1];
const applyLag = (cur, lag) => { const seen = clone(cur); if (lag) for (const s of Object.keys(lag)) { if (lag[s]) seen[s] = lag[s]; else delete seen[s]; } return seen; };
// steps: [[ms, records, env?, lagXp?, lagCp?]]. The XP / CP boards hold every write that landed; a run with a lag map (sid -> row or
//   null: no row) reads that copy of those players' rows instead -- a copy behind the writes
function run(steps, xp0, cp0, files0, script, opt) {
  const xp = clone(xp0 || {}), cp = clone(cp0 || {});
  const rs = [];
  let state = null;
  const failed = (opt && opt.failed) || {};   // board id -> true: this sequence's writes to it are answered failed (not landed)
  for (const [ms, recs, env, lagXp, lagCp] of steps) {
    const r = H.runCron(boardsOf(recs, applyLag(xp, lagXp), applyLag(cp, lagCp), opt && opt.bans), state ? H.advance(state, ms) : (files0 || null), env || null, script || null, 'stale-xp-cp-read');
    rs.push(r); state = r.state;
    if (!failed[XP]) for (const p of H.setPosts(r, XP)) xp[sidOf(p)] = { score: Number(/score=(-?[0-9]+)/.exec(p.body)[1]), details: H.postDetails(p.body) || [] };
    if (!failed[CP]) for (const p of H.setPosts(r, CP)) cp[sidOf(p)] = { score: Number(/score=(-?[0-9]+)/.exec(p.body)[1]) };
    if (r.code !== 0) break;
  }
  return { rs, last: rs[rs.length - 1], xp, cp, out: rs.map((r) => r.out).join(''), okAll: rs.length === steps.length && rs.every((r) => r.code === 0) };
}
function match(mt, hash, ros) {
  const sc = ros.map((_, i) => 6000 - 1000 * i);
  const S = ros.map((s, seat) => ({ sid: s, d: H.rec(0xB2, mt, hash, seat, 0, false, ros, sc) }));
  const R = ros.map((s, seat) => ({ sid: s, d: H.rec(0xB1, mt, hash, seat, seat + 1, seat === 0, ros, sc) }));
  return { S, R, all: S.concat(R) };
}
const writes = (r, board, sid) => [].concat(...r.rs.map((x) => H.postsOf(x, board, sid)));
const staleN = (out, kind) => (String(out).match(new RegExp('\\[stale-read\\] ' + kind + ' ', 'g')) || []).length;
const keptOf = (r, sid, f) => { const e = ((r.last.state.PENDING_WRITES_FILE || {})[v.pid(sid)]) || {}; return e[f] || null; };
const plog = (sid) => v.pid(sid).slice(0, 8);
const HOLD_OFF = { ROW_LAST_HOLD_MS: '0' };
const XP0 = 100, CP0 = 100;   // both players start low (level 0: no level boost either side of the first match)

// a quick 1V1 (mt 1): A beats B; then a second one, its runs reading the lag maps for the players they name
function firstMatch(A, B, hash, env, script) {
  const m = match(1, hash, [A, B]);
  return run([[0, m.S, env], [5 * MIN, m.all, env]], { [A]: { score: XP0 }, [B]: { score: XP0 } }, { [A]: { score: CP0 }, [B]: { score: CP0 } }, null, script);
}
function secondMatch(f, A, B, hash, lagXp, lagCp, env, wait, script, opt) {
  const m = match(1, hash, [A, B]);
  const st = H.advance(f.last.state, wait == null ? 5 * MIN : wait);
  return run([[0, m.S, env, lagXp, lagCp], [5 * MIN, m.all, env, lagXp, lagCp]], f.xp, f.cp, st, script, opt);
}
const hideEnv = (sids, boards, extra) => Object.assign({ X_HIDE: J({ sids, boards }), X_VALIDATE: H.VALIDATE }, extra || {});
const MISS_ON = { ROW_MISS_READ: '1' };

console.log('=== a lagging read of the XP / CP board takes this job\'s last write instead (O1220) ===');
// ---- [1] / [1b] XP, a copy from before the first match ----
let base1 = null;
{
  const A = H.SID(12201), B = H.SID(12202);
  const f = firstMatch(A, B, 0x12201);
  const x1 = f.xp[A] && f.xp[A].score, kept = keptOf(f, A, 'xl');
  T('[1] the first match settles A above ' + XP0 + ' and the backlog keeps his XP write (board, score, time)', f.okAll && x1 > XP0 && kept && kept.b === 'progress' && kept.v === x1 && Number.isFinite(kept.t),
    J(f.xp) + ' ' + J(f.last.state.PENDING_WRITES_FILE));
  const lag = { [A]: { score: XP0 } };
  const on = secondMatch(f, A, B, 0x12202, lag);
  const off = secondMatch(f, A, B, 0x12202, lag, null, HOLD_OFF);
  const wOn = writes(on, XP, A), wOff = writes(off, XP, A);
  const gain = wOff.length ? wOff[0].score - XP0 : NaN;
  base1 = { A, B, f, x1, gain };
  T('[1b] hold off (the job before O1220): A written ' + XP0 + ' + this match from the copy -- the first match\'s XP lost', off.okAll && wOff.length === 1 && gain > 0 && staleN(off.out, 'xp') === 0 && !keptOf(off, A, 'xl'),
    J(wOff) + ' ' + off.out.slice(-500));
  T('[1] the second settle counts from the kept ' + x1 + ': A written ' + x1 + ' + the same credit', on.okAll && wOn.length === 1 && wOn[0].score === x1 + gain, J(wOn) + ' gain ' + gain + ' ' + on.out.slice(-600));
  T('[1] one [stale-read] xp logged for A (B\'s row was current), counted in the run summary', staleN(on.out, 'xp') === 1
    && new RegExp('\\[stale-read\\] xp ' + plog(A) + ' \\(xp board\\): read ' + XP0 + ' without the last write of this job \\(' + x1 + ',').test(on.out)
    && on.rs.some((r) => /\[stale-read\], O1220\) \| 1 \/ 0 \|/.test(r.summary)), on.out.slice(-800));
  T('[1] B as with the hold off (his row was current)', J(writes(on, XP, B)) === J(writes(off, XP, B)), J(writes(on, XP, B)) + ' vs ' + J(writes(off, XP, B)));
  const k2 = keptOf(on, A, 'xl');
  T('[1] the backlog now keeps the new write', k2 && k2.v === x1 + gain, J(k2));
}
// ---- [2] XP, no row at all on a complete read ----
{
  const { A, B, f, x1, gain } = base1;
  const on = secondMatch(f, A, B, 0x12212, { [A]: null });
  const off = secondMatch(f, A, B, 0x12212, { [A]: null }, null, HOLD_OFF);
  const wOn = writes(on, XP, A), wOff = writes(off, XP, A);
  T('[2] no row in the copy: the kept ' + x1 + ' is his base (not 0)', on.okAll && wOn.length === 1 && wOn[0].score === x1 + gain && staleN(on.out, 'xp') === 1
    && new RegExp('\\[stale-read\\] xp ' + plog(A) + ' \\(xp board\\): read no row').test(on.out), J(wOn) + ' ' + on.out.slice(-500));
  T('[2b] hold off: from 0 (the 2757 -> 413 of the live case)', off.okAll && wOff.length === 1 && wOff[0].score === gain, J(wOff));
}
// ---- [3] XP, a row above the kept write ----
{
  const { A, B, f, x1, gain } = base1;
  const on = secondMatch(f, A, B, 0x12222, { [A]: { score: x1 + 500 } });
  const wOn = writes(on, XP, A);
  T('[3] a row above the kept write (raised by hand) is taken as read: ' + (x1 + 500) + ' + the credit, no [stale-read]', on.okAll && wOn.length === 1 && wOn[0].score === x1 + 500 + gain && staleN(on.out, 'xp') === 0,
    J(wOn) + ' ' + on.out.slice(-400));
}
// ---- [4] current rows: unchanged ----
{
  const { A, B, f } = base1;
  const on = secondMatch(f, A, B, 0x12232);
  const off = secondMatch(f, A, B, 0x12232, null, null, HOLD_OFF);
  T('[4] current rows: the XP and CP writes of both players the same as with the hold off, no [stale-read]', on.okAll && off.okAll
    && J([writes(on, XP, A), writes(on, XP, B), writes(on, CP, A), writes(on, CP, B)]) === J([writes(off, XP, A), writes(off, XP, B), writes(off, CP, A), writes(off, CP, B)])
    && writes(on, XP, A).length === 1 && staleN(on.out, 'xp') + staleN(on.out, 'cp') === 0,
    J([writes(on, XP, A), writes(off, XP, A), writes(on, CP, A), writes(off, CP, A)]));
}
// ---- [5] past the hold ----
{
  const { A, B, f, gain } = base1;
  const on = secondMatch(f, A, B, 0x12242, { [A]: { score: XP0 } }, null, null, 31 * MIN);
  const wOn = writes(on, XP, A);
  T('[5] a kept write 31 min old is not used: the copy\'s ' + XP0 + ' is read as it is (as before O1220)', on.okAll && wOn.length === 1 && wOn[0].score === XP0 + gain && staleN(on.out, 'xp') === 0, J(wOn));
}
// ---- [6] CP ----
{
  const { A, B, f } = base1;
  const c1 = f.cp[A] && f.cp[A].score, kc = keptOf(f, A, 'cl');
  T('[6] the first match credits A\'s CP and the backlog keeps that write', c1 > CP0 && kc && kc.b === 'cp_bank' && kc.v === c1, J(f.cp) + ' ' + J(kc));
  const off = secondMatch(f, A, B, 0x12252, null, { [A]: { score: CP0 } }, HOLD_OFF);
  const cg = writes(off, CP, A).length ? writes(off, CP, A)[0].score - CP0 : NaN;
  const on = secondMatch(f, A, B, 0x12252, null, { [A]: { score: CP0 } });
  const wOn = writes(on, CP, A);
  T('[6c] hold off: the copy\'s ' + CP0 + ' + this match', off.okAll && cg > 0, J(writes(off, CP, A)));
  T('[6] a copy below the kept write: counted from the kept ' + c1, on.okAll && wOn.length === 1 && wOn[0].score === c1 + cg && staleN(on.out, 'cp') === 1
    && new RegExp('\\[stale-read\\] cp ' + plog(A) + ' \\(cp board\\): read ' + CP0).test(on.out), J(wOn) + ' ' + on.out.slice(-500));
  const up = secondMatch(f, A, B, 0x12252, null, { [A]: { score: c1 + 40 } });
  const wUp = writes(up, CP, A);
  T('[6b] a copy above the kept write (a debit it does not show yet): the kept ' + c1 + ' too -- the wallet can go down', up.okAll && wUp.length === 1 && wUp[0].score === c1 + cg && staleN(up.out, 'cp') === 1, J(wUp));
}
// ---- [10] missing from the complete bulk read, no kept write inside the hold ----
{
  const { A, B, f, x1, gain } = base1;
  const c1 = f.cp[A].score;
  const on = secondMatch(f, A, B, 0x12262, null, null, hideEnv([A], [XP, CP], MISS_ON), 31 * MIN, HIDE);
  const off = secondMatch(f, A, B, 0x12262, null, null, hideEnv([A], [XP, CP]), 31 * MIN, HIDE);
  const ref = secondMatch(f, A, B, 0x12262, null, null, null, 31 * MIN);   // nothing hidden: what he should get
  const wOn = writes(on, XP, A), cOn = writes(on, CP, A), wRef = writes(ref, XP, A), cRef = writes(ref, CP, A), wOff = writes(off, XP, A), cOff = writes(off, CP, A);
  T('[10] his own read is his row: XP ' + x1 + ' + the credit, CP ' + c1 + ' + the credit -- the same writes as with nothing hidden', on.okAll && ref.okAll && wOn.length === 1 && J(wOn.map((w) => w.score)) === J(wRef.map((w) => w.score))
    && wOn[0].score === x1 + gain && J(cOn) === J(cRef) && cOn.length === 1 && cOn[0].score > c1, J([wOn, wRef, cOn, cRef]) + ' ' + on.out.slice(-600));
  T('[10] one [missed-row] xp and one [missed-row] cp logged, counted in the run summary', (on.out.match(/\[missed-row\] xp /g) || []).length === 1 && (on.out.match(/\[missed-row\] cp /g) || []).length === 1
    && on.rs.some((r) => /\[missed-row\], O1220[^|]*\| 1 \/ 1 \/ 0 \|/.test(r.summary)), on.out.slice(-600));
  T('[10b] off (the default; the job before): XP from 0, the wallet from the starter seed -- both below what he had', off.okAll && wOff.length === 1 && wOff[0].score === gain && cOff.length === 1 && cOff[0].score < cOn[0].score, J([wOff, cOff]));
  // [10c] a new player: no row anywhere
  const N1 = H.SID(12271), N2 = H.SID(12272);
  const m = match(1, 0x12271, [N1, N2]);
  const nw = run([[0, m.S, MISS_ON], [5 * MIN, m.all, MISS_ON]], {}, {});
  const nwOff = run([[0, m.S], [5 * MIN, m.all]], {}, {});
  T('[10c] new players settle from 0 as before (the same XP / CP writes as with it off), no [missed-row]', nw.okAll && nwOff.okAll && writes(nw, XP, N1).length === 1
    && J([writes(nw, XP, N1), writes(nw, XP, N2), writes(nw, CP, N1), writes(nw, CP, N2)]) === J([writes(nwOff, XP, N1), writes(nwOff, XP, N2), writes(nwOff, CP, N1), writes(nwOff, CP, N2)])
    && !/\[missed-row\]/.test(nw.out), J([writes(nw, XP, N1), writes(nwOff, XP, N1)]));
  // [10d] his own read answered 500 every time (X_FAIL_AROUND): the run goes on, he settles as the bulk read showed him
  const fl = secondMatch(f, A, B, 0x12263, null, null, hideEnv([A], [XP, CP], Object.assign({ X_FAIL_AROUND: '1' }, MISS_ON)), 31 * MIN, HIDE);
  const wFl = writes(fl, XP, A);
  T('[10d] his own read failing: the run still settles (exit 0), he as the bulk read showed him (from 0), the failures logged and counted', fl.okAll && wFl.length === 1 && wFl[0].score === gain
    && (fl.out.match(/\[missed-row\] (xp|cp) [0-9a-f]{8}: his own read failed/g) || []).length === 2 && fl.rs.some((r) => /\[missed-row\], O1220[^|]*\| 0 \/ 0 \/ 2 \|/.test(r.summary)), J(wFl) + ' ' + fl.out.slice(-600));
}
// ---- [11] a CP write answered failed drops the kept write ----
{
  const { A, B, f } = base1;
  const c1 = f.cp[A].score;
  const s2 = secondMatch(f, A, B, 0x12282, null, null, { STUB_FAIL_POST: J({ cp_bank: 500 }) }, null, null, { failed: { [CP]: true } });
  const e = ((s2.last.state.PENDING_WRITES_FILE || {})[v.pid(A)]) || {};
  T('[11] the CP write of the second match failed: it waits (cw), and the kept write is gone (Steam may have taken it)', s2.okAll && e.cw && e.cw.v > c1 && !e.cl, J(e) + ' ' + s2.out.slice(-400));
  T('[11] ... the XP write of the same run landed and is kept as before', e.xl && e.xl.v === s2.xp[A].score, J(e));
}
// ---- [12] a fully banned account with no row ----
{
  const { A, B, f, x1, gain } = base1;
  const banned = secondMatch(f, A, B, 0x12292, { [A]: null }, null, null, null, null, { bans: [A] });
  const free = secondMatch(f, A, B, 0x12292, { [A]: null }, null, null, null, null, { bans: [B] });
  const wB = writes(banned, XP, A), wF = writes(free, XP, A);
  T('[12] fully banned, no XP row (moved off by the sanctions job): not filled in from the kept write, no [stale-read] xp for him', banned.okAll && staleN(banned.out, 'xp') === 0 && (!wB.length || wB[0].score !== x1 + gain), J(wB) + ' ' + banned.out.slice(-400));
  T('[12b] not banned (someone else is): filled in from the kept ' + x1, free.okAll && wF.length === 1 && wF[0].score === x1 + gain && staleN(free.out, 'xp') === 1, J(wF));
}
// ---- [7] pure ----
{
  const now = Date.now(), L = { b: 'progress', v: 500, t: now };
  T('[7] rowReadStale xp: below / no row stale; equal / above not; no kept write never', v.rowReadStale('xw', 400, L) && v.rowReadStale('xw', null, L) && !v.rowReadStale('xw', 500, L)
    && !v.rowReadStale('xw', 900, L) && !v.rowReadStale('xw', 0, null));
  T('[7] rowReadStale cp: anything other than the kept write is stale (below, above, no row)', v.rowReadStale('cw', 400, L) && v.rowReadStale('cw', 600, L) && v.rowReadStale('cw', null, L) && !v.rowReadStale('cw', 500, L));
  T('[7] rowLastLive: within 30 min on either side; malformed / past it not', v.rowLastLive(L, now + 29 * MIN) && v.rowLastLive(L, now - 29 * MIN) && !v.rowLastLive(L, now + 31 * MIN)
    && !v.rowLastLive({ b: 'progress', v: 'x', t: now }, now) && !v.rowLastLive({ v: 1, t: now }, now) && v.ROW_LAST_HOLD_MS === 30 * MIN);
  const s = { a: { xl: { b: 'progress', v: 1, t: now - 40 * MIN }, cl: { b: 'cp_bank', v: 2, t: now } }, b: { xl: { b: 'progress', v: 3, t: now - 40 * MIN } } };
  v.prunePendingWrites(s, now);
  T('[7] the prune drops a kept write past its hold (and the entry left empty), keeps a live one', !s.a.xl && s.a.cl && s.a.cl.v === 2 && !s.b, J(s));
  const sealed = v.pwMapNames({ k: { xl: { b: 'progress', v: 1, t: now }, cl: { b: 'cp_bank', v: 2, t: now } } }, v.pwSealName, 's');
  T('[7] on disk xl / cl carry sealed board names (O807), opened back as they were', /^~/.test(sealed.k.xl.b) && /^~/.test(sealed.k.cl.b)
    && J(v.pwMapNames(sealed, v.pwOpenName, 's').k) === J({ xl: { b: 'progress', v: 1, t: now }, cl: { b: 'cp_bank', v: 2, t: now } }), J(sealed));
}
// ---- [8] source pins ----
const SRC = fs.readFileSync(H.VALIDATE, 'utf8');
{
  // every single-player read of the XP / CP board: the value goes through rowFresh / freshOf within the same statement block
  //   (the settle's on-demand reads go through missRead, which is readUserEntry behind a guard)
  const reads = [...SRC.matchAll(/(?:readUserEntry|await missRead)\((xpId0?|cpIdF?|cpId), [^)]*\)/g)];
  const unchecked = reads.filter((m) => !/rowFresh\(|freshOf\(/.test(SRC.slice(m.index, m.index + 620))).map((m) => SRC.slice(m.index, m.index + 70));
  T('[8] every single-player read of the XP / CP board (' + reads.length + ') goes through rowFresh / freshOf', reads.length >= 5 && !unchecked.length, J(unchecked));
  T('[8] the missed-row read is off unless the job sets ROW_MISS_READ=1, asks for plausible ids only and never throws on a complete bulk read', v.ROW_MISS_READ === false
    && /const ROW_MISS_READ = process\.env\.ROW_MISS_READ === '1';/.test(SRC) && /if \(!complete\) return readUserEntry\(id, sid, label\);[^\n]*\n\s*if \(!sidPlausible\(sid\)\) return undefined;\s*\n\s*try \{ return await readUserEntry\(id, sid, label\); \}\s*\n\s*catch \(err\) \{ RUN\.rowMissFail/.test(SRC));
  const bulk = [...SRC.matchAll(/readBoardAll\((xpId|cpId), '(xp|cp) board'\)/g)];
  const bulkUnchecked = bulk.filter((m) => !/rowLastSids\('(xw|cw)'/.test(SRC.slice(m.index, m.index + 900)));
  T('[8] both settle bulk reads (XP, CP) run the rowLastSids / rowFresh check before the backlog overlays', bulk.length === 2 && !bulkUnchecked.length, bulk.length + ' ' + J(bulkUnchecked.map((m) => m[0])));
  T('[8] the landed-write hook keeps the last XP / CP write (rowAfterWrite: ROW_LAST_OF)', /rowWrote\[f\]\[String\(sid\)\] = score \| 0;\s*\/\/ O1220[^\n]*\n\s*let kept = false;\s*\n\s*if \(ROW_LAST_OF\[f\]/.test(SRC));
  T('[8] both pass-promote calls hand it rowFresh', (SRC.match(/\(sid, val\) => rowFresh\('xw', sid, val, 'pass promote'\)\);/g) || []).length === 2);
}
// ---- [9] mutations ----
function mutantRun(good, bad, label, both) {   // both: the first match runs on the mutant too (a mutation of what the first run leaves)
  if (SRC.indexOf(good) < 0) { T('[9] mutation anchor present: ' + label, false, good.slice(0, 80)); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stale-xp-cp-mut-'));
  try {
    // the mutant sits beside the real code (it requires its siblings by relative path)
    const p = path.join(path.dirname(H.VALIDATE), '.mutant-stale-xp-cp-' + process.pid + '.js');
    fs.writeFileSync(p, SRC.split(good).join(bad));
    try {
      const { A, B, x1, gain } = base1;
      const f = both ? firstMatch(A, B, 0x12201, null, p) : base1.f;
      const m = secondMatch(f, A, B, 0x12202, { [A]: { score: XP0 } }, null, null, null, p);
      const w = writes(m, XP, A);
      T('[9] mutation (' + label + '): [1] goes red -- A written ' + (w[0] && w[0].score) + ', not ' + (x1 + gain), m.okAll && w.length === 1 && w[0].score !== x1 + gain, J(w));
    } finally { try { fs.rmSync(p, { force: true }); } catch (e) {} }
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} }
}
mutantRun("  return f === 'xw' ? (val | 0) < (last.v | 0) : (val | 0) !== (last.v | 0);", '  return false;', 'rowReadStale never stale');
mutantRun("bl[ROW_LAST_OF[f]] = { b: ROW_LB[f], v: score | 0, t: Date.now() }; backlogDirty = true; kept = true;", 'kept = false;', 'the landed write not kept', true);

console.log(failN ? '\n' + failN + ' FAILED' : '\nall passed');
process.exit(failN ? 1 : 0);
