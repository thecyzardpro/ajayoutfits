const crypto = require('crypto');

const COOKIE = '__Host-ao_refresh';
const PKCE_COOKIE = '__Host-ao_pkce';
const COOKIE_AGE = 60 * 60 * 24 * 30;
const SENTINEL = 'ao-http-only-refresh-managed';
function parseCookies(header = '') {
  const out = {};
  for (const part of String(header).split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k) { try { out[k] = decodeURIComponent(v); } catch (_) { out[k] = v; } }
  }
  return out;
}
function cookie(name, value, maxAge, sameSite = 'Lax') {
  return `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=${sameSite}`;
}
function appendCookies(res, values) {
  const old = res.getHeader('Set-Cookie');
  const next = [...(Array.isArray(old) ? old : old ? [old] : []), ...values];
  res.setHeader('Set-Cookie', next);
}
function clearCookie(name, sameSite = 'Lax') { return `${name}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=${sameSite}`; }
function json(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.end(JSON.stringify(body));
}
function getOrigin(req) {
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  return host ? `${proto}://${host}` : '';
}
function isSameOrigin(req) {
  const origin = req.headers.origin;
  try { return !!origin && new URL(origin).origin === new URL(getOrigin(req)).origin; } catch (_) { return false; }
}
function redirect(res, url, cookies = []) {
  if (cookies.length) appendCookies(res, cookies);
  res.statusCode = 303;
  res.setHeader('Location', url);
  res.setHeader('Cache-Control', 'no-store, private');
  res.end();
}
function query(req) {
  const u = new URL(req.url, getOrigin(req) || 'https://localhost');
  return { url: u, action: u.searchParams.get('action') || '', params: u.searchParams };
}
async function readBody(req) {
  if (req.body && typeof req.body === 'object') { if (JSON.stringify(req.body).length > 32768) throw new Error('Request body is too large.'); return req.body; }
  let raw = '';
  for await (const chunk of req) raw += chunk;
  if (!raw) return {};
  if (raw.length > 32768) throw new Error('Request body is too large.');
  try { return JSON.parse(raw); } catch (_) { throw new Error('Invalid JSON request body'); }
}
function config() {
  const url = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = String(process.env.SUPABASE_ANON_KEY || '');
  if (!url || !key) throw new Error('Server configuration is missing SUPABASE_URL or SUPABASE_ANON_KEY.');
  return { url, key };
}
async function supabase(path, method = 'GET', body, accessToken) {
  const { url, key } = config();
  const headers = { apikey: key, Authorization: `Bearer ${accessToken || key}`, Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${url}/auth/v1/${path}`, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await response.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch (_) { data = { message: raw.slice(0, 500) }; }
  if (!response.ok) {
    const error = new Error(data.msg || data.message || data.error_description || data.error || `Authentication request failed (${response.status}).`);
    error.status = response.status;
    error.code = data.code || data.error_code || '';
    throw error;
  }
  return data;
}
function safeSession(data) {
  if (!data || !data.access_token || !data.user) return null;
  const expiresIn = Math.max(0, Number(data.expires_in) || 0);
  const expiresAt = Number(data.expires_at) || (Math.floor(Date.now() / 1000) + expiresIn);
  return {
    access_token: data.access_token,
    token_type: data.token_type || 'bearer',
    expires_in: expiresIn,
    expires_at: expiresAt,
    user: data.user,
    refresh_token: SENTINEL,
  };
}
function setRefreshCookie(res, token) {
  appendCookies(res, [cookie(COOKIE, token, COOKIE_AGE, 'Lax')]);
}

// Production always uses the canonical public site. Preview deployments use
// the exact HTTPS Vercel host serving this request, so OAuth returns to the
// same host that owns the short-lived PKCE cookie. This avoids stale per-build
// preview URLs in SITE_URL and avoids sending preview users to Production.
function siteOrigin(req) {
  if (process.env.VERCEL_ENV === 'production') {
    const configured = String(process.env.SITE_URL || 'https://ajayoutfits.vercel.app').replace(/\/+$/, '');
    const parsed = new URL(configured);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'ajayoutfits.vercel.app') {
      throw new Error('Production SITE_URL is not an approved HTTPS origin.');
    }
    return parsed.origin;
  }

  // Permit localhost only for local development; Vercel Preview must match
  // one of Vercel's trusted deployment/branch host environment values.
  const requestOrigin = getOrigin(req);
  const parsed = new URL(requestOrigin);
  if (!process.env.VERCEL) {
    if (['localhost', '127.0.0.1'].includes(parsed.hostname)) return parsed.origin;
    return String(process.env.SITE_URL || parsed.origin).replace(/\/+$/, '');
  }
  if (parsed.protocol !== 'https:' || !parsed.hostname.endsWith('.vercel.app')) {
    throw new Error('Preview origin is not an approved HTTPS Vercel host.');
  }
  const trustedHosts = [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL]
    .filter(Boolean)
    .map(value => String(value).replace(/^https?:\/\//i, '').split('/')[0].toLowerCase());
  if (!trustedHosts.includes(parsed.host.toLowerCase())) {
    throw new Error('Preview host does not match this Vercel deployment.');
  }
  return parsed.origin;
}
function redirectUri(req) { return `${siteOrigin(req)}/api/auth?action=oauth-callback`; }
function base64url(buf) { return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, ''); }
module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('Pragma', 'no-cache');
  let q;
  try { q = query(req); } catch (_) { return json(res, 400, { error: 'Invalid request URL.' }); }
  const { action, params } = q;
  const cookies = parseCookies(req.headers.cookie || '');
  try {
    if (action === 'oauth-callback') {
      if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed.' });
      const code = params.get('code') || '';
      const verifier = cookies[PKCE_COOKIE] || '';
      if (!code || !verifier) {
        return redirect(res, `${siteOrigin(req)}/?ao_auth_error=oauth`, [clearCookie(PKCE_COOKIE)]);
      }
      try {
        const session = await supabase('token?grant_type=pkce', 'POST', { auth_code: code, code_verifier: verifier });
        if (!session.refresh_token) throw new Error('OAuth did not return a refresh token.');
        return redirect(res, `${siteOrigin(req)}/?ao_auth=1`, [cookie(COOKIE, session.refresh_token, COOKIE_AGE, 'Lax'), clearCookie(PKCE_COOKIE, 'Lax')]);
      } catch (_) { return redirect(res, `${siteOrigin(req)}/?ao_auth_error=oauth`, [clearCookie(PKCE_COOKIE, 'Lax')]); }
    }
    if (action === 'verify') {
      if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed.' });
      const tokenHash = params.get('token_hash') || '';
      const type = params.get('type') || '';
      if (!tokenHash || !['signup', 'email', 'recovery'].includes(type)) {
        return redirect(res, `${siteOrigin(req)}/?ao_auth_error=verify`);
      }
      let verified;
      try { verified = await supabase('verify', 'POST', { token_hash: tokenHash, type: type === 'email' ? 'signup' : type }); }
      catch (_) { return redirect(res, `${siteOrigin(req)}/?ao_auth_error=verify`); }
      if (type === 'recovery') {
        if (!verified.refresh_token) throw new Error('Recovery verification did not return a session.');
        return redirect(res, `${siteOrigin(req)}/?ao_recovery=1`, [cookie(COOKIE, verified.refresh_token, COOKIE_AGE)]);
      }
      const email = encodeURIComponent(String(verified.user?.email || '').slice(0, 254));
      return redirect(res, `${siteOrigin(req)}/?ao_email_confirm=1&verified=1${email ? `&email=${email}` : ''}`);
    }
    if (action === 'oauth-start') {
      if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed.' });
      const { url } = config();
      const verifier = base64url(crypto.randomBytes(48));
      const challenge = base64url(crypto.createHash('sha256').update(verifier).digest());
      const authorize = new URL(`${url}/auth/v1/authorize`);
      authorize.searchParams.set('provider', 'google');
      authorize.searchParams.set('redirect_to', redirectUri(req));
      authorize.searchParams.set('code_challenge', challenge);
      authorize.searchParams.set('code_challenge_method', 's256');
      authorize.searchParams.set('prompt', 'select_account');
      return redirect(res, authorize.toString(), [cookie(PKCE_COOKIE, verifier, 600, 'Lax')]);
    }
    if (action === 'session') {
      if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed.' });
      const fetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
      if (fetchSite && !['same-origin', 'same-site', 'none'].includes(fetchSite)) return json(res, 403, { error: 'Cross-site session restore blocked.' });
      const refreshToken = cookies[COOKIE];
      if (!refreshToken) return json(res, 200, { session: null });
      try {
        const refreshed = await supabase('token?grant_type=refresh_token', 'POST', { refresh_token: refreshToken });
        if (!refreshed.refresh_token) throw new Error('Refresh response did not rotate the token.');
        setRefreshCookie(res, refreshed.refresh_token);
        return json(res, 200, { session: safeSession(refreshed) });
      } catch (error) {
        if ([400, 401].includes(Number(error.status))) {
          appendCookies(res, [clearCookie(COOKIE)]);
          return json(res, 200, { session: null, expired: true });
        }
        return json(res, 503, { error: 'Secure session service is temporarily unavailable. Please retry.' });
      }
    }
    if (!['password', 'signup', 'recover', 'refresh', 'logout'].includes(action)) {
      return json(res, 404, { error: 'Authentication action not found.' });
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'POST required.' });
    if (!isSameOrigin(req)) return json(res, 403, { error: 'Cross-origin request blocked.' });
    const body = await readBody(req);
    if (action === 'password') {
      const data = await supabase('token?grant_type=password', 'POST', { email: body.email, password: body.password });
      if (!data.refresh_token) throw new Error('Sign-in did not return a refresh token.');
      setRefreshCookie(res, data.refresh_token);
      return json(res, 200, { session: safeSession(data) });
    }
    if (action === 'signup') {
      const callback = `${siteOrigin(req)}/api/auth?action=verify&type=signup`;
      const data = await supabase(`signup?redirect_to=${encodeURIComponent(callback)}`, 'POST', {
        email: body.email, password: body.password, data: body.data || {},
      });
      if (data.refresh_token) setRefreshCookie(res, data.refresh_token);
      return json(res, 200, { user: data.user || null, session: safeSession(data) });
    }
    if (action === 'recover') {
      const callback = `${siteOrigin(req)}/api/auth?action=verify&type=recovery`;
      await supabase(`recover?redirect_to=${encodeURIComponent(callback)}`, 'POST', { email: body.email });
      return json(res, 200, { success: true });
    }
    if (action === 'refresh') {
      const refreshToken = cookies[COOKIE];
      if (!refreshToken) return json(res, 401, { error: 'Your session has expired. Please sign in again.' });
      const data = await supabase('token?grant_type=refresh_token', 'POST', { refresh_token: refreshToken });
      if (!data.refresh_token) throw new Error('Refresh response did not rotate the token.');
      setRefreshCookie(res, data.refresh_token);
      return json(res, 200, { session: safeSession(data) });
    }
    if (action === 'logout') {
      const accessToken = String(body.access_token || '');
      if (accessToken) {
        try { await supabase('logout?scope=local', 'POST', undefined, accessToken); } catch (_) { /* Cookie is still cleared locally. */ }
      }
      appendCookies(res, [clearCookie(COOKIE), clearCookie(PKCE_COOKIE, 'Lax')]);
      return json(res, 200, { success: true });
    }
  } catch (error) {
    const status = Number(error.status) || 500;
    return json(res, status >= 400 && status < 600 ? status : 500, {
      error: String(error.message || 'Authentication request failed.').slice(0, 400),
      code: error.code || undefined,
    });
  }
};
