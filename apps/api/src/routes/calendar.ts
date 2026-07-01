import type { FastifyInstance } from 'fastify'
import { requireAuth } from '../middleware/auth'
import { prisma } from '../lib/prisma'
import { encrypt } from '../lib/crypto'
import { getAuthUrl, createOAuthClient, revokeAndDelete } from '../services/google/oauthClient'
import { google } from 'googleapis'
import crypto from 'crypto'

export async function calendarRoutes(app: FastifyInstance) {

  // GET /api/v1/calendar/account — current connection status + sync-error count
  app.get('/account', { preHandler: requireAuth }, async (req, reply) => {
    const account = await prisma.googleCalendarAccount.findUnique({
      where: { userId: req.userId },
    })
    if (!account) return reply.send({ data: { connected: false } })

    // Count entities currently in error state so the UI can surface a warning.
    // We count meetings and tasks separately — both can drift independently.
    const [meetingErrors, taskErrors] = await Promise.all([
      prisma.meeting.count({ where: { syncStatus: 'error', deletedAt: null } }),
      prisma.task.count({ where: { syncStatus: 'error', deletedAt: null } }),
    ])

    return reply.send({
      data: {
        connected: true,
        email: account.email,
        status: account.status,
        primaryCalendarId: account.primaryCalendarId,
        lastIncrementalAt: account.lastIncrementalAt,
        syncErrors: { meetings: meetingErrors, tasks: taskErrors },
      },
    })
  })

  // GET /api/v1/calendar/sync-errors — list entities currently in error state
  app.get('/sync-errors', { preHandler: requireAuth }, async (req, reply) => {
    const [meetings, tasks] = await Promise.all([
      prisma.meeting.findMany({
        where: { syncStatus: 'error', deletedAt: null },
        select: { id: true, refId: true, title: true, syncError: true, lastSyncedAt: true },
        orderBy: { updatedAt: 'desc' },
        take: 50,
      }),
      prisma.task.findMany({
        where: { syncStatus: 'error', deletedAt: null },
        select: { id: true, refId: true, title: true, syncError: true, lastSyncedAt: true },
        orderBy: { updatedAt: 'desc' },
        take: 50,
      }),
    ])
    return reply.send({ data: { meetings, tasks } })
  })

  // GET /api/v1/calendar/oauth/start — redirect to Google consent
  // Generates a CSRF-protection `state` token, stashes it in a signed short-lived
  // cookie, and embeds it in the Google authorization URL. The callback verifies
  // that the returned `state` matches the cookie before exchanging the code.
  app.get('/oauth/start', { preHandler: requireAuth }, async (req, reply) => {
    const state = crypto.randomBytes(16).toString('hex')
    reply.setCookie('gc_oauth_state', state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/api/v1/calendar/oauth/callback',
      maxAge: 600, // 10 minutes
    })
    const url = getAuthUrl(state)
    return reply.redirect(url)
  })

  // GET /api/v1/calendar/oauth/callback — exchange code for tokens
  app.get('/oauth/callback', async (req, reply) => {
    const { code, state, error } = req.query as { code?: string; state?: string; error?: string }
    const appBase = process.env.CORS_ORIGIN ?? 'http://localhost:5173'

    if (error) return reply.redirect(`${appBase}/settings?calendar=error&reason=${encodeURIComponent(error)}`)
    if (!code) return reply.redirect(`${appBase}/settings?calendar=error&reason=no_code`)

    // CSRF check: state from query must match the cookie we set on /oauth/start
    const cookieState = req.cookies['gc_oauth_state']
    reply.clearCookie('gc_oauth_state', { path: '/api/v1/calendar/oauth/callback' })
    if (!state || !cookieState || state !== cookieState) {
      return reply.redirect(`${appBase}/settings?calendar=error&reason=state_mismatch`)
    }

    try {
      // Identify logged-in user from session cookie (same mechanism as requireAuth)
      const sessionToken = req.cookies['session']
      if (!sessionToken) return reply.redirect(`${appBase}/settings?calendar=error&reason=not_logged_in`)

      const session = await prisma.session.findUnique({
        where: { token: sessionToken },
      })
      if (!session || session.expiresAt < new Date()) {
        return reply.redirect(`${appBase}/settings?calendar=error&reason=not_logged_in`)
      }
      const userId = session.userId

      const client = createOAuthClient()
      const { tokens } = await client.getToken(code)
      client.setCredentials(tokens)

      // Validate required token fields before we touch the DB. `expiry_date` and
      // `access_token` are always returned on a successful code exchange. The
      // `refresh_token` is only returned on first consent — but because we send
      // prompt=consent on every start, we should always get one. If we don't,
      // surface the error rather than silently storing junk.
      if (!tokens.access_token || !tokens.expiry_date) {
        console.error('[oauth] missing access_token or expiry_date in token response')
        return reply.redirect(`${appBase}/settings?calendar=error&reason=incomplete_tokens`)
      }

      // Check for an existing account for this Google identity. If another user
      // previously connected the same Google account and didn't disconnect cleanly,
      // delete that orphan row so the unique constraint on googleSub doesn't fire.
      const oauth2 = google.oauth2({ version: 'v2', auth: client })
      const { data: userInfo } = await oauth2.userinfo.get()
      if (!userInfo.id || !userInfo.email) {
        return reply.redirect(`${appBase}/settings?calendar=error&reason=userinfo_failed`)
      }

      const existingByGoogleSub = await prisma.googleCalendarAccount.findUnique({
        where: { googleSub: userInfo.id },
      })
      if (existingByGoogleSub && existingByGoogleSub.userId !== userId) {
        await prisma.googleCalendarAccount.delete({ where: { id: existingByGoogleSub.id } })
      }

      // For updates we need an existing row to compare against — if this is a
      // re-connect on the same user and Google omits refresh_token (rare with
      // prompt=consent, but possible), keep the previous one.
      const existingForUser = await prisma.googleCalendarAccount.findUnique({
        where: { userId },
      })

      if (!existingForUser && !tokens.refresh_token) {
        // First-time connect must include a refresh token, otherwise we can't
        // refresh later. Tell the user to revoke at Google and retry.
        return reply.redirect(`${appBase}/settings?calendar=error&reason=no_refresh_token`)
      }

      await prisma.googleCalendarAccount.upsert({
        where: { userId },
        create: {
          userId,
          googleSub: userInfo.id,
          email: userInfo.email,
          accessTokenEnc: encrypt(tokens.access_token),
          refreshTokenEnc: encrypt(tokens.refresh_token!),
          accessTokenExpires: new Date(tokens.expiry_date),
          scope: tokens.scope ?? '',
          status: 'active',
        },
        update: {
          googleSub: userInfo.id,
          email: userInfo.email,
          accessTokenEnc: encrypt(tokens.access_token),
          ...(tokens.refresh_token ? { refreshTokenEnc: encrypt(tokens.refresh_token) } : {}),
          accessTokenExpires: new Date(tokens.expiry_date),
          scope: tokens.scope ?? '',
          status: 'active',
        },
      })

      return reply.redirect(`${appBase}/settings?calendar=connected`)
    } catch (err: any) {
      console.error('OAuth callback error:', err)
      return reply.redirect(`${appBase}/settings?calendar=error&reason=token_exchange_failed`)
    }
  })

  // POST /api/v1/calendar/disconnect
  app.post('/disconnect', { preHandler: requireAuth }, async (req, reply) => {
    await revokeAndDelete(req.userId)
    return reply.send({ data: { disconnected: true } })
  })

  // GET /api/v1/calendar/inbox/count
  app.get('/inbox/count', { preHandler: requireAuth }, async (req, reply) => {
    const account = await prisma.googleCalendarAccount.findUnique({ where: { userId: req.userId } })
    if (!account) return reply.send({ data: { count: 0 } })
    const count = await prisma.calendarInboxItem.count({
      where: { accountId: account.id, status: 'pending' },
    })
    return reply.send({ data: { count } })
  })

  // GET /api/v1/calendar/inbox
  app.get('/inbox', { preHandler: requireAuth }, async (req, reply) => {
    const { status = 'pending' } = req.query as { status?: string }
    const account = await prisma.googleCalendarAccount.findUnique({ where: { userId: req.userId } })
    if (!account) return reply.send({ data: [] })
    const items = await prisma.calendarInboxItem.findMany({
      where: { accountId: account.id, status },
      orderBy: { startsAt: 'asc' },
    })
    return reply.send({ data: items })
  })

  // POST /api/v1/calendar/inbox/:id/dismiss
  app.post('/inbox/:id/dismiss', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const item = await prisma.calendarInboxItem.update({
      where: { id },
      data: { status: 'dismissed', dismissedAt: new Date() },
    })
    return reply.send({ data: item })
  })

  // POST /api/v1/calendar/inbox/:id/undismiss
  app.post('/inbox/:id/undismiss', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const item = await prisma.calendarInboxItem.update({
      where: { id },
      data: { status: 'pending', dismissedAt: null },
    })
    return reply.send({ data: item })
  })

  // POST /api/v1/calendar/sync/run
  // Synchronous: awaits the user's pull so the response carries `pulled` +
  // `errors`. Lets the UI show "Synced 12 new" / "Sync failed: …" instead of
  // a fire-and-forget "triggered" toast that never resolves.
  app.post('/sync/run', { preHandler: requireAuth }, async (req, reply) => {
    const { runSyncForUser } = await import('../services/google/cron')
    const { writeAudit } = await import('../lib/audit')

    const result = await runSyncForUser(req.userId)

    if (result.errors.length > 0) {
      await writeAudit({
        entityType: 'Sync',
        entityId: req.userId,
        entityName: 'Manual sync',
        action: 'manual_error',
        actorUserId: req.userId,
        after: { errors: result.errors, pulled: result.pulled },
      }).catch(() => { /* never block on audit-write failure */ })
    } else if (result.pulled > 0) {
      // Successful no-op syncs (pulled=0) skip the log to keep it skimmable.
      await writeAudit({
        entityType: 'Sync',
        entityId: req.userId,
        entityName: `${result.pulled} new item${result.pulled === 1 ? '' : 's'}`,
        action: 'manual_complete',
        actorUserId: req.userId,
        after: { pulled: result.pulled },
      }).catch(() => { /* never block on audit-write failure */ })
    }

    return reply.send({ data: result })
  })

  // POST /api/v1/calendar/inbox/:id/approve
  app.post('/inbox/:id/approve', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const body = req.body as {
      as: 'meeting' | 'task'
      mainProjectId?: string
      subProjectId?: string
      priority?: string
    }

    const item = await prisma.calendarInboxItem.findUnique({ where: { id } })
    if (!item) return reply.code(404).send({ error: 'Not found' })
    if (item.status !== 'pending') return reply.code(400).send({ error: 'Item already processed' })

    let approvedMeetingId: string | null = null
    let approvedTaskId: string | null = null

    if (body.as === 'meeting') {
      const meeting = await prisma.meeting.create({
        data: {
          title: item.title,
          meetingDate: item.startsAt ?? new Date(),
          content: JSON.parse(item.rawPayload).description ?? '',
          googleEventId: item.googleItemId,
          googleCalendarId: item.googleCalendarId,
          googleEtag: item.etag,
          syncStatus: 'synced',
          lastSyncedAt: new Date(),
          ...(body.mainProjectId ? { mainProjectId: body.mainProjectId } : {}),
          ...(body.subProjectId ? { subProjectId: body.subProjectId } : {}),
        },
      })
      approvedMeetingId = meeting.id
    } else if (body.as === 'task') {
      const task = await prisma.task.create({
        data: {
          title: item.title,
          dueDate: item.startsAt,
          status: 'open',
          priority: body.priority ?? 'medium',
          googleTaskId: item.source === 'tasks' ? item.googleItemId : null,
          googleEventId: item.source === 'calendar' ? item.googleItemId : null,
          syncStatus: 'synced',
          lastSyncedAt: new Date(),
          ...(body.mainProjectId ? { mainProjectId: body.mainProjectId } : {}),
          ...(body.subProjectId ? { subProjectId: body.subProjectId } : {}),
        },
      })
      approvedTaskId = task.id
    }

    const updated = await prisma.calendarInboxItem.update({
      where: { id },
      data: {
        status: 'approved',
        approvedAs: body.as,
        approvedMeetingId,
        approvedTaskId,
      },
    })

    return reply.send({ data: updated })
  })
}
