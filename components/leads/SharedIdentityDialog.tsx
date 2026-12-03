'use client';
import {useEffect,useId,useRef,useState} from 'react';
import LeadActionDialog from './LeadActionDialog';
import {identityLabels,type IdentityField} from '../../lib/shared-fact-editor';
import layout from '../../app/asset-register/asset-update-refinements.module.css';
import styles from '../../app/asset-register/page.module.css';
import css from './SharedIdentityDialog.module.css';

type Fields = Partial<Record<IdentityField,string>>;
type Identity = {fields:Fields; version:string; kind:string; family:string};
const kindLabels:Record<string,string> = {equipment:'Equipment',tractor:'Equipment',vehicle:'Vehicle',property:'Land & Property',tools:'Tools',
  boat:'Boat',stock:'Stock',manual:'Contents & electronics',other:'Other'};

export default function SharedIdentityDialog({title,endpoint,initialField='title',onDialogChange,onClose,onSaved}:{
  title:string; endpoint:string; initialField?:IdentityField; onDialogChange?:(open:boolean)=>void; onClose:()=>void; onSaved:()=>void;
}) {
  const [identity,setIdentity] = useState<Identity|null>(null);
  const [fields,setFields] = useState<Fields>({});
  const [error,setError] = useState('');
  const [saving,setSaving] = useState(false);
  const formId = useId();
  const form = useRef<HTMLFormElement>(null);
  useEffect(()=>{
    onDialogChange?.(true);
    return ()=>onDialogChange?.(false);
  },[onDialogChange]);
  useEffect(()=>{
    const controller = new AbortController();
    async function read() {
      const res = await fetch(endpoint,{cache:'no-store',signal:controller.signal});
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load asset identity.');
      if (!controller.signal.aborted) {setIdentity(data);setFields(data.fields);}
    }
    read().catch(e=>{if(!controller.signal.aborted)setError(e.message);});
    return ()=>controller.abort();
  },[endpoint]);
  useEffect(()=>{
    if (identity) form.current?.querySelector<HTMLInputElement>(`input[name="${initialField}"]`)?.focus();
  },[identity,initialField]);
  const patch = Object.fromEntries(Object.entries(fields).filter(([key,value])=>value.trim()!==identity?.fields[key as IdentityField]));
  async function save() {
    if (!identity || saving || !Object.keys(patch).length) return;
    setError('');setSaving(true);
    try {
      const res = await fetch(endpoint,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({version:identity.version,patch})});
      if (!res.ok) throw new Error((await res.json()).error || 'Could not save asset identity.');
      onSaved();
    } catch(e) {setError(e instanceof Error ? e.message : 'Could not save asset identity.');setSaving(false);}
  }
  return <LeadActionDialog title="Update asset" assetTitle={title} onClose={onClose} busy={saving} className={css.dialog}
    footer={<><button className={styles.secondaryButton} type="button" disabled={saving} onClick={onClose}>Cancel</button>
      <button className={styles.primaryButton} type="submit" form={formId} disabled={saving || !Object.keys(patch).length}>{saving?'Saving…':'Save changes'}</button></>}>
    {error && <p role="alert">{error}</p>}
    {!identity && !error && <p role="status">Loading asset identity…</p>}
    {identity && <form id={formId} ref={form} className={css.form} onSubmit={e=>{e.preventDefault();void save();}}>
      <div className={layout.classificationBar}><dl className={layout.classificationSummary}>
        <div><dt>Asset type</dt><dd>{kindLabels[identity.kind] || identity.kind}</dd></div>
        {identity.family && <div><dt>Family</dt><dd>{identity.family}</dd></div>}
      </dl></div>
      {(Object.keys(identityLabels) as IdentityField[]).filter(key=>Object.hasOwn(fields,key)).map(key=>
        <label key={key} className={styles.field}><span>{identityLabels[key]}</span>
          <input name={key} value={fields[key]} required={key==='title' || Boolean(identity.fields[key])} maxLength={key==='serialNumber'?200:240}
            disabled={saving} onChange={e=>setFields({...fields,[key]:e.target.value})}/>
        </label>)}
    </form>}
  </LeadActionDialog>;
}
