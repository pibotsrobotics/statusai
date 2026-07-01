import { google } from 'googleapis'
import { prisma } from '../../lib/prisma'
import { getClientForUser } from './oauthClient'
import { classifyCalendarEvent, classifyGoogleTask } from './inboxClassifier'

async function upsertInboxItem(accountId: string, source: 'calendar' | 'tasks', item: {
  googleItemId: string
  googleCalendarId?: string
  googleTasklistId?: string
  etag?: string | null
  title: string
  startsAt?: Date | null
  endsAt?: Date | null
  isAllDay?: boolean
  rawPayload: string
}) {
  const existing = await prisma.calendarInboxItem.findFirst({
    where: { accountId, source, googleItemId: item.googleItemId },
  })

  if (existing) {
    if (existing.status === 'approved') return // already handled
    if (existing.status === 'dismissed' && existing.etag === item.etag) return // unchanged dismissed item
    // Re-surface dismissed items if they changed (etag different)
    await prisma.calendarInboxItem.update({
      where: { id: existing.id },
      data: {
        title: item.title,
        startsAt: item.startsAt,
        endsAt: item.endsAt,
        etag: item.etag,
        rawPayload: item.rawPayload,
        lastSeenAt: new Date(),
        // Re-open dismissed items if they were edited
        ...(existing.status === 'dismissed' && existing.etag !== item.etag
          ? { status: 'pending', dismissedAt: null }
          : {}),
      },
    })
  } else {
    await prisma.calendarInboxItem.create({
      data: {
        accountId,
        source,
        googleItemId: item.googleItemId,
        googleCalendarId: item.googleCalendarId,
        googleTasklistId: item.googleTasklistId,
        etag: item.etag,
        title: item.title,
        startsAt: item.startsAt,
        endsAt: item.endsAt,
        isAllDay: item.isAllDay ?? false,
        rawPayload: item.rawPayload,
        status: 'pending',
        firstSeenAt: new Date(),
        lastSeenAt: new Date(),
      },
    })
  }
}

async function reconcileLinkedMeeting(event: any) {
  // Update the linked Machine meeting with any changes from Google
  const machineId = event.extendedProperties?.private?.machineMeetingId
  const meeting = machineId
    ? await prisma.meeting.findUnique({ where: { id: machineId } })
    : await prisma.meeting.findFirst({ where: { googleEventId: event.id } })

  if (!meeting) return

  const newDate = event.start?.dateTime ?? event.start?.date
  await prisma.meeting.update({
    where: { id: meeting.id },
    data: {
      title: event.summary ?? meeting.title,
      meetingDate: newDate ? new Date(newDate) : meeting.meetingDate,
      googleEtag: event.etag,
      syncStatus: 'synced',
      lastSyncedAt: new Date(),
    },
  })
}

export async function pullCalendarEvents(userId: string) {
  const account = await prisma.googleCalendarAccount.findUnique({ where: { userId } })
  if (!account || account.status !== 'active') return

  try {
    const auth = await getClientForUser(userId)
    const cal = google.calendar({ version: 'v3', auth })

    const params: any = {
      calendarId: account.primaryCalendarId,
      singleEvents: true,
      showDeleted: true,
      maxResults: 100,
    }

    if (account.eventsSyncToken) {
      params.syncToken = account.eventsSyncToken
    } else {
      // Full sync: last 30 days to +180 days
      params.timeMin = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
      params.timeMax = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString()
    }

    let nextSyncToken: string | null = null
    let pageToken: string | undefined

    do {
      if (pageToken) params.pageToken = pageToken
      const res = await cal.events.list(params)
      const events = res.data.items ?? []
      nextSyncToken = res.data.nextSyncToken ?? null
      pageToken = res.data.nextPageToken ?? undefined

      for (const event of events) {
        if (!event.id) continue
        const classification = await classifyCalendarEvent(event, account.id)

        if (classification === 'cancelled') {
          // Remove from inbox if pending
          await prisma.calendarInboxItem.updateMany({
            where: { accountId: account.id, source: 'calendar', googleItemId: event.id, status: 'pending' },
            data: { status: 'superseded' },
          })
          // Soft-delete linked meeting if deleted in Google
          const linked = await prisma.meeting.findFirst({ where: { googleEventId: event.id, deletedAt: null } })
          if (linked) {
            await prisma.meeting.update({ where: { id: linked.id }, data: { syncStatus: 'unlinked', googleEventId: null } })
          }
        } else if (classification === 'linked') {
          await reconcileLinkedMeeting(event)
        } else {
          // External — add to inbox
          const startStr = event.start?.dateTime ?? event.start?.date
          const endStr = event.end?.dateTime ?? event.end?.date
          await upsertInboxItem(account.id, 'calendar', {
            googleItemId: event.id,
            googleCalendarId: account.primaryCalendarId,
            etag: event.etag,
            title: event.summary ?? '(no title)',
            startsAt: startStr ? new Date(startStr) : null,
            endsAt: endStr ? new Date(endStr) : null,
            isAllDay: !event.start?.dateTime,
            rawPayload: JSON.stringify(event),
          })
        }
      }
    } while (pageToken)

    if (nextSyncToken) {
      await prisma.googleCalendarAccount.update({
        where: { userId },
        data: { eventsSyncToken: nextSyncToken, lastIncrementalAt: new Date() },
      })
    }
  } catch (err: any) {
    if (err?.code === 410 || err?.response?.status === 410) {
      // Sync token expired — reset and do full sync next time. Treated as
      // recoverable noise, not surfaced to the user.
      await prisma.googleCalendarAccount.update({
        where: { userId },
        data: { eventsSyncToken: null },
      })
    } else if (err?.code === 401 || err?.message?.includes('invalid_grant')) {
      await prisma.googleCalendarAccount.update({
        where: { userId },
        data: { status: 'reauth_required' },
      })
      throw new Error('Reauth required — please reconnect Google Calendar')
    } else {
      console.error('[inboundSync] pullCalendarEvents error:', err?.message)
      throw new Error(err?.message ?? 'Unknown calendar pull error')
    }
  }
}

export async function pullGoogleTasks(userId: string) {
  const account = await prisma.googleCalendarAccount.findUnique({ where: { userId } })
  if (!account || account.status !== 'active') return

  try {
    const auth = await getClientForUser(userId)
    const tasksClient = google.tasks({ version: 'v1', auth })

    // Lazily initialize the tasklist on first poll. Without this, users who
    // connect but never push a task from Machine would never see Google Tasks
    // appear in their inbox.
    const { ensureTasklist } = await import('./tasksSync')
    const tasklistId = account.primaryTasklistId ?? (await ensureTasklist(userId))

    const updatedMin = account.lastIncrementalAt
      ? account.lastIncrementalAt.toISOString()
      : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()

    const res = await tasksClient.tasks.list({
      tasklist: tasklistId,
      updatedMin,
      showDeleted: true,
      showHidden: true,
      maxResults: 100,
    })

    for (const task of res.data.items ?? []) {
      if (!task.id) continue
      const classification = await classifyGoogleTask(task)

      if (classification === 'cancelled') {
        await prisma.calendarInboxItem.updateMany({
          where: { accountId: account.id, source: 'tasks', googleItemId: task.id, status: 'pending' },
          data: { status: 'superseded' },
        })
      } else if (classification === 'external') {
        const dueDate = task.due ? new Date(task.due) : null
        await upsertInboxItem(account.id, 'tasks', {
          googleItemId: task.id,
          googleTasklistId: tasklistId,
          etag: task.etag,
          title: task.title ?? '(no title)',
          startsAt: dueDate,
          endsAt: null,
          isAllDay: true,
          rawPayload: JSON.stringify(task),
        })
      }
    }
  } catch (err: any) {
    if (err?.code === 401 || err?.message?.includes('invalid_grant')) {
      await prisma.googleCalendarAccount.update({
        where: { userId },
        data: { status: 'reauth_required' },
      })
      throw new Error('Reauth required — please reconnect Google Calendar')
    }
    console.error('[inboundSync] pullGoogleTasks error:', err?.message)
    throw new Error(err?.message ?? 'Unknown tasks pull error')
  }
}
