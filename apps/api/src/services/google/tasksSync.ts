import { google } from 'googleapis'
import { prisma } from '../../lib/prisma'
import { getClientForUser } from './oauthClient'

async function getTasksClient(userId: string) {
  const auth = await getClientForUser(userId)
  return google.tasks({ version: 'v1', auth })
}

// Exported so inboundSync can lazily initialize the tasklist on first poll —
// otherwise the cron never polls Google Tasks for users who haven't pushed yet.
export async function ensureTasklist(userId: string): Promise<string> {
  const account = await prisma.googleCalendarAccount.findUnique({ where: { userId } })
  if (!account) throw new Error('No Google account')
  if (account.primaryTasklistId) return account.primaryTasklistId

  const tasksClient = await getTasksClient(userId)
  const res = await tasksClient.tasklists.list({ maxResults: 10 })
  const defaultList = res.data.items?.find(l => l.title === 'My Tasks') ?? res.data.items?.[0]
  const tasklistId = defaultList?.id ?? '@default'

  await prisma.googleCalendarAccount.update({
    where: { userId },
    data: { primaryTasklistId: tasklistId },
  })
  return tasklistId
}

function toGoogleTask(task: any, _tasklistId: string) {
  return {
    title: task.title,
    notes: `${task.description ?? ''}\n\nmachine:${task.id}`.trim(),
    due: task.dueDate ? new Date(task.dueDate).toISOString() : undefined,
    status: ['done', 'closed'].includes(task.status) ? 'completed' : 'needsAction',
  }
}

export async function pushTask(
  taskId: string,
  op: 'create' | 'update' | 'delete' | 'transition',
  userId: string,
) {
  const task = await prisma.task.findUnique({ where: { id: taskId } })
  if (!task) return

  const account = await prisma.googleCalendarAccount.findUnique({ where: { userId } })
  if (!account || account.status !== 'active') return

  // Only sync tasks that have a dueDate on create (otherwise no meaningful calendar anchor)
  if (!task.dueDate && op === 'create') return

  // If an update arrives for a task that was never pushed to Google,
  // upgrade to create (e.g. created with no due date, then a due date was added).
  const effectiveOp =
    (op === 'update' || op === 'transition') && !task.googleTaskId && task.dueDate
      ? 'create'
      : op

  try {
    const tasksClient = await getTasksClient(userId)
    const tasklistId = await ensureTasklist(userId)

    if (effectiveOp === 'create') {
      const res = await tasksClient.tasks.insert({
        tasklist: tasklistId,
        requestBody: toGoogleTask(task, tasklistId),
      })
      await prisma.task.update({
        where: { id: taskId },
        data: {
          googleTaskId: res.data.id,
          googleTasklistId: tasklistId,
          syncStatus: 'synced',
          syncError: null,
          lastSyncedAt: new Date(),
        },
      })
    } else if ((effectiveOp === 'update' || effectiveOp === 'transition') && task.googleTaskId) {
      await tasksClient.tasks.patch({
        tasklist: task.googleTasklistId ?? tasklistId,
        task: task.googleTaskId,
        requestBody: toGoogleTask(task, task.googleTasklistId ?? tasklistId),
      })
      await prisma.task.update({
        where: { id: taskId },
        data: { syncStatus: 'synced', syncError: null, lastSyncedAt: new Date() },
      })
    } else if (effectiveOp === 'delete' && task.googleTaskId) {
      try {
        await tasksClient.tasks.delete({
          tasklist: task.googleTasklistId ?? tasklistId,
          task: task.googleTaskId,
        })
      } catch (e: any) {
        if (e?.code !== 404 && e?.code !== 410) throw e
      }
      await prisma.task.update({
        where: { id: taskId },
        data: { syncStatus: 'local', googleTaskId: null, googleTasklistId: null },
      })
    }
  } catch (err: any) {
    console.error(`[tasksSync] pushTask ${effectiveOp} failed:`, err?.message)
    await prisma.task.update({
      where: { id: taskId },
      data: { syncStatus: 'error', syncError: err?.message ?? 'Unknown error' },
    })
  }
}
