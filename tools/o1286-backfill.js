'use strict';
// tools/o1286-backfill.js -- O1286 section 4 (the one-time backfill, 2026-12-17). READ ONLY on the history; writes a plan file only
//   (tools/o1286-backfill-apply.js writes the plan's cells into a live state; the user nods it through on its own).
// The runs a pass settled as a miss before their final segment came (the job kept no cell then): give each its O1286 cell (r[13]) and
//   its shadow walked to today, so the next pass of the new code judges them like any run. Section 4 rule 1: a run whose final came
//   after the code went live (--finished-after = the push) gets its cell too (the next pass pays it as the code would have); one whose
//   final came before is never written: it goes to the plan's hand list when its end stands exactly on a kept target (12-27 list).
// How, pass by pass over the state history (every commit that touched endless-solo.json since --since / --from):
//   the state the job really saw at the start of the pass (the pass's observations, the settle columns as the LIVE pass before left
//   them, never a replay) + the cells this script carries -> the NEW code settles it (its rejudge taken out: section 4 rule 1, a run
//   that ended in between keeps its cell, the next live pass judges it) -> the cells it leaves are kept, everything else is thrown
//   away (the next pass starts from the live snapshot again).
//   Check, every pass: each run the pass settled (live) must come out with the live r[3] / d / T, and every player's points with the
//   live points (a hand give-back, a once-a-season lift, a live rejudge moved them: the cells' shadow difference would be too large);
//   one that does not = the new code does not settle it as the job did then (code moved since, or the early settles before the 11-25 fix) -> every cell of that
//   player open in that pass is not trusted (left out, reported, never a guess). Cells made in later passes start from the live
//   state again and stand.
//   The points cannot show a wrong catch-up: it is paid on a run that reached its line only, so a pass that settled misses comes out
//   the same either way while the cells it leaves (what the line would have given) do not. So the pass's numbers are checked on their own
//   (numbersWhy + the switch the job wrote down, st.elpCatch): a pass whose switch was not the replay's, whose rules-cfg.json or ELP_*
//   had just moved (the job may have read the ones before), or whose ELP_* are not this code's -> everyone who settled a run in it goes
//   off, the same way. (12-19 09:02Z: the file said on, the job still ran with it off.)
//   The closing rush: --rush=<fromMs>:<toMs>:<x>,... (section 4 rule 2: the replay sets it per pass; the job sets it in its main
//   flow only, which the replay does not run).
//   One road per run (section 4): the runs of every give-back plan in --comp (comp-passes.json) are skipped whole and printed; a run
//   paid by hand that slipped the list is caught again by the rejudge itself (its pass difference is 0: test/elp-rejudge.js [12]).
// usage: node tools/o1286-backfill.js <clone with history> <out plan.json> [--code=<tree, default this one>] [--from=<sha>]
//          [--since=2026-11-23T00:00:00Z] [--comp=<comp-passes.json>] [--rush=a:b:x,...] [--season=0] [--ref=origin/main]
const fs = require('fs'), path = require('path'), os = require('os');
const J = (x) => (x === undefined ? 'undefined' : JSON.stringify(x));
const clone_ = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
// the settle columns the live pass leaves on a run (r[13], the O1286 cell, is NOT one: the replay carries the cells itself)
const SETTLE = [3, 4, 5, 10, 11, 12];
const TEAM_OBS = new Set(['r', 'fam', 's', 'at', 't0']);

// ---- the new code, its rejudge taken out, a rush hook in (a copy in a temp dir; its relative requires point back at the tree)
const REJ_CALL = 'if (elpRejOpens(st, p, s).length) for (const e of elpRejudge(st, p, s, nowMs)) rej.push(e);';
const RUSH_DECL = 'let RUSH_RUN = 1, RUSH_FROM = null;';
const CATCH_DECL = 'let CATCH_ON = false;';   // the endless catch-up (O1197; on since 2026-12-19): main() sets it from the rules-cfg, so the replay does, pass by pass
function loadCode(codeDir, opt) {
  const o = opt || {}, root = path.resolve(codeDir).replace(/\\/g, '/');
  const src = fs.readFileSync(path.join(root, 'validate.js'), 'utf8');
  for (const a of [REJ_CALL, RUSH_DECL, CATCH_DECL]) if (src.indexOf(a) < 0) throw new Error('anchor missing in the new code: ' + a);
  if (o.envFromYml) {   // the job's own ELP_* / SEASON_NOW, as the workflow sets them
    const yml = fs.readFileSync(path.join(root, '.github/workflows/validate.yml'), 'utf8');
    for (const k of Object.keys(process.env)) if (/^ELP_/.test(k) || k === 'SEASON_NOW') delete process.env[k];
    for (const [k, x] of ymlEnv(yml)) process.env[k] = x;
  }
  const hook = '__o1286BfRush' + process.pid + '_' + Math.random().toString(36).slice(2);
  const m = (o.mutate ? o.mutate(src) : src).replace(REJ_CALL, o.keepRejudge ? REJ_CALL : '/* O1286 backfill: no rejudge */')
    .replace(RUSH_DECL, RUSH_DECL + ' globalThis.' + hook + ' = (a, b) => { RUSH_RUN = a; RUSH_FROM = b; };')
    .replace(CATCH_DECL, CATCH_DECL + ' globalThis.' + hook + 'C = (x) => { CATCH_ON = x; }; globalThis.' + hook + 'S = (t) => ((CATCH_ON && !elpCatchOffAt(t)) ? 1 : 0);')
    .replace(/require\('\.\//g, "require('" + root + '/').replace(/__dirname/g, J(root));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'o1286-backfill-'));
  try { fs.writeFileSync(path.join(dir, 'validate.js'), m); const v = require(path.join(dir, 'validate.js')); v.__rush = globalThis[hook]; const PP = require(root + '/points-plan.js'), setC = globalThis[hook + 'C']; v.__cfg = (vals) => { PP.configure(vals || null); setC(PP.elpCatchK() > 0); }; v.__catchAt = globalThis[hook + 'S']; return v; }
  finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} }
}

// the remote numbers as one commit held them, read the job's own way (tools/rules-cfg.js readText: none there / not usable = the defaults)
const RC = require(path.join(path.join(__dirname, '..'), 'tools', 'rules-cfg.js'));
const cfgVals = (text) => RC.readText(text).cfg.vals;
// the ELP_* / SEASON_NOW a workflow file sets, [name, value] in its order
const ymlEnv = (yml) => [...String(yml || '').matchAll(/^\s*(ELP_[A-Z0-9_]+|SEASON_NOW):\s*'?([^'\n]*)'?\s*$/gm)].map((m) => [m[1], m[2]]);
// may the numbers of this pass be other than the replay's? before / now = { cfg, env } (text) as the state commit before the pass and the
//   pass's own commit hold them; codeEnv = the replayed code's. null = no. A change lands between two state commits, and the job that
//   wrote the second may have checked out either side of it.
function numbersWhy(before, now, codeEnv) {
  if (now.env !== codeEnv) return 'the ELP_* of its workflow are not those of the code replayed';
  if (before.env !== now.env) return 'the ELP_* of the workflow changed on the way into it';
  if (before.cfg !== now.cfg) return RC.NAME + ' changed on the way into it';
  return null;
}

// ---- the runs of every give-back plan (comp-passes.json: [{ plan: <file> }, ...]; a plan's items carry pid + run)
function compRuns(compFile) {
  const out = new Set(), base = path.dirname(compFile);
  for (const c of JSON.parse(fs.readFileSync(compFile, 'utf8'))) {
    const f = path.isAbsolute(c.plan) || fs.existsSync(c.plan) ? c.plan : path.join(base, c.plan);
    const pl = JSON.parse(fs.readFileSync(f, 'utf8'));
    for (const it of (pl.items || [])) if (it.pid && it.run != null) out.add(it.pid + '|' + (it.run >>> 0));
  }
  return out;
}

// ---- candidates: the newest state's runs settled into points (version 8, no cell) of placed players, its final come or not
//   (section 4 rule 1: a run that ended between its settle and the backfill gets its cell too; planOf decides by when it ended);
//   teammates ride along. Runs already moved out of the table (gone) are not candidates: a gone entry carries neither the version
//   nor the final flag.
function pickCandidates(last, v, season, skipRuns) {
  const cand = new Map(), pids = new Set(), skipped = [], skip = skipRuns || new Set();
  for (const k of Object.keys(last.hist || {})) {
    const a = k.split('|'); if (a.length !== 3 || Number(a[2]) !== season || !v.ELP.PRIOR[a[1]]) continue;
    const h = last.hist[k]; if (!v.elpEntryOk(h)) continue;
    const c = last.hist[a[0] + '|all|' + season]; if (!(c && c.placed)) continue;
    for (const r of h.runs) {
      if (r[3] !== 2 || !((r[7] | 0) & v.ELP_R_V8) || r.length > 13) continue;
      if (skip.has(a[0] + '|' + (r[0] >>> 0))) { skipped.push([a[0].slice(0, 8), a[1], r[0] >>> 0, 'comp-passes']); continue; }
      const fin = !!((r[7] | 0) & 1);
      cand.set(a[0] + '|' + a[1] + '|' + (r[0] >>> 0), { p: a[0], fam: a[1], run: r[0] >>> 0, d: r[4] | 0, D: r[1] | 0, fin, finAt: fin ? (Number(r[6]) || 0) : null }); pids.add(a[0]);
    }
  }
  for (const k of Object.keys(last.elpTeam || {})) { const e = last.elpTeam[k]; if (e && Array.isArray(e.r) && e.r.some((p) => pids.has(p))) for (const p of e.r) pids.add(p); }
  return { cand, pids, skipped };
}

// every member of a team entry of this state that has one of pids joins pids (closed over: a teammate's own team runs settle in the
//   same pass and are checked too). The newest state's team entries are not enough: an older team run's members may have left them
//   (12-17: a quad of 11-29 replayed with one member short settled 1039 / T33 against the live 280 / T28). Returns whether pids grew.
function teamGrow(st, pids) {
  const n0 = pids.size, es = Object.values(st.elpTeam || {}).filter((e) => e && Array.isArray(e.r));
  for (let grew = true; grew;) { grew = false; for (const e of es) if (e.r.some((p) => pids.has(p))) for (const p of e.r) if (!pids.has(p)) { pids.add(p); grew = true; } }
  return pids.size > n0;
}
// the part of a state the replay needs: the players' entries + their team entries (+ the tables), and the pass's clock
function viewOf(st, pids) {
  const o = { hist: {}, team: {}, elpTab: st.elpTab || [], elp3: st.elp3 || null, catchOn: Array.isArray(st.elpCatch) ? (st.elpCatch[0] | 0) : 0, passT: 0 };
  for (const k of Object.keys(st.hist || {})) { const p = k.slice(0, k.indexOf('|')); if (pids.has(p)) o.hist[k] = st.hist[k]; if (k.indexOf('|all|') > 0) { const t = Number(st.hist[k].t) || 0; if (t > o.passT) o.passT = t; } }
  for (const k of Object.keys(st.elpTeam || {})) { const e = st.elpTeam[k]; if (e && Array.isArray(e.r) && e.r.some((p) => pids.has(p))) o.team[k] = e; }
  return o;
}
const unset = (r) => { const y = clone_(r); y[3] = 0; y[4] = 0; y[5] = 0; const r9 = r[9]; y.length = 9; if (Array.isArray(r9)) y[9] = clone_(r9); return y; };

// the state the job saw at the start of the pass q (prev = the live snapshot before it): q's observations, prev's settle columns /
// points / gone / old, the carried cells put in
function passState(prev, q, cells) {
  const S = { hist: {}, elpTab: clone_(prev.elpTab), elpTeam: {} }; if (q.elp3) S.elp3 = clone_(q.elp3);
  for (const k of Object.keys(q.hist)) {
    if (k.indexOf('|all|') > 0) { if (prev.hist[k]) S.hist[k] = clone_(prev.hist[k]); continue; }
    const hq = q.hist[k], hp = prev.hist[k], e = clone_(hq);
    if (hp) { if (hp.old !== undefined) e.old = clone_(hp.old); else delete e.old; if (hp.gone !== undefined) e.gone = clone_(hp.gone); else delete e.gone; }
    const pm = new Map(((hp && hp.runs) || []).map((r) => [r[0] >>> 0, r]));
    e.runs = (hq.runs || []).map((r) => { const b = pm.get(r[0] >>> 0); if (!(b && b[3])) return unset(r); const y = clone_(r); for (const c of SETTLE) { if (b.length > c) y[c] = clone_(b[c]); else if (y.length > c) y[c] = undefined; } while (y.length && y[y.length - 1] === undefined) y.length--; return y; });
    const [p, fam] = k.split('|');
    for (const r of e.runs) { const c = cells.get(p + '|' + fam + '|' + (r[0] >>> 0)); if (c && !c.gone && r[3] === 2) { while (r.length < 13) r.push(null); r[13] = clone_(c.cell); } }
    for (const g of (e.gone || [])) { const c = cells.get(p + '|' + fam + '|' + (g[0] >>> 0)); if (c && Array.isArray(g)) { while (g.length < 4) g.push(0); g[4] = clone_(c.cell); g[5] = 0; } }
    S.hist[k] = e;
  }
  for (const k of Object.keys(prev.hist)) if (k.indexOf('|all|') > 0 && !S.hist[k] && q.hist[k]) S.hist[k] = clone_(prev.hist[k]);
  for (const k of Object.keys(q.team)) { const e = {}, ep = prev.team[k]; for (const f of Object.keys(q.team[k])) if (TEAM_OBS.has(f)) e[f] = clone_(q.team[k][f]); if (ep) for (const f of Object.keys(ep)) if (!TEAM_OBS.has(f)) e[f] = clone_(ep[f]); S.elpTeam[k] = e; }
  return S;
}
// the pass's clock: the newest points time it wrote (else the newest points time in the state)
function passTime(prev, q) {
  let t = 0;
  for (const k of Object.keys(q.hist)) if (k.indexOf('|all|') > 0) { const tq = Number(q.hist[k].t) || 0, pk = prev.hist[k]; if (tq && (!pk || Number(pk.t) !== tq) && tq > t) t = tq; }
  return t || q.passT;
}
const rushOf = (rush) => (t) => { for (const [a, b, x] of (rush || [])) if (t >= a && t < b) return [x, a]; return [1, null]; };

// the replay's book: cells carried (p|fam|run -> { cell, gone }), every pass a player went off, when a cell was made, when the job
// settled a run, the cells not trusted
function newBook() { return { cells: new Map(), drift: new Map(), born: new Map(), settledAt: new Map(), tainted: new Map(), seen: new Map(), numbers: [] }; }   // seen: the live row of a run with a cell as last seen in the table
const offIn = (bk, p, i, why) => { if (!bk.drift.has(p)) bk.drift.set(p, []); bk.drift.get(p).push([i, why]); };
// one pass: replay q (index i) over prev with the new code v; rushAt(t) -> [x, fromMs]; numWhy = numbersWhy of the pass
function replayPass(v, bk, prev, q, i, pids, rushAt, season, numWhy) {
  const S = passState(prev, q, bk.cells), t = passTime(prev, q);
  const [rx, ra] = rushAt(t); v.__rush(rx, ra);
  const here = v.__catchAt(t), settled = new Set();
  const why = numWhy || (here !== q.catchOn ? 'the job ran with the catch-up ' + (q.catchOn ? 'on' : 'off') + ', the replay with it ' + (here ? 'on' : 'off') : null);
  try { v.elpSettleAll(S, season, t); } catch (err) { for (const p of pids) offIn(bk, p, i, 'threw: ' + err); return S; } finally { v.__rush(1, null); }
  for (const k of Object.keys(q.hist)) {
    if (k.indexOf('|all|') > 0) continue;
    const [p, fam] = k.split('|'), hp = prev.hist[k], hs = S.hist[k];
    const pm = new Map(((hp && hp.runs) || []).map((r) => [r[0] >>> 0, r])), sm = new Map(((hs && hs.runs) || []).map((r) => [r[0] >>> 0, r]));
    for (const r of q.hist[k].runs || []) {
      const b = pm.get(r[0] >>> 0); if (b && b[3]) continue;   // settled before this pass
      if (!r[3]) continue;   // not settled in it
      const s = sm.get(r[0] >>> 0); settled.add(p);
      bk.settledAt.set(p + '|' + fam + '|' + (r[0] >>> 0), i);
      if (!s || s[3] !== r[3] || (s[4] | 0) !== (r[4] | 0) || (s[5] | 0) !== (r[5] | 0)) offIn(bk, p, i, fam + '#' + (r[0] >>> 0) + ' live ' + J([r[3], r[4], r[5]]) + ' new ' + J(s && [s[3], s[4], s[5]]));
    }
    if (hs) {
      for (const r of hs.runs || []) { const key = p + '|' + fam + '|' + (r[0] >>> 0); if (Array.isArray(r[13])) { const was = bk.cells.get(key); if (!was || J(was.cell) !== J(r[13])) { bk.born.set(key, i); if (!was) bk.tainted.delete(key); } bk.cells.set(key, { cell: clone_(r[13]), gone: false }); } else if (bk.cells.has(key) && !bk.cells.get(key).gone) { bk.cells.delete(key); bk.tainted.delete(key); } }
      for (const g of (hs.gone || [])) if (Array.isArray(g) && Array.isArray(g[4])) bk.cells.set(p + '|' + fam + '|' + (g[0] >>> 0), { cell: clone_(g[4]), gone: true });
    }
  }
  // the points too (advisor 12-17): a pass that moved them by more than its settles (a hand give-back commit, a once-a-season lift the
  //   replay does not run, a live rejudge of another run after the code lands) leaves the cells' shadow difference (shadow - points)
  //   too large -- the live code lowers it, the replay cannot know by how much
  // A pass where the replay settles a run the job kept open (it held what the state does not: a save row, a record still on its way) goes
  //   off too, whatever the points say: the next pass starts from the live state, where that run is open again, so the replay settles it
  //   once more and the shadow of every other open cell of his walks through it twice. His cells go to the list read by hand.
  const extra = new Map();   // p -> how many runs the replay settled and the job did not, this pass
  for (const k of Object.keys(S.hist)) {
    if (k.indexOf('|all|') > 0) continue;
    const p = k.slice(0, k.indexOf('|')), hp = prev.hist[k], hq = q.hist[k];
    const pm = new Map(((hp && hp.runs) || []).map((r) => [r[0] >>> 0, r])), qm = new Map(((hq && hq.runs) || []).map((r) => [r[0] >>> 0, r]));
    for (const s of S.hist[k].runs || []) {
      if (!s[3]) continue; const b = pm.get(s[0] >>> 0), r = qm.get(s[0] >>> 0);
      if ((b && b[3]) || (r && r[3])) continue;
      extra.set(p, (extra.get(p) | 0) + 1); settled.add(p);
      const key = k.slice(0, k.lastIndexOf('|')) + '|' + (s[0] >>> 0);   // its own cell is made by the pass the job settles it in
      bk.cells.delete(key); bk.born.delete(key);
    }
  }
  for (const k of Object.keys(q.hist)) {
    if (k.indexOf('|all|') < 0) continue;
    const p = k.slice(0, k.indexOf('|')), s = S.hist[k], lq = q.hist[k];
    if (!s || !lq) continue;
    if ((s.lp | 0) !== (lq.lp | 0)) offIn(bk, p, i, 'points live ' + lq.lp + ' new ' + s.lp);
  }
  for (const [p, n] of extra) offIn(bk, p, i, n + ' run(s) settled in the replay that the job kept open');
  if (why) { for (const p of settled) offIn(bk, p, i, why); if (settled.size) bk.numbers.push([i, why, settled.size]); }   // a miss comes out the same whatever the numbers were; the cells of that pass do not
  for (const k of Object.keys(q.hist)) if (k.indexOf('|all|') < 0) { const a = k.slice(0, k.lastIndexOf('|')); for (const r of q.hist[k].runs || []) { const key = a + '|' + (r[0] >>> 0); if (bk.cells.has(key)) bk.seen.set(key, { D: r[1] | 0, d: r[4] | 0, fin: !!((r[7] | 0) & 1), at: Number(r[6]) || 0 }); } }
  // a pass that went off for p: every cell of p open after it (carried through it, or made in it) is not trusted
  for (const p of pids) { const dl = bk.drift.get(p); if (!dl || dl[dl.length - 1][0] !== i) continue; for (const key of bk.cells.keys()) if (key.startsWith(p + '|') && !bk.tainted.has(key)) bk.tainted.set(key, dl[dl.length - 1]); }
  return S;
}
// the plan: the candidates' cells as the newest state stands (their d unchanged since: the apply checks it again). finAfter (ms): a run
//   whose final came at or after it gets its cell like an open one (the code was live by then: the next pass judges it as the code
//   would have); one whose final came before it is never written -- it goes to the hand list when its end stands exactly on a kept
//   target (with what the rule would pay today), else it is left out. finAfter null = no finished run is written.
//   away: the runs with a cell that left the table since (pushed out by later ones; the candidates are the table's) -- never written, named with
//   the row as last seen there and, when it had ended on a kept target by then, what the rule would pay: for the hand list
function planOf(cand, bk, season, finAfter, skipRuns) {
  const items = [], left = [], hand = [], away = [];
  for (const [key, got] of bk.cells) {
    const [p, fam, run] = key.split('|'), last = bk.seen.get(key); if (cand.has(key) || !got.gone || (skipRuns && skipRuns.has(p + '|' + run))) continue;
    const ok = last && last.fin ? got.cell.filter((e) => (e[0] | 0) === last.D) : [];
    away.push({ pid: p, fam, season, run: Number(run), last: last || null, give: ok.length ? Math.max(0, ...ok.map((e) => Math.min((e[1] | 0) - last.d, e[2] | 0))) : 0, drift: bk.tainted.get(key) || null, cell: got.cell });
  }
  for (const [key, c] of cand) {
    const got = bk.cells.get(key), sa = bk.settledAt.get(key), dl = bk.drift.get(c.p) || [];
    if (got && bk.tainted.has(key)) { left.push([c.p.slice(0, 8), c.fam, c.run, 'drift', bk.tainted.get(key)]); continue; }
    const atSettle = dl.find((x) => x[0] === sa);
    if (!got && atSettle) { left.push([c.p.slice(0, 8), c.fam, c.run, 'drift', atSettle]); continue; }
    if (!got && sa == null) { left.push([c.p.slice(0, 8), c.fam, c.run, 'drift', 'settled before the first pass replayed']); continue; }
    if (!got) { left.push([c.p.slice(0, 8), c.fam, c.run, 'no-cell (nothing above what it got, or not placed when it settled)']); continue; }
    if (c.fin && !(finAfter != null && c.finAt >= finAfter)) {
      const ok = got.cell.filter((e) => (e[0] | 0) === c.D);
      if (ok.length) hand.push({ pid: c.p, fam: c.fam, season, run: c.run, D: c.D, d: c.d, finAt: c.finAt, give: Math.max(0, Math.max.apply(null, ok.map((e) => Math.min((e[1] | 0) - c.d, e[2] | 0)))), cell: got.cell });
      else left.push([c.p.slice(0, 8), c.fam, c.run, 'finished before the boundary, its end on no kept target']);
      continue;
    }
    items.push({ pid: c.p, fam: c.fam, season, run: c.run, d: c.d, fin: c.fin, finAt: c.finAt, gone: got.gone, cell: got.cell, born: bk.born.get(key), settled: sa, offBefore: dl.filter((x) => x[0] < (bk.born.get(key) || 0)).length });
  }
  return { items, left, hand, away };
}
// the closing rush must be given (or said off) once the replay reaches the calendar window: RUSH_X is a remote number the history does
//   not hold, and a replay without it settles the window's runs single and goes off for everyone who played in it
function rushGuard(v, t, rushOpt) {
  if (rushOpt) return null;
  const from = v.rushFromAt(t);
  return from != null && t >= from ? 'the replay reaches the closing rush window (from ' + new Date(from).toISOString() + '): pass --rush=<fromMs>:<toMs>:<x> as the job ran it, or --rush=off' : null;
}

module.exports = { SETTLE, REJ_CALL, RUSH_DECL, loadCode, compRuns, pickCandidates, teamGrow, viewOf, passState, passTime, rushOf, rushGuard, cfgVals, ymlEnv, numbersWhy, newBook, replayPass, planOf };

// ---- the command
if (require.main === module) {
  const { spawn, execFileSync } = require('child_process');
  const ARGS = process.argv.slice(2).filter((a) => !a.startsWith('--')), OPTS = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const i = a.indexOf('='); return i < 0 ? [a.slice(2), true] : [a.slice(2, i), a.slice(i + 1)]; }));
  const [clone, outFile] = ARGS;
  if (!clone || !outFile) { console.error('usage: node tools/o1286-backfill.js <clone with history> <out plan.json> [--code=<tree>] [--from=sha] [--since=iso] --comp=<file|none> [--rush=a:b:x,...|off] [--finished-after=<ms|ISO>] [--season=0] [--ref=origin/main]'); process.exit(2); }
  const SEASON = Number(OPTS.season || 0), RUSH = String(OPTS.rush === 'off' ? '' : (OPTS.rush || '')).split(',').filter(Boolean).map((w) => w.split(':').map(Number));
  const fa = OPTS['finished-after'], FIN_AFTER = fa == null ? null : (/^\d+$/.test(String(fa)) ? Number(fa) : Date.parse(fa));
  if (!OPTS.comp || OPTS.comp === true) { console.error('--comp=<comp-passes.json> (the runs paid by hand: skipped whole), or --comp=none said out loud'); process.exit(2); }
  if (FIN_AFTER != null && !(FIN_AFTER > 0)) { console.error('--finished-after: a time (ms or ISO)'); process.exit(2); }
  const codeDir = OPTS.code || path.join(__dirname, '..'), ref = OPTS.ref || 'origin/main', since = OPTS.since || '2026-11-23T00:00:00Z';
  const env = Object.assign({}, process.env, { MSYS_NO_PATHCONV: '1' });
  const gitS = (args) => execFileSync('git', ['-C', clone].concat(args), { encoding: 'utf8', maxBuffer: 1 << 28, env });
  const cat = spawn('git', ['-C', clone, 'cat-file', '--batch'], { env });
  let buf = Buffer.alloc(0); const waiting = [];
  const pump = () => {
    while (waiting.length) {
      const nl = buf.indexOf(10); if (nl < 0) return;
      const head = buf.slice(0, nl).toString(), m = head.match(/^(\S+) (\S+) (\d+)$/);
      if (!m) { const w = waiting.shift(); buf = buf.slice(nl + 1); w.reject(new Error('cat-file: ' + head)); continue; }
      const size = +m[3]; if (buf.length < nl + 1 + size + 1) return;
      const body = buf.slice(nl + 1, nl + 1 + size).toString('utf8'); buf = buf.slice(nl + 1 + size + 1);
      waiting.shift().resolve(body);
    }
  };
  cat.stdout.on('data', (d) => { buf = Buffer.concat([buf, d]); pump(); });
  const blob = (spec) => new Promise((resolve, reject) => { waiting.push({ resolve, reject }); cat.stdin.write(spec + '\n'); });
  (async () => {
    const v = loadCode(codeDir, { envFromYml: true });
    const commits = gitS(['log', '--reverse', '--format=%H', '--since=' + since, ref, '--', 'endless-solo.json']).trim().split('\n');
    const fromSha = OPTS.from ? gitS(['rev-parse', OPTS.from]).trim() : null;
    const i0 = fromSha ? Math.max(1, commits.indexOf(fromSha)) : 1;
    const last = JSON.parse(await blob(commits[commits.length - 1] + ':endless-solo.json'));
    const SKIP = OPTS.comp !== 'none' ? compRuns(OPTS.comp) : null, { cand, pids, skipped } = pickCandidates(last, v, SEASON, SKIP);
    process.stderr.write('candidates ' + cand.size + ' run(s) of ' + new Set([...cand.values()].map((x) => x.p)).size + ' player(s); ' + pids.size + ' player(s) with teammates; ' + skipped.length + ' skipped (comp-passes)\n');
    const bk = newBook(), rushAt = rushOf(RUSH); let cfgText;
    const YML = '.github/workflows/validate.yml', codeEnv = J(ymlEnv(fs.readFileSync(path.join(codeDir, YML), 'utf8')));
    const numsAt = async (sha) => ({ cfg: await blob(sha + ':' + RC.NAME).catch(() => null), env: J(ymlEnv(await blob(sha + ':' + YML).catch(() => ''))) });
    let prevRaw = JSON.parse(await blob(commits[i0 - 1] + ':endless-solo.json')); teamGrow(prevRaw, pids);
    let prev = viewOf(prevRaw, pids), prevJ = J({ h: prev.hist, t: prev.team }), passes = 0;
    for (let i = i0; i < commits.length; i++) {
      const qRaw = JSON.parse(await blob(commits[i] + ':endless-solo.json'));
      if (teamGrow(qRaw, pids)) { prev = viewOf(prevRaw, pids); prevJ = J({ h: prev.hist, t: prev.team }); }   // a teammate of this pass's team runs joins the replay
      const q = viewOf(qRaw, pids), qJ = J({ h: q.hist, t: q.team });
      prevRaw = qRaw;
      if (qJ === prevJ) { prev = q; continue; }
      passes++;
      { const g = rushGuard(v, passTime(prev, q), OPTS.rush); if (g) throw new Error(g); }
      const before = await numsAt(commits[i - 1]), now = await numsAt(commits[i]);   // the commit right before it, not the pass replayed before it (a change may have come in between)
      if (now.cfg !== cfgText) { cfgText = now.cfg; v.__cfg(cfgVals(now.cfg)); }
      replayPass(v, bk, prev, q, i, pids, rushAt, SEASON, numbersWhy(before, now, codeEnv));
      prev = q; prevJ = qJ;
      if (passes % 200 === 0) process.stderr.write('pass ' + i + '/' + commits.length + ' (' + passes + ' changed) cells ' + bk.cells.size + ' drift ' + bk.drift.size + '\n');
    }
    const { items, left, hand, away } = planOf(cand, bk, SEASON, FIN_AFTER, SKIP);
    const out = { at: new Date().toISOString(), head: commits[commits.length - 1], code: path.resolve(codeDir), from: commits[i0], passes, rush: RUSH, finAfter: FIN_AFTER, items, left, hand, away, skipped, numbers: bk.numbers.map(([i, why, n]) => [commits[i], why, n]) };
    for (const [sha, why, n] of out.numbers) console.log('  numbers not known: ' + sha.slice(0, 9) + ' -- ' + why + ' (' + n + ' of the players replayed settled in it: their open cells are left out)');
    fs.writeFileSync(outFile, JSON.stringify(out));
    console.log('O1286 backfill plan: ' + items.length + ' run(s) get a cell (' + items.filter((x) => x.fin).length + ' of them ended after --finished-after), ' + hand.length + ' to the hand list (ended before it, on a kept target), ' + away.length + ' left the table (by hand: ' + away.filter((x) => x.give > 0).length + ' of them ended on a kept target), ' + left.length + ' left out (' + left.filter((x) => x[3] === 'drift').length + ' drift), ' + skipped.length + ' skipped (comp-passes); ' + passes + ' pass(es) replayed; head ' + commits[commits.length - 1].slice(0, 9) + ' -> ' + outFile);
    cat.stdin.end();
  })().catch((e) => { console.error(e); process.exit(1); });
}
