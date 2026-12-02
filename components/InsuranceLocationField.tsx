'use client';

import {useState} from 'react';
import AssetChoiceCards from './asset-register/AssetChoiceCards';
import styles from '../app/asset-register/page.module.css';
import ui from './AssetPaperworkFields.module.css';

export default function InsuranceLocationField({value, saved, onChange}: {
  value:string; saved:string; onChange:(text:string)=>void;
}) {
  const [manual,setManual] = useState(false);
  const noSite = 'No fixed location';
  const options = [
    ...(saved ? [{value:'saved',label:'Use saved location'}] : []),
    {value:'manual',label:'Enter manually'},
    {value:'mobile',label:noSite},
  ];
  const mode = manual ? 'manual' : value === noSite ? 'mobile' : value && value === saved ? 'saved' : value ? 'manual' : '';
  return <>
    <AssetChoiceCards singleLine className={ui.field} label="Where is it usually kept?" value={mode}
      placeholder="Choose a location" options={options} confirmLabel="Use location"
      onChange={choice=>{
        setManual(choice==='manual');
        onChange(choice==='saved' ? saved : choice==='mobile' ? noSite : value===noSite ? '' : value);
      }}/>
    {mode==='manual' && <label className={styles.field + ' ' + ui.manualField}><span>Usual location</span>
      <input value={value} maxLength={2000} onChange={e=>onChange(e.target.value)} placeholder="Site or address" /></label>}
    {saved && mode!=='mobile' && <p>Saved location · {saved}</p>}
  </>;
}
