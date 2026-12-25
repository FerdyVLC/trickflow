import type { Metadata } from 'next';

// El ranking lleva nombres de personas que pueden ser menores: se ve con el enlace o desde la portada, pero no en los buscadores
export const metadata: Metadata = { robots: { index: false } };
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
