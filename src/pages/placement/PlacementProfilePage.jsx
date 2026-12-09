import React, { useEffect, useState } from 'react';
import { UserCircle2, Building2, Mail, ShieldCheck, Loader2, AlertCircle } from 'lucide-react';
import { placementApi } from '../../services/placementApi';

export default function PlacementProfilePage() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await placementApi.getProfile();
        if (active) setProfile(res);
      } catch (err) {
        if (active) setError(err.message || 'Unable to load officer profile.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="py-16 text-center space-y-2">
        <Loader2 className="w-6 h-6 animate-spin text-orange-600 mx-auto" />
        <p className="text-xs text-slate-500">Loading officer profile...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white rounded-2xl border border-red-200 p-6 text-xs text-red-700 flex items-center gap-2">
        <AlertCircle className="w-4 h-4 shrink-0" />
        <span>{error}</span>
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-5">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 flex items-center gap-4">
        <div className="w-14 h-14 rounded-2xl bg-orange-600 text-white font-bold text-xl flex items-center justify-center shrink-0">
          {(profile?.full_name || 'P').charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-slate-900 truncate">{profile?.full_name}</h1>
          <p className="text-xs text-slate-500 mt-0.5">{profile?.designation}</p>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1">
          <div className="text-slate-500 flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5 text-orange-600" /> Authorized College
          </div>
          <div className="font-semibold text-slate-900">{profile?.college_name}</div>
          <div className="text-[11px] text-slate-500 font-mono">ID: {profile?.college_id}</div>
        </div>
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1">
          <div className="text-slate-500 flex items-center gap-1.5">
            <Mail className="w-3.5 h-3.5 text-orange-600" /> Account Email
          </div>
          <div className="font-semibold text-slate-900">{profile?.email}</div>
          {profile?.username && (
            <div className="text-[11px] text-slate-500 font-mono">User: {profile.username}</div>
          )}
        </div>
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1">
          <div className="text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-orange-600" /> Portal Role
          </div>
          <div className="font-semibold text-slate-900">{profile?.role}</div>
        </div>
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1">
          <div className="text-slate-500 flex items-center gap-1.5">
            <UserCircle2 className="w-3.5 h-3.5 text-orange-600" /> Default Academic Year
          </div>
          <div className="font-semibold text-slate-900">{profile?.default_academic_year}</div>
        </div>
      </div>
    </div>
  );
}
