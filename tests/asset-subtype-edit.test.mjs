import assert from 'node:assert/strict';
import test from 'node:test';
import {editReplacementPrice} from '../lib/asset-edit-replacement.ts';

test('land can become a building before its rebuilding cost is known', () => {
  const building = {propertyAssetSubtype: 'building_structure', replacementPriceNotApplicable: true};
  assert.deepEqual(editReplacementPrice('property', building, null, null), {applicable:true, price:null});
  assert.equal(editReplacementPrice('property', building, 120000, null).price, 120000);
  assert.equal(editReplacementPrice('property', building, '', 120000).price, 120000);
  const land = {property_asset_subtype:'land'};
  assert.deepEqual(editReplacementPrice('property', land, 120000, 120000), {applicable:false, price:null});
});

test('switching out of stock permits a pending price while invalid entered amounts are rejected', () => {
  assert.deepEqual(editReplacementPrice('tools', {replacement_price_not_applicable:true}, null, null), {applicable:true, price:null});
  for (const invalid of [-1, 0, 'invalid']) {
    assert.throws(() => editReplacementPrice('tools', {}, invalid, null), /REPLACEMENT_PRICE_REQUIRED/);
  }
});
