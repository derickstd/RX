import { ThumbsDown, ThumbsUp } from 'lucide-react'
import type { Reaction } from '../lib/useReactions'

type ReactionControlsProps = {
  likes: number
  dislikes: number
  reaction?: Reaction
  targetLabel: 'property' | 'service'
  compact?: boolean
  pending?: boolean
  onReact: (reaction: Reaction) => void
}

export default function ReactionControls({
  likes,
  dislikes,
  reaction,
  targetLabel,
  compact = false,
  pending = false,
  onReact,
}: ReactionControlsProps) {
  return <div aria-label={`${targetLabel} reactions`} className="inline-flex items-center gap-1">
    <button type="button" disabled={pending} aria-pressed={reaction === 'like'}
      aria-label={`${reaction === 'like' ? 'Remove like from' : 'Like'} ${targetLabel}`}
      title={`${reaction === 'like' ? 'Unlike' : 'Like'} ${targetLabel}`}
      onClick={() => onReact('like')}
      className={`inline-flex items-center gap-1 rounded-lg border px-1.5 py-1 text-[10px] font-semibold transition-colors disabled:opacity-50 sm:px-2 ${reaction === 'like' ? 'border-leaf/20 bg-leaf/10 text-leaf' : 'border-transparent text-ink/50 hover:bg-paper hover:text-leaf'}`}>
      <ThumbsUp size={13} />
      <span className="tabular-nums">{likes.toLocaleString()}</span>
      {!compact && <span>Like</span>}
      {compact && <span className="sr-only">likes</span>}
    </button>
    <button type="button" disabled={pending} aria-pressed={reaction === 'dislike'}
      aria-label={`${reaction === 'dislike' ? 'Remove dislike from' : 'Dislike'} ${targetLabel}`}
      title={`${reaction === 'dislike' ? 'Remove dislike from' : 'Dislike'} ${targetLabel}`}
      onClick={() => onReact('dislike')}
      className={`inline-flex items-center gap-1 rounded-lg border px-1.5 py-1 text-[10px] font-semibold transition-colors disabled:opacity-50 sm:px-2 ${reaction === 'dislike' ? 'border-red-200 bg-red-50 text-red-700' : 'border-transparent text-ink/50 hover:bg-paper hover:text-red-700'}`}>
      <ThumbsDown size={13} />
      <span className="tabular-nums">{dislikes.toLocaleString()}</span>
      {!compact && <span>Dislike</span>}
      {compact && <span className="sr-only">dislikes</span>}
    </button>
  </div>
}
