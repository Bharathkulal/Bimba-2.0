import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Sparkles,
  ShieldCheck,
  GraduationCap,
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  AlertCircle,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import { clearSession, loginWithBackend, saveSession } from '../config/authConfig';

const PORTAL_META = {
  placement: {
    badge: 'Placement Officer Portal',
    title: 'Placement Cell Sign In',
    subtitle: 'Manage drives, companies, student eligibility, interviews, and campus analytics.',
    identifierLabel: 'Officer Email or Username',
    identifierPlaceholder: 'tpo@college.edu or tpo_bbhegde',
    submitLabel: 'Sign In to Placement Portal',
    icon: GraduationCap,
    highlights: [
      'Student directory & eligibility controls',
      'Company drives, rounds & interview scheduling',
      'Real-time placement reports & announcements',
    ],
    unauthorizedMessage:
      'Access denied. This account is not authorized for the Placement Officer Portal.',
    checkAccess: (user) =>
      Boolean(user && (user.rawRole === 'placement_officer' || user.role === 'placement_officer')),
    footerHint: 'Need student access instead?',
    footerLinkLabel: 'Go to Student Portal',
    footerLinkTo: '/login',
  },
  admin: {
    badge: 'Bimba AI Admin Panel',
    title: 'Administrator Sign In',
    subtitle: 'Platform-wide monitoring, user controls, AI gateway management, and security logs.',
    identifierLabel: 'Administrator Email or Username',
    identifierPlaceholder: 'admin@bimba.ai',
    submitLabel: 'Sign In to Admin Panel',
    icon: ShieldCheck,
    highlights: [
      'Centralized user, placement & resume oversight',
      'Gemini → Groq → OpenRouter AI gateway control',
      'Audit logs, settings & live session revocation',
    ],
    unauthorizedMessage:
      'Access denied. Administrator authorization is required for the Admin Panel.',
    checkAccess: (user) => {
      if (!user) return false;
      const role = String(user.rawRole || user.role || '').toLowerCase();
      if (role === 'admin' || role === 'super_admin') return true;
      return role === 'placement_officer' && Boolean(user.isPlatformAdmin);
    },
    footerHint: 'Placement Officer or Student?',
    footerLinkLabel: 'Student Login',
    footerLinkTo: '/login',
  },
};

export default function PortalLoginPage({ portal = 'admin', onLoginSuccess }) {
  const meta = PORTAL_META[portal] || PORTAL_META.admin;
  const PortalIcon = meta.icon;

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!identifier.trim() || !password) {
      setError('Please enter both your email/username and password.');
      return;
    }

    setSubmitting(true);
    try {
      const authResult = await loginWithBackend(identifier, password);
      if (!meta.checkAccess(authResult.user)) {
        clearSession();
        setError(meta.unauthorizedMessage);
        return;
      }
      saveSession(authResult, rememberMe);
      onLoginSuccess?.(authResult.user);
    } catch (err) {
      setError(err.message || 'Authentication failed. Please verify your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-slate-50 text-slate-900 flex flex-col justify-between overflow-x-clip">
      {/* Top bar */}
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5 sm:pt-7 flex items-center justify-between">
        <Link
          to="/"
          className="inline-flex items-center gap-2.5 group"
        >
          <div className="w-9 h-9 rounded-xl bg-orange-600 text-white flex items-center justify-center shadow-xs">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-slate-900 leading-none">
              Bimba AI
            </div>
            <div className="text-[10px] font-semibold uppercase tracking-widest text-orange-600 mt-1">
              {portal === 'placement' ? 'Placement Portal' : 'Admin Panel'}
            </div>
          </div>
        </Link>

        <Link
          to="/"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-600 hover:text-slate-900 hover:border-slate-300 transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Back to Student Home</span>
          <span className="sm:hidden">Home</span>
        </Link>
      </header>

      {/* Main Split Card */}
      <main className="w-full max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12 flex-1 flex items-center justify-center">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="w-full grid grid-cols-1 lg:grid-cols-12 bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden"
        >
          {/* Left Context Panel */}
          <div className="lg:col-span-5 bg-slate-900 text-white p-7 sm:p-9 flex flex-col justify-between gap-8">
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-orange-500/15 border border-orange-400/30 text-orange-300 text-[11px] font-semibold uppercase tracking-wider">
                <PortalIcon className="w-3.5 h-3.5" />
                {meta.badge}
              </div>

              <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight leading-snug">
                {meta.title}
              </h1>

              <p className="text-sm text-slate-300 leading-relaxed">
                {meta.subtitle}
              </p>
            </div>

            <ul className="space-y-3 text-xs text-slate-300">
              {meta.highlights.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-orange-400 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <div className="pt-4 border-t border-slate-800 text-[11px] text-slate-400">
              Authorized accounts only. All sign-in attempts are logged for platform security.
            </div>
          </div>

          {/* Right Form Panel */}
          <div className="lg:col-span-7 p-7 sm:p-10 flex flex-col justify-center">
            <div className="mb-6">
              <h2 className="text-lg font-bold text-slate-900">Sign in to your account</h2>
              <p className="text-xs text-slate-500 mt-1">
                Enter your authorized credentials to continue.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-5 px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2 text-xs text-red-700"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor={`${portal}-identifier`}
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  {meta.identifierLabel}
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id={`${portal}-identifier`}
                    type="text"
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={meta.identifierPlaceholder}
                    className="w-full h-11 pl-10 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15 transition"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor={`${portal}-password`}
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id={`${portal}-password`}
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full h-11 pl-10 pr-10 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs pt-0.5">
                <label className="inline-flex items-center gap-2 text-slate-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 accent-orange-600 cursor-pointer"
                  />
                  Keep me signed in
                </label>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-60 transition cursor-pointer shadow-xs"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Verifying...
                  </>
                ) : (
                  <>
                    {meta.submitLabel}
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>{meta.footerHint}</span>
              <Link
                to={meta.footerLinkTo}
                className="font-semibold text-orange-600 hover:text-orange-700 hover:underline"
              >
                {meta.footerLinkLabel}
              </Link>
            </div>
          </div>
        </motion.div>
      </main>

      <footer className="w-full py-4 text-center text-[11px] text-slate-400">
        Bimba AI 2.0 · Secure JWT Portal Authentication
      </footer>
    </div>
  );
}
