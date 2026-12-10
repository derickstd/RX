import { useState } from 'react'
import { toast } from 'sonner'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useTable, type Row } from '../lib/useTable'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { ugx } from '../lib/data'
import MessageContactButton from '../components/MessageContactButton'
import { EmptyState, PageHeading, PageShell, SurfaceCard } from '../components/PageChrome'
import { Home, KeyRound, ReceiptText } from 'lucide-react'

type Tenant = Row & { owner: string; property_id: string | number | null; name: string; unit: string; rent: number; user_id: string | null }
type Property = Row & { name: string; district: string; landmark: string }
type Payment = Row & { tenant_id: string | number; amount: number; method: string; month: string; paid_on: string; receipt_no: string }
const input = 'w-full rounded-xl border border-mist bg-white px-4 py-3 text-sm outline-none transition focus:border-lake/50 focus:ring-4 focus:ring-lake/[0.05]'

export default function MyHome() {
  const { session } = useAuth()
  const tenants = useTable<Tenant>('tenants'), props = useTable<Property>('properties'), pays = useTable<Payment>('rent_payments')
  const [code, setCode] = useState(''); const [demoId, setDemoId] = useState('')
  // Live: only tenancies linked to my account. Demo: pick any tenant to preview what they would see.
  const mine = tenants.live ? tenants.rows.filter(t => t.user_id === session?.user.id) : tenants.rows.filter(t => String(t.id) === demoId)
  const m = new Date().toISOString().slice(0, 7)

  const claim = async (e: React.FormEvent) => {
    e.preventDefault()
    const { error } = await supabase!.rpc('claim_tenancy', { code })
    if (error) return toast.error(error.message)
    toast.success('Linked to your home'); setCode(''); await Promise.all([tenants.reload(), props.reload(), pays.reload()])
  }

  if (tenants.live && tenants.loading) return <PageShell>
    <div className="animate-pulse"><div className="h-8 w-1/3 rounded bg-mist" /><div className="mt-5 h-44 rounded-3xl bg-mist/80" /><div className="mt-4 h-40 rounded-2xl bg-mist/60" /></div>
  </PageShell>

  if (tenants.live && mine.length === 0) return (
    <PageShell className="!max-w-3xl">
      <PageHeading eyebrow="Tenant portal" title="Link your home"
        description="Connect your Rx account to your tenancy to see rent updates, receipts, and contact your landlord." />
      <SurfaceCard className="overflow-hidden">
        <div className="bg-gradient-to-br from-lake to-lake-soft p-5 text-white sm:p-7">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-white/10"><KeyRound size={22} /></span>
          <h2 className="mt-4 font-display text-xl font-bold">Your home, all in one place.</h2>
          <p className="mt-1.5 max-w-lg text-sm leading-6 text-white/70">Ask your landlord for your six-character Rx code. They can share it with you on WhatsApp.</p>
        </div>
        <form onSubmit={claim} className="rx-form-stack grid grid-cols-1 gap-3 p-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:p-6">
          <input className={input + ' uppercase tracking-[0.2em]'} required maxLength={6} placeholder="Enter your home code" aria-label="Home access code" value={code} onChange={e => setCode(e.target.value)} />
          <button className="rounded-xl bg-lake px-5 py-3 text-sm font-semibold text-white transition hover:bg-lake-soft">Link my home</button>
        </form>
      </SurfaceCard>
    </PageShell>)

  return (
    <PageShell>
      <PageHeading eyebrow="Tenant portal" title="My home & rent"
        description="Stay up to date with your rent, payment history, and receipts."
        actions={!tenants.live && tenants.rows.length > 0 ? <select aria-label="Demo tenant" className={input + ' w-auto min-w-48'} value={demoId} onChange={e => setDemoId(e.target.value)}><option value="">Choose a tenant</option>{tenants.rows.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select> : undefined} />
      {!tenants.live && tenants.rows.length === 0 && <SurfaceCard><EmptyState icon={<Home size={22} />} title="Tenant portal is ready"
        description="Add a tenant under Manage property to preview their home and rent dashboard." /></SurfaceCard>}
      {!tenants.live && tenants.rows.length > 0 && !demoId && <SurfaceCard><EmptyState icon={<Home size={22} />} title="Choose a tenant"
        description="Select a tenant above to preview their home, rent status, and receipts." /></SurfaceCard>}
      {mine.map(t => {
        const prop = props.rows.find(p => String(p.id) === String(t.property_id))
        const list = pays.rows.filter(p => String(p.tenant_id) === String(t.id))
        const paid = list.filter(p => p.month === m).reduce((a, p) => a + p.amount, 0)
        const byMonth = Object.entries(list.reduce<Record<string, number>>((a, p) => ({ ...a, [p.month]: (a[p.month] ?? 0) + p.amount }), {})).sort().map(([month, amount]) => ({ month, amount }))
        return (
          <div key={t.id} className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(300px,.8fr)]">
            <section className="relative overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-lake to-lake-soft p-5 text-white shadow-[0_14px_32px_rgba(14,59,67,.16)] sm:p-7">
              <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-white/[0.07] blur-3xl" />
              <div className="relative">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/55">Your home</p>
              <p className="mt-2 font-display text-xl font-bold">{prop?.name ?? 'Your home'}{t.unit && <span className="text-sm font-medium text-white/70"> · {t.unit}</span>}</p>
              {prop && <p className="mt-1 text-sm text-white/65">{prop.district}{prop.landmark && ` · ${prop.landmark}`}</p>}
              <p className="mt-6 font-display text-3xl font-extrabold tracking-tight">{ugx(t.rent)}<span className="text-sm font-medium text-white/65"> / month</span></p>
              <p className={`mt-3 inline-flex rounded-full px-3 py-1.5 text-xs font-semibold ${paid >= t.rent ? 'bg-leaf/30 text-white' : 'bg-sun/20 text-white'}`}>
                {paid >= t.rent ? 'Paid up for this month' : `${ugx(t.rent - paid)} due for ${m}`}
              </p>
              {tenants.live && <MessageContactButton recipientId={t.owner} contextType="tenancy" contextId={String(t.id)}
                label="Message landlord" className="mt-5 flex w-fit items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-lake transition hover:-translate-y-0.5 hover:bg-sun" />}
              </div>
            </section>
            <SurfaceCard className="p-4 sm:p-5">
              <div className="flex items-center gap-2"><span className="grid h-9 w-9 place-items-center rounded-xl bg-lake/5 text-lake"><ReceiptText size={17} /></span><h2 className="font-display text-base font-bold text-lake">Payment history</h2></div>
              {byMonth.length === 0 ? <p className="mt-4 text-sm text-ink/55">Payments recorded by your landlord will appear here.</p> : (
                <div className="mt-4 h-44"><ResponsiveContainer><BarChart data={byMonth}><CartesianGrid vertical={false} stroke="var(--rx-chart-grid)" /><XAxis dataKey="month" tickLine={false} /><YAxis width={40} tickFormatter={v => `${v / 1000}k`} tickLine={false} axisLine={false} />
                  <Tooltip formatter={v => ugx(Number(v))} /><Bar dataKey="amount" fill="var(--rx-chart-primary)" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer></div>)}
            </SurfaceCard>
            <section className="lg:col-span-2">
              <div className="mb-3 flex items-end justify-between"><div><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-leaf">Payment records</p><h2 className="mt-1 font-display text-lg font-bold text-lake">Receipts</h2></div><span className="text-xs text-ink/45">{list.length} total</span></div>
              {list.map(p => <div key={p.id} className="mb-2 flex items-center justify-between gap-3 rounded-2xl border border-mist/80 bg-white p-4 text-sm shadow-sm">
                <span className="flex min-w-0 items-center gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-leaf/10 text-leaf"><ReceiptText size={17} /></span><span className="min-w-0"><strong className="block truncate text-xs font-semibold text-lake">{p.receipt_no || 'Rent payment'}</strong><span className="mt-1 block truncate text-[11px] text-ink/50">{p.month} · {p.method} · {p.paid_on}</span></span></span><strong className="shrink-0 text-sm text-lake">{ugx(p.amount)}</strong>
              </div>)}
              {list.length === 0 && <SurfaceCard><EmptyState icon={<ReceiptText size={22} />} title="No receipts yet" description="Receipts will appear here once a payment is recorded." /></SurfaceCard>}
            </section>
          </div>)
      })}
    </PageShell>
  )
}
