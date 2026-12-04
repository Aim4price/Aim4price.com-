import type {PoolClient} from 'pg';
import {readLeadPage} from './guest-leads';
import {externalLeadAccess,ExternalLeadAccessError} from './external-lead-access';
import {licenceShareActions,unsharedBusinessDetails} from './register-paperwork';
import {specialistSection} from './register-audience-report';

export async function registerShareAccess(token:string,id:string,action:string) {
  const lead=await readLeadPage(token);
  const audience=lead?.details?.audience;
  if(!lead || !audience || !lead.share.assets.some(asset=>asset.assetId===id))throw new ExternalLeadAccessError('Share unavailable.',404);
  const {user,access,recipientProfile}=await externalLeadAccess(lead);
  if (['Licence renewal partner','Financier','Accountant'].includes(audience) && unsharedBusinessDetails(recipientProfile,audience)) throw new ExternalLeadAccessError('These asset details were not shared.',403);
  if(!user || !['active','owner','read-only'].includes(access) || (access==='read-only' && !['history','files'].includes(action)))throw new ExternalLeadAccessError('Sign in to use this action.',403);
  const required = audience==='Licence renewal partner' && action==='updateAsset' ? ['assetIdentity','yearModel'] : [action];
  const granted = audience==='Licence renewal partner' ? licenceShareActions(lead.details?.roleActions) : lead.details?.roleActions;
  if(action!=='files' && !required.every(key=>granted?.includes(key)))throw new ExternalLeadAccessError('Permission required.',403);
  const lock=async(db:PoolClient)=>{
    const asset=await db.query(`SELECT id FROM asset_register_items a WHERE id=$1::uuid AND user_id=$2
      AND coalesce(to_jsonb(a)->>'lifecycle_state','active')='active' FOR SHARE`,[id,lead.ownerId]);
    if (!asset.rowCount) throw new ExternalLeadAccessError('Asset unavailable.',403);
    if (user.id!==lead.ownerId && !(await (await import('./received-grants')).currentSourceAssets(user,lead.ownerId,token,[id],db)).length) throw new ExternalLeadAccessError('Share permissions changed.',403);
    const result=await db.query(`SELECT token,umbrella_id,lead_details FROM asset_share_links WHERE token=$1 AND user_id=$2 AND revoked_at IS NULL
      AND NOT ($6=ANY(removed_recipient_ids)) AND lead_details->>'audience'=$3 AND ($4='files' OR lead_details->'roleActions' ?& $7::text[]
        OR ($3='Licence renewal partner' AND $4 IN ('assetIdentity','yearModel','updateAsset') AND lead_details->'roleActions' ? 'updateAsset'))
      AND (umbrella_id IS NOT NULL OR $5::uuid=ANY(asset_ids)) FOR SHARE`,[token,lead.ownerId,audience,action,id,user.id,required]);
    if(!result.rowCount)throw new ExternalLeadAccessError('Permission changed.',403);
    if(audience==='Financier' && (result.rows[0].lead_details?.includeFinanceFigures ?? true)!==(lead.details?.includeFinanceFigures ?? true))
      throw new ExternalLeadAccessError('Finance permissions changed. Reopen the asset.',403);
    if(result.rows[0].umbrella_id && !(await db.query('SELECT asset_id FROM asset_group_members WHERE group_id=$1 AND asset_id=$2 FOR SHARE',[result.rows[0].umbrella_id,id])).rowCount)throw new ExternalLeadAccessError('Asset unavailable.',403);
  };
  return {lead,owner:lead.ownerId,user,audience,section:specialistSection[audience],lock};
}

type IdentityAction='serialNumber'|'addPhotos'|'updateAsset'|'assetIdentity'|'yearModel';

export async function specialistIdentityAccess(token:string,id:string,action:IdentityAction) {
  const scope = await registerShareAccess(token,id,action);
  if (scope.audience !== 'Licence renewal partner' && scope.audience!=='Financier') throw new ExternalLeadAccessError('Asset identity permission required.',403);
  return {...scope, assetId:id};
}

export async function licenceIdentityAccess(token:string,id:string,action:IdentityAction) {
  const scope=await specialistIdentityAccess(token,id,action);
  if (scope.audience!=='Licence renewal partner') throw new ExternalLeadAccessError('Licence share required.',403);
  return scope;
}
