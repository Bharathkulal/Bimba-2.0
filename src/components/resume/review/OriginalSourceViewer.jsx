import React, { useState } from 'react';
import { FileSearch, ChevronDown, ChevronUp, FileText, ShieldCheck } from 'lucide-react';

const STATUS_STYLES = {
  Preserved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'Edited by User': 'bg-orange-50 text-[#EA580C] border-orange-200',
  'Reworded but Meaning Preserved': 'bg-sky-50 text-sky-800 border-sky-200',
  'Requires Review': 'bg-amber-50 text-amber-800 border-amber-200',
  Unverified: 'bg-red-50 text-red-800 border-red-200',
};

export function computeFieldVerificationLabel({
  initialValue,
  currentValue,
  rawStatus,
  sourceText,
}) {
  const normInit = JSON.stringify(initialValue ?? null);
  const normCurr = JSON.stringify(currentValue ?? null);
  if (initialValue !== undefined && normInit !== normCurr) {
    return 'Edited by User';
  }
  if (!sourceText || !String(sourceText).trim()) {
    return 'Unverified';
  }
  if (rawStatus === 'verified' || rawStatus === 'preserved') {
    return 'Preserved';
  }
  if (rawStatus === 'reworded') {
    return 'Reworded but Meaning Preserved';
  }
  if (rawStatus === 'ambiguous' || rawStatus === 'needs_review') {
    return 'Requires Review';
  }
  return 'Unverified';
}

function formatCurrentValue(val) {
  if (val === null || val === undefined || val === '') return 'Empty / Not specified';
  if (typeof val === 'string') return val;
  if (Array.isArray(val)) return val.filter(Boolean).join('\n') || 'Empty';
  if (typeof val === 'object') {
    return Object.entries(val)
      .filter(([k, v]) => v && !['id', 'source_text', 'source_page', 'source_section', 'confidence', 'verification_status'].includes(k))
      .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${Array.isArray(v) ? v.join(', ') : v}`)
      .join('\n') || 'Empty';
  }
  return String(val);
}

export default function OriginalSourceViewer({
  sourceText = '',
  sourcePage = 1,
  sourceSection = '',
  currentValue,
  initialValue,
  rawStatus = 'needs_review',
  confidence = 0,
  pagesMap = {},
  compact = false,
}) {
  const [open, setOpen] = useState(false);
  const [showFullPage, setShowFullPage] = useState(false);

  const label = computeFieldVerificationLabel({
    initialValue,
    currentValue,
    rawStatus,
    sourceText,
  });
  const badgeCls = STATUS_STYLES[label] || STATUS_STYLES.Unverified;
  const fullPageText = pagesMap?.[sourcePage] || '';

  return (
    <div className="rounded-xl border border-neutral-200 bg-[#F8F9FA] overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`w-full px-3 ${compact ? 'py-2' : 'py-2.5'} flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#1F2937] hover:bg-neutral-100 transition-colors cursor-pointer`}
      >
        <span className="inline-flex items-center gap-1.5">
          <FileSearch className="w-3.5 h-3.5 text-[#F97316] shrink-0" />
          <span>View Original Source</span>
          <span className="text-[11px] font-mono text-[#6B7280]">
            (Page {sourcePage || 1}{sourceSection ? ` • ${sourceSection}` : ''})
          </span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${badgeCls}`}>
            {label}
          </span>
          {open ? <ChevronUp className="w-3.5 h-3.5 text-[#6B7280]" /> : <ChevronDown className="w-3.5 h-3.5 text-[#6B7280]" />}
        </span>
      </button>

      {open && (
        <div className="p-3 sm:p-4 border-t border-neutral-200 bg-white space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6B7280]">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-[#F97316]" />
              <span>Original Page {sourcePage || 1} preserved read-only</span>
            </span>
            {typeof confidence === 'number' && confidence > 0 && (
              <span className="font-mono">Signal confidence: {confidence}%</span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1">
              <span className="block text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">
                Original Text (Page {sourcePage || 1})
              </span>
              <pre className="p-2.5 rounded-lg bg-[#F8F9FA] border border-neutral-200 text-xs font-mono text-[#1F2937] whitespace-pre-wrap break-words leading-relaxed max-h-48 overflow-y-auto">
                {sourceText || 'No verbatim match linked to this field yet.'}
              </pre>
            </div>

            <div className="space-y-1">
              <span className="block text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">
                Current Parsed Data
              </span>
              <pre className="p-2.5 rounded-lg bg-orange-50/40 border border-orange-200/80 text-xs font-sans text-[#111827] whitespace-pre-wrap break-words leading-relaxed max-h-48 overflow-y-auto">
                {formatCurrentValue(currentValue)}
              </pre>
            </div>
          </div>

          {fullPageText && (
            <div>
              <button
                type="button"
                onClick={() => setShowFullPage((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#EA580C] hover:underline cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{showFullPage ? `Hide Full Page ${sourcePage || 1}` : `Inspect Full Page ${sourcePage || 1} Context`}</span>
              </button>
              {showFullPage && (
                <pre className="mt-2 p-3 rounded-lg bg-[#F8F9FA] border border-neutral-200 text-[11px] font-mono text-[#374151] whitespace-pre-wrap break-words max-h-56 overflow-y-auto">
                  {fullPageText}
                </pre>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
