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
      <aside className="hidden border-r border-line bg-surface-muted/45 lg:col-span-6 lg:flex lg:min-h-screen lg:flex-col lg:justify-between lg:px-10 lg:py-6 xl:col-span-7 xl:px-14 xl:py-8">
        <div>
          <Link
            to="/"
            className="inline-flex items-center gap-3 rounded-md focus-visible:outline-offset-4"
          >
            <BrandMark size={32} className="shadow-card" />
            <div className="leading-tight">
              <div className="text-sm font-semibold tracking-tight text-ink">PackGuard</div>
              <div className="text-[11px] text-ink-muted">Pack Artwork Compliance</div>
            </div>
          </Link>
        </div>

        <div className="my-auto max-w-xl space-y-5 py-6">
          <div className="space-y-2">
            <h1 className="text-balance text-2xl font-semibold leading-[1.15] tracking-tight text-ink xl:text-3xl">
              Clear sign-off before anything goes to print.
            </h1>
            <p className="text-sm leading-relaxed text-ink-secondary">
              Automated rule checks assist human reviewers through five sequential gates
              backed by an immutable SHA-256 audit ledger.
            </p>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              5-Step Approval Flow
            </div>
            <ol className="surface-card px-4 py-3.5 xl:px-5 xl:py-4">
              {WORKFLOW_STEPS.map((step, idx) => {
                const meta = ROLE_META[step.role];
                const isLast = idx === WORKFLOW_STEPS.length - 1;
                return (
                  <li key={step.index} className="flex gap-3">
                    <div className="flex flex-col items-center">
                      <span className="relative z-10 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface font-mono text-[10px] font-semibold text-ink tabular-nums">
                        {step.index}
                      </span>
                      {!isLast && (
                        <span
                          aria-hidden="true"
                          className="my-0.5 min-h-[12px] w-px flex-1 bg-line"
                        />
                      )}
                    </div>

                    <div className={`min-w-0 flex-1 ${isLast ? 'pb-0' : 'pb-2.5'}`}>
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${getRoleDotClass(step.role)}`}
                          aria-hidden="true"
                        />
                        <span className="text-xs font-semibold leading-snug text-ink">
                          {step.label}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] leading-snug text-ink-muted">
                        {meta?.description}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>

        <div className="text-[11px] text-ink-muted">
          Role-isolated permissions · Rules 1.1–3.3
        </div>
      </aside>

      {/* Right sign-in panel */}
      <main className="flex min-h-screen flex-col px-4 py-4 sm:px-6 sm:py-6 lg:col-span-6 lg:px-8 lg:py-4 xl:col-span-5 xl:px-10">
        {/* Desktop top row (non-overlapping flex bar above centered card) */}
        <div className="hidden lg:mb-3 lg:flex lg:w-full lg:items-center lg:justify-between lg:gap-4">
          <Link
            to="/"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-muted/80 hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
            <span>Overview</span>
          </Link>
          <ThemeToggle showLabel />
        </div>

        <div className="flex w-full flex-1 flex-col items-center justify-center">
          <div className="w-full max-w-[440px] xl:max-w-[460px]">
          {/* Mobile / Tablet balanced top header row */}
          <div className="mb-4 flex items-center justify-between gap-2 lg:hidden">
            <Link
              to="/"
              className="flex items-center gap-2.5 min-w-0 rounded-md focus-visible:outline-offset-4"
            >
              <BrandMark size={32} className="shadow-card" />
              <div className="min-w-0 leading-tight">
                <h1 className="truncate text-sm font-semibold tracking-tight text-ink">
                  PackGuard
                </h1>
                <p className="truncate text-[11px] text-ink-muted">
                  Artwork Compliance
                </p>
              </div>
            </Link>
            <div className="flex shrink-0 items-center gap-2">
              <Link
                to="/"
                className="inline-flex h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium whitespace-nowrap text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                <span>Overview</span>
              </Link>
              <ThemeToggle className="shrink-0" />
            </div>
          </div>

          <div className="surface-card w-full min-w-0 p-5 sm:p-6">
            <h2 className="mb-4 text-lg font-semibold tracking-tight text-ink">
              Sign in to workspace
            </h2>

            <form onSubmit={handleSubmit} className="w-full min-w-0 space-y-3">
              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                  <span>{error}</span>
                </div>
              )}

              <div>
                <label
                  htmlFor="login-email"
                  className="block text-[11px] font-semibold uppercase tracking-wide text-ink-secondary"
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
                  className="mt-1 block w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted transition-colors focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10 disabled:opacity-60"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-[11px] font-semibold uppercase tracking-wide text-ink-secondary"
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
                  className="mt-1 block w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted transition-colors focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10 disabled:opacity-60"
                />
              </div>

              <button
                ref={signInButtonRef}
                type="submit"
                disabled={submitting}
                className="flex box-border h-10 w-full max-w-full min-w-0 items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-fg shadow-card transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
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
              <div className="mt-4 border-t border-line pt-3.5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Demo Accounts
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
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
                        className={`group flex box-border min-h-[40px] w-full min-w-0 items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                          isSelected
                            ? 'border-ink bg-surface-muted'
                            : 'border-line bg-surface hover:border-line-strong hover:bg-surface-muted/70'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${account.dotClass}`}
                              aria-hidden="true"
                            />
                            <span className="truncate text-xs font-semibold leading-snug text-ink">
                              {account.label}
                            </span>
                          </div>
                          <div className="pl-3 font-mono text-[10px] leading-tight text-ink-muted">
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
