import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import { AlertTriangle, Download, Trash2 } from 'lucide-react'
import { api, ApiError, apiUrl } from '@/lib/api'

// Must match WIPE_CONFIRMATION_PHRASE on the server. If you change one,
// change the other.
const WIPE_PHRASE = 'DELETE ALL DATA'

export function DataManagementCard() {
  const [exporting, setExporting] = useState(false)
  const [confirmationInput, setConfirmationInput] = useState('')

  // Export uses a direct fetch + Blob download so we can trigger a real
  // file save. Using <a href="..."> would download too, but goes through
  // a browser tab navigation and skips our cookie/CSRF flow on some browsers.
  const handleExport = async () => {
    setExporting(true)
    try {
      const res = await fetch(apiUrl('/settings/export'), { credentials: 'include' })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error ?? `Export failed (${res.status})`)
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      // Server's Content-Disposition sets the filename, but browsers don't
      // honor it from anchor clicks initiated via JS — set it explicitly.
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
      a.download = `machine-export-${stamp}.json`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      toast.success('Export downloaded')
    } catch (e: any) {
      toast.error(e?.message ?? 'Export failed')
    } finally {
      setExporting(false)
    }
  }

  const wipeMutation = useMutation({
    mutationFn: () => api.post<{ data: { wiped: true; counts: Record<string, number> } }>(
      '/settings/wipe',
      { confirmation: confirmationInput },
    ),
    onSuccess: (res) => {
      const total = Object.values(res.data.counts).reduce((a, b) => a + b, 0)
      toast.success(`Wiped ${total} rows across ${Object.keys(res.data.counts).length} tables. Reload to see the empty state.`)
      setConfirmationInput('')
      // Hard-reload so every query refetches from scratch.
      setTimeout(() => window.location.reload(), 1200)
    },
    onError: (e: ApiError | Error) => {
      toast.error(e instanceof ApiError ? e.message : 'Wipe failed')
    },
  })

  const canWipe = confirmationInput === WIPE_PHRASE && !wipeMutation.isPending

  return (
    <div className="space-y-4">
      {/* Export */}
      <div className="rounded-lg border p-4 space-y-3" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>Export all data</p>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Download a JSON snapshot of every project, task, meeting, client, report, and request — including
              completed and archived rows. Excludes user passwords and OAuth tokens.
            </p>
          </div>
          <button
            onClick={handleExport}
            disabled={exporting}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-md border flex-shrink-0 disabled:opacity-50"
            style={{ borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
          >
            <Download className="w-3.5 h-3.5" />
            {exporting ? 'Preparing…' : 'Download JSON'}
          </button>
        </div>
      </div>

      {/* Wipe — danger zone */}
      <div className="rounded-lg border p-4 space-y-3" style={{ backgroundColor: '#fef2f2', borderColor: '#fecaca' }}>
        <div className="flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" style={{ color: '#dc2626' }} />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium" style={{ color: '#991b1b' }}>Wipe all data</p>
            <p className="text-xs mt-0.5" style={{ color: '#991b1b' }}>
              Permanently deletes every project, sub-project, task, meeting, report, client, client request,
              calendar inbox item, and audit log row. <strong>Your user account, password, and Google Calendar
              connection are preserved</strong> so you can log back in. This cannot be undone — export first.
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium block" style={{ color: '#991b1b' }}>
            Type <code className="px-1.5 py-0.5 rounded font-mono" style={{ backgroundColor: '#fee2e2', color: '#7f1d1d' }}>{WIPE_PHRASE}</code> to enable the button
          </label>
          <input
            type="text"
            value={confirmationInput}
            onChange={(e) => setConfirmationInput(e.target.value)}
            placeholder={WIPE_PHRASE}
            autoComplete="off"
            spellCheck={false}
            className="w-full text-sm rounded-md border px-3 py-2 outline-none font-mono"
            style={{ backgroundColor: '#fff', borderColor: '#fecaca', color: '#7f1d1d' }}
          />
        </div>

        <button
          onClick={() => wipeMutation.mutate()}
          disabled={!canWipe}
          className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-md text-white w-full justify-center transition-opacity"
          style={{
            backgroundColor: '#dc2626',
            opacity: canWipe ? 1 : 0.4,
            cursor: canWipe ? 'pointer' : 'not-allowed',
          }}
        >
          <Trash2 className="w-3.5 h-3.5" />
          {wipeMutation.isPending ? 'Wiping…' : 'Permanently delete all data'}
        </button>
      </div>
    </div>
  )
}
