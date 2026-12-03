import {createHash} from 'node:crypto';
import {getAssetRegisterItemsByRefs} from './asset-register-db';
import {getDb} from './db';
import {ensureAccountDocumentTables} from './account-documents';
import {documentForAudience,type Audience} from './register-paperwork';

export async function embeddedShareDocuments(owner:string,ids:string[],audience:Audience) {
  const assets=await getAssetRegisterItemsByRefs(ids.map(assetId=>({userId:owner,assetId})),true);
  const candidates=assets.flatMap(asset=>asset.documents.flatMap(doc=>{
    const category=doc.category==='accounting'?'tax-accounting':doc.category==='licensing'?'licence':doc.category;
    const match=/^\/api\/asset-register\/uploads\/([A-Za-z0-9_-]+)$/.exec(doc.url);
    if(!match || !documentForAudience(audience,category,doc.documentType))return [];
    const uploadId=match[1];
    const hash=createHash('sha256').update(JSON.stringify([owner,asset.id,doc.id,uploadId])).digest('hex');
    const id=[hash.slice(0,8),hash.slice(8,12),hash.slice(12,16),hash.slice(16,20),hash.slice(20,32)].join('-');
    return [{id,uploadId,category,fileName:doc.fileName,contentType:doc.contentType,byteSize:doc.byteSize,title:doc.fileName,documentType:doc.documentType,assetId:asset.id}];
  }));
  if(!candidates.length)return [];
  const db=getDb();
  const catalogs=await db.query("SELECT to_regclass('public.asset_register_uploads') IS NOT NULL AS legacy,to_regclass('public.asset_register_bucket_uploads') IS NOT NULL AS bucket");
  const owned=new Set<string>();
  const uploads=candidates.map(d=>d.uploadId);
  for(const [enabled,table] of [[catalogs.rows[0].legacy,'asset_register_uploads'],[catalogs.rows[0].bucket,'asset_register_bucket_uploads']] as const){
    if(enabled){
      const result=await db.query(`SELECT id::text FROM public.${table} WHERE user_id=$1 AND id::text=ANY($2::text[])`,[owner,uploads]);
      for(const row of result.rows)owned.add(row.id);
    }
  }
  return candidates.filter(d=>owned.has(d.uploadId));
}

export async function eligibleShareDocuments(owner:string,ids:string[],audience:Audience,asAt?:string) {
  await ensureAccountDocumentTables();
  const {rows}=await getDb().query(`SELECT d.id,d.title,d.file_name,d.category,d.document_type,l.asset_id FROM account_documents d
    JOIN account_document_asset_links l ON l.document_id=d.id JOIN asset_register_items a ON a.id::text=l.asset_id AND a.user_id=d.user_id
    WHERE d.user_id=$1 AND l.asset_id=ANY($2::text[]) AND d.deleted_at IS NULL
      ${asAt ? "AND greatest(d.updated_at,l.created_at) < (($3::date + 1)::timestamp AT TIME ZONE 'Africa/Johannesburg')" : ''}
      ORDER BY d.title,d.id`,asAt?[owner,ids,asAt]:[owner,ids]);
  const vault=rows.filter(row=>documentForAudience(audience,row.category,row.document_type))
    .map(row=>({id:String(row.id),title:String(row.title || row.file_name),assetId:String(row.asset_id)}));
  const embedded=asAt ? [] : await embeddedShareDocuments(owner,ids,audience);
  return [...vault,...embedded.map(({id,title,assetId})=>({id,title,assetId}))];
}
