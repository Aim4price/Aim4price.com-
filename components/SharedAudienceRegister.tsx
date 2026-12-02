'use client';
import type {SharedRegisterGroups} from '../lib/shared-register-groups';
import { parseLicenceStatus, licenceCanRenew } from '../lib/licence-share-readiness';
import {financeDisplayValue} from '../lib/finance-summary';
import {financeQuestionApplies} from '../lib/asset-finance-status';
import {actionFields} from '../lib/register-paperwork';
import {useState} from 'react';
import { savedDetail } from '../lib/asset-display-details';
import type {SharedRegisterMessage} from '../lib/shared-register-messages';
import type {Audience} from '../lib/register-paperwork';
import type {AudienceReport} from '../lib/register-audience-report';
import RegisterAudienceReport from './RegisterAudienceReport';
import SharedAssetCards from './asset-register/SharedAssetCards';
import {createPortal} from './WebsitePortal';
import styles from '../app/asset-register/page.module.css';

export function SharedReportDownload({ids,audience,token,canDownload=true}:{ids:string[];audience:Audience;token:string;canDownload?:boolean}) {
  const [mode,setMode]=useState<'summary'|'download'|null>(null);
  return <div className={styles.formActions}>
    {audience==='Financier' && <button type="button" className={styles.secondaryButton} onClick={()=>setMode('summary')}>Finance summary</button>}
    {canDownload && <button type="button" className={styles.primaryButton} onClick={()=>setMode('download')}>Download</button>}
    {mode && createPortal(<RegisterAudienceReport {...{ids,audience,token,mode,canDownload}} onClose={()=>setMode(null)}/>, document.body)}
  </div>;
}
/** Construct the specialist view exclusively from the rows approved for this audience. */
export default function SharedAudienceRegister({report,ids,token,canDownload,photos,businessName,umbrellaName,groups,messages,contact,actions,showFiles,guestReturnTo,backHref,readOnly}:{
  groups?:SharedRegisterGroups; businessName?:string; umbrellaName?:string; messages?:SharedRegisterMessage[];
  report:AudienceReport; ids:string[]; token:string; canDownload:boolean; photos:string[][];
  contact?:string; actions:string[]; showFiles:boolean; guestReturnTo?:string; backHref?:string; readOnly?:boolean;
}) {
  const {audience}=report;
  const valueLabel = audience==='Insurer' ? 'Individual sum insured excl. VAT' : audience==='Accountant' ? 'Carrying amount'
    : audience==='Financier' ? 'Outstanding balance excl. VAT' : 'Expiry';
  const assets = report.rows.map((row,index) => ({
    assetId:ids[index], title:String(row.Asset), photoUrls:photos[index] ?? [], publicUrl:null,
    serialNumber:'', yearModel:null, usage:'', condition:'', replacementPriceExVat:null, valueExVat:null,
  }));
  const audienceCards = report.rows.map(row => {
    const summary = [savedDetail(row['Serial / VIN']), savedDetail(row.Status ?? row['Asset class'])];
    if (audience==='Licence renewal partner') {
      summary.push(savedDetail(row.Registration));
      if (row['Renewal submitted?']==='Yes') summary.push('Renewal submitted', savedDetail(row['Submission date']));
    }
    const paid = audience==='Financier' && row.Status==='Paid off';
    const pledged = row['Pledged as security?']==='Yes';
    const released = savedDetail(row['Security release date']);
    if (paid && savedDetail(row['Confirmed settlement date'])) summary.push('Settled '+row['Confirmed settlement date']);
    if (audience==='Financier' && pledged) summary.push(paid && !released ? 'Awaiting release' : 'Pledged');
    if (audience==='Financier' && row['Finance type']==='Shared facility' && savedDetail(row.Agreement)) summary.push(String(row.Agreement));
    if (audience==='Insurer' && savedDetail(row.Renewal)) summary.push('Renews ' + row.Renewal);
    if (audience==='Accountant' && row['Fully depreciated?']==='Yes' && row['Still in use?']==='Yes') summary.push('Fully depreciated · Still in use');
    const rawValue=row[valueLabel];
    const value = savedDetail(rawValue) && audience!=='Licence renewal partner' && Number.isFinite(Number(rawValue))
      ? new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR',maximumFractionDigits:2}).format(Number(rawValue))
      : savedDetail(rawValue);
    return {
      actions:readOnly ? actions.filter(action=>action==='history') : audience==='Financier' ? actions.filter(action=>{
        const keys=actionFields('finance',action);
        return !keys.length || keys.some(key=>financeQuestionApplies(key,String(row.Status),row['Finance type']==='Shared facility',{pledged:pledged?'Yes':'No',released:released || ''}));
      }) : audience==='Accountant' && !Object.hasOwn(row,'Carrying amount') ? actions.filter(action=>action!=='books') : undefined,
      canRenew:audience==='Licence renewal partner' ? licenceCanRenew(parseLicenceStatus(row.Status) ?? 'unknown') : undefined,
      summary:summary.filter(Boolean).join(' · '), value, valueLabel,
      date:savedDetail(audience==='Accountant' ? row['Book figure date'] : audience==='Financier' ? row['Balance as at'] : ''),
      facts:Object.entries(row).filter(([key,cell]) => key!=='Asset' && savedDetail(cell))
        .map(([key,cell]):[string,string|number]=>[key,audience==='Financier' ? financeDisplayValue(key,cell) : cell]),
    };
  });
  return <SharedAssetCards groups={groups} workspaceMessages={messages} share={{assets,createdAt:report.date,senderName:businessName,umbrellaName}} audienceCards={audienceCards}
    shareToken={token} guestReturnTo={guestReturnTo} backHref={backHref}
    roleAccess={{audience,actions,showFiles,contact,canDownload,readOnly}}
    reportDownload={(canDownload || audience==='Financier') && <SharedReportDownload {...{ids,audience,token,canDownload}}/>}/>;
}
