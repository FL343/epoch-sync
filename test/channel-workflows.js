'use strict';
// Channel workflow twins: the playtest and demo channels run the SAME reconcile/feedback/sanctions
// pipelines against their own app id with disjoint state files (seedcap's twins were retired on
// 2026-11-20 -- section 2a pins them gone and its one job left). Each twin is a hand-copied
// block, so this test pins every twin to its template: same env keys (only the app-id secret, the
// state-file names and the digest tag may differ), state files prefixed with the channel prefix,
// every produced state file persisted, no cron collision between the 5-minute-class workflows.
// A twin that drifts (a new env var added to one channel only, a state file produced but never
// persisted, two jobs on the same schedule minute) fails here instead of silently in production.
const fs = require('fs');
const path = require('path');

let failN = 0;
const ok = (m) => console.log('  ok    ' + m);
const bad = (m) => { failN++; console.log('  FAIL  ' + m); };
const T = (label, cond, detail) => { if (cond) ok(label); else bad(label + (detail ? ' -- ' + detail : '')); };

const WF = path.join(__dirname, '..', '.github', 'workflows');
const read = (f) => fs.readFileSync(path.join(WF, f), 'utf8');

// Parse the `env:` block of one job (first `env:` after the job header) into {key: value}.
function jobEnv(src, jobName) {
  const start = src.indexOf('\n  ' + jobName + ':\n');
  if (start < 0) return null;
  const nextJob = src.slice(start + 1).search(/\n  [a-z][a-z0-9-]*:\n/);
  const body = nextJob < 0 ? src.slice(start) : src.slice(start, start + 1 + nextJob);
  const envIdx = body.indexOf('        env:\n');
  if (envIdx < 0) return null;
  const out = {};
  for (const line of body.slice(envIdx + 13).split('\n')) {
    if (!/^          [A-Z_]+:/.test(line)) { if (/^        run:/.test(line)) break; continue; }
    const m = line.match(/^          ([A-Z_]+):\s*(.*)$/);
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
}
// Persisted state files of one job (the `for f in ...` list or the single `--porcelain -- <file>`).
function persisted(src, jobName) {
  const start = src.indexOf('\n  ' + jobName + ':\n');
  const nextJob = src.slice(start + 1).search(/\n  [a-z][a-z0-9-]*:\n/);
  const jobBody = nextJob < 0 ? src.slice(start) : src.slice(start, start + 1 + nextJob);
  const pIdx = jobBody.indexOf('- name: persist');
  if (pIdx < 0) return [];
  const body = jobBody.slice(pIdx);   // only the persist step (the test step has its own `for f in test/...` loop)
  const list = body.match(/for f in ([^;]+); do/);
  if (list) return list[1].trim().split(/\s+/);
  const single = body.match(/--porcelain -- ([a-z-]+\.json)/);
  return single ? [single[1]] : [];
}
const SECRET = (name) => '${{ secrets.' + name + ' }}';

// ---- 1) reconcile twins: playtest.yml (template) vs demo.yml ----
console.log('-- reconcile twins --');
{
  const pt = read('playtest.yml'), dm = read('demo.yml');
  const ePt = jobEnv(pt, 'playtest'), eDm = jobEnv(dm, 'demo');
  T('playtest job env parsed', !!ePt && Object.keys(ePt).length > 10);
  T('demo job env parsed', !!eDm && Object.keys(eDm).length > 10);
  if (ePt && eDm) {
    // deliberate demo-only knobs (each with its pin below); everything else must match the playtest template key for key
    //   M194 / W57 LEAVER_XP_RECORD_ONLY_UNTIL: the Next Fest record-only leaver window (validate.js honors it on the demo
    //   and, since O777, the main channel) -- a strict ISO-8601 UTC instant, on the demo twin and validate.yml only (never
    //   the playtest twin: that channel ignores it). O777 LEAVER_LP_EASY / LEAVER_LP_EASY_UNTIL: the launch week's ranked
    //   leave fine, main channel only -> validate.yml only. O778 LEAVER_EASE: the leaves eased (the XP table + the ranked
    //   leave ladder), main channel only -> validate.yml only, and only as '1' when there (absent = off; test/leave-ladder.js [W]).
    const ISO = (v) => /^'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?Z'$/.test(v);
    const LEAVER_KNOBS = {
      LEAVER_XP_RECORD_ONLY_UNTIL: { files: ['demo.yml', 'validate.yml'], valid: ISO },
      LEAVER_LP_EASY: { files: ['validate.yml'], valid: (v) => /^'\d{1,4}'$/.test(v) && Number(v.slice(1, -1)) <= 100 },
      LEAVER_LP_EASY_UNTIL: { files: ['validate.yml'], valid: ISO },
      LEAVER_EASE: { files: ['validate.yml'], valid: (v) => v === "'1'" },
    };
    const DEMO_ONLY = Object.fromEntries(Object.entries(LEAVER_KNOBS).filter(([, d]) => d.files.indexOf('demo.yml') >= 0));
    const kPt = Object.keys(ePt).sort(), kDm = Object.keys(eDm).filter((k) => !(k in DEMO_ONLY)).sort();
    T('same env key set (demo-only knobs aside)', JSON.stringify(kPt) === JSON.stringify(kDm), 'pt=' + kPt.join(',') + ' dm=' + kDm.join(','));
    const vRun = (() => {   // the validate.js run step of validate.yml (its job has a gate step with its own env before it)
      const src = read('validate.yml'), at = src.indexOf('\n      - name: run\n'), end = src.indexOf('\n      - name: ', at + 1);
      const out = {};
      if (at >= 0) for (const line of src.slice(at, end < 0 ? src.length : end).split('\n')) { const m = line.match(/^          ([A-Z_]+):\s*(.*)$/); if (m) out[m[1]] = m[2].trim(); }
      return out;
    })();
    const ENV_OF = { 'demo.yml': eDm, 'validate.yml': vRun };
    for (const [k, d] of Object.entries(LEAVER_KNOBS)) {
      for (const f of d.files) if (k in ENV_OF[f]) T(f + ': leaver knob ' + k + ' well-formed (quoted)', d.valid(ENV_OF[f][k]), ENV_OF[f][k]);
      // a knob name as a whole word (LEAVER_LP_EASY is a prefix of LEAVER_LP_EASY_UNTIL)
      const re = new RegExp('\\b' + k + '\\b');
      const elsewhere = fs.readdirSync(WF).filter((f) => /\.ya?ml$/.test(f) && d.files.indexOf(f) < 0 && re.test(read(f)));
      T('leaver knob ' + k + ' on no other workflow (allowed: ' + d.files.join(', ') + ')', elsewhere.length === 0, elsewhere.join(','));
    }
    // O1152: the season switches with no code push (the rewards' switch, the opening hold, our own accounts left out) -- validate.yml
    //   only, each as a repository SECRET: a literal would need a push to flip, and a `${{ vars.X }}` makes the disaster-recovery
    //   layers refuse the whole run step (the client repo's infra/vault/cloud/run-env.js: no vars. / expressions, by design)
    for (const k of ['SEASON_GRANTS', 'SEASON_OPEN_HOLD', 'SEASON_GRANT_EXCLUDE', 'SEASON_DECAY', 'DECAY_MIN_GATE']) T('validate.yml: ' + k + ' is the secret', vRun[k] === '${{ secrets.' + k + ' }}', vRun[k]);
    T('validate.yml: no `${{ vars.X }}` in the run step (the disaster-recovery layers refuse it)', !Object.values(vRun).some((x) => /\$\{\{\s*vars\./.test(String(x))), JSON.stringify(vRun));
    for (const k of ['SEASON_GRANTS', 'SEASON_OPEN_HOLD', 'SEASON_GRANT_EXCLUDE', 'SEASON_DECAY', 'DECAY_MIN_GATE']) {
      const elsewhere = fs.readdirSync(WF).filter((f) => /\.ya?ml$/.test(f) && f !== 'validate.yml' && new RegExp('\\b' + k + '\\b').test(read(f)));
      T(k + ' on no other workflow (allowed: validate.yml)', elsewhere.length === 0, elsewhere.join(','));
    }
    // O1014 PASS_XP (the friend's pass): main channel only -> validate.yml only, and only as '1' there (absent = off; PASS_ON
    //   = !PT_MODE && PASS_XP === '1', so the twins could not turn it on anyway -- kept off them so nobody reads it as on)
    if ('PASS_XP' in vRun) T("validate.yml: PASS_XP well-formed ('1')", vRun.PASS_XP === "'1'", vRun.PASS_XP);
    {
      const elsewhere = fs.readdirSync(WF).filter((f) => /\.ya?ml$/.test(f) && f !== 'validate.yml' && /\bPASS_XP\b/.test(read(f)));
      T('PASS_XP on no other workflow (allowed: validate.yml)', elsewhere.length === 0, elsewhere.join(','));
    }
    // O1115 the event pass: main channel only -> validate.yml only; EVT_PASS only as '1' there (absent = off); its knobs, when
    //   present, are quoted literals -- the disaster-recovery layers replay this step's env and refuse a variable expression (the
    //   companion repo's test/vault-settle.js 3v reads this file): no ${{ vars.* }} here. EVT_OFF, the stop with no code push
    //   (FU6 2026-12-04), is the one exception: always there with the switch, and only as the repository SECRET (an unset secret
    //   is '' = on; the backup layers take an unset one as the default -- the companion's vault-settle 3k lists it optional)
    {
      const EVT = { EVT_PASS: (v) => v === "'1'", EVT_OFF: (v) => v === SECRET('EVT_OFF'), EVT_TUNE: (v) => /^'[a-z0-9=;:,. TZ-]{0,400}'$/.test(v), EVT_ROWS_PER_RUN: (v) => /^'\d{1,4}'$/.test(v) };
      for (const [k, valid] of Object.entries(EVT)) {
        if (k in vRun) T('validate.yml: ' + k + (k === 'EVT_OFF' ? ' the secret' : ' a quoted literal'), valid(vRun[k]), vRun[k]);
        const re = new RegExp('\\b' + k + '\\b');
        const elsewhere = fs.readdirSync(WF).filter((f) => /\.ya?ml$/.test(f) && f !== 'validate.yml' && re.test(read(f)));
        T(k + ' on no other workflow (allowed: validate.yml)', elsewhere.length === 0, elsewhere.join(','));
      }
      T('validate.yml: no expression in an event pass line but the EVT_OFF secret', !Object.keys(vRun).some((k) => /^EVT_/.test(k) && k !== 'EVT_OFF' && /\$\{\{/.test(vRun[k])));
      T('validate.yml: a knob only with the switch', Object.keys(EVT).filter((k) => k !== 'EVT_PASS').every((k) => !(k in vRun)) || 'EVT_PASS' in vRun);
      T('validate.yml: the switch never without its no-push stop (EVT_OFF, the secret)', !('EVT_PASS' in vRun) || vRun.EVT_OFF === SECRET('EVT_OFF'), vRun.EVT_OFF);
    }
    // O777: the launch week is one window -- the XP pin and the easy fine end at the same instant (both or neither)
    T('validate.yml: LEAVER_XP_RECORD_ONLY_UNTIL and LEAVER_LP_EASY_UNTIL name the same instant (both or neither)',
      vRun.LEAVER_XP_RECORD_ONLY_UNTIL === vRun.LEAVER_LP_EASY_UNTIL && (vRun.LEAVER_LP_EASY == null) === (vRun.LEAVER_LP_EASY_UNTIL == null),
      vRun.LEAVER_XP_RECORD_ONLY_UNTIL + ' / ' + vRun.LEAVER_LP_EASY_UNTIL + ' / ' + vRun.LEAVER_LP_EASY);
    T('APPID secrets: PLAYTEST_APPID / DEMO_APPID', ePt.APPID === SECRET('PLAYTEST_APPID') && eDm.APPID === SECRET('DEMO_APPID'));
    T('both PT_MODE=1 (restricted channel semantics)', ePt.PT_MODE === "'1'" && eDm.PT_MODE === "'1'");
    for (const k of kPt) {
      if (k === 'APPID') continue;
      if (/_FILE$/.test(k)) {
        T('state file ' + k + ' prefixed per channel', /^pt-/.test(ePt[k]) && /^demo-/.test(eDm[k]), ePt[k] + ' / ' + eDm[k]);
        T('state file ' + k + ' same stem', ePt[k].replace(/^pt-/, '') === eDm[k].replace(/^demo-/, ''));
      } else {
        T('env ' + k + ' identical across twins', ePt[k] === eDm[k], ePt[k] + ' / ' + eDm[k]);
      }
    }
    // every produced (persisted-class) state file is persisted; rating-side files are deliberately not.
    //   SC_STATE_FILE: a read-only consult here (seedcap.yml's twin jobs persisted it until they were retired on 2026-11-20;
    //   the file is frozen since, see 2a). SKILL_FILE / GROUPS_FILE: PT_MODE
    //   skips the rating update and group decay, so both stay empty -- verified, not trusted: test/channel-state-files.js
    //   runs the real reconcile under each twin's env and goes red the day a file a twin does not persist carries data.
    //   SN_STATE_FILE (O198 v1, knife 5.5b-1): the sanctions twin's file, a read-only consult of its event queue (sanctions.yml
    //   persists it), like SC_STATE_FILE.
    const NOT_PERSISTED = new Set(['SC_STATE_FILE', 'SN_STATE_FILE', 'SKILL_FILE', 'GROUPS_FILE']);
    // every state file validate.js writes (writeStateFile(<var>, ...)) is named by both twins: an unnamed one falls back
    //   to the main channel's file in the checkout (read as this channel's state, written over, never persisted) --
    //   unless its lane is hard-off under PT_MODE (pinned: the lane returns before it touches the file)
    const PT_OFF_LANES = {
      CAMPAIGN_ENDLESS_FILE: /const processCampaignEndless = async \(\) => \{\s*if \(PT_MODE\) return;/,   // Gold Rush: the campaign never ships on these channels
      RFDUO_FILE: /const processRfduo = async \(\) => \{\s*if \(PT_MODE\) return;/,   // couch classic duo ladder: main app only (companion knife D3)
      CLASSIC_FILE: /const processClassicOwners = async \(xpMap, writers\) => \{\s*if \(PT_MODE\) return;/,   // classic loyalty crate: main app only
      PASS_XP_FILE: /const PASS_ON = !PT_MODE && /,   // O1014 the friend's pass: main app only (every pass line is behind PASS_ON)
      EVENT_PASS_FILE: /const EVT_ON = process\.env\.PT_MODE !== '1' && /,   // O1115 the event pass: main app only (every event line is behind EVT_ON)
      GRANT_FLOOR_FILE: /function saveGrantFloor\(f\) \{\s*if \(PT_MODE\) return;/,   // O1152 H3 piece A: the grant floor (every grant lane is main app only)
      SEASON_STATE_FILE: /function saveSeasonState\(s\) \{\s*if \(PT_MODE\) return;/,   // O1152 H3 piece B: the season state (the pulse's season part is main app only)
      DECAY_STATE_FILE: /function saveDecayState\(s\) \{\s*if \(PT_MODE \|\| !APPLY_MMR\) return false;/,   // O1152 segment C: the decay (both its hooks return under PT_MODE too)
    };
    const vjs = fs.readFileSync(path.join(__dirname, '..', 'validate.js'), 'utf8');
    const written = [...new Set(Array.from(vjs.matchAll(/writeStateFile\(([A-Z0-9_]+_FILE),/g), m => m[1]))].sort();
    T('validate.js state writes found (' + written.length + ')', written.length >= 10, written.join(','));
    for (const k of written) {
      if (PT_OFF_LANES[k]) T('state file ' + k + ' not named by the twins: its lane is hard-off under PT_MODE', PT_OFF_LANES[k].test(vjs));
      else T('state file ' + k + ' (written by validate.js) named by both twins', k in ePt && k in eDm);
    }
    for (const k of Object.keys(PT_OFF_LANES)) T('PT-off lane ' + k + ' is still a validate.js state write (else drop the entry)', written.indexOf(k) >= 0);
    for (const [name, env, src] of [['playtest', ePt, pt], ['demo', eDm, dm]]) {
      const produced = Object.keys(env).filter(k => /_FILE$/.test(k) && !NOT_PERSISTED.has(k)).map(k => env[k]).sort();
      const persist = persisted(src, name).sort();
      T(name + ': persisted list == produced state files', JSON.stringify(produced) === JSON.stringify(persist), 'produced=' + produced.join(',') + ' persist=' + persist.join(','));
    }
  }
  T('demo.yml has its own concurrency group', /group: demo\n/.test(dm));
  T('demo.yml runs the playtest + channel test set', /for f in test\/playtest-\*\.js test\/channel-\*\.js/.test(dm));
}

// ---- 2a) seedcap: the playtest / demo twins retired 2026-11-20 ----
// The playtest app closed for good on 10-23, the demo app was disabled in Steamworks on 11-16 and both channel reconciles
//   are disabled on GitHub (M772 item 6): the twins only fetched the repo and committed pt- / demo-seedcap.json every
//   10 minutes. Pinned here: exactly one job is left, the main channel's, on the main app id, untagged, persisting only its
//   own state file. A twin coming back under any job name (or app id) fails this section and seedcap-audit [7].
console.log('-- seedcap: the main job only (twins retired) --');
{
  const sc = read('seedcap.yml');
  const at = sc.indexOf('\njobs:\n');
  const jobs = at < 0 ? [] : (sc.slice(at).match(/^  [a-z][a-z0-9-]*:[ \t]*$/gm) || []).map((s) => s.trim().slice(0, -1));
  T('seedcap.yml: exactly one job, seedcap (playtest / demo twins retired)', jobs.join() === 'seedcap', jobs.join());
  const e = jobEnv(sc, 'seedcap');
  T('seedcap.yml: the job runs on the main app id, no twin app id anywhere', !!e && e.APPID === SECRET('APPID') && !/secrets\.(PLAYTEST|DEMO)_APPID/.test(sc), e && e.APPID);
  T('seedcap.yml: SEEDCAP_CHANNEL ea, mail untagged (the twins tagged theirs [playtest] / [demo])', !!e && e.SEEDCAP_CHANNEL === 'ea' && !('FB_DIGEST_TAG' in e), e && e.SEEDCAP_CHANNEL);
  T('seedcap.yml: the job persists exactly its own state file', !!e && e.SC_STATE_FILE === 'seedcap.json' && JSON.stringify(persisted(sc, 'seedcap')) === '["seedcap.json"]', JSON.stringify(persisted(sc, 'seedcap')));
}

// ---- 2) feedback / sanctions twins (seedcap's: retired, 2a) ----
console.log('-- twin jobs in feedback / sanctions --');
for (const [file, tmpl, ptJob, dmJob] of [
  ['feedback.yml', 'feedback', 'playtest-feedback', 'demo-feedback'],
  ['sanctions.yml', 'sanctions', 'playtest-sanctions', 'demo-sanctions'],
]) {
  const src = read(file);
  const eT = jobEnv(src, tmpl), ePt = jobEnv(src, ptJob), eDm = jobEnv(src, dmJob);
  T(file + ': ' + ptJob + ' + ' + dmJob + ' present', !!ePt && !!eDm);
  if (!ePt || !eDm) continue;
  T(file + ': twins APPID = PLAYTEST_APPID / DEMO_APPID', ePt.APPID === SECRET('PLAYTEST_APPID') && eDm.APPID === SECRET('DEMO_APPID'));
  T(file + ': twins share the same env key set', JSON.stringify(Object.keys(ePt).sort()) === JSON.stringify(Object.keys(eDm).sort()));
  T(file + ': twin digest tags [playtest] / [demo]', ePt.FB_DIGEST_TAG === "'[playtest] '" && eDm.FB_DIGEST_TAG === "'[demo] '");
  for (const k of Object.keys(ePt)) {
    if (k === 'APPID' || k === 'FB_DIGEST_TAG') continue;
    if (k === 'SEEDCAP_CHANNEL') {   // versioned world cores: each twin names ITS channel (the window list it reads in live.json)
      T(file + ': SEEDCAP_CHANNEL names the twin\'s own channel', ePt[k] === 'playtest' && eDm[k] === 'demo', ePt[k] + ' / ' + eDm[k]);
      continue;
    }
    if (/_FILE$/.test(k)) {
      const okPrefix = (/^pt-|^feedback-playtest/.test(ePt[k])) && (/^demo-|^feedback-demo/.test(eDm[k]));
      T(file + ': ' + k + ' per-channel state file', okPrefix, ePt[k] + ' / ' + eDm[k]);
    } else {
      T(file + ': ' + k + ' identical across twins', ePt[k] === eDm[k]);
      // the twins must not gain a knob the template job lacks (and vice versa), except the channel-only ones
      if (eT && !(k in eT) && !['FB_DIGEST_TAG', 'SN_STATE_FILE', 'FB_STATE_FILE'].includes(k)) bad(file + ': twin env ' + k + ' missing from template job ' + tmpl);
    }
  }
  // platform bans never on the twins (double-ban guard)
  T(file + ': twins carry no BAN_APPIDS', !('BAN_APPIDS' in ePt) && !('BAN_APPIDS' in eDm));
  T(file + ': demo twin serialized after the playtest twin (needs)', new RegExp(dmJob + ':[\\s\\S]{0,200}needs: ' + ptJob).test(src) || new RegExp(dmJob + ':\\n\\s+needs: ' + ptJob).test(src));
  // each twin persists exactly its own state file
  const pPt = persisted(src, ptJob), pDm = persisted(src, dmJob);
  T(file + ': ' + ptJob + ' persists one pt/playtest file', pPt.length === 1 && /pt-|playtest/.test(pPt[0]), pPt.join(','));
  T(file + ': ' + dmJob + ' persists one demo file', pDm.length === 1 && /demo/.test(pDm[0]), pDm.join(','));
}

// ---- 2b) client knife 5.8a: the match signature switch on every reconcile job ----
console.log('-- match signature switch (MSIG_BOTS) --');
{
  // the env block of the step that runs validate.js (validate.yml's job has a gate step with its own env before it)
  const runEnv = (src) => {
    const at = src.indexOf('\n      - name: run\n');
    if (at < 0) return null;
    const end = src.indexOf('\n      - name: ', at + 1);
    const step = src.slice(at, end < 0 ? src.length : end);
    const out = {};
    for (const line of step.split('\n')) { const m = line.match(/^          ([A-Z_]+):\s*(.*)$/); if (m) out[m[1]] = m[2].trim(); }
    return out;
  };
  for (const f of ['validate.yml', 'playtest.yml', 'demo.yml']) {
    const e = runEnv(read(f));
    T(f + ': MSIG_BOTS armed (quoted 1) on the reconcile run step', !!e && e.MSIG_BOTS === "'1'", e && e.MSIG_BOTS);
    // client knife 5.8b: the two-voice lane ships in record mode (counted, nothing settled by it); enforce is a later remote switch
    T(f + ': MSIG_PAIR record on the reconcile run step', !!e && e.MSIG_PAIR === 'record', e && e.MSIG_PAIR);
  }
  // seedcap's enforce branch reads the same switch: record on every audit job (inert until enforce)
  const scSrc = read('seedcap.yml');
  const scRuns = (scSrc.match(/run: node seedcap\.js/g) || []).length, scPair = (scSrc.match(/^ {10}MSIG_PAIR: record\b/gm) || []).length;
  T('seedcap.yml: MSIG_PAIR record on every audit job (' + scPair + ' / ' + scRuns + ')', scRuns > 0 && scPair === scRuns);
  const vsrc = fs.readFileSync(path.join(__dirname, '..', 'validate.js'), 'utf8');
  T('validate.js arms the x1.0 credit only on the exact string 1, the pair lane only on record / enforce',
    /const MSIG = \{ BOTS: process\.env\.MSIG_BOTS === '1', PAIR: \(process\.env\.MSIG_PAIR === 'record' \|\| process\.env\.MSIG_PAIR === 'enforce'\) \? process\.env\.MSIG_PAIR : '' \};/.test(vsrc));
}

// ---- 3) schedule minutes: 5-minute-class workflows on distinct offsets ----
console.log('-- schedule offsets --');
{
  const offsets = {};
  for (const f of fs.readdirSync(WF).filter(x => /\.ya?ml$/.test(x))) {
    const m = read(f).match(/- cron:\s*'([^']+)'/);
    if (!m) continue;
    const mm = m[1].split(' ')[0];
    const five = mm.match(/^(\*|(\d+)-59)\/5$/);
    if (!five) continue;
    const off = five[2] == null ? 0 : (+five[2]) % 5;
    (offsets[off] = offsets[off] || []).push(f);
  }
  for (const [off, files] of Object.entries(offsets)) {
    T('5-minute schedule offset ' + off + ' used by exactly one workflow (' + files.join(',') + ')', files.length === 1);
  }
  T('demo.yml on its own offset (1-59/5)', /- cron: '1-59\/5 \* \* \* \*'/.test(read('demo.yml')));
}

// ---- 4) test steps must not leak fixture output into run annotations / step summary ----
// Fixture-driven tests deliberately trip the real ::warning:: emitters (forgery, seedcap over-cap,
// signals eviction, page-cap) and validate.js's summary writer. Every workflow's test step wraps
// its loop in ::stop-commands:: and drops GITHUB_STEP_SUMMARY, or a run page shows ~20 fixture
// "warnings" + a fake populated summary that bury any real production warning (2026-09-13).
console.log('-- test-step annotation hygiene --');
{
  // the suite runs either as the per-file loop or through tools/run-tests.js (O463: reconcile + nightly audit)
  const SUITE = '(?:for f in test\\/|node tools\\/run-tests\\.js )';
  for (const f of fs.readdirSync(WF).filter(x => /\.ya?ml$/.test(x))) {
    const src = read(f);
    // a test step may be the last step of its file (audit.yml)
    const m = src.match(/- name: test\n[\s\S]*?run: \|\n([\s\S]*?)(?=\n\s+- name: |\s*$)/);
    if (!m) continue;   // workflows without a test step (canary)
    const step = m[1];
    const loop = /for f in test\/[^\n]*; do echo "== \$f =="; node "\$f" \|\| exit 1; done/.test(step);
    const runner = /node tools\/run-tests\.js [^\n]*test\/[^\n]* \|\| exit 1/.test(step);
    T(f + ': test step runs the fixture suite (loop or tools/run-tests.js, red = exit 1)', loop || runner);
    T(f + ': unsets GITHUB_STEP_SUMMARY before the suite', new RegExp('unset GITHUB_STEP_SUMMARY[\\s\\S]*' + SUITE).test(step));
    T(f + ': ::stop-commands:: opened before the suite and resumed after', new RegExp('echo "::stop-commands::\\$t"[\\s\\S]*' + SUITE + '[\\s\\S]*echo "::\\$t::"').test(step));
  }
}

console.log(failN ? ('FAIL x' + failN) : 'ALL OK (channel-workflows)');
process.exit(failN ? 1 : 0);
