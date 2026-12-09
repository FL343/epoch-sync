'use strict';
// O1247 (2026-12-09, v7): the fixed chains of the chain judge of tools/data-check.js -- the judge itself, its env (DC_TOOL,
//   DC_CODE, CHAIN_N, CHAIN_SEED, CHAIN_ONLY) and what it checks: test/lib/data-check-judge.js. The seeded random chain:
//   test/data-check-chain-random.js (split 12-09, coordinator 14:48: one file ran close to the 8-minute limit).
const J = require('./lib/data-check-judge.js');
J.fixed();
J.finish('data-check-chain');
