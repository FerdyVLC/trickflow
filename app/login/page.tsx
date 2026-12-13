'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';
import { Header } from '@/components/ui';

function LoginForm() {
  const params = useSearchParams();
  const next = params.get('next') || '/';
  const router = useRouter();
  const { user } = useSession();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (user) router.replace(next); }, [user, next, router]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const { error } = await supabase().auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: `${window.location.origin}/login?next=${encodeURIComponent(next)}` },
    });
    if (error) setError(error.message); else setSent(true);
  }

  return (
    <main className="wrap"><div className="authbox card">
      {sent ? <p>Te hemos enviado un enlace a <b>{email}</b>. Ábrelo en este dispositivo para entrar.</p> : (
        <form onSubmit={send}>
          <label className="f" htmlFor="email" style={{ marginTop: 0 }}>Tu email</label>
          <input id="email" type="text" inputMode="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="nombre@club.es" required />
          <p className="hint" style={{ marginTop: 8 }}>Sin contraseña: te llega un enlace para entrar. Los jueces deben usar el email con el que el director les invitó.</p>
          {error && <p className="err">{error}</p>}
          <button className="btn y full" type="submit">Enviar enlace</button>
        </form>
      )}
    </div></main>
  );
}

export default function Login() {
  return <><Header title="Entrar" back="/" /><Suspense><LoginForm /></Suspense></>;
}
