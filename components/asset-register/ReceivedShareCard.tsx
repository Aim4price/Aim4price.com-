import Link from 'next/link';
import ReceivedShareMenu from '../leads/ReceivedShareMenu';
import SharedInboxRow from '../leads/SharedInboxRow';
import RecipientAssetSummary from '../leads/RecipientAssetSummary';
import styles from '../../app/leads/shared-assets.module.css';
import type { listReceivedSharedEnquiries } from '../../lib/guest-leads';

type ReceivedShare = Awaited<ReturnType<typeof listReceivedSharedEnquiries>>[number];

export default function ReceivedShareCard({ share }: { share: ReceivedShare }) {
  if (share.register) {
    return <article className={styles.frame}>
      <SharedInboxRow viewed={share.viewed} fullRegister removal={{id:share.token}} title={share.title} sender={share.sender} assetCount={share.assetCount}
        date={new Date(share.created_at).toLocaleDateString('en-ZA')} href={`/asset-share/${share.token}`}/>
    </article>;
  }
  return (
    <article className={styles.frame}>
      <RecipientAssetSummary
        assetCount={share.assetCount}
        title={share.title}
        sender={share.sender}
        date={new Date(share.created_at).toLocaleDateString('en-ZA')}
        pills={[`${share.assetCount} ${share.assetCount === 1 ? 'asset' : 'assets'}`]}
        message={share.request}
        action={<div className={styles.actions}><Link className={styles.toggle} href={`/asset-share/${share.token}`} aria-label={`Open ${share.title}`}>Open</Link>
          <ReceivedShareMenu id={share.token} title={share.title} sender={share.sender} count={share.assetCount}
            kind={share.umbrella || share.assetCount > 1 ? 'group' : 'asset'}/></div>}
      />
    </article>
  );
}
