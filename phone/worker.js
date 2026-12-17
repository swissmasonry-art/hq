import { DurableObject } from 'cloudflare:workers';

const MAX_PHONES = 4;
const MAX_FRAME = 1500000;
const MAC_QUIET_MS = 75000; // the Mac pings every 30 s: past this its socket is a sleeping Mac's, not a live one
const NOTE_MS = 5000;       // how often a socket's last-heard time is written down
const PHONE_IDLE_MS = 60000; // a page in front pings every 25 s: a phone socket silent this long is a dead one

// One room per pairing token. It forwards sealed frames between the Mac and the phones and cannot read them.
// A wrong token lands in an empty room of its own: there is no list of rooms and nothing to find.
export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // The phone's liveness check, answered at the edge without waking this object. Never a frame the Mac sends.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  fetch(request) {
    const url = new URL(request.url);
    const role = url.searchParams.get('role');
    const page = /^[\w-]{8,40}$/.test(url.searchParams.get('s') ?? '') ? `s:${url.searchParams.get('s')}` : null;
    if (role === 'phone') {
      // A phone that came back dials again; its old socket, killed in the background, can still read open here.
      // The same page's old socket goes at once; another page's when it has been silent for a minute.
      if (page) for (const old of this.ctx.getWebSockets(page)) old.close(4003, 'redialed');
      for (const old of this.ctx.getWebSockets('phone')) if (Date.now() - this.lastHeard(old) > PHONE_IDLE_MS) old.close(4002, 'idle');
      const phones = this.ctx.getWebSockets('phone').filter((ws) => ws.readyState === WebSocket.OPEN);
      if (phones.length >= MAX_PHONES) phones[0].close(4001, 'full'); // the oldest leaves: idle sockets must not keep him out
    }
    const { 0: client, 1: server } = new WebSocketPair();
    if (role === 'mac') for (const old of this.ctx.getWebSockets('mac')) old.close(4000, 'replaced');
    this.ctx.acceptWebSocket(server, role === 'phone' && page ? [role, page] : [role]);
    server.serializeAttachment({ at: Date.now() }); // kept across hibernation, unlike a field
    this.presence();
    return new Response(null, { status: 101, webSocket: client });
  }

  // A closed lid leaves the Mac's socket open for minutes: only a Mac heard from lately counts as there.
  quiet() { return Number(this.env?.MAC_QUIET_MS) || MAC_QUIET_MS; }
  heard(ws) { return Date.now() - (ws.deserializeAttachment()?.at ?? 0) < this.quiet(); }
  lastHeard(ws) { return Math.max(this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0, ws.deserializeAttachment()?.at ?? 0); }

  presence() {
    const mac = this.ctx.getWebSockets('mac').some((ws) => ws.readyState === WebSocket.OPEN && this.heard(ws));
    const phones = this.ctx.getWebSockets('phone').filter((ws) => ws.readyState === WebSocket.OPEN);
    for (const phone of phones) phone.send(JSON.stringify({ presence: mac }));
    for (const ws of this.ctx.getWebSockets('mac')) if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ phones: phones.length }));
  }

  webSocketMessage(ws, message) {
    if (typeof message !== 'string' || message.length > MAX_FRAME) return;
    const to = this.ctx.getTags(ws)[0] === 'mac' ? 'phone' : 'mac';
    const at = ws.deserializeAttachment()?.at ?? 0;
    if (Date.now() - at > NOTE_MS) {
      const back = to === 'phone' && !this.heard(ws);
      ws.serializeAttachment({ at: Date.now() });
      if (back) this.presence(); // the Mac woke up: the phones hear it at once
    }
    if (to === 'mac' && message[0] === '{') return; // plain notes to the Mac come from this room only, never from a phone
    for (const peer of this.ctx.getWebSockets(to)) if (peer.readyState === WebSocket.OPEN) peer.send(message);
  }

  webSocketClose(ws) { this.presence(); }
  webSocketError(ws) { this.presence(); }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/ws') return env.ASSETS.fetch(request);
    // Each new room is a new Durable Object: a scanner trying tokens must not burn the free daily quota.
    const { success } = await env.LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') ?? '' });
    if (!success) return new Response('', { status: 429 });
    const token = url.searchParams.get('t') ?? '';
    const role = url.searchParams.get('role');
    const ok = /^[\w-]{43}$/.test(token) && (role === 'mac' || role === 'phone') && request.headers.get('Upgrade') === 'websocket';
    if (!ok) return new Response('', { status: 403 });
    return env.ROOM.get(env.ROOM.idFromName(token)).fetch(request);
  },
};
