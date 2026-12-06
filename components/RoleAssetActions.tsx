'use client';
import {useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
import AssetActionIcon from './asset-register/AssetActionIcon';
import ManageActionGrid from './leads/ManageActionGrid';
import registerActions from './asset-register/RegisterActionButton.module.css';
import SharedAssetContributionDialog from './leads/SharedAssetContributionDialog';
import SharedIdentityDialog from './leads/SharedIdentityDialog';
import type {FactEditor} from '../lib/shared-fact-editor';
import SharedPaperworkDialog from './leads/SharedPaperworkDialog';
import SharedAssetDocuments from './leads/SharedAssetDocuments';
import LeadActionDialog from './leads/LeadActionDialog';
import {createPortal} from './WebsitePortal';
import SharedEnquiryAccess from './SharedEnquiryAccess';
import RegisterPaperworkDialog from './RegisterPaperworkDialog';
import {specialistActions,paperworkFields,bookFields,type Audience} from '../lib/register-paperwork';
import {specialistSection} from '../lib/register-audience-report';
import styles from '../app/asset-register/page.module.css';

const licenceCards = {
  assetIdentity: {icon:'updateDetails', description:'Edit asset identity.'},
  yearModel: {icon:'yearModel', description:'Edit the model year.'},
  licence: {icon:'details', description:'Set status and expiry.'},
  history: {icon:'history', description:'See past changes.'},
  upload: {icon:'documents', description:'Attach licence files.'},
  serialNumber: {icon:'serialNumber', description:'Edit the identifier.'},
  addPhotos: {icon:'addPhotos', description:'Add asset photos.'},
} as const;

const financeCards = {
  assetIdentity:licenceCards.assetIdentity,serialNumber:licenceCards.serialNumber,addPhotos:licenceCards.addPhotos,
  confirmStatus:{icon:'status',description:'Confirm the finance status.'},
  agreement:{icon:'details',description:'Edit lender, reference and terms.'},
  balance:{icon:'finance',description:'Record a dated balance or quote.'},
  settle:{icon:'release',description:'Confirm a settlement or release.'},
  history:{icon:'history',description:'See who updated the record.'},
  upload:{icon:'documents',description:'Attach finance files.'},
} as const;

const accountingCards = {
  classify:{icon:'details',description:'Edit the purchase and classification.'},
  books:{icon:'finance',description:'Record the date and net book value.'},
  dispose:{icon:'release',description:'Record disposal proceeds and reference.'},
  upload:{icon:'documents',description:'Attach accounting files.'},
  history:licenceCards.history,
} as const;

function SpecialistActionCard({card,label,onClick}: {
  card:(typeof licenceCards)[keyof typeof licenceCards] | (typeof financeCards)[keyof typeof financeCards]; label:string; onClick:()=>void;
}) {
  const {icon,description} = card;
  return <button type="button" data-manage-action={icon} className={`${styles.optionActionButton} ${styles.ownerCommandAction}`} onClick={onClick}>
    <AssetActionIcon action={icon} className={styles.buttonIcon}/>
    <span><strong>{label}</strong><small className={registerActions.singleLineCaption}>{description}</small></span>
  </button>;
}

export default function RoleAssetActions({token,id,title,assetSubtitle,onDialogChange,direct,onDirectClose,audience,actions,contact,guestReturnTo,canUploadDocuments=false,canDownload=false}:{
  direct?:FactEditor;onDirectClose?:()=>void;token:string;id:string;title:string;assetSubtitle?:string;onDialogChange?:(open:boolean)=>void;audience:Audience;actions:string[];canUploadDocuments?:boolean;canDownload?:boolean;contact?:string;guestReturnTo?:string;
}) {
  const [view,setView]=useState(direct ? (guestReturnTo ? 'sign-in' : direct.action) : '');
  const [history,setHistory]=useState<{id:string;recorded_at:string;name:string;answers:Record<string,string>}[]>([]);
  const [loadingHistory,setLoadingHistory]=useState(false);
  const [error,setError]=useState('');
  const router=useRouter();
  const section=specialistSection[audience];
  const options=specialistActions[audience] || {};
  const endpoint='/api/asset-share-links/'+token+'/assets/'+id;
  useEffect(()=>{
    if(view!=='history')return;
    const c=new AbortController();
    setError('');setHistory([]);setLoadingHistory(true);
    fetch(endpoint+'/role-paperwork?action=history',{signal:c.signal,cache:'no-store'})
      .then(async r=>{if(!r.ok)throw Error('Could not load history.');return r.json();})
      .then(data=>{if(!c.signal.aborted)setHistory(data.history);})
      .catch(e=>{if(!c.signal.aborted)setError(e.message);})
      .finally(()=>{if(!c.signal.aborted)setLoadingHistory(false);});
    return ()=>c.abort();
  },[view,endpoint]);
  const open = (action:string) => setView(guestReturnTo ? 'sign-in' : action);
  const close = () => {setView('');onDirectClose?.();};
  const fieldLabels=section ? [...paperworkFields[section].flat(),...bookFields] : [];
  const isLicence = audience==='Licence renewal partner';
  const isFinance = audience==='Financier';
  const isAccounting = audience==='Accountant';
  const cards = isAccounting ? accountingCards : isFinance ? financeCards : licenceCards;
  const menuActions=Object.entries(cards).filter(([key])=>actions.includes(key));
  useEffect(()=>{
    if ((!isFinance && !isAccounting) || !view || !onDialogChange) return;
    onDialogChange(true);
    return ()=>onDialogChange(false);
  },[isFinance,isAccounting,view,onDialogChange]);
  const identityScope = view==='serialNumber' && actions.includes('assetIdentity') ? 'assetIdentity' : view;
  const identityField = view==='serialNumber' || view==='yearModel' ? view : direct?.field;
  const contactOwner = contact && (guestReturnTo
    ? <button type="button" className={styles.optionActionButton} onClick={()=>open('sign-in')}>Contact owner</button>
    : <a className={styles.optionActionButton} href={'mailto:'+encodeURIComponent(contact)}>Contact owner</a>);
  return <>{!direct && (isLicence || isFinance || isAccounting ? <div className={styles.optionsContent}>
    <ManageActionGrid className={`${styles.optionsGrid} ${styles.assetOptionsGrid} ${styles.ownerCommandGrid} ${registerActions.menu}`}>
      {menuActions.map(([action,card])=>action==='upload'
        ? canUploadDocuments && <SharedAssetDocuments key={action} assetId={id} title={title}
          endpoint={endpoint+'/documents'} audience={audience} canAdd guestReturnTo={guestReturnTo}
          renderUploadAction={onClick=><SpecialistActionCard card={card} label={options.upload} onClick={onClick}/>}
          onSaved={()=>router.refresh()}/>
        : <SpecialistActionCard key={action} card={card} label={action==='assetIdentity' ? 'Update asset' : options[action]} onClick={()=>open(action)}/>)}
      {contactOwner}
    </ManageActionGrid>
  </div> : section && <div className={styles.optionsGrid}>
    {actions.filter(action=>action!=='upload').map(action=><button type="button" key={action} className={styles.optionActionButton} onClick={()=>open(action)}>{options[action]}</button>)}
    {contactOwner}
  </div>)}
  {view && createPortal(<>
    {view==='sign-in' && guestReturnTo && <LeadActionDialog title="Oops, we need you to sign in..." assetTitle={title} onClose={close}><SharedEnquiryAccess embedded access="sign-in" returnTo={guestReturnTo}/></LeadActionDialog>}
    {view==='history' && <LeadActionDialog title={isFinance ? 'Finance history' : isAccounting ? 'Accounting history' : 'Paperwork history'} assetTitle={title} onClose={close}>
      {loadingHistory && <p role="status">Loading history…</p>}
      {!loadingHistory && !error && !history.length && <p>No changes recorded yet.</p>}
      {history.map(entry=><details key={entry.id}><summary>{new Date(entry.recorded_at).toLocaleString('en-ZA')} · {entry.name}</summary>
        {fieldLabels.filter(f=>Object.hasOwn(entry.answers,f.key)).map(f=><p key={f.key}>{f.label} · {entry.answers[f.key] || 'Cleared'}</p>)}</details>)}
      {error && <p role="alert">{error}</p>}
    </LeadActionDialog>}
    {(isLicence || isFinance) && ['assetIdentity','yearModel','serialNumber'].includes(view) && actions.includes(view) && <SharedIdentityDialog title={title}
      endpoint={endpoint+'/identity'+(identityScope==='assetIdentity' && actions.includes('yearModel') ? '' : '?scope='+identityScope)}
      initialField={identityField} onDialogChange={onDialogChange} onClose={close} onSaved={()=>{close();router.refresh();}}/>}
    {(isLicence || isFinance) && view==='addPhotos' && actions.includes(view) && <SharedAssetContributionDialog
      kind="photos" endpoint={endpoint+(isFinance ? '/photos?specialist=1' : '/photos?licence=1')} assetTitle={title} onClose={close}/>}
    {section==='license' && view==='licence' && actions.includes(view) && <SharedPaperworkDialog title={title} subtitle={assetSubtitle}
      assetId={id} endpoint={endpoint} canUploadDocuments={canUploadDocuments} canDownload={canDownload} onDialogChange={onDialogChange}
      onClose={saved=>{close();if(saved)router.refresh();}}/>}
    {isAccounting && ['classify','books','dispose'].includes(view) && actions.includes(view) && <SharedPaperworkDialog
      title={title} subtitle={assetSubtitle} assetId={id} endpoint={endpoint} accounting={{action:view,field:direct?.paperworkKey}}
      canUploadDocuments={canUploadDocuments} canDownload={canDownload} onClose={saved=>{close();if(saved)router.refresh();}}/>}
    {section && section!=='accounting' && section!=='license' && actions.includes(view) && !['files','history','upload','assetIdentity','yearModel','serialNumber','addPhotos','viewDocuments'].includes(view) && <RegisterPaperworkDialog asset={{id,title}} subtitle={assetSubtitle} section={section}
      share={{token,action:view,field:direct?.paperworkKey}} canUploadDocuments={canUploadDocuments} canDownload={canDownload} onClose={close} onSaved={()=>{close();router.refresh();}}/>}
  </>, document.body)}
  </>;
}
