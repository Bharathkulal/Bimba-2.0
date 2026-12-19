import React, { useState } from 'react';
import { safeExternalUrl } from '../../../utils/safeUrl';
import {
  ArrowLeft,
  Plus,
  Trash2,
  Check,
  X,
  Edit3,
  ArrowUp,
  ArrowDown,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import OriginalSourceViewer from './OriginalSourceViewer';

const uid = () => Math.random().toString(36).slice(2, 11);

function BulletListEditor({ label, items = [], onChange, placeholder = 'Add bullet point...' }) {
  const [draftLine, setDraftLine] = useState('');

  const addBullet = () => {
    const trimmed = draftLine.trim();
    if (!trimmed) return;
    onChange([...items, trimmed]);
    setDraftLine('');
  };

  return (
    <div className="space-y-2">
      <label className="block text-[11px] font-semibold text-[#4B5563]">{label}</label>
      {items.map((item, idx) => (
        <div key={idx} className="flex items-start gap-1.5">
          <textarea
            rows={2}
            value={item}
            onChange={(e) => {
              const next = [...items];
              next[idx] = e.target.value;
              onChange(next);
            }}
            className="flex-1 min-w-0 bg-white border border-neutral-300 rounded-xl px-3 py-2 text-xs text-[#111827] leading-relaxed outline-none focus:border-[#F97316]"
          />
          <button
            type="button"
            onClick={() => onChange(items.filter((_, i) => i !== idx))}
            className="p-2 rounded-lg bg-white border border-neutral-300 text-[#6B7280] hover:text-red-600 cursor-pointer shrink-0"
            title="Remove item"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
      <div className="flex flex-col sm:flex-row gap-1.5">
        <input
          type="text"
          value={draftLine}
          placeholder={placeholder}
          onChange={(e) => setDraftLine(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addBullet();
            }
          }}
          className="flex-1 min-w-0 bg-white border border-neutral-300 rounded-xl px-3 py-2 text-xs text-[#111827] outline-none focus:border-[#F97316]"
        />
        <button
          type="button"
          onClick={addBullet}
          className="px-3 py-2 rounded-xl bg-white hover:bg-neutral-100 border border-neutral-300 text-xs font-semibold text-[#111827] inline-flex items-center justify-center gap-1 cursor-pointer shrink-0"
        >
          <Plus className="w-3.5 h-3.5 text-[#F97316]" />
          <span>Add</span>
        </button>
      </div>
    </div>
  );
}

function TechChipEditor({ label, items = [], onChange }) {
  const [input, setInput] = useState('');
  const addTech = () => {
    const cleaned = input.trim();
    if (!cleaned) return;
    if (items.some((t) => t.toLowerCase() === cleaned.toLowerCase())) {
      setInput('');
      return;
    }
    onChange([...items, cleaned]);
    setInput('');
  };

  return (
    <div className="space-y-2">
      <label className="block text-[11px] font-semibold text-[#4B5563]">{label}</label>
      {items.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {items.map((tech, idx) => (
            <span
              key={idx}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-neutral-300 text-xs text-[#111827]"
            >
              <span>{tech}</span>
              <button
                type="button"
                onClick={() => onChange(items.filter((_, i) => i !== idx))}
                className="text-[#6B7280] hover:text-red-600 cursor-pointer"
                title="Remove technology"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="flex gap-1.5">
        <input
          type="text"
          value={input}
          placeholder="Add technology (e.g. FastAPI, MongoDB)..."
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addTech();
            }
          }}
          className="flex-1 min-w-0 bg-white border border-neutral-300 rounded-xl px-3 py-2 text-xs text-[#111827] outline-none focus:border-[#F97316]"
        />
        <button
          type="button"
          onClick={addTech}
          className="px-3 py-2 rounded-xl bg-white hover:bg-neutral-100 border border-neutral-300 text-xs font-semibold text-[#111827] cursor-pointer shrink-0"
        >
          Add Tech
        </button>
      </div>
    </div>
  );
}

function ConfirmRemoveBanner({ label, onConfirm, onCancel }) {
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
          className="px-2.5 py-1 rounded-lg bg-red-600 text-white font-semibold cursor-pointer"
        >
          Confirm Remove
        </button>
      </div>
    </div>
  );
}

/* ── SCREEN 4: EXPERIENCE & INTERNSHIP REVIEW ───────────────────────────── */

export function ExperienceAndInternshipReviewScreen({
  workExperience = [],
  internships = [],
  initialWork = [],
  initialInternships = [],
  defaultTab = 'work',
  pagesMap = {},
  saving = false,
  onSaveExperience,
  onBack,
}) {
  const [tab, setTab] = useState(defaultTab);
  const [workList, setWorkList] = useState(() => workExperience.map((w) => ({ ...w })));
  const [internList, setInternList] = useState(() => internships.map((i) => ({ ...i })));

  const [editingWorkId, setEditingWorkId] = useState(null);
  const [workDraft, setWorkDraft] = useState(null);
  const [confirmDeleteWorkId, setConfirmDeleteWorkId] = useState(null);

  const [editingInternId, setEditingInternId] = useState(null);
  const [internDraft, setInternDraft] = useState(null);
  const [confirmDeleteInternId, setConfirmDeleteInternId] = useState(null);

  const addWork = () => {
    const fresh = {
      id: uid(),
      company_name: '',
      job_title: '',
      employment_type: 'Full-time',
      location: '',
      start_date: '',
      end_date: '',
      current: false,
      responsibilities: [],
      achievements: [],
      technologies_used: [],
      project_contributions: [],
      source_page: 1,
      source_text: '',
      source_section: 'Work Experience',
      confidence: 100,
      verification_status: 'verified',
    };
    setWorkList((prev) => [...prev, fresh]);
    setEditingWorkId(fresh.id);
    setWorkDraft({ ...fresh });
  };

  const saveWorkEntry = () => {
    if (!workDraft) return;
    const cleaned = {
      ...workDraft,
      company_name: workDraft.company_name?.trim() || null,
      job_title: workDraft.job_title?.trim() || null,
      employment_type: workDraft.employment_type?.trim() || null,
      location: workDraft.location?.trim() || null,
      start_date: workDraft.start_date?.trim() || null,
      end_date: workDraft.end_date?.trim() || null,
      responsibilities: (workDraft.responsibilities || []).map((r) => r.trim()).filter(Boolean),
      achievements: (workDraft.achievements || []).map((a) => a.trim()).filter(Boolean),
      technologies_used: (workDraft.technologies_used || []).map((t) => t.trim()).filter(Boolean),
    };
    const nextWork = workList.map((w) => (w.id === cleaned.id ? cleaned : w));
    setWorkList(nextWork);
    setEditingWorkId(null);
    setWorkDraft(null);
    onSaveExperience('work_experience', nextWork, 'updated');
  };

  const removeWork = (id) => {
    const nextWork = workList.filter((w) => w.id !== id);
    setWorkList(nextWork);
    setConfirmDeleteWorkId(null);
    onSaveExperience('work_experience', nextWork, 'updated');
  };

  const addInternship = () => {
    const fresh = {
      id: uid(),
      organization: '',
      internship_title: '',
      duration: '',
      start_date: '',
      end_date: '',
      location: '',
      description: '',
      responsibilities: [],
      technologies: [],
      achievements: [],
      source_page: 1,
      source_text: '',
      source_section: 'Internships',
      confidence: 100,
      verification_status: 'verified',
    };
    setInternList((prev) => [...prev, fresh]);
    setEditingInternId(fresh.id);
    setInternDraft({ ...fresh });
  };

  const saveInternEntry = () => {
    if (!internDraft) return;
    const cleaned = {
      ...internDraft,
      organization: internDraft.organization?.trim() || null,
      internship_title: internDraft.internship_title?.trim() || null,
      duration: internDraft.duration?.trim() || null,
      start_date: internDraft.start_date?.trim() || null,
      end_date: internDraft.end_date?.trim() || null,
      description: internDraft.description?.trim() || null,
      responsibilities: (internDraft.responsibilities || []).map((r) => r.trim()).filter(Boolean),
      achievements: (internDraft.achievements || []).map((a) => a.trim()).filter(Boolean),
      technologies: (internDraft.technologies || []).map((t) => t.trim()).filter(Boolean),
    };
    const nextInterns = internList.map((i) => (i.id === cleaned.id ? cleaned : i));
    setInternList(nextInterns);
    setEditingInternId(null);
    setInternDraft(null);
    onSaveExperience('internships', nextInterns, 'updated');
  };

  const removeInternship = (id) => {
    const nextInterns = internList.filter((i) => i.id !== id);
    setInternList(nextInterns);
    setConfirmDeleteInternId(null);
    onSaveExperience('internships', nextInterns, 'updated');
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
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setTab('work')}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
              tab === 'work' ? 'bg-[#F97316] text-white' : 'bg-[#F3F4F6] text-[#374151]'
            }`}
          >
            Work Experience ({workList.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('internships')}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
              tab === 'internships' ? 'bg-[#F97316] text-white' : 'bg-[#F3F4F6] text-[#374151]'
            }`}
          >
            Internships ({internList.length})
          </button>
        </div>
      </div>

      {tab === 'work' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-[#111827]">Work Experience Review</h2>
              <p className="text-xs sm:text-sm text-[#4B5563]">
                Full descriptions are preserved without shortening. Edit dates, responsibilities, and achievements cleanly.
              </p>
            </div>
            <button
              type="button"
              onClick={addWork}
              className="px-3.5 py-2 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Experience</span>
            </button>
          </div>

          {workList.length === 0 ? (
            <div className="p-6 rounded-2xl bg-[#F8F9FA] border border-dashed border-neutral-300 text-center space-y-2">
              <p className="text-sm text-[#374151]">No full-time work experience entries parsed.</p>
            </div>
          ) : (
            workList.map((exp, idx) => {
              const isEd = editingWorkId === exp.id && workDraft;
              const orig = initialWork.find((o) => o.id === exp.id);
              return (
                <div key={exp.id || idx} className="p-4 sm:p-5 rounded-2xl bg-[#F8F9FA] border border-neutral-200 space-y-3">
                  {confirmDeleteWorkId === exp.id && (
                    <ConfirmRemoveBanner
                      label={`${exp.job_title || 'Role'} at ${exp.company_name || 'Company'}`}
                      onCancel={() => setConfirmDeleteWorkId(null)}
                      onConfirm={() => removeWork(exp.id)}
                    />
                  )}

                  {isEd ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {[
                          ['company_name', 'Company Name'],
                          ['job_title', 'Job Title'],
                          ['employment_type', 'Employment Type'],
                          ['location', 'Location'],
                          ['start_date', 'Start Date'],
                          ['end_date', 'End Date'],
                        ].map(([k, lbl]) => (
                          <div key={k}>
                            <label className="block text-[11px] font-semibold text-[#4B5563] mb-1">{lbl}</label>
                            <input
                              type="text"
                              value={workDraft[k] || ''}
                              onChange={(e) => setWorkDraft((d) => ({ ...d, [k]: e.target.value }))}
                              className="w-full bg-white border border-neutral-300 rounded-xl px-3 py-2 text-xs text-[#111827] outline-none focus:border-[#F97316]"
                            />
                          </div>
                        ))}
                      </div>
                      <BulletListEditor
                        label="Responsibilities"
                        items={workDraft.responsibilities || []}
                        onChange={(next) => setWorkDraft((d) => ({ ...d, responsibilities: next }))}
                      />
                      <BulletListEditor
                        label="Achievements"
                        items={workDraft.achievements || []}
                        onChange={(next) => setWorkDraft((d) => ({ ...d, achievements: next }))}
                      />
                      <TechChipEditor
                        label="Technologies Used"
                        items={workDraft.technologies_used || []}
                        onChange={(next) => setWorkDraft((d) => ({ ...d, technologies_used: next }))}
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingWorkId(null);
                            setWorkDraft(null);
                          }}
                          className="px-4 py-2 rounded-xl bg-white border border-neutral-300 text-xs font-semibold text-[#374151] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={saveWorkEntry}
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
                            {exp.job_title || 'Job Title Not Specified'}
                            {exp.company_name ? ` — ${exp.company_name}` : ''}
                          </h3>
                          <p className="text-xs text-[#6B7280]">
                            {[exp.employment_type, exp.start_date, exp.current ? 'Present' : exp.end_date, exp.location]
                              .filter(Boolean)
                              .join(' • ') || 'Dates not specified'}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingWorkId(exp.id);
                              setWorkDraft({ ...exp });
                            }}
                            className="px-3 py-1.5 rounded-lg bg-white border border-neutral-300 text-xs font-semibold text-[#111827] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-[#F97316]" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteWorkId(exp.id)}
                            className="p-1.5 rounded-lg bg-white border border-neutral-300 text-[#6B7280] hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      {exp.responsibilities?.length > 0 && (
                        <ul className="list-disc pl-5 text-xs text-[#1F2937] space-y-1">
                          {exp.responsibilities.map((r, i) => (
                            <li key={i}>{r}</li>
                          ))}
                        </ul>
                      )}
                      {exp.achievements?.length > 0 && (
                        <div className="text-xs text-[#1F2937]">
                          <strong className="text-[11px] uppercase text-[#EA580C]">Achievements:</strong>
                          <ul className="list-disc pl-5 space-y-0.5 mt-0.5">
                            {exp.achievements.map((a, i) => (
                              <li key={i}>{a}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  <OriginalSourceViewer
                    sourceText={exp.source_text}
                    sourcePage={exp.source_page}
                    sourceSection={exp.source_section || 'Work Experience'}
                    currentValue={exp}
                    initialValue={orig}
                    rawStatus={exp.verification_status}
                    confidence={exp.confidence}
                    pagesMap={pagesMap}
                    compact
                  />
                </div>
              );
            })
          )}

          <div className="flex flex-col sm:flex-row justify-between gap-3 pt-2 border-t border-neutral-200">
            <button
              type="button"
              onClick={onBack}
              className="px-5 py-3 rounded-xl bg-[#F3F4F6] text-xs sm:text-sm font-semibold text-[#111827] cursor-pointer"
            >
              Back to Dashboard
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => onSaveExperience('work_experience', workList, 'reviewed')}
              className="px-6 py-3 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              <span>Confirm Work Experience Reviewed</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-[#111827]">Internships Review</h2>
              <p className="text-xs sm:text-sm text-[#4B5563]">
                Internships are tracked separately from full-time roles with complete details preserved.
              </p>
            </div>
            <button
              type="button"
              onClick={addInternship}
              className="px-3.5 py-2 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Internship</span>
            </button>
          </div>

          {internList.length === 0 ? (
            <div className="p-6 rounded-2xl bg-[#F8F9FA] border border-dashed border-neutral-300 text-center space-y-2">
              <p className="text-sm text-[#374151]">No internship entries parsed.</p>
            </div>
          ) : (
            internList.map((intern, idx) => {
              const isEd = editingInternId === intern.id && internDraft;
              const orig = initialInternships.find((o) => o.id === intern.id);
              return (
                <div key={intern.id || idx} className="p-4 sm:p-5 rounded-2xl bg-[#F8F9FA] border border-neutral-200 space-y-3">
                  {confirmDeleteInternId === intern.id && (
                    <ConfirmRemoveBanner
                      label={`${intern.internship_title || 'Internship'} at ${intern.organization || 'Organization'}`}
                      onCancel={() => setConfirmDeleteInternId(null)}
                      onConfirm={() => removeInternship(intern.id)}
                    />
                  )}

                  {isEd ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {[
                          ['organization', 'Organization'],
                          ['internship_title', 'Internship Title'],
                          ['duration', 'Duration'],
                          ['start_date', 'Start Date'],
                          ['end_date', 'End Date'],
                          ['location', 'Location'],
                        ].map(([k, lbl]) => (
                          <div key={k}>
                            <label className="block text-[11px] font-semibold text-[#4B5563] mb-1">{lbl}</label>
                            <input
                              type="text"
                              value={internDraft[k] || ''}
                              onChange={(e) => setInternDraft((d) => ({ ...d, [k]: e.target.value }))}
                              className="w-full bg-white border border-neutral-300 rounded-xl px-3 py-2 text-xs text-[#111827]"
                            />
                          </div>
                        ))}
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#4B5563] mb-1">Description</label>
                        <textarea
                          rows={3}
                          value={internDraft.description || ''}
                          onChange={(e) => setInternDraft((d) => ({ ...d, description: e.target.value }))}
                          className="w-full bg-white border border-neutral-300 rounded-xl px-3 py-2 text-xs text-[#111827]"
                        />
                      </div>
                      <BulletListEditor
                        label="Responsibilities"
                        items={internDraft.responsibilities || []}
                        onChange={(next) => setInternDraft((d) => ({ ...d, responsibilities: next }))}
                      />
                      <BulletListEditor
                        label="Achievements"
                        items={internDraft.achievements || []}
                        onChange={(next) => setInternDraft((d) => ({ ...d, achievements: next }))}
                      />
                      <TechChipEditor
                        label="Technologies"
                        items={internDraft.technologies || []}
                        onChange={(next) => setInternDraft((d) => ({ ...d, technologies: next }))}
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingInternId(null);
                            setInternDraft(null);
                          }}
                          className="px-4 py-2 rounded-xl bg-white border border-neutral-300 text-xs font-semibold text-[#374151] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={saveInternEntry}
                          className="px-4 py-2 rounded-xl bg-[#F97316] text-white text-xs font-semibold cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h3 className="text-sm sm:text-base font-bold text-[#111827]">
                            {intern.internship_title || 'Internship Title'}
                            {intern.organization ? ` — ${intern.organization}` : ''}
                          </h3>
                          <p className="text-xs text-[#6B7280]">
                            {intern.duration || [intern.start_date, intern.end_date].filter(Boolean).join(' – ') || 'Duration not specified'}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingInternId(intern.id);
                              setInternDraft({ ...intern });
                            }}
                            className="px-3 py-1.5 rounded-lg bg-white border border-neutral-300 text-xs font-semibold text-[#111827] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-[#F97316]" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteInternId(intern.id)}
                            className="p-1.5 rounded-lg bg-white border border-neutral-300 text-[#6B7280] hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      {intern.description && <p className="text-xs text-[#1F2937] whitespace-pre-wrap">{intern.description}</p>}
                      {intern.responsibilities?.length > 0 && (
                        <ul className="list-disc pl-5 text-xs text-[#1F2937] space-y-0.5">
                          {intern.responsibilities.map((r, i) => (
                            <li key={i}>{r}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  <OriginalSourceViewer
                    sourceText={intern.source_text}
                    sourcePage={intern.source_page}
                    sourceSection={intern.source_section || 'Internships'}
                    currentValue={intern}
                    initialValue={orig}
                    rawStatus={intern.verification_status}
                    confidence={intern.confidence}
                    pagesMap={pagesMap}
                    compact
                  />
                </div>
              );
            })
          )}

          <div className="flex flex-col sm:flex-row justify-between gap-3 pt-2 border-t border-neutral-200">
            <button
              type="button"
              onClick={onBack}
              className="px-5 py-3 rounded-xl bg-[#F3F4F6] text-xs sm:text-sm font-semibold text-[#111827] cursor-pointer"
            >
              Back to Dashboard
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => onSaveExperience('internships', internList, 'reviewed')}
              className="px-6 py-3 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              <span>Confirm Internships Reviewed</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── SCREEN 5: PROJECT REVIEW ───────────────────────────────────────────── */

export function ProjectReviewScreen({
  projects = [],
  initialProjects = [],
  pagesMap = {},
  saving = false,
  onSaveSection,
  onBack,
}) {
  const [items, setItems] = useState(() => projects.map((p) => ({ ...p })));
  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const addProject = () => {
    const fresh = {
      id: uid(),
      project_title: '',
      description: '',
      technologies_used: [],
      project_role: '',
      key_features: [],
      achievements: [],
      github_url: '',
      live_url: '',
      start_date: '',
      end_date: '',
      source_page: 1,
      source_text: '',
      source_section: 'Projects',
      confidence: 100,
      verification_status: 'verified',
    };
    setItems((prev) => [...prev, fresh]);
    setEditingId(fresh.id);
    setDraft({ ...fresh });
  };

  const moveProject = (index, direction) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(index, 1);
    next.splice(targetIdx, 0, moved);
    setItems(next);
    onSaveSection('projects', next, 'updated');
  };

  const saveProjectEdit = () => {
    if (!draft) return;
    const cleaned = {
      ...draft,
      project_title: draft.project_title?.trim() || null,
      description: draft.description?.trim() || null,
      project_role: draft.project_role?.trim() || null,
      github_url: draft.github_url?.trim() || null,
      live_url: draft.live_url?.trim() || null,
      technologies_used: (draft.technologies_used || []).map((t) => t.trim()).filter(Boolean),
      key_features: (draft.key_features || []).map((f) => f.trim()).filter(Boolean),
      achievements: (draft.achievements || []).map((a) => a.trim()).filter(Boolean),
    };
    const nextList = items.map((p) => (p.id === cleaned.id ? cleaned : p));
    setItems(nextList);
    setEditingId(null);
    setDraft(null);
    onSaveSection('projects', nextList, 'updated');
  };

  const removeProject = (id) => {
    const nextList = items.filter((p) => p.id !== id);
    setItems(nextList);
    setConfirmDeleteId(null);
    onSaveSection('projects', nextList, 'updated');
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
          onClick={addProject}
          className="px-3.5 py-2 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Project</span>
        </button>
      </div>

      <div>
        <h2 className="text-xl sm:text-2xl font-bold text-[#111827]">Project Review</h2>
        <p className="text-xs sm:text-sm text-[#4B5563] mt-0.5">
          Expand descriptions, add technologies and key features, reorder projects, or verify original text.
        </p>
      </div>

      {items.length === 0 ? (
        <div className="p-6 rounded-2xl bg-[#F8F9FA] border border-dashed border-neutral-300 text-center space-y-3">
          <p className="text-sm text-[#374151]">No projects extracted yet.</p>
          <button
            type="button"
            onClick={addProject}
            className="px-4 py-2 rounded-xl bg-[#F97316] text-white text-xs font-semibold cursor-pointer"
          >
            Add First Project
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((proj, idx) => {
            const isEd = editingId === proj.id && draft;
            const orig = initialProjects.find((o) => o.id === proj.id);

            return (
              <div key={proj.id || idx} className="p-4 sm:p-5 rounded-2xl bg-[#F8F9FA] border border-neutral-200 space-y-3">
                {confirmDeleteId === proj.id && (
                  <ConfirmRemoveBanner
                    label={proj.project_title || `Project #${idx + 1}`}
                    onCancel={() => setConfirmDeleteId(null)}
                    onConfirm={() => removeProject(proj.id)}
                  />
                )}

                {isEd ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#4B5563] mb-1">
                          Project Title
                        </label>
                        <input
                          type="text"
                          value={draft.project_title || ''}
                          placeholder="Leave empty if untitled in original"
                          onChange={(e) => setDraft((d) => ({ ...d, project_title: e.target.value }))}
                          className="w-full bg-white border border-neutral-300 rounded-xl px-3 py-2 text-xs text-[#111827]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#4B5563] mb-1">
                          Project Role
                        </label>
                        <input
                          type="text"
                          value={draft.project_role || ''}
                          onChange={(e) => setDraft((d) => ({ ...d, project_role: e.target.value }))}
                          className="w-full bg-white border border-neutral-300 rounded-xl px-3 py-2 text-xs text-[#111827]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#4B5563] mb-1">
                          GitHub URL
                        </label>
                        <input
                          type="url"
                          value={draft.github_url || ''}
                          onChange={(e) => setDraft((d) => ({ ...d, github_url: e.target.value }))}
                          className="w-full bg-white border border-neutral-300 rounded-xl px-3 py-2 text-xs text-[#111827]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#4B5563] mb-1">
                          Live Project URL
                        </label>
                        <input
                          type="url"
                          value={draft.live_url || ''}
                          onChange={(e) => setDraft((d) => ({ ...d, live_url: e.target.value }))}
                          className="w-full bg-white border border-neutral-300 rounded-xl px-3 py-2 text-xs text-[#111827]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-[#4B5563] mb-1">
                        Description (Full Expandable Area)
                      </label>
                      <textarea
                        rows={4}
                        value={draft.description || ''}
                        onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                        className="w-full bg-white border border-neutral-300 rounded-xl px-3 py-2.5 text-xs text-[#111827] leading-relaxed resize-y outline-none focus:border-[#F97316]"
                      />
                    </div>

                    <TechChipEditor
                      label="Technologies Used"
                      items={draft.technologies_used || []}
                      onChange={(next) => setDraft((d) => ({ ...d, technologies_used: next }))}
                    />
                    <BulletListEditor
                      label="Key Features"
                      items={draft.key_features || []}
                      onChange={(next) => setDraft((d) => ({ ...d, key_features: next }))}
                      placeholder="Add project feature..."
                    />
                    <BulletListEditor
                      label="Achievements"
                      items={draft.achievements || []}
                      onChange={(next) => setDraft((d) => ({ ...d, achievements: next }))}
                      placeholder="Add project impact/achievement..."
                    />

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(null);
                          setDraft(null);
                        }}
                        className="px-4 py-2 rounded-xl bg-white border border-neutral-300 text-xs font-semibold text-[#374151] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={saveProjectEdit}
                        className="px-4 py-2 rounded-xl bg-[#F97316] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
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
                          {proj.project_title || `Project #${idx + 1} (Untitled in Original)`}
                        </h3>
                        {proj.project_role && (
                          <p className="text-xs font-medium text-[#EA580C]">{proj.project_role}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveProject(idx, -1)}
                          className="p-1.5 rounded-lg bg-white border border-neutral-300 text-[#4B5563] disabled:opacity-40 cursor-pointer"
                          title="Move Up"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === items.length - 1}
                          onClick={() => moveProject(idx, 1)}
                          className="p-1.5 rounded-lg bg-white border border-neutral-300 text-[#4B5563] disabled:opacity-40 cursor-pointer"
                          title="Move Down"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(proj.id);
                            setDraft({ ...proj });
                          }}
                          className="px-3 py-1.5 rounded-lg bg-white border border-neutral-300 text-xs font-semibold text-[#111827] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-[#F97316]" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(proj.id)}
                          className="p-1.5 rounded-lg bg-white border border-neutral-300 text-[#6B7280] hover:text-red-600 cursor-pointer"
                          title="Remove Project"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {proj.description && (
                      <p className="text-xs sm:text-sm text-[#1F2937] whitespace-pre-wrap leading-relaxed">
                        {proj.description}
                      </p>
                    )}

                    {proj.technologies_used?.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {proj.technologies_used.map((t, i) => (
                          <span
                            key={i}
                            className="px-2 py-0.5 rounded-md bg-white border border-neutral-200 text-[11px] font-medium text-[#374151]"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    )}

                    {(proj.github_url || proj.live_url) && (
                      <div className="flex flex-wrap gap-3 text-xs text-[#1D4ED8]">
                        {safeExternalUrl(proj.github_url) && (
                          <a href={safeExternalUrl(proj.github_url)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:underline break-all">
                            <span>GitHub</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                        {safeExternalUrl(proj.live_url) && (
                          <a href={safeExternalUrl(proj.live_url)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:underline break-all">
                            <span>Live Demo</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <OriginalSourceViewer
                  sourceText={proj.source_text}
                  sourcePage={proj.source_page}
                  sourceSection={proj.source_section || 'Projects'}
                  currentValue={proj}
                  initialValue={orig}
                  rawStatus={proj.verification_status}
                  confidence={proj.confidence}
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
          className="px-5 py-3 rounded-xl bg-[#F3F4F6] text-xs sm:text-sm font-semibold text-[#111827] cursor-pointer"
        >
          Back to Dashboard
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => onSaveSection('projects', items, 'reviewed')}
          className="px-6 py-3 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
          <span>Confirm Projects Reviewed</span>
        </button>
      </div>
    </div>
  );
}
