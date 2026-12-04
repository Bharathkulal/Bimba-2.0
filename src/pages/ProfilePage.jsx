import React, { useEffect, useState } from 'react';
import {
  UserRound,
  LogOut,
  Save,
  Plus,
  Trash2,
  Loader2,
  AlertCircle,
  CheckCircle2,
  GraduationCap,
  Briefcase,
  Code2,
  Sliders,
  Bell,
} from 'lucide-react';
import { profileApi } from '../services/careerApi';

export default function ProfilePage({ user, onLogout }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  const [form, setForm] = useState({
    full_name: user?.name || user?.full_name || '',
    email: user?.email || '',
    headline: '',
    phone: '',
    location: '',
    college: '',
    program: '',
    graduation_year: '',
    bio: '',
    linkedin: '',
    github: '',
    portfolio: '',
    skillsText: '',
    interestsText: '',
    locationsText: '',
    preferred_work_mode: 'Any',
    career_goals: '',
    education: [],
    experience: [],
    notification_preferences: {
      job_alerts: true,
      ats_alerts: true,
      ai_tips: true,
    },
    completion_percentage: 0,
  });

  const loadProfile = async () => {
    setLoading(true);
    setError('');
    try {
      const p = await profileApi.getProfile();
      setForm({
        full_name: p.full_name || '',
        email: p.email || '',
        headline: p.headline || '',
        phone: p.phone || '',
        location: p.location || '',
        college: p.college || '',
        program: p.program || '',
        graduation_year: p.graduation_year || '',
        bio: p.bio || '',
        linkedin: p.linkedin || '',
        github: p.github || '',
        portfolio: p.portfolio || '',
        skillsText: (p.skills || []).join(', '),
        interestsText: (p.career_interests || []).join(', '),
        locationsText: (p.preferred_locations || []).join(', '),
        preferred_work_mode: p.preferred_work_mode || 'Any',
        career_goals: p.career_goals || '',
        education: Array.isArray(p.education) ? p.education : [],
        experience: Array.isArray(p.experience) ? p.experience : [],
        notification_preferences: p.notification_preferences || {
          job_alerts: true,
          ats_alerts: true,
          ai_tips: true,
        },
        completion_percentage: p.completion_percentage ?? 0,
      });
    } catch (err) {
      setError(err.message || 'Unable to load profile.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSavedMsg('');
    try {
      const splitCsv = (txt) =>
        (txt || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

      const updated = await profileApi.updateProfile({
        full_name: form.full_name.trim(),
        headline: form.headline,
        phone: form.phone,
        location: form.location,
        college: form.college,
        program: form.program,
        graduation_year: form.graduation_year,
        bio: form.bio,
        linkedin: form.linkedin,
        github: form.github,
        portfolio: form.portfolio,
        skills: splitCsv(form.skillsText),
        career_interests: splitCsv(form.interestsText),
        preferred_locations: splitCsv(form.locationsText),
        preferred_work_mode: form.preferred_work_mode,
        career_goals: form.career_goals,
        education: form.education,
        experience: form.experience,
        notification_preferences: form.notification_preferences,
      });
      setForm((prev) => ({
        ...prev,
        completion_percentage: updated.completion_percentage ?? prev.completion_percentage,
      }));
      setSavedMsg('Profile saved to MongoDB.');
    } catch (err) {
      setError(err.message || 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const addEdu = () =>
    setForm((prev) => ({
      ...prev,
      education: [...prev.education, { institution: '', degree: '', year: '', gpa: '' }],
    }));

  const addExp = () =>
    setForm((prev) => ({
      ...prev,
      experience: [...prev.experience, { company: '', role: '', duration: '', summary: '' }],
    }));

  if (loading) {
    return (
      <div className="py-20 text-center space-y-3">
        <Loader2 className="w-7 h-7 animate-spin text-[#D6B46A] mx-auto" />
        <p className="text-xs font-mono text-[#A0A0A0]">Loading your profile...</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-4xl mx-auto">
      {/* Header Card */}
      <div className="rounded-2xl bg-[#151515] border border-[#262626] p-5 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-[#D6B46A] text-black font-extrabold text-xl flex items-center justify-center shrink-0">
            {(form.full_name || form.email || 'U').charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-white truncate">
              {form.full_name || 'Your Profile'}
            </h1>
            <p className="text-xs text-[#A0A0A0] font-mono truncate">{form.email}</p>
            <div className="mt-2 flex items-center gap-2">
              <div className="w-28 h-1.5 rounded-full bg-[#0B0B0B] overflow-hidden">
                <div
                  className="h-full bg-[#D6B46A] rounded-full"
                  style={{ width: `${form.completion_percentage}%` }}
                />
              </div>
              <span className="text-[11px] font-mono text-[#D6B46A]">
                {form.completion_percentage}% Complete
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onLogout}
            className="px-4 py-2.5 rounded-xl bg-[#1C1212] hover:bg-[#2A1515] border border-red-500/30 text-red-400 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-xl bg-[#D6B46A] hover:bg-[#E4C680] text-black font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>Save Profile</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-[#1C1212] border border-red-500/40 text-red-200 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {savedMsg && (
        <div className="p-3.5 rounded-xl bg-[#131C14] border border-emerald-500/40 text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedMsg}</span>
        </div>
      )}

      {/* Personal Details */}
      <div className="rounded-2xl bg-[#191919] border border-[#262626] p-5 space-y-4">
        <div className="flex items-center gap-2 border-b border-[#262626] pb-3">
          <UserRound className="w-4 h-4 text-[#D6B46A]" />
          <h2 className="text-sm font-bold text-white">Personal &amp; Academic Details</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {[
            ['full_name', 'Full Name', 'e.g. Bharath Kulal'],
            ['headline', 'Target Role / Headline', 'e.g. BCA AI & ML Student • Python Developer'],
            ['phone', 'Phone Number', '+91 ...'],
            ['location', 'Current City / Location', 'Kundapura, Karnataka'],
            ['college', 'College / University', 'Dr. B. B. Hegde First Grade College'],
            ['program', 'Degree & Program', 'BCA AI & Machine Learning'],
            ['graduation_year', 'Graduation Year', '2026'],
            ['linkedin', 'LinkedIn URL', 'https://linkedin.com/in/...'],
            ['github', 'GitHub URL', 'https://github.com/...'],
            ['portfolio', 'Portfolio URL', 'https://...'],
          ].map(([key, label, ph]) => (
            <div key={key}>
              <label className="block text-[10px] font-mono uppercase text-[#A0A0A0] mb-1">
                {label}
              </label>
              <input
                type="text"
                value={form[key]}
                onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                placeholder={ph}
                className="w-full bg-[#0B0B0B] border border-[#262626] focus:border-[#D6B46A] rounded-xl px-3.5 py-2.5 text-xs text-white outline-none"
              />
            </div>
          ))}
        </div>

        <div>
          <label className="block text-[10px] font-mono uppercase text-[#A0A0A0] mb-1">Bio</label>
          <textarea
            rows={2}
            value={form.bio}
            onChange={(e) => setForm({ ...form, bio: e.target.value })}
            placeholder="Brief professional introduction..."
            className="w-full bg-[#0B0B0B] border border-[#262626] focus:border-[#D6B46A] rounded-xl px-3.5 py-2 text-xs text-white outline-none"
          />
        </div>
      </div>

      {/* Skills & Career Preferences */}
      <div className="rounded-2xl bg-[#191919] border border-[#262626] p-5 space-y-4">
        <div className="flex items-center gap-2 border-b border-[#262626] pb-3">
          <Code2 className="w-4 h-4 text-[#D6B46A]" />
          <h2 className="text-sm font-bold text-white">Skills &amp; Career Preferences</h2>
        </div>

        <div className="space-y-3.5">
          <div>
            <label className="block text-[10px] font-mono uppercase text-[#A0A0A0] mb-1">
              Skills (Comma-Separated)
            </label>
            <input
              type="text"
              value={form.skillsText}
              onChange={(e) => setForm({ ...form, skillsText: e.target.value })}
              placeholder="Python, FastAPI, React, SQL, Docker"
              className="w-full bg-[#0B0B0B] border border-[#262626] focus:border-[#D6B46A] rounded-xl px-3.5 py-2.5 text-xs text-white outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[10px] font-mono uppercase text-[#A0A0A0] mb-1">
                Career Interests (Comma-Separated)
              </label>
              <input
                type="text"
                value={form.interestsText}
                onChange={(e) => setForm({ ...form, interestsText: e.target.value })}
                placeholder="AI Engineering, Full-Stack Web, Cloud"
                className="w-full bg-[#0B0B0B] border border-[#262626] focus:border-[#D6B46A] rounded-xl px-3.5 py-2.5 text-xs text-white outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase text-[#A0A0A0] mb-1">
                Preferred Locations (Comma-Separated)
              </label>
              <input
                type="text"
                value={form.locationsText}
                onChange={(e) => setForm({ ...form, locationsText: e.target.value })}
                placeholder="Bangalore, Mangalore, Remote"
                className="w-full bg-[#0B0B0B] border border-[#262626] focus:border-[#D6B46A] rounded-xl px-3.5 py-2.5 text-xs text-white outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[10px] font-mono uppercase text-[#A0A0A0] mb-1">
                Preferred Work Mode
              </label>
              <select
                value={form.preferred_work_mode}
                onChange={(e) => setForm({ ...form, preferred_work_mode: e.target.value })}
                className="w-full bg-[#0B0B0B] border border-[#262626] focus:border-[#D6B46A] rounded-xl px-3.5 py-2.5 text-xs text-white outline-none"
              >
                <option value="Any">Any</option>
                <option value="Remote">Remote</option>
                <option value="Hybrid">Hybrid</option>
                <option value="On-site">On-site</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase text-[#A0A0A0] mb-1">
                Career Goals
              </label>
              <input
                type="text"
                value={form.career_goals}
                onChange={(e) => setForm({ ...form, career_goals: e.target.value })}
                placeholder="e.g. Secure an AI engineering internship or SDE role"
                className="w-full bg-[#0B0B0B] border border-[#262626] focus:border-[#D6B46A] rounded-xl px-3.5 py-2.5 text-xs text-white outline-none"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Education & Experience */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="rounded-2xl bg-[#191919] border border-[#262626] p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-[#262626] pb-3">
            <div className="flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-[#D6B46A]" />
              <h2 className="text-sm font-bold text-white">Education</h2>
            </div>
            <button
              type="button"
              onClick={addEdu}
              className="text-xs font-semibold text-[#D6B46A] flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </div>
          {form.education.length === 0 ? (
            <p className="text-xs text-[#A0A0A0]">No education entries added.</p>
          ) : (
            form.education.map((edu, i) => (
              <div key={i} className="p-3 rounded-xl bg-[#151515] border border-[#262626] space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-[10px] font-mono text-[#D6B46A]">Entry #{i + 1}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        education: prev.education.filter((_, idx) => idx !== i),
                      }))
                    }
                    className="text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <input
                  type="text"
                  placeholder="Institution"
                  value={edu.institution || ''}
                  onChange={(e) => {
                    const next = [...form.education];
                    next[i] = { ...next[i], institution: e.target.value };
                    setForm({ ...form, education: next });
                  }}
                  className="w-full bg-[#0B0B0B] border border-[#262626] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Degree"
                    value={edu.degree || ''}
                    onChange={(e) => {
                      const next = [...form.education];
                      next[i] = { ...next[i], degree: e.target.value };
                      setForm({ ...form, education: next });
                    }}
                    className="bg-[#0B0B0B] border border-[#262626] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                  />
                  <input
                    type="text"
                    placeholder="Year / GPA"
                    value={edu.year || ''}
                    onChange={(e) => {
                      const next = [...form.education];
                      next[i] = { ...next[i], year: e.target.value };
                      setForm({ ...form, education: next });
                    }}
                    className="bg-[#0B0B0B] border border-[#262626] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                  />
                </div>
              </div>
            ))
          )}
        </div>

        <div className="rounded-2xl bg-[#191919] border border-[#262626] p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-[#262626] pb-3">
            <div className="flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-[#D6B46A]" />
              <h2 className="text-sm font-bold text-white">Experience</h2>
            </div>
            <button
              type="button"
              onClick={addExp}
              className="text-xs font-semibold text-[#D6B46A] flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </div>
          {form.experience.length === 0 ? (
            <p className="text-xs text-[#A0A0A0]">No experience entries added.</p>
          ) : (
            form.experience.map((exp, i) => (
              <div key={i} className="p-3 rounded-xl bg-[#151515] border border-[#262626] space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-[10px] font-mono text-[#D6B46A]">Role #{i + 1}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        experience: prev.experience.filter((_, idx) => idx !== i),
                      }))
                    }
                    className="text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <input
                  type="text"
                  placeholder="Role & Company"
                  value={exp.role || ''}
                  onChange={(e) => {
                    const next = [...form.experience];
                    next[i] = { ...next[i], role: e.target.value };
                    setForm({ ...form, experience: next });
                  }}
                  className="w-full bg-[#0B0B0B] border border-[#262626] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                />
                <input
                  type="text"
                  placeholder="Duration & Summary"
                  value={exp.summary || ''}
                  onChange={(e) => {
                    const next = [...form.experience];
                    next[i] = { ...next[i], summary: e.target.value };
                    setForm({ ...form, experience: next });
                  }}
                  className="w-full bg-[#0B0B0B] border border-[#262626] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                />
              </div>
            ))
          )}
        </div>
      </div>

      {/* Notifications & Save Footer */}
      <div className="rounded-2xl bg-[#191919] border border-[#262626] p-5 space-y-3">
        <div className="flex items-center gap-2 border-b border-[#262626] pb-3">
          <Bell className="w-4 h-4 text-[#D6B46A]" />
          <h2 className="text-sm font-bold text-white">Notification Preferences</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          {[
            ['job_alerts', 'Job & internship alerts'],
            ['ats_alerts', 'ATS score alerts'],
            ['ai_tips', 'AI career tips'],
          ].map(([key, label]) => (
            <label
              key={key}
              className="flex items-center justify-between p-3 rounded-xl bg-[#151515] border border-[#262626] cursor-pointer"
            >
              <span className="text-[#A0A0A0]">{label}</span>
              <input
                type="checkbox"
                checked={Boolean(form.notification_preferences?.[key])}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    notification_preferences: {
                      ...prev.notification_preferences,
                      [key]: e.target.checked,
                    },
                  }))
                }
                className="accent-[#D6B46A] w-4 h-4"
              />
            </label>
          ))}
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={saving}
            className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#D6B46A] hover:bg-[#E4C680] text-black font-bold text-xs uppercase tracking-wider cursor-pointer disabled:opacity-60"
          >
            {saving ? 'Saving Changes...' : 'Save All Profile Changes'}
          </button>
        </div>
      </div>
    </form>
  );
}
