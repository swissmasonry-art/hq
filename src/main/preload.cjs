const { contextBridge, ipcRenderer, webUtils } = require('electron');

const CHANNELS = new Set([
  'studio:items', 'conv:state', 'conv:init', 'conv:message-start', 'conv:delta', 'conv:chip', 'conv:chip-update', 'conv:run-end',
  'card:new', 'card:gone', 'usage', 'window:focus', 'open:conversation', 'ping', 'window:visible',
  'conv:todos', 'conv:tasks', 'conv:context', 'conv:report', 'conv:note', 'conv:failover', 'commands', 'speak', 'auto:changed', 'items:changed', 'menu', 'conv:think', 'ptt', 'speak:audio', 'speak:stop', 'term:data', 'term:exit',
]);

// Paths he picked, dropped or pasted in this window. Only these go with a message: this world is out of the page's
// reach, and a page cannot make a File with a path on disk.
const picked = new Set();
async function keepPicked(channel, ...args) {
  const file = await ipcRenderer.invoke(channel, ...args);
  if (file?.ok) picked.add(file.path);
  return file;
}

contextBridge.exposeInMainWorld('rose', {
  snapshot: () => ipcRenderer.invoke('snapshot'),
  attention: () => ipcRenderer.invoke('attention'),
  activity: () => ipcRenderer.invoke('activity:view'),
  setBusiness: (id) => ipcRenderer.invoke('business:set', id),
  setVoice: (on) => ipcRenderer.invoke('voice:set', on),
  listConversations: (biz, limit, archived) => ipcRenderer.invoke('conv:list', biz, limit, archived),
  convMenu: (payload) => ipcRenderer.invoke('conv:menu', payload),
  rename: (payload) => ipcRenderer.invoke('conv:rename', payload),
  search: (biz, text) => ipcRenderer.invoke('conv:search', biz, text),
  rewind: (payload) => ipcRenderer.invoke('conv:rewind', payload),
  setModel: (name) => ipcRenderer.invoke('model:set', name),
  setCodexModel: (name) => ipcRenderer.invoke('codexModel:set', name),
  setPerm: (mode) => ipcRenderer.invoke('perm:set', mode),
  setEngine: (name) => ipcRenderer.invoke('engine:set', name),
  setTabs: (tabs) => ipcRenderer.invoke('tabs:set', tabs),
  speakStop: () => ipcRenderer.invoke('speak:stop'),
  studioList: (id) => ipcRenderer.invoke('studio:list', id),
  studioAction: (id, token, action) => ipcRenderer.invoke('studio:action', id, token, action),
  fileRead: (file) => ipcRenderer.invoke('file:read', file),
  filePaste: (picture) => keepPicked('file:paste', picture),
  fileVideo: (file, type) => picked.has(file) ? keepPicked('file:video', file, type) : null,
  fileThumb: (file) => ipcRenderer.invoke('file:thumb', file),
  fileShow: (file) => ipcRenderer.invoke('file:show', file),
  viewOpen: (target) => ipcRenderer.invoke('view:open', target),
  connectorRetry: (name) => ipcRenderer.invoke('connector:retry', name),
  autoView: () => ipcRenderer.invoke('auto:view'),
  autoSet: (id, patch) => ipcRenderer.invoke('auto:set', id, patch),
  autoAdd: (payload) => ipcRenderer.invoke('auto:add', payload),
  autoRemove: (id) => ipcRenderer.invoke('auto:remove', id),
  autoRun: (id) => ipcRenderer.invoke('auto:run', id),
  doctorRun: () => ipcRenderer.invoke('doctor:run'),
  doctorFix: (action) => ipcRenderer.invoke('doctor:fix', action),
  loginSet: (on) => ipcRenderer.invoke('login:set', on),
  motionSet: (full) => ipcRenderer.invoke('motion:set', full),
  phoneSet: (on) => ipcRenderer.invoke('phone:set', on),
  phoneRenew: () => ipcRenderer.invoke('phone:renew'),
  pathFor: (file) => {
    const at = webUtils.getPathForFile(file);
    if (at) picked.add(at);
    return at;
  },
  history: (id, biz) => ipcRenderer.invoke('conv:history', id, biz),
  failoverOf: (id) => ipcRenderer.invoke('conv:failover', id),
  localStatus: (fresh = false) => ipcRenderer.invoke('local:status', Boolean(fresh)),
  setActive: (id) => ipcRenderer.invoke('conv:active', id),
  send: (payload) => ipcRenderer.invoke('conv:send', { ...payload, files: (Array.isArray(payload?.files) ? payload.files : []).filter((f) => picked.has(f?.path)) }),
  stop: (id) => ipcRenderer.invoke('conv:stop', id),
  continueOn: (payload) => ipcRenderer.invoke('conv:continue', payload),
  answer: (payload) => ipcRenderer.invoke('card:answer', payload),
  openExternal: (url) => ipcRenderer.invoke('link:open', url),
  setEffort: (level) => ipcRenderer.invoke('effort:set', level),
  micStatus: () => ipcRenderer.invoke('mic:status'),
  micAsk: () => ipcRenderer.invoke('mic:ask'),
  micTranscribe: (wav) => ipcRenderer.invoke('mic:transcribe', wav),
  termOpen: (payload) => ipcRenderer.invoke('term:open', payload),
  termInput: (id, data) => ipcRenderer.invoke('term:input', id, data),
  termResize: (id, cols, rows) => ipcRenderer.invoke('term:resize', id, cols, rows),
  termClose: (id) => ipcRenderer.invoke('term:close', id),
  pttStart: () => ipcRenderer.invoke('ptt:start'),
  pttStop: () => ipcRenderer.invoke('ptt:stop'),
  pttCancel: () => ipcRenderer.invoke('ptt:cancel'),
  on(channel, callback) {
    if (!CHANNELS.has(channel)) return;
    ipcRenderer.on(channel, (_event, payload) => callback(payload));
  },
});
