import { useQuery, useQueryClient } from '@tanstack/react-query'
import { calendarApi } from '@/lib/api'
import { keys } from '@/lib/query'
import { usePageTitle } from '@/hooks/usePageTitle'
import { formatDate } from '@/lib/utils'
import { useState, useRef } from 'react'
import { Inbox } from 'lucide-react'
import { EmptyState } from '@/components/EmptyState'
import { ApprovalDialog } from './ApprovalDialog'
import { useWindowVirtualizer } from '@tanstack/react-virtual'

// Threshold below which we just render the list normally — virtualization
// overhead isn't worth it for a handful of rows.
const VIRT_THRESHOLD = 30

export function CalendarInboxPage() {
  usePageTitle('Calendar Inbox')
  const qc = useQueryClient()
  const [selected, setSelected] = useState<any>(null)

  const { data, isLoading } = useQuery({
    queryKey: keys.calendar.inbox('pending'),
    queryFn: () => calendarApi.inbox('pending'),
    // Always refetch on mount + every 30s. The inbox query is shared with the
    // CalendarPage; without this, a stale empty result cached during initial
    // connect (before sync ran) sticks around even after the sidebar badge
    // updates to a non-zero count.
    refetchOnMount: 'always',
    refetchInterval: 30_000,
    staleTime: 0,
  })

  const items = (data as any)?.data ?? data ?? []

  // ── Virtualization ────────────────────────────────────────────────────────
  // useWindowVirtualizer preserves the existing page scroll (no inner
  // overflow container, no layout shift). Measures rows on mount via
  // `measureElement` so variable heights are accurate. Only engages when the
  // list crosses the threshold — below that, render normally so the small-list
  // experience is unchanged.
  const listRef = useRef<HTMLDivElement | null>(null)
  const virtualizer = useWindowVirtualizer({
    count: items.length,
    estimateSize: () => 72,
    overscan: 6,
    scrollMargin: listRef.current?.offsetTop ?? 0,
    getItemKey: (i) => items[i]?.id ?? i,
  })

  return (
    <div className="space-y-4 max-w-2xl">
      <div className="flex items-center gap-2">
        <h1 className="text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>Calendar Inbox</h1>
        {items.length > 0 && (
          <span className="text-xs px-2 py-0.5 rounded-full font-medium" style={{ backgroundColor: '#fef3c7', color: '#92400e' }}>
            {items.length} pending
          </span>
        )}
      </div>

      {!isLoading && items.length === 0 && (
        <EmptyState icon={Inbox} title="Inbox is empty" description="External Google Calendar events will appear here for your review." />
      )}

      {items.length < VIRT_THRESHOLD ? (
        <div className="space-y-2">
          {items.map((item: any) => (
            <InboxRow key={item.id} item={item} onSelect={setSelected} />
          ))}
        </div>
      ) : (
        <div ref={listRef} style={{ position: 'relative', height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map(v => {
            const item = items[v.index]
            return (
              <div
                key={v.key}
                data-index={v.index}
                ref={virtualizer.measureElement}
                style={{
                  position: 'absolute', top: 0, left: 0, right: 0,
                  transform: `translateY(${v.start - virtualizer.options.scrollMargin}px)`,
                  paddingBottom: 8,
                }}
              >
                <InboxRow item={item} onSelect={setSelected} />
              </div>
            )
          })}
        </div>
      )}

      {selected && (
        <ApprovalDialog
          item={selected}
          onClose={() => setSelected(null)}
          onApproved={() => {
            setSelected(null)
            qc.invalidateQueries({ queryKey: keys.calendar.inbox('pending') })
            qc.invalidateQueries({ queryKey: keys.calendar.inboxCount })
          }}
        />
      )}
    </div>
  )
}

function InboxRow({ item, onSelect }: { item: any; onSelect: (item: any) => void }) {
  const raw = (() => { try { return JSON.parse(item.rawPayload) } catch { return {} } })()
  return (
    <div
      className="rounded-lg border px-4 py-3 flex items-start gap-3 cursor-pointer hover:border-zinc-400 transition-colors"
      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
      onClick={() => onSelect(item)}
    >
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>{item.title}</p>
        <div className="flex items-center gap-3 mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
          <span>{item.source === 'tasks' ? '☑ Google Tasks' : '📅 Google Calendar'}</span>
          {item.startsAt && <span>{formatDate(item.startsAt)}</span>}
          {raw.description && <span className="truncate max-w-[200px]">{raw.description}</span>}
        </div>
      </div>
      <button className="text-xs px-2 py-1 rounded font-medium flex-shrink-0" style={{ backgroundColor: '#f0fdf4', color: '#15803d' }}>
        Review →
      </button>
    </div>
  )
}

