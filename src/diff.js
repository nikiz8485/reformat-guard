// Parse unified diff text (git format) and classify hunks as layout-only or real.

const HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

function unquote(p) {
  p = p.split('\t')[0];
  return p.startsWith('"') && p.endsWith('"') ? p.slice(1, -1) : p;
}

// Returns [{ path, hunks: [{ oldStart, oldLines, newStart, newLines, removed, added, layoutOnly }] }].
// New, deleted and binary files are skipped; files without hunks (pure renames) are omitted.
export function parseDiff(text) {
  const files = [];
  let f = null;
  let h = null;
  let rem = [];
  let add = [];
  const endHunk = () => {
    if (!h) return;
    h.removed = rem.length;
    h.added = add.length;
    h.layoutOnly = rem.join('').replace(/\s+/g, '') === add.join('').replace(/\s+/g, '');
    f.hunks.push(h);
    h = null;
  };
  const endFile = () => {
    endHunk();
    if (f && !f.skip && f.hunks.length) files.push({ path: f.path, hunks: f.hunks });
    f = null;
  };
  for (const raw of text.split('\n')) {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    if (line.startsWith('diff --git ')) {
      endFile();
      const m = / b\/(.*)$/.exec(line);
      f = { path: m ? unquote(m[1]) : '?', skip: false, hunks: [] };
      continue;
    }
    if (!f) continue;
    const m = !h || line.startsWith('@@') ? HUNK.exec(line) : null;
    if (m) {
      endHunk();
      rem = [];
      add = [];
      h = {
        oldStart: +m[1], oldLines: m[2] === undefined ? 1 : +m[2],
        newStart: +m[3], newLines: m[4] === undefined ? 1 : +m[4],
      };
    } else if (h) {
      if (line[0] === '-') rem.push(line.slice(1));
      else if (line[0] === '+') add.push(line.slice(1));
    } else if (/^(new file mode|deleted file mode|Binary files|GIT binary patch)/.test(line)) {
      f.skip = true;
    } else if (line.startsWith('rename to ')) {
      f.path = unquote(line.slice(10));
    } else if (line.startsWith('+++ ') || line.startsWith('--- ')) {
      if (line.slice(4).startsWith('/dev/null')) f.skip = true;
      else if (line.startsWith('+++ ')) f.path = unquote(line.slice(4)).replace(/^b\//, '');
    }
  }
  endFile();
  return files;
}

// New-side line range as text; for a pure deletion newStart is the line before the gap.
export function range(h) {
  return h.newLines <= 1 ? String(h.newStart) : `${h.newStart}-${h.newStart + h.newLines - 1}`;
}

// Layout-only hunks per file plus totals. `lines` counts removed + added lines of layout-only hunks.
export function summarize(files) {
  const out = { totalHunks: 0, layoutOnlyHunks: 0, layoutOnlyLines: 0, files: [] };
  for (const f of files) {
    out.totalHunks += f.hunks.length;
    const hunks = f.hunks.filter((h) => h.layoutOnly);
    if (!hunks.length) continue;
    out.layoutOnlyHunks += hunks.length;
    out.layoutOnlyLines += hunks.reduce((n, h) => n + h.removed + h.added, 0);
    out.files.push({ path: f.path, hunks: hunks.map((h) => ({ ...h, range: range(h) })) });
  }
  return out;
}
