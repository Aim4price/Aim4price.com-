import {getDb} from './db';
import {ensureAccountDocumentTables} from './account-documents';
import {documentForAudience,type Audience} from './register-paperwork';

export async function eligibleShareDocuments(owner:string,ids:string[],audience:Audience) {
  await ensureAccountDocumentTables();
  const {rows}=await getDb().query(`SELECT d.id,d.title,d.file_name,d.category,d.document_type,l.asset_id FROM account_documents d
    JOIN account_document_asset_links l ON l.document_id=d.id JOIN asset_register_items a ON a.id=l.asset_id AND a.user_id=d.user_id
    WHERE d.user_id=$1 AND l.asset_id=ANY($2::uuid[]) AND d.deleted_at IS NULL ORDER BY d.title,d.id`,[owner,ids]);
  return rows.filter(row=>documentForAudience(audience,row.category,row.document_type))
    .map(row=>({id:String(row.id),title:String(row.title || row.file_name),assetId:String(row.asset_id)}));
}
