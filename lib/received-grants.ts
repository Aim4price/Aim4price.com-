import type {PoolClient} from 'pg';
import {getDb} from './db';
import {ensureGuestLeadSchema} from './guest-lead-schema';
import {ensurePartnerAccessTables} from './partner-access';
import {ensureAssetRegisterTables} from './asset-registers';
import {ensureSharingFoundation} from './sharing-foundation';

export type ShareViewer = {id:string; email:string};
export type Grant = {
  owner_id:string; source:string; asset_id:string; sent_at:Date; enabled:boolean;
  password_hash:string|null; viewed:boolean; sender:string; title:string; serial:string; message:string;
  settings:Record<string,unknown>|null; lead:boolean; batch:string|null;
};

// Include withdrawn invitations when ranking. Withdrawing the newest invitation must
// never reactivate an older grant. A bearer link belongs to this recipient only
// once opened, or while resolving that exact link during an authorised first visit.
export const invitationSql = `
WITH links AS (
  SELECT s.*, EXISTS (SELECT 1 FROM sharing_usage_events e WHERE e.account_id=$1 AND e.token=s.token
    AND e.metric='enquiry_opened') AS opened FROM asset_share_links s
  WHERE s.user_id<>$1 AND ($3::text IS NULL OR s.user_id=$3)
), deliveries AS (
  SELECT s.user_id AS owner_id,s.token AS source,id.asset_id,s.created_at AS sent_at,
    s.revoked_at IS NULL AND NOT ($1=ANY(s.removed_recipient_ids)) AND NOT coalesce(v.dismissed,false)
      AND (s.umbrella_id IS NULL OR EXISTS (SELECT 1 FROM asset_group_members m WHERE m.group_id=s.umbrella_id AND m.asset_id=id.asset_id)) AS enabled,
    s.password_hash,s.opened OR v.asset_id IS NOT NULL AS viewed,s.lead_details->>'replyName' AS sender,
    s.lead_details->>'request' AS message,s.lead_details AS settings,false AS lead,NULL::text AS batch
  FROM links s CROSS JOIN LATERAL (
    SELECT unnest(s.asset_ids) AS asset_id UNION SELECT m.asset_id FROM asset_group_members m WHERE m.group_id=s.umbrella_id
  ) id LEFT JOIN shared_asset_views v ON v.account_id=$1 AND v.token=s.token AND v.asset_id=id.asset_id
  WHERE (coalesce(s.lead_details->>'recipientUserId','')='' OR s.lead_details->>'recipientUserId'=$1)
    AND (lower(nullif(s.lead_details->>'recipientEmail',''))=lower($2) OR
      (coalesce(s.lead_details->>'recipientEmail','')='' AND (s.opened OR s.token=$4)))
  UNION ALL
  SELECT l.owner_user_id,l.id::text,member.asset_id,l.created_at,l.included_sections_json->>'recipientRemovedAt' IS NULL,
    NULL,l.viewed_at IS NOT NULL OR l.status<>'sent',l.owner_contact_name,l.owner_message,
    jsonb_build_object('maintenanceTrackingEnabled',l.included_sections_json->'maintenanceTrackingEnabled',
      'audience',CASE l.lead_type WHEN 'license_renewal' THEN 'Licence renewal partner' WHEN 'insurance' THEN 'Insurer'
        WHEN 'finance' THEN 'Financier' ELSE 'Dealer' END),true,
    l.included_sections_json #>> '{assetGroupShare,batchId}'
  FROM asset_leads l
  CROSS JOIN LATERAL (SELECT coalesce(l.included_sections_json->'registerSnapshot',l.asset_snapshot_json->'registerSnapshot') AS snapshot) r
  CROSS JOIN LATERAL (
    SELECT l.asset_register_item_id AS asset_id WHERE jsonb_typeof(r.snapshot->'assets') IS DISTINCT FROM 'array'
    UNION ALL
    SELECT DISTINCT CASE WHEN m->>'id' ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN (m->>'id')::uuid END
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(r.snapshot->'assets')='array' THEN r.snapshot->'assets' ELSE '[]'::jsonb END) m
  ) member
  WHERE l.partner_user_id=$1 AND l.owner_user_id<>$1 AND ($3::text IS NULL OR l.owner_user_id=$3)
)
SELECT d.*,coalesce(nullif(p.business_name,''),nullif(d.sender,''),to_jsonb(p)->>'display_name','Asset owner') AS sender,
  coalesce(nullif(to_jsonb(a)->>'title',''),nullif(to_jsonb(a)->>'name',''),to_jsonb(a)->>'model_name','Shared asset') AS title,
  coalesce(to_jsonb(a)->>'serial_number','') AS serial FROM deliveries d JOIN asset_register_items a ON a.id=d.asset_id AND a.user_id=d.owner_id
  AND coalesce(to_jsonb(a)->>'lifecycle_state','active')='active'
LEFT JOIN account_profiles p ON p.user_id=d.owner_id
WHERE ($5::uuid[] IS NULL OR d.asset_id=ANY($5))
ORDER BY d.sent_at DESC,d.source DESC,d.asset_id`;

export async function ensureReceivedGrantSchema() {
  await Promise.all([ensureGuestLeadSchema(),ensurePartnerAccessTables(),ensureSharingFoundation(),ensureAssetRegisterTables()]);
}

export async function receivedGrants(viewer:ShareViewer, owner?:string, presented?:string, ids?:string[], client?:Pick<PoolClient,'query'>) {
  await ensureReceivedGrantSchema();
  return (await (client || getDb()).query<Grant>(invitationSql,[viewer.id,viewer.email,owner ?? null,presented ?? null,ids ?? null])).rows;
}

export function latestGrants(history:Grant[]) {
  const current = new Map<string,Grant>();
  for (const grant of history) if (!current.has(grant.asset_id)) current.set(grant.asset_id,grant);
  return current;
}

export async function currentSourceAssets(viewer:ShareViewer,owner:string,source:string,ids:string[],client?:Pick<PoolClient,'query'>) {
  const latest = latestGrants(await receivedGrants(viewer,owner,source,ids,client));
  return ids.filter(id => latest.get(id)?.source===source && latest.get(id)?.enabled);
}

// Apply the same projection to legacy lead snapshots before they reach a client,
// including multi-asset snapshots with a different latest invitation for each member.
export async function leadScope(account:string, ids?:string[]) {
  const user=(await getDb().query<ShareViewer>('SELECT id,email FROM "user" WHERE id=$1',[account])).rows[0];
  const scope:Record<string,string[]>={};
  if(!user)return scope;
  for(const g of latestGrants(await receivedGrants(user,undefined,undefined,ids)).values()){
    if(g.lead && g.enabled)(scope[g.source]??=[]).push(g.asset_id);
  }
  return scope;
}
