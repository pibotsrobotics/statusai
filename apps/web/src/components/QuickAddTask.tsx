import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { Dialog } from './Dialog'
import { TaskCreateDialog } from './TaskCreateDialog'

interface QuickAddTaskProps {
  mainProjectId?: string
  subProjectId?: string
}

export function QuickAddTask({ mainProjectId, subProjectId }: QuickAddTaskProps) {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()

  const handleOpen = () => setOpen(true)
  const handleClose = () => setOpen(false)

  const handleSuccess = (taskId: string) => {
    setOpen(false)
    navigate(`/tasks/${taskId}`)
  }

  return (
    <>
      {/* FAB */}
      <button
        onClick={handleOpen}
        aria-label="Create new task (c)"
        className="fixed bottom-6 right-6 z-40 w-12 h-12 rounded-full flex items-center justify-center shadow-md transition-transform duration-150 ease-out hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
        style={{
          backgroundColor: 'var(--text-primary)',
          color: 'var(--bg-primary)',
        }}
      >
        <Plus className="w-5 h-5" strokeWidth={2.5} />
      </button>

      {/* Dialog */}
      <Dialog open={open} onClose={handleClose} title="New Task" size="md">
        <TaskCreateDialog
          initialMainProjectId={mainProjectId}
          initialSubProjectId={subProjectId}
          onSuccess={handleSuccess}
          onCancel={handleClose}
        />
      </Dialog>
    </>
  )
}

// Expose the open trigger so AppLayout can call it via ref or state lift
export function useQuickAdd() {
  const [open, setOpen] = useState(false)
  return { open, openDialog: () => setOpen(true), closeDialog: () => setOpen(false), setOpen }
}
