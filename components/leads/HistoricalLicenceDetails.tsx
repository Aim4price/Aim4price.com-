'use client';
import {useId,useRef,useState} from 'react';
import LeadPhotoViewerModal from '../LeadPhotoViewerModal';
import LeadAssetDetails from './LeadAssetDetails';
import LicenceAssetFacts from './LicenceAssetFacts';
import styles from '../../app/asset-register/page.module.css';

export default function HistoricalLicenceDetails({title,photos,facts,finance=false}: {
  title:string; finance?:boolean; photos:string[]; facts:[string,string|number][];
}) {
  const id=useId();
  const [expanded,setExpanded]=useState(false);
  const [index,setIndex]=useState(0);
  const [opened,setOpened]=useState<number|null>(null);
  const trigger=useRef<HTMLElement|null>(null);
  return <>
    <button type="button" className={styles.cardViewDetailsButton} aria-controls={id} aria-expanded={expanded}
      onClick={()=>setExpanded(!expanded)}>{expanded ? 'Hide details' : 'View details'}</button>
    {expanded && <LeadAssetDetails id={id} title={title} photos={photos} photoIndex={Math.min(index,Math.max(0,photos.length-1))}
      familyLabel="No shared photos" onPhotoIndexChange={setIndex} onOpenPhoto={i=>{trigger.current=document.activeElement as HTMLElement;setOpened(i);}}
      details={<LicenceAssetFacts facts={facts} section={finance ? 'asset' : undefined}/>}
      financeDetails={finance && <LicenceAssetFacts facts={facts} section="finance"/>}/>}
    {opened!==null && <LeadPhotoViewerModal assetKey={id} title={title} urls={photos} initialIndex={opened}
      onClose={()=>{setOpened(null);trigger.current?.focus();}}/>}
  </>;
}
