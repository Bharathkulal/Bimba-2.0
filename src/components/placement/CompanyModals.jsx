import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Building2,
  Edit3,
  Upload,
  Loader2,
  AlertCircle,
  MessageSquarePlus,
  CalendarRange,
  Briefcase,
  Handshake,
} from 'lucide-react';
import { placementApi } from '../../services/placementApi';
import { safeExternalUrl } from '../../utils/safeUrl';

export const COLLAB_STATUS_OPTIONS = [
  'Prospect',
  'Contacted',
  'Interested',
  'Partnership Active',
  'Recruitment Ongoing',
  'Inactive',
];

export const COLLAB_STATUS_STYLES = {
  Prospect: 'bg-zinc-900 text-zinc-300 border-zinc-700',
  Contacted: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
  Interested: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35',
  'Partnership Active': 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  'Recruitment Ongoing': 'bg-[#D6B46A] text-black border-[#E4C680] font-bold',
  Inactive: 'bg-red-500/10 text-red-300 border-red-500/35',
};

export function safeCompanyImageSrc(url) {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/api/placement/companies/logos/')) {
    return trimmed;
  }
  return safeExternalUrl(trimmed);
}

function ModalBackdrop({
  open,
  onClose,
  title,
  subtitle,
  icon: Icon,
  maxWidth = 'max-w-2xl',
  children,
}) {
  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/75 backdrop-blur-xs"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.2 }}
            className={`relative z-10 w-full ${maxWidth} bg-[#141414] text-white border border-[#2A2A2A] rounded-2xl shadow-2xl overflow-hidden my-auto`}
          >
            <div className="px-5 py-4 border-b border-[#242424] flex items-center justify-between gap-3 bg-[#111111]">
              <div className="flex items-center gap-2.5 min-w-0">
                {Icon && (
                  <div className="w-8 h-8 rounded-xl bg-[#D6B46A]/15 border border-[#D6B46A]/35 flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4 text-[#D6B46A]" />
                  </div>
                )}
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-bold text-white truncate">{title}</h2>
                  {subtitle && <p className="text-[11px] text-[#A0A0A0] truncate">{subtitle}</p>}
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-[#A0A0A0] hover:text-white hover:bg-[#222222] transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 max-h-[82vh] overflow-y-auto">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

const INPUT_CLS =
  'w-full bg-[#0D0D0D] border border-[#2B2B2B] focus:border-[#D6B46A] rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-[#666666] outline-none transition';

export function CompanyFormModal({ open, onClose, company, onSaved }) {
  const isEdit = Boolean(company);
  const [form, setForm] = useState({
    name: '',
    logo_url: '',
    industry: '',
    website: '',
    description: '',
    location: '',
    company_size: '',
    hr_name: '',
    hr_email: '',
    hr_phone: '',
    linkedin_url: '',
    collaboration_status: 'Prospect',
    follow_up_date: '',
    partnership_agreement: '',
    notes: '',
  });
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (company) {
      setForm({
        name: company.name || '',
        logo_url: company.logo_url || '',
        industry: company.industry || '',
        website: company.website || '',
        description: company.description || '',
        location: company.location || '',
        company_size: company.company_size || '',
        hr_name: company.hr_name || '',
        hr_email: company.hr_email || '',
        hr_phone: company.hr_phone || '',
        linkedin_url: company.linkedin_url || '',
        collaboration_status: company.collaboration_status || 'Prospect',
        follow_up_date: company.follow_up_date || '',
        partnership_agreement: company.partnership_agreement || '',
        notes: company.notes || '',
      });
    } else {
      setForm({
        name: '',
        logo_url: '',
        industry: '',
        website: '',
        description: '',
        location: '',
        company_size: '',
        hr_name: '',
        hr_email: '',
        hr_phone: '',
        linkedin_url: '',
        collaboration_status: 'Prospect',
        follow_up_date: '',
        partnership_agreement: '',
        notes: '',
      });
    }
  }, [open, company]);

  const handleLogoFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    setError('');
    try {
      const res = await placementApi.uploadCompanyLogo(file);
      setForm((prev) => ({ ...prev, logo_url: res.logo_url || '' }));
    } catch (err) {
      setError(err.message || 'Logo upload failed.');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = {
        name: form.name.trim(),
        logo_url: form.logo_url.trim(),
        industry: form.industry.trim(),
        website: form.website.trim(),
        description: form.description.trim(),
        location: form.location.trim(),
        company_size: form.company_size.trim(),
        hr_name: form.hr_name.trim(),
        hr_email: form.hr_email.trim() || null,
        hr_phone: form.hr_phone.trim(),
        linkedin_url: form.linkedin_url.trim(),
        collaboration_status: form.collaboration_status,
        follow_up_date: form.follow_up_date.trim(),
        partnership_agreement: form.partnership_agreement.trim(),
        notes: form.notes.trim(),
      };
      if (isEdit) {
        const updated = await placementApi.updateCompany(company.id, payload);
        onSaved(updated, 'Company details updated in MongoDB.');
      } else {
        const created = await placementApi.createCompany(payload);
        onSaved(created, `Registered ${created.name} cleanly.`);
      }
      onClose();
    } catch (err) {
      setError(err.message || 'Unable to save company.');
    } finally {
      setSaving(false);
    }
  };

  const previewSrc = safeCompanyImageSrc(form.logo_url);

  return (
    <ModalBackdrop
      open={open}
      onClose={onClose}
      title={isEdit ? `Edit Company — ${company?.name}` : 'Register Partner / Recruiting Company'}
      subtitle="Connect industry recruiters with campus drives, internships, and placement tracking."
      icon={isEdit ? Edit3 : Building2}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/40 text-xs text-red-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Logo Upload & Preview Row */}
        <div className="p-3.5 rounded-xl bg-[#191919] border border-[#2A2A2A] flex flex-col sm:flex-row sm:items-center gap-3.5 text-xs">
          {previewSrc ? (
            <img
              src={previewSrc}
              alt="Company logo preview"
              className="w-12 h-12 rounded-xl object-contain bg-white/5 border border-[#D6B46A]/40 p-1 shrink-0"
            />
          ) : (
            <div className="w-12 h-12 rounded-xl bg-[#D6B46A]/15 border border-[#D6B46A]/35 text-[#E4C680] font-bold text-lg flex items-center justify-center shrink-0">
              {(form.name || 'C').charAt(0).toUpperCase()}
            </div>
          )}
          <div className="flex-1 min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <label className="px-3 py-1.5 rounded-lg bg-[#242424] hover:bg-[#2F2F2F] border border-[#D6B46A]/40 text-[#E4C680] font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                {uploadingLogo ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                <span>{uploadingLogo ? 'Uploading...' : 'Upload Logo (PNG/JPG/WEBP)'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoFileChange}
                  className="hidden"
                />
              </label>
              <span className="text-[11px] text-[#888888]">or paste logo URL below</span>
            </div>
            <input
              type="text"
              value={form.logo_url}
              onChange={(e) => setForm({ ...form, logo_url: e.target.value })}
              placeholder="https://company.com/logo.png"
              className={INPUT_CLS}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Company Name *</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g., Infosys Limited"
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Industry / Domain</label>
            <input
              type="text"
              value={form.industry}
              onChange={(e) => setForm({ ...form, industry: e.target.value })}
              placeholder="IT Services, FinTech, Cloud..."
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Headquarters / Location</label>
            <input
              type="text"
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
              placeholder="Bengaluru, Mangaluru..."
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Company Size</label>
            <select
              value={form.company_size}
              onChange={(e) => setForm({ ...form, company_size: e.target.value })}
              className={INPUT_CLS}
            >
              <option value="">Select Size...</option>
              <option value="1-50">1–50 (Startup)</option>
              <option value="51-200">51–200 (Growing)</option>
              <option value="201-1000">201–1000 (Mid-Market)</option>
              <option value="1000+">1000+ (Enterprise)</option>
            </select>
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Company Website</label>
            <input
              type="text"
              value={form.website}
              onChange={(e) => setForm({ ...form, website: e.target.value })}
              placeholder="https://infosys.com"
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">LinkedIn Company Profile</label>
            <input
              type="text"
              value={form.linkedin_url}
              onChange={(e) => setForm({ ...form, linkedin_url: e.target.value })}
              placeholder="https://linkedin.com/company/infosys"
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">HR / Recruiter Name</label>
            <input
              type="text"
              value={form.hr_name}
              onChange={(e) => setForm({ ...form, hr_name: e.target.value })}
              placeholder="e.g., Priya Nair"
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">HR Email</label>
            <input
              type="email"
              value={form.hr_email}
              onChange={(e) => setForm({ ...form, hr_email: e.target.value })}
              placeholder="hr@company.com"
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Contact Number</label>
            <input
              type="text"
              value={form.hr_phone}
              onChange={(e) => setForm({ ...form, hr_phone: e.target.value })}
              placeholder="+91 9876543210"
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Collaboration Status</label>
            <select
              value={form.collaboration_status}
              onChange={(e) => setForm({ ...form, collaboration_status: e.target.value })}
              className={INPUT_CLS}
            >
              {COLLAB_STATUS_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Next Follow-Up Date</label>
            <input
              type="date"
              value={form.follow_up_date}
              onChange={(e) => setForm({ ...form, follow_up_date: e.target.value })}
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Partnership Agreement</label>
            <input
              type="text"
              value={form.partnership_agreement}
              onChange={(e) => setForm({ ...form, partnership_agreement: e.target.value })}
              placeholder="MOU signed / Internship tie-up"
              className={INPUT_CLS}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[#A0A0A0] mb-1 font-medium">Company Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Core business domain, hiring focus, and campus track..."
              className={INPUT_CLS}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[#A0A0A0] mb-1 font-medium">Additional Notes</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Key preferences, stipend bands, eligibility notes..."
              className={INPUT_CLS}
            />
          </div>
        </div>

        <div className="pt-2 flex flex-wrap justify-end gap-2.5 border-t border-[#242424]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#1D1D1D] hover:bg-[#262626] text-xs font-semibold text-[#D4D4D4] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-xl bg-[#D6B46A] hover:bg-[#E4C680] text-black text-xs font-bold inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{isEdit ? 'Save Changes' : 'Register Company'}</span>
          </button>
        </div>
      </form>
    </ModalBackdrop>
  );
}

export function CompanyStatusModal({ open, onClose, company, onSaved }) {
  const [statusVal, setStatusVal] = useState('Prospect');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open && company) {
      setStatusVal(company.collaboration_status || 'Prospect');
      setNotes('');
      setError('');
    }
  }, [open, company]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!company) return;
    setSaving(true);
    setError('');
    try {
      const updated = await placementApi.updateCompanyStatus(company.id, {
        collaboration_status: statusVal,
        notes: notes.trim(),
      });
      onSaved(updated);
      onClose();
    } catch (err) {
      setError(err.message || 'Unable to update company status.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalBackdrop
      open={open}
      onClose={onClose}
      title={`Collaboration Status — ${company?.name || 'Company'}`}
      subtitle="Update relationship stage with this hiring partner."
      icon={Handshake}
      maxWidth="max-w-md"
    >
      <form onSubmit={handleSave} className="space-y-4 text-xs">
        {error && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/40 text-red-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        <div>
          <label className="block text-[#A0A0A0] mb-1 font-medium">Collaboration Stage</label>
          <select
            value={statusVal}
            onChange={(e) => setStatusVal(e.target.value)}
            className={INPUT_CLS}
          >
            {COLLAB_STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[#A0A0A0] mb-1 font-medium">Context Note (optional)</label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="HR confirmed campus hiring schedule..."
            className={INPUT_CLS}
          />
        </div>
        <div className="pt-2 flex justify-end gap-2.5 border-t border-[#242424]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#1D1D1D] hover:bg-[#262626] font-semibold text-[#D4D4D4] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-xl bg-[#D6B46A] hover:bg-[#E4C680] text-black font-bold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Update Status</span>
          </button>
        </div>
      </form>
    </ModalBackdrop>
  );
}

export function CompanyCommunicationModal({ open, onClose, company, onSaved }) {
  const [logType, setLogType] = useState('meeting');
  const [summary, setSummary] = useState('');
  const [meetingDate, setMeetingDate] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [agreement, setAgreement] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open && company) {
      setLogType('meeting');
      setSummary('');
      setMeetingDate(new Date().toISOString().slice(0, 10));
      setFollowUpDate(company.follow_up_date || '');
      setAgreement(company.partnership_agreement || '');
      setError('');
    }
  }, [open, company]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!company) return;
    setSaving(true);
    setError('');
    try {
      const updated = await placementApi.addCompanyCommunication(company.id, {
        log_type: logType,
        summary: summary.trim(),
        meeting_date: meetingDate,
        follow_up_date: followUpDate,
        partnership_agreement: agreement.trim(),
      });
      onSaved(updated);
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to log communication.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalBackdrop
      open={open}
      onClose={onClose}
      title={`Log Discussion — ${company?.name || 'Company'}`}
      subtitle="Record recruiter meetings, follow-up dates, and partnership agreement notes."
      icon={MessageSquarePlus}
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        {error && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/40 text-red-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Interaction Type</label>
            <select value={logType} onChange={(e) => setLogType(e.target.value)} className={INPUT_CLS}>
              <option value="meeting">Meeting</option>
              <option value="call">Phone Call</option>
              <option value="email">Email</option>
              <option value="discussion">Discussion</option>
              <option value="agreement">Partnership Agreement</option>
            </select>
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Meeting / Contact Date</label>
            <input
              type="date"
              value={meetingDate}
              onChange={(e) => setMeetingDate(e.target.value)}
              className={INPUT_CLS}
            />
          </div>
        </div>
        <div>
          <label className="block text-[#A0A0A0] mb-1 font-medium">Discussion Summary *</label>
          <textarea
            rows={3}
            required
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Discussed internship stipend, eligibility criteria, and tentative drive dates..."
            className={INPUT_CLS}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Next Follow-Up Date</label>
            <input
              type="date"
              value={followUpDate}
              onChange={(e) => setFollowUpDate(e.target.value)}
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Partnership Agreement</label>
            <input
              type="text"
              value={agreement}
              onChange={(e) => setAgreement(e.target.value)}
              placeholder="MOU 2026 / Campus Partner"
              className={INPUT_CLS}
            />
          </div>
        </div>
        <div className="pt-2 flex justify-end gap-2.5 border-t border-[#242424]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#1D1D1D] hover:bg-[#262626] font-semibold text-[#D4D4D4] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-xl bg-[#D6B46A] hover:bg-[#E4C680] text-black font-bold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Save Note</span>
          </button>
        </div>
      </form>
    </ModalBackdrop>
  );
}

export function CompanyDriveModal({ open, onClose, company, onCreated }) {
  const [form, setForm] = useState({
    job_role: '',
    drive_date: '',
    registration_deadline: '',
    vacancies: '5',
    salary_package: '',
    min_cgpa: '',
    max_backlogs: '',
    branches_text: '',
    status: 'upcoming',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setError('');
      setForm({
        job_role: '',
        drive_date: '',
        registration_deadline: '',
        vacancies: '5',
        salary_package: '',
        min_cgpa: '',
        max_backlogs: '',
        branches_text: '',
        status: 'upcoming',
      });
    }
  }, [open]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!company) return;
    setSaving(true);
    setError('');
    try {
      const payload = {
        job_role: form.job_role.trim(),
        drive_date: form.drive_date.trim(),
        registration_deadline: form.registration_deadline.trim(),
        vacancies: Math.max(0, parseInt(form.vacancies, 10) || 0),
        salary_package: form.salary_package.trim(),
        min_cgpa: form.min_cgpa.trim() !== '' ? Number(form.min_cgpa) : null,
        max_backlogs: form.max_backlogs.trim() !== '' ? Number(form.max_backlogs) : null,
        branches_eligible: form.branches_text
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        status: form.status,
      };
      const created = await placementApi.createCompanyDrive(company.id, payload);
      onCreated(created);
      onClose();
    } catch (err) {
      setError(err.message || 'Unable to schedule placement drive.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalBackdrop
      open={open}
      onClose={onClose}
      title={`Schedule Recruitment Drive — ${company?.name || 'Company'}`}
      subtitle="Creates a campus drive synced across Company Management, Student Eligibility & Dashboard."
      icon={CalendarRange}
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        {error && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/40 text-red-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-[#A0A0A0] mb-1 font-medium">Job Role *</label>
            <input
              type="text"
              required
              value={form.job_role}
              onChange={(e) => setForm({ ...form, job_role: e.target.value })}
              placeholder="e.g., Junior Software Developer"
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Drive Date *</label>
            <input
              type="date"
              required
              value={form.drive_date}
              onChange={(e) => setForm({ ...form, drive_date: e.target.value })}
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Registration Deadline</label>
            <input
              type="date"
              value={form.registration_deadline}
              onChange={(e) => setForm({ ...form, registration_deadline: e.target.value })}
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Vacancies</label>
            <input
              type="number"
              min="0"
              value={form.vacancies}
              onChange={(e) => setForm({ ...form, vacancies: e.target.value })}
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Salary / Package</label>
            <input
              type="text"
              value={form.salary_package}
              onChange={(e) => setForm({ ...form, salary_package: e.target.value })}
              placeholder="4.5 LPA or 15k/mo"
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Min CGPA Criteria</label>
            <input
              type="number"
              step="0.1"
              min="0"
              max="10"
              value={form.min_cgpa}
              onChange={(e) => setForm({ ...form, min_cgpa: e.target.value })}
              placeholder="7.0"
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Max Backlogs</label>
            <input
              type="number"
              min="0"
              value={form.max_backlogs}
              onChange={(e) => setForm({ ...form, max_backlogs: e.target.value })}
              placeholder="0"
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Eligible Branches</label>
            <input
              type="text"
              value={form.branches_text}
              onChange={(e) => setForm({ ...form, branches_text: e.target.value })}
              placeholder="BCA, B.Sc, CS"
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Drive Status</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              className={INPUT_CLS}
            >
              <option value="upcoming">Upcoming</option>
              <option value="ongoing">Ongoing</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
        </div>
        <div className="pt-2 flex justify-end gap-2.5 border-t border-[#242424]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#1D1D1D] hover:bg-[#262626] font-semibold text-[#D4D4D4] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-xl bg-[#D6B46A] hover:bg-[#E4C680] text-black font-bold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Create Drive</span>
          </button>
        </div>
      </form>
    </ModalBackdrop>
  );
}

export function CompanyJobModal({ open, onClose, company, onCreated }) {
  const [form, setForm] = useState({
    title: '',
    job_type: 'Full-Time',
    work_mode: 'On-site',
    location: '',
    salary: '',
    vacancies: '1',
    skills_text: '',
    description: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open && company) {
      setError('');
      setForm({
        title: '',
        job_type: 'Full-Time',
        work_mode: 'On-site',
        location: company.location || '',
        salary: '',
        vacancies: '1',
        skills_text: '',
        description: '',
      });
    }
  }, [open, company]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!company) return;
    setSaving(true);
    setError('');
    try {
      const payload = {
        title: form.title.trim(),
        job_type: form.job_type,
        work_mode: form.work_mode,
        location: form.location.trim(),
        salary: form.salary.trim(),
        vacancies: Math.max(1, parseInt(form.vacancies, 10) || 1),
        skills_required: form.skills_text
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        description: form.description.trim(),
      };
      const created = await placementApi.createCompanyJob(company.id, payload);
      onCreated(created);
      onClose();
    } catch (err) {
      setError(err.message || 'Unable to post campus opening.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalBackdrop
      open={open}
      onClose={onClose}
      title={`Post Opening — ${company?.name || 'Company'}`}
      subtitle="Links a real Full-Time job or Internship record directly to this partner company."
      icon={Briefcase}
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        {error && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/40 text-red-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-[#A0A0A0] mb-1 font-medium">Role Title *</label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g., Full-Stack Intern or Python Developer"
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Type</label>
            <select
              value={form.job_type}
              onChange={(e) => setForm({ ...form, job_type: e.target.value })}
              className={INPUT_CLS}
            >
              <option value="Full-Time">Full-Time</option>
              <option value="Internship">Internship</option>
              <option value="Part-Time">Part-Time</option>
            </select>
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Work Mode</label>
            <select
              value={form.work_mode}
              onChange={(e) => setForm({ ...form, work_mode: e.target.value })}
              className={INPUT_CLS}
            >
              <option value="On-site">On-site</option>
              <option value="Hybrid">Hybrid</option>
              <option value="Remote">Remote</option>
            </select>
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Location</label>
            <input
              type="text"
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
              placeholder="Bengaluru"
              className={INPUT_CLS}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[#A0A0A0] mb-1 font-medium">Salary / Stipend</label>
              <input
                type="text"
                value={form.salary}
                onChange={(e) => setForm({ ...form, salary: e.target.value })}
                placeholder="5 LPA"
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className="block text-[#A0A0A0] mb-1 font-medium">Vacancies</label>
              <input
                type="number"
                min="1"
                value={form.vacancies}
                onChange={(e) => setForm({ ...form, vacancies: e.target.value })}
                className={INPUT_CLS}
              />
            </div>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[#A0A0A0] mb-1 font-medium">
              Required Skills (comma-separated)
            </label>
            <input
              type="text"
              value={form.skills_text}
              onChange={(e) => setForm({ ...form, skills_text: e.target.value })}
              placeholder="Python, SQL, React"
              className={INPUT_CLS}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[#A0A0A0] mb-1 font-medium">Role Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Responsibilities, training period, and selection process..."
              className={INPUT_CLS}
            />
          </div>
        </div>
        <div className="pt-2 flex justify-end gap-2.5 border-t border-[#242424]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#1D1D1D] hover:bg-[#262626] font-semibold text-[#D4D4D4] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-xl bg-[#D6B46A] hover:bg-[#E4C680] text-black font-bold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Publish Opening</span>
          </button>
        </div>
      </form>
    </ModalBackdrop>
  );
}
