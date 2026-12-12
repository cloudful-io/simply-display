import type { Metadata, Viewport } from 'next'
import PageViews from '@/components/PageViews'
import './globals.css'

export const metadata: Metadata = {
  title: 'Simply Display',
  description: 'Always-on photo frame with weather, calendar and lists',
  appleWebApp: { capable: true, statusBarStyle: 'black-translucent', title: 'Simply Display' },
  robots: { index: false, follow: false },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#000000',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        {process.env.NODE_ENV === 'production' ? <PageViews /> : null}
      </body>
    </html>
  )
}
