'use client'

import type { ReactNode } from 'react'
import { LazyMotion, MotionConfig, type FeatureBundle } from 'framer-motion'

function loadFeatures(): Promise<FeatureBundle> {
  return import('./motion-features').then((module) => module.default)
}

/** Keep animation features out of the initial client bundle. */
export function MotionProvider({ children }: { children: ReactNode }): ReactNode {
  return (
    <LazyMotion features={loadFeatures} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  )
}
