import React from 'react';
import { motion } from 'framer-motion';
import {
  Compass,
  FileText,
  BarChart2,
  Briefcase,
  Trophy,
  ArrowRight,
} from 'lucide-react';

export default function HowItWorksSection() {
  const steps = [
    {
      num: '01',
      title: 'Discover Your Career Direction',
      description:
        'Assess technical interests and define target roles across software and engineering domains.',
      icon: Compass,
    },
    {
      num: '02',
      title: 'Build Your Professional Resume',
      description:
        'Structure achievements, projects, and skills using verified, ATS-compliant formats.',
      icon: FileText,
    },
    {
      num: '03',
      title: 'Analyze Your Skills',
      description:
        'Benchmark competencies against job postings to identify and close critical knowledge gaps.',
      icon: BarChart2,
    },
    {
      num: '04',
      title: 'Explore Opportunities',
      description:
        'Match with active campus placement drives, internships, and corporate recruitment feeds.',
      icon: Briefcase,
    },
    {
      num: '05',
      title: 'Prepare for Your Dream Career',
      description:
        'Execute tailored interview roadmaps and convert preparation into corporate offers.',
      icon: Trophy,
    },
  ];

  return (
    <section
      id="how-it-works"
      className="w-full py-14 sm:py-20 lg:py-24 bg-[#F5F3EE] border-y border-[#E8E5DF] overflow-x-clip"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center max-w-2xl mx-auto mb-10 sm:mb-14">
          <span className="inline-block text-[11px] font-medium uppercase tracking-[0.14em] text-[#C87552] mb-2.5">
            Methodology
          </span>
          <h2 className="font-display text-[1.9rem] min-[360px]:text-[2.1rem] sm:text-4xl lg:text-[2.9rem] font-normal text-[#262522] tracking-[-0.015em] leading-[1.15]">
            From Classroom to{' '}
            <span className="italic text-[#C87552]">Career.</span>
          </h2>
          <p className="mt-3 sm:mt-4 text-[15px] sm:text-base text-[#77736D] leading-relaxed max-w-xl mx-auto">
            A structured, progressive timeline transforming academic potential into verified corporate readiness.
          </p>
        </div>

        {/* 5-Step Connected Timeline */}
        <div className="relative">
          {/* Desktop horizontal connecting hairline */}
          <div
            aria-hidden="true"
            className="hidden lg:block absolute top-[44px] left-[8%] right-[8%] h-px bg-[#E8E5DF]"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 sm:gap-5 relative z-10">
            {steps.map((step, idx) => {
              const Icon = step.icon;
              return (
                <motion.article
                  key={step.num}
                  className="group bg-[#FFFFFF] rounded-2xl p-5 sm:p-6 border border-[#E8E5DF] hover:border-[#C87552]/50 transition-colors flex flex-col justify-between min-w-0"
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 'some' }}
                  transition={{ duration: 0.35, delay: Math.min(idx * 0.05, 0.2) }}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-5">
                      <div className="w-10 h-10 rounded-xl bg-[#FBF9F5] border border-[#E8E5DF] text-[#C87552] flex items-center justify-center group-hover:bg-[#C87552] group-hover:border-[#C87552] group-hover:text-white transition-colors shrink-0">
                        <Icon className="w-4 h-4" />
                      </div>
                      <span className="text-[11px] font-medium tracking-widest text-[#C87552] bg-[#F5F3EE] px-2.5 py-1 rounded-full border border-[#E8E5DF]">
                        {step.num}
                      </span>
                    </div>

                    <h3 className="font-display text-xl font-normal text-[#262522] mb-2 leading-snug">
                      {step.title}
                    </h3>

                    <p className="text-[13px] text-[#77736D] leading-relaxed">
                      {step.description}
                    </p>
                  </div>

                  <div className="mt-5 pt-3.5 border-t border-[#E8E5DF] flex items-center gap-1.5 text-[11px] font-medium text-[#77736D] group-hover:text-[#C87552] transition-colors">
                    <span>Step {step.num}</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </motion.article>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
