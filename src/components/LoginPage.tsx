/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  GraduationCap,
  Mail,
  Lock,
  Eye,
  EyeOff,
  LogIn,
  ArrowLeft,
  ShieldCheck,
  Users,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { User, UserRole } from '../types';

const TEAL = '#0D2840';
const AMBER = '#FFAE00';

interface LoginPageProps {
  users: User[];
  /** Optional role preselected from the landing page CTA */
  preselectedRole?: UserRole;
  onLogin: (user: User, rememberMe: boolean) => void;
  onBackToLanding: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  users,
  preselectedRole,
  onLogin,
  onBackToLanding,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [roleTab, setRoleTab] = useState<UserRole>(preselectedRole ?? 'admin');
  const [rememberMe, setRememberMe] = useState(true);
  const [csrfToken, setCsrfToken] = useState('');

  // Load CSRF token on mount
  React.useEffect(() => {
    const token = sessionStorage.getItem('csrf_token') || '';
    setCsrfToken(token);
  }, []);

  // Validate email format
  const isValidEmail = (email: string): boolean => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email) && email.length <= 255;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim().toLowerCase();
    
    // Validation
    if (!trimmedEmail) {
      setError('Please enter your staff email address.');
      return;
    }
    
    if (!isValidEmail(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    if (password.length < 6) {
      setError('Password appears invalid.');
      return;
    }

    setIsSubmitting(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({ 
          email: trimmedEmail, 
          password,
          timestamp: Date.now(),
        }),
      });

      if (res.ok) {
        const data = await res.json();
        // Server returns user object with token; store token for future requests
        if (data.token) {
          sessionStorage.setItem('auth_token', data.token);
        }
        setIsSubmitting(false);
        onLogin(data, rememberMe);
      } else {
        const data = await res.json().catch(() => ({ error: 'Invalid credentials.' }));
        setIsSubmitting(false);
        // Generic error message
        setError(data.error || 'Invalid email or password.');
      }
    } catch (err) {
      setIsSubmitting(false);
      // Server error; do not fall back to local matching
      setError('Unable to reach the server. Please check your connection and try again.');
      console.error('Login fetch error:', err);
    }
  };

  return (
    <div
      className="min-h-screen w-full flex flex-col lg:flex-row font-sans antialiased"
      style={{ backgroundColor: TEAL }}
    >
      {/* ---- Left branding panel (desktop) ---- */}
      <div className="relative hidden lg:flex lg:w-1/2 flex-col justify-between overflow-hidden p-12 text-white">
        {/* Decorative blobs */}
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          <div className="absolute -left-32 top-24 h-80 w-80 rounded-full bg-blue-400/10 blur-3xl" />
          <div className="absolute right-0 bottom-0 h-[420px] w-[420px] rounded-full bg-sky-300/10 blur-3xl" />
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#FFAE00]/60 to-transparent" />
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-sm font-semibold text-sky-100 transition-colors hover:bg-white/10"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Website
          </button>
        </div>

        <div className="relative max-w-md space-y-6">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-300/30 to-blue-500/20 ring-1 ring-white/20">
            <GraduationCap className="h-9 w-9" style={{ color: AMBER }} aria-hidden="true" />
          </div>
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight">
            PCEA St Andrews
            <span className="block text-sky-300">Kindergarten Portal</span>
          </h1>
          <p className="text-base leading-relaxed text-sky-100/80">
            Staff access to enrolment, CBC grading, fee management, timetables,
            report cards, and the school calendar — all in one secure system.
          </p>
          <div className="flex items-center gap-2 text-sm font-semibold text-sky-300">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            Authorised staff only · Encrypted session
          </div>
        </div>

        <p className="relative text-xs text-sky-100/50">
          © {new Date().getFullYear()} PCEA St Andrews Kindergarten · kindergarten.pceastandrews.org
        </p>
      </div>

      {/* ---- Right form panel ---- */}
      <div className="flex flex-1 items-center justify-center bg-slate-50 dark:bg-slate-900 p-4 sm:p-8 lg:rounded-l-[3rem]">
        <div className="w-full max-w-md">
          {/* Mobile back link + logo */}
          <div className="mb-8 flex items-center justify-between lg:hidden">
            <button
              type="button"
              onClick={onBackToLanding}
              className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back
            </button>
            <div
              className="flex h-10 w-10 items-center justify-center rounded-xl"
              style={{ backgroundColor: TEAL }}
            >
              <GraduationCap className="h-6 w-6" style={{ color: AMBER }} aria-hidden="true" />
            </div>
          </div>

          <div className="mb-8">
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Staff Sign In
            </h2>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              Sign in to access the school management system.
            </p>
          </div>

          {/* Role tabs */}
          <div className="mb-6 grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 dark:bg-slate-800 p-1.5" role="tablist">
            {(['admin', 'teacher'] as UserRole[]).map((role) => (
              <button
                key={role}
                type="button"
                role="tab"
                aria-selected={roleTab === role}
                onClick={() => setRoleTab(role)}
                className={`flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-all ${
                  roleTab === role
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm ring-1 ring-slate-200 dark:ring-slate-600'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                }`}
              >
                {role === 'admin' ? (
                  <ShieldCheck className="h-4 w-4 text-sky-600" aria-hidden="true" />
                ) : (
                  <Users className="h-4 w-4 text-sky-600" aria-hidden="true" />
                )}
                {role === 'admin' ? 'Administrator' : 'Teacher'}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {/* Email */}
            <div>
              <label htmlFor="login-email" className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                Staff Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setError(null); }}
                  placeholder="you@pceastandrews.org"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 py-3 pl-10 pr-4 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 outline-none ring-sky-500/30 transition focus:border-sky-500 focus:ring-4"
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="login-password" className="block text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => setError('Please contact the system administrator to reset your password.')}
                  className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:text-sky-800 dark:hover:text-sky-300 hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => { setPassword(e.target.value); setError(null); }}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 py-3 pl-10 pr-11 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 outline-none ring-sky-500/30 transition focus:border-sky-500 focus:ring-4"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 dark:text-slate-500 transition-colors hover:text-slate-600 dark:hover:text-slate-300"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                </button>
              </div>
            </div>

            {/* Remember Me */}
            <div className="flex items-center gap-2">
              <input
                id="remember-me"
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-sky-600 focus:ring-sky-500 cursor-pointer accent-sky-600"
              />
              <label htmlFor="remember-me" className="text-sm text-slate-600 dark:text-slate-300 select-none cursor-pointer">
                Remember me
              </label>
            </div>

            {/* Error banner */}
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-sm font-semibold text-red-700 dark:text-red-300"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                {error}
              </div>
            )}

            {/* Submit */}
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3.5 text-sm font-bold text-white shadow-lg shadow-blue-900/20 transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-70"
              style={{ backgroundColor: TEAL }}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Signing in…
                </>
              ) : (
                <>
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  Sign In
                </>
              )}
            </button>
          </form>


        </div>
      </div>
    </div>
  );
};
