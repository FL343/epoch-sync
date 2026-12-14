'use strict';
// ============================================================
// legacy-season-table.js -- the season table the turn tests were written against (O1152 schedule commit, 2026-12-02)
// ============================================================
// Before O1152 the built-in table (validate.js SEASONS) held the O844 placeholder: season 1 opens 2099-01-01, season 2
//   2099-04-01, each close at its opening (no break). The tests of the generic mechanics of a season turn (the soft-reset seed,
//   the placement matches, the backlog across the turn, a stale read at the turn, the endless season-1 table, the competitive
//   save that lasts its season) set their synthetic clock (SEASON_NOW) around those instants. O1152 dated the real table
//   (2026-12-31 / 2027-02-02, an 8-hour break before each opening), where 2099 reads season 2 or 3 and the minutes before an
//   opening are the break. So those tests hand the job this table explicitly (SEASON_TABLE, read under SEASON_NOW; validate.js
//   seasonTableEnv) and keep their meaning. The real instants and the break are tested by test/season.js (the pins),
//   test/season-clock.js and test/post-close.js.
// ============================================================
const ROWS = Object.freeze([
  Object.freeze({ id: 1, start: '2099-01-01T00:00:00Z', prevClose: '2099-01-01T00:00:00Z' }),
  Object.freeze({ id: 2, start: '2099-04-01T00:00:00Z', prevClose: '2099-04-01T00:00:00Z' }),
]);
const SEASON_TABLE = JSON.stringify(ROWS);
module.exports = { ROWS, SEASON_TABLE };
