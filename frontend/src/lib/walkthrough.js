const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{6,20}$/;
const LOOM_ID_RE = /^[A-Za-z0-9]{12,64}$/;
const DIRECT_VIDEO_EXT_RE = /\.(mp4|webm)$/i;
const DURATION_LABEL_RE = /^[0-9A-Za-z:.\s-]{1,16}$/;

export const VIDEO_KINDS = Object.freeze({
  INTRO: 'intro',
  DEMO: 'demo',
});

export const PROVIDER_LABELS = Object.freeze({
  youtube: 'YouTube',
  loom: 'Loom',
  direct: 'Video',
});

const VIDEO_PRESETS = Object.freeze({
  [VIDEO_KINDS.INTRO]: Object.freeze({
    id: VIDEO_KINDS.INTRO,
    index: '01',
    badge: 'Intro',
    shortLabel: 'Intro',
    title: 'Quick Introduction',
    description: 'Brief personal intro by Shaikh Mohammed Usman for the Pilgrim AI Intern Challenge (Track 03).',
    ctaLabel: 'Watch intro',
    meta: 'Personal intro · Track 03',
  }),
  [VIDEO_KINDS.DEMO]: Object.freeze({
    id: VIDEO_KINDS.DEMO,
    index: '02',
    badge: 'Live Demo',
    shortLabel: 'Demo',
    title: 'Live App Walkthrough',
    description:
      'AI vision/OCR extraction, Rules 1.1–3.3 checks, v1 → v2 revisions, 5-step approval, and SHA-256 audit verification.',
    ctaLabel: 'Watch demo',
    meta: 'AI Vision · Rules 1.1–3.3 · SHA-256',
  }),
});

/**
 * Returns a trimmed, safe duration badge string (e.g. "1:45" or "6 min"),
 * or null when empty or invalid.
 */
export function normalizeDurationLabel(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || !DURATION_LABEL_RE.test(trimmed)) return null;
  return trimmed;
}

/**
 * Safely normalizes YouTube, Loom, or direct .mp4/.webm URLs into an embeddable
 * descriptor containing privacy-enhanced embed URLs, autoplay URLs, canonical
 * watch links, and progressive thumbnail candidates. Returns null for empty,
 * invalid, or unsupported URLs.
 */
export function normalizeWalkthroughUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname;

  // YouTube (youtu.be, watch?v=, embed/, shorts/)
  if (host === 'youtu.be') {
    const id = path.slice(1).split('/')[0];
    if (YOUTUBE_ID_RE.test(id)) {
      return buildYouTubeDescriptor(id);
    }
    return null;
  }

  if (
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'youtube-nocookie.com' ||
    host === 'www.youtube-nocookie.com'
  ) {
    let id = null;
    if (path === '/watch') {
      id = parsed.searchParams.get('v');
    } else if (path.startsWith('/embed/') || path.startsWith('/shorts/')) {
      id = path.split('/')[2] || null;
    }
    if (id && YOUTUBE_ID_RE.test(id)) {
      return buildYouTubeDescriptor(id);
    }
    return null;
  }

  // Loom (share/ -> embed/, or existing embed/)
  if (host === 'loom.com' || host === 'www.loom.com') {
    if (path.startsWith('/share/') || path.startsWith('/embed/')) {
      const id = path.split('/')[2] || null;
      if (id && LOOM_ID_RE.test(id)) {
        const embedBase = `https://www.loom.com/embed/${id}`;
        return {
          type: 'iframe',
          provider: 'loom',
          videoId: id,
          src: embedBase,
          autoplaySrc: `${embedBase}?autoplay=1`,
          watchUrl: `https://www.loom.com/share/${id}`,
          thumbnailUrls: [],
        };
      }
    }
    return null;
  }

  // Direct MP4 / WebM video stream
  if (DIRECT_VIDEO_EXT_RE.test(path)) {
    const safeUrl = parsed.toString();
    return {
      type: 'video',
      provider: 'direct',
      videoId: null,
      src: safeUrl,
      autoplaySrc: safeUrl,
      watchUrl: safeUrl,
      thumbnailUrls: [],
    };
  }

  return null;
}

function buildYouTubeDescriptor(id) {
  const base = `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1&playsinline=1`;
  return {
    type: 'iframe',
    provider: 'youtube',
    videoId: id,
    src: base,
    autoplaySrc: `${base}&autoplay=1`,
    watchUrl: `https://www.youtube.com/watch?v=${id}`,
    thumbnailUrls: [
      `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`,
      `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    ],
  };
}

/**
 * Builds the ordered walkthrough playlist from environment-provided URLs
 * and optional duration strings. Entries with invalid/empty URLs are omitted.
 */
export function buildWalkthroughVideos({
  introUrl,
  introDuration,
  demoUrl,
  demoDuration,
} = {}) {
  const candidates = [
    { kind: VIDEO_KINDS.INTRO, url: introUrl, duration: introDuration },
    { kind: VIDEO_KINDS.DEMO, url: demoUrl, duration: demoDuration },
  ];

  const videos = [];
  for (const candidate of candidates) {
    const media = normalizeWalkthroughUrl(candidate.url);
    if (!media) continue;
    const preset = VIDEO_PRESETS[candidate.kind];
    videos.push({
      ...preset,
      duration: normalizeDurationLabel(candidate.duration),
      providerLabel: PROVIDER_LABELS[media.provider] || 'Video',
      media,
    });
  }

  return videos;
}
