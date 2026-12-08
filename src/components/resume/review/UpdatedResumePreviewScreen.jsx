import React from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  ExternalLink,
  ShieldCheck,
} from 'lucide-react';

export default function UpdatedResumePreviewScreen({
  parsedData,
  reviewedCount = 0,
  totalSections = 10,
  attentionCount = 0,
  approving = false,
  onBack,
  onEditDashboard,
  onReviewAttention,
  onApprove,
}) {
  if (!parsedData) return null;
  const pi = parsedData.personal_info || {};
  const ps = parsedData.professional_summary || {};
  const ts = parsedData.technical_skills || {};
  const add = parsedData.additional_information || {};
  const proficiencies = parsedData.skill_proficiencies || {};

  const summaryText =
    ps.professional_summary || ps.career_objective || ps.personal_introduction || ps.career_profile || '';

  const skillBuckets = [
    ['Programming Languages', ts.programming_languages],
    ['Frameworks', ts.frameworks],
    ['Libraries', ts.libraries],
    ['Databases', ts.databases],
    ['Developer Tools', ts.developer_tools],
    ['Cloud Technologies', ts.cloud_technologies],
    ['AI / ML Technologies', ts.ai_ml_technologies],
    ['Soft Skills', parsedData.soft_skills],
    ['Other Skills', ts.other_technical_skills],
  ].filter(([, list]) => Array.isArray(list) && list.length > 0);

  const additionalGroups = [
    ['Achievements', add.achievements],
    ['Awards', add.awards],
    ['Publications', add.publications],
    ['Research', add.research],
    ['Volunteer Experience', add.volunteer_experience],
    ['Positions of Responsibility', add.positions_of_responsibility],
    ['Languages', add.languages],
    ['Hobbies', add.hobbies],
    ['Professional Memberships', add.professional_memberships],
    ['References', add.references],
    ['Other Information', add.other_information],
  ].filter(([, list]) => Array.isArray(list) && list.length > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F3F4F6] hover:bg-neutral-200 text-xs font-semibold text-[#1F2937] cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Dashboard</span>
        </button>
        <span className="text-xs font-semibold text-[#4B5563]">
          {reviewedCount} / {totalSections} sections reviewed
        </span>
      </div>

      <div className="space-y-1">
        <h2 className="text-xl sm:text-2xl font-bold text-[#111827]">
          Preview Updated Resume Data
        </h2>
        <p className="text-xs sm:text-sm text-[#4B5563]">
          Verify your updated information below. Approving saves your edited version separately while keeping your original uploaded file intact.
        </p>
      </div>

      {attentionCount > 0 && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs sm:text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              {attentionCount} item(s) still flagged in &ldquo;Information That Needs Your Attention&rdquo;.
            </span>
          </div>
          <button
            type="button"
            onClick={onReviewAttention}
            className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-semibold text-amber-900 hover:bg-amber-100 shrink-0 cursor-pointer"
          >
            Review Flagged Items
          </button>
        </div>
      )}

      {/* Structured Resume Paper Preview */}
      <div className="p-5 sm:p-8 rounded-2xl bg-white border border-neutral-300 shadow-xs space-y-5 text-[#111827]">
        {/* Header / Personal Info */}
        <div className="border-b border-neutral-200 pb-4 space-y-1.5">
          <h3 className="text-xl sm:text-2xl font-bold text-[#111827]">
            {pi.full_name || 'Name Not Specified'}
          </h3>
          {pi.headline && <p className="text-sm font-medium text-[#EA580C]">{pi.headline}</p>}
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#4B5563]">
            {pi.email && <span>{pi.email}</span>}
            {pi.phone && <span>{pi.phone}</span>}
            {pi.location && <span>{pi.location}</span>}
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#1D4ED8]">
            {[pi.linkedin, pi.github, pi.portfolio, ...(pi.other_links || [])]
              .filter(Boolean)
              .map((url, idx) => (
                <a
                  key={idx}
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 hover:underline break-all"
                >
                  <span>{url}</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              ))}
          </div>
        </div>

        {/* Summary */}
        {summaryText && (
          <section className="space-y-1.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#6B7280]">
              Professional Summary
            </h4>
            <p className="text-xs sm:text-sm text-[#1F2937] leading-relaxed whitespace-pre-wrap">
              {summaryText}
            </p>
          </section>
        )}

        {/* Work Experience */}
        {parsedData.work_experience?.length > 0 && (
          <section className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#6B7280] border-b border-neutral-200 pb-1">
              Work Experience
            </h4>
            {parsedData.work_experience.map((exp, idx) => (
              <div key={exp.id || idx} className="space-y-1">
                <div className="flex flex-wrap justify-between gap-1">
                  <p className="text-sm font-bold text-[#111827]">
                    {exp.job_title || 'Role'}{exp.company_name ? ` — ${exp.company_name}` : ''}
                    {exp.employment_type ? ` (${exp.employment_type})` : ''}
                  </p>
                  <span className="text-xs text-[#6B7280]">
                    {[exp.start_date, exp.current ? 'Present' : exp.end_date].filter(Boolean).join(' – ')}
                  </span>
                </div>
                <ul className="list-disc pl-5 text-xs text-[#1F2937] space-y-0.5">
                  {[...(exp.responsibilities || []), ...(exp.achievements || [])].map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
                {exp.technologies_used?.length > 0 && (
                  <p className="text-[11px] text-[#4B5563]">
                    <strong>Technologies:</strong> {exp.technologies_used.join(', ')}
                  </p>
                )}
              </div>
            ))}
          </section>
        )}

        {/* Internships */}
        {parsedData.internships?.length > 0 && (
          <section className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#6B7280] border-b border-neutral-200 pb-1">
              Internships
            </h4>
            {parsedData.internships.map((intern, idx) => (
              <div key={intern.id || idx} className="space-y-1">
                <div className="flex flex-wrap justify-between gap-1">
                  <p className="text-sm font-bold text-[#111827]">
                    {intern.internship_title || 'Intern'}{intern.organization ? ` — ${intern.organization}` : ''}
                  </p>
                  <span className="text-xs text-[#6B7280]">
                    {intern.duration || [intern.start_date, intern.end_date].filter(Boolean).join(' – ')}
                  </span>
                </div>
                {intern.description && <p className="text-xs text-[#1F2937]">{intern.description}</p>}
                <ul className="list-disc pl-5 text-xs text-[#1F2937] space-y-0.5">
                  {[...(intern.responsibilities || []), ...(intern.achievements || [])].map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
                {intern.technologies?.length > 0 && (
                  <p className="text-[11px] text-[#4B5563]">
                    <strong>Technologies:</strong> {intern.technologies.join(', ')}
                  </p>
                )}
              </div>
            ))}
          </section>
        )}

        {/* Projects */}
        {parsedData.projects?.length > 0 && (
          <section className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#6B7280] border-b border-neutral-200 pb-1">
              Projects
            </h4>
            {parsedData.projects.map((proj, idx) => (
              <div key={proj.id || idx} className="space-y-1">
                <p className="text-sm font-bold text-[#111827]">
                  {proj.project_title || `Project #${idx + 1} (Untitled)`}
                  {proj.project_role ? ` • ${proj.project_role}` : ''}
                </p>
                {proj.description && (
                  <p className="text-xs text-[#1F2937] whitespace-pre-wrap">{proj.description}</p>
                )}
                {(proj.key_features?.length > 0 || proj.achievements?.length > 0) && (
                  <ul className="list-disc pl-5 text-xs text-[#1F2937] space-y-0.5">
                    {[...(proj.key_features || []), ...(proj.achievements || [])].map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                )}
                {proj.technologies_used?.length > 0 && (
                  <p className="text-[11px] text-[#4B5563]">
                    <strong>Stack:</strong> {proj.technologies_used.join(', ')}
                  </p>
                )}
              </div>
            ))}
          </section>
        )}

        {/* Education */}
        {parsedData.education?.length > 0 && (
          <section className="space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#6B7280] border-b border-neutral-200 pb-1">
              Education
            </h4>
            {parsedData.education.map((edu, idx) => (
              <div key={edu.id || idx} className="space-y-0.5">
                <div className="flex flex-wrap justify-between gap-1">
                  <p className="text-sm font-bold text-[#111827]">
                    {edu.institution || 'Institution Not Specified'}
                  </p>
                  <span className="text-xs text-[#6B7280]">
                    {edu.graduation_year || [edu.start_date, edu.end_date].filter(Boolean).join(' – ')}
                  </span>
                </div>
                <p className="text-xs text-[#374151]">
                  {[edu.degree, edu.course, edu.specialization, edu.cgpa_or_percentage]
                    .filter(Boolean)
                    .join(' • ')}
                </p>
              </div>
            ))}
          </section>
        )}

        {/* Skills */}
        {skillBuckets.length > 0 && (
          <section className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#6B7280] border-b border-neutral-200 pb-1">
              Skills
            </h4>
            <div className="space-y-1.5 text-xs">
              {skillBuckets.map(([catName, items]) => (
                <div key={catName}>
                  <span className="font-semibold text-[#111827]">{catName}: </span>
                  <span className="text-[#374151]">
                    {items
                      .map((sk) => (proficiencies[sk] ? `${sk} (${proficiencies[sk]})` : sk))
                      .join(', ')}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Certifications */}
        {parsedData.certifications?.length > 0 && (
          <section className="space-y-1.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#6B7280] border-b border-neutral-200 pb-1">
              Certifications
            </h4>
            <ul className="list-disc pl-5 text-xs text-[#1F2937] space-y-1">
              {parsedData.certifications.map((c, idx) => (
                <li key={c.id || idx}>
                  <strong>{c.certification_name || 'Certification'}</strong>
                  {c.issuing_organization ? ` — ${c.issuing_organization}` : ''}
                  {c.issue_date ? ` (${c.issue_date})` : ''}
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Additional & Custom */}
        {additionalGroups.map(([label, items]) => (
          <section key={label} className="space-y-1">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#6B7280] border-b border-neutral-200 pb-1">
              {label}
            </h4>
            <ul className="list-disc pl-5 text-xs text-[#1F2937] space-y-0.5">
              {items.map((it, idx) => (
                <li key={idx}>{it}</li>
              ))}
            </ul>
          </section>
        ))}

        {(parsedData.custom_sections || []).map((cs, idx) => (
          <section key={cs.id || idx} className="space-y-1">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#EA580C] border-b border-neutral-200 pb-1">
              {cs.section_title}
            </h4>
            <ul className="list-disc pl-5 text-xs text-[#1F2937] space-y-0.5">
              {(cs.items || []).map((it, i) => (
                <li key={i}>{it}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      {/* Original preservation note */}
      <div className="p-3.5 rounded-xl bg-[#F8F9FA] border border-neutral-200 flex items-center gap-2 text-xs text-[#4B5563]">
        <ShieldCheck className="w-4 h-4 text-[#F97316] shrink-0" />
        <span>Original uploaded document and raw extracted text remain preserved separately in MongoDB.</span>
      </div>

      {/* Final Approval Action */}
      <div className="flex flex-col sm:flex-row justify-between gap-3 pt-2 border-t border-neutral-200">
        <button
          type="button"
          onClick={onEditDashboard}
          className="px-5 py-3 rounded-xl bg-[#F3F4F6] hover:bg-neutral-200 text-xs sm:text-sm font-semibold text-[#111827] cursor-pointer"
        >
          Back to Review Dashboard
        </button>
        <button
          type="button"
          disabled={approving}
          onClick={onApprove}
          className="px-6 py-3.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-xs cursor-pointer disabled:opacity-60"
        >
          {approving ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Approving &amp; Finalizing...</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="w-4 h-4" />
              <span>Approve &amp; Continue to Phase 4</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
