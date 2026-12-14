'use strict';
// Refused grant-box / wall writes (O1277; ownership.js refusedWait / refusedNote, validate.js processClassicOwners + processSupporters):
//   from about 2026-12-03 the classic lane's whole write budget of every run went to the same 200 accounts Steam refuses (an account
//   that no longer has the app), and the owners behind them never got their bit.
//   [1] the marks (pure): 27 on any board = all his writes wait a week; another code = that board, from the third refusal in a row,
//       an hour doubled up to a day; no answer marks nothing; a write that lands clears them
//   [2] the REAL validate.js main(), quiet runs (the lane's state file is all that lives between them): 205 refused accounts ahead of
//       3 new owners -> run 1 spends the budget on refusals, run 2 writes the 3; run 3 sends nothing; a week later one try again;
//       the refusal's code is in the log; another code than 27 unblocks the queue as well
//   [3] the supporter lane: the wall and the grant write of a refused owner are sent once, not every run
//   [4] mutations: the mark looked at after the budget; no mark kept; only 27 handled -> [2] goes red
//   [5] from the review (rules-season 2026-12-14): the wiring of "in a match still open = once a day" in both lanes, over a real
//       match; the live shape (195 of the 200 are CLEAR writes: the bit on the board, no longer an owner); bought back with the
//       bit still on the row = the mark goes. Each with the mutation that the sections above let through
// No lane may fail quietly here: both lanes catch everything into one warning, so every run is also read for "lane failed" / "channel failed".
const { spawnSync } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..');
const own = require(path.join(ROOT, 'ownership.js'));
const { CLASSIC } = require(path.join(ROOT, 'classic.js'));
let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };

console.log('=== refused-writes [1] the marks ===');
{
  const now = 1_800_000_000_000, MIN = 60000, ans = (c, okFlag) => ({ ok: okFlag !== false, status: okFlag === false ? 500 : 200, json: c == null ? {} : { result: { result: c } } });
  T('refusalOf: 1 / no code = written, a code = refused, an HTTP error or nothing = no answer', own.refusalOf(ans(1)) === 0 && own.refusalOf(ans(null)) === 0 && own.refusalOf(ans(27)) === 27 && own.refusalOf(ans(2)) === 2 && own.refusalOf(ans(27, false)) === null && own.refusalOf(null) === null);
  const e = { o: 1 };
  own.refusedNote(e, 'g', 27, now);
  T('27: every board of his waits, until a week later', own.refusedWait(e, 'g', now + MIN) && own.refusedWait(e, 'w', now + 6 * 864e5) && !own.refusedWait(e, 'g', now + 7 * 864e5 + MIN));
  T('27 while he is in a match still open: a day, not a week, and not at once', own.refusedWait(e, 'g', now + MIN, true) && own.refusedWait(e, 'g', now + 864e5 - MIN, true) && !own.refusedWait(e, 'g', now + 864e5, true));
  own.refusedNote(e, 'w', 0, now + MIN);
  T('a write that lands takes the 27 back (he has the app), and the entry is clean again', !own.refusedWait(e, 'g', now + 2 * MIN) && !('q' in e));
  const f = { o: 1 };
  own.refusedNote(f, 'g', 2, now); own.refusedNote(f, 'g', 2, now);
  T('another code: the first two refusals do not hold him', !own.refusedWait(f, 'g', now + MIN));
  own.refusedNote(f, 'g', 2, now);
  T('the third holds that board for an hour, not the others', own.refusedWait(f, 'g', now + 59 * MIN) && !own.refusedWait(f, 'g', now + 60 * MIN) && !own.refusedWait(f, 'w', now + MIN));
  for (let i = 0; i < 12; i++) own.refusedNote(f, 'g', 2, now);
  T('doubled each time, a day at most', own.refusedWait(f, 'g', now + 1439 * MIN) && !own.refusedWait(f, 'g', now + 1440 * MIN));
  own.refusedNote(f, 'g', null, now);
  T('no answer (HTTP error) changes nothing', f.q.g[1] === 15);
  T('a clock that went back does not hold him for good', !own.refusedWait({ q: { g: [Math.floor(now / MIN) + 9e6, 9, 27] } }, 'g', now));
  T('an entry without marks never waits', !own.refusedWait({ o: 1 }, 'g', now) && !own.refusedWait(undefined, 'g', now));
}

const STUB = String.raw`
const fs = require('fs');
const FX = JSON.parse(fs.readFileSync(process.env.STUB_FIXTURE, 'utf8'));
const byId = {}; for (const b of FX.boards) byId[String(b.id)] = b;
let nextId = 90000;
const resp = (o) => { const t = JSON.stringify(o); return { ok: true, status: 200, text: async () => t, json: async () => o }; };
global.fetch = async (url, init) => {
  const u = String(url);
  if (init && init.method === 'POST') {
    const body = String(init.body || '');
    if (/FindOrCreateLeaderboard/.test(u)) { const id = nextId++; return resp({ result: { result: 1, leaderboard: { leaderBoardID: id, leaderboardid: id } } }); }
    const sid = (/steamid=([0-9]+)/.exec(body) || [])[1], bid = (/leaderboardid=([0-9]+)/.exec(body) || [])[1], code = FX.refuse[sid] || 1;
    if (/SetLeaderboardScore/.test(u)) fs.appendFileSync(process.env.STUB_LOG, JSON.stringify({ sid, bid, code }) + '\n');
    return resp({ result: { result: code } });
  }
  if (/CheckAppOwnership/.test(u)) return resp({});
  if (/GetLeaderboardsForGame/.test(u)) return resp({ response: { leaderboards: FX.boards.map(b => ({ id: b.id, name: b.name, entries: b.entries.length })) } });
  if (/GetLeaderboardEntries/.test(u)) {
    const b = byId[/leaderboardid=([0-9]+)/.exec(u)[1]];
    let ents = b ? b.entries : [];
    const around = /RequestAroundUser/.test(u) ? /steamid=([0-9]+)/.exec(u)[1] : null;
    if (around) ents = ents.filter(e => String(e.steamID) === around);
    const rs = /rangestart=([0-9]+)/.exec(u);
    if (!around && rs && Number(rs[1]) > 1) ents = [];
    return resp({ leaderboardEntryInformation: { leaderboardEntries: ents.map(e => ({ steamID: String(e.steamID), score: e.score | 0, detailData: '' })) } });
  }
  return resp({});
};
`;
const SALT = 's', pidReal = (s) => require('crypto').createHmac('sha256', SALT).update(String(s)).digest('hex').slice(0, 16);
const GRANT_ID = '70', WALL_ID = '71';
const sidAt = (i) => '7656119800020' + String(1000 + i);
// runs the real main() once; st = { classic, supporters } (objects) -> { log, out, st } with the state files as the run left them
function run(st, refuse, sids, script) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'refused-writes-'));
  try {
    fs.writeFileSync(path.join(dir, 'stub.js'), STUB);
    fs.writeFileSync(path.join(dir, 'fx.json'), JSON.stringify({ refuse, boards: [
      { id: 1000, name: 'shard_0', entries: [] }, { id: 1001, name: 'shard_1', entries: [] }, { id: 5, name: 'progress', entries: sids.map((s, i) => ({ steamID: s, score: 9000 - i })) },
      { id: 8, name: 'cp_bank', entries: [] }, { id: 6, name: 'rating', entries: [] }, { id: 9, name: 'points', entries: [] }, { id: +GRANT_ID, name: 'grant_box', entries: [] }, { id: +WALL_ID, name: 'supporter_wall', entries: [] }, { id: 72, name: 'supporter_optout', entries: [] }] }));
    const logPath = path.join(dir, 'post.log'); fs.writeFileSync(logPath, '');
    for (const k of Object.keys(st)) fs.writeFileSync(path.join(dir, k + '.json'), JSON.stringify(st[k]));
    const base = Object.assign({}, process.env);
    for (const k of Object.keys(base)) if (/^(PT_MODE|STRICT_BOARDS|APPLY_MMR|DEMO_APPID|CLASSIC_APPID|SUPPORTER_DLC_APPID|RANKED_LB|LP_LB|XP_LB|LEDGER_SHARDS|GITHUB_STEP_SUMMARY|CLASSIC_CLEAR|[A-Z0-9_]+_FILE)$/.test(k)) delete base[k];
    const r = spawnSync(process.execPath, ['-r', path.join(dir, 'stub.js'), script || path.join(ROOT, 'validate.js')], { encoding: 'utf8', cwd: dir, timeout: 120000, maxBuffer: 1 << 26, env: Object.assign(base, {
      STEAM_PUBLISHER_KEY: 'k', APPID: '1', LB_PREFIX: 'shard_', RANKED_LB: 'rating', LP_LB: 'points', XP_LB: 'progress', STATE_SALT: SALT, SEASON_NOW: '2026-10-01T00:00:00Z',
      STUB_FIXTURE: path.join(dir, 'fx.json'), STUB_LOG: logPath, CONCURRENCY: '1', STRICT_BOARDS: '0', LEDGER_SHARDS: '2', READ_RETRY_MS: '0' }, st.classic ? { CLASSIC_APPID: '77' } : {}, st.supporters ? { SUPPORTER_DLC_APPID: '78' } : {}) });
    const out = (r.stdout || '') + (r.stderr || ''), next = {};
    for (const k of Object.keys(st)) next[k] = JSON.parse(fs.readFileSync(path.join(dir, k + '.json'), 'utf8'));
    return { code: r.status, out, st: next, log: fs.readFileSync(logPath, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)), quiet: !/lane failed|channel failed/.test(out) };
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} }
}
const nowMin = () => Math.floor(Date.now() / 60000);
const N = CLASSIC.MAX_WRITES_PER_RUN + 5, SIDS = []; for (let i = 0; i < N + 3; i++) SIDS.push(sidAt(i));
const NEW = SIDS.slice(N);   // the new owners sit behind the refused ones
const owners = () => Object.fromEntries(SIDS.map((s) => [pidReal(s), { o: 1, c: nowMin(), n: 0 }]));
const refuseAll = (code) => Object.fromEntries(SIDS.slice(0, N).map((s) => [s, code]));
const lineOf = (r) => (r.out.match(/classic: owners[^\n]*/) || [''])[0];
const wrote = (r) => r.log.filter((l) => l.bid === GRANT_ID && l.code === 1).map((l) => l.sid).sort();
const tried = (r) => r.log.filter((l) => l.bid === GRANT_ID).length;

console.log('=== refused-writes [2] the classic lane, run after run ===');
function classicChain(script) {
  const a = run({ classic: owners() }, refuseAll(27), SIDS, script), b = run(a.st, refuseAll(27), SIDS, script), c = run(b.st, refuseAll(27), SIDS, script);
  return { a, b, c };
}
{
  const { a, b, c } = classicChain();
  T('every run finishes and no lane failed', [a, b, c].every((r) => r.code === 0 && r.quiet), a.out.split('\n').filter((l) => /failed/.test(l)).slice(0, 3).join(' | '));
  T('run 1: the budget goes to the refused ones; the rest is counted as queued', tried(a) === CLASSIC.MAX_WRITES_PER_RUN && wrote(a).length === 0 && / gone 200 queued 8$/.test(lineOf(a)), lineOf(a));
  T('the code is in the log, as a plain line (no warning a run per account)', /result 27 \(no longer owns the app\)/.test(a.out) && !/::warning::classic grant write failed/.test(a.out));
  T('the marks are in classic.json when the run is over', Object.values(a.st.classic).filter((e) => e.q && e.q.g[2] === 27).length === CLASSIC.MAX_WRITES_PER_RUN);
  T('run 2: the marked ones are skipped before the budget, the new owners get their bit', JSON.stringify(wrote(b)) === JSON.stringify(NEW) && tried(b) === 8 && / held 200/.test(lineOf(b)), lineOf(b) + ' ' + tried(b));
  T('run 3: not one refused write is sent', c.log.filter((l) => l.bid === GRANT_ID && l.code !== 1).length === 0, String(tried(c)));
  const week = JSON.parse(JSON.stringify(b.st)); for (const e of Object.values(week.classic)) if (e.q) e.q.g[0] -= own.REFUSED_GONE_MIN + 1;
  const back = Object.assign(refuseAll(27), { [SIDS[0]]: 1 }), d = run(week, back, SIDS);
  T('a week later each is tried once more; one who has the app again gets his bit and loses the mark', d.quiet && wrote(d).includes(SIDS[0]) && !d.st.classic[pidReal(SIDS[0])].q && d.st.classic[pidReal(SIDS[1])].q.g[1] === 2, lineOf(d));
  let st = { classic: owners() }, r = null, got = 0, n = 0;
  for (; n < 5 && !got; n++) { r = run(st, refuseAll(2), SIDS); st = r.st; got = wrote(r).length; }
  T('a refusal with another code does not block the queue for good either (third refusal on: that account waits)', got === 3 && n === 4 && r.quiet, 'run ' + n + ' wrote ' + got);
  T('and that one is a warning with its code', /::warning::classic grant write failed [^\n]* result 2 \(deferred\)/.test(run({ classic: owners() }, refuseAll(2), SIDS).out));
}

console.log('=== refused-writes [3] the supporter lane ===');
{
  const two = SIDS.slice(0, 2), st0 = { supporters: Object.fromEntries(two.map((s) => [pidReal(s), { o: 1, f: 1000, c: nowMin(), w: 0, x: 0 }])) };
  const a = run(st0, { [two[0]]: 27 }, two), b = run(a.st, { [two[0]]: 27 }, two);
  const of = (r, s) => r.log.filter((l) => l.sid === s).map((l) => l.bid).sort().join();
  T('no lane failed', a.quiet && b.quiet && a.code === 0 && b.code === 0, a.out.split('\n').filter((l) => /failed/.test(l)).slice(0, 2).join(' | '));
  T('run 1: the refused owner is tried once (the 27 on the wall holds his grant write too), the other gets both', of(a, two[0]) === WALL_ID && of(a, two[1]) === [GRANT_ID, WALL_ID].sort().join(), of(a, two[0]) + ' / ' + of(a, two[1]));
  T('run 2: nothing is sent for the refused one', of(b, two[0]) === '', of(b, two[0]));
  T('his wall row is not booked as written', !b.st.supporters[pidReal(two[0])].w && b.st.supporters[pidReal(two[1])].w === 1);
}

console.log('=== refused-writes [4] mutations ===');
{
  const { copyRootTree } = require('./root-listing');
  const mutate = (file, from, to) => {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    if (src.split(from).length !== 2) { T('mutation point in ' + file, false, from.slice(0, 80)); return null; }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'refused-mut-'));
    copyRootTree(ROOT, dir, ['.git', 'test', 'node_modules', file]);
    fs.writeFileSync(path.join(dir, file), src.replace(from, () => to));
    return dir;
  };
  const check = (label, file, from, to, code) => {
    const dir = mutate(file, from, to); if (!dir) return;
    try {
      let st = { classic: owners() }, got = 0;
      for (let i = 0; i < 4 && !got; i++) { const r = run(st, refuseAll(code), SIDS, path.join(dir, 'validate.js')); st = r.st; got = wrote(r).length; }
      T(label + ' -> the new owners never get their bit', got === 0, 'wrote ' + got);
    } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} }
  };
  check('the marked ones still take the budget', 'validate.js', "if (ownership.refusedWait(e, 'g', nowMs, seen.has(sid))) { nHeld++; continue; }", "if (budget > 0 && ownership.refusedWait(e, 'g', nowMs, seen.has(sid))) { nHeld++; budget--; continue; }", 27);
  check('no mark is kept', 'validate.js', "          const code = ownership.refusalOf(gw);\n          ownership.refusedNote(e, 'g', code, nowMs);", '          const code = ownership.refusalOf(gw);', 27);
  check('only 27 is handled', 'ownership.js', "  if (!Array.isArray(r) || (r[2] | 0) === 27 || (r[1] | 0) <= REFUSED_FREE) return false;", '  return false;', 2);
}

console.log('=== refused-writes [5] an open match, the clear path, bought back ===');
{
  const H = require('./lib/settle-stub.js');
  for (const k of H.SCRUB.concat(['CLASSIC_APPID', 'SUPPORTER_DLC_APPID', 'CLASSIC_CLEAR'])) delete process.env[k];
  process.env.STATE_SALT = SALT;
  const GR = 70, WALL = 71, pidH = pidReal;
  const gm = (w0, w1) => [0xCF | (1 << 8), 1000, w0 | 0, w1 | 0];
  const rest = (sids, grant) => [{ id: 5, name: 'progress', entries: sids.map((x) => ({ steamID: x, score: 1000 })) }, { id: 6, name: 'rating', entries: [] }, { id: 9, name: 'points', entries: [] }, { id: 8, name: 'cp_bank', entries: [] },
    { id: GR, name: 'grant_box', entries: grant }, { id: WALL, name: 'supporter_wall', entries: [] }, { id: 72, name: 'supporter_optout', entries: [] }];
  const sent = (r, b) => H.setPosts(r, b).map((p) => /steamid=([0-9]+)/.exec(p.body)[1]).sort();
  const A = H.SID(1), B = H.SID(2), C = H.SID(3), D = H.SID(4), two = [A, B].sort().join();
  // A and B play a match that this run settles; C and D are only on the points board
  const ros = [A, B], sc = [900, 500], S = ros.map((x, seat) => ({ sid: x, d: H.rec(0xB2, 2, 777, seat, 0, false, ros, sc) })), R = ros.map((x, seat) => ({ sid: x, d: H.rec(0xB1, 2, 777, seat, seat + 1, seat === 0, ros, sc) }));
  const course = (env, files, script) => {
    const r1 = H.runCron(H.shardBoards(S, rest([A, B, C, D], [])), files, env, script, 'refused');
    const f = H.advance(r1.state, 40 * 60000); delete f.GRANT_FLOOR_FILE;
    return H.runCron(H.shardBoards(S.concat(R), rest([A, B, C, D], [])), Object.assign(f, files), env, script, 'refused');
  };
  const mark = (ageMin, key) => ({ [key]: [nowMin() - ageMin, 1, 27] });
  const classicSeen = (script) => {
    const env = { CLASSIC_APPID: '77', STUB_OWN: JSON.stringify({ [A]: true, [B]: true, [C]: true, [D]: true }) }, e = (q) => Object.assign({ o: 1, c: nowMin(), n: 0 }, q ? { q } : {});
    const at = (age) => course(env, { CLASSIC_FILE: { [pidH(A)]: e(mark(age, 'g')), [pidH(B)]: e(null), [pidH(C)]: e(mark(age, 'g')), [pidH(D)]: e(mark(age, 'g')) } }, script);
    const old = at(25 * 60), young = at(23 * 60);
    return { inRun: Number((old.out.match(/consistent, (\d+) fresh/) || [])[1]) >= 1, old: sent(old, GR).join() === two && !old.state.CLASSIC_FILE[pidH(A)].q && !!old.state.CLASSIC_FILE[pidH(C)].q, young: sent(young, GR).join() === B };
  };
  const supporterSeen = (script) => {
    const e = (q) => Object.assign({ o: 1, f: 1000, c: nowMin(), w: 0, x: 0 }, q ? { q } : {});
    const r = course({ SUPPORTER_DLC_APPID: '78' }, { SUPPORTERS_FILE: { [pidH(A)]: e(mark(25 * 60, 'w')), [pidH(B)]: e(null), [pidH(C)]: e(mark(25 * 60, 'w')) } }, script), st = r.state.SUPPORTERS_FILE;
    return sent(r, WALL).join() === two && sent(r, GR).join() === two && !st[pidH(A)].q && st[pidH(A)].w === 1 && !!st[pidH(C)].q;
  };
  const clearPath = (script) => {
    const dead = []; for (let i = 0; i < N; i++) dead.push(H.SID(1000 + i)); const fresh = [H.SID(5001), H.SID(5002), H.SID(5003)], st = {};
    for (const x of dead) st[pidH(x)] = { o: 0, c: nowMin(), n: 24 }; for (const x of fresh) st[pidH(x)] = { o: 1, c: nowMin(), n: 0 };
    const b = H.shardBoards([], rest(dead.concat(fresh), dead.map((x) => ({ steamID: x, score: 2, details: gm(1 << 7, 1) }))));
    const r1 = H.runCron(b, { CLASSIC_FILE: st }, { CLASSIC_APPID: '77', CLASSIC_CLEAR: '1', STUB_POST_RC: JSON.stringify({ grant_box: 27 }) }, script, 'refused'), s1 = sent(r1, GR);
    const s2 = sent(H.runCron(b, { CLASSIC_FILE: r1.state.CLASSIC_FILE }, { CLASSIC_APPID: '77', CLASSIC_CLEAR: '1' }, script, 'refused'), GR);
    const back = JSON.parse(JSON.stringify(r1.state.CLASSIC_FILE)), k = pidH(s1[0]), had = !!back[k].q; back[k].o = 1; back[k].n = 0;
    const r3 = H.runCron(b, { CLASSIC_FILE: back }, { CLASSIC_APPID: '77' }, script, 'refused');
    const off = H.runCron(b, { CLASSIC_FILE: st }, { CLASSIC_APPID: '77' }, script, 'refused');   // CLASSIC_CLEAR unset
    return { off: sent(off, GR).join() === fresh.slice().sort().join() && / kept 205$/m.test(off.out), first: s1.length === CLASSIC.MAX_WRITES_PER_RUN && s1.every((x) => dead.includes(x)), second: s2.length === 8 && fresh.every((x) => s2.includes(x)), back: had && !sent(r3, GR).includes(s1[0]) && !r3.state.CLASSIC_FILE[k].q, n: s1.length + ' / ' + s2.length };
  };
  const c = classicSeen(), p = clearPath();
  T('the match is in the run', c.inRun);
  T('classic: refused 25 h ago, in an open match -> tried and clean; not in one -> held', c.old);
  T('classic: refused 23 h ago -> held even in a match', c.young);
  T('supporter: the same, the wall row and the bit', supporterSeen());
  T('clear writes: run 1 goes to accounts that lost the app', p.first, p.n);
  T('clear writes: run 2 reaches the new owners', p.second, p.n);
  T('CLASSIC_CLEAR off: not one clear write is sent, the new owners are served in run 1', p.off);
  T('bought back with the bit still on the row: the mark goes, nothing is sent for him', p.back);
  const mut = (label, from, to, caught) => {
    const src = fs.readFileSync(path.join(ROOT, 'validate.js'), 'utf8');
    if (src.split(from).length !== 2) { T('mutation point', false, from.slice(0, 80)); return; }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'refused-mut-'));
    try {
      require('./root-listing').copyRootTree(ROOT, dir, ['.git', 'test', 'node_modules', 'validate.js']);
      fs.writeFileSync(path.join(dir, 'validate.js'), src.replace(from, () => to));
      T('mutation: ' + label + ' -> caught', caught(path.join(dir, 'validate.js')));
    } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} }
  };
  mut('the classic lane knows nobody in a match', 'const seen = new Set(ws);', 'const seen = new Set();', (x) => !classicSeen(x).old);
  mut('the supporter lane knows nobody in a match', 'const seen = new Set((extraSids || []).map(String));', 'const seen = new Set();', (x) => !supporterSeen(x));
  mut('the switch is not read', 'if (!e.o && !C.CLEAR_ON) { nKept++; continue; }', '', (x) => !clearPath(x).off);
  mut('a mark stays when there is nothing to write', 'if (!newMask) { if (e.q) delete e.q; continue; }', 'if (!newMask) continue;', (x) => !clearPath(x).back);
}

console.log('');
if (failN) { console.log('[refused-writes] ' + failN + ' FAIL'); process.exit(1); }
console.log('[refused-writes] all green');
