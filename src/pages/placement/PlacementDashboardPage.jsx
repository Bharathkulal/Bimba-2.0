import React, { useCallback, useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Users,
  UserCheck,
  Award,
  UserX,
  Building2,
  CalendarRange,
  Briefcase,
  Percent,
  RefreshCw,
  AlertCircle,
  Calendar,
  Activity,
  TrendingUp,
  TrendingDown,
  Inbox,
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Legend,
} from 'recharts';
import { placementApi } from '../../services/placementApi';

const OVERVIEW_COLORS = ['#EA580C', '#94A3B8', '#0EA5E9', '#F59E0B'];

function formatDate(val) {
  if (!val) return 'Not specified';
  try {
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return String(val);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return String(val);
  }
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Loading dashboard">
      <div className="h-28 rounded-2xl bg-white border border-slate-200 p-6" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 8 }).map((_, idx) => (
          <div key={idx} className="h-28 rounded-2xl bg-white border border-slate-200 p-5 space-y-3">
            <div className="h-3 w-24 bg-slate-200 rounded" />
            <div className="h-7 w-16 bg-slate-200 rounded" />
            <div className="h-2.5 w-36 bg-slate-100 rounded" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="h-80 rounded-2xl bg-white border border-slate-200 p-6" />
        <div className="h-80 rounded-2xl bg-white border border-slate-200 p-6" />
      </div>
    </div>
  );
}

export default function PlacementDashboardPage() {
  const outlet = useOutletContext() || {};
  const { setRecentNotifications, setAcademicYear: setHeaderYear } = outlet;

  const [selectedYear, setSelectedYear] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(
    async (yearParam = selectedYear) => {
      setLoading(true);
      setError('');
      try {
        const res = await placementApi.getDashboard(yearParam);
        setData(res);
        if (setRecentNotifications) {
          setRecentNotifications(res.recent_activities || []);
        }
        if (setHeaderYear) {
          setHeaderYear(res.academic_year || '');
        }
      } catch (err) {
        setError(err.message || 'Unable to load placement dashboard data.');
      } finally {
        setLoading(false);
      }
    },
    [selectedYear, setRecentNotifications, setHeaderYear]
  );

  useEffect(() => {
    loadDashboard(selectedYear);
  }, [selectedYear]);

  if (loading && !data) {
    return <DashboardSkeleton />;
  }

  if (error && !data) {
    return (
      <div className="bg-white rounded-2xl border border-red-200 p-8 text-center space-y-4 shadow-xs">
        <AlertCircle className="w-9 h-9 text-red-500 mx-auto" />
        <div className="space-y-1">
          <h2 className="text-base font-bold text-slate-900">Dashboard Unavailable</h2>
          <p className="text-xs text-slate-600 max-w-md mx-auto">{error}</p>
        </div>
        <button
          type="button"
          onClick={() => loadDashboard(selectedYear)}
          className="px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const prev = data?.previous_year_comparison || null;
  const overview = data?.placement_overview || {
    placed: data?.placed_students || 0,
    unplaced: data?.unplaced_students || 0,
    participating_in_recruitment: 0,
    not_yet_placed: 0,
  };
  const departments = data?.department_statistics || [];
  const activities = data?.recent_activities || [];
  const drives = data?.upcoming_drives || [];

  const statCards = [
    {
      label: 'Total Students',
      value: data?.total_students ?? 0,
      desc: `Registered in ${data?.academic_year || 'current cycle'}`,
      icon: Users,
      accent: 'text-slate-700 bg-slate-100',
    },
    {
      label: 'Eligible Students',
      value: data?.eligible_students ?? 0,
      desc: 'Meet academic eligibility criteria',
      icon: UserCheck,
      accent: 'text-sky-700 bg-sky-50',
    },
    {
      label: 'Placed Students',
      value: data?.placed_students ?? 0,
      desc: 'Accepted or recorded offers',
      icon: Award,
      accent: 'text-emerald-700 bg-emerald-50',
    },
    {
      label: 'Unplaced Students',
      value: data?.unplaced_students ?? 0,
      desc: 'Awaiting placement outcome',
      icon: UserX,
      accent: 'text-amber-700 bg-amber-50',
    },
    {
      label: 'Total Companies',
      value: data?.total_companies ?? 0,
      desc: 'Authorized college recruiters',
      icon: Building2,
      accent: 'text-slate-700 bg-slate-100',
    },
    {
      label: 'Active Placement Drives',
      value: data?.active_drives ?? 0,
      desc: 'Upcoming & ongoing campus drives',
      icon: CalendarRange,
      accent: 'text-orange-700 bg-orange-50',
    },
    {
      label: 'Total Offers',
      value: data?.total_offers ?? 0,
      desc: 'Offers rolled out this cycle',
      icon: Briefcase,
      accent: 'text-emerald-700 bg-emerald-50',
    },
    {
      label: 'Placement Percentage',
      value: `${data?.placement_percentage ?? 0}%`,
      desc: 'Placed / Eligible × 100',
      icon: Percent,
      accent: 'text-orange-700 bg-orange-50',
      delta: prev ? prev.percentage_delta : null,
      prevYear: prev ? prev.previous_academic_year : null,
    },
  ];

  const overviewChartData = [
    { name: 'Placed Students', value: overview.placed },
    { name: 'Unplaced Students', value: overview.unplaced },
    { name: 'Participating in Recruitment', value: overview.participating_in_recruitment },
    { name: 'Not Yet Placed (Eligible)', value: overview.not_yet_placed },
  ];
  const hasOverviewData = overviewChartData.some((item) => item.value > 0);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="space-y-6"
    >
      {/* Inline error banner when refreshing existing state */}
      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => loadDashboard(selectedYear)}
            className="px-3 py-1 rounded-lg bg-red-100 hover:bg-red-200 font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Welcome & Controls Banner */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-orange-600">
            <span>{data?.college_name}</span>
            <span>•</span>
            <span>AY {data?.academic_year}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Good Morning, {data?.officer_name || 'Placement Officer'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-600">
            Manage your college placement activities from one place.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <label className="sr-only" htmlFor="academic-year-select">
            Academic Year
          </label>
          <select
            id="academic-year-select"
            value={selectedYear || data?.academic_year || ''}
            onChange={(e) => setSelectedYear(e.target.value)}
            className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-orange-500"
          >
            {(data?.available_academic_years || [data?.academic_year].filter(Boolean)).map((yr) => (
              <option key={yr} value={yr}>
                Academic Year {yr}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => loadDashboard(selectedYear)}
            disabled={loading}
            className="px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-semibold text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 shadow-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Refreshing...' : 'Refresh Data'}</span>
          </button>
        </div>
      </section>

      {/* Helpful empty-database banner if college has 0 students yet */}
      {data?.total_students === 0 && (
        <div className="rounded-2xl bg-slate-100 border border-slate-200 p-4 flex items-center gap-3 text-xs text-slate-700">
          <Inbox className="w-5 h-5 text-orange-600 shrink-0" />
          <div>
            <strong>No student records found for {data?.academic_year}.</strong> Values shown below
            reflect actual MongoDB records for {data?.college_name} (zero hardcoded data).
          </div>
        </div>
      )}

      {/* 8 Statistic Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 flex flex-col justify-between gap-3"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-slate-500">{card.label}</span>
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${card.accent}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div>
                <div className="text-2xl font-bold text-slate-900">{card.value}</div>
                <div className="flex items-center justify-between gap-2 mt-1">
                  <p className="text-[11px] text-slate-500">{card.desc}</p>
                  {typeof card.delta === 'number' && (
                    <span
                      className={`inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                        card.delta >= 0
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {card.delta >= 0 ? (
                        <TrendingUp className="w-3 h-3" />
                      ) : (
                        <TrendingDown className="w-3 h-3" />
                      )}
                      {card.delta >= 0 ? `+${card.delta}%` : `${card.delta}%`} vs {card.prevYear}
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </section>

      {/* Analytics Row: Placement Overview & Department-wise Placement */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* A. Placement Overview */}
        <section className="xl:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Placement Overview</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Breakdown of placed, unplaced, and actively participating students.
            </p>
          </div>

          {!hasOverviewData ? (
            <div className="h-56 rounded-xl bg-slate-50 border border-dashed border-slate-200 flex flex-col items-center justify-center text-center p-6">
              <Users className="w-7 h-7 text-slate-400 mb-2" />
              <div className="text-xs font-semibold text-slate-700">No overview data yet</div>
              <p className="text-[11px] text-slate-500 mt-1">
                Student placement distribution will render here once college students are added.
              </p>
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={overviewChartData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={82}
                    paddingAngle={3}
                  >
                    {overviewChartData.map((entry, idx) => (
                      <Cell key={entry.name} fill={OVERVIEW_COLORS[idx % OVERVIEW_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5 text-xs pt-2 border-t border-slate-100">
            <div className="p-3 rounded-xl bg-slate-50">
              <div className="text-[11px] text-slate-500">Participating in Recruitment</div>
              <div className="text-base font-bold text-slate-900 mt-0.5">
                {overview.participating_in_recruitment}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50">
              <div className="text-[11px] text-slate-500">Eligible Not Yet Placed</div>
              <div className="text-base font-bold text-slate-900 mt-0.5">
                {overview.not_yet_placed}
              </div>
            </div>
          </div>
        </section>

        {/* B. Department-wise Placement */}
        <section className="xl:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Department-wise Placement</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Total, eligible, placed counts and placement rate by academic department.
            </p>
          </div>

          {departments.length === 0 ? (
            <div className="h-56 rounded-xl bg-slate-50 border border-dashed border-slate-200 flex flex-col items-center justify-center text-center p-6">
              <Activity className="w-7 h-7 text-slate-400 mb-2" />
              <div className="text-xs font-semibold text-slate-700">No department metrics yet</div>
              <p className="text-[11px] text-slate-500 mt-1">
                Department statistics appear automatically when students belong to this college.
              </p>
            </div>
          ) : (
            <>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={departments} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="department" tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="total_students" name="Total" fill="#94A3B8" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="eligible_students" name="Eligible" fill="#0EA5E9" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="placed_students" name="Placed" fill="#EA580C" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">Department</th>
                      <th className="py-2.5 px-3 text-right">Total</th>
                      <th className="py-2.5 px-3 text-right">Eligible</th>
                      <th className="py-2.5 px-3 text-right">Placed</th>
                      <th className="py-2.5 px-3 text-right">Placement %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {departments.map((d) => (
                      <tr key={d.department} className="hover:bg-slate-50/60">
                        <td className="py-2.5 px-3 font-medium text-slate-900">{d.department}</td>
                        <td className="py-2.5 px-3 text-right text-slate-700">{d.total_students}</td>
                        <td className="py-2.5 px-3 text-right text-slate-700">{d.eligible_students}</td>
                        <td className="py-2.5 px-3 text-right font-semibold text-emerald-700">
                          {d.placed_students}
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold text-orange-600">
                          {d.placement_percentage}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </div>

      {/* Bottom Row: Recent Activities & Upcoming Placement Drives */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* C. Recent Placement Activities */}
        <section className="xl:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Recent Placement Activities</h2>
              <p className="text-xs text-slate-500 mt-0.5">Real-time college placement events</p>
            </div>
            <Activity className="w-4 h-4 text-orange-600" />
          </div>

          {activities.length === 0 ? (
            <div className="p-8 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center space-y-1">
              <div className="text-xs font-semibold text-slate-700">No recent activities</div>
              <p className="text-[11px] text-slate-500">
                Drive creations, registrations, shortlisting, and offers will appear here.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {activities.map((act) => (
                <li key={act.id} className="py-3 first:pt-0 last:pb-0 flex items-start gap-3">
                  <span className="w-2 h-2 rounded-full bg-orange-600 mt-1.5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-slate-900">{act.title}</div>
                    {act.description && (
                      <p className="text-[11px] text-slate-600 mt-0.5">{act.description}</p>
                    )}
                    <div className="text-[10px] text-slate-400 mt-1">{formatDate(act.created_at)}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* D. Upcoming Placement Drives */}
        <section className="xl:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Upcoming Placement Drives</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Active campus recruitment drives scheduled for {data?.academic_year}
              </p>
            </div>
            <Calendar className="w-4 h-4 text-orange-600" />
          </div>

          {drives.length === 0 ? (
            <div className="p-8 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center space-y-1">
              <div className="text-xs font-semibold text-slate-700">
                No upcoming placement drives
              </div>
              <p className="text-[11px] text-slate-500">
                Scheduled campus placement drives from MongoDB will appear here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3">Company</th>
                    <th className="py-2.5 px-3">Job Role</th>
                    <th className="py-2.5 px-3">Drive Date</th>
                    <th className="py-2.5 px-3">Deadline</th>
                    <th className="py-2.5 px-3 text-right">Registered</th>
                    <th className="py-2.5 px-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {drives.map((drv) => (
                    <tr key={drv.id} className="hover:bg-slate-50/60">
                      <td className="py-2.5 px-3 font-semibold text-slate-900">
                        {drv.company_name}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{drv.job_role}</td>
                      <td className="py-2.5 px-3 text-slate-600">{formatDate(drv.drive_date)}</td>
                      <td className="py-2.5 px-3 text-slate-600">
                        {formatDate(drv.registration_deadline)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-slate-900">
                        {drv.registered_students_count}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-orange-50 text-orange-700 border border-orange-200">
                          {drv.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </motion.div>
  );
}
