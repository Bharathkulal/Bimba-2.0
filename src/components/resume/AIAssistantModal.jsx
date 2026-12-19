import React, { useMemo, useState } from 'react';
import { sanitizeRichHtml } from '../../utils/sanitizeHtml';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  X,
  Loader2,
  Check,
  RotateCcw,
  AlertCircle,
  ShieldAlert,
  Edit3,
  RefreshCw,
} from 'lucide-react';
import { resumeApi } from '../../services/resumeApi';

const AI_PRESET_ACTIONS = [
  { key: 'improve_writing', label: 'Improve Writing', instruction: 'Improve grammar, flow, and professional clarity.' },
  { key: 'make_professional', label: 'Make Professional', instruction: 'Convert wording into polished professional phrasing without altering meaning.' },
  { key: 'improve_bullets', label: 'Improve Bullet Points', instruction: 'Rewrite bullet points with clear ownership and action verbs.' },
  { key: 'simplify_content', label: 'Simplify Content', instruction: 'Simplify complex sentences while keeping every technical detail.' },
  { key: 'improve_summary', label: 'Improve Summary', instruction: 'Generate a concise summary grounded strictly in verified resume facts.' },
  { key: 'improve_project', label: 'Improve Project Description', instruction: 'Present the project description clearly and highlight verified tools.' },
  { key: 'improve_experience', label: 'Improve Experience Description', instruction: 'Strengthen work experience descriptions without inventing numbers or dates.' },
  { key: 'action_verbs', label: 'Action Verb Suggestions', instruction: 'Replace passive openings with strong, accurate action verbs.' },
  { key: 'grammar_correction', label: 'Grammar Correction', instruction: 'Fix spelling, grammar, and punctuation cleanly.' },
  { key: 'conciseness', label: 'Conciseness', instruction: 'Trim redundant words while keeping all important facts.' },
];

function htmlToPlainText(raw) {
  if (!raw) return '';
  return raw
    .replace(/<\/(p|li|div|br|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

function plainTextToSafeHtml(text) {
  const lines = (text || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return '';
  if (lines.length === 1) return `<p>${lines[0]}</p>`;
  return `<ul>${lines.map((l) => `<li><p>${l.replace(/^[-•*]\s*/, '')}</p></li>`).join('')}</ul>`;
}

/**
 * Word-level LCS diff returning tokens for Left (removed highlight) and Right (added highlight).
 */
function computeWordDiff(origText, suggText) {
  const a = htmlToPlainText(origText).split(/\s+/).filter(Boolean);
  const b = htmlToPlainText(suggText).split(/\s+/).filter(Boolean);

  const m = a.length;
  const n = b.length;
  // Cap DP table cleanly for ultra-long blocks to stay instant
  if (m * n > 90000) {
    return {
      leftTokens: a.map((w) => ({ text: w, type: 'same' })),
      rightTokens: b.map((w) => ({ text: w, type: 'same' })),
      addedCount: 0,
      removedCount: 0,
    };
  }

  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i].toLowerCase() === b[j].toLowerCase()) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const leftTokens = [];
  const rightTokens = [];
  let i = 0;
  let j = 0;
  let addedCount = 0;
  let removedCount = 0;

  while (i < m && j < n) {
    if (a[i].toLowerCase() === b[j].toLowerCase()) {
      leftTokens.push({ text: a[i], type: 'same' });
      rightTokens.push({ text: b[j], type: 'same' });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      leftTokens.push({ text: a[i], type: 'removed' });
      removedCount++;
      i++;
    } else {
      rightTokens.push({ text: b[j], type: 'added' });
      addedCount++;
      j++;
    }
  }
  while (i < m) {
    leftTokens.push({ text: a[i], type: 'removed' });
    removedCount++;
    i++;
  }
  while (j < n) {
    rightTokens.push({ text: b[j], type: 'added' });
    addedCount++;
    j++;
  }

  return { leftTokens, rightTokens, addedCount, removedCount };
}

export default function AIAssistantModal({
  isOpen,
  onClose,
  resumeId,
  sectionMeta, // { sectionType, itemId, label, originalContent, targetRole, defaultAction }
  onAcceptSuggestion,
}) {
  const [selectedAction, setSelectedAction] = useState(
    () => sectionMeta?.defaultAction || 'improve_writing'
  );
  const [instruction, setInstruction] = useState(
    'Strengthen action verbs and ATS clarity while keeping every factual detail accurate.'
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [manualMode, setManualMode] = useState(false);
  const [manualText, setManualText] = useState('');
  const [viewMode, setViewMode] = useState('diff'); // 'diff' | 'preview'

  const diffData = useMemo(() => {
    if (!result || !sectionMeta) return null;
    const rightSource = manualMode ? plainTextToSafeHtml(manualText) : result.suggested_content;
    return computeWordDiff(sectionMeta.originalContent, rightSource);
  }, [result, sectionMeta, manualMode, manualText]);

  if (!isOpen || !sectionMeta) return null;

  const handleGenerate = async (actionOverride = selectedAction, instrOverride = instruction) => {
    const contentToOptimize = sectionMeta.originalContent || '';
    if (contentToOptimize.trim().length < 3 && actionOverride !== 'improve_summary') {
      setError('Please add at least a few words to this section before asking the AI Assistant.');
      return;
    }
    setLoading(true);
    setError('');
    setManualMode(false);
    try {
      const response = await resumeApi.aiAssistSection(resumeId, {
        section_type: sectionMeta.sectionType,
        item_id: sectionMeta.itemId || null,
        action_type: actionOverride,
        content: contentToOptimize.trim().length >= 3 ? contentToOptimize : '<p>Generate candidate summary from verified resume details.</p>',
        instruction: instrOverride.trim(),
        target_role: sectionMeta.targetRole || null,
      });
      setResult(response);
      setManualText(htmlToPlainText(response.suggested_content));
    } catch (err) {
      setError(err.message || 'AI Assistant could not generate a suggestion.');
    } finally {
      setLoading(false);
    }
  };

  const logDecision = async (status, acceptedVal = null) => {
    if (!result) return;
    try {
      await resumeApi.recordAiDecision(resumeId, {
        section_type: sectionMeta.sectionType,
        item_id: sectionMeta.itemId || null,
        action_type: result.action_type || selectedAction,
        original_value: sectionMeta.originalContent,
        suggested_value: result.suggested_content,
        accepted_value: acceptedVal,
        modification_source: result.provider_used || 'ai_gateway',
        approval_status: status,
      });
    } catch {
      // Non-fatal if audit endpoint fails cleanly
    }
  };

  const handleAccept = async () => {
    if (!result?.suggested_content) return;
    const finalHtml = manualMode
      ? plainTextToSafeHtml(manualText)
      : result.suggested_content;
    await logDecision(manualMode ? 'edited_manually' : 'accepted', finalHtml);
    onAcceptSuggestion(finalHtml);
    setResult(null);
    setManualMode(false);
    onClose();
  };

  const handleReject = async () => {
    if (result) {
      await logDecision('rejected', null);
    }
    setResult(null);
    setManualMode(false);
    onClose();
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-xs">
        <motion.div
          initial={{ opacity: 0, scale: 0.97, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.97, y: 10 }}
          className="w-full max-w-4xl bg-[#121212] border border-[#292929] rounded-2xl p-4 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto space-y-5"
        >
          {/* Header */}
          <div className="flex items-center justify-between pb-3 border-b border-[#292929]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#181818] border border-[#E5C34B]/40 flex items-center justify-center text-[#E5C34B] shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold text-white truncate">
                  AI Writing Assistant &amp; Diff Review
                </h3>
                <p className="text-xs text-[#A1A1A1] truncate">
                  Section: <span className="text-[#E5C34B] font-mono">{sectionMeta.label}</span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleReject}
              className="p-1.5 rounded-lg bg-[#181818] border border-[#292929] text-[#A1A1A1] hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 10 Preset Action Chips */}
          <div className="space-y-2">
            <label className="block text-[11px] font-mono uppercase tracking-wider text-[#A1A1A1]">
              Writing Action Presets (Zero-Fabrication Enforced)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {AI_PRESET_ACTIONS.map((act) => (
                <button
                  key={act.key}
                  type="button"
                  onClick={() => {
                    setSelectedAction(act.key);
                    setInstruction(act.instruction);
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer border ${
                    selectedAction === act.key
                      ? 'bg-[#E5C34B] text-black border-[#E5C34B]'
                      : 'bg-[#181818] text-neutral-300 border-[#292929] hover:border-[#E5C34B]/40'
                  }`}
                >
                  {act.label}
                </button>
              ))}
            </div>
          </div>

          {/* Custom Instruction Bar */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-mono uppercase tracking-wider text-[#A1A1A1]">
              AI Instruction Box
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                placeholder="e.g. Make this project description more professional and highlight the technical skills."
                className="flex-1 bg-[#0B0B0B] border border-[#292929] focus:border-[#E5C34B] rounded-xl px-3.5 py-2.5 text-xs text-white outline-none"
              />
              <button
                type="button"
                onClick={() => handleGenerate()}
                disabled={loading}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#D9B43F] to-[#C49E2D] hover:from-[#F0D77A] hover:to-[#D9B43F] text-black font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shrink-0"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Generating...</span>
                  </>
                ) : result ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Regenerate</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Generate Suggestion</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-[#1C1212] border border-red-500/40 text-red-200 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Safety Warning if unverified metric flagged */}
          {result?.requires_user_input && (
            <div className="p-3.5 rounded-xl bg-amber-950/50 border border-amber-500/40 text-amber-200 text-xs space-y-1">
              <div className="font-bold flex items-center gap-1.5 text-amber-300">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>Requires Your Input / Verification</span>
              </div>
              {result.safety_warnings?.map((w, i) => (
                <p key={i} className="text-[11px]">{w}</p>
              ))}
            </div>
          )}

          {/* Side-by-Side Original vs AI Suggested Comparison */}
          {result && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-red-300 font-mono text-[11px]">
                  -{diffData?.removedCount ?? 0} removed
                </span>
                <span className="text-emerald-300 font-mono text-[11px]">
                  +{diffData?.addedCount ?? 0} added
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setViewMode(viewMode === 'diff' ? 'preview' : 'diff')}
                  className="px-2.5 py-1 rounded-lg bg-[#181818] border border-[#292929] text-[11px] text-neutral-300 hover:text-white cursor-pointer"
                >
                  {viewMode === 'diff' ? 'Show Clean Preview' : 'Show Word Diff'}
                </button>
                <button
                  type="button"
                  onClick={() => setManualMode((v) => !v)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                    manualMode
                      ? 'bg-[#E5C34B] text-black border-[#E5C34B]'
                      : 'bg-[#181818] text-[#E5C34B] border-[#E5C34B]/40'
                  }`}
                >
                  <Edit3 className="w-3 h-3" />
                  <span>{manualMode ? 'Done Editing' : 'Edit Manually'}</span>
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* LEFT SIDE: Original Resume Content */}
            <div className="p-4 rounded-xl bg-[#0B0B0B] border border-[#292929] space-y-2">
              <span className="text-[10px] font-mono uppercase tracking-wider text-[#A1A1A1] block">
                ORIGINAL RESUME CONTENT
              </span>
              {result && viewMode === 'diff' && diffData ? (
                <p className="text-xs leading-relaxed text-neutral-300 flex flex-wrap gap-x-1 gap-y-0.5">
                  {diffData.leftTokens.map((tok, i) => (
                    <span
                      key={i}
                      className={
                        tok.type === 'removed'
                          ? 'bg-red-500/20 text-red-300 line-through px-0.5 rounded'
                          : ''
                      }
                    >
                      {tok.text}
                    </span>
                  ))}
                </p>
              ) : (
                <div
                  className="text-xs text-neutral-300 leading-relaxed [&_ul]:list-disc [&_ul]:pl-4 [&_p]:my-1"
                  dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(sectionMeta.originalContent || '<p>Empty</p>') }}
                />
              )}
            </div>

            {/* RIGHT SIDE: AI Suggested Content / Manual Edit */}
            <div className="p-4 rounded-xl bg-[#0B0B0B] border border-[#E5C34B]/40 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#E5C34B]">
                  {manualMode ? 'MANUAL EDIT OVERRIDE' : 'AI SUGGESTED CONTENT'}
                </span>
                {result?.provider_used && (
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#181818] border border-[#292929] text-[#E5C34B]">
                    {result.provider_used}
                  </span>
                )}
              </div>

              {!result ? (
                <p className="text-xs text-[#666666] italic py-4">
                  Choose a writing preset or enter a custom instruction, then click &ldquo;Generate Suggestion&rdquo;. Original text is never changed without your approval.
                </p>
              ) : manualMode ? (
                <textarea
                  rows={6}
                  value={manualText}
                  onChange={(e) => setManualText(e.target.value)}
                  className="w-full bg-[#121212] border border-[#E5C34B]/40 rounded-xl p-3 text-xs text-white leading-relaxed outline-none resize-y"
                />
              ) : viewMode === 'diff' && diffData ? (
                <p className="text-xs leading-relaxed text-white flex flex-wrap gap-x-1 gap-y-0.5">
                  {diffData.rightTokens.map((tok, i) => (
                    <span
                      key={i}
                      className={
                        tok.type === 'added'
                          ? 'bg-emerald-500/25 text-emerald-200 font-semibold px-0.5 rounded'
                          : ''
                      }
                    >
                      {tok.text}
                    </span>
                  ))}
                </p>
              ) : (
                <div
                  className="text-xs text-white leading-relaxed [&_ul]:list-disc [&_ul]:pl-4 [&_p]:my-1"
                  dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(result.suggested_content) }}
                />
              )}
            </div>
          </div>

          {result && (
            <div className="p-3.5 rounded-xl bg-[#181818] border border-[#292929] text-xs space-y-1">
              <p className="text-[#E5C34B] font-semibold">AI Rationale:</p>
              <p className="text-[#A1A1A1]">{result.rationale}</p>
            </div>
          )}

          {/* Footer Actions */}
          <div className="pt-3 border-t border-[#292929] flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={handleReject}
              className="px-4 py-2.5 rounded-xl bg-[#181818] hover:bg-[#222222] border border-[#292929] text-xs font-semibold text-[#A1A1A1] hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reject</span>
            </button>
            {result && (
              <button
                type="button"
                onClick={handleAccept}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#D9B43F] to-[#C49E2D] hover:from-[#F0D77A] hover:to-[#D9B43F] text-black font-bold text-xs uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4 stroke-[3]" />
                <span>{manualMode ? 'Save Edited Suggestion' : 'Accept Suggestion'}</span>
              </button>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
