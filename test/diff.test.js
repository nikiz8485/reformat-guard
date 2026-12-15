import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDiff, summarize } from '../src/diff.js';

const hdr = (p) => `diff --git a/${p} b/${p}\nindex 111..222 100644\n--- a/${p}\n+++ b/${p}\n`;
const kinds = (d) => parseDiff(d).flatMap((f) => f.hunks.map((h) => h.layoutOnly));

test('indent change is layout-only', () => {
  assert.deepEqual(kinds(hdr('a.js') + '@@ -2 +2 @@\n-foo();\n+  foo();\n'), [true]);
});
test('re-wrap 1 to 3 lines is layout-only', () => {
  const d = hdr('a.js') + '@@ -5 +5,3 @@\n-call(a, b, c);\n+call(\n+  a, b, c\n+);\n';
  const [f] = parseDiff(d);
  assert.equal(f.hunks[0].newLines, 3);
  assert.equal(f.hunks[0].layoutOnly, true);
});
test('trailing spaces and blank lines are layout-only', () => {
  assert.deepEqual(kinds(hdr('a.js') + '@@ -1 +1 @@\n-x = 1\n+x = 1   \n@@ -4,0 +5,2 @@\n+\n+\n@@ -9,2 +9,0 @@\n-\n-\n'), [true, true, true]);
});
test('real change and mixed hunk are real', () => {
  assert.deepEqual(kinds(hdr('a.js') + '@@ -1 +1 @@\n-x = 1\n+x = 2\n@@ -3,2 +3,2 @@\n-a  = 1\n-b\n+a = 1\n+c\n'), [false, false]);
});
test('new, deleted, binary files are skipped; pure rename has no hunks', () => {
  const d = 'diff --git a/n b/n\nnew file mode 100644\n--- /dev/null\n+++ b/n\n@@ -0,0 +1 @@\n+x\n' +
    'diff --git a/d b/d\ndeleted file mode 100644\n--- a/d\n+++ /dev/null\n@@ -1 +0,0 @@\n-x\n' +
    'diff --git a/i.png b/i.png\nindex 1..2 100644\nBinary files a/i.png and b/i.png differ\n' +
    'diff --git a/o b/p\nsimilarity index 100%\nrename from o\nrename to p\n';
  assert.deepEqual(parseDiff(d), []);
});
test('renamed file with changes uses new path', () => {
  const d = 'diff --git a/o.js b/p.js\nsimilarity index 80%\nrename from o.js\nrename to p.js\nindex 1..2 100644\n--- a/o.js\n+++ b/p.js\n@@ -1 +1 @@\n-a\n+ a\n';
  assert.equal(parseDiff(d)[0].path, 'p.js');
});
test('CRLF diff and no-newline marker', () => {
  const d = (hdr('a.js') + '@@ -1 +1 @@\n-a\n\\ No newline at end of file\n+a\n').replace(/\n/g, '\r\n');
  assert.deepEqual(kinds(d), [true]);
});
test('multiple files and summary', () => {
  const d = hdr('a.js') + '@@ -1 +1 @@\n-a\n+ a\n@@ -5 +5 @@\n-b\n+c\n' + hdr('b.js') + '@@ -1 +1 @@\n-a\n+a \n';
  const s = summarize(parseDiff(d));
  assert.equal(s.totalHunks, 3);
  assert.equal(s.layoutOnlyHunks, 2);
  assert.equal(s.layoutOnlyLines, 4);
  assert.deepEqual(s.files.map((f) => f.path), ['a.js', 'b.js']);
});
