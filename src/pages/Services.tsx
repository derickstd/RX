import { useState } from 'react'
import { toast } from 'sonner'
import { Phone, Truck, PartyPopper } from 'lucide-react'

type Provider = { id: string; kind: 'Truck' | 'Event host'; name: string; phone: string; area: string; detail: string }
const seed: Provider[] = [
  { id: 'a', kind: 'Truck', name: 'Kato Movers', phone: '256700000011', area: 'Kampala', detail: '3-ton truck, 2 loaders' },
  { id: 'b', kind: 'Truck', name: 'Mbarara Haulage', phone: '256700000012', area: 'Mbarara', detail: 'Pickup and 7-ton lorry' },
  { id: 'c', kind: 'Event host', name: 'Pearl Events', phone: '256700000013', area: 'Entebbe', detail: 'Weddings, tents, sound' },
]
export default function Services() {
  const [list, setList] = useState<Provider[]>(() => { try { const r = localStorage.getItem('rx-providers'); if (r) return JSON.parse(r) } catch { /* blocked */ } return seed })
  const [f, setF] = useState({ kind: 'Truck' as Provider['kind'], name: '', phone: '', area: '', detail: '' })
  const input = 'w-full rounded-xl border border-mist bg-white px-4 py-3'
  const add = (e: React.FormEvent) => {
    e.preventDefault()
    const next = [{ ...f, id: String(Date.now()) }, ...list]; setList(next)
    try { localStorage.setItem('rx-providers', JSON.stringify(next)) } catch { /* blocked */ }
    setF({ ...f, name: '', phone: '', area: '', detail: '' }); toast.success('You are listed. Rx will review your profile.')
  }
  return (
    <div className="px-5 pb-6 pt-[max(2rem,env(safe-area-inset-top))]">
      <h1 className="font-display text-3xl font-extrabold text-lake">Trucks and events</h1>
      <p className="mt-1 text-ink/60">Hire a truck for moving, or book an event host.</p>
      <ul className="mt-5 grid gap-3">{list.map(p => (
        <li key={p.id} className="flex items-center justify-between gap-3 rounded-2xl bg-white p-4 ring-1 ring-mist">
          <div><p className="flex items-center gap-2 font-semibold">{p.kind === 'Truck' ? <Truck size={16} /> : <PartyPopper size={16} />}{p.name}</p>
            <p className="text-sm text-ink/60">{p.area} · {p.detail}</p></div>
          <a href={`tel:+${p.phone.replace(/^\+/, '')}`} aria-label={`Call ${p.name}`} className="rounded-full bg-lake p-3 text-white"><Phone size={18} /></a>
        </li>))}</ul>
      <h2 className="mb-3 mt-8 font-display text-xl font-bold">List your truck or event service</h2>
      <form onSubmit={add} className="grid gap-3">
        <select className={input} value={f.kind} onChange={e => setF({ ...f, kind: e.target.value as Provider['kind'] })}><option>Truck</option><option>Event host</option></select>
        <input className={input} required placeholder="Business or owner name" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
        <input className={input} required type="tel" placeholder="Phone, e.g. 256700000000" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} />
        <input className={input} required placeholder="Town or district" value={f.area} onChange={e => setF({ ...f, area: e.target.value })} />
        <input className={input} required placeholder="What you offer" value={f.detail} onChange={e => setF({ ...f, detail: e.target.value })} />
        <button className="rounded-xl bg-leaf py-3 font-semibold text-white">Sign up</button>
      </form>
    </div>
  )
}
