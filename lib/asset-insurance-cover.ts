// Labels describe schedule entries. Owners can also record their policy's exact wording.
export const agriculturalMotor = 'Agricultural motor';
export const agriculturalMotorLevels = ['Comprehensive', 'Third party, fire & theft', 'Third party only', 'To confirm'];

const coverTypes = {
  vehicle: ['Comprehensive motor', 'Third party, fire & theft', 'Third party only', 'Accessories'],
  tractor: [agriculturalMotor, 'Machinery damage', 'Machinery breakdown', 'Theft', 'Third-party liability'],
  equipment: ['Plant & equipment', 'Accidental damage', 'Machinery breakdown', 'Theft', 'Goods in transit'],
  irrigation: ['Irrigation equipment', 'Storm & wind', 'Electrical damage', 'Machinery breakdown', 'Theft'],
  tools: ['Tools & equipment', 'Portable all risks', 'Theft', 'Goods in transit'],
  boat: ['Hull & equipment', 'Watercraft liability', 'Theft', 'Transit cover'],
  land: ['Landowner liability', 'Spread of fire liability'],
  building: ['Buildings', 'Fire & allied perils', 'Storm damage', 'Accidental damage', 'Property owner liability'],
  improvements: ['Fixed improvements', 'Fire & allied perils', 'Storm damage', 'Accidental damage'],
  tenant: ['Tenant improvements', 'Fire & allied perils', 'Accidental damage'],
  power: ['Solar & power equipment', 'Electrical damage', 'Machinery breakdown', 'Storm damage', 'Theft'],
  goods: ['Stock damage', 'Fire & allied perils', 'Theft', 'Goods in transit'],
  consigned: ['Goods held in trust', 'Fire & allied perils', 'Theft', 'Goods in transit'],
  produce: ['Stored produce', 'Deterioration of stock', 'Fire & allied perils', 'Goods in transit'],
  livestock: ['Livestock mortality', 'Livestock theft', 'Livestock transit'],
  electronics: ['Electronic equipment', 'Power surge', 'Accidental damage', 'Theft'],
  portable: ['Portable all risks', 'Accidental damage', 'Theft'],
  refrigeration: ['Machinery breakdown', 'Electrical damage', 'Accidental damage', 'Fire & allied perils'],
  contents: ['Contents', 'Fire & allied perils', 'Theft', 'Accidental damage'],
  valuables: ['Specified valuables', 'Accidental damage', 'Theft'],
  general: ['Fire & allied perils', 'Theft', 'Accidental damage'],
} as const;
type Profile = keyof typeof coverTypes;

export function insuranceCoverOptions(profile?: string): readonly string[] {
  return profile && Object.hasOwn(coverTypes, profile) ? coverTypes[profile as Profile] : coverTypes.general;
}

// Keep standalone motor choices editable on schedules saved before the tractor level picker.
export function tractorScheduleOptions(savedCover: string) {
  const previous = savedCover.split('\n').filter(name => motorSections.includes(name) && name !== agriculturalMotor);
  return [...coverTypes.tractor, ...new Set(previous)];
}

export function insuranceCoverProfile(asset: {kind: string; equipmentFamilyKey?: string; equipmentFamilyLabel?: string; specsJson: Record<string, unknown>}): Profile {
  const specs = asset.specsJson;
  if (asset.kind === 'property') {
    switch (specs.propertyAssetSubtype || specs.property_asset_subtype) {
      case 'land': return 'land';
      case 'solar_installation': return 'power';
      case 'building': case 'building_structure': return 'building';
      case 'fixed_improvement': return 'improvements';
      case 'tenant_improvement': return 'tenant';
      default: return 'general';
    }
  }
  if (asset.kind === 'stock') {
    switch (specs.stockAssetSubtype || specs.stock_asset_subtype) {
      case 'livestock': return 'livestock';
      case 'produce': return 'produce';
      case 'third_party_stock': return 'consigned';
      default: return 'goods';
    }
  }
  if (asset.kind === 'manual') {
    switch (specs.generalAssetCategory || specs.general_asset_category) {
      case 'computers_it': case 'security_systems': return 'electronics';
      case 'portable_electronics': return 'portable';
      case 'commercial_refrigeration': case 'kitchen_catering': return 'refrigeration';
      case 'power_energy': return 'power';
      case 'fixtures_improvements': return 'improvements';
      case 'high_value_items': return 'valuables';
      default: return 'contents';
    }
  }
  if (asset.kind === 'equipment') {
    const family = String(asset.equipmentFamilyKey || specs.familyKey || specs.family_key || specs.basic_family_key ||
      asset.equipmentFamilyLabel || specs.basic_family_label || '').toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'');
    const sector = specs.sectorKey || specs.sector_key || specs.basic_sector_key;
    if (sector === 'motor' || ['cars_suvs','bakkies_ldvs','light_commercial_vehicles','trucks','trailers','buses','motorcycles','quadbikes','side_by_sides'].includes(family)) return 'vehicle';
    if (['tractor','tractors','compact_tractor','orchard_vineyard_tractor','small_field_tractor','big_field_tractor','articulated_tractor'].includes(family)) return 'tractor';
    if (/irrigat|pivot/.test(family)) return 'irrigation';
    if (family === 'generators' || family === 'generator') return 'power';
    return 'equipment';
  }
  switch (asset.kind) {
    case 'boat': case 'tools': case 'tractor': case 'vehicle': return asset.kind;
    default: return 'general';
  }
}

export function insuranceStatusLabel(asset: {isInsured?: boolean; insuredValueExVat?: number | null; specsJson: Record<string, unknown>}) {
  const s = asset.specsJson;
  const raw = String(s.insuranceStatus ?? s.insurance_status ?? s.insuredStatus ?? s.insured_status ?? '').toLowerCase();
  if (['yes','insured'].includes(raw)) return 'Insured';
  if (['no','not insured'].includes(raw)) return 'Not insured';
  if (['not_applicable','not applicable'].includes(raw)) return 'Not applicable';
  if (raw === 'unknown') return 'Unknown';
  if (asset.isInsured === true) return 'Insured';
  return asset.isInsured === false ? 'Not insured' : 'Unknown';
}

const motorSections = ['Comprehensive motor','Agricultural motor','Third party, fire & theft','Third party only'];

export function toggleCover(selected: string[], key: string): string[] {
  if (selected.includes(key)) return selected.filter(value=>value!==key);
  const compatible = motorSections.includes(key) ? selected.filter(value=>!motorSections.includes(value)) : selected;
  return [...compatible,key];
}

export function liabilityOnly(answers: Record<string,string>) {
  const entries = (answers.cover || '').split('\n').filter(Boolean);
  return !entries.length && answers.coverProfile === 'land' || entries.length > 0 && entries.every(entry=>
    entry==='Third party only' || /liability$/i.test(entry) ||
    (entry===agriculturalMotor && answers.agriculturalMotorLevel==='Third party only'));
}
