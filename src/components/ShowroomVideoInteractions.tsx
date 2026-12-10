import { useState, type FormEvent } from 'react'
import { MessageCircle, Send, ThumbsDown, ThumbsUp } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useAuth } from '../lib/auth'
import { startShortVideoConversation } from '../lib/messaging'
import { supabase } from '../lib/supabase'
import type { ShowroomVideo, ShortVideoReaction } from '../lib/videos'

type Comment = {
  id: number
  author: string
  author_name: string
  body: string
  created_at: string
}

export default function ShowroomVideoInteractions({
  video,
  onReactionChange,
  onCommentCountChange,
}: {
  video: ShowroomVideo
  onReactionChange: (reaction: ShortVideoReaction | null, likes: number, dislikes: number) => void
  onCommentCountChange: (count: number) => void
}) {
  const { session, profile } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [comments, setComments] = useState<Comment[]>([])
  const [commentDraft, setCommentDraft] = useState('')
  const [commentsOpen, setCommentsOpen] = useState(false)
  const [commentsLoaded, setCommentsLoaded] = useState(false)
  const [loadingComments, setLoadingComments] = useState(false)
  const [sendingComment, setSendingComment] = useState(false)
  const [reactionPending, setReactionPending] = useState(false)
  const [chatPending, setChatPending] = useState(false)
  const sameDistrict = !!profile?.district?.trim() &&
    profile.district.trim().toLocaleLowerCase() === video.district.trim().toLocaleLowerCase()
  const canInteract = !!session && profile?.status === 'active' && sameDistrict
  const isCreator = !!video.ownerId && session?.user.id === video.ownerId

  const requireSignIn = () => {
    const next = `${location.pathname}${location.search}`
    navigate(`/business?next=${encodeURIComponent(next)}`)
  }

  const toggleReaction = async (choice: ShortVideoReaction) => {
    if (!session) return requireSignIn()
    if (!canInteract) return toast.error('An active account in this reel’s district is required to react.')
    if (!supabase || reactionPending) return
    setReactionPending(true)
    try {
      const { data, error } = await supabase.rpc('set_short_video_reaction', {
        p_video_id: Number(video.id),
        p_reaction: video.reaction === choice ? 'none' : choice,
      })
      if (error) throw new Error(error.message)
      const result = Array.isArray(data) ? data[0] : data
      if (!result || typeof result !== 'object') throw new Error('The reel reaction returned no counts.')
      const counts = result as { likes?: number; dislikes?: number; reaction?: ShortVideoReaction | null }
      const reaction = counts.reaction === 'like' || counts.reaction === 'dislike' ? counts.reaction : null
      onReactionChange(reaction, Number(counts.likes ?? 0), Number(counts.dislikes ?? 0))
    } catch (error) {
      toast.error(`Could not update reel reaction: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setReactionPending(false)
    }
  }

  const loadComments = async () => {
    if (!supabase || commentsLoaded || loadingComments) return
    setLoadingComments(true)
    try {
      const { data, error } = await supabase.from('short_video_comments')
        .select('id,author,author_name,body,created_at')
        .eq('video_id', Number(video.id))
        .order('created_at', { ascending: false })
        .limit(30)
      if (error) throw new Error(error.message)
      setComments((data ?? []) as Comment[])
      setCommentsLoaded(true)
    } catch (error) {
      toast.error(`Could not load reel comments: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setLoadingComments(false)
    }
  }

  const toggleComments = () => {
    const opening = !commentsOpen
    setCommentsOpen(opening)
    if (opening) void loadComments()
  }

  const submitComment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const body = commentDraft.trim()
    if (!body) return
    if (!session) return requireSignIn()
    if (!canInteract) return toast.error('An active account in this reel’s district is required to comment.')
    if (!supabase || sendingComment) return
    setSendingComment(true)
    try {
      const { data, error } = await supabase.from('short_video_comments').insert({
        video_id: Number(video.id),
        author: session.user.id,
        body,
      }).select('id,author,author_name,body,created_at').single()
      if (error) throw new Error(error.message)
      setComments(current => [data as Comment, ...current])
      setCommentsLoaded(true)
      setCommentDraft('')
      onCommentCountChange(video.comments + 1)
    } catch (error) {
      toast.error(`Could not post your comment: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setSendingComment(false)
    }
  }

  const openChat = async () => {
    if (!session) return requireSignIn()
    if (!canInteract) return toast.error('An active account in this reel’s district is required to chat.')
    if (isCreator) return toast.info('This is your reel.')
    setChatPending(true)
    try {
      const conversationId = await startShortVideoConversation(Number(video.id))
      navigate(`/messages/${conversationId}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error))
    } finally {
      setChatPending(false)
    }
  }

  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-1">
        <button type="button" disabled={reactionPending} aria-pressed={video.reaction === 'like'}
          onClick={() => void toggleReaction('like')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition disabled:opacity-50 ${video.reaction === 'like' ? 'bg-leaf/10 text-leaf' : 'text-ink/60 hover:bg-paper hover:text-leaf'}`}>
          <ThumbsUp size={14} />{video.likes.toLocaleString()}
        </button>
        <button type="button" disabled={reactionPending} aria-pressed={video.reaction === 'dislike'}
          onClick={() => void toggleReaction('dislike')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition disabled:opacity-50 ${video.reaction === 'dislike' ? 'bg-red-50 text-red-700' : 'text-ink/60 hover:bg-paper hover:text-red-700'}`}>
          <ThumbsDown size={14} />{video.dislikes.toLocaleString()}
        </button>
        <button type="button" aria-expanded={commentsOpen} onClick={toggleComments}
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-ink/60 transition hover:bg-paper hover:text-lake">
          <MessageCircle size={14} />{video.comments.toLocaleString()}
        </button>
      </div>
      {isCreator || !video.ownerId
        ? <span className="text-[11px] font-medium text-ink/45">{isCreator ? 'Your reel' : 'Creator chat unavailable'}</span>
        : <button type="button" disabled={chatPending} onClick={() => void openChat()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-lake px-3 py-2 text-xs font-semibold text-white transition hover:bg-lake-soft disabled:opacity-50">
          <MessageCircle size={14} />{chatPending ? 'Opening…' : 'Chat with creator'}
        </button>}
    </div>
    {!session && <p className="text-[11px] text-ink/50">
      <button type="button" onClick={requireSignIn} className="font-semibold text-lake underline">Sign in</button> to react, comment, or chat.
    </p>}
    {session && profile?.status === 'active' && !!profile.district && !sameDistrict && <p className="text-[11px] text-ink/50">
      Interactions are available to active accounts in {video.district}.
    </p>}
    {session && profile?.status === 'active' && !profile.district && <Link to="/business" className="text-[11px] font-semibold text-lake underline">Set your district to interact</Link>}
    {session && profile?.status !== 'active' && <p className="text-[11px] text-ink/50">An active Rx account is required to interact.</p>}
    {commentsOpen && <div className="space-y-3 rounded-xl bg-paper/75 p-3">
      {session && canInteract
        ? <form onSubmit={event => void submitComment(event)} className="flex items-center gap-2">
          <label className="sr-only" htmlFor={`comment-${video.id}`}>Write a comment</label>
          <input id={`comment-${video.id}`} value={commentDraft} maxLength={500}
            onChange={event => setCommentDraft(event.target.value)} placeholder="Write a comment…"
            className="min-w-0 flex-1 rounded-lg border border-mist bg-white px-3 py-2 text-xs outline-none focus:border-lake/40" />
          <button type="submit" disabled={sendingComment || !commentDraft.trim()}
            aria-label="Post comment" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-lake text-white disabled:opacity-40">
            <Send size={14} />
          </button>
        </form>
        : !session && <button type="button" onClick={requireSignIn} className="text-xs font-semibold text-lake underline">Sign in to comment</button>}
      {loadingComments && <p className="text-xs text-ink/50">Loading comments…</p>}
      {!loadingComments && commentsLoaded && comments.length === 0 && <p className="text-xs text-ink/50">No comments yet. Start the conversation.</p>}
      {comments.map(comment => <div key={comment.id} className="border-t border-mist/80 pt-2.5 first:border-0 first:pt-0">
        <p className="text-[11px] font-semibold text-lake">{comment.author_name}</p>
        <p className="mt-0.5 whitespace-pre-wrap break-words text-xs leading-5 text-ink/75">{comment.body}</p>
      </div>)}
    </div>}
  </div>
}
