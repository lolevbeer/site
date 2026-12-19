'use client'

import React from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'
import { SocialLinks } from './social-links'
import { isNavItemActive, navigationItems } from './navigation'

interface MobileMenuProps {
  /** Callback to close the mobile menu */
  onClose: () => void
  /** Whether the page is scrolled (header is compact) */
  isScrolled?: boolean
}

/**
 * Mobile hamburger menu with navigation and social links.
 *
 * Radix Dialog owns focus trapping, scroll locking, Escape handling, and focus
 * restoration. The location switcher and the menu button (which turns into the
 * X while open) stay in `Header`, outside this dialog.
 */
export function MobileMenu({ onClose, isScrolled = false }: MobileMenuProps) {
  const pathname = usePathname()

  return (
    <Dialog.Portal>
      <Dialog.Overlay
        className={cn(
          'fixed left-0 right-0 bottom-0 z-40 bg-black/10 backdrop-blur-xl md:hidden',
          'motion-safe:data-[state=open]:animate-in motion-safe:data-[state=closed]:animate-out fade-in-0 fade-out-0 duration-200',
          isScrolled ? 'top-14' : 'top-16',
        )}
      />
      <Dialog.Content
        className={cn(
          'fixed right-0 z-50 w-full bg-background shadow-lg md:hidden overflow-y-auto overscroll-contain',
          'motion-safe:data-[state=open]:animate-in motion-safe:data-[state=closed]:animate-out slide-in-from-right slide-out-to-right duration-300',
          isScrolled ? 'top-14 h-[calc(100dvh-3.5rem)]' : 'top-16 h-[calc(100dvh-4rem)]',
        )}
        aria-describedby={undefined}
        // The header's X button is outside this panel. Leave its press to
        // the button's own toggle; dismissing here too would reopen the menu.
        onPointerDownOutside={(event) => {
          if ((event.target as Element).closest('[data-mobile-menu-trigger]')) {
            event.preventDefault()
          }
        }}
      >
        <Dialog.Title className="sr-only">Mobile navigation menu</Dialog.Title>
        {/* The visible X is the header's menu button, which sits outside
                this modal: screen readers are told to ignore it and keyboard
                focus is trapped in here. This is their close button, shown
                only when focused from the keyboard. `[clip:auto]` undoes the
                `clip` in the `.sr-only` rule in globals.css, and `z-10` lifts
                it above the animated nav links. */}
        <Dialog.Close className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:left-2 focus-visible:top-2 focus-visible:z-10 focus-visible:[clip:auto] focus-visible:rounded-md focus-visible:bg-primary focus-visible:px-4 focus-visible:py-2 focus-visible:text-sm focus-visible:font-semibold focus-visible:text-primary-foreground">
          Close menu
        </Dialog.Close>
        <div className="flex min-h-full flex-col">
          {/* Navigation - centered with staggered animations */}
          <nav className="flex-1 flex flex-col justify-center-safe" aria-label="Main navigation">
            {navigationItems.map((item, index) => {
              const isActive = isNavItemActive(pathname, item.href)
              return (
                <div
                  key={item.href}
                  className="motion-safe:animate-in fade-in-0 slide-in-from-bottom-4 duration-300"
                  style={{ animationDelay: `${index * 50}ms`, animationFillMode: 'backwards' }}
                >
                  <Link
                    href={item.href}
                    prefetch={item.prefetch}
                    onClick={onClose}
                    aria-current={isActive ? 'page' : undefined}
                    className={cn(
                      'block py-5 text-2xl font-bold text-center',
                      'hover:bg-muted/50 active:bg-muted',
                      isActive ? 'text-primary' : 'text-foreground',
                    )}
                  >
                    {item.label}
                  </Link>
                </div>
              )
            })}
          </nav>

          {/* Footer with social links */}
          <div
            className="px-6 py-6 motion-safe:animate-in fade-in-0 slide-in-from-bottom-4 duration-300"
            style={{
              animationDelay: `${navigationItems.length * 50 + 100}ms`,
              animationFillMode: 'backwards',
            }}
          >
            <div className="flex justify-center">
              <SocialLinks size="sm" />
            </div>
          </div>
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  )
}
