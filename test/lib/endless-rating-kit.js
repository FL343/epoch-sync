'use strict';
// test/lib/endless-rating-kit.js -- what test/endless-rating.js and test/endless-rating-2.js share: the env both were written
// under (scrubbed, the instant give-up rule, the salt) with validate.js / attest.js / points-plan.js loaded under it, the
// assertions and their count, the short names for a state, the end-to-end harness (the REAL validate.js main() against an offline
// board stub) and the loader of validate.js copies with edits (mutantOf / redBy). Moved here unchanged on 2026-12-15, when the one
// file was cut in two: it took 333-428 s on the GitHub runners, the reconcile's own test step has 420 s for everything. Require it
// before anything that loads validate.js (it sets the env first). Not a test file itself (run-tests takes test/*.js only).
const { spawnSync } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const SCRUB = ['PT_MODE', 'STRICT_BOARDS', 'APPLY_MMR', 'ALLOW_TEST', 'DEMO_APPID', 'RANKED_LB', 'LP_LB', 'XP_LB', 'STARTS_MATURITY_MS', 'CONFESS_PRUNE_MS',
  'SEEDCAP_ENFORCE', 'SEEDCAP_REJECT', 'GITHUB_STEP_SUMMARY', 'LEDGER_SHARDS', 'PT_SHARD_COUNT', 'ABSENT_GRACE_MS', 'READ_RETRY_MS', 'SANITY_MIN_START_AGE_MS', 'BOT_PACE_FRAC',
  'SHARD_STRICT_BODY', 'SEASON_NOW', 'ENDLESS_LB', 'ENDLESS_LB_TRIO', 'ENDLESS_LB_QUAD', 'COMP_CHAIN_WAIT_MS', 'ENDLESS_PACE_FRAC', 'CP_LB', 'TRUST_LB', 'REPORT_LB',
  'ENDLESS_COMP_LB_DUO', 'ENDLESS_COMP_LB_TRIO', 'ENDLESS_COMP_LB_QUAD', 'ENDLESS_RATING_LB', 'ENDLESS_RATING_LB_SOLO', 'ENDLESS_RATING_LB_DUO', 'ENDLESS_RATING_LB_TRIO', 'ENDLESS_RATING_LB_QUAD',
  'ENDLESS_TIERCUT_LB', 'TIERCUT_CARRIER_SID', 'ELP_IDLE_MS', 'COUCH_DUO'];
for (const k of SCRUB) delete process.env[k];
// Q433 (2): a newer run now gives an unfinished run up only after RATING.GIVEUP_MS (2 h) with neither a segment of it nor the newer
// run new. The worlds below were written for the instant rule (a newer run settles the older one in the same pass); a grace of 0 is
// that rule exactly (elpGiveUpDue is true at once; test/elp-newer-grace.js [5] checks the two agree on random histories), so this file
// keeps reading them so, and the grace itself is tested in test/elp-newer-grace.js. The child runs below inherit it.
process.env.ELP_GIVEUP_MS = '0';
process.env.STATE_SALT = 's';   // same salt as the child runs below, so v.pid() addresses their state rows
const v = require(path.join(__dirname, '..', '..', 'validate.js'));
const attest = require(path.join(__dirname, '..', '..', 'attest.js'));
const PP = require(path.join(__dirname, '..', '..', 'points-plan.js'));

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const eq = (label, got, exp) => { const a = JSON.stringify(got), b = JSON.stringify(exp); if (a === b) ok(label + ' = ' + a); else bad(label + ' = ' + a + ' (EXPECT ' + b + ')'); };

const R = v.RATING, ELP = PP.ELP, F = attest.SEG_FINAL, SUS = attest.SEG_SUSPENDED;
const SOLO = ELP.PRIOR.solo;
const SID = (n) => '7656119800' + String(n).padStart(7, '0');
const P = (sid) => v.pid(sid);
const H = (st, p, fam, s) => st.hist[v.ratingHistKey(p, fam == null ? 'solo' : fam, s == null ? 0 : s)];   // a family entry (the runs)
const C = (st, p, s) => st.hist[v.elpAllKey(p, s == null ? 0 : s)];   // O825: the points entry (lp / placed / n / ring / seedRun)
const DAY = 86400000;
// a player's runs (depths, all final), first seen one minute apart from t0, run ids 100.., run seeds 500..
function played(st, p, depths, t0, fam, s) { depths.forEach((d, i) => v.ratingHistUpsert(st, p, fam || 'solo', s || 0, 100 + i, d, t0 + i * 60000, F, 500 + i)); }
const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'validate.js'), 'utf8');

// ---- e2e harness (test/team-comp-ghost-xp.js shape: offline stateless board stub, every *_FILE redirected into a temp cwd) ----
const VALIDATE = path.join(__dirname, '..', '..', 'validate.js');
const FILE_VARS = Array.from(new Set(Array.from(SRC.matchAll(/process\.env\.([A-Z0-9_]+_FILE)\b/g), m => m[1])));
const STUB = [
  "const fs = require('fs');",
  "const FX = JSON.parse(fs.readFileSync(process.env.STUB_FIXTURE, 'utf8'));",
  'const byId = {}; for (const b of FX.boards) byId[String(b.id)] = b;',
  'let nextId = 90000;',
  'const resp = (o, st) => { const t = JSON.stringify(o); return { ok: (st || 200) < 400, status: st || 200, text: async () => t }; };',
  'global.fetch = async (url, init) => {',
  '  const u = String(url);',
  "  if (init && init.method === 'POST') {",
  "    fs.appendFileSync(process.env.STUB_LOG, JSON.stringify({ url: u, body: String(init.body || '') }) + '\\n');",
  '    if (/FindOrCreateLeaderboard/.test(u)) { const nm = /name=([^&]+)/.exec(String(init.body || \'\')); const have = nm ? FX.boards.find(b => b.name === decodeURIComponent(nm[1])) : null; const id = have ? have.id : nextId++; return resp({ result: { result: 1, leaderboard: { leaderBoardID: id, leaderboardid: id } } }); }',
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
const hexLE = (arr) => arr.map(n => { const b = ((n | 0) >>> 0).toString(16).padStart(8, '0'); return b.slice(6, 8) + b.slice(4, 6) + b.slice(2, 4) + b.slice(0, 2); }).join('');
function runCron(boards, files, env, validatePath) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'endless-rating-'));
  try {
    const stub = path.join(dir, 'stub.js'); fs.writeFileSync(stub, STUB);
    const fxPath = path.join(dir, 'fx.json');
    fs.writeFileSync(fxPath, JSON.stringify({ boards: boards.map(b => ({ id: b.id, name: b.name, entries: (b.entries || []).map(e => ({ steamID: e.steamID, score: e.score | 0, detailData: hexLE(e.details || []) })) })) }));
    const logPath = path.join(dir, 'post.log'); fs.writeFileSync(logPath, '');
    const stateEnv = {};
    for (const k of FILE_VARS) stateEnv[k] = path.join(dir, k.toLowerCase() + '.json');
    for (const k of Object.keys(files || {})) fs.writeFileSync(stateEnv[k], JSON.stringify(files[k]));
    const base = Object.assign({}, process.env);
    for (const k of SCRUB) delete base[k];
    const e = Object.assign(base, {
      STEAM_PUBLISHER_KEY: 'k', APPID: '1', LB_PREFIX: 'shard_', RANKED_LB: 'rating', LP_LB: 'points', XP_LB: 'progress', STATE_SALT: 's',
      SEASON_NOW: '2026-10-01T12:00:00Z',   // pre-season (season 0): rating boards are the base names; day 20261001
      STUB_FIXTURE: fxPath, STUB_LOG: logPath, CONCURRENCY: '1', STRICT_BOARDS: '0', READ_RETRY_MS: '0',
    }, stateEnv, env || {});
    const sumPath = path.join(dir, 'summary.md');
    if (e.GITHUB_STEP_SUMMARY === 'auto') e.GITHUB_STEP_SUMMARY = sumPath;   // [14]: the run summary, read back below
    const r = spawnSync(process.execPath, ['-r', stub, validatePath || VALIDATE], { env: e, encoding: 'utf8', cwd: dir, timeout: 120000 });
    const posts = fs.readFileSync(logPath, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
    const state = {};
    for (const k of FILE_VARS) { try { state[k] = JSON.parse(fs.readFileSync(stateEnv[k], 'utf8')); } catch (err) {} }
    let summary = ''; try { summary = fs.readFileSync(sumPath, 'utf8'); } catch (err) {}
    return { code: r.status, out: (r.stdout || '') + (r.stderr || ''), posts, state, summary };
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (err) {} }
}
// stored instants move back instead of waiting (pacing / maturity)
function advance(state, ms) {
  const files = JSON.parse(JSON.stringify(state));
  const st = files.STARTS_FILE || {};
  for (const k of Object.keys(st)) { if (st[k] && st[k].t0) st[k].t0 -= ms; if (st[k] && st[k].absentAt) st[k].absentAt -= ms; }
  const sg = files.SIGNALS_FILE;
  if (sg && sg.players) for (const k of Object.keys(sg.players)) if (sg.players[k].bz) sg.players[k].bz -= ms;
  const so = files.SOLO_FILE;
  if (so && so.wait) for (const k of Object.keys(so.wait)) if (so.wait[k] && so.wait[k].t0) so.wait[k].t0 -= ms;
  return files;
}
const BOARD = { progress: 5, cp: 8, compDuo: 16, compTrio: 13, compQuad: 17, rSolo: 30, rDuo: 31, rTrio: 32, rQuad: 33, rAll: 34, tiercut: 41, vgate: 40 };
const CARRIER = SID(777);
function world(rows, extraRating, tiercutRows) {
  const boards = [];
  for (let i = 0; i < 50; i++) boards.push({ id: 1000 + i, name: 'shard_' + i, entries: [] });
  const used = {};
  for (const r of (rows || [])) { used[r.sid] = used[r.sid] || 0; boards[used[r.sid]++].entries.push({ steamID: r.sid, score: 1, details: r.d }); }
  boards.push({ id: BOARD.progress, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] }, { id: 7, name: 'points', entries: [] },
    { id: BOARD.cp, name: 'cp_bank', entries: [SID(1), SID(2)].map(s => ({ steamID: s, score: 1000 })) },
    { id: 9, name: 'trust_tier', entries: [] }, { id: 10, name: 'report_box', entries: [] },
    { id: 15, name: 'endless_board', entries: [] }, { id: 11, name: 'endless_board_trio', entries: [] }, { id: 12, name: 'endless_board_quad', entries: [] },
    { id: BOARD.compDuo, name: 'endless_comp_duo', entries: [] }, { id: BOARD.compTrio, name: 'endless_comp_trio', entries: [] }, { id: BOARD.compQuad, name: 'endless_comp_quad', entries: [] },
    { id: BOARD.rAll, name: 'endless_rating_all', entries: (extraRating && extraRating.all) || [] },
    { id: BOARD.rSolo, name: 'endless_rating_solo', entries: (extraRating && extraRating.solo) || [] }, { id: BOARD.rDuo, name: 'endless_rating_duo', entries: [] },
    { id: BOARD.rTrio, name: 'endless_rating_trio', entries: [] }, { id: BOARD.rQuad, name: 'endless_rating_quad', entries: [] },
    { id: BOARD.tiercut, name: 'endless_tiercut', entries: tiercutRows || [] },
    { id: BOARD.vgate, name: 'version_gate', entries: [{ steamID: CARRIER, score: 2026100101 }] });
  return boards;
}
const postsTo = (r, boardId, kind) => r.posts.filter(x => new RegExp(kind || 'SetLeaderboardScore').test(x.url) && new RegExp('leaderboardid=' + boardId + '(&|$)').test(x.body));
const field = (w, name) => { const m = new RegExp('(?:^|&)' + name + '=([^&]*)').exec(w.body); return m ? decodeURIComponent(m[1]) : null; };
const detailsOf = (w) => { const m = /details=((?:%[0-9a-f]{2})+)/.exec(w.body); if (!m) return []; const bytes = m[1].split('%').filter(Boolean).map(h => parseInt(h, 16)); const out = []; for (let i = 0; i + 4 <= bytes.length; i += 4) out.push(bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16) | (bytes[i + 3] << 24)); return out; };

// a copy of validate.js with edits, loaded in-process (the loader of [10]) -- or its path, to run as the entry module ([14])
function mutantOf(pairs, asPath) {
  const ROOT = path.join(__dirname, '..', '..').replace(/\\/g, '/');
  let m = SRC;
  for (const [good, badS] of pairs) { if (m.indexOf(good) < 0) throw new Error('mutation anchor missing: ' + good.slice(0, 90)); m = m.split(good).join(badS); }
  m = m.replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/__dirname/g, JSON.stringify(ROOT));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'endless-rating-o825-'));
  const p = path.join(dir, 'validate.js'); fs.writeFileSync(p, m);
  if (asPath) return { path: p, done: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} } };
  try { delete require.cache[p]; return require(p); } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} }
}
const redBy = (label, pairs, holds) => { let red = false; try { red = !holds(mutantOf(pairs)); } catch (e) { red = /anchor missing/.test(e.message) ? (bad(label + ': ' + e.message), false) : true; } return red; };
const LN = ELP.PRIOR, MIN = 60000;
const canon = (o) => JSON.stringify(o, (k, x) => (x && typeof x === 'object' && !Array.isArray(x)) ? Object.keys(x).sort().reduce((r, kk) => { r[kk] = x[kk]; return r; }, {}) : x);
// a player placed by five solo runs at depth 10 (ids 100.., seeds 500..), settled
function soloPlaced(m, p, t0, st) { st = st || { hist: {} }; [10, 10, 10, 10, 10].forEach((d, i) => m.ratingHistUpsert(st, p, 'solo', 0, 100 + i, d, t0 + i * MIN, F, 500 + i)); m.elpSettleAll(st, 0, t0 + DAY); return st; }

// the last line of a file: exit 1 when anything failed
function done(name) { if (failN) { console.log('FAIL (' + name + ') ' + failN); process.exit(1); } else console.log('ALL PASS (' + name + ')'); }

module.exports = { v, attest, PP, bad, T, eq, R, ELP, F, SUS, SOLO, SID, P, H, C, DAY, played, SRC, runCron, advance, BOARD,
  CARRIER, world, postsTo, field, detailsOf, mutantOf, redBy, LN, MIN, canon, soloPlaced, done };
