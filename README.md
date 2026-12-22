# dev-studio

Open your local web app with an AI coding box floating on top. Mark something on the page, say what to change, and watch it change live.

![dev-studio](docs/screenshot.png)

- **Mark the page:** click an element, drag a box, or draw with a pen. The AI gets the components and text under each mark.
- **Ctrl+Shift+H** hides the whole box and brings it back (remembered).
- **Resize and move the box** from any edge or corner; it remembers.
- **`--browser`:** opens a Chrome with its own saved profile (logins kept) that the AI can also see and drive, so it can check its own change.
- **Paste screenshots** and **dictate** (mic button, browser speech).
- **Several agents at once:** each tab is its own chat. History keeps every chat across reloads.
- **Every request becomes one git commit** on a `studio/<date>` branch. Your `main` is never touched. Undo any change from the Changes list.
- **Sandbox (on by default):** saves the page makes (POST/PATCH/PUT/DELETE) are held back with a fake success, so you can click around without changing real data.
- **Any AI:** Claude Code (default), Gemini CLI, Codex, or any command-line tool.
- **No change to your app.** dev-studio sits in front of your dev server and adds the box to each page.

## Install (one click)

Needs [Node.js](https://nodejs.org). Then:

- **Windows:** download [install.cmd](https://raw.githubusercontent.com/ankitsundriyal48032-gif/dev-studio/main/install.cmd) and double-click it.
- **Mac / Linux:** `curl -fsSL https://raw.githubusercontent.com/ankitsundriyal48032-gif/dev-studio/main/install.sh | sh`

It sets up dev-studio, downloads its own browser once (Google's Chrome for Testing, about 150 MB) and puts a **dev-studio** icon on your desktop.

## Run (one click)

Double-click **dev-studio** on your desktop. The AI browser opens with the AI box already on every page. Browse anywhere and ask.
The toolbar icon (or Alt+Shift+S) hides or shows the box on a tab; Ctrl+Shift+H hides it too.

Uses Claude Code if installed (sign in to it once), else Gemini CLI or Codex.

## From a terminal

A local app of your own, with the sandbox (saves held back) and every change committed:

```bash
npx github:ankitsundriyal48032-gif/dev-studio --run "npm run dev"
npx github:ankitsundriyal48032-gif/dev-studio --app http://localhost:5173 --provider gemini
npx github:ankitsundriyal48032-gif/dev-studio --git https://github.com/you/your-app --run "npm run dev"
npx github:ankitsundriyal48032-gif/dev-studio --provider cmd --cmd "aider --yes --message {prompt}"
```

On a VM: add `--host 0.0.0.0 --no-browser` and reach it through an SSH tunnel (`ssh -L 4820:localhost:4820 vm`). Do not open the port to the internet.

## Safety

- The server only listens on this computer. Every call needs a secret key made at install (`.dev-studio/token`). Websites cannot get it: only the extension may ask for it, and the box's calls go through the extension.
- The AI browser is a separate Chrome profile; your normal Chrome is never touched.
- On a local app (`--app`/`--run`) the sandbox holds back saves the page makes. On other sites it is off.

## Options

| Option | Meaning |
|---|---|
| `--app <url>` | your app is already running here |
| `--run "<cmd>"` | start your app; its URL is read from its output |
| `--repo <path>` | code folder (default: current folder) |
| `--git <url>` | clone first, then work in it |
| `--provider` | `claude` (default), `gemini`, `codex`, `cmd` |
| `--cmd "<cmd>"` | with `cmd`: prompt arrives on stdin, or put `{prompt}` |
| `--port` | default 4820 |
| `--no-browser` | do not open the AI browser |
| `--cdp <n>` | AI browser control port (default 9370) |
| `--sandbox` | hold back saves on every site |
| `--host` | default 127.0.0.1 |
| `--no-branch` | stay on the current branch |

The same settings can go in `dev-studio.json` in your repo, plus the sandbox:

```json
{ "run": "npm run dev", "sandbox": { "allowPost": ["/graphql$", "/api/search"], "rpcWrites": ["save_order"] } }
```

`allowPost`: POSTs that only read (let them through). `rpcWrites`: for Supabase, the `/rest/v1/rpc/<name>` functions that write (all others are treated as reads).

## Where things go

`.dev-studio/` in your repo (kept out of git): `chats/` (every chat), `LOG.md` (one entry per request: ask, page, marks, reply, files), `SANDBOX.md` (what was held back).

## Test

```bash
npm test   # tiny app + fake AI: injection, request -> edit -> commit -> log, main untouched, undo
```

## Limits

- Images and per-chat effort go to Claude only.
- With `--provider cmd`, edited files are found from `git status`, so a parallel chat's edits can land in the same commit.
- Only plain `http://` dev servers are proxied.

MIT licence.
