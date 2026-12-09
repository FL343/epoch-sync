'use strict';
// O1247 (2026-12-10, coordinator 00:45 A): a throw is not a verdict. A cell of the data-check tests that throws while
//   it computes (a git child, a temp folder, the machine under load) is run once more; the first throw prints one line
//   "  again <cell>: ..." -- neither "  ok" nor "  FAIL", so the assertion titles stay the same list -- and only a second
//   throw comes back, for the caller to fail with both texts ("not judged"). A wrong answer is never run again.
//   once(label, fn) -> { value } | { threw: [first, second] } · judged(r) -> '' or the failure text · text(e) -> the
//   exception, its message and where (three lines of the stack).
//   Only for a cell whose rerun starts from the same state: one that builds its own repo, resets to a fixed commit first,
//   or only reads.
const text = (e) => String(e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e && e.message ? e.message : e).slice(0, 600);
function once(label, fn) {
  try { return { value: fn() }; } catch (e1) {
    console.log('  again ' + label + ' -- threw, run once more: ' + text(e1));
    try { return { value: fn() }; } catch (e2) { return { threw: [text(e1), text(e2)] }; }
  }
}
const judged = (...rs) => rs.filter((r) => r && r.threw).map((r) => 'not judged (threw twice): ' + r.threw[0] + ' || ' + r.threw[1]).join(' ;; ');
module.exports = { once, judged, text };
