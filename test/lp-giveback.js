'use strict';
// ============================================================
// lp-giveback.js -- the points give-back list (O1326, 2026-12-19; validate.js LP_GIVEBACK_FILE / loadLpGiveback)
// ============================================================
// Ranked versus points taken by mistake, added back by hand-checked rows [pid, match, points]: on top of the row the run leaves,
//   once per player and match, through the settle's own points write.
//   [1] loadLpGiveback: version / channel / season / id / until gate a list, a malformed or repeated row is skipped and counted
//   [2] e2e over the REAL main(): each row once, on top of the run's own settle; the receipt; the marks; the next run nothing
//   [3] the sheets -> the list (tools/lp-giveback-make.js). A run that dies at any step: test/lp-giveback-cut.js
//   [4] the two state files lost one at a time, both gone back to before the payment (a state push that never landed: the
//       receipt on the row stops it), and the round trip over a fallback layer, which carries only the files validate.yml names
//   [5] no rows = the job of before byte for byte: no file / [] / a retired list / an unpayable file give the same posts, state,
//       log and summary
//   [6] waits and gates: no row in the read, fully banned, another season, the season closed, another channel; PER_RUN
//   [7] a failed write lands later, once; the season's decay rows; LP_MAX; the tier line in the log; the dry run
//   [8] wiring pins   [9] mutations   [10] the shipped list file
// Usage: node test/lp-giveback.js
// ============================================================
const { fs, path, os, H, v, PP, T, end, J, NOW, MIN, DAY, LP, F, A, B, S1, S2, S4, S5, S6, P, until, M, M6, listOf, ring, ROWS, OWED, WANT, SIDS, OWED6, settle, PRE, world, withList, to, scores, after, marks, marks2, KEYS, lines, SRC, mutant, run2 } = require('./lib/lp-giveback-world.js');

console.log('-- [1] the loader --');
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lpgb-')), f = path.join(dir, 'g.json');
  const load = (o, ch) => { fs.writeFileSync(f, J(o)); return v.loadLpGiveback(f, ch === undefined ? 'ea' : ch, NOW); };
  const good = listOf(OWED), g = load(good);
  T('[1] a well-formed list: its rows in file order', g.lists.length === 1 && g.bad === 0 && g.lists[0].id === 'lp-a' && g.lists[0].season === 0 && J(g.lists[0].rows) === J(OWED), J(g));
  const gated = [{ v: 2 }, { channel: 'demo' }, { id: 'Bad Id' }, { season: null }, { season: '0' }, { until: new Date(NOW - 15 * DAY).toISOString() }, { until: 'x' }, { until: new Date(NOW + 32 * DAY).toISOString() }];
  T('[1] version / channel / id / season / until (over two weeks past, unreadable, more than 31 days ahead) gate the list', gated.every((x) => !load(listOf(OWED, x)).lists.length) && !load(good, 'demo').lists.length && !load(good, null).lists.length);
  const p1 = P(S1);
  const badRows = [[p1, M(1), 0], [p1, M(1), -5], [p1, M(1), 1.5], [p1, M(1), 501], [p1, M(1), '5'], [p1, 'x', 5], [p1, 7, 5], ['nothex', M(1), 5], [p1.slice(0, 8), M(1), 5], [p1, M(1)], [p1, M(1), 5, 1], 'x', null, [p1, 'decay-', 5], [p1, M(1) + ' ', 5]];
  const b = load(listOf(badRows.concat([[p1, M(1), 5], [p1, 'decay-s0', 500]])));
  T('[1] a malformed row is skipped on its own and counted', b.bad === badRows.length && J(b.lists[0].rows) === J([[p1, M(1), 5], [p1, 'decay-s0', 500]]), J(b));
  const d = load([listOf([[p1, M(1), 5], [p1, M(1), 5]]), listOf([[p1, M(1), 9], [P(S2), M(1), 9]], { id: 'lp-b' })]);
  T('[1] the same player and match again, in the list or in another one: the first counts, the rest skipped and counted', d.bad === 2 && J(d.lists.map((l) => l.rows)) === J([[[p1, M(1), 5]], [[P(S2), M(1), 9]]]), J(d));
  const k6 = load(listOf([[p1, M6(1), 5]])), ov = load(listOf(OWED, { until: new Date(NOW - 1000).toISOString() }));
  T('[1] a key as the turned matches carry it (a six digit type) is taken; a list just ended loads as over', k6.bad === 0 && k6.lists.length === 1 && k6.lists[0].over === false && ov.lists.length === 1 && ov.lists[0].over === true, J([k6, ov.lists.map((l) => l.over)]));
  fs.writeFileSync(f, '{nope');
  T('[1] unreadable / absent file: nothing', !v.loadLpGiveback(f, 'ea', NOW).lists.length && !v.loadLpGiveback(path.join(dir, 'none'), 'ea', NOW).lists.length);
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log('-- [2] a whole run --');
const plain = settle({}, PRE, null);
const A_LP = scores(plain, A)[0];
const paid = settle({}, PRE);
{
  T('[2] baseline: the ranked match alone moves A and B, nobody else', plain.code === 0 && A_LP > 1500 && scores(plain, B)[0] < 1500 && SIDS.every((s) => !to(plain, s).length), J([scores(plain, A), scores(plain, B)]));
  T('[2] each row on top of his points, one write per player (two matches of one player: one write with both)', paid.code === 0 && SIDS.every((s) => J(scores(paid, s)) === J([WANT[s]])), J(SIDS.map((s) => scores(paid, s))) + paid.out.slice(-700));
  T('[2] A and B settle as without the list', J(to(paid, A)) === J(to(plain, A)) && J(to(paid, B)) === J(to(plain, B)));
  const own = settle({}, PRE, listOf(OWED.concat([[P(A), M(51), 9]])));
  T('[2] a player who also settles in this run gets it on top of that settle (one write)', J(scores(own, A)) === J([A_LP + 9]), J(scores(own, A)) + ' ' + A_LP);
  const r1 = PP.receiptOf(to(paid, S1)[0].details, 101), r2 = PP.receiptOf(to(paid, S2)[0].details, 102), keep = PP.receiptOf(to(paid, S1)[0].details, 61);
  T('[2] the receipt: the match\'s entry takes the points back (net 0), carries COMP, is no leave any more; the others stay', r1 && r1.delta === 0 && (r1.flags & F.COMP) && !(r1.flags & F.LEAVE) && keep && keep.delta === 30, J([r1, keep]));
  T('[2] a match that left the ring long ago: an entry of its own, +30 with COMP', r2 && r2.delta === 30 && (r2.flags & F.COMP), J(r2));
  T('[2] the marks: in both state files, every row', J(marks(paid.state)) === J(KEYS) && J(marks2(paid.state)) === J(KEYS), J([marks(paid.state), marks2(paid.state)]));
  T('[2] the lines and the summary row', lines(paid) === 5 && /S?\+10 \(595 -> 605, across a tier line\) \(O1326\)/.test(paid.out) && !/\(1000 -> 1010, across/.test(paid.out) && /points give-back list \(LP_GIVEBACK_FILE, O1326\)[^|]*\| 5 \/ 0; 5 \/ 5 \|/.test(paid.summary), (paid.summary.match(/points give-back[^\n]*/) || [''])[0]);
  const rows2 = after(ROWS, paid), n = settle({ i: 1, rows: rows2 }, paid.state);
  T('[2] the next runs pay nothing again, and A settles on', n.code === 0 && SIDS.every((s) => !to(n, s).length) && to(n, A).length === 1 && lines(n) === 0 && /O1326\)[^|]*\| 0 \/ 0; 5 \/ 5 \|/.test(n.summary), J(SIDS.map((s) => scores(n, s))));
  const n2 = settle({ i: 1, rows: ROWS }, paid.state);
  T('[2] ... nor from a copy of the board behind the payment', n2.code === 0 && to(n2, A).length === 1 && SIDS.every((s) => !to(n2, s).length), J(SIDS.map((s) => scores(n2, s))));
}

console.log('-- [3] the sheets -> the list (tools/lp-giveback-make.js) --');
{
  const mk = require('../tools/lp-giveback-make.js'), TAB = '\t';
  const row = (o) => { const r = Object.assign({ day: '2026-12-18', cause: 'td', pid: P(S1), m: M(101), before: 1010, after: 1000, owed: 10, now: 1000, note: 'x' }, o); if (!('key' in r)) r.key = r.pid + '|' + r.m; return r; };
  const COLS = ['note', 'now', 'owed', 'after', 'before', 'm', 'pid', 'key', 'cause', 'day'];
  const sheet = (rows, cols) => ({ name: 's.tsv', text: '\uFEFF' + [(cols || COLS).join(TAB), '# a remark', ''].concat(rows.map((r) => (cols || COLS).map((c) => r[c]).join(TAB))).join('\r\n') });
  const g = mk.readSheets([sheet([row({}), row({ pid: P(S4), m: M(105), before: 605, after: 595, now: 595 })]), sheet([row({ cause: 'decay', m: 'decay-s0', before: 900, after: 850, owed: 40 })])]);
  const L = mk.toList(g.rows, { id: 'lp-a', season: 0, until });
  T('[3] good sheets (columns in any order, BOM, CRLF, remarks): their rows, loaded whole by the job', !g.faults.length && J(L.rows) === J([[P(S1), M(101), 10], [P(S4), M(105), 10], [P(S1), 'decay-s0', 40]]) && g.notes.length === 1 && (() => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'lpgb-mk-')), p = path.join(d, 'l.json'); fs.writeFileSync(p, J([L])); const x = v.loadLpGiveback(p, 'ea', NOW); fs.rmSync(d, { recursive: true, force: true }); return x.bad === 0 && x.lists.length === 1 && J(x.lists[0].rows) === J(L.rows); })(), J(g));
  T('[3] nothing of the sheets but the pseudonym, the match and the points is in the list', J(Object.keys(L).sort()) === J(['channel', 'id', 'rows', 'season', 'until', 'v']) && L.rows.every((r) => r.length === 3));
  T('[3] where they land: both rows of one player added up, the tier line named', J(mk.landings(g.rows)) === J([{ pid: P(S1), from: 1000, to: 1050, cross: false }, { pid: P(S4), from: 595, to: 605, cross: true }]), J(mk.landings(g.rows)));
  const faulty = [{ day: '12-18' }, { cause: 'T D' }, { pid: P(S1).slice(0, 8) }, { m: '101' }, { key: 'x' }, { owed: 0 }, { owed: 11 }, { owed: '9.5' }, { before: 2000, after: 1000, owed: 501 }, { now: 'x' }];
  T('[3] every kind of fault is named, also the same player and match in two sheets, and a missing column', faulty.every((o) => mk.readSheets([sheet([row(o)])]).faults.length >= 1) && mk.readSheets([sheet([row({})]), sheet([row({})])]).faults.length === 1 && /no column owed/.test(mk.readSheets([sheet([row({})], COLS.filter((c) => c !== 'owed'))]).faults[0]), J(faulty.map((o) => mk.readSheets([sheet([row(o)])]).faults)));
  T('[3] the tool\'s limit is the job\'s', mk.MAX === v.LP_GIVEBACK.MAX);
}

console.log('-- [4] lost state, the fallback round trip --');
{
  const rows2 = after(ROWS, paid);
  const once = (st, rows, label) => { const r = settle({ i: 1, rows }, st); T('[4] ' + label + ': nobody is paid again', r.code === 0 && to(r, A).length === 1 && SIDS.every((s) => !scores(r, s).some((x) => x !== WANT[s])), J(SIDS.map((s) => scores(r, s)))); return r; };
  const a = Object.assign({}, paid.state); delete a.PENDING_WRITES_FILE; once(a, rows2, 'the backlog file lost (the mark in the solo state)');
  const b = Object.assign({}, paid.state); delete b.SOLO_FILE; once(b, rows2, 'the solo state lost (the mark in the backlog)');
  const c = once(PRE, rows2, 'every state file back to before the payment, the board already holds it (the receipt)');
  T('[4] ... the rows are then marked, with nothing written for them', J(marks(c.state)) === J(KEYS) && SIDS.every((s) => !to(c, s).length) && (c.out.match(/is on his row already/g) || []).length === 5, J(marks(c.state)));
  const d6 = settle({}, PRE, listOf(OWED6)), d7 = settle({ i: 1, rows: after(ROWS, d6) }, PRE, listOf(OWED6));
  T('[4] a decay row the same: every state file gone back, its own receipt holds it', J(scores(d6, S6)) === J([6550]) && d7.code === 0 && to(d7, A).length === 1 && !to(d7, S6).length, J([scores(d6, S6), scores(d7, S6)]));
  // the files a fallback layer and the primary hand each other = the ones of the persist loop in validate.yml
  const yml = fs.readFileSync(path.join(H.ROOT, '.github', 'workflows', 'validate.yml'), 'utf8');
  const loops = yml.split('\n').filter((l) => /^\s*for f in [^;]*\.json[^;]*; do\s*$/.test(l));
  const names = loops.length ? loops[0].replace(/^\s*for f in /, '').replace(/; do\s*$/, '').trim().split(/\s+/) : [];
  T('[4] one persist loop in validate.yml, on one line; it names both files that hold the marks', loops.length === 1 && names.includes(path.basename(v.PENDING_WRITES_FILE || 'pending-writes.json')) && names.includes('endless-solo.json'), loops.length + ' ' + names.join(' '));
  const src = H.SRC, fileOf = {};
  for (const m of src.matchAll(/process\.env\.([A-Z0-9_]+_FILE) \|\| '([a-z0-9.-]+\.json)'/g)) fileOf[m[1]] = m[2];
  T('[4] the two files are the ones the job keeps the marks in', fileOf.PENDING_WRITES_FILE === 'pending-writes.json' && fileOf.SOLO_FILE === 'endless-solo.json', J([fileOf.PENDING_WRITES_FILE, fileOf.SOLO_FILE]));
  const carry = (st) => { const o = {}; for (const k of Object.keys(st)) if (names.includes(fileOf[k])) o[k] = st[k]; return o; };
  // paid on the fallback (it took over before the list was paid), handed back to the primary
  const fb = settle({}, carry(PRE)), back = settle({ i: 1, rows: after(ROWS, fb) }, carry(fb.state));
  T('[4] over to the fallback, paid there, back to the primary: once', fb.code === 0 && back.code === 0 && to(back, A).length === 1 && SIDS.every((s) => J(scores(fb, s)) === J([WANT[s]]) && !to(back, s).length), J(SIDS.map((s) => [scores(fb, s), scores(back, s)])));
  // paid on the primary, over to the fallback and back
  const f2 = settle({ i: 1, rows: rows2 }, carry(paid.state)), b2 = settle({ i: 2, rows: after(rows2, f2) }, carry(f2.state));
  T('[4] paid on the primary, over to the fallback and back: never again', to(f2, A).length === 1 && to(b2, A).length === 1 && SIDS.every((s) => !to(f2, s).length && !to(b2, s).length) && J(marks(b2.state)) === J(KEYS));
}

console.log('-- [5] no rows = the job of before --');
{
  // times, and the ages printed from them, differ from run to run: masked the same way on both sides
  const mask = (t) => String(t).replace(/\d{13}/g, 'T').replace(/\b(\d{10}|\d{8})\b/g, 'T').replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, 'T').replace(/\b\d+(\.\d+)? ?(ms|s)\b/g, 'D');
  const face = (r) => J([r.code, r.posts.map((p) => [p.url, p.body]), Object.keys(r.raw).filter((k) => k !== 'LP_GIVEBACK_FILE').sort().map((k) => [k, mask(r.raw[k])]), mask(r.out), mask(r.summary)]);
  const f0 = face(plain);
  for (const [label, list] of [['an empty list ([], as shipped)', []], ['a list with no rows', listOf([])], ['a list that ended over two weeks ago', listOf(OWED, { until: new Date(NOW - 15 * DAY).toISOString() })], ['another channel\'s list', listOf(OWED, { channel: 'demo' })]]) {
    const r = settle({}, PRE, list);
    T('[5] ' + label + ': the posts, every state file, the log and the summary as with no file at all', face(r) === f0, (() => { const x = face(r); let i = 0; while (i < x.length && x[i] === f0[i]) i++; return f0.slice(Math.max(0, i - 80), i + 80) + ' <> ' + x.slice(Math.max(0, i - 80), i + 80); })());
  }
  T('[5] (the comparison sees a payment)', face(paid) !== f0);
}

console.log('-- [6] waits and gates --');
{
  const L6 = listOf(OWED.concat([[P(S5), M(106), 30]]));
  const r = settle({ hide: [S2], ban: [S5] }, PRE, L6);
  T('[6] not on this run\'s points read: waits (never counted from 0); fully banned: waits; the others paid', r.code === 0 && !to(r, S2).length && !to(r, S5).length && J(scores(r, S1)) === J([1010]) && marks(r.state).length === 4 && /2 row\(s\) wait for a later run/.test(r.out), J(marks(r.state)));
  const r2 = settle({ i: 1, rows: after(ROWS, r) }, r.state, L6);
  T('[6] a later run that reads them pays both, once', J(scores(r2, S2)) === J([2530]) && J(scores(r2, S5)) === J([930]) && !to(r2, S1).length, J([scores(r2, S2), scores(r2, S5)]));
  const none = (x) => x.code === 0 && SIDS.every((s) => !to(x, s).length) && !marks(x.state).length && !marks2(x.state).length;
  T('[6] a list of a season to come: nothing, said in the log', (() => { const x = settle({}, PRE, listOf(OWED, { season: 1 })); return none(x) && /season 1 is not the open one/.test(x.out); })());
  const ended = { until: new Date(NOW - 1000).toISOString() }, over = settle({}, PRE, listOf(OWED, ended)), half = settle({ i: 1, rows: after(ROWS, r) }, r.state, listOf(OWED, ended)), done = settle({ i: 1, rows: after(ROWS, paid) }, paid.state, listOf(OWED, ended)), done0 = settle({ i: 1, rows: after(ROWS, paid) }, paid.state, null);
  T('[6] a list that ended with rows unpaid: nothing written, every one of them named in a warning', none(over) && /::warning::points give-back lp-a: ended with 5 row\(s\) never paid/.test(over.out) && OWED.every((x) => over.out.includes(x[0].slice(0, 8) + ' ' + x[1] + ' +' + x[2])) && /ended with 1 row\(s\) never paid/.test(half.out) && !to(half, S2).length, over.out.slice(-400));
  T('[6] ... ended with every row paid: silent', J(done.posts.map((p) => p.body)) === J(done0.posts.map((p) => p.body)) && !/points give-back/.test(done.out + done.summary));
  const close = v.seasonPhaseAt(Date.parse('2026-12-20T00:00:00Z')).close;
  T('[6] the season of the list has a close on the calendar', close > 0, String(close));
  const env = (t) => ({ SEASON_NOW: new Date(t).toISOString() });
  const shut = settle({}, PRE, undefined, env(close + MIN));
  T('[6] a minute before the close: paid; from the close on: nothing, and the rows left are named', SIDS.every((s) => J(scores(settle({}, PRE, undefined, env(close - MIN)), s)) === J([WANT[s]])) && none(shut) && /ended with 5 row\(s\) never paid/.test(shut.out));
  const open1 = v.seasonPhaseAt(Date.parse('2026-12-20T00:00:00Z')).nextOpen, S1B = [{ id: 77, name: 'points_s1', entries: Object.keys(ROWS).map((s) => ({ steamID: s, score: 500, details: [] })) }];
  const next = H.runCron(world({}).concat(S1B), withList(PRE, undefined), env(open1 + 60 * MIN), null, 'lp-giveback');
  T('[6] in the next season: neither the old board nor the new one is written for them, the rows left are named', open1 > close && next.code === 0 && SIDS.every((s) => !to(next, s).length && !H.postsOf(next, 77, s).length) && !marks(next.state).length && /ended with 5 row\(s\) never paid/.test(next.out), next.out.slice(-500));
  const pt = settle({}, PRE, undefined, { PT_MODE: '1', DEMO_APPID: '1' });
  T('[6] the demo / playtest job: nothing', SIDS.every((s) => !to(pt, s).length) && !/points give-back/.test(pt.out), pt.out.slice(-300));
}

console.log('-- [7] failed write, decay rows, the top, the dry run --');
{
  const bad = settle({}, PRE, undefined, { STUB_FAIL_POST: J({ points: 503 }) });
  const r2 = settle({ i: 1 }, bad.state);
  T('[7] the board refuses the write: it waits with the mark, the next run sends the same value, once', J(marks(bad.state)) === J(KEYS) && SIDS.every((s) => J(scores(r2, s)) === J([WANT[s]])) && lines(r2) === 0, J(SIDS.map((s) => scores(r2, s))));
  const D = PP.DECAY_MH | 0, lpd = (r) => PP.lpDetailsOf(to(r, S1)[0].details).ring;
  const drows = Object.assign({}, ROWS, { [S1]: { s: 6500, d: ring([61, 30], [D, -90, F.LEAVE]) } });
  const d1 = settle({ rows: drows }, PRE, listOf([[P(S1), 'decay-a', 50]]));
  const e1 = PP.receiptOf(to(d1, S1)[0] && to(d1, S1)[0].details, D);
  T('[7] a decay row: on the season\'s one decay entry (net -40), which stays what it is (LEAVE kept)', J(scores(d1, S1)) === J([6550]) && e1 && e1.delta === -40 && (e1.flags & F.LEAVE) && (e1.flags & F.COMP), J(e1));
  const d2 = settle({ i: 1, rows: after(drows, d1) }, d1.state, [listOf([[P(S1), 'decay-a', 50]]), listOf([[P(S1), 'decay-b', 40]], { id: 'lp-b' })]);
  const ds = lpd(d1);
  T('[7] ... and leaves one of its own (0 points, COMP + VOID: not counted as a match)', ds.length === 3 && ds[0].delta === 0 && (ds[0].flags & F.COMP) && (ds[0].flags & F.VOID) && PP.placementOf(to(d1, S1)[0].details).n === 1, J(ds));
  T('[7] a second list\'s decay row is paid as well, the first not again', J(scores(d2, S1)) === J([6590]), J(scores(d2, S1)));
  const top = Object.assign({}, ROWS, { [S1]: { s: PP.LP_MAX - 4, d: ring([101, -10]) } });
  const t1 = settle({ rows: top }, PRE);
  T('[7] never over LP_MAX, the receipt says what went on', PP.LP_MAX > 0 && J(scores(t1, S1)) === J([PP.LP_MAX]) && PP.receiptOf(to(t1, S1)[0].details, 101).delta === -6, J(scores(t1, S1)));
  const dry = settle({}, PRE, undefined, { APPLY_MMR: '0' });
  T('[7] the dry run prints the rows, writes and marks nothing', lines(dry) === 5 && !H.setPosts(dry, LP).length && !marks(dry.state).length && !marks2(dry.state).length);
  const many = []; for (let i = 0; i < v.LP_GIVEBACK.PER_RUN + 3; i++) many.push([P(S2), M(9000 + i), 1]);
  const m1 = settle({}, PRE, listOf(many)), m2 = settle({ i: 1, rows: after(ROWS, m1) }, m1.state, listOf(many));
  T('[7] at most PER_RUN rows a run, the rest by the next one', J(scores(m1, S2)) === J([2500 + v.LP_GIVEBACK.PER_RUN]) && J(scores(m2, S2)) === J([2500 + many.length]), J([scores(m1, S2), scores(m2, S2)]));
  const pr = { x: { lg: { a: NOW - v.LP_GIVEBACK.KEEP_MS - 1, b: NOW - DAY } }, y: { lg: { a: 5 } }, z: { lg: 'bad' } };
  v.prunePendingWrites(pr, NOW);
  T('[7] a mark outlives any list (KEEP_MS > MAX_LIFE_MS), then goes', J(pr) === J({ x: { lg: { b: NOW - DAY } } }) && v.LP_GIVEBACK.KEEP_MS > v.LP_GIVEBACK.MAX_LIFE_MS, J(pr));
}

console.log('-- [8] wiring --');
{
  const iStep = SRC.indexOf('const G = loadLpGiveback(LP_GIVEBACK_FILE, KEY_CHANNEL, nowMs);');
  const iDry = SRC.indexOf("if (!APPLY_MMR) { console.log('APPLY_MMR=0 dry-run, nothing written'); return; }", iStep);
  const iAhead = SRC.indexOf('lpPlanned[sid] = lpLayAhead(', iStep), iMark = SRC.indexOf('(e.lg = e.lg || {})[m] = nowMs;', iStep), iSave = SRC.indexOf('  saveSettled(true);', iStep);
  T('[8] after the settle loop, before the dry-run return; the marks right after the writes are laid ahead, before the save', iStep > 0 && SRC.indexOf('scRestore(', iStep) < 0 && iStep < iDry && iDry < iAhead && iAhead < iMark && iMark < iSave, [iStep, iDry, iAhead, iMark, iSave].join(' '));
  T('[8] nothing saves the backlog between the write laid ahead and its mark', !/savePendingWrites\(|saveBacklogEarly\(|saveEarlyMarks\(|await /.test(SRC.slice(iAhead, iMark).replace(/\/\/[^\n]*/g, '')));
}

console.log('-- [9] mutations --');
mutant("(soloState.lg = soloState.lg || {})[p + '|' + m] = 1;", '', 'no second mark: the backlog lost, a copy behind', (p) => {
  const a = run2(p, PRE), st = Object.assign({}, a.state); delete st.PENDING_WRITES_FILE;
  return SIDS.some((s) => scores(run2(p, st, ROWS), s).length > 0);
});
mutant('if (rc && (rc.flags & RECEIPT_F.COMP)) {', 'if (false) {', 'the receipt not asked: the state gone back', (p) => scores(run2(p, PRE, after(ROWS, paid)), S1)[0] === 1020);
mutant('return h | 0; };', 'return pointsPlan.DECAY_MH | 0; };', 'the decay rows sealed on the season\'s one entry: a second one read as paid', (p) => {
  const dr = Object.assign({}, ROWS, { [S1]: { s: 6500, d: ring([PP.DECAY_MH | 0, -90, F.LEAVE]) } });
  const a = run2(p, PRE, dr, listOf([[P(S1), 'decay-a', 50]]));
  return !to(run2(p, a.state, after(dr, a), listOf([[P(S1), 'decay-b', 40]], { id: 'lp-b' })), S1).length;
});
mutant('if (seal !== mh) noteReceipt(', 'if (false) noteReceipt(', 'a decay row without its own receipt: the state gone back', (p) => {
  const L6 = listOf(OWED6), a = run2(p, PRE, ROWS, L6);
  return scores(run2(p, PRE, after(ROWS, a), L6), S6)[0] === 6600;
});
mutant('if (!fit || seen.has(k)) { bad++; continue; }', 'if (!fit) { bad++; continue; }', 'one key listed twice paid twice', (p) => scores(run2(p, PRE, ROWS, listOf([[P(S1), M(101), 10], [P(S1), M(101), 10]])), S1)[0] === 1020);
mutant('noteReceipt(sid, mh, nv - was, RECEIPT_F.COMP,', '(() => {})(sid, mh, nv - was, RECEIPT_F.COMP,', 'no receipt: a copy behind the payment is taken for his row', (p) => {
  const a = run2(p, PRE, ROWS, listOf([[P(A), M(51), 9], [P(S2), M(102), 30]]));
  return !PP.receiptOf(to(a, S2)[0].details, 102);
});
mutant('if (!lpBoardId || L.season !== seasonId) {', 'if (!lpBoardId) {', 'a list of a season to come paid into this one', (p) => scores(run2(p, PRE, ROWS, listOf(OWED, { season: 1 })), S1)[0] === 1010);
mutant('if (L.over || (L.season < seasonId) || (L.season === seasonId && !ph.open)) {', 'if (L.over || (L.season < seasonId)) {', 'paid after the close', (p) => scores(settle({}, PRE, undefined, { SEASON_NOW: new Date(v.seasonPhaseAt(Date.parse('2026-12-20T00:00:00Z')).close + MIN).toISOString() }, p), S1)[0] === 1010);
mutant('if (!sid || (bans && bans.has(sid))) { waitL++; continue; }   // not on this run\'s points read', 'if (!sid) { waitL++; continue; }   //', 'a fully banned account paid', (p) => to(settle({ ban: [S1] }, PRE, undefined, null, p), S1).length === 1);
mutant('const over = !(until > nowMs);', 'const over = false;', 'a list past its until still paid', (p) => scores(run2(p, PRE, ROWS, listOf(OWED, { until: new Date(NOW - 1000).toISOString() })), S1)[0] === 1010);

console.log('-- [10] the shipped list file --');
{
  const file = path.join(H.ROOT, 'lists', 'lp-giveback.json'), j = JSON.parse(fs.readFileSync(file, 'utf8')), lists = Array.isArray(j) ? j : [j];
  const live = lists.filter((L) => Date.parse(String(L.until || '')) > NOW);
  T('[10] every live list loads whole: no row malformed or listed twice', live.every((L) => { const g = v.loadLpGiveback(file, 'ea', NOW).lists.find((x) => x.id === L.id); return g && g.rows.length === L.rows.length; }) && v.loadLpGiveback(file, 'ea', NOW).bad === 0);
  T('[10] every list ends before its season closes, and none is live more than 14 days ahead', lists.every((L) => { const t = Date.parse(String(L.until || '')), c = v.seasonPhaseAt(NOW).id === L.season ? v.seasonPhaseAt(NOW).close : null; return t > 0 && (c == null || t <= c) && t <= NOW + 14 * DAY; }));
  T('[10] list ids are unique', new Set(lists.map((L) => L.id)).size === lists.length);
}

end('lp-giveback');
