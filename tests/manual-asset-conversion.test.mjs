import test from 'node:test';
import assert from 'node:assert/strict';
import { basicReplacementDraft, conversionFamily } from '../lib/manual-asset-conversion.ts';

const drill = { sectorKey: 'industrial', familyKey: 'drill_press', familyLabel: 'Drill Press' };
const boat = { sectorKey: 'motor', familyKey: 'boats', familyLabel: 'Boats' };
const families = [drill, boat];

test('property, stock, livestock and already-valued assets cannot convert even with matching metadata', () => {
  for (const kind of ['property', 'stock', 'livestock']) {
    assert.equal(conversionFamily({ kind, title: 'Drill Press', equipmentFamilyKey: 'drill_press' }, families), null);
  }
  assert.equal(conversionFamily({kind: 'tools', title: 'Drill Press', valuationRunId: 32}, families), null);
});

test('conversion needs an unambiguous match in the available catalogue', () => {
  assert.equal(conversionFamily({kind: 'tools', title: 'Drill Press'}, families), drill);
  assert.equal(conversionFamily({kind: 'equipment', title: 'Unit 4', specsJson: {family_key: 'drill_press'}}, families), drill);
  assert.equal(conversionFamily({kind: 'other', title: 'Spare drill press parts'}, families), null);
  assert.equal(conversionFamily({kind: 'equipment', title: 'Drill Press', equipmentFamilyKey: 'retired'}, families), null);
  assert.equal(conversionFamily({kind: 'tools', title: 'Drill Press'}, [...families, {...drill, sectorKey: 'construction'}]), null);
  assert.equal(conversionFamily({kind: 'boat', title: 'Watercraft'}, families), boat);
  assert.equal(conversionFamily({kind: 'boat', title: 'Watercraft'}, [drill]), null);
});

test('prefills replacement price and fitted extras once, for both saved price bases', () => {
  const specs = { basic_asset_replacement_price_ex_vat: 800000, basic_extras: [{name:'Front Loader', replacementPriceExVat:120000}] };
  const expected = {base:800000, extras:[{name:'Front Loader', price:120000}]};
  assert.deepEqual(basicReplacementDraft(specs, 800000), expected);
  assert.deepEqual(basicReplacementDraft(specs, 920000), expected);
  assert.equal(basicReplacementDraft(specs, 670000).base, null);
  assert.deepEqual(basicReplacementDraft({}, 670000), {base:670000, extras:[]});
});
