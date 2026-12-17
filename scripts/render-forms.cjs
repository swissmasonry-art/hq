// Run with the Electron binary. Renders the real WebGL forms (rose, crystal, medusa, dandelion, star) the way the icon once rendered
// the rose: the stills shown when WebGL2 is missing, and any frozen morph for a check.
// Usage: Electron render-forms.cjs <out-dir> [form|from>to@k ...]   e.g. crystal medusa star rose>star@0.5
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const args = process.argv.slice(2);
const outDir = args[0];
const shots = args.slice(1).length ? args.slice(1) : ['crystal', 'medusa', 'dandelion', 'star'];
const source = fs.readFileSync(path.join(__dirname, '../src/renderer/rose.js'), 'utf8').replace(/export (function|const) /g, '$1 ');

app.dock?.hide();
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1000, height: 1000, webPreferences: { sandbox: true, backgroundThrottling: false, zoomFactor: 1 } });
  await win.loadURL('about:blank');
  for (const shot of shots) {
    const [pair, k = '0'] = shot.split('@');
    const [from, to = from] = pair.split('>');
    const data = await win.webContents.executeJavaScript(`(() => {
      ${source}
      const canvas = document.createElement('canvas');
      canvas.style.cssText = 'position:fixed;left:0;top:0;width:1000px;height:1000px';
      document.body.append(canvas);
      const rose = createRose(canvas, { autostart: false, preserve: true, gain: 0.5 });
      rose.setPlaces({ x: 500, y: 452, r: 440, floor: 2000, count: 520000, extras: 700, dot: 1.3, room: 0.0075, reflect: 0 }, {});
      rose.setMorphAt(${JSON.stringify(from)}, ${JSON.stringify(to)}, ${Number(k)});
      rose.snapshot();
      const url = canvas.toDataURL('image/png');
      canvas.remove();
      return url;
    })()`);
    const name = from === to ? `${from}-still.png` : `${from}-to-${to}-${k}.png`;
    fs.writeFileSync(path.join(outDir, name), Buffer.from(data.split(',')[1], 'base64'));
    console.log(name);
  }
  app.quit();
});
