'use client';

import {useId, useState} from 'react';
import styles from './PropertyAreaField.module.css';

type Unit = 'ha' | 'm²';
export default function PropertyAreaField({value, onChange, land, label, className, disabled = false}: {
  value: string; onChange: (next: string) => void; land: boolean; label: string; className: string; disabled?: boolean;
}) {
  const id = useId();
  const [chosen, setChosen] = useState<Unit | null>(null);
  const match = value.match(/^([\d .,]+?)\s*(ha|hectares?|m²|m2|sqm|square metres?|square meters?)$/i);
  const savedUnit: Unit | null = match ? (/^h/i.test(match[2]) ? 'ha' : 'm²') : null;
  const unit = savedUnit ?? chosen ?? (land ? 'ha' : 'm²');
  const amount = match ? match[1].trim() : value;
  const numeric = amount.trim().replace(/\s/g, '').replace(',', '.');
  function choose(next: Unit) {
    setChosen(next);
    if (!numeric || !/^\d+(\.\d*)?$/.test(numeric)) return;
    const scale = savedUnit && next !== savedUnit ? (next === 'ha' ? 0.0001 : 10000) : 1;
    onChange(scale === 1 ? amount + ' ' + next : Number((Number(numeric) * scale).toPrecision(15)) + ' ' + next);
  }
  return <div className={className}>
    <label className={styles.label} htmlFor={id}>{label}</label>
    <div className={styles.measurement}>
      <input id={id} value={amount} disabled={disabled} placeholder="Optional" inputMode="decimal" maxLength={240}
        onChange={e => {const raw = e.target.value; onChange(raw && /^[\d .,]+$/.test(raw) ? raw + ' ' + unit : raw);}} />
      <div className={styles.units} role="group" aria-label="Area unit">
        {(['m²', 'ha'] as const).map(option => <button type="button" key={option}
          disabled={disabled || Boolean(numeric && !/^\d+(\.\d*)?$/.test(numeric))}
          aria-label={option === 'ha' ? 'Hectares' : 'Square metres'} aria-pressed={unit === option}
          onClick={() => choose(option)}>{option}</button>)}
      </div>
    </div>
    <input type="hidden" name="propertySize" value={value} />
  </div>;
}
