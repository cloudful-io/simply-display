import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Simply Display',
    short_name: 'Display',
    // A paired tablet on /pair goes on to the display; an unpaired one gets a code.
    start_url: '/pair',
    display: 'fullscreen',
    background_color: '#000000',
    theme_color: '#000000',
    // PNGs for home screens (made from icon.svg); the maskable one keeps the artwork inside Android's safe zone.
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
    ],
  }
}
