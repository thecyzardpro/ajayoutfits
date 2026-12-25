'use strict';
const { parseCookies, SESSION_COOKIE, LEGACY_REFRESH_COOKIE, getFreshSession, envConfig, clearSessionCookie, clearLegacyCookie } = require('./_server-auth');

function send(res, status, message) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify({ error: message }));
}
async function readRawBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (Buffer.isBuffer(req.body)) { if (req.body.length > 4 * 1024 * 1024) throw Object.assign(new Error('Upload exceeds the server proxy limit.'), { status: 413 }); return req.body; }
    if (typeof req.body === 'string') { if (Buffer.byteLength(req.body) > 4 * 1024 * 1024) throw Object.assign(new Error('Upload exceeds the server proxy limit.'), { status: 413 }); return Buffer.from(req.body); }
    const encoded = Buffer.from(JSON.stringify(req.body)); if (encoded.length > 4 * 1024 * 1024) throw Object.assign(new Error('Upload exceeds the server proxy limit.'), { status: 413 }); return encoded;
  }
  const chunks = []; let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size > 4 * 1024 * 1024) throw Object.assign(new Error('Upload exceeds the 4 MiB server proxy limit.'), { status: 413 }); chunks.push(chunk); }
  return Buffer.concat(chunks);
}
module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('Vary', 'Cookie');
  try {
    if (!['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].includes(req.method)) return send(res, 405, 'Method not allowed.');
    const origin = req.headers.origin;
    const fetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
    if (fetchSite === 'cross-site') return send(res, 403, 'Cross-site request blocked.');
    if (!['GET', 'HEAD'].includes(req.method) && !origin) return send(res, 403, 'Same-origin request required.');
    if (origin) {
      const forwardedProto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
      const forwardedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
      try { if (new URL(origin).origin !== `${forwardedProto}://${forwardedHost}`) return send(res, 403, 'Cross-origin request blocked.'); }
      catch (_) { return send(res, 403, 'Invalid request origin.'); }
    }
    const incoming = new URL(req.url, 'https://app.invalid');
    const rawPath = incoming.searchParams.get('path') || '';
    if (!rawPath || rawPath.length > 4096 || rawPath.startsWith('//') || rawPath.includes('\\')) return send(res, 400, 'Invalid upstream path.');
    const target = new URL(rawPath, 'https://upstream.invalid');
    if (target.origin !== 'https://upstream.invalid' || target.pathname.split('/').some(part => part === '..')) return send(res, 400, 'Invalid upstream path.');
    const allowed = target.pathname.startsWith('/rest/v1/') || target.pathname.startsWith('/storage/v1/') || target.pathname.startsWith('/functions/v1/') || target.pathname === '/auth/v1/user';
    if (!allowed) return send(res, 403, 'This Supabase endpoint is not available through the browser proxy.');

    const cookies = parseCookies(req.headers.cookie || '');
    let accessToken = null;
    const forceAnonymous = String(req.headers['x-ao-anonymous-request'] || '') === '1';
    if (!forceAnonymous && cookies[SESSION_COOKIE]) {
      const session = await getFreshSession(cookies[SESSION_COOKIE]);
      if (!session) { res.setHeader('Set-Cookie', [clearSessionCookie(), clearLegacyCookie()]); return send(res, 401, 'Your session has expired. Please sign in again.'); }
      accessToken = session.access_token;
    } else if (!forceAnonymous && cookies[LEGACY_REFRESH_COOKIE]) {
      return send(res, 401, 'Your secure session is being upgraded. Reload the page and sign in again if needed.');
    }
    const { url, key } = envConfig();
    const upstream = new URL(target.pathname + target.search, url);
    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers || {})) {
      const lower = name.toLowerCase();
      if (['host', 'cookie', 'authorization', 'apikey', 'origin', 'content-length', 'connection', 'accept-encoding', 'transfer-encoding', 'expect', 'upgrade', 'te', 'sec-fetch-site', 'sec-fetch-mode', 'sec-fetch-dest', 'x-ao-anonymous-request'].includes(lower)) continue;
      if (Array.isArray(value)) headers.set(name, value.join(', ')); else if (value !== undefined) headers.set(name, String(value));
    }
    headers.set('apikey', key);
    headers.set('Authorization', `Bearer ${accessToken || key}`);
    const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await readRawBody(req);
    const upstreamResponse = await fetch(upstream, { method: req.method, headers, body, redirect: 'manual' });
    res.statusCode = upstreamResponse.status;
    for (const name of ['content-type', 'content-range', 'accept-ranges', 'cache-control', 'etag', 'last-modified', 'content-disposition', 'location', 'retry-after', 'x-total-count']) {
      const value = upstreamResponse.headers.get(name); if (value) res.setHeader(name, value);
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.method === 'HEAD' || upstreamResponse.status === 204 || upstreamResponse.status === 304) return res.end();
    const buffer = Buffer.from(await upstreamResponse.arrayBuffer());
    res.end(buffer);
  } catch (error) {
    if ([400, 401].includes(Number(error.status))) res.setHeader('Set-Cookie', [clearSessionCookie(), clearLegacyCookie()]);
    send(res, Number(error.status) || 502, Number(error.status) === 413 ? error.message : 'The secure data service is temporarily unavailable.');
  }
};
module.exports.config = { api: { bodyParser: false } };
