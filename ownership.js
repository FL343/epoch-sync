'use strict';
// Strict license reading of ISteamUser/CheckAppOwnership (v4), shared by the inventory keepsakes job (grants.js) and the
// classic-owner lane of the reconcile job (classic.js). One predicate, one test vector set (test/ownership.js):
//   owned = the player bought it himself and still has it: ownsapp + permanent, not a site license, not cancelled by the
//   user, and the license belongs to this account (family sharing reports the lender as ownersteamid).
// Free weekends, family sharing, site licenses and cancelled licenses are all "not owned" here.

function ownsStrict(json, sid) {
  const a = json && json.appownership;
  if (!a || a.ownsapp !== true || a.permanent !== true) return false;
  if (a.sitelicense === true || a.usercanceled === true) return false;
  return String(a.ownersteamid) === String(sid);
}

// -> the license start (ms) when ownsStrict; else null (also null when the timestamp does not parse).
function ownLicenseMs(json, sid) {
  if (!ownsStrict(json, sid)) return null;
  const t = Date.parse(json.appownership.timestamp);
  return isFinite(t) && t > 0 ? t : null;
}

// A definite answer at all? (HTTP 200 with an appownership object that says yes or no.) Anything else = unknown.
function definite(json) {
  const a = json && json.appownership;
  return !!(a && typeof a === 'object' && typeof a.ownsapp === 'boolean');
}

// ---- O1277: grant-box / wall writes Steam answers with a refusal (the classic lane, the supporter lane) ----
// An account that no longer has the app (a bundle refunded whole) answers result 27 to every write of his rows. The two lanes tried
//   such rows again every run, ahead of everybody else's: from about 2026-12-03 the classic lane's whole write budget (200 a run)
//   went to the same 200 refusals and new owners behind them never got their bit. The mark lives in the lane's own state entry
//   (classic.json / supporters.json, e.q = { <board key>: [minute of the last refusal, refusals in a row, result code] }): both
//   lanes run after the chain memory is saved, so a mark in soloState would be lost with the process.
// 27 on any board = the account: all his writes wait REFUSED_GONE_MIN, then one try a week -- or REFUSED_SEEN_MIN, one try a day, while
//   he is in a match this run still has open (seen: he may have bought the app back). Not at once: a segment that waits for the one
//   before it keeps its players in the open matches of every run, for days. Any other code = that board only, and
//   only from the third refusal in a row: an hour, doubled each time, a day at most. No answer at all (HTTP error) marks nothing.
const REFUSED_GONE_MIN = 7 * 24 * 60, REFUSED_SEEN_MIN = 24 * 60, REFUSED_FREE = 2, REFUSED_STEP_MIN = 60, REFUSED_MAX_MIN = 24 * 60;
// a write's answer -> 0 written / null no answer (HTTP error) / the result code of the refusal
function refusalOf(res) {
  if (!res || !res.ok) return null;
  const c = res.json && res.json.result && res.json.result.result;
  return !c || c === 1 ? 0 : ((c | 0) || -1);
}
function refusedWait(e, key, nowMs, seen) {
  const q = e && e.q;
  if (!q) return false;
  const nowMin = Math.floor(nowMs / 60000), age = (r) => nowMin - (r[0] | 0);
  for (const k of Object.keys(q)) if (Array.isArray(q[k]) && (q[k][2] | 0) === 27 && age(q[k]) >= 0 && age(q[k]) < (seen ? REFUSED_SEEN_MIN : REFUSED_GONE_MIN)) return true;
  const r = q[key];
  if (!Array.isArray(r) || (r[2] | 0) === 27 || (r[1] | 0) <= REFUSED_FREE) return false;
  return age(r) >= 0 && age(r) < Math.min(REFUSED_MAX_MIN, REFUSED_STEP_MIN * Math.pow(2, (r[1] | 0) - REFUSED_FREE - 1));
}
// records a write's answer on the entry (mutates it). code as refusalOf gives it
function refusedNote(e, key, code, nowMs) {
  if (code == null) return;
  if (!code) { if (e.q) { delete e.q[key]; for (const k of Object.keys(e.q)) if ((e.q[k][2] | 0) === 27) delete e.q[k]; if (!Object.keys(e.q).length) delete e.q; } return; }   // written: he has the app
  const was = e.q && Array.isArray(e.q[key]) && (e.q[key][2] | 0) === code ? (e.q[key][1] | 0) : 0;
  (e.q = e.q || {})[key] = [Math.floor(nowMs / 60000), was + 1, code];
}

module.exports = { ownsStrict, ownLicenseMs, definite, refusalOf, refusedWait, refusedNote, REFUSED_GONE_MIN, REFUSED_SEEN_MIN, REFUSED_FREE, REFUSED_STEP_MIN, REFUSED_MAX_MIN };
