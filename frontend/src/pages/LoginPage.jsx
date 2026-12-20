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
  const [hint, setHint] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [selectedDemoEmail, setSelectedDemoEmail] = useState(null);

  if (user) {
    return <Navigate to={from} replace />;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setHint('');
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
      setHint(`${account.label} email filled. Enter the demo password and click Sign In.`);
      passwordInputRef.current?.focus();
      return;
    }

    setPassword(DEMO_LOGIN_PASSWORD);
    setHint(`${account.label} selected. Click Sign In to continue.`);
    signInButtonRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    signInButtonRef.current?.focus({ preventScroll: true });
  }

  return (
    <div className="relative min-h-screen overflow-x-clip bg-canvas text-ink lg:grid lg:h-dvh lg:grid-cols-12 lg:overflow-hidden">
      {/* Desktop theme toggle */}
      <div className="hidden lg:block lg:absolute lg:right-6 lg:top-5 lg:z-10">
        <ThemeToggle showLabel />
      </div>

      {/* Left editorial compliance panel (desktop lg+) */}
      <aside className="hidden border-r border-line bg-surface-muted/45 lg:col-span-6 lg:flex lg:min-h-0 lg:flex-col lg:justify-between lg:overflow-y-auto lg:px-10 lg:py-8 xl:col-span-7 xl:px-16 xl:py-10">
        <div className="flex items-center justify-between gap-4">
          <Link
            to="/"
            className="flex items-center gap-3 rounded-md focus-visible:outline-offset-4"
          >
            <BrandMark size={36} className="shadow-card" />
            <div className="leading-tight">
              <div className="text-base font-semibold tracking-tight text-ink">PackGuard</div>
              <div className="text-xs text-ink-muted">Pack Artwork Compliance</div>
            </div>
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-muted/80 hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
            <span>Overview</span>
          </Link>
        </div>

        <div className="my-6 max-w-2xl space-y-6 xl:space-y-7">
          <div className="space-y-2.5 xl:space-y-3">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">
              Indian Packaging &amp; Labelling Governance
            </p>
            <h1 className="text-3xl font-semibold leading-[1.15] tracking-tight text-ink xl:text-4xl">
              Clear sign-off before anything goes to print.
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-ink-secondary xl:text-[15px]">
              Automated OCR and rule checks assist reviewers against statutory pack declarations
              and master SKUs. Human approvals advance every version sequentially with an
              append-only SHA-256 audit ledger.
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              5-Step Sequential Approval Flow
            </div>
            <ol className="surface-card px-5 py-4 xl:px-6 xl:py-5">
              {WORKFLOW_STEPS.map((step, idx) => {
                const meta = ROLE_META[step.role];
                const isLast = idx === WORKFLOW_STEPS.length - 1;
                return (
                  <li key={step.index} className="flex gap-3.5">
                    <div className="flex flex-col items-center">
                      <span className="relative z-10 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface font-mono text-[11px] font-semibold text-ink tabular-nums">
                        {step.index}
                      </span>
                      {!isLast && (
                        <span
                          aria-hidden="true"
                          className="my-1 w-px flex-1 min-h-[16px] bg-line"
                        />
                      )}
                    </div>

                    <div className={`min-w-0 flex-1 ${isLast ? 'pb-0' : 'pb-3.5 xl:pb-4'}`}>
                      <div className="flex items-center gap-2 pt-0.5">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${getRoleDotClass(step.role)}`}
                          aria-hidden="true"
                        />
                        <span className="text-[13px] font-semibold leading-snug text-ink">
                          {step.label}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs leading-snug text-ink-muted">
                        {meta?.description}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-line pt-4 text-xs text-ink-muted">
          <span>Tamper-evident audit chain · Role-isolated permissions</span>
          <span className="font-mono">Rules 1.1–3.3</span>
        </div>
      </aside>

      {/* Right sign-in panel */}
      <main className="flex min-h-screen flex-col items-center px-4 py-6 sm:px-6 sm:py-8 lg:col-span-6 lg:min-h-0 lg:justify-center lg:overflow-y-auto lg:px-8 lg:py-6 xl:col-span-5 xl:px-10">
        <div className="w-full max-w-[460px] flex-1 flex flex-col justify-center lg:flex-none xl:max-w-[480px]">
          {/* Mobile / Tablet balanced top header row */}
          <div className="mb-6 flex items-center justify-between gap-2 lg:hidden">
            <Link
              to="/"
              className="flex items-center gap-2.5 min-w-0 rounded-md focus-visible:outline-offset-4"
            >
              <BrandMark size={36} className="shadow-card" />
              <div className="min-w-0 leading-tight">
                <h1 className="truncate text-base font-semibold tracking-tight text-ink">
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

          <div className="surface-card w-full min-w-0 p-5 sm:p-7 xl:p-8">
            <div className="mb-4 lg:mb-5">
              <h2 className="text-lg font-semibold tracking-tight text-ink sm:text-xl">
                Sign in to workspace
              </h2>
              <p className="mt-1 text-xs text-ink-secondary sm:text-sm">
                Use your reviewer credentials to access your approval queue.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="w-full min-w-0 space-y-3.5 xl:space-y-4">
              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200"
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
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setSelectedDemoEmail(null);
                    if (hint) setHint('');
                  }}
                  placeholder="reviewer@company.com"
                  className="mt-1.5 block w-full rounded-lg border border-line-strong bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted transition-colors focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10 disabled:opacity-60"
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
                  className="mt-1.5 block w-full rounded-lg border border-line-strong bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted transition-colors focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10 disabled:opacity-60"
                />
              </div>

              <button
                ref={signInButtonRef}
                type="submit"
                disabled={submitting}
                className="mt-1 flex box-border min-h-[42px] w-full max-w-full min-w-0 items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-accent-fg shadow-card transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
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
              <div className="mt-5 border-t border-line pt-4 xl:mt-6 xl:pt-5">
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Demo Reviewer Accounts
                  </span>
                  <span className="text-[11px] text-ink-muted">
                    {DEMO_LOGIN_PASSWORD ? 'Click to fill credentials' : 'Click to fill email'}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 sm:gap-2">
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
                        className={`group flex box-border min-h-[44px] w-full min-w-0 items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 sm:items-start sm:py-2 xl:py-2.5 ${
                          isSelected
                            ? 'border-ink bg-surface-muted'
                            : 'border-line bg-surface hover:border-line-strong hover:bg-surface-muted/70'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-2 w-2 shrink-0 rounded-full ${account.dotClass}`}
                              aria-hidden="true"
                            />
                            <span className="truncate text-xs font-semibold leading-snug text-ink xl:text-[13px]">
                              {account.label}
                            </span>
                          </div>
                          <div className="mt-0.5 pl-4 font-mono text-[11px] leading-snug text-ink-muted">
                            {account.capability}
                          </div>
                        </div>
                        {isSelected && (
                          <Check
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                <p className="mt-2.5 text-xs leading-snug text-ink-muted">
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
