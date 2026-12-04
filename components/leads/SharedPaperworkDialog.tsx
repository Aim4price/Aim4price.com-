'use client';

import {useEffect, useRef, useState} from 'react';
import {SharedPaperworkFields} from '../AssetPaperworkFields';
import SharedPaperworkDocuments from '../documents/SharedPaperworkDocuments';
import {useLeadDialog} from './useLeadDialog';
import styles from '../../app/asset-register/page.module.css';
import layout from '../../app/asset-register/asset-update-refinements.module.css';
import account from '../../app/account/page.module.css';

type Props = {
  title:string; subtitle?:string; assetId:string; endpoint:string;
  accounting?:{action:string;field?:string}; finance?:{action:string;field?:string};
  canUploadDocuments:boolean; canDownload:boolean;
  onDialogChange?:(open:boolean)=>void; onClose:(saved:boolean)=>void;
};

export default function SharedPaperworkDialog({title,subtitle,assetId,endpoint,finance,accounting,canUploadDocuments,canDownload,onDialogChange,onClose}:Props) {
  const exit = useRef<(()=>void)|null>(null);
  const saved = useRef(false);
  const [busy,setBusy] = useState(false);
  const [footer,setFooter] = useState<HTMLDivElement|null>(null);
  const [progress,setProgress] = useState<HTMLDivElement|null>(null);
  const close = () => exit.current?.();
  const dialog = useLeadDialog(close,busy);
  useEffect(()=>{
    onDialogChange?.(true);
    return ()=>onDialogChange?.(false);
  },[onDialogChange]);

  const section = accounting ? 'accounting' : finance ? 'finance' : 'license';
  const name = section==='license' ? 'licence' : section;
  const documents = canUploadDocuments && <SharedPaperworkDocuments section={section} assetId={assetId} assetTitle={title}
    endpoint={endpoint+'/documents'} specialist canView allowDownload={canDownload}/>;
  return <div className={styles.modalOverlay} data-website-overlay data-account-asset-modal>
    <div className={styles.modalBackdrop} data-website-overlay onClick={close}/>
    <section ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label={'Update '+name+' details'}
      className={`${styles.modalCard} ${styles.assetFormModal} ${layout.pagedDialog} ${styles.managementAccountModal} ${account.modalTheme} ${styles.assetUpdateModal}`}>
      <div className={`${styles.modalHeader} ${styles.assetFormModalHeader} ${styles.manualWizardHeader} ${styles.assetFormModalChromeHeader}`}>
        <div className={styles.assetUpdateHeaderContent}><div className={styles.assetUpdateIdentity}>
          <h3>{title}</h3>{subtitle && <p>{subtitle}</p>}
        </div></div>
        <button type="button" className={`${account.modalCloseButton} ${account.passwordModalCloseButton}`}
          onClick={close} disabled={busy} aria-label={'Back to '+name+' management'} data-modal-close="true"><span aria-hidden="true">×</span></button>
        <div ref={setProgress} className={layout.progressSlot}/>
      </div>
      <div className={`${styles.modalScrollBody} ${styles.manualStepScrollBody} ${layout.pagedBody}`}>
        <form className={`${styles.modalForm} ${styles.manualAssetForm} ${styles.manualStepForm}`} onSubmit={e=>e.preventDefault()}>
          <SharedPaperworkFields section={section} sharedRecord={{finance,accounting,endpoint:endpoint+'/role-paperwork?action='+encodeURIComponent(accounting?.action ?? finance?.action ?? 'licence'),
            setSaving:setBusy,returnToPaperwork:()=>onClose(saved.current),onPersisted:()=>{saved.current=true;}}}
            documentControls={{[section]:documents}} exitRef={exit} isSavingAssetStatus={busy} footerHost={footer} progressHost={progress}/>
        </form>
      </div>
      <div className={styles.assetUpdateFooter}>
        <span className={styles.assetUpdateSaveText} role="status">{busy ? 'Saving…' : saved.current ? '✓ Saved' : ''}</span>
        <div ref={setFooter}/>
      </div>
    </section>
  </div>;
}
