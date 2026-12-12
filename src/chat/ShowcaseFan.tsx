'use client'

import { useEffect, useRef, useState } from 'react'
import { Film } from 'lucide-react'

/** Up to five cards in a fan (one per clip, so no clip shows twice): tilted on an arc, outer ones lower. Hover straightens and
 *  lifts one. Short windows get smaller cards; only very short ones (a phone held sideways) have no fan. With no clips five
 *  empty cards are drawn. */
const MAX_CARDS = 5
/** `d` = how far the card is from the middle (in cards): 0 in the centre, 2 at the end of a five-card fan. */
const tilt = (d: number) => d * 6.5
const drop = (d: number) => 5 * Math.abs(d) + 5 * d * d

function FanCard({ i, n, src }: { i: number; n: number; src: string | null }) {
  const d = i - (n - 1) / 2
  // A landscape clip (16:9) keeps its own shape: a wider card, not a crop.
  const [wide, setWide] = useState(false)
  const [hover, setHover] = useState(false)
  const [failed, setFailed] = useState(false)
  const video = useRef<HTMLVideoElement | null>(null)
  useEffect(() => {
    const v = video.current
    if (v && typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) v.pause()
  }, [src])
  const showVideo = !!src && !failed
  return (
    <div
      className="animate-rise relative first:ml-0 -ml-[clamp(10px,2vw,22px)]"
      style={{ animationDelay: `${i * 70}ms`, zIndex: hover ? 10 : 5 - Math.round(Math.abs(d)) }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <div
        className={`relative overflow-hidden ${wide ? 'aspect-video w-[34vw] sm:w-[clamp(190px,min(33vw,33vh),340px)] [@media(max-height:739px)]:!w-[24vh]' : 'aspect-[9/16] w-[15vw] sm:w-[clamp(80px,min(14vw,14vh),148px)] [@media(max-height:739px)]:!w-[10vh]'} rounded-2xl border border-white/10 bg-surface-1 shadow-[0_24px_50px_-18px_rgb(0_0_0/1)] transition-[transform,border-color] duration-300 ease-out`}
        style={{
          transform: hover ? `translateY(${drop(d) - 16}px) rotate(0deg) scale(1.07)` : `translateY(${drop(d)}px) rotate(${tilt(d)}deg)`,
          borderColor: hover ? 'rgb(255 255 255 / 0.3)' : undefined,
        }}
      >
        {showVideo ? (
          <video
            ref={video}
            src={src!}
            muted
            loop
            autoPlay
            playsInline
            preload="auto"
            onLoadedMetadata={(e) => setWide(e.currentTarget.videoWidth > e.currentTarget.videoHeight)}
            onError={() => setFailed(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="grid h-full w-full place-items-center bg-[radial-gradient(circle_at_50%_0%,rgb(255_255_255/0.06),transparent_60%)]">
            <Film size={18} className="text-white/25" aria-hidden />
          </div>
        )}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/70 to-transparent" />
      </div>
    </div>
  )
}

export function ShowcaseFan({ sources }: { sources: readonly string[] }) {
  // Ask the browser to fetch every clip at idle priority right away: they are cached for a year after the first download.
  useEffect(() => {
    const links = sources.map((href) => {
      const l = document.createElement('link')
      l.rel = 'prefetch'
      l.as = 'video'
      l.href = href
      document.head.appendChild(l)
      return l
    })
    return () => links.forEach((l) => l.remove())
  }, [sources])
  const n = sources.length > 0 ? Math.min(sources.length, MAX_CARDS) : MAX_CARDS
  return (
    <div aria-hidden className="mx-auto mb-2 hidden w-full max-w-3xl items-start justify-center pb-8 sm:pb-12 [@media(min-height:560px)]:flex [@media(max-height:739px)]:!pb-8">
      {Array.from({ length: n }, (_, i) => (
        <FanCard key={i} i={i} n={n} src={sources.length > 0 ? sources[i]! : null} />
      ))}
    </div>
  )
}
