'use client';
import {useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
import LeadActionDialog from './leads/LeadActionDialog';
import {createPortal} from './WebsitePortal';
import SharedEnquiryAccess from './SharedEnquiryAccess';
import RegisterPaperworkDialog from './RegisterPaperworkDialog';
import {specialistActions,documentForAudience,paperworkFields,bookFields,type Audience} from '../lib/register-paperwork';
import {specialistSection} from '../lib/register-audience-report';
import {ACCOUNT_DOCUMENT_TYPES} from '../lib/account-document-taxonomy';
import styles from '../app/asset-register/page.module.css';

export default function RoleAssetActions({token,id,title,audience,actions,showFiles,contact,guestReturnTo,filesOnly=false}:{
  token:string;id:string;title:string;audience:Audience;actions:string[];showFiles:boolean;filesOnly?:boolean;contact?:string;guestReturnTo?:string;
}) {
  const [view,setView]=useState('');
  const [files,setFiles]=useState<{id:string;title:string}[]>([]);
  const [history,setHistory]=useState<{id:string;recorded_at:string;name:string;answers:Record<string,string>}[]>([]);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [revision,setRevision]=useState(0);
  const router=useRouter();
  const section=specialistSection[audience];
  const options=specialistActions[audience] || {};
  const endpoint='/api/asset-share-links/'+token+'/assets/'+id;
  const listFiles=filesOnly && !guestReturnTo && (showFiles || actions.includes('upload'));
  useEffect(()=>{
    if(!listFiles && view!=='history')return;
    const c=new AbortController();
    setError('');
    fetch(endpoint+(listFiles?'/documents':'/role-paperwork?action=history'),{signal:c.signal,cache:'no-store'})
      .then(async r=>{if(!r.ok)throw Error(listFiles ? 'Could not load the shared files.' : 'Could not load history.');return r.json();})
      .then(d=>{if(listFiles)setFiles(d.documents);else setHistory(d.history);})
      .catch(e=>{if(!c.signal.aborted)setError(e.message);});
    return ()=>c.abort();
  },[listFiles,view,endpoint,revision]);
  async function upload(form:HTMLFormElement) {
    const body=new FormData(form);body.set('requestId',crypto.randomUUID());
    setBusy(true);setError('');
    try {
      const r=await fetch(endpoint+'/documents',{method:'POST',body});
      if(!r.ok){const d=await r.json();throw Error(d.error || 'Could not upload document.');}
      form.reset();setRevision(v=>v+1);
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  if(!actions.length && !showFiles && !contact)return null;
  const open = (action:string) => setView(guestReturnTo ? 'sign-in' : action);
  const close = () => setView('');
  const fieldLabels=section ? [...paperworkFields[section].flat(),...bookFields] : [];
  return <>{filesOnly ? <>
    {listFiles && files.map(file=><p key={file.id}><a href={endpoint+'/documents?id='+encodeURIComponent(file.id)}>{file.title}</a></p>)}
    {actions.includes('upload') && <button type="button" className={styles.assetDetailRowButton} onClick={()=>open('files')}>Add document</button>}
    {!actions.includes('upload') && guestReturnTo && showFiles && <button type="button" className={styles.assetDetailRowButton} onClick={()=>open('files')}>Sign in to view shared files</button>}
    {error && !view && <p role="alert">{error}</p>}
  </> : section && <div className={styles.optionsGrid}>
    {actions.filter(action=>action!=='upload').map(action=><button type="button" key={action} className={styles.optionActionButton} onClick={()=>open(action)}>{options[action]}</button>)}
    {contact && (guestReturnTo
      ? <button type="button" className={styles.optionActionButton} onClick={()=>open('sign-in')}>Contact owner</button>
      : <a className={styles.optionActionButton} href={'mailto:'+encodeURIComponent(contact)}>Contact owner</a>)}
  </div>}
  {view && createPortal(<>
    {view==='sign-in' && guestReturnTo && <LeadActionDialog title="Oops, we need you to sign in..." assetTitle={title} onClose={close}><SharedEnquiryAccess embedded access="sign-in" returnTo={guestReturnTo}/></LeadActionDialog>}
    {view==='files' && <LeadActionDialog title="Add document" assetTitle={title} busy={busy} onClose={close}>
      {actions.includes('upload') && <form onSubmit={e=>{e.preventDefault();void upload(e.currentTarget);}}>
        <label className={styles.field}>Document type<select name="documentType">{ACCOUNT_DOCUMENT_TYPES.filter(t=>t.scope!=='general' && documentForAudience(audience,t.category,t.value)).map(t=><option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
        <label className={styles.field}>Document title<input name="title" required/></label>
        <label className={styles.field}>Notes<input name="notes"/></label>
        <label className={styles.field}>File<input type="file" name="file" required/></label>
        <button disabled={busy} className={styles.primaryButton}>Upload document</button>
      </form>}
      {error && <p role="alert">{error}</p>}
    </LeadActionDialog>}
    {view==='history' && <LeadActionDialog title="Paperwork history" assetTitle={title} onClose={close}>
      {history.map(entry=><details key={entry.id}><summary>{new Date(entry.recorded_at).toLocaleString('en-ZA')} · {entry.name}</summary>
        {fieldLabels.filter(f=>Object.hasOwn(entry.answers,f.key)).map(f=><p key={f.key}>{f.label} · {entry.answers[f.key] || 'Cleared'}</p>)}</details>)}
      {error && <p role="alert">{error}</p>}
    </LeadActionDialog>}
    {section && actions.includes(view) && !['files','history','upload'].includes(view) && <RegisterPaperworkDialog asset={{id,title}} section={section}
      share={{token,action:view}} onClose={close} onSaved={()=>{setView('');router.refresh();}}/>}
  </>, document.body)}
  </>;
}
