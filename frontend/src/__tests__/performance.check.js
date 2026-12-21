import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import test from 'node:test';

const DIST = new URL('../../dist/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('.vite/manifest.json', DIST), 'utf8'));
const INITIAL_JS_GZIP_BUDGET_BYTES = 75 * 1024;

function initialChunks(key, visited = new Set()) {
  if (visited.has(key)) return visited;
  visited.add(key);
  for (const dependency of manifest[key].imports || []) {
    initialChunks(dependency, visited);
  }
  return visited;
}

const entryKey = Object.keys(manifest).find((key) => manifest[key].isEntry);
const initialKeys = initialChunks(entryKey);

test('landing JavaScript stays within its compressed download budget', () => {
  let bytes = 0;
  for (const key of initialKeys) {
    bytes += gzipSync(readFileSync(new URL(manifest[key].file, DIST))).length;
  }
  assert.ok(bytes <= INITIAL_JS_GZIP_BUDGET_BYTES,
    `Initial JavaScript is ${bytes} gzip bytes; budget is ${INITIAL_JS_GZIP_BUDGET_BYTES}`);
});

test('workspace pages are available as deferred chunks, outside the initial dependency graph', () => {
  const pages = ['LoginPage', 'QueuePage', 'ArtworkDetailPage', 'AuditTrailPage'];
  for (const page of pages) {
    const key = `src/pages/${page}.jsx`;
    assert.ok(manifest[key]?.isDynamicEntry, `${page} must remain independently loadable`);
    assert.ok(!initialKeys.has(key), `${page} must not block the landing page`);
    assert.ok(readFileSync(new URL(manifest[key].file, DIST)).length > 0);
  }
});

test('the production font stylesheet does not block screen rendering', () => {
  const html = readFileSync(new URL('index.html', DIST), 'utf8');
  const fontLink = html.match(/<link\b[^>]*href="https:\/\/fonts\.googleapis\.com\/css[^>]*>/)?.[0];
  assert.ok(fontLink, 'Font stylesheet is present');
  assert.match(fontLink, /media="print"/);
  assert.match(fontLink, /onload="this\.media='all'"/);
});
