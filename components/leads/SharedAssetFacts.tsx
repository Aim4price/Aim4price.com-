'use client';
import { savedDetail } from '../../lib/asset-display-details';
import {useState,useEffect,useCallback, type ReactNode} from 'react';
import {createPortal} from '../WebsitePortal';
import dynamic from 'next/dynamic';
const DocumentUpload = dynamic(() => import('../../app/documents/documents-client').then(module => module.AssetDocumentUploadFlow));
import SharedAssetValueDialog from './SharedAssetValueDialog';
import SharedAssetWorkDialog from './SharedAssetWorkDialog';
import SharedAssetLocationDialog from './SharedAssetLocationDialog';
import type {DealerAssetCorrectionRequest} from '../../lib/dealer-asset-corrections';
import type {ExternalAssetShareItem} from '../../lib/asset-external-share';
import {pricingVatAmount} from '../../lib/pricing-vat';
import AssetDetailIcon from '../asset-register/AssetDetailIcon';
import cardLayout from '../asset-register/AssetCardDetails.module.css';
import SharedMarketPrice from './SharedMarketPrice';
import type {SharedMarketAssessment} from '../../lib/shared-market-assessment';
import styles from '../../app/asset-register/page.module.css';
export type FactField = 'serial'|'year'|'usage'|'condition'|'replacement'|'finance'|'insurance'|'license'|'location';
export type FactPermissions = Partial<Record<FactField | 'market', boolean>>;
export default function SharedAssetFacts({propertySize,fieldRules,financeStatus,documentTarget,assetTitle,serial,year,usage,condition,replacementPrice,marketAssessment,vatIncluded=false,statuses,permissions={},endpoint,sourceId,externalShare,directUpdates=false,correction,onSaved}: {
 propertySize?: string; fieldRules?: ExternalAssetShareItem['fieldRules']; financeStatus?:string;
 documentTarget?:{assetId:string;client:string};
 assetTitle:string;serial:string;year:ReactNode;usage:ReactNode;condition:ReactNode;replacementPrice:number|null;marketAssessment?:SharedMarketAssessment;vatIncluded?:boolean;
 statuses:{finance:ReactNode;insurance:ReactNode;license:ReactNode;location:ReactNode};permissions?:FactPermissions;
 endpoint:string;sourceId:string;externalShare?:{token:string;assetId:string};directUpdates?:boolean;correction?:DealerAssetCorrectionRequest|null;onSaved?:()=>void;
}) {
 const [uploading,setUploading]=useState(false);
 const [live,setLive]=useState<ExternalAssetShareItem|null>(null);
 const [readError,setReadError]=useState('');
 const refresh=useCallback(async(signal?:AbortSignal)=>{
  if(!endpoint.startsWith('/api/asset-leads/'))return;
  try {const response=await fetch(`${endpoint}/facts`,{cache:'no-store',signal});const data=await response.json();if(!response.ok)throw Error(data.error||'Could not refresh asset details.');setLive(data.asset);setReadError('');}
  catch(error){if(!signal?.aborted)setReadError(error instanceof Error?error.message:'Could not refresh asset details.');}
 },[endpoint]);
 useEffect(()=>{const controller=new AbortController();setLive(null);void refresh(controller.signal);return()=>controller.abort();},[refresh]);
 const saved=()=>{void refresh();onSaved?.();};
 if(live){propertySize=live.propertySize;fieldRules=live.fieldRules ?? fieldRules;financeStatus=live.financeStatus;serial=live.serialNumber||'';year=live.yearModel;usage=live.usage;condition=live.condition;replacementPrice=live.replacementPriceExVat??null;marketAssessment=live.marketAssessment;statuses={finance:factStatusMark(live.financeStatus),insurance:factStatusMark(live.insuranceStatus),license:factStatusMark(live.licenseStatus),location:factStatusMark(live.mapped?'yes':'no')};}
 const [field,setField]=useState<FactField|null>(null);
 const close=()=>setField(null);
 function row(key:FactField,label:string,value:ReactNode,status=false){
  if (!status && !permissions[key] && !savedDetail(value)) return null;
  const classes=status?styles.assetStatusRow:styles.assetDetailRow;
  const contents=<><span className={cardLayout.detailLabel}><AssetDetailIcon kind={key}/ >{label}</span>{status?value:<strong>{value}</strong>}</>;
  return permissions[key] ? <button key={key} type="button" className={`${classes} ${status?styles.assetStatusRowButton:styles.assetDetailRowButton}`} aria-label={`Edit ${label.toLowerCase()} for ${assetTitle}`} onClick={()=>setField(key)}>{contents}</button> : <div key={key} className={classes}>{contents}</div>;
 }
 const serialLabel = fieldRules?.serialLabel === 'Serial / reference' ? 'Serial' : fieldRules?.serialLabel || 'Serial';
 const price=<><span className={cardLayout.detailLabel}><AssetDetailIcon kind="replacement"/>{fieldRules?.replacementLabel || 'Replacement price'}</span><strong>{replacementPrice==null?'Not saved':new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR',maximumFractionDigits:0}).format(pricingVatAmount(replacementPrice,vatIncluded)).replace(/[,\s]/g,' ')}</strong><small>{vatIncluded?'Incl. VAT':'Excl. VAT'}</small></>;
 return <>
  {readError&&<p role="alert">{readError}</p>}
  <div className={`${styles.assetDetailsGrid} ${cardLayout.statusFacts}`} data-shared-asset-facts>
   <div className={styles.assetPrimaryDetails}>{fieldRules?.serial !== false && row('serial',serialLabel,serial||'Not saved')}{fieldRules?.year !== false && row('year',fieldRules?.yearLabel || 'Year',year||'Not saved')}{fieldRules?.area && savedDetail(propertySize) && <div className={styles.assetDetailRow}><span className={cardLayout.detailLabel}><AssetDetailIcon kind="size"/>{fieldRules.areaLabel}</span><strong>{propertySize}</strong></div>}{fieldRules?.usage !== false && row('usage','Usage',usage||'Not saved')}{fieldRules?.condition !== false && row('condition','Condition',condition||'Not saved')}</div>
   <div className={styles.assetStatusDetails}>{row('finance',financeStatus === 'paid' ? 'Paid off' : 'Financed',statuses.finance,true)}{row('insurance','Insured',statuses.insurance,true)}{fieldRules?.licensed !== false && row('license','Licensed',statuses.license,true)}{row('location','Mapped',statuses.location,true)}</div>
  </div>
  {fieldRules?.replacement !== false && (permissions.replacement || replacementPrice != null) && (permissions.replacement?<button type="button" className={`${styles.assetReplacementPriceBubble} ${styles.assetReplacementPriceButton}`} aria-label={`Edit replacement price for ${assetTitle}`} onClick={()=>setField('replacement')}>{price}</button>:<div className={styles.assetReplacementPriceBubble}>{price}</div>)}
  {fieldRules?.market !== false && (marketAssessment || permissions.market) && <SharedMarketPrice assessment={marketAssessment} assetTitle={assetTitle} vatIncluded={vatIncluded} editEndpoint={permissions.market ? `${endpoint}/market-price` : undefined} onSaved={saved}/>}
  {documentTarget && <button type="button" className={styles.assetDetailRowButton} onClick={()=>setUploading(true)}>Add document</button>}
  {uploading && documentTarget && createPortal(<DocumentUpload assetId={documentTarget.assetId} assetTitle={`${documentTarget.client} · ${assetTitle}`} endpoint={endpoint+'/documents'} onClose={()=>setUploading(false)} onUploaded={(_,result)=>{if(result.complete){setUploading(false);saved();}}}/>,document.body)}
  {field && permissions[field] && createPortal(field==='replacement'?<SharedAssetValueDialog endpoint={endpoint} assetTitle={assetTitle} field="replacement" onClose={close} onSaved={saved}/>:field==='location'?<SharedAssetLocationDialog endpoint={endpoint} assetTitle={assetTitle} onClose={close} onSaved={saved}/>:<SharedAssetWorkDialog key={field} endpoint={endpoint} action="details" initialField={field} assetTitle={assetTitle} onClose={close} onSaved={saved}/>,document.body)}
 </>;
}

export function factStatusMark(value?:string) {
 const status=String(value||'').toLowerCase();
 const yes=['paid','yes','true','financed','insured','licensed','licenced'].includes(status),no=['no','false','not_financed','not_insured','not_licensed'].includes(status),na=status==='not_applicable';
 return <strong className={`${styles.assetStatusMark} ${yes?styles.statusMarkYes:no?styles.statusMarkNo:na?styles.statusMarkNotApplicable:styles.statusMarkUnknown}`} aria-label={yes?'Yes':no?'No':na?'Not applicable':'Not saved'}>{yes?'✓':no?'×':na?'—':'?'}</strong>;
}
