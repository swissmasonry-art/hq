import { hasPix, pix } from './pix.js';
import { castSprite, roomSprite } from './sprites.js';

const word = /[\p{L}\p{N}]/u;

// Keep the best alignment ending at each letter. A later word start can beat an earlier match inside a word.
export function fuzzyMatch(label, query) {
  const letters = [...label];
  let previous = [];
  for (const [step, wanted] of [...query.trim()].entries()) {
    let best = null;
    const current = [];
    for (const [index, letter] of letters.entries()) {
      const adjacent = previous[index - 1];
      if (adjacent && (!best || adjacent.score > best.score)) best = adjacent;
      if (letter.toLowerCase() !== wanted.toLowerCase() || (step && !best)) continue;
      const run = adjacent && adjacent.score + 5 >= best.score;
      const before = run ? adjacent : best;
      const start = index === 0 || !word.test(letters[index - 1]);
      current[index] = { index, before, score: (before?.score ?? -index * 0.01) + 1 + (start ? 8 : 0) + (run ? 5 : 0) };
    }
    if (!current.length) return null;
    previous = current;
  }
  let best = previous.reduce((a, b) => !a || b.score > a.score ? b : a, null);
  const score = (best?.score ?? 0) - letters.length * 0.01;
  const indices = [];
  for (; best; best = best.before) indices.push(best.index);
  return { score, indices: indices.reverse() };
}

export function highlightMatch(label, indices) {
  const matched = new Set(indices);
  const parts = [];
  for (const [index, letter] of [...label].entries()) {
    const highlight = matched.has(index);
    const last = parts.at(-1);
    if (last?.highlight === highlight) last.text += letter;
    else parts.push({ text: letter, highlight });
  }
  return parts;
}

export function paletteGroups({ recent, chats, rooms, engines, actions }, query, contentHits = []) {
  if (!query.trim()) return [['Recent', recent.slice(0, 6)], ['Actions', actions]].filter(([, rows]) => rows.length);
  const results = (rows) => rows.flatMap((row) => {
    const match = fuzzyMatch(row.label, query);
    return match ? [{ ...row, ...match }] : [];
  }).sort((a, b) => b.score - a.score);
  const byId = new Map(chats.map((row) => [row.id, row]));
  for (const hit of contentHits) if (!byId.has(hit.id)) byId.set(hit.id, hit);
  const titles = results([...byId.values()]);
  const seen = new Set(titles.map((row) => row.id));
  for (const hit of contentHits) {
    if (seen.has(hit.id)) continue;
    titles.push(hit);
    seen.add(hit.id);
  }
  return [['Chats', titles], ['Rooms', results(rooms)], ['Engines', results(engines)], ['Actions', results(actions)]]
    .filter(([, rows]) => rows.length);
}

function make(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text != null) el.textContent = text;
  return el;
}

export function initPalette(ctx) {
  const { S } = ctx;
  const dialog = make('dialog', 'palette-overlay');
  dialog.setAttribute('aria-label', 'Command palette');
  const panel = make('div', 'palette-panel');
  const input = make('input', 'palette-query');
  input.placeholder = 'Search chats, rooms, engines, actions…';
  input.autofocus = true;
  input.spellcheck = false;
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-label', input.placeholder);
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-expanded', 'true');
  const list = make('div', 'palette-results');
  list.id = 'palette-results';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Commands');
  input.setAttribute('aria-controls', list.id);
  const status = make('div', 'palette-status');
  status.setAttribute('role', 'status');
  panel.append(input, list, status);
  dialog.append(panel);
  document.body.append(dialog);

  const opened = new Map();
  function remember(id, biz, title) {
    opened.delete(id);
    opened.set(id, { id, biz, title, at: Date.now() });
    if (opened.size > 6) opened.delete(opened.keys().next().value);
  }

  function chatRow(chat) {
    const { id, biz, at } = chat;
    const label = chat.title || 'Chat';
    return { id, label, hint: [ctx.bizName(biz), at && ctx.whenLabel(at)].filter(Boolean).join(' · '),
      mark: castSprite(S.picked.get(id) ?? S.chatEngine.get(id) ?? chat.engine ?? 'claude', 'idle'),
      run: () => { ctx.setBiz(biz); ctx.openConversation(id, label, chat); },
    };
  }

  function entries() {
    const cached = Object.values(S.lists).flat();
    const tabs = S.tabs.filter((tab) => !tab.term).reverse();
    const chats = new Map(tabs.map((chat) => [chat.id, chat]));
    for (const chat of cached) chats.set(chat.id, chat);
    const recent = new Set([...opened.keys()].reverse());
    for (const chat of [...tabs, ...cached.sort((a, b) => b.at - a.at)]) recent.add(chat.id);

    const action = (label, run, hint = '', mark = roomSprite(S.biz)) => ({ id: label, label, hint, mark, run });
    const studio = ctx.toggleStudio;
    const mode = (perm) => ctx.PERM_LABELS[perm][0].split(':')[0];
    const actions = [
      action('New chat', () => ctx.startBlank(), '⌘T'),
      ...ctx.TERMS.filter(([kind]) => kind !== 'local' && (!S.allowed || S.allowed.has(kind))).map(([kind, label, command]) =>
        action(`New terminal · ${label}`, () => ctx.openTerminal(kind), command, kind === 'shell' ? '$' : castSprite(kind, 'idle'))),
      action('Live map', ctx.toggleMap, '⌘L'),
      action('Automations', ctx.toggleAuto, '⌘J'),
      action('Doctor', ctx.openDoctor),
      ...(studio ? [action('Studio', () => studio(), '⌘⇧S')] : []),
      action(S.voiceOn ? 'Voice off' : 'Voice on', ctx.toggleVoice),
      action(`Mode: ${mode(ctx.PERM_NEXT[S.perm] ?? 'full')}`, ctx.cyclePerm, mode(S.perm ?? 'full')),
      { ...action('Stop this chat', ctx.stopChat, '⌘.'), disabled: S.screen !== 'chat' || !ctx.isRunning(S.activeId) },
      action('Close tab', () => ctx.closeTab(), '⌘W'),
      action('Back to start', ctx.backToStart, '⌘0'),
      ...ctx.hints.map(({ label, text }) => action(label, (newTab) => {
        if (newTab) ctx.startBlank();
        else if (S.screen === 'term') ctx.backToStart();
        ctx.fillComposer(text);
      })),
    ];
    return {
      recent: [...recent].slice(0, 6).map((id) => chatRow(chats.get(id) ?? opened.get(id))),
      chats: [...chats.values()].map(chatRow),
      rooms: S.businesses.map(({ id, name }) => ({ id, label: name, hint: id === S.biz ? 'Current room' : '', mark: roomSprite(id),
        run: (newTab) => { if (newTab) { ctx.setBiz(id); ctx.startBlank(); } else ctx.switchBusiness(id); },
      })),
      engines: ctx.ENGINES.filter(([id]) => !S.allowed || S.allowed.has(id)).map(([id, label]) => ({ id, label, mark: castSprite(id, 'idle'),
        hint: id === ctx.engineFor(S.screen === 'chat' ? S.activeId : null) ? 'Selected' : '',
        run: (newTab) => { if (newTab) ctx.startBlank(); ctx.pickEngine(id); },
      })),
      actions,
    };
  }

  let rows = [];
  let active = -1;
  let timer;
  let searchVersion = 0;
  function select(index) {
    const previous = rows[active]?.node;
    previous?.setAttribute('aria-selected', 'false');
    previous?.querySelector('.pix')?.classList.remove('live');
    active = index;
    const current = rows[active]?.node;
    if (!current) { input.removeAttribute('aria-activedescendant'); return; }
    current.setAttribute('aria-selected', 'true');
    current.querySelector('.pix')?.classList.add('live');
    input.setAttribute('aria-activedescendant', current.id);
    current.scrollIntoView({ block: 'nearest' });
  }

  function render(query, hits = [], keepSelection = false) {
    const prior = keepSelection ? rows[active] : null;
    const groups = paletteGroups(entries(), query, hits.map(chatRow));
    rows = [];
    active = -1;
    list.replaceChildren(...groups.map(([group, items]) => {
      const section = make('div', 'palette-group');
      section.setAttribute('role', 'group');
      section.setAttribute('aria-label', group);
      const heading = make('div', 'palette-heading', group);
      heading.setAttribute('aria-hidden', 'true');
      section.append(heading);
      for (const item of items) {
        const node = make('div', 'palette-row');
        node.dataset.index = rows.length;
        node.id = `palette-option-${rows.length}`;
        node.setAttribute('role', 'option');
        node.setAttribute('aria-selected', 'false');
        if (item.disabled) node.setAttribute('aria-disabled', 'true');
        const mark = hasPix(item.mark) ? pix(item.mark, 'palette-mark', false) : make('span', 'palette-mark', item.mark === '$' ? '$' : '›');
        mark.setAttribute('aria-hidden', 'true');
        const name = make('span', 'palette-label');
        for (const part of highlightMatch(item.label, item.indices ?? [])) {
          name.append(part.highlight ? make('mark', '', part.text) : part.text);
        }
        node.append(mark, name, make('small', 'palette-hint', item.hint));
        section.append(node);
        rows.push({ node, item, group });
      }
      return section;
    }));
    status.textContent = rows.length ? '' : 'No matching commands.';
    list.scrollTop = 0;
    const index = prior ? rows.findIndex(({ group, item }) => group === prior.group && item.id === prior.item.id) : -1;
    select(rows.length ? Math.max(0, index) : -1);
  }

  function update() {
    clearTimeout(timer);
    const version = ++searchVersion;
    const query = input.value.trim();
    const biz = S.biz;
    render(query);
    if (query.length < 3) return;
    timer = setTimeout(async () => {
      const hits = await window.rose.search(biz, query).catch(() => []);
      if (dialog.open && version === searchVersion && biz === S.biz && hits.length) render(query, hits, true);
    }, 200);
  }

  function close() {
    clearTimeout(timer);
    searchVersion++;
    dialog.close();
    rows = [];
    active = -1;
    list.replaceChildren();
  }

  function run(index, newTab) {
    const row = rows[index]?.item;
    if (!row || row.disabled) return;
    close();
    row.run(newTab);
  }

  list.addEventListener('pointermove', (e) => {
    const index = e.target.closest('.palette-row')?.dataset.index;
    if (index != null && Number(index) !== active) select(Number(index));
  });
  list.addEventListener('pointerdown', (e) => { if (e.target.closest('.palette-row')) e.preventDefault(); });
  dialog.addEventListener('click', (e) => {
    e.stopPropagation();
    if (e.target === dialog) close();
    else {
      const index = e.target.closest('.palette-row')?.dataset.index;
      if (index != null) run(Number(index), e.metaKey);
    }
  });
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  input.addEventListener('input', update);
  dialog.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.isComposing) return;
    if (!['Escape', 'ArrowUp', 'ArrowDown', 'Tab', 'Enter'].includes(e.key)) return;
    e.preventDefault();
    if (e.key === 'Escape') close();
    else if (e.key === 'Enter') run(active, e.metaKey);
    else if (rows.length && e.key === 'Tab') {
      const first = rows.flatMap((row, i) => row.group !== rows[i - 1]?.group ? [i] : []);
      const group = first.findIndex((i) => rows[i].group === rows[active].group);
      select(first[(group + (e.shiftKey ? -1 : 1) + first.length) % first.length]);
    } else if (rows.length) select((active + (e.key === 'ArrowUp' ? -1 : 1) + rows.length) % rows.length);
  });

  window.addEventListener('keydown', (e) => {
    if (!e.metaKey || e.altKey || e.ctrlKey || e.shiftKey || !['k', 'p'].includes(e.key)) return;
    if (e.key === 'p' && e.target.closest?.('#term, .tab.is-term')) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    if (dialog.open) { close(); return; }
    input.value = '';
    dialog.showModal();
    update();
  }, { capture: true });

  return { remember };
}
