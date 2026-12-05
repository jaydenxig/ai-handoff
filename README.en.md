# AI Handoff (交接单)

Keep every AI on the same page — Doubao, Qwen, Kimi, DeepSeek, Yuanbao, ChatGPT, Gemini and more. Switch to another AI or open a new chat without explaining yourself from scratch.

[中文说明（更详细）](README.md) · [Latest Release](https://github.com/jaydenxig/ai-handoff/releases/latest) · [Privacy Policy](PRIVACY.md)

<p align="center">
  <img src="assets/demo.gif" width="760" alt="AI Handoff demo"><br>
  <sub>Demo: save progress from one AI chat automatically, carry it into a new chat on another AI, and view it in the local dashboard.</sub>
</p>

## The idea

One "handoff sheet" lives on your own computer: who you are, the projects you're working on, and where each one stands. Every AI reads the same sheet, and whichever AI moves a project forward writes the progress back to it.

| Where you use AI | How the handoff gets in | How progress comes back | Effort |
| --- | --- | --- | --- |
| **Web chats** (Doubao, Qwen, Kimi, DeepSeek, Yuanbao, ChatGPT, Claude, Gemini) | The browser extension attaches it to the first message of a new chat | The extension saves the `[HANDOFF]` block the AI writes at the end of a reply | Automatic |
| **MCP-capable apps** (Claude Desktop, Claude Code, Codex, Cursor, Windsurf, Trae / Trae CN, Gemini CLI, Qwen Code) | The AI reads it through the connector | The AI saves through the connector | Automatic |
| **Other desktop apps** | Press <kbd>⌘/Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>1</kbd>, then paste | Copy the handoff block — it's saved ("copy to save") | Two small steps |
| **Phone** | Scan the QR code, tap "Copy context", paste into the app | Paste the block back into the Handoff page | Manual |

## Install (about 5 minutes)

**1. The local service.** macOS / Linux:

```bash
curl -fsSL https://raw.githubusercontent.com/jaydenxig/ai-handoff/main/install.sh | sh -s -- --en
```

Windows (experimental, not yet fully tested on real hardware):

```powershell
irm https://raw.githubusercontent.com/jaydenxig/ai-handoff/main/install.ps1 | iex
```

Or ask an AI that can run commands: *"Install https://github.com/jaydenxig/ai-handoff for me."*

Or download `ai-handoff-v0.2.1.zip` from the [Releases page](https://github.com/jaydenxig/ai-handoff/releases/latest), unzip it, and run `sh install.sh --en` (`.\install.ps1` on Windows).

The installer fetches a portable Node.js if you don't have Node 18+ (no admin rights needed), starts the service at login, connects the AI apps you already have (backing up their configs first, and never touching a config it can't parse), and opens the Handoff page.

**2. The browser extension** (Edge / Chrome): open `edge://extensions` or `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose `~/.ai-handoff/app/extension` (Windows: `%USERPROFILE%\.ai-handoff\app\extension`). On a Mac the folder is hidden — press <kbd>⌘</kbd>+<kbd>Shift</kbd>+<kbd>G</kbd> in the file picker and paste the path.

**3. Import your existing AI memory in 30 seconds** at <http://127.0.0.1:17171> (or write a few lines "About me"):
- **From local AI tools**: `handoff setup` / `handoff import` (or the dashboard) detects existing `CLAUDE.md` / `AGENTS.md` / `GEMINI.md` / Cursor rules read-only, deduplicates near-duplicate lines, and can even ask your local `claude` / `gemini` / `codex` / `qwen` CLI (or web AI) to semantically merge them and split active projects automatically.
- **From web AIs**: On your first visit to ChatGPT, Claude, Gemini, DeepSeek, Doubao, or Qwen, click **`✨ Import memory`** in the floating pill — the AI merges any local notes with your chat history and saves everything back automatically.

![AI Handoff Dashboard](assets/dashboard.png)

## Daily use

- **Web chats**: type and send as usual in a new chat — the handoff rides along after your message and automatically collapses into a compact `📎 Handoff attached (click to expand)` pill inside your bubble so it never clutters the screen. When the AI makes real progress (or you say "wrap up"), it ends its reply with `[HANDOFF]` / `[ABOUT ME]` blocks and the extension saves both, with an Undo button. Kimi ignores simulated sends: the handoff is placed in the box and you press Enter once more.
- **MCP apps**: restart them once after installing and choose "Always allow" the first time. Installed one of them later? Run `handoff setup`. For GUI MCP clients that import JSON (such as Cherry Studio), point `mcpServers["ai-handoff"]` to `~/.ai-handoff/bin/handoff` with `["mcp"]`.
- **Other desktop apps**: <kbd>⌘/Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>1</kbd> copies the context (the browser must be running), then paste. Copy the handoff block from the reply and it's saved, with a system notification.
- **Phone**: Handoff page → Settings → Phone access (off by default), scan the QR code on the same Wi-Fi.

## Your data

Plain Markdown files in `~/AI-Handoff`, backed up to `.history/` before every automatic change. The service listens on `127.0.0.1` only and talks to no server. Phone access is off by default and needs the key from the QR code. See [PRIVACY.md](PRIVACY.md) for full details.

## Commands

```bash
handoff status | start | open | copy [project] | save | import | setup | path | uninstall [--purge]
```

**Update**: run the install command again, then click "Reload" on the extension. **Uninstall**: `handoff uninstall` (your files are kept unless you add `--purge`).

## License

[MIT](LICENSE)
