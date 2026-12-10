import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Award,
  Briefcase,
  CheckCircle2,
  Code2,
  Edit3,
  ExternalLink,
  FileText,
  FolderGit2,
  GraduationCap,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Power,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { placementApi } from '../../services/placementApi';
import {
  PLACEMENT_STATUS_STYLES,
  PlacementStatusModal,
  StudentFormModal,
} from '../../components/placement/StudentModals';
import { safeExternalUrl } from '../../utils/safeUrl';

function SectionCard({ title, icon: Icon, count, children }) {
  return (
    <div className="bg-[#141414] border border-[#262626] rounded-2xl p-5 space-y-4">
      <div className="flex items-center justify-between gap-2 border-b border-[#222222] pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#D6B46A]/10 border border-[#D6B46A]/30 flex items-center justify-center">
            <Icon className="w-4 h-4 text-[#D6B46A]" />
          </div>
          <h2 className="text-sm font-bold text-white">{title}</h2>
        </div>
        {typeof count === 'number' && (
          <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-[#1E1E1E] border border-[#2E2E2E] text-[#A0A0A0]">
            {count}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

export default function PlacementStudentDetailPage() {
  const { studentId } = useParams();
  const navigate = useNavigate();

  const [student, setStudent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const [editOpen, setEditOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [togglingActive, setTogglingActive] = useState(false);

  const loadStudent = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await placementApi.getStudentProfile(studentId);
      setStudent(res);
    } catch (err) {
      setError(err.message || 'Unable to load complete student profile.');
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    loadStudent();
  }, [loadStudent]);

  const handleToggleActive = async () => {
    if (!student) return;
    setTogglingActive(true);
    setToast('');
    try {
      const updated = await placementApi.toggleStudentStatus(student.id, !student.is_active);
      setStudent(updated);
      setToast(
        updated.is_active
          ? 'Student record activated cleanly.'
          : 'Student record deactivated (historical data preserved).'
      );
    } catch (err) {
      setError(err.message || 'Failed to update student status.');
    } finally {
      setTogglingActive(false);
    }
  };

  return (
    <div className="bg-[#0B0B0B] text-white rounded-3xl border border-[#262626] shadow-2xl p-4 sm:p-6 lg:p-8 space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('/placement/students')}
          className="self-start px-3.5 py-2 rounded-xl bg-[#151515] hover:bg-[#1E1E1E] border border-[#292929] text-xs font-semibold text-[#D4D4D4] inline-flex items-center gap-2 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-[#D6B46A]" />
          <span>Back to Student Directory</span>
        </button>

        {student && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setStatusOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-[#191919] hover:bg-[#232323] border border-[#D6B46A]/40 text-xs font-semibold text-[#E4C680] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Award className="w-3.5 h-3.5" />
              <span>Placement Status</span>
            </button>
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-[#D6B46A] hover:bg-[#E4C680] text-black text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit Profile</span>
            </button>
            <button
              type="button"
              disabled={togglingActive}
              onClick={handleToggleActive}
              className={`px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                student.is_active
                  ? 'bg-red-500/10 hover:bg-red-500/20 border-red-500/35 text-red-300'
                  : 'bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/35 text-emerald-300'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              <span>{student.is_active ? 'Deactivate' : 'Activate'}</span>
            </button>
          </div>
        )}
      </div>

      {toast && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {loading && (
        <div className="py-20 text-center space-y-3">
          <Loader2 className="w-7 h-7 animate-spin text-[#D6B46A] mx-auto" />
          <p className="text-xs font-mono text-[#A0A0A0]">Loading complete student dossier...</p>
        </div>
      )}

      {!loading && error && (
        <div className="bg-[#141414] border border-red-500/40 rounded-2xl p-6 text-center space-y-3">
          <ShieldAlert className="w-8 h-8 text-red-400 mx-auto" />
          <div className="text-sm font-bold text-white">Unable to Load Student Profile</div>
          <p className="text-xs text-[#A0A0A0]">{error}</p>
          <button
            type="button"
            onClick={loadStudent}
            className="px-4 py-2 rounded-xl bg-[#D6B46A] text-black text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
      )}

      {!loading && student && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="space-y-6"
        >
          {/* Student Hero Header Card */}
          <div className="bg-gradient-to-br from-[#161616] to-[#111111] border border-[#2A2A2A] rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
              <div className="flex items-start gap-4 min-w-0">
                {safeExternalUrl(student.avatar_url) ? (
                  <img
                    src={safeExternalUrl(student.avatar_url)}
                    alt={student.full_name}
                    className="w-16 h-16 rounded-2xl object-cover border border-[#D6B46A]/40 shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-[#D6B46A]/15 border border-[#D6B46A]/40 text-[#E4C680] font-bold text-2xl flex items-center justify-center shrink-0">
                    {(student.full_name || 'S').charAt(0).toUpperCase()}
                  </div>
                )}

                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-xl sm:text-2xl font-bold text-white truncate">
                      {student.full_name}
                    </h1>
                    {student.usn && (
                      <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-[#1F1F1F] border border-[#333333] text-[#E4C680]">
                        {student.usn}
                      </span>
                    )}
                    <span
                      className={`text-[11px] px-2.5 py-0.5 rounded-full border ${
                        PLACEMENT_STATUS_STYLES[student.placement_status] ||
                        'bg-zinc-900 text-zinc-200 border-zinc-700'
                      }`}
                    >
                      {student.placement_status}
                    </span>
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full border ${
                        student.is_active
                          ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                          : 'bg-red-500/10 text-red-300 border-red-500/30'
                      }`}
                    >
                      {student.is_active ? 'Active' : 'Deactivated'}
                    </span>
                  </div>

                  <p className="text-xs text-[#A0A0A0]">
                    {student.department || 'Department Unassigned'}
                    {student.semester ? ` • Semester ${student.semester}` : ''}
                    {student.graduation_year ? ` • Batch ${student.graduation_year}` : ''}
                    {student.academic_year ? ` • AY ${student.academic_year}` : ''}
                  </p>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-[#CCCCCC] pt-1">
                    <span className="inline-flex items-center gap-1.5">
                      <Mail className="w-3.5 h-3.5 text-[#D6B46A]" /> {student.email}
                    </span>
                    {student.phone && (
                      <span className="inline-flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 text-[#D6B46A]" /> {student.phone}
                      </span>
                    )}
                    {student.location && (
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#D6B46A]" /> {student.location}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Eligibility Callout */}
              <div
                className={`p-4 rounded-xl border text-xs max-w-sm shrink-0 ${
                  student.eligible
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                    : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                }`}
              >
                <div className="font-bold flex items-center gap-1.5 mb-1">
                  {student.eligible ? (
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <XCircle className="w-4 h-4 text-amber-400" />
                  )}
                  <span>{student.eligible ? 'Placement Eligible' : 'Not Eligible Under Rules'}</span>
                </div>
                <ul className="space-y-0.5 text-[11px] opacity-90">
                  {(student.eligibility_reasons || []).map((r, i) => (
                    <li key={i}>• {r}</li>
                  ))}
                </ul>
              </div>
            </div>

            {/* External Profile Links */}
            {(student.linkedin || student.github || student.portfolio) && (
              <div className="flex flex-wrap gap-2 pt-1 border-t border-[#222222]">
                {safeExternalUrl(student.linkedin) && (
                  <a
                    href={safeExternalUrl(student.linkedin)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] px-3 py-1.5 rounded-lg bg-[#1C1C1C] hover:bg-[#252525] border border-[#2F2F2F] text-[#E4C680] inline-flex items-center gap-1.5"
                  >
                    LinkedIn <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {safeExternalUrl(student.github) && (
                  <a
                    href={safeExternalUrl(student.github)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] px-3 py-1.5 rounded-lg bg-[#1C1C1C] hover:bg-[#252525] border border-[#2F2F2F] text-[#E4C680] inline-flex items-center gap-1.5"
                  >
                    GitHub <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {safeExternalUrl(student.portfolio) && (
                  <a
                    href={safeExternalUrl(student.portfolio)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] px-3 py-1.5 rounded-lg bg-[#1C1C1C] hover:bg-[#252525] border border-[#2F2F2F] text-[#E4C680] inline-flex items-center gap-1.5"
                  >
                    Portfolio <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            )}

            {/* Key Metrics Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="p-3.5 rounded-xl bg-[#191919] border border-[#262626]">
                <div className="text-[11px] text-[#A0A0A0]">CGPA</div>
                <div className="text-lg font-bold text-white mt-0.5">
                  {student.cgpa !== null && student.cgpa !== undefined ? student.cgpa.toFixed(2) : '—'}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#191919] border border-[#262626]">
                <div className="text-[11px] text-[#A0A0A0]">Backlogs</div>
                <div className="text-lg font-bold text-white mt-0.5">{student.backlogs ?? 0}</div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#191919] border border-[#262626]">
                <div className="text-[11px] text-[#A0A0A0]">AI ATS Score</div>
                <div className="text-lg font-bold text-[#D6B46A] mt-0.5">
                  {student.latest_ats_score !== null && student.latest_ats_score !== undefined
                    ? `${student.latest_ats_score}/100`
                    : 'Not scored'}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#191919] border border-[#262626]">
                <div className="text-[11px] text-[#A0A0A0]">Profile Completion</div>
                <div className="text-lg font-bold text-white mt-0.5">{student.profile_completion}%</div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#191919] border border-[#262626] col-span-2 sm:col-span-1">
                <div className="text-[11px] text-[#A0A0A0]">Applications / Offers</div>
                <div className="text-lg font-bold text-white mt-0.5">
                  {student.applications_count} / {student.offers_count}
                </div>
              </div>
            </div>
          </div>

          {/* Two-Column Detailed Dossier */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Academic History */}
            <SectionCard
              title="Academic History"
              icon={GraduationCap}
              count={student.academic_history?.length || 0}
            >
              {student.academic_history?.length > 0 ? (
                <div className="space-y-3">
                  {student.academic_history.map((edu, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-xl bg-[#191919] border border-[#262626] space-y-1 text-xs"
                    >
                      <div className="font-semibold text-white">
                        {edu.degree || edu.course || 'Academic Qualification'}
                        {edu.field_of_study || edu.specialization
                          ? ` — ${edu.field_of_study || edu.specialization}`
                          : ''}
                      </div>
                      <div className="text-[#A0A0A0]">
                        {edu.institution || edu.college || edu.school || 'Institution'}
                      </div>
                      <div className="flex flex-wrap gap-3 text-[11px] text-[#D6B46A] font-mono">
                        {(edu.start_date || edu.end_date || edu.graduation_year) && (
                          <span>
                            {edu.start_date || ''} {edu.end_date ? `– ${edu.end_date}` : edu.graduation_year || ''}
                          </span>
                        )}
                        {(edu.gpa || edu.cgpa || edu.percentage) && (
                          <span>Score: {edu.gpa || edu.cgpa || edu.percentage}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#888888]">
                  No structured academic history entries recorded yet.
                </p>
              )}
            </SectionCard>

            {/* Technical & Soft Skills */}
            <SectionCard
              title="Technical & Soft Skills"
              icon={Code2}
              count={(student.technical_skills?.length || 0) + (student.soft_skills?.length || 0)}
            >
              <div className="space-y-4 text-xs">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-[#A0A0A0] font-semibold mb-2">
                    Technical Skills
                  </div>
                  {student.technical_skills?.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {student.technical_skills.map((sk) => (
                        <span
                          key={sk}
                          className="px-2.5 py-1 rounded-lg bg-[#1D1D1D] border border-[#2F2F2F] text-[#E4C680] text-[11px] font-medium"
                        >
                          {sk}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[#888888]">No technical skills listed.</p>
                  )}
                </div>

                <div>
                  <div className="text-[11px] uppercase tracking-wider text-[#A0A0A0] font-semibold mb-2">
                    Soft Skills
                  </div>
                  {student.soft_skills?.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {student.soft_skills.map((sk) => (
                        <span
                          key={sk}
                          className="px-2.5 py-1 rounded-lg bg-[#191919] border border-[#2A2A2A] text-[#D4D4D4] text-[11px]"
                        >
                          {sk}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[#888888]">No soft skills listed.</p>
                  )}
                </div>
              </div>
            </SectionCard>

            {/* Uploaded Resumes & ATS Score */}
            <SectionCard
              title="Uploaded Resumes & ATS Intelligence"
              icon={FileText}
              count={student.resumes?.length || 0}
            >
              {student.resumes?.length > 0 ? (
                <div className="space-y-3 text-xs">
                  {student.resumes.map((r) => {
                    const cloudUrl = safeExternalUrl(r.cloudinary_url);
                    return (
                      <div
                        key={r.id}
                        className="p-3.5 rounded-xl bg-[#191919] border border-[#262626] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="font-semibold text-white flex items-center gap-2">
                            <span className="truncate">{r.title}</span>
                            {r.is_default && (
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#D6B46A]/15 text-[#E4C680] border border-[#D6B46A]/30">
                                Default
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#A0A0A0]">
                            {r.page_count} page(s) • {r.total_words} words
                            {r.phase2_approved ? ' • AI Verified' : ''}
                            {r.latest_ats_score !== null && r.latest_ats_score !== undefined
                              ? ` • ATS ${r.latest_ats_score}/100`
                              : ''}
                          </div>
                        </div>
                        {cloudUrl && (
                          <a
                            href={cloudUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="px-3 py-1.5 rounded-lg bg-[#D6B46A] hover:bg-[#E4C680] text-black font-bold text-[11px] inline-flex items-center gap-1.5 shrink-0"
                          >
                            <span>View Original</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    );
                  })}

                  {student.latest_ats_analysis && (
                    <div className="p-3.5 rounded-xl bg-[#121212] border border-[#D6B46A]/30 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#E4C680] inline-flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5" /> Latest AI ATS Breakdown
                        </span>
                        <span className="font-mono font-bold text-white">
                          {student.latest_ats_analysis.overall_score}/100
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11px] text-[#B5B5B5]">
                        {Object.entries(student.latest_ats_analysis.breakdown || {}).map(([k, v]) => (
                          <div key={k} className="flex justify-between bg-[#191919] px-2.5 py-1.5 rounded-lg">
                            <span className="capitalize">{k.replace(/_/g, ' ')}</span>
                            <span className="font-mono text-[#E4C680]">{v}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-[#888888]">No resumes uploaded by this student yet.</p>
              )}
            </SectionCard>

            {/* Internships & Experience */}
            <SectionCard
              title="Internships & Experience"
              icon={Briefcase}
              count={student.internships_and_experience?.length || 0}
            >
              {student.internships_and_experience?.length > 0 ? (
                <div className="space-y-3 text-xs">
                  {student.internships_and_experience.map((exp, idx) => (
                    <div key={idx} className="p-3.5 rounded-xl bg-[#191919] border border-[#262626] space-y-1">
                      <div className="font-semibold text-white">
                        {exp.role || exp.title || 'Intern / Experience'}
                      </div>
                      <div className="text-[#D6B46A] text-[11px]">
                        {exp.company || exp.organization || 'Organization'}
                        {exp.duration || exp.start_date
                          ? ` • ${exp.duration || `${exp.start_date || ''} – ${exp.end_date || 'Present'}`}`
                          : ''}
                      </div>
                      {exp.description && (
                        <p className="text-[#A0A0A0] text-[11px] line-clamp-3">{exp.description}</p>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#888888]">No internship or work experience recorded yet.</p>
              )}
            </SectionCard>

            {/* Projects & Certifications */}
            <SectionCard
              title="Projects & Certifications"
              icon={FolderGit2}
              count={(student.projects?.length || 0) + (student.certifications?.length || 0)}
            >
              <div className="space-y-4 text-xs">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-[#A0A0A0] font-semibold mb-2">
                    Projects
                  </div>
                  {student.projects?.length > 0 ? (
                    <div className="space-y-2.5">
                      {student.projects.map((p, idx) => (
                        <div key={idx} className="p-3 rounded-xl bg-[#191919] border border-[#262626] space-y-1">
                          <div className="font-semibold text-white">{p.name || p.title || 'Project'}</div>
                          {Array.isArray(p.tech_stack) && p.tech_stack.length > 0 && (
                            <div className="text-[11px] text-[#D6B46A] font-mono">
                              {p.tech_stack.join(' • ')}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[#888888]">No projects listed yet.</p>
                  )}
                </div>

                <div>
                  <div className="text-[11px] uppercase tracking-wider text-[#A0A0A0] font-semibold mb-2">
                    Certifications
                  </div>
                  {student.certifications?.length > 0 ? (
                    <div className="space-y-2">
                      {student.certifications.map((c, idx) => (
                        <div
                          key={idx}
                          className="p-2.5 rounded-xl bg-[#191919] border border-[#262626] flex items-center justify-between gap-2"
                        >
                          <span className="font-medium text-white">{c.name || c.title}</span>
                          {c.issuer && <span className="text-[11px] text-[#A0A0A0]">{c.issuer}</span>}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[#888888]">No certifications recorded yet.</p>
                  )}
                </div>
              </div>
            </SectionCard>

            {/* Applied Jobs & Placement History */}
            <SectionCard
              title="Applied Jobs & Placement History"
              icon={UserCheck}
              count={(student.applied_jobs?.length || 0) + (student.placement_offers?.length || 0)}
            >
              <div className="space-y-4 text-xs">
                {student.placement_offers?.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] uppercase tracking-wider text-[#D6B46A] font-semibold">
                      Placement Offers
                    </div>
                    {student.placement_offers.map((off) => (
                      <div
                        key={off.id}
                        className="p-3 rounded-xl bg-[#D6B46A]/10 border border-[#D6B46A]/35 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="font-bold text-white">{off.company_name}</div>
                          <div className="text-[11px] text-[#E4C680]">
                            {off.job_role || 'Placed Role'}
                            {off.package_lpa ? ` • ${off.package_lpa}` : ''}
                          </div>
                        </div>
                        <span className="text-[11px] font-semibold uppercase px-2 py-0.5 rounded-full bg-[#D6B46A] text-black">
                          {off.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div>
                  <div className="text-[11px] uppercase tracking-wider text-[#A0A0A0] font-semibold mb-2">
                    Job Applications
                  </div>
                  {student.applied_jobs?.length > 0 ? (
                    <div className="space-y-2">
                      {student.applied_jobs.map((app) => (
                        <div
                          key={app.id}
                          className="p-3 rounded-xl bg-[#191919] border border-[#262626] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-white truncate">{app.job_title}</div>
                            <div className="text-[11px] text-[#A0A0A0] truncate">{app.company}</div>
                          </div>
                          <span className="text-[11px] capitalize px-2 py-0.5 rounded-full bg-[#242424] text-[#E4C680] border border-[#333333]">
                            {app.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[#888888]">No job applications recorded for this student yet.</p>
                  )}
                </div>
              </div>
            </SectionCard>
          </div>
        </motion.div>
      )}

      <StudentFormModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        student={student}
        onSaved={(updated, msg) => {
          setStudent(updated);
          setToast(msg);
        }}
      />

      <PlacementStatusModal
        open={statusOpen}
        onClose={() => setStatusOpen(false)}
        student={student}
        onSaved={(updated) => {
          setStudent(updated);
          setToast(`Placement status updated to ${updated.placement_status}.`);
        }}
      />
    </div>
  );
}
