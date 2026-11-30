import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('Marketplace entry uses concise Aim4price wording', async () => {
  const source = await read('app/marketplace/page.tsx');

  assert.match(source, /Explore assets on Aim4price/);
  assert.match(source, /Discover owner-approved assets or browse machinery currently listed for sale/);
  assert.doesNotMatch(source, /Choose an option/);
  assert.doesNotMatch(source, /Choose where you want to go/);
});

test('Marketplace choices use the Workspace tiles, destinations and audience previews', async () => {
  const source = await read('app/marketplace/page.tsx');
  assert.match(source, /<WorkspaceTile label="Discovery" href="\/asset-discovery" topic="discovery" screenshot=\{screenshots.discovery\}/);
  assert.match(source, /<WorkspaceTile label="Marketplace" href="\/marketplace\/browse" topic="marketplace" screenshot=\{screenshots.marketplace\}/);
  assert.match(source, /hoverAudience\(await getAccountProfile\(session.user\)\)/);
  assert.match(source, /className=\{styles.grid\}/);
  assert.doesNotMatch(source, /<video/);
});

test('Get Estimate sector cards keep their wording bottom-aligned', async () => {
  const css = await read('app/valuation/page.module.css');
  const rules = [...css.matchAll(/\.sectorBigCardContent\s*\{([^}]*)\}/g)].map(match => match[1]);
  assert.ok(rules.some(rule => /justify-content:\s*flex-end/.test(rule)));
  assert.ok(rules.every(rule => !/justify-content:\s*space-between/.test(rule)));
});
