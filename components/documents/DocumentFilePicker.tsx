'use client';

import { useRef, useState } from 'react';
import styles from '../../app/documents/page.module.css';

export const documentFileAccept = '.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.jpg,.jpeg,.png,.webp';

type Props = {
  disabled?: boolean;
  count?: number;
  hint?: string;
  label?: string;
  status?: string;
  onFiles: (files: File[]) => void;
};

export default function DocumentFilePicker({
  disabled = false, count = 0, hint = '25 MB each · 20 files / 250 MB per batch',
  label = 'Choose documents to upload', status, onFiles,
}: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function choose(files: FileList | null) {
    if (!disabled && files?.length) onFiles(Array.from(files));
  }

  return (
    <div className={`${styles.filePicker} ${count ? styles.filePickerSelected : ''} ${dragging && !disabled ? styles.filePickerDragging : ''}`}
      onDragOver={event => { event.preventDefault(); setDragging(!disabled); }}
      onDragLeave={event => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={event => { event.preventDefault(); setDragging(false); choose(event.dataTransfer.files); }}>
      <input ref={input} type="file" multiple tabIndex={-1} aria-label={label} accept={documentFileAccept}
        disabled={disabled} onChange={event => { choose(event.target.files); event.target.value = ''; }} />
      <span className={styles.filePickerIcon} aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          {count ? <><path d="M6.3 3.5h7.9l3.5 3.6v13.4H6.3z" /><path d="M14.2 3.5v3.8h3.5M9 11h6M9 14.5h6M9 18h4" /></>
            : <><path d="M12 20.3V8.9M7.8 13.1 12 8.9l4.2 4.2" /><path d="M5 4h14" /></>}
        </svg>
      </span>
      <span>
        <strong aria-live="polite">{status || (count ? `${count} ${count === 1 ? 'document' : 'documents'} ready` : 'Drop documents here or browse')}</strong>
        <small>PDF, Word, Excel, CSV, TXT or images · {hint}</small>
      </span>
      <button type="button" disabled={disabled} onClick={() => input.current?.click()}>{count ? 'Add more' : 'Browse files'}</button>
    </div>
  );
}
