'use client'

/**
 * 3D spinning beer can for beer detail pages: builds the shared can scene
 * (see ./can-scene) from the CMS-generated label textures and adds orbit
 * controls + auto-rotate (off under prefers-reduced-motion).
 *
 * Wait for load, an idle slot and a visible can before fetching the 3D
 * assets. The flat poster stays in place until the first rendered frame.
 */
import { useEffect, useEffectEvent, useRef } from 'react'
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { createCanScene, type CanScene } from './can-scene'

const FRAME_MS = 1000 / 60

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
  /** Fires after the first frame, so the parent can fade out its poster. */
  onReady?: () => void
  className?: string
}

function animateCan(el: HTMLElement, can: CanScene, controls: OrbitControls, onReady: () => void) {
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  let visible = false
  let dragging = false
  let painted = false
  let frame: number | undefined
  let previous: number | undefined
  let due = 0

  function requestFrame() {
    if (visible && frame === undefined) frame = requestAnimationFrame(tick)
  }

  function tick(now: number) {
    frame = undefined
    if (controls.autoRotate) {
      requestFrame()
      // Carry the deadline forward so 90 Hz doesn't round down to 45 FPS.
      // Allow for timestamp jitter, and use every refresh while dragging.
      if (!dragging && now + 0.5 < due) return
      if (dragging || previous === undefined || now - due >= FRAME_MS) due = now
      due += FRAME_MS
      controls.update(previous === undefined ? 0 : (now - previous) / 1000)
      previous = now
    }
    can.render()
    if (!painted) {
      painted = true
      onReady()
    }
  }

  function syncPlayback() {
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = undefined
    previous = undefined
    due = 0
    controls.autoRotate = !motion.matches
    controls.enableDamping = !motion.matches
    requestFrame()
  }

  controls.enableZoom = false
  controls.enablePan = false
  controls.autoRotateSpeed = -2
  controls.addEventListener('start', () => {
    dragging = true
  })
  controls.addEventListener('end', () => {
    dragging = false
  })
  controls.addEventListener('change', () => {
    if (!controls.autoRotate) requestFrame()
  })
  motion.addEventListener('change', syncPlayback)

  // OrbitControls sets touch-action: none, which traps vertical swipes on phones.
  can.renderer.domElement.style.touchAction = 'pan-y'
  el.appendChild(can.renderer.domElement)
  const resize = new ResizeObserver(() => {
    can.setSize(el.clientWidth, el.clientHeight)
    requestFrame()
  })
  resize.observe(el)

  return {
    setVisible(next: boolean) {
      visible = next
      syncPlayback()
    },
    dispose() {
      if (frame !== undefined) cancelAnimationFrame(frame)
      motion.removeEventListener('change', syncPlayback)
      resize.disconnect()
      controls.dispose()
      can.renderer.domElement.remove()
      can.dispose()
    },
  }
}

export function BeerCan3D({ baseUrl, metalnessUrl, onReady, className = '' }: BeerCan3DProps) {
  const ref = useRef<HTMLDivElement>(null)
  // Latest onReady without rebuilding the scene when the parent re-renders.
  const handleReady = useEffectEvent(() => onReady?.())

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const controller = new AbortController()
    let inView = false
    let idle = false
    let started = false
    let animation: ReturnType<typeof animateCan> | undefined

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
      animation = animateCan(el, can, controls, () => handleReady())
      syncVisibility()
    }

    function syncVisibility() {
      const visible = inView && !document.hidden
      if (animation) {
        animation.setVisible(visible)
      } else if (visible && idle && !started) {
        started = true
        // If WebGL or an asset fails, leave the poster in place.
        void start().catch(() => {})
      }
    }

    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting
      syncVisibility()
    })
    observer.observe(el)
    document.addEventListener('visibilitychange', syncVisibility)
    const cancelStart = afterLoadAndIdle(() => {
      idle = true
      syncVisibility()
    })

    return () => {
      controller.abort()
      cancelStart()
      observer.disconnect()
      document.removeEventListener('visibilitychange', syncVisibility)
      animation?.dispose()
    }
  }, [baseUrl, metalnessUrl])

  return <div ref={ref} className={className} aria-hidden="true" />
}
