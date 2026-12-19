import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Download,
  FileImage,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatDuration, getRoleLabel } from '../lib/format';
import { CheckStatusPill, WorkflowStatusPill } from '../components/StatusPill';
import { UploadArtworkModal } from '../components/UploadArtworkModal';

const FILTER_TABS = [
  { id: 'ALL', label: 'All' },
  { id: 'MY_TURN', label: 'My Turn' },
  { id: 'IN_REVIEW', label: 'In Review' },
  { id: 'CHANGES_REQUESTED', label: 'Changes Requested' },
  { id: 'READY_TO_PRINT', label: 'Ready to Print' },
];

export function QueuePage() {
  const [allArtworks, setAllArtworks] = useState([]);
  const [tabArtworks, setTabArtworks] = useState([]);
  const [activeTab, setActiveTab] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const fullList = await api.listArtworks();
      setAllArtworks(fullList || []);
      if (activeTab === 'MY_TURN') {
        const myList = await api.listArtworks({ my_turn: true });
        setTabArtworks(myList || []);
      } else if (
        activeTab === 'IN_REVIEW' ||
        activeTab === 'CHANGES_REQUESTED' ||
        activeTab === 'READY_TO_PRINT'
      ) {
        setTabArtworks(
          (fullList || []).filter((item) => item.latest_workflow_status === activeTab),
        );
      } else {
        setTabArtworks(fullList || []);
      }
    } catch (err) {
      setError(err?.message || 'Failed to load artworks.');
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const kpis = useMemo(() => {
    return {
      total: allArtworks.length,
      myTurn: allArtworks.filter((a) => a.can_current_user_act).length,
      inReview: allArtworks.filter((a) => a.latest_workflow_status === 'IN_REVIEW').length,
      changesRequested: allArtworks.filter(
        (a) => a.latest_workflow_status === 'CHANGES_REQUESTED',
      ).length,
      readyToPrint: allArtworks.filter(
        (a) => a.latest_workflow_status === 'READY_TO_PRINT',
      ).length,
    };
  }, [allArtworks]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return tabArtworks;
    return tabArtworks.filter(
      (a) =>
        a.artwork_code?.toLowerCase().includes(q) ||
        a.product_name?.toLowerCase().includes(q) ||
        a.product_code?.toLowerCase().includes(q) ||
        a.title?.toLowerCase().includes(q),
    );
  }, [tabArtworks, searchQuery]);

  async function handleExportCsv() {
    setExporting(true);
    setError('');
    try {
      await api.exportAllCsv();
    } catch (err) {
      setError(err?.message || 'Failed to export CSV report.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Review Queue</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Track pack artwork compliance checks, pending approvals, and print-ready versions.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-60"
          >
            <Download className="h-4 w-4" />
            {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            Upload Artwork
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <KpiCard label="Total Artworks" value={kpis.total} />
        <KpiCard
          label="My Turn"
          value={kpis.myTurn}
          highlight={kpis.myTurn > 0}
          onClick={() => setActiveTab('MY_TURN')}
        />
        <KpiCard
          label="In Review"
          value={kpis.inReview}
          onClick={() => setActiveTab('IN_REVIEW')}
        />
        <KpiCard
          label="Changes Requested"
          value={kpis.changesRequested}
          onClick={() => setActiveTab('CHANGES_REQUESTED')}
        />
        <KpiCard
          label="Ready to Print"
          value={kpis.readyToPrint}
          onClick={() => setActiveTab('READY_TO_PRINT')}
        />
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Filters & Search */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1">
            {FILTER_TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                  {tab.id === 'MY_TURN' && kpis.myTurn > 0 && (
                    <span
                      className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] ${
                        active ? 'bg-white/20 text-white' : 'bg-indigo-100 text-indigo-700'
                      }`}
                    >
                      {kpis.myTurn}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search code or product…"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-900"
              title="Refresh queue"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Table */}
        {loading ? (
          <div className="px-6 py-16 text-center text-sm text-slate-500">
            Loading review queue…
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <FileImage className="mx-auto h-10 w-10 text-slate-300" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900">
              {allArtworks.length === 0 ? 'No artworks uploaded yet' : 'No matching artworks'}
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              {allArtworks.length === 0
                ? 'Upload your first dual-panel pack artwork to run automated compliance checks.'
                : 'Try adjusting your filter tab or search query.'}
            </p>
            {allArtworks.length === 0 && (
              <button
                type="button"
                onClick={() => setUploadOpen(true)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
              >
                <Plus className="h-4 w-4" />
                Upload First Artwork
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Artwork &amp; Product</th>
                  <th className="px-4 py-3">Version</th>
                  <th className="px-4 py-3">Auto-Check</th>
                  <th className="px-4 py-3">Workflow Status</th>
                  <th className="px-4 py-3">Waiting On</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredRows.map((row) => (
                  <tr
                    key={row.id}
                    className={`transition-colors hover:bg-slate-50/80 ${
                      row.can_current_user_act ? 'bg-indigo-50/25' : ''
                    }`}
                  >
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded">
                          {row.artwork_code}
                        </span>
                        <span className="font-medium text-slate-900">{row.product_name}</span>
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {row.product_code}
                        {row.variant ? ` · ${row.variant}` : ''}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs font-semibold text-slate-900">
                          v{row.latest_version_number}
                        </span>
                        {row.ready_to_print_version_number && (
                          <span
                            className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700"
                            title={`v${row.ready_to_print_version_number} is approved for print`}
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            v{row.ready_to_print_version_number} Final
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <CheckStatusPill
                        status={row.latest_check_status}
                        findingsCount={row.findings_count}
                      />
                    </td>

                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <WorkflowStatusPill status={row.latest_workflow_status} />
                    </td>

                    <td className="px-4 py-3.5 whitespace-nowrap">
                      {row.waiting_on_role ? (
                        <div className="flex flex-col">
                          <span className="text-xs font-medium text-slate-800">
                            {getRoleLabel(row.waiting_on_role)}
                          </span>
                          <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-slate-500 tabular-nums">
                            <Clock className="h-3 w-3" />
                            {formatDuration(row.waiting_seconds)}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>

                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <Link
                        to={`/artworks/${encodeURIComponent(row.artwork_code)}`}
                        className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                          row.can_current_user_act
                            ? 'bg-indigo-600 text-white shadow-sm hover:bg-indigo-700'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        Inspect
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <UploadArtworkModal
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={loadData}
      />
    </div>
  );
}

function KpiCard({ label, value, highlight = false, onClick }) {
  const interactive = Boolean(onClick);
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!interactive}
      className={`rounded-xl border px-4 py-3 text-left transition-colors ${
        highlight
          ? 'border-indigo-300 bg-indigo-50/70 hover:bg-indigo-50'
          : 'border-slate-200 bg-white hover:bg-slate-50'
      } ${interactive ? 'cursor-pointer' : 'cursor-default'}`}
    >
      <div
        className={`text-xs font-medium ${
          highlight ? 'text-indigo-700' : 'text-slate-500'
        }`}
      >
        {label}
      </div>
      <div
        className={`mt-1 text-2xl font-bold tabular-nums ${
          highlight ? 'text-indigo-900' : 'text-slate-900'
        }`}
      >
        {value}
      </div>
    </button>
  );
}
