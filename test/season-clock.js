'use strict';
// O1152 (companion KNIFE_O1152_SEASON_PLAN sections 3.1 / 3.11 / 4.1): the season clock with a close, and its part on the pulse row.
//   Every SEASONS row is one season turn: start = season id opens, prevClose = season id - 1 closes; between the two the season
//   before is closed (the break) and its id stays. The job writes its reading last on the main pulse row (seasonPulseTail), and a
//   client of the season package follows it over its own table.
//   [1] the built-in table is usable and reads season 0, open, no close (nothing scheduled yet)
//   [2] seasonPhaseAt on a scheduled table, at each instant and 1 ms either side: the close, the break, the next opening
//   [3] seasonTableOk refuses: ids out of order, a close after its own opening, a half-scheduled row, a season that closes
//       before it opens, a scheduled row after an unscheduled one
//   [4] seasonPulseTail: the numbers, unix minutes, the multiplier held to 1000..2000; the tag over every rules-cfg number
//   [5] the decoders of the builds before O1152 (this repo's points-plan.js pulseOf, the one the live packages carry) read the
//       minute, the rules version and the rules-cfg of a row with the season part exactly as without it; an unusable cfg the same
//   [6] the real main(): a sandbox run with SEASON_TABLE in the break writes the drill's reading on cron_pulse_test; so does a run
//       on a synthetic clock (SEASON_NOW: the tests, the replay tool); the live job (neither) ignores SEASON_TABLE (warns, the
//       built-in table stays); an unusable SEASON_TABLE warns, the built-in table stays
//   [8] the standings final (seasonFinalAt; the tail's 9th number): in the break, 2 h after the close, with no ranked versus key
//       first seen before the close + 1 h still unsettled; a quick key, a key seen before the look-back or after the grace does
//       not hold it; at the 4 h cap it is final anyway; open = never; the real main(): an unsettled ranked note in the break holds it
//       (0, the log names the key), a settled one does not (1)
//   [9] the drill settings never reach the live job: no .github/workflows file names SEASON_NOW / SEASON_TABLE (the scan proven on a
//       synthetic one); a run with either prints "!!! season clock overridden" (read or ignored), a run with neither nothing
//   [7] mutations: the break not read / the tail's tag a per-mille-sized number / SEASON_TABLE read by the live job / a season
//       that closes before it opens / the part dropped / the final not waiting for the unsettled keys / the cap -> red
const fs = require('fs');
const os = require('os');
const path = require('path');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB) delete process.env[k];
delete process.env.SEASON_TABLE;
process.env.STATE_SALT = 's';
const V = require(path.join(H.ROOT, 'validate.js'));
const PP = require(path.join(H.ROOT, 'points-plan.js'));

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const J = JSON.stringify;
const U = V.SEASON_UNSCHEDULED, MIN = 60000;
const iso = (ms) => new Date(ms).toISOString();

console.log('=== the season clock with a close (O1152) ===');
// ---- [1] the built-in table ----
{
  const p = V.seasonPhaseAt(Date.parse('2026-12-02T06:00:00Z'));
  T('[1] the built-in table is usable (ids from 1, every row with a prevClose)', V.seasonTableOk(V.SEASONS) && V.SEASONS.every((r) => Number.isFinite(r.prevClose)), J(V.SEASONS));
  T('[1] ... and reads season 0, open, no close, no next season (no season scheduled)', J(p) === J({ id: 0, open: true, close: null, nextId: 0, nextOpen: null }), J(p));
}
// ---- [2] a scheduled table (the plan's dates) ----
const C1 = Date.parse('2026-12-31T04:00:00Z'), O1 = Date.parse('2026-12-31T12:00:00Z'), C2 = Date.parse('2027-02-02T04:00:00Z'), O2 = Date.parse('2027-02-02T12:00:00Z');
const TAB = [{ id: 1, start: O1, prevClose: C1 }, { id: 2, start: O2, prevClose: C2 }, { id: 3, start: U, prevClose: U }];
{
  const at = (t) => V.seasonPhaseAt(t, TAB);
  T('[2] the plan\'s table is usable', V.seasonTableOk(TAB));
  const want = [
    [C1 - 1, { id: 0, open: true, close: C1, nextId: 1, nextOpen: O1 }],
    [C1, { id: 0, open: false, close: C1, nextId: 1, nextOpen: O1 }],
    [C1 + 1, { id: 0, open: false, close: C1, nextId: 1, nextOpen: O1 }],
    [O1 - 1, { id: 0, open: false, close: C1, nextId: 1, nextOpen: O1 }],
    [O1, { id: 1, open: true, close: C2, nextId: 2, nextOpen: O2 }],
    [O1 + 1, { id: 1, open: true, close: C2, nextId: 2, nextOpen: O2 }],
    [C2 - 1, { id: 1, open: true, close: C2, nextId: 2, nextOpen: O2 }],
    [C2, { id: 1, open: false, close: C2, nextId: 2, nextOpen: O2 }],
    [O2 - 1, { id: 1, open: false, close: C2, nextId: 2, nextOpen: O2 }],
    [O2, { id: 2, open: true, close: null, nextId: 0, nextOpen: null }],
    [Date.parse('2098-12-31T23:59:59Z'), { id: 2, open: true, close: null, nextId: 0, nextOpen: null }],
  ];
  const miss = want.filter(([t, w]) => J(at(t)) !== J(w)).map(([t, w]) => iso(t) + ' ' + J(at(t)) + ' want ' + J(w));
  T('[2] seasonPhaseAt at each close / opening and 1 ms either side: the break from the close on (the id stays), the next season from its opening on; season 2 has no close (season 3 not scheduled)', !miss.length, miss.join(' | '));
  T('[2] seasonAt reads the same id as before O1152 (the opening only: the break keeps the season before)', V.seasonAt(C1 + 1, TAB) === 0 && V.seasonAt(O1, TAB) === 1 && V.seasonAt(C2, TAB) === 1 && V.seasonAt(O2, TAB) === 2);
}
// ---- [3] tables refused ----
{
  const bads = {
    'ids out of order': [{ id: 2, start: O1, prevClose: C1 }],
    'a close after its own opening': [{ id: 1, start: C1, prevClose: O1 }],
    'a half-scheduled row (the close only)': [{ id: 1, start: U, prevClose: C1 }],
    'a half-scheduled row (the opening only)': [{ id: 1, start: O1, prevClose: U }],
    'a season that closes before it opens': [{ id: 1, start: O1, prevClose: C1 }, { id: 2, start: O1 + MIN, prevClose: O1 }],
    'a scheduled row after an unscheduled one': [{ id: 1, start: U, prevClose: U }, { id: 2, start: O2, prevClose: C2 }],
    'an empty table': [],
    'a non-number instant': [{ id: 1, start: NaN, prevClose: C1 }],
  };
  const wrong = Object.keys(bads).filter((k) => V.seasonTableOk(bads[k]));
  T('[3] seasonTableOk refuses: ' + Object.keys(bads).join(' / '), !wrong.length, wrong.join(', '));
  T('[3] ... and takes a close equal to its own opening (no break) and a closing season with no next row', V.seasonTableOk([{ id: 1, start: O1, prevClose: O1 }]) && V.seasonTableOk([{ id: 1, start: O1, prevClose: C1 }]));
}
// ---- [4] the tail ----
{
  const t = V.seasonPulseTail(C1 + 30 * MIN, 2000, TAB);
  T('[4] seasonPulseTail in the break: [0x5EA5, 1, season 0, closed, the close minute, season 1, its opening minute, x2]', J(t) === J([0x5EA5, 1, 0, 0, C1 / MIN, 1, O1 / MIN, 2000, 0]), J(t));
  T('[4] in season 2 (nothing after it): no close, no next', J(V.seasonPulseTail(O2, 1000, TAB)) === J([0x5EA5, 1, 2, 1, 0, 0, 0, 1000, 0]));
  T('[4] the multiplier is held to 1000..2000 (a missing one reads 1000)', V.seasonPulseTail(0, 2500, TAB)[7] === 2000 && V.seasonPulseTail(0, 500, TAB)[7] === 1000 && V.seasonPulseTail(0, undefined, TAB)[7] === 1000);
  T('[4] the tag is over every number a rules-cfg part can hold (per mille <= 1000, rev <= 127, PULSE_CFG) and over int16 nothing (an int32 row)', V.PULSE_SEASON > 1000 && V.PULSE_SEASON !== PP.PULSE_CFG && V.PULSE_SEASON < 0x7fffffff && V.PULSE_SEASON_VER === 1);
}
// ---- [5] the decoders of the live builds ----
{
  const dflt = { rev: 0, vals: { COUCH_SOLO_LOSS: 0.8, COUCH_PAIR_WIN: 0.85, COUCH_DUO_MULT: 1, COUCH_LP_MULT: 1 } };
  const moved = { rev: 9, vals: { COUCH_SOLO_LOSS: 0.5, COUCH_PAIR_WIN: 1, COUCH_DUO_MULT: 0, COUCH_LP_MULT: 0.25 } };
  const tail = V.seasonPulseTail(C1 + 30 * MIN, 2000, TAB);
  const rows = [PP.pulseDetails(), PP.pulseDetails(dflt), PP.pulseDetails(moved)];
  const same = rows.every((r) => J(PP.pulseOf(29900000, r)) === J(PP.pulseOf(29900000, r.concat(tail))));
  T('[5] this repo\'s pulseOf (the decoder of the live packages) reads every row with the season part as without it: minute, rules version, the cfg (none / defaults / moved)', same && J(PP.pulseOf(1, rows[2].concat(tail)).cfg) === J(moved), J(rows.map((r) => PP.pulseOf(1, r.concat(tail)))));
  const badCfg = [0xCC, PP.RULES_VER].concat(tail);   // the job's row while its rules-cfg file is unusable
  T('[5] a row without the cfg part (unusable file) but with the season part: no cfg, as today; the rules version read', PP.pulseOf(5, badCfg).cfg === undefined && PP.pulseOf(5, badCfg).rulesVer === PP.RULES_VER && PP.pulseOf(5, badCfg).minute === 5);
  T('[5] a full row stays under the 64 numbers of a board row', rows[2].concat(tail).length <= 64 && rows[2].concat(tail).length === 17);
}
// ---- [6] the real main() ----
const VG = { id: 61, name: 'version_gate', entries: [{ steamID: H.SID(4890), score: 1 }] };
const base = () => [{ id: 5, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] }, { id: 7, name: 'points', entries: [] }, { id: 8, name: 'cp_bank', entries: [] }, VG];
const pulseOf = (r) => { const p = r.posts.find((x) => /SetLeaderboardScore/.test(x.url) && H.postDetails(x.body) && H.postDetails(x.body)[0] === 0xCC); return p ? H.postDetails(p.body) : null; };
const tailOf = (d) => { const i = d ? d.indexOf(0x5EA5, 2) : -1; return i >= 2 ? d.slice(i) : null; };
const DRILL = J(TAB.slice(0, 2).map((r) => ({ id: r.id, start: iso(r.start), prevClose: iso(r.prevClose) })));
const run = (env, script) => H.runCron(H.shardBoards([], base()), null, env, script, 'season-clock');
{
  const sb = run({ LB_PREFIX: 'shard_test_', ALLOW_TEST: '1', SEASON_TABLE: DRILL, SEASON_NOW: iso(C1 + 30 * MIN) });
  T('[6] a sandbox run with SEASON_TABLE (in the break): cron_pulse_test carries the drill\'s reading [season 0, closed, the close, season 1 and its opening, x1]', sb.code === 0 && J(tailOf(pulseOf(sb))) === J([0x5EA5, 1, 0, 0, C1 / MIN, 1, O1 / MIN, 1000, 0])
    && /season table \(sandbox SEASON_TABLE\): 1 close 2026-12-31T04:00:00\.000Z open 2026-12-31T12:00:00\.000Z/.test(sb.out) && /cron pulse: cron_pulse_test = minute [0-9]+, rules [0-9]+[^\n]*, season 0 closed \(close 2026-12-31T04:00:00\.000Z\)/.test(sb.out), J(pulseOf(sb)) + ' / ' + sb.out.slice(-400));
  const syn = run({ SEASON_TABLE: DRILL, SEASON_NOW: iso(C1 + 30 * MIN) });
  T('[6] a run on a synthetic clock (SEASON_NOW, not a sandbox) reads SEASON_TABLE too: the drill\'s reading on cron_pulse', syn.code === 0 && J(tailOf(pulseOf(syn))) === J([0x5EA5, 1, 0, 0, C1 / MIN, 1, O1 / MIN, 1000, 0]), J(pulseOf(syn)));
  const live = run({ SEASON_TABLE: DRILL, SEASON_NOW: '' });
  T('[6] the live job (no sandbox, no SEASON_NOW) ignores SEASON_TABLE (warns): the built-in table, season 0 open, no close', live.code === 0 && J(tailOf(pulseOf(live))) === J([0x5EA5, 1, 0, 1, 0, 0, 0, 1000, 0]) && /::warning::SEASON_TABLE ignored: only a sandbox run/.test(live.out), J(pulseOf(live)));
  const junk = run({ LB_PREFIX: 'shard_test_', ALLOW_TEST: '1', SEASON_TABLE: J([{ id: 1, start: iso(C1), prevClose: iso(O1) }]), SEASON_NOW: iso(C1 + 30 * MIN) });
  T('[6] an unusable SEASON_TABLE (a close after its opening) in a sandbox run: warned, the built-in table stays', junk.code === 0 && J(tailOf(pulseOf(junk))) === J([0x5EA5, 1, 0, 1, 0, 0, 0, 1000, 0]) && /::warning::SEASON_TABLE unusable/.test(junk.out), J(pulseOf(junk)));
  const notJson = run({ LB_PREFIX: 'shard_test_', ALLOW_TEST: '1', SEASON_TABLE: '{nope', SEASON_NOW: iso(C1 + 30 * MIN) });
  T('[6] SEASON_TABLE that is not JSON: warned, the built-in table stays, the run succeeds', notJson.code === 0 && /::warning::SEASON_TABLE unusable/.test(notJson.out));
  const open1 = run({ LB_PREFIX: 'shard_test_', ALLOW_TEST: '1', SEASON_TABLE: DRILL, SEASON_NOW: iso(O1 + 5 * MIN) });
  T('[6] ... and at the opening of season 1: [season 1, open, its close, season 2 and its opening]', open1.code === 0 && J(tailOf(pulseOf(open1))) === J([0x5EA5, 1, 1, 1, C2 / MIN, 2, O2 / MIN, 1000, 0]), J(pulseOf(open1)));
}
// ---- [8] the standings final ----
const F = V.SEASON_FINAL, KR = '1234_5678_2', KQ = '1234_5679_1';   // a ranked versus key (base 2) and a quick one (base 1)
{
  const note = (t0) => ({ t0, s: [], r: 0, c: 0 });
  const fin = (now, notes, done) => V.seasonFinalAt(now, notes, (m) => (done || []).indexOf(m) >= 0, TAB);
  const at = C1 + F.AFTER_MS;
  const cases = [
    ['open (before the close)', fin(C1 - 1, {}), false],
    ['in the break, before 2 h', fin(at - 1, {}), false],
    ['in the break at 2 h, nothing waits', fin(at, {}), true],
    ['an unsettled ranked key first seen 10 min before the close', fin(at, { ['~' + KR]: note(C1 - 10 * MIN) }), false],
    ['... settled', fin(at, { ['~' + KR]: note(C1 - 10 * MIN) }, [KR]), true],
    ['... first seen 59 min after the close (the grace)', fin(at, { ['~' + KR]: note(C1 + 59 * MIN) }), false],
    ['... first seen 60 min after the close (past the grace: settles as quick)', fin(at, { ['~' + KR]: note(C1 + 60 * MIN) }), true],
    ['... first seen 91 min before the close (past the look-back)', fin(at, { ['~' + KR]: note(C1 - 91 * MIN) }), true],
    ['an unsettled quick key', fin(at, { ['~' + KQ]: note(C1 - 10 * MIN) }), true],
    ['an unsettled ranked key at the 4 h cap', fin(C1 + F.CAP_MS, { ['~' + KR]: note(C1 - 10 * MIN) }), true],
    ['next season open', fin(O1, {}), false],
  ];
  // the competitive endless runs (the chain memory's hist: [runId, depth, firstSeen, settled, d, T, lastSeen, fl, seed])
  const run = (first, last, settled) => [0xE1152, 30, first, settled ? 2 : 0, 0, 0, last, 0, 7];
  const finE = (now, hist) => V.seasonFinalAt(now, {}, () => false, TAB, hist);
  const casesE = [
    ['an unsettled competitive endless run of season 0 begun before the close, last segment after it', finE(at, { 'p|solo|0': { runs: [run(C1 - 30 * MIN, C1 + 20 * MIN, false)] } }), false],
    ['... settled', finE(at, { 'p|solo|0': { runs: [run(C1 - 30 * MIN, C1 + 20 * MIN, true)] } }), true],
    ['... a run of another season', finE(at, { 'p|solo|1': { runs: [run(C1 - 30 * MIN, C1 + 20 * MIN, false)] } }), true],
    ['... first seen past the grace', finE(at, { 'p|solo|0': { runs: [run(C1 + 61 * MIN, C1 + 70 * MIN, false)] } }), true],
    ['... last seen before the look-back (an old idle run)', finE(at, { 'p|duo|0': { runs: [run(C1 - 200 * MIN, C1 - 100 * MIN, false)] } }), true],
    ['... at the 4 h cap', finE(C1 + F.CAP_MS, { 'p|solo|0': { runs: [run(C1 - 30 * MIN, C1 + 20 * MIN, false)] } }), true],
  ];
  cases.push(...casesE);
  const wrong = cases.filter(([, r, want]) => r.final !== want).map(([n, r]) => n + ' ' + J(r));
  T('[8] seasonFinalAt: ' + cases.map((c) => c[0] + ' -> ' + c[2]).join(' / '), !wrong.length, wrong.join(' | '));
  T('[8] the tail carries it only in the break (an open season never reads final)', V.seasonPulseTail(at, 1000, TAB, true)[8] === 1 && V.seasonPulseTail(C1 - 1, 1000, TAB, true)[8] === 0 && V.seasonPulseTail(at, 1000, TAB, false)[8] === 0);
  const runF = (files, script) => H.runCron(H.shardBoards([], base()), files, { LB_PREFIX: 'shard_test_', ALLOW_TEST: '1', SEASON_TABLE: DRILL, SEASON_NOW: iso(C1 + 150 * MIN) }, script, 'season-clock');
  const held = runF({ STARTS_FILE: { ['~' + KR]: note(C1 - 10 * MIN) } }), done = runF({ STARTS_FILE: { ['~' + KR]: note(C1 - 10 * MIN) }, PROCESSED_FILE: [KR] });
  T('[8] the real main() 2.5 h after the close: an unsettled ranked key first seen before the close holds the standings (final 0, the log names it); settled, final 1',
    held.code === 0 && done.code === 0 && tailOf(pulseOf(held))[8] === 0 && /season close: 1 ranked versus match\(es\) \/ competitive endless run\(s\) begun before the close still unsettled -- standings not final yet: 1234_5678_2/.test(held.out)
    && tailOf(pulseOf(done))[8] === 1 && /, season 0 closed, final \(close /.test(done.out), J([tailOf(pulseOf(held)), tailOf(pulseOf(done))]) + ' / ' + held.out.slice(-300));
  // an unsettled competitive endless run in the chain memory the run carries (SOLO_FILE): it holds the standings too
  const heldE = runF({ SOLO_FILE: { runs: {}, wait: {}, ms: {}, held: {}, hist: { 'p0|solo|0': { best: [0, 0], runs: [run(C1 - 30 * MIN, C1 + 20 * MIN, false)], old: [], t: C1 + 20 * MIN } } } });
  T('[8] ... a competitive endless run of season 0 begun before the close, not settled, in the chain memory: final 0, the log names it (e + its id)',
    heldE.code === 0 && tailOf(pulseOf(heldE))[8] === 0 && /begun before the close still unsettled -- standings not final yet: [^\n]*\be(e1152)\b/.test(heldE.out), J(tailOf(pulseOf(heldE))) + ' / ' + heldE.out.slice(-300));
}
// ---- [9] the drill settings never reach the live job (the coordinator 12-02 14:5x): no workflow names SEASON_NOW or SEASON_TABLE, and a run
//   with either says so loudly at the top of its log ----
const wfDir = path.join(H.ROOT, '.github', 'workflows');
const wfHits = (files) => files.filter(([, text]) => /\bSEASON_(NOW|TABLE)\b/.test(text)).map(([n]) => n);
{
  const wfs = fs.readdirSync(wfDir).filter((n) => /\.ya?ml$/.test(n)).map((n) => [n, fs.readFileSync(path.join(wfDir, n), 'utf8')]);
  T('[9] no workflow of the job sets SEASON_NOW or SEASON_TABLE (' + wfs.length + ' files read)', wfs.length >= 5 && !wfHits(wfs).length, wfHits(wfs).join(', '));
  T('[9] ... the scan sees one that does (a workflow line SEASON_NOW / SEASON_TABLE)', J(wfHits([['a.yml', "env:\n  SEASON_NOW: '2026-12-31T05:00:00Z'\n"], ['b.yml', 'SEASON_TABLE: x'], ['c.yml', 'SEASON_NOWX: 1']])) === J(['a.yml', 'b.yml']));
  const loud = run({ SEASON_TABLE: DRILL, SEASON_NOW: iso(C1 + 30 * MIN) }), quiet = run({ SEASON_NOW: '' }), ign = run({ SEASON_TABLE: DRILL, SEASON_NOW: '' });
  T('[9] a run with SEASON_NOW / SEASON_TABLE prints "!!! season clock overridden" (read / ignored named); a run with neither prints nothing of it',
    /!!! season clock overridden: SEASON_NOW=2026-12-31T04:30:00\.000Z SEASON_TABLE read -- a test \/ drill \/ replay setting, never the live job/.test(loud.out)
    && /!!! season clock overridden: SEASON_TABLE ignored \(neither a sandbox run nor a synthetic clock\)/.test(ign.out) && !/season clock overridden/.test(quiet.out), (loud.out.match(/!!![^\n]*/) || [''])[0]);
}
// ---- [7] mutations ----
const ROOT = H.ROOT.replace(/\\/g, '/');
function mutant(good, badS) {
  let m = fs.readFileSync(path.join(H.ROOT, 'validate.js'), 'utf8');
  if (m.indexOf(good) < 0) throw new Error('mutation anchor missing: ' + good.slice(0, 80));
  m = m.split(good).join(badS).replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/__dirname/g, JSON.stringify(ROOT));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'season-clock-mut-'));
  const p = path.join(dir, 'validate.js'); fs.writeFileSync(p, m);
  return { path: p, mod: () => { delete require.cache[p]; return require(p); }, done: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} } };
}
const caught = (label, good, badS, redFn) => {
  let mu = null, red = false, why = '';
  try { mu = mutant(good, badS); red = !!redFn(mu); } catch (e) { why = String(e && e.message); }
  finally { if (mu) mu.done(); }
  T('[7] mutation caught: ' + label, red, why);
};
caught('the break not read (open stays 1 after the close)', 'return { id, open: !(close != null && nowMs >= close), close,', 'return { id, open: true, close,',
  (mu) => J(mu.mod().seasonPhaseAt(C1, TAB)) === J({ id: 0, open: false, close: C1, nextId: 1, nextOpen: O1 }) ? false : true);
caught('the tag a per-mille-sized number (it could stand inside the rules-cfg part)', 'const PULSE_SEASON = 0x5EA5,', 'const PULSE_SEASON = 900,',
  (mu) => !(mu.mod().PULSE_SEASON > 1000));
caught('SEASON_TABLE read by the live job too', "if (!sandboxOn() && !process.env.SEASON_NOW) { ghWarn('SEASON_TABLE ignored", "if (false) { ghWarn('SEASON_TABLE ignored",
  (mu) => { const r = run({ SEASON_TABLE: DRILL, SEASON_NOW: '' }, mu.path); return J(tailOf(pulseOf(r))) !== J([0x5EA5, 1, 0, 1, 0, 0, 0, 1000, 0]); });
caught('a season that closes before it opens taken', 'if (prev && r.start < SEASON_UNSCHEDULED && !(prev.start < r.prevClose)) return false;', '',
  (mu) => mu.mod().seasonTableOk([{ id: 1, start: O1, prevClose: C1 }, { id: 2, start: O1 + MIN, prevClose: O1 }]));
caught('the season part dropped from the pulse', '.concat(PT_MODE ? [] : seasonPulseTail(seasonNowMs(), 1000, null, sFin.final))', '',
  (mu) => { const r = run({}, mu.path); return tailOf(pulseOf(r)) === null; });
caught('the final not waiting for the unsettled keys', '    if (!settled(m)) waiting.push(m);', '',
  (mu) => mu.mod().seasonFinalAt(C1 + F.AFTER_MS, { ['~' + KR]: { t0: C1 - 10 * MIN } }, () => false, TAB).final === true);
caught('no cap (a key whose results never come holds the standings for good)', 'return { final: !waiting.length || nowMs >= p.close + SEASON_FINAL.CAP_MS, waiting };', 'return { final: !waiting.length, waiting };',
  (mu) => mu.mod().seasonFinalAt(C1 + F.CAP_MS, { ['~' + KR]: { t0: C1 - 10 * MIN } }, () => false, TAB).final === false);
caught('the final not waiting for the competitive endless runs', "if (Number(r[2]) < p.close + SEASON_FINAL.GRACE_MS && Number(r[6]) >= p.close - SEASON_FINAL.LOOK_MS) waiting.push('e' + ((r[0] >>> 0).toString(16)));", '',
  (mu) => mu.mod().seasonFinalAt(C1 + F.AFTER_MS, {}, () => false, TAB, { 'p|solo|0': { runs: [[1, 30, C1 - 30 * MIN, 0, 0, 0, C1 + 20 * MIN, 0, 7]] } }).final === true);
caught('the endless runs read from the chain memory nowhere (the pulse passes none)', '(() => { try { return loadSolo().hist || {}; } catch (e) { return {}; } })()', '{}',
  (mu) => { const r = H.runCron(H.shardBoards([], base()), { SOLO_FILE: { runs: {}, wait: {}, ms: {}, held: {}, hist: { 'p0|solo|0': { best: [0, 0], runs: [[0xE1152, 30, C1 - 30 * MIN, 0, 0, 0, C1 + 20 * MIN, 0, 7]], old: [], t: C1 + 20 * MIN } } } }, { LB_PREFIX: 'shard_test_', ALLOW_TEST: '1', SEASON_TABLE: DRILL, SEASON_NOW: iso(C1 + 150 * MIN) }, mu.path, 'season-clock'); return tailOf(pulseOf(r))[8] === 1; });

console.log(failN ? ('season-clock: ' + failN + ' FAIL') : 'season-clock: all ok');
process.exit(failN ? 1 : 0);
