import React, { useState } from 'react';
import {
  ArrowLeft,
  Save,
  Download,
  Sparkles,
  BarChart3,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Palette,
  Eye,
  Edit3,
  Loader2,
  CheckCircle2,
  AlertCircle,
  History,
  X,
  Undo2,
  Redo2,
  RotateCcw,
} from 'lucide-react';
import TipTapField from './TipTapField';
import ResumePreview from './ResumePreview';
import AIAssistantModal from './AIAssistantModal';
import { DEFAULT_SECTION_ORDER, resumeApi } from '../../services/resumeApi';

function extractBulletTexts(htmlStr) {
  if (!htmlStr) return [];
  const matches = [...htmlStr.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)];
  return matches.map((m) => m[1]);
}

function rebuildUlFromBullets(bullets) {
  return `<ul>${bullets.map((inner) => `<li>${inner}</li>`).join('')}</ul>`;
}

function BulletOrderControls({ html, onChange }) {
  const bullets = extractBulletTexts(html);
  if (bullets.length < 2) return null;

  const moveBullet = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= bullets.length) return;
    const next = [...bullets];
    [next[idx], next[target]] = [next[target], next[idx]];
    onChange(rebuildUlFromBullets(next));
  };

  return (
    <div className="p-2.5 rounded-xl bg-[#121212] border border-[#292929] space-y-1.5">
      <span className="text-[10px] font-mono uppercase tracking-wider text-[#A1A1A1] block">
        Reorder Bullet Points ({bullets.length})
      </span>
      <div className="space-y-1">
        {bullets.map((inner, idx) => {
          const preview = inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          return (
            <div key={idx} className="flex items-center justify-between gap-2 text-[11px] text-neutral-300 bg-[#0B0B0B] px-2.5 py-1 rounded-lg border border-[#222222]">
              <span className="truncate">{idx + 1}. {preview || 'Bullet'}</span>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveBullet(idx, -1)}
                  className="p-0.5 text-[#A1A1A1] hover:text-[#E5C34B] disabled:opacity-30 cursor-pointer"
                  title="Move bullet up"
                >
                  <ArrowUp className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  disabled={idx === bullets.length - 1}
                  onClick={() => moveBullet(idx, 1)}
                  className="p-0.5 text-[#A1A1A1] hover:text-[#E5C34B] disabled:opacity-30 cursor-pointer"
                  title="Move bullet down"
                >
                  <ArrowDown className="w-3 h-3" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const SECTION_LABELS = {
  summary: 'Professional Summary',
  experience: 'Work Experience',
  projects: 'Projects',
  technical_skills: 'Technical Skills',
  education: 'Education',
  certifications: 'Certifications',
  achievements: 'Achievements',
};

const uid = () => Math.random().toString(36).slice(2, 10);

export default function ResumeEditorWorkspace({
  resumeRecord,
  onResumeUpdated,
  onBack,
  onOpenAts,
  onOpenExportStudio,
}) {
  const [title, setTitle] = useState(resumeRecord.title || '');
  const [targetRole, setTargetRole] = useState(resumeRecord.target_role || '');
  const [data, setData] = useState(() => ({
    ...resumeRecord.edited_resume,
    section_order: resumeRecord.edited_resume?.section_order?.length
      ? resumeRecord.edited_resume.section_order
      : [...DEFAULT_SECTION_ORDER],
  }));
  const [activeSection, setActiveSection] = useState('personal_info');
  const [mobileView, setMobileView] = useState('edit'); // 'edit' | 'preview'
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [showFormatting, setShowFormatting] = useState(false);
  const [showOriginalModal, setShowOriginalModal] = useState(false);
  const [showVersionsModal, setShowVersionsModal] = useState(false);
  const [versionsList, setVersionsList] = useState(() => resumeRecord.version_history || []);
  const [restoringVersionId, setRestoringVersionId] = useState(null);
  const [undoStack, setUndoStack] = useState([]);
  const [redoStack, setRedoStack] = useState([]);
  const [confirmDelete, setConfirmDelete] = useState(null); // { key, idx, label }
  const [aiModalMeta, setAiModalMeta] = useState(null);

  const mutate = (updater) => {
    setData((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      setUndoStack((stack) => [...stack.slice(-39), prev]);
      setRedoStack([]);
      return next;
    });
    setDirty(true);
    setSaveMessage('');
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prevSnapshot = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [data, ...r]);
    setData(prevSnapshot);
    setDirty(true);
    setSaveMessage('');
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const nextSnapshot = redoStack[0];
    setRedoStack((r) => r.slice(1));
    setUndoStack((s) => [...s, data]);
    setData(nextSnapshot);
    setDirty(true);
    setSaveMessage('');
  };

  const moveListItem = (key, idx, dir) => {
    const arr = [...(data[key] || [])];
    const target = idx + dir;
    if (target < 0 || target >= arr.length) return;
    [arr[idx], arr[target]] = [arr[target], arr[idx]];
    mutate((prev) => ({ ...prev, [key]: arr }));
  };

  const openVersionsDrawer = async () => {
    setShowVersionsModal(true);
    try {
      const list = await resumeApi.listVersions(resumeRecord.id);
      setVersionsList(Array.isArray(list) ? list : []);
    } catch {
      setVersionsList(resumeRecord.version_history || []);
    }
  };

  const handleRestoreVersion = async (versionId) => {
    setRestoringVersionId(versionId);
    setErrorMessage('');
    try {
      const restored = await resumeApi.restoreVersion(resumeRecord.id, versionId);
      setUndoStack((s) => [...s, data]);
      setData({
        ...restored.edited_resume,
        section_order: restored.edited_resume?.section_order?.length
          ? restored.edited_resume.section_order
          : [...DEFAULT_SECTION_ORDER],
      });
      setTitle(restored.title || title);
      setTargetRole(restored.target_role || '');
      setVersionsList(restored.version_history || []);
      setDirty(false);
      setSaveMessage(`Restored snapshot (${restored.version})`);
      if (onResumeUpdated) onResumeUpdated(restored);
      setShowVersionsModal(false);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to restore version.');
    } finally {
      setRestoringVersionId(null);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setErrorMessage('');
    setSaveMessage('');
    try {
      const updated = await resumeApi.updateResume(resumeRecord.id, {
        title: title.trim() || 'Untitled Resume',
        target_role: targetRole.trim(),
        edited_resume: data,
      });
      setDirty(false);
      setSaveMessage('Saved to MongoDB');
      if (onResumeUpdated) onResumeUpdated(updated);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to save changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPdf = async () => {
    setDownloading(true);
    setErrorMessage('');
    try {
      if (dirty) {
        const updated = await resumeApi.updateResume(resumeRecord.id, {
          title: title.trim() || 'Untitled Resume',
          target_role: targetRole.trim(),
          edited_resume: data,
        });
        setDirty(false);
        if (onResumeUpdated) onResumeUpdated(updated);
      }
      await resumeApi.downloadResumePdf(resumeRecord.id, `${title || 'resume'}.pdf`);
    } catch (err) {
      setErrorMessage(err.message || 'PDF download failed.');
    } finally {
      setDownloading(false);
    }
  };

  const moveSectionOrder = (idx, direction) => {
    const order = [...(data.section_order || DEFAULT_SECTION_ORDER)];
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= order.length) return;
    [order[idx], order[targetIdx]] = [order[targetIdx], order[idx]];
    mutate((prev) => ({ ...prev, section_order: order }));
  };

  // Generic list mutators
  const addItem = (key, templateObj) => {
    mutate((prev) => ({
      ...prev,
      [key]: [...(prev[key] || []), { id: uid(), ...templateObj }],
    }));
  };

  const updateItem = (key, idx, field, value) => {
    mutate((prev) => {
      const arr = [...(prev[key] || [])];
      arr[idx] = { ...arr[idx], [field]: value };
      return { ...prev, [key]: arr };
    });
  };

  const removeItem = (key, idx) => {
    mutate((prev) => ({
      ...prev,
      [key]: (prev[key] || []).filter((_, i) => i !== idx),
    }));
    setConfirmDelete(null);
  };

  const requestRemoveItem = (key, idx, label) => {
    setConfirmDelete({ key, idx, label });
  };

  const updateSkillCategory = (catKey, rawStr) => {
    const list = rawStr
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    mutate((prev) => ({
      ...prev,
      technical_skills: {
        ...(prev.technical_skills || {}),
        [catKey]: list,
      },
    }));
  };

  const openAiAssistant = (sectionType, label, originalContent, onAccept, itemId = null, defaultAction = 'improve_writing') => {
    setAiModalMeta({
      sectionType,
      itemId,
      label,
      originalContent,
      targetRole: targetRole || data.personal_info?.headline || '',
      defaultAction,
      onAccept,
    });
  };

  return (
    <div className="space-y-5">
      {/* ── Top Sticky Workspace Bar ── */}
      <div className="bg-[#121212] rounded-2xl border border-[#292929] p-4 sm:p-5 shadow-lg space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="p-2 rounded-xl bg-[#181818] hover:bg-[#222222] border border-[#292929] text-[#A1A1A1] hover:text-white cursor-pointer"
              title="Back to My Resumes"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setDirty(true);
                  }}
                  className="bg-transparent text-base sm:text-lg font-bold text-white border-b border-transparent focus:border-[#E5C34B] outline-none truncate max-w-[240px] sm:max-w-md"
                />
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#181818] border border-[#292929] text-[#E5C34B]">
                  {resumeRecord.version || 'v1.0'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#A1A1A1] mt-0.5">
                <span>Source: {resumeRecord.source_type}</span>
                <span>•</span>
                {dirty ? (
                  <span className="text-amber-300 font-mono">Unsaved changes</span>
                ) : saveMessage ? (
                  <span className="text-emerald-400 font-mono flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> {saveMessage}
                  </span>
                ) : (
                  <span className="font-mono">Synced with MongoDB</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              className="p-2 rounded-xl bg-[#181818] hover:bg-[#222222] border border-[#292929] text-[#A1A1A1] hover:text-white disabled:opacity-35 cursor-pointer"
              title="Undo change"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              className="p-2 rounded-xl bg-[#181818] hover:bg-[#222222] border border-[#292929] text-[#A1A1A1] hover:text-white disabled:opacity-35 cursor-pointer"
              title="Redo change"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={openVersionsDrawer}
              className="px-3 py-2 rounded-xl bg-[#181818] hover:bg-[#222222] border border-[#292929] text-xs font-semibold text-[#A1A1A1] hover:text-white flex items-center gap-1.5 cursor-pointer"
              title="Restore Previous Versions & View AI Modification History"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#E5C34B]" />
              <span className="hidden sm:inline">Versions</span>
            </button>
            {(resumeRecord.original_text || resumeRecord.structured_resume_data) && (
              <button
                type="button"
                onClick={() => setShowOriginalModal(true)}
                className="px-3 py-2 rounded-xl bg-[#181818] hover:bg-[#222222] border border-[#292929] text-xs font-semibold text-[#A1A1A1] hover:text-white flex items-center gap-1.5 cursor-pointer"
              >
                <History className="w-3.5 h-3.5 text-[#E5C34B]" />
                <span className="hidden sm:inline">Original Snapshot</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowFormatting(!showFormatting)}
              className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                showFormatting
                  ? 'bg-[#292315] border-[#E5C34B] text-[#E5C34B]'
                  : 'bg-[#181818] border-[#292929] text-white hover:border-[#E5C34B]/40'
              }`}
            >
              <Palette className="w-3.5 h-3.5 text-[#E5C34B]" />
              <span>Template & Style</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenAts && onOpenAts(resumeRecord.id, dirty)}
              className="px-3 py-2 rounded-xl bg-[#181818] hover:bg-[#222222] border border-[#292929] hover:border-[#E5C34B]/40 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
            >
              <BarChart3 className="w-3.5 h-3.5 text-[#E5C34B]" />
              <span>ATS Diagnostics</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={downloading}
              className="px-3 py-2 rounded-xl bg-[#181818] hover:bg-[#222222] border border-[#292929] hover:border-[#E5C34B]/40 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {downloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5 text-[#E5C34B]" />}
              <span>Quick PDF</span>
            </button>

            {onOpenExportStudio && (
              <button
                type="button"
                onClick={onOpenExportStudio}
                className="px-3 py-2 rounded-xl bg-[#181818] hover:bg-[#222222] border border-orange-500/40 text-xs font-semibold text-orange-400 flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>PDF / DOCX Studio</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#D9B43F] via-[#E5C158] to-[#C49E2D] hover:from-[#F0D77A] hover:to-[#D9B43F] text-black font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Save</span>
            </button>
          </div>
        </div>

        {/* Target Role input + Formatting drawer */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-2 border-t border-[#222222]">
          <div className="flex-1 flex items-center gap-2">
            <span className="text-[10px] font-mono uppercase text-[#A1A1A1] shrink-0">Target Role:</span>
            <input
              type="text"
              value={targetRole}
              onChange={(e) => {
                setTargetRole(e.target.value);
                setDirty(true);
              }}
              placeholder="e.g. Associate AI Engineer, Backend Developer"
              className="flex-1 bg-[#0B0B0B] border border-[#292929] focus:border-[#E5C34B] rounded-lg px-3 py-1.5 text-xs text-white outline-none"
            />
          </div>

          {/* Mobile Editor/Preview Switcher */}
          <div className="flex lg:hidden items-center gap-1 bg-[#0B0B0B] p-1 rounded-xl border border-[#292929] self-start">
            <button
              type="button"
              onClick={() => setMobileView('edit')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                mobileView === 'edit' ? 'bg-[#E5C34B] text-black' : 'text-[#A1A1A1]'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" /> Editor
            </button>
            <button
              type="button"
              onClick={() => setMobileView('preview')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                mobileView === 'preview' ? 'bg-[#E5C34B] text-black' : 'text-[#A1A1A1]'
              }`}
            >
              <Eye className="w-3.5 h-3.5" /> Live Preview
            </button>
          </div>
        </div>

        {showFormatting && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-[#292929]">
            <div>
              <label className="block text-[10px] font-mono uppercase text-[#A1A1A1] mb-1">Template</label>
              <select
                value={data.formatting?.template_id || 'technical-ats'}
                onChange={(e) =>
                  mutate((prev) => ({
                    ...prev,
                    formatting: { ...(prev.formatting || {}), template_id: e.target.value },
                  }))
                }
                className="w-full bg-[#0B0B0B] border border-[#292929] rounded-lg px-2.5 py-2 text-xs text-white outline-none"
              >
                <option value="technical-ats">Technical ATS</option>
                <option value="executive-classic">Executive Classic</option>
                <option value="modern-minimal">Modern Minimal</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-mono uppercase text-[#A1A1A1] mb-1">Font Family</label>
              <select
                value={data.formatting?.font_family || 'inter'}
                onChange={(e) =>
                  mutate((prev) => ({
                    ...prev,
                    formatting: { ...(prev.formatting || {}), font_family: e.target.value },
                  }))
                }
                className="w-full bg-[#0B0B0B] border border-[#292929] rounded-lg px-2.5 py-2 text-xs text-white outline-none"
              >
                <option value="inter">Inter (Modern Sans)</option>
                <option value="roboto">Roboto (Clean Sans)</option>
                <option value="georgia">Georgia (Classic Serif)</option>
                <option value="merriweather">Merriweather (Editorial)</option>
                <option value="mono">JetBrains Mono (Tech)</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-mono uppercase text-[#A1A1A1] mb-1">Type Scale</label>
              <select
                value={data.formatting?.font_size || 'standard'}
                onChange={(e) =>
                  mutate((prev) => ({
                    ...prev,
                    formatting: { ...(prev.formatting || {}), font_size: e.target.value },
                  }))
                }
                className="w-full bg-[#0B0B0B] border border-[#292929] rounded-lg px-2.5 py-2 text-xs text-white outline-none"
              >
                <option value="compact">Compact (Fits More)</option>
                <option value="standard">Standard</option>
                <option value="relaxed">Relaxed</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-mono uppercase text-[#A1A1A1] mb-1">Accent Color</label>
              <select
                value={data.formatting?.accent_color || '#B8860B'}
                onChange={(e) =>
                  mutate((prev) => ({
                    ...prev,
                    formatting: { ...(prev.formatting || {}), accent_color: e.target.value },
                  }))
                }
                className="w-full bg-[#0B0B0B] border border-[#292929] rounded-lg px-2.5 py-2 text-xs text-white outline-none"
              >
                <option value="#B8860B">Bimba Gold (#B8860B)</option>
                <option value="#111827">Obsidian Slate (#111827)</option>
                <option value="#1E3A8A">Navy Executive (#1E3A8A)</option>
                <option value="#065F46">Emerald Classic (#065F46)</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {errorMessage && (
        <div className="p-3.5 rounded-xl bg-[#1C1212] border border-red-500/40 text-red-200 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* ── Split Editor (Left) + Live Preview (Right) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Section Navigator + Rich Forms */}
        <div className={`lg:col-span-6 space-y-5 ${mobileView === 'preview' ? 'hidden lg:block' : 'block'}`}>
          {/* Section Navigator & Reordering */}
          <div className="bg-[#121212] rounded-2xl border border-[#292929] p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#E5C34B]">
                Section Selector & Order
              </span>
              <button
                type="button"
                onClick={() => {
                  addItem('custom_sections', { title: 'Custom Section', content_html: '' });
                  setActiveSection('custom_sections');
                }}
                className="text-[11px] font-mono text-[#E5C34B] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" /> Add Custom Section
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 mb-3">
              <button
                type="button"
                onClick={() => setActiveSection('personal_info')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  activeSection === 'personal_info'
                    ? 'bg-[#E5C34B] text-black'
                    : 'bg-[#181818] text-[#A1A1A1] hover:text-white border border-[#292929]'
                }`}
              >
                Personal Info
              </button>
              {(data.section_order || DEFAULT_SECTION_ORDER).map((secKey, idx) => (
                <div
                  key={secKey}
                  className={`inline-flex items-center rounded-lg border transition-colors ${
                    activeSection === secKey
                      ? 'bg-[#292315] border-[#E5C34B] text-[#E5C34B]'
                      : 'bg-[#181818] border-[#292929] text-[#A1A1A1]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveSection(secKey)}
                    className="px-2.5 py-1.5 text-xs font-semibold cursor-pointer hover:text-white"
                  >
                    {SECTION_LABELS[secKey] || secKey}
                  </button>
                  <div className="flex items-center pr-1 border-l border-[#292929]">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveSectionOrder(idx, -1)}
                      className="p-0.5 hover:text-[#E5C34B] disabled:opacity-25 cursor-pointer"
                      title="Move Up"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === (data.section_order || DEFAULT_SECTION_ORDER).length - 1}
                      onClick={() => moveSectionOrder(idx, 1)}
                      className="p-0.5 hover:text-[#E5C34B] disabled:opacity-25 cursor-pointer"
                      title="Move Down"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
              {data.custom_sections?.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveSection('custom_sections')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    activeSection === 'custom_sections'
                      ? 'bg-[#E5C34B] text-black'
                      : 'bg-[#181818] text-[#A1A1A1] border border-[#292929]'
                  }`}
                >
                  Custom ({data.custom_sections.length})
                </button>
              )}
            </div>
          </div>

          {/* Active Section Form Surface */}
          <div className="bg-[#121212] rounded-2xl border border-[#292929] p-5 space-y-4">
            {activeSection === 'personal_info' && (
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-white border-b border-[#292929] pb-2">
                  Personal Information
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    ['full_name', 'Full Name', 'e.g. Bharath Kulal'],
                    ['headline', 'Target Headline', 'e.g. Associate AI & Full-Stack Engineer'],
                    ['email', 'Email Address', 'student@college.edu'],
                    ['phone', 'Phone Number', '+91 98765 43210'],
                    ['location', 'Location', 'Kundapura, Karnataka'],
                    ['linkedin', 'LinkedIn URL', 'https://linkedin.com/in/...'],
                    ['github', 'GitHub URL', 'https://github.com/...'],
                    ['portfolio', 'Portfolio / Website', 'https://...'],
                  ].map(([field, label, placeholder]) => (
                    <div key={field}>
                      <label className="block text-[10px] font-mono uppercase text-[#A1A1A1] mb-1">
                        {label}
                      </label>
                      <input
                        type="text"
                        value={data.personal_info?.[field] || ''}
                        placeholder={placeholder}
                        onChange={(e) =>
                          mutate((prev) => ({
                            ...prev,
                            personal_info: { ...(prev.personal_info || {}), [field]: e.target.value },
                          }))
                        }
                        className="w-full bg-[#0B0B0B] border border-[#292929] focus:border-[#E5C34B] rounded-lg px-3 py-2 text-xs text-white outline-none"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeSection === 'summary' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-[#292929] pb-2">
                  <h3 className="text-sm font-bold text-white">Professional Summary</h3>
                  <button
                    type="button"
                    onClick={() =>
                      openAiAssistant(
                        'summary',
                        'Professional Summary',
                        data.summary_html,
                        (suggested) => mutate((prev) => ({ ...prev, summary_html: suggested })),
                        null,
                        'improve_summary'
                      )
                    }
                    className="px-3 py-1.5 rounded-lg bg-[#292315] border border-[#E5C34B]/40 text-[#E5C34B] text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer hover:bg-[#362E1B]"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Improve with AI</span>
                  </button>
                </div>
                <TipTapField
                  value={data.summary_html}
                  onChange={(html) => mutate((prev) => ({ ...prev, summary_html: html }))}
                  placeholder="Summarize your degree, engineering specialization, and measurable technical strengths..."
                />
              </div>
            )}

            {activeSection === 'experience' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-[#292929] pb-2">
                  <h3 className="text-sm font-bold text-white">Work Experience & Internships</h3>
                  <button
                    type="button"
                    onClick={() =>
                      addItem('experience', {
                        company: '',
                        role: '',
                        location: '',
                        start_date: '',
                        end_date: '',
                        current: false,
                        description_html: '',
                      })
                    }
                    className="px-3 py-1.5 rounded-lg bg-[#E5C34B] text-black font-bold text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Experience
                  </button>
                </div>

                {(!data.experience || data.experience.length === 0) && (
                  <p className="text-xs text-[#A1A1A1] py-4 text-center border border-dashed border-[#292929] rounded-xl">
                    No experience entries yet. Click &ldquo;Add Experience&rdquo; above.
                  </p>
                )}

                {data.experience?.map((exp, idx) => (
                  <div key={exp.id || idx} className="p-4 rounded-xl bg-[#0B0B0B] border border-[#292929] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono text-[#E5C34B]">Experience #{idx + 1}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveListItem('experience', idx, -1)}
                          className="p-1 text-[#A1A1A1] hover:text-[#E5C34B] disabled:opacity-25 cursor-pointer"
                          title="Move entry up"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === (data.experience?.length || 1) - 1}
                          onClick={() => moveListItem('experience', idx, 1)}
                          className="p-1 text-[#A1A1A1] hover:text-[#E5C34B] disabled:opacity-25 cursor-pointer"
                          title="Move entry down"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openAiAssistant(
                              'experience',
                              `Experience: ${exp.role || exp.company || '#' + (idx + 1)}`,
                              exp.description_html,
                              (suggested) => updateItem('experience', idx, 'description_html', suggested),
                              exp.id,
                              'improve_experience'
                            )
                          }
                          className="px-2.5 py-1 rounded-lg bg-[#292315] border border-[#E5C34B]/40 text-[#E5C34B] text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3" /> AI Improve
                        </button>
                        <button
                          type="button"
                          onClick={() => requestRemoveItem('experience', idx, exp.role || exp.company || `Experience #${idx + 1}`)}
                          className="p-1 text-red-400 hover:bg-red-500/10 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        placeholder="Role / Position"
                        value={exp.role}
                        onChange={(e) => updateItem('experience', idx, 'role', e.target.value)}
                        className="bg-[#121212] border border-[#292929] rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-[#E5C34B]"
                      />
                      <input
                        type="text"
                        placeholder="Company / Organization"
                        value={exp.company}
                        onChange={(e) => updateItem('experience', idx, 'company', e.target.value)}
                        className="bg-[#121212] border border-[#292929] rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-[#E5C34B]"
                      />
                      <input
                        type="text"
                        placeholder="Start Date (e.g. May 2025)"
                        value={exp.start_date}
                        onChange={(e) => updateItem('experience', idx, 'start_date', e.target.value)}
                        className="bg-[#121212] border border-[#292929] rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-[#E5C34B]"
                      />
                      <input
                        type="text"
                        placeholder="End Date (e.g. Aug 2025 or Present)"
                        value={exp.end_date}
                        onChange={(e) => updateItem('experience', idx, 'end_date', e.target.value)}
                        className="bg-[#121212] border border-[#292929] rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-[#E5C34B]"
                      />
                    </div>
                    <TipTapField
                      value={exp.description_html}
                      onChange={(html) => updateItem('experience', idx, 'description_html', html)}
                      placeholder="Add bullet points detailing technologies used and measurable results..."
                    />
                    <BulletOrderControls
                      html={exp.description_html}
                      onChange={(html) => updateItem('experience', idx, 'description_html', html)}
                    />
                  </div>
                ))}
              </div>
            )}

            {activeSection === 'projects' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-[#292929] pb-2">
                  <h3 className="text-sm font-bold text-white">Technical Projects</h3>
                  <button
                    type="button"
                    onClick={() =>
                      addItem('projects', {
                        name: '',
                        role: '',
                        tech_stack: [],
                        link: '',
                        start_date: '',
                        end_date: '',
                        description_html: '',
                      })
                    }
                    className="px-3 py-1.5 rounded-lg bg-[#E5C34B] text-black font-bold text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Project
                  </button>
                </div>

                {(!data.projects || data.projects.length === 0) && (
                  <p className="text-xs text-[#A1A1A1] py-4 text-center border border-dashed border-[#292929] rounded-xl">
                    No projects added yet. Click &ldquo;Add Project&rdquo; above.
                  </p>
                )}

                {data.projects?.map((proj, idx) => (
                  <div key={proj.id || idx} className="p-4 rounded-xl bg-[#0B0B0B] border border-[#292929] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono text-[#E5C34B]">Project #{idx + 1}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveListItem('projects', idx, -1)}
                          className="p-1 text-[#A1A1A1] hover:text-[#E5C34B] disabled:opacity-25 cursor-pointer"
                          title="Move project up"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === (data.projects?.length || 1) - 1}
                          onClick={() => moveListItem('projects', idx, 1)}
                          className="p-1 text-[#A1A1A1] hover:text-[#E5C34B] disabled:opacity-25 cursor-pointer"
                          title="Move project down"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openAiAssistant(
                              'projects',
                              `Project: ${proj.name || '#' + (idx + 1)}`,
                              proj.description_html,
                              (suggested) => updateItem('projects', idx, 'description_html', suggested),
                              proj.id,
                              'improve_project'
                            )
                          }
                          className="px-2.5 py-1 rounded-lg bg-[#292315] border border-[#E5C34B]/40 text-[#E5C34B] text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3" /> AI Improve
                        </button>
                        <button
                          type="button"
                          onClick={() => requestRemoveItem('projects', idx, proj.name || `Project #${idx + 1}`)}
                          className="p-1 text-red-400 hover:bg-red-500/10 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        placeholder="Project Name"
                        value={proj.name}
                        onChange={(e) => updateItem('projects', idx, 'name', e.target.value)}
                        className="bg-[#121212] border border-[#292929] rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-[#E5C34B]"
                      />
                      <input
                        type="text"
                        placeholder="Tech Stack (comma-separated: Python, FastAPI, React)"
                        value={(proj.tech_stack || []).join(', ')}
                        onChange={(e) =>
                          updateItem(
                            'projects',
                            idx,
                            'tech_stack',
                            e.target.value
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean)
                          )
                        }
                        className="bg-[#121212] border border-[#292929] rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-[#E5C34B]"
                      />
                      <input
                        type="text"
                        placeholder="Repository / Live Link"
                        value={proj.link}
                        onChange={(e) => updateItem('projects', idx, 'link', e.target.value)}
                        className="bg-[#121212] border border-[#292929] rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-[#E5C34B] sm:col-span-2"
                      />
                    </div>
                    <TipTapField
                      value={proj.description_html}
                      onChange={(html) => updateItem('projects', idx, 'description_html', html)}
                      placeholder="Describe the architecture, problem solved, and technical outcomes..."
                    />
                    <BulletOrderControls
                      html={proj.description_html}
                      onChange={(html) => updateItem('projects', idx, 'description_html', html)}
                    />
                  </div>
                ))}
              </div>
            )}

            {activeSection === 'technical_skills' && (
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-white border-b border-[#292929] pb-2">
                  Technical & Core Skills (Comma-Separated)
                </h3>
                {[
                  ['languages', 'Programming Languages', 'Python, JavaScript, TypeScript, SQL'],
                  ['frameworks', 'Frameworks & Libraries', 'React, FastAPI, PyTorch, Tailwind CSS'],
                  ['tools', 'Tools & Cloud Platforms', 'Git, Docker, Linux, AWS'],
                  ['databases', 'Databases', 'MongoDB, PostgreSQL, Redis'],
                  ['soft_skills', 'Soft Skills', 'Technical Documentation, Team Collaboration'],
                  ['all_skills', 'Additional / General Skills', 'REST APIs, System Design'],
                ].map(([key, label, ph]) => (
                  <div key={key}>
                    <label className="block text-[10px] font-mono uppercase text-[#A1A1A1] mb-1">
                      {label}
                    </label>
                    <input
                      type="text"
                      value={(data.technical_skills?.[key] || []).join(', ')}
                      onChange={(e) => updateSkillCategory(key, e.target.value)}
                      placeholder={ph}
                      className="w-full bg-[#0B0B0B] border border-[#292929] focus:border-[#E5C34B] rounded-lg px-3 py-2 text-xs text-white outline-none"
                    />
                  </div>
                ))}
              </div>
            )}

            {activeSection === 'education' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-[#292929] pb-2">
                  <h3 className="text-sm font-bold text-white">Education</h3>
                  <button
                    type="button"
                    onClick={() =>
                      addItem('education', {
                        institution: '',
                        degree: '',
                        field_of_study: '',
                        start_date: '',
                        end_date: '',
                        gpa: '',
                        description_html: '',
                      })
                    }
                    className="px-3 py-1.5 rounded-lg bg-[#E5C34B] text-black font-bold text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Education
                  </button>
                </div>
                {data.education?.map((edu, idx) => (
                  <div key={edu.id || idx} className="p-4 rounded-xl bg-[#0B0B0B] border border-[#292929] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono text-[#E5C34B]">Education #{idx + 1}</span>
                      <button
                        type="button"
                        onClick={() => requestRemoveItem('education', idx, edu.institution || edu.degree || `Education #${idx + 1}`)}
                        className="p-1 text-red-400 hover:bg-red-500/10 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        placeholder="Institution / College"
                        value={edu.institution}
                        onChange={(e) => updateItem('education', idx, 'institution', e.target.value)}
                        className="bg-[#121212] border border-[#292929] rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-[#E5C34B] sm:col-span-2"
                      />
                      <input
                        type="text"
                        placeholder="Degree (e.g. BCA)"
                        value={edu.degree}
                        onChange={(e) => updateItem('education', idx, 'degree', e.target.value)}
                        className="bg-[#121212] border border-[#292929] rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-[#E5C34B]"
                      />
                      <input
                        type="text"
                        placeholder="Field of Study (e.g. AI & Machine Learning)"
                        value={edu.field_of_study}
                        onChange={(e) => updateItem('education', idx, 'field_of_study', e.target.value)}
                        className="bg-[#121212] border border-[#292929] rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-[#E5C34B]"
                      />
                      <input
                        type="text"
                        placeholder="Start Year"
                        value={edu.start_date}
                        onChange={(e) => updateItem('education', idx, 'start_date', e.target.value)}
                        className="bg-[#121212] border border-[#292929] rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-[#E5C34B]"
                      />
                      <input
                        type="text"
                        placeholder="End Year & GPA (e.g. 2026)"
                        value={edu.end_date}
                        onChange={(e) => updateItem('education', idx, 'end_date', e.target.value)}
                        className="bg-[#121212] border border-[#292929] rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-[#E5C34B]"
                      />
                      <input
                        type="text"
                        placeholder="CGPA / Percentage (e.g. 8.8 / 10)"
                        value={edu.gpa}
                        onChange={(e) => updateItem('education', idx, 'gpa', e.target.value)}
                        className="bg-[#121212] border border-[#292929] rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-[#E5C34B] sm:col-span-2"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {activeSection === 'certifications' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-[#292929] pb-2">
                  <h3 className="text-sm font-bold text-white">Certifications</h3>
                  <button
                    type="button"
                    onClick={() =>
                      addItem('certifications', { name: '', issuer: '', issue_date: '', credential_url: '' })
                    }
                    className="px-3 py-1.5 rounded-lg bg-[#E5C34B] text-black font-bold text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Certification
                  </button>
                </div>
                {data.certifications?.map((cert, idx) => (
                  <div key={cert.id || idx} className="p-3.5 rounded-xl bg-[#0B0B0B] border border-[#292929] grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-center">
                    <input
                      type="text"
                      placeholder="Certification Name"
                      value={cert.name}
                      onChange={(e) => updateItem('certifications', idx, 'name', e.target.value)}
                      className="bg-[#121212] border border-[#292929] rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-[#E5C34B]"
                    />
                    <input
                      type="text"
                      placeholder="Issuer"
                      value={cert.issuer}
                      onChange={(e) => updateItem('certifications', idx, 'issuer', e.target.value)}
                      className="bg-[#121212] border border-[#292929] rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-[#E5C34B]"
                    />
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        placeholder="Year"
                        value={cert.issue_date}
                        onChange={(e) => updateItem('certifications', idx, 'issue_date', e.target.value)}
                        className="flex-1 bg-[#121212] border border-[#292929] rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-[#E5C34B]"
                      />
                      <button
                        type="button"
                        onClick={() => requestRemoveItem('certifications', idx, cert.name || `Certification #${idx + 1}`)}
                        className="p-1.5 text-red-400 hover:bg-red-500/10 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {activeSection === 'achievements' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-[#292929] pb-2">
                  <h3 className="text-sm font-bold text-white">Achievements & Honors</h3>
                  <button
                    type="button"
                    onClick={() =>
                      addItem('achievements', { title: '', issuer: '', date: '', description_html: '' })
                    }
                    className="px-3 py-1.5 rounded-lg bg-[#E5C34B] text-black font-bold text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Achievement
                  </button>
                </div>
                {data.achievements?.map((ach, idx) => (
                  <div key={ach.id || idx} className="p-4 rounded-xl bg-[#0B0B0B] border border-[#292929] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono text-[#E5C34B]">Achievement #{idx + 1}</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            openAiAssistant(
                              'achievements',
                              `Achievement: ${ach.title || '#' + (idx + 1)}`,
                              ach.description_html || ach.title,
                              (suggested) => updateItem('achievements', idx, 'description_html', suggested),
                              ach.id
                            )
                          }
                          className="px-2.5 py-1 rounded-lg bg-[#292315] border border-[#E5C34B]/40 text-[#E5C34B] text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3" /> AI Improve
                        </button>
                        <button
                          type="button"
                          onClick={() => requestRemoveItem('achievements', idx, ach.title || `Achievement #${idx + 1}`)}
                          className="p-1 text-red-400 hover:bg-red-500/10 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        placeholder="Title / Award"
                        value={ach.title}
                        onChange={(e) => updateItem('achievements', idx, 'title', e.target.value)}
                        className="bg-[#121212] border border-[#292929] rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-[#E5C34B]"
                      />
                      <input
                        type="text"
                        placeholder="Issuer / Event"
                        value={ach.issuer}
                        onChange={(e) => updateItem('achievements', idx, 'issuer', e.target.value)}
                        className="bg-[#121212] border border-[#292929] rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-[#E5C34B]"
                      />
                      <input
                        type="text"
                        placeholder="Date / Year"
                        value={ach.date}
                        onChange={(e) => updateItem('achievements', idx, 'date', e.target.value)}
                        className="bg-[#121212] border border-[#292929] rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-[#E5C34B]"
                      />
                    </div>
                    <TipTapField
                      value={ach.description_html}
                      onChange={(html) => updateItem('achievements', idx, 'description_html', html)}
                      minHeightClass="min-h-[85px]"
                    />
                  </div>
                ))}
              </div>
            )}

            {activeSection === 'custom_sections' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#292929] pb-2">
                  <h3 className="text-sm font-bold text-white">Custom &amp; Extended Sections</h3>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {['Career Objective', 'Publications', 'Volunteer Experience', 'Languages'].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => addItem('custom_sections', { title: preset, content_html: '' })}
                        className="px-2.5 py-1 rounded-lg bg-[#181818] border border-[#292929] hover:border-[#E5C34B]/40 text-[11px] text-neutral-300 cursor-pointer"
                      >
                        + {preset}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => addItem('custom_sections', { title: 'Custom Section', content_html: '' })}
                      className="px-3 py-1.5 rounded-lg bg-[#E5C34B] text-black font-bold text-xs flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Section
                    </button>
                  </div>
                </div>
                {data.custom_sections?.map((cs, idx) => (
                  <div key={cs.id || idx} className="p-4 rounded-xl bg-[#0B0B0B] border border-[#292929] space-y-2.5">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        placeholder="Section Heading"
                        value={cs.title}
                        onChange={(e) => updateItem('custom_sections', idx, 'title', e.target.value)}
                        className="flex-1 bg-[#121212] border border-[#292929] rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-[#E5C34B]"
                      />
                      <button
                        type="button"
                        onClick={() => requestRemoveItem('custom_sections', idx, cs.title || 'Custom Section')}
                        className="p-1.5 text-red-400 hover:bg-red-500/10 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <TipTapField
                      value={cs.content_html}
                      onChange={(html) => updateItem('custom_sections', idx, 'content_html', html)}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Sticky Live Preview */}
        <div className={`lg:col-span-6 lg:sticky lg:top-24 ${mobileView === 'edit' ? 'hidden lg:block' : 'block'}`}>
          <div className="flex items-center justify-between mb-2 px-1">
            <span className="text-[11px] font-mono uppercase tracking-wider text-[#E5C34B]">
              Live A4 Document Preview
            </span>
            <span className="text-[10px] font-mono text-[#A1A1A1]">
              Matches PDF Export Formatting
            </span>
          </div>
          <ResumePreview resumeData={data} />
        </div>
      </div>

      {/* ── AI Section Assistant Modal ── */}
      <AIAssistantModal
        isOpen={Boolean(aiModalMeta)}
        onClose={() => setAiModalMeta(null)}
        resumeId={resumeRecord.id}
        sectionMeta={aiModalMeta}
        onAcceptSuggestion={(suggestedHtml) => {
          if (aiModalMeta?.onAccept) aiModalMeta.onAccept(suggestedHtml);
        }}
      />

      {/* ── Entry Delete Confirmation Modal ── */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
          <div className="w-full max-w-md bg-[#121212] border border-red-500/40 rounded-2xl p-5 shadow-2xl space-y-4">
            <h3 className="text-sm font-bold text-white">Confirm Entry Removal</h3>
            <p className="text-xs text-[#A1A1A1] leading-relaxed">
              Remove <strong className="text-white">&ldquo;{confirmDelete.label}&rdquo;</strong> from this edited resume? You can still Undo or restore earlier saved snapshots anytime.
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 rounded-xl bg-[#181818] text-xs font-semibold text-[#A1A1A1] hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => removeItem(confirmDelete.key, confirmDelete.idx)}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold cursor-pointer"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Version History & AI Modification Audit Drawer ── */}
      {showVersionsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-xs">
          <div className="w-full max-w-2xl bg-[#121212] border border-[#292929] rounded-2xl p-6 shadow-2xl max-h-[85vh] overflow-y-auto space-y-5">
            <div className="flex items-center justify-between border-b border-[#292929] pb-3">
              <div>
                <h3 className="text-base font-bold text-white">Version Snapshots &amp; AI History</h3>
                <p className="text-xs text-[#A1A1A1]">
                  Restore any saved edit snapshot cleanly without affecting your original uploaded resume.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowVersionsModal(false)}
                className="p-1.5 rounded-lg bg-[#181818] border border-[#292929] text-[#A1A1A1] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              <h4 className="text-xs font-mono uppercase tracking-wider text-[#E5C34B]">
                Saved Versions ({versionsList.length})
              </h4>
              {versionsList.length === 0 ? (
                <p className="text-xs text-[#666666] p-3 rounded-xl bg-[#0B0B0B] border border-[#292929]">
                  No earlier snapshots yet. Click &ldquo;Save&rdquo; after editing to record automatic restore points.
                </p>
              ) : (
                versionsList.map((v) => (
                  <div
                    key={v.version_id}
                    className="p-3.5 rounded-xl bg-[#0B0B0B] border border-[#292929] flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <p className="text-xs font-bold text-white">
                        {v.version} — {v.title}
                      </p>
                      <p className="text-[11px] text-[#A1A1A1]">
                        {v.note} • {new Date(v.created_at).toLocaleString()}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={restoringVersionId === v.version_id}
                      onClick={() => handleRestoreVersion(v.version_id)}
                      className="px-3 py-1.5 rounded-lg bg-[#292315] hover:bg-[#3A301C] border border-[#E5C34B]/40 text-xs font-semibold text-[#E5C34B] cursor-pointer disabled:opacity-50"
                    >
                      {restoringVersionId === v.version_id ? 'Restoring...' : 'Restore Version'}
                    </button>
                  </div>
                ))
              )}
            </div>

            {resumeRecord.ai_modification_history?.length > 0 && (
              <div className="space-y-2.5 pt-2 border-t border-[#292929]">
                <h4 className="text-xs font-mono uppercase tracking-wider text-[#E5C34B]">
                  Recent AI Modification Decisions ({resumeRecord.ai_modification_history.length})
                </h4>
                <div className="space-y-2">
                  {resumeRecord.ai_modification_history.slice(0, 8).map((rec) => (
                    <div key={rec.modification_id} className="p-3 rounded-xl bg-[#0B0B0B] border border-[#292929] text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-white capitalize">
                          {rec.section_type} ({rec.action_type.replace(/_/g, ' ')})
                        </span>
                        <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-[#181818] border border-[#292929] text-[#E5C34B]">
                          {rec.approval_status.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#A1A1A1]">
                        Source: {rec.modification_source} • {new Date(rec.timestamp).toLocaleString()}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Original Snapshot Modal (Preserved Data Proof) ── */}
      {showOriginalModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-xs">
          <div className="w-full max-w-2xl bg-[#121212] border border-[#292929] rounded-2xl p-6 shadow-2xl max-h-[85vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b border-[#292929] pb-3">
              <div>
                <h3 className="text-base font-bold text-white">Preserved Original Resume Record</h3>
                <p className="text-xs text-[#A1A1A1]">
                  Read-only archive of your original upload/creation (never overwritten by editor updates).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowOriginalModal(false)}
                className="p-1.5 rounded-lg bg-[#181818] border border-[#292929] text-[#A1A1A1] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {resumeRecord.original_resume?.filename && (
              <div className="p-3 rounded-xl bg-[#0B0B0B] border border-[#292929] text-xs text-[#A1A1A1]">
                Original File: <strong className="text-white">{resumeRecord.original_resume.filename}</strong> (
                {resumeRecord.original_resume.file_size_bytes} bytes)
              </div>
            )}
            {resumeRecord.original_text ? (
              <div className="p-4 rounded-xl bg-[#080808] border border-[#292929]">
                <span className="text-[10px] font-mono uppercase text-[#E5C34B]">original_text</span>
                <pre className="text-xs text-neutral-300 whitespace-pre-wrap font-mono mt-2">
                  {resumeRecord.original_text}
                </pre>
              </div>
            ) : (
              <p className="text-xs text-[#A1A1A1]">
                Created from scratch — initial structured snapshot preserved in MongoDB.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
