'use strict';
const http = require('http');
const { URL } = require('url');
const WebSocket = require('ws');

const PORT = Number(process.env.PORT || 8080);
const SUPABASE_URL = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_ANON_KEY = String(process.env.SUPABASE_ANON_KEY || '');
const AUTH_API_BASE = String(process.env.AUTH_API_BASE || '').replace(/\/+$/, '');
const AO_RELAY_SECRET = String(process.env.AO_RELAY_SECRET || '');
// Vercel Preview deployments are protected by Vercel Authentication. Railway
// must present this project-generated automation bypass secret server-to-server.
const VERCEL_AUTOMATION_BYPASS_SECRET = String(process.env.VERCEL_AUTOMATION_BYPASS_SECRET || '');

if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !AUTH_API_BASE || AO_RELAY_SECRET.length < 32) {
  throw new Error('Set SUPABASE_URL, SUPABASE_ANON_KEY, AUTH_API_BASE and a 32+ character AO_RELAY_SECRET.');
}
if (!VERCEL_AUTOMATION_BYPASS_SECRET) {
  throw new Error('Set VERCEL_AUTOMATION_BYPASS_SECRET in Railway to allow the relay to reach the protected Vercel Preview API.');
}

const project = new URL(SUPABASE_URL);
const realtimeBase = `${project.protocol === 'https:' ? 'wss:' : 'ws:'}//${project.host}/realtime/v1/websocket`;
const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    return res.end('{"ok":true}');
  }
  res.writeHead(404, { 'content-type': 'text/plain' });
  res.end('Not found');
});
const wss = new WebSocket.Server({ noServer: true, maxPayload: 1024 * 1024, perMessageDeflate: false });
const MAX_CONNECTIONS = Number(process.env.MAX_CONNECTIONS || 500);
let activeConnections = 0;

async function resolveTicket(ticket) {
  const response = await fetch(`${AUTH_API_BASE}/api/realtime-ticket?action=resolve`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-ao-relay-secret': AO_RELAY_SECRET,
      'x-vercel-protection-bypass': VERCEL_AUTOMATION_BYPASS_SECRET
    },
    body: JSON.stringify({ ticket }),
    signal: AbortSignal.timeout(8000)
  });
  const raw = await response.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch (_) {}
  if (!response.ok) {
    // Log only status and a short, non-secret error message. Never log ticket,
    // cookies, bypass secret, relay secret, or Supabase access tokens.
    const reason = String(data.error || data.message || '').slice(0, 140);
    throw new Error(`Realtime ticket resolve failed (${response.status})${reason ? `: ${reason}` : ''}`);
  }
  if (!data.access_token) throw new Error('Realtime ticket response did not contain an access token.');
  return data.access_token;
}

server.on('upgrade', (req, socket, head) => {
  let url;
  try { url = new URL(req.url, 'http://relay.invalid'); } catch (_) { socket.destroy(); return; }
  if (url.pathname !== '/realtime/v1/websocket') { socket.destroy(); return; }
  const origin = String(req.headers.origin || '');
  const allowedOrigins = String(process.env.ALLOWED_ORIGINS || 'https://ajayoutfits.vercel.app')
    .split(',').map(value => value.trim()).filter(Boolean);
  if (origin && !allowedOrigins.includes(origin)) {
    socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); socket.destroy(); return;
  }
  const ticket = url.searchParams.get('ticket') || '';
  if (activeConnections >= MAX_CONNECTIONS) {
    socket.write('HTTP/1.1 503 Service Unavailable\r\n\r\n'); socket.destroy(); return;
  }
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(ticket)) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n'); socket.destroy(); return;
  }
  wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req, ticket, url));
});

wss.on('connection', async (client, req, ticket, incomingUrl) => {
  activeConnections++;
  let upstream = null;
  let closed = false;
  let accessToken = '';
  let rotationTimer = null;
  const pending = [];
  let pendingBytes = 0;
  let draining = false;

  const closeBoth = (code = 1000, reason = 'closed') => {
    if (closed) return;
    closed = true;
    activeConnections = Math.max(0, activeConnections - 1);
    if (rotationTimer) clearTimeout(rotationTimer);
    try { if (upstream && upstream.readyState < WebSocket.CLOSING) upstream.close(code, reason); } catch (_) {}
    try { if (client.readyState < WebSocket.CLOSING) client.close(code, reason); } catch (_) {}
  };

  const sendFrame = raw => {
    let frame;
    try { frame = JSON.parse(raw.toString()); }
    catch (_) { if (upstream.readyState === WebSocket.OPEN) upstream.send(raw); return; }
    if (Array.isArray(frame) && frame.length >= 5 && frame[4] && typeof frame[4] === 'object') {
      const event = String(frame[3] || '');
      if (event === 'phx_join' || event === 'access_token') {
        // The opaque ticket is resolved once at connection setup. Reuse the
        // server-held JWT for auth frames; never expose it to the browser.
        frame[4].access_token = accessToken;
        raw = JSON.stringify(frame);
      }
    }
    if (upstream.readyState === WebSocket.OPEN) upstream.send(raw);
  };

  const drain = async () => {
    if (draining || closed || !upstream || upstream.readyState !== WebSocket.OPEN) return;
    draining = true;
    try {
      while (pending.length && !closed && upstream.readyState === WebSocket.OPEN) {
        const raw = pending.shift();
        pendingBytes = Math.max(0, pendingBytes - raw.length);
        sendFrame(raw);
      }
    } catch (_) { closeBoth(1011, 'relay frame forwarding failed'); }
    finally {
      draining = false;
      if (pending.length && !closed && upstream?.readyState === WebSocket.OPEN) void drain();
    }
  };

  client.on('message', raw => {
    pendingBytes += raw.length;
    if (pending.length >= 200 || pendingBytes > 1024 * 1024) return closeBoth(1009, 'too many queued frames');
    pending.push(raw);
    void drain();
  });

  try {
    accessToken = await resolveTicket(ticket);
    if (closed || client.readyState !== WebSocket.OPEN) return closeBoth(1008, 'ticket unavailable');
    const upstreamUrl = new URL(realtimeBase);
    for (const [key, value] of incomingUrl.searchParams) {
      if (key !== 'ticket') upstreamUrl.searchParams.set(key, value);
    }
    upstreamUrl.searchParams.set('apikey', SUPABASE_ANON_KEY);
    upstream = new WebSocket(upstreamUrl.toString(), {
      perMessageDeflate: false,
      handshakeTimeout: 10000,
      maxPayload: 1024 * 1024
    });
    upstream.on('open', () => {
      void drain();
      // Reconnect before the opaque ticket expires; Supabase JS obtains a fresh ticket.
      rotationTimer = setTimeout(() => closeBoth(4001, 'rotate realtime ticket'), 25 * 60 * 1000);
    });
    upstream.on('message', data => { if (client.readyState === WebSocket.OPEN) client.send(data); });
    upstream.on('close', (code, reason) => closeBoth(code || 1000, reason?.toString() || 'upstream closed'));
    upstream.on('error', () => closeBoth(1011, 'upstream unavailable'));
    client.on('close', () => closeBoth());
    client.on('error', () => closeBoth(1011, 'client error'));
  } catch (error) {
    process.stderr.write(`[realtime] connection setup failed: ${String(error?.message || 'authentication failed').slice(0, 220)}\n`);
    closeBoth(1008, 'authentication failed');
  }
});

server.listen(PORT, '0.0.0.0', () => process.stdout.write(`Ajay Outfits Realtime relay listening on ${PORT}\n`));
process.on('SIGTERM', () => {
  try { wss.close(); server.close(); } finally { process.exit(0); }
});
