'use client';

import { savedDetail } from '../lib/asset-display-details';
import styles from './AppAssetChoice.module.css';

/** The standard app asset card, shared by work and fuel QR selection. */
export default function AppAssetChoice({ title, year, usage, serial, action = 'Open', disabled, className, onClick }: {
  title: string;
  year: string;
  usage: string;
  serial?: string;
  action?: string;
  disabled?: boolean;
  className?: string;
  onClick: () => void;
}) {
  return (
    <article className={[styles.card, className].filter(Boolean).join(' ')} data-app-asset-card="true">
      <h2 className={styles.title}>{title}</h2>
      <dl className={styles.details}>
        {savedDetail(serial) && <div><dt>Serial / VIN</dt><dd>{serial}</dd></div>}
        {savedDetail(year) && <div><dt>Year</dt><dd>{year}</dd></div>}
        {savedDetail(usage) && <div><dt>Usage</dt><dd>{usage}</dd></div>}
      </dl>
      <button type="button" className={styles.action} onClick={onClick} disabled={disabled} aria-label={`${action}: ${title}`}>
        {action}
      </button>
    </article>
  );
}
