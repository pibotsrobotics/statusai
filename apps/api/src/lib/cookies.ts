import { env } from './env'

/**
 * Cookie options shared by login, OAuth callbacks, and any other place that
 * sets the session/csrf cookies.
 *
 * Production setup (custom domain):
 *   Web: https://machine.nahyan.space
 *   API: https://api.machine.nahyan.space
 *   Both share `.machine.nahyan.space` — so we set Domain to that and the
 *   cookies become FIRST-PARTY on both. With sameSite=lax this is solid
 *   across all browsers (Brave, Safari, Firefox included — none of the
 *   third-party-cookie blocking applies).
 *
 * Dev setup:
 *   Same-origin via the vite proxy (vite.config.ts → /api → localhost:3099).
 *   sameSite=lax, no secure (localhost has no TLS), no Domain.
 *
 * The COOKIE_DOMAIN env var lets ops override the parent domain (e.g. if
 * the app moves to a different domain) without a code change.
 */

const PROD_COOKIE_DOMAIN = process.env.COOKIE_DOMAIN ?? '.machine.nahyan.space'

export function sessionCookieOptions() {
  const isProd = env.NODE_ENV === 'production'
  return {
    httpOnly: true,
    sameSite: 'lax' as const, // works in prod because cookies are now first-party via Domain
    secure: isProd,
    path: '/',
    ...(isProd ? { domain: PROD_COOKIE_DOMAIN } : {}),
  }
}

export function csrfCookieOptions() {
  const isProd = env.NODE_ENV === 'production'
  return {
    httpOnly: false, // readable by JS — that's the whole point of CSRF token
    sameSite: 'lax' as const,
    secure: isProd,
    path: '/',
    ...(isProd ? { domain: PROD_COOKIE_DOMAIN } : {}),
  }
}
