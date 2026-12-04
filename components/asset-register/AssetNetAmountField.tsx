'use client';

import {useId, useState} from 'react';
import {pricingInputExVat, pricingVatAmount} from '../../lib/pricing-vat';
import {purchaseExVat, purchaseInclVat} from '../../lib/accounting-paperwork';
import GroupedCurrencyInput from '../GroupedCurrencyInput';
import AssetVatPicker, {type AssetVatBasis} from './AssetVatPicker';
import layout from '../../app/asset-register/asset-update-refinements.module.css';

// Finance amounts in these fields are stored excluding VAT. Switching the entry
// basis changes their representation without rewriting the saved amount.
export default function AssetNetAmountField({label, value, onChange, className, disabled, explainBasis=false, wholeRand=false}: {
  label: string; value: string; onChange: (net: string) => void; className: string; disabled?: boolean; wholeRand?: boolean; explainBasis?: boolean;
}) {
  const id = useId();
  const [basis,setBasis] = useState<AssetVatBasis>('Excluding VAT');
  const [entry,setEntry] = useState<{net:string; text:string}>();
  const net = value.replace(/\s/g,'');
  const included = basis === 'Including VAT';
  const formatted = included && net ? (wholeRand ? String(pricingVatAmount(Number(net),true)) : purchaseInclVat(net)) : net;
  const display = entry?.net === net ? entry.text : formatted;
  return <div className={`${className} ${layout.vatValueField}`}>
    <label htmlFor={id}>{label}</label>
    <div className={layout.vatValueRow}>
      <AssetVatPicker explainBasis={explainBasis} label={label+' VAT'} value={basis} disabled={disabled} onChange={next=>{setBasis(next);setEntry(undefined);}}/>
      <div className={layout.currencyControl}><span aria-hidden="true">R</span>
        <GroupedCurrencyInput id={id} value={display} disabled={disabled} placeholder="Optional" maxLength={22}
          onValueChange={text=>{
            const number = text.replace(/\.$/,'');
            const next = wholeRand && number
              ? String(Math.round(pricingInputExVat(Number(number),included)))
              : included ? purchaseExVat(number) : number;
            setEntry({net:next,text});onChange(next);
          }}/>
      </div>
    </div>
  </div>;
}
