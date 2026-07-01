import { cn } from '@/lib/utils'

const STATUS_CONFIG: Record<string, { label: string; className: string }> = {
  open:        { label: 'Open',        className: 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400' },
  in_progress: { label: 'In Progress', className: 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-400' },
  done:        { label: 'Done',        className: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400' },
  monitoring:  { label: 'Monitoring',  className: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-400' },
  linked_out:  { label: 'Linked Out',  className: 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-500' },
  closed:      { label: 'Closed',      className: 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-500' },
  active:      { label: 'Active',      className: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400' },
  on_hold:     { label: 'On Hold',     className: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-400' },
  completed:   { label: 'Completed',   className: 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400' },
  archived:    { label: 'Archived',    className: 'bg-zinc-100 text-zinc-400 dark:bg-zinc-800 dark:text-zinc-600' },
}

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const cfg = STATUS_CONFIG[status] ?? { label: status, className: 'bg-zinc-100 text-zinc-600' }
  return (
    <span className={cn('inline-flex items-center px-2 py-0.5 rounded text-xs font-medium', cfg.className, className)}>
      {cfg.label}
    </span>
  )
}
