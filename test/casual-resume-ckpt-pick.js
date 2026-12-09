'use strict';
// O1257 (2026-12-08): a casual token resume (the gold-bought save item: the guard's checkpoint-snapshot row, solo O218 / couch C3a) whose
//   save row was written before the checkpoint level's OWN draw settled. Checkpoints and draws both come every 5 levels; such a row holds
//   the picks of the draws BEFORE the checkpoint C and not the one at C, so the resumed log is the run's log without that one pick --
//   exactly the first maxDrawsByDepth(C) - 1 picks -- and the client draws no more in that session (endless-run.js perkDueAt is one short
//   from then on). O903's cut (chainCutOf) asks for the first maxDrawsByDepth(C) picks, the checkpoint's own one included -> perk_chain
//   prefix + a "suspected forgery" flag on an honest player. Live: validate run 48035193876 (12-08), a couch casual two-seat run FINAL at 35
//   on 11-27 (run.pk 7 picks [1,2,5,4,5,2,5]) resumed 35 -> 36 with the first 6 (picksLo 88401, build 74783404 = the replay of those 6).
//   Rule (season coordinator 12-08, architecture decision 10) -- perks.js ckptPickFree, consulted only when the O903 prefix fails: on a
//   casual token resume (never competitive) at a draw level C the checkpoint level's own pick is not part of the prefix -- absent, the
//   same or different all pass, like the picks past the checkpoint; every pick before it must match; the signing record is compared as
//   the full cut compares it; the build is replayed as for every record. Competitive resumes are untouched (their save is written at
//   the shop, after the draw).
//   [1] unit: the live tail (pick absent) -> ok (ckptPick); the checkpoint pick present but different, also with picks after it -> ok;
//       a take-type miss -> ok; C = 5 -> ok; C = 15 (the signing point) with the run signed and the resume not -> ok
//   [2] unit: the shapes that must stay rejected -- a pick before C changed / the pick right before C changed / two picks missing / not
//       a resume / a competitive resume with the checkpoint pick changed / C not a draw level / the signing record differs at C = 20
//       (declined either way, a contract claimed) / a wrong build
//   [3] main(): the live case -- couch casual, two seats, the run memory as the live state had it, the resumed 35 -> 36 FINAL segment
//       settles (revived by a casual token resume), nobody flagged, the run memory takes the 6-pick log
//   [4] main(): solo casual -- resumed 15 -> 16 short of the pick at 15 (a card), then a plain 16 -> 21 segment that crosses the draw
//       level 20 with the same 2-pick log (the client draws no more): both settle, nobody flagged
//   [5] main(): a resume two picks short -> still perk REJECT (perk_chain: prefix) + flagged
//   [1] / [2] also: the 12-09 contract-slot case (signed couch casual run, S 3, a 6 before the checkpoint): the checkpoint pick missing
//       settles; another signing record or a changed earlier pick stays rejected; mutation: a signed run never freed -> red
//   [7] main(): the resume below the old line's head (12-09): the resumed line's segment ending at the head is refused chain-back
//       (nothing paid, nobody flagged), the one starting at the head settles
//   [6] mutations (each must turn this file red): the exception not called / the free pick moved one further back / the draw-level
//       check dropped / the signing rule dropped (= compared at the cut one short) / the casual-only gate dropped (competitive let in)
// Usage: node test/casual-resume-ckpt-pick.js [<epoch-sync root>] [--no-mut]   (root defaults to this checkout; --no-mut = the mutation
//   children). Outside the tree it is the O1257 repro: an epoch-sync without the fix exits 1, with it 0.
// State isolation is structural (every *_FILE var redirected, cwd = temp dir), harness from test/casual-resume-perk-chain.js.
const { spawnSync } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const SCRUB = ['PT_MODE', 'STRICT_BOARDS', 'APPLY_MMR', 'ALLOW_TEST', 'DEMO_APPID', 'RANKED_LB', 'LP_LB', 'XP_LB', 'STARTS_MATURITY_MS', 'CONFESS_PRUNE_MS',
  'SEEDCAP_ENFORCE', 'SEEDCAP_REJECT', 'GITHUB_STEP_SUMMARY', 'LEDGER_SHARDS', 'PT_SHARD_COUNT', 'ABSENT_GRACE_MS', 'READ_RETRY_MS', 'SANITY_MIN_START_AGE_MS', 'BOT_PACE_FRAC',
  'SHARD_STRICT_BODY', 'CP_LB', 'ENDLESS_LB', 'ENDLESS_LB_TRIO', 'ENDLESS_LB_QUAD', 'TRUST_LB', 'REPORT_LB', 'START_CONFIRM_MS', 'RESUME_TAG_REQUIRED',
  'ENDLESS_COMP_LB', 'ENDLESS_COMP_LB_DUO', 'ENDLESS_COMP_LB_COUCH', 'SAVE_BOX_LB_COUCH', 'ENDLESS_LB_SOLO', 'COMP_RUN_TTL_MS', 'SOLO_DONE_CAP', 'COUCH_DUO', 'COUCH_SIG_FLAG',
  'ENDLESS_LB_COUCH', 'SAVE_BOX_LB_CASUAL_COUCH'];
for (const k of SCRUB) delete process.env[k];
process.env.STATE_SALT = 's';
const ARGS = process.argv.slice(2);
const NO_MUT = ARGS.indexOf('--no-mut') >= 0;
const ROOT = path.resolve(ARGS.find((a) => !a.startsWith('--')) || path.join(__dirname, '..'));
const v = require(path.join(ROOT, 'validate.js'));
const A = require(path.join(ROOT, 'attest.js'));
const perks = require(path.join(ROOT, 'perks.js'));
const P = perks.load();

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };
const eq = (label, got, want) => T(label, JSON.stringify(got) === JSON.stringify(want), 'got ' + JSON.stringify(got) + ' want ' + JSON.stringify(want));


console.log('=== O1257 casual token resume short of the checkpoint level\'s own draw (' + path.basename(ROOT) + ') ===');
const hasFix = typeof perks.ckptPickFree === 'function';
const CAS = A.SEG_CASUAL, RES = A.SEG_RESUMED, FIN = A.SEG_FINAL, COUCH = A.SEG_COUCH, COMP = A.SEG_COMP;
// the live run (12-08): couch casual two seats, season 0; run.pk 7 picks; the resumed tail as the read-only probe read it
const LIVE = { season: 0, runSeed: 1284301837, picks: [1, 2, 5, 4, 5, 2, 5], pkLo: 1399121, tailLo: 88401, build: 74783404, rrLo: 843 };
const pad = (a) => { const o = a.slice(0, 20); while (o.length < 20) o.push(0); return o; };
const packed = (a) => P.packPicks(pad(a));
function replayBuild(arr, season, runSeed, pc, flags, endDepth) {
  const f = { seasonId: season, runSeed, flags };
  const r = P.replay(P.seasonSeed(season), pad(arr), endDepth, perks.replayOpts(f, pc, 'ea'));
  return r.ok ? (r.build >>> 0) : null;
}
// extend `head` to n picks, each the first choice of `order` that still replays (deterministic)
function grow(head, n, season, runSeed, pc, flags, order) {
  const out = head.slice();
  while (out.length < n) {
    let got = null;
    for (const c of (order || [1, 2, 3, 5])) {
      const t = out.concat([c]);
      if (replayBuild(t, season, runSeed, pc, flags, 5 * t.length) != null) { got = c; break; }
    }
    if (got == null) throw new Error('no replayable choice at draw ' + out.length);
    out.push(got);
  }
  return out;
}
// a different replayable choice at draw k (same head)
function otherAt(log, k, season, runSeed, pc, flags) {
  for (const c of [1, 2, 3, 5]) {
    if (c === log[k]) continue;
    const t = log.slice(0, k).concat([c]);
    if (replayBuild(t, season, runSeed, pc, flags, 5 * t.length) != null) return c;
  }
  throw new Error('no other replayable choice at draw ' + k);
}
const LIVE7 = packed(LIVE.picks), LIVE6 = packed(LIVE.picks.slice(0, 6));
const liveRun = { pk: { lo: LIVE.pkLo, hi: 0 } };
const liveTail = (o) => Object.assign({ build: LIVE.build, picksLo: LIVE.tailLo, picksHi: 0, seasonId: LIVE.season, runSeed: LIVE.runSeed,
  startDepth: 35, endDepth: 36, flags: FIN | RES | CAS | COUCH }, o || {});
const vp = (f, run, pc) => perks.verifyPerkPicks(f, run, pc, 'ea');
const rej = (pv) => [pv.ok, pv.reason, pv.why];
const withS = (arr, S) => P.packPicks(pad(arr), S);

// ---- [1] the shape that now settles ----
{
  T('[1] ckptPickFree exported (the fix is in this tree)', hasFix);
  T('[1] the live fields: run.pk = the 7 picks, the tail = their first 6, flags 86 = final + resumed + casual + couch',
    LIVE7.lo === LIVE.pkLo && LIVE7.hi === 0 && LIVE6.lo === LIVE.tailLo && LIVE6.hi === 0 && (FIN | RES | CAS | COUCH) === 86);
  T('[1] the live build 74783404 = the replay of the first 6 picks (the missing 7th was a skip)',
    replayBuild(LIVE.picks.slice(0, 6), LIVE.season, LIVE.runSeed, 2, CAS | COUCH, 36) === LIVE.build);
  const pv = vp(liveTail(), liveRun, 2);
  T('[1] the live resumed 35 -> 36 tail against the live run memory -> ok through the exception (was perk_chain prefix)',
    pv.ok === true && pv.n === 6 && pv.build === LIVE.build && pv.ckptPick === true, JSON.stringify(pv));
  const pv7 = vp(liveTail({ picksLo: LIVE7.lo }), liveRun, 2);
  T('[1] a resume that does hold the 7th pick: the O903 path, no exception needed', pv7.ok === true && pv7.n === 7 && !pv7.ckptPick, JSON.stringify(pv7));
  // take type (solo): the pick at the checkpoint was a card, so the resumed build lacks it
  const RS1 = 125700, dead = grow([], 3, 0, RS1, 1, CAS, [1, 2, 3]);
  const p3 = packed(dead), p2 = packed(dead.slice(0, 2)), b2 = replayBuild(dead.slice(0, 2), 0, RS1, 1, CAS, 18);
  T('[1] take type: the missing pick at 15 was a card (the build without it differs)', b2 != null && b2 !== replayBuild(dead, 0, RS1, 1, CAS, 18));
  const pvT = vp({ build: b2, picksLo: p2.lo, picksHi: p2.hi, seasonId: 0, runSeed: RS1, startDepth: 15, endDepth: 18, flags: RES | CAS | FIN }, { pk: { lo: p3.lo, hi: p3.hi } }, 1);
  T('[1] take type, solo 15 -> 18 -> ok through the exception', pvT.ok === true && pvT.n === 2 && pvT.ckptPick === true, JSON.stringify(pvT));
  // C = 5: no pick before the checkpoint
  const p1 = packed(dead.slice(0, 1));
  const f5 = { build: 0, picksLo: 0, picksHi: 0, seasonId: 0, runSeed: RS1, startDepth: 5, endDepth: 7, flags: RES | CAS };
  const pv5 = vp(f5, { pk: { lo: p1.lo, hi: p1.hi } }, 1);
  T('[1] C = 5: the run drew once, the resume has no pick and build 0 -> ok (the exception takes it)', pv5.ok === true && hasFix && perks.ckptPickFree({ lo: p1.lo, hi: p1.hi }, f5) === true, JSON.stringify(pv5));
  const pv5b = vp(Object.assign({}, f5, { build: b2 }), { pk: { lo: p1.lo, hi: p1.hi } }, 1);
  eq('[1] C = 5 with a build but no pick -> still perk_forge (build-without-picks)', rej(pv5b), [false, 'perk_forge', 'build-without-picks']);
  // C = 15 = the checkpoint AND the signing point (the signing comes right after the 3rd draw, the one at 15): the run's timeline drew
  //   at 15 and signed; the resumed session holds the 2 picks before it and no signing record. Within a cut of 3 (<= the signing draw)
  //   the signing record was never compared on a casual resume (O903: the resumed session may sign again) -- unchanged here.
  const RS3 = 125730, d3 = grow([], 3, 0, RS3, 1, CAS, [1, 2, 3]);
  const code3 = P.pactCodeOf(P.PACT_IDS[0], 1), b3s = ((replayBuild(d3, 0, RS3, 1, CAS, 15) & 0x7ffffff) | (code3 << 27)) >>> 0;
  const runSigned = { pk: withS(d3, 1) }, r2 = withS(d3.slice(0, 2), 0), b2u = replayBuild(d3.slice(0, 2), 0, RS3, 1, CAS, 17);
  T('[1] the run memory used here is a signed one (S 1, contract code in its build)', P.unpackPicks(runSigned.pk.lo, runSigned.pk.hi).pact === 1 && P.pactCodeOfBuild(b3s) === code3);
  const pv15 = vp({ build: b2u, picksLo: r2.lo, picksHi: r2.hi, seasonId: 0, runSeed: RS3, startDepth: 15, endDepth: 17, flags: RES | CAS }, runSigned, 1);
  T('[1] C = 15: the run signed after its draw at 15, the resume has the 2 picks before it and no signing -> ok (unsigned from here)', pv15.ok === true && pv15.ckptPick === true, JSON.stringify(pv15));
}

// the 12-09 contract-slot case (couch casual, two seats, season 0): the run memory as the state holds it (11 picks, signing record 3,
//   a 6 = self-pick swap at the 8th pick), the resumed 55 -> 60 record's build from the log line (contract code 2)
const PACT = { season: 0, runSeed: 2116196939, picks: [1, 2, 5, 3, 1, 2, 1, 6, 3, 2, 3], S: 3, build: 309795598, sd: 55, ed: 60 };
function replayBuildS(arr, S, season, runSeed, pc, flags, endDepth) {
  const a = pad(arr); a.pact = S;
  const r = P.replay(P.seasonSeed(season), a, endDepth, perks.replayOpts({ seasonId: season, runSeed, flags }, pc, 'ea'));
  return r.ok ? (r.build >>> 0) : null;
}
const pactRun = () => ({ pk: withS(PACT.picks, PACT.S) });
const pactTail = (picks, S, build) => { const p = withS(picks, S); return { build, picksLo: p.lo, picksHi: p.hi, seasonId: PACT.season, runSeed: PACT.runSeed, startDepth: PACT.sd, endDepth: PACT.ed, flags: RES | CAS | COUCH }; };
{
  const b10 = replayBuildS(PACT.picks.slice(0, 10), PACT.S, PACT.season, PACT.runSeed, 2, RES | CAS | COUCH, PACT.ed);
  T('[1] contract case: the log line\'s build = the replay of the first 10 picks with the signing record 3 (contract code 2; the chain holds a 6)',
    b10 === PACT.build && P.pactCodeOfBuild(PACT.build) !== 0 && PACT.picks.indexOf(6) >= 0 && P.drawIdxAt(PACT.sd) === 10 && P.maxDrawsByDepth(PACT.sd) === 11, 'b10=' + b10);
  const pvP = vp(pactTail(PACT.picks.slice(0, 10), PACT.S, PACT.build), pactRun(), 2);
  T('[1] contract case: signed run (S 3, n >= the signing draw) + a 6 before the checkpoint + the checkpoint pick missing -> ok through the exception',
    pvP.ok === true && pvP.n === 10 && pvP.build === PACT.build && pvP.ckptPick === true, JSON.stringify(pvP));
}

// ---- [2] the shapes that must stay rejected ----
{
  const PC = 2, FL = CAS | COUCH;
  const bentHead = LIVE.picks.slice(0, 3).concat([otherAt(LIVE.picks, 3, LIVE.season, LIVE.runSeed, PC, FL)]);
  const bent6 = grow(bentHead, 6, LIVE.season, LIVE.runSeed, PC, FL, [1, 2, 3, 5]), pb = packed(bent6);
  eq('[2] a pick before the checkpoint changed (draw at 20) -> perk_chain prefix',
    rej(vp(liveTail({ build: replayBuild(bent6, LIVE.season, LIVE.runSeed, PC, FL, 36), picksLo: pb.lo, picksHi: pb.hi }), liveRun, PC)), [false, 'perk_chain', 'prefix']);
  const p5 = packed(LIVE.picks.slice(0, 5));
  eq('[2] two picks missing (the run\'s 7 -> 5) -> perk_chain prefix',
    rej(vp(liveTail({ build: replayBuild(LIVE.picks.slice(0, 5), LIVE.season, LIVE.runSeed, PC, FL, 36), picksLo: p5.lo }), liveRun, PC)), [false, 'perk_chain', 'prefix']);
  const alt7 = LIVE.picks.slice(0, 6).concat([otherAt(LIVE.picks, 6, LIVE.season, LIVE.runSeed, PC, FL)]), pa = packed(alt7);
  const pv7d = vp(liveTail({ build: replayBuild(alt7, LIVE.season, LIVE.runSeed, PC, FL, 36), picksLo: pa.lo, picksHi: pa.hi }), liveRun, PC);
  T('[1] the checkpoint pick present but different from the run\'s (a later client draws it again) -> ok (ckptPick)', pv7d.ok === true && pv7d.n === 7 && pv7d.ckptPick === true, JSON.stringify(pv7d));
  const alt9 = grow(alt7, 9, LIVE.season, LIVE.runSeed, PC, FL, [1, 2, 3, 5]), p9 = packed(alt9);
  const pv9 = vp(liveTail({ build: replayBuild(alt9, LIVE.season, LIVE.runSeed, PC, FL, 46), picksLo: p9.lo, picksHi: p9.hi, endDepth: 46 }), liveRun, PC);
  T('[1] ... and with the picks after it (draws at 40 and 45) -> ok', pv9.ok === true && pv9.n === 9 && pv9.ckptPick === true, JSON.stringify(pv9));
  const pre6 = LIVE.picks.slice(0, 5).concat([otherAt(LIVE.picks, 5, LIVE.season, LIVE.runSeed, PC, FL)]), pp = packed(pre6);
  eq('[2] the pick right before the checkpoint (draw at 30) changed -> perk_chain prefix',
    rej(vp(liveTail({ build: replayBuild(pre6, LIVE.season, LIVE.runSeed, PC, FL, 36), picksLo: pp.lo, picksHi: pp.hi }), liveRun, PC)), [false, 'perk_chain', 'prefix']);
  eq('[2] a competitive resume with the checkpoint pick changed -> perk_chain prefix (competitive extends the whole log)',
    rej(vp(liveTail({ build: replayBuild(alt7, LIVE.season, LIVE.runSeed, PC, COUCH | COMP, 36), picksLo: pa.lo, picksHi: pa.hi, flags: FIN | RES | COUCH | COMP }), liveRun, PC)), [false, 'perk_chain', 'prefix']);
  eq('[2] the live tail on a casual segment that is NOT a resume -> perk_chain prefix', rej(vp(liveTail({ flags: FIN | CAS | COUCH }), liveRun, PC)), [false, 'perk_chain', 'prefix']);
  eq('[2] the live tail on a competitive resume -> perk_chain prefix', rej(vp(liveTail({ flags: FIN | RES | COUCH | COMP }), liveRun, PC)), [false, 'perk_chain', 'prefix']);
  eq('[2] resumed + casual + competitive bits together -> perk_chain prefix', rej(vp(liveTail({ flags: FIN | RES | CAS | COUCH | COMP }), liveRun, PC))[1], 'perk_chain');
  eq('[2] the live tail resumed at 37 (not a draw level) -> perk_chain prefix', rej(vp(liveTail({ startDepth: 37, endDepth: 38 }), liveRun, PC)), [false, 'perk_chain', 'prefix']);
  // the signing record at C = 20 (the 4th draw; the signing draw is the 3rd): the full cut compares it, so must the exception
  const RS2 = 125720, d4 = grow([], 4, 0, RS2, 1, CAS, [1, 2, 3, 5]), b3 = replayBuild(d4.slice(0, 3), 0, RS2, 1, CAS, 22);
  const runDeclined = { pk: withS(d4, 4) }, runPlain = { pk: withS(d4, 0) };
  const t3 = (S, build) => { const pk = withS(d4.slice(0, 3), S); return { build, picksLo: pk.lo, picksHi: pk.hi, seasonId: 0, runSeed: RS2, startDepth: 20, endDepth: 22, flags: RES | CAS }; };
  const okSame = vp(t3(4, b3), runDeclined, 1);
  T('[2] C = 20, the run declined the contract and so does the resume -> ok (the exception keeps the signing record equal)', okSame.ok === true && okSame.ckptPick === true, JSON.stringify(okSame));
  eq('[2] C = 20, the run declined, the resume shows no signing record -> perk_chain prefix', rej(vp(t3(0, b3), runDeclined, 1)), [false, 'perk_chain', 'prefix']);
  eq('[2] C = 20, the run never met the signing, the resume declines -> perk_chain prefix', rej(vp(t3(4, b3), runPlain, 1)), [false, 'perk_chain', 'prefix']);
  const code = P.pactCodeOf(P.PACT_IDS[0], 1), bC = ((b3 & 0x7ffffff) | (code << 27)) >>> 0;
  eq('[2] C = 20, the run never met the signing, the resume claims a contract -> perk_chain prefix', rej(vp(t3(1, bC), runPlain, 1)), [false, 'perk_chain', 'prefix']);
  const pvB = vp(liveTail({ build: (LIVE.build + 1) >>> 0 }), liveRun, PC);
  T('[2] the exception does not touch the build replay: a wrong build on the live shape -> perk_forge', pvB.ok === false && pvB.reason === 'perk_forge', JSON.stringify(pvB));
  eq('[2] a caller that opts out (ckptFree: false -- how casualLateResumeAt would take the late-resume half back) -> perk_chain prefix again',
    rej(vp(liveTail({ ckptFree: false }), liveRun, PC)), [false, 'perk_chain', 'prefix']);
}

// ---- main() harness (copied tree + one sealed test key; a stub Steam) ----
const PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');
const PRIV = crypto.createPrivateKey({ key: Buffer.concat([PKCS8_PREFIX, Buffer.from('9d'.repeat(32), 'hex')]), format: 'der', type: 'pkcs8' });
const PUB = crypto.createPublicKey(PRIV).export({ type: 'spki', format: 'der' }).slice(-32).toString('hex');
const KEY_ID = 2099111801;
const SID = (n) => '7656119800' + String(n).padStart(7, '0');
const sidPair = (sid) => { const b = BigInt(sid); return [Number(b & 0xFFFFFFFFn) | 0, Number((b >> 32n) & 0xFFFFFFFFn) | 0]; };
const keyOf = (d) => d[3] + '_' + d[4] + '_' + d[2];
// guard-signed couch casual segment (layout of test/couch-casual-settle.js couchRec, perk + reroll words filled)
function couchRec(sid, id, runSeed, o) {
  const n = o.n || 2;
  const d = [0xB1, 3, 7, A.hash32(id), runSeed, 0, 1, 0, n, 300];
  const seats = o.seats || [600, 400, 300, 200];
  for (let i = 0; i < n; i++) d.push(seats[i] | 0);
  d.push(o.disp | 0);
  for (let i = 0; i < n; i++) { const p = sidPair(sid); d.push(p[0], p[1]); }
  d.push(o.sd | 0, o.ed | 0, o.conts | 0, 0, o.season | 0, o.flags, o.build >>> 0, o.lo | 0, o.hi | 0, o.rl | 0, o.rh | 0, (o.tag | 0) & A.RESUME_TAG_MASK);
  d.push(0xD8 | (1 << 8) | (n << 16), 1 | (2 << 8) | (3 << 16) | (4 << 24));
  d.push(0xE8 | (1 << 8) | (21 << 16), KEY_ID, 1, 0, 0x1234, 0x5678);
  const sig = crypto.sign(null, A.toBytes(d), PRIV);
  for (let i = 0; i < 16; i++) d.push(sig.readInt32LE(i * 4));
  return d;
}
// guard-signed solo segment (attVer 5, BASE_LEN 30; layout of test/resume-replay.js seg, perk + reroll words filled)
function soloRec(sid, id, runSeed, o) {
  const [lo, hi] = sidPair(sid);
  const b = [0xB1, 3, 7, A.hash32(id), runSeed, 0, 1, 0, 1,
    300, o.score == null ? 1000 : o.score, o.disp | 0, lo, hi, o.sd | 0, o.ed | 0, 0, 0, o.season | 0, o.flags | 0,
    KEY_ID, (5 | (((o.tag | 0) & A.RESUME_TAG_MASK) << A.RESUME_TAG_SHIFT)) | 0, 0, 0, 0, o.build >>> 0, o.lo | 0, o.hi | 0, o.rl | 0, o.rh | 0];
  const sig = crypto.sign(null, A.toBytes(b), PRIV);
  const d = b.slice();
  for (let i = 0; i < 16; i++) d.push(sig.readInt32LE(i * 4));
  return d;
}
const start7 = (hash, sid, runSeed) => { const p = sidPair(sid); return [0xB2, 1, 7, hash | 0, runSeed, 0, 0, 0, 1, 0, 0, 0, p[0], p[1]]; };   // the guard's single-shape start

function copyTree(root, tag) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'o1257-' + tag + '-'));
  require(path.join(root, 'test', 'root-listing')).copyRootTree(root, dir, ['.git', 'test', 'node_modules']);
  const kf = path.join(dir, 'attest-keys.json');
  const j = JSON.parse(fs.readFileSync(kf, 'utf8'));
  j.keys[String(KEY_ID)] = { pubs: [PUB], sealed: true, at: '2026-10-01T00:00:00.000Z' };
  fs.writeFileSync(kf, JSON.stringify(j, null, 2));
  return dir;
}
const SRC = fs.readFileSync(path.join(ROOT, 'validate.js'), 'utf8');
const FILE_VARS = Array.from(new Set(Array.from(SRC.matchAll(/process\.env\.([A-Z0-9_]+_FILE)\b/g), m => m[1]))).filter((k) => k !== 'RECOVER_FILE');
const STUB = [
  "const fs = require('fs');",
  "const FX = JSON.parse(fs.readFileSync(process.env.STUB_FIXTURE, 'utf8'));",
  'const byId = {}; for (const b of FX.boards) byId[String(b.id)] = b;',
  'let nextId = 90000;',
  'const resp = (o) => { const t = JSON.stringify(o); return { ok: true, status: 200, text: async () => t }; };',
  'global.fetch = async (url, init) => {',
  '  const u = String(url);',
  "  if (init && init.method === 'POST') {",
  "    fs.appendFileSync(process.env.STUB_LOG, JSON.stringify({ url: u, body: String(init.body || '') }) + '\\n');",
  '    if (/FindOrCreateLeaderboard/.test(u)) { const id = nextId++; return resp({ result: { result: 1, leaderboard: { leaderBoardID: id, leaderboardid: id } } }); }',
  '    return resp({ result: { result: 1 } });',
  '  }',
  '  if (/GetLeaderboardsForGame/.test(u)) return resp({ response: { leaderboards: FX.boards.map(b => ({ id: b.id, name: b.name, entries: b.entries.length })) } });',
  '  if (/GetLeaderboardEntries/.test(u)) {',
  '    const b = byId[/leaderboardid=([0-9]+)/.exec(u)[1]];',
  '    let ents = b ? b.entries : [];',
  '    const around = /RequestAroundUser/.test(u) ? /steamid=([0-9]+)/.exec(u)[1] : null;',
  '    if (around) ents = ents.filter(e => String(e.steamID) === around);',
  '    const rs = /rangestart=([0-9]+)/.exec(u);',
  '    if (!around && rs && Number(rs[1]) > 1) ents = [];',
  "    return resp({ leaderboardEntryInformation: { leaderboardEntries: ents.map(e => ({ steamID: String(e.steamID), score: e.score | 0, detailData: e.detailData || '' })) } });",
  '  }',
  '  return resp({});',
  '};',
].join('\n');
const hexLE = (arr) => arr.map(n => { const b = ((n | 0) >>> 0).toString(16).padStart(8, '0'); return b.slice(6, 8) + b.slice(4, 6) + b.slice(2, 4) + b.slice(0, 2); }).join('');
function runCron(tree, boards, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'o1257-run-'));
  try {
    const stub = path.join(dir, 'stub.js'); fs.writeFileSync(stub, STUB);
    const fxPath = path.join(dir, 'fx.json');
    fs.writeFileSync(fxPath, JSON.stringify({ boards: boards.map(b => ({ id: b.id, name: b.name, entries: (b.entries || []).map(e => ({ steamID: e.steamID, score: e.score | 0, detailData: hexLE(e.details || []) })) })) }));
    const logPath = path.join(dir, 'post.log'); fs.writeFileSync(logPath, '');
    const sumPath = path.join(dir, 'summary.md'); fs.writeFileSync(sumPath, '');
    const stateEnv = {};
    for (const k of FILE_VARS) stateEnv[k] = path.join(dir, k.toLowerCase() + '.json');
    for (const k of Object.keys(files || {})) if (stateEnv[k]) fs.writeFileSync(stateEnv[k], JSON.stringify(files[k]));
    const base = Object.assign({}, process.env);
    for (const k of SCRUB) delete base[k];
    const e = Object.assign(base, {
      STEAM_PUBLISHER_KEY: 'k', APPID: '1', LB_PREFIX: 'shard_', RANKED_LB: 'rating', LP_LB: 'points', XP_LB: 'progress', STATE_SALT: 's',
      SEASON_NOW: '2026-10-01T00:00:00Z', STUB_FIXTURE: fxPath, STUB_LOG: logPath, GITHUB_STEP_SUMMARY: sumPath, CONCURRENCY: '1',
      STRICT_BOARDS: '0', READ_RETRY_MS: '0', RECOVER_FILE: path.join(dir, 'no-recover.json'), RESUME_TAG_REQUIRED: '0',
    }, stateEnv);
    const r = spawnSync(process.execPath, ['-r', stub, path.join(tree, 'validate.js')], { env: e, encoding: 'utf8', cwd: dir, timeout: 180000, maxBuffer: 64 * 1024 * 1024 });
    const posts = fs.readFileSync(logPath, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
    const state = {};
    for (const k of FILE_VARS) { try { state[k] = JSON.parse(fs.readFileSync(stateEnv[k], 'utf8')); } catch (err) {} }
    return { code: r.status, out: (r.stdout || '') + (r.stderr || ''), posts, state };
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (err) {} }
}
// carry a run's state into the next run as if `ms` of wall time had passed (stored instants move back instead)
function advance(state, ms) {
  const files = JSON.parse(JSON.stringify(state));
  const st = files.STARTS_FILE || {};
  for (const k of Object.keys(st)) { if (st[k] && st[k].t0) st[k].t0 -= ms; if (st[k] && st[k].absentAt) st[k].absentAt -= ms; if (k.charAt(0) === '~' && st[k] && st[k].r) st[k].r -= ms; }
  const so = files.SOLO_FILE;
  if (so) {
    for (const k of Object.keys(so.runs || {})) if (so.runs[k].t) so.runs[k].t -= ms;
    for (const k of Object.keys(so.wait || {})) if (so.wait[k].t0) so.wait[k].t0 -= ms;
  }
  return files;
}
const LB = { xp: 5, cp: 8, casSolo: 25, couchCas: 20, couchCasBox: 21 };
function world(recs) {
  const boards = [];
  for (let i = 0; i < 50; i++) boards.push({ id: 1000 + i, name: 'shard_' + i, entries: [] });
  const used = {}, sids = new Set();
  for (const r of recs) { sids.add(r.sid); used[r.sid] = r.shard != null ? r.shard : (used[r.sid] || 0); boards[used[r.sid]++].entries.push({ steamID: r.sid, score: 1, details: r.d }); }
  boards.push({ id: LB.xp, name: 'progress', entries: [] }, { id: LB.cp, name: 'cp_bank', entries: [...sids].map(s => ({ steamID: s, score: 1000 })) },
    { id: 9, name: 'trust_tier', entries: [] }, { id: 10, name: 'report_box', entries: [] },
    { id: 16, name: 'endless_comp_duo', entries: [] }, { id: 22, name: 'endless_board', entries: [] }, { id: 23, name: 'endless_board_trio', entries: [] },
    { id: 24, name: 'endless_board_quad', entries: [] }, { id: LB.casSolo, name: 'endless_board_solo', entries: [] }, { id: 26, name: 'endless_board_overall', entries: [] },
    { id: 6, name: 'rating', entries: [] }, { id: 7, name: 'points', entries: [] },
    { id: 18, name: 'endless_comp_couch', entries: [] }, { id: 19, name: 'endless_save_box_couch', entries: [] },
    { id: LB.couchCas, name: 'endless_board_couch', entries: [] }, { id: LB.couchCasBox, name: 'endless_save_box_casual_couch', entries: [] });
  return boards;
}
// steps: [msSincePrevious, recs]; files0 seeds the first run
function timeline(tree, steps, files0) {
  const out = []; let state = null;
  for (const [ms, recs] of steps) {
    const files = state ? advance(state, ms) : files0;
    const r = runCron(tree, world(recs), files);
    out.push(r); state = r.state;
    if (r.code !== 0) break;
  }
  return out;
}
const HOUR = 3600 * 1000;
const writesTo = (r, id, sid) => r.posts.filter((x) => /SetLeaderboardScore/.test(x.url) && new RegExp('leaderboardid=' + id + '(&|$)').test(x.body) && (!sid || new RegExp('steamid=' + sid + '(&|$)').test(x.body)));
const procHas = (r, m) => (r.state.PROCESSED_FILE || []).indexOf(m) >= 0;
const flaggedOf = (r, sid) => ((((r.state.SIGNALS_FILE || {}).players || {})[v.pid(sid)] || {}).f | 0);
const trustFl = (r, sid) => ((((r.state.TRUST_FILE || {}).acct || {})[v.pid(sid)] || {}).ev || []).filter((e) => e.s === 'fl').length;
const linesOf = (r, m) => r.out.split('\n').filter((l) => l.indexOf(m) >= 0).join('\n').slice(0, 1500);
const brk = (rs, n, tag) => { if (rs.length === n && rs.every(r => r.code === 0)) return false; bad(tag + ': run ' + rs.length + ' exit ' + (rs[rs.length - 1] || {}).code + '\n' + ((rs[rs.length - 1] || {}).out || '').slice(-2500)); return true; };

// the scenarios, on a tree (the mutation children run them on a mutated copy)
function scenarios(tree, only) {
  // ---- [3] the live case: couch casual two seats, run memory as the live state had it, resumed 35 -> 36 FINAL ----
  if (!only || only === 3) {
    const S = SID(12573), RS = LIVE.runSeed;
    const key = v.teamRunKey([S, S], LIVE.season, RS);
    const seed = { SOLO_FILE: { runs: { [key]: { max: 35, ms: 0, saves: {}, t: Date.now(), seg0: 1, final: 1, k: 1, pk: { lo: LIVE.pkLo, hi: 0 }, rr: { lo: LIVE.rrLo, hi: 0 } } }, wait: {}, ms: {} } };
    const segR = couchRec(S, 'o1257-live-r0', RS, { sd: 35, ed: 36, season: LIVE.season, flags: FIN | RES | CAS | COUCH, build: LIVE.build, lo: LIVE.tailLo, hi: 0, rl: LIVE.rrLo, tag: 0x1257, seats: [300, 200] });
    const m = keyOf(segR), stR = { sid: S, d: start7(segR[3], S, RS) };
    const rs = timeline(tree, [[0, [stR]], [2 * HOUR, [stR, { sid: S, d: segR, shard: 1 }]], [2 * HOUR, [stR, { sid: S, d: segR, shard: 1 }]]], seed);
    if (!brk(rs, 3, '[3]')) {
      const r1 = rs[1];
      T('[3] the resumed 35 -> 36 segment settles in the couch lane, revived by a casual token resume', /couch settle .* couch pc 2 casual .*revived by a casual token resume/.test(r1.out) && procHas(r1, m), linesOf(r1, m));
      T('[3] no perk REJECT for it', !/perk REJECT/.test(linesOf(r1, m)), linesOf(r1, m));
      T('[3] nobody flagged: signals f = 0, no trust fl event', flaggedOf(r1, S) === 0 && trustFl(r1, S) === 0, 'f=' + flaggedOf(r1, S) + ' fl=' + trustFl(r1, S));
      const run = ((r1.state.SOLO_FILE || {}).runs || {})[key] || {};
      T('[3] the run memory takes the resumed log: pk = its 6 picks, the row tag recorded, max 36', run.pk && run.pk.lo === LIVE.tailLo && run.pk.hi === 0 && run.revs && run.revs[0x1257] === m && run.max === 36,
        JSON.stringify(run));
      T('[3] the next run: nothing settles twice, still nobody flagged', !/couch settle /.test(linesOf(rs[2], m)) && flaggedOf(rs[2], S) === 0);
    }
  }
  // ---- [4] solo casual: resumed 15 -> 16 short of the card at 15, then a plain 16 -> 21 that crosses the draw level 20 (no new pick) ----
  if (!only || only === 4) {
    const S = SID(12574), RS = 125740, SEA = 0;
    const dead = grow([], 3, SEA, RS, 1, CAS, [1, 2, 3]);   // the dead timeline: cards at 5, 10, 15
    const pd = packed(dead), pr = packed(dead.slice(0, 2));
    const bR = replayBuild(dead.slice(0, 2), SEA, RS, 1, CAS, 21);
    const key = v.soloRunKey(v.pid(S), SEA, RS);
    const seed = { SOLO_FILE: { runs: { [key]: { max: 15, ms: 0, saves: {}, t: Date.now(), seg0: 1, final: 1, k: 1, pk: { lo: pd.lo, hi: pd.hi } } }, wait: {}, ms: {} } };
    const segR = soloRec(S, 'o1257-solo-r0', RS, { sd: 15, ed: 16, flags: CAS | RES, build: bR, lo: pr.lo, hi: pr.hi, tag: 0x1258, score: 3000 });
    const segN = soloRec(S, 'o1257-solo-r1', RS, { sd: 16, ed: 21, flags: CAS | FIN, build: bR, lo: pr.lo, hi: pr.hi, score: 4000 });
    const mR = keyOf(segR), mN = keyOf(segN);
    const stR = { sid: S, d: start7(segR[3], S, RS) }, stN = { sid: S, d: start7(segN[3], S, RS), shard: 3 };
    const r0 = [stR], r1 = [stR, { sid: S, d: segR, shard: 1 }], r2 = r1.concat([stN]), r3 = r2.concat([{ sid: S, d: segN, shard: 4 }]);
    const rs = timeline(tree, [[0, r0], [2 * HOUR, r1], [2 * HOUR, r2], [2 * HOUR, r3]], seed);
    if (!brk(rs, 4, '[4]')) {
      T('[4] the solo casual resume 15 -> 16 (short of the card at 15) settles (revived), no perk REJECT', /solo settle .* casual depth 15->16 .*revived by a casual token resume/.test(rs[1].out) && procHas(rs[1], mR)
        && !/perk REJECT/.test(linesOf(rs[1], mR)), linesOf(rs[1], mR));
      T('[4] the plain 16 -> 21 FINAL segment with the same 2 picks (crossed 20, no new pick) settles too', /solo settle .* casual depth 16->21/.test(rs[3].out) && procHas(rs[3], mN) && !/after-final|REJECT/.test(linesOf(rs[3], mN)),
        linesOf(rs[3], mN));
      T('[4] the casual solo ladder written for the resumed timeline', writesTo(rs[3], LB.casSolo, S).length === 1, 'n=' + writesTo(rs[3], LB.casSolo, S).length);
      T('[4] nobody flagged', flaggedOf(rs[3], S) === 0 && trustFl(rs[3], S) === 0, 'f=' + flaggedOf(rs[3], S) + ' fl=' + trustFl(rs[3], S));
    }
  }
  // ---- [5] a resume two picks short -> still rejected + flagged ----
  if (!only || only === 5) {
    const S = SID(12575), RS = 125750, SEA = 0;
    const dead = grow([], 4, SEA, RS, 1, CAS, [1, 2, 3]);   // cards at 5, 10, 15, 20
    const pd = packed(dead), p2 = packed(dead.slice(0, 2));
    const key = v.soloRunKey(v.pid(S), SEA, RS);
    const seed = { SOLO_FILE: { runs: { [key]: { max: 20, ms: 0, saves: {}, t: Date.now(), seg0: 1, final: 1, k: 1, pk: { lo: pd.lo, hi: pd.hi } } }, wait: {}, ms: {} } };
    const segR = soloRec(S, 'o1257-two-r0', RS, { sd: 20, ed: 22, flags: CAS | RES | FIN, build: replayBuild(dead.slice(0, 2), SEA, RS, 1, CAS, 22), lo: p2.lo, hi: p2.hi, tag: 0x1259, score: 2000 });
    const m = keyOf(segR), stR = { sid: S, d: start7(segR[3], S, RS) };
    const rs = timeline(tree, [[0, [stR]], [2 * HOUR, [stR, { sid: S, d: segR, shard: 1 }]]], seed);
    if (!brk(rs, 2, '[5]')) {
      T('[5] a resume at 20 with only the first 2 of the run\'s 4 picks -> perk REJECT (perk_chain: prefix), not settled', /perk REJECT \(perk_chain: prefix\)/.test(linesOf(rs[1], m)) && !/solo settle /.test(linesOf(rs[1], m)), linesOf(rs[1], m));
      T('[5] ... and flagged as before', flaggedOf(rs[1], S) === 1 && trustFl(rs[1], S) === 1, 'f=' + flaggedOf(rs[1], S) + ' fl=' + trustFl(rs[1], S));
    }
  }
  // ---- [7] the resume is below the old line's head (43613f39's shape, 12-09): the old line went to 25, the resume at 15 settles, the
  //   resumed line's 20 -> 25 ends at the head -> chain-back (a replay: nothing paid, nobody flagged, processed), its 25 -> 30 settles.
  //   The head never comes down (soloAdvance only raises run.max) -- what the reconcile does after any casual resume; the one-shot
  //   re-settlement's dry run sees the same, so its apply must not hold such a run for the chain-back (tools/resettle-once.js [17])
  if (!only || only === 7) {
    const S = SID(12577), RS = 125770, SEA = 0;
    const dead = grow([], 5, SEA, RS, 1, CAS, [1, 2, 3]);   // the old line: cards at 5, 10, 15, 20, 25, FINAL at 25
    const pd = packed(dead), pr = packed(dead.slice(0, 2));
    const key = v.soloRunKey(v.pid(S), SEA, RS);
    const seed = { SOLO_FILE: { runs: { [key]: { max: 25, ms: 0, saves: {}, t: Date.now(), seg0: 1, final: 1, k: 1, pk: { lo: pd.lo, hi: pd.hi } } }, wait: {}, ms: {} } };
    const segR = soloRec(S, 'o1257-below-r0', RS, { sd: 15, ed: 20, flags: CAS | RES, build: replayBuild(dead.slice(0, 2), SEA, RS, 1, CAS, 20), lo: pr.lo, hi: pr.hi, tag: 0x125a, score: 3000 });
    const segB = soloRec(S, 'o1257-below-r1', RS, { sd: 20, ed: 25, flags: CAS, build: replayBuild(dead.slice(0, 2), SEA, RS, 1, CAS, 25), lo: pr.lo, hi: pr.hi, score: 3500 });
    const segN = soloRec(S, 'o1257-below-r2', RS, { sd: 25, ed: 30, flags: CAS | FIN, build: replayBuild(dead.slice(0, 2), SEA, RS, 1, CAS, 30), lo: pr.lo, hi: pr.hi, score: 4000 });
    const mR = keyOf(segR), mB = keyOf(segB), mN = keyOf(segN);
    const stR = { sid: S, d: start7(segR[3], S, RS) }, stB = { sid: S, d: start7(segB[3], S, RS), shard: 3 }, stN = { sid: S, d: start7(segN[3], S, RS), shard: 5 };
    const r0 = [stR], r1 = [stR, { sid: S, d: segR, shard: 1 }, stB], r2 = r1.concat([{ sid: S, d: segB, shard: 4 }, stN]), r3 = r2.concat([{ sid: S, d: segN, shard: 6 }]);
    const rs = timeline(tree, [[0, r0], [2 * HOUR, r1], [2 * HOUR, r2], [2 * HOUR, r3]], seed);
    if (!brk(rs, 4, '[7]')) {
      T('[7] the casual resume at 15 below the old head 25 settles (revived)', /solo settle .* casual depth 15->20 .*revived by a casual token resume/.test(rs[1].out) && procHas(rs[1], mR), linesOf(rs[1], mR));
      T('[7] the resumed line\'s 20 -> 25 (ends at the head) is refused chain-back and processed', /chain REJECT \(chain-back\) depth 20->25/.test(linesOf(rs[2], mB)) && procHas(rs[2], mB), linesOf(rs[2], mB));
      T('[7] its 25 -> 30 (starts at the head) settles', /solo settle .* casual depth 25->30/.test(rs[3].out) && procHas(rs[3], mN) && !/REJECT/.test(linesOf(rs[3], mN)), linesOf(rs[3], mN));
      T('[7] nobody flagged (the chain-back is a replay, not a forgery)', flaggedOf(rs[3], S) === 0 && trustFl(rs[3], S) === 0, 'f=' + flaggedOf(rs[3], S) + ' fl=' + trustFl(rs[3], S));
    }
  }
}

const TREE = copyTree(ROOT, 'fix');
try { scenarios(TREE); } finally { try { fs.rmSync(TREE, { recursive: true, force: true }); } catch (e) {} }

// contract case, still rejected: another signing record (S 1 for the run's 3: the full cut compares it), a pick before the checkpoint
//   changed (the 6 -> 1)
{
  const pvS = vp(pactTail(PACT.picks.slice(0, 10), 1, PACT.build), pactRun(), 2);
  eq('[2] contract case, the record signed otherwise (S 1 for 3) -> still perk_chain prefix', rej(pvS), [false, 'perk_chain', 'prefix']);
  const p6 = PACT.picks.slice(0, 10); p6[7] = 1;
  const pv6 = vp(pactTail(p6, PACT.S, PACT.build), pactRun(), 2);
  eq('[2] contract case, the 6 before the checkpoint changed -> still perk_chain prefix', rej(pv6), [false, 'perk_chain', 'prefix']);
}

// ---- [6] mutations: each must turn this file red ----
if (!NO_MUT) {
  const PERKS_SRC = fs.readFileSync(path.join(ROOT, 'perks.js'), 'utf8');
  const MUTS = [
    ['the exception not called (back to the O903 prefix alone)', '&& ckptPickFree(run.pk, f);', '&& false;'],
    ['the free pick moved one further back (the pick right before the checkpoint freed too)', 'const m = Math.min(na, cut - 1);', 'const m = Math.min(na, cut - 2);'],
    ['the draw-level check dropped (any resume depth)', 'if (P.drawIdxAt((f && f.startDepth) | 0) !== cut - 1) return false;', ''],
    ['the signing rule dropped (= compared at the cut one short)', 'if (cut > P.PACT_AT_DRAW) {', 'if (false) {'],
    ['a signed run never freed (the contract case back to perk_chain prefix)', 'const n = Math.min(na, cut), sp = a.pact | 0, sc = b.pact | 0;\n    if (sp !== 0) { if (n >= P.PACT_AT_DRAW && sc !== sp) return false; }', 'const n = Math.min(na, cut), sp = a.pact | 0, sc = b.pact | 0;\n    if (sp !== 0) return false;'],
    ['the casual-only gate dropped (a competitive or non-resumed segment let in)', "const cut = chainCutOf(f);\n  if (cut == null || cut < 1) return false;\n  if (((f && f.flags) | 0) & require('./attest.js').SEG_COMP) return false;",
      'const cut = load().maxDrawsByDepth((f && f.startDepth) | 0);\n  if (cut < 1) return false;'],
  ];
  for (const [label, from, to] of MUTS) {
    const n = PERKS_SRC.split(from).length - 1;
    if (n !== 1) { bad('[6] mutation anchor for "' + label + '" occurs ' + n + ' times in perks.js (want 1)'); continue; }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'o1257-mut-'));
    try {
      require(path.join(ROOT, 'test', 'root-listing')).copyRootTree(ROOT, dir, ['.git', 'node_modules']);
      fs.copyFileSync(__filename, path.join(dir, 'test', path.basename(__filename)));   // run as the repro from outside the tree: the child is this same file
      fs.writeFileSync(path.join(dir, 'perks.js'), PERKS_SRC.replace(from, () => to));
      const r = spawnSync(process.execPath, [path.join(dir, 'test', path.basename(__filename)), dir, '--no-mut'], { encoding: 'utf8', timeout: 300000, maxBuffer: 64 * 1024 * 1024 });
      const fails = ((r.stdout || '').match(/^ {2}FAIL {2}.*$/gm) || []);
      T('[6] mutation "' + label + '" -> red (' + fails.length + ' FAIL)', r.status === 1 && fails.length > 0, 'exit ' + r.status + '\n' + (r.stdout || '').slice(-1200) + (r.stderr || '').slice(-600));
    } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} }
  }
}

console.log(failN ? ('\n' + failN + ' FAILED') : '\nall ok');
process.exit(failN ? 1 : 0);
