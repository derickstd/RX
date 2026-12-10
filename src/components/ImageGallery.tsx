import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ChevronLeft, ChevronRight, Expand, X } from 'lucide-react'

type ImageGalleryProps = {
  images: string[]
  alt: string
  className: string
  children?: ReactNode
}

export default function ImageGallery({ images, alt, className, children }: ImageGalleryProps) {
  const [activeIndex, setActiveIndex] = useState(0)
  const [isOpen, setIsOpen] = useState(false)
  const touchStartX = useRef<number | null>(null)
  const suppressClick = useRef(false)
  const prefersReducedMotion = useReducedMotion()
  const activeImageIndex = images.length ? activeIndex % images.length : 0

  const showImage = useCallback((index: number) => {
    setActiveIndex((index + images.length) % images.length)
  }, [images.length])

  useEffect(() => {
    if (!isOpen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false)
      if (event.key === 'ArrowLeft' && images.length > 1) showImage(activeImageIndex - 1)
      if (event.key === 'ArrowRight' && images.length > 1) showImage(activeImageIndex + 1)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [activeImageIndex, images.length, isOpen, showImage])

  const changeImageFromTouch = (event: React.TouchEvent) => {
    if (touchStartX.current === null || images.length < 2) return
    const distance = event.changedTouches[0].clientX - touchStartX.current
    if (Math.abs(distance) > 45) {
      showImage(activeImageIndex + (distance < 0 ? 1 : -1))
      suppressClick.current = true
      window.setTimeout(() => { suppressClick.current = false }, 500)
    }
    touchStartX.current = null
  }

  return (
    <>
      <div className={`group/gallery relative overflow-hidden bg-gradient-to-br from-lake/10 to-leaf/15 ${className}`}>
        {images.length ? (
          <>
            <button type="button" onClick={() => {
              if (suppressClick.current) {
                suppressClick.current = false
                return
              }
              setIsOpen(true)
            }}
              onTouchStart={event => { touchStartX.current = event.touches[0].clientX }}
              onTouchEnd={changeImageFromTouch}
              aria-label={`View ${alt}, photo ${activeImageIndex + 1} of ${images.length}`}
              className="absolute inset-0 h-full w-full cursor-zoom-in">
              <AnimatePresence mode="wait" initial={false}>
                <motion.img key={images[activeImageIndex]} src={images[activeImageIndex]}
                  alt={`${alt}, photo ${activeImageIndex + 1}`} loading="lazy"
                  initial={prefersReducedMotion ? false : { opacity: 0, scale: 1.035 }} animate={{ opacity: 1, scale: 1 }}
                  exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 1.015 }} transition={{ duration: prefersReducedMotion ? 0 : 0.28, ease: 'easeOut' }}
                  className="h-full w-full object-cover transition-transform duration-500 group-hover/gallery:scale-[1.035]" />
              </AnimatePresence>
              <span className="absolute bottom-2 left-2 grid h-8 w-8 place-items-center rounded-full bg-white/90 text-lake opacity-0 shadow-sm transition-opacity group-hover/gallery:opacity-100">
                <Expand size={15} />
              </span>
            </button>
            {images.length > 1 && <>
              <button type="button" onClick={() => showImage(activeImageIndex - 1)} aria-label="Previous photo"
                className="absolute left-2 top-1/2 z-10 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-lake shadow transition hover:scale-105 sm:h-8 sm:w-8">
                <ChevronLeft size={17} />
              </button>
              <button type="button" onClick={() => showImage(activeImageIndex + 1)} aria-label="Next photo"
                className="absolute right-2 top-1/2 z-10 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-lake shadow transition hover:scale-105 sm:h-8 sm:w-8">
                <ChevronRight size={17} />
              </button>
              <div className="absolute bottom-2 right-2 z-10 flex items-center gap-1.5 rounded-full bg-black/55 px-2 py-1 backdrop-blur-sm">
                <span aria-live="polite" className="text-[9px] font-semibold tabular-nums text-white">{activeImageIndex + 1}/{images.length}</span>
                <span className="flex gap-0.5">
                  {images.map((image, index) => <button key={`${image}-${index}`} type="button"
                    aria-label={`Show photo ${index + 1}`} aria-current={index === activeImageIndex}
                    onClick={() => showImage(index)}
                    className={`h-1.5 rounded-full transition-all ${index === activeImageIndex ? 'w-3 bg-white' : 'w-1.5 bg-white/55 hover:bg-white/85'}`} />)}
                </span>
              </div>
            </>}
          </>
        ) : children}
      </div>

      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {isOpen && images.length > 0 && (
            <motion.div role="dialog" aria-modal="true" aria-label={`${alt} photo viewer`}
              initial={prefersReducedMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={prefersReducedMotion ? undefined : { opacity: 0 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.2 }}
              onClick={() => {
                if (suppressClick.current) {
                  suppressClick.current = false
                  return
                }
                setIsOpen(false)
              }}
              onTouchStart={event => { touchStartX.current = event.touches[0].clientX }}
              onTouchEnd={changeImageFromTouch}
              className="fixed inset-0 z-[2000] flex flex-col items-center justify-center bg-[#071b20]/95 p-3 text-white backdrop-blur-md sm:p-6">
              <button type="button" onClick={() => setIsOpen(false)} aria-label="Close photo viewer"
                className="absolute right-4 top-[max(1rem,env(safe-area-inset-top))] z-20 grid h-10 w-10 place-items-center rounded-full bg-white/10 transition hover:bg-white/20">
                <X size={21} />
              </button>
              <div className="relative flex h-full max-h-[82vh] w-full max-w-6xl items-center justify-center" onClick={event => event.stopPropagation()}>
                {images.length > 1 && <button type="button" onClick={() => showImage(activeImageIndex - 1)} aria-label="Previous photo"
                  className="absolute left-1 z-10 grid h-10 w-10 place-items-center rounded-full bg-white/10 transition hover:bg-white/20 sm:left-3 sm:h-12 sm:w-12">
                  <ChevronLeft size={24} />
                </button>}
                <AnimatePresence mode="wait" initial={false}>
                  <motion.img key={images[activeImageIndex]} src={images[activeImageIndex]} alt={`${alt}, photo ${activeImageIndex + 1}`}
                    initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.97, y: 8 }} animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.985 }} transition={{ duration: prefersReducedMotion ? 0 : 0.24, ease: 'easeOut' }}
                    className="max-h-full max-w-full rounded-xl object-contain shadow-2xl" />
                </AnimatePresence>
                {images.length > 1 && <button type="button" onClick={() => showImage(activeImageIndex + 1)} aria-label="Next photo"
                  className="absolute right-1 z-10 grid h-10 w-10 place-items-center rounded-full bg-white/10 transition hover:bg-white/20 sm:right-3 sm:h-12 sm:w-12">
                  <ChevronRight size={24} />
                </button>}
              </div>
              <div className="mt-3 flex max-w-full items-center gap-3">
                {images.length > 1 && <div className="flex max-w-[70vw] gap-2 overflow-x-auto py-1">
                  {images.map((image, index) => <button type="button" key={`${image}-${index}`} onClick={() => showImage(index)}
                    aria-label={`Show photo ${index + 1}`} aria-current={index === activeImageIndex}
                    className={`h-12 w-16 shrink-0 overflow-hidden rounded-md transition sm:h-14 sm:w-20 ${index === activeImageIndex ? 'ring-2 ring-sun ring-offset-2 ring-offset-[#071b20]' : 'opacity-55 hover:opacity-100'}`}>
                    <img src={image} alt="" className="h-full w-full object-cover" />
                  </button>)}
                </div>}
                <span aria-live="polite" className="shrink-0 text-xs font-medium tabular-nums text-white/75">{activeImageIndex + 1} / {images.length}</span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  )
}
