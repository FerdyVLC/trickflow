import type { Metadata } from 'next';

// Las pantallas de un evento llevan nombres de personas que pueden ser menores: no salen en los buscadores
export const metadata: Metadata = { robots: { index: false } };
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
