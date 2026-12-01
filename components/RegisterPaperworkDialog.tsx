'use client';
import {financeQuestionApplies} from '../lib/asset-finance-status';
import { useEffect, useState, useRef } from 'react';
import { createPortal } from './WebsitePortal';
import LeadActionDialog from './leads/LeadActionDialog';
import { RegisterPaperworkField } from './RegisterPaperworkRecord';
import type {RegisterAsset} from '../app/asset-register/asset-register-client';
import { actionFields,bookFields, paperworkFields, validateAnswers, visibleQuestion, type Answers, type PaperworkSection } from '../lib/register-paperwork';
import ui from './AssetPaperworkFields.module.css';
import styles from '../app/asset-register/page.module.css';

const titles = {
  accounting:'Acquisition and classification',
  insurance:'Listing and cover details',
  finance:'Finance details',
  license:'Licence type and renewal',
};

const financePages = [
  ['financierName', 'financeReferenceNumber'], ['acquired'], ['agreementEnd'], ['pledged'], ['facility'],
  ['financeCurrentOutstandingExVat', 'balanceDate'], ['quote', 'quoteExpiry'], ['settled'], ['released'],
];

export default function RegisterPaperworkDialog({asset,section,onClose,onSaved,share}: {
  asset:{id:string;title:string}; section:PaperworkSection; onClose:()=>void; onSaved:(asset?:RegisterAsset)=>void; share:{token:string;action:string};
}) {
  const [record,setRecord] = useState<{answers:Answers;version:string} | null>(null);
  const initial=useRef<Answers>({});
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [attempt,setAttempt] = useState(0);
  const [pageIndex,setPageIndex] = useState(0);
  const permitted=actionFields(section,share.action).filter(key=>section!=='finance' || (record && financeQuestionApplies(key,record.answers.financeStatus,record.answers.sharedFacility==='Yes',record.answers)));
  const endpoint = '/api/asset-share-links/'+share.token+'/assets/'+asset.id+'/role-paperwork?action='+encodeURIComponent(share.action);
  useEffect(() => {
    const controller = new AbortController();
    setPageIndex(0);
    setRecord(null);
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
      const answers = validateAnswers(section,Object.fromEntries(Object.entries(record.answers).filter(([key])=>key!=='sharedFacility' && permitted.includes(key) && (section !== 'license' || visibleQuestion(fields.find(field=>field.key===key)!,record.answers)))));
      const response = await fetch(endpoint,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({...record,answers:Object.fromEntries(Object.entries(answers).filter(([key,value])=>value!==(initial.current[key] ?? '') || (key==='bookDate'||key==='carrying'||key==='accumulated') && bookFields.some(f=>answers[f.key]!==initial.current[f.key])))})});
      const result = await response.json();
      if (!response.ok) throw Error(result.error || 'Could not save paperwork.');
      onSaved(result.item);
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not save paperwork. Try again.'); }
    finally {setBusy(false);}
  }
  const fields = [...paperworkFields[section].flat(),...(section === 'accounting' ? bookFields : [])];
  const applicable = record ? fields.filter(field=>permitted.includes(field.key) && visibleQuestion(field,record.answers)) : [];
  const pages = section === 'finance' ? financePages.map(keys=>keys.flatMap(key=>applicable.filter(field=>field.key===key))).filter(page=>page.length) : [applicable];
  const page = Math.max(0,Math.min(pageIndex,pages.length-1));
  const visibleFields = pages[page] ?? [];
  function next() {
    if (!record) return;
    try {
      validateAnswers(section, Object.fromEntries(visibleFields.map(field=>[field.key,record.answers[field.key] ?? ''])));
      setError('');
      setPageIndex(page+1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Check the details.');
    }
  }
  const canRenew = ['Licensed','Expired'].includes(record?.answers.licenseStatus ?? '');
  return createPortal(<LeadActionDialog className={section === 'finance' ? ui.partnerFinance : undefined} title={titles[section]} assetTitle={asset.title} onClose={onClose} busy={busy}
    footer={<>
      <button type="button" className={styles.secondaryButton} disabled={busy} onClick={page > 0 ? () => {setError(''); setPageIndex(page-1);} : onClose}>Back</button>
      {page + 1 < pages.length && <button type="button" className={styles.primaryButton} disabled={busy} onClick={next}>Next</button>}
      {page + 1 >= pages.length && record && permitted.length > 0 && !(section==='license' && share.action==='renew' && !canRenew) && <button type="button" className={styles.primaryButton} disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save details'}</button>}
    </>}>
    {error && <p role="alert">{error}</p>}
    {!record ? error ? <button type="button" onClick={() => setAttempt(attempt+1)}>Retry</button> : <p role="status">Loading paperwork…</p> :
      <div data-finance-slide={section === 'finance' || undefined} className={ui.editor}><fieldset className={ui.fields} disabled={busy}>
        {section === 'finance' && !permitted.length && <p>This action does not apply to the current finance status.</p>}
        {section === 'license' && share?.action === 'renew' && canRenew && <>
          <label className={ui.field}><span>Licence status</span><input readOnly value={record.answers.licenseStatus || 'Unknown'}/></label>
          <label className={ui.field}><span>Expiry date</span><input readOnly value={record.answers.licenseRenewalDate || 'Expiry unknown'}/></label>
        </>}
        {section === 'license' && share.action === 'renew' && !fields.some(field=>permitted.includes(field.key) && visibleQuestion(field,record.answers)) &&
          <p>Renewal applies to licensed or expired discs.</p>}
        {visibleFields.map(field =>
          <RegisterPaperworkField pagedChoices={section === 'finance'} key={field.key} field={field} value={record.answers[field.key] ?? ''} onChange={value => change(field.key,value)} />
        )}
      </fieldset></div>}
  </LeadActionDialog>,document.body);
}
