'use strict';

const http = require('http');
const { URL } = require('url');
const WebSocket = require('ws');

const PORT = Number(process.env.PORT || 8080);

const SUPABASE_URL = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_ANON_KEY = String(process.env.SUPABASE_ANON_KEY || '');
const AUTH_API_BASE = String(process.env.AUTH_API_BASE || '').replace(/\/+$/, '');
const AO_RELAY_SECRET = String(process.env.AO_RELAY_SECRET || '');
const VERCEL_AUTOMATION_BYPASS_SECRET =
  String(process.env.VERCEL_AUTOMATION_BYPASS_SECRET || '');

const MAX_CONNECTIONS = Number(process.env.MAX_CONNECTIONS || 500);
const MAX_PAYLOAD = 1024 * 1024;
const TICKET_TIMEOUT_MS = 10000;
const UPSTREAM_TIMEOUT_MS = 15000;

if (
  !SUPABASE_URL ||
  !SUPABASE_ANON_KEY ||
  !AUTH_API_BASE ||
  AO_RELAY_SECRET.length < 32
) {
  throw new Error(
    'Set SUPABASE_URL, SUPABASE_ANON_KEY, AUTH_API_BASE and a 32+ character AO_RELAY_SECRET.'
  );
}

if (!VERCEL_AUTOMATION_BYPASS_SECRET) {
  throw new Error(
    'Set VERCEL_AUTOMATION_BYPASS_SECRET in Railway.'
  );
}

const project = new URL(SUPABASE_URL);

if (!['https:', 'http:'].includes(project.protocol)) {
  throw new Error('SUPABASE_URL must use HTTP or HTTPS.');
}

const realtimeBase =
  `${project.protocol === 'https:' ? 'wss:' : 'ws:'}//${project.host}/realtime/v1/websocket`;

function normalizeOrigin(value) {
  try {
    return new URL(String(value).trim()).origin.toLowerCase();
  } catch (_) {
    return '';
  }
}

const allowedOrigins = [
  ...new Set(
    String(
      process.env.ALLOWED_ORIGINS ||
      'https://ajayoutfits.vercel.app'
    )
      .split(',')
      .map(normalizeOrigin)
      .filter(Boolean)
  )
];

if (!allowedOrigins.length) {
  throw new Error('ALLOWED_ORIGINS must contain at least one valid origin.');
}

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, {
      'content-type': 'application/json',
      'cache-control': 'no-store'
    });

    return res.end(JSON.stringify({
      ok: true,
      service: 'ajay-outfits-realtime-relay',
      activeConnections
    }));
  }

  res.writeHead(404, {
    'content-type': 'text/plain',
    'cache-control': 'no-store'
  });

  res.end('Not found');
});

const wss = new WebSocket.Server({
  noServer: true,
  maxPayload: MAX_PAYLOAD,
  perMessageDeflate: false
});

let activeConnections = 0;

async function resolveTicket(ticket) {
  const endpoint =
    `${AUTH_API_BASE}/api/realtime-ticket?action=resolve`;

  let response;

  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-ao-relay-secret': AO_RELAY_SECRET,
        'x-vercel-protection-bypass':
          VERCEL_AUTOMATION_BYPASS_SECRET
      },
      body: JSON.stringify({ ticket }),
      signal: AbortSignal.timeout(TICKET_TIMEOUT_MS)
    });
  } catch (error) {
    throw new Error(
      `Ticket API request failed: ${String(error?.message || 'network error').slice(0, 160)}`
    );
  }

  const raw = await response.text();

  let data = {};

  try {
    data = raw ? JSON.parse(raw) : {};
  } catch (_) {
    // Do not log the raw response.
  }

  if (!response.ok) {
    const reason = String(
      data.error || data.message || ''
    ).slice(0, 140);

    const error = new Error(
      `Realtime ticket resolve failed (${response.status})` +
      (reason ? `: ${reason}` : '')
    );
    error.status = response.status;
    throw error;
  }

  if (!data.access_token) {
    throw new Error(
      'Realtime ticket response did not contain an access token.'
    );
  }

  return data.access_token;
}

function rejectUpgrade(socket, status, reason) {
  process.stderr.write(
    `[realtime] upgrade rejected: ${reason}\n`
  );

  if (!socket.destroyed) {
    socket.write(
      `HTTP/1.1 ${status}\r\n` +
      'Connection: close\r\n' +
      'Content-Length: 0\r\n' +
      '\r\n'
    );

    socket.destroy();
  }
}

server.on('upgrade', (req, socket, head) => {
  let url;

  try {
    url = new URL(req.url, 'http://relay.invalid');
  } catch (_) {
    return rejectUpgrade(socket, '400 Bad Request', 'invalid URL');
  }

  if (url.pathname !== '/realtime/v1/websocket') {
    return rejectUpgrade(
      socket,
      '404 Not Found',
      'unknown WebSocket path'
    );
  }

  const origin = normalizeOrigin(req.headers.origin || '');

  if (origin && !allowedOrigins.includes(origin)) {
    process.stderr.write(
      `[realtime] origin mismatch: received=${origin}; allowed=${allowedOrigins.join(',')}\n`
    );

    return rejectUpgrade(
      socket,
      '403 Forbidden',
      'origin not allowed'
    );
  }

  if (activeConnections >= MAX_CONNECTIONS) {
    return rejectUpgrade(
      socket,
      '503 Service Unavailable',
      'connection limit reached'
    );
  }

  const ticket = url.searchParams.get('ticket') || '';

  if (!/^[A-Za-z0-9_-]{40,60}$/.test(ticket)) {
    return rejectUpgrade(
      socket,
      '401 Unauthorized',
      'invalid or missing ticket'
    );
  }

  wss.handleUpgrade(req, socket, head, client => {
    wss.emit('connection', client, req, ticket, url);
  });
});

wss.on('connection', (client, req, ticket, incomingUrl) => {
  activeConnections++;

  let upstream = null;
  let closed = false;
  let accessToken = '';
  let rotationTimer = null;
  let upstreamTimer = null;
  let draining = false;

  const pending = [];
  let pendingBytes = 0;

  const closeBoth = (code = 1000, reason = 'closed') => {
    if (closed) return;

    closed = true;

    activeConnections = Math.max(
      0,
      activeConnections - 1
    );

    if (rotationTimer) clearTimeout(rotationTimer);
    if (upstreamTimer) clearTimeout(upstreamTimer);

    try {
      if (
        upstream &&
        upstream.readyState < WebSocket.CLOSING
      ) {
        upstream.close(code, reason);
      }
    } catch (_) {}

    try {
      if (client.readyState < WebSocket.CLOSING) {
        client.close(code, reason);
      }
    } catch (_) {}
  };

  // Register immediately so disconnects during ticket resolution
  // cannot leave an active connection behind.
  client.on('close', () => closeBoth());
  client.on('error', () => {
    closeBoth(1011, 'client error');
  });

  const sendFrame = raw => {
    if (
      !upstream ||
      upstream.readyState !== WebSocket.OPEN
    ) {
      return;
    }

    let frame;

    try {
      frame = JSON.parse(raw.toString());
    } catch (_) {
      upstream.send(raw);
      return;
    }

    if (
      Array.isArray(frame) &&
      frame.length >= 5 &&
      frame[4] &&
      typeof frame[4] === 'object'
    ) {
      const event = String(frame[3] || '');

      if (event === 'phx_join' || event === 'access_token') {
        frame[4].access_token = accessToken;
        raw = JSON.stringify(frame);
      }
    }

    upstream.send(raw);
  };

  const drain = async () => {
    if (
      draining ||
      closed ||
      !upstream ||
      upstream.readyState !== WebSocket.OPEN
    ) {
      return;
    }

    draining = true;

    try {
      while (
        pending.length &&
        !closed &&
        upstream.readyState === WebSocket.OPEN
      ) {
        const raw = pending.shift();

        pendingBytes = Math.max(
          0,
          pendingBytes - raw.length
        );

        sendFrame(raw);
      }
    } catch (error) {
      process.stderr.write(
        `[realtime] frame forwarding failed: ${String(error?.message || 'unknown error').slice(0, 120)}\n`
      );

      closeBoth(1011, 'relay frame forwarding failed');
    } finally {
      draining = false;

      if (
        pending.length &&
        !closed &&
        upstream?.readyState === WebSocket.OPEN
      ) {
        void drain();
      }
    }
  };

  client.on('message', raw => {
    if (closed) return;

    pendingBytes += raw.length;

    if (
      pending.length >= 200 ||
      pendingBytes > MAX_PAYLOAD
    ) {
      return closeBoth(
        1009,
        'too many queued frames'
      );
    }

    pending.push(raw);
    void drain();
  });

  const setupUpstream = async () => {
    try {
      process.stdout.write(
        '[realtime] resolving connection ticket\n'
      );

      accessToken = await resolveTicket(ticket);

      if (
        closed ||
        client.readyState !== WebSocket.OPEN
      ) {
        return closeBoth(
          1008,
          'ticket unavailable'
        );
      }

      process.stdout.write(
        '[realtime] ticket resolved successfully\n'
      );

      const upstreamUrl = new URL(realtimeBase);

      for (const [key, value] of incomingUrl.searchParams) {
        if (key !== 'ticket') {
          upstreamUrl.searchParams.set(key, value);
        }
      }

      upstreamUrl.searchParams.set(
        'apikey',
        SUPABASE_ANON_KEY
      );

      upstream = new WebSocket(
        upstreamUrl.toString(),
        {
          perMessageDeflate: false,
          handshakeTimeout: UPSTREAM_TIMEOUT_MS,
          maxPayload: MAX_PAYLOAD
        }
      );

      upstreamTimer = setTimeout(() => {
        if (
          upstream &&
          upstream.readyState !== WebSocket.OPEN
        ) {
          process.stderr.write(
            '[realtime] Supabase upstream connection timed out\n'
          );

          closeBoth(
            1011,
            'upstream connection timeout'
          );
        }
      }, UPSTREAM_TIMEOUT_MS + 1000);

      upstream.on('open', () => {
        if (closed) {
          upstream.close();
          return;
        }

        if (upstreamTimer) {
          clearTimeout(upstreamTimer);
          upstreamTimer = null;
        }

        process.stdout.write(
          '[realtime] Supabase upstream connected\n'
        );

        void drain();

        // Rotate before the opaque ticket expires.
        rotationTimer = setTimeout(() => {
          process.stdout.write(
            '[realtime] rotating realtime connection\n'
          );

          closeBoth(
            4001,
            'rotate realtime ticket'
          );
        }, 25 * 60 * 1000);
      });

      upstream.on('message', data => {
        if (
          !closed &&
          client.readyState === WebSocket.OPEN
        ) {
          client.send(data, error => {
            if (error) {
              process.stderr.write(
                '[realtime] client forwarding failed\n'
              );

              closeBoth(
                1011,
                'client forwarding failed'
              );
            }
          });
        }
      });

      upstream.on('unexpected-response', (request, response) => {
        process.stderr.write(
          `[realtime] Supabase upstream rejected handshake: HTTP ${response.statusCode || 'unknown'}\n`
        );

        closeBoth(
          1011,
          'upstream handshake rejected'
        );
      });

      upstream.on('close', (code, reason) => {
        process.stdout.write(
          `[realtime] Supabase upstream closed: code=${code}; reason=${String(reason || '').slice(0, 100)}\n`
        );

        closeBoth(
          code || 1000,
          String(reason || 'upstream closed').slice(0, 100)
        );
      });

      upstream.on('error', error => {
        process.stderr.write(
          `[realtime] Supabase upstream error: ${String(error?.message || 'connection error').slice(0, 160)}\n`
        );

        closeBoth(
          1011,
          'upstream unavailable'
        );
      });

    } catch (error) {
      const status = Number(error?.status || 0);
      process.stderr.write(
        `[realtime] connection setup failed: ${String(error?.message || 'unknown error').slice(0, 220)}\n`
      );

      // Invalid/expired tickets are client-auth failures. API/network/Redis
      // outages are transient server failures and must not masquerade as 1008.
      if (status === 401 || status === 404) {
        closeBoth(1008, 'ticket rejected');
      } else {
        closeBoth(1011, 'authentication service unavailable');
      }
    }
  };

  void setupUpstream();
});

server.listen(PORT, '0.0.0.0', () => {
  process.stdout.write(
    `Ajay Outfits Realtime relay listening on ${PORT}\n`
  );

  process.stdout.write(
    `[realtime] allowed origins: ${allowedOrigins.join(',')}\n`
  );

  process.stdout.write(
    `[realtime] Supabase project host: ${project.host}\n`
  );

  process.stdout.write(
    `[realtime] auth API host: ${new URL(AUTH_API_BASE).host}\n`
  );
});

process.on('SIGTERM', () => {
  process.stdout.write(
    '[realtime] shutting down\n'
  );

  try {
    wss.close();
    server.close();
  } finally {
    process.exit(0);
  }
});
