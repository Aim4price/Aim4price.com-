import HistoricalLicenceDetails from '../../components/leads/HistoricalLicenceDetails';
import {assetPhotoCategory} from '../../lib/asset-display-details';
import {sharedAssetPhotoUrls} from '../../lib/asset-share-snapshot';
import LeadAssetCard from '../../components/leads/LeadAssetCard';
import type {AssetLead} from '../../lib/partner-access';
import {financeAmount,financeCardDetails} from '../../lib/finance-summary';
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
export function savedPaperwork(lead:AssetLead, id:string, serial:string) {
  const members = record(lead.includedSections.registerSnapshot ?? lead.assetSnapshot.registerSnapshot).assets;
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
  for (const [label,value] of Object.entries({Make:snapshot.brandName,Model:snapshot.modelName || snapshot.typedModelName,
    Year:snapshot.yearModel,Registration:snapshot.licenseRegistrationNumber || specs.licenseRegistrationNumber || specs.registrationNumber})) {
    row[label]=typeof value==='number' ? value : text(value) || 'Not available';
  }
  const sharesValue=lead.includedSections.valuationSummary!==false;
  const assetValue=sharesValue ? financeAmount(snapshot.value ?? snapshot.valueExVat ?? snapshot.selectedValueExVat) : null;
  if (assetValue!==null) row['Asset valuation excl. VAT']=assetValue;
  const replacement=financeAmount(specs.replacementPriceExVat ?? specs.replacement_price_ex_vat ?? specs.replacementPriceUsedExVat);
  if (sharesValue && lead.includedSections.replacementPrice!==false) row['Replacement price excl. VAT']=replacement ?? 'Not available';
  const showFigures=lead.includedSections.includeFinanceFigures!==false;
  if (status==='yes' || status==='paid') {
    row.Financier=text(specs.financierName || specs.financier_name);
    if (status==='paid' && text(specs.settled)) row['Confirmed settlement date']=text(specs.settled);
    row.Agreement=text(specs.financeReferenceNumber || specs.finance_reference_number);
    if (isGroupFinance(specs.financeType ?? specs.finance_type)) row['Finance type']='Shared facility';
    else if (showFigures) {
      for (const [field,key] of [
        ['Original amount excl. VAT','financeOriginalAmountExVat'],['Monthly instalment excl. VAT','financeMonthlyPaymentExVat'],
        ['Interest rate %','financeInterestRatePercent'],['Term in months','financeTermMonths'],['Balloon excl. VAT','financeBalloonPaymentExVat'],
      ]) {
        const amount=financeAmount(specs[key] ?? specs[key.replace(/[A-Z]/g,c=>'_'+c.toLowerCase())]);
        if (amount!==null) row[field]=amount;
      }
    }
    if (status==='yes' && showFigures && row['Finance type']!=='Shared facility') {
      const balance=specs.financeCurrentOutstandingExVat ?? specs.finance_current_outstanding_ex_vat;
      row['Outstanding balance excl. VAT']=typeof balance==='string' || typeof balance==='number' ? balance : 'Not available';
      row['Balance as at']=text(specs.balanceDate);
    }
  }
  const finance=financeCardDetails(row);
  return {finance:{...finance,assetValue,photos,photoCategory:assetPhotoCategory({...snapshot,specsJson:specs})},summary:finance.summary,files};
}

export default function SharedPaperworkCard({id,title,unavailable,details}:{
  id:string; title:string; unavailable?:string; details?:ReturnType<typeof savedPaperwork>;
}) {
  const documents=!!details?.files.length && <details><summary>Shared documents ({details.files.length})</summary>
    <ul>{details.files.map((file,index)=><li key={index}><a href={file.url} target="_blank" rel="noreferrer">{file.label}</a></li>)}</ul>
  </details>;
  return <article id={'asset-'+id} className={owner.assetCardRow+' '+shared.registerRow}>
    {details?.finance ? <HistoricalLicenceDetails title={title} photos={details.finance.photos} facts={details.finance.facts} finance={details.finance}>
      {documents}
    </HistoricalLicenceDetails> : <LeadAssetCard registerLayout expanded={false} identity={<><h2>{title}</h2><p>{unavailable || details?.summary}</p></>}
      aside={details?.expiry && <div className={owner.valueBlock}><div className={owner.assetValueVatText}>
        <strong>{details.expiry}</strong><span>Expiry</span>
      </div></div>}>
      {details?.licence && <HistoricalLicenceDetails title={title} {...details.licence}/>}
      {documents}
    </LeadAssetCard>}
  </article>;
}
