'use client';

import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import modalStyles from '../../components/estimate-modal.module.css';
import valuationStyles from './page.module.css';
import styles from './ValuationNumberDialog.module.css';

type DialogProps = {
  titleId: string;
  title: string;
  icon: ReactNode;
  hint: ReactNode;
  children: ReactNode;
  onBack: () => void;
  onClose?: () => void;
  onContinue: () => void;
  canContinue: boolean;
  busy?: boolean;
  wide?: boolean;
  backLabel?: string;
  continueLabel?: string;
};

export default function ValuationNumberDialog({
  titleId, title, icon, hint, children, onBack, onClose = onBack,
  onContinue, canContinue, wide = false, busy = false, backLabel = 'Back', continueLabel = 'Continue',
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    if (!window.matchMedia('(pointer: coarse)').matches) {
      dialog.querySelector<HTMLInputElement>('[data-value-input-surface] > input:read-write')?.focus({ preventScroll: true });
    }
    return () => dialog.close();
  }, []);

  return (
    <dialog ref={ref} className={`${modalStyles.surface} ${styles.dialog} ${wide ? styles.wide : ''}`} data-website-overlay
      aria-labelledby={titleId} aria-describedby={`${titleId}-hint`}
      onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
      onClick={event => {
        if (busy || event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
      }}
    >
      <header className={`${modalStyles.iconHeader} ${styles.header}`}>
        {icon}
        <h3 id={titleId} data-estimate-modal-title tabIndex={-1} autoFocus>{title}</h3>
        <p id={`${titleId}-hint`} className={valuationStyles.subheader}>{hint}</p>
        <button type="button" data-modal-close="true" aria-label={`Close ${title.toLowerCase()}`} disabled={busy} onClick={onClose}>×</button>
      </header>
      <form onSubmit={event => {
        event.preventDefault();
        if (canContinue && !busy) onContinue();
      }}>
        {children}
        <footer className={styles.actions}>
          <button type="button" onClick={onBack} disabled={busy}>
            {backLabel}
          </button>
          <button type="submit" className={styles.continue} disabled={!canContinue || busy}>{continueLabel}</button>
        </footer>
      </form>
    </dialog>
  );
}

export function NumberRange({ label, value, min, max, unit = '', minLabel, maxLabel, onChange }: {
  label: string; value: number; min: number; max: number; unit?: string;
  minLabel: string | number; maxLabel: string | number; onChange: (value: number) => void;
}) {
  return <>
    <input type="range" className={styles.range} aria-label={label} min={min} max={max} step={1} value={value}
      aria-valuetext={unit ? `${value} ${unit}` : undefined}
      style={{ '--range-progress': `${(value - min) / Math.max(1, max - min) * 100}%` } as CSSProperties}
      onChange={event => onChange(Number(event.target.value))}
    />
    <div className={styles.endpoints} aria-hidden="true"><span>{minLabel}</span><span>{maxLabel}</span></div>
  </>;
}

export function DialogAlternative({ icon, children, onClick }: {
  icon: 'unknown' | 'meter' | 'reset'; children: ReactNode; onClick: () => void;
}) {
  return <button type="button" className={styles.unknown} onClick={onClick}>
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {icon === 'unknown' && <><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.6 2.6 0 0 1 5 .8c0 1.9-2.5 2.2-2.5 4"/><circle cx="12" cy="16.8" r=".9" fill="currentColor" stroke="none"/></>}
      {icon === 'meter' && <><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></>}
      {icon === 'reset' && <><path d="M3 4v5h5"/><path d="M3.5 9a9 9 0 1 1-.2 5"/></>}
    </svg>
    {children}
  </button>;
}
