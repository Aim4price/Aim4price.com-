'use client';

import {useState} from 'react';
import {insuranceCoverOptions,toggleCover} from '../lib/asset-insurance-cover';
import {AssetChoiceDialog} from './asset-register/AssetChoiceCards';
import LeadActionDialog from './leads/LeadActionDialog';
import {createPortal} from './WebsitePortal';
import ui from './AssetPaperworkFields.module.css';
import field from './AssetDetailChoiceField.module.css';
import buttons from './asset-register/AssetChoiceCards.module.css';

export default function InsuranceCoverField({label, profile, value, onChange}: {
  label:string; profile?:string; value:string; onChange:(value:string)=>void;
}) {
  const options = insuranceCoverOptions(profile);
  const [mode,setMode] = useState<'closed'|'choices'|'custom'>('closed');
  const [selected,setSelected] = useState<string[]>([]);
  const [custom,setCustom] = useState('');
  const [wording,setWording] = useState('');
  const other = 'Other wording';
  const entries = value.split('\n').filter(Boolean);
  function open() {
    setSelected(entries.filter(entry=>options.includes(entry)));
    setCustom(entries.filter(entry=>!options.includes(entry)).join('\n'));
    setMode('choices');
  }
  const close = () => setMode('closed');
  return <div className={ui.field}><span>{label}</span>
    <button type="button" className={field.trigger} aria-haspopup="dialog" aria-expanded={mode!=='closed'} aria-label={label+' — '+(entries.join(', ') || 'Choose cover')} onClick={open}>
      <span>{entries.length > 1 ? entries.length+' selected' : entries[0] || 'Choose cover'}</span>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
    </button>
    {mode==='choices' && <AssetChoiceDialog singleLine title={label} value="" selectedValues={custom ? [...selected,other] : selected}
      options={[...options,other].map(value=>({value,label:value}))} onClose={close} onBack={close}
      onSelect={key=>{
        if (key === other) {setWording(custom);setMode('custom');}
        else setSelected(current=>toggleCover(current,key));
      }} confirmAction={<button type="button" className={buttons.confirmButton} onClick={()=>{
        onChange([...selected,custom.trim()].filter(Boolean).join('\n'));close();
      }}>Save cover</button>} />}
    {mode==='custom' && createPortal(<LeadActionDialog title={other} assetTitle={label} onClose={()=>setMode('choices')}
      footer={<><button type="button" className={buttons.back} onClick={()=>setMode('choices')}>Back</button>
        <button type="button" className={buttons.confirmButton} onClick={()=>{setCustom(wording.trim());setMode('choices');}}>Apply wording</button></>}>
      <label className={ui.field}><span>Policy wording</span><textarea rows={2} value={wording}
        maxLength={Math.max(0,1999-selected.join('\n').length)} onChange={e=>setWording(e.target.value)} /></label>
    </LeadActionDialog>,document.body)}
  </div>;
}
