'use client';

import { useState } from 'react';
import { defaultYearEnd, financialPeriod } from '../../lib/register-financial-period';
import styles from './AccountantYearEnd.module.css';

export type ReportRegister = { id: string; businessName: string; financialYearEnd?: string };
export type SaveYearEnd = (registerId: string, financialYearEnd: string) => Promise<void>;

const monthName = new Intl.DateTimeFormat('en-ZA', { month: 'long', timeZone: 'UTC' });
const closingDate = new Intl.DateTimeFormat('en-ZA', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const months = Array.from({ length: 12 }, (_, i) => monthName.format(Date.UTC(2000, i, 1)));
const daysInMonth = (month: string) => new Date(Date.UTC(2000, Number(month), 0)).getUTCDate();
const pad = (day: number) => String(day).padStart(2, '0');

export default function AccountantYearEnd({ registers, date, onSave, onEditingChange, disabled }: {
  registers: ReportRegister[];
  date: string;
  onSave: SaveYearEnd;
  onEditingChange: (editing: boolean) => void;
  disabled?: boolean;
}) {
  const [registerId, setRegisterId] = useState('');
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const register = registers.find(item => item.id === registerId) ?? registers[0];
  if (!register) return null;

  const saved = register.financialYearEnd ?? defaultYearEnd;
  const [month, day] = (draft ?? saved).split('-');
  const period = financialPeriod(date || new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Johannesburg' }), saved);
  function edit(value: string | null) {
    setError('');
    setDraft(value);
    onEditingChange(value !== null);
  }

  async function save() {
    if (!draft || saving) return;
    setSaving(true);
    setError('');
    try {
      if (draft !== saved) await onSave(register.id, draft);
      edit(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the year-end.');
    } finally {
      setSaving(false);
    }
  }

  return <fieldset className={styles.setting} disabled={disabled || saving} aria-label="Financial year-end">
    {registers.length > 1 && <label className={styles.field}>Register
      <select value={register.id} disabled={draft !== null} onChange={e => setRegisterId(e.target.value)}>
        {registers.map(item => <option key={item.id} value={item.id}>{item.businessName}</option>)}
      </select>
    </label>}
    <div className={styles.row}>
      <span>Financial year-end <span aria-hidden="true">·</span> <strong>{closingDate.format(new Date(period.end+'T00:00:00Z'))}</strong></span>
      {draft === null && <button type="button" className={styles.change} onClick={() => edit(saved)}>Change</button>}
    </div>
    {draft !== null && <>
      <div className={styles.fields}>
        <label className={styles.field}>Month
          <select autoFocus value={month} onChange={e => {
            const next = e.target.value;
            setDraft(next+'-'+(day === 'end' ? 'end' : pad(Math.min(Number(day), daysInMonth(next)))));
          }}>
            {months.map((name, i) => <option key={name} value={pad(i+1)}>{name}</option>)}
          </select>
        </label>
        <label className={styles.custom}><input type="checkbox" checked={day !== 'end'} onChange={e => setDraft(month+'-'+(e.target.checked ? pad(daysInMonth(month)) : 'end'))}/>Use a custom day</label>
        {day !== 'end' && <label className={styles.field}>Closing day
          <select value={day} onChange={e => setDraft(month+'-'+e.target.value)}>
            {Array.from({ length: daysInMonth(month) }, (_, i) => <option key={i} value={pad(i+1)}>{i+1}</option>)}
          </select>
        </label>}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className={styles.actions}>
        <button type="button" className={styles.change} onClick={() => edit(null)}>Cancel</button>
        <button type="button" className={styles.save} onClick={save}>{saving ? 'Saving…' : 'Save year-end'}</button>
      </div>
    </>}
  </fieldset>;
}
