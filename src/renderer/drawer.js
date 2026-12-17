// Side panel: a file and what changed in it. Text goes in as text, never as HTML.
const make = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};
const button = (label, onClick) => {
  const b = make('button', 'auto-btn ghost', label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
};

function diffView({ old, next }) {
  const pre = make('pre', 'drawer-diff');
  for (const line of old ? old.split('\n') : []) pre.append(make('span', 'del', `- ${line}\n`));
  for (const line of next ? next.split('\n') : []) pre.append(make('span', 'add', `+ ${line}\n`));
  return pre;
}

export function closeDrawer() {
  document.getElementById('drawer').hidden = true;
}

export async function openDrawer(item) {
  const box = document.getElementById('drawer');
  const head = make('header', 'drawer-head');
  const acts = make('div', 'drawer-acts');
  if (/\.html?$/i.test(item.file)) acts.append(button('Open', () => window.rose.viewOpen(item.file)));
  acts.append(button('Show in Finder', () => window.rose.fileShow(item.file)), button('Close', closeDrawer));
  head.append(make('div', 'drawer-name', item.file.split('/').pop()), acts);
  const body = make('div', 'drawer-body');
  if (item.diff) body.append(make('div', 'label', 'Changes'), diffView(item.diff));
  const res = await window.rose.fileRead(item.file);
  if (!res.ok) body.append(make('p', 'auto-note', res.note));
  else if (res.kind === 'image') {
    const img = make('img', 'drawer-img');
    img.src = URL.createObjectURL(new Blob([res.bytes], { type: res.mime }));
    img.alt = item.file.split('/').pop();
    body.append(img);
  } else body.append(make('div', 'label', 'File'), make('pre', 'drawer-text', res.text));
  box.replaceChildren(head, body);
  box.hidden = false;
}
