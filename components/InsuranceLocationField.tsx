'use client';

import {useState} from 'react';
import AssetSitePicker, {type SiteChoices} from './AssetSitePicker';
import {insuranceSiteSuggestion, isNoBase, noUsualBase, questionForSite} from '../lib/asset-site';
import field from './AssetDetailChoiceField.module.css';
import ui from './AssetPaperworkFields.module.css';
import styles from '../app/asset-register/page.module.css';

export default function InsuranceLocationField({value,context,onChange,allowAssetUpdate=false}:{
  value:string; context:SiteChoices; onChange:(site:string,alsoSave:boolean)=>void; allowAssetUpdate?:boolean;
}) {
  const [open,setOpen] = useState(false);
  const question = questionForSite(context.siteProfile || '');
  const suggested = insuranceSiteSuggestion(context);
  return <div className={ui.siteEntry}>
    <div className={ui.field}><span>{question}</span>
      <button type="button" className={field.trigger} aria-label={question} aria-haspopup="dialog" aria-expanded={open} onClick={()=>setOpen(true)}>
        <span>{isNoBase(value) ? noUsualBase : value || 'Choose a location'}</span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>
      </button>
    </div>
    {suggested && suggested.value !== value && <div className={ui.siteSuggestion}>
      <div><strong>{suggested.label}</strong><p>{suggested.value}</p></div>
      <button type="button" className={styles.secondaryButton} onClick={()=>onChange(suggested.value,false)}>{value?'Use updated location':'Use this location'}</button>
    </div>}
    {open && <AssetSitePicker target="insurance" value={value} context={context} allowAssetUpdate={allowAssetUpdate}
      onClose={()=>setOpen(false)} onSave={onChange}/>}
  </div>;
}
