import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { normalizeWalkthroughUrl } from '../lib/walkthrough';

const FALLBACK_STEPS = Object.freeze([
  {
    index: '01',
    title: 'Sign in with seeded 5-role accounts',
    description:
      'Switch between Design Lead (two accounts), Brand Manager, Regulatory, Quality, and Print Vendor.',
  },
  {
    index: '02',
    title: 'Inspect findings & version history',
    description:
      'Review automated checks for rules 1.1–3.3 alongside front/back pack crops and v1\u00A0→\u00A0v2 revisions.',
  },
  {
    index: '03',
    title: 'Approve 5 gates & verify ledger',
    description:
      'Advance versions sequentially with no-self-approval guards and verify the SHA-256 hash chain.',
  },
]);

export function WalkthroughPlayer({ url, ctaTo = '/login', ctaLabel = 'Try Live Workspace' }) {
  const media = useMemo(() => normalizeWalkthroughUrl(url), [url]);

  return (
    <div className="surface-card relative isolate overflow-hidden border-zinc-300/90 shadow-sm dark:border-line dark:shadow-card">
      <div className="flex items-center justify-between gap-3 border-b border-zinc-300/90 bg-surface-muted/70 px-4 py-2.5 dark:border-line dark:bg-surface-muted/60">
        <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-700 dark:text-ink-secondary">
          {media ? 'Product Walkthrough' : 'Live Evaluation Flow'}
        </span>
        <span className="rounded-full border border-zinc-300/90 bg-surface px-2.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-700 dark:border-line dark:font-medium dark:text-ink-muted">
          {media ? media.provider.toUpperCase() : '5-Gate Preview'}
        </span>
      </div>

      {media?.type === 'iframe' && (
        <div className="relative aspect-video w-full overflow-hidden bg-black">
          <iframe
            src={media.src}
            title="PackGuard product walkthrough"
            className="block h-full w-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
          />
        </div>
      )}

      {media?.type === 'video' && (
        <div className="relative aspect-video w-full overflow-hidden bg-black">
          <video
            src={media.src}
            controls
            playsInline
            preload="metadata"
            className="block h-full w-full object-contain"
          >
            Your browser does not support embedded walkthrough playback.
          </video>
        </div>
      )}

      {!media && (
        <div className="flex flex-col items-center justify-center bg-surface-muted/25 px-5 py-8 sm:aspect-video sm:px-8 sm:py-10 lg:px-12">
          <div className="w-full max-w-3xl text-center">
            <h3 className="text-lg font-semibold tracking-tight text-ink sm:text-xl">
              Explore the live compliance workspace
            </h3>
            <p className="mx-auto mt-1.5 max-w-xl text-xs leading-relaxed text-zinc-700 sm:text-sm dark:text-ink-secondary">
              Walk through seeded packaging artworks end to end in three quick steps.
            </p>

            <ol className="mt-6 grid grid-cols-1 gap-3 text-left sm:grid-cols-3 sm:gap-4">
              {FALLBACK_STEPS.map((step) => (
                <li
                  key={step.index}
                  className="rounded-xl border border-zinc-300/90 bg-surface p-4 shadow-sm dark:border-line dark:shadow-card"
                >
                  <div className="font-mono text-[11px] font-semibold tracking-wider text-zinc-600 tabular-nums dark:text-ink-muted">
                    {step.index}
                  </div>
                  <div className="mt-1.5 text-sm font-semibold leading-snug text-ink">
                    {step.title}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-700 dark:text-ink-secondary">
                    {step.description}
                  </p>
                </li>
              ))}
            </ol>

            <div className="mt-6 flex justify-center">
              <Link
                to={ctaTo}
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-accent-fg shadow-card transition-colors hover:bg-accent-hover"
              >
                <span>{ctaLabel}</span>
                <ArrowRight className="h-4 w-4 shrink-0" />
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
