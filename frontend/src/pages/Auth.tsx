import { useState } from 'react';
import type { FormEvent } from 'react';
import { Boxes } from 'lucide-react';
import { api, errorText, setToken } from '../api';
import type { User } from '../types';
import { Field, Notice } from '../ui';

export default function Auth({ onLogin }: { onLogin: (u: User) => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [form, setForm] = useState({ organisationName: '', name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const body = mode === 'login' ? { email: form.email, password: form.password } : form;
      const r = await api<{ token: string; user: User }>(`/auth/${mode}`, { body });
      setToken(r.token);
      onLogin(r.user);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <form className="auth-card" onSubmit={submit}>
        <div className="brand dark">
          <div className="brand-mark"><Boxes size={22} /></div>
          <div><b>StockRoom</b><small>Inventory Core</small></div>
        </div>
        <h2>{mode === 'login' ? 'Log in to your organisation' : 'Create your organisation'}</h2>
        {error && <Notice kind="error">{error}</Notice>}
        {mode === 'register' && (
          <>
            <Field label="Organisation name"><input value={form.organisationName} onChange={set('organisationName')} required minLength={2} /></Field>
            <Field label="Your name"><input value={form.name} onChange={set('name')} required minLength={2} /></Field>
          </>
        )}
        <Field label="Email"><input type="email" value={form.email} onChange={set('email')} required autoComplete="email" /></Field>
        <Field label="Password" hint={mode === 'register' ? 'At least 8 characters' : undefined}>
          <input type="password" value={form.password} onChange={set('password')} required minLength={mode === 'register' ? 8 : 1} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
        </Field>
        <button className="primary" disabled={busy}>{busy ? 'Please wait...' : mode === 'login' ? 'Log in' : 'Create organisation'}</button>
        <button type="button" className="link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}>
          {mode === 'login' ? 'New here? Create an organisation' : 'Already registered? Log in'}
        </button>
      </form>
    </div>
  );
}
