'use strict';
// O1152 H3 piece B (2026-12-03): the pulse's final is LATCHED, and a season that opens without its predecessor ever said final is a
// loud warning (validate.js loadSeasonState header; the coordinator 2026-12-03 20:0x).
//   [1] pure seasonFinalReport on the built-in table (close 2026-12-31 12:00 Beijing, season 1 at 20:00): open -> 0; the break
//       before the standings are final -> 0 (nothing kept); final -> 1, the minute kept twice (fin, rep); a later run whose reading is
//       not final -> still 1 (latched); the rewards' hold (on, not done) keeps the report at 0 while it holds, its first final
//       kept; done -> 1, and a later round to write (a late settle moved a tier) does not take it back; still not done at the
//       close + 6 h -> 1 anyway; the rewards off (on false) -> the plain reading; season 1
//       open -> 0 (a new season, nothing latched for it)
//   [2] pure seasonOpenCheck: the first run of season 1 with season 0 said final -> no warning, checked once; without -> the warning;
//       a second run -> nothing (once); season 0 and the break -> nothing
//   [3] the real job (stubbed Steam): a break run at 14:05 Beijing with nothing begun before the close unsettled -> the pulse's
//       season part says final 1, season-state.json keeps fin / rep of season 0; the first run of season 1 (20:05) with that state
//       -> no warning; with an empty state -> the '!!! season 1 opened but season 0 was never said final' warning
//   [M] mutations: the latch removed -> [1] red; the opening warning removed -> [2] / [3] red
// Usage: node test/season-final-latch.js
const fs = require('fs'), os = require('os'), path = require('path');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB.concat(['SEASON_STATE_FILE', 'RULES_CFG_FILE'])) delete process.env[k];
process.env.RULES_CFG_FILE = require('path').join(require('os').tmpdir(), 'no-rules-cfg-' + process.pid, 'rules-cfg.json');   // O1247: never the live remote numbers (data; tools/run-tests.js)
process.env.STATE_SALT = 's';
const v = require(H.VALIDATE);

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const J = JSON.stringify;
const BJ = (s) => Date.parse('2026-12-31T' + s + '+08:00');
const MIN = 60000;

// ---- [1] pure seasonFinalReport ----
function latchCases(V) {
  const e = [];
  const st = {}, R = (t, f, hold) => V.seasonFinalReport(st, BJ(t), f, hold || null);
  const a = R('11:00:00', true), b = R('13:00:00', false);
  if (a.final || b.final || st.fin && st.fin['0'] != null) e.push('open / the break before final: ' + J([a, b, st]));
  const c = R('14:05:00', true);
  if (!c.final || !st.rep || st.rep['0'] == null || st.fin['0'] !== st.rep['0']) e.push('final -> 1, fin = rep: ' + J([c, st]));
  const d = R('15:00:00', false);
  if (!d.final) e.push('latched: a later reading not final -> still 1: ' + J(d));
  const s2 = {}, R2 = (t, f, hold) => V.seasonFinalReport(s2, BJ(t), f, hold);
  const h1 = R2('14:05:00', true, { on: true, done: false });
  if (h1.final || !s2.fin || s2.fin['0'] == null || (s2.rep && s2.rep['0'] != null)) e.push('the rewards hold: 0, fin kept, no rep: ' + J([h1, s2]));
  const h2 = R2('15:30:00', true, { on: true, done: true });
  if (!h2.final || s2.rep['0'] == null) e.push('the hold done -> 1: ' + J([h2, s2]));
  const h2b = R2('16:00:00', true, { on: true, done: false });   // a late settle moved a tier: the rewards have a round to write again
  if (!h2b.final) e.push('latched over the rewards: once 1, a new round to write does not take it back: ' + J(h2b));
  const s3 = {}, h3 = V.seasonFinalReport(s3, BJ('17:59:00'), true, { on: true, done: false }), h4 = V.seasonFinalReport(s3, BJ('18:00:00'), true, { on: true, done: false });
  if (h3.final || !h4.final) e.push('the cap: 17:59 held, 18:00 (the close + 6 h) final anyway: ' + J([h3, h4]));
  const s4 = {}, off = V.seasonFinalReport(s4, BJ('14:05:00'), true, { on: false, done: false });
  if (!off.final) e.push('the rewards off -> the plain reading: ' + J(off));
  const o1 = V.seasonFinalReport(st, BJ('20:05:00'), true, null);
  if (o1.final) e.push('season 1 open -> 0: ' + J(o1));
  return e;
}
{
  const e = latchCases(v);
  T('[1] seasonFinalReport: open / the break before final 0; final 1 (fin = rep kept); latched; the rewards\' hold, its end and the 6 h cap; off = the plain reading; the next season 0',
    !e.length, J(e));
}

// ---- [2] pure seasonOpenCheck ----
function openCases(V) {
  const e = [];
  const said = { rep: { 0: 1 } }, a = V.seasonOpenCheck(said, BJ('20:05:00')), a2 = V.seasonOpenCheck(said, BJ('20:10:00'));
  if (a.warn || !a.changed || !said.chk || said.chk['0'] == null || a2.changed || a2.warn) e.push('said final: no warning, checked once: ' + J([a, a2, said]));
  const none = {}, b = V.seasonOpenCheck(none, BJ('20:05:00')), b2 = V.seasonOpenCheck(none, BJ('20:10:00'));
  if (!b.warn || !/season 1 opened but season 0 was never said final/.test(b.warn) || b2.warn) e.push('never said final: the warning, once: ' + J([b, b2]));
  const c = V.seasonOpenCheck({}, BJ('11:00:00')), d = V.seasonOpenCheck({}, BJ('15:00:00'));
  if (c.warn || c.changed || d.warn || d.changed) e.push('season 0 / the break: nothing: ' + J([c, d]));
  return e;
}
{
  const e = openCases(v);
  T('[2] seasonOpenCheck: season 0 said final -> no warning (checked once); never said -> the warning, once; season 0 / the break -> nothing', !e.length, J(e));
}

// ---- [3] the real job ----
const OPS = H.SID(9301), PULSE = 62;
const boards = () => H.shardBoards([], [{ id: 5, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] }, { id: 7, name: 'points', entries: [] },
  { id: 8, name: 'cp_bank', entries: [] }, { id: 61, name: 'version_gate', entries: [{ steamID: OPS, score: 1 }] }, { id: PULSE, name: 'cron_pulse', entries: [{ steamID: OPS, score: 1 }] }]);
const envAt = (t) => ({ SEASON_NOW: new Date(BJ(t)).toISOString(), RULES_CFG_FILE: path.join(os.tmpdir(), 'season-final-latch-no-cfg.json') });
const pulseTail = (r) => { const w = H.postsOf(r, PULSE, OPS); const d = w.length ? w[w.length - 1].details : null; const i = d ? d.indexOf(0x5EA5) : -1; return i < 0 ? null : d.slice(i); };
function jobCases(script) {
  const e = [];
  const brk = H.runCron(boards(), null, envAt('14:05:00'), script || null, 'season-final-latch');
  const tail = pulseTail(brk), st = brk.state.SEASON_STATE_FILE || {};
  if (brk.code !== 0 || !tail || tail[8] !== 1 || tail[2] !== 0 || tail[3] !== 0 || !st.rep || st.rep['0'] == null) e.push('break 14:05: ' + J([brk.code, tail, st]) + ' ' + brk.out.slice(-500));
  const op = H.runCron(boards(), { SEASON_STATE_FILE: st }, envAt('20:05:00'), script || null, 'season-final-latch');
  if (op.code !== 0 || /never said final/.test(op.out) || !(op.state.SEASON_STATE_FILE || {}).chk) e.push('20:05 after a final break: ' + J([op.code, op.state.SEASON_STATE_FILE]) + ' ' + op.out.slice(-400));
  const cold = H.runCron(boards(), null, envAt('20:05:00'), script || null, 'season-final-latch');
  if (cold.code !== 0 || !/!!! season 1 opened but season 0 was never said final on the pulse/.test(cold.out)) e.push('20:05 cold: ' + J(cold.code) + ' ' + cold.out.slice(-400));
  return e;
}
{
  const e = jobCases(null);
  T('[3] the real job: the break run at 14:05 says final 1 on the pulse and keeps it in season-state.json; the first run of season 1 checks it (no warning); a cold first run warns',
    !e.length, J(e));
}

// ---- [M] mutations ----
{
  const ROOT = H.ROOT.replace(/\\/g, '/');
  const mutant = (good, badS) => {
    let m = fs.readFileSync(H.VALIDATE, 'utf8');
    if (m.indexOf(good) < 0) throw new Error('mutation anchor missing: ' + good.slice(0, 80));
    m = m.split(good).join(badS).replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/__dirname/g, JSON.stringify(ROOT));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'season-final-latch-mut-')), p = path.join(dir, 'validate.js');
    fs.writeFileSync(p, m);
    return { p, done: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} } };
  };
  const caught = (label, good, badS, red) => {
    let mu = null;
    try { mu = mutant(good, badS); T('[M] ' + label, red(mu.p)); } catch (e) { bad('[M] ' + label + ': ' + e.message); } finally { if (mu) mu.done(); }
  };
  const mod = (p) => { delete require.cache[p]; return require(p); };
  caught('the latch removed -> [1] red', 'if (st.rep[k] != null) return { final: true, changed: false };', '', (p) => latchCases(mod(p)).length > 0);
  caught('the opening warning removed -> [2] and [3] red', "  return { warn: st.rep[k] != null ? null : ('season ' + p.id", "  return { warn: true ? null : ('season ' + p.id",
    (p) => openCases(mod(p)).length > 0 && jobCases(p).length > 0);
}

console.log(failN ? ('season-final-latch: ' + failN + ' FAIL') : 'season-final-latch: all ok');
process.exit(failN ? 1 : 0);
