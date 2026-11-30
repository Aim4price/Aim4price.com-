'use client';

import { AssetChoiceDialog } from './asset-register/AssetChoiceCards';
import { useId, useState } from 'react';
import type { ModalSelectOption } from './AssetModalSelect';
import fieldStyles from '../app/asset-register/page.module.css';
import styles from './AssetDetailChoiceField.module.css';

const conditionDescriptions: Record<string, string> = {
  excellent: 'Minimal wear',
  good: 'Light wear',
  fair: 'Visible wear',
  used: 'Previously used',
  serious: 'Inspect or repair',
  '': 'Condition unrecorded',
};

export default function AssetDetailChoiceField<T extends string>({
  disabled = false, label, value, options, onChange, className = '', assetDetailEditTarget, onRequestOpen,
}: {
  disabled?: boolean;
  label: string;
  value: T | '';
  options: Array<ModalSelectOption<T>>;
  onChange: (value: T) => void;
  className?: string;
  assetDetailEditTarget?: string;
  onRequestOpen?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const labelId = useId();
  const selected = options.find(option => option.value === value);
  const isCondition = assetDetailEditTarget === 'condition';
  const displayOptions = isCondition ? [...options.filter(option => option.value !== ''), ...options.filter(option => option.value === '')] : options;
  return <div className={`${fieldStyles.field} ${styles.field} ${className}`} data-asset-detail-edit-target={assetDetailEditTarget} data-access-restricted={disabled ? "true" : undefined}>
    <span id={labelId}>{label}</span>
    <button type="button" disabled={disabled} data-answered={Boolean(value)} className={styles.trigger} aria-labelledby={labelId}
      aria-haspopup="dialog" aria-expanded={open} onClick={() => onRequestOpen ? onRequestOpen() : setOpen(true)}>
      <span>{selected?.label || `Choose ${label.toLowerCase()}`}</span>
      {isCondition && (
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6z M8 12l3 3 5-6" /></svg>
      )}
    </button>
    {open && <AssetChoiceDialog title={`Choose ${label.toLowerCase()}`} value={value}
      options={displayOptions.map(option => ({
        ...option, label: isCondition && !option.value && option.label === 'Select condition' ? 'Not specified' : option.label,
        description: option.description || (isCondition && options.some(item => item.value === 'excellent') && conditionDescriptions[option.value]) || undefined,
      }))}
      onClose={() => setOpen(false)} onBack={() => setOpen(false)}
      onSelect={next => { onChange(next); setOpen(false); }} />}
  </div>;
}
