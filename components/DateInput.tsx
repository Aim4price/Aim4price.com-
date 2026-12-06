'use client';

import { useContext, useEffect, useId, useRef, useState, type InputHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { PaperworkCardContext } from './asset-register/paperworkCardLayout';
import styles from './DateInput.module.css';

function CalendarIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 11h18" /></svg>;
}

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
function displayDate(value: string) { return value ? value.split('-').reverse().join('/') : ''; }
function parseDate(text: string) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (!match) return '';
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  const parsed = new Date(`${iso}T12:00:00`);
  return !Number.isNaN(parsed.getTime()) && dateKey(parsed) === iso ? iso : '';
}

function CalendarSelect({ label, value, options, onChange }: {
  label: string;
  value: number;
  options: { value: number; label: string }[];
  onChange: (value: number) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const selected = menu.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]');
    selected?.focus();
    selected?.scrollIntoView({ block: 'nearest' });
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  return <div ref={root} className={styles.selectRoot} onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
  }}>
    <button ref={trigger} className={styles.selectTrigger} type="button" aria-label={label} aria-haspopup="listbox" aria-expanded={open} aria-controls={id} onClick={() => setOpen((current) => !current)} onKeyDown={(event) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setOpen(true); }
    }}>
      <span>{options.find((option) => option.value === value)?.label}</span>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
    </button>
    {/* Keep this menu inside the body-portalled modal dialog: a separate body overlay would sit below its top layer. */}
    {open ? <div id={id} ref={menu} role="listbox" data-dropdown-overlay-contained="true" aria-label={label} className={styles.selectMenu} onKeyDown={(event) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setOpen(false); trigger.current?.focus(); return; }
      const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="option"]'));
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      if (index < 0) return;
      const pageSize = Math.max(1, Math.floor(event.currentTarget.clientHeight / buttons[index].offsetHeight));
      let next = index;
      switch (event.key) {
        case 'ArrowDown': next++; break;
        case 'ArrowUp': next--; break;
        case 'PageDown': next += pageSize; break;
        case 'PageUp': next -= pageSize; break;
        case 'Home': next = 0; break;
        case 'End': next = buttons.length - 1; break;
        default: return;
      }
      event.preventDefault();
      event.stopPropagation();
      buttons[Math.max(0, Math.min(next, buttons.length - 1))].focus();
    }}>
      {options.map((option) => <button key={option.value} type="button" role="option" tabIndex={-1} aria-selected={option.value === value} onClick={() => { onChange(option.value); setOpen(false); trigger.current?.focus(); }}>
        <span>{option.label}</span>{option.value === value ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4 10-10" /></svg> : null}
      </button>)}
    </div> : null}
  </div>;
}

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'defaultValue' | 'onChange' | 'min' | 'max'> & {
  value?: string;
  defaultValue?: string;
  calendarHint?: string;
  onValueChange?: (value: string) => void;
  min?: string;
  max?: string;
};

/** Editable DD/MM/YYYY field; all callers and form submissions receive ISO dates. */
export default function DateInput({ value, defaultValue = '', calendarHint, onValueChange, min, max, name, disabled, readOnly, required, className, ...props }: Props) {
  const paperwork = useContext(PaperworkCardContext);
  const [localValue, setLocalValue] = useState(defaultValue);
  const isoValue = value ?? localValue;
  const [text, setText] = useState(() => displayDate(isoValue));
  const emitted = useRef(isoValue);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  useEffect(() => {
    if (isoValue !== emitted.current) { setText(displayDate(isoValue)); emitted.current = isoValue; }
  }, [isoValue]);
  const withinBounds = (date: string) => (!min || date >= min) && (!max || date <= max);
  function validity(raw: string) {
    if (!raw) return '';
    const iso = parseDate(raw);
    if (!iso) return 'Enter a valid date as DD/MM/YYYY.';
    if (min && iso < min) return `Choose ${displayDate(min)} or later.`;
    if (max && iso > max) return `Choose ${displayDate(max)} or earlier.`;
    return '';
  }
  useEffect(() => { input.current?.setCustomValidity(validity(text)); }, [text, min, max]);
  useEffect(() => {
    const form = input.current?.form;
    const reset = () => {
      if (value !== undefined) return;
      setLocalValue(defaultValue); setText(displayDate(defaultValue)); emitted.current = defaultValue;
    };
    form?.addEventListener('reset', reset);
    return () => form?.removeEventListener('reset', reset);
  }, [value, defaultValue]);
  function emit(next: string) {
    emitted.current = next;
    setLocalValue(next);
    onValueChange?.(next);
  }
  function chooseDate(next: string) {
    setText(displayDate(next));
    input.current?.setCustomValidity('');
    emit(next);
    dialog.current?.close();
  }
  function editDate(next: string) {
    setText(next);
    input.current?.setCustomValidity(validity(next));
    emit(validity(next) ? '' : parseDate(next));
  }
  const selected = isoValue ? new Date(`${isoValue}T12:00:00`) : null;
  const initial = selected && !Number.isNaN(selected.getTime()) ? selected : new Date();
  const [month, setMonth] = useState(() => new Date(initial.getFullYear(), initial.getMonth(), 1));
  const [pendingDate, setPendingDate] = useState(isoValue);
  const pendingSelection = pendingDate ? new Date(`${pendingDate}T12:00:00`) : null;
  const grid = useRef<HTMLDivElement>(null);
  const today = dateKey(new Date());
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const offset = (month.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const visibleDays = Math.ceil((offset + daysInMonth) / 7) * 7;
  const [title, setTitle] = useState('Choose a date');
  const headingId = useId();

  function openCalendar() {
    const field = input.current;
    const labelledBy = props['aria-labelledby']?.split(/\s+/).map(id => document.getElementById(id)?.textContent?.trim()).filter(Boolean).join(' ');
    setTitle(labelledBy || props['aria-label']?.trim() || field?.labels?.[0]?.textContent?.trim() || 'Choose a date');
    setPendingDate(withinBounds(isoValue) ? isoValue : '');
    setMonth(new Date(initial.getFullYear(), initial.getMonth(), 1));
    dialog.current?.showModal();
  }
  const years = Array.from({ length: Math.max(2100, year) - Math.min(1900, year) + 1 }, (_, i) => Math.min(1900, year) + i);
  function focusDate(date: Date) {
    if (!withinBounds(dateKey(date))) return;
    setMonth(new Date(date.getFullYear(), date.getMonth(), 1));
    requestAnimationFrame(() => grid.current?.querySelector<HTMLButtonElement>(`[data-date="${dateKey(date)}"]`)?.focus());
  }
  return (
    <>
      <span className={styles.dateField} data-paperwork-date={paperwork || undefined}>
        <input {...props} ref={input} className={`${styles.input} ${className ?? ''}`} aria-label={props['aria-label']} type="text" inputMode="text" placeholder="DD/MM/YYYY" required={required} disabled={disabled} readOnly={readOnly} maxLength={10} value={text} onChange={(event) => editDate(event.target.value)} />
        {name ? <input type="hidden" name={name} value={isoValue} disabled={disabled} /> : null}
        <button type="button" disabled={disabled || readOnly} aria-label="Open calendar" aria-haspopup="dialog" onClick={openCalendar}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M7 3v4m10-4v4M3 11h18m-13 4h2m4 0h2m-8 3h2" /></svg>
        </button>
      </span>
      {mounted ? createPortal(<dialog ref={dialog} className={styles.dateDialog} data-paperwork-date={paperwork || undefined} aria-labelledby={headingId} aria-describedby={calendarHint ? headingId+'-hint' : undefined} onCancel={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); if (event.target === event.currentTarget) dialog.current?.close(); }}>
      <div className={styles.calendar}>
        <header className={styles.dialogHeader}><div className={styles.heading}><span className={styles.headingIcon}><CalendarIcon /></span>{calendarHint ? <div><h3 id={headingId}>{title}</h3><p id={headingId+'-hint'} className={styles.calendarHint}>{calendarHint}</p></div> : <h3 id={headingId}>{title}</h3>}</div><button type="button" aria-label="Close calendar" onClick={() => dialog.current?.close()} data-modal-close="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button></header>
      <div className={styles.navigation}>
        <div className={styles.selectors}>
          <CalendarSelect label="Month" value={monthIndex} options={Array.from({ length: 12 }, (_, i) => ({ value: i, label: new Date(2000, i, 1).toLocaleDateString('en-ZA', { month: 'long' }) }))} onChange={(value) => setMonth(new Date(year, value, 1))} />
          <CalendarSelect label="Year" value={year} options={years.map((item) => ({ value: item, label: String(item) }))} onChange={(value) => setMonth(new Date(value, monthIndex, 1))} />
        </div>
        <div className={styles.navigationActions}>
          <button type="button" className={styles.todayButton} disabled={!withinBounds(today)} onClick={() => { const now = new Date(); setMonth(new Date(now.getFullYear(), now.getMonth(), 1)); setPendingDate(today); }}><CalendarIcon />Today</button>
        <button type="button" aria-label="Previous month" onClick={() => setMonth(new Date(year, monthIndex - 1, 1))}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6" /></svg></button>
        <button type="button" aria-label="Next month" onClick={() => setMonth(new Date(year, monthIndex + 1, 1))}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m10 6 6 6-6 6" /></svg></button>
        </div>
      </div>
      <div className={styles.days} ref={grid}>
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => <span key={day} className={styles.weekday}>{day}</span>)}
        {Array.from({ length: visibleDays }, (_, i) => {
          const date = new Date(year, monthIndex, i - offset + 1, 12);
          const key = dateKey(date);
          if (date.getMonth() !== monthIndex) return <span key={key} className={styles.outsideDay} aria-hidden="true">{date.getDate()}</span>;
          return <button key={key} type="button" disabled={!withinBounds(key)} data-date={key} aria-label={date.toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' })} aria-pressed={pendingDate === key} aria-current={today === key ? 'date' : undefined} onClick={() => setPendingDate(key)} onKeyDown={(event) => {
            const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
            if (delta === undefined) return;
            event.preventDefault();
            focusDate(new Date(year, monthIndex, i - offset + 1 + delta, 12));
          }}><span>{date.getDate()}</span></button>;
        })}
      </div>
      <div className={styles.summary}>
        <div className={styles.selectedDate} aria-live="polite"><strong>{pendingSelection && !Number.isNaN(pendingSelection.getTime()) ? pendingSelection.toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : ''}</strong></div>
        <button type="button" disabled={!pendingDate || !withinBounds(pendingDate)} onClick={() => chooseDate(pendingDate)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m5 12 4 4 10-10" /></svg>Confirm date</button>
      </div>
      </div>
      </dialog>, document.body) : null}
    </>
  );
}
