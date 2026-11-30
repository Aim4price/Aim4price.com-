import styles from '../../app/leads/shared-assets.module.css';
import SharedAssetOpenLink from './SharedAssetOpenLink';

type Props = {
  title: string;
  sender: string;
  date: string;
  href: string;
  shareType?: string;
  assetCount?: number;
};

export default function SharedInboxRow({ title, sender, date, href, shareType, assetCount }: Props) {
  return (
    <section className={`${styles.card} ${styles.inboxRow}`}>
      <span className={styles.icon} aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
          {assetCount === undefined ? (
            <path d="m12 2 9 5v10l-9 5-9-5V7l9-5Zm-9 5 9 5 9-5M12 12v10" />
          ) : (
            <>
              <rect x="3" y="3" width="8" height="8" rx="2" /><rect x="13" y="3" width="8" height="8" rx="2" />
              <rect x="3" y="13" width="8" height="8" rx="2" /><rect x="13" y="13" width="8" height="8" rx="2" />
            </>
          )}
        </svg>
      </span>
      <div className={styles.body}>
        <div className={styles.heading}>
          <h3>{title}{assetCount !== undefined && <small> · {assetCount} {assetCount === 1 ? 'asset' : 'assets'}</small>}</h3>
        </div>
        <p className={styles.inboxMetadata}>{[sender, shareType, 'Received ' + date].filter(Boolean).join(' · ')}</p>
      </div>
      <div className={styles.actions}><SharedAssetOpenLink href={href} title={title} /></div>
    </section>
  );
}
