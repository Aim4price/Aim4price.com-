import { normalizePropertyAssetSubtype } from './general-asset-catalogue';

export function assetFieldRules(kind: string, specs: Record<string, unknown> = {}) {
  const property = kind === 'property';
  const stock = kind === 'stock';
  const subtype = normalizePropertyAssetSubtype(specs.propertyAssetSubtype ?? specs.property_asset_subtype);
  const contents = specs.generalAssetCategory ?? specs.general_asset_category;
  const fixed = (specs.insuranceMobility ?? specs.insurance_mobility) === 'fixed';
  const land = property && subtype === 'land';
  const building = property && subtype === 'building_structure';
  const improvement = property && (subtype === 'fixed_improvement' || subtype === 'tenant_improvement');
  return {
    licensed: ['equipment','tractor','vehicle'].includes(kind),
    serial: !property && !stock,
    serialLabel: kind === 'boat' ? 'Hull ID' : kind === 'vehicle' ? 'Serial / VIN' : 'Serial / reference',
    year: !stock && (!property || building || improvement) && contents !== 'furniture_contents',
    yearLabel: building || kind === 'boat' ? 'Year built' : improvement ? 'Year completed' : 'Year',
    condition: !stock && !land,
    usage: !property && !stock && specs.usageApplicable !== false && specs.usage_applicable !== false,
    replacement: !stock && !land,
    replacementLabel: building ? 'Rebuilding cost' : improvement ? 'Replacement cost' : 'Replacement price',
    market: !property && !stock && !fixed && contents !== 'high_value_items' && contents !== 'fixtures_improvements',
  };
}
