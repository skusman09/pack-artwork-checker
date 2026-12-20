import { Link } from 'react-router-dom';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getAllowedRoleLabels, getDefaultHomePath } from '../lib/permissions';
import { RolePill } from './StatusPill';

export function AccessDeniedState({
  resourceLabel = 'this section',
  allowedRoles = [],
  message,
}) {
  const { user } = useAuth();
  const allowedLabels = getAllowedRoleLabels(allowedRoles);

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-lg items-center justify-center py-10">
      <div className="surface-card w-full p-6 text-center sm:p-8">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/60 dark:text-rose-300">
          <ShieldAlert className="h-6 w-6" />
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold tracking-wide text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/60 dark:text-rose-300">
          403 · ACCESS RESTRICTED
        </div>

        <h1 className="mt-3 text-lg font-semibold tracking-tight text-ink">
          You don&apos;t have access to {resourceLabel}
        </h1>

        <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
          {message ||
            "Your current role doesn't have permission to view this page. Switch to an authorized account or contact your workspace administrator if you need access."}
        </p>

        <div className="mt-5 space-y-2.5 rounded-lg border border-line bg-surface-muted/70 p-4 text-left text-xs">
          <div className="flex items-center justify-between gap-3">
            <span className="font-medium text-ink-secondary">Signed in as</span>
            {user?.role ? <RolePill role={user.role} /> : <span className="text-ink-muted">—</span>}
          </div>
          {allowedLabels.length > 0 && (
            <div className="flex items-start justify-between gap-3 border-t border-line pt-2.5">
              <span className="font-medium text-ink-secondary">Allowed roles</span>
              <span className="text-right font-medium text-ink">
                {allowedLabels.join(', ')}
              </span>
            </div>
          )}
        </div>

        <div className="mt-6 flex items-center justify-center">
          <Link
            to={getDefaultHomePath()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg transition-colors hover:bg-accent-hover"
          >
            <ArrowLeft className="h-4 w-4" />
            Return to Workspace
          </Link>
        </div>
      </div>
    </div>
  );
}
