import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { supabase } from './supabase'

export type Reaction = 'like' | 'dislike'
export type ReactionCounts = { likes: number; dislikes: number }
type ReactionTarget = 'listing' | 'provider'
type ReactionState = { scope: string | null; values: Record<string, Reaction> }
type CountState = { scope: string | null; values: Record<string, ReactionCounts> }

const localKey = (target: ReactionTarget) => `rx-${target}-reactions`

function readLocalReactions(target: ReactionTarget): Record<string, Reaction> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(localKey(target)) || '{}')
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('Invalid reaction data')
    return Object.fromEntries(Object.entries(saved).filter((entry): entry is [string, Reaction] =>
      entry[1] === 'like' || entry[1] === 'dislike'
    ))
  } catch {
    toast.error('Could not read saved reactions.')
    return {}
  }
}

export function useReactions(target: ReactionTarget, ids: string[], userId: string | null) {
  const idsKey = ids.join('\u0000')
  const scope = supabase ? (userId ? `user:${userId}` : 'guest') : 'local'
  const [reactionState, setReactionState] = useState<ReactionState>(() =>
    supabase ? { scope: null, values: {} } : { scope: 'local', values: readLocalReactions(target) }
  )
  const [countState, setCountState] = useState<CountState>({ scope: null, values: {} })
  const [pendingState, setPendingState] = useState<Record<string, boolean>>({})
  const requestVersion = useRef(0)
  const reactions = reactionState.scope === scope ? reactionState.values : {}

  useEffect(() => {
    if (!supabase || !userId || !idsKey) return
    const client = supabase
    const request = ++requestVersion.current
    let active = true
    const targetIds = idsKey.split('\u0000').map(Number).filter(Number.isSafeInteger)

    const load = async () => {
      try {
        const values: Record<string, Reaction> = {}
        if (target === 'listing') {
          const [likesResult, dislikesResult] = await Promise.all([
            client.from('listing_likes').select('listing_id').eq('user_id', userId).in('listing_id', targetIds),
            client.from('listing_dislikes').select('listing_id').eq('user_id', userId).in('listing_id', targetIds),
          ])
          if (likesResult.error) throw new Error(likesResult.error.message)
          if (dislikesResult.error) throw new Error(dislikesResult.error.message)
          for (const row of likesResult.data ?? []) values[String(row.listing_id)] = 'like'
          for (const row of dislikesResult.data ?? []) values[String(row.listing_id)] = 'dislike'
        } else {
          const [likesResult, dislikesResult] = await Promise.all([
            client.from('provider_likes').select('provider_id').eq('user_id', userId).in('provider_id', targetIds),
            client.from('provider_dislikes').select('provider_id').eq('user_id', userId).in('provider_id', targetIds),
          ])
          if (likesResult.error) throw new Error(likesResult.error.message)
          if (dislikesResult.error) throw new Error(dislikesResult.error.message)
          for (const row of likesResult.data ?? []) values[String(row.provider_id)] = 'like'
          for (const row of dislikesResult.data ?? []) values[String(row.provider_id)] = 'dislike'
        }
        if (!active || requestVersion.current !== request) return
        setReactionState({ scope, values })
      } catch (error) {
        if (active && requestVersion.current === request) {
          toast.error(`Could not load your reactions: ${error instanceof Error ? error.message : String(error)}`)
        }
      }
    }

    void load()
    return () => { active = false }
  }, [idsKey, scope, target, userId])

  const countFor = (id: string, base: ReactionCounts): ReactionCounts => {
    const saved = countState.scope === scope ? countState.values[id] : undefined
    if (saved) return saved
    if (scope !== 'local') return base
    const localReaction = reactions[id]
    return {
      likes: base.likes + (localReaction === 'like' ? 1 : 0),
      dislikes: base.dislikes + (localReaction === 'dislike' ? 1 : 0),
    }
  }

  const toggle = async (id: string, requested: Reaction, base: ReactionCounts) => {
    if (pendingState[id]) return
    const currentReactions = reactionState.scope === scope ? reactionState.values : {}
    const next = currentReactions[id] === requested ? null : requested
    setPendingState(current => ({ ...current, [id]: true }))
    requestVersion.current += 1
    try {
      let updatedCounts: ReactionCounts
      let nextReaction: Reaction | null = next

      if (supabase) {
        if (!userId) throw new Error('Sign in to react to a listing or service.')
        const idColumn = target === 'listing' ? 'p_listing_id' : 'p_provider_id'
        const functionName = target === 'listing' ? 'set_listing_reaction' : 'set_provider_reaction'
        const { data, error } = await supabase.rpc(functionName, {
          [idColumn]: Number(id),
          p_reaction: next ?? 'none',
        })
        if (error) throw new Error(error.message)
        const result = Array.isArray(data) ? data[0] : data
        if (!result || typeof result !== 'object') throw new Error('The reaction update returned no counts.')
        const row = result as { likes?: number; dislikes?: number; reaction?: Reaction | null }
        updatedCounts = { likes: Number(row.likes ?? 0), dislikes: Number(row.dislikes ?? 0) }
        nextReaction = row.reaction === 'like' || row.reaction === 'dislike' ? row.reaction : null
      } else {
        const currentCounts = countFor(id, base)
        updatedCounts = {
          likes: currentCounts.likes - (currentReactions[id] === 'like' ? 1 : 0) + (next === 'like' ? 1 : 0),
          dislikes: currentCounts.dislikes - (currentReactions[id] === 'dislike' ? 1 : 0) + (next === 'dislike' ? 1 : 0),
        }
        const values = { ...currentReactions }
        if (next) values[id] = next
        else delete values[id]
        localStorage.setItem(localKey(target), JSON.stringify(values))
      }

      const values = { ...currentReactions }
      if (nextReaction) values[id] = nextReaction
      else delete values[id]
      setReactionState({ scope, values })
      setCountState(current => ({
        scope,
        values: { ...(current.scope === scope ? current.values : {}), [id]: updatedCounts },
      }))
    } catch (error) {
      toast.error(`Could not update reaction: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setPendingState(current => ({ ...current, [id]: false }))
    }
  }

  return {
    reactions,
    countFor,
    pending: pendingState,
    toggle,
  }
}
