import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { supabase } from './supabase'
import { useAuth } from './auth'
import { listings as sample, type Listing } from './data'

type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
const toListing = (r: Row): Listing => ({
  id: String(r.id), title: r.title, type: r.category, mode: r.mode, price: Number(r.price), period: r.period ?? undefined, status: r.status,
  views: Number(r.views ?? 0), likes: Number(r.likes ?? 0), dislikes: Number(r.dislikes ?? 0),
  beds: r.beds ?? undefined, baths: r.baths ?? undefined, district: r.district ?? '', area: r.area ?? '', landmark: r.landmark ?? '',
  lat: r.lat ?? 0.35, lng: r.lng ?? 32.58, verified: !!r.verified, phone: r.phone ?? '', amenities: r.amenities ?? [],
  blurb: r.blurb ?? '', ownerId: r.owner ?? undefined, photo: r.photo_urls?.[0] ?? r.photo_url ?? undefined,
  photos: r.photo_urls?.length ? r.photo_urls : r.photo_url ? [r.photo_url] : [],
  hue: (parseInt(String(r.id), 36) * 47) % 360,
})

// Live listings from Supabase when configured. Falls back to sample data so the app never shows a blank screen.
export function useListings() {
  const { session } = useAuth()
  const demo = (): Listing[] => { try { return (JSON.parse(localStorage.getItem('rx-listings') || '[]') as Row[]).filter(r => r.status === 'approved').map(toListing) } catch { return [] } }
  const [items, setItems] = useState<Listing[]>(() => supabase ? sample : [...demo(), ...sample])
  const [loading, setLoading] = useState(!!supabase)
  useEffect(() => {
    const client = supabase
    if (!client) return
    let active = true
    const load = async () => {
      try {
        const listingsQuery = client.from('listings').select('*')
        const visibleListingsQuery = session
          ? listingsQuery.or(`status.eq.approved,owner.eq.${session.user.id}`)
          : listingsQuery.eq('status', 'approved')
        const { data, error } = await visibleListingsQuery.order('created_at', { ascending: false })
        if (!active) return
        if (error) {
          toast.error(`Could not load approved listings: ${error.message}`)
          return
        }
        const visible = data?.filter(row => row.status === 'approved' || (row.status === 'pending' && row.owner === session?.user.id)) ?? []
        if (visible.length) setItems(visible.map(toListing))
      } catch (error) {
        if (active) toast.error(`Could not load approved listings: ${error instanceof Error ? error.message : String(error)}`)
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [session?.user.id])
  return { items, loading }
}
