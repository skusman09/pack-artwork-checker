import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  History,
  Info,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import { api, resolveAssetUrl } from '../lib/api';
import {
  WORKFLOW_STEPS,
  formatCurrency,
  formatDuration,
  formatTimestamp,
  getRoleLabel,
  truncateHash,
} from '../lib/format';
import { CheckStatusPill, RolePill, WorkflowStatusPill } from '../components/StatusPill';
import { UploadArtworkModal } from '../components/UploadArtworkModal';

export function ArtworkDetailPage() {
  const { code } = useParams();
  const [artwork, setArtwork] = useState(null);
  const [selectedVersionId, setSelectedVersionId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  // Viewer zoom state
  const [zoomMode, setZoomMode] = useState('FULL'); // FULL | FRONT | BACK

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
            // Keep current selection
          } else {
            const latest = [...versions].sort((a, b) => b.version_number - a.version_number)[0];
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
    loadDetail(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  const sortedVersions = useMemo(() => {
    if (!artwork?.versions) return [];
    return [...artwork.versions].sort((a, b) => b.version_number - a.version_number);
  }, [artwork]);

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

  const latestRejection = useMemo(() => {
    const decisions = selectedVersion?.approval_decisions || [];
    return [...decisions].reverse().find((d) => d.decision === 'REJECTED') || null;
  }, [selectedVersion]);

  const nextVersionNumber = useMemo(() => {
    if (!sortedVersions.length) return 1;
    return sortedVersions[0].version_number + 1;
  }, [sortedVersions]);

  async function handleApprove() {
    if (!selectedVersion) return;
    setActing(true);
    setActionError('');
    setActionSuccess('');
    try {
      await api.approveVersion(selectedVersion.id, approveNote.trim() || null);
      setApproveNote('');
      setActionSuccess(`Step ${selectedVersion.current_step_index} approved.`);
      await loadDetail(true);
    } catch (err) {
      setActionError(err?.message || 'Failed to approve this version.');
    } finally {
      setActing(false);
    }
  }

  async function handleReject() {
    if (!selectedVersion || !rejectComment.trim()) return;
    setActing(true);
    setActionError('');
    setActionSuccess('');
    try {
      await api.rejectVersion(selectedVersion.id, rejectComment.trim());
      setRejectComment('');
      setShowRejectBox(false);
      setActionSuccess('Version rejected and returned to Design.');
      await loadDetail(true);
    } catch (err) {
      setActionError(err?.message || 'Failed to reject this version.');
    } finally {
      setActing(false);
    }
  }

  async function handleRecheck() {
    if (!selectedVersion) return;
    setRechecking(true);
    setActionError('');
    setActionSuccess('');
    try {
      await api.recheckVersion(selectedVersion.id);
      setActionSuccess('Automated compliance check completed.');
      await loadDetail(true);
    } catch (err) {
      setActionError(err?.message || 'Failed to re-run compliance check.');
    } finally {
      setRechecking(false);
    }
  }

  async function handleExportVersionCsv() {
    if (!selectedVersion || !artwork) return;
    setExportingCsv(true);
    setActionError('');
    try {
      await api.exportVersionCsv(
        selectedVersion.id,
        artwork.artwork_code,
        selectedVersion.version_number,
      );
    } catch (err) {
      setActionError(err?.message || 'Failed to export version report CSV.');
    } finally {
      setExportingCsv(false);
    }
  }

  if (loading && !artwork) {
    return (
      <div className="flex items-center justify-center py-24 text-sm text-slate-500 gap-2">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading artwork inspector…
      </div>
    );
  }

  if (error && !artwork) {
    return (
      <div className="space-y-4">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Queue
        </Link>
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
          {error}
        </div>
      </div>
    );
  }

  if (!artwork || !selectedVersion) return null;

  const imageUrl = resolveAssetUrl(selectedVersion.file_url);
  const findings = latestCheckRun?.findings || [];
  const decisions = [...(selectedVersion.approval_decisions || [])].sort(
    (a, b) => new Date(a.decided_at).getTime() - new Date(b.decided_at).getTime(),
  );

  return (
    <div className="space-y-5">
      {/* Top Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-2">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Review Queue
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-sm font-bold text-white">
              {artwork.artwork_code}
            </span>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              {artwork.product?.product_name || artwork.title}
            </h1>
            {artwork.product && (
              <span className="inline-flex items-center rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-xs font-medium text-slate-700">
                {artwork.product.net_quantity} · MRP {formatCurrency(artwork.product.mrp_inr)}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {sortedVersions.map((v) => {
              const active = v.id === selectedVersion.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    setSelectedVersionId(v.id);
                    setShowRejectBox(false);
                    setActionError('');
                    setActionSuccess('');
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="font-mono">v{v.version_number}</span>
                  <span className={active ? 'text-slate-300' : 'text-slate-400'}>·</span>
                  <span className="uppercase text-[10px] tracking-wide">
                    {v.workflow_status.replace(/_/g, ' ')}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setUploadOpen(true)}
          className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-slate-800"
        >
          <Upload className="h-4 w-4" />
          Upload v{nextVersionNumber}
        </button>
      </div>

      {/* 5-Step Approval Pipeline Stepper */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            5-Step Human Approval Pipeline — v{selectedVersion.version_number}
          </h2>
          <WorkflowStatusPill status={selectedVersion.workflow_status} />
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
          {WORKFLOW_STEPS.map((step) => {
            const stepDecisions = decisions.filter((d) => d.step_order === step.index);
            const lastDecision = stepDecisions[stepDecisions.length - 1] || null;
            const isApproved = lastDecision?.decision === 'APPROVED';
            const isRejected = lastDecision?.decision === 'REJECTED';
            const isCurrent =
              selectedVersion.workflow_status === 'IN_REVIEW' &&
              selectedVersion.current_step_index === step.index;

            let cardClass = 'border-slate-200 bg-slate-50/70 text-slate-500';
            if (isApproved) cardClass = 'border-emerald-200 bg-emerald-50/70 text-emerald-900';
            else if (isRejected) cardClass = 'border-rose-200 bg-rose-50/70 text-rose-900';
            else if (isCurrent) cardClass = 'border-sky-300 bg-sky-50 text-sky-900 ring-1 ring-sky-200';

            return (
              <div
                key={step.index}
                className={`rounded-lg border p-3 transition-colors ${cardClass}`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-bold">
                    {step.index}. {step.label}
                  </span>
                  {isApproved && <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />}
                  {isRejected && <XCircle className="h-4 w-4 text-rose-600 shrink-0" />}
                  {isCurrent && <Clock className="h-4 w-4 text-sky-600 shrink-0" />}
                </div>

                <div className="mt-1.5 text-[11px] leading-snug">
                  {lastDecision ? (
                    <>
                      <div className="font-medium truncate">{lastDecision.reviewer_name}</div>
                      <div className="opacity-75 tabular-nums">
                        {formatDuration(lastDecision.duration_seconds)}
                      </div>
                    </>
                  ) : isCurrent ? (
                    <div className="font-medium text-sky-700 tabular-nums">
                      Waiting · {formatDuration(selectedVersion.waiting_seconds)}
                    </div>
                  ) : (
                    <div className="text-slate-400">Pending</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Feedback Alerts */}
      {actionError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{actionError}</span>
        </div>
      )}
      {actionSuccess && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{actionSuccess}</span>
        </div>
      )}

      {/* Split-View Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Column: Interactive Artwork Viewer */}
        <div className="lg:col-span-6 space-y-3">
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5">
              <div className="flex items-center gap-1">
                {['FULL', 'FRONT', 'BACK'].map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setZoomMode(mode)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                      zoomMode === mode
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {mode === 'FULL'
                      ? 'Full Pack'
                      : mode === 'FRONT'
                        ? 'Front Panel'
                        : 'Back Panel'}
                  </button>
                ))}
              </div>
              <a
                href={imageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Open Full Size
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>

            <div className="bg-slate-100 p-4 flex items-center justify-center min-h-[380px]">
              <div className="w-full overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs">
                {zoomMode === 'FULL' ? (
                  <img
                    src={imageUrl}
                    alt={`${artwork.artwork_code} v${selectedVersion.version_number}`}
                    className="block w-full h-auto object-contain"
                  />
                ) : (
                  <div className="relative w-full overflow-hidden aspect-[4/5] bg-white">
                    <img
                      src={imageUrl}
                      alt={`${artwork.artwork_code} ${zoomMode} panel`}
                      className="absolute top-0 h-full w-[200%] max-w-none object-contain"
                      style={{
                        left: zoomMode === 'FRONT' ? '0%' : '-100%',
                      }}
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-[11px] text-slate-600">
              <span>
                Uploaded by <strong className="text-slate-800">{selectedVersion.uploaded_by_name}</strong>
              </span>
              <span className="tabular-nums">{formatTimestamp(selectedVersion.created_at)}</span>
              <span className="font-mono text-slate-500" title={selectedVersion.file_sha256}>
                SHA-256: {truncateHash(selectedVersion.file_sha256, 8, 6)}
              </span>
            </div>
          </div>
        </div>

        {/* Right Column: Action Card + Compliance Check + History */}
        <div className="lg:col-span-6 space-y-4">
          {/* Human-in-the-Loop Action Card */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">Reviewer Decision</h2>
              <span className="text-[11px] text-slate-500 flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-slate-400" />
                Human sign-off required
              </span>
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Automated checks assist reviewers and never mark an artwork Ready to Print without
              all 5 human approvals.
            </p>

            {selectedVersion.workflow_status === 'READY_TO_PRINT' && (
              <div className="flex items-center gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm font-semibold text-emerald-800">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                <span>Ready to Print — All 5 Approvals Complete</span>
              </div>
            )}

            {selectedVersion.workflow_status === 'CHANGES_REQUESTED' && (
              <div className="space-y-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-rose-800">
                  <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
                  <span>Changes Requested</span>
                </div>
                {latestRejection && (
                  <p className="text-xs text-rose-900 leading-relaxed">
                    <strong>{latestRejection.reviewer_name}</strong> ({getRoleLabel(latestRejection.role)}):{' '}
                    “{latestRejection.comment}”
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => setUploadOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload Revised Version (v{nextVersionNumber})
                </button>
              </div>
            )}

            {selectedVersion.workflow_status === 'IN_REVIEW' &&
              selectedVersion.can_current_user_approve && (
                <div className="space-y-3 pt-1">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Approval Note (optional)
                    </label>
                    <input
                      type="text"
                      value={approveNote}
                      onChange={(e) => setApproveNote(e.target.value)}
                      placeholder="Optional comment for the audit log…"
                      className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleApprove}
                      disabled={acting}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Approve Step {selectedVersion.current_step_index} (
                      {getRoleLabel(selectedVersion.waiting_on_role)})
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowRejectBox((prev) => !prev)}
                      disabled={acting}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-300 bg-white px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                    >
                      <XCircle className="h-4 w-4" />
                      Reject &amp; Return to Design
                    </button>
                  </div>

                  {showRejectBox && (
                    <div className="space-y-2 rounded-lg border border-rose-200 bg-rose-50/70 p-3">
                      <label className="block text-xs font-semibold text-rose-900">
                        Rejection Reason (required)
                      </label>
                      <textarea
                        rows={2}
                        value={rejectComment}
                        onChange={(e) => setRejectComment(e.target.value)}
                        placeholder="Describe exactly what needs to be fixed…"
                        className="block w-full rounded-lg border border-rose-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-rose-500 focus:outline-none"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowRejectBox(false)}
                          className="rounded-md px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-white"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={handleReject}
                          disabled={acting || !rejectComment.trim()}
                          className="rounded-md bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Confirm Rejection
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

            {selectedVersion.workflow_status === 'IN_REVIEW' &&
              !selectedVersion.can_current_user_approve && (
                <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <span>
                    {selectedVersion.block_reason ||
                      `Waiting on ${getRoleLabel(selectedVersion.waiting_on_role)}`}
                  </span>
                </div>
              )}

            {selectedVersion.workflow_status === 'SUPERSEDED' && (
              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                <Info className="h-4 w-4 shrink-0 text-slate-400" />
                <span>This version was superseded by a newer version.</span>
              </div>
            )}
          </div>

          {/* Automated Compliance Check Card */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900">Automated Compliance Check</h2>
                <CheckStatusPill
                  status={selectedVersion.check_status}
                  findingsCount={findings.length}
                />
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleRecheck}
                  disabled={rechecking}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${rechecking ? 'animate-spin' : ''}`} />
                  {rechecking ? 'Checking…' : 'Re-run Check'}
                </button>
                <button
                  type="button"
                  onClick={handleExportVersionCsv}
                  disabled={exportingCsv}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Report CSV
                </button>
              </div>
            </div>

            {selectedVersion.check_status === 'FAILED' && (
              <div className="flex flex-col gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-800 sm:flex-row sm:items-center sm:justify-between">
                <span>
                  {latestCheckRun?.error_message ||
                    'Compliance check failed to complete. Please retry.'}
                </span>
                <button
                  type="button"
                  onClick={handleRecheck}
                  disabled={rechecking}
                  className="shrink-0 rounded-md bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                >
                  Retry Check
                </button>
              </div>
            )}

            {selectedVersion.check_status === 'PASS' && findings.length === 0 && (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs font-medium text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>No automated compliance issues detected against rules 1.1–3.3.</span>
              </div>
            )}

            {findings.length > 0 && (
              <div className="space-y-2">
                {findings.map((f) => (
                  <div
                    key={f.id}
                    className="rounded-lg border border-amber-200 bg-amber-50/50 p-3 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        Rule {f.rule_id}
                      </span>
                      <span className="inline-flex rounded border border-amber-300 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-900">
                        {f.error_type}
                      </span>
                      <span className="inline-flex rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        {f.panel}
                      </span>
                      {f.location_hint && (
                        <span className="text-[11px] text-slate-500">· {f.location_hint}</span>
                      )}
                    </div>
                    <p className="text-xs leading-relaxed text-slate-800">{f.detail}</p>
                  </div>
                ))}
              </div>
            )}

            {/* Collapsible Telemetry Accordion */}
            {latestCheckRun && (
              <div className="border-t border-slate-100 pt-2">
                <button
                  type="button"
                  onClick={() => setTelemetryOpen((prev) => !prev)}
                  className="flex w-full items-center justify-between text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  <span>Inspection Evidence &amp; Telemetry</span>
                  {telemetryOpen ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </button>
                {telemetryOpen && (
                  <div className="mt-2 grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-3">
                    <div>
                      <div className="text-[10px] uppercase text-slate-400">Provider</div>
                      <div className="font-mono font-semibold text-slate-800">
                        {latestCheckRun.provider_used || '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-slate-400">Duration</div>
                      <div className="font-mono font-semibold text-slate-800 tabular-nums">
                        {latestCheckRun.duration_ms != null
                          ? `${latestCheckRun.duration_ms} ms`
                          : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-slate-400">Est. Cost</div>
                      <div className="font-mono font-semibold text-slate-800 tabular-nums">
                        {latestCheckRun.cost_usd_estimate != null
                          ? `$${Number(latestCheckRun.cost_usd_estimate).toFixed(5)}`
                          : '—'}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Version Decision History Card */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-slate-500" />
              <h2 className="text-sm font-bold text-slate-900">
                Version Decision History (v{selectedVersion.version_number})
              </h2>
            </div>

            {decisions.length === 0 ? (
              <p className="text-xs text-slate-500">
                No approval or rejection decisions recorded for this version yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {decisions.map((d) => (
                  <div key={d.id} className="py-2.5 first:pt-0 last:pb-0 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-900">
                          Step {d.step_order}
                        </span>
                        <RolePill role={d.role} />
                        <span className="text-xs font-medium text-slate-700">
                          {d.reviewer_name}
                        </span>
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            d.decision === 'APPROVED'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}
                        >
                          {d.decision}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {formatDuration(d.duration_seconds)} · {formatTimestamp(d.decided_at)}
                      </span>
                    </div>
                    {d.comment && (
                      <p className="text-xs text-slate-600 pl-0.5">“{d.comment}”</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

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
    </div>
  );
}
