import { Link } from 'react-router-dom';
import {
  ArrowRight,
  FileSearch,
  Layers,
  PlayCircle,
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
import { WalkthroughPlayer } from '../components/WalkthroughPlayer';
import { buildWalkthroughVideos } from '../lib/walkthrough';
import { BrandMark } from '../components/ui/BrandMark';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { preloadWorkspaceEntry } from '../lib/routeModules';

const WALKTHROUGH_VIDEOS = buildWalkthroughVideos({
  introUrl: import.meta.env.VITE_INTRO_VIDEO_URL,
  introDuration: import.meta.env.VITE_INTRO_VIDEO_DURATION,
  demoUrl: import.meta.env.VITE_DEMO_VIDEO_URL,
  demoDuration: import.meta.env.VITE_DEMO_VIDEO_DURATION,
});

const NAV_LINKS = Object.freeze([
  { href: '#walkthrough', label: 'Walkthrough' },
  { href: '#how-it-works', label: 'How It Works' },
  { href: '#governance', label: 'Governance' },
]);

const TRUST_POINTS = Object.freeze([
  'Role-isolated access',
  'Maker-checker enforced',
  'SHA-256 audit ledger',
]);

const WORKFLOW_CAPABILITIES = Object.freeze([
  {
    index: '01',
    icon: Layers,
    title: 'Upload & Version',
    description:
      'Upload front and back packaging artwork with immutable v1 → v2 version tracking and SHA-256 file hashing.',
    meta: 'Immutable v1 → v2',
  },
  {
    index: '02',
    icon: FileSearch,
    title: 'Automated Rule Checks',
    description:
      'Run structured compliance checks against rules 1.1–3.3 with itemized severity findings and CSV export.',
    meta: 'Rules 1.1–3.3 · CSV',
  },
  {
    index: '03',
    icon: ShieldCheck,
    title: 'Five-Gate Sign-Off & Ledger',
    description:
      'Enforce sequential human approval with maker-checker separation and a cryptographically chained audit trail.',
    meta: 'Sequential · No self-approval',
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
  const topCtaLabel = user ? 'Workspace' : 'Sign In';
  const preloadEntry = () => preloadWorkspaceEntry(Boolean(user));

  function handleSectionScroll(event, selector) {
    event.preventDefault();
    document
      .querySelector(selector)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-canvas text-ink">
      <header className="sticky top-0 z-40 border-b border-zinc-300/85 bg-surface/85 backdrop-blur-md dark:border-line dark:bg-canvas/85">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link
            to="/"
            className="flex shrink-0 items-center gap-2.5 rounded-md focus-visible:outline-offset-4"
          >
            <BrandMark size={32} className="shadow-sm dark:shadow-card" />
            <div className="leading-tight">
              <div className="text-sm font-semibold tracking-tight text-ink">PackGuard</div>
              <div className="hidden text-[10px] text-zinc-600 sm:block dark:text-ink-muted">
                Pack Artwork Compliance
              </div>
            </div>
          </Link>

          <nav
            aria-label="Page sections"
            className="hidden items-center gap-1 md:flex"
          >
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={(event) => handleSectionScroll(event, item.href)}
                className="rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-surface-muted/80 hover:text-ink dark:text-ink-secondary"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            <ThemeToggle />
            <Link
              to={primaryTo}
              onPointerEnter={preloadEntry}
              onFocus={preloadEntry}
              className="group inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-zinc-300/90 bg-surface px-3.5 text-xs font-semibold whitespace-nowrap text-ink shadow-sm transition-colors hover:border-zinc-400 hover:bg-surface-muted sm:text-sm dark:border-line-strong dark:bg-surface-elevated/60 dark:shadow-none dark:hover:bg-surface-muted"
            >
              <span>{topCtaLabel}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-ink" />
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <div className="relative overflow-hidden">
          <div
            aria-hidden="true"
            className="bg-editorial-grid pointer-events-none absolute inset-x-0 top-0 h-[560px] [mask-image:radial-gradient(ellipse_at_50%_22%,black_18%,transparent_72%)] sm:h-[640px]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-44 bg-gradient-to-b from-white/55 to-transparent dark:from-white/[0.03]"
          />

          <div className="relative z-10 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
            <section className="mx-auto max-w-3xl pb-8 pt-10 text-center sm:pb-10 sm:pt-12 lg:pb-12 lg:pt-16">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-zinc-300/90 bg-surface/90 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-700 shadow-sm backdrop-blur-sm dark:border-line-strong/80 dark:bg-surface-elevated/80 dark:text-ink-secondary dark:shadow-none">
                <ShieldCheck
                  className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
                <span>Rules 1.1–3.3 · Packaging Compliance</span>
              </div>

              <h1 className="mt-5 text-balance text-3xl font-semibold leading-[1.08] tracking-[-0.03em] text-ink sm:text-5xl lg:text-[54px]">
                Verify pack artwork and enforce{' '}
                <span className="text-zinc-500 dark:text-zinc-400">
                  five-gate sign-off before print.
                </span>
              </h1>

              <p className="mx-auto mt-5 max-w-[56ch] text-balance text-sm leading-relaxed text-zinc-600 sm:text-base dark:text-ink-secondary">
                Run automated checks against rules 1.1–3.3, route every revision through
                sequential maker-checker approvals, and record each decision in an immutable
                SHA-256 audit ledger.
              </p>

              <div className="mt-7 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
                <Link
                  to={primaryTo}
                  onPointerEnter={preloadEntry}
                  onFocus={preloadEntry}
                  className="group inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-accent-fg shadow-sm transition-all hover:bg-accent-hover active:scale-[0.99] dark:shadow-card"
                >
                  <span>Open Workspace</span>
                  <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
                </Link>
                <a
                  href="#walkthrough"
                  onClick={(event) => handleSectionScroll(event, '#walkthrough')}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-zinc-300/90 bg-surface/90 px-5 py-2.5 text-sm font-semibold text-ink shadow-sm transition-colors hover:border-zinc-400 hover:bg-surface-muted dark:border-line-strong dark:bg-surface-elevated/50 dark:shadow-none dark:hover:bg-surface-muted"
                >
                  <PlayCircle className="h-4 w-4 shrink-0 text-zinc-600 dark:text-ink-secondary" />
                  <span>
                    {WALKTHROUGH_VIDEOS.length > 1 ? 'Watch Videos' : 'Watch Walkthrough'}
                  </span>
                </a>
              </div>

              <div className="mt-7 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 text-[11px] text-zinc-600 dark:text-ink-muted">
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
            </section>

            <section
              id="walkthrough"
              aria-label="Product walkthrough"
              className="mx-auto max-w-5xl scroll-mt-20 pb-14 sm:pb-20"
            >
              {WALKTHROUGH_VIDEOS.length > 0 && (
                <div className="mb-4 flex flex-col gap-1 sm:mb-5 sm:flex-row sm:items-end sm:justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-600 dark:text-ink-muted">
                      {WALKTHROUGH_VIDEOS.length > 1 ? 'Video Overview' : 'Product Walkthrough'}
                    </span>
                    {WALKTHROUGH_VIDEOS.length > 1 && (
                      <span className="rounded-full border border-zinc-300/85 bg-surface px-2 py-0.5 font-mono text-[10px] font-medium text-zinc-600 tabular-nums dark:border-line-strong/80 dark:bg-surface-elevated/70 dark:text-ink-muted">
                        {WALKTHROUGH_VIDEOS.length} videos
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-600 dark:text-ink-muted">
                    {WALKTHROUGH_VIDEOS.length > 1
                      ? 'Watch the short intro or the full product demo.'
                      : 'Opens in a theater view.'}
                  </p>
                </div>
              )}

              <WalkthroughPlayer videos={WALKTHROUGH_VIDEOS} />
            </section>
          </div>
        </div>

        <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          <section
            id="how-it-works"
            aria-labelledby="how-it-works-heading"
            className="scroll-mt-16 border-t border-zinc-300/85 py-14 sm:py-16 dark:border-line"
          >
            <div className="mb-8 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
              <div className="max-w-2xl">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-600 dark:text-ink-muted">
                  How PackGuard Works
                </p>
                <h2
                  id="how-it-works-heading"
                  className="mt-2 text-2xl font-semibold tracking-[-0.025em] text-ink sm:text-3xl"
                >
                  Structured review from draft artwork to print release.
                </h2>
              </div>
              <p className="max-w-sm text-sm leading-relaxed text-zinc-600 dark:text-ink-secondary">
                Every upload, finding, revision, and sign-off lives in one auditable workflow.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:gap-5">
              {WORKFLOW_CAPABILITIES.map((item) => {
                const Icon = item.icon;
                return (
                  <article
                    key={item.index}
                    className="surface-showcase flex flex-col overflow-hidden transition-colors hover:border-zinc-400/90 dark:hover:border-line-strong"
                  >
                    <div className="flex-1 p-5 sm:p-6">
                      <div className="flex items-center justify-between gap-3">
                        <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-300/80 bg-surface-muted/70 text-ink dark:border-line-strong/80 dark:bg-surface-elevated/80">
                          <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                        </span>
                        <span className="font-mono text-[11px] font-semibold tracking-wider text-zinc-500 tabular-nums dark:text-ink-muted">
                          {item.index}
                        </span>
                      </div>

                      <h3 className="mt-5 text-base font-semibold tracking-[-0.015em] text-ink">
                        {item.title}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-ink-secondary">
                        {item.description}
                      </p>
                    </div>

                    <div className="border-t border-zinc-200/85 bg-surface-muted/40 px-5 py-2.5 font-mono text-[10px] font-medium text-zinc-600 sm:px-6 dark:border-line dark:bg-surface-muted/25 dark:text-ink-muted">
                      {item.meta}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          <section
            id="governance"
            aria-labelledby="governance-heading"
            className="scroll-mt-16 border-t border-zinc-300/85 py-14 sm:py-16 dark:border-line"
          >
            <div className="mb-8 max-w-2xl">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-600 dark:text-ink-muted">
                Governance Model
              </p>
              <h2
                id="governance-heading"
                className="mt-2 text-2xl font-semibold tracking-[-0.025em] text-ink sm:text-3xl"
              >
                Five sequential approval gates.
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-ink-secondary">
                Every version moves strictly in order across five isolated roles. Any
                rejection returns the artwork to Design Lead for a new versioned upload.
              </p>
            </div>

            <div className="surface-showcase overflow-hidden">
              <div className="flex items-center justify-between gap-2 border-b border-zinc-200/85 px-5 py-3 dark:border-line">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-600 dark:text-ink-muted">
                  5-Gate Approval Pipeline
                </span>
                <span className="rounded-full border border-line bg-surface-muted/75 px-2.5 py-0.5 font-mono text-[10px] font-medium text-ink-secondary">
                  Sequential
                </span>
              </div>

              <div className="p-5 sm:p-6 lg:p-8">
                <ol className="hidden lg:grid lg:grid-cols-5">
                  {WORKFLOW_STEPS.map((step, idx) => {
                    const isFirst = idx === 0;
                    const isLast = idx === WORKFLOW_STEPS.length - 1;
                    const isExternal = step.role === ROLES.PRINT_VENDOR;
                    return (
                      <li
                        key={step.index}
                        className="flex flex-col items-center text-center"
                      >
                        <div className="flex w-full items-center">
                          <div
                            aria-hidden="true"
                            className={`h-px flex-1 ${isFirst ? 'bg-transparent' : 'bg-zinc-300 dark:bg-line-strong/80'}`}
                          />
                          <span className="relative z-10 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-zinc-300 bg-surface font-mono text-xs font-semibold text-zinc-800 shadow-sm tabular-nums dark:border-line-strong dark:bg-surface-elevated dark:text-ink dark:shadow-none">
                            {step.index}
                          </span>
                          <div
                            aria-hidden="true"
                            className={`h-px flex-1 ${isLast ? 'bg-transparent' : 'bg-zinc-300 dark:bg-line-strong/80'}`}
                          />
                        </div>

                        <div className="mt-4 max-w-[196px] space-y-1.5 px-2">
                          <div className="flex flex-wrap items-center justify-center gap-1.5">
                            <span
                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${getRoleDotClass(step.role)}`}
                              aria-hidden="true"
                            />
                            <span className="text-sm font-semibold text-ink">
                              {step.label}
                            </span>
                            {isExternal && (
                              <span className="rounded border border-dashed border-line-strong bg-surface-muted/50 px-1.5 py-0.5 font-mono text-[9px] font-medium text-ink-secondary">
                                External
                              </span>
                            )}
                          </div>
                          <p className="text-xs leading-relaxed text-zinc-600 dark:text-ink-secondary">
                            {getGateDescription(step)}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ol>

                <ol className="lg:hidden">
                  {WORKFLOW_STEPS.map((step, idx) => {
                    const isLast = idx === WORKFLOW_STEPS.length - 1;
                    const isExternal = step.role === ROLES.PRINT_VENDOR;
                    return (
                      <li key={step.index} className="flex gap-3.5">
                        <div className="flex flex-col items-center">
                          <span className="relative z-10 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-zinc-300 bg-surface font-mono text-[11px] font-semibold text-zinc-800 tabular-nums dark:border-line-strong dark:bg-surface-elevated dark:text-ink">
                            {step.index}
                          </span>
                          {!isLast && (
                            <span
                              aria-hidden="true"
                              className="my-1 min-h-[20px] w-px flex-1 bg-zinc-300 dark:bg-line-strong/80"
                            />
                          )}
                        </div>

                        <div className={`min-w-0 flex-1 ${isLast ? 'pb-0' : 'pb-5'}`}>
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <span
                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${getRoleDotClass(step.role)}`}
                              aria-hidden="true"
                            />
                            <span className="text-sm font-semibold text-ink">
                              {step.label}
                            </span>
                            {isExternal && (
                              <span className="rounded border border-dashed border-line-strong bg-surface-muted/50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-ink-secondary">
                                External
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-ink-secondary">
                            {getGateDescription(step)}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200/85 bg-surface-muted/45 px-5 py-2.5 text-[11px] dark:border-line dark:bg-surface-muted/25">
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
          </section>
        </div>
      </main>

      <footer className="border-t border-zinc-300/85 bg-surface/60 dark:border-line dark:bg-surface/35">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 py-5 sm:h-16 sm:flex-row sm:px-6 sm:py-0 lg:px-8">
          <div className="flex items-center gap-2.5">
            <BrandMark size={20} />
            <span className="text-sm font-semibold tracking-tight text-ink">
              PackGuard
            </span>
            <span className="text-xs text-zinc-500 dark:text-ink-muted">
              · Rules 1.1–3.3
            </span>
          </div>

          <nav aria-label="Footer sections" className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={(event) => handleSectionScroll(event, item.href)}
                className="text-xs font-medium text-zinc-600 transition-colors hover:text-ink dark:text-ink-secondary"
              >
                {item.label}
              </a>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  );
}
