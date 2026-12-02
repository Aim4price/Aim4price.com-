'use client';

import { useCallback, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createPortal } from '../WebsitePortal';
import DisposalIcon from '../asset-register/DisposalIcon';
import ShareModalCloseButton from '../asset-register/ShareModalCloseButton';
import account from '../../app/account/page.module.css';
import asset from '../../app/asset-register/page.module.css';
import actions from '../ItemActionButton.module.css';
import modal from '../asset-register/ShareDisclosureDialog.module.css';
import flow from '../asset-register/ShareFlowLayout.module.css';
import disclosure from '../asset-register/ShareDisclaimer.module.css';
import styles from './ReceivedShareMenu.module.css';

export type RemovalProps = { id: string; onRemoved?: () => void };
type Props = RemovalProps & { title: string; sender: string; kind: 'asset' | 'group' | 'register'; count: number };

export default function ReceivedShareMenu({ id, title, sender, kind, count, onRemoved }: Props) {
  const router = useRouter();
  const heading = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement | null>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const pending = useRef(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const showDialog = useCallback((node: HTMLDialogElement | null) => {
    dialog.current = node;
    if (node && !node.open) {
      node.showModal();
      keep.current?.focus();
    }
  }, []);

  function close() {
    if (pending.current) return;
    dialog.current?.close();
    setConfirm(false);
    trigger.current?.focus();
  }

  async function remove() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/received-shares/' + encodeURIComponent(id), {
        method: 'DELETE', credentials: 'same-origin',
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error || 'Could not remove this share. Please try again.');
      }
      setConfirm(false);
      if (onRemoved) onRemoved();
      else router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove this share. Please try again.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const affected = kind === 'asset' ? 'this asset' : count === 1 ? 'the asset' : `all ${count} assets`;
  return <>
    <span className={styles.trigger}>
      <button ref={trigger} type="button" className={actions.iconAction} data-action="delete"
        aria-label={`Remove share for ${title}`} title="Remove share" aria-haspopup="dialog"
        onClick={() => { setError(''); setConfirm(true); }}>
        <DisposalIcon name="scrapped" />
      </button>
    </span>
    {confirm && createPortal(
      <dialog ref={showDialog} className={`${modal.dialog} ${flow.frame} ${styles.dialog}`}
        aria-labelledby={heading} aria-describedby={heading + '-warning'}
        onCancel={event => { event.preventDefault(); close(); }}
        onKeyDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
        <header className={`${modal.header} ${flow.heading}`}>
          <div><h2 id={heading}>Remove this shared {kind}?</h2><p className={asset.assetLinkSubject}>{title}</p></div>
          <ShareModalCloseButton aria-label="Close confirmation" disabled={busy} onClick={close} />
        </header>
        <div className={`${disclosure.review} ${styles.body}`} id={heading + '-warning'}>
          <p>You’ll lose access to <strong>{affected}</strong> through this share.</p>
          <p>The owner keeps {count === 1 ? 'the original asset record' : 'the original asset records'}. To get access back, ask {sender || 'the sender'} to share it again.</p>
        </div>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <footer className={styles.footer}>
          <button ref={keep} type="button" className={account.ghostButton} disabled={busy} onClick={close}>Keep {kind}</button>
          <button type="button" className={`${account.dangerButton} ${styles.remove}`} disabled={busy} onClick={remove}>
            {busy ? 'Removing…' : 'Remove share'}
          </button>
        </footer>
      </dialog>, document.body)}
  </>;
}
