import type { PoolClient } from 'pg';
import { getDb } from './db';

export async function readAssetSite(owner: string, assetId: string, db: Pick<PoolClient,'query'> = getDb()): Promise<string> {
  const result = await db.query('SELECT site FROM asset_usual_locations WHERE owner_id=$1 AND asset_id=$2', [owner,assetId]);
  return result.rows[0]?.site ?? '';
}

// The caller holds the register item row lock in the same transaction.
export async function writeAssetSite(db: PoolClient, owner: string, assetId: string, expected: string, value: string) {
  const current = await readAssetSite(owner,assetId,db);
  if (current === value) return;
  if (current !== expected) throw Error('Another user updated the asset location. Reopen it to review the change.');
  if (!value) {
    await db.query('DELETE FROM asset_usual_locations WHERE owner_id=$1 AND asset_id=$2',[owner,assetId]);
    return;
  }
  await db.query(`INSERT INTO asset_usual_locations (owner_id, asset_id, site) VALUES ($1,$2,$3)
    ON CONFLICT (owner_id,asset_id) DO UPDATE SET site=EXCLUDED.site`, [owner,assetId,value]);
}
