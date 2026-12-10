import { useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { Download, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'

export default function AccountTools() {
  const { profile, signOut } = useAuth()
  const [phone, setPhone] = useState(''); const [confirm, setConfirm] = useState(false)
  if (!supabase || !profile) return null

  const savePhone = async () => {
    const { error } = await supabase!.from('profiles').update({ phone: phone.trim() }).eq('id', profile.id)
    toast[error ? 'error' : 'success'](error ? (error.message.includes('duplicate') ? 'That phone number is already registered.' : error.message) : 'Phone saved. Refresh to see it.')
  }
  const exportData = async () => {
    const [p, l, n, ls] = await Promise.all([
      supabase!.from('profiles').select('*').eq('id', profile.id), supabase!.from('credit_ledger').select('*').eq('user_id', profile.id),
      supabase!.from('notifications').select('*').eq('user_id', profile.id), supabase!.from('listings').select('*').eq('owner', profile.id)])
    const url = URL.createObjectURL(new Blob([JSON.stringify({ profile: p.data, credit_history: l.data, notifications: n.data, listings: ls.data }, null, 2)], { type: 'application/json' }))
    const a = document.createElement('a'); a.href = url; a.download = 'my-rx-data.json'; a.click(); URL.revokeObjectURL(url)
  }
  const del = async () => {
    const { data, error } = await supabase!.rpc('delete_my_account')
    if (error) return toast.error(error.message)
    if (data === 'deleted') { toast.success('Account deleted'); await signOut() } else toast.error(String(data), { duration: 10000 })
    setConfirm(false)
  }
  return (
    <div className="mt-4 grid gap-3 rounded-2xl bg-white p-4 ring-1 ring-mist">
      {!profile.phone && <div className="grid gap-2"><p className="text-sm font-medium">Add a contact phone number to your profile.</p>
        <div className="flex gap-2"><input className="min-w-0 flex-1 rounded-xl border border-mist px-3 py-2" type="tel" placeholder="0700000000" value={phone} onChange={e => setPhone(e.target.value)} />
          <button onClick={savePhone} disabled={!phone.trim()} className="rounded-xl bg-lake px-4 py-2 text-white disabled:opacity-50">Save</button></div></div>}
      <button onClick={exportData} className="flex items-center gap-2 text-sm text-lake underline"><Download size={15} />Download my data</button>
      {!confirm ? <button onClick={() => setConfirm(true)} className="flex items-center gap-2 text-sm text-red-700 underline"><Trash2 size={15} />Delete my account</button> :
        <div className="rounded-xl bg-red-50 p-3 text-sm"><p>This permanently deletes your account. It cannot be undone.</p>
          <div className="mt-2 flex gap-2"><button onClick={del} className="rounded-lg bg-red-700 px-3 py-1.5 text-white">Yes, delete</button><button onClick={() => setConfirm(false)} className="rounded-lg bg-mist px-3 py-1.5">Cancel</button></div></div>}
      <p className="text-xs text-ink/50"><Link to="/terms" className="underline">Terms</Link> · <Link to="/privacy" className="underline">Privacy</Link></p>
    </div>
  )
}
