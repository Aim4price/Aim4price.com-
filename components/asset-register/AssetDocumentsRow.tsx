import { DocumentIcon } from './ShareRecipientIcons';
import layout from './AssetCardDetails.module.css';
import styles from '../../app/asset-register/page.module.css';

export function AddDocumentButton({ onAdd, restricted, returnToCard }: {
  onAdd: () => void;
  restricted?: boolean;
  returnToCard?: boolean;
}) {
  return (
    <button type="button" className={layout.addDocument} aria-haspopup="dialog" data-tooltip="Add document"
      data-asset-return-action={returnToCard ? 'add-document' : undefined} data-access-restricted={restricted || undefined}
      onClick={event => { event.stopPropagation(); onAdd(); }}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={styles.buttonIcon} aria-hidden="true">
        <path d="M12 5v14M5 12h14"/>
      </svg>
      <span>Add document</span>
    </button>
  );
}

export default function AssetDocumentsRow({ assetTitle, count, onView, onAdd, restricted, finance=false }: {
  finance?: boolean;
  assetTitle: string;
  count?: number | '…' | '!';
  onView?: () => void;
  onAdd?: () => void;
  restricted?: boolean;
}) {
  const title = <><DocumentIcon className={styles.buttonIcon}/><span>Documents</span></>;
  const label = <>
    {finance ? <span className={layout.financeDocumentLabel}>{title}</span> : title}
    {count !== undefined && <span className={layout.count}>{count}</span>}
  </>;
  return (
    <div className={finance ? layout.financeDocuments : layout.documents}>
      {onView ? <button type="button" className={layout.openDocuments} onClick={onView}
        aria-label={`View documents for ${assetTitle}`} aria-haspopup="dialog" data-tooltip="View documents">{label}</button>
        : <span className={layout.openDocuments}>{label}</span>}
      {onAdd && <AddDocumentButton onAdd={onAdd} restricted={restricted} returnToCard/>}
    </div>
  );
}
