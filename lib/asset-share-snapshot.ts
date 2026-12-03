import { assetLicenceStatus } from './licence-share-readiness';
import { savedPropertySize } from './asset-display-details';
import {assetFieldRules, registerConditionLabel} from './asset-field-rules';
import type { AssetRegisterItem } from './asset-register-db';
import type { ExternalAssetShareItem } from './asset-external-share';
import { formatResolvedAssetUsage, resolveAssetUsage } from './asset-usage';
import { conditionLabel } from './tractor-logic';

export function sharedAssetPhotoUrls(values:unknown[]):string[] {
  const urls = new Set<string>();
  for (const value of values) {
    if (typeof value !== 'string') continue;
    const url = value.trim();
    const upload = url.match(/^(\/api\/asset-register\/uploads\/[a-zA-Z0-9-]+)(?:[?#].*)?$/);
    if (upload) urls.add(upload[1]);
    else {
      try { if (new URL(url).protocol === 'https:') urls.add(url); } catch { continue; }
    }
    if (urls.size === 12) break;
  }
  return [...urls];
}

/** Explicit public allowlist. Never spread an asset record into a public response. */
export function assetShareSnapshot(asset: AssetRegisterItem, includePhotos: boolean): ExternalAssetShareItem {
  return {
    title: asset.title,
    brandName: asset.brandName,
    modelName: asset.modelName || asset.typedModelName,
    fieldRules: assetFieldRules(asset.kind,asset.specsJson),
    financeStatus: String(asset.specsJson?.financeStatus ?? asset.specsJson?.finance_status ?? (typeof asset.isFinanced === 'boolean' ? asset.isFinanced ? 'yes' : 'no' : 'unknown')),
    insuranceStatus: String(asset.specsJson?.insuranceStatus ?? asset.specsJson?.insurance_status ?? (typeof asset.isInsured === 'boolean' ? asset.isInsured ? 'yes' : 'no' : 'unknown')),
    licenseStatus: assetLicenceStatus(asset),
    mapped: Number.isFinite(asset.lastKnownLat) && Number.isFinite(asset.lastKnownLng),
    propertySize: asset.kind === 'property' ? savedPropertySize(asset.specsJson) : undefined,
    serialNumber: asset.serialNumber,
    yearModel: asset.yearModel,
    usage: formatResolvedAssetUsage(resolveAssetUsage(asset), 'Not saved'),
    condition: registerConditionLabel(asset.kind, asset.specsJson, asset.condition, asset.condition ? conditionLabel(asset.condition) : '') || 'Not saved',
    replacementPriceExVat: asset.replacementPriceExVat,
    valueExVat: asset.value,
    photoUrls: includePhotos ? sharedAssetPhotoUrls(asset.photos) : [],
    publicUrl: null,
  };
}

export function parseShareAssetIds(value: unknown): string[] {
  if (!Array.isArray(value) || !value.length || value.length > 100 ||
    value.some(id => typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))) {
    throw new Error('Select between 1 and 100 saved assets.');
  }
  return [...new Set(value.map(id => id.toLowerCase()))].sort();
}
