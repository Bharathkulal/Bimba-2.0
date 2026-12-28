import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Check,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Download,
  Eye,
  EyeOff,
  FileText,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Sliders,
  Sparkles,
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  ChevronRight,
  History,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { DEFAULT_SECTION_ORDER, resumeApi } from '../../services/resumeApi';

const SECTION_LABELS = {
  summary: 'Professional Summary',
  experience: 'Work Experience & Internships',
  projects: 'Projects',
  technical_skills: 'Technical & Soft Skills',
  education: 'Education',
  certifications: 'Certifications',
  achievements: 'Achievements',
};

const COLOR_SWATCHES = ['#111827', '#EA580C', '#1E3A8A', '#0F766E', '#785C12', '#1F2937'];

function TemplateThumbnail({ layoutType, accentColor }) {
  return (
    <div className="w-full h-24 rounded-xl bg-white border border-neutral-200 p-2.5 flex flex-col justify-between overflow-hidden">
      {layoutType === 'centered' || layoutType === 'classic' || layoutType === 'executive' || layoutType === 'student' ? (
        <div className="text-center space-y-1">
          <div className="h-2 w-20 rounded mx-auto" style={{ backgroundColor: accentColor }} />
          <div className="h-1 w-28 bg-neutral-300 rounded mx-auto" />
        </div>
      ) : layoutType === 'technical' ? (
        <div className="flex justify-between items-start gap-2">
          <div className="space-y-1">
            <div className="h-2 w-16 rounded" style={{ backgroundColor: accentColor }} />
            <div className="h-1 w-12 bg-neutral-300 rounded" />
          </div>
          <div className="space-y-1 items-end flex flex-col">
            <div className="h-1 w-14 bg-neutral-300 rounded" />
            <div className="h-1 w-10 bg-neutral-200 rounded" />
          </div>
        </div>
      ) : (
        <div className="space-y-1">
          <div className="h-2 w-20 rounded" style={{ backgroundColor: accentColor }} />
          <div className="h-1 w-24 bg-neutral-300 rounded" />
        </div>
      )}
      <div className="h-[1px] w-full" style={{ backgroundColor: accentColor }} />
      <div className="space-y-1">
        <div className="h-1.5 w-14 rounded bg-neutral-700" />
        <div className="h-1 w-full bg-neutral-200 rounded" />
        <div className="h-1 w-5/6 bg-neutral-200 rounded" />
      </div>
    </div>
  );
}

export default function DocumentGeneratorStudio({
  resumeRecord,
  onResumeUpdated,
  onBack,
  onBackToEditor,
}) {
  const navigate = useNavigate();
  const resumeId = resumeRecord?.id;
  const initialFmt = resumeRecord?.edited_resume?.formatting || {};
  const initialOrder =
    resumeRecord?.edited_resume?.section_order?.length > 0
      ? resumeRecord.edited_resume.section_order
      : [...DEFAULT_SECTION_ORDER];

  // 5 Screens: 'templates' | 'customize' | 'preview' | 'status' | 'download'
  const [screen, setScreen] = useState('templates');
  const [templates, setTemplates] = useState([]);
  const [loadingTemplates, setLoadingTemplates] = useState(true);

  const [formatting, setFormatting] = useState(() => ({
    template_id: initialFmt.template_id || 'technical-developer',
    page_size: 'A4',
    margin_size: initialFmt.margin_size || 'standard',
    header_spacing: initialFmt.header_spacing || 'normal',
    footer_spacing: initialFmt.footer_spacing || 'normal',
    font_family: initialFmt.font_family || 'inter',
    font_size: initialFmt.font_size || 'standard',
    heading_size: initialFmt.heading_size || 'standard',
    line_spacing: initialFmt.line_spacing || 'normal',
    text_alignment: initialFmt.text_alignment || 'left',
    accent_color: initialFmt.accent_color || '#EA580C',
    heading_style: initialFmt.heading_style || 'uppercase',
    divider_style: initialFmt.divider_style || 'line',
    bullet_style: initialFmt.bullet_style || 'disc',
    header_design: initialFmt.header_design || 'left',
    section_spacing: initialFmt.section_spacing || 'normal',
    hidden_sections: Array.isArray(initialFmt.hidden_sections) ? initialFmt.hidden_sections : [],
    show_page_numbers: initialFmt.show_page_numbers !== false,
  }));
  const [sectionOrder, setSectionOrder] = useState(initialOrder);

  const [previewData, setPreviewData] = useState(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [currentPageIdx, setCurrentPageIdx] = useState(0);
  const [zoomPct, setZoomPct] = useState(100);

  const [genStatus, setGenStatus] = useState({ status: 'idle', stages: [], error: null });
  const [generatedDocs, setGeneratedDocs] = useState([]);
  const [activeDoc, setActiveDoc] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [savingCustom, setSavingCustom] = useState(false);
  const [downloadingFmt, setDownloadingFmt] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');

  const pollRef = useRef(null);

  const stopPolling = () => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  useEffect(() => {
    let mounted = true;
    const loadInitial = async () => {
      try {
        const [tpls, docs] = await Promise.all([
          resumeApi.getTemplates(),
          resumeApi.listGeneratedDocuments(resumeId),
        ]);
        if (!mounted) return;
        setTemplates(Array.isArray(tpls) ? tpls : []);
        const docList = Array.isArray(docs) ? docs : [];
        setGeneratedDocs(docList);
        if (docList.length > 0) setActiveDoc(docList[0]);
      } catch (err) {
        if (mounted) setErrorMsg(err.message || 'Unable to load templates.');
      } finally {
        if (mounted) setLoadingTemplates(false);
      }
    };
    if (resumeId) loadInitial();
    return () => {
      mounted = false;
      stopPolling();
    };
  }, [resumeId]);

  const handleSelectTemplate = (tpl, applyRecommendedOrder = true) => {
    setFormatting((prev) => ({
      ...prev,
      template_id: tpl.template_id,
      font_family: tpl.default_font_family || prev.font_family,
      accent_color: tpl.default_accent_color || prev.accent_color,
      header_design: tpl.header_design || prev.header_design,
      heading_style: tpl.heading_style || prev.heading_style,
      divider_style: tpl.divider_style || prev.divider_style,
      bullet_style: tpl.bullet_style || prev.bullet_style,
      section_spacing: tpl.section_spacing || prev.section_spacing,
    }));
    if (applyRecommendedOrder && Array.isArray(tpl.recommended_section_order) && tpl.recommended_section_order.length > 0) {
      setSectionOrder([...tpl.recommended_section_order]);
    }
    setNoticeMsg(`Selected "${tpl.name}" template.`);
  };

  const handleSaveCustomization = async () => {
    setSavingCustom(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const updated = await resumeApi.saveCustomization(resumeId, {
        formatting,
        section_order: sectionOrder,
      });
      if (onResumeUpdated) onResumeUpdated(updated);
      setNoticeMsg('Template and customization settings saved to MongoDB.');
    } catch (err) {
      setErrorMsg(err.message || 'Failed to save customization settings.');
    } finally {
      setSavingCustom(false);
    }
  };

  const loadLivePreview = useCallback(async () => {
    setLoadingPreview(true);
    setErrorMsg('');
    try {
      const res = await resumeApi.previewLiveDocument(resumeId, {
        formatting,
        section_order: sectionOrder,
      });
      setPreviewData(res);
      setCurrentPageIdx(0);
      setScreen('preview');
    } catch (err) {
      setErrorMsg(err.message || 'Failed to render multi-page preview.');
    } finally {
      setLoadingPreview(false);
    }
  }, [resumeId, formatting, sectionOrder]);

  const handleGenerateDocuments = async () => {
    setGenerating(true);
    setErrorMsg('');
    setNoticeMsg('');
    setScreen('status');

    stopPolling();
    pollRef.current = setInterval(async () => {
      try {
        const st = await resumeApi.getGenerationStatus(resumeId);
        setGenStatus(st);
      } catch {
        // ignore transient poll error
      }
    }, 500);

    try {
      const created = await resumeApi.generateDocument(resumeId, {
        formatting,
        section_order: sectionOrder,
      });
      stopPolling();
      const latestSt = await resumeApi.getGenerationStatus(resumeId).catch(() => null);
      if (latestSt) setGenStatus(latestSt);
      setActiveDoc(created);
      setGeneratedDocs((prev) => [created, ...prev.filter((d) => d.document_id !== created.document_id)]);
      setScreen('download');
    } catch (err) {
      stopPolling();
      const latestSt = await resumeApi.getGenerationStatus(resumeId).catch(() => null);
      if (latestSt) setGenStatus(latestSt);
      setErrorMsg(err.message || 'Document generation encountered an error.');
    } finally {
      setGenerating(false);
    }
  };

  const handlePreviewStoredDoc = async (docMeta) => {
    setLoadingPreview(true);
    setErrorMsg('');
    try {
      const prevRes = await resumeApi.getGeneratedDocumentPreview(resumeId, docMeta.document_id);
      setPreviewData(prevRes);
      setCurrentPageIdx(0);
      setScreen('preview');
    } catch (err) {
      setErrorMsg(err.message || 'Could not load stored PDF preview.');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleDownload = async (docMeta, fmtType) => {
    setDownloadingFmt(`${docMeta.document_id}:${fmtType}`);
    setErrorMsg('');
    try {
      const fallback = fmtType === 'pdf' ? docMeta.pdf_filename : docMeta.docx_filename;
      await resumeApi.downloadGeneratedFile(resumeId, docMeta.document_id, fmtType, fallback);
    } catch (err) {
      setErrorMsg(err.message || `Download (${fmtType.toUpperCase()}) failed.`);
    } finally {
      setDownloadingFmt(null);
    }
  };

  const moveOrder = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= sectionOrder.length) return;
    const next = [...sectionOrder];
    [next[idx], next[target]] = [next[target], next[idx]];
    setSectionOrder(next);
  };

  const toggleSectionVisibility = (secKey) => {
    setFormatting((prev) => {
      const hidden = prev.hidden_sections || [];
      const exists = hidden.includes(secKey);
      return {
        ...prev,
        hidden_sections: exists ? hidden.filter((k) => k !== secKey) : [...hidden, secKey],
      };
    });
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="w-full max-w-5xl mx-auto bg-white text-[#111827] rounded-2xl border border-neutral-200 shadow-sm p-4 sm:p-8 space-y-6 font-['Inter',sans-serif] overflow-x-hidden"
    >
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F3F4F6] hover:bg-neutral-200 text-xs font-semibold text-[#1F2937] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Resumes</span>
            </button>
          )}
          {onBackToEditor && (
            <button
              type="button"
              onClick={onBackToEditor}
              className="px-3 py-2 rounded-xl bg-white border border-neutral-300 hover:bg-neutral-100 text-xs font-semibold text-[#111827] cursor-pointer"
            >
              AI Editor
            </button>
          )}
        </div>

        <span className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full bg-orange-50 text-[#EA580C] border border-orange-200">
          Phase 5 • PDF / DOCX Export Studio
        </span>
      </div>

      {/* 5-Screen Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 pb-3 border-b border-neutral-200">
        {[
          { id: 'templates', label: '1. Templates' },
          { id: 'customize', label: '2. Customize' },
          { id: 'preview', label: '3. Multi-Page Preview', onClick: () => (previewData ? setScreen('preview') : loadLivePreview()) },
          { id: 'status', label: '4. Generation Status' },
          { id: 'download', label: `5. Download Center${generatedDocs.length ? ` (${generatedDocs.length})` : ''}` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={tab.onClick || (() => setScreen(tab.id))}
            className={`px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
              screen === tab.id
                ? 'bg-[#F97316] text-white'
                : 'bg-[#F3F4F6] text-[#374151] hover:bg-neutral-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}
      {noticeMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{noticeMsg}</span>
        </div>
      )}

      {/* ── SCREEN 1: TEMPLATE SELECTION (6 DISTINCT TEMPLATES) ────────────── */}
      {screen === 'templates' && (
        <div className="space-y-5">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#111827]">
              Choose Your Resume Template
            </h1>
            <p className="text-xs sm:text-sm text-[#4B5563] mt-0.5">
              6 structurally distinct templates that scale cleanly across 1 to 10+ pages in both PDF and editable DOCX.
            </p>
          </div>

          {loadingTemplates ? (
            <div className="py-10 text-center">
              <Loader2 className="w-6 h-6 animate-spin text-[#F97316] mx-auto" />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {templates.map((tpl) => {
                const selected = formatting.template_id === tpl.template_id;
                return (
                  <div
                    key={tpl.template_id}
                    className={`p-4 rounded-2xl border flex flex-col justify-between gap-3 transition-all ${
                      selected
                        ? 'bg-orange-50/40 border-[#F97316] shadow-xs'
                        : 'bg-[#F8F9FA] border-neutral-200 hover:border-neutral-300'
                    }`}
                  >
                    <div className="space-y-2.5">
                      <TemplateThumbnail
                        layoutType={tpl.preview_layout}
                        accentColor={tpl.default_accent_color}
                      />
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-bold text-[#111827]">{tpl.name}</h3>
                        {tpl.ats_friendly && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 shrink-0">
                            ATS-Friendly
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#4B5563] leading-relaxed">{tpl.description}</p>
                      <p className="text-[11px] text-[#6B7280]">
                        <strong>Best for:</strong> {tpl.best_for}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSelectTemplate(tpl, true)}
                      className={`w-full py-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        selected
                          ? 'bg-[#F97316] text-white'
                          : 'bg-white hover:bg-neutral-100 border border-neutral-300 text-[#111827]'
                      }`}
                    >
                      {selected && <Check className="w-3.5 h-3.5" />}
                      <span>{selected ? 'Selected' : 'Select Template'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex flex-col sm:flex-row justify-between gap-3 pt-2 border-t border-neutral-200">
            <button
              type="button"
              onClick={() => setScreen('customize')}
              className="px-5 py-3 rounded-xl bg-[#F3F4F6] hover:bg-neutral-200 text-xs sm:text-sm font-semibold text-[#111827] inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Sliders className="w-4 h-4 text-[#F97316]" />
              <span>Customize Layout &amp; Section Order →</span>
            </button>
            <button
              type="button"
              onClick={loadLivePreview}
              disabled={loadingPreview}
              className="px-6 py-3 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {loadingPreview ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />}
              <span>Preview Generated Pages →</span>
            </button>
          </div>
        </div>
      )}

      {/* ── SCREEN 2: CUSTOMIZE RESUME ─────────────────────────────────────── */}
      {screen === 'customize' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-[#111827]">Customize Resume</h1>
              <p className="text-xs sm:text-sm text-[#4B5563]">
                Adjust typography, spacing, visual hierarchy, margins, and section order with guaranteed readable bounds.
              </p>
            </div>
            <button
              type="button"
              disabled={savingCustom}
              onClick={handleSaveCustomization}
              className="px-4 py-2.5 rounded-xl bg-[#F3F4F6] hover:bg-neutral-200 text-xs font-semibold text-[#111827] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {savingCustom ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5 text-[#F97316]" />}
              <span>Save Settings</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Page & Typography Settings */}
            <div className="p-4 rounded-2xl bg-[#F8F9FA] border border-neutral-200 space-y-3">
              <h2 className="text-sm font-bold text-[#111827]">Page &amp; Typography</h2>
              <div className="grid grid-cols-2 gap-3">
                {[
                  ['font_family', 'Font Family', [['inter', 'Inter / Sans'], ['roboto', 'Roboto / Arial'], ['georgia', 'Georgia Serif'], ['merriweather', 'Merriweather Serif'], ['mono', 'Monospace']]],
                  ['font_size', 'Body Font Size', [['compact', 'Compact'], ['standard', 'Standard'], ['relaxed', 'Relaxed']]],
                  ['heading_size', 'Heading Size', [['compact', 'Compact'], ['standard', 'Standard'], ['large', 'Large']]],
                  ['line_spacing', 'Line Spacing', [['compact', 'Compact'], ['normal', 'Normal'], ['relaxed', 'Relaxed']]],
                  ['margin_size', 'A4 Margins', [['narrow', 'Narrow (0.45")'], ['standard', 'Standard (0.62")'], ['wide', 'Wide (0.80")']]],
                  ['text_alignment', 'Alignment', [['left', 'Left Aligned'], ['justify', 'Justified']]],
                  ['header_spacing', 'Header Spacing', [['compact', 'Compact'], ['normal', 'Normal'], ['spacious', 'Spacious']]],
                  ['footer_spacing', 'Footer Spacing', [['compact', 'Compact'], ['normal', 'Normal'], ['spacious', 'Spacious']]],
                ].map(([key, label, options]) => (
                  <div key={key}>
                    <label className="block text-[11px] font-semibold text-[#4B5563] mb-1">{label}</label>
                    <select
                      value={formatting[key]}
                      onChange={(e) => setFormatting((prev) => ({ ...prev, [key]: e.target.value }))}
                      className="w-full bg-white border border-neutral-300 rounded-xl px-2.5 py-2 text-xs text-[#111827]"
                    >
                      {options.map(([val, lbl]) => (
                        <option key={val} value={val}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-[#374151] pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formatting.show_page_numbers}
                  onChange={(e) =>
                    setFormatting((prev) => ({ ...prev, show_page_numbers: e.target.checked }))
                  }
                />
                <span>Include footer page numbering (Page X of Y)</span>
              </label>
            </div>

            {/* Visual Design */}
            <div className="p-4 rounded-2xl bg-[#F8F9FA] border border-neutral-200 space-y-3">
              <h2 className="text-sm font-bold text-[#111827]">Visual Design &amp; Spacing</h2>
              <div>
                <label className="block text-[11px] font-semibold text-[#4B5563] mb-1.5">
                  Accent Color
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {COLOR_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setFormatting((prev) => ({ ...prev, accent_color: hex }))}
                      className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                        formatting.accent_color.toUpperCase() === hex.toUpperCase()
                          ? 'border-[#F97316] scale-110'
                          : 'border-white'
                      }`}
                      style={{ backgroundColor: hex }}
                      title={hex}
                    />
                  ))}
                  <input
                    type="color"
                    value={formatting.accent_color}
                    onChange={(e) => setFormatting((prev) => ({ ...prev, accent_color: e.target.value }))}
                    className="w-8 h-7 rounded border border-neutral-300 cursor-pointer"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {[
                  ['header_design', 'Header Layout', [['centered', 'Centered'], ['left', 'Left Aligned'], ['split', 'Split Header']]],
                  ['heading_style', 'Section Heading', [['uppercase', 'UPPERCASE'], ['titlecase', 'Title Case'], ['accent-bar', 'Accent Bar']]],
                  ['divider_style', 'Dividers', [['line', 'Clean Line'], ['thick', 'Accent Thick'], ['subtle', 'Subtle Short'], ['none', 'None']]],
                  ['bullet_style', 'Bullet Style', [['disc', '• Disc'], ['square', '▪ Square'], ['hyphen', '- Hyphen'], ['chevron', '▸ Chevron']]],
                  ['section_spacing', 'Section Spacing', [['tight', 'Tight'], ['normal', 'Normal'], ['spacious', 'Spacious']]],
                ].map(([key, label, options]) => (
                  <div key={key}>
                    <label className="block text-[11px] font-semibold text-[#4B5563] mb-1">{label}</label>
                    <select
                      value={formatting[key]}
                      onChange={(e) => setFormatting((prev) => ({ ...prev, [key]: e.target.value }))}
                      className="w-full bg-white border border-neutral-300 rounded-xl px-2.5 py-2 text-xs text-[#111827]"
                    >
                      {options.map(([val, lbl]) => (
                        <option key={val} value={val}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Section Ordering & Visibility */}
          <div className="p-4 rounded-2xl bg-[#F8F9FA] border border-neutral-200 space-y-2.5">
            <h2 className="text-sm font-bold text-[#111827]">Section Order &amp; Visibility</h2>
            <p className="text-xs text-[#4B5563]">
              Reorder sections cleanly for fresher or experienced priorities, or toggle optional section visibility.
            </p>
            <div className="space-y-1.5">
              {sectionOrder.map((secKey, idx) => {
                const isHidden = (formatting.hidden_sections || []).includes(secKey);
                return (
                  <div
                    key={secKey}
                    className={`px-3 py-2 rounded-xl border bg-white flex items-center justify-between gap-2 ${
                      isHidden ? 'opacity-50 border-neutral-200' : 'border-neutral-200'
                    }`}
                  >
                    <span className="text-xs font-semibold text-[#111827]">
                      {idx + 1}. {SECTION_LABELS[secKey] || secKey}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => toggleSectionVisibility(secKey)}
                        className="p-1.5 rounded-lg bg-[#F8F9FA] border border-neutral-200 text-[#4B5563] hover:text-[#111827] cursor-pointer"
                        title={isHidden ? 'Show section' : 'Hide section'}
                      >
                        {isHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveOrder(idx, -1)}
                        className="p-1.5 rounded-lg bg-[#F8F9FA] border border-neutral-200 text-[#4B5563] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === sectionOrder.length - 1}
                        onClick={() => moveOrder(idx, 1)}
                        className="p-1.5 rounded-lg bg-[#F8F9FA] border border-neutral-200 text-[#4B5563] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row justify-between gap-3 pt-2 border-t border-neutral-200">
            <button
              type="button"
              onClick={loadLivePreview}
              disabled={loadingPreview}
              className="px-5 py-3 rounded-xl bg-[#F3F4F6] hover:bg-neutral-200 text-xs sm:text-sm font-semibold text-[#111827] inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {loadingPreview ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />}
              <span>Update Multi-Page Preview</span>
            </button>
            <button
              type="button"
              onClick={handleGenerateDocuments}
              disabled={generating}
              className="px-6 py-3 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>Generate Verified PDF &amp; DOCX →</span>
            </button>
          </div>
        </div>
      )}

      {/* ── SCREEN 3: LIVE MULTI-PAGE DOCUMENT PREVIEW ─────────────────────── */}
      {screen === 'preview' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-xl font-bold text-[#111827]">Multi-Page Document Preview</h1>
              <p className="text-xs text-[#4B5563]">
                Rendered directly from the ReportLab PDF engine — matches your downloaded PDF page-for-page.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setScreen('customize')}
              className="px-3.5 py-2 rounded-xl bg-[#F3F4F6] hover:bg-neutral-200 text-xs font-semibold text-[#111827] cursor-pointer"
            >
              Edit Customization
            </button>
          </div>

          {loadingPreview ? (
            <div className="py-16 text-center space-y-3 bg-[#F8F9FA] rounded-2xl border border-neutral-200">
              <Loader2 className="w-7 h-7 animate-spin text-[#F97316] mx-auto" />
              <p className="text-xs text-[#4B5563]">Rendering real A4 pages via PyMuPDF...</p>
            </div>
          ) : !previewData?.pages?.length ? (
            <div className="p-10 text-center bg-[#F8F9FA] rounded-2xl border border-neutral-200 space-y-3">
              <p className="text-sm text-[#4B5563]">Click below to render multi-page preview.</p>
              <button
                type="button"
                onClick={loadLivePreview}
                className="px-5 py-2.5 rounded-xl bg-[#F97316] text-white text-xs font-semibold cursor-pointer"
              >
                Render Live Pages
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Mobile & Desktop Toolbar: Page Nav + Zoom Controls */}
              <div className="p-3 rounded-xl bg-[#F8F9FA] border border-neutral-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={currentPageIdx === 0}
                    onClick={() => setCurrentPageIdx((i) => Math.max(0, i - 1))}
                    className="p-1.5 rounded-lg bg-white border border-neutral-300 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="text-xs font-semibold px-2">
                    Page {currentPageIdx + 1} of {previewData.page_count}
                  </span>
                  <button
                    type="button"
                    disabled={currentPageIdx >= previewData.pages.length - 1}
                    onClick={() => setCurrentPageIdx((i) => Math.min(previewData.pages.length - 1, i + 1))}
                    className="p-1.5 rounded-lg bg-white border border-neutral-300 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setZoomPct((z) => Math.max(60, z - 15))}
                    className="p-1.5 rounded-lg bg-white border border-neutral-300 cursor-pointer"
                    title="Zoom Out"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-xs font-mono w-11 text-center">{zoomPct}%</span>
                  <button
                    type="button"
                    onClick={() => setZoomPct((z) => Math.min(160, z + 15))}
                    className="p-1.5 rounded-lg bg-white border border-neutral-300 cursor-pointer"
                    title="Zoom In"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Scrollable Zoomable Rendered PDF Page */}
              <div className="p-3 sm:p-6 rounded-2xl bg-[#F3F4F6] border border-neutral-200 overflow-auto max-h-[70vh] flex justify-center">
                <img
                  src={previewData.pages[currentPageIdx]}
                  alt={`Resume Page ${currentPageIdx + 1}`}
                  style={{ width: `${zoomPct}%`, maxWidth: '820px' }}
                  className="rounded-lg shadow-md border border-neutral-300 bg-white h-auto object-contain"
                />
              </div>
            </div>
          )}

          <div className="flex justify-end pt-2 border-t border-neutral-200">
            <button
              type="button"
              onClick={handleGenerateDocuments}
              disabled={generating}
              className="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>Generate Verified PDF &amp; DOCX →</span>
            </button>
          </div>
        </div>
      )}

      {/* ── SCREEN 4: GENERATION STATUS ────────────────────────────────────── */}
      {screen === 'status' && (
        <div className="space-y-5">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#111827]">
              Generating Resume Documents
            </h1>
            <p className="text-xs sm:text-sm text-[#4B5563]">
              Generating A4 PDF + editable DOCX and verifying content completeness across all pages.
            </p>
          </div>

          <div className="space-y-2.5">
            {(genStatus.stages || []).map((st) => (
              <div
                key={st.key}
                className={`p-4 rounded-xl border flex items-start gap-3 ${
                  st.status === 'in_progress'
                    ? 'bg-orange-50/70 border-orange-200'
                    : st.status === 'completed'
                    ? 'bg-[#F8F9FA] border-emerald-200'
                    : st.status === 'failed'
                    ? 'bg-red-50 border-red-200'
                    : 'bg-[#F8F9FA] border-neutral-200'
                }`}
              >
                <div className="mt-0.5 shrink-0">
                  {st.status === 'in_progress' ? (
                    <Loader2 className="w-4 h-4 text-[#F97316] animate-spin" />
                  ) : st.status === 'completed' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  ) : st.status === 'failed' ? (
                    <AlertCircle className="w-4 h-4 text-red-600" />
                  ) : (
                    <div className="w-4 h-4 rounded-full border-2 border-neutral-300" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#111827]">{st.label}</span>
                    <span className="text-[11px] font-mono uppercase text-[#6B7280]">{st.status}</span>
                  </div>
                  {st.detail && <p className="text-xs text-[#4B5563] mt-0.5">{st.detail}</p>}
                </div>
              </div>
            ))}
          </div>

          {genStatus.status === 'failed' && (
            <button
              type="button"
              onClick={handleGenerateDocuments}
              className="px-5 py-3 rounded-xl bg-[#F97316] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Retry Generation</span>
            </button>
          )}
        </div>
      )}

      {/* ── SCREEN 5: DOWNLOAD CENTER & VERSION HISTORY ────────────────────── */}
      {screen === 'download' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-[#111827]">Download Center</h1>
              <p className="text-xs sm:text-sm text-[#4B5563]">
                Verified multi-page PDF and editable Microsoft Word DOCX files linked to your resume versions.
              </p>
            </div>
            <button
              type="button"
              onClick={handleGenerateDocuments}
              disabled={generating}
              className="px-4 py-2.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
              <span>Regenerate Documents</span>
            </button>
          </div>

          {!activeDoc ? (
            <div className="p-8 rounded-2xl bg-[#F8F9FA] border border-dashed border-neutral-300 text-center space-y-3">
              <p className="text-sm font-medium text-[#374151]">
                No generated documents yet. Click &ldquo;Generate Verified PDF &amp; DOCX&rdquo; to create your first version.
              </p>
              <button
                type="button"
                onClick={handleGenerateDocuments}
                className="px-5 py-3 rounded-xl bg-[#F97316] text-white text-xs font-semibold cursor-pointer"
              >
                Generate Verified PDF &amp; DOCX
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Verification Report Banner */}
              <div
                className={`p-4 sm:p-5 rounded-2xl border space-y-2 ${
                  activeDoc.verification_status === 'verified'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-amber-50 border-amber-200 text-amber-950'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-bold flex items-center gap-2">
                    {activeDoc.verification_status === 'verified' ? (
                      <ShieldCheck className="w-5 h-5 text-emerald-600" />
                    ) : (
                      <AlertTriangle className="w-5 h-5 text-amber-600" />
                    )}
                    <span>
                      {activeDoc.verification_status === 'verified'
                        ? 'Content Preservation Verified (100% Approved Content Checked)'
                        : 'Verification Warning: Missing or Truncated Items Flagged'}
                    </span>
                  </span>
                  <span className="text-xs font-mono">
                    {activeDoc.page_count} Page(s) • Version {activeDoc.resume_version}
                  </span>
                </div>

                {activeDoc.verification_report && (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1 text-xs">
                    <div>
                      Checked: <strong>{activeDoc.verification_report.total_checked_items}</strong>
                    </div>
                    <div>
                      Included: <strong>{activeDoc.verification_report.successfully_included_count}</strong>
                    </div>
                    <div>
                      Reformatted: <strong>{activeDoc.verification_report.formatting_changed_count}</strong>
                    </div>
                    <div>
                      Missing: <strong>{activeDoc.verification_report.missing_count}</strong>
                    </div>
                    <div>
                      DOCX Editable: <strong>{activeDoc.verification_report.docx_editable ? 'Yes' : 'No'}</strong>
                    </div>
                  </div>
                )}

                {activeDoc.verification_report?.issues?.length > 0 && (
                  <ul className="list-disc pl-5 text-xs text-red-800 space-y-0.5 pt-1">
                    {activeDoc.verification_report.issues.map((iss, idx) => (
                      <li key={idx}>{iss}</li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Active Download Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-5 rounded-2xl bg-[#F8F9FA] border border-neutral-200 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-mono uppercase text-[#EA580C]">PDF Document (A4)</span>
                      <h3 className="text-sm font-bold text-[#111827] break-all">{activeDoc.pdf_filename}</h3>
                      <p className="text-xs text-[#6B7280] mt-0.5">
                        {activeDoc.page_count} page(s) • {(activeDoc.pdf_size_bytes / 1024).toFixed(1)} KB • Selectable text &amp; clickable links
                      </p>
                    </div>
                    <FileText className="w-6 h-6 text-[#F97316] shrink-0" />
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handlePreviewStoredDoc(activeDoc)}
                      className="flex-1 py-2.5 rounded-xl bg-white hover:bg-neutral-100 border border-neutral-300 text-xs font-semibold text-[#111827] inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Preview</span>
                    </button>
                    <button
                      type="button"
                      disabled={downloadingFmt === `${activeDoc.document_id}:pdf`}
                      onClick={() => handleDownload(activeDoc, 'pdf')}
                      className="flex-1 py-2.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download PDF</span>
                    </button>
                  </div>
                </div>

                <div className="p-5 rounded-2xl bg-[#F8F9FA] border border-neutral-200 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-mono uppercase text-[#EA580C]">Word Document (.docx)</span>
                      <h3 className="text-sm font-bold text-[#111827] break-all">{activeDoc.docx_filename}</h3>
                      <p className="text-xs text-[#6B7280] mt-0.5">
                        Editable headings, bullets &amp; hyperlinks • {(activeDoc.docx_size_bytes / 1024).toFixed(1)} KB
                      </p>
                    </div>
                    <FileSpreadsheet className="w-6 h-6 text-[#1E3A8A] shrink-0" />
                  </div>
                  <button
                    type="button"
                    disabled={downloadingFmt === `${activeDoc.document_id}:docx`}
                    onClick={() => handleDownload(activeDoc, 'docx')}
                    className="w-full py-2.5 rounded-xl bg-[#111827] hover:bg-neutral-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Editable DOCX</span>
                  </button>
                </div>
              </div>

              {/* Next Journey Step CTA */}
              <div className="p-4 sm:p-5 rounded-2xl bg-[#111827] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold">Your professional resume is ready!</h3>
                  <p className="text-xs text-neutral-300 mt-0.5">
                    Use your latest saved resume to discover AI-matched jobs and internships without re-uploading.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/student/opportunities')}
                  className="px-4 py-2.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Find Matching Jobs &amp; Internships</span>
                </button>
              </div>

              {/* Generated Version History */}
              {generatedDocs.length > 0 && (
                <div className="space-y-2.5 pt-2 border-t border-neutral-200">
                  <h3 className="text-sm font-bold text-[#111827] flex items-center gap-1.5">
                    <History className="w-4 h-4 text-[#F97316]" />
                    <span>Generated Document Versions ({generatedDocs.length})</span>
                  </h3>
                  <div className="space-y-2">
                    {generatedDocs.map((gd) => (
                      <div
                        key={gd.document_id}
                        className="p-3 rounded-xl bg-[#F8F9FA] border border-neutral-200 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-[#111827]">
                            {gd.resume_version} • Template: {gd.template_id} ({gd.page_count} pg)
                          </p>
                          <p className="text-[11px] text-[#6B7280]">
                            {new Date(gd.created_at).toLocaleString()} • Status: {gd.verification_status}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handlePreviewStoredDoc(gd)}
                            className="px-2.5 py-1.5 rounded-lg bg-white border border-neutral-300 text-[11px] font-semibold cursor-pointer"
                          >
                            Preview
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownload(gd, 'pdf')}
                            className="px-2.5 py-1.5 rounded-lg bg-white border border-neutral-300 text-[11px] font-semibold cursor-pointer"
                          >
                            PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownload(gd, 'docx')}
                            className="px-2.5 py-1.5 rounded-lg bg-white border border-neutral-300 text-[11px] font-semibold cursor-pointer"
                          >
                            DOCX
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </motion.div>
  );
}
