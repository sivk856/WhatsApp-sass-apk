import React, { useState } from 'react';
import { MessageSquare, ShieldCheck, ArrowRight, Loader2, Lock, Mail, User, Building2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getErrorMessage } from '../lib/api';
import { PWAInstallButton } from './PWAInstallButton';

export function AuthScreen() {
  const { authStatus, bootstrapAdmin, login, registerWorkspace } = useAuth();
  const isBootstrap = Boolean(authStatus?.needsBootstrap);
  const [mode, setMode] = useState<'login' | 'register'>('login');

  const [name, setName] = useState('');
  const [businessName, setBusinessName] = useState('WA Cloud Workspace');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (isBootstrap) {
        await bootstrapAdmin({ name, email, password, businessName });
      } else if (mode === 'register') {
        await registerWorkspace({ name, email, password, businessName });
      } else {
        await login({ email, password });
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-gray-100 flex items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute -top-32 -left-32 w-96 h-96 bg-[#25D366]/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-[#25D366]/5 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md relative z-10 space-y-6">
        <div className="text-center space-y-3">
          <div className="w-14 h-14 mx-auto bg-[#25D366] rounded-2xl flex items-center justify-center shadow-xl shadow-[#25D366]/20">
            <MessageSquare className="w-8 h-8 text-black" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white tracking-tight">WhatsApp Cloud Manager</h1>
            <p className="text-sm text-gray-400 mt-1">
              {isBootstrap
                ? 'First-run setup: create your owner administrator account'
                : mode === 'register'
                ? 'Start your business workspace on a free trial'
                : 'Sign in to access your inbox, CRM, and campaigns'}
            </p>
          </div>
        </div>

        <div className="bg-[#141414] border border-[#2a2a2a] rounded-3xl p-6 sm:p-8 shadow-2xl space-y-5">
          {!isBootstrap && (
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#0a0a0a] rounded-xl border border-[#2a2a2a]">
              <button
                type="button"
                onClick={() => { setMode('login'); setError(null); }}
                className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                  mode === 'login' ? 'bg-[#25D366] text-black' : 'text-gray-400 hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => { setMode('register'); setError(null); }}
                className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                  mode === 'register' ? 'bg-[#25D366] text-black' : 'text-gray-400 hover:text-white'
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {isBootstrap && (
            <div className="flex items-start gap-2.5 bg-[#25D366]/10 border border-[#25D366]/25 rounded-xl p-3.5 text-xs text-[#a3f5c2]">
              <ShieldCheck className="w-4 h-4 text-[#25D366] shrink-0 mt-0.5" />
              <p>
                This one-time setup claims the <strong>Super Admin</strong> account and unlocks both the Reseller Admin Panel and Customer Workspace.
              </p>
            </div>
          )}

          {error && (
            <div className="bg-red-500/10 border border-red-500/30 rounded-xl px-4 py-3 text-xs text-red-200">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {(isBootstrap || mode === 'register') && (
              <>
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">Full Name</label>
                  <div className="relative">
                    <User className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g., Siv Kumar"
                      className="w-full bg-[#0a0a0a] border border-[#2a2a2a] rounded-xl py-3 pl-10 pr-4 text-sm text-white focus:outline-none focus:border-[#25D366]/60"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">Business / Workspace</label>
                  <div className="relative">
                    <Building2 className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="e.g., My Agency Pvt Ltd"
                      className="w-full bg-[#0a0a0a] border border-[#2a2a2a] rounded-xl py-3 pl-10 pr-4 text-sm text-white focus:outline-none focus:border-[#25D366]/60"
                    />
                  </div>
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">Email Address</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required={!authStatus?.envPasscodeConfigured}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="w-full bg-[#0a0a0a] border border-[#2a2a2a] rounded-xl py-3 pl-10 pr-4 text-sm text-white focus:outline-none focus:border-[#25D366]/60"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">
                {isBootstrap || mode === 'register' ? 'Password (min 8 chars)' : 'Password'}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={isBootstrap || mode === 'register' ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-[#0a0a0a] border border-[#2a2a2a] rounded-xl py-3 pl-10 pr-4 text-sm text-white focus:outline-none focus:border-[#25D366]/60"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-[#25D366] hover:bg-[#25D366]/90 disabled:opacity-60 text-black font-bold py-3.5 rounded-xl flex items-center justify-center gap-2 transition-all shadow-lg shadow-[#25D366]/15 cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <span>
                    {isBootstrap
                      ? 'Create Owner Account'
                      : mode === 'register'
                      ? 'Launch Workspace'
                      : 'Sign In'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <PWAInstallButton />
        </div>
      </div>
    </div>
  );
}
