import { useState } from 'react'
import { toast } from 'sonner'
import { useStore } from '../lib/useStore'
import { setStatus, type Settings } from '../lib/wallet'

export default function Admin() {
  const { state, update } = useStore()
  const [s, setS] = useState<Settings>(state.settings)
  const [msg, setMsg] = useState('')
  const num = (v: string) => Number(v) || 0
  const input = 'w-full rounded-lg border border-mist bg-white px-3 py-2'
  const box = 'rounded-2xl bg-white p-4 ring-1 ring-mist'
  return (
    <div className="grid gap-4 px-5 pb-6 pt-[max(2rem,env(safe-area-inset-top))]">
      <h1 className="font-display text-3xl font-extrabold text-lake">Admin controls</h1>
      <p className="text-sm text-ink/60">Demo mode: open to everyone on localhost. In production only users with the admin role reach this screen.</p>
      <section className={box}>
        <h2 className="font-semibold">Credits and fees</h2>
        <div className="mt-3 grid gap-3">
          <label className="text-sm">Credit price (UGX)<input className={input} value={s.creditPriceUGX} onChange={e => setS({ ...s, creditPriceUGX: num(e.target.value) })} /></label>
          <label className="text-sm">Cash-out fee (%)<input className={input} value={s.cashoutFeePct} onChange={e => setS({ ...s, cashoutFeePct: num(e.target.value) })} /></label>
          <label className="text-sm">Transfer fee (credits)<input className={input} value={s.transferFeeCredits} onChange={e => setS({ ...s, transferFeeCredits: num(e.target.value) })} /></label>
          {(['USD', 'KES', 'RWF'] as const).map(c => (
            <label key={c} className="text-sm">{c} per 1 UGX<input className={input} value={s.rates[c]} onChange={e => setS({ ...s, rates: { ...s.rates, [c]: num(e.target.value) } })} /></label>))}
          {(['sms', 'email', 'whatsapp'] as const).map(k => (
            <label key={k} className="text-sm">{k.toUpperCase()} reminder cost (credits, 0 = free)<input className={input} value={s.messageFees[k]} onChange={e => setS({ ...s, messageFees: { ...s.messageFees, [k]: num(e.target.value) } })} /></label>))}
          <label className="text-sm">Broker sign-up
            <select className={input} value={s.brokerApproval} onChange={e => setS({ ...s, brokerApproval: e.target.value as Settings['brokerApproval'] })}>
              <option value="auto">Automatic</option><option value="manual">Needs management approval</option></select></label>
          <button onClick={() => { update(st => ({ ...st, settings: s })); toast.success('Settings saved') }} className="rounded-xl bg-lake py-3 font-semibold text-white">Save settings</button>
        </div>
      </section>
      <section className={box}>
        <h2 className="font-semibold">Users</h2>
        <ul className="mt-3 grid gap-2">{state.users.map(u => (
          <li key={u.id} className="flex items-center justify-between gap-2 text-sm">
            <span>{u.name}<br /><span className="text-ink/50">{u.phone} · {u.status}</span></span>
            <span className="flex gap-1">
              <button onClick={() => update(st => setStatus(st, u.id, u.status === 'suspended' ? 'active' : 'suspended'))} className="rounded-lg bg-mist px-3 py-1.5">{u.status === 'suspended' ? 'Reinstate' : 'Suspend'}</button>
              {u.status === 'flagged' && <button onClick={() => update(st => setStatus(st, u.id, 'active'))} className="rounded-lg bg-leaf px-3 py-1.5 text-white">Clear flag</button>}
            </span></li>))}</ul>
      </section>
      <section className={box}>
        <h2 className="font-semibold">Send a notification or promotion</h2>
        <textarea className={input + ' mt-3'} rows={3} value={msg} onChange={e => setMsg(e.target.value)} placeholder="Message to all users" />
        <button onClick={() => { if (!msg.trim()) return toast.error('Write a message first.'); update(st => ({ ...st, notices: [{ at: new Date().toISOString(), text: msg }, ...st.notices] })); setMsg(''); toast.success('Sent to all users') }} className="mt-3 w-full rounded-xl bg-sun py-3 font-semibold text-lake">Send to all</button>
        {state.notices.map((n, i) => <p key={i} className="mt-2 rounded-lg bg-mist p-2 text-sm">{n.text}</p>)}
      </section>
    </div>
  )
}
