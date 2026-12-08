import React, { useState } from 'react';
import {
  ArrowLeft,
  Plus,
  Trash2,
  Check,
  X,
  Edit3,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import OriginalSourceViewer from './OriginalSourceViewer';

const uid = () => Math.random().toString(36).slice(2, 11);

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_REGEX = /^[+]?[\d\s().-]{7,20}$/;

function ConfirmDeleteBar({ label, onConfirm, onCancel }) {
  return (
    <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex flex-wrap items-center justify-between gap-2 text-xs text-red-900">
      <span>Remove &ldquo;{label}&rdquo;?</span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="px-2.5 py-1 rounded-lg bg-white border border-neutral-300 font-semibold text-[#374151] cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold cursor-pointer"
        >
          Confirm Remove
        </button>
      </div>
    </div>
  );
}

/* ── SCREEN 2: PERSONAL INFORMATION REVIEW ──────────────────────────────── */

export function PersonalInfoReviewScreen({
  personalInfo = {},
  initialPersonalInfo = {},
  pagesMap = {},
  saving = false,
  onSaveSection,
  onBack,
}) {
  const [draft, setDraft] = useState(() => ({
    full_name: personalInfo.full_name || '',
    email: personalInfo.email || '',
    phone: personalInfo.phone || '',
    location: personalInfo.location || '',
    headline: personalInfo.headline || '',
    linkedin: personalInfo.linkedin || '',
    github: personalInfo.github || '',
    portfolio: personalInfo.portfolio || '',
    other_links: Array.isArray(personalInfo.other_links) ? [...personalInfo.other_links] : [],
    source_page: personalInfo.source_page || 1,
    source_text: personalInfo.source_text || '',
    confidence: personalInfo.confidence || 0,
    verification_status: personalInfo.verification_status || 'needs_review',
  }));
  const [newLink, setNewLink] = useState('');
  const [errors, setErrors] = useState({});

  const validate = () => {
    const nextErrors = {};
    if (draft.email.trim() && !EMAIL_REGEX.test(draft.email.trim())) {
      nextErrors.email = 'Please enter a valid email address (e.g. name@domain.com) or leave it blank.';
    }
    if (draft.phone.trim() && (!PHONE_REGEX.test(draft.phone.trim()) || draft.phone.replace(/\D/g, '').length < 7)) {
      nextErrors.phone = 'Please enter a valid phone number (7–15 digits) or leave it blank.';
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSave = (markReviewed = true) => {
    if (!validate()) return;
    const cleaned = {
      ...personalInfo,
      full_name: draft.full_name.trim() || null,
      email: draft.email.trim() || null,
      phone: draft.phone.trim() || null,
      location: draft.location.trim() || null,
      headline: draft.headline.trim() || null,
      linkedin: draft.linkedin.trim() || null,
      github: draft.github.trim() || null,
      portfolio: draft.portfolio.trim() || null,
      other_links: draft.other_links.map((l) => l.trim()).filter(Boolean),
    };
    onSaveSection('personal_info', cleaned, markReviewed ? 'reviewed' : 'updated');
  };

  const handleAddOtherLink = () => {
    const trimmed = newLink.trim();
    if (!trimmed) return;
    if (draft.other_links.some((l) => l.toLowerCase() === trimmed.toLowerCase())) return;
    setDraft((prev) => ({ ...prev, other_links: [...prev.other_links, trimmed] }));
    setNewLink('');
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F3F4F6] hover:bg-neutral-200 text-xs font-semibold text-[#1F2937] cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Dashboard</span>
        </button>
        <span className="text-xs font-semibold text-[#EA580C]">Screen 2 • Personal Info</span>
      </div>

      <div>
        <h2 className="text-xl sm:text-2xl font-bold text-[#111827]">Personal Information Review</h2>
        <p className="text-xs sm:text-sm text-[#4B5563] mt-0.5">
          Verify contact details and profile links. Optional fields may remain empty.
        </p>
      </div>

      <OriginalSourceViewer
        sourceText={draft.source_text}
        sourcePage={draft.source_page}
        sourceSection="Header"
        currentValue={{
          full_name: draft.full_name || null,
          email: draft.email || null,
          phone: draft.phone || null,
          location: draft.location || null,
          linkedin: draft.linkedin || null,
          github: draft.github || null,
          portfolio: draft.portfolio || null,
          other_links: draft.other_links,
        }}
        initialValue={{
          full_name: initialPersonalInfo?.full_name || null,
          email: initialPersonalInfo?.email || null,
          phone: initialPersonalInfo?.phone || null,
          location: initialPersonalInfo?.location || null,
          linkedin: initialPersonalInfo?.linkedin || null,
          github: initialPersonalInfo?.github || null,
          portfolio: initialPersonalInfo?.portfolio || null,
          other_links: initialPersonalInfo?.other_links || [],
        }}
        rawStatus={draft.verification_status}
        confidence={draft.confidence}
        pagesMap={pagesMap}
      />

      <div className="p-4 sm:p-5 rounded-2xl bg-[#F8F9FA] border border-neutral-200 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {[
            { key: 'full_name', label: 'Full Name', type: 'text', placeholder: 'Candidate full name' },
            { key: 'email', label: 'Email', type: 'email', placeholder: 'you@example.com' },
            { key: 'phone', label: 'Phone Number', type: 'tel', placeholder: '+91 98765 43210' },
            { key: 'location', label: 'Location', type: 'text', placeholder: 'City, State / Country' },
            { key: 'headline', label: 'Headline (Optional)', type: 'text', placeholder: 'Target title or role' },
            { key: 'linkedin', label: 'LinkedIn', type: 'url', placeholder: 'https://linkedin.com/in/...' },
            { key: 'github', label: 'GitHub', type: 'url', placeholder: 'https://github.com/...' },
            { key: 'portfolio', label: 'Portfolio', type: 'url', placeholder: 'https://yourportfolio.dev' },
          ].map((f) => (
            <div key={f.key} className="space-y-1">
              <label className="block text-xs font-semibold text-[#374151]">{f.label}</label>
              <input
                type={f.type}
                value={draft[f.key]}
                placeholder={f.placeholder}
                onChange={(e) => {
                  const val = e.target.value;
                  setDraft((prev) => ({ ...prev, [f.key]: val }));
                  if (errors[f.key]) setErrors((prev) => ({ ...prev, [f.key]: '' }));
                }}
                className={`w-full bg-white border rounded-xl px-3.5 py-2.5 text-sm text-[#111827] outline-none ${
                  errors[f.key] ? 'border-red-500' : 'border-neutral-300 focus:border-[#F97316]'
                }`}
              />
              {errors[f.key] && (
                <p className="text-[11px] text-red-600 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3 shrink-0" />
                  <span>{errors[f.key]}</span>
                </p>
              )}
            </div>
          ))}
        </div>

        {/* Other Professional Links */}
        <div className="space-y-2 pt-2 border-t border-neutral-200">
          <label className="block text-xs font-semibold text-[#374151]">
            Other Professional Links
          </label>
          {draft.other_links.map((link, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <input
                type="url"
                value={link}
                onChange={(e) => {
                  const next = [...draft.other_links];
                  next[idx] = e.target.value;
                  setDraft((prev) => ({ ...prev, other_links: next }));
                }}
                className="flex-1 min-w-0 bg-white border border-neutral-300 rounded-xl px-3 py-2 text-xs text-[#111827]"
              />
              <button
                type="button"
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    other_links: prev.other_links.filter((_, i) => i !== idx),
                  }))
                }
                className="p-2 rounded-lg bg-white border border-neutral-300 text-[#6B7280] hover:text-red-600 cursor-pointer"
                title="Remove link"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              value={newLink}
              onChange={(e) => setNewLink(e.target.value)}
              placeholder="Add Google Scholar, LeetCode, Medium, or blog URL..."
              className="flex-1 min-w-0 bg-white border border-neutral-300 rounded-xl px-3.5 py-2 text-xs text-[#111827] outline-none focus:border-[#F97316]"
            />
            <button
              type="button"
              onClick={handleAddOtherLink}
              className="px-4 py-2 rounded-xl bg-white hover:bg-neutral-100 border border-neutral-300 text-xs font-semibold text-[#111827] inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[#F97316]" />
              <span>Add Link</span>
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row justify-between gap-3 pt-2 border-t border-neutral-200">
        <button
          type="button"
          onClick={onBack}
          className="px-5 py-3 rounded-xl bg-[#F3F4F6] hover:bg-neutral-200 text-xs sm:text-sm font-semibold text-[#111827] cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => handleSave(true)}
          className="px-6 py-3 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
          <span>Save &amp; Mark Reviewed</span>
        </button>
      </div>
    </div>
  );
}

/* ── SCREEN 3: EDUCATION REVIEW ─────────────────────────────────────────── */

export function EducationReviewScreen({
  education = [],
  initialEducation = [],
  pagesMap = {},
  saving = false,
  onSaveSection,
  onBack,
}) {
  const [items, setItems] = useState(() => education.map((e) => ({ ...e })));
  const [editingId, setEditingId] = useState(null);
  const [entryDraft, setEntryDraft] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const startEdit = (entry) => {
    setEditingId(entry.id);
    setEntryDraft({
      ...entry,
      relevant_details_text: (entry.relevant_details || []).join('\n'),
    });
  };

  const cancelEntryEdit = () => {
    setEditingId(null);
    setEntryDraft(null);
  };

  const saveEntryEdit = () => {
    if (!entryDraft) return;
    const nextEntry = {
      ...entryDraft,
      institution: entryDraft.institution?.trim() || null,
      degree: entryDraft.degree?.trim() || null,
      course: entryDraft.course?.trim() || null,
      specialization: entryDraft.specialization?.trim() || null,
      start_date: entryDraft.start_date?.trim() || null,
      end_date: entryDraft.end_date?.trim() || null,
      graduation_year: entryDraft.graduation_year?.trim() || null,
      cgpa_or_percentage: entryDraft.cgpa_or_percentage?.trim() || null,
      relevant_details: (entryDraft.relevant_details_text || '')
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
    };
    delete nextEntry.relevant_details_text;

    const updatedList = items.some((x) => x.id === nextEntry.id)
      ? items.map((x) => (x.id === nextEntry.id ? nextEntry : x))
      : [...items, nextEntry];

    setItems(updatedList);
    setEditingId(null);
    setEntryDraft(null);
    onSaveSection('education', updatedList, 'updated');
  };

  const addNewEntry = () => {
    const fresh = {
      id: uid(),
      institution: '',
      degree: '',
      course: '',
      specialization: '',
      start_date: '',
      end_date: '',
      graduation_year: '',
      cgpa_or_percentage: '',
      relevant_details: [],
      source_page: 1,
      source_text: '',
      source_section: 'Added by User',
      confidence: 100,
      verification_status: 'verified',
    };
    setItems((prev) => [...prev, fresh]);
    startEdit(fresh);
  };

  const removeEntry = (id) => {
    const updatedList = items.filter((e) => e.id !== id);
    setItems(updatedList);
    setConfirmDeleteId(null);
    if (editingId === id) cancelEntryEdit();
    onSaveSection('education', updatedList, 'updated');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F3F4F6] hover:bg-neutral-200 text-xs font-semibold text-[#1F2937] cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Dashboard</span>
        </button>
        <button
          type="button"
          onClick={addNewEntry}
          className="px-3.5 py-2 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Education</span>
        </button>
      </div>

      <div>
        <h2 className="text-xl sm:text-2xl font-bold text-[#111827]">Education Review</h2>
        <p className="text-xs sm:text-sm text-[#4B5563] mt-0.5">
          All detected degrees and institutions are preserved. Add, edit, or confirm entries below.
        </p>
      </div>

      {items.length === 0 ? (
        <div className="p-6 rounded-2xl bg-[#F8F9FA] border border-dashed border-neutral-300 text-center space-y-3">
          <p className="text-sm font-medium text-[#374151]">No education entries parsed yet.</p>
          <button
            type="button"
            onClick={addNewEntry}
            className="px-4 py-2.5 rounded-xl bg-[#F97316] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Education</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((edu, idx) => {
            const isEditing = editingId === edu.id && entryDraft;
            const origMatch = initialEducation.find((o) => o.id === edu.id);

            return (
              <div key={edu.id || idx} className="p-4 sm:p-5 rounded-2xl bg-[#F8F9FA] border border-neutral-200 space-y-3">
                {confirmDeleteId === edu.id && (
                  <ConfirmDeleteBar
                    label={edu.institution || edu.degree || `Education #${idx + 1}`}
                    onCancel={() => setConfirmDeleteId(null)}
                    onConfirm={() => removeEntry(edu.id)}
                  />
                )}

                {isEditing ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {[
                        ['institution', 'Institution Name'],
                        ['degree', 'Degree'],
                        ['course', 'Course'],
                        ['specialization', 'Specialization'],
                        ['start_date', 'Start Date'],
                        ['end_date', 'End Date'],
                        ['graduation_year', 'Graduation Year'],
                        ['cgpa_or_percentage', 'CGPA / Percentage'],
                      ].map(([k, label]) => (
                        <div key={k}>
                          <label className="block text-[11px] font-semibold text-[#4B5563] mb-1">{label}</label>
                          <input
                            type="text"
                            value={entryDraft[k] || ''}
                            onChange={(e) => setEntryDraft((d) => ({ ...d, [k]: e.target.value }))}
                            className="w-full bg-white border border-neutral-300 rounded-xl px-3 py-2 text-xs text-[#111827] outline-none focus:border-[#F97316]"
                          />
                        </div>
                      ))}
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#4B5563] mb-1">
                        Additional Details (One per line)
                      </label>
                      <textarea
                        rows={3}
                        value={entryDraft.relevant_details_text || ''}
                        onChange={(e) => setEntryDraft((d) => ({ ...d, relevant_details_text: e.target.value }))}
                        className="w-full bg-white border border-neutral-300 rounded-xl px-3 py-2 text-xs text-[#111827] outline-none focus:border-[#F97316]"
                      />
                    </div>
                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        onClick={cancelEntryEdit}
                        className="px-4 py-2 rounded-xl bg-white border border-neutral-300 text-xs font-semibold text-[#374151] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Cancel Changes</span>
                      </button>
                      <button
                        type="button"
                        onClick={saveEntryEdit}
                        className="px-4 py-2 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Save</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm sm:text-base font-bold text-[#111827]">
                          {edu.institution || 'Institution Not Specified'}
                        </h3>
                        <p className="text-xs sm:text-sm text-[#374151]">
                          {[edu.degree, edu.course, edu.specialization].filter(Boolean).join(' • ') || 'Degree / Course not listed'}
                        </p>
                        <p className="text-xs text-[#6B7280] mt-0.5">
                          {[edu.start_date, edu.end_date || edu.graduation_year].filter(Boolean).join(' – ') || 'Dates not specified'}
                          {edu.cgpa_or_percentage ? ` • Score: ${edu.cgpa_or_percentage}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => startEdit(edu)}
                          className="px-3 py-1.5 rounded-lg bg-white border border-neutral-300 text-xs font-semibold text-[#111827] hover:bg-neutral-100 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-[#F97316]" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(edu.id)}
                          className="p-1.5 rounded-lg bg-white border border-neutral-300 text-[#6B7280] hover:text-red-600 cursor-pointer"
                          title="Remove Entry"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    {edu.relevant_details?.length > 0 && (
                      <ul className="list-disc pl-5 text-xs text-[#374151] space-y-0.5">
                        {edu.relevant_details.map((d, i) => (
                          <li key={i}>{d}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                <OriginalSourceViewer
                  sourceText={edu.source_text}
                  sourcePage={edu.source_page}
                  sourceSection={edu.source_section || 'Education'}
                  currentValue={edu}
                  initialValue={origMatch}
                  rawStatus={edu.verification_status}
                  confidence={edu.confidence}
                  pagesMap={pagesMap}
                  compact
                />
              </div>
            );
          })}
        </div>
      )}

      <div className="flex flex-col sm:flex-row justify-between gap-3 pt-2 border-t border-neutral-200">
        <button
          type="button"
          onClick={onBack}
          className="px-5 py-3 rounded-xl bg-[#F3F4F6] hover:bg-neutral-200 text-xs sm:text-sm font-semibold text-[#111827] cursor-pointer"
        >
          Back to Dashboard
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => onSaveSection('education', items, 'reviewed')}
          className="px-6 py-3 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
          <span>Confirm Education Reviewed</span>
        </button>
      </div>
    </div>
  );
}
