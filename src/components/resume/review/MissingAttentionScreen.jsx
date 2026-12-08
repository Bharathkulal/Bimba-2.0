import React, { useState } from 'react';
import {
  ArrowLeft,
  AlertTriangle,
  CheckCircle2,
  Eye,
  FolderPlus,
  Check,
  Loader2,
} from 'lucide-react';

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

const CATEGORY_LABELS = {
  missing: { label: 'Missing', cls: 'bg-red-50 text-red-800 border-red-200' },
  ambiguous: { label: 'Ambiguous', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  unclassified: { label: 'Unclassified', cls: 'bg-orange-50 text-[#EA580C] border-orange-200' },
  unreadable: { label: 'Unreadable OCR', cls: 'bg-rose-50 text-rose-800 border-rose-200' },
  potentially_duplicated: { label: 'Potential Duplicate', cls: 'bg-neutral-100 text-neutral-800 border-neutral-300' },
};

export default function MissingAttentionScreen({
  attentionItems = [],
  pagesMap = {},
  saving = false,
  onResolveItem,
  onBack,
  onContinuePreview,
}) {
  const [assignSectionMap, setAssignSectionMap] = useState({});
  const [customTitleMap, setCustomTitleMap] = useState({});
  const [expandedOriginals, setExpandedOriginals] = useState({});

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F3F4F6] hover:bg-neutral-200 text-xs font-semibold text-[#1F2937] cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Dashboard</span>
        </button>
        <span className="text-xs font-semibold text-[#EA580C]">
          {attentionItems.length} item{attentionItems.length === 1 ? '' : 's'} flagged
        </span>
      </div>

      <div className="space-y-1">
        <h2 className="text-xl sm:text-2xl font-bold text-[#111827]">
          Information That Needs Your Attention
        </h2>
        <p className="text-xs sm:text-sm text-[#4B5563]">
          Review missing, ambiguous, and unclassified content identified from your resume. Nothing is deleted automatically.
        </p>
      </div>

      {attentionItems.length === 0 ? (
        <div className="p-6 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
          <p className="text-sm font-bold">Everything is accounted for!</p>
          <p className="text-xs">No missing, ambiguous, or unclassified items remain.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {attentionItems.map((item) => {
            const cat = CATEGORY_LABELS[item.category] || {
              label: item.category,
              cls: 'bg-neutral-100 text-neutral-700 border-neutral-200',
            };
            const isExpanded = Boolean(expandedOriginals[item.item_id]);
            const pageText = pagesMap?.[item.page_number] || '';

            return (
              <div
                key={item.item_id}
                className="p-4 sm:p-5 rounded-2xl bg-[#F8F9FA] border border-neutral-200 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${cat.cls}`}>
                      {cat.label}
                    </span>
                    <span className="text-xs font-mono text-[#6B7280]">
                      Page {item.page_number || 1} • {item.detected_section || 'General'}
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
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-neutral-300 text-xs font-semibold text-[#111827] hover:bg-neutral-100 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#F97316]" />
                    <span>{isExpanded ? 'Hide Original Page' : 'View Original Source'}</span>
                  </button>
                </div>

                <div className="p-3 rounded-xl bg-white border border-neutral-200 text-xs sm:text-sm text-[#111827] font-medium break-words">
                  {item.original_text}
                </div>

                <div className="flex items-start gap-2 text-xs text-[#4B5563]">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                  <span>{item.reason}</span>
                </div>

                {isExpanded && pageText && (
                  <div className="p-3 rounded-xl bg-white border border-neutral-200 max-h-48 overflow-y-auto">
                    <p className="text-[11px] font-bold uppercase text-[#6B7280] mb-1">
                      Original Page {item.page_number} Text
                    </p>
                    <pre className="text-[11px] font-mono text-[#374151] whitespace-pre-wrap break-words">
                      {pageText}
                    </pre>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap items-stretch sm:items-center gap-2 pt-2 border-t border-neutral-200">
                  <div className="flex items-center gap-1.5">
                    <select
                      value={assignSectionMap[item.item_id] || 'additional_info'}
                      onChange={(e) =>
                        setAssignSectionMap((prev) => ({ ...prev, [item.item_id]: e.target.value }))
                      }
                      className="flex-1 min-w-0 bg-white border border-neutral-300 rounded-lg px-2.5 py-2 text-xs text-[#111827]"
                    >
                      {ASSIGNABLE_SECTIONS.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        onResolveItem(item, 'assign_section', {
                          target_section: assignSectionMap[item.item_id] || 'additional_info',
                        })
                      }
                      className="px-3 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      Assign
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
                      className="flex-1 min-w-0 sm:w-36 bg-white border border-neutral-300 rounded-lg px-2.5 py-2 text-xs text-[#111827]"
                    />
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        onResolveItem(item, 'keep_custom_section', {
                          custom_section_title:
                            customTitleMap[item.item_id] || item.detected_section || 'Custom Section',
                        })
                      }
                      className="px-3 py-2 rounded-lg bg-white hover:bg-neutral-100 border border-neutral-300 text-xs font-semibold text-[#111827] inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <FolderPlus className="w-3.5 h-3.5 text-[#F97316]" />
                      <span>Custom</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => onResolveItem(item, 'confirm_information')}
                    className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 lg:ml-auto"
                  >
                    {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                    <span>Confirm Info</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex flex-col sm:flex-row justify-between gap-3 pt-3 border-t border-neutral-200">
        <button
          type="button"
          onClick={onBack}
          className="px-5 py-3 rounded-xl bg-[#F3F4F6] hover:bg-neutral-200 text-xs sm:text-sm font-semibold text-[#111827] cursor-pointer"
        >
          Back to Dashboard
        </button>
        <button
          type="button"
          onClick={onContinuePreview}
          className="px-6 py-3 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs sm:text-sm font-semibold cursor-pointer"
        >
          Preview Updated Resume →
        </button>
      </div>
    </div>
  );
}
