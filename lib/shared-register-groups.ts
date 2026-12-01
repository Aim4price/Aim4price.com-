import {getDb} from './db';

/** Return only groups represented by multiple assets in this selection. */
export async function sharedRegisterGroups(ownerId: string, ids: string[]) {
  if (ids.length < 2) return {};
  const result = await getDb().query<{asset_id:string;group_id:string;name:string}>(`
    WITH selected AS (
      SELECT m.asset_id, g.id AS group_id, g.name, count(*) OVER (PARTITION BY g.id) AS member_count
      FROM asset_groups g
      JOIN asset_group_members m ON m.group_id = g.id
      WHERE g.user_id = $1 AND m.asset_id = ANY($2::uuid[])
    )
    SELECT asset_id,group_id,name FROM selected WHERE member_count > 1
    ORDER BY group_id,asset_id`, [ownerId,ids]);
  return Object.fromEntries(result.rows.map(row => [row.asset_id,{key:row.group_id,name:row.name}]));
}
