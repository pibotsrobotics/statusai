import { google } from 'googleapis'
import { prisma } from '../../lib/prisma'
import { getClientForUser } from './oauthClient'

function toGoogleEvent(meeting: any) {
  // Default to a 1-hour event. (Meeting schema doesn't have endDate or location
  // today — referencing them previously was dead code that produced wrong-time
  // events. When we add those fields, plug them in here.)
  // We intentionally omit `timeZone` and let Google infer from the ISO offset
  // in the dateTime string — hard-coding 'UTC' caused events to display at the
  // wrong local time for users not in UTC.
  const start = new Date(meeting.meetingDate)
  const end = new Date(start.getTime() + 60 * 60 * 1000)
  return {
    summary: meeting.title,
    description: meeting.content ?? '',
    start: { dateTime: start.toISOString() },
    end: { dateTime: end.toISOString() },
    extendedProperties: {
      private: { machineMeetingId: meeting.id },
    },
  }
}

async function getCalendarClient(userId: string) {
  const auth = await getClientForUser(userId)
  return google.calendar({ version: 'v3', auth })
}

async function getAccount(userId: string) {
  return prisma.googleCalendarAccount.findUnique({ where: { userId } })
}

export async function pushMeeting(
  meetingId: string,
  op: 'create' | 'update' | 'delete',
  userId: string,
) {
  const meeting = await prisma.meeting.findUnique({ where: { id: meetingId } })
  if (!meeting) return

  const account = await getAccount(userId)
  if (!account || account.status !== 'active') return

  // If an "update" arrives for a meeting that was never pushed to Google
  // (e.g. created while disconnected), upgrade it to a "create".
  const effectiveOp = op === 'update' && !meeting.googleEventId ? 'create' : op

  try {
    const cal = await getCalendarClient(userId)
    const calendarId = account.primaryCalendarId

    if (effectiveOp === 'create') {
      const res = await cal.events.insert({
        calendarId,
        requestBody: toGoogleEvent(meeting),
      })
      await prisma.meeting.update({
        where: { id: meetingId },
        data: {
          googleEventId: res.data.id,
          googleCalendarId: calendarId,
          googleEtag: res.data.etag,
          syncStatus: 'synced',
          syncError: null,
          lastSyncedAt: new Date(),
        },
      })
    } else if (effectiveOp === 'update' && meeting.googleEventId) {
      const res = await cal.events.patch({
        calendarId: meeting.googleCalendarId ?? calendarId,
        eventId: meeting.googleEventId,
        requestBody: toGoogleEvent(meeting),
      })
      await prisma.meeting.update({
        where: { id: meetingId },
        data: {
          googleEtag: res.data.etag,
          syncStatus: 'synced',
          syncError: null,
          lastSyncedAt: new Date(),
        },
      })
    } else if (effectiveOp === 'delete' && meeting.googleEventId) {
      try {
        await cal.events.delete({
          calendarId: meeting.googleCalendarId ?? calendarId,
          eventId: meeting.googleEventId,
        })
      } catch (e: any) {
        if (e?.code !== 404 && e?.code !== 410) throw e
      }
      await prisma.meeting.update({
        where: { id: meetingId },
        data: { syncStatus: 'local', googleEventId: null, googleCalendarId: null, googleEtag: null },
      })
    }
  } catch (err: any) {
    console.error(`[calendarSync] pushMeeting ${effectiveOp} failed:`, err?.message)
    await prisma.meeting.update({
      where: { id: meetingId },
      data: { syncStatus: 'error', syncError: err?.message ?? 'Unknown error' },
    })
  }
}
