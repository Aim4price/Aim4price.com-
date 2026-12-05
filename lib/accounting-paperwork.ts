export const accountingTreatments = ['Fixed asset', 'Inventory', 'Biological asset', 'Investment property', 'Expensed', 'Other', 'Needs review'] as const;
export const accountingVatOptions = ['Excluding VAT', 'Including VAT', 'No VAT', 'Unknown'] as const;
export const accountingMoneyBasis: Record<string, string> = {
  acquisitionCost: 'vatBasis', carrying: 'carryingVat', accumulated: 'accumulatedVat',
  residual: 'residualVat', proceeds: 'proceedsVat',
};

export function bookVatLabel(basis: unknown) {
  return typeof basis === 'string' && ['Including VAT','Excluding VAT','No VAT'].includes(basis) ? basis : 'VAT basis unknown';
}

export function specialistTreatment(asset: {kind: string; specsJson: Record<string, unknown>}) {
  const specs = asset.specsJson;
  if (asset.kind === 'stock' && (specs.stockAssetSubtype || specs.stock_asset_subtype) === 'livestock') return 'Biological asset';
  const subtype = specs.propertyAssetSubtype || specs.property_asset_subtype;
  if (asset.kind === 'property' && (!subtype || ['land','building','building_structure'].includes(String(subtype)))) return 'Investment property';
  return '';
}

export function treatmentChoices(specialist: string, saved: string) {
  return accountingTreatments.filter(value => !['Biological asset','Investment property'].includes(value) || value === specialist || value === saved);
}

export function canDepreciate(treatment: string) {
  return ['Fixed asset', 'Biological asset', 'Investment property', 'Other'].includes(treatment);
}

export function hasBookValue(treatment: string) {
  return treatment === 'Inventory' || canDepreciate(treatment);
}

export function treatmentLabel(treatment: string, name?: string) {
  return treatment === 'Other' && name?.trim() ? 'Other · ' + name.trim() : treatment;
}

// Acquisition amounts use the register's VAT-exclusive basis. Book figures are entered as recorded.
const standardVatMultiplier = 1.15;

export function purchaseExVat(gross: string) {
  return gross ? String(Number((Number(gross) / standardVatMultiplier).toFixed(2))) : '';
}

export function purchaseInclVat(net: string, recordedGross?: string) {
  if (!net) return '';
  if (recordedGross && Number(purchaseExVat(recordedGross)) === Number(net)) return recordedGross;
  return String(Number((Number(net) * standardVatMultiplier).toFixed(2)));
}

export const depreciationStatusChoices = [
  {value:'current',label:'Being depreciated',description:'Depreciation is being recorded'},
  {value:'finished',label:'Fully depreciated',description:'The asset has reached the end of its depreciation schedule'},
  {value:'future',label:'Not started yet',description:'Depreciation is expected to start later'},
  {value:'none',label:'Does not apply',description:'The asset is not depreciated in the books'},
  {value:'unknown',label:'To confirm with my accountant',description:'Come back when the status is known'},
] as const;

export function depreciationStatus(a:Record<string,string>) {
  if (a.depreciates === 'Yes') {
    if (a.fullyDepreciated === 'Yes') return 'finished';
    if (a.fullyDepreciated === 'No') return 'current';
    return '';
  }
  if (a.depreciates === 'Not started yet') return 'future';
  if (a.depreciates === 'No') return 'none';
  return a.depreciates === 'Unknown' ? 'unknown' : '';
}
