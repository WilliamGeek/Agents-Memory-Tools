# Agents Memory Tools

<p align="center">
  <strong>Cross-platform AI session search, memory archiving, token auditing & format migration</strong>
</p>

<p align="center">
  <a href="#core-features">Features</a> •
  <a href="#background--design-rationale">Design Rationale</a> •
  <a href="#getting-started">Getting Started</a> •
  <a href="#session-path-discovery-guide">Path Discovery</a> •
  <a href="#license--acknowledgments">License</a> •
  <a href="README.md">简体中文</a>
</p>

---

## Background & Design Rationale

Most developers do not use a single AI coding assistant. Antigravity, Claude Code, Codex, GitHub Copilot, Trae, WorkBuddy, Doubao and others each keep their own session store: SQLite (`state.vscdb`), line-delimited JSONL, nested folders, or a private schema. Three problems show up quickly:

1. **Sessions are scattered.** Moving a debugging trace or a reusable prompt to another tool usually means copy-paste.
2. **Some IDEs have no global history search.** Once a few hundred sessions accumulate, finding a decision or an old fix turns into manual scrolling.
3. **Format conversion has limits.** Vendor protocols change faster than converters can follow. The original session file, however, is usually still on disk.

Agents Memory Tools uses a **dual-track design**: the conversion track writes format-aware output into supported target directories; the absolute-path track keeps every session's source file path, so an unsupported format can still be handed to another agent without conversion.

It does not replace the IDE or take over your accounts. It turns local sessions into a searchable, portable local workbench. The current interface is a three-column Console: workspace and tools on the left, a session list in the middle, and a detail Inspector on the right, with light and dark themes.

---

## Core Features

> Screenshots below are from the current running build. The sample workspace indexes **6 platforms, 1,191 sessions (including 134 subagent sessions), 4.69 GB of session files, and 4.57B tokens**. Platform counts and totals vary by machine.

### 1. Workbench Overview

On startup the workbench scans registered roots and shows platform distribution on the left. The **Local Index** card at the bottom reports all-session count, storage size, and tokens, while the header shows sessions, matches, size, and tokens for the current view. Session rows expose platform, steps, file size, token usage, and a one-click copy button for the absolute source path.

The list refreshes every 15 seconds and status every 30 seconds. **Refresh Data** rescans all roots immediately. The console and API listen on `127.0.0.1` only.

![Workbench overview](docs/images/01_workbench_overview.png)

---

### 2. Platform Filtering & Row Actions

The left navigation switches between Antigravity, Claude Code, Codex, WorkBuddy, Trae, Doubao, and other platforms, with counts from the local machine. The filter field matches title, alias, UUID, or path; press `/` to focus it.

Hover a row to reveal three inline actions: **locate source file**, **migrate**, and **delete**. The **Path** control in the metadata line is always visible and copies the absolute path. Doubao sessions prefer the official title stored by the client; the original first prompt and workspace artifact names remain search aliases, so list titles and search results match the real conversations.

**Fold same-origin branches** on the left collapses forked copies of the same conversation and keeps the primary copy.

![Platform filter and row actions](docs/images/02_platform_filter_actions.png)

---

### 3. Search: Sessions and Messages Together

Click **Search all sessions** in the top bar or press `Ctrl+Shift+F` to open global search. A query returns:

- **Sessions**: grouped by title, alias, and path, with hit counts;
- **Messages**: full-text matches pointing to a specific turn, with role tags and highlighted snippets;
- **All**: both result sets together.

The result header reports total hits and latency. Selecting a session or message opens the right Inspector at the matching turn.

![Global search across sessions and messages](docs/images/03_global_search.png)

---

### 4. Session Detail: Right Inspector

Selecting a row opens the detail panel on the right without leaving the list. The header shows platform, time, event count, and turn count, plus actions for focus reading, copying the absolute path, locating the file, migrating, deleting, and closing. The toolbar below provides turn navigation and in-session search.

Each turn is split into **user instruction → thinking → actions → reply**. Injected system context in user instructions is collapsed with a hidden-character count and can be toggled between **Raw** and **Cleaned**. When a turn contains intermediate assistant messages, they are moved into the thinking rail and only the last one remains as the reply. Doubao transcripts support read-only cloud sync; when cached content is shown first, a status banner stays visible until syncing finishes and refreshes the detail.

![Doubao session detail](docs/images/04_session_detail_doubao.png)

---

### 5. Thinking Rail: Unified Markdown

The thinking rail uses a purple heading and left rule. Collapsed, it shows segment count, total characters, and a summary of the first segment. Expanded, each segment is listed in time order with timestamp and character count. Thinking text renders as Markdown, so lists, bold text, code blocks, and headings format normally instead of falling back to plain `pre`.

**Expand all / Collapse all** toggles every thinking and action rail in the current session at once.

![Expanded thinking rail in Markdown](docs/images/05_thinking_tracks_markdown.png)

---

### 6. Action Rail & Tool Semantic Colors

The action rail uses a blue heading. Its collapsed header summarizes tool categories, for example `Search ×1 · Terminal ×5 · Environment switch ×7 · Tool ×2`. Expanded, each tool call is a card with a Chinese label and key arguments. Search, terminal, environment switching, file writes, tasks/subagents, and other categories use distinct semantic colors; open a card to inspect full arguments and output.

Tool names differ across platforms; the detail layer maps them to readable labels.

![Action rail and semantic tool colors](docs/images/06_action_tracks_tools.png)

---

### 7. Consistent Detail Across Platforms

Doubao, Codex, and other platforms share the same turn structure, thinking/action colors, Markdown rendering, and font stack. Platform-specific date prefixes are stripped from titles, and thinking segments use the same purple rail and reading style regardless of the source protocol, making cross-tool comparison straightforward.

![Codex session detail](docs/images/07_cross_platform_codex.png)

---

### 8. In-Session Search & Turn Navigation

The detail toolbar provides first, previous, next, and last turn buttons plus a numeric turn input. Pressing Enter jumps to that turn; unloaded turns are fetched on demand from the corresponding shard, and the list footer can load the remaining turns. In-session search highlights matches immediately and shows `current / total`; `Enter` moves to the next hit and `Shift+Enter` moves back.

![In-session search and turn navigation](docs/images/08_in_session_search.png)

---

### 9. Subagent Panel & Child Session Detail

A parent session with subagents shows a `Subagents N` badge inline. Expanding it opens an inline panel grouped by type, with each child's title, steps, size, tokens, and copyable absolute path. Hovering a child row reveals the same locate, migrate, and delete icons used by the main list; metadata stays on one line instead of squeezing the controls vertically.

Clicking a child opens its detail in the right Inspector, with a **Parent session** entry at the top. Child sessions remain attached to the parent relationship instead of mixing into the top-level list.

![Inline subagent panel](docs/images/09_subagent_panel.png)

![Child session detail and parent entry](docs/images/10_child_detail.png)

---

### 10. Light & Dark Themes

The moon/sun button in the top bar switches between light and dark themes and remembers the choice locally. The list, detail panel, modals, drawers, and subagent panel all switch together. Thinking stays purple and actions stay blue in dark mode with adjusted contrast.

![Dark theme with Doubao multi-turn detail](docs/images/11_dark_theme.png)

---

### 11. Token Statistics & Sorting

The header separates **Sessions**, **Matches**, **Size**, and **Tokens**. The **Local Index** card on the left uses global totals so filtering the list does not shrink global stats. Token figures prefer usage records written by the client; platforms without recorded usage fall back to `tiktoken` estimation and show a `≈` prefix.

Sort options include recent activity, creation time, file size, token count, interaction steps, title, and platform, with a direction toggle. The screenshot below sorts by token count descending.

![Token usage and sorting](docs/images/12_token_sort.png)

---

### 12. Session Migration

The migration wizard shows the source session's platform, steps, size, and title before target selection. The current build includes 18 target adapters:

`Claude Code`, `Codex`, `PI`, `OMP`, `OpenCode`, `GitHub Copilot`, `Antigravity`, `Cursor`, `Vibe`, `Muse`, `Qwen`, `Kimi`, `Grok`, `Kilo`, `OpenHands`, `Hermes`, `Mastra Code`, `Devin`.

Output is written into the target platform's native storage directory, ready to be picked up by that platform; the source session is not modified.

![Cross-platform migration wizard](docs/images/13_migration_wizard.png)

---

### 13. Batch Management

Batch management is a side drawer with combined filters for platform, storage size (B/KB/MB), step count, and last activity (older/newer than N days, or before/after a date). The result table shows platform, title, steps, size, storage shape, and last activity.

Select all filtered results or individual rows, choose a target platform at the bottom, then run batch migration or batch deletion. Deletion also removes derived subagent sessions and requires confirmation; batch migration uses the same destination checks as single-session migration.

![Batch management drawer](docs/images/14_batch_management.png)

---

### 14. Directory Scan Management

The **Scan Directories** modal lists each platform's physical roots, scan status, and indexed session count. The sample workspace registers nine roots covering three Antigravity folders, Claude Code, two Codex folders, GitHub Copilot, and two Trae folders.

For custom, portable, or relocated installations, choose a platform, enter the path, and click **Register Directory** at the bottom. Removing a directory only removes it from the index and never deletes source sessions. **Refresh Data** in the top bar rescans and updates the index without restarting the service.

![Directory scan management](docs/images/15_directory_manager.png)

---

## Getting Started

### Prerequisites

- Windows 10/11
- Python 3.10+
- Node.js 20+ (only for building the frontend workbench)
- Rust / Tauri toolchain (only for building the desktop installer yourself)

### Setup & Launch

```bash
# 1. Clone the repository
git clone https://github.com/WilliamGeek/Agents-Memory-Tools.git
cd Agents-Memory-Tools

# 2. Create and activate a virtual environment
python -m venv .venv
.venv\Scripts\activate

# 3. Install dependencies
pip install -r requirements.txt

# 4. Build the frontend workbench (exports to frontend/out)
cd frontend
npm install
npm run build
cd ..

# 5. Start the single-port service
python web_app.py
```

Open `http://127.0.0.1:18922`. The Python server hosts both the exported React workbench and the API on one port; no extra Node.js daemon or proxy is required. If the frontend export is missing, the built-in base console is used as a fallback.

### Desktop App

The repository also includes a Tauri desktop app (`src-tauri/`) and a unified build script, `scripts\build_all.ps1`. The script builds the sidecar, desktop shell, and NSIS installer into `release/`. The desktop and web versions share the same Python sidecar, index database, and Console frontend, so theme switching, filtering, detail rendering, and migration behave the same way.

---

## Session Path Discovery Guide

Agents Memory Tools scans common installation paths at startup. For custom installations, add the directory in **Scan Directories Management**. The paths below are typical Windows locations; use the ones that actually exist on your machine.

### 1. Default Storage Locations

| Assistant | Typical Windows Path | Primary Storage |
| :--- | :--- | :--- |
| **Antigravity IDE** | `%USERPROFILE%\.gemini\antigravity\`, `%USERPROFILE%\.gemini\antigravity-cli\`, `%USERPROFILE%\.gemini\antigravity-ide\` | SQLite / JSONL / `brain/` |
| **Claude Code** | `%USERPROFILE%\.claude\` | `sessions/*.jsonl`, project history |
| **Codex** | `%USERPROFILE%\.codex\` or a custom working directory | `sessions/*.jsonl` |
| **GitHub Copilot** | `%USERPROFILE%\.copilot\`, `%APPDATA%\Code\User\workspaceStorage\` | `state.vscdb` |
| **Trae / Trae CN** | `%APPDATA%\Trae CN\User\`, `%USERPROFILE%\.trae-cn\memory\` | `state.vscdb`, `session_memory_*.jsonl`, encrypted `database.db` |
| **WorkBuddy** | `%USERPROFILE%\.workbuddy\projects\` | `*.jsonl`, `subagents/*.jsonl` |
| **Doubao** | `%LOCALAPPDATA%\Doubao\User Data\Default\.doubao\agent_mode\workspace\.sessions\` | IndexedDB metadata, `trajectory.jsonl`; official titles come from local metadata, optional read-only cloud sync for transcripts |

Trae CN writes part of its session body into the encrypted `ModularData\ai-agent\database.db`. That file is not a normal SQLite database; mounting it directly only reveals table structure or empty shells. Export a readable snapshot locally first, then add that snapshot directory to the scanner. Do not commit keys, decrypted databases, or caches containing personal conversation content.

### 2. Ask Your Local Agent for Paths

If you are unsure where an IDE stores its sessions, send this prompt to the assistant you are currently using:

```text
Inspect the current development environment and identify where you (the current AI coding tool) store local user conversation history, session databases, and context caches.
Check specifically:
1. Dot-prefixed hidden folders under %USERPROFILE% (for example .cursor, .claude, .gemini, .codex, .trae-cn);
2. workspaceStorage, globalStorage, or state.vscdb under %APPDATA% and %LOCALAPPDATA%;
3. Return the confirmed absolute paths and state whether each file is the main database, a log, or a transcript cache.
```

After collecting the paths, add the root in **Scan Directories Management** and click **Refresh Data**. Indexing is read-only; source sessions are not modified.

### 3. Why Absolute Paths Matter

Every session keeps its source file path, and both the list and detail view expose a copy-path control. This is not cosmetic: when format conversion fails, the raw file remains a reliable fallback. You can open it, hand it to another agent, or inspect it manually.

---

## License & Acknowledgments

This project is licensed under **[CC BY-NC-SA 4.0 (Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International)](LICENSE)**.

### Summary of Terms

- **Permitted**: individual developers may study, run locally, fork, and modify the codebase for personal use;
- **Prohibited**: commercial exploitation, paid packaging, or proprietary redistribution without permission;
- **ShareAlike**: public derivatives must remain under the same or a compatible non-commercial license and retain attribution.

The project name, interface design, and documentation are maintained by the author. When reusing code or screenshots, keep the repository link and copyright notice.

### Acknowledgments

- Underlying migration abstractions reference [session-migrate](https://github.com/mizchi/session-migrate) (MIT License); thanks to its authors.
- Token figures prefer usage records written by each client, with OpenAI `tiktoken` as the fallback estimator. The optional HuggingFace `tokenizers` dependency is retained for open-model vocabularies.