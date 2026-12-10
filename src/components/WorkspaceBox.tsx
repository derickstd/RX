import { useState } from 'react'
import { toast } from 'sonner'
import { supabase } from '../lib/supabase'
import { useWorkspace } from '../lib/workspace'

export default function WorkspaceBox() {
  const { workspaces, ownerId, setOwnerId, reload } = useWorkspace()
  const [code, setCode] = useState('')
  if (!supabase) return null
  const join = async (e: React.FormEvent) => {
    e.preventDefault()
    const { error } = await supabase!.rpc('claim_membership', { p_code: code })
    if (error) return toast.error(error.message)
    toast.success('You joined the workspace'); setCode(''); reload()
  }
  return (
    <div className="mt-4 rounded-2xl bg-white p-4 ring-1 ring-mist">
      <h2 className="font-semibold">Workspaces</h2>
      <label className="mt-2 block text-sm text-ink/60">Working in
        <select className="mt-1 w-full rounded-xl border border-mist bg-white px-3 py-2 text-ink" value={ownerId ?? ''} onChange={e => setOwnerId(e.target.value || null)}>
          <option value="">My own business</option>
          {workspaces.map(w => <option key={w.owner} value={w.owner}>{w.owner_name ?? 'Business'} ({w.role_name})</option>)}</select></label>
      <form onSubmit={join} className="mt-3 flex gap-2">
        <input className="min-w-0 flex-1 rounded-xl border border-mist px-3 py-2 uppercase tracking-widest" placeholder="Invite code" maxLength={8} value={code} onChange={e => setCode(e.target.value)} />
        <button className="rounded-xl bg-lake px-4 py-2 font-medium text-white">Join</button></form>
    </div>
  )
}
