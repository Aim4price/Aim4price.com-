'use client';

import {scheduledAmountExVat} from '../lib/insurance-schedule';
import {useId, useState} from 'react';
import {accountingMoneyBasis, accountingVatOptions, purchaseExVat, purchaseInclVat, treatmentChoices} from '../lib/accounting-paperwork';
import type {Answers, PaperworkField} from '../lib/register-paperwork';
import GroupedCurrencyInput, {formatCurrencyInput} from './GroupedCurrencyInput';
import AssetChoiceCards, {AssetChoiceDialog} from './asset-register/AssetChoiceCards';
import LeadActionDialog from './leads/LeadActionDialog';
import {createPortal} from './WebsitePortal';
import ui from './AssetPaperworkFields.module.css';
import choice from './asset-register/AssetChoiceCards.module.css';
import fieldStyle from './AssetDetailChoiceField.module.css';

import AssetVatPicker from './asset-register/AssetVatPicker';
import layout from '../app/asset-register/asset-update-refinements.module.css';
type Props = {field: PaperworkField; answers: Answers; change: (key: string, value: string) => void};

const descriptions: Record<string,string> = {
  'Fixed asset':'Kept for long-term use', Inventory:'Held as stock for sale', Expensed:'Recorded as an expense',
  'Biological asset':'Living agricultural asset', 'Investment property':'Rent or capital growth',
  Other:'Enter a treatment', 'Needs review':'Confirm later',
};
const accountingCaptions: Record<string, Record<string, string>> = {
  inUse: {Yes:'Still used by the business', No:'No longer in use', Unknown:'Confirm with the owner'},
  disposition: {Held:'Still held by the business', Disposed:'Sold or otherwise disposed of', Unknown:'Confirm with the owner'},
  depreciates: {Yes:'Depreciation applies in the books', No:'No depreciation applies', Unknown:'Confirm with the accountant'},
  fullyDepreciated: {Yes:'Depreciation is complete', No:'Depreciation is incomplete', Unknown:'Check the asset schedule'},
  method: {
    'Straight-line':'Equal amounts over time',
    'Diminishing balance':'A rate on the remaining value',
    'Units of production':'Based on usage or output',
    Other:'Enter the method used',
    'To confirm':'Check the asset schedule',
  },
};

export const accountingHints:Record<string,string> = {
  inUse:'Is the business still using this asset?',
  disposition:'Choose the current disposal status in your records.',
  depreciates:'Check whether depreciation applies under the recorded accounting treatment.',
  fullyDepreciated:'Does the asset schedule show that depreciation is complete?',
  method:'Choose the method used in the asset’s depreciation schedule.',
  acquisitionDate:'Use the date the business acquired the asset.',
  available:'When was the asset ready for use by the business?',
  start:'Use the depreciation start date recorded in the books.',
  bookDate:'Use the reporting date shown in your accounting records.',
  disposalDate:'Use the date the disposal was recorded.',
};

export function accountingChoiceCaption(key: string, value: string) {
  return accountingCaptions[key]?.[value] ?? (key === 'method' ? 'Previously recorded method' : undefined);
}

const vatCaptions = {
  'Excluding VAT':'VAT excluded from the amount', 'Including VAT':'VAT included in the amount',
  'No VAT':'No VAT applies', Unknown:'VAT basis to confirm',
};

export function PaperworkMoneyField({field, answers, change, disabled}: Props & {disabled?:boolean}) {
  const id = useId();
  const purchase = field.key === 'acquisitionCost';
  const insurance = field.key === 'scheduledAmount' || field.key === 'assetGroupAmount';
  const basisKey = insurance ? 'vatBasis' : accountingMoneyBasis[field.key];
  const basis = answers[basisKey] || (purchase || insurance ? 'Excluding VAT' : '');
  const gross = purchase && basis === 'Including VAT';
  const amount = answers[field.key] || '';
  const display = gross ? purchaseInclVat(amount, answers.acquisitionGross) : amount;
  const label = purchase ? 'Acquisition cost' : field.key === 'assetGroupAmount' ? 'Asset share' : field.label;
  // Retain the decimal point and trailing zeroes until the user finishes typing.
  const [draft, setDraft] = useState<{basis:string; amount:string; text:string}>();
  function setBasis(value: string) {
    setDraft(undefined);
    change(basisKey,value);
  }
  function enter(text: string) {
    const entered = text.replace(/\.$/, '');
    const stored = gross ? purchaseExVat(entered) : entered;
    setDraft({basis, amount:stored, text});
    if (purchase) {
      change('acquisitionGross', gross ? entered : '');
      change('vatBasis', basis);
    }
    if (insurance) change('vatBasis', basis);
    change(field.key, stored);
  }
  const residual=field.key==='residual';
  const amountHint = field.key === 'carrying' ? 'Net book value on the reporting date.' :
    field.key === 'accumulated' ? 'Total depreciation recorded up to that date.' : 'Amount as recorded';
  const amountInput=<div className={layout.currencyControl}><span aria-hidden="true">R</span>
    <GroupedCurrencyInput disabled={disabled} id={id} maxLength={19} placeholder={residual ? 'Enter amount' : 'Optional'} aria-describedby={residual || (!purchase && !insurance) ? id+'-hint' : undefined}
      value={draft?.amount === amount && draft.basis === basis ? draft.text : display}
      onBlur={()=>setDraft(undefined)} onValueChange={enter}/>
  </div>;
  return <div className={`${ui.field} ${layout.vatValueField}`}>
    <label htmlFor={id}>{label}</label>
    <div className={layout.vatValueRow} data-residual={residual || undefined}>
      {residual && amountInput}
      {insurance ? <AssetVatPicker explainBasis label={label+' VAT'} value={basis} onChange={setBasis}/> :
        <AssetChoiceCards disabled={disabled} label={label+' VAT'} hideLabel singleLine wrapDescriptions subtitle="Choose the VAT basis of the amount you are entering." confirmLabel="Save basis" className={layout.vatValueSelect}
          value={basis} compactLabel={basis === 'Including VAT' ? 'Incl. VAT' : basis === 'Excluding VAT' ? 'Excl. VAT' : basis || 'Choose VAT'}
          options={accountingVatOptions.map(value=>({value,label:value,description:vatCaptions[value]}))} onChange={setBasis}/>}
      {!residual && amountInput}
    </div>
    {gross && amount !== '' && <small className={ui.moneyHint}>R {formatCurrencyInput(amount)} excl. VAT</small>}
    {purchase && basis === 'Unknown' && <small className={ui.moneyHint}>Enter the VAT-exclusive amount</small>}
    {insurance && basis === 'Including VAT' && amount && <small className={ui.moneyHint}>R {formatCurrencyInput(scheduledAmountExVat(amount,basis))} excl. VAT at 15%</small>}
    {insurance && basis === 'Unknown' && <small className={ui.moneyHint}>Excluded from VAT-exclusive totals</small>}
    {residual ? <small id={id+'-hint'} className={ui.fieldHelp}>Enter the estimated value at the end of the asset’s useful life, if recorded.</small> :
      !purchase && !insurance && <small id={id+'-hint'} className={ui.moneyHint}>{amountHint}</small>}
  </div>;
}

export function AccountingTreatmentField({answers, change}: Omit<Props,'field'>) {
  const [open,setOpen] = useState(false);
  const current=answers.treatment || '';
  const shown=current==='Other' && answers.customTreatment ? answers.customTreatment : choiceLabel(current);
  return <div className={ui.field}>
    <span>Accounting treatment</span>
    <button type="button" className={fieldStyle.trigger + ' ' + choice.questionTrigger} data-answered={Boolean(current)} aria-haspopup="dialog" aria-expanded={open}
      aria-label={'Accounting treatment — '+(shown || 'Choose an option')} onClick={()=>setOpen(true)}>
      <span>{shown || 'Choose an option'}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>
    </button>
    {open && <AccountingTreatmentDialog answers={answers} onClose={()=>setOpen(false)} onSave={(value,custom)=>{
      change('treatment',value);
      if (custom || answers.customTreatment) change('customTreatment',custom);
      setOpen(false);
    }}/>}
  </div>;
}

const choiceLabel = (value:string) => value==='Needs review' ? 'Ask my accountant' : value;

export function AccountingTreatmentDialog({answers,onSave,onClose,busy=false,error}: {
  answers:Answers; onSave:(value:string,custom:string)=>void; onClose:()=>void; busy?:boolean; error?:string;
}) {
  const current = answers.treatment || '';
  const [stage,setStage] = useState<'choice'|'other'|'manual'>('choice');
  const [pending,setPending] = useState(current);
  const [name,setName] = useState(answers.customTreatment || '');
  const id = useId();
  const options=treatmentChoices(answers.specialistTreatment,current).map(value=>({value,label:choiceLabel(value),description:descriptions[value]}));
  if (stage==='choice') return <AssetChoiceDialog title="How is this recorded in your books?" subtitle="Choose the treatment used for this asset in your accounts."
    singleLine wrapDescriptions value={pending} options={options} busy={busy} error={error} onClose={onClose} onBack={onClose}
    onSelect={value=>{setPending(value);if(value==='Other')setStage('other');}}
    confirmAction={<button type="button" className={choice.confirmButton} disabled={busy || !pending} onClick={()=>pending==='Other' ? setStage('other') : onSave(pending,'')}>Save choice</button>}/>;
  if (stage==='other') return <AssetChoiceDialog title="Other treatment" subtitle="Select the saved treatment or enter its name as it appears in the books."
    singleLine wrapDescriptions busy={busy} error={error} value="" options={[
      ...(answers.customTreatment ? [{value:'saved',label:answers.customTreatment,description:'Current treatment'}] : []),
      {value:'manual',label:'Enter manually',description:'Enter the treatment name'},
    ]} onSelect={value=>value==='saved' ? onSave('Other',answers.customTreatment) : setStage('manual')} onBack={()=>setStage('choice')} onClose={onClose}/>;
  return createPortal(<LeadActionDialog title="Enter treatment" assetTitle="Use the name shown in the accounting records." busy={busy} onClose={onClose}
    footer={<><button type="button" disabled={busy} className={choice.back} onClick={()=>setStage('other')}>Back</button>
      <button type="submit" form={id} className={choice.confirmButton} disabled={busy || !name.trim()}>Save treatment</button></>}>
    <form id={id} onSubmit={event=>{event.preventDefault();if(!busy && name.trim())onSave('Other',name.trim());}}>
      <label className={choice.typeName + ' ' + ui.manualField}><span>Treatment name</span><input autoFocus required disabled={busy} maxLength={80} value={name} onChange={event=>setName(event.target.value)}/></label>
      {error && <p role="alert">{error}</p>}
    </form>
  </LeadActionDialog>,document.body);
}
