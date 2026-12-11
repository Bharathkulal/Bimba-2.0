import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Activity,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Briefcase,
  Building2,
  Calendar,
  CalendarRange,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Globe,
  Handshake,
  Loader2,
  Mail,
  MapPin,
  MessageSquarePlus,
  Phone,
  Plus,
  RefreshCw,
  ShieldAlert,
  UserCheck,
  Users,
} from 'lucide-react';
import { placementApi } from '../../services/placementApi';
import {
  COLLAB_STATUS_STYLES,
  CompanyCommunicationModal,
  CompanyDriveModal,
  CompanyFormModal,
  CompanyJobModal,
  CompanyStatusModal,
  safeCompanyImageSrc,
} from '../../components/placement/CompanyModals';
import { safeExternalUrl } from '../../utils/safeUrl';

function SectionCard({ title, icon: Icon, count, action, children }) {
  return (
    <div className="bg-[#141414] border border-[#262626] rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#222222] pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#D6B46A]/10 border border-[#D6B46A]/30 flex items-center justify-center">
            <Icon className="w-4 h-4 text-[#D6B46A]" />
          </div>
          <h2 className="text-sm font-bold text-white">{title}</h2>
          {typeof count === 'number' && (
            <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-[#1E1E1E] border border-[#2E2E2E] text-[#A0A0A0]">
              {count}
            </span>
          )}
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}

export default function PlacementCompanyDetailPage() {
  const { companyId } = useParams();
  const navigate = useNavigate();

  const [company, setCompany] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const [pipelineTab, setPipelineTab] = useState('applicants');
  const [editOpen, setEditOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [commOpen, setCommOpen] = useState(false);
  const [driveOpen, setDriveOpen] = useState(false);
  const [jobOpen, setJobOpen] = useState(false);
  const [archiving, setArchiving] = useState(false);

  const loadCompany = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await placementApi.getCompanyProfile(companyId);
      setCompany(res);
    } catch (err) {
      setError(err.message || 'Unable to load company profile.');
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    loadCompany();
  }, [loadCompany]);

  const handleToggleArchive = async () => {
    if (!company) return;
    setArchiving(true);
    setToast('');
    try {
      const updated = await placementApi.archiveCompany(company.id, !company.is_archived);
      setCompany(updated);
      setToast(
        updated.is_archived
          ? `${updated.name} archived safely (historical recruitment records preserved).`
          : `${updated.name} restored to active partners.`
      );
    } catch (err) {
      setError(err.message || 'Failed to update archive state.');
    } finally {
      setArchiving(false);
    }
  };

  const pipelineMap = company
    ? {
        applicants: { label: 'Applicants', rows: company.applicants || [] },
        shortlisted: { label: 'Shortlisted', rows: company.shortlisted_students || [] },
        selected: { label: 'Selected', rows: company.selected_students || [] },
        hired: { label: 'Hiring History', rows: company.hiring_history || [] },
      }
    : {};

  const logoSrc = company ? safeCompanyImageSrc(company.logo_url) : '';
  const websiteHref = company ? safeExternalUrl(company.website) : '';
  const linkedinHref = company ? safeExternalUrl(company.linkedin_url) : '';

  return (
    <div className="bg-[#0B0B0B] text-white rounded-3xl border border-[#262626] shadow-2xl p-4 sm:p-6 lg:p-8 space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('/placement/companies')}
          className="self-start px-3.5 py-2 rounded-xl bg-[#151515] hover:bg-[#1E1E1E] border border-[#292929] text-xs font-semibold text-[#D4D4D4] inline-flex items-center gap-2 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-[#D6B46A]" />
          <span>Back to Company Directory</span>
        </button>

        {company && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setCommOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-[#191919] hover:bg-[#232323] border border-[#2D2D2D] text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <MessageSquarePlus className="w-3.5 h-3.5 text-[#D6B46A]" />
              <span>Log Meeting / Note</span>
            </button>
            <button
              type="button"
              onClick={() => setStatusOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-[#191919] hover:bg-[#232323] border border-[#D6B46A]/40 text-xs font-semibold text-[#E4C680] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Handshake className="w-3.5 h-3.5" />
              <span>Relationship Status</span>
            </button>
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-[#D6B46A] hover:bg-[#E4C680] text-black text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit Company</span>
            </button>
            <button
              type="button"
              disabled={archiving}
              onClick={handleToggleArchive}
              className={`px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                company.is_archived
                  ? 'bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/35 text-emerald-300'
                  : 'bg-red-500/10 hover:bg-red-500/20 border-red-500/35 text-red-300'
              }`}
            >
              {company.is_archived ? (
                <ArchiveRestore className="w-3.5 h-3.5" />
              ) : (
                <Archive className="w-3.5 h-3.5" />
              )}
              <span>{company.is_archived ? 'Restore Partner' : 'Archive'}</span>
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
          <p className="text-xs font-mono text-[#A0A0A0]">Loading company dossier & recruitment history...</p>
        </div>
      )}

      {!loading && error && (
        <div className="bg-[#141414] border border-red-500/40 rounded-2xl p-6 text-center space-y-3">
          <ShieldAlert className="w-8 h-8 text-red-400 mx-auto" />
          <div className="text-sm font-bold text-white">Unable to Load Company</div>
          <p className="text-xs text-[#A0A0A0]">{error}</p>
          <button
            type="button"
            onClick={loadCompany}
            className="px-4 py-2 rounded-xl bg-[#D6B46A] text-black text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
      )}

      {!loading && company && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="space-y-6"
        >
          {/* Hero Company Card */}
          <div className="bg-gradient-to-br from-[#161616] to-[#111111] border border-[#2A2A2A] rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
              <div className="flex items-start gap-4 min-w-0">
                {logoSrc ? (
                  <img
                    src={logoSrc}
                    alt={company.name}
                    className="w-16 h-16 rounded-2xl object-contain bg-white/5 border border-[#D6B46A]/40 p-1.5 shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-[#D6B46A]/15 border border-[#D6B46A]/40 text-[#E4C680] font-bold text-2xl flex items-center justify-center shrink-0">
                    {(company.name || 'C').charAt(0).toUpperCase()}
                  </div>
                )}

                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-xl sm:text-2xl font-bold text-white truncate">
                      {company.name}
                    </h1>
                    <span
                      className={`text-[11px] px-2.5 py-0.5 rounded-full border ${
                        COLLAB_STATUS_STYLES[company.collaboration_status] ||
                        'bg-zinc-900 text-zinc-200 border-zinc-700'
                      }`}
                    >
                      {company.collaboration_status}
                    </span>
                    {company.is_archived && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-red-500/10 border border-red-500/35 text-red-300">
                        Archived
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-[#A0A0A0]">
                    {company.industry || 'Industry Unspecified'}
                    {company.company_size ? ` • ${company.company_size} employees` : ''}
                  </p>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-[#CCCCCC] pt-1">
                    {company.location && (
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#D6B46A]" /> {company.location}
                      </span>
                    )}
                    {websiteHref && (
                      <a
                        href={websiteHref}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[#E4C680] hover:underline"
                      >
                        <Globe className="w-3.5 h-3.5" /> Website <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    {linkedinHref && (
                      <a
                        href={linkedinHref}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[#E4C680] hover:underline"
                      >
                        LinkedIn <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              </div>

              {/* HR Contact & Partnership Card */}
              <div className="p-4 rounded-xl bg-[#191919] border border-[#2B2B2B] text-xs space-y-1.5 lg:min-w-[290px]">
                <div className="text-[10px] font-mono uppercase tracking-wider text-[#D6B46A]">
                  HR / RECRUITER CONTACT
                </div>
                <div className="font-bold text-white">{company.hr_name || 'No HR contact assigned'}</div>
                {company.hr_email && (
                  <div className="text-[#CCCCCC] flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-[#D6B46A]" /> {company.hr_email}
                  </div>
                )}
                {company.hr_phone && (
                  <div className="text-[#CCCCCC] flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-[#D6B46A]" /> {company.hr_phone}
                  </div>
                )}
                {company.follow_up_date && (
                  <div className="text-amber-300 flex items-center gap-1.5 pt-1">
                    <Calendar className="w-3.5 h-3.5" /> Follow-up: {company.follow_up_date}
                  </div>
                )}
                {company.partnership_agreement && (
                  <div className="text-emerald-300 text-[11px] pt-0.5">
                    Agreement: {company.partnership_agreement}
                  </div>
                )}
              </div>
            </div>

            {company.description && (
              <p className="text-xs text-[#CCCCCC] leading-relaxed border-t border-[#222222] pt-4">
                {company.description}
              </p>
            )}

            {company.notes && (
              <div className="text-[11px] text-[#B5B5B5] bg-[#191919] border border-[#272727] rounded-xl px-3.5 py-2.5">
                <span className="font-semibold text-[#D6B46A]">Officer Notes:</span> {company.notes}
              </div>
            )}

            {/* Metrics Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="p-3.5 rounded-xl bg-[#191919] border border-[#262626]">
                <div className="text-[11px] text-[#A0A0A0]">Jobs & Internships</div>
                <div className="text-lg font-bold text-white mt-0.5">
                  {company.total_openings_count}{' '}
                  <span className="text-[11px] font-normal text-[#A0A0A0]">
                    ({company.jobs_count} FT • {company.internships_count} Int)
                  </span>
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#191919] border border-[#262626]">
                <div className="text-[11px] text-[#A0A0A0]">Recruitment Drives</div>
                <div className="text-lg font-bold text-white mt-0.5">{company.drives_count}</div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#191919] border border-[#262626]">
                <div className="text-[11px] text-[#A0A0A0]">Total Applicants</div>
                <div className="text-lg font-bold text-white mt-0.5">
                  {company.applicants?.length || 0}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#191919] border border-[#262626]">
                <div className="text-[11px] text-[#A0A0A0]">Shortlisted</div>
                <div className="text-lg font-bold text-white mt-0.5">
                  {company.shortlisted_students?.length || 0}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#D6B46A]/15 border border-[#D6B46A]/40 col-span-2 sm:col-span-1">
                <div className="text-[11px] text-[#E4C680]">Students Hired</div>
                <div className="text-lg font-bold text-[#D6B46A] mt-0.5">{company.students_hired}</div>
              </div>
            </div>
          </div>

          {/* Two-Column Detailed Management Sections */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Recruitment Drives History */}
            <SectionCard
              title="Recruitment Drives History"
              icon={CalendarRange}
              count={company.recruitment_drives?.length || 0}
              action={
                <button
                  type="button"
                  onClick={() => setDriveOpen(true)}
                  className="px-3 py-1.5 rounded-lg bg-[#D6B46A] hover:bg-[#E4C680] text-black text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Schedule Drive
                </button>
              }
            >
              {company.recruitment_drives?.length > 0 ? (
                <div className="space-y-3 text-xs">
                  {company.recruitment_drives.map((drv) => (
                    <div
                      key={drv.id}
                      className="p-3.5 rounded-xl bg-[#191919] border border-[#262626] space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-bold text-white">{drv.job_role}</div>
                        <span className="text-[10px] uppercase px-2 py-0.5 rounded-full bg-[#242424] border border-[#333333] text-[#E4C680]">
                          {drv.status}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#A0A0A0] flex flex-wrap gap-3">
                        <span>Date: {drv.drive_date || 'TBD'}</span>
                        <span>Vacancies: {drv.vacancies}</span>
                        {drv.salary_package && <span>Package: {drv.salary_package}</span>}
                        {drv.min_cgpa !== null && drv.min_cgpa !== undefined && (
                          <span>Min CGPA: {drv.min_cgpa}</span>
                        )}
                      </div>
                      <div className="grid grid-cols-4 gap-2 pt-1 text-[11px] text-center">
                        <div className="bg-[#121212] rounded-lg py-1.5 px-2">
                          <div className="text-[#888888]">Applicants</div>
                          <div className="font-bold text-white">{drv.applicants_count}</div>
                        </div>
                        <div className="bg-[#121212] rounded-lg py-1.5 px-2">
                          <div className="text-[#888888]">Shortlisted</div>
                          <div className="font-bold text-white">{drv.shortlisted_count}</div>
                        </div>
                        <div className="bg-[#121212] rounded-lg py-1.5 px-2">
                          <div className="text-[#888888]">Selected</div>
                          <div className="font-bold text-white">{drv.selected_count}</div>
                        </div>
                        <div className="bg-[#121212] rounded-lg py-1.5 px-2">
                          <div className="text-[#888888]">Hired</div>
                          <div className="font-bold text-[#D6B46A]">{drv.hired_count}</div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#888888]">
                  No campus recruitment drives recorded yet for {company.name}.
                </p>
              )}
            </SectionCard>

            {/* Jobs & Internships Offered */}
            <SectionCard
              title="Jobs & Internships Offered"
              icon={Briefcase}
              count={company.jobs_and_internships?.length || 0}
              action={
                <button
                  type="button"
                  onClick={() => setJobOpen(true)}
                  className="px-3 py-1.5 rounded-lg bg-[#1E1E1E] hover:bg-[#282828] border border-[#D6B46A]/40 text-[#E4C680] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Post Job / Intern
                </button>
              }
            >
              {company.jobs_and_internships?.length > 0 ? (
                <div className="space-y-3 text-xs">
                  {company.jobs_and_internships.map((j) => (
                    <div
                      key={j.id}
                      className="p-3.5 rounded-xl bg-[#191919] border border-[#262626] space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white">{j.title}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#D6B46A]/15 border border-[#D6B46A]/35 text-[#E4C680]">
                          {j.job_type} • {j.work_mode}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#A0A0A0] flex flex-wrap gap-3">
                        {j.location && <span>{j.location}</span>}
                        {j.salary && <span>Compensation: {j.salary}</span>}
                        {j.vacancies && <span>Vacancies: {j.vacancies}</span>}
                        <span>Applicants: {j.applicants_count}</span>
                      </div>
                      {j.skills_required?.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-1">
                          {j.skills_required.map((sk) => (
                            <span
                              key={sk}
                              className="text-[10px] px-2 py-0.5 rounded bg-[#121212] border border-[#2C2C2C] text-[#D4D4D4]"
                            >
                              {sk}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#888888]">
                  No job or internship openings linked yet.
                </p>
              )}
            </SectionCard>

            {/* Student Pipeline & Hiring History */}
            <SectionCard
              title="Student Pipeline & Hiring Records"
              icon={Users}
              count={pipelineMap[pipelineTab]?.rows?.length || 0}
            >
              <div className="flex flex-wrap gap-1.5 pb-1">
                {Object.entries(pipelineMap).map(([key, cfg]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPipelineTab(key)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold border transition cursor-pointer ${
                      pipelineTab === key
                        ? 'bg-[#D6B46A] text-black border-[#E4C680]'
                        : 'bg-[#191919] text-[#CCCCCC] border-[#2C2C2C] hover:border-[#D6B46A]/40'
                    }`}
                  >
                    {cfg.label} ({cfg.rows.length})
                  </button>
                ))}
              </div>

              {(pipelineMap[pipelineTab]?.rows || []).length > 0 ? (
                <div className="space-y-2.5 text-xs">
                  {pipelineMap[pipelineTab].rows.map((st, idx) => (
                    <div
                      key={`${st.student_id}-${idx}`}
                      className="p-3 rounded-xl bg-[#191919] border border-[#262626] flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => navigate(`/placement/students/${st.student_id}`)}
                          className="font-semibold text-white hover:text-[#E4C680] truncate block cursor-pointer"
                        >
                          {st.full_name}
                        </button>
                        <div className="text-[11px] text-[#A0A0A0] truncate">
                          {st.usn || st.email} • {st.department || 'Student'} • {st.role}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#242424] border border-[#343434] text-[#E4C680]">
                          {st.stage}
                        </span>
                        {st.package_lpa && (
                          <div className="text-[11px] text-emerald-300 mt-1 font-mono">
                            {st.package_lpa}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#888888]">
                  No students in the {pipelineMap[pipelineTab]?.label.toLowerCase()} stage yet.
                </p>
              )}
            </SectionCard>

            {/* Relationship CRM Logs & Activities */}
            <SectionCard
              title="Relationship CRM & Placement Activities"
              icon={Activity}
              count={(company.communication_logs?.length || 0) + (company.placement_activities?.length || 0)}
              action={
                <button
                  type="button"
                  onClick={() => setCommOpen(true)}
                  className="px-3 py-1.5 rounded-lg bg-[#1E1E1E] hover:bg-[#282828] border border-[#D6B46A]/40 text-[#E4C680] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Note
                </button>
              }
            >
              <div className="space-y-4 text-xs">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-[#D6B46A] font-semibold mb-2">
                    Meeting History & Discussions
                  </div>
                  {company.communication_logs?.length > 0 ? (
                    <div className="space-y-2.5">
                      {company.communication_logs.map((log) => (
                        <div
                          key={log.id}
                          className="p-3 rounded-xl bg-[#191919] border border-[#262626] space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] uppercase px-2 py-0.5 rounded bg-[#D6B46A]/15 text-[#E4C680] font-semibold">
                              {log.log_type}
                            </span>
                            <span className="text-[11px] font-mono text-[#888888]">
                              {log.meeting_date || log.created_at?.slice(0, 10)}
                            </span>
                          </div>
                          <p className="text-[#E5E5E5]">{log.summary}</p>
                          <div className="text-[11px] text-[#8A8A8A] flex flex-wrap gap-3">
                            {log.discussed_by && <span>By: {log.discussed_by}</span>}
                            {log.follow_up_date && (
                              <span className="text-amber-300">Follow-up: {log.follow_up_date}</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[#888888]">No recruiter discussions or meetings logged yet.</p>
                  )}
                </div>

                <div>
                  <div className="text-[11px] uppercase tracking-wider text-[#A0A0A0] font-semibold mb-2">
                    Recent Company Placement Activities
                  </div>
                  {company.placement_activities?.length > 0 ? (
                    <div className="space-y-2">
                      {company.placement_activities.slice(0, 8).map((act) => (
                        <div
                          key={act.id}
                          className="p-2.5 rounded-xl bg-[#121212] border border-[#242424] flex items-start justify-between gap-2"
                        >
                          <div>
                            <div className="font-medium text-white">{act.title}</div>
                            {act.description && (
                              <div className="text-[11px] text-[#8E8E8E]">{act.description}</div>
                            )}
                          </div>
                          <span className="text-[10px] font-mono text-[#777777] shrink-0">
                            {act.created_at?.slice(0, 10)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[#888888]">No recent placement activity recorded.</p>
                  )}
                </div>
              </div>
            </SectionCard>
          </div>
        </motion.div>
      )}

      {/* Modals */}
      <CompanyFormModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        company={company}
        onSaved={(updated, msg) => {
          setCompany(updated);
          setToast(msg);
        }}
      />

      <CompanyStatusModal
        open={statusOpen}
        onClose={() => setStatusOpen(false)}
        company={company}
        onSaved={(updated) => {
          setCompany(updated);
          setToast(`Collaboration status updated to ${updated.collaboration_status}.`);
        }}
      />

      <CompanyCommunicationModal
        open={commOpen}
        onClose={() => setCommOpen(false)}
        company={company}
        onSaved={(updated) => {
          setCompany(updated);
          setToast('Communication log saved.');
        }}
      />

      <CompanyDriveModal
        open={driveOpen}
        onClose={() => setDriveOpen(false)}
        company={company}
        onCreated={async (drv) => {
          setToast(`Scheduled drive for ${drv.job_role}.`);
          await loadCompany();
        }}
      />

      <CompanyJobModal
        open={jobOpen}
        onClose={() => setJobOpen(false)}
        company={company}
        onCreated={async (job) => {
          setToast(`Published ${job.job_type} opening: ${job.title}.`);
          await loadCompany();
        }}
      />
    </div>
  );
}
