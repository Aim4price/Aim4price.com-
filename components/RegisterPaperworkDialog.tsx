'use client';
import SharedPaperworkDialog from './leads/SharedPaperworkDialog';
import { useEffect, useState, useRef } from 'react';
import { createPortal } from './WebsitePortal';
import SharedPaperworkDocuments from './documents/SharedPaperworkDocuments';
import {PaperworkCardContext} from './asset-register/paperworkCardLayout';
import LeadActionDialog from './leads/LeadActionDialog';
import { RegisterPaperworkField } from './RegisterPaperworkRecord';
import type {RegisterAsset} from '../app/asset-register/asset-register-client';
import { actionFields, paperworkFields, validateAnswers, visibleQuestion, type Answers } from '../lib/register-paperwork';
import ui from './AssetPaperworkFields.module.css';
import cards from '../app/my-invoices/cost-categories.module.css';
import styles from '../app/asset-register/page.module.css';

const insuranceGroups = [['insuranceStatus','listing'],['insuranceInsurerName','insurancePolicyNumber'],['insuranceRenewalDate','section'],
    ['cover','agriculturalMotorLevel'],['coverTerms'],['usualLocation'],['group','assetGroupAmount'],['scheduledAmount'],['basis','excess'],['liabilityLimit'],['insuranceNote']];
type InsuranceRecord = {answers:Answers;version:string;allowedFields?:string[]};
type Props = {
  asset:{id:string;title:string}; subtitle?:string; section:'insurance'|'finance'|'accounting'; canUploadDocuments?:boolean; canDownload?:boolean;
  onClose:()=>void; onSaved:(asset?:RegisterAsset)=>void; share:{token:string;action:string;field?:string};
};

export default function RegisterPaperworkDialog(props:Props) {
  if (props.section==='finance' || props.section==='accounting') {
    const {asset,share,onClose,onSaved}=props;
    return <SharedPaperworkDialog title={asset.title} subtitle={props.subtitle} assetId={asset.id}
      endpoint={'/api/asset-share-links/'+share.token+'/assets/'+asset.id} finance={props.section==='finance' ? share : undefined} accounting={props.section==='accounting' ? share : undefined}
      canUploadDocuments={Boolean(props.canUploadDocuments)} canDownload={Boolean(props.canDownload)}
      onClose={saved=>saved ? onSaved() : onClose()}/>;
  }
  return <InsurancePaperworkDialog {...props} section={props.section}/>;
}

function InsurancePaperworkDialog({asset,section,onClose,onSaved,share,canUploadDocuments=false,canDownload=false}:Props & {section:'insurance'}) {
  const [record,setRecord] = useState<InsuranceRecord | null>(null);
  const initial=useRef<Answers>({});
  const saving=useRef(false);
  const savedOnPage=useRef(false);
  const needsRefresh=useRef(false);
  const [conflicts,setConflicts]=useState<string[]>([]);
  const [busy,setBusy] = useState(false);
  const [followUp,setFollowUp] = useState('');
  const [error,setError] = useState('');
  const [attempt,setAttempt] = useState(0);
  const permitted=actionFields(section,share.action).filter(key=>!record?.allowedFields || record.allowedFields.includes(key));
  const endpoint = '/api/asset-share-links/'+share.token+'/assets/'+asset.id+'/role-paperwork?action='+encodeURIComponent(share.action);
  useEffect(() => {
    const controller = new AbortController();
    savedOnPage.current=false;
    needsRefresh.current=false;
    setFollowUp('');
    setConflicts([]);
    setRecord(null);
    setError('');
    fetch(endpoint,{signal:controller.signal,cache:'no-store'}).then(async response => {
      if (!response.ok) throw Error('Could not load the saved details.');
      const data=await response.json();initial.current=data.answers;setRecord(data);
    }).catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  },[endpoint,attempt]);
  function change(key:string,value:string) {
    setFollowUp('');
    setRecord(previous => previous && {...previous,answers:{...previous.answers,[key]:value}});
    setError('');
  }
  function exit() {
    if (record && Object.keys(record.answers).some(key=>record.answers[key]!==initial.current[key])) void save();
    else if (savedOnPage.current) onSaved();
    else onClose();
  }
  async function save(overrides:Answers = {}):Promise<boolean> {
    if (!record || saving.current || conflicts.length) return false;
    saving.current=true;
    setBusy(true);
    try {
      const submitted={...record.answers,...overrides};
      const answers = validateAnswers(section,Object.fromEntries(Object.entries(submitted).filter(([key])=>permitted.includes(key) && fields.some(field=>field.key===key && visibleQuestion(field,submitted)))));
      const changes = Object.fromEntries(Object.entries(answers).filter(([key,value])=>value!==(initial.current[key] ?? '')));
      if (!Object.keys(changes).length) {
        if (needsRefresh.current && await refreshSavedRecord()) return true;
        if (savedOnPage.current) onSaved();
        else onClose();
        return true;
      }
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
      savedOnPage.current=true;
      initial.current=submitted;
      setRecord({...record,answers:submitted,version:result.version});
      needsRefresh.current=true;
      if (!await refreshSavedRecord()) onSaved(result.item);
      return true;
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not save paperwork. Try again.'); return false; }
    finally {saving.current=false;setBusy(false);}
  }
  async function refreshSavedRecord() {
    const refreshed=await fetch(endpoint,{cache:'no-store'});
    if (!refreshed.ok) throw Error('The changes were saved. Retry to load the latest details.');
    const latest=await refreshed.json();
    initial.current=latest.answers;
    setRecord(latest);
    needsRefresh.current=false;
    setError('');
    const next=fieldsForRecord(latest).find(field=>!visibleFields.some(previous=>previous.key===field.key) && !latest.answers[field.key]);
    setFollowUp(next ? 'Saved. Continue with '+next.label.toLowerCase()+'.' : '');
    return Boolean(next);
  }
  const fields = paperworkFields.insurance.flat();
  const focusedTopic = share.field ? insuranceGroups.find(keys=>keys.includes(share.field!)) : undefined;
  function fieldsForRecord(current:InsuranceRecord) {
    const allowed=actionFields(section,share.action).filter(key=>!current.allowedFields || current.allowedFields.includes(key));
    return (focusedTopic ? [focusedTopic] : insuranceGroups).flatMap(keys=>keys.flatMap(key=>fields.filter(field=>
      field.key===key && allowed.includes(key) && visibleQuestion(field,current.answers) && (!share.field || (allowed.includes(share.field) && focusedTopic?.includes(field.key))))));
  }
  const visibleFields=record ? fieldsForRecord(record) : [];
  return createPortal(<PaperworkCardContext.Provider value><LeadActionDialog className={cards.categoryDialog} title="Listing and cover details" assetTitle={asset.title} onClose={exit} busy={busy}
    footer={record && <button type="button" data-paperwork-save className={styles.primaryButton} disabled={busy || Boolean(conflicts.length)} onClick={()=>void save()}>{busy ? 'Saving…' : 'Save'}</button>}>
    {followUp && <p role="status">{followUp}</p>}
    {conflicts.length>0 && record && <div role="group">{conflicts.map(key=><p key={key}>{fields.find(f=>f.key===key)?.label || key} · Saved: {initial.current[key] || 'Empty'} · Yours: {record.answers[key] || 'Empty'}</p>)}
      <button type="button" onClick={()=>{setConflicts([]);setError('');}}>Keep my edits</button>
      <button type="button" onClick={()=>{setRecord({...record,answers:{...record.answers,...Object.fromEntries(conflicts.map(key=>[key,initial.current[key] || '']))}});setConflicts([]);setError('');}}>Use saved values</button></div>}
    {error && <p role="alert">{error}</p>}
    {error && record && !busy && <button type="button" className={styles.secondaryButton} onClick={()=>savedOnPage.current ? onSaved() : onClose()}>Leave without saving these edits</button>}
    {!record ? error ? <button type="button" onClick={() => setAttempt(attempt+1)}>Retry</button> : <p role="status"><span aria-hidden="true" className={ui.spinner} />Loading paperwork…</p> :
      <div data-finance-slide className={ui.editor}><fieldset className={ui.fields} disabled={busy}>
        {share.field && permitted.length>0 && !visibleFields.length && <p>This detail is no longer available to edit.</p>}
        {visibleFields.map(field =>
          <RegisterPaperworkField insurance={{answers:record.answers,change,coverTermSave:{
            save:raw=>save({coverTerms:raw}),error,
          }}} coverProfile={record.answers.coverProfile} pagedChoices key={field.key} field={field} value={record.answers[field.key] ?? ''} onChange={value => change(field.key,value)} />
        )}
        {!share.field && canUploadDocuments && visibleFields.length>0 && <div className={ui.wide}>
          <h3 className={ui.heading}>Documents</h3>
          <SharedPaperworkDocuments section={section} assetId={asset.id} assetTitle={asset.title} specialist canView
            allowDownload={canDownload} endpoint={`/api/asset-share-links/${share.token}/assets/${asset.id}/documents`}/>
        </div>}
      </fieldset></div>}
  </LeadActionDialog></PaperworkCardContext.Provider>,document.body);
}
