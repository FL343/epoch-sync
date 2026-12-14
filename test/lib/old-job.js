'use strict';
// test/lib/old-job.js -- the reconcile job of an older commit, whole, for cup-rules' rollback drill ([9f] / [9i], O1242): validate.js,
//   every module it loads (require('./x'), transitively) and the files it reads beside the code (path.join(__dirname, ...): key
//   table, caps, the perks vendor copy, ...), as one JSON bundle { id, files: { path: text } }, gzipped and written as base64
//   lines (the push hook reads every tracked file as text: raw gzip bytes look like Chinese characters to it). The drill unpacks it
//   into a temp directory and runs that validate.js there, so the old job loads its own modules: a later change to a module of this
//   tree cannot turn the drill red. (Review of 2026-12-08, suggestion E: before, the fixture was validate.js alone, run next to this
//   tree's newer modules -- any later change to one of them could turn the pre-test red and hold up everyone's push until 2027-01-31.)
//   The state files it reads by environment (*_FILE) the stub points at a temp dir, as for the new job.
//
//   make:   node test/lib/old-job.js make <rev> [<out>]   -- in a checkout holding <rev>; out defaults to test/fixtures/cup-o1242-old-job.b64.txt
//           <rev> = the job before the push the drill is for: main right under the push; made again after every rebase. The same old
//           code gives the same bundle byte for byte, whatever commit carries it: id = a digest of the files, no commit id and no date
//           in it, the state files the workflows write back every run (tools/code-hash.js) left out (a tree prepared ahead of the push
//           can then be compared with the real one). Not "the commit before the first O1242 one": the cup-honor commit for lagging reads sits
//           between and goes out with the same push, for every week
//   unpack: require('./lib/old-job.js').unpack(<bundle>, <dir>) -> { id, files }
const fs = require('fs'), path = require('path'), cp = require('child_process'), zlib = require('zlib'), crypto = require('crypto');

const ROOT = path.join(__dirname, '..', '..');
const DEFAULT_OUT = path.join(ROOT, 'test', 'fixtures', 'cup-o1242-old-job.b64.txt');

function make(rev, out) {
  const git = (args) => cp.execFileSync('git', ['-C', ROOT].concat(args), { encoding: 'utf8', maxBuffer: 256 << 20 });
  const full = git(['rev-parse', '--verify', rev + '^{commit}']).trim();
  const tracked = git(['ls-tree', '-r', '--name-only', full]).split('\n').filter(Boolean);
  const state = new Set(require(path.join(ROOT, 'tools', 'code-hash.js')).stateFiles(ROOT));
  const has = new Set(tracked), files = {}, queue = ['validate.js'], beside = new Set();
  while (queue.length) {
    const f = queue.shift();
    if (files[f] != null) continue;
    if (!has.has(f)) throw new Error(f + ' (loaded by the job) is not in ' + full);
    const src = git(['show', full + ':' + f]);
    files[f] = src;
    for (const m of src.matchAll(/require\(\s*'\.\/([^']+)'\s*\)/g)) { let p = m[1]; if (!/\.(js|json)$/.test(p)) p += '.js'; queue.push(path.posix.normalize(path.posix.join(path.posix.dirname(f), p))); }
    for (const m of src.matchAll(/\.join\(\s*__dirname((?:\s*,\s*'[^']+')+)\s*\)/g)) beside.add(path.posix.join(path.posix.dirname(f), ...Array.from(m[1].matchAll(/'([^']+)'/g), (x) => x[1])));
  }
  for (const b of beside) for (const t of tracked) if ((t === b || t.startsWith(b + '/')) && files[t] == null && !state.has(t)) files[t] = git(['show', full + ':' + t]);
  for (const [f, text] of Object.entries(files)) if (text.includes('�') || text.includes('\u0000')) throw new Error(f + ' is not text: the bundle holds text only');
  const sorted = {}; for (const f of Object.keys(files).sort()) sorted[f] = files[f];
  const bundle = { id: crypto.createHash('sha256').update(JSON.stringify(sorted)).digest('hex').slice(0, 12), files: sorted };
  fs.writeFileSync(out || DEFAULT_OUT, zlib.gzipSync(Buffer.from(JSON.stringify(bundle)), { level: 9 }).toString('base64').replace(/.{1,120}/g, '$&\n'));
  return { rev: full, id: bundle.id, files: Object.keys(files), beside: [...beside].sort() };
}

function unpack(file, dir) {
  const bundle = JSON.parse(zlib.gunzipSync(Buffer.from(fs.readFileSync(file, 'latin1'), 'base64')).toString('utf8'));
  for (const [rel, text] of Object.entries(bundle.files)) {
    const p = path.join(dir, ...rel.split('/'));
    if (path.relative(dir, p).startsWith('..')) throw new Error('bundle path out of its directory: ' + rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, text);
  }
  return { id: bundle.id, files: Object.keys(bundle.files) };
}

module.exports = { make, unpack, DEFAULT_OUT };

if (require.main === module) {
  const [cmd, rev, out] = process.argv.slice(2);
  if (cmd !== 'make' || !rev) { console.error('usage: node test/lib/old-job.js make <rev> [<out>]'); process.exit(2); }
  const r = make(rev, out);
  const size = fs.statSync(out || DEFAULT_OUT).size;
  console.log('old job of ' + r.rev + ', id ' + r.id + ': ' + r.files.length + ' files (' + (size / 1024).toFixed(0) + ' KB of base64 text) -> ' + path.relative(ROOT, out || DEFAULT_OUT));
  console.log('  read beside the code: ' + r.beside.join(' '));
}
