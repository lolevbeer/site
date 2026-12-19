import { Poppins } from 'next/font/google'

export const poppins = Poppins({
  weight: ['400', '600', '700'],
  variable: '--font-poppins',
  subsets: ['latin'],
  display: 'swap',
  preload: true,
})
