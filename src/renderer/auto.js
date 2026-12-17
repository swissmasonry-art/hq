// Automations panel: what runs by itself, what it costs, what happened.
const make = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};
const button = (label, cls, onClick) => {
  const b = make('button', cls, label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
};
const when = (ms) => new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(ms);

const STATUS = { fatto: 'Done', problemi: 'Needs a look', partita: 'Started', in_corso: 'Running', finita: 'Finished', fermata: 'Stopped', errore: 'Error', saltata: 'Skipped' };

let panel = null;
let ctx = null; // { businesses, biz, openConversation }

export const isAutoOpen = () => Boolean(panel && !panel.hidden);

function section(title, ...nodes) {
  const box = make('section', 'auto-sec');
  box.append(make('div', 'label', title), ...nodes);
  return box;
}

function bullets(title, list) {
  if (!list?.length) return [];
  const ul = make('ul', 'auto-list');
  ul.append(...list.slice(0, 12).map((t) => make('li', '', t)));
  return [make('div', 'auto-sub', `${title} (${list.length})`), ul];
}

function digestBox(view) {
  const d = view.digest;
  const go = button('Run now', 'auto-btn ghost', () => runJob('digest'));
  go.dataset.run = 'digest';
  if (!d) return section('Digest', make('p', 'auto-note', 'No digest yet.'), go);
  return section(`Digest · ${when(d.at)}`, ...bullets('Done', d.done), ...bullets('Waiting for your yes', d.waiting), ...bullets('Open', d.open), go);
}

const LEVEL_WORD = { green: 'OK', yellow: 'Look', red: 'Fix', skip: 'Not checked' };
const FIX_LABEL = { 'rebuild-ptt': 'Rebuild', 'restart-tts': 'Restart voice', 'reconnect-phone': 'Reconnect', 'fix-state-perms': 'Make private' };

// Doctor: every check with its colour, a one-line fix, and a button when the fix is safe to run from here.
function doctorBox(view) {
  const rows = (view.doctor?.checks ?? []).map((c) => {
    const level = c.level ?? (c.ok ? 'green' : 'red'); // checks saved by an older build have only ok
    const row = make('div', `auto-check lv-${level}`);
    row.dataset.check = c.id ?? c.name;
    const text = make('div', 'auto-check-text');
    text.append(make('span', '', c.name), make('small', '', c.note));
    if (c.fix && level !== 'green') text.append(make('small', 'auto-fix', c.fix));
    const dot = make('i');
    dot.setAttribute('aria-label', LEVEL_WORD[level] ?? level);
    row.append(dot, text);
    if (c.action && level !== 'green') {
      const fix = button(FIX_LABEL[c.action] ?? 'Fix', 'auto-btn ghost', async () => {
        fix.disabled = true;
        fix.textContent = 'Working…';
        const res = await window.rose.doctorFix(c.action);
        fix.textContent = res?.note ?? 'Done';
        refreshAuto();
      });
      row.append(fix);
    }
    return row;
  });
  const go = button('Check now', 'auto-btn ghost', async () => { go.disabled = true; go.textContent = 'Checking…'; await window.rose.doctorRun(); refreshAuto(); });
  go.dataset.run = 'doctor';
  for (const name of view.failed) {
    const row = make('div', 'auto-check lv-yellow');
    const retry = button('Reconnect', 'auto-btn ghost', async () => {
      const res = await window.rose.connectorRetry(name);
      if (res.ok) await window.rose.doctorRun(); else retry.textContent = res.note;
      refreshAuto();
    });
    const text = make('div', 'auto-check-text');
    text.append(make('span', '', name));
    row.append(make('i'), text, retry);
    rows.push(row);
  }
  const title = view.doctor ? `Doctor · ${when(view.doctor.at)}` : 'Doctor';
  const box = section(title, ...(rows.length ? rows : [make('p', 'auto-note', 'Never checked.')]), go);
  box.id = 'doctorBox';
  return box;
}

// The menu's Doctor: open the panel on it and run the checks.
export async function openDoctor() {
  openAuto();
  await window.rose.doctorRun();
  await refreshAuto();
  document.getElementById('doctorBox')?.scrollIntoView({ block: 'start' });
}

function routineRow(r) {
  const row = make('div', 'auto-row');
  row.dataset.routine = r.name;
  const toggle = make('input');
  toggle.type = 'checkbox';
  toggle.checked = r.on;
  toggle.setAttribute('aria-label', `${r.name} on`);
  toggle.addEventListener('change', () => { window.rose.autoSet(r.id, { on: toggle.checked }); });
  const name = make('div', 'auto-name');
  name.append(make('span', '', r.name), make('small', '', r.local ? 'Local, zero credits' : `Asks HQ · ${ctx.businesses.find((b) => b.id === r.biz)?.name ?? r.biz} · uses the plan`));
  row.append(toggle, name);
  if (r.at) {
    const at = make('input', 'auto-time');
    at.type = 'time';
    at.value = r.at;
    at.setAttribute('aria-label', `Time for ${r.name}`);
    at.addEventListener('change', () => { if (at.value) window.rose.autoSet(r.id, { at: at.value }); });
    row.append(at);
  } else {
    row.append(make('span', 'auto-every', r.every >= 60 ? `Every ${r.every / 60} h` : `Every ${r.every} min`));
  }
  row.append(button('Run', 'auto-btn ghost', () => runJob(r.id)));
  if (!r.local) row.append(button('Remove', 'auto-btn ghost', async () => { await window.rose.autoRemove(r.id); refreshAuto(); }));
  return row;
}

function addForm() {
  const form = make('form', 'auto-form');
  form.id = 'autoAdd';
  const name = make('input');
  name.placeholder = 'Name';
  name.setAttribute('aria-label', 'Job name');
  const at = make('input', 'auto-time');
  at.type = 'time';
  at.value = '15:00';
  at.setAttribute('aria-label', 'Time');
  const biz = make('select');
  biz.setAttribute('aria-label', 'Business');
  for (const b of ctx.businesses) {
    const o = make('option', '', b.name);
    o.value = b.id;
    biz.append(o);
  }
  biz.value = ctx.biz();
  const text = make('textarea');
  text.rows = 2;
  text.placeholder = 'What I ask HQ every day';
  text.setAttribute('aria-label', 'Job text');
  form.append(name, at, biz, text, make('button', 'auto-btn', 'Add'));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await window.rose.autoAdd({ name: name.value, at: at.value, biz: biz.value, prompt: text.value });
    if (res?.ok) { name.value = ''; text.value = ''; refreshAuto(); } // the form itself stays (see refreshAuto)
  });
  return form;
}

function logBox(view) {
  const rows = view.log.map((e) => {
    const row = make(e.conv ? 'button' : 'div', 'auto-log');
    if (e.conv) {
      row.type = 'button';
      row.addEventListener('click', () => { closeAuto(); ctx.openConversation(e.conv, e.biz, e.name); });
    }
    const cost = e.tokens != null ? `${Math.round(e.tokens / 1000)}k tokens · ${Math.round((e.ms ?? 0) / 1000)} s` : e.conv ? '' : 'Zero tokens';
    row.append(make('time', 'num', when(e.at)), make('span', '', e.name), make('small', '', [STATUS[e.status] ?? e.status, e.note, cost].filter(Boolean).join(' · ')));
    return row;
  });
  return section('History', ...(rows.length ? rows : [make('p', 'auto-note', 'Nothing yet.')]));
}

function check(label, on, change) {
  const row = make('label', 'auto-row plain');
  const box = make('input');
  box.type = 'checkbox';
  box.checked = on;
  box.addEventListener('change', () => change(box.checked));
  row.append(box, make('span', '', label));
  return row;
}

function startBox(view, login, motion) {
  return section('Startup',
    check('Open HQ when I turn on the Mac', login, (on) => window.rose.loginSet(on)),
    check('Animate the characters even with the Mac\'s Reduce Motion on', motion, (on) => window.rose.motionSet(on)),
    make('p', 'auto-note', 'Automations run as long as HQ is open, even with the window closed. Animations rest when nobody is at the Mac.'));
}

function phoneBox(p) {
  if (!p.ready) return section('Phone', make('p', 'auto-note', 'The phone bridge is not published yet.'));
  const row = make('label', 'auto-row plain');
  const box = make('input');
  box.type = 'checkbox';
  box.id = 'phoneOn';
  box.checked = p.on;
  box.addEventListener('change', async () => { await window.rose.phoneSet(box.checked); refreshAuto(); });
  row.append(box, make('span', '', p.on ? (p.online ? 'Bridge active' : 'Connecting to the bridge…') : 'Use HQ from your phone'));
  const nodes = [row];
  if (p.on) {
    const img = make('img', 'auto-qr');
    img.src = URL.createObjectURL(new Blob([p.qr], { type: 'image/svg+xml' }));
    img.alt = 'Code to scan with your phone';
    nodes.push(img, make('p', 'auto-pin num', `PIN ${p.pin}`), make('p', 'auto-note', `Scan with the camera, enter the PIN, then Add to Home Screen. Do not keep the code and PIN in the same place.${p.lastSeen ? ` Last seen: ${when(p.lastSeen)}.` : ''}`),
      button('New code', 'auto-btn ghost', async () => { await window.rose.phoneRenew(); refreshAuto(); }));
  }
  return section('Phone', ...nodes);
}

async function runJob(id) {
  await window.rose.autoRun(id);
  refreshAuto();
}

export async function refreshAuto() {
  if (!isAutoOpen()) return;
  const { view, login, phone, motion } = await window.rose.autoView();
  // The form for a new job stays as it is (what he typed, his place in it): a refresh replaces what is around it.
  const kept = panel.querySelector('#autoAdd');
  const held = kept?.contains(document.activeElement) ? document.activeElement : null;
  const caret = held?.selectionStart != null ? [held.selectionStart, held.selectionEnd] : null;
  const head = make('header', 'auto-head');
  head.append(make('h1', '', 'Automations'), button('Close', 'auto-btn ghost', closeAuto));
  const body = make('div', 'auto-cols');
  const left = make('div', 'auto-col');
  left.append(section('Jobs', ...view.routines.map(routineRow), kept ?? addForm()), logBox(view));
  const right = make('div', 'auto-col');
  right.append(phoneBox(phone), digestBox(view), doctorBox(view), startBox(view, login, motion));
  body.append(left, right);
  const keep = panel.scrollTop;
  panel.replaceChildren(head, body);
  panel.scrollTop = keep;
  if (held) { held.focus({ preventScroll: true }); if (caret) held.setSelectionRange(...caret); } // moving the form let go of it
}

// A job finishing must not wipe what is being typed: the form for a new job is kept through every refresh.
export function autoChanged() {
  refreshAuto();
}

export function initAuto(given) {
  ctx = given;
  panel = document.getElementById('autoPanel');
}

export function openAuto() {
  panel.hidden = false;
  refreshAuto();
}

export function closeAuto() {
  if (panel) panel.hidden = true;
}
