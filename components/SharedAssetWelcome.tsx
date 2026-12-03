import type {ReactNode, Ref} from 'react';
import SharedAssetCountIcon from './leads/SharedAssetCountIcon';
import styles from '../app/business-network/accept/page.module.css';

type Props = {
  senderName: string;
  children?: ReactNode;
  onOpen?: () => void;
  buttonRef: Ref<HTMLButtonElement>;
  opening?: boolean;
  opensDialog?: boolean;
  assetCount: number;
};

export default function SharedAssetWelcome({senderName,assetCount,children,onOpen,buttonRef,opening,opensDialog}:Props) {
  return <main className={`${styles.page} ${styles.welcome}`}>
    <div className={`${styles.layout} ${styles.enquiryLayout}`}>
      <section className={styles.copy}>
        <h1><span>Asset details.</span>{' '}<span>Shared with you.</span></h1>
        <p className={styles.sender}>Shared by <strong>{senderName.trim() || 'an Aim4price business'}</strong></p>
        {assetCount > 0 && <p className={styles.countBadge}>
          <SharedAssetCountIcon count={assetCount} className={styles.countIcon} />
          {assetCount === 1 ? '1 asset shared' : `${assetCount} assets shared`}
        </p>}
        {children}
      </section>
      {onOpen && <button ref={buttonRef} type="button" className={styles.action}
        disabled={opening} aria-haspopup={opensDialog ? 'dialog' : undefined} onClick={onOpen}>
        <span className={styles.actionIcon} aria-hidden="true"><svg viewBox="0 0 32 32">
          <path d="M4 9a2 2 0 0 1 2-2h7l3 3h10a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z"/>
          <path d="m12 21 8-8m-7 0h7v7"/>
        </svg></span>
        <strong>{opening ? 'Opening…' : 'Open'}</strong>
      </button>}
    </div>
  </main>;
}
