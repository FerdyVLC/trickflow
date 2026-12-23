import type { Metadata, Viewport } from 'next';
import { Archivo } from 'next/font/google';
import './globals.css';
import { Toaster } from '@/components/ui';

const archivo = Archivo({ subsets: ['latin'], axes: ['wdth'], variable: '--font-body', display: 'swap' });

export const metadata: Metadata = {
  title: 'TrickFlow',
  description: 'Organiza y juzga competiciones de roller freestyle, scooter y skate con resultados en vivo.',
  applicationName: 'TrickFlow',
  appleWebApp: { capable: true, title: 'TrickFlow', statusBarStyle: 'default' },
  formatDetection: { telephone: false },
};
export const viewport: Viewport = {
  width: 'device-width', initialScale: 1, viewportFit: 'cover',
  themeColor: [{ media: '(prefers-color-scheme: light)', color: '#f2f2ef' }, { media: '(prefers-color-scheme: dark)', color: '#0e0e0e' }],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="es" className={archivo.variable}><body>{children}<Toaster /></body></html>;
}
