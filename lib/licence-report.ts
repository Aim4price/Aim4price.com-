import { assetLicenceStatus, licenceLabels, licenceCanRenew, licenceShowsRegistration, licenceShareRenewalDate } from './licence-share-readiness';
import { currentLicenceAnswers, paperworkFields, visibleQuestion, type Answers } from './register-paperwork';
import type { AssetRegisterItem } from './asset-register-db';

export function licenceReportRow(asset: AssetRegisterItem, answers: Answers): Record<string,string|number> {
  const status = assetLicenceStatus(asset);
  const current = currentLicenceAnswers(answers,{licenseStatus:licenceLabels[status],licenseRenewalDate:licenceShareRenewalDate(asset)});
  const missing = 'Not recorded';
  const row: Record<string,string|number> = {
    Asset: asset.title, 'Serial / VIN':asset.serialNumber || missing, Make:asset.brandName || missing,
    Model:asset.modelName || missing, Year:asset.yearModel || missing, Status:licenceLabels[status],
  };
  if (licenceShowsRegistration(status)) row.Registration = asset.licenseRegistrationNumber || missing;
  if (licenceCanRenew(status)) row.Expiry = licenceShareRenewalDate(asset) || missing;
  for (const field of paperworkFields.license.flat()) {
    if (['licenseStatus','licenseRegistrationNumber','licenseRenewalDate'].includes(field.key) || !visibleQuestion(field,current)) continue;
    const value = field.key === 'licenseNote' ? asset.specsJson.licenseNote ?? asset.specsJson.license_note : current[field.key];
    row[field.label] = String(value || missing);
  }
  return row;
}

export function licenceReportFacts(row: Record<string,string|number>) {
  return Object.entries(row).filter(([key,value]) =>
    !['Asset','Serial / VIN','Make','Model','Year','Status','Registration','Documents'].includes(key) &&
    value !== 'Not recorded' && value !== '');
}
