'use client';

import { useEffect, type ReactNode } from 'react';
import { createPortal } from './WebsitePortal';
import { useLeadDialog } from './leads/useLeadDialog';
import AssetDetailIcon from './asset-register/AssetDetailIcon';
import cards from './asset-register/AssetCardDetails.module.css';
import chrome from './AccountDialog.module.css';
import styles from './DiscoveryDetails.module.css';

type Props = {
  id: string;
  title: string;
  subtitle: string;
  summary?: ReactNode;
  onClose: () => void;
  children: ReactNode;
};

function DetailsPanel({ id, title, subtitle, summary, onClose, children }: Props) {
  const panel = useLeadDialog(onClose);

  useEffect(() => {
    const trigger = Array.from(document.querySelectorAll<HTMLButtonElement>('button[aria-controls]'))
      .find(button => button.getAttribute('aria-controls') === id);
    const background: HTMLElement[] = [];
    // Isolate the page while leaving the portal host available to the photo viewer.
    let layer = panel.current?.parentElement;
    while (layer && layer !== document.body) {
      for (const sibling of Array.from(layer.parentElement?.children ?? [])) {
        if (sibling instanceof HTMLElement && sibling !== layer && !sibling.inert &&
            !sibling.matches('script, style, link')) {
          sibling.inert = true;
          background.push(sibling);
        }
      }
      layer = layer.parentElement;
    }
    return () => {
      background.forEach(element => { element.inert = false; });
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [id, panel]);

  return (
    <div className={styles.overlay} data-website-overlay data-page-scroll-lock
      onClick={event => {
        event.stopPropagation();
        if (event.target === event.currentTarget) onClose();
      }}>
      <section ref={panel} id={id} className={`${styles.panel} ${summary ? styles.widePanel : ''} ${chrome.surface} ${chrome.flush}`}
        role="dialog" aria-modal="true" aria-labelledby={`${id}-title`}>
        <header className={chrome.header}>
          <div className={summary ? styles.assetSummary : undefined}>
            <div>
              <h2 id={`${id}-title`}>{title}</h2>
              {subtitle && <p>{subtitle}</p>}
            </div>
            {summary}
          </div>
          <button type="button" className={chrome.close} onClick={onClose}
            aria-label="Close asset details" data-modal-close="true">×</button>
        </header>
        <div className={`${styles.scroll} ${chrome.body}`}>{children}</div>
      </section>
    </div>
  );
}

export default function DiscoveryAppDetails(props: Props) {
  return createPortal(<DetailsPanel {...props} />, document.body);
}

export function DiscoveryFacts({ facts, inline = false }: { facts: Array<[string, string]>; inline?: boolean }) {
  const visible = facts.filter(([, value]) => value);
  if (!visible.length) return null;
  return <dl className={inline ? styles.inlineFacts : styles.facts}>
    {visible.map(([label, value]) => (
      <div key={label}>
        <dt className={inline ? undefined : cards.detailLabel}>
          {!inline && <AssetDetailIcon kind={label.toLowerCase()} />}{label}
        </dt>
        <dd>{value}</dd>
      </div>
    ))}
  </dl>;
}

export function PhotoNotice() {
  return <div className={styles.mediaNote}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="3"/><path d="m3 17 5-5 4 4 4-6 5 7"/><circle cx="8" cy="8" r="1.5"/>
    </svg>
    <strong>No photos available</strong>
  </div>;
}
