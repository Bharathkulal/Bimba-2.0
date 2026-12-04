import React from 'react';
import { motion } from 'framer-motion';
import {
  House,
  FileUser,
  BriefcaseBusiness,
  Sparkles,
  UserRound,
} from 'lucide-react';

export default function MobileBottomNav({
  activeRoute = '/home',
  onNavigate,
  currentUser,
}) {
  const navItems = [
    {
      id: 'home',
      label: 'Home',
      icon: House,
      route: '/home',
      isGoldAccent: false,
    },
    {
      id: 'resume',
      label: 'Resume',
      icon: FileUser,
      route: '/resume',
      isGoldAccent: false,
    },
    {
      id: 'jobs',
      label: 'Jobs',
      icon: BriefcaseBusiness,
      route: '/jobs',
      isGoldAccent: false,
    },
    {
      id: 'ai-assistant',
      label: 'AI Assistant',
      icon: Sparkles,
      route: '/ai-assistant',
      isGoldAccent: true,
    },
    {
      id: 'profile',
      label: 'Profile',
      icon: UserRound,
      route: '/profile',
      isGoldAccent: false,
    },
  ];

  const handleItemClick = (e, item) => {
    e.preventDefault();
    if (onNavigate) {
      onNavigate(item.route);
    } else {
      window.history.pushState(null, '', item.route);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  };

  return (
    <div
      className="md:hidden fixed left-0 right-0 z-50 px-3 sm:px-5 pointer-events-none select-none"
      style={{
        bottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)',
      }}
    >
      <nav
        aria-label="Mobile Bottom Navigation"
        className="pointer-events-auto mx-auto w-full max-w-[400px] h-[62px] rounded-full bg-[#111315]/95 backdrop-blur-md border border-white/[0.08] shadow-[0_14px_38px_rgba(0,0,0,0.8)] px-2 flex items-center"
      >
        <div className="grid grid-cols-5 w-full items-center gap-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              activeRoute === item.route ||
              activeRoute.startsWith(`${item.route}/`) ||
              (item.route === '/home' && (activeRoute === '/' || activeRoute === '#home'));

            return (
              <motion.button
                key={item.id}
                type="button"
                onClick={(e) => handleItemClick(e, item)}
                whileTap={{ scale: 0.9 }}
                className="relative col-span-1 h-[46px] flex items-center justify-center rounded-full cursor-pointer focus:outline-none"
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
                title={item.label}
              >
                {/* Smooth Dark Grey Oval Pill Active Indicator */}
                {isActive && (
                  <motion.div
                    layoutId="instagramFloatingActiveOval"
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    className={`absolute inset-0 rounded-full ${
                      item.isGoldAccent
                        ? 'bg-[#26231C] border border-[#D6B46A]/35 shadow-inner'
                        : 'bg-[#26292E] border border-white/[0.06] shadow-inner'
                    }`}
                  />
                )}

                {/* Icon with Subtle Selection Scale Animation */}
                <motion.div
                  animate={{
                    scale: isActive ? 1.1 : 1,
                  }}
                  transition={{ type: 'spring', stiffness: 420, damping: 26 }}
                  className="relative z-10 flex items-center justify-center"
                >
                  <Icon
                    className={`w-[22px] h-[22px] transition-colors duration-200 ${
                      item.isGoldAccent
                        ? 'text-[#D6B46A]'
                        : isActive
                        ? 'text-white'
                        : 'text-white/80'
                    }`}
                    strokeWidth={isActive ? 2.25 : 1.85}
                  />

                  {/* Subtle active profile status indicator */}
                  {item.id === 'profile' && currentUser && (
                    <span
                      className={`absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full ${
                        isActive ? 'bg-[#D6B46A]' : 'bg-[#D6B46A]/80'
                      }`}
                    />
                  )}
                </motion.div>
              </motion.button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
