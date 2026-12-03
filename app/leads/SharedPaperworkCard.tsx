import LeadAssetCard from '../../components/leads/LeadAssetCard';
import type {AssetLead} from '../../lib/partner-access';
import {assetFinanceStatus, financeLabels} from '../../lib/asset-finance-status';
import {insuranceStatusLabel} from '../../lib/asset-insurance-cover';
import {licenceCanRenew, licenceLabels, licenceShareRenewalDate, licenceShowsRegistration, reportedLicenceStatus} from '../../lib/licence-share-readiness';
import owner from '../asset-register/page.module.css';
import shared from './shared-assets.module.css';

function record(value:unknown): Record<string,unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string,unknown> : {};
}

function text(value:unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

// Historical direct shares contain the fields and files provided at the time of sharing.
function savedPaperwork(lead:AssetLead, id:string) {
  const members = record(lead.includedSections.registerSnapshot).assets;
  const snapshot = Array.isArray(members) ? record(members.find(member => record(member).id === id))
    : lead.assetRegisterItemId === id ? lead.assetSnapshot : {};
  const specs = {...snapshot,...record(snapshot.specsJson)};
  const asset = {kind:snapshot.kind, specsJson:specs, isLicensed:snapshot.isLicensed,
    isFinanced:typeof snapshot.isFinanced === 'boolean' ? snapshot.isFinanced : undefined,
    isInsured:typeof snapshot.isInsured === 'boolean' ? snapshot.isInsured : undefined};
  const files = Array.isArray(snapshot.documents) ? snapshot.documents.map(record).flatMap(file => {
    const url = text(file.url);
    return /^(?:https?:\/\/|\/(?!\/))/i.test(url) ? [{url,label:text(file.fileName) || 'Shared document'}] : [];
  }) : [];
  if (lead.leadType === 'license_renewal') {
    const status = reportedLicenceStatus(asset);
    const registration = text(specs.licenseRegistrationNumber || specs.licenceRegistrationNumber || specs.license_registration_number || specs.licence_registration_number);
    return {summary:[status === 'unknown' ? 'Licence status not available' : licenceLabels[status],
      licenceShowsRegistration(status) && registration].filter(Boolean).join(' · '),
      expiry:licenceCanRenew(status) ? licenceShareRenewalDate(asset) : '', files};
  }
  if (lead.leadType === 'insurance') {
    const status = insuranceStatusLabel(asset);
    return {summary:[status === 'Unknown' ? 'Insurance status not available' : status,text(specs.insurancePolicyNumber)].filter(Boolean).join(' · '), files};
  }
  const status = assetFinanceStatus(asset);
  return {summary:[status === 'unknown' ? 'Finance status not available' : financeLabels[status],text(specs.financeReferenceNumber)].filter(Boolean).join(' · '), files};
}

export default function SharedPaperworkCard({id,title,unavailable,lead}:{
  id:string; title:string; unavailable?:string; lead?:AssetLead;
}) {
  const details = lead && savedPaperwork(lead,id);
  return <article id={'asset-'+id} className={owner.assetCardRow+' '+shared.registerRow}>
    <LeadAssetCard registerLayout expanded={false} identity={<><h2>{title}</h2><p>{unavailable || details?.summary}</p></>}
      aside={details?.expiry && <div className={owner.valueBlock}><div className={owner.assetValueVatText}>
        <strong>{details.expiry}</strong><span>Expiry</span>
      </div></div>}>
      {!!details?.files.length && <details><summary>Shared documents ({details.files.length})</summary>
        <ul>{details.files.map((file,index)=><li key={index}><a href={file.url} target="_blank" rel="noreferrer">{file.label}</a></li>)}</ul></details>}
    </LeadAssetCard>
  </article>;
}
