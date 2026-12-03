import {
  normalizeGeneralAssetCategory, normalizePropertyAssetSubtype, normalizeStockAssetSubtype,
  type GeneralAssetCategoryKey, type PropertyAssetSubtypeKey, type StockAssetSubtypeKey,
} from './general-asset-catalogue';
import {insuranceCoverProfile} from './asset-insurance-cover';
import { validLocationCoordinates } from './owner-asset-location';

export const siteQuestions = {
  property: 'Where is this property?',
  installed: 'Where is it installed?',
  fixedSite: 'Where is this asset located?',
  parked: 'Where is it usually parked?',
  boat: 'Where is it moored or stored?',
  kept: 'Where is it usually kept?',
  premises: 'Which premises is it kept at?',
  stock: 'Where is the stock stored?',
  stockSites: 'Which sites hold this stock?',
  transit: 'Where is the stock based?',
  seasonal: 'Which seasonal sites are used?',
  livestock: 'Where is the livestock kept?',
  herdSites: 'Which sites does the herd use?',
  work: 'Where is the work carried out?',
} as const;
type SiteProfile = keyof typeof siteQuestions;
const propertyProfiles: Record<PropertyAssetSubtypeKey, SiteProfile> = {
  land:'property', building_structure:'property', other_property:'property', solar_installation:'installed',
  fixed_improvement:'installed', tenant_improvement:'installed',
};
const contentsProfiles: Record<GeneralAssetCategoryKey, SiteProfile> = {
  furniture_contents:'premises', appliances:'kept', computers_it:'kept', portable_electronics:'kept',
  commercial_refrigeration:'premises', kitchen_catering:'kept', security_systems:'installed',
  power_energy:'kept', fixtures_improvements:'installed', high_value_items:'kept', other_general:'kept',
};
const stockProfiles: Record<StockAssetSubtypeKey, SiteProfile> = {
  raw_materials:'stock', finished_goods:'stock', resale_goods:'stock', work_in_progress:'work',
  parts_spares:'stock', agricultural_inputs:'stock', produce:'stock', livestock:'livestock',
  third_party_stock:'stock', other_stock:'stock',
};

// These families describe installed equipment. A fixed telehandler or a stationary
// concrete pump can still travel between jobs and does not belong in this list.
const installedEquipment = new Set([
  'dock_leveller', 'fixed_lift_table', 'overhead_travelling_crane', 'industrial_bucket_elevator',
  'stationary_asphalt_plant', 'stationary_concrete_batching_plant',
]);

type SiteAsset = {
  kind: string; specsJson: Record<string, unknown>; fixedLocation?: boolean;
  equipmentFamilyKey?: string; equipmentFamilyLabel?: string; familyIsPropelled?: boolean | null;
  lastKnownLat?: number | null; lastKnownLng?: number | null; lastKnownLocationText?: string | null;
};

function siteProfile(asset: SiteAsset): SiteProfile {
  const s = asset.specsJson;
  if (asset.kind === 'property') {
    const key = normalizePropertyAssetSubtype(s.propertyAssetSubtype || s.property_asset_subtype);
    return key ? propertyProfiles[key] : 'property';
  }
  if (asset.kind === 'stock') {
    const key = normalizeStockAssetSubtype(s.stockAssetSubtype || s.stock_asset_subtype);
    const movement = s.stockMovement || s.stock_movement;
    if (key === 'livestock') return ['seasonal_locations','multiple_locations','regular_transit'].includes(String(movement)) ? 'herdSites' : 'livestock';
    if (movement === 'multiple_locations') return 'stockSites';
    if (movement === 'seasonal_locations') return 'seasonal';
    if (movement === 'regular_transit') return 'transit';
    return key ? stockProfiles[key] : 'stock';
  }
  if (asset.kind === 'manual') {
    const mobility = s.insuranceMobility || s.insurance_mobility;
    if (mobility === 'fixed') return 'installed';
    if (mobility === 'portable' || mobility === 'moves_between_locations') return 'kept';
    const key = normalizeGeneralAssetCategory(s.generalAssetCategory || s.general_asset_category);
    if (key && contentsProfiles[key] === 'installed') return 'installed';
    if (mobility === 'premises') return 'premises';
    return key ? contentsProfiles[key] : 'kept';
  }
  if (asset.kind === 'boat') return 'boat';
  if (asset.kind === 'tractor' || asset.kind === 'vehicle') return 'parked';
  if (asset.kind === 'equipment') {
    const catalogue = s.basic_catalogue as {familyKey?:string; usageProfile?:{sectorKey?:string}} | undefined;
    const family = String(asset.equipmentFamilyKey || s.familyKey || s.family_key || s.basic_family_key ||
      catalogue?.familyKey || asset.equipmentFamilyLabel || s.basic_family_label || '').toLowerCase().replace(/[^a-z0-9]+/g,'_');
    if (/^(centre|center)_pivot/.test(family) || installedEquipment.has(family)) return 'installed';
    const sector = s.sectorKey || s.sector_key || s.basic_sector_key || catalogue?.usageProfile?.sectorKey;
    const usage = s.basic_usage_profile as {sectorKey?:string} | undefined;
    if (sector === 'motor' || usage?.sectorKey === 'motor' || asset.familyIsPropelled || /(^|_)tractors?$/.test(family) || ['vehicle','tractor'].includes(insuranceCoverProfile(asset))) return 'parked';
  }
  return asset.fixedLocation ? 'fixedSite' : 'kept';
}

export function isInstalledEquipment(asset: SiteAsset) {
  return asset.kind==='equipment' && siteProfile(asset)==='installed';
}

export const noUsualBase = 'No usual base';
export function isNoBase(text: string) {
  return text === noUsualBase || text === 'No fixed location';
}

// Keep the confirmed name and pin together when either is used in a policy snapshot.
export function formatSitePin(label: string, latitude: string, longitude: string): string {
  if (!validLocationCoordinates({locationText:label,latitude,longitude})) return '';
  const gps = 'GPS ' + Number(latitude).toFixed(6) + ', ' + Number(longitude).toFixed(6);
  const name = label.trim();
  return !name || /^GPS\s+-?[\d.]+,\s*-?[\d.]+$/i.test(name) || name === 'Tracking phone' ? gps : name + ' · ' + gps;
}

export function splitSite(value: string) {
  const match = /^(?:(.+) · )?GPS (-?[\d.]+),\s*(-?[\d.]+)$/i.exec(value);
  if (match && validLocationCoordinates({locationText:'',latitude:match[2],longitude:match[3]}))
    return {label:match[1] || '',latitude:match[2],longitude:match[3]};
  return {label:isNoBase(value) ? '' : value,latitude:'',longitude:''};
}

export function siteContext(asset: SiteAsset, usualSite: string) {
  const profile = siteProfile(asset);
  const s = asset.specsJson;
  const name = asset.lastKnownLocationText?.trim() || '';
  const oneSite = (s.stockMovement || s.stock_movement) === 'one_location' || (s.insuranceMobility || s.insurance_mobility) === 'premises';
  const allowsNoBase = !asset.fixedLocation && !oneSite && !['property','installed','premises'].includes(profile);
  return {
    siteProfile:profile, assetSite:usualSite, siteFixed:asset.fixedLocation ? 'yes' : 'no',
    siteAllowsNoBase:allowsNoBase ? 'yes' : 'no',
    savedSite:formatSitePin(asset.lastKnownLocationText || '', String(asset.lastKnownLat ?? ''), String(asset.lastKnownLng ?? ''))
      || (name === 'Tracking phone' ? '' : name),
  };
}

export function insuranceSiteSuggestion(context: {siteFixed?:string; savedSite?:string; assetSite?:string; siteAllowsNoBase?:string}) {
  if (context.siteFixed === 'yes' && context.savedSite) return {label:'Fixed location', value:context.savedSite};
  const base = context.assetSite;
  if (base && !(isNoBase(base) && context.siteAllowsNoBase === 'no')) return {label:'Saved asset location', value:base};
  return undefined;
}

export function questionForSite(profile: string) {
  return Object.hasOwn(siteQuestions,profile) ? siteQuestions[profile as SiteProfile] : siteQuestions.kept;
}

export const siteContextKeys = ['siteProfile','assetSite','siteFixed','siteAllowsNoBase','savedSite'] as const;
