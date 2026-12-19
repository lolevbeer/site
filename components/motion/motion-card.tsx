/**
 * MotionCard primitive.
 * Adds CSS hover lift and press feedback.
 */

import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import styles from './motion-card.module.css'

interface MotionCardProps {
  children: ReactNode
  className?: string
}

export function MotionCard({ children, className }: MotionCardProps): ReactNode {
  return <div className={cn(styles.card, className)}>{children}</div>
}
