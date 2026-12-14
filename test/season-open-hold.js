'use strict';
// O1152 (the coordinator 2026-12-04): the opening hold -- the repository secret SEASON_OPEN_HOLD keeps the job in the closed
// season's break past the scheduled opening (validate.js seasonOpenHoldFor / SEASON_OPEN_HELD), so the turn's evening needs no code
// push when the job stalled through the break or the final was not said by the duty list's checkpoint. Built-in table: the founding
// season (0) closes 2026-12-31 12:00 Beijing, season 1 opens 20:00.
//   [1] pure: seasonOpenHoldFor -- off: none; on, season 1 not yet run: hold 1 (a warning naming the schedule); on, season 1 already
//       opened in this job (st.chk[0]): none (a warning: a season never goes back); on before the opening: none
//   [2] the readings under a hold of season 1 at 20:05: seasonAt 0, seasonPhaseAt the break with the opening behind it (id 0, open
//       false, nextId 1, nextOpen 20:00); a ranked key first seen at 20:10 after a run that ended in the break is post-close (quick);
//       a table passed in is not held; the hold lifted: season 1
//   [3] the real job at 20:05 with SEASON_OPEN_HOLD=1 (the final said): the pulse says season 0, closed, next season 1 at 20:00; no
//       season-1 points board resolved, no opening check kept, the warning on the log; the same run without the variable opens season 1
//   [4] our own accounts (SEASON_GRANT_EXCLUDE): left out of the rewards and the ranks (the next player takes the top-100 bit), the log
//       names a count, never an id
//   [M] mutations: the hold ignored in seasonAt -> [2] / [3] red; a hold after the opening honoured -> [1] red; the exclusion
//       dropped -> [4] red
// Usage: node test/season-open-hold.js
const fs = require('fs'), os = require('os'), path = require('path');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB.concat(['SEASON_STATE_FILE', 'GRANT_FLOOR_FILE', 'RULES_CFG_FILE'])) delete process.env[k];
process.env.RULES_CFG_FILE = require('path').join(require('os').tmpdir(), 'no-rules-cfg-' + process.pid, 'rules-cfg.json');   // O1247: never the live remote numbers (data; tools/run-tests.js)
process.env.STATE_SALT = 's';
const v = require(H.VALIDATE);
const PP = require(path.join(H.ROOT, 'points-plan.js'));

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const J = JSON.stringify;
const BJ = (s) => Date.parse('2026-12-31T' + s + '+08:00');

// ---- [1] / [2] pure ----
function pureCases(V) {
  const e = [];
  const a = V.seasonOpenHoldFor({}, BJ('20:05:00'), false), b = V.seasonOpenHoldFor({}, BJ('20:05:00'), true);
  const c = V.seasonOpenHoldFor({ chk: { 0: 1 } }, BJ('20:05:00'), true), d = V.seasonOpenHoldFor({}, BJ('15:00:00'), true);
  if (a.held != null || a.warn) e.push('off: ' + J(a));
  if (b.held !== 1 || !/season 1 opening HELD by SEASON_OPEN_HOLD \(scheduled 2026-12-31T12:00:00\.000Z\)/.test(b.warn || '')) e.push('on: ' + J(b));
  if (c.held != null || !/already opened/.test(c.warn || '')) e.push('after the opening: ' + J(c));
  if (d.held != null || d.warn) e.push('before the opening: ' + J(d));
  return e;
}
function readCases(V) {
  const e = [];
  try {
    V.setSeasonOpenHeld(1);
    const p = V.seasonPhaseAt(BJ('20:05:00'));
    if (V.seasonAt(BJ('20:05:00')) !== 0 || J(p) !== J({ id: 0, open: false, close: BJ('12:00:00'), nextId: 1, nextOpen: BJ('20:00:00') })) e.push('held readings: ' + V.seasonAt(BJ('20:05:00')) + ' ' + J(p));
    if (!V.postCloseNote({ pv: BJ('20:00:00'), t0: BJ('20:10:00') })) e.push('a key first seen at 20:10 (held) is not post-close');
    const rows = V.SEASONS.map((s) => Object.assign({}, s));
    if (V.seasonAt(BJ('20:05:00'), rows) !== 1) e.push('a table passed in was held');
  } finally { V.setSeasonOpenHeld(null); }
  if (V.seasonAt(BJ('20:05:00')) !== 1 || V.postCloseNote({ pv: BJ('20:00:00'), t0: BJ('20:10:00') })) e.push('lifted: ' + V.seasonAt(BJ('20:05:00')));
  return e;
}
{ const e = pureCases(v); T('[1] seasonOpenHoldFor: off none; on (season 1 not yet run) hold 1; after the opening none (warned); before the opening none', !e.length, J(e)); }
{ const e = readCases(v); T('[2] held: season 0\'s break with the opening behind it, a ranked key of 20:10 post-close, a table passed in not held; lifted: season 1', !e.length, J(e)); }

// ---- [3] the real job ----
const OPS = H.SID(9501), PULSE = 62, POINTS = 7, GRANT = 70;
const boards = (pts) => H.shardBoards([], [{ id: 5, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] },
  { id: POINTS, name: 'points', entries: (pts || []).map(([s, sc]) => ({ steamID: s, score: sc })) }, { id: 9, name: 'points_s1', entries: [] }, { id: 8, name: 'cp_bank', entries: [] },
  { id: 63, name: 'endless_rating_all', entries: [] }, { id: GRANT, name: 'grant_box', entries: [] },
  { id: 61, name: 'version_gate', entries: [{ steamID: OPS, score: 1 }] }, { id: PULSE, name: 'cron_pulse', entries: [{ steamID: OPS, score: 1 }] }]);
const envAt = (t, extra) => Object.assign({ SEASON_NOW: new Date(BJ(t)).toISOString(), RULES_CFG_FILE: path.join(os.tmpdir(), 'season-open-hold-no-cfg.json') }, extra || {});
const pulseTail = (r) => { const w = H.postsOf(r, PULSE, OPS); const d = w.length ? w[w.length - 1].details : null; const i = d ? d.indexOf(0x5EA5) : -1; return i < 0 ? null : d.slice(i); };
const SAID = { fin: { 0: 1 }, rep: { 0: 1 }, g: { 0: { first: 1 } } };
function jobCases(script) {
  const e = [];
  const h = H.runCron(boards(), { SEASON_STATE_FILE: SAID }, envAt('20:05:00', { SEASON_OPEN_HOLD: '1' }), script || null, 'season-open-hold');
  const t = pulseTail(h), st = h.state.SEASON_STATE_FILE || {};
  if (h.code !== 0 || !t || t[2] !== 0 || t[3] !== 0 || t[5] !== 1 || t[6] !== Math.floor(BJ('20:00:00') / 60000)) e.push('held pulse: ' + J(t) + ' ' + h.out.slice(-400));
  if (/season 1: points/.test(h.out) || (st.chk && st.chk['0'] != null) || !/!!! season 1 opening HELD by SEASON_OPEN_HOLD/.test(h.out)) e.push('held run: ' + J(st) + ' ' + h.out.slice(-400));
  const o = H.runCron(boards(), { SEASON_STATE_FILE: SAID }, envAt('20:05:00'), script || null, 'season-open-hold');
  const t2 = pulseTail(o);
  if (o.code !== 0 || !t2 || t2[2] !== 1 || t2[3] !== 1 || !/season 1: points -> points_s1/.test(o.out)) e.push('not held: ' + J(t2) + ' ' + o.out.slice(-400));
  return e;
}
{ const e = jobCases(); T('[3] the real job at 20:05: SEASON_OPEN_HOLD=1 keeps season 0\'s break on the pulse (next season 1 at 20:00), no season-1 board, the warning logged; without it season 1 opens', !e.length, J(e)); }

// ---- [4] our own accounts ----
const A = H.SID(9502), SELF = H.SID(9503);
function excludeCase(script) {
  // SELF holds rank 1 at 9000, A rank 2 at 2100; with SELF left out A is rank 1 (the top 100 either way here) and SELF gets nothing
  const r = H.runCron(boards([[SELF, 9000], [A, 2100]]), null, envAt('14:05:00', { SEASON_GRANT_EXCLUDE: SELF }), script || null, 'season-open-hold');
  const w = {}; for (const p of r.posts) if (/SetLeaderboardScore/.test(p.url) && new RegExp('leaderboardid=' + GRANT + '(&|$)').test(p.body)) w[/steamid=([0-9]+)/.exec(p.body)[1]] = H.postDetails(p.body);
  const okk = r.code === 0 && !w[SELF] && w[A] && ((w[A][2] | 0) & (1 << 9)) && /season grants: 1 rows of our own accounts left out/.test(r.out) && r.out.indexOf(SELF) < 0;
  return okk ? [] : ['exclude: ' + J(w) + ' ' + r.out.slice(-400)];
}
{ const e = excludeCase(); T('[4] SEASON_GRANT_EXCLUDE: our own account gets no bit and takes no rank, the log names a count (never the id)', !e.length, J(e)); }

// ---- [M] mutations ----
{
  const ROOT = H.ROOT.replace(/\\/g, '/');
  const caught = (label, good, badS, red) => {
    let m = fs.readFileSync(H.VALIDATE, 'utf8');
    if (m.indexOf(good) < 0) { bad('[M] ' + label + ': mutation anchor missing'); return; }
    m = m.split(good).join(badS).replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/__dirname/g, JSON.stringify(ROOT));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'season-open-hold-mut-')), p = path.join(dir, 'validate.js');
    fs.writeFileSync(p, m);
    try { delete require.cache[p]; T('[M] ' + label, red(p)); } catch (e) { bad('[M] ' + label + ': ' + e.message); } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} }
  };
  const mod = (p) => { delete require.cache[p]; return require(p); };
  caught('the hold ignored in seasonAt -> [2] and [3] red', 'if (nowMs >= s.start && !seasonHeld(t, s)) id = s.id;', 'if (nowMs >= s.start) id = s.id;', (p) => readCases(mod(p)).length > 0 && jobCases(p).length > 0);
  caught('a hold after the opening honoured -> [1] red', "  if (st && st.chk && st.chk[String(S - 1)] != null) return { held: null, warn:", "  if (false) return { held: null, warn:", (p) => pureCases(mod(p)).length > 0);
  caught('the exclusion dropped -> [4] red', 'if (SEASON_GRANT_EXCLUDE.has(rows[i].sid)) rows.splice(i, 1);', '', (p) => excludeCase(p).length > 0);
}

console.log(failN ? ('season-open-hold: ' + failN + ' FAIL') : 'season-open-hold: all ok');
process.exit(failN ? 1 : 0);
