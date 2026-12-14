'use strict';
// O1224 (2026-12-06; the user asked that boards added later, and the old ones, never get this kind of fault again): every place this repo reads, writes or deletes a leaderboard row is
// registered, with how a copy of the board behind a write is handled. Steam answers a read from one of several copies of a board;
// a copy can be minutes behind a write, and a bulk read's pages can come from different copies (a player read as "no row"). A read
// that feeds a write (a base, a best to beat, a mask to OR into) or an act that cannot be undone (a delete, a verdict kept for good)
// went wrong on such a copy: XP / CP lost (O1220), endless bests sent backwards, a redeem charged twice, a new save deleted (O1224).
// Signatures (test/lib/board-io-sites.js): file | kind | enclosing function | what the call names -- they survive line moves and
// unrelated edits, and change when the call does. The registry: test/fixtures/board-io.json.
//   [1] every site of every tracked .js outside test/ is registered, as many times as it occurs; nothing registered that is gone
//   [2] every entry has a class and a note; a guarded entry names its guard; an accepted one says why
//   [3] every guard's protection is in the source (the calls that keep / lay / re-read)
//   [4] mutants: a new read added without registering it -> [1] red; each guard's protection taken away -> [3] red
// To register a new site: run this test, copy the signature it prints into test/fixtures/board-io.json with its class (inbox /
// readonly / state / derived / guard + guard key / accepted + why / ops / def) and n; a read that feeds a write needs a guard (see
// GUARDS below and the O1224 plan) or a written reason it does not.
const fs = require('fs'), path = require('path');
const S = require('./lib/board-io-sites.js');
const ROOT = S.ROOT;
const REG = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'board-io.json'), 'utf8'));
const CLASSES = {
  inbox: 'a client-written box, read as input; nothing written back from it',
  readonly: 'read to name, gate or decide; not the base of a write',
  state: 'the value written comes from this job\'s own state files / tables (a read, if any, only skips an unchanged write)',
  derived: 'recomputed every run from maps a guard covers',
  guard: 'a read behind this job\'s writes cannot cost a player: see the guard key',
  accepted: 'known and accepted, the note says why',
  ops: 'an ops tool run by hand',
  def: 'the read / write helpers themselves',
};
// the protections, each by the source lines that must stay in validate.js (the behaviour tests with mutants are named)
const GUARDS = {
  lp: { test: 'test/stale-lp-read.js', must: ['function lpReadStale(row, last) {', 'const lpFresh = '] },
  row: { test: 'test/stale-xp-cp-read.js', must: ['const rowFresh = (f, sid, val, label) => {', "      const v2 = rowFresh('xw', sid, xp[sid] == null ? null : xp[sid], 'xp board');"] },
  eb: { test: 'test/stale-endless-read.js', must: ['        { const l = ebLastOf(sid, name); if (l && (row == null || row < (l.v | 0))) {', '    await ebLastLay(byName);   // O1224: the last landed bests first (a read behind them takes them)', '      ebLastKeep(k, name, w.s);   // O1224 (before the return below: most landed writes have no waiting write)', '          if (dC) ebLastDrop(sidC, dC.name);'] },
  lane: { test: 'test/stale-campaign-read.js', must: ["        laneLastLay(st, best, box.ents, 'ce' + dif, nowMs, 'campaign endless ladder d' + dif);", "        laneLastLay(sst, best, box.ents, 'cs' + dif, nowMs, 'campaign story ladder d' + dif);", "        laneLastLay(st, best, box.ents, 'rf', nowMs, 'rfduo ladder');"] },
  grant: { test: 'test/grant-floor.js', must: ['  const grantMaskOf = (sid, read) => grantMaskFrom(read, grantFloor[pid(String(sid))] | 0, grantSeen[String(sid)]);', '  const grantNote = (sid, mask) => {', '  const grantFloorSave = () => { if (grantFloorDirty) { saveGrantFloor(grantFloor); grantFloorDirty = false; } };', '        const granted = grantMaskOf(w.sid, grantedBy[w.sid]);'] },   // O1152 H3 piece A (the grant floor)
  mute: { test: 'test/stale-delete-guards.js', must: ['          if (!(await muteSame(w.sid))) continue;   // O1224', '          if (!(await muteSame(d.sid))) continue;   // O1224'] },
  cup: { test: 'test/stale-delete-guards.js', must: ['      if (cupEdition(wk) >= 1 && seasonNowMs() < cupWeekStart(cupNextWeek(wk)) + CUP_SETTLE_LAG_MS) {'] },
  carry: { test: 'test/cup-rules.js', must: ["scoremethod: 'KeepBest', format: 'json' }, r.det || []);", '          for (const r of cupMergeRows(lists, cy.x)) if (best[r.sid] == null || (best[r.sid] | 0) < (r.score | 0)) {', '      const m = cupMergeRows(lists, cy.x);'] },   // O1242
  hall: { test: 'test/cup-rules.js', must: ['          if (rowsH && completeH) {', '              const fineTwice = f[1] > 0 && nowH - f[1] >= CUP_HALL_RECHECK_MS;', '            const hold = hp.ops.filter(checked);', '            for (const p of ver.del) if (!frozenOf(p) && '] },   // O1242
  savebox: { test: 'test/stale-save-prune.js', must: ['        if (seasonActive.has(String(e.steamID)) || seasonActiveP.has(pid(String(e.steamID)))) { nKept++; continue; }   // O1224: played this season', '        if (!e2 || !h2 || (h2.seasonId | 0) >= (seasonId | 0)) {', '  const pruneLate = () => Date.now() - (Number(RUN.t0) || Date.now()) >= SAVE_PRUNE_STOP_MS;'] },
  evseed: { test: 'test/event-pass.js', file: 'event-pass.js', must: ['                const best = Math.max(e.nr | 0, units), bt = Math.max(e.nk | 0, tier);'] },   // O1115: the seed read of a key the state never had -- read twice SEED_GAP_MS apart, the larger taken
};

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };

// the registry check over a set of sites -> list of problems (empty = fine)
function checkSites(sites, reg) {
  const out = [], count = {};
  for (const s of sites) count[s.sig] = (count[s.sig] || []).concat(s);
  const bySig = {};
  for (const e of reg.sites) bySig[e.sig] = e;
  for (const sig of Object.keys(count)) {
    const e = bySig[sig];
    if (!e) out.push('not registered (' + count[sig].length + 'x): "' + sig + '"  ' + count[sig].map((s) => s.file + ':' + s.line).join(', ') + '\n          ' + count[sig][0].text);
    else if ((e.n | 0) !== count[sig].length) out.push('registered ' + e.n + 'x, found ' + count[sig].length + 'x: "' + sig + '"  ' + count[sig].map((s) => s.file + ':' + s.line).join(', '));
  }
  for (const e of reg.sites) if (!count[e.sig]) out.push('registered but no longer in the code: "' + e.sig + '" (take it out of test/fixtures/board-io.json)');
  return out;
}
function checkEntries(reg) {
  const out = [];
  for (const e of reg.sites) {
    if (!CLASSES[e.class]) out.push('unknown class "' + e.class + '": ' + e.sig);
    if (!e.note || String(e.note).length < 8) out.push('no note: ' + e.sig);
    if (e.class === 'guard' && !GUARDS[e.guard]) out.push('guard entry without a known guard key (' + e.guard + '): ' + e.sig);
    if (e.class === 'accepted' && String(e.note || '').length < 40) out.push('accepted without a reason worth the name: ' + e.sig);
  }
  return out;
}
function checkGuards(src, srcOf) {
  srcOf = srcOf || {};
  const out = [];
  for (const k of Object.keys(GUARDS)) {
    const gsrc = GUARDS[k].file ? (srcOf[GUARDS[k].file] != null ? srcOf[GUARDS[k].file] : fs.readFileSync(path.join(ROOT, GUARDS[k].file), 'utf8')) : src;
    for (const m of GUARDS[k].must) if (gsrc.indexOf(m) < 0) out.push('guard ' + k + ': its protection is gone from ' + (GUARDS[k].file || 'validate.js') + ': ' + m.trim().slice(0, 110));
    if (!fs.existsSync(path.join(ROOT, GUARDS[k].test))) out.push('guard ' + k + ': its behaviour test ' + GUARDS[k].test + ' is missing');
  }
  return out;
}

const SRC = fs.readFileSync(path.join(ROOT, 'validate.js'), 'utf8');
const sites = S.sites(ROOT);
// ---- [1] ----
{
  const p = checkSites(sites, REG);
  T('[1] every board read / write / delete of the repo is registered as often as it occurs (' + sites.length + ' sites, ' + REG.sites.length + ' signatures)', p.length === 0, '\n        ' + p.join('\n        '));
  T('[1] the scan covers every lane file (validate.js, the other jobs, tools/)', ['validate.js', 'sanctions.js', 'seedcap.js', 'feedback.js', 'audit.js', 'grants.js'].every((f) => sites.some((s) => s.file === f)));
}
// ---- [2] ----
{
  const p = checkEntries(REG);
  T('[2] every entry has a known class and a note; guards named; accepted ones say why', p.length === 0, '\n        ' + p.join('\n        '));
  const byClass = REG.sites.reduce((a, e) => (a[e.class] = (a[e.class] | 0) + e.n, a), {});
  console.log('        (sites by class: ' + JSON.stringify(byClass) + ')');
}
// ---- [3] ----
{
  const p = checkGuards(SRC);
  T('[3] every guard\'s protection is in the source, and its behaviour test exists', p.length === 0, '\n        ' + p.join('\n        '));
}
// ---- [4] mutants ----
{
  const anchor = "      const boardRows = mb.ents.map(e => ({ sid: String(e.steamID), until: e.score | 0 }));\n";
  T('[4] (mutant anchor found once)', SRC.split(anchor).length === 2);
  const m1 = SRC.split(anchor).join(anchor + "      const extra = await readBoardAll(muteId, 'a new board nobody registered');\n");
  const p1 = checkSites(S.sites(ROOT, { 'validate.js': m1 }), REG);
  T('[4] mutant (a new bulk read, not registered): [1] goes red and names it', p1.length === checkSites(sites, REG).length + 1 && p1.some((x) => /not registered \(1x\): "validate\.js \| read \| processChatMute \| 'a new board nobody registered'"/.test(x)), p1.join(' | '));
  const m2 = SRC.split(anchor).join(anchor + "      await postForm('/ISteamLeaderboards/DeleteLeaderboardScore/v1/', { key: KEY, appid: APPID, leaderboardid: muteId, steamid: '1', format: 'json' });\n");
  const p2 = checkSites(S.sites(ROOT, { 'validate.js': m2 }), REG);
  T('[4] mutant (one more delete of an already registered kind): [1] goes red on the count', p2.length === checkSites(sites, REG).length + 1 && p2.some((x) => /registered 1x, found 2x: "validate\.js \| delete \| processChatMute/.test(x)), p2.join(' | '));
  for (const k of Object.keys(GUARDS)) {
    const own = GUARDS[k].file ? fs.readFileSync(path.join(ROOT, GUARDS[k].file), 'utf8') : null;
    const m = own == null ? SRC.split(GUARDS[k].must[0]).join('') : SRC;
    const p = checkGuards(m, own == null ? {} : { [GUARDS[k].file]: own.split(GUARDS[k].must[0]).join('') });
    T('[4] mutant (guard ' + k + ': its protection taken away): [3] goes red', p.some((x) => x.indexOf('guard ' + k + ':') === 0));
  }
  const reg2 = JSON.parse(JSON.stringify(REG)); reg2.sites[0].class = 'trust-me';
  T('[4] mutant (an entry with a made-up class): [2] goes red', checkEntries(reg2).length === 1);
}

if (failN) console.log('\n  To register a site: add { "sig": <the signature above>, "n": <how many>, "class": ..., "note": ... } to test/fixtures/board-io.json (classes: ' + Object.keys(CLASSES).join(' / ') + '). A read that feeds a write needs a guard; see the O1224 plan in the game repo (KNIFE_O1224_BOARD_GUARD_PLAN.md).');
console.log('=== ' + (failN === 0 ? 'PASS' : 'FAIL') + ' -- ' + failN + ' fail (board-io-registry) ===');
process.exit(failN === 0 ? 0 : 1);
