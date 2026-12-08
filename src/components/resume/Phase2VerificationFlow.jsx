import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Loader2,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  FileSearch,
  ShieldCheck,
  Edit3,
  Check,
  Eye,
  FileText,
  FolderPlus,
} from 'lucide-react';
import { resumeApi } from '../../services/resumeApi';

const ASSIGNABLE_SECTIONS = [
  { value: 'summary', label: 'Professional Summary' },
  { value: 'work_experience', label: 'Work Experience' },
  { value: 'internships', label: 'Internships' },
  { value: 'projects', label: 'Projects' },
  { value: 'education', label: 'Education' },
  { value: 'technical_skills', label: 'Technical Skills' },
  { value: 'soft_skills', label: 'Soft Skills' },
  { value: 'certifications', label: 'Certifications' },
  { value: 'additional_info', label: 'Additional Information' },
];

const STATUS_BADGE = {
  verified: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  preserved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  reworded: 'bg-sky-50 text-sky-800 border-sky-200',
  needs_review: 'bg-amber-50 text-amber-800 border-amber-200',
  ambiguous: 'bg-amber-50 text-amber-800 border-amber-200',
  unclassified: 'bg-orange-50 text-orange-800 border-orange-200',
  missing: 'bg-red-50 text-red-800 border-red-200',
  unreadable: 'bg-rose-50 text-rose-800 border-rose-200',
  potentially_duplicated: 'bg-neutral-100 text-neutral-800 border-neutral-300',
};

function VerificationBadge({ status, confidence }) {
  const cls = STATUS_BADGE[status] || 'bg-neutral-100 text-neutral-700 border-neutral-200';
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${cls}`}>
      <span className="capitalize">{(status || 'pending').replace(/_/g, ' ')}</span>
      {typeof confidence === 'number' && confidence > 0 && (
        <span className="font-mono opacity-85">• {confidence}%</span>
      )}
    </span>
  );
}

function SourceTracePanel({ sourcePage, sourceSection, sourceText, confidence, verificationStatus }) {
  const [open, setOpen] = useState(confidence > 0 && confidence < 70);
  if (!sourceText && !sourcePage) return null;

  return (
    <div className="mt-2.5 rounded-xl bg-[#F8F9FA] border border-neutral-200 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-3 py-2 flex items-center justify-between text-xs font-medium text-[#374151] hover:bg-neutral-100 cursor-pointer"
      >
        <span className="inline-flex items-center gap-1.5">
          <FileSearch className="w-3.5 h-3.5 text-[#F97316]" />
          <span>
            Source Trace: <strong>Page {sourcePage || 1}</strong>
            {sourceSection ? ` • ${sourceSection}` : ''}
          </span>
        </span>
        <span className="inline-flex items-center gap-2">
          <VerificationBadge status={verificationStatus} confidence={confidence} />
          {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </span>
      </button>
      {open && (
        <div className="px-3 pb-3 pt-1 border-t border-neutral-200 text-xs text-[#374151] space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
            Original Extracted Text (Page {sourcePage || 1})
          </p>
          <pre className="whitespace-pre-wrap font-mono text-[11.5px] bg-white p-2.5 rounded-lg border border-neutral-200 text-[#1F2937] leading-relaxed">
            {sourceText || 'No verbatim snippet captured.'}
          </pre>
        </div>
      )}
    </div>
  );
}

export default function Phase2VerificationFlow({ resumeRecord, onBack, onApproved }) {
  const resumeId = resumeRecord?.id;
  const [activeScreen, setActiveScreen] = useState(() => {
    const st = resumeRecord?.phase2_status;
    if (st === 'review_required' || st === 'completed') return 'overview';
    return 'progress';
  });

  const [statusData, setStatusData] = useState({
    phase2_status: resumeRecord?.phase2_status || 'pending',
    phase2_approved: Boolean(resumeRecord?.phase2_approved),
    provider_used: resumeRecord?.phase2_provider_used || null,
    chunk_count: 0,
    chunks_processed: 0,
    error: resumeRecord?.phase2_error || null,
    stages: resumeRecord?.phase2_stages || [],
  });

  const [parsedPayload, setParsedPayload] = useState(() =>
    resumeRecord?.phase2_parsed_data
      ? {
          parsed_data: resumeRecord.phase2_parsed_data,
          section_confidences: resumeRecord?.phase2_verification_report?.section_confidences || [],
          source_mapping: resumeRecord?.phase2_source_mapping || [],
          verification_report: resumeRecord?.phase2_verification_report || null,
        }
      : null
  );

  const [editableData, setEditableData] = useState(
    () => resumeRecord?.phase2_parsed_data || null
  );
  const [dirtyEdits, setDirtyEdits] = useState(false);

  const [loadingParse, setLoadingParse] = useState(false);
  const [savingEdits, setSavingEdits] = useState(false);
  const [approving, setApproving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');

  // Screen 4 collapsible section state
  const [expandedSections, setExpandedSections] = useState({
    personal_info: true,
    professional_summary: true,
    education: true,
    work_experience: true,
    internships: true,
    projects: true,
    skills: true,
    certifications: true,
    additional_information: true,
    custom_sections: true,
    uncategorized_content: true,
  });

  // Screen 5 missing/uncertain review controls
  const [assignSectionMap, setAssignSectionMap] = useState({});
  const [customTitleMap, setCustomTitleMap] = useState({});
  const [expandedOriginals, setExpandedOriginals] = useState({});

  const startedRef = useRef(false);
  const pollTimerRef = useRef(null);

  const stopPolling = () => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const loadParsedAndReport = useCallback(async () => {
    if (!resumeId) return;
    try {
      const parsedRes = await resumeApi.getPhase2Parsed(resumeId);
      setParsedPayload(parsedRes);
      setEditableData(parsedRes.parsed_data);
      setDirtyEdits(false);
    } catch {
      // ignore if not generated yet
    }
  }, [resumeId]);

  const runParsingNow = useCallback(
    async (isRetry = false) => {
      if (!resumeId) return;
      setLoadingParse(true);
      setErrorMsg('');
      setNoticeMsg('');
      setActiveScreen('progress');

      stopPolling();
      pollTimerRef.current = setInterval(async () => {
        try {
          const st = await resumeApi.getPhase2ParseStatus(resumeId);
          setStatusData(st);
        } catch {
          // ignore transient poll errors
        }
      }, 650);

      try {
        const res = isRetry
          ? await resumeApi.retryPhase2Parse(resumeId)
          : await resumeApi.startPhase2Parse(resumeId);
        stopPolling();
        setStatusData(res);
        await loadParsedAndReport();
        if (res.phase2_status === 'review_required' || res.phase2_status === 'completed') {
          setActiveScreen('overview');
        }
      } catch (err) {
        stopPolling();
        try {
          const latestSt = await resumeApi.getPhase2ParseStatus(resumeId);
          setStatusData(latestSt);
        } catch {
          // ignore
        }
        setErrorMsg(err.message || 'AI parsing encountered an error.');
      } finally {
        setLoadingParse(false);
      }
    },
    [resumeId, loadParsedAndReport]
  );

  // Auto-load parsed data on mount or start Phase 2 if still pending
  useEffect(() => {
    if (!resumeId || startedRef.current) return;
    startedRef.current = true;

    const init = async () => {
      try {
        const st = await resumeApi.getPhase2ParseStatus(resumeId);
        setStatusData(st);
        if (st.phase2_status === 'review_required' || st.phase2_status === 'completed') {
          await loadParsedAndReport();
          setActiveScreen('overview');
        } else if (st.phase2_status === 'pending') {
          await runParsingNow(false);
        } else if (st.phase2_status === 'failed') {
          setErrorMsg(st.error || 'Previous AI parsing attempt failed. Click Retry below.');
          setActiveScreen('progress');
        }
      } catch {
        // Fallback to starting parse
        await runParsingNow(false);
      }
    };
    init();
    return () => stopPolling();
  }, [resumeId, loadParsedAndReport, runParsingNow]);

  const report = parsedPayload?.verification_report || null;
  const confidences = parsedPayload?.section_confidences || [];

  const reviewItems = useMemo(() => {
    const items = report?.items || [];
    return {
      missing: items.filter((i) => i.category === 'missing'),
      unclassified: items.filter((i) => i.category === 'unclassified'),
      ambiguous: items.filter((i) => i.category === 'ambiguous'),
      unreadable: items.filter((i) => i.category === 'unreadable'),
      duplicates: items.filter((i) => i.category === 'potentially_duplicated'),
    };
  }, [report]);

  const totalPendingReviewCount =
    reviewItems.missing.length +
    reviewItems.unclassified.length +
    reviewItems.ambiguous.length +
    reviewItems.unreadable.length +
    reviewItems.duplicates.length;

  const handleSaveParsedEdits = async () => {
    if (!editableData) return;
    setSavingEdits(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const updated = await resumeApi.updatePhase2Parsed(resumeId, {
        parsed_data: editableData,
        resolutions: [],
      });
      setParsedPayload(updated);
      setEditableData(updated.parsed_data);
      setDirtyEdits(false);
      setNoticeMsg('Parsed edits saved and content verification coverage recalculated.');
    } catch (err) {
      setErrorMsg(err.message || 'Failed to save parsed edits.');
    } finally {
      setSavingEdits(false);
    }
  };

  const handleResolveItem = async (item, action) => {
    setSavingEdits(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const resolution = {
        item_id: item.item_id,
        action,
        target_section:
          action === 'assign_section'
            ? assignSectionMap[item.item_id] || 'additional_info'
            : undefined,
        custom_section_title:
          action === 'keep_custom_section'
            ? customTitleMap[item.item_id] || item.detected_section || 'Custom Section'
            : undefined,
      };
      const updated = await resumeApi.updatePhase2Parsed(resumeId, {
        parsed_data: dirtyEdits ? editableData : undefined,
        resolutions: [resolution],
      });
      setParsedPayload(updated);
      setEditableData(updated.parsed_data);
      setDirtyEdits(false);
      setNoticeMsg('Item resolved and coverage report updated.');
    } catch (err) {
      setErrorMsg(err.message || 'Failed to apply resolution.');
    } finally {
      setSavingEdits(false);
    }
  };

  const handleApprove = async () => {
    setApproving(true);
    setErrorMsg('');
    try {
      const approvedResume = await resumeApi.approvePhase2Parsed(resumeId, {
        parsed_data: dirtyEdits ? editableData : undefined,
        confirm_review_acknowledged: true,
      });
      if (onApproved) onApproved(approvedResume);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to approve parsed resume.');
    } finally {
      setApproving(false);
    }
  };

  const toggleSection = (key) =>
    setExpandedSections((prev) => ({ ...prev, [key]: !prev[key] }));

  const mutateEditable = (updater) => {
    setEditableData((prev) => (prev ? updater(prev) : prev));
    setDirtyEdits(true);
    setNoticeMsg('');
  };

  const pagesMap = useMemo(() => {
    const map = {};
    for (const p of resumeRecord?.pages || []) {
      map[p.page_number] = p.text;
    }
    return map;
  }, [resumeRecord]);

  const isReviewReady = Boolean(parsedPayload && editableData);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="w-full max-w-4xl mx-auto bg-white text-[#111827] rounded-2xl border border-neutral-200 shadow-sm p-4 sm:p-8 space-y-6 font-['Inter',sans-serif]"
    >
      {/* Top Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F3F4F6] hover:bg-neutral-200 text-xs font-semibold text-[#1F2937] cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Resumes</span>
          </button>
        )}

        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full bg-orange-50 text-[#EA580C] border border-orange-200">
            Phase 2 • AI Parsing & Verification
          </span>
          {statusData.phase2_approved && (
            <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
              Approved
            </span>
          )}
        </div>
      </div>

      {/* Screen Switcher Tabs once Parsed */}
      {isReviewReady && activeScreen !== 'progress' && (
        <div className="flex flex-wrap gap-1.5 pb-3 border-b border-neutral-200">
          {[
            { id: 'overview', label: '1. Overview' },
            { id: 'verification', label: '2. Coverage Report' },
            { id: 'preview', label: '3. Parsed Resume' },
            {
              id: 'missing',
              label: `4. Missing & Review${totalPendingReviewCount > 0 ? ` (${totalPendingReviewCount})` : ''}`,
            },
            { id: 'final', label: '5. Final Approval' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveScreen(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                activeScreen === tab.id
                  ? 'bg-[#F97316] text-white shadow-xs'
                  : 'bg-[#F3F4F6] text-[#374151] hover:bg-neutral-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {/* Notifications & Errors */}
      {errorMsg && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span className="flex-1">{errorMsg}</span>
        </div>
      )}
      {noticeMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{noticeMsg}</span>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════════ */}
      {/* SCREEN 1: AI PARSING PROGRESS                                        */}
      {/* ════════════════════════════════════════════════════════════════════ */}
      {activeScreen === 'progress' && (
        <div className="space-y-5">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111827]">
              Understanding Your Resume
            </h1>
            <p className="text-sm text-[#4B5563]">
              Structuring every detail from Phase 1 and verifying content completeness against your original file.
            </p>
          </div>

          <div className="space-y-2.5">
            {(statusData.stages || []).map((stage) => {
              const isDone = stage.status === 'completed';
              const isRunning = stage.status === 'in_progress';
              const isFail = stage.status === 'failed';
              return (
                <div
                  key={stage.key}
                  className={`p-4 rounded-xl border flex items-start gap-3 transition-colors ${
                    isRunning
                      ? 'bg-orange-50/70 border-orange-200'
                      : isDone
                      ? 'bg-[#F8F9FA] border-emerald-200'
                      : isFail
                      ? 'bg-red-50 border-red-200'
                      : 'bg-[#F8F9FA] border-neutral-200'
                  }`}
                >
                  <div className="mt-0.5 shrink-0">
                    {isRunning ? (
                      <Loader2 className="w-4 h-4 text-[#F97316] animate-spin" />
                    ) : isDone ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    ) : isFail ? (
                      <AlertCircle className="w-4 h-4 text-red-600" />
                    ) : (
                      <div className="w-4 h-4 rounded-full border-2 border-neutral-300" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-[#111827]">{stage.label}</p>
                      <span className="text-[11px] font-mono uppercase text-[#6B7280]">
                        {stage.status.replace('_', ' ')}
                      </span>
                    </div>
                    {stage.detail && (
                      <p className="text-xs text-[#4B5563] mt-0.5">{stage.detail}</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {statusData.chunk_count > 0 && (
            <p className="text-xs font-mono text-[#6B7280]">
              Document chunks processed: {statusData.chunks_processed} / {statusData.chunk_count}
              {statusData.provider_used ? ` • Provider: ${statusData.provider_used}` : ''}
            </p>
          )}

          {(statusData.phase2_status === 'failed' || (!loadingParse && errorMsg)) && (
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => runParsingNow(true)}
                className="px-5 py-3 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-semibold text-sm inline-flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Retry AI Parsing (Keep Phase 1 Extraction)</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════════ */}
      {/* SCREEN 2: PARSING OVERVIEW                                           */}
      {/* ════════════════════════════════════════════════════════════════════ */}
      {isReviewReady && activeScreen === 'overview' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-[#111827]">Parsing Overview</h1>
              <p className="text-xs sm:text-sm text-[#4B5563] mt-0.5">
                Real section counts and validation-backed confidence signals from your extracted document.
              </p>
            </div>
            {parsedPayload.phase2_provider_used && (
              <span className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-[#F8F9FA] border border-neutral-200 text-[#4B5563]">
                AI: {parsedPayload.phase2_provider_used}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {confidences.map((sec) => (
              <div
                key={sec.section_key}
                className="p-4 rounded-2xl bg-[#F8F9FA] border border-neutral-200 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#111827]">{sec.label}</h3>
                  <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-white border border-neutral-200 text-[#111827]">
                    {sec.items_count} item{sec.items_count === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#4B5563]">Confidence Signal</span>
                  <span
                    className={`font-bold ${
                      sec.confidence_percentage >= 80
                        ? 'text-emerald-700'
                        : sec.confidence_percentage >= 60
                        ? 'text-amber-700'
                        : 'text-[#6B7280]'
                    }`}
                  >
                    {sec.confidence_percentage > 0 ? `${sec.confidence_percentage}%` : '—'}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-neutral-200 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      sec.confidence_percentage >= 80
                        ? 'bg-emerald-500'
                        : sec.confidence_percentage >= 60
                        ? 'bg-amber-500'
                        : 'bg-[#F97316]'
                    }`}
                    style={{ width: `${sec.confidence_percentage}%` }}
                  />
                </div>
                {sec.signals?.length > 0 && (
                  <p className="text-[11px] text-[#6B7280] leading-snug">{sec.signals[0]}</p>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row justify-between gap-3 pt-2 border-t border-neutral-200">
            <button
              type="button"
              onClick={() => setActiveScreen('verification')}
              className="px-5 py-3 rounded-xl bg-[#F3F4F6] hover:bg-neutral-200 text-xs sm:text-sm font-semibold text-[#111827] cursor-pointer"
            >
              Inspect Content Coverage Report →
            </button>
            <button
              type="button"
              onClick={() => setActiveScreen('preview')}
              className="px-6 py-3 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs sm:text-sm font-semibold cursor-pointer"
            >
              Inspect &amp; Edit Parsed Resume →
            </button>
          </div>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════════ */}
      {/* SCREEN 3: CONTENT VERIFICATION DASHBOARD                             */}
      {/* ════════════════════════════════════════════════════════════════════ */}
      {isReviewReady && activeScreen === 'verification' && report && (
        <div className="space-y-6">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#111827]">
              Content Verification Dashboard
            </h1>
            <p className="text-xs sm:text-sm text-[#4B5563] mt-0.5">
              Item-by-item comparison between Phase 1 extracted resume content and structured output.
            </p>
          </div>

          {report.requires_manual_review && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs sm:text-sm flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">Manual Review Recommended</p>
                <p className="text-xs">
                  {totalPendingReviewCount} item(s) need confirmation or classification so nothing from your original resume is overlooked.
                </p>
              </div>
            </div>
          )}

          {/* Headline Coverage Bar */}
          <div className="p-5 rounded-2xl bg-[#F8F9FA] border border-neutral-200 space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-sm font-semibold text-[#111827]">
                Traceable Item Coverage
              </span>
              <span className="text-2xl font-bold text-[#F97316]">
                {report.content_coverage_percentage}%
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-neutral-200 overflow-hidden">
              <div
                className="h-full bg-[#F97316] rounded-full transition-all"
                style={{ width: `${Math.min(100, report.content_coverage_percentage)}%` }}
              />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 text-xs">
              <div>
                <span className="text-[#6B7280] block">Original Pages</span>
                <strong className="text-base text-[#111827]">{report.total_original_pages}</strong>
              </div>
              <div>
                <span className="text-[#6B7280] block">Extracted Words</span>
                <strong className="text-base text-[#111827]">{report.total_extracted_words}</strong>
              </div>
              <div>
                <span className="text-[#6B7280] block">Items Detected</span>
                <strong className="text-base text-[#111827]">{report.total_identified_items}</strong>
              </div>
              <div>
                <span className="text-[#6B7280] block">Structured Items</span>
                <strong className="text-base text-[#111827]">{report.total_successfully_parsed_items}</strong>
              </div>
            </div>
          </div>

          {/* 7 Verification Categories */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Preserved', count: report.preserved_count, cls: 'bg-emerald-50 border-emerald-200 text-emerald-900' },
              { label: 'Reworded', count: report.reworded_count, cls: 'bg-sky-50 border-sky-200 text-sky-900' },
              { label: 'Unclassified', count: report.unclassified_count, cls: 'bg-orange-50 border-orange-200 text-orange-900' },
              { label: 'Missing', count: report.missing_count, cls: 'bg-red-50 border-red-200 text-red-900' },
              { label: 'Ambiguous', count: report.ambiguous_count, cls: 'bg-amber-50 border-amber-200 text-amber-900' },
              { label: 'Unreadable', count: report.unreadable_count, cls: 'bg-rose-50 border-rose-200 text-rose-900' },
              { label: 'Potential Duplicates', count: report.potentially_duplicated_count, cls: 'bg-neutral-100 border-neutral-300 text-neutral-900' },
            ].map((cat) => (
              <div key={cat.label} className={`p-3.5 rounded-xl border ${cat.cls}`}>
                <span className="text-[11px] font-medium block opacity-85">{cat.label}</span>
                <span className="text-xl font-bold">{cat.count}</span>
              </div>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row justify-between gap-3 pt-2 border-t border-neutral-200">
            <button
              type="button"
              onClick={() => setActiveScreen('missing')}
              className="px-5 py-3 rounded-xl bg-[#F3F4F6] hover:bg-neutral-200 text-xs sm:text-sm font-semibold text-[#111827] cursor-pointer"
            >
              Review Missing &amp; Unclassified ({totalPendingReviewCount}) →
            </button>
            <button
              type="button"
              onClick={() => setActiveScreen('final')}
              className="px-6 py-3 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs sm:text-sm font-semibold cursor-pointer"
            >
              Continue to Final Approval →
            </button>
          </div>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════════ */}
      {/* SCREEN 4: PARSED RESUME PREVIEW & INLINE EDITING                     */}
      {/* ════════════════════════════════════════════════════════════════════ */}
      {isReviewReady && activeScreen === 'preview' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-[#111827]">Parsed Resume Preview</h1>
              <p className="text-xs sm:text-sm text-[#4B5563]">
                Edit any structured field and expand Source Trace on every item to verify original wording &amp; page.
              </p>
            </div>
            <button
              type="button"
              onClick={handleSaveParsedEdits}
              disabled={savingEdits}
              className="px-4 py-2.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {savingEdits ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              <span>{dirtyEdits ? 'Save Edits & Re-Verify' : 'Saved'}</span>
            </button>
          </div>

          {/* A. Personal Information */}
          <div className="rounded-2xl border border-neutral-200 overflow-hidden">
            <button
              type="button"
              onClick={() => toggleSection('personal_info')}
              className="w-full px-4 py-3 bg-[#F8F9FA] flex items-center justify-between text-sm font-bold text-[#111827] cursor-pointer"
            >
              <span>Personal Information</span>
              {expandedSections.personal_info ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {expandedSections.personal_info && (
              <div className="p-4 space-y-3 bg-white">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    ['full_name', 'Full Name'],
                    ['email', 'Email Address'],
                    ['phone', 'Phone Number'],
                    ['location', 'Location'],
                    ['headline', 'Headline'],
                    ['linkedin', 'LinkedIn URL'],
                    ['github', 'GitHub URL'],
                    ['portfolio', 'Portfolio URL'],
                  ].map(([field, label]) => (
                    <div key={field}>
                      <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">{label}</label>
                      <input
                        type="text"
                        value={editableData.personal_info?.[field] || ''}
                        placeholder="Not provided in original"
                        onChange={(e) =>
                          mutateEditable((prev) => ({
                            ...prev,
                            personal_info: { ...prev.personal_info, [field]: e.target.value || null },
                          }))
                        }
                        className="w-full bg-[#F8F9FA] border border-neutral-300 rounded-lg px-3 py-2 text-xs text-[#111827] outline-none focus:border-[#F97316]"
                      />
                    </div>
                  ))}
                </div>
                <SourceTracePanel
                  sourcePage={editableData.personal_info?.source_page}
                  sourceSection="Header"
                  sourceText={editableData.personal_info?.source_text}
                  confidence={editableData.personal_info?.confidence}
                  verificationStatus={editableData.personal_info?.verification_status}
                />
              </div>
            )}
          </div>

          {/* B. Professional Summary */}
          <div className="rounded-2xl border border-neutral-200 overflow-hidden">
            <button
              type="button"
              onClick={() => toggleSection('professional_summary')}
              className="w-full px-4 py-3 bg-[#F8F9FA] flex items-center justify-between text-sm font-bold text-[#111827] cursor-pointer"
            >
              <span>Professional Summary / Career Objective</span>
              {expandedSections.professional_summary ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {expandedSections.professional_summary && (
              <div className="p-4 space-y-3 bg-white">
                <textarea
                  rows={3}
                  value={
                    editableData.professional_summary?.professional_summary ||
                    editableData.professional_summary?.career_objective ||
                    ''
                  }
                  placeholder="No summary or career objective detected"
                  onChange={(e) =>
                    mutateEditable((prev) => ({
                      ...prev,
                      professional_summary: {
                        ...prev.professional_summary,
                        professional_summary: e.target.value || null,
                      },
                    }))
                  }
                  className="w-full bg-[#F8F9FA] border border-neutral-300 rounded-lg px-3 py-2 text-xs text-[#111827] outline-none focus:border-[#F97316]"
                />
                <SourceTracePanel
                  sourcePage={editableData.professional_summary?.source_page}
                  sourceSection={editableData.professional_summary?.source_section}
                  sourceText={editableData.professional_summary?.source_text}
                  confidence={editableData.professional_summary?.confidence}
                  verificationStatus={editableData.professional_summary?.verification_status}
                />
              </div>
            )}
          </div>

          {/* C. Education */}
          <div className="rounded-2xl border border-neutral-200 overflow-hidden">
            <button
              type="button"
              onClick={() => toggleSection('education')}
              className="w-full px-4 py-3 bg-[#F8F9FA] flex items-center justify-between text-sm font-bold text-[#111827] cursor-pointer"
            >
              <span>Education ({editableData.education?.length || 0})</span>
              {expandedSections.education ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {expandedSections.education && (
              <div className="p-4 space-y-4 bg-white">
                {editableData.education?.length === 0 && (
                  <p className="text-xs text-[#6B7280]">No education entries extracted.</p>
                )}
                {(editableData.education || []).map((edu, idx) => (
                  <div key={edu.id || idx} className="p-3.5 rounded-xl border border-neutral-200 space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={edu.institution || ''}
                        placeholder="College / University"
                        onChange={(e) =>
                          mutateEditable((prev) => {
                            const arr = [...prev.education];
                            arr[idx] = { ...arr[idx], institution: e.target.value || null };
                            return { ...prev, education: arr };
                          })
                        }
                        className="bg-[#F8F9FA] border border-neutral-300 rounded-lg px-3 py-2 text-xs text-[#111827]"
                      />
                      <input
                        type="text"
                        value={edu.degree || ''}
                        placeholder="Degree / Course"
                        onChange={(e) =>
                          mutateEditable((prev) => {
                            const arr = [...prev.education];
                            arr[idx] = { ...arr[idx], degree: e.target.value || null };
                            return { ...prev, education: arr };
                          })
                        }
                        className="bg-[#F8F9FA] border border-neutral-300 rounded-lg px-3 py-2 text-xs text-[#111827]"
                      />
                      <input
                        type="text"
                        value={edu.graduation_year || edu.end_date || ''}
                        placeholder="Graduation Year / End Date"
                        onChange={(e) =>
                          mutateEditable((prev) => {
                            const arr = [...prev.education];
                            arr[idx] = { ...arr[idx], end_date: e.target.value || null };
                            return { ...prev, education: arr };
                          })
                        }
                        className="bg-[#F8F9FA] border border-neutral-300 rounded-lg px-3 py-2 text-xs text-[#111827]"
                      />
                      <input
                        type="text"
                        value={edu.cgpa_or_percentage || ''}
                        placeholder="CGPA / Percentage"
                        onChange={(e) =>
                          mutateEditable((prev) => {
                            const arr = [...prev.education];
                            arr[idx] = { ...arr[idx], cgpa_or_percentage: e.target.value || null };
                            return { ...prev, education: arr };
                          })
                        }
                        className="bg-[#F8F9FA] border border-neutral-300 rounded-lg px-3 py-2 text-xs text-[#111827]"
                      />
                    </div>
                    <SourceTracePanel
                      sourcePage={edu.source_page}
                      sourceSection={edu.source_section}
                      sourceText={edu.source_text}
                      confidence={edu.confidence}
                      verificationStatus={edu.verification_status}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* D & E. Work Experience & Internships */}
          <div className="rounded-2xl border border-neutral-200 overflow-hidden">
            <button
              type="button"
              onClick={() => toggleSection('work_experience')}
              className="w-full px-4 py-3 bg-[#F8F9FA] flex items-center justify-between text-sm font-bold text-[#111827] cursor-pointer"
            >
              <span>
                Work Experience ({editableData.work_experience?.length || 0}) &amp; Internships ({editableData.internships?.length || 0})
              </span>
              {expandedSections.work_experience ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {expandedSections.work_experience && (
              <div className="p-4 space-y-4 bg-white">
                {(editableData.work_experience || []).map((exp, idx) => (
                  <div key={exp.id || idx} className="p-3.5 rounded-xl border border-neutral-200 space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        value={exp.job_title || ''}
                        placeholder="Job Title"
                        onChange={(e) =>
                          mutateEditable((prev) => {
                            const arr = [...prev.work_experience];
                            arr[idx] = { ...arr[idx], job_title: e.target.value || null };
                            return { ...prev, work_experience: arr };
                          })
                        }
                        className="bg-[#F8F9FA] border border-neutral-300 rounded-lg px-3 py-2 text-xs text-[#111827]"
                      />
                      <input
                        type="text"
                        value={exp.company_name || ''}
                        placeholder="Company Name"
                        onChange={(e) =>
                          mutateEditable((prev) => {
                            const arr = [...prev.work_experience];
                            arr[idx] = { ...arr[idx], company_name: e.target.value || null };
                            return { ...prev, work_experience: arr };
                          })
                        }
                        className="bg-[#F8F9FA] border border-neutral-300 rounded-lg px-3 py-2 text-xs text-[#111827]"
                      />
                      <input
                        type="text"
                        value={[exp.start_date, exp.end_date].filter(Boolean).join(' – ')}
                        placeholder="Dates (Read/Edit Start – End)"
                        onChange={(e) => {
                          const [s, en] = e.target.value.split(/–|-/).map((v) => v.trim());
                          mutateEditable((prev) => {
                            const arr = [...prev.work_experience];
                            arr[idx] = { ...arr[idx], start_date: s || null, end_date: en || null };
                            return { ...prev, work_experience: arr };
                          });
                        }}
                        className="bg-[#F8F9FA] border border-neutral-300 rounded-lg px-3 py-2 text-xs text-[#111827]"
                      />
                    </div>
                    <textarea
                      rows={3}
                      value={[...(exp.responsibilities || []), ...(exp.achievements || [])].join('\n')}
                      onChange={(e) =>
                        mutateEditable((prev) => {
                          const arr = [...prev.work_experience];
                          arr[idx] = {
                            ...arr[idx],
                            responsibilities: e.target.value.split('\n').map((l) => l.trim()).filter(Boolean),
                            achievements: [],
                          };
                          return { ...prev, work_experience: arr };
                        })
                      }
                      className="w-full bg-[#F8F9FA] border border-neutral-300 rounded-lg px-3 py-2 text-xs text-[#111827]"
                    />
                    <SourceTracePanel
                      sourcePage={exp.source_page}
                      sourceSection={exp.source_section}
                      sourceText={exp.source_text}
                      confidence={exp.confidence}
                      verificationStatus={exp.verification_status}
                    />
                  </div>
                ))}

                {(editableData.internships || []).map((intern, idx) => (
                  <div key={intern.id || idx} className="p-3.5 rounded-xl border border-orange-200 bg-orange-50/20 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase text-[#EA580C]">Internship</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={intern.internship_title || ''}
                        placeholder="Internship Title"
                        onChange={(e) =>
                          mutateEditable((prev) => {
                            const arr = [...prev.internships];
                            arr[idx] = { ...arr[idx], internship_title: e.target.value || null };
                            return { ...prev, internships: arr };
                          })
                        }
                        className="bg-white border border-neutral-300 rounded-lg px-3 py-2 text-xs text-[#111827]"
                      />
                      <input
                        type="text"
                        value={intern.organization || ''}
                        placeholder="Organization"
                        onChange={(e) =>
                          mutateEditable((prev) => {
                            const arr = [...prev.internships];
                            arr[idx] = { ...arr[idx], organization: e.target.value || null };
                            return { ...prev, internships: arr };
                          })
                        }
                        className="bg-white border border-neutral-300 rounded-lg px-3 py-2 text-xs text-[#111827]"
                      />
                    </div>
                    <SourceTracePanel
                      sourcePage={intern.source_page}
                      sourceSection={intern.source_section}
                      sourceText={intern.source_text}
                      confidence={intern.confidence}
                      verificationStatus={intern.verification_status}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* F. Projects */}
          <div className="rounded-2xl border border-neutral-200 overflow-hidden">
            <button
              type="button"
              onClick={() => toggleSection('projects')}
              className="w-full px-4 py-3 bg-[#F8F9FA] flex items-center justify-between text-sm font-bold text-[#111827] cursor-pointer"
            >
              <span>Projects ({editableData.projects?.length || 0})</span>
              {expandedSections.projects ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {expandedSections.projects && (
              <div className="p-4 space-y-4 bg-white">
                {(editableData.projects || []).map((proj, idx) => (
                  <div key={proj.id || idx} className="p-3.5 rounded-xl border border-neutral-200 space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={proj.project_title || ''}
                        placeholder="Untitled in original (null preserved)"
                        onChange={(e) =>
                          mutateEditable((prev) => {
                            const arr = [...prev.projects];
                            arr[idx] = { ...arr[idx], project_title: e.target.value || null };
                            return { ...prev, projects: arr };
                          })
                        }
                        className="bg-[#F8F9FA] border border-neutral-300 rounded-lg px-3 py-2 text-xs text-[#111827]"
                      />
                      <input
                        type="text"
                        value={(proj.technologies_used || []).join(', ')}
                        placeholder="Technologies"
                        onChange={(e) =>
                          mutateEditable((prev) => {
                            const arr = [...prev.projects];
                            arr[idx] = {
                              ...arr[idx],
                              technologies_used: e.target.value.split(',').map((t) => t.trim()).filter(Boolean),
                            };
                            return { ...prev, projects: arr };
                          })
                        }
                        className="bg-[#F8F9FA] border border-neutral-300 rounded-lg px-3 py-2 text-xs text-[#111827]"
                      />
                    </div>
                    <textarea
                      rows={2}
                      value={proj.description || ''}
                      onChange={(e) =>
                        mutateEditable((prev) => {
                          const arr = [...prev.projects];
                          arr[idx] = { ...arr[idx], description: e.target.value || null };
                          return { ...prev, projects: arr };
                        })
                      }
                      className="w-full bg-[#F8F9FA] border border-neutral-300 rounded-lg px-3 py-2 text-xs text-[#111827]"
                    />
                    <SourceTracePanel
                      sourcePage={proj.source_page}
                      sourceSection={proj.source_section}
                      sourceText={proj.source_text}
                      confidence={proj.confidence}
                      verificationStatus={proj.verification_status}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* G & H. Skills */}
          <div className="rounded-2xl border border-neutral-200 overflow-hidden">
            <button
              type="button"
              onClick={() => toggleSection('skills')}
              className="w-full px-4 py-3 bg-[#F8F9FA] flex items-center justify-between text-sm font-bold text-[#111827] cursor-pointer"
            >
              <span>Technical &amp; Soft Skills</span>
              {expandedSections.skills ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {expandedSections.skills && (
              <div className="p-4 space-y-3 bg-white">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    ['programming_languages', 'Programming Languages'],
                    ['frameworks', 'Frameworks'],
                    ['libraries', 'Libraries'],
                    ['databases', 'Databases'],
                    ['developer_tools', 'Developer Tools'],
                    ['cloud_technologies', 'Cloud Technologies'],
                    ['ai_ml_technologies', 'AI / ML Technologies'],
                    ['other_technical_skills', 'Other Technical Skills'],
                  ].map(([bucket, label]) => (
                    <div key={bucket}>
                      <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">{label}</label>
                      <input
                        type="text"
                        value={(editableData.technical_skills?.[bucket] || []).join(', ')}
                        onChange={(e) =>
                          mutateEditable((prev) => ({
                            ...prev,
                            technical_skills: {
                              ...prev.technical_skills,
                              [bucket]: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                            },
                          }))
                        }
                        className="w-full bg-[#F8F9FA] border border-neutral-300 rounded-lg px-3 py-2 text-xs text-[#111827]"
                      />
                    </div>
                  ))}
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">Soft Skills</label>
                  <input
                    type="text"
                    value={(editableData.soft_skills || []).join(', ')}
                    onChange={(e) =>
                      mutateEditable((prev) => ({
                        ...prev,
                        soft_skills: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                      }))
                    }
                    className="w-full bg-[#F8F9FA] border border-neutral-300 rounded-lg px-3 py-2 text-xs text-[#111827]"
                  />
                </div>
                <SourceTracePanel
                  sourcePage={editableData.technical_skills?.source_page}
                  sourceSection={editableData.technical_skills?.source_section}
                  sourceText={editableData.technical_skills?.source_text}
                  confidence={editableData.technical_skills?.confidence}
                  verificationStatus={editableData.technical_skills?.verification_status}
                />
              </div>
            )}
          </div>

          {/* I & J & Custom Sections */}
          {(editableData.certifications?.length > 0 ||
            editableData.custom_sections?.length > 0 ||
            editableData.uncategorized_content?.length > 0) && (
            <div className="rounded-2xl border border-neutral-200 overflow-hidden">
              <button
                type="button"
                onClick={() => toggleSection('custom_sections')}
                className="w-full px-4 py-3 bg-[#F8F9FA] flex items-center justify-between text-sm font-bold text-[#111827] cursor-pointer"
              >
                <span>
                  Certifications ({editableData.certifications?.length || 0}), Custom Sections ({editableData.custom_sections?.length || 0}) &amp; Uncategorized ({editableData.uncategorized_content?.length || 0})
                </span>
                {expandedSections.custom_sections ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {expandedSections.custom_sections && (
                <div className="p-4 space-y-4 bg-white">
                  {(editableData.certifications || []).map((cert, idx) => (
                    <div key={cert.id || idx} className="p-3 rounded-xl border border-neutral-200">
                      <p className="text-xs font-bold text-[#111827]">
                        {cert.certification_name} {cert.issuing_organization ? `— ${cert.issuing_organization}` : ''}
                      </p>
                      <SourceTracePanel
                        sourcePage={cert.source_page}
                        sourceSection={cert.source_section}
                        sourceText={cert.source_text}
                        confidence={cert.confidence}
                        verificationStatus={cert.verification_status}
                      />
                    </div>
                  ))}
                  {(editableData.custom_sections || []).map((cs, idx) => (
                    <div key={cs.id || idx} className="p-3 rounded-xl border border-orange-200 bg-orange-50/30 space-y-1.5">
                      <p className="text-xs font-bold text-[#EA580C]">Custom Section: {cs.section_title}</p>
                      <ul className="list-disc pl-5 text-xs text-[#1F2937] space-y-0.5">
                        {(cs.items || []).map((it, i) => (
                          <li key={i}>{it}</li>
                        ))}
                      </ul>
                      <SourceTracePanel
                        sourcePage={cs.source_page}
                        sourceSection={cs.section_title}
                        sourceText={cs.source_text}
                        confidence={cs.confidence}
                        verificationStatus={cs.verification_status}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-col sm:flex-row justify-between gap-3 pt-2 border-t border-neutral-200">
            <button
              type="button"
              onClick={() => setActiveScreen('missing')}
              className="px-5 py-3 rounded-xl bg-[#F3F4F6] hover:bg-neutral-200 text-xs sm:text-sm font-semibold text-[#111827] cursor-pointer"
            >
              Review Missing &amp; Unclassified →
            </button>
            <button
              type="button"
              onClick={() => setActiveScreen('final')}
              className="px-6 py-3 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs sm:text-sm font-semibold cursor-pointer"
            >
              Proceed to Final Review →
            </button>
          </div>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════════ */}
      {/* SCREEN 5: MISSING & UNCLASSIFIED CONTENT REVIEW                      */}
      {/* ════════════════════════════════════════════════════════════════════ */}
      {isReviewReady && activeScreen === 'missing' && (
        <div className="space-y-5">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#111827]">
              Missing &amp; Unclassified Content Review
            </h1>
            <p className="text-xs sm:text-sm text-[#4B5563] mt-0.5">
              No extracted information is automatically deleted. Assign, keep as a custom section, or confirm each flagged item.
            </p>
          </div>

          {totalPendingReviewCount === 0 ? (
            <div className="p-6 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
              <p className="text-sm font-bold">All extracted content items are accounted for!</p>
              <p className="text-xs">You can proceed to Final Approval whenever ready.</p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {[
                ...reviewItems.missing,
                ...reviewItems.unclassified,
                ...reviewItems.ambiguous,
                ...reviewItems.unreadable,
                ...reviewItems.duplicates,
              ].map((item) => {
                const isOriginalExpanded = Boolean(expandedOriginals[item.item_id]);
                const pageContext = pagesMap[item.page_number] || '';
                return (
                  <div
                    key={item.item_id}
                    className="p-4 rounded-2xl bg-[#F8F9FA] border border-neutral-200 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <VerificationBadge status={item.category} />
                        <span className="text-xs font-mono text-[#6B7280]">
                          Page {item.page_number} • {item.detected_section}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedOriginals((prev) => ({
                            ...prev,
                            [item.item_id]: !prev[item.item_id],
                          }))
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-neutral-300 text-xs font-semibold text-[#111827] hover:bg-neutral-100 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#F97316]" />
                        <span>{isOriginalExpanded ? 'Hide Original Page' : 'Review Original Text'}</span>
                      </button>
                    </div>

                    <div className="p-3 rounded-xl bg-white border border-neutral-200 text-xs sm:text-sm text-[#111827] font-medium">
                      {item.original_text}
                    </div>
                    <p className="text-xs text-[#6B7280]">{item.reason}</p>

                    {isOriginalExpanded && pageContext && (
                      <div className="p-3 rounded-xl bg-white border border-neutral-200 max-h-44 overflow-y-auto">
                        <p className="text-[11px] font-bold uppercase text-[#6B7280] mb-1">
                          Full Page {item.page_number} Context
                        </p>
                        <pre className="text-[11px] font-mono whitespace-pre-wrap text-[#374151]">
                          {pageContext}
                        </pre>
                      </div>
                    )}

                    {/* Action Controls */}
                    <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2 pt-2 border-t border-neutral-200">
                      <div className="flex items-center gap-1.5">
                        <select
                          value={assignSectionMap[item.item_id] || 'additional_info'}
                          onChange={(e) =>
                            setAssignSectionMap((prev) => ({ ...prev, [item.item_id]: e.target.value }))
                          }
                          className="bg-white border border-neutral-300 rounded-lg px-2.5 py-2 text-xs text-[#111827]"
                        >
                          {ASSIGNABLE_SECTIONS.map((s) => (
                            <option key={s.value} value={s.value}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={savingEdits}
                          onClick={() => handleResolveItem(item, 'assign_section')}
                          className="px-3 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          Assign to Section
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={customTitleMap[item.item_id] ?? item.detected_section ?? ''}
                          placeholder="Custom section title"
                          onChange={(e) =>
                            setCustomTitleMap((prev) => ({ ...prev, [item.item_id]: e.target.value }))
                          }
                          className="bg-white border border-neutral-300 rounded-lg px-2.5 py-2 text-xs text-[#111827] w-40"
                        />
                        <button
                          type="button"
                          disabled={savingEdits}
                          onClick={() => handleResolveItem(item, 'keep_custom_section')}
                          className="px-3 py-2 rounded-lg bg-white hover:bg-neutral-100 border border-neutral-300 text-xs font-semibold text-[#111827] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <FolderPlus className="w-3.5 h-3.5 text-[#F97316]" />
                          <span>Keep as Custom Section</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={savingEdits}
                        onClick={() => handleResolveItem(item, 'confirm_information')}
                        className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 sm:ml-auto"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Confirm Information</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex justify-end pt-2 border-t border-neutral-200">
            <button
              type="button"
              onClick={() => setActiveScreen('final')}
              className="px-6 py-3 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs sm:text-sm font-semibold cursor-pointer"
            >
              Continue to Final Approval →
            </button>
          </div>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════════ */}
      {/* SCREEN 6: FINAL REVIEW & EXPLICIT USER APPROVAL                      */}
      {/* ════════════════════════════════════════════════════════════════════ */}
      {isReviewReady && activeScreen === 'final' && (
        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-[#F8F9FA] border border-neutral-200 space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-orange-50 border border-orange-200 text-[#EA580C] text-xs font-semibold">
              <ShieldCheck className="w-4 h-4" />
              <span>Explicit Approval Required</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#111827]">
              Your resume has been analyzed. Review the extracted information before continuing.
            </h1>
            <p className="text-sm text-[#4B5563]">
              Approving saves your verified structured data for editing while keeping your original uploaded file and extracted text untouched.
            </p>

            {report && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                <div className="p-3 rounded-xl bg-white border border-neutral-200">
                  <span className="text-[11px] text-[#6B7280] block">Coverage</span>
                  <strong className="text-base text-[#111827]">{report.content_coverage_percentage}%</strong>
                </div>
                <div className="p-3 rounded-xl bg-white border border-neutral-200">
                  <span className="text-[11px] text-[#6B7280] block">Preserved</span>
                  <strong className="text-base text-emerald-700">{report.preserved_count}</strong>
                </div>
                <div className="p-3 rounded-xl bg-white border border-neutral-200">
                  <span className="text-[11px] text-[#6B7280] block">Missing</span>
                  <strong className="text-base text-red-700">{report.missing_count}</strong>
                </div>
                <div className="p-3 rounded-xl bg-white border border-neutral-200">
                  <span className="text-[11px] text-[#6B7280] block">Needs Review</span>
                  <strong className="text-base text-amber-700">{totalPendingReviewCount}</strong>
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleApprove}
              disabled={approving}
              className="sm:col-span-2 py-4 px-6 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-60"
            >
              {approving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Approving &amp; Saving Verified Resume...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Approve Parsed Data</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveScreen('preview')}
              className="py-3 px-4 rounded-xl bg-[#F3F4F6] hover:bg-neutral-200 text-[#111827] font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Edit3 className="w-4 h-4" />
              <span>Edit Parsed Data</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveScreen('missing')}
              className="py-3 px-4 rounded-xl bg-[#F3F4F6] hover:bg-neutral-200 text-[#111827] font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <FileText className="w-4 h-4" />
              <span>Review Missing Content ({totalPendingReviewCount})</span>
            </button>

            <button
              type="button"
              onClick={() => runParsingNow(true)}
              disabled={loadingParse}
              className="sm:col-span-2 py-3 px-4 rounded-xl bg-white hover:bg-neutral-50 border border-neutral-300 text-[#374151] font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Re-run Parsing</span>
            </button>
          </div>
        </div>
      )}
    </motion.div>
  );
}
