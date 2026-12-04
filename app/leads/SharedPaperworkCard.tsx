import HistoricalLicenceDetails from '../../components/leads/HistoricalLicenceDetails';
import {sharedAssetPhotoUrls} from '../../lib/asset-share-snapshot';
import LeadAssetCard from '../../components/leads/LeadAssetCard';
import type {AssetLead} from '../../lib/partner-access';
import {financeCardDetails} from '../../lib/finance-summary';
import type {ReportRow} from '../../lib/register-audience-report';
import {assetFinanceStatus, financeLabels,isGroupFinance} from '../../lib/asset-finance-status';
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
function savedPaperwork(lead:AssetLead, id:string, serial:string) {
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
  const photos = sharedAssetPhotoUrls([...(Array.isArray(snapshot.photos) ? snapshot.photos : []),
    ...(Array.isArray(snapshot.photoUrls) ? snapshot.photoUrls : []),snapshot.photoUrl,snapshot.photo_url,snapshot.mainPhotoUrl,snapshot.main_photo_url]);
  if (lead.leadType === 'license_renewal') {
    const status = reportedLicenceStatus(asset);
    const registration = text(specs.licenseRegistrationNumber || specs.licenceRegistrationNumber || specs.license_registration_number || specs.licence_registration_number);
    const facts:[string,string|number][] = [['Serial / VIN',serial || text(snapshot.serialNumber) || 'Not available']];
    if (snapshot.brandName) facts.push(['Make',text(snapshot.brandName)]);
    if (snapshot.modelName || snapshot.typedModelName) facts.push(['Model',text(snapshot.modelName || snapshot.typedModelName)]);
    if (snapshot.yearModel) facts.push(['Year',String(snapshot.yearModel)]);
    facts.push(['Status',licenceLabels[status]]);
    if (registration && licenceShowsRegistration(status)) facts.push(['Registration',registration]);
    const expiry = licenceCanRenew(status) ? licenceShareRenewalDate(asset) : '';
    if (expiry) facts.push(['Expiry',expiry]);
    return {licence:{facts,photos},summary:[status === 'unknown' ? 'Licence status not available' : licenceLabels[status],
      licenceShowsRegistration(status) && registration].filter(Boolean).join(' · '),
      expiry, files};
  }
  if (lead.leadType === 'insurance') {
    const status = insuranceStatusLabel(asset);
    return {summary:[status === 'Unknown' ? 'Insurance status not available' : status,text(specs.insurancePolicyNumber)].filter(Boolean).join(' · '), files};
  }
  const status = assetFinanceStatus(asset);
  const row:ReportRow={Asset:text(snapshot.title),Status:financeLabels[status],'Serial / VIN':serial || text(snapshot.serialNumber)};
  if (status==='yes' || status==='paid') {
    row.Financier=text(specs.financierName || specs.financier_name);
    row.Agreement=text(specs.financeReferenceNumber || specs.finance_reference_number);
    if (isGroupFinance(specs.financeType ?? specs.finance_type)) row['Finance type']='Shared facility';
    else if (status==='yes') {
      const balance=specs.financeCurrentOutstandingExVat ?? specs.finance_current_outstanding_ex_vat;
      if (typeof balance==='string' || typeof balance==='number') row['Outstanding balance excl. VAT']=balance;
      row['Balance as at']=text(specs.balanceDate);
    }
  }
  const finance=financeCardDetails(row);
  return {finance:{...finance,photos},summary:finance.summary,files};
}

export default function SharedPaperworkCard({id,title,unavailable,lead,serial=''}:{
  id:string; title:string; unavailable?:string; lead?:AssetLead; serial?:string;
}) {
  const details = !unavailable && lead ? savedPaperwork(lead,id,serial) : undefined;
  return <article id={'asset-'+id} className={owner.assetCardRow+' '+shared.registerRow}>
    <LeadAssetCard registerLayout expanded={false} identity={<><h2>{title}</h2><p>{unavailable || details?.summary}</p></>}
      aside={details?.finance ? <div className={owner.valueBlock}><div className={owner.assetValueVatText}>
        <strong>{details.finance.value}</strong><span>{details.finance.valueLabel}</span>{details.finance.date && <span>{details.finance.date}</span>}
      </div></div> : details?.expiry && <div className={owner.valueBlock}><div className={owner.assetValueVatText}>
        <strong>{details.expiry}</strong><span>Expiry</span>
      </div></div>}>
      {details?.licence && <HistoricalLicenceDetails title={title} {...details.licence}/>}
      {details?.finance && <HistoricalLicenceDetails finance title={title} {...details.finance}/>}
      {!!details?.files.length && <details><summary>Shared documents ({details.files.length})</summary>
        <ul>{details.files.map((file,index)=><li key={index}><a href={file.url} target="_blank" rel="noreferrer">{file.label}</a></li>)}</ul></details>}
    </LeadAssetCard>
  </article>;
}
