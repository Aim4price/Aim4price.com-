'use client';

import {useEffect, useState, type ReactNode} from 'react';
import {appRealmForPath} from '../../lib/app-realm';
import {createPortal} from '../WebsitePortal';
import LeadActionDialog from '../leads/LeadActionDialog';
import {FilePreviewDialog} from './PendingDocumentPreviewButton';

type Props = {
  href: string;
  name: string;
  className?: string;
  allowDownload?: boolean;
  children?: ReactNode;
};

export default function SavedDocumentPreviewButton({href, name, className, allowDownload = true, children}: Props) {
  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [file, setFile] = useState<File>();
  const [error, setError] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  function close() {
    setOpen(false);
    setFile(undefined);
    setError('');
    setExternalUrl('');
  }
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    async function load() {
      try {
        const url = new URL(href, window.location.href);
        const embedded = url.protocol === 'data:';
        if (embedded) {
          // Older register entries store bytes inline. Decode them locally, including when the browser blocks fetching data URLs.
          const comma = href.indexOf(',');
          if (comma < 0) throw Error('Invalid saved document.');
          const header = href.slice(5,comma).split(';');
          const payload = decodeURIComponent(href.slice(comma+1));
          const bytes = header.includes('base64') ? Uint8Array.from(atob(payload),char=>char.charCodeAt(0)) : payload;
          setFile(new File([bytes],name,{type:header[0] || 'application/octet-stream'}));
          return;
        }
        if (url.origin !== window.location.origin) {
          if (url.protocol !== 'https:' && url.protocol !== 'http:') throw Error('Unsupported document link.');
          if (!allowDownload) throw Error('A preview is unavailable for this external document.');
          setExternalUrl(url.href);
          return;
        }
        const response = await fetch(url.href, {
          signal:controller.signal, credentials:'same-origin', cache:'no-store',
          headers:{'x-aim4price-client-realm':appRealmForPath(window.location.pathname) || 'website'},
        });
        if (!response.ok) throw Error('Could not open this document. Check your access and try again.');
        const blob = await response.blob();
        const disposition = response.headers.get('content-disposition') ?? '';
        const originalName = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1] ?? disposition.match(/filename="([^"]+)"/i)?.[1];
        let fileName = name;
        if (originalName) {
          try { fileName = decodeURIComponent(originalName); } catch { fileName = originalName; }
        }
        if (!controller.signal.aborted) setFile(new File([blob],fileName,{type:blob.type}));
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not open this document.');
      }
    }
    void load();
    return () => controller.abort();
  }, [open, href, name, attempt, allowDownload]);
  return <>
    <button type="button" className={className} aria-label={'Preview '+name} aria-haspopup="dialog" onClick={()=>setOpen(true)}>{children ?? 'Preview'}</button>
    {open && (file ? createPortal(<FilePreviewDialog file={file} allowDownload={allowDownload} onClose={close}/>,document.body) :
      createPortal(<LeadActionDialog title="Document preview" assetTitle={name} closeLabel="Close document preview" onClose={close}>
        {externalUrl ? <a href={externalUrl} target="_blank" rel="noopener noreferrer">Open original document</a> :
          error ? <p role="alert">{error} <button type="button" onClick={()=>{setError('');setAttempt(n=>n+1);}}>Retry</button></p> :
          <p role="status">Opening document…</p>}
      </LeadActionDialog>,document.body))}
  </>;
}
