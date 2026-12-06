import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { listings as sample, type Listing } from './data'

type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
const toListing = (r: Row): Listing => ({
  id: String(r.id), title: r.title, type: r.category, mode: r.mode, price: Number(r.price), period: r.period ?? undefined,
  beds: r.beds ?? undefined, baths: r.baths ?? undefined, district: r.district ?? '', area: r.area ?? '', landmark: r.landmark ?? '',
  lat: r.lat ?? 0.35, lng: r.lng ?? 32.58, verified: !!r.verified, phone: r.phone ?? '', amenities: r.amenities ?? [],
  blurb: r.blurb ?? '', hue: (Number(r.id) * 47) % 360,
})

// Live listings from Supabase when configured. Falls back to sample data so the app never shows a blank screen.
export function useListings() {
  const [items, setItems] = useState<Listing[]>(sample)
  const [loading, setLoading] = useState(!!supabase)
  useEffect(() => {
    if (!supabase) return
    supabase.from('listings').select('*').eq('status', 'approved').order('created_at', { ascending: false })
      .then(({ data, error }) => { if (!error && data && data.length) setItems(data.map(toListing)); setLoading(false) })
  }, [])
  return { items, loading }
}
