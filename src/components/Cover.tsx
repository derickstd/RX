// Placeholder cover art until real photos are uploaded to Supabase storage.
export default function Cover({ hue, photo, className = '' }: { hue: number; photo?: string; className?: string }) {
  return (
    <div className={`relative overflow-hidden ${className}`}
      style={{ background: `linear-gradient(160deg, hsl(${hue} 45% 28%), hsl(${hue} 40% 42%))` }}>
      {photo ? <img src={photo} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" /> : null}
      {!photo && <svg viewBox="0 0 200 120" className="absolute inset-x-0 bottom-0 w-full opacity-30" fill="#fff">
        <path d="M20 120V70l40-30 40 30v50zM110 120V55l35-28 35 28v65z" />
      </svg>}
    </div>
  )
}
