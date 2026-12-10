import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { supabase } from './supabase'
import { useAuth } from './auth'
import { useStore } from './useStore'
import { defaultRoleFeatures, APP_FEATURES, APP_ROLES, type AppFeature, type AppRole } from './roleFeatures'
import { setStatus, type Settings } from './wallet'
import { settingsFromRows } from './useWallet'

export type AdminUser = {
  id: string
  name: string
  phone: string | null
  status: string
  role: string
  credits: number
}
export type RoleFeaturePermission = { role_name: AppRole; feature: AppFeature; enabled: boolean }
export type WorkspaceMember = {
  workspace_id: number
  owner_id: string
  owner_name: string | null
  member_id: string | null
  member_name: string | null
  label: string | null
  role_name: string
  permissions: string[]
  invite_code: string
  status: string
}
export type AdminFlag = { id: number; user_id: string; reason: string | null; status: string; admin_note: string | null; created_at: string }
export type AdminAppeal = { id: number; user_id: string | null; flag_id: number | null; message: string | null; status: string; admin_note: string | null }
export type AdminCashout = { id: number; user_id: string; credits: number; currency: string; amount: number; status: string; created_at: string }

const must = (error: { message: string } | null) => { if (error) throw new Error(error.message) }
const initialRoleFeatures = (): RoleFeaturePermission[] => APP_ROLES.flatMap(role =>
  APP_FEATURES.map(feature => ({
    role_name: role.key,
    feature: feature.key,
    enabled: defaultRoleFeatures(role.key).includes(feature.key),
  })),
)

export function useAdmin() {
  const { session, profile } = useAuth()
  const { state, update } = useStore()
  const [settings, setSettings] = useState<Settings>(state.settings)
  const [users, setUsers] = useState<AdminUser[]>([])
  const [notices, setNotices] = useState<string[]>(state.notices.map(notice => notice.text))
  const [roleFeatures, setRoleFeatures] = useState<RoleFeaturePermission[]>(initialRoleFeatures)
  const [workspaces, setWorkspaces] = useState<WorkspaceMember[]>([])
  const [flags, setFlags] = useState<AdminFlag[]>([])
  const [appeals, setAppeals] = useState<AdminAppeal[]>([])
  const [cashouts, setCashouts] = useState<AdminCashout[]>([])
  const [loading, setLoading] = useState(!!supabase && !!session)
  const [loadError, setLoadError] = useState<string | null>(null)
  const live = !!supabase && !!session
  const isAdmin = profile?.role === 'admin'

  const load = useCallback(async () => {
    if (!supabase || !session) return
    setLoading(true)
    try {
      const [settingsResult, usersResult, noticesResult, featuresResult, workspacesResult, flagsResult, appealsResult, cashoutsResult] = await Promise.all([
        supabase.from('app_settings').select('key,value'),
        supabase.from('profiles').select('id,full_name,phone,status,role,credits').order('created_at', { ascending: false }),
        supabase.from('notices').select('text').order('created_at', { ascending: false }).limit(10),
        supabase.rpc('admin_role_feature_matrix'),
        supabase.rpc('admin_workspace_members'),
        supabase.from('flags').select('id,user_id,reason,status,admin_note,created_at').order('created_at', { ascending: false }).limit(100),
        supabase.from('appeals').select('id,user_id,flag_id,message,status,admin_note').order('id', { ascending: false }).limit(100),
        supabase.from('cashouts').select('id,user_id,credits,currency,amount,status,created_at').order('created_at', { ascending: false }).limit(100),
      ])
      must(settingsResult.error)
      must(usersResult.error)
      must(noticesResult.error)
      must(featuresResult.error)
      must(workspacesResult.error)
      must(flagsResult.error)
      must(appealsResult.error)
      must(cashoutsResult.error)

      setSettings(settingsFromRows(settingsResult.data ?? []))
      setUsers((usersResult.data ?? []).map(user => ({
        id: user.id,
        name: user.full_name ?? 'Rx member',
        phone: user.phone,
        status: user.status,
        role: user.role,
        credits: Number(user.credits),
      })))
      setNotices((noticesResult.data ?? []).map(notice => notice.text))
      setRoleFeatures(featuresResult.data as RoleFeaturePermission[])
      setWorkspaces(workspacesResult.data as WorkspaceMember[])
      setFlags(flagsResult.data as AdminFlag[])
      setAppeals(appealsResult.data as AdminAppeal[])
      setCashouts((cashoutsResult.data ?? []).map(cashout => ({
        ...cashout,
        credits: Number(cashout.credits),
        amount: Number(cashout.amount),
      })) as AdminCashout[])
      setLoadError(null)
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : String(error))
      throw error
    } finally {
      setLoading(false)
    }
  }, [session])

  useEffect(() => {
    load().catch(error => {
      const message = error instanceof Error ? error.message : String(error)
      setLoadError(message)
      setLoading(false)
      toast.error(`Could not load admin workspace: ${message}`)
    })
  }, [load])

  const runRpc = async (name: string, args: Record<string, unknown>) => {
    if (!supabase || !session) throw new Error('Sign in to manage the admin workspace.')
    const { error } = await supabase.rpc(name, args)
    must(error)
    await load()
  }

  const save = async (next: Settings) => {
    if (supabase && session) {
      const rows = [
        { key: 'credit_price_ugx', value: next.creditPriceUGX },
        { key: 'cashout_fee_pct', value: next.cashoutFeePct },
        { key: 'transfer_fee_credits', value: next.transferFeeCredits },
        { key: 'rates', value: next.rates },
        { key: 'broker_approval', value: next.brokerApproval },
        { key: 'message_fees', value: next.messageFees },
      ]
      const { error } = await supabase.from('app_settings').upsert(rows)
      must(error)
      await load()
      return
    }
    update(current => ({ ...current, settings: next }))
    setSettings(next)
  }

  const setUserStatus = async (userId: string, status: 'active' | 'suspended' | 'flagged' | 'pending') => {
    if (supabase && session) return runRpc('admin_set_user_status', { p_user_id: userId, p_status: status })
    update(current => setStatus(current, userId, status === 'pending' ? 'flagged' : status))
  }

  const setUserRole = async (userId: string, role: AppRole) =>
    runRpc('admin_set_user_role', { p_user_id: userId, p_role: role })

  const setRoleFeatureAccess = async (role: AppRole, enabledFeatures: AppFeature[]) => {
    const permissions = Object.fromEntries(APP_FEATURES.map(feature => [feature.key, enabledFeatures.includes(feature.key)]))
    await runRpc('admin_set_role_features', { p_role: role, p_permissions: permissions })
  }

  const adjustCredits = async (userId: string, delta: number, reason: string) =>
    runRpc('admin_adjust_credits', { p_user_id: userId, p_delta: delta, p_reason: reason })

  const updateWorkspaceMember = async (workspaceId: number, roleName: string, permissions: string[], status: string) =>
    runRpc('admin_update_workspace_member', {
      p_workspace_id: workspaceId,
      p_role_name: roleName,
      p_permissions: permissions,
      p_status: status,
    })

  const resolveFlag = async (flagId: number, status: string, note: string) =>
    runRpc('admin_resolve_flag', { p_flag_id: flagId, p_status: status, p_note: note })

  const reviewAppeal = async (appealId: number, decision: 'approved' | 'rejected', note: string) =>
    runRpc('admin_review_appeal', { p_appeal_id: appealId, p_decision: decision, p_note: note })

  const reviewCashout = async (cashoutId: number, decision: 'paid' | 'rejected') =>
    runRpc('admin_review_cashout', { p_cashout_id: cashoutId, p_decision: decision })

  const broadcast = async (text: string) => {
    if (supabase && session) {
      const { error } = await supabase.from('notices').insert({ text: text.trim(), created_by: session.user.id })
      must(error)
      await load()
      return
    }
    const notice = { at: new Date().toISOString(), text: text.trim() }
    update(current => ({ ...current, notices: [notice, ...current.notices] }))
    setNotices(current => [notice.text, ...current])
  }

  return {
    settings, users: live ? users : state.users.map(user => ({
      id: user.id,
      name: user.name,
      phone: user.phone,
      status: user.status,
      role: 'tenant',
      credits: user.balance,
    })),
    notices, roleFeatures, workspaces, flags, appeals, cashouts, loading, loadError, live, isAdmin,
    currentUserId: session?.user.id,
    save, setUserStatus, setUserRole, setRoleFeatureAccess, adjustCredits, updateWorkspaceMember,
    resolveFlag, reviewAppeal, reviewCashout, broadcast, reload: load,
  }
}
