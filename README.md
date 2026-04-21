# ObsFlow

**Frictionless Obsidian vault CLI** — capture thoughts, manage todos, and bulk-edit your vault without leaving the terminal. Because the blank notebook in front of you should never slow you down.

<!-- demo -->
[![demo](https://asciinema.org/a/placeholder.svg)](https://asciinema.org/a/placeholder)
<!-- Replace the placeholder above with a real asciinema link after recording -->

---

## Install

```
npm install -g obsflow
```

Requires Node.js ≥ 18.

---

## Quickstart

```
obs init           # point ObsFlow at your vault (auto-detects from ~/Documents)
obs "first thought"  # capture → classifier routes it to the right section
obs todo list      # see all open todos across every note
```

---

## Command reference

### Capture

| Command | Description |
|---------|-------------|
| `obs "<text>"` | Smart capture — classifier routes to the right daily-note section |
| `obs log "<text>"` | Timestamped log entry (`HH:MM — text`) |
| `obs note "<text>"` | Capture to Quick Capture as a bullet |
| `obs idea "<text>"` | Capture to Quick Capture prefixed with `idea:` |
| `obs append <section> "<text>"` | Append a bullet to a named section in today's note |
| `obs append-to <note> "<text>"` | Fuzzy-match a note and append to it |

All capture commands read from stdin when no text argument is given:
```
echo "important thing" | obs
```

### Daily notes

| Command | Description |
|---------|-------------|
| `obs daily` | Create today's daily note from template (idempotent) |
| `obs today` | Print today's daily note to the terminal |
| `obs yesterday` | Print yesterday's note; `--days N` to look back further |
| `obs edit today` | Open today's note in `$EDITOR` |
| `obs open today` | Open today's note in Obsidian |

### Todos

| Command | Description |
|---------|-------------|
| `obs todo list` | All open todos across the vault, with IDs |
| `obs todo today` | Today's daily-note todos only |
| `obs todo overdue` | Todos with a due date before today |
| `obs todo project <name>` | Todos mentioning `[[Project]]` |
| `obs todo done <id...>` | Mark one or more todos complete |
| `obs todo "<text>"` | Capture a new task directly to today's Tasks table |

### Bulk operations

| Command | Description |
|---------|-------------|
| `obs rename <old> <new>` | Rename a note and update all `[[wikilinks]]` across the vault |
| `obs move <note> <folder>` | Move a note to a different folder |
| `obs retag <old> <new>` | Rename a tag in frontmatter and inline across the vault |

All bulk commands support `--yes` to skip the confirmation prompt.  
`obs rename` also accepts `--aliases` to update frontmatter alias lists.

### Audit

| Command | Description |
|---------|-------------|
| `obs audit` | Report broken links, orphaned notes, empty notes, duplicate titles |
| `obs audit --fix` | Interactively resolve issues |

### Vault index

| Command | Description |
|---------|-------------|
| `obs index rebuild` | Full rebuild of the vault index |
| `obs index stats` | Print note/link/tag/word statistics |

### Config & maintenance

| Command | Description |
|---------|-------------|
| `obs init` | First-run wizard — configure vault path, editor, and git sync |
| `obs config show` | Print all config values |
| `obs config set <key> <value>` | Update a single config key (dot notation: `git.enabled`) |
| `obs sync` | `git pull` → stage → commit → push the vault |
| `obs undo` | Restore the last modified file from trash |
| `obs trash list` | List files in the undo trash |
| `obs trash clear` | Permanently empty the trash |

---

## Classifier routing

When you run `obs "<text>"`, ObsFlow routes the capture to the appropriate section of your daily note:

| Text starts with / contains | Routed to |
|-----------------------------|-----------|
| `todo:` | Tasks table |
| `idea:` or `thought:` | Quick Capture |
| `learned:` or `til:` | Learning Log |
| `log:` | Quick Capture (with timestamp) |
| Known project wikilink | Projects |
| `[[CST…]]` course code | University & Studies |
| `[[Formula Student]]` | Formula Student AI |
| Placement verbs/links | Placement Search |
| `[[CS Academic Society]]` | CS Academic Society |
| Everything else | Quick Capture |

---

## The thesis

Most note-taking friction happens at the moment of capture. You have a thought, you open an app, you wonder where it should go, and by the time you've decided the moment has passed.

ObsFlow's answer: **never ask yourself where to put it**. Run `obs "thought"` and the classifier routes it. Every captured item lands in its section in today's daily note. The vault stays organised without effort. The blank notebook in front of you is never a source of anxiety.

---

## Roadmap

- **ObsMind** — AI companion for weekly reviews, link suggestions, and pattern detection across your vault notes
- Natural-language due dates (`obs todo "finish report by Friday"`)
- Multi-vault support

---

## Configuration

Config lives at `~/.obsflowrc` (JSON). Vault state (index, trash, undo stack) lives in `<vault>/.obsflow/`.

Key config values:

| Key | Default | Description |
|-----|---------|-------------|
| `vaultPath` | — | Absolute path to your Obsidian vault |
| `editor` | `$EDITOR` | Editor command for `obs edit` |
| `dailyNotesFolder` | `Daily Notes` | Subfolder for daily notes |
| `git.enabled` | `false` | Enable git sync |
| `git.autoCommit` | `false` | Auto-commit on every write |

---

## License

MIT
