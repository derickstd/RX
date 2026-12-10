import { useState } from 'react'
import { toast } from 'sonner'
import { Printer, Send, Trash2 } from 'lucide-react'
import { useTable, type Row } from '../lib/useTable'
import { ugx } from '../lib/data'
import MessageContactButton from '../components/MessageContactButton'

type Property = Row & { name: string; district: string; landmark: string; units: number }
type Tenant = Row & { property_id: string | number | null; name: string; phone: string; unit: string; rent: number; due_day: number; user_id: string | null; invite_code: string | null }
type Payment = Row & { tenant_id: string | number; amount: number; method: string; txn_id: string; month: string; paid_on: string; receipt_no: string }

const intl = (p: string) => p.replace(/\D/g, '').replace(/^0/, '256')
const wa = (phone: string, text: string) => `https://wa.me/${intl(phone)}?text=${encodeURIComponent(text)}`
const thisMonth = () => new Date().toISOString().slice(0, 7)
const input = 'w-full rounded-xl border border-mist bg-white px-4 py-3'
const btn = 'w-full rounded-xl bg-lake py-3 font-semibold text-white'

export default function Manage() {
  const props = useTable<Property>('properties'), tenants = useTable<Tenant>('tenants'), pays = useTable<Payment>('rent_payments')
  const [tab, setTab] = useState<'rent' | 'tenants' | 'properties'>('rent')
  const [receipt, setReceipt] = useState<Payment | null>(null)
  const go = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.success(ok) } catch (e) { toast.error((e as Error).message) } }
  const tName = (id: string | number) => tenants.rows.find(t => String(t.id) === String(id))
  const pName = (id: string | number | null) => props.rows.find(p => String(p.id) === String(id))?.name ?? ''
  const m = thisMonth()
  const owing = tenants.rows.map(t => ({ t, due: t.rent - pays.rows.filter(p => String(p.tenant_id) === String(t.id) && p.month === m).reduce((a, p) => a + p.amount, 0) })).filter(x => x.due > 0)
  const collected = pays.rows.filter(p => p.month === m).reduce((a, p) => a + p.amount, 0)

  const [pf, setPf] = useState({ name: '', district: '', landmark: '', units: '1' })
  const [tf, setTf] = useState({ property_id: '', name: '', phone: '', unit: '', rent: '', due_day: '1' })
  const [rf, setRf] = useState({ tenant_id: '', amount: '', method: 'MTN MoMo', txn_id: '' })

  return (
    <div className="px-5 pb-6 pt-[max(2rem,env(safe-area-inset-top))]">
      <h1 className="font-display text-3xl font-extrabold text-lake">Manage property</h1>
      <p className="mt-1 text-sm text-ink/60">{props.live ? 'Saved to your account.' : 'Demo mode: saved in this browser only.'}</p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-white p-4 ring-1 ring-mist"><p className="text-sm text-ink/60">Collected {m}</p><p className="font-display text-lg font-bold">{ugx(collected)}</p></div>
        <div className="rounded-2xl bg-white p-4 ring-1 ring-mist"><p className="text-sm text-ink/60">Arrears</p><p className="font-display text-lg font-bold text-red-700">{ugx(owing.reduce((a, x) => a + x.due, 0))}</p></div>
      </div>
      <div className="mt-5 flex rounded-lg bg-mist p-1 text-sm">
        {(['rent', 'tenants', 'properties'] as const).map(k => <button key={k} onClick={() => setTab(k)} className={`flex-1 rounded-md py-2 capitalize ${tab === k ? 'bg-white shadow-sm' : ''}`}>{k}</button>)}
      </div>

      {tab === 'properties' && <div className="mt-4 grid gap-3">
        <form className="grid gap-3" onSubmit={e => { e.preventDefault(); go(async () => { await props.add({ ...pf, units: Number(pf.units) || 1 }); setPf({ name: '', district: '', landmark: '', units: '1' }) }, 'Property added') }}>
          <input className={input} required placeholder="Property name" value={pf.name} onChange={e => setPf({ ...pf, name: e.target.value })} />
          <input className={input} required placeholder="District or town" value={pf.district} onChange={e => setPf({ ...pf, district: e.target.value })} />
          <input className={input} placeholder="Landmark or address" value={pf.landmark} onChange={e => setPf({ ...pf, landmark: e.target.value })} />
          <input className={input} inputMode="numeric" placeholder="Number of units" value={pf.units} onChange={e => setPf({ ...pf, units: e.target.value })} />
          <button className={btn}>Add property</button>
        </form>
        {props.rows.length === 0 && <p className="text-ink/60">No properties yet. Add your first one above.</p>}
        {props.rows.map(p => <div key={p.id} className="flex items-center justify-between rounded-xl bg-white p-3 ring-1 ring-mist"><span><strong>{p.name}</strong><br /><span className="text-sm text-ink/60">{p.district} · {p.units} units · {tenants.rows.filter(t => String(t.property_id) === String(p.id)).length} tenants</span></span>
          <button aria-label="Delete" onClick={() => go(() => props.remove(p.id), 'Deleted')}><Trash2 size={16} /></button></div>)}
      </div>}

      {tab === 'tenants' && <div className="mt-4 grid gap-3">
        <form className="grid gap-3" onSubmit={e => { e.preventDefault(); go(async () => { await tenants.add({ ...tf, user_id: null, invite_code: Math.random().toString(36).slice(2, 8).toUpperCase(), property_id: tf.property_id || null, rent: Number(tf.rent) || 0, due_day: Number(tf.due_day) || 1 }); setTf({ ...tf, name: '', phone: '', unit: '', rent: '' }) }, 'Tenant added') }}>
          <select className={input} value={tf.property_id} onChange={e => setTf({ ...tf, property_id: e.target.value })}><option value="">Choose property</option>{props.rows.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <input className={input} required placeholder="Tenant name" value={tf.name} onChange={e => setTf({ ...tf, name: e.target.value })} />
          <input className={input} required type="tel" placeholder="Phone, e.g. 0700000000" value={tf.phone} onChange={e => setTf({ ...tf, phone: e.target.value })} />
          <input className={input} placeholder="Unit, e.g. A3" value={tf.unit} onChange={e => setTf({ ...tf, unit: e.target.value })} />
          <input className={input} required inputMode="numeric" placeholder="Monthly rent (UGX)" value={tf.rent} onChange={e => setTf({ ...tf, rent: e.target.value })} />
          <button className={btn}>Add tenant</button>
        </form>
        {tenants.rows.length === 0 && <p className="text-ink/60">No tenants yet.</p>}
        {tenants.rows.map(t => <div key={t.id} className="flex items-center justify-between gap-2 rounded-xl bg-white p-3 ring-1 ring-mist"><span><strong>{t.name}</strong> {t.unit && `· ${t.unit}`}<br /><span className="text-sm text-ink/60">{pName(t.property_id)} · {ugx(t.rent)}/month</span><br />{t.user_id ? <span className="text-sm font-medium text-leaf">App linked</span> : t.invite_code && <a className="text-sm text-lake underline" target="_blank" rel="noreferrer" href={wa(t.phone, `Hello ${t.name}, join Rx to see your rent and receipts. Open the Rx app, sign in, go to Account, then My home, and enter this code: ${t.invite_code}`)}>Send app code {t.invite_code}</a>}</span>
          <div className="flex shrink-0 items-center gap-2">
            {t.user_id && <MessageContactButton recipientId={t.user_id} contextType="tenancy" contextId={String(t.id)}
              label="Message" className="inline-flex items-center gap-1 rounded-lg bg-lake px-2.5 py-2 text-xs font-semibold text-white" />}
            <button aria-label="Delete" onClick={() => go(() => tenants.remove(t.id), 'Deleted')}><Trash2 size={16} /></button>
          </div></div>)}
      </div>}

      {tab === 'rent' && <div className="mt-4 grid gap-4">
        <form className="grid gap-3 rounded-2xl bg-white p-4 ring-1 ring-mist" onSubmit={e => { e.preventDefault(); go(async () => {
          const made = await pays.add({ ...rf, tenant_id: rf.tenant_id, amount: Number(rf.amount), month: m, paid_on: new Date().toISOString().slice(0, 10), receipt_no: `RX-${m.replace('-', '')}-${Math.random().toString(36).slice(2, 6).toUpperCase()}` })
          setReceipt(made); setRf({ ...rf, amount: '', txn_id: '' }) }, 'Payment recorded') }}>
          <h2 className="font-semibold">Record a rent payment</h2>
          <select className={input} required value={rf.tenant_id} onChange={e => { const t = tName(e.target.value); setRf({ ...rf, tenant_id: e.target.value, amount: t ? String(t.rent) : rf.amount }) }}><option value="">Choose tenant</option>{tenants.rows.map(t => <option key={t.id} value={t.id}>{t.name} {t.unit}</option>)}</select>
          <input className={input} required inputMode="numeric" placeholder="Amount (UGX)" value={rf.amount} onChange={e => setRf({ ...rf, amount: e.target.value })} />
          <select className={input} value={rf.method} onChange={e => setRf({ ...rf, method: e.target.value })}>{['MTN MoMo', 'Airtel Money', 'Bank', 'Cash'].map(x => <option key={x}>{x}</option>)}</select>
          <input className={input} placeholder="Transaction ID (optional)" value={rf.txn_id} onChange={e => setRf({ ...rf, txn_id: e.target.value })} />
          <button className={btn}>Save and make receipt</button>
        </form>

        {receipt && (() => { const t = tName(receipt.tenant_id); return (
          <section className="rounded-2xl border-2 border-dashed border-lake bg-white p-5 print:border-0">
            <img src="/rx-logo.png" alt="Rx" className="h-10" />
            <p className="mt-2 font-display text-xl font-bold">Rent receipt {receipt.receipt_no}</p>
            <p className="mt-2 text-sm">Received from <strong>{t?.name}</strong> ({pName(t?.property_id ?? null)} {t?.unit})<br />Amount: <strong>{ugx(receipt.amount)}</strong><br />For: {receipt.month} · {receipt.method}{receipt.txn_id && ` · ${receipt.txn_id}`}<br />Date: {receipt.paid_on}</p>
            <div className="mt-4 grid grid-cols-2 gap-3 print:hidden">
              <a href={wa(t?.phone ?? '', `Rx receipt ${receipt.receipt_no}: ${ugx(receipt.amount)} received for ${receipt.month}. Thank you, ${t?.name}.`)} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-2 rounded-xl bg-leaf py-3 font-medium text-white"><Send size={16} />WhatsApp</a>
              <button onClick={() => window.print()} className="flex items-center justify-center gap-2 rounded-xl bg-mist py-3 font-medium"><Printer size={16} />Print</button>
            </div></section>) })()}

        <section><h2 className="mb-2 font-semibold">Owing this month</h2>
          {owing.length === 0 ? <p className="text-ink/60">Nobody owes rent, or no tenants added yet.</p> :
            owing.map(({ t, due }) => <div key={t.id} className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-white p-3 ring-1 ring-mist"><span><strong>{t.name}</strong><br /><span className="text-sm text-red-700">{ugx(due)} due</span></span>
              <div className="flex shrink-0 items-center gap-2">
                {t.user_id && <MessageContactButton recipientId={t.user_id} contextType="tenancy" contextId={String(t.id)}
                  label="Message" className="rounded-lg bg-lake px-3 py-2 text-xs font-semibold text-white" />}
                <a href={wa(t.phone, `Hello ${t.name}, a gentle reminder that ${ugx(due)} rent is due for ${m}. Thank you.`)} target="_blank" rel="noreferrer" className="rounded-lg bg-leaf px-3 py-2 text-sm text-white">Remind</a>
              </div></div>)}</section>
        <section><h2 className="mb-2 font-semibold">Recent payments</h2>
          {pays.rows.slice(0, 10).map(p => <button key={p.id} onClick={() => setReceipt(p)} className="mb-2 flex w-full items-center justify-between rounded-xl bg-white p-3 text-left text-sm ring-1 ring-mist"><span>{tName(p.tenant_id)?.name ?? 'Tenant'} · {p.receipt_no}</span><strong>{ugx(p.amount)}</strong></button>)}</section>
      </div>}
    </div>
  )
}
