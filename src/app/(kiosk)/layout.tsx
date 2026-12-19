import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { getBaseUrl } from '@/lib/utils/get-base-url'
import { DEFAULT_TITLE_TEMPLATE, NOINDEX_ROBOTS } from '@/lib/utils/seo'
import { poppins } from '../fonts'
import '../(frontend)/globals.css'

export const metadata: Metadata = {
  metadataBase: new URL(getBaseUrl()),
  title: { default: 'Lolev Beer', template: DEFAULT_TITLE_TEMPLATE },
  robots: NOINDEX_ROBOTS,
  icons: { icon: '/favicons/favicon-32x32.png' },
}

// Boards supply their own theme and location from the live display data.
export default function KioskLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className={`${poppins.variable} antialiased font-poppins`}>
        <main id="main-content" tabIndex={-1} className="h-screen outline-none">
          {children}
        </main>
      </body>
    </html>
  )
}
