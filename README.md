# reformat-guard

Reports diff hunks that only change whitespace or line breaks. Use it as a CI check or as a Claude Code hook. Node >= 20, no dependencies, needs the `git` binary.

## Problem

Coding agents (and humans) often reformat lines they did not need to touch: re-indent, re-wrap, trailing whitespace, blank lines. That bloats diffs, slows review, causes merge conflicts, and costs tokens when an agent later reads the diff. `git diff -w` can hide whitespace, but nothing reports which hunks are layout-only so CI or the agent can act on them.

## Install

```sh
npx -y github:nikiz8485/reformat-guard#v0.1.1 --help          # CLI, no install
```

As a Claude Code plugin (adds a PostToolUse hook for Edit, MultiEdit and Write):

```
/plugin marketplace add nikiz8485/reformat-guard
/plugin install reformat-guard@reformat-guard
```

## Usage

```
reformat-guard check [<base>] [--staged] [--max <n>] [--json] [-- <paths>]
reformat-guard hook
reformat-guard --help | --version
```

- `check` compares the working tree to `HEAD`. `--staged` compares the index to `HEAD`. `<base>` compares `<base>...HEAD` (merge base, for PRs, e.g. `origin/main`).
- Exit code 0 if layout-only hunks <= `--max` (default 0), 1 if more, 2 on usage or git errors (not a repo, bad base).
- The summary counts lines as removed + added lines of the layout-only hunks.
- `hook` reads Claude Code hook JSON on stdin and prints a `PostToolUse` `additionalContext` message if the edited file has layout-only hunks against `HEAD`. It never fails: any error is silent with exit 0. Set `REFORMAT_GUARD_HOOK=off` to disable it.

## Example output

A repo where one line was re-indented, one statement was re-wrapped with added parentheses, and one function was really added:

```
$ reformat-guard check
src/app.js
  layout-only: lines 4
1 layout-only hunk in 1 file (2 lines) of 3 changed hunks
$ echo $?
1
```

The re-wrap added parentheses, so that hunk counts as real. `--json` (abridged to the layout-only entry):

```json
{
  "ok": false,
  "max": 0,
  "totalHunks": 3,
  "layoutOnlyHunks": 1,
  "layoutOnlyLines": 2,
  "files": [
    {
      "path": "src/app.js",
      "hunks": [
        { "oldStart": 4, "oldLines": 1, "newStart": 4, "newLines": 1,
          "removed": 1, "added": 1, "layoutOnly": true, "range": "4" }
      ]
    }
  ]
}
```

Hook, given `{"tool_name":"Edit","tool_input":{"file_path":"/path/to/repo/src/app.js"}}` on stdin:

```json
{"hookSpecificOutput":{"hookEventName":"PostToolUse","additionalContext":"reformat-guard: /path/to/repo/src/app.js has 1 layout-only change(s) at lines 4 that only change whitespace/line breaks. If you did not mean to reformat these, restore them."}}
```

At most 5 line ranges are listed.

## How classification works

The tool runs `git diff -U0 --no-color --no-ext-diff` and parses the unified diff. For each hunk it deletes all whitespace from the removed lines and from the added lines. If the two results are equal, the hunk is layout-only; otherwise it is real. This covers re-indenting, re-wrapping a statement across different lines, trailing spaces, and added or removed blank lines. New, deleted and binary files are skipped (never layout-only). Renames are followed; a pure rename has no hunks.

## CI example

See `examples/github-actions.yml`:

```yaml
on: pull_request
jobs:
  reformat-guard:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npx -y github:nikiz8485/reformat-guard#v0.1.1 check origin/${{ github.base_ref }}
```

`fetch-depth: 0` is needed so the merge base exists.

## Limits

- Whitespace only. Quote-style changes, trailing commas, added parentheses and reordered imports count as real.
- With `-U0`, a hunk that mixes a real change and a reformat on adjacent lines is one hunk and counts as real.
- It cannot tell an accidental reformat from an intended one. A deliberate formatter run (Prettier, Black) shows up too; commit it separately or raise `--max` for that change.
- The hook diffs the file against `HEAD`, so layout-only hunks that were already in the working tree before the agent's edit are reported too.
- The hook is silent for untracked files and files outside a git repository.
- It is not a formatter and does not change files.
- Needs the `git` binary on `PATH`.

## License

MIT
