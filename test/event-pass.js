'use strict';
// O1115 the event pass (event-pass.js; rules event-plan.js): validate.js gains eight lines -- the require and the switch, one
// note() in each of the four XP credit functions, one fenced count() right after the settle's marks are saved (FU6 2026-12-04
// (B)), one fenced run() before the pulse -- and changes none.
//   (the sections below; added for (B): a match no level of which finished pays nothing; a file there but unreadable stands
//   the lane still; the count line right after saveSettled(true) with every credit call before it, and a late note counted
//   by run() with an error line; over main(): cut right after the count -> nothing counted twice, the rows written later;
//   the rows' time box past -> no event row, the pulse written)
//   [1] note(): records lane / account / key / levels; never throws whatever it is handed (a failure is counted, warned once)
//   [2] run() on a fake job: outside every window with nothing waiting -> no call of any kind, no line logged, nothing saved;
//       in window -> units by mode, the state saved BEFORE the first write, the carrier row once (again only when the numbers
//       move), every moved row written (absolute: units, tier, topped bit); a replayed credit adds nothing; a tier is never
//       taken back (a tier line tuned up); a bad tune -> the shipped numbers + one warning; a failed write waits (and is
//       written by the next run even outside the window); 27 -> a day's wait; dry run -> nothing saved or written; the row cap
//       and the time box leave rows for the next run; an account sealed under another salt is dropped; a throwing board call
//       never leaves run(); EVT_OFF 'hold' (spaces / newline / capitals as pasted) -> counted and saved, no board touched, one
//       line, the rows written by the next run once lifted; an EVT_OFF it does not know -> on, said once; the read back of a
//       key the state never had (FU6 2026-12-06, after O1220): units on his row -> kept, nothing written, no read inside
//       SEED_GAP, the second read adds the larger of the two once (a second copy behind the first keeps the first; one ahead
//       wins); no units -> written this run (the opening stays as fast); a failed read waits; a waiting key takes no row slot
//       (cap 1: the other key written); every state file a run behind (the run replayed) -> never below what he earned
//   [3] wiring (static): four note() calls, one in each XP credit function, each behind EVT_ON and a positive credit and
//       handing locals only; one run(), fenced, behind EVT_ON, right before the pulse; the switch is opt-in (EVT_PASS '1') and
//       off on the playtest / demo job; the credit functions keep their signatures; note()'s body is one try / catch
//   [4] over the REAL main() (offline board stub, the clock pinned): a quick match of four and a friends' room of two
//       - in window, on: event_box rows (quick 60 units = 10 points, the room 36 = 6) + one event_cfg row; every other board
//         write and every other state file the same as the run with the switch off, byte for byte (but for the clock stamps)
//       - out of window (before the start), on: every board write and every state file the same as off, no event file, no
//         event line in the log
//       - in window, on, dry run: no event write, no event file
//       - in window, on, EVT_OFF '1' (the repository secret, the stop with no code push): the run of the switch off, byte for
//         byte; EVT_OFF '' (the secret unset): the run of the switch on; '1\n' (a pasted newline): the stop all the same;
//         'hold': no event write, every other write and state file as off, every row counted and waiting
//       - in window, on, the process cut right after the first event row lands: the next run writes the same absolute rows
//       - the event file alone lost (every other state file kept), the same four play again: their rows (60 on the board)
//         not written, one "BEHIND THE BOARD" warning; a settling run SEED_GAP later writes board + new = 120 once
//         ([M] the wait dropped: written at once in the lost-file run -- caught)
//       - PASS_XP '1' (the live literal), a quick table with a pass friend at the guest seat: event on == off for every write
//         but the event boards' (the friend's pass_xp row included) and every state file but the event one (pass-xp.json
//         included); the three accounts get their event rows, the friend none ([M] the friend noted in passCreditMatch -- caught)
//   [M] mutations: note() throwing inside its fence -> the settle the same as off (that is the point of the fence); the fence
//       removed -> the settle differs (caught); run() throwing -> warned, the settle the same as off; the EVT_ON guards
//       dropped -> the switch-off run writes the event board (caught); EVT_OFF not read -> the stopped run writes it (caught);
//       the value not trimmed -> '1\n' writes it (caught); the hold not read -> the held run writes it (caught)
const fs = require('fs'), os = require('os'), path = require('path');
const H = require('./lib/settle-stub.js');
for (const k of H.SCRUB.concat(['TIERCUT_CARRIER_SID'])) delete process.env[k];
process.env.STATE_SALT = 's';
const EP = require(path.join(H.ROOT, 'event-plan.js'));
const EV = require(path.join(H.ROOT, 'event-pass.js'));
const VSRC = fs.readFileSync(H.VALIDATE, 'utf8');
const PSRC = fs.readFileSync(path.join(H.ROOT, 'event-pass.js'), 'utf8');

let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + detail : '')); } };
const J = JSON.stringify;
const MIN = 60000, HOUR = 3600000, DAY = 86400000;
const E0 = EP.EVENTS[0];
const IN = E0.startMs + 2 * DAY, BEFORE = E0.startMs - 3 * DAY;

// ---- [1] note ----
console.log('[1] note()');
{
  const RUN = {};
  const g = [{ d: [0xB1, 3, 1, 0x1234, 1234, 0, 1, (4 << 1) | 1] }, { d: [0xB1, 3, 1, 0x1234, 1234, 1, 2, (4 << 1)] }];   // four levels reported
  EV.note(RUN, 'mm', '76561198000000001', g, { pf: 4 / 6 });
  EV.note(RUN, 'endless', '76561198000000002', g, { a: 3, tail: { endDepth: 9 }, mult: 0.5 });
  EV.note(RUN, 'room', '76561198000000003', g, { lv: 9 });
  T('[1] records lane, account, key and levels', J(RUN.evNotes) === J([
    { lane: 'mm', sid: '76561198000000001', key: '4660_1234_1', info: { pf: 4 / 6 } },
    { lane: 'endless', sid: '76561198000000002', key: '4660_1234_1', info: { a: 3, b: 9, mult: 0.5 } },
    { lane: 'room', sid: '76561198000000003', key: '4660_1234_1', info: { lv: 9 } }]), J(RUN.evNotes));
  {
    const R0 = {};
    EV.note(R0, 'mm', '76561198000000004', [{ d: [0xB1, 3, 1, 0x1234, 1234, 0, 1, 1] }, { d: [0xB1, 3, 1, 0x1234, 1234, 1, 2, 0] }], { pf: 1 });
    EV.note(R0, 'mm', '76561198000000005', [{ d: [0xB1, 3, 1, 0x1234, 1234, 0, 1, (6 << 1) | 1] }, { d: [0xB1, 3, 1, 0x1234, 1234, 1, 2, 0] }], { pf: 1 });
    T('[1] a match no level of which finished pays nothing (the XP reads an all-zero progress as a legacy full match; the units go by levels played)',
      R0.evNotes[0].info.pf === 0 && R0.evNotes[1].info.pf === 1 && EP.unitsOf(EP.copyCfg(E0), 'mm', R0.evNotes[0].info) === 0, J(R0.evNotes));
    const mf = path.join(H.ROOT, '.mutant-event-pass-zero-' + process.pid + '.js');
    try {
      const anchor = 'x = { pf: lv === 0 ? 0 : (i.pf == null ? 1 : Number(i.pf)) };';
      if (PSRC.indexOf(anchor) < 0) throw new Error('anchor');
      fs.writeFileSync(mf, PSRC.replace(anchor, 'x = { pf: (i.pf == null ? 1 : Number(i.pf)) };'));
      const Rm = {};
      require(mf).note(Rm, 'mm', '76561198000000004', [{ d: [0xB1, 3, 1, 0x1234, 1234, 0, 1, 1] }], { pf: 1 });
      T('[M] the zero-level guard removed: a match no level of which finished pays the full 60 -- caught', EP.unitsOf(EP.copyCfg(E0), 'mm', Rm.evNotes[0].info) === 60);
    } catch (e) { T('[M] the zero-level mutant ran', false, String(e && e.message)); } finally { try { fs.unlinkSync(mf); } catch (e) {} }
  }
  const logs = [], log0 = console.log;
  console.log = (m) => logs.push(String(m));
  let threw = false;
  try {
    const frozen = Object.freeze({});
    EV.note(frozen, 'mm', '1', g, { pf: 1 });                  // cannot record: counted? (frozen: not even that) -- never throws
    EV.note(null, 'mm', '1', g, { pf: 1 });
    EV.note({}, 'endless', '1', null, { tail: { get endDepth() { throw new Error('getter'); } } });
    EV.note({}, 'bot', { toString() { throw new Error('sid'); } }, g, null);
  } catch (e) { threw = true; } finally { console.log = log0; }
  T('[1] never throws whatever it is handed', !threw);
  T('[1] ... and warns once a run (not once per failure)', logs.filter((l) => /event pass: a credit note failed/.test(l)).length === 1, J(logs));
}

// ---- [2] run() on a fake job ----
console.log('[2] run() on a fake job');
const fpid = (s) => require('crypto').createHmac('sha256', 's').update(String(s)).digest('hex').slice(0, 16);
function fakeJob(o) {
  const calls = [], files = { text: o.text || null };
  const sids = {};
  const ctx = {
    RUN: Object.assign({ t0: Date.now() }, o.RUN || {}), nowMs: o.now, apply: o.apply !== false, sandbox: false,
    lr: { json: { response: { leaderboards: o.noBoards ? [] : [{ id: 70, name: 'event_box' }, { id: 71, name: 'event_cfg' }, { id: 72, name: 'cron_pulse' }] } } },
    file: path.join(os.tmpdir(), 'event-pass-test-' + process.pid + '-' + Math.random().toString(36).slice(2) + '.json'),   // a file of its own (removed by done)
    pid: fpid,
    plog: (s) => String(s).slice(-4),
    warn: (m) => calls.push(['warn', m]),
    seal: (s) => { const k = '~' + Buffer.from(String(s)).toString('base64url'); sids[k] = String(s); return k; },
    open: (k) => (o.badSalt ? k : (sids[k] || Buffer.from(String(k).slice(1), 'base64url').toString())),
    save: (t) => { calls.push(['save']); files.text = t; fs.writeFileSync(ctx.file, t); },
    findOrCreateBoard: async (name) => { calls.push(['create', name]); return 99; },
    readBoardAll: async (id) => { calls.push(['read', id]); return { ents: id === 72 ? [{ steamID: '76561198000099999' }] : (o.cfgEnts || []) }; },
    // his row on event_box as the board holds it: o.board = { sid: details } (no entry = no row); o.readFail = the read throws
    readUserEntry: async (id, sid) => { calls.push(['readRow', id, sid]); if (o.readFail) throw new Error('read'); const d = (o.board || {})[sid]; return d ? { steamID: sid, score: 0, detailData: d } : null; },
    decodeDetails: (d) => d,
    postFormDetails: async (p, params, det) => {
      calls.push(['post', params.leaderboardid, params.steamid, params.score, det]);
      if (o.throwPost) throw new Error('net');
      const r = typeof o.post === 'function' ? o.post(params) : 1;
      return { ok: true, status: 200, json: { result: { result: r } } };
    },
    mapPool: async (items, n, fn) => { for (const x of items) await fn(x); },
    KEY: 'k', APPID: 1, CONCURRENCY: 1,
  };
  // the real loadState reads ctx.file: give it the state text through a temp file
  if (files.text != null) fs.writeFileSync(ctx.file, files.text);
  return { ctx, calls, files, done: () => { try { fs.unlinkSync(ctx.file); } catch (e) {} } };
}
async function runJob(o, M) {
  const envKeep = {};
  for (const k of Object.keys(o.env || {})) { envKeep[k] = process.env[k]; process.env[k] = o.env[k]; }
  try { return await runJob0(o, M); } finally { for (const k of Object.keys(envKeep)) { if (envKeep[k] === undefined) delete process.env[k]; else process.env[k] = envKeep[k]; } }
}
async function runJob0(o, M) {
  const f = fakeJob(o);
  const logs = [], log0 = console.log;
  console.log = (m) => logs.push(String(m));
  let R, err = null;
  try { const E = M || EV; const C = o.noCount ? {} : E.count(f.ctx); R = Object.assign({}, C, await E.run(f.ctx)); } catch (e) { err = e; } finally { console.log = log0; f.done(); }
  let st = null; try { st = f.files.text ? JSON.parse(f.files.text) : null; } catch (e) { st = null; }
  return { R, err, calls: f.calls, text: f.files.text, st, logs };
}
const notesOf = (list) => ({ evNotes: list.map(([lane, sid, key, info]) => ({ lane, sid, key, info })) });
const A = '76561198000000011', B = '76561198000000012';
const rowPosts = (r) => r.calls.filter((c) => c[0] === 'post' && c[1] === 70);
const cfgPosts = (r) => r.calls.filter((c) => c[0] === 'post' && c[1] === 71);
(async () => {
  {
    const r = await runJob({ now: BEFORE, RUN: notesOf([['mm', A, 'k1', { pf: 1 }]]) });
    T('[2] outside every window, nothing waiting: no call of any kind, no line logged, nothing saved', !r.err && r.calls.length === 0 && r.logs.length === 0 && r.text == null, J([r.calls, r.logs]));
    const r2 = await runJob({ now: E0.endMs + E0.graceMs, RUN: notesOf([['mm', A, 'k1', { pf: 1 }]]) });
    T('[2] ... the same once the grace is over', !r2.err && r2.calls.length === 0 && r2.logs.length === 0, J([r2.calls, r2.logs]));
  }
  let st1;
  {
    const r = await runJob({ now: IN, RUN: notesOf([['mm', A, 'k1', { pf: 1 }], ['room', B, 'k2', { lv: 3 }], ['bot', B, 'k3', { lv: 0 }]]) });
    const pA = r.st && Object.values(r.st.ev['0']).find((e) => e.u === 60);
    T('[2] in window: units by mode (quick full 60, a room of 3 levels 18, a bot match of 0 levels nothing)',
      !r.err && r.st && J(Object.values(r.st.ev['0']).map((e) => e.u).sort((a, b) => a - b)) === '[18,60]', r.err ? String(r.err) : J(r.st));
    const firstSave = r.calls.findIndex((c) => c[0] === 'save'), firstPost = r.calls.findIndex((c) => c[0] === 'post');
    T('[2] the state is saved before the first write', firstSave >= 0 && firstPost > firstSave, J(r.calls.map((c) => c[0])));
    const rows = rowPosts(r);
    T('[2] both rows written: absolute units as the score, the cell (units, tier, topped) in the details',
      rows.length === 2 && rows.some((c) => c[2] === A && c[3] === 60 && J(EP.cellOf(c[4], 0)) === J({ units: 60, tier: 0, done: false }))
      && rows.some((c) => c[2] === B && c[3] === 18), J(rows));
    const cfg = cfgPosts(r);
    T('[2] the carrier row once, on the pulse\'s carrier account, the numbers in force', cfg.length === 1 && cfg[0][2] === '76561198000099999' && J(EP.cfgDecode(cfg[0][4])) === J(EP.copyCfg(E0)), J(cfg));
    T('[2] nothing waits after the writes; the accounts only sealed in the state', !!pA && !pA.w && !(r.text || '').includes(A) && !(r.text || '').includes(B));
    T('[2] one summary line', r.logs.filter((l) => /^event pass: event 0 open/.test(l)).length === 1, J(r.logs));
    T('[2] the state keys are of the lane\'s own domain (pid(\'evt|\' + account)), never the shared pid; the account dropped once his row landed',
      Object.keys(r.st.ev['0']).sort().join() === [A, B].map((s) => fpid('evt|' + s)).sort().join() && Object.values(r.st.ev['0']).every((e) => !e.s && !e.ns), J(r.st));
    T('[2] a new account: his row read back once before his first write (none there: written as counted)', r.calls.filter((c) => c[0] === 'readRow').length === 2
      && r.calls.findIndex((c) => c[0] === 'readRow') < r.calls.findIndex((c) => c[0] === 'post' && c[1] === 70));
    st1 = r.text;
  }
  {
    // the state lost (the file missing): his row on the board (1000 units, tier 6) is added before the first write -- never written
    //   smaller (the tier stays 6, not the 0 of a fresh state). FU6 2026-12-06 (after O1220: a read can come from a copy of the
    //   board minutes behind a write): units found on the first read -> kept, read again SEED_GAP later, the larger added once
    const GAP = EV.SEED_GAP_MS;
    const rowA = EP.rowEncode([EP.cellPack(1000, 6, false)], 29000000);
    const r = await runJob({ now: IN, board: { [A]: rowA }, RUN: notesOf([['mm', A, 'k1', { pf: 1 }]]) });
    const e1 = r.st && Object.values(r.st.ev['0'])[0];
    T('[2] lost state, first read: units found -> not written yet, what it found kept and saved (units 1000, tier 6, the time)',
      !r.err && rowPosts(r).length === 0 && e1 && e1.ns === 1 && e1.nr === 1000 && e1.nk === 6 && e1.nt === IN && e1.u === 60 && e1.w === 1 && r.R.seedFirst === 1, J([r.R, e1]));
    T('[2] ... the waiting key logged once, read again in 15 min', r.logs.filter((l) => /his row on the board 1000 \(tier 6\) -- read again in 15 min/.test(l)).length === 1, J(r.logs));
    // FU6 2026-12-06: the state behind the board is said loud once a run (a warning: the run's annotations) and counted in the summary
    T('[2] ... the state behind the board: one warning this run, counted in the summary line ("behind the board 1")',
      r.calls.filter((c) => c[0] === 'warn' && /BEHIND THE BOARD/.test(c[1])).length === 1 && r.logs.some((l) => /^event pass: event 0 open.* behind the board 1[ ,]/.test(l)), J([r.calls.filter((c) => c[0] === 'warn'), r.logs.filter((l) => /^event pass: event/.test(l))]));
    const rw = await runJob({ now: IN + GAP - MIN, text: r.text, board: { [A]: rowA }, RUN: {} });
    T('[2] ... a run inside the gap: no read, no write, counted as waiting', !rw.err && rw.calls.every((c) => c[0] !== 'readRow' && !(c[0] === 'post' && c[1] === 70)) && rw.R.seedWait === 1, J([rw.R, rw.calls.map((c) => c[0])]));
    const rs = await runJob({ now: IN + GAP, text: rw.text, board: { [A]: rowA }, RUN: {} });
    const w = rowPosts(rs).find((c) => c[2] === A);
    T('[2] ... the second read SEED_GAP later: the board row added once -> written 1060 at tier 6, never smaller',
      !rs.err && w && w[3] === 1060 && J(EP.cellOf(w[4], 0)) === J({ units: 1060, tier: 6, done: false }) && rs.R.seeded === 1, J([rs.R, w && w[3], w && EP.cellOf(w[4], 0)]));
    const es = rs.st && Object.values(rs.st.ev['0'])[0];
    T('[2] ... the marks of the two reads gone once added', !!es && es.u === 1060 && es.ns === undefined && es.nr === undefined && es.nt === undefined && es.nk === undefined, J(es));
    // the second read from a copy behind the first (no row at all): the larger of the two -- the first read's 1000
    const rb = await runJob({ now: IN + GAP, text: rw.text, board: {}, RUN: {} });
    T('[2] ... the second read finds less (a copy behind the first): the larger of the two -> still 1060', (rowPosts(rb).find((c) => c[2] === A) || [])[3] === 1060, J(rowPosts(rb).map((c) => c[3])));
    // the second read finds more (a write the first copy missed): that one -> 1012 + 60
    const rowA2 = EP.rowEncode([EP.cellPack(1012, 7, false)], 29000010);
    const rm2 = await runJob({ now: IN + GAP, text: rw.text, board: { [A]: rowA2 }, RUN: {} });
    const wm2 = rowPosts(rm2).find((c) => c[2] === A);
    T('[2] ... the second read finds more: that one -> 1072 at tier 7', !!wm2 && wm2[3] === 1072 && EP.cellOf(wm2[4], 0).tier === 7, J(wm2 && [wm2[3], EP.cellOf(wm2[4], 0)]));
    // a first-timer (no units on his row): written this run, no wait -- the event's opening stays as fast as before
    const rf = await runJob({ now: IN, board: {}, RUN: notesOf([['mm', A, 'k1', { pf: 1 }]]) });
    T('[2] a first-timer (no row): one read, written this run, nothing kept for a second read', rowPosts(rf).length === 1 && rowPosts(rf)[0][3] === 60
      && rf.calls.filter((c) => c[0] === 'readRow').length === 1 && Object.values(rf.st.ev['0']).every((e) => e.nt === undefined && e.ns === undefined), J([rf.R, rowPosts(rf)]));
    T('[2] ... and no "behind the board" warning, nothing of it in the summary', rf.calls.every((c) => !(c[0] === 'warn' && /BEHIND THE BOARD/.test(c[1]))) && !rf.logs.some((l) => /behind the board/.test(l)), J(rf.logs));
    {
      const PS = fs.readFileSync(path.join(H.ROOT, 'event-pass.js'), 'utf8'), anchor = 'const seeds = due.filter((p) => entriesOf(p).some((x) => x[1].ns));';
      const mf = path.join(H.ROOT, '.mutant-event-pass-seed-' + process.pid + '.js');
      try {
        if (PS.indexOf(anchor) < 0) throw new Error('anchor');
        fs.writeFileSync(mf, PS.replace(anchor, 'const seeds = []; for (const p of due) for (const x of entriesOf(p)) delete x[1].ns;'));
        const rm = await runJob({ now: IN, board: { [A]: rowA }, RUN: notesOf([['mm', A, 'k1', { pf: 1 }]]) }, require(mf));
        const wm = rowPosts(rm).find((c) => c[2] === A);
        T('[M] the read-back removed: the row is written smaller (60 over the board 1000) -- caught', !!wm && wm[3] === 60);
      } catch (e) { T('[M] the read-back mutant ran', false, String(e && e.message)); } finally { try { fs.unlinkSync(mf); } catch (e) {} }
    }
    {
      // [M] the larger of the two reads dropped (the second read alone): a second read from a copy behind writes him smaller -- caught
      const PS = fs.readFileSync(path.join(H.ROOT, 'event-pass.js'), 'utf8'), anchor = 'const best = Math.max(e.nr | 0, units), bt = Math.max(e.nk | 0, tier);';
      const mf = path.join(H.ROOT, '.mutant-event-pass-max-' + process.pid + '.js');
      try {
        if (PS.indexOf(anchor) < 0) throw new Error('anchor');
        fs.writeFileSync(mf, PS.replace(anchor, 'const best = units, bt = tier;'));
        const rmm = await runJob({ now: IN + GAP, text: rw.text, board: {}, RUN: {} }, require(mf));
        const wmm = rowPosts(rmm).find((c) => c[2] === A);
        T('[M] the larger of the two reads dropped: the copy behind wins, written 60 over the board 1000 -- caught', !!wmm && wmm[3] === 60, J(wmm && wmm[3]));
      } catch (e) { T('[M] the max mutant ran', false, String(e && e.message)); } finally { try { fs.unlinkSync(mf); } catch (e) {} }
    }
    {
      // [M] the wait dropped (the first read's units added at once, as before 12-06): written in the first run -- caught
      const PS = fs.readFileSync(path.join(H.ROOT, 'event-pass.js'), 'utf8'), anchor = 'if (!(Number(e.nt) > 0) && units > 0) {';
      const mf = path.join(H.ROOT, '.mutant-event-pass-wait-' + process.pid + '.js');
      try {
        if (PS.indexOf(anchor) < 0) throw new Error('anchor');
        fs.writeFileSync(mf, PS.replace(anchor, 'if (false) {'));
        const rmw = await runJob({ now: IN, board: { [A]: rowA }, RUN: notesOf([['mm', A, 'k1', { pf: 1 }]]) }, require(mf));
        T('[M] the wait dropped: the first read\'s row written at once (1060 in the first run) -- caught', rowPosts(rmw).length === 1 && rowPosts(rmw)[0][3] === 1060, J(rowPosts(rmw).map((c) => c[3])));
      } catch (e) { T('[M] the wait mutant ran', false, String(e && e.message)); } finally { try { fs.unlinkSync(mf); } catch (e) {} }
    }
    // a waiting key takes no slot of EVT_ROWS_PER_RUN: A waits between his two reads, B (a new credit) is written with the cap at 1
    {
      const rc1 = await runJob({ now: IN + MIN, text: r.text, board: { [A]: rowA }, RUN: notesOf([['mm', B, 'k9', { pf: 1 }]]), env: { EVT_ROWS_PER_RUN: '1' } });
      T('[2] a key between his two reads takes no row slot: cap 1, B written, A still waiting', rowPosts(rc1).length === 1 && rowPosts(rc1)[0][2] === B && rc1.R.seedWait === 1 && !rc1.R.rowsLeft, J([rc1.R, rowPosts(rc1).map((c) => c[2])]));
      const PS = fs.readFileSync(path.join(H.ROOT, 'event-pass.js'), 'utf8'), anchor = 'for (let i = due.length - 1; i >= 0; i--) if (waits.has(due[i])) due.splice(i, 1);';
      const mf = path.join(H.ROOT, '.mutant-event-pass-cap-' + process.pid + '.js');
      try {
        if (PS.indexOf(anchor) < 0) throw new Error('anchor');
        fs.writeFileSync(mf, PS.replace(anchor, '').replace('if (seedWaiting(e, now)) waits.add(p);', 'if (false) waits.add(p);').replace('function rowDue(e, now) { return !!(e && e.w) && !(Number(e.g) > 0 && now - Number(e.g) < GONE_RETRY_MS) && !seedWaiting(e, now); }', 'function rowDue(e, now) { return !!(e && e.w) && !(Number(e.g) > 0 && now - Number(e.g) < GONE_RETRY_MS); }'));
        const rcm = await runJob({ now: IN + MIN, text: r.text, board: { [A]: rowA }, RUN: notesOf([['mm', B, 'k9', { pf: 1 }]]), env: { EVT_ROWS_PER_RUN: '1' } }, require(mf));
        T('[M] the waiting key kept in the row slots: cap 1 taken by A, B left -- caught', rowPosts(rcm).every((c) => c[2] !== B), J(rowPosts(rcm).map((c) => c[2])));
      } catch (e) { T('[M] the cap mutant ran', false, String(e && e.message)); } finally { try { fs.unlinkSync(mf); } catch (e) {} }
    }
    // every state file one run behind (a state push and its cache copy both failed, or a recovery tier from a mirror behind): the
    //   run's match settles again, its credit counted again on top of the row that run wrote -> never below what he earned; the
    //   header says it comes out above (the board alone cannot tell this from the event file alone lost)
    {
      const p1 = await runJob({ now: IN, board: {}, RUN: notesOf([['mm', A, 'k1', { pf: 1 }]]) });
      const landed = (rowPosts(p1).find((c) => c[2] === A) || [])[4];
      const q1 = await runJob({ now: IN + 5 * MIN, board: landed ? { [A]: landed } : {}, RUN: notesOf([['mm', A, 'k1', { pf: 1 }]]) });
      const q2 = await runJob({ now: IN + 5 * MIN + GAP, text: q1.text, board: landed ? { [A]: landed } : {}, RUN: {} });
      const v = (rowPosts(q2).find((c) => c[2] === A) || [])[3];
      T('[2] every state file a run behind (the run replayed): never below what he earned -- comes out ' + v + ' (60 earned; header: above, never below)', !!landed && v >= 60, J([q1.R, q2.R, v]));
    }
    const r2 = await runJob({ now: IN, readFail: true, board: { [A]: rowA }, RUN: notesOf([['mm', A, 'k1', { pf: 1 }]]) });
    const e2 = r2.st && Object.values(r2.st.ev['0'])[0];
    T('[2] the read back fails: his row is not written this run, it waits (still to be read)', !r2.err && rowPosts(r2).length === 0 && e2 && e2.w === 1 && e2.ns === 1 && e2.nt === undefined, J(e2));
    const r3 = await runJob({ now: IN + MIN, text: r2.text, board: { [A]: rowA }, RUN: {} });
    const r4 = await runJob({ now: IN + MIN + GAP, text: r3.text, board: { [A]: rowA }, RUN: {} });
    T('[2] ... the next run reads it (units there: kept), the one SEED_GAP later writes 1060', !r3.err && rowPosts(r3).length === 0 && r3.R.seedFirst === 1
      && rowPosts(r4).length === 1 && rowPosts(r4)[0][3] === 1060, J([rowPosts(r3).map((c) => c[3]), rowPosts(r4).map((c) => c[3])]));
    const r5 = await runJob({ now: IN + MIN + GAP, readFail: true, text: r3.text, board: { [A]: rowA }, RUN: {} });
    const e5 = r5.st && Object.values(r5.st.ev['0'])[0];
    T('[2] ... the second read fails: not written, the first read kept, tried again next run', rowPosts(r5).length === 0 && e5 && e5.ns === 1 && e5.nr === 1000, J(e5));
  }
  {
    // the hold (EVT_OFF 'hold', as a web paste may leave it: spaces, a newline, capitals): counted and saved as ever, no board
    //   touched, one line; lifted -> the next run writes every row (nothing a player earned is lost). A value it does not know -> on, said
    const keep = process.env.EVT_OFF;
    try {
      process.env.EVT_OFF = ' Hold\n';
      const h = await runJob({ now: IN, RUN: notesOf([['mm', A, 'k1', { pf: 1 }], ['room', B, 'k2', { lv: 3 }]]) });
      T('[2] EVT_OFF hold: the units counted and saved (60 / 18), every row waiting, no board read or write, one line',
        !h.err && h.st && J(Object.values(h.st.ev['0']).map((e) => e.u).sort((a, b) => a - b)) === '[18,60]' && Object.values(h.st.ev['0']).every((e) => e.w === 1)
        && h.calls.every((c) => c[0] === 'save') && h.logs.filter((l) => /^event pass: writes held \(EVT_OFF hold\)/.test(l)).length === 1, J([h.calls, h.logs]));
      delete process.env.EVT_OFF;
      const l = await runJob({ now: IN + MIN, text: h.text, RUN: {} });
      T('[2] ... the hold lifted: the next run writes both rows as counted, nothing waits',
        !l.err && rowPosts(l).length === 2 && J(rowPosts(l).map((c) => c[3]).sort((a, b) => a - b)) === '[18,60]' && Object.values(l.st.ev['0']).every((e) => !e.w), J(rowPosts(l)));
      process.env.EVT_OFF = 'hodl';
      const u = await runJob({ now: IN, RUN: notesOf([['mm', A, 'k1', { pf: 1 }]]) });
      T('[2] EVT_OFF of a value it does not know ("hodl"): on (the row written), said once', !u.err && rowPosts(u).length === 1 && u.calls.filter((c) => c[0] === 'warn' && /EVT_OFF "hodl" not understood/.test(c[1])).length === 1, J(u.calls.map((c) => c[0])));
      T('[2] offMode: trimmed and case folded', ['1', ' 1\n', 'HOLD', ' hold ', '', undefined].map((v) => { if (v === undefined) delete process.env.EVT_OFF; else process.env.EVT_OFF = v; return EV.offMode(); }).join('|') === '1|1|hold|hold||');
    } finally { if (keep === undefined) delete process.env.EVT_OFF; else process.env.EVT_OFF = keep; }
  }
  {
    const r = await runJob({ now: IN + HOUR, text: st1, RUN: notesOf([['mm', A, 'k1', { pf: 1 }], ['mm', A, 'k4', { pf: 1 }]]) });
    const eA = r.st && Object.values(r.st.ev['0']).find((e) => e.u >= 60 && e.u !== 18);
    T('[2] a replayed credit (same key) adds nothing; a new one adds', !r.err && eA && eA.u === 120 && r.R.dup === 1 && r.R.credited === 1, J([r.R, eA]));
    T('[2] the carrier row is not written again when the numbers did not move', cfgPosts(r).length === 0 && r.R.cfg === 'same', J(r.R));
  }
  {
    // 600 units = 100 points = tier 3 by the shipped lines; tune the lines up -> the tier stays 3, the next credit keeps it
    const big = JSON.parse(st1); const p = Object.keys(big.ev['0']).find((k) => big.ev['0'][k].u === 60); big.ev['0'][p].u = 600; big.ev['0'][p].t = 3;
    process.env.EVT_TUNE = 'tiers=50,100,150,200,250,300,350,400';
    const r = await runJob({ now: IN, text: J(big), RUN: notesOf([['bot', A, 'k9', { lv: 6 }]]) });
    delete process.env.EVT_TUNE;
    T('[2] a tier line tuned up never takes a tier back', !r.err && r.st.ev['0'][p].u === 624 && r.st.ev['0'][p].t === 3, J(r.st && r.st.ev['0'][p]));
    T('[2] ... and the carrier row carries the tuned numbers', cfgPosts(r).length === 1 && J(EP.cfgDecode(cfgPosts(r)[0][4]).tiers) === J([50, 100, 150, 200, 250, 300, 350, 400]));
    process.env.EVT_TUNE = 'mm=99';
    const r2 = await runJob({ now: IN, RUN: notesOf([['mm', A, 'k1', { pf: 1 }]]) });
    delete process.env.EVT_TUNE;
    T('[2] a bad tune: the shipped numbers, one warning', !r2.err && r2.R.units === 60 && r2.calls.filter((c) => c[0] === 'warn' && /EVT_TUNE refused/.test(c[1])).length === 1, J(r2.calls));
  }
  {
    const r = await runJob({ now: IN, RUN: notesOf([['mm', A, 'k1', { pf: 1 }]]), post: (p) => (p.leaderboardid === 70 ? 5 : 1) });
    const e = r.st && Object.values(r.st.ev['0'])[0];
    T('[2] a failed row write waits (w kept, failure counted)', !r.err && e && e.w === 1 && e.f === 1, J(e));
    const r2 = await runJob({ now: E0.endMs + E0.graceMs + DAY, text: r.text, RUN: {} });
    const e2 = r2.st && Object.values(r2.st.ev['0'])[0];
    T('[2] ... and the next run writes it even outside the window (nothing credited there)', !r2.err && rowPosts(r2).length === 1 && rowPosts(r2)[0][3] === 60 && !e2.w && r2.R.credited === 0, J([r2.calls, e2]));
    const r3 = await runJob({ now: E0.endMs + E0.graceMs + 2 * DAY, text: r2.text, RUN: notesOf([['mm', A, 'k5', { pf: 1 }]]) });
    T('[2] ... after which the job is silent again outside the window (a late note counts nothing)', !r3.err && r3.calls.length === 0 && r3.logs.length === 0, J(r3.calls));
  }
  {
    const r = await runJob({ now: IN, RUN: notesOf([['mm', A, 'k1', { pf: 1 }]]), post: (p) => (p.leaderboardid === 70 ? 27 : 1) });
    const e = r.st && Object.values(r.st.ev['0'])[0];
    T('[2] 27: his row waits a day', !r.err && e && e.w === 1 && Number(e.g) === IN && r.R.gone === 1, J(e));
    const r2 = await runJob({ now: IN + HOUR, text: r.text, RUN: {} });
    T('[2] ... not tried an hour later', !r2.err && rowPosts(r2).length === 0, J(r2.calls));
    const r3 = await runJob({ now: IN + DAY + MIN, text: r.text, RUN: {} });
    T('[2] ... tried again a day later', !r3.err && rowPosts(r3).length === 1, J(r3.calls));
  }
  {
    const r = await runJob({ now: IN, apply: false, RUN: notesOf([['mm', A, 'k1', { pf: 1 }]]) });
    T('[2] dry run: counted, nothing saved, nothing written', !r.err && r.R.credited === 1 && r.text == null && !r.calls.some((c) => c[0] === 'post' || c[0] === 'save'), J(r.calls));
  }
  {
    process.env.EVT_ROWS_PER_RUN = '0';
    const r = await runJob({ now: IN, RUN: notesOf([['mm', A, 'k1', { pf: 1 }], ['mm', B, 'k1', { pf: 1 }]]) });
    delete process.env.EVT_ROWS_PER_RUN;
    T('[2] EVT_ROWS_PER_RUN 0: no row written, both wait', !r.err && rowPosts(r).length === 0 && r.R.rowsLeft === 2 && Object.values(r.st.ev['0']).every((e) => e.w === 1), J(r.R));
    const r2 = await runJob({ now: IN, RUN: Object.assign({ t0: Date.now() - 400000 }, notesOf([['mm', A, 'k1', { pf: 1 }]])) });
    T('[2] past the stop time of the run: no row write starts, it waits', !r2.err && rowPosts(r2).length === 0 && r2.R.rowsLeft === 1, J(r2.R));
  }
  {
    const r = await runJob({ now: IN, badSalt: true, RUN: notesOf([['mm', A, 'k1', { pf: 1 }]]) });
    const e = r.st && Object.values(r.st.ev['0'])[0];
    T('[2] an account sealed under another salt: dropped from the writes (units kept), never retried', !r.err && rowPosts(r).length === 0 && e && e.u === 60 && !e.w && r.R.unsealed === 1, J([r.R, e]));
  }
  {
    const r = await runJob({ now: IN, throwPost: true, RUN: notesOf([['mm', A, 'k1', { pf: 1 }]]) });
    T('[2] a board call that throws never leaves run(); the row waits', !r.err && Object.values(r.st.ev['0'])[0].w === 1, String(r.err));
    const r2 = await runJob({ now: IN, noBoards: true, RUN: notesOf([['mm', A, 'k1', { pf: 1 }]]) });
    T('[2] a board missing from the listing: created, with a warning to provision it ahead', !r2.err && r2.calls.some((c) => c[0] === 'create' && c[1] === 'event_box') && r2.calls.some((c) => c[0] === 'warn' && /provision it ahead/.test(c[1])));
  }
  {
    const r = await runJob({ now: IN, noCount: true, RUN: notesOf([['mm', A, 'k1', { pf: 1 }]]) });
    T('[2] a note the count step never saw: run() counts it with an error line, then writes it (late, never lost)',
      !r.err && r.calls.some((c) => c[0] === 'warn' && /reached the end of the run uncounted/.test(c[1])) && rowPosts(r).length === 1 && rowPosts(r)[0][3] === 60, J(r.calls.map((c) => c[0])));
    const r2 = await runJob({ now: BEFORE, noCount: true, RUN: notesOf([['mm', A, 'k1', { pf: 1 }]]) });
    T('[2] ... outside every window it stays silent (such a note counts nothing anyway)', !r2.err && r2.calls.length === 0 && r2.logs.length === 0, J(r2.calls));
  }
  stage3();
  stage4();
  console.log(failN ? ('\nevent-pass: FAIL x' + failN) : '\nevent-pass: all ok');
  process.exitCode = failN ? 1 : 0;
})().catch((e) => { console.log('  FAIL  threw: ' + (e && e.stack)); process.exitCode = 1; });

// ---- [3] wiring ----
function fnBody(src, head) {
  const i = src.indexOf(head);
  if (i < 0) return null;
  let depth = 0, j = src.indexOf('{', i);
  for (let k = j; k < src.length; k++) { if (src[k] === '{') depth++; else if (src[k] === '}') { depth--; if (depth === 0) return src.slice(j, k + 1); } }
  return null;
}
function stage3() {
  console.log('[3] wiring (static)');
  const calls = VSRC.match(/eventPass\.note\(/g) || [];
  T('[3] four note() calls', calls.length === 4, String(calls.length));
  const HOOK = [
    ['function creditXp(g, matchType, scores, rankOf, xp, changedXp, xpState, leavers, today, progFrac, careerDet, spSet, sk, quitLone) {', "if (EVT_ON && gain > 0) eventPass.note(RUN, 'mm', sid, g, { pf });"],
    ['function creditXpEndless(g, tail, xp, changedXp, spSet, mult) {', "if (EVT_ON && gain > 0) eventPass.note(RUN, 'endless', sid, g, { a: sd, tail, mult });"],
    ['function creditXpPrivateWith(g, rankOf, lv, xp, changedXp, xpState, today, spSet, pv) {', "if (EVT_ON && credited > 0) eventPass.note(RUN, 'room', sid, g, { lv });"],
    ['function creditXpBot(g, lv, xp, changedXp, xpState, today, spSet, lone, signed) {', "if (EVT_ON && credited > 0) eventPass.note(RUN, 'bot', sid, g, { lv });"],
  ];
  for (const [head, line] of HOOK) {
    const body = fnBody(VSRC, head);
    T('[3] ' + head.slice(9, head.indexOf('(')) + ': signature unchanged and its one note() line inside, right after the credit', !!body && body.indexOf(line) >= 0 && body.split('eventPass.note(').length === 2
      && /changedXp\[sid\] = xp\[sid\]; \}\n\s*if \(EVT_ON && (gain|credited) > 0\) eventPass\.note\(/.test(body), head.slice(0, 40));
  }
  const runs = VSRC.match(/eventPass\.run\(/g) || [];
  T('[3] one run() call', runs.length === 1, String(runs.length));
  T('[3] ... fenced, behind EVT_ON, right before the pulse (which stays the run\'s last write)',
    /\n  if \(EVT_ON\) \{ try \{ await eventPass\.run\(\{[^\n]*\} catch \(eE\) \{ ghWarn\([^\n]*\} \}\n  await writePulse\(\);   \/\/ O480: the run reached its end\n  writeRunSummary\(\);\n\}/.test(VSRC));
  T('[3] the switch is opt-in (EVT_PASS \'1\'), off on the playtest / demo job, EVT_OFF the stop',
    VSRC.indexOf("const EVT_ON = process.env.PT_MODE !== '1' && process.env.EVT_PASS === '1' && eventPass.offMode() !== '1', EVENT_PASS_FILE = process.env.EVENT_PASS_FILE || 'event-pass.json';") >= 0);
  const counts = VSRC.match(/eventPass\.count\(/g) || [];
  const cAt = VSRC.indexOf('\n  saveSettled(true);\n  if (EVT_ON) { try { eventPass.count({');
  T('[3] one count() call, fenced, behind EVT_ON, on the line right after saveSettled(true) (the settle\'s marks), before any write of the run',
    counts.length === 1 && cAt > 0 && /\n  saveSettled\(true\);\n  if \(EVT_ON\) \{ try \{ eventPass\.count\(\{[^\n]*\} catch \(eC\) \{ ghWarn\([^\n]*\} \}[^\n]*\n/.test(VSRC));
  // the invariant (FU6 condition 1): every call of a credit function (the only places a note is made) comes before the count line
  const callAt = Array.from(VSRC.matchAll(/\bcreditXp(?:Endless|PrivateWith|Private|Bot)?\(/g)).map((m) => m.index).filter((i) => !/function $/.test(VSRC.slice(i - 9, i)));
  const late = callAt.filter((i) => i > cAt);
  T('[3] every credit call (' + callAt.length + ') is before the count line -- a credit after it would be counted only by run()\'s fallback', callAt.length >= 8 && late.length === 0, String(late.length));
  T('[3] ... and the count line after the last saveSettled(true) and before maintainRating (the first write after the marks)', cAt < VSRC.indexOf('await maintainRating(soloState, ratingTouched);') && cAt > VSRC.lastIndexOf('function creditXpBot('));
  T('[3] nothing else of validate.js names the lane (eventPass: the require, the stop check in the switch line, four notes, count, run)', (VSRC.match(/eventPass\b/g) || []).length === 8 && (VSRC.match(/\bEVT_ON\b/g) || []).length === 7);
  const nb = fnBody(PSRC, 'function note(RUN, lane, sid, g, info) {');
  T('[3] note()\'s whole body is one try / catch (its catch fenced again)', !!nb && /^\{\n  try \{[\s\S]*\n  \} catch \(e\) \{\n    try \{[\s\S]*\} catch \(e2\) \{[^}]*\}\n  \}\n\}$/.test(nb));
}

// ---- [4] over the real main() ----
const PROGRESS = 5, CARRIER = H.SID(7700);
const BOARDS = (recs) => H.shardBoards(recs, [{ id: PROGRESS, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] }, { id: 7, name: 'points', entries: [] },
  { id: 8, name: 'cp_bank', entries: [] }, { id: 70, name: 'event_box', entries: [] }, { id: 71, name: 'event_cfg', entries: [] }]);
const QA = [H.SID(7701), H.SID(7702), H.SID(7703), H.SID(7704)], RA = [H.SID(7711), H.SID(7712)];
function matches() {
  const qs = [6100, 5200, 4300, 3400];
  const S = QA.map((s, seat) => ({ sid: s, d: H.rec(0xB2, 1, 0x7701, seat, 0, false, QA, QA.map(() => 0)) }));
  const R = QA.map((s, seat) => ({ sid: s, d: H.rec(0xB1, 1, 0x7701, seat, seat + 1, seat === 0, QA, qs) }));
  const rS = RA.map((s, seat) => ({ sid: s, d: H.rec(0xB2, 10, 0x7711, seat, 0, false, RA, [500, 300]) }));
  const rR = RA.map((s, seat) => ({ sid: s, d: H.rec(0xB1, 10, 0x7711, seat, seat + 1, seat === 0, RA, [500, 300]) }));
  return { first: S.concat(rS), all: S.concat(R, rS, rR), qKey: H.keyOf(S[0].d), rKey: H.keyOf(rS[0].d) };
}
// the runs of one play: starts, then the results 7 minutes on, then two more runs (a room waits for its pacing)
function play(at, env, script) {
  const m = matches();
  const base = Object.assign({ TIERCUT_CARRIER_SID: CARRIER }, H.clockEnv((at - Date.now()) / 1000), env || {});
  const rs = [];
  let state = null;
  for (const [ms, recs] of [[0, m.first], [7 * MIN, m.all], [7 * MIN, m.all], [7 * MIN, m.all]]) {
    const r = H.runCron(BOARDS(recs), state ? H.advance(state, ms) : null, base, script || null, 'event-pass');
    rs.push(r); state = r.state;
    if (r.code !== 0) break;
  }
  return { rs, last: rs[rs.length - 1], m, at, out: rs.map((x) => x.out).join('') };
}
const settled = (p) => p.rs.every((r) => r.code === 0) && new Set(p.last.state.PROCESSED_FILE || []).has(p.m.qKey) && new Set(p.last.state.PROCESSED_FILE || []).has(p.m.rKey);
const isEvt = (b) => /leaderboardid=7[01](&|$)/.test(b);
const writes = (p) => p.rs.map((r) => r.posts.filter((x) => /SetLeaderboardScore/.test(x.url) && !isEvt(x.body)).map((x) => x.body).sort()).map((x) => J(x)).join('\n');
const evWrites = (p, id) => [].concat(...p.rs.map((r) => H.setPosts(r, id)));
const rawBut = (p) => { const r = Object.assign({}, p.last.raw); delete r.EVENT_PASS_FILE; return H.rawUnclocked(r, p.at); };   // the stamps read around the pinned clock
function mutant(file, pairs) {
  const ROOT = H.ROOT.replace(/\\/g, '/');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'event-pass-mut-'));
  let v = VSRC, e = PSRC;
  for (const [f, good, bad] of pairs) {
    const src = f === 'validate.js' ? v : e;
    if (src.indexOf(good) < 0) throw new Error('mutation anchor missing in ' + f + ': ' + good.slice(0, 80));
    if (f === 'validate.js') v = src.split(good).join(bad); else e = src.split(good).join(bad);
  }
  fs.writeFileSync(path.join(dir, 'event-pass.js'), e.replace(/require\('\.\//g, "require('" + ROOT + '/'));
  v = v.replace("require('./event-pass.js')", "require('" + dir.replace(/\\/g, '/') + "/event-pass.js')").replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/__dirname/g, J(ROOT));
  const p = path.join(dir, 'validate.js'); fs.writeFileSync(p, v);
  return { path: p, done: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (x) {} } };
}
// the run steps of the real-main comparisons clear the settle's age gates by a minute or more (12-09, the pretest flake): a match
//   whose start is exactly as old as a gate -- the pacing gate SANITY_MIN_START_AGE_MS (validate.js `pacingDefer(pend, nowMs,
//   SANITY.MIN_START_AGE_MS)`; the one that held it) or the absence grace ABSENT_GRACE_MS, both 300 s by default -- settles in
//   this run or the next by a fraction of a second: the child reads its clock (nowMs) a little after this file pins it
//   (H.clockEnv((IN - Date.now()) / 1000)), more so on a busy machine. Two runs that should be alike then settle in different
//   runs. Every `[<n> * MIN,` and `step(C)(<n> * MIN,` of this file (the run schedules) -> the ones below the larger gate + 1
//   minute (a step of 0 holds the starts only)
function graceClear(src) {
  const gate = (re) => { const m = re.exec(VSRC); return m ? Number(m[1]) : NaN; };
  const gates = [gate(/ABSENT_GRACE_MS \|\| (\d+)\)/), gate(/SANITY_MIN_START_AGE_MS \|\| (\d+)\)/)], bad = [];
  if (!gates.every((g) => g > 0)) return ['an age gate default not found in validate.js (ABSENT_GRACE_MS / SANITY_MIN_START_AGE_MS)'];
  const grace = Math.max(...gates);
  for (const re of [/\[(\d+) \* MIN, /g, /\bstepC?\((\d+) \* MIN, /g]) for (const x of src.matchAll(re)) if (Number(x[1]) * MIN < grace + MIN) bad.push(x[0] + ' (needs >= ' + ((grace + MIN) / MIN) + ' min)');
  return bad;
}
function stage4() {
  console.log('[4] over the real main()');
  {
    const TSRC = fs.readFileSync(__filename, 'utf8');
    const bad = graceClear(TSRC);
    T('[4] every run step of the real-main comparisons clears the settle\'s age gates (pacing / absence, 300 s) by a minute (a step on a gate settles in one run or the next by the machine\'s load)', bad.length === 0, J(bad));
    const anchor = '[[0, gS], [7 * MIN, gS.concat(gR)]';
    T('[M] the guest-seat schedule put back on the gate (5 minutes, the 12-09 pretest flake) -- caught', TSRC.indexOf(anchor) >= 0 && graceClear(TSRC.replace(anchor, '[[0, gS], [' + 5 + ' * MIN, gS.concat(gR)]')).length === 1, String(TSRC.indexOf(anchor)));
  }
  const off = play(IN), on = play(IN, { EVT_PASS: '1' });
  T('[4] both settle the quick match and the room', settled(off) && settled(on), on.out.slice(-1500));
  const box = evWrites(on, 70), cfg = evWrites(on, 71);
  const scoreOf = (sid) => box.filter((x) => new RegExp('steamid=' + sid + '(&|$)').test(x.body)).map((x) => Number(/score=(-?[0-9]+)/.exec(x.body)[1]));
  T('[4] in window, on: event_box rows -- the quick match 60 units each (10 points), the room 36 (6 points)',
    QA.every((s) => J(scoreOf(s)) === '[60]') && RA.every((s) => J(scoreOf(s)) === '[36]') && box.length === 6, J(QA.concat(RA).map(scoreOf)));
  T('[4] ... one event_cfg row on the carrier, the shipped numbers', cfg.length === 1 && new RegExp('steamid=' + CARRIER + '(&|$)').test(cfg[0].body) && J(EP.cfgDecode(H.postDetails(cfg[0].body))) === J(EP.copyCfg(E0)));
  T('[4] ... every other board write the same as off, byte for byte', writes(on) === writes(off));
  T('[4] ... every other state file the same as off (but for the clock stamps); the event file there, accounts sealed',
    rawBut(on) === rawBut(off) && !!on.last.raw.EVENT_PASS_FILE && QA.concat(RA).every((s) => on.last.raw.EVENT_PASS_FILE.indexOf(s) < 0) && !off.last.raw.EVENT_PASS_FILE);
  const offB = play(BEFORE), onB = play(BEFORE, { EVT_PASS: '1' });
  T('[4] out of window (3 days before the start), on: every board write and every state file the same as off, no event file, no event line',
    settled(onB) && writes(onB) === writes(offB) && evWrites(onB, 70).length + evWrites(onB, 71).length === 0 && H.rawUnclocked(onB.last.raw, BEFORE) === H.rawUnclocked(offB.last.raw, BEFORE)
    && !onB.last.raw.EVENT_PASS_FILE && !/event.pass/i.test(onB.out));
  const dry = play(IN, { EVT_PASS: '1', APPLY_MMR: '0' });
  T('[4] in window, on, dry run: no event write, no event file', dry.rs.every((r) => r.code === 0) && evWrites(dry, 70).length + evWrites(dry, 71).length === 0 && !dry.last.raw.EVENT_PASS_FILE);
  // the stop with no code push (FU6 2026-12-04: the repository secret EVT_OFF on the main workflow): set to 1 -> the run of the
  //   switch off, byte for byte; unset arrives as '' -> the run of the switch on
  const stop = play(IN, { EVT_PASS: '1', EVT_OFF: '1' }), blank = play(IN, { EVT_PASS: '1', EVT_OFF: '' });
  T('[4] in window, on, EVT_OFF \'1\' (the secret stop): every board write and every state file the same as off, no event write, no event file, no event line',
    settled(stop) && writes(stop) === writes(off) && evWrites(stop, 70).length + evWrites(stop, 71).length === 0 && H.rawUnclocked(stop.last.raw, IN) === H.rawUnclocked(off.last.raw, IN)
    && !stop.last.raw.EVENT_PASS_FILE && !/event.pass/i.test(stop.out));
  T('[4] in window, on, EVT_OFF \'\' (the secret unset): the run of the switch on -- the same event rows, the same other writes',
    settled(blank) && evWrites(blank, 70).length > 0 && J(evWrites(blank, 70)) === J(evWrites(on, 70)) && J(evWrites(blank, 71)) === J(evWrites(on, 71)) && writes(blank) === writes(on) && rawBut(blank) === rawBut(on));
  // the same secret pasted with a newline still stops; 'hold' counts and keeps, writes nothing, every other write as off
  const stopNl = play(IN, { EVT_PASS: '1', EVT_OFF: '1\n' }), hold = play(IN, { EVT_PASS: '1', EVT_OFF: 'hold' });
  T('[4] in window, on, EVT_OFF \'1\\n\' (a pasted newline): the stop all the same -- the run of the switch off, no event file',
    settled(stopNl) && writes(stopNl) === writes(off) && evWrites(stopNl, 70).length + evWrites(stopNl, 71).length === 0 && H.rawUnclocked(stopNl.last.raw, IN) === H.rawUnclocked(off.last.raw, IN) && !stopNl.last.raw.EVENT_PASS_FILE);
  const heldRows = (p) => { try { return Object.values(JSON.parse(p.last.raw.EVENT_PASS_FILE).ev['0'] || {}); } catch (e) { return []; } };
  T('[4] in window, on, EVT_OFF \'hold\': no event write, every other board write and state file as off; the event file there, every row counted and waiting; the held line logged',
    settled(hold) && evWrites(hold, 70).length + evWrites(hold, 71).length === 0 && writes(hold) === writes(off) && rawBut(hold) === rawBut(off)
    && heldRows(hold).length > 0 && heldRows(hold).length === heldRows(on).length && heldRows(hold).every((e) => e.w === 1)
    && J(heldRows(hold).map((e) => e.u).sort((a, b) => a - b)) === J(heldRows(on).map((e) => e.u).sort((a, b) => a - b)) && /event pass: writes held \(EVT_OFF hold\)/.test(hold.out));
  // cut right after the first event row lands: the run that settled dies there; the next run writes the rows again, the same
  {
    // the rows wait for the next SETTLING run (the quiet exits carry no event hook): a second quick match of four others
    //   settles in the last runs and takes the waiting rows with it
    const m = matches();
    const QB = [H.SID(7721), H.SID(7722), H.SID(7723), H.SID(7724)];
    const S2 = QB.map((s, seat) => ({ sid: s, d: H.rec(0xB2, 1, 0x7721, seat, 0, false, QB, QB.map(() => 0)) }));
    const R2 = QB.map((s, seat) => ({ sid: s, d: H.rec(0xB1, 1, 0x7721, seat, seat + 1, seat === 0, QB, [6100, 5200, 4300, 3400]) }));
    const base = Object.assign({ TIERCUT_CARRIER_SID: CARRIER, EVT_PASS: '1' }, H.clockEnv((IN - Date.now()) / 1000));
    const rs = []; let state = null;
    const steps = [[0, m.first], [7 * MIN, m.all, { STUB_EXIT_ON: J(['leaderboardid=70(&|$)']) }], [7 * MIN, m.all], [7 * MIN, m.all.concat(S2)], [7 * MIN, m.all.concat(S2, R2)], [7 * MIN, m.all.concat(S2, R2)]];
    for (const [ms, recs, extra] of steps) {
      const r = H.runCron(BOARDS(recs), state ? H.advance(state, ms) : null, Object.assign({}, base, extra || {}), null, 'event-pass-cut');
      rs.push(r); state = r.state;
    }
    const p = { rs, m };
    const by = (sid) => evWrites(p, 70).filter((x) => new RegExp('steamid=' + sid + '(&|$)').test(x.body)).map((x) => Number(/score=(-?[0-9]+)/.exec(x.body)[1]));
    const after = (sid) => [].concat(...rs.slice(2).map((r) => H.setPosts(r, 70))).filter((x) => new RegExp('steamid=' + sid + '(&|$)').test(x.body)).length;
    T('[4] cut after the first event row: a later settling run writes every row of the cut run -- the same absolute values, nothing paid twice',
      rs[1].posts.filter((x) => isEvt(x.body) && /leaderboardid=70/.test(x.body)).length === 1 && QA.every((s) => after(s) >= 1 && by(s).every((v) => v === 60)) && RA.every((s) => after(s) >= 1 && by(s).every((v) => v === 36))
      && QB.every((s) => J(by(s)) === '[60]'), J(QA.concat(RA, QB).map(by)));
  }
  // cut right after the count step (the run dies at the first write after the settle's marks: the first XP row): the next runs
  //   settle nothing again (the marks are on disk), count nothing twice, and a later settling run writes the waiting rows
  const cutAfterCount = (script) => {
    const m = matches();
    const QB = [H.SID(7731), H.SID(7732), H.SID(7733), H.SID(7734)];
    const S2 = QB.map((s, seat) => ({ sid: s, d: H.rec(0xB2, 1, 0x7731, seat, 0, false, QB, QB.map(() => 0)) }));
    const R2 = QB.map((s, seat) => ({ sid: s, d: H.rec(0xB1, 1, 0x7731, seat, seat + 1, seat === 0, QB, [6100, 5200, 4300, 3400]) }));
    const base = Object.assign({ TIERCUT_CARRIER_SID: CARRIER, EVT_PASS: '1' }, H.clockEnv((IN - Date.now()) / 1000));
    const rs = []; let state = null;
    const steps = [[0, m.first], [7 * MIN, m.all, { STUB_EXIT_ON: J(['leaderboardid=' + PROGRESS + '(&|$)']) }], [7 * MIN, m.all], [7 * MIN, m.all.concat(S2)], [7 * MIN, m.all.concat(S2, R2)], [7 * MIN, m.all.concat(S2, R2)]];
    for (const [ms, recs, extra] of steps) {
      const r = H.runCron(BOARDS(recs), state ? H.advance(state, ms) : null, Object.assign({}, base, extra || {}), script || null, 'event-pass-cut2');
      rs.push(r); state = r.state;
    }
    const by = (sid) => [].concat(...rs.map((r) => H.setPosts(r, 70))).filter((x) => new RegExp('steamid=' + sid + '(&|$)').test(x.body)).map((x) => Number(/score=(-?[0-9]+)/.exec(x.body)[1]));
    const st = rs[rs.length - 1].state.EVENT_PASS_FILE;
    const units = st ? Object.values(st.ev['0']).map((e) => e.u).sort((a, b) => a - b) : [];
    return { rs, by, units, QB };
  };
  {
    const c = cutAfterCount();
    T('[4] cut right after the count (the first XP write): the cut run wrote no event row; nothing counted twice (units 36 / 36 / 60 x 8); every row written by a later settling run',
      c.rs[1].posts.filter((x) => /leaderboardid=70(&|$)/.test(x.body)).length === 0 && J(c.units) === J([36, 36, 60, 60, 60, 60, 60, 60, 60, 60])
      && QA.every((s) => J(c.by(s)) === '[60]') && RA.every((s) => J(c.by(s)) === '[36]') && c.QB.every((s) => J(c.by(s)) === '[60]'), J([c.units, QA.concat(RA).map(c.by)]));
    const mu = mutant('validate.js', [['validate.js', '\n  saveSettled(true);\n  if (EVT_ON) { try { eventPass.count(', '\n  saveSettled(true);\n  if (false) { try { eventPass.count(']]);
    try {
      const cm = cutAfterCount(mu.path);
      T('[M] the count line taken away (counting left to the end of the run): the cut run\'s units are lost -- caught', J(cm.units) !== J(c.units) && QA.every((s) => cm.by(s).length === 0), J(cm.units));
    } finally { mu.done(); }
  }
  {
    // the event file alone lost over the real main() (FU6 2026-12-06, after O1220): a play settles and writes its rows; then only
    //   event-pass.json goes missing and the same four play a second quick match -> their rows (60 each) are on event_box, this
    //   state never had them: nothing written, one "BEHIND THE BOARD" warning; a settling run SEED_GAP later reads again and
    //   writes board + new = 120 once. ROW_LAST_HOLD_MS 0: the runs hand the XP / CP boards the same rows (O1220's note)
    const lostFile = (script) => {
    const env0 = { TIERCUT_CARRIER_SID: CARRIER, EVT_PASS: '1', ROW_LAST_HOLD_MS: '0' };
    const a = play(IN, { EVT_PASS: '1', ROW_LAST_HOLD_MS: '0' }, script);
    const landed = {};
    for (const r of a.rs) for (const x of H.setPosts(r, 70)) { const sid = (/steamid=([0-9]+)/.exec(x.body) || [])[1]; if (sid) landed[sid] = { steamID: sid, score: Number(/score=(-?[0-9]+)/.exec(x.body)[1]), details: H.postDetails(x.body) }; }
    const boxOf = () => Object.values(landed);
    const BOARDS2 = (recs) => H.shardBoards(recs, [{ id: PROGRESS, name: 'progress', entries: [] }, { id: 6, name: 'rating', entries: [] }, { id: 7, name: 'points', entries: [] },
      { id: 8, name: 'cp_bank', entries: [] }, { id: 70, name: 'event_box', entries: boxOf() }, { id: 71, name: 'event_cfg', entries: [] }]);
    const mk = (sids, key) => ({ S: sids.map((s, seat) => ({ sid: s, d: H.rec(0xB2, 1, key, seat, 0, false, sids, sids.map(() => 0)) })),
      R: sids.map((s, seat) => ({ sid: s, d: H.rec(0xB1, 1, key, seat, seat + 1, seat === 0, sids, [6100, 5200, 4300, 3400]) })) });
    const QC = [H.SID(7741), H.SID(7742), H.SID(7743), H.SID(7744)];
    const m2 = mk(QA, 0x7745), m3 = mk(QC, 0x7746);
    let state = Object.assign({}, a.last.state); delete state.EVENT_PASS_FILE;   // the event file alone lost; every other state file kept
    const rs = [];
    const step = (ms, recs, atMs) => { const r = H.runCron(BOARDS2(recs), H.advance(state, ms), Object.assign({}, env0, H.clockEnv((atMs - Date.now()) / 1000)), script || null, 'event-pass-lost'); rs.push(r); state = r.state; return r; };
    const all1 = a.m.all;
    step(7 * MIN, all1.concat(m2.S), IN);
    const b2 = step(7 * MIN, all1.concat(m2.S, m2.R), IN);
    step(7 * MIN, all1.concat(m2.S, m2.R), IN);
    const stB = state.EVENT_PASS_FILE;
    const later = IN + EV.SEED_GAP_MS + MIN, rsC = [];
    const stepC = (ms, recs) => { const r = step(ms, recs, later); rsC.push(r); return r; };
    stepC(0, all1.concat(m2.S, m2.R, m3.S));
    stepC(7 * MIN, all1.concat(m2.S, m2.R, m3.S, m3.R));
    stepC(7 * MIN, all1.concat(m2.S, m2.R, m3.S, m3.R));
    return { rs: rs.slice(0, 3), rsC, b2, stB };
    };
    const qaPosts = (list) => [].concat(...list.map((r) => H.setPosts(r, 70))).filter((x) => QA.some((s) => new RegExp('steamid=' + s + '(&|$)').test(x.body)));
    const { rs, rsC, b2, stB } = lostFile();
    T('[4] the event file alone lost, the same four play again: their rows (60 on the board) not written, the first read kept, one warning',
      rs.every((r) => r.code === 0) && qaPosts(rs).length === 0 && !!stB && Object.values(stB.ev['0']).filter((e) => e.nr === 60 && e.u === 60 && e.ns === 1).length === 4
      && (b2.out.match(/BEHIND THE BOARD/g) || []).length === 1, J([rs.map((r) => r.code), qaPosts(rs).length, stB && Object.values(stB.ev['0']), (b2.out.match(/BEHIND THE BOARD/g) || []).length]));
    const scores = (sid) => qaPosts(rsC).filter((x) => new RegExp('steamid=' + sid + '(&|$)').test(x.body)).map((x) => Number(/score=(-?[0-9]+)/.exec(x.body)[1]));
    T('[4] ... a settling run SEED_GAP later reads again: board 60 + new 60 written once, 120 (never the 60 of this state alone)',
      rsC.every((r) => r.code === 0) && QA.every((s) => J(scores(s)) === '[120]'), J([rsC.map((r) => r.code), QA.map(scores)]));
    // [M] the wait dropped (the first read's units added at once, as before 12-06): the lost-file run writes them at once -- caught
    const mu = mutant('event-pass.js', [['event-pass.js', 'if (!(Number(e.nt) > 0) && units > 0) {', 'if (false) {']]);
    try {
      const lm = lostFile(mu.path);
      T('[M] over the real main(), the wait dropped: the four rows written in the lost-file run itself, no second read -- caught', qaPosts(lm.rs).length === 4, J(qaPosts(lm.rs).length));
    } finally { mu.done(); }
  }
  {
    // PASS_XP '1' (the live literal; FU6 2026-12-08: the eight lines sit next to the pass XP path): a quick table of A / B / C with
    //   A's pass friend F at the guest seat 1. Event on vs off at the same pinned clock: every write but the event boards', the
    //   pass state (pass-xp.json) and every other state file byte-identical; A / B / C get their event rows (60), F none -- a
    //   guest's XP goes through passCredit, never through the four credit functions that note event units
    const PP = require(path.join(H.ROOT, 'points-plan.js')), PS = require(path.join(H.ROOT, 'pass-plan.js'));
    const [GA, GB, GC, GF] = [H.SID(7751), H.SID(7752), H.SID(7753), H.SID(7754)];
    const ros = [GA, '0', GB, GC], gmt = 1 | (0b0010 << PP.GUEST_SEAT_SHIFT), gh = 0x7751, gsc = [6000, 5000, 4000, 3000];
    const grank = (s) => 1 + gsc.filter((x) => x > gsc[s]).length, blk = PS.encode({ 1: GF }, 4);
    const gS = [0, 2, 3].map((seat) => ({ sid: ros[seat], d: H.rec(0xB2, gmt, gh, seat, 0, false, ros, ros.map(() => 0)) }));
    const gR = [0, 2, 3].map((seat) => ({ sid: ros[seat], d: H.rec(0xB1, gmt, gh, seat, grank(seat), grank(seat) === 1, ros, gsc).concat(blk) }));
    const gKey = H.keyOf(gS[0].d);
    const runG = (env, script) => {
      const rs = []; let state = null;
      // 7 minutes a step, as every real-main run of this file (12-09: 5 minutes sat on the pacing gate SANITY_MIN_START_AGE_MS, 300 s
      //   -- the on and the off run settled in different runs, the pretest went red; graceClear pins the margin)
      for (const [ms, recs] of [[0, gS], [7 * MIN, gS.concat(gR)], [7 * MIN, gS.concat(gR)], [7 * MIN, gS.concat(gR)]]) {
        const r = H.runCron(BOARDS(recs), state ? H.advance(state, ms) : null, Object.assign({ TIERCUT_CARRIER_SID: CARRIER, PASS_XP: '1' }, H.clockEnv((IN - Date.now()) / 1000), env || {}), script || null, 'event-pass-guest');
        rs.push(r); state = r.state;
        if (r.code !== 0) break;
      }
      return { rs, last: rs[rs.length - 1], at: IN, out: rs.map((x) => x.out).join('') };
    };
    const gOff = runG({}), gOn = runG({ EVT_PASS: '1' });
    const gSettled = (p) => p.rs.every((r) => r.code === 0) && new Set(p.last.state.PROCESSED_FILE || []).has(gKey);
    const passSt = (p) => (p.last.raw && p.last.raw.PASS_XP_FILE) || null;
    const passSets = (p) => [].concat(...p.rs.map((r) => r.posts.filter((x) => /SetLeaderboardScore/.test(x.url) && /(?:^|&)appid=5049460(&|$)/.test(x.body)).map((x) => x.body)));
    const boxOf = (p, sid) => evWrites(p, 70).filter((x) => new RegExp('steamid=' + sid + '(&|$)').test(x.body)).map((x) => Number(/score=(-?[0-9]+)/.exec(x.body)[1]));
    T('[4] PASS_XP 1, a quick table with a pass friend at the guest seat: both settle, the friend credited (pass-xp.json + a pass_xp row of the free app)',
      gSettled(gOff) && gSettled(gOn) && !!passSt(gOff) && passSets(gOff).some((b) => new RegExp('steamid=' + GF + '(&|$)').test(b)), gOn.out.slice(-1500));
    // the run-end pulse (score = the minute the run ended, details 0xCC) read as one: two runs straddle a minute now and then
    //   (test/pass-xp.js unpulse); pass-xp.json is inside rawBut (its fc / pe stamps read around the clock like every state file)
    const unpulse = (body) => String(body).replace(/(&score=)[0-9]+(&scoremethod=ForceUpdate&format=json&details=%cc%00%00%00)/i, '$1M$2');
    const wn = (p) => p.rs.map((r) => r.posts.filter((x) => /SetLeaderboardScore/.test(x.url) && !isEvt(x.body)).map((x) => unpulse(x.body)).sort()).map((x) => J(x)).join('|');
    T('[4] ... event on == off for every write but the event boards\' (the pass_xp row of the free app included) and every state file but the event one (pass-xp.json included; the clock stamps read as one)',
      wn(gOn) === wn(gOff) && rawBut(gOn) === rawBut(gOff) && /PASS_XP_FILE/.test(rawBut(gOn)), J([wn(gOn) === wn(gOff), rawBut(gOn) === rawBut(gOff), /PASS_XP_FILE/.test(rawBut(gOn))]));
    T('[4] ... the three accounts get their event row (60 each), the pass friend none (his XP never notes event units)',
      [GA, GB, GC].every((s) => J(boxOf(gOn, s)) === '[60]') && boxOf(gOn, GF).length === 0 && !(gOn.last.raw.EVENT_PASS_FILE || '').includes(GF), J([GA, GB, GC, GF].map((s) => boxOf(gOn, s))));
    // [M] the pass friend noted too (an event note in passCreditMatch): he gets a row -- caught
    const mg = mutant('validate.js', [['validate.js', "    if (passCredit(ps, sid, gain, today, t0, t0 + dur, c.m, cls + ' rank'", "    if (EVT_ON) eventPass.note(RUN, 'mm', sid, g, { pf: 1 });\n    if (passCredit(ps, sid, gain, today, t0, t0 + dur, c.m, cls + ' rank'"]]);
    try {
      const gm = runG({ EVT_PASS: '1' }, mg.path);
      T('[M] the pass friend noted in passCreditMatch: he gets an event row -- caught', boxOf(gm, GF).length > 0, J(boxOf(gm, GF)));
    } finally { mg.done(); }
  }
  {
    // the rows' time box already past (EVT_STOP_AT_S 0): no event row, the pulse still written, the units counted and waiting
    const p = play(IN, { EVT_PASS: '1', EVT_STOP_AT_S: '0' });
    const pulse = p.rs.map((r) => r.posts.filter((x) => /FindOrCreateLeaderboard/.test(x.url) && /name=cron_pulse/.test(x.body)).length + r.posts.filter((x) => /SetLeaderboardScore/.test(x.url) && new RegExp('steamid=' + CARRIER).test(x.body) && !isEvt(x.body)).length);
    const st = p.last.state.EVENT_PASS_FILE;
    T('[4] the rows\' time box past: no event row written, the pulse written every run, the units counted and waiting',
      settled(p) && evWrites(p, 70).length === 0 && pulse.every((n) => n > 0) && !!st && Object.values(st.ev['0']).every((e) => e.w === 1) && writes(p) === writes(on), J(pulse));
  }
  // [M]
  {
    const mu = mutant('event-pass.js', [['event-pass.js', "function note(RUN, lane, sid, g, info) {\n  try {", "function note(RUN, lane, sid, g, info) {\n  try { throw new Error('boom');"]]);
    try {
      const p = play(IN, { EVT_PASS: '1' }, mu.path);
      T('[M] note() throwing inside its fence: the settle the same as off, byte for byte; warned once; no event row',
        settled(p) && writes(p) === writes(off) && rawBut(p) === rawBut(off) && evWrites(p, 70).length === 0 && (p.out.match(/event pass: a credit note failed/g) || []).length <= p.rs.length);
    } finally { mu.done(); }
  }
  {
    const mu = mutant('event-pass.js', [['event-pass.js', "function note(RUN, lane, sid, g, info) {\n  try {", "function note(RUN, lane, sid, g, info) {\n  throw new Error('boom'); try {"]]);
    try {
      const p = play(IN, { EVT_PASS: '1' }, mu.path);
      T('[M] the fence removed (note() throws out): the settle differs -- caught', !(settled(p) && writes(p) === writes(off) && rawBut(p) === rawBut(off)));
    } finally { mu.done(); }
  }
  {
    const mu = mutant('event-pass.js', [['event-pass.js', 'async function run(ctx) {', "async function run(ctx) { throw new Error('boom');"]]);
    try {
      const p = play(IN, { EVT_PASS: '1' }, mu.path);
      T('[M] run() throwing: warned, the settle the same as off', settled(p) && writes(p) === writes(off) && rawBut(p) === rawBut(off) && /event pass failed \(boom\)/.test(p.out));
    } finally { mu.done(); }
  }
  {
    const mu = mutant('event-pass.js', [['event-pass.js', 'if (!live && !pendingRows(st, now)) return R;', 'if (false) return R;']]);
    try {
      const p = play(BEFORE, { EVT_PASS: '1' }, mu.path);
      T('[M] the silent return outside the window removed: the out-of-window run is no longer the switch-off one -- caught',
        !(H.rawUnclocked(p.last.raw, BEFORE) === H.rawUnclocked(offB.last.raw, BEFORE) && !/event.pass/i.test(p.out)));
    } finally { mu.done(); }
  }
  {
    const mu = mutant('validate.js', [['validate.js', 'if (EVT_ON && gain > 0) eventPass.note(', 'if (gain > 0) eventPass.note('], ['validate.js', '  if (EVT_ON) { try { await eventPass.run(', '  if (true) { try { await eventPass.run(']]);
    try {
      const p = play(IN, {}, mu.path);
      T('[M] the EVT_ON guards dropped: the switch-off run writes the event board -- caught', evWrites(p, 70).length > 0);
    } finally { mu.done(); }
  }
  {
    const mu = mutant('validate.js', [['validate.js', " && eventPass.offMode() !== '1', EVENT_PASS_FILE", ', EVENT_PASS_FILE']]);
    try {
      const p = play(IN, { EVT_PASS: '1', EVT_OFF: '1' }, mu.path);
      T('[M] the stop not read (EVT_OFF dropped from EVT_ON): the stopped run writes the event board -- caught', evWrites(p, 70).length > 0);
    } finally { mu.done(); }
  }
  {
    const mu = mutant('event-pass.js', [['event-pass.js', '.trim().toLowerCase(); }', '; }']]);
    try {
      const p = play(IN, { EVT_PASS: '1', EVT_OFF: '1\n' }, mu.path);
      T('[M] the value not trimmed: a pasted newline no longer stops -- the event board written, caught', evWrites(p, 70).length > 0);
    } finally { mu.done(); }
  }
  {
    const mu = mutant('event-pass.js', [['event-pass.js', "if (om === 'hold') {", 'if (false) {']]);
    try {
      const p = play(IN, { EVT_PASS: '1', EVT_OFF: 'hold' }, mu.path);
      T('[M] the hold not read: the held run writes the event board -- caught', evWrites(p, 70).length > 0);
    } finally { mu.done(); }
  }
}
