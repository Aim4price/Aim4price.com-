'use client';

import { useRouter } from 'next/navigation';
import SharedAssetPasswordGate from './SharedAssetPasswordGate';
import { useId, useRef, useState, useTransition, type ReactNode } from 'react';
import SharedEnquiryAccess from './SharedEnquiryAccess';
import ShareDisclosureDialog from './asset-register/ShareDisclosureDialog';
import styles from '../app/business-network/accept/page.module.css';
import gateStyles from './SharedEnquiryLanding.module.css';

/** Opening is local to this visit. A bookmark, reload or copied URL starts at the sender again. */
export default function SharedEnquiryLanding({ returnTo, access, summary, prompt = false, fullRegister = false, passwordToken, protectedShares, children }: {
  returnTo: string; access: string; prompt?: boolean; fullRegister?: boolean;
  children?: ReactNode; passwordToken?: string; protectedShares?: {token:string; date:string}[];
  summary: { senderName: string; umbrellaName: string; assetTitles: string[]; assetCount: number };
}) {
  const router = useRouter();
  const [entered, setEntered] = useState(false);
  const [opening,startOpening] = useTransition();
  function enter() {
    startOpening(()=>{setEntered(true);router.refresh();});
  }
  const [open, setOpen] = useState(prompt);
  const titleId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const allowed = ['owner', 'active', 'read-only', 'guest-view'].includes(access);
  if (passwordToken) return <SharedAssetPasswordGate token={passwordToken} senderName={summary.senderName}
    onUnlocked={enter}/>;
  if (allowed && entered && !opening && children) return <>{children}</>;
  const name = summary.umbrellaName || (summary.assetCount === 1 ? summary.assetTitles[0] : '');
  const count = `${summary.assetCount} ${summary.assetCount === 1 ? 'asset' : 'assets'}`;
  const contents = <>
    <span className={styles.actionIcon} aria-hidden="true"><svg viewBox="0 0 32 32"><path d="M4 9a2 2 0 0 1 2-2h7l3 3h10a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z"/><path d="m12 21 8-8m-7 0h7v7"/></svg></span>
    <strong>{opening ? 'Opening…' : 'Open'}</strong><span className={styles.actionHint}>View the shared asset details</span>
  </>;
  return <main className={`${styles.page} ${gateStyles.page}`}>
    <div className={`${styles.layout} ${styles.enquiryLayout}`}>
      <section className={styles.copy}>
        <h1><span>{summary.senderName || 'An Aim4price business'}</span><span>has shared assets with you.</span></h1>
        {summary.assetCount > 0 && <div className={styles.summary}>
          <span className={styles.assetIcon} aria-hidden="true"><svg viewBox="0 0 24 24">{fullRegister ? (
            <path d="M5 5a2 2 0 0 1 2-2h12v18H7a2 2 0 0 1-2-2V5Zm0 14a2 2 0 0 1 2-2h12M9 7h6M9 10h6"/>
          ) : summary.umbrellaName || summary.assetCount > 1 ? (
            <><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/></>
          ) : <path d="m12 3 9 5-9 5-9-5 9-5ZM3 8v9l9 5 9-5V8M12 13v9"/>}</svg></span>
          <div>
            <h2>{name || count}{name && (summary.umbrellaName || summary.assetCount > 1) && <span> · {count}</span>}</h2>
            {!name && summary.assetTitles.length > 0 && <ul>{summary.assetTitles.slice(0,3).map((title, index) => <li key={index}>{title}</li>)}{summary.assetTitles.length>3 && <li>+{summary.assetTitles.length-3} more</li>}</ul>}
          </div>
        </div>}
        {protectedShares?.map(share => <p key={share.token} className={styles.sender}><a href={'/asset-share/'+share.token}>Open password-protected share · {share.date}</a></p>)}
      </section>
      {(!allowed || children) && <button ref={trigger} type="button" className={`${styles.action} ${gateStyles.openButton}`} disabled={opening} onClick={() => allowed ? enter() : setOpen(true)}>{contents}</button>}
    </div>
    {open && !allowed ? <ShareDisclosureDialog title={access === 'verify-email' ? 'Verify your email' : access === 'sign-in' ? 'Oops, we need you to sign in...' : access === 'request-access' ? 'Request access from the sender' : 'Open your shared enquiry'} titleId={titleId} closeLabel="Back to shared enquiry" onClose={() => { setOpen(false); trigger.current?.focus(); }} className={gateStyles.dialog}>
      <SharedEnquiryAccess returnTo={returnTo} access={access} embedded />
    </ShareDisclosureDialog> : null}
  </main>;
}
