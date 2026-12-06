'use strict';
// O1152 H3 piece A (2026-12-03): the grant floor -- GRANT_FLOOR_FILE { pid: word 0 }, the grant box's permanent word as this job
// last knew it (validate.js loadGrantFloor header). A grant-box read is a copy that can lag a write made minutes before; every
// grant lane now starts a player's row from the row read | the floor | this run's earlier writes (grantMaskOf), so a lagging copy
// can neither wipe a bit already granted nor make the redeem lane debit a second time for an item already granted.
//   [1] pure: grantMaskFrom -- word 0 = read | floor | this run's write; word 1 = this run's write when there was one, else the read
//   [2] the redeem lane (real job, stubbed Steam): a want for bit 2 whose grant row reads [0, 0] (a lagging copy) while the floor
//       holds bit 2 -> no grant write, no wallet debit; the same run without the floor (the sensitivity control) debits and writes
//   [3] the classic lane: an owner whose row reads only bit 7 while the floor holds bit 9 -> written back with 7 and 9 (and bit 32)
//   [4] the floor itself: every row a lane read joins it (pid keyed, no raw account id), a landed write joins it; PT_MODE writes no
//       floor file (every grant lane is main app only)
//   [5] wiring: every grant-box write site of validate.js starts from grantMaskOf and notes its landed write (grantNote), every
//       grant-box read notes its rows -- counted against test/audit-invariants.js's lanes
//   [M] mutations: the redeem lane or the classic lane back on the read alone -> [2] / [3] red; grantNote a no-op -> [4] red
// Usage: node test/grant-floor.js
const fs = require('fs'), os = require('os'), path = require('path');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB.concat(['CLASSIC_APPID', 'SUPPORTER_DLC_APPID', 'GRANT_FLOOR_FILE'])) delete process.env[k];
process.env.STATE_SALT = 's';
const v = require(H.VALIDATE);

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const J = JSON.stringify;

const A = H.SID(9101), B = H.SID(9102);
const GRANT = 70, REDEEM = 71, CP = 8;
const gmask = (w0, w1) => [(0xCF | (1 << 8)), 1000, w0 | 0, w1 | 0];
const want = (w0) => [(0xCE | (1 << 8)), 1000, w0 | 0, 0];
const boards = (grantRows, extra) => H.shardBoards([], [{ id: 5, name: 'progress', entries: [{ steamID: A, score: 1000 }, { steamID: B, score: 1000 }] }, { id: 6, name: 'rating', entries: [] },
  { id: 7, name: 'points', entries: [] }, { id: CP, name: 'cp_bank', entries: [{ steamID: A, score: 5000 }] },
  { id: GRANT, name: 'grant_box', entries: grantRows }].concat(extra || []));
const postsTo = (r, id, sid) => H.postsOf(r, id, sid);
const floorFile = (floor) => ({ GRANT_FLOOR_FILE: floor });

// ---- [1] pure ----
{
  const f = v.grantMaskFrom;
  const cases = [
    [f([1, 4], 0x300, null), [0x301, 4], 'read | floor, word 1 from the read'],
    [f(null, 0x4, null), [4, 0], 'no row read: the floor alone'],
    [f([1, 4], 0, [0x80, 0]), [0x81, 0], 'this run\'s write: word 0 joins, word 1 is the write\'s (the classic lane cleared it)'],
    [f([0, 0], 0x200, [0x80, 1]), [0x280, 1], 'all three'],
  ];
  const e = cases.filter(([got, wantM]) => J(got) !== J(wantM));
  T('[1] grantMaskFrom: word 0 = read | floor | this run\'s write; word 1 = this run\'s write if any, else the read (' + cases.length + ' cases)', !e.length, J(e));
}

// ---- [2] the redeem lane ----
function redeemCase(floor, script) {
  const r = H.runCron(boards([{ steamID: A, score: 0, details: gmask(0, 0) }], [{ id: REDEEM, name: 'redeem_box', entries: [{ steamID: A, score: 1, details: want(1 << 2) }] }]),
    floor ? floorFile(floor) : null, null, script || null, 'grant-floor');
  return { r, grants: postsTo(r, GRANT, A), debits: postsTo(r, CP, A) };
}
{
  const ctl = redeemCase(null);
  T('[2] control (no floor): the want for bit 2 is granted and 1500 debited (the fixture reaches the redeem lane)',
    ctl.r.code === 0 && ctl.grants.length === 1 && J(ctl.grants[0].details.slice(2)) === J([4, 0]) && ctl.debits.length === 1 && ctl.debits[0].score === 3500,
    J([ctl.grants, ctl.debits]) + ' ' + ctl.r.out.slice(-600));
  const fl = redeemCase({ [v.pid(A)]: 1 << 2 });
  T('[2] the row reads [0, 0] (a lagging copy) but the floor holds bit 2: no grant write, no second debit', fl.r.code === 0 && fl.grants.length === 0 && fl.debits.length === 0,
    J([fl.grants, fl.debits]) + ' ' + fl.r.out.slice(-600));
}

// ---- [3] the classic lane + [4] the floor itself ----
function classicCase(env, script) {
  const r = H.runCron(boards([{ steamID: A, score: 1, details: gmask(1 << 7, 0) }, { steamID: B, score: 1, details: gmask(1 << 4, 0) }]),
    floorFile({ [v.pid(A)]: 1 << 9 }), Object.assign({ CLASSIC_APPID: '3777060', STUB_OWN: J({ [A]: true }) }, env || {}), script || null, 'grant-floor');
  return { r, w: postsTo(r, GRANT, A) };
}
{
  const c = classicCase();
  T('[3] the classic lane: A\'s row reads bit 7 only, the floor holds bit 9 -> written back with 7 + 9 (and the crate bit 32)',
    c.r.code === 0 && c.w.length === 1 && J(c.w[0].details.slice(2)) === J([(1 << 7) | (1 << 9), 1]), J(c.w) + ' ' + c.r.out.slice(-600));
  const fl = c.r.state.GRANT_FLOOR_FILE || {}, raw = c.r.raw.GRANT_FLOOR_FILE || '';
  T('[4] the floor after the run: A = 7 | 9 (read + floor + his write), B = 4 (a row read, nothing written); pid keyed, no raw account id',
    fl[v.pid(A)] === ((1 << 7) | (1 << 9)) && fl[v.pid(B)] === (1 << 4) && raw.indexOf(String(A)) < 0 && raw.indexOf(String(B)) < 0, J(fl));
  // PT_MODE: the playtest / demo apps carry no grant box (the job refuses to run where one exists, lock layer 3) -- a run there
  //   leaves a floor file it finds as it was
  const p = H.runCron(H.shardBoards([], [{ id: 5, name: 'progress', entries: [{ steamID: A, score: 1000 }] }]), floorFile({ [v.pid(A)]: 1 << 9 }),
    { PT_MODE: '1', CLASSIC_APPID: '3777060', STUB_OWN: J({ [A]: true }) }, null, 'grant-floor');
  T('[4] PT_MODE: no grant lane runs, the floor file is left as it was (the seed, not rewritten)', p.code === 0 && p.raw.GRANT_FLOOR_FILE === J({ [v.pid(A)]: 1 << 9 }), String(p.raw.GRANT_FLOOR_FILE) + ' ' + p.out.slice(-300));
}

// ---- [5] wiring: every grant-box write site starts from grantMaskOf, every read and every landed write is noted ----
{
  const src = fs.readFileSync(H.VALIDATE, 'utf8');
  const lanes = ['processRedeems', 'processCampaignGrants', 'processSupporters', 'processClassicOwners'];
  const body = (name) => { const i = src.indexOf('const ' + name + ' = async'); const j = src.indexOf('\n  };\n', i); return i < 0 || j < 0 ? '' : src.slice(i, j); };
  const e = [];
  for (const n of lanes) {
    const b = body(n);
    if (!b) { e.push(n + ': not found'); continue; }
    if (!/grantMaskOf\(/.test(b)) e.push(n + ': no grantMaskOf');
    if ((b.match(/decodeGrantMask\(/g) || []).length !== (b.match(/grantNote\(e\.steamID, m\)/g) || []).length) e.push(n + ': a grant-box read whose rows are not noted');
    if ((b.match(/leaderboardid: gt(?:Lb\.id \|\| gtLb\.ID|Id)/g) || []).length > (b.match(/grantNote\((?:w\.)?sid, newMask\)/g) || []).length) e.push(n + ': a write site without grantNote');
    if (!/grantFloorSave\(\);\s*\n\s*(?:return spSet;\s*)?$/.test(b.trimEnd() + '\n') && !/grantFloorSave\(\);/.test(b)) e.push(n + ': the floor not saved');
  }
  const audit = fs.readFileSync(path.join(H.ROOT, 'audit.js'), 'utf8');
  const listed = (/const GRANT_LANES = Object\.freeze\(\[([^\]]*)\]\)/.exec(audit) || [])[1] || '';
  const missing = lanes.filter((n) => listed.indexOf("'" + n + "'") < 0);
  T('[5] every grant lane (' + lanes.join(' / ') + ') starts a row from grantMaskOf, notes every row it reads and every write that lands, saves the floor; all on audit.js GRANT_LANES',
    !e.length && !missing.length, J(e.concat(missing.map((n) => 'not on GRANT_LANES: ' + n))));
  T('[5] the floor file is persisted by the main job (validate.yml) and named nowhere else', /for f in [^\n]*\bgrant-floor\.json\b/.test(fs.readFileSync(path.join(H.ROOT, '.github', 'workflows', 'validate.yml'), 'utf8')));
}

// ---- [M] mutations ----
{
  const ROOT = H.ROOT.replace(/\\/g, '/');
  const mutant = (pairs) => {
    let m = fs.readFileSync(H.VALIDATE, 'utf8');
    for (const [a, b] of pairs) { if (m.indexOf(a) < 0) throw new Error('mutation anchor missing: ' + a.slice(0, 80)); m = m.split(a).join(b); }
    m = m.replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/__dirname/g, JSON.stringify(ROOT));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grant-floor-mut-')), p = path.join(dir, 'validate.js');
    fs.writeFileSync(p, m);
    return { p, done: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} } };
  };
  const caught = (label, pairs, red) => {
    let mu = null;
    try { mu = mutant(pairs); T('[M] ' + label, red(mu.p)); } catch (e) { bad('[M] ' + label + ': ' + e.message); } finally { if (mu) mu.done(); }
  };
  caught('the redeem lane on the read alone -> [2] debits again', [['const granted = grantMaskOf(w.sid, grantedBy[w.sid]);', 'const granted = grantedBy[w.sid] || [0, 0];']],
    (p) => { const c = redeemCase({ [v.pid(A)]: 1 << 2 }, p); return c.debits.length === 1; });
  caught('the classic lane on the read alone -> [3] drops bit 9', [['const merged = [grantMaskOf(sid, b0)[0] | 0, b0[1] | 0];', 'const merged = [b0[0] | 0, b0[1] | 0];']],
    (p) => { const c = classicCase(null, p); return c.w.length === 1 && !((c.w[0].details[2] | 0) & (1 << 9)); });
  caught('grantNote a no-op -> [4] the floor keeps nothing new', [['if ((was | w0) !== was) { grantFloor[k] = (was | w0) | 0; grantFloorDirty = true; }', '']],
    (p) => { const c = classicCase(null, p); const fl = c.r.state.GRANT_FLOOR_FILE || {}; return fl[v.pid(B)] !== (1 << 4); });
}

console.log(failN ? ('grant-floor: ' + failN + ' FAIL') : 'grant-floor: all ok');
process.exit(failN ? 1 : 0);
