import { pushMeeting } from '../services/google/calendarSync'
import { pushTask } from '../services/google/tasksSync'

// Outbound sync is keyed on a specific user's Google account, NOT "the first
// user in the DB". Always pass the userId of whoever performed the mutation.
// (For portal users without a connected Google account, the sync service will
// no-op gracefully.)

export function enqueueOutboundMeetingSync(
  meetingId: string,
  op: 'create' | 'update' | 'delete',
  userId: string,
) {
  // Fire and forget — errors are caught inside pushMeeting
  void pushMeeting(meetingId, op, userId)
}

export function enqueueOutboundTaskSync(
  taskId: string,
  op: 'create' | 'update' | 'delete' | 'transition',
  userId: string,
) {
  void pushTask(taskId, op, userId)
}
