import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Crosshair, ImagePlus, Trash2, X } from 'lucide-react'
import { useTable, type Row } from '../lib/useTable'
import { useAuth } from '../lib/auth'
import { ugx } from '../lib/data'
import { blobToDataUrl, compressImage, MAX_LISTING_IMAGES, mergeImages, uploadImages, type SelectedImage } from '../lib/images'
import { EmptyState, PageHeading, PageShell, SurfaceCard } from '../components/PageChrome'

type L = Row & { title: string; category: string; mode: string; price: number; period: string | null; district: string; area: string; landmark: string
  phone: string; beds: number | null; baths: number | null; amenities: string[]; blurb: string; photo_url: string | null; photo_urls?: string[]; lat: number | null; lng: number | null; status: string; owner?: string | null }
const cats = ['House', 'Apartment', 'Land', 'Commercial', 'Hostel', 'Other']
const amen = ['Water', 'Power', 'Security', 'Parking']
const emptyForm = { title: '', category: 'House', custom: '', mode: 'Rent', price: '', period: 'month', district: '', area: '', landmark: '', phone: '', beds: '', baths: '', blurb: '' }
const input = 'w-full min-w-0 rounded-xl border border-mist bg-white px-3.5 py-3 text-sm outline-none transition focus:border-lake/50 focus:ring-4 focus:ring-lake/[0.05]'

export default function Post() {
  const { session } = useAuth()
  const ls = useTable<L>('listings')
  const mine = ls.rows.filter(l => !ls.live || l.owner === session?.user.id)
  const [f, setF] = useState(emptyForm)
  const [am, setAm] = useState<string[]>([])
  const [photos, setPhotos] = useState<SelectedImage[]>([])
  const photosRef = useRef<SelectedImage[]>([])
  const photoInput = useRef<HTMLInputElement>(null)
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null); const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value })

  useEffect(() => () => photosRef.current.forEach(photo => URL.revokeObjectURL(photo.preview)), [])

  const selectPhotos = (e: React.ChangeEvent<HTMLInputElement>) => {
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

  const locate = () => navigator.geolocation
    ? navigator.geolocation.getCurrentPosition(p => { setPin({ lat: p.coords.latitude, lng: p.coords.longitude }); toast.success('Location pinned') }, () => toast.error('Allow location access to pin the property'))
    : toast.error('This device cannot share its location')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true)
    try {
      const photoUrls = ls.live
        ? await uploadImages(photos.map(photo => photo.file), 'listing-photos', session!.user.id)
        : await Promise.all(photos.map(async photo => blobToDataUrl(await compressImage(photo.file))))
      await ls.add({ title: f.title, category: f.category === 'Other' ? f.custom || 'Other' : f.category, mode: f.mode, price: Number(f.price), period: f.mode === 'Rent' ? f.period : null,
        district: f.district, area: f.area, landmark: f.landmark, phone: f.phone.replace(/\D/g, '').replace(/^0/, '256'), beds: f.beds ? Number(f.beds) : null,
        baths: f.baths ? Number(f.baths) : null, amenities: am, blurb: f.blurb, photo_url: photoUrls[0] ?? null, photo_urls: photoUrls,
        lat: pin?.lat ?? null, lng: pin?.lng ?? null, status: 'pending' })
      toast.success('Submitted for review. It will appear on Homes after approval.')
      photos.forEach(photo => URL.revokeObjectURL(photo.preview))
      photosRef.current = []
      setF(emptyForm); setAm([]); setPhotos([]); setPin(null)
      if (photoInput.current) photoInput.current.value = ''
    } catch (err) { toast.error((err as Error).message) } finally { setBusy(false) }
  }

  return (
    <PageShell className="!max-w-4xl">
      <PageHeading eyebrow="Share a property" title="Post a listing"
        description="Introduce your place to people looking for a home. Rx reviews every submission before it appears on Homes." />
      <SurfaceCard className="p-4 sm:p-6">
      <form onSubmit={submit} className="rx-form-stack grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
        <input className={input + ' form-full'} required placeholder="Title, e.g. 2-bedroom flat in Ntinda" value={f.title} onChange={set('title')} />
        <select className={input} value={f.category} onChange={set('category')}>{cats.map(c => <option key={c}>{c}</option>)}</select>
        {f.category === 'Other' && <input className={input} required placeholder="Type your property category" value={f.custom} onChange={set('custom')} />}
        <select className={input} value={f.mode} onChange={set('mode')}><option>Rent</option><option>Sale</option></select>
        <input className={input} required inputMode="numeric" placeholder="Price (UGX)" value={f.price} onChange={set('price')} />
        {f.mode === 'Rent' && <select className={input} value={f.period} onChange={set('period')}><option value="month">per month</option><option value="semester">per semester</option><option value="year">per year</option><option value="day">per day</option></select>}
        <input className={input} required placeholder="District or town" value={f.district} onChange={set('district')} />
        <input className={input} required placeholder="Area, parish or village" value={f.area} onChange={set('area')} />
        <input className={input} required type="tel" placeholder="Contact phone" value={f.phone} onChange={set('phone')} />
        <details className="form-full rounded-xl border border-mist px-3 py-2">
          <summary className="cursor-pointer rounded-lg py-1 text-sm font-semibold text-lake">Add optional details</summary>
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <input className={input} placeholder="Landmark" value={f.landmark} onChange={set('landmark')} />
            <input className={input} inputMode="numeric" placeholder="Bedrooms" value={f.beds} onChange={set('beds')} />
            <input className={input} inputMode="numeric" placeholder="Bathrooms" value={f.baths} onChange={set('baths')} />
            <div className="col-span-2 flex flex-wrap gap-2">{amen.map(a => <button type="button" key={a} onClick={() => setAm(am.includes(a) ? am.filter(x => x !== a) : [...am, a])} className={`rounded-full px-3 py-1.5 text-sm ${am.includes(a) ? 'bg-lake text-white' : 'bg-paper ring-1 ring-mist'}`}>{a}</button>)}</div>
            <textarea className={input + ' col-span-2'} rows={3} placeholder="Description" value={f.blurb} onChange={set('blurb')} />
            <button type="button" onClick={locate} className="col-span-2 flex items-center justify-center gap-2 rounded-xl bg-paper py-2.5 text-sm font-medium"><Crosshair size={16} />{pin ? 'Location pinned' : 'Pin location'}</button>
          </div>
        </details>
        <div className="form-full min-w-0">
          <label htmlFor="listing-photos" className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-dashed border-lake/30 bg-white px-3 py-3 text-sm font-medium text-lake hover:bg-lake/5">
            <span className="flex min-w-0 items-center gap-2"><ImagePlus size={17} className="shrink-0" /><span className="truncate">{photos.length ? 'Add more photos' : 'Add property photos'}</span></span>
            <span className="shrink-0 rounded-full bg-mist px-2 py-0.5 text-xs">{photos.length}/{MAX_LISTING_IMAGES}</span>
            <input ref={photoInput} id="listing-photos" className="sr-only" type="file" accept="image/*" multiple disabled={busy} onChange={selectPhotos} />
          </label>
          <p className="mt-1.5 text-xs text-ink/50">Up to {MAX_LISTING_IMAGES} images, 10 MB each. The first photo is the cover.</p>
          {photos.length > 0 && <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
            {photos.map((photo, index) => (
              <div key={`${photo.file.name}-${photo.file.lastModified}`} className="relative aspect-square overflow-hidden rounded-lg bg-mist">
                <img src={photo.preview} alt={`Listing photo ${index + 1}`} className="h-full w-full object-cover" />
                <button type="button" disabled={busy} onClick={() => removePhoto(index)}
                  aria-label={`Remove photo ${index + 1}`} className="absolute right-1 top-1 rounded-full bg-white/90 p-1 text-ink shadow">
                  <X size={14} />
                </button>
                {index === 0 && <span className="absolute bottom-1 left-1 rounded bg-lake/90 px-1.5 py-0.5 text-[9px] font-semibold text-white">Cover</span>}
              </div>
            ))}
          </div>}
        </div>
        <button disabled={busy} className="form-full rounded-xl bg-lake py-3 font-semibold text-white disabled:opacity-60">{busy ? 'Uploading…' : 'Submit for review'}</button>
      </form>
      </SurfaceCard>
      <div className="mb-3 mt-8 flex items-end justify-between gap-3">
        <div><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-leaf">Your properties</p><h2 className="mt-1 font-display text-xl font-bold text-lake">My listings</h2></div>
        <span className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-ink/55 ring-1 ring-mist">{mine.length}</span>
      </div>
      {mine.length === 0 ? <SurfaceCard><EmptyState icon={<ImagePlus size={22} />} title="No listings yet"
        description="Your submitted properties will appear here with their review status." /></SurfaceCard> : null}
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{mine.map(l => (
        <li key={l.id} className="flex min-w-0 items-start justify-between gap-3 rounded-2xl border border-mist/80 bg-white p-4 text-sm shadow-sm transition hover:shadow-md">
          <span className="min-w-0">
            <strong className="line-clamp-2 break-words font-semibold text-lake">{l.title}</strong>
            <span className="mt-1.5 block text-xs text-ink/55">{ugx(Number(l.price))}</span>
            <span className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold capitalize ${l.status === 'approved' ? 'bg-leaf/10 text-leaf' : 'bg-sun/20 text-amber-800'}`}>{l.status}</span>
          </span>
          <button aria-label="Delete listing" onClick={() => ls.remove(l.id).catch(e => toast.error(e.message))}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-ink/50 transition hover:bg-red-50 hover:text-red-600"><Trash2 size={15} /></button>
        </li>))}</ul>
    </PageShell>
  )
}
