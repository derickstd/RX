import { supabase } from './supabase'

export type MessageContext = 'listing' | 'provider' | 'tenancy' | 'workspace'

export async function startConversation(recipientId: string, contextType: MessageContext, contextId: string): Promise<string> {
  if (!supabase) throw new Error('In-app messaging requires a connected account.')
  const { data, error } = await supabase.rpc('start_conversation', {
    p_recipient_id: recipientId,
    p_context_type: contextType,
    p_context_id: contextId,
  })
  if (error) throw new Error(error.message)
  if (typeof data !== 'string') throw new Error('Could not open this conversation.')
  return data
}

export async function startShortVideoConversation(videoId: number): Promise<string> {
  if (!supabase) throw new Error('In-app messaging requires a connected account.')
  const { data, error } = await supabase.rpc('start_short_video_conversation', {
    p_video_id: videoId,
  })
  if (error) throw new Error(error.message)
  if (typeof data !== 'string') throw new Error('Could not open this conversation.')
  return data
}
