import React from 'react';
import { motion } from 'framer-motion';
import { Compass, TrendingUp, Award, ArrowUpRight } from 'lucide-react';

export default function StudentMotivationSection() {
  const pillars = [
    {
      num: '01',
      title: 'Discover',
      tagline: 'Understand your strengths, interests and career direction.',
      description:
        'Map your technical curiosities and coursework into concrete industry profiles, eliminating ambiguity around career choices.',
      icon: Compass,
    },
    {
      num: '02',
      title: 'Develop',
      tagline: 'Build the skills and confidence required in the professional world.',
      description:
        'Target key competencies, engineering practices, and real-world project portfolios that demonstrate immediate workplace value.',
      icon: TrendingUp,
    },
    {
      num: '03',
      title: 'Achieve',
      tagline: 'Turn your preparation into real career opportunities.',
      description:
        'Translate academic persistence into high-converting ATS resumes, verified placement interviews, and prestigious corporate offers.',
      icon: Award,
    },
  ];

  return (
    <section
      id="about"
      className="w-full py-14 sm:py-20 lg:py-24 bg-[#F5F3EE] border-y border-[#E8E5DF] overflow-x-clip"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center max-w-2xl mx-auto mb-10 sm:mb-14">
          <span className="inline-block text-[11px] font-medium uppercase tracking-[0.14em] text-[#C87552] mb-2.5">
            Foundational Philosophy
          </span>
          <h2 className="font-display text-[1.9rem] min-[360px]:text-[2.1rem] sm:text-4xl lg:text-[2.9rem] font-normal text-[#262522] tracking-[-0.015em] leading-[1.15]">
            Your Degree Is{' '}
            <span className="italic text-[#C87552]">Just the Beginning.</span>
          </h2>
          <p className="mt-3 sm:mt-4 text-[15px] sm:text-base text-[#77736D] leading-relaxed">
            Every successful career starts with a decision to become better.
          </p>
        </div>

        {/* 3 Minimalist Pillar Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
          {pillars.map((pillar, idx) => {
            const Icon = pillar.icon;
            return (
              <motion.article
                key={pillar.title}
                className="group bg-[#FFFFFF] rounded-2xl p-6 sm:p-7 border border-[#E8E5DF] hover:border-[#C87552]/50 transition-colors flex flex-col justify-between min-w-0"
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 'some' }}
                transition={{ duration: 0.4, delay: idx * 0.06 }}
              >
                <div>
                  <div className="flex items-center justify-between mb-6">
                    <span className="text-xs font-medium tracking-widest text-[#77736D]">
                      {pillar.num}
                    </span>
                    <div className="w-10 h-10 rounded-xl bg-[#F5F3EE] border border-[#E8E5DF] text-[#C87552] flex items-center justify-center group-hover:bg-[#C87552] group-hover:border-[#C87552] group-hover:text-white transition-colors">
                      <Icon className="w-4 h-4" />
                    </div>
                  </div>

                  <h3 className="font-display text-2xl sm:text-[26px] font-normal text-[#262522] mb-2 leading-tight">
                    {pillar.title}
                  </h3>

                  <p className="text-sm font-medium text-[#262522]/85 mb-2.5 leading-snug">
                    {pillar.tagline}
                  </p>

                  <p className="text-[13.5px] sm:text-sm text-[#77736D] leading-relaxed">
                    {pillar.description}
                  </p>
                </div>

                <a
                  href="#features"
                  className="pt-4 mt-6 border-t border-[#E8E5DF] flex items-center justify-between min-h-[44px] text-xs font-medium text-[#77736D] group-hover:text-[#C87552] transition-colors"
                >
                  <span>Explore Stage</span>
                  <ArrowUpRight className="w-4 h-4 text-[#C87552] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                </a>
              </motion.article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
