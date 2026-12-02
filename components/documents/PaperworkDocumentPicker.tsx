'use client';

import { useState } from 'react';
import DocumentFilePicker, { documentFileAccept } from './DocumentFilePicker';
import styles from '../../app/documents/page.module.css';
import wizard from '../AimWizardModal.module.css';

type Props = {
  onFiles: (files: File[]) => void;
  label: string;
  disabled?: boolean;
  saved?: number;
  queued?: number;
  registerSlots?: number;
};

export default function PaperworkDocumentPicker({onFiles, label, disabled, saved = 0, queued = 0, registerSlots}: Props) {
  const [error, setError] = useState('');
  const register = registerSlots !== undefined;
  const maxMb = register ? 12 : 25;
  function accept(files: File[]) {
    const invalid = files.find(file => !file.size || file.size > maxMb * 1024 * 1024 ||
      !documentFileAccept.split(',').some(extension => file.name.toLowerCase().endsWith(extension)));
    let message = '';
    if (invalid) message = `Check ${invalid.name}. Choose a supported, non-empty file up to ${maxMb} MB.`;
    else if (files.length > (registerSlots ?? 20)) message = register
      ? `This asset has room for ${registerSlots} more documents.` : 'Choose up to 20 documents.';
    else if (!register && files.reduce((sum, file) => sum + file.size, 0) > 250 * 1024 * 1024) message = 'Choose up to 250 MB per batch.';
    setError(message);
    if (!message) onFiles(files);
  }
  return (
    <div className={wizard.filePickerPanel}>
      <DocumentFilePicker label={label} count={saved + queued} disabled={disabled || registerSlots === 0} onFiles={accept}
        status={queued ? 'Saving documents…' : saved ? `${saved} ${saved === 1 ? 'document' : 'documents'} saved` : undefined}
        hint={register ? `12 MB each · ${registerSlots} of 20 slots available` : undefined} />
      {error && <p className={styles.modalNotice} role="alert">{error}</p>}
    </div>
  );
}
