const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{6,20}$/;
const LOOM_ID_RE = /^[A-Za-z0-9]{12,64}$/;
const DIRECT_VIDEO_EXT_RE = /\.(mp4|webm)$/i;

/**
 * Safely normalizes YouTube, Loom, or direct .mp4/.webm URLs into an embeddable
 * descriptor for the landing page walkthrough frame. Returns null for empty,
 * invalid, or unsupported URLs so callers can render the editorial fallback.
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
      return {
        type: 'iframe',
        provider: 'youtube',
        src: `https://www.youtube-nocookie.com/embed/${id}?rel=0`,
      };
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
      return {
        type: 'iframe',
        provider: 'youtube',
        src: `https://www.youtube-nocookie.com/embed/${id}?rel=0`,
      };
    }
    return null;
  }

  // Loom (share/ -> embed/, or existing embed/)
  if (host === 'loom.com' || host === 'www.loom.com') {
    if (path.startsWith('/share/') || path.startsWith('/embed/')) {
      const id = path.split('/')[2] || null;
      if (id && LOOM_ID_RE.test(id)) {
        return {
          type: 'iframe',
          provider: 'loom',
          src: `https://www.loom.com/embed/${id}`,
        };
      }
    }
    return null;
  }

  // Direct MP4 / WebM video stream
  if (DIRECT_VIDEO_EXT_RE.test(path)) {
    return {
      type: 'video',
      provider: 'direct',
      src: parsed.toString(),
    };
  }

  return null;
}
