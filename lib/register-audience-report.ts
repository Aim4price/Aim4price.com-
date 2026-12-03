import {coverTerms,describeCoverTerm} from './insurance-cover-terms';
import {pledgeFollowUp} from './finance-summary';
import {insuranceSchedule, scheduledAmountExVat} from './insurance-schedule';
import {bookVatLabel, purchaseInclVat, treatmentLabel} from './accounting-paperwork';
import {insuranceStatusLabel,insuranceCoverProfile,liabilityOnly} from './asset-insurance-cover';
import {assetFinanceStatus,financeLabels,financeQuestionApplies,isGroupFinance} from './asset-finance-status';
import { reportedLicenceStatus, licenceLabels } from './licence-share-readiness';
import { licenceReportRow } from './licence-report';
import {readContextAnswers} from './asset-context';
import {formatResolvedAssetUsage,resolveAssetUsage} from './asset-usage';
import type { AssetRegisterItem } from './asset-register-db';
import type { Answers, Audience, PaperworkSection } from './register-paperwork';
import { bookFields, paperworkFields, visibleQuestion } from './register-paperwork';

export const specialistSection: Partial<Record<Audience,PaperworkSection>> = {
  Insurer:'insurance', Financier:'finance', Accountant:'accounting', 'Licence renewal partner':'license',
};
type Cell = string | number;
export type ReportRow = Record<string,Cell>;
type Row = ReportRow;
export type AudienceReport = {businessName?:string; audience:Audience; date:string; rows:Row[]; summary:Row[]; topics?:ReportTopic[]; documents?:Array<{assetId:string;assetIndex:number;id:string;title:string}>};
export type ReportTopic = {name:'Finance'|'Accounting'|'Insurance'|'Licensing'; rows:Row[]};
const missing = 'Not recorded';
function display(value: unknown): Cell {
  return typeof value === 'number' && Number.isFinite(value) ? value : typeof value === 'string' && value.trim() ? value : missing;
}
function spec(asset:AssetRegisterItem,key:string) {
  const snake = key.replace(/[A-Z]/g, x => '_'+x.toLowerCase());
  return asset.specsJson[key] ?? asset.specsJson[snake];
}
export function audienceRow(asset:AssetRegisterItem,audience:Audience,answers:Answers,date?:string,historical=false): Row {
  if (historical) {
    // The revision includes the live paperwork fields observed at save time.
    // Drop unversioned values before running the same projection as a current report.
    const specsJson={...answers,insuranceStatus:answers.insuranceStatus || 'Unknown',licenseStatus:answers.licenseStatus || 'Unknown',
      financeStatus:answers.financeStatus || 'Unknown',financeType:answers.sharedFacility==='Yes' ? 'bulk_group' : answers.sharedFacility==='No' ? 'asset_specific' : ''};
    asset={...asset,specsJson,isLicensed:false,licenseRegistrationNumber:answers.licenseRegistrationNumber || '',
      insuredValueExVat:answers.insuredValueExVat ? Number(answers.insuredValueExVat) : null,financeNote:answers.financeNote || '',
      replacementPriceExVat:null,lastKnownLocationText:''};
  }
  if (audience === 'Licence renewal partner') return licenceReportRow(asset,answers,date);
  const row:Row = {Asset:asset.title,'Serial / VIN':display(asset.serialNumber)};
  const section = specialistSection[audience];
  const financeStatus = financeLabels[assetFinanceStatus(asset)];
  const shared = isGroupFinance(spec(asset,'financeType'));
  if (section==='finance' && !answers.paymentFrequency && spec(asset,'financeMonthlyPaymentExVat')!=null && spec(asset,'financeMonthlyPaymentExVat')!=='')
    answers={...answers,paymentFrequency:'Monthly'};
  if (section === 'insurance') answers={...answers,...insuranceSchedule(answers,asset.insuredValueExVat),insuranceStatus:insuranceStatusLabel(asset),coverProfile:insuranceCoverProfile(asset)};
  if (section) for (const field of paperworkFields[section].flat()) {
    if (field.key==='coverTerms') {
      if (visibleQuestion(field,answers)) for (const term of coverTerms(answers.coverTerms)) row['Cover terms · '+term.cover]=describeCoverTerm(term);
      continue;
    }
    if (['financeStatus','groupLimit','scheduledAmount','financeCurrentOutstandingExVat','insuredValueExVat','licenseStatus','insuranceStatus','licenseRenewalDate','licenseRegistrationNumber','insuranceInsurerName','insurancePolicyNumber','insuranceRenewalDate','financierName','financeReferenceNumber','acquisitionCost','acquisitionDate'].includes(field.key)) continue;
    // Live agreement terms and notes are read from the asset below, including older records.
    if (field.key === 'insuranceNote' || section==='finance' && field.key.startsWith('finance')) continue;
    if (section === 'finance' && !financeQuestionApplies(field.key,financeStatus,shared,answers)) continue;
    if (visibleQuestion(field,answers)) row[field.label] = display(field.key === 'cover' ? answers[field.key]?.split('\n').join(' · ') : answers[field.key]);
  }
  if (audience === 'Accountant' && answers.vatBasis === 'Including VAT') {
    const net = answers.acquisitionCost ?? spec(asset,'financeBoughtForExVat');
    if (net != null && net !== '') row['Purchase amount incl. VAT'] = purchaseInclVat(String(net), answers.acquisitionGross);
  }
  if (audience==='Accountant' && answers.bookDraft==='Yes') {
    if (answers.provisionalCarrying) row['Draft carrying amount']=answers.provisionalCarrying;
    if (answers.provisionalDepreciation) row['Draft accumulated depreciation']=answers.provisionalDepreciation;
  }
  if (audience==='Accountant' && answers.acquisitionCost && !answers.acquisitionDate) row['Purchase figure']='Provisional · acquisition date to confirm';
  if (audience === 'Accountant') return {...row,'Accounting treatment':display(treatmentLabel(answers.treatment,answers.customTreatment)),'Acquisition date':display(answers.acquisitionDate ?? spec(asset,'financeBoughtWhen')),
    'Acquisition cost excl. VAT':display(answers.acquisitionCost ?? spec(asset,'financeBoughtForExVat')),
    ...Object.fromEntries(bookFields.filter(field=>visibleQuestion(field,answers)).map(field=>[field.key==='bookDate'?'Book figure date':field.label,display(answers[field.key])]))};
  const context=readContextAnswers(asset.specsJson.contextAnswers);
  const valuationDate=display(spec(asset,'valuationLastUpdatedAt'));
  if (audience === 'Insurer') {
    Object.assign(row,{Status:answers.insuranceStatus, 'Last known location':display(asset.lastKnownLocationText),Use:display(context.machineryUse || context.use),
      Mobility:display(spec(asset,'insuranceMobility') || context.leavesPremises),'Replacement value excl. VAT':display(asset.replacementPriceExVat)});
    const liability = liabilityOnly(answers);
    if (liability) delete row['Replacement value excl. VAT'];
    if (answers.insuranceStatus !== 'Insured') {
      if (historical && answers.insuranceStatus==='Unknown' && answers.cover) row['Cover previously recorded']=answers.cover.split('\n').join(' · ');
      return row;
    }
    const group = answers.listing === 'Under a group';
    const exclusive = scheduledAmountExVat(answers.scheduledAmount,answers.vatBasis);
    const exclusiveValue = exclusive === '' ? missing : Number(exclusive);
    return {...row,
    Insurer:display(spec(asset,'insuranceInsurerName')),Policy:display(spec(asset,'insurancePolicyNumber')),
    ...(!liability ? {'Sum insured as recorded':group ? 'Group cover' : display(answers.scheduledAmount),
    'Individual sum insured excl. VAT':group ? 'Group cover' : answers.listing === 'Individually' ? exclusiveValue : missing,
    'Recorded scheduled amount excl. VAT':group ? 'Group cover' : exclusiveValue} : {}),
    Renewal:display(spec(asset,'insuranceRenewalDate')),'Insurance note':display(spec(asset,'insuranceNote'))};
  }
  const balance=spec(asset,'financeCurrentOutstandingExVat');
  const comparable=!shared && balance!=null && balance!=='' && Number.isFinite(Number(balance)) && asset.value>0 &&
    typeof valuationDate==='string' && answers.balanceDate===valuationDate.slice(0,10);
  if (audience === 'Financier') {
    Object.assign(row,{Status:financeStatus,Make:display(asset.brandName),Model:display(asset.modelName),Year:display(asset.yearModel),
      Registration:display(asset.licenseRegistrationNumber || spec(asset,'licenseRegistrationNumber') || spec(asset,'registrationNumber')),'Asset valuation excl. VAT':display(asset.value),'Valuation date':valuationDate});
    if (financeStatus === financeLabels.outright) row['Acquisition method'] = financeLabels.outright;
    if (financeStatus === financeLabels.outright || financeQuestionApplies('acquired',financeStatus,shared)) Object.assign(row,{
      'Acquisition date':display(answers.acquisitionDate ?? spec(asset,'financeBoughtWhen')),'Purchase amount excl. VAT':display(answers.acquisitionCost ?? spec(asset,'financeBoughtForExVat')),
    });
    if (historical) delete row['Asset valuation excl. VAT'];
    if (financeStatus !== 'Financed' && financeStatus !== 'Paid off') return row;
    Object.assign(row,{
      'Finance note':display(asset.financeNote),Financier:display(spec(asset,'financierName')),Agreement:display(spec(asset,'financeReferenceNumber')),
      'Finance type':shared ? 'Shared facility' : display(spec(asset,'financeType')==='asset_specific' ? 'Asset-specific finance' : undefined),
      'Recorded settlement / expiry date':display(spec(asset,'financeSettlementDate')),
    });
    if (!shared) Object.assign(row,{
      'Original amount excl. VAT':display(spec(asset,'financeOriginalAmountExVat')),...(!answers.paymentFrequency || answers.paymentFrequency==='Monthly' ? {'Monthly instalment excl. VAT':display(spec(asset,'financeMonthlyPaymentExVat'))} : {}),
      'Interest rate %':display(spec(asset,'financeInterestRatePercent')),'Term in months':display(spec(asset,'financeTermMonths')),
      'Balloon excl. VAT':display(spec(asset,'financeBalloonPaymentExVat')),
    });
    if (financeStatus === 'Financed') {
      row['Outstanding balance excl. VAT']=shared ? 'Shared facility' : display(balance);
      if (comparable) row['Indicative loan-to-value %']=Math.round(Number(balance)/asset.value*1000)/10;
    }
    return row;
  }
  if(audience==='Owner')Object.assign(row,{
    'Insurance status':insuranceStatusLabel(asset),
    'Finance status':financeStatus,
    'Licence status':licenceLabels[reportedLicenceStatus(asset,date)],
    'Valuation method':asset.selectedMethod,'Asset type':asset.kind,
    Mapped:Number.isFinite(asset.lastKnownLat)&&Number.isFinite(asset.lastKnownLng)?'Yes':'No',
    'Current value incl. VAT':Math.round(asset.value*1.15)
  });
  return {...row,Make:display(asset.brandName),Model:display(asset.modelName),Year:display(asset.yearModel),
    Usage:formatResolvedAssetUsage(resolveAssetUsage(asset),missing),Condition:display(asset.condition),'Current value excl. VAT':display(asset.value),'Replacement value excl. VAT':display(asset.replacementPriceExVat)};
}

export function audienceSummary(audience:Audience,rows:Row[],date:string): Row[] {
  const metrics = new Map<string,number>([['Assets',rows.length]]);
  const count = (key:string) => metrics.set(key,(metrics.get(key) ?? 0)+1);
  const totals = new Map<string,number>();
  const amount = (key:string,value:Cell) => {if (value !== missing && value !== '' && Number.isFinite(Number(value))) totals.set(key,(totals.get(key) ?? 0)+Number(value));};
  const end=new Date(date+'T00:00:00Z');end.setUTCMonth(end.getUTCMonth()+1);
  const horizon=end.toISOString().slice(0,10);
  const near=(value:Cell)=>typeof value==='string' && value>=date && value<=horizon;
  const yearStart=date.slice(0,4)+'-01-01';
  const followups:Row[]=[];
  const follow=(row:Row,reason:string,when:Cell)=>followups.push({Metric:String(row.Asset)+' · '+reason,Count:when,...(audience==='Insurer' || audience==='Accountant' ? {Asset:row.Asset,Action:reason,Date:when} : {})});
  for (const row of rows) {
    if (row['Follow-up']==='Waiting for information') {
      const when=String(row['Review date'] || missing);
      const due=when!==missing && when<=date;
      const info=[row['Information needed'],row['Waiting for'],row['Expected from']].filter(v=>v && v!==missing).join(' · ') || 'Information';
      follow(row,(due?'Review due · ':'Waiting for · ')+info,when===missing?'Awaiting information':when);
    }
    if (row.Status) count(String(row.Status));
    if (audience === 'Insurer') {
      if (row.Status === 'Unknown') follow(row,'Confirm insurance status','To confirm');
      if (row.Status !== 'Insured') continue;
      count('Listing · '+row['How is it listed?']);
      if (!['Individually','Under a group'].includes(String(row['How is it listed?']))) follow(row,'Confirm schedule listing','To confirm');
      amount('Individual sums insured excl. VAT',row['Individual sum insured excl. VAT']);
      if (!Object.entries(row).some(([key,value])=>key.startsWith('Cover terms · ') && String(value).startsWith('First loss')) && row['How is it listed?']==='Individually' && ['Excluding VAT','Including VAT','No VAT'].includes(String(row['Scheduled amount VAT basis'])) &&
        /^(replacement|replacement (cost|value))$/i.test(String(row['Valuation basis'])) &&
        row['Individual sum insured excl. VAT']!==missing && row['Replacement value excl. VAT']!==missing &&
        Number(row['Individual sum insured excl. VAT'])!==Number(row['Replacement value excl. VAT'])) {
        count('Scheduled amount differs from replacement value');follow(row,'Review scheduled amount',row.Renewal);
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(row.Renewal)) && String(row.Renewal)<date) follow(row,'Confirm renewed policy',row.Renewal);
      if (near(row.Renewal)) {count('Upcoming renewals');follow(row,'Policy renewal',row.Renewal);}
      if (row['How is it listed?']==='Individually' && row['Sum insured as recorded'] === missing) count('Insured amount missing');
    } else if (audience === 'Licence renewal partner') {
      if (row.Status === 'Unknown') follow(row,'Confirm licence status','To confirm');
      if (row.Status === 'Deregistration pending') follow(row,'Confirm deregistration','To confirm');
      if (row.Status === 'Licensed' || row.Status === 'Expired') {
        if (row['Renewal submitted?'] === 'Yes') count('Renewal submitted');
        if (row.Expiry === missing) count('Expiry unknown');
        else if (String(row.Expiry)<date) {count('Expiry date passed');follow(row,row['Renewal submitted?']==='Yes' ? 'Follow up submitted renewal' : String(row.Registration)+' · Expired',row.Expiry);}
        else if(near(row.Expiry)){count('Upcoming expiries');follow(row,String(row.Registration)+' · Renewal due',row.Expiry);}
      }
    } else if (audience === 'Financier') {
      if (row.Status === 'Unknown') follow(row,'Confirm finance status','To confirm');
      const securityAction=pledgeFollowUp(row);
      if(securityAction) follow(row,securityAction,'To confirm');
      if (row.Status === 'Financed') amount('Recorded asset-specific balances excl. VAT',row['Outstanding balance excl. VAT']);
      if(near(row['Agreement end date']))count('Upcoming agreement ends');
      if(near(row['Settlement quote expiry']))count('Expiring settlement quotes');
      if (row['Pledged as security?'] === 'Yes') count('Pledged');
      if (row.Status === 'Financed' && row['Balance as at'] === missing) count('Statement date missing');
    } else if (audience === 'Accountant') {
      const assetClass=String(row['Asset class']);
      count('Class · '+assetClass);
      if (row['Acquisition date'] && row['Acquisition date']!==missing) amount(assetClass+' · Acquisition cost excl. VAT',row['Acquisition cost excl. VAT']);
      amount(assetClass+' · Carrying amount · '+bookVatLabel(row['Carrying amount VAT basis']),row['Carrying amount']);
      amount(assetClass+' · Accumulated depreciation · '+bookVatLabel(row['Depreciation VAT basis']),row['Accumulated depreciation']);
      const periodStart = String(row['Financial period start'] || yearStart);
      if(String(row['Acquisition date'])>=periodStart && String(row['Acquisition date'])<=date)count('Additions year to date');
      if(String(row['Disposal date'])>=periodStart && String(row['Disposal date'])<=date)count('Disposals year to date');
      if (row['Accounting treatment'] === missing || row['Accounting treatment'] === 'Needs review') follow(row,'Review accounting treatment','To confirm');
      if (row['Accounting treatment'] === 'Other') follow(row,'Name the accounting treatment','To confirm');
      if (row['Carrying amount'] === missing) {
        count('Carrying amount missing');
        if (row['Accounting treatment'] !== missing) follow(row,'Record book value','To confirm');
      }
      else if (row['Book figure date'] && String(row['Book figure date'])<date) count('Earlier book figure');
      if (row['Fully depreciated?'] === 'Yes' && row['Still in use?'] === 'Yes') count('Fully depreciated and still in use');
    } else {
      amount('Current value excl. VAT',row['Current value excl. VAT']);
      amount('Replacement value excl. VAT',row['Replacement value excl. VAT']);
      if(row['Serial / VIN']===missing)count('Identification missing');
      if(row.Year===missing || row.Condition===missing)count('Valuation inputs missing');
      if(Number(row['Maintenance due'])>0)count('Assets with maintenance due');
      if(Number(row['Unresolved problems'])>0)count('Assets with unresolved problems');
      if(audience==='Owner'){
        for(const key of ['Insurance status','Finance status','Licence status','Asset type','Valuation method'])count(key+' · '+row[key]);
        amount('Current value incl. VAT',row['Current value incl. VAT']);
        if(row.Mapped==='Yes')count('Mapped assets');
      }
    }
  }
  const result:Row[]=[...Array.from(metrics,([Metric,Count]) => ({Metric,Count})),...Array.from(totals,([Metric,total])=>({Metric,Count:'R '+total.toLocaleString('en-ZA',{maximumFractionDigits:2})})),...followups];
  if(audience==='Owner') {
    for(const row of result){
      const key=String(row.Metric);
      row.Section=key.startsWith('Asset type ·')?'Asset types':key.startsWith('Valuation method ·') || key==='Valuation inputs missing'?'Valuation':
        key.includes('status ·')?'Status':key==='Assets' || key.includes('VAT')?'Values':'Supporting';
    }
  }
  return result;
}
