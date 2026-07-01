import { google } from 'googleapis'
import { prisma } from '../../lib/prisma'
import { encrypt, decrypt } from '../../lib/crypto'

const SCOPES = [
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/tasks',
  'openid',
  'email',
  'profile',
]

export function createOAuthClient() {
  return new google.auth.OAuth2(
    process.env.GOOGLE_OAUTH_CLIENT_ID,
    process.env.GOOGLE_OAUTH_CLIENT_SECRET,
    process.env.GOOGLE_OAUTH_REDIRECT_URI,
  )
}

export function getAuthUrl(state: string): string {
  const client = createOAuthClient()
  return client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: SCOPES,
    state,
  })
}

export async function getClientForUser(userId: string) {
  const account = await prisma.googleCalendarAccount.findUnique({ where: { userId } })
  if (!account) throw new Error('No Google account connected')
  if (account.status === 'reauth_required') throw new Error('Google account requires re-authentication')

  const client = createOAuthClient()
  client.setCredentials({
    access_token: decrypt(account.accessTokenEnc),
    refresh_token: decrypt(account.refreshTokenEnc),
    expiry_date: account.accessTokenExpires.getTime(),
  })

  // Auto-refresh if token expires within 60 seconds
  if (account.accessTokenExpires.getTime() - Date.now() < 60_000) {
    try {
      const { credentials } = await client.refreshAccessToken()
      if (!credentials.access_token || !credentials.expiry_date) {
        throw new Error('Refresh returned no access_token / expiry_date')
      }
      await prisma.googleCalendarAccount.update({
        where: { userId },
        data: {
          accessTokenEnc: encrypt(credentials.access_token),
          accessTokenExpires: new Date(credentials.expiry_date),
          // Google sometimes rotates the refresh token — persist if returned.
          ...(credentials.refresh_token
            ? { refreshTokenEnc: encrypt(credentials.refresh_token) }
            : {}),
        },
      })
      client.setCredentials(credentials)
    } catch {
      await prisma.googleCalendarAccount.update({
        where: { userId },
        data: { status: 'reauth_required' },
      })
      throw new Error('Google token refresh failed — reconnect required')
    }
  }

  return client
}

export async function revokeAndDelete(userId: string) {
  const account = await prisma.googleCalendarAccount.findUnique({ where: { userId } })
  if (!account) return
  try {
    const client = createOAuthClient()
    client.setCredentials({ refresh_token: decrypt(account.refreshTokenEnc) })
    await client.revokeCredentials()
  } catch { /* best effort */ }
  await prisma.googleCalendarAccount.delete({ where: { userId } })
}
