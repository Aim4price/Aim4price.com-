import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const ownerLogin = read('app/owner-app/login/owner-app-login-client.tsx');
const dealerLogin = read('app/dealer/login/dealer-login-client.tsx');
const ownerRoute = read('app/api/owner-app/login/route.ts');
const dealerRoute = read('app/api/dealer/login/route.ts');
const welcome = read('components/AppLoginWelcome.tsx');
test('Manager and Dealer apps show the authenticated user and company logo before redirecting', () => {
  for (const client of [ownerLogin, dealerLogin]) {
    assert.match(client, /<AppLoginWelcome \{\.\.\.welcome\} \/>/);
    assert.match(client, /setWelcome\(\{/);
    assert.match(client, /window\.setTimeout\(\(\) => window\.location\.replace\(redirectTo\), 1400\)/);
  }

  for (const route of [ownerRoute, dealerRoute]) {
    assert.match(route, /welcome: \{/);
    assert.match(route, /companyName: profile\.businessName \|\| profile\.displayName \|\| profile\.name \|\| 'atASSET'/);
    assert.match(route, /logoUrl: profile\.logoUrl \|\| '\/icon\.png'/);
  }

  assert.match(welcome, />Welcome<\/span>/);
  assert.match(welcome, /<h1>\{displayName\}<\/h1>/);
  assert.match(welcome, /src=\{logoUrl \|\| '\/icon\.png'\}/);
});

test('the website supplies the install icons in both required sizes', () => {
  const manifest = JSON.parse(read('public/manifest.webmanifest'));
  assert.deepEqual(manifest.icons.map(icon => icon.sizes), ['192x192', '512x512']);
  for (const icon of manifest.icons) {
    const bytes = readFileSync(new URL('../public' + icon.src, import.meta.url));
    assert.equal(bytes.readUInt32BE(16), Number(icon.sizes.split('x')[0]));
  }
});
