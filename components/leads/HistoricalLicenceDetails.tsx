'use client';
import {useId,useRef,useState,type ReactNode} from 'react';
import LeadPhotoViewerModal from '../LeadPhotoViewerModal';
import LeadAssetCard from './LeadAssetCard';
import LeadAssetDetails from './LeadAssetDetails';
import FinanceAssetFacts from './FinanceAssetFacts';
import LicenceAssetFacts from './LicenceAssetFacts';
import {FinanceCardValue} from './SharedCardValue';
import styles from '../../app/asset-register/page.module.css';

type FinanceHeader = {
  photoCategory?:string; assetValue:number|null; summary:string; position:string; pledge:string; expandedSummary:string;
  balanceAsAt:string; gap?:{field:string; caption:string};
};

export default function HistoricalLicenceDetails({title,photos,facts,finance,children}: {
  title:string; finance?:FinanceHeader; children?:ReactNode; photos:string[]; facts:[string,string|number][];
}) {
  const id=useId();
  const [expanded,setExpanded]=useState(false);
  const [index,setIndex]=useState(0);
  const [opened,setOpened]=useState<number|null>(null);
  const trigger=useRef<HTMLElement|null>(null);
  const toggle=<button type="button" className={styles.cardViewDetailsButton} aria-controls={id} aria-expanded={expanded}
    onClick={()=>setExpanded(!expanded)}>{expanded ? 'Hide details' : 'View details'}</button>;
  const body=expanded && <LeadAssetDetails id={id} title={title} photos={photos} photoIndex={Math.min(index,Math.max(0,photos.length-1))}
    ownerEmptyPhoto={Boolean(finance)} familyLabel={finance ? finance.photoCategory : "No shared photos"} onPhotoIndexChange={setIndex} onOpenPhoto={i=>{trigger.current=document.activeElement as HTMLElement;setOpened(i);}}
    details={finance ? <FinanceAssetFacts facts={facts} section="asset"/> : <LicenceAssetFacts facts={facts}/>}
    positionDetails={finance && <FinanceAssetFacts facts={facts} section="position"/>}
    financeDetails={finance && <FinanceAssetFacts facts={facts} section="finance"/>}>{children}</LeadAssetDetails>;
  return <>
    {finance ? <LeadAssetCard registerLayout expanded={expanded} identity={<>
      <h2>{title}</h2>
      <p>{expanded ? finance.expandedSummary : finance.summary}</p>
      {!expanded && finance.pledge && <p>{finance.pledge}</p>}
      {expanded ? finance.balanceAsAt && <p>Balance as at {finance.balanceAsAt}</p> : finance.position && <p>{finance.position}</p>}
      {finance.gap?.caption && !(expanded && finance.gap.field==='Outstanding balance excl. VAT') && <p>{finance.gap.caption}</p>}
    </>} aside={<><FinanceCardValue value={finance.assetValue}/>{toggle}</>}>{body}</LeadAssetCard> : <>{toggle}{body}</>}
    {opened!==null && <LeadPhotoViewerModal assetKey={id} title={title} urls={photos} initialIndex={opened}
      onClose={()=>{setOpened(null);trigger.current?.focus();}}/>}
  </>;
}
