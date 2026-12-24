# Ajay Outfits — Server-managed Supabase Auth

This release replaces browser-persisted Supabase sessions with a same-origin authentication backend. The real Supabase refresh token is held only in the `__Host-ao_refresh` cookie (`HttpOnly; Secure; SameSite=Lax; Path=/`). The browser receives only a short-lived access token in JavaScript memory; the Supabase client is configured with `persistSession:false`, `autoRefreshToken:false`, and `detectSessionInUrl:false`. The actual refresh token is never returned in JSON and is not written to localStorage/sessionStorage.

## Vercel environment variables

Set these for Production (and Preview only if Preview auth is intentionally enabled):

- `SUPABASE_URL` = `https://dffhwmlojjosgspzwtzj.supabase.co`
- `SUPABASE_ANON_KEY` = the existing public anon/publishable key already used by the storefront. Do not use a service-role key.
- `SITE_URL` = `https://ajayoutfits.vercel.app`

Redeploy after adding or changing environment variables.

## Additional security controls in this release

- Authentication endpoints apply action-specific request limits: password login 12 attempts per 15 minutes; signup and recovery 5 attempts per hour; verification 10 attempts per 15 minutes; session restoration and refresh 60 requests per minute each; logout 30 requests per minute. Limits are tracked by client IP and, where applicable, a hashed email/token identity. A per-instance fallback is included, but Vercel serverless instances do not share memory; configure the durable Upstash REST variables below before relying on global rate limiting in Production.
- Optional durable rate limiting uses Upstash Redis REST. Add these Vercel environment variables to Preview first, test, then add them to Production when approved:
  - UPSTASH_REDIS_REST_URL = the HTTPS REST URL from your Upstash database.
  - UPSTASH_REDIS_REST_TOKEN = its REST token (mark as Secret).
  - RATE_LIMIT_HASH_SECRET = a newly generated random secret of at least 32 bytes (mark as Secret).
- If Upstash variables are absent, only the per-instance fallback operates; it is supplemental and is not a global Vercel rate limit. Do not treat that fallback as sufficient protection against distributed abuse.
- Vercel adds a compatibility-conscious Content-Security-Policy: object-src 'none'; base-uri 'self'; frame-ancestors 'self'. It blocks plugin objects and untrusted base/frame injection without imposing a script allowlist that could break the existing inline storefront scripts.
- Confirmation and recovery email links now open a lightweight same-origin confirmation page. A person must press its button before the one-time Supabase token is consumed. This reduces accidental token consumption by email link scanners that only fetch the URL.

## Required Supabase Auth dashboard configuration

No database, table, RLS policy, Edge Function, or service-role setting is changed by this release. Two Auth email templates and the Auth redirect allowlist must be configured for server-side verification; without these dashboard settings, email confirmation and password recovery cannot be completed without exposing one-time session material to the browser.

1. In **Authentication → URL Configuration**, set Site URL to `https://ajayoutfits.vercel.app`.
2. Add `https://ajayoutfits.vercel.app/**` to the Redirect URLs allowlist. If a custom domain is used, add its matching wildcard too.
3. In **Authentication → Email Templates → Confirm signup**, replace the confirmation link with this server endpoint (retain your existing Ajay Outfits email design and copy):

   `https://ajayoutfits.vercel.app/api/auth?action=verify&type=signup&token_hash={{ .TokenHash }}`

4. In **Authentication → Email Templates → Reset Password**, use:

   `https://ajayoutfits.vercel.app/api/auth?action=verify&type=recovery&token_hash={{ .TokenHash }}`

5. Keep the Google provider enabled. Its Google Cloud **Authorized redirect URI** remains the existing Supabase callback:

   `https://dffhwmlojjosgspzwtzj.supabase.co/auth/v1/callback`

   The app's server callback is `https://ajayoutfits.vercel.app/api/auth?action=oauth-callback`, which is covered by the redirect wildcard in step 2. Do not replace the Google Cloud callback with the app URL.

## What the server handles

- Email/password sign-in and sign-up through Supabase Auth REST endpoints.
- Google OAuth using server-held PKCE verifier in a short-lived HttpOnly cookie.
- Email confirmation and password-recovery token-hash verification on the server.
- Refresh-token rotation and session restoration through the HttpOnly cookie.
- Logout and cookie revocation/clearing.
- Same-origin checks for state-changing POST requests, no-store responses, and cross-tab sign-in/sign-out notifications.

The storefront continues to use the Supabase JS client for normal user-scoped database, Storage, Realtime, and Edge Function calls. Those requests use the short-lived access token held in memory; RLS remains the authorization boundary. The real refresh token is not available to page JavaScript.

## First visit after deployment

The page removes any legacy Supabase `*-auth-token` localStorage entries left by older browser-client releases. If the browser already has the previous `__Host-ao_refresh` HttpOnly cookie, the new backend can restore it. If it has only an old localStorage session and no HttpOnly cookie, the user must sign in once again. Cart, wishlist, product data, orders, and database records are not deleted.

## Verification checklist

After deploying and applying the Auth dashboard settings:

1. Sign in with email/password. In DevTools → Application → Cookies, confirm `__Host-ao_refresh` is HttpOnly, Secure, SameSite=Lax, Path=/.
2. In DevTools → Application → Local Storage and Session Storage, confirm there is no `sb-...-auth-token` session key.
3. Inspect `/api/auth?action=password`, `/api/auth?action=session`, and `/api/auth?action=refresh` responses: none may contain the real refresh token. The JSON session uses a non-secret sentinel string for SDK compatibility.
4. Reload and confirm the account remains signed in.
5. Test Google sign-in, new registration + confirmation email (open the email link, then press the confirmation button), forgot password + new password (open the link, then press Continue to password reset), account password change, logout, and logout in another open tab.
6. Test customer, seller, and admin pages plus orders, Realtime notifications, Storage uploads, and Edge Function calls.

The source package has passed local syntax and mocked endpoint smoke tests. It has not been deployed or tested against the live Supabase project from this workspace. Complete the live checklist before treating the production rollout as verified.

Links generated by the old default Supabase email templates before this release may still redirect with browser URL fragments. After updating the two templates, request fresh confirmation/reset links rather than relying on old emails.
