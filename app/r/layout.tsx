import type { Metadata } from 'next';

// Las fichas reúnen el historial de personas que pueden ser menores: se ven con el enlace, pero no en los buscadores
export const metadata: Metadata = { robots: { index: false } };
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
