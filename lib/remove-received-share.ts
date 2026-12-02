import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { getDb } from './db';
import { ensureGuestLeadSchema } from './guest-lead-schema';
import { ensurePartnerAccessTables } from './partner-access';
import { ensureSharingFoundation } from './sharing-foundation';
import { saveBusinessResult } from './business-credits';

const shareToken = /^[A-Za-z0-9_-]{43}$/;
const leadId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
type Writer = Pick<PoolClient, 'query'>;

async function removeLink(db: Writer, id: string, user: {id:string; email:string}) {
  return db.query(`UPDATE asset_share_links s
    SET removed_recipient_ids = array_append(removed_recipient_ids, $2)
    WHERE s.token=$1 AND s.user_id<>$2 AND s.revoked_at IS NULL
      AND NOT ($2=ANY(s.removed_recipient_ids))
      AND (coalesce(s.lead_details->>'recipientUserId','')='' OR s.lead_details->>'recipientUserId'=$2)
      AND (lower(s.lead_details->>'recipientEmail')=lower($3) OR EXISTS (
        SELECT 1 FROM sharing_usage_events e WHERE e.token=s.token AND e.account_id=$2 AND e.metric='enquiry_opened'
      ))`, [id,user.id,user.email]);
}

async function removeLead(db: Writer, id: string, account: string) {
  // Group invitations consist of one lead per member. Separate sends have separate batch IDs.
  return db.query(`UPDATE asset_leads member
    SET included_sections_json = coalesce(member.included_sections_json,'{}'::jsonb) ||
      jsonb_build_object('recipientRemovedAt',now())
    FROM asset_leads origin
    WHERE origin.id=$1::uuid AND origin.partner_user_id=$2 AND origin.owner_user_id<>$2
      AND member.partner_user_id=$2 AND member.owner_user_id=origin.owner_user_id
      AND member.included_sections_json->>'recipientRemovedAt' IS NULL
      AND (member.id=origin.id OR
        member.included_sections_json #>> '{assetGroupShare,batchId}' =
          nullif(origin.included_sections_json #>> '{assetGroupShare,batchId}',''))`, [id,account]);
}

export async function removeReceivedShare(id: string, user: {id:string; email:string}) {
  if(id.startsWith('sender:')){
    const owner=id.slice(7);
    if(!owner || owner===user.id || owner.length>250)return false;
    await Promise.all([ensureGuestLeadSchema(),ensurePartnerAccessTables(),ensureSharingFoundation()]);
    await saveBusinessResult(user.id,'Remove received register',async db=>{
      const links=await db.query(`UPDATE asset_share_links s SET removed_recipient_ids=array_append(removed_recipient_ids,$2)
        WHERE user_id=$1 AND revoked_at IS NULL AND NOT ($2=ANY(removed_recipient_ids))
        AND (coalesce(lead_details->>'recipientUserId','')='' OR lead_details->>'recipientUserId'=$2)
        AND (lower(lead_details->>'recipientEmail')=lower($3) OR (coalesce(lead_details->>'recipientEmail','')='' AND EXISTS(
          SELECT 1 FROM sharing_usage_events e WHERE e.token=s.token AND e.account_id=$2 AND e.metric='enquiry_opened')))
        RETURNING token`,[owner,user.id,user.email]);
      const leads=await db.query(`UPDATE asset_leads SET included_sections_json=coalesce(included_sections_json,'{}'::jsonb) ||
        jsonb_build_object('recipientRemovedAt',now()) WHERE owner_user_id=$1 AND partner_user_id=$2
        AND included_sections_json->>'recipientRemovedAt' IS NULL RETURNING id`,[owner,user.id]);
      return [...links.rows.map(r=>r.token),...leads.rows.map(r=>r.id)].sort();
    },changed=>changed.length ? 'remove-register:'+createHash('sha256').update(JSON.stringify(changed)).digest('hex') : null,{transactional:true});
    return true;
  }
  const link = shareToken.test(id);
  if (!link && !leadId.test(id)) return false;
  if (!link) {
    await ensurePartnerAccessTables();
    await removeLead(getDb(), id, user.id);
    return true;
  }
  await Promise.all([ensureGuestLeadSchema(), ensureSharingFoundation()]);
  const fingerprint = createHash('sha256').update(id).digest('hex');
  // Retrying an already removed share is a no-op, including for credit-metered accounts.
  await saveBusinessResult(user.id, 'Remove received share',
    db => removeLink(db, id, user),
    result => result.rowCount ? 'received-share-remove:' + user.id + ':' + fingerprint : null);
  return true;
}
