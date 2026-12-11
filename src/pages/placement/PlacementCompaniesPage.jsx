import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Archive,
  ArchiveRestore,
  ArrowUpDown,
  Award,
  Briefcase,
  Building2,
  CalendarRange,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  GraduationCap,
  Handshake,
  LayoutGrid,
  List,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trophy,
  AlertCircle,
} from 'lucide-react';
import { placementApi } from '../../services/placementApi';
import {
  COLLAB_STATUS_OPTIONS,
  COLLAB_STATUS_STYLES,
  CompanyFormModal,
  CompanyStatusModal,
  safeCompanyImageSrc,
} from '../../components/placement/CompanyModals';
import { safeExternalUrl } from '../../utils/safeUrl';

function CompanyMetricCard({ label, value, icon: Icon, highlight = false, subtitle }) {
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

export default function PlacementCompaniesPage() {
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  // Query state
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [industry, setIndustry] = useState('all');
  const [location, setLocation] = useState('all');
  const [collabStatus, setCollabStatus] = useState('all');
  const [archivedFilter, setArchivedFilter] = useState('active');
  const [sortBy, setSortBy] = useState('name');
  const [sortOrder, setSortOrder] = useState('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);
  const [viewMode, setViewMode] = useState('table'); // table | grid

  // Modals & row loading
  const [formOpen, setFormOpen] = useState(false);
  const [editingCompany, setEditingCompany] = useState(null);
  const [statusCompany, setStatusCompany] = useState(null);
  const [exportingFmt, setExportingFmt] = useState('');
  const [archivingId, setArchivingId] = useState('');

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const buildQueryParams = useCallback(
    (includePagination = true) => {
      const p = {
        search,
        industry: industry !== 'all' ? industry : '',
        location: location !== 'all' ? location : '',
        collaboration_status: collabStatus !== 'all' ? collabStatus : '',
        archived: archivedFilter,
      };
      if (includePagination) {
        p.sort_by = sortBy;
        p.sort_order = sortOrder;
        p.page = page;
        p.page_size = pageSize;
      }
      return p;
    },
    [search, industry, location, collabStatus, archivedFilter, sortBy, sortOrder, page, pageSize]
  );

  const loadCompanies = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await placementApi.getCompanies(buildQueryParams(true));
      setData(res);
    } catch (err) {
      setError(err.message || 'Unable to load company directory.');
    } finally {
      setLoading(false);
    }
  }, [buildQueryParams]);

  useEffect(() => {
    loadCompanies();
  }, [loadCompanies]);

  const handleSort = (column) => {
    if (sortBy === column) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(column);
      setSortOrder(column === 'students_hired' || column === 'jobs_offered' ? 'desc' : 'asc');
    }
    setPage(1);
  };

  const handleExport = async (fmt) => {
    setExportingFmt(fmt);
    setError('');
    try {
      await placementApi.exportCompanies(buildQueryParams(false), fmt);
      setToast(`Exported ${data?.total ?? 0} company record(s) as ${fmt.toUpperCase()}.`);
    } catch (err) {
      setError(err.message || `Failed to export ${fmt.toUpperCase()}.`);
    } finally {
      setExportingFmt('');
    }
  };

  const handleToggleArchive = async (comp) => {
    setArchivingId(comp.id);
    setToast('');
    try {
      await placementApi.archiveCompany(comp.id, !comp.is_archived);
      setToast(`${comp.name} ${!comp.is_archived ? 'archived' : 'restored'} successfully.`);
      await loadCompanies();
    } catch (err) {
      setError(err.message || 'Unable to update company archive status.');
    } finally {
      setArchivingId('');
    }
  };

  const resetFilters = () => {
    setSearchInput('');
    setSearch('');
    setIndustry('all');
    setLocation('all');
    setCollabStatus('all');
    setArchivedFilter('active');
    setPage(1);
  };

  const analytics = data?.analytics || {
    total_companies: 0,
    active_partner_companies: 0,
    companies_contacted: 0,
    companies_offering_internships: 0,
    companies_offering_fulltime: 0,
    total_recruitment_drives: 0,
    total_students_hired: 0,
    archived_companies: 0,
    top_recruiting_companies: [],
  };
  const items = data?.items || [];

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
            PLACEMENT OFFICER • INDUSTRY PARTNERSHIPS
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
            Company Management & CRM
          </h1>
          <p className="text-xs sm:text-sm text-[#A0A0A0] mt-1">
            Collaborate with corporate partners, manage recruiter contacts, schedule campus drives, and monitor hiring outcomes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setEditingCompany(null);
              setFormOpen(true);
            }}
            className="px-4 py-2.5 rounded-xl bg-[#D6B46A] hover:bg-[#E4C680] text-black text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Company</span>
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
        </div>
      </div>

      {toast && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-xs text-emerald-300 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toast}</span>
          </span>
          <button type="button" onClick={() => setToast('')} className="text-[11px] underline cursor-pointer">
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
            onClick={loadCompanies}
            className="px-3 py-1 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" /> Retry
          </button>
        </div>
      )}

      {/* ── Company Analytics Cards ── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        <CompanyMetricCard
          label="Registered Companies"
          value={analytics.total_companies}
          icon={Building2}
          subtitle={`${analytics.archived_companies} archived`}
        />
        <CompanyMetricCard
          label="Active Partners"
          value={analytics.active_partner_companies}
          icon={Handshake}
          highlight
          subtitle="Active / Recruiting"
        />
        <CompanyMetricCard
          label="Companies Contacted"
          value={analytics.companies_contacted}
          icon={Mail}
          subtitle="Outreach active"
        />
        <CompanyMetricCard
          label="Offering Internships"
          value={analytics.companies_offering_internships}
          icon={GraduationCap}
          subtitle="Campus intern tracks"
        />
        <CompanyMetricCard
          label="Full-Time Hiring"
          value={analytics.companies_offering_fulltime}
          icon={Briefcase}
          subtitle="FTE job roles"
        />
        <CompanyMetricCard
          label="Recruitment Drives"
          value={analytics.total_recruitment_drives}
          icon={CalendarRange}
          subtitle="Campus schedules"
        />
        <CompanyMetricCard
          label="Students Hired"
          value={analytics.total_students_hired}
          icon={Award}
          highlight
          subtitle="Verified offers"
        />
      </div>

      {/* Top Recruiting Companies Strip */}
      {analytics.top_recruiting_companies?.length > 0 && (
        <div className="bg-[#121212] border border-[#242424] rounded-2xl p-3.5 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#D6B46A] inline-flex items-center gap-1.5 mr-1">
            <Trophy className="w-3.5 h-3.5" /> Top Recruiters:
          </span>
          {analytics.top_recruiting_companies.map((tc) => (
            <button
              key={tc.id}
              type="button"
              onClick={() => navigate(`/placement/companies/${tc.id}`)}
              className="px-3 py-1 rounded-full bg-[#191919] hover:border-[#D6B46A]/60 border border-[#2C2C2C] text-[11px] text-white transition cursor-pointer"
            >
              <span className="font-semibold">{tc.name}</span>{' '}
              <span className="text-[#D6B46A] font-mono">
                ({tc.students_hired} hired • {tc.drives_count} drives)
              </span>
            </button>
          ))}
        </div>
      )}

      {/* ── Search, Filters & View Toggle ── */}
      <div className="bg-[#141414] border border-[#262626] rounded-2xl p-4 space-y-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="lg:col-span-2 relative">
            <Search className="w-3.5 h-3.5 text-[#888888] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search company name, industry, HR..."
              className={`${FILTER_INPUT_CLS} pl-9`}
            />
          </div>

          <select
            value={industry}
            onChange={(e) => {
              setIndustry(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by industry"
            className={FILTER_INPUT_CLS}
          >
            <option value="all">All Industries</option>
            {(data?.industries || []).map((ind) => (
              <option key={ind} value={ind}>
                {ind}
              </option>
            ))}
          </select>

          <select
            value={location}
            onChange={(e) => {
              setLocation(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by location"
            className={FILTER_INPUT_CLS}
          >
            <option value="all">All Locations</option>
            {(data?.locations || []).map((loc) => (
              <option key={loc} value={loc}>
                {loc}
              </option>
            ))}
          </select>

          <select
            value={collabStatus}
            onChange={(e) => {
              setCollabStatus(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by collaboration status"
            className={FILTER_INPUT_CLS}
          >
            <option value="all">All Statuses</option>
            {COLLAB_STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            value={archivedFilter}
            onChange={(e) => {
              setArchivedFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter active or archived"
            className={FILTER_INPUT_CLS}
          >
            <option value="active">Active Companies</option>
            <option value="archived">Archived Only</option>
            <option value="all">All (Incl. Archived)</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
          <div className="hidden lg:flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-[#D6B46A] text-black border-[#E4C680]'
                  : 'bg-[#191919] text-[#CCCCCC] border-[#2C2C2C]'
              }`}
            >
              <List className="w-3.5 h-3.5" /> Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-[#D6B46A] text-black border-[#E4C680]'
                  : 'bg-[#191919] text-[#CCCCCC] border-[#2C2C2C]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" /> Cards
            </button>
          </div>

          <button
            type="button"
            onClick={resetFilters}
            className="text-xs text-[#A0A0A0] hover:text-[#E4C680] underline cursor-pointer ml-auto"
          >
            Reset Filters
          </button>
        </div>
      </div>

      {/* ── Directory Table / Cards ── */}
      {loading && !data ? (
        <div className="py-16 text-center space-y-3">
          <Loader2 className="w-7 h-7 animate-spin text-[#D6B46A] mx-auto" />
          <p className="text-xs font-mono text-[#A0A0A0]">Loading college company directory...</p>
        </div>
      ) : items.length === 0 ? (
        <div className="bg-[#141414] border border-[#262626] rounded-2xl p-10 text-center space-y-3">
          <Building2 className="w-9 h-9 text-[#D6B46A] mx-auto opacity-80" />
          <div className="text-base font-bold text-white">No Companies Found</div>
          <p className="text-xs text-[#A0A0A0] max-w-md mx-auto">
            {analytics.total_companies === 0
              ? 'No corporate partners or recruiting companies have been registered yet for your college.'
              : 'No companies match your active search or filter criteria.'}
          </p>
          <div className="pt-1 flex justify-center gap-2.5">
            {analytics.total_companies > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                className="px-4 py-2 rounded-xl bg-[#1F1F1F] hover:bg-[#2A2A2A] text-xs font-semibold text-white cursor-pointer"
              >
                Clear Filters
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setEditingCompany(null);
                setFormOpen(true);
              }}
              className="px-4 py-2 rounded-xl bg-[#D6B46A] hover:bg-[#E4C680] text-black text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Company
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Desktop Table View */}
          {viewMode === 'table' && (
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
                          Company <ArrowUpDown className="w-3 h-3" />
                        </button>
                      </th>
                      <th className="py-3.5 px-3 font-semibold">
                        <button
                          type="button"
                          onClick={() => handleSort('industry')}
                          className="inline-flex items-center gap-1 hover:text-[#E4C680] cursor-pointer"
                        >
                          Industry & Location <ArrowUpDown className="w-3 h-3" />
                        </button>
                      </th>
                      <th className="py-3.5 px-3 font-semibold">HR / Recruiter Contact</th>
                      <th className="py-3.5 px-3 font-semibold">
                        <button
                          type="button"
                          onClick={() => handleSort('collaboration_status')}
                          className="inline-flex items-center gap-1 hover:text-[#E4C680] cursor-pointer"
                        >
                          Collaboration <ArrowUpDown className="w-3 h-3" />
                        </button>
                      </th>
                      <th className="py-3.5 px-3 font-semibold">
                        <button
                          type="button"
                          onClick={() => handleSort('jobs_offered')}
                          className="inline-flex items-center gap-1 hover:text-[#E4C680] cursor-pointer"
                        >
                          Jobs / Internships <ArrowUpDown className="w-3 h-3" />
                        </button>
                      </th>
                      <th className="py-3.5 px-3 font-semibold">
                        <button
                          type="button"
                          onClick={() => handleSort('students_hired')}
                          className="inline-flex items-center gap-1 hover:text-[#E4C680] cursor-pointer"
                        >
                          Hired <ArrowUpDown className="w-3 h-3" />
                        </button>
                      </th>
                      <th className="py-3.5 px-4 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#202020]">
                    {items.map((comp) => {
                      const logo = safeCompanyImageSrc(comp.logo_url);
                      const web = safeExternalUrl(comp.website);
                      return (
                        <tr
                          key={comp.id}
                          className={`hover:bg-[#191919] transition-colors ${
                            comp.is_archived ? 'opacity-65' : ''
                          }`}
                        >
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3 min-w-0">
                              {logo ? (
                                <img
                                  src={logo}
                                  alt={comp.name}
                                  className="w-10 h-10 rounded-xl object-contain bg-white/5 border border-[#D6B46A]/40 p-1 shrink-0"
                                />
                              ) : (
                                <div className="w-10 h-10 rounded-xl bg-[#D6B46A]/15 border border-[#D6B46A]/35 text-[#E4C680] font-bold text-sm flex items-center justify-center shrink-0">
                                  {(comp.name || 'C').charAt(0).toUpperCase()}
                                </div>
                              )}
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  onClick={() => navigate(`/placement/companies/${comp.id}`)}
                                  className="font-semibold text-white hover:text-[#E4C680] truncate block text-left cursor-pointer"
                                >
                                  {comp.name}
                                </button>
                                {web && (
                                  <a
                                    href={web}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-[11px] text-[#D6B46A] hover:underline inline-flex items-center gap-1"
                                  >
                                    {web.replace(/^https?:\/\//, '').split('/')[0]}{' '}
                                    <ExternalLink className="w-2.5 h-2.5" />
                                  </a>
                                )}
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-3">
                            <div className="font-medium text-white">{comp.industry || '—'}</div>
                            <div className="text-[11px] text-[#8E8E8E] flex items-center gap-1">
                              <MapPin className="w-3 h-3 text-[#D6B46A]" />
                              <span>{comp.location || 'Location —'}</span>
                            </div>
                          </td>

                          <td className="py-3 px-3">
                            <div className="font-medium text-white">{comp.hr_name || '—'}</div>
                            <div className="text-[11px] text-[#8E8E8E] truncate max-w-[190px]">
                              {comp.hr_email || comp.hr_phone || 'No contact recorded'}
                            </div>
                          </td>

                          <td className="py-3 px-3">
                            <button
                              type="button"
                              onClick={() => setStatusCompany(comp)}
                              className={`text-[11px] px-2.5 py-1 rounded-full border cursor-pointer hover:opacity-90 ${
                                COLLAB_STATUS_STYLES[comp.collaboration_status] ||
                                'bg-zinc-900 text-zinc-200 border-zinc-700'
                              }`}
                            >
                              {comp.collaboration_status}
                            </button>
                          </td>

                          <td className="py-3 px-3">
                            <div className="font-semibold text-white">
                              {comp.total_openings_count} Opening{comp.total_openings_count === 1 ? '' : 's'}
                            </div>
                            <div className="text-[11px] text-[#8E8E8E]">
                              {comp.jobs_count} FT • {comp.internships_count} Intern • {comp.drives_count} Drives
                            </div>
                          </td>

                          <td className="py-3 px-3">
                            <span className="font-mono font-bold text-[#D6B46A] text-sm">
                              {comp.students_hired}
                            </span>
                          </td>

                          <td className="py-3 px-4">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                title="View Company Profile"
                                onClick={() => navigate(`/placement/companies/${comp.id}`)}
                                className="p-2 rounded-lg bg-[#1C1C1C] hover:bg-[#262626] border border-[#2D2D2D] text-[#E4C680] cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Edit Company"
                                onClick={() => {
                                  setEditingCompany(comp);
                                  setFormOpen(true);
                                }}
                                className="p-2 rounded-lg bg-[#1C1C1C] hover:bg-[#262626] border border-[#2D2D2D] text-white cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                title={comp.is_archived ? 'Restore Company' : 'Archive Company'}
                                disabled={archivingId === comp.id}
                                onClick={() => handleToggleArchive(comp)}
                                className={`p-2 rounded-lg border cursor-pointer disabled:opacity-50 ${
                                  comp.is_archived
                                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                                    : 'bg-[#1C1C1C] hover:bg-red-500/15 border-[#2D2D2D] text-red-300'
                                }`}
                              >
                                {comp.is_archived ? (
                                  <ArchiveRestore className="w-3.5 h-3.5" />
                                ) : (
                                  <Archive className="w-3.5 h-3.5" />
                                )}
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
          )}

          {/* Responsive Card Grid (always visible below lg, or when grid mode selected on lg+) */}
          <div
            className={`${
              viewMode === 'grid' ? 'grid' : 'lg:hidden grid'
            } grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4`}
          >
            {items.map((comp) => {
              const logo = safeCompanyImageSrc(comp.logo_url);
              const web = safeExternalUrl(comp.website);
              return (
                <div
                  key={comp.id}
                  className={`bg-[#141414] border border-[#262626] hover:border-[#D6B46A]/40 rounded-2xl p-4 flex flex-col justify-between gap-4 transition ${
                    comp.is_archived ? 'opacity-70' : ''
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-3 min-w-0">
                        {logo ? (
                          <img
                            src={logo}
                            alt={comp.name}
                            className="w-11 h-11 rounded-xl object-contain bg-white/5 border border-[#D6B46A]/40 p-1 shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-xl bg-[#D6B46A]/15 border border-[#D6B46A]/35 text-[#E4C680] font-bold text-base flex items-center justify-center shrink-0">
                            {(comp.name || 'C').charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-white truncate">{comp.name}</div>
                          <div className="text-[11px] text-[#A0A0A0] truncate">
                            {comp.industry || 'General'}
                            {comp.location ? ` • ${comp.location}` : ''}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setStatusCompany(comp)}
                        className={`text-[10px] px-2 py-0.5 rounded-full border shrink-0 cursor-pointer ${
                          COLLAB_STATUS_STYLES[comp.collaboration_status] ||
                          'bg-zinc-900 text-zinc-200 border-zinc-700'
                        }`}
                      >
                        {comp.collaboration_status}
                      </button>
                    </div>

                    <div className="text-[11px] text-[#CCCCCC] space-y-1">
                      {comp.hr_name && (
                        <div>
                          HR: <span className="font-semibold text-white">{comp.hr_name}</span>
                        </div>
                      )}
                      {comp.hr_email && (
                        <div className="flex items-center gap-1.5 text-[#A0A0A0] truncate">
                          <Mail className="w-3 h-3 text-[#D6B46A]" /> {comp.hr_email}
                        </div>
                      )}
                      {comp.hr_phone && (
                        <div className="flex items-center gap-1.5 text-[#A0A0A0]">
                          <Phone className="w-3 h-3 text-[#D6B46A]" /> {comp.hr_phone}
                        </div>
                      )}
                      {web && (
                        <a
                          href={web}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[#D6B46A] hover:underline"
                        >
                          {web.replace(/^https?:\/\//, '').split('/')[0]}{' '}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                      <div className="bg-[#191919] border border-[#262626] rounded-xl py-1.5">
                        <div className="text-[#888888]">Openings</div>
                        <div className="font-bold text-white">{comp.total_openings_count}</div>
                      </div>
                      <div className="bg-[#191919] border border-[#262626] rounded-xl py-1.5">
                        <div className="text-[#888888]">Drives</div>
                        <div className="font-bold text-white">{comp.drives_count}</div>
                      </div>
                      <div className="bg-[#191919] border border-[#262626] rounded-xl py-1.5">
                        <div className="text-[#888888]">Hired</div>
                        <div className="font-bold text-[#D6B46A]">{comp.students_hired}</div>
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[#222222] flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => navigate(`/placement/companies/${comp.id}`)}
                      className="flex-1 py-2 px-3 rounded-xl bg-[#D6B46A] hover:bg-[#E4C680] text-black font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" /> View Profile
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCompany(comp);
                        setFormOpen(true);
                      }}
                      className="py-2 px-3 rounded-xl bg-[#1D1D1D] border border-[#2D2D2D] text-white font-semibold cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={archivingId === comp.id}
                      onClick={() => handleToggleArchive(comp)}
                      aria-label={comp.is_archived ? 'Restore company' : 'Archive company'}
                      className="py-2 px-2.5 rounded-xl bg-[#1D1D1D] border border-[#2D2D2D] text-[#CCCCCC] cursor-pointer"
                    >
                      {comp.is_archived ? (
                        <ArchiveRestore className="w-3.5 h-3.5" />
                      ) : (
                        <Archive className="w-3.5 h-3.5" />
                      )}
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
              of <span className="text-white font-semibold">{data.total}</span> matching company(ies)
            </div>

            <div className="flex items-center gap-2">
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                aria-label="Companies per page"
                className="bg-[#141414] border border-[#2A2A2A] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
              >
                <option value={12}>12 / page</option>
                <option value={24}>24 / page</option>
                <option value={48}>48 / page</option>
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
      <CompanyFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        company={editingCompany}
        onSaved={async (_saved, msg) => {
          setToast(msg);
          await loadCompanies();
        }}
      />

      <CompanyStatusModal
        open={Boolean(statusCompany)}
        onClose={() => setStatusCompany(null)}
        company={statusCompany}
        onSaved={async (updated) => {
          setToast(`${updated.name} status updated to ${updated.collaboration_status}.`);
          await loadCompanies();
        }}
      />
    </motion.div>
  );
}
