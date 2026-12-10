import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  UserPlus,
  Edit3,
  Upload,
  FileSpreadsheet,
  Download,
  SlidersHorizontal,
  Award,
  Loader2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { placementApi } from '../../services/placementApi';

export const PLACEMENT_STATUS_OPTIONS = [
  'Not Registered',
  'Registered',
  'Eligible',
  'Applied',
  'Shortlisted',
  'Interview Scheduled',
  'Selected',
  'Rejected',
  'Placed',
];

export const PLACEMENT_STATUS_STYLES = {
  'Not Registered': 'bg-zinc-900 text-zinc-400 border-zinc-700/70',
  Registered: 'bg-zinc-900 text-zinc-200 border-zinc-700',
  Eligible: 'bg-[#D6B46A]/15 text-[#E4C680] border-[#D6B46A]/40',
  Applied: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
  Shortlisted: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35',
  'Interview Scheduled': 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  Selected: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  Rejected: 'bg-red-500/15 text-red-300 border-red-500/35',
  Placed: 'bg-[#D6B46A] text-black border-[#E4C680] font-bold',
};

function ModalBackdrop({ open, onClose, title, subtitle, icon: Icon, maxWidth = 'max-w-2xl', children }) {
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

export function StudentFormModal({ open, onClose, student, onSaved }) {
  const isEdit = Boolean(student);
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    usn: '',
    department: '',
    semester: '',
    cgpa: '',
    backlogs: '0',
    phone: '',
    location: '',
    graduation_year: '',
    academic_year: '',
    placement_status: 'Registered',
    skills_text: '',
    eligibility_mode: 'auto',
    initial_password: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (student) {
      const populateFrom = (src) => {
        const ov = src.eligible_override;
        setForm({
          full_name: src.full_name || '',
          email: src.email || '',
          usn: src.usn || '',
          department: src.department || '',
          semester: src.semester || '',
          cgpa: src.cgpa !== null && src.cgpa !== undefined ? String(src.cgpa) : '',
          backlogs: src.backlogs !== undefined ? String(src.backlogs) : '0',
          phone: src.phone || '',
          location: src.location || '',
          graduation_year: src.graduation_year || '',
          academic_year: src.academic_year || '',
          placement_status: src.placement_status || 'Registered',
          skills_text: Array.isArray(src.technical_skills)
            ? src.technical_skills.join(', ')
            : '',
          eligibility_mode:
            ov === true ? 'force_eligible' : ov === false ? 'force_ineligible' : 'auto',
          initial_password: '',
        });
      };
      populateFrom(student);
      if (student.id && student.technical_skills === undefined) {
        let active = true;
        placementApi
          .getStudentProfile(student.id)
          .then((full) => {
            if (active && full) populateFrom(full);
          })
          .catch(() => {});
        return () => {
          active = false;
        };
      }
    } else {
      setForm({
        full_name: '',
        email: '',
        usn: '',
        department: '',
        semester: '',
        cgpa: '',
        backlogs: '0',
        phone: '',
        location: '',
        graduation_year: '',
        academic_year: '',
        placement_status: 'Registered',
        skills_text: '',
        eligibility_mode: 'auto',
        initial_password: '',
      });
    }
  }, [open, student]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const skillsArr = form.skills_text
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const eligOverride =
        form.eligibility_mode === 'force_eligible'
          ? true
          : form.eligibility_mode === 'force_ineligible'
          ? false
          : null;

      const payload = {
        full_name: form.full_name.trim(),
        email: form.email.trim(),
        usn: form.usn.trim(),
        department: form.department.trim(),
        program: form.department.trim(),
        semester: form.semester.trim(),
        cgpa: form.cgpa.trim() !== '' ? Number(form.cgpa) : null,
        backlogs: form.backlogs.trim() !== '' ? Math.max(0, parseInt(form.backlogs, 10) || 0) : 0,
        phone: form.phone.trim(),
        location: form.location.trim(),
        graduation_year: form.graduation_year.trim(),
        academic_year: form.academic_year.trim(),
        placement_status: form.placement_status,
      };

      if (isEdit) {
        if (form.skills_text.trim() || Array.isArray(student?.technical_skills)) {
          payload.skills = skillsArr;
        }
        if (eligOverride === null) {
          payload.clear_eligible_override = true;
        } else {
          payload.eligible_override = eligOverride;
        }
        const updated = await placementApi.updateStudent(student.id, payload);
        onSaved(updated, 'Student record updated in MongoDB.');
      } else {
        payload.skills = skillsArr;
        if (eligOverride !== null) {
          payload.eligible_override = eligOverride;
        }
        if (form.initial_password.trim()) {
          payload.initial_password = form.initial_password.trim();
        }
        const created = await placementApi.createStudent(payload);
        onSaved(created, 'New student registered cleanly under your college.');
      }
      onClose();
    } catch (err) {
      setError(err.message || 'Unable to save student record.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalBackdrop
      open={open}
      onClose={onClose}
      title={isEdit ? `Edit Student — ${student?.full_name}` : 'Register New College Student'}
      subtitle={
        isEdit
          ? 'Updates student profile while preserving uploaded resumes and applications.'
          : 'Creates a college-scoped student account in Bimba AI without duplicates.'
      }
      icon={isEdit ? Edit3 : UserPlus}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/40 text-xs text-red-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Full Name *</label>
            <input
              type="text"
              required
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              placeholder="e.g., Asha Shetty"
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Email Address *</label>
            <input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="asha@college.edu"
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">USN / Roll Number</label>
            <input
              type="text"
              value={form.usn}
              onChange={(e) => setForm({ ...form, usn: e.target.value.toUpperCase() })}
              placeholder="4BB23BCA01"
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Department / Program</label>
            <input
              type="text"
              value={form.department}
              onChange={(e) => setForm({ ...form, department: e.target.value })}
              placeholder="BCA, B.Sc, MCA..."
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Semester</label>
            <input
              type="text"
              value={form.semester}
              onChange={(e) => setForm({ ...form, semester: e.target.value })}
              placeholder="6"
              className={INPUT_CLS}
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[#A0A0A0] mb-1 font-medium">CGPA (0–10)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="10"
                value={form.cgpa}
                onChange={(e) => setForm({ ...form, cgpa: e.target.value })}
                placeholder="8.50"
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className="block text-[#A0A0A0] mb-1 font-medium">Backlogs</label>
              <input
                type="number"
                min="0"
                max="50"
                value={form.backlogs}
                onChange={(e) => setForm({ ...form, backlogs: e.target.value })}
                className={INPUT_CLS}
              />
            </div>
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Phone Number</label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="+91 9876543210"
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Placement Status</label>
            <select
              value={form.placement_status}
              onChange={(e) => setForm({ ...form, placement_status: e.target.value })}
              className={INPUT_CLS}
            >
              {PLACEMENT_STATUS_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Graduation Year</label>
            <input
              type="text"
              value={form.graduation_year}
              onChange={(e) => setForm({ ...form, graduation_year: e.target.value })}
              placeholder="2026"
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className="block text-[#A0A0A0] mb-1 font-medium">Eligibility Rule</label>
            <select
              value={form.eligibility_mode}
              onChange={(e) => setForm({ ...form, eligibility_mode: e.target.value })}
              className={INPUT_CLS}
            >
              <option value="auto">Automatic (CGPA & Backlogs Rules)</option>
              <option value="force_eligible">Override: Mark Eligible</option>
              <option value="force_ineligible">Override: Mark Ineligible</option>
            </select>
          </div>
          {!isEdit && (
            <div className="sm:col-span-2">
              <label className="block text-[#A0A0A0] mb-1 font-medium">
                Initial Login Password (optional)
              </label>
              <input
                type="password"
                minLength={6}
                value={form.initial_password}
                onChange={(e) => setForm({ ...form, initial_password: e.target.value })}
                placeholder="Leave blank to auto-generate secure password hash"
                className={INPUT_CLS}
              />
            </div>
          )}
          <div className="sm:col-span-2">
            <label className="block text-[#A0A0A0] mb-1 font-medium">
              Skills (comma-separated)
            </label>
            <input
              type="text"
              value={form.skills_text}
              onChange={(e) => setForm({ ...form, skills_text: e.target.value })}
              placeholder="Python, SQL, React, Communication"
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
            <span>{isEdit ? 'Save Changes' : 'Add Student'}</span>
          </button>
        </div>
      </form>
    </ModalBackdrop>
  );
}

export function StudentImportModal({ open, onClose, onImported }) {
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (open) {
      setFile(null);
      setError('');
      setResult(null);
    }
  }, [open]);

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file) {
      setError('Please choose a .csv or .xlsx file first.');
      return;
    }
    setUploading(true);
    setError('');
    try {
      const res = await placementApi.importStudents(file);
      setResult(res);
      if (res.imported_count > 0 && onImported) {
        onImported(res);
      }
    } catch (err) {
      setError(err.message || 'Batch import failed.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <ModalBackdrop
      open={open}
      onClose={onClose}
      title="Import Students via CSV / Excel"
      subtitle="Safely batch-register college students while skipping duplicate emails or USNs."
      icon={FileSpreadsheet}
      maxWidth="max-w-xl"
    >
      <div className="space-y-4 text-xs">
        <div className="p-3.5 rounded-xl bg-[#191919] border border-[#2B2B2B] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="font-semibold text-white">Need the spreadsheet columns?</div>
            <div className="text-[11px] text-[#A0A0A0] mt-0.5">
              Expected columns: full_name, email, usn, department, semester, cgpa, backlogs
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => placementApi.exportStudents({}, 'csv', true)}
              className="px-3 py-1.5 rounded-lg bg-[#222222] hover:bg-[#2C2C2C] text-[#E4C680] border border-[#D6B46A]/30 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> CSV Template
            </button>
            <button
              type="button"
              onClick={() => placementApi.exportStudents({}, 'xlsx', true)}
              className="px-3 py-1.5 rounded-lg bg-[#222222] hover:bg-[#2C2C2C] text-[#E4C680] border border-[#D6B46A]/30 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Excel Template
            </button>
          </div>
        </div>

        <form onSubmit={handleUpload} className="space-y-4">
          <label className="block border-2 border-dashed border-[#333333] hover:border-[#D6B46A]/60 rounded-2xl p-6 text-center cursor-pointer bg-[#0D0D0D] transition">
            <Upload className="w-7 h-7 text-[#D6B46A] mx-auto mb-2" />
            <div className="font-semibold text-white">
              {file ? file.name : 'Click to select .csv or .xlsx student sheet'}
            </div>
            <div className="text-[11px] text-[#888888] mt-1">
              {file ? `${(file.size / 1024).toFixed(1)} KB ready` : 'Existing students are never overwritten'}
            </div>
            <input
              type="file"
              accept=".csv,.xlsx"
              onChange={(e) => {
                setFile(e.target.files?.[0] || null);
                setError('');
              }}
              className="hidden"
            />
          </label>

          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/40 text-red-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {result && (
            <div className="p-4 rounded-xl bg-[#191919] border border-[#2B2B2B] space-y-2.5">
              <div className="flex items-center gap-2 text-emerald-300 font-semibold">
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  Imported {result.imported_count} student(s) • Skipped {result.skipped_duplicate_count}{' '}
                  duplicate(s)
                </span>
              </div>
              {result.errors?.length > 0 && (
                <div className="max-h-36 overflow-y-auto space-y-1 text-[11px] text-amber-300 bg-black/40 rounded-lg p-2.5 border border-[#2A2A2A]">
                  {result.errors.map((errItem, i) => (
                    <div key={i}>
                      Row {errItem.row_number} ({errItem.email || errItem.usn || 'row'}): {errItem.reason}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-[#1D1D1D] hover:bg-[#262626] font-semibold text-[#D4D4D4] cursor-pointer"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={uploading || !file}
              className="px-5 py-2 rounded-xl bg-[#D6B46A] hover:bg-[#E4C680] text-black font-bold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {uploading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Run Import</span>
            </button>
          </div>
        </form>
      </div>
    </ModalBackdrop>
  );
}

export function EligibilityConfigModal({
  open,
  onClose,
  currentMinCgpa,
  currentMaxBacklogs,
  onSaved,
}) {
  const [minCgpa, setMinCgpa] = useState(String(currentMinCgpa ?? 6.0));
  const [maxBacklogs, setMaxBacklogs] = useState(
    currentMaxBacklogs !== null && currentMaxBacklogs !== undefined ? String(currentMaxBacklogs) : ''
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setMinCgpa(String(currentMinCgpa ?? 6.0));
      setMaxBacklogs(
        currentMaxBacklogs !== null && currentMaxBacklogs !== undefined ? String(currentMaxBacklogs) : ''
      );
      setError('');
    }
  }, [open, currentMinCgpa, currentMaxBacklogs]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await placementApi.updateEligibilityConfig({
        min_eligible_cgpa: Number(minCgpa),
        max_allowed_backlogs: maxBacklogs.trim() !== '' ? Number(maxBacklogs) : null,
      });
      onSaved(res);
      onClose();
    } catch (err) {
      setError(err.message || 'Unable to save eligibility rules.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalBackdrop
      open={open}
      onClose={onClose}
      title="College Placement Eligibility Rules"
      subtitle="Automatically identifies eligible and ineligible college students based on CGPA & backlogs."
      icon={SlidersHorizontal}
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
          <label className="block text-[#A0A0A0] mb-1 font-medium">Minimum CGPA Required (0–10)</label>
          <input
            type="number"
            step="0.1"
            min="0"
            max="10"
            required
            value={minCgpa}
            onChange={(e) => setMinCgpa(e.target.value)}
            className={INPUT_CLS}
          />
        </div>
        <div>
          <label className="block text-[#A0A0A0] mb-1 font-medium">
            Maximum Active Backlogs Allowed (leave blank for no limit)
          </label>
          <input
            type="number"
            min="0"
            max="50"
            value={maxBacklogs}
            onChange={(e) => setMaxBacklogs(e.target.value)}
            placeholder="e.g., 0"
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
            <span>Apply Criteria</span>
          </button>
        </div>
      </form>
    </ModalBackdrop>
  );
}

export function PlacementStatusModal({ open, onClose, student, onSaved }) {
  const [statusVal, setStatusVal] = useState('Registered');
  const [companyName, setCompanyName] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open && student) {
      setStatusVal(student.placement_status || 'Registered');
      setCompanyName('');
      setNotes('');
      setError('');
    }
  }, [open, student]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!student) return;
    setSaving(true);
    setError('');
    try {
      const updated = await placementApi.updateStudentPlacementStatus(student.id, {
        placement_status: statusVal,
        company_name: companyName.trim(),
        notes: notes.trim(),
      });
      onSaved(updated);
      onClose();
    } catch (err) {
      setError(err.message || 'Unable to update placement status.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalBackdrop
      open={open}
      onClose={onClose}
      title={`Placement Progress — ${student?.full_name || 'Student'}`}
      subtitle={student?.usn ? `USN: ${student.usn}` : student?.email}
      icon={Award}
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
          <label className="block text-[#A0A0A0] mb-1 font-medium">Placement Stage</label>
          <select
            value={statusVal}
            onChange={(e) => setStatusVal(e.target.value)}
            className={INPUT_CLS}
          >
            {PLACEMENT_STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[#A0A0A0] mb-1 font-medium">Company Name (optional)</label>
          <input
            type="text"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            placeholder="e.g., Infosys, TCS, CloudTech"
            className={INPUT_CLS}
          />
        </div>
        <div>
          <label className="block text-[#A0A0A0] mb-1 font-medium">Activity Note (optional)</label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Shortlisted after technical round..."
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
