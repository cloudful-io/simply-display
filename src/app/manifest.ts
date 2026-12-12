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
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
  }
}
