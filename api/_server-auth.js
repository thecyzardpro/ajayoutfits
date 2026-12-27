'use strict';
const crypto = require('crypto');
const SESSION_COOKIE = '__Host-ao_session';
const LEGACY_REFRESH_COOKIE = '__Host-ao_refresh';
const COOKIE_AGE = 60 * 60 * 24 * 30;
const RECOVERY_SESSION_AGE = 15 * 60;
const SESSION_PREFIX = 'ao:session:';
const RELAY_PREFIX = 'ao:realtime-ticket:';
const SENTINEL = 'ao-server-managed-session';

function envConfig() {
  const url = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = String(process.env.SUPABASE_ANON_KEY || '');
  if (!url || !key) throw new Error('Server configuration is missing SUPABASE_URL or SUPABASE_ANON_KEY.');
  return { url, key };
}
async function redis(command) {
  const url = String(process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/$/, '');
  const token = String(process.env.UPSTASH_REDIS_REST_TOKEN || '');
  if (!url || !token) throw new Error('Server-side session storage is not configured. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN.');
  let response;
  try {
    response = await fetch(`${url}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify([command]),
      signal: AbortSignal.timeout(8000)
    });
  } catch (_) {
    throw new Error('Session storage is temporarily unavailable.');
  }
  if (!response.ok) throw new Error('Session storage is temporarily unavailable.');
  const result = await response.json();
  if (!Array.isArray(result) || result[0]?.error) throw new Error('Session storage returned an invalid response.');
  return result[0]?.result;
}
function digest(value) { return crypto.createHash('sha256').update(String(value)).digest('hex'); }
function validSessionId(value) { return /^[A-Za-z0-9_-]{40,60}$/.test(String(value || '')); }
function parseCookies(header = '') {
  const out = {};
  for (const part of String(header).split(';')) {
    const i = part.indexOf('='); if (i < 0) continue;
    const key = part.slice(0, i).trim(); const value = part.slice(i + 1).trim();
    if (key) { try { out[key] = decodeURIComponent(value); } catch (_) { out[key] = value; } }
  }
  return out;
}
function sessionCookie(value, maxAge = COOKIE_AGE) {
  return `${SESSION_COOKIE}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}
function clearSessionCookie() { return `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`; }
function clearLegacyCookie() { return `${LEGACY_REFRESH_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`; }
async function supabaseRequest(path, method = 'GET', body, accessToken) {
  const { url, key } = envConfig();
  const headers = { apikey: key, Authorization: `Bearer ${accessToken || key}`, Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let response;
  try {
    response = await fetch(`${url}/auth/v1/${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(12000)
    });
  } catch (error) {
    const timeout = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    const failure = new Error(timeout ? 'Authentication provider timed out.' : 'Authentication provider is temporarily unavailable.');
    failure.code = timeout ? 'AUTH_TIMEOUT' : 'AUTH_NETWORK_ERROR';
    throw failure;
  }
  const raw = await response.text(); let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch (_) { data = { message: raw.slice(0, 400) }; }
  if (!response.ok) { const error = new Error(data.msg || data.message || data.error_description || data.error || `Authentication request failed (${response.status}).`); error.status = response.status; error.code = data.code || data.error_code || ''; throw error; }
  return data;
}
function normalizeRecord(data) {
  const expiresIn = Math.max(0, Number(data?.expires_in) || 0);
  const expiresAt = Number(data?.expires_at) || Math.floor(Date.now() / 1000) + expiresIn;
  if (!data?.access_token || !data?.refresh_token || !data?.user) throw new Error('The authentication provider returned an incomplete session.');
  return { access_token: data.access_token, refresh_token: data.refresh_token, expires_at: expiresAt, user: data.user, created_at: Date.now() };
}
async function createSession(data, options = {}) {
  const id = crypto.randomBytes(32).toString('base64url');
  const recovery = options.recovery === true;
  const maxAge = recovery ? RECOVERY_SESSION_AGE : COOKIE_AGE;
  const record = { ...normalizeRecord(data), ...(recovery ? { recovery: true, recovery_expires_at: Math.floor(Date.now() / 1000) + maxAge } : {}) };
  await redis(['SET', SESSION_PREFIX + digest(id), JSON.stringify(record), 'EX', String(maxAge)]);
  return { id, record, maxAge };
}
async function readSession(id) {
  if (!validSessionId(id)) return null;
  const raw = await redis(['GET', SESSION_PREFIX + digest(id)]);
  if (!raw) return null;
  try { const record = JSON.parse(raw); return record && record.refresh_token && record.user ? record : null; } catch (_) { return null; }
}
async function deleteSession(id) {
  if (!validSessionId(id)) return;
  await redis(['DEL', SESSION_PREFIX + digest(id)]);
}
async function getFreshSession(id) {
  let record = await readSession(id);
  if (!record) return null;
  const now = Math.floor(Date.now() / 1000);
  if (record.recovery === true) {
    const recoveryExpiresAt = Number(record.recovery_expires_at || 0);
    if (!recoveryExpiresAt || now >= recoveryExpiresAt) { await deleteSession(id); return null; }
  }
  if (Number(record.expires_at || 0) > now + 180) return record;

  const sessionKey = SESSION_PREFIX + digest(id);
  const lockKey = 'ao:session-refresh-lock:' + digest(id);
  const lock = crypto.randomBytes(16).toString('hex');
  // Keep the lease comfortably above the combined worst-case time for the
  // bounded Redis reads/writes and the bounded Supabase refresh request.
  // This prevents another serverless worker from reusing a rotating token
  // while the first worker is still completing its compare-and-swap.
  const acquired = await redis(['SET', lockKey, lock, 'NX', 'EX', '60']);

  if (acquired !== 'OK') {
    // Another request owns the refresh. Wait for its compare-and-swap write,
    // but fail closed if it does not finish; never start a parallel refresh.
    for (let i = 0; i < 30; i++) {
      await new Promise(resolve => setTimeout(resolve, 500));
      record = await readSession(id);
      if (!record) return null;
      if (Number(record.expires_at || 0) > Math.floor(Date.now() / 1000) + 150) return record;
    }
    throw new Error('Session refresh is still in progress. Retry shortly.');
  }

  try {
    const currentRaw = await redis(['GET', sessionKey]);
    if (!currentRaw) return null;
    try { record = JSON.parse(currentRaw); } catch (_) { return null; }
    if (!record?.refresh_token || !record?.user) return null;

    // A previous worker may have completed immediately before this lock was acquired.
    if (Number(record.expires_at || 0) > Math.floor(Date.now() / 1000) + 180) return record;

    let refreshed;
    try {
      refreshed = await supabaseRequest('token?grant_type=refresh_token', 'POST', { refresh_token: record.refresh_token });
    } catch (error) {
      // Only invalidate the exact session version that failed. If another
      // request already rotated the refresh token, preserve that newer session.
      if ([400, 401].includes(Number(error.status))) {
        const deleteIfUnchanged = "if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) else return 0 end";
        try { await redis(['EVAL', deleteIfUnchanged, '1', sessionKey, currentRaw]); } catch (_) {}
      }
      throw error;
    }

    const next = { ...record, ...normalizeRecord(refreshed), created_at: record.created_at || Date.now() };
    const saveIfUnchanged = "if redis.call('GET',KEYS[1])==ARGV[1] then redis.call('SET',KEYS[1],ARGV[2],'EX',ARGV[3]); return 1 else return 0 end";
    const remainingTtl = next.recovery === true ? Math.max(1, Number(next.recovery_expires_at || 0) - Math.floor(Date.now() / 1000)) : COOKIE_AGE;
    const saved = await redis(['EVAL', saveIfUnchanged, '1', sessionKey, currentRaw, JSON.stringify(next), String(remainingTtl)]);
    if (Number(saved) !== 1) return await readSession(id);
    return next;
  } finally {
    // Release only our own lock; never delete a lock acquired by another worker.
    try {
      await redis(['EVAL', "if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) else return 0 end", '1', lockKey, lock]);
    } catch (_) {}
  }
}
async function getAccessToken(id) {
  const record = await getFreshSession(id);
  return record?.access_token || null;
}
async function createRealtimeTicket(sessionId) {
  const ticket = crypto.randomBytes(32).toString('base64url');
  const payload = JSON.stringify({ session_id: validSessionId(sessionId) ? sessionId : null, issued_at: Date.now() });
  await redis(['SET', RELAY_PREFIX + digest(ticket), payload, 'EX', '1800']);
  return ticket;
}
async function resolveRealtimeTicket(ticket) {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(String(ticket || ''))) return null;
  const ticketKey = RELAY_PREFIX + digest(ticket);
  const raw = await redis(['GET', ticketKey]);
  if (!raw) return null;
  let data; try { data = JSON.parse(raw); } catch (_) { return null; }

  // Resolve/refresh first. A transient refresh failure must not burn the ticket.
  const accessToken = data?.session_id
    ? await getAccessToken(data.session_id)
    : envConfig().key;
  if (!accessToken) return null;

  // Consume atomically only after successful resolution. Concurrent replays
  // cannot both obtain a token; a failed refresh leaves the ticket retryable.
  const consume = "if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) else return 0 end";
  const consumed = await redis(['EVAL', consume, '1', ticketKey, raw]);
  return Number(consumed) === 1 ? accessToken : null;
}
function publicSession(record) {
  if (!record?.user) return null;
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = Math.max(now + 60, Number(record.expires_at) || now + 300);
  // Opaque local sentinel only. The browser never receives a JWT-shaped token.
  return { access_token: SENTINEL, token_type: 'bearer', expires_in: Math.max(0, expiresAt - now), expires_at: expiresAt, user: record.user, refresh_token: SENTINEL };
}
module.exports = { SESSION_COOKIE, LEGACY_REFRESH_COOKIE, COOKIE_AGE, SENTINEL, parseCookies, sessionCookie, clearSessionCookie, clearLegacyCookie, supabaseRequest, createSession, readSession, deleteSession, getFreshSession, getAccessToken, createRealtimeTicket, resolveRealtimeTicket, publicSession, validSessionId, envConfig };
