import React from 'react';
import { Link } from 'react-router-dom';
import { Clock, ArrowLeft } from 'lucide-react';

export default function PlacementComingSoonPage({ title }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-8 sm:p-12 text-center max-w-xl mx-auto mt-6 space-y-4">
      <div className="w-12 h-12 rounded-2xl bg-orange-50 border border-orange-200 text-orange-600 flex items-center justify-center mx-auto">
        <Clock className="w-6 h-6" />
      </div>
      <div className="space-y-1.5">
        <span className="inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-slate-100 text-slate-600">
          Coming Soon
        </span>
        <h1 className="text-xl font-bold text-slate-900">{title}</h1>
        <p className="text-xs sm:text-sm text-slate-600">
          This module is scheduled for the upcoming Placement Officer release. No placeholder data is
          displayed here.
        </p>
      </div>
      <Link
        to="/placement/dashboard"
        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-semibold text-xs"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Dashboard</span>
      </Link>
    </div>
  );
}
