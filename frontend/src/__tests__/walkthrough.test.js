import assert from 'node:assert/strict';
import test from 'node:test';
import {
  VIDEO_KINDS,
  buildWalkthroughVideos,
  normalizeDurationLabel,
  normalizeWalkthroughUrl,
} from '../lib/walkthrough.js';

test('normalizeWalkthroughUrl rejects empty, unsafe, and unsupported URLs', () => {
  assert.equal(normalizeWalkthroughUrl(''), null);
  assert.equal(normalizeWalkthroughUrl('   '), null);
  assert.equal(normalizeWalkthroughUrl(null), null);
  assert.equal(normalizeWalkthroughUrl(undefined), null);
  assert.equal(normalizeWalkthroughUrl('javascript:alert(1)'), null);
  assert.equal(normalizeWalkthroughUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(normalizeWalkthroughUrl('ftp://example.com/demo.mp4'), null);
  assert.equal(normalizeWalkthroughUrl('https://example.com/page'), null);
  assert.equal(normalizeWalkthroughUrl('https://youtube.com/watch?v=bad!id'), null);
  assert.equal(normalizeWalkthroughUrl('https://youtu.be/a'), null);
});

test('normalizeWalkthroughUrl normalizes all YouTube URL formats with thumbnails', () => {
  const expectedId = 'dQw4w9WgXcQ';
  const urls = [
    `https://youtu.be/${expectedId}?si=abc123`,
    `https://www.youtube.com/watch?v=${expectedId}&t=42s`,
    `https://m.youtube.com/watch?v=${expectedId}`,
    `https://www.youtube.com/embed/${expectedId}`,
    `https://www.youtube.com/shorts/${expectedId}`,
    `https://www.youtube-nocookie.com/embed/${expectedId}`,
  ];

  for (const url of urls) {
    const result = normalizeWalkthroughUrl(url);
    assert.ok(result, `expected valid descriptor for ${url}`);
    assert.equal(result.type, 'iframe');
    assert.equal(result.provider, 'youtube');
    assert.equal(result.videoId, expectedId);
    assert.equal(
      result.src,
      `https://www.youtube-nocookie.com/embed/${expectedId}?rel=0&modestbranding=1&playsinline=1`,
    );
    assert.equal(result.autoplaySrc, `${result.src}&autoplay=1`);
    assert.equal(result.watchUrl, `https://www.youtube.com/watch?v=${expectedId}`);
    assert.deepEqual(result.thumbnailUrls, [
      `https://i.ytimg.com/vi/${expectedId}/maxresdefault.jpg`,
      `https://i.ytimg.com/vi/${expectedId}/hqdefault.jpg`,
    ]);
  }
});

test('normalizeWalkthroughUrl normalizes Loom share/embed URLs', () => {
  const id = '1234567890abcdef12345678';
  const share = normalizeWalkthroughUrl(`https://www.loom.com/share/${id}?sid=xyz`);
  const embed = normalizeWalkthroughUrl(`https://loom.com/embed/${id}`);

  for (const result of [share, embed]) {
    assert.ok(result);
    assert.equal(result.type, 'iframe');
    assert.equal(result.provider, 'loom');
    assert.equal(result.videoId, id);
    assert.equal(result.src, `https://www.loom.com/embed/${id}`);
    assert.equal(result.autoplaySrc, `https://www.loom.com/embed/${id}?autoplay=1`);
    assert.equal(result.watchUrl, `https://www.loom.com/share/${id}`);
    assert.deepEqual(result.thumbnailUrls, []);
  }
});

test('normalizeWalkthroughUrl handles direct MP4/WebM streams', () => {
  const result = normalizeWalkthroughUrl('https://cdn.example.com/videos/demo.mp4');
  assert.ok(result);
  assert.equal(result.type, 'video');
  assert.equal(result.provider, 'direct');
  assert.equal(result.videoId, null);
  assert.equal(result.src, 'https://cdn.example.com/videos/demo.mp4');
  assert.equal(result.autoplaySrc, result.src);
  assert.equal(result.watchUrl, result.src);
  assert.deepEqual(result.thumbnailUrls, []);
});

test('normalizeDurationLabel accepts concise labels and rejects invalid values', () => {
  assert.equal(normalizeDurationLabel(' 1:45 '), '1:45');
  assert.equal(normalizeDurationLabel('6 min'), '6 min');
  assert.equal(normalizeDurationLabel(''), null);
  assert.equal(normalizeDurationLabel('   '), null);
  assert.equal(normalizeDurationLabel('<script>'), null);
  assert.equal(normalizeDurationLabel('a'.repeat(30)), null);
});

test('buildWalkthroughVideos handles 0, 1, and 2 configured videos in order', () => {
  assert.deepEqual(buildWalkthroughVideos(), []);

  const demoOnly = buildWalkthroughVideos({
    demoUrl: 'https://youtu.be/abcDEF_1234',
    demoDuration: '5:20',
  });
  assert.equal(demoOnly.length, 1);
  assert.equal(demoOnly[0].id, VIDEO_KINDS.DEMO);
  assert.equal(demoOnly[0].duration, '5:20');
  assert.equal(demoOnly[0].providerLabel, 'YouTube');

  const both = buildWalkthroughVideos({
    introUrl: 'https://youtu.be/introID_123',
    introDuration: '1:15',
    demoUrl: 'https://youtu.be/demoID_5678',
    demoDuration: 'invalid<>',
  });
  assert.equal(both.length, 2);
  assert.equal(both[0].id, VIDEO_KINDS.INTRO);
  assert.equal(both[0].duration, '1:15');
  assert.equal(both[1].id, VIDEO_KINDS.DEMO);
  assert.equal(both[1].duration, null);
});
