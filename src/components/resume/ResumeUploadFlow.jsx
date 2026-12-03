import React, { useState, useRef } from 'react';
import {
  UploadCloud,
  FileText,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Loader2,
  ArrowRight,
  Eye,
  ShieldCheck,
  Sparkles,
  RotateCcw,
} from 'lucide-react';
import { resumeApi } from '../../services/resumeApi';

const PIPELINE_STEPS_ORDER = [
  { key: 'validation', label: 'File Validation' },
  { key: 'extraction', label: 'PyMuPDF / DOCX Extract' },
  { key: 'normalization', label: 'Text Normalization' },
  { key: 'ai_parsing', label: 'AI Gateway Parsing' },
  { key: 'schema_validation', label: 'Pydantic Validation' },
  { key: 'user_review', label: 'User Review' },
];

export default function ResumeUploadFlow({ onUploadConfirmed, onCancel }) {
  const fileInputRef = useRef(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [title, setTitle] = useState('');
  const [targetRole, setTargetRole] = useState('');
  const [isParsing, setIsParsing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [previewData, setPreviewData] = useState(null);
  const [verifiedResume, setVerifiedResume] = useState(null);
  const [showRawText, setShowRawText] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const handleFilePick = (file) => {
    setError('');
    if (!file) return;
    const nameLower = (file.name || '').toLowerCase();
    if (!nameLower.endsWith('.pdf') && !nameLower.endsWith('.docx')) {
      setError('Unsupported file format. Only .pdf and .docx files are allowed.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('File size exceeds the 5 MB limit.');
      return;
    }
    setSelectedFile(file);
    if (!title.trim()) {
      const base = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      setTitle(base);
    }
  };

  const handleParseUpload = async (e) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Please choose a PDF or DOCX resume file first.');
      return;
    }
    setIsParsing(true);
    setError('');
    try {
      const res = await resumeApi.uploadAndParse(selectedFile, title.trim(), targetRole.trim());
      setPreviewData(res);
      setVerifiedResume(JSON.parse(JSON.stringify(res.structured_resume_data)));
      if (!title.trim() && res.suggested_title) {
        setTitle(res.suggested_title);
      }
    } catch (err) {
      setError(err.message || 'Failed to extract and parse the uploaded file.');
    } finally {
      setIsParsing(false);
    }
  };

  const handleConfirmSave = async () => {
    if (!previewData || !verifiedResume) return;
    setIsSaving(true);
    setError('');
    try {
      const saved = await resumeApi.confirmUploadedResume({
        title: title.trim() || previewData.suggested_title,
        target_role: targetRole.trim(),
        original_resume: previewData.original_resume,
        original_text: previewData.original_text,
        structured_resume_data: previewData.structured_resume_data,
        edited_resume: verifiedResume,
        content_hash: previewData.content_hash,
        processing_steps: previewData.processing_steps,
        run_ats_and_matching: true,
      });
      if (onUploadConfirmed) onUploadConfirmed(saved);
    } catch (err) {
      setError(err.message || 'Failed to save reviewed resume.');
    } finally {
      setIsSaving(false);
    }
  };

  const updatePersonal = (field, value) => {
    setVerifiedResume((prev) => ({
      ...prev,
      personal_info: { ...(prev?.personal_info || {}), [field]: value },
    }));
  };

  const updateSkillsComma = (value) => {
    const tokens = value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    setVerifiedResume((prev) => ({
      ...prev,
      technical_skills: {
        ...(prev?.technical_skills || {}),
        all_skills: tokens,
      },
    }));
  };

  // Helper to get flattened skills string for verification input
  const getVerifiedSkillsString = () => {
    const ts = verifiedResume?.technical_skills || {};
    const combined = [
      ...(ts.languages || []),
      ...(ts.frameworks || []),
      ...(ts.tools || []),
      ...(ts.databases || []),
      ...(ts.soft_skills || []),
      ...(ts.all_skills || []),
    ];
    return [...new Set(combined)].join(', ');
  };

  return (
    <div className="bg-[#121212] rounded-2xl border border-[#292929] p-6 sm:p-8 space-y-6 shadow-xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#292929]">
        <div>
          <span className="text-[11px] font-mono uppercase tracking-wider text-[#E5C34B]">
            VERIFIED RESUME INGESTION PIPELINE
          </span>
          <h2 className="text-xl font-bold text-white mt-0.5">
            Upload & Parse Resume (PDF / DOCX)
          </h2>
          <p className="text-xs text-[#A1A1A1] mt-1">
            Extracts text using PyMuPDF / python-docx, structures via AI Gateway, validates with Pydantic, and asks for your verification before saving.
          </p>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl bg-[#181818] border border-[#292929] text-xs font-semibold text-[#A1A1A1] hover:text-white cursor-pointer self-start"
          >
            Back to Portfolio
          </button>
        )}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-[#1C1212] border border-red-500/40 text-red-200 text-xs flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {!previewData ? (
        <form onSubmit={handleParseUpload} className="space-y-5">
          {/* Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const file = e.dataTransfer?.files?.[0];
              if (file) handleFilePick(file);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-2xl p-8 text-center transition-all cursor-pointer ${
              isDragging
                ? 'border-[#E5C34B] bg-[#292315]/40'
                : 'border-[#292929] hover:border-[#E5C34B]/50 bg-[#0B0B0B]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(e) => handleFilePick(e.target.files?.[0])}
              className="hidden"
            />
            <div className="w-12 h-12 rounded-xl bg-[#181818] border border-[#E5C34B]/30 text-[#E5C34B] flex items-center justify-center mx-auto mb-3">
              <UploadCloud className="w-6 h-6" />
            </div>
            {selectedFile ? (
              <div className="space-y-1">
                <p className="text-sm font-bold text-white flex items-center justify-center gap-2">
                  <FileText className="w-4 h-4 text-[#E5C34B]" />
                  <span>{selectedFile.name}</span>
                </p>
                <p className="text-xs font-mono text-[#E5C34B]">
                  {(selectedFile.size / 1024).toFixed(1)} KB • Ready to extract
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                <p className="text-sm font-semibold text-white">
                  Drop your PDF or DOCX resume here, or click to browse
                </p>
                <p className="text-xs text-[#A1A1A1]">Maximum size: 5 MB • Unencrypted text-selectable PDF or DOCX</p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-mono uppercase tracking-wider text-[#A1A1A1] mb-1.5">
                Resume Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Associate AI Engineer Resume"
                className="w-full bg-[#0B0B0B] border border-[#292929] focus:border-[#E5C34B] rounded-xl px-4 py-3 text-sm text-white outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-mono uppercase tracking-wider text-[#A1A1A1] mb-1.5">
                Target Role (Optional, for tailored ATS)
              </label>
              <input
                type="text"
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                placeholder="e.g. Full-Stack Engineer / Data Analyst"
                className="w-full bg-[#0B0B0B] border border-[#292929] focus:border-[#E5C34B] rounded-xl px-4 py-3 text-sm text-white outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={!selectedFile || isParsing}
              className="px-6 py-3 rounded-xl bg-gradient-to-r from-[#D9B43F] via-[#E5C158] to-[#C49E2D] hover:from-[#F0D77A] hover:to-[#D9B43F] text-black font-bold text-xs uppercase tracking-wider flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isParsing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Extracting & Parsing...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Extract & Parse for Review</span>
                </>
              )}
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-6">
          {/* Pipeline Status Stepper */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {PIPELINE_STEPS_ORDER.map((step) => {
              const info = previewData.processing_steps?.[step.key];
              const st = info?.status || 'pending';
              return (
                <div
                  key={step.key}
                  className={`p-2.5 rounded-xl border text-[11px] ${
                    st === 'completed'
                      ? 'bg-[#151A14] border-emerald-500/30 text-emerald-300'
                      : st === 'fallback'
                      ? 'bg-[#1E1A10] border-amber-500/40 text-amber-300'
                      : 'bg-[#181818] border-[#E5C34B]/40 text-[#E5C34B]'
                  }`}
                  title={info?.detail || ''}
                >
                  <div className="font-mono font-bold truncate">{step.label}</div>
                  <div className="text-[10px] opacity-80 uppercase mt-0.5">{st}</div>
                </div>
              );
            })}
          </div>

          {/* Warnings (e.g. duplicate or AI fallback) */}
          {previewData.warnings?.length > 0 && (
            <div className="p-4 rounded-xl bg-[#1E1910] border border-amber-500/40 text-amber-200 text-xs space-y-1.5">
              <div className="flex items-center gap-2 font-bold text-amber-300">
                <AlertTriangle className="w-4 h-4" />
                <span>Extraction & Verification Notices</span>
              </div>
              <ul className="list-disc pl-5 space-y-1">
                {previewData.warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Review Header & Toggle Original Text */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0B0B0B] p-4 rounded-xl border border-[#292929]">
            <div className="flex items-center gap-2 text-xs text-[#A1A1A1]">
              <ShieldCheck className="w-4 h-4 text-[#E5C34B]" />
              <span>
                Parsed by:{' '}
                <strong className="text-white">
                  {previewData.ai_provider_used
                    ? `${previewData.ai_provider_used} AI Gateway`
                    : 'Deterministic Regex/Section Parser'}
                </strong>
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowRawText(!showRawText)}
              className="px-3 py-1.5 rounded-lg bg-[#181818] border border-[#292929] text-xs font-semibold text-[#E5C34B] flex items-center gap-1.5 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{showRawText ? 'Hide Extracted Raw Text' : 'Inspect Extracted Raw Text'}</span>
            </button>
          </div>

          {showRawText && (
            <div className="p-4 rounded-xl bg-[#080808] border border-[#292929] max-h-60 overflow-y-auto">
              <p className="text-[10px] font-mono uppercase tracking-wider text-[#E5C34B] mb-2">
                Normalized Extracted Text (Preserved in MongoDB original_text)
              </p>
              <pre className="text-xs text-neutral-300 whitespace-pre-wrap font-mono leading-relaxed">
                {previewData.original_text}
              </pre>
            </div>
          )}

          {/* Verification Editable Form */}
          <div className="p-5 rounded-xl bg-[#0B0B0B] border border-[#292929] space-y-4">
            <h3 className="text-sm font-bold text-white border-b border-[#222222] pb-2">
              Verify Extracted Details Before Saving
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#A1A1A1] mb-1">
                  Resume Title
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full bg-[#121212] border border-[#292929] focus:border-[#E5C34B] rounded-lg px-3 py-2 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#A1A1A1] mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  value={verifiedResume?.personal_info?.full_name || ''}
                  onChange={(e) => updatePersonal('full_name', e.target.value)}
                  className="w-full bg-[#121212] border border-[#292929] focus:border-[#E5C34B] rounded-lg px-3 py-2 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#A1A1A1] mb-1">
                  Email
                </label>
                <input
                  type="email"
                  value={verifiedResume?.personal_info?.email || ''}
                  onChange={(e) => updatePersonal('email', e.target.value)}
                  className="w-full bg-[#121212] border border-[#292929] focus:border-[#E5C34B] rounded-lg px-3 py-2 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#A1A1A1] mb-1">
                  Phone
                </label>
                <input
                  type="text"
                  value={verifiedResume?.personal_info?.phone || ''}
                  onChange={(e) => updatePersonal('phone', e.target.value)}
                  className="w-full bg-[#121212] border border-[#292929] focus:border-[#E5C34B] rounded-lg px-3 py-2 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#A1A1A1] mb-1">
                  LinkedIn URL
                </label>
                <input
                  type="text"
                  value={verifiedResume?.personal_info?.linkedin || ''}
                  onChange={(e) => updatePersonal('linkedin', e.target.value)}
                  className="w-full bg-[#121212] border border-[#292929] focus:border-[#E5C34B] rounded-lg px-3 py-2 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#A1A1A1] mb-1">
                  GitHub URL
                </label>
                <input
                  type="text"
                  value={verifiedResume?.personal_info?.github || ''}
                  onChange={(e) => updatePersonal('github', e.target.value)}
                  className="w-full bg-[#121212] border border-[#292929] focus:border-[#E5C34B] rounded-lg px-3 py-2 text-xs text-white outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase text-[#A1A1A1] mb-1">
                Extracted Technical Skills (Comma-Separated)
              </label>
              <input
                type="text"
                value={getVerifiedSkillsString()}
                onChange={(e) => updateSkillsComma(e.target.value)}
                placeholder="Python, FastAPI, React, SQL..."
                className="w-full bg-[#121212] border border-[#292929] focus:border-[#E5C34B] rounded-lg px-3 py-2 text-xs text-white outline-none"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 text-xs">
              <div className="p-3 rounded-lg bg-[#141414] border border-[#262626]">
                <span className="text-[10px] font-mono text-[#A1A1A1]">Experience Items</span>
                <div className="text-base font-bold text-white mt-0.5">
                  {verifiedResume?.experience?.length || 0}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#141414] border border-[#262626]">
                <span className="text-[10px] font-mono text-[#A1A1A1]">Projects</span>
                <div className="text-base font-bold text-white mt-0.5">
                  {verifiedResume?.projects?.length || 0}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#141414] border border-[#262626]">
                <span className="text-[10px] font-mono text-[#A1A1A1]">Education</span>
                <div className="text-base font-bold text-white mt-0.5">
                  {verifiedResume?.education?.length || 0}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#141414] border border-[#262626]">
                <span className="text-[10px] font-mono text-[#A1A1A1]">Certifications</span>
                <div className="text-base font-bold text-white mt-0.5">
                  {verifiedResume?.certifications?.length || 0}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setPreviewData(null);
                setVerifiedResume(null);
              }}
              className="px-4 py-2.5 rounded-xl bg-[#181818] border border-[#292929] text-xs font-semibold text-[#A1A1A1] hover:text-white flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Upload Another File</span>
            </button>

            <button
              type="button"
              onClick={handleConfirmSave}
              disabled={isSaving || Boolean(previewData.duplicate_existing_id)}
              className="px-6 py-3 rounded-xl bg-gradient-to-r from-[#D9B43F] via-[#E5C158] to-[#C49E2D] hover:from-[#F0D77A] hover:to-[#D9B43F] text-black font-bold text-xs uppercase tracking-wider flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saving & Running ATS + Matching...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Confirm & Open in TipTap Editor</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
