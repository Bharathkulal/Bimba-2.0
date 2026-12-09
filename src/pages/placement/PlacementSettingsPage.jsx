import React, { useEffect, useState } from 'react';
import { Settings, Save, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { placementApi } from '../../services/placementApi';

export default function PlacementSettingsPage() {
  const [form, setForm] = useState({
    default_academic_year: '2026-27',
    min_eligible_cgpa: 6.0,
    email_notifications: true,
  });
  const [collegeName, setCollegeName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await placementApi.getSettings();
        if (!active) return;
        setCollegeName(res.college_name || '');
        setForm({
          default_academic_year: res.default_academic_year || '2026-27',
          min_eligible_cgpa: res.min_eligible_cgpa ?? 6.0,
          email_notifications: Boolean(res.email_notifications),
        });
      } catch (err) {
        if (active) setError(err.message || 'Unable to load portal settings.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSavedMsg('');
    try {
      await placementApi.updateSettings({
        default_academic_year: form.default_academic_year.trim(),
        min_eligible_cgpa: Number(form.min_eligible_cgpa),
        email_notifications: Boolean(form.email_notifications),
      });
      setSavedMsg('Placement portal settings saved to MongoDB.');
    } catch (err) {
      setError(err.message || 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="py-16 text-center space-y-2">
        <Loader2 className="w-6 h-6 animate-spin text-orange-600 mx-auto" />
        <p className="text-xs text-slate-500">Loading settings...</p>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSave}
      className="max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-5"
    >
      <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
        <Settings className="w-5 h-5 text-orange-600" />
        <div>
          <h1 className="text-lg font-bold text-slate-900">Placement Portal Settings</h1>
          <p className="text-xs text-slate-500">{collegeName}</p>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {savedMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedMsg}</span>
        </div>
      )}

      <div className="space-y-4 text-xs">
        <div>
          <label className="block font-semibold text-slate-700 mb-1" htmlFor="default-ay-input">
            Default Academic Year
          </label>
          <input
            id="default-ay-input"
            type="text"
            value={form.default_academic_year}
            onChange={(e) => setForm({ ...form, default_academic_year: e.target.value })}
            placeholder="2026-27"
            required
            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-900 outline-none focus:border-orange-500"
          />
        </div>

        <div>
          <label className="block font-semibold text-slate-700 mb-1" htmlFor="min-cgpa-input">
            Default Minimum Eligible CGPA
          </label>
          <input
            id="min-cgpa-input"
            type="number"
            step="0.1"
            min="0"
            max="10"
            value={form.min_eligible_cgpa}
            onChange={(e) => setForm({ ...form, min_eligible_cgpa: e.target.value })}
            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-900 outline-none focus:border-orange-500"
          />
        </div>

        <label className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
          <span className="font-medium text-slate-700">Placement activity notifications</span>
          <input
            type="checkbox"
            checked={form.email_notifications}
            onChange={(e) => setForm({ ...form, email_notifications: e.target.checked })}
            className="accent-orange-600 w-4 h-4"
          />
        </label>
      </div>

      <div className="pt-2 flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-semibold text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>Save Settings</span>
        </button>
      </div>
    </form>
  );
}
