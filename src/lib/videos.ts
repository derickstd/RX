import { supabase } from './supabase'

export const MAX_PROVIDER_VIDEO_BYTES = 25 * 1024 * 1024
const allowedTypes = new Set(['video/mp4', 'video/webm', 'video/quicktime'])

export type ShortVideoReaction = 'like' | 'dislike'

export type ShowroomVideo = {
  id: string
  ownerId: string | null
  creatorName: string
  district: string
  providerId: string | null
  url: string
  seconds: number
  caption: string
  createdAt: string
  likes: number
  dislikes: number
  comments: number
  reaction: ShortVideoReaction | null
}

export async function getVideoDuration(file: File): Promise<number> {
  const url = URL.createObjectURL(file)
  try {
    return await new Promise((resolve, reject) => {
      const video = document.createElement('video')
      video.preload = 'metadata'
      video.onloadedmetadata = () => {
        const duration = video.duration
        video.removeAttribute('src')
        video.load()
        if (!Number.isFinite(duration) || duration <= 0) reject(new Error('Could not read the video duration.'))
        else resolve(duration)
      }
      video.onerror = () => reject(new Error('Could not read this video file.'))
      video.src = url
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function uploadShowroomVideo(
  file: File,
  userId: string,
  maxSeconds: number,
  caption: string,
): Promise<ShowroomVideo> {
  if (!supabase) throw new Error('Video storage is not configured.')
  if (!allowedTypes.has(file.type)) throw new Error('Choose an MP4, WebM, or MOV video.')
  if (file.size > MAX_PROVIDER_VIDEO_BYTES) throw new Error('Videos must be 25 MB or smaller.')

  const duration = await getVideoDuration(file)
  if (duration > maxSeconds) throw new Error(`This video is longer than the ${maxSeconds}-second limit.`)
  const trimmedCaption = caption.trim()
  if (trimmedCaption.length > 500) throw new Error('Captions must be 500 characters or fewer.')

  const client = supabase
  const extension = file.type === 'video/webm' ? 'webm' : file.type === 'video/quicktime' ? 'mov' : 'mp4'
  const path = `${userId}/showroom/${crypto.randomUUID()}.${extension}`
  const { error: uploadError } = await client.storage.from('provider-videos').upload(path, file, {
    contentType: file.type,
    upsert: false,
  })
  if (uploadError) throw new Error(uploadError.message)

  const url = client.storage.from('provider-videos').getPublicUrl(path).data.publicUrl
  const { data, error } = await client.from('short_videos').insert({
    owner: userId,
    provider_id: null,
    url,
    seconds: duration,
    caption: trimmedCaption,
  }).select('id,owner,provider_id,url,seconds,caption,creator_name,creator_district,created_at').single()
  if (error) {
    const { error: cleanupError } = await client.storage.from('provider-videos').remove([path])
    if (cleanupError) throw new Error(`${error.message} The uploaded video could not be cleaned up: ${cleanupError.message}`)
    throw new Error(error.message)
  }

  return {
    id: String(data.id),
    ownerId: String(data.owner),
    creatorName: data.creator_name ?? 'Rx member',
    district: data.creator_district ?? '',
    providerId: data.provider_id === null ? null : String(data.provider_id),
    url: data.url,
    seconds: Number(data.seconds),
    caption: data.caption,
    createdAt: data.created_at,
    likes: 0,
    dislikes: 0,
    comments: 0,
    reaction: null,
  }
}
