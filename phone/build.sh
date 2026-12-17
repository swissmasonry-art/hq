#!/bin/sh
# Copies what the phone page shares with the Mac app into public/.
set -e
cd "$(dirname "$0")"
S=../src
mkdir -p public/vendor public/fonts public/img
cp "$S/main/seal.js" "$S/renderer/attachments.js" "$S/renderer/md.js" "$S/renderer/rose.js" "$S/renderer/pix.js" "$S/renderer/sprites.js" "$S/renderer/clawd.js" "$S/renderer/mic.js" "$S/renderer/mic-worklet.js" public/
cp "$S/renderer/question-flow.js" "$S/renderer/map.js" public/
cp "$S/renderer/usage-lines.js" "$S/renderer/mascot-acts.js" "$S/renderer/mascot-team.js" public/
cp "$S/renderer/perplexity-sprite.js" "$S/renderer/local-sprite.js" public/
cp "$S/renderer/codex-student-sprite.js" public/
cp "$S/renderer/centerpiece.js" "$S/renderer/centerpiece.css" "$S/renderer/clawd-center.js" public/
cp "$S/renderer/vendor/marked.esm.js" public/vendor/
cp "$S/renderer/assets/fonts/"*.woff2 public/fonts/
cp "$S/renderer/assets/img/"*.png public/img/
sips -z 192 192 ../build/icon-1024.png --out public/img/icon-192.png >/dev/null
sips -z 512 512 ../build/icon-1024.png --out public/img/icon-512.png >/dev/null
sips -z 180 180 ../build/icon-1024.png --out public/img/apple-touch-icon.png >/dev/null
