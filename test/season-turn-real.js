'use strict';
// O1152 (the coordinator's review list 2026-12-02 20:1x, item 2): the season turn on the REAL table (validate.js SEASONS as built
// in: the founding season closes 2026-12-31T04:00Z = 12:00 Beijing, season 1 opens 12:00Z = 20:00 Beijing). The older turn tests
// (season-turn-backlog / season-turn-seed / placement-rules ...) run on the 2099 table without a break (test/lib/legacy-season-
// table.js); this file walks the close -> break -> opening through the real job (stubbed Steam) on the built-in instants:
//   [1] a points write that fails at 11:50 Beijing (the season's last minutes) keeps failing in the break (14:00): it is retried on
//       the founding season's board -- the season is closed, not over (no move aside, no season-1 board); Steam back at 20:05: the
//       first run of season 1 writes it to last season's board, and the player's first settle of season 1 soft-resets from it
//   [2] a ranked match begun before the close (its starts seen at 11:55), its results read in the break (12:10): it settles as
//       ranked on the founding season's board (the break closes new ranked matches, not the ones under way)
//   [3] the same match with the job stalled across the whole break (the next run after 11:55 is at 20:05): it settles in season 1
//       (the job's season is the run's), seeded by the soft reset -- pinned so a change of that rule is a decision (an 8-hour stall
//       across the break: the founding season's final standings miss that match; the player keeps its points, on season 1's row)
//   [4] the first settle of season 1 with no points_s1 on the listing (the boards not created ahead): the board is created on the
//       fly (FindOrCreateLeaderboard points_s1), every seat seeds from its founding-season row (the seed settle: the soft reset,
//       no placement tag); the second match of season 1 is placement 2/3
//   [5] the clock reads: 11:59:59 open in season 0, 12:00 the break (season 0), 19:59:59 the break, 20:00 season 1 open
//   [M] mutations of validate.js, each must turn [2] red: the season turning at the close; every noted match read as post-close
// Usage: node test/season-turn-real.js
const path = require('path');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB) delete process.env[k];
process.env.STATE_SALT = 's';
const v = require(H.VALIDATE);
const PP = require(path.join(H.ROOT, 'points-plan.js'));

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const J = JSON.stringify;
const clone = (o) => JSON.parse(J(o));

const MIN = 60000;
const POINTS = 7, S1B = 9;
// Beijing wall times of 2026-12-31 on the built-in table (no SEASON_TABLE: the job reads its own SEASONS)
const AT = (bj) => ({ SEASON_NOW: new Date(Date.parse('2026-12-31T' + bj + ':00+08:00')).toISOString() });
const FAILP = { points: 500 };
const fail = (env, boards) => Object.assign({}, env, { STUB_FAIL_POST: J(boards) });
const ents = (rows) => Object.keys(rows || {}).map((s) => ({ steamID: s, score: rows[s].score, details: rows[s].details || [] }));
const boardsOf = (recs, rows, noS1) => H.shardBoards(recs, [{ id: 5, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] },
  { id: POINTS, name: 'points', entries: ents(rows.points) }].concat(noS1 ? [] : [{ id: S1B, name: 'points_s1', entries: ents(rows.s1) }]).concat([{ id: 8, name: 'cp_bank', entries: [] }]));
const sidOf = (p) => /steamid=([0-9]+)/.exec(p.body)[1];
// steps: [[ms, records, env, noS1?]]; each board keeps every write to it that landed
function run(steps, rows0, files0, script) {
  const rows = clone(rows0 || { points: {}, s1: {} });
  const rs = [];
  let state = null;
  for (const [ms, recs, env, noS1] of steps) {
    const r = H.runCron(boardsOf(recs, rows, noS1), state ? H.advance(state, ms) : (files0 || null), env || null, script || null, 'season-turn-real');
    rs.push(r); state = r.state;
    const failing = (env && env.STUB_FAIL_POST) ? JSON.parse(env.STUB_FAIL_POST) : {};
    r.failing = failing;
    for (const [id, nm, key] of [[POINTS, 'points', 'points'], [S1B, 'points_s1', 's1']]) {
      if (failing[nm]) continue;
      for (const p of H.setPosts(r, id)) rows[key][sidOf(p)] = { score: Number(/score=(-?[0-9]+)/.exec(p.body)[1]), details: H.postDetails(p.body) || [] };
    }
    if (r.code !== 0) break;
  }
  return { rs, last: rs[rs.length - 1], rows, out: rs.map((r) => r.out).join(''), okAll: rs.length === steps.length && rs.every((r) => r.code === 0) };
}
function match(mt, hash, ros) {
  const sc = ros.map((_, i) => 6000 - 1000 * i);
  const S = ros.map((s, seat) => ({ sid: s, d: H.rec(0xB2, mt, hash, seat, 0, false, ros, sc) }));
  const R = ros.map((s, seat) => ({ sid: s, d: H.rec(0xB1, mt, hash, seat, seat + 1, seat === 0, ros, sc) }));
  return { S, R, all: S.concat(R), mh: hash | 0 };
}
const plog = (sid) => v.pid(String(sid)).slice(0, 8);
const entryOf = (r, sid) => ((r.state.PENDING_WRITES_FILE || {})[v.pid(sid)]) || {};
const posts = (r, id, sid) => (r.failing && r.failing[id === POINTS ? 'points' : 'points_s1'] ? [] : H.postsOf(r, id, sid));
const tried = (r, id, sid) => H.postsOf(r, id, sid);
const seedLine = (out, sid) => (new RegExp('seed [^\\n]*' + plog(sid) + ' first settle this season, soft-reset from (-?[0-9]+) -> pts (-?[0-9]+)').exec(out) || []).slice(1).map(Number);
const placeTag = (out, sid) => (new RegExp(plog(sid) + '[^\\n]*\\[PLACEMENT ([0-9]+)/([0-9]+)').exec(out) || []).slice(1).map(Number);
const settledOn = (r, id, sid, mh) => posts(r, id, sid).some((p) => PP.receiptOf(p.details, mh));
const createdS1 = (r) => r.posts.some((p) => /FindOrCreateLeaderboard/.test(p.url) && /(?:^|&)name=points_s1(?:&|$)/.test(p.body));

// [2] as a function of the job script (null = the real validate.js; a mutant for [M]): null when it holds, else what it saw
function case2(script) {
  const C = H.SID(5211), D = H.SID(5212);
  const m = match(2, 0x52102, [C, D]);
  const r = run([[0, m.S, AT('11:55')], [15 * MIN, m.all, AT('12:10')]], { points: { [C]: { score: 2500 }, [D]: { score: 1999 } }, s1: {} }, null, script);
  const pc = posts(r.rs[1] || r.last, POINTS, C), pd = posts(r.rs[1] || r.last, POINTS, D);
  const good = r.okAll && pc.length === 1 && pd.length === 1 && PP.receiptOf(pc[0].details, m.mh) && pc[0].score > 2500 && pd[0].score < 1999
    && tried(r.rs[1], S1B, C).length === 0 && !/post-close/.test(r.out);
  return good ? null : (J([pc, pd]) + ' ' + r.out.slice(-900));
}

console.log('=== the season turn on the real table: close 12:00, break, season 1 at 20:00 Beijing (O1152) ===');
// ---- [5] the clock reads (the built-in table) ----
{
  const at = (bj) => v.seasonPhaseAt(Date.parse('2026-12-31T' + bj + '+08:00'));
  const a = at('11:59:59'), b = at('12:00:00'), c = at('19:59:59'), d = at('20:00:00');
  T('[5] 11:59:59 open in season 0 · 12:00 the break (season 0, closed) · 19:59:59 still the break · 20:00 season 1 open (its close 2027-02-02 12:00)',
    a.id === 0 && a.open && b.id === 0 && !b.open && c.id === 0 && !c.open && d.id === 1 && d.open && d.close === Date.parse('2027-02-02T12:00:00+08:00'),
    J([a, b, c, d]));
}
// ---- [1] a write failing across the close, the break and into season 1 ----
{
  const A = H.SID(5201), B = H.SID(5202);
  const m1 = match(2, 0x52101, [A, B]), m3 = match(2, 0x52103, [A, B]);
  const r = run([
    [0, m1.S, AT('11:45')],
    [5 * MIN, m1.all, fail(AT('11:50'), FAILP)],                       // settled, both writes fail
    [130 * MIN, m1.all, fail(AT('14:00'), FAILP)],                     // the break, still failing
    [365 * MIN, m1.all, AT('20:05')],                                  // season 1, Steam back
    [5 * MIN, m1.all.concat(m3.S), AT('20:10')],
    [5 * MIN, m1.all.concat(m3.all), AT('20:15')],
  ], { points: { [A]: { score: 300 }, [B]: { score: 250 } }, s1: {} });
  const [r0, r1, rB, rS, , rM] = r.rs;
  const wa = entryOf(r1, A).w, wb = entryOf(r1, B).w;
  T('[1] 11:50: A beats B, both points writes fail: the values wait for the founding season\'s board (A 350, B 240)', r.okAll && r0 && wa && wb && wa.b === 'points' && wa.v === 350 && wb.v === 240, J(r1.state.PENDING_WRITES_FILE) + ' ' + r.out.slice(-600));
  const ba = entryOf(rB, A);
  T('[1] 14:00 (the break): retried on the founding season\'s board (still w, not moved aside), no season-1 board in the run',
    ba.w && !ba.wp && ba.w.b === 'points' && ba.w.v === 350 && tried(rB, POINTS, A).length === 1 && !/season 1: points/.test(rB.out) && tried(rB, S1B, A).length === 0,
    J(rB.state.PENDING_WRITES_FILE) + ' ' + rB.out.slice(-700));
  const pa = posts(rS, POINTS, A), pb = posts(rS, POINTS, B);
  T('[1] 20:05 (season 1, Steam back): the first run writes both values to last season\'s board, the match\'s receipt on them',
    /season 1: points -> points_s1 \(soft-reset source points\)/.test(rS.out) && J(pa.map((x) => x.score)) === '[350]' && J(pb.map((x) => x.score)) === '[240]'
    && PP.receiptOf(pa[0].details, m1.mh) && PP.receiptOf(pa[0].details, m1.mh).delta === 50, J(pa) + ' ' + J(pb) + ' ' + rS.out.slice(-900));
  T('[1] ... nothing waits any more', !entryOf(rS, A).w && !entryOf(rS, A).wp && !entryOf(rS, B).w && !entryOf(rS, B).wp, J(rS.state.PENDING_WRITES_FILE));
  const sa = posts(rM, S1B, A), sb = posts(rM, S1B, B);
  T('[1] 20:15: their first settle of season 1 soft-resets from 350 / 240 (bronze keeps its points): A 400, B 230 on points_s1',
    J(seedLine(rM.out, A)) === '[350,350]' && J(seedLine(rM.out, B)) === '[240,240]' && J(sa.map((x) => x.score)) === '[400]' && J(sb.map((x) => x.score)) === '[230]'
    && PP.receiptOf(sa[0].details, m3.mh), J([seedLine(rM.out, A), seedLine(rM.out, B), sa, sb]) + ' ' + rM.out.slice(-900));
}
// ---- [2] / [3] a match begun before the close ----
{
  const C = H.SID(5211), D = H.SID(5212);
  const rows = { points: { [C]: { score: 2500 }, [D]: { score: 1999 } }, s1: {} };
  T('[2] begun 11:55, results read 12:10 (the break): settles as ranked on the founding season\'s board (C 2500 wins, D 1999 loses), nothing on points_s1, no post-close',
    !case2(null), case2(null));
  const m2 = match(2, 0x52112, [C, D]);
  const s = run([[0, m2.S, AT('11:55')], [490 * MIN, m2.all, AT('20:05')]], rows);
  const qc = posts(s.rs[1], S1B, C), qd = posts(s.rs[1], S1B, D);
  T('[3] the same match with the job stalled 11:55 -> 20:05: settles in season 1 (the run\'s season) on points_s1, seeded by the soft reset (gold 2500 -> 1940 + 44, silver 1999 -> 540 - 10); nothing on the founding season\'s board',
    s.okAll && J(qc.map((x) => x.score)) === '[1984]' && J(qd.map((x) => x.score)) === '[530]' && PP.receiptOf(qc[0].details, m2.mh) && J(seedLine(s.out, C)) === '[2500,1940]' && J(seedLine(s.out, D)) === '[1999,540]'
    && tried(s.rs[1], POINTS, C).length === 0 && tried(s.rs[1], POINTS, D).length === 0, J([qc, qd, seedLine(s.out, C), seedLine(s.out, D)]) + ' ' + s.out.slice(-900));
}
// ---- [4] the first settle of season 1, the board not created ahead ----
{
  const E = H.SID(5221), F = H.SID(5222);
  const m = match(2, 0x52104, [E, F]), m2 = match(2, 0x52114, [E, F]);
  const r = run([[0, m.S, AT('20:01'), true], [5 * MIN, m.all, AT('20:06'), true]], { points: { [E]: { score: 6500 }, [F]: { score: 300 } }, s1: {} });
  T('[4] no points_s1 on the listing: the first run of season 1 creates it on the fly (FindOrCreateLeaderboard points_s1)', r.okAll && createdS1(r.rs[0]), r.rs[0].posts.filter((p) => /FindOrCreate/.test(p.url)).map((p) => p.body).join(' | '));
  T('[4] the first settle of season 1 is the seed settle (the soft reset wins over the placement rules, no [PLACEMENT] tag): E (master 6500) seeds 5940, F (bronze 300) keeps 300',
    J(seedLine(r.out, E)) === '[6500,5940]' && J(seedLine(r.out, F)) === '[300,300]' && !placeTag(r.out, E).length && !placeTag(r.out, F).length,
    J([seedLine(r.out, E), seedLine(r.out, F), placeTag(r.out, E), placeTag(r.out, F)]) + ' ' + r.out.slice(-900));
  // the second match of season 1 (points_s1 now listed with their rows): a placement match, counted after the seed settle
  const q = run([[0, m2.S, AT('20:11')], [5 * MIN, m2.all, AT('20:16')]], { points: { [E]: { score: 6500 }, [F]: { score: 300 } }, s1: r.rows.s1 }, r.last.state);
  T('[4] their second match of season 1 is placement 2/' + PP.PLACEMENT_TARGET + ' (no second seed), E held under master (<= ' + PP.PLACE_CAP + ')',
    q.okAll && J(placeTag(q.out, E)) === J([2, PP.PLACEMENT_TARGET]) && J(placeTag(q.out, F)) === J([2, PP.PLACEMENT_TARGET]) && !seedLine(q.out, E).length
    && posts(q.rs[1], S1B, E).length === 1 && posts(q.rs[1], S1B, E)[0].score <= PP.PLACE_CAP,
    J([placeTag(q.out, E), placeTag(q.out, F), seedLine(q.out, E), posts(q.rs[1], S1B, E)]) + ' ' + q.out.slice(-900));
}

// ---- [M] mutations of validate.js: each must turn [2] red ----
{
  const fs = require('fs'), os = require('os');
  const ROOT = H.ROOT.replace(/\\/g, '/');
  const caught = (label, good, badS) => {
    let m = fs.readFileSync(H.VALIDATE, 'utf8');
    if (m.indexOf(good) < 0) { bad('[M] ' + label + ': mutation anchor missing'); return; }
    m = m.split(good).join(badS).replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/__dirname/g, JSON.stringify(ROOT));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'season-turn-real-mut-')), p = path.join(dir, 'validate.js');
    fs.writeFileSync(p, m);
    try { T('[M] mutation caught by [2]: ' + label, !!case2(p)); } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} }
  };
  caught('the season turns at the close (seasonAt reads prevClose, no break)',
    'if (nowMs >= s.start && !seasonHeld(t, s)) id = s.id;',
    'if (nowMs >= s.prevClose && !seasonHeld(t, s)) id = s.id;');
  caught('every noted match counts as begun in the break (settles as quick)', 'function postCloseNote(note, rows) {', 'function postCloseNote(note, rows) { if (note) return true;');
}

console.log(failN ? ('season-turn-real: ' + failN + ' FAIL') : 'season-turn-real: all ok');
process.exit(failN ? 1 : 0);
