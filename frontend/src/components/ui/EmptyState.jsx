export function EmptyState({
  icon: Icon,
  title,
  description,
  action = null,
  className = '',
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center px-6 py-14 text-center ${className}`}
    >
      {Icon && (
        <div className="mb-3.5 flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface-muted text-ink-muted">
          <Icon className="h-5 w-5" />
        </div>
      )}
      {title && <h3 className="text-sm font-semibold text-ink">{title}</h3>}
      {description && (
        <p className="mt-1 max-w-sm text-xs leading-relaxed text-ink-secondary">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
