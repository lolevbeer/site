'use client'

import * as React from 'react'
import useEmblaCarousel, { type UseEmblaCarouselType } from 'embla-carousel-react'
import { ArrowLeft, ArrowRight } from '@/components/icons'

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'

type CarouselProps = {
  opts?: Parameters<typeof useEmblaCarousel>[0]
}

type CarouselContextProps = {
  carouselRef: UseEmblaCarouselType[0]
  scrollPrev: () => void
  scrollNext: () => void
  canScrollPrev: boolean
  canScrollNext: boolean
}

const CarouselContext = React.createContext<CarouselContextProps | null>(null)

function useCarousel() {
  const context = React.useContext(CarouselContext)

  if (!context) {
    throw new Error('useCarousel must be used within a <Carousel />')
  }

  return context
}

function Carousel({
  opts,
  className,
  children,
  ...props
}: React.ComponentProps<'div'> & CarouselProps) {
  const [carouselRef, api] = useEmblaCarousel({ ...opts, axis: 'x' })
  // Embla owns this state, so read it through useSyncExternalStore instead of
  // mirroring it into React state. The mirror needed a priming call inside an
  // effect to catch the pre-subscription value, which is the
  // react-hooks/set-state-in-effect pattern; subscribing has no such gap.
  const subscribeToApi = React.useCallback(
    (onStoreChange: () => void) => {
      if (!api) return () => {}
      api.on('reInit', onStoreChange)
      api.on('select', onStoreChange)
      return () => {
        api.off('reInit', onStoreChange)
        api.off('select', onStoreChange)
      }
    },
    [api],
  )

  const canScrollPrev = React.useSyncExternalStore(
    subscribeToApi,
    () => api?.canScrollPrev() ?? false,
    () => false,
  )
  const canScrollNext = React.useSyncExternalStore(
    subscribeToApi,
    () => api?.canScrollNext() ?? false,
    () => false,
  )

  const scrollPrev = React.useCallback(() => {
    api?.scrollPrev()
  }, [api])

  const scrollNext = React.useCallback(() => {
    api?.scrollNext()
  }, [api])

  const handleKeyDown = React.useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        scrollPrev()
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        scrollNext()
      }
    },
    [scrollPrev, scrollNext],
  )

  return (
    <CarouselContext.Provider
      value={{
        carouselRef,
        scrollPrev,
        scrollNext,
        canScrollPrev,
        canScrollNext,
      }}
    >
      <div
        onKeyDownCapture={handleKeyDown}
        className={cn('relative', className)}
        role="region"
        aria-roledescription="carousel"
        data-slot="carousel"
        {...props}
      >
        {children}
      </div>
    </CarouselContext.Provider>
  )
}

function CarouselContent({ className, ...props }: React.ComponentProps<'div'>) {
  const { carouselRef } = useCarousel()

  return (
    <div
      ref={carouselRef}
      className="overflow-x-hidden overflow-y-visible"
      data-slot="carousel-content"
    >
      <div className={cn('flex -ml-4', className)} {...props} />
    </div>
  )
}

function CarouselItem({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      role="group"
      aria-roledescription="slide"
      data-slot="carousel-item"
      className={cn('min-w-0 shrink-0 grow-0 basis-full pl-4', className)}
      {...props}
    />
  )
}

function CarouselPrevious({
  className,
  variant = 'outline',
  size = 'icon',
  hideWhenDisabled = false,
  ...props
}: React.ComponentProps<typeof Button> & { hideWhenDisabled?: boolean }) {
  const { scrollPrev, canScrollPrev } = useCarousel()

  if (hideWhenDisabled && !canScrollPrev) return null

  return (
    <Button
      data-slot="carousel-previous"
      variant={variant}
      size={size}
      className={cn(
        'absolute size-8 rounded-full', // 32x32px ✅ WCAG 2.2 (24px minimum)
        'top-1/2 -left-12 !-translate-y-1/2 hover:!-translate-y-1/2',
        className,
      )}
      disabled={!canScrollPrev}
      onClick={scrollPrev}
      {...props}
    >
      <ArrowLeft />
      <span className="sr-only">Previous slide</span>
    </Button>
  )
}

function CarouselNext({
  className,
  variant = 'outline',
  size = 'icon',
  hideWhenDisabled = false,
  ...props
}: React.ComponentProps<typeof Button> & { hideWhenDisabled?: boolean }) {
  const { scrollNext, canScrollNext } = useCarousel()

  if (hideWhenDisabled && !canScrollNext) return null

  return (
    <Button
      data-slot="carousel-next"
      variant={variant}
      size={size}
      className={cn(
        'absolute size-8 rounded-full', // 32x32px ✅ WCAG 2.2 (24px minimum)
        'top-1/2 -right-12 !-translate-y-1/2 hover:!-translate-y-1/2',
        className,
      )}
      disabled={!canScrollNext}
      onClick={scrollNext}
      {...props}
    >
      <ArrowRight />
      <span className="sr-only">Next slide</span>
    </Button>
  )
}

export { Carousel, CarouselContent, CarouselItem, CarouselPrevious, CarouselNext }
