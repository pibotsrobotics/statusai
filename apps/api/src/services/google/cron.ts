import { prisma } from '../../lib/prisma'
import { writeAudit } from '../../lib/audit'
import { pullCalendarEvents, pullGoogleTasks } from './inboundSync'

let cronInterval: NodeJS.Timeout | null = null

export interface SyncResult {
  pulled: number
  errors: string[]
}

/**
 * Run one sync pass for a single user. Returns counts and any non-recoverable
 * errors. Recoverable cases (sync-token expiry → silent reset) are not
 * surfaced. The inbox-count delta is the simplest honest measure of "what
 * changed" — it captures new external items appearing for triage.
 */
export async function runSyncForUser(userId: string): Promise<SyncResult> {
  const account = await prisma.googleCalendarAccount.findUnique({
    where: { userId },
    select: { id: true, status: true },
  })
  if (!account || account.status !== 'active') {
    return { pulled: 0, errors: [] }
  }

  const before = await prisma.calendarInboxItem.count({
    where: { accountId: account.id, status: 'pending' },
  })

  const errors: string[] = []
  try {
    await pullCalendarEvents(userId)
  } catch (e: any) {
    errors.push(`Calendar: ${e?.message ?? 'Unknown error'}`)
  }
  try {
    await pullGoogleTasks(userId)
  } catch (e: any) {
    errors.push(`Tasks: ${e?.message ?? 'Unknown error'}`)
  }

  const after = await prisma.calendarInboxItem.count({
    where: { accountId: account.id, status: 'pending' },
  })

  return { pulled: Math.max(0, after - before), errors }
}

export async function runSyncForAllUsers() {
  const accounts = await prisma.googleCalendarAccount.findMany({
    where: { status: 'active' },
    select: { userId: true },
  })

  for (const { userId } of accounts) {
    const result = await runSyncForUser(userId)
    // Cron only logs failures — successes would spam the audit log every 2 min.
    for (const err of result.errors) {
      await writeAudit({
        entityType: 'Sync',
        entityId: userId,
        entityName: 'Background sync',
        action: 'cron_error',
        actorUserId: userId,
        after: { error: err },
      }).catch(() => { /* never block sync on audit-write failure */ })
    }
  }
}

export function startCalendarCron() {
  const intervalSeconds = parseInt(process.env.GOOGLE_CALENDAR_POLL_INTERVAL_SECONDS ?? '120', 10)
  const intervalMs = intervalSeconds * 1000

  console.log(`[cron] Starting Google Calendar sync every ${intervalSeconds}s`)

  cronInterval = setInterval(() => {
    runSyncForAllUsers().catch(e => console.error('[cron] sync error:', e))
  }, intervalMs)

  // Run once immediately after a short delay
  setTimeout(() => {
    runSyncForAllUsers().catch(e => console.error('[cron] initial sync error:', e))
  }, 10_000)
}

export function stopCalendarCron() {
  if (cronInterval) {
    clearInterval(cronInterval)
    cronInterval = null
  }
}
