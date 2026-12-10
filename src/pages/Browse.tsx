import { useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet'
import L from 'leaflet'
import { BadgeCheck, BedDouble, Eye, Heart, List, Map as MapIcon, MapPin, Search } from 'lucide-react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import { ugx, type Listing } from '../lib/data'
import { useListings } from '../lib/useListings'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { useReactions, type Reaction } from '../lib/useReactions'
import Cover from '../components/Cover'
import ImageGallery from '../components/ImageGallery'
import { EmptyState, PageShell } from '../components/PageChrome'
import ReactionControls from '../components/ReactionControls'

const pin = L.divIcon({
  className: '',
  html: '<div style="width:18px;height:18px;border-radius:50%;background:#f2b632;border:3px solid #0e3b43"></div>',
  iconSize: [18, 18],
})
const modes = ['All', 'Rent', 'Sale'] as const
const types = ['Any type', 'House', 'Apartment', 'Land', 'Commercial', 'Hostel'] as const
const RECENT_KEY = 'rx-recent-listings'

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

function Card({ l, fav, reaction, likes, dislikes, reactionPending, onFav, onOpen, onReact }: {
  l: Listing
  fav: boolean
  reaction?: Reaction
  likes: number
  dislikes: number
  reactionPending: boolean
  onFav: () => void
  onOpen: () => void
  onReact: (reaction: Reaction) => void
}) {
  return (
    <motion.article layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
      className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-mist/70 bg-white shadow-[0_8px_24px_rgba(14,59,67,.055)] transition-shadow duration-200 hover:shadow-[0_14px_34px_rgba(14,59,67,.12)]">
      <div className="relative aspect-[4/3] w-full shrink-0 overflow-hidden">
        <ImageGallery images={l.photos?.length ? l.photos : l.photo ? [l.photo] : []} alt={l.title}
          className="h-full">
          <Cover hue={l.hue} className="h-full" />
        </ImageGallery>
        <span className="absolute left-2.5 top-2.5 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-bold text-lake shadow-sm">
          {l.mode}
        </span>
        {l.status === 'pending' && <span className="absolute right-2 top-2 rounded-full bg-sun px-2 py-1 text-[10px] font-bold text-lake shadow-sm">Under review</span>}
      </div>
      <div className="flex min-w-0 flex-1 flex-col p-2.5 sm:p-4">
        <div className="flex items-start justify-between gap-1.5 sm:gap-3">
          <div className="min-w-0">
            <p className="font-display text-[13px] font-bold leading-tight text-lake sm:text-lg">
              {ugx(l.price)}{l.period && <span className="text-xs font-medium text-ink/50 sm:text-sm"> / {l.period}</span>}
            </p>
            <Link to={`/listing/${l.id}`} onClick={onOpen} className="mt-1.5 block line-clamp-2 text-xs font-semibold leading-snug text-ink transition-colors hover:text-lake sm:text-base">{l.title}</Link>
          </div>
          <button onClick={onFav} aria-label={fav ? 'Remove from saved' : 'Save listing'}
            className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border transition-colors sm:h-9 sm:w-9 ${fav ? 'border-sun/50 bg-sun/20 text-lake' : 'border-mist text-lake/70 hover:bg-paper'}`}>
            <Heart size={14} fill={fav ? '#f2b632' : 'none'} />
          </button>
        </div>
        <p className="mt-2 flex items-center gap-1 truncate text-[10px] text-ink/60 sm:gap-1.5 sm:text-xs"><MapPin size={12} className="shrink-0 sm:h-3.5 sm:w-3.5" />{l.area}, {l.district}</p>
        <div aria-label="Listing engagement" className="mt-2 flex flex-wrap items-center gap-x-1 gap-y-1 text-[10px] font-medium text-ink/50 sm:mt-3 sm:gap-x-2">
          <span className="flex items-center gap-1 px-1.5 py-1" title="Views"><Eye size={13} />{(l.views ?? 0).toLocaleString()} <span>views</span></span>
          {!(supabase && l.status === 'pending') && <ReactionControls compact targetLabel="property" likes={likes} dislikes={dislikes} reaction={reaction}
            pending={reactionPending} onReact={onReact} />}
        </div>
        <div className="mt-auto flex flex-wrap items-center gap-1 pt-3 text-[8px] sm:gap-1.5 sm:pt-4 sm:text-[11px]">
          <span className="rounded-full bg-paper px-2 py-1.5 text-ink/70 sm:px-2.5">{l.type} for {l.mode.toLowerCase()}</span>
          {l.beds && <span className="flex items-center gap-1 rounded-full bg-paper px-2 py-1.5 sm:px-2.5"><BedDouble size={11} />{l.beds}</span>}
          {l.verified && <span className="flex items-center gap-1 rounded-full bg-leaf/15 px-2 py-1.5 font-medium text-leaf sm:px-2.5"><BadgeCheck size={11} />Verified</span>}
        </div>
      </div>
    </motion.article>
  )
}

export default function Browse() {
  const [q, setQ] = useState('')
  const [mode, setMode] = useState<(typeof modes)[number]>('All')
  const [type, setType] = useState<(typeof types)[number]>('Any type')
  const [area, setArea] = useState('Any area')
  const [beds, setBeds] = useState('')
  const [maxPrice, setMaxPrice] = useState('')
  const [view, setView] = useState<'list' | 'map'>('list')
  const [recentIds, setRecentIds] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]') as string[] } catch { return [] }
  })
  const { session } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const { favs, toggle } = useFavs()
  const { items: listings, loading } = useListings()
  const reactions = useReactions('listing', listings.map(listing => listing.id), session?.user.id ?? null)

  const areas = useMemo(() => ['Any area', ...Array.from(new Set(listings.map(l => l.district).filter(Boolean))).sort()], [listings])
  const recent = recentIds.map(id => listings.find(l => l.id === id)).filter((l): l is Listing => !!l).slice(0, 5)

  const shown = useMemo(() => listings.filter(l =>
    (mode === 'All' || l.mode === mode) &&
    (type === 'Any type' || l.type === type) &&
    (area === 'Any area' || l.district === area) &&
    (!beds || (l.beds ?? 0) >= Number(beds)) &&
    (!maxPrice || l.price <= Number(maxPrice)) &&
    (`${l.title} ${l.area} ${l.district}`.toLowerCase().includes(q.trim().toLowerCase()))
  ), [listings, q, mode, type, area, beds, maxPrice])

  const remember = (id: string) => {
    try {
      const ids = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]') as string[]
      const next = [id, ...ids.filter(x => x !== id)].slice(0, 5)
      localStorage.setItem(RECENT_KEY, JSON.stringify(next))
      setRecentIds(next)
    } catch { /* storage blocked */ }
  }
  const clearRecent = () => {
    try { localStorage.removeItem(RECENT_KEY) } catch { /* storage blocked */ }
    setRecentIds([])
  }
  const handleReaction = (listing: Listing, reaction: Reaction) => {
    if (supabase && !session) {
      toast.info('Sign in to like or dislike a property.')
      navigate(`/business?next=${encodeURIComponent(location.pathname)}`)
      return
    }
    void reactions.toggle(listing.id, reaction, {
      likes: listing.likes ?? 0,
      dislikes: listing.dislikes ?? 0,
    })
  }

  return (
    <div>
      <header className="relative overflow-hidden bg-gradient-to-br from-lake via-lake to-lake-soft px-4 pb-6 pt-5 text-white sm:px-7 sm:pb-8 sm:pt-7">
        <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-32 h-80 w-80 rounded-full bg-white/[0.07] blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-36 left-1/3 h-72 w-72 rounded-full bg-sun/[0.12] blur-3xl" />
        <div className="relative mx-auto max-w-6xl">
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/65 sm:text-xs">Homes across Uganda</p>
            <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[10px] font-semibold text-white/80 sm:text-xs">Verified listings</span>
          </div>
          <h1 className="mt-3 font-display text-2xl font-extrabold leading-tight tracking-tight sm:text-4xl">Find a place to call home.</h1>
          <p className="mt-1.5 text-xs text-white/65 sm:text-sm">Explore homes and land for rent or sale.</p>
          <label className="mt-4 flex items-center gap-3 rounded-2xl border border-white/40 bg-white px-3.5 py-3 text-ink shadow-[0_12px_30px_rgba(0,0,0,.14)] transition focus-within:ring-4 focus-within:ring-white/15 sm:max-w-2xl sm:px-4">
            <Search size={19} className="shrink-0 text-lake/65" />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search a town, area, or keyword"
              aria-label="Search homes" className="w-full bg-transparent text-sm outline-none placeholder:text-ink/40" />
          </label>
          <div className="mt-4 flex gap-2">
            {modes.map(m => (
              <button key={m} type="button" onClick={() => setMode(m)} aria-pressed={mode === m}
                className={`rounded-full px-4 py-2 text-xs font-semibold transition-colors ${mode === m ? 'bg-sun text-lake shadow-sm' : 'border border-white/15 bg-white/10 text-white hover:bg-white/15'}`}>
                {m === 'All' ? 'All homes' : `For ${m.toLowerCase()}`}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="sticky top-0 z-20 border-b border-mist/70 bg-paper/95 px-3 py-2.5 backdrop-blur-xl sm:px-6">
        <div className="mx-auto flex max-w-6xl items-center gap-2 overflow-x-auto pb-0.5">
          <select aria-label="Area" value={area} onChange={e => setArea(e.target.value)}
            className="min-w-28 rounded-lg border border-mist bg-white px-2.5 py-2 text-xs">
            {areas.map(a => <option key={a}>{a}</option>)}
          </select>
          <select aria-label="Property type" value={type} onChange={e => setType(e.target.value as typeof type)}
            className="min-w-28 rounded-lg border border-mist bg-white px-2.5 py-2 text-xs">
            {types.map(t => <option key={t}>{t}</option>)}
          </select>
          <select aria-label="Minimum bedrooms" value={beds} onChange={e => setBeds(e.target.value)}
            className="min-w-24 rounded-lg border border-mist bg-white px-2.5 py-2 text-xs">
            <option value="">Any beds</option>
            <option value="1">1+ beds</option>
            <option value="2">2+ beds</option>
            <option value="3">3+ beds</option>
            <option value="4">4+ beds</option>
          </select>
          <input aria-label="Maximum price in UGX" type="number" min="0" inputMode="numeric" placeholder="Max UGX"
            value={maxPrice} onChange={e => setMaxPrice(e.target.value)}
            className="w-24 shrink-0 rounded-lg border border-mist bg-white px-2.5 py-2 text-xs placeholder:text-ink/50" />
          <div className="ml-auto flex shrink-0 rounded-xl bg-mist/80 p-1 text-xs">
          <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')} className={`flex items-center gap-1.5 rounded-lg px-3 py-2 transition-colors ${view === 'list' ? 'bg-white text-lake shadow-sm' : 'text-ink/60'}`}><List size={14} />List</button>
          <button type="button" aria-pressed={view === 'map'} onClick={() => setView('map')} className={`flex items-center gap-1.5 rounded-lg px-3 py-2 transition-colors ${view === 'map' ? 'bg-white text-lake shadow-sm' : 'text-ink/60'}`}><MapIcon size={14} />Map</button>
          </div>
        </div>
      </div>

      <PageShell className="!pt-0">
      {recent.length > 0 && (
        <section className="pt-5">
          <div className="mb-2 flex items-center justify-between">
            <div><h2 className="font-display text-sm font-bold text-lake sm:text-base">Recently viewed</h2><p className="mt-0.5 text-xs text-ink/45">Pick up where you left off</p></div>
            <button type="button" onClick={clearRecent} className="rounded-lg px-2 py-1 text-xs font-semibold text-lake transition hover:bg-mist/60">Clear</button>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {recent.map(l => (
              <Link key={l.id} to={`/listing/${l.id}`} onClick={() => remember(l.id)}
                className="flex w-56 shrink-0 items-center gap-2.5 rounded-2xl border border-mist/70 bg-white p-2.5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                <Cover hue={l.hue} photo={l.photo} className="h-12 w-14 shrink-0 rounded-lg" />
                <span className="min-w-0">
                  <span className="block truncate text-xs font-semibold">{l.title}</span>
                  <span className="mt-0.5 block truncate text-[11px] text-ink/55">{ugx(l.price)}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="flex items-end justify-between gap-3 pb-3 pt-6">
        <div><h2 className="font-display text-lg font-bold text-lake">Explore places</h2><p className="mt-0.5 text-xs text-ink/50">{shown.length} {shown.length === 1 ? 'result' : 'results'}</p></div>
        {(mode !== 'All' || q || area !== 'Any area' || type !== 'Any type' || beds || maxPrice) && (
          <button type="button" onClick={() => { setQ(''); setArea('Any area'); setType('Any type'); setBeds(''); setMaxPrice(''); setMode('All') }}
            className="rounded-lg px-2.5 py-2 text-xs font-semibold text-lake transition hover:bg-mist/60">Clear filters</button>
        )}
      </div>
      {loading ? <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        {[0, 1, 2, 3, 4, 5].map(item => <div key={item} className="animate-pulse overflow-hidden rounded-2xl border border-mist/70 bg-white">
          <div className="aspect-[4/3] bg-mist/80" /><div className="space-y-2.5 p-4"><div className="h-4 w-1/2 rounded bg-mist" /><div className="h-3 w-4/5 rounded bg-mist/70" /><div className="h-3 w-2/3 rounded bg-mist/70" /></div>
        </div>)}
      </div> : shown.length === 0 ? (
        <EmptyState icon={<Search size={22} />} title="No homes found" description="Try a different keyword, widen your filters, or explore another area."
          action={<button type="button" onClick={() => { setQ(''); setArea('Any area'); setType('Any type'); setBeds(''); setMaxPrice(''); setMode('All') }}
            className="rounded-xl bg-lake px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-lake-soft">Reset search</button>} />
      ) : view === 'list' ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
          {shown.map(l => {
            const counts = reactions.countFor(l.id, { likes: l.likes ?? 0, dislikes: l.dislikes ?? 0 })
            return <Card key={l.id} l={l} fav={favs.includes(l.id)} reaction={reactions.reactions[l.id]}
              likes={counts.likes} dislikes={counts.dislikes} reactionPending={!!reactions.pending[l.id]}
              onFav={() => toggle(l.id)} onOpen={() => remember(l.id)} onReact={reaction => handleReaction(l, reaction)} />
          })}
        </div>
      ) : (
        <div className="h-[60vh] min-h-80 overflow-hidden rounded-2xl ring-1 ring-mist shadow-sm">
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
      </PageShell>
    </div>
  )
}
