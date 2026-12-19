import { Fragment, useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatTimestamp, truncateHash } from '../lib/format';
import { RolePill } from '../components/StatusPill';

export function AuditTrailPage() {
  const [verification, setVerification] = useState(null);
  const [verifying, setVerifying] = useState(true);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [entityType, setEntityType] = useState('');
  const [entityId, setEntityId] = useState('');
  const [expandedId, setExpandedId] = useState(null);

  const runVerify = useCallback(async () => {
    setVerifying(true);
    try {
      const result = await api.verifyAudit();
      setVerification(result);
    } catch (err) {
      setError(err?.message || 'Failed to verify hash chain.');
    } finally {
      setVerifying(false);
    }
  }, []);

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
    runVerify();
  }, [runVerify]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Audit Trail</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Append-only SHA-256 hash-chained event ledger for uploads, checks, and approvals.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={runVerify}
            disabled={verifying}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-slate-800 disabled:opacity-60"
          >
            <ShieldCheck className={`h-4 w-4 ${verifying ? 'animate-pulse' : ''}`} />
            {verifying ? 'Verifying…' : 'Verify Hash Chain'}
          </button>
        </div>
      </div>

      {/* Chain Integrity Banner */}
      {verification && (
        <div
          className={`flex flex-col gap-2 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
            verification.valid
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          <div className="flex items-start gap-3">
            {verification.valid ? (
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            ) : (
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
            )}
            <div>
              <div className="text-sm font-bold">
                {verification.valid
                  ? `Chain Intact · ${verification.checked_count} entries verified`
                  : `Chain Integrity Broken at ID #${verification.broken_at_id ?? '?'}`}
              </div>
              <div className="mt-0.5 text-xs opacity-80">
                {verification.valid
                  ? `Head SHA-256: ${truncateHash(verification.head_hash, 12, 10)}`
                  : verification.reason || 'Hash mismatch detected in audit ledger.'}
              </div>
            </div>
          </div>
          {verification.head_hash && verification.valid && (
            <code className="rounded-md bg-white/70 px-2.5 py-1 font-mono text-[11px] text-emerald-800 border border-emerald-200 break-all">
              {verification.head_hash}
            </code>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Filters & Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={entityType}
              onChange={(e) => setEntityType(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-slate-900 focus:bg-white focus:outline-none"
            >
              <option value="">All Entity Types</option>
              <option value="user">user</option>
              <option value="artwork">artwork</option>
              <option value="artwork_version">artwork_version</option>
              <option value="check_run">check_run</option>
            </select>
            <input
              type="text"
              value={entityId}
              onChange={(e) => setEntityId(e.target.value)}
              placeholder="Filter by entity_id…"
              className="w-56 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-mono text-slate-800 placeholder:font-sans placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={loadLogs}
            disabled={loading}
            className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:self-auto"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500">
            Loading audit ledger…
          </div>
        ) : logs.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500">
            No audit events found for the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="w-8 px-3 py-3" />
                  <th className="px-3 py-3">ID</th>
                  <th className="px-3 py-3">Timestamp</th>
                  <th className="px-3 py-3">Event Type</th>
                  <th className="px-3 py-3">Entity</th>
                  <th className="px-3 py-3">Actor Role</th>
                  <th className="px-3 py-3">Hash Chain (prev → entry)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {logs.map((entry) => {
                  const isExpanded = expandedId === entry.id;
                  return (
                    <Fragment key={entry.id}>
                      <tr
                        onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                        className="cursor-pointer transition-colors hover:bg-slate-50"
                      >
                        <td className="px-3 py-3 text-slate-400">
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </td>
                        <td className="px-3 py-3 font-mono font-semibold text-slate-700 tabular-nums">
                          #{entry.id}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap text-slate-600 tabular-nums">
                          {formatTimestamp(entry.created_at)}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <span className="inline-flex rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-800">
                            {entry.event_type}
                          </span>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <span className="text-slate-600">{entry.entity_type}</span>
                          <span className="ml-1.5 font-mono text-[11px] text-slate-400">
                            {truncateHash(entry.entity_id, 6, 4)}
                          </span>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          {entry.actor_role ? <RolePill role={entry.actor_role} /> : '—'}
                        </td>
                        <td className="px-3 py-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                          {truncateHash(entry.prev_hash, 6, 4)} →{' '}
                          <span className="text-slate-800 font-medium">
                            {truncateHash(entry.entry_hash, 6, 4)}
                          </span>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={7} className="px-6 py-3">
                            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                              Event Payload (JSON)
                            </div>
                            <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-white p-3 font-mono text-[11px] text-slate-800">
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
        )}
      </div>
    </div>
  );
}
