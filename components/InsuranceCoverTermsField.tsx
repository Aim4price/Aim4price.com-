'use client';
import {useId,useState} from 'react';
import {agriculturalMotor} from '../lib/asset-insurance-cover';
import {termCopy} from './insurance-paperwork-copy';
import {coverTerms,coverTermChoices,replaceCoverTerm,type CoverTerm} from '../lib/insurance-cover-terms';
import {AssetChoiceDialog} from './asset-register/AssetChoiceCards';
import AssetChoiceCards from './asset-register/AssetChoiceCards';
import LeadActionDialog from './leads/LeadActionDialog';
import {createPortal} from './WebsitePortal';
import GroupedCurrencyInput from './GroupedCurrencyInput';
import DateInput from './DateInput';
import controls from '../app/asset-register/page.module.css';
import ui from './AssetPaperworkFields.module.css';
import cards from '../app/my-invoices/cost-categories.module.css';

type TermsProps = {value:string; onChange:(value:string)=>void; allowGroup:boolean};

export function AgriculturalMotorBasis({value,onChange,allowGroup}:TermsProps) {
  const terms = coverTerms(value);
  const term = terms.find(entry => entry.cover === agriculturalMotor) ?? {cover:agriculturalMotor};
  const [error,setError] = useState('');
  const captions: Record<string,string> = termCopy.basis.captions;
  function setBasis(basis:string) {
    try {
      onChange(replaceCoverTerm(terms,{...term,basis}));
      setError('');
    } catch (e) { setError(e instanceof Error ? e.message : 'Check the cover terms.'); }
  }
  return <>
    <AssetChoiceCards className={ui.field} singleLine wrapDescriptions label="Agricultural motor limit basis"
      value={term.basis || ''} placeholder="Select Full value or First loss" subtitle={termCopy.basis.subtitle}
      options={coverTermChoices.basis.map(value=>({value,label:value,description:captions[value]}))}
      onChange={setBasis}/>
    {error && <p role="alert">{error}</p>}
    {(term.basis==='First loss' || term.limit || term.percent) && <InsuranceCoverTermsField covers={agriculturalMotor} value={value}
      onChange={onChange} allowGroup={allowGroup} directCover={agriculturalMotor}/>}
  </>;
}

export default function InsuranceCoverTermsField({covers,value,onChange,allowGroup,directCover}:{
  covers:string; value:string; onChange:(value:string)=>void; allowGroup:boolean; directCover?:string;
}) {
  const formId=useId();
  const [view,setView]=useState<'closed'|'choose'|'edit'>('closed');
  const [draft,setDraft]=useState<CoverTerm>({cover:''});
  const [error,setError]=useState('');
  const terms=coverTerms(value);
  const names=covers.split('\n').filter(Boolean);
  const change=(key:keyof CoverTerm,text:string)=>{setDraft(prev=>({...prev,[key]:text}));setError('');};
  const close=()=>{setView('closed');setError('');};
  function applyTerms() {
    try {
      onChange(replaceCoverTerm(terms,draft));
      close();
    } catch(e) {setError(e instanceof Error ? e.message : 'Check the terms.');}
  }
  function choice(key:keyof typeof coverTermChoices,label:string) {
    const copy:{subtitle:string;captions:Record<string,string>} = termCopy[key];
    return <AssetChoiceCards singleLine wrapDescriptions subtitle={copy.subtitle} className={ui.field} label={label} value={draft[key] || ''}
      options={coverTermChoices[key].filter(v=>v!=='Group' || allowGroup).map(v=>({value:v,label:v,description:copy.captions[v]}))}
      confirmLabel="Save choice" onChange={text=>change(key,text)}/>;
  }
  function amount(key:'limit'|'declared',label:string) {
    return <label className={ui.field}><span>{label} (R)</span><GroupedCurrencyInput value={draft[key] || ''} onValueChange={text=>change(key,text)} placeholder="As stated"/></label>;
  }
  function editCover(name:string) {
    setDraft(terms.find(term=>term.cover===name) || {cover:name});
    setView('edit');
  }
  const directTerm = directCover ? terms.find(term=>term.cover===directCover) : undefined;
  const directLabel = directTerm?.basis==='First loss' ? 'First-loss limit' : 'Scheduled limit';
  const directAmount = [directTerm?.limit && 'R '+Number(directTerm.limit).toLocaleString('en-ZA'),directTerm?.percent && directTerm.percent+'%'].filter(Boolean).join(' · ');
  if (!names.length) return <div className={ui.field}><span>Cover terms</span><p>The owner manages these group terms.</p></div>;
  return <div className={ui.field}><span>{directCover ? directLabel : 'Cover terms'}</span>
    <button type="button" className={controls.secondaryButton} onClick={()=>directCover ? editCover(directCover) : setView('choose')}>
      {directCover ? directAmount || 'Enter '+directLabel.toLowerCase() : 'Choose cover'}
    </button>
    {view==='choose' && <AssetChoiceDialog title="Cover terms" subtitle="Choose a confirmed cover to record its limits, wording or dates." singleLine wrapDescriptions value="" options={names.map(name=>({value:name,label:name,description:terms.find(t=>t.cover===name)?.basis || (terms.some(t=>t.cover===name) ? 'Review recorded terms' : 'Add terms from the schedule')}))}
      onSelect={editCover} onClose={close} onBack={close}/>}
    {view==='edit' && createPortal(<LeadActionDialog className={cards.categoryDialog} title="Cover terms" assetTitle={draft.cover}
      assetSubtitle="Enter the limits, wording and dates shown for this cover." onClose={close}
      footer={<><button type="button" className={controls.secondaryButton} onClick={()=>{setError('');setView(directCover ? 'closed' : 'choose');}}>Back</button>
      <button type="submit" form={formId} className={controls.primaryButton}>Apply terms</button></>}>
      <form id={formId} className={ui.editor} onSubmit={event=>{event.preventDefault();applyTerms();}}>
        <fieldset className={ui.fields}><legend className={ui.groupHeading}>Limit basis</legend>
          {choice('basis','Basis')}{choice('scope','Applies to')}{choice('period','Limit period')}
        </fieldset>
        <fieldset className={ui.fields}><legend className={ui.groupHeading}>Scheduled limits</legend>
          {amount('limit','Limit')}<label className={ui.field}><span>Limit (%)</span><input inputMode="decimal" value={draft.percent || ''} onChange={e=>change('percent',e.target.value)}/></label>{amount('declared','Declared value at risk')}
        </fieldset>
        <fieldset className={ui.fields}><legend className={ui.groupHeading}>Policy wording</legend>
          <label className={ui.field}><span>Policy wording</span><input maxLength={600} value={draft.wording || ''} onChange={e=>change('wording',e.target.value)}/></label>
          <label className={ui.field}><span>Cover excess</span><input maxLength={600} value={draft.excess || ''} onChange={e=>change('excess',e.target.value)}/></label>
        </fieldset>
        <fieldset className={ui.fields}><legend className={ui.groupHeading}>Schedule dates</legend>
          <label className={ui.field}><span>Effective from</span><DateInput calendarHint="When did these cover terms take effect?" value={draft.effective || ''} onValueChange={text=>change('effective',text)}/></label>
          <label className={ui.field}><span>Last confirmed</span><DateInput calendarHint="When were these terms last confirmed?" value={draft.confirmed || ''} onValueChange={text=>change('confirmed',text)}/></label>
        </fieldset>
      </form>
      {error && <p role="alert">{error}</p>}
    </LeadActionDialog>,document.body)}
  </div>;
}
