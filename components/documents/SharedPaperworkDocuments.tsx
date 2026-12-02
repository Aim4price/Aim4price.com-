'use client';

import dynamic from 'next/dynamic';
import {useEffect, useState} from 'react';
import type {PaperworkSection} from '../../lib/register-paperwork';
import {getAccountDocumentTypeLabel} from '../../lib/account-document-taxonomy';
import {paperworkDocumentMatches, paperworkDocumentTypes} from '../../lib/paperwork-document-types';
import PaperworkDocumentPicker from './PaperworkDocumentPicker';

const DocumentUpload = dynamic(()=>import('../../app/documents/documents-client').then(module=>module.AssetDocumentUploadFlow));
type SharedFile = {id:string; title:string; fileName?:string; documentType?:string|null; category?:string};

export default function SharedPaperworkDocuments({section, assetId, assetTitle, endpoint, canView, allowDownload=true, specialist=false}: {
  section:PaperworkSection; assetId:string; assetTitle:string; endpoint:string; canView:boolean; allowDownload?:boolean; specialist?:boolean;
}) {
  const [selected,setSelected] = useState<File[]>();
  const [documents,setDocuments] = useState<SharedFile[]>([]);
  const [revision,setRevision] = useState(0);
  const [error,setError] = useState('');
  useEffect(()=>{
    if (!canView) return;
    const controller = new AbortController();
    async function load() {
      try {
        setError('');
        const response = await fetch(endpoint,{cache:'no-store',signal:controller.signal});
        if (!response.ok) throw Error('Could not load the saved documents.');
        const data = await response.json();
        if (!controller.signal.aborted) setDocuments(data.documents);
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load documents.');
      }
    }
    void load();
    return ()=>controller.abort();
  },[endpoint,canView,revision]);
  const files = canView ? documents.filter(doc=>paperworkDocumentMatches(section,doc)).map(doc=>({
    id:doc.id, name:doc.title || doc.fileName || 'Document', fileName:doc.fileName, detail:getAccountDocumentTypeLabel(doc.documentType) || undefined,
    href:endpoint+'?id='+encodeURIComponent(doc.id), allowDownload,
  })) : [];
  return <>
    <PaperworkDocumentPicker label={`Add ${section==='license'?'licence':section} documents`} documents={files} saved={files.length} onFiles={setSelected}/>
    {error && <p role="alert">{error} <button type="button" onClick={()=>setRevision(n=>n+1)}>Retry</button></p>}
    {selected && <DocumentUpload initialFiles={selected} assetId={assetId} assetTitle={assetTitle} endpoint={endpoint}
      allowedTypes={paperworkDocumentTypes(section,specialist)}
      onClose={()=>setSelected(undefined)} onUploaded={(_,outcome)=>{setRevision(n=>n+1);if(outcome.complete)setSelected(undefined);}}/>}
  </>;
}
