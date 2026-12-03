import React from 'react';
import { DEFAULT_SECTION_ORDER } from '../../services/resumeApi';

function sanitizePreviewHtml(htmlString) {
  if (!htmlString) return '';
  // Strip script/style/event attributes for safe rendering in preview
  return htmlString
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/on\w+="[^"]*"/gi, '')
    .replace(/on\w+='[^']*'/gi, '');
}

const FONT_CLASS_MAP = {
  inter: "font-['Inter',sans-serif]",
  roboto: "font-['Roboto',sans-serif]",
  georgia: "font-['Georgia',serif]",
  merriweather: "font-['Merriweather',Georgia,serif]",
  mono: "font-['JetBrains_Mono',monospace]",
};

const SIZE_CLASSES = {
  compact: { name: 'text-lg', heading: 'text-[10.5px]', body: 'text-[10.5px] leading-snug' },
  standard: { name: 'text-xl', heading: 'text-[11px]', body: 'text-[11.5px] leading-relaxed' },
  relaxed: { name: 'text-2xl', heading: 'text-xs', body: 'text-xs leading-relaxed' },
};

const SPACING_CLASSES = {
  tight: 'space-y-2.5 p-6',
  normal: 'space-y-3.5 p-7',
  spacious: 'space-y-5 p-9',
};

export default function ResumePreview({ resumeData }) {
  if (!resumeData) return null;

  const pi = resumeData.personal_info || {};
  const fmt = resumeData.formatting || {};
  const templateId = fmt.template_id || 'technical-ats';
  const fontClass = FONT_CLASS_MAP[fmt.font_family] || FONT_CLASS_MAP.inter;
  const sizeSpec = SIZE_CLASSES[fmt.font_size] || SIZE_CLASSES.standard;
  const spaceSpec = SPACING_CLASSES[fmt.section_spacing] || SPACING_CLASSES.normal;
  const accentColor = fmt.accent_color || '#8B6914';

  const sectionOrder =
    Array.isArray(resumeData.section_order) && resumeData.section_order.length > 0
      ? resumeData.section_order
      : DEFAULT_SECTION_ORDER;

  const isCentered = templateId === 'executive-classic' || templateId === 'technical-ats';

  const contactItems = [pi.location, pi.email, pi.phone].filter((v) => v && v.trim());
  const linkItems = [pi.linkedin, pi.github, pi.portfolio].filter((v) => v && v.trim());

  const SectionHeading = ({ title }) => (
    <div className="mb-1.5">
      <h3
        className={`font-bold uppercase tracking-wider ${sizeSpec.heading}`}
        style={{
          color: templateId === 'modern-minimal' ? accentColor : '#111827',
        }}
      >
        {title}
      </h3>
      {templateId !== 'modern-minimal' && <div className="h-[1px] bg-neutral-300 mt-0.5" />}
    </div>
  );

  const RichBlock = ({ html }) => {
    if (!html || !html.trim()) return null;
    return (
      <div
        className={`text-neutral-800 ${sizeSpec.body} [&_ul]:list-disc [&_ul]:pl-4 [&_ol]:list-decimal [&_ol]:pl-4 [&_p]:my-0.5 [&_li]:my-0.5 [&_a]:underline [&_a]:text-blue-700`}
        dangerouslySetInnerHTML={{ __html: sanitizePreviewHtml(html) }}
      />
    );
  };

  const renderSection = (key) => {
    if (key === 'summary') {
      if (!resumeData.summary_html?.trim()) return null;
      return (
        <section key="summary">
          <SectionHeading title="Professional Summary" />
          <RichBlock html={resumeData.summary_html} />
        </section>
      );
    }

    if (key === 'experience') {
      if (!resumeData.experience?.length) return null;
      return (
        <section key="experience">
          <SectionHeading title="Experience" />
          <div className="space-y-2.5">
            {resumeData.experience.map((exp, idx) => (
              <div key={exp.id || idx}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h4 className={`font-bold text-neutral-950 ${sizeSpec.body}`}>
                    {exp.role || 'Role'}
                    {exp.company ? ` — ${exp.company}` : ''}
                  </h4>
                  <span className="text-[10px] text-neutral-600 font-medium">
                    {[exp.start_date, exp.current ? 'Present' : exp.end_date].filter(Boolean).join(' – ')}
                    {exp.location ? ` • ${exp.location}` : ''}
                  </span>
                </div>
                <RichBlock html={exp.description_html} />
              </div>
            ))}
          </div>
        </section>
      );
    }

    if (key === 'projects') {
      if (!resumeData.projects?.length) return null;
      return (
        <section key="projects">
          <SectionHeading title="Projects" />
          <div className="space-y-2.5">
            {resumeData.projects.map((proj, idx) => (
              <div key={proj.id || idx}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h4 className={`font-bold text-neutral-950 ${sizeSpec.body}`}>
                    {proj.name || 'Project'}
                    {proj.role ? ` (${proj.role})` : ''}
                  </h4>
                  <span className="text-[10px] text-neutral-600">
                    {[proj.start_date, proj.end_date].filter(Boolean).join(' – ')}
                  </span>
                </div>
                {(proj.tech_stack?.length > 0 || proj.link) && (
                  <p className="text-[10px] text-neutral-600 mb-0.5">
                    {proj.tech_stack?.length > 0 && `Tech: ${proj.tech_stack.join(', ')}`}
                    {proj.tech_stack?.length > 0 && proj.link ? ' • ' : ''}
                    {proj.link}
                  </p>
                )}
                <RichBlock html={proj.description_html} />
              </div>
            ))}
          </div>
        </section>
      );
    }

    if (key === 'technical_skills') {
      const ts = resumeData.technical_skills || {};
      const groups = [
        ['Languages', ts.languages],
        ['Frameworks & Libraries', ts.frameworks],
        ['Tools & Platforms', ts.tools],
        ['Databases', ts.databases],
        ['Soft Skills', ts.soft_skills],
        ['Core Competencies', ts.all_skills],
      ].filter(([, list]) => Array.isArray(list) && list.length > 0);

      if (groups.length === 0) return null;
      return (
        <section key="technical_skills">
          <SectionHeading title="Technical Skills" />
          <div className={`space-y-1 text-neutral-800 ${sizeSpec.body}`}>
            {groups.map(([label, items]) => (
              <p key={label}>
                <strong className="text-neutral-950">{label}:</strong> {items.join(', ')}
              </p>
            ))}
          </div>
        </section>
      );
    }

    if (key === 'education') {
      if (!resumeData.education?.length) return null;
      return (
        <section key="education">
          <SectionHeading title="Education" />
          <div className="space-y-2">
            {resumeData.education.map((edu, idx) => {
              const degreeLine = [edu.degree, edu.field_of_study].filter(Boolean).join(' in ');
              return (
                <div key={edu.id || idx}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h4 className={`font-bold text-neutral-950 ${sizeSpec.body}`}>
                      {degreeLine || edu.institution}
                      {degreeLine && edu.institution ? ` — ${edu.institution}` : ''}
                    </h4>
                    <span className="text-[10px] text-neutral-600">
                      {[edu.start_date, edu.end_date].filter(Boolean).join(' – ')}
                      {edu.gpa ? ` • GPA: ${edu.gpa}` : ''}
                    </span>
                  </div>
                  <RichBlock html={edu.description_html} />
                </div>
              );
            })}
          </div>
        </section>
      );
    }

    if (key === 'certifications') {
      if (!resumeData.certifications?.length) return null;
      return (
        <section key="certifications">
          <SectionHeading title="Certifications" />
          <ul className={`list-disc pl-4 space-y-0.5 text-neutral-800 ${sizeSpec.body}`}>
            {resumeData.certifications.map((cert, idx) => (
              <li key={cert.id || idx}>
                {[cert.name, cert.issuer, cert.issue_date].filter(Boolean).join(' — ')}
              </li>
            ))}
          </ul>
        </section>
      );
    }

    if (key === 'achievements') {
      if (!resumeData.achievements?.length) return null;
      return (
        <section key="achievements">
          <SectionHeading title="Achievements" />
          <div className="space-y-1.5">
            {resumeData.achievements.map((ach, idx) => (
              <div key={ach.id || idx}>
                <h4 className={`font-bold text-neutral-950 ${sizeSpec.body}`}>
                  {[ach.title, ach.issuer, ach.date].filter(Boolean).join(' — ')}
                </h4>
                <RichBlock html={ach.description_html} />
              </div>
            ))}
          </div>
        </section>
      );
    }

    return null;
  };

  return (
    <div
      className={`bg-white text-neutral-900 rounded-xl shadow-2xl border border-neutral-300 ${fontClass} ${spaceSpec} min-h-[680px]`}
    >
      {/* Header */}
      <header
        className={`pb-3 border-b-2 ${isCentered ? 'text-center' : 'text-left'}`}
        style={{ borderColor: accentColor }}
      >
        <h1
          className={`font-extrabold tracking-tight text-neutral-950 ${sizeSpec.name} ${
            templateId === 'technical-ats' ? 'uppercase' : ''
          }`}
        >
          {pi.full_name?.trim() || 'Candidate Name'}
        </h1>
        {pi.headline?.trim() && (
          <p className="text-xs font-semibold mt-0.5" style={{ color: accentColor }}>
            {pi.headline}
          </p>
        )}
        {contactItems.length > 0 && (
          <p className="text-[10.5px] text-neutral-600 mt-1">{contactItems.join('  •  ')}</p>
        )}
        {linkItems.length > 0 && (
          <p className="text-[10px] text-neutral-500 mt-0.5 break-all">{linkItems.join('  |  ')}</p>
        )}
      </header>

      {/* Ordered Sections */}
      {sectionOrder.map((key) => renderSection(key))}

      {/* Custom Sections */}
      {Array.isArray(resumeData.custom_sections) &&
        resumeData.custom_sections.map((cs, idx) =>
          cs.title?.trim() || cs.content_html?.trim() ? (
            <section key={cs.id || idx}>
              <SectionHeading title={cs.title || 'Additional Information'} />
              <RichBlock html={cs.content_html} />
            </section>
          ) : null
        )}
    </div>
  );
}
