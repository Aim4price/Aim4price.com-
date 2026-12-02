import styles from '../../app/leads/shared-assets.module.css';
import ReceivedShareMenu, {type RemovalProps} from './ReceivedShareMenu';
import SharedAssetOpenLink from './SharedAssetOpenLink';

type Props = {
  unread?:number;
  removal?: RemovalProps;
  title: string;
  sender: string;
  date: string;
  href: string;
  shareType?: string;
  assetCount?: number;
  fullRegister?: boolean;
};

export default function SharedInboxRow({ title, sender, date, href, shareType, assetCount, fullRegister, removal, unread }: Props) {
  return (
    <section className={`${styles.card} ${styles.inboxRow}`}>
      <span className={styles.icon} aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
          {fullRegister ? (
            <path d="M5 5a2 2 0 0 1 2-2h12v18H7a2 2 0 0 1-2-2V5Zm0 14a2 2 0 0 1 2-2h12M9 7h6M9 10h6" />
          ) : assetCount === undefined ? (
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
      <div className={styles.actions}>
        {Boolean(unread) && <span className={styles.unread}>{unread} new {unread===1 ? 'update' : 'updates'}</span>}
        <SharedAssetOpenLink href={href} title={title} />
        {removal && <ReceivedShareMenu {...removal} title={title} sender={sender}
          kind={fullRegister ? 'register' : assetCount === undefined ? 'asset' : 'group'} count={assetCount ?? 1}/>}
      </div>
    </section>
  );
}
