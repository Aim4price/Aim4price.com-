'use client';

import {forwardRef, useEffect, useImperativeHandle, useState} from 'react';
import {bookFields, type Answers} from '../lib/register-paperwork';
import {accountingMoneyBasis} from '../lib/accounting-paperwork';
import {straightLineEstimate} from '../lib/straight-line-estimate';
import {PaperworkMoneyField, accountingHints} from './AccountingPaperworkField';
import DateInput from './DateInput';
import ui from './AssetPaperworkFields.module.css';

export type BookValueEditor = {confirmedChanges: () => Answers | undefined | null};
type Props = {answers:Answers; endpoint:string; onBlocked:(blocked:boolean)=>void};
type Lookup = {date:string; figures:Answers | null} | {date:string; error:true};
const rand = new Intl.NumberFormat('en-ZA',{minimumFractionDigits:2,maximumFractionDigits:2});
const amountFields = bookFields.filter(field=>field.type==='money');

export default forwardRef<BookValueEditor,Props>(function StraightLineBookValues({answers,endpoint,onBlocked},ref) {
  const [selected,setSelected] = useState<string>();
  const [edits,setEdits] = useState<Answers>({});
  const [undatedEdits,setUndatedEdits] = useState<Answers>({});
  const [lookup,setLookup] = useState<Lookup>();
  const [attempt,setAttempt] = useState(0);
  const day = selected ?? answers.bookDate ?? '';
  const original = day === (answers.bookDate || '');
  const lookupDate = !original && day ? day : '';
  useEffect(()=>{
    if (!lookupDate) return;
    const controller = new AbortController();
    async function load() {
      try {
        const url = new URL(endpoint,window.location.origin);
        url.searchParams.set('bookDate',lookupDate);
        const response = await fetch(url,{cache:'no-store',signal:controller.signal});
        if (!response.ok) throw Error();
        const data = await response.json();
        if (data.figures !== null && data.figures?.bookDate !== lookupDate) throw Error();
        if (!controller.signal.aborted) setLookup({date:lookupDate,figures:data.figures});
      } catch { if (!controller.signal.aborted) setLookup({date:lookupDate,error:true}); }
    }
    void load();
    return ()=>controller.abort();
  },[endpoint,lookupDate,attempt]);

  const result = lookupDate && lookup?.date === lookupDate ? lookup : undefined;
  const blocked = Boolean(lookupDate && (!result || 'error' in result));
  const estimate = straightLineEstimate(answers,day);
  const snapshot = result && 'figures' in result ? result.figures : null;
  const recorded = Boolean(snapshot || (original && day && answers.carrying?.trim() && answers.bookDraft !== 'Yes'));
  const prior = original ? answers : snapshot ?? undatedEdits;
  const values:Answers = {...prior};
  if (!blocked && !recorded && 'carrying' in estimate) {
    for (const key of ['carrying','accumulated'] as const) {
      if (values[key]?.trim()) continue;
      values[key] = estimate[key];
      values[accountingMoneyBasis[key]] = estimate.basis;
    }
  }
  Object.assign(values,edits,{bookDate:day});
  const agreed = 'carrying' in estimate && edits.carrying === estimate.carrying &&
    edits.accumulated === estimate.accumulated && edits.carryingVat === estimate.basis && edits.accumulatedVat === estimate.basis;
  const missingCarrying = !blocked && !recorded && 'carrying' in estimate && !values.carrying?.trim();
  const saveBlocked = blocked || missingCarrying;
  useEffect(()=>{onBlocked(saveBlocked);return ()=>onBlocked(false);},[saveBlocked,onBlocked]);

  useImperativeHandle(ref,()=>({confirmedChanges() {
    if (saveBlocked) return null;
    const changes = Object.fromEntries(bookFields.filter(f=>(values[f.key] ?? '') !== (answers[f.key] ?? ''))
      .map(f=>[f.key,values[f.key] ?? '']));
    return Object.keys(changes).length ? changes : undefined;
  }}));

  function selectDate(date:string) {
    if (date===day) return;
    // Preserve manual input made before the first date, but keep dated edits tied to their date.
    const undated = !day && !answers.bookDate ? Object.fromEntries(bookFields
      .filter(f=>f.key!=='bookDate' && values[f.key]).map(f=>[f.key,values[f.key]])) : {};
    setUndatedEdits(undated);
    setEdits({});
    setLookup(undefined);
    setSelected(date);
  }
  function change(key:string,value:string) { setEdits(current=>({...current,[key]:value})); }
  function agreeToEstimate() {
    if (blocked || !('carrying' in estimate)) return;
    setEdits({carrying:estimate.carrying, accumulated:estimate.accumulated,
      carryingVat:estimate.basis, accumulatedVat:estimate.basis});
  }

  return <>
    <div className={ui.field}><span>Reporting date</span>
      <DateInput aria-label="Reporting date" calendarHint={accountingHints.bookDate} value={day} onValueChange={selectDate}/>
    </div>
    {amountFields.map(field=><PaperworkMoneyField key={field.key} field={field} answers={values} change={change} disabled={blocked}/>)}
    <div className={ui.estimate} data-book-estimate>
      <div className={ui.estimateCopy} role="status">
        {blocked ? result && 'error' in result ? 'Couldn’t load the recorded figures for this date.' : 'Checking this reporting date…' :
          'message' in estimate ? estimate.message : <>
            <strong>Straight-line estimate</strong>
            <span>Net book value R {rand.format(Number(estimate.carrying))} · Accumulated depreciation R {rand.format(Number(estimate.accumulated))} · {estimate.basis}</span>
            <small>{agreed ? 'Estimate applied. Choose Confirm and save to record these figures.' :
              missingCarrying ? 'Enter a carrying amount or choose Agree to use the estimate.' :
              recorded && !Object.keys(edits).length ? 'The fields above show the recorded figures for this date. Choose Agree to use the estimate.' :
              'Calculated daily through the reporting date. Choose Agree to use the estimate, or edit the figures above.'}</small>
          </>}
      </div>
      {result && 'error' in result && <button type="button" className={ui.textAction} onClick={()=>{setLookup(undefined);setAttempt(n=>n+1);}}>Retry</button>}
      {!blocked && 'carrying' in estimate && <button type="button" className={ui.estimateAction} disabled={agreed}
        onClick={agreeToEstimate}>{agreed ? 'Agreed' : 'Agree'}</button>}
    </div>
  </>;
});
