import { renderMarkdown } from './md.js';
import { pix } from './pix.js';
import { castSprite } from './sprites.js';

const node = (tag, cls = '', text = '') => Object.assign(document.createElement(tag), { className: cls, textContent: text });
const button = (label, action, cls = '') => Object.assign(node('button', cls, label), { type: 'button', onclick: action });
const sizeOf = (n) => n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 ** 2).toFixed(1)} MB`;
const nameOf = (item) => item.file.split('/').at(-1);
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const mediaURL = (item, version = 0, reload = 0) => `${item.url}?r=${item.revision}-${reload}${version ? `&version=${version}` : ''}`;
const LABEL = { video: 'Video', audio: 'Audio', md: 'Markdown', html: 'HTML', pdf: 'PDF' };
const image = (item, version = 0, reload = 0) => Object.assign(node('img'), {
  crossOrigin: 'anonymous', draggable: false, alt: nameOf(item), src: mediaURL(item, version, reload),
});

function capture(media, region) {
  const width = media.naturalWidth || media.videoWidth;
  const height = media.naturalHeight || media.videoHeight;
  if (!width || !height) throw new Error('Wait for the preview to load.');
  const scale = Math.min(1, 1280 / Math.max(width, height));
  const canvas = node('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  ctx.drawImage(media, 0, 0, canvas.width, canvas.height);
  if (region) {
    const [x, y, right, bottom] = region;
    const rect = [x * canvas.width, y * canvas.height, (right - x) * canvas.width, (bottom - y) * canvas.height];
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#101010';
    ctx.strokeRect(...rect);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffd060';
    ctx.strokeRect(...rect);
  }
  return canvas.toDataURL('image/png').split(',')[1];
}

export function createStudio({ send, canUse }) {
  const api = window.rose;
  const chat = document.querySelector('#chat');
  const pane = document.querySelector('#studio');
  const toggle = document.querySelector('#studioToggle');
  const count = toggle.querySelector('span');
  const resize = node('div', 'studio-resize');
  resize.tabIndex = 0;
  resize.setAttribute('role', 'separator');
  resize.setAttribute('aria-orientation', 'vertical');
  resize.setAttribute('aria-label', 'Studio width');
  const head = node('header', 'studio-head');
  const exit = node('div', 'studio-exit');
  exit.append(button('Close Studio', () => show(false, true)));
  const strip = node('div', 'studio-strip');
  strip.setAttribute('role', 'group');
  strip.setAttribute('aria-label', 'Studio files');
  const choices = node('div', 'studio-choices');
  const stage = node('div', 'studio-stage');
  const critique = node('form', 'studio-critique');
  const note = Object.assign(node('input'), { placeholder: 'What should change?', maxLength: 2000 });
  note.setAttribute('aria-label', note.placeholder);
  const pins = node('ol', 'studio-pins');
  const status = node('div', 'studio-status');
  status.setAttribute('role', 'status');
  const add = button('Add note', addNote);
  const submit = button('Send notes', sendNotes);
  critique.append(pins, note, add, submit, status);
  critique.onsubmit = (e) => { e.preventDefault(); addNote(); };
  pane.append(resize, exit, head, strip, choices, stage, critique);
  const dismissed = new Set();
  const drafts = new Map();
  const thumbs = new Map();
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting && target.dataset.src) {
        target.src = target.dataset.src;
        observer.unobserve(target);
      }
    }
  }, { root: strip });
  let id = null, engine, items = [], selected = null, version = 0, compare = false, before = 1, reload = 0;
  let open = false, inChat = false, stageKey, media, pinOverlay, region, marking = false, saving = false, loop = false;
  let width = Number(localStorage.getItem('studio-width')) || .46;
  const itemNow = () => items.find((item) => item.token === selected);
  const notes = () => drafts.get(selected) ?? [];
  const isNarrow = () => document.documentElement.classList.contains('narrow');
  const setWidth = (ratio) => {
    width = clamp(ratio, Math.min(.7, 340 / (chat.clientWidth || 1)), .7);
    chat.style.setProperty('--studio-width', `${width * 100}%`);
    resize.setAttribute('aria-valuenow', String(Math.round(width * 100)));
    localStorage.setItem('studio-width', String(width));
  };
  chat.style.setProperty('--studio-width', `${width * 100}%`);
  resize.onpointerdown = (e) => resize.setPointerCapture(e.pointerId);
  resize.onpointermove = (e) => {
    if (resize.hasPointerCapture(e.pointerId)) setWidth((chat.getBoundingClientRect().right - e.clientX) / chat.clientWidth);
  };
  resize.onkeydown = (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    setWidth(width + (e.key === 'ArrowLeft' ? .025 : -.025));
  };

  function act(name, item = itemNow()) {
    return item && api.studioAction(id, item.token, name);
  }

  function show(value, manual = false) {
    const hadFocus = pane.contains(document.activeElement);
    open = value;
    if (manual) dismissed.add(id);
    pane.hidden = !open;
    chat.classList.toggle('studio-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    if (open) draw();
    else {
      stage.replaceChildren();
      stageKey = null;
      if (hadFocus) toggle.focus();
    }
  }

  function select(token) {
    selected = token;
    region = null;
    version = 0;
    compare = false;
    marking = false;
    note.value = '';
    status.textContent = '';
    draw();
  }

  function update(next, live = false) {
    // Opens by itself only for something being made now (written in the last few minutes), never for old files a
    // reopened chat mentions; the Studio button's count shows those.
    const known = new Set(items.map((item) => item.token));
    const made = next.some((item) => !known.has(item.token) && (item.writing || item.recent));
    items = next;
    count.textContent = String(items.length);
    count.hidden = !items.length;
    if (!itemNow()) select(items.at(-1)?.token ?? null);
    else if (open) draw();
    if (live && made && !open && !dismissed.has(id)) show(true);
  }

  function context(next, nextEngine, visible) {
    const entering = visible && !inChat;
    inChat = visible;
    if (!visible) {
      if (open) show(false);
      return;
    }
    const changed = next !== id;
    const movedEngine = nextEngine !== engine;
    engine = nextEngine;
    if (changed) {
      id = next;
      update([]);
    }
    if ((changed || entering) && id) {
      const current = id;
      api.studioList(current).then((nextItems) => { if (id === current && inChat) update(nextItems, entering && !changed); });
    }
    if (!changed && open && movedEngine && !itemNow()) draw();
  }

  function forget(closedId) {
    dismissed.delete(closedId);
    for (const [token, queue] of drafts) if (queue[0]?.id === closedId) drafts.delete(token);
    if (closedId === id) { show(false); update([]); }
  }

  api.on('studio:items', (event) => { if (event.id === id && canUse()) update(event.items, true); });
  toggle.onclick = () => show(!open, true);
  chat.addEventListener('pointerdown', (e) => {
    if (open && isNarrow() && !pane.contains(e.target) && !toggle.contains(e.target)) {
      show(false, true);
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
  window.addEventListener('keydown', (e) => {
    if (!canUse()) return;
    if (e.metaKey && e.shiftKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      e.stopPropagation();
      show(!open, true);
    } else if (open && e.key === 'Escape') {
      e.stopPropagation();
      if (!pane.contains(e.target) || !e.target.value) show(false, true);
    } else if (open && media?.tagName === 'VIDEO' && !e.metaKey && !e.ctrlKey && !e.altKey &&
        [',', '.'].includes(e.key) && !e.target.closest('input, textarea, [contenteditable]')) {
      e.preventDefault();
      media.pause();
      // shortcut: video elements do not expose a frame rate, use the measured rate during playback or 30 fps before it plays.
      media.currentTime = clamp(media.currentTime + (e.key === '.' ? 1 : -1) * frameSeconds, 0, media.duration || 0);
    }
  }, true);

  function drawStrip() {
    const wanted = new Set(items.map((item) => item.token));
    for (const [token, old] of thumbs) {
      if (wanted.has(token)) continue;
      const video = old.querySelector('video');
      if (video) observer.unobserve(video);
      old.remove();
      thumbs.delete(token);
    }
    for (const item of items) {
      let thumb = thumbs.get(item.token);
      if (!thumb) {
        thumb = button('', () => select(item.token), 'studio-thumb');
        thumb.setAttribute('aria-label', nameOf(item));
        thumb.title = nameOf(item);
        thumbs.set(item.token, thumb);
        strip.append(thumb);
      }
      thumb.setAttribute('aria-pressed', String(item.token === selected));
      thumb.classList.toggle('writing', item.writing);
      if (thumb.dataset.revision === String(item.revision)) continue;
      thumb.dataset.revision = item.revision;
      if (item.kind === 'image' || item.kind === 'pdf') {
        const preview = image(item);
        preview.alt = '';
        preview.loading = 'lazy';
        thumb.replaceChildren(preview);
      } else if (item.kind === 'video') {
        const old = thumb.querySelector('video');
        if (old) observer.unobserve(old);
        const video = Object.assign(node('video'), { muted: true, preload: 'metadata' });
        video.dataset.src = mediaURL(item) + '#t=0.08';
        thumb.replaceChildren(video);
        observer.observe(video);
      } else thumb.replaceChildren(node('span', '', LABEL[item.kind]));
    }
  }

  function draw() {
    if (!open) return;
    const item = itemNow();
    head.hidden = choices.hidden = strip.hidden = critique.hidden = !item;
    drawStrip();
    if (!item) {
      stage.classList.remove('writing');
      stageKey = null;
      media = null;
      stage.replaceChildren(node('div', 'studio-empty'));
      stage.firstChild.append(pix(castSprite(engine ?? 'claude', 'idle')), node('p', '', 'Pictures, videos and pages this chat makes show up here while they are being made.'));
      return;
    }
    stage.classList.toggle('writing', Boolean(item.writing) && !item.missing); // the pixel scanline while it is being made
    const file = node('strong', '', nameOf(item));
    file.title = nameOf(item);
    const folder = node('div', 'studio-folder');
    folder.title = item.displayPath.slice(0, item.displayPath.lastIndexOf('/')) || '/';
    const split = Math.floor(folder.title.length / 2);
    folder.append(node('span', '', folder.title.slice(0, split)), node('span', '', folder.title.slice(split)));
    const detail = node('span', item.writing ? 'studio-live' : '', item.missing ? 'File unavailable' : `${item.writing ? 'writing… ' : ''}${sizeOf(item.size)}`);
    const actions = node('div', 'studio-actions');
    actions.append(button('Show in Finder', () => act('show')), button(item.kind === 'html' ? 'Open in browser' : 'Open', () => act('open')),
      button('Copy path', () => act('copy')), button('Remove', () => { drafts.delete(item.token); act('remove'); }));
    head.replaceChildren(file, folder, detail, actions);
    choices.replaceChildren();
    if (item.kind === 'image') {
      for (let i = 1; i <= item.versions; i++) {
        const pill = button(`v${i}`, () => { version = i; region = null; draw(); });
        pill.setAttribute('aria-pressed', String(version === i || (!version && i === item.latestVersion)));
        choices.append(pill);
      }
      if (item.versions > 1) choices.append(button(compare ? 'Exit compare' : 'Compare', () => {
        compare = !compare;
        if (compare) { version = version > 1 ? version : item.versions; before = 1; }
        region = null;
        draw();
      }));
      if (compare) {
        const pick = node('select');
        pick.setAttribute('aria-label', 'Before version');
        for (let i = 1; i <= item.versions; i++) pick.add(new Option(`Before v${i}`, i, false, before === i));
        pick.onchange = () => { before = Number(pick.value); draw(); };
        choices.append(pick);
      } else {
        const mark = button('Mark region', () => { marking = !marking; mark.setAttribute('aria-pressed', String(marking)); });
        mark.setAttribute('aria-pressed', String(marking));
        choices.append(mark);
      }
    } else if (item.kind === 'video') {
      const cycle = button('Loop', () => { loop = !loop; if (media) media.loop = loop; cycle.setAttribute('aria-pressed', String(loop)); });
      cycle.setAttribute('aria-pressed', String(loop));
      choices.append(cycle, node('span', '', 'Frame step  ,  .'));
    } else if (item.kind === 'html') choices.append(button('Reload', () => { reload++; drawStage(item); }));
    drawStage(item);
    renderNotes();
  }

  let frameSeconds = 1 / 30;
  function drawStage(item) {
    const key = [item.token, item.missing, version ? `v${version}` : `r${item.revision}`, compare, before, reload].join('/');
    if (stageKey === key) return;
    const previous = stageKey?.startsWith(item.token) && media instanceof HTMLMediaElement ? media : null;
    const time = previous?.currentTime || 0;
    const resume = previous && !previous.paused;
    stageKey = key;
    stage.replaceChildren();
    media = pinOverlay = null;
    if (item.missing && !version) { stage.append(node('p', 'studio-empty', 'Waiting for the file…')); return; }
    if (item.kind === 'image') {
      media = image(item, version);
      if (compare) {
        const wrap = node('div', 'studio-compare');
        wrap.append(image(item, before), media);
        const slider = Object.assign(node('input'), { type: 'range', min: 0, max: 100, value: 50 });
        slider.setAttribute('aria-label', 'Before and after');
        slider.oninput = () => wrap.style.setProperty('--cut', `${slider.value}%`);
        stage.append(wrap, slider);
      } else setupImage(media);
    } else if (item.kind === 'video' || item.kind === 'audio') {
      media = Object.assign(node(item.kind), { crossOrigin: 'anonymous', controls: true, src: mediaURL(item), loop: item.kind === 'video' && loop });
      if (time) media.addEventListener('loadedmetadata', () => { media.currentTime = Math.min(time, media.duration); if (resume) media.play().catch(() => {}); }, { once: true });
      if (item.kind === 'video') {
        const video = media;
        let last;
        video.addEventListener('seeking', () => { last = null; });
        video.addEventListener('pause', () => { last = null; });
        frameSeconds = 1 / 30;
        const measure = (_, frame) => {
          if (!video.isConnected) return;
          const elapsed = last && (frame.mediaTime - last.mediaTime) / (frame.presentedFrames - last.presentedFrames);
          if (elapsed > .008 && elapsed < .2 && !video.seeking && !video.paused) frameSeconds = elapsed;
          last = frame;
          video.requestVideoFrameCallback?.(measure);
        };
        video.requestVideoFrameCallback?.(measure);
      }
      stage.append(media);
    } else if (item.kind === 'html') {
      const frame = node('iframe');
      frame.setAttribute('sandbox', 'allow-scripts');
      frame.title = nameOf(item);
      frame.src = mediaURL(item, 0, reload);
      stage.append(frame);
    } else if (item.kind === 'md') {
      const page = node('div', 'studio-markdown prose msg-rose');
      stage.append(page);
      act('markdown', item).then((text) => { if (page.isConnected) page.append(text == null ? 'Preview unavailable.' : renderMarkdown(text)); });
    } else stage.append(image(item));
  }

  function setupImage(img) {
    const picture = node('div', 'studio-picture');
    const surface = node('div', 'studio-surface');
    pinOverlay = node('div', 'studio-regions');
    surface.append(img, pinOverlay);
    picture.append(surface);
    stage.append(picture);
    let gesture, zoom = 1, x = 0, y = 0;
    const move = () => { surface.style.transform = `translate(${x}px,${y}px) scale(${zoom})`; };
    const point = (e) => {
      const rect = img.getBoundingClientRect();
      return [clamp((e.clientX - rect.left) / rect.width, 0, 1), clamp((e.clientY - rect.top) / rect.height, 0, 1)];
    };
    surface.tabIndex = 0;
    surface.setAttribute('aria-label', 'Image. Enter to zoom. Drag to mark a region, or pan while zoomed.');
    const zoomImage = () => { zoom = zoom === 1 ? 2 : 1; x = y = 0; move(); };
    surface.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); zoomImage(); } };
    surface.onpointerdown = (e) => {
      if (e.button !== 0 || !img.naturalWidth) return;
      gesture = { sx: e.clientX, sy: e.clientY, x, y, point: point(e), mark: zoom === 1 || marking };
      surface.setPointerCapture(e.pointerId);
    };
    surface.onpointermove = (e) => {
      if (!gesture) return;
      const dx = e.clientX - gesture.sx, dy = e.clientY - gesture.sy;
      if (!gesture.moved && Math.hypot(dx, dy) < 4) return;
      gesture.moved = true;
      if (gesture.mark) {
        const [a, b] = gesture.point, [c, d] = point(e);
        region = [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];
        renderNotes();
      } else { x = gesture.x + dx; y = gesture.y + dy; move(); }
    };
    surface.onpointerup = () => { if (gesture && !gesture.moved) zoomImage(); gesture = null; };
    surface.onlostpointercapture = () => { gesture = null; };
  }

  const currentVersion = (item) => version || item.latestVersion;
  function renderNotes() {
    for (const el of [note, add]) el.disabled = saving;
    submit.disabled = saving || (!notes().length && !note.value.trim());
    submit.textContent = notes().length ? `Send ${notes().length} ${notes().length === 1 ? 'note' : 'notes'}` : 'Send notes';
    pins.replaceChildren(...notes().map(({ text }, i) => {
      const row = node('li', '', text);
      row.append(button('×', () => { notes().splice(i, 1); renderNotes(); }));
      row.lastChild.setAttribute('aria-label', `Remove note ${i + 1}`);
      return row;
    }));
    const rect = (box, label) => {
      const el = node('span', 'studio-region', label);
      const [x, y, right, bottom] = box.map((n) => 100 * n);
      Object.assign(el.style, { left: `${x}%`, top: `${y}%`, width: `${right - x}%`, height: `${bottom - y}%` });
      return el;
    };
    const item = itemNow();
    if (pinOverlay && item) pinOverlay.replaceChildren(...notes().flatMap((n, i) =>
      n.region && n.version === currentVersion(item) ? [rect(n.region, i + 1)] : []), ...(region ? [rect(region, '+')] : []));
  }
  note.oninput = renderNotes;
  note.onkeydown = (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    if (e.metaKey) sendNotes();
    else addNote();
  };

  function addNote() {
    const item = itemNow(), text = note.value.trim();
    if (!item || !text || saving) return false;
    try {
      const time = item.kind === 'video' && media ? media.currentTime : null;
      const data = (region || time != null) ? capture(media, region) : null;
      const queue = notes();
      queue.push({ id, text, time, data, region, version: currentVersion(item) });
      drafts.set(item.token, queue);
      note.value = '';
      region = null;
      status.textContent = '';
      renderNotes();
      return true;
    } catch { status.textContent = 'Wait for the preview to load before adding this note.'; return false; }
  }

  async function sendNotes() {
    if (saving || (note.value.trim() && !addNote())) return;
    const item = itemNow(), queued = notes().slice(), target = id;
    if (!item || !queued.length || !target) return;
    saving = true;
    renderNotes();
    try {
      const summaries = queued.map((n, i) => {
        const [x, y, right, bottom] = (n.region ?? []).map((p) => Math.round(p * 100));
        const at = n.time == null ? '' : `at ${Math.floor(Math.round(n.time * 10) / 600)}:${((Math.round(n.time * 10) % 600) / 10).toFixed(1).padStart(4, '0')} `;
        return `${i + 1}. ${n.region ? `[region ${x}–${right}% x, ${y}–${bottom}% y] ` : ''}${at}${n.version && n.version !== queued[0].version ? `[v${n.version}] ` : ''}${n.text}`;
      });
      const v = queued[0].version;
      const message = `Studio notes on ${item.displayPath}${v ? ` (v${v})` : ''}:\n${summaries.join('\n')}`;
      const files = [];
      for (const [i, n] of queued.entries()) {
        if (!n.data) continue;
        const saved = await api.filePaste({ name: `Studio note ${i + 1} - ${nameOf(item)}.png`, type: 'image/png', data: n.data });
        if (!saved?.ok) throw new Error('Attachment could not be saved.');
        files.push(saved);
      }
      const restore = () => { drafts.set(item.token, queued); if (selected === item.token) renderNotes(); };
      const result = await send(target, message, files, restore);
      if (!result) throw new Error('Message could not be sent.');
      drafts.delete(item.token);
      if (selected === item.token) status.textContent = result === 'queued' ? 'Queued for this chat.' : 'Sent to this chat.';
    } catch {
      if (selected === item.token) status.textContent = 'Could not send the notes. Try again.';
    } finally { saving = false; renderNotes(); }
  }

  return { context, forget, toggle: () => canUse() && show(!open, true) };
}
