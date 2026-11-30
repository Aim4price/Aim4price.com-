import { normalizePropertyAssetSubtype } from './general-asset-catalogue';

export function assetFieldRules(kind: string, specs: Record<string, unknown> = {}) {
  const property = kind === 'property';
  const stock = kind === 'stock';
  const subtype = normalizePropertyAssetSubtype(specs.propertyAssetSubtype ?? specs.property_asset_subtype);
  const contents = specs.generalAssetCategory ?? specs.general_asset_category;
  const fixed = (specs.insuranceMobility ?? specs.insurance_mobility) === 'fixed';
  const land = property && subtype === 'land';
  const building = property && subtype === 'building_structure';
  const solar = property && subtype === 'solar_installation';
  const improvement = property && (subtype === 'fixed_improvement' || subtype === 'tenant_improvement' || solar);
  return {
    licensed: ['equipment','tractor','vehicle'].includes(kind),
    serial: !property && !stock,
    serialLabel: kind === 'boat' ? 'Hull ID' : kind === 'vehicle' ? 'Serial / VIN' : 'Serial',
    year: !stock && (!property || building || improvement) && contents !== 'furniture_contents',
    area: property && !solar,
    areaLabel: land ? 'Land area' : building ? 'Floor area' : 'Area',
    yearLabel: solar ? 'Year installed' : building || kind === 'boat' ? 'Year built' : improvement ? 'Year completed' : 'Year',
    condition: stock
      ? ['finished_goods', 'resale_goods', 'parts_spares', 'third_party_stock', 'other_stock'].includes(String(specs.stockAssetSubtype ?? specs.stock_asset_subtype ?? ''))
      : !land,
    usage: !property && !stock && specs.usageApplicable !== false && specs.usage_applicable !== false,
    replacement: !stock && !land,
    replacementLabel: building ? 'Rebuilding cost' : improvement ? 'Replacement cost' : 'Replacement price',
    market: !property && !stock && !fixed && contents !== 'high_value_items' && contents !== 'fixtures_improvements',
  };
}

export const stockConditionOptions = [
  {value: 'new', label: 'New'}, {value: 'used', label: 'Used'},
  {value: 'refurbished', label: 'Refurbished'}, {value: 'damaged', label: 'Damaged'},
  {value: '', label: 'Not assessed'},
];

export const propertyConditionOptions = [
  {value: 'excellent', label: 'Excellent', description: 'No visible repairs needed'},
  {value: 'good', label: 'Good', description: 'Routine upkeep only'},
  {value: 'fair', label: 'Fair', description: 'Usable, with repairs needed'},
  {value: 'serious', label: 'Poor', description: 'Major repairs or limited use'},
  {value: '', label: 'Not assessed', description: 'Condition has not been checked'},
] as const;

export function registerConditionLabel(kind: string, specs: Record<string, unknown>, condition: string | null | undefined, fallback: string) {
  if (!assetFieldRules(kind, specs).condition) return '';
  if (kind === 'stock') return stockConditionOptions.find(option => option.value && option.value === specs.stockCondition)?.label ?? '';
  if (kind === 'property') return propertyConditionOptions.find(option => option.value === (condition || ''))?.label ?? fallback;
  return fallback;
}
