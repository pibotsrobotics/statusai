import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { calendarApi, apiUrl } from '@/lib/api'
import { keys } from '@/lib/query'
import { toast } from 'sonner'
import { formatRelative } from '@/lib/utils'
import { RefreshCw, Link2, Link2Off, AlertCircle, CheckCircle2 } from 'lucide-react'
import { useState } from 'react'

export function GoogleCalendarCard() {
  const qc = useQueryClient()
  const [confirmDisconnect, setConfirmDisconnect] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: keys.calendar.account,
    queryFn: calendarApi.account,
    refetchInterval: 30_000,
    // Already polled every 30s; window-focus refetch is redundant noise.
    refetchOnWindowFocus: false,
  })
  const account = (data as any)?.data

  const disconnectMutation = useMutation({
    mutationFn: calendarApi.disconnect,
    onSuccess: () => {
      toast.success('Google Calendar disconnected')
      qc.invalidateQueries({ queryKey: keys.calendar.account })
      setConfirmDisconnect(false)
    },
    onError: () => toast.error('Failed to disconnect'),
  })

  const syncMutation = useMutation({
    mutationFn: calendarApi.syncNow,
    onSuccess: () => toast.success('Sync triggered — check back in a moment'),
    onError: () => toast.error('Sync failed'),
  })

  return (
    <div className="rounded-lg border p-5 space-y-4" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>Google Calendar</h3>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Sync meetings and tasks with your Google Calendar and Google Tasks
          </p>
        </div>
        {/* Google G icon */}
        <div className="w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold text-white flex-shrink-0" style={{ background: 'linear-gradient(135deg, #4285f4, #34a853)' }}>
          G
        </div>
      </div>

      {isLoading && (
        <div className="h-8 rounded animate-pulse" style={{ backgroundColor: 'var(--bg-surface-hover)' }} />
      )}

      {!isLoading && !account?.connected && (
        <div className="space-y-3">
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            Connect your Google account to sync meetings and tasks automatically.
          </p>
          <a
            href={apiUrl('/calendar/oauth/start')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white"
            style={{ backgroundColor: '#4285f4' }}
          >
            <Link2 className="w-4 h-4" />
            Connect Google Calendar
          </a>
        </div>
      )}

      {!isLoading && account?.connected && account?.status === 'reauth_required' && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm" style={{ color: '#dc2626' }}>
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>Connection expired — please reconnect to resume sync.</span>
          </div>
          <a
            href={apiUrl('/calendar/oauth/start')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium"
            style={{ backgroundColor: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca' }}
          >
            Reconnect Google Calendar
          </a>
        </div>
      )}

      {!isLoading && account?.connected && account?.status === 'active' && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm" style={{ color: '#15803d' }}>
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            <span>Connected as <strong>{account.email}</strong></span>
          </div>

          {account.lastIncrementalAt && (
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Last synced {formatRelative(account.lastIncrementalAt)}
            </p>
          )}

          {/* Sync errors banner — invisible swallowing was a real pain before. */}
          {((account.syncErrors?.meetings ?? 0) + (account.syncErrors?.tasks ?? 0)) > 0 && (
            <div className="flex items-start gap-2 rounded-lg p-3" style={{ backgroundColor: '#fef3c7', color: '#92400e', border: '1px solid #fde68a' }}>
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <div className="text-xs">
                <p className="font-medium">
                  {account.syncErrors.meetings + account.syncErrors.tasks} item{account.syncErrors.meetings + account.syncErrors.tasks === 1 ? '' : 's'} failed to sync
                </p>
                <p className="mt-0.5 opacity-90">
                  {account.syncErrors.meetings > 0 && `${account.syncErrors.meetings} meeting${account.syncErrors.meetings === 1 ? '' : 's'}`}
                  {account.syncErrors.meetings > 0 && account.syncErrors.tasks > 0 && ', '}
                  {account.syncErrors.tasks > 0 && `${account.syncErrors.tasks} task${account.syncErrors.tasks === 1 ? '' : 's'}`}
                  {' — '}clicking <span className="underline">Sync now</span> will retry.
                </p>
              </div>
            </div>
          )}

          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => syncMutation.mutate()}
              disabled={syncMutation.isPending}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-lg border"
              style={{ borderColor: 'var(--border-default)', color: 'var(--text-secondary)' }}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncMutation.isPending ? 'animate-spin' : ''}`} />
              Sync now
            </button>

            {!confirmDisconnect ? (
              <button
                onClick={() => setConfirmDisconnect(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-lg border"
                style={{ borderColor: '#fecaca', color: '#dc2626' }}
              >
                <Link2Off className="w-3.5 h-3.5" />
                Disconnect
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <span className="text-xs" style={{ color: 'var(--text-muted)' }}>Are you sure?</span>
                <button
                  onClick={() => disconnectMutation.mutate()}
                  disabled={disconnectMutation.isPending}
                  className="px-3 py-1.5 text-xs rounded-lg font-medium text-white"
                  style={{ backgroundColor: '#dc2626' }}
                >
                  {disconnectMutation.isPending ? 'Disconnecting…' : 'Yes, disconnect'}
                </button>
                <button
                  onClick={() => setConfirmDisconnect(false)}
                  className="px-3 py-1.5 text-xs rounded-lg"
                  style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-muted)' }}
                >
                  Cancel
                </button>
              </div>
            )}
          </div>

          <div className="rounded-lg p-3 text-xs space-y-1" style={{ backgroundColor: 'var(--bg-surface-hover)' }}>
            <p style={{ color: 'var(--text-secondary)' }}>
              <strong>Meetings</strong> sync as Google Calendar events
            </p>
            <p style={{ color: 'var(--text-secondary)' }}>
              <strong>Tasks with due dates</strong> sync as Google Tasks
            </p>
            <p style={{ color: 'var(--text-muted)' }}>
              External events from Google appear in your <a href="/calendar/inbox" className="underline">Calendar Inbox</a> for approval
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
