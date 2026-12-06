'use client';
import { normalizeFinanceStatusChoice, financeLabels } from '../../lib/asset-finance-status';
import { licenceApplies, licenceLabels } from '../../lib/licence-share-readiness';
import {useEffect,useState} from 'react';
import AssetPaperworkFields,{type AssetStatusDraft} from '../AssetPaperworkFields';
import SharedPaperworkDocuments from '../documents/SharedPaperworkDocuments';
type Section='finance'|'insurance'|'license';
export default function SharedAssetPaperwork({endpoint,onSaved,view,setView,footerHost,documents,onDirtyChange}:{endpoint:string;onSaved?:()=>void;view:Section|'hub';setView:(next:Section|'hub')=>void;footerHost:HTMLElement|null;documents?:{assetId:string;assetTitle:string;canView:boolean};onDirtyChange?:(dirty:boolean)=>void}) {
 const [draft,setDraft]=useState<AssetStatusDraft|null>(null),[kind,setKind]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [dirty,setDirty]=useState(false);
 useEffect(()=>{onDirtyChange?.(dirty||busy);return()=>onDirtyChange?.(false);},[dirty,busy,onDirtyChange]);
 const [requestId,setRequestId]=useState(()=>crypto.randomUUID());
 useEffect(()=>{const c=new AbortController();fetch(`${endpoint}/paperwork`,{cache:'no-store',signal:c.signal}).then(async r=>{const d=await r.json();if(!r.ok)throw Error(d.error);setDraft(d.draft);setKind(d.kind)}).catch(e=>{if(!c.signal.aborted)setError(e.message)});return()=>c.abort()},[endpoint]);
 function update<K extends keyof AssetStatusDraft>(key:K,value:AssetStatusDraft[K]) {setDraft(d=>d?{...d,[key]:value}:d);setRequestId(crypto.randomUUID());setNotice('');setDirty(true);}
 async function save(section:Section,keepOpen=false) {
   if (!draft || busy) return false;
   setBusy(true);
   setError('');
   try {
     const response=await fetch(endpoint+'/paperwork',{
       method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...draft,section,requestId})
     });
     const result=await response.json();
     if (!response.ok) throw Error(result.error || 'Could not save paperwork.');
     setNotice('Saved to the owner’s asset.');
     setDirty(false);
     if (!keepOpen) setView('hub');
     setRequestId(crypto.randomUUID());
     onSaved?.();
     return true;
   } catch (error) {
     setError(error instanceof Error ? error.message : 'Could not save paperwork.');
     return false;
   } finally {
     setBusy(false);
   }
 }
 if(!draft)return <p role={error?'alert':'status'}>{error||'Loading paperwork…'}</p>;
 const label=(status:string,yes:string,no:string)=>({yes,no,paid:'Paid off',unknown:'Not sure',not_applicable:'Not applicable'}[status]||'Not sure');
 function returnToPaperwork() {
  if (view === 'hub') return;
  if (dirty) void save(view);
  else { setView('hub'); setError(''); }
 }
 return <>{notice&&<p role="status">{notice}</p>}
 <AssetPaperworkFields footerHost={footerHost} onReturn={returnToPaperwork}
 documentControls={documents ? Object.fromEntries((['finance','insurance','license'] as const).map(section => [
   section, <SharedPaperworkDocuments key={section} {...documents} section={section} endpoint={endpoint+'/documents'}/>,
 ])) : undefined} assetStatusDraft={draft} assetStatusEditView={view} assetLicenseApplicable={licenceApplies(kind)} openAssetStatusEditView={section=>{setView(section);setError('');setNotice('')}} updateAssetStatusDraftField={update}
 setAssetFinanceStatus={v=>update('financeStatus',v)} setAssetFinanceType={v=>update('financeType',v)} setAssetInsuranceStatus={v=>update('insuranceStatus',v)} setAssetLicenseStatus={v=>update('licenseStatus',v)} handleInsuredValueChange={v=>update('insuredValueExVat',v)}
 saveSharedDraft={async()=>!dirty || view!=='hub' && await save(view,true)} sharedDraftDirty={dirty} finishAssetStatusSection={async section=>{await save(section)}} isSavingAssetStatus={busy} assetStatusError={error} summaries={{finance:financeLabels[normalizeFinanceStatusChoice(draft.financeStatus)],insurance:label(draft.insuranceStatus,'Insured','Not insured'),license:licenceLabels[draft.licenseStatus]}} />
 </>;
}
