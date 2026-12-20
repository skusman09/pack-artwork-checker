import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { truncateHash } from '../../lib/format';
import { useToast } from './ToastProvider';

export function CopyableHash({
  value,
  label = 'Hash',
  start = 8,
  end = 6,
  full = false,
  className = '',
}) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);

  if (!value) {
    return <span className={`font-mono text-ink-muted ${className}`}>—</span>;
  }

  const display = full ? value : truncateHash(value, start, end);

  async function handleCopy(event) {
    event.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success(`${label} copied to clipboard.`);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error(`Unable to copy ${label.toLowerCase()}.`);
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={`Copy full ${label}: ${value}`}
      className={`group inline-flex max-w-full items-center gap-1 rounded px-1 py-0.5 font-mono text-xs transition-colors hover:bg-surface-muted hover:text-ink ${className}`}
    >
      <span className={full ? 'break-all text-left' : 'truncate'}>{display}</span>
      {copied ? (
        <Check className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
      ) : (
        <Copy className="h-3 w-3 shrink-0 text-ink-muted opacity-70 transition-opacity group-hover:opacity-100" />
      )}
    </button>
  );
}
