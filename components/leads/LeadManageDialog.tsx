'use client';
import styles from './LeadManageDialog.module.css';
import { useLeadDialog } from './useLeadDialog';
import { useId, type ReactNode } from 'react';
import assetStyles from '../../app/asset-register/page.module.css';
import leadStyles from '../../app/leads/page.module.css';
import dialogStyles from '../AccountDialog.module.css';
import accountStyles from '../../app/account/page.module.css';
import ShareModalCloseButton from '../asset-register/ShareModalCloseButton';

/** Shared by inbox leads and live-link enquiries. Children own permission checks. */
export default function LeadManageDialog({title, description, suspended = false, onClose, children, classes = {}, ownerLayout = true, closeLabel = 'Close lead management'}: {
  suspended?: boolean;
  title: string; description: string; onClose: () => void; children: ReactNode;
  ownerLayout?: boolean;
  closeLabel?: string;
  classes?: {overlay?: string; modal?: string; header?: string; body?: string};
}) {
  const titleId = useId();
  const dialogRef = useLeadDialog(onClose);
  return <div className={`${assetStyles.modalOverlay} ${assetStyles.ownerCommandOverlay} ${classes.overlay ?? (ownerLayout ? '' : `${leadStyles.dealerDesktopLeads} ${leadStyles.leadManageOverlay}`)}`} style={suspended ? { display: 'none' } : undefined} data-website-overlay data-account-asset-modal={ownerLayout || undefined} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className={assetStyles.modalBackdrop} data-website-overlay onClick={onClose}/>
    <section ref={dialogRef} tabIndex={-1} className={`${assetStyles.optionsModal} ${assetStyles.ownerCommandModal} ${ownerLayout ? styles.ownerManage : ''} ${classes.modal ?? (ownerLayout ? `${assetStyles.managementAccountModal} ${accountStyles.modalTheme}` : `${leadStyles.leadManageModal} ${dialogStyles.surface} ${dialogStyles.flush}`)}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <header className={`${assetStyles.modalHeader} ${assetStyles.optionsModalHeader} ${classes.header ?? (ownerLayout ? '' : dialogStyles.header)}`}>
        <div className={assetStyles.modalHeaderText}><h3 id={titleId}>{title}</h3>{description && <p>{description}</p>}</div>
        <ShareModalCloseButton onClick={onClose} aria-label={closeLabel}/>
      </header>
      <div className={`${assetStyles.modalScrollBody} ${assetStyles.optionsScrollBody} ${assetStyles.ownerCommandScrollBody} ${classes.body ?? (ownerLayout ? '' : `${leadStyles.leadManageScrollBody} ${dialogStyles.body}`)}`}>{children}</div>
    </section>
  </div>;
}
