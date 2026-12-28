import React from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Sparkles } from 'lucide-react';

export default function MotivationalCtaSection({ onNavigateToLogin }) {
  return (
    <section
      id="get-started"
      className="w-full py-14 sm:py-20 lg:py-24 bg-[#FBF9F5] overflow-x-clip"
    >
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 'some' }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="rounded-3xl bg-[#FFFFFF] border border-[#E8E5DF] px-5 py-10 min-[390px]:px-7 sm:px-12 sm:py-16 lg:px-16 lg:py-20 text-center"
        >
          <div className="max-w-3xl mx-auto flex flex-col items-center">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#F5F3EE] border border-[#E8E5DF] text-[#C87552] text-[11px] font-medium tracking-[0.14em] uppercase mb-6 sm:mb-7">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>The Bimba Standard</span>
            </div>

            <h2 className="font-display text-[1.85rem] min-[360px]:text-[2.1rem] sm:text-4xl lg:text-[3.1rem] font-normal italic leading-[1.2] text-[#262522] mb-4 sm:mb-5 break-words">
              "One Day, Your Hard Work Will Introduce You{' '}
              <span className="text-[#C87552] not-italic block mt-1">
                Before Your Name Does."
              </span>
            </h2>

            <p className="text-[15px] sm:text-lg text-[#77736D] max-w-xl mx-auto mb-8 leading-relaxed">
              Start today. Improve every day. Build a future you're proud of.
            </p>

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
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 min-h-[48px] bg-[#C87552] hover:bg-[#B56442] text-white font-medium text-[15px] px-8 rounded-xl transition-colors active:scale-[0.99] group cursor-pointer"
            >
              <span>Build Your Future</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform shrink-0" />
            </a>

            <div className="mt-8 pt-6 border-t border-[#E8E5DF] w-full text-xs text-[#77736D] leading-relaxed">
              Dr. B. B. Hegde First Grade College, Kundapura &middot; Career &amp; Placement Ecosystem
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
