'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createPortal } from '../WebsitePortal';
import ShareModalCloseButton from '../asset-register/ShareModalCloseButton';
import asset from '../../app/asset-register/page.module.css';
import modal from '../asset-register/ShareDisclosureDialog.module.css';
import flow from '../asset-register/ShareFlowLayout.module.css';
import styles from './ReceivedShareMenu.module.css';

export type RemovalProps = {id:string; onRemoved?:()=>void};
type Props = RemovalProps & {title:string; sender:string; kind:'asset'|'group'|'register'; count:number};

export default function ReceivedShareMenu({id,title,sender,kind,count,onRemoved}:Props) {
  const router=useRouter();
  const heading=useId();
  const menu=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const dialog=useRef<HTMLDialogElement | null>(null);
  const keep=useRef<HTMLButtonElement>(null);
  const pending=useRef(false);
  const [open,setOpen]=useState(false);
  const [confirm,setConfirm]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{
    if (!open) return;
    function outside(event:PointerEvent) {
      if (!menu.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown',outside);
    return ()=>document.removeEventListener('pointerdown',outside);
  },[open]);

  function close() {
    if (pending.current) return;
    dialog.current?.close();
    setConfirm(false);
    trigger.current?.focus();
  }
  async function remove() {
    if (pending.current) return;
    pending.current=true;
    setBusy(true);
    setError('');
    try {
      const response=await fetch('/api/received-shares/'+encodeURIComponent(id),{method:'DELETE',credentials:'same-origin'});
      if (!response.ok) {
        const data=await response.json().catch(()=>null);
        throw new Error(data?.error || 'Could not remove this share. Please try again.');
      }
      setConfirm(false);
      if (onRemoved) onRemoved();
      else router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove this share. Please try again.');
    } finally {
      pending.current=false;
      setBusy(false);
    }
  }
  const subject=kind==='asset' ? title : count===1 ? 'the asset' : `all ${count} assets`;
  return <div ref={menu} className={styles.menu} onBlur={e=>{
    if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
  }} onKeyDown={e=>{
    if (open && e.key==='Escape') {e.stopPropagation();setOpen(false);trigger.current?.focus();}
  }}>
    <button ref={trigger} type="button" className={styles.more} aria-label={`More options for ${title}`}
      aria-expanded={open} onClick={()=>setOpen(!open)}>
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/>
      </svg>
    </button>
    {open && <div className={styles.choices}>
      <button type="button" onClick={()=>{setOpen(false);setError('');setConfirm(true);}}>Remove share</button>
    </div>}
    {confirm && createPortal(<dialog ref={node=>{
      dialog.current=node;
      if(node && !node.open){node.showModal();keep.current?.focus();}
    }} className={`${modal.dialog} ${flow.frame} ${styles.dialog}`}
      aria-labelledby={heading} aria-describedby={heading+'-warning'} onCancel={e=>{e.preventDefault();close();}}
      onKeyDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>
      <header className={`${modal.header} ${flow.heading}`}>
        <div><h2 id={heading}>Remove this shared {kind}?</h2><p>{title}</p></div>
        <ShareModalCloseButton aria-label="Close confirmation" disabled={busy} onClick={close}/>
      </header>
      <p className={styles.warning} id={heading+'-warning'}>You’ll lose access to <strong>{subject}</strong> through this share in your account.
        {' '}To get this share back, you’ll need {sender || 'the sender'} to share it with you again.
        {' '}{count===1 ? 'The owner keeps the original asset record.' : `The owner keeps all ${count} original asset records.`}</p>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <footer className={styles.footer}>
        <button ref={keep} type="button" className={asset.secondaryButton} disabled={busy} onClick={close}>Keep {kind}</button>
        <button type="button" className={`${asset.primaryButton} ${styles.remove}`} disabled={busy} onClick={()=>void remove()}>{busy?'Removing…':'Remove share'}</button>
      </footer>
    </dialog>,document.body)}
  </div>;
}
