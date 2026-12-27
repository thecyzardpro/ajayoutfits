'use strict';
const crypto = require('crypto');
const { parseCookies, SESSION_COOKIE, getFreshSession, createRealtimeTicket, resolveRealtimeTicket } = require('./_server-auth');
function json(res, status, data) { res.statusCode = status; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store, private'); res.setHeader('Pragma', 'no-cache'); res.setHeader('X-Content-Type-Options', 'nosniff'); res.end(JSON.stringify(data)); }
function safeEqual(a, b) { const aa = Buffer.from(String(a || '')); const bb = Buffer.from(String(b || '')); return aa.length === bb.length && crypto.timingSafeEqual(aa, bb); }
module.exports = async function handler(req, res) {
  try {
    const url = new URL(req.url, 'https://app.invalid');
    if (url.searchParams.get('action') === 'resolve') {
      const relaySecret = String(process.env.AO_RELAY_SECRET || '');
      if (req.method !== 'POST' || relaySecret.length < 32 || !safeEqual(req.headers['x-ao-relay-secret'], relaySecret)) return json(res, 404, { error: 'Not found.' });
      let body = req.body || {};
      if (typeof body === 'string') { try { body = JSON.parse(body); } catch (_) { body = {}; } }
      const accessToken = await resolveRealtimeTicket(body.ticket);
      if (!accessToken) return json(res, 401, { error: 'Realtime ticket expired.' });
      return json(res, 200, { access_token: accessToken });
    }
    if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed.' });
    const origin = req.headers.origin;
    if (origin) {
      const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
      const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
      try { if (new URL(origin).origin !== `${proto}://${host}`) return json(res, 403, { error: 'Cross-origin request blocked.' }); } catch (_) { return json(res, 403, { error: 'Invalid origin.' }); }
    }
    const cookies = parseCookies(req.headers.cookie || '');
    const sessionId = cookies[SESSION_COOKIE] || null;
    if (sessionId && !await getFreshSession(sessionId)) return json(res, 401, { error: 'Your session has expired.' });
    const ticket = await createRealtimeTicket(sessionId);
    return json(res, 200, { ticket, expires_in: 1800 });
  } catch (_) { return json(res, 503, { error: 'Realtime authentication is temporarily unavailable.' }); }
};
