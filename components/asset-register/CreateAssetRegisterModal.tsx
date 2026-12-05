'use client';
import { useEffect, useId, useRef, type FormEvent } from 'react';
import ValueInclusionControl from './ValueInclusionControl';
import SettingsDetailIcon from '../SettingsDetailIcon';
import styles from '../../app/asset-registers/page.module.css';

export type RegisterDetailsDraft = { businessName: string; email: string; phone: string; addressLine1: string; includeInCombinedTotals?: boolean };
export default function CreateAssetRegisterModal({ draft, onChange, onSubmit, onClose, busy, error, valuationFlow = false }: {
  draft: RegisterDetailsDraft; onChange: (draft: RegisterDetailsDraft) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void; onClose: () => void; busy: boolean; error?: string; valuationFlow?: boolean;
}) {
 const titleId = useId(), form = useRef<HTMLFormElement>(null);
 useEffect(() => {
  const previous = document.activeElement as HTMLElement | null;
  form.current?.querySelector('input')?.focus();
  return () => { if (previous?.isConnected) previous.focus(); };
 }, []);
 return (<div
          className={styles.modalOverlay} data-website-overlay data-valuation-picker={valuationFlow || undefined}
          onKeyDown={event => {
 if (event.key === "Escape") { event.stopPropagation(); if (!busy) onClose(); }
 if (event.key !== "Tab") return;
 const nodes = Array.from(form.current?.querySelectorAll<HTMLElement>("button:not(:disabled),input:not(:disabled),textarea:not(:disabled)") || []);
 const first = nodes[0], last = nodes[nodes.length - 1];
 if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
 else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
 }} role="dialog"
          aria-modal="true"
          aria-busy={busy}
          aria-labelledby={titleId}
        >
          <form ref={form}
            className={`${styles.modalCard} ${styles.accountRegisterModal} ${styles.createModalCard}`}
            onSubmit={onSubmit}
          >
            <div className={styles.modalHeader}>
              <div>
                <h2 id={titleId}>Create asset register</h2>
                <p className={styles.modalIntro}>
                  Only the business name is required. You can update these details later.
                </p>
              </div>
              <button
                type="button"
                className={styles.closeButton}
                onClick={onClose}
                disabled={busy}
                aria-label="Close add asset register modal"
                data-modal-close="true"
              >
                ×
              </button>
            </div>

            <div className={`${styles.modalBody} ${styles.createRegisterBody}`}>
            <div className={styles.formGrid}>
              <label className={styles.field}>
                <span>Business name</span>
                <span className={styles.registerInputWithIcon}>
                  <SettingsDetailIcon name="business" />
                  <input
                    value={draft.businessName}
                    onChange={(event) =>
                      onChange({ ...draft, businessName: event.target.value })
                    }
                    placeholder="Example: Bashan Boerdery Pty Ltd"
                    required
                  />
                </span>
              </label>

              <label className={styles.field}>
                <span>Email</span>
                <span className={styles.registerInputWithIcon}>
                  <SettingsDetailIcon name="email" />
                  <input
                    type="email"
                    value={draft.email}
                    onChange={(event) =>
                      onChange({ ...draft, email: event.target.value })
                    }
                    placeholder="accounts@example.co.za"
                  />
                </span>
              </label>

              <label className={styles.field}>
                <span>Phone</span>
                <span className={styles.registerInputWithIcon}>
                  <SettingsDetailIcon name="phone" />
                  <input
                    type="tel"
                    value={draft.phone}
                    onChange={(event) =>
                      onChange({ ...draft, phone: event.target.value })
                    }
                    placeholder="082 000 0000"
                  />
                </span>
              </label>

              <label className={styles.field}>
                <span>Address</span>
                <span className={styles.registerInputWithIcon}>
                  <SettingsDetailIcon name="location" />
                  <input
                    type="text"
                    value={draft.addressLine1}
                    onChange={(event) =>
                      onChange({ ...draft, addressLine1: event.target.value })
                    }
                    placeholder="Site, town or province"
                  />
                </span>
              </label>
            </div>

            <ValueInclusionControl combined checked={draft.includeInCombinedTotals !== false} onChange={checked => onChange({ ...draft, includeInCombinedTotals: checked })} disabled={busy} />
            {error ? <p role="alert">{error}</p> : null}
            </div>
            <div data-valuation-footer={valuationFlow || undefined} className={styles.modalFooter}>
              <button
                type="button"
                className={styles.modalCancelButton}
                onClick={onClose}
                disabled={busy}
              >
                {valuationFlow ? 'Back' : 'Cancel'}
              </button>
              <button
                type="submit"
                className={styles.modalPrimaryButton}
                disabled={busy}
              >
                {busy ? "Creating..." : "Create register"}
              </button>
            </div>
          </form>
        </div>);
}
