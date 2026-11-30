'use client';

import Link from 'next/link';
import { useId, useRef, useState } from 'react';
import SharedEnquiryAccess from './SharedEnquiryAccess';
import ShareDisclosureDialog from './asset-register/ShareDisclosureDialog';
import styles from '../app/business-network/accept/page.module.css';
import gateStyles from './SharedEnquiryLanding.module.css';

/** The landing receives only the sender and shared titles; full records stay behind access checks. */
export default function SharedEnquiryLanding({ returnTo, access, summary, prompt = false, fullRegister = false }: {
  returnTo: string; access: string; prompt?: boolean; fullRegister?: boolean;
  summary: { senderName: string; umbrellaName: string; assetTitles: string[]; assetCount: number };
}) {
  const [open, setOpen] = useState(prompt);
  const titleId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const allowed = ['owner', 'active', 'read-only', 'guest-view'].includes(access);
  const name = summary.umbrellaName || (summary.assetCount === 1 ? summary.assetTitles[0] : '');
  const count = `${summary.assetCount} ${summary.assetCount === 1 ? 'asset' : 'assets'}`;
  const contents = <>
    <span className={styles.actionIcon} aria-hidden="true"><svg viewBox="0 0 32 32"><path d="M4 9a2 2 0 0 1 2-2h7l3 3h10a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z"/><path d="m12 21 8-8m-7 0h7v7"/></svg></span>
    <strong>Open enquiry</strong><span className={styles.actionHint}>View the shared asset details</span>
  </>;
  return <main className={`${styles.page} ${gateStyles.page}`}>
    <div className={`${styles.layout} ${styles.enquiryLayout}`}>
      <section className={styles.copy}>
        <h1><span>Asset details.</span><span>Shared with you.</span></h1>
        <p className={styles.sender}>Shared by <strong>{summary.senderName || 'an Aim4price business'}</strong></p>
        <div className={styles.summary}>
          <span className={styles.assetIcon} aria-hidden="true"><svg viewBox="0 0 24 24">{fullRegister ? (
            <path d="M5 5a2 2 0 0 1 2-2h12v18H7a2 2 0 0 1-2-2V5Zm0 14a2 2 0 0 1 2-2h12M9 7h6M9 10h6"/>
          ) : summary.umbrellaName || summary.assetCount > 1 ? (
            <><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/></>
          ) : <path d="m12 3 9 5-9 5-9-5 9-5ZM3 8v9l9 5 9-5V8M12 13v9"/>}</svg></span>
          <div>
            <h2>{name || count}{name && (summary.umbrellaName || summary.assetCount > 1) && <span> · {count}</span>}</h2>
            {!name && summary.assetTitles.length > 0 && <ul>{summary.assetTitles.map((title, index) => <li key={index}>{title}</li>)}</ul>}
          </div>
        </div>
      </section>
      {allowed ? <Link className={styles.action} href={returnTo}>{contents}</Link> :
        <button ref={trigger} type="button" className={`${styles.action} ${gateStyles.openButton}`} onClick={() => setOpen(true)}>{contents}</button>}
    </div>
    {open && !allowed ? <ShareDisclosureDialog title={access === 'verify-email' ? 'Verify your email' : access === 'sign-in' ? 'Oops, we need you to sign in...' : access === 'request-access' ? 'Request access from the sender' : 'Open your shared enquiry'} titleId={titleId} closeLabel="Back to shared enquiry" onClose={() => { setOpen(false); trigger.current?.focus(); }} className={gateStyles.dialog}>
      <SharedEnquiryAccess returnTo={returnTo} access={access} embedded />
    </ShareDisclosureDialog> : null}
  </main>;
}
