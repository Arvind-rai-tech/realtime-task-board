import React, { useState } from 'react';
import { apiFetch } from '../api';
import type { User } from '../types';
import { Layout, Sun, Moon, Eye, EyeOff } from 'lucide-react';

interface Props {
  onAuthSuccess: (user: User, token: string) => void;
  darkMode: boolean;
  onToggleTheme: () => void;
}

export default function AuthScreen({ onAuthSuccess, darkMode, onToggleTheme }: Props) {
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [tokenRequested, setTokenRequested] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      if (mode === 'forgot') {
        if (!tokenRequested) {
          const res = await apiFetch('/api/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
          setTokenRequested(true);
          if (res.resetToken) setResetToken(res.resetToken);
          setSuccessMsg('One-time reset token generated (valid 15 mins). Enter new password below.');
          return;
        }
        await apiFetch('/api/auth/reset-password', { method: 'POST', body: JSON.stringify({ token: resetToken, newPassword: password }) });
        setSuccessMsg('Password reset successful! Please sign in now.');
        setMode('login'); setTokenRequested(false); setPassword('');
        return;
      }

      const path = mode === 'login' ? '/api/auth/login' : '/api/auth/signup';
      const payload = mode === 'login' ? { email, password } : { name, email, password };
      const data = await apiFetch(path, { method: 'POST', body: JSON.stringify(payload) });
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
      onAuthSuccess(data.user, data.token);
    } catch (err: any) {
      setError(err.message || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 p-4">
      <button onClick={onToggleTheme} className="fixed top-4 right-4 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm" title="Toggle Theme">
        {darkMode ? <Sun className="w-5 h-5 text-amber-400" /> : <Moon className="w-5 h-5 text-slate-700" />}
      </button>

      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="p-2.5 bg-indigo-600 rounded-xl text-white"><Layout className="w-6 h-6" /></div>
          <div>
            <h1 className="text-xl font-bold">SyncBoard</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">Real-Time Collaborative Task Board</p>
          </div>
        </div>

        <h2 className="text-lg font-semibold mb-4">
          {mode === 'login' ? 'Sign in to your account' : mode === 'signup' ? 'Create a new account' : 'Reset your password'}
        </h2>

        {error && <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-500 text-sm">{error}</div>}
        {successMsg && <div className="mb-4 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 text-sm">{successMsg}</div>}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'signup' && (
            <div>
              <label className="block text-xs font-medium mb-1 text-slate-500">Full Name</label>
              <input type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Arvind Rai" className="w-full px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm" />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium mb-1 text-slate-500">Email Address</label>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="owner@syncboard.dev" className="w-full px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm" />
          </div>

          {mode === 'forgot' && tokenRequested && (
            <div>
              <label className="block text-xs font-medium mb-1 text-slate-500">One-Time Reset Token</label>
              <input type="text" required value={resetToken} onChange={(e) => setResetToken(e.target.value)} className="w-full px-3.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-mono" />
            </div>
          )}

          {(mode !== 'forgot' || tokenRequested) && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-500">{mode === 'forgot' ? 'New Password (min 8 chars)' : 'Password'}</label>
                {mode === 'login' && (
                  <button type="button" onClick={() => { setMode('forgot'); setTokenRequested(false); setError(''); }} className="text-xs text-indigo-500 hover:underline">
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <input type={showPassword ? 'text' : 'password'} required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" className="w-full pl-3.5 pr-10 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm" />
                <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-2.5 text-slate-400">
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}

          <button type="submit" disabled={loading} className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-sm">
            {loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : mode === 'signup' ? 'Create Account' : tokenRequested ? 'Confirm New Password' : 'Get Reset Token'}
          </button>
        </form>

        <div className="mt-6 text-center text-sm text-slate-500">
          {mode === 'login' ? (
            <>Don't have an account? <button type="button" onClick={() => { setMode('signup'); setError(''); }} className="text-indigo-500 font-medium hover:underline">Sign Up</button></>
          ) : (
            <>Back to <button type="button" onClick={() => { setMode('login'); setTokenRequested(false); setError(''); }} className="text-indigo-500 font-medium hover:underline">Sign In</button></>
          )}
        </div>
      </div>
    </div>
  );
}
