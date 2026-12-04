'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import modalStyles from '../../components/estimate-modal.module.css';
import styles from './ManufacturingYearDialog.module.css';

const FIRST_YEAR = 1950;

type Props = {
  initialYear: string;
  currentYear: number;
  calendarIcon: ReactNode;
  onBack: () => void;
  onContinue: (year: number) => void;
  onUnknown: () => void;
};

export default function ManufacturingYearDialog({ initialYear, currentYear, calendarIcon, onBack, onContinue, onUnknown }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(initialYear);
  const [touched, setTouched] = useState(false);
  const year = Number(draft);
  const valid = /^\d{4}$/.test(draft) && year >= FIRST_YEAR && year <= currentYear;
  const sliderYear = valid ? year : currentYear;
  const progress = (sliderYear - FIRST_YEAR) / (currentYear - FIRST_YEAR) * 100;

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className={`${modalStyles.surface} ${styles.dialog}`}
      data-website-overlay
      aria-labelledby="manufacturing-year-title"
      aria-describedby="manufacturing-year-hint"
      onCancel={event => { event.preventDefault(); onBack(); }}
      onClick={event => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onBack();
      }}
    >
      <header className={styles.header}>
        <h3 id="manufacturing-year-title" data-estimate-modal-title tabIndex={-1} autoFocus>
          {calendarIcon} Manufacturing year
        </h3>
        <button type="button" data-modal-close="true" aria-label="Close manufacturing year" onClick={onBack}>×</button>
      </header>
      <p id="manufacturing-year-hint" className={styles.hint}>Enter the year or use the slider.</p>

      <div className={styles.panel}>
        <div className={styles.stepper}>
          <button type="button" aria-label="Decrease year" disabled={sliderYear <= FIRST_YEAR}
            onClick={() => setDraft(String(sliderYear - 1))}>−</button>
          <label className={styles.field} data-value-input-surface>
            <input type="text" inputMode="numeric" aria-label="Manufacturing year"
              value={draft} placeholder="YYYY" onChange={event => setDraft(event.target.value)}
              onFocus={event => event.target.select()} onBlur={() => setTouched(true)}
              onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}
              aria-invalid={touched && !valid || undefined}
              aria-describedby={touched && !valid ? 'manufacturing-year-error' : undefined}
            />
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <path d="m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15l-1 6Z" />
            </svg>
          </label>
          <button type="button" aria-label="Increase year" disabled={valid && year >= currentYear}
            onClick={() => setDraft(String(Math.min(currentYear, sliderYear + 1)))}>+</button>
        </div>
        {touched && !valid && <p id="manufacturing-year-error" className={styles.error}>Enter a year from {FIRST_YEAR} to {currentYear}.</p>}
        <input type="range" className={styles.range} aria-label="Adjust manufacturing year"
          min={FIRST_YEAR} max={currentYear} step={1} value={sliderYear}
          style={{ '--year-progress': `${progress}%` } as CSSProperties}
          onChange={event => setDraft(event.target.value)}
        />
        <div className={styles.endpoints} aria-hidden="true"><span>{FIRST_YEAR}</span><span>{currentYear}</span></div>
      </div>

      <button type="button" className={styles.unknown} onClick={onUnknown}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
          <circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.6 2.6 0 0 1 5 .8c0 1.9-2.5 2.2-2.5 4"/><circle cx="12" cy="16.8" r=".9" fill="currentColor" stroke="none"/>
        </svg>
        I don’t know the year
      </button>

      <footer className={styles.actions}>
        <button type="button" onClick={onBack}>
          <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20 12H4m6-6-6 6 6 6"/></svg> Back
        </button>
        <button type="button" className={styles.continue} disabled={!valid} onClick={() => onContinue(year)}>
          Continue <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 12h16m-6-6 6 6-6 6"/></svg>
        </button>
      </footer>
    </dialog>
  );
}
