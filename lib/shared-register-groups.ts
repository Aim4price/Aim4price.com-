import {getDb} from './db';

export type SharedRegisterGroup = {
  key: string;
  name: string;
  position?: number;
  primary?: boolean;
  combined?: boolean;
  counted?: boolean;
};

export type SharedRegisterGroups = Record<string, SharedRegisterGroup>;

/** Project owner group membership onto the assets this recipient can actually open. */
export async function sharedRegisterGroups(ownerId: string, ids: string[], includeSingle = false): Promise<SharedRegisterGroups> {
  if (!ids.length || (ids.length < 2 && !includeSingle)) return {};
  const result = await getDb().query<{
    asset_id: string; group_id: string; name: string; position: number; primary_member: boolean;
    combined: boolean; counted: boolean;
  }>(`
    WITH selected AS (
      SELECT m.asset_id, g.id AS group_id, g.name, m.sort_order AS position, m.role = 'primary' AS primary_member,
             g.register_id IS NULL AS combined,
             m.counts_toward_total AND (a.specs_json->'includeInRegisterTotal') IS DISTINCT FROM 'false'::jsonb
               AND r.include_in_combined_totals IS DISTINCT FROM false AS counted,
             count(*) OVER (PARTITION BY g.id) AS member_count
      FROM asset_groups g
      JOIN asset_group_members m ON m.group_id = g.id
      JOIN asset_register_items a ON a.id = m.asset_id AND a.user_id = g.user_id
      LEFT JOIN asset_registers r ON r.id = a.register_id AND r.user_id = g.user_id
      WHERE g.user_id = $1 AND m.asset_id = ANY($2::uuid[])
    )
    SELECT * FROM selected WHERE member_count > 1 OR $3::boolean
    ORDER BY group_id,primary_member DESC,position,asset_id`, [ownerId,ids,includeSingle]);
  return Object.fromEntries(result.rows.map(row => [row.asset_id,{
    key:row.group_id, name:row.name, position:row.position, primary:row.primary_member,
    combined:row.combined, counted:row.counted,
  }]));
}
