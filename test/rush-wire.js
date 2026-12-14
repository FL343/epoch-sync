'use strict';
// O1152 the season's closing rush in the job (validate.js rushNow / RUSH_RUN / versusLine / the plans' rush argument / the pulse /
// the shadow): over the REAL main() (offline board stub; SEASON_TABLE with SEASON_NOW = a synthetic clock on the plan's dates:
// season 0 closes 2026-12-31T04:00Z, season 1 opens 12:00Z) and a ranked FFA of three.
//   [1] control: no rules-cfg (RUSH_X 0) inside the window -> every write as with the shadow off, the pulse's rush 1000; the shadow
//       logs each line at x 2 ([rush-shadow x2: ..]) and its run line
//   [2] RUSH_X 1 inside the window (12-26): a fair table doubles every line (the plain path), the log names it [RUSH x2], the run
//       line says so, the pulse publishes 2000; no shadow (the rush is on)
//   [3] RUSH_X 1 before the window (12-20): every write the same as the control, the pulse 1000, no RUSH tag
//   [4] RUSH_X 1 in the break (12-31T06:00Z, a match begun before the close): still doubled, the pulse [season 0, closed, .., 2000]
//   [5] a mismatch: A (diamond 4500, the strong side, not catching up) is held at his control line, B and C double
//   [6] source pins: every matchPlan / reducedStakesPlan call of a settle passes the run's rush (or the shadow's), the version 8
//       endless settle passes RUSH_RUN, versusLine carries it, the O1122 shadow is off while the rush is on
//   [M] mutations of validate.js, each must turn its check red
const fs = require('fs'), os = require('os'), path = require('path');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB.concat(['CATCH_UP', 'GAP_SHADOW', 'SPRINT_SHADOW', 'RUSH_SHADOW', 'LEAVER_EASE', 'RULES_CFG_FILE'])) delete process.env[k];
process.env.RULES_CFG_FILE = require('path').join(require('os').tmpdir(), 'no-rules-cfg-' + process.pid, 'rules-cfg.json');   // O1247: never the live remote numbers (data; tools/run-tests.js)
process.env.STATE_SALT = 's';

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };
const J = JSON.stringify;
const MIN = 60000, RATING = 6, POINTS = 7;
const A = H.SID(5411), B = H.SID(5412), C = H.SID(5413);
const v = require(H.VALIDATE), PP = require(path.join(H.ROOT, 'points-plan.js'));
const XPN = (n) => ({ lastWinDay: 0, games: n, cm: { '1:0': [n, 500 * n, Math.ceil(n / 2), n] } });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rush-wire-cfg-'));
const CFG = path.join(tmp, 'rules-cfg.json');
fs.writeFileSync(CFG, J({ rev: 1, vals: { COUCH_SOLO_LOSS: 0.8, COUCH_PAIR_WIN: 0.85, COUCH_DUO_MULT: 1, COUCH_LP_MULT: 1, SPRINT_X: 0, RUSH_X: 1 } }));
const TABLE = J([{ id: 1, prevClose: '2026-12-31T04:00:00Z', start: '2026-12-31T12:00:00Z' }, { id: 2, prevClose: '2027-02-02T04:00:00Z', start: '2027-02-02T12:00:00Z' }]);
const at = (iso, cfg) => ({ SEASON_TABLE: TABLE, SEASON_NOW: iso, RULES_CFG_FILE: cfg ? CFG : path.join(tmp, 'none.json') });
// o: { lp: { A, B, C }, sk: { A, B, C } (skill entries), env, script }
function play(o) {
  const R2 = [A, B, C];
  const sc = R2.map((s, seat) => 6100 - 900 * seat);
  const S = R2.map((s, seat) => ({ sid: s, d: H.rec(0xB2, 2, 0x1152, seat, 0, false, R2, R2.map(() => 0)) }));
  const R = R2.map((s, seat) => ({ sid: s, d: H.rec(0xB1, 2, 0x1152, seat, seat + 1, seat === 0, R2, sc) }));
  const lp = Object.assign({ [A]: 2300, [B]: 2400, [C]: 2500 }, o.lp || {});
  const sk0 = { mu: 25, sigma: 2 };
  const sk = Object.assign({ A: sk0, B: sk0, C: sk0 }, o.sk || {});
  const skill = { [v.pid(A)]: sk.A, [v.pid(B)]: sk.B, [v.pid(C)]: sk.C };
  const xp = { [v.pid(A)]: XPN(40), [v.pid(B)]: XPN(40), [v.pid(C)]: XPN(40) };
  const boards = (recs) => H.shardBoards(recs, [{ id: 5, name: 'progress', entries: [] }, { id: RATING, name: 'rating', entries: [] },
    { id: POINTS, name: 'points', entries: Object.keys(lp).map((s) => ({ steamID: s, score: lp[s] })) }, { id: 8, name: 'cp_bank', entries: [] },
    { id: 61, name: 'version_gate', entries: [{ steamID: H.SID(4890), score: o.gate != null ? o.gate : v.RUSH_MIN_GATE }] }]);   // the gate at the season package (o.gate: another)
  const rs = [];
  let state = null;
  for (const [ms, recs] of [[0, S], [6 * MIN, S.concat(R)]]) {
    const r = H.runCron(boards(recs), state ? H.advance(state, ms) : { SKILL_FILE: skill, XP_FILE: xp }, o.env || {}, o.script || null, 'rush-wire');
    rs.push(r); state = r.state;
    if (r.code !== 0) break;
  }
  const m = { rs, last: rs[rs.length - 1], key: H.keyOf(S[0].d), out: rs.map((x) => x.out).join(''), lp };
  m.settled = rs.every((r) => r.code === 0) && new Set(m.last.state.PROCESSED_FILE || []).has(m.key);
  m.pts = (sid) => { const w = [].concat(...rs.map((r) => H.postsOf(r, POINTS, sid))); return w.length ? w[w.length - 1].score : null; };
  m.gain = (sid) => m.pts(sid) - lp[sid];
  m.line = (sid) => (m.out.match(new RegExp('  settle ' + m.key + ': ' + v.pid(sid).slice(0, 8) + ' [^\\n]*')) || [''])[0];
  m.pulse = () => { const p = m.last.posts.find((x) => /SetLeaderboardScore/.test(x.url) && H.postDetails(x.body) && H.postDetails(x.body)[0] === 0xCC); const d = p ? H.postDetails(p.body) : null; const i = d ? d.indexOf(0x5EA5, 2) : -1; return i >= 2 ? d.slice(i) : null; };
  m.writes = () => rs.map((r) => r.posts.filter((p) => /SetLeaderboardScore/.test(p.url) && !(H.postDetails(p.body) && H.postDetails(p.body)[0] === 0xCC)).map((p) => p.body).sort()).map((x) => J(x)).join('\n');
  return m;
}
const IN = '2026-12-26T00:00:00Z', BEFORE = '2026-12-20T00:00:00Z', BREAK = '2026-12-31T06:00:00Z';
const C1M = Date.parse('2026-12-31T04:00:00Z') / MIN, O1M = Date.parse('2026-12-31T12:00:00Z') / MIN;
const ctl = play({ env: at(IN, false) }), ctlOff = play({ env: Object.assign(at(IN, false), { RUSH_SHADOW: 'off' }) });
{
  T('[1] control (RUSH_X 0) inside the window: settles, every write the same as with the shadow off, the pulse [season 0, open, the close, season 1, x1]',
    ctl.settled && ctl.writes() === ctlOff.writes() && J(ctl.pulse()) === J([0x5EA5, 1, 0, 1, C1M, 1, O1M, 1000, 0]), J(ctl.pulse()));
  T('[1] ... the shadow logs each line at x 2 and its run line (with the other reading of the strong side); RUSH_SHADOW=off: none', [A, B, C].every((s) => / \[rush-shadow x2: [+-]\d+\]/.test(ctl.line(s)))
    && /\nrush-shadow: 3 ranked versus points line\(s\) read at x2, 0 held \(the strong side at diamond and up\), 0 held by the other reading/.test(ctl.out) && !/rush-shadow/.test(ctlOff.out) && !/\[RUSH/.test(ctl.out), ctl.line(A));
}
const on = play({ env: at(IN, true) });
{
  T('[2] RUSH_X 1 inside the window: every line of the fair table doubles (the plain path; no line near a tier line here)', on.settled && [A, B, C].every((s) => on.gain(s) === 2 * ctl.gain(s)),
    J([A, B, C].map((s) => [ctl.gain(s), on.gain(s)])));
  T('[2] ... the log names it ([RUSH x2], the run line), the pulse publishes 2000, no shadow', [A, B, C].every((s) => on.line(s).indexOf(' [RUSH x2]') > 0) && /season rush: ranked points x2 \(season 0 closes 2026-12-31T04:00:00\.000Z; O1152\)/.test(on.out)
    && J(on.pulse()) === J([0x5EA5, 1, 0, 1, C1M, 1, O1M, 2000, 0]) && !/rush-shadow/.test(on.out), on.line(A) + ' / ' + J(on.pulse()));
  T('[2] ... the shadow\'s x 2 reading of the control is what the rush settles', [A, B, C].every((s) => { const x = / \[rush-shadow x2: ([+-]\d+)\]/.exec(ctl.line(s)); return x && (x[1] | 0) === on.gain(s); }),
    J([A, B, C].map((s) => [ctl.line(s).slice(-30), on.gain(s)])));
}
const bef = play({ env: at(BEFORE, true) }), befCtl = play({ env: Object.assign(at(BEFORE, false), { RUSH_SHADOW: 'off' }) });
T('[3] RUSH_X 1 before the window (12-20): every write the same as with no rules-cfg, the pulse 1000, no RUSH tag', bef.settled && bef.writes() === befCtl.writes() && bef.pulse()[7] === 1000 && !/\[RUSH/.test(bef.out),
  J([bef.pulse(), [A, B, C].map((s) => bef.gain(s))]));
{
  const low = play({ env: at(IN, true), gate: v.RUSH_MIN_GATE - 1 }), lowCtl = play({ env: Object.assign(at(IN, false), { RUSH_SHADOW: 'off' }), gate: v.RUSH_MIN_GATE - 1 });
  T('[2c] RUSH_X 1 inside the window but the version gate under the season package: nothing doubled (every write as with RUSH_X 0), the pulse 1000, a warning names the gate',
    low.settled && low.writes() === lowCtl.writes() && low.pulse()[7] === 1000 && new RegExp('::warning::season rush: RUSH_X is on but the version gate stands at ' + (v.RUSH_MIN_GATE - 1) + ', under the season package ' + v.RUSH_MIN_GATE).test(low.out) && !/\[RUSH x/.test(low.out),
    J(low.pulse()) + ' / ' + (low.out.match(/::warning::season rush[^\n]*/) || [''])[0]);
}
const brk = play({ env: at(BREAK, true) });
T('[4] RUSH_X 1 in the break (a match begun before the close, settled after it): doubled; the pulse [season 0, closed, .., x2, final: 2 h after the close, nothing left to settle]', brk.settled && [A, B, C].every((s) => brk.gain(s) === 2 * ctl.gain(s))
  && J(brk.pulse()) === J([0x5EA5, 1, 0, 0, C1M, 1, O1M, 2000, 1]), J([brk.pulse(), [A, B, C].map((s) => brk.gain(s))]));
{
  const mis = { lp: { [A]: 4500 }, sk: { A: { mu: 38, sigma: 1.5 }, B: { mu: 20, sigma: 2 }, C: { mu: 19, sigma: 2 } } };
  const m0 = play(Object.assign({ env: at(IN, false) }, mis)), m1 = play(Object.assign({ env: at(IN, true) }, mis));
  T('[5] a mismatch: A (diamond 4500, the strong side, not catching up) keeps his control line ([RUSH held]), B and C double',
    m0.settled && m1.settled && m1.gain(A) === m0.gain(A) && m1.line(A).indexOf('[RUSH held: the strong side at diamond and up]') > 0 && m1.gain(B) === 2 * m0.gain(B) && m1.gain(C) === 2 * m0.gain(C),
    J([[m0.gain(A), m1.gain(A)], [m0.gain(B), m1.gain(B)], [m0.gain(C), m1.gain(C)], m1.line(A)]));
}
// ---- [6] source pins ----
{
  const SRC = H.SRC;
  const calls = (re) => (SRC.match(re) || []).length;
  const mp = SRC.split('\n').filter((l) => /\bmatchPlan\(/.test(l) && !/function matchPlan|\/\/.*matchPlan\(/.test(l.replace(/^\s+/, '')) && !/^\s*\/\//.test(l));
  const rsp = SRC.split('\n').filter((l) => /\breducedStakesPlan\(\[|reducedStakesPlan\(ownRows/.test(l));
  T('[6] every matchPlan call of a settle passes the run\'s rush (RUSH_RUN) or the shadow\'s (RUSH_SHADOW_X)', mp.length >= 7 && mp.every((l) => /RUSH_RUN\)|RUSH_SHADOW_X\)|RUSH_RUN\);|RUSH_SHADOW_X\);/.test(l) || /matchPlan\(all, matchType, Object\.assign\($/.test(l.trim())),
    mp.filter((l) => !/RUSH_RUN|RUSH_SHADOW_X/.test(l)).map((l) => l.trim().slice(0, 90)).join(' | '));
  T('[6] the planX of a leaver\'s would-be line and every reducedStakesPlan of a settle pass it too', /: null\), RUSH_RUN\);   \/\/ O1094: the plan of the settle/.test(SRC) && rsp.length === 3 && rsp.every((l) => /RUSH_RUN\)|RUSH_SHADOW_X\)/.test(l)), rsp.map((l) => l.trim().slice(0, 90)).join(' | '));
  T('[6] the version 8 endless settle passes the run\'s rush when its last segment came in the window (rushR8: r[6] >= RUSH_FROM); versusLine carries it; the O1122 shadow is off while the rush is on',
    /pointsPlan\.endlessSettleLv8\(cur, depth >= a\.t, a\.rd\.x\.Lm, tb\[fam\], off, fam, pointsPlan\.elpLineOfL8\(a\.rd\.L\), rushR8\)/.test(SRC)
    && /const rushR8 = \(RUSH_RUN > 1 && RUSH_FROM != null && Number\(r\[6\]\) >= RUSH_FROM\) \? RUSH_RUN : 1;/.test(SRC) && calls(/RUSH_FROM = RUSH_RUN > 1 \? rushFromAt\(seasonNowMs\(\)\) : null;/g) === 1
    && /function versusLine\(mode\) \{ const m = Object\.assign\(\{\}, mode \|\| \{\}, \{ topSoft: true \}\); if \(RUSH_RUN > 1\) m\.rush = RUSH_RUN; return m; \}/.test(SRC)
    && /if \(GAP_SHADOW_ON && lpId && anyLp && rankedNow && RUSH_RUN === 1\)/.test(SRC) && calls(/RUSH_RUN = PT_MODE \? 1 : rushNow\(seasonNowMs\(\), pointsPlan\.RUSH_X\);/g) === 1);
  T('[6] rushFromAt: the close less RUSH_DAYS; none without a close; SEASON_FINAL reads the numbers of SEASON_RULES (the grace, the earliest final)', (() => {
    const rows = [{ id: 1, prevClose: Date.parse('2026-12-31T04:00:00Z'), start: Date.parse('2026-12-31T12:00:00Z') }];
    return v.rushFromAt(Date.parse('2026-12-20T00:00:00Z'), rows) === Date.parse('2026-12-24T04:00:00Z') && v.rushFromAt(Date.parse('2027-01-10T00:00:00Z'), rows) === null
      && v.SEASON_FINAL.GRACE_MS === PP.SEASON_RULES.CLOSE_GRACE_MIN * MIN && v.SEASON_FINAL.AFTER_MS === PP.SEASON_RULES.FINAL_AFTER_MIN * MIN;
  })());
  // the client's queue cutoff (the season-client route 2026-12-02) stays well inside the job's grace: a match found at the cutoff
  //   must still be read inside it (loading + the start proof's upload + Steam's read lag), or a ranked match settles as a quick one
  T('[6] SEASON_RULES.QUEUE_CUTOFF_MIN (40) is at least 15 minutes under CLOSE_GRACE_MIN (60), and positive',
    PP.SEASON_RULES.QUEUE_CUTOFF_MIN > 0 && PP.SEASON_RULES.CLOSE_GRACE_MIN - PP.SEASON_RULES.QUEUE_CUTOFF_MIN >= 15, J(PP.SEASON_RULES));
  T('[6] rushNow: 1 outside the window, 1 + RUSH_X inside it and in the break, 1 once the next season opens, RUSH_MAX at most', (() => {
    const rows = [{ id: 1, prevClose: Date.parse('2026-12-31T04:00:00Z'), start: Date.parse('2026-12-31T12:00:00Z') }, { id: 2, prevClose: Date.parse('2027-02-02T04:00:00Z'), start: Date.parse('2027-02-02T12:00:00Z') }];
    const w0 = Date.parse('2026-12-24T04:00:00Z');
    return v.rushNow(w0 - 1, 1, rows) === 1 && v.rushNow(w0, 1, rows) === 2 && v.rushNow(w0, 0.5, rows) === 1.5 && v.rushNow(w0, 0, rows) === 1 && v.rushNow(Date.parse('2026-12-31T11:59:59Z'), 1, rows) === 2
      && v.rushNow(Date.parse('2026-12-31T12:00:00Z'), 1, rows) === 1 && v.rushNow(Date.parse('2027-01-26T04:00:00Z'), 1, rows) === 2 && v.rushNow(Date.parse('2027-03-01T00:00:00Z'), 1, rows) === 1 && v.rushNow(w0, 7, rows) === 2;
  })());
}
// ---- [M] mutations ----
const ROOT = H.ROOT.replace(/\\/g, '/');
function mutant(good, badS) {
  let m = fs.readFileSync(path.join(H.ROOT, 'validate.js'), 'utf8');
  if (m.indexOf(good) < 0) throw new Error('mutation anchor missing: ' + good.slice(0, 80));
  m = m.split(good).join(badS).replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/__dirname/g, JSON.stringify(ROOT));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rush-wire-mut-'));
  const p = path.join(dir, 'validate.js'); fs.writeFileSync(p, m);
  return { path: p, done: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} } };
}
const caught = (label, good, badS, redFn) => {
  let mu = null, red = false, why = '';
  try { mu = mutant(good, badS); red = !!redFn(mu.path); } catch (e) { why = String(e && e.message); }
  finally { if (mu) mu.done(); }
  T('[M] mutation caught: ' + label, red, why);
};
caught('versusLine drops the rush (the plain path does not double)', 'if (RUSH_RUN > 1) m.rush = RUSH_RUN; return m; }', 'return m; }',
  (p) => { const r = play({ env: at(IN, true), script: p }); return ![A, B, C].every((s) => r.gain(s) === 2 * ctl.gain(s)); });
caught('the plans of a settle without the rush (the mismatch rows do not double)', 'winTeam: t2Win, absent: absentIn, finished: finishedIn }, RUSH_RUN);   // Q69', 'winTeam: t2Win, absent: absentIn, finished: finishedIn });   // Q69',
  (p) => { const mis = { lp: { [A]: 4500 }, sk: { A: { mu: 38, sigma: 1.5 }, B: { mu: 20, sigma: 2 }, C: { mu: 19, sigma: 2 } } };
    const m0 = play(Object.assign({ env: at(IN, false) }, mis)), m1 = play(Object.assign({ env: at(IN, true), script: p }, mis)); return m1.gain(B) !== 2 * m0.gain(B); });
caught('the window from the close on only (the 7 days before not read)', 'if (p.close == null || !(nowMs >= p.close - pointsPlan.SEASON_RULES.RUSH_DAYS * 86400000)) return 1;', 'if (p.close == null || !(nowMs >= p.close)) return 1;',
  (p) => { const r = play({ env: at(IN, true), script: p }); return !r.settled || r.gain(A) !== 2 * ctl.gain(A); });
caught('the pulse publishes 1000 always', '.concat(PT_MODE ? [] : seasonPulseTail(seasonNowMs(), Math.round(RUSH_RUN * 1000), null, sFin.final))', '.concat(PT_MODE ? [] : seasonPulseTail(seasonNowMs(), 1000, null, sFin.final))',
  (p) => { const r = play({ env: at(IN, true), script: p }); return !r.pulse() || r.pulse()[7] !== 2000; });
caught('the shadow on while the rush is on (it would log at x 2 a line already doubled)', 'const rushSh = (RUSH_SHADOW_ON && RUSH_RUN === 1 && lpId && anyLp && rankedNow)', 'const rushSh = (RUSH_SHADOW_ON && lpId && anyLp && rankedNow)',
  (p) => { const r = play({ env: at(IN, true), script: p }); return /rush-shadow/.test(r.out); });
caught('the version gate not read (RUSH_X on before the season package doubles anyway)', 'if (!(gate >= RUSH_MIN_GATE)) {', 'if (false) {',
  (p) => { const r = play({ env: at(IN, true), gate: v.RUSH_MIN_GATE - 1, script: p }); return r.gain(A) === 2 * ctl.gain(A); });

try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
console.log(failN ? ('rush-wire: ' + failN + ' FAIL') : 'rush-wire: all ok');
process.exit(failN ? 1 : 0);
