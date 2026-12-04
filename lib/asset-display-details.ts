import {generalAssetCategoryLabel, propertyAssetSubtypeLabel, stockAssetSubtypeLabel} from './general-asset-catalogue';
import { assetFieldRules, registerConditionLabel } from './asset-field-rules';
import { formatResolvedAssetUsage, resolveAssetUsage } from './asset-usage';

export function assetValueMethodLabel(value: unknown): string {
  switch (String(value ?? '').trim().toLowerCase()) {
    case 'aim4price':
    case 'market': return 'Aim4price';
    case 'manual': return 'Manual';
    case 'department': return 'Department';
    default: return 'Saved';
  }
}

type FieldRules = ReturnType<typeof assetFieldRules>;
type RegisterDetails = {
  kind: string;
  specsJson?: Record<string, unknown> | null;
  yearModel?: unknown;
  depreciationMethodUsed?: unknown;
  hours?: unknown;
  lifeWorkedPercent?: unknown;
  condition?: string | null;
};

export type AssetDisplayFact = {
  key: 'year' | 'size' | 'usage' | 'condition';
  label: string;
  value: string;
};

export function savedDetail(value: unknown): string {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  const text = String(value).trim();
  return /^(?:[-–—]|n\/?a|unknown|(?:year|usage|condition|percentage|hours|km) (?:unknown|not set|not saved)|not (?:applicable|assessed|available|captured|provided|recorded|saved|set)|none)$/i.test(text) ? '' : text;
}

export function assetPhotoCategory(asset: {kind?:unknown; equipmentFamilyLabel?:unknown; specsJson?:Record<string,unknown>}) {
  const specs = asset.specsJson ?? {};
  const kind = savedDetail(asset.kind);
  if (kind === 'other' && savedDetail(specs.customAssetType)) return savedDetail(specs.customAssetType);
  const family = savedDetail(asset.equipmentFamilyLabel);
  if (family) return family;
  if (kind === 'property') return propertyAssetSubtypeLabel(specs.propertyAssetSubtype ?? specs.property_asset_subtype) || 'Property, land & buildings';
  if (kind === 'stock') return stockAssetSubtypeLabel(specs.stockAssetSubtype ?? specs.stock_asset_subtype) || 'Stock';
  if (kind === 'manual') return generalAssetCategoryLabel(specs.generalAssetCategory ?? specs.general_asset_category) || 'Everyday asset';
  return kind || 'Asset';
}

export function savedPropertySize(specs: Record<string, unknown> = {}): string {
  for (const key of ['propertySize', 'property_size', 'size', 'sizeText', 'size_text']) {
    const size = savedDetail(specs[key]);
    if (size) return size;
  }
  return '';
}

// Public snapshots and picker projections contain display values only.
export function assetDisplayFacts(asset: {
  fieldRules?: FieldRules;
  yearModel?: unknown;
  propertySize?: unknown;
  usage?: unknown;
  condition?: unknown;
}): AssetDisplayFact[] {
  const rules = asset.fieldRules;
  const facts: AssetDisplayFact[] = [];
  function add(key: AssetDisplayFact['key'], label: string, value: unknown) {
    const saved = savedDetail(value);
    if (saved) facts.push({ key, label, value: saved });
  }
  if (rules?.year !== false && Number(asset.yearModel) > 0) add('year', rules?.yearLabel ?? 'Year Model', asset.yearModel);
  if (rules?.area) add('size', rules.areaLabel, asset.propertySize);
  if (rules?.usage !== false) add('usage', 'Usage', asset.usage);
  if (rules?.condition !== false) add('condition', 'Condition', asset.condition);
  return facts;
}

export function registerAssetFacts(asset: RegisterDetails, usageLabel?: string): AssetDisplayFact[] {
  const specs = asset.specsJson ?? {};
  const rules = assetFieldRules(asset.kind, specs);
  const condition = savedDetail(asset.condition);
  const usageInput = asset.depreciationMethodUsed && !specs.depreciationMethodUsed
    ? { ...asset, specsJson: { ...specs, depreciationMethodUsed: asset.depreciationMethodUsed } } : asset;
  const fallback = condition === 'serious' ? 'Requires attention' : condition.charAt(0).toUpperCase() + condition.slice(1);
  return assetDisplayFacts({
    fieldRules: rules,
    yearModel: asset.yearModel,
    propertySize: rules.area ? savedPropertySize(specs) : '',
    usage: rules.usage ? usageLabel ?? formatResolvedAssetUsage(resolveAssetUsage(usageInput), '') : '',
    condition: registerConditionLabel(asset.kind, specs, condition, fallback),
  });
}

export function assetDetailLine(facts: AssetDisplayFact[]): string {
  return facts.map(({ label, value }) => `${label}: ${value}`).join(' • ');
}

export function registerAssetDetailLine(asset: RegisterDetails): string {
  return assetDetailLine(registerAssetFacts(asset));
}
