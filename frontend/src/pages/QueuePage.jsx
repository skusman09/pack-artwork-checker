import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ChevronRight,
  Clock,
  Download,
  FileImage,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import {
  formatDuration,
  formatRelativeTime,
  formatTimestamp,
} from '../lib/format';
import {
  ROLES,
  canExportConsolidatedCsv,
  canUploadArtwork,
  getRoleLabel,
} from '../lib/permissions';
import { CheckStatusPill, WorkflowStatusPill } from '../components/StatusPill';
import { UploadArtworkModal } from '../components/UploadArtworkModal';
import { EmptyState } from '../components/ui/EmptyState';
import { Skeleton, SkeletonTableRows } from '../components/ui/Skeleton';
import { useToast } from '../components/ui/ToastProvider';

const FILTER_TABS = [
  { id: 'ALL', label: 'All' },
  { id: 'MY_TURN', label: 'Action Required' },
  { id: 'IN_REVIEW', label: 'In Review' },
  { id: 'READY_TO_PRINT', label: 'Print Ready' },
  { id: 'CHANGES_REQUESTED', label: 'Rejected' },
];

function resolveWaitingInfo(row) {
  if (row.waiting_on_role) {
    return {
      roleLabel: getRoleLabel(row.waiting_on_role),
      duration: formatDuration(row.waiting_seconds),
    };
  }
  if (row.latest_workflow_status === 'CHANGES_REQUESTED') {
    return {
      roleLabel: getRoleLabel(ROLES.DESIGN_LEAD),
      duration: null,
    };
  }
  return null;
}

export function QueuePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const canUpload = canUploadArtwork(user?.role);
  const canExportCsv = canExportConsolidatedCsv(user?.role);

  const [allArtworks, setAllArtworks] = useState([]);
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
    } catch (err) {
      setError(err?.message || 'Failed to load artworks.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const kpis = useMemo(() => {
    let myTurn = 0;
    let inReview = 0;
    let readyToPrint = 0;
    let rejected = 0;

    for (const artwork of allArtworks) {
      if (artwork.can_current_user_act) myTurn += 1;
      if (artwork.latest_workflow_status === 'IN_REVIEW') inReview += 1;
      else if (artwork.latest_workflow_status === 'READY_TO_PRINT') readyToPrint += 1;
      else if (artwork.latest_workflow_status === 'CHANGES_REQUESTED') rejected += 1;
    }

    return {
      total: allArtworks.length,
      myTurn,
      inReview,
      readyToPrint,
      rejected,
    };
  }, [allArtworks]);

  const filteredRows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return allArtworks.filter((item) => {
      if (activeTab === 'MY_TURN' && !item.can_current_user_act) return false;
      if (
        (activeTab === 'IN_REVIEW' ||
          activeTab === 'CHANGES_REQUESTED' ||
          activeTab === 'READY_TO_PRINT') &&
        item.latest_workflow_status !== activeTab
      ) {
        return false;
      }

      if (!query) return true;
      return (
        item.artwork_code?.toLowerCase().includes(query) ||
        item.product_name?.toLowerCase().includes(query) ||
        item.product_code?.toLowerCase().includes(query) ||
        item.title?.toLowerCase().includes(query)
      );
    });
  }, [allArtworks, activeTab, searchQuery]);

  async function handleExportCsv() {
    setExporting(true);
    setError('');
    try {
      const filename = await api.exportAllCsv();
      toast.success(`Exported ${filename || 'check_results.csv'}.`);
    } catch (err) {
      const message = err?.message || 'Failed to export consolidated CSV report.';
      setError(message);
      toast.error(message);
    } finally {
      setExporting(false);
    }
  }

  function openArtwork(artworkCode) {
    navigate(`/artworks/${encodeURIComponent(artworkCode)}`);
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink">Review Queue</h1>
          <p className="mt-0.5 text-sm text-ink-secondary">
            Track compliance checks, pending approvals, and print-ready artwork versions.
          </p>
        </div>

        {(canExportCsv || canUpload) && (
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            {canExportCsv && (
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={exporting}
                className="flex min-h-[40px] w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-surface px-3.5 py-2 text-sm font-medium text-ink transition-colors hover:border-line-strong hover:bg-surface-muted disabled:opacity-60 sm:inline-flex sm:min-h-0 sm:w-auto"
              >
                <Download className="h-4 w-4 shrink-0 text-ink-secondary" />
                {exporting ? 'Exporting…' : 'Export Consolidated CSV'}
              </button>
            )}
            {canUpload && (
              <button
                type="button"
                onClick={() => setUploadOpen(true)}
                className="flex min-h-[40px] w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-accent px-3.5 py-2 text-sm font-semibold text-accent-fg shadow-card transition-colors hover:bg-accent-hover sm:inline-flex sm:min-h-0 sm:w-auto"
              >
                <Plus className="h-4 w-4 shrink-0" />
                Upload Artwork
              </button>
            )}
          </div>
        )}
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <KpiCard
          label="Total"
          value={kpis.total}
          loading={loading}
          className="col-span-2 sm:col-span-1"
        />
        <KpiCard
          label="Action Required"
          value={kpis.myTurn}
          loading={loading}
          tone={kpis.myTurn > 0 ? 'sky' : 'default'}
        />
        <KpiCard label="In Review" value={kpis.inReview} loading={loading} />
        <KpiCard
          label="Print Ready"
          value={kpis.readyToPrint}
          loading={loading}
          tone="emerald"
        />
        <KpiCard
          label="Rejected"
          value={kpis.rejected}
          loading={loading}
          tone="rose"
        />
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {/* Filter bar + Table */}
      <div className="surface-card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            className="no-scrollbar -mx-4 flex flex-nowrap items-center gap-1 overflow-x-auto px-4 lg:mx-0 lg:overflow-visible lg:px-0"
            role="tablist"
            aria-label="Queue filters"
          >
            {FILTER_TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors sm:px-3 sm:text-sm lg:min-h-0 lg:text-xs ${
                    active
                      ? 'bg-accent text-accent-fg'
                      : 'text-ink-secondary hover:bg-surface-muted hover:text-ink'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.id === 'MY_TURN' && kpis.myTurn > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                        active
                          ? 'bg-accent-fg/20 text-accent-fg'
                          : 'bg-sky-100 text-sky-800 dark:bg-sky-900/70 dark:text-sky-200'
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
            <div className="relative min-w-0 flex-1 lg:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search code or product…"
                aria-label="Search artworks"
                className="min-h-[40px] w-full rounded-lg border border-line bg-surface-muted/60 py-1.5 pl-8 pr-3 text-sm text-ink placeholder:text-ink-muted transition-colors focus:border-ink focus:bg-surface focus:outline-none focus:ring-2 focus:ring-ink/10 lg:min-h-0"
              />
            </div>
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary transition-colors hover:border-line-strong hover:bg-surface-muted hover:text-ink disabled:opacity-50 lg:h-8 lg:w-8"
              title="Refresh queue"
              aria-label="Refresh queue"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {loading ? (
          <>
            <div className="hidden lg:block">
              <table className="min-w-full divide-y divide-line">
                <thead className="bg-surface-muted/50 text-left text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <tr>
                    <th className="px-4 py-3">Artwork &amp; Product</th>
                    <th className="px-4 py-3">Version</th>
                    <th className="px-4 py-3">Auto-Check</th>
                    <th className="px-4 py-3">Workflow</th>
                    <th className="px-4 py-3">Waiting On</th>
                    <th className="px-4 py-3">Updated</th>
                    <th className="w-10 px-4 py-3" />
                  </tr>
                </thead>
                <tbody>
                  <SkeletonTableRows rows={5} columns={7} />
                </tbody>
              </table>
            </div>
            <div className="divide-y divide-line lg:hidden">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div key={idx} className="space-y-2.5 p-4">
                  <Skeleton className="h-4 w-44" />
                  <Skeleton className="h-3 w-28" />
                  <div className="flex gap-2">
                    <Skeleton className="h-5 w-20 rounded-full" />
                    <Skeleton className="h-5 w-24 rounded-full" />
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : filteredRows.length === 0 ? (
          <EmptyState
            icon={FileImage}
            title={allArtworks.length === 0 ? 'No artworks uploaded yet' : 'No matching artworks'}
            description={
              allArtworks.length === 0
                ? canUpload
                  ? 'Upload your first dual-panel pack artwork to run automated compliance checks.'
                  : 'Once a Design Lead uploads an artwork, it will appear here for review.'
                : 'Try adjusting your filter tab or search query.'
            }
            action={
              allArtworks.length === 0 && canUpload ? (
                <button
                  type="button"
                  onClick={() => setUploadOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg transition-colors hover:bg-accent-hover"
                >
                  <Plus className="h-4 w-4" />
                  Upload First Artwork
                </button>
              ) : null
            }
          />
        ) : (
          <>
            {/* Desktop Table (lg+) */}
            <div className="hidden overflow-x-auto lg:block">
              <table className="min-w-full divide-y divide-line text-sm">
                <thead className="bg-surface-muted/50 text-left text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <tr>
                    <th className="px-4 py-3">Artwork &amp; Product</th>
                    <th className="px-4 py-3">Version</th>
                    <th className="px-4 py-3">Auto-Check</th>
                    <th className="px-4 py-3">Workflow</th>
                    <th className="px-4 py-3">Waiting On</th>
                    <th className="px-4 py-3">Updated</th>
                    <th className="w-10 px-4 py-3" aria-label="Open" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line bg-surface">
                  {filteredRows.map((row) => {
                    const waiting = resolveWaitingInfo(row);
                    const href = `/artworks/${encodeURIComponent(row.artwork_code)}`;

                    return (
                      <tr
                        key={row.id}
                        onClick={() => openArtwork(row.artwork_code)}
                        className={`group cursor-pointer transition-colors hover:bg-surface-muted/60 ${
                          row.can_current_user_act ? 'bg-sky-50/35 dark:bg-sky-950/15' : ''
                        }`}
                      >
                        <td className="px-4 py-3.5">
                          <Link
                            to={href}
                            onClick={(event) => event.stopPropagation()}
                            className="font-medium text-ink transition-colors group-hover:text-ink hover:underline"
                          >
                            {row.product_name}
                          </Link>
                          <div className="mt-0.5 font-mono text-[11px] text-ink-muted">
                            {row.artwork_code} · {row.product_code}
                            {row.variant ? (
                              <span className="font-sans"> · {row.variant}</span>
                            ) : null}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span className="font-mono text-xs font-semibold text-ink tabular-nums">
                            v{row.latest_version_number}
                          </span>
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
                          {waiting ? (
                            <div className="flex flex-col">
                              <span className="text-xs font-medium text-ink">
                                {waiting.roleLabel}
                              </span>
                              {waiting.duration && (
                                <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-ink-muted tabular-nums">
                                  <Clock className="h-3 w-3" />
                                  {waiting.duration}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-ink-muted">—</span>
                          )}
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span
                            className="text-xs text-ink-muted tabular-nums"
                            title={formatTimestamp(row.latest_uploaded_at)}
                          >
                            {formatRelativeTime(row.latest_uploaded_at)}
                          </span>
                        </td>

                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <ChevronRight
                            className="ml-auto h-4 w-4 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-ink"
                            aria-hidden="true"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile & Tablet Stacked Cards (< lg) */}
            <div className="divide-y divide-line lg:hidden">
              {filteredRows.map((row) => {
                const waiting = resolveWaitingInfo(row);
                const href = `/artworks/${encodeURIComponent(row.artwork_code)}`;

                return (
                  <Link
                    key={row.id}
                    to={href}
                    className={`block space-y-2.5 p-4 transition-colors active:bg-surface-muted/70 ${
                      row.can_current_user_act ? 'bg-sky-50/35 dark:bg-sky-950/15' : 'bg-surface'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-ink">
                          {row.product_name}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-ink-muted">
                          {row.artwork_code} · {row.product_code} · v{row.latest_version_number}
                        </div>
                      </div>
                      <ChevronRight
                        className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted"
                        aria-hidden="true"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <CheckStatusPill
                        status={row.latest_check_status}
                        findingsCount={row.findings_count}
                      />
                      <WorkflowStatusPill status={row.latest_workflow_status} />
                    </div>

                    <div className="flex items-center justify-between border-t border-line pt-2 text-[11px] text-ink-secondary">
                      <span>
                        {waiting ? (
                          <>
                            Waiting on{' '}
                            <strong className="font-medium text-ink">
                              {waiting.roleLabel}
                            </strong>
                            {waiting.duration ? (
                              <span className="ml-1 text-ink-muted tabular-nums">
                                ({waiting.duration})
                              </span>
                            ) : null}
                          </>
                        ) : (
                          'Complete'
                        )}
                      </span>
                      <span className="text-ink-muted tabular-nums">
                        {formatRelativeTime(row.latest_uploaded_at)}
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </>
        )}
      </div>

      {canUpload && (
        <UploadArtworkModal
          isOpen={uploadOpen}
          onClose={() => setUploadOpen(false)}
          onUploaded={loadData}
        />
      )}
    </div>
  );
}

function KpiCard({ label, value, loading = false, tone = 'default', className = '' }) {
  const valueTone =
    tone === 'emerald'
      ? 'text-emerald-700 dark:text-emerald-400'
      : tone === 'rose'
        ? 'text-rose-700 dark:text-rose-400'
        : tone === 'sky'
          ? 'text-sky-700 dark:text-sky-300'
          : 'text-ink';

  return (
    <div className={`min-w-0 rounded-xl border border-line bg-surface px-4 py-3 text-left ${className}`}>
      <div className="truncate text-xs font-medium text-ink-secondary">{label}</div>
      {loading ? (
        <Skeleton className="mt-2 h-7 w-12" />
      ) : (
        <div className={`mt-1 text-2xl font-semibold tracking-tight tabular-nums ${valueTone}`}>
          {value}
        </div>
      )}
    </div>
  );
}
