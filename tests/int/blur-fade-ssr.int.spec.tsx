/**
 * BlurFade (and PageTransition, which delegates to it) must render at final,
 * visible styles in server HTML — that markup ships before React hydrates, so
 * any `opacity:0` there is a blank first paint — yet still animate in from
 * hidden on mounts created after hydration, e.g. App Router swapping in a
 * fresh tree on a client-side route change.
 *
 * `renderToStaticMarkup` never runs effects, so it reproduces a real SSR pass;
 * the hydration cases use jsdom to actually commit components and flip the
 * module-level flag, reset between cases via `__resetBlurFadeHydrationForTests`.
 */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { render, cleanup } from '@testing-library/react'
import { BlurFade, PageTransition } from '@/components/motion'
import {
  __resetBlurFadeHydrationForTests,
  MotionHydrationSentinel,
} from '@/components/motion/blur-fade'

describe('BlurFade / PageTransition SSR output', () => {
  it('BlurFade renders visible (no opacity:0) before the client has mounted', () => {
    const html = renderToStaticMarkup(
      <BlurFade>
        <h1>Hello</h1>
      </BlurFade>,
    )

    expect(html).not.toMatch(/opacity:0\b/)
    expect(html).not.toMatch(/filter:blur\((?!0px)/)
  })

  it('PageTransition (delegates to BlurFade) renders visible before mount', () => {
    const html = renderToStaticMarkup(
      <PageTransition>
        <h1>Hello</h1>
      </PageTransition>,
    )

    expect(html).not.toMatch(/opacity:0\b/)
    expect(html).not.toMatch(/filter:blur\((?!0px)/)
  })

  it('scroll-triggered BlurFade (inView) is unaffected and still starts hidden', () => {
    // Scroll-reveal content is intentionally hidden until scrolled into
    // view — it isn't part of the first-paint blank-page problem, so the
    // hydration guard must not touch it.
    const html = renderToStaticMarkup(
      <BlurFade inView>
        <h1>Hello</h1>
      </BlurFade>,
    )

    expect(html).toContain('animation-play-state:paused')
  })
})

describe('BlurFade hydration-flag propagation across mounts', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    __resetBlurFadeHydrationForTests()
  })

  it('the first instance to hydrate matches SSR: no opacity:0 on its first commit', () => {
    const { container } = render(
      <BlurFade>
        <h1>A</h1>
      </BlurFade>,
    )

    expect(container.firstElementChild?.getAttribute('style')).toBeNull()
  })

  it('after the sentinel commits, a later mount still animates in from hidden', () => {
    // The sentinel is the only writer of the flag, and it lives in the root
    // layout — so this covers hard-loading a page with NO BlurFade (/privacy,
    // /terms, /beer-map) and then client-navigating: the destination tree must
    // animate in, not render pre-animated.
    render(<MotionHydrationSentinel />)

    const { container } = render(
      <BlurFade>
        <h1>B</h1>
      </BlurFade>,
    )

    expect(container.firstElementChild?.getAttribute('style')).toContain(
      'animation-play-state: running',
    )
  })

  it('reveals scroll content on first intersection and disconnects the observer', () => {
    let intersect!: (entries: { isIntersecting: boolean }[]) => void
    const disconnect = vi.fn()
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: typeof intersect) {
          intersect = callback
        }
        observe() {}
        disconnect = disconnect
      },
    )
    const { container } = render(<BlurFade inView>Destination</BlurFade>)
    const panel = container.firstElementChild as HTMLElement
    intersect([{ isIntersecting: false }])
    expect(panel.style.animationPlayState).toBe('paused')
    intersect([{ isIntersecting: true }])
    expect(panel.style.animationPlayState).toBe('running')
    expect(disconnect).toHaveBeenCalled()
  })

  it('does not leave scroll content hidden without IntersectionObserver', () => {
    vi.stubGlobal('IntersectionObserver', undefined)
    const { container } = render(<BlurFade inView>Destination</BlurFade>)
    expect((container.firstElementChild as HTMLElement).style.animationPlayState).toBe('running')
  })

  it('without the sentinel, a BlurFade mount does not flip the flag for later mounts', () => {
    // Guards the single-writer invariant: BlurFade deliberately no longer sets
    // the flag itself, so a tree mounted outside the root layout keeps painting
    // at SSR-visible styles rather than silently animating.
    render(
      <BlurFade>
        <h1>A</h1>
      </BlurFade>,
    ).unmount()

    const { container } = render(
      <BlurFade>
        <h1>B</h1>
      </BlurFade>,
    )

    expect(container.firstElementChild?.getAttribute('style')).toBeNull()
  })
})
