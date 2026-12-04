'use client';
import type {SharedRegisterGroups} from '../lib/shared-register-groups';
import {accountantCard} from '../lib/accountant-card';
import {financeAmount,financeCardDetails} from '../lib/finance-summary';
import {financeQuestionApplies} from '../lib/asset-finance-status';
import {actionFields} from '../lib/register-paperwork';
import { savedDetail } from '../lib/asset-display-details';
import type {SharedRegisterMessage} from '../lib/shared-register-messages';
import type {Audience} from '../lib/register-paperwork';
import type {AudienceReport} from '../lib/register-audience-report';
import SharedAssetCards from './asset-register/SharedAssetCards';

/** Construct the specialist view exclusively from the rows approved for this audience. */
export default function SharedAudienceRegister({report,ids,token,canDownload,photos,businessName,umbrellaName,groups,messages,readOwner,actions,showFiles,guestReturnTo,readOnly,fieldRules,financeExportVersions}:{
  groups?:SharedRegisterGroups; businessName?:string; umbrellaName?:string; messages?:SharedRegisterMessage[];
  report:AudienceReport; ids:string[]; token:string; canDownload:boolean; photos:string[][];
  financeExportVersions?:Record<string,string>;fieldRules?:({serial:boolean;year:boolean}|undefined)[]; readOwner?:string; actions:string[]; showFiles:boolean; guestReturnTo?:string; readOnly?:boolean;
}) {
  const {audience}=report;
  const valueLabel = audience==='Insurer' ? 'Individual sum insured excl. VAT' : audience==='Accountant' ? 'Carrying amount'
    : audience==='Financier' ? 'Asset valuation excl. VAT' : 'Expiry';
  const assets = report.rows.map((row,index) => ({
    assetId:ids[index], title:String(row.Asset), photoUrls:photos[index] ?? [], publicUrl:null,
    serialNumber:savedDetail(row['Serial / VIN']), yearModel:null, usage:'', condition:'', replacementPriceExVat:audience==='Financier' ? financeAmount(row['Replacement price excl. VAT']) : null,
    valueExVat:audience==='Financier' ? financeAmount(row['Asset valuation excl. VAT']) : null,
  }));
  const audienceCards = report.rows.map((row,index) => {
    const status = savedDetail(row.Status ?? row['Asset class']);
    const summary = [savedDetail(row['Serial / VIN']), status];
    if (audience==='Licence renewal partner') {
      if (!status) summary.push(row.Status === 'Not applicable' ? 'Licence not applicable' : 'Licence status not available');
      summary.push(savedDetail(row.Registration));
    }
    const pledged = row['Pledged as security?']==='Yes';
    const released = savedDetail(row['Security release date']);
    if (audience==='Insurer' && savedDetail(row.Renewal)) summary.push('Renews ' + row.Renewal);
    const accounting=audience==='Accountant' ? accountantCard(row) : undefined;
    const finance=audience==='Financier' ? financeCardDetails(row,report.facilitiesByAsset?.[ids[index]]) : undefined;
    const rawValue=row[valueLabel];
    const value = savedDetail(rawValue) && audience!=='Licence renewal partner' && Number.isFinite(Number(rawValue))
      ? new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR',maximumFractionDigits:2}).format(Number(rawValue))
      : rawValue === 'Not available' ? rawValue : savedDetail(rawValue);
    return {
      photoCategory:report.photoCategories?.[ids[index]],
      editorSubtitle:audience==='Licence renewal partner' && savedDetail(row.Year) ? `Year model: ${row.Year}` : undefined,
      actions:readOnly ? actions.filter(action=>action==='history') : audience==='Licence renewal partner' ? actions.filter(action=>
        (action!=='yearModel' || fieldRules?.[index]?.year!==false) && (action!=='serialNumber' || fieldRules?.[index]?.serial!==false)) : audience==='Financier' ? actions.filter(action=>{
        if (action==='serialNumber' && fieldRules?.[index]?.serial===false || action==='viewDocuments') return false;
        if (action==='balance' && !Object.hasOwn(row,'Outstanding balance excl. VAT')) return false;
        const keys=actionFields('finance',action);
        return !keys.length || keys.some(key=>financeQuestionApplies(key,String(row.Status),row['Finance type']==='Shared facility',{pledged:pledged?'Yes':'No',released:released || ''}));
      }) : audience==='Accountant' && !Object.hasOwn(row,'Carrying amount') ? actions.filter(action=>action!=='books') : undefined,
      accounting:accounting && {row,needsBooks:accounting.needsBooks},
      summary:accounting?.summary ?? finance?.summary ?? summary.filter(Boolean).join(' · '), position:finance?.position,pledge:finance?.pledge,
      expandedSummary:finance?.expandedSummary,balanceAsAt:finance?.balanceAsAt,gap:finance?.gap,value:accounting?.value ?? value,valueLabel:accounting?.valueLabel ?? valueLabel,
      date:accounting?.date || '',
      facts:finance?.facts ?? Object.entries(row).filter(([key,cell])=>{
        if (key==='Asset') return false;
        if (audience!=='Licence renewal partner') return Boolean(savedDetail(cell));
        const rules=fieldRules?.[index];
        if ((key==='Year' && rules?.year===false) || (rules?.serial===false && ['Serial / VIN','Make','Model'].includes(key))) return false;
        return savedDetail(cell) || key==='Serial / VIN' || key==='Status' || !readOnly && ((key==='Year' && actions.includes('yearModel')) || (['Make','Model'].includes(key) && actions.includes('assetIdentity')));
      })
        .map(([key,cell]):[string,string|number]=>[key,cell]),
    };
  });
  return <SharedAssetCards groups={groups} workspaceMessages={messages} readOwner={readOwner} share={{assets,createdAt:report.date,senderName:businessName,umbrellaName}} audienceCards={audienceCards}
    shareToken={token} guestReturnTo={guestReturnTo}
    roleAccess={{audience,financeExportVersions,actions,showFiles,canDownload,readOnly}}
    />;
}
