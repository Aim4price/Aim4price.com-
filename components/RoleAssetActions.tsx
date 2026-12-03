'use client';
import {useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
import AssetActionIcon from './asset-register/AssetActionIcon';
import ManageActionGrid from './leads/ManageActionGrid';
import registerActions from './asset-register/RegisterActionButton.module.css';
import SharedAssetContributionDialog from './leads/SharedAssetContributionDialog';
import DealerAssetCorrectionEditor from './DealerAssetCorrectionEditor';
import SharedIdentityDialog from './leads/SharedIdentityDialog';
import type {FactEditor} from '../lib/shared-fact-editor';
import SharedLicenceDialog from './leads/SharedLicenceDialog';
import SharedAssetDocuments from './leads/SharedAssetDocuments';
import LeadActionDialog from './leads/LeadActionDialog';
import {createPortal} from './WebsitePortal';
import SharedEnquiryAccess from './SharedEnquiryAccess';
import RegisterPaperworkDialog from './RegisterPaperworkDialog';
import {specialistActions,paperworkFields,bookFields,type Audience} from '../lib/register-paperwork';
import {specialistSection} from '../lib/register-audience-report';
import styles from '../app/asset-register/page.module.css';

const licenceCards = {
  yearModel: {icon:'yearModel', description:'Edit the model year.'},
  assetIdentity: {icon:'updateDetails', description:'Edit asset identity.'},
  serialNumber: {icon:'serialNumber', description:'Edit the identifier.'},
  addPhotos: {icon:'addPhotos', description:'Add asset photos.'},
  licence: {icon:'details', description:'Set status and expiry.'},
  history: {icon:'history', description:'See past changes.'},
  upload: {icon:'documents', description:'Attach licence files.'},
} as const;

function LicenceActionCard({action,label,onClick}: {
  action:keyof typeof licenceCards; label:string; onClick:()=>void;
}) {
  const {icon,description} = licenceCards[action];
  return <button type="button" data-manage-action={icon} className={`${styles.optionActionButton} ${styles.ownerCommandAction}`} onClick={onClick}>
    <AssetActionIcon action={icon} className={styles.buttonIcon}/>
    <span><strong>{label}</strong><small className={registerActions.singleLineCaption}>{description}</small></span>
  </button>;
}

export default function RoleAssetActions({token,id,title,serialNumber='',assetSubtitle,onDialogChange,direct,onDirectClose,audience,actions,contact,guestReturnTo,canUploadDocuments=false,canDownload=false}:{
  direct?:FactEditor;onDirectClose?:()=>void;token:string;id:string;title:string;serialNumber?:string;assetSubtitle?:string;onDialogChange?:(open:boolean)=>void;audience:Audience;actions:string[];canUploadDocuments?:boolean;canDownload?:boolean;contact?:string;guestReturnTo?:string;
}) {
  const [view,setView]=useState(direct ? (guestReturnTo ? 'sign-in' : direct.action) : '');
  const [history,setHistory]=useState<{id:string;recorded_at:string;name:string;answers:Record<string,string>}[]>([]);
  const [error,setError]=useState('');
  const router=useRouter();
  const section=specialistSection[audience];
  const options=specialistActions[audience] || {};
  const endpoint='/api/asset-share-links/'+token+'/assets/'+id;
  useEffect(()=>{
    if(view!=='history')return;
    const c=new AbortController();
    setError('');
    fetch(endpoint+'/role-paperwork?action=history',{signal:c.signal,cache:'no-store'})
      .then(async r=>{if(!r.ok)throw Error('Could not load history.');return r.json();})
      .then(data=>{if(!c.signal.aborted)setHistory(data.history);})
      .catch(e=>{if(!c.signal.aborted)setError(e.message);});
    return ()=>c.abort();
  },[view,endpoint]);
  const open = (action:string) => setView(guestReturnTo ? 'sign-in' : action);
  const close = () => {setView('');onDirectClose?.();};
  const fieldLabels=section ? [...paperworkFields[section].flat(),...bookFields] : [];
  const isLicence = audience==='Licence renewal partner';
  const contactOwner = contact && (guestReturnTo
    ? <button type="button" className={styles.optionActionButton} onClick={()=>open('sign-in')}>Contact owner</button>
    : <a className={styles.optionActionButton} href={'mailto:'+encodeURIComponent(contact)}>Contact owner</a>);
  return <>{!direct && (isLicence ? <div className={styles.optionsContent}>
    <ManageActionGrid className={`${styles.optionsGrid} ${styles.assetOptionsGrid} ${styles.ownerCommandGrid} ${registerActions.menu}`}>
      {(['assetIdentity','yearModel','licence','history'] as const).filter(action=>actions.includes(action)).map(action=>
        <LicenceActionCard key={action} action={action} label={action==='assetIdentity' ? 'Update asset' : options[action]} onClick={()=>open(action)}/>)}
      {canUploadDocuments && actions.includes('upload') && <SharedAssetDocuments assetId={id} title={title}
        endpoint={endpoint+'/documents'} audience={audience} canAdd guestReturnTo={guestReturnTo}
        renderUploadAction={onClick=><LicenceActionCard action="upload" label={options.upload} onClick={onClick}/>}
        onSaved={()=>router.refresh()}/>}
      {(['serialNumber','addPhotos'] as const).filter(action=>actions.includes(action)).map(action=>
        <LicenceActionCard key={action} action={action} label={options[action]} onClick={()=>open(action)}/>)}
      {contactOwner}
    </ManageActionGrid>
  </div> : section && <div className={styles.optionsGrid}>
    {actions.filter(action=>action!=='upload').map(action=><button type="button" key={action} className={styles.optionActionButton} onClick={()=>open(action)}>{options[action]}</button>)}
    {contactOwner}
  </div>)}
  {view && createPortal(<>
    {view==='sign-in' && guestReturnTo && <LeadActionDialog title="Oops, we need you to sign in..." assetTitle={title} onClose={close}><SharedEnquiryAccess embedded access="sign-in" returnTo={guestReturnTo}/></LeadActionDialog>}
    {view==='history' && <LeadActionDialog title="Paperwork history" assetTitle={title} onClose={close}>
      {history.map(entry=><details key={entry.id}><summary>{new Date(entry.recorded_at).toLocaleString('en-ZA')} · {entry.name}</summary>
        {fieldLabels.filter(f=>Object.hasOwn(entry.answers,f.key)).map(f=><p key={f.key}>{f.label} · {entry.answers[f.key] || 'Cleared'}</p>)}</details>)}
      {error && <p role="alert">{error}</p>}
    </LeadActionDialog>}
    {isLicence && (view==='assetIdentity' || view==='yearModel') && actions.includes(view) && <SharedIdentityDialog title={title}
      endpoint={endpoint+'/identity'+(view==='assetIdentity' && actions.includes('yearModel') ? '' : '?scope='+view)}
      initialField={view==='yearModel' ? 'yearModel' : direct?.field} onDialogChange={onDialogChange} onClose={close} onSaved={()=>{close();router.refresh();}}/>}
    {isLicence && view==='serialNumber' && actions.includes(view) && <DealerAssetCorrectionEditor
      initialField="serialNumber" assetTitle={title} sourceType="external" sourceId={token+':'+id}
      externalShare={{token,assetId:id,licenceSerial:true}} serialNumber={serialNumber} replacementPriceExVat={null}
      directUpdates onClose={close} onSaved={()=>{close();router.refresh();}}/>}
    {isLicence && view==='addPhotos' && actions.includes(view) && <SharedAssetContributionDialog
      kind="photos" endpoint={endpoint+'/photos?licence=1'} assetTitle={title} onClose={close}/>}
    {section==='license' && view==='licence' && actions.includes(view) && <SharedLicenceDialog title={title} subtitle={assetSubtitle}
      assetId={id} endpoint={endpoint} canUploadDocuments={canUploadDocuments} canDownload={canDownload} onDialogChange={onDialogChange}
      onClose={saved=>{close();if(saved)router.refresh();}}/>}
    {section && section!=='license' && actions.includes(view) && !['files','history','upload'].includes(view) && <RegisterPaperworkDialog asset={{id,title}} section={section}
      share={{token,action:view}} canUploadDocuments={canUploadDocuments} canDownload={canDownload} onClose={close} onSaved={()=>{close();router.refresh();}}/>}
  </>, document.body)}
  </>;
}
