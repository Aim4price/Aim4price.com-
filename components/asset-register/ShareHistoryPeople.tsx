'use client';
import {useEffect,useId,useRef,useState} from 'react';
import styles from './ShareHistory.module.css';

type Person = {account_id:string|null; person:string; business:string; last_opened_at:string|null; can_message:boolean};
const time = (date:string) => new Date(date).toLocaleString('en-ZA',{dateStyle:'medium',timeStyle:'short'});

export default function ShareHistoryPeople({token,revoked}:{token:string;revoked:boolean}) {
  const [people,setPeople]=useState<Person[]>();
  const [target,setTarget]=useState<Person|null>(null);
  const [draft,setDraft]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const [revision,setRevision]=useState(0);
  const sending=useRef(false);
  const messageId=useRef('');
  const field=useId();
  const url='/api/asset-share-links/'+encodeURIComponent(token)+'/messages';
  useEffect(()=>{
    const controller=new AbortController();
    setPeople(undefined);setError('');
    (async()=>{
      const response=await fetch(url,{cache:'no-store',signal:controller.signal});
      const data=await response.json();
      if (!response.ok) throw Error(data.error || 'Unable to load viewers.');
      if (!controller.signal.aborted) setPeople(data.people);
    })().catch(cause=>{if(!controller.signal.aborted)setError(cause instanceof Error ? cause.message : 'Unable to load viewers.');});
    return ()=>controller.abort();
  },[url,revision]);
  async function send() {
    if (!target?.account_id || !draft.trim() || revoked || sending.current) return;
    sending.current=true;setBusy(true);setNotice('');setError('');
    try {
      const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id:messageId.current,recipient:target.account_id,message:draft.trim()})});
      const data=await response.json();
      if (!response.ok) throw Error(data.error || 'Unable to send the message.');
      setNotice('Message sent to '+(target.business || target.person)+'.');
      setTarget(null);setDraft('');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to send the message.'); }
    finally {sending.current=false;setBusy(false);}
  }
  return <div className={styles.people}>
    {error && <p role="alert" className={styles.error}>{error} {!people && <button type="button" onClick={()=>setRevision(n=>n+1)}>Retry</button>}</p>}
    {notice && <p role="status">{notice}</p>}
    {!people && !error && <p role="status">Loading viewers…</p>}
    {people?.length===0 && <p>No recorded openings yet.</p>}
    {people && <ul>{people.map((p,index)=><li key={index}>
      <div><strong>{p.account_id ? p.person : 'Guest opening'}</strong>
        {p.account_id && p.business && p.business!==p.person && <span>{p.business}</span>}
        <small>{p.last_opened_at ? 'Last opened '+time(p.last_opened_at) : 'Shared directly · Not opened yet'}</small>
      </div>
      {p.can_message && !revoked && !target && <button type="button" onClick={()=>{
        setTarget(p);setDraft('');messageId.current=crypto.randomUUID();setError('');setNotice('');
      }}>Send message</button>}
    </li>)}</ul>}
    {target && !revoked && <form onSubmit={e=>{e.preventDefault();void send();}}>
      <label htmlFor={field}>Private message to {target.business || target.person}</label>
      <textarea id={field} autoFocus rows={3} maxLength={3000} value={draft} disabled={busy} onChange={e=>{
        setDraft(e.target.value);messageId.current=crypto.randomUUID();setError('');
      }}/>
      <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>{setTarget(null);setError('');}}>Cancel</button>
        <button type="submit" disabled={busy || !draft.trim()}>{busy?'Sending…':'Send message'}</button></div>
    </form>}
  </div>;
}
