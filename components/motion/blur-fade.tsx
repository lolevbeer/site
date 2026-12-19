'use client'

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { cn } from '@/lib/utils'
import styles from './blur-fade.module.css'

// Only the initial snapshot matters. Even a late-hydrating Suspense boundary
// must match its visible server HTML; new client navigations should animate.
let hydrated = false
const subscribe = () => () => {}
const clientSnapshot = () => hydrated
const serverSnapshot = () => false

export function MotionHydrationSentinel() {
  useEffect(() => {
    hydrated = true
  }, [])
  return null
}

export function __resetBlurFadeHydrationForTests() {
  hydrated = false
}

interface BlurFadeProps {
  children: React.ReactNode
  className?: string
  delay?: number
  duration?: number
  blur?: number
  yOffset?: number
  inView?: boolean
  inViewMargin?: string
}

export function BlurFade({
  children,
  className,
  delay = 0,
  duration = 0.5,
  blur = 10,
  yOffset = 8,
  inView = false,
  inViewMargin = '-50px',
}: BlurFadeProps) {
  const appHydrated = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot)
  const [clientMount] = useState(appHydrated)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = ref.current
    if (!inView || !element) return
    if (
      !window.IntersectionObserver ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      element.style.animationPlayState = 'running'
      return
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        element.style.animationPlayState = 'running'
        observer.disconnect()
      },
      { rootMargin: inViewMargin },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [inView, inViewMargin])

  const animate = (clientMount || inView) && duration > 0
  return (
    <div
      ref={ref}
      className={cn(className, animate && styles.entrance)}
      style={
        animate
          ? ({
              '--fade-blur': `${blur}px`,
              '--fade-offset': `${yOffset}px`,
              animationDuration: `${duration}s`,
              animationDelay: `${delay}s`,
              animationPlayState: inView ? 'paused' : 'running',
            } as CSSProperties)
          : undefined
      }
    >
      {children}
    </div>
  )
}
