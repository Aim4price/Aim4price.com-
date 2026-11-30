// Applicability follows the edited classification. Old land records can carry
// "not applicable" flags even after their subtype has been changed.
export function editReplacementPrice(kind: string, specs: Record<string, unknown>, incoming: unknown, saved: number | null) {
  const subtype = specs.propertyAssetSubtype ?? specs.property_asset_subtype;
  const applicable = kind !== 'stock' && !(kind === 'property' && subtype === 'land');
  if (!applicable) return { applicable, price: null };
  if (incoming === null || incoming === undefined || incoming === '') return { applicable, price: saved };
  const price = Math.round(Number(incoming));
  if (!Number.isFinite(price) || price <= 0) throw new Error('REPLACEMENT_PRICE_REQUIRED');
  return { applicable, price };
}
