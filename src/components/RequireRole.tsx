import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'

// Without Supabase keys the app runs in demo mode and the guard is open. With keys, only listed roles pass.
export default function RequireRole({ roles, children }: { roles: string[]; children: ReactNode }) {
  const { profile, loading } = useAuth()
  if (!supabase) return <>{children}</>
  if (loading) return <p className="p-8 text-ink/60">Checking your access…</p>
  if (!profile) return <p className="p-8">Sign in first. <Link to="/business" className="underline">Go to sign in</Link></p>
  if (!roles.includes(profile.role)) return <p className="p-8">Your account does not have access to this screen.</p>
  return <>{children}</>
}
