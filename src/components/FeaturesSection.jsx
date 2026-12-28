import React from 'react';
import { motion } from 'framer-motion';
import {
  FileEdit,
  ScanSearch,
  Compass,
  Building2,
  BarChart3,
  GraduationCap,
  ArrowUpRight,
} from 'lucide-react';

export default function FeaturesSection() {
  const features = [
    {
      id: '01',
      title: 'AI Resume Builder',
      description:
        'Construct recruiter-approved resumes with structured section editors, live preview rendering, and standardized formatting.',
      icon: FileEdit,
      tag: 'Architecture',
    },
    {
      id: '02',
      title: 'ATS Resume Analyzer',
      description:
        'Audit your resume PDF against modern enterprise applicant tracking algorithms to identify structural and keyword bottlenecks.',
      icon: ScanSearch,
      tag: 'Diagnostics',
    },
    {
      id: '03',
      title: 'Job Discovery',
      description:
        'Browse curated campus placement drives, technical internships, and entry-level engineering roles matching your profile.',
      icon: Compass,
      tag: 'Opportunities',
    },
    {
      id: '04',
      title: 'Company Insights',
      description:
        'Explore hiring criteria, tech stack expectations, and campus recruitment benchmarks from verified corporate employers.',
      icon: Building2,
      tag: 'Intelligence',
    },
    {
      id: '05',
      title: 'Skill Gap Analysis',
      description:
        'Compare your current academic competencies against target job postings to identify framework and tooling deficiencies.',
      icon: BarChart3,
      tag: 'Benchmarking',
    },
    {
      id: '06',
      title: 'Career Preparation',
      description:
        'Access guided roadmaps, milestone checklists, and technical interview guidelines curated for campus placement success.',
      icon: GraduationCap,
      tag: 'Placement',
    },
  ];

  return (
    <section
      id="features"
      className="w-full py-14 sm:py-20 lg:py-24 bg-[#FBF9F5] overflow-x-clip"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center max-w-2xl mx-auto mb-10 sm:mb-14">
          <span className="inline-block px-3 py-1 rounded-full bg-[#F5F3EE] border border-[#E8E5DF] text-[#C87552] text-[11px] font-medium uppercase tracking-[0.14em] mb-3">
            Platform Capabilities
          </span>
          <h2 className="font-display text-[1.9rem] min-[360px]:text-[2.1rem] sm:text-4xl lg:text-[2.9rem] font-normal text-[#262522] tracking-[-0.015em] leading-[1.15]">
            Everything You Need to{' '}
            <span className="italic text-[#C87552]">Build Your Future.</span>
          </h2>
          <p className="mt-3 sm:mt-4 text-[15px] sm:text-base text-[#77736D] leading-relaxed">
            Purpose-built career acceleration tools designed specifically for college students preparing for competitive placement drives.
          </p>
        </div>

        {/* Responsive 1 -> 2 -> 3 Column Feature Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
          {features.map((feature, idx) => {
            const Icon = feature.icon;
            return (
              <motion.article
                key={feature.title}
                className="group bg-[#FFFFFF] rounded-2xl p-6 sm:p-7 border border-[#E8E5DF] hover:border-[#C87552]/50 transition-colors flex flex-col justify-between min-w-0"
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 'some' }}
                transition={{ duration: 0.35, delay: Math.min(idx * 0.04, 0.16) }}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-5">
                    <div className="w-11 h-11 rounded-xl bg-[#F5F3EE] border border-[#E8E5DF] text-[#C87552] flex items-center justify-center group-hover:bg-[#C87552] group-hover:border-[#C87552] group-hover:text-white transition-colors shrink-0">
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="text-[10px] font-medium tracking-[0.12em] text-[#77736D] uppercase">
                      {feature.tag}
                    </span>
                  </div>

                  <h3 className="font-display text-[22px] sm:text-2xl font-normal text-[#262522] mb-2 leading-snug">
                    {feature.title}
                  </h3>

                  <p className="text-[13.5px] sm:text-sm text-[#77736D] leading-relaxed">
                    {feature.description}
                  </p>
                </div>

                <a
                  href="#get-started"
                  className="pt-4 mt-5 border-t border-[#E8E5DF] flex items-center justify-between min-h-[44px] text-xs font-medium text-[#77736D] group-hover:text-[#C87552] transition-colors"
                >
                  <span>Learn more</span>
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
