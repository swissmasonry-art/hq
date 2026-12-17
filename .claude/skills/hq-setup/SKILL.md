---
name: hq-setup
description: Set up HQ on this Mac for its owner - ask what engines, businesses and phone they have, build their ~/HQ rooms, write ~/HQ/_system/hq-app.json, build and install HQ.app, and deploy their own phone relay. Use when the user says "set up my HQ", "install HQ", "add a room to HQ" or "pair my phone with HQ".
---

# Set up HQ

You are setting up HQ (this repo) for the person at this Mac. Work in this repo's folder. Ask before you overwrite anything
that already exists; never delete. Never read, print or store a login token, keychain item or API key value: refer to
secret files by path only. The manual version of every step is `SETUP.md`.

## 1. Check the Mac
Run and report in one short list:
- `sw_vers -productVersion` (macOS), `node -v` (needs 22+), `git --version`.
- `~/.local/bin/claude --version`, then `claude auth status` (or ask them to run `/login` in Claude Code).
- Optional engines: `~/.local/bin/codex --version`, `~/.local/bin/agy --version`,
  `curl -s -m 2 http://127.0.0.1:20128/v1/models` (free net), `curl -s -m 2 http://127.0.0.1:11434/api/tags` (Ollama).
Missing Node or Claude Code: give the one install line and stop until it is there.

## 2. Ask (one AskUserQuestion round, at most 4 questions)
1. **Engines** (multi-select, preselect what step 1 found): Claude, Codex, Gemini, Free, Local.
   GLM and Perplexity need companion scripts this repo does not ship; leave them off.
2. **Rooms**: "What businesses or areas of your life should HQ have a room for?" (free text: a name and one line
   each, plus a code folder if one exists, e.g. `~/code/shop`).
3. **Phone page**: yes with a Cloudflare account / yes, help me make one / not now.
4. **Name**: the name their `now.md` lines use for their own steps (default: the Mac account name, `id -F`).

## 3. Build ~/HQ
- `mkdir -p ~/HQ` then `cp -Rn templates/HQ/. ~/HQ/` (`-n`: nothing existing is overwritten).
- For each room: slug = lowercase words joined by `-`. Copy `~/HQ/_templates/room/` to `~/HQ/<slug>/` with `cp -Rn`,
  then fill its `CLAUDE.md`: first line `# <Name>: <one line>`, a "Where things live" table (the code folder, if any,
  as `code/`; create the symlink `ln -s <code folder> ~/HQ/<slug>/code`), and two or three routes for the work they
  described. Keep it under 40 lines. Put their first open item in `now.md` if they named one.
- Add each room to the Rooms table in `~/HQ/CLAUDE.md`.

## 4. Settings
Write `~/HQ/_system/hq-app.json` (merge with the existing file if there is one):
```json
{ "owner": "<name>", "engines": ["claude", "..."], "relay": "<only after step 6>" }
```

## 5. Build and install
```bash
npm install
node node_modules/electron/install.js   # only when node_modules/electron/dist is missing
npm run icon && npm run dist             # HQ.app into /Applications
```
If `npm run dist` fails on signing, run `npm start` instead and say so. Open it: `open -a HQ`.

## 6. Phone page (only if they said yes)
1. They need a Cloudflare account with 2FA and an API token with "Edit Cloudflare Workers". Ask them to save it as
   `~/.claude/secrets/cloudflare.env` with `CLOUDFLARE_ACCOUNT_ID=` and `CLOUDFLARE_API_TOKEN=` (chmod 600). Do not
   ask them to paste the token into the chat.
2. Pick a Worker name (`hq-phone-<random 4 letters>`), set `name` in `phone/wrangler.toml`.
3. `cd phone && npm install && sh build.sh && set -a && . ~/.claude/secrets/cloudflare.env && set +a && npx wrangler deploy`
4. Put the printed `https://<name>.<subdomain>.workers.dev` into `hq-app.json` as `relay`. In `phone/public/_headers`
   replace the example `wss://` host with `wss://<name>.<subdomain>.workers.dev` and deploy once more (step 3), then
   quit and reopen HQ.
5. In HQ: Automations -> Phone -> On. They scan the QR code with the iPhone camera, enter the PIN, then
   Share -> Add to Home Screen.

## 7. Check and hand over
- HQ menu -> Doctor: every line green, or say which engine is missing and how to add it.
- `npm run test:unit` must pass.
- Tell them, in five lines or fewer: how to open HQ, ⌘K (find anything), ⌘L (Live map), ⌘⇧S (Studio), and that each
  room's `CLAUDE.md` is where they teach the agent how that business works.
