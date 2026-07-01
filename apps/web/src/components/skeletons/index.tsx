import { cn } from '@/lib/utils'

function Shimmer({ className }: { className?: string }) {
  return (
    <div className={cn('animate-pulse rounded', className)} style={{ backgroundColor: 'var(--bg-surface-hover)' }} />
  )
}

export function SkeletonCard() {
  return (
    <div className="p-4 rounded-lg border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
      <div className="flex items-start gap-3">
        <Shimmer className="w-1 h-full min-h-[60px] rounded-full" />
        <div className="flex-1 space-y-2">
          <Shimmer className="h-4 w-3/4" />
          <Shimmer className="h-3 w-1/2" />
          <div className="flex gap-2 pt-1">
            <Shimmer className="h-5 w-16 rounded-full" />
            <Shimmer className="h-5 w-20 rounded-full" />
          </div>
        </div>
      </div>
    </div>
  )
}

export function SkeletonList({ count = 5 }: { count?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: count }).map((_, i) => <SkeletonCard key={i} />)}
    </div>
  )
}

export function SkeletonDetail() {
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Shimmer className="h-8 w-2/3" />
        <div className="flex gap-2">
          <Shimmer className="h-5 w-20 rounded-full" />
          <Shimmer className="h-5 w-16 rounded-full" />
        </div>
      </div>
      <Shimmer className="h-32" />
      <div className="space-y-3">
        {[1,2,3].map(i => <Shimmer key={i} className="h-20" />)}
      </div>
    </div>
  )
}

export function SkeletonRow() {
  return (
    <div className="flex items-center gap-3 py-3 px-4">
      <Shimmer className="w-2 h-2 rounded-full" />
      <Shimmer className="h-4 flex-1" />
      <Shimmer className="h-5 w-16 rounded-full" />
      <Shimmer className="h-4 w-20" />
    </div>
  )
}
