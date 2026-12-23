import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/', name: 'TrickFlow', short_name: 'TrickFlow', lang: 'es', start_url: '/', scope: '/', display: 'standalone',
    description: 'Organiza y juzga competiciones de roller freestyle, scooter y skate con resultados en vivo.',
    background_color: '#141414', theme_color: '#f2f2ef',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
