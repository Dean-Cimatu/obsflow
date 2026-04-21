# Changelog

All notable changes to ObsFlow are documented here.
Versions follow [Semantic Versioning](https://semver.org/).

---

## [1.0.0] — 2026-04-21

First public release. Packages all six prior development stages into a stable,
published npm CLI.

### Added
- `README.md` with hero section, command reference, and blank-notebook thesis
- `CHANGELOG.md` (this file)
- Self-update check on `obs init`, `obs config show`, and `obs index stats`
  — fetches latest npm version in the background, caches for 24 h, prints a
  one-line hint if a newer version is available
- GitHub Actions release workflow (`.github/workflows/release.yml`):
  push a `v*.*.*` tag → tests run → `npm publish` with provenance
- `package.json`: `files` field, keywords, homepage, repository, `engines`
  node ≥ 18, version bumped to 1.0.0

### Changed
- Package name confirmed as `obsflow` (available on npm)

---

## [0.6.0] — 2026-04-21  _(stage-6)_

Bulk vault operations and audit tooling.

### Added
- `obs rename <old> <new>` — rename a note and rewrite every `[[wikilink]]`
  across the vault; respects code fences; optional `--aliases` flag updates
  frontmatter alias lists
- `obs move <note> <folder>` — move a note; wikilinks resolve by title so no
  link rewriting needed
- `obs retag <old> <new>` — rename a tag in frontmatter arrays and inline
  `#tag` occurrences (word-boundary safe, hyphen-aware)
- `obs audit` — reports broken links, orphaned notes (no incoming links),
  empty notes, and duplicate titles; `--fix` interactively deletes empty notes
- `obs sync` — `git pull --rebase` → stage all → commit → push; `--pull-only`,
  `--no-push`, `-m <message>` flags

---

## [0.5.0] — 2026-04-21  _(stage-5)_

Todo aggregation and task management.

### Added
- `obs todo list` — all open todos across the vault with sequential IDs
- `obs todo today` — today's daily-note todos only
- `obs todo overdue` — todos past their due date
- `obs todo project <name>` — todos mentioning a `[[Project]]` wikilink
- `obs todo done <id...>` — mark one or more todos complete; writes back to
  the source file, pushes originals to trash for undo
- `obs todo "<text>"` — capture a new task to today's Tasks table
- Parser handles both `- [ ]` checkbox format and markdown table rows
- Due dates (`📅 YYYY-MM-DD`), `#tags`, `@mentions`, `[[projects]]` extracted
  from todo text and displayed inline

---

## [0.4.0] — 2026-04-21  _(stage-4)_

Cached vault index for fast link resolution.

### Added
- `obs index rebuild` — full scan of the vault; stores per-note records
  (`path`, `title`, `aliases`, `tags`, `outgoingLinks`, `incomingLinks`,
  `modified`, `wordCount`) in `.obsflow/index.json`
- `obs index stats` — notes, links, tags, word count, build time
- Incremental index updates on every write (only re-indexes changed file)
- Auto-rebuild when file count changes between runs
- `--verbose` flag now accepted globally (was previously rejected by commander)

---

## [0.3.0] — 2026-04-21  _(stage-3)_

Daily note read-side access.

### Added
- `obs today` — render today's daily note in the terminal (marked + marked-terminal)
- `obs yesterday` — render yesterday's note; `--days N` to look further back
- `obs edit today` — open in `$EDITOR`
- `obs open today` — launch the note in Obsidian via `obsidian://` URL scheme
  (macOS `open`, Linux `xdg-open`, Windows `start`)
- `obs daily` — idempotent daily-note creation

---

## [0.2.0] — 2026-04-21  _(stage-2)_

Capture commands and daily note engine.

### Added
- `obs "<text>"` — smart capture with rule-based classifier routing to the
  correct section of the daily note
- `obs log`, `obs note`, `obs idea` — explicit capture shortcuts
- `obs append <section>` — append a bullet to a named daily-note section
- `obs append-to <note>` — fuzzy-match a note and append to it
- Daily note template with ten sections (Quick Capture, Focus Areas, Tasks,
  University & Studies, CS Academic Society, Formula Student AI, Placement
  Search, Projects, Learning Log, Reflection, Links)
- Stdin support: `echo "text" | obs`
- Project context auto-detection via git root → fuzzy vault-note match

---

## [0.1.0] — 2026-04-21  _(stage-1)_

Initial scaffold.

### Added
- `obs init` — first-run wizard; auto-detects vaults under `~/Documents`
- `obs config show` / `obs config set <key> <value>`
- Config stored at `~/.obsflowrc` (JSON); merges with defaults on load
- `obs undo` — restores the most recently trashed file
- `obs trash list` / `obs trash clear`
- Trash system: every destructive write copies the original to
  `.obsflow/trash/` with a timestamp slug; undo stack capped at 20 entries
