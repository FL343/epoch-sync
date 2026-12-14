'use strict';
// Nightly read-only invariant audit (independent of the 5-min reconcile loop).
//
// What it proves, every night, for free:
//   1. Board inventory -- every provisioned board still resolves (positive form of the
//      reconcile loop's STRICT_BOARDS gate, which only trips when a run needs the board).
//   2. Foreign-writer probe -- every entry on a Trusted-writes board must map (via the
//      state HMAC) to a player the cron itself has settled/penalized/signaled. An entry
//      outside that closure means the board's trusted-writes flag regressed, the publisher
//      key leaked, or state was lost -- all of which warrant a loud failure (e-mail).
//      This is the practical permission-regression probe: the Web API cannot read a
//      board's read/write configuration, but a misconfig manifests as foreign entries.
//   3. Shard/report hygiene + scale telemetry -- record/attestation/garbage counts,
//      state sizes, page-cap hits; the numbers that say when to raise CONCURRENCY,
//      split shard reads across matrix jobs, or move state off git.
//
// Output discipline (public logs): generic board labels + 8-hex pseudonyms + counts.
// Never board names from env, never raw steamIDs, never key material.
const fs = require('fs');
const { readBoardAll, pid, decodeDetails, getJson, BASE, TRUST_LB, REPORT_LB, START_MAGIC, REPORT_MAGIC, CP_LB, ENDLESS_LB, REDEEM_LB, GRANT_LB,
  ENDLESS_LB_SOLO, ENDLESS_LB_TRIO, ENDLESS_LB_QUAD, ENDLESS_LB_OVERALL, ENDLESS_COMP_LB, ENDLESS_COMP_LB_DUO, ENDLESS_COMP_LB_TRIO, ENDLESS_COMP_LB_QUAD, ENDLESS_COMP_LB_OVERALL,
  ENDLESS_LB_CLASSIC_SOLO, ENDLESS_LB_CLASSIC_DUO, ENDLESS_LB_CLASSIC_TRIO, ENDLESS_LB_CLASSIC_QUAD, ENDLESS_LB_CLASSIC_OVERALL, ENDLESS_CUP_HONOR_LB, ENDLESS_COMP_LB_COUCH, ENDLESS_LB_COUCH,
  LIKE_BOX_LB, LIKE_COUNT_LB, ENDLESS_CUP_HALL_LB } = require('./validate.js');
const v = require('./validate.js');   // O348 (3): shardPlan / LEDGER_SHARDS / sandboxOn
const campaign = require('./campaign.js');   // O919: re-verify the campaign box (the campaign-clear grant lane keeps no state)
// O919 (2026-11-19; audit red 11-18 / 11-19, 2 then 6 grant rows "outside cron state"): the grant box has FOUR writer lanes in
//   validate.js, and only the first matches the closure below (skill / xp / leavers / signals.players) -- the old comment's
//   "a granted player necessarily had wallet balance" was true while redeems were the only writer:
//     processRedeems         a CP wallet = settled matchmade play                    -> already in the closure
//     processCampaignGrants  a guard-signed campaign clear on the campaign box       -> campaign-only players have no settled match
//     processSupporters      a DLC owner probed as a writer / roster of a fresh record -> that record may never settle (launch night:
//                            two owners' 0->76 duo run was sanity-rejected, they got the supporter bit and nothing else)
//     processClassicOwners   a classic owner probed from the same candidate set      -> same
//   The grant label therefore gets three extra sources (grantClosureExtra), for that label only: a rating / points / xp row of a
//   player known only to these lanes is still a foreign entry. A new grant-box writer lane must be added here with its source
//   (test/audit-invariants.js counts the write sites in validate.js against this list).
const GRANT_LANES = Object.freeze(['processRedeems', 'processCampaignGrants', 'processSupporters', 'processClassicOwners', 'processSeasonGrants']);   // O1152 H3: + the season rewards (its players are on the points boards: skill / xp rows, already in the closure)
// a campaign box row explains its owner's grant row when it would be granted today (verified, sealed key, owner = embedded id), or
//   when it is signed by a build key since retired (held): the signature still verifies, the lane only stops re-granting from it
function campaignRowExplains(details, owner, pubTable, allowDevKey) {
  const vd = campaign.verifyCampaignRecord(details, pubTable);
  if (vd.ok) return campaign.campaignGrantPlan(vd, { owner, allowDevKey }).bits.length > 0;
  return !!(vd.pending && /^key-/.test(String(vd.reason || '')) && vd.fields && String(vd.fields.steamId) === String(owner));
}
// pure: the extra closure of the grant label. sup = supporters.json (an ever-detected owner keeps f > 0 after a refund; the bit is
//   never taken back), classic = classic.json (no ever-owned marker and the revocable bit leaves a row behind -> every probed key),
//   campaignRows = [{ steamID, details }] of the campaign box, explains(details, steamID) -> bool.
function grantClosureExtra(sup, classic, campaignRows, explains) {
  const out = { supporter: 0, classic: 0, campaign: 0, set: new Set() };
  for (const h of Object.keys(sup || {})) { const e = sup[h]; if (e && ((e.f | 0) > 0 || (e.o | 0) === 1)) { out.set.add(h); out.supporter++; } }
  for (const h of Object.keys(classic || {})) { out.set.add(h); out.classic++; }
  for (const r of campaignRows || []) if (explains(r.details, String(r.steamID))) { out.set.add(pid(String(r.steamID))); out.campaign++; }
  return out;
}
// O520 likes lane (client knife 5.4d, W79): the like box (client-writable, friends-reads) is inventory only, like the report
//   box; the like counts are a trusted board in the closure -- the lane counts a like only for a player with settled XP
//   (validate.js processLikes `known`; xp.json is never pruned), so a row for anybody else is a foreign write.
const LIKE_BOARDS = [[LIKE_BOX_LB, 'like box'], [LIKE_COUNT_LB, 'like count']];
const LIKE_TRUSTED = [[LIKE_COUNT_LB, 'like count']];
// O1115 the event pass (event-pass.js; rules event-plan.js): two trusted boards, ONE writer lane each, both inventory (provisioned
//   ahead of the job's push -- a new board can stay out of the listing for an hour). event_box: one row per account, written only
//   for an account the lane credited -- its closure is the lane's own state alone (event-pass.json ev.<event>.<pid>), not the
//   union of the other lanes' state: a row of a player the others know but the event lane never credited is still foreign.
//   event_cfg: one carrier row, on the account the lane last wrote it from (the state's cp). Not exempt from the trusted check
//   (O1175's rule: every trusted board the job writes is audited or exempt with a reason; these two are audited).
const EP = require('./event-plan.js');
const EVENT_BOARDS = [[EP.BOX, 'event box'], [EP.CFG, 'event cfg']];
const EVT_DOMAIN = require('./event-pass.js').DOMAIN;   // the lane keys its state in a domain of its own (event-pass.js DOMAIN)
function auditEventBoards(boxSids, cfgSids, evState) {
  const st = evState || {}, own = new Set(), out = [];
  for (const id of Object.keys(st.ev || {})) for (const p of Object.keys(st.ev[id] || {})) own.add(p);
  for (const sid of boxSids || []) { const h = pid(EVT_DOMAIN + '|' + String(sid)); if (!own.has(h)) out.push('event box entry ' + h.slice(0, 8) + ' outside the event lane state (foreign writer / lost state)'); }
  const cfg = cfgSids || [];
  if (cfg.length > 1) out.push('event cfg holds ' + cfg.length + ' rows (one carrier row expected)');
  for (const sid of cfg) { const h = pid(EVT_DOMAIN + '|' + String(sid)); if (h !== st.cp) out.push('event cfg entry ' + h.slice(0, 8) + ' is not the carrier the event lane wrote from'); }
  return out;
}
// O1175 (2026-12-03, with O1152 H3): the competitive endless points board (O825: one row a player a season, the season rewards read
//   it) and its season twins (`<name>_s<N>`) were never in the closure. Every row there is written by the job from its chain memory
//   for a player whose competitive runs settled (in signals / xp). Audited from now on, WARN ONLY until a few weeks of live runs show
//   the closure holds (a violation on these labels is a warning, not a red run) -- then move it onto the red list (RATING_WARN_ONLY).
const ENDLESS_RATING_LB = v.ENDLESS_RATING_LB;
const RATING_AUDITED = [[ENDLESS_RATING_LB, 'endless rating']];
const RATING_WARN_ONLY = true;
const warnOnlyLabel = (label) => RATING_WARN_ONLY && String(label).indexOf('endless rating') === 0;
// O1175 class tripwire (test/audit-trusted-boards.js): every trusted board validate.js writes or provisions (a `[NAME, true]`
//   provision pair, findOrCreateBoard(NAME, true) / findOrCreateBoard(NAME), resolveSeasonBoard(lr, NAME)) is either on the lists
//   this audit reads (trustedWant / ENDLESS_TRUSTED / ENDLESS_SEASONED / LIKE_TRUSTED / RATING_AUDITED) or here, with the reason it
//   is not in the foreign-writer closure. A new trusted board must be classified one way or the other.
const TRUSTED_EXEMPT = Object.freeze({
  ENDLESS_TIERCUT_LB: 'the pass-line carrier: one row on the ops carrier account (not a player)',
  ENDLESS_CUP_LB: 'the Gold Rush Cup carrier: rows on the ops carrier account (not players)',
  TRUST_LEDGER_LB: 'the trust ledger mirror (friends-only reads): rows for players the trust upkeep tracks from its own events (seedcap / sanctions), which need not have a settled match',
  CHAT_MUTE_LB: 'chat mutes: rows for players the chat moderation lane muted from report snapshots, which need not have a settled match',
  SUPPORTER_WALL_LB: 'the supporter wall: DLC owners from the ownership probe (supporters.json), which need not have a settled match',
  RFDUO_LB: 'the couch classic duo ladder: written from guard-signed records of its own box (rfduo_box), never a settled match of the ledger',
  CAMPAIGN_ENDLESS_OFFENSE_LB: 'campaign endless offenses: accounts whose campaign records were refused (no settled match needed)',
  CAMPAIGN_STORY_OFFENSE_LB: 'campaign story offenses: accounts whose campaign records were refused (no settled match needed)',
});
// O276 (client knife 5.1b, 2026-10-18): every cron-written endless ladder is a trusted board like endless_board (the closure once held only
//   endless_board and its season twins). Their names are this repo's public defaults (the jobs never override them), and every writer of
//   one of them enters the state the closure reads (recordEndlessSignals for every own-record seat, xp for every endless settle).
const ENDLESS_TRUSTED = [ENDLESS_LB_SOLO, ENDLESS_LB_TRIO, ENDLESS_LB_QUAD, ENDLESS_LB_OVERALL, ENDLESS_COMP_LB, ENDLESS_COMP_LB_DUO, ENDLESS_COMP_LB_TRIO, ENDLESS_COMP_LB_QUAD,
  ENDLESS_COMP_LB_OVERALL, ENDLESS_LB_CLASSIC_SOLO, ENDLESS_LB_CLASSIC_DUO, ENDLESS_LB_CLASSIC_TRIO, ENDLESS_LB_CLASSIC_QUAD, ENDLESS_LB_CLASSIC_OVERALL,
  ENDLESS_CUP_HONOR_LB, ENDLESS_COMP_LB_COUCH, ENDLESS_LB_COUCH, ENDLESS_CUP_HALL_LB];   // O1242: + the cup's permanent titles (a title holder is a podium place = an own-record competitive writer, in signals). knife C3a: + the casual couch ladder (same rule as the couch comp one). O606 (client knife 5c): the couch competitive ladder (its writer = the account of a couch segment, in signals + xp). O180 (client knife 5.1c-1): the cup honor board -- a winner is an own-record competitive writer of that week (in signals); a
//   foreign row here = its trusted-writes flag regressed = a self-written name mark. The weekly boards (<comp ladder>_w<YYYYWW>) rotate and are
//   not in the closure (seasonTwinOf takes _s<N> only); the carrier row sits on the ops carrier account (not a player) and is left out too.
// season twins (`<base>_s<N>`) of the base board and the season-twinned families (classic ladders are lifetime only)
const ENDLESS_SEASONED = [ENDLESS_LB, ENDLESS_LB_SOLO, ENDLESS_LB_TRIO, ENDLESS_LB_QUAD, ENDLESS_LB_OVERALL, ENDLESS_COMP_LB, ENDLESS_COMP_LB_DUO, ENDLESS_COMP_LB_TRIO, ENDLESS_COMP_LB_QUAD, ENDLESS_COMP_LB_OVERALL, ENDLESS_COMP_LB_COUCH, ENDLESS_LB_COUCH];
function seasonTwinOf(name) {
  const m = /^(.+)_s(\d+)$/.exec(String(name));
  return m && ENDLESS_SEASONED.indexOf(m[1]) >= 0 ? { base: m[1], season: m[2] | 0 } : null;
}

const KEY = process.env.STEAM_PUBLISHER_KEY;
const APPID = Number(process.env.APPID);
const PREFIX = process.env.LB_PREFIX;
const RANKED_LB = process.env.RANKED_LB, LP_LB = process.env.LP_LB, XP_LB = process.env.XP_LB;
const MIN_SHARDS = Math.max(1, Number(process.env.AUDIT_MIN_SHARDS || 50));
const ghWarn = m => console.log('::warning::' + m);
const ghErr = m => console.log('::error::' + m);

function loadJson(file, dflt) { try { return JSON.parse(fs.readFileSync(file, 'utf8')) || dflt; } catch (e) { return dflt; } }

// Pure core (exported for the unit test): every entry sid on a trusted board must hash into
// the union of state keys -- the cron persists state for every player it ever writes boards
// for (skill on rating, skill/leavers on points, xp state on xp, signals.players on trust).
// stateOnly counts the benign inverse (state without a board entry: normal after a wipe).
// extraByLabel (O919): { label: Set of pids } -- more players a given board's own writer lanes legitimately reach (grant only, today);
//   they cover that label alone and do not enter `known` / stateOnly.
function auditTrusted(boards, state, extraByLabel) {
  const known = new Set([].concat(
    Object.keys(state.skill || {}), Object.keys(state.xp || {}),
    Object.keys(state.leavers || {}), Object.keys((state.signals && state.signals.players) || {})));
  const violations = [];
  const onBoard = new Set();
  for (const label of Object.keys(boards)) {
    const extra = (extraByLabel && extraByLabel[label]) || null;
    for (const sid of boards[label]) {
      const h = pid(String(sid));
      onBoard.add(h);
      if (!known.has(h) && !(extra && extra.has(h))) violations.push(label + ' entry ' + h.slice(0, 8) + ' outside cron state (foreign writer / lost state)');
    }
  }
  let stateOnly = 0;
  for (const h of known) if (!onBoard.has(h)) stateOnly++;
  return { violations, stateOnly, known: known.size, entries: onBoard.size };
}

async function main() {
  const missing = [];
  if (!KEY) missing.push('STEAM_PUBLISHER_KEY');
  if (!APPID) missing.push('APPID');
  if (!PREFIX) missing.push('LB_PREFIX');
  if (!RANKED_LB) missing.push('RANKED_LB');
  if (!LP_LB) missing.push('LP_LB');
  if (!process.env.STATE_SALT) missing.push('STATE_SALT');
  if (missing.length) { ghErr('missing env: ' + missing.join(', ')); process.exit(1); }
  const t0 = Date.now();
  const violations = [];

  const lr = await getJson(BASE + '/ISteamLeaderboards/GetLeaderboardsForGame/v2/?key=' + KEY + '&appid=' + APPID + '&format=json');
  if (!lr.ok) { ghErr('board listing HTTP ' + lr.status); process.exit(1); }
  const all = ((lr.json && lr.json.response && lr.json.response.leaderboards) || []);
  const byName = {};
  for (const b of all) byName[String(b.name || b.Name)] = { id: b.id || b.ID, entries: b.entries | 0 };

  // 1) inventory
  // Phase-2 seam (not implemented in v1): a client-writable snapshot-mirror board exists as a
  // disaster backup (client optimistic values; never consumed by the reconcile loop). Once real
  // traffic calibrates thresholds, this audit is the natural place to read it and record a
  // per-player mirror-vs-authoritative drift signal (record-only, like the other signals; wide
  // bounds -- legitimate drift includes the 5-min pre-correction window, menu credits and
  // multi-device last-writer). Until then the mirror board is deliberately NOT in the inventory
  // or trusted-closure lists below: it is client-writable by design, so foreign-writer logic
  // does not apply and its absence should not fail the audit.
  const want = [[RANKED_LB, 'rating'], [LP_LB, 'points'], [TRUST_LB, 'trust'], [REPORT_LB, 'report'], [CP_LB, 'cp'], [ENDLESS_LB, 'endless'], [REDEEM_LB, 'redeem'], [GRANT_LB, 'grant']];
  if (XP_LB) want.push([XP_LB, 'xp']);
  for (const w of LIKE_BOARDS) want.push(w);   // O520: provisioned by the reconcile's bootstrap every run
  for (const w of EVENT_BOARDS) want.push(w);  // O1115: provisioned ahead of the event lane's push (see EVENT_BOARDS)
  for (const [name, label] of want) if (!byName[name]) violations.push(label + ' board missing from listing');
  const shardListed = all.filter(b => { const n = String(b.name || b.Name); return n.indexOf(PREFIX) === 0 && n.indexOf('test') < 0; });
  // O348 (3) (knife 5.5b-1 S5): the reconcile's shard set (PREFIX+0..N-1, shardPlan) -- extra prefix boards are reported, not read
  const shardSel = v.shardPlan(shardListed.map((b) => String(b.name || b.Name)), PREFIX, v.LEDGER_SHARDS, v.sandboxOn());
  const shardReadSet = new Set(shardSel.read);
  const shardBoards = shardListed.filter((b) => shardReadSet.has(String(b.name || b.Name)));
  if (shardSel.extra.length) violations.push(shardSel.extra.length + ' extra board(s) with the shard prefix (not read): ' + shardSel.extra.slice(0, 5).join(', '));
  if (shardBoards.length < MIN_SHARDS) violations.push('shard boards ' + shardBoards.length + ' < expected ' + MIN_SHARDS);
  console.log('inventory: ' + shardBoards.length + ' shards + ' + want.filter(w => byName[w[0]]).length + '/' + want.length + ' core boards');

  // 2) trusted-board closure vs state
  const state = {
    skill: loadJson(process.env.SKILL_FILE || 'skill.json', {}),
    xp: loadJson(process.env.XP_FILE || 'xp.json', {}),
    leavers: loadJson(process.env.LEAVERS_FILE || 'leavers.json', {}),
    signals: loadJson(process.env.SIGNALS_FILE || 'signals.json', {}),
  };
  const trusted = {};
  // cp/endless entries hash into the closure via signals.players: the settle path records an
  // endless participation signal for every roster member (including debited non-writers), and
  // every CP-credited player is a settled matchmade participant.
  // grant entries: CP redeems hash into the closure the same way cp does (wallet balance = settled matchmade play); the
  // other three grant lanes reach players outside it -> the grant label's extra sources below (O919, see GRANT_LANES).
  // The redeem box itself is client-writable by design (like report/mirror) and is inventory-only above.
  const trustedWant = [[RANKED_LB, 'rating'], [LP_LB, 'points'], [TRUST_LB, 'trust'], [CP_LB, 'cp'], [ENDLESS_LB, 'endless'], [GRANT_LB, 'grant']];
  if (XP_LB) trustedWant.push([XP_LB, 'xp']);
  for (const n of ENDLESS_TRUSTED) trustedWant.push([n, n]);   // O276: the other cron-written endless ladders (absent ones are skipped below)
  for (const w of LIKE_TRUSTED) trustedWant.push(w);           // O520: like counts (see LIKE_TRUSTED)
  for (const w of RATING_AUDITED) trustedWant.push(w);         // O1175: the competitive endless points board (warn only, see RATING_WARN_ONLY)
  // seasonal ladders (`<base>_s<N>`, cron-created trusted boards): audit them like their base
  // boards -- the foreign-writer closure applies identically. Discovered from the listing so a
  // new season needs no audit change; test boards are excluded as everywhere else.
  //   O276: the endless twins match exactly `<seasoned base>_s<digits>` (the old prefix test also took endless_board_solo for a
  //   twin of endless_board -- harmless then, since it is trusted too, now listed by name above).
  for (const b of all) {
    const n = String(b.name || b.Name);
    if (n.indexOf('test') >= 0) continue;
    if (n.indexOf(LP_LB + '_s') === 0) trustedWant.push([n, 'points_' + n.slice(LP_LB.length + 1)]);
    else if (/^\d+$/.test(n.slice(ENDLESS_RATING_LB.length + 2)) && n.indexOf(ENDLESS_RATING_LB + '_s') === 0) trustedWant.push([n, 'endless rating_s' + n.slice(ENDLESS_RATING_LB.length + 2)]);   // O1175
    else { const tw = seasonTwinOf(n); if (tw) trustedWant.push([n, tw.base === ENDLESS_LB ? 'endless_s' + tw.season : n]); }
  }
  for (const [name, label] of trustedWant) {
    if (!byName[name]) continue;
    const br = await readBoardAll(byName[name].id, label + ' board');
    trusted[label] = br.ents.map(e => String(e.steamID));
    console.log(label + ': ' + trusted[label].length + ' entries');
  }
  // O919: the grant label's extra closure (supporter / classic lane state + the campaign box re-verified)
  const extraByLabel = {};
  if (trusted.grant && trusted.grant.length) {
    let campaignRows = [];
    if (byName[v.CAMPAIGN_LB] && byName[v.CAMPAIGN_LB].entries > 0) {
      const cb = await readBoardAll(byName[v.CAMPAIGN_LB].id, 'campaign box');
      if (!cb.complete) ghWarn('campaign box read incomplete -- a grant row of a player on a page not read shows up as outside cron state');
      campaignRows = cb.ents.map(e => ({ steamID: String(e.steamID), details: decodeDetails(e.detailData) }));
    }
    const pubTable = v.loadJobPubTable(Date.now()) || {};
    const allowDevKey = /_test$/.test(v.CAMPAIGN_LB);   // same rule as the lane (validate.js processCampaignGrants)
    const gx = grantClosureExtra(loadJson(v.SUPPORTERS_FILE, {}), loadJson(v.CLASSIC_FILE, {}), campaignRows,
      (d, owner) => campaignRowExplains(d, owner, pubTable, allowDevKey));
    extraByLabel.grant = gx.set;
    console.log('grant closure extra: supporter owners ' + gx.supporter + ', classic probed ' + gx.classic + ', campaign clears ' + gx.campaign + ' (of ' + campaignRows.length + ' campaign box rows)');
  }
  const res = auditTrusted(trusted, state, extraByLabel);
  let warnOnlyN = 0;
  for (const v of res.violations) {
    if (warnOnlyLabel(v)) { warnOnlyN++; if (warnOnlyN <= 20) ghWarn('O1175 (warn only): ' + v); continue; }
    violations.push(v);
  }
  if (warnOnlyN) console.log('O1175: ' + warnOnlyN + ' endless rating entries outside cron state (warn only; see RATING_WARN_ONLY)');
  // O1115: the two event boards against the event lane's own state (see EVENT_BOARDS)
  {
    const evRows = {};
    for (const [name, label] of EVENT_BOARDS) {
      if (!byName[name]) continue;
      const br = await readBoardAll(byName[name].id, label + ' board');
      if (!br.complete) ghWarn(label + ' read incomplete -- a row on a page not read is not checked');
      evRows[label] = br.ents.map((e) => String(e.steamID));
      console.log(label + ': ' + evRows[label].length + ' entries');
    }
    for (const x of auditEventBoards(evRows['event box'], evRows['event cfg'], loadJson(process.env.EVENT_PASS_FILE || 'event-pass.json', {}))) violations.push(x);
  }
  console.log('closure: ' + res.entries + ' board pids vs ' + res.known + ' state pids; state-only (benign, e.g. post-wipe) ' + res.stateOnly);

  // 3) shard/report hygiene + telemetry
  let recCount = 0, startCount = 0, garbage = 0, shardEntries = 0;
  for (const b of shardBoards) {
    if ((b.entries | 0) === 0) continue;
    const br = await readBoardAll(b.id || b.ID, 'shard');
    for (const e of br.ents) {
      shardEntries++;
      const d = decodeDetails(e.detailData);
      if (d[0] === 0xB1) recCount++; else if (d[0] === START_MAGIC) startCount++; else garbage++;
    }
  }
  if (garbage) ghWarn('shards carry ' + garbage + ' entries with unknown magic (client-writable noise; watch the trend)');
  console.log('shards: ' + shardEntries + ' entries (' + recCount + ' records / ' + startCount + ' attestations / ' + garbage + ' unknown)');
  let repEntries = 0, repMalformed = 0;
  if (byName[REPORT_LB] && byName[REPORT_LB].entries > 0) {
    const br = await readBoardAll(byName[REPORT_LB].id, 'report board');
    for (const e of br.ents) { repEntries++; if (decodeDetails(e.detailData)[0] !== REPORT_MAGIC) repMalformed++; }
  }
  console.log('report box: ' + repEntries + ' entries (' + repMalformed + ' malformed)');
  const sz = f => { try { return fs.statSync(f).size; } catch (e) { return 0; } };
  const stateBytes = ['skill.json', 'xp.json', 'leavers.json', 'processed.json', 'starts.json', 'signals.json']
    .map(f => sz(process.env[f.replace('.json', '').toUpperCase() + '_FILE'] || f)).reduce((a, b) => a + b, 0);
  console.log('state size: ' + stateBytes + ' bytes; signals pairs: ' + Object.keys((state.signals && state.signals.pairs) || {}).length);

  // summary + verdict
  const p = process.env.GITHUB_STEP_SUMMARY;
  if (p) {
    try {
      fs.appendFileSync(p, [
        '### audit', '| metric | value |', '|---|---|',
        '| violations | ' + violations.length + ' |',
        '| shards / entries | ' + shardBoards.length + ' / ' + shardEntries + ' |',
        '| records / attestations / unknown | ' + recCount + ' / ' + startCount + ' / ' + garbage + ' |',
        '| trusted entries (rating/points/trust' + (XP_LB ? '/xp' : '') + ') | ' + trustedWant.map(w => (trusted[w[1]] || []).length).join(' / ') + ' |',
        '| state pids / state-only | ' + res.known + ' / ' + res.stateOnly + ' |',
        '| report box entries / malformed | ' + repEntries + ' / ' + repMalformed + ' |',
        '| state bytes / signal pairs | ' + stateBytes + ' / ' + Object.keys((state.signals && state.signals.pairs) || {}).length + ' |',
        '| duration | ' + ((Date.now() - t0) / 1000).toFixed(1) + 's |', '',
      ].join('\n'));
    } catch (e) {}
  }
  if (violations.length) {
    for (const v of violations) ghErr(v);
    process.exit(1);
  }
  console.log('audit clean (' + ((Date.now() - t0) / 1000).toFixed(1) + 's)');
}

if (require.main === module) {
  main().catch(e => { ghErr('audit failed: ' + (e && e.stack || e)); process.exit(1); });
}
module.exports = { auditTrusted, ENDLESS_TRUSTED, seasonTwinOf, LIKE_BOARDS, LIKE_TRUSTED, GRANT_LANES, grantClosureExtra, campaignRowExplains, RATING_AUDITED, TRUSTED_EXEMPT, warnOnlyLabel, EVENT_BOARDS, auditEventBoards };
