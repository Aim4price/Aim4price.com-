'use client';
import {createPortal} from './WebsitePortal';
import LeadActionDialog from './leads/LeadActionDialog';
import DateInput from './DateInput';
import styles from '../app/asset-register/page.module.css';
import ui from './AssetPaperworkFields.module.css';

export default function SettlementConfirmation({date,onDate,group,busy,error,onClose,onConfirm}: {
  date?:string; onDate?:(value:string)=>void; group?:boolean; busy:boolean; error?:string;
  onClose:()=>void; onConfirm:()=>void;
}) {
  return createPortal(<LeadActionDialog title="Mark as paid off?" assetTitle={group ? 'Confirm settlement for this asset in the shared facility.' : 'This clears the active balance.'}
    onClose={onClose} busy={busy} footer={<>
      <button type="button" className={styles.secondaryButton} disabled={busy} onClick={onClose}>Cancel</button>
      <button type="button" className={styles.primaryButton} disabled={busy || date===''} onClick={onConfirm}>{busy ? 'Saving…' : 'Confirm paid off'}</button>
    </>}>
    {date!==undefined && onDate && <label className={ui.field}><span>Settlement date</span><DateInput calendarHint="Use the date confirmed by the lender." value={date} onValueChange={onDate}/></label>}
    {error && <p role="alert">{error}</p>}
  </LeadActionDialog>,document.body);
}
