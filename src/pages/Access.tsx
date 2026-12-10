import { useState } from 'react'
import { toast } from 'sonner'
import { Trash2 } from 'lucide-react'
import { useTable, type Row } from '../lib/useTable'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import MessageContactButton from '../components/MessageContactButton'

type Member = Row & { owner: string; member: string | null; label: string; role_name: string; permissions: string[]; invite_code: string; status: string }
const sections = [['properties', 'Properties'], ['tenants', 'Tenants'], ['rent', 'Rent and receipts'], ['expenses', 'Expenses'], ['repairs', 'Repairs'], ['payroll', 'Payroll (also tick Expenses to mark paid)'], ['commissions', 'Commissions']]
const presets: Record<string, string[]> = { Caretaker: ['repairs', 'tenants'], Accountant: ['rent', 'expenses', 'payroll', 'commissions'], 'Property manager': ['properties', 'tenants', 'rent', 'expenses', 'repairs'] }
const input = 'w-full rounded-xl border border-mist bg-white px-4 py-3'

export default function Access() {
  const { session } = useAuth()
  const ms = useTable<Member>('workspace_members')
  const mine = ms.rows.filter(m => m.owner === session?.user.id)
  const [f, setF] = useState({ label: '', role_name: 'Caretaker' }); const [perm, setPerm] = useState<string[]>(presets.Caretaker)
  if (!supabase) return <p className="p-8">Staff access needs Supabase connected, because each employee needs their own account.</p>
  const go = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.success(ok) } catch (e) { toast.error((e as Error).message) } }
  const wa = (m: Member) => `https://wa.me/?text=${encodeURIComponent(`Hello ${m.label}, join my business on Rx. Sign up in the Rx app, go to Account, then enter this code under Workspaces: ${m.invite_code}`)}`
  return (
    <div className="px-5 pb-6 pt-[max(2rem,env(safe-area-inset-top))]">
      <h1 className="font-display text-3xl font-extrabold text-lake">Staff access</h1>
      <p className="mt-1 text-sm text-ink/60">Invite employees and choose exactly what each one can see and edit.</p>
      <form className="mt-4 grid gap-3 rounded-2xl bg-white p-4 ring-1 ring-mist" onSubmit={e => { e.preventDefault(); go(async () => { await ms.add({ ...f, permissions: perm, member: null, status: 'invited' } as Omit<Member, 'id'>); setF({ ...f, label: '' }) }, 'Invite created') }}>
        <h2 className="font-semibold">Invite an employee</h2>
        <input className={input} required placeholder="Employee name" value={f.label} onChange={e => setF({ ...f, label: e.target.value })} />
        <select className={input} value={f.role_name} onChange={e => { setF({ ...f, role_name: e.target.value }); if (presets[e.target.value]) setPerm(presets[e.target.value]) }}>{[...Object.keys(presets), 'Custom'].map(r => <option key={r}>{r}</option>)}</select>
        <div className="grid gap-2 text-sm">{sections.map(([k, l]) => <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={perm.includes(k)} onChange={() => setPerm(perm.includes(k) ? perm.filter(x => x !== k) : [...perm, k])} />{l}</label>)}</div>
        <button disabled={perm.length === 0} className="rounded-xl bg-lake py-3 font-semibold text-white disabled:opacity-50">Create invite code</button>
      </form>
      {mine.length === 0 && <p className="mt-4 text-ink/60">No staff yet.</p>}
      {mine.map(m => <div key={m.id} className="mt-3 rounded-xl bg-white p-3 text-sm ring-1 ring-mist">
        <p className="flex justify-between"><strong>{m.label} · {m.role_name}</strong><button aria-label="Revoke access" onClick={() => go(() => ms.remove(m.id), 'Access removed')}><Trash2 size={15} /></button></p>
        <p className="text-ink/50">Can use: {m.permissions.join(', ')}</p>
        {m.status === 'active' ? <div className="mt-2 flex items-center justify-between"><p className="text-leaf">Joined</p>
          <MessageContactButton recipientId={m.member ?? undefined} contextType="workspace" contextId={session?.user.id ?? ''}
            label="Message" className="inline-flex items-center gap-1 rounded-lg bg-lake px-3 py-1.5 text-xs font-semibold text-white" />
        </div> : <p className="mt-1">Code <strong className="tracking-widest">{m.invite_code}</strong> · <a className="text-lake underline" href={wa(m)} target="_blank" rel="noreferrer">Send on WhatsApp</a></p>}
      </div>)}
    </div>
  )
}
