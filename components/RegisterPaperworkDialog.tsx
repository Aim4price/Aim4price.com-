'use client';
import { useEffect, useState, useRef } from 'react';
import { createPortal } from './WebsitePortal';
import LeadActionDialog from './leads/LeadActionDialog';
import AssetChoiceCards from './asset-register/AssetChoiceCards';
import type {RegisterAsset} from '../app/asset-register/asset-register-client';
import DateInput from './DateInput';
import { actionFields,bookFields, paperworkFields, validateAnswers, visibleQuestion, type Answers, type PaperworkSection } from '../lib/register-paperwork';
import ui from './AssetPaperworkFields.module.css';
import styles from '../app/asset-register/page.module.css';

const titles = {
  accounting:['Acquisition and classification','Book figures','Notes and disposal'],
  insurance:['Listing and cover details'],
  finance:['Acquisition, security and dates'],
  license:['Licence type and renewal'],
};

export default function RegisterPaperworkDialog({asset,section,onClose,onSaved,documents,share}: {
  asset:{id:string;title:string}; section:PaperworkSection; onClose:()=>void; onSaved:(asset?:RegisterAsset)=>void; documents?:React.ReactNode;share?:{token:string;action:string};
}) {
  const [record,setRecord] = useState<{answers:Answers;version:string} | null>(null);
  const initial=useRef<Answers>({});
  const [page,setPage] = useState(0);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [attempt,setAttempt] = useState(0);
  const permitted=share ? actionFields(section,share.action) : undefined;
  const endpoint = share ? '/api/asset-share-links/'+share.token+'/assets/'+asset.id+'/role-paperwork?action='+encodeURIComponent(share.action) : '/api/asset-register/'+encodeURIComponent(asset.id)+'/paperwork?section='+section;
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    fetch(endpoint,{signal:controller.signal,cache:'no-store'}).then(async response => {
      if (!response.ok) throw Error('Could not load the saved details.');
      const data=await response.json();initial.current=data.answers;setRecord(data);
    }).catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  },[endpoint,attempt]);
  function change(key:string,value:string) {
    setRecord(previous => previous && {...previous,answers:{...previous.answers,[key]:value}});
    setError('');
  }
  async function save() {
    if (!record || busy) return;
    setBusy(true);
    try {
      const answers = validateAnswers(section,Object.fromEntries(Object.entries(record.answers).filter(([key])=>key!=='sharedFacility' && (!permitted || permitted.includes(key)))));
      const response = await fetch(endpoint,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({...record,answers:Object.fromEntries(Object.entries(answers).filter(([key,value])=>value!==(initial.current[key] ?? '') || (key==='bookDate'||key==='carrying'||key==='accumulated') && bookFields.some(f=>answers[f.key]!==initial.current[f.key])))})});
      const result = await response.json();
      if (!response.ok) throw Error(result.error || 'Could not save paperwork.');
      onSaved(result.item);
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not save paperwork. Try again.'); }
    finally {setBusy(false);}
  }
  const fields = [...(share ? paperworkFields[section].flat() : paperworkFields[section][page]),...(section === 'accounting' && (page === 1 || share) ? bookFields : [])];
  return createPortal(<LeadActionDialog title={titles[section][page]} assetTitle={asset.title} onClose={onClose} busy={busy}
    footer={<>
      <button type="button" className={styles.secondaryButton} disabled={busy} onClick={page ? () => setPage(page-1) : onClose}>Back</button>
      {record && (!share && page < titles[section].length-1
        ? <button type="button" className={styles.primaryButton} onClick={() => setPage(page+1)}>Next</button>
        : <button type="button" className={styles.primaryButton} disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save details'}</button>)}
    </>}>
    {error && <p role="alert">{error}</p>}
    {!record ? error ? <button type="button" onClick={() => setAttempt(attempt+1)}>Retry</button> : <p role="status">Loading paperwork…</p> :
      <div className={ui.editor}><fieldset className={ui.fields} disabled={busy}>
        {section === 'license' && share?.action === 'renew' && <>
          <label className={ui.field}><span>Licence status</span><input readOnly value={record.answers.licenseStatus || 'Unknown'}/></label>
          <label className={ui.field}><span>Expiry date</span><input readOnly value={record.answers.licenseRenewalDate || 'Expiry unknown'}/></label>
        </>}
        {fields.filter(field => (!permitted || permitted.includes(field.key)) && visibleQuestion(field,record.answers)).map(field => {
          const value = record.answers[field.key] ?? '';
          if (field.options) return <AssetChoiceCards key={field.key} label={field.label} value={value} className={ui.field}
            options={field.options.map(value => ({value,label:value}))} confirmLabel="Save choice" onChange={v => change(field.key,v)} />;
          return <label key={field.key} className={ui.field}><span>{field.label}</span>
            {field.type === 'date' ? <DateInput value={value} onValueChange={v => change(field.key,v)} /> :
              <input value={value} inputMode={field.type ? 'decimal' : 'text'} maxLength={2000} onChange={e => change(field.key,e.target.value)}/>}
          </label>;
        })}
        {section === 'accounting' && page === 2 && documents}
      </fieldset></div>}
  </LeadActionDialog>,document.body);
}
