import React from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Compass,
  Code2,
  FileText,
  Briefcase,
  Trophy,
  CheckCircle2,
} from 'lucide-react';

export default function HeroSection({ onNavigateToLogin }) {
  const journeyStages = [
    {
      step: '01',
      title: 'DISCOVER YOURSELF',
      subtitle: 'Identify strengths, aptitudes & career trajectories',
      icon: Compass,
    },
    {
      step: '02',
      title: 'BUILD YOUR SKILLS',
      subtitle: 'Targeted tech competencies & project mastery',
      icon: Code2,
    },
    {
      step: '03',
      title: 'CREATE YOUR RESUME',
      subtitle: 'ATS-standard architecture & impact phrasing',
      icon: FileText,
    },
    {
      step: '04',
      title: 'EXPLORE OPPORTUNITIES',
      subtitle: 'Campus placement matching & company insights',
      icon: Briefcase,
    },
    {
      step: '05',
      title: 'ACHIEVE YOUR GOALS',
      subtitle: 'Interview conversion & corporate placement',
      icon: Trophy,
    },
  ];

  return (
    <section
      id="home"
      className="w-full bg-[#FBF9F5] pt-10 pb-14 sm:pt-14 sm:pb-20 lg:pt-20 lg:pb-24 overflow-x-clip"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          {/* Copy Column (Mobile-first stacking) */}
          <motion.div
            className="lg:col-span-6 flex flex-col items-start min-w-0"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          >
            {/* Eyebrow badge */}
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#F5F3EE] border border-[#E8E5DF] text-[#77736D] text-[11px] font-medium tracking-wider uppercase mb-5 max-w-full">
              <span className="w-1.5 h-1.5 rounded-full bg-[#C87552] shrink-0" />
              <span className="truncate">Your Career. Your Future. Your Journey.</span>
            </div>

            {/* DM Serif Display Hero Headline */}
            <h1 className="font-display text-[2.1rem] min-[360px]:text-[2.35rem] sm:text-5xl lg:text-[3.5rem] font-normal text-[#262522] tracking-[-0.015em] leading-[1.12] mb-4 sm:mb-5 break-words">
              Your Dreams Deserve{' '}
              <span className="italic text-[#C87552] block sm:inline lg:block">
                More Than Just a Degree.
              </span>
            </h1>

            {/* Supporting copy */}
            <p className="text-[15px] sm:text-base lg:text-[17px] text-[#77736D] max-w-xl leading-[1.65] mb-7 sm:mb-8">
              Your journey doesn't end in the classroom. Discover your potential, build professional skills, create powerful resumes, and move closer to the career you've always dreamed of.
            </p>

            {/* Touch-friendly CTA group (min 48px on mobile) */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto mb-7 sm:mb-9">
              <a
                href="#login"
                onClick={
                  onNavigateToLogin
                    ? (e) => {
                        e.preventDefault();
                        onNavigateToLogin();
                      }
                    : undefined
                }
                className="inline-flex items-center justify-center gap-2 min-h-[48px] bg-[#C87552] hover:bg-[#B56442] text-white font-medium text-[15px] px-7 rounded-xl transition-colors active:scale-[0.99] group cursor-pointer"
              >
                <span>Start Your Journey</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform shrink-0" />
              </a>

              <a
                href="#features"
                className="inline-flex items-center justify-center gap-2 min-h-[48px] bg-[#FFFFFF] hover:bg-[#F5F3EE] text-[#262522] border border-[#E8E5DF] hover:border-[#C87552]/50 font-medium text-[15px] px-6 rounded-xl transition-colors"
              >
                <span>Explore Bimba AI</span>
              </a>
            </div>

            {/* Trust proof */}
            <div className="flex flex-col min-[420px]:flex-row flex-wrap items-start min-[420px]:items-center gap-y-2.5 gap-x-6 pt-5 border-t border-[#E8E5DF] w-full text-xs sm:text-[13px] text-[#77736D]">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#C87552] shrink-0" />
                <span>Dr. B. B. Hegde Placement Cohort</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#C87552] shrink-0" />
                <span>Career Architecture Suite</span>
              </div>
            </div>
          </motion.div>

          {/* 5-Stage Career Progression Pipeline Card */}
          <motion.div
            className="lg:col-span-6 w-full min-w-0"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="bg-[#FFFFFF] rounded-2xl border border-[#E8E5DF] p-4 min-[360px]:p-5 sm:p-7">
              {/* Card Header */}
              <div className="flex flex-wrap items-start justify-between gap-2 pb-4 mb-4 sm:mb-5 border-b border-[#E8E5DF]">
                <div className="min-w-0">
                  <p className="text-xs font-semibold tracking-wider uppercase text-[#262522]">
                    Career Progression Pipeline
                  </p>
                  <p className="text-xs text-[#77736D] mt-0.5">
                    End-to-End Professional Readiness Lifecycle
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F5F3EE] border border-[#E8E5DF] text-[10px] sm:text-[11px] font-medium text-[#C87552] shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#C87552]" />
                  <span>5-Stage System</span>
                </span>
              </div>

              {/* Connected Stages */}
              <div className="relative space-y-2.5 sm:space-y-3">
                {/* Vertical connector line */}
                <div
                  aria-hidden="true"
                  className="absolute left-[29px] sm:left-[33px] top-6 bottom-6 w-px bg-[#E8E5DF]"
                />

                {journeyStages.map((stage) => {
                  const Icon = stage.icon;
                  return (
                    <div
                      key={stage.step}
                      className="group relative z-10 flex items-start gap-3 sm:gap-3.5 p-3 sm:p-3.5 rounded-xl bg-[#FBF9F5] border border-[#E8E5DF] hover:border-[#C87552]/50 transition-colors min-w-0"
                    >
                      <div className="w-9 h-9 rounded-lg bg-[#FFFFFF] border border-[#E8E5DF] group-hover:bg-[#C87552] group-hover:border-[#C87552] group-hover:text-white text-[#C87552] flex items-center justify-center shrink-0 transition-colors">
                        <Icon className="w-4 h-4" />
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="text-[12px] min-[360px]:text-[13px] font-semibold tracking-wide text-[#262522] leading-snug">
                            <span className="text-[#C87552] mr-1.5 font-medium">{stage.step}</span>
                            {stage.title}
                          </h2>
                          <span className="text-[10px] text-[#77736D] uppercase tracking-wider hidden sm:inline shrink-0">
                            Phase {stage.step}
                          </span>
                        </div>
                        <p className="text-xs text-[#77736D] mt-0.5 leading-relaxed">
                          {stage.subtitle}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Card Footer */}
              <div className="mt-4 sm:mt-5 pt-3.5 border-t border-[#E8E5DF] flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs text-[#77736D]">
                <span className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#C87552]" />
                  Integrated Academic &amp; Placement Alignment
                </span>
                <span className="font-medium text-[#262522]">Bimba 2.0 Core</span>
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
