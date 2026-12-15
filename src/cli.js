import { readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { gitDiff } from './git.js';
import { parseDiff, summarize, range } from './diff.js';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

const HELP = `reformat-guard ${pkg.version}
Report diff hunks that only change whitespace or line breaks.

Usage:
  reformat-guard check [<base>] [--staged] [--max <n>] [--json] [-- <paths>]
  reformat-guard hook            Claude Code PostToolUse hook (reads JSON on stdin)
  reformat-guard --help | --version

check compares the working tree to HEAD; --staged compares the index to HEAD;
<base> compares <base>...HEAD. Exit 1 if layout-only hunks exceed --max (default 0),
2 on usage or git errors.
`;

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

function parseCheckArgs(args) {
  const o = { base: null, staged: false, max: 0, json: false, paths: [] };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--') { o.paths = args.slice(i + 1); break; }
    if (a === '--staged') o.staged = true;
    else if (a === '--json') o.json = true;
    else if (a === '--max' || a.startsWith('--max=')) {
      const v = a === '--max' ? args[++i] : a.slice(6);
      if (!/^\d+$/.test(v ?? '')) throw new Error('--max needs a non-negative integer');
      o.max = Number(v);
    } else if (a.startsWith('-')) throw new Error(`unknown option ${a}`);
    else if (o.base === null) o.base = a;
    else throw new Error(`unexpected argument ${a}`);
  }
  if (o.base && o.staged) throw new Error('<base> and --staged cannot be combined');
  return o;
}

function check(args) {
  let o;
  try { o = parseCheckArgs(args); } catch (e) {
    process.stderr.write(`reformat-guard: ${e.message}\n`);
    return 2;
  }
  const extra = o.base ? [`${o.base}...HEAD`] : o.staged ? ['--cached', 'HEAD'] : ['HEAD'];
  const r = gitDiff(extra, o.paths, process.cwd());
  if (!r.ok) {
    process.stderr.write(`reformat-guard: git failed: ${r.err}\n`);
    return 2;
  }
  const s = summarize(parseDiff(r.out));
  const ok = s.layoutOnlyHunks <= o.max;
  if (o.json) {
    process.stdout.write(JSON.stringify({ ok, max: o.max, ...s }, null, 2) + '\n');
  } else {
    for (const f of s.files) {
      process.stdout.write(`${f.path}\n`);
      for (const h of f.hunks) process.stdout.write(`  layout-only: lines ${h.range}\n`);
    }
    process.stdout.write(
      `${plural(s.layoutOnlyHunks, 'layout-only hunk')} in ${plural(s.files.length, 'file')} ` +
      `(${plural(s.layoutOnlyLines, 'line')}) of ${plural(s.totalHunks, 'changed hunk')}\n`);
  }
  return ok ? 0 : 1;
}

// Returns the hook's stdout text ('' = silent). Never throws.
export function hookOutput(stdin, env = process.env) {
  try {
    if (env.REFORMAT_GUARD_HOOK === 'off') return '';
    const input = JSON.parse(stdin);
    const file = input?.tool_input?.file_path;
    if (!['Edit', 'MultiEdit', 'Write'].includes(input?.tool_name) || typeof file !== 'string' || !file) return '';
    const r = gitDiff(['HEAD'], [file], dirname(file), 3000);
    if (!r.ok) return '';
    const hunks = parseDiff(r.out).flatMap((f) => f.hunks).filter((h) => h.layoutOnly);
    if (!hunks.length) return '';
    const shown = hunks.slice(0, 5).map(range);
    const more = hunks.length > 5 ? ` (and ${hunks.length - 5} more)` : '';
    const msg = `reformat-guard: ${file} has ${hunks.length} layout-only change(s) at lines ${shown.join(', ')}${more} ` +
      'that only change whitespace/line breaks. If you did not mean to reformat these, restore them.';
    return JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: msg } });
  } catch {
    return '';
  }
}

export function main(argv) {
  const [cmd, ...rest] = argv;
  if (cmd === '--version' || cmd === '-v') { process.stdout.write(pkg.version + '\n'); return 0; }
  if (!cmd || cmd === '--help' || cmd === '-h') { process.stdout.write(HELP); return cmd ? 0 : 2; }
  if (cmd === 'check') return check(rest);
  if (cmd === 'hook') {
    try {
      let stdin = '';
      try { stdin = readFileSync(0, 'utf8'); } catch { /* no stdin */ }
      const out = hookOutput(stdin);
      if (out) process.stdout.write(out + '\n');
    } catch { /* never fail the hook */ }
    return 0;
  }
  process.stderr.write(`reformat-guard: unknown command ${cmd}\n${HELP}`);
  return 2;
}
