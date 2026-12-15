import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BIN = fileURLToPath(new URL('../bin/reformat-guard.js', import.meta.url));
const git = (cwd, ...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd, encoding: 'utf8' });
const run = (cwd, args, input, env = {}) => spawnSync(process.execPath, [BIN, ...args], { cwd, input, encoding: 'utf8', env: { ...process.env, ...env } });
const dirs = [];
const tmp = () => { const d = realpathSync(mkdtempSync(join(tmpdir(), 'rg-'))); dirs.push(d); return d; };
test.after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

const ORIG = 'a\nb\nc\nd\ne\nf\ng\nh\n';
function repo() {
  const d = tmp();
  git(d, 'init', '-q', '-b', 'main');
  writeFileSync(join(d, 'f.txt'), ORIG);
  git(d, 'add', '.');
  git(d, 'commit', '-q', '-m', 'init');
  return d;
}
const reformat = (d) => writeFileSync(join(d, 'f.txt'), ORIG.replace('b\n', '  b\n'));
const real = (d) => writeFileSync(join(d, 'f.txt'), ORIG.replace('b\n', 'B\n'));
const payload = (d, tool = 'Edit') => JSON.stringify({ tool_name: tool, tool_input: { file_path: join(d, 'f.txt') }, cwd: d });

test('check exit codes 0/1/2 and --max', () => {
  const d = repo();
  assert.equal(run(d, ['check']).status, 0);
  reformat(d);
  const r = run(d, ['check']);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /1 layout-only hunk in 1 file \(2 lines\) of 1 changed hunk/);
  assert.equal(run(d, ['check', '--max', '1']).status, 0);
  assert.equal(run(d, ['check', '--', 'other']).status, 0);
  real(d);
  assert.equal(run(d, ['check']).status, 0);
  assert.equal(run(tmp(), ['check']).status, 2);
  assert.equal(run(d, ['check', 'nope']).status, 2);
  assert.equal(run(d, ['check', '--max', 'x']).status, 2);
});

test('--staged and base...HEAD', () => {
  const d = repo();
  reformat(d);
  git(d, 'add', '.');
  assert.equal(run(d, ['check', '--staged']).status, 1);
  git(d, 'commit', '-q', '-m', 'reformat');
  assert.equal(run(d, ['check']).status, 0);
  assert.equal(run(d, ['check', 'HEAD~1']).status, 1);
});

test('--json shape', () => {
  const d = repo();
  reformat(d);
  const j = JSON.parse(run(d, ['check', '--json']).stdout);
  assert.equal(j.ok, false);
  assert.equal(j.layoutOnlyHunks, 1);
  assert.equal(j.totalHunks, 1);
  assert.equal(j.files[0].path, 'f.txt');
  assert.equal(j.files[0].hunks[0].range, '2');
});

test('hook reports layout change for Edit and Write', () => {
  const d = repo();
  reformat(d);
  for (const tool of ['Edit', 'Write']) {
    const r = run(d, ['hook'], payload(d, tool));
    assert.equal(r.status, 0);
    const o = JSON.parse(r.stdout).hookSpecificOutput;
    assert.equal(o.hookEventName, 'PostToolUse');
    assert.match(o.additionalContext, /has 1 layout-only change\(s\) at lines 2 that only change/);
  }
});

test('hook silent cases', () => {
  const d = repo();
  real(d);
  assert.equal(run(d, ['hook'], payload(d)).stdout, '');
  reformat(d);
  assert.equal(run(d, ['hook'], payload(d), { REFORMAT_GUARD_HOOK: 'off' }).stdout, '');
  assert.equal(run(d, ['hook'], payload(d, 'Bash')).stdout, '');
  writeFileSync(join(d, 'new.txt'), 'x\n');
  const u = JSON.stringify({ tool_name: 'Write', tool_input: { file_path: join(d, 'new.txt') } });
  assert.deepEqual([run(d, ['hook'], u).status, run(d, ['hook'], u).stdout], [0, '']);
  const n = tmp();
  writeFileSync(join(n, 'f.txt'), 'x\n');
  assert.deepEqual([run(n, ['hook'], payload(n)).status, run(n, ['hook'], payload(n)).stdout], [0, '']);
  for (const bad of ['', 'not json', '{"tool_name":"Edit"}', 'null']) {
    const r = run(d, ['hook'], bad);
    assert.deepEqual([r.status, r.stdout], [0, '']);
  }
});

test('--version and --help', () => {
  assert.match(run('.', ['--version']).stdout, /^\d+\.\d+\.\d+\n$/);
  assert.equal(run('.', ['--help']).status, 0);
});
