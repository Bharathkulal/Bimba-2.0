import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { resumeApi } from '../../services/resumeApi';
import Phase3ReviewWorkspace from './Phase3ReviewWorkspace';

export default function Phase2VerificationFlow({ resumeRecord, onBack, onApproved }) {
  const resumeId = resumeRecord?.id;
  const [phaseView, setPhaseView] = useState(() => {
    const st = resumeRecord?.phase2_status;
    if ((st === 'review_required' || st === 'completed') && resumeRecord?.phase2_parsed_data) {
      return 'review';
    }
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
          initial_parsed_data:
            resumeRecord.phase2_initial_parsed_data || resumeRecord.phase2_parsed_data,
          section_reviews: resumeRecord.phase3_section_reviews || {},
          section_confidences: resumeRecord?.phase2_verification_report?.section_confidences || [],
          source_mapping: resumeRecord?.phase2_source_mapping || [],
          verification_report: resumeRecord?.phase2_verification_report || null,
        }
      : null
  );

  const [loadingParse, setLoadingParse] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const startedRef = useRef(false);
  const pollTimerRef = useRef(null);
  const pollingBusyRef = useRef(false);
  const pollErrorsRef = useRef(0);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    pollingBusyRef.current = false;
  }, []);

  const loadParsedAndReport = useCallback(async () => {
    if (!resumeId) return null;
    try {
      const parsedRes = await resumeApi.getPhase2Parsed(resumeId);
      setParsedPayload(parsedRes);
      return parsedRes;
    } catch {
      return null;
    }
  }, [resumeId]);

  const startStatusPolling = useCallback(() => {
    if (!resumeId) return;
    stopPolling();
    pollErrorsRef.current = 0;
    pollTimerRef.current = setInterval(async () => {
      if (pollingBusyRef.current) return;
      pollingBusyRef.current = true;
      try {
        const st = await resumeApi.getPhase2ParseStatus(resumeId);
        pollErrorsRef.current = 0;
        setStatusData(st);
        setErrorMsg('');

        if (st.phase2_status === 'review_required' || st.phase2_status === 'completed') {
          stopPolling();
          const loaded = await loadParsedAndReport();
          setLoadingParse(false);
          if (loaded) {
            setPhaseView('review');
          }
        } else if (st.phase2_status === 'failed') {
          stopPolling();
          setLoadingParse(false);
          setErrorMsg(st.error || 'AI parsing encountered an error. Click Retry below.');
        }
      } catch (pollErr) {
        pollErrorsRef.current += 1;
        // Tolerate brief transient network/proxy hiccups while backend keeps parsing.
        if (pollErrorsRef.current >= 6) {
          stopPolling();
          setLoadingParse(false);
          setErrorMsg(pollErr?.message || 'Unable to check parsing progress. Please retry.');
        }
      } finally {
        pollingBusyRef.current = false;
      }
    }, 1000);
  }, [resumeId, loadParsedAndReport, stopPolling]);

  const runParsingNow = useCallback(
    async (isRetry = false) => {
      if (!resumeId) return;
      setLoadingParse(true);
      setErrorMsg('');
      setPhaseView('progress');
      startStatusPolling();

      try {
        const res = isRetry
          ? await resumeApi.retryPhase2Parse(resumeId, { asyncMode: true })
          : await resumeApi.startPhase2Parse(resumeId, { asyncMode: true });
        setStatusData(res);

        if (res.phase2_status === 'review_required' || res.phase2_status === 'completed') {
          stopPolling();
          const loaded = await loadParsedAndReport();
          setLoadingParse(false);
          if (loaded) {
            setPhaseView('review');
          }
        } else if (res.phase2_status === 'failed') {
          stopPolling();
          setLoadingParse(false);
          setErrorMsg(res.error || 'AI parsing encountered an error. Click Retry below.');
        } else {
          // Async background parse accepted — polling transitions automatically on completion.
          setLoadingParse(true);
        }
      } catch (err) {
        // Recover gracefully if proxy dropped a long connection while backend finished/runs.
        try {
          const latestSt = await resumeApi.getPhase2ParseStatus(resumeId);
          setStatusData(latestSt);
          if (latestSt.phase2_status === 'review_required' || latestSt.phase2_status === 'completed') {
            stopPolling();
            const loaded = await loadParsedAndReport();
            setErrorMsg('');
            setLoadingParse(false);
            if (loaded) {
              setPhaseView('review');
            }
            return;
          }
          if (latestSt.phase2_status === 'parsing') {
            setErrorMsg('');
            setLoadingParse(true);
            startStatusPolling();
            return;
          }
        } catch {
          // fall through to real error display
        }
        stopPolling();
        setLoadingParse(false);
        setErrorMsg(err.message || 'AI parsing encountered an error.');
      }
    },
    [resumeId, loadParsedAndReport, startStatusPolling, stopPolling]
  );

  useEffect(() => {
    if (!resumeId || startedRef.current) return;
    startedRef.current = true;

    const init = async () => {
      try {
        const st = await resumeApi.getPhase2ParseStatus(resumeId);
        setStatusData(st);
        if (st.phase2_status === 'review_required' || st.phase2_status === 'completed') {
          const loaded = await loadParsedAndReport();
          if (loaded) setPhaseView('review');
        } else if (st.phase2_status === 'parsing') {
          setLoadingParse(true);
          startStatusPolling();
        } else if (st.phase2_status === 'pending') {
          await runParsingNow(false);
        } else if (st.phase2_status === 'failed') {
          setErrorMsg(st.error || 'Previous AI parsing attempt failed. Click Retry below.');
          setPhaseView('progress');
        }
      } catch {
        await runParsingNow(false);
      }
    };
    init();
    return () => stopPolling();
  }, [resumeId, loadParsedAndReport, runParsingNow, startStatusPolling, stopPolling]);

  if (phaseView === 'review' && parsedPayload) {
    return (
      <Phase3ReviewWorkspace
        resumeRecord={resumeRecord}
        initialParsedPayload={parsedPayload}
        onPayloadChange={setParsedPayload}
        onRerunParsing={() => runParsingNow(true)}
        onBack={onBack}
        onApproved={onApproved}
      />
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="w-full max-w-3xl mx-auto bg-white text-[#111827] rounded-2xl border border-neutral-200 shadow-sm p-4 sm:p-8 space-y-6 font-['Inter',sans-serif]"
    >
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

        <span className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full bg-orange-50 text-[#EA580C] border border-orange-200">
          Phase 2 • AI Parsing Progress
        </span>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span className="flex-1">{errorMsg}</span>
        </div>
      )}

      <div className="space-y-5">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111827]">
            Understanding Your Resume
          </h1>
          <p className="text-sm text-[#4B5563]">
            Structuring every detail from Phase 1 and verifying content completeness before your review.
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
                  {stage.detail && <p className="text-xs text-[#4B5563] mt-0.5">{stage.detail}</p>}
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
    </motion.div>
  );
}
