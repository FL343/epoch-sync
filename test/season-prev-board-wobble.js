'use strict';
const { SEASON_TABLE: LEGACY_TABLE } = require('./lib/legacy-season-table.js');   // the 2099 turn of test/season-turn-seed.js
// DEEP-seasonturn (cloud audit 2026-12-24): the first settle of season 1 in a run whose board listing (GetLeaderboardsForGame,
//   answered 200) leaves out last season's points board -- the listing wobble STRICT_BOARDS guards against for this season's
//   boards. The board is still there; only the listing misses it. Before the fix that read as "no previous-season board" and the
//   seed came from the rating alone: grandmaster 8500 -> 1940 (not 5940), gold 2500 -> 0 (not 1940), for good.
//   [1] control, listing complete: the soft-reset of test/season-turn-seed.js [1] (2500 -> 1940, 1999 -> 540, 8500 -> 5940)
//   [2] listing without last season's board, the board still there: found by name (FindOrCreateLeaderboard, createifnotfound 0,
//       never created), the same soft-reset, the same rows written
//   [3] last season's board gone (not listed, not found by name) with STRICT_BOARDS=1: the run fails at that lookup, before
//       any seed is written (do NOT seed blind)
//   [4] the lookup asks find-only (createifnotfound=0), never creates last season's board
//   [M] mutation: the lookup by name taken out -> [2] seeds from the rating again
// The listing is cut by a copy of validate.js whose fetch drops PROBE_HIDE_LISTING names from the listing answer; PROBE_GONE names
//   also answer the find-only lookup as not found (the stub would hand out a fresh id).
const fs = require('fs'), os = require('os'), path = require('path');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB) delete process.env[k];
process.env.STATE_SALT = 's';
const v = require(H.VALIDATE);

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };
const J = JSON.stringify;
const MIN = 60000;
const S1 = { SEASON_NOW: '2099-01-01T00:10:00Z', SEASON_TABLE: LEGACY_TABLE };
const ROOT = H.ROOT.replace(/\\/g, '/');
const PRE = "{ const f0 = global.fetch, HIDE = JSON.parse(process.env.PROBE_HIDE_LISTING || '[]'), GONE = JSON.parse(process.env.PROBE_GONE || '[]');\n"
  + "  global.fetch = async (url, init) => {\n"
  + "    const u = String(url), body = String((init && init.body) || '');\n"
  + "    if (/FindOrCreateLeaderboard/.test(u) && /(?:^|&)createifnotfound=0(?:&|$)/.test(body)) {\n"
  + "      const nm = decodeURIComponent((/(?:^|&)name=([^&]*)/.exec(body) || [])[1] || '');\n"
  + "      if (GONE.indexOf(nm) >= 0) { await f0(url, init); const t = JSON.stringify({ result: { result: 2 } }); return { ok: true, status: 200, text: async () => t }; }\n"
  + "    }\n"
  + "    const r = await f0(url, init);\n"
  + "    if (!/GetLeaderboardsForGame/.test(u) || !(HIDE.length || GONE.length)) return r;\n"
  + "    const j = JSON.parse(await r.text()); j.response.leaderboards = j.response.leaderboards.filter((b) => HIDE.indexOf(b.name) < 0 && GONE.indexOf(b.name) < 0);\n"
  + "    const t = JSON.stringify(j); return { ok: r.ok, status: r.status, text: async () => t };\n"
  + "  };\n}\n";
function copyOf(src) {
  const m = PRE + src.replace(/^#!.*\n/, '').replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/__dirname/g, JSON.stringify(ROOT));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'season-prev-wobble-')), p = path.join(dir, 'validate.js');
  fs.writeFileSync(p, m);
  return { p, done: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} } };
}
const ents = (rows) => Object.keys(rows || {}).map((s) => ({ steamID: s, score: rows[s].score, details: [] }));
const POINTS = 7, S1B = 9;
const boardsOf = (recs, rows, withPrev) => H.shardBoards(recs, [{ id: 5, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] }]
  .concat(withPrev === false ? [] : [{ id: POINTS, name: 'points', entries: ents(rows.points) }])
  .concat([{ id: S1B, name: 'points_s1', entries: ents(rows.s1) }, { id: 8, name: 'cp_bank', entries: [] }]));
function match(mt, hash, ros) {
  const sc = ros.map((_, i) => 6000 - 1000 * i);
  const S = ros.map((s, seat) => ({ sid: s, d: H.rec(0xB2, mt, hash, seat, 0, false, ros, sc) }));
  const R = ros.map((s, seat) => ({ sid: s, d: H.rec(0xB1, mt, hash, seat, seat + 1, seat === 0, ros, sc) }));
  return { S, all: S.concat(R) };
}
const G = H.SID(7961), Sv = H.SID(7962), GM = H.SID(7963), N = H.SID(7964);
const files = { SKILL_FILE: { [v.pid(N)]: { mu: 17.25, sigma: 2 }, [v.pid(GM)]: { mu: 25, sigma: 3 } } };
const plog = (sid) => v.pid(String(sid)).slice(0, 8);
const seedOf = (out, sid) => { const m = new RegExp('seed [^\\n]*' + plog(sid) + ' first settle this season, (soft-reset from|display) (-?[0-9]+) -> pts (-?[0-9]+)').exec(out); return m ? (m[1] === 'display' ? 'display' : 'reset') + ' ' + m[2] + ' ' + m[3] : null; };
const ROWS = { points: { [G]: { score: 2500 }, [Sv]: { score: 1999 }, [GM]: { score: 8500 } }, s1: {} };
function scene(script, env) {
  const m = match(2, 0x7961, [G, Sv, GM, N]);
  const e = Object.assign({}, S1, env);
  const r1 = H.runCron(boardsOf(m.S, ROWS), files, e, script, 'season-prev-wobble');
  const r2 = r1.code === 0 ? H.runCron(boardsOf(m.all, ROWS), H.advance(r1.state, 5 * MIN), e, script, 'season-prev-wobble') : r1;
  return { r1, r2, seeds: [G, Sv, GM].map((s) => seedOf(r2.out, s)), s1Posts: H.postsOf(r2, S1B, GM).length + H.postsOf(r2, S1B, G).length + H.postsOf(r2, S1B, Sv).length };
}
const WANT = J(['reset 2500 1940', 'reset 1999 540', 'reset 8500 5940']);

console.log('=== last season\'s board missing from the listing at the first settle of season 1 (DEEP-seasonturn) ===');
const cp = copyOf(fs.readFileSync(H.VALIDATE, 'utf8'));
try {
  const a = scene(cp.p, {});
  T('[1] control (listing complete): 2500 -> 1940, 1999 -> 540, 8500 -> 5940', a.r2.code === 0 && J(a.seeds) === WANT, J(a.seeds) + ' ' + a.r2.out.slice(-500));
  const b = scene(cp.p, { PROBE_HIDE_LISTING: J(['points']) });
  T('[2] listing without last season\'s board (still there): found by name, the same soft-reset', b.r2.code === 0 && J(b.seeds) === WANT
    && /season 1: points not in the board listing, found by name/.test(b.r2.out) && /season 1: points -> points_s1 \(soft-reset source points\)/.test(b.r2.out), J(b.seeds) + ' ' + b.r2.out.slice(-500));
  T('[2] the same seeds written on points_s1 as with the listing complete', b.s1Posts === a.s1Posts && a.s1Posts === 3, J([a.s1Posts, b.s1Posts]));
  const finds = (r) => r.posts.filter((p) => /FindOrCreateLeaderboard/.test(p.url) && /(?:^|&)name=points(?:&|$)/.test(p.body));
  T('[4] the lookup is find-only (createifnotfound=0), once a run', finds(b.r1).length === 1 && finds(b.r2).length === 1 && finds(b.r2).every((p) => /(?:^|&)createifnotfound=0(?:&|$)/.test(p.body)),
    J(finds(b.r2).map((p) => p.body.replace(/key=[^&]*&?/, ''))));
  T('[4] with the listing complete there is no lookup', finds(a.r1).length === 0 && finds(a.r2).length === 0);
  const c = scene(cp.p, { PROBE_GONE: J(['points']), STRICT_BOARDS: '1' });
  const firstErr = (/::error::[^\n]*/.exec(c.r1.out) || [''])[0];
  T('[3] last season\'s board gone, STRICT_BOARDS=1: the run fails at that lookup, nothing seeded', c.r1.code === 1 && /previous-season points board points absent/.test(firstErr)
    && c.seeds.every((x) => x == null) && H.postsOf(c.r1, S1B, GM).length === 0, firstErr + ' ' + J(c.seeds));
} finally { cp.done(); }

// ---- [M] mutation ----
{
  const src = fs.readFileSync(H.VALIDATE, 'utf8');
  const a = '  if (!PT_MODE && seasonId >= 1 && !prevLpId) {', b = '  if (false && !PT_MODE && seasonId >= 1 && !prevLpId) {';
  if (src.indexOf(a) < 0) T('[M] mutation anchor present', false, a);
  else {
    const mu = copyOf(src.split(a).join(b));
    try {
      const r = scene(mu.p, { PROBE_HIDE_LISTING: J(['points']) });
      T('[M] the lookup by name taken out -> [2] seeds from the rating (grandmaster 8500 not reset to 5940) -- caught', J(r.seeds) !== WANT && r.seeds[2] && /^display /.test(r.seeds[2]), J(r.seeds));
    } finally { mu.done(); }
  }
}

console.log(failN ? ('season-prev-board-wobble: ' + failN + ' FAIL') : 'season-prev-board-wobble: all ok');
process.exit(failN ? 1 : 0);
