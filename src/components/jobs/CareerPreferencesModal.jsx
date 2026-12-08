import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Plus, SlidersHorizontal, Save, Loader2, MapPin, Briefcase, Sparkles } from 'lucide-react';

const ROLE_PRESETS = [
  'AI Engineer',
  'Machine Learning Engineer',
  'Data Scientist',
  'Data Analyst',
  'Python Developer',
  'Backend Developer',
  'Frontend Developer',
  'Full-Stack Developer',
  'Software Engineer',
  'Cloud Engineer',
  'DevOps Engineer',
];

const LOCATION_PRESETS = [
  'India',
  'Karnataka',
  'Bengaluru',
  'Mangaluru',
  'Udupi',
  'Remote',
  'International opportunities',
  'Germany',
];

const EMPLOYMENT_PRESETS = ['Internship', 'Full-Time', 'Part-Time', 'Contract'];
const WORK_MODE_PRESETS = ['Remote', 'Hybrid', 'On-site'];
const EXPERIENCE_LEVELS = ['', 'Student / Fresher', 'Entry-level', 'Mid-level', 'Senior'];
const COMPANY_SIZES = ['', 'Any', 'Startup', 'Mid-size', 'Enterprise'];

export default function CareerPreferencesModal({
  isOpen,
  onClose,
  initialPreferences,
  onSave,
}) {
  const [form, setForm] = useState(() => ({
    career_interests: initialPreferences?.career_interests || [],
    preferred_locations: initialPreferences?.preferred_locations || [],
    employment_types: initialPreferences?.employment_types || [],
    work_modes: initialPreferences?.work_modes || [],
    preferred_work_mode: initialPreferences?.preferred_work_mode || 'Any',
    experience_level: initialPreferences?.experience_level || '',
    expected_salary_or_stipend: initialPreferences?.expected_salary_or_stipend || '',
    preferred_industries_text: (initialPreferences?.preferred_industries || []).join(', '),
    company_size: initialPreferences?.company_size || '',
    willing_to_relocate: initialPreferences?.willing_to_relocate ?? null,
    preferred_tech_text: (initialPreferences?.preferred_technologies || []).join(', '),
    career_goals: initialPreferences?.career_goals || '',
  }));
  const [customRole, setCustomRole] = useState('');
  const [customLocation, setCustomLocation] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setForm({
      career_interests: initialPreferences?.career_interests || [],
      preferred_locations: initialPreferences?.preferred_locations || [],
      employment_types: initialPreferences?.employment_types || [],
      work_modes: initialPreferences?.work_modes || [],
      preferred_work_mode: initialPreferences?.preferred_work_mode || 'Any',
      experience_level: initialPreferences?.experience_level || '',
      expected_salary_or_stipend: initialPreferences?.expected_salary_or_stipend || '',
      preferred_industries_text: (initialPreferences?.preferred_industries || []).join(', '),
      company_size: initialPreferences?.company_size || '',
      willing_to_relocate: initialPreferences?.willing_to_relocate ?? null,
      preferred_tech_text: (initialPreferences?.preferred_technologies || []).join(', '),
      career_goals: initialPreferences?.career_goals || '',
    });
  }, [isOpen, initialPreferences]);

  const toggleItem = (key, value) => {
    setForm((prev) => {
      const list = prev[key] || [];
      const exists = list.some((x) => x.toLowerCase() === value.toLowerCase());
      return {
        ...prev,
        [key]: exists
          ? list.filter((x) => x.toLowerCase() !== value.toLowerCase())
          : [...list, value],
      };
    });
  };

  const addCustom = (key, value, setter) => {
    const clean = value.trim();
    if (!clean) return;
    setForm((prev) => {
      const list = prev[key] || [];
      if (list.some((x) => x.toLowerCase() === clean.toLowerCase())) return prev;
      return { ...prev, [key]: [...list, clean] };
    });
    setter('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const splitCsv = (s) =>
        (s || '')
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean);
      await onSave({
        career_interests: form.career_interests,
        preferred_locations: form.preferred_locations,
        employment_types: form.employment_types,
        work_modes: form.work_modes,
        preferred_work_mode:
          form.work_modes.length === 1 ? form.work_modes[0] : form.preferred_work_mode || 'Any',
        experience_level: form.experience_level,
        expected_salary_or_stipend: form.expected_salary_or_stipend.trim(),
        preferred_industries: splitCsv(form.preferred_industries_text),
        company_size: form.company_size,
        willing_to_relocate: form.willing_to_relocate,
        preferred_technologies: splitCsv(form.preferred_tech_text),
        career_goals: form.career_goals.trim(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/85 backdrop-blur-xs">
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            className="w-full sm:max-w-2xl bg-[#151515] border border-[#2A2A2A] rounded-t-2xl sm:rounded-2xl max-h-[90vh] overflow-y-auto"
          >
            <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5">
              {/* Header */}
              <div className="flex items-start justify-between border-b border-[#262626] pb-3.5">
                <div>
                  <div className="flex items-center gap-2 text-[#D6B46A]">
                    <SlidersHorizontal className="w-4 h-4" />
                    <span className="text-[11px] font-mono uppercase tracking-wider">
                      Career Preferences
                    </span>
                  </div>
                  <h2 className="text-lg font-bold text-white mt-0.5">
                    Personalize Opportunities
                  </h2>
                  <p className="text-xs text-[#A0A0A0]">
                    All fields are optional — select only what matters to you.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="p-2 rounded-xl bg-[#1C1C1C] text-[#A0A0A0] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Career Interests */}
              <div className="space-y-2.5">
                <label className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#D6B46A]" /> Target Roles &amp; Career Interests
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[...new Set([...ROLE_PRESETS, ...form.career_interests])].map((role) => {
                    const active = form.career_interests.some(
                      (x) => x.toLowerCase() === role.toLowerCase()
                    );
                    return (
                      <button
                        key={role}
                        type="button"
                        onClick={() => toggleItem('career_interests', role)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs cursor-pointer border transition-colors ${
                          active
                            ? 'bg-[#D6B46A] text-black font-semibold border-[#D6B46A]'
                            : 'bg-[#191919] text-[#B5B5B5] border-[#262626] hover:border-[#444]'
                        }`}
                      >
                        {role}
                      </button>
                    );
                  })}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customRole}
                    onChange={(e) => setCustomRole(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addCustom('career_interests', customRole, setCustomRole);
                      }
                    }}
                    placeholder="Add custom role (e.g. Prompt Engineer)"
                    className="flex-1 bg-[#0B0B0B] border border-[#262626] rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-[#D6B46A]"
                  />
                  <button
                    type="button"
                    onClick={() => addCustom('career_interests', customRole, setCustomRole)}
                    className="px-3 py-2 rounded-xl bg-[#1F1F1F] border border-[#333] text-xs font-semibold text-[#D6B46A] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add
                  </button>
                </div>
              </div>

              {/* Preferred Locations */}
              <div className="space-y-2.5">
                <label className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#D6B46A]" /> Preferred Locations
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[...new Set([...LOCATION_PRESETS, ...form.preferred_locations])].map((loc) => {
                    const active = form.preferred_locations.some(
                      (x) => x.toLowerCase() === loc.toLowerCase()
                    );
                    return (
                      <button
                        key={loc}
                        type="button"
                        onClick={() => toggleItem('preferred_locations', loc)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs cursor-pointer border transition-colors ${
                          active
                            ? 'bg-[#D6B46A] text-black font-semibold border-[#D6B46A]'
                            : 'bg-[#191919] text-[#B5B5B5] border-[#262626] hover:border-[#444]'
                        }`}
                      >
                        {loc}
                      </button>
                    );
                  })}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customLocation}
                    onChange={(e) => setCustomLocation(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addCustom('preferred_locations', customLocation, setCustomLocation);
                      }
                    }}
                    placeholder="Add custom city or country (e.g. Pune, Netherlands)"
                    className="flex-1 bg-[#0B0B0B] border border-[#262626] rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-[#D6B46A]"
                  />
                  <button
                    type="button"
                    onClick={() => addCustom('preferred_locations', customLocation, setCustomLocation)}
                    className="px-3 py-2 rounded-xl bg-[#1F1F1F] border border-[#333] text-xs font-semibold text-[#D6B46A] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add
                  </button>
                </div>
              </div>

              {/* Employment Types & Work Modes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-white flex items-center gap-1.5">
                    <Briefcase className="w-3.5 h-3.5 text-[#D6B46A]" /> Employment Type
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {EMPLOYMENT_PRESETS.map((et) => {
                      const active = form.employment_types.some(
                        (x) => x.toLowerCase() === et.toLowerCase()
                      );
                      return (
                        <button
                          key={et}
                          type="button"
                          onClick={() => toggleItem('employment_types', et)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs cursor-pointer border ${
                            active
                              ? 'bg-[#26231C] border-[#D6B46A] text-[#D6B46A] font-semibold'
                              : 'bg-[#191919] border-[#262626] text-[#A0A0A0]'
                          }`}
                        >
                          {et}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-semibold text-white block">Work Mode</label>
                  <div className="flex flex-wrap gap-1.5">
                    {WORK_MODE_PRESETS.map((wm) => {
                      const active = form.work_modes.some(
                        (x) => x.toLowerCase() === wm.toLowerCase()
                      );
                      return (
                        <button
                          key={wm}
                          type="button"
                          onClick={() => toggleItem('work_modes', wm)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs cursor-pointer border ${
                            active
                              ? 'bg-[#26231C] border-[#D6B46A] text-[#D6B46A] font-semibold'
                              : 'bg-[#191919] border-[#262626] text-[#A0A0A0]'
                          }`}
                        >
                          {wm}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Additional Optional Preferences */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[10px] font-mono uppercase text-[#A0A0A0] mb-1">
                    Experience Level
                  </label>
                  <select
                    value={form.experience_level}
                    onChange={(e) => setForm({ ...form, experience_level: e.target.value })}
                    className="w-full bg-[#0B0B0B] border border-[#262626] rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-[#D6B46A]"
                  >
                    <option value="">Auto-detect from resume</option>
                    {EXPERIENCE_LEVELS.filter(Boolean).map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-mono uppercase text-[#A0A0A0] mb-1">
                    Expected Salary / Stipend (Optional)
                  </label>
                  <input
                    type="text"
                    value={form.expected_salary_or_stipend}
                    onChange={(e) =>
                      setForm({ ...form, expected_salary_or_stipend: e.target.value })
                    }
                    placeholder="e.g. ₹25,000/mo stipend or 6 LPA"
                    className="w-full bg-[#0B0B0B] border border-[#262626] rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-[#D6B46A]"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-mono uppercase text-[#A0A0A0] mb-1">
                    Preferred Industry (Comma-Separated)
                  </label>
                  <input
                    type="text"
                    value={form.preferred_industries_text}
                    onChange={(e) =>
                      setForm({ ...form, preferred_industries_text: e.target.value })
                    }
                    placeholder="AI/SaaS, FinTech, HealthTech"
                    className="w-full bg-[#0B0B0B] border border-[#262626] rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-[#D6B46A]"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-mono uppercase text-[#A0A0A0] mb-1">
                    Company Size &amp; Relocation
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={form.company_size}
                      onChange={(e) => setForm({ ...form, company_size: e.target.value })}
                      className="bg-[#0B0B0B] border border-[#262626] rounded-xl px-2.5 py-2 text-xs text-white outline-none"
                    >
                      <option value="">Any Size</option>
                      {COMPANY_SIZES.filter(Boolean).map((sz) => (
                        <option key={sz} value={sz}>
                          {sz}
                        </option>
                      ))}
                    </select>
                    <select
                      value={
                        form.willing_to_relocate === null
                          ? ''
                          : form.willing_to_relocate
                          ? 'yes'
                          : 'no'
                      }
                      onChange={(e) =>
                        setForm({
                          ...form,
                          willing_to_relocate:
                            e.target.value === '' ? null : e.target.value === 'yes',
                        })
                      }
                      className="bg-[#0B0B0B] border border-[#262626] rounded-xl px-2.5 py-2 text-xs text-white outline-none"
                    >
                      <option value="">Relocate: Unset</option>
                      <option value="yes">Willing to Relocate</option>
                      <option value="no">Prefer Local/Remote</option>
                    </select>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase text-[#A0A0A0] mb-1">
                  Preferred Technologies (Comma-Separated)
                </label>
                <input
                  type="text"
                  value={form.preferred_tech_text}
                  onChange={(e) => setForm({ ...form, preferred_tech_text: e.target.value })}
                  placeholder="Python, PyTorch, FastAPI, React, Docker"
                  className="w-full bg-[#0B0B0B] border border-[#262626] rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-[#D6B46A]"
                />
              </div>

              {/* Footer */}
              <div className="pt-3 border-t border-[#262626] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl bg-[#1C1C1C] text-xs font-semibold text-[#A0A0A0] hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl bg-[#D6B46A] hover:bg-[#E4C680] text-black text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>Save &amp; Re-Rank Matches</span>
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
