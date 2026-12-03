import {NextRequest} from 'next/server';
import {getDb} from '../../../../../lib/db';
import {resolveOwnerWorkspaceContext} from '../../../../../lib/owner-workspace-access';
import {trackingJson} from '../../../../../lib/asset-tracking-api';
import {getAssetRegisterItemById} from '../../../../../lib/asset-register-db';
import {readAssetSite, writeAssetSite} from '../../../../../lib/asset-site-db';
import {isNoBase, siteContext} from '../../../../../lib/asset-site';
import {auditTeam, lockTeamScope, requireTeamAsset} from '../../../../../lib/team-access';
import {TeamAccessError} from '../../../../../lib/team-access-policy';
import {isTrustedRequestOrigin} from '../../../../../lib/trusted-request-origin';

export const dynamic = 'force-dynamic';
type Context = {params:{assetId:string}};

async function handle(request:NextRequest, {params:{assetId}}:Context) {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(assetId)) return trackingJson({error:'Invalid asset.'},400);
  if (request.method === 'PUT' && !isTrustedRequestOrigin(request.headers.get('origin'),request.nextUrl.origin))
    return trackingJson({error:'Reload this page before saving.'},403);
  const access = await resolveOwnerWorkspaceContext(request);
  if (!access.ok) return access.response;
  const {ownerUserId:owner,team} = access.context;
  try {
    if (request.method === 'GET') {
      const asset = team ? await requireTeamAsset(team,assetId) : await getAssetRegisterItemById(owner,assetId);
      if (!asset) return trackingJson({error:'Asset unavailable.'},404);
      return trackingJson(siteContext(asset,await readAssetSite(owner,assetId)));
    }
    const body = await request.json().catch(()=>null);
    if (typeof body?.site !== 'string' || body.site.length > 2000 || typeof body.expected !== 'string' || body.expected.length > 2000)
      return trackingJson({error:'Enter a valid site or address.'},400);
    const site = body.site.trim();
    const db = await getDb().connect();
    try {
      await db.query('BEGIN');
      const asset = team ? await lockTeamScope(db,team,assetId,'updateLocation') : await getAssetRegisterItemById(owner,assetId,db);
      if (!asset || (!team && !(await db.query("SELECT id FROM asset_register_items WHERE id=$1 AND user_id=$2 AND lifecycle_state='active'",[assetId,owner])).rowCount))
        throw new TeamAccessError('Asset unavailable.',404);
      const context = siteContext(asset,site);
      if (isNoBase(site) && context.siteAllowsNoBase === 'no') throw new TeamAccessError('Choose a site for this asset.',400);
      await writeAssetSite(db,owner,assetId,body.expected,site);
      if (team) await auditTeam(db,team.actor,team.grant,'Usual location updated',assetId);
      await db.query('COMMIT');
      return trackingJson(context);
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    } finally { db.release(); }
  } catch (error) {
    if (error instanceof TeamAccessError) return trackingJson({error:error.message},error.status);
    if (error instanceof Error && error.message.startsWith('Another user')) return trackingJson({error:error.message},409);
    return trackingJson({error:'Could not load or save the asset location. Try again.'},500);
  }
}

export const GET=handle;
export const PUT=handle;
