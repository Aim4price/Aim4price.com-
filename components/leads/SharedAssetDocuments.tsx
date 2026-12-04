'use client';
import {useEffect,useState,type ReactNode} from 'react';
import dynamic from 'next/dynamic';
import SavedDocumentPreviewButton from '../documents/SavedDocumentPreviewButton';
import AssetDocumentsRow,{AddDocumentButton} from '../asset-register/AssetDocumentsRow';
import AssetAccessSettingsDialog from '../asset-register/AssetAccessSettingsDialog';
import {DocumentIcon} from '../asset-register/ShareRecipientIcons';
import SharedEnquiryAccess from '../SharedEnquiryAccess';
import LeadActionDialog from './LeadActionDialog';
import {createPortal} from '../WebsitePortal';
import {documentForAudience,type Audience} from '../../lib/register-paperwork';
import {ACCOUNT_DOCUMENT_TYPES,getAccountDocumentTypeLabel} from '../../lib/account-document-taxonomy';
import layout from '../asset-register/AssetCardDetails.module.css';

const DocumentUpload = dynamic(() => import('../../app/documents/documents-client').then(module => module.AssetDocumentUploadFlow), {ssr:false});
type SharedFile = {id:string;title:string;fileName?:string;documentType?:string};

export default function SharedAssetDocuments({assetId,title,endpoint,audience,canView=false,canAdd,canDownload=true,guestReturnTo,onSaved,renderUploadAction}:{
  assetId:string;title:string;endpoint:string;audience?:Audience;canView?:boolean;canAdd:boolean;canDownload?:boolean;guestReturnTo?:string;onSaved?:()=>void;renderUploadAction?:(onClick:()=>void)=>ReactNode;
}) {
  const [panel,setPanel]=useState<'list'|'upload'|'sign-in'|null>(null);
  const [files,setFiles]=useState<SharedFile[] | null>(null);
  const [error,setError]=useState('');
  const [revision,setRevision]=useState(0);
  const readFiles=canView && !guestReturnTo;
  useEffect(()=>{
    if(!readFiles)return;
    const controller=new AbortController();
    setFiles(null);setError('');
    fetch(endpoint,{cache:'no-store',signal:controller.signal})
      .then(async response=>{
        if(!response.ok)throw Error('Could not load the shared files.');
        const data=await response.json();
        if(!controller.signal.aborted)setFiles(data.documents);
      })
      .catch(()=>{if(!controller.signal.aborted)setError('Could not load the shared files.');});
    return ()=>controller.abort();
  },[readFiles,endpoint,revision]);
  const close=()=>setPanel(null);
  const open=(next:'list'|'upload')=>setPanel(guestReturnTo?'sign-in':next);
  return <>
    {renderUploadAction ? canAdd && renderUploadAction(()=>open('upload')) :
      <AssetDocumentsRow finance={audience==='Financier' || audience==='Accountant'} assetTitle={title} count={readFiles ? error ? '!' : files?.length ?? '…' : undefined}
      onView={canView ? ()=>open('list') : undefined} onAdd={canAdd ? ()=>open('upload') : undefined}/>}
    {panel==='sign-in' && guestReturnTo && createPortal(<LeadActionDialog title="Sign in to access asset documents" assetTitle={title} onClose={close}>
      <SharedEnquiryAccess embedded access="sign-in" returnTo={guestReturnTo}/>
    </LeadActionDialog>,document.body)}
    {panel==='list' && readFiles && <AssetAccessSettingsDialog title="Documents" assetTitle={title} documentsLayout onClose={close}
      footer={canAdd && <div className={layout.documentActions}><AddDocumentButton onAdd={()=>open('upload')}/></div>}>
      {error ? <p role="alert">{error} <button type="button" onClick={()=>setRevision(n=>n+1)}>Try again</button></p>
        : !files ? <p role="status">Loading documents…</p> : files.length ? <div className={layout.documentList}>
          {files.map(file=><SavedDocumentPreviewButton key={file.id} className={layout.documentLink} href={endpoint+'?id='+encodeURIComponent(file.id)} name={file.fileName || file.title} allowDownload={canDownload}>
            <DocumentIcon/><span><strong>{file.title}</strong><small>{getAccountDocumentTypeLabel(file.documentType)}</small></span>
          </SavedDocumentPreviewButton>)}
        </div> : <p className={layout.empty}>No documents shared for this asset yet.</p>}
    </AssetAccessSettingsDialog>}
    {panel==='upload' && canAdd && !guestReturnTo && createPortal(<DocumentUpload assetId={assetId} assetTitle={title} endpoint={endpoint}
      allowedTypes={audience && ACCOUNT_DOCUMENT_TYPES.filter(type=>type.scope!=='general' && documentForAudience(audience,type.category,type.value)).map(type=>type.value)}
      onClose={close} onUploaded={(_,result)=>{setRevision(n=>n+1);if(result.complete){close();onSaved?.();}}}/>,document.body)}
  </>;
}
