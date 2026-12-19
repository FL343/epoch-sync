'use strict';
// O1107 the new-player sprint (RULES_VER 4; points-plan.js sprintAddOf / settleLine mode.sprint; validate.js sprintKeep): in a
// player's first 20 ranked versus matches a win's gain under his sprint target is multiplied by K = 1 + 10 x SPRINT_X (rules-cfg;
// 0 = off, the factory value), the extra at most up to the target; never past a tier line by itself (outside the promotion band
// at most one point under the next line; inside it no sprint -- the series does it, as at K 1).
//   [1] pure, a fixed-seed table of lines (every plan shape: plain / PROTECTED / seeded / placing / conv / floor / still):
//       SPRINT_X 0 -> any mode.sprint deep-equals the same call without it (the golden cases chain that to v3); SPRINT_X > 0 ->
//       never lower, the extra at most min(target - points, (K - 1) x the gain), only on a win, a conv row inside CONV_MAX
//   [2] the band walk: every start 200 under to 130 over every tier line, a spread of gains, won / not, every shape, SPRINT_X
//       0.1 / 0.2 / 0.3 -> the line ends in the tier of the same line at SPRINT_X 0, with the same series outcome, never lower;
//       a start inside the promotion band takes no sprint at all (the line cap alone would hold the tier there too, but the
//       receipt would carry a sprint the player never sees land)
//   [3] over the REAL validate.js main() (offline board stub, a rules-cfg file at SPRINT_X 0.2): a player found in his sprint
//       wins a ranked FFA of three -> 3 x the gain (points write, the log's [SPRINT +N toward T]); 30 under the band's edge ->
//       stops at 599; 30 under his target -> +30; a loss -> nothing; his 20th match still sprints and the pair is dropped after;
//       a new account's first win takes none (the run found no target), and the run keeps his pair (skill entry, rating row
//       ints 5 / 6, the "sprint:" line) -- the 20-match accounts none; no rules-cfg (SPRINT_X 0): a stale pair in the state moves
//       no point (every write the same as with no pair), the pair is dropped, every rating row four ints, no "sprint" line
//   [4] two matches of a player in his sprint settled in ONE run (the real main()): both take the sprint toward the target the run
//       found (the in-loop rewrite of his entry keeps the pair); lateShadow (a late result's refund) at a sprinting table: the
//       partner's gain by his absence and his own would-be line both read their own targets (unit, with a mutation); source pins:
//       every plan row carries its own target (lateShadow), the
//       convicted leaver's would-be row reads his, lateShadow settles each row with its own, the lone 1V1 payment reads his
//   [M] mutations, each must turn its check red
const fs = require('fs'), os = require('os'), path = require('path');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB.concat(['CATCH_UP', 'GAP_SHADOW', 'SPRINT_SHADOW', 'LEAVER_EASE', 'RULES_CFG_FILE'])) delete process.env[k];
process.env.RULES_CFG_FILE = require('path').join(require('os').tmpdir(), 'no-rules-cfg-' + process.pid, 'rules-cfg.json');   // O1247: never the live remote numbers (data; tools/run-tests.js)
process.env.STATE_SALT = 's';
const PP = require(path.join(H.ROOT, 'points-plan.js'));

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };
const J = JSON.stringify;
const ROOT = H.ROOT.replace(/\\/g, '/');
function mutant(pairs, file) {
  let m = fs.readFileSync(path.join(H.ROOT, file || 'validate.js'), 'utf8');
  for (const [good, badS] of pairs) { if (m.indexOf(good) < 0) throw new Error('mutation anchor missing: ' + good.slice(0, 80)); m = m.split(good).join(badS); }
  m = m.replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/__dirname/g, JSON.stringify(ROOT));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sprint-rule-mut-'));
  const p = path.join(dir, file || 'validate.js'); fs.writeFileSync(p, m);
  return { path: p, mod: () => { delete require.cache[p]; return require(p); }, done: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} } };
}
const tierOf = (P, lp) => { let i = 0; for (let k = 0; k < P.LP_SEG.length; k++) if (lp >= P.LP_SEG[k].min) i = k; return i; };
const SHAPES = [
  ['plain', (d, won) => ({ adjDelta: d, flag: 0, normalDelta: d, won }), {}],
  ['no plan', null, {}],
  ['protected', (d, won) => ({ adjDelta: d, flag: 2, normalDelta: d - 10, won }), {}],
  ['seeded', (d, won) => ({ adjDelta: d, flag: 0, normalDelta: d, won }), { seeded: true }],
  ['placing', (d, won) => ({ adjDelta: d, flag: 0, normalDelta: d, won }), { placing: true }],
  ['conv', (d, won) => ({ adjDelta: d, flag: 0, normalDelta: d, won, conv: true }), {}],
  ['conv floor', (d, won) => ({ adjDelta: d, flag: 0, normalDelta: d, won, conv: true, floor: { adjDelta: Math.max(0, d - 8), flag: 0, normalDelta: d, won: true } }), {}],
  ['still', (d, won) => ({ adjDelta: 0, flag: 0, normalDelta: d, won, still: true }), {}],
];
const lineOf = (P, x, cur, shape, d, won, mode) => {
  P.configure({ SPRINT_X: x });
  try {
    const [, rowOf, mx] = shape;
    // the no-plan shape reads the plain lpDelta at a place: first of 3 = a win, third of 3 = a loss
    return P.settleLine(cur, rowOf ? rowOf(d, won) : null, rowOf ? 1 : (won ? 1 : 3), 3, Object.assign({ topSoft: true }, mx, mode));
  } finally { P.configure({}); }
};

// ---- [1] pure ----
function pureOff(P) {
  const off = [];
  let s = 0x1107;
  const rnd = (n) => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return (s >>> 8) % n; };
  for (let i = 0; i < 40000 && off.length < 6; i++) {
    const cur = rnd(3600), d = rnd(181) - 60, won = rnd(2) === 1, shape = SHAPES[rnd(SHAPES.length)], t = rnd(4) === 0 ? 0 : rnd(3400);
    const x = [0, 0.1, 0.2, 0.3][rnd(4)];
    const base = lineOf(P, x, cur, shape, d, won, {});
    const s0 = lineOf(P, 0, cur, shape, d, won, { sprint: t });
    const base0 = lineOf(P, 0, cur, shape, d, won, {});
    if (J(s0) !== J(base0)) { off.push('SPRINT_X 0 moved a line: ' + J({ cur, d, won, shape: shape[0], t, s0, base0 })); continue; }
    if (x === 0) continue;
    const sp = lineOf(P, x, cur, shape, d, won, { sprint: t });
    const extra = sp.nv - base.nv, dPlan = shape[1] ? shape[1](d, won).adjDelta : base.d0, k1 = Math.round(x * 1000) * dPlan / 100;
    if (extra < 0) off.push('lower: ' + J({ cur, d, won, shape: shape[0], t, x, sp, base }));
    else if (extra > 0 && !(extra <= Math.max(0, t - cur) && extra <= Math.round(k1) + 0)) off.push('extra over its bounds: ' + J({ cur, d, won, shape: shape[0], t, x, extra }));
    else if ((sp.sprint | 0) > 0 && !won && !sp.floor) off.push('a sprint on a line not won: ' + J({ cur, d, shape: shape[0], t, x, sp }));
    else if (shape[0].indexOf('conv') === 0 && !sp.floor && sp.d0 > PP.CONV_MAX && sp.d0 !== base.d0) off.push('conv over CONV_MAX: ' + J({ cur, d, t, x, sp }));
  }
  return off;
}
{ const off = pureOff(PP); T('[1] pure, 40000 seeded lines over every plan shape: SPRINT_X 0 = the call without mode.sprint; SPRINT_X > 0: never lower, the extra within min(target - points, (K - 1) x the gain), a win only, conv inside CONV_MAX', off.length === 0, off.join(' | ')); }

// ---- [2] the band walk ----
function bandOff(P) {
  const off = [];
  let n = 0, nAdd = 0;
  for (let li = 1; li < P.LP_SEG.length; li++) {
    const L = P.LP_SEG[li].min;
    for (let cur = Math.max(0, L - 200); cur <= L + 130; cur++) {
      for (const d of [-12, 1, 5, 12, 20, 29, 30, 31, 40, 45, 50, 60, 70]) {
        for (const won of [true, false]) {
          for (const shape of SHAPES) {
            const base = lineOf(P, 0, cur, shape, d, won, { sprint: 3200 });
            for (const x of [0.1, 0.2, 0.3]) {
              const sp = lineOf(P, x, cur, shape, d, won, { sprint: 3200 });
              n++; if (sp.sprint) nAdd++;
              const inBand = cur < L && L - cur <= P.BOUNDARY_MARGIN;   // the promotion band: no sprint at all (the series does it)
              if (sp.nv < base.nv || tierOf(P, sp.nv) !== tierOf(P, base.nv) || !!sp.clamped !== !!base.clamped || (inBand && sp.sprint)) {
                if (off.length < 4) off.push(J({ L, cur, d, won, shape: shape[0], x, base: [base.nv, base.clamped], sprint: [sp.nv, sp.clamped] }));
                else if (off.length === 4) off.push('...');
              }
            }
          }
        }
      }
    }
  }
  return { off, n, nAdd };
}
{ const b = bandOff(PP); T('[2] the band walk (' + b.n + ' lines, ' + b.nAdd + ' with a sprint): every line ends in the tier of the same line at SPRINT_X 0, with the same series outcome, never lower; inside the promotion band no sprint at all', b.off.length === 0 && b.nAdd > 10000, b.off.join(' | ')); }

// ---- [3] the real main() ----
const MIN = 60000, RATING = 6, POINTS = 7;
const A = H.SID(5311), B = H.SID(5312), C = H.SID(5313);
const v = require(H.VALIDATE);
const XPN = (n) => ({ lastWinDay: 0, games: n, cm: { '1:0': [n, 500 * n, Math.ceil(n / 2), n] } });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sprint-rule-cfg-'));
const CFG = path.join(tmp, 'rules-cfg.json');
fs.writeFileSync(CFG, J({ rev: 1, vals: { COUCH_SOLO_LOSS: 0.8, COUCH_PAIR_WIN: 0.85, COUCH_DUO_MULT: 1, COUCH_LP_MULT: 1, SPRINT_X: 0.2 } }));
const ON = { RULES_CFG_FILE: CFG }, OFF = { RULES_CFG_FILE: path.join(tmp, 'none.json') };
// o: { lpA, skA (A's skill entry), xpA (A's ranked matches before, or null = a new account), order (seat order), env, script }
function play(o) {
  const R2 = o.order || [A, B, C];
  const sc = R2.map((s, seat) => 6100 - 900 * seat);
  const S = R2.map((s, seat) => ({ sid: s, d: H.rec(0xB2, 2, 0x1117, seat, 0, false, R2, R2.map(() => 0)) }));
  const R = R2.map((s, seat) => ({ sid: s, d: H.rec(0xB1, 2, 0x1117, seat, seat + 1, seat === 0, R2, sc) }));
  const lp = { [A]: o.lpA, [B]: 1500, [C]: 1400 };
  const skill = { [v.pid(A)]: o.skA || { mu: 31, sigma: 3.2 }, [v.pid(B)]: { mu: 25, sigma: 2 }, [v.pid(C)]: { mu: 24, sigma: 2 } };
  const xp = { [v.pid(B)]: XPN(40), [v.pid(C)]: XPN(40) };
  if (o.xpA != null) xp[v.pid(A)] = XPN(o.xpA);
  const boards = (recs) => H.shardBoards(recs, [{ id: 5, name: 'progress', entries: [] }, { id: RATING, name: 'rating', entries: [] },
    { id: POINTS, name: 'points', entries: Object.keys(lp).map((s) => ({ steamID: s, score: lp[s] })) }, { id: 8, name: 'cp_bank', entries: [] }]);
  const rs = [];
  let state = null;
  for (const [ms, recs] of [[0, S], [6 * MIN, S.concat(R)]]) {
    const r = H.runCron(boards(recs), state ? H.advance(state, ms) : { SKILL_FILE: skill, XP_FILE: xp }, o.env || {}, o.script || null, 'sprint-rule');
    rs.push(r); state = r.state;
    if (r.code !== 0) break;
  }
  const m = { rs, last: rs[rs.length - 1], key: H.keyOf(S[0].d), out: rs.map((x) => x.out).join('') };
  m.settled = rs.every((r) => r.code === 0) && new Set(m.last.state.PROCESSED_FILE || []).has(m.key);
  m.pts = (sid) => { const w = [].concat(...rs.map((r) => H.postsOf(r, POINTS, sid))); return w.length ? w[w.length - 1].score : null; };
  m.row = (sid) => { const w = [].concat(...rs.map((r) => H.postsOf(r, RATING, sid))); return w.length ? w[w.length - 1].details : null; };
  m.sk = (sid) => ((m.last.state.SKILL_FILE || {})[v.pid(sid)]) || {};
  m.line = (sid) => (m.out.match(new RegExp('  settle ' + m.key + ': ' + v.pid(sid).slice(0, 8) + ' [^\\n]*')) || [''])[0];
  m.writes = () => rs.map((r) => r.posts.filter((p) => /SetLeaderboardScore/.test(p.url)).map((p) => p.body).sort()).map((x) => J(x)).join('\n');
  return m;
}
const gainOf = (m, sid, cur) => { const x = new RegExp('\\| pts ' + cur + '\\+(-?\\d+)->').exec(m.line(sid)); return x ? (x[1] | 0) : null; };
const SK = (sp, sl) => ({ mu: 31, sigma: 3.2, sp, sl });
const pairOf = (m, sid) => [m.sk(sid).sp, m.sk(sid).sl];
{
  // the gain each start takes with no sprint (the same table, SPRINT_X 0)
  const c400 = play({ lpA: 400, skA: SK(2736, 19), xpA: 1, env: OFF }), c470 = play({ lpA: 470, skA: SK(2736, 19), xpA: 1, env: OFF });
  const g400 = c400.pts(A) - 400, g470 = c470.pts(A) - 470;
  T('[3] control (no rules-cfg = SPRINT_X 0): both settle, A wins (a gain at 400 and at 470)', c400.settled && c470.settled && g400 > 0 && g470 > 0, J([g400, g470]));
  const x3 = play({ lpA: 400, skA: SK(2736, 19), xpA: 1, env: ON });
  const add3 = Math.min(2 * g400, 2736 - 400, 599 - 400 - g400);
  T('[3] SPRINT_X 0.2, A found in his sprint (target 2736) at 400: + ' + g400 + ' x 3 (the points write ' + (400 + g400 + add3) + '), the log names the sprint',
    x3.settled && add3 === 2 * g400 && x3.pts(A) === 400 + g400 + add3 && x3.line(A).indexOf(' [SPRINT +' + add3 + ' toward 2736]') > 0, x3.pts(A) + ' / ' + x3.line(A));
  T('[3] ... B and C (40 ranked matches) write what they write with the sprint off; A\'s pair after: target of his new rating, 18 left',
    x3.pts(B) === c400.pts(B) && x3.pts(C) === c400.pts(C) && x3.sk(A).sl === 18 && x3.sk(A).sp > 0 && J(x3.row(A).slice(4)) === J(pairOf(x3, A))
    && x3.row(B).length === 4 && x3.row(C).length === 4, J([x3.pts(B), c400.pts(B), pairOf(x3, A), x3.row(A), x3.row(B)]));
  const e470 = play({ lpA: 470, skA: SK(2736, 19), xpA: 1, env: ON });
  T('[3] ... at 470 (130 under silver, outside the band): stops at 599, one under the line', e470.settled && e470.pts(A) === 599 && 3 * g470 > 129, J([e470.pts(A), g470]));
  const tg = play({ lpA: 400, skA: SK(430, 19), xpA: 1, env: ON });
  T('[3] ... 30 under his target: + the gain + 30', tg.settled && tg.pts(A) === 400 + g400 + 30 && tg.line(A).indexOf(' [SPRINT +30 toward 430]') > 0, J([tg.pts(A), tg.line(A)]));
  const ls = play({ lpA: 400, skA: SK(2736, 19), xpA: 1, env: ON, order: [B, C, A] }), lsOff = play({ lpA: 400, skA: SK(2736, 19), xpA: 1, env: OFF, order: [B, C, A] });
  T('[3] ... a loss: nothing (the points write of the sprint off)', ls.settled && ls.pts(A) === lsOff.pts(A) && ls.pts(A) < 400 && !/SPRINT/.test(ls.line(A)), J([ls.pts(A), lsOff.pts(A)]));
  const last = play({ lpA: 400, skA: SK(2736, 1), xpA: 19, env: ON });
  T('[3] ... his 20th match (19 before, the pair found): still the sprint; after it no pair, his rating row four ints',
    last.settled && last.pts(A) === 400 + g400 + add3 && last.sk(A).sp === undefined && last.sk(A).sl === undefined && last.row(A).length === 4, J([last.pts(A), pairOf(last, A), last.row(A)]));
  const fresh = play({ lpA: 400, skA: { mu: 31, sigma: 3.2 }, xpA: null, env: ON });
  T('[3] ... a new account\'s first win: no sprint (the run found no target); the run keeps his pair (19 left, rating row ints 5 / 6, the "sprint:" line); B / C none',
    fresh.settled && fresh.pts(A) === 400 + g400 && !/SPRINT/.test(fresh.line(A)) && fresh.sk(A).sl === 19 && fresh.sk(A).sp > 0
    && J(fresh.row(A).slice(4)) === J(pairOf(fresh, A)) && fresh.sk(B).sp === undefined && fresh.row(B).length === 4
    && /\nsprint: 1 of 3 rating row\(s\) this run carry a sprint target \(O1107; SPRINT_X 0\.2\)/.test(fresh.out), J([fresh.pts(A), pairOf(fresh, A), fresh.row(A)]));
  const noPair = play({ lpA: 400, skA: { mu: 31, sigma: 3.2 }, xpA: 1, env: OFF });
  T('[3] SPRINT_X 0 (no rules-cfg): a stale pair in the state moves no point (every write the same as with no pair), the pair is dropped, every rating row four ints, no "sprint:" line and no applied sprint in the output',
    noPair.settled && c400.writes() === noPair.writes() && c400.sk(A).sp === undefined && c400.sk(A).sl === undefined
    && c400.row(A).length === 4 && c400.row(B).length === 4 && !/\nsprint: |SPRINT \+/.test(c400.out),   // (the shadow's own lines stay)
    J([c400.pts(A), noPair.pts(A), pairOf(c400, A), c400.row(A), c400.writes() === noPair.writes()]));

  // ---- [M] mutations ----
  const pure = [
    ['the band gives a sprint', ['if (gap <= BOUNDARY_MARGIN) return 0;', 'if (gap <= -1) return 0;'], 'band'],
    ['no line cap outside the band', ['add = Math.min(add, gap - 1 - d);', 'add = Math.min(add, gap + 999);'], 'band'],
    ['a line not won takes a sprint', ['const sprint = won ? sprintAddOf(cur, dPlan, m.sprint, conv) : 0;', 'const sprint = sprintAddOf(cur, dPlan, m.sprint, conv);'], 'pure'],
    ['the extra not capped at the target', ['let add = Math.min(Math.round(pm * d / 100), t - c);', 'let add = Math.round(pm * d / 100);'], 'pure'],
    ['a sprint at SPRINT_X 0', ['Math.min(SPRINT_X_MAX, Number(SPRINT_X) || 0)', 'Math.min(SPRINT_X_MAX, Number(SPRINT_X) || 0.1)'], 'pure'],
  ];
  for (const [name, pair, which] of pure) {
    const mu = mutant([pair], 'points-plan.js');
    let red = false;
    try { const P = mu.mod(); red = which === 'band' ? bandOff(P).off.length > 0 : pureOff(P).length > 0; } catch (e) { red = true; } finally { mu.done(); }
    T('[M] "' + name + '" turns [' + (which === 'band' ? 2 : 1) + '] red', red);
  }
  const real = [
    ['the settle ignores the target the run found', ['sprint: spOf(skill[pid(id)]) });', 'sprint: 0 });'], (m) => m.pts(A) !== 400 + g400 + add3, (p) => play({ lpA: 400, skA: SK(2736, 19), xpA: 1, env: ON, script: p })],
    ['the pair is kept while the rule is off', ['const sprintOn = Number(pointsPlan.SPRINT_X) > 0;', 'const sprintOn = true;'], (m) => m.sk(A).sp !== undefined || m.row(A).length !== 4, (p) => play({ lpA: 400, skA: SK(2736, 19), xpA: 1, env: OFF, script: p })],
    ['the rating row drops the pair', ['det: ratingDetails(plan, cuOf(skill[pid(sid)]), spOf(skill[pid(sid)]), slOf(skill[pid(sid)]), dkOf(skill[pid(sid)]))', 'det: ratingDetails(plan, cuOf(skill[pid(sid)]))'], (m) => J(m.row(A).slice(4)) !== J(pairOf(m, A)), (p) => play({ lpA: 400, skA: { mu: 31, sigma: 3.2 }, xpA: null, env: ON, script: p })],
  ];
  for (const [name, pair, isRed, run] of real) {
    const mu = mutant([pair]);
    let red = false;
    try { const m = run(mu.path); red = !m.settled || isRed(m); } catch (e) { red = true; } finally { mu.done(); }
    T('[M] "' + name + '" turns [3] red', red);
  }
}
// ---- [4] the other settle paths with a pair present ----
//   two matches of one player settled in ONE run: the second reads the pair the run found too (the in-loop rewrite of his entry keeps
//   it, like the deserved points) -- else his client (the row at match start) shows the sprint and the receipt takes it back.
//   The leaver's would-be lines (lateShadow: every row's own target, the leaver's too) and the lone 1V1 payment: source pins.
function play2(o) {
  const R2 = [A, B, C];
  const mk = (hash) => {
    const sc = R2.map((s, seat) => 6100 - 900 * seat);
    return { S: R2.map((s, seat) => ({ sid: s, d: H.rec(0xB2, 2, hash, seat, 0, false, R2, R2.map(() => 0)) })),
      R: R2.map((s, seat) => ({ sid: s, d: H.rec(0xB1, 2, hash, seat, seat + 1, seat === 0, R2, sc) })) };
  };
  const m1 = mk(0x1121), m2 = mk(0x1122);
  const lp = { [A]: o.lpA, [B]: 1500, [C]: 1400 };
  const skill = { [v.pid(A)]: o.skA, [v.pid(B)]: { mu: 25, sigma: 2 }, [v.pid(C)]: { mu: 24, sigma: 2 } };
  const xp = { [v.pid(A)]: XPN(o.xpA), [v.pid(B)]: XPN(40), [v.pid(C)]: XPN(40) };
  const boards = (recs) => H.shardBoards(recs, [{ id: 5, name: 'progress', entries: [] }, { id: RATING, name: 'rating', entries: [] },
    { id: POINTS, name: 'points', entries: Object.keys(lp).map((s) => ({ steamID: s, score: lp[s] })) }, { id: 8, name: 'cp_bank', entries: [] }]);
  const rs = [];
  let state = null;
  // match 2 starts a run after match 1 (writer pacing: a writer's next match is ready only after his earlier one could have ended),
  //   both results come in the third run -> both settle there, in one run
  for (const [ms, recs] of [[0, m1.S], [6 * MIN, m1.S.concat(m2.S)], [6 * MIN, m1.S.concat(m2.S, m1.R, m2.R)]]) {
    const r = H.runCron(boards(recs), state ? H.advance(state, ms) : { SKILL_FILE: skill, XP_FILE: xp }, o.env || {}, o.script || null, 'sprint-rule-2');
    rs.push(r); state = r.state;
    if (r.code !== 0) break;
  }
  const out = rs.map((x) => x.out).join('');
  const keys = [H.keyOf(m1.S[0].d), H.keyOf(m2.S[0].d)];
  const linesA = keys.map((k) => (out.match(new RegExp('  settle ' + k + ': ' + v.pid(A).slice(0, 8) + ' [^\\n]*')) || [''])[0]);
  return { rs, out, linesA, settled: rs.every((r) => r.code === 0) && keys.every((k) => new Set(rs[rs.length - 1].state.PROCESSED_FILE || []).has(k)) };
}
{
  const two = play2({ lpA: 100, skA: SK(2736, 19), xpA: 1, env: ON });   // (from 100 both lines stay outside the promotion band of silver)
  const sp = two.linesA.map((l) => (/ \[SPRINT \+(\d+) toward (\d+)\]/.exec(l) || []).slice(1).map(Number));
  T('[4] two matches of a player in his sprint settled in one run: both take the sprint, both toward the target the run found (2736)',
    two.settled && sp.length === 2 && sp.every((x) => x.length === 2 && x[0] > 0 && x[1] === 2736), J(two.linesA));
  {
    const mu = mutant([['{ const sk0 = skill[pid(r.id)]; if (spOf(sk0) > 0) { ent.sp = spOf(sk0); ent.sl = slOf(sk0); } }', '']]);
    let red = false;
    try { const m = play2({ lpA: 100, skA: SK(2736, 19), xpA: 1, env: ON, script: mu.path }); red = !m.settled || !m.linesA.every((l) => / \[SPRINT \+\d+ toward 2736\]/.test(l)); } catch (e) { red = true; } finally { mu.done(); }
    T('[M] "the in-loop rewrite drops the pair" turns [4] red', red);
  }
  // lateShadow (the refund of a convicted leaver whose finished result came in late) at a sprinting table, SPRINT_X 0.2: the would-be
  //   lines read each row's own target (his partner's gain by his absence = what the partner really got, sprint included, less what
  //   he would have got with him there, sprint included) and the leaver's own would-be line reads his
  {
    const MT_PAIR = 2 | (0x2 << 4);   // seats 2 / 3 a premade pair
    const row = (id, seat, rank, lp, sprint) => Object.assign({ steamID: id, seat, rank, lp, mmr: 1000 }, sprint ? { sprint } : {});
    const plan = (all) => v.reducedStakesPlan(all, MT_PAIR, v.premadeMaskOf(MT_PAIR), v.premadeTrioAtOf(MT_PAIR));
    const rows = [row('a', 0, 2, 400), row('b', 1, 3, 400), row('c', 2, 1, 100, 2736)];   // c = his partner, in her sprint, 1st
    const x = row('x', 3, 4, 100, 2736);   // he left (4th) and is in his sprint too
    const lineOf = (r, all) => { const p = plan(all); return PP.settleLine(r.lp, p && p[r.steamID], r.rank, all.length, { topSoft: true, sprint: r.sprint | 0 }); };
    let s = null, actualC = 0, wouldC = 0, wouldX = 0, plainC = 0;
    PP.configure({ SPRINT_X: 0.2 });
    try {
      // what c really got: the settle without him (3 seats; she the pair's only member there, 1st of 3)
      actualC = lineOf(Object.assign({}, rows[2], { rank: 1 }), [row('a', 0, 2, 400), row('b', 1, 3, 400), Object.assign({}, rows[2], { rank: 1 })]).nv - 100;
      s = v.lateShadow(rows, x, { a: 0, b: 0, c: actualC }, new Set(), plan, new Set([2]));
      wouldC = lineOf(rows[2], rows.concat([x])).nv - 100;
      wouldX = lineOf(x, rows.concat([x])).nv - 100;
      plainC = PP.settleLine(100, (plan(rows.concat([x])) || {}).c, 1, 4, { topSoft: true }).nv - 100;
    } finally { PP.configure({}); }
    T('[4] lateShadow at a sprinting table: the partner\'s gain by his absence = what she got - her would-be line WITH her sprint (' + actualC + ' - ' + wouldC + '), his own would-be line with his (' + wouldX + ')',
      s && s.w === wouldX && J(s.g) === J(actualC - wouldC > 0 ? [['c', actualC - wouldC]] : []) && wouldC !== plainC, J({ s, actualC, wouldC, wouldX, plainC }));
    const mu = mutant([['placing: !!(placing && placing.has(r.steamID)), sprint: r.sprint | 0 }));   // O1107: each row', 'placing: !!(placing && placing.has(r.steamID)) }));   // O1107: each row']]);
    let red = false;
    try {
      const V2 = mu.mod();
      PP.configure({ SPRINT_X: 0.2 });
      try { const s2 = V2.lateShadow(rows, x, { a: 0, b: 0, c: actualC }, new Set(), plan, new Set([2])); red = !(s2.w === wouldX && J(s2.g) === J(s.g)); } finally { PP.configure({}); }
    } catch (e) { red = true; } finally { mu.done(); }
    T('[M] "lateShadow drops each row\'s sprint" turns [4] red', red);
  }
  const VSRC = fs.readFileSync(H.VALIDATE, 'utf8');
  const pins = [
    ['every plan row carries its own sprint target (lateShadow reads each row\'s)', '{ const spr = (rankedNow && seatLp(t.id)) ? spOf(skill[pid(t.id)]) : 0; if (spr > 0) row.sprint = spr; }'],
    ['the convicted leaver\'s would-be row reads his target', '{ const spX = spOf(skill[pid(x.steamID)]); if (spX > 0) xr.sprint = spX; }'],
    ['lateShadow settles each row with its own sprint', 'placing: !!(placing && placing.has(r.steamID)), sprint: r.sprint | 0 }));   // O1107: each row'],
    ['the lone 1V1 payment reads his target', 'lpPlan(sid, e ? e.det : null, null, evs).det), { sprint: spOf(skillL[pid(sid)]) })));'],
  ];
  for (const [name, s] of pins) T('[4] pin: ' + name, VSRC.split(s).length === 2, s.slice(0, 80));
}
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}

console.log(failN ? ('sprint-rule: ' + failN + ' FAIL') : 'sprint-rule: all ok');
process.exitCode = failN ? 1 : 0;
