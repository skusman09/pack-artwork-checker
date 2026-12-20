import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ExternalLink,
  Maximize2,
  Minus,
  Plus,
  User,
  X,
} from 'lucide-react';
import { formatTimestamp } from '../lib/format';
import { CopyableHash } from './ui/CopyableHash';

const PANEL_MODES = [
  { id: 'FULL', label: 'Full Pack' },
  { id: 'FRONT', label: 'Front' },
  { id: 'BACK', label: 'Back' },
];

const ZOOM_PRESETS = ['FIT', 100, 150, 200];
const ZOOM_STEPS = [100, 125, 150, 175, 200, 250];

function stepZoom(current, direction) {
  const numeric = current === 'FIT' ? 100 : current;
  if (direction === 'in') {
    return ZOOM_STEPS.find((z) => z > numeric) ?? ZOOM_STEPS[ZOOM_STEPS.length - 1];
  }
  const lower = [...ZOOM_STEPS].reverse().find((z) => z < numeric);
  return lower ?? 'FIT';
}

function ImageCanvas({ imageUrl, altText, panelMode, zoom, expanded = false }) {
  const isFit = zoom === 'FIT';
  const scaleWidth = isFit ? '100%' : `${zoom}%`;

  if (panelMode !== 'FULL') {
    return (
      <div
        className={`relative overflow-auto bg-surface-muted p-4 ${
          expanded ? 'h-full w-full' : 'max-h-[540px] min-h-[380px]'
        }`}
      >
        <div
          className="mx-auto overflow-hidden rounded-lg border border-line bg-white shadow-card"
          style={{ width: isFit ? '100%' : scaleWidth, minWidth: isFit ? undefined : scaleWidth }}
        >
          <div className="relative aspect-[4/5] w-full overflow-hidden bg-white">
            <img
              src={imageUrl}
              alt={altText}
              className="absolute top-0 h-full w-[200%] max-w-none object-contain"
              style={{ left: panelMode === 'FRONT' ? '0%' : '-100%' }}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`overflow-auto bg-surface-muted p-4 ${
        expanded ? 'h-full w-full' : 'max-h-[540px] min-h-[380px]'
      }`}
    >
      <div
        className="mx-auto rounded-lg border border-line bg-white shadow-card overflow-hidden"
        style={{ width: isFit ? '100%' : scaleWidth, minWidth: isFit ? undefined : scaleWidth }}
      >
        <img
          src={imageUrl}
          alt={altText}
          className="block h-auto w-full object-contain"
        />
      </div>
    </div>
  );
}

function ZoomToolbar({
  panelMode,
  onPanelMode,
  zoom,
  onZoom,
  onOpenLightbox,
  imageUrl,
  isLightbox = false,
  onCloseLightbox,
}) {
  return (
    <div className="flex flex-col gap-2 border-b border-line bg-surface px-3 py-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-4">
      {/* Panel selector */}
      <div className="inline-flex w-fit max-w-full items-center rounded-lg border border-line bg-surface-muted p-0.5">
        {PANEL_MODES.map((mode) => {
          const active = panelMode === mode.id;
          return (
            <button
              key={mode.id}
              type="button"
              onClick={() => onPanelMode(mode.id)}
              className={`min-h-[34px] rounded-md px-2.5 py-1 text-xs font-medium transition-colors sm:min-h-0 ${
                active
                  ? 'bg-surface text-ink shadow-card'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              {mode.label}
            </button>
          );
        })}
      </div>

      {/* Zoom controls */}
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="inline-flex max-w-full items-center overflow-x-auto rounded-lg border border-line bg-surface-muted p-0.5">
          <button
            type="button"
            onClick={() => onZoom(stepZoom(zoom, 'out'))}
            disabled={zoom === 'FIT'}
            className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-md p-1 text-ink-secondary transition-colors hover:bg-surface hover:text-ink disabled:opacity-40 sm:min-h-0 sm:min-w-0"
            aria-label="Zoom out"
            title="Zoom out"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>

          {ZOOM_PRESETS.map((preset) => {
            const active = zoom === preset;
            return (
              <button
                key={String(preset)}
                type="button"
                onClick={() => onZoom(preset)}
                className={`min-h-[32px] shrink-0 rounded-md px-2 py-1 text-[11px] font-semibold tabular-nums transition-colors sm:min-h-0 ${
                  active
                    ? 'bg-accent text-accent-fg'
                    : 'text-ink-secondary hover:bg-surface hover:text-ink'
                }`}
              >
                {preset === 'FIT' ? 'Fit' : `${preset}%`}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => onZoom(stepZoom(zoom, 'in'))}
            disabled={zoom === ZOOM_STEPS[ZOOM_STEPS.length - 1]}
            className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-md p-1 text-ink-secondary transition-colors hover:bg-surface hover:text-ink disabled:opacity-40 sm:min-h-0 sm:min-w-0"
            aria-label="Zoom in"
            title="Zoom in"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        {!isLightbox && (
          <>
            <button
              type="button"
              onClick={onOpenLightbox}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary transition-colors hover:border-line-strong hover:bg-surface-muted hover:text-ink sm:h-7 sm:w-7"
              title="Open full-screen lightbox"
              aria-label="Open full-screen lightbox"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
            <a
              href={imageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary transition-colors hover:border-line-strong hover:bg-surface-muted hover:text-ink sm:h-7 sm:w-7"
              title="Open original image in new tab"
              aria-label="Open original image in new tab"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </>
        )}

        {isLightbox && (
          <button
            type="button"
            onClick={onCloseLightbox}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink sm:min-h-0"
            aria-label="Close full-screen preview"
          >
            <X className="h-3.5 w-3.5" />
            Close
          </button>
        )}
      </div>
    </div>
  );
}

export function ArtworkImageViewer({
  imageUrl,
  artworkCode,
  versionNumber,
  uploadedByName,
  createdAt,
  fileSha256,
}) {
  const [panelMode, setPanelMode] = useState('FULL');
  const [zoom, setZoom] = useState('FIT');
  const [lightboxOpen, setLightboxOpen] = useState(false);

  // Close Lightbox on Escape and lock background scroll while open.
  useEffect(() => {
    if (!lightboxOpen) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setLightboxOpen(false);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [lightboxOpen]);

  const altText = `${artworkCode} v${versionNumber}${panelMode === 'FULL' ? '' : ` ${panelMode} panel`}`;

  return (
    <>
      <div className="surface-card overflow-hidden">
        <ZoomToolbar
          panelMode={panelMode}
          onPanelMode={setPanelMode}
          zoom={zoom}
          onZoom={setZoom}
          onOpenLightbox={() => setLightboxOpen(true)}
          imageUrl={imageUrl}
        />

        <ImageCanvas
          imageUrl={imageUrl}
          altText={altText}
          panelMode={panelMode}
          zoom={zoom}
        />

        {/* Compact metadata strip */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line bg-surface-muted/45 px-3 py-2.5 text-[11px] text-ink-secondary sm:px-4">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="inline-flex shrink-0 items-center rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink tabular-nums">
              v{versionNumber}
            </span>
            <span className="inline-flex min-w-0 items-center gap-1">
              <User className="h-3 w-3 shrink-0 text-ink-muted" />
              <span className="truncate font-medium text-ink">{uploadedByName}</span>
            </span>
          </div>

          <span className="shrink-0 tabular-nums text-ink-muted">
            {formatTimestamp(createdAt)}
          </span>

          <div className="flex min-w-0 max-w-full items-center gap-1">
            <span className="shrink-0 text-ink-muted">SHA-256:</span>
            <CopyableHash
              value={fileSha256}
              label="SHA-256 checksum"
              start={8}
              end={6}
              className="text-[11px] text-ink"
            />
          </div>
        </div>
      </div>

      {/* Full-screen Lightbox rendered via portal above app shell stacking contexts */}
      {lightboxOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex flex-col bg-black/80 p-2 backdrop-blur-sm sm:p-6 animate-fade-in"
            role="dialog"
            aria-modal="true"
            aria-label={`${artworkCode} v${versionNumber} full-screen preview`}
            onClick={() => setLightboxOpen(false)}
          >
            <div
              className="mx-auto flex h-full max-h-[100dvh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-popover"
              onClick={(event) => event.stopPropagation()}
            >
              <ZoomToolbar
                panelMode={panelMode}
                onPanelMode={setPanelMode}
                zoom={zoom}
                onZoom={setZoom}
                imageUrl={imageUrl}
                isLightbox
                onCloseLightbox={() => setLightboxOpen(false)}
              />
              <div className="min-h-0 flex-1">
                <ImageCanvas
                  imageUrl={imageUrl}
                  altText={altText}
                  panelMode={panelMode}
                  zoom={zoom}
                  expanded
                />
              </div>
              <div className="flex items-center justify-between border-t border-line bg-surface px-4 py-2 text-[11px] text-ink-muted">
                <span className="font-mono font-medium text-ink">
                  {artworkCode} · v{versionNumber}
                </span>
                <span>Press Esc to close</span>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
