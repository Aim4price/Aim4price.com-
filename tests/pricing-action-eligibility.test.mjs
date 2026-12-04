import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import loadTs from './helpers/load-ts.cjs';

const { canRefreshAssetEstimate: refresh, canProjectFuturePrice: project, getProjectionUnavailableReason: reason, canCalculateMarketPrice: market } = loadTs('lib/asset-pricing-eligibility.ts');
const asset = (overrides = {}) => ({ valuationRunId: 12, selectedMethod: 'aim4price', kind: 'equipment', yearModel: 2022, condition: 'good', replacementPriceExVat: 500000, powerKw: null, tractorType: '', specsJson: {}, ...overrides });
test('Basic hours and km use the supported usage calculation without Advanced tractor details', () => {
  for (const kind of ['equipment', 'tractor', 'vehicle']) {
    for (const usage_metric of ['hours', 'km']) {
      const a = asset({ kind, specsJson: { basic_catalogue_release: 'basic_ballpark_20260907_v1', basic_usage_basis: 'reading', usage_metric } });
      assert.equal(project(a), true);
      assert.equal(refresh(a), true);
    }
  }
});
test('manual and unlinked values are ineligible when the estimate cannot be recovered', () => {
  for (const overrides of [{ selectedMethod: 'manual' }, { valuationRunId: null }, { valuationRunId: undefined }, { valuationRunId: 0 }]) {
    const a = asset(overrides);
    assert.equal(refresh(a), false);
    assert.equal(project(a), false);
    assert.match(reason(a), /Save an Aim4price estimate|Add the current usage|Add the equipment family/);
  }
});
test('missing Basic inputs explain why projection is unavailable', () => {
  const a = asset({ specsJson: { basic_catalogue_release: 'basic_ballpark_20260907_v1' } });
  assert.equal(reason({ ...a, replacementPriceExVat: 0 }), 'Add a replacement price.');
  assert.equal(reason({ ...a, yearModel: null }), 'Add the year model.');
});
test('percentage assets permit zero worked and explain missing inputs', () => {
  const a = asset({ yearModel: null, lifeWorkedPercent: 0, specsJson: { basic_usage_basis: 'percent' } });
  assert.equal(project(a), true);
  assert.equal(reason({ ...a, lifeWorkedPercent: null }), 'Add the lifetime worked percentage.');
  assert.equal(reason({ ...a, condition: '' }), 'Add the asset condition.');
});
test('Advanced tractors still require their own specifications', () => {
  const a = asset({ kind: 'tractor' });
  assert.equal(reason(a), 'Add the tractor power in kW.');
  assert.equal(reason({ ...a, powerKw: 90 }), 'Add the tractor type.');
  assert.equal(project({ ...a, powerKw: 90, tractorType: 'utility' }), true);
});
test('Motor is checked before incidental tractor-like metadata', () => {
  assert.equal(project(asset({ kind: 'vehicle', drive: '4WD' })), true);
});
test('unsupported Advanced equipment remains clearly identified', () => {
  assert.match(reason(asset()), /not yet supported/);
  assert.equal(refresh(asset()), true);
});
test('manual buildings have no pricing calculations, while valued tractors have all three', () => {
  const building = asset({ kind: 'property', selectedMethod: 'manual', value: 300000, specsJson: { propertyAssetSubtype: 'building_structure' } });
  const tractor = asset({ kind: 'tractor', tractorType: 'utility', powerKw: 80, value: 350000 });
  assert.deepEqual([refresh(building), project(building), market(building)], [false, false, false]);
  assert.deepEqual([refresh(tractor), project(tractor), market(tractor)], [true, true, true]);
});

test('market pricing uses its own asset type and value requirements', () => {
  const manual = asset({ selectedMethod: 'manual', value: 80000 });
  assert.deepEqual([refresh(manual), project(manual), market(manual)], [false, false, true]);
  for (const value of [0, -1, NaN, Infinity, 1e12 + 1]) {
    assert.equal(market({ ...manual, value }), false);
  }
  for (const kind of ['property', 'stock']) assert.equal(market({ ...manual, kind }), false);
  assert.equal(market({ ...manual, specsJson: { insuranceMobility: 'fixed' } }), false);
});

test('Manage Pricing renders each action only when eligible and keeps manual value management available', () => {
  const source = readFileSync(new URL('../app/asset-register/asset-register-client.tsx', import.meta.url), 'utf8');
  const menu = source.slice(source.indexOf('{activeAsset && isPricingModalOpen ? ('), source.indexOf('{saleabilityAsset ? ('));
  assert.match(menu, /<strong>Manage values<\/strong>/);
  for (const [check, tool] of [['canRefreshAssetEstimate', 'recalculate'], ['canProjectFuturePrice', 'future'], ['canCalculateMarketPrice', 'saleability']]) {
    assert.match(menu, new RegExp(check + "\\(activeAsset\\) && \\(?\\s*<RegisterActionButton[^>]*?onClick=\\{\\(\\) => openPricingTool\\(activeAsset, '" + tool + "'"));
  }
  assert.doesNotMatch(menu, /Save an estimate first|Update asset details/);
});
