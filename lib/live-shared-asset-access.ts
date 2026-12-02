import type { PoolClient } from 'pg';
import { externalLeadAccess, leadAllows, ExternalLeadAccessError } from './external-lead-access';
import { readLeadPage } from './guest-leads';
import type { ExternalSharePermission } from './external-share-permissions';

export async function requireLiveSharedAsset(token: string, assetId: string, permission: ExternalSharePermission | 'reply', write = false) {
  const lead = await readLeadPage(token);
  if (!lead || !lead.share.assets.some(asset => asset.assetId === assetId)) throw new ExternalLeadAccessError('This asset permission is no longer available.',403);
  const {access,user,business} = await externalLeadAccess(lead);
  if (access !== 'owner' && !(permission === 'reply' ? lead.details?.allowReply === true : leadAllows(lead, permission))) throw new ExternalLeadAccessError('This action was not shared.',403);
  if (!user || !(write ? ['active','owner'].includes(access) : ['active','read-only','owner'].includes(access))) throw new ExternalLeadAccessError('Sign in with an authorised account.',403);
  if(business && write && permission!=='reply') await (await import('./business-credits')).ensureCreditSchema();
  return {lead,user,token,assetId,permission,business};
}

/** Recheck the token and current umbrella membership inside any write transaction. */
export async function lockLiveSharedAsset(client: Pick<PoolClient,'query'>, scope: Omit<Awaited<ReturnType<typeof requireLiveSharedAsset>>, 'business'>) {
  const live = await client.query(`SELECT id FROM asset_register_items a WHERE id=$1::uuid AND user_id=$2
    AND coalesce(to_jsonb(a)->>'lifecycle_state','active')='active' FOR SHARE`, [scope.assetId, scope.lead.ownerId]);
  if (!live.rows.length) throw new ExternalLeadAccessError('This asset is no longer available.',403);
  if (scope.user.id!==scope.lead.ownerId && !(await (await import('./received-grants')).currentSourceAssets(scope.user,scope.lead.ownerId,scope.token,[scope.assetId],client)).length) throw new ExternalLeadAccessError('Share permissions changed.',403);
  const result = await client.query(`SELECT token, umbrella_id FROM asset_share_links s WHERE token=$1 AND user_id=$2 AND revoked_at IS NULL
    AND NOT ($3=ANY(removed_recipient_ids))
    AND ($3=$2 OR ($5='reply' AND lead_details->>'allowReply'='true') OR ($5<>'reply' AND lead_details->'permissions'->>$5='true'))
    AND ($3=$2 OR (coalesce(lead_details->>'recipientUserId','')='' AND coalesce(lead_details->>'recipientEmail','')='' AND (lead_details->>'accessMode' IN ('signed-in','owner-approval') OR coalesce(lead_details->>'recipientWhatsApp','')<>'')) OR lead_details->>'recipientUserId'=$3 OR (coalesce(lead_details->>'recipientUserId','')='' AND lower(lead_details->>'recipientEmail')=lower($6)))
    AND ((umbrella_id IS NULL AND asset_ids @> ARRAY[$4::uuid]) OR (umbrella_id IS NOT NULL AND EXISTS(SELECT 1 FROM asset_groups g JOIN asset_group_members m ON m.group_id=g.id WHERE g.id=s.umbrella_id AND g.user_id=$2 AND m.asset_id=$4::uuid)))
    FOR SHARE`,[scope.token,scope.lead.ownerId,scope.user.id,scope.assetId,scope.permission,scope.user.email]);
  if(!result.rows.length) throw new ExternalLeadAccessError('This asset permission is no longer available.',403);
  if (result.rows[0].umbrella_id) {
    const member = await client.query(`SELECT m.asset_id FROM asset_groups g JOIN asset_group_members m ON m.group_id=g.id WHERE g.id=$1 AND g.user_id=$2 AND m.asset_id=$3::uuid FOR SHARE OF g,m`,[result.rows[0].umbrella_id,scope.lead.ownerId,scope.assetId]);
    if (!member.rows.length) throw new ExternalLeadAccessError('This asset is no longer in the shared group.',403);
  }

}
