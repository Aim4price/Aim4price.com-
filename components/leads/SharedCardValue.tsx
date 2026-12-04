'use client';
import {useState} from 'react';
import CardVatToggle from '../CardVatToggle';
import {formatAssetCardPrice} from '../../lib/pricing-vat';
import asset from '../../app/asset-register/page.module.css';
import leads from '../../app/leads/page.module.css';
import styles from './SharedCardValue.module.css';
export default function SharedCardValue({value,included,onToggle,onOpen,label}:{label?:string;value:number|null;included:boolean;onToggle:()=>void;onOpen?:()=>void}) {
 return <div className={`${asset.valueBlock} ${leads.leadValueBlock} ${styles.value}`}>
  <div className={asset.assetValueVatDisplay}><div className={asset.assetValueVatText}>
   {label && <span className={asset.assetGroupValueLabel}>{label}</span>}
   <div className={asset.assetValueVatAmountRow}>
    <strong role={onOpen?'button':undefined} tabIndex={onOpen?0:undefined} aria-label={onOpen?'Change current value':undefined} onClick={onOpen} onKeyDown={e=>{if(onOpen&&(e.key==='Enter'||e.key===' ')){e.preventDefault();onOpen();}}}>{value==null?'Not saved':formatAssetCardPrice(value,included)}</strong>
    {value!=null && <CardVatToggle included={included} onToggle={onToggle}/>}
   </div>
   {value!=null && <span>{included?'Incl. VAT':'Excl. VAT'}</span>}
  </div></div>
 </div>;
}

export function FinanceCardValue({value}:{value:number|null}) {
  const [included,setIncluded]=useState(false);
  return <SharedCardValue label="Asset value" value={value} included={included} onToggle={()=>setIncluded(current=>!current)}/>;
}
