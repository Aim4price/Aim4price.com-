'use client';
import {useEffect,useState} from 'react';
import register from '../app/asset-register/page.module.css';
import type {Audience} from '../lib/register-paperwork';
export default function ShareDocumentPicker({ids,audience,selected,onChange}:{ids:string[];audience:Audience;selected:string[];onChange:(ids:string[])=>void}) {
 const [files,setFiles]=useState<{id:string;title:string}[]>([]);
 const [error,setError]=useState('');
 const payload=JSON.stringify({ids,audience});
 useEffect(()=>{
   const c=new AbortController();
   fetch('/api/asset-share-links/document-options',{method:'POST',body:payload,signal:c.signal,headers:{'Content-Type':'application/json'}})
     .then(async r=>{if(!r.ok)throw Error();const data=await r.json();setFiles([...new Map<string,{id:string;title:string}>(data.documents.map((d:{id:string;title:string})=>[d.id,d])).values()]);})
     .catch(()=>{if(!c.signal.aborted)setError('Could not load documents.');});
   return ()=>c.abort();
 },[payload]);
 if(!files.length)return error?<p role="alert">{error}</p>:null;
 return <fieldset><legend>Shared documents</legend>
   <button type="button" className={register.secondaryButton} onClick={()=>onChange(files.map(d=>d.id))}>Select all {audience} documents</button>
   {files.map(file=><label key={file.id}><input type="checkbox" checked={selected.includes(file.id)} onChange={e=>onChange(e.target.checked?[...selected,file.id]:selected.filter(id=>id!==file.id))}/>{file.title}</label>)}
 </fieldset>;
}
