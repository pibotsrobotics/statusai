import { useState, useEffect } from 'react'
import { Dialog } from './Dialog'
import { StatusBadge } from './StatusBadge'
import { ChevronDown } from 'lucide-react'

type Status = 'active' | 'on_hold' | 'completed'

interface Props {
  status: string
  holdReason: string | null
  /**
   * Save handler. Receives the proposed new status and (when status is
   * `on_hold`) the reason. Caller is responsible for passing `holdReason: null`
   * to the API when status leaves `on_hold` — the picker does that for you in
   * the payload it constructs.
   */
  onSave: (next: { status: Status; holdReason: string | null }) => Promise<unknown> | void
  disabled?: boolean
}

/**
 * Clickable status badge that opens a small editor dialog with three radio
 * options. Selecting "On Hold" reveals a required reason textarea; leaving
 * on_hold clears the stored reason. Designed for both MainProject and
 * SubProject — the saving logic differs slightly per entity (optimistic
 * updates, query keys) so we delegate via the `onSave` prop.
 */
export function ProjectStatusPicker({ status, holdReason, onSave, disabled }: Props) {
  const [open, setOpen] = useState(false)
  const [pendingStatus, setPendingStatus] = useState<Status>(status as Status)
  const [pendingReason, setPendingReason] = useState(holdReason ?? '')
  const [saving, setSaving] = useState(false)

  // Reset draft when the dialog opens so we don't show stale state from
  // a previous abandoned edit.
  useEffect(() => {
    if (open) {
      setPendingStatus(status as Status)
      setPendingReason(holdReason ?? '')
    }
  }, [open, status, holdReason])

  const reasonNeeded = pendingStatus === 'on_hold'
  const reasonMissing = reasonNeeded && pendingReason.trim().length === 0
  const canSave = !saving && !reasonMissing && (
    pendingStatus !== status || (reasonNeeded && pendingReason.trim() !== (holdReason ?? ''))
  )

  async function handleSave() {
    if (!canSave) return
    setSaving(true)
    try {
      await onSave({
        status: pendingStatus,
        holdReason: pendingStatus === 'on_hold' ? pendingReason.trim() : null,
      })
      setOpen(false)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => !disabled && setOpen(true)}
        disabled={disabled}
        className="inline-flex items-center gap-1 rounded hover:opacity-80 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
        title="Change status"
      >
        <StatusBadge status={status} />
        <ChevronDown className="w-3 h-3" style={{ color: 'var(--text-muted)' }} />
      </button>

      <Dialog open={open} onClose={() => !saving && setOpen(false)} title="Change project status" size="sm">
        <div className="space-y-4">
          <fieldset className="space-y-2">
            {(['active', 'on_hold', 'completed'] as const).map(opt => (
              <label
                key={opt}
                className="flex items-start gap-3 px-3 py-2.5 rounded-md cursor-pointer border transition-colors"
                style={{
                  backgroundColor: pendingStatus === opt ? 'var(--bg-surface-hover)' : 'transparent',
                  borderColor: pendingStatus === opt ? 'var(--text-primary)' : 'var(--border-default)',
                }}
              >
                <input
                  type="radio"
                  name="status"
                  value={opt}
                  checked={pendingStatus === opt}
                  onChange={() => setPendingStatus(opt)}
                  className="mt-0.5"
                />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                    {opt === 'active' ? 'Active' : opt === 'on_hold' ? 'On Hold' : 'Completed'}
                  </div>
                  <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {opt === 'active' && 'Work is ongoing.'}
                    {opt === 'on_hold' && 'Paused — add a reason so the team understands why.'}
                    {opt === 'completed' && 'All work is done; archive when ready.'}
                  </div>
                </div>
              </label>
            ))}
          </fieldset>

          {reasonNeeded && (
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Reason for hold <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <textarea
                value={pendingReason}
                onChange={e => setPendingReason(e.target.value)}
                rows={3}
                maxLength={2000}
                placeholder="e.g. blocked on client sign-off, waiting on legal review"
                className="w-full text-sm rounded-md border px-3 py-2 outline-none resize-y"
                style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
                autoFocus
              />
              {reasonMissing && (
                <p className="text-xs mt-1" style={{ color: '#dc2626' }}>A reason is required for On Hold.</p>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              disabled={saving}
              className="px-3 py-1.5 text-sm rounded-md"
              style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-primary)' }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={!canSave}
              className="px-3 py-1.5 text-sm font-medium rounded-md disabled:opacity-50"
              style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      </Dialog>
    </>
  )
}
