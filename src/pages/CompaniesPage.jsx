import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Building2,
  Search,
  MapPin,
  X,
  ArrowUpRight,
  Loader2,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { companiesApi } from '../services/careerApi';

export default function CompaniesPage({ onNavigate }) {
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCompany, setSelectedCompany] = useState(null);

  const loadCompanies = async () => {
    setLoading(true);
    setError('');
    try {
      const list = await companiesApi.listCompanies(searchQuery.trim());
      setCompanies(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(err.message || 'Unable to load companies from database.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCompanies();
  }, []);

  const filtered = companies.filter((co) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      co.name.toLowerCase().includes(q) ||
      (co.domain || '').toLowerCase().includes(q) ||
      (co.location || '').toLowerCase().includes(q) ||
      (co.roles || []).some((r) => r.toLowerCase().includes(q)) ||
      (co.tech_stack || []).some((t) => t.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-2xl bg-[#151515] border border-[#262626] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-mono uppercase tracking-widest text-[#D6B46A]">
            VERIFIED HIRING ORGANIZATIONS
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
            Company Directory
          </h1>
          <p className="text-xs sm:text-sm text-[#A0A0A0] mt-1">
            Employers registered in MongoDB and organizations with active synced job openings.
          </p>
        </div>

        <button
          type="button"
          onClick={loadCompanies}
          className="px-4 py-2.5 rounded-xl bg-[#191919] border border-[#262626] hover:border-[#D6B46A]/40 text-xs font-semibold text-white inline-flex items-center gap-2 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#D6B46A] ${loading ? 'animate-spin' : ''}`} />
          <span>{companies.length} Companies</span>
        </button>
      </div>

      {/* Search */}
      <div className="rounded-2xl bg-[#191919] border border-[#262626] p-4">
        <div className="relative">
          <Search className="w-4 h-4 text-[#A0A0A0] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search companies, roles, or tech stacks..."
            className="w-full bg-[#0B0B0B] border border-[#262626] focus:border-[#D6B46A] text-white text-sm rounded-xl pl-10 pr-4 py-2.5 outline-none"
          />
        </div>
      </div>

      {loading ? (
        <div className="py-16 text-center space-y-3">
          <Loader2 className="w-7 h-7 animate-spin text-[#D6B46A] mx-auto" />
          <p className="text-xs font-mono text-[#A0A0A0]">Loading companies from MongoDB...</p>
        </div>
      ) : error ? (
        <div className="p-6 rounded-2xl bg-[#1C1212] border border-red-500/40 text-center space-y-3">
          <AlertCircle className="w-7 h-7 text-red-400 mx-auto" />
          <p className="text-sm font-semibold text-white">{error}</p>
          <button
            type="button"
            onClick={loadCompanies}
            className="px-4 py-2 rounded-xl bg-[#2A1818] border border-red-500/30 text-xs font-semibold text-white cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl bg-[#191919] border border-[#262626] p-10 text-center space-y-3">
          <Building2 className="w-8 h-8 text-[#D6B46A] mx-auto" />
          <h2 className="text-sm font-bold text-white">No Companies in Directory Yet</h2>
          <p className="text-xs text-[#A0A0A0] max-w-md mx-auto">
            Sync live job openings on the Jobs page to automatically populate active hiring companies from real postings.
          </p>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('/jobs')}
              className="px-5 py-2.5 rounded-xl bg-[#D6B46A] text-black font-bold text-xs uppercase cursor-pointer"
            >
              Go to Jobs &amp; Sync Live Openings
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((co) => (
            <motion.div
              key={co.id}
              layout
              className="p-5 rounded-2xl bg-[#191919] border border-[#262626] hover:border-[#D6B46A]/40 transition-colors flex flex-col justify-between space-y-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-white">{co.name}</h3>
                    <p className="text-xs text-[#A0A0A0]">{co.domain || 'Employer'}</p>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#151515] border border-[#D6B46A]/35 text-[#D6B46A] shrink-0">
                    {co.open_roles_count} Open Role{co.open_roles_count === 1 ? '' : 's'}
                  </span>
                </div>

                {co.location && (
                  <p className="text-xs text-[#A0A0A0] flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#D6B46A]" />
                    <span>{co.location}</span>
                  </p>
                )}

                {co.roles?.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {co.roles.slice(0, 4).map((r) => (
                      <span
                        key={r}
                        className="text-[11px] px-2 py-0.5 rounded bg-[#151515] border border-[#262626] text-white"
                      >
                        {r}
                      </span>
                    ))}
                  </div>
                )}

                {co.tech_stack?.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {co.tech_stack.slice(0, 6).map((tech) => (
                      <span
                        key={tech}
                        className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#0B0B0B] text-[#D6B46A] border border-[#262626]"
                      >
                        {tech}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-[#262626] flex items-center justify-between text-xs">
                <span className="font-mono text-[#A0A0A0]">{co.tier || co.source}</span>
                <button
                  type="button"
                  onClick={() => setSelectedCompany(co)}
                  className="text-[#D6B46A] font-semibold inline-flex items-center gap-1 cursor-pointer hover:underline"
                >
                  <span>Details</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {/* Company Detail Modal */}
      <AnimatePresence>
        {selectedCompany && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="w-full max-w-lg bg-[#151515] border border-[#292929] rounded-2xl p-6 space-y-4 max-h-[85vh] overflow-y-auto"
            >
              <div className="flex items-start justify-between border-b border-[#262626] pb-3">
                <div>
                  <h3 className="text-lg font-bold text-white">{selectedCompany.name}</h3>
                  <p className="text-xs text-[#D6B46A]">{selectedCompany.location}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedCompany(null)}
                  className="p-1.5 rounded-lg bg-[#191919] text-[#A0A0A0] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {selectedCompany.overview && (
                <p className="text-xs text-[#A0A0A0] leading-relaxed">{selectedCompany.overview}</p>
              )}

              <div className="pt-3 border-t border-[#262626] flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCompany(null);
                    if (onNavigate) onNavigate('/jobs');
                  }}
                  className="px-4 py-2 rounded-xl bg-[#D6B46A] text-black font-bold text-xs uppercase cursor-pointer"
                >
                  View Open Roles
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
