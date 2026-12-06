'use client';
import {useId,useRef,useState, type ReactNode} from 'react';
import {agriculturalMotor} from '../lib/asset-insurance-cover';
import {termCopy} from './insurance-paperwork-copy';
import {coverTerms,coverTermChoices,replaceCoverTerm,withoutVehicleValues,type CoverTerm} from '../lib/insurance-cover-terms';
import {AssetChoiceDialog} from './asset-register/AssetChoiceCards';
import AssetChoiceCards from './asset-register/AssetChoiceCards';
import LeadActionDialog from './leads/LeadActionDialog';
import {createPortal} from './WebsitePortal';
import GroupedCurrencyInput from './GroupedCurrencyInput';
import DateInput from './DateInput';
import controls from '../app/asset-register/page.module.css';
import ui from './AssetPaperworkFields.module.css';
import cards from '../app/my-invoices/cost-categories.module.css';

import editor from './InsuranceCoverTermsField.module.css';

export type CoverTermSaveControls = {save:(value:string)=>Promise<boolean>; backToOverview:()=>void; error?:string};
type TermsProps = {coverTermSave?:CoverTermSaveControls; value:string; onChange:(value:string)=>void; allowGroup:boolean};

function LimitBasisPicker({term, onChange, label}:{term:CoverTerm;onChange:(value:CoverTerm)=>void;label:string}) {
  const [next,setNext] = useState('');
  function apply(basis:string,keep:boolean) {
    const updated={...term,basis};
    if (!keep) { delete updated.limit; delete updated.percent; }
    onChange(updated);
    setNext('');
  }
  const captions:Record<string,string> = termCopy.basis.captions;
  return <>
    <AssetChoiceCards className={ui.field} singleLine wrapDescriptions label={label}
      value={term.basis || ''} placeholder="Choose the limit basis" subtitle={termCopy.basis.subtitle}
      options={coverTermChoices.basis.map(value=>({value,label:value,description:captions[value]}))}
      onChange={basis=>{
        if (basis!==term.basis && (term.limit || term.percent)) setNext(basis);
        else apply(basis,true);
      }}/>
    {next && <AssetChoiceDialog title="Does the existing limit still apply?" subtitle={
      [term.limit && 'R '+Number(term.limit).toLocaleString('en-ZA'),term.percent && term.percent+'%'].filter(Boolean).join(' · ')+' is recorded. Check the schedule for '+next+'.'}
      singleLine wrapDescriptions value="" options={[
        {value:'keep',label:'Keep existing limit',description:'The schedule confirms the same limit'},
        {value:'clear',label:'Clear existing limit',description:'Enter a new limit if one applies'},
      ]} onSelect={v=>apply(next,v==='keep')} onBack={()=>setNext('')} onClose={()=>setNext('')}/>}
  </>;
}

export function AgriculturalMotorBasis({value,onChange,allowGroup,motorLevel,coverTermSave}:TermsProps & {motorLevel:string}) {
  const terms = coverTerms(value);
  const term = terms.find(entry => entry.cover === agriculturalMotor) ?? {cover:agriculturalMotor};
  return <>
    <LimitBasisPicker label="Agricultural motor limit basis" term={term} onChange={updated=>onChange(replaceCoverTerm(terms,updated))}/>
    {(term.basis==='First loss' || term.limit || term.percent) && <InsuranceCoverTermsField covers={agriculturalMotor} value={value}
      onChange={onChange} allowGroup={allowGroup} directCover={agriculturalMotor} motorLevel={motorLevel} coverTermSave={coverTermSave}/>}
  </>;
}

type FigureKey = 'limit' | 'percent' | 'declared';

function figureError(key:FigureKey, value='') {
  if (!value) return '';
  if (key==='percent') {
    return /^\d{1,12}(\.\d{1,2})?$/.test(value) && Number(value)<=100 ? '' : 'Enter 0 to 100, with up to two decimal places.';
  }
  return /^\d{1,12}(\.\d{1,2})?$/.test(value) ? '' : 'Enter a rand amount with up to 12 digits and two decimal places.';
}

function FigureField({name,label,value,onChange}:{name:FigureKey;label:string;value?:string;onChange:(value:string)=>void}) {
  const hintId=useId();
  const error=figureError(name,value);
  const props={name,'aria-label':label,'aria-invalid':Boolean(error) || undefined,'aria-describedby':error ? hintId : undefined};
  return <label className={editor.field}>
    <span>{label}</span>
    <span className={editor.figure}>
      <span aria-hidden="true">{name==='percent' ? '%' : 'R'}</span>
      {name==='percent'
        ? <input {...props} inputMode="decimal" value={value ?? ''} onChange={event=>onChange(event.target.value.replace(',','.'))}/>
        : <GroupedCurrencyInput {...props} value={value} onValueChange={onChange}/>}
    </span>
    {error && <small id={hintId} className={ui.fieldError}>{error}</small>}
  </label>;
}

function LimitFigures({term,onChange}:{term:CoverTerm;onChange:(key:FigureKey,value:string)=>void}) {
  const [units,setUnits]=useState<'rand'|'percent'|'both'>(()=>term.percent ? (term.limit ? 'both' : 'percent') : 'rand');
  const fields=useRef<HTMLElement>(null);
  const firstLoss=term.basis==='First loss';
  const limitName=firstLoss ? 'First-loss limit' : 'Scheduled limit';
  const showRand=units!=='percent', showPercent=units!=='rand';
  return <section className={editor.limits} ref={fields} aria-label={limitName}>
    <div className={editor.grid}>
      {showRand && <FigureField name="limit" label={limitName+' amount'} value={term.limit} onChange={value=>onChange('limit',value)}/>}
      {showPercent && <FigureField name="percent" label={limitName+' percentage'} value={term.percent} onChange={value=>onChange('percent',value)}/>}
    </div>
    {units!=='both' && <button className={ui.textAction} type="button" onClick={()=>{
      if (term.limit || term.percent) setUnits('both');
      else setUnits(showRand ? 'percent' : 'rand');
      const nextField=showRand ? 'percent' : 'limit';
      requestAnimationFrame(()=>fields.current?.querySelector<HTMLInputElement>('input[name='+nextField+']')?.focus());
    }}>{showRand ? (term.limit ? 'Add a percentage too' : 'Use a percentage instead') : (term.percent ? 'Add a rand amount too' : 'Use a rand amount instead')}</button>}
  </section>;
}

function TermGroup({title,values,children}:{title:string;values:(string|undefined)[];children:ReactNode}) {
  const count=values.filter(Boolean).length;
  return <details className={editor.group}>
    <summary><strong>{title}</strong><small>{count ? count+' recorded' : 'Optional'}</small></summary>
    <div className={editor.groupBody}>{children}</div>
  </details>;
}

export default function InsuranceCoverTermsField({covers,value,onChange,allowGroup,directCover,motorLevel,initialCover,coverTermSave}:{
  covers:string; value:string; onChange:(value:string)=>void; allowGroup:boolean; directCover?:string; motorLevel?:string; initialCover?:string; coverTermSave?:CoverTermSaveControls;
}) {
  const formId=useId();
  const [view,setView]=useState<'closed'|'choose'|'edit'>(initialCover ? 'edit' : 'closed');
  const [draft,setDraft]=useState<CoverTerm>(()=>coverTerms(value).find(t=>t.cover===initialCover) || {cover:initialCover || ''});
  const [error,setError]=useState('');
  const savingRef=useRef(false);
  const [saving,setSaving]=useState(false);
  const [savedDraft,setSavedDraft]=useState('');
  const saved=savedDraft===JSON.stringify(draft);
  const terms=coverTerms(value);
  const names=covers.split('\n').filter(Boolean);
  const change=(key:keyof CoverTerm,text:string)=>{setDraft(prev=>({...prev,[key]:text}));setError('');};
  const close=()=>{setView('closed');setError('');setSavedDraft('');};
  async function applyTerms() {
    if (savingRef.current) return;
    try {
      if (!isLiability) {
        const invalid=(['limit','percent','declared'] as const).find(key=>figureError(key,draft[key]));
        if (invalid) {
          const input=document.getElementById(formId)?.querySelector<HTMLInputElement>('input[name="'+invalid+'"]');
          const group=input?.closest('details');
          if (group) group.open=true;
          input?.focus();
          return;
        }
      }
      const updated=replaceCoverTerm(terms,isLiability ? withoutVehicleValues(draft) : draft);
      if (coverTermSave) {
        savingRef.current=true;
        setSaving(true);
        setError('');
        if (await coverTermSave.save(updated)) setSavedDraft(JSON.stringify(draft));
      } else {
        onChange(updated);
        close();
      }
    } catch(e) {setError(e instanceof Error ? e.message : 'Check the terms.');}
    finally {savingRef.current=false; setSaving(false);}
  }
  function choice(key:keyof typeof coverTermChoices,label:string) {
    const copy:{subtitle:string;captions:Record<string,string>} = termCopy[key];
    return <AssetChoiceCards singleLine wrapDescriptions subtitle={copy.subtitle} className={ui.field} label={label} value={draft[key] || ''}
      options={coverTermChoices[key].filter(v=>v!=='Group' || allowGroup).map(v=>({value:v,label:v,description:copy.captions[v]}))}
      confirmLabel="Save choice" onChange={text=>change(key,text)}/>;
  }
  function editCover(name:string) {
    setDraft(terms.find(term=>term.cover===name) || {cover:name});
    setView('edit');
  }
  const singleCover=directCover || (names.length===1 ? names[0] : '');
  const isLiability=draft.cover==='Third party only' || draft.cover===agriculturalMotor && motorLevel==='Third party only';
  const coverLevel=draft.cover===agriculturalMotor && motorLevel && motorLevel!=='To confirm' ? motorLevel : '';
  const instruction=draft.basis==='First loss' && !isLiability ? 'Enter the first-loss limit from your schedule.' : 'Use the terms shown on your policy schedule.';
  const directTerm = directCover ? terms.find(term=>term.cover===directCover) : undefined;
  const directLabel = directTerm?.basis==='First loss' ? 'First-loss limit' : 'Scheduled limit';
  const directAmount = [directTerm?.limit && 'R '+Number(directTerm.limit).toLocaleString('en-ZA'),directTerm?.percent && directTerm.percent+'%'].filter(Boolean).join(' · ');
  if (!names.length) return <div className={ui.field}><span>Cover terms</span><p>The owner manages these group terms.</p></div>;
  return <div className={ui.field}><span>{directCover ? directLabel : 'Cover terms'}</span>
    <button type="button" className={controls.secondaryButton} onClick={()=>singleCover ? editCover(singleCover) : setView('choose')}>
      {directCover ? directAmount || 'Enter '+directLabel.toLowerCase() : singleCover ? 'Edit '+singleCover+' terms' : 'Choose cover'}
    </button>
    {view==='choose' && <AssetChoiceDialog title="Cover terms" subtitle="Choose a confirmed cover to record its limits, wording or dates." singleLine wrapDescriptions value="" options={names.map(name=>({value:name,label:name,description:terms.find(t=>t.cover===name)?.basis || (terms.some(t=>t.cover===name) ? 'Review recorded terms' : 'Add terms from the schedule')}))}
      onSelect={editCover} onClose={close} onBack={close}/>}
    {view==='edit' && createPortal(<LeadActionDialog className={cards.categoryDialog+' '+editor.dialog}
      title={draft.cover+' terms'} assetTitle={[coverLevel,instruction].filter(Boolean).join(' · ')}
      busy={saving} onClose={close} footer={coverTermSave ? <>
        <span className={ui.saveReceipt} role="status">{saved ? '✓ Saved' : ''}</span>
        <button type="submit" form={formId} data-cover-terms-save className={saved ? controls.secondaryButton : controls.primaryButton} disabled={saving || saved}>{saving ? 'Saving…' : 'Save'}</button>
        <button type="button" data-cover-terms-overview className={saved ? controls.primaryButton : controls.secondaryButton} disabled={saving || !saved}
          onClick={()=>{close();coverTermSave.backToOverview();}}>Back to overview</button>
      </> : <><button type="button" className={controls.secondaryButton} onClick={()=>{setError('');setView(singleCover ? 'closed' : 'choose');}}>Back</button>
        <button type="submit" form={formId} className={controls.primaryButton}>Apply terms</button></>}>
      <form id={formId} className={editor.form} onSubmit={event=>{event.preventDefault();void applyTerms();}}>
        <fieldset className={editor.fields} disabled={saving}>
        {!isLiability && <div className={editor.primary}>
          <LimitBasisPicker label="Limit basis" term={draft} onChange={setDraft}/>
          {draft.basis==='First loss' && <LimitFigures term={draft} onChange={change}/>}
        </div>}
        {!isLiability && <TermGroup title={draft.basis==='First loss' ? 'Declared value at risk' : 'Scheduled limits and declared value'}
          values={draft.basis==='First loss' ? [draft.declared] : [draft.limit,draft.percent,draft.declared]}>
          {draft.basis!=='First loss' && <LimitFigures key={draft.basis} term={draft} onChange={change}/>}
          <FigureField name="declared" label="Total value at risk on the schedule" value={draft.declared} onChange={value=>change('declared',value)}/>
        </TermGroup>}
        <TermGroup title="Where and when the limit applies" values={[draft.scope,draft.period]}>
          <div className={editor.grid}>{choice('scope','Applies to')}{choice('period','Limit period')}</div>
        </TermGroup>
        <TermGroup title="Wording and excess" values={[draft.wording,draft.excess]}>
          <div className={editor.grid}>
            <label className={editor.field}><span>Policy wording</span><textarea name="wording" maxLength={600} rows={2} value={draft.wording || ''} onChange={e=>change('wording',e.target.value)}/></label>
            <label className={editor.field}><span>Excess for this cover</span><input name="excess" placeholder="e.g. 5% with a R 2 500 minimum" maxLength={600} value={draft.excess || ''} onChange={e=>change('excess',e.target.value)}/></label>
          </div>
        </TermGroup>
        <TermGroup title="Schedule dates" values={[draft.effective,draft.confirmed]}>
          <div className={editor.grid}>
            <label className={editor.field}><span>Effective from</span><DateInput calendarHint="When did these cover terms take effect?" value={draft.effective || ''} onValueChange={text=>change('effective',text)}/></label>
            <label className={editor.field}><span>Last confirmed</span><DateInput calendarHint="When were these terms last confirmed?" value={draft.confirmed || ''} onValueChange={text=>change('confirmed',text)}/></label>
          </div>
        </TermGroup>
        </fieldset>
        {(error || coverTermSave?.error) && <p className={ui.fieldError} role="alert">{error || coverTermSave?.error}</p>}
      </form>
    </LeadActionDialog>,document.body)}
  </div>;
}
