'use client';
import SharedPaperworkDialog from './leads/SharedPaperworkDialog';
import { useEffect, useState, useRef } from 'react';
import { createPortal } from './WebsitePortal';
import SharedPaperworkDocuments from './documents/SharedPaperworkDocuments';
import AssetFlowProgress from './asset-register/AssetFlowProgress';
import LeadActionDialog from './leads/LeadActionDialog';
import { RegisterPaperworkField } from './RegisterPaperworkRecord';
import type {RegisterAsset} from '../app/asset-register/asset-register-client';
import { actionFields,bookFields, paperworkFields, validateAnswers, visibleQuestion, type Answers, type PaperworkSection } from '../lib/register-paperwork';
import ui from './AssetPaperworkFields.module.css';
import styles from '../app/asset-register/page.module.css';

const titles = {
  accounting:'Acquisition and classification',
  insurance:'Listing and cover details',
};

const sectionPages = {
  accounting: [['treatment','assetClass'],['acquisitionDate','acquisitionCost'],['supplier','reference'],
    ['inUse','depreciates'],['available','start'],['method','methodOther'],['life','depreciationRate'],['estimatedUnits','unitName'],['residual','fullyDepreciated'],['bookDate','carrying'],['accumulated'],
    ['disposition'],['disposalDate','proceeds'],['disposalReference','note']],
  insurance: [['insuranceStatus','listing'],['insuranceInsurerName','insurancePolicyNumber'],['insuranceRenewalDate','section'],
    ['cover'],['coverTerms'],['usualLocation'],['group','assetGroupAmount'],['scheduledAmount'],['basis','excess'],['liabilityLimit'],['insuranceNote']],
};
type Props = {
  asset:{id:string;title:string}; subtitle?:string; section:Exclude<PaperworkSection,'license'>; canUploadDocuments?:boolean; canDownload?:boolean;
  onClose:()=>void; onSaved:(asset?:RegisterAsset)=>void; share:{token:string;action:string;field?:string};
};

export default function RegisterPaperworkDialog(props:Props) {
  if (props.section==='finance') {
    const {asset,share,onClose,onSaved}=props;
    return <SharedPaperworkDialog title={asset.title} subtitle={props.subtitle} assetId={asset.id}
      endpoint={'/api/asset-share-links/'+share.token+'/assets/'+asset.id} finance={share}
      canUploadDocuments={Boolean(props.canUploadDocuments)} canDownload={Boolean(props.canDownload)}
      onClose={saved=>saved ? onSaved() : onClose()}/>;
  }
  return <OtherPaperworkDialog {...props} section={props.section}/>;
}

function OtherPaperworkDialog({asset,section,onClose,onSaved,share,canUploadDocuments=false,canDownload=false}:Props & {section:'insurance'|'accounting'}) {
  const [record,setRecord] = useState<{answers:Answers;version:string;allowedFields?:string[]} | null>(null);
  const initial=useRef<Answers>({});
  const saving=useRef(false);
  const savedOnPage=useRef(false);
  const [conflicts,setConflicts]=useState<string[]>([]);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [attempt,setAttempt] = useState(0);
  const [reviewedPages,setReviewedPages] = useState<string[]>([]);
  const [pageIndex,setPageIndex] = useState(0);
  const permitted=actionFields(section,share.action);
  const endpoint = '/api/asset-share-links/'+share.token+'/assets/'+asset.id+'/role-paperwork?action='+encodeURIComponent(share.action);
  useEffect(() => {
    const controller = new AbortController();
    savedOnPage.current=false;
    setConflicts([]);
    setPageIndex(0);
    setReviewedPages([]);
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
  function exit() {
    if (record && Object.keys(record.answers).some(key=>record.answers[key]!==initial.current[key])) void save();
    else if (savedOnPage.current) onSaved();
    else onClose();
  }
  async function save(advance = false) {
    if (!record || saving.current || conflicts.length) return;
    saving.current=true;
    setBusy(true);
    try {
      const answers = validateAnswers(section,Object.fromEntries(Object.entries(record.answers).filter(([key])=>key!=='sharedFacility' && permitted.includes(key) && visibleQuestion(fields.find(field=>field.key===key)!,record.answers))));
      const changes = Object.fromEntries(Object.entries(answers).filter(([key,value])=>value!==(initial.current[key] ?? '')));
      if (!Object.keys(changes).length) {if(advance) advancePage();else if(savedOnPage.current) onSaved();else onClose();return;}
      const response = await fetch(endpoint,{method:'PUT',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({version:record.version,answers:changes})});
      const result = await response.json();
      if (response.status===409) {
        const latest=await fetch(endpoint,{cache:'no-store'});
        if (!latest.ok) throw Error(result.error);
        const fresh=await latest.json();
        const clash=Object.keys(changes).filter(key=>(fresh.answers[key] || '')!==(initial.current[key] || '') && (fresh.answers[key] || '')!==changes[key]);
        initial.current=fresh.answers;
        setRecord({...fresh,answers:{...fresh.answers,...changes}});
        setConflicts(clash);
        throw Error(clash.length ? 'Another edit changed the same information. Review the saved and entered values.' : 'Newer information loaded. Your edits are ready to save.');
      }
      if (!response.ok) throw Error(result.error || 'Could not save paperwork.');
      if (advance) {
        savedOnPage.current=true;
        initial.current={...record.answers};
        setRecord({...record,version:result.version});
        // Reload the permission-filtered projection, including conditional fields enabled by this save.
        const refreshed=await fetch(endpoint,{cache:'no-store'});
        if (!refreshed.ok) throw Error('Saved. Reopen this section to load the latest details.');
        const latest=await refreshed.json();
        initial.current=latest.answers;
        setRecord(latest);
        setError('');
        advancePage();
      } else onSaved(result.item);
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not save paperwork. Try again.'); }
    finally {saving.current=false;setBusy(false);}
  }
  const fields = [...paperworkFields[section].flat(),...(section === 'accounting' ? bookFields : [])];
  const topics = sectionPages[section];
  const focusedTopic = share.field ? topics.find(keys=>keys.includes(share.field!)) : undefined;
  const applicable = record ? fields.filter(field=>permitted.includes(field.key) && visibleQuestion(field,record.answers)
    && (!share.field || (permitted.includes(share.field) && focusedTopic?.includes(field.key)))) : [];
  const pages = (focusedTopic ? [focusedTopic] : topics).map(keys=>({id:keys[0],fields:keys.flatMap(key=>applicable.filter(field=>field.key===key))})).filter(topic=>topic.fields.length>0);
  if (!share.field && canUploadDocuments && pages.length) pages.push({id:'documents',fields:[]});
  const page = Math.max(0,Math.min(pageIndex,pages.length-1));
  const visibleFields = pages[page]?.fields ?? [];
  function advancePage() {
    const id=pages[page]?.id;
    setReviewedPages(previous=>previous.includes(id) ? previous : [...previous,id]);
    setPageIndex(page+1);
  }
  const title = section === 'accounting' && share.action === 'dispose' ? 'Disposal details' :
    section === 'accounting' && share.action === 'books' ? 'Book figures' : titles[section];
  return createPortal(<LeadActionDialog className={ui.partnerFinance} title={title} assetTitle={asset.title} onClose={exit} busy={busy}
    progress={<AssetFlowProgress label="Paperwork progress" current={page} reviewed={reviewedPages}
      steps={pages.map(topic => ({id: topic.id, label: topic.id==='documents' ? 'Documents' : topic.fields[0].label}))} />}
    footer={<>
      {record && applicable.length>0 && <button type="button" className={styles.secondaryButton} disabled={busy || Boolean(conflicts.length)} onClick={exit}>Save and exit</button>}
      {page>0 && <button type="button" className={styles.secondaryButton} disabled={busy} onClick={()=>{setError('');setPageIndex(page-1);}}>Back</button>}
      {record && !applicable.length &&
        <button type="button" className={styles.primaryButton} onClick={onClose}>Done</button>}
      {page + 1 < pages.length && <button type="button" className={styles.primaryButton} disabled={busy} onClick={()=>void save(true)}>{busy ? <><span aria-hidden="true" className={ui.spinner}/> Saving…</> : 'Next'}</button>}
      {page + 1 >= pages.length && record && applicable.length > 0 && <button type="button" className={styles.primaryButton} disabled={busy} onClick={()=>void save()}>{busy && <span aria-hidden="true" className={ui.spinner} />}{busy ? 'Saving…' : 'Done'}</button>}
    </>}>
    {conflicts.length>0 && record && <div role="group">{conflicts.map(key=><p key={key}>{fields.find(f=>f.key===key)?.label || key} · Saved: {initial.current[key] || 'Empty'} · Yours: {record.answers[key] || 'Empty'}</p>)}
      <button type="button" onClick={()=>{setConflicts([]);setError('');}}>Keep my edits</button>
      <button type="button" onClick={()=>{setRecord({...record,answers:{...record.answers,...Object.fromEntries(conflicts.map(key=>[key,initial.current[key] || '']))}});setConflicts([]);setError('');}}>Use saved values</button></div>}
    {error && <p role="alert">{error}</p>}
    {error && record && !busy && <button type="button" className={styles.secondaryButton} onClick={()=>savedOnPage.current ? onSaved() : onClose()}>Leave without saving these edits</button>}
    {!record ? error ? <button type="button" onClick={() => setAttempt(attempt+1)}>Retry</button> : <p role="status"><span aria-hidden="true" className={ui.spinner} />Loading paperwork…</p> :
      <div data-finance-slide className={ui.editor}><fieldset className={ui.fields} disabled={busy}>
        {section === 'accounting' && !applicable.length && <p>Book figures do not apply to this accounting treatment.</p>}
        {share.field && permitted.length>0 && !applicable.length && <p>This detail is no longer available to edit.</p>}
        {pages[page]?.id==='documents' && <div className={ui.wide}>
          <SharedPaperworkDocuments section={section} assetId={asset.id} assetTitle={asset.title} specialist canView
            allowDownload={canDownload} endpoint={`/api/asset-share-links/${share.token}/assets/${asset.id}/documents`}/>
        </div>}
        {visibleFields.map(field =>
          <RegisterPaperworkField insurance={section==='insurance' ? {answers:record.answers,change} : undefined} accounting={section==='accounting' ? {answers:record.answers,change} : undefined} coverProfile={record.answers.coverProfile} pagedChoices key={field.key} field={field} value={record.answers[field.key] ?? ''} onChange={value => change(field.key,value)} />
        )}
      </fieldset></div>}
  </LeadActionDialog>,document.body);
}
