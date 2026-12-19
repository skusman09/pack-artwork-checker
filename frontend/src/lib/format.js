export const WORKFLOW_STEPS = [
  { index: 1, role: 'DESIGN_LEAD', label: 'Design Lead' },
  { index: 2, role: 'BRAND_MANAGER', label: 'Brand Manager' },
  { index: 3, role: 'REGULATORY', label: 'Regulatory' },
  { index: 4, role: 'QUALITY', label: 'Quality' },
  { index: 5, role: 'PRINT_VENDOR', label: 'Print Vendor' },
];

export const ROLE_META = {
  DESIGN_LEAD: {
    label: 'Design Lead',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
  },
  BRAND_MANAGER: {
    label: 'Brand Manager',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  REGULATORY: {
    label: 'Regulatory',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  QUALITY: {
    label: 'Quality',
    badgeClass: 'bg-teal-50 text-teal-700 border-teal-200',
  },
  PRINT_VENDOR: {
    label: 'Print Vendor',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  ADMIN: {
    label: 'Admin',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
  },
};

export function getRoleLabel(role) {
  return ROLE_META[role]?.label || role || '—';
}

export function getRoleBadgeClass(role) {
  return ROLE_META[role]?.badgeClass || 'bg-slate-100 text-slate-700 border-slate-200';
}

export function formatWorkflowStatus(status) {
  switch (status) {
    case 'IN_REVIEW':
      return {
        label: 'In Review',
        className: 'bg-sky-50 text-sky-700 border-sky-200',
      };
    case 'CHANGES_REQUESTED':
      return {
        label: 'Changes Requested',
        className: 'bg-rose-50 text-rose-700 border-rose-200',
      };
    case 'READY_TO_PRINT':
      return {
        label: 'Ready to Print',
        className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    case 'SUPERSEDED':
      return {
        label: 'Superseded',
        className: 'bg-slate-100 text-slate-600 border-slate-200',
      };
    default:
      return {
        label: status || 'Unknown',
        className: 'bg-slate-100 text-slate-700 border-slate-200',
      };
  }
}

export function formatCheckStatus(status, findingsCount = 0) {
  switch (status) {
    case 'PASS':
      return {
        label: 'PASS',
        className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    case 'ISSUES_FOUND':
      return {
        label: findingsCount > 0 ? `${findingsCount} ${findingsCount === 1 ? 'Issue' : 'Issues'}` : 'Issues Found',
        className: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    case 'FAILED':
      return {
        label: 'FAILED',
        className: 'bg-rose-50 text-rose-700 border-rose-200',
      };
    case 'PENDING':
    default:
      return {
        label: 'PENDING',
        className: 'bg-slate-100 text-slate-600 border-slate-200',
      };
  }
}

export function formatDuration(seconds) {
  if (seconds === null || seconds === undefined || Number.isNaN(Number(seconds))) {
    return '—';
  }
  const s = Math.max(0, Math.floor(Number(seconds)));
  if (s < 60) return `${s}s`;
  const mins = Math.floor(s / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hrs < 24) return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`;
  const days = Math.floor(hrs / 24);
  const remHrs = hrs % 24;
  return remHrs > 0 ? `${days}d ${remHrs}h` : `${days}d`;
}

export function formatTimestamp(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function truncateHash(hash, start = 8, end = 6) {
  if (!hash) return '—';
  if (hash.length <= start + end + 3) return hash;
  return `${hash.slice(0, start)}…${hash.slice(-end)}`;
}

export function formatCurrency(value) {
  if (value === null || value === undefined || value === '') return '—';
  const num = Number(value);
  if (Number.isNaN(num)) return String(value);
  return `₹${num % 1 === 0 ? num.toFixed(0) : num.toFixed(2)}`;
}
