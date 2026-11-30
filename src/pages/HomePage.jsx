import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Award,
  Briefcase,
  Code2,
  TrendingUp,
  Plus,
  Zap,
  ArrowUpRight,
  Calendar,
  Bell,
  Clock,
  Sparkles,
  ChevronRight,
  ShieldCheck,
  CheckCircle2,
  FileText,
  Download,
  Target,
  GraduationCap,
  Building2,
  Filter,
  Layers,
  BarChart3,
  ExternalLink,
} from 'lucide-react';

export default function HomePage({ user, onNavigate }) {
  const [selectedCategory, setSelectedCategory] = useState('all');
  const studentName = user?.name || 'Admin Student';
  const studentRole = user?.program || 'BCA AI & Machine Learning';

  // ── Key Placement Metrics ──
  const stats = [
    {
      title: 'ATS Readiness Score',
      value: '94/100',
      status: 'Top 5% Cohort',
      icon: Award,
      change: '+6 pts this week',
      isGold: true,
      tooltip: 'Calculated using recruiter algorithmic screening benchmark',
    },
    {
      title: 'Matched Opportunities',
      value: '18 Roles',
      status: 'Campus & Direct Partner',
      icon: Briefcase,
      change: '4 new drives added',
      tooltip: 'Matches based on your verified tech stack and CGPA',
    },
    {
      title: 'Verified Skills',
      value: '14 / 16',
      status: '2 In Progress',
      icon: Code2,
      change: 'Python, ML, React, FastAPI',
      tooltip: 'Validated by college faculty & coding assessments',
    },
    {
      title: 'Active Applications',
      value: '5 In Progress',
      status: '2 Interviews Ready',
      icon: TrendingUp,
      change: 'Infosys, Wipro, TechCorp',
      tooltip: 'Live recruitment pipelines managed with Placement Cell',
    },
  ];

  // ── Top Matched Campus Roles (Mock Data) ──
  const topMatchedJobs = [
    {
      id: 'job-1',
      company: 'Infosys',
      role: 'Associate AI Engineer',
      location: 'Campus Drive • Bangalore',
      ctc: '₹7.50 LPA',
      matchScore: 96,
      type: 'Full-Time Placement',
      skills: ['Python', 'FastAPI', 'PyTorch', 'REST APIs'],
      deadline: 'Nov 30',
      status: 'Shortlisted for Interview',
      statusColor: 'text-[#E5C34B] bg-[#E5C34B]/10 border-[#E5C34B]/30',
      category: 'ai',
    },
    {
      id: 'job-2',
      company: 'Wipro Technologies',
      role: 'Cloud & AI Solutions Intern',
      location: 'Hybrid • Mangalore / Bangalore',
      ctc: '₹6.50 LPA',
      matchScore: 93,
      type: '6-Month Internship + PPO',
      skills: ['React 19', 'Docker', 'Python', 'PostgreSQL'],
      deadline: 'Dec 04',
      status: 'Assessment Window Open',
      statusColor: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30',
      category: 'cloud',
    },
    {
      id: 'job-3',
      company: 'Cognitive Labs',
      role: 'Junior Machine Learning Developer',
      location: 'Remote Placement',
      ctc: '₹8.20 LPA',
      matchScore: 90,
      type: 'Direct Corporate Intake',
      skills: ['Machine Learning', 'NLP', 'Vector DB', 'LangChain'],
      deadline: 'Dec 10',
      status: 'Eligible & Recommended',
      statusColor: 'text-amber-300 bg-amber-400/10 border-amber-400/30',
      category: 'ai',
    },
    {
      id: 'job-4',
      company: 'TechCorp Global',
      role: 'Full-Stack Software Analyst',
      location: 'Campus Written Test • Kundapura',
      ctc: '₹6.00 LPA',
      matchScore: 88,
      type: 'On-Campus Drive',
      skills: ['JavaScript', 'React', 'Node.js', 'MongoDB'],
      deadline: 'Dec 15',
      status: 'Application Submitted',
      statusColor: 'text-blue-400 bg-blue-500/10 border-blue-500/30',
      category: 'web',
    },
  ];

  // ── Active Application Stages (Mock Pipeline) ──
  const activeApplications = [
    {
      id: 'app-1',
      company: 'Infosys',
      role: 'Associate AI Engineer',
      currentStage: 'Technical Round 1 (On-Campus)',
      date: 'Nov 30 • 10:30 AM',
      venue: 'Seminar Hall B',
      status: 'Interview Scheduled',
      progress: 75,
    },
    {
      id: 'app-2',
      company: 'Wipro Technologies',
      role: 'Cloud & AI Solutions Intern',
      currentStage: 'National Assessment Coding Round',
      date: 'Due Dec 04 • 11:59 PM',
      venue: 'Online Proctor Portal',
      status: 'Test Pending',
      progress: 50,
    },
    {
      id: 'app-3',
      company: 'Cognitive Labs',
      role: 'Junior ML Developer',
      currentStage: 'Placement Cell Shortlist Review',
      date: 'Expected Dec 08',
      venue: 'Corporate Dashboard',
      status: 'Under Review',
      progress: 35,
    },
  ];

  // ── Skill Matrix & Verified Proficiency ──
  const skillMatrix = [
    { name: 'Python & FastAPI Architecture', progress: 96, level: 'Expert', verified: true },
    { name: 'Machine Learning & PyTorch', progress: 92, level: 'Advanced', verified: true },
    { name: 'React 19 & Frontend Architecture', progress: 88, level: 'Advanced', verified: true },
    { name: 'Docker & Containerization', progress: 70, level: 'Intermediate', verified: false, note: 'Practice test suggested' },
    { name: 'System Design & Distributed APIs', progress: 58, level: 'Learning', verified: false, note: 'Recommended gap' },
  ];

  // ── ATS Resume Portfolio (Mock Data) ──
  const savedResumes = [
    {
      id: 'res-1',
      name: 'Full-Stack AI Engineer Resume',
      version: 'v2.4 (Default Campus Resume)',
      atsScore: 94,
      lastModified: 'Updated today, 4:15 PM',
      isPrimary: true,
      breakdown: { keywords: '96%', formatting: '100%', relevance: '92%' },
    },
    {
      id: 'res-2',
      name: 'Machine Learning & Data Analyst',
      version: 'v1.9 (Research & Analytics)',
      atsScore: 91,
      lastModified: 'Updated 2 days ago',
      isPrimary: false,
      breakdown: { keywords: '93%', formatting: '98%', relevance: '89%' },
    },
    {
      id: 'res-3',
      name: 'Cloud & DevOps Junior Specialist',
      version: 'v1.2 (System Focus)',
      atsScore: 86,
      lastModified: 'Updated Nov 20',
      isPrimary: false,
      breakdown: { keywords: '84%', formatting: '95%', relevance: '85%' },
    },
  ];

  // ── Recent Activity Feed (Mock Data) ──
  const recentActivities = [
    {
      id: 1,
      title: 'Shortlisted for Infosys Associate AI Engineer',
      detail: 'Direct campus shortlist based on Resume v2.4 (ATS 94%). Technical round scheduled.',
      timestamp: 'Today, 11:30 AM',
      icon: Award,
      badge: 'Interview Confirmed',
      badgeColor: 'border-[#E5C34B]/40 text-[#E5C34B]',
    },
    {
      id: 2,
      title: 'Updated "Full-Stack AI Engineer Resume v2.4"',
      detail: 'Added PyTorch agentic orchestration project. ATS score increased by +3 points.',
      timestamp: 'Today, 09:15 AM',
      icon: Clock,
      badge: 'ATS: 94%',
      badgeColor: 'border-emerald-500/40 text-emerald-400',
    },
    {
      id: 3,
      title: 'Wipro National Assessment window activated',
      detail: 'Placement Cell confirmed coding round login credentials dispatched to student email.',
      timestamp: 'Yesterday, 03:40 PM',
      icon: Calendar,
      badge: 'Due Dec 04',
      badgeColor: 'border-amber-400/40 text-amber-300',
    },
    {
      id: 4,
      title: 'Skill Verified: FastAPI & Enterprise REST Endpoints',
      detail: 'Validated via Faculty Project Defense & automated test suite execution.',
      timestamp: 'Nov 26, 02:10 PM',
      icon: CheckCircle2,
      badge: 'Verified',
      badgeColor: 'border-emerald-500/40 text-emerald-400',
    },
    {
      id: 5,
      title: 'AI Career Intelligence Report Generated',
      detail: 'Identified 3 high-impact keywords for Cognitive Labs Junior ML role.',
      timestamp: 'Nov 25, 05:00 PM',
      icon: Sparkles,
      badge: 'Insights Ready',
      badgeColor: 'border-[#E5C34B]/40 text-[#E5C34B]',
    },
  ];

  // ── Placement Calendar & Key Campus Dates ──
  const placementDrives = [
    {
      company: 'Infosys Campus Technical Interview',
      date: 'Nov 30',
      time: '10:00 AM – 04:00 PM',
      venue: 'Seminar Hall B, Dr. B. B. Hegde College',
      active: true,
      tag: 'Round 1 In-Person',
    },
    {
      company: 'Faculty Mock Technical Review',
      date: 'Dec 05',
      time: '02:00 PM – 05:00 PM',
      venue: 'Placement Cell Lab 2',
      active: false,
      tag: 'Pre-Drive Prep',
    },
    {
      company: 'Wipro Assessment Code Test',
      date: 'Dec 12',
      time: '11:00 AM – 01:00 PM',
      venue: 'Online Proctor Portal',
      active: false,
      tag: 'Coding Assessment',
    },
    {
      company: 'TCS NQT Registration Deadline',
      date: 'Dec 20',
      time: '05:00 PM Sharp',
      venue: 'State Placement Portal',
      active: false,
      tag: 'State Eligibility',
    },
  ];

  const filteredJobs = selectedCategory === 'all'
    ? topMatchedJobs
    : topMatchedJobs.filter((j) => j.category === selectedCategory);

  return (
    <div className="space-y-8">
      {/* ── Welcome Banner & Quick Actions ── */}
      <div className="relative rounded-2xl bg-gradient-to-r from-[#121212] via-[#161616] to-[#121212] border border-[#292929] p-6 sm:p-8 overflow-hidden shadow-xl">
        <div className="absolute top-0 right-0 w-96 h-full bg-[#E5C34B]/5 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#181818] border border-[#E5C34B]/30 text-[#E5C34B] text-[11px] font-mono font-semibold tracking-wider uppercase mb-3">
              <span className="w-1.5 h-1.5 rounded-full bg-[#E5C34B] animate-pulse" />
              <span>CAMPUS PLACEMENT ECOSYSTEM</span>
            </div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-white tracking-tight font-['Inter',sans-serif]">
              Welcome back,{' '}
              <span className="font-serif-heading italic font-normal gold-text-gradient">
                {studentName}.
              </span>
            </h1>
            <p className="text-sm text-[#A1A1A1] mt-1.5 max-w-2xl leading-relaxed">
              Your ATS diagnostic score is ranked in the <strong className="text-white">top 5%</strong> of your {studentRole} cohort. 
              You have <strong className="text-[#E5C34B]">4 matched recruitment drives</strong> and <strong className="text-white">2 upcoming interview milestones</strong>.
            </p>
          </div>

          {/* Quick Action CTA Buttons */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => onNavigate && onNavigate('/resume')}
              className="inline-flex items-center gap-2 bg-gradient-to-r from-[#D9B43F] via-[#E5C158] to-[#C49E2D] hover:from-[#F0D77A] hover:to-[#D9B43F] text-black font-bold text-xs uppercase tracking-wider px-5 py-3 rounded-xl shadow-md shadow-[#D9B43F]/20 hover:shadow-[#D9B43F]/30 transition-all duration-200 cursor-pointer active:scale-[0.98]"
            >
              <Plus className="w-4 h-4 text-black stroke-[3]" />
              <span>Create Resume</span>
            </button>
            <button
              onClick={() => onNavigate && onNavigate('/jobs')}
              className="inline-flex items-center gap-2 bg-[#181818] hover:bg-[#202020] text-white hover:text-[#E5C34B] border border-[#292929] hover:border-[#E5C34B]/40 text-xs font-semibold px-4 py-3 rounded-xl transition duration-200 cursor-pointer"
            >
              <Zap className="w-4 h-4 text-[#E5C34B]" />
              <span>Browse 18 Openings</span>
            </button>
          </div>
        </div>
      </div>

      {/* ── Key Metrics Cards ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        {stats.map((stat, idx) => {
          const Icon = stat.icon;
          return (
            <motion.div
              key={stat.title}
              className="p-5 rounded-2xl bg-[#121212] border border-[#292929] hover:border-[#E5C34B]/40 transition-all duration-300 shadow-sm flex flex-col justify-between group"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: idx * 0.06 }}
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-mono font-medium text-[#A1A1A1] uppercase tracking-wider">
                    {stat.title}
                  </span>
                  <div className="w-8 h-8 rounded-lg bg-[#181818] border border-[#292929] group-hover:border-[#E5C34B]/40 text-[#E5C34B] flex items-center justify-center transition-colors">
                    <Icon className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                  {stat.value}
                </div>
                <div className="text-xs font-semibold text-[#E5C34B] mt-1">
                  {stat.status}
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-[#292929] text-[11px] text-[#A1A1A1] flex items-center justify-between">
                <span>{stat.change}</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#E5C34B] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* ── Active Application Pipeline Bar ── */}
      <div className="bg-[#121212] rounded-2xl border border-[#292929] p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#292929] mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#181818] border border-[#292929] text-[#E5C34B] flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Active Placement Pipelines</h2>
              <p className="text-xs text-[#A1A1A1]">Live recruitment stages verified by Dr. B. B. Hegde Placement Cell</p>
            </div>
          </div>
          <span className="text-xs font-mono text-[#E5C34B] bg-[#181818] px-2.5 py-1 rounded-md border border-[#292929] self-start sm:self-auto">
            3 Active Rounds
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {activeApplications.map((app) => (
            <div
              key={app.id}
              className="p-4 rounded-xl bg-[#0B0B0B] border border-[#292929] hover:border-[#E5C34B]/40 transition-all flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-bold text-white tracking-wide">{app.company}</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#181818] border border-[#E5C34B]/30 text-[#E5C34B]">
                    {app.status}
                  </span>
                </div>
                <h4 className="text-xs text-[#E5C34B] font-medium">{app.role}</h4>
                <p className="text-[11px] text-[#A1A1A1] mt-2 font-mono">
                  Stage: <strong className="text-neutral-200">{app.currentStage}</strong>
                </p>
                <div className="text-[10px] text-[#666666] mt-1 flex items-center gap-2">
                  <span>{app.date}</span>
                  <span>•</span>
                  <span>{app.venue}</span>
                </div>
              </div>

              {/* Progress bar */}
              <div className="mt-4 pt-3 border-t border-[#292929]">
                <div className="flex items-center justify-between text-[10px] font-mono mb-1.5 text-[#A1A1A1]">
                  <span>Hiring Progress</span>
                  <span className="text-[#E5C34B] font-bold">{app.progress}%</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-[#181818] overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#D9B43F] to-[#F0D77A] rounded-full transition-all duration-500"
                    style={{ width: `${app.progress}%` }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── High-Match Opportunities Section ── */}
      <div className="bg-[#121212] rounded-2xl border border-[#292929] p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#292929] mb-6">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#181818] border border-[#292929] text-[#E5C34B] flex items-center justify-center">
              <Zap className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Recommended Opportunities For You</h2>
              <p className="text-xs text-[#A1A1A1]">Based on your ATS verified profile and college placement eligibility</p>
            </div>
          </div>

          {/* Category Filter Pills */}
          <div className="flex items-center gap-2 text-xs">
            <button
              onClick={() => setSelectedCategory('all')}
              className={`px-3 py-1.5 rounded-lg font-mono text-[11px] transition-colors cursor-pointer ${
                selectedCategory === 'all'
                  ? 'bg-[#E5C34B] text-black font-bold'
                  : 'bg-[#181818] text-[#A1A1A1] hover:text-white border border-[#292929]'
              }`}
            >
              All Matches
            </button>
            <button
              onClick={() => setSelectedCategory('ai')}
              className={`px-3 py-1.5 rounded-lg font-mono text-[11px] transition-colors cursor-pointer ${
                selectedCategory === 'ai'
                  ? 'bg-[#E5C34B] text-black font-bold'
                  : 'bg-[#181818] text-[#A1A1A1] hover:text-white border border-[#292929]'
              }`}
            >
              AI & ML
            </button>
            <button
              onClick={() => setSelectedCategory('cloud')}
              className={`px-3 py-1.5 rounded-lg font-mono text-[11px] transition-colors cursor-pointer ${
                selectedCategory === 'cloud'
                  ? 'bg-[#E5C34B] text-black font-bold'
                  : 'bg-[#181818] text-[#A1A1A1] hover:text-white border border-[#292929]'
              }`}
            >
              Cloud
            </button>
            <button
              onClick={() => setSelectedCategory('web')}
              className={`px-3 py-1.5 rounded-lg font-mono text-[11px] transition-colors cursor-pointer ${
                selectedCategory === 'web'
                  ? 'bg-[#E5C34B] text-black font-bold'
                  : 'bg-[#181818] text-[#A1A1A1] hover:text-white border border-[#292929]'
              }`}
            >
              Full-Stack
            </button>
          </div>
        </div>

        {/* Job Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredJobs.map((job) => (
            <div
              key={job.id}
              className="p-5 rounded-xl bg-[#0B0B0B] border border-[#292929] hover:border-[#E5C34B]/40 transition-all group flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-3 mb-2">
                  <div>
                    <span className="text-[11px] font-mono text-[#A1A1A1] uppercase tracking-wider">{job.company}</span>
                    <h3 className="text-sm font-bold text-white group-hover:text-[#E5C34B] transition-colors">
                      {job.role}
                    </h3>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-xs font-mono font-bold text-[#E5C34B]">{job.matchScore}% Match</span>
                    <span className="block text-[10px] text-[#A1A1A1]">{job.ctc}</span>
                  </div>
                </div>

                <p className="text-xs text-[#A1A1A1] mb-3">{job.location} • {job.type}</p>

                {/* Skill Chips */}
                <div className="flex flex-wrap gap-1.5 mb-4">
                  {job.skills.map((skill, sIdx) => (
                    <span
                      key={sIdx}
                      className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#181818] border border-[#292929] text-[#A1A1A1]"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-[#292929] flex items-center justify-between text-xs">
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${job.statusColor}`}>
                  {job.status}
                </span>
                <button
                  onClick={() => onNavigate && onNavigate('/jobs')}
                  className="text-white hover:text-[#E5C34B] font-semibold text-xs flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <span>Apply Now</span>
                  <ChevronRight className="w-3.5 h-3.5 text-[#E5C34B]" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-5 pt-4 border-t border-[#292929] flex items-center justify-between text-xs">
          <span className="text-[#A1A1A1]">18 placement drives currently registered for your cohort</span>
          <button
            onClick={() => onNavigate && onNavigate('/jobs')}
            className="text-[#E5C34B] hover:text-[#F0D77A] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <span>Explore All Jobs</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* ── Two Column Split: Resumes & Skills | Live Timeline & Calendar ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        
        {/* Left Column: ATS Resumes & Skill Verification (7 cols) */}
        <div className="lg:col-span-7 space-y-6">

          {/* ATS Resume Vault Preview */}
          <div className="bg-[#121212] rounded-2xl border border-[#292929] p-6 shadow-sm">
            <div className="flex items-center justify-between pb-4 border-b border-[#292929] mb-5">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#181818] border border-[#292929] text-[#E5C34B] flex items-center justify-center">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-white">Your ATS Resumes</h2>
                  <p className="text-xs text-[#A1A1A1]">Pre-configured for recruiter parsing algorithms</p>
                </div>
              </div>
              <button
                onClick={() => onNavigate && onNavigate('/resume')}
                className="text-xs font-semibold text-[#E5C34B] hover:text-[#F0D77A] flex items-center gap-1 cursor-pointer"
              >
                <span>Builder</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-3.5">
              {savedResumes.map((res) => (
                <div
                  key={res.id}
                  className="p-4 rounded-xl bg-[#0B0B0B] border border-[#292929] hover:border-[#E5C34B]/30 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h4 className="text-xs sm:text-sm font-bold text-white">{res.name}</h4>
                      {res.isPrimary && (
                        <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-[#E5C34B]/20 text-[#E5C34B] border border-[#E5C34B]/40">
                          PRIMARY
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#A1A1A1] font-mono">{res.version} • {res.lastModified}</p>
                    <div className="flex items-center gap-3 text-[10px] font-mono text-[#888888] pt-1">
                      <span>Keywords: {res.breakdown.keywords}</span>
                      <span>Format: {res.breakdown.formatting}</span>
                      <span>Relevance: {res.breakdown.relevance}</span>
                    </div>
                  </div>

                  <div className="flex sm:flex-col items-center sm:items-end justify-between shrink-0 gap-2">
                    <div className="text-right">
                      <span className="text-xs font-mono text-[#A1A1A1]">ATS Score</span>
                      <div className="text-base font-extrabold text-[#E5C34B]">{res.atsScore}/100</div>
                    </div>
                    <button
                      onClick={() => onNavigate && onNavigate('/resume')}
                      className="px-3 py-1.5 rounded-lg bg-[#181818] hover:bg-[#222222] border border-[#292929] text-white text-xs font-medium cursor-pointer transition-colors"
                    >
                      Edit
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Skill Verification Matrix */}
          <div className="bg-[#121212] rounded-2xl border border-[#292929] p-6 shadow-sm">
            <div className="flex items-center justify-between pb-4 border-b border-[#292929] mb-5">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#181818] border border-[#292929] text-[#E5C34B] flex items-center justify-center">
                  <Code2 className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-white">Skill Verification Matrix</h2>
                  <p className="text-xs text-[#A1A1A1]">Benchmarked against Infosys, Wipro, and TCS intake requirements</p>
                </div>
              </div>
              <span className="text-xs font-mono text-[#E5C34B]">14 Verified</span>
            </div>

            <div className="space-y-4">
              {skillMatrix.map((item, idx) => (
                <div key={idx} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-white">{item.name}</span>
                      {item.verified ? (
                        <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-1.5 py-0.2 rounded">
                          Verified
                        </span>
                      ) : (
                        <span className="text-[10px] font-mono text-amber-300 bg-amber-400/10 border border-amber-400/30 px-1.5 py-0.2 rounded">
                          {item.note || 'In Progress'}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-xs font-mono">
                      <span className="text-[#A1A1A1]">{item.level}</span>
                      <span className="text-[#E5C34B] font-bold">{item.progress}%</span>
                    </div>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-[#181818] overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#D9B43F] to-[#F0D77A] rounded-full transition-all duration-500"
                      style={{ width: `${item.progress}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-5 pt-4 border-t border-[#292929] flex items-center justify-between text-xs">
              <span className="text-[#A1A1A1]">Faculty validation sync active</span>
              <button
                onClick={() => onNavigate && onNavigate('/profile')}
                className="text-[#E5C34B] hover:text-[#F0D77A] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <span>Update Skill Profile</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

        </div>

        {/* Right Column: Timeline, Calendar & Placement Cell (5 cols) */}
        <div className="lg:col-span-5 space-y-6">

          {/* Recent Timeline Activity Feed */}
          <div className="bg-[#121212] rounded-2xl border border-[#292929] p-6 shadow-sm">
            <div className="flex items-center justify-between pb-4 border-b border-[#292929] mb-4">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#E5C34B]" />
                <h3 className="text-sm font-bold text-white">Recent Activity & Updates</h3>
              </div>
              <span className="text-[10px] font-mono text-[#E5C34B]">Live Timeline</span>
            </div>

            <div className="space-y-3.5">
              {recentActivities.map((act) => {
                const Icon = act.icon;
                return (
                  <div
                    key={act.id}
                    className="p-3.5 rounded-xl bg-[#0B0B0B] border border-[#292929] hover:border-[#E5C34B]/30 transition-all flex items-start gap-3"
                  >
                    <div className="w-7 h-7 rounded-lg bg-[#181818] border border-[#292929] text-[#E5C34B] flex items-center justify-center shrink-0 mt-0.5">
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <h4 className="text-xs font-bold text-white truncate">{act.title}</h4>
                        <span className={`text-[9px] font-mono px-1.5 py-0.5 rounded border shrink-0 ${act.badgeColor}`}>
                          {act.badge}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#A1A1A1] leading-relaxed">{act.detail}</p>
                      <span className="text-[10px] font-mono text-[#666666] mt-1.5 block">
                        {act.timestamp}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Placement Calendar & Drive Dates */}
          <div className="bg-[#121212] rounded-2xl border border-[#292929] p-6 shadow-sm">
            <div className="flex items-center justify-between pb-3.5 border-b border-[#292929] mb-4">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#E5C34B]" />
                <h3 className="text-sm font-bold text-white">Upcoming Campus Drives</h3>
              </div>
              <span className="text-[10px] font-mono text-[#E5C34B]">CAMPUS CALENDAR</span>
            </div>

            <div className="space-y-3.5">
              {placementDrives.map((item, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-xl bg-[#0B0B0B] border border-[#292929] flex items-start gap-3"
                >
                  <div
                    className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                      item.active ? 'bg-[#E5C34B] animate-pulse' : 'bg-neutral-600'
                    }`}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <h4 className="text-xs font-bold text-white truncate">{item.company}</h4>
                      <span className="text-[9px] font-mono text-[#E5C34B] bg-[#181818] px-1.5 py-0.5 rounded border border-[#292929] shrink-0">
                        {item.date}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#A1A1A1]">{item.time}</p>
                    <p className="text-[10px] font-mono text-[#888888] mt-0.5">{item.venue}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-5 pt-3.5 border-t border-[#292929]">
              <button
                onClick={() => onNavigate && onNavigate('/companies')}
                className="w-full py-2.5 rounded-xl bg-[#181818] hover:bg-[#202020] text-xs font-semibold text-white hover:text-[#E5C34B] border border-[#292929] transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>View All 6 Visiting Companies</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#E5C34B]" />
              </button>
            </div>
          </div>

          {/* AI Career Coach Intelligence Note */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-[#121212] via-[#161616] to-[#121212] border border-[#E5C34B]/30 text-xs shadow-md">
            <div className="flex items-center gap-2 mb-2">
              <Sparkles className="w-4 h-4 text-[#E5C34B]" />
              <span className="font-bold text-white">AI Placement Diagnostic Tip</span>
            </div>
            <p className="text-[11px] text-[#A1A1A1] leading-relaxed">
              Adding your recent Docker containerization repository to your primary resume will boost your match for Wipro's Cloud Solutions internship from <strong className="text-white">93% to 98%</strong>.
            </p>
          </div>

          {/* Institutional Compliance Card */}
          <div className="p-4 rounded-2xl bg-[#121212] border border-[#292929] text-xs text-[#A1A1A1]">
            <div className="flex items-center gap-2 mb-2">
              <ShieldCheck className="w-4 h-4 text-[#E5C34B]" />
              <span className="font-bold text-white">Dr. B. B. Hegde Placement Department</span>
            </div>
            <p className="text-[11px] leading-relaxed">
              Dr. B. B. Hegde First Grade College, Kundapura. Verified candidates on Bimba AI 2.0 receive priority interview scheduling during campus recruitment drives.
            </p>
          </div>

        </div>

      </div>
    </div>
  );
}
