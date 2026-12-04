import { listIssueNotesForAssets } from './asset-issue-notes';
import { attachLatestMaintenanceStatusToAssets } from './scan-assets';
import { ensurePartnerAccessTables } from './partner-access';
import { ensureSharingFoundation } from './sharing-foundation';
import { getDb } from './db';

export type SharedRegisterMessage = {
  kind?: 'share' | 'problem' | 'schedule' | 'maintenance' | 'update';
  sharedAssets?: string[];
  unread?: boolean;
  attention?: 'issue' | 'update'; id: string; assetId?: string; assetTitle: string; title: string; text: string; author: string; date: string;
};
type MessageAsset = { id: string; title: string; problems: boolean; maintenance: boolean };

/** Each caller supplies only the live assets and read permissions for the current recipient. */
export async function sharedRegisterActivity(assets: MessageAsset[]): Promise<SharedRegisterMessage[]> {
  const titles = new Map(assets.map(a => [a.id,a.title]));
  const [issues, maintenance] = await Promise.all([
    listIssueNotesForAssets(assets.filter(a => a.problems).map(a => a.id)),
    attachLatestMaintenanceStatusToAssets(assets.filter(a => a.maintenance)),
  ]);
  return [
    ...issues.map(p => ({kind:'problem' as const,attention:p.notedAtIso ? undefined : 'issue' as const, id:'issue:'+p.id, assetId:p.assetRegisterItemId, assetTitle:titles.get(p.assetRegisterItemId) || '', title:'Open issue reported', text:p.note, author:p.operatorName, date:p.createdAtIso})),
    ...maintenance.flatMap(a => a.maintenanceStatuses.map(m => ({kind:'maintenance' as const,attention:m.notedAtIso ? undefined : 'update' as const, id:'maintenance:'+m.id, assetId:a.id, assetTitle:a.title, title:'Maintenance has been done', text:m.summary, author:m.operatorName, date:m.createdAtIso}))),
  ];
}

/** Notes submitted through this share are private to the sender and the individual contributor. */
export async function sharedLinkNotes(token: string, ownerId: string, actorId: string, assets: {id:string;title:string}[]): Promise<SharedRegisterMessage[]> {
  if (!assets.length) return [];
  await Promise.all([ensurePartnerAccessTables(), ensureSharingFoundation()]);
  const result = await getDb().query<{id:string;asset_id:string;note_text:string;created_at:Date;author:string;pending:boolean}>(`
    SELECT n.id, n.asset_register_item_id AS asset_id, n.note_text, n.created_at, n.status = 'open' AND n.noted_at IS NULL AS pending,
           coalesce(nullif(p.business_name,''),p.display_name,'') AS author
    FROM asset_partner_notes n
    JOIN sharing_usage_events e ON e.event_key = 'shared-note:' || n.id::text
      AND e.account_id = n.partner_user_id AND e.asset_id = n.asset_register_item_id
      AND e.metric = 'contribution' AND e.token = $1
    LEFT JOIN account_profiles p ON p.user_id = n.partner_user_id
    WHERE n.owner_user_id = $2 AND ($2 = $3 OR n.partner_user_id = $3)
      AND n.asset_register_item_id = ANY($4::uuid[])
    ORDER BY n.created_at DESC`, [token,ownerId,actorId,assets.map(a => a.id)]);
  const titles = new Map(assets.map(a => [a.id,a.title]));
  return result.rows.map(n => ({attention:n.pending ? 'update' : undefined,id:'note:'+n.id,assetId:n.asset_id,assetTitle:titles.get(n.asset_id) || '',title:'Partner note',text:n.note_text,author:n.author,date:new Date(n.created_at).toISOString()}));
}

export async function receivedRegisterMessages(leads: import('./partner-access').AssetLead[], actorId: string): Promise<SharedRegisterMessage[]> {
  const members = leads.filter(l => l.partnerUserId === actorId && l.assetRegisterItemId);
  if (!members.length) return [];
  const ownerId = members[0].ownerUserId;
  const scoped = members.filter(l => l.ownerUserId === ownerId);
  const assets = scoped.map(l => ({
    id:l.assetRegisterItemId, title:String(l.assetSnapshot.title || 'Shared asset'),
    problems:!!l.maintenanceAccess?.isActive && l.maintenanceAccess.permissions.canViewLoggedProblems,
    maintenance:!!l.maintenanceAccess?.isActive && l.maintenanceAccess.permissions.canViewMaintenanceReports,
  }));
  const [activity, notes] = await Promise.all([
    sharedRegisterActivity(assets),
    getDb().query<{id:string;asset_id:string;note_text:string;created_at:Date;pending:boolean}>(`
      SELECT id,asset_register_item_id AS asset_id,note_text,created_at,status='open' AND noted_at IS NULL AS pending FROM asset_partner_notes
      WHERE owner_user_id=$1 AND partner_user_id=$2 AND asset_register_item_id=ANY($3::uuid[])
      ORDER BY created_at DESC`,[ownerId,actorId,assets.map(a => a.id)]),
  ]);
  return scoped.flatMap(l => {
    const title = String(l.assetSnapshot.title || 'Shared asset');
    return [
      ...activity.filter(m => m.assetId === l.assetRegisterItemId && l.maintenanceAccess?.isActive &&
        (m.id.startsWith('issue:') ? l.maintenanceAccess?.permissions.canViewLoggedProblems : l.maintenanceAccess?.permissions.canViewMaintenanceReports))
        .map(m => ({...m,id:l.id+':'+m.id,assetId:l.id})),
      ...notes.rows.filter(n => n.asset_id === l.assetRegisterItemId).map(n => ({attention:n.pending ? 'update' as const : undefined,id:l.id+':note:'+n.id,assetId:l.id,assetTitle:title,title:'Partner note',text:n.note_text,author:l.partnerBusinessName || l.partnerName,date:new Date(n.created_at).toISOString()})),
    ];
  });
}
