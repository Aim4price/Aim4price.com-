import { getDb } from './db';
import { licenceReportRow } from './licence-report';
import type { AssetRegisterItem } from './asset-register-db';
import type { Answers } from './register-paperwork';

export async function ownerLicenceRows(ownerId:string, assets:AssetRegisterItem[]) {
  const result = new Map<string,Record<string,string|number>>();
  if (!assets.length) return result;
  const {rows} = await getDb().query<{asset_id:string;answers:Answers}>(`
    SELECT DISTINCT ON (asset_id) asset_id, answers FROM asset_paperwork_revisions
    WHERE owner_id=$1 AND asset_id=ANY($2::uuid[]) AND section='license'
    ORDER BY asset_id,id DESC`,[ownerId,assets.map(asset=>asset.id)]);
  const answers = new Map(rows.map(row=>[row.asset_id,row.answers]));
  for (const asset of assets) result.set(asset.id,licenceReportRow(asset,answers.get(asset.id) ?? {}));
  return result;
}
