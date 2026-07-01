import { useEffect, useRef, ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface MobileSheetProps {
  open: boolean
  onClose: () => void
  children: ReactNode
}

export function MobileSheet({ open, onClose, children }: MobileSheetProps) {
  const sheetRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [open, onClose])

  useEffect(() => {
    if (open) document.body.style.overflow = 'hidden'
    else document.body.style.overflow = ''
    return () => { document.body.style.overflow = '' }
  }, [open])

  return (
    <>
      {/* Backdrop */}
      <div
        className={cn(
          'fixed inset-0 z-40 bg-black/50 transition-opacity duration-200 md:hidden',
          open ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none',
        )}
        onClick={onClose}
        aria-hidden
      />
      {/* Sheet */}
      <div
        ref={sheetRef}
        className={cn(
          'fixed inset-y-0 left-0 z-50 w-64 shadow-xl transition-transform duration-200 ease-in-out md:hidden flex flex-col',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
        style={{ backgroundColor: 'var(--bg-surface)' }}
      >
        {children}
      </div>
    </>
  )
}
