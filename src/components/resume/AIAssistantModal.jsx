import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, X, Loader2, Check, RotateCcw, AlertCircle, ShieldAlert } from 'lucide-react';
import { resumeApi } from '../../services/resumeApi';

export default function AIAssistantModal({
  isOpen,
  onClose,
  resumeId,
  sectionMeta, // { sectionType, itemId, label, originalContent, targetRole }
  onAcceptSuggestion,
}) {
  const [instruction, setInstruction] = useState(
    'Strengthen action verbs and ATS keyword clarity while keeping every factual detail accurate.'
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  if (!isOpen || !sectionMeta) return null;

  const handleGenerate = async () => {
    if (!sectionMeta.originalContent || sectionMeta.originalContent.trim().length < 5) {
      setError('Please add at least a few words to this section before asking the AI Assistant.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const response = await resumeApi.aiAssistSection(resumeId, {
        section_type: sectionMeta.sectionType,
        item_id: sectionMeta.itemId || null,
        content: sectionMeta.originalContent,
        instruction: instruction.trim(),
        target_role: sectionMeta.targetRole || null,
      });
      setResult(response);
    } catch (err) {
      setError(err.message || 'AI Assistant could not generate a suggestion.');
    } finally {
      setLoading(false);
    }
  };

  const handleAccept = () => {
    if (!result?.suggested_content) return;
    onAcceptSuggestion(result.suggested_content);
    setResult(null);
    onClose();
  };

  const handleReject = () => {
    setResult(null);
    onClose();
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-xs">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 12 }}
          className="w-full max-w-3xl bg-[#121212] border border-[#292929] rounded-2xl p-6 shadow-2xl max-h-[90vh] overflow-y-auto"
        >
          <div className="flex items-center justify-between pb-4 border-b border-[#292929] mb-5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#181818] border border-[#E5C34B]/40 flex items-center justify-center text-[#E5C34B]">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">AI Resume Section Assistant</h3>
                <p className="text-xs text-[#A1A1A1]">
                  Optimizing: <span className="text-[#E5C34B] font-mono">{sectionMeta.label}</span>
                </p>
              </div>
            </div>
            <button
              onClick={handleReject}
              className="p-1.5 rounded-lg bg-[#181818] border border-[#292929] text-[#A1A1A1] hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-4">
            {/* Custom Instruction */}
            <div>
              <label className="block text-[11px] font-mono uppercase tracking-wider text-[#A1A1A1] mb-1.5">
                Optimization Instruction
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={instruction}
                  onChange={(e) => setInstruction(e.target.value)}
                  className="flex-1 bg-[#0B0B0B] border border-[#292929] focus:border-[#E5C34B] rounded-xl px-3.5 py-2.5 text-xs text-white outline-none"
                />
                <button
                  type="button"
                  onClick={handleGenerate}
                  disabled={loading}
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#D9B43F] to-[#C49E2D] hover:from-[#F0D77A] hover:to-[#D9B43F] text-black font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shrink-0"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Analyzing...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{result ? 'Regenerate' : 'Generate Suggestion'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Error State */}
            {error && (
              <div className="p-3.5 rounded-xl bg-[#1C1212] border border-red-500/40 text-red-200 text-xs flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-red-300">AI Gateway Error</p>
                  <p className="mt-0.5 text-red-200/90">{error}</p>
                </div>
              </div>
            )}

            {/* Before / After Comparison */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-[#0B0B0B] border border-[#292929]">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-[#A1A1A1]">
                    BEFORE (YOUR CURRENT CONTENT)
                  </span>
                </div>
                <div
                  className="text-xs text-neutral-300 leading-relaxed prose prose-invert prose-sm max-w-none [&_ul]:list-disc [&_ul]:pl-4"
                  dangerouslySetInnerHTML={{ __html: sectionMeta.originalContent || '<p>Empty</p>' }}
                />
              </div>

              <div className="p-4 rounded-xl bg-[#0B0B0B] border border-[#E5C34B]/40">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-[#E5C34B]">
                    AFTER (AI SUGGESTION)
                  </span>
                  {result?.provider_used && (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#181818] border border-[#292929] text-[#E5C34B]">
                      {result.provider_used}
                    </span>
                  )}
                </div>

                {result ? (
                  <div
                    className="text-xs text-white leading-relaxed prose prose-invert prose-sm max-w-none [&_ul]:list-disc [&_ul]:pl-4"
                    dangerouslySetInnerHTML={{ __html: result.suggested_content }}
                  />
                ) : (
                  <p className="text-xs text-[#666666] italic py-4">
                    Click &ldquo;Generate Suggestion&rdquo; to preview an AI improvement. Your existing text will never be overwritten without your confirmation.
                  </p>
                )}
              </div>
            </div>

            {result && (
              <div className="p-3.5 rounded-xl bg-[#181818] border border-[#292929] text-xs space-y-1.5">
                <p className="text-[#E5C34B] font-semibold">Rationale:</p>
                <p className="text-[#A1A1A1]">{result.rationale}</p>
                <p className="text-[11px] font-mono text-amber-300/80 flex items-center gap-1.5 pt-1">
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                  <span>{result.preserved_facts_notice}</span>
                </p>
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="mt-6 pt-4 border-t border-[#292929] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={handleReject}
              className="px-4 py-2.5 rounded-xl bg-[#181818] hover:bg-[#222222] border border-[#292929] text-xs font-semibold text-[#A1A1A1] hover:text-white flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reject & Keep Original</span>
            </button>
            {result && (
              <button
                type="button"
                onClick={handleAccept}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#D9B43F] to-[#C49E2D] hover:from-[#F0D77A] hover:to-[#D9B43F] text-black font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4 stroke-[3]" />
                <span>Accept Suggestion</span>
              </button>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
