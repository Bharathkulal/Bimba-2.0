import React from 'react';
import Navbar from './components/Navbar';
import HeroSection from './components/HeroSection';
import StudentMotivationSection from './components/StudentMotivationSection';
import FeaturesSection from './components/FeaturesSection';
import HowItWorksSection from './components/HowItWorksSection';
import MotivationalCtaSection from './components/MotivationalCtaSection';
import Footer from './components/Footer';

export default function LandingPage({ onReplayIntro, onNavigateToLogin, user, onNavigateToDashboard }) {
  return (
    <div className="warm-landing min-h-screen w-full overflow-x-clip bg-[#FBF9F5] text-[#262522] flex flex-col selection:bg-[#C87552] selection:text-white">
      <Navbar
        onReplayIntro={onReplayIntro}
        onNavigateToLogin={onNavigateToLogin}
        user={user}
        onNavigateToDashboard={onNavigateToDashboard}
      />

      <main className="flex-1 w-full">
        <HeroSection onNavigateToLogin={onNavigateToLogin} />
        <StudentMotivationSection />
        <FeaturesSection />
        <HowItWorksSection />
        <MotivationalCtaSection onNavigateToLogin={onNavigateToLogin} />
      </main>

      <Footer onReplayIntro={onReplayIntro} />
    </div>
  );
}
