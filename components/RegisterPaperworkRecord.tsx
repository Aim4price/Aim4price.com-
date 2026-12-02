'use client';

import { useEffect, useState } from 'react';
import { bookFields, paperworkFields, visibleQuestion, validateAnswers, type Answers, type PaperworkSection, type PaperworkField } from '../lib/register-paperwork';
import type { RegisterAsset } from '../app/asset-register/asset-register-client';
import AssetChoiceCards from './asset-register/AssetChoiceCards';
import {PaperworkMoneyField, AccountingTreatmentField} from './AccountingPaperworkField';
import InsuranceCoverField from './InsuranceCoverField';
import DateInput from './DateInput';
import GroupedCurrencyInput from './GroupedCurrencyInput';
import styles from '../app/asset-register/page.module.css';
import ui from './AssetPaperworkFields.module.css';

type RecordVersion = { answers: Answers; version: string };

export function usePaperworkRecord(endpoint: string | undefined, section: PaperworkSection) {
  const [record, setRecord] = useState<RecordVersion | null>(null);
  const [edits, setEdits] = useState<Answers>({});
  const [error, setError] = useState('');
  const [accessDenied, setAccessDenied] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!endpoint) return;
    const controller = new AbortController();
    setRecord(null);
    setAccessDenied(false);
    setEdits({});
    setError('');
    async function load(url: string) {
      try {
        const response = await fetch(url, { signal: controller.signal, cache: 'no-store' });
        if (response.status === 403 && !controller.signal.aborted) {
          setAccessDenied(true);
          throw Error('You do not have access to these paperwork details.');
        }
        if (!response.ok) throw Error('Could not load the saved details.');
        const data: RecordVersion = await response.json();
        if (!controller.signal.aborted) setRecord(data);
      } catch (error) {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Could not load the saved details.');
      }
    }
    void load(endpoint);
    return () => controller.abort();
  }, [endpoint, attempt]);

  const answers = { ...record?.answers, ...edits };
  const changes = Object.fromEntries(Object.entries(edits).filter(([key, value]) => value !== (record?.answers[key] ?? '')));

  function change(key: string, value: string) {
    setEdits(previous => ({ ...previous, [key]: value }));
    setError('');
  }

  async function save(overrides: Answers = {}): Promise<RegisterAsset | undefined> {
    if (!endpoint || !record) throw Error('Wait for the saved details to load.');
    Object.assign(changes, overrides);
    const next = {...answers,...overrides};
    for (const field of [...paperworkFields[section].flat(), ...(section==='accounting' ? bookFields : [])]) {
      if (!visibleQuestion(field,next) || section==='finance' && field.key.startsWith('security') && next.pledged!=='Yes') delete changes[field.key];
    }
    if (!Object.keys(changes).length) return;
    if (section === 'accounting' && bookFields.some(({ key }) => key in changes)) {
      for (const field of bookFields) {
        if (visibleQuestion(field,answers)) changes[field.key] = answers[field.key] ?? '';
      }
    }
    setError('');
    const patch = validateAnswers(section, changes);
    const response = await fetch(endpoint, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: record.version, answers: patch }),
    });
    const result = await response.json();
    if (!response.ok) throw Error(result.error || 'Could not save paperwork. Try again.');
    setRecord({ version: result.version, answers: result.answers ?? { ...answers, ...patch } });
    setEdits({});
    return result.item;
  }

  return { loaded: Boolean(record), accessDenied, answers, dirty: Boolean(Object.keys(changes).length), error, setError, change, save, retry: () => setAttempt(n => n + 1) };
}

export function RegisterPaperworkField({ field, value, onChange, coverProfile, accounting, insurance, disabled, pagedChoices = false }: {
  disabled?: boolean;
  insurance?: {answers: Answers; change: (key: string, value: string) => void};
  accounting?: {answers: Answers; change: (key: string, value: string) => void};
  field: PaperworkField; value: string; onChange: (value: string) => void; pagedChoices?: boolean; coverProfile?: string;
}) {
  if (accounting && field.key === 'treatment') return <AccountingTreatmentField {...accounting} />;
  const moneyRecord = accounting || (['scheduledAmount','assetGroupAmount'].includes(field.key) ? insurance : undefined);
  if (moneyRecord && field.type === 'money') return <PaperworkMoneyField field={field} {...moneyRecord} />;
  if (field.key === 'cover') return <InsuranceCoverField label={field.label} value={value} profile={coverProfile} onChange={onChange} />;
  if (field.options) return <AssetChoiceCards disabled={disabled} singleLine={pagedChoices} className={ui.field} label={field.label} value={value}
    options={field.options.map(value => ({ value, label: value }))} confirmLabel="Save choice" onChange={onChange} />;
  if (field.type === 'money') return <label className={`${styles.field} ${ui.field}`}>
    <span>{field.label}</span><GroupedCurrencyInput value={value} maxLength={19} placeholder="Optional" onValueChange={onChange}/>
  </label>;
  const note = field.key === 'financeNote' || field.key === 'note' || field.key === 'renewalNote' || field.key === 'licenseNote' || field.key === 'insuranceNote';
  const shortLabels: Record<string,string> = {
    insuranceRenewalDate:'Renewal date',section:'Schedule item'};
  return <label className={`${styles.field} ${ui.field} ${note ? ui.wide : ''}`}>
    <span>{shortLabels[field.key] || field.label}</span>
    {field.type === 'date' ? <DateInput value={value} onValueChange={onChange} /> : note
      ? <textarea rows={3} value={value} maxLength={2000} placeholder="Optional" onChange={event => onChange(event.target.value)} />
      : <input value={value} inputMode={field.type ? 'decimal' : 'text'} maxLength={2000}
        placeholder="Optional" onChange={event => onChange(field.key === 'licenseRegistrationNumber' ? event.target.value.toUpperCase() : event.target.value)} />}
  </label>;
}
