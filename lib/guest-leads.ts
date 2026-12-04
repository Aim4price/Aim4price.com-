import {currentSourceAssets} from './received-grants';
import { licenceShareActions, specialistActions, audiences, type Audience } from './register-paperwork';
import { EMPTY_EXTERNAL_PERMISSIONS } from './external-share-permissions';
import { ensureSharingFoundation, recordDeliveredAssets, recordSharingUsage } from './sharing-foundation';
import { assetLinkPermissions, normalizeExternalPermissions, type ExternalSharePermissions } from './external-share-permissions';
import { canBusinessRead } from './business-accounts';
import {createHash, randomBytes,randomUUID } from 'node:crypto';
import { getDb } from './db';
import { ensureGuestLeadSchema } from './guest-lead-schema';
import { businessEmail,businessText } from './business-network-shared';
import { getAssetRegisterItemsByRefs } from './asset-register-db';
import { assetShareSnapshot,parseShareAssetIds } from './asset-share-snapshot';
import { readPublicAssetShare, liveShareOwnershipSql, originalReportAssetsLiveSql, hashAssetSharePassword, assetSharePasswordIsUnlocked } from './asset-share-links';
import { getServerSession } from './auth-session';
import { getAssetRegisterAccountAccess } from './asset-register-account-access';
export type LeadDetails={hasOpeningMessage?:boolean;audience?:Audience;registerName?:string;roleActions?:string[];documentIds?:string[];includeGroupFigures?:boolean;includeFinanceFigures?:boolean;downloadReports?:boolean;accessMode?:'owner-approval'|'signed-in';recipientUserId?:string;permissions?:ExternalSharePermissions;recipientName:string;recipientEmail:string;recipientWhatsApp?:string;allowSubmissions?:boolean;request:string;replyName:string;replyEmail:string;replyPhone:string;allowReply:boolean};
// Recheck the original disclosure before forwarding cached finance figures or photos.
export function financeExportVersion(details:LeadDetails, photos:string[]) {
  return createHash('sha256').update(JSON.stringify([details.includeFinanceFigures!==false,
    details.includeGroupFigures===true,photos])).digest('hex');
}

export type LeadReport={id:string;label:string};
export type LeadAccess='owner'|'active'|'sign-in'|'wrong-recipient'|'payment-required';
export function validateLeadDetails(input:Record<string,unknown>):LeadDetails{
 const ownerApproval=input.accessMode==='owner-approval'||input.accessMode==='signed-in';
 const audience = audiences.find(value=>value===input.audience);
 if(input.audience && !audience) throw Error('Invalid share audience.');
 const allowedActions = audience ? specialistActions[audience] ?? {upload:'Upload documents'} : {};
 const roleActions = audience==='Licence renewal partner' ? licenceShareActions(input.roleActions) : Array.isArray(input.roleActions) ? Object.keys(allowedActions).filter(key=>(input.roleActions as unknown[]).includes(key)) : [];
 if(audience==='Financier' && input.includeFinanceFigures===false && roleActions.includes('balance'))
   throw Error('Enable finance figures to record a balance or quote.');
 const registerName=typeof input.registerName==='string' ? input.registerName.trim().slice(0,200) : '';
 const details={...(input.hasOpeningMessage===true ? {hasOpeningMessage:true} : {}),...(audience?{audience,...(registerName ? {registerName} : {}),roleActions,...(audience==='Financier' ? {includeFinanceFigures:input.includeFinanceFigures===true || roleActions.includes('balance')} : {}),includeGroupFigures:input.includeGroupFigures===true,downloadReports:input.downloadReports===true}:{}),...(ownerApproval?{accessMode:input.accessMode as 'owner-approval'|'signed-in'}:{}),recipientName:businessText(input.recipientName),recipientEmail:businessText(input.recipientEmail)?businessEmail(input.recipientEmail):'',recipientWhatsApp:businessText(input.recipientWhatsApp).replace(/[\s()-]/g,''),allowSubmissions:input.allowSubmissions===true,request:String(input.request||'').trim(),replyName:businessText(input.replyName),replyEmail:businessEmail(input.replyEmail),replyPhone:businessText(input.replyPhone),allowReply:input.allowReply===true};
 if(!details.request||details.request.length>3000||!details.replyName||details.replyName.length>150||details.recipientName.length>200||details.replyPhone.length>40)throw new Error('Enter your request, name and valid contact details.');
 if(!ownerApproval&&!details.recipientEmail&&!details.recipientWhatsApp)throw new Error('Enter a recipient email or confirmed WhatsApp number.');
 if(details.recipientWhatsApp&&!/^\+[1-9]\d{7,14}$/.test(details.recipientWhatsApp))throw new Error('Enter the confirmed WhatsApp number with country code, for example +27821234567.');
 if(!ownerApproval&&details.allowSubmissions&&!details.recipientEmail)throw new Error('Enter the recipient email to protect document submissions.');
 if(input.permissions !== undefined) {
  const normalized=normalizeExternalPermissions(audience && audience!=='Owner' && audience!=='Dealer' ? EMPTY_EXTERNAL_PERMISSIONS : input.permissions);
  const permissions=normalized.allReports ? assetLinkPermissions(normalized) : normalized;
  if(!ownerApproval&&Object.values(permissions).some(Boolean)&&!details.recipientEmail)throw new Error('Enter the recipient email to protect the selected actions.');
  if(audience && !specialistActions[audience] && permissions.addDocuments && !roleActions.includes('upload'))roleActions.push('upload');
  return {...details,permissions,allowSubmissions:permissions.documents};
 }
 return details;
}
export type LeadPdf={label:string;fileName:string;data:Buffer};
export function sharedReportContentType(report:LeadPdf) {
 const pdf=report.data.subarray(0,5).toString()==='%PDF-' && /\.pdf$/i.test(report.fileName);
 const xlsx=/\.xlsx$/i.test(report.fileName) && report.data.subarray(0,4).equals(Buffer.from([0x50,0x4b,0x03,0x04])) && report.data.includes(Buffer.from('[Content_Types].xml')) && report.data.includes(Buffer.from('xl/workbook.xml'));
 if(!pdf&&!xlsx)throw new Error('Choose valid PDF or Excel reports.');
 return pdf?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
}
export async function createGuestLead(ownerId:string,idsInput:unknown,includePhotos:boolean,details:LeadDetails,reports:LeadPdf[],umbrella?:{id:string;name:string},displayOptions?:{valuation:boolean;replacementPrice:boolean;mainPhotoOnly:boolean},password?:unknown,recipientId?:string){
 const ids=parseShareAssetIds(idsInput),safe=validateLeadDetails(details);
 if(recipientId)safe.recipientUserId=recipientId;
 if(safe.audience && !['Owner','Dealer'].includes(safe.audience) && reports.length) throw Error('Use the audience register report.');
 if(safe.permissions?.allReports) includePhotos=true;
 if(safe.permissions && reports.length && !safe.permissions.reports)throw new Error('Enable Reports before attaching reports.');
 if(safe.permissions?.reports && !safe.permissions.allReports && !reports.length)throw new Error('Choose at least one report or switch Reports off.');
 if(reports.length&&!safe.recipientEmail&&!['owner-approval','signed-in'].includes(safe.accessMode || ''))throw new Error('Enter the recipient email to restrict report access to their verified account.');
 if(reports.length>6||reports.reduce((n,r)=>n+r.data.length,0)>30*1024*1024||reports.some(r=>r.data.length>8*1024*1024||r.data.length<5||!r.label||r.label.length>200||r.fileName.length>200))throw new Error('Choose up to six PDF or Excel reports, each under 8 MB and 30 MB in total.');
 reports.forEach(sharedReportContentType);
 const assets=await getAssetRegisterItemsByRefs(ids.map(assetId=>({userId:ownerId,assetId})),true);
 if(assets.length!==ids.length)throw new Error('This account does not own all the selected assets.');
 await ensureGuestLeadSchema();await ensureSharingFoundation();const passwordHash=password===undefined?null:await hashAssetSharePassword(password);const db=await getDb().connect(),token=randomBytes(32).toString('base64url');
 try{await db.query('BEGIN');
 await db.query('SELECT id FROM asset_register_items WHERE user_id=$1 AND id=ANY($2::uuid[]) ORDER BY id FOR UPDATE',[ownerId,ids]);
 await db.query(`INSERT INTO asset_share_links(token,user_id,selection_key,asset_ids,snapshot,lead_details,umbrella_name,umbrella_id,include_photos,display_options,password_hash,created_at) VALUES($1,$2,$3,$4::uuid[],$5::jsonb,$6::jsonb,$7,$8::uuid,$9,$10::jsonb,$11,clock_timestamp())`,[token,ownerId,`lead:${randomUUID()}`,ids,JSON.stringify(safe.audience ? [] : ids.map(id=>assetShareSnapshot(assets.find(a=>a.id===id)!,includePhotos))),JSON.stringify(safe),umbrella?.name||null,umbrella?.id||null,includePhotos,displayOptions?JSON.stringify(displayOptions):null,passwordHash]);
 for(const report of reports)await db.query('INSERT INTO asset_share_reports(id,token,label,file_name,pdf,content_type) VALUES($1,$2,$3,$4,$5,$6)',[randomUUID(),token,report.label,report.fileName,report.data,sharedReportContentType(report)]);
 if(safe.recipientEmail && (await db.query("SELECT to_regclass('public.dealer_maintenance_access') IS NOT NULL AND to_regclass('public.asset_leads') IS NOT NULL AS tracker")).rows[0].tracker){
   await db.query(`UPDATE dealer_maintenance_access a SET is_active=false,revoked_at=now(),updated_at=now()
     FROM "user" u WHERE u.id=a.dealer_user_id AND lower(u.email)=lower($2) AND ($4::text IS NULL OR u.id=$4)
       AND a.owner_user_id=$1 AND a.asset_register_item_id=ANY($3::uuid[]) AND a.is_active
       AND EXISTS(SELECT 1 FROM asset_leads l WHERE l.owner_user_id=$1 AND l.partner_user_id=u.id AND (l.asset_register_item_id=a.asset_register_item_id OR l.included_sections_json #> '{registerSnapshot,assets}' @> jsonb_build_array(jsonb_build_object('id',a.asset_register_item_id))))`,
     [ownerId,safe.recipientEmail,ids,recipientId || null]);
 }
 if(safe.recipientEmail)await recordDeliveredAssets(safe.recipientEmail,token,ids,db);
 await db.query('COMMIT');return{token,created_at:new Date().toISOString()};
 }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
}
export async function listOwnerGuestLeads(ownerId:string,idsInput:unknown){
 const ids=parseShareAssetIds(idsInput);await ensureGuestLeadSchema();
 return(await getDb().query(`SELECT token,created_at,revoked_at,lead_details->>'recipientName' as recipient_name,lead_details->>'recipientEmail' as recipient_email ,(SELECT count(*)::int FROM asset_share_submissions d WHERE d.token=asset_share_links.token AND d.status='pending') AS pending_documents,(SELECT count(*)::int FROM asset_share_access_requests r WHERE r.token=asset_share_links.token AND r.status='pending') AS pending_access FROM asset_share_links WHERE user_id=$1 AND asset_ids=$2::uuid[] AND lead_details IS NOT NULL ORDER BY created_at DESC LIMIT 50`,[ownerId,ids])).rows;
}
export async function readProtectedShareSenderName(token: string): Promise<string> {
  await ensureGuestLeadSchema();
  const result = await getDb().query(`
    SELECT COALESCE(NULLIF(btrim(p.business_name), ''), s.lead_details->>'replyName') AS sender_name
    FROM asset_share_links s
    LEFT JOIN account_profiles p ON p.user_id = s.user_id
    WHERE s.token = $1 AND s.revoked_at IS NULL AND s.password_hash IS NOT NULL
  `, [token]);
  return result.rows[0]?.sender_name || '';
}

export async function readLeadPage(token:string){
 await ensureGuestLeadSchema();const row=(await getDb().query('SELECT user_id,lead_details,password_hash,removed_recipient_ids,asset_ids FROM asset_share_links WHERE token=$1 AND revoked_at IS NULL',[token])).rows[0];
 if(!row||row.password_hash&&!await assetSharePasswordIsUnlocked(token,row.user_id,row.password_hash))return null;
 const viewer=await getServerSession({requireActive:false,allowDealerApp:true,allowOwnerApp:true});
 if(viewer?.user && row.removed_recipient_ids?.includes(viewer.user.id))return null;
 const original=await readPublicAssetShare(token);if(!original)return null;
 const originalIds=original.assets.flatMap(a=>a.assetId?[a.assetId]:[]);
 const ids=viewer?.user && viewer.user.id!==row.user_id
   ? await currentSourceAssets(viewer.user,row.user_id,token,originalIds) : originalIds;
 const superseded=ids.length!==originalIds.length;
 const share=superseded ? {...original,assets:original.assets.filter(a=>ids.includes(a.assetId || ''))} : original;
 const reports=row.lead_details && !superseded ? (await getDb().query<LeadReport>(`SELECT r.id,r.label FROM asset_share_reports r JOIN asset_share_links s ON s.token=r.token WHERE r.token=$1 AND ${originalReportAssetsLiveSql()} ORDER BY r.label,r.id`,[token])).rows : [];
 const details = row.lead_details as LeadDetails | null;
 if (details?.audience === 'Licence renewal partner') details.roleActions = licenceShareActions(details.roleActions);
 return {token,share,details,reports,ownerId:row.user_id as string,originalIds,indexAssetIds:row.asset_ids as string[],superseded};
}
export async function resolveLeadAccess(ownerId:string,recipientEmail:string):Promise<LeadAccess>{
 const session=await getServerSession({requireActive:true,allowOwnerApp:true,allowDealerApp:true});
 if(session?.user?.id===ownerId&&await getAssetRegisterAccountAccess(session))return 'owner';
 // Existing full accounts may use their signed-in identity; guest accounts never become full accounts.
 if(session?.user?.email&&session.user.email.toLowerCase()===recipientEmail.toLowerCase())return 'active';
 const businessSession=await getServerSession({requireActive:false});
 if(businessSession?.user?.email?.toLowerCase()===recipientEmail.toLowerCase()&&await canBusinessRead(businessSession.user))return 'active';
 return businessSession?.user ? 'wrong-recipient' : 'sign-in';
}
export async function loadProtectedLeadReport(token:string,reportId:string){
 if(!/^[0-9a-f-]{36}$/i.test(reportId))return{status:404 as const};
 const lead=await readLeadPage(token);if(!lead?.details)return{status:404 as const};
 const { externalLeadAccess, leadAllows } = await import('./external-lead-access');
 if(lead.superseded || !leadAllows(lead,'reports'))return{status:403 as const};
 const { access }=await externalLeadAccess(lead);
 if(access!=='active'&&access!=='owner'&&access!=='read-only')return{status:403 as const};
 const report=(await getDb().query(`SELECT r.pdf,r.file_name,r.content_type FROM asset_share_reports r JOIN asset_share_links s ON s.token=r.token WHERE r.id=$1 AND r.token=$2 AND s.revoked_at IS NULL AND ${liveShareOwnershipSql()} AND ${originalReportAssetsLiveSql()}`,[reportId,token])).rows[0];
 return report?{status:200 as const,report}:{status:404 as const};
}

/** Register an authorised open and retire earlier tracking access atomically. */
export async function recordReceivedLinkOpen(
  viewer: {id: string; email: string}, sessionId: string, token: string, owner: string, ids: string[],
) {
  const client = await getDb().connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM asset_register_items WHERE user_id=$1 AND id=ANY($2::uuid[]) ORDER BY id FOR UPDATE', [owner,ids]);
    const current = await currentSourceAssets(viewer,owner,token,ids,client);
    const actor = {accountId:viewer.id, actorId:viewer.id, sessionId, token};
    await recordSharingUsage({...actor,metric:'enquiry_opened',eventKey:token+':'+sessionId},client);
    if (current.length && (await client.query("SELECT to_regclass('public.dealer_maintenance_access') IS NOT NULL AND to_regclass('public.asset_leads') IS NOT NULL AS tracker")).rows[0].tracker) {
      await client.query(`UPDATE dealer_maintenance_access a SET is_active=false,revoked_at=now(),updated_at=now()
        FROM asset_share_links s WHERE s.token=$1 AND a.owner_user_id=s.user_id AND a.dealer_user_id=$2
          AND a.asset_register_item_id=ANY($3::uuid[]) AND a.is_active AND a.updated_at<=s.created_at
          AND EXISTS (SELECT 1 FROM asset_leads l WHERE l.owner_user_id=a.owner_user_id AND l.partner_user_id=a.dealer_user_id
            AND l.created_at<=s.created_at AND (l.asset_register_item_id=a.asset_register_item_id OR l.included_sections_json #> '{registerSnapshot,assets}' @> jsonb_build_array(jsonb_build_object('id',a.asset_register_item_id))))`, [token,viewer.id,current]);
    }
    for (const assetId of current) {
      await recordSharingUsage({...actor,assetId,metric:'asset_received',eventKey:assetId},client);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

// The shared page and this inbox reference the same enquiry, not a copied lead.
export async function markSharedAssetViewed(accountId:string, token:string, assetId:string) {
 await getDb().query('INSERT INTO shared_asset_views(account_id, token, asset_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[accountId,token,assetId]);
}

export async function listReceivedSharedEnquiries(options: { documentUploadsOnly?: boolean; token?: string } = {}){
 const session=await getServerSession({requireActive:false,allowDealerApp:true});
 if(!session?.user?.email)return[];
 await ensureGuestLeadSchema();await ensureSharingFoundation();
 const candidates = (await getDb().query<{
   token: string; request: string; sender: string; created_at: string; original_count: number; opened: boolean; viewed: string[]; dismissed: string[];
 }>(`SELECT s.token, s.created_at, s.lead_details->>'request' AS request, s.lead_details->>'replyName' AS sender, cardinality(s.asset_ids) AS original_count, receipt.opened,
     ARRAY(SELECT v.asset_id::text FROM shared_asset_views v WHERE v.account_id=$2 AND v.token=s.token) AS viewed,
     ARRAY(SELECT v.asset_id::text FROM shared_asset_views v WHERE v.account_id=$2 AND v.token=s.token AND v.dismissed) AS dismissed
   FROM asset_share_links s
   CROSS JOIN LATERAL (SELECT EXISTS(
     SELECT 1 FROM sharing_usage_events e WHERE e.token=s.token AND e.account_id=$2 AND e.metric='enquiry_opened'
   ) AS opened) receipt
   WHERE (lower(s.lead_details->>'recipientEmail')=$1 OR receipt.opened)
     AND NOT ($2=ANY(s.removed_recipient_ids)) AND ($3::text IS NULL OR s.token=$3) AND s.revoked_at IS NULL AND ${liveShareOwnershipSql()}
   ORDER BY s.created_at DESC, s.token`, [session.user.email.toLowerCase(), session.user.id, options.token ?? null])).rows;
 const {externalLeadAccess}=await import('./external-lead-access');
 const result = [];
 for(const candidate of candidates){
  const lead=await readLeadPage(candidate.token);
  if(!lead || !lead.share.assets.length)continue;
  const {access}=await externalLeadAccess(lead);
  if(options.documentUploadsOnly){
    if(access!=='active'||lead.details?.permissions?.addDocuments!==true)continue;
  } else if(!['active','read-only','owner'].includes(access))continue;
  if(!options.documentUploadsOnly)await recordDeliveredAssets(session.user.email,candidate.token,lead.share.assets.flatMap(asset=>asset.assetId?[asset.assetId]:[]));
  const assets = lead.share.assets.filter(asset => !candidate.dismissed.includes(asset.assetId || ''));
  if (!assets.length) continue;
  // Older register invitations stored the selected IDs and audience but no register name.
  const register = !lead.share.umbrellaName && Boolean(lead.details?.registerName || (lead.details?.audience && candidate.original_count > 1));
  result.push({
    register,
    token: candidate.token,
    created_at: candidate.created_at,
    request: candidate.request,
    sender: lead.share.senderName || candidate.sender,
    title: lead.share.umbrellaName || (register ? lead.details?.registerName || 'Shared asset register' : assets.length === 1 ? assets[0].title : 'Shared Assets'),
    umbrella: lead.share.umbrellaName || '',
    assets: assets.map(asset => ({id: asset.assetId || '', title: asset.title, serial: asset.serialNumber || '', viewed: candidate.viewed.includes(asset.assetId || '')})),
    viewed: candidate.opened || assets.some(asset => candidate.viewed.includes(asset.assetId || '')),
    assetCount: assets.length,
  });
 }
 return result;
}
