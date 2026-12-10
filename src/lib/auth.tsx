import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { toast } from 'sonner'
import { supabase } from './supabase'
import { defaultRoleFeatures } from './roleFeatures'

export type Profile = { id: string; full_name: string | null; phone: string | null; wallet_address: string; referral_code: string; district: string | null; role: string; status: string; credits: number }
type Ctx = { session: Session | null; profile: Profile | null; features: string[]; loading: boolean; signOut: () => Promise<void>; updateDistrict: (district: string) => Promise<void> }
const AuthCtx = createContext<Ctx>({
  session: null, profile: null, features: [], loading: false,
  signOut: async () => {},
  updateDistrict: async () => { throw new Error('Sign in to update your district.') },
})
export const useAuth = () => useContext(AuthCtx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [features, setFeatures] = useState<string[]>([])
  const [loading, setLoading] = useState(!!supabase)

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); if (!data.session) setLoading(false) })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s)
      if (!s) { setProfile(null); setFeatures([]); setLoading(false) }
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!supabase || !session) return
    let active = true
    setLoading(true)
    const loadAccount = async () => {
      const client = supabase
      const [profileResult, featureResult] = await Promise.all([
        client.from('profiles').select('id,full_name,phone,wallet_address,referral_code,district,role,status,credits').eq('id', session.user.id).single(),
        client.rpc('my_enabled_features'),
      ])
      if (!active) return
      if (profileResult.error) {
        toast.error(`Could not load account profile: ${profileResult.error.message}`)
        setProfile(null)
        setFeatures([])
      } else {
        const account = profileResult.data as Profile
        setProfile(account)
        if (featureResult.error) {
          toast.error(`Could not load role permissions; using standard access: ${featureResult.error.message}`)
          setFeatures(defaultRoleFeatures(account.role))
        } else {
          setFeatures(Array.isArray(featureResult.data) ? featureResult.data as string[] : [])
        }
      }
      setLoading(false)
    }
    void loadAccount().catch(error => {
      if (!active) return
      toast.error(`Could not load account access: ${error instanceof Error ? error.message : String(error)}`)
      setProfile(null)
      setFeatures([])
      setLoading(false)
    })
    return () => { active = false }
  }, [session])

  const updateDistrict = async (district: string) => {
    const client = supabase
    if (!client || !session) throw new Error('Sign in to update your district.')
    const normalized = district.trim()
    if (!normalized || normalized.length > 100) throw new Error('Enter a district or locality up to 100 characters.')
    const { error } = await client.from('profiles').update({ district: normalized }).eq('id', session.user.id)
    if (error) throw new Error(error.message)
    setProfile(current => current ? { ...current, district: normalized } : current)
  }

  return <AuthCtx.Provider value={{ session, profile, features, loading, updateDistrict, signOut: async () => { await supabase?.auth.signOut() } }}>{children}</AuthCtx.Provider>
}
