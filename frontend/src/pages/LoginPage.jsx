import { useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, Loader2, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  DEMO_ACCOUNTS,
  DEMO_LOGIN_ENABLED,
  DEMO_LOGIN_PASSWORD,
} from '../lib/demoAccounts';
import { ROLE_META, WORKFLOW_STEPS } from '../lib/permissions';
import { RolePill } from '../components/StatusPill';
import { ThemeToggle } from '../components/ui/ThemeToggle';

export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const passwordInputRef = useRef(null);
  const from = location.state?.from?.pathname || '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [hint, setHint] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [activeDemoEmail, setActiveDemoEmail] = useState(null);

  if (user) {
    return <Navigate to={from} replace />;
  }

  async function executeLogin(targetEmail, targetPassword, demoEmail = null) {
    setError('');
    setHint('');
    setSubmitting(true);
    setActiveDemoEmail(demoEmail);
    try {
      await login(targetEmail.trim(), targetPassword);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err?.message || 'Unable to sign in. Please verify your email and password.');
    } finally {
      setSubmitting(false);
      setActiveDemoEmail(null);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    executeLogin(email, password, null);
  }

  function handleDemoSelect(account) {
    if (submitting) return;
    setError('');
    setEmail(account.email);

    if (!DEMO_LOGIN_PASSWORD) {
      setHint('Email filled. Enter the demo password to sign in.');
      passwordInputRef.current?.focus();
      return;
    }

    setPassword(DEMO_LOGIN_PASSWORD);
    executeLogin(account.email, DEMO_LOGIN_PASSWORD, account.email);
  }

  return (
    <div className="relative min-h-screen bg-canvas text-ink lg:grid lg:grid-cols-12">
      <div className="absolute right-4 top-4 z-10 sm:right-6 sm:top-6">
        <ThemeToggle showLabel />
      </div>

      {/* Left editorial compliance panel (desktop lg+) */}
      <aside className="hidden border-r border-line bg-surface-muted/45 lg:col-span-6 lg:flex lg:flex-col lg:justify-between lg:p-12 xl:col-span-7 xl:p-16">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-accent-fg shadow-card">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-semibold tracking-tight text-ink">PackGuard</div>
            <div className="text-xs text-ink-muted">Pack Artwork Compliance</div>
          </div>
        </div>

        <div className="my-12 max-w-xl space-y-8">
          <div className="space-y-3">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
              Indian Packaging &amp; Labelling Governance
            </p>
            <h1 className="text-3xl font-semibold tracking-tight text-ink xl:text-4xl">
              Clear sign-off before anything goes to print.
            </h1>
            <p className="text-sm leading-relaxed text-ink-secondary">
              Automated OCR and rule checks assist reviewers against statutory pack declarations
              and master SKUs. Human approvals advance every version sequentially with an
              append-only SHA-256 audit ledger.
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              5-Step Sequential Approval Flow
            </div>
            <ol className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-card">
              {WORKFLOW_STEPS.map((step) => {
                const meta = ROLE_META[step.role];
                return (
                  <li
                    key={step.index}
                    className="flex items-center justify-between gap-4 px-4 py-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line bg-surface-muted font-mono text-[11px] font-semibold text-ink tabular-nums">
                        {step.index}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-ink">{step.label}</div>
                        <div className="truncate text-[11px] text-ink-muted">
                          {meta?.description}
                        </div>
                      </div>
                    </div>
                    <RolePill role={step.role} showDot className="shrink-0" />
                  </li>
                );
              })}
            </ol>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-line pt-5 text-xs text-ink-muted">
          <span>Tamper-evident audit chain · Role-isolated permissions</span>
          <span className="font-mono">Rules 1.1–3.3</span>
        </div>
      </aside>

      {/* Right sign-in panel */}
      <main className="flex min-h-screen flex-col items-center justify-center px-4 py-14 sm:px-6 lg:col-span-6 lg:px-10 xl:col-span-5">
        <div className="w-full max-w-md">
          {/* Mobile brand header */}
          <div className="mb-8 flex flex-col items-center text-center lg:hidden">
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-accent text-accent-fg shadow-card">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink">PackGuard</h1>
            <p className="mt-1.5 text-sm text-ink-secondary">
              Pack Artwork Compliance &amp; Version Approval
            </p>
          </div>

          <div className="surface-card p-6 sm:p-8">
            <div className="mb-6 hidden lg:block">
              <h2 className="text-lg font-semibold tracking-tight text-ink">
                Sign in to workspace
              </h2>
              <p className="mt-1 text-xs text-ink-secondary">
                Use your reviewer credentials to access your approval queue.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                  <span>{error}</span>
                </div>
              )}

              {hint && !error && (
                <div
                  role="status"
                  className="rounded-lg border border-line bg-surface-muted/70 px-3.5 py-2 text-xs text-ink-secondary"
                >
                  {hint}
                </div>
              )}

              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-semibold uppercase tracking-wide text-ink-secondary"
                >
                  Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  disabled={submitting}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="reviewer@company.com"
                  className="mt-1.5 block w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted transition-colors focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10 disabled:opacity-60"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold uppercase tracking-wide text-ink-secondary"
                >
                  Password
                </label>
                <input
                  ref={passwordInputRef}
                  id="login-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  disabled={submitting}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="mt-1.5 block w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted transition-colors focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10 disabled:opacity-60"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-accent-fg shadow-card transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting && !activeDemoEmail ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Lock className="h-4 w-4" />
                )}
                {submitting && !activeDemoEmail ? 'Signing in…' : 'Sign In'}
              </button>
            </form>

            {DEMO_LOGIN_ENABLED && (
              <div className="mt-6 border-t border-line pt-4">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                    Demo Reviewer Accounts
                  </span>
                  <span className="text-[10px] text-ink-muted">
                    {DEMO_LOGIN_PASSWORD ? 'Click to sign in' : 'Click to fill email'}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {DEMO_ACCOUNTS.map((account) => {
                    const isActive = activeDemoEmail === account.email;
                    return (
                      <button
                        key={account.email}
                        type="button"
                        disabled={submitting}
                        onClick={() => handleDemoSelect(account)}
                        title={account.email}
                        className={`group flex items-start justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-colors disabled:cursor-not-allowed ${
                          isActive
                            ? 'border-ink bg-surface-muted'
                            : 'border-line bg-surface hover:border-line-strong hover:bg-surface-muted/70 disabled:opacity-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${account.dotClass}`}
                              aria-hidden="true"
                            />
                            <span className="truncate text-xs font-semibold text-ink">
                              {account.label}
                            </span>
                          </div>
                          <div className="mt-0.5 pl-3 font-mono text-[10px] text-ink-muted">
                            {account.capability}
                          </div>
                        </div>
                        {isActive && (
                          <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-ink-secondary" />
                        )}
                      </button>
                    );
                  })}
                </div>

                <p className="mt-2.5 text-[11px] leading-relaxed text-ink-muted">
                  Includes two Design Lead accounts to test the Step 1 no-self-approval rule.
                </p>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
