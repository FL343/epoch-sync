'use strict';
// test/lib/settle-stub.js -- the offline board stub of the end-to-end tests, shared by the O480 tests (test/receipt-ring.js,
// test/cron-pulse.js, test/pending-writes.js). Same harness as test/group-decay-points.js: the REAL validate.js main() runs in
// a child process against a fetch stub (boards from a fixture, every POST logged), state isolated structurally (every *_FILE
// var of validate.js redirected into a temp dir, cwd = that dir). Not a test file itself (run-tests takes test/*.js only).
// Extras over the copies in older tests: STUB_FAIL_POST = { boardName: httpStatus } fails every write to that board (the
// pending-writes tests), and a POST to a board created on the fly is answered with a fresh id the listing does not show.
const { spawnSync } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');

const ROOT = path.join(__dirname, '..', '..');
const VALIDATE = path.join(ROOT, 'validate.js');
const SRC = fs.readFileSync(VALIDATE, 'utf8');
const FILE_VARS = Array.from(new Set(Array.from(SRC.matchAll(/process\.env\.([A-Z0-9_]+_FILE)\b/g), (m) => m[1])));
// 2026-12-05 incident: every variable the reconcile job's RUN step sets (validate.yml `- name: run` env block) is scrubbed as
//   well. A fallback layer (GitLab epoch-ops) ran this suite with its CI variables in the env; SUPPORTER_DLC_APPID /
//   CLASSIC_APPID (read by supporters.js / classic.js, not by validate.js itself) switched lanes on in the child, and
//   test/guest-short-requeue.js / test/pass-xp.js went red there while the primary (whose test step has none of them) stayed
//   green - the fallback could not settle for three days. Read from the workflow, so a variable added there is scrubbed too.
function runStepVars(yaml) {
  const L = String(yaml).split(/\r?\n/), out = [];
  let i = L.findIndex((l) => /^\s*-\s+name:\s*run\s*$/.test(l));
  if (i < 0) return out;
  for (i++; i < L.length && !/^\s*-\s+name:/.test(L[i]); i++) if (/^\s+env:\s*$/.test(L[i])) break;
  if (!/^\s+env:\s*$/.test(L[i] || '')) return out;
  const ind = L[i].match(/^\s*/)[0].length;
  for (i++; i < L.length; i++) {
    if (!L[i].trim() || /^\s*#/.test(L[i])) continue;
    if (L[i].match(/^\s*/)[0].length <= ind) break;
    const m = /^\s*([A-Z0-9_]+):/.exec(L[i]); if (m) out.push(m[1]);
  }
  return out;
}
const RUN_STEP_VARS = runStepVars(fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'validate.yml'), 'utf8'));
const SCRUB_LISTED = ['PT_MODE', 'STRICT_BOARDS', 'APPLY_MMR', 'ALLOW_TEST', 'DEMO_APPID', 'RANKED_LB', 'LP_LB', 'XP_LB', 'STARTS_MATURITY_MS', 'CONFESS_PRUNE_MS', 'SEASON_TABLE', 'RUSH_MIN_GATE',
  'SEEDCAP_ENFORCE', 'SEEDCAP_REJECT', 'GITHUB_STEP_SUMMARY', 'LEDGER_SHARDS', 'PT_SHARD_COUNT', 'ABSENT_GRACE_MS', 'READ_RETRY_MS', 'SANITY_MIN_START_AGE_MS',
  'SHARD_STRICT_BODY', 'CUP_STRICT_BODY', 'CP_LB', 'TRUST_LB', 'REPORT_LB', 'START_CONFIRM_MS', 'SIG_PAIR_WINDOW_MS', 'RS_THRESHOLD', 'RS_UPSET_BONUS', 'RS_STRONG_UPSET_LOSS',
  'RS_SOLO_VS_TRIO', 'RS_TRIO_WIN', 'LEAVER_LP_PENALTY', 'CRON_PULSE_LB', 'TIERCUT_CARRIER_SID', 'LEAVER_XP_RECORD_ONLY_UNTIL', 'LEAVER_LP_EASY', 'LEAVER_LP_EASY_UNTIL', 'LEAVER_EASE', 'LP_LAST_HOLD_MS', 'MSIG_BOTS', 'MSIG_PAIR',
  'PASS_XP', 'PASS_XP_LB', 'PASS_APPID', 'PASS_DAY_CAP_XP', 'PASS_CLAIM_LB', 'PASS_WRITES_PER_RUN', 'PASS_PROMOTE_PER_RUN', 'PASS_WRITE_BUDGET_S', 'PASS_STOP_AT_S',   // O1014
  'ROW_LAST_HOLD_MS', 'ROW_MISS_READ', 'GIVEBACK_PER_RUN', 'SEASON_GRANTS', 'SEASON_GRANTS_PER_RUN', 'SEASON_GRANT_EXCLUDE', 'SEASON_OPEN_HOLD', 'SEASON_DECAY', 'DECAY_MIN_GATE', 'GITHUB_ACTIONS',   // O1220; O1152 H3; O1152 H3 + the opening hold
  'EVT_PASS', 'EVT_OFF', 'EVT_TUNE', 'EVT_ROWS_PER_RUN', 'EVT_STOP_AT_S', 'EVT_WRITE_BUDGET_S', 'EVT_BOX_LB', 'EVT_CFG_LB',   // O1115
  'EB_LAST_HOLD_MS', 'CUP_SETTLE_LAG_MS', 'SAVE_PRUNE_READS', 'SAVE_PRUNE_STOP_MS'];   // O1224
const SCRUB = Array.from(new Set(SCRUB_LISTED.concat(RUN_STEP_VARS)));
// the env of the validate.js child: this process's env minus SCRUB, the stub's fixed values on top, then the run's own
//   (exported for test/settle-stub-env.js: a polluted parent env must not reach the child)
function childEnv(fixed, stateEnv, env, parent) {
  const base = Object.assign({}, parent || process.env);
  for (const k of SCRUB) delete base[k];
  return Object.assign(base, fixed, stateEnv, env || {});
}
const STUB = [
  "const fs = require('fs');",
  "const FX = JSON.parse(fs.readFileSync(process.env.STUB_FIXTURE, 'utf8'));",
  "const FAIL = JSON.parse(process.env.STUB_FAIL || '{}');",
  "const MALFORMED = JSON.parse(process.env.STUB_MALFORMED || '{}');",   // { boardName: true } = a read of that board answers HTTP 200 without leaderboardEntryInformation
  "const FAIL_POST = JSON.parse(process.env.STUB_FAIL_POST || '{}');",
  "const POST_RC = JSON.parse(process.env.STUB_POST_RC || '{}');",   // O1014: { boardName: result code } answered to every write to that board (27 = no longer owns the app)
  "const OWN = JSON.parse(process.env.STUB_OWN || '{}');",           // O1014: { sid: true | ISO time } = CheckAppOwnership owns (bought, kept, his own) since that time (true: the moment asked); absent = does not
  "const STALE = JSON.parse(process.env.STUB_STALE || '{}');",   // O1324: { boardName: entries } = the old copy Steam answers a read of that board with, unless its address is new (cb=)
  "const THROW = JSON.parse(process.env.STUB_THROW || '[]').map((x) => new RegExp(x));",   // O1014 review: a request whose url + ' ' + body matches one of these throws (a network error)
  "const EXIT_ON = JSON.parse(process.env.STUB_EXIT_ON || '[]').map((x) => new RegExp(x));",   // O1014 review: a POST matching one of these lands (logged), then the process dies at once (a run cut by the step's limit)
  'const madeName = {};',
  'const byId = {}; for (const b of FX.boards) byId[String(b.id)] = b;',
  'let nextId = 90000;',
  'const resp = (o, st) => { const t = JSON.stringify(o); return { ok: (st || 200) < 400, status: st || 200, text: async () => t }; };',
  'global.fetch = async (url, init) => {',
  '  const u = String(url);',
  "  if (THROW.some((re) => re.test(u + ' ' + String((init && init.body) || '')))) throw new Error('injected network error');",
  "  if (init && init.method === 'POST') {",
  "    const body = String(init.body || '');",
  "    fs.appendFileSync(process.env.STUB_LOG, JSON.stringify({ url: u, body }) + '\\n');",
  "    if (EXIT_ON.some((re) => re.test(u + ' ' + body))) process.exit(0);",
  '    if (/FindOrCreateLeaderboard/.test(u)) {',
  "      const nm = decodeURIComponent((/(?:^|&)name=([^&]*)/.exec(body) || [])[1] || '');",
  '      const had = FX.boards.find((b) => b.name === nm);',
  '      const id = had ? had.id : nextId++;',
  '      if (!had) madeName[id] = nm;',
  '      return resp({ result: { result: 1, leaderboard: { leaderBoardID: id, leaderboardid: id } } });',
  '    }',
  '    const lid = (/leaderboardid=([0-9]+)/.exec(body) || [])[1];',
  '    const b = lid ? byId[lid] : null;',
  "    if (b && FAIL_POST[b.name]) return resp({ error: 'injected' }, FAIL_POST[b.name]);",
  '    const nmP = b ? b.name : (lid ? madeName[lid] : null);',
  '    if (nmP && POST_RC[nmP] != null) return resp({ result: { result: POST_RC[nmP] } });',
  '    return resp({ result: { result: 1 } });',
  '  }',
  "  if (/CheckAppOwnership/.test(u)) { const sid = (/steamid=([0-9]+)/.exec(u) || [])[1]; return resp({ appownership: OWN[sid] ? { ownsapp: true, permanent: true, timestamp: (typeof OWN[sid] === 'string' ? OWN[sid] : new Date().toISOString()), ownersteamid: sid, sitelicense: false, usercanceled: false } : { ownsapp: false, permanent: false, ownersteamid: '0' } }); }",
  '  if (/GetLeaderboardsForGame/.test(u)) return resp({ response: { leaderboards: FX.boards.map(b => ({ id: b.id, name: b.name, entries: b.entries.length })) } });',
  '  if (/GetLeaderboardEntries/.test(u)) {',
  '    const b = byId[/leaderboardid=([0-9]+)/.exec(u)[1]];',
  "    if (b && FAIL[b.name]) return resp({ error: 'injected' }, FAIL[b.name]);",
  '    if (b && MALFORMED[b.name]) return resp({});',
  '    let ents = b ? ((STALE[b.name] && !/[&?]cb=/.test(u)) ? STALE[b.name] : b.entries) : [];',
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
// the details a POST carried (percent-encoded int32 LE bytes, see validate.js pctBytes), or null
function postDetails(body) {
  const m = /(?:^|&)details=((?:%[0-9a-f]{2})+)/i.exec(String(body));
  if (!m) return null;
  const bytes = m[1].split('%').filter(Boolean).map((h) => parseInt(h, 16));
  const out = [];
  for (let i = 0; i + 4 <= bytes.length; i += 4) out.push(Buffer.from(bytes.slice(i, i + 4)).readInt32LE(0));
  return out;
}

// boards: [{ id, name, entries: [{ steamID, score, details: int[] }] }]; files: { <FILE var>: content } carried state
function runCron(boards, files, env, script, tag) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), (tag || 'settle-stub') + '-'));
  try {
    const stub = path.join(dir, 'stub.js'); fs.writeFileSync(stub, STUB);
    const fxPath = path.join(dir, 'fx.json');
    fs.writeFileSync(fxPath, JSON.stringify({ boards: boards.map((b) => ({ id: b.id, name: b.name, entries: (b.entries || []).map((e) => ({ steamID: e.steamID, score: e.score | 0, detailData: hexLE(e.details || []) })) })) }));
    const logPath = path.join(dir, 'post.log'); fs.writeFileSync(logPath, '');
    const sumPath = path.join(dir, 'summary.md'); fs.writeFileSync(sumPath, '');
    const stateEnv = {};
    for (const k of FILE_VARS) stateEnv[k] = path.join(dir, k.toLowerCase() + '.json');
    for (const k of Object.keys(files || {})) if (stateEnv[k]) fs.writeFileSync(stateEnv[k], JSON.stringify(files[k]));
    const e = childEnv({
      STEAM_PUBLISHER_KEY: 'k', APPID: '1', LB_PREFIX: 'shard_', RANKED_LB: 'rating', LP_LB: 'points', XP_LB: 'progress', STATE_SALT: 's',
      GITHUB_ACTIONS: 'true',   // the main chain, as the live job (validate.js MAIN_CHAIN); a recovery layer: a test sets it to ''
      STUB_FIXTURE: fxPath, STUB_LOG: logPath, GITHUB_STEP_SUMMARY: sumPath, CONCURRENCY: '1', STRICT_BOARDS: '0', READ_RETRY_MS: '0',
      SEASON_NOW: '2026-10-01T00:00:00Z',   // preseason: points on the base board (a season start would move them to points_s<N>)
    }, stateEnv, env);
    const r = spawnSync(process.execPath, ['-r', stub, script || VALIDATE], { env: e, encoding: 'utf8', cwd: dir, timeout: 120000 });
    const posts = fs.readFileSync(logPath, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    const state = {};
    const raw = {};
    for (const k of FILE_VARS) { try { raw[k] = fs.readFileSync(stateEnv[k], 'utf8'); state[k] = JSON.parse(raw[k]); } catch (err) {} }
    if (state.PENDING_WRITES_FILE) { const V807 = require(path.join(__dirname, '..', '..', 'validate.js')); state.PENDING_WRITES_FILE = V807.pwMapNames(state.PENDING_WRITES_FILE, V807.pwOpenName, e.STATE_SALT); }   // O807: board names are sealed on disk
    return { code: r.status, out: (r.stdout || '') + (r.stderr || ''), posts, state, raw, summary: fs.readFileSync(sumPath, 'utf8') };
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (err) {} }
}
// carry a run's state into the next run as if `ms` of wall time had passed (see test/group-decay-points.js advance)
function advance(state, ms) {
  const files = JSON.parse(JSON.stringify(state));
  const st = files.STARTS_FILE || {};
  for (const k of Object.keys(st)) {
    if (st[k] && st[k].bw) st[k].bw -= ms;   // Q408: when a lone bot record first waited for its signing key
    if (st[k] && st[k].t0) st[k].t0 -= ms;
    if (st[k] && st[k].absentAt) st[k].absentAt -= ms;
    if (st[k] && st[k].pl) st[k].pl -= ms;   // Q316: when a lone friends'-room claim was first seen
    if (st[k] && st[k].el) st[k].el -= ms;   // Q406: when a lone endless co-op claim was first seen
    if (st[k] && st[k].kt) st[k].kt -= ms;   // Q373: when a held group's results were first kept
    if (k.charAt(0) === '~' && st[k] && st[k].r) st[k].r -= ms;
  }
  const sg = files.SIGNALS_FILE;
  if (sg && sg.players) for (const k of Object.keys(sg.players)) if (sg.players[k].bz) sg.players[k].bz -= ms;
  if (sg && sg.flagged) for (const k of Object.keys(sg.flagged)) sg.flagged[k] -= ms;
  if (sg && sg.stall) { sg.stall.from -= ms; sg.stall.at -= ms; }   // O348 (5) (knife 5.5b-1): the cron-stall marker
  if (sg && sg.t2rh) for (const k of Object.keys(sg.t2rh)) sg.t2rh[k] -= ms;   // Q435: when a team key's early-refusal hold began
  const ps = files.PASS_XP_FILE;   // O1014: the friends' pass stamps (first match, last match end, a row's failures, its 27)
  if (ps) for (const k of Object.keys(ps)) for (const f of ['fc', 'pe', 'ra', 'rb', 'g']) if (ps[k] && Number(ps[k][f]) > 0) ps[k][f] -= ms;
  const gr = files.GROUPS_FILE;
  if (gr) for (const k of Object.keys(gr)) if (gr[k] && gr[k].at) gr[k].at -= ms;
  const cf = files.CONFESSIONS_FILE;
  if (cf) for (const k of Object.keys(cf)) {
    if (cf[k] && cf[k].t0) cf[k].t0 -= ms;
    if (cf[k] && cf[k].ql && cf[k].ql.t) cf[k].ql.t -= ms;   // W113: the quit-lone settle's stamp (the match's start)
  }
  const so = files.SOLO_FILE;   // O1242 F3: the cup honor deletes of this week (not deleted again while a read lags)
  if (so && so.cup && so.cup.hw && so.cup.hw.del) for (const k of Object.keys(so.cup.hw.del)) so.cup.hw.del[k] -= ms;
  const pw = files.PENDING_WRITES_FILE;   // O480 points-row backlog: queued receipts [mh, change, set, clear, t], a failed write's w.t / wp.t,
  if (pw) for (const k of Object.keys(pw)) {   //   the last write's l.t (O481)
    if (pw[k] && Array.isArray(pw[k].rc)) for (const x of pw[k].rc) if (Array.isArray(x)) x[4] -= ms;
    if (pw[k] && pw[k].w && pw[k].w.t) pw[k].w.t -= ms;
    if (pw[k] && pw[k].wp && pw[k].wp.t) pw[k].wp.t -= ms;   // Q341: last season's write that failed
    if (pw[k] && pw[k].l && pw[k].l.t) pw[k].l.t -= ms;
    for (const f of ['xl', 'cl']) if (pw[k] && pw[k][f] && pw[k][f].t) pw[k][f].t -= ms;   // O1220: the last XP / CP write
    if (pw[k] && pw[k].el && typeof pw[k].el === 'object') for (const b of Object.keys(pw[k].el)) if (pw[k].el[b] && pw[k].el[b].t) pw[k].el[b].t -= ms;   // O1224: the last endless bests, per board
  }
  return files;
}
const setPosts = (r, boardId) => r.posts.filter((p) => /SetLeaderboardScore/.test(p.url) && new RegExp('leaderboardid=' + boardId + '(&|$)').test(p.body));
const postsOf = (r, boardId, sid) => setPosts(r, boardId).filter((p) => new RegExp('steamid=' + sid + '(&|$)').test(p.body))
  .map((p) => ({ score: Number(/score=(-?[0-9]+)/.exec(p.body)[1]), details: postDetails(p.body) }));

const SID = (n) => '7656119800' + String(n).padStart(7, '0');
const sidPair = (sid) => { const b = BigInt(sid); return [Number(b & 0xFFFFFFFFn) | 0, Number((b >> 32n) & 0xFFFFFFFFn) | 0]; };
// record (result-reporter wire form): magic, ver, mt, hash, seed, seat, rank, (progress<<1)|win, pc, dur, scores, disp, roster
function rec(magic, mt, hash, seat, rank, win, ros, sc, disp) {
  const zero = magic !== 0xB1, pc = ros.length;   // a start (0xB2) carries zeroed results
  const d = [magic, 3, mt, hash | 0, 1234, seat, zero ? 0 : rank, zero ? 0 : ((6 << 1) | (win ? 1 : 0)), pc, zero ? 0 : 720];
  for (let i = 0; i < pc; i++) d.push(zero ? 0 : (sc[i] | 0));
  d.push(disp | 0);
  for (const s of ros) { const p = sidPair(s); d.push(p[0], p[1]); }
  return d;
}
const keyOf = (d) => d[3] + '_' + d[4] + '_' + d[2];
// 50 record shards (one record per account per shard, in order) + the given boards
function shardBoards(recs, extra) {
  const b = [];
  for (let i = 0; i < 50; i++) b.push({ id: 1000 + i, name: 'shard_' + i, entries: [] });
  const used = {};
  for (const r of recs) { used[r.sid] = used[r.sid] || 0; b[used[r.sid]++].entries.push({ steamID: r.sid, score: 1, details: r.d }); }
  return b.concat(extra || []);
}

// ---- O1128: a run's state files with its own wall-clock stamps read as one (the tests that run a later control: the same
//   main() twice, the second on a clock shifted 70 s on, and compare the two states but for the stamps) ----
// Every number within 3 days of now in ms, seconds or unix minutes, and every whole number within 3 days of today's UTC day
//   number (Math.floor(ms / 86400000): SIGNALS_FILE day.d, XP_FILE lastWinDay). The day numbers were missed until 11-30: two
//   runs 70 s apart differ in them only when they fall on the two sides of 00:00 UTC, so test/gap-shadow.js [7] went red when
//   it started in the minute before UTC midnight, on main as well (cloud mail M1227). The ms / second / minute stamps always
//   differ 70 s apart, so a stamp of those kinds a mask misses is red on every run; a day stamp is red only near midnight --
//   test/gap-shadow.js [7] pins one pair of runs on the two sides of midnight so a missed day stamp is red on every run too.
//   NOW0 is when this file was loaded (= when the test began): a test that runs longer than a day is not one of these.
const DAY = 86400000, CLOCK_SPAN = 3 * DAY, NOW0 = Date.now();
const stampOf = (x, now0) => (Math.abs(x - now0) < CLOCK_SPAN ? 'Tms' : Math.abs(x - now0 / 1000) < CLOCK_SPAN / 1000 ? 'Ts'
  : Math.abs(x - now0 / 60000) < CLOCK_SPAN / 60000 ? 'Tmin' : (Number.isInteger(x) && Math.abs(x - now0 / DAY) < CLOCK_SPAN / DAY) ? 'Tday' : x);
function unclock(x, now0) {
  const n = now0 === undefined ? NOW0 : now0;
  const u = (y) => (typeof y === 'number' ? stampOf(y, n) : Array.isArray(y) ? y.map(u) : (y && typeof y === 'object') ? Object.fromEntries(Object.entries(y).map(([k, z]) => [k, u(z)])) : y);
  return u(x);
}
// runCron's `raw` (file var -> the file's text) as one string, files in name order, each read through unclock (a file that is
//   not JSON as it is)
const rawUnclocked = (raw, now0) => JSON.stringify(Object.fromEntries(Object.keys(raw).sort().map((f) => { let o; try { o = unclock(JSON.parse(raw[f]), now0); } catch (e) { o = raw[f]; } return [f, o]; })));
// the env of a run on a clock `sec` seconds on from this process's own (on top of any shift the nightly clock run already put
//   on this process: tools/time-bomb.js runs the suite at +3 / +14 / +35 days); sec may be negative
const clockEnv = (sec) => ({ FAKE_CLOCK_DAYS: String((Number(process.env.FAKE_CLOCK_DAYS) || 0) + sec / 86400), NODE_OPTIONS: '--require "' + ROOT.replace(/\\/g, '/') + '/tools/fake-clock.js"' });
// seconds from this process's now to the next 00:00 UTC
const toMidnightSec = () => { const n = Date.now(); return ((Math.floor(n / DAY) + 1) * DAY - n) / 1000; };
// the tests' mutations of the clock reading: a copy of this file with `good` replaced by `bad`, loaded from a temp dir (done()
//   removes it). A missing anchor throws, so the caller's check is a FAIL then, not a red.
function stubMutant(good, bad) {
  const src = fs.readFileSync(__filename, 'utf8');
  if (src.indexOf(good) < 0) throw new Error('mutation anchor missing in settle-stub.js: ' + good.slice(0, 80));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'settle-stub-mut-'));
  const p = path.join(dir, 'settle-stub.js');
  fs.writeFileSync(p, src.split(good).join(bad).replace(new RegExp('__dir' + 'name', 'g'), JSON.stringify(__dirname)).replace(new RegExp('__file' + 'name', 'g'), JSON.stringify(__filename)));
  try { return { mod: require(p), done: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} } }; }
  catch (e) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e2) {} throw e; }
}

module.exports = { ROOT, VALIDATE, SRC, FILE_VARS, SCRUB, SCRUB_LISTED, RUN_STEP_VARS, runStepVars, childEnv, runCron, advance, setPosts, postsOf, postDetails, hexLE, SID, sidPair, rec, keyOf, shardBoards,
  NOW0, stampOf, unclock, rawUnclocked, clockEnv, toMidnightSec, stubMutant };
