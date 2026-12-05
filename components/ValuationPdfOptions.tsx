'use client';

import { useEffect, useRef, useState } from 'react';
import AssetDetailIcon from './asset-register/AssetDetailIcon';
import modal from './estimate-modal.module.css';
import styles from './valuation-pdf-options.module.css';

const preferenceKey = 'aim4price:pdf:include-market-value';

type PdfOptionsProps = {
  idealValue: string;
  replacementValue: string;
  marketValue: string | null;
  stale: boolean;
  includeBreakdown: boolean | null;
  breakdownBusy: boolean;
  busy: boolean;
  error: string;
  onBreakdownChange: (included: boolean) => void;
  onClose: () => void;
  onCalculate: () => void;
  onDownload: (includeMarketValue: boolean) => void;
};

function ReportIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2ZM14 2v6h5M8 13h7M8 17h7" />
    </svg>
  );
}

function ReportSwitch({ label, checked, disabled, onChange }: {
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (included: boolean) => void;
}) {
  return (
    <button type="button" role="switch" aria-label={label} aria-checked={checked} disabled={disabled}
      className={styles.switchButton} onClick={() => onChange(!checked)}>
      <span className={styles.switchTrack} aria-hidden="true" />
    </button>
  );
}

export default function ValuationPdfOptions({
  idealValue, replacementValue, marketValue, stale, includeBreakdown, breakdownBusy, busy, error,
  onBreakdownChange, onClose, onCalculate, onDownload,
}: PdfOptionsProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [includeMarket, setIncludeMarket] = useState(() => {
    try { return localStorage.getItem(preferenceKey) !== 'false'; } catch { return true; }
  });

  function changeMarketPreference(included: boolean) {
    setIncludeMarket(included);
    try { localStorage.setItem(preferenceKey, String(included)); } catch { /* Keep the choice in memory. */ }
  }

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.showModal();
    return () => { if (previous?.isConnected) previous.focus(); };
  }, []);

  return (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="pdf-options-title" aria-describedby="pdf-options-description"
      onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
      <div className={`${modal.surface} ${styles.panel}`}>
        <header className={`${modal.iconHeader} ${styles.header}`}>
          <span className={styles.headerIcon}><ReportIcon /></span>
          <h2 id="pdf-options-title" data-estimate-modal-title>Download PDF</h2>
          <p id="pdf-options-description" data-valuation-subheader>Choose what to include in your valuation report.</p>
          <button type="button" className={modal.close} data-modal-close="true" aria-label="Close PDF options" disabled={busy} onClick={onClose}>×</button>
        </header>

        <section className={styles.summary} aria-labelledby="pdf-included">
          <div className={styles.summaryHeading}>
            <strong id="pdf-included">Included in every report</strong>
            <span>VAT excluded</span>
          </div>
          <dl className={styles.values}>
            <div><dt>atASSET Ideal Value</dt><dd>{idealValue}</dd></div>
            <div><dt>Replacement price</dt><dd>{replacementValue}</dd></div>
          </dl>
        </section>

        <div className={styles.options}>
          {includeBreakdown !== null && (
            <div className={styles.optionRow}>
              <span className={styles.rowIcon}><ReportIcon /></span>
              <div className={styles.optionCopy}>
                <strong>Valuation breakdown</strong>
                <span>Show how your Ideal Value was calculated.</span>
              </div>
              <ReportSwitch label="Include valuation breakdown" checked={includeBreakdown} disabled={busy || breakdownBusy} onChange={onBreakdownChange} />
            </div>
          )}
          <section className={styles.optionRow} aria-label="Market value report option">
            <span className={styles.rowIcon}><AssetDetailIcon kind="usage" /></span>
            <div className={styles.optionCopy}>
              <strong>Realistic Market Value</strong>
              <span>{marketValue ? `${marketValue} · VAT excluded` : stale ? 'Update the assessment to include it.' : 'Optional · Not calculated yet'}</span>
            </div>
            {marketValue
              ? <ReportSwitch label="Include Realistic Market Value" checked={includeMarket} disabled={busy} onChange={changeMarketPreference} />
              : <button type="button" className={styles.rowButton} aria-label={stale ? 'Update market value' : 'Calculate market value'} disabled={busy} onClick={onCalculate}>{stale ? 'Update' : 'Calculate'}</button>}
          </section>
          <div data-report-photo-slot />
        </div>

        {error && <p role="alert" className={styles.error}>{error}</p>}
        <footer data-valuation-footer className={`${modal.actions} ${styles.actions}`}>
          <button type="button" disabled={busy} onClick={onClose}>Back</button>
          <button type="button" disabled={busy} onClick={() => onDownload(Boolean(marketValue) && includeMarket)}>{busy ? 'Preparing PDF…' : 'Download PDF'}</button>
        </footer>
      </div>
    </dialog>
  );
}
