import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Users,
  UserCheck,
  UserPlus,
  Award,
  FileX2,
  CheckCircle2,
  Upload,
  Download,
  SlidersHorizontal,
  Search,
  ArrowUpDown,
  Eye,
  Edit3,
  Power,
  Filter,
  Loader2,
  AlertCircle,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Building2,
  FileText,
  Sparkles,
} from 'lucide-react';
import { placementApi } from '../../services/placementApi';
import {
  EligibilityConfigModal,
  PLACEMENT_STATUS_OPTIONS,
  PLACEMENT_STATUS_STYLES,
  PlacementStatusModal,
  StudentFormModal,
  StudentImportModal,
} from '../../components/placement/StudentModals';
import { safeExternalUrl } from '../../utils/safeUrl';

function AnalyticsMetricCard({ label, value, icon: Icon, highlight = false, subtitle }) {
  return (
    <div
      className={`rounded-2xl p-4 border transition-colors ${
        highlight
          ? 'bg-gradient-to-br from-[#D6B46A]/18 to-[#161616] border-[#D6B46A]/45'
          : 'bg-[#141414] border-[#262626]'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-[#A0A0A0] truncate">{label}</span>
        <div
          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
            highlight
              ? 'bg-[#D6B46A] text-black'
              : 'bg-[#1E1E1E] border border-[#2D2D2D] text-[#D6B46A]'
          }`}
        >
          <Icon className="w-3.5 h-3.5" />
        </div>
      </div>
      <div className="text-2xl font-bold text-white mt-2">{value}</div>
      {subtitle && <div className="text-[11px] text-[#8A8A8A] mt-0.5 truncate">{subtitle}</div>}
    </div>
  );
}

const FILTER_INPUT_CLS =
  'w-full bg-[#121212] border border-[#2A2A2A] focus:border-[#D6B46A] rounded-xl px-3 py-2 text-xs text-white placeholder-[#6B6B6B] outline-none transition';

export default function PlacementStudentsPage() {
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  // Query state
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('all');
  const [semester, setSemester] = useState('all');
  const [minCgpa, setMinCgpa] = useState('');
  const [placementStatus, setPlacementStatus] = useState('all');
  const [eligibility, setEligibility] = useState('all');
  const [activeOnly, setActiveOnly] = useState('all');
  const [sortBy, setSortBy] = useState('name');
  const [sortOrder, setSortOrder] = useState('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  // Company-specific eligibility filter drawer
  const [companyCriteriaOpen, setCompanyCriteriaOpen] = useState(false);
  const [criteriaMinCgpa, setCriteriaMinCgpa] = useState('');
  const [criteriaMaxBacklogs, setCriteriaMaxBacklogs] = useState('');
  const [allowedDepartments, setAllowedDepartments] = useState('');
  const [requireResume, setRequireResume] = useState(false);

  // Modals & row action loading
  const [formOpen, setFormOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [eligConfigOpen, setEligConfigOpen] = useState(false);
  const [statusModalStudent, setStatusModalStudent] = useState(null);
  const [exportingFmt, setExportingFmt] = useState('');
  const [togglingId, setTogglingId] = useState('');

  // Debounce search query
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 260);
    return () => clearTimeout(t);
  }, [searchInput]);

  const buildQueryParams = useCallback(
    (includePagination = true) => {
      const p = {
        search,
        department: department !== 'all' ? department : '',
        semester: semester !== 'all' ? semester : '',
        min_cgpa: minCgpa !== '' ? minCgpa : '',
        placement_status: placementStatus !== 'all' ? placementStatus : '',
        eligibility: eligibility !== 'all' ? eligibility : '',
        active_only: activeOnly !== 'all' ? activeOnly : '',
        criteria_min_cgpa: criteriaMinCgpa !== '' ? criteriaMinCgpa : '',
        criteria_max_backlogs: criteriaMaxBacklogs !== '' ? criteriaMaxBacklogs : '',
        allowed_departments: allowedDepartments.trim(),
        require_resume: requireResume ? 'true' : '',
      };
      if (includePagination) {
        p.sort_by = sortBy;
        p.sort_order = sortOrder;
        p.page = page;
        p.page_size = pageSize;
      }
      return p;
    },
    [
      search,
      department,
      semester,
      minCgpa,
      placementStatus,
      eligibility,
      activeOnly,
      criteriaMinCgpa,
      criteriaMaxBacklogs,
      allowedDepartments,
      requireResume,
      sortBy,
      sortOrder,
      page,
      pageSize,
    ]
  );

  const loadStudents = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await placementApi.getStudents(buildQueryParams(true));
      setData(res);
    } catch (err) {
      setError(err.message || 'Unable to load student records.');
    } finally {
      setLoading(false);
    }
  }, [buildQueryParams]);

  useEffect(() => {
    loadStudents();
  }, [loadStudents]);

  const handleSort = (column) => {
    if (sortBy === column) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(column);
      setSortOrder(column === 'cgpa' ? 'desc' : 'asc');
    }
    setPage(1);
  };

  const handleExport = async (fmt) => {
    setExportingFmt(fmt);
    setError('');
    try {
      await placementApi.exportStudents(buildQueryParams(false), fmt, false);
      setToast(`Exported ${data?.total ?? 0} student record(s) as ${fmt.toUpperCase()}.`);
    } catch (err) {
      setError(err.message || `Failed to export ${fmt.toUpperCase()}.`);
    } finally {
      setExportingFmt('');
    }
  };

  const handleToggleActive = async (student) => {
    setTogglingId(student.id);
    setToast('');
    try {
      await placementApi.toggleStudentStatus(student.id, !student.is_active);
      setToast(
        `${student.full_name} ${!student.is_active ? 'activated' : 'deactivated'} successfully.`
      );
      await loadStudents();
    } catch (err) {
      setError(err.message || 'Failed to toggle student status.');
    } finally {
      setTogglingId('');
    }
  };

  const applyCompanyDrivePreset = (driveId) => {
    const drv = (data?.company_drives || []).find((d) => d.id === driveId);
    if (!drv) return;
    setCriteriaMinCgpa(drv.min_cgpa !== null && drv.min_cgpa !== undefined ? String(drv.min_cgpa) : '');
    setCriteriaMaxBacklogs(
      drv.max_backlogs !== null && drv.max_backlogs !== undefined ? String(drv.max_backlogs) : ''
    );
    setAllowedDepartments((drv.allowed_departments || []).join(', '));
    setEligibility('eligible');
    setPage(1);
  };

  const resetAllFilters = () => {
    setSearchInput('');
    setSearch('');
    setDepartment('all');
    setSemester('all');
    setMinCgpa('');
    setPlacementStatus('all');
    setEligibility('all');
    setActiveOnly('all');
    setCriteriaMinCgpa('');
    setCriteriaMaxBacklogs('');
    setAllowedDepartments('');
    setRequireResume(false);
    setPage(1);
  };

  const analytics = data?.analytics || {
    total_students: 0,
    department_counts: [],
    eligible_students: 0,
    ineligible_students: 0,
    completed_profiles: 0,
    without_resumes: 0,
    placed_students: 0,
    not_yet_placed: 0,
  };
  const items = data?.items || [];
  const companyCriteriaActive = Boolean(
    criteriaMinCgpa !== '' || criteriaMaxBacklogs !== '' || allowedDepartments.trim() || requireResume
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28 }}
      className="bg-[#0B0B0B] text-white rounded-3xl border border-[#262626] shadow-2xl p-4 sm:p-6 lg:p-8 space-y-6"
    >
      {/* ── Header & Primary Operations ── */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-[#222222] pb-5">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-widest text-[#D6B46A]">
            <Sparkles className="w-3.5 h-3.5" />
            PLACEMENT OFFICER • STUDENT INTELLIGENCE
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
            College Student Management
          </h1>
          <p className="text-xs sm:text-sm text-[#A0A0A0] mt-1">
            Monitor profiles, verify company eligibility, review resumes & ATS readiness, and track placement outcomes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setEditingStudent(null);
              setFormOpen(true);
            }}
            className="px-4 py-2.5 rounded-xl bg-[#D6B46A] hover:bg-[#E4C680] text-black text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Add Student</span>
          </button>

          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="px-3.5 py-2.5 rounded-xl bg-[#161616] hover:bg-[#202020] border border-[#2D2D2D] text-xs font-semibold text-white inline-flex items-center gap-1.5 transition cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-[#D6B46A]" />
            <span>Import CSV / Excel</span>
          </button>

          <button
            type="button"
            disabled={Boolean(exportingFmt)}
            onClick={() => handleExport('csv')}
            className="px-3.5 py-2.5 rounded-xl bg-[#161616] hover:bg-[#202020] border border-[#2D2D2D] text-xs font-semibold text-white inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5 text-[#D6B46A]" />
            <span>{exportingFmt === 'csv' ? 'Exporting...' : 'Export CSV'}</span>
          </button>

          <button
            type="button"
            disabled={Boolean(exportingFmt)}
            onClick={() => handleExport('xlsx')}
            className="px-3.5 py-2.5 rounded-xl bg-[#161616] hover:bg-[#202020] border border-[#2D2D2D] text-xs font-semibold text-white inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5 text-[#D6B46A]" />
            <span>{exportingFmt === 'xlsx' ? 'Exporting...' : 'Export Excel'}</span>
          </button>

          <button
            type="button"
            onClick={() => setEligConfigOpen(true)}
            className="px-3.5 py-2.5 rounded-xl bg-[#161616] hover:bg-[#202020] border border-[#D6B46A]/40 text-xs font-semibold text-[#E4C680] inline-flex items-center gap-1.5 transition cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Eligibility Rules (≥ {data?.min_eligible_cgpa ?? 6.0})</span>
          </button>
        </div>
      </div>

      {toast && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-xs text-emerald-300 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toast}</span>
          </span>
          <button
            type="button"
            onClick={() => setToast('')}
            className="text-[11px] underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/40 text-xs text-red-300 flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </span>
          <button
            type="button"
            onClick={loadStudents}
            className="px-3 py-1 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" /> Retry
          </button>
        </div>
      )}

      {/* ── Student Analytics Cards ── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <AnalyticsMetricCard
          label="Total Registered"
          value={analytics.total_students}
          icon={Users}
          subtitle={`${analytics.active_students || 0} active`}
        />
        <AnalyticsMetricCard
          label="Eligible Students"
          value={analytics.eligible_students}
          icon={UserCheck}
          highlight
          subtitle={`${analytics.ineligible_students} ineligible`}
        />
        <AnalyticsMetricCard
          label="Completed Profiles"
          value={analytics.completed_profiles}
          icon={CheckCircle2}
          subtitle="Profile ≥ 70% ready"
        />
        <AnalyticsMetricCard
          label="Without Resumes"
          value={analytics.without_resumes}
          icon={FileX2}
          subtitle="Need resume upload"
        />
        <AnalyticsMetricCard
          label="Students Placed"
          value={analytics.placed_students}
          icon={Award}
          highlight
          subtitle="Offer / Placed status"
        />
        <AnalyticsMetricCard
          label="Not Yet Placed"
          value={analytics.not_yet_placed}
          icon={Building2}
          subtitle="Active pipeline pool"
        />
      </div>

      {/* Department-Wise Student Count Pills */}
      {analytics.department_counts?.length > 0 && (
        <div className="bg-[#121212] border border-[#242424] rounded-2xl p-3.5 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A0A0A0] mr-1">
            Departments:
          </span>
          {analytics.department_counts.map((d) => (
            <button
              key={d.department}
              type="button"
              onClick={() => {
                setDepartment(department === d.department ? 'all' : d.department);
                setPage(1);
              }}
              className={`px-3 py-1 rounded-full border text-[11px] font-medium transition cursor-pointer ${
                department === d.department
                  ? 'bg-[#D6B46A] text-black border-[#E4C680] font-bold'
                  : 'bg-[#191919] text-[#D4D4D4] border-[#2C2C2C] hover:border-[#D6B46A]/50'
              }`}
            >
              {d.department}: <span className="font-mono font-bold">{d.count}</span>{' '}
              <span className="opacity-75">({d.eligible_count} elig • {d.placed_count} placed)</span>
            </button>
          ))}
        </div>
      )}

      {/* ── Search, Filters & Company Eligibility Drawer ── */}
      <div className="bg-[#141414] border border-[#262626] rounded-2xl p-4 space-y-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="lg:col-span-2 relative">
            <Search className="w-3.5 h-3.5 text-[#888888] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by name, USN, email..."
              className={`${FILTER_INPUT_CLS} pl-9`}
            />
          </div>

          <select
            value={department}
            onChange={(e) => {
              setDepartment(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by department"
            className={FILTER_INPUT_CLS}
          >
            <option value="all">All Departments</option>
            {(data?.departments || []).map((dept) => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </select>

          <select
            value={semester}
            onChange={(e) => {
              setSemester(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by semester"
            className={FILTER_INPUT_CLS}
          >
            <option value="all">All Semesters</option>
            {(data?.semesters || []).map((sem) => (
              <option key={sem} value={sem}>
                Semester {sem}
              </option>
            ))}
          </select>

          <input
            type="number"
            step="0.1"
            min="0"
            max="10"
            value={minCgpa}
            onChange={(e) => {
              setMinCgpa(e.target.value);
              setPage(1);
            }}
            placeholder="Min CGPA (e.g. 7.0)"
            aria-label="Filter by minimum CGPA"
            className={FILTER_INPUT_CLS}
          />

          <select
            value={placementStatus}
            onChange={(e) => {
              setPlacementStatus(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by placement status"
            className={FILTER_INPUT_CLS}
          >
            <option value="all">All Placement Statuses</option>
            {PLACEMENT_STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={eligibility}
              onChange={(e) => {
                setEligibility(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by eligibility"
              className="bg-[#121212] border border-[#2A2A2A] rounded-xl px-3 py-1.5 text-xs text-white outline-none focus:border-[#D6B46A]"
            >
              <option value="all">Eligibility: All</option>
              <option value="eligible">Eligible Only</option>
              <option value="ineligible">Ineligible Only</option>
            </select>

            <select
              value={activeOnly}
              onChange={(e) => {
                setActiveOnly(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by account status"
              className="bg-[#121212] border border-[#2A2A2A] rounded-xl px-3 py-1.5 text-xs text-white outline-none focus:border-[#D6B46A]"
            >
              <option value="all">Records: Active & Inactive</option>
              <option value="active">Active Only</option>
              <option value="inactive">Deactivated Only</option>
            </select>

            <button
              type="button"
              onClick={() => setCompanyCriteriaOpen((v) => !v)}
              className={`px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition ${
                companyCriteriaOpen || companyCriteriaActive
                  ? 'bg-[#D6B46A]/15 border-[#D6B46A]/50 text-[#E4C680]'
                  : 'bg-[#191919] border-[#2C2C2C] text-[#CCCCCC] hover:text-white'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Company Eligibility Check</span>
              {companyCriteriaActive && (
                <span className="w-2 h-2 rounded-full bg-[#D6B46A]" />
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={resetAllFilters}
            className="text-xs text-[#A0A0A0] hover:text-[#E4C680] underline cursor-pointer"
          >
            Reset Filters
          </button>
        </div>

        {/* Company-Specific Eligibility Panel */}
        {companyCriteriaOpen && (
          <div className="pt-3 border-t border-[#242424] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
            {data?.company_drives?.length > 0 && (
              <div className="sm:col-span-2 lg:col-span-1">
                <label className="block text-[11px] text-[#A0A0A0] mb-1">
                  Load Drive Criteria
                </label>
                <select
                  defaultValue=""
                  onChange={(e) => applyCompanyDrivePreset(e.target.value)}
                  className={FILTER_INPUT_CLS}
                >
                  <option value="">Select Drive...</option>
                  {data.company_drives.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.company_name} — {d.job_role}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-[11px] text-[#A0A0A0] mb-1">
                Company Min CGPA
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="10"
                value={criteriaMinCgpa}
                onChange={(e) => {
                  setCriteriaMinCgpa(e.target.value);
                  setPage(1);
                }}
                placeholder={`Default (${data?.min_eligible_cgpa ?? 6.0})`}
                className={FILTER_INPUT_CLS}
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#A0A0A0] mb-1">
                Max Backlogs Allowed
              </label>
              <input
                type="number"
                min="0"
                max="50"
                value={criteriaMaxBacklogs}
                onChange={(e) => {
                  setCriteriaMaxBacklogs(e.target.value);
                  setPage(1);
                }}
                placeholder="e.g. 0"
                className={FILTER_INPUT_CLS}
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#A0A0A0] mb-1">
                Allowed Departments (comma-sep)
              </label>
              <input
                type="text"
                value={allowedDepartments}
                onChange={(e) => {
                  setAllowedDepartments(e.target.value);
                  setPage(1);
                }}
                placeholder="BCA, CS"
                className={FILTER_INPUT_CLS}
              />
            </div>
            <label className="flex items-center gap-2 bg-[#121212] border border-[#2A2A2A] rounded-xl px-3 py-2 cursor-pointer self-end h-[34px]">
              <input
                type="checkbox"
                checked={requireResume}
                onChange={(e) => {
                  setRequireResume(e.target.checked);
                  setPage(1);
                }}
                className="accent-[#D6B46A]"
              />
              <span className="text-xs text-[#E5E5E5]">Require Uploaded Resume</span>
            </label>
          </div>
        )}
      </div>

      {/* ── Directory Table (Desktop) & Cards (Mobile) ── */}
      {loading && !data ? (
        <div className="py-16 text-center space-y-3">
          <Loader2 className="w-7 h-7 animate-spin text-[#D6B46A] mx-auto" />
          <p className="text-xs font-mono text-[#A0A0A0]">Loading college student directory...</p>
        </div>
      ) : items.length === 0 ? (
        <div className="bg-[#141414] border border-[#262626] rounded-2xl p-10 text-center space-y-3">
          <Users className="w-9 h-9 text-[#D6B46A] mx-auto opacity-80" />
          <div className="text-base font-bold text-white">No Students Found</div>
          <p className="text-xs text-[#A0A0A0] max-w-md mx-auto">
            {analytics.total_students === 0
              ? 'No students are registered for your college yet. Add a student or import a CSV/Excel roster to get started.'
              : 'No student records match the current search and eligibility filters.'}
          </p>
          <div className="pt-1 flex justify-center gap-2.5">
            {analytics.total_students > 0 && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="px-4 py-2 rounded-xl bg-[#1F1F1F] hover:bg-[#2A2A2A] text-xs font-semibold text-white cursor-pointer"
              >
                Clear Filters
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setEditingStudent(null);
                setFormOpen(true);
              }}
              className="px-4 py-2 rounded-xl bg-[#D6B46A] hover:bg-[#E4C680] text-black text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" /> Add Student
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Desktop Table View */}
          <div className="hidden lg:block bg-[#141414] border border-[#262626] rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#101010] border-b border-[#242424] text-[#A0A0A0]">
                    <th className="py-3.5 px-4 font-semibold">
                      <button
                        type="button"
                        onClick={() => handleSort('name')}
                        className="inline-flex items-center gap-1 hover:text-[#E4C680] cursor-pointer"
                      >
                        Student <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3.5 px-3 font-semibold">
                      <button
                        type="button"
                        onClick={() => handleSort('usn')}
                        className="inline-flex items-center gap-1 hover:text-[#E4C680] cursor-pointer"
                      >
                        USN <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3.5 px-3 font-semibold">
                      <button
                        type="button"
                        onClick={() => handleSort('department')}
                        className="inline-flex items-center gap-1 hover:text-[#E4C680] cursor-pointer"
                      >
                        Dept / Sem <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3.5 px-3 font-semibold">
                      <button
                        type="button"
                        onClick={() => handleSort('cgpa')}
                        className="inline-flex items-center gap-1 hover:text-[#E4C680] cursor-pointer"
                      >
                        CGPA & Backlogs <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3.5 px-3 font-semibold">Eligibility & Resume</th>
                    <th className="py-3.5 px-3 font-semibold">
                      <button
                        type="button"
                        onClick={() => handleSort('placement_status')}
                        className="inline-flex items-center gap-1 hover:text-[#E4C680] cursor-pointer"
                      >
                        Placement Status <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3.5 px-4 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#202020]">
                  {items.map((stu) => {
                    const avatar = safeExternalUrl(stu.avatar_url);
                    return (
                      <tr
                        key={stu.id}
                        className={`hover:bg-[#191919] transition-colors ${
                          !stu.is_active ? 'opacity-65' : ''
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3 min-w-0">
                            {avatar ? (
                              <img
                                src={avatar}
                                alt={stu.full_name}
                                className="w-9 h-9 rounded-xl object-cover border border-[#D6B46A]/40 shrink-0"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-xl bg-[#D6B46A]/15 border border-[#D6B46A]/35 text-[#E4C680] font-bold text-sm flex items-center justify-center shrink-0">
                                {(stu.full_name || 'S').charAt(0).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => navigate(`/placement/students/${stu.id}`)}
                                className="font-semibold text-white hover:text-[#E4C680] truncate block text-left cursor-pointer"
                              >
                                {stu.full_name}
                              </button>
                              <div className="text-[11px] text-[#8E8E8E] truncate">{stu.email}</div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-3 font-mono text-[11px] text-[#E4C680]">
                          {stu.usn || '—'}
                        </td>

                        <td className="py-3 px-3">
                          <div className="font-medium text-white">{stu.department || '—'}</div>
                          <div className="text-[11px] text-[#8E8E8E]">
                            {stu.semester ? `Sem ${stu.semester}` : 'Sem —'}
                          </div>
                        </td>

                        <td className="py-3 px-3">
                          <div className="font-semibold text-white">
                            {stu.cgpa !== null && stu.cgpa !== undefined
                              ? `${stu.cgpa.toFixed(2)} CGPA`
                              : 'CGPA —'}
                          </div>
                          <div
                            className={`text-[11px] ${
                              stu.backlogs > 0 ? 'text-amber-400' : 'text-[#8E8E8E]'
                            }`}
                          >
                            {stu.backlogs} backlog{stu.backlogs === 1 ? '' : 's'}
                          </div>
                        </td>

                        <td className="py-3 px-3 space-y-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              title={(stu.eligibility_reasons || []).join('; ')}
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                                stu.eligible
                                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                                  : 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                              }`}
                            >
                              {stu.eligible ? 'Eligible' : 'Ineligible'}
                            </span>
                            {!stu.is_active && (
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-500/10 text-red-300 border border-red-500/30">
                                Inactive
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#A0A0A0] flex items-center gap-1.5">
                            <FileText className="w-3 h-3 text-[#D6B46A]" />
                            <span>
                              {stu.has_resume
                                ? `${stu.resume_count} resume${
                                    stu.latest_ats_score !== null && stu.latest_ats_score !== undefined
                                      ? ` • ATS ${stu.latest_ats_score}`
                                      : ''
                                  }`
                                : 'No resume'}
                            </span>
                          </div>
                        </td>

                        <td className="py-3 px-3">
                          <button
                            type="button"
                            onClick={() => setStatusModalStudent(stu)}
                            className={`text-[11px] px-2.5 py-1 rounded-full border transition cursor-pointer hover:opacity-90 ${
                              PLACEMENT_STATUS_STYLES[stu.placement_status] ||
                              'bg-zinc-900 text-zinc-200 border-zinc-700'
                            }`}
                          >
                            {stu.placement_status}
                          </button>
                        </td>

                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              title="View Complete Profile"
                              onClick={() => navigate(`/placement/students/${stu.id}`)}
                              className="p-2 rounded-lg bg-[#1C1C1C] hover:bg-[#262626] border border-[#2D2D2D] text-[#E4C680] cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Edit Student Info"
                              onClick={() => {
                                setEditingStudent(stu);
                                setFormOpen(true);
                              }}
                              className="p-2 rounded-lg bg-[#1C1C1C] hover:bg-[#262626] border border-[#2D2D2D] text-white cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title={stu.is_active ? 'Deactivate Record' : 'Activate Record'}
                              disabled={togglingId === stu.id}
                              onClick={() => handleToggleActive(stu)}
                              className={`p-2 rounded-lg border cursor-pointer disabled:opacity-50 ${
                                stu.is_active
                                  ? 'bg-[#1C1C1C] hover:bg-red-500/15 border-[#2D2D2D] text-red-300'
                                  : 'bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/30 text-emerald-300'
                              }`}
                            >
                              <Power className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile & Tablet Cards */}
          <div className="lg:hidden grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {items.map((stu) => {
              const avatar = safeExternalUrl(stu.avatar_url);
              return (
                <div
                  key={stu.id}
                  className={`bg-[#141414] border border-[#262626] rounded-2xl p-4 space-y-3 ${
                    !stu.is_active ? 'opacity-70' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-3 min-w-0">
                      {avatar ? (
                        <img
                          src={avatar}
                          alt={stu.full_name}
                          className="w-10 h-10 rounded-xl object-cover border border-[#D6B46A]/40 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-xl bg-[#D6B46A]/15 border border-[#D6B46A]/35 text-[#E4C680] font-bold flex items-center justify-center shrink-0">
                          {(stu.full_name || 'S').charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-white truncate">{stu.full_name}</div>
                        <div className="text-[11px] font-mono text-[#E4C680] truncate">
                          {stu.usn || 'No USN'} • {stu.department || 'No Dept'}
                          {stu.semester ? ` (Sem ${stu.semester})` : ''}
                        </div>
                        <div className="text-[11px] text-[#8E8E8E] truncate">{stu.email}</div>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span
                      className={`px-2 py-0.5 rounded-full border ${
                        PLACEMENT_STATUS_STYLES[stu.placement_status] ||
                        'bg-zinc-900 text-zinc-200 border-zinc-700'
                      }`}
                    >
                      {stu.placement_status}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full border ${
                        stu.eligible
                          ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                          : 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                      }`}
                    >
                      {stu.eligible ? 'Eligible' : 'Ineligible'}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[#1C1C1C] border border-[#2C2C2C] text-[#D4D4D4]">
                      CGPA: {stu.cgpa !== null && stu.cgpa !== undefined ? stu.cgpa.toFixed(2) : '—'}
                    </span>
                    {stu.backlogs > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300">
                        {stu.backlogs} backlogs
                      </span>
                    )}
                  </div>

                  <div className="pt-2 border-t border-[#222222] flex flex-wrap items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => navigate(`/placement/students/${stu.id}`)}
                      className="flex-1 py-2 px-3 rounded-xl bg-[#D6B46A] hover:bg-[#E4C680] text-black font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" /> View Profile
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingStudent(stu);
                        setFormOpen(true);
                      }}
                      className="py-2 px-3 rounded-xl bg-[#1D1D1D] border border-[#2D2D2D] text-white font-semibold cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatusModalStudent(stu)}
                      className="py-2 px-3 rounded-xl bg-[#1D1D1D] border border-[#2D2D2D] text-[#E4C680] font-semibold cursor-pointer"
                    >
                      Status
                    </button>
                    <button
                      type="button"
                      disabled={togglingId === stu.id}
                      onClick={() => handleToggleActive(stu)}
                      className="py-2 px-2.5 rounded-xl bg-[#1D1D1D] border border-[#2D2D2D] text-[#CCCCCC] cursor-pointer"
                      aria-label={stu.is_active ? 'Deactivate student' : 'Activate student'}
                    >
                      <Power className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Pagination Footer */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#222222] text-xs text-[#A0A0A0]">
            <div>
              Showing{' '}
              <span className="text-white font-semibold">
                {(data.page - 1) * data.page_size + 1}–
                {Math.min(data.page * data.page_size, data.total)}
              </span>{' '}
              of <span className="text-white font-semibold">{data.total}</span> matching student(s)
            </div>

            <div className="flex items-center gap-2">
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                aria-label="Rows per page"
                className="bg-[#141414] border border-[#2A2A2A] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
              >
                <option value={10}>10 / page</option>
                <option value={15}>15 / page</option>
                <option value={30}>30 / page</option>
                <option value={50}>50 / page</option>
              </select>

              <button
                type="button"
                disabled={data.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-2 rounded-lg bg-[#141414] border border-[#2A2A2A] hover:border-[#D6B46A]/40 disabled:opacity-40 cursor-pointer"
                aria-label="Previous page"
              >
                <ChevronLeft className="w-4 h-4 text-white" />
              </button>

              <span className="px-2 font-mono text-white">
                Page {data.page} / {data.total_pages}
              </span>

              <button
                type="button"
                disabled={data.page >= data.total_pages}
                onClick={() => setPage((p) => Math.min(data.total_pages, p + 1))}
                className="p-2 rounded-lg bg-[#141414] border border-[#2A2A2A] hover:border-[#D6B46A]/40 disabled:opacity-40 cursor-pointer"
                aria-label="Next page"
              >
                <ChevronRight className="w-4 h-4 text-white" />
              </button>
            </div>
          </div>
        </>
      )}

      {/* Modals */}
      <StudentFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        student={editingStudent}
        onSaved={async (_saved, msg) => {
          setToast(msg);
          await loadStudents();
        }}
      />

      <StudentImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={async (res) => {
          setToast(`Imported ${res.imported_count} student(s) into your college directory.`);
          await loadStudents();
        }}
      />

      <EligibilityConfigModal
        open={eligConfigOpen}
        onClose={() => setEligConfigOpen(false)}
        currentMinCgpa={data?.min_eligible_cgpa ?? 6.0}
        currentMaxBacklogs={data?.max_allowed_backlogs}
        onSaved={async (cfg) => {
          setToast(
            `Eligibility rules updated (Min CGPA ≥ ${cfg.min_eligible_cgpa}${
              cfg.max_backlogs !== null && cfg.max_backlogs !== undefined
                ? `, Max Backlogs ≤ ${cfg.max_backlogs}`
                : ''
            }).`
          );
          await loadStudents();
        }}
      />

      <PlacementStatusModal
        open={Boolean(statusModalStudent)}
        onClose={() => setStatusModalStudent(null)}
        student={statusModalStudent}
        onSaved={async (updated) => {
          setToast(`${updated.full_name} marked as ${updated.placement_status}.`);
          await loadStudents();
        }}
      />
    </motion.div>
  );
}
