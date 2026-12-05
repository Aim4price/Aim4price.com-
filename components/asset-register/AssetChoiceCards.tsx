'use client';

import { useContext, useState, type ReactNode } from 'react';
import { createPortal } from '../WebsitePortal';
import LeadActionDialog from '../leads/LeadActionDialog';
import type { ModalSelectOption } from '../AssetModalSelect';
import cards from '../../app/my-invoices/cost-categories.module.css';
import AssetOptionIcon from './AssetOptionIcon';
import { useDialogPageSize } from './useDialogPageSize';
import { PaperworkCardContext, paperworkCardLayout } from './paperworkCardLayout';
import actionStyles from './RegisterActionButton.module.css';
import layout from '../AssetPaperworkFields.module.css';
import field from '../AssetDetailChoiceField.module.css';
import styles from './AssetChoiceCards.module.css';

type Props<T extends string> = {
  label: string;
  value: T | '';
  options: ModalSelectOption<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
  className?: string;
  hideLabel?: boolean;
  compactLabel?: string;
  subtitle?: string;
  labelNote?: string;
  singleLine?: boolean;
  wrapDescriptions?: boolean;
  confirmLabel?: string;
  disabled?: boolean;
};

export default function AssetChoiceCards<T extends string>({ label, value, options, onChange, placeholder, className, hideLabel, compactLabel, subtitle, labelNote, confirmLabel, singleLine, wrapDescriptions, disabled }: Props<T>) {
  const [pending, setPending] = useState<T | ''>(value);
  const [open, setOpen] = useState(false);
  const [confirmedValue, setConfirmedValue] = useState<T | null>(null);
  const answered = Boolean(value && (confirmedValue === value || !['unknown', 'included', 'excluded'].includes(value)));
  const question = label.replace(/\s*\*$/, '');
  const selected = options.find(option => option.value === value);
  const display = selected?.label || placeholder || 'Choose an option';

  return <div className={className || styles.field}>
    {!hideLabel && <span>{label}{labelNote && <small> · {labelNote}</small>}</span>}
    <button type="button" disabled={disabled} className={compactLabel ? field.trigger : `${field.trigger} ${styles.questionTrigger}`} data-answered={answered} aria-label={`${question} — ${display}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => { setPending(value); setOpen(true); }}>
      <span>{compactLabel ?? display}</span>
      {!compactLabel && <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>}
    </button>
    {open && <AssetChoiceDialog singleLine={singleLine} wrapDescriptions={wrapDescriptions} title={question} subtitle={subtitle} value={confirmLabel ? pending : value} options={options}
      onClose={() => setOpen(false)} onBack={() => setOpen(false)}
      confirmAction={confirmLabel && <button type="button" className={styles.confirmButton} disabled={disabled || !options.some(option => option.value === pending)} onClick={() => { setConfirmedValue(pending as T); onChange(pending as T); setOpen(false); }}>{confirmLabel}</button>}
      onSelect={next => { if (confirmLabel) { setPending(next); return; } setConfirmedValue(next); onChange(next); setOpen(false); }} />}
  </div>;
}

export function AssetChoiceDialog<T extends string>({ title, subtitle = '', singleLine, wrapDescriptions, value, selectedValues, options, busy = false, onClose, onBack, onSelect, renderOptionAction, confirmAction, error }: {
  title: string;
  subtitle?: string;
  selectedValues?: readonly string[];
  singleLine?: boolean;
  wrapDescriptions?: boolean;
  value: T | '';
  options: ModalSelectOption<T>[];
  busy?: boolean;
  onClose: () => void;
  onBack: () => void;
  onSelect: (value: T, trigger: HTMLButtonElement) => void;
  confirmAction?: ReactNode;
  error?: string;
  renderOptionAction?: (option: ModalSelectOption<T>) => ReactNode;
}) {
  const paperwork = useContext(PaperworkCardContext);
  const paged = paperwork || Boolean(singleLine);
  const {ref, size} = useDialogPageSize(paged, paperwork ? paperworkCardLayout.rowHeight : 78, subtitle ? 260 : 216, 5,
    paperwork ? paperworkCardLayout.columnWidth : 273, paperwork ? paperworkCardLayout.maxColumns : undefined);
  const [first, setFirst] = useState(() => Math.max(0, options.findIndex(option => option.value === value)));
  const pageSize = paged ? size : Math.max(1, options.length);
  const page = Math.min(Math.floor(first / pageSize), Math.max(0, Math.ceil(options.length / pageSize) - 1));
  const start = page * pageSize;
  const pages = Math.ceil(options.length / pageSize);
  return createPortal(<LeadActionDialog title={title} assetTitle={subtitle} busy={busy} className={`${cards.categoryDialog} ${styles.dialog} ${paged ? styles.financeChoices : ''} ${confirmAction ? styles.confirmChoice : ''}`}
      closeLabel={`Close ${title} choices`} onClose={onClose}
      footer={<><button type="button" className={styles.back} disabled={busy} onClick={onBack}>Back</button>{confirmAction}</>}>
      <div ref={ref} className={`${cards.cards} ${styles.grid}`} role="group" aria-label={title}>
        {options.slice(start, start + pageSize).map((option, index) => {
          const action = renderOptionAction?.(option);
          const selected = selectedValues ? selectedValues.includes(option.value) : value === option.value;
          const card = <button type="button" key={option.value} className={paperwork ? `${cards.card} ${layout.paperworkCard}` : cards.card}
          title={option.label}
          data-category={paperwork ? undefined : ['storage', 'rental', 'insurance', 'service'][(start + index) % 4]}
          data-state={paperwork ? (selected ? 'complete' : 'ready') : undefined} aria-pressed={selected}
          disabled={busy} onClick={event => onSelect(option.value, event.currentTarget)}>
          <span className={cards.icon} aria-hidden="true">{selectedValues ? <span className={styles.check} /> : <AssetOptionIcon value={option.value} />}</span>
          <span className={`${cards.copy} ${styles.copy} ${singleLine && !wrapDescriptions ? styles.singleLine : ''}`}><strong>{option.label}</strong>{option.description && <small title={paperwork ? option.description : undefined} className={paperwork ? actionStyles.caption : undefined}>{option.description}</small>}</span>
          </button>;
          return action ? <div key={option.value} className={styles.actionCard}>{card}{action}</div> : card;
        })}
      </div>
      {paged && pages > 1 && <nav aria-label="Choice pages" className={layout.pager}>
        <button type="button" disabled={page===0} onClick={()=>setFirst(start-pageSize)}>Previous</button>
        <span aria-live="polite">{page+1} / {pages}</span>
        <button type="button" disabled={page+1===pages} onClick={()=>setFirst(start+pageSize)}>Next</button>
      </nav>}
      {error && <p role="alert">{error}</p>}
    </LeadActionDialog>, document.body);
}
