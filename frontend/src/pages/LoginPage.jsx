import { useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Check, Loader2, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  DEMO_ACCOUNTS,
  DEMO_LOGIN_ENABLED,
  DEMO_LOGIN_PASSWORD,
} from '../lib/demoAccounts';
import {
  ROLE_META,
  WORKFLOW_STEPS,
  getDefaultHomePath,
  getRoleDotClass,
} from '../lib/permissions';
import { BrandMark } from '../components/ui/BrandMark';
import { ThemeToggle } from '../components/ui/ThemeToggle';

export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const passwordInputRef = useRef(null);
  const signInButtonRef = useRef(null);
  const defaultHome = getDefaultHomePath();
  const requestedPath = location.state?.from?.pathname;
  const from =
    requestedPath && requestedPath !== '/' && requestedPath !== '/login'
      ? requestedPath
      : defaultHome;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [selectedDemoEmail, setSelectedDemoEmail] = useState(null);

  if (user) {
    return <Navigate to={from} replace />;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err?.message || 'Unable to sign in. Please verify your email and password.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleDemoSelect(account) {
    if (submitting) return;
    setError('');
    setEmail(account.email);
    setSelectedDemoEmail(account.email);

    if (!DEMO_LOGIN_PASSWORD) {
      setPassword('');
      passwordInputRef.current?.focus();
      return;
    }

    setPassword(DEMO_LOGIN_PASSWORD);
    signInButtonRef.current?.focus({ preventScroll: true });
  }

  return (
    <div className="min-h-screen overflow-x-clip bg-canvas text-ink lg:grid lg:grid-cols-12">
      {/* Left editorial compliance panel (desktop lg+) */}
      <aside className="hidden border-r border-zinc-300/90 bg-surface-muted/45 lg:col-span-6 lg:flex lg:min-h-screen lg:flex-col lg:justify-between lg:px-10 lg:py-8 xl:col-span-7 xl:px-16 xl:py-10 dark:border-line">
        <div>
          <Link
            to="/"
            className="inline-flex items-center gap-3 rounded-md focus-visible:outline-offset-4"
          >
            <BrandMark size={34} className="shadow-sm dark:shadow-card" />
            <div className="leading-tight">
              <div className="text-sm font-semibold tracking-tight text-ink">PackGuard</div>
              <div className="text-[11px] text-zinc-600 dark:text-ink-muted">
                Pack Artwork Compliance
              </div>
            </div>
          </Link>
        </div>

        <div className="mx-auto my-auto w-full max-w-xl space-y-8 py-8">
          <div className="space-y-3">
            <h1 className="text-balance text-4xl font-semibold leading-tight tracking-tight text-ink">
              Clear sign-off before anything goes to print.
            </h1>
            <p className="text-base leading-relaxed text-zinc-700 dark:text-ink-secondary">
              Automated rule checks assist human reviewers through five sequential gates
              backed by an immutable SHA-256 audit ledger.
            </p>
          </div>

          <div className="space-y-3">
            <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-600 dark:text-ink-muted">
              5-Step Approval Flow
            </div>
            <ol className="surface-card space-y-4 border-zinc-300/90 p-6 shadow-sm dark:border-line dark:shadow-card">
              {WORKFLOW_STEPS.map((step, idx) => {
                const meta = ROLE_META[step.role];
                const isLast = idx === WORKFLOW_STEPS.length - 1;
                return (
                  <li key={step.index} className="relative flex gap-3.5">
                    {!isLast && (
                      <span
                        aria-hidden="true"
                        className="absolute -bottom-4 left-[13px] top-7 w-0.5 bg-zinc-300 dark:bg-line"
                      />
                    )}
                    <span className="relative z-10 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-zinc-400 bg-surface font-mono text-[11px] font-semibold text-zinc-800 tabular-nums dark:border-line-strong dark:text-ink">
                      {step.index}
                    </span>

                    <div className="min-w-0 flex-1 pt-0.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${getRoleDotClass(step.role)}`}
                          aria-hidden="true"
                        />
                        <span className="text-sm font-semibold leading-snug text-ink">
                          {step.label}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs leading-relaxed text-zinc-700 dark:text-ink-muted">
                        {meta?.description}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>

        <div className="text-xs text-zinc-600 dark:text-ink-muted">
          Role-isolated permissions · Rules 1.1–3.3
        </div>
      </aside>

      {/* Right sign-in panel */}
      <main className="flex min-h-screen flex-col px-4 py-4 sm:px-6 sm:py-6 lg:col-span-6 lg:px-8 lg:py-6 xl:col-span-5 xl:px-8">
        {/* Desktop top row (non-overlapping flex bar above centered card) */}
        <div className="hidden lg:mb-4 lg:flex lg:w-full lg:items-center lg:justify-between lg:gap-4">
          <Link
            to="/"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-surface-muted/80 hover:text-ink dark:text-ink-secondary"
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
            <span>Overview</span>
          </Link>
          <ThemeToggle showLabel />
        </div>

        <div className="flex w-full flex-1 flex-col items-center justify-center py-4">
          <div className="w-full max-w-[460px]">
          {/* Mobile / Tablet balanced top header row */}
          <div className="mb-5 flex items-center justify-between gap-2 lg:hidden">
            <Link
              to="/"
              className="flex min-w-0 items-center gap-2.5 rounded-md focus-visible:outline-offset-4"
            >
              <BrandMark size={32} className="shadow-sm dark:shadow-card" />
              <div className="min-w-0 leading-tight">
                <h1 className="truncate text-sm font-semibold tracking-tight text-ink">
                  PackGuard
                </h1>
                <p className="truncate text-[11px] text-zinc-600 dark:text-ink-muted">
                  Artwork Compliance
                </p>
              </div>
            </Link>
            <div className="flex shrink-0 items-center gap-2">
              <Link
                to="/"
                className="inline-flex h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium whitespace-nowrap text-zinc-700 transition-colors hover:bg-surface-muted hover:text-ink dark:text-ink-secondary"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                <span>Overview</span>
              </Link>
              <ThemeToggle className="shrink-0" />
            </div>
          </div>

          <div className="surface-card w-full min-w-0 border-zinc-300/90 p-7 shadow-sm sm:p-8 dark:border-line dark:shadow-card">
            <h2 className="text-2xl font-semibold tracking-tight text-ink">
              Sign in to workspace
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-zinc-700 dark:text-ink-secondary">
              Use your reviewer credentials to access the approval queue.
            </p>

            <form onSubmit={handleSubmit} className="mt-6 w-full min-w-0 space-y-4">
              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                  <span>{error}</span>
                </div>
              )}

              <div>
                <label
                  htmlFor="login-email"
                  className="block text-[11px] font-semibold uppercase tracking-wide text-zinc-700 dark:text-ink-secondary"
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
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setSelectedDemoEmail(null);
                  }}
                  placeholder="reviewer@company.com"
                  className="mt-1.5 block h-11 w-full rounded-lg border border-zinc-300/90 bg-surface px-3.5 text-sm text-ink placeholder:text-zinc-500 transition-colors focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10 disabled:opacity-60 dark:border-line-strong dark:placeholder:text-ink-muted"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-[11px] font-semibold uppercase tracking-wide text-zinc-700 dark:text-ink-secondary"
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
                  className="mt-1.5 block h-11 w-full rounded-lg border border-zinc-300/90 bg-surface px-3.5 text-sm text-ink placeholder:text-zinc-500 transition-colors focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10 disabled:opacity-60 dark:border-line-strong dark:placeholder:text-ink-muted"
                />
              </div>

              <button
                ref={signInButtonRef}
                type="submit"
                disabled={submitting}
                className="flex box-border h-11 w-full max-w-full min-w-0 items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-fg shadow-sm transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60 dark:shadow-card"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Lock className="h-4 w-4" />
                )}
                {submitting ? 'Signing in…' : 'Sign In'}
              </button>
            </form>

            {DEMO_LOGIN_ENABLED && (
              <div className="mt-6 border-t border-zinc-300/90 pt-5 dark:border-line">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600 dark:text-ink-muted">
                    Demo Accounts
                  </span>
                  <span className="text-[11px] font-medium text-zinc-600 dark:text-ink-muted">
                    Click to fill
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {DEMO_ACCOUNTS.map((account) => {
                    const isSelected = selectedDemoEmail === account.email;
                    return (
                      <button
                        key={account.email}
                        type="button"
                        aria-pressed={isSelected}
                        disabled={submitting}
                        onClick={() => handleDemoSelect(account)}
                        title={account.email}
                        className={`group flex box-border min-h-[48px] w-full min-w-0 items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                          isSelected
                            ? 'border-ink bg-surface-muted shadow-sm dark:shadow-none'
                            : 'border-zinc-300/90 bg-surface hover:border-zinc-400 hover:bg-surface-muted/70 dark:border-line dark:hover:border-line-strong'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-2 w-2 shrink-0 rounded-full ${account.dotClass}`}
                              aria-hidden="true"
                            />
                            <span className="truncate text-xs font-semibold leading-snug text-ink">
                              {account.label}
                            </span>
                          </div>
                          <div className="pl-4 font-mono text-[10px] leading-tight text-zinc-600 dark:text-ink-muted">
                            {account.capability}
                          </div>
                        </div>
                        {isSelected && (
                          <Check
                            className="h-3.5 w-3.5 shrink-0 text-ink"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          </div>
        </div>
      </main>
    </div>
  );
}
