import { prisma } from '../../lib/prisma'

/**
 * Given a Google Calendar event, determine if it's Machine-originated.
 * Machine meetings have extendedProperties.private.machineMeetingId set.
 * Or we can look up by googleEventId in our Meeting table.
 */
export async function classifyCalendarEvent(event: any, accountId: string): Promise<'linked' | 'external' | 'cancelled'> {
  if (event.status === 'cancelled') return 'cancelled'

  // Check for Machine tag in extendedProperties
  const machineId = event.extendedProperties?.private?.machineMeetingId
  if (machineId) {
    const meeting = await prisma.meeting.findUnique({ where: { id: machineId } })
    if (meeting) return 'linked'
  }

  // Check by googleEventId
  const byEventId = await prisma.meeting.findFirst({ where: { googleEventId: event.id } })
  if (byEventId) return 'linked'

  return 'external'
}

/**
 * Given a Google Task, determine if it's Machine-originated.
 * Machine tasks embed "machine:<taskId>" in the notes field.
 */
export async function classifyGoogleTask(task: any): Promise<'linked' | 'external' | 'cancelled'> {
  if (task.deleted || task.hidden) return 'cancelled'

  // Check for machine tag in notes
  const notesMatch = task.notes?.match(/machine:([a-z0-9]+)/i)
  if (notesMatch) {
    const machineTask = await prisma.task.findUnique({ where: { id: notesMatch[1] } })
    if (machineTask) return 'linked'
  }

  // Check by googleTaskId
  const byTaskId = await prisma.task.findFirst({ where: { googleTaskId: task.id } })
  if (byTaskId) return 'linked'

  return 'external'
}
