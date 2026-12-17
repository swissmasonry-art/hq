import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { userData } from './tmp.mjs';

const out = path.resolve('test-output/palette');
fs.mkdirSync(out, { recursive: true });
const app = await electron.launch({ args: ['.'], env: { HOME: process.env.HOME, PATH: '/usr/bin:/bin', HQ_TEST_USERDATA: userData(), TMPDIR: process.env.TMPDIR } });
const errors = [];
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [A, B, C] = [id(1), id(2), id(3)];

try {
  const win = await app.firstWindow();
  win.setDefaultTimeout(10_000);
  win.on('pageerror', (e) => errors.push(String(e)));
  win.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await app.evaluate(({ ipcMain }, [a, b, c]) => {
    const attention = { items: [], conversations: [], usage: {}, engines: {} };
    const calls = globalThis.paletteCalls = [];
    const chat = (id, biz, title, engine) => ({ id, biz, title, engine, state: 'stopped', at: Date.now() - 60_000 });
    const home = chat(a, 'home', 'Project Atlas', 'claude');
    const other = { ...chat(b, 'construction', 'Stone inventory', 'glm'), at: home.at - 60_000 };
    const content = chat(c, 'home', 'Meeting notes', 'gemini');
    const stub = (channel, handler) => { ipcMain.removeHandler(channel); ipcMain.handle(channel, handler); };
    stub('snapshot', () => ({
      business: 'home', businesses: [{ id: 'home', name: 'Home' }, { id: 'construction', name: 'Acme Builders' }],
      voice: false, engine: 'claude', perm: 'full', effort: 'high', model: 'opus',
      tabs: [], commands: [], usage: {}, attention, cards: [], live: [],
    }));
    stub('attention', () => attention);
    stub('conv:list', (_e, biz) => ({ items: [biz === 'home' ? home : other], more: false }));
    stub('conv:history', () => []);
    stub('conv:send', () => { throw new Error('The palette must not send a message'); });
    stub('conv:search', (_e, biz, query) => {
      calls.push([biz, query]);
      if (query === 'stale') return new Promise((resolve) => { globalThis.finishStale = () => resolve([home]); });
      return query === 'archive code' ? [content, content] : [];
    });
    stub('term:open', () => ({ ok: true, replay: 'Test terminal\r\n$ ' }));
    stub('term:input', () => ({ ok: true }));
    stub('term:resize', () => ({ ok: true }));
  }, [A, B, C]);
  await win.reload();
  await win.setViewportSize({ width: 1440, height: 900 });
  const dialog = '.palette-overlay[open]';
  const query = '.palette-query';
  const selected = `${dialog} [aria-selected="true"]`;
  const group = (name) => `${dialog} [role="group"][aria-label="${name}"]`;
  const label = () => win.locator(`${selected} .palette-label`).textContent();
  const snap = (name) => win.screenshot({ path: path.join(out, `${name}.png`) });
  const open = async (keys = 'Meta+k') => {
    await win.keyboard.press(keys);
    await win.waitForSelector(dialog);
    assert.equal(await win.evaluate(() => document.activeElement?.className), 'palette-query');
  };

  await win.waitForSelector(`#convList [data-conv="${A}"]`);
  await win.selectOption('#roomSelect', 'construction');
  await win.waitForSelector(`#convList [data-conv="${B}"]`);
  await win.selectOption('#roomSelect', 'home');
  await win.locator('#openComposer textarea').focus();

  await open();
  assert.equal(await label(), 'Project Atlas');
  assert.deepEqual(await win.locator(`${dialog} .palette-heading`).allTextContents(), ['Recent', 'Actions']);
  assert.equal(await win.locator(`${dialog} .pix.live`).count(), 1);
  await snap('recent');
  await win.keyboard.press('Tab');
  assert.equal(await label(), 'New chat');
  await win.keyboard.press('Shift+Tab');
  assert.equal(await label(), 'Project Atlas');
  await win.keyboard.press('ArrowDown');
  assert.equal(await label(), 'Stone inventory');
  await win.keyboard.press('ArrowUp');
  assert.equal(await label(), 'Project Atlas');
  await win.fill(query, 'stin');
  assert.equal(await win.locator(`${group('Chats')} .palette-row`).count(), 1);
  assert.equal(await label(), 'Stone inventory');
  assert.equal(await win.locator(`${selected} mark`).allTextContents().then((parts) => parts.join('').toLowerCase()), 'stin');
  await snap('filtered-chat');
  await win.keyboard.press('Enter');
  await win.waitForSelector(`#tabs [data-conv="${B}"][aria-selected="true"]`);
  assert.equal(await win.locator('#roomSelect').inputValue(), 'construction');
  console.log('PASS ⌘K, recent groups, group and row navigation, cross-room fuzzy search, and Enter');

  await open('Meta+p');
  assert.equal(await label(), 'Stone inventory');
  await win.fill(query, 'codex');
  await win.hover(`${group('Engines')} .palette-row`);
  assert.equal(await label(), 'Codex');
  await win.keyboard.press('Enter');
  await win.waitForSelector('#chat .engine[data-engine="codex"][aria-checked="true"]');
  await open();
  await win.fill(query, 'gemini');
  await win.keyboard.press('Meta+Enter');
  await win.waitForSelector('#chat .engine[data-engine="gemini"][aria-checked="true"]');
  assert.equal(await win.locator('#chatTitle').textContent(), 'New conversation');
  await win.click(`#tabs [data-conv="${B}"] .tab-open`);
  await win.waitForSelector('#chat .engine[data-engine="codex"][aria-checked="true"]');
  await open();
  await win.fill(query, 'home');
  await win.click(`${group('Rooms')} .palette-row`);
  assert.equal(await win.locator('#roomSelect').inputValue(), 'home');
  console.log('PASS ⌘P, mouse hover, engine pill, ⌘Enter new chat, and room switch');

  await open();
  await win.fill(query, 'stale');
  await win.waitForFunction(() => document.querySelector('.palette-status').textContent === 'No matching commands.');
  const deadline = Date.now() + 5000;
  while (!await app.evaluate(() => Boolean(globalThis.finishStale))) {
    assert.ok(Date.now() < deadline, 'the debounced search reached the Mac');
    await win.waitForTimeout(30);
  }
  await win.fill(query, 'archive code');
  await win.waitForSelector(`${group('Chats')} .palette-row`);
  assert.equal(await label(), 'Meeting notes');
  await app.evaluate(() => globalThis.finishStale());
  await win.waitForTimeout(100);
  assert.equal(await win.locator(`${group('Chats')} .palette-row`).count(), 1);
  assert.equal(await label(), 'Meeting notes');
  assert.deepEqual(await app.evaluate(() => globalThis.paletteCalls.filter(([, q]) => ['stale', 'archive code'].includes(q))),
    [['home', 'stale'], ['home', 'archive code']]);
  await snap('content-hit');
  await win.keyboard.press('Escape');
  await win.waitForSelector(dialog, { state: 'hidden' });
  console.log('PASS current-room content search, deduplication, and stale response rejection');

  const composer = '#chatComposer textarea';
  await win.locator(composer).focus();
  await open();
  await win.keyboard.press('Escape');
  assert.equal(await win.evaluate((sel) => document.activeElement.matches(sel), composer), true);
  await open();
  await win.click(dialog, { position: { x: 20, y: 20 } });
  assert.equal(await win.evaluate((sel) => document.activeElement.matches(sel), composer), true);
  await open();
  await win.fill(query, 'daily brief');
  await win.keyboard.press('Enter');
  assert.equal(await win.locator(composer).inputValue(), '/os daily brief');
  await open();
  await win.fill(query, 'new terminal shell');
  await win.keyboard.press('Enter');
  const terminal = '#term .xterm-helper-textarea';
  await win.waitForFunction((sel) => document.activeElement.matches(sel), terminal);
  await win.keyboard.press('Meta+p');
  assert.equal(await win.locator(dialog).count(), 0);
  await win.emulateMedia({ reducedMotion: 'reduce' });
  await open();
  const animation = (selector) => win.evaluate((sel) => getComputedStyle(document.querySelector(sel)).animationName, selector);
  assert.equal(await animation('.palette-panel'), 'none');
  assert.equal(await animation(`${selected} .pix .pf`), 'none');
  await snap('terminal');
  await win.keyboard.press('Escape');
  assert.equal(await win.evaluate((sel) => document.activeElement.matches(sel), terminal), true);
  assert.deepEqual(errors, []);
  console.log('PASS Esc, click outside, focus restoration, home hint, terminal shortcuts, and Reduce Motion');
} finally {
  await app.close();
}
