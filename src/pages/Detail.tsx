import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, BadgeCheck, Flag, MapPin, MessageCircle, Phone, Share2 } from 'lucide-react'
import { MapContainer, TileLayer, Marker } from 'react-leaflet'
import { toast } from 'sonner'
import { ugx } from '../lib/data'
import { useListings } from '../lib/useListings'
import Cover from '../components/Cover'

export default function Detail() {
  const { id } = useParams()
  const { items, loading } = useListings()
  const l = items.find(x => x.id === id)
  if (loading) return <p className="p-8 text-ink/60">Loading…</p>
  if (!l) return <p className="p-8">Listing not found. <Link className="underline" to="/">Back to browse</Link></p>

  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: l.title, url: location.href })
      else { await navigator.clipboard.writeText(location.href); toast.success('Link copied') }
    } catch { /* user cancelled */ }
  }
  const wa = `https://wa.me/${l.phone}?text=${encodeURIComponent(`Hello, I'm interested in "${l.title}" in ${l.area} on Rx.`)}`

  return (
    <div>
      <div className="relative">
        <Cover hue={l.hue} className="h-64" />
        <Link to="/" aria-label="Back" className="absolute left-4 top-[max(1rem,env(safe-area-inset-top))] rounded-full bg-white p-2.5 shadow"><ArrowLeft size={20} /></Link>
      </div>
      <div className="-mt-6 rounded-t-3xl bg-paper px-5 pt-6">
        <p className="font-display text-3xl font-extrabold text-lake">
          {ugx(l.price)}{l.period && <span className="text-base font-medium text-ink/50"> / {l.period}</span>}
        </p>
        <h1 className="mt-1 text-lg font-semibold">{l.title}</h1>
        <p className="mt-2 flex items-center gap-1 text-ink/60"><MapPin size={15} />{l.area}, {l.district} · {l.landmark}</p>
        {l.verified && <p className="mt-3 inline-flex items-center gap-1 rounded-full bg-leaf/15 px-3 py-1 text-sm font-medium text-leaf"><BadgeCheck size={14} />Verified listing</p>}
        <p className="mt-5 leading-relaxed text-ink/80">{l.blurb}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          {l.amenities.map(a => <span key={a} className="rounded-full bg-white px-3 py-1.5 text-sm ring-1 ring-mist">{a}</span>)}
        </div>
        <div className="mt-6 h-48 overflow-hidden rounded-2xl ring-1 ring-mist">
          <MapContainer center={[l.lat, l.lng]} zoom={14} scrollWheelZoom={false} className="h-full w-full">
            <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
            <Marker position={[l.lat, l.lng]} />
          </MapContainer>
        </div>
        <div className="mt-6 grid grid-cols-3 gap-3">
          <a href={`tel:+${l.phone}`} className="flex items-center justify-center gap-2 rounded-xl bg-lake py-3 font-medium text-white"><Phone size={16} />Call</a>
          <a href={wa} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-2 rounded-xl bg-leaf py-3 font-medium text-white"><MessageCircle size={16} />WhatsApp</a>
          <button onClick={share} className="flex items-center justify-center gap-2 rounded-xl bg-white py-3 font-medium ring-1 ring-mist"><Share2 size={16} />Share</button>
        </div>
        <button onClick={() => toast('Thanks. An admin will review this listing.')} className="mx-auto mt-5 flex items-center gap-1 text-sm text-ink/50"><Flag size={14} />Report this listing</button>
      </div>
    </div>
  )
}
