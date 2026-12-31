import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, ChevronDown, Sparkles } from 'lucide-react';
import LandingSections from './components/landing/LandingSections';

/**
 * Bimba AI — Luxury Obsidian & Gold Welcome Landing Page
 * -------------------------------------------------------
 * Pure obsidian black canvas with luminous silk-gold corner waves,
 * flanked sparkle emblem, metallic serif "BIMBA - AI" with horizontal lens flare,
 * italic serif "Reflect Your Best Self" with fading hairlines, and an obsidian-gold
 * illuminated pill CTA ("Enter Platform") encircled by a delicate golden orbital ring.
 *
 * Preserves existing LoadingScreen, auth logic, and routing callbacks untouched.
 */
const CORNER_PARTICLES = [
  { className: 'top-[23%] left-[7%] w-1.5 h-1.5 opacity-80', delay: 0 },
  { className: 'top-[13%] left-[21%] w-1 h-1 opacity-60', delay: 0.8 },
  { className: 'top-[32%] left-[12%] w-1 h-1 opacity-45', delay: 1.4 },
  { className: 'top-[7%] left-[31%] w-0.5 h-0.5 opacity-55', delay: 0.4 },
  { className: 'bottom-[24%] right-[7%] w-1.5 h-1.5 opacity-75', delay: 0.5 },
  { className: 'bottom-[15%] right-[16%] w-1 h-1 opacity-65', delay: 1.2 },
  { className: 'bottom-[11%] right-[28%] w-1 h-1 opacity-55', delay: 0.2 },
  { className: 'bottom-[34%] right-[4%] w-0.5 h-0.5 opacity-50', delay: 1.6 },
];

export default function LandingPage({ onNavigateToLogin, user, onNavigateToDashboard }) {
  const prefersReducedMotion = useReducedMotion();

  const handleGoToLogin = () => {
    if (onNavigateToLogin) {
      onNavigateToLogin();
    } else if (user && onNavigateToDashboard) {
      onNavigateToDashboard();
    } else {
      window.location.assign('/login');
    }
  };

  const handleScrollToExplore = () => {
    const el = document.getElementById('discover');
    if (el) {
      el.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth' });
    }
  };

  return (
    <main className="relative w-full bg-[#080705] text-white overflow-x-clip selection:bg-[#D9B43F] selection:text-[#050402]">
      {/* Hero Viewport Wrapper — Preserves Exact Obsidian & Gold Welcome Frame */}
      <section className="relative min-h-[100svh] min-h-[100dvh] w-full bg-[#030201] flex flex-col justify-between items-center overflow-hidden px-5 pt-[max(2.5rem,env(safe-area-inset-top,0px))] pb-6">
        {/* Deep Ambient Obsidian-to-Gold Corner Radiance (scoped to hero to avoid mobile overscroll voids) */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <div
            className="absolute -top-28 -left-24 w-[68vw] max-w-[560px] aspect-square rounded-full opacity-30 blur-[120px]"
            style={{
              background: 'radial-gradient(circle, #F5CF6A 0%, #8E6215 44%, transparent 72%)',
            }}
          />
          <div
            className="absolute -bottom-32 -right-24 w-[70vw] max-w-[580px] aspect-square rounded-full opacity-28 blur-[125px]"
            style={{
              background: 'radial-gradient(circle, #F4CC63 0%, #8B5F13 44%, transparent 72%)',
            }}
          />
          <div
            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[78vw] max-w-[740px] h-[360px] rounded-full opacity-[0.12] blur-[110px]"
            style={{
              background: 'radial-gradient(ellipse, #E5BC54 0%, #6A4910 50%, transparent 75%)',
            }}
          />
        </div>

      {/* Top-Left Luminous Gold Silk Ribbon Wave */}
      <motion.svg
        aria-hidden="true"
        viewBox="0 0 640 420"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="pointer-events-none absolute top-0 left-0 w-[86vw] max-w-[600px] h-auto"
        initial={prefersReducedMotion ? false : { opacity: 0.85, x: -4, y: -4 }}
        animate={
          prefersReducedMotion
            ? undefined
            : { opacity: [0.82, 0.98, 0.82], x: [-4, 4, -4], y: [-4, 2, -4] }
        }
        transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut' }}
      >
        <defs>
          <filter id="tlSilkBlur" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="14" />
          </filter>
          <filter id="tlCoreGlow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <linearGradient id="tlRibbonFill" x1="0" y1="0" x2="460" y2="260" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F5D376" stopOpacity="0.48" />
            <stop offset="40%" stopColor="#C99228" stopOpacity="0.22" />
            <stop offset="78%" stopColor="#7A5210" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#030201" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="tlFilamentBright" x1="-10" y1="210" x2="480" y2="-10" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#A9741A" stopOpacity="0.15" />
            <stop offset="28%" stopColor="#FFF0B6" stopOpacity="0.98" />
            <stop offset="56%" stopColor="#E5B64C" stopOpacity="0.88" />
            <stop offset="84%" stopColor="#9A6B18" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#3B2706" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="tlFilamentSoft" x1="-20" y1="280" x2="540" y2="10" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#C28D24" stopOpacity="0.08" />
            <stop offset="42%" stopColor="#F8DC84" stopOpacity="0.72" />
            <stop offset="78%" stopColor="#A87419" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#030201" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Soft Silk Aura */}
        <path
          d="M-30 230C45 140 120 112 205 110C295 108 355 58 430 -25L-30 -25Z"
          fill="url(#tlRibbonFill)"
          filter="url(#tlSilkBlur)"
        />
        <path
          d="M-15 190C52 104 136 122 225 96C315 70 368 20 415 -22"
          stroke="url(#tlFilamentBright)"
          strokeWidth="12"
          strokeLinecap="round"
          opacity="0.35"
          filter="url(#tlSilkBlur)"
        />
        {/* Crisp Luminous Silk Filaments */}
        <path
          d="M-20 198C48 112 132 124 222 96C312 68 370 18 418 -20"
          stroke="url(#tlFilamentBright)"
          strokeWidth="2.4"
          strokeLinecap="round"
          filter="url(#tlCoreGlow)"
        />
        <path
          d="M-24 242C58 140 150 112 248 106C346 100 412 52 478 -18"
          stroke="url(#tlFilamentSoft)"
          strokeWidth="1.25"
          strokeLinecap="round"
        />
        <path
          d="M-22 292C68 182 178 134 290 122C390 112 458 64 528 -12"
          stroke="url(#tlFilamentSoft)"
          strokeWidth="0.7"
          strokeLinecap="round"
          opacity="0.55"
        />
      </motion.svg>

      {/* Bottom-Right Luminous Gold Silk Ribbon Wave */}
      <motion.svg
        aria-hidden="true"
        viewBox="0 0 640 420"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="pointer-events-none absolute bottom-0 right-0 w-[86vw] max-w-[620px] h-auto"
        initial={prefersReducedMotion ? false : { opacity: 0.85, x: 4, y: 4 }}
        animate={
          prefersReducedMotion
            ? undefined
            : { opacity: [0.82, 0.98, 0.82], x: [4, -4, 4], y: [4, -2, 4] }
        }
        transition={{ duration: 12, repeat: Infinity, ease: 'easeInOut' }}
      >
        <defs>
          <filter id="brSilkBlur" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="14" />
          </filter>
          <filter id="brCoreGlow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <linearGradient id="brRibbonFill" x1="640" y1="420" x2="180" y2="150" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F5D376" stopOpacity="0.48" />
            <stop offset="42%" stopColor="#C99228" stopOpacity="0.22" />
            <stop offset="78%" stopColor="#7A5210" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#030201" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="brFilamentBright" x1="650" y1="210" x2="160" y2="430" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#A9741A" stopOpacity="0.18" />
            <stop offset="30%" stopColor="#FFF0B6" stopOpacity="0.98" />
            <stop offset="58%" stopColor="#E5B64C" stopOpacity="0.88" />
            <stop offset="84%" stopColor="#9A6B18" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#3B2706" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="brFilamentSoft" x1="660" y1="140" x2="100" y2="410" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#C28D24" stopOpacity="0.08" />
            <stop offset="44%" stopColor="#F8DC84" stopOpacity="0.72" />
            <stop offset="78%" stopColor="#A87419" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#030201" stopOpacity="0" />
          </linearGradient>
        </defs>

        <path
          d="M670 190C595 280 518 308 430 310C340 312 280 362 205 445L670 445Z"
          fill="url(#brRibbonFill)"
          filter="url(#brSilkBlur)"
        />
        <path
          d="M655 228C588 314 504 298 415 324C325 350 272 400 225 442"
          stroke="url(#brFilamentBright)"
          strokeWidth="12"
          strokeLinecap="round"
          opacity="0.35"
          filter="url(#brSilkBlur)"
        />
        <path
          d="M660 220C592 308 508 296 418 324C328 352 270 402 222 440"
          stroke="url(#brFilamentBright)"
          strokeWidth="2.4"
          strokeLinecap="round"
          filter="url(#brCoreGlow)"
        />
        <path
          d="M664 178C582 280 490 308 392 314C294 320 228 368 162 438"
          stroke="url(#brFilamentSoft)"
          strokeWidth="1.25"
          strokeLinecap="round"
        />
        <path
          d="M662 128C572 238 462 286 350 298C250 308 182 356 112 432"
          stroke="url(#brFilamentSoft)"
          strokeWidth="0.7"
          strokeLinecap="round"
          opacity="0.55"
        />
      </motion.svg>

      {/* Subtle Floating Golden Dust Sparks (scoped to hero) */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {CORNER_PARTICLES.map((p, idx) => (
          <motion.span
            key={idx}
            className={`absolute rounded-full bg-[#FFE8A3] shadow-[0_0_8px_rgba(255,220,130,0.85)] ${p.className}`}
            animate={
              prefersReducedMotion
                ? undefined
                : { opacity: [0.25, 0.9, 0.25], y: [0, -5, 0] }
            }
            transition={{ duration: 4.5 + idx * 0.4, delay: p.delay, repeat: Infinity, ease: 'easeInOut' }}
          />
        ))}
      </div>

      {/* Centered Hero Welcome Stack */}
      <div className="relative z-10 flex-1 w-full max-w-4xl flex flex-col justify-center items-center text-center py-8 sm:py-10">
        {/* Emblem Flanked by Fading Gold Hairlines */}
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          className="mb-7 sm:mb-9 flex items-center justify-center gap-4 sm:gap-5 w-full max-w-[320px] sm:max-w-[380px]"
        >
          <span
            aria-hidden="true"
            className="h-px flex-1 bg-gradient-to-r from-transparent to-[#DFB654]/75"
          />
          <div className="relative w-12 h-12 sm:w-[54px] sm:h-[54px] rounded-[14px] bg-[#0B0905]/90 border border-[#E5C15C]/65 flex items-center justify-center shadow-[0_0_24px_rgba(229,193,92,0.28),inset_0_0_12px_rgba(229,193,92,0.12)] shrink-0">
            <Sparkles className="w-5 h-5 sm:w-[22px] sm:h-[22px] text-[#F9E39A] drop-shadow-[0_0_8px_rgba(249,227,154,0.65)]" />
          </div>
          <span
            aria-hidden="true"
            className="h-px flex-1 bg-gradient-to-l from-transparent to-[#DFB654]/75"
          />
        </motion.div>

        {/* Main Heading: BIMBA - AI */}
        <motion.h1
          initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.85, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
          className="font-serif-heading font-semibold uppercase tracking-[0.14em] min-[390px]:tracking-[0.17em] sm:tracking-[0.2em] leading-[1.06] bg-clip-text text-transparent select-none"
          style={{
            fontSize: 'clamp(2.2rem, 8.6vw, 5.4rem)',
            backgroundImage:
              'linear-gradient(180deg, #FFF9DF 0%, #F5DA82 40%, #D9A534 78%, #AD7A18 100%)',
            filter: 'drop-shadow(0 8px 28px rgba(226, 179, 68, 0.28))',
          }}
        >
          BIMBA - AI
        </motion.h1>

        {/* Signature Horizontal Lens Flare Divider Beneath Heading */}
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, scaleX: 0.35 }}
          animate={{ opacity: 1, scaleX: 1 }}
          transition={{ duration: 0.75, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="relative mt-2.5 sm:mt-3 mb-5 sm:mb-6 w-full max-w-[300px] sm:max-w-[540px] h-5 flex items-center justify-center"
          aria-hidden="true"
        >
          <span className="absolute inset-x-0 h-px bg-gradient-to-r from-transparent via-[#EBC562]/85 to-transparent" />
          <span
            className="absolute w-32 sm:w-56 h-4 rounded-full blur-md opacity-80"
            style={{
              background:
                'radial-gradient(ellipse, rgba(255,232,150,0.95) 0%, rgba(217,165,52,0.45) 45%, transparent 78%)',
            }}
          />
          <span
            className="relative w-12 sm:w-16 h-[2px] rounded-full"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, #FFF7D6 50%, transparent 100%)',
              boxShadow: '0 0 14px rgba(255, 232, 150, 0.95)',
            }}
          />
        </motion.div>

        {/* Tagline: Reflect Your Best Self (Flanked by Fading Lines) */}
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.75, delay: 0.26, ease: [0.16, 1, 0.3, 1] }}
          className="flex items-center justify-center gap-3 sm:gap-4 w-full max-w-[320px] sm:max-w-[440px]"
        >
          <span
            aria-hidden="true"
            className="h-px flex-1 bg-gradient-to-r from-transparent to-[#DFB654]/55"
          />
          <p
            className="font-serif-heading italic text-[#F3EDDE] tracking-[0.04em] sm:tracking-[0.06em] leading-relaxed whitespace-nowrap"
            style={{ fontSize: 'clamp(1rem, 3.1vw, 1.48rem)' }}
          >
            Reflect Your Best Self
          </p>
          <span
            aria-hidden="true"
            className="h-px flex-1 bg-gradient-to-l from-transparent to-[#DFB654]/55"
          />
        </motion.div>

        {/* Illuminated Obsidian-Gold Pill CTA with Orbital Ring */}
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.75, delay: 0.38, ease: [0.16, 1, 0.3, 1] }}
          className="relative mt-11 sm:mt-14 inline-flex items-center justify-center w-full max-w-[320px] sm:max-w-none group/cta"
        >
          {/* Delicate Golden Orbital Ring */}
          <svg
            aria-hidden="true"
            viewBox="0 0 420 116"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="pointer-events-none absolute w-[124%] sm:w-[400px] max-w-[calc(100vw-24px)] h-auto opacity-75 group-hover/cta:opacity-100 transition-opacity duration-300"
          >
            <defs>
              <linearGradient id="ctaOrbit" x1="10" y1="68" x2="410" y2="48" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#8E6316" stopOpacity="0.1" />
                <stop offset="22%" stopColor="#F4D372" stopOpacity="0.82" />
                <stop offset="50%" stopColor="#FFF0B8" stopOpacity="0.28" />
                <stop offset="78%" stopColor="#F4D372" stopOpacity="0.82" />
                <stop offset="100%" stopColor="#8E6316" stopOpacity="0.1" />
              </linearGradient>
            </defs>
            <ellipse
              cx="210"
              cy="60"
              rx="196"
              ry="34"
              transform="rotate(-2.5 210 60)"
              stroke="url(#ctaOrbit)"
              strokeWidth="1"
            />
          </svg>

          {/* Outer Soft Golden Bloom Behind Pill */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute w-[92%] sm:w-[270px] h-16 rounded-full blur-2xl opacity-55 group-hover/cta:opacity-90 transition-opacity duration-300"
            style={{
              background:
                'radial-gradient(ellipse, rgba(247,208,98,0.58) 0%, rgba(190,136,28,0.34) 55%, transparent 78%)',
            }}
          />

          <motion.button
            type="button"
            onClick={handleGoToLogin}
            whileHover={prefersReducedMotion ? undefined : { y: -2 }}
            whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="relative overflow-hidden inline-flex items-center justify-between gap-4 min-h-[56px] w-full max-w-[276px] sm:w-[276px] pl-5 pr-2 rounded-full border border-[#F8DF8A]/80 text-white cursor-pointer transition-all duration-300 ease-out shadow-[0_0_26px_rgba(232,186,68,0.38),inset_0_0_24px_rgba(238,195,84,0.34)] hover:shadow-[0_0_40px_rgba(248,214,108,0.58),inset_0_0_28px_rgba(248,214,108,0.44)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F5DE93] focus-visible:ring-offset-2 focus-visible:ring-offset-[#030201] active:scale-[0.97]"
            style={{
              backgroundImage:
                'radial-gradient(ellipse at 50% 50%, rgba(28,21,9,0.92) 48%, rgba(182,132,32,0.55) 84%, rgba(248,219,122,0.88) 100%)',
            }}
          >
            {/* Subtle Light Sweep */}
            {!prefersReducedMotion && (
              <motion.span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-20 opacity-0 group-hover/cta:opacity-100 transition-opacity duration-300"
                style={{
                  background:
                    'linear-gradient(90deg, transparent 0%, rgba(255,246,204,0.36) 50%, transparent 100%)',
                }}
                animate={{ x: ['-10%', '320%'] }}
                transition={{
                  duration: 3.4,
                  repeat: Infinity,
                  repeatDelay: 2.2,
                  ease: 'easeInOut',
                }}
              />
            )}

            {/* Left Golden Star */}
            <Sparkles
              aria-hidden="true"
              className="relative z-10 w-4 h-4 text-[#FCE69B] drop-shadow-[0_0_8px_rgba(252,230,155,0.8)] shrink-0"
            />

            {/* Italic Editorial Label */}
            <span className="relative z-10 font-serif-heading italic text-[16px] sm:text-[17px] tracking-[0.04em] text-[#FAF5E6] whitespace-nowrap">
              Enter Platform
            </span>

            {/* Right Dark Circular Arrow Badge */}
            <span
              aria-hidden="true"
              className="relative z-10 inline-flex items-center justify-center w-10 h-10 rounded-full bg-[#090704]/92 border border-[#F6DD86]/75 text-[#FCE8A6] shadow-[0_0_12px_rgba(246,221,134,0.28)] transition-transform duration-300 ease-out group-hover/cta:translate-x-0.5 shrink-0"
            >
              <ArrowRight className="w-4 h-4 transition-transform duration-300 ease-out group-hover/cta:translate-x-0.5" />
            </span>
          </motion.button>

          {/* Bottom-Center Warm Starburst Glint on Pill Rim */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-1.5 w-24 h-3 rounded-full blur-md opacity-85"
            style={{
              background:
                'radial-gradient(ellipse, rgba(255,235,156,0.95) 0%, rgba(217,165,52,0.45) 55%, transparent 80%)',
            }}
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-[1px] w-10 h-[2px] rounded-full bg-gradient-to-r from-transparent via-[#FFF7D6] to-transparent shadow-[0_0_10px_#FFE89E]"
          />
        </motion.div>
      </div>

      {/* Section 1 — Scroll to Explore */}
      <motion.button
        type="button"
        onClick={handleScrollToExplore}
        aria-label="Scroll to explore"
        initial={prefersReducedMotion ? false : { opacity: 0 }}
        animate={prefersReducedMotion ? { opacity: 0.8 } : { opacity: [0.45, 0.92, 0.45] }}
        transition={
          prefersReducedMotion
            ? undefined
            : { duration: 3, repeat: Infinity, ease: 'easeInOut' }
        }
        className="relative z-10 inline-flex flex-col items-center gap-2 min-h-[44px] px-4 py-1 text-[#D6B45E] hover:text-[#F4DE9B] transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F4DE9B] rounded-lg"
      >
        <span className="text-[10px] font-medium uppercase tracking-[0.28em] text-[#A89C82]">
          Scroll to Explore
        </span>
        <span
          aria-hidden="true"
          className="w-px h-6 bg-gradient-to-b from-[#D6B45E]/80 to-[#D6B45E]/15"
        />
        <motion.span
          aria-hidden="true"
          animate={prefersReducedMotion ? undefined : { y: [0, 4, 0] }}
          transition={
            prefersReducedMotion
              ? undefined
              : { duration: 1.8, repeat: Infinity, ease: 'easeInOut' }
          }
          className="-mt-2 text-[#D6B45E]"
        >
          <ChevronDown className="w-4 h-4" />
        </motion.span>
      </motion.button>
      </section>

      {/* Sections 2–7: Discover, Features, Timeline, Brand Statement, Final CTA & Footer */}
      <LandingSections
        onGetStarted={handleGoToLogin}
        prefersReducedMotion={prefersReducedMotion}
      />
    </main>
  );
}
