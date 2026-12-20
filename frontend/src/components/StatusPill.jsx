import { formatCheckStatus, formatSeverity, formatWorkflowStatus } from '../lib/format';
import { getRoleBadgeClass, getRoleDotClass, getRoleLabel } from '../lib/permissions';

export function RolePill({ role, showDot = false, className = '' }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${getRoleBadgeClass(role)} ${className}`}
    >
      {showDot && (
        <span
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${getRoleDotClass(role)}`}
          aria-hidden="true"
        />
      )}
      {getRoleLabel(role)}
    </span>
  );
}

export function WorkflowStatusPill({ status, className = '' }) {
  const meta = formatWorkflowStatus(status);
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${meta.className} ${className}`}
    >
      {meta.label}
    </span>
  );
}

export function CheckStatusPill({ status, findingsCount = 0, className = '' }) {
  const meta = formatCheckStatus(status, findingsCount);
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap tabular-nums ${meta.className} ${className}`}
    >
      {meta.label}
    </span>
  );
}

export function SeverityPill({ severity, className = '' }) {
  const meta = formatSeverity(severity);
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap ${meta.className} ${className}`}
    >
      {meta.label}
    </span>
  );
}
