import { getRoleBadgeClass, getRoleLabel, formatCheckStatus, formatWorkflowStatus } from '../lib/format';

export function RolePill({ role, className = '' }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${getRoleBadgeClass(role)} ${className}`}
    >
      {getRoleLabel(role)}
    </span>
  );
}

export function WorkflowStatusPill({ status }) {
  const meta = formatWorkflowStatus(status);
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${meta.className}`}
    >
      {meta.label}
    </span>
  );
}

export function CheckStatusPill({ status, findingsCount = 0 }) {
  const meta = formatCheckStatus(status, findingsCount);
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${meta.className}`}
    >
      {meta.label}
    </span>
  );
}
