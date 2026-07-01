import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/daygrid'
import timeGridPlugin from '@fullcalendar/timegrid'
import interactionPlugin from '@fullcalendar/interaction'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { calendarApi, meetingsApi, apiUrl } from '@/lib/api'
import { keys } from '@/lib/query'
import { usePageTitle } from '@/hooks/usePageTitle'
import { useState, useRef } from 'react'
import { toast } from 'sonner'
import { RefreshCw, Inbox, Link2, AlertCircle } from 'lucide-react'
import { ApprovalDialog } from './ApprovalDialog'
import { formatDate } from '@/lib/utils'
import './calendar.css'

// Color mapping for project colorTags
const COLOR_MAP: Record<string, string> = {
  sky: '#0ea5e9', emerald: '#10b981', violet: '#8b5cf6', amber: '#f59e0b',
  rose: '#fb7185', teal: '#14b8a6', fuchsia: '#d946ef', slate: '#64748b', zinc: '#71717a',
}

export function CalendarPage() {
  usePageTitle('Calendar')
  const navigate = useNavigate()
  const qc = useQueryClient()
  const calendarRef = useRef<any>(null)
  const [selectedInboxItem, setSelectedInboxItem] = useState<any>(null)

  const { data: accountData } = useQuery({
    queryKey: keys.calendar.account,
    queryFn: calendarApi.account,
    refetchInterval: 60_000,
  })
  const account = (accountData as any)?.data ?? accountData

  const { data: inboxCountData } = useQuery({
    queryKey: keys.calendar.inboxCount,
    queryFn: calendarApi.inboxCount,
    refetchInterval: 60_000,
    enabled: account?.connected === true,
  })
  const inboxCount = (inboxCountData as any)?.data?.count ?? (inboxCountData as any)?.count ?? 0

  // Load meetings
  const { data: meetingsData } = useQuery({
    queryKey: keys.meetings.list({}),
    queryFn: () => meetingsApi.list(),
  })

  // Load inbox items to show as dimmed events.
  // Same staleTime: 0 + refetchInterval as CalendarInboxPage so they stay in sync
  // — without this, stale empty results from initial connect linger forever.
  const { data: inboxData } = useQuery({
    queryKey: keys.calendar.inbox('pending'),
    queryFn: () => calendarApi.inbox('pending'),
    enabled: account?.connected === true,
    refetchOnMount: 'always',
    refetchInterval: 30_000,
    staleTime: 0,
  })

  const syncMutation = useMutation({
    mutationFn: calendarApi.syncNow,
    onSuccess: (response: any) => {
      const pulled: number = response?.data?.pulled ?? 0
      const errors: string[] = response?.data?.errors ?? []
      if (errors.length > 0) {
        toast.error(errors.length === 1 ? errors[0] : `${errors.length} sync errors — see Settings → Logs`)
      } else if (pulled > 0) {
        toast.success(`Synced ${pulled} new item${pulled === 1 ? '' : 's'}`)
      } else {
        toast.success('Already up to date')
      }
      qc.invalidateQueries({ queryKey: keys.calendar.inboxCount })
      qc.invalidateQueries({ queryKey: keys.calendar.inbox('pending') })
      qc.invalidateQueries({ queryKey: keys.calendar.account })
    },
    onError: (err: any) => {
      toast.error(`Sync failed: ${err?.message ?? 'Unknown error'}`)
    },
  })

  // Build FullCalendar events from meetings.
  // Meetings have no endDate today — default to 1 hour duration so FullCalendar
  // renders a proper block (without an end, day-grid view shows an open dot).
  const meetingEvents = ((meetingsData as any)?.data ?? []).map((m: any) => {
    const project = m.mainProject ?? m.subProject?.mainProject
    const color = COLOR_MAP[project?.colorTag ?? 'zinc'] ?? '#71717a'
    const start = new Date(m.meetingDate)
    const end = new Date(start.getTime() + 60 * 60 * 1000)
    return {
      id: `mtg_${m.id}`,
      title: m.title,
      start: start.toISOString(),
      end: end.toISOString(),
      backgroundColor: color,
      borderColor: color,
      textColor: '#fff',
      extendedProps: { type: 'meeting', meetingId: m.id, syncStatus: m.syncStatus },
    }
  })

  // Build dimmed inbox events (Google-only, pending approval)
  const inboxEvents = ((inboxData as any)?.data ?? inboxData ?? []).map((item: any) => ({
    id: `inbox_${item.id}`,
    title: `📥 ${item.title}`,
    start: item.startsAt,
    end: item.endsAt ?? undefined,
    allDay: item.isAllDay,
    backgroundColor: 'transparent',
    borderColor: '#71717a',
    textColor: '#71717a',
    classNames: ['fc-inbox-event'],
    extendedProps: { type: 'inbox', inboxItem: item },
  }))

  const allEvents = [...meetingEvents, ...inboxEvents]

  const handleEventClick = (info: any) => {
    const { type, meetingId, inboxItem } = info.event.extendedProps
    if (type === 'meeting') navigate(`/meetings/${meetingId}`)
    if (type === 'inbox') setSelectedInboxItem(inboxItem)
  }

  const handleDateClick = (info: any) => {
    navigate(`/meetings/new?date=${info.dateStr}`)
  }

  const inboxItems = ((inboxData as any)?.data ?? inboxData ?? []) as any[]

  return (
    <div className="space-y-4 pb-20 md:pb-4">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>Calendar</h1>
          {account?.connected && account?.status === 'active' && account.email && (
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Connected to Google Calendar as {account.email}
            </p>
          )}
          {(() => {
            const syncErrors = account?.syncErrors
            const total = (syncErrors?.meetings ?? 0) + (syncErrors?.tasks ?? 0)
            if (!total) return null
            return (
              <button
                onClick={() => navigate('/settings', { state: { tab: 'logs' } })}
                className="mt-1.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium transition-colors"
                style={{ backgroundColor: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca' }}
                title="View errors in Settings → System Logs"
              >
                <AlertCircle className="w-3 h-3" />
                {total} sync error{total === 1 ? '' : 's'} — view logs
              </button>
            )
          })()}
        </div>
        <div className="flex items-center gap-2">
          {!account?.connected && (
            <a
              href={apiUrl('/calendar/oauth/start')}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-md font-medium text-white"
              style={{ backgroundColor: '#4285f4' }}
            >
              <Link2 className="w-4 h-4" />
              Connect Google Calendar
            </a>
          )}
          {account?.connected && account?.status === 'reauth_required' && (
            <a
              href={apiUrl('/calendar/oauth/start')}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-md font-medium"
              style={{ backgroundColor: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca' }}
            >
              <AlertCircle className="w-4 h-4" />
              Reconnect Google Calendar
            </a>
          )}
          {account?.connected && account?.status === 'active' && (
            <>
              <button
                onClick={() => navigate('/calendar/inbox')}
                className="flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-md font-medium relative"
                style={inboxCount > 0
                  ? { backgroundColor: '#fef3c7', color: '#92400e', border: '1px solid #fde68a' }
                  : { borderColor: 'var(--border-default)', color: 'var(--text-muted)', border: '1px solid var(--border-default)' }
                }
              >
                <Inbox className="w-4 h-4" />
                Inbox{inboxCount > 0 ? ` (${inboxCount})` : ''}
              </button>
              <button
                onClick={() => syncMutation.mutate()}
                disabled={syncMutation.isPending}
                className="flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-md border"
                style={{ borderColor: 'var(--border-default)', color: 'var(--text-muted)' }}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncMutation.isPending ? 'animate-spin' : ''}`} />
                Sync
              </button>
            </>
          )}
        </div>
      </div>

      {/* Connect banner — shown when not connected, explains how the flow works */}
      {!account?.connected && (
        <div className="rounded-lg border p-4 flex items-start gap-3" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
          <div className="w-10 h-10 rounded-full flex items-center justify-center text-white font-bold flex-shrink-0" style={{ background: 'linear-gradient(135deg, #4285f4, #34a853)' }}>G</div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>Connect to Google Calendar to enable two-way sync</p>
            <ul className="text-xs mt-1.5 space-y-0.5" style={{ color: 'var(--text-muted)' }}>
              <li>• Meetings created in Machine push to your Google Calendar</li>
              <li>• Tasks with due dates push to Google Tasks</li>
              <li>• External Google events appear in your <strong>Calendar Inbox</strong> for you to approve, dismiss, or add as a task/meeting</li>
            </ul>
          </div>
        </div>
      )}

      {/* Inbox preview — shown when there are pending Google events */}
      {account?.connected && inboxCount > 0 && (
        <div className="rounded-lg border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: '#fde68a' }}>
          <div className="px-4 py-2.5 flex items-center justify-between border-b" style={{ borderColor: 'var(--border-default)', backgroundColor: '#fef3c7' }}>
            <div className="flex items-center gap-2">
              <Inbox className="w-4 h-4" style={{ color: '#92400e' }} />
              <span className="text-sm font-medium" style={{ color: '#92400e' }}>
                {inboxCount} Google event{inboxCount === 1 ? '' : 's'} pending your review
              </span>
            </div>
            <button onClick={() => navigate('/calendar/inbox')} className="text-xs font-medium underline" style={{ color: '#92400e' }}>
              See all →
            </button>
          </div>
          <div className="divide-y" style={{ borderColor: 'var(--border-default)' }}>
            {inboxItems.slice(0, 3).map((item: any) => (
              <button
                key={item.id}
                onClick={() => setSelectedInboxItem(item)}
                className="w-full px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-left transition-colors"
              >
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>{item.title}</p>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {item.source === 'tasks' ? '☑ Google Tasks' : '📅 Google Calendar'}
                    {item.startsAt && ` · ${formatDate(item.startsAt)}`}
                  </p>
                </div>
                <span className="text-xs font-medium px-2 py-1 rounded flex-shrink-0" style={{ backgroundColor: '#f0fdf4', color: '#15803d' }}>
                  Review →
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Calendar */}
      <div className="rounded-lg border overflow-hidden" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', minHeight: '600px' }}>
        <FullCalendar
          ref={calendarRef}
          plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
          initialView="dayGridMonth"
          headerToolbar={{
            left: 'prev,next today',
            center: 'title',
            right: 'dayGridMonth,timeGridWeek,timeGridDay',
          }}
          events={allEvents}
          eventClick={handleEventClick}
          dateClick={handleDateClick}
          height={700}
          eventDisplay="block"
        />
      </div>

      {/* Legend */}
      <div className="flex items-center gap-4 text-xs flex-wrap" style={{ color: 'var(--text-muted)' }}>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm" style={{ backgroundColor: '#0ea5e9' }} />Meeting</span>
        {account?.connected && <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm border-2 border-dashed" style={{ borderColor: '#71717a' }} />Google event (pending approval)</span>}
      </div>

      {/* Approval dialog */}
      {selectedInboxItem && (
        <ApprovalDialog
          item={selectedInboxItem}
          onClose={() => setSelectedInboxItem(null)}
          onApproved={() => {
            setSelectedInboxItem(null)
            qc.invalidateQueries({ queryKey: keys.calendar.inboxCount })
            qc.invalidateQueries({ queryKey: keys.calendar.inbox('pending') })
          }}
        />
      )}
    </div>
  )
}
