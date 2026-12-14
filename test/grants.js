'use strict';
// Steam inventory keepsakes granter: the pure eligibility helpers, the request-id rules and one whole run against
// a fake Steam (boards, ownership, inventory, grant calls recorded). Pins the things that cannot be undone once
// they reach a player's inventory: who gets what, never twice, never from a borrowed / refunded / too-fresh
// license, never a raw account id in the log, and the promo sweep never carrying a request id.
process.env.STATE_SALT = process.env.STATE_SALT || 'test-salt';
const path = require('path');
const fs = require('fs');
const g = require(path.join(__dirname, '..', 'grants.js'));
const v = require(path.join(__dirname, '..', 'validate.js'));
const pp = require(path.join(__dirname, '..', 'points-plan.js'));
const { GRANTS } = g;

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const assert = (label, cond) => (cond ? ok(label) : bad(label));
const eq = (label, got, exp) => { const a = JSON.stringify(got), b = JSON.stringify(exp); if (a === b) ok(label + ' = ' + a); else bad(label + ' = ' + a + ' (expected ' + b + ')'); };

const DAY = 24 * 3600 * 1000;
const NOW = Date.parse('2027-01-20T12:00:00Z');   // inside season 1 (O1152: 2026-12-31 20:00 .. 2027-02-02 12:00 Beijing; was the O844 placeholder 2099-02-20)
const LAUNCH = Date.parse('2026-11-17T18:00:00Z');
const S1 = '76561198000000001', S2 = '76561198000000002', S3 = '76561198000000003', S4 = '76561198000000004';

console.log('=== grants [1] catalog + tier lines ===');
eq('rank tier lines = the points ladder platinum..grandmaster', GRANTS.RANK_TIERS.map(([, m]) => m), pp.LP_SEG.slice(3).map((s) => s.min));
eq('item ids pinned', [GRANTS.LAMP_IDS, GRANTS.FIRST_WEEKS, GRANTS.CLASSIC, GRANTS.EA_VETERAN, GRANTS.RANK_VERSUS_BASE, GRANTS.RANK_ENDLESS_BASE, GRANTS.LEVEL_ITEMS],
  [[101, 102, 103, 104, 105], 201, 202, 203, 401, 405, [[411, 50], [412, 100], [413, 200]]]);
eq('endless tier order = the rating tiers (TIERS7, bottom to top)', g.ENDLESS_TIER_ORDER, v.RATING.TIERS7.map(([, t]) => t).reverse());

console.log('=== grants [2] ranked peak from the receipt ring ===');
// current 3950 after newest -120 (so 4070 before it), before that +90 (3980), before that +30 (3950)
const ring = [{ mh: 1, delta: -120, flags: 0 }, { mh: 2, delta: 90, flags: 0 }, { mh: 3, delta: 30, flags: 0 }];
eq('peak = points right after the best match still on the row', g.lpPeakOf(3950, ring), 4070);
eq('no ring = current', g.lpPeakOf(2999, []), 2999);
eq('a void entry (delta 0) changes nothing', g.lpPeakOf(3000, [{ mh: 9, delta: 0, flags: 32 }]), 3000);
eq('peak 4070 -> platinum + diamond', g.versusRankItems(4070), [401, 402]);
eq('2999 -> nothing', g.versusRankItems(2999), []);
eq('8000 -> all four', g.versusRankItems(8000), [401, 402, 403, 404]);
// the real ring codec: a row written by the reconcile job decodes to the same walk
const det = pp.lpDetails(null, [{ mh: 11, delta: -50, flags: 0 }, { mh: 12, delta: 60, flags: 0 }]);
eq('peak through the real details codec', g.lpPeakOf(5990, pp.lpDetailsOf(det).ring), 6040);

console.log('=== grants [3] endless tiers / levels ===');
eq('best tier over families', g.bestTier([null, 'gold', 'master', 'silver']), 'master');
eq('master -> endless platinum..master', g.endlessRankItems('master'), [405, 406, 407]);
eq('gold -> nothing', g.endlessRankItems('gold'), []);
eq('unrated -> nothing', g.endlessRankItems(null), []);
eq('level 120 -> 50 + 100 cups', g.levelItems(120), [411, 412]);
eq('level 49 -> nothing', g.levelItems(49), []);

console.log('=== grants [4] own license + purchase items ===');
const own = (sid, iso, extra) => ({ appownership: Object.assign({ ownsapp: true, permanent: true, timestamp: iso, ownersteamid: sid, sitelicense: false, usercanceled: false }, extra || {}) });
eq('own permanent license -> start ms', g.ownLicenseMs(own(S1, '2026-11-18T00:00:00Z'), S1), Date.parse('2026-11-18T00:00:00Z'));
eq('family share (owner is someone else) -> null', g.ownLicenseMs(own(S1, '2026-11-18T00:00:00Z', { ownersteamid: S2 }), S1), null);
eq('free weekend (not permanent) -> null', g.ownLicenseMs(own(S1, '2026-11-18T00:00:00Z', { permanent: false }), S1), null);
eq('cancelled / refunded (ownsapp false) -> null', g.ownLicenseMs(own(S1, '2026-11-18T00:00:00Z', { ownsapp: false }), S1), null);
eq('user cancelled -> null', g.ownLicenseMs(own(S1, '2026-11-18T00:00:00Z', { usercanceled: true }), S1), null);
eq('site license -> null', g.ownLicenseMs(own(S1, '2026-11-18T00:00:00Z', { sitelicense: true }), S1), null);
eq('missing answer -> null', g.ownLicenseMs(null, S1), null);
const cfg = { launchMs: LAUNCH, eaEndMs: null, classicAppid: 1 };
const at = (iso) => Date.parse(iso);
eq('launch week buyer, 14 days passed -> first weeks + veteran', g.purchaseItems(at('2026-11-18T00:00:00Z'), null, at('2026-12-02T00:00:01Z'), cfg), [201, 203]);
eq('same buyer, day 13 -> nothing yet (refund window)', g.purchaseItems(at('2026-11-18T00:00:00Z'), null, at('2026-12-01T00:00:00Z'), cfg), []);
eq('bought after the first two weeks -> veteran only', g.purchaseItems(at('2026-12-10T00:00:00Z'), null, NOW, cfg), [203]);
eq('bought after early access ended -> nothing', g.purchaseItems(at('2027-01-01T00:00:00Z'), null, NOW, Object.assign({}, cfg, { eaEndMs: at('2026-12-31T00:00:00Z') })), []);
eq('launch unset -> no first weeks badge', g.purchaseItems(at('2026-11-18T00:00:00Z'), null, NOW, Object.assign({}, cfg, { launchMs: null })), [203]);
eq('classic owner (long ago) -> classic badge', g.purchaseItems(null, at('2025-07-02T00:00:00Z'), NOW, cfg), [202]);
eq('classic off (no appid) -> no badge', g.purchaseItems(null, at('2025-07-02T00:00:00Z'), NOW, Object.assign({}, cfg, { classicAppid: 0 })), []);

console.log('=== grants [5] request ids / candidates / mode / missing ===');
const r1 = g.requestIdOf('salt', S1, 401), r2 = g.requestIdOf('salt', S1, 402), r3 = g.requestIdOf('salt', S2, 401);
assert('request id deterministic', r1 === g.requestIdOf('salt', S1, 401));
assert('request id differs per item and per player', r1 !== r2 && r1 !== r3);
assert('request id is a uint64 decimal, never 0', /^\d+$/.test(r1) && BigInt(r1) > 0n && BigInt(r1) < (1n << 64n));
assert('request id depends on the salt', r1 !== g.requestIdOf('other', S1, 401));
const nowMin = Math.floor(NOW / 60000);
const mrow = (sid, tMin) => ({ steamID: sid, score: 1, detailData: v.encodeDetails([0xB4 | (1 << 8), tMin]) });
const ents = [mrow(S1, nowMin - 5), mrow(S2, nowMin - 30), mrow(S3, nowMin - 3000), mrow('123', nowMin)];
eq('fast window (20 min) -> recent only', g.candidatesOf(ents, NOW, 20, v.decodeDetails), [S1]);
eq('daily window (48 h) -> newest first', g.candidatesOf(ents, NOW, 2880, v.decodeDetails), [S1, S2]);
eq('full (no window) -> every real id', g.candidatesOf(ents, NOW, null, v.decodeDetails), [S1, S2, S3]);
eq('mode: dispatched fast', g.modeOf('fast', NOW), 'fast');
eq('mode: schedule -> daily', g.modeOf('', at('2027-01-20T06:00:00Z')), 'daily');
eq('mode: schedule on the 1st -> full', g.modeOf('', at('2027-02-01T06:00:00Z')), 'full');
eq('missing = earned minus held', g.missingItems([401, 402, 411, 401], [402]), [401, 411]);

console.log('=== grants [6] one whole run against a fake Steam ===');
function fakeSteam(world) {
  const calls = [];
  const boards = Object.keys(world.boards).map((name, i) => ({ name, id: 1000 + i }));
  const byId = (id) => world.boards[(boards.find((b) => String(b.id) === String(id)) || {}).name] || [];
  const json = (o, status) => ({ status: status || 200, ok: (status || 200) < 400, text: async () => JSON.stringify(o) });
  const fetch = async (url, opts) => {
    const u = new URL(url);
    const q = Object.fromEntries(u.searchParams.entries());
    const input = opts && opts.body ? JSON.parse(decodeURIComponent(String(opts.body).replace(/^input_json=/, ''))) : null;
    calls.push({ path: u.pathname, q, input, headers: (opts && opts.headers) || {}, url });
    if (u.pathname.endsWith('/GetLeaderboardsForGame/v2/')) return json({ response: { leaderboards: boards } });
    if (u.pathname.endsWith('/GetLeaderboardEntries/v1/')) {
      let ents = byId(q.leaderboardid);
      if (q.datarequest === 'RequestAroundUser') ents = ents.filter((e) => e.steamID === q.steamid);
      return json({ leaderboardEntryInformation: { leaderboardEntries: ents } });
    }
    if (u.pathname.endsWith('/CheckAppOwnership/v4/')) return json((world.own[q.appid] || {})[q.steamid] || { appownership: { ownsapp: false, permanent: false, timestamp: '1970-01-01T00:00:00Z', ownersteamid: '0' } });
    if (u.pathname.endsWith('/GetInventory/v1/')) return json({ response: { item_json: JSON.stringify((world.inv[q.steamid] || []).map((d, i) => ({ itemid: String(i + 1), itemdefid: String(d) }))) } });
    if (u.pathname.endsWith('/AddPromoItem/v1/')) return json({ response: { item_json: '[]' } });
    if (u.pathname.endsWith('/AddItem/v1/')) {
      (world.inv[input.steamid] = world.inv[input.steamid] || []).push(...input.itemdefid);
      return json({ response: { item_json: JSON.stringify(input.itemdefid.map((d) => ({ itemdefid: String(d) }))) } });
    }
    return json({}, 404);
  };
  return { fetch, calls };
}
const lpRow = (sid, score, ringArr) => ({ steamID: sid, score, detailData: v.encodeDetails(pp.lpDetails(null, ringArr || [])) });
const ENV = { APPID: '4815320', STEAM_PUBLISHER_KEY: 'K-TEST-KEY', CLASSIC_APPID: '3777060', GRANTS_LAUNCH_AT: '2026-11-17T18:00:00Z',
  LP_LB: 'lp_ladder', XP_LB: 'xp_ladder', STATE_SALT: 'test-salt', GRANTS_LIVE: '1' };
function world0() {
  const xpFor = (lv) => { let lo = 0, hi = 1e9; while (lo < hi) { const m = Math.floor((lo + hi) / 2); if (v.xpLevelOf(m) >= lv) hi = m; else lo = m + 1; } return lo; };
  return {
    boards: {
      mirror_box: [mrow(S1, nowMin - 10), mrow(S2, nowMin - 600), mrow(S3, nowMin - 5), mrow(S4, nowMin - 90000)],
      lp_ladder_s1: [lpRow(S1, 3950, [{ mh: 1, delta: -120, flags: 0 }]), lpRow(S2, 8100)],
      lp_ladder: [lpRow(S3, 6100)],     // last season's board (S3 peaked in the pre-season)
      xp_ladder: [{ steamID: S1, score: xpFor(55), detailData: '' }],
      // O728 / O825: endless points rows (the versus scale) on the ONE board; last season's board. S3 at 8100 = grandmaster. A row of
      //   another layout on this season's board (a per-family v1 row) counts nothing (S1's items stay the versus / level ones); the
      //   four per-family boards are no longer read (S1's valid grandmaster row on the old solo board earns nothing: the tripwire
      //   of that -- read again, S1 would hold the endless rank items)
      endless_rating_all: [{ steamID: S3, score: 8100, detailData: v.encodeDetails(pp.elpRowDetails({ n: 20, tier: 6, placed: 1, h: { solo: 5600, duo: null, trio: null, quad: null } }, [])) }],
      endless_rating_all_s1: [{ steamID: S1, score: 9000, detailData: v.encodeDetails([0xEE | 256, 20, 5600, 6, 1, 198, 0]) }],
      endless_rating_solo_s1: [{ steamID: S1, score: 9000, detailData: v.encodeDetails(pp.elpRowDetails({ n: 20, tier: 6, placed: 1, h: { solo: 5600 } }, [])) }],
    },
    own: {
      4815320: { [S1]: own(S1, '2026-11-20T00:00:00Z'), [S2]: own(S2, '2026-11-20T00:00:00Z', { ownersteamid: S4 }), [S3]: own(S3, '2027-01-15T00:00:00Z') },   // five days before the test clock: still inside the refund window
      3777060: { [S1]: own(S1, '2025-08-01T00:00:00Z') },
    },
    inv: { [S2]: [404] },
  };
}
(async () => {
  // season 1 is open at NOW (O1152: opens 2026-12-31 20:00 Beijing): this season's board is lp_ladder_s1, last season's lp_ladder
  eq('season at the test clock', v.seasonAt(NOW), 1);
  const logs = [];
  let w = world0(); let fk = fakeSteam(w);
  const st = await g.run({ v, env: ENV, nowMs: NOW, mode: 'daily', fetch: fk.fetch, log: (m) => logs.push(m) });
  eq('daily run looked at the 48 h candidates', st.looked, 3);
  eq('S1: diamond peak (4070) + level 55 + first weeks + veteran + classic', w.inv[S1].slice().sort((a, b) => a - b), [201, 202, 203, 401, 402, 411]);
  eq('S2: grandmaster ranks, already held 404 not regranted, borrowed license gets no purchase item', w.inv[S2].slice().sort((a, b) => a - b), [401, 402, 403, 404]);
  eq('S3: last season master + endless points 8100 (last season) -> grandmaster tier; license too fresh -> no purchase item', w.inv[S3].slice().sort((a, b) => a - b), [401, 402, 403, 405, 406, 407, 408]);
  assert('S4 (mirror row older than 48 h) untouched', !w.inv[S4]);
  const promos = fk.calls.filter((c) => c.path.endsWith('/AddPromoItem/v1/'));
  eq('one promo sweep per candidate', promos.length, 3);
  assert('promo sweep never carries a request id or an item id', promos.every((c) => c.input.requestid === undefined && c.input.itemdefid === undefined && c.input.notify === true));
  const adds = fk.calls.filter((c) => c.path.endsWith('/AddItem/v1/'));
  assert('every AddItem carries the deterministic request id, one item, notify', adds.every((c) => c.input.itemdefid.length === 1 && c.input.requestid === g.requestIdOf('test-salt', c.input.steamid, c.input.itemdefid[0]) && c.input.notify === true));
  assert('the publisher key travels in the header, never in a URL or body', fk.calls.every((c) => c.headers['x-webapi-key'] === 'K-TEST-KEY' && !String(c.url).includes('K-TEST-KEY') && !String(JSON.stringify(c.input || {})).includes('K-TEST-KEY')));
  assert('no raw account id in any log line', logs.every((m) => !/\d{17}/.test(m)));
  // rerun: nothing new granted
  const before = JSON.stringify(w.inv);
  const st2 = await g.run({ v, env: ENV, nowMs: NOW + 60000, mode: 'daily', fetch: fk.fetch, log: () => {} });
  eq('rerun grants nothing new', JSON.stringify(w.inv) === before ? 'same' : 'changed', 'same');
  eq('rerun AddItem count', Object.values(st2.granted).reduce((a, b) => a + b, 0), 0);
  // fast run: result items only, no promo sweep, no ownership
  w = world0(); fk = fakeSteam(w);
  const st3 = await g.run({ v, env: ENV, nowMs: NOW, mode: 'fast', fetch: fk.fetch, log: () => {} });
  eq('fast run: 20 min window -> S1, S3', st3.looked, 2);
  eq('fast run: no promo / ownership calls', [fk.calls.filter((c) => /AddPromoItem|CheckAppOwnership/.test(c.path)).length], [0]);
  eq('fast run: S1 result items only', w.inv[S1].slice().sort((a, b) => a - b), [401, 402, 411]);
  // not live: only the allow list
  w = world0(); fk = fakeSteam(w);
  await g.run({ v, env: Object.assign({}, ENV, { GRANTS_LIVE: '', GRANTS_ALLOW: S3, GRANTS_LAUNCH_AT: '' }), nowMs: NOW, mode: 'daily', fetch: fk.fetch, log: () => {} });
  assert('not live: only the allow-listed account is granted', !w.inv[S1] && w.inv[S3] && w.inv[S3].length > 0);
  // dry: no writes at all
  w = world0(); fk = fakeSteam(w);
  const st4 = await g.run({ v, env: Object.assign({}, ENV, { GRANTS_DRY: '1' }), nowMs: NOW, mode: 'daily', fetch: fk.fetch, log: () => {} });
  assert('dry run: no AddItem / AddPromoItem call', !fk.calls.some((c) => /AddItem|AddPromoItem/.test(c.path)));
  assert('dry run: the plan is still counted', (st4.wouldGrant[401] | 0) === 3);

  // automatic opening at the launch moment: before it only the allow list, from it everybody (no flag to flip)
  w = world0(); fk = fakeSteam(w);
  const pre = await g.run({ v, env: Object.assign({}, ENV, { GRANTS_LIVE: '', GRANTS_ALLOW: S3, GRANTS_LAUNCH_AT: '2027-01-21T00:00:00Z' }), nowMs: NOW, mode: 'daily', fetch: fk.fetch, log: () => {} });
  assert('before the launch moment: not live, only the allow-listed account', pre.live === false && pre.looked === 1 && !w.inv[S1]);
  w = world0(); fk = fakeSteam(w);
  const post = await g.run({ v, env: Object.assign({}, ENV, { GRANTS_LIVE: '', GRANTS_ALLOW: S3, GRANTS_LAUNCH_AT: '2027-01-20T11:59:00Z' }), nowMs: NOW, mode: 'daily', fetch: fk.fetch, log: () => {} });
  assert('from the launch moment: live by itself, every candidate', post.live === true && post.looked === 3 && w.inv[S1] && w.inv[S1].length > 0);

  // explicit account list instead of the mirror board (smoke / backfill), still behind the allow gate
  w = world0(); fk = fakeSteam(w);
  const st5 = await g.run({ v, env: Object.assign({}, ENV, { GRANTS_SIDS: S4 + ',' + S4 + ',bogus' }), nowMs: NOW, mode: 'daily', fetch: fk.fetch, log: () => {} });
  assert('GRANTS_SIDS: only the listed account is looked at (old mirror row does not matter)', st5.looked === 1 && !fk.calls.some((c) => c.path.endsWith('/GetLeaderboardEntries/v1/') && c.q.leaderboardid === String(1000 + Object.keys(w.boards).indexOf('mirror_box'))));
  w = world0(); fk = fakeSteam(w);
  const st6 = await g.run({ v, env: Object.assign({}, ENV, { GRANTS_SIDS: S1, GRANTS_LIVE: '', GRANTS_ALLOW: S3, GRANTS_LAUNCH_AT: '' }), nowMs: NOW, mode: 'daily', fetch: fk.fetch, log: () => {} });
  assert('GRANTS_SIDS: the allow gate still applies when not live', st6.looked === 0 && !w.inv[S1]);

  console.log('=== grants [7] mutation proofs ===');
  // a granter that sends the promo sweep with a fixed request id would freeze later lamps -- the run test above must catch it
  const src = fs.readFileSync(path.join(__dirname, '..', 'grants.js'), 'utf8');
  assert('source: the promo call body has no requestid', /\/AddPromoItem\/v1\/', \{ appid, steamid: sid, notify: true \}\)/.test(src));
  const mutated = src.replace("/AddPromoItem/v1/', { appid, steamid: sid, notify: true }", "/AddPromoItem/v1/', { appid, steamid: sid, notify: true, requestid: '1' }");
  assert('mutation applied', mutated !== src);
  const tmp = path.join(__dirname, '..', '.mutant-grants-promo.js');
  fs.writeFileSync(tmp, mutated);
  try {
    const gm = require(tmp);
    w = world0(); fk = fakeSteam(w);
    await gm.run({ v, env: ENV, nowMs: NOW, mode: 'daily', fetch: fk.fetch, log: () => {} });
    const p = fk.calls.filter((c) => c.path.endsWith('/AddPromoItem/v1/'));
    assert('mutant (promo with request id) is caught by the promo check', !p.every((c) => c.input.requestid === undefined));
  } finally { fs.unlinkSync(tmp); }
  // a granter that logs a raw id must be caught by the log check
  const leaky = src.replace("log('grants: ' + pid(sid) + ' ' + (dry", "log('grants: ' + sid + ' ' + (dry");
  assert('log mutation applied', leaky !== src);
  const tmp2 = path.join(__dirname, '..', '.mutant-grants-log.js');
  fs.writeFileSync(tmp2, leaky);
  try {
    const gm = require(tmp2);
    w = world0(); fk = fakeSteam(w);
    const l2 = [];
    await gm.run({ v, env: ENV, nowMs: NOW, mode: 'daily', fetch: fk.fetch, log: (m) => l2.push(m) });
    assert('mutant (raw id in the log) is caught by the log check', l2.some((m) => /\d{17}/.test(m)));
  } finally { fs.unlinkSync(tmp2); }

  console.log('=== grants [8] many players: time budget, rotation, several at a time, backoff ===');
  // a whole population nobody earned anything in except the promo sweep: who is swept in which run. The fake clock
  //   moves one tick per Steam call, so a budget of 300 ticks cuts each run at about 100 of the 450 players.
  const POP = 450;
  const popSids = Array.from({ length: POP }, (_, i) => String(76561198100000000n + BigInt(i)));
  async function sweeps(mod, mode, runs, budget) {
    const out = [];
    for (let k = 0; k < runs; k++) {
      const now = mode === 'full' ? Date.UTC(2027, k, 1, 6, 41) : NOW + k * DAY;
      const nm = Math.floor(now / 60000);
      const wk = { boards: { mirror_box: popSids.map((sid, i) => mrow(sid, nm - 60 - i)) }, own: {}, inv: {} };
      const fk2 = fakeSteam(wk);
      let tick = 0;
      const lg = [];
      const st = await mod.run({ v, env: ENV, nowMs: now, mode, fetch: async (u, o) => { tick++; return fk2.fetch(u, o); }, clock: () => tick, budgetMs: budget, log: (m) => lg.push(m) });
      out.push({ st, logs: lg, swept: new Set(fk2.calls.filter((c) => c.path.endsWith('/AddPromoItem/v1/')).map((c) => c.input.steamid)) });
    }
    return out;
  }
  const runsUntilAll = (rs) => { const seen = new Set(); for (let k = 0; k < rs.length; k++) { for (const s of rs[k].swept) seen.add(s); if (seen.size === POP) return k + 1; } return -seen.size; };
  const daily = await sweeps(g, 'daily', 12, 300);
  const perRun = daily.map((r) => r.st.looked);
  assert('budget cuts each daily run short (about 100 of 450 looked)', perRun.every((n) => n >= 90 && n <= 120));
  assert('stat.cut = candidates not looked at', daily.every((r) => r.st.cut === POP - r.st.looked && r.st.candidates === POP));
  assert('the cut is logged as a count, never a raw account id', daily.every((r) => r.logs.some((m) => /left for later runs/.test(m)) && r.logs.every((m) => !/\d{17}/.test(m))));
  // a perfect hand-off (each run starting where the last one stopped) would need POP / looked runs; the golden-ratio
  //   start points need at most about 1.7 times that -- the bound allows twice
  const bound = Math.ceil(2 * POP / Math.min(...perRun));
  const dN = runsUntilAll(daily);
  assert('daily runs on consecutive days reach every player within ' + bound + ' runs (rotation; ' + dN + ')', dN > 0 && dN <= bound);
  assert('two consecutive daily runs do not sweep the same players', [...daily[1].swept].some((s) => !daily[0].swept.has(s)));
  const full = await sweeps(g, 'full', 12, 300);
  const fN = runsUntilAll(full);
  assert('full runs on consecutive months reach every player within ' + bound + ' runs (' + fN + ')', fN > 0 && fN <= bound);
  // ring order: a permutation, stable per step, moving with the step; fast keeps newest first
  const ro = g.ringOrder(popSids, 'test-salt', 20000);
  eq('ring order is a permutation', ro.slice().sort().join() === popSids.slice().sort().join(), true);
  eq('ring order is the same for the same step', g.ringOrder(popSids, 'test-salt', 20000).join() === ro.join(), true);
  assert('ring order moves with the step', g.ringOrder(popSids, 'test-salt', 20001)[0] !== ro[0]);
  eq('ring step: daily = the UTC day, full = the month', [g.ringStepOf('daily', at('2027-01-20T06:41:00Z')), g.ringStepOf('full', at('2027-02-01T06:41:00Z'))], [Math.floor(at('2027-01-20T06:41:00Z') / DAY), 2027 * 12 + 1]);
  // a budget already spent: nobody looked at, everybody counted as cut
  const z = await sweeps(g, 'daily', 1, 0);
  assert('budget 0: nobody looked at, nobody swept, all counted as cut', z[0].st.looked === 0 && z[0].swept.size === 0 && z[0].st.cut === POP);
  // several players at a time, never more than CONCURRENCY in flight, same plan as one at a time
  {
    let inFlight = 0, maxIn = 0;
    const wk = { boards: { mirror_box: popSids.slice(0, 60).map((sid, i) => mrow(sid, nowMin - 60 - i)) }, own: {}, inv: {} };
    const fk2 = fakeSteam(wk);
    const slow = async (u, o) => { inFlight++; maxIn = Math.max(maxIn, inFlight); await new Promise((r) => setTimeout(r, 1)); inFlight--; return fk2.fetch(u, o); };
    const stA = await g.run({ v, env: ENV, nowMs: NOW, mode: 'daily', fetch: slow, log: () => {} });
    const fk3 = fakeSteam({ boards: { mirror_box: popSids.slice(0, 60).map((sid, i) => mrow(sid, nowMin - 60 - i)) }, own: {}, inv: {} });
    const stB = await g.run({ v, env: ENV, nowMs: NOW, mode: 'daily', fetch: fk3.fetch, concurrency: 1, log: () => {} });
    assert('several players in flight at once, at most ' + GRANTS.CONCURRENCY + ' (' + maxIn + ')', maxIn >= 2 && maxIn <= GRANTS.CONCURRENCY);
    eq('same plan as one at a time', [stA.looked, stA.promoCalls, stA.ownershipCalls, stA.cut], [stB.looked, stB.promoCalls, stB.ownershipCalls, stB.cut]);
  }
  // backoff: reads retry 429 / 5xx / network errors after 1 s, 2 s, 4 s; writes retry only 429
  {
    const seq = (codes) => { let i = 0; return async () => { const c = codes[Math.min(i++, codes.length - 1)]; if (c === 'net') throw new Error('net'); return { status: c, ok: c < 400, text: async () => '{"appownership":{"ownsapp":false}}' }; }; };
    let waits = [];
    const sleep = async (ms) => { waits.push(ms); };
    let A2 = g.api(seq([429, 503, 200]), 'k', sleep);
    await A2.ownership(1, S1);
    eq('read: 429, 503 then 200 -> waits', waits, [1000, 2000]);
    waits = []; A2 = g.api(seq(['net', 'net', 'net', 'net']), 'k', sleep);
    let threw = false; try { await A2.ownership(1, S1); } catch (e) { threw = true; }
    assert('read: network error four times -> gives up after waiting 1 s, 2 s, 4 s', threw && JSON.stringify(waits) === '[1000,2000,4000]');
    waits = []; A2 = g.api(seq([429, 200]), 'k', sleep);
    const pr = await A2.promo(1, S1);
    assert('write: 429 then 200 -> sent again once', pr.ok && JSON.stringify(waits) === '[1000]');
    waits = []; A2 = g.api(seq([500, 200]), 'k', sleep);
    const ad = await A2.add(1, S1, 401, '7');
    assert('write: 5xx -> not sent again (the next run recomputes it)', !ad.ok && ad.status === 500 && waits.length === 0);
  }

  console.log('=== grants [9] mutation proofs (rotation / budget) ===');
  const mutant = (name, from, to) => {
    const m = src.replace(from, to);
    assert(name + ': mutation applied', m !== src);
    const f = path.join(__dirname, '..', '.mutant-grants-' + name + '.js');
    fs.writeFileSync(f, m);
    try { return require(f); } finally { fs.unlinkSync(f); }
  };
  // newest first in every mode (the old order): the same players are cut every day -- the coverage check must catch it
  const gNoRing = mutant('noring', "if (mode !== 'fast') cands = ringOrder(cands, env.STATE_SALT, ringStepOf(mode, nowMs));", '');
  const nr = runsUntilAll(await sweeps(gNoRing, 'daily', 12, 300));
  assert('mutant (no rotation) never reaches everybody in 12 daily runs (' + nr + ')', nr < 0);
  const gNoBudget = mutant('nobudget', 'while (next < cands.length && clock() - t0 < budgetMs)', 'while (next < cands.length)');
  const nb = await sweeps(gNoBudget, 'daily', 1, 0);
  assert('mutant (no budget check) is caught by the budget-0 check', nb[0].st.looked === POP);

  // ---- [10] O1115 the event keepsake (EVENT_ITEMS: a topped event_box cell; GRANTS_EVENT '1' only) ----
  console.log('=== grants [10] O1115 the event keepsake ===');
  {
    const EP = require('../event-plan.js');
    const ITEM = g.GRANTS.EVENT_ITEMS[0][1];
    const evRow = (sid, units, tier, done) => ({ steamID: sid, score: units, detailData: v.encodeDetails(EP.rowEncode([EP.cellPack(units, tier, done)], 29500000)) });
    // S1 topped the track, S3 is at tier 7 (not topped), S2 topped but already holds the keepsake
    const withEvent = () => { const w = world0(); w.boards.event_box = [evRow(S1, 1680, 8, true), evRow(S3, 1500, 7, false), evRow(S2, 1700, 8, true)]; w.inv[S2] = (w.inv[S2] || []).concat([ITEM]); return w; };
    const runIn = async (gm, world, env, mode) => { const fk = fakeSteam(world); const logs = []; const st = await gm.run({ v, env: Object.assign({}, ENV, env), nowMs: NOW, mode, fetch: fk.fetch, log: (m) => logs.push(m) }); return { st, fk, logs }; };
    const runOn = (gm, env, mode) => runIn(gm, withEvent(), env, mode);
    const noListing = (r) => JSON.stringify([r.st, r.logs, r.fk.calls.filter((c) => !/GetLeaderboardsForGame/.test(c.path)).map((c) => [c.path, c.q, c.input])]);
    // off: the same run as a world without the event board at all (no read of it, nothing new), daily and fast
    for (const mode of ['daily', 'fast']) {
      const off = await runOn(g, {}, mode);
      const bare = await runIn(g, world0(), {}, mode);
      const evId = String(1000 + Object.keys(withEvent().boards).indexOf('event_box'));
      assert('off (' + mode + '): the event board is never read and nobody gets the keepsake', !off.fk.calls.some((c) => c.q && c.q.leaderboardid === evId) && !off.fk.calls.some((c) => c.input && (c.input.itemdefid || []).indexOf(ITEM) >= 0));
      assert('off (' + mode + '): stat, log and every call the same as a run with no event board at all (but the board listing)', noListing(off) === noListing(bare));
    }
    const on = await runOn(g, { GRANTS_EVENT: '1' }, 'fast');
    const got = (r, sid) => r.fk.calls.filter((c) => c.input && c.input.steamid === sid && (c.input.itemdefid || []).indexOf(ITEM) >= 0).length;
    assert('on: the topped account gets the keepsake once (' + ITEM + '), the tier-7 one does not, the holder is not sent it again (' + [got(on, S1), got(on, S3), got(on, S2)] + ')', got(on, S1) === 1 && got(on, S3) === 0 && got(on, S2) === 0);
    const on2 = await runOn(g, { GRANTS_EVENT: '1', GRANTS_DRY: '1' }, 'fast');
    assert('on, dry: planned, not sent', on2.st.wouldGrant[ITEM] === 1 && got(on2, S1) === 0);
    eq('eventItems: topped / not topped / another magic / no cell', [g.eventItems(EP.rowEncode([EP.cellPack(1680, 8, true)], 1)), g.eventItems(EP.rowEncode([EP.cellPack(1500, 7, false)], 1)), g.eventItems([0xCF | 256, 1, 1, 0]), g.eventItems(EP.rowEncode([], 1))], [[ITEM], [], [], []]);
    // mutation: the switch dropped -> the off run reads the event board and grants the keepsake
    const gNoSwitch = mutant('noevtswitch', "const evRows = env.GRANTS_EVENT === '1' ?", 'const evRows = true ?');
    assert('mutant (the GRANTS_EVENT switch dropped) grants the keepsake with the switch off -- caught', got(await runOn(gNoSwitch, {}, 'fast'), S1) === 1);
    // mutation: the topped bit ignored -> the tier-7 account gets it
    const gAnyCell = mutant('anycell', 'return !!(c && c.done);', 'return !!c;');
    assert('mutant (any cell earns it) gives it to the tier-7 account -- caught', got(await runOn(gAnyCell, { GRANTS_EVENT: '1' }, 'fast'), S3) === 1);
  }

  if (failN) { console.log('\n' + failN + ' FAIL'); process.exit(1); }
  console.log('\nALL PASS');
})().catch((e) => { console.log('  FAIL  threw ' + (e && e.stack)); process.exit(1); });
