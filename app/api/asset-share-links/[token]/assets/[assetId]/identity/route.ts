import {createHash,randomUUID} from 'node:crypto';
import type {NextRequest} from 'next/server';
import {businessBody, businessError, businessJson, requireBusinessOrigin} from '../../../../../../../lib/business-network-api';
import {specialistIdentityAccess} from '../../../../../../../lib/register-share-access';
import {ExternalLeadAccessError} from '../../../../../../../lib/external-lead-access';
import {getAssetRegisterItemById, updateSharedAssetDetails, withAssetInputTransaction, type AssetRegisterItem} from '../../../../../../../lib/asset-register-db';
import {setAssetHistoryActor} from '../../../../../../../lib/asset-history-schema';
import {ensureSharedAssetActivity,recordSharedAssetActivity} from '../../../../../../../lib/shared-asset-activity';
import {ensureSharingFoundation,recordSharingUsage} from '../../../../../../../lib/sharing-foundation';
import {assetFieldRules} from '../../../../../../../lib/asset-field-rules';

export const dynamic = 'force-dynamic';
type Context = {params:{token:string; assetId:string}};
type TextField = 'title'|'serialNumber'|'brand'|'model';
type IdentityPatch = Partial<Record<TextField,string>> & {yearModel?:number|null};

type Scope = 'updateAsset'|'assetIdentity'|'yearModel'|'serialNumber';

function identity(asset: AssetRegisterItem, scope: Scope) {
  const rules = assetFieldRules(asset.kind, asset.specsJson);
  const editIdentity = scope==='updateAsset' || scope==='assetIdentity';
  const editYear = scope==='updateAsset' || scope==='yearModel';
  const record = {
    ...(scope!=='yearModel' && {kind:asset.kind, family:asset.equipmentFamilyLabel}),
    fields: {
      ...(editIdentity && {title:asset.title}),
      ...(rules.serial && (editIdentity || scope==='serialNumber') && {serialNumber:asset.serialNumber}),
      ...(rules.serial && editIdentity && {brand:asset.brandName, model:asset.modelName}),
      ...(rules.year && editYear && {yearModel:String(asset.yearModel ?? '')}),
    },
  };
  return {...record,version:createHash('sha256').update(JSON.stringify(record)).digest('hex')};
}

async function handle(request: NextRequest, {params}: Context) {
  try {
    const writing = request.method === 'PATCH';
    if (writing) requireBusinessOrigin(request);
    const editor = new URL(request.url).searchParams.get('scope') ?? 'updateAsset';
    if (editor!=='assetIdentity' && editor!=='yearModel' && editor!=='updateAsset' && editor!=='serialNumber') throw new ExternalLeadAccessError('Unknown editor.',400);
    const scope = await specialistIdentityAccess(params.token, params.assetId, editor);
    const body = writing ? await businessBody(request, 4096) : undefined;
    if (writing) await Promise.all([ensureSharedAssetActivity(),ensureSharingFoundation()]);
    return await withAssetInputTransaction(async client => {
      const asset = await getAssetRegisterItemById(scope.owner, params.assetId, client);
      if (!asset) throw new ExternalLeadAccessError('Asset unavailable.',404);
      await scope.lock(client);
      const current = identity(asset,editor);
      if (!body) return businessJson(current);
      if (Object.keys(body).some(key=>key!=='version' && key!=='patch') || typeof body.version!=='string'
          || !body.patch || typeof body.patch!=='object' || Array.isArray(body.patch) || !Object.keys(body.patch).length) {
        throw new ExternalLeadAccessError('Choose valid identity fields.',400);
      }
      const patch: IdentityPatch = {};
      for (const [key, value] of Object.entries(body.patch)) {
        if (!Object.hasOwn(current.fields,key)) throw new ExternalLeadAccessError('This field is outside the shared asset identity.',403);
        if (key==='yearModel') {
          const maxYear = new Date().getFullYear() + 1;
          const year = typeof value==='string' && value!=='' ? Number(value) : null;
          if (typeof value!=='string' || (year!==null && (!/^\d{4}$/.test(value) || year<1800 || year>maxYear))) {
            throw new ExternalLeadAccessError(`Enter a year from 1800 to ${maxYear}, or leave it blank if unknown.`,400);
          }
          if (value!==current.fields.yearModel) patch.yearModel = year;
          continue;
        }
        if (typeof value!=='string' || value.length > (key==='serialNumber' ? 200 : 240) || !value.trim()) {
          throw new ExternalLeadAccessError('Enter a valid '+(key==='serialNumber' ? 'serial / VIN' : key)+'.',400);
        }
        const field = key as TextField;
        if (value.trim()!==current.fields[field]) patch[field] = value.trim();
      }
      if (!Object.keys(patch).length) return businessJson(current);
      if (body.version !== current.version) throw new ExternalLeadAccessError('The asset changed. Reopen it to review the latest details.',409);
      const actorName = scope.user.name || scope.user.email;
      await setAssetHistoryActor(client,scope.user.id,actorName,'Shared link');
      const saved = await updateSharedAssetDetails(client,scope.owner,params.assetId,patch);
      const updated = identity(saved.item,editor);
      const id = randomUUID();
      const keys = Object.keys(patch) as (keyof IdentityPatch)[];
      await recordSharedAssetActivity(client,{id,ownerId:scope.owner,assetId:params.assetId,actorId:scope.user.id,actorName,action:'Asset details updated',
        before:Object.fromEntries(keys.map(key=>[key,current.fields[key]])),after:Object.fromEntries(keys.map(key=>[key,updated.fields[key]]))});
      await recordSharingUsage({accountId:scope.user.id,actorId:scope.user.id,assetId:params.assetId,token:params.token,metric:'contribution',eventKey:'details:'+id},client);
      return businessJson(updated);
    });
  } catch (error) {
    return error instanceof ExternalLeadAccessError ? businessJson({error:error.message},error.status) : businessError(error);
  }
}
export const GET = handle;
export const PATCH = handle;
