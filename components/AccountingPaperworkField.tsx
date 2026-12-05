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

export function accountingChoiceCaption(key: string, value: string) {
  return accountingCaptions[key]?.[value] ?? (key === 'method' ? 'Previously recorded method' : undefined);
}

const vatCaptions = {
  'Excluding VAT':'VAT excluded from the amount', 'Including VAT':'VAT included in the amount',
  'No VAT':'No VAT applies', Unknown:'VAT basis to confirm',
};

export function PaperworkMoneyField({field, answers, change}: Props) {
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
  return <div className={`${ui.field} ${layout.vatValueField}`}>
    <label htmlFor={id}>{label}</label>
    <div className={layout.vatValueRow}>
      {insurance ? <AssetVatPicker explainBasis label={label+' VAT'} value={basis} onChange={setBasis}/> :
        <AssetChoiceCards label={label+' VAT'} hideLabel singleLine wrapDescriptions confirmLabel="Save basis" className={layout.vatValueSelect}
          value={basis} compactLabel={basis === 'Including VAT' ? 'Incl. VAT' : basis === 'Excluding VAT' ? 'Excl. VAT' : basis || 'Choose VAT'}
          options={accountingVatOptions.map(value=>({value,label:value,description:vatCaptions[value]}))} onChange={setBasis}/>}
      <div className={layout.currencyControl}><span aria-hidden="true">R</span>
        <GroupedCurrencyInput id={id} maxLength={19} placeholder="Optional"
          value={draft?.amount === amount && draft.basis === basis ? draft.text : display}
          onBlur={()=>setDraft(undefined)} onValueChange={enter}/>
      </div>
    </div>
    {gross && amount !== '' && <small className={ui.moneyHint}>R {formatCurrencyInput(amount)} excl. VAT</small>}
    {purchase && basis === 'Unknown' && <small className={ui.moneyHint}>Enter the VAT-exclusive amount</small>}
    {insurance && basis === 'Including VAT' && amount && <small className={ui.moneyHint}>R {formatCurrencyInput(scheduledAmountExVat(amount,basis))} excl. VAT at 15%</small>}
    {insurance && basis === 'Unknown' && <small className={ui.moneyHint}>Excluded from VAT-exclusive totals</small>}
    {!purchase && !insurance && <small className={ui.moneyHint}>Amount as recorded</small>}
  </div>;
}

export function AccountingTreatmentField({answers, change}: Omit<Props,'field'>) {
  const [stage,setStage] = useState<''|'choice'|'other'|'manual'>('');
  const [pending,setPending] = useState('');
  const [name,setName] = useState('');
  const id = useId();
  const current=answers.treatment || '';
  const title='How is this recorded in your books?';
  const label=(value:string)=>value==='Needs review' ? 'Ask my accountant' : value;
  const shown=current==='Other' && answers.customTreatment ? answers.customTreatment : label(current);
  const options=treatmentChoices(answers.specialistTreatment,current).map(value=>({value,label:label(value),description:descriptions[value]}));
  function save(value:string,custom='') {
    change('treatment',value);
    if (custom || answers.customTreatment) change('customTreatment',custom);
    setStage('');
  }
  return <div className={ui.field}>
    <span>Accounting treatment</span>
    <button type="button" className={fieldStyle.trigger + ' ' + choice.questionTrigger} data-answered={Boolean(current)} aria-haspopup="dialog" aria-expanded={Boolean(stage)}
      aria-label={'Accounting treatment — '+(shown || 'Choose an option')} onClick={()=>{setPending(current);setName(answers.customTreatment || '');setStage('choice');}}>
      <span>{shown || 'Choose an option'}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>
    </button>
    {stage==='choice' && <AssetChoiceDialog title={title} singleLine wrapDescriptions value={pending} options={options} onClose={()=>setStage('')} onBack={()=>setStage('')}
      onSelect={value=>{setPending(value);if(value==='Other')setStage('other');}}
      confirmAction={<button type="button" className={choice.confirmButton} disabled={!pending} onClick={()=>pending==='Other' ? setStage('other') : save(pending)}>Save choice</button>}/>}
    {stage==='other' && <AssetChoiceDialog title="Other treatment" singleLine wrapDescriptions value="" options={[
      ...(answers.customTreatment ? [{value:'saved',label:answers.customTreatment,description:'Current treatment'}] : []),
      {value:'manual',label:'Enter manually',description:'Treatment name'},
    ]} onSelect={value=>value==='saved' ? save('Other',answers.customTreatment) : setStage('manual')} onBack={()=>setStage('choice')} onClose={()=>setStage('')}/>}
    {stage==='manual' && createPortal(<LeadActionDialog title="Enter treatment" assetTitle="" busy={false} onClose={()=>setStage('')}
      footer={<><button type="button" className={choice.back} onClick={()=>setStage('other')}>Back</button>
        <button type="submit" form={id} className={choice.confirmButton} disabled={!name.trim()}>Save treatment</button></>}>
      <form id={id} onSubmit={event=>{event.preventDefault();if(name.trim())save('Other',name.trim());}}>
        <label className={choice.typeName + ' ' + ui.manualField}><span>Treatment name</span><input autoFocus required maxLength={80} value={name} onChange={event=>setName(event.target.value)}/></label>
      </form>
    </LeadActionDialog>,document.body)}
  </div>;
}
