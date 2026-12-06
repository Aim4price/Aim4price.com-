'use client';

import { useEffect, useState } from 'react';
import {insuranceGroupScope} from '../lib/insurance-group-scope';
import { depreciationMethods, bookFields, paperworkFields, visibleQuestion, validateAnswers, validateDeregistrationDates, type Answers, type PaperworkSection, type PaperworkField } from '../lib/register-paperwork';
import type { RegisterAsset } from '../app/asset-register/asset-register-client';
import AssetVatPicker from './asset-register/AssetVatPicker';
import AssetNetAmountField from './asset-register/AssetNetAmountField';
import AssetChoiceCards from './asset-register/AssetChoiceCards';
import {PaperworkMoneyField, AccountingTreatmentField, accountingHints, accountingChoiceCaption} from './AccountingPaperworkField';
import InsuranceCoverTermsField, {AgriculturalMotorBasis,type CoverTermSaveControls} from './InsuranceCoverTermsField';
import InsuranceCoverField from './InsuranceCoverField';
import InsuranceLocationField from './InsuranceLocationField';
import DateInput from './DateInput';
import {firstApplicationCopy, licenceDateHints} from './licence-paperwork-overview';
import {agriculturalMotor} from '../lib/asset-insurance-cover';
import {agriculturalMotorLevelCopy,listingCopy} from './insurance-paperwork-copy';
import { financeChoiceCopy, financeDateHints } from './finance-paperwork-copy';
import GroupedCurrencyInput from './GroupedCurrencyInput';
import styles from '../app/asset-register/page.module.css';
import ui from './AssetPaperworkFields.module.css';

const termCopy: Record<string,[string,string]> = {
  life:['e.g. 8','How many years does the asset schedule allow for this asset?'],
  depreciationRate:['e.g. 20','Use the annual percentage on the asset schedule.'],
  estimatedUnits:['e.g. 10000','Enter the total usage expected over the asset’s useful life.'],
  unitName:['e.g. hours','Use the same unit as the asset schedule.'],
};

type RecordVersion = { answers: Answers; version: string; allowedFields?:string[] };

export function usePaperworkRecord(endpoint: string | undefined, section: PaperworkSection, sharedFinance=false, ownerNotes=false) {
  const [record, setRecord] = useState<RecordVersion | null>(null);
  const [edits, setEdits] = useState<Answers>({});
  const [error, setError] = useState('');
  const [conflicts,setConflicts]=useState<string[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [saveSiteToAsset,setSaveSiteToAsset] = useState(false);

  useEffect(() => {
    if (!endpoint) return;
    const controller = new AbortController();
    setRecord(null);
    setSaveSiteToAsset(false);
    setConflicts([]);
    setEdits({});
    setError('');
    async function load(url: string) {
      try {
        const response = await fetch(url, { signal: controller.signal, cache: 'no-store' });
        if (response.status === 403 && !controller.signal.aborted) {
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

  async function save(overrides: Answers = {}, includeField?: (key: string) => boolean): Promise<RegisterAsset | undefined> {
    if (!endpoint || !record) throw Error('Wait for the saved details to load.');
    if (conflicts.length) throw Error('Review the conflicting edits before saving.');

    const updates = Object.fromEntries(Object.entries({ ...changes, ...overrides })
      .filter(([key]) => !includeField || includeField(key)));
    const next = { ...record.answers, ...updates };
    for (const field of [...paperworkFields[section].flat(), ...(section==='accounting' ? bookFields : [])]) {
      if (!visibleQuestion(field,next,ownerNotes) || section==='finance' && field.key.startsWith('security') && next.pledged!=='Yes') delete updates[field.key];
    }
    const updateAssetSite = saveSiteToAsset && (!includeField || includeField('usualLocation')) && section==='insurance' && next.insuranceStatus==='Insured' && Boolean(edits.usualLocation);
    if (updateAssetSite) updates.usualLocation=edits.usualLocation;
    function clearSubmittedEdits() {
      setEdits(current => Object.fromEntries(Object.entries(current).filter(([key,value]) =>
        (includeField && !includeField(key)) || (edits[key] !== value && overrides[key] !== value))));
    }
    if (!Object.keys(updates).length) {
      clearSubmittedEdits();
      return;
    }
    if (section === 'accounting' && bookFields.some(({ key }) => key in updates)) {
      for (const field of bookFields) {
        if ((!record.allowedFields || record.allowedFields.includes(field.key)) && visibleQuestion(field,next)) updates[field.key] = next[field.key] ?? '';
      }
    }
    setError('');
    const patch = validateAnswers(section, updates);
    if (section === 'license') validateDeregistrationDates(next, patch);
    const response = await fetch(endpoint, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: record.version, answers: patch,
        expected:sharedFinance ? Object.fromEntries(Object.keys(patch).map(key=>[key,record.answers[key] ?? ''])) : undefined,
        expectedGroupLimit:section==='insurance' && Object.hasOwn(patch,'groupLimit') ?
          (JSON.stringify(insuranceGroupScope('',record.answers))===JSON.stringify(insuranceGroupScope('',next)) ? record.answers.groupLimit || '' : '') : undefined,
        expectedAssetSite:updateAssetSite ? record.answers.assetSite || '' : undefined }),
    });
    const result = await response.json();
    if (response.status===409) {
      const refreshed=await fetch(endpoint,{cache:'no-store'});
      if (!refreshed.ok) throw Error(result.error);
      const fresh:RecordVersion=await refreshed.json();
      const conflicting=Object.keys(updates).filter(key=>(fresh.answers[key] || '')!==(record.answers[key] || '') && fresh.answers[key]!==updates[key]);
      if(updateAssetSite && fresh.answers.assetSite!==record.answers.assetSite) setSaveSiteToAsset(false);
      setRecord(fresh);
      setEdits(previous=>({...previous,...overrides}));
      setConflicts(conflicting);
      throw Error(conflicting.length ? 'Another person changed the same information.' : 'Latest details loaded. Your edits are ready to save.');
    }
    if (!response.ok) throw Error(result.error || 'Could not save paperwork. Try again.');
    if (!includeField || includeField('usualLocation')) setSaveSiteToAsset(false);
    setRecord({ allowedFields:result.allowedFields ?? record.allowedFields, version: result.version, answers: result.answers ?? { ...record.answers, ...patch } });
    clearSubmittedEdits();
    return result.item;
  }

  const dirtyKeys = Object.keys(changes);
  function changeSite(site:string,alsoSave:boolean) {
    change('usualLocation',site);
    setSaveSiteToAsset(alsoSave && site !== (record?.answers.assetSite || ''));
  }
  function discardChange(key:string) {
    setEdits(previous=>Object.fromEntries(Object.entries(previous).filter(([name])=>name!==key)));
    setConflicts(previous=>previous.filter(name=>name!==key));
    setError('');
  }
  function resolveConflicts(useSaved:boolean) {
    if (useSaved) setEdits(previous=>Object.fromEntries(Object.entries(previous).filter(([key])=>!conflicts.includes(key))));
    setConflicts([]);
    setError('');
  }
  return { discardChange, hasRevision:Boolean(record?.version), allowedFields:record?.allowedFields,conflicts,resolveConflicts,saved:record?.answers || {}, loaded: Boolean(record), answers, changeSite, dirtyKeys, dirty: dirtyKeys.length > 0 || saveSiteToAsset, error, setError, change, save, retry: () => setAttempt(n => n + 1) };
}

export function RegisterPaperworkField({ field, value, onChange, coverProfile, accounting, finance, insurance, disabled, pagedChoices = false }: {
  disabled?: boolean;
  finance?: boolean;
  insurance?: {answers: Answers; initialCover?:string; coverTermSave?:CoverTermSaveControls; change: (key: string, value: string) => void; changeSite?:(site:string,alsoSave:boolean)=>void};
  accounting?: {answers: Answers; change: (key: string, value: string) => void};
  field: PaperworkField; value: string; onChange: (value: string) => void; pagedChoices?: boolean; coverProfile?: string;
}) {
  if (insurance && field.key==='usualLocation') return <InsuranceLocationField value={value} context={insurance.answers} allowAssetUpdate={Boolean(insurance.changeSite)} onChange={insurance.changeSite || onChange}/>;
  if (accounting && field.key === 'treatment') return <AccountingTreatmentField {...accounting} />;
  const moneyRecord = accounting || (['scheduledAmount','assetGroupAmount'].includes(field.key) ? insurance : undefined);
  if (moneyRecord && field.type === 'money') return <PaperworkMoneyField field={field} {...moneyRecord} />;
  if (accounting && field.key === 'start') return <div className={ui.field}>
    <span>{field.label}</span>
    <DateInput calendarHint={accountingHints.start} aria-label={field.label} value={value} onValueChange={onChange}/>
    {accounting.answers.available && accounting.answers.available !== value && <div>
      <button type="button" className={ui.textAction} onClick={()=>onChange(accounting.answers.available)}>Use ready-for-use date</button>
    </div>}
  </div>;
  if (field.key==='coverTerms' && insurance) return <InsuranceCoverTermsField covers={(insurance.answers.cover || '').split('\n').filter(name=>!(JSON.parse(insurance.answers.ownerManagedCovers || '[]') as string[]).includes(name)).join('\n')} value={value} onChange={onChange} allowGroup={Boolean(insurance.changeSite)} motorLevel={insurance.answers.agriculturalMotorLevel} initialCover={insurance.initialCover} coverTermSave={insurance.coverTermSave}/>;
  if (field.key === 'agriculturalMotorLevel' && insurance) {
    const ownerManaged = (JSON.parse(insurance.answers.ownerManagedCovers || '[]') as string[]).includes(agriculturalMotor);
    return <>
      <AssetChoiceCards label={field.label} className={ui.field} value={value} onChange={onChange}
        singleLine wrapDescriptions subtitle={agriculturalMotorLevelCopy.subtitle} placeholder="Choose the cover level"
        options={field.options!.map(value=>({value,label:value,description:agriculturalMotorLevelCopy.captions[value]}))}/>
      {!ownerManaged && value && value!=='To confirm' && value!=='Third party only' && <AgriculturalMotorBasis coverTermSave={insurance.coverTermSave} motorLevel={value} value={insurance.answers.coverTerms || ''} allowGroup={Boolean(insurance.changeSite)}
        onChange={terms=>insurance.change('coverTerms',terms)}/>}
    </>;
  }
  if (field.key === 'cover') return <InsuranceCoverField label={coverProfile==='tractor' ? 'Policy sections and covers' : field.label} value={value} profile={coverProfile} onChange={onChange} />;
  if (field.basisFor || field.key==='vatBasis') return <div className={ui.field}><span>{field.label}</span>
    <AssetVatPicker label={field.label} value={value} disabled={disabled} onChange={onChange}/></div>;
  if (field.key==='method') return <AssetChoiceCards subtitle={accountingHints.method} singleLine wrapDescriptions className={ui.field} label={field.label} value={value}
    options={[...depreciationMethods,...(value && !depreciationMethods.includes(value) ? [value] : [])].map(name=>({value:name,label:name,description:accountingChoiceCaption('method',name)}))}
    confirmLabel="Save method" onChange={onChange}/>;
  const choiceCopy = finance ? financeChoiceCopy[field.key] : insurance && field.key==='listing' ? listingCopy : field.key==='firstApplication' ? firstApplicationCopy : undefined;
  if (field.options) return <AssetChoiceCards disabled={disabled} singleLine={pagedChoices} subtitle={accounting ? accountingHints[field.key] : choiceCopy?.subtitle} wrapDescriptions={Boolean(accounting || choiceCopy)} className={ui.field} label={field.label} value={value}
    options={field.options.map(value => ({ value, label: value, description:accounting ? accountingChoiceCaption(field.key,value) : choiceCopy?.captions[value] }))} confirmLabel="Save choice" onChange={onChange} />;
  if (field.type === 'money' && (field.key.endsWith('ExVat') || field.key === 'scheduledInstalment')) {
    return <AssetNetAmountField explainBasis={finance} label={field.label.replace(/ (excl\.|excluding) VAT$/i,'')} value={value}
      className={ui.field} disabled={disabled} onChange={onChange}/>;
  }
  if (field.type === 'money') return <label className={`${styles.field} ${ui.field}`}>
    <span>{field.label}</span><GroupedCurrencyInput value={value} maxLength={19} placeholder="Optional" onValueChange={onChange}/>
  </label>;
  const note = field.key === 'financeNote' || field.key === 'note' || field.key === 'licenseNote' || field.key === 'insuranceNote';
  const term=accounting ? termCopy[field.key] : undefined;
  const shortLabels: Record<string,string> = {
    insuranceRenewalDate:'Renewal date',section:'Schedule item',available:'Date ready for use'};
  return <label className={`${styles.field} ${ui.field} ${note ? ui.wide : ''}`}>
    <span>{shortLabels[field.key] || field.label}</span>
    {field.type === 'date' ? <DateInput calendarHint={accounting ? accountingHints[field.key] : finance ? financeDateHints[field.key] : insurance && field.key==='insuranceRenewalDate' ? 'Use the renewal date on the current policy schedule.' : licenceDateHints[field.key]} value={value} onValueChange={onChange} /> : note
      ? <textarea rows={3} value={value} maxLength={2000} placeholder="Optional" onChange={event => onChange(event.target.value)} />
      : <input value={value} inputMode={field.type ? 'decimal' : 'text'} maxLength={2000}
        placeholder={term?.[0] || (field.key === 'assetClass' ? 'e.g. Plant and machinery' : 'Optional')} onChange={event => onChange(field.key === 'licenseRegistrationNumber' ? event.target.value.toUpperCase() : event.target.value)} />}
    {term && <small className={ui.fieldHelp}>{term[1]}</small>}
  </label>;
}
