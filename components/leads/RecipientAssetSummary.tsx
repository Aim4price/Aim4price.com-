import SharedAssetCountIcon from './SharedAssetCountIcon';
import type { ReactNode } from 'react';
import assetStyles from '../../app/asset-register/page.module.css';
import styles from '../../app/leads/shared-assets.module.css';

type Props = {
  title: string;
  assetCount: number;
  sender?: string;
  date: string;
  pills: string[];
  message?: string;
  action: ReactNode;
};

export default function RecipientAssetSummary({ title, assetCount, sender, date, pills, message, action }: Props) {
  return (
    <div className={`${styles.card} ${styles.recipientCard}`}>
      <SharedAssetCountIcon count={assetCount}/>
      <div className={styles.body}>
        <div className={styles.heading}><h3>{title}</h3></div>
        <div className={styles.metadata}>{sender && <strong>{sender}</strong>}<span>Shared {date}</span></div>
        <div className={styles.preview}>
          {pills.map(label => <span key={label} className={assetStyles.assetGroupPreview} title={label}>{label}</span>)}
        </div>
        {message && <p className={styles.message}>{message}</p>}
      </div>
      {action}
    </div>
  );
}
