import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, BadgeCheck, Eye, Flag, MapPin, MessageCircle, PhoneCall, Share2 } from 'lucide-react'
import { MapContainer, TileLayer, Marker } from 'react-leaflet'
import { toast } from 'sonner'
import { ugx } from '../lib/data'
import { useListings } from '../lib/useListings'
import { supabase } from '../lib/supabase'
import { useVoiceCall } from '../lib/voiceCalls'
import { useReferrals } from '../lib/referrals'
import { useAuth } from '../lib/auth'
import { useReactions, type Reaction } from '../lib/useReactions'
import Cover from '../components/Cover'
import MessageContactButton from '../components/MessageContactButton'
import ImageGallery from '../components/ImageGallery'
import { EmptyState, PageHeading, PageShell, SurfaceCard } from '../components/PageChrome'
import ReactionControls from '../components/ReactionControls'

export default function Detail() {
  const { id } = useParams()
  const { items, loading } = useListings()
  const { startCall } = useVoiceCall()
  const referrals = useReferrals()
  const { session } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const l = items.find(x => x.id === id)
  const [views, setViews] = useState<number | null>(null)
  const reactions = useReactions('listing', id ? [id] : [], session?.user.id ?? null)
  const currentId = useRef<string | undefined>(id)
  useEffect(() => {
    if (!id) return
    try {
      const recent = JSON.parse(localStorage.getItem('rx-recent-listings') || '[]') as string[]
      localStorage.setItem('rx-recent-listings', JSON.stringify([id, ...recent.filter(x => x !== id)].slice(0, 5)))
    } catch { /* storage blocked */ }
  }, [id])
  useEffect(() => {
    if (!id) return
    currentId.current = id
    setViews(null)
    const seenKey = `rx-viewed-listing:${id}`
    try {
      if (sessionStorage.getItem(seenKey)) {
        if (supabase) setViews(l?.views ?? 0)
        else {
          const counts = JSON.parse(localStorage.getItem('rx-listing-view-counts') || '{}') as Record<string, number>
          setViews(Number(counts[id]) || 0)
        }
        return
      }
      sessionStorage.setItem(seenKey, '1')
    } catch { /* storage blocked */ }

    if (!supabase) {
      try {
        const key = 'rx-listing-view-counts'
        const counts = JSON.parse(localStorage.getItem(key) || '{}') as Record<string, number>
        const count = (Number(counts[id]) || 0) + 1
        localStorage.setItem(key, JSON.stringify({ ...counts, [id]: count }))
        setViews(count)
      } catch {
        setViews((l?.views ?? 0) + 1)
      }
      return
    }

    const listingId = Number(id)
    if (!Number.isSafeInteger(listingId) || listingId <= 0) return
    const client = supabase
    const recordView = async () => {
      try {
        const { data, error } = await client.rpc('record_listing_view', { p_listing_id: listingId })
        if (currentId.current !== id) return
        if (error) {
          try { sessionStorage.removeItem(seenKey) } catch { /* storage blocked */ }
          toast.error(`Could not record listing view: ${error.message}`)
          return
        }
        if (typeof data === 'number') setViews(data)
        else setViews(l?.views ?? 0)
      } catch (error) {
        if (currentId.current !== id) return
        try { sessionStorage.removeItem(seenKey) } catch { /* storage blocked */ }
        toast.error(`Could not record listing view: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
    void recordView()
  }, [id])
  if (loading) return <PageShell><div className="animate-pulse"><div className="aspect-[16/8] rounded-3xl bg-mist" /><div className="mt-6 h-8 w-1/2 rounded bg-mist" /><div className="mt-3 h-4 w-2/3 rounded bg-mist/70" /></div></PageShell>
  if (!l) return <PageShell><EmptyState icon={<MapPin size={22} />} title="Listing not found"
    description="This property may have been removed or its link may have changed."
    action={<Link className="rounded-xl bg-lake px-4 py-2.5 text-xs font-semibold text-white" to="/">Back to homes</Link>} /></PageShell>

  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: l.title, url: window.location.href })
      else { await navigator.clipboard.writeText(window.location.href); toast.success('Link copied') }
    } catch { /* user cancelled */ }
  }
  const wa = `https://wa.me/${l.phone}?text=${encodeURIComponent(`Hello, I'm interested in "${l.title}" in ${l.area} on Rx.`)}`
  const photos = l.photos?.length ? l.photos : l.photo ? [l.photo] : []
  const reactionCounts = reactions.countFor(l.id, { likes: l.likes ?? 0, dislikes: l.dislikes ?? 0 })
  const inviteLister = () => {
    toast.info('This lister is not registered on Rx yet. Invite them to join.')
    referrals.openInvite()
  }
  const handleReaction = (reaction: Reaction) => {
    if (supabase && !session) {
      toast.info('Sign in to like or dislike a property.')
      navigate(`/business?next=${encodeURIComponent(location.pathname)}`)
      return
    }
    if (!l) return
    const counts = reactions.countFor(l.id, { likes: l.likes ?? 0, dislikes: l.dislikes ?? 0 })
    void reactions.toggle(l.id, reaction, counts)
  }

  return (
    <PageShell className="!pt-4 sm:!pt-6">
      <div className="mb-4 flex items-center justify-between">
        <Link to="/" className="inline-flex items-center gap-2 rounded-xl border border-mist bg-white px-3 py-2 text-xs font-semibold text-lake transition hover:bg-paper">
          <ArrowLeft size={15} />Back to homes
        </Link>
        <button type="button" onClick={share} aria-label="Share listing" className="grid h-10 w-10 place-items-center rounded-xl border border-mist bg-white text-lake transition hover:bg-paper">
          <Share2 size={17} />
        </button>
      </div>
      <div className="overflow-hidden rounded-[1.75rem] border border-mist/70 bg-white shadow-[0_12px_34px_rgba(14,59,67,.08)]">
        <ImageGallery images={photos} alt={l.title} className="aspect-[16/9] max-h-[560px] min-h-56 sm:aspect-[2/1]">
          <Cover hue={l.hue} className="h-full" />
        </ImageGallery>
      </div>
      <div className="mt-6">
        <PageHeading eyebrow={`${l.mode} · ${l.type}`} title={l.title}
          description={<span className="flex items-center gap-1.5"><MapPin size={14} />{l.area}, {l.district}{l.landmark ? ` · ${l.landmark}` : ''}</span>}
          actions={l.verified ? <span className="inline-flex items-center gap-1.5 rounded-full bg-leaf/10 px-3 py-2 text-xs font-semibold text-leaf"><BadgeCheck size={14} />Verified</span> : undefined} />
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid min-w-0 gap-5">
          <SurfaceCard className="p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45">About this place</p>
                <p className="mt-3 whitespace-pre-line text-sm leading-7 text-ink/75">{l.blurb || 'Contact the lister to learn more about this place.'}</p>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-paper px-3 py-2 text-xs font-medium text-ink/55">
                <Eye size={14} />{(views ?? l.views ?? 0).toLocaleString()} views
              </span>
            </div>
            {l.amenities.length > 0 && <div className="mt-5 border-t border-mist pt-4">
              <h2 className="text-xs font-bold uppercase tracking-[0.12em] text-ink/45">Features & amenities</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {l.amenities.map(amenity => <span key={amenity} className="rounded-full bg-paper px-3 py-2 text-xs font-medium text-ink/70">{amenity}</span>)}
              </div>
            </div>}
          </SurfaceCard>
          <SurfaceCard className="overflow-hidden">
            <div className="p-5 pb-3 sm:px-6 sm:pt-6">
              <h2 className="font-display text-lg font-bold text-lake">Location</h2>
              <p className="mt-1 text-xs text-ink/50">{l.area}, {l.district}</p>
            </div>
            <div className="mx-4 mb-4 h-56 overflow-hidden rounded-xl sm:mx-6 sm:mb-6">
              <MapContainer center={[l.lat, l.lng]} zoom={14} scrollWheelZoom={false} className="h-full w-full">
                <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
                <Marker position={[l.lat, l.lng]} />
              </MapContainer>
            </div>
          </SurfaceCard>
        </div>
        <aside>
          <SurfaceCard className="p-5 sm:p-6 lg:sticky lg:top-5">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45">{l.mode === 'Rent' ? 'Rental price' : 'Asking price'}</p>
            <p className="mt-1 font-display text-3xl font-extrabold tracking-tight text-lake">
              {ugx(l.price)}{l.period && <span className="text-sm font-semibold text-ink/45"> / {l.period}</span>}
            </p>
            {!(supabase && l.status === 'pending') && <div className="mt-4 rounded-xl bg-paper/80 p-3">
              <p className="mb-2 text-[10px] font-semibold text-ink/50">Was this listing helpful?</p>
              <ReactionControls targetLabel="property" likes={reactionCounts.likes} dislikes={reactionCounts.dislikes}
                reaction={reactions.reactions[l.id]} pending={!!reactions.pending[l.id]} onReact={handleReaction} />
            </div>}
            <div className="mt-5 grid gap-2.5">
              <button type="button" onClick={() => l.ownerId ? void startCall(l.ownerId, l.title) : inviteLister()}
                className="flex items-center justify-center gap-2 rounded-xl bg-lake py-3 text-sm font-semibold text-white transition hover:bg-lake-soft"><PhoneCall size={16} />Call in Rx</button>
              <MessageContactButton recipientId={l.ownerId} contextType="listing" contextId={l.id}
                label="Message lister" onUnavailable={inviteLister}
                className="flex items-center justify-center gap-2 rounded-xl bg-sun py-3 text-sm font-semibold text-lake transition hover:bg-amber-300" />
              <a href={wa} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-2 rounded-xl bg-leaf py-3 text-sm font-semibold text-white transition hover:bg-leaf/90"><MessageCircle size={16} />WhatsApp</a>
            </div>
            <button type="button" onClick={() => toast('Thanks. An admin will review this listing.')}
              className="mx-auto mt-5 flex items-center gap-1.5 text-xs font-medium text-ink/45 transition hover:text-lake"><Flag size={13} />Report this listing</button>
          </SurfaceCard>
        </aside>
      </div>
    </PageShell>
  )
}
