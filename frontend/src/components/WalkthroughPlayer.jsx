import { useState } from 'react';
import {
  ArrowRight,
  FileSearch,
  Film,
  Play,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { VideoTheaterModal } from './VideoTheaterModal';

const MIN_VALID_THUMB_WIDTH = 121; // YouTube serves a 120×90 gray placeholder for missing maxresdefault.jpg

const FALLBACK_STEPS = Object.freeze([
  {
    index: '01',
    icon: Users,
    title: 'Sign in with seeded 5-role accounts',
    description:
      'Switch between Design Lead (two accounts), Brand Manager, Regulatory, Quality, and Print Vendor.',
  },
  {
    index: '02',
    icon: FileSearch,
    title: 'Inspect findings & version history',
    description:
      'Review automated checks for rules 1.1–3.3 alongside front/back pack crops and v1\u00A0→\u00A0v2 revisions.',
  },
  {
    index: '03',
    icon: ShieldCheck,
    title: 'Approve 5 gates & verify ledger',
    description:
      'Advance versions sequentially with no-self-approval guards and verify the SHA-256 hash chain.',
  },
]);

function VideoFacadeFrame({ video }) {
  const candidates = video.media.thumbnailUrls || [];
  const [candidateIndex, setCandidateIndex] = useState(0);
  const currentThumb = candidateIndex < candidates.length ? candidates[candidateIndex] : null;

  function advanceFallback() {
    setCandidateIndex((prev) => prev + 1);
  }

  return (
    <div className="relative aspect-video w-full overflow-hidden bg-zinc-950 ring-1 ring-inset ring-black/10 dark:ring-white/10">
      {currentThumb ? (
        <img
          src={currentThumb}
          alt=""
          loading="lazy"
          decoding="async"
          onLoad={(event) => {
            if (event.currentTarget.naturalWidth < MIN_VALID_THUMB_WIDTH) {
              advanceFallback();
            }
          }}
          onError={advanceFallback}
          className="h-full w-full scale-[1.01] object-cover transition-transform duration-300 ease-out group-hover:scale-[1.035]"
        />
      ) : (
        <div
          aria-hidden="true"
          className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-zinc-900 via-zinc-950 to-zinc-900 px-6 text-center"
        >
          <div className="bg-editorial-grid pointer-events-none absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_at_50%_50%,black_20%,transparent_80%)]" />
          <div className="relative flex flex-col items-center gap-2 text-zinc-400">
            <Film className="h-6 w-6 opacity-80" />
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em]">
              {video.badge}
            </span>
          </div>
        </div>
      )}

      {/* The overlay keeps the play control readable over bright thumbnails. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-black/15 to-black/10 transition-colors duration-200 group-hover:from-black/55 group-hover:via-black/25"
      />

      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center"
      >
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-zinc-950/75 text-white shadow-[0_10px_28px_rgba(0,0,0,0.45)] ring-1 ring-white/25 backdrop-blur-md transition-all duration-200 ease-out group-hover:scale-105 group-hover:bg-zinc-950/90 group-hover:ring-white/40">
          <Play className="ml-0.5 h-5 w-5 fill-current" />
        </span>
      </span>

      {video.duration && (
        <span className="pointer-events-none absolute bottom-2.5 right-2.5 rounded-md bg-zinc-950/80 px-2 py-0.5 font-mono text-[10px] font-semibold text-white tabular-nums ring-1 ring-white/15 backdrop-blur-sm">
          {video.duration}
        </span>
      )}
    </div>
  );
}

function WalkthroughFallback() {
  return (
    <div className="surface-showcase relative isolate overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-zinc-200/90 bg-surface-muted/65 px-4 py-2.5 sm:px-5 dark:border-line dark:bg-surface-muted/45">
        <span className="truncate font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-700 dark:text-ink-secondary">
          Live Evaluation Flow
        </span>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-zinc-300/90 bg-surface px-2.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-700 dark:border-line-strong/80 dark:bg-surface-elevated/80 dark:font-medium dark:text-ink-muted">
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400"
          />
          <span>5-Gate Preview</span>
        </span>
      </div>

      <div className="relative overflow-hidden bg-surface-muted/35 px-5 py-8 sm:px-8 sm:py-10 lg:px-10 dark:bg-surface/40">
        <div
          aria-hidden="true"
          className="bg-editorial-grid pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_50%_45%,black_15%,transparent_78%)]"
        />

        <div className="relative z-10 mx-auto max-w-4xl text-center">
          <h3 className="text-balance text-lg font-semibold tracking-[-0.02em] text-ink sm:text-2xl">
            Explore the live compliance workspace
          </h3>
          <p className="mx-auto mt-1.5 max-w-xl text-xs leading-relaxed text-zinc-600 sm:text-sm dark:text-ink-secondary">
            Walk through seeded packaging artworks end to end in three quick steps.
          </p>

          <ol className="mt-6 grid grid-cols-1 gap-3 text-left sm:mt-7 sm:grid-cols-3 sm:gap-4">
            {FALLBACK_STEPS.map((step) => {
              const Icon = step.icon;
              return (
                <li
                  key={step.index}
                  className="rounded-xl border border-zinc-300/90 bg-surface/95 p-4 shadow-sm backdrop-blur-sm transition-colors hover:border-zinc-400 dark:border-line dark:bg-surface-elevated/65 dark:shadow-card dark:hover:border-line-strong"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-300/80 bg-surface-muted/70 text-ink dark:border-line-strong/80 dark:bg-surface-elevated">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="font-mono text-[10px] font-semibold tracking-wider text-zinc-500 tabular-nums dark:text-ink-muted">
                      {step.index}
                    </span>
                  </div>
                  <div className="mt-3 text-sm font-semibold leading-snug text-ink">
                    {step.title}
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-ink-secondary">
                    {step.description}
                  </p>
                </li>
              );
            })}
          </ol>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200/90 bg-surface-muted/45 px-4 py-2 text-[11px] sm:px-5 dark:border-line dark:bg-surface-muted/25">
        <span className="inline-flex items-center gap-1.5 font-medium text-zinc-700 dark:text-ink-secondary">
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400"
          />
          <span>End-to-end packaging review workflow</span>
        </span>
        <span className="font-mono text-[10px] text-zinc-600 tabular-nums dark:text-ink-muted">
          Rules 1.1–3.3 · SHA-256 · v1 → v2
        </span>
      </div>
    </div>
  );
}

export function WalkthroughPlayer({ videos = [] }) {
  const [activeId, setActiveId] = useState(null);

  if (!videos.length) {
    return <WalkthroughFallback />;
  }

  return (
    <>
      {videos.length === 1 ? (
        <button
          type="button"
          onClick={() => setActiveId(videos[0].id)}
          aria-label={`Play ${videos[0].title}${videos[0].duration ? ` (${videos[0].duration})` : ''}`}
          className="surface-showcase group grid w-full grid-cols-1 overflow-hidden text-left transition-all duration-200 hover:border-zinc-400/90 focus-visible:outline-offset-4 md:grid-cols-12 dark:hover:border-line-strong"
        >
          <div className="md:col-span-6">
            <VideoFacadeFrame video={videos[0]} />
          </div>

          <div className="flex flex-col justify-between p-5 sm:p-6 lg:p-7 md:col-span-6">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-300/90 bg-surface-muted/75 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-700 dark:border-line-strong/80 dark:bg-surface-elevated/80 dark:text-ink-secondary">
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400"
                  />
                  <span>{videos[0].badge}</span>
                </span>
                <span className="font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-zinc-500 dark:text-ink-muted">
                  {videos[0].providerLabel}
                </span>
              </div>

              <h3 className="mt-4 text-lg font-semibold tracking-[-0.02em] text-ink sm:text-xl">
                {videos[0].title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-ink-secondary">
                {videos[0].description}
              </p>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200/85 pt-4 dark:border-line">
              <span className="font-mono text-[10px] font-medium text-zinc-500 tabular-nums dark:text-ink-muted">
                {videos[0].meta}
              </span>
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink">
                <span>{videos[0].ctaLabel}</span>
                <ArrowRight
                  className="h-4 w-4 text-zinc-500 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-ink dark:text-ink-muted"
                  aria-hidden="true"
                />
              </span>
            </div>
          </div>
        </button>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:gap-5">
          {videos.map((video) => (
            <button
              key={video.id}
              type="button"
              onClick={() => setActiveId(video.id)}
              aria-label={`Play ${video.badge}: ${video.title}${video.duration ? ` (${video.duration})` : ''}`}
              className="surface-showcase group flex h-full w-full flex-col overflow-hidden text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-zinc-400/90 focus-visible:outline-offset-4 dark:hover:border-line-strong"
            >
              <VideoFacadeFrame video={video} />

              <div className="flex flex-1 flex-col p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-semibold tracking-wider text-zinc-500 tabular-nums dark:text-ink-muted">
                      {video.index}
                    </span>
                    <span className="h-3 w-px bg-zinc-300 dark:bg-line-strong" aria-hidden="true" />
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-700 dark:text-ink-secondary">
                      {video.badge}
                    </span>
                  </div>
                  <span className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-500 dark:text-ink-muted">
                    {video.providerLabel}
                  </span>
                </div>

                <h3 className="mt-2.5 text-base font-semibold tracking-[-0.015em] text-ink">
                  {video.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-zinc-600 dark:text-ink-secondary">
                  {video.description}
                </p>

                <div className="mt-auto pt-4">
                  <div className="flex items-center justify-between gap-3 border-t border-zinc-200/80 pt-3.5 text-xs dark:border-line">
                    <span className="truncate font-mono text-[10px] text-zinc-500 tabular-nums dark:text-ink-muted">
                      {video.meta}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-ink">
                      <span>{video.ctaLabel}</span>
                      <ArrowRight
                        className="h-3.5 w-3.5 text-zinc-500 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-ink dark:text-ink-muted"
                        aria-hidden="true"
                      />
                    </span>
                  </div>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      <VideoTheaterModal
        videos={videos}
        activeId={activeId}
        onSelect={setActiveId}
        onClose={() => setActiveId(null)}
      />
    </>
  );
}
