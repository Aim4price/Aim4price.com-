'use client';

import {useId,useState} from 'react';
import {coverCaptions} from './insurance-paperwork-copy';
import {insuranceCoverOptions,tractorScheduleOptions,toggleCover} from '../lib/asset-insurance-cover';
import {AssetChoiceDialog} from './asset-register/AssetChoiceCards';
import AssetOptionIcon from './asset-register/AssetOptionIcon';
import LeadActionDialog from './leads/LeadActionDialog';
import {createPortal} from './WebsitePortal';
import controls from '../app/asset-register/page.module.css';
import ui from './AssetPaperworkFields.module.css';
import field from './AssetDetailChoiceField.module.css';
import buttons from './asset-register/AssetChoiceCards.module.css';

export default function InsuranceCoverField({label, profile, value, onChange}: {
  label:string; profile?:string; value:string; onChange:(value:string)=>void;
}) {
  const tractor = profile === 'tractor';
  const options = tractor ? tractorScheduleOptions(value) : insuranceCoverOptions(profile);
  const [mode,setMode] = useState<'closed'|'choices'|'other'|'manual'>('closed');
  const [selected,setSelected] = useState<string[]>([]);
  const [editing,setEditing] = useState<number | null>(null);
  const [wording,setWording] = useState('');
  const formId = useId();
  const entries = value.split('\n').filter(Boolean);
  const customChoices = selected.flatMap((entry,index)=>options.includes(entry) ? [] : [{
    value:String(index),label:entry,description:'Edit wording',
  }]);
  const cover = selected.join('\n');
  const limit = 2000;
  const limitMessage = 'Cover wording is limited to 2 000 characters.';
  const close = () => setMode('closed');
  function open() {
    setSelected(entries);
    setMode('choices');
  }
  function edit(index:number | null) {
    setEditing(index);
    setWording(index===null ? '' : selected[index]);
    setMode('manual');
  }
  function editedSelection() {
    const name = wording.trim();
    const next = selected.filter((_,index)=>index!==editing);
    if (!name || next.includes(name)) return next;
    if (options.includes(name)) return toggleCover(next,name);
    next.splice(editing ?? next.length,0,name);
    return next;
  }
  const edited = mode==='manual' ? editedSelection() : [];
  const overLimit = edited.join('\n').length>limit;
  return <div className={ui.field}><span>{label}</span>
    <button type="button" className={field.trigger} aria-haspopup="dialog" aria-expanded={mode!=='closed'} aria-label={label+' — '+(entries.join(', ') || 'Choose cover')} onClick={open}>
      <span>{entries.length > 1 ? entries.length+' selected' : entries[0] || 'Choose cover'}</span>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
    </button>
    {mode==='choices' && <AssetChoiceDialog singleLine wrapDescriptions title={label} subtitle={tractor ? "Choose the policy sections and covers shown for this tractor." : "Select the cover types named for this asset on the schedule."} value="" selectedValues={customChoices.length ? [...selected,'other'] : selected}
      options={[...options.map(value=>({value,label:value,description:coverCaptions[value]})),{value:'other',label:'Other wording',description:'Use the insurer’s own wording'}]} onClose={close} onBack={close}
      onSelect={key=>key==='other' ? setMode('other') : setSelected(current=>toggleCover(current,key))}
      error={cover.length>limit ? limitMessage : undefined}
      confirmAction={<button type="button" className={buttons.confirmButton} disabled={cover.length>limit}
        onClick={()=>{onChange(cover);close();}}>Save cover</button>} />}
    {mode==='other' && <AssetChoiceDialog title="Other wording" subtitle="Add or edit a cover name from the policy schedule." wrapDescriptions singleLine={customChoices.length>0} value=""
      options={[...customChoices,{value:'manual',label:'Enter manually',description:'New policy wording'}]}
      onBack={()=>setMode('choices')} onClose={()=>setMode('choices')}
      onSelect={key=>edit(key==='manual' ? null : Number(key))}
      renderOptionAction={option=>option.value!=='manual' && <button type="button" className={buttons.trash}
        aria-label={'Remove '+option.label} title={'Remove '+option.label}
        onClick={()=>setSelected(current=>current.filter((_,index)=>index!==Number(option.value)))}>
        <AssetOptionIcon value="trash"/>
      </button>}/>}
    {mode==='manual' && createPortal(<LeadActionDialog title="Enter policy wording" assetTitle="Enter the cover name exactly as it appears on the schedule." onClose={()=>setMode('other')}
      footer={<><button type="button" className={buttons.back} onClick={()=>setMode('other')}>Back</button>
        <button type="submit" form={formId} className={controls.primaryButton} disabled={!wording.trim() || overLimit}>Save wording</button></>}>
      <form id={formId} onSubmit={event=>{event.preventDefault();if (wording.trim() && !overLimit) {setSelected(edited);setMode('choices');}}}>
        <label className={buttons.typeName + ' ' + ui.manualField}><span>Policy wording</span><input autoFocus required maxLength={limit} value={wording}
          onChange={event=>setWording(event.target.value)} /></label>
        {overLimit && <p role="alert">{limitMessage}</p>}
      </form>
    </LeadActionDialog>,document.body)}
  </div>;
}
