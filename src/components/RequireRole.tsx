import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'

// Without Supabase keys the app runs in demo mode and the guard is open. With keys, only listed roles pass.
export default function RequireRole({ roles, feature, children }: { roles: string[]; feature?: string; children: ReactNode }) {
  const { profile, features, loading } = useAuth()
  if (!supabase) return <>{children}</>
  if (loading) return <p className="p-8 text-ink/60">Checking your access…</p>
  if (!profile) return <p className="p-8">Sign in first. <Link to="/business" className="underline">Go to sign in</Link></p>
  if (profile.status !== 'active') return <p className="p-8">Your account is {profile.status}. Contact Rx management for help.</p>
  if (profile.role === 'admin' || profile.role === 'manager') return <>{children}</>
  if (feature) {
    if (!features.includes(feature)) return <p className="p-8">Your account does not have access to this screen.</p>
  } else if (!roles.includes(profile.role)) {
    return <p className="p-8">Your account does not have access to this screen.</p>
  }
  return <>{children}</>
}
