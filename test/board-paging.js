'use strict';
// Unit tests for the scale-safe board reads:
//   1. readBoardAll -- cursor pagination over GetLeaderboardEntries (the API silently caps one
//      request at 5000 rows; the old single read dropped records / base values past that with no
//      error). Short page => complete:true; PAGE_CAP hit => complete:false (caller must on-demand
//      fetch missing base values instead of settling from 0).
//   2. readUserEntry -- single-player targeted read (RequestAroundUser 0/0) used for exactly those
//      missing base values; absent entry => null (genuine new player, base 0 is then correct).
// Network is stubbed by replacing global.fetch; URLs are parsed to route/paginate like the API.
//   node test/board-paging.js
//   3. the 80% early warning (2026-12-08): a board read in full with at least 80% of PAGE_SIZE x PAGE_CAP says so once per
//      label a run, the read unchanged; the main workflow sets PAGE_CAP '20' (pinned here); four mutations + two of the line.
process.env.STATE_SALT = process.env.STATE_SALT || 'test-salt';
delete process.env.PAGE_CAP;   // the cases read the default (10): an inherited PAGE_CAP would only make them slower
const fs = require('fs'), os = require('os');
const path = require('path');
const V = require(path.join(__dirname, '..', 'validate.js'));
const { readBoardAll, readUserEntry, PAGE_SIZE, PAGE_CAP } = V;

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const eq = (label, got, exp) => { const a = JSON.stringify(got), b = JSON.stringify(exp); if (a === b) ok(label + ' = ' + (a.length > 90 ? a.slice(0, 90) + '…' : a)); else bad(label + ' = ' + a + ' (EXPECT ' + b + ')'); };
const t = (label, cond) => cond ? ok(label) : bad(label);

// ---- fetch stub: serves a synthetic board of N entries, honoring rangestart/rangeend and
//      RequestAroundUser; counts calls so pagination behavior is assertable. ----
let boardSize = 0, calls = [];
const entry = (i) => ({ steamID: 'sid' + i, score: i, detailData: '' });
global.fetch = async (url) => {
  calls.push(url);
  const q = {};
  for (const kv of String(url).split('?')[1].split('&')) { const [k, v] = kv.split('='); q[k] = decodeURIComponent(v || ''); }
  let ents = [];
  if (q.datarequest === 'RequestAroundUser') {
    const n = Number(String(q.steamid).replace('sid', ''));
    if (n >= 1 && n <= boardSize) ents = [entry(n)];
  } else {
    const start = Number(q.rangestart), end = Math.min(Number(q.rangeend), boardSize);
    for (let i = start; i <= end; i++) ents.push(entry(i));
  }
  return { status: 200, ok: true, text: async () => JSON.stringify({ leaderboardEntryInformation: { leaderboardEntries: ents } }) };
};

// The near-cap cases on a module (the real one or a mutant): [] = all as they should be, else what went wrong.
async function nearCases(M, tag) {
  const errs = [], lines = [], log0 = console.log;
  const read = async (n, label) => {
    boardSize = n; calls = []; lines.length = 0;
    console.log = (m) => { lines.push(String(m)); };
    try { return await M.readBoardAll(101, label); } finally { console.log = log0; }
  };
  const near = () => lines.filter((l) => /^::warning::.* near PAGE_CAP=/.test(l));
  const cap = M.PAGE_SIZE * M.PAGE_CAP, at = Math.ceil(cap * 0.8);   // 80% computed here, not read from the module
  let r = await read(at - 1, tag + ' under');
  if (near().length) errs.push('a warning one row under 80%');
  if (r.ents.length !== at - 1 || !r.complete) errs.push('the read under 80% changed');
  r = await read(at, tag + ' at');
  if (near().length !== 1) errs.push('no single warning at 80% (' + near().length + ')');
  else if (near()[0].indexOf(tag + ' at near PAGE_CAP=' + M.PAGE_CAP + ': ' + at + ' of ' + cap + ' entries') < 0) errs.push('the warning does not name the board and its count: ' + near()[0]);
  if (r.ents.length !== at || !r.complete || r.ents[0].steamID !== 'sid1' || r.ents[at - 1].steamID !== 'sid' + at) errs.push('the warned read is not the whole board');
  r = await read(at + 3, tag + ' at');
  if (near().length) errs.push('a second warning for the same label in one run');
  if (r.ents.length !== at + 3 || !r.complete) errs.push('the read after the warning changed');
  r = await read(at, tag + ' other');
  if (near().length !== 1) errs.push('another label gets no warning of its own');
  r = await read(cap + 1, tag + ' cut');
  if (near().length) errs.push('a near warning on a read cut at the cap (the cap line is the one)');
  if (!lines.some((l) => / hit PAGE_CAP=/.test(l)) || r.complete) errs.push('the cut read lost its cap line / complete=false');
  return errs;
}
// the run step's env sets PAGE_CAP: '20' (the step between its "- name:" line and its "run:" line: "exec node validate.js" for the
//   main workflow's settle step, "node <script>" for the others)
function pinPageCap(W, name, script) {
  const a = W.indexOf('      - name: ' + (name || 'run') + '\n'), b = W.indexOf('        run: ' + (script ? 'node ' + script : 'exec node validate.js'), a);
  return a >= 0 && b > a && /\n {10}PAGE_CAP: '20'\n/.test(W.slice(a, b));
}
// validate.js with the given [good, bad] text swaps, loaded from a temp copy that requires this repo's modules
function mutantOf(pairs) {
  const ROOT = path.join(__dirname, '..').replace(/\\/g, '/');
  let s = fs.readFileSync(path.join(__dirname, '..', 'validate.js'), 'utf8');
  for (const [good, badS] of pairs) { if (s.indexOf(good) < 0) throw new Error('mutation anchor missing: ' + good.slice(0, 90)); s = s.split(good).join(badS); }
  s = s.replace(/require\('\.\//g, "require('" + ROOT + '/').replace(/__dirname/g, JSON.stringify(ROOT));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'board-paging-'));
  const p = path.join(dir, 'validate.js'); fs.writeFileSync(p, s);
  try { delete require.cache[p]; return require(p); } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} }
}

(async () => {
  console.log('=== readBoardAll: cursor pagination ===');
  eq('PAGE_SIZE is the API cap', PAGE_SIZE, 5000);
  t('PAGE_CAP >= 2 (paging actually enabled)', PAGE_CAP >= 2);

  boardSize = 0; calls = [];
  let r = await readBoardAll(101, 'empty');
  eq('empty board: 0 entries, complete', [r.ents.length, r.complete, calls.length], [0, true, 1]);

  boardSize = 3; calls = [];
  r = await readBoardAll(101, 'small');
  eq('small board: 1 short page, complete', [r.ents.length, r.complete, calls.length], [3, true, 1]);
  eq('small board: entries in rank order', r.ents.map(e => e.steamID), ['sid1', 'sid2', 'sid3']);

  boardSize = PAGE_SIZE; calls = [];
  r = await readBoardAll(101, 'exact-page');
  // a full first page cannot prove exhaustion -- a second (empty) page confirms it
  eq('exactly one full page: 2 calls, complete', [r.ents.length, r.complete, calls.length], [PAGE_SIZE, true, 2]);

  boardSize = PAGE_SIZE + 7; calls = [];
  r = await readBoardAll(101, 'two-pages');
  eq('5000+7: both pages merged, complete', [r.ents.length, r.complete, calls.length], [PAGE_SIZE + 7, true, 2]);
  eq('page boundary continuity (…,5000,5001,…)', [r.ents[PAGE_SIZE - 1].steamID, r.ents[PAGE_SIZE].steamID], ['sid' + PAGE_SIZE, 'sid' + (PAGE_SIZE + 1)]);

  boardSize = PAGE_SIZE * PAGE_CAP + 1; calls = [];
  r = await readBoardAll(101, 'over-cap');
  eq('board past PAGE_CAP: capped read, complete=false (caller must on-demand fetch)', [r.ents.length, r.complete, calls.length], [PAGE_SIZE * PAGE_CAP, false, PAGE_CAP]);

  // ---- the 80% early warning (2026-12-08): one line per label a run, the read itself unchanged ----
  console.log('=== readBoardAll: the 80% early warning ===');
  eq('PAGE_WARN_AT is 80% of PAGE_SIZE x PAGE_CAP', V.PAGE_WARN_AT, Math.ceil(PAGE_SIZE * PAGE_CAP * 0.8));
  const nearErrs = await nearCases(V, 'real');
  for (const e of nearErrs) bad(e);
  if (!nearErrs.length) ok('near-cap warning: none under 80%, one at 80% (read unchanged), once per label, one per other label, none on a cut read');
  const W = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'validate.yml'), 'utf8');
  t('validate.yml run step sets PAGE_CAP to 20 (100k rows; record shard 3 held 36,080 on 2026-12-08)', pinPageCap(W));
  const MUTS = [
    ['no warning at all', [["      if (ents.length >= PAGE_WARN_AT && !pageWarned.has(label)) {", "      if (false) {"]]],
    ['a warning on every read (no once-per-label)', [["      if (ents.length >= PAGE_WARN_AT && !pageWarned.has(label)) {", "      if (ents.length >= PAGE_WARN_AT) {"]]],
    ['the line comes at 90%, not 80%', [["const PAGE_WARN_AT = Math.ceil(PAGE_SIZE * PAGE_CAP * 0.8);", "const PAGE_WARN_AT = Math.ceil(PAGE_SIZE * PAGE_CAP * 0.9);"]]],
    ['the warned read comes back cut', [["      return { ents, complete: true };\n    }\n  }\n  RUN.cap++;", "      return { ents: ents.slice(1), complete: true };\n    }\n  }\n  RUN.cap++;"]]],
  ];
  for (const [label, pairs] of MUTS) {
    let red = false, why = '';
    try { const errs = await nearCases(mutantOf(pairs), label); red = errs.length > 0; why = errs[0] || ''; }
    catch (err) { if (/anchor missing/.test(err.message)) { bad('mutation ' + label + ': ' + err.message); continue; } red = true; why = 'threw: ' + String(err.message).slice(0, 80); }
    t('mutation "' + label + '" turns the near-cap check red' + (why ? ' (' + why.slice(0, 80) + ')' : ''), red);
  }
  t('mutation "the workflow line gone" turns the pin red', !pinPageCap(W.replace(/\n\s+PAGE_CAP: '20'/, '')));
  t('mutation "the workflow line back at 10" turns the pin red', !pinPageCap(W.replace("PAGE_CAP: '20'", "PAGE_CAP: '10'")));
  for (const [file, name, script] of [['seedcap.yml', 'run', 'seedcap.js'], ['audit.yml', 'audit', 'audit.js']]) {   // the other jobs that read whole boards
    const Y = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', file), 'utf8');
    t(file + ': the ' + script + ' step sets PAGE_CAP to 20 too', pinPageCap(Y, name, script));
    t('mutation "' + file + ' without the line" turns the pin red', !pinPageCap(Y.replace(/\n\s+PAGE_CAP: '20'/, ''), name, script));
  }

  console.log('=== readUserEntry: targeted base-value read ===');
  boardSize = PAGE_SIZE * PAGE_CAP + 50; calls = [];
  const hit = await readUserEntry(101, 'sid' + (PAGE_SIZE * PAGE_CAP + 20), 'points');
  t('player beyond the bulk window is found (no silent base-0 reset)', !!hit && hit.score === PAGE_SIZE * PAGE_CAP + 20);
  const miss = await readUserEntry(101, 'sid999999999', 'points');
  eq('absent player returns null (genuine new player, base 0 correct)', miss, null);

  console.log(failN ? ('=== FAIL (' + failN + ') ===') : '=== PASS (board-paging) ===');
  process.exit(failN ? 1 : 0);
})().catch(e => { console.log('  FAIL  unhandled: ' + (e && e.stack || e)); process.exit(1); });
