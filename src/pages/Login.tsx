import { useState } from 'react'
import { toast } from 'sonner'
import { ChartNoAxesColumn, House, MessageCircle, PlusCircle, Settings2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useWallet } from '../lib/useWallet'
import { useReferrals } from '../lib/referrals'
import { Link, useNavigate } from 'react-router-dom'
import WorkspaceBox from '../components/WorkspaceBox'
import ThemeToggle from '../components/ThemeToggle'
import UseDeviceDistrictButton from '../components/UseDeviceDistrictButton'
import { PageHeading, PageShell, SurfaceCard } from '../components/PageChrome'

function AppearanceSettings() {
  return <SurfaceCard className="mt-6 p-4 sm:p-5">
    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-leaf">Settings</p>
    <h2 className="mt-1 font-display text-lg font-bold text-lake">Appearance</h2>
    <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-paper p-3">
      <div>
        <p className="text-sm font-semibold text-ink">Dark theme</p>
        <p className="mt-0.5 text-xs text-ink/55">Change the appearance of Rx on this device.</p>
      </div>
      <ThemeToggle />
    </div>
  </SurfaceCard>
}

function DistrictSettings({ district, onSave }: {
  district: string
  onSave: (district: string) => Promise<void>
}) {
  const [value, setValue] = useState(district)
  const [saving, setSaving] = useState(false)

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    setSaving(true)
    try {
      await onSave(value)
      toast.success('Your district was saved.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error))
    } finally {
      setSaving(false)
    }
  }

  return <SurfaceCard className="mt-4 p-4 sm:p-5">
    <h2 className="font-display text-lg font-bold text-lake">Your locality</h2>
    <p className="mt-1 text-xs leading-5 text-ink/55">Showroom reels and service ratings are limited to your district.</p>
    <form onSubmit={save} className="mt-3 flex flex-wrap items-end gap-2">
      <div className="min-w-0 flex-1">
        <label className="text-xs font-medium text-ink/65">
          District or locality
          <input required maxLength={100} value={value} onChange={event => setValue(event.target.value)}
            placeholder="For example, Kampala" className="mt-1.5 w-full rounded-xl border border-mist bg-white px-3 py-2.5 text-sm text-ink outline-none focus:border-lake/50" />
        </label>
        <UseDeviceDistrictButton className="mt-2" onDistrictChange={setValue} />
      </div>
      <button type="submit" disabled={saving || value.trim() === district.trim()}
        className="rounded-xl bg-lake px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-lake-soft disabled:opacity-50">
        {saving ? 'Saving…' : 'Save locality'}
      </button>
    </form>
  </SurfaceCard>
}

export default function Login() {
  const navigate = useNavigate()
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState('')
  const [district, setDistrict] = useState('')
  const [role, setRole] = useState('tenant')
  const { session, profile, features, signOut, updateDistrict } = useAuth()
  const wallet = useWallet()
  const referrals = useReferrals()

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!supabase) return toast.error('Add your Supabase keys to .env to turn on login.')
    setBusy(true)
    const referralCode = new URLSearchParams(location.search).get('ref')?.trim()
    const res = mode === 'in'
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password, options: { data: {
        phone, full_name: name, district: district.trim(), role,
        ...(referralCode ? { referral_code: referralCode.toUpperCase() } : {}),
      } } })
    setBusy(false)
    if (res.error) toast.error(res.error.message)
    else {
      toast.success(mode === 'in' ? 'Signed in' : 'Account created. Check your email.')
      const requestedPath = new URLSearchParams(location.search).get('next')
      if (res.data.session && requestedPath) {
        const destination = new URL(requestedPath, window.location.origin)
        if (destination.origin === window.location.origin && destination.pathname !== '/business') {
          navigate(`${destination.pathname}${destination.search}${destination.hash}`)
        }
      }
    }
  }
  const field = 'w-full rounded-xl border border-mist bg-white px-3.5 py-3 text-sm outline-none transition focus:border-lake/50 focus:ring-4 focus:ring-lake/[0.05]'

  if (session) return (
    <PageShell>
      <PageHeading eyebrow="Your account" title={profile?.full_name || session.user.email || 'Welcome back'}
        description={<span className="capitalize">{profile?.role ?? 'Account'} · {profile?.status ?? 'Loading account status'}</span>}
        actions={<button type="button" onClick={signOut} className="rounded-xl border border-mist bg-white px-3.5 py-2.5 text-xs font-semibold text-lake transition hover:bg-paper">Sign out</button>} />
      <SurfaceCard className="overflow-hidden">
        <div className="bg-gradient-to-br from-lake to-lake-soft p-5 text-white sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-white/65">Credit balance</p>
            <p className="mt-0.5 font-display text-3xl font-extrabold">{wallet.ready ? wallet.balance : '…'} <span className="text-sm font-semibold text-white/70">credits</span></p>
          </div>
          <Link to="/wallet" className="rounded-xl bg-white px-3.5 py-2.5 text-xs font-bold text-lake transition hover:-translate-y-0.5 hover:bg-sun">Open wallet</Link>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/15 pt-3">
          <p className="text-xs text-white/70">{referrals.summary.successfulInvites} successful invites · {referrals.summary.creditsEarned} referral credits</p>
          <button type="button" onClick={referrals.openInvite} className="text-xs font-semibold text-white underline decoration-white/40 underline-offset-4">Invite & earn 3 credits</button>
        </div>
        </div>
      </SurfaceCard>
      {profile?.status === 'pending' && <p role="status" className="mt-4 rounded-xl border border-sun/40 bg-sun/15 p-3.5 text-sm text-ink/75">Your account is waiting for Rx management approval.</p>}
      <div className="mb-3 mt-7 flex items-end justify-between gap-3">
        <div><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-leaf">Quick links</p><h2 className="mt-1 font-display text-lg font-bold text-lake">Your Rx tools</h2></div>
      </div>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        <Link to="/messages" className="group flex items-center gap-3 rounded-2xl border border-mist/80 bg-white p-4 text-sm font-semibold text-ink/80 shadow-sm transition hover:-translate-y-0.5 hover:border-lake/20 hover:shadow-md"><span className="grid h-10 w-10 place-items-center rounded-xl bg-lake/5 text-lake"><MessageCircle size={18} /></span>Inbox</Link>
        {profile?.role === 'tenant' && <Link to="/my-home" className="group flex items-center gap-3 rounded-2xl border border-mist/80 bg-white p-4 text-sm font-semibold text-ink/80 shadow-sm transition hover:-translate-y-0.5 hover:border-lake/20 hover:shadow-md"><span className="grid h-10 w-10 place-items-center rounded-xl bg-lake/5 text-lake"><House size={18} /></span>My home & rent</Link>}
        {['owner', 'manager', 'agent', 'caretaker', 'admin'].includes(profile?.role ?? '') && <Link to="/manage" className="group flex items-center gap-3 rounded-2xl border border-mist/80 bg-white p-4 text-sm font-semibold text-ink/80 shadow-sm transition hover:-translate-y-0.5 hover:border-lake/20 hover:shadow-md"><span className="grid h-10 w-10 place-items-center rounded-xl bg-lake/5 text-lake"><Settings2 size={18} /></span>Manage property</Link>}
        {['owner', 'agent', 'broker', 'provider', 'truck_owner', 'event_host', 'admin', 'manager'].includes(profile?.role ?? '') && <Link to="/post" className="group flex items-center gap-3 rounded-2xl border border-mist/80 bg-white p-4 text-sm font-semibold text-ink/80 shadow-sm transition hover:-translate-y-0.5 hover:border-lake/20 hover:shadow-md"><span className="grid h-10 w-10 place-items-center rounded-xl bg-lake/5 text-lake"><PlusCircle size={18} /></span>Post a listing</Link>}
        {['owner', 'manager', 'admin'].includes(profile?.role ?? '') && <Link to="/charts" className="group flex items-center gap-3 rounded-2xl border border-mist/80 bg-white p-4 text-sm font-semibold text-ink/80 shadow-sm transition hover:-translate-y-0.5 hover:border-lake/20 hover:shadow-md"><span className="grid h-10 w-10 place-items-center rounded-xl bg-lake/5 text-lake"><ChartNoAxesColumn size={18} /></span>Insights</Link>}
        {profile?.role === 'broker' && <Link to="/broker" className="group flex items-center gap-3 rounded-2xl border border-mist/80 bg-white p-4 text-sm font-semibold text-ink/80 shadow-sm transition hover:-translate-y-0.5 hover:border-lake/20 hover:shadow-md"><span className="grid h-10 w-10 place-items-center rounded-xl bg-lake/5 text-lake"><Settings2 size={18} /></span>Broker application</Link>}
        {(profile?.role === 'admin' || profile?.role === 'manager') && <Link to="/admin" className="group flex items-center gap-3 rounded-2xl border border-mist/80 bg-white p-4 text-sm font-semibold text-ink/80 shadow-sm transition hover:-translate-y-0.5 hover:border-lake/20 hover:shadow-md"><span className="grid h-10 w-10 place-items-center rounded-xl bg-lake/5 text-lake"><Settings2 size={18} /></span>Admin controls</Link>}
        {(profile?.role === 'admin' || profile?.role === 'manager' || features.includes('staff_access')) && <Link to="/access" className="group flex items-center gap-3 rounded-2xl border border-mist/80 bg-white p-4 text-sm font-semibold text-ink/80 shadow-sm transition hover:-translate-y-0.5 hover:border-lake/20 hover:shadow-md"><span className="grid h-10 w-10 place-items-center rounded-xl bg-lake/5 text-lake"><Settings2 size={18} /></span>Staff access</Link>}
      </div>
      <AppearanceSettings />
      <DistrictSettings key={profile?.district ?? ''} district={profile?.district ?? ''} onSave={updateDistrict} />
      <div className="mt-6"><WorkspaceBox /></div>
    </PageShell>
  )

  return (
    <PageShell className="!max-w-3xl">
      <div className="mb-6 overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-lake to-lake-soft p-5 text-white shadow-[0_16px_38px_rgba(14,59,67,.16)] sm:p-7">
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/60">Rx homes & living</p>
        <h1 className="mt-2 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">{mode === 'in' ? 'Welcome back.' : 'Make yourself at home.'}</h1>
        <p className="mt-1.5 max-w-xl text-sm leading-6 text-white/75">Sign in to manage your home, explore trusted services, and keep everything in one place.</p>
      </div>
      <SurfaceCard className="p-4 sm:p-6">
      <div className="mb-4"><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-leaf">Your account</p><h2 className="mt-1 font-display text-xl font-bold text-lake">{mode === 'in' ? 'Sign in' : 'Create your account'}</h2></div>
      <form onSubmit={submit} className="rx-form-stack grid grid-cols-1 gap-3">
        <input className={field} type="email" required placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} />
        {mode === 'up' && <input className={field} required placeholder="Full name" value={name} onChange={e => setName(e.target.value)} />}
        {mode === 'up' && <div>
          <label htmlFor="signup-district" className="sr-only">District or locality</label>
          <input id="signup-district" className={field} required maxLength={100} placeholder="District or locality" value={district} onChange={e => setDistrict(e.target.value)} />
          <UseDeviceDistrictButton className="mt-2" onDistrictChange={setDistrict} />
        </div>}
        {mode === 'up' && <select className={field} value={role} onChange={e => setRole(e.target.value)}>{[['tenant','Tenant'],['owner','Landlord or property owner'],['agent','Agent'],['broker','Broker'],['caretaker','Caretaker'],['provider','Service provider'],['truck_owner','Truck owner'],['event_host','Event host']].map(([v,l]) => <option key={v} value={v}>{l}</option>)}</select>}
        {mode === 'up' && <input className={field} type="tel" required placeholder="Phone, e.g. 0700 000 000" value={phone} onChange={e => setPhone(e.target.value)} />}
        <input className={field} type="password" required minLength={6} placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} />
        <button disabled={busy} className="rounded-xl bg-lake py-3 font-semibold text-white shadow-sm transition hover:bg-lake-soft disabled:opacity-60">{busy ? 'Please wait' : mode === 'in' ? 'Sign in' : 'Create account'}</button>
      </form>
      <button type="button" onClick={() => setMode(mode === 'in' ? 'up' : 'in')} className="mt-4 text-sm font-semibold text-lake underline decoration-lake/30 underline-offset-4">
        {mode === 'in' ? 'New here? Create an account' : 'Have an account? Sign in'}
      </button>
      {!supabase && (
        <div className="mt-5 border-t border-mist pt-4">
          <p className="mb-2 text-xs font-semibold text-ink/50">Demo portals</p>
          <div className="grid grid-cols-2 gap-2">
            <Link to="/my-home" className="rounded-xl border border-mist bg-white p-3 text-center text-xs font-semibold text-lake transition hover:bg-paper">Tenant portal</Link>
            <Link to="/manage" className="rounded-xl border border-mist bg-white p-3 text-center text-xs font-semibold text-lake transition hover:bg-paper">Landlord portal</Link>
            <Link to="/post" className="rounded-xl border border-mist bg-white p-3 text-center text-xs font-semibold text-lake transition hover:bg-paper">List property</Link>
            <Link to="/charts" className="rounded-xl border border-mist bg-white p-3 text-center text-xs font-semibold text-lake transition hover:bg-paper">Insights</Link>
          </div>
        </div>
      )}
      </SurfaceCard>
      <AppearanceSettings />
    </PageShell>
  )
}
