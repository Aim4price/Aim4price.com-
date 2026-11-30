import test from 'node:test';
import assert from 'node:assert/strict';
import { conversionFamily } from '../lib/manual-asset-conversion.ts';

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
