import { useState } from 'react'
import { toast } from 'sonner'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'

export default function Login() {
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState('')
  const [role, setRole] = useState('tenant')
  const { session, profile, signOut } = useAuth()

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!supabase) return toast.error('Add your Supabase keys to .env to turn on login.')
    setBusy(true)
    const res = mode === 'in'
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password, options: { data: { phone, full_name: name, role } } })
    setBusy(false)
    if (res.error) toast.error(res.error.message)
    else toast.success(mode === 'in' ? 'Signed in' : 'Account created. Check your email.')
  }
  const field = 'w-full rounded-xl border border-mist bg-white px-4 py-3 outline-none focus:border-lake'

  if (session) return (
    <div className="px-5 pt-[max(3rem,env(safe-area-inset-top))]">
      <h1 className="font-display text-3xl font-extrabold text-lake">{profile?.full_name || session.user.email}</h1>
      <p className="mt-2 text-ink/60">Role: {profile?.role ?? '…'} · Status: {profile?.status ?? '…'}</p>
      {profile?.status === 'pending' && <p className="mt-3 rounded-lg bg-sun/40 p-3 text-sm">Your account is waiting for Rx management approval.</p>}
      {(profile?.role === 'admin' || profile?.role === 'manager') && <a href="/admin" className="mt-5 block rounded-xl bg-lake py-3 text-center font-semibold text-white">Open admin controls</a>}
      <button onClick={signOut} className="mt-4 w-full rounded-xl bg-mist py-3 font-medium">Sign out</button>
    </div>
  )

  return (
    <div className="px-5 pt-[max(3rem,env(safe-area-inset-top))]">
      <h1 className="font-display text-3xl font-extrabold text-lake">{mode === 'in' ? 'Sign in to manage your property' : 'Create your business account'}</h1>
      <p className="mt-2 text-ink/60">Landlords, agents, caretakers and tenants sign in here.</p>
      <form onSubmit={submit} className="mt-6 grid gap-3">
        <input className={field} type="email" required placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} />
        {mode === 'up' && <input className={field} required placeholder="Full name" value={name} onChange={e => setName(e.target.value)} />}
        {mode === 'up' && <select className={field} value={role} onChange={e => setRole(e.target.value)}>{[['tenant','Tenant'],['owner','Landlord or property owner'],['agent','Agent'],['broker','Broker'],['caretaker','Caretaker'],['provider','Service provider'],['truck_owner','Truck owner'],['event_host','Event host']].map(([v,l]) => <option key={v} value={v}>{l}</option>)}</select>}
        {mode === 'up' && <input className={field} type="tel" required placeholder="Phone, e.g. 0700 000 000" value={phone} onChange={e => setPhone(e.target.value)} />}
        <input className={field} type="password" required minLength={6} placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} />
        <button disabled={busy} className="rounded-xl bg-lake py-3 font-semibold text-white disabled:opacity-60">{busy ? 'Please wait' : mode === 'in' ? 'Sign in' : 'Create account'}</button>
      </form>
      <button onClick={() => setMode(mode === 'in' ? 'up' : 'in')} className="mt-4 text-sm text-lake underline">
        {mode === 'in' ? 'New here? Create an account' : 'Have an account? Sign in'}
      </button>
      {!supabase && <a href="/admin" className="mt-6 block text-sm text-ink/50 underline">Admin controls (demo mode)</a>}
    </div>
  )
}
