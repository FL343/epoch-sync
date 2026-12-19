'use strict';
// ============================================================
// lp-giveback-cut.js -- the points give-back list (O1326) against a run that dies: THE LIFELINE of the list
// ============================================================
// [1] the run dies right before each of its file saves and board writes in turn (every one of them); three more runs follow:
//     everybody holds his points back exactly once -- the next run reading the board as it is, and a copy from before the death
// [2] the mark kept in another file than the write it stands for (the way of the XP / CP list): paid twice
// The rest of the list's behaviour: test/lp-giveback.js. Usage: node test/lp-giveback-cut.js
// ============================================================
const { fs, path, os, H, T, end, J, LP, A, B, listOf, ROWS, OWED6, WANT6, SIDS6, settle, PRE, to, after, marks, marks2, mutant2 } = require('./lib/lp-giveback-world.js');

console.log('-- [1] the lifeline: killed at every step --');
// ---- [1] dies before each save and each board write in turn ----
// the wrapper: counts renames onto state files and board writes; at number X_DIE the process ends right BEFORE that step takes
//   effect (X_DIE 0: never, the steps are printed)
function dieMain() {
  const fs0 = require('fs'), path0 = require('path');
  const die = Number(process.env.X_DIE || 0); let n = 0;
  const step = (what) => { n++; if (die === 0) fs0.writeSync(1, '@step ' + n + ' ' + what + '\n'); if (n === die) process.exit(137); };
  const rn = fs0.renameSync;
  fs0.renameSync = function (a, b) { step('save ' + path0.basename(String(b))); return rn.apply(fs0, arguments); };
  const f0 = global.fetch;
  global.fetch = async (url, init) => { if (init && init.method === 'POST' && /SetLeaderboardScore/.test(String(url))) step('write ' + (/leaderboardid=(\d+)/.exec(String(init.body)) || [])[1]); return f0(url, init); };
  process.argv[1] = process.env.X_VALIDATE;
  require('module').runMain();
}
const wdir = fs.mkdtempSync(path.join(os.tmpdir(), 'lpgb-wrap-'));
const WRAP = path.join(wdir, 'die.js');
fs.writeFileSync(WRAP, '(' + dieMain.toString() + ')();\n');
const dieAt = (k, file) => settle({}, PRE, listOf(OWED6), { X_VALIDATE: file || H.VALIDATE, X_DIE: String(k) }, WRAP);
const stepsOf = (r) => (r.out.match(/^@step \d+ .*$/gm) || []).map((l) => l.replace(/^@step \d+ /, ''));
// after a run that died: n more runs (default 3, file: the code they run; the first may read the board from before the death) -> { sid: points }
function carryOn(dead, stale, file, n) {
  let rows = after(ROWS, dead), st = dead.state, main = 0;
  for (let i = 1; i <= (n || 3); i++) {
    const seen = (i === 1 && stale) ? ROWS : rows;
    const r = settle({ i, rows: seen }, st, listOf(OWED6), null, file || null);
    if (r.code !== 0) return { err: r.code + r.out.slice(-400) };
    // a write goes over what the board holds, whatever copy was read
    rows = after(rows, r); st = r.state; if (to(r, A).length) main++;
  }
  return Object.assign(Object.fromEntries(SIDS6.concat(A).map((s) => [s, rows[s].s])), { n2: main >= 1 });   // n2: at least one of them was a settling run (a quiet one never gets to the list)
}
const right = (e) => !e.err && SIDS6.every((s) => e[s] === WANT6[s]);
{
  const all = dieAt(0), steps = stepsOf(all);
  const iPw = steps.indexOf('save pending_writes_file.json'), iSolo = steps.indexOf('save solo_file.json');
  T('[1] the steps of a run are seen: its saves and its points writes', all.code === 0 && steps.length > 12 && iPw >= 0 && iSolo > iPw && steps.filter((x) => x === 'write ' + LP).length === 7, steps.join(', '));
  T('[1] (why the mark rides with the write) other files are saved between the backlog and the solo state', steps.slice(iPw + 1, iSolo).filter((x) => /^save /.test(x)).length >= 1, steps.slice(iPw, iSolo + 1).join(', '));
  const wrong = [], ownEnd = {}; let runs = 0, partial = 0, twice = 0;
  for (let k = 1; k <= steps.length; k++) {
    const d = dieAt(k);
    if (d.code !== 137) { wrong.push(k + ' did not die: ' + d.code); continue; }
    if (marks(d.state).length && !marks2(d.state).length) partial++;
    // no points write out yet: a fresh read and a copy from before the death are the same board. The starts of the next match saved
    //   (the second save of the starts, a step before the solo state): the next run settles, two are enough; else three
    const both = SIDS6.concat(A, B).some((x) => to(d, x).length), n = k > iSolo + 1 ? 2 : 3;
    if (both) twice++;
    for (const stale of both ? [false, true] : [false]) { runs++; const e = carryOn(d, stale, null, n); if (e.n2 === false) wrong.push(k + ': the runs after it never settled'); if (!stale) (ownEnd[e[A]] = ownEnd[e[A]] || []).push(k + ' ' + steps[k - 1]); if (!right(e)) wrong.push(k + ' (' + steps[k - 1] + ')' + (stale ? ' stale' : '') + ': ' + J(e.err || SIDS6.map((s) => e[s]))); }
  }
  T('[1] died before each of its ' + steps.length + ' steps, went on (read fresh / a copy behind): everybody has his points back exactly once (' + runs + ' endings)', !wrong.length && runs === steps.length + twice && twice >= 6, wrong.slice(0, 6).join(' | '));
  if (process.env.LPGB_OWN) for (const k of Object.keys(ownEnd)) console.log('  note  A (settles every run) ends at ' + k + ' after ' + ownEnd[k].length + ' of the deaths: ' + ownEnd[k].slice(0, 12).join(', '));
  T('[1] some of those deaths left the mark in the backlog alone (the solo state not saved yet) -- and they were paid once too', partial >= 1, String(partial));
}

console.log('-- [2] mutation --');
// the marks kept the way the XP / CP list keeps its own (the solo state alone), and no receipt asked: a death between the two files
//   pays twice, on top of the write laid ahead. (With the receipt asked the waiting write's own details hold it: the third guard.)
mutant2([['(e.lg = e.lg || {})[m] = nowMs; backlogDirty = true;', ''], ['if (rc && (rc.flags & RECEIPT_F.COMP)) {', 'if (false) {']], 'the mark in the other file alone: a death between the two', (p) => {
  const steps = stepsOf(dieAt(0, p)), k = steps.indexOf('save solo_file.json') + 1;
  const e = carryOn(dieAt(k, p), true, p);
  return !e.err && SIDS6.every((s) => e[s] > WANT6[s]);
});
fs.rmSync(wdir, { recursive: true, force: true });
end('lp-giveback-cut');
