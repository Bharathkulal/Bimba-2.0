import React from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Compass,
  FileText,
  Gauge,
  Sparkles,
  TrendingUp,
} from 'lucide-react';

const FEATURES = [
  {
    title: 'AI Resume Builder',
    description: 'Create a professional ATS-friendly resume.',
    icon: FileText,
  },
  {
    title: 'ATS Score Analysis',
    description: 'Understand and improve your resume score.',
    icon: Gauge,
  },
  {
    title: 'AI Job Matching',
    description: 'Discover jobs that match your skills.',
    icon: Compass,
  },
  {
    title: 'Skill Gap Analysis',
    description: 'Find the skills you need to grow.',
    icon: TrendingUp,
  },
];

const STEPS = [
  {
    number: '01',
    title: 'Upload Your Resume',
    description: 'Let AI understand your profile.',
  },
  {
    number: '02',
    title: 'Analyze & Improve',
    description: 'Improve your resume and ATS score.',
  },
  {
    number: '03',
    title: 'Discover Opportunities',
    description: 'Find relevant jobs and internships.',
  },
  {
    number: '04',
    title: 'Build Your Future',
    description: 'Track applications and career progress.',
  },
];

const FADE_UP = {
  hidden: { opacity: 0, y: 20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.65, ease: [0.16, 1, 0.3, 1] },
  },
};

export default function LandingSections({ onGetStarted, prefersReducedMotion }) {
  const revealProps = prefersReducedMotion
    ? {}
    : {
        variants: FADE_UP,
        initial: 'hidden',
        whileInView: 'visible',
        viewport: { once: true, amount: 0.18 },
      };

  return (
    <div className="relative z-10 w-full bg-[#080705] text-[#F5F0E5]">
      {/* Soft gradient bridge from pure obsidian hero (#030201) into #080705 */}
      <div
        aria-hidden="true"
        className="w-full h-16 sm:h-24 bg-gradient-to-b from-[#030201] to-[#080705] -mt-px"
      />

      {/* Section 2 — Discover Your Future */}
      <section
        id="discover"
        aria-labelledby="discover-heading"
        className="relative px-5 sm:px-8 pt-6 pb-16 sm:pt-12 sm:pb-24"
      >
        <motion.div
          {...revealProps}
          className="max-w-3xl mx-auto text-center"
        >
          <div
            aria-hidden="true"
            className="flex items-center justify-center gap-3 max-w-[220px] mx-auto mb-6"
          >
            <span className="h-px flex-1 bg-gradient-to-r from-transparent to-[#D6B45E]/60" />
            <span className="w-1.5 h-1.5 rounded-full bg-[#F4DE9B] shadow-[0_0_8px_rgba(244,222,155,0.75)]" />
            <span className="h-px flex-1 bg-gradient-to-l from-transparent to-[#D6B45E]/60" />
          </div>

          <h2
            id="discover-heading"
            className="font-serif-heading font-semibold tracking-tight text-[#F5F0E5] leading-[1.15]"
            style={{ fontSize: 'clamp(1.85rem, 6vw, 3.35rem)' }}
          >
            Discover{' '}
            <span
              className="italic font-normal bg-clip-text text-transparent"
              style={{
                backgroundImage:
                  'linear-gradient(135deg, #FFF3C4 0%, #F4DE9B 40%, #D6B45E 100%)',
              }}
            >
              Your Future.
            </span>
          </h2>

          <p className="mt-4 sm:mt-5 text-sm sm:text-base md:text-lg text-[#A89C82] leading-relaxed max-w-xl mx-auto">
            Your AI-powered journey from resume to your dream career starts here.
          </p>

          <div
            aria-hidden="true"
            className="mt-10 sm:mt-12 mx-auto h-px w-full max-w-md bg-gradient-to-r from-transparent via-[#D6B45E]/35 to-transparent"
          />
        </motion.div>
      </section>

      {/* Section 3 — One Platform. Endless Possibilities. */}
      <section
        aria-labelledby="features-heading"
        className="relative px-5 sm:px-8 py-14 sm:py-20"
      >
        <div className="max-w-6xl mx-auto">
          <motion.div {...revealProps} className="text-center mb-10 sm:mb-14">
            <p className="text-[11px] font-medium uppercase tracking-[0.26em] text-[#D6B45E] mb-3">
              Capabilities
            </p>
            <h2
              id="features-heading"
              className="font-serif-heading font-semibold text-[#F5F0E5] leading-[1.18]"
              style={{ fontSize: 'clamp(1.55rem, 4.8vw, 2.75rem)' }}
            >
              One Platform.{' '}
              <span className="italic font-normal text-[#F4DE9B]">
                Endless Possibilities.
              </span>
            </h2>
          </motion.div>

          <div className="grid grid-cols-1 min-[380px]:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-5">
            {FEATURES.map((feature, idx) => {
              const Icon = feature.icon;
              return (
                <motion.article
                  key={feature.title}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
                  whileInView={prefersReducedMotion ? undefined : { opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.15 }}
                  transition={{
                    duration: 0.55,
                    delay: prefersReducedMotion ? 0 : idx * 0.08,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="group relative rounded-2xl border border-[#D6B45E]/20 bg-[#12100B]/80 backdrop-blur-md p-4 sm:p-6 overflow-hidden transition-colors duration-300 hover:border-[#D6B45E]/45 min-w-0"
                >
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 opacity-60 group-hover:opacity-100 transition-opacity duration-300"
                    style={{
                      background:
                        'radial-gradient(120% 80% at 0% 0%, rgba(214,180,94,0.12) 0%, transparent 60%)',
                    }}
                  />
                  <div className="relative z-10 flex flex-col h-full">
                    <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#0B0905] border border-[#D6B45E]/35 flex items-center justify-center text-[#F4DE9B] mb-4 shrink-0 shadow-[0_0_16px_rgba(214,180,94,0.14)]">
                      <Icon className="w-5 h-5" strokeWidth={1.7} />
                    </div>
                    <h3 className="font-serif-heading text-[15px] sm:text-lg font-medium text-[#F5F0E5] leading-snug">
                      {feature.title}
                    </h3>
                    <p className="mt-2 text-xs sm:text-sm text-[#A89C82] leading-relaxed">
                      {feature.description}
                    </p>
                  </div>
                </motion.article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 4 — How Bimba AI Works */}
      <section
        aria-labelledby="how-it-works-heading"
        className="relative px-5 sm:px-8 py-14 sm:py-22"
      >
        <div className="max-w-5xl mx-auto">
          <motion.div {...revealProps} className="text-center mb-10 sm:mb-14">
            <p className="text-[11px] font-medium uppercase tracking-[0.26em] text-[#D6B45E] mb-3">
              How Bimba AI Works
            </p>
            <h2
              id="how-it-works-heading"
              className="font-serif-heading font-semibold text-[#F5F0E5] leading-[1.18]"
              style={{ fontSize: 'clamp(1.6rem, 4.8vw, 2.75rem)' }}
            >
              From Resume to{' '}
              <span className="italic font-normal text-[#F4DE9B]">Career.</span>
            </h2>
          </motion.div>

          {/* Mobile/Tablet Vertical Timeline & Desktop Horizontal Timeline */}
          <div className="relative">
            {/* Desktop horizontal connecting gold line */}
            <div
              aria-hidden="true"
              className="hidden lg:block absolute top-[23px] left-[8%] right-[8%] h-px bg-gradient-to-r from-[#D6B45E]/15 via-[#D6B45E]/55 to-[#D6B45E]/15"
            />
            {/* Mobile vertical connecting gold line */}
            <div
              aria-hidden="true"
              className="lg:hidden absolute left-[22px] top-6 bottom-6 w-px bg-gradient-to-b from-[#D6B45E]/55 via-[#D6B45E]/35 to-transparent"
            />

            <ol className="grid grid-cols-1 lg:grid-cols-4 gap-6 sm:gap-8 lg:gap-5">
              {STEPS.map((step, idx) => (
                <motion.li
                  key={step.number}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
                  whileInView={prefersReducedMotion ? undefined : { opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{
                    duration: 0.5,
                    delay: prefersReducedMotion ? 0 : idx * 0.08,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="relative flex lg:flex-col items-start lg:items-center lg:text-center gap-4 lg:gap-0 min-w-0"
                >
                  <div className="relative z-10 w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-[#12100B] border border-[#D6B45E]/55 flex items-center justify-center shrink-0 shadow-[0_0_20px_rgba(214,180,94,0.18)] lg:mb-5">
                    <span className="font-serif-heading text-xs sm:text-sm font-semibold tracking-wider text-[#F4DE9B]">
                      {step.number}
                    </span>
                  </div>
                  <div className="pt-1 lg:pt-0 min-w-0">
                    <h3 className="font-serif-heading text-base sm:text-lg font-medium text-[#F5F0E5] leading-snug">
                      {step.title}
                    </h3>
                    <p className="mt-1.5 text-xs sm:text-sm text-[#A89C82] leading-relaxed max-w-xs lg:mx-auto">
                      {step.description}
                    </p>
                  </div>
                </motion.li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* Section 5 — Brand Statement */}
      <section
        aria-labelledby="statement-heading"
        className="relative px-5 sm:px-8 py-16 sm:py-24 overflow-hidden"
      >
        {/* Lightweight CSS/SVG abstract golden reflection arcs */}
        <svg
          aria-hidden="true"
          viewBox="0 0 800 320"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[140%] max-w-[820px] h-auto opacity-45"
        >
          <defs>
            <linearGradient id="brandArcGold" x1="0" y1="160" x2="800" y2="160" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#D6B45E" stopOpacity="0" />
              <stop offset="50%" stopColor="#F4DE9B" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#D6B45E" stopOpacity="0" />
            </linearGradient>
          </defs>
          <ellipse cx="400" cy="160" rx="340" ry="96" stroke="url(#brandArcGold)" strokeWidth="0.8" />
          <ellipse cx="400" cy="160" rx="250" ry="128" stroke="url(#brandArcGold)" strokeWidth="0.6" opacity="0.7" />
        </svg>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[80vw] max-w-[460px] h-[180px] rounded-full blur-[90px] opacity-20"
          style={{
            background: 'radial-gradient(ellipse, #D6B45E 0%, transparent 72%)',
          }}
        />

        <motion.div
          {...revealProps}
          className="relative z-10 max-w-3xl mx-auto text-center"
        >
          <h2
            id="statement-heading"
            className="font-serif-heading font-semibold text-[#F5F0E5] leading-[1.15]"
            style={{ fontSize: 'clamp(1.75rem, 5.5vw, 3.1rem)' }}
          >
            More Than a{' '}
            <span className="italic font-normal text-[#F4DE9B]">Resume.</span>
          </h2>
          <p className="mt-4 sm:mt-5 text-sm sm:text-base md:text-lg text-[#A89C82] leading-relaxed max-w-lg mx-auto">
            It&apos;s a reflection of who you are and who you can become.
          </p>

          <div className="mt-8 sm:mt-10 pt-6 border-t border-[#D6B45E]/20 inline-flex flex-col items-center gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-[0.28em] text-[#D6B45E]">
              BIMBA AI
            </span>
            <span className="font-serif-heading italic text-sm sm:text-base text-[#F5F0E5]/90">
              Reflect Your Best Self.
            </span>
          </div>
        </motion.div>
      </section>

      {/* Section 6 — Final CTA */}
      <section
        aria-labelledby="cta-heading"
        className="relative px-5 sm:px-8 pt-10 pb-16 sm:pt-14 sm:pb-24"
      >
        <motion.div
          {...revealProps}
          className="max-w-2xl mx-auto rounded-3xl border border-[#D6B45E]/25 bg-[#12100B]/85 backdrop-blur-md px-5 py-10 sm:px-10 sm:py-14 text-center relative overflow-hidden"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-20 left-1/2 -translate-x-1/2 w-72 h-40 rounded-full blur-3xl opacity-30"
            style={{
              background: 'radial-gradient(ellipse, #F4DE9B 0%, transparent 72%)',
            }}
          />

          <div className="relative z-10">
            <div className="w-10 h-10 rounded-xl bg-[#0B0905] border border-[#D6B45E]/40 flex items-center justify-center text-[#F4DE9B] mx-auto mb-5">
              <Sparkles className="w-4.5 h-4.5" />
            </div>

            <h2
              id="cta-heading"
              className="font-serif-heading font-semibold text-[#F5F0E5] leading-[1.18]"
              style={{ fontSize: 'clamp(1.6rem, 5vw, 2.55rem)' }}
            >
              Ready to Reflect Your{' '}
              <span className="italic font-normal text-[#F4DE9B]">Best Self?</span>
            </h2>
            <p className="mt-3 sm:mt-4 text-sm sm:text-base text-[#A89C82] leading-relaxed max-w-md mx-auto">
              Take the first step towards a smarter career journey.
            </p>

            <motion.button
              type="button"
              onClick={onGetStarted}
              whileHover={prefersReducedMotion ? undefined : { y: -2 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="mt-8 inline-flex items-center justify-center gap-2.5 min-h-[48px] px-8 py-3 rounded-full font-semibold text-sm tracking-wide text-[#080705] cursor-pointer shadow-[0_0_24px_rgba(214,180,94,0.35)] hover:shadow-[0_0_34px_rgba(244,222,155,0.5)] transition-shadow duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F4DE9B] focus-visible:ring-offset-2 focus-visible:ring-offset-[#12100B]"
              style={{
                backgroundImage:
                  'linear-gradient(135deg, #F4DE9B 0%, #D6B45E 65%, #B98E2E 100%)',
              }}
            >
              <span>Get Started</span>
              <ArrowRight className="w-4 h-4" />
            </motion.button>
          </div>
        </motion.div>
      </section>

      {/* Section 7 — Minimal Footer */}
      <footer className="border-t border-[#D6B45E]/15 bg-[#080705] px-5 sm:px-8 pt-8 pb-[calc(2rem+env(safe-area-inset-bottom,0px))]">
        <div className="max-w-6xl mx-auto flex flex-col items-center text-center gap-1.5">
          <span className="font-serif-heading text-sm font-semibold tracking-[0.2em] uppercase text-[#F4DE9B]">
            BIMBA AI
          </span>
          <p className="font-serif-heading italic text-xs sm:text-sm text-[#A89C82]">
            Reflect Your Best Self.
          </p>
          <p className="mt-2 text-[11px] text-[#A89C82]/75 tracking-wide">
            © 2026 Bimba AI
          </p>
        </div>
      </footer>
    </div>
  );
}
