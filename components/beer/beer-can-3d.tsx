'use client'

/**
 * 3D spinning beer can for beer detail pages: builds the shared can scene
 * (see ./can-scene) from the CMS-generated label textures and adds orbit
 * controls + auto-rotate (off under prefers-reduced-motion).
 *
 * Mounting is deferred until the window `load` event plus an idle slot, so
 * three.js and the label textures never compete with the flat poster image
 * (the page's LCP) or with hydration.
 *
 * ponytail: always-on rAF instead of captiva's on-demand rendering — fine
 * for the single can on a beer page.
 */
import { useEffect, useEffectEvent, useRef } from 'react'
import { createCanScene } from './can-scene'

/** Run `fn` once the page has loaded and the main thread is idle. Safari has
 *  no requestIdleCallback, so it falls back to a short timeout. Returns a
 *  cancel function. */
function afterLoadAndIdle(fn: () => void): () => void {
  let cancelIdle = () => {}
  const schedule = () => {
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(fn, { timeout: 2000 })
      cancelIdle = () => window.cancelIdleCallback(id)
    } else {
      const id = setTimeout(fn, 200)
      cancelIdle = () => clearTimeout(id)
    }
  }
  if (document.readyState === 'complete') {
    schedule()
    return () => cancelIdle()
  }
  window.addEventListener('load', schedule, { once: true })
  return () => {
    window.removeEventListener('load', schedule)
    cancelIdle()
  }
}

interface BeerCan3DProps {
  /** URL of the generated label artwork PNG (beer.labelBase). */
  baseUrl: string
  /** URL of the generated black/white metalness PNG (beer.labelMetalness). */
  metalnessUrl?: string
  /** Fires once the scene is assembled and the canvas is in the DOM —
   *  the parent uses this to fade out its poster image. */
  onReady?: () => void
  className?: string
}

export function BeerCan3D({ baseUrl, metalnessUrl, onReady, className = '' }: BeerCan3DProps) {
  const ref = useRef<HTMLDivElement>(null)
  // Latest onReady without rebuilding the scene when the parent re-renders.
  const handleReady = useEffectEvent(() => onReady?.())

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const controller = new AbortController()
    let cleanup = () => {}

    const start = async () => {
      const [can, { OrbitControls }] = await Promise.all([
        createCanScene({
          width: el.clientWidth,
          height: el.clientHeight,
          base: baseUrl,
          metalness: metalnessUrl,
          pixelRatio: Math.min(window.devicePixelRatio, 2),
          signal: controller.signal,
        }),
        import('three/addons/controls/OrbitControls.js'),
      ])
      if (controller.signal.aborted) {
        can.dispose()
        return
      }

      const controls = new OrbitControls(can.camera, can.renderer.domElement)
      controls.enableDamping = true
      controls.enableZoom = false
      controls.enablePan = false
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      controls.autoRotate = !reduceMotion
      controls.autoRotateSpeed = -2
      // OrbitControls sets touch-action: none, which traps vertical swipes on phones.
      can.renderer.domElement.style.touchAction = 'pan-y'

      // Append only once the scene is fully assembled so the first painted
      // frame is a finished can, then tell the parent to drop its poster.
      el.appendChild(can.renderer.domElement)
      handleReady()

      // rAF auto-pauses on hidden tabs but not scrolled-out elements; the
      // observer stops rendering (GPU/battery) while the can is off-screen.
      // Under reduced motion nothing moves on its own, so render once and then
      // only on OrbitControls `change` (drags and their damping settle).
      let raf = 0
      const tick = () => {
        controls.update()
        can.render()
        raf = reduceMotion ? 0 : requestAnimationFrame(tick)
      }
      if (reduceMotion) controls.addEventListener('change', () => can.render())
      const io = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting) {
          if (!raf) raf = requestAnimationFrame(tick)
        } else {
          cancelAnimationFrame(raf)
          raf = 0
        }
      })
      io.observe(el)

      const ro = new ResizeObserver(() => {
        can.setSize(el.clientWidth, el.clientHeight)
      })
      ro.observe(el)

      cleanup = () => {
        cancelAnimationFrame(raf)
        io.disconnect()
        ro.disconnect()
        controls.dispose()
        can.renderer.domElement.remove()
        can.dispose()
      }
    }
    const cancelStart = afterLoadAndIdle(() =>
      start().catch(() => {
        // WebGL unavailable or an asset failed: leave the canvas unmounted so
        // BeerDetails keeps showing the flat label image.
      }),
    )

    return () => {
      controller.abort()
      cancelStart()
      cleanup()
    }
  }, [baseUrl, metalnessUrl])

  return <div ref={ref} className={className} aria-hidden="true" />
}
