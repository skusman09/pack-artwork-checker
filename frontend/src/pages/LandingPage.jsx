import { Link } from 'react-router-dom';
import { ArrowRight, PlayCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  ROLES,
  ROLE_META,
  WORKFLOW_STEPS,
  getDefaultHomePath,
  getRoleDotClass,
} from '../lib/permissions';
import { WalkthroughPlayer } from '../components/WalkthroughPlayer';
import { BrandMark } from '../components/ui/BrandMark';
import { ThemeToggle } from '../components/ui/ThemeToggle';

const WORKFLOW_CAPABILITIES = Object.freeze([
  {
    index: '01',
    title: 'Upload & Version',
    description:
      'Upload front and back packaging artwork with immutable v1 → v2 version tracking and SHA-256 file hashing.',
  },
  {
    index: '02',
    title: 'Automated Rule Checks',
    description:
      'Run structured compliance checks against rules 1.1–3.3 with itemized severity findings and CSV export.',
  },
  {
    index: '03',
    title: 'Five-Gate Sign-Off & Ledger',
    description:
      'Enforce sequential human approval with maker-checker separation and a cryptographically chained audit trail.',
  },
]);

function getGateDescription(step) {
  if (step.role === ROLES.DESIGN_LEAD) {
    return 'Uploads artwork revisions and approves Step 1 (no self-approval).';
  }
  return ROLE_META[step.role]?.description || '';
}

export function LandingPage() {
  const { user } = useAuth();
  const workspacePath = getDefaultHomePath();
  const primaryTo = user ? workspacePath : '/login';
  const topCtaLabel = user ? 'Open Queue' : 'Sign In';

  function handleScrollToWalkthrough() {
    document
      .getElementById('walkthrough')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-canvas text-ink">
      {/* Sticky 56px Top Bar matching AppLayout */}
      <header className="sticky top-0 z-40 border-b border-zinc-300/90 bg-surface/95 backdrop-blur dark:border-line">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link
            to="/"
            className="flex shrink-0 items-center gap-2.5 rounded-md focus-visible:outline-offset-4"
          >
            <BrandMark size={32} />
            <span className="text-sm font-semibold tracking-tight text-ink">
              PackGuard
            </span>
          </Link>

          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            <ThemeToggle />
            <Link
              to={primaryTo}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-accent px-3.5 text-xs font-semibold whitespace-nowrap text-accent-fg shadow-card transition-colors hover:bg-accent-hover sm:text-sm"
            >
              <span>{topCtaLabel}</span>
              {user && <ArrowRight className="h-3.5 w-3.5 shrink-0" />}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 lg:px-8">
        {/* Section 1: Hero */}
        <section className="mx-auto max-w-3xl pb-10 pt-12 text-center sm:pb-14 sm:pt-20 lg:pb-16 lg:pt-24">
          <div className="inline-flex items-center rounded-full border border-zinc-300/90 bg-surface px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-700 shadow-sm dark:border-line dark:text-ink-secondary dark:shadow-none">
            Packaging Artwork Compliance
          </div>

          <h1 className="mt-5 text-3xl font-semibold leading-[1.12] tracking-tight text-ink sm:text-4xl lg:text-5xl">
            Verify pack artwork and enforce five-gate sign-off before print.
          </h1>

          <p className="mx-auto mt-4 max-w-2xl text-balance text-sm leading-relaxed text-zinc-700 sm:text-base dark:text-ink-secondary">
            Run automated checks against rules 1.1–3.3, route every revision through
            sequential maker-checker approvals, and record each decision in an immutable
            SHA-256 audit ledger.
          </p>

          <div className="mt-7 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
            <Link
              to={primaryTo}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-accent-fg shadow-sm transition-colors hover:bg-accent-hover dark:shadow-card"
            >
              <span>Open Workspace</span>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </Link>
            <button
              type="button"
              onClick={handleScrollToWalkthrough}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-zinc-300/90 bg-surface px-5 py-2.5 text-sm font-semibold text-ink shadow-sm transition-colors hover:border-zinc-400 hover:bg-surface-muted dark:border-line-strong dark:shadow-none"
            >
              <PlayCircle className="h-4 w-4 shrink-0 text-zinc-600 dark:text-ink-secondary" />
              <span>Watch Walkthrough</span>
            </button>
          </div>
        </section>

        {/* Section 2: Product Walkthrough Video Frame */}
        <section
          id="walkthrough"
          aria-label="Product walkthrough"
          className="mx-auto max-w-5xl scroll-mt-20 pb-14 sm:pb-20"
        >
          <WalkthroughPlayer
            url={import.meta.env.VITE_DEMO_VIDEO_URL}
            ctaTo={primaryTo}
            ctaLabel={user ? 'Open Workspace' : 'Try Live Workspace'}
          />
        </section>

        {/* Section 3: How PackGuard Works */}
        <section
          aria-labelledby="how-it-works-heading"
          className="border-t border-zinc-300/90 py-12 sm:py-16 dark:border-line"
        >
          <div className="mb-8 max-w-2xl">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-600 dark:text-ink-muted">
              How PackGuard Works
            </p>
            <h2
              id="how-it-works-heading"
              className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-[28px]"
            >
              Structured review from draft artwork to print release.
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {WORKFLOW_CAPABILITIES.map((item) => (
              <article
                key={item.index}
                className="surface-card flex flex-col border-zinc-300/90 p-5 shadow-sm sm:p-6 dark:border-line dark:shadow-card"
              >
                <span className="font-mono text-xs font-semibold tracking-wider text-zinc-600 tabular-nums dark:text-ink-muted">
                  {item.index}
                </span>
                <h3 className="mt-3 text-base font-semibold tracking-tight text-ink">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-700 dark:text-ink-secondary">
                  {item.description}
                </p>
              </article>
            ))}
          </div>
        </section>

        {/* Section 4: Sequential 5-Gate Governance Overview */}
        <section
          aria-labelledby="governance-heading"
          className="border-t border-zinc-300/90 py-12 sm:py-16 dark:border-line"
        >
          <div className="mb-8 max-w-2xl">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-600 dark:text-ink-muted">
              Governance Model
            </p>
            <h2
              id="governance-heading"
              className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-[28px]"
            >
              Five sequential approval gates.
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-700 dark:text-ink-secondary">
              Every version moves strictly in order across five isolated roles. Any
              rejection returns the artwork to Design Lead for a new versioned upload.
            </p>
          </div>

          <div className="surface-card border-zinc-300/90 p-5 shadow-sm sm:p-6 lg:p-7 dark:border-line dark:shadow-card">
            {/* Desktop connected horizontal stepper (lg+) */}
            <ol className="hidden lg:grid lg:grid-cols-5">
              {WORKFLOW_STEPS.map((step, idx) => {
                const isFirst = idx === 0;
                const isLast = idx === WORKFLOW_STEPS.length - 1;
                return (
                  <li
                    key={step.index}
                    className="flex flex-col items-center text-center"
                  >
                    <div className="flex w-full items-center">
                      <div
                        aria-hidden="true"
                        className={`h-0.5 flex-1 ${isFirst ? 'bg-transparent' : 'bg-zinc-300 dark:bg-line'}`}
                      />
                      <span className="relative z-10 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-zinc-400 bg-surface font-mono text-xs font-semibold text-zinc-800 tabular-nums dark:border-line-strong dark:text-ink">
                        {step.index}
                      </span>
                      <div
                        aria-hidden="true"
                        className={`h-0.5 flex-1 ${isLast ? 'bg-transparent' : 'bg-zinc-300 dark:bg-line'}`}
                      />
                    </div>

                    <div className="mt-3.5 max-w-[190px] space-y-1 px-2">
                      <div className="flex items-center justify-center gap-1.5">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${getRoleDotClass(step.role)}`}
                          aria-hidden="true"
                        />
                        <span className="text-sm font-semibold text-ink">
                          {step.label}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-zinc-700 dark:text-ink-secondary">
                        {getGateDescription(step)}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>

            {/* Mobile & Tablet connected vertical timeline (< lg) */}
            <ol className="lg:hidden">
              {WORKFLOW_STEPS.map((step, idx) => {
                const isLast = idx === WORKFLOW_STEPS.length - 1;
                return (
                  <li key={step.index} className="flex gap-3.5">
                    <div className="flex flex-col items-center">
                      <span className="relative z-10 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-zinc-400 bg-surface font-mono text-[11px] font-semibold text-zinc-800 tabular-nums dark:border-line-strong dark:text-ink">
                        {step.index}
                      </span>
                      {!isLast && (
                        <span
                          aria-hidden="true"
                          className="my-1 min-h-[20px] w-0.5 flex-1 bg-zinc-300 dark:bg-line"
                        />
                      )}
                    </div>

                    <div className={`min-w-0 flex-1 ${isLast ? 'pb-0' : 'pb-5'}`}>
                      <div className="flex items-center gap-2 pt-0.5">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${getRoleDotClass(step.role)}`}
                          aria-hidden="true"
                        />
                        <span className="text-sm font-semibold text-ink">
                          {step.label}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-zinc-700 dark:text-ink-secondary">
                        {getGateDescription(step)}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>
      </main>

      {/* Minimal Footer */}
      <footer className="border-t border-zinc-300/90 bg-surface/60 dark:border-line">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <BrandMark size={20} />
            <span className="text-sm font-semibold tracking-tight text-ink">
              PackGuard
            </span>
          </div>

          <Link
            to={primaryTo}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-700 transition-colors hover:text-ink dark:text-ink-secondary"
          >
            <span>{user ? 'Open Workspace' : 'Sign In'}</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" />
          </Link>
        </div>
      </footer>
    </div>
  );
}
