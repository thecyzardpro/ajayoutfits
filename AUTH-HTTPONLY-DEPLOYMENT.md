# Ajay Outfits — Zero-JWT Server-Managed Authentication

This release implements server-managed Supabase authentication with an opaque HttpOnly browser session. Supabase access and refresh JWTs are retained server-side and are never exposed to browser JavaScript.

## Authentication architecture

- The browser receives an opaque session identifier through the `__Host-ao_session` cookie.
- The cookie uses `HttpOnly; Secure; SameSite=Lax; Path=/`.
- The actual Supabase access token and refresh token are stored server-side in Upstash Redis.
- The browser never receives Supabase access or refresh JWTs.
- The Supabase client uses a non-secret sentinel for SDK compatibility and does not persist authentication tokens in localStorage or sessionStorage.
- The browser uses the same-origin authentication backend (BFF) for session restoration, refresh, logout and authentication operations.
- Realtime connections use short-lived server-issued tickets. Supabase credentials are resolved server-side by the Realtime relay.

## Vercel environment configuration

Preserve the existing verified Production and Preview environment variables.

The authentication backend requires the configured Supabase project URL, public anon/publishable key, Upstash Redis REST URL and Upstash Redis REST token.

Do not replace existing credentials, generate new secrets, or change environment variables as part of this documentation update.

The Supabase service-role key must never be exposed to browser JavaScript.

## Session security

- Authentication credentials remain server-side.
- Browser authentication cookies are HttpOnly, Secure and SameSite=Lax.
- Session restoration and refresh are handled by the server.
- Logout revokes the server-managed session and clears the browser session cookie.
- Device session records support individual device revocation and global session revocation.
- Individual device revocation targets only the selected device.
- Revoke All revokes every active device session, including the current administrator session.
- Revoked sessions are detected through device-session heartbeat checks.
- When a revoked session is detected, the browser signs out and redirects to the Home page (`/`).
- Active devices check revocation periodically; remote devices may take up to approximately 15 seconds to detect a revocation while online.

## Realtime security

- Browser clients do not receive Supabase JWT credentials.
- Realtime access uses short-lived opaque tickets.
- The server-side relay resolves tickets and establishes the authenticated upstream connection.
- Existing Realtime functionality and manual refresh remain available.
- Do not expose Supabase access tokens, refresh tokens or internal session credentials in browser responses or logs.

## Authorization and database security

- Supabase Row Level Security remains the authorization boundary for user-scoped database operations.
- Existing database tables, RLS policies, Edge Functions and authorization rules must be preserved.
- Administrative permissions must continue to be enforced server-side and through the existing database authorization policies.
- Do not introduce service-role credentials into browser code.

## Existing storefront functionality

The storefront continues to support its existing user-scoped functionality, including:

- Customer, seller and administrator pages.
- Customer orders and order management.
- Cart and wishlist functionality.
- Supabase Storage.
- Realtime notifications and updates.
- Existing Edge Function integrations.
- Google authentication and existing account flows.

Any authentication changes must preserve these existing features.

## Deployment procedure

1. Validate the authentication backend and its required environment configuration.
2. Deploy and test changes on the designated Preview branch first.
3. Verify login, logout, session restoration and refresh.
4. Verify individual device revocation and Revoke All, including the current administrator session.
5. Verify that revoked sessions return to Home.
6. Verify Google authentication, registration, email confirmation and password recovery using the project's actual deployed implementation.
7. Verify customer, seller and administrator functionality.
8. Verify Realtime connections, notifications, Storage and Edge Function operations.
9. Merge the verified Preview branch into `main`.
10. Confirm the resulting Vercel Production deployment is Ready and repeat critical authentication and revocation tests.

## Important security requirements

- Never expose Supabase access JWTs or refresh JWTs to browser JavaScript.
- Never store authentication JWTs in localStorage or sessionStorage.
- Never replace the opaque HttpOnly session architecture with browser-managed Supabase JWT authentication.
- Never change production environment variables, database policies or Supabase Auth configuration without verifying that the deployed implementation requires the change.
- Preserve all existing storefront functionality and security controls.

## Verification status

The Preview implementation has been tested for individual device revocation, global device-session revocation, administrator self-revocation, automatic sign-out and redirect to Home.

Production verification must be performed after the `main` branch deployment. Preview test results must not be represented as completed Production verification.
