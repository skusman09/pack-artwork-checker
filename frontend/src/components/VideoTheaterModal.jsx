import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, Loader2, X } from 'lucide-react';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])';

export function VideoTheaterModal({ videos, activeId, onSelect, onClose }) {
  const titleId = useId();
  const dialogRef = useRef(null);
  const closeButtonRef = useRef(null);
  const previousFocusRef = useRef(null);
  const tabRefs = useRef(new Map());

  const activeIndex = useMemo(() => {
    if (!activeId || !Array.isArray(videos)) return -1;
    return videos.findIndex((item) => item.id === activeId);
  }, [videos, activeId]);

  const activeVideo = activeIndex >= 0 ? videos[activeIndex] : null;
  const isOpen = Boolean(activeVideo);
  const hasMultiple = Array.isArray(videos) && videos.length > 1;
  const [isPlayerLoaded, setIsPlayerLoaded] = useState(false);

  // Reset loading state when opening or switching between Intro and Full Demo.
  useEffect(() => {
    setIsPlayerLoaded(false);
  }, [activeVideo?.id]);

  // Lock body scroll and save/restore trigger focus while the theater is open.
  useEffect(() => {
    if (!isOpen) return undefined;

    previousFocusRef.current = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const rafId = window.requestAnimationFrame(() => {
      closeButtonRef.current?.focus();
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      document.body.style.overflow = prevOverflow;
      if (previousFocusRef.current instanceof HTMLElement) {
        previousFocusRef.current.focus();
      }
      previousFocusRef.current = null;
    };
  }, [isOpen]);

  // Handle Escape and constrain Tab focus inside the dialog.
  useEffect(() => {
    if (!isOpen) return undefined;

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(
        dialogRef.current.querySelectorAll(FOCUSABLE_SELECTOR),
      );
      if (!focusable.length) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  function handleTabKeyDown(event, index) {
    if (!hasMultiple) return;
    let nextIndex = -1;
    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % videos.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + videos.length) % videos.length;
    }
    if (nextIndex < 0) return;

    event.preventDefault();
    const nextVideo = videos[nextIndex];
    onSelect(nextVideo.id);
    tabRefs.current.get(nextVideo.id)?.focus();
  }

  if (!isOpen) return null;

  const { media } = activeVideo;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex animate-fade-in items-center justify-center bg-zinc-950/80 p-3 backdrop-blur-sm sm:p-6"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-[min(56rem,calc((100dvh-10.5rem)*16/9))] overflow-hidden rounded-2xl border border-zinc-300/80 bg-surface shadow-[0_28px_80px_-20px_rgba(0,0,0,0.65)] dark:border-line-strong/80 dark:bg-surface dark:ring-1 dark:ring-white/[0.06]"
      >
        <div className="flex items-center justify-between gap-3 border-b border-zinc-200/90 bg-surface-muted/60 px-3.5 py-2.5 sm:px-5 dark:border-line dark:bg-surface-muted/40">
          <div className="flex min-w-0 items-center gap-3">
            {hasMultiple ? (
              <div
                role="tablist"
                aria-label="Select walkthrough video"
                className="inline-flex rounded-lg border border-zinc-300/90 bg-surface p-0.5 dark:border-line-strong/80 dark:bg-canvas/70"
              >
                {videos.map((video, index) => {
                  const isActive = video.id === activeVideo.id;
                  return (
                    <button
                      key={video.id}
                      ref={(node) => {
                        if (node) tabRefs.current.set(video.id, node);
                        else tabRefs.current.delete(video.id);
                      }}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      tabIndex={isActive ? 0 : -1}
                      onClick={() => onSelect(video.id)}
                      onKeyDown={(event) => handleTabKeyDown(event, index)}
                      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors sm:px-3 ${
                        isActive
                          ? 'bg-accent text-accent-fg shadow-sm'
                          : 'text-zinc-600 hover:text-ink dark:text-ink-secondary dark:hover:text-ink'
                      }`}
                    >
                      <span>{video.shortLabel}</span>
                      {video.duration && (
                        <span
                          className={`hidden font-mono text-[10px] tabular-nums sm:inline ${
                            isActive
                              ? 'text-accent-fg/75'
                              : 'text-zinc-500 dark:text-ink-muted'
                          }`}
                        >
                          {video.duration}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex min-w-0 items-center gap-2">
                <span className="inline-flex shrink-0 items-center rounded-full border border-zinc-300/90 bg-surface px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-zinc-700 dark:border-line-strong/80 dark:bg-surface-elevated/80 dark:text-ink-secondary">
                  {activeVideo.badge}
                </span>
                <span
                  id={titleId}
                  className="truncate text-sm font-semibold tracking-tight text-ink"
                >
                  {activeVideo.title}
                </span>
              </div>
            )}

            {hasMultiple && (
              <h2
                id={titleId}
                className="hidden truncate text-xs font-medium text-zinc-600 md:block dark:text-ink-secondary"
              >
                {activeVideo.title}
              </h2>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <a
              href={media.watchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-transparent px-2.5 text-xs font-medium text-zinc-600 transition-colors hover:border-zinc-300/80 hover:bg-surface hover:text-ink dark:text-ink-secondary dark:hover:border-line-strong/80 dark:hover:bg-surface-elevated dark:hover:text-ink"
              title={`Open on ${activeVideo.providerLabel}`}
            >
              <span className="hidden sm:inline">{activeVideo.providerLabel}</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </a>

            <button
              ref={closeButtonRef}
              type="button"
              onClick={onClose}
              aria-label="Close video player"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-300/85 bg-surface text-zinc-700 transition-colors hover:border-zinc-400 hover:bg-surface-muted hover:text-ink dark:border-line-strong/80 dark:bg-surface-elevated/70 dark:text-ink-secondary dark:hover:bg-surface-muted dark:hover:text-ink"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="relative aspect-video w-full overflow-hidden bg-zinc-950">
          {!isPlayerLoaded && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-zinc-950 text-zinc-400"
            >
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="font-mono text-[10px] font-medium uppercase tracking-[0.14em]">
                Loading {activeVideo.providerLabel}
              </span>
            </div>
          )}

          {media.type === 'iframe' ? (
            <iframe
              key={activeVideo.id}
              src={media.autoplaySrc}
              title={`PackGuard — ${activeVideo.title}`}
              onLoad={() => setIsPlayerLoaded(true)}
              className={`relative z-10 block h-full w-full border-0 transition-opacity duration-200 ${
                isPlayerLoaded ? 'opacity-100' : 'opacity-0'
              }`}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          ) : (
            <video
              key={activeVideo.id}
              src={media.autoplaySrc}
              controls
              autoPlay
              playsInline
              onLoadedData={() => setIsPlayerLoaded(true)}
              className={`relative z-10 block h-full w-full object-contain transition-opacity duration-200 ${
                isPlayerLoaded ? 'opacity-100' : 'opacity-0'
              }`}
            >
              Your browser does not support embedded walkthrough playback.
            </video>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-zinc-200/90 bg-surface-muted/40 px-4 py-2.5 text-[11px] sm:px-5 dark:border-line dark:bg-surface-muted/25">
          <p className="truncate text-zinc-600 dark:text-ink-secondary">
            {activeVideo.description}
          </p>
          <span className="hidden shrink-0 items-center gap-1.5 font-mono text-[10px] text-zinc-500 sm:inline-flex dark:text-ink-muted">
            <kbd className="rounded border border-zinc-300/90 bg-surface px-1.5 py-0.5 text-[9px] font-semibold text-zinc-600 dark:border-line-strong dark:bg-surface-elevated dark:text-ink-secondary">
              Esc
            </kbd>
            <span>to close</span>
          </span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
