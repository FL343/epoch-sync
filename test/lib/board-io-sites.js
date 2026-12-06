'use strict';
// test/lib/board-io-sites.js -- O1224 (2026-12-06): every place the reconcile repo reads, writes or deletes a leaderboard row, named
// by a signature that survives line moves and unrelated edits: file | kind | enclosing function | what the call names (the label of
// a read, the board id expression of a write / delete). test/board-io-registry.js checks every signature against the registry
// (test/fixtures/board-io.json). Not a test file itself (run-tests takes test/*.js only).
const fs = require('fs'), path = require('path'), cp = require('child_process');
const ROOT = path.join(__dirname, '..', '..');
const KINDS = [['readBoardAll(', 'read'], ['readUserEntry(', 'read1'], ['SetLeaderboardScore', 'set'], ['DeleteLeaderboardScore', 'delete'], ['GetLeaderboardEntries', 'get']];
// the files: every tracked .js outside test/ (a new lane with its own read / write helpers is covered without a list to keep)
function repoFiles(root) {
  let out;
  try { out = cp.execFileSync('git', ['-C', root || ROOT, 'ls-files', '*.js'], { encoding: 'utf8' }).split('\n'); }
  catch (e) { out = fs.readdirSync(root || ROOT).filter((f) => f.endsWith('.js')).concat(fs.existsSync(path.join(root || ROOT, 'tools')) ? fs.readdirSync(path.join(root || ROOT, 'tools')).filter((f) => f.endsWith('.js')).map((f) => 'tools/' + f) : []); }
  return out.map((f) => f.trim()).filter((f) => f && !/^test\//.test(f) && !/^\.mutant-/.test(path.basename(f)) && !/node_modules/.test(f));
}
// a line without its comment (a whole-line comment, or one that starts with ' // ' after code; URLs keep their '//')
const codeOf = (line) => (/^\s*\/\//.test(line) ? '' : line.replace(/\s\/\/\s.*$/, ''));
const indentOf = (line) => (/^\s*/.exec(line) || [''])[0].length;
const DECL = /^\s*(?:(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>|(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(|([A-Za-z_$][\w$]*)\s*:\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*=>))/;
// a line's code with its strings, template literals, regex literals and comments blanked (for counting braces)
function bare(line) {
  let s = codeOf(line);
  s = s.replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g, '""');
  s = s.replace(/(^|[=(,:;!&|?{}[\s])\/(?![/*])(?:[^/\\\n[]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/[a-z]*/g, '$1""');
  return s;
}
// per line, the braces of code it opens minus those it closes: one pass over the whole text that skips strings, template literals
//   (they span lines), comments and regex literals (a '/' after an operator or a keyword starts one; after a name, a number or a
//   closing bracket it divides)
function braceDeltas(text) {
  const per = new Array(text.split('\n').length).fill(0);
  let i = 0, line = 0, prev = '';
  const KW = /(?:^|[^\w$])(?:return|typeof|instanceof|in|of|case|do|else|void|delete|throw|new|yield|await)$/;
  while (i < text.length) {
    const c = text[i];
    if (c === '\n') { line++; i++; continue; }
    if (c === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i++; continue; }
    if (c === '/' && text[i + 1] === '*') { i += 2; while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) { if (text[i] === '\n') line++; i++; } i += 2; continue; }
    if (c === "'" || c === '"' || c === '`') {
      const q = c; i++;
      while (i < text.length && text[i] !== q) { if (text[i] === '\\') i++; else if (text[i] === '\n') line++; i++; }
      i++; prev = 'x'; continue;
    }
    if (c === '/' && (prev === '' || /[=(,:;!&|?{}[+\-*%<>~^]/.test(prev) || KW.test(text.slice(Math.max(0, i - 12), i).trimEnd()))) {
      i++; let cls = false;
      while (i < text.length && text[i] !== '\n' && (cls || text[i] !== '/')) { if (text[i] === '\\') i++; else if (text[i] === '[') cls = true; else if (text[i] === ']') cls = false; i++; }
      i++; while (/[a-z]/.test(text[i] || '')) i++;
      prev = 'x'; continue;
    }
    if (c === '{') per[line]++; else if (c === '}') per[line]--;
    if (!/\s/.test(c)) prev = c;
    i++;
  }
  return per;
}
// per line, the named function it sits in: a scan from the top of the file keeping the stack of blocks a named declaration opened
//   (brace depth after its line, its name), popped when the depth falls back below it
function scopes(L) {
  const out = new Array(L.length), stack = [], delta = braceDeltas(L.join('\n'));
  let depth = 0;
  for (let i = 0; i < L.length; i++) {
    out[i] = stack.length ? stack[stack.length - 1].name : 'top';
    const open = Math.max(0, delta[i]), close = Math.max(0, -delta[i]);
    const m = DECL.exec(L[i]);
    const before = depth;
    depth += open - close;
    while (stack.length && depth < stack[stack.length - 1].depth) stack.pop();
    if (m && depth > before) stack.push({ depth, name: m[1] || m[2] || m[3] });
  }
  out.depthAtEnd = depth;   // 0 when the scan read the file's braces right (checked by test/board-io-registry.js)
  return out;
}
// the nearest named function the line sits in (a declaration above it, less indented); 'top' when none (kept for reference)
function enclosing(L, i) {
  const ind = indentOf(L[i]);
  for (let j = i - 1; j >= 0; j--) {
    const l = L[j];
    if (!l.trim() || indentOf(l) >= ind) continue;
    const m = DECL.exec(l);
    if (!m) continue;
    // a declaration that opens a block it does not close on the same line (a one-line helper beside the site is not around it)
    const c = codeOf(l).replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g, '');
    if ((c.match(/\{/g) || []).length > (c.match(/\}/g) || []).length) return m[1] || m[2] || m[3];
  }
  return 'top';
}
// what the call names: a read's label (its second argument; readUserEntry: third), a write's / delete's leaderboardid expression
function target(code, kind) {
  const norm = (s) => String(s || '').trim().replace(/\s+/g, ' ');
  let m;
  if (kind === 'read') { m = /readBoardAll\(\s*[^,]+,\s*((?:'[^']*'|[^,)'])+)/.exec(code); return m ? norm(m[1]) : '?'; }
  if (kind === 'read1') { m = /readUserEntry\(\s*[^,]+,\s*[^,]+,\s*((?:'[^']*'|[^,)'])+)/.exec(code); return m ? norm(m[1]) : '?'; }
  if (kind === 'set' || kind === 'delete') { m = /leaderboardid:\s*([^,}]+)/.exec(code); return m ? norm(m[1]) : '?'; }
  return '-';
}
// every site: { file, line, kind, fn, target, sig, text }; override = { file: text } read instead of the file (the tests' mutants)
function sites(root, override) {
  const out = [];
  const files = repoFiles(root).concat(Object.keys(override || {}).filter((f) => repoFiles(root).indexOf(f) < 0));
  for (const f of files) {
    let src;
    if (override && override[f] != null) src = override[f];
    else try { src = fs.readFileSync(path.join(root || ROOT, f), 'utf8'); } catch (e) { continue; }
    const L = src.split('\n'), sc = scopes(L);
    if (sc.depthAtEnd !== 0) out.push({ file: f, line: 0, kind: 'scan', fn: '-', target: '-', sig: f + ' | scan | brace depth ' + sc.depthAtEnd + ' at the end of the file', text: 'the scope scan lost its way (a brace inside a string / regex it did not blank?): signatures after it would be wrong' });
    L.forEach((line, i) => {
      const code = codeOf(line);
      if (!code) return;
      for (const [tok, kind] of KINDS) {
        if (code.indexOf(tok) < 0) continue;
        if (kind === 'read' && /^\s*(?:async\s+)?function\s+readBoardAll\b/.test(code)) { out.push(mk(f, i, 'def', 'readBoardAll', '-', line)); continue; }
        if (kind === 'read1' && /^\s*(?:async\s+)?function\s+readUserEntry\b/.test(code)) { out.push(mk(f, i, 'def', 'readUserEntry', '-', line)); continue; }
        out.push(mk(f, i, kind, sc[i], target(code, kind), line));
      }
    });
  }
  return out;
}
function mk(file, i, kind, fn, tgt, line) {
  return { file, line: i + 1, kind, fn, target: tgt, sig: [file, kind, fn, tgt].join(' | '), text: line.trim().slice(0, 160) };
}
module.exports = { sites, repoFiles, enclosing, target, codeOf, KINDS, ROOT };
