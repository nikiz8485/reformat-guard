import { spawnSync } from 'node:child_process';

const BASE = ['-c', 'core.quotepath=off', 'diff', '-U0', '--no-color', '--no-ext-diff', '--no-textconv'];

// Runs `git diff` with an argument array (no shell). Returns { ok, out, err }.
export function gitDiff(extra, paths, cwd, timeout = 60000) {
  const args = [...BASE, ...extra, ...(paths.length ? ['--', ...paths] : [])];
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', timeout, maxBuffer: 256 * 1024 * 1024 });
  if (r.error || r.status !== 0) return { ok: false, out: '', err: (r.error?.message || r.stderr || '').trim() };
  return { ok: true, out: r.stdout, err: '' };
}
