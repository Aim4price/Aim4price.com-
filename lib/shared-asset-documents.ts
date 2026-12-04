import {registerShareAccess} from './register-share-access';
import {documentForAudience} from './register-paperwork';
import {readLeadPage} from './guest-leads';
import {getDb} from './db';
import { NextRequest, NextResponse } from 'next/server';
import { contributionScope, type ContributionTarget } from './shared-asset-contributions';
import { createAccountDocument, listAccountDocuments, getAccountDocumentUploadReference, removeUnusedAccountDocumentUpload } from './account-documents';
import { createAssetRegisterUpload, isAllowedAssetRegisterDocument, MAX_DOCUMENT_VAULT_UPLOAD_BYTES, resolveAssetRegisterUploadBytes } from './asset-register-uploads';
import { getAccountDocumentType, getAccountDocumentTypeCategory, isAccountDocumentType } from './account-document-taxonomy';
import { ensureSharingFoundation, recordSharingUsage } from './sharing-foundation';
import { ensureSharedAssetActivity, recordSharedAssetActivity } from './shared-asset-activity';
import { businessJson, businessError, requireBusinessOrigin } from './business-network-api';
import { ExternalLeadAccessError } from './external-lead-access';
import { limitBusinessAction } from './business-network';

// Documents belong to the live owner's asset. Invoice submission and costs remain separate.
export async function sharedAssetDocuments(request:NextRequest,target:ContributionTarget) {
 let uploadId='',uploadOwner='';
 try {
  if(request.method!=='GET')requireBusinessOrigin(request);
  const roleLead='token' in target ? await readLeadPage(target.token) : null;
  const role=roleLead?.details?.audience;
  const roleScope=role && 'token' in target ? await registerShareAccess(target.token,target.assetId,request.method==='GET'?'files':'upload') : undefined;
  const scope=roleScope && 'token' in target ? {ownerId:roleScope.owner,user:roleScope.user,token:target.token,assetId:target.assetId,lock:roleScope.lock} : await contributionScope(target,request.method === 'GET' ? 'updateDetails' : 'addDocuments');
  if(request.method==='GET') {
   const own=roleScope ? (await getDb().query('SELECT document_id FROM asset_share_uploaded_documents WHERE token=$1 AND actor_id=$2 AND asset_id=$3',[scope.token,scope.user.id,scope.assetId])).rows.map(row=>String(row.document_id)) : [];
   const permitted=new Set([...(roleLead?.details?.documentIds || []),...own]);
   const allFinance=roleScope?.audience==='Financier' && roleScope.lead.details?.roleActions?.includes('viewDocuments');
   const documents=(await listAccountDocuments(scope.ownerId,{assetId:scope.assetId})).filter(d=>role ? (allFinance || permitted.has(d.id)) && documentForAudience(role,d.category,d.documentType) : d.documentType!=='invoice-proof-of-purchase');
   const embedded=role ? (await (await import('./register-share-documents')).embeddedShareDocuments(scope.ownerId,[scope.assetId],role)).filter(d=>allFinance || permitted.has(d.id)) : [];
   const id=request.nextUrl.searchParams.get('id');
   if(!id)return businessJson({documents:[
     ...embedded.map(({id,title,category,documentType})=>({id,title,category,documentType})),
     ...documents.map(d=>role ? {id:d.id,title:d.title,category:d.category,documentType:d.documentType}
       : {...d,assetLinks:d.assetLinks.filter(a=>a.id===scope.assetId)}),
   ]});
   const old=embedded.find(d=>d.id===id);
   const selected=old || documents.find(d=>d.id===id);
   if(!selected)throw new ExternalLeadAccessError('Document unavailable.',404);
   const reference=old || await getAccountDocumentUploadReference(scope.ownerId,id);
   if(!reference)throw new ExternalLeadAccessError('Document unavailable.',404);
   const resolved=await resolveAssetRegisterUploadBytes(reference.uploadId);
   if(resolved.status!=='ready')throw new ExternalLeadAccessError('Document unavailable.',503);
   if(roleScope && 'token' in target) {
     const current=await registerShareAccess(target.token,target.assetId,'files');
     if(!(current.audience==='Financier' && current.lead.details?.roleActions?.includes('viewDocuments')) && !own.includes(id) && !current.lead.details?.documentIds?.includes(id))throw new ExternalLeadAccessError('Document unavailable.',404);
   }
   // A role share exposes the selected title. The vault's original filename is private metadata.
   const extension = /\.(pdf|docx?|xlsx?|txt|csv|jpe?g|png|webp)$/i.exec(reference.fileName)?.[0] || '';
   const title = selected.title || 'Document';
   const downloadName = role ? title + (title.toLowerCase().endsWith(extension.toLowerCase()) ? '' : extension) : reference.fileName;
   return new NextResponse(resolved.upload.data,{headers:{'Content-Type':resolved.upload.mimeType||'application/octet-stream','Content-Disposition':`attachment; filename="${encodeURIComponent(downloadName.replace(/[\r\n"\\/]/g,'-'))}"`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
  }
  await limitBusinessAction(`shared-documents:${scope.user.id}`,30);
  if(Number(request.headers.get('content-length')||0)>MAX_DOCUMENT_VAULT_UPLOAD_BYTES+1024*1024)throw new Error('Document is too large.');
  const form=await request.formData(),file=form.get('file'),type=form.get('documentType'),key=String(form.get('requestId')||'');
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key))throw new Error('Reopen the upload and try again.');
  if(!isAccountDocumentType(type)||getAccountDocumentType(type)?.scope==='general'||(!role && type==='invoice-proof-of-purchase') || (role && !documentForAudience(role,String(getAccountDocumentTypeCategory(type)),type)))throw new Error('Asset documents only — no invoices. Use Add cost for invoices.');
  if(!file||typeof file==='string'||!file.size||file.size>MAX_DOCUMENT_VAULT_UPLOAD_BYTES||!isAllowedAssetRegisterDocument(file))throw new Error('Choose a supported document up to 25 MB.');
  if(type==='other'&&!String(form.get('notes')||'').trim())throw new Error('Describe this document in Notes.');
  await ensureSharingFoundation();await ensureSharedAssetActivity();
  const upload=await createAssetRegisterUpload({userId:scope.ownerId,file,category:'account-document'});uploadId=upload.id;uploadOwner=scope.ownerId;
  let reused=false;
  const document=await createAccountDocument(scope.ownerId,{title:form.get('title'),category:getAccountDocumentTypeCategory(type),documentType:type,notes:form.get('notes'),expiryDate:form.get('expiryDate'),assetIds:[scope.assetId],uploadId:upload.id,fileName:upload.fileName,contentType:upload.contentType,byteSize:upload.byteSize},{
   before:async client=>{
    await scope.lock(client);
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',[key]);
    const prior=(await client.query('SELECT owner_id,asset_id,actor_id,action,after_data FROM shared_asset_activity WHERE id=$1::uuid',[key])).rows[0];
    if(prior) {
     if(prior.owner_id!==scope.ownerId||prior.asset_id!==scope.assetId||prior.actor_id!==scope.user.id||prior.action!=='Document uploaded')throw new Error('Invalid upload identifier.');
     reused=true;return String(prior.after_data.documentId);
    }
   },
   after:async(client,documentId)=>{
    if(roleScope)await client.query('INSERT INTO asset_share_uploaded_documents(token,actor_id,asset_id,document_id) VALUES ($1,$2,$3,$4)',[scope.token,scope.user.id,scope.assetId,documentId]);
    await recordSharedAssetActivity(client,{id:key,ownerId:scope.ownerId,assetId:scope.assetId,actorId:scope.user.id,actorName:scope.user.name||scope.user.email,action:'Document uploaded',after:{documentId,title:String(form.get('title')||file.name),documentType:type}});
    const base={accountId:scope.user.id,actorId:scope.user.id,assetId:scope.assetId,token:scope.token};
    await recordSharingUsage({...base,metric:'upload',eventKey:upload.id,bytes:upload.byteSize},client);
    await recordSharingUsage({...base,metric:'contribution',eventKey:`document:${key}`},client);
   }
  });
  if(reused)await removeUnusedAccountDocumentUpload(scope.ownerId,uploadId);
  uploadId='';
  return businessJson({ok:true,document:{id:document.id}});
 }catch(error){
  if(uploadId)await removeUnusedAccountDocumentUpload(uploadOwner,uploadId).catch(()=>{});
  return error instanceof ExternalLeadAccessError?businessJson({error:error.message},error.status):businessError(error);
 }
}
