import { reportedLicenceStatus, licenceLabels, licenceCanRenew, licenceShowsRegistration, licenceShareRenewalDate } from './licence-share-readiness';
import { currentLicenceAnswers, paperworkFields, visibleQuestion, type Answers } from './register-paperwork';
import type { AssetRegisterItem } from './asset-register-db';

export function licenceReportRow(asset: AssetRegisterItem, answers: Answers, date?:string): Record<string,string|number> {
  const status = reportedLicenceStatus(asset,date);
  const current = currentLicenceAnswers(answers,{licenseStatus:licenceLabels[status],licenseRenewalDate:licenceShareRenewalDate(asset)});
  const missing = 'Not available';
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
    value !== 'Not available' && value !== '');
}

export async function loadOwnerLicenceFacts(assetIds: string[], request: typeof fetch = fetch) {
  const ids = [...new Set(assetIds)];
  const facts = new Map<string, ReturnType<typeof licenceReportFacts>>();
  if (!ids.length) return facts;
  const response = await request('/api/asset-register/audience-report', {
    method: 'POST',
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify({ids, audience:'Licence renewal partner', date:new Date().toISOString().slice(0,10)}),
  });
  if (!response.ok) throw Error('Could not load licence paperwork for the report. Please retry.');
  const report = await response.json() as {rows:Record<string,string|number>[]};
  if (report.rows.length !== ids.length) throw Error('The asset selection changed. Reopen the report.');
  ids.forEach((id,index)=>facts.set(id,licenceReportFacts(report.rows[index])));
  return facts;
}
