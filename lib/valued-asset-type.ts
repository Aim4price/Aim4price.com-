import type { AssetRegisterItemKind } from './asset-register-db';

const registerTypes = ['equipment', 'vehicle', 'boat', 'property', 'tools', 'stock', 'livestock', 'manual', 'other'] as const;
export type RegisterTypeChoice = typeof registerTypes[number];

export function isRegisterTypeChoice(value: unknown): value is RegisterTypeChoice {
  return registerTypes.some(type => type === value);
}

type TypedAsset = { kind: AssetRegisterItemKind; specsJson: Record<string, unknown> };

// Reclassification changes the register category. Pricing still uses the original model.
export function valuationKind(asset: TypedAsset): AssetRegisterItemKind {
  const kind = asset.specsJson?.valuationAssetKind;
  return kind === 'tractor' || (isRegisterTypeChoice(kind) && kind !== 'livestock') ? kind : asset.kind;
}

export function valuedAssetTypeChange(asset: TypedAsset, choice: RegisterTypeChoice) {
  const originalKind = valuationKind(asset);
  const kind = choice === 'livestock' ? 'stock' : choice === 'equipment' && originalKind === 'tractor' ? 'tractor' : choice;
  const wasLivestock = String(asset.specsJson.stockAssetSubtype ?? asset.specsJson.stock_asset_subtype ?? '').trim().toLowerCase() === 'livestock';
  if (kind === asset.kind && (kind !== 'stock' || wasLivestock === (choice === 'livestock'))) return null;
  const specs: Record<string, unknown> = { valuationAssetKind: originalKind };
  if (choice === 'livestock' || (choice === 'stock' && wasLivestock)) {
    const subtype = choice === 'livestock' ? 'livestock' : 'other_stock';
    Object.assign(specs, { stockAssetSubtype: subtype, stock_asset_subtype: subtype });
  }
  return { kind, specs };
}
