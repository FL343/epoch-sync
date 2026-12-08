'use strict';
// ============================================================
// perks.js - endless perk build replay (record tail: build word + pick log)
// ============================================================
// Since 2026-09-07 endless records carry three more tail ints: the perk build the run held when the
// segment closed (3 slots x [id 7 | lv 2]) and a 20 x 3-bit pick log (0 none / 1..3 card / 4 banked
// 4th card / 5 skip). The draw is a pure derivation of (season seed, draw depth, build so far), so
// the log fully determines the build: this module replays the log with the SAME table + RNG the
// client ships (perks-vendor/, comment-stripped byte copies locked by the companion repo's tests)
// and rejects any record whose build the log cannot produce (perk_forge). Inside a run the log only
// grows, so a later segment's log must extend the previous one (perk_chain) -- except that a casual
// token resume goes back to a checkpoint and extends the previous log only up to there (chainCutOf, O903).
//
// Fail-closed: a malformed log, a build without picks, more draws than the depth allows, or a
// build the replay does not reproduce -> reject (processed, never healed). A record with neither
// build nor picks (pre-perk clients, warm-up runs) is trivially fine.
// ============================================================
const fs = require('fs');
const path = require('path');

// lockstep: client RANKED_CONFIG.ENDLESS.PERKS (the vendor's FALLBACK carries the same values)
// CONTRACT_MIN_DRAW / CONTRACT_P_MILLI / TIME_ADD_MIN (2026-09-09): contract cards -- the free card of a draw at index >= CONTRACT_MIN_DRAW
//   may be a contract (CONTRACT_P_MILLI per mille, at most CONTRACT_MAX offers per run); the replay counts the offers itself, so a log that
//   claims a contract at an earlier draw (or a third one) cannot reproduce its build (perk_forge). TIME_ADD_MIN = table-level tripwire only.
// 2026-10-01: table caps retuned with the perk value table (TIME_ADD_MIN -30 -> -20, VALUE_MUL_CAP 1.6 -> 1.9, CLASS_MUL_CAP 25 -> 20). None of the three feeds
//   candidates() (the candidate signature is unchanged), so in-chain pick logs replay exactly as before.
const PERKS_CFG = { SLOTS: 3, MAX_DRAWS: 20, DRAW_EVERY: 5, GATE_EVERY: 10, PICK_TIMEOUT_S: 20, PITY_EVERY: 3, CONTRACT_MAX: 2, CONTRACT_MIN_DRAW: 3, CONTRACT_P_MILLI: 350, TIME_ADD_MIN: -20, VALUE_MUL_CAP: 1.9, CLASS_MUL_CAP: 20, TABLE_VER: 2 };
// 2026-10-19 (knife 5.10a): TABLE_VER 2 = the client fixture now also pins the rules-v2 (EA) candidate signature; v1 candidates are unchanged.
const VENDOR_DIR = path.join(__dirname, 'perks-vendor');
const VENDOR_FILES = ['rng.js', 'perks.js'];   // load order: the table module reads window.RNG / window.makeRNG

let _P = null;
function load() {
  if (_P) return _P;
  const win = { RANKED_CONFIG: { ENDLESS: { PERKS: PERKS_CFG } } };
  for (const f of VENDOR_FILES) new Function('window', fs.readFileSync(path.join(VENDOR_DIR, f), 'utf8'))(win);
  if (!win.PERKS || !win.RNG || typeof win.PERKS.replay !== 'function') throw new Error('perks vendor failed to load');
  _P = win.PERKS;
  return _P;
}
// draw pool by seat count: a solo run draws from the solo pool, a shared team build from the co-op pool
function modeOf(pc) { return (pc | 0) >= 2 ? 'coop' : 'solo'; }

// prev log (lo, hi) is a prefix of cur log (lo, hi); upTo (optional, O903) = only the first upTo picks of prev must match
// O1197-C (client 0.7.9, contract slot): the log's top bits carry the signing record S (0 none / 1..3 signed / 4 declined; client
//   perks.js unpackPicks -> arr.pact). Once a run signed, every later segment carries the same S; a run that drew past the signing
//   point without one (an old-rules run: the slot was off when it started) never grows one. Not compared on a token resume to a
//   checkpoint at or before the signing draw (upTo <= PACT_AT_DRAW): that resumed session may sign again (the checkpoint can predate
//   the signing), like the picks past the checkpoint (O903).
function isPrefix(prevLo, prevHi, curLo, curHi, upTo) {
  const P = load();
  const a = P.unpackPicks(prevLo | 0, prevHi | 0), b = P.unpackPicks(curLo | 0, curHi | 0);
  let n = P.picksCount(a);
  if (n < 0) return false;
  if (upTo != null) n = Math.min(n, Math.max(0, upTo | 0));
  for (let k = 0; k < n; k++) if ((a[k] | 0) !== (b[k] | 0)) return false;
  if (!(upTo != null && (upTo | 0) <= P.PACT_AT_DRAW)) {
    const sp = a.pact | 0, sc = b.pact | 0;
    if (sp !== 0) { if (n >= P.PACT_AT_DRAW && sc !== sp) return false; }
    else if (n > P.PACT_AT_DRAW && sc !== 0) return false;
  }
  return true;
}
// O903 (2026-11-18): how much of the run's previous pick log a segment must extend. A casual token resume (SEG_RESUMED + SEG_CASUAL:
//   the guard's casual save row, solo O218 or couch C3a) restarts from the CHECKPOINT snapshot: it carries the pick of every draw at or
//   before the resume depth (draw k sits at passed depth (k+1) x DRAW_EVERY; the checkpoint level's own draw is written into the snapshot
//   once it settles -- client endless-run.js perkPick cp.perk) and none after. Picks the dead timeline made past the checkpoint are not
//   part of the resumed run (the resumed session reaches those draws again and may choose differently), so only the first
//   maxDrawsByDepth(resume depth) picks of the previous log must match -- the reading rerollChain's casualResumeAt already uses for the
//   reroll bitmap. Before this, a resume from a checkpoint older than the run's last draw (bought the token, played on past the next draw,
//   died, then used it) was a perk_chain prefix reject + a "suspected forgery" flag on an honest player (live 11-17, one couch casual run).
//   Every other segment (a competitive resume consumes a save written at the save depth: full log; classic carries no picks) = the whole
//   previous log, as before. null = no cut.
function chainCutOf(f) {
  const A = require('./attest.js'), fl = (f && f.flags) | 0;
  if (!(fl & A.SEG_RESUMED) || !(fl & A.SEG_CASUAL)) return null;
  return load().maxDrawsByDepth((f && f.startDepth) | 0);
}
// O1257 (2026-12-08): a casual token resume at a checkpoint that is also a draw level (both come every 5 levels). The casual save row
//   is the guard's checkpoint snapshot, taken at the level's verdict -- before that level's own draw settles -- so the resumed session
//   may hold only the picks of the draws BEFORE the checkpoint C (this client then draws no more: perkDueAt is one short from there),
//   or a later client may draw that pick again and choose differently. chainCutOf (O903) asked for the first maxDrawsByDepth(C) picks,
//   the checkpoint's own one included -> perk_chain prefix + a forgery flag on an honest player (live 12-08, validate run 48035193876:
//   a couch casual run FINAL at 35 on 11-27, resumed 35 -> 36 with the first 6 of the run's 7 picks).
//   Rule (season coordinator 2026-12-08, architecture decision 10): on a casual token resume (SEG_RESUMED + SEG_CASUAL, never SEG_COMP)
//   at a draw level C, the checkpoint level's own pick is not part of the prefix the record must extend -- absent, the same or
//   different all pass, like the picks past the checkpoint (O903). Every pick before it must match one by one; the signing record is
//   compared as the full cut compares it (isPrefix at maxDrawsByDepth(C)), never as a cut one short: at the signing draw that would
//   fall on the "the resumed session may sign again" side and let a run that never signed claim a contract. Competitive resumes are not
//   touched (their save is written at the shop, after the draw; they extend the whole log). The build is then replayed from the
//   record's own picks as for every record (perk_forge).
//   The same rule also reaches validate.js casualLateResumeAt (Q425: "would a resume at C explain this plain casual segment?" probes
//   verifyPerkPicks with SEG_RESUMED + startDepth C), so a plain casual segment that differs from the run only at its FIRST pick (the
//   checkpoint 5's own) now waits for such a resume instead of being flagged at once (the season coordinator accepted it, 12-08). To
//   take that part back, that probe passes ckptFree: false in its f -- nothing else changes.
function ckptPickFree(pk, f) {
  if (f && f.ckptFree === false) return false;   // the caller opted out (see above)
  const cut = chainCutOf(f);
  if (cut == null || cut < 1) return false;
  if (((f && f.flags) | 0) & require('./attest.js').SEG_COMP) return false;
  const P = load();
  if (P.drawIdxAt((f && f.startDepth) | 0) !== cut - 1) return false;   // C is a draw level: its own draw is draw cut - 1
  const a = P.unpackPicks((pk && pk.lo) | 0, (pk && pk.hi) | 0), b = P.unpackPicks((f && f.picksLo) | 0, (f && f.picksHi) | 0);
  const na = P.picksCount(a);
  if (na < 0) return false;
  const m = Math.min(na, cut - 1);   // the run's picks before the checkpoint's own draw
  for (let k = 0; k < m; k++) if ((a[k] | 0) !== (b[k] | 0)) return false;
  if (cut > P.PACT_AT_DRAW) {   // = isPrefix's signing rule at upTo = cut
    const n = Math.min(na, cut), sp = a.pact | 0, sc = b.pact | 0;
    if (sp !== 0) { if (n >= P.PACT_AT_DRAW && sc !== sp) return false; }
    else if (n > P.PACT_AT_DRAW && sc !== 0) return false;
  }
  return true;
}

// Candidate rules by release channel + season (knife 5.10a, 2026-10-19): the EA appid uses rules v2 from its first season, playtest /
//   demo keep v1 forever (the vendor's CAND_RULES). ch = the job's channel ('ea' | 'playtest' | 'demo'); missing = v1 (old callers /
//   tests unchanged). v2 also needs the run seed (per-run candidate set, same granularity as the world route) -> f.runSeed (record d[4]).
//   A caller that forgets ch on the EA job would replay v2 logs with v1 = honest players perk_forge: the three validate lanes and the
//   two seedcap calls are pinned by test/solo-settle.js + test/channel-perk-rules.js.
// Casual co-op (client knife 5.10c): rules v2 has cards that only exist in casual co-op (needs: 'casual', the client draws with
//   casual = !ENDLESS_RUN.comp()). The record tells it apart by the tail flags: a team competitive segment carries SEG_COMP, a casual
//   co-op session (and a classic one) does not; a solo record never offers co-op cards, so its value does not matter (kept false).
//   One function for all five callers (three validate lanes + the two seedcap calls go through replayOpts).
function casualOf(f, pc) { return (pc | 0) >= 2 && !(((f && f.flags) | 0) & require('./attest.js').SEG_COMP); }
function replayOpts(f, pc, ch) { return { mode: modeOf(pc), seasonId: (f && f.seasonId) | 0, channel: ch, runSeed: (f && f.runSeed) | 0, casual: casualOf(f, pc) }; }

// ---- O1197-C (client 0.7.9): the contract slot -- a 4th build slot (build bits 27-31 = contract code) signed once at the 15th level
//   (pick-log bits 60-62 = the signing record S), shipped off behind remote switches the client reads (the reconcile never sees them) ----
// Competitive endless counts the contract slot only from season PACT_SEASON_MIN on (season coordinator, 2026-12-05, four conditions):
//   the record's own season (client-written, range-checked only) must be >= PACT_SEASON_MIN AND <= the reconcile's season at the
//   moment this match was first held (f.pactSeen, from validate.js seasonAt(seasonNowMs()); a caller that does not pass it gets the
//   gate closed). Gate not reached = verifyPerkPicks answers { reason: 'perk_wait' }: not a forgery, nobody flagged, not processed --
//   the caller holds the match (pactHold) and judges it again next run; lowering PACT_SEASON_MIN (one constant, one code push) releases
//   it. Casual endless has no gate (the slot opens with its switch once this reader is on main).
// PACT_SEASON_MIN 1 = the first season (2026-12-31 20:00 CST). Opening competitive in the founding season = set it to 0 first.
const PACT_SEASON_MIN = 1;
function compOf(f, pc) {
  const A = require('./attest.js'), fl = (f && f.flags) | 0;
  return (pc | 0) >= 2 ? !!(fl & A.SEG_COMP) : !(fl & (A.SEG_CASUAL | A.SEG_CLASSIC));
}
function pactSeasonOk(f) {
  const s = f && f.seasonId, seen = f && f.pactSeen;
  return Number.isInteger(s) && s >= PACT_SEASON_MIN && Number.isInteger(seen) && s <= seen;
}
// The hold clock is kept per RUN (key = the chain key, soloRunKey), not per segment (rules-season 2026-12-06): every contract-slot segment
//   of a run waits on the same clock and goes together -- per segment, an earlier segment going 'gone' would stop blocking a later one,
//   which could then settle past the gap (truncated) if the gate opened in between: part of a run paid, part not.
// the reconcile season to judge run key by: the one recorded when the run was first held (soloState.pactWait[key].ps), else seasonNow
// drop the hold clocks of runs gone from the chain memory (st.runs) whose first hold is older than maxMs + a day; an empty map goes
//   (a state that never held a contract segment keeps no pactWait key). -> how many went
function pactWaitPrune(st, nowMs, maxMs) {
  const pw = st && st.pactWait;
  if (!pw || typeof pw !== 'object') return 0;
  let n = 0;
  for (const k of Object.keys(pw)) if (!(st.runs && st.runs[k]) && nowMs - ((pw[k] && pw[k].t0) || 0) > maxMs + 86400000) { delete pw[k]; n++; }
  if (!Object.keys(pw).length) delete st.pactWait;
  return n;
}
function pactSeen(st, key, seasonNow) {
  const w = st && st.pactWait && st.pactWait[key];
  return (w && Number.isInteger(w.ps)) ? w.ps : seasonNow;
}
// hold a segment of run key (gate not reached): the run's first hold { t0, ps } in st.pactWait (own field -- st.wait[m] is reset by the
//   chain wait and dropped on advance), counts RUN.pactHold / pactHoldSeats / pactHoldGone, one log line per segment. -> 'wait' (judge
//   again next run) | 'gone' (the run held past maxMs: not settled, nobody flagged). An entry lives while its run is in the chain memory
//   (st.runs, pruned by the run TTL) -- a run's later segments keep going 'gone' -- and is dropped once the run is gone (pactWaitPrune,
//   here and in the job's pruneSolo; saveSolo writes the whole object).
//   Accepted edge (rules-season 2026-12-06, review C; test/pact-slot.js [8] (c)): the clock is read only for a segment the gate holds. A
//   contract segment first judged after its run already went 'gone' (parked, resumed on day 9) with the gate open by then is not held:
//   it verifies, and the chain's gap rule (Q428) settles it past the gone segments -- part of the run paid. It only ever pays more, and
//   architecture decision 10 names a whole run left unsettled as the harm, so this stays; do not make it all-or-nothing.
// O1197-C watch (FU10 + FU6 12-06): does this record carry the contract slot -- a contract code in the build word (bits 27-31) or a
//   signing record in the pick log (picksHi bits 28-31; 4 = declined, no code)? Counting only (validate.js pactCount), never a verdict.
function pactRec(f) { return !!f && (((((f.build >>> 0) >>> 27) & 31) !== 0) || ((((f.picksHi | 0) >>> 28) & 0xf) !== 0)); }
function pactHold(st, key, pv, nowMs, maxMs, RUN, seats, label) {
  pactWaitPrune(st, nowMs, maxMs);
  const pw = st.pactWait || (st.pactWait = {});
  const w = pw[key] || (pw[key] = { t0: nowMs, ps: (pv && Number.isInteger(pv.seen)) ? pv.seen : null });
  const gone = nowMs - (w.t0 || 0) > maxMs;
  if (RUN) {
    RUN.pactHold = (RUN.pactHold | 0) + 1;
    RUN.pactHoldSeats = (RUN.pactHoldSeats | 0) + Math.max(1, seats | 0);
    if (gone) RUN.pactHoldGone = (RUN.pactHoldGone | 0) + 1;
  }
  console.log('  ' + label + ': contract slot before the competitive gate (record season ' + (pv && pv.season) + ', reconcile season at the run\'s first hold ' + w.ps + ', gate ' + PACT_SEASON_MIN + ') -- ' +
    (gone ? 'held past the wait, not settled, nobody flagged (O1197-C)' : 'held, judged again next run (O1197-C)'));
  return gone ? 'gone' : 'wait';
}

// f: tail fields { build, picksLo, picksHi, seasonId, endDepth, runSeed, flags?, startDepth? }; run: chain memory ({ pk: {lo, hi} } or null); pc: seats; ch: channel
//   (flags + startDepth decide how much of run.pk the log must extend: chainCutOf, O903)
//   -> { ok: true, n, build } | { ok: false, reason: 'perk_forge' | 'perk_chain', why }
function verifyPerkPicks(f, run, pc, ch) {
  const P = load();
  const build = (f && f.build) >>> 0, lo = (f && f.picksLo) | 0, hi = (f && f.picksHi) | 0;
  const arr = P.unpackPicks(lo, hi);
  const n = P.picksCount(arr);
  if (n < 0) return { ok: false, reason: 'perk_forge', why: 'picks-shape' };
  if (!P.buildValid(build)) return { ok: false, reason: 'perk_forge', why: 'build-shape' };
  // O1197-C shape (before the gate: a malformed tail is a forgery whatever the season; the existing shape whys, see validate.js
  //   PERK_SHAPE_WHY): S > 4 or a signing record on a log that never reached the signing draw -> picks-shape; a contract code
  //   without a signing record (or a signed record without a code) -> build-shape
  const S = arr.pact | 0, code = P.pactCodeOfBuild(build);
  if (S > 4 || (S !== 0 && n < P.PACT_AT_DRAW)) return { ok: false, reason: 'perk_forge', why: 'picks-shape' };
  if ((S >= 1 && S <= 3) !== (code !== 0)) return { ok: false, reason: 'perk_forge', why: 'build-shape' };
  if ((S !== 0 || code !== 0) && compOf(f, pc) && !pactSeasonOk(f)) return { ok: false, reason: 'perk_wait', why: 'pact-season', season: f && f.seasonId, seen: f && f.pactSeen };
  // O1257: on a casual token resume the checkpoint level's own pick is free (see ckptPickFree) -- asked only where the O903 prefix fails;
  //   the O903 line below stays as it was
  const ckpt = !!(run && run.pk) && !isPrefix(run.pk.lo | 0, run.pk.hi | 0, lo, hi, chainCutOf(f)) && ckptPickFree(run.pk, f);
  if (!ckpt && run && run.pk && !isPrefix(run.pk.lo | 0, run.pk.hi | 0, lo, hi, chainCutOf(f))) return { ok: false, reason: 'perk_chain', why: 'prefix' };   // O903: a casual token resume extends the log up to its checkpoint
  if (n === 0) return build === 0 ? { ok: true, n: 0, build: 0 } : { ok: false, reason: 'perk_forge', why: 'build-without-picks' };
  // seasonId also selects the season window of the pool (client knife 3.5d: table entries may carry seasons {from, until};
  //   a perk that opens next season is not offered when replaying this season's log, exactly like the client drew it)
  const r = P.replay(P.seasonSeed(f.seasonId | 0), arr, f.endDepth | 0, replayOpts(f, pc, ch));
  if (!r.ok) return { ok: false, reason: 'perk_forge', why: String(r.why) + (r.at != null ? '@' + r.at : '') };
  if ((r.build >>> 0) !== build) return { ok: false, reason: 'perk_forge', why: 'build-mismatch' };
  return ckpt ? { ok: true, n, build, ckptPick: true } : { ok: true, n, build };   // O1257: ckptPick = settled through ckptPickFree (for the caller's log / tests)
}

// Build in effect at the START of a level after `depth` passed levels (knife 3.5c2a-A, 2026-09-30; seedcap segment-start build):
//   replay of the first m = min(n, floor(depth / DRAW_EVERY)) picks of the SAME log through the SAME P.replay verifyPerkPicks uses
//   (candidate rule changes -- knife 5.10a season variants -- reach both callers at once). The record tail's build word is the build at
//   the END of the record; a segment [sd, ed] earns its levels with the build after the draw at depth sd (and, for a session-level
//   record, one per draw: buildsOf). A log that does not replay is the reconcile's perk_forge -> { ok: false } (caller steps aside).
function buildAt(f, depth, pc, ch) {
  const P = load();
  const lo = (f && f.picksLo) | 0, hi = (f && f.picksHi) | 0;
  const arr = P.unpackPicks(lo, hi);
  const n = P.picksCount(arr);
  if (n < 0) return { ok: false, reason: 'perk_forge', why: 'picks-shape' };
  const m = Math.min(n, P.maxDrawsByDepth(depth | 0));
  const cut = arr.slice(0, m);
  while (cut.length < 20) cut.push(0);
  if (m >= P.PACT_AT_DRAW && (arr.pact | 0)) cut.pact = arr.pact | 0;   // O1197-C: the signing (after the signing draw) is part of the build from that depth on
  const r = P.replay(P.seasonSeed(f.seasonId | 0), cut, depth | 0, replayOpts(f, pc, ch));
  if (!r.ok) return { ok: false, reason: 'perk_forge', why: String(r.why) + (r.at != null ? '@' + r.at : '') };
  return { ok: true, build: r.build >>> 0, n: m, total: n };
}
// Per-draw build list b_k (k = 1..n; the build after draw k = at depth k * DRAW_EVERY) for a session-level record -> seedcap CLI builds= token
function buildsOf(f, pc, ch) {
  const P = load();
  const arr = P.unpackPicks((f && f.picksLo) | 0, (f && f.picksHi) | 0);
  const n = P.picksCount(arr);
  if (n < 0) return { ok: false, reason: 'perk_forge', why: 'picks-shape' };
  const builds = [];
  for (let k = 1; k <= n; k++) {
    const r = buildAt(f, k * P.drawEvery(), pc, ch);
    if (!r.ok) return r;
    builds.push(r.build);
  }
  return { ok: true, builds, n };
}

// Debt pact cash (client knife 5.10b): picking the debt pact (new or an upgrade) pays that tier's full cash to every seat at once, inside
//   the PERK op -- money the seedcap envelope cannot see from the field. Replays the same log (buildsOf) and sums feeCashOf for every slot
//   whose (id, lv) changed at a draw whose passed depth lies in [fromDepth, toDepth] (both ends: the draw at a segment boundary may land
//   on either side of the record snapshot -> counted, never missed; a chain counts it at most twice = looser, never tighter).
//   -> { ok: true, cash } | the replay's { ok: false, ... } (the caller already steps aside on a replay error).
//   O1197-C contract slot: an upgrade of the contract is an ordinary draw (counted at its draw depth like the other slots); the signing
//   is not -- the client pays the contract's Lv1 cash at the level it signs, which is any level of [depthOfDraw(PACT_AT_DRAW - 1),
//   depthOfDraw(PACT_AT_DRAW)] (15..20: a fresh run at the 15th, a re-asked or resumed one later, signing before the 4th draw), while
//   the log puts the contract in the build of the signing draw (depth 15). So the signing cash counts in every range that touches that
//   window: a segment that starts after the 15th level and signs inside it is not missed (looser, never tighter).
function slots4(P, b) { const pc = P.pactOfBuild(b); return P.unpackBuild(b).concat([pc ? { id: pc.id, lv: pc.lv } : null]); }
function debtCashOf(f, pc, ch, fromDepth, toDepth) {
  const P = load();
  const rl = buildsOf(f, pc, ch);
  if (!rl.ok) return rl;
  const every = P.drawEvery(), from = fromDepth | 0, to = toDepth | 0;
  const touches = (lo, hi) => lo <= to && hi >= from;
  const signK = P.PACT_AT_DRAW | 0, signIn = touches(P.depthOfDraw(signK - 1) | 0, P.depthOfDraw(signK) | 0);
  let cash = 0, prev = 0;
  for (let k = 1; k <= rl.builds.length; k++) {
    const b = rl.builds[k - 1] >>> 0, at = k * every, drawIn = touches(at, at);
    if (drawIn || (k === signK && signIn)) {
      const a = slots4(P, prev), c = slots4(P, b);   // O1197-C: + the contract slot (signing pays Lv1 cash, an upgrade that tier's)
      for (let s = 0; s < 4; s++) {
        if (!((s === 3 && k === signK) ? signIn : drawIn)) continue;
        const x = c[s], y = a[s];
        if (!x || (y && y.id === x.id && y.lv === x.lv)) continue;
        cash += P.feeCashOf(x.id, x.lv) | 0;
      }
    }
    prev = b;
  }
  return { ok: true, cash };
}
// Candidate-rules version of a record (client knife 5.10a: EA = v2 from its first season, playtest / demo = v1 forever) -> the seedcap
//   CLI's rv= token (the high-roller coin envelope takes the table max of that version)
function rulesVerOf(f, ch) { const P = load(); return (P.rulesVer(ch, (f && f.seasonId) | 0) | 0) || 1; }

module.exports = { PERKS_CFG, VENDOR_DIR, VENDOR_FILES, load, modeOf, isPrefix, chainCutOf, ckptPickFree, casualOf, replayOpts, verifyPerkPicks, buildAt, buildsOf, debtCashOf, rulesVerOf,
  PACT_SEASON_MIN, compOf, pactSeasonOk, pactSeen, pactRec, pactHold, pactWaitPrune };   // O1197-C contract slot
