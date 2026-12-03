'use client';

import { useRouter } from 'next/navigation';
import SharedAssetWelcome from './SharedAssetWelcome';
import SharedAssetCountIcon from './leads/SharedAssetCountIcon';
import SharedAssetPasswordGate from './SharedAssetPasswordGate';
import { useId, useRef, useState, useTransition, type ReactNode } from 'react';
import SharedEnquiryAccess from './SharedEnquiryAccess';
import ShareDisclosureDialog from './asset-register/ShareDisclosureDialog';
import styles from '../app/business-network/accept/page.module.css';
import gateStyles from './SharedEnquiryLanding.module.css';

/** Opening is local to this visit. A bookmark, reload or copied URL starts at the sender again. */
export default function SharedEnquiryLanding({ returnTo, access, summary, prompt = false, passwordToken, protectedShares, children }: {
  returnTo: string; access: string; prompt?: boolean;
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
  const canEnter = !allowed || Boolean(children);
  return <>
    <SharedAssetWelcome senderName={summary.senderName} buttonRef={trigger} opensDialog={!allowed} opening={opening}
      onOpen={canEnter ? (allowed ? enter : ()=>setOpen(true)) : undefined}>
      {summary.assetCount > 0 && <div className={styles.summary}>
        <SharedAssetCountIcon count={summary.assetCount} className={styles.assetIcon}/>
        <div>
          <h2>{name || count}{name && summary.umbrellaName && <span> · {count}</span>}</h2>
          {!name && summary.assetTitles.length > 0 && <ul>
            {summary.assetTitles.slice(0,3).map((title,index)=><li key={index}>{title}</li>)}
            {summary.assetTitles.length>3 && <li>+{summary.assetTitles.length-3} more</li>}
          </ul>}
        </div>
      </div>}
      {!!protectedShares?.length && <ul className={styles.protectedShares}>
        {protectedShares.map(share=><li key={share.token}>
          <a href={'/asset-share/'+share.token}>
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7">
              <rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>
            </svg>
            <span><strong>Open protected share</strong><small>{share.date}</small></span>
          </a>
        </li>)}
      </ul>}
    </SharedAssetWelcome>
    {open && !allowed ? <ShareDisclosureDialog title={access === 'verify-email' ? 'Verify your email' : access === 'sign-in' ? 'Oops, we need you to sign in...' : access === 'request-access' ? 'Request access from the sender' : 'Open your shared enquiry'} titleId={titleId} closeLabel="Back to shared enquiry" onClose={() => { setOpen(false); trigger.current?.focus(); }} className={gateStyles.dialog}>
      <SharedEnquiryAccess returnTo={returnTo} access={access} embedded />
    </ShareDisclosureDialog> : null}
  </>;
}
