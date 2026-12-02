'use client';

import { useState } from 'react';
import DocumentFilePicker, { documentFileAccept } from './DocumentFilePicker';
import PendingDocumentPreviewButton from './PendingDocumentPreviewButton';
import SavedDocumentPreviewButton from './SavedDocumentPreviewButton';
import AssetActionIcon from '../asset-register/AssetActionIcon';
import media from '../asset-register/AssetMediaPanel.module.css';
import styles from '../../app/documents/page.module.css';
import wizard from '../AimWizardModal.module.css';

export type PaperworkPreviewDocument = {id:string; name:string; fileName?:string; detail?:string; href?:string; file?:File; allowDownload?:boolean};

type Props = {
  documents?: PaperworkPreviewDocument[];
  onFiles: (files: File[]) => void;
  label: string;
  disabled?: boolean;
  saved?: number;
  queued?: number;
  registerSlots?: number;
};

export default function PaperworkDocumentPicker({onFiles, label, disabled, saved = 0, queued = 0, registerSlots, documents = []}: Props) {
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  const index = Math.max(0, Math.min(page,documents.length-1));
  const doc = documents[index];
  const register = registerSlots !== undefined;
  const maxMb = 25;
  function accept(files: File[]) {
    const invalid = files.find(file => !file.size || file.size > maxMb * 1024 * 1024 ||
      !documentFileAccept.split(',').some(extension => file.name.toLowerCase().endsWith(extension)));
    let message = '';
    if (invalid) message = `Check ${invalid.name}. Choose a supported, non-empty file up to ${maxMb} MB.`;
    else if (files.length > Math.min(20, registerSlots ?? 20)) message = register
      ? `This asset has room for ${registerSlots} more documents.` : 'Choose up to 20 documents.';
    else if (files.reduce((sum, file) => sum + file.size, 0) > 250 * 1024 * 1024) message = 'Choose up to 250 MB per batch.';
    setError(message);
    if (!message) onFiles(files);
  }
  return (
    <div className={wizard.filePickerPanel}>
      <DocumentFilePicker label={label} count={saved + queued} disabled={disabled || registerSlots === 0} onFiles={accept}
        status={queued ? 'Ready to link when you save the asset' : saved ? `${saved} ${saved === 1 ? 'document' : 'documents'} saved` : undefined}
        hint={register ? `25 MB each · ${registerSlots} of 20 slots available` : undefined} />
      {doc && <div className={media.panel}>
        <div className={media.collectionHeader}>
          <h4>Documents</h4>
          {documents.length > 1 && <nav className={media.pager} aria-label="Paperwork documents">
            <span role="status">{index+1} / {documents.length}</span>
            <button type="button" disabled={!index} onClick={()=>setPage(index-1)}>Previous</button>
            <button type="button" disabled={index+1>=documents.length} onClick={()=>setPage(index+1)}>Next file</button>
          </nav>}
        </div>
        <div className={media.document}>
          <span className={media.icon}><AssetActionIcon action="documents"/></span>
          <div className={media.documentInfo}><strong>{doc.name}</strong>{doc.detail && <small>{doc.detail}</small>}</div>
          {doc.file ? <PendingDocumentPreviewButton className={media.open} file={doc.file}/> :
            doc.href && <SavedDocumentPreviewButton className={media.open} href={doc.href} name={doc.fileName || doc.name} allowDownload={doc.allowDownload}/>}
        </div>
      </div>}
      {error && <p className={styles.modalNotice} role="alert">{error}</p>}
    </div>
  );
}
