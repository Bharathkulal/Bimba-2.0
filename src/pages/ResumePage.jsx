import React, { Suspense, lazy, useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FileText,
  Plus,
  UploadCloud,
  Download,
  Edit3,
  Copy,
  Trash2,
  CheckCircle2,
  Sparkles,
  BarChart3,
  Layers,
  X,
  Check,
  Loader2,
  AlertCircle,
  RefreshCw,
  FileCheck,
  Eye,
} from 'lucide-react';
import { createEmptyResumeData, resumeApi } from '../services/resumeApi';
import ResumePreview from '../components/resume/ResumePreview';

const ResumeUploadFlow = lazy(() => import('../components/resume/ResumeUploadFlow'));
const Phase2VerificationFlow = lazy(() => import('../components/resume/Phase2VerificationFlow'));
const ResumeEditorWorkspace = lazy(() => import('../components/resume/ResumeEditorWorkspace'));
const ATSDiagnosticsPanel = lazy(() => import('../components/resume/ATSDiagnosticsPanel'));
const DocumentGeneratorStudio = lazy(() => import('../components/resume/DocumentGeneratorStudio'));

const TEMPLATES = [
  {
    id: 'technical-ats',
    name: 'Technical ATS Standard',
    type: 'Single-Column Parser Standard',
    bestFor: 'AI, Machine Learning, Software & Backend Roles',
  },
  {
    id: 'executive-classic',
    name: 'Executive Classic Serif',
    type: 'Traditional Chronological Layout',
    bestFor: 'Campus Placements, Consulting & Core Engineering',
  },
  {
    id: 'modern-minimal',
    name: 'Modern Minimal',
    type: 'Left-Aligned Typographic Hierarchy',
    bestFor: 'Full-Stack Web, Product & Cloud Engineering',
  },
];

export default function ResumePage({ user }) {
  // Navigation modes inside Resume suite: 'list' | 'upload' | 'editor' | 'ats'
  const [viewMode, setViewMode] = useState('list');
  const [resumes, setResumes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');

  // Active selected resume for Editor / ATS / Preview
  const [activeResume, setActiveResume] = useState(null);
  const [previewResume, setPreviewResume] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [busyId, setBusyId] = useState(null);

  // Create-from-scratch Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newTargetRole, setNewTargetRole] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState('technical-ats');
  const [creating, setCreating] = useState(false);

  const loadResumes = async () => {
    setLoading(true);
    setError('');
    try {
      const list = await resumeApi.listResumes();
      setResumes(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(err.message || 'Unable to load resumes from server.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadResumes();
  }, []);

  const handleCreateResume = async (e) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setCreating(true);
    setActionError('');
    try {
      const initialData = createEmptyResumeData(user);
      initialData.formatting.template_id = selectedTemplate;
      initialData.personal_info.headline = newTargetRole.trim();

      const created = await resumeApi.createResume({
        title: newTitle.trim(),
        target_role: newTargetRole.trim(),
        resume_data: initialData,
      });

      setResumes((prev) => [created, ...prev]);
      setNewTitle('');
      setNewTargetRole('');
      setShowCreateModal(false);
      setActiveResume(created);
      setViewMode('editor');
    } catch (err) {
      setActionError(err.message || 'Failed to create resume.');
    } finally {
      setCreating(false);
    }
  };

  const handleOpenEditor = async (resumeId) => {
    setBusyId(resumeId);
    setActionError('');
    try {
      const fullDoc = await resumeApi.getResume(resumeId);
      setActiveResume(fullDoc);
      setViewMode('editor');
    } catch (err) {
      setActionError(err.message || 'Could not load resume.');
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenAts = async (resumeId) => {
    setBusyId(resumeId);
    setActionError('');
    try {
      const fullDoc = await resumeApi.getResume(resumeId);
      setActiveResume(fullDoc);
      setViewMode('ats');
    } catch (err) {
      setActionError(err.message || 'Could not load ATS diagnostics.');
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenPhase2 = async (resumeId) => {
    setBusyId(resumeId);
    setActionError('');
    try {
      const fullDoc = await resumeApi.getResume(resumeId);
      setActiveResume(fullDoc);
      setViewMode('parse');
    } catch (err) {
      setActionError(err.message || 'Could not load Phase 2 parsing view.');
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenExportStudio = async (resumeId) => {
    setBusyId(resumeId);
    setActionError('');
    try {
      const fullDoc = await resumeApi.getResume(resumeId);
      setActiveResume(fullDoc);
      setViewMode('export');
    } catch (err) {
      setActionError(err.message || 'Could not open PDF/DOCX Export Studio.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDuplicate = async (id) => {
    setBusyId(id);
    setActionError('');
    try {
      const copy = await resumeApi.duplicateResume(id);
      setResumes((prev) => [copy, ...prev]);
    } catch (err) {
      setActionError(err.message || 'Failed to duplicate resume.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSetDefault = async (id) => {
    setBusyId(id);
    setActionError('');
    try {
      const updated = await resumeApi.setDefaultResume(id);
      setResumes((prev) =>
        prev.map((r) => ({ ...r, is_default: r.id === updated.id }))
      );
    } catch (err) {
      setActionError(err.message || 'Failed to set default resume.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setActionError('');
    try {
      await resumeApi.deleteResume(deleteTarget.id);
      setResumes((prev) => prev.filter((r) => r.id !== deleteTarget.id));
      if (activeResume?.id === deleteTarget.id) {
        setActiveResume(null);
        setViewMode('list');
      }
      setDeleteTarget(null);
    } catch (err) {
      setActionError(err.message || 'Failed to delete resume.');
    } finally {
      setDeleting(false);
    }
  };

  const handleDownloadPdf = async (resume) => {
    setBusyId(resume.id);
    setActionError('');
    try {
      await resumeApi.downloadResumePdf(resume.id, `${resume.title || 'resume'}.pdf`);
    } catch (err) {
      setActionError(err.message || 'PDF generation failed.');
    } finally {
      setBusyId(null);
    }
  };

  const subViewFallback = (
    <div
      role="status"
      aria-live="polite"
      className="min-h-[45vh] flex flex-col items-center justify-center gap-3 text-xs font-mono text-[#A1A1A1]"
    >
      <Loader2 className="w-6 h-6 animate-spin text-[#E5C34B]" />
      <span>Loading workspace...</span>
    </div>
  );

  // Sub-views: Upload (Phase 1), Parse & Verify (Phase 2), Editor, ATS Diagnostics
  if (viewMode === 'upload') {
    return (
      <Suspense fallback={subViewFallback}>
        <ResumeUploadFlow
          onCancel={() => setViewMode('list')}
          onUploadConfirmed={(saved) => {
            setResumes((prev) => [saved, ...prev]);
            setActiveResume(saved);
            setViewMode('parse');
          }}
        />
      </Suspense>
    );
  }

  if (viewMode === 'parse' && activeResume) {
    return (
      <Suspense fallback={subViewFallback}>
        <Phase2VerificationFlow
          resumeRecord={activeResume}
          onBack={() => setViewMode('list')}
          onApproved={(approvedDoc) => {
            setActiveResume(approvedDoc);
            setResumes((prev) => prev.map((r) => (r.id === approvedDoc.id ? approvedDoc : r)));
            setViewMode('editor');
          }}
        />
      </Suspense>
    );
  }

  if (viewMode === 'editor' && activeResume) {
    return (
      <Suspense fallback={subViewFallback}>
        <ResumeEditorWorkspace
          resumeRecord={activeResume}
          onResumeUpdated={(updated) => {
            setActiveResume(updated);
            setResumes((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
          }}
          onBack={() => setViewMode('list')}
          onOpenAts={() => setViewMode('ats')}
          onOpenExportStudio={() => setViewMode('export')}
        />
      </Suspense>
    );
  }

  if (viewMode === 'export' && activeResume) {
    return (
      <Suspense fallback={subViewFallback}>
        <DocumentGeneratorStudio
          resumeRecord={activeResume}
          onResumeUpdated={(updated) => {
            setActiveResume(updated);
            setResumes((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
          }}
          onBack={() => setViewMode('list')}
          onBackToEditor={() => setViewMode('editor')}
        />
      </Suspense>
    );
  }

  if (viewMode === 'ats' && activeResume) {
    return (
      <Suspense fallback={subViewFallback}>
        <ATSDiagnosticsPanel
          resumeRecord={activeResume}
          onBackToEditor={() => setViewMode('editor')}
          onBackToList={() => setViewMode('list')}
          onScoreUpdated={(id, newScore) => {
            setActiveResume((prev) => (prev ? { ...prev, latest_ats_score: newScore } : prev));
            setResumes((prev) =>
              prev.map((r) => (r.id === id ? { ...r, latest_ats_score: newScore } : r))
            );
          }}
        />
      </Suspense>
    );
  }

  // Default View: My Resumes Portfolio + Create / Upload Launchers
  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="relative rounded-2xl bg-gradient-to-r from-[#121212] via-[#161616] to-[#121212] border border-[#292929] p-6 sm:p-8 overflow-hidden shadow-xl">
        <div className="absolute top-0 right-0 w-80 h-full bg-[#E5C34B]/5 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#181818] border border-[#E5C34B]/30 text-[#E5C34B] text-[11px] font-mono font-semibold tracking-wider uppercase mb-3">
              <Sparkles className="w-3.5 h-3.5 text-[#E5C34B]" />
              <span>AI RESUME ENGINEERING SUITE</span>
            </div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-white tracking-tight font-['Inter',sans-serif]">
              Resume Management & Builder
            </h1>
            <p className="text-sm text-[#A1A1A1] mt-1.5 max-w-2xl leading-relaxed">
              Build from scratch with TipTap rich editing, upload PDF/DOCX documents with AI verification, run Python ATS diagnostics, and export clean PDFs.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('upload')}
              className="inline-flex items-center gap-2 bg-[#181818] hover:bg-[#222222] text-white hover:text-[#E5C34B] border border-[#292929] hover:border-[#E5C34B]/40 font-bold text-xs uppercase tracking-wider px-5 py-3.5 rounded-xl transition-all cursor-pointer"
            >
              <UploadCloud className="w-4 h-4 text-[#E5C34B]" />
              <span>Upload PDF / DOCX / DOC</span>
            </button>
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-2 bg-gradient-to-r from-[#D9B43F] via-[#E5C158] to-[#C49E2D] hover:from-[#F0D77A] hover:to-[#D9B43F] text-black font-bold text-xs uppercase tracking-wider px-6 py-3.5 rounded-xl shadow-md shadow-[#D9B43F]/20 transition-all cursor-pointer active:scale-[0.98]"
            >
              <Plus className="w-4 h-4 text-black stroke-[3]" />
              <span>Create From Scratch</span>
            </button>
          </div>
        </div>
      </div>

      {actionError && (
        <div className="p-4 rounded-xl bg-[#1C1212] border border-red-500/40 text-red-200 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{actionError}</span>
          </div>
          <button type="button" onClick={() => setActionError('')} className="text-[#A1A1A1] hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* My Resumes Portfolio (Real MongoDB Data) */}
      <div className="bg-[#121212] rounded-2xl border border-[#292929] p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#292929] mb-5 gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#181818] border border-[#292929] text-[#E5C34B] flex items-center justify-center">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">My Resumes</h2>
              <p className="text-xs text-[#A1A1A1]">
                Persisted in MongoDB with original snapshots preserved separately from edits
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs font-mono text-[#E5C34B]">{resumes.length} Stored</span>
            <button
              type="button"
              onClick={loadResumes}
              className="p-1.5 rounded-lg bg-[#181818] border border-[#292929] text-[#A1A1A1] hover:text-white cursor-pointer"
              title="Refresh Resumes"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* 4 UI States: Loading / Error / Empty / Data */}
        {loading ? (
          <div className="py-12 text-center space-y-3">
            <Loader2 className="w-7 h-7 animate-spin text-[#E5C34B] mx-auto" />
            <p className="text-xs font-mono text-[#A1A1A1]">Fetching your resumes from MongoDB...</p>
          </div>
        ) : error ? (
          <div className="p-6 rounded-xl bg-[#1C1212] border border-red-500/40 text-center space-y-3">
            <AlertCircle className="w-7 h-7 text-red-400 mx-auto" />
            <p className="text-sm font-semibold text-white">{error}</p>
            <button
              type="button"
              onClick={loadResumes}
              className="px-4 py-2 rounded-xl bg-[#2A1818] hover:bg-[#3A2020] border border-red-500/30 text-xs font-semibold text-white cursor-pointer"
            >
              Retry Connection
            </button>
          </div>
        ) : resumes.length === 0 ? (
          <div className="py-12 px-4 text-center border border-dashed border-[#292929] rounded-xl bg-[#0B0B0B] space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#181818] border border-[#E5C34B]/30 text-[#E5C34B] flex items-center justify-center mx-auto">
              <FileCheck className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">No Resumes Found Yet</h3>
              <p className="text-xs text-[#A1A1A1] mt-1 max-w-md mx-auto">
                Create a structured resume from scratch or upload an existing PDF/DOCX document to run AI extraction and Python ATS diagnostics.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => setViewMode('upload')}
                className="px-4 py-2.5 rounded-xl bg-[#181818] border border-[#292929] hover:border-[#E5C34B]/40 text-xs font-semibold text-white cursor-pointer"
              >
                Upload PDF / DOCX / DOC
              </button>
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#D9B43F] to-[#C49E2D] text-black font-bold text-xs uppercase cursor-pointer"
              >
                Create Resume
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {resumes.map((resume) => {
              const isBusy = busyId === resume.id;
              return (
                <motion.div
                  key={resume.id}
                  layout
                  className={`p-4 sm:p-5 rounded-xl bg-[#0B0B0B] border transition-all ${
                    resume.is_default
                      ? 'border-[#E5C34B]/50 shadow-md shadow-[#E5C34B]/5'
                      : 'border-[#292929] hover:border-[#E5C34B]/30'
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm sm:text-base font-bold text-white">{resume.title}</h3>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#181818] border border-[#292929] text-[#A1A1A1]">
                          {resume.version || 'v1.0'}
                        </span>
                        <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-[#181818] border border-[#292929] text-[#E5C34B]">
                          {resume.source_type || 'created'}
                        </span>
                        {resume.is_default && (
                          <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#292315] border border-[#E5C34B]/40 text-[#E5C34B]">
                            DEFAULT
                          </span>
                        )}
                      </div>

                      {resume.target_role && (
                        <p className="text-xs text-[#A1A1A1]">
                          Target Role: <strong className="text-slate-300">{resume.target_role}</strong>
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-[#A1A1A1]">
                        <span className="flex items-center gap-1 text-[#E5C34B] font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#E5C34B]" />
                          {typeof resume.latest_ats_score === 'number'
                            ? `ATS Score: ${resume.latest_ats_score}/100`
                            : 'ATS Not Analyzed Yet'}
                        </span>
                        <span>•</span>
                        <span className="font-mono text-[11px]">
                          Updated {new Date(resume.updated_at).toLocaleDateString()}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPreviewResume(resume)}
                        className="px-3 py-2 rounded-xl bg-[#181818] hover:bg-[#222222] border border-[#292929] text-xs font-semibold text-white hover:text-[#E5C34B] flex items-center gap-1.5 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Preview</span>
                      </button>
                      {(resume.source_type === 'uploaded' || resume.original_text) && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleOpenPhase2(resume.id)}
                          className="px-3 py-2 rounded-xl bg-[#181818] hover:bg-[#222222] border border-orange-500/40 text-xs font-semibold text-orange-400 hover:text-orange-300 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>{resume.phase2_approved ? 'Verification' : 'AI Parse & Verify'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleOpenEditor(resume.id)}
                        className="px-3.5 py-2 rounded-xl bg-[#181818] hover:bg-[#222222] border border-[#292929] text-xs font-semibold text-white hover:text-[#E5C34B] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-[#E5C34B]" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleOpenAts(resume.id)}
                        className="px-3 py-2 rounded-xl bg-[#181818] hover:bg-[#222222] border border-[#292929] text-xs font-semibold text-white hover:text-[#E5C34B] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <BarChart3 className="w-3.5 h-3.5 text-[#E5C34B]" />
                        <span>ATS</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleOpenExportStudio(resume.id)}
                        className="px-3 py-2 rounded-xl bg-[#181818] hover:bg-[#222222] border border-[#E5C34B]/40 text-xs font-semibold text-[#E5C34B] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>PDF / DOCX</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDuplicate(resume.id)}
                        className="p-2 rounded-xl bg-[#181818] hover:bg-[#222222] border border-[#292929] text-[#A1A1A1] hover:text-white cursor-pointer disabled:opacity-50"
                        title="Duplicate Resume"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      {!resume.is_default && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSetDefault(resume.id)}
                          className="px-2.5 py-2 rounded-xl bg-[#181818] hover:bg-[#222222] border border-[#292929] text-[11px] font-mono text-[#A1A1A1] hover:text-[#E5C34B] cursor-pointer"
                        >
                          Set Default
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setDeleteTarget(resume)}
                        className="p-2 rounded-xl bg-[#181818] hover:bg-[#251515] border border-transparent hover:border-red-500/30 text-[#888888] hover:text-red-400 cursor-pointer"
                        title="Delete Resume"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      {/* Templates Launcher */}
      <div className="bg-[#121212] rounded-2xl border border-[#292929] p-6 shadow-sm">
        <div className="flex items-center justify-between pb-4 border-b border-[#292929] mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#181818] border border-[#292929] text-[#E5C34B] flex items-center justify-center">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">ATS-Ready Resume Templates</h2>
              <p className="text-xs text-[#A1A1A1]">
                Live HTML preview matches ReportLab PDF output section-for-section
              </p>
            </div>
          </div>
          <span className="text-xs font-mono text-[#E5C34B]">3 Templates</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {TEMPLATES.map((tpl) => (
            <div
              key={tpl.id}
              onClick={() => {
                setSelectedTemplate(tpl.id);
                setShowCreateModal(true);
              }}
              className="p-5 rounded-xl bg-[#0B0B0B] border border-[#292929] hover:border-[#E5C34B]/40 transition-all cursor-pointer group flex flex-col justify-between"
            >
              <div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#181818] text-[#E5C34B] border border-[#E5C34B]/30 inline-block mb-3">
                  {tpl.type}
                </span>
                <h3 className="text-sm font-bold text-white group-hover:text-[#E5C34B] transition-colors">
                  {tpl.name}
                </h3>
                <p className="text-xs text-[#A1A1A1] mt-1.5 leading-relaxed">
                  Best for: {tpl.bestFor}
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-[#222222] text-xs text-[#E5C34B] font-semibold">
                Start With Template →
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Create From Scratch Modal */}
      <AnimatePresence>
        {showCreateModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="w-full max-w-lg bg-[#121212] border border-[#292929] rounded-2xl p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between pb-4 border-b border-[#292929] mb-5">
                <div className="flex items-center gap-2">
                  <FileCheck className="w-5 h-5 text-[#E5C34B]" />
                  <h3 className="text-base font-bold text-white">Create Resume From Scratch</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="p-1 rounded-lg text-[#888888] hover:text-white bg-[#181818] border border-[#292929] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleCreateResume} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider font-mono mb-1.5">
                    Resume Title
                  </label>
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g. Associate AI Engineer Resume"
                    required
                    className="w-full bg-[#0B0B0B] border border-[#292929] focus:border-[#E5C34B] text-white text-sm rounded-xl px-4 py-3 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider font-mono mb-1.5">
                    Target Role (Optional)
                  </label>
                  <input
                    type="text"
                    value={newTargetRole}
                    onChange={(e) => setNewTargetRole(e.target.value)}
                    placeholder="e.g. Full-Stack Developer / Data Analyst"
                    className="w-full bg-[#0B0B0B] border border-[#292929] focus:border-[#E5C34B] text-white text-sm rounded-xl px-4 py-3 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider font-mono mb-1.5">
                    Template Layout
                  </label>
                  <div className="space-y-2">
                    {TEMPLATES.map((tpl) => (
                      <div
                        key={tpl.id}
                        onClick={() => setSelectedTemplate(tpl.id)}
                        className={`p-3 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${
                          selectedTemplate === tpl.id
                            ? 'bg-[#292315] border-[#E5C34B]'
                            : 'bg-[#0B0B0B] border-[#292929] hover:border-neutral-700'
                        }`}
                      >
                        <div>
                          <h4 className="text-xs font-bold text-white">{tpl.name}</h4>
                          <p className="text-[11px] text-[#A1A1A1]">{tpl.type}</p>
                        </div>
                        {selectedTemplate === tpl.id && <Check className="w-4 h-4 text-[#E5C34B]" />}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-4 border-t border-[#292929] flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(false)}
                    className="px-4 py-2.5 rounded-xl bg-[#181818] text-xs font-semibold text-[#A1A1A1] hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creating}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#D9B43F] to-[#C49E2D] text-black font-bold text-xs uppercase tracking-wider flex items-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Create & Open Editor</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Confirmation Modal */}
      <AnimatePresence>
        {deleteTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-[#121212] border border-red-500/40 rounded-2xl p-6 shadow-2xl space-y-4"
            >
              <h3 className="text-base font-bold text-white">Confirm Resume Deletion</h3>
              <p className="text-xs text-[#A1A1A1] leading-relaxed">
                Are you sure you want to permanently delete <strong className="text-white">&ldquo;{deleteTarget.title}&rdquo;</strong>? This removes the resume and its scoped ATS &amp; skill-gap diagnostics from MongoDB.
              </p>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2 rounded-xl bg-[#181818] text-xs font-semibold text-[#A1A1A1] hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleConfirmDelete}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Delete Permanently</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Real Document Preview Modal */}
      <AnimatePresence>
        {previewResume && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-3xl bg-[#121212] border border-[#292929] rounded-2xl p-6 shadow-2xl max-h-[90vh] overflow-y-auto space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-[#292929]">
                <div>
                  <h3 className="text-base font-bold text-white">{previewResume.title}</h3>
                  <p className="text-xs text-[#E5C34B] font-mono">
                    {typeof previewResume.latest_ats_score === 'number'
                      ? `ATS Score: ${previewResume.latest_ats_score}/100`
                      : 'Pending ATS Analysis'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewResume(null)}
                  className="p-1.5 rounded-lg bg-[#181818] border border-[#292929] text-[#A1A1A1] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <ResumePreview resumeData={previewResume.edited_resume} />

              <div className="pt-3 border-t border-[#292929] flex flex-wrap justify-between items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const target = previewResume;
                    setPreviewResume(null);
                    handleOpenEditor(target.id);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#181818] border border-[#292929] text-xs font-semibold text-white hover:text-[#E5C34B] cursor-pointer"
                >
                  Open in TipTap Editor
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadPdf(previewResume)}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#D9B43F] to-[#C49E2D] text-black font-bold text-xs uppercase cursor-pointer"
                >
                  Download PDF
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
