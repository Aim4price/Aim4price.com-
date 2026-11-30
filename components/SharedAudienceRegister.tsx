'use client';
import {useState} from 'react';
import type {Audience} from '../lib/register-paperwork';
import type {AudienceReport} from '../lib/register-audience-report';
import RegisterAudienceReport from './RegisterAudienceReport';
import RoleAssetActions from './RoleAssetActions';
import LeadAssetCard from './leads/LeadAssetCard';
import styles from '../app/asset-register/page.module.css';
import workspaceStyles from './WorkspacePrimitives.module.css';
import leadStyles from '../app/leads/page.module.css';
import sharedLayout from '../app/leads/shared-assets.module.css';
import shareStyles from './asset-register/SharedAssetCards.module.css';

export function SharedReportButtons({ids,audience,token,canDownload}:{ids:string[];audience:Audience;token:string;canDownload:boolean}) {
  const [mode,setMode]=useState<'summary'|'download'|null>(null);
  return <div className={styles.formActions}><button type="button" className={styles.secondaryButton} onClick={()=>setMode('summary')}>Summary</button>
    {canDownload && <button type="button" className={styles.primaryButton} onClick={()=>setMode('download')}>Download</button>}
    {mode && <RegisterAudienceReport {...{ids,audience,token,mode,canDownload}} onClose={()=>setMode(null)}/>}
  </div>;
}
export default function SharedAudienceRegister({report,ids,token,canDownload,photos,contact,actions,showFiles,guestReturnTo}:{report:AudienceReport;ids:string[];token:string;canDownload:boolean;photos:string[];contact?:string;actions:string[];showFiles:boolean;guestReturnTo?:string}) {
  const {audience}=report;
  const valueKey=audience==='Insurer'?'Individual sum insured excl. VAT':audience==='Accountant'?'Carrying amount':audience==='Financier'?'Outstanding balance excl. VAT':'Expiry';
  function cardValue(value:string | number) {
    if(value === 'Not recorded') return audience === 'Licence renewal partner' ? 'Expiry unknown' : 'Amount not recorded';
    if(audience !== 'Licence renewal partner' && Number.isFinite(Number(value))) {
      return new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR',maximumFractionDigits:2}).format(Number(value));
    }
    return value;
  }
  return <main className={`${styles.page} ${leadStyles.leadsPage} ${leadStyles.dealerOwnerParity} ${leadStyles.dealerDesktopLeads} ${shareStyles.page}`}><section className={`${styles.shell} ${workspaceStyles.shell}`}><div className={`${styles.registerPanel} ${sharedLayout.openedPanel}`}>
    <header className={shareStyles.intro}><h1>{audience} · Shared assets</h1>
      <SharedReportButtons {...{ids,audience,token,canDownload}}/>
    </header>
    <div className={leadStyles.leadStack}>{report.rows.map((row,i)=><LeadAssetCard registerLayout expanded={false} key={ids[i]} identity={<>
      {photos[i] && <img src={photos[i]} width="80" height="64" alt="" style={{objectFit:'cover'}}/>}
      <h2>{row.Asset}</h2><span>{row['Serial / VIN']} · {row.Status ?? (row['Asset class']==='Not recorded'?'Needs review':row['Asset class'])}</span>
      {audience==='Licence renewal partner' && <span>{row.Registration}{row['Renewal submitted?']==='Yes' && ' · Renewal submitted'+(row['Submission date']==='Not recorded'?'':' · '+row['Submission date'])}</span>}
      {audience==='Financier' && row['Pledged as security?']==='Yes' && <span>Pledged</span>}
      {audience==='Insurer' && row.Renewal!=='Not recorded' && <span>Renews {row.Renewal}</span>}
      {audience==='Accountant' && row['Fully depreciated?']==='Yes' && row['Still in use?']==='Yes' && <span>Fully depreciated · Still in use</span>}
    </>} aside={<><strong>{cardValue(row[valueKey])}</strong><small>{valueKey}</small>
      {audience==='Accountant' && <span>{row['Book figure date']}</span>}
      {audience==='Financier' && <span>{row['Balance as at']}</span>}</>}>
      <details><summary>Asset details</summary><dl>{Object.entries(row).map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl></details>
      <RoleAssetActions {...{token,audience,actions,showFiles,contact,guestReturnTo}} title={String(row.Asset)} id={ids[i]}/>
    </LeadAssetCard>)}</div>
  </div></section></main>;
}
