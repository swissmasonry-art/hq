# Set up HQ by hand

Prefer the guided way: open Claude Code in this folder and say "set up my HQ". These are the same steps.

## 1. What you need
- macOS, [Node 22+](https://nodejs.org), Git.
- Claude Code installed at `~/.local/bin/claude` and signed in (`claude` then `/login`). HQ starts that binary with your
  settings, hooks, skills and MCP servers. How you sign it in is between you and Anthropic's terms: for anything beyond
  your own personal use, sign Claude Code in with an API key from the Anthropic Console.
- Optional engines (HQ hides any you do not list in step 4):
  - **Codex**: the Codex CLI at `~/.local/bin/codex`, signed in to your ChatGPT plan.
  - **Gemini**: the Antigravity CLI at `~/.local/bin/agy`, signed in with Google.
  - **Free**: an OmniRoute gateway (`npm i -g omniroute`) on `127.0.0.1:20128` serving free models.
  - **Local**: an Ollama (or OpenAI-compatible) server.

## 2. Your rooms
```bash
mkdir -p ~/HQ/_system ~/HQ/_inbox
```
For each business or area of your life, make `~/HQ/<room>/` with:
- `CLAUDE.md`: what this room is, where its files live, how work is done here (the agent reads it first).
- `now.md`: open items, one per line, starting with `- `. Lines that start with your name are your steps.
- `log.md`: one line per change, newest last.
A starting set lives in `templates/HQ/`. Copy it: `cp -Rn templates/HQ/ ~/HQ/`.

## 3. Build and install
```bash
npm install
node node_modules/electron/install.js   # only if npm install scripts are off on your Mac
npm run icon                            # the app icon
npm run dist                            # builds HQ.app for this Mac and copies it to /Applications
```
Open **HQ** from Applications. Run from source instead with `npm start`.

## 4. Your settings
Copy `hq-app.example.json` to `~/HQ/_system/hq-app.json` and edit it:
- `owner`: the name your `now.md` lines use for your own steps (default: your Mac account name).
- `engines`: the engines you have, from `claude`, `free`, `glm`, `codex`, `gemini`, `perplexity`, `local`.
Restart HQ after a change.

## 5. The phone page (optional)
1. Make a free Cloudflare account and an API token that can edit Workers.
2. `cd phone && npm install`, then set `name` in `phone/wrangler.toml` (your Worker's name).
3. `CLOUDFLARE_ACCOUNT_ID=... CLOUDFLARE_API_TOKEN=... npm run phone:deploy` from the repo root.
4. Put the Worker's HTTPS address in the `relay` field of `~/HQ/_system/hq-app.json`. Replace the example WebSocket
   host in `phone/public/_headers` with your Worker's host, redeploy, then restart HQ.
5. In HQ: **Automations → Phone → On**, scan the QR code with the iPhone camera, then Share → Add to Home Screen.
The relay only forwards sealed frames; keep 2FA on the Cloudflare account.

## 6. Check it
HQ > **Doctor…** runs every check (Claude login, each engine, voice, phone). Tests: `npm run test:unit` (no model
calls), `npm run test:smoke` (opens the window, screenshots into `test-output/`).

## Troubleshooting
- "login expired" on every Claude chat: HQ needs `USER` in its environment to find the login in the keychain; start it
  from Applications, not from a shell that unset it.
- Characters not moving: Automations → Startup → "Animate the characters even with the Mac's Reduce Motion on".
- A chat stuck on Working: Cmd+. stops it; the Doctor's "recent errors" line says why.
