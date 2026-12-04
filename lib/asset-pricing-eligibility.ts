import { assetFieldRules } from './asset-field-rules';
import { isLegacyHourProjectionAsset, legacyValuationRecoveryReason } from './asset-register-legacy-valuation';
import { resolveAssetUsage } from './asset-usage';
import { valuationKind } from './valued-asset-type';
import { validSaleabilityValue } from './asset-saleability';
import type { AssetRegisterItemKind } from './asset-register-db';

type UsageMetric = 'km' | 'hours';
export type PricingAsset = Parameters<typeof legacyValuationRecoveryReason>[0] & {
  kind: AssetRegisterItemKind;
  specsJson: Record<string, unknown>;
  depreciationMethodUsed: string;
  tractorType: string;
  powerKw: number | null;
  drive: string;
  cab: string;
  value: number;
};

function normalizeUsageMetric(value: unknown, kind?: AssetRegisterItemKind): UsageMetric {
  const normalized = String(value ?? '').trim().toLowerCase();

  if (normalized === 'km' || normalized === 'kms' || normalized === 'kilometres' || normalized === 'kilometers') {
    return 'km';
  }

  if (normalized === 'hours' || normalized === 'hour' || normalized === 'hrs') {
    return 'hours';
  }

  return kind === 'vehicle' ? 'km' : 'hours';
}

export function getAssetUsageMetric(asset: Pick<PricingAsset, 'kind' | 'specsJson'>): UsageMetric {
  const specs = asset.specsJson ?? {};

  return normalizeUsageMetric(
    specs.usageMetric ?? specs.usage_metric ?? specs.usageUnit ?? specs.usage_unit ?? specs.usage_measure,
    valuationKind(asset),
  );
}

function isPercentUsageModeValue(value: unknown): boolean {
  const normalized = String(value ?? '').trim().toLowerCase();
  return (
    normalized === 'percent' ||
    normalized === 'percentage' ||
    normalized === 'percent_used' ||
    normalized === 'percentage_used' ||
    normalized === 'percentage_depreciation' ||
    normalized === 'life_worked_percent' ||
    normalized === 'worked_percent' ||
    normalized === 'lifetime_percent' ||
    normalized === 'wear_class'
  );
}

export function assetUsesPercentUsage(asset: PricingAsset): boolean {
  if (asset.specsJson?.usageTypeConfirmed) return resolveAssetUsage(asset).metric === 'percentage';
  if (resolveAssetUsage(asset).metric === 'percentage') return true;
  const specs = asset.specsJson ?? {};
  const percent = getAssetLifeWorkedPercent(asset);
  const hours = Number(asset.hours);
  const hasPositiveHours = Number.isFinite(hours) && hours > 0;
  const depreciationMethod = String(
    asset.depreciationMethodUsed ??
      specs.depreciationMethodUsed ??
      specs.depreciation_method_used ??
      specs.selectedDepreciationMethod ??
      specs.selected_depreciation_method ??
      '',
  )
    .trim()
    .toLowerCase();

  const usageModeValues = [
    specs.basic_usage_basis,
    specs.usageMode,
    specs.usage_mode,
    specs.usageBasis,
    specs.usage_basis,
    specs.usageMetricType,
    specs.usage_metric_type,
    specs.valuationMode,
    specs.valuation_mode,
    specs.selectedUsageMode,
    specs.selected_usage_mode,
    specs.selectedUsageBasis,
    specs.selected_usage_basis,
    specs.depreciationMethodUsed,
    specs.depreciation_method_used,
    specs.selectedDepreciationMethod,
    specs.selected_depreciation_method,
  ];

  if (usageModeValues.some(isPercentUsageModeValue)) {
    return true;
  }

  if (depreciationMethod === 'percentage_depreciation') {
    return true;
  }

  if (valuationKind(asset) === 'vehicle') {
    return false;
  }

  return percent !== null && (!hasPositiveHours || depreciationMethod === 'semi_depreciation');
}

export function isTractorAsset(asset: PricingAsset): boolean {
  return valuationKind(asset) === 'tractor' || Boolean(asset.tractorType || asset.drive || asset.cab);
}

const REPLACEMENT_PRICE_SPEC_KEYS = [
  'replacementPriceExVat',
  'replacement_price_ex_vat',
  'replacementPriceUsedExVat',
  'replacement_price_used_ex_vat',
  'userReplacementPriceExVat',
  'user_replacement_price_ex_vat',
  'officialReplacementPriceExVat',
  'official_replacement_price_ex_vat',
  'replacementPrice',
  'replacement_price',
] as const;

export function readAssetReplacementPriceExVat(asset: Pick<PricingAsset, 'replacementPriceExVat' | 'specsJson'>): number | null {
  const direct = Number(asset.replacementPriceExVat);
  if (Number.isFinite(direct) && direct > 0) {
    return Math.round(direct);
  }

  const specs = asset.specsJson ?? {};
  const fromSpecs = readNumberFromSpecs(specs, [...REPLACEMENT_PRICE_SPEC_KEYS]);

  return fromSpecs !== null && fromSpecs > 0 ? Math.round(fromSpecs) : null;
}

export function readNumberFromSpecs(specs: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const value = specs[key];
    if (value === null || typeof value === 'undefined' || value === '') {
      continue;
    }

    const numeric = Number(value);
    if (Number.isFinite(numeric)) {
      return numeric;
    }
  }

  return null;
}

export function getAssetLifeWorkedPercent(asset: PricingAsset): number | null {
  if (asset.lifeWorkedPercent !== null && typeof asset.lifeWorkedPercent !== 'undefined') {
    const direct = Number(asset.lifeWorkedPercent);
    if (Number.isFinite(direct)) {
      return Math.min(100, Math.max(0, direct));
    }
  }

  const fromSpecs = readNumberFromSpecs(asset.specsJson, [
    'life_worked_percent',
    'worked_percent',
    'lifetime_worked_percent',
    'percent_worked',
    'lifetime_used_percent',
  ]);

  return fromSpecs === null ? null : Math.min(100, Math.max(0, fromSpecs));
}

function isMotorProjectionAsset(asset: Pick<PricingAsset, 'kind' | 'specsJson'>): boolean {
  const specs = asset.specsJson ?? {};
  const sectorKey = String(specs.sectorKey ?? specs.sector_key ?? '').trim().toLowerCase();

  const kind = valuationKind(asset);
  return kind !== 'boat' && (kind === 'vehicle' || sectorKey === 'motor' || getAssetUsageMetric(asset) === 'km');
}

export function getProjectionUnavailableReason(asset: PricingAsset): string | null {
  const valuationReason = legacyValuationRecoveryReason(asset);
  if (valuationReason) return valuationReason;

  if (assetUsesPercentUsage(asset)) {
    if (readAssetReplacementPriceExVat(asset) === null) return 'Add a replacement price.';
    if (getAssetLifeWorkedPercent(asset) === null) return 'Add the lifetime worked percentage.';
    if (!asset.condition) return 'Add the asset condition.';
    return null;
  }

  const specs = asset.specsJson ?? {};
  // The server uses the shared usage calculation for Basic hours AND kilometres.
  // Check this before tractor specifications: Basic does not require kW or type.
  if (specs.basic_catalogue_release || specs.basic_recovery || isMotorProjectionAsset(asset) || isLegacyHourProjectionAsset(asset)) {
    if (readAssetReplacementPriceExVat(asset) === null) return 'Add a replacement price.';
    if (!asset.yearModel) return 'Add the year model.';
    return null;
  }

  if (isTractorAsset(asset)) {
    if (!asset.yearModel) return 'Add the year model.';
    if (!asset.powerKw || asset.powerKw <= 0) return 'Add the tractor power in kW.';
    if (!asset.tractorType) return 'Add the tractor type.';
    return null;
  }

  return 'Future pricing is not yet supported for this valuation type.';
}

export function canProjectFuturePrice(asset: PricingAsset): boolean {
  return getProjectionUnavailableReason(asset) === null;
}

export function canRefreshAssetEstimate(asset: PricingAsset): boolean {
  return legacyValuationRecoveryReason(asset) === null;
}

export function canCalculateMarketPrice(asset: Pick<PricingAsset, 'kind' | 'specsJson' | 'value'>): boolean {
  return assetFieldRules(asset.kind, asset.specsJson).market && validSaleabilityValue(asset.value);
}
