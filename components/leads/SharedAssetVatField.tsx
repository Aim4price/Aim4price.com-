'use client';
import {useState} from 'react';
import AssetVatPicker, {type AssetVatBasis} from '../asset-register/AssetVatPicker';
import styles from '../../app/asset-register/page.module.css';
import refinements from '../../app/asset-register/asset-update-refinements.module.css';
import {pricingVatAmount,pricingInputExVat} from '../../lib/pricing-vat';

// Match the owner editor: whole-rand entry, with the saved amount always excluding VAT.
export default function SharedAssetVatField({label,value,onChange,className='',target,disabled=false,onOpen}:{label:string;value:string;onChange?:(value:string)=>void;className?:string;target?:string;disabled?:boolean;onOpen?:(basis:AssetVatBasis)=>void}) {
 const [basis,setBasis]=useState<AssetVatBasis>('Excluding VAT');
 const included = basis === 'Including VAT';
 const [entry,setEntry]=useState<{canonical:string;included:boolean;text:string}|null>(null);
 const format=(amount:number)=>new Intl.NumberFormat('en-ZA',{maximumFractionDigits:0}).format(amount).replace(/[,\s]/g,' ');
 const displayed=entry?.canonical===value&&entry.included===included?entry.text:value===''?'':format(pricingVatAmount(Number(value),included));
 return <div className={`${styles.field} ${className} ${refinements.vatValueField}`} data-asset-detail-edit-target={target}>
  <span>{label}</span>
  <div className={refinements.vatValueRow}>
   <AssetVatPicker label={label+' VAT'} value={basis} onChange={next=>{setBasis(next);setEntry(null);}}/>
   <div className={styles.manualCurrencyInput}><span>R</span><input onClick={()=>onOpen?.(basis)} onKeyDown={e=>{if(onOpen&&(e.key==='Enter'||e.key===' ')){e.preventDefault();onOpen(basis);}}} role={onOpen?'button':undefined} aria-haspopup={onOpen?'dialog':undefined} aria-label={onOpen?`Change ${label.toLowerCase()}`:label} type="text" inputMode="numeric" value={displayed} readOnly={!onChange} disabled={disabled} placeholder="Not saved" onChange={event=>{const digits=event.target.value.replace(/[^0-9]/g,'');const text=digits?format(Number(digits)):'';const canonical=digits?String(pricingInputExVat(Number(digits),included)):'';setEntry({canonical,included,text});onChange?.(canonical);}}/></div>
  </div>
 </div>;
}
