'use client';
import {useEffect,useId,useRef,useState} from 'react';
import {useAssetFlowTransition} from './useAssetFlowTransition';
import RegisterPickerRow, { type RegisterPickerOption } from './RegisterPickerRow';
import CreateAssetRegisterModal, { type RegisterDetailsDraft } from './CreateAssetRegisterModal';
import styles from './MoveAssetDestinationPicker.module.css';
import registerStyles from '../../app/asset-register/page.module.css';
import accountStyles from '../../app/account/page.module.css';

type Props = {
  options: (RegisterPickerOption & { searchText?: string })[];
  onSelect: (id: string) => void;
  onClose: () => void;
  onCreate: (details: RegisterDetailsDraft) => Promise<void>;
  busy: boolean;
  initialSelectedId?: string;
  startCreating?: boolean;
  valuationFlow?: boolean;
  description?: string;
  confirmLabel?: (id: string) => string;
  selectionError?: string;
};

export default function AddAssetRegisterPicker({
  options, onSelect, onClose, onCreate, busy: creatingRegister, initialSelectedId = '',
  startCreating = false, valuationFlow = false, description = 'Where should this asset be saved?', confirmLabel, selectionError,
}: Props) {
 const id=useId(),dialog=useRef<HTMLDivElement>(null),input=useRef<HTMLInputElement>(null);
 const [search,setSearch]=useState(''),[creating,setCreating]=useState(startCreating),[draft,setDraft]=useState<RegisterDetailsDraft>({businessName:'',email:'',phone:'',addressLine1:''}),[error,setError]=useState('');
 const [selectedId,setSelectedId]=useState(initialSelectedId);
 const transition=useAssetFlowTransition();
 const busy=creatingRegister||transition.pending;
 const selected=options.find(option=>option.value===selectedId);
 const visible=options.filter(option=>`${option.label} ${option.description||''} ${option.searchText||''}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
 const [page,setPage]=useState(0);
 const pageSize=4;
 const pageCount=Math.ceil(visible.length/pageSize);
 const currentPage=Math.min(page,Math.max(0,pageCount-1));
 const pageOptions=valuationFlow ? visible.slice(currentPage*pageSize,(currentPage+1)*pageSize) : visible;
 useEffect(()=>{const previous=document.activeElement as HTMLElement|null;return()=>{if(previous?.isConnected)previous.focus({preventScroll:true});};},[]);
 useEffect(()=>{input.current?.focus({preventScroll:true});},[creating]);
 async function create(){if(busy||!draft.businessName.trim())return;setError('');try{await onCreate({...draft,businessName:draft.businessName.trim()});setCreating(false);setDraft({businessName:'',email:'',phone:'',addressLine1:''});setSearch('');}catch(e){setError(e instanceof Error?e.message:'Could not create the register.');}}
 if(creating) return <CreateAssetRegisterModal valuationFlow={valuationFlow} draft={draft} onChange={setDraft} onSubmit={event=>{event.preventDefault();void create();}} onClose={()=>{if(!busy){if(startCreating)onClose();else setCreating(false);setError('');}}} busy={busy} error={error}/>;
 return <div className={styles.overlay} data-website-overlay data-account-asset-modal data-valuation-picker={valuationFlow || undefined}>
  <div className={styles.backdrop} onClick={()=>{if(!busy)onClose();}}/>
  <div ref={dialog} className={`${registerStyles.modalCard} ${registerStyles.changeRegisterModal} ${registerStyles.assetEntryModal} ${accountStyles.modalTheme} ${styles.addRegisterBody}`} role="dialog" aria-modal="true" aria-labelledby={id} aria-busy={busy} onKeyDown={event=>{
   if(event.key==='Escape'){event.stopPropagation();if(!busy){if(creating){setCreating(false);setError('');}else onClose();}return;}
   if(event.key!=='Tab')return;const nodes=Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled)')||[]);const first=nodes[0],last=nodes[nodes.length-1];if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
  }}>
   {transition.feedback}
   <header className={`${registerStyles.modalHeader} ${registerStyles.changeRegisterModalHeader}`}>
    <div className={registerStyles.modalHeaderText}><h3 id={id}>Choose asset register</h3><p>{description}</p></div>
    <button type="button" className={`${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`} onClick={onClose} disabled={busy} aria-label="Close register selection" data-modal-close="true">×</button>
   </header>
   <div className={registerStyles.changeRegisterToolbar}>
    <label className={registerStyles.changeRegisterSearchWrap}>
     <svg className={registerStyles.changeRegisterSearchIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg>
     <input ref={input} type="search" value={search} onChange={event=>{setSearch(event.target.value);setPage(0);}} placeholder="Search asset registers..." aria-label="Search asset registers" disabled={busy}/>
    </label>
    <button type="button" className={`${accountStyles.ghostButton} ${registerStyles.changeRegisterManageButton}`} disabled={busy} onClick={()=>{setCreating(true);setError('');}}>
     <svg className={registerStyles.buttonIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
     <span>Add Register</span>
    </button>
   </div>
   <div className={`${registerStyles.changeRegisterList} ${styles.registerRows}`} role="group" aria-label="Available asset registers">
    {pageOptions.map(option=><RegisterPickerRow key={option.value} option={option} selected={selectedId===option.value} disabled={busy} onSelect={setSelectedId}/>)}
    {!visible.length?<div className={registerStyles.changeRegisterEmptyState}>{search?'No registers match your search.':'Add a register to continue.'}</div>:null}
   </div>
   {valuationFlow && pageCount>1 ? <nav className={styles.registerPages} aria-label="Register pages">
    <button type="button" disabled={busy || currentPage===0} onClick={()=>setPage(currentPage-1)}>Previous</button>
    <span aria-live="polite">Page {currentPage+1} of {pageCount}</span>
    <button type="button" disabled={busy || currentPage+1>=pageCount} onClick={()=>setPage(currentPage+1)}>Next</button>
   </nav> : null}
   <footer className={styles.footer}>
    <div className={styles.confirmation} aria-live="polite">
      {selected ? <strong>{selected.label}</strong> : <span>Choose a register to continue.</span>}
      {selectionError && <p className={styles.error} role="alert">{selectionError}</p>}
    </div>
    <div className={styles.actions} data-valuation-footer={valuationFlow || undefined}>
      {valuationFlow ? <button type="button" disabled={busy} onClick={onClose}>Back</button> : null}
      <button type="button" className={styles.primary} disabled={busy || !selected}
        onClick={() => { if (selected) transition.start(dialog.current, selected.label, () => onSelect(selected.value)); }}>
        {confirmLabel?.(selectedId) ?? 'Continue'}
      </button>
    </div>
   </footer>
  </div>
 </div>;
}
