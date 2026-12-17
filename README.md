# HQ

A desktop and phone home for your AI agents. One window drives Claude Code, Codex, Gemini, a free model net and local
models, each as its own pixel character. Your work lives in folders ("rooms"); HQ opens a chat in a room and that
room's `CLAUDE.md` tells the agent what to do there.

![HQ home](docs/img/home.png)

## What you get
- **Chats on every engine, one window.** Claude (your Claude plan, the real `claude` CLI with your settings, hooks,
  skills and MCP servers), Codex (your ChatGPT plan), Gemini (Antigravity CLI), a $0 free net (OmniRoute) and local
  models. Switch engines mid-chat; a chat that hits its plan limit continues on the next engine by itself.
- **Characters.** Every engine is an animated pixel character that shows what its chat is doing: working, thinking,
  waiting for you, done, stopped, asleep at its limit. Helpers working together share a scene.
- **Studio.** A pane beside the chat where pictures, videos, audio, web pages, PDFs and Markdown the agent makes show
  up while they are being made. Mark a region on a picture or a moment in a video, write what should change, and the
  notes go back to the agent as one message with the marked frame attached.
- **Live map** (⌘L, and on the phone). What is working right now: engines, chats, terminal sessions, helpers and
  workflows they hand work to, and the rooms the work lands in, joined by links that flow in each engine's colour.
- **⌘K.** One box for every chat, room, engine and action.
- **Plan meters.** Every engine's usage as a ten-cell pixel meter of its tighter window (5 hours or week), with the
  reset one click away.
- **Needs you.** The open lines of each room's `now.md`, your steps first.
- **Phone.** A paired phone page (end-to-end encrypted through your own Cloudflare Worker): chats, approvals, voice,
  attachments, the Live map. No port opens on the Mac.
- **Terminal tabs, push-to-talk, a local voice (Kokoro), approval cards, automations, a Doctor.**

## Requirements
- A Mac (Apple silicon or Intel), Node 22+, and [Claude Code](https://docs.claude.com/en/docs/claude-code) signed in.
- Optional, each adds an engine: the Codex CLI (ChatGPT plan), the Antigravity CLI (Google AI Pro), OmniRoute (free
  models), Ollama or another local server. HQ hides the engines you do not list in `~/HQ/_system/hq-app.json`
  (see `hq-app.example.json`). The GLM, Perplexity and push-to-talk integrations expect companion scripts that are not
  in this repo; leave them off unless you build your own.
- Optional: a free Cloudflare account for the phone page.

## Set it up
Clone this repository (GitHub's green **Code** button), open a terminal in its folder, run `claude`, and say
**"set up my HQ"**. The `hq-setup` skill asks what you have
(engines, businesses, phone), builds your rooms, installs the app and deploys your phone page.
By hand: [SETUP.md](SETUP.md).

## Your rooms
HQ reads `~/HQ`. A room is a folder with a `CLAUDE.md` (its contract) and a `now.md` (open items, one `- ` line each).
Chats opened in a room start in that folder, so its `CLAUDE.md` loads. The method behind it is ICM (Interpretable
Context Methodology, after Jake Van Clief): one model, one harness, folders that hold the judgment.

## Your login, your Mac
Each person runs their own copy with their own logins. HQ starts the official `claude` binary and never reads or
stores a login token. Anthropic's terms ask for an API key when an app serves other people, so do not host HQ for
anyone else on your plan login.

## Privacy
Everything runs on your Mac. HQ's state file stays in its app-data folder. The phone relay only
forwards sealed frames (AES-GCM, key from the pairing code and PIN). Nothing is sent anywhere else.

## Credits
HQ grew out of ROSE, a friend's private Claude Code front end, and the folder method follows ICM by Jake Van Clief.
The pixel characters were drawn for HQ. Claude, Codex, Gemini, Perplexity and the other names belong to their
owners; this project is not affiliated with any of them.

## License
MIT
