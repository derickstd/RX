import { supabase } from './supabase'

export const MAX_LISTING_IMAGES = 5
const MAX_IMAGE_SIZE = 10 * 1024 * 1024
export type SelectedImage = { file: File; preview: string }
const fileKey = (file: File) => `${file.name}:${file.size}:${file.lastModified}`

export function mergeImages(current: SelectedImage[], incoming: File[]): SelectedImage[] {
  if (incoming.some(file => !file.type.startsWith('image/'))) throw new Error('Choose image files only.')
  if (incoming.some(file => file.size > MAX_IMAGE_SIZE)) throw new Error('Each image must be smaller than 10 MB.')

  const seen = new Set(current.map(image => fileKey(image.file)))
  const unique = incoming.filter(file => {
    const key = fileKey(file)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  if (current.length + unique.length > MAX_LISTING_IMAGES) throw new Error(`You can add up to ${MAX_LISTING_IMAGES} photos.`)
  return [...current, ...unique.map(file => ({ file, preview: URL.createObjectURL(file) }))]
}

export async function compressImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 1000 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Could not process that image.')
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return await new Promise((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not process that image.')), 'image/jpeg', 0.74)
    })
  } finally {
    bitmap.close()
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read that image.'))
    reader.onerror = () => reject(new Error('Could not read that image.'))
    reader.readAsDataURL(blob)
  })
}

export async function uploadImages(files: File[], bucket: string, userId: string): Promise<string[]> {
  if (!supabase) throw new Error('Image storage is not configured.')
  const client = supabase
  const uploaded: string[] = []
  const urls: string[] = []
  try {
    for (const file of files) {
      const blob = await compressImage(file)
      const path = `${userId}/${crypto.randomUUID()}.jpg`
      const { error } = await client.storage.from(bucket).upload(path, blob, { contentType: 'image/jpeg' })
      if (error) throw new Error(error.message)
      uploaded.push(path)
      urls.push(client.storage.from(bucket).getPublicUrl(path).data.publicUrl)
    }
    return urls
  } catch (error) {
    if (uploaded.length) {
      const { error: cleanupError } = await client.storage.from(bucket).remove(uploaded)
      if (cleanupError) {
        const cause = error instanceof Error ? error.message : String(error)
        throw new Error(`${cause} Some uploaded photos could not be cleaned up: ${cleanupError.message}`)
      }
    }
    throw error
  }
}
