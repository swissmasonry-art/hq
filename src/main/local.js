// First-class Local engine router for HQ: MSI interactive lead -> Dell recovery/review -> Mac low-load last reserve.
// Uses existing fleet config & tooling (~/claude-os-v2/state/fleet.json, local_do.py, Ollama /api/tags & /v1/messages),
// tracks node/model/capability explicitly, and refuses silent tool faking on text-only backends.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { query } from '@anthropic-ai/claude-agent-sdk';
import { localNet, osRoot } from './env.js';

const execFileAsync = promisify(execFile);

export const LOCAL_NODES = ['msi', 'dell', 'mac'];
export const NODE_ROLES = { msi: 'lead', dell: 'recovery', mac: 'reserve' };
export const NODE_LABELS = { msi: 'MSI', dell: 'Dell', mac: 'Mac' };
export const PREFERRED_MODELS = {
  msi: ['freenet-msi:qwen3.6-35b-a3b', 'freenet-msi:qwen3.5-35b-a3b'],
  dell: ['freenet-floor:qwen3.5-4b', 'freenet-dell:lfm3-1.7b'],
  mac: ['freenet-floor:qwen3.5-4b', 'qwen3.5:2b'],
};
export const TEXT_MODELS = {
  msi: 'freenet-msi:qwen3.6-35b-a3b',
  dell: 'freenet-dell:lfm3-1.7b',
  mac: 'freenet-floor:qwen3.5-4b',
};

const UNSAFE_MODEL_RE = /\b(unrestricted|abliterated|uncensored)\b/i;
const TOOLS_INTENT_RE = /\b(?:run|exec(?:ute)?|bash|shell|terminal|edit|write|modify|patch|create\s+(?:a\s+)?file|delete|remove|git\s+|pytest|npm\s+|docker\s+|inspect\s+(?:file|repo|dir)|read\s+(?:the\s+)?file)\b/i;
const FALSE_TOOL_CLAIM_RE = /\bI\s+(?:have\s+)?(?:ran|executed|edited|wrote|modified|updated|patched|checked|read)\s+(?:the\s+)?(?:file|files|command|tests?|script|code|repo)\b/i;
const DEFAULT_MAC_LOAD_MAX = 0.75;
const PROBE_TTL_MS = 15_000;

export const isUnsafeModel = (name) => Boolean(name && UNSAFE_MODEL_RE.test(String(name)));

export function shortModel(model) {
  const m = String(model || '').replace(/^freenet-(?:msi|dell|floor):/i, '');
  if (!m) return 'Local';
  return m
    .replace(/^qwen(\d+(?:\.\d+)?):(\d+(?:\.\d+)?b)(?:-a\d+b)?/i, 'Qwen$1 $2')
    .replace(/^qwen(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?b)(?:-a\d+b)?/i, 'Qwen$1 $2')
    .replace(/^lfm(\d+)-(\d+(?:\.\d+)?b)/i, 'LFM$1 $2');
}

export function fleetPath(deps = {}) {
  return deps.fleetPath || process.env.HQ_FLEET_FILE || path.join(osRoot(), 'state', 'fleet.json');
}

export function modelsConfig(deps = {}) {
  if (deps.modelsConfig) return deps.modelsConfig;
  const p = path.join(osRoot(), 'state', 'models.json');
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return {}; }
}

export function localDisabled(deps = {}) {
  if (process.env.HQ_NO_LOCAL === '1') return true;
  return modelsConfig(deps)?.local?.enabled === false;
}

export function readFleetConfig(deps = {}) {
  const fp = fleetPath(deps);
  try {
    const data = JSON.parse(fs.readFileSync(fp, 'utf8'));
    return { configured: true, workers: data?.workers || {}, path: fp };
  } catch {
    const forcedMac = process.env.HQ_LOCAL_MAC === '1' || Boolean(deps.allowMacWithoutFleet);
    return { configured: forcedMac, workers: {}, path: fp };
  }
}

export function macHeadroom(deps = {}) {
  const maxRatio = Number(deps.macLoadMax ?? process.env.HQ_MAC_LOAD_RATIO ?? DEFAULT_MAC_LOAD_MAX);
  const loadArr = typeof deps.loadavg === 'function' ? deps.loadavg() : os.loadavg();
  const cpus = Math.max(1, Number(deps.cpuCount ?? os.cpus()?.length ?? 1));
  const load1 = Number(loadArr?.[0] ?? 0);
  const ratio = load1 / cpus;
  if (ratio > maxRatio) {
    return { ok: false, ratio, load1, cpus, why: `Mac reserve busy (load ${load1.toFixed(2)}/${cpus}, >${maxRatio})` };
  }
  return { ok: true, ratio, load1, cpus, why: `Mac reserve ready (load ${load1.toFixed(2)}/${cpus})` };
}

export function taskRequiresTools(text = '', conv = null) {
  if (conv?.requireTools) return true;
  if (conv?.changed || (conv?.chain?.completedCalls?.length ?? 0) > 0) return true;
  return TOOLS_INTENT_RE.test(String(text || ''));
}

export function selectModelForNode(node, tags = [], { requireTools = false, ramFreeGb = null } = {}) {
  const map = new Map();
  for (const item of tags || []) {
    if (typeof item === 'string') map.set(item, { name: item, capabilities: ['completion', 'tools'] });
    else if (item?.name) map.set(item.name, item);
  }
  let candidates = requireTools ? (PREFERRED_MODELS[node] || []) : [TEXT_MODELS[node], ...(PREFERRED_MODELS[node] || [])];
  if (node === 'dell' && ramFreeGb != null && Number(ramFreeGb) < 3.8) {
    candidates = requireTools ? ['freenet-dell:lfm3-1.7b'] : ['freenet-dell:lfm3-1.7b', 'freenet-floor:qwen3.5-4b'];
  }
  for (const cand of candidates) {
    if (!cand || isUnsafeModel(cand)) continue;
    if (map.size && !map.has(cand)) continue;
    const meta = map.get(cand);
    const caps = meta?.capabilities;
    if (caps) {
      const hasTools = caps.includes('tools');
      if (requireTools && !hasTools) continue;
      return { model: cand, capability: hasTools ? 'tools' : 'text-only' };
    }
    return { model: cand, capability: requireTools ? 'tools' : 'text-only' };
  }
  for (const [name, meta] of map.entries()) {
    if (isUnsafeModel(name)) continue;
    const caps = meta?.capabilities || [];
    if (caps.includes('embedding') && !caps.includes('completion')) continue;
    const hasTools = caps.length ? caps.includes('tools') : false;
    if (requireTools && !hasTools) continue;
    return { model: name, capability: hasTools ? 'tools' : 'text-only' };
  }
  if (map.size) return { model: null, capability: 'incompatible' };
  const fallback = candidates.find((c) => c && !isUnsafeModel(c)) || null;
  return { model: fallback, capability: fallback ? (requireTools ? 'tools' : 'text-only') : 'incompatible' };
}

async function defaultFetchTags(host, port = 11434, signal = undefined) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2200);
  const onAbort = () => controller.abort();
  signal?.addEventListener?.('abort', onAbort, { once: true });
  try {
    const res = await fetch(`http://${host}:${port}/api/tags`, { signal: controller.signal });
    if (!res.ok) return { ok: false, models: [], why: `HTTP ${res.status}` };
    const data = await res.json();
    let loaded = [];
    try {
      const ps = await fetch(`http://${host}:${port}/api/ps`, { signal: controller.signal });
      if (ps.ok) loaded = (await ps.json())?.models?.map((m) => m.name) || [];
    } catch { /* optional */ }
    return { ok: true, models: data?.models || [], loaded, why: 'reachable' };
  } catch (err) {
    return { ok: false, models: [], loaded: [], why: err?.name === 'AbortError' ? 'timeout' : (err?.message || 'unreachable') };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.('abort', onAbort);
  }
}

async function readFleetStatusMetrics(deps = {}) {
  if (typeof deps.fleetStatus === 'function') return await deps.fleetStatus();
  const fp = path.join(osRoot(), 'tools', 'fleet', 'fleet.py');
  if (!fs.existsSync(fp)) return {};
  try {
    const { stdout } = await execFileAsync('python3', [fp, 'status', '--json'], { timeout: 3500 });
    const rows = JSON.parse(stdout || '[]');
    return Object.fromEntries((Array.isArray(rows) ? rows : []).map((r) => [r.name, r]));
  } catch {
    return {};
  }
}

let cachedProbe = { at: 0, snapshot: null };

export function resetLocalProbeCache() {
  cachedProbe = { at: 0, snapshot: null };
}

export function localConfigured(deps = {}) {
  if (localDisabled(deps)) return false;
  return readFleetConfig(deps).configured;
}

export const localAvailable = localConfigured;

export function localHistory(run) {
  return Array.isArray(run?.localItems) ? run.localItems : [];
}

export async function probeLocalNodes({ purpose = 'chat', requireTools = false, fresh = false, deps = {}, signal = null } = {}) {
  if (localDisabled(deps)) {
    return { configured: false, ready: false, why: 'Local is disabled in state/models.json.', selected: null, nodes: [] };
  }
  const fleet = readFleetConfig(deps);
  if (!fleet.configured) {
    return { configured: false, ready: false, why: 'No local fleet configured.', selected: null, nodes: [] };
  }
  if (!fresh && !deps.probeNode && !deps.fleetStatus && Date.now() - cachedProbe.at < PROBE_TTL_MS && cachedProbe.snapshot && purpose === 'chat' && !requireTools) {
    return cachedProbe.snapshot;
  }
  const metrics = await readFleetStatusMetrics(deps).catch(() => ({}));
  const order = (purpose === 'review' || purpose === 'subtask') ? ['dell', 'msi', 'mac'] : ['msi', 'dell', 'mac'];
  const prober = deps.probeNode || defaultFetchTags;
  const hostOverrides = {
    msi: deps.hosts?.msi || process.env.HQ_LOCAL_MSI_HOST || fleet.workers?.msi?.host,
    dell: deps.hosts?.dell || process.env.HQ_LOCAL_DELL_HOST || fleet.workers?.dell?.host,
    mac: deps.hosts?.mac || process.env.HQ_LOCAL_MAC_HOST || '127.0.0.1',
  };
  const port = Number(deps.port || 11434);
  const results = [];
  for (const node of order) {
    const host = hostOverrides[node];
    const role = NODE_ROLES[node];
    const label = NODE_LABELS[node];
    const stat = metrics[node] || {};
    if (!host) {
      results.push({ node, label, role, host: null, available: false, capability: null, model: null, why: 'not configured' });
      continue;
    }
    if (node === 'mac') {
      const hr = macHeadroom(deps);
      if (!hr.ok) {
        results.push({ node, label, role, host, available: false, capability: null, model: null, why: hr.why, cpuLoad: hr.load1 });
        continue;
      }
    }
    const probe = await prober(host, port, signal);
    if (!probe?.ok) {
      results.push({ node, label, role, host, available: false, capability: null, model: null, why: probe?.why || 'offline', stat });
      continue;
    }
    const ramFree = stat.ram_free_gb ?? null;
    const sel = selectModelForNode(node, probe.models, { requireTools, ramFreeGb: ramFree });
    if (!sel.model) {
      results.push({ node, label, role, host, available: false, capability: sel.capability, model: null, why: 'no compatible safe model', stat });
      continue;
    }
    if (requireTools && sel.capability !== 'tools') {
      results.push({ node, label, role, host, available: false, capability: sel.capability, model: sel.model, why: `${sel.model} is text-only`, stat });
      continue;
    }
    results.push({
      node, label, role, host, port,
      url: `http://${host}:${port}`,
      model: sel.model,
      shortModel: shortModel(sel.model),
      capability: sel.capability,
      loaded: probe.loaded || [],
      cpuPct: stat.cpu_pct ?? null,
      ramFreeGb: ramFree,
      gpu: stat.gpu ?? null,
      available: true,
      why: `${label} (${role}) ready`,
    });
  }
  const selected = results.find((r) => r.available) || null;
  const snapshot = {
    configured: true,
    ready: Boolean(selected),
    selected,
    nodes: results,
    why: selected ? `${selected.label} · ${selected.shortModel} · ${selected.capability}` : (results.map((r) => `${r.label}: ${r.why}`).join('; ') || 'no local host ready'),
  };
  if (!deps.probeNode && !deps.fleetStatus && purpose === 'chat' && !requireTools) {
    cachedProbe = { at: Date.now(), snapshot };
  }
  return snapshot;
}

export function formatNodeBadge(meta) {
  if (!meta) return 'Local';
  const parts = [meta.label || NODE_LABELS[meta.node] || 'Local', shortModel(meta.model)];
  if (meta.role) parts.push(meta.role);
  if (meta.capability) parts.push(meta.capability);
  return parts.join(' · ');
}

export async function runLocalDoTextOnly({ node, model, prompt, systemPrompt, timeoutMs = 120_000, deps = {}, signal = null }) {
  if (typeof deps.localDo === 'function') {
    return await deps.localDo({ node, model, prompt, systemPrompt, signal });
  }
  const script = deps.localDoScript || path.join(osRoot(), 'tools', 'fleet', 'local_do.py');
  const args = [script, '--json', '--timeout', String(Math.max(10, Math.round(timeoutMs / 1000)))];
  if (node) args.push('--node', node);
  if (model && !isUnsafeModel(model)) args.push('--model', model);
  args.push(prompt);
  const { stdout } = await execFileAsync('python3', args, { timeout: timeoutMs + 2000, signal, env: { ...process.env, HOME: os.homedir() } });
  return JSON.parse(String(stdout || '{}'));
}

export function guardTextOnlyHonesty(text, meta) {
  const out = String(text || '').trim();
  if (!out) return '';
  if (FALSE_TOOL_CLAIM_RE.test(out)) {
    const label = meta?.label || NODE_LABELS[meta?.node] || 'Local';
    return `${out}\n\n[Honest capability notice: This reply ran in text-only mode on ${label} (${shortModel(meta?.model)}); no file, terminal, or web tools ran.]`;
  }
  return out;
}

export async function runLocalSdkOnNode({ route, prompt, cwd, env, options, deps = {} }) {
  const sdkQuery = deps.query || query;
  const childEnv = localNet(route.host, route.port || 11434, route.model, env);
  return sdkQuery({
    prompt,
    options: {
      ...options,
      cwd,
      model: route.model,
      env: childEnv,
    },
  });
}
