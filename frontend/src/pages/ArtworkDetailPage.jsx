import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  History,
  Info,
  Lock,
  RefreshCw,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, resolveAssetUrl } from '../lib/api';
import {
  formatCurrency,
  formatDuration,
  formatTimestamp,
} from '../lib/format';
import {
  canExportVersionCsv,
  canRecheckArtwork,
  canUploadArtwork,
  getRoleLabel,
} from '../lib/permissions';
import { ApprovalStepper } from '../components/ApprovalStepper';
import { ArtworkImageViewer } from '../components/ArtworkImageViewer';
import {
  CheckStatusPill,
  RolePill,
  SeverityPill,
} from '../components/StatusPill';
import { UploadArtworkModal } from '../components/UploadArtworkModal';
import { EmptyState } from '../components/ui/EmptyState';
import { Skeleton, SkeletonText } from '../components/ui/Skeleton';
import { useToast } from '../components/ui/ToastProvider';

const SEVERITY_FILTERS = [
  { id: 'ALL', label: 'All' },
  { id: 'ERROR', label: 'Errors' },
  { id: 'WARNING', label: 'Warnings' },
];

export function ArtworkDetailPage() {
  const { code } = useParams();
  const { user } = useAuth();
  const toast = useToast();

  const allowUpload = canUploadArtwork(user?.role);
  const allowRecheck = canRecheckArtwork(user?.role);
  const allowVersionCsv = canExportVersionCsv(user?.role);

  const [artwork, setArtwork] = useState(null);
  const [selectedVersionId, setSelectedVersionId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');

  // Findings severity filter
  const [severityFilter, setSeverityFilter] = useState('ALL');

  // Action form state
  const [approveNote, setApproveNote] = useState('');
  const [rejectComment, setRejectComment] = useState('');
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [acting, setActing] = useState(false);
  const [rechecking, setRechecking] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [telemetryOpen, setTelemetryOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);

  const loadDetail = useCallback(
    async (preserveVersionId = true) => {
      setLoading(true);
      setError('');
      try {
        const data = await api.getArtworkDetail(code);
        setArtwork(data);
        const versions = data?.versions || [];
        if (versions.length > 0) {
          if (
            preserveVersionId &&
            selectedVersionId &&
            versions.some((v) => v.id === selectedVersionId)
          ) {
            // Preserve active version selection
          } else {
            const latest = [...versions].sort(
              (a, b) => b.version_number - a.version_number,
            )[0];
            setSelectedVersionId(latest.id);
          }
        }
      } catch (err) {
        setError(err?.message || 'Failed to load artwork details.');
      } finally {
        setLoading(false);
      }
    },
    [code, selectedVersionId],
  );

  useEffect(() => {
    setSelectedVersionId(null);
    setSeverityFilter('ALL');
    setShowRejectBox(false);
    setActionError('');
    loadDetail(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  const sortedVersions = useMemo(() => {
    if (!artwork?.versions) return [];
    return [...artwork.versions].sort((a, b) => b.version_number - a.version_number);
  }, [artwork]);

  const latestVersion = sortedVersions[0] || null;

  const selectedVersion = useMemo(() => {
    if (!sortedVersions.length) return null;
    return sortedVersions.find((v) => v.id === selectedVersionId) || sortedVersions[0];
  }, [sortedVersions, selectedVersionId]);

  const latestCheckRun = useMemo(() => {
    const runs = selectedVersion?.check_runs || [];
    if (!runs.length) return null;
    return [...runs].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    )[0];
  }, [selectedVersion]);

  const findings = useMemo(() => latestCheckRun?.findings || [], [latestCheckRun]);

  const severityCounts = useMemo(() => {
    let errors = 0;
    let warnings = 0;
    for (const f of findings) {
      if (f.severity === 'ERROR') errors += 1;
      else if (f.severity === 'WARNING') warnings += 1;
    }
    return { all: findings.length, errors, warnings };
  }, [findings]);

  const filteredFindings = useMemo(() => {
    if (severityFilter === 'ALL') return findings;
    return findings.filter((f) => f.severity === severityFilter);
  }, [findings, severityFilter]);

  const latestRejection = useMemo(() => {
    const decisions = selectedVersion?.approval_decisions || [];
    return [...decisions].reverse().find((d) => d.decision === 'REJECTED') || null;
  }, [selectedVersion]);

  const nextVersionNumber = latestVersion ? latestVersion.version_number + 1 : 1;

  // Strictly gate Upload Revision to DESIGN_LEAD when the latest version is rejected.
  const canUploadRevision =
    allowUpload && latestVersion?.workflow_status === 'CHANGES_REQUESTED';

  async function handleApprove() {
    if (!selectedVersion) return;
    setActing(true);
    setActionError('');
    try {
      await api.approveVersion(selectedVersion.id, approveNote.trim() || null);
      setApproveNote('');
      const stepNum = selectedVersion.current_step_index;
      toast.success(
        stepNum === 5
          ? `${artwork.artwork_code} v${selectedVersion.version_number} marked Ready to Print.`
          : `Step ${stepNum} approved.`,
      );
      await loadDetail(true);
    } catch (err) {
      const message = err?.message || 'Failed to approve this version.';
      setActionError(message);
      toast.error(message);
    } finally {
      setActing(false);
    }
  }

  async function handleReject() {
    if (!selectedVersion) return;
    const trimmed = rejectComment.trim();
    if (!trimmed) {
      setActionError('A rejection comment explaining the required changes is mandatory.');
      return;
    }
    setActing(true);
    setActionError('');
    try {
      await api.rejectVersion(selectedVersion.id, trimmed);
      setRejectComment('');
      setShowRejectBox(false);
      toast.warning(`v${selectedVersion.version_number} rejected and returned to Design.`);
      await loadDetail(true);
    } catch (err) {
      const message = err?.message || 'Failed to reject this version.';
      setActionError(message);
      toast.error(message);
    } finally {
      setActing(false);
    }
  }

  async function handleRecheck() {
    if (!selectedVersion) return;
    setRechecking(true);
    setActionError('');
    try {
      await api.recheckVersion(selectedVersion.id);
      toast.success('Automated compliance check completed.');
      await loadDetail(true);
    } catch (err) {
      const message = err?.message || 'Failed to re-run compliance check.';
      setActionError(message);
      toast.error(message);
    } finally {
      setRechecking(false);
    }
  }

  async function handleExportVersionCsv() {
    if (!selectedVersion || !artwork) return;
    setExportingCsv(true);
    setActionError('');
    try {
      const filename = await api.exportVersionCsv(
        selectedVersion.id,
        artwork.artwork_code,
        selectedVersion.version_number,
      );
      toast.success(
        `Downloaded ${filename || `${artwork.artwork_code}_v${selectedVersion.version_number}_report.csv`}.`,
      );
    } catch (err) {
      const message = err?.message || 'Failed to export version report CSV.';
      setActionError(message);
      toast.error(message);
    } finally {
      setExportingCsv(false);
    }
  }

  if (loading && !artwork) {
    return (
      <div className="space-y-5">
        <div className="space-y-2 border-b border-line pb-4">
          <Skeleton className="h-3.5 w-32" />
          <Skeleton className="h-7 w-72" />
          <div className="flex gap-2">
            <Skeleton className="h-6 w-28 rounded-full" />
            <Skeleton className="h-6 w-24 rounded-full" />
          </div>
        </div>
        <div className="surface-card p-4">
          <Skeleton className="mb-3 h-4 w-44" />
          <div className="grid grid-cols-1 gap-2 md:grid-cols-5">
            {Array.from({ length: 5 }).map((_, idx) => (
              <Skeleton key={idx} className="h-16 rounded-lg" />
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <Skeleton className="h-[460px] rounded-xl" />
          </div>
          <div className="space-y-4 lg:col-span-6">
            <div className="surface-card p-5">
              <SkeletonText lines={4} />
            </div>
            <div className="surface-card p-5">
              <SkeletonText lines={5} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error && !artwork) {
    return (
      <div className="surface-card">
        <EmptyState
          icon={AlertCircle}
          title="Unable to load artwork"
          description={error}
          action={
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg transition-colors hover:bg-accent-hover"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Review Queue
            </Link>
          }
        />
      </div>
    );
  }

  if (!artwork || !selectedVersion) return null;

  const imageUrl = resolveAssetUrl(selectedVersion.file_url);
  const decisions = [...(selectedVersion.approval_decisions || [])].sort(
    (a, b) => new Date(a.decided_at).getTime() - new Date(b.decided_at).getTime(),
  );
  const isSelfApprovalBlocked =
    selectedVersion.workflow_status === 'IN_REVIEW' &&
    !selectedVersion.can_current_user_approve &&
    selectedVersion.can_current_user_reject;

  return (
    <div className="space-y-5">
      {/* Top Header */}
      <div className="flex flex-col gap-4 border-b border-line pb-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-2.5">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary transition-colors hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Review Queue
          </Link>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-md bg-accent px-2 py-0.5 font-mono text-sm font-bold text-accent-fg">
              {artwork.artwork_code}
            </span>
            <h1 className="text-xl font-semibold tracking-tight text-ink">
              {artwork.product?.product_name || artwork.title}
            </h1>
            {artwork.product && (
              <span className="inline-flex items-center rounded-full border border-line bg-surface px-2.5 py-0.5 text-xs font-medium text-ink-secondary tabular-nums">
                {artwork.product.net_quantity} · MRP {formatCurrency(artwork.product.mrp_inr)}
              </span>
            )}
          </div>

          {/* Version selector chips */}
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5" role="tablist" aria-label="Artwork versions">
            {sortedVersions.map((v) => {
              const active = v.id === selectedVersion.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setSelectedVersionId(v.id);
                    setShowRejectBox(false);
                    setSeverityFilter('ALL');
                    setActionError('');
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-accent bg-accent text-accent-fg'
                      : 'border-line bg-surface text-ink-secondary hover:border-line-strong hover:text-ink'
                  }`}
                >
                  <span className="font-mono tabular-nums">v{v.version_number}</span>
                  <span className="opacity-50">·</span>
                  <span className="text-[10px] uppercase tracking-wide">
                    {v.workflow_status.replace(/_/g, ' ')}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {canUploadRevision && (
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg bg-accent px-3.5 py-2 text-sm font-semibold text-accent-fg shadow-card transition-colors hover:bg-accent-hover"
          >
            <Upload className="h-4 w-4" />
            Upload Revision (v{nextVersionNumber})
          </button>
        )}
      </div>

      {/* 5-Step Approval Pipeline */}
      <ApprovalStepper
        versionNumber={selectedVersion.version_number}
        workflowStatus={selectedVersion.workflow_status}
        currentStepIndex={selectedVersion.current_step_index}
        waitingSeconds={selectedVersion.waiting_seconds}
        decisions={selectedVersion.approval_decisions || []}
      />

      {actionError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Split-View Compliance Inspector */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Sticky Interactive Artwork Viewer */}
        <div className="lg:col-span-6 lg:sticky lg:top-[76px] lg:self-start">
          <ArtworkImageViewer
            imageUrl={imageUrl}
            artworkCode={artwork.artwork_code}
            versionNumber={selectedVersion.version_number}
            uploadedByName={selectedVersion.uploaded_by_name}
            createdAt={selectedVersion.created_at}
            fileSha256={selectedVersion.file_sha256}
          />
        </div>

        {/* Right: Decision + Findings + History */}
        <div className="space-y-4 lg:col-span-6">
          {/* Reviewer Decision Card */}
          <section className="surface-card space-y-3 p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h2 className="text-sm font-semibold text-ink">Reviewer Decision</h2>
              <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
                <ShieldCheck className="h-3.5 w-3.5" />
                Human sign-off required
              </span>
            </div>
            <p className="text-xs leading-relaxed text-ink-secondary">
              Automated checks assist reviewers and never mark an artwork Ready to Print
              without all 5 sequential human approvals.
            </p>

            {selectedVersion.workflow_status === 'READY_TO_PRINT' && (
              <div className="flex items-center gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm font-semibold text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/45 dark:text-emerald-200">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>Ready to Print — All 5 Approvals Complete</span>
              </div>
            )}

            {selectedVersion.workflow_status === 'CHANGES_REQUESTED' && (
              <div className="space-y-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 dark:border-rose-800/70 dark:bg-rose-950/40">
                <div className="flex items-center gap-2 text-sm font-semibold text-rose-900 dark:text-rose-200">
                  <XCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                  <span>Changes Requested</span>
                </div>
                {latestRejection && (
                  <p className="text-xs leading-relaxed text-rose-900/90 dark:text-rose-200/90">
                    <strong>{latestRejection.reviewer_name}</strong> (
                    {getRoleLabel(latestRejection.role)}): “{latestRejection.comment}”
                  </p>
                )}
                {canUploadRevision ? (
                  <button
                    type="button"
                    onClick={() => setUploadOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg transition-colors hover:bg-accent-hover"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Upload Revised Version (v{nextVersionNumber})
                  </button>
                ) : (
                  <p className="text-[11px] text-rose-800/80 dark:text-rose-300/80">
                    Waiting on Design Lead to upload a revised version.
                  </p>
                )}
              </div>
            )}

            {selectedVersion.workflow_status === 'IN_REVIEW' &&
              isSelfApprovalBlocked && (
                <div className="space-y-3">
                  <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    <span>
                      {selectedVersion.block_reason ||
                        `You uploaded this version and cannot approve it yourself. Another ${getRoleLabel(selectedVersion.waiting_on_role)} must approve this step, or you may reject it with comments.`}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowRejectBox((prev) => !prev)}
                    disabled={acting}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-300 bg-surface px-3.5 py-2 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-50 disabled:opacity-60 dark:border-rose-800 dark:text-rose-300 dark:hover:bg-rose-950/40"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Reject &amp; Return to Design
                  </button>
                </div>
              )}

            {selectedVersion.workflow_status === 'IN_REVIEW' &&
              selectedVersion.can_current_user_approve && (
                <div className="space-y-3 pt-1">
                  <div>
                    <label
                      htmlFor="approve-note"
                      className="block text-[11px] font-semibold uppercase tracking-wide text-ink-secondary"
                    >
                      Approval Note (optional)
                    </label>
                    <input
                      id="approve-note"
                      type="text"
                      value={approveNote}
                      onChange={(e) => setApproveNote(e.target.value)}
                      placeholder="Optional note recorded in the audit ledger…"
                      className="mt-1 block w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10"
                    />
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      onClick={handleApprove}
                      disabled={acting}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white shadow-card transition-colors hover:bg-emerald-800 disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Approve Step {selectedVersion.current_step_index} (
                      {getRoleLabel(selectedVersion.waiting_on_role)})
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowRejectBox((prev) => !prev)}
                      disabled={acting}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-300 bg-surface px-4 py-2 text-sm font-semibold text-rose-700 transition-colors hover:bg-rose-50 disabled:opacity-60 dark:border-rose-800 dark:text-rose-300 dark:hover:bg-rose-950/40"
                    >
                      <XCircle className="h-4 w-4" />
                      Reject
                    </button>
                  </div>
                </div>
              )}

            {showRejectBox && selectedVersion.can_current_user_reject && (
              <div className="space-y-2.5 rounded-lg border border-rose-200 bg-rose-50/65 p-3.5 dark:border-rose-800/70 dark:bg-rose-950/35">
                <label
                  htmlFor="reject-comment"
                  className="block text-xs font-semibold text-rose-900 dark:text-rose-200"
                >
                  Rejection Reason <span className="text-rose-600 dark:text-rose-400">*</span>
                </label>
                <textarea
                  id="reject-comment"
                  rows={3}
                  value={rejectComment}
                  onChange={(e) => setRejectComment(e.target.value)}
                  placeholder="Describe exactly what needs to be corrected before re-upload…"
                  className="block w-full rounded-lg border border-rose-200 bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-rose-500 focus:outline-none dark:border-rose-800"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowRejectBox(false)}
                    className="rounded-lg px-3 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleReject}
                    disabled={acting || !rejectComment.trim()}
                    className="rounded-lg bg-rose-700 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-rose-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-rose-600 dark:hover:bg-rose-500"
                  >
                    Confirm Rejection
                  </button>
                </div>
              </div>
            )}

            {selectedVersion.workflow_status === 'IN_REVIEW' &&
              !selectedVersion.can_current_user_approve &&
              !selectedVersion.can_current_user_reject && (
                <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>
                    {selectedVersion.block_reason ||
                      `Waiting on ${getRoleLabel(selectedVersion.waiting_on_role)} for Step ${selectedVersion.current_step_index}. Your current role (${getRoleLabel(user?.role)}) has read-only access for this step.`}
                  </span>
                </div>
              )}

            {selectedVersion.workflow_status === 'SUPERSEDED' && (
              <div className="flex items-center gap-2 rounded-lg border border-line bg-surface-muted/60 px-3.5 py-2.5 text-xs text-ink-secondary">
                <Info className="h-4 w-4 shrink-0 text-ink-muted" />
                <span>This version was superseded by a newer Ready to Print version.</span>
              </div>
            )}
          </section>

          {/* Automated Compliance Check Card */}
          <section className="surface-card space-y-3.5 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-ink">Compliance Findings</h2>
                <CheckStatusPill
                  status={selectedVersion.check_status}
                  findingsCount={findings.length}
                />
              </div>

              {(allowRecheck || allowVersionCsv) && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {allowRecheck && (
                    <button
                      type="button"
                      onClick={handleRecheck}
                      disabled={rechecking}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:border-line-strong hover:bg-surface-muted disabled:opacity-60"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 text-ink-secondary ${rechecking ? 'animate-spin' : ''}`}
                      />
                      {rechecking ? 'Checking…' : 'Re-run Check'}
                    </button>
                  )}
                  {allowVersionCsv && (
                    <button
                      type="button"
                      onClick={handleExportVersionCsv}
                      disabled={exportingCsv}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:border-line-strong hover:bg-surface-muted disabled:opacity-60"
                    >
                      <Download className="h-3.5 w-3.5 text-ink-secondary" />
                      {exportingCsv ? 'Exporting…' : 'Version CSV'}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Severity counts / filters */}
            {findings.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {SEVERITY_FILTERS.map((filter) => {
                  const count =
                    filter.id === 'ALL'
                      ? severityCounts.all
                      : filter.id === 'ERROR'
                        ? severityCounts.errors
                        : severityCounts.warnings;
                  const active = severityFilter === filter.id;
                  return (
                    <button
                      key={filter.id}
                      type="button"
                      onClick={() => setSeverityFilter(filter.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                        active
                          ? 'border-accent bg-accent text-accent-fg'
                          : 'border-line bg-surface-muted/60 text-ink-secondary hover:text-ink'
                      }`}
                    >
                      <span>{filter.label}</span>
                      <span className="font-mono text-[10px] opacity-80 tabular-nums">
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {selectedVersion.check_status === 'FAILED' && (
              <div className="flex flex-col gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-900 sm:flex-row sm:items-center sm:justify-between dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-200">
                <span>
                  {latestCheckRun?.error_message ||
                    'Compliance check failed to complete. Please retry.'}
                </span>
                {allowRecheck && (
                  <button
                    type="button"
                    onClick={handleRecheck}
                    disabled={rechecking}
                    className="shrink-0 rounded-md bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-rose-800 dark:bg-rose-600"
                  >
                    Retry Check
                  </button>
                )}
              </div>
            )}

            {selectedVersion.check_status === 'PASS' && findings.length === 0 && (
              <div className="flex items-center gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs font-medium text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>No automated compliance issues detected against rules 1.1–3.3.</span>
              </div>
            )}

            {findings.length > 0 && filteredFindings.length === 0 && (
              <div className="rounded-lg border border-line bg-surface-muted/40 px-4 py-6 text-center text-xs text-ink-secondary">
                No {severityFilter.toLowerCase()} findings recorded for this version.
              </div>
            )}

            {filteredFindings.length > 0 && (
              <div className="space-y-2.5">
                {filteredFindings.map((f) => {
                  const isError = f.severity === 'ERROR';
                  return (
                    <article
                      key={f.id}
                      className={`rounded-lg border p-3.5 space-y-2 ${
                        isError
                          ? 'border-rose-200/90 bg-rose-50/40 dark:border-rose-900/70 dark:bg-rose-950/20'
                          : 'border-amber-200/90 bg-amber-50/45 dark:border-amber-900/70 dark:bg-amber-950/20'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex rounded bg-accent px-1.5 py-0.5 font-mono text-[10px] font-bold text-accent-fg tabular-nums">
                          Rule {f.rule_id}
                        </span>
                        <SeverityPill severity={f.severity} />
                        <span className="inline-flex rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink">
                          {f.error_type}
                        </span>
                        <span className="inline-flex rounded border border-line bg-surface-muted px-1.5 py-0.5 text-[10px] font-medium text-ink-secondary">
                          {f.panel}
                        </span>
                        {f.location_hint && (
                          <span className="text-[11px] text-ink-muted">
                            · {f.location_hint}
                          </span>
                        )}
                      </div>
                      <p className="text-xs leading-relaxed text-ink">{f.detail}</p>
                    </article>
                  );
                })}
              </div>
            )}

            {/* Collapsible Telemetry Accordion */}
            {latestCheckRun && (
              <div className="border-t border-line pt-2.5">
                <button
                  type="button"
                  onClick={() => setTelemetryOpen((prev) => !prev)}
                  className="flex w-full items-center justify-between text-xs font-medium text-ink-secondary transition-colors hover:text-ink"
                >
                  <span>Inspection Evidence &amp; Telemetry</span>
                  {telemetryOpen ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </button>
                {telemetryOpen && (
                  <div className="mt-2.5 grid grid-cols-2 gap-2.5 rounded-lg border border-line bg-surface-muted/50 p-3 text-xs sm:grid-cols-3">
                    <div>
                      <div className="text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                        Provider
                      </div>
                      <div className="mt-0.5 font-mono font-semibold text-ink">
                        {latestCheckRun.provider_used || '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                        Duration
                      </div>
                      <div className="mt-0.5 font-mono font-semibold text-ink tabular-nums">
                        {latestCheckRun.duration_ms != null
                          ? `${latestCheckRun.duration_ms} ms`
                          : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                        Est. Cost
                      </div>
                      <div className="mt-0.5 font-mono font-semibold text-ink tabular-nums">
                        {latestCheckRun.cost_usd_estimate != null
                          ? `$${Number(latestCheckRun.cost_usd_estimate).toFixed(5)}`
                          : '—'}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Version Decision History */}
          <section className="surface-card space-y-3 p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-ink-muted" />
              <h2 className="text-sm font-semibold text-ink">
                Version Decision History (v{selectedVersion.version_number})
              </h2>
            </div>

            {decisions.length === 0 ? (
              <p className="text-xs text-ink-muted">
                No approval or rejection decisions recorded for this version yet.
              </p>
            ) : (
              <div className="divide-y divide-line">
                {decisions.map((d) => (
                  <div key={d.id} className="space-y-1.5 py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-bold text-ink tabular-nums">
                          Step {d.step_order}
                        </span>
                        <RolePill role={d.role} showDot />
                        <span className="text-xs font-medium text-ink">
                          {d.reviewer_name}
                        </span>
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            d.decision === 'APPROVED'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/60 dark:text-rose-300'
                          }`}
                        >
                          {d.decision}
                        </span>
                      </div>
                      <span className="text-[11px] text-ink-muted tabular-nums">
                        {formatDuration(d.duration_seconds)} · {formatTimestamp(d.decided_at)}
                      </span>
                    </div>
                    {d.comment && (
                      <p className="pl-0.5 text-xs leading-relaxed text-ink-secondary">
                        “{d.comment}”
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {canUploadRevision && (
        <UploadArtworkModal
          isOpen={uploadOpen}
          onClose={() => setUploadOpen(false)}
          onUploaded={() => loadDetail(false)}
          existingArtwork={{
            artwork_code: artwork.artwork_code,
            product_code: artwork.product?.product_code || '',
            title: artwork.title,
            next_version_number: nextVersionNumber,
          }}
        />
      )}
    </div>
  );
}
