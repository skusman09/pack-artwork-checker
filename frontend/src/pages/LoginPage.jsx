import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  ROLES,
  ROLE_META,
  WORKFLOW_STEPS,
  getDefaultHomePath,
  getRoleDotClass,
} from '../lib/permissions';
import { BrandMark } from '../components/ui/BrandMark';
import { ThemeToggle } from '../components/ui/ThemeToggle';

const TRUST_POINTS = Object.freeze([
  'Role-isolated access',
  'Maker-checker enforced',
  'Exportable CSV reports',
]);

export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const defaultHome = getDefaultHomePath();
  const requestedPath = location.state?.from?.pathname;
  const from =
    requestedPath && requestedPath !== '/' && requestedPath !== '/login'
      ? requestedPath
      : defaultHome;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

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

  return (
    <div className="min-h-screen overflow-x-clip bg-canvas text-ink lg:grid lg:grid-cols-12">
      <aside className="relative hidden overflow-hidden border-r border-zinc-300/85 bg-surface-muted/55 lg:col-span-6 lg:flex lg:min-h-screen lg:flex-col lg:justify-between lg:px-10 lg:py-7 xl:col-span-7 xl:px-14 xl:py-8 dark:border-line dark:bg-surface/65">
        <div
          aria-hidden="true"
          className="bg-editorial-grid pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_45%_46%,black_20%,transparent_78%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-white/55 to-transparent dark:from-white/[0.03]"
        />

        <div className="relative z-10">
          <Link
            to="/"
            className="inline-flex h-9 items-center gap-2.5 rounded-md focus-visible:outline-offset-4"
          >
            <BrandMark size={32} className="shadow-sm dark:shadow-card" />
            <div className="leading-tight">
              <div className="text-sm font-semibold tracking-tight text-ink">PackGuard</div>
              <div className="text-[11px] text-zinc-600 dark:text-ink-muted">
                Pack Artwork Compliance
              </div>
            </div>
          </Link>
        </div>

        <div className="relative z-10 mx-auto my-auto w-full max-w-[536px] space-y-5 py-5 xl:space-y-6">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-zinc-300/90 bg-surface/90 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-700 shadow-sm dark:border-line-strong/80 dark:bg-surface-elevated/80 dark:text-ink-secondary dark:shadow-none">
              <ShieldCheck
                className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
              <span>Rules 1.1–3.3 · SHA-256 Ledger</span>
            </div>

            <h1 className="text-balance text-[34px] font-semibold leading-[1.1] tracking-[-0.03em] text-ink xl:text-[42px]">
              Clear sign-off before{' '}
              <span className="text-zinc-500 dark:text-zinc-400">
                anything goes to print.
              </span>
            </h1>

            <p className="max-w-[46ch] text-sm leading-relaxed text-zinc-600 xl:text-[15px] dark:text-ink-secondary">
              Automated compliance checks guide every packaging revision through five
              sequential maker-checker gates.
            </p>
          </div>

          <div className="overflow-hidden rounded-2xl border border-zinc-300/90 bg-surface/95 shadow-[0_18px_50px_-24px_rgba(0,0,0,0.16)] backdrop-blur-sm dark:border-line dark:bg-surface/90 dark:shadow-[0_24px_64px_-24px_rgba(0,0,0,0.75)] dark:ring-1 dark:ring-white/[0.04]">
            <div className="flex items-center justify-between gap-2 border-b border-zinc-200/80 px-4 py-2.5 dark:border-line">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-600 dark:text-ink-muted">
                5-Gate Approval Pipeline
              </span>
              <span className="rounded-full border border-line bg-surface-muted/75 px-2 py-0.5 font-mono text-[10px] font-medium text-ink-secondary">
                Sequential
              </span>
            </div>

            <ol className="px-4 py-2.5">
              {WORKFLOW_STEPS.map((step, idx) => {
                const meta = ROLE_META[step.role];
                const isLast = idx === WORKFLOW_STEPS.length - 1;
                const isExternal = step.role === ROLES.PRINT_VENDOR;
                return (
                  <li
                    key={step.index}
                    className={`relative flex items-center gap-3 ${isLast ? 'py-1.5' : 'pb-3 pt-1.5'}`}
                  >
                    {!isLast && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-0 left-[11px] top-[30px] w-px bg-zinc-300 dark:bg-line-strong/80"
                      />
                    )}
                    <span className="relative z-10 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-zinc-300 bg-surface font-mono text-[10px] font-semibold text-zinc-700 tabular-nums dark:border-line-strong dark:bg-surface-elevated dark:text-ink">
                      {step.index}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${getRoleDotClass(step.role)}`}
                          aria-hidden="true"
                        />
                        <span className="text-[13px] font-semibold leading-tight text-ink">
                          {step.label}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[12px] leading-snug text-zinc-600 dark:text-ink-muted">
                        {meta?.description}
                      </p>
                    </div>

                    {isExternal && (
                      <span className="shrink-0 rounded-md border border-dashed border-line-strong bg-surface-muted/50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-ink-secondary">
                        External
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>

            <div className="flex items-center justify-between gap-2 border-t border-zinc-200/80 bg-surface-muted/45 px-4 py-2 text-[11px] dark:border-line dark:bg-surface-muted/25">
              <span className="inline-flex items-center gap-1.5 font-medium text-zinc-700 dark:text-ink-secondary">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400"
                />
                <span>Immutable audit trail</span>
              </span>
              <span className="font-mono text-[10px] text-zinc-600 tabular-nums dark:text-ink-muted">
                SHA-256 · v1 → v2
              </span>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-zinc-600 dark:text-ink-muted">
          {TRUST_POINTS.map((point, idx) => (
            <span key={point} className="inline-flex items-center gap-2.5">
              {idx > 0 && (
                <span
                  aria-hidden="true"
                  className="h-1 w-1 rounded-full bg-zinc-400 dark:bg-zinc-600"
                />
              )}
              <span>{point}</span>
            </span>
          ))}
        </div>
      </aside>

      <main className="relative flex min-h-screen flex-col overflow-hidden px-4 py-4 sm:px-6 sm:py-6 lg:col-span-6 lg:px-8 lg:py-7 xl:col-span-5 xl:px-10 xl:py-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_46%,rgb(var(--text-primary)/0.035),transparent_62%)]"
        />

        <div className="relative z-10 hidden lg:mb-4 lg:flex lg:w-full lg:items-center lg:justify-between lg:gap-4">
          <Link
            to="/"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-surface-muted/80 hover:text-ink dark:text-ink-secondary"
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
            <span>Overview</span>
          </Link>
          <ThemeToggle />
        </div>

        <div className="relative z-10 flex w-full flex-1 flex-col items-center justify-center py-4">
          <div className="w-full max-w-[400px]">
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

            <div className="w-full min-w-0 rounded-2xl border border-zinc-300/90 bg-surface p-6 shadow-[0_18px_50px_-24px_rgba(0,0,0,0.14)] sm:p-8 dark:border-line dark:shadow-[0_24px_64px_-24px_rgba(0,0,0,0.82)] dark:ring-1 dark:ring-white/[0.05]">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-300/80 bg-surface-muted/70 text-ink dark:border-line-strong/80 dark:bg-surface-elevated/80">
                <Lock className="h-[18px] w-[18px]" aria-hidden="true" />
              </div>

              <h2 className="mt-4 text-[22px] font-semibold leading-tight tracking-[-0.02em] text-ink">
                Sign in to PackGuard
              </h2>
              <p className="mt-1 text-[13px] leading-relaxed text-zinc-600 dark:text-ink-secondary">
                Enter your reviewer credentials to access the approval queue.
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
                    className="block text-xs font-semibold text-ink-secondary"
                  >
                    Work email
                  </label>
                  <div className="group relative mt-1.5">
                    <Mail
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted transition-colors group-focus-within:text-ink-secondary"
                    />
                    <input
                      id="login-email"
                      type="email"
                      required
                      autoComplete="email"
                      disabled={submitting}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="reviewer@company.com"
                      className="block h-11 w-full rounded-lg border border-zinc-300/90 bg-surface pl-10 pr-3.5 text-sm text-ink placeholder:text-zinc-500 transition-colors hover:border-zinc-400 focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10 disabled:cursor-not-allowed disabled:opacity-60 dark:border-line-strong dark:placeholder:text-ink-muted dark:hover:border-zinc-500"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-semibold text-ink-secondary"
                  >
                    Password
                  </label>
                  <div className="group relative mt-1.5">
                    <Lock
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted transition-colors group-focus-within:text-ink-secondary"
                    />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      disabled={submitting}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="block h-11 w-full rounded-lg border border-zinc-300/90 bg-surface pl-10 pr-10 text-sm text-ink placeholder:text-zinc-500 transition-colors hover:border-zinc-400 focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10 disabled:cursor-not-allowed disabled:opacity-60 dark:border-line-strong dark:placeholder:text-ink-muted dark:hover:border-zinc-500"
                    />
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      title={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus:outline-none focus:ring-2 focus:ring-ink/10 disabled:opacity-50"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="group mt-1 flex box-border h-11 w-full max-w-full min-w-0 items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-fg shadow-sm transition-all hover:bg-accent-hover active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 dark:shadow-card"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Signing in…</span>
                    </>
                  ) : (
                    <>
                      <span>Sign In</span>
                      <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
                    </>
                  )}
                </button>
              </form>

              <div className="mt-5 flex items-center justify-center gap-1.5 border-t border-line pt-4 text-[11px] text-zinc-600 dark:text-ink-muted">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
                <span>Role-isolated workspace · Audit-logged sign-in</span>
              </div>
            </div>

            <p className="mt-5 text-center text-xs text-zinc-600 dark:text-ink-muted">
              Need access? Contact your workspace administrator.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
