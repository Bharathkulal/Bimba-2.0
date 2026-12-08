import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Edit3,
  CheckCircle2,
  AlertTriangle,
  Eye,
  RefreshCw,
  BarChart3,
  User,
  GraduationCap,
  Briefcase,
  Building2,
  FolderGit2,
  Cpu,
  Users,
  Award,
  Trophy,
  Layers,
} from 'lucide-react';
import { resumeApi } from '../../services/resumeApi';
import {
  PersonalInfoReviewScreen,
  EducationReviewScreen,
} from './review/PersonalAndEducationScreens';
import {
  ExperienceAndInternshipReviewScreen,
  ProjectReviewScreen,
} from './review/ExperienceAndProjectsScreens';
import {
  SkillsReviewScreen,
  CertificationsAndAdditionalScreen,
} from './review/SkillsAndExtrasScreens';
import MissingAttentionScreen from './review/MissingAttentionScreen';
import UpdatedResumePreviewScreen from './review/UpdatedResumePreviewScreen';

const REVIEW_STATUS_META = {
  reviewed: { label: 'Reviewed', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  updated: { label: 'Updated', cls: 'bg-sky-50 text-sky-800 border-sky-200' },
  needs_review: { label: 'Needs Review', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  missing_information: { label: 'Missing Information', cls: 'bg-red-50 text-red-800 border-red-200' },
  not_started: { label: 'Not Started', cls: 'bg-neutral-100 text-neutral-700 border-neutral-300' },
};

export default function Phase3ReviewWorkspace({
  resumeRecord,
  initialParsedPayload,
  onPayloadChange,
  onRerunParsing,
  onBack,
  onApproved,
}) {
  const resumeId = resumeRecord?.id;
  const [payload, setPayload] = useState(initialParsedPayload);
  const [sectionReviews, setSectionReviews] = useState(
    () => initialParsedPayload?.section_reviews || resumeRecord?.phase3_section_reviews || {}
  );
  // Screens: 'dashboard' | 'personal_info' | 'education' | 'experience' | 'internships' | 'projects' | 'skills' | 'certifications' | 'achievements' | 'additional_information' | 'missing' | 'preview' | 'coverage'
  const [screen, setScreen] = useState('dashboard');
  const [expandedCards, setExpandedCards] = useState({});
  const [saving, setSaving] = useState(false);
  const [approving, setApproving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');

  const parsed = payload?.parsed_data || {};
  const initialBaseline = payload?.initial_parsed_data || parsed;
  const report = payload?.verification_report || null;

  const pagesMap = useMemo(() => {
    const map = {};
    for (const p of resumeRecord?.pages || []) {
      map[p.page_number] = p.text;
    }
    return map;
  }, [resumeRecord]);

  const attentionItems = useMemo(() => {
    const items = report?.items || [];
    return items.filter((i) =>
      ['missing', 'ambiguous', 'unclassified', 'unreadable', 'potentially_duplicated'].includes(i.category)
    );
  }, [report]);

  const persistParsedAndReviews = async (nextParsed, nextReviewsUpdates = {}, resolutions = [], nextScreen = 'dashboard') => {
    setSaving(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const mergedReviews = { ...sectionReviews, ...nextReviewsUpdates };
      const res = await resumeApi.updatePhase2Parsed(resumeId, {
        parsed_data: nextParsed,
        resolutions,
        section_reviews: mergedReviews,
      });
      setPayload(res);
      setSectionReviews(res.section_reviews || mergedReviews);
      if (onPayloadChange) onPayloadChange(res);
      setNoticeMsg('Changes saved and verification status updated.');
      if (nextScreen) setScreen(nextScreen);
    } catch (err) {
      setErrorMsg(err.message || 'Unable to save review changes.');
    } finally {
      setSaving(false);
    }
  };

  // Derive 10 Section Cards strictly from real Phase 2 data + Phase 3 review status
  const dashboardSections = useMemo(() => {
    const pi = parsed.personal_info || {};
    const piCount = [pi.full_name, pi.email, pi.phone, pi.location, pi.linkedin, pi.github, pi.portfolio, ...(pi.other_links || [])].filter(Boolean).length;

    const ts = parsed.technical_skills || {};
    const techList = [
      ...(ts.programming_languages || []),
      ...(ts.frameworks || []),
      ...(ts.libraries || []),
      ...(ts.databases || []),
      ...(ts.developer_tools || []),
      ...(ts.cloud_technologies || []),
      ...(ts.ai_ml_technologies || []),
      ...(ts.other_technical_skills || []),
    ];
    const softList = parsed.soft_skills || [];

    const add = parsed.additional_information || {};
    const achList = [...(add.achievements || []), ...(add.awards || [])];
    const otherAddCount = [
      ...(add.publications || []),
      ...(add.research || []),
      ...(add.volunteer_experience || []),
      ...(add.languages || []),
      ...(add.hobbies || []),
      ...(add.positions_of_responsibility || []),
      ...(add.professional_memberships || []),
      ...(add.references || []),
      ...(add.other_information || []),
    ].length + (parsed.custom_sections || []).length;

    const computeStatus = (key, count, defaultHasIssue = false) => {
      if (sectionReviews[key]) return sectionReviews[key];
      if (count === 0) return 'missing_information';
      if (defaultHasIssue) return 'needs_review';
      return 'not_started';
    };

    return [
      {
        key: 'personal_info',
        title: 'Personal Information',
        icon: User,
        count: piCount,
        status: computeStatus('personal_info', piCount, !pi.email || !pi.full_name),
        screen: 'personal_info',
        preview: [pi.full_name, pi.email, pi.phone, pi.location].filter(Boolean).join(' • ') || 'No contact fields populated yet.',
      },
      {
        key: 'education',
        title: 'Education',
        icon: GraduationCap,
        count: (parsed.education || []).length,
        status: computeStatus(
          'education',
          (parsed.education || []).length,
          (parsed.education || []).some((e) => e.verification_status === 'ambiguous' || e.verification_status === 'needs_review')
        ),
        screen: 'education',
        preview:
          (parsed.education || [])
            .map((e) => `${e.institution || 'Institution'} — ${e.degree || e.course || 'Degree'}`)
            .join(' | ') || 'No education entries extracted.',
      },
      {
        key: 'work_experience',
        title: 'Experience',
        icon: Briefcase,
        count: (parsed.work_experience || []).length,
        status: computeStatus(
          'work_experience',
          (parsed.work_experience || []).length,
          (parsed.work_experience || []).some((w) => w.verification_status === 'ambiguous')
        ),
        screen: 'experience',
        preview:
          (parsed.work_experience || [])
            .map((w) => `${w.job_title || 'Role'} at ${w.company_name || 'Company'}`)
            .join(' | ') || 'No full-time work experience entries parsed.',
      },
      {
        key: 'internships',
        title: 'Internships',
        icon: Building2,
        count: (parsed.internships || []).length,
        status: computeStatus('internships', (parsed.internships || []).length, false),
        screen: 'internships',
        preview:
          (parsed.internships || [])
            .map((i) => `${i.internship_title || 'Intern'} at ${i.organization || 'Organization'}`)
            .join(' | ') || 'No internship entries parsed.',
      },
      {
        key: 'projects',
        title: 'Projects',
        icon: FolderGit2,
        count: (parsed.projects || []).length,
        status: computeStatus(
          'projects',
          (parsed.projects || []).length,
          (parsed.projects || []).some((p) => !p.project_title)
        ),
        screen: 'projects',
        preview:
          (parsed.projects || [])
            .map((p, idx) => p.project_title || `Project #${idx + 1} (Untitled)`)
            .join(' | ') || 'No projects parsed.',
      },
      {
        key: 'technical_skills',
        title: 'Technical Skills',
        icon: Cpu,
        count: techList.length,
        status: computeStatus('technical_skills', techList.length, false),
        screen: 'skills',
        preview: techList.slice(0, 10).join(', ') || 'No technical skills parsed.',
      },
      {
        key: 'soft_skills',
        title: 'Soft Skills',
        icon: Users,
        count: softList.length,
        status: computeStatus('soft_skills', softList.length, false),
        screen: 'skills',
        preview: softList.join(', ') || 'No soft skills parsed.',
      },
      {
        key: 'certifications',
        title: 'Certifications',
        icon: Award,
        count: (parsed.certifications || []).length,
        status: computeStatus('certifications', (parsed.certifications || []).length, false),
        screen: 'certifications',
        preview:
          (parsed.certifications || []).map((c) => c.certification_name).filter(Boolean).join(' | ') ||
          'No certifications parsed.',
      },
      {
        key: 'achievements',
        title: 'Achievements',
        icon: Trophy,
        count: achList.length,
        status: computeStatus('achievements', achList.length, false),
        screen: 'achievements',
        preview: achList.slice(0, 4).join(' | ') || 'No achievements or awards listed.',
      },
      {
        key: 'additional_information',
        title: 'Additional Information',
        icon: Layers,
        count: otherAddCount,
        status: computeStatus('additional_information', otherAddCount, (parsed.custom_sections || []).length > 0),
        screen: 'additional_information',
        preview:
          [
            ...(parsed.custom_sections || []).map((cs) => `${cs.section_title} (${cs.items?.length || 0})`),
            add.languages?.length ? `Languages (${add.languages.length})` : '',
            add.publications?.length ? `Publications (${add.publications.length})` : '',
            add.volunteer_experience?.length ? `Volunteer (${add.volunteer_experience.length})` : '',
          ]
            .filter(Boolean)
            .join(' • ') || 'Languages, publications, volunteer work, and custom sections.',
      },
    ];
  }, [parsed, sectionReviews]);

  const reviewedCount = dashboardSections.filter((s) => s.status === 'reviewed').length;
  const progressPct = Math.round((reviewedCount / dashboardSections.length) * 100);

  const handleApproveFinal = async () => {
    setApproving(true);
    setErrorMsg('');
    try {
      const approved = await resumeApi.approvePhase2Parsed(resumeId, {
        parsed_data: parsed,
        section_reviews: sectionReviews,
        confirm_review_acknowledged: true,
      });
      if (onApproved) onApproved(approved);
    } catch (err) {
      setErrorMsg(err.message || 'Approval failed.');
    } finally {
      setApproving(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="w-full max-w-4xl mx-auto bg-white text-[#111827] rounded-2xl border border-neutral-200 shadow-sm p-4 sm:p-8 space-y-6 font-['Inter',sans-serif] overflow-x-hidden"
    >
      {/* Top Context Pill */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {onBack && screen === 'dashboard' ? (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F3F4F6] hover:bg-neutral-200 text-xs font-semibold text-[#1F2937] cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Resumes</span>
          </button>
        ) : (
          <span className="text-xs font-semibold text-[#6B7280] truncate max-w-[200px] sm:max-w-xs">
            {resumeRecord?.title}
          </span>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full bg-orange-50 text-[#EA580C] border border-orange-200">
            Phase 3 • Extracted Data Review
          </span>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}
      {noticeMsg && screen === 'dashboard' && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{noticeMsg}</span>
        </div>
      )}

      {/* ── SCREEN 1: RESUME REVIEW DASHBOARD ──────────────────────────────── */}
      {screen === 'dashboard' && (
        <div className="space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111827]">
              Let&rsquo;s Review Your Resume
            </h1>
            <p className="text-sm sm:text-base text-[#4B5563] leading-relaxed">
              Your resume information has been extracted and organized. Review everything before continuing.
            </p>
          </div>

          {/* Real Review Progress Bar */}
          <div className="p-4 sm:p-5 rounded-2xl bg-[#F8F9FA] border border-neutral-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
              <span className="font-semibold text-[#111827]">
                Review Completion ({reviewedCount} of {dashboardSections.length} sections confirmed)
              </span>
              <span className="font-bold text-[#F97316]">{progressPct}%</span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-neutral-200 overflow-hidden">
              <div
                className="h-full bg-[#F97316] rounded-full transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            {report && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-[#4B5563]">
                <span>
                  Phase 2 Item Coverage: <strong>{report.content_coverage_percentage}%</strong> ({report.total_identified_items} items across {report.total_original_pages} page(s))
                </span>
                <button
                  type="button"
                  onClick={() => setScreen('coverage')}
                  className="inline-flex items-center gap-1 font-semibold text-[#EA580C] hover:underline cursor-pointer"
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  <span>View Coverage Breakdown</span>
                </button>
              </div>
            )}
          </div>

          {/* Dedicated Attention Banner */}
          <div
            className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              attentionItems.length > 0
                ? 'bg-amber-50 border-amber-200 text-amber-950'
                : 'bg-[#F8F9FA] border-neutral-200 text-[#111827]'
            }`}
          >
            <div className="space-y-0.5">
              <p className="text-sm font-bold flex items-center gap-1.5">
                <AlertTriangle className={`w-4 h-4 shrink-0 ${attentionItems.length > 0 ? 'text-amber-600' : 'text-[#6B7280]'}`} />
                <span>Information That Needs Your Attention</span>
              </p>
              <p className="text-xs text-[#4B5563]">
                {attentionItems.length > 0
                  ? `${attentionItems.length} missing, ambiguous, or unclassified item(s) flagged for review.`
                  : 'All extracted lines have been reviewed and matched.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setScreen('missing')}
              className="px-4 py-2.5 rounded-xl bg-white hover:bg-neutral-100 border border-neutral-300 text-xs font-semibold text-[#111827] shrink-0 cursor-pointer"
            >
              {attentionItems.length > 0 ? `Review (${attentionItems.length})` : 'Inspect'}
            </button>
          </div>

          {/* 10 Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {dashboardSections.map((sec) => {
              const Icon = sec.icon;
              const badge = REVIEW_STATUS_META[sec.status] || REVIEW_STATUS_META.not_started;
              const isExpanded = Boolean(expandedCards[sec.key]);

              return (
                <div
                  key={sec.key}
                  className="p-4 rounded-2xl bg-[#F8F9FA] border border-neutral-200 flex flex-col justify-between gap-3 min-w-0"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-white border border-neutral-200 text-[#F97316] flex items-center justify-center shrink-0">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-bold text-[#111827] truncate">{sec.title}</h3>
                          <p className="text-xs text-[#6B7280]">
                            {sec.count} {sec.count === 1 ? 'entry' : 'entries'} detected
                          </p>
                        </div>
                      </div>
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>

                    {isExpanded && (
                      <div className="p-3 rounded-xl bg-white border border-neutral-200 text-xs text-[#374151] leading-relaxed break-words">
                        {sec.preview}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-neutral-200">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedCards((prev) => ({ ...prev, [sec.key]: !prev[sec.key] }))
                      }
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#4B5563] hover:text-[#111827] cursor-pointer"
                    >
                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      <span>{isExpanded ? 'Collapse' : 'Expand'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setScreen(sec.screen)}
                      className="px-3.5 py-1.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Primary Dashboard Actions */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-3 border-t border-neutral-200">
            {onRerunParsing && (
              <button
                type="button"
                onClick={onRerunParsing}
                className="px-4 py-3 rounded-xl bg-[#F3F4F6] hover:bg-neutral-200 text-xs font-semibold text-[#374151] inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Re-run AI Parsing</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setScreen('preview')}
              className="px-6 py-3.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer sm:ml-auto"
            >
              <Eye className="w-4 h-4" />
              <span>Preview Updated Resume &amp; Approve →</span>
            </button>
          </div>
        </div>
      )}

      {/* ── OPTIONAL COVERAGE BREAKDOWN VIEW ───────────────────────────────── */}
      {screen === 'coverage' && report && (
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setScreen('dashboard')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F3F4F6] text-xs font-semibold text-[#1F2937] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Dashboard</span>
            </button>
            <span className="text-xs font-semibold text-[#EA580C]">Phase 2 Coverage Report</span>
          </div>

          <h2 className="text-xl font-bold text-[#111827]">Content Verification Breakdown</h2>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              ['Preserved', report.preserved_count],
              ['Reworded', report.reworded_count],
              ['Missing', report.missing_count],
              ['Unclassified', report.unclassified_count],
              ['Ambiguous', report.ambiguous_count],
              ['Unreadable OCR', report.unreadable_count],
              ['Duplicates', report.potentially_duplicated_count],
              ['Coverage %', `${report.content_coverage_percentage}%`],
            ].map(([lbl, val]) => (
              <div key={lbl} className="p-3.5 rounded-xl bg-[#F8F9FA] border border-neutral-200">
                <span className="text-[11px] text-[#6B7280] block">{lbl}</span>
                <strong className="text-lg text-[#111827]">{val}</strong>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── SCREEN 2: PERSONAL INFORMATION ─────────────────────────────────── */}
      {screen === 'personal_info' && (
        <PersonalInfoReviewScreen
          personalInfo={parsed.personal_info}
          initialPersonalInfo={initialBaseline.personal_info}
          pagesMap={pagesMap}
          saving={saving}
          onBack={() => setScreen('dashboard')}
          onSaveSection={(_, cleanedPi, reviewStatus) =>
            persistParsedAndReviews(
              { ...parsed, personal_info: cleanedPi },
              { personal_info: reviewStatus },
              [],
              'dashboard'
            )
          }
        />
      )}

      {/* ── SCREEN 3: EDUCATION ────────────────────────────────────────────── */}
      {screen === 'education' && (
        <EducationReviewScreen
          education={parsed.education || []}
          initialEducation={initialBaseline.education || []}
          pagesMap={pagesMap}
          saving={saving}
          onBack={() => setScreen('dashboard')}
          onSaveSection={(_, updatedEdu, reviewStatus) =>
            persistParsedAndReviews(
              { ...parsed, education: updatedEdu },
              { education: reviewStatus },
              [],
              reviewStatus === 'reviewed' ? 'dashboard' : null
            )
          }
        />
      )}

      {/* ── SCREEN 4: EXPERIENCE & INTERNSHIPS ─────────────────────────────── */}
      {(screen === 'experience' || screen === 'internships') && (
        <ExperienceAndInternshipReviewScreen
          workExperience={parsed.work_experience || []}
          internships={parsed.internships || []}
          initialWork={initialBaseline.work_experience || []}
          initialInternships={initialBaseline.internships || []}
          defaultTab={screen === 'internships' ? 'internships' : 'work'}
          pagesMap={pagesMap}
          saving={saving}
          onBack={() => setScreen('dashboard')}
          onSaveExperience={(sectionKey, updatedArr, reviewStatus) =>
            persistParsedAndReviews(
              { ...parsed, [sectionKey]: updatedArr },
              { [sectionKey]: reviewStatus },
              [],
              reviewStatus === 'reviewed' ? 'dashboard' : null
            )
          }
        />
      )}

      {/* ── SCREEN 5: PROJECTS ─────────────────────────────────────────────── */}
      {screen === 'projects' && (
        <ProjectReviewScreen
          projects={parsed.projects || []}
          initialProjects={initialBaseline.projects || []}
          pagesMap={pagesMap}
          saving={saving}
          onBack={() => setScreen('dashboard')}
          onSaveSection={(_, updatedProjs, reviewStatus) =>
            persistParsedAndReviews(
              { ...parsed, projects: updatedProjs },
              { projects: reviewStatus },
              [],
              reviewStatus === 'reviewed' ? 'dashboard' : null
            )
          }
        />
      )}

      {/* ── SCREEN 6: SKILLS ───────────────────────────────────────────────── */}
      {screen === 'skills' && (
        <SkillsReviewScreen
          technicalSkills={parsed.technical_skills || {}}
          softSkills={parsed.soft_skills || []}
          skillProficiencies={parsed.skill_proficiencies || {}}
          initialTechnicalSkills={initialBaseline.technical_skills || {}}
          initialSoftSkills={initialBaseline.soft_skills || []}
          pagesMap={pagesMap}
          saving={saving}
          onBack={() => setScreen('dashboard')}
          onSaveSkills={(nextTech, nextSoft, nextProf, reviewStatus) =>
            persistParsedAndReviews(
              {
                ...parsed,
                technical_skills: nextTech,
                soft_skills: nextSoft,
                skill_proficiencies: nextProf,
              },
              {
                technical_skills: reviewStatus,
                soft_skills: reviewStatus,
              },
              [],
              'dashboard'
            )
          }
        />
      )}

      {/* ── SCREEN 7: CERTIFICATIONS, ACHIEVEMENTS & ADDITIONAL ────────────── */}
      {(screen === 'certifications' || screen === 'achievements' || screen === 'additional_information') && (
        <CertificationsAndAdditionalScreen
          certifications={parsed.certifications || []}
          additionalInfo={parsed.additional_information || {}}
          customSections={parsed.custom_sections || []}
          initialCertifications={initialBaseline.certifications || []}
          initialCustomSections={initialBaseline.custom_sections || []}
          defaultFocus={screen}
          pagesMap={pagesMap}
          saving={saving}
          onBack={() => setScreen('dashboard')}
          onSaveExtras={(nextCerts, nextAddInfo, nextCustoms, reviewUpdates) => {
            const stayOnScreen = !reviewUpdates?.achievements;
            persistParsedAndReviews(
              {
                ...parsed,
                certifications: nextCerts,
                additional_information: nextAddInfo,
                custom_sections: nextCustoms,
              },
              reviewUpdates || {},
              [],
              stayOnScreen ? null : 'dashboard'
            );
          }}
        />
      )}

      {/* ── SCREEN 12: MISSING INFORMATION REVIEW ──────────────────────────── */}
      {screen === 'missing' && (
        <MissingAttentionScreen
          attentionItems={attentionItems}
          pagesMap={pagesMap}
          saving={saving}
          onBack={() => setScreen('dashboard')}
          onContinuePreview={() => setScreen('preview')}
          onResolveItem={(item, action, extra = {}) =>
            persistParsedAndReviews(
              parsed,
              {},
              [
                {
                  item_id: item.item_id,
                  action,
                  target_section: extra.target_section,
                  custom_section_title: extra.custom_section_title,
                },
              ],
              null
            )
          }
        />
      )}

      {/* ── PREVIEW UPDATED RESUME & APPROVE ───────────────────────────────── */}
      {screen === 'preview' && (
        <UpdatedResumePreviewScreen
          parsedData={parsed}
          reviewedCount={reviewedCount}
          totalSections={dashboardSections.length}
          attentionCount={attentionItems.length}
          approving={approving}
          onBack={() => setScreen('dashboard')}
          onEditDashboard={() => setScreen('dashboard')}
          onReviewAttention={() => setScreen('missing')}
          onApprove={handleApproveFinal}
        />
      )}
    </motion.div>
  );
}
