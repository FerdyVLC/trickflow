import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Toaster } from '@/components/ui';

export const metadata: Metadata = {
  title: 'TrickFlow',
  description: 'Organiza y juzga competiciones de roller freestyle, scooter y skate con resultados en vivo.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#ffd23f' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Anton&family=Inter:wght@400;600;800&display=swap" rel="stylesheet" />
        <style>{`:root{--font-body:Inter}`}</style>
      </head>
      <body>{children}<Toaster /></body>
    </html>
  );
}
