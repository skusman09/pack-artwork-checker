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
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { formatDuration } from '../lib/format';
import {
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

export function QueuePage() {
  const { user } = useAuth();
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
          <div className="flex flex-wrap items-center gap-2">
            {canExportCsv && (
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={exporting}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3.5 py-2 text-sm font-medium text-ink transition-colors hover:border-line-strong hover:bg-surface-muted disabled:opacity-60"
              >
                <Download className="h-4 w-4 text-ink-secondary" />
                {exporting ? 'Exporting…' : 'Export Consolidated CSV'}
              </button>
            )}
            {canUpload && (
              <button
                type="button"
                onClick={() => setUploadOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-sm font-semibold text-accent-fg shadow-card transition-colors hover:bg-accent-hover"
              >
                <Plus className="h-4 w-4" />
                Upload Artwork
              </button>
            )}
          </div>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <KpiCard
          label="Action Needed by Me"
          value={kpis.myTurn}
          loading={loading}
          active={activeTab === 'MY_TURN'}
          highlight={kpis.myTurn > 0}
          onClick={() => setActiveTab('MY_TURN')}
        />
        <KpiCard
          label="Total Artworks"
          value={kpis.total}
          loading={loading}
          active={activeTab === 'ALL'}
          onClick={() => setActiveTab('ALL')}
        />
        <KpiCard
          label="In Review"
          value={kpis.inReview}
          loading={loading}
          active={activeTab === 'IN_REVIEW'}
          onClick={() => setActiveTab('IN_REVIEW')}
        />
        <KpiCard
          label="Print Ready"
          value={kpis.readyToPrint}
          loading={loading}
          active={activeTab === 'READY_TO_PRINT'}
          tone="emerald"
          onClick={() => setActiveTab('READY_TO_PRINT')}
        />
        <KpiCard
          label="Rejected"
          value={kpis.rejected}
          loading={loading}
          active={activeTab === 'CHANGES_REQUESTED'}
          tone="rose"
          onClick={() => setActiveTab('CHANGES_REQUESTED')}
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

      {/* Filter bar + Data presentation */}
      <div className="surface-card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Queue filters">
            {FILTER_TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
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
            <div className="relative flex-1 lg:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search code or product…"
                aria-label="Search artworks"
                className="w-full rounded-lg border border-line bg-surface-muted/60 py-1.5 pl-8 pr-3 text-sm text-ink placeholder:text-ink-muted transition-colors focus:border-ink focus:bg-surface focus:outline-none focus:ring-2 focus:ring-ink/10"
              />
            </div>
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary transition-colors hover:border-line-strong hover:bg-surface-muted hover:text-ink disabled:opacity-50"
              title="Refresh queue"
              aria-label="Refresh queue"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Loading State */}
        {loading ? (
          <>
            <div className="hidden md:block">
              <table className="min-w-full divide-y divide-line">
                <thead className="bg-surface-muted/50 text-left text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <tr>
                    <th className="px-4 py-3">Artwork &amp; Product</th>
                    <th className="px-4 py-3">Version</th>
                    <th className="px-4 py-3">Auto-Check</th>
                    <th className="px-4 py-3">Workflow</th>
                    <th className="px-4 py-3">Waiting On</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <SkeletonTableRows rows={5} columns={6} />
                </tbody>
              </table>
            </div>
            <div className="divide-y divide-line md:hidden">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div key={idx} className="space-y-2.5 p-4">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3.5 w-28" />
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
            {/* Desktop Table (md+) */}
            <div className="hidden overflow-x-auto md:block">
              <table className="min-w-full divide-y divide-line text-sm">
                <thead className="bg-surface-muted/50 text-left text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <tr>
                    <th className="px-4 py-3">Artwork &amp; Product</th>
                    <th className="px-4 py-3">Version</th>
                    <th className="px-4 py-3">Auto-Check</th>
                    <th className="px-4 py-3">Workflow</th>
                    <th className="px-4 py-3">Waiting On</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line bg-surface">
                  {filteredRows.map((row) => (
                    <tr
                      key={row.id}
                      className={`transition-colors hover:bg-surface-muted/55 ${
                        row.can_current_user_act ? 'bg-sky-50/35 dark:bg-sky-950/15' : ''
                      }`}
                    >
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="rounded border border-line bg-surface-muted px-1.5 py-0.5 font-mono text-xs font-semibold text-ink">
                            {row.artwork_code}
                          </span>
                          <span className="font-medium text-ink">{row.product_name}</span>
                        </div>
                        <div className="mt-0.5 text-xs text-ink-muted">
                          {row.product_code}
                          {row.variant ? ` · ${row.variant}` : ''}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs font-semibold text-ink tabular-nums">
                            v{row.latest_version_number}
                          </span>
                          {row.ready_to_print_version_number && (
                            <span
                              className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300 tabular-nums"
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
                            <span className="text-xs font-medium text-ink">
                              {getRoleLabel(row.waiting_on_role)}
                            </span>
                            <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-ink-muted tabular-nums">
                              <Clock className="h-3 w-3" />
                              {formatDuration(row.waiting_seconds)}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-ink-muted">—</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <Link
                          to={`/artworks/${encodeURIComponent(row.artwork_code)}`}
                          className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                            row.can_current_user_act
                              ? 'bg-accent text-accent-fg shadow-card hover:bg-accent-hover'
                              : 'border border-line bg-surface text-ink-secondary hover:border-line-strong hover:bg-surface-muted hover:text-ink'
                          }`}
                        >
                          {row.can_current_user_act ? 'Review' : 'Inspect'}
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Cards (< md) */}
            <div className="divide-y divide-line md:hidden">
              {filteredRows.map((row) => (
                <div
                  key={row.id}
                  className={`p-4 space-y-3 ${
                    row.can_current_user_act ? 'bg-sky-50/35 dark:bg-sky-950/15' : 'bg-surface'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded border border-line bg-surface-muted px-1.5 py-0.5 font-mono text-xs font-semibold text-ink">
                          {row.artwork_code}
                        </span>
                        <span className="font-mono text-xs font-semibold text-ink-secondary tabular-nums">
                          v{row.latest_version_number}
                        </span>
                        {row.ready_to_print_version_number && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300 tabular-nums">
                            <CheckCircle2 className="h-2.5 w-2.5" />
                            v{row.ready_to_print_version_number}
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 text-sm font-medium text-ink">
                        {row.product_name}
                      </div>
                      <div className="text-xs text-ink-muted">
                        {row.product_code}
                        {row.variant ? ` · ${row.variant}` : ''}
                      </div>
                    </div>

                    <Link
                      to={`/artworks/${encodeURIComponent(row.artwork_code)}`}
                      className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                        row.can_current_user_act
                          ? 'bg-accent text-accent-fg hover:bg-accent-hover'
                          : 'border border-line bg-surface text-ink-secondary hover:bg-surface-muted hover:text-ink'
                      }`}
                    >
                      {row.can_current_user_act ? 'Review' : 'Inspect'}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <CheckStatusPill
                      status={row.latest_check_status}
                      findingsCount={row.findings_count}
                    />
                    <WorkflowStatusPill status={row.latest_workflow_status} />
                  </div>

                  {row.waiting_on_role && (
                    <div className="flex items-center justify-between border-t border-line pt-2 text-xs text-ink-secondary">
                      <span>
                        Waiting on <strong className="font-medium text-ink">{getRoleLabel(row.waiting_on_role)}</strong>
                      </span>
                      <span className="inline-flex items-center gap-1 text-ink-muted tabular-nums">
                        <Clock className="h-3 w-3" />
                        {formatDuration(row.waiting_seconds)}
                      </span>
                    </div>
                  )}
                </div>
              ))}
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

function KpiCard({
  label,
  value,
  loading = false,
  active = false,
  highlight = false,
  tone = 'default',
  onClick,
}) {
  const valueTone =
    tone === 'emerald'
      ? 'text-emerald-700 dark:text-emerald-400'
      : tone === 'rose'
        ? 'text-rose-700 dark:text-rose-400'
        : highlight
          ? 'text-sky-700 dark:text-sky-300'
          : 'text-ink';

  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-xl border px-4 py-3 text-left transition-colors ${
        active
          ? 'border-ink bg-surface shadow-card ring-1 ring-ink/10'
          : highlight
            ? 'border-sky-200 bg-sky-50/55 hover:border-sky-300 dark:border-sky-800/70 dark:bg-sky-950/25 dark:hover:border-sky-700'
            : 'border-line bg-surface hover:border-line-strong hover:bg-surface-muted/40'
      }`}
    >
      <div className="truncate text-xs font-medium text-ink-secondary">{label}</div>
      {loading ? (
        <Skeleton className="mt-2 h-7 w-12" />
      ) : (
        <div className={`mt-1 text-2xl font-semibold tracking-tight tabular-nums ${valueTone}`}>
          {value}
        </div>
      )}
    </button>
  );
}
