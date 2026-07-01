import { cn } from '@/lib/utils'

const PRIORITY_COLORS: Record<string, string> = {
  low:    'bg-zinc-400',
  medium: 'bg-blue-400',
  high:   'bg-orange-500',
  urgent: 'bg-red-500',
}

export function PriorityDot({ priority, className }: { priority: string; className?: string }) {
  return (
    <span
      className={cn('inline-block w-2 h-2 rounded-full flex-shrink-0', PRIORITY_COLORS[priority] ?? 'bg-zinc-400', className)}
      title={priority}
    />
  )
}

export function PriorityBadge({ priority, className }: { priority: string; className?: string }) {
  const labels: Record<string, string> = { low: 'Low', medium: 'Medium', high: 'High', urgent: 'Urgent' }
  const textColors: Record<string, string> = { low: 'text-zinc-500', medium: 'text-blue-600 dark:text-blue-400', high: 'text-orange-600 dark:text-orange-400', urgent: 'text-red-600 dark:text-red-400' }
  return (
    <span className={cn('inline-flex items-center gap-1 text-xs font-medium', textColors[priority] ?? 'text-zinc-500', className)}>
      <PriorityDot priority={priority} />
      {labels[priority] ?? priority}
    </span>
  )
}
