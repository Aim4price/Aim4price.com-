'use client';
import { useLeadDialog } from '../leads/useLeadDialog';
import ShareModalCloseButton from './ShareModalCloseButton';

import type { ReactNode } from 'react';
import flow from './ShareFlowLayout.module.css';
import base from './ShareDestinationDialog.module.css';
import styles from './InsideShareDialog.module.css';

type Option = { id: string; tone?: string; title: string; description: string; icon: ReactNode; onSelect: () => void };

export default function InsideShareDialog({
  titleId, title = 'Share inside Aim4price', subtitle = 'Choose who to share with.', subject,
  options, columns = 2, disabled = false, onClose, closeLabel = 'Back to share options',
}: {
  titleId: string;
  title?: string;
  subtitle?: string;
  columns?: 2 | 3;
  subject?: string;
  closeLabel?: string;
  options: Option[];
  disabled?: boolean;
  onClose: () => void;
}) {
  const dialog = useLeadDialog(onClose, disabled);
  return (
    <div className={base.overlay} data-website-overlay>
      <div className={base.backdrop} data-website-overlay onClick={disabled ? undefined : onClose} />
      <section ref={dialog} tabIndex={-1} data-dialog-initial-focus className={`${base.dialog} ${styles.dialog} ${flow.frame}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className={`${base.header} ${styles.header} ${flow.heading}`}>
          <div>
            <h3 id={titleId} tabIndex={-1} title={subject}>{title}</h3>
            <p>{subtitle}</p>
          </div>
          <ShareModalCloseButton onClick={onClose} disabled={disabled} aria-label={closeLabel} />
        </header>
        <div className={columns === 3 ? `${styles.grid} ${styles.destinationGrid}` : styles.grid}>
          {options.map(option => (
            <button key={option.id} type="button" className={styles.card} data-tone={option.tone ?? option.id} onClick={option.onSelect} disabled={disabled}>
              <span className={styles.icon} aria-hidden="true">{option.icon}</span>
              <span className={styles.copy}><strong>{option.title}</strong><small>{option.description}</small></span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
