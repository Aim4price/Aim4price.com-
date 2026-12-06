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

test('the website supplies the install icons in both required sizes', () => {
  const manifest = JSON.parse(read('public/manifest.webmanifest'));
  assert.deepEqual(manifest.icons.map(icon => icon.sizes), ['192x192', '512x512']);
  for (const icon of manifest.icons) {
    const bytes = readFileSync(new URL('../public' + icon.src, import.meta.url));
    assert.equal(bytes.readUInt32BE(16), Number(icon.sizes.split('x')[0]));
  }
});
