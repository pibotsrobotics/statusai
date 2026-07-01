import { usePageTitle } from '@/hooks/usePageTitle'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { clientsApi } from '@/lib/api'
import { keys, invalidateClientRelatedCaches } from '@/lib/query'
import { toast } from 'sonner'
import { BackButton } from "@/components/BackButton"

export function NewClientPage() {
  usePageTitle('New Client')
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [company, setCompany] = useState('')
  const [notes, setNotes] = useState('')

  const mutation = useMutation({
    mutationFn: () => clientsApi.create({ name, email: email || undefined, phone: phone || undefined, company: company || undefined, notes: notes || undefined }),
    onSuccess: (res) => {
      invalidateClientRelatedCaches(qc)
      navigate(`/clients/${res.data.id}`)
      toast.success('Client created')
    },
    onError: (e: Error) => toast.error(e.message),
  })

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <BackButton />
        <h1 className="text-xl font-semibold mt-2" style={{ color: 'var(--text-primary)' }}>New Client</h1>
      </div>
      <form onSubmit={e => { e.preventDefault(); if (!name.trim()) { toast.error('Name required'); return } mutation.mutate() }} className="space-y-4">
        {[
          { label: 'Name *', value: name, set: setName, placeholder: 'Client name' },
          { label: 'Email', value: email, set: setEmail, placeholder: 'email@example.com' },
          { label: 'Phone', value: phone, set: setPhone, placeholder: '+1 555 000 0000' },
          { label: 'Company', value: company, set: setCompany, placeholder: 'Company name' },
        ].map(f => (
          <div key={f.label}>
            <label className="text-sm font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>{f.label}</label>
            <input autoFocus={f.label === 'Name *'} value={f.value} onChange={e => f.set(e.target.value)} className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }} placeholder={f.placeholder} />
          </div>
        ))}
        <div>
          <label className="text-sm font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Notes</label>
          <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={3} className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none resize-none" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }} />
        </div>
        <div className="flex gap-3 pt-2">
          <button type="button" onClick={() => navigate(-1)} className="px-4 py-2 text-sm rounded-lg" style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-primary)' }}>Cancel</button>
          <button type="submit" disabled={mutation.isPending} className="px-4 py-2 text-sm font-medium rounded-lg" style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}>
            {mutation.isPending ? 'Creating…' : 'Create Client'}
          </button>
        </div>
      </form>
    </div>
  )
}
