'use strict';
// ============================================================
// pass-plan.js - the friend's pass (O1014): the remote guest block of a result record, one copy for this job and for the client
// ============================================================
// O1014 (2026-12-01, the companion repo's plan mvp/FRIEND_PASS_PLAN.md section 3.6): a player who owns the game brings a
// friend who does not. The friend runs the free app (5049460, the old demo's app id, the same files as the full game) and is
// the owner's remote gamepad: his seat at the table is the owner's guest seat (O989: no account at the table, the roster
// writes '0' there, the guest seat mask of the match type marks it, its main is the seat before it). Nobody at the table can
// write a board row of the full game for him (Steam answers result 27 for an account that does not own the app), and only
// an account that writes a record earns XP here -- so the record names him in a self-describing block after the roster:
//   [MAGIC | VER << 8 | len << 16, seat mask (low 6 bits), (sid lo, sid hi) per seat of the mask in seat order]
//   len = 1 + 2 * (seats in the mask); the header's top byte is 0
// Every writer of the match writes the same block (the host broadcasts the friend's account with the seat table); this job
// takes, seat by seat, the account a strict majority of the writers name and at least two of them (one writer only on the
// two-player friends' room lane: the owner and his friend alone, the user's ruling 2026-11-30). The friend's XP of the match
// is the formula the others' XP of the same match runs, no supporter pack, no streak, his own daily first win, under a daily
// cap; it is kept in this job's state (pass-xp.json, pid keys) and mirrored onto the free app's board `pass_xp`, which his
// client reads back. When he buys the game, it is added to his full game XP row once (the pass promotion).
// A record without the block settles as before it; an old job skips the block by its length (as every block after the
// roster). The block is testimony, never a consistency field: it is not in the vector, not in the group key.
// Both sides run THIS file: validate.js requires it, and the companion repo vendors a comment-stripped copy into the client
// (its scripts/gen-pass-vendor.js; byte-locked by its schema lockstep test, and both repos replay the golden cases
// fixtures/pass-plan/cases.json). Rules for this file (as streak-plan.js):
//   - self-contained: no require, no process.env, no clock, no I/O;
//   - line comments only, never two slashes inside a string, ASCII-only code (the vendor copy strips comments line by line);
//   - CommonJS when `this` is this file's own exports object, else window.PASS_PLAN.
// RULES_VER: +1 in the same change as anything here that changes the block or a rule. FIXTURES_HASH: canonical hash of
//   fixtures/pass-plan/cases.json (tools/gen-pass-fixtures.js prints it), same change.
// ============================================================
(function (cjs, root, factory) {
  const api = factory();
  if (cjs) module.exports = api;
  else if (root) root.PASS_PLAN = api;
})(typeof module === 'object' && !!module && typeof exports === 'object' && this === exports, typeof window !== 'undefined' ? window : null, function () {
  const RULES_VER = 1;
  const FIXTURES_HASH = '6f5c42fe236ba01d';
  const MAGIC = 0xD2;
  const VER = 1;
  const APPID = 5049460;          // the free app (the friend's pass); its board pass_xp holds the friend's XP
  const BOARD = 'pass_xp';
  const DAY_CAP_XP = 25000;       // per UTC day per friend, every mode together (the friends' room cap; the job may override it)
  const LONE_MULT = 0.6;          // the owner and his friend alone in a friends' room: the bot match single-writer rate (user 2026-11-30)
  const MAX_SEATS = 6;            // the guest seat mask is six bits
  const MAX_DETAILS = 64;         // a leaderboard row holds at most 64 ints
  const ENDLESS_MT = 7;
  const T2BY_TAG = 0x74320000;    // the Q43 refusal tail (a bare int right after the roster), as validate.js / result-reporter.js
  const CHAR_MAGIC = 0xD8;        // the character block: its third byte is the seat count, not a length
  const SID_MIN = 0x0110000100000000n;
  const SID_MAX = SID_MIN + (1n << 32n);

  // an individual account's steamID64 as a decimal string (validate.js sidPlausible's range)
  function sidOk(sid) {
    if (typeof sid !== 'string' || !/^[0-9]{1,20}$/.test(sid)) return false;
    const b = BigInt(sid);
    return b >= SID_MIN && b <= SID_MAX;
  }
  function sidInts(sid) {
    const b = BigInt(sid);
    return [Number(b & 0xFFFFFFFFn) | 0, Number((b >> 32n) & 0xFFFFFFFFn) | 0];
  }
  function sidOf(lo, hi) { return ((BigInt(hi >>> 0) << 32n) | BigInt(lo >>> 0)).toString(); }
  function popcount(m) { let n = 0; for (let x = m >>> 0; x; x >>>= 1) n += x & 1; return n; }

  // seatSids: { seat: sid } (the remote guest seats of the table) -> the block, or [] (none to write, or a seat or an
  //   account that cannot be written: then nothing at all, never half a block)
  function encode(seatSids, pc) {
    const n = pc | 0;
    if (!seatSids || typeof seatSids !== 'object' || n < 2 || n > MAX_SEATS) return [];
    let mask = 0;
    const ints = [];
    for (let s = 0; s < n; s++) {
      const sid = seatSids[s];
      if (sid == null || sid === '') continue;
      if (!sidOk(String(sid))) return [];
      mask |= 1 << s;
      const p = sidInts(String(sid));
      ints.push(p[0], p[1]);
    }
    for (const k of Object.keys(seatSids)) if (((k | 0) < 0 || (k | 0) >= n) && seatSids[k]) return [];
    if (!mask) return [];
    return [(MAGIC | (VER << 8) | ((1 + ints.length) << 16)) | 0, mask].concat(ints);
  }
  // a record's details -> { mask, sids: { seat: sid } }, null (no block: an endless record, another version, none written)
  //   or 'bad' (this version's block, malformed). Walks the blocks after the roster as every block reader does: the Q43 tail
  //   is a bare int, the character block is skipped by the seat count, any other block by its length.
  function blockOf(d) {
    if (!Array.isArray(d) || d.length < 10) return null;
    const pc = d[8] | 0;
    if (pc < 2 || pc > MAX_SEATS || ((d[2] | 0) & 0xF) === ENDLESS_MT) return null;
    let i = 11 + 3 * pc;
    if (i < d.length && ((d[i] | 0) & ~0x3F) === T2BY_TAG) i++;
    while (i < d.length) {
      const h = d[i] | 0, mg = h & 0xff, ver = (h >>> 8) & 0xff, len = (h >>> 16) & 0xff;
      if (mg === CHAR_MAGIC && len === pc) { i += 1 + Math.ceil(pc / 4); continue; }
      if (!len) return null;
      if (mg === MAGIC && ver === VER) {
        if ((h >>> 24) || i + len > d.length - 1) return 'bad';
        const mask = (d[i + 1] | 0);
        const n = popcount(mask & 0x3F);
        if (!n || (mask & ~0x3F) || (mask >> pc) || len !== 1 + 2 * n) return 'bad';
        const sids = {};
        let k = i + 2;
        for (let s = 0; s < pc; s++) {
          if (!((mask >> s) & 1)) continue;
          sids[s] = sidOf(d[k] | 0, d[k + 1] | 0);
          k += 2;
        }
        return { mask, sids };
      }
      i += 1 + len;
    }
    return null;
  }
  // the block of one record, checked against that record -> { seat: sid } or null (no usable block). Every rule on the
  //   whole block (a broken one is dropped whole, never seat by seat): each seat is a guest seat of the match type
  //   (guestMask), each account is an individual account, none is an account of the roster (the friend is nobody at the
  //   table: not the guest's main, not the writer, not a player), none is named twice.
  //   roster: { seat: sid } of the record (the '0' seats left out, validate.js decodeRoster); writer: the row's owner
  function checked(blk, roster, writer, guestMask) {
    if (!blk || blk === 'bad' || typeof blk !== 'object') return null;
    if ((blk.mask & ~(guestMask | 0)) !== 0) return null;
    const at = new Set(Object.keys(roster || {}).map((k) => String(roster[k])));
    const seen = new Set();
    for (const k of Object.keys(blk.sids)) {
      const sid = String(blk.sids[k]);
      if (!sidOk(sid) || at.has(sid) || sid === String(writer) || seen.has(sid)) return null;
      seen.add(sid);
    }
    return Object.assign({}, blk.sids);
  }
  // the writers' blocks (one entry per account: his first record's checked block, or null) -> { seat: sid } the match credits.
  //   A seat's account is the one a strict majority of the writers name and at least two of them; lone = the friends' room of
  //   one account and his friend (one writer, his own word). An account the vote gives two seats goes nowhere.
  function majority(per, lone) {
    const list = Array.isArray(per) ? per : [];
    const n = list.length;
    const votes = {};
    for (const b of list) {
      if (!b) continue;
      for (const k of Object.keys(b)) { const v = (votes[k] = votes[k] || {}); v[b[k]] = (v[b[k]] | 0) + 1; }
    }
    const out = {};
    for (const k of Object.keys(votes)) {
      let best = null, bestN = 0;
      for (const sid of Object.keys(votes[k])) if (votes[k][sid] > bestN) { bestN = votes[k][sid]; best = sid; }
      if (!best) continue;
      if (lone ? (n === 1 && bestN === 1) : (bestN >= 2 && bestN * 2 > n)) out[k] = best;
    }
    const uses = {};
    for (const k of Object.keys(out)) uses[out[k]] = (uses[out[k]] | 0) + 1;
    for (const k of Object.keys(out)) if (uses[out[k]] > 1) delete out[k];
    return out;
  }
  // the daily cap: st = the friend's state { cd: UTC day of cx, cx: XP credited that day }; today = UTC day number ->
  //   what of gain may be credited (st moves by it)
  function capCredit(st, today, gain, cap) {
    const c = cap == null ? DAY_CAP_XP : (cap | 0);
    if ((st.cd | 0) !== (today | 0)) { st.cd = today | 0; st.cx = 0; }
    const room = Math.max(0, c - (st.cx | 0));
    const got = Math.max(0, Math.min(gain | 0, room));
    st.cx = (st.cx | 0) + got;
    return got;
  }
  return {
    RULES_VER, FIXTURES_HASH, MAGIC, VER, APPID, BOARD, DAY_CAP_XP, LONE_MULT, MAX_SEATS, MAX_DETAILS,
    sidOk, sidInts, sidOf, popcount, encode, blockOf, checked, majority, capCredit,
  };
});
