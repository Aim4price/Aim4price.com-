import {isInstalledEquipment} from './asset-site';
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
type LicenceAsset = { kind?: unknown; isLicensed?: unknown; specsJson?: Record<string, unknown> | null };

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
  if (asset.kind==='equipment' && isInstalledEquipment({...asset,kind:'equipment',specsJson:specs})) return 'not_applicable';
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

export function reportedLicenceStatus(asset:LicenceAsset, date = new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'})):LicenceStatus {
  const recorded=assetLicenceStatus(asset);
  const expiry=licenceShareRenewalDate(asset);
  const parsed=new Date(expiry+'T00:00:00Z');
  return recorded==='yes' && Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10)===expiry &&
    expiry<date ? 'expired' : recorded;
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
