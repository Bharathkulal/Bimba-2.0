import React from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Sparkles } from 'lucide-react';

/**
 * Bimba AI — Minimalist Black & Gold Welcome Landing Page
 * -------------------------------------------------------
 * Pure black (#050505) canvas with subtle metallic gold corner waves,
 * centered editorial serif branding ("BIMBA - AI" / "Reflect Your Best Self"),
 * and one bottom-centered gold pill CTA ("Go to Login Page →").
 *
 * Preserves existing LoadingScreen, auth logic, and routing callbacks untouched.
 */
export default function LandingPage({ onNavigateToLogin, user, onNavigateToDashboard }) {
  const handleGoToLogin = () => {
    if (onNavigateToLogin) {
      onNavigateToLogin();
    } else if (user && onNavigateToDashboard) {
      onNavigateToDashboard();
    } else {
      window.location.assign('/login');
    }
  };

  return (
    <main className="relative min-h-[100dvh] w-full bg-[#050505] text-white flex flex-col justify-between items-center overflow-hidden selection:bg-[#D9B43F] selection:text-[#050505]">
      {/* Subtle Ambient Gold Lighting */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div
          className="absolute -top-24 -left-24 w-[65vw] max-w-[520px] aspect-square rounded-full opacity-20 blur-[110px]"
          style={{
            background: 'radial-gradient(circle, #E8C96B 0%, #8C661A 45%, transparent 72%)',
          }}
        />
        <div
          className="absolute -bottom-28 -right-24 w-[70vw] max-w-[560px] aspect-square rounded-full opacity-20 blur-[120px]"
          style={{
            background: 'radial-gradient(circle, #F0D77A 0%, #9E741E 42%, transparent 72%)',
          }}
        />
        <div
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[80vw] max-w-[680px] aspect-square rounded-full opacity-[0.08] blur-[130px]"
          style={{
            background: 'radial-gradient(circle, #D4AF37 0%, transparent 65%)',
          }}
        />
      </div>

      {/* Top-Left Metallic Gold Corner Wave */}
      <motion.svg
        aria-hidden="true"
        viewBox="0 0 600 420"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="pointer-events-none absolute top-0 left-0 w-[85vw] max-w-[560px] h-auto opacity-90"
        initial={{ opacity: 0.72, x: -6, y: -4 }}
        animate={{ opacity: [0.72, 0.92, 0.72], x: [-6, 4, -6], y: [-4, 3, -4] }}
        transition={{ duration: 12, repeat: Infinity, ease: 'easeInOut' }}
      >
        <defs>
          <linearGradient id="goldWaveTL1" x1="0" y1="0" x2="540" y2="300" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#6E4F12" stopOpacity="0.1" />
            <stop offset="35%" stopColor="#D4AF37" stopOpacity="0.72" />
            <stop offset="58%" stopColor="#FFF0B8" stopOpacity="0.95" />
            <stop offset="82%" stopColor="#B88E18" stopOpacity="0.48" />
            <stop offset="100%" stopColor="#4F380A" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="goldWaveTL2" x1="0" y1="0" x2="480" y2="360" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#8F691A" stopOpacity="0.45" />
            <stop offset="45%" stopColor="#F5DC8B" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#B88E18" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="goldFillTL" x1="0" y1="0" x2="420" y2="260" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#D4AF37" stopOpacity="0.16" />
            <stop offset="55%" stopColor="#9E741E" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#050505" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d="M0 0H520C430 68 360 112 248 138C136 164 68 228 0 340V0Z"
          fill="url(#goldFillTL)"
        />
        <path
          d="M-20 198C62 126 154 118 258 92C362 66 436 28 504 -18"
          stroke="url(#goldWaveTL1)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M-24 236C72 152 164 148 272 122C380 96 456 54 548 -14"
          stroke="url(#goldWaveTL2)"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <path
          d="M-20 278C86 190 192 178 308 152C402 130 482 88 572 16"
          stroke="url(#goldWaveTL2)"
          strokeWidth="0.7"
          strokeLinecap="round"
          opacity="0.55"
        />
      </motion.svg>

      {/* Bottom-Right Metallic Gold Corner Wave */}
      <motion.svg
        aria-hidden="true"
        viewBox="0 0 600 420"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="pointer-events-none absolute bottom-0 right-0 w-[90vw] max-w-[600px] h-auto opacity-90"
        initial={{ opacity: 0.72, x: 6, y: 4 }}
        animate={{ opacity: [0.72, 0.94, 0.72], x: [6, -4, 6], y: [4, -3, 4] }}
        transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }}
      >
        <defs>
          <linearGradient id="goldWaveBR1" x1="600" y1="420" x2="60" y2="120" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#6E4F12" stopOpacity="0.12" />
            <stop offset="32%" stopColor="#D4AF37" stopOpacity="0.78" />
            <stop offset="56%" stopColor="#FFF0B8" stopOpacity="0.95" />
            <stop offset="80%" stopColor="#B88E18" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#4F380A" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="goldWaveBR2" x1="600" y1="420" x2="110" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#8F691A" stopOpacity="0.45" />
            <stop offset="48%" stopColor="#F5DC8B" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#B88E18" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="goldFillBR" x1="600" y1="420" x2="180" y2="160" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#D4AF37" stopOpacity="0.18" />
            <stop offset="55%" stopColor="#9E741E" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#050505" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d="M600 420H80C172 352 246 308 356 280C466 252 532 190 600 76V420Z"
          fill="url(#goldFillBR)"
        />
        <path
          d="M620 222C536 294 446 302 342 328C238 354 164 392 96 438"
          stroke="url(#goldWaveBR1)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M624 182C528 266 436 272 328 298C220 324 144 366 52 434"
          stroke="url(#goldWaveBR2)"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <path
          d="M620 142C514 230 408 242 292 268C198 290 118 332 28 404"
          stroke="url(#goldWaveBR2)"
          strokeWidth="0.7"
          strokeLinecap="round"
          opacity="0.55"
        />
      </motion.svg>

      {/* Top Breathing Spacer */}
      <div className="h-12 sm:h-16 shrink-0" aria-hidden="true" />

      {/* Center Welcome Branding */}
      <section className="relative z-10 w-full max-w-4xl px-5 sm:px-8 flex flex-col items-center text-center">
        {/* Minimal Bimba AI Emblem */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          className="mb-7 sm:mb-9 w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[#0D0C09]/90 border border-[#D4AF37]/45 flex items-center justify-center shadow-[0_0_32px_rgba(212,175,55,0.16)]"
        >
          <Sparkles className="w-5 h-5 sm:w-6 sm:h-6 text-[#EED072]" />
        </motion.div>

        {/* Main Heading: BIMBA - AI */}
        <motion.h1
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.85, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
          className="font-serif-heading font-semibold uppercase tracking-[0.12em] min-[390px]:tracking-[0.16em] sm:tracking-[0.22em] leading-[1.08] bg-clip-text text-transparent select-none"
          style={{
            fontSize: 'clamp(2.25rem, 8.8vw, 5.75rem)',
            backgroundImage:
              'linear-gradient(135deg, #FFF5D1 0%, #F0D475 30%, #D4AF37 62%, #A67C1E 100%)',
            filter: 'drop-shadow(0 6px 24px rgba(212, 175, 55, 0.18))',
          }}
        >
          BIMBA - AI
        </motion.h1>

        {/* Subtle Gold Divider */}
        <motion.div
          initial={{ opacity: 0, scaleX: 0.4 }}
          animate={{ opacity: 1, scaleX: 1 }}
          transition={{ duration: 0.7, delay: 0.25, ease: [0.16, 1, 0.3, 1] }}
          className="my-5 sm:my-7 h-px w-24 sm:w-32 bg-gradient-to-r from-transparent via-[#D4AF37]/75 to-transparent"
          aria-hidden="true"
        />

        {/* Tagline: Reflect Your Best Self */}
        <motion.p
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.75, delay: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="font-serif-heading italic text-[#E7D8B0]/85 tracking-[0.06em] sm:tracking-[0.09em] leading-relaxed"
          style={{
            fontSize: 'clamp(1rem, 3.2vw, 1.45rem)',
          }}
        >
          Reflect Your Best Self
        </motion.p>
      </section>

      {/* Bottom-Centered Pill CTA Button */}
      <motion.div
        initial={{ opacity: 0, y: 22 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.75, delay: 0.42, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 w-full flex justify-center px-5 pt-10 pb-[max(2.25rem,env(safe-area-inset-bottom))] sm:pb-14"
      >
        <motion.button
          type="button"
          onClick={handleGoToLogin}
          whileHover={{ scale: 1.03, y: -2 }}
          whileTap={{ scale: 0.97 }}
          className="group inline-flex items-center justify-center gap-2.5 min-h-[52px] w-full max-w-[290px] sm:w-auto sm:max-w-none px-8 sm:px-10 rounded-full text-[#050505] font-semibold text-[15px] sm:text-base tracking-wide cursor-pointer transition-shadow duration-300 shadow-[0_8px_32px_rgba(212,175,55,0.28)] hover:shadow-[0_12px_40px_rgba(240,215,122,0.42)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F0D77A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#050505]"
          style={{
            backgroundImage: 'linear-gradient(135deg, #F6E299 0%, #D9B43F 52%, #B88E18 100%)',
          }}
        >
          <span>Go to Login Page</span>
          <ArrowRight className="w-4 h-4 sm:w-[18px] sm:h-[18px] transition-transform duration-200 group-hover:translate-x-1 shrink-0" />
        </motion.button>
      </motion.div>
    </main>
  );
}
