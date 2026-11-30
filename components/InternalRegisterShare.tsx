'use client';
import {useState} from 'react';
import type {Audience} from '../lib/register-paperwork';
import BusinessListingInvite,{type BusinessListingInviteProps} from './business-network/BusinessListingInvite';
import LeadActionDialog from './leads/LeadActionDialog';
import styles from '../app/asset-register/page.module.css';

export default function InternalRegisterShare(props:BusinessListingInviteProps & {onDismiss:()=>void}) {
  const [email,setEmail]=useState('');
  const [recipient,setRecipient]=useState<{name:string;email:string;audience:Audience}|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function select() {
    setBusy(true);setError('');
    try {
      const response=await fetch('/api/asset-share-links/recipient?email='+encodeURIComponent(email.trim()),{cache:'no-store'});
      if (!response.ok) throw Error(response.status===404?'No active recipient account matches that email.':'Could not find the recipient.');
      setRecipient(await response.json());
    } catch(error){setError((error as Error).message);} finally{setBusy(false);}
  }
  if (recipient) return <BusinessListingInvite {...props} sendLink internalRecipient={recipient}/>;
  return <LeadActionDialog title="Share inside Aim4price" assetTitle="Choose the recipient by their account email." busy={busy} onClose={props.onDismiss}
    footer={<button type="submit" form="register-share-recipient" className={styles.primaryButton} disabled={busy}>Find recipient</button>}>
    <form id="register-share-recipient" onSubmit={e=>{e.preventDefault();void select();}}>
      <label className={styles.field}>Recipient email<input autoFocus type="email" required value={email} onChange={e=>setEmail(e.target.value)} /></label>
      {error && <p role="alert">{error}</p>}
    </form>
  </LeadActionDialog>;
}
