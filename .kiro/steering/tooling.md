---
inclusion: always
---

# Tooling: avoid wasted tool calls

These rules come from a session that wasted about a third of its tool calls. Follow them in this repo.

## Editing files

- The repo uses LF line endings everywhere (`.gitattributes`: `* text=auto eol=lf`). Write new files with LF.
- Use `str_replace` for targeted edits and `fs_write` for whole files. Avoid PowerShell `.Replace()` chains for multi-line edits. When one is needed, check that every search string is present first (throw if not), so a partial edit can't pass silently.
- If a scripted replacement matches nothing, check `git ls-files --eol <file>` before trying again. Don't retry variations blindly.
- Never split text with `.Split("`r`n")`. Windows PowerShell 5.1 splits on each character and inserts blank lines. Use `-split "\r?\n"`.
- Don't run `node -e` with JS template literals, backticks or nested quotes from PowerShell, because the quoting breaks. Write the code with `fs_write` instead.
- Don't name PowerShell helpers after built-in aliases (`R`, `h`, `r`, `gc`, `sc`, `ls`, `cd`, `ni`, ...). Use Verb-Noun names such as `Replace-Text`.
- `$Matches` is overwritten by every `-match`. Copy the value you need to a variable before the next `-match`.
- Before adding a top-level name to a module, search for it first: `Select-String src\<file>.js -Pattern '\bname\b'`. Duplicate declarations fail only at test time.
- When a `str_replace` ends inside a block, re-read the lines around it afterwards. A replacement that repeats the following line leaves a duplicate.

## Reading code

- For a large file, list its structure first (`Select-String <file> -Pattern '^export function|^function|^const'`). Then read only the ranges you need with offset/limit.
- `where-to-edit.md` maps features to files. Start there instead of reading every module.

## Testing

- Test summary: `npm test 2>&1 | Select-Object -Last 8`. Failures: `npm test 2>&1 | Select-String -Pattern '^not ok|✖|AssertionError|expected|actual'`.
- UI wiring: `node --test test/ui.test.js` runs `index.html` + `src/main.js` in jsdom (a dev dependency). Extend that file for panel changes. Don't write ad hoc smoke scripts or install packages elsewhere.
- Saved-scenario fixtures must include every field their schema's validator requires (e.g. all `PENSION_ACCOUNT_IDS` in `rawValues`). An invalid fixture is silently ignored on load, and the form falls back to its defaults.
- In UI tests, select controls by id or a specific class (`.btn-add`, `.btn-del`, `.btn-optimise`), not "first button".

## Git and shell

- Each command runs in a new shell. Put the PATH refresh line from the global rules at the start of every command that uses `git` or `aws`.
- Commit, push and check the result in one call: `git add -A; git commit -q -m ...; git push -q origin master; git log --oneline -1`.

## Design choices that cost a lot

- Before changing the persisted scenario shape, check whether the value can be derived at render time instead. If both are viable, tell the user the trade-off in one line before building. A schema change means a new migration step, a validator and storage tests.
