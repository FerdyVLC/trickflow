'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';
import { Header, Logo } from '@/components/ui';

type Mode = 'login' | 'signup' | 'link' | 'forgot' | 'newpass';

const ERRORS: Record<string, string> = {
  'Invalid login credentials': 'Email o contraseña incorrectos.',
  'Email not confirmed': 'Aún no has confirmado tu email. Revisa tu correo y abre el enlace de confirmación.',
  'User already registered': 'Ya hay una cuenta con ese email. Entra con tu contraseña o recupérala.',
};
const es = (m: string) => ERRORS[m] ?? (m.includes('Password should be') ? 'La contraseña debe tener al menos 6 caracteres.' : m);

function LoginForm() {
  const params = useSearchParams();
  const next = params.get('next') || '/';
  const router = useRouter();
  const { user } = useSession();
  const [mode, setMode] = useState<Mode>(params.get('alta') ? 'signup' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Al volver del enlace de "recuperar contraseña", Supabase abre sesión y pide la nueva contraseña
  useEffect(() => {
    const { data } = supabase().auth.onAuthStateChange(e => { if (e === 'PASSWORD_RECOVERY') setMode('newpass'); });
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => { if (user && mode !== 'newpass') router.replace(next); }, [user, next, router, mode]);

  const redirect = () => `${window.location.origin}/login?next=${encodeURIComponent(next)}`;
  const go = (m: Mode) => { setMode(m); setError(null); setInfo(null); };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null); setInfo(null); setBusy(true);
    const sb = supabase().auth;
    const mail = email.trim();
    try {
      if (mode === 'login') {
        const { error } = await sb.signInWithPassword({ email: mail, password });
        if (error) throw error;
      } else if (mode === 'signup') {
        const { data, error } = await sb.signUp({ email: mail, password, options: { emailRedirectTo: redirect() } });
        if (error) throw error;
        if (!data.session) setInfo(`Cuenta creada. Te hemos enviado un email a ${mail} para confirmarla; después ya podrás entrar con tu contraseña.`);
      } else if (mode === 'link') {
        const { error } = await sb.signInWithOtp({ email: mail, options: { emailRedirectTo: redirect() } });
        if (error) throw error;
        setInfo(`Te hemos enviado un enlace a ${mail}. Ábrelo en este dispositivo para entrar.`);
      } else if (mode === 'forgot') {
        const { error } = await sb.resetPasswordForEmail(mail, { redirectTo: redirect() });
        if (error) throw error;
        setInfo(`Te hemos enviado un email a ${mail} para elegir una contraseña nueva.`);
      } else {
        const { error } = await sb.updateUser({ password });
        if (error) throw error;
        router.replace(next);
      }
    } catch (err) {
      setError(es((err as Error).message));
    } finally {
      setBusy(false);
    }
  }

  const needsPass = mode === 'login' || mode === 'signup' || mode === 'newpass';
  const label = { login: 'Entrar', signup: 'Crear cuenta', link: 'Enviar enlace', forgot: 'Enviar email', newpass: 'Guardar contraseña' }[mode];
  const title = { newpass: 'Elige tu nueva contraseña', forgot: 'Recuperar contraseña', link: 'Entrar con un enlace' } as Partial<Record<Mode, string>>;

  return (
    <main className="wrap"><div className="authbox">
      <div className="authlogo"><Logo /><h1>{title[mode] ?? (mode === 'signup' ? 'Crea tu cuenta' : 'Entra en TrickFlow')}</h1></div>
      <div className="card">
      {(mode === 'login' || mode === 'signup') && (
        <div className="seg">
          <button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => go('login')}>Entrar</button>
          <button type="button" className={mode === 'signup' ? 'on' : ''} onClick={() => go('signup')}>Crear cuenta</button>
        </div>
      )}
      <form onSubmit={submit}>
        {mode !== 'newpass' && <>
          <label className="f" htmlFor="email" style={{ marginTop: 0 }}>Tu email</label>
          <input id="email" type="text" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="nombre@club.es" required />
        </>}
        {needsPass && <>
          <label className="f" htmlFor="pw">{mode === 'login' ? 'Contraseña' : 'Contraseña (mínimo 6 caracteres)'}</label>
          <input id="pw" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={e => setPassword(e.target.value)} required minLength={6} />
        </>}
        {mode === 'signup' && <p className="hint" style={{ marginTop: 8 }}>Si eres juez, usa el email con el que el director te invitó y entrarás directamente en su evento.</p>}
        {error && <p className="err" role="alert" style={{ marginTop: 14 }}>{error}</p>}
        {info && <p className="note" role="status">{info}</p>}
        <button className="btn y full" type="submit" disabled={busy} style={{ marginTop: 18 }}>{busy ? 'Un momento…' : label}</button>
      </form>
      <p className="hint" style={{ marginTop: 14, textAlign: 'center' }}>
        {mode === 'login' && <><button type="button" className="lnk" onClick={() => go('forgot')}>¿Olvidaste la contraseña?</button><br /><button type="button" className="lnk" onClick={() => go('link')}>Entrar con un enlace por email</button></>}
        {(mode === 'link' || mode === 'forgot' || mode === 'signup') && <button type="button" className="lnk" onClick={() => go('login')}>Volver a entrar con contraseña</button>}
      </p>
      {mode === 'login' && <p className="hint" style={{ textAlign: 'center' }}>La sesión queda abierta en este dispositivo hasta que pulses «Salir» en Cuenta.</p>}
    </div></div></main>
  );
}

export default function Login() {
  return <><Header back="/" /><Suspense><LoginForm /></Suspense></>;
}
