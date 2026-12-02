import type {AssetRegisterItem} from './asset-register-db';
import {basicReplacementDraft} from './manual-asset-conversion';

type ExtrasInput = {input?:Record<string,unknown>;output?:Record<string,unknown>};
export const dealerDetailLabels = ['Valuation extras','Included in current value','Included in replacement value','Last completed service','Next service','Problem records'] as const;

export function dealerValuationExtras(asset:AssetRegisterItem, payload:ExtrasInput | undefined, showValue:boolean, showReplacement:boolean) {
  const input=payload?.input ?? {};
  const output=payload?.output ?? {};
  const specs={...(input.specsJson as object),...(output.specsJson as object),...asset.specsJson};
  const names=new Set<string>();
  const current:string[]=[];
  const replacement:string[]=[];
  const basic=basicReplacementDraft(specs,asset.replacementPriceExVat);
  for(const extra of basic.extras)names.add(extra.name);
  if(basic.base!==null && basic.extras.length && asset.replacementPriceExVat!==null &&
      Math.abs(basic.base+basic.extras.reduce((sum,e)=>sum+e.price,0)-asset.replacementPriceExVat)<0.01) {
    replacement.push(...basic.extras.map(extra=>extra.name));
  }
  const tractorExtras=[
    ['frontLoader','frontLoaderValueExVat','frontLoaderReplacementPriceExVat','Front loader'],
    ['frontPto','frontPtoValueExVat','frontPtoReplacementPriceExVat','Front PTO'],
    ['gpsEnabled','gpsValueExVat','gpsReplacementPriceExVat','GPS'],
    ['otherExtraName','otherExtraValueExVat','otherExtraReplacementPriceExVat',String(input.otherExtraName || output.otherExtraName || '').trim()],
  ];
  for(const [key,amount,price,label] of tractorExtras){
    if(!label || !(input[key] || specs[key] || Number(output[amount])>0))continue;
    names.add(label);
    if(asset.selectedMethod==='aim4price' && asset.value>0 && asset.value===Number(output.aim4priceValueExVat) && Number(output[amount])>0)current.push(label);
    if(asset.replacementPriceExVat && asset.replacementPriceExVat===Number(output.totalReplacementPriceUsedExVat) && Number(output[price])>0)replacement.push(label);
  }
  const details:Record<string,string>={};
  if(names.size) {
    details['Valuation extras']=[...names].join(' · ');
    if(showValue)details['Included in current value']=current.join(' · ') || 'Confirm inclusion';
    if (showReplacement) {
      const baseOnly = basic.extras.length === names.size && basic.base !== null && basic.base === asset.replacementPriceExVat;
      details['Included in replacement value'] = [...new Set(replacement)].join(' · ') || (baseOnly ? 'None of the listed extras' : 'Confirm inclusion');
    }
  }
  return details;
}
