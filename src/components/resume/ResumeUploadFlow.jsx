import React, { useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  FileText,
  Upload,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Loader2,
  ArrowLeft,
  ShieldCheck,
  Trash2,
  RefreshCw,
  Search,
  Cloud,
  ScanText,
} from 'lucide-react';
import { resumeApi } from '../../services/resumeApi';

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB

function formatFileSize(bytes) {
  if (!bytes && bytes !== 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileFormat(filename = '') {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.pdf')) return 'PDF';
  if (lower.endsWith('.docx')) return 'DOCX';
  if (lower.endsWith('.doc')) return 'DOC';
  return 'UNKNOWN';
}

export default function ResumeUploadFlow({ onUploadConfirmed, onCancel }) {
  const fileInputRef = useRef(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [title, setTitle] = useState('');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  // Extracted verification payload from Phase 1 endpoint
  const [extractedData, setExtractedData] = useState(null);
  const [activePageTab, setActivePageTab] = useState('all'); // 'all' | page_number
  const [searchTerm, setSearchTerm] = useState('');

  const handleFilePick = (file) => {
    setError('');
    setUploadProgress(0);
    if (!file) return;

    const fmt = getFileFormat(file.name);
    if (fmt === 'UNKNOWN') {
      setError('Unsupported file format. Only PDF, DOCX, and DOC files are accepted.');
      return;
    }
    if (file.size === 0) {
      setError('The selected file is empty (0 bytes). Please choose a valid resume file.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setError(`File size (${formatFileSize(file.size)}) exceeds the 10 MB maximum limit.`);
      return;
    }

    setSelectedFile(file);
    const cleanedTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
    setTitle(cleanedTitle || 'Uploaded Resume');
  };

  const handleRemoveFile = () => {
    setSelectedFile(null);
    setUploadProgress(0);
    setError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleExtractSubmit = async (e) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Please select a PDF, DOCX, or DOC file first.');
      return;
    }
    setIsExtracting(true);
    setError('');
    setUploadProgress(5);
    try {
      const res = await resumeApi.extractResumeDocument(
        selectedFile,
        title.trim(),
        (pct) => setUploadProgress(pct)
      );
      setExtractedData(res);
      setActivePageTab('all');
      if (!title.trim() && res.suggested_title) {
        setTitle(res.suggested_title);
      }
    } catch (err) {
      setUploadProgress(0);
      setError(err.message || 'Document extraction failed. Please check the file and try again.');
    } finally {
      setIsExtracting(false);
    }
  };

  const handleConfirmSave = async () => {
    if (!extractedData) return;
    setIsSaving(true);
    setError('');
    try {
      const saved = await resumeApi.confirmExtractedResume({
        title: title.trim() || extractedData.suggested_title,
        original_resume: extractedData.original_resume,
        original_text: extractedData.original_text,
        pages: extractedData.pages,
        page_count: extractedData.page_count,
        total_chars: extractedData.total_chars,
        total_words: extractedData.total_words,
        ocr_pages_count: extractedData.ocr_pages_count,
        extraction_method: extractedData.extraction_method,
        content_hash: extractedData.content_hash,
        processing_steps: extractedData.processing_steps,
      });
      if (onUploadConfirmed) onUploadConfirmed(saved);
    } catch (err) {
      setError(err.message || 'Failed to save verified resume.');
    } finally {
      setIsSaving(false);
    }
  };

  const displayedText = useMemo(() => {
    if (!extractedData) return '';
    let base = '';
    if (activePageTab === 'all') {
      base = extractedData.original_text || '';
    } else {
      const found = (extractedData.pages || []).find((p) => p.page_number === activePageTab);
      base = found?.text || '';
    }
    if (!searchTerm.trim()) return base;
    const term = searchTerm.trim().toLowerCase();
    return base
      .split('\n')
      .filter((ln) => ln.toLowerCase().includes(term))
      .join('\n');
  }, [extractedData, activePageTab, searchTerm]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="w-full max-w-3xl mx-auto bg-white text-[#111827] rounded-2xl border border-neutral-200 shadow-sm p-5 sm:p-8 space-y-6 font-['Inter',sans-serif]"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F3F4F6] hover:bg-neutral-200 text-xs font-semibold text-[#1F2937] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
        )}
        <span className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full bg-orange-50 text-[#EA580C] border border-orange-200">
          Phase 1 • Document Extraction
        </span>
      </div>

      {/* Exact Required Heading & Description */}
      <div className="space-y-1.5">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111827]">
          Let&rsquo;s understand your career.
        </h1>
        <p className="text-sm sm:text-base text-[#4B5563] leading-relaxed">
          Upload your existing resume. Bimba AI will carefully extract your professional information.
        </p>
      </div>

      {/* Error Message */}
      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {!extractedData ? (
        <form onSubmit={handleExtractSubmit} className="space-y-5">
          {/* Upload Card */}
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
            className={`w-full rounded-2xl border-2 border-dashed p-6 sm:p-10 text-center transition-colors ${
              isDragging
                ? 'border-[#F97316] bg-orange-50/70'
                : 'border-neutral-300 bg-[#F8F9FA] hover:border-[#F97316]/70'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.doc,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(e) => handleFilePick(e.target.files?.[0])}
              className="hidden"
            />

            <div className="w-14 h-14 rounded-2xl bg-white border border-neutral-200 shadow-xs text-[#F97316] flex items-center justify-center mx-auto mb-4">
              <FileText className="w-7 h-7" />
            </div>

            <h2 className="text-lg font-bold text-[#111827]">Upload Resume</h2>
            <p className="text-sm text-[#4B5563] mt-1">PDF, DOCX and DOC support</p>
            <p className="text-xs text-[#6B7280] mt-0.5 mb-5">Maximum 10 MB</p>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.99] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs"
            >
              <Upload className="w-4 h-4" />
              <span>Browse Files</span>
            </button>
          </div>

          {/* Selected File Details & Upload Progress */}
          {selectedFile && (
            <div className="p-4 sm:p-5 rounded-2xl bg-[#F8F9FA] border border-neutral-200 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-white border border-neutral-200 text-[#F97316] flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#111827] truncate">
                      {selectedFile.name}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B5563] mt-1">
                      <span className="px-2 py-0.5 rounded bg-white border border-neutral-200 font-semibold text-[#111827]">
                        {getFileFormat(selectedFile.name)}
                      </span>
                      <span>{formatFileSize(selectedFile.size)}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg bg-white hover:bg-neutral-100 border border-neutral-200 text-xs font-semibold text-[#1F2937] cursor-pointer"
                  >
                    Replace
                  </button>
                  <button
                    type="button"
                    onClick={handleRemoveFile}
                    className="p-1.5 rounded-lg bg-white hover:bg-red-50 border border-neutral-200 text-[#6B7280] hover:text-red-600 cursor-pointer"
                    title="Remove file"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {(isExtracting || uploadProgress > 0) && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-[#4B5563]">
                    <span>{isExtracting ? 'Uploading & extracting all pages...' : 'Upload ready'}</span>
                    <span className="font-semibold text-[#111827]">{uploadProgress}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-neutral-200 overflow-hidden">
                    <div
                      className="h-full bg-[#F97316] rounded-full transition-all duration-300"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={isExtracting}
                className="w-full py-3.5 px-6 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                {isExtracting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Extracting Complete Document...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Extract &amp; Verify Content</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* Privacy Guarantee */}
          <div className="p-4 rounded-xl bg-[#F8F9FA] border border-neutral-200 flex items-start gap-2.5 text-xs sm:text-sm text-[#4B5563]">
            <ShieldCheck className="w-4 h-4 text-[#F97316] shrink-0 mt-0.5" />
            <span>
              Your original resume is preserved. We never intentionally discard your information.
            </span>
          </div>
        </form>
      ) : (
        /* ── Verification View (Complete Page-by-Page Extracted Content) ── */
        <div className="space-y-5">
          {/* Warnings */}
          {extractedData.warnings?.length > 0 && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs sm:text-sm space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <span>Extraction Notes</span>
              </div>
              <ul className="list-disc pl-5 space-y-0.5">
                {extractedData.warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Complete Extraction Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-[#F8F9FA] border border-neutral-200">
              <span className="text-[11px] font-medium text-[#6B7280] block">Pages Extracted</span>
              <span className="text-lg font-bold text-[#111827]">{extractedData.page_count}</span>
            </div>
            <div className="p-3.5 rounded-xl bg-[#F8F9FA] border border-neutral-200">
              <span className="text-[11px] font-medium text-[#6B7280] block">Total Words</span>
              <span className="text-lg font-bold text-[#111827]">
                {extractedData.total_words.toLocaleString()}
              </span>
            </div>
            <div className="p-3.5 rounded-xl bg-[#F8F9FA] border border-neutral-200">
              <span className="text-[11px] font-medium text-[#6B7280] block">Characters</span>
              <span className="text-lg font-bold text-[#111827]">
                {extractedData.total_chars.toLocaleString()}
              </span>
            </div>
            <div className="p-3.5 rounded-xl bg-[#F8F9FA] border border-neutral-200">
              <span className="text-[11px] font-medium text-[#6B7280] block">Engine</span>
              <span className="text-xs font-bold text-[#111827] mt-1 inline-flex items-center gap-1">
                {extractedData.ocr_pages_count > 0 && <ScanText className="w-3.5 h-3.5 text-[#F97316]" />}
                <span>{extractedData.extraction_method}</span>
              </span>
            </div>
          </div>

          {/* Cloudinary Storage Confirmation */}
          {extractedData.original_resume?.cloudinary_url && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
              <Cloud className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Original {extractedData.file_format} file archived securely to Cloudinary.</span>
            </div>
          )}

          {/* Resume Title Input */}
          <div>
            <label className="block text-xs font-semibold text-[#374151] mb-1.5">
              Resume Title for Your Portfolio
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-[#F8F9FA] border border-neutral-300 focus:border-[#F97316] rounded-xl px-4 py-3 text-sm text-[#111827] outline-none"
            />
          </div>

          {/* Page Tabs + Search Filter */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setActivePageTab('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    activePageTab === 'all'
                      ? 'bg-[#F97316] text-white'
                      : 'bg-[#F3F4F6] text-[#374151] hover:bg-neutral-200'
                  }`}
                >
                  All Pages ({extractedData.page_count})
                </button>
                {(extractedData.pages || []).map((p) => (
                  <button
                    key={p.page_number}
                    type="button"
                    onClick={() => setActivePageTab(p.page_number)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer inline-flex items-center gap-1 ${
                      activePageTab === p.page_number
                        ? 'bg-[#F97316] text-white'
                        : 'bg-[#F3F4F6] text-[#374151] hover:bg-neutral-200'
                    }`}
                  >
                    <span>Page {p.page_number}</span>
                    {p.ocr_used && <span className="text-[10px] opacity-80">(OCR)</span>}
                  </button>
                ))}
              </div>

              <div className="relative sm:w-56">
                <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Verify text in extraction..."
                  className="w-full bg-[#F8F9FA] border border-neutral-300 rounded-lg pl-8 pr-3 py-1.5 text-xs text-[#111827] outline-none"
                />
              </div>
            </div>

            {/* Preserved Full Text Box */}
            <div className="p-4 rounded-xl bg-[#F8F9FA] border border-neutral-200 max-h-80 overflow-y-auto">
              <pre className="text-xs text-[#1F2937] whitespace-pre-wrap font-mono leading-relaxed break-words">
                {displayedText || 'No matching lines found.'}
              </pre>
            </div>
          </div>

          {/* Privacy Note */}
          <p className="text-xs text-[#4B5563] flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#F97316] shrink-0" />
            <span>Your original resume is preserved. We never intentionally discard your information.</span>
          </p>

          {/* Actions */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-neutral-200">
            <button
              type="button"
              onClick={() => {
                setExtractedData(null);
                setUploadProgress(0);
              }}
              className="px-4 py-3 rounded-xl bg-[#F3F4F6] hover:bg-neutral-200 text-xs font-semibold text-[#1F2937] inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Upload Different File</span>
            </button>

            <button
              type="button"
              onClick={handleConfirmSave}
              disabled={isSaving || Boolean(extractedData.duplicate_existing_id)}
              className="px-6 py-3.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saving Original Resume...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Verify &amp; Save Original Resume</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </motion.div>
  );
}
