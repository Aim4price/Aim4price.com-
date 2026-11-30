export type ConversionFamily = {
  sectorKey: string;
  familyKey: string;
  familyLabel: string;
};

type ConversionAsset = {
  kind?: string | null;
  valuationRunId?: number | null;
  selectedMethod?: string | null;
  equipmentFamilyKey?: string;
  equipmentFamilyLabel?: string;
  specsJson?: Record<string, unknown> | null;
  title: string;
};

function normalized(value: unknown) {
  return typeof value === 'string' ? value.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() : '';
}

export function conversionFamily(asset: ConversionAsset, families: readonly ConversionFamily[]) {
  if (asset.valuationRunId || asset.selectedMethod === 'aim4price' ||
      !['equipment', 'tractor', 'vehicle', 'boat', 'tools', 'manual', 'other'].includes(asset.kind ?? '')) return null;

  const specs = asset.specsJson ?? {};
  const basic = specs.basic_catalogue as { familyKey?: string } | undefined;
  const key = normalized(asset.equipmentFamilyKey || specs.family_key || specs.familyKey || basic?.familyKey);
  const label = normalized(asset.equipmentFamilyLabel || specs.family_label || specs.familyLabel || asset.title);
  const sector = normalized(specs.sector_key || specs.sectorKey);
  const matches = families.filter(family => {
    if (sector && sector !== family.sectorKey) return false;
    if (key) return normalized(family.familyKey) === key;
    if (asset.kind === 'tractor') return family.sectorKey === 'agricultural' && family.familyKey === 'tractors';
    if (asset.kind === 'boat') return family.sectorKey === 'motor' && family.familyKey === 'boats';
    return label && (normalized(family.familyKey) === label || normalized(family.familyLabel) === label);
  });
  const first = matches[0];
  return first && matches.every(match => match.familyKey === first.familyKey && match.sectorKey === first.sectorKey)
    ? first : null;
}

/** Older Basic assets can store either the asset-only price or the total including extras. */
export function basicReplacementDraft(specs: Record<string, unknown>, savedPrice: number | null) {
  const amount = Number(specs.basic_extra_replacement_price_ex_vat);
  const raw = Array.isArray(specs.basic_extras) ? specs.basic_extras
    : amount > 0 ? [{ name: specs.basic_extra_name, replacementPriceExVat: amount }] : [];
  const extras = raw.flatMap(entry => {
    const name = typeof entry?.name === 'string' ? entry.name.trim() : '';
    const price = Number(entry?.replacementPriceExVat);
    return name && Number.isFinite(price) && price > 0 ? [{ name, price }] : [];
  });
  if (!raw.length) return { base: savedPrice, extras };
  const base = Number(specs.basic_asset_replacement_price_ex_vat);
  const total = base + extras.reduce((sum, extra) => sum + extra.price, 0);
  const knownBasis = savedPrice !== null && extras.length === raw.length && base > 0 &&
    (Math.abs(savedPrice - base) <= 1 || Math.abs(savedPrice - total) <= 1);
  return { base: knownBasis ? base : null, extras };
}
