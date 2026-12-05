import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const layout = read('app/layout.tsx');
const homePage = read('app/home-hero-experience.tsx');
const aboutPage = read('app/about-us/page.tsx');
const footer = read('components/AppFooter.tsx');
const publicBrandSources = [layout, homePage, aboutPage, footer].join('\n');

test('uses the atASSET name in browser and social metadata', () => {
  assert.match(layout, /atASSET \| Asset Intelligence, Management & Pricing/);
  assert.match(layout, /applicationName: 'atASSET'/);
  assert.match(layout, /openGraph:[\s\S]*?title: brandTitle[\s\S]*?description: brandDescription/);
  assert.match(layout, /twitter:[\s\S]*?title: brandTitle[\s\S]*?description: brandDescription/);
});

test('uses the brand consistently on core public pages', () => {
  assert.match(homePage, /atASSET asset management software built for South Africa/);
  assert.match(aboutPage, /founder of atASSET/);
  assert.match(footer, /atASSET\. All rights reserved/);
});

test('removes the retired agricultural and industrial pricing expansion', () => {
  assert.doesNotMatch(publicBrandSources, /Agricultural & Industrial Machinery Pricing/i);
  assert.doesNotMatch(publicBrandSources, /Asset management for South Africa/i);
});
