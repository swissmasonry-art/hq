// npm run dist: packages HQ.app for this Mac's arch next to this project, signs it (stable local certificate, else ad hoc), copies it to /Applications.
// npm run dist:stage (--stage): builds into staged/HQ.app and leaves /Applications alone; scripts/install-staged.sh
// swaps it in once HQ has quit. Plain dist refuses while HQ runs: replacing a running app breaks it.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { packager } from '@electron/packager';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = path.join(root, 'dist-tmp');
const stage = process.argv.includes('--stage');
const target = stage ? path.join(root, 'staged/HQ.app') : path.join(root, 'HQ.app');
const installed = '/Applications/HQ.app';
// -a: BSD pgrep leaves out its own ancestors, and a shell inside HQ (its terminal tabs, its Claude) has HQ as one.
const hqRunning = () => { try { execFileSync('pgrep', ['-a', '-x', 'HQ'], { stdio: 'ignore' }); return true; } catch { return false; } };
if (!stage && hqRunning()) {
  console.error('HQ is running: npm run dist:stage builds beside it, then scripts/install-staged.sh installs it after you quit HQ.');
  process.exit(2);
}

if (!fs.existsSync(path.join(root, 'build/icon.icns'))) {
  execFileSync(process.execPath, [path.join(root, 'scripts/make-icon.mjs')], { stdio: 'inherit' });
}

fs.rmSync(tmp, { recursive: true, force: true });
const [outDir] = await packager({
  dir: root,
  out: tmp,
  name: 'HQ',
  executableName: 'HQ',
  platform: 'darwin',
  arch: process.arch, // this MacBook is Intel (x64); an Apple-silicon Mac builds arm64
  appBundleId: 'app.hq.desktop',
  appCategoryType: 'public.app-category.productivity',
  // ptt runs as HQ's child, so macOS asks HQ for both: the mic and Apple's on-device recogniser.
  extendInfo: { NSMicrophoneUsageDescription: 'HQ uses the microphone for push-to-talk. The audio stays on this Mac.', NSSpeechRecognitionUsageDescription: 'HQ turns your speech into text on this Mac with the push-to-talk engine.' },
  asar: false,
  prune: true,
  overwrite: true,
  icon: path.join(root, 'build/icon.icns'),
  download: { cacheRoot: path.join(root, '.cache/electron') },
  // Only the app itself goes in: other agents and notes may add files to this folder.
  ignore: [
    /^\/(?!src($|\/)|node_modules($|\/)|package\.json$)/,
    // HQ drives the installed ~/.local/bin/claude and the ChatGPT.app codex: the bundled engine binaries (700 MB) stay out.
    /^\/node_modules\/@anthropic-ai\/claude-agent-sdk-darwin-(arm64|x64)($|\/)/,
    /^\/node_modules\/@openai\/codex-darwin-(arm64|x64)($|\/)/,
    // Kokoro's runtime: only this Mac's build of onnxruntime goes in; the browser runtime (100 MB) is never loaded in Node.
    /^\/node_modules\/onnxruntime-web($|\/)/,
    /^\/node_modules\/@huggingface\/transformers\/dist\/ort-wasm[^/]*$/,
    /^\/node_modules\/onnxruntime-node\/bin\/napi-v\d+\/(linux|win32)($|\/)/,
    new RegExp(`^/node_modules/onnxruntime-node/bin/napi-v\\d+/darwin/${process.arch === 'x64' ? 'arm64' : 'x64'}($|/)`),
  ],
});

// The packager leaves empty folders behind for what it ignored or pruned.
const modules = path.join(outDir, 'HQ.app/Contents/Resources/app/node_modules');
for (const dir of ['@anthropic-ai/claude-agent-sdk-darwin-arm64', '@anthropic-ai/claude-agent-sdk-darwin-x64', '@openai/codex-darwin-arm64', '@openai/codex-darwin-x64']) fs.rmSync(path.join(modules, dir), { recursive: true, force: true });
for (const name of fs.readdirSync(modules)) {
  const dir = path.join(modules, name);
  if (fs.statSync(dir).isDirectory() && execFileSync('du', ['-sk', dir]).toString().startsWith('0\t')) fs.rmSync(dir, { recursive: true });
}

fs.rmSync(target, { recursive: true, force: true });
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.renameSync(path.join(outDir, 'HQ.app'), target);
fs.rmSync(tmp, { recursive: true, force: true });
// Sign this local build with an ad hoc identity.
execFileSync('codesign', ['--force', '--deep', '-s', '-', target], { stdio: 'inherit' });
execFileSync('codesign', ['--verify', '--deep', target], { stdio: 'inherit' });
const bytes = execFileSync('du', ['-sh', target]).toString().trim();
if (stage) {
  console.log(`dist ok (staged): ${bytes} -> ${target}\nTo switch: quit HQ, then scripts/install-staged.sh (or run it with --wait first).`);
  process.exit(0);
}
// The copy in /Applications is the one Spotlight, the Dock and Login Items open.
fs.rmSync(installed, { recursive: true, force: true });
execFileSync('ditto', [target, installed]);
console.log(`dist ok: ${bytes} -> ${installed}`);
