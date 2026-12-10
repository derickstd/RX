import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  ArrowDownRight, ArrowUpRight, BadgeCheck, Building2, Check, CircleDollarSign,
  Flag, LayoutDashboard, LifeBuoy, LockKeyhole, Megaphone, Minus, RefreshCw,
  Search, ShieldCheck, Users, WalletCards, X,
} from 'lucide-react'
import { useAdmin, type WorkspaceMember } from '../lib/useAdmin'
import { APP_FEATURES, APP_ROLES, type AppFeature, type AppRole } from '../lib/roleFeatures'
import { useLivePresence } from '../lib/livePresenceContext'
import { useTable, type Row } from '../lib/useTable'
import type { Settings } from '../lib/wallet'
import { supabase } from '../lib/supabase'

type Tab = 'overview' | 'access' | 'moderation' | 'finance' | 'communications' | 'support'
const tabs: { id: Tab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'access', label: 'Access', icon: ShieldCheck },
  { id: 'moderation', label: 'Moderation', icon: BadgeCheck },
  { id: 'finance', label: 'Finance', icon: WalletCards },
  { id: 'communications', label: 'Communications', icon: Megaphone },
  { id: 'support', label: 'Support', icon: LifeBuoy },
]
const workspaceSections = ['properties', 'tenants', 'rent', 'expenses', 'repairs', 'payroll', 'commissions']
const input = 'mt-1.5 w-full min-w-0 rounded-xl border border-mist bg-white px-3 py-2.5 text-sm outline-none transition focus:border-lake'
const box = 'min-w-0 rounded-2xl border border-mist/80 bg-white p-4 shadow-[0_6px_18px_rgba(14,59,67,.04)] sm:p-5'
const primaryButton = 'inline-flex items-center justify-center gap-2 rounded-xl bg-lake px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-lake-soft disabled:cursor-not-allowed disabled:opacity-45'
const quietButton = 'inline-flex items-center justify-center gap-1.5 rounded-xl border border-mist px-3 py-2 text-xs font-semibold text-ink/70 transition hover:bg-paper disabled:cursor-not-allowed disabled:opacity-45'

function WorkspaceEditor({ member, disabled, onSave }: {
  member: WorkspaceMember
  disabled: boolean
  onSave: (role: string, permissions: string[], status: string) => Promise<void>
}) {
  const [role, setRole] = useState(member.role_name)
  const [status, setStatus] = useState(member.status)
  const [permissions, setPermissions] = useState(member.permissions ?? [])
  const toggle = (section: string) => setPermissions(current =>
    current.includes(section) ? current.filter(item => item !== section) : [...current, section],
  )

  return (
    <article className="rounded-xl border border-mist/80 p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words text-sm font-semibold text-lake">{member.member_name || member.label || 'Invited team member'}</p>
          <p className="mt-1 text-xs text-ink/55">Owner: {member.owner_name || 'Unknown'} · Invite {member.invite_code}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input aria-label="Workspace role" value={role} onChange={event => setRole(event.target.value)} className="w-36 rounded-lg border border-mist px-2.5 py-2 text-xs" disabled={disabled} />
          <select aria-label="Workspace membership status" value={status} onChange={event => setStatus(event.target.value)} className="rounded-lg border border-mist bg-white px-2.5 py-2 text-xs" disabled={disabled}>
            {['invited', 'active', 'revoked'].map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {workspaceSections.map(section => (
          <label key={section} className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs capitalize ${permissions.includes(section) ? 'border-leaf/30 bg-leaf/10 text-leaf' : 'border-mist text-ink/55'}`}>
            <input type="checkbox" checked={permissions.includes(section)} onChange={() => toggle(section)} disabled={disabled} className="accent-lake" />
            {section}
          </label>
        ))}
      </div>
      <div className="mt-3 flex justify-end">
        <button className={quietButton} disabled={disabled} onClick={() => onSave(role, permissions, status)}><Check size={14} /> Save workspace access</button>
      </div>
    </article>
  )
}

export default function Admin() {
  const a = useAdmin()
  const live = useLivePresence()
  const listings = useTable<Row & { title: string; status: string; district: string; price: number }>('listings')
  const services = useTable<Row & { name: string; kind: string; district: string; status: string }>('providers')
  const [tab, setTab] = useState<Tab>('overview')
  const [settingsDraft, setSettingsDraft] = useState(a.settings)
  const [serviceVideoMaxSeconds, setServiceVideoMaxSeconds] = useState(5)
  const [serviceVideoSettingBusy, setServiceVideoSettingBusy] = useState(false)
  const [search, setSearch] = useState('')
  const [message, setMessage] = useState('')
  const [adjustmentUser, setAdjustmentUser] = useState('')
  const [adjustmentAmount, setAdjustmentAmount] = useState('')
  const [adjustmentReason, setAdjustmentReason] = useState('')
  const [roleDrafts, setRoleDrafts] = useState<Record<string, AppRole>>({})
  const pendingListings = listings.rows.filter(listing => listing.status === 'pending')
  const pendingServices = services.rows.filter(service => service.status === 'pending')
  const openFlags = a.flags.filter(flag => flag.status === 'open' || flag.status === 'reviewing')
  const openAppeals = a.appeals.filter(appeal => appeal.status === 'open')
  const pendingCashouts = a.cashouts.filter(cashout => cashout.status === 'pending')
  const filteredUsers = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return a.users
    return a.users.filter(user => `${user.name} ${user.phone ?? ''} ${user.role} ${user.status}`.toLowerCase().includes(query))
  }, [a.users, search])

  useEffect(() => {
    if (!adjustmentUser && a.users.length) setAdjustmentUser(a.users[0].id)
  }, [a.users, adjustmentUser])
  useEffect(() => setSettingsDraft(a.settings), [a.settings])
  useEffect(() => {
    const client = supabase
    if (!client) return
    let active = true
    const loadVideoLimit = async () => {
      try {
        const { data, error } = await client.from('app_settings').select('value')
          .eq('key', 'service_video_max_seconds').maybeSingle()
        if (error) throw new Error(error.message)
        const limit = Number(data?.value ?? 5)
        if (!Number.isInteger(limit) || limit < 5 || limit > 60) throw new Error('Configured video duration must be from 5 to 60 seconds.')
        if (active) setServiceVideoMaxSeconds(limit)
      } catch (error) {
        if (active) toast.error(`Could not load the service video limit: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
    void loadVideoLimit()
    return () => { active = false }
  }, [])

  const go = async (fn: () => Promise<unknown>, success: string) => {
    try { await fn(); toast.success(success) }
    catch (error) { toast.error(error instanceof Error ? error.message : String(error)) }
  }
  const reload = () => go(async () => {
    await Promise.all([a.reload(), listings.reload(), services.reload()])
  }, 'Workspace refreshed')
  const saveRoleFeatures = async (role: AppRole, feature: AppFeature, enabled: boolean) => {
    const current = a.roleFeatures.filter(item => item.role_name === role && item.enabled).map(item => item.feature)
    const next = enabled ? [...new Set([...current, feature])] : current.filter(item => item !== feature)
    await go(() => a.setRoleFeatureAccess(role, next), 'Role access updated')
  }
  const adjustCredits = async () => {
    const delta = Number(adjustmentAmount)
    if (!Number.isInteger(delta) || delta === 0) return toast.error('Enter a non-zero whole number of credits.')
    if (!adjustmentReason.trim()) return toast.error('Add a reason for the credit adjustment.')
    await go(() => a.adjustCredits(adjustmentUser, delta, adjustmentReason.trim()), 'Credit balance adjusted')
    setAdjustmentAmount('')
    setAdjustmentReason('')
  }
  const saveServiceVideoLimit = async () => {
    if (!Number.isInteger(serviceVideoMaxSeconds) || serviceVideoMaxSeconds < 5 || serviceVideoMaxSeconds > 60) {
      return toast.error('Set the service video limit between 5 and 60 seconds.')
    }
    if (!supabase || !a.isAdmin) return toast.error('Administrator access is required to change this setting.')
    setServiceVideoSettingBusy(true)
    try {
      const { error } = await supabase.from('app_settings').upsert({
        key: 'service_video_max_seconds',
        value: serviceVideoMaxSeconds,
      })
      if (error) throw new Error(error.message)
      toast.success('Service video duration limit saved.')
    } catch (error) {
      toast.error(`Could not save the service video limit: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setServiceVideoSettingBusy(false)
    }
  }
  const rising = live.connection === 'live' && live.change !== null && live.change > 0
  const falling = live.connection === 'live' && live.change !== null && live.change < 0
  const TrendIcon = rising ? ArrowUpRight : falling ? ArrowDownRight : Minus
  const trendTone = rising ? 'bg-leaf/10 text-leaf' : falling ? 'bg-red-50 text-red-700' : 'bg-mist text-ink/55'
  const trendLabel = live.connection === 'demo' ? 'Demo' : live.connection === 'connecting' ? 'Connecting' :
    live.connection === 'offline' ? 'Offline' : live.change === null ? 'Starting' : rising ? `+${live.change}` : falling ? String(live.change) : 'Steady'

  return (
    <main className="min-h-screen bg-paper px-4 pb-10 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-6 sm:pt-8">
      <div className="mx-auto max-w-7xl">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-leaf">Rx platform operations</p>
            <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-lake sm:text-4xl">Admin workspace</h1>
            <p className="mt-1 max-w-2xl text-sm text-ink/60">A focused command center for access, trust, money movement, and member support.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2.5 rounded-2xl border border-mist/80 bg-white px-3 py-2 shadow-sm">
              <span className="relative grid h-9 w-9 place-items-center rounded-xl bg-lake/10 text-lake">
                <Users size={18} />
                {live.connection === 'live' && <span className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-leaf ring-2 ring-white" />}
              </span>
              <div className="min-w-[4rem]">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-ink/50">Live users</p>
                <p className="font-display text-xl font-bold leading-tight text-lake">{live.count ?? '—'}</p>
              </div>
              <span className={`inline-flex items-center gap-0.5 rounded-full px-2 py-1 text-[10px] font-semibold ${trendTone}`}><TrendIcon size={12} />{trendLabel}</span>
            </div>
            <button onClick={reload} className={quietButton} aria-label="Refresh admin workspace"><RefreshCw size={14} /> Refresh</button>
          </div>
        </header>

        {!a.live && <div className="mt-5 rounded-xl border border-sun/40 bg-sun/10 px-4 py-3 text-sm text-lake">
          Demo mode is active. Changes are stored in this browser; connect Supabase to manage real accounts and workspaces.
        </div>}
        {a.loadError && <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Could not load live admin data: {a.loadError}. Apply the latest Supabase migrations and retry.
        </div>}

        <nav aria-label="Admin sections" className="mt-6 flex gap-1 overflow-x-auto rounded-2xl border border-mist/80 bg-white p-1.5 shadow-sm">
          {tabs.map(item => (
            <button key={item.id} onClick={() => setTab(item.id)} className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold transition sm:px-4 ${tab === item.id ? 'bg-lake text-white shadow-sm' : 'text-ink/60 hover:bg-paper hover:text-lake'}`}>
              <item.icon size={16} />{item.label}
              {item.id === 'moderation' && (pendingListings.length + pendingServices.length + openFlags.length > 0) && <span className="rounded-full bg-sun px-1.5 text-[10px] font-bold text-lake">{pendingListings.length + pendingServices.length + openFlags.length}</span>}
              {item.id === 'support' && openAppeals.length > 0 && <span className="rounded-full bg-sun px-1.5 text-[10px] font-bold text-lake">{openAppeals.length}</span>}
            </button>
          ))}
        </nav>

        {tab === 'overview' && (
          <section className="mt-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
              {[
                { label: 'Registered users', value: a.users.length, icon: Users, tone: 'bg-lake/10 text-lake' },
                { label: 'Listing reviews', value: pendingListings.length + pendingServices.length, icon: BadgeCheck, tone: 'bg-sun/25 text-lake' },
                { label: 'Open reports', value: openFlags.length, icon: Flag, tone: 'bg-red-50 text-red-700' },
                { label: 'Pending cash-outs', value: pendingCashouts.length, icon: CircleDollarSign, tone: 'bg-leaf/10 text-leaf' },
                { label: 'Team memberships', value: a.workspaces.length, icon: Building2, tone: 'bg-lake/10 text-lake' },
              ].map(card => (
                <article key={card.label} className={`${box} p-3.5 sm:p-4`}>
                  <span className={`grid h-9 w-9 place-items-center rounded-xl ${card.tone}`}><card.icon size={18} /></span>
                  <p className="mt-3 font-display text-2xl font-bold text-lake">{card.value}</p>
                  <p className="text-xs text-ink/55">{card.label}</p>
                </article>
              ))}
            </div>
            <div className="mt-4 grid items-start gap-4 lg:grid-cols-[1.3fr_.7fr]">
              <section className={box}>
                <div className="flex items-center justify-between gap-3">
                  <div><h2 className="font-semibold text-lake">Needs attention</h2><p className="mt-1 text-xs text-ink/55">Open queues that may need an administrator.</p></div>
                  <button className={quietButton} onClick={() => setTab('moderation')}>Open moderation</button>
                </div>
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  {[
                    ['Property listings', pendingListings.length, 'moderation'],
                    ['Service listings', pendingServices.length, 'moderation'],
                    ['Member reports', openFlags.length, 'moderation'],
                    ['Appeals', openAppeals.length, 'support'],
                  ].map(([label, count, destination]) => (
                    <button key={label} onClick={() => setTab(destination as Tab)} className="flex items-center justify-between rounded-xl bg-paper px-3.5 py-3 text-left transition hover:bg-mist/70">
                      <span className="text-sm font-medium text-ink/70">{label}</span>
                      <span className="rounded-full bg-white px-2.5 py-1 text-xs font-bold text-lake">{count}</span>
                    </button>
                  ))}
                </div>
              </section>
              <section className={box}>
                <p className="text-xs font-bold uppercase tracking-wide text-leaf">Control posture</p>
                <h2 className="mt-1 font-display text-xl font-bold text-lake">{a.live ? 'Connected to production data' : 'Local preview'}</h2>
                <p className="mt-2 text-sm leading-6 text-ink/60">{a.live
                  ? 'Role and workspace changes are enforced through database procedures and row-level access policies.'
                  : 'Use this preview to explore the layout. Live permissions and controls become available after connecting the configured database.'}</p>
                <div className="mt-4 flex items-center gap-2 rounded-xl bg-paper p-3 text-xs text-ink/60"><LockKeyhole size={15} className="shrink-0 text-leaf" /> Admin and manager feature grants remain fixed.</div>
              </section>
            </div>
          </section>
        )}

        {tab === 'access' && (
          <section className="mt-5 grid items-start gap-4 xl:grid-cols-[1.15fr_.85fr]">
            <div className="grid gap-4">
              <section className={box}>
                <div className="flex items-center gap-2"><span className="grid h-9 w-9 place-items-center rounded-xl bg-lake/10 text-lake"><ShieldCheck size={18} /></span>
                  <div><h2 className="font-semibold text-lake">Platform role access</h2><p className="text-xs text-ink/55">Feature access is enforced by database policies, not just hidden in the interface.</p></div>
                </div>
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full min-w-[690px] text-left text-xs">
                    <thead><tr className="border-b border-mist text-ink/50"><th className="pb-2 pr-3 font-semibold">Role</th>{APP_FEATURES.map(feature => <th key={feature.key} className="min-w-24 px-2 pb-2 text-center font-medium">{feature.label}</th>)}</tr></thead>
                    <tbody>{APP_ROLES.map(role => {
                      const fixed = role.key === 'admin' || role.key === 'manager'
                      return <tr key={role.key} className="border-b border-mist/70 last:border-0">
                        <th className="py-3 pr-3 text-left font-semibold text-lake">{role.label}{fixed && <span className="ml-1.5 text-[9px] uppercase tracking-wide text-ink/40">Fixed</span>}</th>
                        {APP_FEATURES.map(feature => {
                          const enabled = a.roleFeatures.some(item => item.role_name === role.key && item.feature === feature.key && item.enabled)
                          return <td key={feature.key} className="px-2 py-3 text-center">
                            <input aria-label={`${role.label}: ${feature.label}`} type="checkbox" checked={enabled} disabled={!a.live || !a.isAdmin || fixed || a.loading}
                              onChange={event => saveRoleFeatures(role.key, feature.key, event.target.checked)} className="h-4 w-4 accent-lake disabled:opacity-40" />
                          </td>
                        })}
                      </tr>
                    })}</tbody>
                  </table>
                </div>
                <p className="mt-3 text-xs text-ink/50">Only administrators can change grants. Elevated roles cannot be changed here.</p>
              </section>

              <section className={box}>
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div><h2 className="font-semibold text-lake">Business workspace access</h2><p className="mt-1 text-xs text-ink/55">Review staff roles and section-level access across owners’ workspaces.</p></div>
                  <span className="rounded-full bg-paper px-2.5 py-1 text-xs font-semibold text-ink/55">{a.workspaces.length} memberships</span>
                </div>
                <div className="mt-4 grid gap-2.5">
                  {a.workspaces.length === 0 ? <p className="rounded-xl bg-paper p-4 text-sm text-ink/55">{a.live ? 'No workspace memberships found.' : 'Connect Supabase to manage business workspace members.'}</p> :
                    a.workspaces.map(member => <WorkspaceEditor key={member.workspace_id} member={member} disabled={!a.live || !a.isAdmin || a.loading}
                      onSave={(role, permissions, status) => go(() => a.updateWorkspaceMember(member.workspace_id, role, permissions, status), 'Workspace access updated')} />)}
                </div>
              </section>
            </div>

            <section className={box}>
              <div className="flex items-center justify-between gap-3">
                <div><h2 className="font-semibold text-lake">Account directory</h2><p className="mt-1 text-xs text-ink/55">Assign global roles and manage member status.</p></div>
                <span className="rounded-full bg-paper px-2.5 py-1 text-xs font-semibold text-ink/55">{a.users.length}</span>
              </div>
              <label className="relative mt-4 block"><Search size={15} className="absolute left-3 top-3 text-ink/40" /><input value={search} onChange={event => setSearch(event.target.value)} className={`${input} pl-9`} placeholder="Search name, phone, role…" /></label>
              <ul className="mt-3 grid gap-2.5">
                {filteredUsers.map(user => {
                  const role = roleDrafts[user.id] ?? (APP_ROLES.find(item => item.key === user.role)?.key ?? 'tenant')
                  const self = user.id === a.currentUserId
                  return <li key={user.id} className="rounded-xl border border-mist/80 p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0"><strong className="block truncate text-sm text-lake">{user.name}</strong><span className="mt-0.5 block truncate text-xs text-ink/55">{user.phone || 'No phone'} · {user.status} · {user.credits.toLocaleString()} credits</span></div>
                      <span className="rounded-full bg-lake/5 px-2 py-1 text-[10px] font-semibold capitalize text-lake">{user.role.replace('_', ' ')}</span>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <button disabled={!a.live || !a.isAdmin || self || a.loading} onClick={() => go(() => a.setUserStatus(user.id, user.status === 'suspended' ? 'active' : 'suspended'), user.status === 'suspended' ? 'Account reinstated' : 'Account suspended')} className={quietButton}>
                        {user.status === 'suspended' ? <Check size={13} /> : <X size={13} />}{user.status === 'suspended' ? 'Reinstate' : 'Suspend'}
                      </button>
                      <select aria-label={`Role for ${user.name}`} value={role} disabled={!a.live || !a.isAdmin || self || a.loading} onChange={event => setRoleDrafts(current => ({ ...current, [user.id]: event.target.value as AppRole }))} className="min-w-0 rounded-xl border border-mist bg-white px-2 py-2 text-xs disabled:opacity-45">
                        {APP_ROLES.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
                      </select>
                      <button disabled={!a.live || !a.isAdmin || self || role === user.role || a.loading} onClick={() => go(() => a.setUserRole(user.id, role), 'Account role updated')} className={`${primaryButton} col-span-2 py-2 text-xs`}>
                        Save role
                      </button>
                    </div>
                  </li>
                })}
                {filteredUsers.length === 0 && <li className="rounded-xl bg-paper p-4 text-sm text-ink/55">No accounts match your search.</li>}
              </ul>
            </section>
          </section>
        )}

        {tab === 'moderation' && (
          <section className="mt-5 grid items-start gap-4 xl:grid-cols-2">
            <div className={box}>
              <div className="flex items-center justify-between gap-3"><div><h2 className="font-semibold text-lake">Property listings</h2><p className="mt-1 text-xs text-ink/55">Approve or reject new property submissions.</p></div><span className="rounded-full bg-sun/20 px-2.5 py-1 text-xs font-bold text-lake">{pendingListings.length} pending</span></div>
              {pendingListings.length === 0 ? <p className="mt-4 rounded-xl bg-paper p-4 text-sm text-ink/55">No property listings waiting for review.</p> :
                <ul className="mt-4 grid gap-2">{pendingListings.map(listing => <li key={listing.id} className="rounded-xl border border-mist/80 p-3">
                  <p className="break-words text-sm font-semibold text-lake">{listing.title}</p><p className="mt-1 text-xs text-ink/55">{listing.district} · UGX {Number(listing.price).toLocaleString()}</p>
                  <div className="mt-3 flex gap-2">
                    <button className={`${primaryButton} flex-1 bg-leaf hover:bg-leaf`} onClick={() => go(async () => { await listings.update(listing.id, { status: 'approved', verified: true }); await listings.reload() }, 'Listing approved')}><Check size={14} /> Approve</button>
                    <button className={`${quietButton} flex-1`} onClick={() => go(async () => { await listings.update(listing.id, { status: 'rejected' }); await listings.reload() }, 'Listing rejected')}><X size={14} /> Reject</button>
                  </div>
                </li>)}</ul>}
            </div>
            <div className={box}>
              <div className="flex items-center justify-between gap-3"><div><h2 className="font-semibold text-lake">Service listings</h2><p className="mt-1 text-xs text-ink/55">Review providers before their listings appear publicly.</p></div><span className="rounded-full bg-sun/20 px-2.5 py-1 text-xs font-bold text-lake">{pendingServices.length} pending</span></div>
              {pendingServices.length === 0 ? <p className="mt-4 rounded-xl bg-paper p-4 text-sm text-ink/55">No service listings waiting for review.</p> :
                <ul className="mt-4 grid gap-2">{pendingServices.map(service => <li key={service.id} className="rounded-xl border border-mist/80 p-3">
                  <p className="break-words text-sm font-semibold text-lake">{service.name} <span className="font-normal text-ink/55">· {service.kind}</span></p><p className="mt-1 text-xs text-ink/55">{service.district}</p>
                  <div className="mt-3 flex gap-2">
                    <button className={`${primaryButton} flex-1 bg-leaf hover:bg-leaf`} onClick={() => go(async () => { await services.update(service.id, { status: 'approved' }); await services.reload() }, 'Service approved')}><Check size={14} /> Approve</button>
                    <button className={`${quietButton} flex-1`} onClick={() => go(async () => { await services.update(service.id, { status: 'rejected' }); await services.reload() }, 'Service rejected')}><X size={14} /> Reject</button>
                  </div>
                </li>)}</ul>}
            </div>
            <div className={`${box} xl:col-span-2`}>
              <div className="flex items-center justify-between gap-3"><div><h2 className="font-semibold text-lake">Member reports</h2><p className="mt-1 text-xs text-ink/55">Track reports through review, resolution, or dismissal.</p></div><span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-bold text-red-700">{openFlags.length} open</span></div>
              {a.flags.length === 0 ? <p className="mt-4 rounded-xl bg-paper p-4 text-sm text-ink/55">There are no submitted reports.</p> :
                <ul className="mt-4 grid gap-2 sm:grid-cols-2">{a.flags.map(flag => <li key={flag.id} className="rounded-xl border border-mist/80 p-3">
                  <div className="flex items-start justify-between gap-2"><div><p className="text-sm font-semibold text-lake">Report #{flag.id}</p><p className="mt-1 text-xs text-ink/60">{flag.reason || 'No report details'} · {new Date(flag.created_at).toLocaleDateString()}</p></div><span className="rounded-full bg-paper px-2 py-1 text-[10px] font-semibold capitalize text-ink/55">{flag.status}</span></div>
                  {(flag.status === 'open' || flag.status === 'reviewing') && <div className="mt-3 flex flex-wrap gap-2">
                    <button className={quietButton} onClick={() => go(() => a.resolveFlag(flag.id, 'reviewing', ''), 'Report marked for review')}>Reviewing</button>
                    <button className={`${primaryButton} bg-leaf py-2 text-xs hover:bg-leaf`} onClick={() => go(() => a.resolveFlag(flag.id, 'resolved', ''), 'Report resolved')}>Resolve</button>
                    <button className={quietButton} onClick={() => go(() => a.resolveFlag(flag.id, 'dismissed', ''), 'Report dismissed')}>Dismiss</button>
                  </div>}
                </li>)}</ul>}
            </div>
          </section>
        )}

        {tab === 'finance' && (
          <section className="mt-5 grid items-start gap-4 xl:grid-cols-[.8fr_1.2fr]">
            <div className="grid gap-4">
              <section className={box}>
                <div className="flex items-center gap-2"><span className="grid h-9 w-9 place-items-center rounded-xl bg-leaf/10 text-leaf"><CircleDollarSign size={18} /></span><div><h2 className="font-semibold text-lake">Adjust member credits</h2><p className="text-xs text-ink/55">Every adjustment is recorded with its reason.</p></div></div>
                <label className="mt-4 block text-xs font-semibold text-ink/60">Member<select className={input} value={adjustmentUser} onChange={event => setAdjustmentUser(event.target.value)} disabled={!a.live || !a.isAdmin}>
                  {a.users.map(user => <option key={user.id} value={user.id}>{user.name} · {user.credits.toLocaleString()} credits</option>)}
                </select></label>
                <label className="mt-3 block text-xs font-semibold text-ink/60">Credit change<input className={input} type="number" step="1" value={adjustmentAmount} onChange={event => setAdjustmentAmount(event.target.value)} placeholder="e.g. 25 or -10" disabled={!a.live || !a.isAdmin} /></label>
                <label className="mt-3 block text-xs font-semibold text-ink/60">Reason<input className={input} value={adjustmentReason} onChange={event => setAdjustmentReason(event.target.value)} maxLength={250} placeholder="Required audit note" disabled={!a.live || !a.isAdmin} /></label>
                <button className={`${primaryButton} mt-4 w-full`} disabled={!a.live || !a.isAdmin || a.loading || !adjustmentUser} onClick={adjustCredits}>Apply adjustment</button>
              </section>
              <section className={box}>
                <h2 className="font-semibold text-lake">Platform pricing</h2><p className="mt-1 text-xs text-ink/55">Wallet pricing and service fees.</p>
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <label className="text-xs font-medium text-ink/65">Credit price (UGX)<input className={input} type="number" min="0" value={settingsDraft.creditPriceUGX} onChange={event => setSettingsDraft({ ...settingsDraft, creditPriceUGX: Number(event.target.value) })} /></label>
                  <label className="text-xs font-medium text-ink/65">Cash-out fee (%)<input className={input} type="number" min="0" max="100" value={settingsDraft.cashoutFeePct} onChange={event => setSettingsDraft({ ...settingsDraft, cashoutFeePct: Number(event.target.value) })} /></label>
                  <label className="col-span-2 text-xs font-medium text-ink/65">Transfer fee (credits)<input className={input} type="number" min="0" value={settingsDraft.transferFeeCredits} onChange={event => setSettingsDraft({ ...settingsDraft, transferFeeCredits: Number(event.target.value) })} /></label>
                  <label className="col-span-2 text-xs font-medium text-ink/65">Broker applications<select className={input} value={settingsDraft.brokerApproval} onChange={event => setSettingsDraft({ ...settingsDraft, brokerApproval: event.target.value as Settings['brokerApproval'] })}>
                    <option value="auto">Automatic approval</option><option value="manual">Review required</option>
                  </select></label>
                  <label className="col-span-2 text-xs font-medium text-ink/65">Maximum service reel length (seconds)
                    <input className={input} type="number" min="5" max="60" step="1" value={serviceVideoMaxSeconds}
                      onChange={event => setServiceVideoMaxSeconds(Number(event.target.value))} disabled={!a.live || !a.isAdmin || serviceVideoSettingBusy} />
                  </label>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3">
                  {(['USD', 'KES', 'RWF'] as const).map(currency => <label key={currency} className="text-xs font-medium text-ink/65">{currency} per UGX<input className={input} type="number" min="0" step="any" value={settingsDraft.rates[currency]} onChange={event => setSettingsDraft({ ...settingsDraft, rates: { ...settingsDraft.rates, [currency]: Number(event.target.value) } })} /></label>)}
                  {(['sms', 'email', 'whatsapp'] as const).map(channel => <label key={channel} className="text-xs font-medium text-ink/65">{channel.toUpperCase()} fee<input className={input} type="number" min="0" value={settingsDraft.messageFees[channel]} onChange={event => setSettingsDraft({ ...settingsDraft, messageFees: { ...settingsDraft.messageFees, [channel]: Number(event.target.value) } })} /></label>)}
                </div>
                <button className={`${primaryButton} mt-4 w-full`} disabled={a.live && (!a.isAdmin || a.loading)} onClick={() => go(() => a.save(settingsDraft), 'Platform pricing saved')}>Save pricing settings</button>
                <button className={`${quietButton} mt-2 w-full`} disabled={!a.live || !a.isAdmin || a.loading || serviceVideoSettingBusy}
                  onClick={() => void saveServiceVideoLimit()}>{serviceVideoSettingBusy ? 'Saving video limit…' : 'Save reel length limit'}</button>
                <p className="mt-3 text-xs text-ink/45">Confirm your values before saving changes to the live workspace.</p>
              </section>
            </div>
            <section className={box}>
              <div className="flex items-center justify-between gap-3"><div><h2 className="font-semibold text-lake">Cash-out requests</h2><p className="mt-1 text-xs text-ink/55">Payout decisions are audited; rejected requests return credits.</p></div><span className="rounded-full bg-sun/20 px-2.5 py-1 text-xs font-bold text-lake">{pendingCashouts.length} pending</span></div>
              {a.cashouts.length === 0 ? <p className="mt-4 rounded-xl bg-paper p-4 text-sm text-ink/55">No cash-out requests found.</p> :
                <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[580px] text-left text-sm">
                  <thead><tr className="border-b border-mist text-xs text-ink/50"><th className="pb-2 pr-3">Member</th><th className="px-2 pb-2">Credits</th><th className="px-2 pb-2">Payout</th><th className="px-2 pb-2">Status</th><th className="pb-2 pl-2">Action</th></tr></thead>
                  <tbody>{a.cashouts.map(cashout => {
                    const user = a.users.find(item => item.id === cashout.user_id)
                    return <tr key={cashout.id} className="border-b border-mist/70 last:border-0">
                      <td className="py-3 pr-3"><span className="block font-medium text-lake">{user?.name ?? 'Rx member'}</span><span className="text-[10px] text-ink/45">{new Date(cashout.created_at).toLocaleDateString()}</span></td>
                      <td className="px-2 py-3">{cashout.credits.toLocaleString()}</td><td className="px-2 py-3">{cashout.amount.toLocaleString()} {cashout.currency}</td>
                      <td className="px-2 py-3"><span className="rounded-full bg-paper px-2 py-1 text-[10px] font-semibold capitalize text-ink/60">{cashout.status}</span></td>
                      <td className="py-3 pl-2">{cashout.status === 'pending' && <div className="flex gap-1.5">
                        <button disabled={!a.live || !a.isAdmin} className="rounded-lg bg-leaf px-2.5 py-2 text-[10px] font-semibold text-white disabled:opacity-40" onClick={() => go(() => a.reviewCashout(cashout.id, 'paid'), 'Cash-out marked paid')}>Paid</button>
                        <button disabled={!a.live || !a.isAdmin} className={quietButton} onClick={() => go(() => a.reviewCashout(cashout.id, 'rejected'), 'Cash-out rejected')}>Reject</button>
                      </div>}</td>
                    </tr>
                  })}</tbody>
                </table></div>}
            </section>
          </section>
        )}

        {tab === 'communications' && (
          <section className="mt-5 grid items-start gap-4 lg:grid-cols-[.8fr_1.2fr]">
            <div className={box}>
              <div className="flex items-center gap-2"><span className="grid h-9 w-9 place-items-center rounded-xl bg-sun/25 text-lake"><Megaphone size={18} /></span><div><h2 className="font-semibold text-lake">Platform announcement</h2><p className="text-xs text-ink/55">Publish a notice visible to Rx members.</p></div></div>
              <textarea className={`${input} mt-4 resize-y`} rows={5} value={message} onChange={event => setMessage(event.target.value)} placeholder="Write a concise announcement…" maxLength={1000} />
              <div className="mt-2 flex items-center justify-between gap-3"><span className="text-[11px] text-ink/45">{message.length}/1000</span>
                <button disabled={(a.live && !a.isAdmin) || a.loading || !message.trim()} onClick={() => go(() => a.broadcast(message.trim()), 'Announcement published').then(() => setMessage(''))} className={primaryButton}><Megaphone size={14} /> Publish notice</button>
              </div>
              {!a.isAdmin && a.live && <p className="mt-3 text-xs text-ink/45">Only an administrator can publish platform-wide notices.</p>}
            </div>
            <div className={box}>
              <div className="flex items-center justify-between"><div><h2 className="font-semibold text-lake">Recent notices</h2><p className="mt-1 text-xs text-ink/55">Latest platform-wide messages.</p></div><span className="rounded-full bg-paper px-2.5 py-1 text-xs font-semibold text-ink/55">{a.notices.length}</span></div>
              {a.notices.length === 0 ? <p className="mt-4 rounded-xl bg-paper p-4 text-sm text-ink/55">No announcements have been published yet.</p> :
                <ul className="mt-4 grid gap-2">{a.notices.map((notice, index) => <li key={`${index}-${notice}`} className="rounded-xl bg-paper p-3.5 text-sm leading-6 text-ink/75">{notice}</li>)}</ul>}
            </div>
          </section>
        )}

        {tab === 'support' && (
          <section className="mt-5 grid items-start gap-4 lg:grid-cols-[.65fr_1.35fr]">
            <div className={box}>
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-lake/10 text-lake"><LifeBuoy size={20} /></span>
              <h2 className="mt-3 font-display text-xl font-bold text-lake">Member support queue</h2>
              <p className="mt-2 text-sm leading-6 text-ink/60">Appeals submitted by members are routed here. Approving an appeal restores an eligible suspended or flagged account; rejecting keeps its current status.</p>
              <div className="mt-4 rounded-xl bg-paper p-3"><p className="text-2xl font-bold text-lake">{openAppeals.length}</p><p className="text-xs text-ink/55">Open appeals</p></div>
              <a href="mailto:support@rx.rently" className="mt-4 inline-flex text-sm font-semibold text-lake underline">Contact support team</a>
            </div>
            <div className={box}>
              <div className="flex items-center justify-between gap-3"><div><h2 className="font-semibold text-lake">Account appeals</h2><p className="mt-1 text-xs text-ink/55">Review a member’s request and record your decision.</p></div><span className="rounded-full bg-sun/20 px-2.5 py-1 text-xs font-bold text-lake">{openAppeals.length} open</span></div>
              {a.appeals.length === 0 ? <p className="mt-4 rounded-xl bg-paper p-4 text-sm text-ink/55">No account appeals have been submitted.</p> :
                <ul className="mt-4 grid gap-2.5">{a.appeals.map(appeal => {
                  const user = a.users.find(item => item.id === appeal.user_id)
                  return <li key={appeal.id} className="rounded-xl border border-mist/80 p-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-sm font-semibold text-lake">{user?.name ?? 'Rx member'} <span className="font-normal text-ink/45">· Appeal #{appeal.id}</span></p><p className="mt-1 text-sm leading-6 text-ink/70">{appeal.message || 'No appeal message provided.'}</p></div><span className="rounded-full bg-paper px-2 py-1 text-[10px] font-semibold capitalize text-ink/55">{appeal.status}</span></div>
                    {appeal.status === 'open' && <div className="mt-3 flex gap-2">
                      <button disabled={!a.live || !a.isAdmin} className={`${primaryButton} bg-leaf py-2 text-xs hover:bg-leaf`} onClick={() => go(() => a.reviewAppeal(appeal.id, 'approved', ''), 'Appeal approved; account access restored when applicable')}><Check size={14} /> Approve appeal</button>
                      <button disabled={!a.live || !a.isAdmin} className={quietButton} onClick={() => go(() => a.reviewAppeal(appeal.id, 'rejected', ''), 'Appeal rejected')}><X size={14} /> Reject appeal</button>
                    </div>}
                  </li>
                })}</ul>}
            </div>
          </section>
        )}

        {a.loading && <p className="mt-5 text-center text-xs text-ink/45">Loading live admin records…</p>}
      </div>
    </main>
  )
}
