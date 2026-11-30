'use client';

import { useState } from 'react';
import { contextFields, type ContextField } from '../../lib/asset-context';
import { createPortal } from '../WebsitePortal';
import LeadActionDialog from '../leads/LeadActionDialog';
import AssetChoiceCards from './AssetChoiceCards';
import styles from './AssetContextFields.module.css';
export { readContextAnswers } from '../../lib/asset-context';

export default function AssetContextFields({ kind, subtype, answers, onChange, className }: {
  kind: string;
  subtype: string;
  answers: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
  className: string;
}) {
  const [open, setOpen] = useState(false);
  const { questions, details } = contextFields(kind, subtype);
  const title = kind === 'property' ? 'Property & valuation details' : 'Additional asset details';

  function control({ key, label, options }: ContextField) {
    const value = answers[key] || '';
    const change = (answer: string) => onChange({ ...answers, [key]: answer });
    if (options) return <AssetChoiceCards key={key} label={label} value={value} onChange={change}
      className={className} placeholder="Choose if known"
      options={[...options.map(option => ({ value: option, label: option })), ...(value ? [{ value: '', label: 'Clear answer' }] : [])]} />;

    const date = key === 'valueDate' || key === 'purchaseDate';
    const decimal = ['quantity', 'unitValue', 'marketValue', 'solarCapacityKwp'].includes(key);
    return <label key={key} className={styles.field}><span>{label}</span>
      <input value={value} maxLength={250} type={date && (!value || /^\d{4}-\d{2}-\d{2}$/.test(value)) ? 'date' : 'text'}
        inputMode={decimal ? 'decimal' : undefined} onChange={event => change(event.target.value)} />
    </label>;
  }

  return <>{questions.map(control)}
    {details.length > 0 && <button type="button" className={styles.more} aria-haspopup="dialog"
      aria-expanded={open} onClick={() => setOpen(true)}>{title}<span aria-hidden="true">›</span></button>}
    {open && createPortal(<LeadActionDialog title={title} assetTitle="" closeLabel="Close additional details"
      className={styles.dialog} onClose={() => setOpen(false)}
      footer={<button type="button" className={styles.done} onClick={() => setOpen(false)}>Done</button>}>
      <div className={styles.grid}>{details.map(control)}</div>
    </LeadActionDialog>, document.body)}
  </>;
}
