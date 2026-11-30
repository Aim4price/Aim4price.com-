'use client';
import { useEffect,useState } from 'react';
import LeadActionDialog from './leads/LeadActionDialog';
import { AssetChoiceDialog } from './asset-register/AssetChoiceCards';
import DateInput from './DateInput';
import { audiences, type Audience } from '../lib/register-paperwork';
import type { AudienceReport } from '../lib/register-audience-report';
import styles from '../app/asset-register/page.module.css';

export function AudiencePicker({title,onSelect,onClose}:{title:string;onSelect:(audience:Audience)=>void;onClose:()=>void}) {
  return <AssetChoiceDialog title={title} value="" options={audiences.map(value=>({value,label:value}))} onSelect={onSelect} onBack={onClose} onClose={onClose}/>;
}

export default function RegisterAudienceReport({ids,audience,mode,onClose,token,canDownload=true}:{ids:string[];audience:Audience;mode:'summary'|'download';onClose:()=>void;token?:string;canDownload?:boolean}) {
  const [date,setDate] = useState(()=>new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'}));
  const [report,setReport] = useState<AudienceReport|null>(null);
  const [activeSection,setActiveSection]=useState('Values');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [attempt,setAttempt] = useState(0);
  const payload = JSON.stringify({ids,audience,date});
  const endpoint = token ? '/api/asset-share-links/'+token+'/audience-report' : '/api/asset-register/audience-report';
  useEffect(()=>{
    const controller = new AbortController();
    setReport(null); setError('');
    if (mode==='summary' && date) fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:payload,signal:controller.signal})
      .then(async r=>{if(!r.ok) throw Error('Could not open this summary.'); return r.json();})
      .then(data=>{if(!controller.signal.aborted)setReport(data);})
      .catch(e=>{if(!controller.signal.aborted)setError(e.message);});
    return ()=>controller.abort();
  },[payload,endpoint,mode,date,attempt]);
  async function download(format:'xlsx'|'pdf') {
    if (busy || !canDownload) return;
    setError('');setBusy(true);
    try {
      const r = await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...JSON.parse(payload),format,summary:mode==='summary',expectedSummary:mode==='summary'?report?.summary:undefined})});
      if (!r.ok) throw Error('Could not download this report.');
      const url=URL.createObjectURL(await r.blob());
      const a=document.createElement('a'); a.href=url; a.download='Aim4price-'+audience+'-'+mode+'.'+format; a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch(e){setError((e as Error).message);} finally {setBusy(false);}
  }
  return <LeadActionDialog title={audience+(mode==='summary'?' summary':' register download')} assetTitle={ids.length+' assets'} onClose={onClose} busy={busy}
    footer={<>{canDownload && <button type="button" disabled={busy || !date || (mode==='summary' && !report)} className={styles.primaryButton} onClick={()=>download('pdf')}>{mode==='summary'?'Download PDF':'PDF report'}</button>}
      {canDownload && mode==='download' && <button type="button" className={styles.secondaryButton} disabled={busy || !date} onClick={()=>download('xlsx')}>Excel workbook</button>}</>}>
    {audience==='Accountant' && <label>Reporting date<DateInput value={date} onValueChange={setDate}/></label>}
    {error && <p role="alert">{error} <button type="button" onClick={()=>setAttempt(attempt+1)}>Retry</button></p>}
    {mode==='summary' && report && audience==='Owner' && <nav className={styles.summarySectionTabs} aria-label="Register summary sections">
      {['Values','Status','Valuation','Asset types','Supporting'].map(label=><button type="button" key={label} aria-pressed={activeSection===label}
        className={styles.summarySectionTab+' '+(activeSection===label?styles.summarySectionTabActive:'')} onClick={()=>setActiveSection(label)}>{label}</button>)}
    </nav>}
    {mode==='summary' && (report ? <table className={styles.summaryDataTable}><thead><tr><th>Metric</th><th>Result</th></tr></thead>
      <tbody>{report.summary.filter(row=>audience!=='Owner' || row.Section===activeSection).map(row=><tr key={row.Metric}><th>{row.Metric}</th><td>{row.Count}</td></tr>)}</tbody></table> : !error && <p role="status">Loading summary…</p>)}
  </LeadActionDialog>;
}
