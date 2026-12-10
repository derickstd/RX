import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Clapperboard, ImagePlus, MapPin, PartyPopper, PhoneCall, Plus, Search, Star, Truck, Wrench, X } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { useVoiceCall } from '../lib/voiceCalls'
import { useReferrals } from '../lib/referrals'
import { useReactions, type Reaction } from '../lib/useReactions'
import { blobToDataUrl, compressImage, MAX_LISTING_IMAGES, mergeImages, uploadImages, type SelectedImage } from '../lib/images'
import ImageGallery from '../components/ImageGallery'
import MessageContactButton from '../components/MessageContactButton'
import ShowroomVideoInteractions from '../components/ShowroomVideoInteractions'
import ShowroomVideoUpload from '../components/ShowroomVideoUpload'
import { EmptyState, PageHeading, PageShell } from '../components/PageChrome'
import ReactionControls from '../components/ReactionControls'
import type { ShowroomVideo, ShortVideoReaction } from '../lib/videos'

type Provider = {
  id: string
  kind: string
  name: string
  phone: string
  area: string
  detail: string
  ownerId?: string
  photo_url?: string | null
  photo_urls?: string[]
  status?: string
  likes?: number
  dislikes?: number
  avgRating?: number
  ratingCount?: number
  myRating?: number
}

type ProviderRow = {
  id: number
  owner: string
  kind: string
  name: string
  phone: string
  district: string
  detail: string | null
  photo_url: string | null
  photo_urls: string[] | null
  status: string
}

type ShowroomVideoRow = {
  id: number
  owner: string | null
  provider_id: number | null
  url: string
  seconds: number
  caption: string
  creator_name: string | null
  creator_district: string | null
  created_at: string
}
type ProviderRatingRow = { provider_id: number; avg_score: number; rating_count: number }
type ShortVideoReactionCountRow = { video_id: number; likes: number; dislikes: number }
type ShortVideoCommentCountRow = { video_id: number; comments: number }
const LOCAL_KEY = 'rx-providers'
const serviceKindGroups = [
  { label: 'Home & property', kinds: ['Plumber', 'Electrician', 'Cleaner', 'Carpenter', 'Painter', 'Handyman', 'Security', 'Gardener & landscaper', 'Pest control', 'Appliance repair', 'Internet provider'] },
  { label: 'Transport', kinds: ['Truck', 'Moving service'] },
  { label: 'Events', kinds: ['Event host', 'Caterer', 'Event equipment & decor', 'Photographer'] },
] as const
const standardServiceKinds = new Set<string>(serviceKindGroups.flatMap(group => group.kinds))
const seed: Provider[] = [
  { id: 'a', kind: 'Truck', name: 'Kato Movers', phone: '256700000011', area: 'Kampala', detail: '3-ton truck, 2 loaders' },
  { id: 'b', kind: 'Truck', name: 'Mbarara Haulage', phone: '256700000012', area: 'Mbarara', detail: 'Pickup and 7-ton lorry' },
  { id: 'c', kind: 'Event host', name: 'Pearl Events', phone: '256700000013', area: 'Entebbe', detail: 'Weddings, tents, sound' },
]
const emptyForm = { kind: 'Truck', name: '', phone: '', area: '', detail: '' }
const input = 'w-full min-w-0 rounded-lg border border-mist bg-white px-3 py-2.5 text-sm outline-none transition-colors focus:border-lake/50'

function readLocalProviders(): Provider[] {
  try {
    const stored = localStorage.getItem(LOCAL_KEY)
    if (stored) return JSON.parse(stored) as Provider[]
  } catch {
    toast.error('Could not read saved service listings.')
  }
  return seed
}

function fromRow(row: ProviderRow): Provider {
  return {
    id: String(row.id),
    ownerId: row.owner,
    kind: row.kind,
    name: row.name,
    phone: row.phone,
    area: row.district,
    detail: row.detail ?? '',
    photo_url: row.photo_url,
    photo_urls: row.photo_urls ?? (row.photo_url ? [row.photo_url] : []),
    status: row.status,
  }
}

function normalizeDistrict(district: string | null | undefined) {
  return district?.trim().toLocaleLowerCase() ?? ''
}

export default function Services() {
  const { session, profile, features, loading: authLoading } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const { startCall } = useVoiceCall()
  const referrals = useReferrals()
  const [list, setList] = useState<Provider[]>(() => supabase ? [] : readLocalProviders())
  const [f, setF] = useState(emptyForm)
  const [otherKind, setOtherKind] = useState('')
  const [photos, setPhotos] = useState<SelectedImage[]>([])
  const photosRef = useRef<SelectedImage[]>([])
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(!!supabase)
  const [addOpen, setAddOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [kindFilter, setKindFilter] = useState('All services')
  const [showroom, setShowroom] = useState(false)
  const [showroomAvailable, setShowroomAvailable] = useState(false)
  const [videos, setVideos] = useState<ShowroomVideo[]>([])
  const [maxVideoSeconds, setMaxVideoSeconds] = useState(5)
  const [selectedDistrict, setSelectedDistrict] = useState('')
  const [serviceDistrictFilter, setServiceDistrictFilter] = useState('All districts')
  const [ratingDrafts, setRatingDrafts] = useState<Record<string, number>>({})
  const [ratingPending, setRatingPending] = useState<Record<string, boolean>>({})
  const [reactionsAvailable, setReactionsAvailable] = useState(!supabase)
  const reactions = useReactions('provider', reactionsAvailable ? list.map(provider => provider.id) : [], session?.user.id ?? null)
  const fileInput = useRef<HTMLInputElement>(null)
  const addSection = useRef<HTMLDivElement>(null)
  const canPublishService = !supabase || (!!session && profile?.status === 'active' && (
    ['admin', 'manager'].includes(profile.role) || features.includes('publish_service')
  ))

  const toggleAdd = () => {
    const opening = !addOpen
    setAddOpen(opening)
    if (opening) requestAnimationFrame(() => addSection.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  const inviteProvider = () => {
    toast.info('This provider is not registered on Rx yet. Invite them to join.')
    referrals.openInvite()
  }

  useEffect(() => () => photosRef.current.forEach(photo => URL.revokeObjectURL(photo.preview)), [])

  useEffect(() => {
    const client = supabase
    if (!client) return
    let active = true
    const loadProviders = async () => {
      try {
        const { data, error } = await client.from('providers')
          .select('id,owner,kind,name,phone,district,detail,photo_url,photo_urls,status')
          .order('created_at', { ascending: false })
        if (error) throw new Error(error.message)
        const rows = (data ?? []) as ProviderRow[]
        const ids = rows.map(row => row.id)
        const [likeResult, dislikeResult, ratingResult, videoResult, limitResult] = await Promise.all([
          ids.length
            ? client.from('provider_like_counts').select('provider_id,n').in('provider_id', ids)
            : client.from('provider_like_counts').select('provider_id,n').limit(0),
          ids.length
            ? client.from('provider_dislike_counts').select('provider_id,n').in('provider_id', ids)
            : client.from('provider_dislike_counts').select('provider_id,n').limit(0),
          ids.length
            ? client.from('provider_rating_summary').select('provider_id,avg_score,rating_count').in('provider_id', ids)
            : client.from('provider_rating_summary').select('provider_id,avg_score,rating_count').limit(0),
          client.from('short_videos')
            .select('id,owner,provider_id,url,seconds,caption,creator_name,creator_district,created_at')
            .order('created_at', { ascending: false }),
          client.rpc('provider_video_duration_limit'),
        ])
        if (!active) return
        const likes = new Map((likeResult.data ?? []).map(row => [String(row.provider_id), Number(row.n)]))
        const dislikes = new Map((dislikeResult.data ?? []).map(row => [String(row.provider_id), Number(row.n)]))
        const ratingSummaries = new Map((ratingResult.data ?? []).map((row: ProviderRatingRow) => [String(row.provider_id), {
          avgRating: Number(row.avg_score),
          ratingCount: Number(row.rating_count),
        }]))
        const videoRows = (videoResult.data ?? []) as ShowroomVideoRow[]
        const videoIds = videoRows.map(video => video.id)
        let videoReactionCounts = new Map<string, { likes: number; dislikes: number }>()
        let videoCommentCounts = new Map<string, number>()
        let viewerVideoReactions = new Map<string, ShortVideoReaction>()
        const interactionErrors: string[] = []
        if (!videoResult.error && videoIds.length) {
          const [reactionCountsResult, commentCountsResult] = await Promise.all([
            client.from('short_video_reaction_counts').select('video_id,likes,dislikes').in('video_id', videoIds),
            client.from('short_video_comment_counts').select('video_id,comments').in('video_id', videoIds),
          ])
          if (reactionCountsResult.error) interactionErrors.push(reactionCountsResult.error.message)
          else videoReactionCounts = new Map((reactionCountsResult.data ?? []).map((row: ShortVideoReactionCountRow) => [
            String(row.video_id), { likes: Number(row.likes), dislikes: Number(row.dislikes) },
          ]))
          if (commentCountsResult.error) interactionErrors.push(commentCountsResult.error.message)
          else videoCommentCounts = new Map((commentCountsResult.data ?? []).map((row: ShortVideoCommentCountRow) => [
            String(row.video_id), Number(row.comments),
          ]))
          if (session) {
            const ownReactionsResult = await client.from('short_video_reactions')
              .select('video_id,reaction').eq('user_id', session.user.id).in('video_id', videoIds)
            if (ownReactionsResult.error) interactionErrors.push(ownReactionsResult.error.message)
            else viewerVideoReactions = new Map((ownReactionsResult.data ?? []).map(row => [
              String(row.video_id), row.reaction as ShortVideoReaction,
            ]))
          }
        }
        if (!active) return
        let myRatings = new Map<string, number>()
        let myRatingsError: string | null = null
        if (session && ids.length) {
          const result = await client.from('provider_ratings').select('provider_id,score')
            .eq('rater', session.user.id).in('provider_id', ids)
          if (!active) return
          if (result.error) myRatingsError = result.error.message
          else myRatings = new Map((result.data ?? []).map(row => [String(row.provider_id), Number(row.score)]))
        }
        setList(rows.map(row => ({
          ...fromRow(row),
          likes: likes.get(String(row.id)) ?? 0,
          dislikes: dislikes.get(String(row.id)) ?? 0,
          avgRating: ratingSummaries.get(String(row.id))?.avgRating ?? 0,
          ratingCount: ratingSummaries.get(String(row.id))?.ratingCount ?? 0,
          myRating: myRatings.get(String(row.id)),
        })))
        if (likeResult.error || dislikeResult.error) {
          setReactionsAvailable(false)
          const errors = [likeResult.error, dislikeResult.error].flatMap(error => error ? [error.message] : [])
          toast.error(`Could not load service reaction counts. Apply migration 022 if it has not been run: ${errors.join('; ')}`)
        } else {
          setReactionsAvailable(true)
        }
        const showroomErrors = [
          ratingResult.error?.message,
          videoResult.error?.message,
          limitResult.error?.message,
          ...interactionErrors,
        ].filter((message): message is string => !!message)
        if (showroomErrors.length) {
          setShowroomAvailable(false)
          setVideos([])
          toast.error(`Could not load Showroom data. Apply migration 024 if it has not been run: ${showroomErrors.join('; ')}`)
        } else {
          setShowroomAvailable(true)
          setMaxVideoSeconds(Number(limitResult.data) || 5)
          setVideos(videoRows.map(video => {
            const counts = videoReactionCounts.get(String(video.id))
            return {
              id: String(video.id),
              ownerId: video.owner,
              creatorName: video.creator_name || 'Rx member',
              district: (video.provider_id === null
                ? video.creator_district
                : rows.find(provider => provider.id === video.provider_id)?.district ?? video.creator_district) ?? '',
              providerId: video.provider_id === null ? null : String(video.provider_id),
              url: video.url,
              seconds: Number(video.seconds),
              caption: video.caption ?? '',
              createdAt: video.created_at,
              likes: counts?.likes ?? 0,
              dislikes: counts?.dislikes ?? 0,
              comments: videoCommentCounts.get(String(video.id)) ?? 0,
              reaction: viewerVideoReactions.get(String(video.id)) ?? null,
            }
          }))
        }
        if (myRatingsError) toast.error(`Could not load your service ratings: ${myRatingsError}`)
      } catch (error) {
        if (active) toast.error(`Could not load service listings: ${error instanceof Error ? error.message : String(error)}`)
      } finally {
        if (active) setLoading(false)
      }
    }
    void loadProviders()
    return () => { active = false }
  }, [session])

  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    if (supabase && !canPublishService) return toast.error('Your account does not have permission to publish service listings.')
    const serviceKind = f.kind === 'Other' ? otherKind.trim() : f.kind
    if (!serviceKind) return toast.error('Enter a service type.')
    setBusy(true)
    try {
      const photoUrls = supabase && session
        ? await uploadImages(photos.map(photo => photo.file), 'provider-photos', session.user.id)
        : await Promise.all(photos.map(async photo => blobToDataUrl(await compressImage(photo.file))))

      if (supabase && session) {
        const { data, error } = await supabase.from('providers').insert({
          kind: serviceKind,
          name: f.name.trim(),
          phone: f.phone.replace(/\D/g, ''),
          district: f.area.trim(),
          detail: f.detail.trim(),
          photo_url: photoUrls[0] ?? null,
          photo_urls: photoUrls,
        }).select('id,owner,kind,name,phone,district,detail,photo_url,photo_urls,status').single()
        if (error) throw new Error(error.message)
        setList(items => [fromRow(data as ProviderRow), ...items])
        toast.success('Service submitted for Rx review.')
      } else {
        const next = [{ ...f, kind: serviceKind, name: f.name.trim(), phone: f.phone.replace(/\D/g, ''), area: f.area.trim(), detail: f.detail.trim(), photo_url: photoUrls[0] ?? null, photo_urls: photoUrls, id: String(Date.now()), status: 'approved' }, ...list]
        try {
          localStorage.setItem(LOCAL_KEY, JSON.stringify(next))
        } catch {
          throw new Error('Could not save this listing. Try a smaller image or clear some browser storage.')
        }
        setList(next)
        toast.success('Service listing added.')
      }

      setF(emptyForm)
      setOtherKind('')
      photos.forEach(photo => URL.revokeObjectURL(photo.preview))
      photosRef.current = []
      setPhotos([])
      if (fileInput.current) fileInput.current.value = ''
      setAddOpen(false)
    } catch (error) {
      toast.error((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const selectImages = (e: React.ChangeEvent<HTMLInputElement>) => {
    try {
      const next = mergeImages(photos, Array.from(e.target.files ?? []))
      photosRef.current = next
      setPhotos(next)
    }
    catch (error) { toast.error((error as Error).message) }
    e.target.value = ''
  }

  const removePhoto = (index: number) => {
    URL.revokeObjectURL(photos[index].preview)
    const next = photos.filter((_, i) => i !== index)
    photosRef.current = next
    setPhotos(next)
  }
  const existingServiceKinds = [...new Set(list.map(provider => provider.kind.trim())
    .filter(kind => kind && !standardServiceKinds.has(kind)))]
  const kindOptions = [...new Set(list.map(provider => provider.kind).filter(Boolean))]
  const visibleServices = list.filter(provider =>
    (kindFilter === 'All services' || provider.kind === kindFilter) &&
    (serviceDistrictFilter === 'All districts' || normalizeDistrict(provider.area) === normalizeDistrict(serviceDistrictFilter)) &&
    `${provider.name} ${provider.kind} ${provider.area} ${provider.detail}`.toLowerCase().includes(query.trim().toLowerCase())
  )
  const districtOptions = [...new Set([
    ...list.filter(provider => provider.status === 'approved').map(provider => provider.area.trim()),
    ...videos.map(video => video.district.trim()),
  ].filter(Boolean))].sort()
  const showroomDistrict = session ? profile?.district?.trim() ?? '' : selectedDistrict
  const rankedProviders = visibleServices.filter(provider => provider.status === 'approved').sort((first, second) =>
    (second.avgRating ?? 0) - (first.avgRating ?? 0) ||
    (second.ratingCount ?? 0) - (first.ratingCount ?? 0) ||
    (second.likes ?? 0) - (first.likes ?? 0) ||
    first.name.localeCompare(second.name)
  )
  const providerRank = new Map(rankedProviders.map((provider, index) => [provider.id, index]))
  const providerById = new Map(list.map(provider => [provider.id, provider]))
  const showroomVideos = videos.filter(video => {
    const provider = video.providerId ? providerById.get(video.providerId) : undefined
    const searchText = `${video.caption} ${video.creatorName} ${video.district} ${provider?.name ?? ''} ${provider?.kind ?? ''}`.toLowerCase()
    return (!video.providerId || provider?.status === 'approved') &&
      video.seconds <= maxVideoSeconds &&
      !!normalizeDistrict(showroomDistrict) &&
      normalizeDistrict(video.district) === normalizeDistrict(showroomDistrict) &&
      (kindFilter === 'All services' || provider?.kind === kindFilter) &&
      searchText.includes(query.trim().toLowerCase())
  }).sort((first, second) =>
    ((providerById.get(second.providerId ?? '')?.avgRating ?? 0) -
      (providerById.get(first.providerId ?? '')?.avgRating ?? 0)) ||
    ((providerById.get(second.providerId ?? '')?.ratingCount ?? 0) -
      (providerById.get(first.providerId ?? '')?.ratingCount ?? 0)) ||
    second.likes - first.likes ||
    second.comments - first.comments ||
    second.createdAt.localeCompare(first.createdAt)
  )
  const handleReaction = (provider: Provider, reaction: Reaction) => {
    if (supabase && !session) {
      toast.info('Sign in to like or dislike a service.')
      navigate(`/business?next=${encodeURIComponent(location.pathname)}`)
      return
    }
    void reactions.toggle(provider.id, reaction, {
      likes: provider.likes ?? 0,
      dislikes: provider.dislikes ?? 0,
    })
  }
  const updateVideoCommentCount = (videoId: string, count: number) => {
    setVideos(current => current.map(item => item.id === videoId ? { ...item, comments: count } : item))
  }
  const handleRating = async (provider: Provider, score: number) => {
    if (!session) {
      toast.info('Sign in and choose your district to rate a service.')
      navigate(`/business?next=${encodeURIComponent(location.pathname)}`)
      return
    }
    if (profile?.status !== 'active') return toast.error('An active Rx account is required to rate services.')
    if (!profile.district) return toast.error('Set your district in Account settings before rating a service.')
    if (normalizeDistrict(profile.district) !== normalizeDistrict(provider.area)) {
      return toast.error('You can only rate services in your district.')
    }
    if (provider.ownerId === session.user.id) return toast.error('You cannot rate your own service.')
    if (!supabase) return toast.error('Service ratings require an Rx account.')
    setRatingPending(current => ({ ...current, [provider.id]: true }))
    try {
      const { data, error } = await supabase.rpc('set_provider_rating', {
        p_provider_id: Number(provider.id),
        p_score: score,
      })
      if (error) throw new Error(error.message)
      const result = Array.isArray(data) ? data[0] : data
      if (!result || typeof result !== 'object') throw new Error('The rating update returned no summary.')
      const rating = result as { my_score?: number; avg_score?: number; rating_count?: number }
      const myRating = Number(rating.my_score)
      const avgRating = Number(rating.avg_score)
      const ratingCount = Number(rating.rating_count)
      if (![myRating, avgRating, ratingCount].every(Number.isFinite)) throw new Error('The rating summary was invalid.')
      setList(current => current.map(item => item.id === provider.id
        ? { ...item, myRating, avgRating, ratingCount }
        : item))
      toast.success('Your service rating was saved.')
    } catch (error) {
      toast.error(`Could not save your service rating: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setRatingPending(current => ({ ...current, [provider.id]: false }))
    }
  }

  return (
    <PageShell>
      <PageHeading eyebrow="Service directory" title="Local services"
        description="Find trusted people nearby for your home, move, or next event."
        actions={<>
          <span className="hidden rounded-xl border border-mist bg-white px-3 py-2 text-xs font-medium text-ink/55 sm:inline-flex">{list.length} listed</span>
          <button type="button" onClick={toggleAdd} aria-expanded={addOpen} aria-controls="service-form-section"
            className="inline-flex items-center gap-2 rounded-xl bg-lake px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-lake-soft sm:text-sm">
            {addOpen ? <X size={15} /> : <Plus size={15} />}{addOpen ? 'Close form' : 'Add a service'}
          </button>
        </>} />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-mist/80 p-1" role="group" aria-label="Service view">
          <button type="button" aria-pressed={!showroom} onClick={() => setShowroom(false)}
            className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${!showroom ? 'bg-white text-lake shadow-sm' : 'text-ink/60 hover:text-lake'}`}>
            Directory
          </button>
          <button type="button" aria-pressed={showroom} onClick={() => setShowroom(true)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${showroom ? 'bg-white text-lake shadow-sm' : 'text-ink/60 hover:text-lake'}`}>
            <Clapperboard size={14} />Showroom
          </button>
        </div>
        <p className="text-[11px] text-ink/50">Explore short reels from top-rated local providers.</p>
      </div>

      <div className="mb-4 rounded-2xl border border-mist bg-white p-1.5 shadow-sm sm:p-2">
        <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,.85fr)_minmax(0,.85fr)] items-center gap-1.5 sm:gap-2">
          <label className="flex min-w-0 items-center gap-1.5 rounded-xl bg-paper/75 px-2 py-2.5 transition focus-within:bg-white focus-within:ring-2 focus-within:ring-lake/10 sm:gap-2.5 sm:px-3.5 sm:py-3">
            <Search size={16} className="shrink-0 text-ink/40 sm:size-[17px]" />
            <input value={query} onChange={event => setQuery(event.target.value)} aria-label="Search services"
              placeholder="Search services…" className="min-w-0 w-full bg-transparent text-[11px] outline-none placeholder:text-ink/40 sm:text-sm" />
          </label>
          <select aria-label="Filter by service type" value={kindFilter} onChange={event => setKindFilter(event.target.value)}
            className="w-full min-w-0 truncate rounded-xl bg-paper/75 px-1.5 py-2.5 text-[10px] text-ink/75 outline-none transition focus:bg-white focus:ring-2 focus:ring-lake/10 sm:px-3 sm:py-3 sm:text-sm">
            <option>All services</option>
            {kindOptions.map(kind => <option key={kind}>{kind}</option>)}
          </select>
          <select aria-label="Filter by district"
            value={showroom ? session ? profile?.district ?? '' : selectedDistrict : serviceDistrictFilter}
            disabled={showroom && !!session}
            onChange={event => showroom ? setSelectedDistrict(event.target.value) : setServiceDistrictFilter(event.target.value)}
            className="w-full min-w-0 truncate rounded-xl bg-paper/75 px-1.5 py-2.5 text-[10px] text-ink/75 outline-none transition focus:bg-white focus:ring-2 focus:ring-lake/10 disabled:opacity-70 sm:px-3 sm:py-3 sm:text-sm">
            {showroom && session
              ? <option value={profile?.district ?? ''}>{profile?.district || 'Set district in Account'}</option>
              : <>
                <option value={showroom ? '' : 'All districts'}>{showroom ? 'Choose district' : 'All districts'}</option>
                {districtOptions.map(district => <option key={district}>{district}</option>)}
              </>}
          </select>
        </div>
      </div>
      {showroom && <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-mist bg-white px-3.5 py-3.5 shadow-sm">
        <div>
          <p className="font-display text-sm font-bold text-lake">Local Showroom</p>
          <p className="mt-0.5 text-[11px] text-ink/55">Post and explore short videos from your district.</p>
        </div>
        {session && profile?.status === 'active' && profile.district
          ? <ShowroomVideoUpload maxSeconds={maxVideoSeconds} onUploaded={video => setVideos(current => [video, ...current])} />
          : session
            ? <Link to="/business" className="shrink-0 text-[11px] font-semibold text-lake underline">Set your district to upload</Link>
            : <Link to="/business" className="shrink-0 text-[11px] font-semibold text-lake underline">Sign in to upload</Link>}
      </div>}

      {loading || authLoading ? <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        {[0, 1, 2, 3, 4, 5].map(item => <div key={item} className="animate-pulse overflow-hidden rounded-2xl border border-mist bg-white">
          <div className="aspect-[4/3] bg-mist/80" /><div className="space-y-2.5 p-4"><div className="h-4 w-2/3 rounded bg-mist" /><div className="h-3 w-1/2 rounded bg-mist/70" /><div className="h-3 w-full rounded bg-mist/70" /></div>
        </div>)}
      </div> : showroom ? !showroomAvailable ? <EmptyState icon={<Clapperboard size={22} />}
        title="Showroom setup required"
        description="Apply the Showroom interactions database migration to enable reel uploads, reactions, comments, and chat." />
        : !showroomDistrict ? <EmptyState icon={<MapPin size={22} />}
          title={session ? 'Set your district' : 'Choose a district'}
          description={session ? 'Your account locality keeps the Showroom feed relevant. Add it in Account settings to continue.' : 'Choose a district above to see provider reels near you.'} />
        : showroomVideos.length === 0 ? <EmptyState icon={<Clapperboard size={22} />}
          title={visibleServices.length ? 'No reels in this district yet' : 'No matching reels'}
          description={visibleServices.length
            ? `Active Rx accounts in ${showroomDistrict} can upload short videos for the Showroom.`
            : 'Try a different search, service type, or district to find local reels.'} />
        : <section aria-label={`Service reels in ${showroomDistrict}`} className="mx-auto max-w-xl space-y-4 sm:space-y-5">
          {showroomVideos.map(video => {
            const provider = video.providerId ? providerById.get(video.providerId) : undefined
            const canRate = !!provider && !!session && profile?.status === 'active' && !!profile.district &&
              normalizeDistrict(profile.district) === normalizeDistrict(provider.area) && provider.ownerId !== session.user.id
            return <article key={video.id} className="overflow-hidden rounded-2xl border border-mist/80 bg-white shadow-[0_8px_24px_rgba(14,59,67,.07)]">
              <video src={video.url} controls playsInline preload="metadata"
                aria-label={`${video.creatorName} Showroom reel`}
                className="aspect-[9/16] max-h-[72dvh] w-full bg-black object-contain sm:rounded-t-2xl" />
              <div className="space-y-3 p-3.5 sm:p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-display text-base font-bold text-lake">
                      {provider?.name ?? video.creatorName}
                    </p>
                    <p className="mt-1 flex items-center gap-1 text-[11px] text-ink/55">
                      <MapPin size={12} />{video.district}
                      <span aria-hidden="true">·</span> by {video.creatorName}
                      {provider && <><span aria-hidden="true">·</span>{provider.kind}</>}
                    </p>
                  </div>
                  {provider && <span className="shrink-0 rounded-full bg-sun/30 px-2.5 py-1 text-[10px] font-bold text-lake">
                    #{(providerRank.get(provider.id) ?? 0) + 1} provider
                  </span>}
                </div>
                {video.caption && <p className="whitespace-pre-wrap break-words text-sm leading-5 text-ink/75">{video.caption}</p>}
                {provider && <div className="flex flex-wrap items-center justify-between gap-2 border-y border-mist/70 py-2.5">
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink/75">
                    <Star size={14} className="fill-amber-400 text-amber-500" />
                    {provider.ratingCount
                      ? `${provider.avgRating?.toFixed(1)} (${provider.ratingCount} ${provider.ratingCount === 1 ? 'rating' : 'ratings'})`
                      : 'New provider'}
                  </p>
                  {canRate ? <form className="flex items-center gap-2" onSubmit={event => {
                    event.preventDefault()
                    void handleRating(provider, ratingDrafts[provider.id] ?? provider.myRating ?? 5)
                  }}>
                    <label className="sr-only" htmlFor={`rating-${provider.id}`}>Rate {provider.name}</label>
                    <select id={`rating-${provider.id}`} value={ratingDrafts[provider.id] ?? provider.myRating ?? 5}
                      onChange={event => setRatingDrafts(current => ({ ...current, [provider.id]: Number(event.target.value) }))}
                      className="rounded-lg border border-mist bg-white px-2 py-2 text-xs text-ink">
                      {[5, 4, 3, 2, 1].map(score => <option key={score} value={score}>{score} {score === 1 ? 'star' : 'stars'}</option>)}
                    </select>
                    <button type="submit" disabled={!!ratingPending[provider.id]}
                      className="rounded-lg bg-lake px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
                      {ratingPending[provider.id] ? 'Saving…' : provider.myRating ? 'Update rating' : 'Rate'}
                    </button>
                  </form> : !session
                    ? <Link to={`/business?next=${encodeURIComponent(location.pathname)}`} className="text-[11px] font-semibold text-lake underline">Sign in to rate</Link>
                    : provider.ownerId === session.user.id
                      ? <span className="text-[11px] text-ink/50">Your service</span>
                      : !profile?.district
                        ? <Link to="/business" className="text-[11px] font-semibold text-lake underline">Set district to rate</Link>
                        : profile.status !== 'active'
                          ? <span className="text-[11px] text-ink/50">Active accounts can rate</span>
                          : <span className="text-[11px] text-ink/50">Only providers in your district can be rated</span>}
                </div>}
                <ShowroomVideoInteractions video={video}
                  onReactionChange={(reaction, likes, dislikes) => setVideos(current => current.map(item => item.id === video.id
                    ? { ...item, reaction, likes, dislikes }
                    : item))}
                  onCommentCountChange={count => updateVideoCommentCount(video.id, count)} />
                {provider && <div className="grid grid-cols-2 gap-2">
                  <MessageContactButton recipientId={provider.ownerId} contextType="provider" contextId={provider.id}
                    label="Message provider" onUnavailable={inviteProvider}
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-sun py-2.5 text-xs font-semibold text-lake transition hover:bg-amber-300" />
                  <button type="button" onClick={() => provider.ownerId
                    ? void startCall(provider.ownerId, provider.name)
                    : inviteProvider()}
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-lake py-2.5 text-xs font-semibold text-white transition hover:bg-lake-soft">
                    <PhoneCall size={13} />Call provider
                  </button>
                </div>}
              </div>
            </article>
          })}
        </section> : visibleServices.length === 0 ? <EmptyState icon={<Search size={22} />}
        title={query || kindFilter !== 'All services' ? 'No matching services' : 'No services listed yet'}
        description={query || kindFilter !== 'All services' ? 'Try another service type, provider name, or area.' : 'Local providers will appear here as they join Rx.'}
        action={query || kindFilter !== 'All services' ? <button type="button" onClick={() => { setQuery(''); setKindFilter('All services') }}
          className="rounded-xl bg-lake px-4 py-2.5 text-xs font-semibold text-white">Clear search</button> : undefined} /> : (
      <ul className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        {visibleServices.map(p => {
          const images = p.photo_urls?.length ? p.photo_urls : p.photo_url ? [p.photo_url] : []
          const counts = reactions.countFor(p.id, { likes: p.likes ?? 0, dislikes: p.dislikes ?? 0 })
          return (
          <li key={p.id} className="group relative min-w-0 overflow-hidden rounded-2xl border border-mist/70 bg-white shadow-[0_8px_24px_rgba(14,59,67,.055)] transition-shadow duration-200 hover:shadow-[0_14px_34px_rgba(14,59,67,.12)]">
            <ImageGallery images={images} alt={`${p.name} service`} className="aspect-[4/3]">
              <div className="grid h-full w-full place-items-center bg-gradient-to-br from-lake/[0.04] to-leaf/[0.08] text-lake/55">
                    {p.kind === 'Truck' || p.kind === 'Moving service'
                      ? <Truck className="h-6 w-6 sm:h-8 sm:w-8" />
                      : p.kind === 'Event host' || p.kind === 'Caterer' || p.kind === 'Event equipment & decor'
                        ? <PartyPopper className="h-6 w-6 sm:h-8 sm:w-8" />
                        : <Wrench className="h-6 w-6 sm:h-8 sm:w-8" />}
              </div>
            </ImageGallery>
            <div className="pointer-events-none absolute inset-x-0 top-0">
              <span className="absolute left-1.5 top-1.5 max-w-[calc(100%-12px)] truncate rounded-full bg-white/90 px-1.5 py-0.5 text-[9px] font-semibold text-lake sm:left-2 sm:top-2 sm:px-2 sm:text-[10px]">
                {p.kind}
              </span>
            </div>
            <div className="p-2.5 sm:p-4">
              <p className="truncate font-display text-xs font-bold text-lake sm:text-lg">{p.name}</p>
              <p className="mt-1 truncate text-[10px] font-medium text-ink/60 sm:text-xs">{p.area}</p>
              <p className="mt-2 line-clamp-2 min-h-8 text-[10px] leading-4 text-ink/55 sm:min-h-10 sm:text-xs sm:leading-5">{p.detail}</p>
              {showroomAvailable && p.status === 'approved' && <div className="mt-2 flex min-w-0 flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-[10px] font-medium text-ink/60 sm:text-xs">
                  <Star size={12} className="fill-amber-400 text-amber-500" />
                  {p.ratingCount ? `${p.avgRating?.toFixed(1)} · ${p.ratingCount}` : 'New provider'}
                </span>
              </div>}
              {p.status === 'pending' && <p className="mt-2 text-[11px] font-semibold text-amber-700">Awaiting review</p>}
              {reactionsAvailable && p.status !== 'pending' && <div className="mt-2 sm:mt-3">
                <ReactionControls compact targetLabel="service" likes={counts.likes} dislikes={counts.dislikes}
                  reaction={reactions.reactions[p.id]} pending={!!reactions.pending[p.id]}
                  onReact={reaction => handleReaction(p, reaction)} />
              </div>}
              <div className="mt-3 grid grid-cols-2 gap-1 sm:mt-4 sm:gap-2">
                <MessageContactButton recipientId={p.ownerId} contextType="provider" contextId={p.id}
                  label="Message" onUnavailable={inviteProvider}
                  className="flex items-center justify-center gap-1 rounded-xl bg-sun py-2 text-[10px] font-semibold text-lake transition hover:bg-amber-300 sm:gap-1.5 sm:py-2.5 sm:text-xs" />
                <button type="button" onClick={() => p.ownerId
                  ? void startCall(p.ownerId, p.name)
                  : inviteProvider()}
                  aria-label={`Call ${p.name} in Rx`}
                  className="flex items-center justify-center gap-1 rounded-xl bg-lake py-2 text-[10px] font-semibold text-white transition hover:bg-lake-soft sm:gap-1.5 sm:py-2.5 sm:text-xs">
                  <PhoneCall size={12} />Call
                </button>
              </div>
            </div>
          </li>
          )
        })}
      </ul>
      )}

      <div id="service-form-section" ref={addSection} className={`scroll-mt-20 sm:scroll-mt-24 ${addOpen ? 'mt-7 border-t border-mist pt-5 sm:mt-9 sm:pt-7' : 'hidden'}`}>
        {addOpen && <>
          <div className="mb-2 flex items-center justify-between sm:mb-3">
            <div><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-leaf">Join the directory</p><h2 className="mt-1 font-display text-xl font-bold text-lake">Add a service</h2></div>
            <button type="button" onClick={() => setAddOpen(false)} className="rounded-xl bg-mist/70 px-3 py-2 text-xs font-semibold text-ink/65 transition hover:bg-mist">Close</button>
          </div>
          {supabase && !session ? (
            <div className="rounded-xl border border-mist bg-white p-3 text-xs text-ink/65 sm:text-sm">
              Sign in as a service provider to publish your listing.
              <Link to="/business" className="ml-1 font-semibold text-lake underline">Sign in</Link>
            </div>
          ) : !canPublishService ? (
            <div className="rounded-xl border border-mist bg-white p-3 text-xs text-ink/65 sm:text-sm">
              Your account cannot publish service listings. Contact Rx management if you need access.
            </div>
          ) : (
            <form onSubmit={add} className="rx-form-stack grid grid-cols-1 gap-3 rounded-2xl border border-mist/80 bg-white p-4 shadow-[0_8px_24px_rgba(14,59,67,.055)] sm:grid-cols-2 sm:p-6">
            <select className={input} value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}>
              {serviceKindGroups.map(group => <optgroup key={group.label} label={group.label}>
                {group.kinds.map(kind => <option key={kind}>{kind}</option>)}
              </optgroup>)}
              {existingServiceKinds.length > 0 && <optgroup label="Other listed service types">
                {existingServiceKinds.map(kind => <option key={kind}>{kind}</option>)}
              </optgroup>}
              <option value="Other">Other service</option>
            </select>
            {f.kind === 'Other' && <input className={input} required placeholder="Enter service type" value={otherKind} onChange={e => setOtherKind(e.target.value)} />}
            <input className={input} required placeholder="Business name" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
            <input className={input} required type="tel" placeholder="Phone" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} />
            <input className={input} required placeholder="Town or district" value={f.area} onChange={e => setF({ ...f, area: e.target.value })} />
            <input className={`${input} col-span-full`} required placeholder="What you offer" value={f.detail} onChange={e => setF({ ...f, detail: e.target.value })} />
            <div className="col-span-full">
              <label htmlFor="service-photos" className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-dashed border-lake/30 bg-white px-3 py-2.5 text-xs font-medium text-lake hover:bg-lake/5">
                <span className="flex min-w-0 items-center gap-2"><ImagePlus size={16} className="shrink-0" /><span className="truncate">{photos.length ? 'Add more photos' : 'Add service photos'}</span></span>
                <span className="shrink-0 rounded-full bg-mist px-2 py-0.5">{photos.length}/{MAX_LISTING_IMAGES}</span>
                <input ref={fileInput} id="service-photos" className="sr-only" type="file" accept="image/*" multiple disabled={busy} onChange={selectImages} />
              </label>
              <p className="mt-1.5 text-[10px] text-ink/50">Up to {MAX_LISTING_IMAGES} images, 10 MB each. The first is the cover photo.</p>
              {photos.length > 0 && <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
                {photos.map((photo, index) => (
                  <div key={`${photo.file.name}-${photo.file.lastModified}`} className="relative aspect-square overflow-hidden rounded-lg bg-mist">
                    <img src={photo.preview} alt={`Service photo ${index + 1}`} className="h-full w-full object-cover" />
                    <button type="button" disabled={busy} onClick={() => removePhoto(index)}
                      aria-label={`Remove photo ${index + 1}`} className="absolute right-1 top-1 rounded-full bg-white/90 p-1 text-ink shadow">
                      <X size={14} />
                    </button>
                    {index === 0 && <span className="absolute bottom-1 left-1 rounded bg-lake/90 px-1.5 py-0.5 text-[9px] font-semibold text-white">Cover</span>}
                  </div>
                ))}
              </div>}
            </div>
            <button disabled={busy} className="col-span-full mt-1 rounded-xl bg-lake py-3 text-sm font-semibold text-white transition hover:bg-lake-soft disabled:opacity-60">
              {busy ? 'Saving…' : 'Add service'}
            </button>
            </form>
          )}
        </>}
      </div>
      </PageShell>
  )
}
