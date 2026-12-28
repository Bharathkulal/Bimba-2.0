import React, { useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Menu, X, Sparkles, ArrowRight } from 'lucide-react';

export default function Navbar({ onReplayIntro, onNavigateToLogin, user, onNavigateToDashboard }) {
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > 12);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const handleAuthNavigation = (e) => {
    if (e) e.preventDefault();
    if (user && onNavigateToDashboard) {
      onNavigateToDashboard();
    } else if (onNavigateToLogin) {
      onNavigateToLogin();
    } else {
      window.location.hash = user ? '#dashboard' : '#login';
    }
  };

  const navLinks = [
    { label: 'Home', href: '#home' },
    { label: 'Features', href: '#features' },
    { label: 'How It Works', href: '#how-it-works' },
    { label: 'About', href: '#about' },
  ];

  return (
    <header
      className={`sticky top-0 z-30 w-full transition-colors duration-200 border-b ${
        isScrolled
          ? 'bg-[#FBF9F5]/95 backdrop-blur-md border-[#E8E5DF]'
          : 'bg-[#FBF9F5] border-[#E8E5DF]/70'
      }`}
    >
      <nav
        aria-label="Primary navigation"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8"
      >
        <div className="flex items-center justify-between gap-2 h-16 lg:h-[72px]">
          {/* Brand Logo */}
          <a
            href="#home"
            className="flex items-center gap-2.5 min-w-0 shrink-0 group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C87552]/40 rounded-lg"
          >
            <span className="w-9 h-9 rounded-xl bg-[#FFFFFF] border border-[#E8E5DF] group-hover:border-[#C87552]/50 flex items-center justify-center text-[#C87552] transition-colors shrink-0">
              <Sparkles className="w-4 h-4" />
            </span>
            <span className="flex flex-col leading-none min-w-0">
              <span className="flex items-center gap-1.5">
                <span className="font-semibold text-[17px] sm:text-lg tracking-tight text-[#262522] font-['Inter',sans-serif]">
                  Bimba
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-[#F5F3EE] text-[#C87552] border border-[#E8E5DF]">
                  AI
                </span>
              </span>
              <span className="text-[10px] text-[#77736D] font-normal tracking-tight mt-0.5 hidden sm:inline">
                Reflect Your Best Self.
              </span>
            </span>
          </a>

          {/* Desktop Navigation */}
          <div className="hidden lg:flex items-center gap-8">
            <ul className="flex items-center gap-7 text-sm font-medium text-[#77736D]">
              {navLinks.map((link) => (
                <li key={link.label}>
                  <a
                    href={link.href}
                    className="hover:text-[#262522] transition-colors py-2 relative after:absolute after:bottom-0 after:left-0 after:w-0 hover:after:w-full after:h-[1.5px] after:bg-[#C87552] after:transition-all after:duration-200"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>

            <div className="flex items-center gap-3 pl-5 border-l border-[#E8E5DF]">
              {onReplayIntro && (
                <button
                  type="button"
                  onClick={onReplayIntro}
                  className="min-h-[40px] text-xs font-medium text-[#77736D] hover:text-[#262522] transition px-2.5 rounded-lg hover:bg-[#F5F3EE] cursor-pointer"
                  title="Replay Loading Animation"
                >
                  Replay Intro
                </button>
              )}

              {user ? (
                <a
                  href="#dashboard"
                  onClick={handleAuthNavigation}
                  className="inline-flex items-center gap-2 min-h-[44px] bg-[#FFFFFF] hover:bg-[#F5F3EE] border border-[#E8E5DF] hover:border-[#C87552]/50 text-[#262522] text-sm font-medium px-4 rounded-xl transition-colors cursor-pointer"
                >
                  <span className="w-2 h-2 rounded-full bg-[#C87552]" />
                  <span>Dashboard ({user.name?.split(' ')[0] || 'Portal'})</span>
                </a>
              ) : (
                <>
                  <a
                    href="#login"
                    onClick={handleAuthNavigation}
                    className="inline-flex items-center min-h-[44px] text-sm font-medium text-[#262522] hover:text-[#C87552] px-3 rounded-lg transition-colors cursor-pointer"
                  >
                    Login
                  </a>
                  <a
                    href="#login"
                    onClick={handleAuthNavigation}
                    className="inline-flex items-center gap-1.5 min-h-[44px] bg-[#C87552] hover:bg-[#B56442] text-white text-sm font-medium px-5 rounded-xl transition-colors active:scale-[0.99] cursor-pointer"
                  >
                    <span>Get Started</span>
                    <ArrowRight className="w-4 h-4" />
                  </a>
                </>
              )}
            </div>
          </div>

          {/* Mobile & Tablet Actions */}
          <div className="flex items-center lg:hidden gap-2 shrink-0">
            <a
              href={user ? '#dashboard' : '#login'}
              onClick={handleAuthNavigation}
              className="inline-flex items-center justify-center min-h-[44px] px-3.5 sm:px-4 rounded-xl bg-[#C87552] hover:bg-[#B56442] text-white text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
            >
              {user ? 'Dashboard' : 'Get Started'}
            </a>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="inline-flex items-center justify-center w-11 h-11 rounded-xl border border-[#E8E5DF] bg-[#FFFFFF] text-[#262522] hover:bg-[#F5F3EE] transition-colors cursor-pointer"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </nav>

      {/* Mobile / Tablet Dropdown Menu */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="lg:hidden overflow-hidden border-t border-[#E8E5DF] bg-[#FFFFFF]"
          >
            <div className="px-4 py-4 space-y-1">
              <ul className="flex flex-col space-y-1">
                {navLinks.map((link) => (
                  <li key={link.label}>
                    <a
                      href={link.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex items-center min-h-[44px] px-3.5 rounded-xl text-[15px] font-medium text-[#262522] hover:bg-[#F5F3EE] transition-colors"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>

              <div className="pt-3 mt-2 border-t border-[#E8E5DF] space-y-2">
                <a
                  href={user ? '#dashboard' : '#login'}
                  onClick={(e) => {
                    setMobileMenuOpen(false);
                    handleAuthNavigation(e);
                  }}
                  className="flex items-center justify-between min-h-[44px] px-3.5 rounded-xl bg-[#F5F3EE] border border-[#E8E5DF] text-sm font-medium text-[#262522] hover:border-[#C87552]/50 transition-colors"
                >
                  <span>{user ? 'Go to Dashboard' : 'Login / Register'}</span>
                  <ArrowRight className="w-4 h-4 text-[#C87552]" />
                </a>

                {onReplayIntro && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onReplayIntro();
                    }}
                    className="w-full flex items-center min-h-[44px] px-3.5 rounded-xl text-left text-sm text-[#77736D] hover:bg-[#F5F3EE] hover:text-[#262522] transition-colors cursor-pointer"
                  >
                    Replay Intro Animation
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
