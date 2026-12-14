'use strict';
// W481 (AFTER_EA row 33, W13 review section 5): the private feedback digest lists at most FB_DIGEST_MAX (200) items
// per mail. Before W481 it listed the first 200 but cleared the "to mail" mark (pd) on every item, so on a day with
// more than 200 new items the rest were never mailed. Now the oldest 200 go out, the rest keep pd:1 and the day stays
// unmarked, so the next run (feedback.yml, every 5 minutes) mails the next part; nothing is mailed twice.
// In-process, mail endpoint stubbed (same stub as test/feedback-clock-skew.js [2]); [4] proves the checks bite by
// running them on two broken copies of feedback.js (the pre-W481 clearing, and no hand-over to the next run).
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..');

let failN = 0;
const ok = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail != null ? ' (' + detail + ')' : '')); } };

async function digest(fb, st, nowMs, okSend) {
  const sent = [];
  const keep = global.fetch, keepEnv = [process.env.FB_DIGEST_TO, process.env.RESEND_API_KEY, process.env.FB_DIGEST_FORCE];
  process.env.FB_DIGEST_TO = 'ops@example.invalid'; process.env.RESEND_API_KEY = 'k'; delete process.env.FB_DIGEST_FORCE;
  global.fetch = async (url, init) => { const b = JSON.parse(init.body); sent.push({ subject: b.subject, text: b.text }); return { ok: okSend !== false, status: okSend !== false ? 200 : 500, text: async () => '{}' }; };
  try { return { r: await fb.maybeSendDigest(st, nowMs), sent }; }
  finally {
    global.fetch = keep;
    if (keepEnv[0] === undefined) delete process.env.FB_DIGEST_TO; else process.env.FB_DIGEST_TO = keepEnv[0];
    if (keepEnv[1] === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = keepEnv[1];
    if (keepEnv[2] !== undefined) process.env.FB_DIGEST_FORCE = keepEnv[2];
  }
}
const idsIn = (text) => (text.match(/ id=(\d+)\]/g) || []).map(s => s.slice(4, -1));
function mkState(nPd, nLegacy, wm) {
  const items = {};
  for (let i = 0; i < nPd; i++) items[String(1000 + i)] = { ap: 'a' + i, cat: 0, lang: 'en', ts: wm + 1 + i, text: 'pd item ' + i, st: 'live', pd: 1 };
  for (let i = 0; i < nLegacy; i++) items[String(5000 + i)] = { ap: 'b' + i, cat: 1, lang: 'zh', ts: wm + 1 + (i % 7), text: 'legacy item ' + i, st: 'live' };
  return { items, votes: {}, digest: { day: '2026-12-12', at: wm } };
}

// One scenario run; returns the list of labelled results so [4] can replay it on a broken copy.
async function scenario(fb) {
  const R = [];
  const rec = (label, cond, detail) => R.push({ label, cond: !!cond, detail });
  const D = Date.UTC(2026, 11, 13, 6, 0), day = '2026-12-13', wm = 9000;
  // [1] 450 admitted items: three mails, 200 + 200 + 50, oldest first, each item exactly once
  {
    const st = mkState(450, 0, wm);
    const mailed = [];
    const a = await digest(fb, st, D);
    mailed.push(...(a.sent[0] ? idsIn(a.sent[0].text) : []));
    rec('[1] first run mails 200 (the oldest)', a.r === true && mailed.length === 200 && mailed[0] === '1000' && mailed[199] === '1199', mailed.length);
    rec('[1] the other 250 still wait (pd:1)', Object.values(st.items).filter(it => it.pd === 1).length === 250);
    rec('[1] the day is not marked done while items wait', st.digest.day !== day, st.digest.day);
    rec('[1] the mail says how many follow', a.sent[0] && /the other 250 follow/.test(a.sent[0].text) && /450 new \(200 in this mail\)/.test(a.sent[0].subject), a.sent[0] && a.sent[0].subject);
    const b = await digest(fb, st, D + 5 * 60000);
    mailed.push(...(b.sent[0] ? idsIn(b.sent[0].text) : []));
    const c = await digest(fb, st, D + 10 * 60000);
    mailed.push(...(c.sent[0] ? idsIn(c.sent[0].text) : []));
    rec('[1] second and third runs mail 200 and 50', b.r === true && c.r === true && b.sent.length === 1 && c.sent.length === 1 && idsIn(c.sent[0].text).length === 50);
    rec('[1] all 450 mailed, none twice', mailed.length === 450 && new Set(mailed).size === 450, mailed.length + ' / ' + new Set(mailed).size);
    rec('[1] last part marks the day and plain subject', st.digest.day === day && c.sent[0] && !/in this mail/.test(c.sent[0].subject));
    const d = await digest(fb, st, D + 15 * 60000);
    rec('[1] same day after the last part: no more mail', d.r === false && d.sent.length === 0);
    rec('[1] nothing left marked to mail', Object.values(st.items).every(it => it.pd === undefined));
  }
  // [2] legacy items (no pd, picked by stamp > watermark) beyond the cap are kept for the next mail, even on a stamp tie
  {
    const st = mkState(0, 260, wm);
    const a = await digest(fb, st, D);
    const first = a.sent[0] ? idsIn(a.sent[0].text) : [];
    const b = await digest(fb, st, D + 5 * 60000);
    const second = b.sent[0] ? idsIn(b.sent[0].text) : [];
    rec('[2] legacy: 200 then 60, all 260 once', first.length === 200 && second.length === 60 && new Set(first.concat(second)).size === 260, first.length + '+' + second.length);
  }
  // [3] at or under the cap nothing changes: one mail, day marked; a failed send keeps everything
  {
    const st = mkState(200, 0, wm);
    const a = await digest(fb, st, D);
    rec('[3] exactly 200: one mail, day marked, plain subject', a.r === true && st.digest.day === day && a.sent[0] && idsIn(a.sent[0].text).length === 200 && !/in this mail/.test(a.sent[0].subject));
    const st2 = mkState(300, 0, wm);
    const f = await digest(fb, st2, D, false);
    rec('[3] failed send: false, all 300 still wait, day unchanged', f.r === false && Object.values(st2.items).filter(it => it.pd === 1).length === 300 && st2.digest.day === '2026-12-12');
  }
  return R;
}

function brokenCopy(name, edits) {
  let src = fs.readFileSync(path.join(ROOT, 'feedback.js'), 'utf8');
  src = src.replace("require('./validate.js')", 'require(' + JSON.stringify(path.join(ROOT, 'validate.js')) + ')');
  for (const [a, b] of edits) { if (!src.includes(a)) throw new Error('mutation anchor missing: ' + name + ': ' + a); src = src.replace(a, b); }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-dcap-'));
  const f = path.join(dir, 'feedback.js');
  fs.writeFileSync(f, src);
  return f;
}

(async () => {
  console.log('=== feedback-digest-cap: more than FB_DIGEST_MAX new items are split over several mails, none lost ===');
  const fb = require(path.join(ROOT, 'feedback.js'));
  for (const x of await scenario(fb)) ok(x.label, x.cond, x.detail);

  console.log('=== [4] the checks bite: broken copies of feedback.js must fail ===');
  const MUTS = [
    ['pre-W481: every fresh item cleared', [['for (const x of batch) delete x.it.pd;', 'for (const x of fresh) delete x.it.pd;'], ['for (const x of rest) x.it.pd = 1;', '']]],
    ['no hand-over: day marked even with items left', [['st.digest = { day: rest.length ? dg.day : day, at: maxTs };', 'st.digest = { day, at: maxTs };']]],
    ['legacy overflow not re-marked', [['for (const x of rest) x.it.pd = 1;', '']]],
  ];
  for (const [name, edits] of MUTS) {
    const f = brokenCopy(name, edits);
    const fbm = require(f);
    const R = await scenario(fbm);
    const red = R.filter(x => !x.cond).map(x => x.label);
    ok('mutation "' + name + '" is caught', red.length > 0, red.length ? red[0] : 'all green');
    try { fs.rmSync(path.dirname(f), { recursive: true, force: true }); } catch (e) {}
  }

  console.log(failN ? '\nFAILED ' + failN : '\nall ok');
  process.exit(failN ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
