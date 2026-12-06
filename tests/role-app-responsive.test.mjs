import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('home-screen installs follow the website viewport in either orientation', async () => {
  const manifest = JSON.parse(await readFile('public/manifest.webmanifest', 'utf8'));
  const layout = await readFile('app/layout.tsx', 'utf8');
  assert.equal(manifest.orientation ?? 'any', 'any');
  assert.equal(manifest.display, 'standalone');
  assert.match(layout, /width:\s*['"]device-width['"]/);
  assert.match(layout, /userScalable:\s*true/);
});
