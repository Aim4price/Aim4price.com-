'use client';
import { audienceDisplayLabel, dealerOrSupplier } from '../lib/asset-partner-labels';
import { useEffect, useId, useState, type ReactNode } from 'react';
import LeadActionDialog from './leads/LeadActionDialog';
import InsideShareDialog from './asset-register/InsideShareDialog';
import AssetDetailIcon from './asset-register/AssetDetailIcon';
import AssetOptionIcon from './asset-register/AssetOptionIcon';
import { renderQuoteOptionIcon } from './asset-register/ShareRecipientIcons';
import type {RegisterAsset} from '../app/asset-register/asset-register-client';
import PartnerSummary from './PartnerSummary';
import {partnerSummary} from '../lib/partner-summary';
import licenceStyles from './LicenceSummary.module.css';
import { licenceDisplayDate } from '../lib/licence-summary';
import DateInput from './DateInput';
import AccountantYearEnd, { type ReportRegister, type SaveYearEnd } from './asset-register/AccountantYearEnd';
import type { Audience } from '../lib/register-paperwork';
import type { AudienceReport } from '../lib/register-audience-report';
import styles from '../app/asset-register/page.module.css';

const reportAudiences = [
  { id: 'Owner', tone: 'owner', description: 'All relevant asset details', icon: <AssetOptionIcon value="home" /> },
  { id: 'Dealer', tone: 'replacement_quote', description: dealerOrSupplier.description, icon: renderQuoteOptionIcon('replacement_quote') },
  { id: 'Financier', tone: 'finance', description: 'Agreements and balances', icon: renderQuoteOptionIcon('finance') },
  { id: 'Accountant', tone: 'finance', description: 'Book values and depreciation', icon: <AssetDetailIcon kind="calculator" /> },
  { id: 'Insurer', tone: 'insurance', description: 'Cover and insured values', icon: renderQuoteOptionIcon('insurance') },
  { id: 'Licence renewal partner', tone: 'license_renewal', description: 'Registration and expiry dates', icon: renderQuoteOptionIcon('license_renewal') },
] as const satisfies ReadonlyArray<{ id: Audience; tone: string; description: string; icon: ReactNode }>;

export function AudiencePicker({ mode, onSelect, onClose }: {
  mode: 'summary' | 'download';
  onSelect: (audience: Audience) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  return <InsideShareDialog titleId={titleId} columns={3}
    title={mode === 'summary' ? 'Who is this summary for?' : 'Who is this document for?'}
    subtitle="Choose whose view to include."
    closeLabel="Close audience selection" onClose={onClose}
    options={reportAudiences.map(option => ({ ...option, title: audienceDisplayLabel(option.id), onSelect: () => onSelect(option.id) }))} />;
}

export default function RegisterAudienceReport({ids,audience,mode,onClose,token,canDownload=true,registerIds,filterDisposals,yearEndRegisters,onSaveYearEnd}:{ids:string[];audience:Audience;mode:'summary'|'download';onClose:()=>void;token?:string;canDownload?:boolean;registerIds?:string[];filterDisposals?:(assets:RegisterAsset[])=>string[];yearEndRegisters?:ReportRegister[];onSaveYearEnd?:SaveYearEnd}) {
  const [date,setDate] = useState(()=>new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'}));
  const [report,setReport] = useState<AudienceReport|null>(null);
  const presentation = mode === 'summary' ? partnerSummary(audience,report?.summary ?? []) : null;
  const [activeSection,setActiveSection]=useState('Overview');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [attempt,setAttempt] = useState(0);
  const [disposed,setDisposed]=useState<{key:string;ids:string[]}|null>(null);
  const [editingYearEnd,setEditingYearEnd] = useState(false);
  const periodsKey=audience==='Accountant' ? JSON.stringify((yearEndRegisters ?? []).map(r=>[r.id,r.financialYearEnd])) : '';
  const archiveBody=audience==='Accountant' && !token && registerIds ? JSON.stringify({ids:[],audience,date,registerIds,disposals:true}) : '';
  const archiveKey=archiveBody ? archiveBody+'|'+periodsKey : '';
  const archiveReady=!archiveKey || disposed?.key===archiveKey;
  useEffect(()=>{
    if(!archiveKey || !date || !filterDisposals)return;
    const c=new AbortController();
    fetch('/api/asset-register/audience-report',{method:'POST',headers:{'Content-Type':'application/json'},body:archiveBody,signal:c.signal})
      .then(async r=>{if(!r.ok)throw Error('Could not load disposals for this period.');return r.json();})
      .then(d=>{if(!c.signal.aborted)setDisposed({key:archiveKey,ids:filterDisposals(d.assets)});})
      .catch(e=>{if(!c.signal.aborted)setError(e.message);});
    return ()=>c.abort();
  },[archiveBody,archiveKey,date,filterDisposals,attempt]);
  const scopedIds=[...new Set([...ids,...(archiveKey && disposed?.key===archiveKey ? disposed.ids : [])])];
  const payload = JSON.stringify({ids:scopedIds,audience,date});
  const endpoint = token ? '/api/asset-share-links/'+token+'/audience-report' : '/api/asset-register/audience-report';
  useEffect(()=>{
    const controller = new AbortController();
    setReport(null); setError('');
    if (mode==='summary' && date && archiveReady) fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:payload,signal:controller.signal})
      .then(async r=>{if(!r.ok) throw Error('Could not open this summary.'); return r.json();})
      .then(data=>{if(!controller.signal.aborted)setReport(data);})
      .catch(e=>{if(!controller.signal.aborted)setError(e.message);});
    return ()=>controller.abort();
  },[payload,endpoint,mode,date,attempt,archiveReady,periodsKey]);
  const sections = [...new Set(report?.summary.map(row => String(row.Section)) ?? [])];
  const visibleSection = sections.includes(activeSection) ? activeSection : sections[0];
  async function download(format:'xlsx'|'pdf') {
    if (busy || editingYearEnd || !canDownload || !archiveReady) return;
    setError('');setBusy(true);
    try {
      const r = await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...JSON.parse(payload),format,summary:mode==='summary',expectedSummary:mode==='summary'?report?.summary:undefined})});
      if (r.status === 409) throw Error('The register has changed. Refresh the summary and download again.');
      if (!r.ok) throw Error('Could not download this report.');
      const url=URL.createObjectURL(await r.blob());
      const a=document.createElement('a'); a.href=url; a.download=presentation ? 'Aim4price-'+presentation.title.replaceAll(' ','-')+'-'+date+'.'+format : 'Aim4price-'+audienceDisplayLabel(audience).replaceAll(' ','-')+'-'+mode+'.'+format; a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch(e){setError((e as Error).message);} finally {setBusy(false);}
  }
  return <LeadActionDialog title={presentation ? presentation.title : audienceDisplayLabel(audience)+(mode==='summary'?' summary':' register download')}
    className={presentation ? licenceStyles.dialog : undefined}
    assetTitle={presentation ? presentation.subtitle+' as at '+licenceDisplayDate(date)+'.' : scopedIds.length+' assets'} onClose={onClose} busy={busy}
    footer={<>{canDownload && <button type="button" disabled={busy || editingYearEnd || !archiveReady || !date || (mode==='summary' && !report)} className={styles.primaryButton} onClick={()=>download('pdf')}>{mode==='summary'?'Download PDF':'PDF report'}</button>}
      {canDownload && mode==='download' && <button type="button" className={styles.secondaryButton} disabled={busy || editingYearEnd || !archiveReady || !date} onClick={()=>download('xlsx')}>Excel workbook</button>}</>}>
    {audience==='Accountant' && <label>Reporting date<DateInput value={date} onValueChange={setDate}/></label>}
    {audience==='Accountant' && !token && onSaveYearEnd && yearEndRegisters && <AccountantYearEnd
      registers={yearEndRegisters} date={date} onSave={onSaveYearEnd} onEditingChange={setEditingYearEnd} disabled={busy}/>}
    {error && <p role="alert">{error} <button type="button" onClick={()=>setAttempt(attempt+1)}>Retry</button></p>}
    {mode==='summary' && report && audience==='Owner' && <nav className={styles.summarySectionTabs} aria-label="Register summary sections">
      {sections.map(label=><button type="button" key={label} aria-pressed={visibleSection===label}
        className={styles.summarySectionTab+' '+(visibleSection===label?styles.summarySectionTabActive:'')} onClick={()=>setActiveSection(label)}>{label}</button>)}
    </nav>}
    {mode==='summary' && (report ? presentation ? <PartnerSummary key={audience} summary={presentation}/> : <table className={styles.summaryDataTable}><thead><tr><th>Metric</th><th>Result</th></tr></thead>
      <tbody>{report.summary.filter(row=>audience!=='Owner' || row.Section===visibleSection).map((row,index)=><tr key={index}><th>{row.Metric}</th><td>{row.Count}</td></tr>)}</tbody></table> : !error && <p role="status">Loading summary…</p>)}
  </LeadActionDialog>;
}
