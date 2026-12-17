// Attachments: shared by the window, the Mac's main process and the phone page (phone/build.sh copies it).
// Every file reaches the engine as a path on disk, listed under his words; a picture also goes inline, where the engine sees it.
export const DEFAULT_TEXT = 'Look at this attachment.';
export const FILES_MAX = 50; // per message
export const UPLOAD_MAX = 25 * 1024 * 1024;
export const VIDEO_MAX = 1024 * 1024 * 1024;
export const VIDEO_PART_BYTES = 450000; // 600 KB in base64, under the relay's 1.5 MB after sealing
const MARK = '\n\nAttached files:\n';
const API_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const TYPE_OF_EXT = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };

export const extOf = (name = '') => /\.([a-z0-9]{1,5})$/i.exec(String(name))?.[1]?.toLowerCase() ?? '';

// A picture in a format every engine reads inline. HEIC and the rest are converted on the Mac first (main/attach.js).
export const imageType = (name, type) => (API_TYPES.has(type) ? type : TYPE_OF_EXT[extOf(name)] ?? null);
export const isVideo = (name, type) => /^video\//i.test(type ?? '') || /\.(mov|mp4|m4v|hevc)$/i.test(name ?? '');

// His words, then the files: what the engine reads and what the session keeps.
export const attachText = (text, paths) => (paths.length ? `${text || DEFAULT_TEXT}${MARK}${paths.map((p) => `- ${p}`).join('\n')}` : text);

// Back again, for the chat view: his words (nothing when he sent only files) and the files as their own chips.
export function splitAttached(text) {
  const t = String(text ?? '');
  const at = t.lastIndexOf(MARK);
  if (at < 0) return { text: t, files: [] };
  const lines = t.slice(at + MARK.length).split('\n');
  if (lines.some((l) => !l.startsWith('- '))) return { text: t, files: [] };
  const body = t.slice(0, at);
  return { text: body === DEFAULT_TEXT ? '' : body, files: lines.map((l) => ({ path: l.slice(2), name: l.slice(2).slice(l.slice(2).lastIndexOf('/') + 1) })) };
}

// A chat that starts with a file and no words is named after the file.
export const titleFor = (text, names) => (text || (names.length ? names.join(', ') : DEFAULT_TEXT));

export const sizeLabel = (bytes) => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
};
