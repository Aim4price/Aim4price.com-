import SharedAssetCountIcon from './SharedAssetCountIcon';
import styles from '../../app/leads/shared-assets.module.css';
import ReceivedShareMenu, {type RemovalProps} from './ReceivedShareMenu';
import SharedAssetOpenLink from './SharedAssetOpenLink';

type Props = {
  viewed: boolean;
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

export default function SharedInboxRow({ title, sender, date, href, shareType, assetCount, fullRegister, removal, viewed, unread }: Props) {
  return (
    <section data-new={!viewed || (unread ?? 0) > 0} className={`${styles.card} ${styles.inboxRow}`}>
      <span className={styles.inboxIcon}>
        <SharedAssetCountIcon count={assetCount}/>
        {unread !== undefined && unread > 0 && (
          <span className={styles.unread} role="img" aria-label={`${unread} unread ${unread === 1 ? 'update' : 'updates'}`}>
            {unread}
          </span>
        )}
      </span>
      <div className={styles.body}>
        <div className={styles.heading}>
          <h3>{title}{assetCount !== undefined && <small> · {assetCount} {assetCount === 1 ? 'asset' : 'assets'}</small>}</h3>
        </div>
        <p className={styles.inboxMetadata}>{[sender, shareType, 'Received ' + date].filter(Boolean).join(' · ')}</p>
      </div>
      <div className={styles.actions}>
        <SharedAssetOpenLink href={href} title={title} />
        {removal && <ReceivedShareMenu {...removal} title={title} sender={sender}
          kind={fullRegister ? 'register' : assetCount === undefined ? 'asset' : 'group'} count={fullRegister ? assetCount : assetCount ?? 1}/>}
      </div>
    </section>
  );
}
