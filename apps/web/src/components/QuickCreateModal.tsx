/**
 * QuickCreateModal — triggered by Cmd+= from anywhere.
 *
 * Step 1: Shows a launcher with four tiles (Task · Report · Meeting · Project).
 *         User picks by clicking or pressing 1–4.
 * Step 2: Shows the inline creation form for the chosen type.
 *
 * Reuses existing dialog bodies where possible.
 */
import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { tasksApi, reportsApi, meetingsApi, mainProjectsApi } from '@/lib/api'
import { keys } from '@/lib/query'
import { TaskCreateDialog } from './TaskCreateDialog'
import { MeetingCreateEditDialog } from '@/features/meetings/MeetingCreateEditDialog'
import { ColorDot } from './ColorDot'
import { toast } from 'sonner'
import { X, CheckSquare, FileText, Calendar, FolderOpen, ArrowLeft } from 'lucide-react'
import { cn } from '@/lib/utils'

// ── Types ─────────────────────────────────────────────────────────────────────

type CreateType = 'task' | 'report' | 'meeting' | 'project'

const TILES: { type: CreateType; label: string; description: string; key: '1' | '2' | '3' | '4'; Icon: React.FC<{ className?: string; style?: React.CSSProperties }> }[] = [
  { type: 'task',    key: '1', label: 'Task',    description: 'Create a new task',         Icon: CheckSquare },
  { type: 'report',  key: '2', label: 'Report',  description: 'Write a new report',        Icon: FileText },
  { type: 'meeting', key: '3', label: 'Meeting', description: 'Schedule a meeting',        Icon: Calendar },
  { type: 'project', key: '4', label: 'Project', description: 'Start a new project',       Icon: FolderOpen },
]

const COLOR_TAGS = ['zinc', 'slate', 'rose', 'amber', 'emerald', 'sky', 'violet', 'fuchsia', 'teal']

// ── Inline Report Form ────────────────────────────────────────────────────────

function QuickReportForm({ onSuccess, onBack }: { onSuccess: () => void; onBack: () => void }) {
  const qc = useQueryClient()
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [mainProjectId, setMainProjectId] = useState('')
  const titleRef = useRef<HTMLInputElement>(null)

  useEffect(() => { titleRef.current?.focus() }, [])

  const { data: projectsData } = useQuery({
    queryKey: keys.mainProjects.list({}),
    queryFn: () => mainProjectsApi.list(),
    staleTime: 30_000,
  })
  const projects = projectsData?.data ?? []

  const mutation = useMutation({
    mutationFn: () => reportsApi.create({
      title: title.trim(),
      body: body.trim() || `# ${title.trim()}\n\n`,
      mainProjectId: mainProjectId || undefined,
    }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: keys.reports.all })
      toast.success('Report created')
      onSuccess()
    },
    onError: (e: Error) => toast.error(e.message),
  })

  return (
    <form onSubmit={e => { e.preventDefault(); if (!title.trim()) { toast.error('Title required'); return } mutation.mutate() }} className="space-y-4">
      <div>
        <label className="text-xs font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Title *</label>
        <input
          ref={titleRef}
          value={title}
          onChange={e => setTitle(e.target.value)}
          placeholder="Report title…"
          className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none"
          style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
        />
      </div>

      {projects.length > 0 && (
        <div>
          <label className="text-xs font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Project</label>
          <select
            value={mainProjectId}
            onChange={e => setMainProjectId(e.target.value)}
            className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none"
            style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
          >
            <option value="">No project</option>
            {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
      )}

      <div>
        <label className="text-xs font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Notes (optional)</label>
        <textarea
          value={body}
          onChange={e => setBody(e.target.value)}
          rows={4}
          placeholder="Add some initial content…"
          className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none resize-none font-mono"
          style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
        />
      </div>

      <div className="flex gap-2 pt-1">
        <button type="button" onClick={onBack} className="flex items-center gap-1 px-3 py-2 text-sm rounded-lg" style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-muted)' }}>
          <ArrowLeft className="w-3.5 h-3.5" /> Back
        </button>
        <button type="submit" disabled={mutation.isPending} className="flex-1 px-4 py-2 text-sm font-medium rounded-lg disabled:opacity-60" style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}>
          {mutation.isPending ? 'Creating…' : 'Create Report'}
        </button>
      </div>
    </form>
  )
}

// ── Inline Project Form ───────────────────────────────────────────────────────

function QuickProjectForm({ onSuccess, onBack }: { onSuccess: (id: string) => void; onBack: () => void }) {
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const [colorTag, setColorTag] = useState('sky')
  const nameRef = useRef<HTMLInputElement>(null)

  useEffect(() => { nameRef.current?.focus() }, [])

  const mutation = useMutation({
    mutationFn: () => mainProjectsApi.create({ name: name.trim(), colorTag }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: keys.mainProjects.all })
      toast.success('Project created')
      onSuccess((res as any).data?.id ?? '')
    },
    onError: (e: Error) => toast.error(e.message),
  })

  return (
    <form onSubmit={e => { e.preventDefault(); if (!name.trim()) { toast.error('Name required'); return } mutation.mutate() }} className="space-y-4">
      <div>
        <label className="text-xs font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Project name *</label>
        <input
          ref={nameRef}
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder="Project name…"
          maxLength={120}
          className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none"
          style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
        />
      </div>

      <div>
        <label className="text-xs font-medium block mb-2" style={{ color: 'var(--text-secondary)' }}>Color</label>
        <div className="flex gap-2 flex-wrap">
          {COLOR_TAGS.map(c => (
            <button
              type="button"
              key={c}
              onClick={() => setColorTag(c)}
              className={cn('w-7 h-7 rounded-full flex items-center justify-center transition-transform', colorTag === c ? 'ring-2 ring-offset-2 scale-110' : 'hover:scale-105')}
              title={c}
            >
              <ColorDot colorTag={c} className="w-5 h-5" />
            </button>
          ))}
        </div>
      </div>

      <div className="flex gap-2 pt-1">
        <button type="button" onClick={onBack} className="flex items-center gap-1 px-3 py-2 text-sm rounded-lg" style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-muted)' }}>
          <ArrowLeft className="w-3.5 h-3.5" /> Back
        </button>
        <button type="submit" disabled={mutation.isPending} className="flex-1 px-4 py-2 text-sm font-medium rounded-lg disabled:opacity-60" style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}>
          {mutation.isPending ? 'Creating…' : 'Create Project'}
        </button>
      </div>
    </form>
  )
}

// ── Launcher tile ─────────────────────────────────────────────────────────────

function Tile({ tile, onSelect }: { tile: typeof TILES[0]; onSelect: () => void }) {
  return (
    <button
      onClick={onSelect}
      className="flex flex-col items-start gap-2 rounded-xl border p-4 text-left transition-all hover:shadow-sm group"
      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
    >
      <div className="flex items-center justify-between w-full">
        <tile.Icon className="w-5 h-5" style={{ color: 'var(--text-secondary)' }} />
        <kbd
          className="text-xs px-1.5 py-0.5 rounded font-mono border"
          style={{ backgroundColor: 'var(--bg-surface-hover)', borderColor: 'var(--border-default)', color: 'var(--text-muted)' }}
        >
          {tile.key}
        </kbd>
      </div>
      <div>
        <p className="text-sm font-semibold group-hover:underline" style={{ color: 'var(--text-primary)' }}>{tile.label}</p>
        <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>{tile.description}</p>
      </div>
    </button>
  )
}

// ── Modal ─────────────────────────────────────────────────────────────────────

interface Props {
  open: boolean
  onClose: () => void
  contextMainProjectId?: string
  contextSubProjectId?: string
}

export function QuickCreateModal({ open, onClose, contextMainProjectId = '', contextSubProjectId = '' }: Props) {
  const navigate = useNavigate()
  const [selected, setSelected] = useState<CreateType | null>(null)

  // Reset when closed
  useEffect(() => {
    if (!open) setTimeout(() => setSelected(null), 200)
  }, [open])

  // 1–4 key shortcuts within the launcher
  useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'Escape') { onClose(); return }
      if (!selected) {
        if (e.key === '1') { e.preventDefault(); setSelected('task') }
        if (e.key === '2') { e.preventDefault(); setSelected('report') }
        if (e.key === '3') { e.preventDefault(); setSelected('meeting') }
        if (e.key === '4') { e.preventDefault(); setSelected('project') }
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open, selected])

  if (!open) return null

  const title = selected
    ? `New ${TILES.find(t => t.type === selected)?.label}`
    : 'Quick Create'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(2px)' }}
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md rounded-2xl shadow-2xl overflow-hidden"
        style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-default)' }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b" style={{ borderColor: 'var(--border-default)' }}>
          <div className="flex items-center gap-2">
            {selected && (
              <button
                onClick={() => setSelected(null)}
                className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 mr-1"
                aria-label="Back"
              >
                <ArrowLeft className="w-4 h-4" style={{ color: 'var(--text-muted)' }} />
              </button>
            )}
            <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{title}</h2>
            {!selected && (
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>— press 1–4 to select</span>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="w-4 h-4" style={{ color: 'var(--text-muted)' }} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5">
          {!selected && (
            <div className="grid grid-cols-2 gap-3">
              {TILES.map(tile => (
                <Tile key={tile.type} tile={tile} onSelect={() => setSelected(tile.type)} />
              ))}
            </div>
          )}

          {selected === 'task' && (
            <TaskCreateDialog
              initialMainProjectId={contextMainProjectId}
              initialSubProjectId={contextSubProjectId}
              onSuccess={(taskId) => { onClose(); navigate(`/tasks/${taskId}`) }}
              onCancel={() => setSelected(null)}
            />
          )}

          {selected === 'report' && (
            <QuickReportForm
              onSuccess={() => { onClose(); navigate('/reports') }}
              onBack={() => setSelected(null)}
            />
          )}

          {selected === 'meeting' && (
            <MeetingCreateEditDialog
              initialMainProjectId={contextMainProjectId}
              onSuccess={(meeting) => { onClose(); navigate(`/meetings/${meeting.id}`) }}
              onCancel={() => setSelected(null)}
            />
          )}

          {selected === 'project' && (
            <QuickProjectForm
              onSuccess={(id) => { onClose(); if (id) navigate(`/projects/${id}`) }}
              onBack={() => setSelected(null)}
            />
          )}
        </div>
      </div>
    </div>
  )
}
