import { cn } from '@/lib/utils'

export function ColorDot({ colorTag, className }: { colorTag: string; className?: string }) {
  return (
    <span
      className={cn('inline-block w-2 h-2 rounded-full flex-shrink-0', className)}
      style={{ backgroundColor: `var(--tag-${colorTag}, var(--tag-zinc))` }}
    />
  )
}

export function ColorBar({ colorTag, className }: { colorTag: string; className?: string }) {
  return (
    <div
      className={cn('w-1 rounded-full flex-shrink-0', className)}
      style={{ backgroundColor: `var(--tag-${colorTag}, var(--tag-zinc))` }}
    />
  )
}
