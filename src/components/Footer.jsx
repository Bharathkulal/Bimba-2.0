import React from 'react';
import { Sparkles, MapPin, ExternalLink, ShieldCheck } from 'lucide-react';
import collegeLogo from '../assets/college-logo.jpg';

function GithubIcon({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
        clipRule="evenodd"
      />
    </svg>
  );
}

export default function Footer({ onReplayIntro }) {
  return (
    <footer className="w-full bg-[#F5F3EE] text-[#77736D] border-t border-[#E8E5DF] pt-12 pb-10 sm:pt-16 sm:pb-12 overflow-x-clip">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-8 sm:gap-10 pb-10 border-b border-[#E8E5DF]">
          {/* Brand Column */}
          <div className="sm:col-span-2">
            <div className="flex items-center gap-2.5 mb-3">
              <div className="w-9 h-9 rounded-xl bg-[#FFFFFF] border border-[#E8E5DF] flex items-center justify-center text-[#C87552] shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <span className="font-semibold text-xl text-[#262522] tracking-tight font-['Inter',sans-serif]">
                Bimba <span className="text-[#C87552]">AI</span>
              </span>
            </div>

            <p className="font-display italic text-base text-[#C87552] mb-2.5">
              Reflect Your Best Self.
            </p>

            <p className="text-sm text-[#77736D] max-w-sm leading-relaxed mb-5">
              AI-Powered Career Architecture, Resume Engineering &amp; Placement Automation Platform created for students and academic institutions.
            </p>

            <div className="flex items-center gap-3 p-3 rounded-xl bg-[#FFFFFF] border border-[#E8E5DF] max-w-sm">
              <img
                src={collegeLogo}
                alt="Dr. B. B. Hegde College"
                className="w-10 h-10 object-contain rounded-full shrink-0 border border-[#E8E5DF]"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#262522] truncate">
                  Dr. B. B. Hegde First Grade College
                </p>
                <p className="text-[11px] text-[#77736D] truncate">
                  Kundapura, Udupi District
                </p>
              </div>
            </div>
          </div>

          {/* Navigation Links */}
          <div>
            <h4 className="text-[11px] font-semibold text-[#262522] uppercase tracking-[0.12em] mb-3.5">
              Navigation
            </h4>
            <ul className="space-y-1 text-sm">
              <li>
                <a href="#home" className="inline-flex items-center min-h-[44px] sm:min-h-[36px] hover:text-[#C87552] transition-colors">
                  Home
                </a>
              </li>
              <li>
                <a href="#features" className="inline-flex items-center min-h-[44px] sm:min-h-[36px] hover:text-[#C87552] transition-colors">
                  Features
                </a>
              </li>
              <li>
                <a href="#how-it-works" className="inline-flex items-center min-h-[44px] sm:min-h-[36px] hover:text-[#C87552] transition-colors">
                  How It Works
                </a>
              </li>
              <li>
                <a href="#about" className="inline-flex items-center min-h-[44px] sm:min-h-[36px] hover:text-[#C87552] transition-colors">
                  About
                </a>
              </li>
              {onReplayIntro && (
                <li>
                  <button
                    type="button"
                    onClick={onReplayIntro}
                    className="inline-flex items-center min-h-[44px] sm:min-h-[36px] hover:text-[#C87552] transition-colors text-left cursor-pointer"
                  >
                    Watch Intro Animation
                  </button>
                </li>
              )}
            </ul>
          </div>

          {/* Legal & Ethics */}
          <div>
            <h4 className="text-[11px] font-semibold text-[#262522] uppercase tracking-[0.12em] mb-3.5">
              Legal &amp; Ethics
            </h4>
            <ul className="space-y-1 text-sm">
              <li>
                <a href="#privacy" className="inline-flex items-center min-h-[44px] sm:min-h-[36px] hover:text-[#C87552] transition-colors">
                  Privacy Policy
                </a>
              </li>
              <li>
                <a href="#terms" className="inline-flex items-center min-h-[44px] sm:min-h-[36px] hover:text-[#C87552] transition-colors">
                  Terms &amp; Conditions
                </a>
              </li>
              <li className="pt-2">
                <span className="flex items-center gap-2 text-xs text-[#77736D]">
                  <ShieldCheck className="w-4 h-4 text-[#C87552] shrink-0" />
                  <span>Student Data Protection</span>
                </span>
              </li>
            </ul>
          </div>

          {/* Contact */}
          <div>
            <h4 className="text-[11px] font-semibold text-[#262522] uppercase tracking-[0.12em] mb-3.5">
              Contact
            </h4>
            <ul className="space-y-3 text-sm">
              <li className="flex items-start gap-2 text-xs text-[#77736D]">
                <MapPin className="w-4 h-4 text-[#C87552] shrink-0 mt-0.5" />
                <span>Kundapura, Karnataka - 576201</span>
              </li>
              <li className="flex items-center gap-2">
                <GithubIcon className="w-4 h-4 text-[#C87552] shrink-0" />
                <a
                  href="https://github.com/Bharathkulal"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-[#77736D] hover:text-[#262522] transition-colors inline-flex items-center gap-1 min-h-[44px] sm:min-h-[36px] break-all"
                >
                  <span>github.com/Bharathkulal</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              </li>
              <li className="pt-1">
                <div className="p-3 rounded-xl bg-[#FFFFFF] border border-[#E8E5DF] text-xs text-[#77736D] leading-relaxed">
                  Developed by <strong className="font-semibold text-[#262522]">Bharath Kulal</strong> for students &amp; aspiring professionals.
                </div>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Copyright Bar */}
        <div className="pt-6 sm:pt-8 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#77736D] text-center sm:text-left">
          <p>&copy; BIMBA AI. Dr. B. B. Hegde First Grade College, Kundapura.</p>
          <p className="inline-flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-[#C87552] shrink-0" />
            <span>A Unit of Coondapur Education Society (R)</span>
          </p>
        </div>
      </div>
    </footer>
  );
}
