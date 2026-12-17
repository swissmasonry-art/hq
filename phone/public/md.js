// Markdown to DOM from marked.lexer tokens. Text only ever goes through textContent.
import { marked } from './vendor/marked.esm.js';

const safeHref = (href) => {
  try {
    const url = new URL(href);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch { return null; }
};

const el = (tag, text) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  return node;
};

function inline(tokens = [], parent) {
  for (const t of tokens) {
    switch (t.type) {
      case 'strong': case 'em': case 'del': {
        const node = el(t.type === 'del' ? 's' : t.type);
        inline(t.tokens, node);
        parent.append(node);
        break;
      }
      case 'codespan': parent.append(el('code', t.text)); break;
      case 'br': parent.append(el('br')); break;
      case 'link': {
        const href = safeHref(t.href);
        if (!href) { inline(t.tokens, parent); break; }
        const a = el('a');
        a.href = href;
        a.dataset.external = '1';
        inline(t.tokens, a);
        parent.append(a);
        break;
      }
      case 'image': {
        const href = safeHref(t.href);
        if (!href) { parent.append(t.text || ''); break; }
        const a = el('a', t.text || href);
        a.href = href;
        a.dataset.external = '1';
        parent.append(a);
        break;
      }
      case 'text':
        if (t.tokens) inline(t.tokens, parent);
        else parent.append(t.text);
        break;
      case 'checkbox': parent.append(t.checked ? '☑ ' : '☐ '); break;
      default: parent.append(t.text ?? t.raw ?? '');
    }
  }
}

function block(t) {
  switch (t.type) {
    case 'space': return null;
    case 'heading': {
      const node = el(`h${Math.min(t.depth, 4)}`);
      inline(t.tokens, node);
      return node;
    }
    case 'paragraph': {
      const node = el('p');
      inline(t.tokens, node);
      return node;
    }
    case 'text': {
      const node = el('p');
      if (t.tokens) inline(t.tokens, node); else node.textContent = t.text;
      return node;
    }
    case 'list': {
      const node = el(t.ordered ? 'ol' : 'ul');
      if (t.ordered && t.start > 1) node.start = t.start;
      for (const item of t.items) {
        const li = el('li');
        for (const child of item.tokens ?? []) {
          if (child.type === 'text' || child.type === 'checkbox') inline([child], li);
          else { const n = block(child); if (n) li.append(n); }
        }
        node.append(li);
      }
      return node;
    }
    case 'code': {
      const pre = el('pre');
      pre.append(el('code', t.text));
      return pre;
    }
    case 'blockquote': {
      const node = el('blockquote');
      for (const child of t.tokens ?? []) { const n = block(child); if (n) node.append(n); }
      return node;
    }
    case 'hr': return el('hr');
    case 'table': {
      const wrap = el('div');
      wrap.className = 'md-table';
      const table = el('table');
      const cell = (tag, c) => {
        const node = el(tag);
        if (c.align) node.style.textAlign = c.align;
        inline(c.tokens, node);
        return node;
      };
      const head = el('tr');
      for (const c of t.header) head.append(cell('th', c));
      const thead = el('thead');
      thead.append(head);
      const tbody = el('tbody');
      for (const row of t.rows) {
        const tr = el('tr');
        for (const c of row) tr.append(cell('td', c));
        tbody.append(tr);
      }
      table.append(thead, tbody);
      wrap.append(table);
      return wrap;
    }
    default: return el('p', t.text ?? t.raw ?? '');
  }
}

export function renderMarkdown(text) {
  const frag = document.createDocumentFragment();
  for (const token of marked.lexer(text)) {
    const node = block(token);
    if (node) frag.append(node);
  }
  return frag;
}
