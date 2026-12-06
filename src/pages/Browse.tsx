import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet'
import L from 'leaflet'
import { BadgeCheck, BedDouble, Heart, List, Map as MapIcon, MapPin, Search } from 'lucide-react'
import { motion } from 'framer-motion'
import { ugx, type Listing } from '../lib/data'
import { useListings } from '../lib/useListings'
import Cover from '../components/Cover'

const pin = L.divIcon({
  className: '',
  html: '<div style="width:18px;height:18px;border-radius:50%;background:#f2b632;border:3px solid #0e3b43"></div>',
  iconSize: [18, 18],
})
const modes = ['All', 'Rent', 'Sale'] as const
const types = ['Any type', 'House', 'Apartment', 'Land', 'Commercial', 'Hostel'] as const

function useFavs() {
  const [favs, setFavs] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('favs') || '[]') } catch { return [] }
  })
  const toggle = (id: string) => setFavs(f => {
    const next = f.includes(id) ? f.filter(x => x !== id) : [...f, id]
    try { localStorage.setItem('favs', JSON.stringify(next)) } catch { /* storage blocked */ }
    return next
  })
  return { favs, toggle }
}

function Card({ l, fav, onFav }: { l: Listing; fav: boolean; onFav: () => void }) {
  return (
    <motion.article layout className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-mist">
      <Link to={`/listing/${l.id}`} className="block">
        <Cover hue={l.hue} className="h-40" />
      </Link>
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-display text-xl font-bold text-lake">
              {ugx(l.price)}{l.period && <span className="text-sm font-medium text-ink/50"> / {l.period}</span>}
            </p>
            <Link to={`/listing/${l.id}`} className="mt-0.5 block font-medium leading-snug">{l.title}</Link>
          </div>
          <button onClick={onFav} aria-label={fav ? 'Remove from saved' : 'Save listing'}
            className="rounded-full p-2 text-lake hover:bg-mist">
            <Heart size={20} fill={fav ? '#f2b632' : 'none'} />
          </button>
        </div>
        <p className="mt-2 flex items-center gap-1 text-sm text-ink/60"><MapPin size={14} />{l.area}, {l.district}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full bg-mist px-2.5 py-1">{l.type} for {l.mode.toLowerCase()}</span>
          {l.beds && <span className="flex items-center gap-1 rounded-full bg-mist px-2.5 py-1"><BedDouble size={12} />{l.beds}</span>}
          {l.verified && <span className="flex items-center gap-1 rounded-full bg-leaf/15 px-2.5 py-1 font-medium text-leaf"><BadgeCheck size={12} />Verified</span>}
        </div>
      </div>
    </motion.article>
  )
}

export default function Browse() {
  const [q, setQ] = useState('')
  const [mode, setMode] = useState<(typeof modes)[number]>('All')
  const [type, setType] = useState<(typeof types)[number]>('Any type')
  const [view, setView] = useState<'list' | 'map'>('list')
  const { favs, toggle } = useFavs()
  const { items: listings, loading } = useListings()

  const shown = useMemo(() => listings.filter(l =>
    (mode === 'All' || l.mode === mode) &&
    (type === 'Any type' || l.type === type) &&
    (`${l.title} ${l.area} ${l.district}`.toLowerCase().includes(q.toLowerCase()))
  ), [listings, q, mode, type])

  return (
    <div>
      <header className="bg-lake px-5 pb-6 pt-[max(2rem,env(safe-area-inset-top))] text-white">
        <img src="/rx-logo.png" alt="Rx" className="mb-3 h-14 rounded-lg bg-white p-1" />
        <h1 className="font-display text-3xl font-extrabold leading-tight">Find a place to live<br />anywhere in Uganda</h1>
        <label className="mt-5 flex items-center gap-2 rounded-xl bg-white px-4 py-3 text-ink">
          <Search size={18} className="text-ink/50" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Town, area or keyword"
            className="w-full bg-transparent outline-none placeholder:text-ink/40" />
        </label>
        <div className="mt-4 flex gap-2">
          {modes.map(m => (
            <button key={m} onClick={() => setMode(m)}
              className={`rounded-full px-4 py-1.5 text-sm font-medium ${mode === m ? 'bg-sun text-lake' : 'bg-white/10 text-white'}`}>
              {m === 'All' ? 'All' : `For ${m.toLowerCase()}`}
            </button>
          ))}
        </div>
      </header>

      <div className="flex items-center justify-between gap-3 px-5 py-4">
        <select value={type} onChange={e => setType(e.target.value as typeof type)}
          className="rounded-lg border border-mist bg-white px-3 py-2 text-sm">
          {types.map(t => <option key={t}>{t}</option>)}
        </select>
        <div className="flex rounded-lg bg-mist p-1 text-sm">
          <button onClick={() => setView('list')} className={`flex items-center gap-1 rounded-md px-3 py-1.5 ${view === 'list' ? 'bg-white shadow-sm' : ''}`}><List size={14} />List</button>
          <button onClick={() => setView('map')} className={`flex items-center gap-1 rounded-md px-3 py-1.5 ${view === 'map' ? 'bg-white shadow-sm' : ''}`}><MapIcon size={14} />Map</button>
        </div>
      </div>

      {loading ? <p className="px-5 py-16 text-center text-ink/60">Loading listings…</p> : shown.length === 0 ? (
        <p className="px-5 py-16 text-center text-ink/60">No listings match. Clear the search or try another type.</p>
      ) : view === 'list' ? (
        <div className="grid gap-4 px-5">
          {shown.map(l => <Card key={l.id} l={l} fav={favs.includes(l.id)} onFav={() => toggle(l.id)} />)}
        </div>
      ) : (
        <div className="mx-5 h-[60vh] overflow-hidden rounded-2xl ring-1 ring-mist">
          <MapContainer center={[0.35, 32.58]} zoom={7} className="h-full w-full">
            <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
            {shown.map(l => (
              <Marker key={l.id} position={[l.lat, l.lng]} icon={pin}>
                <Popup><Link to={`/listing/${l.id}`}><strong>{ugx(l.price)}</strong><br />{l.title}</Link></Popup>
              </Marker>
            ))}
          </MapContainer>
        </div>
      )}
    </div>
  )
}
