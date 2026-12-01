'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from '../WebsitePortal';
import ShareModalCloseButton from './ShareModalCloseButton';
import flow from './ShareFlowLayout.module.css';
import styles from './ShareDisclosureDialog.module.css';

/** One disclosure surface for invitations and direct external sharing. */
export default function ShareDisclosureDialog({ title, titleId, descriptionId, closeLabel, onClose, children, className, subheader, shareLayout = false }: {
  title: string; titleId: string; descriptionId?: string; closeLabel: string;
  onClose: () => void; children: ReactNode; className?: string; subheader?: ReactNode; shareLayout?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement | null>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // Initially open enquiry gates also render on the server.
  if (!mounted) return null;
  return createPortal(<dialog
    ref={node => { dialog.current = node; if (node && !node.open) node.showModal(); }}
    className={[styles.dialog, className, shareLayout && flow.frame].filter(Boolean).join(' ')} aria-labelledby={titleId} aria-describedby={descriptionId}
    onKeyDown={event => event.stopPropagation()}
    onCancel={event => event.stopPropagation()}
    onClose={onClose}
    onClick={event => {
      event.stopPropagation();
      if (event.target !== event.currentTarget) return;
      const rect = event.currentTarget.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.current?.close();
    }}
  >
    <header className={`${styles.header} ${shareLayout ? flow.heading : ''}`}>
      {subheader ? <div><h2 id={titleId}>{title}</h2>{subheader}</div> : <h2 id={titleId}>{title}</h2>}
      <ShareModalCloseButton aria-label={closeLabel} onClick={() => dialog.current?.close()} />
    </header>
    {children}
  </dialog>, document.body);
}
