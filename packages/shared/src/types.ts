export type TaskStatus = 'open' | 'in_progress' | 'done' | 'closed' | 'monitoring' | 'linked_out'
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent'
export type ClientRole = 'owner' | 'stakeholder' | 'viewer'
export type TaskLinkType = 'related' | 'blocks' | 'blocked_by' | 'duplicate'

export const TERMINAL_STATUSES: TaskStatus[] = ['done', 'closed', 'linked_out']

export const VALID_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  open: ['in_progress', 'done', 'closed'],
  in_progress: ['done', 'closed', 'monitoring', 'linked_out'],
  monitoring: ['in_progress', 'done', 'closed'],
  done: [],
  closed: [],
  linked_out: [],
}
