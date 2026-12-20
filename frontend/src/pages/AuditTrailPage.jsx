import { Fragment, useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  RefreshCw,
  ScrollText,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { formatTimestamp } from '../lib/format';
import { canVerifyAudit } from '../lib/permissions';
import { RolePill } from '../components/StatusPill';
import { CopyableHash } from '../components/ui/CopyableHash';
import { EmptyState } from '../components/ui/EmptyState';
import { SelectMenu } from '../components/ui/SelectMenu';
import { Skeleton, SkeletonTableRows } from '../components/ui/Skeleton';
import { useToast } from '../components/ui/ToastProvider';

const ENTITY_TYPE_OPTIONS = [
  { value: '', label: 'All Entity Types' },
  { value: 'user', label: 'Users' },
  { value: 'artwork', label: 'Artworks' },
  { value: 'artwork_version', label: 'Artwork Versions' },
  { value: 'check_run', label: 'Compliance Checks' },
];

export function AuditTrailPage() {
  const { user } = useAuth();
  const toast = useToast();
  const allowVerify = canVerifyAudit(user?.role);

  const [verification, setVerification] = useState(null);
  const [verifying, setVerifying] = useState(true);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [entityType, setEntityType] = useState('');
  const [entityId, setEntityId] = useState('');
  const [expandedId, setExpandedId] = useState(null);

  const runVerify = useCallback(
    async ({ notify = false } = {}) => {
      if (!allowVerify) {
        setVerifying(false);
        return;
      }
      setVerifying(true);
      try {
        const result = await api.verifyAudit();
        setVerification(result);
        if (notify) {
          if (result?.valid) {
            toast.success(
              `Hash chain verified — ${result.checked_count} entries intact.`,
            );
          } else {
            toast.error(
              `Integrity breach detected at entry #${result?.broken_at_id ?? '?'}.`,
            );
          }
        }
      } catch (err) {
        const message = err?.message || 'Failed to verify hash chain.';
        setError(message);
        if (notify) toast.error(message);
      } finally {
        setVerifying(false);
      }
    },
    [allowVerify, toast],
  );

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const rows = await api.listAuditLogs({
        entity_type: entityType.trim() || undefined,
        entity_id: entityId.trim() || undefined,
        limit: 100,
        order: 'desc',
      });
      setLogs(rows || []);
    } catch (err) {
      setError(err?.message || 'Failed to load audit log entries.');
    } finally {
      setLoading(false);
    }
  }, [entityType, entityId]);

  useEffect(() => {
    runVerify({ notify: false });
  }, [runVerify]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink">Audit Trail</h1>
          <p className="mt-0.5 text-sm text-ink-secondary">
            Append-only SHA-256 hash-chained ledger for uploads, checks, and approvals.
          </p>
        </div>

        {allowVerify && (
          <button
            type="button"
            onClick={() => runVerify({ notify: true })}
            disabled={verifying}
            className="inline-flex min-h-[40px] w-full shrink-0 items-center justify-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-sm font-semibold text-accent-fg shadow-card transition-colors hover:bg-accent-hover disabled:opacity-60 sm:min-h-0 sm:w-auto"
          >
            <ShieldCheck className={`h-4 w-4 ${verifying ? 'animate-pulse' : ''}`} />
            {verifying ? 'Verifying…' : 'Verify Chain'}
          </button>
        )}
      </div>

      {/* Hash-Chain Integrity Verification Card */}
      {verifying && !verification ? (
        <div className="surface-card flex items-center gap-3 p-4">
          <Skeleton className="h-10 w-10 rounded-lg" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-56" />
            <Skeleton className="h-3 w-72" />
          </div>
        </div>
      ) : verification ? (
        <section
          aria-label="Hash chain verification status"
          className={`rounded-xl border p-4 sm:p-5 ${
            verification.valid
              ? 'border-emerald-200 bg-emerald-50/80 text-emerald-950 dark:border-emerald-800/70 dark:bg-emerald-950/35 dark:text-emerald-100'
              : 'border-rose-200 bg-rose-50/85 text-rose-950 dark:border-rose-800/70 dark:bg-rose-950/35 dark:text-rose-100'
          }`}
        >
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-3">
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                  verification.valid
                    ? 'border-emerald-300 bg-emerald-100/80 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300'
                    : 'border-rose-300 bg-rose-100/80 text-rose-700 dark:border-rose-700 dark:bg-rose-900/60 dark:text-rose-300'
                }`}
              >
                {verification.valid ? (
                  <ShieldCheck className="h-5 w-5" />
                ) : (
                  <AlertTriangle className="h-5 w-5" />
                )}
              </div>

              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">
                    {verification.valid
                      ? 'Integrity Verified — Chain Intact'
                      : `Tampering Detected at ID #${verification.broken_at_id ?? '?'}`}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wide tabular-nums ${
                      verification.valid
                        ? 'border-emerald-300 bg-white/70 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-900/70 dark:text-emerald-200'
                        : 'border-rose-300 bg-white/70 text-rose-800 dark:border-rose-700 dark:bg-rose-900/70 dark:text-rose-200'
                    }`}
                  >
                    {verification.valid ? 'PASS' : 'TAMPERED'} ·{' '}
                    {verification.checked_count} events
                  </span>
                </div>
                <p className="mt-1 text-xs opacity-85">
                  {verification.valid
                    ? 'Every record links cryptographically to its predecessor from genesis to head.'
                    : verification.reason || 'Hash mismatch detected in audit ledger.'}
                </p>
              </div>
            </div>

            {verification.head_hash && (
              <div className="flex min-w-0 max-w-full flex-col gap-0.5 rounded-lg border border-black/10 bg-surface/80 px-3 py-2 text-ink dark:border-white/10 lg:max-w-md">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                  Head SHA-256
                </span>
                <CopyableHash
                  value={verification.head_hash}
                  label="Head SHA-256"
                  start={12}
                  end={10}
                  className="text-[11px] font-medium text-ink tabular-nums"
                />
              </div>
            )}
          </div>
        </section>
      ) : null}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {/* Filters & Ledger */}
      <div className="surface-card">
        <div className="flex flex-col gap-2.5 rounded-t-xl border-b border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <SelectMenu
            value={entityType}
            onChange={setEntityType}
            options={ENTITY_TYPE_OPTIONS}
            ariaLabel="Filter by entity type"
            className="w-full sm:w-48 sm:shrink-0"
          />

          <div className="flex min-w-0 flex-1 items-center gap-2 sm:justify-end">
            <input
              type="text"
              value={entityId}
              onChange={(e) => setEntityId(e.target.value)}
              placeholder="Filter by entity_id…"
              aria-label="Filter by entity ID"
              className="min-h-[40px] min-w-0 flex-1 rounded-lg border border-line bg-surface-muted/60 px-3 py-1.5 font-mono text-xs text-ink placeholder:font-sans placeholder:text-ink-muted transition-colors focus:border-ink focus:bg-surface focus:outline-none sm:min-h-0 sm:max-w-xs"
            />

            <button
              type="button"
              onClick={loadLogs}
              disabled={loading}
              aria-label="Refresh audit logs"
              title="Refresh audit logs"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-line bg-surface text-xs font-medium text-ink-secondary transition-colors hover:border-line-strong hover:bg-surface-muted hover:text-ink disabled:opacity-50 sm:h-auto sm:w-auto sm:px-3 sm:py-1.5"
            >
              <RefreshCw className={`h-4 w-4 sm:h-3.5 sm:w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </div>

        {loading ? (
          <>
            <div className="hidden lg:block">
              <table className="min-w-full divide-y divide-line">
                <tbody>
                  <SkeletonTableRows rows={6} columns={6} />
                </tbody>
              </table>
            </div>
            <div className="divide-y divide-line lg:hidden">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div key={idx} className="space-y-2 p-4">
                  <Skeleton className="h-4 w-36" />
                  <Skeleton className="h-3.5 w-52" />
                </div>
              ))}
            </div>
          </>
        ) : logs.length === 0 ? (
          <EmptyState
            icon={ScrollText}
            title="No audit events match your filters"
            description="Try clearing the entity type or entity ID filter to inspect the full ledger."
          />
        ) : (
          <>
            {/* Desktop Table (lg+) */}
            <div className="hidden overflow-x-auto rounded-b-xl lg:block">
              <table className="min-w-full divide-y divide-line text-xs">
                <thead className="bg-surface-muted/50 text-left text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <tr>
                    <th className="w-8 px-3 py-3" />
                    <th className="px-3 py-3">ID</th>
                    <th className="px-3 py-3">Timestamp</th>
                    <th className="px-3 py-3">Event Type</th>
                    <th className="px-3 py-3">Entity</th>
                    <th className="px-3 py-3">Actor</th>
                    <th className="px-3 py-3">Hash Chain (prev → entry)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line bg-surface">
                  {logs.map((entry) => {
                    const isExpanded = expandedId === entry.id;
                    return (
                      <Fragment key={entry.id}>
                        <tr
                          onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                          className="cursor-pointer transition-colors hover:bg-surface-muted/55"
                        >
                          <td className="px-3 py-3 text-ink-muted">
                            {isExpanded ? (
                              <ChevronDown className="h-4 w-4" />
                            ) : (
                              <ChevronRight className="h-4 w-4" />
                            )}
                          </td>
                          <td className="px-3 py-3 font-mono font-semibold text-ink tabular-nums">
                            #{entry.id}
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap text-ink-secondary tabular-nums">
                            {formatTimestamp(entry.created_at)}
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <span className="inline-flex rounded-md border border-line bg-surface-muted px-2 py-0.5 font-mono text-[11px] font-semibold text-ink">
                              {entry.event_type}
                            </span>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <span className="text-ink-secondary">{entry.entity_type}</span>
                              <CopyableHash
                                value={entry.entity_id}
                                label="Entity ID"
                                start={6}
                                end={4}
                                className="text-[11px] text-ink-muted"
                              />
                            </div>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            {entry.actor_role ? (
                              <RolePill role={entry.actor_role} showDot />
                            ) : (
                              <span className="text-ink-muted">—</span>
                            )}
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <div className="inline-flex items-center gap-1 text-ink-muted">
                              <CopyableHash
                                value={entry.prev_hash}
                                label="Previous hash"
                                start={6}
                                end={4}
                                className="text-[11px] text-ink-muted"
                              />
                              <span>→</span>
                              <CopyableHash
                                value={entry.entry_hash}
                                label="Entry hash"
                                start={6}
                                end={4}
                                className="text-[11px] font-medium text-ink"
                              />
                            </div>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="bg-surface-muted/40">
                            <td colSpan={7} className="px-6 py-4">
                              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                                Event Payload (JSON)
                              </div>
                              <pre className="overflow-x-auto rounded-lg border border-line bg-surface p-3.5 font-mono text-[11px] leading-relaxed text-ink">
                                {JSON.stringify(entry.payload_json, null, 2)}
                              </pre>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile & Tablet Stacked Cards (< lg) */}
            <div className="divide-y divide-line overflow-hidden rounded-b-xl lg:hidden">
              {logs.map((entry) => {
                const isExpanded = expandedId === entry.id;
                return (
                  <div key={entry.id} className="space-y-2.5 bg-surface p-4 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-bold text-ink tabular-nums">
                          #{entry.id}
                        </span>
                        <span className="inline-flex rounded-md border border-line bg-surface-muted px-2 py-0.5 font-mono text-[10px] font-semibold text-ink">
                          {entry.event_type}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                        className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-md border border-line px-2.5 py-1 text-[11px] font-medium text-ink-secondary hover:bg-surface-muted"
                      >
                        {isExpanded ? 'Hide JSON' : 'JSON'}
                        {isExpanded ? (
                          <ChevronDown className="h-3 w-3" />
                        ) : (
                          <ChevronRight className="h-3 w-3" />
                        )}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {entry.actor_role ? (
                        <RolePill role={entry.actor_role} showDot />
                      ) : (
                        <span className="text-ink-muted">—</span>
                      )}
                      <span className="text-[11px] text-ink-muted tabular-nums">
                        {formatTimestamp(entry.created_at)}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-1.5 border-t border-line pt-2 text-[11px] text-ink-secondary">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="w-14 shrink-0 font-medium text-ink-muted">Entity</span>
                        <span className="inline-flex min-w-0 flex-wrap items-center gap-1">
                          <span className="text-ink-secondary">{entry.entity_type}</span>
                          <CopyableHash
                            value={entry.entity_id}
                            label="Entity ID"
                            start={6}
                            end={4}
                            className="text-[11px] text-ink-muted"
                          />
                        </span>
                      </div>
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="w-14 shrink-0 font-medium text-ink-muted">SHA-256</span>
                        <CopyableHash
                          value={entry.entry_hash}
                          label="Entry hash"
                          start={8}
                          end={6}
                          className="text-[11px] text-ink"
                        />
                      </div>
                    </div>

                    {isExpanded && (
                      <pre className="overflow-x-auto rounded-lg border border-line bg-surface-muted/60 p-3 font-mono text-[11px] leading-relaxed text-ink">
                        {JSON.stringify(entry.payload_json, null, 2)}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
