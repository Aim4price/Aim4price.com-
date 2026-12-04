'use client';

import { useState, type ReactNode } from 'react';
import ValuationNumberDialog, { DialogAlternative, EditPencil, NumberRange } from './ValuationNumberDialog';
import styles from './ValuationNumberDialog.module.css';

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
  const [draft, setDraft] = useState(initialYear);
  const [touched, setTouched] = useState(false);
  const year = Number(draft);
  const valid = /^\d{4}$/.test(draft) && year >= FIRST_YEAR && year <= currentYear;
  const sliderYear = valid ? year : currentYear;
  return (
    <ValuationNumberDialog titleId="manufacturing-year-title" title="Manufacturing year" icon={calendarIcon}
      hint="Enter the year or use the slider." onBack={onBack} onContinue={() => onContinue(year)} canContinue={valid}>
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
            <EditPencil />
          </label>
          <button type="button" aria-label="Increase year" disabled={valid && year >= currentYear}
            onClick={() => setDraft(String(Math.min(currentYear, sliderYear + 1)))}>+</button>
        </div>
        {touched && !valid && <p id="manufacturing-year-error" className={styles.error}>Enter a year from {FIRST_YEAR} to {currentYear}.</p>}
        <NumberRange label="Adjust manufacturing year" value={sliderYear} min={FIRST_YEAR} max={currentYear}
          minLabel={FIRST_YEAR} maxLabel={currentYear} onChange={value => setDraft(String(value))} />
      </div>
      <DialogAlternative icon="unknown" onClick={onUnknown}>I don’t know the year</DialogAlternative>
    </ValuationNumberDialog>
  );
}
