import { useNavigate } from 'react-router-dom'
import { useEffect } from 'react'
import { ChevronLeft } from 'lucide-react'

interface BackButtonProps {
  /** Override destination. Defaults to navigate(-1). */
  to?: string
  /** Label. Defaults to "Back". */
  label?: string
}

/**
 * Dedicated back button with Alt+← keyboard shortcut.
 * Drop it at the top of any detail/new page.
 */
export function BackButton({ to, label = 'Back' }: BackButtonProps) {
  const navigate = useNavigate()

  const goBack = () => {
    if (to) navigate(to)
    else navigate(-1)
  }

  // Alt + Left Arrow shortcut
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.altKey && e.key === 'ArrowLeft' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
        // Don't intercept when focused inside a text input / textarea
        const tag = (document.activeElement as HTMLElement)?.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || (document.activeElement as HTMLElement)?.isContentEditable) return
        e.preventDefault()
        goBack()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [to])

  return (
    <button
      onClick={goBack}
      title="Back (Alt + ←)"
      className="inline-flex items-center gap-1 text-sm transition-opacity hover:opacity-70 mb-1"
      style={{ color: 'var(--text-muted)' }}
    >
      <ChevronLeft className="w-4 h-4" />
      <span>{label}</span>
      <kbd
        className="ml-1 hidden sm:inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px] font-mono border"
        style={{ backgroundColor: 'var(--bg-surface-hover)', borderColor: 'var(--border-default)', color: 'var(--text-muted)' }}
      >
        alt ←
      </kbd>
    </button>
  )
}
