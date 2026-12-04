export const licenceLabels = {
  yes: 'Licensed',
  expired: 'Expired',
  no: 'Unlicensed',
  deregistration_pending: 'Deregistration pending',
  deregistered: 'Deregistered',
  unknown: 'Unknown',
  not_applicable: 'Not applicable',
} as const;

export type LicenceStatus = keyof typeof licenceLabels;
type EquipmentDescriptor = {
  specsJson?: Record<string, unknown> | null;
  equipmentFamilyKey?: string;
  equipmentFamilyLabel?: string;
};
type LicenceAsset = EquipmentDescriptor & { kind?: unknown; isLicensed?: unknown };

// These families describe installed equipment. A fixed telehandler or a stationary
// concrete pump can still travel between jobs and does not belong in this list.
const installedEquipment = new Set([
  'dock_leveller', 'fixed_lift_table', 'overhead_travelling_crane', 'industrial_bucket_elevator',
  'stationary_asphalt_plant', 'stationary_concrete_batching_plant',
]);

export function equipmentFamilyKey(asset: EquipmentDescriptor): string {
  const specs = asset.specsJson ?? {};
  const catalogue = specs.basic_catalogue as {familyKey?: string} | undefined;
  const family = asset.equipmentFamilyKey || specs.familyKey || specs.family_key || specs.basic_family_key ||
    catalogue?.familyKey || asset.equipmentFamilyLabel || specs.basic_family_label || '';
  return String(family).toLowerCase().replace(/[^a-z0-9]+/g, '_');
}

export function isInstalledEquipmentFamily(family: string): boolean {
  return /^(centre|center)_pivot/.test(family) || installedEquipment.has(family);
}

export function licenceApplies(kind: unknown) {
  return kind === 'vehicle' || kind === 'tractor' || kind === 'equipment';
}

export function parseLicenceStatus(value: unknown): LicenceStatus | undefined {
  const key = String(value ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (Object.hasOwn(licenceLabels, key)) return key as LicenceStatus;
  if (['licensed','licenced','true','y','is_licensed'].includes(key)) return 'yes';
  if (['unlicensed','unlicenced','not_licensed','not_licenced','false','n'].includes(key)) return 'no';
  if (key === 'scrapped_/_deregistered') return 'deregistered';
  if (['n/a','na','n_a','not_aplicable','not_relevant','does_not_apply'].includes(key)) return 'not_applicable';
  if (['not_sure','unsure'].includes(key)) return 'unknown';
}

export function assetLicenceStatus(asset: LicenceAsset): LicenceStatus {
  if (asset.kind && !licenceApplies(asset.kind)) return 'not_applicable';
  const specs = asset.specsJson ?? {};
  const status = [specs.licenseStatus,specs.license_status,specs.licensedStatus,specs.licensed_status,
    specs.licenceStatus,specs.licence_status,specs.licencedStatus,specs.licenced_status].map(parseLicenceStatus).find(Boolean);
  if (status && status!=='unknown') return status;
  if (asset.isLicensed===true) return 'yes';
  if (asset.kind==='equipment' && isInstalledEquipmentFamily(equipmentFamilyKey(asset))) return 'not_applicable';
  return status || 'unknown';
}

export function licenceCanRenew(status: LicenceStatus) {
  return status === 'yes' || status === 'expired';
}

export function licenceShowsRegistration(status: LicenceStatus) {
  return status !== 'unknown' && status !== 'not_applicable';
}

export function licenceShareRenewalDate(asset: LicenceAsset): string {
  const specs = asset.specsJson ?? {};
  return String(specs.licenseRenewalDate || specs.license_renewal_date || specs.licenceRenewalDate || specs.licence_renewal_date || '').trim();
}

export function licenceShareMissingDetails(asset: LicenceAsset): string[] {
  const missing: string[] = [];
  if (!licenceCanRenew(assetLicenceStatus(asset))) missing.push('Licensed or expired status');
  const date = licenceShareRenewalDate(asset);
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0,10) !== date) missing.push('Valid renewal / expiry date');
  return missing;
}

export function licenceDiscExpired(expiry: string, date = new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'})) {
  const parsed = new Date(expiry+'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10) === expiry && expiry < date;
}

export function reportedLicenceStatus(asset:LicenceAsset, date?:string):LicenceStatus {
  const recorded = assetLicenceStatus(asset);
  return recorded === 'yes' && licenceDiscExpired(licenceShareRenewalDate(asset), date) ? 'expired' : recorded;
}

export function licenceStatusCounts(assets: readonly LicenceAsset[], date?:string) {
  const counts = new Map<LicenceStatus,number>();
  for (const asset of assets) {
    const status = reportedLicenceStatus(asset,date);
    counts.set(status,(counts.get(status) ?? 0) + 1);
  }
  return Object.entries(licenceLabels).flatMap(([status,label]) => {
    const count = counts.get(status as LicenceStatus);
    return count ? [{label,count}] : [];
  });
}
