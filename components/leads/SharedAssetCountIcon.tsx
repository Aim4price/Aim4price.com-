import styles from '../../app/leads/shared-assets.module.css';

export default function SharedAssetCountIcon({ count = 1, className = '' }: { count?: number; className?: string }) {
  return <span className={`${styles.icon} ${className}`} aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {count >= 10 ? (
        <path d="M5 5a2 2 0 0 1 2-2h12v18H7a2 2 0 0 1-2-2V5Zm0 14a2 2 0 0 1 2-2h12M9 7h6M9 10h6" />
      ) : count > 1 ? (
        <>
          <rect x="3" y="3" width="8" height="8" rx="2" /><rect x="13" y="3" width="8" height="8" rx="2" />
          <rect x="3" y="13" width="8" height="8" rx="2" /><rect x="13" y="13" width="8" height="8" rx="2" />
        </>
      ) : (
        <path d="m12 2 9 5v10l-9 5-9-5V7l9-5Zm-9 5 9 5 9-5M12 12v10" />
      )}
    </svg>
  </span>;
}
