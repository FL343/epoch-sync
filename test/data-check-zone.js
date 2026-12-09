'use strict';
// O1247 (2026-12-09, v7; coordinator 14:48 one): the same push gives the same tier and digest in any time zone of the
//   machine -- the job's, UTC. The cases that showed it: a revoke written as a bare number came in past the check (the
//   job reads 7 as midnight of 2001-07-01 and 1 as midnight of 2001-01-01, in the process's zone), and its way out writes
//   a time before it; on a UTC+8 machine that push had another effect line and digest than in UTC. Both entries -- the
//   command (--json, a child process) and the module (require + check, a child process) -- in UTC, Asia/Shanghai,
//   America/New_York, Atlantic/Azores (+0 in July, -1 in January: a zone that reads one day as UTC does) and the
//   machine's own zone (TZ unset), a summer case and a winter case: one tier, one digest, the UTC one. The module puts the
//   caller's zone back. Then the mutations: the layer taken out (the zones disagree), "in UTC already" judged by one July
//   reading (Atlantic/Azores in winter disagrees) and a TZ that cannot be set (the call refuses: exit 2, "could not
//   check", never an answer in another zone).
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const ROOT = path.join(__dirname, '..');
const TMPROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'data-check-zone-'));
if (!process.env.RULES_CFG_FILE) process.env.RULES_CFG_FILE = path.join(TMPROOT, 'no-rules-cfg.json');   // never the live numbers (test/no-live-cfg.js)
const S = require(path.join(__dirname, 'lib', 'data-check-paths.js'));
const RL = require(path.join(__dirname, 'root-listing.js'));
process.on('exit', () => { try { fs.rmSync(TMPROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch (e) { /* */ } });
let failN = 0;
const T = (label, cond, detail) => { if (cond) console.log('  ok    ' + label); else { failN++; console.log('  FAIL  ' + label + (detail ? ' -- ' + String(detail).slice(0, 1500) : '')); } };
const J = JSON.stringify, hx = (c) => c.repeat(64);
const K = S.kit(ROOT);

// a repo that carries the job's code (the command reads its readers out of --head's tree) and the data: good, then
//   for each case a revoke written as a bare number (past the check) and its way out
const W = fs.mkdtempSync(path.join(TMPROOT, 'w-'));
const env0 = Object.assign({}, process.env, { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@x', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@x' });
const git = (a) => cp.execFileSync('git', ['-C', W].concat(a), { env: env0, encoding: 'utf8', maxBuffer: 1 << 28 });
git(['init', '-q']); git(['config', 'core.autocrlf', 'false']);
const put = (files, msg) => { for (const [k, v] of Object.entries(files)) { const p = path.join(W, k); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, v); } git(['add', '-A']); git(['commit', '-q', '--allow-empty', '-m', msg]); return git(['rev-parse', 'HEAD']).trim(); };
const code = {};
for (const n of RL.rootEntries(ROOT)) if (n.endsWith('.js') && !RL.isScratch(n)) code[n] = fs.readFileSync(path.join(ROOT, n), 'utf8');
for (const n of fs.readdirSync(path.join(ROOT, 'tools'))) if (n.endsWith('.js') && !RL.isScratch(n)) code['tools/' + n] = fs.readFileSync(path.join(ROOT, 'tools', n), 'utf8');
const c0 = put(Object.assign({ 'attest-keys.json': J(K.table(), null, 2) + '\n', 'rules-cfg.json': J(K.rules(), null, 2) + '\n' }, code), 'code + good data');
const CASES = [['summer (a revoke written as 7)', '7', '2001-06-30T00:00:00.000Z'], ['winter (a revoke written as 1)', '1', '2000-12-31T00:00:00.000Z']].map(([name, bare, out]) => {
  git(['checkout', '-q', '--detach', c0]);
  const tb = K.table(); tb.keys['2026100101'].pubInfo[hx('a')].revokedAt = '__M__';
  const tx = K.table(); tx.keys['2026100101'].pubInfo[hx('a')].revokedAt = out;
  const c1 = put({ 'attest-keys.json': (J(tb, null, 2) + '\n').replace('"__M__"', bare) }, 'a revoke written as ' + bare + ', past the check');
  const c2 = put({ 'attest-keys.json': J(tx, null, 2) + '\n' }, 'its way out');
  return { name, bare, c1, c2 };
});

// the module entry, in a child: require the tool, check, and the reading of the bare number before and after the call
const CHILD = path.join(TMPROOT, 'child.js');
fs.writeFileSync(CHILD, [
  "'use strict';",
  'const [tool, root, base, head, now, bare] = process.argv.slice(2);',
  'const p = () => Date.parse(bare);',
  'const before = p();',
  'let r, thrown = null;',
  'try { r = require(tool).check({ root, base, head, now: Number(now) }); } catch (e) { thrown = String(e && e.message).split("\\n")[0]; }',
  'const after = p();',
  "console.log(JSON.stringify(thrown ? { thrown, before, after } : { tier: r.tier, errors: r.errors.length, needs: r.needs, before, after }));",
].join('\n'));
const ZONES = [['UTC', 'UTC'], ['Asia/Shanghai', 'Asia/Shanghai'], ['America/New_York', 'America/New_York'], ['Atlantic/Azores', 'Atlantic/Azores'], ['the machine\'s (TZ unset)', null]];
const envIn = (tz) => { const e = Object.assign({}, process.env); delete e.TZ; if (tz) e.TZ = tz; return e; };
function viaModule(tool, tz, c) {
  const r = cp.spawnSync(process.execPath, [CHILD, tool, W, c.c1, c.c2, String(S.NOW), c.bare], { env: envIn(tz), encoding: 'utf8', maxBuffer: 1 << 26 });
  try { return JSON.parse(r.stdout.trim().split('\n').pop()); } catch (e) { return { bad: (r.stdout + r.stderr).slice(-400) }; }
}
function viaCommand(tool, tz, c) {
  const r = cp.spawnSync(process.execPath, [tool, '--root', W, '--base', c.c1, '--head', c.c2, '--json'], { env: envIn(tz), encoding: 'utf8', maxBuffer: 1 << 26 });
  let j = null; try { j = JSON.parse(r.stdout); } catch (e) { /* */ }
  return { status: r.status, tier: j && j.tier, needs: j && j.needs, err: (r.stderr || '').trim().split('\n').pop() };
}
const TOOL = path.join(ROOT, 'tools', 'data-check.js');

for (const c of CASES) {
  console.log('-- ' + c.name + ': one tier, one digest in every zone --');
  const res = ZONES.map(([name, tz]) => ({ name, tz, mod: viaModule(TOOL, tz, c), cmd: viaCommand(TOOL, tz, c) }));
  const u = res[0];
  T(c.name + ': the zones read ' + c.bare + ' apart (Asia/Shanghai and America/New_York before the call' + (c.bare === '1' ? ', and Atlantic/Azores' : '') + ', against UTC) -- else this proves nothing',
    res[1].mod.before !== u.mod.before && res[2].mod.before !== u.mod.before && (c.bare !== '1' || res[3].mod.before !== u.mod.before), J(res.map((x) => [x.name, x.mod.before])));
  T(c.name + ', UTC, the module: a digest (the way out lands)', u.mod.tier === 'digest' && u.mod.errors === 1 && u.mod.needs.length === 1, J(u.mod));
  T(c.name + ', UTC, the command: a digest, the same as the module\'s', u.cmd.status === 1 && u.cmd.tier === 'digest' && J(u.cmd.needs) === J(u.mod.needs), J(u.cmd));
  for (const x of res.slice(1)) {
    T(c.name + ', ' + x.name + ', the module: the UTC tier and digest', x.mod.tier === u.mod.tier && J(x.mod.needs) === J(u.mod.needs), J(x.mod));
    T(c.name + ', ' + x.name + ', the command: the UTC tier and digest', x.cmd.tier === u.cmd.tier && J(x.cmd.needs) === J(u.cmd.needs), J(x.cmd));
  }
  T(c.name + ': the module puts the caller\'s zone back (the reading of ' + c.bare + ' after the call is the one before, in every zone)', res.every((x) => x.mod.after === x.mod.before), J(res.map((x) => [x.name, x.mod.before, x.mod.after])));
}

console.log('-- mutations --');
{
  const src = fs.readFileSync(TOOL, 'utf8');
  const mdir = fs.mkdtempSync(path.join(TMPROOT, 'mut-'));
  const mut = (n, from, to) => { const f = path.join(mdir, 'tools', 'm' + n + '.js'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, src.split(from).join(to)); return { f, found: src.split(from).length === 2 }; };
  const [summer, winter] = CASES;
  // 1. the layer taken out: every entry reads in the process's zone
  const m1 = mut(1, 'function utc(fn) {\n  return function utcCall(', 'function utc(fn) { return fn;\n  return function utcCall(');
  const a = [viaModule(m1.f, 'UTC', summer), viaModule(m1.f, 'Asia/Shanghai', summer)], b = [viaCommand(m1.f, 'UTC', summer), viaCommand(m1.f, 'Asia/Shanghai', summer)];
  T('mutation "the UTC layer taken out" -> the module and the command each give another digest in Asia/Shanghai than in UTC (this test is red)',
    m1.found && a[0].tier === 'digest' && J(a[0].needs) !== J(a[1].needs) && J(b[0].needs) !== J(b[1].needs), J({ found: m1.found, mod: a.map((x) => x.needs), cmd: b.map((x) => x.needs) }));
  // 2. "in UTC already" judged by one July reading: Atlantic/Azores reads July as UTC, January not
  const m3 = mut(3, "    if (process.env.TZ === 'UTC' && readsUtc()) return fn.apply(this, args);", "    if (Date.parse('2001-07-01T00:00:00') === Date.UTC(2001, 6, 1)) return fn.apply(this, args);");
  const w = [viaModule(m3.f, 'UTC', winter), viaModule(m3.f, 'Atlantic/Azores', winter)], wc = [viaCommand(m3.f, 'UTC', winter), viaCommand(m3.f, 'Atlantic/Azores', winter)];
  T('mutation "in UTC already = one July reading" -> in Atlantic/Azores the winter case gives another digest than in UTC (module and command)',
    m3.found && w[0].tier === 'digest' && J(w[0].needs) !== J(w[1].needs) && J(wc[0].needs) !== J(wc[1].needs), J({ found: m3.found, mod: w.map((x) => x.needs), cmd: wc.map((x) => x.needs) }));
  // 3. a TZ that cannot be set: the call refuses
  const m2 = mut(2, "    process.env.TZ = 'UTC';\n", '    void 0;\n');
  const c = viaModule(m2.f, 'Asia/Shanghai', summer), d = viaCommand(m2.f, 'Asia/Shanghai', summer), e = viaModule(m2.f, 'UTC', summer);
  T('a TZ that cannot be set (mutated: setting it changes nothing) -> the module throws, the command exits 2 "could not check"; with TZ=UTC already, it answers',
    m2.found && /could not read times in UTC/.test(c.thrown || '') && d.status === 2 && /could not check -- could not read times in UTC/.test(d.err) && e.tier === 'digest',
    J({ found: m2.found, mod: c, cmd: d, utc: e.tier }));
  fs.rmSync(mdir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
console.log(failN ? '\n=== FAIL -- ' + failN + ' fail (data-check-zone) ===' : '\n=== PASS -- 0 fail (data-check-zone) ===');
process.exit(failN ? 1 : 0);
