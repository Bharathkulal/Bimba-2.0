import React, { useState } from 'react';
import {
  ArrowLeft,
  Plus,
  Trash2,
  Check,
  Edit3,
  Loader2,
  AlertCircle,
  FolderPlus,
  X,
} from 'lucide-react';
import OriginalSourceViewer from './OriginalSourceViewer';

const uid = () => Math.random().toString(36).slice(2, 11);

const SKILL_CATEGORIES = [
  { key: 'programming_languages', label: 'Programming Languages' },
  { key: 'frameworks', label: 'Frameworks' },
  { key: 'libraries', label: 'Libraries' },
  { key: 'databases', label: 'Databases' },
  { key: 'developer_tools', label: 'Developer Tools' },
  { key: 'cloud_technologies', label: 'Cloud Technologies' },
  { key: 'ai_ml_technologies', label: 'AI / ML Technologies' },
  { key: 'soft_skills', label: 'Soft Skills' },
  { key: 'other_technical_skills', label: 'Other Skills' },
];

const PROFICIENCY_LEVELS = ['', 'Beginner', 'Intermediate', 'Advanced'];

/* ── SCREEN 6: SKILLS REVIEW ────────────────────────────────────────────── */

export function SkillsReviewScreen({
  technicalSkills = {},
  softSkills = [],
  skillProficiencies = {},
  initialTechnicalSkills = {},
  initialSoftSkills = [],
  pagesMap = {},
  saving = false,
  onSaveSkills,
  onBack,
}) {
  const [tech, setTech] = useState(() => ({
    programming_languages: [...(technicalSkills.programming_languages || [])],
    frameworks: [...(technicalSkills.frameworks || [])],
    libraries: [...(technicalSkills.libraries || [])],
    databases: [...(technicalSkills.databases || [])],
    developer_tools: [...(technicalSkills.developer_tools || [])],
    cloud_technologies: [...(technicalSkills.cloud_technologies || [])],
    ai_ml_technologies: [...(technicalSkills.ai_ml_technologies || [])],
    other_technical_skills: [...(technicalSkills.other_technical_skills || [])],
    source_page: technicalSkills.source_page || 1,
    source_text: technicalSkills.source_text || '',
    source_section: technicalSkills.source_section || 'Skills',
    confidence: technicalSkills.confidence || 0,
    verification_status: technicalSkills.verification_status || 'needs_review',
  }));
  const [soft, setSoft] = useState(() => [...(softSkills || [])]);
  const [profMap, setProfMap] = useState(() => ({ ...(skillProficiencies || {}) }));

  const [newSkillText, setNewSkillText] = useState('');
  const [newSkillCat, setNewSkillCat] = useState('programming_languages');
  const [dupWarning, setDupWarning] = useState('');
  const [editingSkill, setEditingSkill] = useState(null); // { catKey, idx, text }

  const getBucket = (catKey) => (catKey === 'soft_skills' ? soft : tech[catKey] || []);

  const setBucket = (catKey, nextArr) => {
    if (catKey === 'soft_skills') {
      setSoft(nextArr);
    } else {
      setTech((prev) => ({ ...prev, [catKey]: nextArr }));
    }
  };

  const existsAnywhere = (name) => {
    const low = name.trim().toLowerCase();
    return SKILL_CATEGORIES.some((c) => getBucket(c.key).some((sk) => sk.toLowerCase() === low));
  };

  const handleAddSkill = (e) => {
    e.preventDefault();
    setDupWarning('');
    const cleaned = newSkillText.trim();
    if (!cleaned) return;
    if (existsAnywhere(cleaned)) {
      setDupWarning(`"${cleaned}" already exists in your skills list (duplicate prevented).`);
      return;
    }
    setBucket(newSkillCat, [...getBucket(newSkillCat), cleaned]);
    setNewSkillText('');
  };

  const handleMoveSkill = (fromCat, idx, toCat) => {
    if (fromCat === toCat) return;
    setDupWarning('');
    const sourceList = getBucket(fromCat);
    const skillName = sourceList[idx];
    const targetList = getBucket(toCat);
    if (targetList.some((s) => s.toLowerCase() === skillName.toLowerCase())) {
      setDupWarning(`"${skillName}" is already in the target category.`);
      return;
    }
    setBucket(
      fromCat,
      sourceList.filter((_, i) => i !== idx)
    );
    setBucket(toCat, [...targetList, skillName]);
  };

  const handleCommitInlineEdit = () => {
    if (!editingSkill) return;
    const trimmed = editingSkill.text.trim();
    if (!trimmed) {
      setEditingSkill(null);
      return;
    }
    const list = getBucket(editingSkill.catKey);
    const oldName = list[editingSkill.idx];
    if (trimmed.toLowerCase() !== oldName.toLowerCase() && existsAnywhere(trimmed)) {
      setDupWarning(`"${trimmed}" already exists in your skills list.`);
      return;
    }
    const nextList = list.map((s, i) => (i === editingSkill.idx ? trimmed : s));
    setBucket(editingSkill.catKey, nextList);
    if (profMap[oldName] && oldName !== trimmed) {
      const nextProf = { ...profMap, [trimmed]: profMap[oldName] };
      delete nextProf[oldName];
      setProfMap(nextProf);
    }
    setEditingSkill(null);
  };

  const handleRemoveSkill = (catKey, idx) => {
    const list = getBucket(catKey);
    const removed = list[idx];
    setBucket(
      catKey,
      list.filter((_, i) => i !== idx)
    );
    if (profMap[removed]) {
      const nextProf = { ...profMap };
      delete nextProf[removed];
      setProfMap(nextProf);
    }
  };

  const handleSetProficiency = (skillName, level) => {
    setProfMap((prev) => {
      const next = { ...prev };
      if (!level) {
        delete next[skillName];
      } else {
        next[skillName] = level;
      }
      return next;
    });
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
        <span className="text-xs font-semibold text-[#EA580C]">Screen 6 • Skills Review</span>
      </div>

      <div>
        <h2 className="text-xl sm:text-2xl font-bold text-[#111827]">Skills Review</h2>
        <p className="text-xs sm:text-sm text-[#4B5563] mt-0.5">
          Move skills across categories, prevent duplicates, and optionally set Beginner / Intermediate / Advanced levels.
        </p>
      </div>

      <OriginalSourceViewer
        sourceText={tech.source_text}
        sourcePage={tech.source_page}
        sourceSection={tech.source_section}
        currentValue={{
          technical: SKILL_CATEGORIES.filter((c) => c.key !== 'soft_skills').flatMap((c) => getBucket(c.key)),
          soft,
        }}
        initialValue={{
          technical: SKILL_CATEGORIES.filter((c) => c.key !== 'soft_skills').flatMap(
            (c) => initialTechnicalSkills?.[c.key] || []
          ),
          soft: initialSoftSkills || [],
        }}
        rawStatus={tech.verification_status}
        confidence={tech.confidence}
        pagesMap={pagesMap}
      />

      {/* Add Skill Form */}
      <form
        onSubmit={handleAddSkill}
        className="p-4 rounded-2xl bg-[#F8F9FA] border border-neutral-200 flex flex-col sm:flex-row gap-2.5"
      >
        <input
          type="text"
          value={newSkillText}
          onChange={(e) => {
            setNewSkillText(e.target.value);
            if (dupWarning) setDupWarning('');
          }}
          placeholder="Add a skill (e.g. TypeScript, Kubernetes, Conflict Resolution)..."
          className="flex-1 min-w-0 bg-white border border-neutral-300 rounded-xl px-3.5 py-2.5 text-sm text-[#111827] outline-none focus:border-[#F97316]"
        />
        <select
          value={newSkillCat}
          onChange={(e) => setNewSkillCat(e.target.value)}
          className="bg-white border border-neutral-300 rounded-xl px-3 py-2.5 text-xs font-semibold text-[#111827]"
        >
          {SKILL_CATEGORIES.map((c) => (
            <option key={c.key} value={c.key}>
              {c.label}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="px-5 py-2.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add Skill</span>
        </button>
      </form>

      {dupWarning && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>{dupWarning}</span>
        </div>
      )}

      {/* 9 Skill Categories */}
      <div className="space-y-3.5">
        {SKILL_CATEGORIES.map((cat) => {
          const list = getBucket(cat.key);
          return (
            <div key={cat.key} className="p-4 rounded-2xl bg-[#F8F9FA] border border-neutral-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#111827]">{cat.label}</h3>
                <span className="text-xs font-mono text-[#6B7280]">{list.length}</span>
              </div>

              {list.length === 0 ? (
                <p className="text-xs text-[#6B7280]">No skills in this category.</p>
              ) : (
                <div className="space-y-2">
                  {list.map((skill, idx) => {
                    const isEd = editingSkill && editingSkill.catKey === cat.key && editingSkill.idx === idx;
                    return (
                      <div
                        key={`${skill}-${idx}`}
                        className="p-2.5 rounded-xl bg-white border border-neutral-200 flex flex-wrap items-center justify-between gap-2"
                      >
                        {isEd ? (
                          <div className="flex items-center gap-1.5 flex-1 min-w-0">
                            <input
                              type="text"
                              value={editingSkill.text}
                              onChange={(e) =>
                                setEditingSkill((prev) => ({ ...prev, text: e.target.value }))
                              }
                              className="flex-1 min-w-0 bg-[#F8F9FA] border border-neutral-300 rounded-lg px-2.5 py-1 text-xs text-[#111827]"
                            />
                            <button
                              type="button"
                              onClick={handleCommitInlineEdit}
                              className="px-2.5 py-1 rounded-lg bg-[#F97316] text-white text-xs font-semibold cursor-pointer"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingSkill(null)}
                              className="px-2 py-1 rounded-lg bg-neutral-100 text-xs text-[#374151] cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs sm:text-sm font-semibold text-[#111827]">
                            {skill}
                          </span>
                        )}

                        <div className="flex flex-wrap items-center gap-1.5">
                          {/* Optional Proficiency Level */}
                          <select
                            value={profMap[skill] || ''}
                            onChange={(e) => handleSetProficiency(skill, e.target.value)}
                            className="bg-[#F8F9FA] border border-neutral-300 rounded-lg px-2 py-1 text-[11px] text-[#374151]"
                            aria-label={`Optional proficiency for ${skill}`}
                          >
                            {PROFICIENCY_LEVELS.map((lvl) => (
                              <option key={lvl || 'none'} value={lvl}>
                                {lvl ? `Level: ${lvl}` : 'Level: Optional'}
                              </option>
                            ))}
                          </select>

                          {/* Move Category */}
                          <select
                            value={cat.key}
                            onChange={(e) => handleMoveSkill(cat.key, idx, e.target.value)}
                            className="bg-[#F8F9FA] border border-neutral-300 rounded-lg px-2 py-1 text-[11px] text-[#374151]"
                            aria-label={`Move ${skill} to category`}
                          >
                            {SKILL_CATEGORIES.map((target) => (
                              <option key={target.key} value={target.key}>
                                {target.key === cat.key ? `In: ${target.label}` : `Move → ${target.label}`}
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            onClick={() => setEditingSkill({ catKey: cat.key, idx, text: skill })}
                            className="p-1.5 rounded-lg bg-[#F8F9FA] border border-neutral-200 text-[#4B5563] hover:text-[#EA580C] cursor-pointer"
                            title="Edit skill"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveSkill(cat.key, idx)}
                            className="p-1.5 rounded-lg bg-[#F8F9FA] border border-neutral-200 text-[#6B7280] hover:text-red-600 cursor-pointer"
                            title="Remove skill"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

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
          onClick={() => onSaveSkills(tech, soft, profMap, 'reviewed')}
          className="px-6 py-3 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
          <span>Confirm Skills Reviewed</span>
        </button>
      </div>
    </div>
  );
}

/* ── SCREEN 7: CERTIFICATIONS, ACHIEVEMENTS & ADDITIONAL INFORMATION ────── */

const ADDITIONAL_CATEGORIES = [
  { key: 'achievements', label: 'Achievements' },
  { key: 'awards', label: 'Awards' },
  { key: 'publications', label: 'Publications' },
  { key: 'research', label: 'Research' },
  { key: 'volunteer_experience', label: 'Volunteer Experience' },
  { key: 'languages', label: 'Languages' },
  { key: 'hobbies', label: 'Hobbies' },
  { key: 'positions_of_responsibility', label: 'Positions of Responsibility' },
  { key: 'professional_memberships', label: 'Professional Memberships' },
  { key: 'references', label: 'References' },
  { key: 'other_information', label: 'Other Information' },
];

export function CertificationsAndAdditionalScreen({
  certifications = [],
  additionalInfo = {},
  customSections = [],
  initialCertifications = [],
  initialCustomSections = [],
  defaultFocus = 'certifications',
  pagesMap = {},
  saving = false,
  onSaveExtras,
  onBack,
}) {
  const [certs, setCerts] = useState(() => certifications.map((c) => ({ ...c })));
  const [editingCertId, setEditingCertId] = useState(null);
  const [certDraft, setCertDraft] = useState(null);
  const [confirmDeleteCertId, setConfirmDeleteCertId] = useState(null);

  const [addInfo, setAddInfo] = useState(() => ({
    achievements: [...(additionalInfo.achievements || [])],
    awards: [...(additionalInfo.awards || [])],
    publications: [...(additionalInfo.publications || [])],
    research: [...(additionalInfo.research || [])],
    volunteer_experience: [...(additionalInfo.volunteer_experience || [])],
    languages: [...(additionalInfo.languages || [])],
    hobbies: [...(additionalInfo.hobbies || [])],
    positions_of_responsibility: [...(additionalInfo.positions_of_responsibility || [])],
    professional_memberships: [...(additionalInfo.professional_memberships || [])],
    references: [...(additionalInfo.references || [])],
    other_information: [...(additionalInfo.other_information || [])],
    source_page: additionalInfo.source_page || 1,
    source_text: additionalInfo.source_text || '',
    confidence: additionalInfo.confidence || 0,
    verification_status: additionalInfo.verification_status || 'needs_review',
  }));
  const [newAddInputs, setNewAddInputs] = useState({});

  const [customs, setCustoms] = useState(() => customSections.map((cs) => ({ ...cs })));
  const [newCustomTitle, setNewCustomTitle] = useState('');
  const [newCustomItem, setNewCustomItem] = useState({});
  const [confirmDeleteCustomId, setConfirmDeleteCustomId] = useState(null);

  const addCertification = () => {
    const fresh = {
      id: uid(),
      certification_name: '',
      issuing_organization: '',
      issue_date: '',
      expiry_date: '',
      credential_id: '',
      credential_url: '',
      source_page: 1,
      source_text: '',
      source_section: 'Certifications',
      confidence: 100,
      verification_status: 'verified',
    };
    setCerts((prev) => [...prev, fresh]);
    setEditingCertId(fresh.id);
    setCertDraft({ ...fresh });
  };

  const saveCertEdit = () => {
    if (!certDraft) return;
    const cleaned = {
      ...certDraft,
      certification_name: certDraft.certification_name?.trim() || null,
      issuing_organization: certDraft.issuing_organization?.trim() || null,
      issue_date: certDraft.issue_date?.trim() || null,
      expiry_date: certDraft.expiry_date?.trim() || null,
      credential_id: certDraft.credential_id?.trim() || null,
      credential_url: certDraft.credential_url?.trim() || null,
    };
    const next = certs.map((c) => (c.id === cleaned.id ? cleaned : c));
    setCerts(next);
    setEditingCertId(null);
    setCertDraft(null);
    onSaveExtras(next, addInfo, customs, { certifications: 'updated' });
  };

  const removeCert = (id) => {
    const next = certs.filter((c) => c.id !== id);
    setCerts(next);
    setConfirmDeleteCertId(null);
    onSaveExtras(next, addInfo, customs, { certifications: 'updated' });
  };

  const addAdditionalItem = (catKey) => {
    const txt = (newAddInputs[catKey] || '').trim();
    if (!txt) return;
    setAddInfo((prev) => ({ ...prev, [catKey]: [...(prev[catKey] || []), txt] }));
    setNewAddInputs((prev) => ({ ...prev, [catKey]: '' }));
  };

  const handleCreateCustomSection = (e) => {
    e.preventDefault();
    const title = newCustomTitle.trim();
    if (!title) return;
    setCustoms((prev) => [
      ...prev,
      {
        id: uid(),
        section_title: title,
        items: [],
        raw_text: '',
        source_page: 1,
        source_text: '',
        confidence: 100,
        verification_status: 'verified',
      },
    ]);
    setNewCustomTitle('');
  };

  const addCustomEntryItem = (csId) => {
    const txt = (newCustomItem[csId] || '').trim();
    if (!txt) return;
    setCustoms((prev) =>
      prev.map((cs) => (cs.id === csId ? { ...cs, items: [...(cs.items || []), txt] } : cs))
    );
    setNewCustomItem((prev) => ({ ...prev, [csId]: '' }));
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F3F4F6] hover:bg-neutral-200 text-xs font-semibold text-[#1F2937] cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Dashboard</span>
        </button>
        <span className="text-xs font-semibold text-[#EA580C]">
          Screen 7 • {defaultFocus === 'achievements' ? 'Achievements & Extras' : 'Certifications & Extras'}
        </span>
      </div>

      {/* Certifications Block */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold text-[#111827]">Certifications</h2>
            <p className="text-xs text-[#4B5563]">Verify issuing organizations, dates, credential IDs, and URLs.</p>
          </div>
          <button
            type="button"
            onClick={addCertification}
            className="px-3.5 py-2 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Certification</span>
          </button>
        </div>

        {certs.length === 0 ? (
          <p className="text-xs text-[#6B7280] p-4 rounded-xl bg-[#F8F9FA] border border-dashed border-neutral-300">
            No certifications parsed. Click &ldquo;Add Certification&rdquo; to include one.
          </p>
        ) : (
          <div className="space-y-3">
            {certs.map((cert, idx) => {
              const isEd = editingCertId === cert.id && certDraft;
              const orig = initialCertifications.find((o) => o.id === cert.id);
              return (
                <div key={cert.id || idx} className="p-4 rounded-2xl bg-[#F8F9FA] border border-neutral-200 space-y-2.5">
                  {confirmDeleteCertId === cert.id && (
                    <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 flex items-center justify-between gap-2 text-xs text-red-900">
                      <span>Remove certification?</span>
                      <div className="flex gap-2">
                        <button type="button" onClick={() => setConfirmDeleteCertId(null)} className="px-2 py-1 rounded bg-white border border-neutral-300 cursor-pointer">
                          Cancel
                        </button>
                        <button type="button" onClick={() => removeCert(cert.id)} className="px-2 py-1 rounded bg-red-600 text-white cursor-pointer">
                          Remove
                        </button>
                      </div>
                    </div>
                  )}

                  {isEd ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {[
                          ['certification_name', 'Certification Name'],
                          ['issuing_organization', 'Issuing Organization'],
                          ['issue_date', 'Issue Date'],
                          ['expiry_date', 'Expiry Date'],
                          ['credential_id', 'Credential ID'],
                          ['credential_url', 'Credential URL'],
                        ].map(([k, lbl]) => (
                          <div key={k}>
                            <label className="block text-[11px] font-semibold text-[#4B5563] mb-1">{lbl}</label>
                            <input
                              type="text"
                              value={certDraft[k] || ''}
                              onChange={(e) => setCertDraft((d) => ({ ...d, [k]: e.target.value }))}
                              className="w-full bg-white border border-neutral-300 rounded-xl px-3 py-2 text-xs text-[#111827]"
                            />
                          </div>
                        ))}
                      </div>
                      <div className="flex justify-end gap-2">
                        <button type="button" onClick={() => { setEditingCertId(null); setCertDraft(null); }} className="px-3.5 py-2 rounded-xl bg-white border border-neutral-300 text-xs font-semibold cursor-pointer">
                          Cancel
                        </button>
                        <button type="button" onClick={saveCertEdit} className="px-3.5 py-2 rounded-xl bg-[#F97316] text-white text-xs font-semibold cursor-pointer">
                          Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-[#111827]">{cert.certification_name || 'Certification'}</p>
                        <p className="text-xs text-[#4B5563]">
                          {[cert.issuing_organization, cert.issue_date, cert.expiry_date ? `Exp: ${cert.expiry_date}` : null]
                            .filter(Boolean)
                            .join(' • ')}
                        </p>
                        {cert.credential_id && (
                          <p className="text-[11px] font-mono text-[#6B7280]">ID: {cert.credential_id}</p>
                        )}
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCertId(cert.id);
                            setCertDraft({ ...cert });
                          }}
                          className="px-3 py-1.5 rounded-lg bg-white border border-neutral-300 text-xs font-semibold cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCertId(cert.id)}
                          className="p-1.5 rounded-lg bg-white border border-neutral-300 text-[#6B7280] hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  <OriginalSourceViewer
                    sourceText={cert.source_text}
                    sourcePage={cert.source_page}
                    sourceSection={cert.source_section || 'Certifications'}
                    currentValue={cert}
                    initialValue={orig}
                    rawStatus={cert.verification_status}
                    confidence={cert.confidence}
                    pagesMap={pagesMap}
                    compact
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Achievements & Additional Information Categories */}
      <div className="space-y-3 pt-4 border-t border-neutral-200">
        <div>
          <h2 className="text-xl font-bold text-[#111827]">Achievements &amp; Additional Information</h2>
          <p className="text-xs text-[#4B5563]">
            Review or add entries across Achievements, Awards, Publications, Research, Languages, Hobbies, and more.
          </p>
        </div>

        <OriginalSourceViewer
          sourceText={addInfo.source_text}
          sourcePage={addInfo.source_page}
          sourceSection="Additional Information"
          currentValue={addInfo}
          rawStatus={addInfo.verification_status}
          confidence={addInfo.confidence}
          pagesMap={pagesMap}
          compact
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {ADDITIONAL_CATEGORIES.map((cat) => {
            const list = addInfo[cat.key] || [];
            return (
              <div key={cat.key} className="p-3.5 rounded-2xl bg-[#F8F9FA] border border-neutral-200 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs sm:text-sm font-bold text-[#111827]">{cat.label}</h3>
                  <span className="text-[11px] font-mono text-[#6B7280]">{list.length}</span>
                </div>
                {list.map((entry, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={entry}
                      onChange={(e) => {
                        const next = [...list];
                        next[idx] = e.target.value;
                        setAddInfo((prev) => ({ ...prev, [cat.key]: next }));
                      }}
                      className="flex-1 min-w-0 bg-white border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs text-[#111827]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setAddInfo((prev) => ({
                          ...prev,
                          [cat.key]: list.filter((_, i) => i !== idx),
                        }))
                      }
                      className="p-1.5 rounded-lg bg-white border border-neutral-300 text-[#6B7280] hover:text-red-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={newAddInputs[cat.key] || ''}
                    onChange={(e) => setNewAddInputs((prev) => ({ ...prev, [cat.key]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addAdditionalItem(cat.key);
                      }
                    }}
                    placeholder={`Add ${cat.label.toLowerCase()}...`}
                    className="flex-1 min-w-0 bg-white border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs text-[#111827]"
                  />
                  <button
                    type="button"
                    onClick={() => addAdditionalItem(cat.key)}
                    className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-neutral-100 border border-neutral-300 text-xs font-semibold text-[#111827] cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Custom Sections */}
      <div className="space-y-3 pt-4 border-t border-neutral-200">
        <div>
          <h2 className="text-xl font-bold text-[#111827]">Custom Sections</h2>
          <p className="text-xs text-[#4B5563]">
            Create custom sections so information outside standard categories is always preserved cleanly.
          </p>
        </div>

        <form onSubmit={handleCreateCustomSection} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={newCustomTitle}
            onChange={(e) => setNewCustomTitle(e.target.value)}
            placeholder="New custom section title (e.g. Hackathons, Patents, Conferences)..."
            className="flex-1 min-w-0 bg-[#F8F9FA] border border-neutral-300 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-[#111827]"
          />
          <button
            type="submit"
            className="px-4 py-2.5 rounded-xl bg-white hover:bg-neutral-100 border border-neutral-300 text-xs font-semibold text-[#111827] inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
          >
            <FolderPlus className="w-4 h-4 text-[#F97316]" />
            <span>Create Custom Section</span>
          </button>
        </form>

        {customs.map((cs, cIdx) => {
          const origCs = initialCustomSections.find((o) => o.id === cs.id);
          return (
            <div key={cs.id || cIdx} className="p-4 rounded-2xl bg-[#F8F9FA] border border-orange-200 space-y-3">
              {confirmDeleteCustomId === cs.id && (
                <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 flex items-center justify-between gap-2 text-xs text-red-900">
                  <span>Remove custom section &ldquo;{cs.section_title}&rdquo;?</span>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setConfirmDeleteCustomId(null)} className="px-2 py-1 rounded bg-white border border-neutral-300 cursor-pointer">
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCustoms((prev) => prev.filter((x) => x.id !== cs.id));
                        setConfirmDeleteCustomId(null);
                      }}
                      className="px-2 py-1 rounded bg-red-600 text-white cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                <input
                  type="text"
                  value={cs.section_title}
                  onChange={(e) =>
                    setCustoms((prev) =>
                      prev.map((x) => (x.id === cs.id ? { ...x, section_title: e.target.value } : x))
                    )
                  }
                  className="font-bold text-sm text-[#EA580C] bg-white border border-neutral-300 rounded-lg px-2.5 py-1 flex-1 min-w-0"
                />
                <button
                  type="button"
                  onClick={() => setConfirmDeleteCustomId(cs.id)}
                  className="p-1.5 rounded-lg bg-white border border-neutral-300 text-[#6B7280] hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              {(cs.items || []).map((it, i) => (
                <div key={i} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={it}
                    onChange={(e) =>
                      setCustoms((prev) =>
                        prev.map((x) => {
                          if (x.id !== cs.id) return x;
                          const nextItems = [...(x.items || [])];
                          nextItems[i] = e.target.value;
                          return { ...x, items: nextItems };
                        })
                      )
                    }
                    className="flex-1 min-w-0 bg-white border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs text-[#111827]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setCustoms((prev) =>
                        prev.map((x) =>
                          x.id === cs.id ? { ...x, items: x.items.filter((_, idx) => idx !== i) } : x
                        )
                      )
                    }
                    className="p-1.5 rounded-lg bg-white border border-neutral-300 text-[#6B7280] hover:text-red-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}

              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={newCustomItem[cs.id] || ''}
                  onChange={(e) => setNewCustomItem((prev) => ({ ...prev, [cs.id]: e.target.value }))}
                  placeholder="Add entry to this custom section..."
                  className="flex-1 min-w-0 bg-white border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs text-[#111827]"
                />
                <button
                  type="button"
                  onClick={() => addCustomEntryItem(cs.id)}
                  className="px-3 py-1.5 rounded-lg bg-white border border-neutral-300 text-xs font-semibold text-[#111827] cursor-pointer"
                >
                  Add
                </button>
              </div>

              <OriginalSourceViewer
                sourceText={cs.source_text}
                sourcePage={cs.source_page}
                sourceSection={cs.section_title}
                currentValue={cs.items}
                initialValue={origCs?.items}
                rawStatus={cs.verification_status}
                confidence={cs.confidence}
                pagesMap={pagesMap}
                compact
              />
            </div>
          );
        })}
      </div>

      {/* Save & Confirm All */}
      <div className="flex flex-col sm:flex-row justify-between gap-3 pt-3 border-t border-neutral-200">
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
          onClick={() =>
            onSaveExtras(certs, addInfo, customs, {
              certifications: 'reviewed',
              achievements: 'reviewed',
              additional_information: 'reviewed',
            })
          }
          className="px-6 py-3 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
          <span>Confirm Certifications &amp; Additional Info Reviewed</span>
        </button>
      </div>
    </div>
  );
}
