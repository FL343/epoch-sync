'use strict';
// O1247 (2026-12-09, v7): the seeded random chain of the chain judge of tools/data-check.js -- the judge itself, its env (DC_TOOL,
//   DC_CODE, CHAIN_N, CHAIN_SEED, CHAIN_ONLY) and what it checks: test/lib/data-check-judge.js. The fixed chains:
//   test/data-check-chain.js. The random chain draws from a stream seeded CHAIN_SEED of its own now (before 12-09 it went on
//   from where the fixed chains left the stream): the same seed gives another sample of pushes than the old single file.
const J = require('./lib/data-check-judge.js');
J.random();
J.finish('data-check-chain-random');
