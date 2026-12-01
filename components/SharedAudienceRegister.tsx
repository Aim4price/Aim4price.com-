'use client';
import {useState} from 'react';
import { savedDetail } from '../lib/asset-display-details';
import type {Audience} from '../lib/register-paperwork';
import type {AudienceReport} from '../lib/register-audience-report';
import RegisterAudienceReport from './RegisterAudienceReport';
import SharedAssetCards from './asset-register/SharedAssetCards';
import {createPortal} from './WebsitePortal';
import styles from '../app/asset-register/page.module.css';

export function SharedReportButtons({ids,audience,token,canDownload}:{ids:string[];audience:Audience;token:string;canDownload:boolean}) {
  const [mode,setMode]=useState<'summary'|'download'|null>(null);
  return <div className={styles.formActions}><button type="button" className={styles.secondaryButton} onClick={()=>setMode('summary')}>Summary</button>
    {canDownload && <button type="button" className={styles.primaryButton} onClick={()=>setMode('download')}>Download</button>}
    {mode && createPortal(<RegisterAudienceReport {...{ids,audience,token,mode,canDownload}} onClose={()=>setMode(null)}/>, document.body)}
  </div>;
}
/** Construct the specialist view exclusively from the rows approved for this audience. */
export default function SharedAudienceRegister({report,ids,token,canDownload,photos,contact,actions,showFiles,guestReturnTo,backHref}:{
  report:AudienceReport; ids:string[]; token:string; canDownload:boolean; photos:string[][];
  contact?:string; actions:string[]; showFiles:boolean; guestReturnTo?:string; backHref?:string;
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
    if (audience==='Financier' && row['Pledged as security?']==='Yes') summary.push('Pledged');
    if (audience==='Insurer' && savedDetail(row.Renewal)) summary.push('Renews ' + row.Renewal);
    if (audience==='Accountant' && row['Fully depreciated?']==='Yes' && row['Still in use?']==='Yes') summary.push('Fully depreciated · Still in use');
    const rawValue=row[valueLabel];
    const value = savedDetail(rawValue) && audience!=='Licence renewal partner' && Number.isFinite(Number(rawValue))
      ? new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR',maximumFractionDigits:2}).format(Number(rawValue))
      : savedDetail(rawValue);
    return {
      summary:summary.filter(Boolean).join(' · '), value, valueLabel,
      date:savedDetail(audience==='Accountant' ? row['Book figure date'] : audience==='Financier' ? row['Balance as at'] : ''),
      facts:Object.entries(row).filter(([key,cell]) => key!=='Asset' && savedDetail(cell)),
    };
  });
  return <SharedAssetCards share={{assets,createdAt:report.date}} audienceCards={audienceCards}
    shareToken={token} guestReturnTo={guestReturnTo} backHref={backHref}
    roleAccess={{audience,actions,showFiles,contact,canDownload}}
    reportActions={<SharedReportButtons {...{ids,audience,token,canDownload}}/>}/>;
}
