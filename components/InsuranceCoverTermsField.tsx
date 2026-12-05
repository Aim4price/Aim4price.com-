'use client';
import {useState} from 'react';
import {termCopy} from './insurance-paperwork-copy';
import {coverTerms,coverTermChoices,type CoverTerm} from '../lib/insurance-cover-terms';
import {AssetChoiceDialog} from './asset-register/AssetChoiceCards';
import AssetChoiceCards from './asset-register/AssetChoiceCards';
import LeadActionDialog from './leads/LeadActionDialog';
import {createPortal} from './WebsitePortal';
import GroupedCurrencyInput from './GroupedCurrencyInput';
import DateInput from './DateInput';
import controls from '../app/asset-register/page.module.css';
import ui from './AssetPaperworkFields.module.css';

export default function InsuranceCoverTermsField({covers,value,onChange,allowGroup}:{
  covers:string; value:string; onChange:(value:string)=>void; allowGroup:boolean;
}) {
  const [step,setStep]=useState(-1);
  const [draft,setDraft]=useState<CoverTerm>({cover:''});
  const [error,setError]=useState('');
  const terms=coverTerms(value);
  const names=covers.split('\n').filter(Boolean);
  const change=(key:keyof CoverTerm,text:string)=>{setDraft(prev=>({...prev,[key]:text}));setError('');};
  const close=()=>{setStep(-1);setError('');};
  function advance() {
    try {
      const next=terms.filter(term=>term.cover!==draft.cover);
      if(Object.entries(draft).some(([key,text])=>key!=='cover' && text)) next.push(draft);
      const raw=JSON.stringify(next);
      coverTerms(raw);
      if (step<4) setStep(step+1);
      else {onChange(next.length ? raw : '');close();}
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
  if (!names.length) return <div className={ui.field}><span>Cover terms</span><p>The owner manages these group terms.</p></div>;
  return <div className={ui.field}><span>Cover terms</span><button type="button" className={controls.secondaryButton} onClick={()=>setStep(0)}>Choose cover</button>
    {step===0 && <AssetChoiceDialog title="Cover terms" subtitle="Choose a confirmed cover to record its limits, wording or dates." singleLine wrapDescriptions value="" options={names.map(name=>({value:name,label:name,description:terms.find(t=>t.cover===name)?.basis || (terms.some(t=>t.cover===name) ? 'Review recorded terms' : 'Add terms from the schedule')}))}
      onSelect={name=>{setDraft(terms.find(t=>t.cover===name) || {cover:name});setStep(1);}} onClose={close} onBack={close}/>}
    {step>0 && createPortal(<LeadActionDialog title={['','','Scheduled limits','Policy wording','Schedule dates'][step] || 'Limit basis'} assetTitle={draft.cover} assetSubtitle={['','Choose how the limit is set and where it applies.','Enter only the limits stated for this cover.','Record the wording and excess specific to this cover.','Use the dates stated for this cover.'][step]} onClose={close}
      footer={<><button type="button" className={controls.secondaryButton} onClick={()=>setStep(step-1)}>Back</button>
      <button type="button" className={controls.primaryButton} onClick={advance}>{step<4?'Next':'Apply terms'}</button></>}>
      <div className={ui.fields}>{step===1 ? <>{choice('basis','Basis')}{choice('scope','Applies to')}{choice('period','Limit period')}</>
        : step===2 ? <>{amount('limit','Limit')}<label className={ui.field}><span>Limit (%)</span><input inputMode="decimal" value={draft.percent || ''} onChange={e=>change('percent',e.target.value)}/></label>{amount('declared','Declared value at risk')}</>
        : step===3 ? <><label className={ui.field}><span>Policy wording</span><input maxLength={600} value={draft.wording || ''} onChange={e=>change('wording',e.target.value)}/></label>
        <label className={ui.field}><span>Cover excess</span><input maxLength={600} value={draft.excess || ''} onChange={e=>change('excess',e.target.value)}/></label>
        </> : <><label className={ui.field}><span>Effective from</span><DateInput calendarHint="When did these cover terms take effect?" value={draft.effective || ''} onValueChange={text=>change('effective',text)}/></label>
        <label className={ui.field}><span>Last confirmed</span><DateInput calendarHint="When were these terms last confirmed?" value={draft.confirmed || ''} onValueChange={text=>change('confirmed',text)}/></label></>}</div>
      {error && <p role="alert">{error}</p>}
    </LeadActionDialog>,document.body)}
  </div>;
}
