import React, { useEffect, useMemo, useState } from 'react';
import {
  Sparkles,
  FileText,
  Loader2,
  AlertCircle,
  Check,
  RotateCcw,
  ArrowRight,
  BarChart3,
  ShieldAlert,
  RefreshCw,
} from 'lucide-react';
import { resumeApi } from '../services/resumeApi';

export default function AIAssistantPage({ onNavigate }) {
  const [resumes, setResumes] = useState([]);
  const [loadingResumes, setLoadingResumes] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [selectedResumeId, setSelectedResumeId] = useState('');
  const [selectedTargetKey, setSelectedTargetKey] = useState('summary');
  const [instruction, setInstruction] = useState(
    'Strengthen action verbs and ATS clarity while keeping every factual detail accurate.'
  );

  const [generating, setGenerating] = useState(false);
  const [savingAccept, setSavingAccept] = useState(false);
  const [assistError, setAssistError] = useState('');
  const [assistResult, setAssistResult] = useState(null);
  const [savedNotice, setSavedNotice] = useState('');

  const fetchUserResumes = async () => {
    setLoadingResumes(true);
    setLoadError('');
    try {
      const list = await resumeApi.listResumes();
      const items = Array.isArray(list) ? list : [];
      setResumes(items);
      if (items.length > 0 && !selectedResumeId) {
        const def = items.find((r) => r.is_default) || items[0];
        setSelectedResumeId(def.id);
      }
    } catch (err) {
      setLoadError(err.message || 'Unable to load your resumes from the server.');
    } finally {
      setLoadingResumes(false);
    }
  };

  useEffect(() => {
    fetchUserResumes();
  }, []);

  const activeResume = useMemo(
    () => resumes.find((r) => r.id === selectedResumeId) || null,
    [resumes, selectedResumeId]
  );

  // Build real editable targets strictly from the selected MongoDB resume
  const sectionOptions = useMemo(() => {
    if (!activeResume?.edited_resume) return [];
    const ed = activeResume.edited_resume;
    const opts = [
      {
        key: 'summary',
        sectionType: 'summary',
        itemId: null,
        label: 'Professional Summary',
        content: ed.summary_html || '',
      },
    ];

    (ed.experience || []).forEach((exp, idx) => {
      opts.push({
        key: `experience:${exp.id || idx}`,
        sectionType: 'experience',
        itemId: exp.id || null,
        index: idx,
        label: `Experience: ${exp.role || exp.company || `#${idx + 1}`}`,
        content: exp.description_html || '',
      });
    });

    (ed.projects || []).forEach((proj, idx) => {
      opts.push({
        key: `projects:${proj.id || idx}`,
        sectionType: 'projects',
        itemId: proj.id || null,
        index: idx,
        label: `Project: ${proj.name || `#${idx + 1}`}`,
        content: proj.description_html || '',
      });
    });

    (ed.achievements || []).forEach((ach, idx) => {
      opts.push({
        key: `achievements:${ach.id || idx}`,
        sectionType: 'achievements',
        itemId: ach.id || null,
        index: idx,
        label: `Achievement: ${ach.title || `#${idx + 1}`}`,
        content: ach.description_html || ach.title || '',
      });
    });

    return opts;
  }, [activeResume]);

  const activeSection = useMemo(
    () => sectionOptions.find((o) => o.key === selectedTargetKey) || sectionOptions[0] || null,
    [sectionOptions, selectedTargetKey]
  );

  const handleRequestImprovement = async (e) => {
    e.preventDefault();
    if (!activeResume || !activeSection) return;
    if (!activeSection.content || activeSection.content.trim().length < 5) {
      setAssistError('This section has fewer than 5 characters. Add draft content in the Resume Editor first.');
      return;
    }

    setGenerating(true);
    setAssistError('');
    setSavedNotice('');
    setAssistResult(null);

    try {
      const response = await resumeApi.aiAssistSection(activeResume.id, {
        section_type: activeSection.sectionType,
        item_id: activeSection.itemId,
        content: activeSection.content,
        instruction: instruction.trim(),
        target_role: activeResume.target_role || activeResume.edited_resume?.personal_info?.headline || null,
      });
      setAssistResult(response);
    } catch (err) {
      setAssistError(err.message || 'AI Assistant could not generate a suggestion.');
    } finally {
      setGenerating(false);
    }
  };

  const handleAcceptAndSave = async () => {
    if (!activeResume || !activeSection || !assistResult?.suggested_content) return;
    setSavingAccept(true);
    setAssistError('');
    try {
      const nextEdited = JSON.parse(JSON.stringify(activeResume.edited_resume));
      if (activeSection.sectionType === 'summary') {
        nextEdited.summary_html = assistResult.suggested_content;
      } else if (activeSection.sectionType === 'experience') {
        nextEdited.experience[activeSection.index].description_html = assistResult.suggested_content;
      } else if (activeSection.sectionType === 'projects') {
        nextEdited.projects[activeSection.index].description_html = assistResult.suggested_content;
      } else if (activeSection.sectionType === 'achievements') {
        nextEdited.achievements[activeSection.index].description_html = assistResult.suggested_content;
      }

      const updated = await resumeApi.updateResume(activeResume.id, {
        edited_resume: nextEdited,
      });
      setResumes((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setAssistResult(null);
      setSavedNotice(`Applied suggestion to "${activeSection.label}" and saved ${updated.version} to MongoDB.`);
    } catch (err) {
      setAssistError(err.message || 'Failed to save accepted suggestion.');
    } finally {
      setSavingAccept(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="relative rounded-2xl bg-gradient-to-r from-[#121212] via-[#161616] to-[#121212] border border-[#292929] p-6 sm:p-8 overflow-hidden shadow-xl">
        <div className="absolute top-0 right-0 w-72 h-full bg-[#D6B46A]/8 blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#181818] border border-[#D6B46A]/35 text-[#D6B46A] text-[11px] font-mono font-semibold tracking-wider uppercase mb-3">
              <Sparkles className="w-3.5 h-3.5 text-[#D6B46A]" />
              <span>AI RESUME ASSISTANT</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              AI Optimization Studio
            </h1>
            <p className="text-xs sm:text-sm text-[#A1A1A1] mt-1.5 max-w-2xl leading-relaxed">
              Refine your actual MongoDB resume sections via the Gemini → Groq → OpenRouter AI Gateway with side-by-side before/after verification.
            </p>
          </div>
          <button
            type="button"
            onClick={fetchUserResumes}
            className="p-2.5 rounded-xl bg-[#181818] border border-[#292929] text-[#A1A1A1] hover:text-white self-start sm:self-auto cursor-pointer"
            title="Refresh saved resumes"
          >
            <RefreshCw className={`w-4 h-4 ${loadingResumes ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* States: Loading / Error / Empty / Active */}
      {loadingResumes ? (
        <div className="bg-[#121212] rounded-2xl border border-[#292929] p-12 text-center space-y-3">
          <Loader2 className="w-7 h-7 animate-spin text-[#D6B46A] mx-auto" />
          <p className="text-xs font-mono text-[#A1A1A1]">Loading your resumes...</p>
        </div>
      ) : loadError ? (
        <div className="bg-[#1C1212] rounded-2xl border border-red-500/40 p-6 text-center space-y-3">
          <AlertCircle className="w-7 h-7 text-red-400 mx-auto" />
          <p className="text-sm font-semibold text-white">{loadError}</p>
          <button
            type="button"
            onClick={fetchUserResumes}
            className="px-4 py-2 rounded-xl bg-[#2A1818] border border-red-500/30 text-xs font-semibold text-white cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : resumes.length === 0 ? (
        <div className="bg-[#121212] rounded-2xl border border-[#292929] p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#181818] border border-[#D6B46A]/35 text-[#D6B46A] flex items-center justify-center mx-auto">
            <FileText className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">Create or Upload a Resume First</h2>
            <p className="text-xs text-[#A1A1A1] mt-1 max-w-md mx-auto">
              The AI Assistant optimizes sections directly from your saved resumes without inventing mock content.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate && onNavigate('/resume')}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#D9B43F] to-[#C49E2D] text-black font-bold text-xs uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer"
          >
            <span>Go to Resume Builder</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Selector & Instruction Card */}
          <form onSubmit={handleRequestImprovement} className="bg-[#121212] rounded-2xl border border-[#292929] p-5 sm:p-6 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-[10px] font-mono uppercase tracking-wider text-[#A1A1A1] mb-1.5">
                  Select Resume
                </label>
                <select
                  value={selectedResumeId}
                  onChange={(e) => {
                    setSelectedResumeId(e.target.value);
                    setSelectedTargetKey('summary');
                    setAssistResult(null);
                    setAssistError('');
                  }}
                  className="w-full bg-[#0B0B0B] border border-[#292929] focus:border-[#D6B46A] rounded-xl px-3.5 py-2.5 text-xs text-white outline-none"
                >
                  {resumes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title} ({r.version || 'v1.0'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase tracking-wider text-[#A1A1A1] mb-1.5">
                  Target Section
                </label>
                <select
                  value={activeSection?.key || 'summary'}
                  onChange={(e) => {
                    setSelectedTargetKey(e.target.value);
                    setAssistResult(null);
                    setAssistError('');
                  }}
                  className="w-full bg-[#0B0B0B] border border-[#292929] focus:border-[#D6B46A] rounded-xl px-3.5 py-2.5 text-xs text-white outline-none"
                >
                  {sectionOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase tracking-wider text-[#A1A1A1] mb-1.5">
                Optimization Instruction
              </label>
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  value={instruction}
                  onChange={(e) => setInstruction(e.target.value)}
                  className="flex-1 bg-[#0B0B0B] border border-[#292929] focus:border-[#D6B46A] rounded-xl px-3.5 py-2.5 text-xs text-white outline-none"
                />
                <button
                  type="submit"
                  disabled={generating}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#D9B43F] via-[#E5C158] to-[#C49E2D] text-black font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shrink-0"
                >
                  {generating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Optimizing...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>Analyze & Suggest</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>

          {savedNotice && (
            <div className="p-4 rounded-xl bg-[#131C14] border border-emerald-500/40 text-emerald-300 text-xs flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{savedNotice}</span>
            </div>
          )}

          {assistError && (
            <div className="p-4 rounded-xl bg-[#1C1212] border border-red-500/40 text-red-200 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{assistError}</span>
            </div>
          )}

          {/* Before / After Comparison */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-[#121212] rounded-2xl border border-[#292929] p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-[#292929] pb-2.5">
                <span className="text-[11px] font-mono uppercase tracking-wider text-[#A1A1A1]">
                  Current Section Content
                </span>
                <span className="text-[11px] font-mono text-[#D6B46A]">
                  {activeSection?.label}
                </span>
              </div>
              {activeSection?.content?.trim() ? (
                <div
                  className="text-xs text-neutral-200 leading-relaxed prose prose-invert prose-sm max-w-none [&_ul]:list-disc [&_ul]:pl-4"
                  dangerouslySetInnerHTML={{ __html: activeSection.content }}
                />
              ) : (
                <p className="text-xs text-[#666666] italic py-4">
                  This section is currently empty. Add content in the Resume Editor first.
                </p>
              )}
            </div>

            <div className="bg-[#121212] rounded-2xl border border-[#D6B46A]/40 p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-[#292929] pb-2.5">
                <span className="text-[11px] font-mono uppercase tracking-wider text-[#D6B46A]">
                  AI Suggested Improvement
                </span>
                {assistResult?.provider_used && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#181818] border border-[#292929] text-[#D6B46A]">
                    {assistResult.provider_used}
                  </span>
                )}
              </div>

              {assistResult ? (
                <div className="space-y-4">
                  <div
                    className="text-xs text-white leading-relaxed prose prose-invert prose-sm max-w-none [&_ul]:list-disc [&_ul]:pl-4"
                    dangerouslySetInnerHTML={{ __html: assistResult.suggested_content }}
                  />
                  <div className="p-3 rounded-xl bg-[#0B0B0B] border border-[#292929] text-xs space-y-1">
                    <p className="text-[#D6B46A] font-semibold">Why this helps:</p>
                    <p className="text-[#A1A1A1]">{assistResult.rationale}</p>
                    <p className="text-[11px] font-mono text-amber-300/80 flex items-center gap-1.5 pt-1">
                      <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                      <span>{assistResult.preserved_facts_notice}</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-end gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setAssistResult(null)}
                      className="px-4 py-2 rounded-xl bg-[#181818] border border-[#292929] text-xs font-semibold text-[#A1A1A1] hover:text-white flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Discard</span>
                    </button>
                    <button
                      type="button"
                      disabled={savingAccept}
                      onClick={handleAcceptAndSave}
                      className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#D9B43F] to-[#C49E2D] text-black font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {savingAccept ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      <span>Accept &amp; Save to Resume</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="py-6 text-xs text-[#666666] space-y-3">
                  <p>
                    Select a section and click <strong className="text-[#D6B46A]">Analyze &amp; Suggest</strong> to compare an AI-refined version against your original text.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate && onNavigate('/resume')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D6B46A] hover:underline cursor-pointer"
                  >
                    <BarChart3 className="w-3.5 h-3.5" />
                    <span>Or open Resume Builder &amp; ATS Diagnostics</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
