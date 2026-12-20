export {
  ROLE_META,
  WORKFLOW_STEPS,
  getRoleBadgeClass,
  getRoleLabel,
} from './permissions';

export function formatWorkflowStatus(status) {
  switch (status) {
    case 'IN_REVIEW':
      return {
        label: 'In Review',
        className:
          'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/70',
      };
    case 'CHANGES_REQUESTED':
      return {
        label: 'Changes Requested',
        className:
          'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70',
      };
    case 'READY_TO_PRINT':
      return {
        label: 'Ready to Print',
        className:
          'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70',
      };
    case 'SUPERSEDED':
      return {
        label: 'Superseded',
        className:
          'bg-stone-100 text-stone-600 border-stone-200 dark:bg-zinc-800/80 dark:text-zinc-400 dark:border-zinc-700',
      };
    default:
      return {
        label: status || 'Unknown',
        className: 'bg-surface-muted text-ink-secondary border-line',
      };
  }
}

export function formatCheckStatus(status, findingsCount = 0) {
  switch (status) {
    case 'PASS':
      return {
        label: 'PASS',
        className:
          'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70',
      };
    case 'ISSUES_FOUND':
      return {
        label:
          findingsCount > 0
            ? `${findingsCount} ${findingsCount === 1 ? 'Issue' : 'Issues'}`
            : 'Issues Found',
        className:
          'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70',
      };
    case 'FAILED':
      return {
        label: 'FAILED',
        className:
          'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70',
      };
    case 'PENDING':
    default:
      return {
        label: 'PENDING',
        className:
          'bg-stone-100 text-stone-600 border-stone-200 dark:bg-zinc-800/80 dark:text-zinc-400 dark:border-zinc-700',
      };
  }
}

export function formatSeverity(severity) {
  switch (severity) {
    case 'ERROR':
      return {
        label: 'Error',
        className:
          'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70',
      };
    case 'WARNING':
      return {
        label: 'Warning',
        className:
          'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70',
      };
    case 'INFO':
    default:
      return {
        label: severity || 'Info',
        className:
          'bg-stone-100 text-stone-700 border-stone-200 dark:bg-zinc-800/80 dark:text-zinc-300 dark:border-zinc-700',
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

export function formatRelativeTime(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  const diffSeconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSeconds < 60) return 'Just now';
  const mins = Math.floor(diffSeconds / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });
}

export function getShortUserName(fullName) {
  if (!fullName) return '';
  return fullName.split('—')[0].trim();
}
