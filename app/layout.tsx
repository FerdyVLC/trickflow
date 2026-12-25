import type { Metadata, Viewport } from 'next';
import { Barlow, Barlow_Condensed } from 'next/font/google';
import './globals.css';
import { Toaster } from '@/components/ui';

const body = Barlow({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-body', display: 'swap' });
const head = Barlow_Condensed({ subsets: ['latin'], weight: ['600', '700'], variable: '--font-head', display: 'swap' });
const logo = Barlow_Condensed({ subsets: ['latin'], weight: '700', style: 'italic', variable: '--font-logo', display: 'swap' });

export const metadata: Metadata = {
  title: 'TrickFlow',
  description: 'Organiza y juzga competiciones de roller freestyle, scooter y skate con resultados en vivo.',
  applicationName: 'TrickFlow',
  appleWebApp: { capable: true, title: 'TrickFlow', statusBarStyle: 'default' },
  formatDetection: { telephone: false },
};
export const viewport: Viewport = {
  width: 'device-width', initialScale: 1, viewportFit: 'cover',
  themeColor: [{ media: '(prefers-color-scheme: light)', color: '#eef1ef' }, { media: '(prefers-color-scheme: dark)', color: '#0f1412' }],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="es" className={`${body.variable} ${head.variable} ${logo.variable}`}><body>{children}<Toaster /></body></html>;
}
