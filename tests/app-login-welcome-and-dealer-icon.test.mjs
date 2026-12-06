import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
test('saved role logins use ordinary website authentication', () => {
  for (const root of ['dealer', 'owner-app', 'middleman']) {
    const page = read('app/' + root + '/login/page.tsx');
    assert.match(page, /redirect\('\/auth\?returnTo=%2Fworkspace#login'\)/);
  }
});

test('the website supplies both standard install sizes and a dedicated maskable icon', () => {
  const manifest = JSON.parse(read('public/manifest.webmanifest'));
  const standard = manifest.icons.filter(icon => (icon.purpose ?? 'any') === 'any');
  assert.deepEqual(standard.map(icon => icon.sizes), ['192x192', '512x512']);
  const maskable = manifest.icons.find(icon => icon.purpose === 'maskable');
  assert.equal(maskable?.sizes, '512x512');
  assert.ok(standard.every(icon => icon.src !== maskable.src));
  for (const icon of manifest.icons) {
    const bytes = readFileSync(new URL('../public' + icon.src, import.meta.url));
    assert.equal(bytes.readUInt32BE(16) + 'x' + bytes.readUInt32BE(20), icon.sizes);
  }
});
