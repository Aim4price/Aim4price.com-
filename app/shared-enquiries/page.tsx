import ReceivedShareMenu from '../../components/leads/ReceivedShareMenu';
import cards from '../leads/shared-assets.module.css';
import ReceivedShareCard from '../../components/asset-register/ReceivedShareCard';
import SharedAccountHero from '../../components/SharedAccountHero';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import AppHeader from '../../components/AppHeader';
import { getServerSession } from '../../lib/auth-session';
import { getAccountProfile } from '../../lib/account-profile';
import { listReceivedSharedEnquiries } from '../../lib/guest-leads';
import { sharingPlan, sharingUsageSummary } from '../../lib/sharing-foundation';
import styles from '../business/page.module.css';
export const dynamic = 'force-dynamic';
export default async function SharedEnquiries(props: {searchParams?: {shareId?:string}}) {
    const session = await getServerSession({ requireActive: false });
    if (!session)
        redirect('/auth?returnTo=/shared-enquiries#login');
    const profile = await getAccountProfile(session.user);
    if (profile.accountType === 'business') redirect('/business');
    if (profile.accountStatus === 'suspended')
        redirect('/pending-payment');
    const shareId = props?.searchParams?.shareId;
    if (shareId) {
        const {resolveNotificationShare} = await import('../../lib/shared-asset-notifications');
        const token = await resolveNotificationShare(session.user, shareId);
        if (token) redirect('/asset-share/' + encodeURIComponent(token));
    }
    if (profile.accountType === 'owner')
        redirect('/workspace');
    if (await sharingPlan(session.user.id, profile.accountType) !== 'free') {
        if (profile.accountType === 'dealer' && profile.accountStatus === 'active') redirect('/leads');
        const shares=await listReceivedSharedEnquiries();
        return <><AppHeader active="none"/><main><SharedAccountHero count={shares.reduce((sum,share)=>sum+share.assetCount,0)}/>
          <section className={styles.panel}><h2>Shared Assets</h2>
            {shares.length ? shares.map(share=><ReceivedShareCard key={share.token} share={share}/>) : <p>No assets shared with you yet.</p>}
          </section></main></>;
    }
    const enquiries = session.user.emailVerified ? await listReceivedSharedEnquiries() : [];
    const usage = await sharingUsageSummary(session.user.id);
    const assetCount = enquiries.reduce((total, share) => total + share.assetCount, 0);
    return <><AppHeader active="none"/><main><SharedAccountHero count={assetCount}/><div className={`${styles.page} ${styles.accountContent}`}>

  {!session.user.emailVerified && <p className={styles.notice}>Verify your email using the message sent at registration, then reopen your enquiry.</p>}
  <div className={styles.grid}><section id="received-enquiries" className={`${styles.panel} ${styles.enquiriesPanel}`}><h2>Shared Assets <span className={styles.count}>{assetCount}</span></h2>{!enquiries.length ? <p>No assets shared with you yet. Open a link sent to you to get started.</p> : enquiries.map(enquiry => enquiry.register ? <ReceivedShareCard key={enquiry.token} share={enquiry}/> : <article key={enquiry.token} className={styles.lead}><span className={styles.senderIcon} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m3 7 9 6 9-6"/></svg></span><h3>{enquiry.sender || 'Shared asset'}</h3><p>{enquiry.request}</p><div className={cards.actions}><Link className={styles.button} href={`/asset-share/${enquiry.token}`}>Open shared assets <span aria-hidden="true">→</span></Link>
    <ReceivedShareMenu id={enquiry.token} title={enquiry.title} sender={enquiry.sender} count={enquiry.assetCount}
      kind={enquiry.umbrella || enquiry.assetCount > 1 ? 'group' : 'asset'}/></div></article>)}</section>
  <aside className={`${styles.panel} ${styles.accountAside}`}><h2>Your usage</h2><dl className={styles.usageStats}><div><dt>Assets received</dt><dd>{usage.asset_received?.count||0}</dd></div><div><dt>Uploads</dt><dd>{usage.upload?.count||0}</dd></div><div><dt>Contributions</dt><dd>{usage.contribution?.count||0}</dd></div></dl><p className={styles.muted}>Usage is being recorded. No free allowance limits are currently enforced.</p><p>Desktop access requires subscription activation. Your existing account and data stay in place.</p><div className={styles.upgrade}><strong>Ready for Aim4price Desktop?</strong><p className={styles.muted}>Keep your account and existing activity when you upgrade.</p><Link className={styles.secondaryButton} href="/pricing">Explore Desktop plans</Link></div></aside></div>
 </div></main></>;
}
