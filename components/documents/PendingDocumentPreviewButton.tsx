'use client';

import {useEffect, useId, useRef, useState} from 'react';
import {createPortal} from '../WebsitePortal';
import styles from './FilePreviewDialog.module.css';

const previewMime: Record<string, string> = {
  png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', webp:'image/webp', pdf:'application/pdf',
};

// Only the supported raster images and PDFs enter a browser viewer. Text is
// rendered as text, and other document formats can be opened in their own app.
export function FilePreviewDialog({file,allowDownload=true,onClose}: {
  file:File; allowDownload?:boolean; onClose:()=>void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [content,setContent] = useState<{url:string; text?:string; failed?:boolean}>();
  const extension = file.name.split('.').pop()?.toLowerCase() || '';
  const originalType = file.type.split(';')[0].trim().toLowerCase();
  const type = previewMime[extension] || (Object.values(previewMime).includes(originalType) ? originalType : 'application/octet-stream');
  const textFile = extension==='txt' || extension==='csv' || originalType==='text/plain' || originalType==='text/csv';
  const textLimit = 32768;
  useEffect(()=>{
    const dialog = modal.current;
    dialog?.showModal();
    return ()=>{dialog?.close();};
  },[]);
  useEffect(()=>{
    let active = true;
    const url = URL.createObjectURL(file.slice(0,file.size,type));
    setContent({url});
    if(textFile) file.slice(0,textLimit).text().then(text=>{if(active) setContent({url,text});})
      .catch(()=>{if(active) setContent({url,failed:true});});
    return ()=>{active=false;URL.revokeObjectURL(url);};
  },[file,type,textFile]);

  return <dialog ref={modal} className={styles.dialog} aria-labelledby={heading}
    onCancel={event=>{event.preventDefault();onClose();}}
    onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();onClose();} else if(event.key==='Tab')event.stopPropagation();}}>
    <header><div><h2 id={heading}>Document preview</h2><p>{file.name}</p></div>
      <button type="button" onClick={onClose} aria-label="Close document preview" data-modal-close="true">×</button>
    </header>
    <div className={styles.viewer}>
      {!content ? <p role="status">Loading preview…</p> :
        type.startsWith('image/') ? <img src={content.url} alt={file.name}/> :
        type==='application/pdf' ? <iframe title={file.name} src={allowDownload ? content.url : content.url+'#toolbar=0'}/> :
        textFile && !content.failed ? (content.text===undefined ? <p role="status">Loading preview…</p> : <><pre>{content.text}</pre>{file.size>textLimit && <small>Showing the first 32 KB.</small>}</>) :
        <p>{allowDownload ? 'Download this file to open it in a compatible app.' : 'A preview is unavailable for this file type.'}</p>}
    </div>
    <footer><button type="button" onClick={onClose}>Back</button>
      {allowDownload && content && <a href={content.url} download={file.name}>Download file</a>}
    </footer>
  </dialog>;
}

export default function PendingDocumentPreviewButton({file,className}: {file: File; className?:string}) {
  const [open,setOpen] = useState(false);
  return <><button type="button" className={className || styles.previewButton} aria-label={'Preview '+file.name}
    aria-haspopup="dialog" onClick={()=>setOpen(true)}>Preview</button>
    {open && createPortal(<FilePreviewDialog file={file} onClose={()=>setOpen(false)}/>,document.body)}
  </>;
}
